import {
  cameraPosition,
  clamp,
  color,
  distance,
  dot,
  exp,
  float,
  max,
  mix,
  mul,
  normalize,
  pow,
  smoothstep,
  texture,
  uniform,
  vec2,
  vec3,
} from 'three/tsl';
import type {Terrain} from '@spearwolf/twopoint5d';
import {Color, Vector2, Vector3} from 'three/webgpu';
import {tilingNoise, tilingRipples} from './brushes';

/** TSL chains lose their type at every swizzle; the shaders of this demo name their nodes plainly */
export type N = any;

/** towards the sun: a clear late afternoon, high enough that the prairie glows and low enough for long shadows */
export const SUN = new Vector3(-0.56, 0.56, -0.62).normalize();

/** the way the wind blows, over the ground as `(x, z)` */
export const WIND = new Vector2(0.86, 0.51).normalize();

/** the colours of the day, picked by eye against each other */
export const PALETTE = {
  zenith: '#2f7fd0',
  sky: '#6db9e8',
  horizon: '#cdeaf0',
  haze: '#a9d3dc',
  sunGlow: '#fff0c4',
  coolGrass: '#3d8a63',
  lushGrass: '#5a9642',
  warmGrass: '#93a83f',
  seed: '#fbf3cf',
  path: '#d8b47c',
  pathDark: '#a9804f',
  soil: '#7a5638',
} as const;

/**
 * What everything in the scene is lit by and blown by: the sun, the haze, the shadows of the clouds and
 * trees, and the gusts that run over the prairie. One instance per page; every material reads its nodes.
 */
export class Atmosphere {
  readonly time = uniform(0);
  /** how hard it blows, 0 a breeze to 1 a storm */
  readonly wind = uniform(0.5);
  readonly sun = uniform(SUN.clone());
  readonly windDirection = uniform(WIND.clone());
  /** the ground: its height, its normal and what grows on it, at every place */
  readonly land: Terrain;
  readonly #noise = tilingNoise();
  readonly #ripples = tilingRipples();
  /** the shadow of the trees at a point of the world, 0 to 1; the forest sets it before a material is built */
  treeShadeAt: (position: N) => N = () => float(0);
  /** the shadow of the rider at a point of the world, 0 to 1; set before a material is built */
  riderShadeAt: (position: N) => N = () => float(0);

  constructor(land: Terrain) {
    this.land = land;
  }

  noiseAt(uv: N): N {
    return texture(this.#noise, uv);
  }

  /** the ripples of water: slope along x and z, 0.5 none; a net of threads; height. A tile holds nine meshes of the net */
  ripplesAt(uv: N): N {
    return texture(this.#ripples, uv);
  }

  /**
   * The gust at a place, 0 calm to 1 its crest: fronts some 40 m apart that run with the wind, wide across
   * it, broken by a finer noise that runs a little faster. Grass bends by it and shines by it.
   */
  gustAt = (xz: N): N => {
    const along = dot(xz, this.windDirection);
    const across = dot(xz, vec2(this.windDirection.y.negate(), this.windDirection.x));
    const run = this.time.mul(this.wind.mul(9).add(4));
    const fronts = this.noiseAt(vec2(along.sub(run).div(190), across.div(420))).level(0).r;
    const ripples = this.noiseAt(vec2(along.sub(run.mul(1.35)).div(62), across.div(120))).level(0).g;
    const field = fronts.mul(0.68).add(ripples.mul(0.32));
    return smoothstep(float(0.62).sub(this.wind.mul(0.22)), float(0.88).sub(this.wind.mul(0.12)), field);
  };

  /** The shadow of the clouds that drift over the land, 0 in the sun to 1. */
  cloudShadeAt = (xz: N): N => {
    const drift = xz.sub(this.windDirection.mul(this.time.mul(5.5)));
    const cover = this.noiseAt(drift.div(1150)).level(0).g;
    return smoothstep(0.56, 0.66, cover);
  };

  /** How much sun reaches a point of the world, 1 all of it. */
  sunAt(position: N): N {
    return float(1).sub(max(this.cloudShadeAt(position.xz).mul(0.8), this.treeShadeAt(position)));
  }

  /** The colour of the meadow before any light, out of the layer `soil`. */
  meadowColor(soil: N): N {
    const cool = mix(color(PALETTE.coolGrass), color(PALETTE.lushGrass), smoothstep(0, 0.5, soil.r));
    return mix(cool, color(PALETTE.warmGrass), smoothstep(0.45, 1, soil.r));
  }

  /**
   * The light of the day on a colour: `lit` 1 in the sun and 0 in shade. The shade is no darker grey but a
   * cool blue-green, which is what keeps the picture bright.
   */
  light(albedo: N, lit: N): N {
    return mix(mul(albedo, vec3(0.38, 0.56, 0.72)), mul(albedo, vec3(1.16, 1.08, 0.86)), lit);
  }

  /** The haze over a colour: with the distance, thicker in the hollows, glowing towards the sun. */
  haze = (shade: N, position: N): N => {
    const away = distance(cameraPosition, position);
    const low = exp(position.y.sub(2).div(-26)).clamp(0.4, 1.5);
    const amount = clamp(float(1).sub(exp(away.div(-1050).mul(low))), 0, 0.94);
    const towards = pow(max(dot(normalize(position.sub(cameraPosition)), this.sun), 0), 6);
    return mix(shade, mix(color(PALETTE.haze), color(PALETTE.sunGlow), towards.mul(0.55)), amount);
  };

  dispose(): void {
    this.#noise.dispose();
    this.#ripples.dispose();
  }
}

/** a colour of the palette in linear space, for what is worked out off the GPU */
export const linear = (hex: string): Color => new Color(hex);
