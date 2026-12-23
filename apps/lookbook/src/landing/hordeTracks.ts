/**
 * The tracks of the horde: where its critters hop, worked out from the layout of the page, and where a
 * critter is at a given moment of its run. Everything here is in CSS pixels in page coordinates, `y`
 * down, and pure: the scene (`horde.ts`) reads the rects and the clock, these functions turn them into
 * positions.
 */
import {randomAt, SeededRandom} from '~demos/utils/seededRandom';

/** A hop track: its landing points from one end to the other, the height of its hops. */
export type Track = {points: {x: number; y: number}[]; height: number};

/**
 * One critter of the horde: a track of its own, where on it the critter starts, in hops, the seconds
 * one hop takes, and the seed of its {@link stroll}.
 */
export type Hopper = {track: Track; start: number; hopTime: number; seed: number};

/** Where a critter is: its feet, how far up in its hop (0 on the ground, 1 at the top), its facing. */
export type CritterPlace = {x: number; y: number; air: number; facingLeft: boolean};

/** How the shadow of a critter is drawn: its size against the one on the ground, and its opacity. */
export type ShadowLook = {scale: number; opacity: number};

/**
 * An element the horde hops along, its top edge the ground: `data-ledge="<crowd> <height>"` on the
 * page, with `left` behind it for a horde that comes from the right. `crowd` is the critters per
 * 1000 px of the page, so a wide window is as crowded as a narrow one; `height` that of the highest hops.
 */
export type Ledge = {crowd: number; height: number; leftwards: boolean};

/** Reads a `data-ledge` attribute. Throws for one that names no whole crowd and no height above 0. */
export function parseLedge(value: string): Ledge {
  const match = /^([1-9]\d*) ([1-9]\d*)( left)?$/.exec(value);
  if (!match)
    throw new Error(`parseLedge: a ledge is "<crowd> <height>" or "<crowd> <height> left", got ${JSON.stringify(value)}`);
  return {crowd: Number(match[1]), height: Number(match[2]), leftwards: match[3] !== undefined};
}

// a critter re-enters with all of its 32 pixels beyond the edge of the page
const BEYOND = 40;
// how far the highest hop goes for its height
const REACH = 1.15;
// the lowest hops, as a share of the highest
const LOWEST = 0.3;
// how far down from its edge the critters use a ledge, in px: some hop in front of others
const DEPTH = 30;

/** Value noise along a line, in [0, 1): smooth between the random values at the whole numbers. */
export function noiseAt(seed: number, x: number): number {
  const i = Math.floor(x);
  const f = x - i;
  const a = randomAt(seed, i);
  return a + (randomAt(seed, i + 1) - a) * f * f * (3 - 2 * f);
}

/**
 * How crowded the horde is at `x` px along its way, from nearly 0 in a gap to 1 in the thick of a
 * pack: a noise of packs some hundred px long with a finer one on it, its lower part cut to gaps.
 */
export function crowdAt(seed: number, x: number): number {
  const noise = 0.7 * noiseAt(seed, x / 260) + 0.3 * noiseAt(seed + 1, x / 90);
  return Math.max(0.03, Math.min(1, (noise - 0.3) / 0.45)) ** 1.5;
}

/**
 * The horde of a ledge whose top edge is at `y`: `crowd` critters per 1000 px of the page, spread as
 * {@link crowdAt} says, the same for the same `seed`. Each has a track of its own — how high it hops,
 * where it lands, how far down the ledge it runs —, so no two hop in step. All tracks are as long and
 * take as long: a lower hop is shorter and sooner over, the packs stay together. Sorted by the ground
 * line, those in front last.
 */
export function hordeOn({crowd, height, leftwards}: Ledge, y: number, pageWidth: number, seed: number): Hopper[] {
  const random = new SeededRandom(seed);
  const reach = height * REACH;
  // a hop longer than the page and its room beyond the edges: each track starts up to that hop earlier
  const way = pageWidth + 2 * BEYOND + reach;
  const lap = (way / reach) * hopSeconds(height);
  const count = Math.max(1, Math.round((crowd * pageWidth) / 1000));
  const horde = Array.from({length: count}, (_, k): Hopper => {
    let at = 0;
    do at = random.range(0, way);
    while (random.next() > crowdAt(seed, at));
    const ownHeight = height * random.range(LOWEST, 1);
    const earlier = random.range(0, reach);
    const ground = y + Math.floor(random.range(0, DEPTH));
    const hops = Math.max(2, Math.round(way / (REACH * Math.sqrt(height * ownHeight))));
    const points = Array.from({length: hops + 1}, (_, i) => {
      const x = -BEYOND - earlier + (way * i) / hops;
      return {x: leftwards ? pageWidth - x : x, y: ground};
    });
    return {
      track: {points, height: ownHeight},
      start: ((at + earlier) / way) * hops,
      hopTime: lap / hops,
      seed: seed + 101 * (k + 1),
    };
  });
  return horde.sort((a, b) => a.track.points[0]!.y - b.track.points[0]!.y);
}

/** The seconds a critter that was hit takes to break up. */
export const GLITCH_SECONDS = 0.5;

// a critter falls back or runs ahead by up to this many hops, and changes its mind this often, in seconds
const STROLL = {hops: 1.5, seconds: 9} as const;

/**
 * How many hops a critter is into its run at `now` seconds: at the pace of its track, and by a slow
 * noise of its own ahead of it or behind. Never runs back: the noise is slower than the pace.
 */
export function stroll({start, hopTime, seed}: Hopper, now: number): number {
  // the seed shifts the noise as well, or all critters would change their pace at the same moments
  const drift = 2 * noiseAt(seed, now / STROLL.seconds + randomAt(seed, 0)) - 1;
  return start + now / hopTime + STROLL.hops * drift;
}

/**
 * Where a critter is at `phase` along `track` — 0 at its first landing point, 1 at its last, where
 * it re-enters at the first: its feet on the ground line between the two landing points of its hop,
 * lifted by `height · 4s(1 − s)` at the share `s` of the hop; `air` is that lift as a share of the
 * height. Writes into `out` when given one.
 */
export function critterAt(track: Track, phase: number, out?: CritterPlace): CritterPlace {
  const hops = track.points.length - 1;
  const t = (phase - Math.floor(phase)) * hops;
  const i = Math.min(Math.floor(t), hops - 1);
  const s = t - i;
  const p0 = track.points[i]!;
  const p1 = track.points[i + 1]!;
  const air = 4 * s * (1 - s);
  const place = out ?? {x: 0, y: 0, air: 0, facingLeft: false};
  place.x = p0.x + (p1.x - p0.x) * s;
  place.y = p0.y + (p1.y - p0.y) * s - track.height * air;
  place.air = air;
  place.facingLeft = p1.x < p0.x;
  return place;
}

/** Lets a critter in anew: from `now` on it runs from the first landing point of its track, beyond the edge of the page. */
export function reenter(hopper: Hopper, now: number): void {
  hopper.start -= stroll(hopper, now);
}

/**
 * How broken up a critter is `seconds` after it was hit, for the `Glitch` of the library: at once well
 * visible, 1 — gone — after {@link GLITCH_SECONDS}.
 */
export function glitchAfter(seconds: number): number {
  return Math.min(1, 0.25 + (0.75 * seconds) / GLITCH_SECONDS);
}

/** The shadow of a critter `air` up in its hop: `scale = 1 − 0.5·air`, `opacity = 0.45 − 0.3·air`. Writes into `out` when given one. */
export function shadowOf(air: number, out?: ShadowLook): ShadowLook {
  const look = out ?? {scale: 0, opacity: 0};
  look.scale = 1 - 0.5 * air;
  look.opacity = 0.45 - 0.3 * air;
  return look;
}

/**
 * The `top` of the horde's canvas, `viewportH + 2·margin` tall: `top` as it is while the view and
 * half a margin above and below it, `[scrollY − margin/2, scrollY + viewportH + margin/2]`, stay
 * inside `[top, top + viewportH + 2·margin]`; else — and for a canvas without a `top` yet —
 * `scrollY − margin`, the view in its middle again.
 */
export function canvasWindow(scrollY: number, viewportH: number, margin: number, top: number | undefined): number {
  if (top !== undefined && scrollY - margin / 2 >= top && scrollY + viewportH + margin / 2 <= top + viewportH + 2 * margin) {
    return top;
  }
  return scrollY - margin;
}

/**
 * The timing of a hop, as shares of its time. A hop starts on the ground: the critter lands — the
 * frame `land` of the hop tag — and crouches, standing on its landing point for the share `ground`.
 * Then it is in the air, at the share `s` of {@link critterAt}: it takes off, rises, tops and falls,
 * each frame up to the `s` named here.
 */
export const HOP = {ground: 0.22, takeOff: 0.15, rise: 0.4, top: 0.6} as const;

// the frames of the hop tag (apps/lookbook/assets-src/README.md, landing)
const CROUCH = 0;
const TAKE_OFF = 1;
const RISE = 2;
const TOP = 3;
const FALL = 4;
const LAND = 5;

// seconds in the air per square root of the hop height in CSS px: the time of a thrown body, about
// 0.54 s for the 60-px hops of the phone, 0.83 s for the 140-px hops of the desktop
const AIR_TIME = 0.07;

/** The seconds a hop of `height` takes, on the ground and in the air: higher hops take longer. */
export function hopSeconds(height: number): number {
  return (AIR_TIME * Math.sqrt(height)) / (1 - HOP.ground);
}

/** The share `s` of the hop in the air at the share `f` of its time; 0 on the ground. */
function airShare(f: number): number {
  return f < HOP.ground ? 0 : (f - HOP.ground) / (1 - HOP.ground);
}

/**
 * The phase along `track` of a critter `run` hops into its run, for {@link critterAt}: on the
 * landing point of its hop while it lands and crouches, then along its arc. A run past the last
 * hop goes on from the first.
 */
export function runPhase(track: Track, run: number): number {
  const hops = track.points.length - 1;
  const total = run - hops * Math.floor(run / hops);
  const i = Math.floor(total);
  return (i + airShare(total - i)) / hops;
}

/**
 * The frame of the hop tag — 0 crouch, 1 take-off, 2 rise, 3 top, 4 fall, 5 land — of a critter
 * `run` hops into its run: picked from the same share of the hop as its phase, so the squash and
 * the stretch fall where the arc puts them.
 */
export function hopFrame(run: number): number {
  const f = run - Math.floor(run);
  if (f < HOP.ground / 2) return LAND;
  if (f < HOP.ground) return CROUCH;
  const s = airShare(f);
  if (s < HOP.takeOff) return TAKE_OFF;
  if (s < HOP.rise) return RISE;
  if (s < HOP.top) return TOP;
  return FALL;
}
