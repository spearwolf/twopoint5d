import type {StagePostProcess} from '@spearwolf/twopoint5d';
import {bloom} from 'three/addons/tsl/display/BloomNode.js';
import {dot, float, luminance, mix, screenUV, smoothstep, vec3, vec4} from 'three/tsl';
import type {N} from './atmosphere';

/**
 * The last layer of paint: what is brighter than white glows a little — glints on gold and water, the runes, the sun —,
 * the colours gain a touch, and the corners fall back so that the eye stays with the rider.
 */
export const finish: StagePostProcess = {
  build({pass, onDispose}) {
    const picture: N = pass.getTextureNode();
    const glow = bloom(picture, 0.3, 0.5, 1.02);
    onDispose(() => glow.dispose());
    const lit: N = picture.rgb.add((glow as N).rgb);
    const grey = luminance(lit);
    const rich: N = mix(vec3(grey), lit, 1.1);
    const corner: N = (screenUV as N).sub(0.5);
    const fall = smoothstep(0.32, 0.95, dot(corner, corner).mul(2));
    return vec4(rich.max(0).mul(float(1).sub(fall.mul(0.26))), 1) as never;
  },
};
