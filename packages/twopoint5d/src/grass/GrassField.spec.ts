import {float, vec3} from 'three/tsl';
import {
  Color,
  type InstancedBufferGeometry,
  type Mesh,
  Object3D,
  OrthographicCamera,
  PerspectiveCamera,
  Raycaster,
  Vector3,
} from 'three/webgpu';
import {describe, expect, it, vi} from 'vitest';
import {GroundTracks} from '../ground-tracks/GroundTracks.js';
import {Wind} from '../wind/Wind.js';
import {GrassField, type GrassFieldOptions} from './GrassField.js';
import {CELL, shareAt} from './grassRings.js';

// a thin meadow: the specs are about where the blades stand, not how many
const DENSITY = 4;

const cameraAt = (x: number, y: number, z: number, look: [number, number, number], fov = 50) => {
  const camera = new PerspectiveCamera(fov, 16 / 9, 0.1, 2000);
  camera.position.set(x, y, z);
  camera.lookAt(...look);
  return camera;
};

interface Patch {
  readonly x: number;
  readonly z: number;
  readonly side: number;
  readonly cells: number;
  readonly drawn: number;
  readonly geometry: InstancedBufferGeometry;
}

/** The patches a field draws, read off its meshes. */
const patchesOf = (grass: GrassField, bladeHeight = 1): Patch[] =>
  (grass.children as Mesh<InstancedBufferGeometry>[])
    .filter(({visible}) => visible)
    .map(({geometry, matrixWorld: {elements}}) => {
      const place = geometry.getAttribute('bladePlace');
      // the blades of the rank 0 come first, one to a cell
      let cells = 0;
      while (cells < place.count && place.getZ(cells) === 0) cells++;
      return {
        x: elements[12]!,
        z: elements[14]!,
        side: Math.sqrt(cells) * CELL * bladeHeight,
        cells,
        drawn: geometry.instanceCount,
        geometry,
      };
    });

describe('GrassField', () => {
  it('every place in sight within the reach lies in one patch, wherever the camera stands', () => {
    const bladeHeight = 0.7;
    const grass = new GrassField({density: DENSITY, reach: 240, bladeHeight});
    const reach = 240 * bladeHeight;
    const sizes = new Set<number>();
    for (let k = 0; k < 24; k++) {
      const [x, y, z] = [k * 13.7 - 90, 0.4 + ((k * 7) % 40), k * -29.3 + 200];
      const camera = cameraAt(x, y, z, [x + Math.cos(k) * 40, 0, z + Math.sin(k) * 40]);
      grass.update(camera);
      const patches = patchesOf(grass, bladeHeight);
      for (const {side} of patches) sizes.add(Math.round(side / bladeHeight));
      const point = new Vector3();
      let seen = 0;
      for (let i = 0; i < 900; i++) {
        point.set(x + (((i * 0.618034) % 1) - 0.5) * 2 * reach, 0, z + (((i * 0.754878) % 1) - 0.5) * 2 * reach);
        const inReach = point.distanceTo(camera.position) < reach;
        const {x: sx, y: sy, z: sz} = point.clone().project(camera);
        if (!inReach || Math.abs(sx) > 1 || Math.abs(sy) > 1 || sz > 1) continue;
        seen++;
        const over = patches.filter(
          ({x: px, z: pz, side}) => Math.max(Math.abs(point.x - px), Math.abs(point.z - pz)) < side / 2,
        );
        expect(over, `the patches over ${point.x}, ${point.z} seen from ${x}, ${y}, ${z}`).toHaveLength(1);
      }
      expect(seen).toBeGreaterThan(0);
    }
    expect([...sizes].sort((a, b) => a - b)).toEqual([8, 24, 72]);
    grass.dispose();
  });

  it.each([1, 0.4, 0.07])('leaves out no blade that has not shrunk into the ground, at a quality of %d', (quality) => {
    const heightAt = (x: number, z: number) => 9 * Math.sin(x / 23) * Math.cos(z / 19);
    const grass = new GrassField({density: DENSITY, ground: {height: heightAt, heightNode: () => float(0)}});
    grass.quality = quality;
    let left = 0;
    for (let k = 0; k < 8; k++) {
      const [x, z] = [k * 31.3, k * -17.9];
      const camera = cameraAt(x, heightAt(x, z) + 2 + k * 4, z, [x + 20, 0, z - 30]);
      grass.update(camera);
      for (const patch of patchesOf(grass)) {
        const place = patch.geometry.getAttribute('bladePlace');
        const rank = place.getZ(patch.drawn);
        if (Number.isNaN(rank) || patch.drawn >= place.count) continue;
        // the shader mirrors the blades within their cells: any place of the patch may be the root
        for (let i = 0; i <= 6; i++) {
          for (let j = 0; j <= 6; j++) {
            const [rx, rz] = [patch.x + (i / 6 - 0.5) * patch.side, patch.z + (j / 6 - 0.5) * patch.side];
            const away = Math.hypot(rx - camera.position.x, heightAt(rx, rz) - camera.position.y, rz - camera.position.z);
            // the shader takes the height off a blade as its rank comes up to this
            expect(rank).toBeGreaterThanOrEqual(shareAt(away) * quality - 1e-6);
            left++;
          }
        }
      }
    }
    expect(left).toBeGreaterThan(0);
    grass.dispose();
  });

  it('draws fewer blades at a lower quality and from higher up', () => {
    const grass = new GrassField({density: 40});
    const countFrom = (y: number, quality: number) => {
      grass.quality = quality;
      grass.update(cameraAt(0, y, 0, [0, 0, -40]));
      return grass.bladeCount;
    };
    const full = countFrom(2, 1);
    expect(countFrom(2, 0.5) / full).toBeCloseTo(0.5, 1);
    expect(countFrom(2, 0.25) / full).toBeCloseTo(0.25, 1);
    expect(countFrom(60, 1)).toBeLessThan(full * 0.7);
    expect(countFrom(400, 1), 'beyond the reach').toBe(0);
    grass.dispose();
  });

  it('a long lens brings the density of near grass to what it shows, a short one takes none away', () => {
    // the blades to a cell where the camera looks, 100 away
    const thickWith = (fov: number) => {
      grass.update(cameraAt(0, 2, 0, [0, 0, -100], fov));
      const {drawn, cells} = patchesOf(grass).find(({x, z, side}) => Math.abs(x) <= side / 2 && Math.abs(z + 100) < side / 2)!;
      return drawn / cells;
    };
    const grass = new GrassField({density: DENSITY});
    expect(thickWith(10)).toBeGreaterThan(thickWith(50) * 3);
    expect(thickWith(90)).toBe(thickWith(50));
    grass.dispose();
  });

  it('keeps to its area', () => {
    const grass = new GrassField({density: DENSITY, area: {x: 10, z: -30, width: 20, depth: 6}});
    grass.update(cameraAt(10, 2, 0, [10, 0, -30]));
    const patches = patchesOf(grass);
    expect(patches.length).toBeGreaterThan(0);
    for (const {x, z, side} of patches) {
      expect(side, 'a patch far larger than the area would be mostly in vain').toBe(8);
      expect(Math.abs(x - 10)).toBeLessThanOrEqual(10 + side / 2);
      expect(Math.abs(z + 30)).toBeLessThanOrEqual(3 + side / 2);
    }
    grass.update(cameraAt(10, 2, 0, [10, 0, 30]));
    expect(grass.bladeCount).toBe(0);
    grass.dispose();
  });

  it('stands on the ground: on a level one at its height, on hills in the middle of what lies under the patch', () => {
    const roof = new GrassField({density: DENSITY, ground: 30, area: {x: 0, z: 0, width: 8, depth: 8}});
    roof.update(cameraAt(0, 33, 12, [0, 30, 0]));
    expect(roof.bladeCount).toBeGreaterThan(0);
    for (const {matrixWorld} of roof.children) expect(matrixWorld.elements[13]).toBe(30);
    roof.dispose();

    const slope = {height: (x: number) => x / 2, heightNode: () => float(0)};
    const hill = new GrassField({density: DENSITY, ground: slope});
    hill.update(cameraAt(100, 53, 0, [130, 60, 0]));
    const patches = patchesOf(hill);
    expect(patches.length).toBeGreaterThan(0);
    for (const {matrixWorld} of hill.children) expect(matrixWorld.elements[13]).toBeCloseTo(matrixWorld.elements[12]! / 2, 3);
    hill.dispose();
  });

  it('stands in the world, whatever its parents do, and follows its own layers', () => {
    const parent = new Object3D();
    parent.position.set(500, 9, 0);
    const grass = new GrassField({density: DENSITY});
    parent.add(grass);
    grass.layers.set(3);
    grass.update(cameraAt(0, 2, 0, [0, 0, -30]));
    parent.updateMatrixWorld(true);
    for (const {x} of patchesOf(grass)) expect(Math.abs(x)).toBeLessThan(400);
    for (const {layers} of grass.children) expect(layers.mask).toBe(1 << 3);
    grass.dispose();
  });

  it('is hit by no ray', () => {
    const grass = new GrassField({density: DENSITY});
    grass.update(cameraAt(0, 2, 0, [0, 0, -30]));
    const raycaster = new Raycaster(new Vector3(0, 20, -20), new Vector3(0, -1, 0));
    expect(raycaster.intersectObject(grass, true)).toEqual([]);
    grass.dispose();
  });

  it('uploads nothing once the patches stand: a mesh is used again, a buffer never written', () => {
    const grass = new GrassField({density: DENSITY});
    for (let i = 0; i < 40; i++) grass.update(cameraAt(0, 2, 0, [Math.sin(i), 0, Math.cos(i)]));
    const buffers = new Set(
      (grass.children as Mesh<InstancedBufferGeometry>[]).flatMap(({geometry}) => Object.values(geometry.attributes)),
    );
    const versions = [...buffers].map((attribute) => (attribute as {version: number}).version);
    const meshes = grass.children.length;
    for (let i = 0; i < 40; i++) grass.update(cameraAt(i * 80, 2, i * -240, [i * 80 + Math.sin(i), 0, i * -240 + Math.cos(i)]));
    expect(grass.children.length).toBeLessThanOrEqual(meshes + 8);
    expect([...buffers].map((attribute) => (attribute as {version: number}).version)).toEqual(versions);
    // the strip, its heads and two buffers for each of the three rings
    expect(buffers.size % 4).toBe(0);
    expect(buffers.size).toBeLessThanOrEqual(12);
    grass.dispose();
  });

  it('takes a new look and a new sun, and keeps the old ones where it refuses', () => {
    const grass = new GrassField({density: DENSITY, sunColor: '#ffffff'});
    grass.setLook({shade: 0x223344, shine: 0});
    grass.setSun(new Vector3(0, 2, 0));
    expect(() => grass.setLook({shade: 'no-colour'})).toThrow(
      new TypeError(
        'GrassField#setLook(): shade must be a color — a hex number, a CSS color or a three.js Color —, got "no-colour"',
      ),
    );
    expect(() => grass.setLook({shine: -1})).toThrow('GrassField#setLook(): shine must be a finite number of 0 or more, got -1');
    expect(() => grass.setLook(1 as never)).toThrow('GrassField#setLook(): the look must be an object, got 1');
    expect(() => grass.setSun(new Vector3(0, 0, 0))).toThrow(
      'GrassField#setSun(): towardsSun must hold finite numbers and have a length above 0, got [0, 0, 0]',
    );
    expect(() => grass.setSun(new Color() as never)).toThrow('GrassField#setSun(): towardsSun must be a three.js Vector3');
    grass.dispose();
  });

  it('refuses a quality outside 0 to 1 and keeps the old one', () => {
    const grass = new GrassField({density: DENSITY});
    grass.quality = 0.3;
    for (const quality of [0, -1, 1.01, Number.NaN, '1' as never]) {
      expect(() => {
        grass.quality = quality;
      }).toThrow('GrassField: quality must be a finite number above 0 and of 1 or less');
    }
    expect(grass.quality).toBe(0.3);
    grass.dispose();
  });

  it('refuses a camera that is no perspective camera', () => {
    const grass = new GrassField({density: DENSITY});
    expect(() => grass.update(new OrthographicCamera() as never)).toThrow(
      new TypeError('GrassField#update(): the camera must be a three.js PerspectiveCamera, got OrthographicCamera'),
    );
    grass.dispose();
  });

  it('answers the colour and the glow of the ground as nodes, and refuses what is none', () => {
    const grass = new GrassField({density: DENSITY});
    const isNode = (node: unknown) => (node as {isNode?: boolean}).isNode === true;
    expect(isNode(grass.turfNode(vec3(0)))).toBe(true);
    expect(isNode(grass.turfNode(vec3(0), vec3(1)))).toBe(true);
    expect(isNode(grass.turfGlowNode(vec3(0)))).toBe(true);
    const refusal = 'must be a TSL node, got 1';
    expect(() => grass.turfNode(1 as never)).toThrow(new TypeError(`GrassField#turfNode(): position ${refusal}`));
    expect(() => grass.turfNode(vec3(0), 1 as never)).toThrow(new TypeError(`GrassField#turfNode(): bare ${refusal}`));
    expect(() => grass.turfGlowNode(1 as never)).toThrow(new TypeError(`GrassField#turfGlowNode(): position ${refusal}`));
    grass.dispose();
  });

  it('dispose() releases what it owns, once, and leaves wind, tracks and ground alone', () => {
    const wind = new Wind();
    const tracks = new GroundTracks({size: 40, mapSize: 256});
    const grass = new GrassField({density: DENSITY, wind, tracks});
    const scene = new Object3D();
    scene.add(grass);
    grass.update(cameraAt(0, 2, 0, [0, 0, -30]));
    const patches = [...grass.children] as Mesh<InstancedBufferGeometry>[];
    const released = vi.fn();
    for (const {geometry} of patches) geometry.addEventListener('dispose', released);
    (patches[0]!.material as {addEventListener(type: string, listener: () => void): void}).addEventListener('dispose', released);
    grass.dispose();
    grass.dispose();
    expect(released).toHaveBeenCalledTimes(patches.length + 1);
    expect(scene.children).toEqual([]);
    expect(grass.bladeCount).toBe(0);
    grass.update(cameraAt(0, 2, 0, [0, 0, -30]));
    expect(grass.children).toEqual([]);
    expect(() => grass.turfNode(vec3(0))).toThrow(new Error('GrassField#turfNode(): the field is disposed'));
    expect(() => grass.turfGlowNode(vec3(0))).toThrow(new Error('GrassField#turfGlowNode(): the field is disposed'));
    expect(tracks.isDisposed).toBe(false);
    expect(() => new GrassField({density: DENSITY, wind, tracks}).dispose()).not.toThrow();
    tracks.dispose();
    wind.dispose();
  });

  const goneWind = new Wind();
  goneWind.dispose();
  const goneTracks = new GroundTracks({size: 40, mapSize: 256});
  goneTracks.dispose();

  it.each<[string, unknown, string]>([
    ['options that are no object', 1, 'new GrassField(): the options must be an object, got 1'],
    ['a bladeHeight of 0', {bladeHeight: 0}, 'new GrassField(): bladeHeight must be a finite number above 0, got 0'],
    ['a bladeWidth of 0', {bladeWidth: 0}, 'new GrassField(): bladeWidth must be a finite number above 0, got 0'],
    ['an endless reach', {reach: Infinity}, 'new GrassField(): reach must be a finite number above 0, got Infinity'],
    ['a density below 0', {density: -1}, 'new GrassField(): density must be a finite number above 0, got -1'],
    ['a lean below 0', {lean: -1}, 'new GrassField(): lean must be a finite number of 0 or more, got -1'],
    ['a bend that is no pair', {bend: 1}, 'new GrassField(): bend must be a pair [breeze, storm] of numbers, got 1'],
    ['a bend below 0', {bend: [0, -1]}, 'new GrassField(): bend[1] must be a finite number of 0 or more, got -1'],
    ['a shine below 0', {shine: -1}, 'new GrassField(): shine must be a finite number of 0 or more, got -1'],
    [
      'a colour that is none',
      {earColor: {}},
      'new GrassField(): earColor must be a color — a hex number, a CSS color or a three.js Color —, got {}',
    ],
    ['an area that is no object', {area: 1}, 'new GrassField(): area must be an object {x, z, width, depth}, got 1'],
    [
      'an area without a width',
      {area: {x: 0, z: 0, depth: 1}},
      'new GrassField(): area.width must be a finite number above 0, got undefined',
    ],
    ['a level that is not finite', {ground: Number.NaN}, 'new GrassField(): ground must be a finite number, got NaN'],
    [
      'a ground without heightNode()',
      {ground: {}},
      'new GrassField(): ground must be a height or an object with height(x, z) and heightNode(xz), such as a Terrain, got {}',
    ],
    [
      'a ground of null',
      {ground: null},
      'new GrassField(): ground must be a height or an object with height(x, z) and heightNode(xz), such as a Terrain, got null',
    ],
    [
      'a heightNode() that answers a number',
      {ground: {height: () => 0, heightNode: () => 0}},
      'new GrassField(): ground.heightNode must answer a TSL node, got 0',
    ],
    [
      'a normalNode that is no function',
      {ground: {height: () => 0, heightNode: () => float(0), normalNode: 1}},
      'new GrassField(): ground.normalNode must be a function, got 1',
    ],
    ['a growth that answers a number', {growth: () => 1}, 'new GrassField(): growth must answer a TSL node, got 1'],
    ['a color that is no function', {color: '#0f0'}, 'new GrassField(): color must be a function, got "#0f0"'],
    ['an earLength of 0', {earLength: 0}, 'new GrassField(): earLength must be a finite number above 0 and of 1 or less, got 0'],
    [
      'an earLength above 1',
      {earLength: 2},
      'new GrassField(): earLength must be a finite number above 0 and of 1 or less, got 2',
    ],
    ['ears that are a number', {ears: 0.1}, 'new GrassField(): ears must be a function, got 0.1'],
    ['a sunAt without an answer', {sunAt: () => {}}, 'new GrassField(): sunAt must answer a TSL node, got undefined'],
    ['a light without an answer', {light: () => {}}, 'new GrassField(): light must answer a TSL node, got undefined'],
    ['a finish without an answer', {finish: () => {}}, 'new GrassField(): finish must answer a TSL node, got undefined'],
    ['a wind that is none', {wind: {}}, 'new GrassField(): wind must be a Wind, got {}'],
    ['a disposed wind', {wind: goneWind}, 'new GrassField(): the wind is disposed'],
    ['tracks that are none', {tracks: {}}, 'new GrassField(): tracks must be a GroundTracks, got {}'],
    ['disposed tracks', {tracks: goneTracks}, 'new GrassField(): the tracks are disposed'],
    [
      'more than a million blades',
      {density: 4000},
      'new GrassField(): density 4000 over a reach of 300 takes 1821748 blades, more than 1000000 — lower one of the two',
    ],
  ])('refuses %s', (_, options, message) => {
    expect(() => new GrassField(options as GrassFieldOptions)).toThrow(message);
  });

  it('hands the ground its functions with their object', () => {
    const terrain = {
      rise: 2,
      height() {
        return this.rise;
      },
      heightNode() {
        return float(this.rise);
      },
      normalNode() {
        return vec3(0, this.rise / 2, 0);
      },
    };
    const grass = new GrassField({density: DENSITY, ground: terrain});
    grass.update(cameraAt(0, 4, 0, [0, 2, -30]));
    expect(grass.bladeCount).toBeGreaterThan(0);
    grass.dispose();
  });
});
