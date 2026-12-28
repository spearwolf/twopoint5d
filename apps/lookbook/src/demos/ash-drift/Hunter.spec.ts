import {describe, expect, it} from 'vitest';
import {type Foot, Hunter, type Prey, STANDING} from './Hunter';

const FRAME = 1 / 60;
const nothing = () => undefined;

/** Lets a pack run after a prey that goes along +z, and counts what happens. */
const chase = (
  pack: Hunter[],
  seconds: number,
  prey: (t: number) => Prey,
  onStep: (hunter: Hunter, foot: Foot) => void = nothing,
) => {
  let thrown = 0;
  for (let t = 0; t < seconds; t += FRAME) {
    const now = prey(t);
    for (const hunter of pack)
      hunter.update(
        FRAME,
        now,
        pack,
        (foot) => onStep(hunter, foot),
        () => thrown++,
      );
  }
  return thrown;
};
const running =
  (speed: number) =>
  (t: number): Prey => ({x: 0, y: 0, z: t * speed, yaw: 0, speed, landed: 0});

describe('Hunter', () => {
  it('keeps up with a prey that runs, behind it, and beside the others', () => {
    const pack = [new Hunter(0, 4, -12), new Hunter(1, -4, -12), new Hunter(2, 0, -18)];
    expect(chase(pack, 8, running(18))).toBe(0);
    for (const hunter of pack) {
      expect(hunter.z).toBeLessThan(8 * 18);
      expect(8 * 18 - hunter.z).toBeLessThan(24);
      expect(Math.abs(hunter.yaw)).toBeLessThan(0.3);
    }
    expect(Math.hypot(pack[0]!.x - pack[1]!.x, pack[0]!.z - pack[1]!.z)).toBeGreaterThan(3);
  });

  it('sets its feet down on the ground, never all in the air, and no leg is torn', () => {
    const hunter = new Hunter(0, 0, -10);
    let steps = 0;
    chase([hunter], 5, running(16), (_, foot) => {
      steps++;
      expect(foot.y).toBe(0);
      expect(hunter.feet.some(({swing}) => swing === 1)).toBe(true);
      for (const {x, z} of hunter.feet) expect(Math.hypot(x - hunter.x, z - hunter.z)).toBeLessThan(5.5);
    });
    expect(steps).toBeGreaterThan(40);
  });

  it('is thrown over by a landing beside it, and stands again', () => {
    const hunter = new Hunter(0, 4, 0);
    const blow = (t: number): Prey => ({x: 0, y: 0, z: 0, yaw: 0, speed: 0, landed: t === 0 ? 9 : 0});
    expect(chase([hunter], 0.5, blow)).toBe(1);
    expect(hunter.running).toBe(false);
    expect(hunter.x).toBeGreaterThan(6);
    chase([hunter], 4, () => ({x: 0, y: 0, z: 0, yaw: 0, speed: 0, landed: 0}));
    expect(hunter.running).toBe(true);
    expect(hunter.y).toBeCloseTo(STANDING, 1);
    expect(hunter.roll).toBe(0);
  });

  it('rings a prey that stands, and leaves it room', () => {
    const pack = [new Hunter(0, 20, 0), new Hunter(1, -20, 0), new Hunter(2, 0, 20)];
    chase(pack, 6, () => ({x: 0, y: 0, z: 0, yaw: 0, speed: 0, landed: 0}));
    for (const {x, z} of pack) {
      expect(Math.hypot(x, z)).toBeGreaterThan(4);
      expect(Math.hypot(x, z)).toBeLessThan(9);
    }
  });
});
