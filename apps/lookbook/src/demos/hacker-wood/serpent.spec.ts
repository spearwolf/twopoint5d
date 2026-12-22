import {describe, expect, it} from 'vitest';
import {SeededRandom} from '../utils/seededRandom';
import {
  bodyGlyph,
  CallClock,
  GLYPHS,
  headAlong,
  layOut,
  newGlyphState,
  SERPENT,
  type Serpent,
  serpentSeed,
  spineOf,
} from './serpent';

const ORIGIN = {x: 0.1, y: 1.5, z: 0.1};
const EYE = {x: 9, y: 1.7, z: -8};
const STEP = 1 / 30;

const seeds = () => {
  const random = new SeededRandom(7);
  return Array.from({length: SERPENT.count}, (_, k) => serpentSeed(random, k));
};
const serpents = (): Serpent[] => seeds().map((seed) => ({seed, ...spineOf()}));

describe('serpent', () => {
  it('leaves the hood, comes to the camera and is through before the flight ends', () => {
    expect(headAlong(0)).toBe(0);
    let before = 0;
    for (let t = STEP; t <= SERPENT.flight; t += STEP) {
      const now = headAlong(t);
      expect(now).toBeGreaterThanOrEqual(before);
      before = now;
    }
    expect(headAlong(SERPENT.strikeAt)).toBeLessThan(0.8);
    expect(headAlong(SERPENT.flight)).toBeGreaterThan(1.4);
  });

  it('the body follows the way of the head, its points one spacing apart along it', () => {
    for (const serpent of serpents()) {
      layOut(serpent, 2.4, ORIGIN, EYE);
      const {spine, out} = serpent;
      expect(out).toBeGreaterThan(20);
      for (let i = 1; i < out; i++) {
        const gap = Math.hypot(
          spine[3 * i]! - spine[3 * i - 3]!,
          spine[3 * i + 1]! - spine[3 * i - 2]!,
          spine[3 * i + 2]! - spine[3 * i - 1]!,
        );
        // a chord of the way, and the wriggle of the body on top
        expect(gap).toBeGreaterThan(SERPENT.spacing * 0.5);
        expect(gap).toBeLessThan(SERPENT.spacing * 1.5);
      }
    }
  });

  it('weaves: on its way a serpent swings to both sides of the straight line or far out to one', () => {
    const length = Math.hypot(EYE.x - ORIGIN.x, EYE.z - ORIGIN.z);
    const [sx, sz] = [-(EYE.z - ORIGIN.z) / length, (EYE.x - ORIGIN.x) / length];
    for (const serpent of serpents()) {
      let [left, right] = [0, 0];
      for (let t = 0.5; t < SERPENT.strikeAt; t += STEP) {
        layOut(serpent, t, ORIGIN, EYE);
        const off = (serpent.spine[0]! - ORIGIN.x) * sx + (serpent.spine[2]! - ORIGIN.z) * sz;
        left = Math.min(left, off);
        right = Math.max(right, off);
      }
      expect(right - left).toBeGreaterThan(1);
    }
  });

  it('keeps above the ground and holds finite numbers, whatever the camera', () => {
    for (const eye of [EYE, {x: 0.1, y: 9, z: 0.1}, ORIGIN, {x: -12, y: 1.3, z: 3}]) {
      for (const serpent of serpents()) {
        for (let t = 0; t <= SERPENT.flight; t += 0.1) {
          layOut(serpent, t, ORIGIN, eye);
          for (let i = 0; i < serpent.out; i++) {
            expect(Number.isFinite(serpent.spine[3 * i]! + serpent.spine[3 * i + 1]! + serpent.spine[3 * i + 2]!)).toBe(true);
            expect(serpent.spine[3 * i + 1]!).toBeGreaterThan(0.1);
          }
        }
      }
    }
  });

  it('shows no glyph the near plane of 0.1 m would cut, and dims its glow beside the camera', () => {
    const state = newGlyphState();
    let shown = 0;
    for (const serpent of serpents()) {
      for (let t = 0; t <= SERPENT.flight; t += STEP) {
        layOut(serpent, t, ORIGIN, EYE);
        for (let i = 0; i < GLYPHS; i++) {
          bodyGlyph(serpent, i, t, EYE, state);
          expect(state.fade).toBeGreaterThanOrEqual(0);
          expect(state.fade).toBeLessThanOrEqual(1);
          if (state.fade === 0) continue;
          shown++;
          const d = Math.hypot(state.x - EYE.x, state.y - EYE.y, state.z - EYE.z);
          expect(d - state.size / 2).toBeGreaterThan(0.1);
          if (d < SERPENT.glow.near) expect(state.glow).toBeCloseTo(SERPENT.glow.floor, 6);
        }
      }
    }
    expect(shown).toBeGreaterThan(1000);
  });

  it('nothing shows before a serpent has left the hood nor when the flight is over', () => {
    const state = newGlyphState();
    for (const serpent of serpents()) {
      for (const t of [0, SERPENT.flight + serpent.seed.delay]) {
        layOut(serpent, t, ORIGIN, EYE);
        for (let i = 0; i < GLYPHS; i++) expect(bodyGlyph(serpent, i, t, EYE, state).fade).toBe(0);
      }
    }
  });
});

describe('CallClock', () => {
  it('calls 2.5 s after the first look, then 9 to 14 s after each call, never under reduced motion', () => {
    const clock = new CallClock(new SeededRandom(3));
    expect(clock.due(10, false)).toBe(false);
    expect(clock.due(12.4, false)).toBe(false);
    expect(clock.due(12.5, true)).toBe(false);
    expect(clock.due(12.5, false)).toBe(true);
    clock.fired(13);
    expect(clock.due(21.9, false)).toBe(false);
    expect(clock.due(27, false)).toBe(true);
  });

  it('a long pause leaves no backlog', () => {
    const clock = new CallClock(new SeededRandom(3));
    clock.due(0, false);
    expect(clock.due(500, false)).toBe(true);
    clock.fired(500);
    expect(clock.due(500, false)).toBe(false);
    expect(clock.due(508.9, false)).toBe(false);
  });
});
