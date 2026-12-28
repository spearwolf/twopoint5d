import {beforeEach, describe, expect, test} from 'vitest';
import {Autopilot} from './Autopilot';
import {Flight, type FlightEvent, STALL, type Stick} from './Flight';
import {LANDS} from './lands';

const flat = {height: () => 0};
const still: Stick = {roll: 0, pitch: 0, boost: false};

describe('Flight', () => {
  let flight: Flight;
  let events: FlightEvent[];
  const fly = (seconds: number, stick: Partial<Stick>, ground: {height(x: number, z: number): number} = flat) => {
    for (let t = 0; t < seconds; t += 1 / 60) flight.step(1 / 60, {...still, ...stick}, ground);
  };

  beforeEach(() => {
    flight = new Flight();
    events = [];
    flight.onEvent = (event) => events.push(event);
    flight.launch(0, 200, 0, 0);
  });

  test('left alone it goes on, along +Z and nearly level', () => {
    fly(4, {});
    expect(flight.z).toBeGreaterThan(120);
    expect(Math.abs(flight.x)).toBeLessThan(0.01);
    expect(flight.y).toBeGreaterThan(180);
    expect(events).toEqual([]);
  });

  test('leaning to the right turns it to the right, which is -X on the way along +Z', () => {
    fly(2, {roll: 1});
    expect(flight.bank).toBeGreaterThan(0.8);
    expect(flight.x).toBeLessThan(-10);
  });

  test('trades height for speed', () => {
    const before = flight.speed;
    fly(1.5, {pitch: -1});
    expect(flight.speed).toBeGreaterThan(before + 8);
    expect(flight.y).toBeLessThan(170);
  });

  test('stalls when it climbs too long, drops its nose and flies again', () => {
    fly(5, {pitch: 1});
    expect(events).toContain('stall');
    fly(6, {});
    expect(flight.stalled).toBe(false);
    expect(flight.speed).toBeGreaterThan(STALL);
  });

  test('skids over flat ground it comes down on gently, and breaks where it dives in', () => {
    flight.launch(0, 3, 0, 0, 44, -0.12);
    fly(0.4, {pitch: -0.2});
    expect(events).toContain('touch');
    expect(events).not.toContain('crash');

    flight.launch(0, 40, 0, 0, 60, -1);
    fly(1, {pitch: -1});
    expect(events).toContain('crash');
    fly(2, {});
    expect(events.at(-1)).toBe('relaunch');
    expect(flight.crashed).toBeLessThan(0);
    expect(flight.clearance).toBeGreaterThan(20);
  });

  test('flies the same whatever the frame rate', () => {
    const other = new Flight();
    other.launch(0, 200, 0, 0);
    for (let i = 0; i < 90; i++) flight.step(1 / 45, {...still, roll: 0.6}, flat);
    for (let i = 0; i < 180; i++) other.step(1 / 90, {...still, roll: 0.6}, flat);
    expect(Math.hypot(flight.x - other.x, flight.y - other.y, flight.z - other.z)).toBeLessThan(1);
  });

  test('something solid breaks it once, a tree only costs speed', () => {
    flight.brush(0.5);
    expect(flight.speed).toBeLessThan(44);
    flight.strike();
    flight.strike();
    expect(events).toEqual(['brush', 'crash']);
  });
});

describe('Autopilot', () => {
  test.each(Object.entries(LANDS))('flies a minute over the %s without breaking the wing, close to the ground', (_name, land) => {
    const flight = new Flight();
    const pilot = Object.assign(new Autopilot(), {close: land.low, wide: land.wide});
    const ground = {height: land.heightAt};
    let crashes = 0;
    flight.onEvent = (event) => {
      if (event === 'crash') crashes++;
    };
    flight.launch(0, land.heightAt(0, 0) + 70, 0, 0);
    const heights: number[] = [];
    for (let i = 0; i < 60 * 60; i++) {
      flight.step(1 / 60, pilot.steer(1 / 60, flight, ground), ground);
      heights.push(flight.clearance);
    }
    heights.sort((a, b) => a - b);
    expect(crashes).toBe(0);
    expect(heights[heights.length >> 1]).toBeLessThan(35);
    expect(Math.hypot(flight.x, flight.z)).toBeGreaterThan(1000);
  });
});
