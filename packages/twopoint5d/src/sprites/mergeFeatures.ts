import {deepFreeze} from '../utils/deepFreeze.js';
import {describeValue} from '../utils/describeValue.js';
import {cloneVertexObjectDescription} from '../vertex-objects/cloneVertexObjectDescription.js';
import {voInitialize} from '../vertex-objects/constants.js';
import {sharedVertexObjectDescriptor} from '../vertex-objects/sharedVertexObjectDescriptor.js';
import type {VertexAttributesType, VertexObjectDescription} from '../vertex-objects/types.js';
import {VertexAttributeDescriptor} from '../vertex-objects/VertexAttributeDescriptor.js';
import {VertexObjectDescriptor} from '../vertex-objects/VertexObjectDescriptor.js';
import {vertexObjectPropertyNames} from '../vertex-objects/vertexObjectPropertyNames.js';
import {checkFeature} from './checkFeature.js';
import type {SpriteBase} from './SpriteBase.js';
import {collectSpriteDeclarations} from './spriteDeclarations.js';
import {runCheckKind} from './runCheckKind.js';
import type {SpriteFeature} from './SpriteFeature.js';
import {buildSpritePipeline, type SpritePipeline} from './spritePipeline.js';

/** How the messages of a merge name the kind and one of its instances. @internal */
export interface MergeNouns {
  /** `'sprite kind'`, `'mesh kind'`. */
  readonly kind: string;
  /** `'sprite'`, `'instance'`. */
  readonly instance: string;
}

const SPRITE_NOUNS: MergeNouns = {kind: 'sprite kind', instance: 'sprite'};

function assertFeatureNames(
  base: SpriteBase | undefined,
  features: readonly SpriteFeature[],
  where: string,
  nouns: MergeNouns,
): void {
  const names = new Map<string, SpriteFeature>();
  for (const feature of features) {
    const first = names.get(feature.name);
    if (first != null) {
      // the forms of one factory — wave() — share a name: the check of the first may say what to do
      // about a second, before the refusal that only names the name
      runCheckKind(first, {base, features}, `${where}: feature ${describeValue(feature.name)}`);
      throw new Error(`${where}: two features are named ${describeValue(feature.name)}`);
    }
    names.set(feature.name, feature);
  }
  for (const feature of features) {
    for (const required of feature.requires ?? []) {
      if (!names.has(required)) {
        throw new Error(
          `${where}: feature ${describeValue(feature.name)} requires feature ${describeValue(required)}, which this ${nouns.kind} does not hold`,
        );
      }
    }
  }
}

function mergeAttributes(features: readonly SpriteFeature[], base: SpriteBase | undefined, where: string, nouns: MergeNouns) {
  // without a prototype: Object.assign() below writes an attribute named __proto__ as a key of its
  // own here, where on {} it would set the prototype
  const attributes: VertexAttributesType = Object.create(null);
  const attributeOwners = new Map<string, string>();
  const propertyOwners = new Map<string, string>();

  for (const feature of features) {
    const own = feature.attributes ?? {};
    for (const name of Object.keys(own)) {
      // an own key only: a name such as "toString" is no attribute of the base
      if (base != null && Object.hasOwn(base.description.attributes, name)) {
        throw new Error(
          `${where}: feature ${describeValue(feature.name)} declares the attribute ${describeValue(name)}, which the base ${describeValue(base.name)} holds already`,
        );
      }
      const owner = attributeOwners.get(name);
      if (owner != null)
        throw new Error(
          `${where}: features ${describeValue(owner)} and ${describeValue(feature.name)} both declare the attribute ${describeValue(name)}`,
        );
      attributeOwners.set(name, feature.name);
    }

    const descriptors = Object.entries(own).map(([name, description]) => new VertexAttributeDescriptor(name, description));
    // the instanced vertex object has one vertex, so the names carry no vertex index
    for (const {name} of vertexObjectPropertyNames(descriptors, 1, feature.methods)) {
      const owner = propertyOwners.get(name);
      if (owner === feature.name)
        throw new Error(
          `${where}: feature ${describeValue(feature.name)} gives the ${nouns.instance} the property ${describeValue(name)} twice`,
        );
      if (owner != null)
        throw new Error(
          `${where}: features ${describeValue(owner)} and ${describeValue(feature.name)} both give the ${nouns.instance} the property ${describeValue(name)}`,
        );
      propertyOwners.set(name, feature.name);
    }

    Object.assign(attributes, own);
  }

  return {attributes, attributeOwners};
}

function mergeUsageAliases(features: readonly SpriteFeature[], attributeOwners: ReadonlyMap<string, string>, where: string) {
  // a Map: a word such as "constructor" or "__proto__" is a word like any other
  const aliases = new Map<string, string[]>();
  const owners = new Map<string, string>();
  const declaresWord = (name: string, word: string) =>
    features.some(
      (feature) => feature.name === name && feature.usageAliases != null && Object.hasOwn(feature.usageAliases, word),
    );
  for (const feature of features) {
    for (const [word, targets] of Object.entries(feature.usageAliases ?? {})) {
      // a word named like an attribute of its own feature names that attribute and its targets —
      // `texCoords` of AtlasFrame. Another feature may add attributes of its own to such a word, when
      // the feature of the attribute declares it — NineSlice's insets, which setSliceFrame() writes
      // with the frame; named like the attribute of a feature that declares no such word it would steal it
      const attributeOwner = attributeOwners.get(word);
      if (attributeOwner != null && attributeOwner !== feature.name && !declaresWord(attributeOwner, word)) {
        throw new Error(
          `${where}: feature ${describeValue(feature.name)} declares the usage alias ${describeValue(word)}, which is an attribute of feature ${describeValue(attributeOwner)}`,
        );
      }
      const owner = owners.get(word);
      if (owner != null && attributeOwner == null)
        throw new Error(
          `${where}: features ${describeValue(owner)} and ${describeValue(feature.name)} both declare the usage alias ${describeValue(word)}`,
        );
      for (const target of targets) {
        if (!Object.hasOwn(feature.attributes ?? {}, target)) {
          throw new Error(
            `${where}: feature ${describeValue(feature.name)} aliases ${describeValue(word)} to ${describeValue(target)}, which it does not declare`,
          );
        }
      }
      owners.set(word, feature.name);
      aliases.set(word, [...(aliases.get(word) ?? []), ...targets]);
    }
  }
  // Object.fromEntries() writes every word, __proto__ included, as a property of its own
  return Object.freeze(Object.fromEntries([...aliases].map(([word, targets]) => [word, Object.freeze(targets)])));
}

// `createVertexObjectPrototype` copies `Object.entries(methods)`, which skips symbol keys, so the
// hook lives on the basePrototype — and nothing else does, so rule 10 of the descriptor finds nothing
function initializerPrototype(features: readonly SpriteFeature[]): object {
  const initializers = features.flatMap((feature) => (feature.initialize != null ? [feature.initialize] : []));
  return Object.create(Object.prototype, {
    [voInitialize]: {
      value: function initialize(this: object) {
        // an index loop: the hook runs for every sprite createSprite() hands out and allocates nothing
        for (let i = 0; i < initializers.length; i++) initializers[i]!.call(this);
      },
    },
  });
}

function checkLayout(
  description: VertexObjectDescription,
  features: readonly SpriteFeature[],
  attributeOwners: Map<string, string>,
  where: string,
  nouns: MergeNouns,
): void {
  for (const feature of features) {
    if (feature.attributes == null) continue;
    try {
      new VertexObjectDescriptor({attributes: feature.attributes});
    } catch (error) {
      throw new Error(`${where}: feature ${describeValue(feature.name)}: ${(error as Error).message}`, {cause: error});
    }
  }
  try {
    // the descriptor every pool of the kind takes over: built once here, from the very object the
    // kind hands out, so the first pool finds it in the cache
    sharedVertexObjectDescriptor(description);
  } catch (error) {
    const message = (error as Error).message;
    const involved = [...attributeOwners]
      .filter(([attribute]) => message.includes(describeValue(attribute)))
      .map(([attribute, feature]) => `attribute ${describeValue(attribute)} of feature ${describeValue(feature)}`)
      .join(', ');
    throw new Error(`${where}: the features do not fit into one ${nouns.instance} — ${involved}: ${message}`, {cause: error});
  }
}

/** The merge of the features of a kind, frozen all the way down where it is an object of the kind. @internal */
export interface MergedFeatures {
  readonly description: VertexObjectDescription;
  readonly usageAliases: Readonly<Record<string, readonly string[]>>;
  readonly pipeline: SpritePipeline;
}

/**
 * Checks and merges `features` for a kind with the base `base`, or without one: every feature on its
 * own, unique names, `requires`, the pipeline, the declarations, attributes, usage aliases, methods
 * and the layout of the merged description. Throws in the words of `where`. The placement checks and
 * the `checkKind` pass of the kind stay with the caller; its checks of the base and of the pipeline
 * run through `hooks`, at the places the order of checks puts them: `afterFeatures` after every
 * feature has passed on its own, `afterPipeline` once the pipeline stands. `nouns` name the kind and
 * an instance in the messages, a sprite kind and a sprite by default. @internal
 */
export function mergeFeatures(
  features: readonly SpriteFeature[],
  base: SpriteBase | undefined,
  where: string,
  hooks?: {readonly afterFeatures?: () => void; readonly afterPipeline?: (pipeline: SpritePipeline) => void},
  nouns: MergeNouns = SPRITE_NOUNS,
): MergedFeatures {
  for (const feature of features) checkFeature(feature, where);
  hooks?.afterFeatures?.();
  assertFeatureNames(base, features, where, nouns);

  const pipeline = buildSpritePipeline(features, where);
  hooks?.afterPipeline?.(pipeline);
  collectSpriteDeclarations(features, where);

  const {attributes, attributeOwners} = mergeAttributes(features, base, where, nouns);
  const usageAliases = mergeUsageAliases(features, attributeOwners, where);
  // Object.fromEntries() writes every name, __proto__ included, as a property of its own, where
  // Object.assign() onto {} would set the prototype; mergeAttributes() has refused a name two
  // features give
  const methods: Record<string, unknown> = Object.fromEntries(
    features.flatMap((feature) => Object.entries(feature.methods ?? {})),
  );

  // a copy of its own, frozen down to the components of every attribute: the attribute descriptions
  // a feature brings stay that feature's, and nothing written to them afterwards reaches the kind
  const description = deepFreeze(
    cloneVertexObjectDescription({attributes, methods, basePrototype: initializerPrototype(features)}),
  );
  checkLayout(description, features, attributeOwners, where, nouns);

  return {description, usageAliases, pipeline};
}
