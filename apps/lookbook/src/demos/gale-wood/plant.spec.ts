import {describe, expect, it} from 'vitest';
import {plantForest, plantUndergrowth, TREE_NAMES} from './plant';

const FOREST = {count: 400, minDistance: 6, clearings: [{x: 0, z: 0, r: 10}], seed: 3};

describe('plantForest', () => {
  it('plants the same forest for the same seed and a different one for another', () => {
    expect(plantForest(FOREST)).toEqual(plantForest(FOREST));
    expect(plantForest({...FOREST, seed: 4})).not.toEqual(plantForest(FOREST));
  });

  it('draws each species near its share', () => {
    const trees = plantForest({...FOREST, count: 4000, minDistance: 3});
    expect(trees).toHaveLength(4000);
    const shares = [0.3, 0.2, 0.25, 0.25];
    TREE_NAMES.forEach((_, species) => {
      const share = trees.filter((tree) => tree.species === species).length / trees.length;
      expect(Math.abs(share - shares[species]!)).toBeLessThan(0.03);
    });
  });
});

describe('plantUndergrowth', () => {
  const trees = plantForest(FOREST);
  const under = plantUndergrowth({trees, radius: 60, seed: 5});
  const nearest = (x: number, z: number) => Math.min(...trees.map((tree) => Math.hypot(tree.x - x, tree.z - z)));

  it('is the same for the same seed', () => {
    expect(plantUndergrowth({trees, radius: 60, seed: 5})).toEqual(under);
  });

  it('keeps grass off the trunks', () => {
    expect(under.grass.length).toBeGreaterThan(100);
    for (const {x, z} of under.grass) expect(nearest(x, z)).toBeGreaterThanOrEqual(0.8);
  });

  it('plants flowers', () => {
    expect(under.flowers.length).toBeGreaterThan(0);
  });

  it('keeps the place, frame and height of every tuft that stays in another forest', () => {
    const other = plantUndergrowth({trees: plantForest({...FOREST, seed: 4}), radius: 60, seed: 5});
    const before = new Map(under.grass.map((tuft) => [`${tuft.x},${tuft.z}`, tuft]));
    const stayed = other.grass.filter((tuft) => before.has(`${tuft.x},${tuft.z}`));
    expect(stayed.length).toBeGreaterThan(under.grass.length * 0.9);
    for (const tuft of stayed) expect(tuft).toEqual(before.get(`${tuft.x},${tuft.z}`));
  });

  it('sets the lanterns into the shade near trunks', () => {
    expect(under.lanterns.length).toBeGreaterThan(0);
    for (const {x, z} of under.lanterns) expect(nearest(x, z)).toBeLessThanOrEqual(3);
  });
});
