import {Vector3} from 'three';
import {describe, expect, it} from 'vitest';
import {CLEARING_RADIUS, laneDistance, PATH, pathAt} from './cameraPath';

describe('cameraPath', () => {
  it('the path stays 15 to 33 m from the middle and 1.4 to 3.0 m high', () => {
    const at = new Vector3();
    for (let k = 0; k < PATH.samples; k++) {
      pathAt((2 * Math.PI * k) / PATH.samples, at);
      const r = Math.hypot(at.x, at.z);
      expect(r).toBeGreaterThanOrEqual(15 - 1e-9);
      expect(r).toBeLessThanOrEqual(33 + 1e-9);
      expect(at.y).toBeGreaterThanOrEqual(1.4 - 1e-9);
      expect(at.y).toBeLessThanOrEqual(3.0 + 1e-9);
    }
  });

  it('pathAt is periodic', () => {
    const a = new Vector3();
    const b = new Vector3();
    for (const theta of [0, 0.35, 1, 2.5, 4, 6]) {
      pathAt(theta, a);
      pathAt(theta + 2 * Math.PI, b);
      expect(a.distanceTo(b)).toBeLessThan(1e-9);
    }
  });

  it('laneDistance is 0 on the path', () => {
    const at = new Vector3();
    for (let i = 0; i < 12; i++) {
      pathAt(0.1 + (2 * Math.PI * i) / 12, at);
      expect(laneDistance(at.x, at.z)).toBeLessThan(0.05);
    }
  });

  it('laneDistance off a flat stretch', () => {
    // at θ = π/6, r = 33 and dr/dθ = 0: the lane runs across the radius there
    const theta = Math.PI / 6;
    expect(Math.abs(laneDistance(36 * Math.cos(theta), 36 * Math.sin(theta)) - 3)).toBeLessThan(0.05);
  });

  it('the clearing and the rim', () => {
    expect(laneDistance(0, 0)).toBeGreaterThanOrEqual(CLEARING_RADIUS);
  });
});
