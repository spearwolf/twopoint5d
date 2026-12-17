import {mul} from 'three/tsl';
import {defineFeature, LocalOrder} from '../SpriteFeature.js';
import {IMPOSTOR_UNIFORMS} from './impostorNodes.js';

export interface ImpostorScaleApi {
  /**
   * The size of the sprite as a factor of the size of the object it shows, the same on every axis; 1
   * for a new sprite, 0 draws nothing.
   *
   * `scale` is a static attribute. What is written to it before the first `update()` after
   * `createSprite()` reaches the gpu with it; a later change reaches the gpu only once it is marked
   * for upload — `spritePool.touchVO(sprite, 'scale')` for this sprite alone, `geometry.touch('scale')`
   * for every sprite in use. A scale that changes every frame belongs in a geometry built with
   * `attributeUsage: {dynamic: ['scale']}`.
   */
  scale: number;
}

/**
 * The size of an impostor: scales the unit quad to the square around the bounding sphere of the
 * object. One factor alone, since a sprite stretched along one axis would not match its pictures.
 *
 * @internal
 */
export const ImpostorScale = defineFeature<ImpostorScaleApi>({
  name: 'impostorScale',
  attributes: {scale: {size: 1}},
  uniforms: {impostorSheet: IMPOSTOR_UNIFORMS.impostorSheet},
  initialize() {
    this.scale = 1;
  },
  local: {
    order: LocalOrder.Scale,
    transform: (position, {attribute, uniform}) =>
      mul(position, mul(uniform<'vec4'>('impostorSheet').z, 2, attribute<'float'>('scale'))),
  },
});
