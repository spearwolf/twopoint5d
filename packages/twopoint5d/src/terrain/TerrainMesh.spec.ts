import {vec3} from 'three/tsl';
import {
  type BufferGeometry,
  type Intersection,
  Mesh,
  MeshBasicMaterial,
  MeshStandardNodeMaterial,
  type Node,
  PerspectiveCamera,
  Raycaster,
  Scene,
  Vector3,
} from 'three/webgpu';
import {beforeEach, describe, expect, test, vi} from 'vitest';

import {Terrain} from './Terrain.js';
import {TerrainMesh} from './TerrainMesh.js';

const hills = (x: number, z: number): number => 6 * Math.sin(x / 17) * Math.cos(z / 13);
const renderer = {copyTextureToTexture: () => {}};
const LEVELS = [
  {tileSize: 8, view: 40, texels: 8},
  {tileSize: 32, view: 160, texels: 8},
] as const;

let clock = 0;

beforeEach(() => {
  clock = 0;
  vi.spyOn(performance, 'now').mockImplementation(() => clock);
});

const settle = (terrain: Terrain, x: number, z: number): void => {
  terrain.follow(x, z);
  terrain.budget.update(0);
  for (let i = 0; i < 12; i++) {
    clock += 100;
    terrain.update(renderer);
  }
};

const cameraAt = (x: number, y: number, z: number): PerspectiveCamera => {
  const camera = new PerspectiveCamera();
  camera.position.set(x, y, z);
  camera.updateMatrixWorld();
  return camera;
};

const make = (heightAt = hills) => {
  const terrain = new Terrain({heightAt, levels: LEVELS});
  const material = new MeshStandardNodeMaterial();
  const ground = new TerrainMesh(terrain, material);
  return {terrain, material, ground};
};

const visible = (ground: TerrainMesh): Mesh<BufferGeometry>[] =>
  (ground.children as Mesh<BufferGeometry>[]).filter((mesh) => mesh.visible);

/** The area of the ground a mesh draws, from above, and where its middle lies. */
const areaOf = (mesh: Mesh<BufferGeometry>): number => {
  const {geometry} = mesh;
  const position = geometry.getAttribute('position');
  const index = geometry.index!;
  let area = 0;
  for (let k = 0; k < Math.min(geometry.drawRange.count, index.count); k += 3) {
    const [a, b, c] = [index.getX(k), index.getX(k + 1), index.getX(k + 2)];
    if (Math.min(position.getY(a), position.getY(b), position.getY(c)) < 0) continue;
    const ux = position.getX(b) - position.getX(a);
    const uz = position.getZ(b) - position.getZ(a);
    const vx = position.getX(c) - position.getX(a);
    const vz = position.getZ(c) - position.getZ(a);
    area += (uz * vx - ux * vz) / 2;
  }
  return area;
};

describe('TerrainMesh', () => {
  test('covers the coarsest window once: a coarse tile leaves out what the finer level holds', () => {
    const {terrain, ground} = make();
    const camera = cameraAt(0, 10, 0);
    for (const [x, z] of [
      [4, 4],
      [13, -9],
      [37, 60],
    ] as const) {
      settle(terrain, x, z);
      ground.update(camera);
      const total = visible(ground).reduce((sum, mesh) => sum + areaOf(mesh), 0);
      const across = (at: number) => 32 * (Math.floor((at + 80) / 32) - Math.floor((at - 80) / 32) + 1);
      expect(total).toBeCloseTo(across(x) * across(z), 1);
    }
    ground.dispose();
    terrain.dispose();
  });

  test('a mesh is used again for the tiles that come, so a ride makes no new ones', () => {
    const {terrain, ground} = make();
    settle(terrain, 4, 4);
    ground.update(cameraAt(0, 10, 0));
    settle(terrain, 21, 13);
    ground.update(cameraAt(0, 10, 0));
    const count = ground.children.length;
    for (let x = 0; x < 2000; x += 25) {
      settle(terrain, x + 21, 13);
      ground.update(cameraAt(x, 10, 0));
    }
    expect(ground.children.length).toBeLessThanOrEqual(count + 12);
    ground.dispose();
    terrain.dispose();
  });

  test('draws the tiles near the camera with every sample, those far off with every fourth', () => {
    const terrain = new Terrain({heightAt: () => 0, levels: [{tileSize: 8, view: 72, texels: 8}]});
    const ground = new TerrainMesh(terrain, new MeshStandardNodeMaterial(), {fineWithin: 10});
    settle(terrain, 4, 4);
    ground.update(cameraAt(4, 2, 4));
    const fine = visible(ground).filter(({geometry}) => geometry.index!.count > 6 * 64);
    expect(fine.length).toBeGreaterThan(8);
    expect(fine.length).toBeLessThan(visible(ground).length);
    for (const {matrix} of fine) expect(Math.abs(matrix.elements[12]!)).toBeLessThanOrEqual(16);
    // from high above everything is far
    ground.update(cameraAt(4, 200, 4));
    expect(visible(ground).every(({geometry}) => geometry.index!.count <= 6 * 64)).toBe(true);
    ground.dispose();
    terrain.dispose();
  });

  test('the sphere of a tile holds its ground, and the tile stands on the lowest of it', () => {
    const {terrain, ground} = make((x, z) => 3 * hills(x, z) + 500);
    settle(terrain, 4, 4);
    ground.update(cameraAt(0, 10, 0));
    ground.updateMatrixWorld(true);
    for (const mesh of visible(ground)) {
      const {boundingSphere} = mesh as unknown as {boundingSphere: {center: Vector3; radius: number}};
      const [x0, y0, z0] = [mesh.matrixWorld.elements[12]!, mesh.matrixWorld.elements[13]!, mesh.matrixWorld.elements[14]!];
      const size = boundingSphere.center.x * 2;
      const center = boundingSphere.center.clone().add(new Vector3(x0, y0, z0));
      for (const [u, v] of [
        [0, 0],
        [0.5, 0.25],
        [0.999, 0.999],
        [0.3, 0.8],
      ] as const) {
        const place = new Vector3(x0 + u * size, 0, z0 + v * size);
        place.y = terrain.height(place.x, place.z);
        expect(place.y).toBeGreaterThanOrEqual(y0 - 1e-3);
        expect(place.distanceTo(center)).toBeLessThanOrEqual(boundingSphere.radius + 1e-3);
      }
    }
    ground.dispose();
    terrain.dispose();
  });

  test('hands castShadow, receiveShadow and layers on to its tiles', () => {
    const {terrain, ground} = make();
    ground.castShadow = ground.receiveShadow = true;
    ground.layers.enable(3);
    settle(terrain, 4, 4);
    ground.update(cameraAt(0, 10, 0));
    for (const mesh of ground.children) {
      expect([mesh.castShadow, mesh.receiveShadow, mesh.layers.mask]).toEqual([true, true, ground.layers.mask]);
    }
    ground.dispose();
    terrain.dispose();
  });

  describe('raycast()', () => {
    const cast = (ground: TerrainMesh, from: Vector3, to: Vector3) =>
      new Raycaster(from, to.clone().sub(from).normalize()).intersectObject(ground);

    test('answers the place on the hillside a ray comes down on', () => {
      const {terrain, ground} = make();
      settle(terrain, 4, 4);
      ground.update(cameraAt(0, 10, 0));
      for (const [x, z] of [
        [3.3, 4.4],
        [-15, 20],
        [60, -50],
      ] as const) {
        const target = new Vector3(x, terrain.height(x, z), z);
        const [hit, ...others] = cast(ground, new Vector3(x + 9, target.y + 30, z - 7), target);
        expect(others).toHaveLength(0);
        expect(hit!.object).toBe(ground);
        expect(hit!.point.distanceTo(target)).toBeLessThan(0.01);
        expect(hit!.point.y).toBeCloseTo(terrain.height(hit!.point.x, hit!.point.z), 4);
        expect(hit!.normal!.distanceTo(terrain.normal(hit!.point.x, hit!.point.z, new Vector3()))).toBe(0);
        expect(hit!.distance).toBeCloseTo(new Vector3(x + 9, target.y + 30, z - 7).distanceTo(hit!.point), 4);
      }
      ground.dispose();
      terrain.dispose();
    });

    test('hits the crest in front of the valley, straight down, and nothing in the sky, from below or beyond far', () => {
      const {terrain, ground} = make((x) => (Math.abs(x - 10) < 2 ? 10 : 0));
      settle(terrain, 4, 4);
      ground.update(cameraAt(0, 10, 0));
      const [hit] = cast(ground, new Vector3(-10, 5, 4), new Vector3(40, 0, 4));
      expect(hit!.point.x).toBeGreaterThan(7);
      expect(hit!.point.x).toBeLessThan(9);
      const [down] = cast(ground, new Vector3(1, 50, 1), new Vector3(1, 0, 1));
      expect(down!.point.toArray()).toEqual([1, expect.closeTo(0, 5), 1]);
      expect(cast(ground, new Vector3(0, 5, 0), new Vector3(1, 20, 0))).toHaveLength(0);
      expect(cast(ground, new Vector3(0, -5, 0), new Vector3(1, 20, 0))).toHaveLength(0);
      expect(cast(ground, new Vector3(5000, 5, 0), new Vector3(5000, 0, 0))).toHaveLength(0);
      const short = new Raycaster(new Vector3(1, 50, 1), new Vector3(0, -1, 0), 0, 20);
      expect(short.intersectObject(ground)).toHaveLength(0);
      ground.dispose();
      terrain.dispose();
    });

    test.each([
      ['straight down', new Vector3(0, 50, 0), new Vector3(0, 0, 0)],
      ['up at an angle', new Vector3(0, 10, 0), new Vector3(10, 20, 10)],
      ['down at an angle', new Vector3(0, 10, 0), new Vector3(10, 0, 10)],
    ])('hits nothing while no tile is shown, nor once disposed: %s', (_label, from, to) => {
      const {terrain, ground} = make();
      const heightOf = terrain.height.bind(terrain);
      // a ray walked without an end throws here in place of hanging the run
      const height = vi.spyOn(terrain, 'height').mockImplementation((x, z) => {
        if (height.mock.calls.length > 10_000) throw new Error('the ray is walked without an end');
        return heightOf(x, z);
      });
      expect(cast(ground, from, to)).toHaveLength(0);
      ground.update(cameraAt(0, 10, 0));
      expect(cast(ground, from, to)).toHaveLength(0);

      settle(terrain, 4, 4);
      ground.update(cameraAt(0, 10, 0));
      expect(visible(ground).length).toBeGreaterThan(0);
      height.mockClear();
      ground.dispose();
      const hits: Intersection[] = [];
      ground.raycast(new Raycaster(from, to.clone().sub(from).normalize()), hits);
      expect(hits).toHaveLength(0);
      expect(height).not.toHaveBeenCalled();
      terrain.dispose();
    });
  });

  test('takes positionNode and normalNode of the material and gives them back', () => {
    const {terrain, material, ground} = make();
    expect(material.positionNode).not.toBeNull();
    expect(material.normalNode).not.toBeNull();
    const materialDispose = vi.spyOn(material, 'dispose');
    settle(terrain, 4, 4);
    ground.update(cameraAt(0, 10, 0));
    const scene = new Scene();
    scene.add(ground);
    const geometries = new Set((ground.children as Mesh<BufferGeometry>[]).map(({geometry}) => geometry));
    const disposes = [...geometries].map((geometry) => vi.spyOn(geometry, 'dispose'));
    ground.dispose();
    ground.dispose();
    for (const dispose of disposes) expect(dispose).toHaveBeenCalledOnce();
    expect(ground.parent).toBeNull();
    expect(ground.children).toHaveLength(0);
    expect(material.positionNode).toBeNull();
    expect(material.normalNode).toBeNull();
    expect(materialDispose).not.toHaveBeenCalled();
    expect(terrain.isDisposed).toBe(false);
    expect(() => ground.update(cameraAt(0, 10, 0))).not.toThrow();
    terrain.dispose();
  });

  test('leaves a normalNode of the page alone', () => {
    const terrain = new Terrain({heightAt: hills, levels: LEVELS});
    const material = new MeshStandardNodeMaterial();
    const own = vec3(0, 1, 0) as unknown as Node<'vec3'>;
    material.normalNode = own;
    const ground = new TerrainMesh(terrain, material);
    expect(material.normalNode).toBe(own);
    ground.dispose();
    expect(material.normalNode).toBe(own);
    terrain.dispose();
  });

  test('refuses what it cannot draw', () => {
    const terrain = new Terrain({heightAt: hills, levels: LEVELS});
    const material = new MeshStandardNodeMaterial();
    expect(() => new TerrainMesh({} as never, material)).toThrow('new TerrainMesh(): terrain must be a Terrain, got {}');
    expect(() => new TerrainMesh(terrain, new MeshBasicMaterial() as never)).toThrow(
      'new TerrainMesh(): material must be a node material of three/webgpu, such as MeshStandardNodeMaterial, got MeshBasicMaterial',
    );
    expect(() => new TerrainMesh(terrain, material, 3 as never)).toThrow('new TerrainMesh(): options must be an object, got 3');
    expect(() => new TerrainMesh(terrain, material, {fineWithin: -1})).toThrow(
      'new TerrainMesh(): options.fineWithin must be a finite number of 0 or more, got -1',
    );
    expect(material.positionNode).toBeNull();
    const ground = new TerrainMesh(terrain, material);
    expect(() => new TerrainMesh(terrain, material)).toThrow(/^new TerrainMesh\(\): the material has a positionNode/);
    expect(() => ground.update(new Mesh() as never)).toThrow(
      'TerrainMesh#update(): the camera must be a three.js Camera, got Mesh',
    );
    ground.dispose();
    terrain.dispose();
    expect(() => new TerrainMesh(terrain, material)).toThrow('new TerrainMesh(): the terrain is disposed');
  });
});
