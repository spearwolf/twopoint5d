import {createEmissiveBloom, type StagePostProcess} from '@spearwolf/twopoint5d';
import {atan, dot, float, luminance, mix, screenUV, smoothstep, uniform, vec2, vec3, vec4} from 'three/tsl';
import type {N} from './light';

/** how fast it looks, 0 to 1: the page writes it */
export const rush = uniform(0);
/** counts the drawings a second the speed lines change with */
export const beat = uniform(0);

const glow = createEmissiveBloom({strength: 0.75, radius: 0.55});

/**
 * The last layer: the glow of what emits, the picture drawn out towards its edges at speed, ink lines that shoot out of the
 * middle as in a panel of a comic, and corners that fall back.
 */
export const finish: StagePostProcess = {
  build(input) {
    const lit: N = glow.build(input);
    const picture: N = input.pass.getTextureNode();
    const out: N = (screenUV as N).sub(vec2(0.5, 0.46));
    const far: N = out.length();
    // seven steps back towards the middle: only the rim is drawn out
    const pull: N = rush.mul(smoothstep(0.24, 0.8, far)).mul(0.02);
    const smear: N = [1, 2, 3, 4, 5, 6, 7]
      .map((k) => picture.sample((screenUV as N).sub(out.mul(pull).mul(k))).rgb as N)
      .reduce((sum, tap) => sum.add(tap))
      .div(7);
    const drawn: N = mix(lit.rgb, smear.add(lit.rgb.sub(picture.rgb)), smoothstep(0, 0.02, pull));

    const spoke: N = atan(out.y, out.x).mul(38).add(beat.mul(17.3));
    const pick = (at: N): N => at.mul(127.1).sin().mul(43758.5453).fract();
    const cell: N = spoke.floor();
    const line: N = smoothstep(0.86, 0.95, pick(cell.add(beat)))
      .mul(smoothstep(0.5, 0.12, spoke.fract().sub(0.5).abs()))
      .mul(smoothstep(pick(cell.add(7)).mul(0.2).add(0.42), 0.85, far));
    const streaked: N = drawn.add(
      vec3(1, 0.9, 0.93)
        .mul(line)
        .mul(smoothstep(0.45, 1, rush))
        .mul(0.4),
    );

    const rich: N = mix(vec3(luminance(streaked)), streaked, 1.08);
    return vec4(rich.max(0).mul(float(1).sub(smoothstep(0.18, 0.62, dot(out, out)).mul(0.5))), 1) as never;
  },
};
