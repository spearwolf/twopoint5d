import {describe, expect, it} from 'vitest';
import {
  canvasWindow,
  critterAt,
  DESKTOP_MIN_WIDTH,
  HOP,
  hopFrame,
  hopSeconds,
  runPhase,
  shadowOf,
  TRACK_ANCHORS,
  type Track,
  tracksFromAnchors,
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

/** The rects of every anchor, `dy` below where a page of `width` lays them out. */
const rects = (dy = 0, only?: string): Record<string, DOMRectReadOnly> =>
  Object.fromEntries(
    TRACK_ANCHORS.map((name, i) => {
      const shift = only === undefined || only === name ? dy : 0;
      return [name, {top: 1000 + 300 * i + shift, height: 100} as DOMRectReadOnly];
    }),
  );

describe('tracksFromAnchors()', () => {
  for (const width of [390, 1440]) {
    describe(`on a page ${width} px wide`, () => {
      it('lays out four tracks of 12, 10, 16 and 12 critters, 50 in all', () => {
        const tracks = tracksFromAnchors(rects(), 0, width);
        expect(tracks.map(({count}) => count)).toEqual([12, 10, 16, 12]);
        expect(tracks.reduce((sum, {count}) => sum + count, 0)).toBe(50);
        for (const t of tracks) {
          expect(t.points.length).toBeGreaterThanOrEqual(6);
          expect(t.height).toBeGreaterThan(0);
        }
      });

      it('moves every point by Δ when the anchors move by Δ', () => {
        const before = tracksFromAnchors(rects(), 0, width);
        const after = tracksFromAnchors(rects(37), 0, width);
        before.forEach((t, i) => {
          t.points.forEach((p, j) => {
            expect(after[i]!.points[j]!.x).toBeCloseTo(p.x);
            expect(after[i]!.points[j]!.y).toBeCloseTo(p.y + 37);
          });
        });
      });

      it('reads the rects in page coordinates: a scroll moves the rects, not the tracks', () => {
        const before = tracksFromAnchors(rects(), 0, width);
        const scrolled = tracksFromAnchors(rects(-500), 500, width);
        scrolled.forEach((t, i) => {
          t.points.forEach((p, j) => {
            expect(p.y).toBeCloseTo(before[i]!.points[j]!.y);
          });
        });
      });

      it('runs every track from beyond one edge of the page to beyond the other', () => {
        for (const t of tracksFromAnchors(rects(), 0, width)) {
          const xs = t.points.map(({x}) => x);
          expect(Math.min(...xs)).toBeLessThan(-16);
          expect(Math.max(...xs)).toBeGreaterThan(width + 16);
        }
      });
    });
  }

  it('moves only the tracks that hang on an anchor that moved', () => {
    const before = tracksFromAnchors(rects(), 0, 390);
    const after = tracksFromAnchors(rects(50, 'horde-label'), 0, 390);
    // on a phone the third track hangs on the horde label alone, the others not at all
    after[2]!.points.forEach((p, j) => {
      expect(p.y).toBeCloseTo(before[2]!.points[j]!.y + 50);
    });
    for (const i of [0, 1, 3]) expect(after[i]).toEqual(before[i]);
  });

  it('takes the desktop tracks from the desktop width on', () => {
    const phone = tracksFromAnchors(rects(), 0, DESKTOP_MIN_WIDTH - 1);
    const desktop = tracksFromAnchors(rects(), 0, DESKTOP_MIN_WIDTH);
    expect(desktop[0]!.points.length).toBeGreaterThan(phone[0]!.points.length);
  });

  it('refuses a missing anchor, by its name', () => {
    const some = rects();
    delete some['strip'];
    expect(() => tracksFromAnchors(some, 0, 390)).toThrow('tracksFromAnchors: there is no rect for the anchor "strip"');
  });
});
