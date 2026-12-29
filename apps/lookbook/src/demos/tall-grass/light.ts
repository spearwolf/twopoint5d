import {
  asin,
  atan,
  cameraPosition,
  clamp,
  color,
  dot,
  exp,
  float,
  fract,
  luminance,
  max,
  mix,
  normalize,
  positionWorld,
  smoothstep,
  texture,
  uniform,
  uniformArray,
  vec2,
} from 'three/tsl';
import {Color, type Texture, Vector3, Vector4} from 'three/webgpu';

/** TSL chains lose their type at every swizzle; the shaders of this demo name their nodes plainly */
export type N = any;

/** the one colour of the scavenger: the jacket, the flares, the rag on the mower */
export const FLARE = new Color('#ff2f55');

/** as many flares light what stands around them, the nearest ones */
const FLARES = 5;

/** towards the sun, over the houses to the left and a little ahead; it is painted lower than it shines */
export const SUN = new Vector3(-0.84, 0.47, -0.34).normalize();

/** where the painted sun stands in its ring, in turns, and where the ring begins and how far it rises, in degrees */
const [PAINTED, BELOW, RISE] = [0.236, 1.6, 64];
const OFFSET = PAINTED - Math.atan2(SUN.x, -SUN.z) / (2 * Math.PI);

export interface Skies {
  readonly storm: Texture;
  readonly morning: Texture;
}

/** What lights the land: the painted sky, the sun and the shade as the grass takes them, the flares, a flash, and the haze. */
export class Light {
  readonly time = uniform(0);
  /** 0 under the storm to 1 on the morning after it */
  readonly morning = uniform(0);
  /** 1 the simulation */
  readonly sim = uniform(0);
  /** a flash of lightning, 0 to 1 */
  readonly flash = uniform(0);
  /** the same two colours `GrassField#setLook()` takes */
  readonly sunColor = uniform(new Color());
  readonly shade = uniform(new Color());
  /** the flares on the porches around: their places, and how bright each burns */
  readonly flares: readonly Vector4[] = Array.from({length: FLARES}, () => new Vector4(0, 0, 0, 0));
  /** who walks there: the place of their feet, and how tall they stand */
  readonly walker = uniform(new Vector4(0, 0, 0, 1.7));
  readonly #flares = uniformArray(this.flares as Vector4[], 'vec4');
  readonly #skies: Skies;

  constructor(skies: Skies) {
    this.#skies = skies;
  }

  /** What is seen in the sky along `ray`, a unit vector. */
  skyAt = (ray: N): N => {
    const turn: N = atan(ray.x, ray.z.negate())
      .div(Math.PI * 2)
      .add(OFFSET)
      .fract();
    const v: N = asin(clamp(ray.y, -1, 1))
      .mul(180 / Math.PI)
      .add(BELOW)
      .div(RISE);
    // no derivative across the seam: the pictures have one level
    const at = (picture: Texture, high: N, top: string): N =>
      mix(texture(picture, vec2(turn, clamp(high, 0.002, 0.996))).level(float(0)).rgb, color(top), smoothstep(0.75, 1, high));
    const storm: N = at(this.#skies.storm, v, '#0d1c28');
    const morning: N = at(this.#skies.morning, v, '#0098a8');
    // the simulation draws the same clouds as steps of one signal
    const signal: N = luminance(storm).mul(5).floor().div(5);
    const scan: N = smoothstep(0.86, 0.9, fract(v.mul(46)));
    const drawn: N = mix(color('#04011a'), color('#5a1bb8'), signal.mul(1.3)).add(color('#0a4a78').mul(scan).mul(v.oneMinus()));
    return mix(mix(storm, morning, this.morning), drawn, this.sim).add(color('#9fc4e8').mul(this.flash).mul(0.5));
  };

  /** Fades what is far away into the air over the lawns: gold towards the sun, slate away from it. */
  haze = (paint: N, at: N = positionWorld): N => {
    const way: N = at.sub(cameraPosition);
    const far: N = way.length();
    const towards: N = dot(normalize(way.xz), normalize(vec2(SUN.x, SUN.z)))
      .mul(0.5)
      .add(0.5);
    const storm: N = mix(color('#22384a'), color('#b36a22'), towards.pow(5));
    const air: N = mix(mix(storm, color('#8ad8cb'), this.morning), color('#1a0a4a'), this.sim);
    return mix(
      paint,
      air,
      float(1)
        .sub(exp(far.mul(-1 / 420).mul(far.div(140).min(1))))
        .mul(0.92),
    );
  };

  /** The red of the flares on what stands around them; `tone` is what the place looks like without it. */
  flareOn = (tone: N, at: N): N => {
    const lit: N = this.flares
      .map((_, i): N => {
        const flare: N = this.#flares.element(i);
        const way: N = at.sub(flare.xyz);
        return flare.w.mul(exp(dot(way, way).mul(-0.045)));
      })
      .reduce((sum, one) => sum.add(one));
    return tone.add(color(FLARE).mul(luminance(tone).mul(2.5).add(0.025)).mul(lit));
  };

  /** The last word on everything that lies on the land. */
  finish = (tone: N, at: N): N => {
    const flashed: N = tone.mul(this.flash.mul(1.1).add(1)).add(color('#8fb2d8').mul(luminance(tone)).mul(this.flash));
    // nothing glows here but the simulation: what is brighter than white would bloom
    return this.haze(this.flareOn(flashed, at), at).min(this.sim.mul(3).add(1));
  };

  /**
   * The shadow of the scavenger on a place of the ground or a blade, 0 to 1: a line of soft edges from their feet away from the
   * sun. A figure that walks has the near map of a `GroundShadowMap` drawn in every frame, with all that stands around it;
   * one figure costs this.
   */
  walkerShade = (at: N): N => {
    const {x, y, z} = SUN;
    const shift: N = vec2(x / y, z / y);
    const feet: N = this.walker;
    const from: N = at.xz.sub(shift.mul(at.y.sub(feet.y))).sub(feet.xz);
    const along: N = shift.mul(feet.w).negate();
    const share: N = clamp(dot(from, along).div(dot(along, along)), 0, 1);
    return smoothstep(0.42, 0.2, from.sub(along.mul(share)).length());
  };

  /** Flat, inked light on a painted thing in three tones, and the sun along its edges. `dark` is the shadow that lies on it. */
  shaded = (paint: N, normal: N, dark: N = float(0)): N => {
    const key: N = dot(normal, uniform(SUN));
    const sunlit: N = smoothstep(0.08, 0.16, key)
      .mul(0.62)
      .add(smoothstep(0.5, 0.58, key).mul(0.38))
      .mul(dark.oneMinus());
    const sky: N = normal.y.mul(0.22).add(0.56);
    // whatever is flare red keeps its colour in the deepest shade
    const red: N = smoothstep(0.06, 0.24, paint.r.sub(paint.g.mul(3))).mul(
      smoothstep(0.6, 0.95, paint.b.div(paint.g.add(0.002))),
    );
    const own: N = mix(paint, color(FLARE).mul(luminance(paint).mul(2.6).add(0.12)), red.mul(0.8));
    const below: N = own.mul(this.shade).mul(sky).add(own.mul(red).mul(0.5));
    const above: N = own.mul(this.sunColor).mul(0.86);
    const view: N = normalize(cameraPosition.sub(positionWorld));
    const edge: N = float(1).sub(max(dot(normal, view), 0));
    const rim: N = smoothstep(0.55, 0.72, edge)
      .mul(smoothstep(-0.1, 0.35, key))
      .mul(dark.oneMinus());
    const real: N = mix(below, above, sunlit).add(this.sunColor.mul(rim).mul(0.34));
    const lines: N = mix(
      color('#0c0530'),
      color('#16e0ff'),
      smoothstep(0.62, 0.95, edge).mul(0.7).add(luminance(paint).mul(0.13)),
    );
    return mix(real, mix(lines, color('#ff2fa0'), red.mul(0.85)), this.sim);
  };

  /** Bare ground, which faces up: `lit` 0 in the shadow to 1 in the sun. */
  ground = (paint: N, lit: N): N => paint.mul(mix(this.shade.mul(0.8), this.sunColor.mul(0.72), lit));
}
