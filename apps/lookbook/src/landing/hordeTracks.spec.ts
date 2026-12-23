import {describe, expect, it} from 'vitest';
import {
  canvasWindow,
  critterAt,
  HOP,
  hopFrame,
  hopSeconds,
  parseLedge,
  runPhase,
  shadowOf,
  type Track,
  trackOnLedge,
} from './hordeTracks';

const track: Track = {
  points: [
    {x: 0, y: 100},
    {x: 100, y: 120},
    {x: 50, y: 80},
  ],
  height: 60,
  count: 4,
};

describe('critterAt()', () => {
  it('stands on the first landing point at phase 0, on the ground', () => {
    expect(critterAt(track, 0)).toEqual({x: 0, y: 100, air: 0, facingLeft: false});
  });

  it('is a whole hop height above the ground line at the middle of a hop', () => {
    // phase 0.25 is the middle of the first of two hops: the ground point halfway, at (50, 110)
    const c = critterAt(track, 0.25);
    expect(c.air).toBe(1);
    expect(c.x).toBe(50);
    expect(c.y).toBe(110 - 60);
  });

  it('lifts by height · 4s(1 − s) within a hop', () => {
    const c = critterAt(track, 0.125); // s = 0.25 of the first hop
    expect(c.air).toBeCloseTo(0.75);
    expect(c.y).toBeCloseTo(105 - 60 * 0.75);
  });

  it('faces left on a hop to a smaller x, right on one to a larger x', () => {
    expect(critterAt(track, 0.2).facingLeft).toBe(false);
    expect(critterAt(track, 0.7).facingLeft).toBe(true);
  });

  it('re-enters at the start of the track when it leaves its end', () => {
    expect(critterAt(track, 1)).toEqual(critterAt(track, 0));
    expect(critterAt(track, 1.25)).toEqual(critterAt(track, 0.25));
    expect(critterAt(track, -0.75)).toEqual(critterAt(track, 0.25));
  });

  it('writes into the object it is handed', () => {
    const out = {x: 0, y: 0, air: 0, facingLeft: false};
    expect(critterAt(track, 0.25, out)).toBe(out);
    expect(out.y).toBe(50);
  });
});

describe('shadowOf()', () => {
  it('is whole and darkest on the ground, half as large and faint at the top', () => {
    expect(shadowOf(0)).toEqual({scale: 1, opacity: 0.45});
    const top = shadowOf(1);
    expect(top.scale).toBe(0.5);
    expect(top.opacity).toBeCloseTo(0.15);
  });

  it('writes into the object it is handed', () => {
    const out = {scale: 0, opacity: 0};
    expect(shadowOf(0.5, out)).toBe(out);
    expect(out.scale).toBe(0.75);
    expect(out.opacity).toBeCloseTo(0.3);
  });
});

describe('canvasWindow()', () => {
  const viewportH = 800;
  const margin = 400;

  it('places a new canvas a margin above the scroll position', () => {
    expect(canvasWindow(1000, viewportH, margin, undefined)).toBe(600);
  });

  it('keeps the top while the view and half a margin around it stay inside the canvas', () => {
    // the canvas covers 600 … 2200; the view of 1000 … 1800 may move 200 up or down
    expect(canvasWindow(1000, viewportH, margin, 600)).toBe(600);
    expect(canvasWindow(800, viewportH, margin, 600)).toBe(600);
    expect(canvasWindow(1200, viewportH, margin, 600)).toBe(600);
  });

  it('jumps to a margin above the scroll position once the scroll passes that', () => {
    expect(canvasWindow(1201, viewportH, margin, 600)).toBe(801);
    expect(canvasWindow(799, viewportH, margin, 600)).toBe(399);
  });
});

describe('the hop clock', () => {
  it('takes longer for a higher hop', () => {
    expect(hopSeconds({...track, height: 120})).toBeGreaterThan(hopSeconds(track));
  });

  it('holds the phase on the landing point while the critter lands and crouches', () => {
    // two hops: run 1 is the start of the second hop, at the second landing point
    expect(runPhase(track, 1)).toBe(0.5);
    expect(runPhase(track, 1 + HOP.ground * 0.99)).toBe(0.5);
    expect(runPhase(track, 1 + HOP.ground + (1 - HOP.ground) / 2)).toBeCloseTo(0.75);
  });

  it('wraps a run past the end of the track to its start', () => {
    expect(runPhase(track, 2)).toBe(0);
    expect(runPhase(track, 2.5)).toBeCloseTo(runPhase(track, 0.5));
  });

  it('lands, crouches, takes off, rises, tops and falls in the order of the hop tag', () => {
    const air = (s: number) => HOP.ground + s * (1 - HOP.ground);
    const frames = [0.01, HOP.ground - 0.01, air(0.05), air(0.3), air(0.5), air(0.8)].map((f) => hopFrame(3 + f));
    // the hop tag: 0 crouch, 1 take-off, 2 rise, 3 top, 4 fall, 5 land
    expect(frames).toEqual([5, 0, 1, 2, 3, 4]);
  });

  it('shows the top frame where critterAt() lifts the critter highest', () => {
    const run = 0 + HOP.ground + 0.5 * (1 - HOP.ground);
    expect(critterAt(track, runPhase(track, run)).air).toBeCloseTo(1);
    expect(hopFrame(run)).toBe(3);
  });
});

describe('parseLedge()', () => {
  it('reads count, height and the way of the horde', () => {
    expect(parseLedge('12 90')).toEqual({count: 12, height: 90, leftwards: false});
    expect(parseLedge('8 140 left')).toEqual({count: 8, height: 140, leftwards: true});
  });

  it('refuses what is no ledge', () => {
    for (const value of ['', '12', '0 90', '12 0', '1.5 90', '12 90 up']) {
      expect(() => parseLedge(value)).toThrow(/^parseLedge: .* got "/);
    }
  });
});

describe('trackOnLedge()', () => {
  for (const width of [390, 1440, 2560]) {
    it(`runs over a page ${width} px wide on the ground line, from beyond one edge to beyond the other`, () => {
      const {points, count, height} = trackOnLedge({count: 12, height: 90, leftwards: false}, 700, width);
      expect({count, height}).toEqual({count: 12, height: 90});
      expect(points.every(({y}) => y === 700)).toBe(true);
      // a critter is 32 px wide and enters unseen
      expect(points[0]!.x).toBeLessThanOrEqual(-32);
      expect(points.at(-1)!.x).toBeCloseTo(width + 40);
      // the hops are all as far, and about as far as they are high
      const hop = points[1]!.x - points[0]!.x;
      expect(hop).toBeGreaterThan(60);
      expect(hop).toBeLessThan(160);
    });
  }

  it('comes from the right on a ledge that says so', () => {
    const {points} = trackOnLedge({count: 1, height: 90, leftwards: true}, 0, 1000);
    expect(points[0]!.x).toBeGreaterThan(points[1]!.x);
  });
});
