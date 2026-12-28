import type {StagePostProcess} from '@spearwolf/twopoint5d';
import {dot, mix, screenUV, smoothstep, vec3, vec4} from 'three/tsl';
import type {N} from './ink';

/** The page the picture is printed on: a touch more black, and corners that have been handled. */
export const finish: StagePostProcess = {
  build({pass}) {
    const picture: N = pass.getTextureNode();
    const corner: N = (screenUV as N).sub(0.5);
    const worn: N = smoothstep(0.22, 0.75, dot(corner, corner).mul(1.6));
    return vec4(mix(picture.rgb, picture.rgb.mul(vec3(0.72, 0.66, 0.6)), worn.mul(0.8)) as N, 1) as never;
  },
};
