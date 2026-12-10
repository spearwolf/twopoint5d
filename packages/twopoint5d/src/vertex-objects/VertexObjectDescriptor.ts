import {assertWholeNumber} from '../utils/assertWholeNumber.js';
import {describeValue} from '../utils/describeValue.js';
import {VertexAttributeDescriptor} from './VertexAttributeDescriptor.js';
import {cloneVertexObjectDescription} from './cloneVertexObjectDescription.js';
import {VERTEX_ATTRIBUTE_DATA_TYPES} from './createTypedArray.js';
import type {
  FrozenVertexObjectDescription,
  VAComponentsDescription,
  VertexAttributeDataType,
  VertexObjectDescription,
} from './types.js';
import {vertexObjectPropertyNames} from './vertexObjectPropertyNames.js';

const isPositiveInteger = (value: number) => Number.isInteger(value) && value >= 1;

// three takes the vertex format of an attribute of one value from a table that knows the 32-bit
// types alone (the table `typeArraysToVertexFormatPrefixForItemSize1` that
// `WebGPUAttributeUtils#_getVertexFormat()` reads for one value) — which is why an 8- or 16-bit
// integer of one value is laid out in 32 bits (`VertexAttributeDescriptor#dataType`) — and the
// format of a larger one from the typed array and `normalized` (`typedArraysToVertexFormatPrefix`
// for more) — `threeVertexLayout.spec.ts` holds it. WebGPU itself has no format for 64-bit values,
// none that normalizes 32-bit integers or floats, and none of more than four values.
// `Uint8ClampedArray` is in none of the tables.
const typesWithoutVertexFormat: ReadonlySet<VertexAttributeDataType> = new Set(['float64', 'uint8clamped']);
const normalizableTypes: ReadonlySet<VertexAttributeDataType> = new Set(['int8', 'uint8', 'int16', 'uint16']);

const noIndices: readonly number[] = Object.freeze([]);

// Freezes what a description is made of: the description, its attributes and their components, the
// indices and the `methods` object. `basePrototype` and the functions in `methods` stay as they
// are — they are behaviour the description shares with whoever wrote it, not structure the
// descriptor owns, and a frozen `Sprite.prototype` would take that class away from its author.
const freezeDescription = (description: VertexObjectDescription): void => {
  for (const attribute of Object.values(description.attributes)) {
    const {components} = attribute as Partial<VAComponentsDescription>;
    if (components != null) Object.freeze(components);
    Object.freeze(attribute);
  }
  if (description.indices != null) Object.freeze(description.indices);
  if (description.methods != null) Object.freeze(description.methods);
  Object.freeze(description.attributes);
  Object.freeze(description);
};

/**
 * The checked description of a vertex object: which attributes it has, and how many vertices and
 * indices. It sits below both layers, the one that works on buffer indices and the one that hands
 * out typed objects.
 */
export class VertexObjectDescriptor {
  /**
   * This descriptor's own copy of the description it was built from. Changing the object the
   * constructor was handed does not change this one, and so does nothing to this descriptor.
   *
   * The copy is frozen, down to the `indices`, the `attributes` record, every attribute
   * description in it and the `components` of each: a write throws a `TypeError` instead of
   * changing what the constructor has checked, and {@link FrozenVertexObjectDescription} says so
   * in the type as well. The `basePrototype` and the functions of `methods` are the exception —
   * they belong to whoever wrote them.
   */
  readonly description: FrozenVertexObjectDescription;

  readonly #attributes: Map<string, VertexAttributeDescriptor> = new Map();
  readonly #bufferNames: Set<string> = new Set();
  readonly #propertyOrigins = new Map<string, string>();
  readonly #attributeNames: readonly string[];
  readonly #indices: readonly number[];

  /** The descriptor of each attribute, keyed by the name the geometry gives it. */
  get attributes(): ReadonlyMap<string, VertexAttributeDescriptor> {
    return this.#attributes;
  }

  /** The names of the buffers the attributes of this descriptor are laid out in. */
  get bufferNames(): ReadonlySet<string> {
    return this.#bufferNames;
  }

  #voPrototype?: object;

  /**
   * The prototype every vertex object of this descriptor is created from. The first
   * `VertexObjectBuffer` built on this descriptor builds it and assigns it here; before
   * that there is none, and the declared type says otherwise because every caller reaches this
   * through a buffer that has already built it.
   *
   * It is read through an accessor rather than held in a field so that it stays off the
   * enumerable surface of the descriptor. The attribute accessors on that prototype read
   * through a buffer the prototype itself does not have, so anything that walks a descriptor
   * property by property — a test runner rendering a failed assertion, for one — would die on
   * the first of them instead of showing what it set out to show.
   */
  get voPrototype(): object {
    return this.#voPrototype!;
  }

  /**
   * Written once, by the first `VertexObjectBuffer` built on this descriptor; a second write
   * throws and leaves the first prototype in place.
   *
   * @internal
   */
  set voPrototype(prototype: object) {
    if (this.#voPrototype !== undefined) {
      throw new Error(
        'VertexObjectDescriptor: voPrototype is written once, by the first VertexObjectBuffer built on this descriptor, and this descriptor has one already',
      );
    }
    this.#voPrototype = prototype;
  }

  /**
   * Reads the description and checks that its layout can hold it. The first rule that fails
   * throws:
   *
   * 1. `vertexCount`, when given, is a whole number of 1 or more (`RangeError`)
   * 2. every attribute that declares a `type` declares one of the `VertexAttributeDataType`s, and
   *    one that declares a `usage` declares `'static'`, `'dynamic'` or `'stream'` (`TypeError`)
   * 3. every attribute declares a `size` or `components`, and its size is a whole number of 1 or
   *    more: the `size` it declares or, without one, the number of its `components` (`RangeError`)
   * 4. an attribute that declares both `size` and `components` has no more components than its
   *    size; fewer pad the attribute to its size (`RangeError`)
   * 5. every attribute holds at most 4 values per vertex (`RangeError`)
   * 6. every attribute has a WebGPU vertex format: its type is neither `'float64'` nor
   *    `'uint8clamped'`; `normalized` only on `'int8'`, `'uint8'`, `'int16'` or `'uint16'` and with
   *    at least 2 values; `'float16'` with at least 2 values (`TypeError`)
   * 7. the attributes that name the same buffer agree on `type`, `normalized` and `usage`
   *    (`TypeError`); the `type` compared is the one an attribute is laid out in — an 8- or 16-bit
   *    integer of one value without `normalized` is laid out in 32 bits
   * 8. every index is an integer in `0` … `vertexCount - 1` (`RangeError`)
   * 9. no two attributes, components or methods give the vertex object the same property name
   *    (`Error`)
   * 10. no property name of the vertex object appears on the `basePrototype`, neither as an own
   *     property nor inherited from a prototype below `Object.prototype` (`Error`)
   *
   * @throws when the description breaks one of the rules above; the message names the rule,
   * the attribute where there is one, and the value received. For the rules 5 to 7 it names the
   * attribute and its buffer
   */
  constructor(description: VertexObjectDescription) {
    // the copy is what keeps the checks below true for the life of this descriptor: a later
    // change to the description handed in here does not reach it. It is frozen before it is
    // assigned, so freezeDescription() still works on an object it is allowed to write to
    const ownDescription = cloneVertexObjectDescription(description);
    freezeDescription(ownDescription);
    this.description = ownDescription;
    Object.entries(this.description.attributes).forEach(([attrName, attrDesc]) => {
      const descriptor = new VertexAttributeDescriptor(attrName, attrDesc);
      this.#attributes.set(attrName, descriptor);
      this.#bufferNames.add(descriptor.bufferName);
    });
    this.#attributeNames = Object.freeze(Array.from(this.#attributes.keys()));
    this.#indices = this.description.indices ?? noIndices;
    this.#validate();
  }

  // a malformed description would otherwise show up frames later as wrong pixels, far from here
  #validate(): void {
    const {vertexCount} = this.description;
    if (vertexCount != null) assertWholeNumber(vertexCount, 'VertexObjectDescriptor', 'vertexCount', 1);

    for (const attr of this.attributes.values()) {
      // the raw description, because the descriptor answers `'float32'` and `'static'` for a field
      // left out, and builds the default buffer name from what it reads here
      const raw = this.description.attributes[attr.name] as {type?: unknown; usage?: unknown};
      if (raw.type !== undefined && !(VERTEX_ATTRIBUTE_DATA_TYPES as readonly unknown[]).includes(raw.type)) {
        throw new TypeError(
          `VertexObjectDescriptor: attribute ${describeValue(attr.name)} has the type ${describeValue(raw.type)}, which is none of ${VERTEX_ATTRIBUTE_DATA_TYPES.join(', ')}`,
        );
      }
      if (raw.usage !== undefined && raw.usage !== 'static' && raw.usage !== 'dynamic' && raw.usage !== 'stream') {
        throw new TypeError(
          `VertexObjectDescriptor: attribute ${describeValue(attr.name)} has the usage ${describeValue(raw.usage)}, which is none of static, dynamic and stream`,
        );
      }
    }

    for (const attr of this.attributes.values()) {
      // the raw description, because the descriptor's own `size` getter already falls back to 1
      // for an attribute that declares neither — a fallback this descriptor does not allow
      const raw = this.description.attributes[attr.name] as {size?: number; components?: readonly string[]};
      if (raw.size == null && raw.components == null) {
        throw new RangeError(
          `VertexObjectDescriptor: attribute ${describeValue(attr.name)} declares neither a size nor components`,
        );
      }
      if (!isPositiveInteger(attr.size)) {
        throw new RangeError(
          `VertexObjectDescriptor: attribute ${describeValue(attr.name)} needs a size of at least 1 (a positive integer size or at least one component), got ${describeValue(attr.size)}`,
        );
      }
    }
    for (const attr of this.attributes.values()) {
      // the raw description, because the descriptor answers `size` from either field
      const raw = this.description.attributes[attr.name] as {size?: number; components?: readonly string[]};
      if (raw.size != null && raw.components != null && raw.components.length > raw.size) {
        throw new RangeError(
          `VertexObjectDescriptor: attribute ${describeValue(attr.name)} declares ${raw.components.length} components for a size of ${raw.size}`,
        );
      }
    }

    this.#checkVertexFormats();

    this.indices.forEach((index, position) => {
      if (!Number.isInteger(index) || index < 0 || index >= this.vertexCount) {
        throw new RangeError(
          `VertexObjectDescriptor: index ${describeValue(index)} at position ${position} must be an integer in 0 … ${this.vertexCount - 1}`,
        );
      }
    });

    for (const {name, origin} of vertexObjectPropertyNames(this.attributes.values(), this.vertexCount, this.methods)) {
      const first = this.#propertyOrigins.get(name);
      if (first != null) {
        throw new Error(
          `VertexObjectDescriptor: the vertex object property ${describeValue(name)} comes from both ${first} and ${origin}`,
        );
      }
      this.#propertyOrigins.set(name, origin);
    }

    this.checkBasePrototype();
  }

  #checkVertexFormats(): void {
    for (const attr of this.attributes.values()) {
      if (attr.size > 4) {
        throw new RangeError(
          `VertexObjectDescriptor: attribute ${describeValue(attr.name)} in buffer ${describeValue(attr.bufferName)} has a size of ${attr.size}, and a WebGPU vertex format holds at most 4 values`,
        );
      }
    }

    for (const attr of this.attributes.values()) {
      const where = `attribute ${describeValue(attr.name)} in buffer ${describeValue(attr.bufferName)}`;
      const {dataType, size} = attr;
      if (typesWithoutVertexFormat.has(dataType)) {
        throw new TypeError(`VertexObjectDescriptor: ${where} is of type ${dataType}, for which WebGPU has no vertex format`);
      }
      if (attr.normalizedData && !normalizableTypes.has(dataType)) {
        throw new TypeError(
          `VertexObjectDescriptor: ${where} is normalized and of type ${dataType}; WebGPU normalizes int8, uint8, int16 and uint16 only`,
        );
      }
      if (attr.normalizedData && size === 1) {
        throw new TypeError(
          `VertexObjectDescriptor: ${where} is normalized with a size of 1; three builds no normalized vertex format of one value, so it needs a size of 2 to 4`,
        );
      }
      if (dataType === 'float16' && size === 1) {
        throw new TypeError(
          `VertexObjectDescriptor: ${where} is of type float16 with a size of 1; three builds no float16 vertex format of one value, so it needs a size of 2 to 4`,
        );
      }
    }

    // the buffer takes the element type and the draw usage of its first attribute (see the
    // constructor of `VertexObjectBuffer`), and the geometry hands a buffer of 8- or 16-bit
    // integers to three by the `normalized` of its first attribute (`initializeAttributes.ts`) —
    // an attribute that differs would end up as another type without a word. The type compared is
    // the one the attribute is laid out in, and the message names the declared one beside it. The
    // default `bufferName` tells the buffers apart by exactly these three, so a default layout
    // never breaks the rule
    const summary = (a: VertexAttributeDescriptor) => {
      const declared = this.description.attributes[a.name]!.type ?? 'float32';
      const type = declared === a.dataType ? declared : `${declared} laid out as ${a.dataType}`;
      return `${type}${a.normalizedData ? ' normalized' : ''}, ${a.usageType}`;
    };
    const firstOfBuffer = new Map<string, VertexAttributeDescriptor>();
    for (const attr of this.attributes.values()) {
      const first = firstOfBuffer.get(attr.bufferName);
      if (first == null) {
        firstOfBuffer.set(attr.bufferName, attr);
      } else if (
        attr.dataType !== first.dataType ||
        attr.normalizedData !== first.normalizedData ||
        attr.usageType !== first.usageType
      ) {
        throw new TypeError(
          `VertexObjectDescriptor: buffer ${describeValue(attr.bufferName)} holds attribute ${describeValue(first.name)} (${summary(first)}) and attribute ${describeValue(attr.name)} (${summary(attr)}); every attribute of a buffer has to agree on type, normalized and usage`,
        );
      }
    }
  }

  /**
   * Throws when a property name of the vertex object appears on the `basePrototype`, as an
   * own property or inherited from a prototype below `Object.prototype` — rule 10 of the
   * constructor. A pool built on a descriptor that exists already calls it again: a `basePrototype`
   * is behaviour its author may extend after the first pool, and a generated accessor would shadow
   * what was added there.
   *
   * @throws an `Error` that names the property, where it comes from, and the basePrototype
   *
   * @internal
   */
  checkBasePrototype(): void {
    const {basePrototype} = this.description;
    if (basePrototype != null) {
      // `Object.prototype` is where the chain stops: a description without a basePrototype builds
      // its vertex objects on it and covers `toString` and its siblings anyway, so counting those
      // names here would turn away descriptions that never had a problem
      let proto: object | null = basePrototype;
      while (proto != null && proto !== Object.prototype) {
        // only own names per step, and no symbols — a generated accessor always carries a string
        for (const name of Object.getOwnPropertyNames(proto)) {
          const origin = this.#propertyOrigins.get(name);
          if (origin != null) {
            throw new Error(
              `VertexObjectDescriptor: the vertex object property ${describeValue(name)} from ${origin} would shadow a property of the basePrototype`,
            );
          }
        }
        proto = Object.getPrototypeOf(proto) as object | null;
      }
    }
  }

  /** The prototype the generated accessors are placed on; the one the description names, not a copy of it. */
  get basePrototype(): object | null | undefined {
    return this.description.basePrototype;
  }

  /** The functions that become properties of every vertex object; the object is frozen, the functions in it are not. */
  get methods(): object | null | undefined {
    return this.description.methods;
  }

  /** Returns `vertexCount` or `1` */
  get vertexCount(): number {
    return this.description.vertexCount ?? 1;
  }

  get hasIndices(): boolean {
    return this.#indices.length > 0;
  }

  /** The draw order of the vertices of one vertex object; empty without `indices`. The same frozen array on every read. */
  get indices(): readonly number[] {
    return this.#indices;
  }

  /** The attribute names in the order the description declares them. The same frozen array on every read. */
  get attributeNames(): readonly string[] {
    return this.#attributeNames;
  }

  getAttribute(name: string): VertexAttributeDescriptor | undefined {
    return this.attributes.get(name);
  }
}
