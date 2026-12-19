import {defineMeshKind, type MeshKind} from '../meshes/defineMeshKind.js';
import {instanceAttributeNames} from '../meshes/instanceAttributeNames.js';
import {defineSprite, type SpriteKind} from '../sprites/defineSprite.js';
import {InstancePosition} from '../sprites/features/InstancePosition.js';
import {InstanceScale} from '../sprites/features/InstanceScale.js';
import {Visible} from '../sprites/features/Visible.js';
import {Yaw} from '../sprites/features/Yaw.js';
import {ImpostorSpriteKind} from '../sprites/impostor/impostorKind.js';
import {ImpostorLight} from '../sprites/impostor/ImpostorLight.js';
import {ImpostorScale} from '../sprites/impostor/ImpostorScale.js';
import {ImpostorShadowPass} from '../sprites/impostor/ImpostorShadowPass.js';
import {definePass, type SpritePass} from '../sprites/passes/definePass.js';
import {collectSpriteDeclarations, sizeOfUniformValue} from '../sprites/spriteDeclarations.js';
import {resolvedUniformName} from '../sprites/passes/passUniformNames.js';
import type {SpriteFeature} from '../sprites/SpriteFeature.js';
import {describeValue} from '../utils/describeValue.js';
import {isRecord} from '../utils/isRecord.js';
import type {VertexAttributesType} from '../vertex-objects/types.js';
import {VertexAttributeDescriptor} from '../vertex-objects/VertexAttributeDescriptor.js';
import {VertexObjectPool} from '../vertex-objects/VertexObjectPool.js';
import {FieldNear} from './FieldNear.js';

/** The two kinds of an impostor field and what the field reads off them once. @internal */
export interface ImpostorFieldKinds {
  readonly spriteKind: SpriteKind<object>;
  readonly meshKind: MeshKind<object>;
  /** `ImpostorShadowPass` without `FieldNear` as well: a near object keeps the shadow of its impostor. */
  readonly shadowPass: SpritePass;
  /** The names of the mesh kind's API: own properties of its vertex object prototype chain, `constructor` left out. */
  readonly apiNames: ReadonlySet<string>;
  /** The uniforms the features of the sprite kind declare: the sprite form without its shadow pass. */
  readonly spriteKindUniforms: ReadonlySet<string>;
  /** `spriteKindUniforms` and the uniforms of the shadow pass, as the pass reads them. */
  readonly spriteUniforms: ReadonlySet<string>;
  /** The uniforms the features of the mesh kind declare. */
  readonly meshUniforms: ReadonlySet<string>;
  /** How many numbers each uniform of `spriteUniforms` takes. */
  readonly spriteUniformSizes: ReadonlyMap<string, number>;
  /** How many numbers each uniform of `meshUniforms` takes. */
  readonly meshUniformSizes: ReadonlyMap<string, number>;
}

/** One attribute the hand-over copies from the sprite into the model instance. @internal */
export interface ImpostorFieldCopy {
  readonly sprite: string;
  readonly mesh: string;
  readonly size: number;
}

const WHERE = 'new ImpostorField()';

const IMPOSTOR_FEATURES = ImpostorSpriteKind.features.filter((feature) => feature !== ImpostorLight);
const OWN_NAMES = new Set([InstancePosition, Yaw, InstanceScale, ImpostorScale, Visible, FieldNear].map(({name}) => name));

const SPRITE_FEATURE_DATA = ['attributes', 'methods', 'initialize', 'usageAliases'] as const;
const SPRITE_FEATURE_SLOTS = [
  'frame',
  'frameStage',
  'local',
  'placement',
  'mesh',
  'uv',
  'colorSource',
  'emissionSource',
  'emission',
] as const;
const LIGHT_ONLY = 'spriteFeatures light the impostor: a colour stage, its uniforms and textures';

const listOf = (value: unknown, name: string): readonly SpriteFeature[] => {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw new TypeError(`${WHERE}: ${name} must be a list of features, got ${describeValue(value)}`);
  return value;
};

const buildOn = <K>(form: string, build: () => K): K => {
  try {
    return build();
  } catch (cause) {
    throw new Error(`${WHERE}: the features cannot run on the ${form} — ${(cause as Error).message}`, {cause});
  }
};

const sizeOf = (name: string, attribute: VertexAttributesType[string]): number =>
  new VertexAttributeDescriptor(name, attribute).size;

const uniformsOf = (features: readonly SpriteFeature[], into: Set<string>, rename: (name: string) => string = (name) => name) => {
  for (const feature of features) for (const name of Object.keys(feature.uniforms ?? {})) into.add(rename(name));
  return into;
};

/**
 * The sprite kind and the mesh kind of an impostor field, from the features listed once for both and the
 * light of the impostor: the sprite kind lists the impostor features of `ImpostorSpriteKind`,
 * `spriteFeatures` in the place of `ImpostorLight`, then `features`, `Visible` and `FieldNear`; the mesh
 * kind `InstancePosition`, `Yaw`, `InstanceScale`, `features` and `Visible`. Either list may be left out.
 * Refuses, before it builds anything, lists that are none, a feature of `features` the field lists itself,
 * a sprite feature that brings data or fills a slot but `color`; then features either kind refuses, naming
 * the form, with the refusal as `cause`; and a mesh attribute the sprite kind lacks or holds at another
 * size, which a copy from the sprite could not fill. @internal
 *
 * @throws a `TypeError` for the lists and the features refused before the build, an `Error` for the rest
 */
export function impostorFieldKinds(
  features: readonly SpriteFeature[] | undefined,
  spriteFeatures: readonly SpriteFeature[] | undefined,
): ImpostorFieldKinds {
  const shared = listOf(features, 'features');
  const light = listOf(spriteFeatures, 'spriteFeatures');

  for (const feature of shared) {
    if (isRecord(feature) && OWN_NAMES.has(feature.name)) {
      throw new TypeError(`${WHERE}: feature ${describeValue(feature.name)} is the field's own — leave it out of features`);
    }
  }
  light.forEach((feature, index) => {
    if (!isRecord(feature)) return;
    const data = SPRITE_FEATURE_DATA.find((key) => feature[key] != null);
    const slot = SPRITE_FEATURE_SLOTS.find((key) => feature[key] != null);
    const what = data != null ? `brings ${data}` : slot != null ? `fills the ${slot} slot` : undefined;
    if (what != null) {
      throw new TypeError(`${WHERE}: spriteFeatures[${index}] ${describeValue(feature.name)} ${what} — ${LIGHT_ONLY}`);
    }
  });

  const meshKind = buildOn('model', () => defineMeshKind({features: [InstancePosition, Yaw, InstanceScale, ...shared, Visible]}));
  const spriteKind = buildOn('impostor', () =>
    defineSprite({
      base: ImpostorSpriteKind.base,
      features: [...IMPOSTOR_FEATURES, ...(light.length > 0 ? light : [ImpostorLight]), ...shared, Visible, FieldNear],
    }),
  );

  const spriteAttributes = spriteKind.description.attributes;
  for (const [name, attribute] of Object.entries(meshKind.description.attributes)) {
    const meshSize = sizeOf(name, attribute);
    const spriteSize = Object.hasOwn(spriteAttributes, name) ? sizeOf(name, spriteAttributes[name]!) : undefined;
    if (spriteSize !== meshSize) {
      throw new Error(
        `${WHERE}: the model holds the attribute ${describeValue(name)} at size ${meshSize}, the impostor ${spriteSize == null ? 'lacks it' : `at size ${spriteSize}`}`,
      );
    }
  }

  const apiNames = new Set<string>();
  const pool = new VertexObjectPool(meshKind.description, 1);
  for (let proto: object | null = pool.descriptor.voPrototype; proto != null && proto !== Object.prototype; ) {
    for (const name of Object.getOwnPropertyNames(proto)) apiNames.add(name);
    proto = Object.getPrototypeOf(proto);
  }
  apiNames.delete('constructor');
  pool.dispose();

  const shadowPass = definePass({...ImpostorShadowPass, without: [...ImpostorShadowPass.without!, 'fieldNear']});

  const spriteKindUniforms = uniformsOf(spriteKind.features, new Set());
  const sizesOf = (features: readonly SpriteFeature[], into = new Map<string, number>(), rename = (name: string) => name) => {
    for (const [name, {value}] of collectSpriteDeclarations(features, WHERE).uniforms)
      into.set(rename(name), sizeOfUniformValue(value));
    return into;
  };
  return Object.freeze({
    spriteKind,
    meshKind,
    shadowPass,
    apiNames,
    spriteKindUniforms,
    spriteUniforms: uniformsOf(shadowPass.features, new Set(spriteKindUniforms), (name) => resolvedUniformName(shadowPass, name)),
    meshUniforms: uniformsOf(meshKind.features, new Set()),
    spriteUniformSizes: sizesOf(shadowPass.features, sizesOf(spriteKind.features), (name) =>
      resolvedUniformName(shadowPass, name),
    ),
    meshUniformSizes: sizesOf(meshKind.features),
  });
}

/**
 * What the hand-over copies, per species: every instance attribute of the mesh kind, from the sprite
 * attribute of its name to the geometry name the mesh kind stores it under over parts whose geometry holds
 * `baseAttributeNames` — `color` of `Tint` lands in `instance_color` over a model with vertex colours.
 * @internal
 */
export function copyPlan(kinds: ImpostorFieldKinds, baseAttributeNames: ReadonlySet<string>): readonly ImpostorFieldCopy[] {
  const {description, features} = kinds.meshKind;
  const {renamed} = instanceAttributeNames(description, features, baseAttributeNames, 'ImpostorField#addSpecies()');
  return Object.entries(description.attributes).map(([name, attribute]) => ({
    sprite: name,
    mesh: renamed.get(name) ?? name,
    size: sizeOf(name, attribute),
  }));
}
