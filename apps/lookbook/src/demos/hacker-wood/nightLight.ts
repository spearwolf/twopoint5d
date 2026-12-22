import {
  abs,
  add,
  cameraPosition,
  clamp,
  div,
  dot,
  exp,
  length,
  max,
  mix,
  mul,
  mx_noise_float,
  normalize,
  oneMinus,
  positionWorld,
  pow,
  sin,
  smoothstep,
  sub,
  uniform,
  vec2,
  vec3,
} from 'three/tsl';
import {Color, MathUtils, type Node, Vector3, Vector4} from 'three/webgpu';

type Vec3 = Node<'vec3'>;
type Float = Node<'float'>;

/** the direction at `elevation` over the horizon and `azimuth` from +x towards +z, in degrees */
function direction(elevation: number, azimuth: number): Vector3 {
  const [e, a] = [MathUtils.degToRad(elevation), MathUtils.degToRad(azimuth)];
  return new Vector3(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e));
}

/** the direction towards the moon: low, so that a tree's shadow is longer than the tree */
export const MOON = direction(30, 135);
/** where the disc hangs: under the light it stands for, where the picture of the camera still holds it */
export const MOON_DISC = direction(19, 135);

const TOWARDS_MOON = vec3(MOON.x, MOON.y, MOON.z) as unknown as Vec3;

/** the colour behind everything before the sky is drawn */
export const HAZE = new Color('#171334');

/** the sky and the mist, linear: its zenith, the mist along the horizon, and the glow around the moon */
const ZENITH = vec3(0.004, 0.003, 0.014);
const HORIZON = vec3(0.052, 0.054, 0.165);
const GLOW = vec3(0.2, 0.31, 0.46);

/** what is left of the light in the shade: a violet from above, a drowned teal from below, linear */
const SHADE_ABOVE = vec3(0.045, 0.034, 0.11);
const SHADE_BELOW = vec3(0.008, 0.02, 0.032);
/** the hard cold moonlight and the edge it draws around what stands against it, linear */
const MOONLIGHT = vec3(1.3, 1.6, 2.1);
const EDGE = vec3(0.2, 0.34, 0.62);

/** the hacker's screens: where their light comes from, its colour, linear, and the distance at which it is half */
export const LAMP = {at: [0, 0.95, 0], color: [3.6, 0.16, 2.1], radius: 4.6} as const;
/** the light of a serpent */
const SERPENT = {color: [0.35, 3.4, 1.3], radius: 2.2} as const;
/** how many serpents give light at once */
export const SERPENT_LIGHTS = 3;

/** How much of the moonlight comes through the crowns to `point`, 0 to 1: shafts along the moon's direction. */
function shaft(point: Vec3): Float {
  // where the ray through the point meets the ground: every point of one ray gets the same light
  const at = sub(point.xz, mul(vec2(MOON.x, MOON.z), div(point.y, MOON.y)));
  const a = sin(add(mul(at.x, 0.62), mul(sin(mul(at.y, 0.37)), 1.7)));
  const b = sin(add(mul(at.y, 0.71), mul(sin(mul(at.x, 0.29)), 1.4)));
  return smoothstep(-0.45, 0.25, mul(a, b)) as unknown as Float;
}

/** The colour of the sky in the unit direction `towards`, and of the mist that hides what stands there. */
export function skyAt(towards: Vec3): Vec3 {
  const up = clamp(towards.y, 0, 1);
  const base = mix(HORIZON, ZENITH, smoothstep(0.02, 0.62, up));
  const near = max(dot(towards, vec3(MOON_DISC.x, MOON_DISC.y, MOON_DISC.z)), 0);
  const glow = add(mul(pow(near, 5), 0.3), mul(pow(near, 40), 0.9));
  return add(base, mul(GLOW, glow)) as unknown as Vec3;
}

/** How far the mist hides the fragment drawn: the distance, and a bank that lies on the ground and drifts by `time`. */
export function mistAt(time: Float): {readonly color: Vec3; readonly factor: Float} {
  const away = sub(positionWorld, cameraPosition);
  const distance = length(away);
  const far = oneMinus(exp(mul(max(sub(distance, 15), 0), -0.034)));
  const drift = mx_noise_float(
    vec3(mul(positionWorld.x, 0.09).add(mul(time, 0.05)), mul(time, 0.03), mul(positionWorld.z, 0.09)),
  );
  const bank = mul(
    exp(mul(max(positionWorld.y, 0), -0.75)),
    mul(smoothstep(13, 32, distance), smoothstep(-0.5, 0.6, drift).mul(0.5)),
  );
  const factor = clamp(add(far, mul(bank, oneMinus(far))), 0, 0.985);
  // the mist around the hacker holds the light of the screens: by how near the line of sight passes them
  const towards = normalize(away) as unknown as Vec3;
  const lamp = vec3(...LAMP.at);
  const along = clamp(dot(sub(lamp, cameraPosition), towards), 0, distance);
  const past = length(sub(add(cameraPosition, mul(towards, along)), lamp));
  const halo = mul(vec3(0.34, 0.02, 0.24), mul(exp(mul(past, -0.3)), 0.8));
  return {color: add(skyAt(towards), halo) as unknown as Vec3, factor: factor as unknown as Float};
}

/** How much of each light reaches a point: 1 all of it, the default. */
export interface Reach {
  readonly moon?: Float;
  readonly lamp?: Float;
  /** what a surface facing away from a lamp still gets of it, 0.06 by default: more on the floor, which lies almost along the light */
  readonly wrap?: number;
}

/**
 * The one light of the wood, for trees — impostors and models —, floor and thicket alike: a violet shade, shafts of a
 * hard moon, a cold edge around what stands against the moon, and the coloured lamps, the magenta of the hacker's
 * screens and the green of the serpents, which light what faces them and fall off with the distance.
 */
export class NightLight {
  readonly #lamp = uniform(new Vector4(...LAMP.at, 1));
  readonly #serpents = Array.from({length: SERPENT_LIGHTS}, () => uniform(new Vector4(0, 0, 0, 0)));

  /** The strength of the screens, 1 the usual one. */
  set lamp(strength: number) {
    this.#lamp.value.w = strength;
  }

  /** Puts the light of serpent `i` at (`x`, `y`, `z`); a `strength` of 0 puts it out. */
  setSerpent(i: number, x: number, y: number, z: number, strength: number): void {
    this.#serpents[i]!.value.set(x, y, z, strength);
  }

  /** The light of the lamps at `point` on a surface facing `normal`; `wrap` is what a surface facing away still gets. */
  #lamps(normal: Vec3, point: Vec3, wrap: number, reach: Float | number): Vec3 {
    const from = (at: Node<'vec4'>, color: readonly [number, number, number], radius: number) => {
      const to = sub(at.xyz, point);
      const d = length(to);
      const facing = add(mul(max(dot(normal, div(to, max(d, 0.01))), 0), 1 - wrap), wrap);
      const near = div(d, radius);
      return mul(vec3(...color), mul(at.w, div(facing, add(1, mul(near, near)))));
    };
    let sum = mul(from(this.#lamp as unknown as Node<'vec4'>, LAMP.color, LAMP.radius), reach);
    for (const at of this.#serpents) sum = add(sum, from(at as unknown as Node<'vec4'>, SERPENT.color, SERPENT.radius));
    return sum as unknown as Vec3;
  }

  /** Lights `albedo` of a surface facing `normal` (unit) at `point`, all in world space. */
  shade(albedo: Vec3, normal: Vec3, point: Vec3, {moon, lamp, wrap = 0.06}: Reach = {}): Vec3 {
    const above = mix(SHADE_BELOW, SHADE_ABOVE, add(mul(normal.y, 0.5), 0.5));
    // two hard steps, as an inker shades: lit, half lit, and nothing
    const facing = dot(normal, TOWARDS_MOON);
    const steps = add(mul(smoothstep(0.02, 0.12, facing), 0.4), mul(smoothstep(0.4, 0.52, facing), 0.6));
    const moonlight = mul(MOONLIGHT, mul(steps, moon ?? shaft(point)));
    const view = normalize(sub(cameraPosition, point));
    const rim = pow(oneMinus(clamp(abs(dot(normal, view)), 0, 1)), 3);
    const against = smoothstep(-0.2, 0.9, dot(view, TOWARDS_MOON).negate());
    const lit = mul(albedo, add(add(above, moonlight), this.#lamps(normal, point, wrap, lamp ?? 1)));
    return add(lit, mul(EDGE, mul(rim, mul(against, 0.35)))) as unknown as Vec3;
  }

  /**
   * Lights the paint of a flat plant or figure at `point`, whose surface is in the paint: the moon by `moon`, the
   * lamps from every side. `lift` is the least the paint takes of a light, or black ink would stay black beside a lamp.
   */
  flat(paint: Vec3, point: Vec3, moon: Float, lift = 0.014): Vec3 {
    const up = vec3(0, 1, 0) as unknown as Vec3;
    const light = add(add(SHADE_ABOVE, mul(MOONLIGHT, mul(moon, 0.6))), mul(this.#lamps(up, point, 0.8, 1), 0.6));
    return mul(add(paint, lift), light) as unknown as Vec3;
  }
}
