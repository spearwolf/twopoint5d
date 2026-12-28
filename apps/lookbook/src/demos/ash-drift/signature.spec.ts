import {describe, expect, it} from 'vitest';
import {SPREAD, STROKES, signatureWay, turnBetween, wayAt} from './signature';

const from = {x: -30, z: 20, yaw: Math.PI, speed: 18};
const way = signatureWay(10, -40, from);
const blank = () => ({x: 0, y: 0, z: 0, yaw: 0, bend: 0, speed: 0, time: 0});

describe('the signature', () => {
  it('starts where the bike is and passes through every point of every stroke, on the ground', () => {
    expect(Math.hypot(way[0]!.x - from.x, way[0]!.z - from.z)).toBeLessThan(1e-6);
    for (const [u, v] of STROKES.flat()) {
      const near = Math.min(...way.map((p) => Math.hypot(p.x - (10 + u), p.y, p.z - (-40 - v))));
      expect(near).toBeLessThan(0.6);
    }
  });

  it('lifts off once between two strokes', () => {
    const lifts = way.filter((p, i) => i > 0 && p.y > 0 && way[i - 1]!.y === 0).length;
    expect(lifts).toBe(STROKES.length - 1);
    expect(Math.max(...way.map((p) => p.y))).toBeGreaterThan(2);
    expect(Math.max(...way.map((p) => p.y))).toBeLessThan(8);
  });

  it('never jumps from place to place, and slows down for a bend', () => {
    for (let i = 1; i < way.length; i++) {
      expect(Math.hypot(way[i]!.x - way[i - 1]!.x, way[i]!.z - way[i - 1]!.z)).toBeLessThan(0.8);
      expect(way[i]!.time).toBeGreaterThan(way[i - 1]!.time);
    }
    const tight = way.reduce((a, b) => (Math.abs(b.bend) > Math.abs(a.bend) ? b : a));
    expect(tight.speed).toBeLessThan(13);
    expect(Math.max(...way.map((p) => p.speed))).toBeGreaterThan(22);
  });

  it('stays within its spread', () => {
    for (const [u, v] of STROKES.flat()) {
      expect(Math.abs(u - SPREAD.u)).toBeLessThanOrEqual(SPREAD.halfU);
      expect(Math.abs(v - SPREAD.v)).toBeLessThanOrEqual(SPREAD.halfV);
    }
  });

  it('is read by the time, between its points and past its end', () => {
    const middle = wayAt(way, (way[40]!.time + way[41]!.time) / 2, blank());
    expect(middle.x).toBeCloseTo((way[40]!.x + way[41]!.x) / 2, 6);
    const end = wayAt(way, 1e6, blank());
    expect(end.x).toBeCloseTo(way.at(-1)!.x, 6);
  });

  it('turns the short way round', () => {
    expect(turnBetween(3, -3)).toBeCloseTo(2 * Math.PI - 6, 9);
    expect(turnBetween(-3, 3)).toBeCloseTo(6 - 2 * Math.PI, 9);
  });
});
