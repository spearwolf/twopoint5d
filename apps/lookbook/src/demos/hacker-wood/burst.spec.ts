import {Vector3} from 'three/webgpu';
import {describe, expect, it} from 'vitest';
import {SeededRandom} from '../utils/seededRandom';
import {BURST, BurstClock, flightAt, type GlyphSeed, type GlyphState, glyphAt, glyphSeed} from './burst';

const camera = new Vector3(0, 2, 20);
const origin = new Vector3(0, 1, 0);
const state = (): GlyphState => ({x: 0, y: 0, z: 0, size: 0, fade: 0, glow: 0, s: 0});
const at = (out: GlyphState) => new Vector3(out.x, out.y, out.z);
/** the seconds into the flight at which a glyph passes the camera: s = 1 */
const passAt = BURST.flight * 0.8 ** (1 / 0.85);
/** the distance of `p` from the line through `a` and `b` */
const fromLine = (p: Vector3, a: Vector3, b: Vector3) => {
  const d = b.clone().sub(a).normalize();
  const ap = p.clone().sub(a);
  return ap.sub(d.multiplyScalar(ap.dot(d))).length();
};
const seeds = (count: number): GlyphSeed[] => {
  const random = new SeededRandom(20261221);
  return Array.from({length: count}, () => glyphSeed(random));
};

describe('burst', () => {
  it('a glyph closes on the camera and passes it at s = 1', () => {
    const out = state();
    let s = -1;
    for (let t = 0; t <= BURST.flight; t += 1 / 60) {
      glyphAt({r0: 0.5, phi0: 1, spin: 1}, t, origin, camera, out);
      expect(out.s).toBeGreaterThan(s);
      s = out.s;
    }
    expect(flightAt(passAt)).toBeCloseTo(1, 9);
    // a glyph on the line itself is the axis point
    glyphAt({r0: 0, phi0: 0, spin: 1}, passAt, origin, camera, out);
    expect(at(out).distanceTo(camera)).toBeLessThan(1e-9);
    glyphAt({r0: 0, phi0: 0, spin: 1}, 0, origin, camera, out);
    expect(at(out).distanceTo(origin)).toBeLessThan(1e-9);
  });

  it("the glyph's distance from the line grows with s", () => {
    const out = state();
    let last = -1;
    for (let t = 0; t <= BURST.flight; t += 0.1) {
      glyphAt({r0: 0.6, phi0: 2, spin: -1}, t, origin, camera, out);
      const r = fromLine(at(out), origin, camera);
      expect(r).toBeGreaterThan(last);
      last = r;
    }
    glyphAt({r0: 0.6, phi0: 2, spin: -1}, 0, origin, camera, out);
    expect(fromLine(at(out), origin, camera)).toBeCloseTo(0.6 * 0.15, 9);
  });

  it('its size runs from 0.10 to 0.32 m', () => {
    const out = state();
    glyphAt({r0: 0.6, phi0: 2, spin: 1}, 0, origin, camera, out);
    expect(out.size).toBeCloseTo(BURST.size[0], 9);
    glyphAt({r0: 0.6, phi0: 2, spin: 1}, passAt, origin, camera, out);
    expect(out.size).toBeCloseTo(BURST.size[1], 9);
    for (let t = 0; t <= BURST.flight; t += 0.05) {
      glyphAt({r0: 0.6, phi0: 2, spin: 1}, t, origin, camera, out);
      expect(out.size).toBeGreaterThanOrEqual(0.1 - 1e-12);
      expect(out.size).toBeLessThanOrEqual(0.32 + 1e-12);
    }
  });

  it('fade is 0 within 0.35 m of the camera and full beyond 2.2 m and after the first 0.25 s', () => {
    const out = state();
    let full = 0;
    let none = 0;
    for (const seed of seeds(BURST.glyphs)) {
      for (let k = 0; k * (1 / 120) <= BURST.flight; k++) {
        const t = k / 120;
        glyphAt(seed, t, origin, camera, out);
        const d = at(out).distanceTo(camera);
        if (d < 0.35) {
          expect(out.fade).toBe(0);
          none++;
        }
        if (d > 2.2 && t > 0.25 && out.s <= 1.1) {
          expect(out.fade).toBe(1);
          full++;
        }
        if (t === 0) expect(out.fade).toBe(0);
      }
    }
    expect(none).toBeGreaterThan(0);
    expect(full).toBeGreaterThan(0);
  });

  it('fade is 0 from s = 1.25 on', () => {
    const out = state();
    for (const t of [BURST.flight, BURST.flight + 0.1, BURST.flight * 2]) {
      glyphAt({r0: 0.9, phi0: 0, spin: 1}, t, origin, camera, out);
      expect(out.s).toBeGreaterThanOrEqual(1.25 - 1e-12);
      expect(out.fade).toBe(0);
    }
  });

  it('no glyph that shows comes nearer the camera than near + half its size', () => {
    const near = 0.1;
    const out = state();
    let shown = 0;
    for (const seed of seeds(BURST.glyphs)) {
      for (let k = 0; k * (1 / 120) <= BURST.flight; k++) {
        glyphAt(seed, k / 120, origin, camera, out);
        if (out.fade <= 0) continue;
        shown++;
        expect(at(out).distanceTo(camera) - out.size / 2).toBeGreaterThan(near);
      }
    }
    expect(shown).toBeGreaterThan(0);
  });

  it('the line follows the camera', () => {
    const out = state();
    const seed: GlyphSeed = {r0: 0, phi0: 0, spin: 1};
    glyphAt(seed, 1, origin, camera, out);
    const moved = new Vector3(6, 2.5, 18);
    glyphAt(seed, 1, origin, moved, out);
    // halfway on, the glyph lies on the line to the moved camera, and ends on it
    expect(fromLine(at(out), origin, moved)).toBeLessThan(1e-9);
    glyphAt(seed, passAt, origin, moved, out);
    expect(at(out).distanceTo(moved)).toBeLessThan(1e-9);
  });

  it('glow is at most 1, never below its floor, and does not fall as the glyph is farther from the camera', () => {
    const out = state();
    const samples: [d: number, glow: number][] = [];
    for (const seed of seeds(BURST.glyphs)) {
      for (let k = 0; k / 30 <= BURST.flight; k++) {
        glyphAt(seed, k / 30, origin, camera, out);
        expect(out.glow).toBeLessThanOrEqual(1);
        expect(out.glow).toBeGreaterThanOrEqual(BURST.glow.floor);
        samples.push([at(out).distanceTo(camera), out.glow]);
      }
    }
    samples.sort(([a], [b]) => a - b);
    for (let i = 1; i < samples.length; i++) expect(samples[i]![1]).toBeGreaterThanOrEqual(samples[i - 1]![1] - 1e-12);
    // at the camera it is the floor, far off it is whole
    glyphAt({r0: 0, phi0: 0, spin: 1}, passAt, origin, camera, out);
    expect(out.glow).toBeCloseTo(BURST.glow.floor, 9);
    glyphAt({r0: 0, phi0: 0, spin: 1}, 0, origin, camera, out);
    expect(out.glow).toBe(1);
  });

  it('the seeds lie within 0.9 m of the line and turn both ways', () => {
    const all = seeds(BURST.glyphs);
    expect(all.every(({r0}) => r0 >= 0 && r0 < 0.9)).toBe(true);
    expect(all.some(({spin}) => spin === 1)).toBe(true);
    expect(all.some(({spin}) => spin === -1)).toBe(true);
  });
});

describe('BurstClock', () => {
  it('fires first 2.5 s after the start, then every 9 to 14 s', () => {
    const clock = new BurstClock(new SeededRandom(20261221));
    expect(clock.due(10, false)).toBe(false);
    expect(clock.due(12.49, false)).toBe(false);
    expect(clock.due(12.5, false)).toBe(true);
    clock.fired(12.5);
    let last = 12.5;
    for (let n = 0; n < 20; n++) {
      let now = last;
      while (!clock.due(now, false)) now += 0.01;
      expect(now - last).toBeGreaterThanOrEqual(9 - 0.011);
      expect(now - last).toBeLessThanOrEqual(14 + 0.011);
      clock.fired(now);
      last = now;
    }
  });

  it('none under reduced motion', () => {
    const clock = new BurstClock(new SeededRandom(1));
    for (let now = 0; now < 60; now += 0.25) expect(clock.due(now, true)).toBe(false);
  });

  it('a frame of 10 s fires at most one burst', () => {
    const clock = new BurstClock(new SeededRandom(7));
    clock.due(0, false);
    expect(clock.due(10, false)).toBe(true);
    clock.fired(10);
    expect(clock.due(10, false)).toBe(false);
    // after a hidden tab of a minute, one burst and no backlog
    expect(clock.due(70, false)).toBe(true);
    clock.fired(70);
    expect(clock.due(70, false)).toBe(false);
    expect(clock.due(78.9, false)).toBe(false);
  });
});
