import type {BufferAttribute, DynamicDrawUsage, InterleavedBuffer, StaticDrawUsage, StreamDrawUsage} from 'three/webgpu';
import type {VertexObjectBuffer} from './VertexObjectBuffer.js';
import type {voBuffer, voIndex} from './constants.js';

/**
 * The typed arrays a vertex object buffer stores its values in — one per
 * {@link VertexAttributeDataType}, which names the same set of element types.
 *
 * It names `Float16Array`: a TypeScript project that checks the declarations of this package —
 * without `skipLibCheck` — needs it in its `lib`, through `ES2025` or later or through
 * `ESNext.Float16` beside an older one; otherwise the check fails with
 * `Cannot find name 'Float16Array'`.
 */
export type TypedArray =
  | Float64Array
  | Float32Array
  | Float16Array
  | Uint32Array
  | Int32Array
  | Uint16Array
  | Int16Array
  | Uint8ClampedArray
  | Uint8Array
  | Int8Array;

/**
 * The element type of the buffer an attribute is stored in, named as the typed array that holds it:
 * `'float32'` is a `Float32Array`. `'float64'` and `'uint8clamped'` have no WebGPU vertex format,
 * and a `VertexObjectDescriptor` refuses an attribute of either.
 */
export type VertexAttributeDataType =
  | 'float64'
  | 'float32'
  | 'float16'
  | 'uint32'
  | 'int32'
  | 'uint16'
  | 'int16'
  | 'uint8clamped'
  | 'uint8'
  | 'int8';

/**
 * How often the values of an attribute change: `'static'` for values written once, `'dynamic'` and
 * `'stream'` for values rewritten over the life of the pool. It becomes the draw usage of the
 * buffer that holds the attribute.
 */
export type VertexAttributeUsageType = 'static' | 'dynamic' | 'stream';

/** Selects which buffers a geometry uploads to the GPU, keyed by the usage type of their attributes. */
export type TouchBuffersType = {[Type in VertexAttributeUsageType]?: boolean};

/** Selects buffers of an instanced geometry by usage type, one half of the geometry at a time. */
export type TouchInstancedBuffersType = {
  base?: TouchBuffersType;
  instanced?: TouchBuffersType;
};

/**
 * What every attribute description states about how its values are stored, whichever way it gives
 * its size. {@link VAComponentsDescription} and {@link VASizeDescription} extend it by that one
 * way each.
 */
export interface VADescription {
  /**
   * The element type of the buffer this attribute is stored in. Defaults to `'float32'`.
   *
   * An attribute of an 8- or 16-bit type or of `'float16'` takes a whole number of 4 bytes per
   * vertex in its buffer: one whose values do not end on a 4-byte boundary gets padding elements
   * behind them — `'uint8'` with `size: 3` takes 4 elements, `'float16'` with `size: 3` as well.
   * No accessor reads or writes the padding, and `toBuffersData()` carries it along; the gpu asks
   * for every attribute of a vertex buffer on a 4-byte boundary.
   *
   * An attribute of `'int8'` or `'int16'` with a single value and without `normalized` is laid out
   * as `'int32'`, one of `'uint8'` or `'uint16'` as `'uint32'`: three builds no vertex format of
   * one value for these types. Its buffer, its buffers data and the arrays its getter answers take
   * the 32-bit type, and it holds every value that type holds. The gpu reads the arrays of the pool
   * as they are laid out — nothing is copied or widened on the way.
   *
   * The descriptor refuses an attribute of `'float64'` or `'uint8clamped'`, of `'float16'` with a
   * single value, and one that holds more than four values per vertex: WebGPU has no vertex
   * format for them. It does so when it is built, with a message that names the attribute and
   * its buffer.
   */
  type?: VertexAttributeDataType;
  /**
   * Whether the gpu maps the stored integers onto `0` … `1` (`-1` … `1` for a signed type)
   * when it reads this attribute, instead of taking each value as the number it is. Only an
   * attribute of `'int8'`, `'uint8'`, `'int16'` or `'uint16'` with 2 to 4 values takes it: WebGPU
   * normalizes no other type, and three builds no normalized format of one value. The descriptor
   * refuses it anywhere else. Defaults to `false`.
   */
  normalized?: boolean;
  /**
   * How often the values of this attribute are expected to change. It becomes the draw usage
   * of the buffer and, unless `autoTouch` says otherwise, decides whether that buffer is
   * uploaded on every `update()`. Defaults to `'static'`.
   */
  usage?: VertexAttributeUsageType;
  /**
   * Whether the geometry uploads this attribute's buffer to the GPU on every `update()`,
   * regardless of whether any of its values changed. Defaults to `false` for `usage: 'static'`
   * and `true` for `'dynamic'`/`'stream'` (see `VertexAttributeDescriptor#autoTouch`).
   *
   * The generated property setters mark nothing when they write a value. With `autoTouch`, every
   * `update()` uploads every object in use of this attribute's buffer, whether or not a value
   * actually changed — for a large, mostly static pool with a few dynamic attributes, that is a
   * full upload of those buffers 60 times a second.
   *
   * Without `autoTouch` — for `usage: 'dynamic'` or `'stream'`, set `autoTouch: false` explicitly —
   * say what was written, in one of two ways: `pool.touchVO(vo, 'attr')` for every vertex object
   * that was written, and only those objects are uploaded; or `geometry.touch('attr')` (also
   * `touchAttributes()`/`touchBuffers()`), and the next `update()` uploads every object in use.
   */
  autoTouch?: boolean;
  /**
   * The buffer that holds the values of this attribute. Defaults to
   * `` `${usage}_${type}${normalized ? 'N' : ''}` ``, so attributes that agree on all three end
   * up together by themselves. Every attribute that names the same buffer shares one
   * interleaved buffer with the others, which is one gpu upload for all of them instead of one
   * each — name a buffer to group attributes that are written in the same breath. The attributes
   * that name one buffer have to agree on `type`, `normalized` and `usage`; the descriptor refuses
   * a description where they do not.
   */
  bufferName?: string;
}

/** An attribute description that gives its size by naming each of its elements. */
export interface VAComponentsDescription extends VADescription {
  /**
   * One name per element of the attribute, which is one of the two ways to give an attribute
   * its size: as many elements as there are names here.
   *
   * Every name becomes a property of the vertex object that reads and writes that one element,
   * and with a `vertexCount` above 1 each of them carries the vertex index: `components:
   * ['x', 'y']` and `vertexCount: 4` give a vertex object `x0` … `x3` and `y0` … `y3`.
   */
  components: string[];
}

/** An attribute description that gives its size as a number of elements. */
export interface VASizeDescription extends VADescription {
  /**
   * How many elements the attribute holds per vertex, which is the other way to give an
   * attribute its size — the one for elements that need no names of their own.
   *
   * A description may declare `components` as well, and then names at most `size` of them;
   * fewer leave the rest of the attribute without a name of its own, and the attribute keeps
   * the size declared here.
   */
  size: number;
}

/**
 * The names of the two methods a vertex object gets for an attribute that holds more than one
 * value — `size` above 1, `vertexCount` above 1, or both. An attribute of a single value on a
 * single vertex becomes a property of the attribute's own name instead, and these two names
 * are then unused.
 */
export interface VertexAttributeMethods {
  /**
   * The name of the method that reads every value of this attribute at once, called with the
   * signatures of {@link VOAttrGetter}.
   *
   * The key itself decides, not only its value: a description *without* this key gets the
   * default name — `get` plus the attribute name in PascalCase — while a description that
   * *carries* the key with a falsy value (`false`, `undefined` or `null`) gets no getter at
   * all. A string names it. `{getter: undefined}` is therefore not the same as an object
   * without a `getter`; see `VertexAttributeDescriptor#getterName`.
   */
  getter?: string | boolean;
  /**
   * The name of the method that writes every value of this attribute at once, called with the
   * signature of {@link VOAttrSetter}. The key decides the same way `getter` does: absent gives
   * the default name — `set` plus the attribute name in PascalCase — present and falsy gives no
   * setter, a string names it. See `VertexAttributeDescriptor#setterName`.
   */
  setter?: string | boolean;
}

/** A {@link VAComponentsDescription} together with the names of its getter and setter. */
export type VAComponentsType = VAComponentsDescription & VertexAttributeMethods;
/** A {@link VASizeDescription} together with the names of its getter and setter. */
export type VASizeType = VASizeDescription & VertexAttributeMethods;

/** One attribute of a {@link VertexObjectDescription}, sized either by `components` or by `size`. */
export type VertexAttributeDescription = VAComponentsType | VASizeType;
/** The attributes of a {@link VertexObjectDescription}, keyed by the name the geometry gives them. */
export type VertexAttributesType = Record<string, VertexAttributeDescription>;

/**
 * What a vertex object is made of: its attributes, how many vertices it has and how they are
 * drawn, and the behaviour it carries. A `VertexObjectDescriptor` checks it once, and every
 * pool and geometry is built from that descriptor.
 */
export interface VertexObjectDescription {
  /** How many vertices one vertex object is made of. Defaults to `1`. */
  vertexCount?: number;
  /**
   * The draw order of the vertices of one vertex object, as indices into the object's own
   * vertices — integers in `0` … `vertexCount - 1`. Every object of a pool is drawn by this one
   * list; the geometry repeats it per object with the offsets applied.
   */
  indices?: number[];
  /** The attributes of a vertex object, keyed by the name the geometry gives them. */
  attributes: VertexAttributesType;
  /**
   * The prototype the generated accessors of a vertex object are placed on, which is how
   * methods and accessors of your own reach a vertex object.
   *
   * No name a generated accessor takes may appear on it, neither as an own property nor
   * inherited from a prototype below `Object.prototype`: the descriptor refuses such a
   * description rather than let the accessor shadow that property in silence. So does every pool
   * built on a descriptor that exists already — handed in, or taken over from an earlier pool of
   * the same description — which checks it again.
   *
   * A method under the key `voInitialize` on this prototype is the hook that fills every slot
   * `VertexObjectPool#createVO()` hands out; `voInitialize` says when it runs and when it does
   * not.
   */
  basePrototype?: object | null | undefined;
  /**
   * Functions that become properties of every vertex object of this description, keyed by the
   * name they get there. Only values of type function are taken; anything else is ignored.
   */
  methods?: object | null | undefined;
}

/**
 * One attribute of a {@link FrozenVertexObjectDescription}: the same attribute description,
 * with a `components` list that cannot be written to.
 *
 * The two ways of sizing an attribute are written out one by one rather than mapped over the
 * union, so each member keeps the fields it has — and so that the type behind this name is one
 * a consumer can write down, which a generic helper would not be.
 */
export type FrozenVertexAttributeDescription =
  | (Readonly<Omit<VAComponentsType, 'components'>> & {readonly components: readonly string[]})
  | Readonly<VASizeType>;

/**
 * A {@link VertexObjectDescription} as a `VertexObjectDescriptor` hands its own out:
 * frozen down to the `indices`, the attributes record and the `components` of each attribute,
 * so that a write a `TypeError` answers at runtime is already a type error.
 *
 * `basePrototype` and the functions in `methods` keep their types — they are behaviour the
 * descriptor shares, not structure it owns, and they are not frozen.
 */
export type FrozenVertexObjectDescription = {
  readonly [K in keyof VertexObjectDescription]: K extends 'indices'
    ? readonly number[]
    : K extends 'attributes'
      ? Readonly<Record<string, FrozenVertexAttributeDescription>>
      : VertexObjectDescription[K];
};

/**
 * A vertex object as a pool hands it out: the slot it occupies in a {@link VertexObjectBuffer}.
 * The interfaces of the sprite types extend it with the accessors their description generates.
 */
export interface VO {
  /**
   * The buffer that backs this vertex object, and unset once the pool has let it go:
   * a disposed or freed vertex object keeps its properties but no longer reaches a buffer.
   */
  [voBuffer]: VertexObjectBuffer | undefined;
  /** The index of this vertex object among the objects of its buffer, which is where its values start. */
  [voIndex]: number;
}

/**
 * The generated method that writes every value of an attribute at once, as separate arguments or
 * as one array-like: `setPos(1, 2)` and `setPos([1, 2])` do the same. Fewer values than the
 * attribute has, or a value of `undefined` or `null`, leave the rest of the attribute as it was; values
 * beyond the attribute are ignored. The generated method of an attribute of up to four values
 * (`vertexCount * size`) declares four parameters, the one of up to sixteen values sixteen, so a
 * call with separate values allocates nothing; parameters beyond the values of the attribute are
 * ignored. From seventeen values on the method reads `arguments`: an array-like allocates nothing,
 * separate values make V8 build an object on every call.
 *
 * V8 boxes a fractional value that crosses a call it does not inline as an argument of its own,
 * a heap number of 16 B. That allocation belongs to the calling code: a loop that writes
 * fractional values fills a tuple it reuses and hands that on, as the sprite features
 * (`InstancePosition`, `QuadSize`, `AtlasFrame`, `Tint`) and `TileSpritesFactory` do. It is the type
 * to give the `set…` method of a vertex object interface.
 */
export type VOAttrSetter = (...values: number[] | [ArrayLike<number>]) => void;

/**
 * The generated method that reads every value of an attribute at once. Without a target it
 * answers a new typed array of the attribute's data type. With a target — a typed array or plain
 * array holding at least `vertexCount * size` elements — it writes the values into the target's
 * first elements, answers the target and allocates nothing; a shorter target throws a
 * `RangeError` and is left unchanged. It is the type to give the `get…` method of a vertex object
 * interface.
 */
export type VOAttrGetter = {
  (): ArrayLike<number>;
  <T extends TypedArray | number[]>(target: T): T;
};

/**
 * The key of a vertex object for `VertexObjectPool#sortBy()`: a number, the lowest drawn first. It is
 * called once per slot in use, in slot order, before anything moves, and must neither create nor
 * free a vertex object of the pool.
 *
 * A key that is a fractional value crossing the call — or `-0`, which is no small integer either, as
 * `(vo) => -vo.layer` answers for a layer of 0 — costs a heap number of 16 B wherever V8 does not
 * inline the function; a key read by the name of a value property (`sortBy('y')`) never crosses
 * a call, and a key array (`sortByKeys()`) is read as it is.
 */
export type VOSortKey<VOType> = (vo: VOType & VO) => number;

/**
 * The names `VertexObjectPool#sortBy()` takes as its key: every property of `VOType` whose type is
 * `number` — `'y'`, `'rotation'`, `'x0'` on a vertex object of several vertices —, and any string
 * on a pool built without a vertex object type, whose `VOType` is `unknown`. The pool checks the
 * name again when it sorts: a number property that no attribute of the description backs is
 * refused there, with the names there are.
 */
export type VOSortKeyName<VOType> = unknown extends VOType
  ? string
  : {[K in keyof VOType]-?: VOType[K] extends number ? K : never}[keyof VOType] & string;

/** How `VertexObjectPool#sortBy()` and `#sortByKeys()` order the keys. */
export interface VOSortOptions {
  /**
   * The highest key first. Default `false`: the lowest first. Equal keys keep their slot order in
   * either direction, and a `NaN` key goes last in either direction.
   */
  descending?: boolean;
}

/** The three.js buffer a geometry holds the values of an attribute in — interleaved when several attributes share one. */
export type BufferLike = InterleavedBuffer | BufferAttribute;

/**
 * The three.js draw usage constant a buffer is created with, chosen by the {@link VertexAttributeUsageType}
 * of its attributes.
 */
export type DrawUsageType = typeof DynamicDrawUsage | typeof StaticDrawUsage | typeof StreamDrawUsage;

/**
 * The buffers of a `VOBufferPool`, as `toBuffersData()` hands them out and `fromBuffersData()`
 * takes them in — the way to move the contents of a pool to another one built from the same
 * description, or across a worker boundary.
 *
 * `toBuffersData()` gives out the arrays of the pool it was called on, unless it was called with
 * `{copy: true}`. The constructors of `VOBufferPool` and `VertexObjectPool`, as well as
 * `fromBuffersData()` without `copyTypedArrays`, take the arrays over by reference rather than
 * copying them.
 */
export interface VertexObjectBuffersData {
  /** How many vertex objects the buffers were sized for; only a pool of this very capacity takes these buffers in. */
  capacity: number;
  /** How many of those vertex objects are in use. */
  usedCount: number;
  /**
   * The typed array of each buffer, keyed by buffer name, each in the layout of its buffer:
   * `itemSize` elements per vertex, the padding behind an attribute included. Read by own
   * property: a buffer this record does not hold as an own property gets a fresh array.
   */
  buffers: Record<string, TypedArray>;
}
