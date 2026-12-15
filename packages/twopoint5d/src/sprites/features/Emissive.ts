import {mul} from 'three/tsl';
import {frameUv} from '../frameUv.js';
import {defineFeature, EmissionOrder} from '../SpriteFeature.js';

export interface EmissiveApi {
  /** The red of the emission color. Part of `emission`. */
  emissionR: number;
  /** The green of the emission color. Part of `emission`. */
  emissionG: number;
  /** The blue of the emission color. Part of `emission`. */
  emissionB: number;
  /** A factor on the emission; 0 switches the glow off, above 1 makes it strong. Part of `emission`. */
  emissionIntensity: number;
  /**
   * Sets the emission color and its intensity: `setEmission(1, 0.3, 0.1, 4)`.
   *
   * `emission` is a dynamic attribute: every `update()` uploads it.
   */
  setEmission(r: number, g: number, b: number, intensity: number): void;
  /** A tuple of fewer values leaves the rest as it is. */
  setEmission(emission: [r: number, g: number, b: number, intensity?: number]): void;
}

/**
 * The sprite glows: it gives off light that a stage's emissive bloom spreads, while its own color
 * stays as the color stages made it. The emission is the color of the sprite times `emission.rgb`
 * times `emissionIntensity`, so a sprite glows in its own color unless an {@link EmissiveMap} says
 * where. A new sprite glows from its creation, at `(1, 1, 1, 1)`; `emissionIntensity = 0` puts the
 * light out. The coverage of the glow is the alpha of the sprite, applied by the material.
 */
export const Emissive = defineFeature<EmissiveApi>({
  name: 'emissive',
  attributes: {
    emission: {components: ['emissionR', 'emissionG', 'emissionB', 'emissionIntensity'], setter: 'setEmission', usage: 'dynamic'},
  },
  initialize() {
    this.setEmission(1, 1, 1, 1);
  },
  emissionSource: (_frame, {attribute, color}) => {
    const emission = attribute<'vec4'>('emission');
    return mul(color.rgb, emission.rgb, emission.a);
  },
});

/**
 * The emission out of the `emissiveMap` instead of the color of the sprite — it takes the place of
 * the base, so the emission before it is ignored: `map.rgb × emission.rgb × emissionIntensity`.
 * Requires {@link Emissive}. The map is sampled at the frame uv of the color source, so it is an
 * atlas laid out as the color atlas: same frames, same places. While no `emissiveMap` is set the
 * feature drops out and the sprite glows in its own color; swapping in a map of the same kind
 * costs no rebuild.
 */
export const EmissiveMap = defineFeature({
  name: 'emissiveMap',
  requires: ['emissive'],
  textures: {emissiveMap: {}},
  emission: {
    order: EmissionOrder.Base,
    transform: (_emission, {frame, uv, attribute, sample}) => {
      const emission = attribute<'vec4'>('emission');
      return mul(sample('emissiveMap', frameUv(frame.texCoords, uv, frame.flipDiagonal)).rgb, emission.rgb, emission.a);
    },
  },
});
