/**
 * The tracks of the horde: where its critters hop, worked out from the layout of the page, and where a
 * critter is at a given moment of its run. Everything here is in CSS pixels in page coordinates, `y`
 * down, and pure: the scene (`horde.ts`) reads the rects and the clock, these functions turn them into
 * positions.
 */

/** A hop track: its landing points from one end to the other, the height of its hops, its critters. */
export type Track = {points: {x: number; y: number}[]; height: number; count: number};

/** Where a critter is: its feet, how far up in its hop (0 on the ground, 1 at the top), its facing. */
export type CritterPlace = {x: number; y: number; air: number; facingLeft: boolean};

/** How the shadow of a critter is drawn: its size against the one on the ground, and its opacity. */
export type ShadowLook = {scale: number; opacity: number};

/**
 * An element the horde hops along, its top edge the ground: `data-ledge="<count> <height>"` on the
 * page, with `left` behind it for a horde that comes from the right.
 */
export type Ledge = {count: number; height: number; leftwards: boolean};

/** Reads a `data-ledge` attribute. Throws for one that names no whole count and no height above 0. */
export function parseLedge(value: string): Ledge {
  const match = /^([1-9]\d*) ([1-9]\d*)( left)?$/.exec(value);
  if (!match)
    throw new Error(`parseLedge: a ledge is "<count> <height>" or "<count> <height> left", got ${JSON.stringify(value)}`);
  return {count: Number(match[1]), height: Number(match[2]), leftwards: match[3] !== undefined};
}

// a critter re-enters with all of its 32 pixels beyond the edge of the page
const BEYOND = 40;
// how far a hop goes for its height
const REACH = 1.15;

/** The track along a ledge: from one edge of the page to the other, on the ground line `y`. */
export function trackOnLedge({count, height, leftwards}: Ledge, y: number, pageWidth: number): Track {
  const way = pageWidth + 2 * BEYOND;
  const hops = Math.max(2, Math.round(way / (height * REACH)));
  const points = Array.from({length: hops + 1}, (_, i) => ({x: -BEYOND + (way * i) / hops, y}));
  return {points: leftwards ? points.reverse() : points, height, count};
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

/** The seconds one hop of `track` takes, on the ground and in the air: higher hops take longer. */
export function hopSeconds(track: Track): number {
  return (AIR_TIME * Math.sqrt(track.height)) / (1 - HOP.ground);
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
