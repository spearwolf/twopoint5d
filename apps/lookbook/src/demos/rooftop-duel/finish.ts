import type {StagePostProcess} from '@spearwolf/twopoint5d';
import {
  convertToTexture,
  dot,
  float,
  hash,
  mix,
  screenCoordinate,
  screenSize,
  screenUV,
  smoothstep,
  uniform,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import type {N} from './print';

/** how far the red and the blue plate have slipped on the press, in pixels of a picture 1000 high */
export const slip = uniform(1.1);

/** The press the picture runs through last: the plates a hair off, the tooth of the paper, darker corners. */
export const finish: StagePostProcess = {
  build({pass}) {
    const picture: N = convertToTexture(pass);
    const pixel: N = vec2(1, 0.45)
      .mul(slip)
      .mul((screenSize as N).y.div(1000))
      .div(screenSize);
    const at: N = screenUV;
    const middle: N = picture.sample(at);
    const inks: N = vec3(picture.sample(at.add(pixel)).r, middle.g, picture.sample(at.sub(pixel)).b);
    const spot: N = (screenCoordinate as N).xy.div(2).floor();
    const tooth: N = hash(spot.x.add(spot.y.mul(2711)))
      .sub(0.5)
      .mul(0.045);
    const corner: N = at.sub(0.5);
    const fall: N = smoothstep(0.24, 0.62, dot(corner, corner).mul(1.25));
    const rich: N = mix(inks, inks.mul(inks).mul(1.4), 0.18);
    return vec4(rich.mul(tooth.add(1)).mul(float(1).sub(fall.mul(0.55))), 1) as never;
  },
};
