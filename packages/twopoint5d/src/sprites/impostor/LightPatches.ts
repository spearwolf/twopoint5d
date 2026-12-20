import {add, clamp, div, length, max, mul, sub, vec2, vec3} from 'three/tsl';
import type {Node} from 'three/webgpu';
import {describeThreeValue} from '../../utils/describeThreeValue.js';
import {describeValue} from '../../utils/describeValue.js';
import {isObject} from '../../utils/isObject.js';
import {valueNoise} from '../features/valueNoise.js';

/** The nodes lightPatchesAt() reads, by uniform name: the uniforms of sprites or meshes with LightPatches, or nodes of one's own. */
export type LightPatchesUniforms = Readonly<Record<string, Node>>;

// the floor of a length the builder divides by: a zero windDirection holds the patches still and a
// lightPatchesScale of 0 draws the finest grain, neither turns the light into NaN
const EPSILON = 1e-6;

const NAMES = ['lightPatchesScale', 'lightPatchesShade', 'lightPatchesSpeed', 'windDirection', 'time'] as const;

/**
 * The light factor of the patches, in `[lightPatchesShade, 1]`: two octaves of a 2D slice of the value
 * noise, scrolled along the normalized `windDirection` by `lightPatchesSpeed · time`, cut through a
 * smooth step. `read` answers a node for each of the five names. @internal
 */
export function patchLight(position: Node<'vec3'>, read: <T extends string>(name: string) => Node<T>): Node<'float'> {
  const direction = read<'vec2'>('windDirection');
  const wind = div(direction, max(length(direction), EPSILON));
  const drift = mul(read<'float'>('lightPatchesSpeed'), read<'float'>('time'));
  const q = div(sub(vec2(position.x, position.z), mul(wind, drift)), max(read<'float'>('lightPatchesScale'), EPSILON));
  const n = div(add(mul(2, valueNoise(vec3(q.x, q.y, 0))), valueNoise(vec3(add(mul(2, q.x), 5.2), add(mul(2, q.y), 1.3), 0))), 3);
  const t = clamp(div(sub(n, 0.45), 0.15), 0, 1);
  const coverage = mul(mul(t, t), sub(3, mul(2, t)));
  return sub(1, mul(coverage, sub(1, read<'float'>('lightPatchesShade')))) as Node<'float'>;
}

/**
 * The light factor of the patches of `LightPatches` at a world position, in `[lightPatchesShade, 1]`
 * (1 in the light): multiply a plain material's lit colour by it to darken it as the feature darkens
 * a sprite or model — `material.colorNode = lit.mul(lightPatchesAt(positionWorld, sprites.uniforms))`,
 * `positionWorld` from `three/tsl`. The height of the position is not read.
 *
 * `uniforms` holds the nodes `lightPatchesScale`, `lightPatchesShade`, `lightPatchesSpeed`,
 * `windDirection` and `time` — the `uniforms` of sprites or meshes with `LightPatches`, so that a
 * later `setUniform()` reaches the material, or `uniform()` nodes of one's own.
 *
 * @throws a `TypeError` for a position that is no node, uniforms that are no object (`undefined` after
 * `dispose()`) and a missing name or a value under it that is no node
 */
export function lightPatchesAt(position: Node<'vec3'>, uniforms: LightPatchesUniforms): Node<'float'> {
  if ((position as Partial<Node>)?.isNode !== true) {
    throw new TypeError(`lightPatchesAt: position must be a node of three/tsl, got ${describeThreeValue(position, 'isNode')}`);
  }
  if (!isObject(uniforms)) {
    throw new TypeError(`lightPatchesAt: uniforms must be an object of nodes by name, got ${describeValue(uniforms)}`);
  }
  for (const name of NAMES) {
    if ((uniforms[name] as Partial<Node> | undefined)?.isNode !== true) {
      throw new TypeError(
        `lightPatchesAt: uniforms holds no node ${describeValue(name)} — hand in the uniforms of sprites or meshes with LightPatches, or a node of your own`,
      );
    }
  }
  return patchLight(position, <T extends string>(name: string) => uniforms[name] as Node<T>);
}
