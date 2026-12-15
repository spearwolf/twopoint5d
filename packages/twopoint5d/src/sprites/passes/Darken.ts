import {mul} from 'three/tsl';
import {ColorOrder, defineFeature, EmissionOrder} from '../SpriteFeature.js';

/**
 * Multiplies the color by `reflectionColor`, alpha included: a darker, fainter reflection. It runs
 * in the band `ColorOrder.Pass`, after every color stage of the kind, so a flash is darkened too.
 *
 * A reflection glows as dimmed as it is drawn: its emission stage, in the band `EmissionOrder.Pass`,
 * multiplies the emission by `reflectionColor.rgb`, and the alpha, which the color stage has already
 * multiplied by `reflectionColor.a`, reaches the coverage of the emission.
 */
export const Darken = defineFeature({
  name: 'darken',
  uniforms: {reflectionColor: [0.5, 0.5, 0.5, 0.5]},
  color: {order: ColorOrder.Pass, transform: (c, {uniform}) => mul(c, uniform<'vec4'>('reflectionColor'))},
  emission: {order: EmissionOrder.Pass, transform: (e, {uniform}) => mul(e, uniform<'vec4'>('reflectionColor').rgb)},
});
