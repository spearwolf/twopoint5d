import {describeValue} from '../utils/describeValue.js';
import {isRecord} from '../utils/isRecord.js';
import {isStringList} from '../utils/isStringList.js';
import {
  cloneVertexObjectDescription,
  type VertexAttributeUsageOverrides,
} from '../vertex-objects/cloneVertexObjectDescription.js';
import type {VertexObjectDescription} from '../vertex-objects/types.js';

/** The `attributeUsage` of a geometry of a kind: no `alias`, since the kind brings its usage words. @internal */
export type AttributeUsage = {readonly [K in keyof Omit<VertexAttributeUsageOverrides, 'alias'>]?: readonly string[]};

/**
 * Throws a `TypeError` in the words of `where` for an `attributeUsage` that is no object, and for a
 * `dynamic`, `stream` or `static` of it that is no list of names. `undefined` and `null` pass. @internal
 */
export function checkAttributeUsage(attributeUsage: unknown, where: string): void {
  if (attributeUsage == null) return;
  if (!isRecord(attributeUsage)) {
    throw new TypeError(`${where}: attributeUsage must be an object, got ${describeValue(attributeUsage)}`);
  }
  for (const usage of ['dynamic', 'stream', 'static'] as const) {
    const names = attributeUsage[usage];
    if (names != null && !isStringList(names)) {
      throw new TypeError(`${where}: attributeUsage.${usage} is a list of names, got ${describeValue(names)}`);
    }
  }
}

/**
 * The instanced description of `kind` with the usage `attributeUsage` asks for, by attribute name or by
 * a usage word of a feature; without one the description of the kind itself, so that a geometry shares
 * the descriptor and the prototype of its handles with every such geometry. `attributeUsage` is checked
 * for its form already (see {@link checkAttributeUsage}). @internal
 *
 * @throws an `Error` in the words of `where` for a name that is neither an attribute nor a usage word
 *   of the kind, which `kindName` names — `sprite kind`
 */
export function descriptionWithUsage(
  kind: {readonly description: VertexObjectDescription; readonly usageAliases: Readonly<Record<string, readonly string[]>>},
  attributeUsage: AttributeUsage | undefined,
  where: string,
  kindName: string,
): VertexObjectDescription {
  if (attributeUsage == null) return kind.description;

  // a set: a usage word may be named like an attribute of its own feature (`texCoords`)
  const known = [...new Set([...Object.keys(kind.description.attributes), ...Object.keys(kind.usageAliases)])];
  for (const name of [...(attributeUsage.dynamic ?? []), ...(attributeUsage.stream ?? []), ...(attributeUsage.static ?? [])]) {
    if (!known.includes(name)) {
      throw new Error(
        `${where}: attributeUsage names ${describeValue(name)}, which is neither an attribute nor a usage word of the ${kindName}; it knows ${known.map(describeValue).join(', ')}`,
      );
    }
  }

  return cloneVertexObjectDescription(kind.description, {
    dynamic: attributeUsage.dynamic?.slice(),
    stream: attributeUsage.stream?.slice(),
    static: attributeUsage.static?.slice(),
    alias: Object.fromEntries(Object.entries(kind.usageAliases).map(([word, targets]) => [word, [...targets]])),
  });
}
