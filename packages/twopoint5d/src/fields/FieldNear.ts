import {mul, step, sub} from 'three/tsl';
import {defineFeature, MeshOrder, type SpriteFeature} from '../sprites/SpriteFeature.js';

export interface FieldNearApi {
  /** 1 while the model of the object stands in for its sprite, 0 otherwise; 0.5 and above counts as 1. */
  fieldNear: number;
}

/**
 * The hand-over flag of an impostor field: a near object's sprite collapses, in a mesh stage at
 * `MeshOrder.Hide` as `Visible` does, while its model is drawn. A flag of the field's own, so `visible`
 * stays the page's; the field's shadow pass leaves it out, and a near object keeps the shadow of its
 * impostor. Static: the field marks the attribute when it hands an object over.
 */
export const FieldNear: SpriteFeature<FieldNearApi> = defineFeature<FieldNearApi>({
  name: 'fieldNear',
  attributes: {fieldNear: {size: 1}},
  initialize() {
    this.fieldNear = 0;
  },
  mesh: {
    order: MeshOrder.Hide,
    // 0 or 1, whatever was written, with 0.5 near as it is visible for Visible
    transform: (position, {attribute}) => mul(position, sub(1, step(0.5, attribute<'float'>('fieldNear')))),
  },
});
