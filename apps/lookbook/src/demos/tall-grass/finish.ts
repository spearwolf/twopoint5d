import {createEmissiveBloom, type StagePostProcess} from '@spearwolf/twopoint5d';
import {dot, float, luminance, mix, screenUV, smoothstep, uniform, vec2, vec3, vec4} from 'three/tsl';
import type {N} from './light';

/** how near the danger is, 0 to 1: the page writes it */
export const dread = uniform(0);
/** 1 while the scavenger is under the grass: the picture is black */
export const gone = uniform(0);

const glow = createEmissiveBloom({strength: 0.7, radius: 0.6});

/** The last layer: the glow of what emits, corners that close in as something comes near, and the dark after it has. */
export const finish: StagePostProcess = {
  build(input) {
    const lit: N = (glow.build(input) as N).rgb;
    const out: N = (screenUV as N).sub(vec2(0.5, 0.52));
    const far: N = dot(out, out);
    const rich: N = mix(vec3(luminance(lit)), lit, mix(float(1.1), float(0.72), dread.mul(smoothstep(0.05, 0.4, far))));
    const edge: N = smoothstep(mix(float(0.16), float(0.07), dread), float(0.62), far).mul(mix(float(0.5), float(0.95), dread));
    return vec4(rich.max(0).mul(edge.oneMinus()).mul(gone.oneMinus()), 1) as never;
  },
};
