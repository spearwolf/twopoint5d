import {
  abs,
  atan,
  cameraPosition,
  clamp,
  color,
  dot,
  exp,
  float,
  fwidth,
  length,
  max,
  mix,
  normalize,
  positionWorld,
  smoothstep,
  texture,
  uniform,
  vec2,
  vec3,
} from 'three/tsl';
import {type Texture, Vector3} from 'three/webgpu';

/** TSL chains lose their type at every swizzle; the shaders of this demo name their nodes plainly */
export type N = any;

/** Bone, ash, black, and the one colour that is left. */
export const PALETTE = {
  bone: '#f4ebdd',
  boneLate: '#ecd9c4',
  ash: '#a99c8c',
  ashLate: '#8f8276',
  dark: '#5a5049',
  ink: '#191615',
  accent: '#ee4a17',
} as const;

/**
 * The hand that draws the plain. Every material asks it for the same few things: how much light a surface takes, where
 * a shadow has a ragged edge, and how the distance pales to paper.
 */
export class Ink {
  /** towards the sun */
  readonly sun = uniform(new Vector3(0, 1, 0));
  /** 0 by day to 1 at the last glow */
  readonly dusk = uniform(0);
  /** 1 reads the shadows with the height of the ground, 0 as a flat map would */
  readonly grounded = uniform(1);
  readonly bone: N;
  readonly ash: N;
  readonly #brush: Texture;

  constructor(brush: Texture) {
    this.#brush = brush;
    this.bone = mix(color(PALETTE.bone), color(PALETTE.boneLate), this.dusk);
    this.ash = mix(color(PALETTE.ash), color(PALETTE.ashLate), this.dusk);
  }

  /** The streaks of a nearly dry brush, 0 to 1. */
  streaks = (uv: N, level?: number): N =>
    (level === undefined ? texture(this.#brush, uv) : texture(this.#brush, uv).level(float(level))).r;

  /** The streaks as they lie on the ground, coarse ones broken up by fine ones. */
  streaksOnGround = (xz: N): N =>
    this.streaks(xz.mul(1 / 11))
      .mul(0.55)
      .add(this.streaks(vec2(xz.x.add(xz.y.mul(0.35)), xz.y).mul(1 / 2.3)).mul(0.45));

  /**
   * The shadow on the ground at `at` as a brush would lay it: `shadeAt` is asked at five places a texel or a pixel
   * apart, whichever is wider, and their mean cut at a half. One reading alone, cut hard, shows the texels of the map
   * as steps along every edge. The streaks push the edge to and fro, so that it frays where the brush ran dry.
   */
  inked = (at: N, shadeAt: (point: N) => N, texel: number, streaks: N): N => {
    const from = length(at.sub(cameraPosition));
    const wide = max(from.mul(0.0011), texel * 1.1);
    const pushed = at.xz.add(streaks.sub(0.5).mul(from.mul(0.0016).add(0.014)));
    const tap = (x: number, z: number): N => shadeAt(vec3(pushed.x.add(wide.mul(x)), at.y, pushed.y.add(wide.mul(z))));
    const shade: N = tap(0, 0).add(tap(1, 0.4)).add(tap(-0.4, 1)).add(tap(-1, -0.4)).add(tap(0.4, -1)).mul(0.2).toVar();
    const soft = clamp(fwidth(shade).mul(0.75), 0.04, 0.4);
    return smoothstep(float(0.48).sub(soft), float(0.48).add(soft), shade);
  };

  /** The paper above the horizon in the direction `way`, warm where the sun goes down. */
  sky = (way: N): N => {
    const beside = max(dot(normalize(way.xz), normalize(this.sun.xz)), 0);
    const glow = beside
      .pow(5)
      .mul(this.dusk)
      .mul(smoothstep(0.42, -0.05, way.y));
    const high = mix(this.bone, this.ash, smoothstep(0.1, 0.9, way.y).mul(mix(0.22, 0.6, this.dusk)));
    return mix(high, color('#f3a883'), glow.mul(0.72));
  };

  /** Pales `paint` with the distance and thicker in the hollows, so that hill stands before hill as cut from paper. */
  haze = (paint: N, at: N = positionWorld): N => {
    const from = at.sub(cameraPosition);
    const far = length(from);
    const low = mix(1.35, 0.7, smoothstep(4, 21, at.y));
    const veil = float(1).sub(exp(far.div(330).pow(1.45).mul(low).negate()));
    return mix(paint, this.sky(vec3(from.x, 0, from.z).div(far)), clamp(veil, 0, 1));
  };

  /** What stands: a drawing in greys takes a hard light, and its shaded side sinks into ink. The accent keeps its hue. */
  drawn = (paint: N, normal: N, {streaks = float(0.5), cover = float(0)}: {streaks?: N; cover?: N} = {}): N => {
    const grey = paint.g;
    const hue = smoothstep(0.12, 0.3, paint.r.sub(paint.b));
    const facing = dot(normal, this.sun);
    const lit = smoothstep(-0.02, 0.1, facing.add(streaks.sub(0.5).mul(0.3))).mul(float(1).sub(cover));
    const ink = color(PALETTE.ink);
    const light = mix(ink, this.bone, smoothstep(0.0, 0.62, grey));
    const shade = mix(ink, color(PALETTE.dark), smoothstep(0.12, 0.8, grey));
    const red = color(PALETTE.accent)
      .mul(mix(0.45, 1, lit))
      .mul(smoothstep(-0.12, 0.4, paint.r));
    // the sky behind lights the outermost edge, on the side of the sun
    const view = normalize(cameraPosition.sub(positionWorld));
    const rim = smoothstep(0.3, 0.12, abs(dot(normal, view))).mul(smoothstep(0.0, 0.35, facing.add(0.15)));
    const toned = mix(mix(shade, light, lit), this.bone, rim.mul(0.7).mul(float(1).sub(cover.mul(0.8))));
    return mix(toned, red, hue);
  };

  /** The angle of a direction around the horizon, 0 to 1. */
  around = (way: N): N => atan(way.z, way.x).div(Math.PI * 2);
}
