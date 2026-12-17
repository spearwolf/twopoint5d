import {div, dot, float, max, mul, select, sub, vec3} from 'three/tsl';
import {defineFeature, MeshOrder} from '../SpriteFeature.js';
import {refuseImpostors} from './refuseImpostors.js';

// a vertex near or above a point light comes down to this share of the height of the light before
// it is projected, so that its shadow lands at most 19 times its offset from the light — measured
// across the normal — beyond it
const MAX_POINT_SHADOW_STRETCH = 20;
const CLAMPED_SHARE = 1 - 1 / MAX_POINT_SHADOW_STRETCH;

/**
 * Projects the placed vertex from the light `shadowLight` onto the plane `dot(n, p) = d` of
 * `groundPlane` (`[n.x, n.y, n.z, d]`), both in the local space of the mesh. `shadowLight` is
 * homogeneous: `[x, y, z, 0]` is a direction towards the light, `[x, y, z, 1]` the position of a
 * point light. Works on the placed vertex, so the shadow of a billboard is the shadow of the
 * billboard the camera sees. A vertex near or above a point light is brought down along the
 * normal first; its shadow grows long but stays finite and in the plane. A `groundPlane` whose normal
 * is `(0, 0, 0)` is no plane: the pass draws nothing for it.
 *
 * Refuses an impostor drawn with the frame the camera sees — `ImpostorView` —, whose shadow would change
 * with the camera; `ImpostorShadowPass` throws it as the light sees the object.
 */
export const PlanarShadow = defineFeature({
  name: 'planarShadow',
  uniforms: {shadowLight: [-0.4, 1, -0.3, 0], groundPlane: [0, 1, 0, 0]},
  checkKind: refuseImpostors(
    'projects the sprite as it stands',
    'throw the pictures the camera sees',
    'take ImpostorShadowPass, which throws the object as the light sees it',
  ),
  mesh: {
    order: MeshOrder.Project,
    transform: (p, {uniform}) => {
      const light = uniform<'vec4'>('shadowLight');
      const plane = uniform<'vec4'>('groundPlane');
      const n = plane.xyz;
      const height = sub(dot(n, p), plane.w);
      const lightHeight = sub(dot(n, light.xyz), mul(light.w, plane.w));
      // 0 for a direction (w = 0): only a point light clamps
      const excess = mul(light.w, max(sub(height, mul(lightHeight, CLAMPED_SHARE)), 0));
      const clamped = sub(p, mul(n, div(excess, dot(n, n))));
      const towardsLight = sub(light.xyz, mul(light.w, clamped));
      // a normal of (0, 0, 0) is no plane: every vertex goes to the origin, and the pass draws nothing
      return select(
        float(0).lessThan(dot(n, n)),
        sub(clamped, mul(towardsLight, div(sub(height, excess), dot(n, towardsLight)))),
        vec3(0),
      );
    },
  },
});
