import {Vector3} from 'three/webgpu';
import {describe, expect, it} from 'vitest';
import {NearTrunks, placeTrunk, REGATHER, type SpeciesTrunk, TRUNK_REACH, type TreeHandle, type TreesWithin} from './trunks';

const SQUARE: SpeciesTrunk = {x: 0.1, z: -0.2, bands: [{bottom: 0, top: 0.3, corners: [1, 1, -1, 1, -1, -1, 1, -1]}]};

/** A tree handle whose dissolve and life a test may change. */
const handleOf = (species: string, x: number, z: number): {-readonly [K in keyof TreeHandle]: TreeHandle[K]} => ({
  alive: true,
  species,
  x,
  z,
  yaw: 0,
  scale: 1,
  dissolve: 0,
});

/** A field of `trees` that counts its calls, answers the living trees within the circle and holds the radius to TRUNK_REACH. */
function fieldOf(trees: readonly TreeHandle[]): TreesWithin & {calls: number} {
  return {
    calls: 0,
    forEachWithin(x, z, radius, callback) {
      this.calls++;
      for (const tree of trees) if (tree.alive && Math.hypot(tree.x - x, tree.z - z) <= radius) callback(tree);
    },
  };
}

const TRUNKS = new Map([
  ['tree_corkscrew', SQUARE],
  ['tree_knot', SQUARE],
]);
const SOLID = new Set(['tree_knot']);

describe('placeTrunk', () => {
  it('placeTrunk turns the outlines by yaw, scales them and moves them to the tree', () => {
    const yaw = Math.PI / 2;
    const trunk = placeTrunk(SQUARE, {x: 10, z: 5, yaw, scale: 2}, true);
    const placed = (cx: number, cz: number) =>
      new Vector3(cx, 0, cz)
        .applyAxisAngle(new Vector3(0, 1, 0), yaw)
        .multiplyScalar(2)
        .add(new Vector3(10, 0, 5));
    const corners = SQUARE.bands[0]!.corners;
    const band = trunk.bands[0]!;
    for (let k = 0; k < corners.length; k += 2) {
      const expected = placed(corners[k]!, corners[k + 1]!);
      expect(band.corners[k]).toBeCloseTo(expected.x, 6);
      expect(band.corners[k + 1]).toBeCloseTo(expected.z, 6);
    }
    expect(band.bottom).toBe(0);
    expect(band.top).toBeCloseTo(0.6, 6);
    const axis = placed(SQUARE.x, SQUARE.z);
    expect(trunk.x).toBeCloseTo(axis.x, 6);
    expect(trunk.z).toBeCloseTo(axis.z, 6);
    expect(trunk.solid).toBe(true);
  });
});

describe('NearTrunks', () => {
  it('NearTrunks gathers once, again after the eye moved REGATHER m or a change was noted', () => {
    const field = fieldOf([handleOf('tree_knot', 5, 0)]);
    const radii: number[] = [];
    const forEachWithin = field.forEachWithin.bind(field);
    field.forEachWithin = (x, z, radius, callback) => {
      radii.push(radius);
      forEachWithin(x, z, radius, callback);
    };
    const near = new NearTrunks(field, TRUNKS, SOLID);

    near.update({x: 0, z: 0});
    expect(field.calls).toBe(1);
    expect(near.trunksVersion).toBe(1);
    expect(near.trunks).toHaveLength(1);

    near.update({x: 1, z: 0});
    expect(field.calls).toBe(1);
    expect(near.trunksVersion).toBe(1);

    expect(2.5).toBeGreaterThan(REGATHER);
    near.update({x: 2.5, z: 0});
    expect(field.calls).toBe(2);
    expect(near.trunksVersion).toBe(2);

    near.noteChange();
    near.update({x: 2.5, z: 0});
    expect(field.calls).toBe(3);
    expect(near.trunksVersion).toBe(3);
    expect(radii.every((radius) => radius === TRUNK_REACH)).toBe(true);
  });

  it('leaves out the trunks of species whose bark is not solid', () => {
    const near = new NearTrunks(fieldOf([handleOf('tree_corkscrew', 3, 0), handleOf('tree_knot', -3, 0)]), TRUNKS, SOLID);
    near.update({x: 0, z: 0});
    const solidOf = (x: number) => near.trunks.find((trunk) => Math.sign(trunk.x) === Math.sign(x))?.solid;
    expect(solidOf(3)).toBe(false);
    expect(solidOf(-3)).toBe(true);
  });

  it('dissolveOf a freed tree answers 1, and a regather leaves freed trees out', () => {
    const tree = handleOf('tree_knot', 4, 0);
    tree.dissolve = 0.3;
    const near = new NearTrunks(fieldOf([tree]), TRUNKS, SOLID);
    near.update({x: 0, z: 0});
    const [trunk] = near.trunks;
    expect(trunk!.dissolve).toBeCloseTo(0.3, 6);

    tree.alive = false;
    expect(trunk!.dissolve).toBe(1);

    near.noteChange();
    near.update({x: 0, z: 0});
    expect(near.trunks).toHaveLength(0);
  });

  it('treesWithin answers places that follow their handles', () => {
    const tree = handleOf('tree_corkscrew', 6, 8);
    const far = handleOf('tree_knot', 60, 0);
    const near = new NearTrunks(fieldOf([tree, far]), TRUNKS, SOLID);
    const places = near.treesWithin(0, 0, 12);
    expect(places).toHaveLength(1);
    const [place] = places;
    expect([place!.x, place!.z, place!.dissolve]).toEqual([6, 8, 0]);

    tree.dissolve = 0.6;
    expect(place!.dissolve).toBeCloseTo(0.6, 6);
    tree.alive = false;
    expect(place!.dissolve).toBe(1);
  });
});
