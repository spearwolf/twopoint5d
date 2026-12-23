import {describe, expect, it} from 'vitest';
import {
  canvasWindow,
  critterAt,
  crowdAt,
  GLITCH_SECONDS,
  glitchAfter,
  HOP,
  hopFrame,
  hopSeconds,
  hordeOn,
  noiseAt,
  parseLedge,
  reenter,
  runPhase,
  shadowOf,
  stroll,
  type Track,
} from './hordeTracks';

const track: Track = {
  points: [
    {x: 0, y: 100},
    {x: 100, y: 120},
    {x: 50, y: 80},
  ],
  height: 60,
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
    expect(hopSeconds(120)).toBeGreaterThan(hopSeconds(60));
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
  it('reads crowd, height and the way of the horde', () => {
    expect(parseLedge('12 90')).toEqual({crowd: 12, height: 90, leftwards: false});
    expect(parseLedge('8 140 left')).toEqual({crowd: 8, height: 140, leftwards: true});
  });

  it('refuses what is no ledge', () => {
    for (const value of ['', '12', '0 90', '12 0', '1.5 90', '12 90 up']) {
      expect(() => parseLedge(value)).toThrow(/^parseLedge: .* got "/);
    }
  });
});

describe('noiseAt()', () => {
  it('is smooth, in [0, 1) and the same for the same seed', () => {
    for (let x = -3; x < 20; x += 0.01) {
      const value = noiseAt(5, x);
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
      expect(Math.abs(noiseAt(5, x + 0.01) - value)).toBeLessThan(0.02);
    }
    expect(noiseAt(5, 1.3)).toBe(noiseAt(5, 1.3));
    expect(noiseAt(5, 1.3)).not.toBe(noiseAt(6, 1.3));
  });
});

describe('hordeOn()', () => {
  const ledge = {crowd: 30, height: 120, leftwards: false};

  for (const width of [390, 1440, 2560]) {
    it(`crowds a page ${width} px wide by its width, from beyond one edge to beyond the other`, () => {
      const horde = hordeOn(ledge, 700, width, 7);
      expect(horde).toHaveLength(Math.round(30 * (width / 1000)));
      for (const {track} of horde) {
        // a critter is 32 px wide and enters and leaves unseen
        expect(track.points[0]!.x).toBeLessThanOrEqual(-32);
        expect(track.points.at(-1)!.x).toBeGreaterThanOrEqual(width + 32);
        expect(track.height).toBeLessThanOrEqual(120);
        expect(track.points.every(({y}) => y >= 700 && y < 740)).toBe(true);
      }
    });
  }

  it('has at least one critter on the narrowest page', () => {
    expect(hordeOn({...ledge, crowd: 1}, 0, 320, 7)).toHaveLength(1);
  });

  it('comes from the right on a ledge that says so', () => {
    const {track} = hordeOn({...ledge, leftwards: true}, 0, 1000, 7)[0]!;
    expect(track.points[0]!.x).toBeGreaterThanOrEqual(1032);
    expect(track.points.at(-1)!.x).toBeLessThanOrEqual(-32);
  });

  it('is the same for the same seed, and another for another', () => {
    expect(hordeOn(ledge, 0, 1440, 7)).toEqual(hordeOn(ledge, 0, 1440, 7));
    expect(hordeOn(ledge, 0, 1440, 7)).not.toEqual(hordeOn(ledge, 0, 1440, 8));
  });

  it('stands in packs and gaps, as crowdAt() has them', () => {
    const horde = hordeOn(ledge, 0, 20000, 7);
    const places = horde.map(({track, start}) => critterAt(track, start / (track.points.length - 1)).x);
    const inThePacks = places.filter((x) => crowdAt(7, x + 40) > 0.3).length;
    let packs = 0;
    for (let x = 0; x < 20000; x++) if (crowdAt(7, x) > 0.3) packs++;
    // more of the horde than its even share is in the packs
    expect(inThePacks / horde.length).toBeGreaterThan(1.4 * (packs / 20000));
  });

  it('draws those in front last', () => {
    const grounds = hordeOn(ledge, 0, 1440, 7).map(({track}) => track.points[0]!.y);
    expect(grounds).toEqual([...grounds].sort((a, b) => a - b));
  });

  it('takes as long for every track, so the packs stay together', () => {
    const laps = hordeOn(ledge, 0, 1440, 7).map(({track, hopTime}) => hopTime * (track.points.length - 1));
    for (const lap of laps) expect(lap).toBeCloseTo(laps[0]!);
  });
});

describe('stroll()', () => {
  it('keeps near the pace of the track and never runs back', () => {
    for (const hopper of hordeOn({crowd: 30, height: 140, leftwards: false}, 0, 1440, 7)) {
      let last = stroll(hopper, 0);
      for (let now = 0.1; now < 60; now += 0.1) {
        const run = stroll(hopper, now);
        expect(run).toBeGreaterThan(last);
        expect(Math.abs(run - hopper.start - now / hopper.hopTime)).toBeLessThanOrEqual(1.5);
        last = run;
      }
    }
  });
});

describe('reenter()', () => {
  it('starts the critter beyond the edge it comes from, and lets it run on from there', () => {
    for (const leftwards of [false, true]) {
      for (const hopper of hordeOn({crowd: 10, height: 140, leftwards}, 0, 1440, 7)) {
        reenter(hopper, 33);
        const {x} = critterAt(hopper.track, runPhase(hopper.track, stroll(hopper, 33)));
        // rounding may leave the run a hair before the start, which is the end of the track: unseen as well
        expect(x <= -32 || x >= 1440 + 32).toBe(true);
        expect(stroll(hopper, 33)).toBeCloseTo(0);
        expect(stroll(hopper, 34)).toBeGreaterThan(0);
      }
    }
  });
});

describe('glitchAfter()', () => {
  it('shows at once and ends gone', () => {
    expect(glitchAfter(0)).toBeGreaterThan(0.2);
    expect(glitchAfter(GLITCH_SECONDS / 2)).toBeLessThan(1);
    expect(glitchAfter(GLITCH_SECONDS)).toBe(1);
    expect(glitchAfter(60)).toBe(1);
  });
});
