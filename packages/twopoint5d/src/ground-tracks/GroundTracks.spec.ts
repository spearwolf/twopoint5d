import {vec2} from 'three/tsl';
import {
  AddEquation,
  Color,
  HalfFloatType,
  type InstancedInterleavedBuffer,
  type Mesh,
  MaxEquation,
  type Node,
  type NodeMaterial,
  RenderTarget,
} from 'three/webgpu';
import {describe, expect, it, vi} from 'vitest';
import {recordingRenderer} from '../testing/recordingRenderer.js';
import {textureNodesOf} from '../testing/spriteGraph.js';
import type {InstancedVertexObjectGeometry} from '../vertex-objects/InstancedVertexObjectGeometry.js';
import type {VO} from '../vertex-objects/types.js';
import {
  type GroundPressOptions,
  type GroundPrint,
  type GroundPrintKind,
  GroundTracks,
  type GroundTracksOptions,
  type GroundTracksRenderer,
} from './GroundTracks.js';

type Geometry = InstancedVertexObjectGeometry<VO, VO>;

const KINDS = {
  boot: {life: 10, capacity: 4, radius: 0.2, push: 0.5, depth: 1},
  tyre: {life: 64, capacity: 8, depth: 0.5},
} satisfies Record<string, GroundPrintKind>;

/** Tracks with the kinds boot and tyre, a renderer, and the meshes of its scene: boot, tyre, presses. */
const world = () => {
  const tracks = new GroundTracks({size: 32, mapSize: 256, prints: KINDS});
  const renderer = recordingRenderer();
  tracks.update(0, renderer);
  const [boot, tyre, presses] = renderer.draws[0]!.scene.children as Mesh[];
  renderer.reset();
  return {
    tracks,
    renderer,
    boot: boot!,
    tyre: tyre!,
    presses: presses!,
    /** The draws of a frame of `seconds`. */
    frame: (seconds = 0) => {
      renderer.reset();
      tracks.update(seconds, renderer);
      return renderer.draws.length;
    },
  };
};

const geometryOf = (mesh: Mesh) => mesh.geometry as unknown as Geometry;
/** The numbers of the slots in use, slot by slot, the attributes in the order of their names: a print as x, z, yaw, radius, born, length, strength, side, a press as push, crush, x, z, radius. */
const slotsOf = (mesh: Mesh): number[][] => {
  const {instancedPool: pool} = geometryOf(mesh);
  const [buffer] = pool.buffer.bufferList;
  const {typedArray, itemSize} = buffer!;
  return Array.from({length: pool.usedCount}, (_, i) => [...typedArray!.slice(i * itemSize, (i + 1) * itemSize)]);
};
const uploadOf = (mesh: Mesh) => [...geometryOf(mesh).instancedBuffers.values()][0] as InstancedInterleavedBuffer;

const refusal = (call: () => unknown): string => {
  try {
    call();
  } catch (error) {
    return `${(error as Error).name}: ${(error as Error).message}`;
  }
  return 'nothing was refused';
};

describe('GroundTracks', () => {
  describe('refusals', () => {
    const build = (options: unknown) => refusal(() => new GroundTracks(options as GroundTracksOptions));
    const kind = (options: unknown) => build({size: 32, prints: {boot: options}});

    it('options', () => {
      const NEW = 'new GroundTracks():';
      expect(build(3)).toBe(`TypeError: ${NEW} the options must be an object {size, prints}, got 3`);
      expect(build({})).toBe(`RangeError: ${NEW} size must be a finite number above 0, got undefined`);
      expect(build({size: 0})).toBe(`RangeError: ${NEW} size must be a finite number above 0, got 0`);
      expect(build({size: 32, prints: []})).toBe(`TypeError: ${NEW} prints must be an object {name: {life, …}}, got []`);
      for (const mapSize of [1000, 128, 16384, '512']) {
        expect(build({size: 32, mapSize})).toContain(`RangeError: ${NEW} mapSize must be a power of two from 256 to 8192, got`);
      }
    });

    it('a kind, naming it', () => {
      const NEW = 'new GroundTracks(): prints["boot"]';
      expect(kind(7)).toBe(`TypeError: ${NEW} must be an object {life, …}, got 7`);
      expect(kind({})).toBe(`RangeError: ${NEW}.life must be a finite number above 0, got undefined`);
      expect(kind({life: Infinity})).toBe(`RangeError: ${NEW}.life must be a finite number above 0, got Infinity`);
      expect(kind({life: 1, capacity: 0})).toBe(`RangeError: ${NEW}.capacity must be a whole number of 1 or more, got 0`);
      expect(kind({life: 1, radius: 0})).toBe(`RangeError: ${NEW}.radius must be a finite number above 0, got 0`);
      expect(kind({life: 1, push: -1})).toBe(`RangeError: ${NEW}.push must be a finite number of 0 or more, got -1`);
      expect(kind({life: 1, crush: 1.1})).toBe(`RangeError: ${NEW}.crush must be a finite number from 0 to 1, got 1.1`);
      expect(kind({life: 1, depth: NaN})).toBe(`RangeError: ${NEW}.depth must be a finite number from 0 to 1, got NaN`);
      expect(kind({life: 1, shape: 'sole'})).toBe(`TypeError: ${NEW}.shape must be a function, got "sole"`);
    });

    it('a print; it leaves nothing', () => {
      const {tracks, frame} = world();
      const leave = (print: unknown, name = 'boot') => refusal(() => tracks.leave(name as 'boot', print as GroundPrint));
      const LEAVE = 'GroundTracks#leave():';
      expect(leave({x: 0, z: 0}, 'hoof')).toBe(`Error: ${LEAVE} there is no kind "hoof" — the kinds are: "boot", "tyre"`);
      expect(leave(null)).toBe(`TypeError: ${LEAVE} the print must be an object {x, z}, got null`);
      expect(leave({x: NaN, z: 0})).toBe(`RangeError: ${LEAVE} x must be a finite number, got NaN`);
      expect(leave({x: 0})).toBe(`RangeError: ${LEAVE} z must be a finite number, got undefined`);
      expect(leave({x: 0, z: 0, yaw: NaN})).toBe(`RangeError: ${LEAVE} yaw must be a finite number, got NaN`);
      expect(leave({x: 0, z: 0, length: -1})).toBe(`RangeError: ${LEAVE} length must be a finite number of 0 or more, got -1`);
      expect(leave({x: 0, z: 0, scale: 0})).toBe(`RangeError: ${LEAVE} scale must be a finite number above 0, got 0`);
      expect(leave({x: 0, z: 0, strength: 2})).toBe(`RangeError: ${LEAVE} strength must be a finite number from 0 to 1, got 2`);
      expect(leave({x: 0, z: 0, mirrored: 1})).toBe(`TypeError: ${LEAVE} mirrored must be true or false, got 1`);
      expect(frame()).toBe(0);
      expect(refusal(() => new GroundTracks({size: 1}).leave('boot', {x: 0, z: 0}))).toContain('there are none');
    });

    it('a press and what is written to it; it keeps what it held', () => {
      const {tracks, frame} = world();
      const press = (options: unknown) => refusal(() => tracks.press(options as GroundPressOptions));
      const PRESS = 'GroundTracks#press():';
      expect(press(5)).toBe(`TypeError: ${PRESS} the options must be an object {radius, push, crush}, got 5`);
      expect(press({x: NaN})).toBe(`RangeError: ${PRESS} x must be a finite number, got NaN`);
      expect(press({z: '1'})).toBe(`RangeError: ${PRESS} z must be a finite number, got "1"`);
      expect(press({radius: -1})).toBe(`RangeError: ${PRESS} radius must be a finite number above 0, got -1`);
      expect(press({crush: 2})).toBe(`RangeError: ${PRESS} crush must be a finite number from 0 to 1, got 2`);

      const leg = tracks.press({x: 1, z: 2, radius: 3, push: 4, crush: 0.5});
      frame();
      const write = (name: 'x' | 'z' | 'radius' | 'push' | 'crush', value: number) =>
        refusal(() => {
          leg[name] = value;
        });
      expect(write('x', NaN)).toBe('RangeError: GroundPress: x must be a finite number, got NaN');
      expect(write('z', Infinity)).toBe('RangeError: GroundPress: z must be a finite number, got Infinity');
      expect(write('radius', 0)).toBe('RangeError: GroundPress: radius must be a finite number above 0, got 0');
      expect(write('push', -1)).toBe('RangeError: GroundPress: push must be a finite number of 0 or more, got -1');
      expect(write('crush', 1.5)).toBe('RangeError: GroundPress: crush must be a finite number from 0 to 1, got 1.5');
      expect(write('crush', '0.2' as unknown as number)).toBe(
        'RangeError: GroundPress: crush must be a finite number from 0 to 1, got "0.2"',
      );
      expect(leg).toMatchObject({x: 1, z: 2, radius: 3, push: 4, crush: 0.5, alive: true});
      expect(frame()).toBe(0);
    });

    it('a place, seconds and a renderer it cannot use', () => {
      const {tracks, renderer} = world();
      expect(refusal(() => tracks.follow(NaN, 0))).toBe('RangeError: GroundTracks#follow(): x must be a finite number, got NaN');
      expect(refusal(() => tracks.follow(0, Infinity))).toBe(
        'RangeError: GroundTracks#follow(): z must be a finite number, got Infinity',
      );
      expect(refusal(() => tracks.update(-1, renderer))).toBe(
        'RangeError: GroundTracks#update(): seconds must be a finite number of 0 or more, got -1',
      );
      for (const [no, said] of [
        [undefined, 'undefined'],
        [{}, '{}'],
      ] as const) {
        expect(refusal(() => tracks.update(0, no as unknown as GroundTracksRenderer))).toBe(
          `TypeError: GroundTracks#update(): the renderer must be a three.js WebGPURenderer, got ${said}`,
        );
      }
      expect(refusal(() => tracks.at(3 as unknown as Node<'vec2'>))).toBe(
        'TypeError: GroundTracks#at(): xz must be a TSL node, got 3',
      );
    });
  });

  it('draws into one half float map, colours added up and the depth by the larger value', () => {
    const {renderer, tracks, boot, tyre, presses} = world();
    tracks.leave('boot', {x: 0, z: 0});
    tracks.update(0, renderer);
    const target = renderer.draws[0]!.target!;
    expect(target).toBeInstanceOf(RenderTarget);
    expect([target.width, target.height, target.texture.type]).toEqual([256, 256, HalfFloatType]);
    for (const mesh of [boot, tyre, presses]) {
      const material = mesh.material as NodeMaterial;
      expect(material.blendEquation).toBe(AddEquation);
      expect(material.blendEquationAlpha).toBe(MaxEquation);
      expect(material.forceSinglePass).toBe(true);
    }
    expect(new Set(textureNodesOf(tracks.at(vec2(0, 0))).map(({value}) => value))).toEqual(new Set([target.texture]));
  });

  it('hands the renderer back as it was', () => {
    const {tracks, renderer} = world();
    const target = new RenderTarget(4, 4);
    renderer.setRenderTarget(target);
    renderer.setClearColor(0x336699, 0.25);
    const clear = vi.spyOn(renderer, 'clear');
    tracks.leave('boot', {x: 0, z: 0});
    tracks.update(0, renderer);
    expect(clear).toHaveBeenCalledTimes(1);
    expect(renderer.getRenderTarget()).toBe(target);
    expect(renderer.getClearColor(new Color() as never).getHex()).toBe(0x336699);
    expect(renderer.getClearAlpha()).toBe(0.25);
  });

  it('draws once at the start, and a still frame draws nothing', () => {
    const tracks = new GroundTracks({size: 32, mapSize: 256});
    const renderer = recordingRenderer();
    tracks.update(0, renderer);
    expect(renderer.draws).toHaveLength(1);
    for (let i = 0; i < 5; i++) tracks.update(1, renderer);
    expect(renderer.draws).toHaveLength(1);
  });

  it('follows on its texel grid, and draws only for a step onto another texel', () => {
    const {tracks, frame} = world();
    // a texel is an eighth of a unit
    tracks.follow(0.05, -0.05);
    expect(frame()).toBe(0);
    tracks.follow(0.07, 0);
    expect(frame()).toBe(1);
    tracks.follow(0.12, 0.01);
    expect(frame()).toBe(0);
  });

  it('a step away and back before the next update draws nothing', () => {
    const {tracks, frame} = world();
    tracks.follow(4, 4);
    tracks.follow(0, 0);
    expect(frame()).toBe(0);
  });

  it.each(['clear', 'render'] as const)('a renderer whose %s() throws gets its state back, and the next update draws', (call) => {
    const {tracks, renderer} = world();
    const target = new RenderTarget(4, 4);
    renderer.setRenderTarget(target);
    renderer.setClearColor(0x336699, 0.25);
    // a print that fades is the reason to draw: it has to stay one
    tracks.leave('boot', {x: 0, z: 0});
    tracks.update(0, renderer);
    renderer.reset();
    vi.spyOn(renderer, call).mockImplementationOnce(() => {
      throw new Error('not initialized');
    });
    expect(() => tracks.update(5, renderer)).toThrow('not initialized');
    expect(renderer.getRenderTarget()).toBe(target);
    expect(renderer.getClearColor(new Color() as never).getHex()).toBe(0x336699);
    expect(renderer.getClearAlpha()).toBe(0.25);
    expect(renderer.draws).toHaveLength(0);
    tracks.update(0, renderer);
    expect(renderer.draws).toHaveLength(1);
    tracks.update(0, renderer);
    expect(renderer.draws).toHaveLength(1);
  });

  describe('prints', () => {
    it('write the values of the kind and their own', () => {
      const {tracks, boot, frame} = world();
      frame(2);
      tracks.leave('boot', {x: 1, z: 2});
      tracks.leave('boot', {x: 3, z: 4, yaw: 0.5, length: 6, scale: 2, strength: 0.25, mirrored: true});
      expect(slotsOf(boot)).toEqual([
        [1, 2, 0, Math.fround(0.2), 2, 0, 1, 1],
        [3, 4, 0.5, Math.fround(0.4), 2, 6, 0.25, -1],
      ]);
    });

    it('a full ring gives up its oldest print and none of another kind', () => {
      const {tracks, boot, tyre} = world();
      tracks.leave('tyre', {x: 100, z: 0});
      for (let x = 0; x < 6; x++) tracks.leave('boot', {x, z: 0});
      expect(slotsOf(boot).map(([x]) => x)).toEqual([4, 5, 2, 3]);
      expect(slotsOf(tyre).map(([x]) => x)).toEqual([100]);
    });

    it('upload their own slot alone, into a full ring as well', () => {
      const {tracks, boot, frame} = world();
      for (let x = 0; x < 4; x++) tracks.leave('boot', {x, z: 0});
      frame();
      const buffer = uploadOf(boot);
      for (const slot of [0, 1]) {
        buffer.clearUpdateRanges();
        const {version} = buffer;
        tracks.leave('boot', {x: 9, z: 0});
        frame();
        expect(buffer.version).toBe(version + 1);
        expect(buffer.updateRanges).toEqual([{start: slot * 8, count: 8}]);
      }
    });

    it('ask for no draw at full strength, for 64 while they fade, and for one when they are gone', () => {
      const {tracks, tyre, frame} = world();
      tracks.leave('tyre', {x: 0, z: 0});
      expect(frame()).toBe(1);
      // full strength for 0.35 · 64 = 22.4 seconds, a step of the fade is 0.65 seconds
      let draws = 0;
      for (let t = 0; t < 22; t++) draws += frame(1);
      expect(draws).toBe(0);
      for (let t = 0; t < 43 * 20; t++) draws += frame(0.05);
      expect(draws).toBeGreaterThan(55);
      expect(draws).toBeLessThanOrEqual(65);
      expect(tyre.visible).toBe(false);
      for (let t = 0; t < 20; t++) expect(frame(1)).toBe(0);
    });

    it('a kind without a print that shows costs no draw call', () => {
      const {tracks, renderer, boot, tyre, presses, frame} = world();
      expect([boot.visible, tyre.visible, presses.visible]).toEqual([false, false, false]);
      tracks.leave('tyre', {x: 0, z: 0});
      frame();
      expect([boot.visible, tyre.visible, presses.visible]).toEqual([false, true, false]);
      const leg = tracks.press();
      frame();
      expect(renderer.draws).toHaveLength(1);
      expect(presses.visible).toBe(true);
      tracks.freePress(leg);
      frame(1000);
      expect([boot.visible, tyre.visible, presses.visible]).toEqual([false, false, false]);
    });

    it('clear() takes them away and keeps the presses', () => {
      const {tracks, boot, tyre, presses, frame} = world();
      tracks.leave('boot', {x: 1, z: 0});
      tracks.leave('tyre', {x: 1, z: 0});
      tracks.press({x: 7});
      tracks.clear();
      expect(frame()).toBe(1);
      expect([boot.visible, tyre.visible, presses.visible]).toEqual([false, false, true]);
      tracks.leave('boot', {x: 5, z: 0});
      expect(slotsOf(boot).map(([x]) => x)).toEqual([5]);
    });

    it('a shape is asked once for its node', () => {
      const shape = vi.fn((p: Node<'vec2'>) => p.x as unknown as Node<'float'>);
      new GroundTracks({size: 32, mapSize: 256, prints: {sole: {life: 1, shape}}});
      expect(shape).toHaveBeenCalledTimes(1);
      expect(shape.mock.calls[0]![0].isNode).toBe(true);
    });
  });

  describe('presses', () => {
    it('start with their options or the defaults, and draw when written to another value', () => {
      const {tracks, presses, frame} = world();
      const leg = tracks.press({push: 0.5});
      expect(leg).toMatchObject({x: 0, z: 0, radius: 0.25, push: 0.5, crush: 1, alive: true});
      expect(frame()).toBe(1);
      leg.x = 2;
      leg.z = 3;
      leg.radius = 4;
      leg.push = 5;
      leg.crush = 0.1;
      expect(leg.crush).toBe(0.1);
      expect(slotsOf(presses)).toEqual([[5, Math.fround(0.1), 2, 3, 4]]);
      expect(frame()).toBe(1);
      leg.x = 2;
      leg.z = 3;
      leg.radius = 4;
      leg.push = 5;
      leg.crush = 0.1;
      expect(frame()).toBe(0);
    });

    it('one freed is gone with the next draw, and the others keep their handles', () => {
      const {tracks, presses, frame} = world();
      const legs = [1, 2, 3].map((x) => tracks.press({x}));
      frame();
      tracks.freePress(legs[0]!);
      expect(frame()).toBe(1);
      legs[2]!.x = 30;
      legs[1]!.x = 20;
      expect(slotsOf(presses).map(([, , x]) => x)).toEqual([30, 20]);
      expect(legs[0]).toMatchObject({x: 1, alive: false});
      expect(() => {
        legs[0]!.x = 5;
      }).toThrow(new Error('GroundPress: the press was freed — check press.alive before writing'));
    });

    it('a second free and a press of other tracks do nothing', () => {
      const {tracks, frame} = world();
      const other = new GroundTracks({size: 32, mapSize: 256});
      const foreign = other.press();
      const leg = tracks.press();
      tracks.freePress(leg);
      frame();
      tracks.freePress(leg);
      tracks.freePress(foreign);
      expect(frame()).toBe(0);
      expect(foreign.alive).toBe(true);
    });

    it('their pool grows, the handles go along and the old geometry is released', () => {
      const {tracks, presses, frame} = world();
      const small = presses.geometry;
      const released = vi.fn();
      small.addEventListener('dispose', released);
      const legs = Array.from({length: 40}, (_, x) => tracks.press({x}));
      expect(presses.geometry).not.toBe(small);
      expect(released).toHaveBeenCalledTimes(1);
      legs[0]!.x = 1000;
      frame();
      expect(slotsOf(presses).map(([, , x]) => x)).toEqual([1000, ...Array.from({length: 39}, (_, i) => i + 1)]);
      expect(geometryOf(presses).instanceCount).toBe(40);
    });
  });

  it('dispose() releases what it built once, frees the presses, and what is called later does nothing or says so', () => {
    const {tracks, renderer, boot, tyre, presses, frame} = world();
    const leg = tracks.press({x: 4});
    tracks.leave('boot', {x: 0, z: 0});
    frame();
    const target = renderer.draws[0]!.target!;
    const released = vi.fn();
    const owned = [target, ...[boot, tyre, presses].flatMap((mesh) => [mesh.geometry, mesh.material as NodeMaterial])];
    for (const part of owned) (part as RenderTarget).addEventListener('dispose', released);

    expect(tracks.isDisposed).toBe(false);
    tracks.dispose();
    tracks.dispose();
    expect(tracks.isDisposed).toBe(true);
    expect(released).toHaveBeenCalledTimes(owned.length);

    expect(leg).toMatchObject({x: 4, alive: false});
    tracks.freePress(leg);
    tracks.clear();
    tracks.follow(9, 9);
    tracks.leave('boot', {x: 0, z: 0});
    expect(frame(1)).toBe(0);
    expect(() => tracks.leave('boot', {x: NaN, z: 0})).toThrow(RangeError);
    expect(() => tracks.press()).toThrow(new Error('GroundTracks#press(): the tracks are disposed'));
    expect(() => tracks.at(vec2(0, 0))).toThrow(new Error('GroundTracks#at(): the tracks are disposed'));
  });
});
