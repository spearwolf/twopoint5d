import {clamp, max, modelWorldMatrix, mul, normalize, sqrt, sub, vec3, vec4} from 'three/tsl';
import {matrixColumn} from '../sprites/matrixColumn.js';
import {defineFeature, MeshOrder, type SpriteFeature} from '../sprites/SpriteFeature.js';
import {describeValue} from '../utils/describeValue.js';
import {GroundTracks} from './GroundTracks.js';

/** What a push takes of the height at most: a plant pushed flat would lie in the plane of the ground. */
const LEAN = 0.95;
/** What a crush takes of the height at most, for the same reason. */
const FLATTEN = 0.9;

// one feature per tracks, as groundShade() keeps one per map
const features = new WeakMap<GroundTracks, SpriteFeature>();

/**
 * Makes what grows give way — grass, reeds, bushes, wires, litter: it leans out of the way of what comes and
 * lies down where something trod. A mesh stage at `MeshOrder.Offset − 10`, which reads the tracks at the foot of
 * the instance and lays each vertex over by its height above it:
 *
 * ```text
 * t      = tracks.at(foot) · tracksStrength,  foot = (modelWorldMatrix · instancePosition).xz
 * lean   = t.xy, at most 0.95 long
 * vertex = foot + height · (lean, √(1 − |lean|²) · (1 − 0.9 · t.z))
 * ```
 *
 * No vertex ends up farther from the foot than it was, so nothing is stretched. The stage runs before `wave()`
 * and `bendByWind()`: give them the weight `'height'`, which finds a trodden plant low and hardly sways it. The push is a direction
 * of the world and is turned into the space of the mesh, which may be moved, turned about its up axis and scaled
 * evenly. The same stage serves a sprite kind and a mesh kind. `tracksStrength` is a uniform that starts at 1;
 * a stiff bush takes less.
 *
 * Returns one feature per tracks.
 *
 * ```ts
 * const Grass = defineSprite({
 *   base: gridBase({columns: 1, rows: 4}),
 *   features: [InstancePosition, AxisBillboardPlacement, QuadSize, TextureColor, bendByTracks(tracks), wave({weight: 'height'})],
 * });
 * ```
 *
 * @throws a `TypeError` for what are no `GroundTracks`; an `Error` for disposed ones
 */
export function bendByTracks(tracks: GroundTracks): SpriteFeature {
  if (!(tracks instanceof GroundTracks)) {
    throw new TypeError(`bendByTracks: the tracks must be a GroundTracks, got ${describeValue(tracks)}`);
  }
  if (tracks.isDisposed) throw new Error('bendByTracks: the tracks are disposed');
  const known = features.get(tracks);
  if (known !== undefined) return known;
  const feature = defineFeature({
    name: 'bendByTracks',
    requires: ['instancePosition'],
    uniforms: {tracksStrength: 1},
    mesh: {
      order: MeshOrder.Offset - 10,
      transform: (position, {attribute, uniform}) => {
        const foot = attribute<'vec3'>('instancePosition');
        const strength = uniform<'float'>('tracksStrength');
        const tread = tracks.at(mul(modelWorldMatrix, vec4(foot, 1)).xz).toVar();
        // the world's push along the axes of the mesh
        const push = vec3(tread.x, 0, tread.y);
        const x = normalize(matrixColumn(modelWorldMatrix, 0).xyz).dot(push).mul(strength);
        const z = normalize(matrixColumn(modelWorldMatrix, 2).xyz).dot(push).mul(strength);
        const long = max(x.mul(x).add(z.mul(z)).sqrt(), 1e-6).toVar();
        const lean = clamp(long, 0, LEAN);
        const up = sqrt(sub(1, lean.mul(lean))).mul(sub(1, clamp(tread.z.mul(strength), 0, 1).mul(FLATTEN)));
        // below the foot nothing moves
        const height = max(position.y.sub(foot.y), 0);
        const out = height.mul(lean).div(long);
        return position.add(vec3(out.mul(x), height.mul(up.sub(1)), out.mul(z)));
      },
    },
  });
  features.set(tracks, feature);
  return feature;
}
