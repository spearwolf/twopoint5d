import {div, dot, float, length, mul, select, sub, vec3} from 'three/tsl';
import {defineFeature, MeshOrder} from '../SpriteFeature.js';
import {refuseImpostors} from './refuseImpostors.js';

/**
 * Mirrors the placed vertex at the plane `dot(n, p) = d` of `mirrorPlane` (`[n.x, n.y, n.z, d]`);
 * the frame stays where it is. `n` need not be a unit vector: `[0, 2, 0, 4]` is the plane `y = 2`.
 * A plane whose normal is `(0, 0, 0)` is no plane: the pass draws nothing for it.
 *
 * Refuses an impostor drawn with the frame the camera sees — `ImpostorView` —, whose mirror image would
 * show the pictures the camera sees, too large and without the alpha test of the sheet; no ready-made
 * pass mirrors an impostor yet.
 */
export const MirrorAtPlane = defineFeature({
  name: 'mirrorAtPlane',
  uniforms: {mirrorPlane: [0, 1, 0, 0]},
  checkKind: refuseImpostors(
    'mirrors the sprite as it stands',
    'mirror the pictures the camera sees, too large and without the alpha test of the sheet',
    'no ready-made pass mirrors an impostor yet',
  ),
  mesh: {
    order: MeshOrder.Mirror,
    transform: (p, {uniform}) => {
      const plane = uniform<'vec4'>('mirrorPlane');
      // n and d divided by the length of n alike: the same plane, with a unit normal
      const size = length(plane.xyz);
      const n = div(plane.xyz, size);
      const d = div(plane.w, size);
      // a normal of (0, 0, 0) is no plane: every vertex goes to the origin, and the pass draws nothing
      return select(float(0).lessThan(size), sub(p, mul(n, mul(2, sub(dot(n, p), d)))), vec3(0));
    },
  },
});
