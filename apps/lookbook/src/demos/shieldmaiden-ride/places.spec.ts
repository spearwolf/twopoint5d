import {describe, expect, it} from 'vitest';
import {heightAt, pathDistance, WATER_LEVEL} from './landscape';
import {FIND_SQUARE, findsOf, flowersOf, FLOWER_SQUARE, TREES, treesOf, TREE_SQUARE} from './places';

/** the squares of a grid around a square, `reach` on every side */
const around = (col: number, row: number, reach: number): [number, number][] => {
  const squares: [number, number][] = [];
  for (let j = -reach; j <= reach; j++) for (let i = -reach; i <= reach; i++) squares.push([col + i, row + j]);
  return squares;
};

const inSquare = ({x, z}: {x: number; z: number}, [col, row]: [number, number], size: number): boolean =>
  Math.floor(x / size) === col && Math.floor(z / size) === row;

describe('treesOf', () => {
  const far = around(120, -260, 12);
  const trees = far.flatMap((square) => treesOf(...square).map((tree) => ({tree, square})));

  it('plants every kind of tree within its square, dry and off the path', () => {
    for (const kind of TREES) expect(trees.some(({tree}) => tree.species === kind)).toBe(true);
    for (const {tree, square} of trees) {
      expect(inSquare(tree, square, TREE_SQUARE)).toBe(true);
      expect(tree.y).toBeGreaterThan(WATER_LEVEL);
      expect(pathDistance(tree.x, tree.z)).toBeGreaterThan(4);
    }
  });

  it('answers the same trees when she rides there again', () => {
    expect(treesOf(7, -31)).toEqual(treesOf(7, -31));
  });

  it('leaves most of the land open prairie', () => {
    const wooded = far.filter((square) => treesOf(...square).length > 25).length;
    expect(wooded / far.length).toBeLessThan(0.5);
    expect(around(0, 0, 1).flatMap((square) => treesOf(...square)).length).toBeLessThan(40);
  });
});

describe('flowersOf', () => {
  it('blooms off the path', () => {
    const flowers = around(3, -4, 3).flatMap((square) => flowersOf(...square));
    expect(flowers.length).toBeGreaterThan(300);
    expect(flowers.every(({x, z}) => pathDistance(x, z) > 1.5)).toBe(true);
    expect(FLOWER_SQUARE).toBeGreaterThan(0);
  });
});

describe('findsOf', () => {
  const finds = around(40, 55, 9).flatMap((square) => findsOf(...square).map((find) => ({find, square})));

  it('leaves something to find in every direction: targets, stones, a house', () => {
    for (const name of ['target', 'runestone', 'boulder_a', 'fence', 'longhouse']) {
      expect(finds.some(({find}) => find.name === name)).toBe(true);
    }
  });

  it('sets everything but the ships down on dry ground', () => {
    for (const {find} of finds) {
      if (find.name === 'longship') expect(heightAt(find.x, find.z)).toBeLessThan(WATER_LEVEL);
      else if (find.name !== 'fence') expect(heightAt(find.x, find.z)).toBeGreaterThan(WATER_LEVEL + 1);
    }
  });

  it('has the first target and the first ship where the ride starts', () => {
    const first = around(0, -1, 3).flatMap((square) => findsOf(...square));
    expect(first.filter(({name}) => name === 'target').length).toBeGreaterThan(3);
    const ship = first.find(({name}) => name === 'longship');
    expect(ship && heightAt(ship.x, ship.z)).toBeLessThan(WATER_LEVEL - 1);
    expect(FIND_SQUARE).toBeGreaterThan(0);
  });
});
