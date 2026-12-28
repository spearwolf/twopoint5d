import {PlantingBudget} from '@spearwolf/twopoint5d';
import {Group, Object3D, Vector3} from 'three/webgpu';
import {describe, expect, it} from 'vitest';
import {Atmosphere} from './atmosphere';
import {Finds} from './Finds';
import {createLand} from './land';
import {heightAt, WATER_LEVEL} from './landscape';
import {Obstacles} from './Obstacles';

const NAMES = ['runestone', 'boulder_a', 'boulder_b', 'boulder_c', 'target', 'fence', 'longhouse', 'longship'];

/** every thing that stands, by its place in the world */
const standing = ({root}: Finds) => {
  root.updateMatrixWorld(true);
  return root.children.flatMap(({children}) =>
    children.map((thing) => ({name: thing.name, at: thing.getWorldPosition(new Vector3())})),
  );
};

describe('Finds', () => {
  it('leaves everything standing on the ground wherever she rides', () => {
    const models = new Group();
    for (const name of NAMES) models.add(Object.assign(new Object3D(), {name}));
    const budget = new PlantingBudget();
    const finds = new Finds(models, new Atmosphere(createLand(new PlantingBudget())), new Obstacles(), budget);
    for (const [x, z] of [
      [3, -14],
      [40, -260],
      [330, -700],
      [-905, 1210],
    ] as const) {
      finds.follow(new Vector3(x, 0, z));
      while (!budget.settled) budget.update(0);
      const things = standing(finds);
      expect(things.length).toBeGreaterThan(20);
      for (const {name, at} of things) {
        expect(Math.abs(at.x - x)).toBeLessThan(720);
        if (name === 'longship') {
          expect(heightAt(at.x, at.z)).toBeLessThan(WATER_LEVEL);
          continue;
        }
        const over = at.y - heightAt(at.x, at.z);
        expect(over).toBeLessThan(0);
        expect(over).toBeGreaterThan(-2.2);
      }
      for (const {center} of finds.discs) {
        expect(things.some(({name, at}) => name === 'target' && Math.hypot(at.x - center.x, at.z - center.z) < 0.5)).toBe(true);
      }
    }
    finds.dispose();
  });
});
