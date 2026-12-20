import {add, mix, mul, step, sub, vec4} from 'three/tsl';
import type {Node} from 'three/webgpu';
import {ColorOrder, defineFeature} from '../SpriteFeature.js';
import {valueNoise} from './valueNoise.js';

export interface DissolveApi {
  /**
   * How far the sprite or model is gone: 0, what a new one starts with, whole, 1 gone, the cut
   * growing through the noise in between.
   *
   * `dissolve` is a dynamic attribute: every `update()` uploads it.
   */
  dissolve: number;
}

/**
 * Dissolves the sprite or model through a noise: the alpha is 0 where the noise of the base position
 * lies under `dissolve`, and a band of `dissolveEdge` above the cut glows in `dissolveEdgeColor`, in the
 * band `ColorOrder.Dissolve`. The noise lies on the base position — quad space on a sprite, model
 * space on a model — so the cut sticks to the object. The alpha test of a sprite and the discard of a
 * model drop what is cut. Written for both forms of the sprite features.
 */
export const Dissolve = defineFeature<DissolveApi>({
  name: 'dissolve',
  attributes: {dissolve: {size: 1, usage: 'dynamic'}},
  uniforms: {dissolveScale: 4, dissolveEdge: 0.06, dissolveEdgeColor: [1, 0.6, 0.2]},
  initialize() {
    this.dissolve = 0;
  },
  color: {
    order: ColorOrder.Dissolve,
    transform: (color, {attribute, uniform}) => {
      const amount = attribute<'float'>('dissolve');
      const n = valueNoise(mul(attribute<'vec3'>('position'), uniform<'float'>('dissolveScale')) as Node<'vec3'>);
      const edge = uniform<'float'>('dissolveEdge');
      // 1 in the band above the cut, and only while something is dissolving
      const inEdge = mul(step(1e-6, amount), sub(1, step(add(amount, edge), n)));
      const rgb = mix(color.rgb, uniform<'vec3'>('dissolveEdgeColor'), inEdge);
      // step(amount, n) is 0 where the noise lies under the dissolve
      return vec4(rgb, mul(color.a, step(amount, n)));
    },
  },
});
