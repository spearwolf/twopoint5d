import type {Water} from '@spearwolf/twopoint5d';
import {
  cameraPosition,
  color,
  dot,
  exp,
  float,
  fog,
  length,
  max,
  mix,
  normalize,
  positionWorld,
  pow,
  smoothstep,
  uniform,
  vec3,
} from 'three/tsl';
import {Color, Vector3} from 'three/webgpu';
import {SUN} from './ages';
import type {SunMap} from './SunMap';
import {type N, TimeSweep} from './TimeSweep';

const {byAge} = TimeSweep;

const linear = (css: string, strength = 1): number[] => new Color(css).multiplyScalar(strength).toArray();

/** The light from above, from below — off the water — and of the sun, in each age. */
const ABOVE = [linear('#4a52d8', 0.5), linear('#c2c39a', 0.62), linear('#649fe6', 0.76)] as const;
const BELOW = [linear('#2a1f6e', 0.32), linear('#8fd018', 0.36), linear('#2fb7b0', 0.5)] as const;
const KEY = [linear('#000000'), linear('#f0e8b0', 2.3), linear('#ffdd9a', 3.4)] as const;
/** The haze: along the water, and higher up; and how thick it is. */
export const LOW = [linear('#2b2990', 0.42), linear('#7b8046', 0.55), linear('#ffe6bd', 0.92)] as const;
const HIGH = [linear('#14153f', 0.6), linear('#4d5228', 0.6), linear('#86c8d8', 0.95)] as const;
const THICK = [
  [0.0082, 0, 0],
  [0.0125, 0, 0],
  [0.0029, 0, 0],
] as const;
/** The light around the sun in the haze. */
const HALO = [[0.02, 0.01, 0.08], linear('#d8dc5a', 0.42), linear('#ffd27a', 0.75)] as const;

const TOWARDS_SUN: N = vec3(SUN.x, SUN.y, SUN.z);
/** how far the searchlight reaches from the middle of its spot, in metres */
export const SPOT = 3.4;

/** What is known of a surface that is to be lit. */
export interface Surface {
  readonly albedo: N;
  readonly normal: N;
  /** The neon that falls on it. */
  readonly neon?: N;
  /** How open it lies to the sky, 1 to 0. */
  readonly open?: N;
  /** The weights of the ages at it. */
  readonly ages: N;
  /** Whether it takes the net of light of the water. */
  readonly wet?: boolean;
  /** Whether it has an edge of light against the haze; a painted leaf has none, since its normal is not its own. */
  readonly rim?: boolean;
}

/**
 * The one light of the district, for walls, wrecks, plants and the boat alike. It differs from age to age, and it goes by
 * the weights of the ages at each point: as the front of time runs up the street, the day breaks behind it.
 */
export class CityLight {
  /** The searchlight of the patrol: where it comes from, where it meets the water, and how bright it is. */
  readonly lamp = uniform(new Vector3(0, 30, -60));
  readonly spot = uniform(new Vector3(0, 0, -40));
  readonly lampStrength = uniform(0);

  readonly #sweep: TimeSweep;
  readonly #sun: SunMap;
  #water: Water | undefined;

  constructor(sweep: TimeSweep, sun: SunMap) {
    this.#sweep = sweep;
    this.#sun = sun;
  }

  /** The water whose net of light falls on what is lit; it asks for {@link onWater} itself, so it comes after the light. */
  shineThrough(water: Water): void {
    this.#water = water;
  }

  /** How much of the searchlight reaches a point, 0 to 1: the cone from the lamp through the spot. */
  coneAt(position: N): N {
    const axis: N = normalize((this.spot as N).sub(this.lamp));
    const from: N = position.sub(this.lamp);
    const along: N = dot(from, axis).max(0.01);
    const wide = length((this.spot as N).sub(this.lamp));
    const off = length(from.sub(axis.mul(along))).div(along.div(wide).mul(SPOT));
    return smoothstep(1, 0.8, off).mul(this.lampStrength);
  }

  shade({albedo, normal, neon, open = float(1), ages, wet = true, rim = true}: Surface): N {
    const at: N = positionWorld;
    const view: N = normalize(cameraPosition.sub(at));
    // an inker's steps: lit, half lit, and the shade
    const facing: N = dot(normal, TOWARDS_SUN);
    const steps = smoothstep(0.02, 0.1, facing)
      .mul(0.55)
      .add(smoothstep(0.4, 0.5, facing).mul(0.45));
    const sunlit: N = this.#sun.litAt(at.add(normal.mul(0.12))).toVar();
    // what the water throws up reaches the lower floors alone
    const near = smoothstep(17, 0, at.y.sub(this.level)).mul(0.85).add(0.15);
    let light: N = mix(byAge(ages, ...BELOW).mul(near), byAge(ages, ...ABOVE), normal.y.mul(0.5).add(0.5)).mul(open);
    light = light.add(byAge(ages, ...KEY).mul(steps.mul(sunlit)));
    if (neon !== undefined) light = light.add(neon.mul(ages.x));
    const toLamp = normalize((this.lamp as N).sub(at));
    light = light.add(
      vec3(1.5, 1.7, 2.1).mul(
        this.coneAt(at)
          .mul(max(dot(normal, toLamp), 0.15))
          .mul(ages.x),
      ),
    );
    if (wet && this.#water !== undefined) {
      // under water the net of light the library answers, on the wall above it the same net thrown back by the surface
      const over: N = at.y.sub(this.level);
      const net: N = this.#water.causticsNode(at);
      const thrown = this.#water
        .causticsNode(vec3(at.x.add(at.y.mul(0.8)), (this.level as N).sub(over.mul(0.35)).sub(0.5), at.z.add(at.y.mul(0.8))))
        .mul(smoothstep(5, 0, over))
        .mul(smoothstep(-0.02, 0.05, over))
        // it comes from below and at a slant: walls have it, a beach has none
        .mul(float(1).sub(normal.y.abs())) as N;
      light = light.add(vec3(1, 0.86, 0.55).mul(net.add(thrown.mul(0.9)).mul(ages.z).mul(2.3)));
    }
    if (!rim) return albedo.mul(light);
    // the edge of what stands against the bright haze
    const glancing = pow(float(1).sub(dot(normal, view).abs().clamp()), 4).mul(
      mix(smoothstep(0.2, -0.9, dot(view, TOWARDS_SUN)), 1, ages.x),
    );
    const edge = byAge(ages, [0.35, 0.22, 0.9], [0.3, 0.32, 0.08], [0.75, 0.55, 0.25]).mul(glancing).mul(0.5);
    return albedo.mul(light).add(edge.mul(open));
  }

  /** The level of the water, for what changes at its line. */
  readonly level = uniform(0);

  /** The dark line a flood leaves on a wall, and the wet above the water: a factor on the paint. */
  tide(ages: N): N {
    const over: N = positionWorld.y.sub(this.level);
    const wetness = smoothstep(0.55, 0.1, over);
    const stain = byAge(ages, [0.4, 0.4, 0.55], [0.32, 0.36, 0.16], [0.5, 0.62, 0.42]);
    // in the later ages the flood of the first one is still written on the walls
    const old = smoothstep(1.75, 1.5, positionWorld.y).mul(ages.y.add(ages.z.mul(0.5)));
    return mix(vec3(1), stain, max(wetness, old.mul(0.75)));
  }

  /** For `sunAt` of the water: the sun between the towers by day, the spot of the searchlight at night. */
  onWater(xz: N, level: N = this.level): N {
    const at = vec3(xz.x, level, xz.y);
    const ages: N = this.#sweep.weights(at);
    return mix(this.#sun.litAt(at), this.coneAt(at), ages.x);
  }

  /** The haze of the whole scene, for `scene.fogNode`. The water takes it as every other thing does. */
  haze(): N {
    const at: N = positionWorld;
    const ages = this.#sweep.weights(at).toVar();
    const way: N = at.sub(cameraPosition);
    const away: N = length(way);
    const towards: N = way.div(away);
    const tone = mix(byAge(ages, ...LOW), byAge(ages, ...HIGH), smoothstep(0, 46, at.y));
    const near = max(dot(towards, TOWARDS_SUN), 0);
    const halo = byAge(ages, ...HALO).mul(pow(near, 6).mul(0.6).add(pow(near, 40).mul(0.5)));
    const thick = byAge(ages, ...THICK).x;
    // it lies on the water and thins out towards the roofs
    const factor = float(1).sub(
      exp(
        away
          .sub(14)
          .max(0)
          .mul(thick)
          .negate()
          .mul(mix(1.15, 0.6, smoothstep(0, 40, at.y))),
      ),
    );
    return fog(tone.add(halo), factor.min(0.97));
  }

  /** The seam of light where time is changing. */
  seam(): N {
    return color('#8fe4ff').mul(this.#sweep.edge(positionWorld)).mul(1.4);
  }
}
