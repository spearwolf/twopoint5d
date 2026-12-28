import {describe, expect, it} from 'vitest';
import {Bike, type FloorAt, type Grip} from './Bike';

const FLAT: FloorAt = () => 0;
const HANDS_OFF: Grip = {steer: 0, throttle: 0, drift: false, boost: false, jump: false};

const ride = (bike: Bike, grip: Partial<Grip>, seconds: number, floorAt = FLAT) => {
  for (let t = 0; t < seconds; t += 1 / 60) bike.ride({...HANDS_OFF, ...grip}, 1 / 60, floorAt);
  return bike;
};

/** the angle between where it points and where it goes */
const drifting = ({yaw, vx, vz}: Bike) =>
  Math.abs(Math.atan2(vx * Math.cos(yaw) - vz * Math.sin(yaw), vx * Math.sin(yaw) + vz * Math.cos(yaw)));

describe('Bike', () => {
  it('goes the way it points, and faster with the boost', () => {
    const bike = ride(new Bike(), {throttle: 1}, 4);
    expect(bike.speed).toBeGreaterThan(20);
    expect(bike.z).toBeLessThan(-40);
    expect(Math.abs(bike.x)).toBeLessThan(1e-6);
    expect(ride(bike, {throttle: 1, boost: true}, 2).speed).toBeGreaterThan(35);
  });

  it('turns to the right for a positive steer, seen by who looks along its way', () => {
    // it starts out looking along -z, so its right is +x
    const bike = ride(new Bike(), {throttle: 1, steer: 1}, 1);
    expect(bike.x).toBeGreaterThan(0.5);
    expect(bike.lean).toBeLessThan(-0.1);
  });

  it('slides in a drift, and hardly on grip', () => {
    const grip = ride(ride(new Bike(), {throttle: 1}, 3), {throttle: 1, steer: 1}, 0.8);
    const loose = ride(ride(new Bike(), {throttle: 1}, 3), {throttle: 1, steer: 1, drift: true}, 0.8);
    expect(drifting(grip)).toBeLessThan(0.3);
    expect(drifting(loose)).toBeGreaterThan(0.6);
    expect(loose.slip).toBeGreaterThan(0.8);
    expect(loose.speed).toBeGreaterThan(12);
  });

  it('jumps, reports the landing in one frame, and comes down on the ground', () => {
    const bike = ride(new Bike(), {throttle: 1}, 2);
    bike.ride({...HANDS_OFF, jump: true}, 1 / 60, FLAT);
    expect(bike.airborne).toBe(true);
    let landings = 0;
    for (let i = 0; i < 90; i++) {
      bike.ride(HANDS_OFF, 1 / 60, FLAT);
      if (bike.landed > 0) landings++;
    }
    expect(landings).toBe(1);
    expect(bike.y).toBe(0);
    expect(bike.airborne).toBe(false);
  });

  it('flies off the end of a ramp higher than its edge', () => {
    // it comes along -z, the ramp climbs from z = -30 to 3 units at z = -42
    const ramp = (_x: number, z: number) => (z <= -30 && z >= -42 ? ((-30 - z) / 12) * 3 : 0);
    const bike = new Bike();
    let top = 0;
    for (let i = 0; i < 300; i++) {
      bike.ride({...HANDS_OFF, throttle: 1}, 1 / 60, ramp);
      top = Math.max(top, bike.y);
    }
    expect(top).toBeGreaterThan(3.3);
    expect(bike.z).toBeLessThan(-50);
  });

  it('is thrown back by a wall', () => {
    const wall = (_x: number, z: number) => (z < -20 ? 3 : 0);
    const bike = ride(new Bike(), {throttle: 1}, 3, wall);
    expect(bike.z).toBeGreaterThan(-20.01);
  });

  it('is carried along a way with the landing told once', () => {
    const bike = new Bike();
    bike.carry(0, 3, 0, 0, 0, 20, 0.02);
    expect(bike.airborne).toBe(true);
    bike.carry(0, 0, 0.4, 0, 0, 20, 0.02);
    expect(bike.landed).toBeGreaterThanOrEqual(6);
    bike.carry(0, 0, 0.8, 0, 0, 20, 0.02);
    expect(bike.landed).toBe(0);
  });
});
