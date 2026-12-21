import {BoxGeometry, DataTexture, Mesh, MeshBasicNodeMaterial, RenderTarget, Vector3} from 'three/webgpu';
import {describe, expect, test} from 'vitest';

import {Dissolve} from '../sprites/features/Dissolve.js';
import {ImpostorSheet} from '../sprites/impostor/ImpostorSheet.js';
import {ImpostorField, ImpostorFieldInternals, liveObjectSpriteOf} from './ImpostorField.js';
import {SpriteField} from './SpriteField.js';

const makeSheet = () =>
  new ImpostorSheet({
    target: new RenderTarget(64, 64, {count: 2}),
    hull: new DataTexture(),
    views: 4,
    cellSize: 16,
    center: new Vector3(0, 3, 4),
    radius: 2,
  });

const makeParts = () => new Mesh(new BoxGeometry(1, 1, 1), new MeshBasicNodeMaterial());

const twoSpecies = (options: {shadow?: boolean} = {}) => {
  const field = new ImpostorField({features: [Dissolve], chunkSize: 50, nearLimit: 4, reach: 9, ...options});
  const oak = field.addSpecies('oak', {sheet: makeSheet(), parts: makeParts()});
  field.addSpecies('birch', {sheet: makeSheet(), parts: makeParts()});
  return {field, oak};
};

const scaleOf = (field: ImpostorField<never, object>, species: string) =>
  ImpostorFieldInternals.spriteUniformsOf(field, species)!['dissolveScale']!.value;

describe('ImpostorFieldInternals.kindOf', () => {
  test("kindOf answers the field's sprite kind and its features", () => {
    const field = new ImpostorField({features: [Dissolve], chunkSize: 50, nearLimit: 4});
    const {spriteKind, features} = ImpostorFieldInternals.kindOf(field);
    const names = spriteKind.features.map((feature) => feature.name);
    for (const name of ['impostorView', 'dissolve', 'visible', 'fieldNear']) expect(names).toContain(name);
    for (const name of ['impostorLightView', 'planarShadow']) expect(names).not.toContain(name);
    expect(features).toEqual([Dissolve]);
    field.dispose();

    const plain = new ImpostorField({chunkSize: 50, nearLimit: 4});
    expect(ImpostorFieldInternals.kindOf(plain).features).toEqual([]);
    plain.dispose();
  });
});

describe.each([false, true])('ImpostorFieldInternals.spriteUniformsOf, shadow %s', (shadow) => {
  test('spriteUniformsOf answers what setUniform wrote for the sprites of a species', () => {
    const {field} = twoSpecies({shadow});
    field.setUniform('dissolveScale', 3);
    expect(scaleOf(field, 'oak')).toBe(3);
    expect(scaleOf(field, 'birch')).toBe(3);

    field.species('oak').setUniform('dissolveScale', 5);
    expect(scaleOf(field, 'oak')).toBe(5);
    expect(scaleOf(field, 'birch')).toBe(3);

    field.setUniform('dissolveScale', 9, {form: 'model'});
    expect(scaleOf(field, 'oak')).toBe(5);
    expect(scaleOf(field, 'birch')).toBe(3);
    field.dispose();
  });
});

describe('ImpostorFieldInternals.spriteUniformsOf', () => {
  test('spriteUniformsOf refuses a species not added and answers undefined once the field is disposed', () => {
    const {field} = twoSpecies();
    expect(() => ImpostorFieldInternals.spriteUniformsOf(field, 'pine')).toThrow(/^ImpostorField#species\(\): /);
    field.dispose();
    expect(ImpostorFieldInternals.spriteUniformsOf(field, 'oak')).toBeUndefined();
  });
});

describe('ImpostorFieldSpecies#uniforms', () => {
  test('uniforms answers the nodes the field and the species write, before a plant, and undefined once the field is disposed', () => {
    const {field} = twoSpecies();
    const oak = field.species('oak').uniforms!;
    const birch = field.species('birch').uniforms!;
    field.setUniform('dissolveScale', 3);
    expect(oak['dissolveScale']!.value).toBe(3);
    field.species('oak').setUniform('dissolveScale', 5);
    expect(oak['dissolveScale']!.value).toBe(5);
    expect(birch['dissolveScale']!.value).toBe(3);
    field.setUniform('dissolveScale', 9, {form: 'model'});
    expect(oak['dissolveScale']!.value).toBe(5);
    field.setUniform('dissolveScale', 4, {form: 'sprite'});
    expect(oak['dissolveScale']!.value).toBe(4);
    expect(birch['dissolveScale']!.value).toBe(4);
    field.dispose();
    expect(field.species('oak').uniforms).toBeUndefined();
  });
});

describe('liveObjectSpriteOf', () => {
  test('liveObjectSpriteOf answers the sprite of a live object and undefined once freed', () => {
    const {field} = twoSpecies();
    const handle = field.createInstance('oak', {x: 3, y: 0, z: -2, yaw: 1, scale: 2})!;
    handle.dissolve = 0.25;

    const live = liveObjectSpriteOf(handle)!;
    const sprite = live.sprite as unknown as Record<string, number>;
    expect([sprite['x'], sprite['z'], sprite['yaw'], sprite['scale'], sprite['dissolve']]).toEqual([3, -2, 1, 2, 0.25]);
    const oakChunk = field.children.find((child): child is SpriteField<object> => child instanceof SpriteField)!.chunks[0]!;
    expect(live.pool.descriptor).toBe(oakChunk.spritePool!.descriptor);

    field.freeInstance(handle);
    expect(liveObjectSpriteOf(handle)).toBeUndefined();
    field.dispose();
  });
});
