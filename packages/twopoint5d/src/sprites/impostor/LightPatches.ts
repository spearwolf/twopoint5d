import {add, clamp, div, length, max, modelWorldMatrix, mul, positionWorld, sub, vec2, vec3, vec4} from 'three/tsl';
import type {Node} from 'three/webgpu';
import {describeThreeValue} from '../../utils/describeThreeValue.js';
import {describeValue} from '../../utils/describeValue.js';
import {isObject} from '../../utils/isObject.js';
import {valueNoise} from '../features/valueNoise.js';
import {ColorOrder, defineFeature, type SpriteShaderContext} from '../SpriteFeature.js';
import {spriteFrameOf} from '../stageContext.js';
import {flat, turnedAboutY} from './impostorNodes.js';
import {rayOfFragment} from './impostorPictures.js';

/** The nodes lightPatchesAt() reads, by uniform name: the uniforms of sprites or meshes with LightPatches, or nodes of one's own. */
export type LightPatchesUniforms = Readonly<Record<string, Node>>;

// the floor of a length the builder divides by: a zero windDirection holds the patches still and a
// lightPatchesScale of 0 draws the finest grain, neither turns the light into NaN
const EPSILON = 1e-6;

const NAMES = ['lightPatchesScale', 'lightPatchesShade', 'lightPatchesSpeed', 'windDirection', 'time'] as const;

/**
 * The light factor of the patches, in `[lightPatchesShade, 1]`: two octaves of a 2D slice of the value
 * noise, scrolled along the normalized `windDirection` by `lightPatchesSpeed · time`, cut through a
 * smooth step. `read` answers a node for each of the five names.
 *
 * @internal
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
 * a sprite or model — `material.colorNode = lit.mul(lightPatchesAt(positionWorld, sprites.uniforms!))`,
 * `positionWorld` from `three/tsl`. The height of the position is not read.
 *
 * `uniforms` holds the nodes `lightPatchesScale`, `lightPatchesShade`, `lightPatchesSpeed`,
 * `windDirection` and `time` — the `uniforms` of sprites or meshes with `LightPatches`, so that a
 * later `setUniform()` reaches the material, or `uniform()` nodes of one's own. An `ImpostorField` or a
 * `SpriteField` holds no `uniforms` record of its own: for a ground beside one, give it `uniform()` nodes
 * of your own, starting at the defaults, and write them wherever you call `field.setUniform()`.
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

/**
 * The stage of `LightPatches` with the position handed in: `vec4(color.rgb · patchLight(position, read), color.a)`.
 *
 * @internal
 */
export function shadeByPatches(
  color: Node<'vec4'>,
  position: Node<'vec3'>,
  read: <T extends string>(name: string) => Node<T>,
): Node<'vec4'> {
  return vec4(mul(color.rgb, patchLight(position, read)), color.a);
}

// The world position the patch is read at: three's positionWorld, and on an impostor whose frame knows
// where its ray meets the object the point there. The placed quad point keeps what the mesh stages did to
// it — the sway of wave() among them —, and the stretch of the ray from the quad to the surface follows it,
// carried from the space of the object as the placement carries the quad: turned by the yaw, scaled by the
// radius of the sprite and turned into the world with the mesh
const patchPosition = (ctx: SpriteShaderContext): Node<'vec3'> => {
  const impostor = spriteFrameOf(ctx)?.impostor;
  if (impostor?.surface === undefined) return positionWorld as Node<'vec3'>;
  const radius = mul(ctx.uniform<'vec4'>('impostorSheet').z, flat(ctx.attribute<'float'>('scale')));
  const stretch = turnedAboutY(mul(sub(impostor.surface, rayOfFragment(impostor).point), radius), flat(impostor.turn));
  return add(positionWorld, mul(modelWorldMatrix, vec4(stretch, 0)).xyz) as Node<'vec3'>;
};

/**
 * Darkens a sprite and a model by slow patches of cloud and leaf shadow drifting over the ground with
 * the wind, a colour stage that reads the world position of the fragment:
 *
 * ```text
 * wind     = windDirection / max(length(windDirection), 1e-6)
 * q        = (position.xz − wind · (lightPatchesSpeed · time)) / max(lightPatchesScale, 1e-6)
 * n        = (2 · noise(q.x, q.y, 0) + noise(2 · q.x + 5.2, 2 · q.y + 1.3, 0)) / 3
 * t        = clamp((n − 0.45) / 0.15, 0, 1)
 * coverage = t · t · (3 − 2 · t)
 * light    = 1 − coverage · (1 − lightPatchesShade)
 * rgb      = rgb · light
 * ```
 *
 * The uniforms belong to the kind and start at `lightPatchesScale` 30 (units, about the size of one
 * patch), `lightPatchesShade` 0.65 (the light inside a patch) and `lightPatchesSpeed` 2 (units per
 * second along the wind). `windDirection` (`vec2`, starts at `[1, 0]`) and `time` are declared shared
 * exactly as `wave()` and `AnimatedFrames` declare them, so one `setUniform('windDirection', …)` turns
 * sway and drift alike and one `setUniform('time', t)` drives all three. A zero `windDirection` holds the
 * patches still; the uniform values are not checked.
 *
 * The stage runs at `ColorOrder.Light + 10`, after `ImpostorLight` and the tint, before `Mask`, `Fade`,
 * `Flash` and `Dissolve`: a flash stays white and the ember edge of a dissolve stays bright in a patch.
 * It reads three's `positionWorld`, the placed vertex — swayed by `wave()` too — carried to the fragment,
 * with no attribute of the kind. The fragment of an impostor lies on the camera-facing quad through the
 * object, off the model's surface: with `ImpostorSurface` in the kind the stage reads the patch where the
 * ray of the fragment meets the object instead, the `surface` of the frame placed as the quad is — so an
 * impostor darkens by the patch at the surface it shows, as its model does, and the hand-over keeps the
 * patch. An impostor kind without `ImpostorSurface` darkens by the patch at its quad.
 *
 * Written for both forms: listed in an impostor field's `features` it runs on the impostor and on the
 * model, in `spriteFeatures` it would darken the impostor alone. It leaves the emission slots alone: an
 * emission source that reads the colour (`Emissive`) gives off the darkened colour, an `EmissiveMap`
 * glow does not dim. A pass's colour stage (`ShadowMask`, `Darken`) runs after it and has the last
 * word. `lightPatchesAt()` darkens a plain material by the same factor.
 */
export const LightPatches = defineFeature({
  name: 'lightPatches',
  uniforms: {
    lightPatchesScale: 30,
    lightPatchesShade: 0.65,
    lightPatchesSpeed: 2,
    windDirection: {value: [1, 0], shared: true},
    time: {value: 0, shared: true},
  },
  color: {
    order: ColorOrder.Light + 10,
    transform: (color, ctx) => shadeByPatches(color, patchPosition(ctx), ctx.uniform),
  },
});
