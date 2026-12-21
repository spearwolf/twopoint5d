import type {Vector3Like} from 'three/webgpu';
import type {SeededRandom} from '../utils/seededRandom';

/**
 * A burst of the figure: `glyphs` characters, each `flight` seconds on its way; its fade runs from 0 at
 * `nearFade[0]` metres from the camera to full at `nearFade[1]`; a glyph grows from `size[0]` to `size[1]`
 * metres as it closes on the camera.
 *
 * `glow` scales a glyph's emission down near the camera: whole beyond `glow.far` metres, `glow.floor` of it
 * within `glow.near`, smoothly between. A glyph's area on the screen grows as 1/d² and the boxes of the
 * cloud overlap many times near the pass, so at full emission the bloom saturates and washes the whole
 * frame — trees included — green; the fade alone only starts within 2.2 m.
 */
export const BURST = {
  glyphs: 180,
  flight: 4.2,
  nearFade: [0.35, 2.2],
  size: [0.1, 0.32],
  glow: {floor: 0.15, near: 2, far: 12},
} as const;

/** the bursts come this many seconds after the clock's start, then every `every` seconds */
const CLOCK = {first: 2.5, every: [9, 14]} as const;

/** Where a glyph of a burst runs: its radius about the line (`r0`, metres), its angle at the start and its turn. */
export interface GlyphSeed {
  readonly r0: number;
  readonly phi0: number;
  readonly spin: 1 | -1;
}

/**
 * Where a glyph is: its middle, its size and fade, the share of its emission it glows with (`glow`, see
 * {@link BURST}), and how far along the line it runs (`s`, 1 at the camera).
 */
export interface GlyphState {
  x: number;
  y: number;
  z: number;
  size: number;
  fade: number;
  glow: number;
  s: number;
}

/** `smoothstep(edge0, edge1, x)` */
function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/** The seed of a glyph out of `random`: a radius `0.9 √u`, so the glyphs fill a disc evenly, an angle and a turn. */
export function glyphSeed(random: SeededRandom): GlyphSeed {
  return {r0: 0.9 * Math.sqrt(random.next()), phi0: random.range(0, 2 * Math.PI), spin: random.next() < 0.5 ? 1 : -1};
}

/** How far along its line a glyph is `t` seconds into its flight: `s = 1.25 · (t / flight)^0.85`, 1 at the camera. */
export function flightAt(t: number): number {
  return 1.25 * Math.max(0, t / BURST.flight) ** 0.85;
}

/**
 * Writes where the glyph of `seed` is `t` seconds into its flight into `out`, and answers `out`. It runs
 * along the line from `origin` to `camera` — the camera's position now, so the cloud closes on the camera
 * wherever it moves and passes it at `s = 1` —, at `r0 · (0.15 + 1.6 s)` about the line, turned by
 * `phi0 + spin · 0.9 · t · (1 + s)`. Its fade is 0 for its first moment, within 0.35 m of the camera and
 * once it is well past it, so no glyph meets the near plane while it shows; its glow falls to a floor
 * as it nears the camera. Allocates nothing.
 */
export function glyphAt(seed: GlyphSeed, t: number, origin: Vector3Like, camera: Vector3Like, out: GlyphState): GlyphState {
  const s = flightAt(t);
  const lx = camera.x - origin.x;
  const ly = camera.y - origin.y;
  const lz = camera.z - origin.z;
  const length = Math.hypot(lx, ly, lz) || 1;
  const dx = lx / length;
  const dy = ly / length;
  const dz = lz / length;
  // u = d × up, or d × x where the line runs (nearly) straight up; v = u × d
  let ux = -dz;
  let uy = 0;
  let uz = dx;
  if (Math.abs(dy) > 0.99) {
    ux = 0;
    uy = dz;
    uz = -dy;
  }
  const ul = Math.hypot(ux, uy, uz);
  ux /= ul;
  uy /= ul;
  uz /= ul;
  const vx = uy * dz - uz * dy;
  const vy = uz * dx - ux * dz;
  const vz = ux * dy - uy * dx;

  const radius = seed.r0 * (0.15 + 1.6 * s);
  const phi = seed.phi0 + seed.spin * 0.9 * t * (1 + s);
  const cos = radius * Math.cos(phi);
  const sin = radius * Math.sin(phi);
  out.x = origin.x + s * lx + cos * ux + sin * vx;
  out.y = origin.y + s * ly + cos * uy + sin * vy;
  out.z = origin.z + s * lz + cos * uz + sin * vz;
  out.s = s;
  out.size = BURST.size[0] + (BURST.size[1] - BURST.size[0]) * Math.min(1, s);
  const d = Math.hypot(out.x - camera.x, out.y - camera.y, out.z - camera.z);
  out.fade = smoothstep(0, 0.25, t) * smoothstep(BURST.nearFade[0], BURST.nearFade[1], d) * (1 - smoothstep(1.1, 1.25, s));
  const {floor, near, far} = BURST.glow;
  out.glow = floor + (1 - floor) * smoothstep(near, far, d);
  return out;
}

/**
 * When the figure fires on its own: 2.5 s after the first {@link due}, then 9 to 14 s after each
 * {@link fired}; never under reduced motion. The next time counts from the burst fired, not from the one
 * planned, so a long frame or a hidden tab fires one burst and leaves no backlog.
 */
export class BurstClock {
  readonly #random: SeededRandom;
  #next = Number.NaN;

  constructor(random: SeededRandom) {
    this.#random = random;
  }

  /** Whether a burst is due at `now` (seconds); the first call starts the clock. */
  due(now: number, reduceMotion: boolean): boolean {
    if (Number.isNaN(this.#next)) this.#next = now + CLOCK.first;
    return !reduceMotion && now >= this.#next;
  }

  /** Says that a burst was called at `now`: the next one is due 9 to 14 s on. */
  fired(now: number): void {
    this.#next = now + this.#random.range(CLOCK.every[0], CLOCK.every[1]);
  }
}
