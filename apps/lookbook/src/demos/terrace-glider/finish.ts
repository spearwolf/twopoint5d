import type {StagePostProcess} from '@spearwolf/twopoint5d';
import {bloom} from 'three/addons/tsl/display/BloomNode.js';
import {
  abs,
  atan,
  exp,
  float,
  floor,
  fract,
  length,
  luminance,
  max,
  mix,
  perspectiveDepthToViewZ,
  screenSize,
  screenUV,
  sin,
  smoothstep,
  step,
  uniform,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import type {N} from './daylight';

const NEAR = 0.5;
const FAR = 12000;
export const LENS = {near: NEAR, far: FAR} as const;

/** The last layer of ink: a line where something stands before the land, white streaks at speed, a flash at an impact. */
export class Finish implements StagePostProcess {
  /** how fast it goes, 0 to 1: the streaks at the rim of the picture */
  readonly rush = uniform(0);
  /** the picture of an impact: 1 is ink on white and nothing else */
  readonly impact = uniform(0);
  readonly time = uniform(0);

  build({pass, onDispose}: Parameters<StagePostProcess['build']>[0]): ReturnType<StagePostProcess['build']> {
    const picture: N = pass.getTextureNode();
    const depth: N = pass.getTextureNode('depth');
    const glow = bloom(picture, 0.35, 0.4, 1.05);
    onDispose(() => glow.dispose());

    const uv: N = screenUV;
    const pixel: N = vec2(1).div(screenSize);
    const away = (x: number, y: number): N =>
      perspectiveDepthToViewZ(depth.sample(uv.add(pixel.mul(vec2(x, y)))).r, float(NEAR), float(FAR)).negate();
    const here = away(0, 0);
    // a plane has no second difference, however it is tilted: only an edge has
    const across = abs(away(1, 0).add(away(-1, 0)).sub(here.mul(2)));
    const down = abs(away(0, 1).add(away(0, -1)).sub(here.mul(2)));
    const edge = smoothstep(0.03, 0.12, max(across, down).div(here))
      .mul(exp(here.div(-900)))
      .mul(step(here, FAR * 0.9));

    const lit: N = picture.rgb.add((glow as N).rgb);
    const inked = mix(lit, vec3(0.035, 0.05, 0.045), edge.mul(0.85));

    // streaks from the middle of the picture outwards, drawn anew sixteen times a second
    const from: N = uv.sub(0.5).mul(vec2(screenSize.x.div(screenSize.y), 1));
    const turn: N = atan(from.y, from.x).mul(240 / (2 * Math.PI));
    const drawing = floor(this.time.mul(16));
    const dice = fract(sin(floor(turn).mul(91.7).add(drawing.mul(37.3))).mul(43758.5));
    const reach = fract(dice.mul(17.31)).mul(0.35).add(0.42);
    const streak = smoothstep(0.3, 0.22, abs(fract(turn).sub(0.5)))
      .mul(step(0.93, dice))
      .mul(smoothstep(reach, reach.add(0.3), length(from)));
    const rushed = mix(inked, vec3(1, 0.98, 0.92), streak.mul(this.rush).mul(0.85));

    const corner: N = uv.sub(0.5);
    const fall = smoothstep(0.3, 0.9, corner.dot(corner).mul(2)).mul(0.3);
    const rich = mix(vec3(luminance(rushed)), rushed, 1.12);
    const drawn = rich.max(0).mul(float(1).sub(fall));
    const plate = mix(vec3(0.05, 0.02, 0.03), vec3(1, 0.97, 0.9), step(0.22, luminance(drawn)));
    return vec4(mix(drawn, plate, step(0.5, this.impact)), 1) as never;
  }
}
