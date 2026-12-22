import {Vector3} from 'three';
import {describe, expect, it} from 'vitest';
import {CLEARING_RADIUS, insideLane, laneDistance, LOOK_AT, PATH, pathAt, poseAt} from './cameraPath';

describe('cameraPath', () => {
  it('the path stays 10 to 16 m from the middle and 1.3 to 2.1 m high', () => {
    const at = new Vector3();
    for (let k = 0; k < PATH.samples; k++) {
      pathAt((2 * Math.PI * k) / PATH.samples, at);
      const r = Math.hypot(at.x, at.z);
      expect(r).toBeGreaterThanOrEqual(10 - 1e-9);
      expect(r).toBeLessThanOrEqual(16 + 1e-9);
      expect(at.y).toBeGreaterThanOrEqual(1.3 - 1e-9);
      expect(at.y).toBeLessThanOrEqual(2.1 + 1e-9);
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
    // at θ = π/6, r = 16 and dr/dθ = 0: the lane runs across the radius there
    const theta = Math.PI / 6;
    expect(Math.abs(laneDistance(19 * Math.cos(theta), 19 * Math.sin(theta)) - 3)).toBeLessThan(0.05);
  });

  it('the clearing and the rim', () => {
    expect(laneDistance(0, 0)).toBeGreaterThanOrEqual(CLEARING_RADIUS);
  });

  it('insideLane tells the side the hacker sits on', () => {
    const at = new Vector3();
    for (let i = 0; i < 12; i++) {
      pathAt((2 * Math.PI * i) / 12, at);
      expect(insideLane(at.x * 0.95, at.z * 0.95)).toBe(true);
      expect(insideLane(at.x * 1.05, at.z * 1.05)).toBe(false);
    }
  });

  it('poseAt(0) stands at θ = 0.35', () => {
    const pose = {position: new Vector3(), target: new Vector3()};
    const expected = new Vector3();
    poseAt(0, pose);
    expect(pose.position.distanceTo(pathAt(0.35, expected))).toBeLessThan(1e-9);
  });

  it('the pose comes round after PATH.seconds', () => {
    const a = {position: new Vector3(), target: new Vector3()};
    const b = {position: new Vector3(), target: new Vector3()};
    for (const seconds of [0, 10, 33.3, 90]) {
      poseAt(seconds, a);
      poseAt(seconds + PATH.seconds, b);
      expect(a.position.distanceTo(b.position)).toBeLessThan(1e-9);
    }
  });

  it('the camera flies along the lane the wood keeps clear', () => {
    const pose = {position: new Vector3(), target: new Vector3()};
    for (let k = 0; k < 200; k++) {
      poseAt((PATH.seconds * k) / 200, pose);
      // the camera is on the lane (the polyline's chords cut the curve by a fraction of a millimetre), so no trunk stands closer than the clearance
      expect(laneDistance(pose.position.x, pose.position.z)).toBeLessThan(0.01);
    }
  });

  it("the target is over the hacker's hood", () => {
    const pose = {position: new Vector3(), target: new Vector3(1, 2, 3)};
    poseAt(12, pose);
    expect(pose.target.equals(LOOK_AT)).toBe(true);
    expect(LOOK_AT.toArray()).toEqual([0, 2.3, 0]);
  });
});
