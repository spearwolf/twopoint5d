import {GroundShadowMap, PlantingBudget} from '@spearwolf/twopoint5d';
import type {GLTF} from 'three/addons/loaders/GLTFLoader.js';
import {BoxGeometry, Float32BufferAttribute, Group, Mesh, MeshBasicMaterial, type Object3D} from 'three/webgpu';
import {describe, expect, it, vi} from 'vitest';
import type {Comber} from './Comber';
import {Lawn} from './Lawn';
import type {Paint} from './paint';
import {Pilot} from './Pilot';
import {doorstep, heightAt, houseNear, isBlocked} from './plan';
import {Suburb} from './Suburb';
import {Walker} from './Walker';

const STEP = 1 / 20;
const NOBODY: readonly Comber[] = [];

/** Every model a box: what is counted here is what comes and goes. */
const models = (): GLTF => {
  const scene = new Group();
  const names = 'cottage cottage-far burnt-house burnt-house-far wagon wagon-far tree pole fence hoop letterbox swing';
  for (const name of names.split(' ')) {
    const geometry = new BoxGeometry();
    geometry.setAttribute('color', new Float32BufferAttribute(new Float32Array(24 * 4).fill(1), 4));
    scene.add(Object.assign(new Mesh(geometry, new MeshBasicMaterial()), {name}));
  }
  return {scene} as unknown as GLTF;
};
const paint = {dress: (mesh: Mesh) => mesh, inked: (mesh: Mesh) => new Mesh(mesh.geometry, mesh.material)} as unknown as Paint;

const partsOf = (root: Object3D): number => {
  let count = 0;
  root.traverse(() => count++);
  return count;
};

describe('the land without end', () => {
  // on foot in every direction, right through the lots: what stands there is walked around
  it.each([
    [0, -1],
    [0, 1],
    [1, 0],
    [-1, 0],
    [0.6, -0.8],
    [-0.8, 0.6],
  ])('stops nobody who walks 3 km towards %d, %d', (toX, toZ) => {
    const walker = new Walker(0.6, 22);
    const hands = {x: 0, z: 0, run: true, crouch: false};
    let [keeps, slowest] = [0, Number.POSITIVE_INFINITY];
    const way = Math.atan2(toX, toZ);
    let since = 0;
    for (let t = 0; t < 1500 && walker.x * toX + walker.z * toZ < 3000; t += STEP) {
      // as a player does it: straight on, and along the wall where there is one
      keeps -= STEP;
      const free = (to: number) =>
        [1.2, 2.4, 3.6].every((far) => !isBlocked(walker.x + Math.sin(to) * far, walker.z + Math.cos(to) * far, 0.6));
      let to = way;
      if (!free(way)) keeps = 1.5;
      if (keeps > 0) {
        for (let turn = 0; turn < Math.PI; turn += 0.35)
          if (free(way + turn)) {
            to = way + turn;
            break;
          }
      }
      Object.assign(hands, {x: Math.sin(to), z: Math.cos(to)});
      walker.update(hands, STEP);
      since += STEP;
      if (since < 20) continue;
      since = 0;
      slowest = Math.min(slowest, walker.speed);
    }
    expect(walker.x * toX + walker.z * toZ).toBeGreaterThan(3000);
    expect(slowest).toBeGreaterThan(1);
  });

  it('leads the pilot from porch to porch for an hour, from wherever the player left off', () => {
    for (const [x, z] of [
      [0.6, 22],
      [41, -3006],
      [-2230, 815],
    ] as const) {
      const walker = new Walker(x, z);
      keepOutOfWalls(walker);
      const pilot = new Pilot(walker);
      const porches = new Set<string>();
      let [stands, longest] = [0, 0];
      for (let t = 0; t < 3600; t += STEP) {
        pilot.update(walker, NOBODY, 0, STEP);
        walker.update(pilot.wish, STEP);
        stands = walker.speed < 0.3 ? stands + STEP : 0;
        longest = Math.max(longest, stands);
        const house = houseNear(walker.x, walker.z);
        const step = doorstep(house, 5.9);
        if (Math.hypot(step.x - walker.x, step.z - walker.z) < 2.6) porches.add(house.id);
      }
      expect(porches.size).toBeGreaterThan(100);
      // it rests for three seconds on the steps
      expect(longest).toBeLessThan(5);
    }
  });

  it('holds as much after kilometres as at the start', () => {
    const budget = new PlantingBudget(1000);
    const shadows = new GroundShadowMap({nearHalf: 26, middleHalf: 90, farHalf: 380, endless: true, heightAt});
    const cast = vi.spyOn(shadows, 'addMesh');
    const taken = vi.spyOn(shadows, 'removeMesh');
    const suburb = new Suburb(models(), paint, shadows, budget);
    const lawn = new Lawn(budget);
    const counts: {parts: number; casters: number}[] = [];
    let built = 0;
    const visit = (x: number, z: number) => {
      suburb.follow(x, z);
      lawn.follow(x, z);
      while (!budget.settled) budget.update(0);
      counts.push({parts: partsOf(suburb.figure), casters: cast.mock.calls.length - taken.mock.calls.length});
    };
    // there and back again, one street after the other
    for (let i = 0; i <= 12; i++) visit(i * 250, -i * 250);
    built = cast.mock.calls.length;
    for (let i = 11; i >= 0; i--) visit(i * 250, -i * 250);
    const [first] = counts;
    for (const {parts, casters} of counts) {
      expect(parts / first!.parts).toBeGreaterThan(0.85);
      expect(parts / first!.parts).toBeLessThan(1.15);
      expect(casters / first!.casters).toBeLessThan(1.25);
    }
    // the same land on the way back
    expect(counts.at(-1)).toEqual(first);
    expect(built).toBeGreaterThan(first!.casters * 3);
    expect(lawn.kept).toBe(0);

    suburb.dispose();
    lawn.dispose();
    expect(cast.mock.calls.length).toBe(taken.mock.calls.length);
    shadows.dispose();
    vi.restoreAllMocks();
  });
});

function keepOutOfWalls(walker: Walker): void {
  // one step on the spot moves whoever stands in a wall out of it
  walker.update({x: 0, z: 0, run: false, crouch: false}, STEP);
}
