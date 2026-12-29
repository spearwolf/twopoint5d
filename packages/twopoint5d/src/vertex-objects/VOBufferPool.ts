import {assertWholeNumber} from '../utils/assertWholeNumber.js';
import {describeValue} from '../utils/describeValue.js';
import {VertexObjectBuffer} from './VertexObjectBuffer.js';
import {VertexObjectDescriptor} from './VertexObjectDescriptor.js';
import {checkBufferArray} from './checkBufferArray.js';
import {sharedVertexObjectDescriptor} from './sharedVertexObjectDescriptor.js';
import type {TypedArray, VertexObjectBuffersData, VertexObjectDescription} from './types.js';

// one message for every method that refuses to work once the pool is gone, so the class, the
// method and the state are always in the text a caller reads out of a foreign stack
function disposedError(method: string): Error {
  return new Error(`VOBufferPool#${method} is not available: this pool has been disposed`);
}

/**
 * Allocates the typed arrays for a whole pool of vertex objects and owns them. It hands out
 * buffer indices, not objects: the layer below `VertexObjectPool`, which knows the type of
 * the vertex objects it hands out.
 */
export class VOBufferPool {
  /**
   * What this pool is built from; it goes on saying so once {@link dispose} has run.
   *
   * A descriptor handed to the constructor holds as it is. From a description, a descriptor is
   * built once per description object: pools built from the same description object share one
   * descriptor, and with it the prototype of their vertex objects, as long as the description
   * describes what it did when the first of these pools was built; a description changed since
   * then gets a descriptor of its own.
   *
   * A pool built on a descriptor that exists already — handed in, or shared with an earlier pool —
   * checks its `basePrototype` again and throws, as a new descriptor would, when a generated
   * accessor would shadow a property added there since.
   */
  readonly descriptor: VertexObjectDescriptor;

  #capacity: number;

  /** How many vertex objects this pool was sized for; it goes on saying so once {@link dispose} has run. */
  get capacity(): number {
    return this.#capacity;
  }

  /**
   * Writes the capacity this pool reports. Only `VertexObjectPool#resize` has any business
   * here, and only after it has built the buffers for the new size — everything that reads
   * `capacity` reads it as the size of the buffers behind it.
   *
   * @internal
   */
  protected setCapacity(capacity: number): void {
    this.#capacity = capacity;
  }

  /**
   * Called by the `usedCount` setter once the count has gone down from `_from` to `_to`: the
   * slots `_to` … `_from - 1` hold no vertex object in use any more. Never called while the
   * constructor runs — the count only rises there, before a subclass has its own fields — and
   * never on a disposed pool.
   *
   * @internal
   */
  protected onUsedCountShrunk(_from: number, _to: number): void {}

  /**
   * The buffer every vertex object of this pool reads and writes through. Only
   * `VertexObjectPool#resize()` replaces it, with a buffer of the new capacity that every
   * vertex object is moved over to.
   *
   * The same {@link VertexObjectBuffer} once {@link dispose} has run, but one without data: it
   * holds no `typedArray` and no entry in `buffers` any more, and every method of it that would
   * read or write through an array throws.
   */
  get buffer(): VertexObjectBuffer {
    return this.#buffer;
  }

  /**
   * Swaps in the buffer `VertexObjectPool#resize()` has built for the new capacity; nothing
   * else writes here. A write falls through on a disposed pool: a pool that has given up its
   * buffers takes no fresh one, and the getter goes on answering the buffer the pool was
   * disposed with.
   *
   * @internal
   */
  set buffer(buffer: VertexObjectBuffer) {
    // a disposed pool that took a fresh buffer would let vertex objects work on it again
    if (this.#disposed) return;
    this.#buffer = buffer;
  }

  #buffer: VertexObjectBuffer;
  #usedCount = 0;
  #disposed = false;
  #geometryAttachments = 0;

  constructor(descriptor: VertexObjectDescriptor | VertexObjectDescription, capacityOrData: number | VertexObjectBuffersData) {
    if (descriptor instanceof VertexObjectDescriptor) {
      // the description route checks in the constructor of the descriptor or on the cache hit
      descriptor.checkBasePrototype();
      this.descriptor = descriptor;
    } else {
      this.descriptor = sharedVertexObjectDescriptor(descriptor);
    }
    const capacity = typeof capacityOrData === 'number' ? capacityOrData : capacityOrData.capacity;
    // which of the two ways the capacity arrived, so a caller who handed in buffers data looks at
    // its `capacity` field rather than at the argument
    assertWholeNumber(capacity, 'VOBufferPool', typeof capacityOrData === 'number' ? 'capacity' : 'buffersData.capacity', 0);
    if (typeof capacityOrData === 'number') {
      this.#capacity = capacity;
      this.#buffer = new VertexObjectBuffer(this.descriptor, capacity);
    } else {
      const buffersData = capacityOrData;
      this.#capacity = capacity;
      // the buffer is built from the given data rather than sized from a capacity
      this.#buffer = new VertexObjectBuffer(this.descriptor, buffersData);
      this.usedCount = buffersData.usedCount;
    }
  }

  /** How many slots of this pool are taken; `0` once {@link dispose} has run, which resets the count itself. */
  get usedCount(): number {
    return this.#usedCount;
  }

  /**
   * Takes every whole number, clamped to `0` … {@link capacity}; `Infinity` and `-Infinity` are
   * clamped the same way. Throws a `RangeError` for `NaN`, for a fraction and for a value that is
   * no number, such as `undefined` or a string: none of them names a slot. It throws on a
   * disposed pool as well.
   *
   * A lower value gives up the slots above it: on a `VertexObjectPool` every vertex object
   * sitting in one of them is let go of, as `VertexObjectPool#freeVO` would, and every
   * further read or write through it throws an `Error` that names the accessor. The data in
   * the buffer stays where it is.
   *
   * A higher value takes the slots it gains into use with the data that stands in the buffer, and
   * marks them for upload in every buffer, static ones included.
   *
   * A write falls through on a disposed pool, which has no slot left to count: the getter
   * goes on answering `0`.
   */
  set usedCount(value: number) {
    // ±Infinity is clamped like any other value out of range; a fraction, NaN or a value that is no number names no slot
    if (typeof value !== 'number' || Number.isNaN(value) || (Number.isFinite(value) && !Number.isInteger(value))) {
      throw new RangeError(`VOBufferPool#usedCount must be a whole number, Infinity or -Infinity, got ${describeValue(value)}`);
    }
    if (this.#disposed) return;
    const previous = this.#usedCount;
    this.#usedCount = Math.max(0, Math.min(value, this.capacity));
    if (this.#usedCount < previous) {
      this.onUsedCountShrunk(previous, this.#usedCount);
    } else if (this.#usedCount > previous) {
      // what was written into these slots while they were out of use has been cut off at usedCount
      // by pickUpDirtyRanges(), and the serial counts as seen all the same
      this.#buffer.touch(previous, this.#usedCount - 1);
    }
  }

  /**
   * How many vertex objects this pool can still hand out.
   *
   * `0` once {@link dispose} has run: a disposed pool has no slot left to give, and
   * `VertexObjectPool#createVO` answers `undefined` for every one of them.
   */
  get availableCount(): number {
    return this.#disposed ? 0 : this.capacity - this.#usedCount;
  }

  /** `true` once {@link dispose} has run; a pool never comes back to life. */
  get isDisposed(): boolean {
    return this.#disposed;
  }

  /**
   * True while at least one geometry has built `THREE.BufferAttribute`s on top of this
   * pool's buffers. While this holds, `VertexObjectPool#resize` refuses every change
   * of capacity; only a `resize()` to the capacity the pool already has still goes through,
   * because it leaves the buffers alone.
   *
   * `false` once {@link dispose} has run: a disposed pool has no buffers left for a geometry
   * to read, whether or not one still holds it. The bookkeeping underneath is left as it is,
   * so a geometry that gives the pool up afterwards still counts down correctly.
   */
  get isAttachedToGeometry(): boolean {
    return !this.#disposed && this.#geometryAttachments > 0;
  }

  /** @internal */
  attachGeometry(): void {
    this.#geometryAttachments++;
  }

  /** @internal */
  detachGeometry(): void {
    if (this.#geometryAttachments > 0) {
      this.#geometryAttachments--;
    }
  }

  /**
   * Sets `usedCount` to `0`. The buffers keep their data and their memory. On a
   * `VertexObjectPool` every vertex object handed out so far is let go of, as the
   * `usedCount` setter describes. On a disposed pool it is a no-op without effect — the count
   * is already `0` and stays there.
   */
  clear(): void {
    this.usedCount = 0;
  }

  /**
   * Releases the underlying typed-array memory of this pool eagerly.
   *
   * In contrast to {@link clear} (which sets `usedCount` to `0` and frees no memory), this
   * method has `pool.buffer` give up every typed array it holds and empty its buffer map,
   * so the underlying `ArrayBuffer`s can be reclaimed by the garbage collector
   * even if downstream `THREE.BufferAttribute`s temporarily still hold a copy of
   * the array reference. After `dispose()` the pool is **dead**: any further
   * read or write on its vertex objects throws an `Error` that names the accessor,
   * {@link createFromAttributes}, {@link toBuffersData} and {@link fromBuffersData} throw,
   * {@link availableCount} is `0`, and on a `VertexObjectPool` `createVO()` answers `undefined`
   * while `resize()` throws. The method is idempotent.
   *
   * `dispose()` does **not** automatically dispose any `THREE.BufferAttribute`s
   * that were created on top of this pool — the geometry that owns those is
   * responsible for calling its own `dispose()` (see `VOBufferGeometry`).
   */
  dispose(): void {
    if (this.#disposed) return;
    this.#disposed = true;
    // straight to the field: the setter turns a disposed pool away, and this is the write
    // that makes it one
    this.#usedCount = 0;
    this.buffer.release();
  }

  /**
   * Fills the next free slots of this pool from the given attribute arrays and answers how
   * many vertex objects were written and where the first of them sits. An attribute name the
   * descriptor does not know is skipped, and the copy stops at the capacity of the pool.
   *
   * Throws on a disposed pool, which has no slot to write into: an object count of `0` is
   * what a live pool answers when it is full or when it was handed nothing, so a caller
   * could not tell a spent pool from either of them.
   */
  createFromAttributes(attributes: Record<string, ArrayLike<number>>): [objectCount: number, firstObjectIndex: number] {
    if (this.#disposed) {
      throw disposedError('createFromAttributes()');
    }
    const firstObjectIndex = this.#usedCount;
    const objectCount = this.buffer.copyAttributes(attributes, firstObjectIndex);
    this.usedCount += objectCount;
    return [objectCount, firstObjectIndex];
  }

  /**
   * The buffers this pool holds, for handing to a second pool or for transfer.
   *
   * Without `{copy: true}` every array is the pool's own: a write through a vertex object of
   * this pool shows up in it, and a pool that takes this output in its constructor or through
   * `fromBuffersData()` shares the arrays with this one. Transferring their `ArrayBuffer`s
   * through `postMessage` detaches the arrays of this pool — its vertex objects write into
   * nothing afterwards, and a geometry built on it uploads nothing more.
   *
   * `{copy: true}` hands out arrays this pool does not hold: the way to transfer buffers, or to
   * build a second pool that stays independent of this one.
   *
   * Throws on a disposed pool: the return type promises the buffers of a live pool, and an
   * empty result would read like an untouched pool rather than a spent one.
   */
  toBuffersData(options?: {copy?: boolean}): VertexObjectBuffersData {
    if (this.#disposed) {
      throw disposedError('toBuffersData()');
    }
    const copy = options?.copy ?? false;
    return {
      capacity: this.capacity,
      usedCount: this.usedCount,
      buffers: Object.fromEntries(
        // a buffer still in this map holds its array; `dispose()` empties the map in the same breath.
        // The explicit tuple type picks the typed `Object.fromEntries()` overload; without it the
        // result is `any` and `buffers` is assigned unchecked
        Array.from(this.buffer.buffers.values()).map((buffer): [string, TypedArray] => [
          buffer.bufferName,
          copy ? buffer.typedArray!.slice() : buffer.typedArray!,
        ]),
      ),
    };
  }

  /**
   * The capacity must be the same as the original pool; any other capacity throws a `RangeError`
   * that names the capacity of this pool and the one that arrived.
   *
   * Throws on a disposed pool, which has no capacity left to serve: the method turns away a
   * mismatched capacity as it is, and a silent no-op here would let a caller believe the data
   * arrived.
   *
   * Every array has to be the typed array of its buffer's data type (`TypeError` otherwise) and
   * may hold at most `capacity × vertexCount × itemSize` elements (`RangeError` otherwise). A
   * buffer name the layout does not know is skipped. An array or a `usedCount` that breaks a
   * rule throws before anything about the pool has changed.
   *
   * A shorter array is written from the first element on in the layout of this pool, which
   * nothing checks: an array in another layout lands beside its slots without an error.
   *
   * @param copyTypedArrays By default, the typed-array references are simply shared (zero-copy) if possible.
   *                        But if `copyTypedArrays` is set to `true` or the typed-array from the input is smaller
   *                        than the current array from the buffer then the data is copied.
   */
  fromBuffersData(buffersData: VertexObjectBuffersData, copyTypedArrays = false): void {
    if (this.#disposed) {
      throw disposedError('fromBuffersData()');
    }
    if (buffersData.capacity !== this.capacity) {
      throw new RangeError(
        `VOBufferPool#fromBuffersData(): buffersData.capacity must be the capacity of this pool, ` +
          `${this.capacity}, got ${describeValue(buffersData.capacity)}`,
      );
    }
    // every array is checked before the first write, so a payload that fails leaves the pool as it was
    for (const [bufferName, typedArray] of Object.entries(buffersData.buffers)) {
      const buffer = this.buffer.buffers.get(bufferName);
      if (buffer) {
        checkBufferArray(
          'VOBufferPool#fromBuffersData()',
          bufferName,
          typedArray,
          buffer.dataType,
          this.capacity * this.descriptor.vertexCount * buffer.itemSize,
          'at-most',
        );
      }
    }
    this.usedCount = buffersData.usedCount;
    for (const [bufferName, typedArray] of Object.entries(buffersData.buffers)) {
      const buffer = this.buffer.buffers.get(bufferName);
      if (buffer) {
        if (copyTypedArrays || typedArray.length < buffer.typedArray!.length) {
          buffer.typedArray!.set(typedArray);
        } else {
          this.buffer.setTypedArray(bufferName, typedArray);
        }
        // the array is replaced or written over as a whole, so every object of it is new
        this.buffer.touchBuffer(bufferName, 0, this.capacity - 1);
      }
    }
  }
}
