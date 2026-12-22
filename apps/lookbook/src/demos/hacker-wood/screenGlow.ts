import {ColorOrder, defineFeature} from '@spearwolf/twopoint5d';
import {add, fract, max, min, mix, mul, positionLocal, sin, smoothstep, step, sub, vec3, vec4} from 'three/tsl';
import type {Node} from 'three/webgpu';

/** How much of `color` is the hot pink of a painted screen, 0 to 1: red and blue well over green. */
function pinkness(color: Node<'vec3'>): Node<'float'> {
  return smoothstep(0.16, 0.4, sub(min(color.r, mul(color.b, 1.4)), mul(color.g, 0.9))) as unknown as Node<'float'>;
}

/**
 * Wraps the light of a painted sprite so that the hot pink screens in the paint shine by themselves: `lit` answers the
 * colour of the paint under the light, a screen keeps its own, with rows of code scrolling over it, and gives it to
 * the bloom of the stage. The uniforms: `time` (shared, seconds) and `screenGlow`, a factor on the emission.
 */
export function screenGlow(
  name: string,
  lit: (paint: Node<'vec3'>, foot: Node<'vec3'>) => Node<'vec3'>,
  {rows, bloom}: {rows: number; bloom: number},
) {
  return defineFeature({
    name,
    requires: ['instancePosition'],
    uniforms: {time: {value: 0, shared: true}, screenGlow: bloom},
    color: {
      order: ColorOrder.Light,
      transform: (color, {attribute, uniform}) => {
        const paint = color.rgb as unknown as Node<'vec3'>;
        const pink = pinkness(paint);
        const foot = attribute<'vec3'>('instancePosition');
        const time = uniform<'float'>('time');
        // rows of code, each as bright as its number says, running up the glass
        const row = add(mul(positionLocal.y, rows), mul(time, -1.6));
        const text = mul(step(0.35, fract(row)), step(0.1, sin(mul(sub(row, fract(row)), 12.9898))));
        const flicker = add(0.93, mul(0.07, sin(add(mul(time, 23), mul(foot.x, 7)))));
        const glass = mul(mix(mul(paint, vec3(0.62, 0.35, 0.6)), max(paint, vec3(1, 0.42, 0.8)), text), flicker);
        return vec4(mix(lit(paint, foot), glass, pink), color.a) as unknown as Node<'vec4'>;
      },
    },
    emissionSource: (_frame, {color, uniform}) => {
      const paint = color.rgb as unknown as Node<'vec3'>;
      return mul(paint, mul(pinkness(paint), uniform<'float'>('screenGlow'))) as unknown as Node<'vec3'>;
    },
  });
}
