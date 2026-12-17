import {add, mul} from 'three/tsl';
import {defineFeature} from '../SpriteFeature.js';
import {IMPOSTOR_UNIFORMS, turnedAboutY} from './impostorNodes.js';

/**
 * Lays the quad of an impostor across the direction it is seen from, through the centre of the
 * object: x of the local vertex — scaled already — goes onto the right of the frame, y onto its up,
 * both turned by the `yaw` of the sprite.
 *
 * @internal
 */
export const ImpostorPlacement = defineFeature({
  name: 'impostorPlacement',
  requires: ['instancePosition', 'yaw', 'impostorScale'],
  uniforms: {impostorCenter: IMPOSTOR_UNIFORMS.impostorCenter},
  placement: (local, {attribute, uniform, frame: {impostor}}) => {
    if (impostor === undefined) {
      throw new Error('ImpostorPlacement: the frame holds no impostor — the kind or the pass needs ImpostorView');
    }
    const center = mul(uniform<'vec3'>('impostorCenter'), attribute<'float'>('scale'));
    const vertex = add(center, mul(impostor.right, local.x), mul(impostor.up, local.y));
    return add(attribute<'vec3'>('instancePosition'), turnedAboutY(vertex, impostor.turn));
  },
});
