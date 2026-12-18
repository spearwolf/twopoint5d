import type {SpriteFeature} from '../sprites/SpriteFeature.js';
import {describeValue} from '../utils/describeValue.js';
import {expectDefined} from '../utils/expectDefined.js';
import type {VertexAttributesType, VertexObjectDescription} from '../vertex-objects/types.js';
import {VertexAttributeDescriptor} from '../vertex-objects/VertexAttributeDescriptor.js';
import {vertexObjectPropertyNames} from '../vertex-objects/vertexObjectPropertyNames.js';

const propertyNamesOf = (name: string, attribute: VertexAttributesType[string], vertexCount: number): string =>
  vertexObjectPropertyNames([new VertexAttributeDescriptor(name, attribute)], vertexCount, undefined)
    .map((property) => property.name)
    .join();

// every attribute of a merged description comes from one feature of the kind
const ownerOf = (features: readonly SpriteFeature[], name: string): string =>
  expectDefined(
    features.find((feature) => feature.attributes != null && Object.hasOwn(feature.attributes, name)),
    `the feature of the attribute ${describeValue(name)}`,
  ).name;

/**
 * The instanced description of a mesh kind over base geometries that hold `baseAttributeNames`: an
 * instance attribute a base attribute is named like is stored as `instance_<name>`, so that both reach
 * the geometry — the vertex colours of a model and the `color` of `Tint`. `resolve()` answers the
 * geometry name of an attribute a stage names: the instance attribute where a feature holds one of
 * that name, the base attribute otherwise, `undefined` for a name neither holds. `renamed` holds the
 * geometry name of every attribute stored under a name of its own, by feature name. Without a clash the
 * description is the one handed in. @internal
 *
 * @throws an `Error` in the words of `where`, naming the feature, for a clash whose rename would change
 *   the properties of the instance handle — an attribute of one value under its own name, or one whose
 *   `get…()` and `set…()` take their names from it — and for one whose new name a base attribute or an
 *   attribute of the kind holds already, naming both
 */
export function instanceAttributeNames(
  description: VertexObjectDescription,
  features: readonly SpriteFeature[],
  baseAttributeNames: ReadonlySet<string>,
  where: string,
): {
  readonly description: VertexObjectDescription;
  readonly resolve: (featureName: string) => string | undefined;
  readonly renamed: ReadonlyMap<string, string>;
} {
  const renamed = new Map<string, string>();
  // without a prototype, as the merged attributes of a kind: an attribute named __proto__ is a key of its own
  const attributes: VertexAttributesType = Object.create(null);
  const vertexCount = description.vertexCount ?? 1;

  // in the order of the description, so that the handle defines its properties in the same order
  for (const [name, attribute] of Object.entries(description.attributes)) {
    if (!baseAttributeNames.has(name)) {
      attributes[name] = attribute;
      continue;
    }
    const geometryName = `instance_${name}`;
    const clash = `${where}: feature ${describeValue(ownerOf(features, name))} names its attribute ${describeValue(name)} as the base geometry names one`;
    if (propertyNamesOf(geometryName, attribute, vertexCount) !== propertyNamesOf(name, attribute, vertexCount)) {
      throw new Error(
        `${clash}, and renaming it would change the properties of the instance — rename the attribute of the feature`,
      );
    }
    if (baseAttributeNames.has(geometryName)) {
      throw new Error(
        `${clash}, and the base geometry names one ${describeValue(geometryName)} as well, the name it would be stored under — rename the attribute of the feature`,
      );
    }
    if (Object.hasOwn(description.attributes, geometryName)) {
      throw new Error(
        `${clash}, and feature ${describeValue(ownerOf(features, geometryName))} names one ${describeValue(geometryName)}, the name it would be stored under — rename one of the two`,
      );
    }
    renamed.set(name, geometryName);
    attributes[geometryName] = attribute;
  }

  return {
    description: renamed.size === 0 ? description : {...description, attributes},
    resolve: (name) =>
      renamed.get(name) ?? (Object.hasOwn(description.attributes, name) || baseAttributeNames.has(name) ? name : undefined),
    renamed,
  };
}
