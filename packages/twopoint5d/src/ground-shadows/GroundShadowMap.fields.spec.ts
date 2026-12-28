import {
  BoxGeometry,
  DataTexture,
  Group,
  MaxEquation,
  Mesh,
  MeshBasicNodeMaterial,
  type Object3D,
  PerspectiveCamera,
  RenderTarget,
  type Scene,
  Vector3,
  type Vector4,
} from 'three/webgpu';
import {afterEach, beforeEach, describe, expect, expectTypeOf, it, vi} from 'vitest';
import {ImpostorField, type ImpostorFieldHandle, liveObjectSpriteOf} from '../fields/ImpostorField.js';
import {FeatureSprites} from '../sprites/FeatureSprites/FeatureSprites.js';
import {Dissolve} from '../sprites/features/Dissolve.js';
import {Glitch} from '../sprites/features/Glitch.js';
import {wave} from '../sprites/features/Wave.js';
import {LightPatches} from '../sprites/impostor/LightPatches.js';
import {ImpostorSheet} from '../sprites/impostor/ImpostorSheet.js';
import {defineFeature, type SpriteFeature} from '../sprites/SpriteFeature.js';
import {recordingRenderer} from '../testing/recordingRenderer.js';
import {bendByTracks} from '../ground-tracks/bendByTracks.js';
import {GroundTracks} from '../ground-tracks/GroundTracks.js';
import {bendByWind} from '../wind/bendByWind.js';
import {Wind} from '../wind/Wind.js';
import {GroundShadowMap} from './GroundShadowMap.js';
import {groundShade} from './groundShade.js';
import {RUNS_WITH_TIME} from './runsWithTime.js';

const HALVES = {mapSize: 256, nearHalf: 16, middleHalf: 64, farHalf: 512};
const ALL = [512, 64, 16];

// a sheet as bakeImpostor() builds it, without a renderer: a target of two textures and a hull
const makeSheet = (center = new Vector3(0, 3, 4), radius = 2) =>
  new ImpostorSheet({
    target: new RenderTarget(64, 64, {count: 2}),
    hull: new DataTexture(),
    views: 4,
    cellSize: 16,
    center,
    radius,
  });

const makeParts = () => new Mesh(new BoxGeometry(1, 1, 1), new MeshBasicNodeMaterial());

const FEATURES = [wave({weight: 'height', axis: 'wind'}), Dissolve] as const;

const Pulse = defineFeature<{pulse: number}>({
  name: 'pulse',
  attributes: {pulse: {size: 1}},
  initialize() {
    this.pulse = 0;
  },
});

type Handle = ImpostorFieldHandle<{
  x: number;
  z: number;
  visible: number;
  dissolve: number;
  pulse: number;
  glitch: number;
  setPosition(x: number, y: number, z: number): void;
}>;

let now = 0;

beforeEach(() => {
  now = 0;
  vi.spyOn(performance, 'now').mockImplementation(() => now);
});

afterEach(() => {
  vi.restoreAllMocks();
  RUNS_WITH_TIME.delete('pulse');
});

/**
 * A field of oaks and birches, a map and a camera at (0, 5, 0). `frame(at)` sets the clock, updates
 * the field, then the map, and answers the halves drawn.
 */
const world = (features: readonly SpriteFeature[] = FEATURES, map = new GroundShadowMap(HALVES)) => {
  const field = new ImpostorField({features, chunkSize: 50, nearLimit: 4, reach: 9});
  const oak = makeSheet();
  const birch = makeSheet();
  field.addSpecies('oak', {sheet: oak, parts: makeParts()});
  field.addSpecies('birch', {sheet: birch, parts: makeParts()});
  const camera = new PerspectiveCamera();
  camera.position.set(0, 5, 0);
  const renderer = recordingRenderer();
  let scene: Scene | undefined;
  const frame = (at = now + 16) => {
    now = at;
    renderer.reset();
    field.update(camera);
    map.update(camera, renderer);
    scene ??= renderer.draws[0]?.scene;
    return renderer.halvesDrawn();
  };
  const plant = (species: string, x: number, z: number) => field.plant(species, [{x, y: 0, z}])[0] as unknown as Handle;
  /** The mirror of a species, told by its sheet. */
  const mirrorOf = (sheet: ImpostorSheet) =>
    spritesIn(scene!).find((sprites) => sprites.getTexture('impostorColor') === sheet.options.textures.impostorColor);
  return {field, oak, birch, map, camera, renderer, frame, plant, mirrorOf, scene: () => scene!};
};

/** A world with an oak at (3, 0, 3) and a birch at (−3, 0, −3), added and drawn once at −1000. */
const settled = (features: readonly SpriteFeature[] = FEATURES) => {
  const w = world(features);
  const tree = w.plant('oak', 3, 3);
  w.plant('birch', -3, -3);
  w.map.add(w.field);
  w.frame(-1000);
  return {...w, tree};
};

const spritesIn = (scene: Object3D): FeatureSprites[] => {
  const found: FeatureSprites[] = [];
  scene.traverse((child) => {
    if (child instanceof FeatureSprites) found.push(child);
  });
  return found;
};

describe('GroundShadowMap with impostor fields', () => {
  it('add() mirrors every object of the field, by species', () => {
    const w = world();
    for (const [x, z] of [
      [1, 1],
      [2, 2],
      [3, 3],
    ]) {
      w.plant('oak', x!, z!);
    }
    w.plant('birch', -1, -1);
    w.plant('birch', -2, -2);
    w.field.update(w.camera);
    w.map.add(w.field);
    expect(w.frame()).toEqual(ALL);

    const mirrors = spritesIn(w.scene());
    expect(mirrors).toHaveLength(2);
    expect(w.mirrorOf(w.oak)!.spritePool!.usedCount).toBe(3);
    expect(w.mirrorOf(w.birch)!.spritePool!.usedCount).toBe(2);
    for (const sprites of mirrors) {
      expect(Object.keys(sprites.passes)).toEqual(['groundShadowNear', 'groundShadowRest']);
      const {groundShadowNear: near, groundShadowRest: rest} = sprites.passes;
      expect(near!.layers.mask).toBe(1 << 1);
      expect(rest!.layers.mask).toBe(1 << 2);
      expect(sprites.material!.visible).toBe(false);
      for (const pass of [near!, rest!]) expect(pass.material.blendEquation).toBe(MaxEquation);
      expect((sprites.uniforms!['shadowColor']!.value as Vector4).toArray()).toEqual([1, 1, 1, 1]);
    }
  });

  it('the mirror lays its sprites out as the field species do', () => {
    const w = world();
    const tree = w.plant('oak', 3, 3);
    w.map.add(w.field);
    w.frame();
    const layoutOf = (pool: {buffer: {buffers: Map<string, {itemSize: number}>}; descriptor: {vertexCount: number}}) => ({
      buffers: [...pool.buffer.buffers].map(([name, {itemSize}]) => [name, itemSize]),
      vertexCount: pool.descriptor.vertexCount,
    });
    const own = layoutOf(liveObjectSpriteOf(tree)!.pool as never);
    expect(own.buffers.length).toBeGreaterThan(0);
    expect(layoutOf(w.mirrorOf(w.oak)!.spritePool! as never)).toEqual(own);
  });

  it('objects planted before add() cast once', () => {
    const w = world();
    w.plant('oak', 1, 1);
    w.plant('oak', 2, 2);
    w.map.add(w.field);
    w.frame();
    expect(w.mirrorOf(w.oak)!.spritePool!.usedCount).toBe(2);
  });

  it('a species planted later is mirrored with its first object', () => {
    const w = world();
    w.plant('oak', 1, 1);
    w.map.add(w.field);
    w.frame();
    expect(spritesIn(w.scene())).toHaveLength(1);

    w.plant('birch', 2, 2);
    expect(w.frame()).toEqual(ALL);
    expect(spritesIn(w.scene())).toHaveLength(2);
    expect(w.mirrorOf(w.birch)!.spritePool!.usedCount).toBe(1);
  });

  it('the rest pass leaves the wave out, the near pass draws it', () => {
    const w = settled();
    const {groundShadowNear: near, groundShadowRest: rest} = w.mirrorOf(w.oak)!.passes;
    expect(near!.pass.without).toEqual(['impostorView', 'fieldNear']);
    expect(rest!.pass.without).toEqual(['impostorView', 'fieldNear', 'wave']);

    const calm = settled([Dissolve]);
    const passes = calm.mirrorOf(calm.oak)!.passes;
    expect(passes['groundShadowNear']!.pass.without).toEqual(['impostorView', 'fieldNear']);
    expect(passes['groundShadowRest']!.pass.without).toEqual(['impostorView', 'fieldNear']);
  });

  it('a field with LightPatches leaves it out of both passes, and a wind write still draws the near map alone', () => {
    const w = settled([wave({weight: 'height', axis: 'wind'}), LightPatches]);
    const {groundShadowNear: near, groundShadowRest: rest} = w.mirrorOf(w.oak)!.passes;
    expect(near!.pass.without).toEqual(['impostorView', 'fieldNear', 'lightPatches']);
    expect(rest!.pass.without).toEqual(['impostorView', 'fieldNear', 'lightPatches', 'wave']);
    w.field.setUniform('windDirection', 0, 1);
    expect(w.frame()).toEqual([16]);
  });

  it('a field that reads the map is mirrored without groundShade', () => {
    const map = new GroundShadowMap(HALVES);
    const w = world([groundShade(map)], map);
    w.plant('oak', 3, 3);
    map.add(w.field);
    expect(w.frame()).toEqual(ALL);
    for (const pass of Object.values(w.mirrorOf(w.oak)!.passes)) expect(pass.pass.without).toContain('groundShade');
  });

  it('a field that bends out of the way of tracks is mirrored upright', () => {
    const tracks = new GroundTracks({size: 32, mapSize: 256});
    const w = settled([bendByTracks(tracks)]);
    for (const pass of Object.values(w.mirrorOf(w.oak)!.passes)) expect(pass.pass.without).toContain('bendByTracks');
    tracks.dispose();
  });

  it('a still frame draws nothing', () => {
    const w = settled();
    expect(w.frame()).toEqual([]);
    expect(w.frame()).toEqual([]);
  });

  it('a swaying field draws the near map alone', () => {
    const w = settled();
    w.field.setUniform('waveAmplitude', 0.3);
    for (let t = 1; t <= 3; t++) {
      w.field.setUniform('time', t);
      expect(w.frame()).toEqual([16]);
    }
    expect(w.frame()).toEqual([]);

    w.field.setUniform('waveAmplitude', 0);
    expect(w.frame()).toEqual([16]);
    for (let t = 4; t <= 6; t++) {
      w.field.setUniform('time', t);
      expect(w.frame()).toEqual([]);
    }
  });

  it('a wave uniform redraws the near map, another uniform every map', () => {
    const w = settled();
    w.field.setUniform('windDirection', 0, 1);
    expect(w.frame()).toEqual([16]);

    w.field.setUniform('dissolveScale', 7);
    expect(w.frame()).toEqual(ALL);
    expect(w.mirrorOf(w.oak)!.uniforms!['dissolveScale']!.value).toBe(7);
    expect(w.frame()).toEqual([]);

    w.field.species('birch').setUniform('waveHeight', 12);
    expect(w.frame()).toEqual([16]);
    expect(w.mirrorOf(w.birch)!.uniforms!['waveHeight']!.value).toBe(12);
    expect(w.mirrorOf(w.oak)!.uniforms!['waveHeight']!.value).toBe(1);
  });

  it('a field that bends in a wind draws the near map alone, whenever the wind has moved on', () => {
    const wind = new Wind();
    const w = settled([bendByWind(wind, {weight: 'height'}), Dissolve]);
    const {groundShadowNear: near, groundShadowRest: rest} = w.mirrorOf(w.oak)!.passes;
    expect(near!.pass.without).not.toContain('bendByWind');
    expect(rest!.pass.without).toContain('bendByWind');
    expect(w.frame()).toEqual([]);

    wind.update(0.1);
    expect(w.frame()).toEqual([16]);
    expect(w.frame()).toEqual([]);
    wind.strength = 0.9;
    expect(w.frame()).toEqual([16]);
    wind.update(0);
    expect(w.frame()).toEqual([]);

    w.field.species('birch').setUniform('windHeight', 12);
    expect(w.frame()).toEqual([16]);
    expect(w.mirrorOf(w.birch)!.uniforms!['windHeight']!.value).toBe(12);

    // one species that bends is enough; none, and the wind blows for nothing
    w.field.species('birch').setUniform('windBend', 0, 0);
    expect(w.frame()).toEqual([16]);
    wind.update(0.1);
    expect(w.frame()).toEqual([16]);
    w.field.setUniform('windBend', 0, 0);
    expect(w.frame()).toEqual([16]);
    wind.update(0.1);
    expect(w.frame()).toEqual([]);
    w.field.setUniform('windBend', 0, 1);
    expect(w.frame()).toEqual([16]);
  });

  it('an object planted near the camera redraws every map, one far off the far map alone', () => {
    const w = settled();
    w.plant('oak', 3, 3);
    expect(w.frame()).toEqual(ALL);
    w.plant('oak', 300, 300);
    expect(w.frame()).toEqual([512]);
    expect(w.mirrorOf(w.oak)!.spritePool!.usedCount).toBe(3);
  });

  it('an object planted high above the ground redraws the map its shifted shadow falls into', () => {
    const w = settled();
    // at y = 60 the shadow shifts by (24, 18): from a foot outside the near map into it
    w.field.plant('oak', [{x: -30, y: 60, z: -10}]);
    expect(w.frame()).toEqual(ALL);
  });

  it('on hills an object high up redraws the maps its shadow falls into, and no other', () => {
    const w = world(FEATURES, new GroundShadowMap({...HALVES, heightAt: () => 0}));
    w.plant('oak', 3, 3);
    w.map.add(w.field);
    w.frame(-1000);
    w.field.plant('oak', [{x: -30, y: 60, z: -10}]);
    expect(w.frame()).toEqual(ALL);
    // at y = 600 the shadow shifts by (240, 180), far from the foot, which lies beside the camera
    w.field.plant('oak', [{x: 0, y: 600, z: 0}]);
    expect(w.frame()).toEqual([512]);
    w.field.plant('oak', [{x: -240, y: 600, z: -180}]);
    expect(w.frame()).toEqual(ALL);
  });

  it('on hills a field moved and turned casts onto y = 0 of the world, in its own space', () => {
    const w = world(FEATURES, new GroundShadowMap({...HALVES, heightAt: () => 0}));
    w.plant('oak', 3, 3);
    w.map.add(w.field);
    w.map.setSun(new Vector3(1, 1, 0));
    w.frame(-1000);
    const {groundPlane, shadowLight} = w.mirrorOf(w.oak)!.uniforms!;
    expect((groundPlane!.value as Vector4).toArray()).toEqual([0, 1, 0, -0]);

    w.field.position.y = 20;
    w.field.rotation.y = Math.PI / 2;
    expect(w.frame()).toEqual(ALL);
    // world +x lies along +z of a field turned by a quarter
    const half = Math.SQRT1_2;
    const closeTo = (values: number[]) => values.map((value) => expect.closeTo(value, 6) as unknown as number);
    expect((groundPlane!.value as Vector4).toArray()).toEqual(closeTo([0, 1, 0, -20]));
    expect((shadowLight!.value as Vector4).toArray()).toEqual(closeTo([0, half, half, 0]));

    w.map.setSun(new Vector3(0, 1, 0));
    expect((shadowLight!.value as Vector4).toArray()).toEqual(closeTo([0, 1, 0, 0]));
  });

  it('without heightAt a field turned casts along the sun of the world', () => {
    const w = settled();
    w.map.setSun(new Vector3(1, 1, 0));
    w.field.rotation.y = Math.PI / 2;
    expect(w.frame()).toEqual(ALL);
    // world +x lies along +z of a field turned by a quarter
    const {groundPlane, shadowLight} = w.mirrorOf(w.oak)!.uniforms!;
    const light = (shadowLight!.value as Vector4).toArray();
    [0, Math.SQRT1_2, Math.SQRT1_2, 0].forEach((value, i) => expect(light[i]).toBeCloseTo(value, 6));
    expect((groundPlane!.value as Vector4).toArray()).toEqual([0, 1, 0, 0]);
  });

  it('without heightAt a field moved up casts onto y = 0 of its own', () => {
    const w = settled();
    w.field.position.y = 20;
    expect(w.frame()).toEqual(ALL);
    expect((w.mirrorOf(w.oak)!.uniforms!['groundPlane']!.value as Vector4).toArray()).toEqual([0, 1, 0, 0]);
  });

  it('a freed object redraws the maps that saw it', () => {
    const w = settled();
    w.field.freeInstance(w.tree as never);
    expect(w.frame()).toEqual(ALL);
    expect(w.mirrorOf(w.oak)!.spritePool!.usedCount).toBe(0);
    expect(w.frame()).toEqual([]);
  });

  it('a freed object far off redraws the far map alone, and the others stay in step', () => {
    const w = settled();
    const far = w.plant('oak', 300, 300);
    const last = w.plant('oak', 1, 1);
    w.frame();
    w.field.freeInstance(far as never);
    expect(w.frame()).toEqual([512]);

    // the last object took the slot of the freed one: a write to it lands in its own copy
    last.dissolve = 0.5;
    expect(w.frame()).toEqual([16]);
    const pool = w.mirrorOf(w.oak)!.spritePool!;
    const copies = Array.from({length: pool.usedCount}, (_, i) => pool.getVO(i) as unknown as {x: number; dissolve: number});
    expect(copies.map(({x, dissolve}) => [x, dissolve]).sort()).toEqual([
      [1, 0.5],
      [3, 0],
    ]);
  });

  it('a tree moved out of the near map redraws it', () => {
    const w = settled();
    w.tree.setPosition(100, 0, 0);
    expect(w.frame()).toEqual(ALL);
    expect(w.frame()).toEqual([]);
    w.tree.setPosition(200, 0, 0);
    expect(w.frame()).toEqual([512]);
  });

  it('a hidden object redraws the maps that see it', () => {
    const w = settled();
    w.tree.visible = 0;
    expect(w.frame()).toEqual(ALL);
    expect((w.mirrorOf(w.oak)!.spritePool!.getVO(0) as unknown as {visible: number}).visible).toBe(0);

    // a hidden object casts nothing: a write to it draws nothing
    w.tree.dissolve = 0.5;
    expect(w.frame()).toEqual([]);
  });

  it('a running dissolve redraws the middle and far maps at most four times a second', () => {
    const w = settled();
    w.tree.dissolve = 1;
    w.frame(-1000);
    const drawn = new Map<number, number[]>(ALL.map((half) => [half, []]));
    for (let at = 0; at <= 992; at += 16) {
      w.tree.dissolve = at / 1000;
      for (const half of w.frame(at)) drawn.get(half)!.push(at);
    }
    expect(drawn.get(16)).toHaveLength(63);
    for (const half of [64, 512]) {
      const times = drawn.get(half)!;
      expect(times.length).toBeGreaterThanOrEqual(4);
      expect(times.length).toBeLessThanOrEqual(5);
      for (let i = 1; i < times.length; i++) expect(times[i]! - times[i - 1]!).toBeGreaterThanOrEqual(250);
    }
  });

  it('the last step of a dissolve reaches the middle and far maps', () => {
    const w = settled();
    const drawn = new Map<number, number[]>(ALL.map((half) => [half, []]));
    for (let at = 0; at <= 600; at += 16) {
      if (at <= 32) w.tree.dissolve = (at + 16) / 100;
      for (const half of w.frame(at)) drawn.get(half)!.push(at);
    }
    expect(drawn.get(64)).toEqual([0, 256]);
    expect(drawn.get(512)).toEqual([0, 256]);
    expect(drawn.get(16)).toEqual([0, 16, 32]);
  });

  it('an object whose attribute runs with time redraws while it runs', () => {
    RUNS_WITH_TIME.set('pulse', (value) => value > 0);
    const w = settled([wave({weight: 'height', axis: 'wind'}), Dissolve, Pulse]);
    w.field.setUniform('waveAmplitude', 0);
    w.frame(-1000);

    const run = (from: number) => {
      const drawn = new Map<number, number[]>(ALL.map((half) => [half, []]));
      for (let at = from; at < from + 1000; at += 16) {
        w.field.setUniform('time', at / 1000);
        for (const half of w.frame(at)) drawn.get(half)!.push(at);
      }
      return drawn;
    };

    w.tree.pulse = 1;
    const running = run(0);
    expect(running.get(16)).toHaveLength(63);
    for (const half of [64, 512]) {
      const times = running.get(half)!;
      expect(times.length).toBeGreaterThanOrEqual(4);
      expect(times.length).toBeLessThanOrEqual(5);
      for (let i = 1; i < times.length; i++) expect(times[i]! - times[i - 1]!).toBeGreaterThanOrEqual(250);
    }

    w.tree.pulse = 0;
    w.frame(2000);
    const still = run(3000);
    for (const half of ALL) expect(still.get(half)).toEqual([]);

    w.tree.pulse = 1;
    w.tree.visible = 0;
    w.frame(5000);
    const hidden = run(6000);
    for (const half of ALL) expect(hidden.get(half)).toEqual([]);
  });

  describe('with Glitch', () => {
    const glitching = () => {
      const w = settled([Glitch]);
      w.frame(-1000);
      const run = (from: number) => {
        const drawn = new Map<number, number[]>(ALL.map((half) => [half, []]));
        for (let at = from; at < from + 1000; at += 16) {
          w.field.setUniform('time', at / 1000);
          for (const half of w.frame(at)) drawn.get(half)!.push(at);
        }
        return drawn;
      };
      return {...w, run};
    };

    it('a running glitch redraws the middle and far maps at most four times a second', () => {
      const w = glitching();
      w.tree.glitch = 0.5;
      const running = w.run(0);
      expect(running.get(16)).toHaveLength(63);
      for (const half of [64, 512]) {
        const times = running.get(half)!;
        expect(times.length).toBeGreaterThanOrEqual(4);
        expect(times.length).toBeLessThanOrEqual(5);
        for (let i = 1; i < times.length; i++) expect(times[i]! - times[i - 1]!).toBeGreaterThanOrEqual(250);
      }
    });

    it.each([0, 1])('a glitch at %d does not run', (value) => {
      const w = glitching();
      w.tree.glitch = value;
      w.frame(2000);
      const still = w.run(3000);
      for (const half of ALL) expect(still.get(half)).toEqual([]);
    });
  });

  it('the map follows the field matrix', () => {
    const w = settled();
    w.field.position.x = 5;
    expect(w.frame()).toEqual(ALL);
    const group = w.mirrorOf(w.oak)!.parent!;
    expect(group.matrix.equals(w.field.matrixWorld)).toBe(true);
    expect(group.matrix.elements[12]).toBe(5);
    expect(w.frame()).toEqual([]);
  });

  it('a field placed before add() is mirrored where it stands', () => {
    const w = world();
    w.field.position.set(5, 0, -2);
    w.plant('oak', 3, 3);
    w.map.add(w.field);
    w.frame();
    w.scene().updateMatrixWorld();
    expect(w.mirrorOf(w.oak)!.parent!.matrixWorld.equals(w.field.matrixWorld)).toBe(true);
  });

  it('remove() takes the mirror away and redraws every map', () => {
    const w = settled();
    w.map.remove(w.field);
    expect(w.frame()).toEqual(ALL);
    expect(spritesIn(w.scene())).toEqual([]);

    w.map.remove(w.field);
    expect(w.frame()).toEqual([]);
    w.map.remove(new ImpostorField({chunkSize: 50, nearLimit: 1, reach: 9}));
    expect(w.frame()).toEqual([]);
  });

  it('add() twice keeps one mirror', () => {
    const w = settled();
    w.map.add(w.field);
    w.frame();
    expect(spritesIn(w.scene())).toHaveLength(2);
    expect(w.mirrorOf(w.oak)!.spritePool!.usedCount).toBe(1);
  });

  it('a disposed field leaves the map', () => {
    const w = settled();
    const mirrors = spritesIn(w.scene());
    w.field.dispose();
    for (const sprites of mirrors) expect(sprites.spritePool).toBeUndefined();
    expect(spritesIn(w.scene())).toEqual([]);
    expect(w.frame()).toEqual(ALL);
    expect(w.frame()).toEqual([]);
  });

  it('a sun at or below the horizon draws nothing for a field', () => {
    const w = settled();
    w.map.setSun(new Vector3(1, 0, 0));
    expect(w.frame()).toEqual(ALL);
    w.plant('oak', 1, 1);
    w.field.setUniform('dissolveScale', 3);
    w.field.position.x = 2;
    expect(w.frame()).toEqual([]);

    w.map.setSun(new Vector3(0, 1, 0));
    expect(w.frame()).toEqual(ALL);
    expect((w.mirrorOf(w.oak)!.uniforms!['shadowLight']!.value as Vector4).toArray()).toEqual([0, 1, 0, 0]);
  });

  it('add() refuses what is no ImpostorField', () => {
    const map = new GroundShadowMap(HALVES);
    expect(() => map.add(new Group() as never)).toThrow(
      new TypeError('GroundShadowMap#add(): the field must be an ImpostorField, got Group'),
    );
    map.dispose();
    expect(() => map.add(new ImpostorField({chunkSize: 50, nearLimit: 1, reach: 9}))).toThrow(
      new Error('GroundShadowMap#add(): the map is disposed'),
    );
  });

  it('dispose() releases the mirrors, never the field or its sheets', () => {
    const w = settled();
    const mirrors = spritesIn(w.scene());
    const sheetDisposes = [w.oak, w.birch].map((sheet) => vi.spyOn(sheet, 'dispose'));
    w.map.dispose();
    for (const sprites of mirrors) expect(sprites.spritePool).toBeUndefined();
    for (const spy of sheetDisposes) expect(spy).not.toHaveBeenCalled();

    w.plant('oak', 1, 1);
    w.tree.dissolve = 0.5;
    expect(() => w.field.update(w.camera)).not.toThrow();
    let count = 0;
    w.field.forEach(() => count++);
    expect(count).toBe(3);
  });

  it('a field of any features is taken', () => {
    const map = new GroundShadowMap(HALVES);
    const field = new ImpostorField({features: FEATURES, chunkSize: 50, nearLimit: 4, reach: 9});
    expectTypeOf(map.add).toBeCallableWith(field);
    expectTypeOf(map.remove).toBeCallableWith(field);
  });
});
