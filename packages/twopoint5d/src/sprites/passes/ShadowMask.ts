import {mul, vec3, vec4} from 'three/tsl';
import {ColorOrder, defineFeature, EmissionOrder} from '../SpriteFeature.js';

/**
 * Keeps the coverage of the color — its alpha — and takes the color of the shadow. It runs in the
 * band `ColorOrder.Pass`, after every color stage of the kind: a fading sprite throws a fading
 * shadow, a flashing one a plain shadow.
 *
 * A shadow does not glow: its emission stage, in the band `EmissionOrder.Pass`, answers no light at
 * all. The coverage still writes, so a shadow over a glow on the ground darkens it as it darkens the
 * color.
 */
export const ShadowMask = defineFeature({
  name: 'shadowMask',
  uniforms: {shadowColor: [0, 0, 0, 0.5]},
  emission: {order: EmissionOrder.Pass, transform: () => vec3(0, 0, 0)},
  color: {
    order: ColorOrder.Pass,
    transform: (c, {uniform}) => {
      const shadow = uniform<'vec4'>('shadowColor');
      return vec4(shadow.rgb, mul(c.a, shadow.a));
    },
  },
});
