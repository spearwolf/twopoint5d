import {Bone, Group, Vector3} from 'three/webgpu';
import {describe, expect, it} from 'vitest';
import {SpringBones, type SpringSettings} from './SpringBones';

const settings: SpringSettings = {stiffness: 300, damping: 12, gravity: 6, wind: 2};

/** A figure with one strand of four bones that hangs straight down. */
function strand() {
  const figure = new Group();
  let holder: Group | Bone = figure;
  const bones = Array.from({length: 4}, (_, i) => {
    const bone = new Bone();
    bone.name = `spring_cape_${i}`;
    // each points down its own y, the first is turned over to hang
    if (i === 0) bone.rotation.x = Math.PI;
    else bone.position.y = 0.2;
    holder.add(bone);
    holder = bone;
    return bone;
  });
  figure.updateMatrixWorld(true);
  const springs = new SpringBones(figure, () => ({settings}));
  springs.reset();
  const tip = () => bones.at(-1)!.getWorldPosition(new Vector3()).sub(figure.position);
  return {figure, springs, tip};
}

const still = new Vector3();

/** Moves the figure for `seconds` at 60 frames a second along +z, by `speed(t)`, and answers how far the tip swung ahead and behind. */
function ride({figure, springs, tip}: ReturnType<typeof strand>, seconds: number, speed: (t: number) => number, wind = still) {
  let ahead = 0;
  let behind = 0;
  for (let i = 0; i < seconds * 60; i++) {
    figure.position.z += speed(i / 60) / 60;
    figure.updateMatrixWorld(true);
    springs.update(1 / 60, i / 60, wind);
    ahead = Math.max(ahead, tip().z);
    behind = Math.min(behind, tip().z);
  }
  return {ahead, behind};
}

describe('SpringBones', () => {
  it('finds the bones of a chain by their names', () => {
    expect(strand().springs.jointCount).toBe(4);
  });

  it('hangs still where nothing moves', () => {
    const cape = strand();
    ride(cape, 2, () => 0);
    expect(cape.tip().y).toBeCloseTo(-0.6, 1);
    expect(Math.abs(cape.tip().z)).toBeLessThan(0.02);
  });

  it('is not tugged at by an even gallop: a steady ride is like standing still', () => {
    const cape = strand();
    ride(cape, 2, () => 10);
    expect(Math.abs(cape.tip().z)).toBeLessThan(0.02);
  });

  it('streams back in the wind of the ride and never ahead of the figure', () => {
    const {ahead} = ride(strand(), 3, () => 10, new Vector3(0, 0, -10));
    expect(ahead).toBeLessThan(0.05);
    const cape = strand();
    ride(cape, 3, () => 10, new Vector3(0, 0, -10));
    expect(cape.tip().z).toBeLessThan(-0.08);
  });

  it('lags as the figure starts off', () => {
    const {behind} = ride(strand(), 0.5, (t) => Math.min(10, t * 40));
    expect(behind).toBeLessThan(-0.02);
  });
});
