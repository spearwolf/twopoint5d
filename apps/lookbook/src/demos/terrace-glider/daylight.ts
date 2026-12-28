import {
  cameraPosition,
  clamp,
  color,
  distance,
  dot,
  exp,
  float,
  floor,
  fract,
  luminance,
  max,
  mix,
  normalize,
  pow,
  smoothstep,
  uniform,
  vec3,
} from 'three/tsl';
import {Color, Vector3} from 'three/webgpu';

/** TSL chains lose their type at every swizzle; the shaders of this demo name their nodes plainly */
export type N = any;

/** towards the sun: late in the morning, high enough to reach the river and low enough to draw every wall */
export const SUN = new Vector3(-0.62, 0.72, 0.38).normalize();

/** The colours of the air over a land. */
export interface Air {
  /** what the land fades into */
  haze: string;
  /** the haze towards the sun */
  glow: string;
  /** what a colour is multiplied by in the sun and in the shade */
  sunlight: [number, number, number];
  shade: [number, number, number];
  /** the distance the haze takes two thirds of a colour in, in metres */
  depth: number;
  /** the painted sky keeps its own colours where there is none, else it is laid over in this one */
  sky?: string;
}

/** The signature colour: the glider's cloth, its trails, the beacon and nothing else. */
export const MAGENTA = '#ff1f7d';

/** what the sky adds to a shade, so that no shade is brown */
const SKYLIGHT: N = vec3(0.004, 0.022, 0.045);

/**
 * The light of the day, one for everything: a hard edge between sun and shade, and haze that lies over the
 * land in sheets, as a silkscreen lays one ink over the other. Its colours are uniforms, so another land brings
 * another day without a shader being built anew.
 */
export class Daylight {
  readonly sun = uniform(SUN.clone());
  readonly time = uniform(0);
  readonly #haze = uniform(new Color());
  readonly #glow = uniform(new Color());
  readonly #sunlight = uniform(new Vector3());
  readonly #shade = uniform(new Vector3());
  readonly #depth = uniform(1);
  /** 0 the haze of the land, 1 air so clear that the far levels show */
  readonly clear = uniform(0);
  readonly #skyInk = uniform(new Color());
  readonly #skyInked = uniform(0);

  set(air: Air): void {
    this.#haze.value.set(air.haze);
    this.#glow.value.set(air.glow);
    this.#sunlight.value.set(...air.sunlight);
    this.#shade.value.set(...air.shade);
    this.#depth.value = air.depth;
    this.#skyInk.value.set(air.sky ?? '#ffffff');
    this.#skyInked.value = air.sky ? 1 : 0;
  }

  /** the colour of the air in a direction */
  airAt(view: N): N {
    const towards = pow(max(dot(view, this.sun), 0), 5);
    return mix(this.#haze, this.#glow, towards.mul(0.7));
  }

  /** the painted sky, printed in the ink of the day */
  sky(painted: N): N {
    const tone = luminance(painted);
    const printed = mix((this.#skyInk as N).mul(tone.mul(1.6).add(0.25)), vec3(1, 0.93, 0.74), smoothstep(0.45, 0.75, tone));
    return mix(painted.mul(1.08), printed, this.#skyInked);
  }

  /** a colour under the sun: `lit` 1 in it and 0 in the shade */
  light(albedo: N, lit: N): N {
    return albedo.mul(mix(this.#shade, this.#sunlight, lit)).add(SKYLIGHT.mul(float(1).sub(lit)));
  }

  /** the edge between sun and shade on a face that looks along `normal` */
  facing(normal: N): N {
    return smoothstep(0.1, 0.2, dot(normal, this.sun));
  }

  /** the air between the eye and a place */
  haze(paint: N, position: N): N {
    const way = position.sub(cameraPosition);
    const low = exp(position.y.sub(40).div(-420)).clamp(0.45, 1.25);
    const amount = float(1).sub(
      exp(
        distance(cameraPosition, position)
          .div(this.#depth.negate())
          .mul(low)
          .mul(float(1).sub(this.clear.mul(0.85))),
      ),
    );
    const sheets = amount.mul(6);
    const cut = floor(sheets)
      .add(smoothstep(0.3, 0.7, fract(sheets)))
      .div(6);
    return mix(paint, this.airAt(normalize(way)), clamp(mix(amount, cut, 0.6), 0, 1).mul(0.97));
  }

  /** `light()` and `haze()` of a face: what stands on the land draws itself with it */
  paint(albedo: N, normal: N, position: N, sunlit: N = float(1)): N {
    return this.haze(this.light(albedo, this.facing(normal).mul(sunlit)), position);
  }
}

export const ink: N = color('#141a16');
