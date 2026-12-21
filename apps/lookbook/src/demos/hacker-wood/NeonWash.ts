import {ColorOrder, defineFeature} from '@spearwolf/twopoint5d';
import {add, div, length, mul, sub, varying, vec4} from 'three/tsl';
import type {Node} from 'three/webgpu';

/**
 * The magenta of the laptop on the trees around it: the lit colour times `1 + neonColor · k`,
 * `k = 1 / (1 + (d / neonAt.w)²)`, `d` the ground distance from the object's foot to `neonAt.xz`. Worked
 * out per object in the vertex stage and carried as one float, so a model and its impostor take the same
 * wash and the hand-over keeps it — a lamp direction per fragment would differ between the two forms.
 *
 * Uniforms: `neonAt` (`[x, y, z, radius]`, the screen's world position and the distance at which the wash
 * is half) and `neonColor` (linear). A colour stage at `ColorOrder.Light + 10`, after the light, before
 * `Glitch`. List it in an impostor field's `features`, so it runs on both forms.
 */
export const NeonWash = defineFeature({
  name: 'neonWash',
  requires: ['instancePosition'],
  uniforms: {neonAt: [0, 0, 0, 9], neonColor: [0.9, 0.05, 0.6]},
  color: {
    order: ColorOrder.Light + 10,
    transform: (color, {attribute, uniform}) => {
      const at = uniform<'vec4'>('neonAt');
      const d = div(length(sub(attribute<'vec3'>('instancePosition').xz, at.xz)), at.w);
      const k = varying(div(1, add(1, mul(d, d))));
      return vec4(mul(color.rgb, add(1, mul(uniform<'vec3'>('neonColor'), k))), color.a) as unknown as Node<'vec4'>;
    },
  },
});
