import type {Vector3Like} from 'three/webgpu';
import type {SeededRandom} from '../utils/seededRandom';

/**
 * The serpents of a call, pure math: `count` of them leave the hood together, each a spine of `segments` points
 * `spacing` metres apart along the way its head took, `around` characters about each point at up to `girth` metres. The
 * head weaves towards the camera, rears up, strikes from `strikeAt` seconds on past the visitor's shoulder, and after
 * `flight` seconds the serpent is gone.
 *
 * `nearFade` is where a glyph fades out before the camera, in metres; `glow` takes its emission down near the camera:
 * whole beyond `far`, `floor` of it within `near`, or the bloom of a body right before the eye washes the frame green.
 */
export const SERPENT = {
  count: 3,
  segments: 84,
  around: 3,
  spacing: 0.12,
  girth: 0.17,
  strikeAt: 3,
  flight: 5.4,
  nearFade: [0.45, 1.9],
  glow: {floor: 0.12, near: 1.6, far: 8},
} as const;

/** the calls come this many seconds after the clock's start, then every `every` seconds */
const CLOCK = {first: 2.5, every: [9, 14]} as const;

/** what a glyph of a head is, which says what characters it shows and how it is coloured */
export type HeadPart = 'skull' | 'jaw' | 'eye' | 'fang' | 'tongue';

/** The glyphs of a head: forwards, sideways and up from the first point of the spine in metres, and the size of the glyph. */
export const HEAD: readonly {readonly part: HeadPart; readonly at: readonly [number, number, number]; readonly size: number}[] = [
  ...(
    [
      ['skull', 0.62, 0, 0.06, 0.2],
      ['skull', 0.48, 0.13, 0.1, 0.22],
      ['skull', 0.32, 0, 0.2, 0.26],
      ['skull', 0.28, 0.23, 0.14, 0.26],
      ['skull', 0.06, 0.29, 0.13, 0.28],
      ['skull', 0.06, 0, 0.25, 0.28],
      ['skull', -0.14, 0.2, 0.12, 0.26],
      ['jaw', 0.56, 0, -0.06, 0.18],
      ['jaw', 0.4, 0.12, -0.08, 0.2],
      ['jaw', 0.18, 0.2, -0.08, 0.22],
      ['eye', 0.24, 0.17, 0.27, 0.2],
      ['fang', 0.54, 0.09, -0.03, 0.2],
      ['tongue', 0.86, 0, -0.03, 0.16],
    ] as const
  ).flatMap(([part, f, s, u, size]) => (s === 0 ? [0] : [s, -s]).map((side) => ({part, at: [f, side, u] as const, size}))),
];

/** the glyphs about the spine, and with those of the head all of a serpent; the head's are the last */
export const BODY_GLYPHS: number = SERPENT.segments * SERPENT.around;
export const GLYPHS: number = BODY_GLYPHS + HEAD.length;

/** How one serpent goes: where it swings, how high it rears, where it passes the camera, and how late it leaves. */
export interface SerpentSeed {
  /** the swing to the sides in metres, how often it swings on its way, and where in the swing it starts */
  readonly swing: number;
  readonly waves: number;
  readonly phase: number;
  /** how far out to one side the whole way bends, and how high it rises, in metres */
  readonly bend: number;
  readonly rise: number;
  /** where it passes the camera, to the side and up, in metres */
  readonly miss: readonly [number, number];
  readonly delay: number;
}

/** A serpent on its way: its seed, its spine from the head on, three numbers a point, and how many points are out of the hood. */
export interface Serpent {
  readonly seed: SerpentSeed;
  readonly spine: Float64Array;
  /** how far along its way each point is, 0 at the hood, 1 at the camera */
  readonly along: Float64Array;
  out: number;
}

/** Where a glyph is: its middle, its size and fade, and the share of its emission it glows with. */
export interface GlyphState {
  x: number;
  y: number;
  z: number;
  size: number;
  fade: number;
  glow: number;
}

export const newGlyphState = (): GlyphState => ({x: 0, y: 0, z: 0, size: 0, fade: 0, glow: 0});

/** An empty spine for a {@link Serpent}. */
export const spineOf = (): Pick<Serpent, 'spine' | 'along' | 'out'> => ({
  spine: new Float64Array(SERPENT.segments * 3),
  along: new Float64Array(SERPENT.segments),
  out: 0,
});

/** `smoothstep(edge0, edge1, x)` */
function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/** The seed of serpent `k` of a call: the first comes down the middle, the others bend out to either side. */
export function serpentSeed(random: SeededRandom, k: number): SerpentSeed {
  const side = k === 0 ? 0 : k % 2 === 1 ? 1 : -1;
  const past = side === 0 ? (random.next() < 0.5 ? 1 : -1) : side;
  return {
    swing: random.range(0.75, 1.15),
    waves: random.range(1.9, 2.6),
    phase: random.range(0, 2 * Math.PI),
    bend: side * random.range(2.4, 3.8),
    rise: random.range(0.7, 1.9),
    miss: [past * random.range(0.35, 0.8), random.range(-0.25, 0.5)],
    delay: k * 0.22,
  };
}

/**
 * How far along its way the head is `t` seconds after it left: 0 in the hood, 1 at the camera. It slithers out fast,
 * slows down until it stands reared up at `strikeAt`, and strikes from there, faster and faster.
 */
export function headAlong(t: number): number {
  const {strikeAt} = SERPENT;
  const out = Math.min(1, Math.max(0, t / strikeAt));
  const strike = Math.max(0, t - strikeAt);
  return 0.7 * (1 - (1 - out) ** 2) + 0.95 * strike * strike;
}

// the way of a call, set by layOut() for wayAt(): the origin, the line to the camera and the two directions across it
const way = {x: 0, y: 0, z: 0, lx: 0, ly: 0, lz: 0, sx: 0, sz: 0};
const at = {x: 0, y: 0, z: 0};

/** Writes the point `along` the way of `seed` into `at`. */
function wayAt(seed: SerpentSeed, along: number): void {
  const inside = Math.min(1, Math.max(0, along));
  // nothing at the hood and at the camera, all of it between
  const arch = Math.sin(Math.PI * inside) ** 0.75;
  const pass = smoothstep(0.55, 1, along);
  const side = arch * (seed.swing * Math.sin(2 * Math.PI * seed.waves * inside + seed.phase) + seed.bend) + pass * seed.miss[0];
  const up =
    arch * (seed.rise * inside * 1.5 + 0.35 * Math.sin(2 * Math.PI * seed.waves * 0.8 * inside + 1.3 * seed.phase)) +
    pass * seed.miss[1];
  at.x = way.x + way.lx * along + way.sx * side;
  at.y = Math.max(0.35, way.y + way.ly * along + up);
  at.z = way.z + way.lz * along + way.sz * side;
}

/**
 * Lays the spine of `serpent` out `t` seconds after its call, on the way from `origin` to `camera` — where the camera
 * is now, so it is met wherever it moves: the head first, every further point one spacing back along the way the head
 * took, the body wriggling about it. Points still in the hood are not `out`. Allocates nothing.
 */
export function layOut(serpent: Serpent, t: number, origin: Vector3Like, camera: Vector3Like): void {
  const {seed, spine, along} = serpent;
  const time = t - seed.delay;
  way.x = origin.x;
  way.y = origin.y;
  way.z = origin.z;
  way.lx = camera.x - origin.x;
  way.ly = camera.y - origin.y;
  way.lz = camera.z - origin.z;
  const ground = Math.hypot(way.lx, way.lz);
  way.sx = ground > 1e-6 ? -way.lz / ground : 1;
  way.sz = ground > 1e-6 ? way.lx / ground : 0;
  const length = Math.max(1, Math.hypot(way.lx, way.ly, way.lz));

  serpent.out = 0;
  if (time <= 0) return;
  // back along the way from the head, in steps of a third of a spacing of the straight line
  const step = SERPENT.spacing / (3 * length);
  let u = headAlong(time);
  wayAt(seed, u);
  let {x, y, z} = at;
  let walked = 0;
  let i = 0;
  while (i < SERPENT.segments && u > 0) {
    const before = u;
    u = Math.max(0, u - step);
    wayAt(seed, u);
    const walk = Math.hypot(at.x - x, at.y - y, at.z - z);
    for (; i < SERPENT.segments && i * SERPENT.spacing <= walked + walk; i++) {
      const f = walk > 0 ? (i * SERPENT.spacing - walked) / walk : 0;
      // the wriggle runs from the head to the tail, across the way; the head leads and does not wriggle
      const wave = 0.07 * Math.min(1, i / 12) * Math.sin(i * 0.42 - time * 7 + seed.phase);
      spine[3 * i] = x + (at.x - x) * f + way.sx * wave;
      spine[3 * i + 1] = y + (at.y - y) * f;
      spine[3 * i + 2] = z + (at.z - z) * f + way.sz * wave;
      along[i] = before + (u - before) * f;
    }
    walked += walk;
    ({x, y, z} = at);
  }
  serpent.out = i;
}

/** How thick the body is at point `i`, 0 to 1: a neck behind the head, full a quarter down, thin at the tail. */
function thickness(i: number): number {
  const s = i / (SERPENT.segments - 1);
  return (0.55 + 0.45 * smoothstep(0, 0.22, s)) * (1 - 0.93 * smoothstep(0.35, 1, s));
}

/** How wide the jaws are open `t` seconds after the serpent left, 0 to 1: a twitch on the way, all of it at the strike. */
export function jawAt(t: number): number {
  return Math.max(0.2 + 0.12 * Math.sin(t * 9), smoothstep(SERPENT.strikeAt - 0.7, SERPENT.strikeAt, t));
}

/**
 * Writes where glyph `i` of `serpent`, laid out for `t` by {@link layOut}, is for `camera` into `out`, and answers
 * `out`: the glyphs of the body turn about the spine, those of the head stand in the frame of its first point. Its
 * fade is 0 in the hood, before the near plane, past the camera and once the flight is over. Allocates nothing.
 */
export function bodyGlyph(serpent: Serpent, i: number, t: number, camera: Vector3Like, out: GlyphState): GlyphState {
  const {seed, spine, along} = serpent;
  const time = t - seed.delay;
  const inHead = i >= BODY_GLYPHS;
  const point = inHead ? 0 : Math.floor(i / SERPENT.around);
  out.fade = 0;
  out.glow = 0;
  if (point >= serpent.out || serpent.out < 4 || time >= SERPENT.flight) return out;

  // the frame of the spine at the point: ahead, to the side and up
  const [a, b] = [Math.max(0, point - 1), Math.min(serpent.out - 1, point + (inHead ? 3 : 1))];
  let fx = spine[3 * a]! - spine[3 * b]!;
  let fy = spine[3 * a + 1]! - spine[3 * b + 1]!;
  let fz = spine[3 * a + 2]! - spine[3 * b + 2]!;
  const fl = Math.hypot(fx, fy, fz) || 1;
  fx /= fl;
  fy /= fl;
  fz /= fl;
  const sl = Math.hypot(fx, fz);
  const sx = sl > 1e-4 ? -fz / sl : way.sx;
  const sz = sl > 1e-4 ? fx / sl : way.sz;
  // up = ahead × side, turned so that it points up
  const ux = -fy * sz;
  const uy = fx * sz - fz * sx;
  const uz = fy * sx;
  const turn = uy < 0 ? -1 : 1;

  let [ahead, side, up] = [0, 0, 0];
  if (inHead) {
    const {part, at: place, size} = HEAD[i - BODY_GLYPHS]!;
    [ahead, side, up] = place;
    // the lower jaw swings down about the back of the head, the upper one a little up; the fangs hang from it
    const open = jawAt(time) * (part === 'jaw' ? 0.75 : part === 'tongue' ? 0.2 : -0.3);
    const lifted = up - Math.max(0, ahead) * Math.sin(open);
    ahead *= Math.cos(open);
    up = lifted;
    if (part === 'tongue') ahead += 0.16 * Math.max(0, Math.sin(time * 13));
    out.size = size;
  } else {
    const thick = thickness(point);
    const angle = (2 * Math.PI * (i % SERPENT.around)) / SERPENT.around + point * 0.6 + time * 1.4;
    side = SERPENT.girth * thick * Math.cos(angle);
    up = SERPENT.girth * thick * Math.sin(angle);
    out.size = 0.07 + 0.17 * thick;
  }
  out.x = spine[3 * point]! + fx * ahead + sx * side + ux * turn * up;
  out.y = spine[3 * point + 1]! + fy * ahead + uy * turn * up;
  out.z = spine[3 * point + 2]! + fz * ahead + sz * side + uz * turn * up;

  const d = Math.hypot(out.x - camera.x, out.y - camera.y, out.z - camera.z);
  const gone = along[point]!;
  out.fade =
    smoothstep(0, 0.05, gone) *
    smoothstep(SERPENT.nearFade[0], SERPENT.nearFade[1], d) *
    (1 - smoothstep(1.12, 1.4, gone)) *
    (1 - smoothstep(SERPENT.flight - 0.7, SERPENT.flight, time + 0.5 * (point / SERPENT.segments)));
  const {floor, near, far} = SERPENT.glow;
  out.glow = floor + (1 - floor) * smoothstep(near, far, d);
  return out;
}

/**
 * When the hacker calls on its own: 2.5 s after the first {@link due}, then 9 to 14 s after each {@link fired}; never
 * under reduced motion. The next time counts from the call made, not from the one planned, so a long frame or a hidden
 * tab makes one call and leaves no backlog.
 */
export class CallClock {
  readonly #random: SeededRandom;
  #next = Number.NaN;

  constructor(random: SeededRandom) {
    this.#random = random;
  }

  /** Whether a call is due at `now` (seconds); the first call of this starts the clock. */
  due(now: number, reduceMotion: boolean): boolean {
    if (Number.isNaN(this.#next)) this.#next = now + CLOCK.first;
    return !reduceMotion && now >= this.#next;
  }

  /** Says that the hacker called at `now`: the next call is due 9 to 14 s on. */
  fired(now: number): void {
    this.#next = now + this.#random.range(CLOCK.every[0], CLOCK.every[1]);
  }
}
