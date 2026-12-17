import {RenderTarget, SRGBColorSpace, type Texture, Vector3} from 'three/webgpu';
import {describe, expect, expectTypeOf, test, vi} from 'vitest';

import {FeatureSprites, type FeatureSpritesOptions} from '../FeatureSprites/FeatureSprites.js';
import {ImpostorSpriteKind} from './impostorKind.js';
import {ImpostorSheet, type ImpostorSpriteOptions} from './ImpostorSheet.js';

const makeSheet = () => {
  const target = new RenderTarget(128, 128, {count: 2});
  target.texture.colorSpace = SRGBColorSpace;
  const alpha = new Uint8Array(128 * 128);
  const sheet = new ImpostorSheet({target, views: 4, cellSize: 32, center: new Vector3(1, 2, 3), radius: 2.5, alpha});
  return {sheet, target, alpha};
};

describe('ImpostorSheet', () => {
  test('answers what it was built from', () => {
    const {sheet, alpha} = makeSheet();
    expect(sheet.views).toBe(4);
    expect(sheet.cellSize).toBe(32);
    expect(sheet.center.toArray()).toEqual([1, 2, 3]);
    expect(sheet.radius).toBe(2.5);
    expect(sheet.alpha).toBe(alpha);
  });

  test('options holds the textures and uniforms of the kind, frozen down to the textures', () => {
    const {sheet, target} = makeSheet();
    const {options} = sheet;

    expect(options).toEqual({
      textures: {impostorColor: target.textures[0], impostorSurface: target.textures[1]},
      uniforms: {impostorSheet: [4, 32, 2.5, 0], impostorCenter: [1, 2, 3]},
      alphaTest: 0.5,
    });
    for (const part of [
      options,
      options.textures,
      options.uniforms,
      options.uniforms.impostorSheet,
      options.uniforms.impostorCenter,
      sheet.center,
    ]) {
      expect(Object.isFrozen(part)).toBe(true);
    }
    expect(Object.isFrozen(options.textures.impostorColor)).toBe(false);
  });

  test('options builds sprites of ImpostorSpriteKind', () => {
    expectTypeOf<ImpostorSpriteOptions>().toExtend<FeatureSpritesOptions>();

    const {sheet, target} = makeSheet();
    const sprites = new FeatureSprites(ImpostorSpriteKind, {capacity: 2, ...sheet.options});

    expect(sprites.getTexture('impostorColor')).toBe(target.textures[0]);
    expect(sprites.getTexture('impostorSurface')).toBe(target.textures[1]);
    expect(sprites.material!.uniforms['impostorSheet']!.value).toMatchObject({x: 4, y: 32, z: 2.5, w: 0});
    expect(sprites.material!.uniforms['impostorCenter']!.value).toMatchObject({x: 1, y: 2, z: 3});
    expect(sprites.material!.alphaTest).toBe(0.5);
    sprites.dispose();
  });

  test('dispose() disposes the textures once', () => {
    const {sheet, target} = makeSheet();
    const disposed = vi.fn();
    // three frees both textures with the event of their target
    target.addEventListener('dispose', disposed);

    sheet.dispose();
    sheet.dispose();

    expect(disposed).toHaveBeenCalledOnce();
  });

  test('after dispose() the options throw and the plain values stay', () => {
    const {sheet, alpha} = makeSheet();
    sheet.dispose();

    expect(() => sheet.options).toThrow(new Error('ImpostorSheet#options is not available: this sheet has been disposed'));
    expect([sheet.views, sheet.cellSize, sheet.radius]).toEqual([4, 32, 2.5]);
    expect(sheet.center.toArray()).toEqual([1, 2, 3]);
    expect(sheet.alpha).toBe(alpha);
  });

  test('the sprites built from it dispose none of its textures', () => {
    const {sheet, target} = makeSheet();
    const disposed = vi.fn();
    target.addEventListener('dispose', disposed);
    for (const texture of target.textures as Texture[]) texture.addEventListener('dispose', disposed);

    new FeatureSprites(ImpostorSpriteKind, {capacity: 1, ...sheet.options}).dispose();

    expect(disposed).not.toHaveBeenCalled();
  });
});
