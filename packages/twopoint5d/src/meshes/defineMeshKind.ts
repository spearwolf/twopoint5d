import {describeValue} from '../utils/describeValue.js';
import {isRecord} from '../utils/isRecord.js';
import type {VertexObjectDescription, VO} from '../vertex-objects/types.js';
import type {SpriteApiOf} from '../sprites/defineSprite.js';
import {mergeFeatures} from '../sprites/mergeFeatures.js';
import {runCheckKind} from '../sprites/runCheckKind.js';
import type {SpriteFeature} from '../sprites/SpriteFeature.js';
import type {SpritePipeline} from '../sprites/spritePipeline.js';

/**
 * The features of a model, merged and checked once by {@link defineMeshKind}: a sprite kind without a
 * base, because the base of a mesh is the geometry of each part. Frozen all the way down, as a
 * `SpriteKind` is.
 */
export interface MeshKind<Api extends object = object> {
  readonly features: readonly SpriteFeature[];
  /** The merged instanced description, one object per kind. */
  readonly description: VertexObjectDescription;
  /** The `usageAliases` of every feature, for `attributeUsage`. */
  readonly usageAliases: Readonly<Record<string, readonly string[]>>;
  readonly pipeline: SpritePipeline;
  /** Carries the type of the instance handle; never set at runtime. */
  readonly __api?: Api;
}

/** The instance handle of mesh kind `K`. */
export type MeshInstanceOf<K> = K extends MeshKind<infer Api> ? Api & VO : never;

/** The api of mesh kind `K`: the intersection of its feature apis, its instance handle without the `VO`. */
export type MeshKindApiOf<K> = K extends MeshKind<infer Api> ? Api : never;

const WHERE = 'defineMeshKind';

const QUAD_REASON =
  'a mesh has no frame, no quad space and no colour source; leave the feature out of the mesh kind, or draw it with defineSprite()';
const EMISSION_REASON = 'a mesh kind has no emission yet; leave the feature out of the mesh kind';

/**
 * The slots of a feature that a mesh kind refuses, with the reason; the order is the one the refusals
 * are looked for in. @internal
 */
export const MESH_REFUSED_SLOTS = [
  'frame',
  'frameStage',
  'local',
  'uv',
  'colorSource',
  'placement',
  'emissionSource',
  'emission',
] as const;

const REFUSED_REASONS: Readonly<Record<(typeof MESH_REFUSED_SLOTS)[number], string>> = {
  frame: QUAD_REASON,
  frameStage: QUAD_REASON,
  local: QUAD_REASON,
  uv: QUAD_REASON,
  colorSource: QUAD_REASON,
  placement:
    'its placement is built in: the position of an instance moves the whole model; leave the feature out — InstancePosition, Yaw and InstanceScale place a model',
  emissionSource: EMISSION_REASON,
  emission: EMISSION_REASON,
};

// data features whose placement a mesh kind does not have, by name, with the fix: listed, they would do
// nothing without a word, since the built-in placement reads InstancePosition, Yaw and InstanceScale alone
const UNREAD_DATA: Readonly<Record<string, string>> = {
  orientation: 'take Yaw, which turns a model about +Y',
  segmentEnd: 'a model has no segment; leave the feature out of the mesh kind',
};

// every kind defineMeshKind() hands out; a copy, or an object of the same shape, ran none of the checks
const meshKinds = new WeakSet<object>();

/**
 * Checks, in the words of `where`, that `kind` came from {@link defineMeshKind}. @internal
 *
 * @throws a `TypeError` that quotes the value
 */
export function checkMeshKind(kind: unknown, where: string): asserts kind is MeshKind {
  if (!meshKinds.has(kind as object)) {
    throw new TypeError(`${where}: the kind must be a mesh kind from defineMeshKind(), got ${describeValue(kind)}`);
  }
}

/**
 * Merges features into a mesh kind: the features of a sprite kind without a base and without the
 * quad. Checks, in this order, and throws naming the features involved: the options — an object with
 * an iterable of features —, the merge as `defineSprite()` does it (every feature on its own, names,
 * `requires`, pipeline, declarations, attributes, layout), the slots a mesh refuses — `frame`,
 * `frameStage`, `local`, `uv`, `colorSource`, `placement` and the two emission slots — and the data
 * features no placement of a mesh kind reads — `Orientation`, naming `Yaw`, and `SegmentEnd` —, feature by
 * feature, then `InstancePosition` — and last the `checkKind` of every feature, which sees a kind whose
 * `base` is `undefined`.
 */
export function defineMeshKind<const F extends readonly SpriteFeature[]>(options: {
  readonly features: F;
}): MeshKind<SpriteApiOf<F>> {
  if (!isRecord(options)) {
    throw new TypeError(`${WHERE}: takes {features}, got ${describeValue(options)}`);
  }
  if (options.features == null || typeof (options.features as Partial<Iterable<unknown>>)[Symbol.iterator] !== 'function') {
    throw new TypeError(`${WHERE}: features is a list of features, got ${describeValue(options.features)}`);
  }
  const features: readonly SpriteFeature[] = Object.freeze([...options.features]);
  const {description, usageAliases, pipeline} = mergeFeatures(features, undefined, WHERE, undefined, {
    kind: 'mesh kind',
    instance: 'instance',
  });

  for (const feature of features) {
    for (const slot of MESH_REFUSED_SLOTS) {
      if (feature[slot] != null) {
        throw new Error(
          `${WHERE}: feature ${describeValue(feature.name)} fills the ${slot} slot, which a mesh kind does not take — ${REFUSED_REASONS[slot]}`,
        );
      }
    }
    if (Object.hasOwn(UNREAD_DATA, feature.name)) {
      throw new Error(
        `${WHERE}: feature ${describeValue(feature.name)} is data the built-in placement of a mesh kind does not read — ${UNREAD_DATA[feature.name]}`,
      );
    }
  }
  if (!features.some(({name}) => name === 'instancePosition')) {
    throw new Error(`${WHERE}: a mesh kind needs InstancePosition — it says where an instance stands`);
  }

  for (const feature of features)
    runCheckKind(feature, {base: undefined, features}, `${WHERE}: feature ${describeValue(feature.name)}`);

  const kind = Object.freeze({features, description, usageAliases, pipeline});
  meshKinds.add(kind);
  return kind;
}
