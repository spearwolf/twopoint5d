import {defineFeature} from '../SpriteFeature.js';

export interface InstanceScaleApi {
  /**
   * The size of the instance as a factor of its model, the same on every axis; 1 for a new instance,
   * 0 draws nothing.
   *
   * `scale` is a static attribute. What is written to it before the first `update()` after the
   * instance is created reaches the gpu with it; a later change reaches the gpu only once it is marked
   * for upload. A scale that changes every frame belongs in a geometry built with
   * `attributeUsage: {dynamic: ['scale']}`.
   */
  scale: number;
}

/**
 * One uniform scale per instance. Data alone: the built-in placement of a mesh kind reads it, no
 * placement of a sprite kind does. It shares the attribute name `scale` with `ImpostorScale`, so a
 * hand-over from an impostor writes `sprite.scale` and `instance.scale` alike.
 */
export const InstanceScale = defineFeature<InstanceScaleApi>({
  name: 'instanceScale',
  attributes: {scale: {size: 1}},
  initialize() {
    this.scale = 1;
  },
});
