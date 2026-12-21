import {describe, expect, it} from 'vitest';
import {CLEARING, clearance, flightRoute, LANE, ROUTE_HIGH, ROUTE_LOW} from './lane';

/** the distance of a point to the circle of the lane */
const offCircle = (x: number, z: number) => Math.abs(Math.hypot(x - LANE.centreX, z - LANE.centreZ) - LANE.radius);

describe('clearance', () => {
  it('is 0 on the lane and in the clearing and 1 well away from both', () => {
    expect(clearance(0, 0)).toBe(0);
    expect(clearance(900, 0)).toBe(0);
    expect(clearance(450, 450)).toBe(0);
    expect(clearance(450 + 450 + 11, 0)).toBe(0);
    expect(clearance(450, 0)).toBe(1);
    expect(clearance(450 + 450 + 25, 0)).toBe(1);
    expect(clearance(450 + 450 - 25, 0)).toBe(1);
  });

  it('rises between 0 and 1 with the distance off the circle', () => {
    let last = 0;
    for (const off of [13, 14, 16, 18, 19.5]) {
      const c = clearance(900 + off, 0);
      expect(c).toBeGreaterThan(last);
      expect(c).toBeLessThan(1);
      last = c;
    }
    expect(clearance(900 + 16, 0)).toBeGreaterThan(0);
  });

  it('keeps the clearing off the lane free as well', () => {
    expect(clearance(0, CLEARING.radius - 1)).toBe(0);
  });
});

describe('flightRoute', () => {
  const route = flightRoute();
  const ground = (a: readonly number[], b: readonly number[]) => Math.hypot(b[0]! - a[0]!, b[2]! - a[2]!);

  it('has 48 poses by default', () => {
    expect(route).toHaveLength(48);
    expect(flightRoute(12)).toHaveLength(12);
  });

  it('starts in the clearing and closes on itself', () => {
    const [x, , z] = route[0]!.eye;
    expect(Math.hypot(x, z)).toBeLessThan(CLEARING.radius);
    const steps = route.map((pose, i) => ground(pose.eye, route[(i + 1) % route.length]!.eye));
    for (const step of steps) expect(Math.abs(step / steps[steps.length - 1]! - 1)).toBeLessThan(0.01);
  });

  it('keeps every pose below 16 m, and the middle of each chord, inside the lane', () => {
    route.forEach((pose, i) => {
      const [x, y, z] = pose.eye;
      const [nx, , nz] = route[(i + 1) % route.length]!.eye;
      if (y < 16) expect(offCircle(x, z)).toBeLessThanOrEqual(LANE.half - 2);
      expect(offCircle((x + nx) / 2, (z + nz) / 2)).toBeLessThanOrEqual(LANE.half - 2);
    });
  });

  it('looks ahead along the route', () => {
    route.forEach((pose, i) => {
      const next = route[(i + 1) % route.length]!.eye;
      const tx = next[0] - pose.eye[0];
      const tz = next[2] - pose.eye[2];
      expect((pose.look[0] - pose.eye[0]) * tx + (pose.look[2] - pose.eye[2]) * tz).toBeGreaterThan(0);
    });
  });

  it('climbs to ROUTE_HIGH over the far half and stays at ROUTE_LOW near the clearing', () => {
    expect(Math.max(...route.map((pose) => pose.eye[1]))).toBe(ROUTE_HIGH);
    for (const pose of route) {
      if (pose.eye[0] < 150) expect(pose.eye[1]).toBe(ROUTE_LOW);
    }
  });
});
