import {describe, expect, it} from 'vitest';
import {BOOST_SPEED, Drive, type Pedals, TOP_SPEED} from './Drive';

const free: Pedals = {throttle: 0, steer: 0, handbrake: false, boost: false};
const run = (drive: Drive, seconds: number, pedals: Partial<Pedals>, rate = 60, onAsphalt = true): void => {
  for (let i = 0; i < seconds * rate; i++) drive.update(1 / rate, {...free, ...pedals}, onAsphalt);
};

describe('Drive', () => {
  it('drives the way it points, up to its top speed and beyond it on the bottle', () => {
    const drive = new Drive();
    drive.place(0, 0, Math.PI);
    run(drive, 20, {throttle: 1});
    expect(drive.z).toBeLessThan(-500);
    expect(Math.abs(drive.x)).toBeLessThan(0.01);
    expect(drive.speed).toBeGreaterThan(TOP_SPEED * 0.95);
    expect(drive.speed).toBeLessThanOrEqual(TOP_SPEED);
    run(drive, 6, {throttle: 1, boost: true});
    expect(drive.speed).toBeGreaterThan(TOP_SPEED + 10);
    expect(drive.speed).toBeLessThanOrEqual(BOOST_SPEED);
  });

  it('steers to the right by a positive steer: along +z that is towards -x', () => {
    const drive = new Drive();
    drive.place(0, 0, 0, 20);
    run(drive, 1, {throttle: 0.5, steer: 1});
    expect(drive.yaw).toBeLessThan(-0.3);
    expect(drive.x).toBeLessThan(-1);
  });

  it('drifts on the handbrake: it goes sideways far more than in a plain bend, and keeps its speed', () => {
    const [bend, drift] = [new Drive(), new Drive()];
    for (const drive of [bend, drift]) drive.place(0, 0, 0, 35);
    run(bend, 0.7, {throttle: 1, steer: 1});
    run(drift, 0.7, {throttle: 1, steer: 1, handbrake: true});
    const aside = ({vx, vz, yaw}: Drive): number => Math.abs(vz * Math.sin(yaw) - vx * Math.cos(yaw));
    expect(aside(drift)).toBeGreaterThan(aside(bend) * 2);
    expect(Math.hypot(drift.vx, drift.vz)).toBeGreaterThan(24);
  });

  it('takes the same way at every frame rate', () => {
    const ways = [30, 60, 120].map((rate) => {
      const drive = new Drive();
      drive.place(0, 0, 0, 10);
      run(drive, 2, {throttle: 1, steer: 0.4}, rate);
      return drive;
    });
    for (const {x, z} of ways) {
      expect(x).toBeCloseTo(ways[0]!.x, 0);
      expect(z).toBeCloseTo(ways[0]!.z, 0);
    }
  });

  it('is thrown back by what it runs into, and turned by a hit off its middle', () => {
    const drive = new Drive();
    drive.place(0, 0, 0, 20);
    // a wall ahead, met by the right corner of the nose
    expect(drive.bounce({nx: 0.6, nz: -0.8, depth: 0.5}, 1.5)).toBeCloseTo(16);
    expect(drive.speed).toBeLessThan(5);
    expect(drive.spin).not.toBe(0);
    expect(drive.z).toBeCloseTo(-0.4);
    // moving away already it is no hit
    drive.place(0, 0, 0, -5);
    expect(drive.bounce({nx: 0, nz: -1, depth: 0.1}, 1.5)).toBe(0);
  });
});
