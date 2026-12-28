import {describe, expect, it} from 'vitest';
import {AGES} from './ages';
import {Autopilot} from './Autopilot';
import {type Course, drive, headway, TOP_SPEED} from './drive';
import {CANALS, LAP} from './plan';

const STEP = 1 / 60;
const {level} = AGES[0];

const course = (at: Partial<Course> = {}): Course => ({x: 0, z: 0, yaw: 0, vx: 0, vz: 0, spin: 0, ...at});

const run = (boat: Course, wish: {gas: number; turn: number}, seconds: number, water = level): number => {
  let hardest = 0;
  for (let t = 0; t < seconds; t += STEP) hardest = Math.max(hardest, drive(boat, wish, water, STEP));
  return hardest;
};

describe('drive', () => {
  it('goes north down the avenue, up to its top speed', () => {
    const boat = course({z: 40});
    run(boat, {gas: 1, turn: 0}, 6);
    expect(boat.x).toBeCloseTo(0);
    expect(boat.z).toBeLessThan(0);
    expect(headway(boat)).toBeGreaterThan(TOP_SPEED * 0.9);
    expect(headway(boat)).toBeLessThanOrEqual(TOP_SPEED);
  });

  it('turns to the right for a turn above 0, and slides as it does', () => {
    const boat = course({z: 40, vz: -12});
    run(boat, {gas: 1, turn: 1}, 0.5);
    expect(boat.yaw).toBeLessThan(0);
    const aside = boat.vx * Math.cos(boat.yaw) - boat.vz * Math.sin(boat.yaw);
    expect(aside).toBeLessThan(0);
  });

  it('comes to rest when nobody holds the bar', () => {
    const boat = course({z: 40, vz: -10});
    run(boat, {gas: 0, turn: 0}, 12);
    expect(Math.hypot(boat.vx, boat.vz)).toBeLessThan(0.1);
  });

  it('strikes a wall and stays on this side of it', () => {
    const boat = course({yaw: -Math.PI / 2, vx: 10});
    expect(run(boat, {gas: 1, turn: 0}, 2)).toBeGreaterThan(5);
    expect(boat.x).toBeLessThanOrEqual(9 - 1.7);
  });

  it('runs aground on the beach, further up the higher the water stands', () => {
    const [flood, low] = AGES.slice(0, 2).map((age) => {
      const boat = course({x: 14, z: -53, yaw: -Math.PI / 2});
      run(boat, {gas: 1, turn: 0}, 6, age.level);
      return boat.x;
    }) as [number, number];
    expect(low).toBeGreaterThan(15);
    expect(flood).toBeGreaterThan(low + 3);
    expect(flood).toBeLessThan(47);
  });

  it('comes off the beach again', () => {
    const boat = course({x: 14, z: -53, yaw: -Math.PI / 2});
    run(boat, {gas: 1, turn: 0}, 6);
    const stuck = boat.x;
    run(boat, {gas: -1, turn: 0}, 3);
    expect(boat.x).toBeLessThan(stuck - 3);
  });
});

describe('Autopilot', () => {
  it('goes around the block in every age without touching a wall hard', () => {
    for (const age of AGES) {
      const boat = course({z: 2});
      const pilot = new Autopilot();
      const passed = new Set<number>();
      let hardest = 0;
      for (let t = 0; t < 90; t += STEP) {
        hardest = Math.max(hardest, drive(boat, pilot.steer(boat, 0.62), age.level, STEP));
        LAP.forEach(([x, z], i) => {
          if (Math.hypot(x - boat.x, z - boat.z) < 7) passed.add(i);
        });
      }
      expect(passed.size, age.name).toBe(LAP.length);
      expect(hardest, age.name).toBeLessThan(2);
      expect(CANALS.some(({x0, x1, z0, z1}) => boat.x > x0 && boat.x < x1 && boat.z > z0 && boat.z < z1)).toBe(true);
    }
  });

  it('finds back to the lap from anywhere on the water', () => {
    const boat = course({x: 30, z: -40, yaw: 2});
    const pilot = new Autopilot();
    for (let t = 0; t < 12; t += STEP) drive(boat, pilot.steer(boat, 0.62), level, STEP);
    const nearest = Math.min(...LAP.map(([x, z]) => Math.hypot(x - boat.x, z - boat.z)));
    expect(nearest).toBeLessThan(16);
  });
});
