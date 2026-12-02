/**
 * The tracks of the horde (docs/superpowers/specs/2026-12-01-landing-page-design.md, §3.3): where
 * the 50 critters hop, worked out from the layout of the page, and where a critter is at a given
 * moment of its run. Everything here is in CSS pixels in page coordinates, `y` down, and pure: the
 * scene (`horde.ts`) reads the rects and the clock, these functions turn them into positions.
 */

/** A hop track: its landing points from one end to the other, the height of its hops, its critters. */
export type Track = {points: {x: number; y: number}[]; height: number; count: number};

/** Where a critter is: its feet, how far up in its hop (0 on the ground, 1 at the top), its facing. */
export type CritterPlace = {x: number; y: number; air: number; facingLeft: boolean};

/** How the shadow of a critter is drawn: its size against the one on the ground, and its opacity. */
export type ShadowLook = {scale: number; opacity: number};

/** The page lays out its desktop from this width on (`landing.css`), and the horde takes its desktop tracks. */
export const DESKTOP_MIN_WIDTH = 1024;

/**
 * The `data-track-anchor` names of the sections the tracks hang on, top to bottom: the scroller
 * band, the comic panel, the asset chips, the horde label, the lookbook strip, the 01/02/03 rows.
 */
export const TRACK_ANCHORS = ['scroller', 'panel', 'chips', 'horde-label', 'strip', 'rows'] as const;
export type TrackAnchor = (typeof TRACK_ANCHORS)[number];

/**
 * Where a track hangs on an anchor: the `y` the anchor has on its board — its top, or its middle
 * for a section the page turns, whose bounding box grows at the top as it turns.
 */
type AnchorRef = {anchor: TrackAnchor; y: number; middle?: true};

/**
 * A track as its board drew it, in the board's page coordinates. Its points hang on `from`, moved
 * with it; with `to` as well, on both, so that the stretch between the two anchors is stretched
 * with the stretch of the page between them.
 */
type TrackPlan = {from: AnchorRef; to?: AnchorRef; points: readonly (readonly [number, number])[]; height: number; count: number};

type Board = {width: number; tracks: readonly TrackPlan[]};

// The tracks of the phone board (design §3.3, docs/superpowers/specs/2026-12-01-landing-page-design.md),
// a page 390 px wide. The first track starts at 420 rather than the board's 400, so that a critter
// that re-enters there does so with all of its 32 px beyond the right edge
const PHONE: Board = {
  width: 390,
  tracks: [
    // from the right end of the scroller band down across the xerox scrap to the left edge
    {
      from: {anchor: 'scroller', y: 1052, middle: true},
      to: {anchor: 'panel', y: 1446},
      points: [
        [420, 1100],
        [330, 1150],
        [262, 1185],
        [190, 1240],
        [118, 1275],
        [48, 1320],
        [-30, 1350],
      ],
      height: 60,
      count: 12,
    },
    // left to right through the "got assets?" block, over the comic panel
    {
      from: {anchor: 'panel', y: 1446},
      points: [
        [-30, 1590],
        [60, 1560],
        [150, 1590],
        [240, 1550],
        [330, 1600],
        [420, 1580],
      ],
      height: 110,
      count: 10,
    },
    // a row of short hops on the horde label
    {
      from: {anchor: 'horde-label', y: 2066},
      points: [
        [-30, 2050],
        [50, 2055],
        [130, 2045],
        [210, 2058],
        [290, 2048],
        [370, 2056],
        [450, 2050],
      ],
      height: 95,
      count: 16,
    },
    // from the right edge down over the lookbook strip into the 01/02/03 rows
    {
      from: {anchor: 'strip', y: 2090},
      to: {anchor: 'rows', y: 2420},
      points: [
        [420, 2130],
        [330, 2200],
        [240, 2250],
        [150, 2330],
        [60, 2380],
        [-30, 2420],
      ],
      height: 120,
      count: 12,
    },
  ],
};

// The tracks of the desktop board, a page 1440 px wide
const DESKTOP: Board = {
  width: 1440,
  tracks: [
    // from the right end of the scroller band down across the xerox scrap to the chips
    {
      from: {anchor: 'scroller', y: 820, middle: true},
      to: {anchor: 'chips', y: 1250},
      points: [
        [1480, 860],
        [1330, 900],
        [1180, 950],
        [1030, 990],
        [880, 1030],
        [730, 1075],
        [580, 1110],
        [430, 1150],
        [280, 1185],
        [130, 1215],
        [-40, 1250],
      ],
      height: 70,
      count: 12,
    },
    // left to right under the chips and the comic panel, above the horde label
    {
      from: {anchor: 'panel', y: 1120},
      to: {anchor: 'horde-label', y: 1530},
      points: [
        [-40, 1500],
        [130, 1470],
        [300, 1505],
        [470, 1460],
        [640, 1500],
        [810, 1465],
        [980, 1505],
        [1150, 1470],
        [1320, 1500],
        [1480, 1480],
      ],
      height: 120,
      count: 10,
    },
    // a row of short hops along the horde label, above the lookbook strip
    {
      from: {anchor: 'horde-label', y: 1530},
      points: [
        [-40, 1585],
        [90, 1590],
        [220, 1580],
        [350, 1592],
        [480, 1583],
        [610, 1590],
        [740, 1582],
        [870, 1591],
        [1000, 1584],
        [1130, 1590],
        [1260, 1583],
        [1390, 1588],
        [1500, 1585],
      ],
      height: 95,
      count: 16,
    },
    // from the right edge down over the lookbook strip into the 01/02/03 rows
    {
      from: {anchor: 'strip', y: 1620},
      to: {anchor: 'rows', y: 2020},
      points: [
        [1480, 1660],
        [1290, 1730],
        [1100, 1790],
        [910, 1850],
        [720, 1905],
        [530, 1950],
        [340, 1990],
        [150, 2020],
        [-40, 2045],
      ],
      height: 140,
      count: 12,
    },
  ],
};

/**
 * The four tracks of the page, their points placed relative to the anchor rects they hang on:
 * `rects` as `getBoundingClientRect()` answers them at the scroll position `scrollY`, keyed by
 * {@link TRACK_ANCHORS}. A page narrower than {@link DESKTOP_MIN_WIDTH} takes the tracks of the
 * phone board, a wider one those of the desktop board; `x` is scaled from the board's width to
 * `pageWidth`.
 */
export function tracksFromAnchors(rects: Record<string, DOMRectReadOnly>, scrollY: number, pageWidth: number): Track[] {
  const board = pageWidth < DESKTOP_MIN_WIDTH ? PHONE : DESKTOP;
  const sx = pageWidth / board.width;
  const pageY = (ref: AnchorRef): number => {
    const rect = rects[ref.anchor];
    if (rect === undefined) {
      throw new Error(`tracksFromAnchors: there is no rect for the anchor ${JSON.stringify(ref.anchor)}`);
    }
    return rect.top + scrollY + (ref.middle ? rect.height / 2 : 0);
  };
  return board.tracks.map(({from, to, points, height, count}) => {
    const a = pageY(from);
    const stretch = to === undefined ? 1 : (pageY(to) - a) / (to.y - from.y);
    return {
      points: points.map(([x, y]) => ({x: x * sx, y: a + (y - from.y) * stretch})),
      height,
      count,
    };
  });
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
