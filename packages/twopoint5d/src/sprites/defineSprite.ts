import {describeValue} from '../utils/describeValue.js';
import {isObject} from '../utils/isObject.js';
import {isRecord} from '../utils/isRecord.js';
import type {VASizeDescription, VertexAttributeDescription, VertexObjectDescription, VO} from '../vertex-objects/types.js';
import type {SpriteBase} from './SpriteBase.js';
import {mergeFeatures} from './mergeFeatures.js';
import {runCheckKind} from './runCheckKind.js';
import type {SpriteFeature} from './SpriteFeature.js';
import type {SpritePipeline} from './spritePipeline.js';

/**
 * A base and the features of a sprite, merged and checked once by {@link defineSprite}. Frozen all
 * the way down — the kind, its feature list, its pipeline and its description with every attribute
 * description in it —; the base and the features stay as their authors left them, and every feature
 * out of `defineFeature()` is frozen as deep.
 */
export interface SpriteKind<Api extends object = object> {
  readonly base: SpriteBase;
  readonly features: readonly SpriteFeature[];
  /**
   * The merged instanced description. One object per kind, so every geometry of the kind built
   * without `attributeUsage` shares one descriptor and one prototype.
   */
  readonly description: VertexObjectDescription;
  /** The `usageAliases` of every feature, for `attributeUsage`. */
  readonly usageAliases: Readonly<Record<string, readonly string[]>>;
  readonly pipeline: SpritePipeline;
  /** Carries the type of the sprite handle; never set at runtime. */
  readonly __api?: Api;
}

/** The handle type of the features `F`: the intersection of their apis. */
export type SpriteApiOf<F extends readonly SpriteFeature[]> = (
  F[number] extends infer U
    ? U extends {readonly __api?: infer A}
      ? (api: NonNullable<A>) => void
      : never
    : never
) extends (api: infer I) => void
  ? I & object
  : never;

/** The sprite handle a pool of kind `K` hands out. */
export type SpriteOf<K> = K extends SpriteKind<infer Api> ? Api & VO : never;

/**
 * The api of kind `K`: the intersection of its feature apis, its sprite handle without the `VO` of a
 * vertex object — the type argument of `FeatureSprites`, `FeatureSpritesGeometry` and
 * `FeatureSpritesMaterial` for that kind.
 */
export type SpriteKindApiOf<K> = K extends SpriteKind<infer Api> ? Api : never;

const WHERE = 'defineSprite';

// every kind defineSprite() hands out. A kind is checked once, there: a copy, or an object of the
// same shape, ran none of those checks
const spriteKinds = new WeakSet<object>();

/**
 * Checks, in the words of `where`, that `kind` came from {@link defineSprite}. @internal
 *
 * @throws a `TypeError` that quotes the value
 */
export function checkSpriteKind(kind: unknown, where: string): asserts kind is SpriteKind {
  if (!spriteKinds.has(kind as object)) {
    throw new TypeError(`${where}: the kind must be a sprite kind from defineSprite(), got ${describeValue(kind)}`);
  }
}

const sizeOf = (attribute: VertexAttributeDescription | undefined): number =>
  attribute == null
    ? 0
    : ((attribute as Partial<VASizeDescription>).size ?? (attribute as {components: readonly string[]}).components.length);

function assertSpriteBase(base: SpriteBase): void {
  const {attributes, basePrototype} = base.description;
  if (sizeOf(attributes['position']) !== 3) {
    throw new TypeError(
      `${WHERE}: the base ${describeValue(base.name)} needs a position attribute of 3 values — the vertex in the local quad space`,
    );
  }
  if (sizeOf(attributes['uv']) !== 2) {
    throw new TypeError(
      `${WHERE}: the base ${describeValue(base.name)} needs a uv attribute of 2 values — where the vertex lies on the untrimmed sprite`,
    );
  }
  if (typeof (basePrototype as {make?: unknown} | null | undefined)?.make !== 'function') {
    throw new TypeError(`${WHERE}: the base ${describeValue(base.name)} needs a make() on the basePrototype of its description`);
  }
}

/**
 * Merges a base and features into a sprite kind. Checks, in this order, and throws naming the
 * features involved: the options — an object with a base and an iterable of features —, every
 * feature on its own as `defineFeature()` checks it, the base contract, unique feature names —
 * where two share one, the `checkKind` of the first is asked first, so that the forms of one
 * factory can say why a kind takes one —, `requires`, one placement and at most one frame and
 * color source, a placement without textures, unique uniforms, textures, attributes,
 * sprite-handle properties and usage aliases, and the layout of the merged attributes — and last
 * the `checkKind` of every feature, in the order of the list.
 */
export function defineSprite<const F extends readonly SpriteFeature[]>(options: {
  readonly base: SpriteBase;
  readonly features: F;
}): SpriteKind<SpriteApiOf<F>> {
  if (!isRecord(options)) {
    throw new TypeError(`${WHERE}: takes {base, features}, got ${describeValue(options)}`);
  }
  const {base} = options;
  if (!isObject(base) || !isObject(base.description)) {
    throw new TypeError(
      `${WHERE}: the base is no sprite base, got ${describeValue(base)} — QuadBase, gridBase() or a base of your own`,
    );
  }
  if (options.features == null || typeof (options.features as Partial<Iterable<unknown>>)[Symbol.iterator] !== 'function') {
    throw new TypeError(`${WHERE}: features is a list of features, got ${describeValue(options.features)}`);
  }
  const features: readonly SpriteFeature[] = Object.freeze([...options.features]);
  const {description, usageAliases, pipeline} = mergeFeatures(features, base, WHERE, {
    afterFeatures: () => assertSpriteBase(base),
    afterPipeline: ({placement}) => {
      if (placement === undefined) {
        throw new Error(
          `${WHERE}: no feature contributes a placement stage; a sprite kind holds exactly one — FlatPlacement, GroundPlacement, another flatPlacement(), BillboardPlacement, axisBillboardPlacement() or segmentPlacement()`,
        );
      }
      if (placement.textures != null) {
        throw new Error(
          `${WHERE}: feature ${describeValue(placement.name)} contributes the placement and declares textures; the placement runs always and cannot wait for a texture`,
        );
      }
    },
  });

  for (const feature of features) runCheckKind(feature, {base, features}, `${WHERE}: feature ${describeValue(feature.name)}`);

  const kind = Object.freeze({base, features, description, usageAliases, pipeline});
  spriteKinds.add(kind);
  return kind;
}
