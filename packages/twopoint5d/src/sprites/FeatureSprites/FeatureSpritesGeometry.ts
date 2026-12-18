import {describeValue} from '../../utils/describeValue.js';
import {expectDefined} from '../../utils/expectDefined.js';
import {isRecord} from '../../utils/isRecord.js';
import type {VertexAttributeUsageOverrides} from '../../vertex-objects/cloneVertexObjectDescription.js';
import {InstancedVertexObjectGeometry} from '../../vertex-objects/InstancedVertexObjectGeometry.js';
import type {VO} from '../../vertex-objects/types.js';
import type {VertexObjectDescriptor} from '../../vertex-objects/VertexObjectDescriptor.js';
import type {VertexObjectPool} from '../../vertex-objects/VertexObjectPool.js';
import {checkAttributeUsage, descriptionWithUsage} from '../attributeUsage.js';
import {checkSpriteKind, type SpriteKind} from '../defineSprite.js';
import type {SpriteBaseVO} from '../SpriteBase.js';

/** The capacity of a geometry that is given none. */
export const DEFAULT_SPRITE_CAPACITY = 100;

export interface FeatureSpritesGeometryParameters {
  /** How many sprites the geometry holds. Default 100. */
  capacity?: number;
  // no `alias`: the kind brings its usage words, and one set by the caller would replace them
  /**
   * The attributes that take another usage than the kind declares, by attribute name or by a usage
   * word of a feature (`size`, `position`, `texCoords`). A word names every attribute behind it.
   *
   * A geometry built with `attributeUsage` copies the description of the kind and shares its
   * descriptor and the prototype of its sprites with no other geometry.
   */
  attributeUsage?: Omit<VertexAttributeUsageOverrides, 'alias'>;
  /** What `make()` of the base is called with; default: the `defaultArgs` of the base. */
  baseArgs?: readonly unknown[];
}

const WHERE = 'FeatureSpritesGeometry';

// the key under which grown() hands the constructor the descriptor of the geometry it grows from:
// a symbol of this module, which no caller of the public constructor holds
const growthDescriptor = Symbol('growthDescriptor');

interface GrowthParameters extends FeatureSpritesGeometryParameters {
  readonly [growthDescriptor]?: VertexObjectDescriptor;
}

// the form of the parameters, before anything is built: what the pool and the base would read of
// them otherwise throws without a subject, or builds with a part of them left out unseen
function checkParameters(parameters: unknown): GrowthParameters {
  if (typeof parameters === 'number') return {capacity: parameters};
  if (!isRecord(parameters)) {
    throw new TypeError(`${WHERE}: the parameters must be a number or an object, got ${describeValue(parameters)}`);
  }
  const {baseArgs, attributeUsage} = parameters;
  if (baseArgs != null && !Array.isArray(baseArgs)) {
    throw new TypeError(`${WHERE}: baseArgs is a list of arguments, got ${describeValue(baseArgs)}`);
  }
  checkAttributeUsage(attributeUsage, WHERE);
  return parameters as GrowthParameters;
}

/** The instanced geometry of a sprite kind: the base as base geometry, one instance per sprite. */
export class FeatureSpritesGeometry<Api extends object = object> extends InstancedVertexObjectGeometry<Api & VO, SpriteBaseVO> {
  // the constructor hands super() a base description, never a BufferGeometry, so the base pool is always there
  /** The pool of the one base vertex object: the quad or the grid of the base. */
  declare readonly basePool: VertexObjectPool<SpriteBaseVO>;
  /** The pool of the sprites, one instance per sprite. */
  declare readonly instancedPool: VertexObjectPool<Api & VO>;

  /** Marks a `FeatureSpritesGeometry`, as the `is…` flags of three do. */
  readonly isFeatureSpritesGeometry = true;

  /** The sprite kind the geometry is built for. */
  readonly kind: SpriteKind<Api>;

  /**
   * Builds the geometry of `kind` for `capacity` sprites — a number, or `parameters.capacity`, 100
   * without either — and calls `make()` of the base vertex object with `baseArgs`, or with the
   * `defaultArgs` of the base without them.
   *
   * @throws a `TypeError` for a kind that did not come from `defineSprite()`, for parameters that
   *   are neither a number nor an object, for `baseArgs` that are no list, for an `attributeUsage`
   *   that is no object and for a `dynamic`, `stream` or `static` of it that is no list of names,
   *   and an `Error` for a name in `attributeUsage` the kind does not know — each before anything
   *   is built; a `RangeError` of `VertexObjectBuffer` for a capacity that is no whole number of 0
   *   or more.
   */
  constructor(kind: SpriteKind<Api>, parameters: number | FeatureSpritesGeometryParameters = DEFAULT_SPRITE_CAPACITY) {
    checkSpriteKind(kind, WHERE);
    const options = checkParameters(parameters);
    // null counts as not handed in, as it does for attributeUsage
    const {capacity = DEFAULT_SPRITE_CAPACITY, attributeUsage} = options;
    const baseArgs = options.baseArgs ?? kind.base.defaultArgs;

    super(
      options[growthDescriptor] ?? descriptionWithUsage(kind, attributeUsage, WHERE, 'sprite kind'),
      capacity,
      kind.base.description,
    );

    this.kind = kind;
    this.name = 'twopoint5d.FeatureSpritesGeometry';

    // the base pool is new and holds one slot, so createVO() cannot come back empty; expectDefined()
    // states that without leaving a branch no input reaches
    expectDefined(this.basePool.createVO(), 'the base vertex object').make(...baseArgs);
  }

  /**
   * A geometry of `capacity` sprites that takes the sprites of this one over: the same kind, the
   * same descriptor — so the usage of every attribute and the prototype of the handles stay —, the
   * base vertices and the name copied, and every sprite adopted by its pool
   * (`VertexObjectPool#adoptVOs`), handles, values, order and the `onCreateVO` hook of the pool
   * included. This geometry is left with an empty pool. `FeatureSprites` calls it to grow.
   *
   * @internal
   */
  grown(capacity: number): FeatureSpritesGeometry<Api> {
    const parameters: GrowthParameters = {capacity, [growthDescriptor]: this.instancedPool.descriptor};
    const grown = new FeatureSpritesGeometry(this.kind, parameters);
    grown.name = this.name;
    grown.basePool.buffer.copy(this.basePool.buffer);
    grown.instancedPool.adoptVOs(this.instancedPool);
    return grown;
  }
}
