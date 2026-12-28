import {
  add,
  clamp,
  cos,
  div,
  dot,
  length,
  max,
  mix,
  modelWorldMatrix,
  modelWorldMatrixInverse,
  mul,
  sin,
  sub,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import type {Node} from 'three/webgpu';
import {waveWeightOf} from '../sprites/features/Wave.js';
import type {WindRange} from '../sprites/features/windAt.js';
import {defineFeature, MeshOrder, type SpriteFeature} from '../sprites/SpriteFeature.js';
import {assertFinite} from '../utils/assertFinite.js';
import {describeValue} from '../utils/describeValue.js';
import {isRecord} from '../utils/isRecord.js';
import {Wind, WindInternals} from './Wind.js';

const WHERE = 'bendByWind';

const WEIGHTS: readonly unknown[] = ['top', 'height', 'hang'];

// what leans all the time, and what a gust adds at its crest: shares of the bend, 1 together
const LEAN = 0.3;
const PRESS = 0.7;

// the farthest a stem curls, in radians from its foot to its top: near a quarter turn, where it points along the wind
const MAX_CURL = 1.5;

// radians of sway from one unit of the ground to the next: no plant swings in step with its neighbour
const SWAY_SHIFT = [1.7, 2.3] as const;

const EPSILON = 1e-6;

/** The options of {@link bendByWind}. */
export interface BendByWindOptions {
  /**
   * What stays put and what gives way:
   *
   * - `'top'`, the default: the foot of the image stays, its top moves; for sprites, whose size it reads
   *   from `QuadSize`. On `gridBase()` the sprite bends where the quad shears. Not beside `bendByTracks()`:
   *   grass that gives way to feet takes `'height'`.
   * - `'height'`: weighs by the height above the instance position, `windHeight` the height of the full
   *   bend; for models and impostors, and for sprites that stand on their instance position.
   * - `'hang'`: weighs by the depth below the instance position, `windHeight` the depth of the full bend:
   *   a banner, laundry on a line, a lamp on its cable, whose origin is where it hangs from.
   */
  readonly weight?: 'top' | 'height' | 'hang';
  /**
   * How far the end that moves goes at the crest of a gust, in a breeze and in a storm, in units of the
   * mesh; `[0.08, 0.5]` by default, which is grass. The start value of the uniform `windBend`.
   */
  readonly bend?: WindRange;
  /** The share of the bend that swings to and fro all the time, out of step with the neighbours; 0.15 by default. 0 for what travels: its step hangs on the place. */
  readonly sway?: number;
}

// one feature per wind and set of options, as wave() keeps its features
const features = new WeakMap<Wind, Map<string, SpriteFeature>>();
const winds = new WeakMap<SpriteFeature, Wind>();

/** The wind `feature` bends by; `undefined` for any other feature. @internal */
export const windOf = (feature: SpriteFeature): Wind | undefined => winds.get(feature);

/**
 * Bends sprites, impostors and models in the gusts of `wind`, a mesh stage at `MeshOrder.Offset`:
 *
 * ```text
 * gust = wind.gustNode(foot),  foot = (modelWorldMatrix · instancePosition).xz
 * way  = mix(windBend.x, windBend.y, strength) · (0.3 + 0.7 · gust + sway · sin(angle + shift(foot)))
 * ```
 *
 * `way` is how far the moving end goes along the wind. In between, the instance curls evenly from its
 * fixed end, by about the square of the distance to it, and comes down as it goes sideways: a plant grows
 * no longer in a storm. It gives way by up to 0.6 of its own height, however large the bend is.
 *
 * The gust is read once per instance, so each bends as one. The wind blows in the world: a mesh that is
 * moved or turned bends the same way as its neighbour. Up is the +y of the mesh.
 *
 * Its uniforms: `windBend` (`vec2`), breeze and storm, starts at the option `bend`; `windHeight`, with
 * `'height'` and `'hang'`, starts at 1. In an `ImpostorField` each species sets its own.
 *
 * Returns one feature per wind and set of options. All of them are named `bendByWind`: a kind takes one.
 * Beside it, `wave({weight: 'uniform'})` is welcome, the two waves that sway are not.
 *
 * @throws a `TypeError` for what is no {@link Wind}, options that are no object, a weight it does not know
 *   and a `bend` that is no pair; a `RangeError` for a `bend` or a `sway` that is not finite; an `Error`
 *   for a disposed wind
 * @throws from `defineSprite()` and `defineMeshKind()` for a second feature that sways the kind, and for
 *   `'top'` on a mesh kind, without `QuadSize` or beside `bendByTracks()`
 */
export function bendByWind(wind: Wind, options: BendByWindOptions = {}): SpriteFeature {
  if (!(wind instanceof Wind)) throw new TypeError(`${WHERE}: the wind must be a Wind, got ${describeValue(wind)}`);
  if (WindInternals.isDisposed(wind)) throw new Error(`${WHERE}: the wind is disposed`);
  if (!isRecord(options as unknown)) {
    throw new TypeError(`${WHERE}: the options must be an object, got ${describeValue(options)}`);
  }
  const {weight = 'top', bend = [0.08, 0.5], sway = 0.15} = options;
  if (!WEIGHTS.includes(weight)) {
    throw new TypeError(`${WHERE}: the weight ${describeValue(weight)} is none of 'top', 'height' or 'hang'`);
  }
  if (!Array.isArray(bend) || bend.length !== 2) {
    throw new TypeError(`${WHERE}: bend must be a pair [breeze, storm] of numbers, got ${describeValue(bend)}`);
  }
  const breeze = assertFinite(bend[0], WHERE, 'bend[0]');
  const storm = assertFinite(bend[1], WHERE, 'bend[1]');
  assertFinite(sway, WHERE, 'sway');

  let known = features.get(wind);
  if (known === undefined) features.set(wind, (known = new Map()));
  const key = `${weight} ${breeze} ${storm} ${sway}`;
  let feature = known.get(key);
  if (feature === undefined) {
    feature = defineBend(wind, weight, [breeze, storm], sway);
    known.set(key, feature);
    winds.set(feature, wind);
  }
  return feature;
}

function defineBend(wind: Wind, weight: NonNullable<BendByWindOptions['weight']>, bend: WindRange, sway: number): SpriteFeature {
  return defineFeature({
    name: WHERE,
    requires: ['instancePosition'],
    checkKind: ({base, features}) => {
      if (features.filter(({name}) => name === WHERE).length > 1) {
        throw new Error('a kind bends by one wind — list bendByWind() once');
      }
      const swaying = features.map(waveWeightOf).find((other) => other === 'top' || other === 'height');
      if (swaying !== undefined) {
        throw new Error(
          `wave({weight: '${swaying}'}) sways the kind as well — take the wave out, bendByWind() has a sway of its own`,
        );
      }
      if (weight !== 'top') return;
      if (base == null) {
        throw new Error("on a mesh kind the top of the image means nothing — take bendByWind(wind, {weight: 'height'})");
      }
      if (!features.some(({name}) => name === 'quadSize')) {
        throw new Error("the weight 'top' reads the height of the sprite from QuadSize — list it, or take the weight 'height'");
      }
      // 'top' takes a plant for as high as its picture: one trodden flat would come down through the ground
      if (features.some(({name}) => name === 'bendByTracks')) {
        throw new Error(
          "the weight 'top' does not see how low bendByTracks() has laid the sprite — take bendByWind(wind, {weight: 'height'}) and set windHeight to the height of the plant",
        );
      }
    },
    uniforms: {windBend: bend, ...(weight !== 'top' && {windHeight: 1})},
    mesh: {
      order: MeshOrder.Offset,
      transform: (position, ctx) => {
        // frame stays unread unless the weight is 'top': on a mesh kind it throws
        const {attribute, uniform} = ctx;
        const instance = attribute<'vec3'>('instancePosition');
        const foot = mul(modelWorldMatrix, vec4(instance, 1)).xz;

        const swing = mul(sway, sin(add(WindInternals.swayNode(wind), dot(foot, vec2(...SWAY_SHIFT)))));
        const range = uniform<'vec2'>('windBend');
        const press = add(LEAN, mul(PRESS, wind.gustNode(foot)), swing);
        const way = mul(mix(range.x, range.y, wind.strengthNode), press);

        // how far the vertex lies from the end that stays, as a share of the whole
        let whole: Node<'float'>;
        let share: Node<'float'>;
        if (weight === 'top') {
          whole = max(attribute<'vec2'>('quadSize').y, EPSILON);
          const down = attribute<'vec2'>('uv').y;
          // upside down — Flip — the top of the image lies at the bottom of the quad
          share = sub(1, ctx.frame.mirror != null ? mix(down, sub(1, down), ctx.frame.mirror.y) : down);
        } else {
          whole = max(uniform<'float'>('windHeight'), EPSILON);
          const away = weight === 'hang' ? sub(instance.y, position.y) : sub(position.y, instance.y);
          share = clamp(div(away, whole), 0, 1);
        }

        // An even curl: the stem is an arc, and the chord from its fixed end to a point of it leans by half
        // the curl up to there and is shorter than the stem by sin(half) / half. The curl whose end goes
        // sideways by r of the whole is 2r + 2r³/3
        const r = div(way, whole);
        const curl = clamp(mul(mul(r, 2), add(1, div(mul(r, r), 3))), -MAX_CURL, MAX_CURL);
        const half = mul(mul(curl, share), 0.5);
        const square = mul(half, half);
        // sin(half) / half as its series: exact to 4e-5 up to the largest curl, and no division by 0
        const chord = add(sub(1, div(square, 6)), div(mul(square, square), 120));
        const stem = mul(whole, share);
        const aside = mul(mul(stem, chord), sin(half));
        const lost = mul(stem, sub(1, mul(chord, cos(half))));

        const direction = wind.directionNode;
        const along = mul(modelWorldMatrixInverse, vec4(direction.x, 0, direction.y, 0)).xyz;
        const unit = div(along, max(length(along), EPSILON));
        // what stands comes down as it leans, what hangs comes up
        const mirrored = weight === 'top' ? ctx.frame.mirror : undefined;
        const up = mirrored != null ? sub(mul(mirrored.y, 2), 1) : weight === 'hang' ? 1 : -1;
        return add(position, mul(unit, aside), vec3(0, mul(lost, up), 0)) as Node<'vec3'>;
      },
    },
  });
}
