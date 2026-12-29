import type {BufferAttribute, BufferGeometry, InterleavedBufferAttribute} from 'three/webgpu';
import {beforeEach, describe, expect, test, vi} from 'vitest';
import {InstancedVOBufferGeometry} from './InstancedVOBufferGeometry.js';
import {VOBufferPool} from './VOBufferPool.js';
import {VOUtils} from './VOUtils.js';
import {VertexObjectBuffer} from './VertexObjectBuffer.js';
import {VertexObjectDescriptor} from './VertexObjectDescriptor.js';
import {VertexObjectGeometry} from './VertexObjectGeometry.js';
import {VertexObjectPool} from './VertexObjectPool.js';
import {voBuffer, voIndex, voInitialize} from './constants.js';
import type {BufferLike, VO, VOAttrGetter, VOAttrSetter, VertexObjectBuffersData, VertexObjectDescription} from './types.js';

interface MyVertexObject {
  setFoo: VOAttrSetter;
  getFoo: VOAttrGetter;

  x0: number;
  y0: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  x3: number;
  y3: number;

  setBar: VOAttrSetter;
  getBar: VOAttrGetter;

  setPlah: VOAttrSetter;
  getPlah: VOAttrGetter;

  a0: number;
  b0: number;
  c0: number;
  a1: number;
  b1: number;
  c1: number;
  a2: number;
  b2: number;
  c2: number;
  a3: number;
  b3: number;
  c3: number;

  setZack: VOAttrSetter;
  getZack: VOAttrGetter;

  zack0: number;
  zack1: number;
  zack2: number;
  zack3: number;
}

interface MyInstancedVertexObject {
  setFoo: VOAttrSetter;
  getFoo: VOAttrGetter;

  x: number;
  y: number;

  bar: number;

  setPlah: VOAttrSetter;
  getPlah: VOAttrGetter;

  a: number;
  b: number;
  c: number;

  zack: number;
}

// a vertex object whose prototype carries the creation hook, as a sprite kind does; the
// interface and the class merge only in the same scope, which is why both live up here
// biome-ignore lint/correctness/noUnusedVariables: merges into the class Leveled below
interface Leveled extends VO {
  level: number;
}
class Leveled {
  [voInitialize]() {
    this.level = 9;
  }
}
const leveledDescription: VertexObjectDescription = {attributes: {level: {size: 1}}, basePrototype: Leveled.prototype};

describe('VertexObjectPool', () => {
  let descriptor: VertexObjectDescription;

  beforeEach(() => {
    descriptor = {
      vertexCount: 4,
      indices: [0, 1, 2, 0, 2, 3],

      attributes: {
        foo: {
          components: ['x', 'y'],
          type: 'float32',
          usage: 'dynamic',
        },
        bar: {
          size: 1,
          type: 'float32',
        },
        plah: {
          components: ['a', 'b', 'c'],
          type: 'float32',
        },
        zack: {
          components: ['zack'],
          type: 'float32',
          usage: 'dynamic',
        },
      },
    };
  });

  test('construct', () => {
    const pool = new VertexObjectPool(descriptor, 100);

    expect(pool).toBeDefined();
    expect(pool.capacity).toBe(100);
    expect(pool.usedCount).toBe(0);
    expect(pool.availableCount).toBe(100);
  });

  describe('the descriptor of a pool', () => {
    test('pools built from one description object share its descriptor and the prototype of their vertex objects', () => {
      const a = new VertexObjectPool<MyVertexObject>(descriptor, 2);
      const b = new VertexObjectPool<MyVertexObject>(descriptor, 3);

      expect(b.descriptor).toBe(a.descriptor);
      expect(Object.getPrototypeOf(b.createVO())).toBe(Object.getPrototypeOf(a.createVO()));
    });

    test('pools built from two description objects of the same content build a descriptor each', () => {
      const a = new VertexObjectPool<MyVertexObject>(descriptor, 2);
      const b = new VertexObjectPool<MyVertexObject>(structuredClone(descriptor), 2);

      expect(b.descriptor).not.toBe(a.descriptor);
    });

    test('a description changed after a pool was built from it gives the next pool a descriptor of its own, and the pool before keeps its own', () => {
      const a = new VertexObjectPool<MyVertexObject>(descriptor, 2);

      descriptor.attributes['extra'] = {size: 1};
      const b = new VertexObjectPool<MyVertexObject>(descriptor, 2);

      expect(b.descriptor).not.toBe(a.descriptor);
      expect(b.descriptor.getAttribute('extra')).toBeDefined();
      expect(a.descriptor.getAttribute('extra')).toBeUndefined();

      const c = new VertexObjectPool<MyVertexObject>(descriptor, 2);

      expect(c.descriptor).toBe(b.descriptor);
    });

    test('a descriptor built with new VertexObjectDescriptor() stays its own', () => {
      const a = new VertexObjectPool<MyVertexObject>(descriptor, 2);
      const own = new VertexObjectDescriptor(descriptor);

      expect(own).not.toBe(a.descriptor);
      expect(new VertexObjectPool(own, 1).descriptor).toBe(own);
    });

    test('a basePrototype that takes a name of the vertex object after the first pool is refused on the next pool', () => {
      class Base {}
      const description: VertexObjectDescription = {attributes: {pos: {components: ['x', 'y']}}, basePrototype: Base.prototype};
      const first = new VertexObjectPool<{x: number; y: number}>(description, 1);
      const vo = first.createVO()!;

      Object.defineProperty(Base.prototype, 'x', {value: 1, configurable: true});
      try {
        expect(() => new VertexObjectPool(description, 1)).toThrow(/"x".*would shadow a property of the basePrototype/);

        vo.x = 5;
        expect(vo.x).toBe(5);
      } finally {
        delete (Base.prototype as {x?: number}).x;
      }
    });

    test('a descriptor handed to a second pool is checked against its basePrototype again', () => {
      class Base {}
      const description: VertexObjectDescription = {attributes: {pos: {components: ['x', 'y']}}, basePrototype: Base.prototype};
      const own = new VertexObjectDescriptor(description);
      const first = new VertexObjectPool<{x: number; y: number}>(own, 1);
      expect(first.descriptor).toBe(own);

      Object.defineProperty(Base.prototype, 'x', {value: 1, configurable: true});
      try {
        expect(() => new VertexObjectPool(own, 1)).toThrow(/"x".*would shadow a property of the basePrototype/);
      } finally {
        delete (Base.prototype as {x?: number}).x;
      }
    });

    test('a description the descriptor refuses is refused on every pool, and builds a pool once it is fixed', () => {
      const broken: VertexObjectDescription = {vertexCount: 0, attributes: {pos: {size: 1}}};

      expect(() => new VertexObjectPool(broken, 1)).toThrow(RangeError);
      expect(() => new VertexObjectPool(broken, 1)).toThrow(RangeError);

      broken.vertexCount = 1;

      expect(new VertexObjectPool(broken, 1).descriptor.vertexCount).toBe(1);
    });
  });

  describe('createVO()', () => {
    test('vertexCount > 1', () => {
      const pool = new VertexObjectPool<MyVertexObject>(descriptor, 100);

      const vo = pool.createVO()!;
      vo.setFoo(3, 2, 1, 0, 4, 5, 6, 7);
      vo.y1 = -1;
      vo.x2 = -4;
      vo.setBar([100, 101, 102, 103]);
      vo.zack0 = 10;
      vo.zack1 = 20;
      vo.zack2 = 30;
      vo.zack3 = 40;

      expect(vo).toBeDefined();
      expect(vo[voBuffer]).toBe(pool.buffer);

      expect(Array.from(vo.getFoo())).toEqual([3, 2, 1, -1, -4, 5, 6, 7]);
      expect(vo.x0).toBe(3);
      expect(vo.y0).toBe(2);
      expect(vo.x1).toBe(1);
      expect(vo.y1).toBe(-1);
      expect(vo.x2).toBe(-4);
      expect(vo.y2).toBe(5);
      expect(vo.x3).toBe(6);
      expect(vo.y3).toBe(7);
      expect(Array.from(vo.getBar())).toEqual([100, 101, 102, 103]);
      expect(Array.from(vo.getZack())).toEqual([10, 20, 30, 40]);
      expect(vo.zack0).toBe(10);
      expect(vo.zack1).toBe(20);
      expect(vo.zack2).toBe(30);
      expect(vo.zack3).toBe(40);
    });

    test('vertexCount = 1', () => {
      const pool = new VertexObjectPool<MyInstancedVertexObject>({attributes: descriptor.attributes}, 100);

      const vo = pool.createVO()!;
      vo.setFoo(3, 2);
      vo.y = -2;

      expect(vo).toBeDefined();
      expect(vo[voBuffer]).toBe(pool.buffer);

      expect(Array.from(vo.getFoo())).toEqual([3, -2]);
      expect(vo.x).toBe(3);
      expect(vo.y).toBe(-2);

      expect(vo.bar).toBe(0);
      expect(vo.zack).toBe(0);

      vo.zack = 10;

      expect(Array.from(vo[voBuffer]!.buffers.get('dynamic_float32')!.typedArray!).slice(0, 3)).toEqual([3, -2, 10]);

      vo.bar = 77;
      vo.a = 99;
      vo.b = 88;
      vo.c = 66;

      expect(Array.from(vo[voBuffer]!.buffers.get('static_float32')!.typedArray!).slice(0, 4)).toEqual([77, 99, 88, 66]);
    });

    test('basePrototype', () => {
      class BaseVO {}
      const pool = new VertexObjectPool({...descriptor, basePrototype: BaseVO.prototype}, 1);
      const vo = pool.createVO()!;
      expect(vo).toBeInstanceOf(BaseVO);
    });
  });

  describe('freeVO()', () => {
    test('clears the internal buffer reference', () => {
      const pool = new VertexObjectPool<MyVertexObject>(descriptor, 100);
      const vo = pool.createVO()!;

      expect(pool.usedCount).toBe(1);
      expect(vo[voBuffer]).toBe(pool.buffer);
      expect(vo[voIndex]).toBe(0);

      pool.freeVO(vo);

      expect(pool.usedCount).toBe(0);
      expect(vo[voBuffer]).toBeUndefined();
    });

    test('copies and re-link the underlying internal buffers', () => {
      const pool = new VertexObjectPool<MyVertexObject>(descriptor, 100);

      const vo0 = pool.createVO()!;
      const vo1 = pool.createVO()!;
      const vo2 = pool.createVO()!;

      vo1.setFoo(30, 20, 10, 0, 40, 50, 60, 70);
      vo2.setFoo(3, 2, 1, 0, 4, 5, 6, 7);

      expect(pool.usedCount).toBe(3);

      expect(vo0[voIndex]).toBe(0);
      expect(vo1[voIndex]).toBe(1);
      expect(vo2[voIndex]).toBe(2);

      expect(Array.from(vo0.getFoo())).toEqual([0, 0, 0, 0, 0, 0, 0, 0]);
      expect(Array.from(vo1.getFoo())).toEqual([30, 20, 10, 0, 40, 50, 60, 70]);
      expect(Array.from(vo2.getFoo())).toEqual([3, 2, 1, 0, 4, 5, 6, 7]);

      pool.freeVO(vo0);

      expect(pool.usedCount).toBe(2);

      expect(vo1[voIndex]).toBe(1);
      expect(vo2[voIndex]).toBe(0);

      expect(Array.from(vo1.getFoo())).toEqual([30, 20, 10, 0, 40, 50, 60, 70]);
      expect(Array.from(vo2.getFoo())).toEqual([3, 2, 1, 0, 4, 5, 6, 7]);

      const vo3 = pool.createVO()!;
      vo3.setFoo(33, 22, 11, 0, 44, 55, 66, 77);

      expect(pool.usedCount).toBe(3);

      expect(vo1[voIndex]).toBe(1);
      expect(vo2[voIndex]).toBe(0);
      expect(vo3[voIndex]).toBe(2);

      expect(Array.from(vo1.getFoo())).toEqual([30, 20, 10, 0, 40, 50, 60, 70]);
      expect(Array.from(vo2.getFoo())).toEqual([3, 2, 1, 0, 4, 5, 6, 7]);
      expect(Array.from(vo3.getFoo())).toEqual([33, 22, 11, 0, 44, 55, 66, 77]);
    });

    test('create vertex objects from attributes data', () => {
      const pool = new VertexObjectPool<MyVertexObject>(descriptor, 100);

      const [objectCount, firstObjectIdx] = pool.createFromAttributes({
        bar: [1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3],
      });

      expect(objectCount).toEqual(3);
      expect(firstObjectIdx).toEqual(0);

      expect(
        pool.createFromAttributes({
          bar: [1, 1, 1, 1, 2, 2, 2, 2, 3, 33, 333, 3333],
          zack: [1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 55, 555, 5555],
        }),
      ).toEqual([5, objectCount]);

      expect(pool.usedCount).toEqual(8);

      expect(Array.from(pool.getVO(2)!.getBar())).toEqual([3, 3, 3, 3]);
      expect(Array.from(pool.getVO(3)!.getBar())).toEqual([1, 1, 1, 1]);
      expect(Array.from(pool.getVO(5)!.getBar())).toEqual([3, 33, 333, 3333]);
      expect(Array.from(pool.getVO(7)!.getZack())).toEqual([5, 55, 555, 5555]);
    });

    test('use VertexObjectPool.setIndex() to use a single VO as proxy', () => {
      const pool = new VertexObjectPool<MyVertexObject>(descriptor, 100);
      const vo = pool.createVO()!;

      vo.setBar([1, 2, 3, 4]);

      pool.usedCount = 2;
      VOUtils.setIndex(vo, 1);

      vo.setBar([5, 6, 7, 8]);

      VOUtils.setIndex(vo, 0);

      expect(Array.from(pool.getVO(0)!.getBar())).toEqual([1, 2, 3, 4]);
      expect(Array.from(pool.getVO(1)!.getBar())).toEqual([5, 6, 7, 8]);

      expect(vo).toBe(pool.getVO(0));
      expect(vo).not.toBe(pool.getVO(1));
    });

    test('use buffersData structure to directly create a pool from typed arrays data without copying values', () => {
      const source = new VertexObjectPool<MyVertexObject>(descriptor, 100);

      source.createVO()!.setBar([1, 2, 3, 4]);
      source.createVO()!.setFoo([11, 22, 33, 44, 55, 66, 77, 88]);

      const buffersData = source.toBuffersData();

      const pool = new VertexObjectPool<MyVertexObject>(descriptor, buffersData);

      expect(pool.capacity).toBe(100);
      expect(pool.usedCount).toBe(2);
      expect(Array.from(pool.getVO(0)!.getBar())).toEqual([1, 2, 3, 4]);
      expect(Array.from(pool.getVO(1)!.getFoo())).toEqual([11, 22, 33, 44, 55, 66, 77, 88]);
    });

    test.each(['constructor', 'toString', '__proto__'])(
      'builds a fresh array for a buffer named %s that the buffers data does not hold',
      (bufferName) => {
        const bufferDescriptor = new VertexObjectDescriptor({attributes: {a: {size: 1, bufferName}}});

        const pool = new VertexObjectPool<VO>(bufferDescriptor, {capacity: 2, usedCount: 0, buffers: {}});

        const array = pool.buffer.buffers.get(bufferName)!.typedArray;
        expect(array).toBeInstanceOf(Float32Array);
        expect(array).toHaveLength(2);
      },
    );

    test('takes the array of a buffer named constructor from buffers data that holds it', () => {
      const bufferDescriptor = new VertexObjectDescriptor({attributes: {a: {size: 1, bufferName: 'constructor'}}});
      const source = new VertexObjectPool<VO>(bufferDescriptor, 2);

      const pool = new VertexObjectPool<VO>(bufferDescriptor, source.toBuffersData());

      expect(pool.buffer.buffers.get('constructor')!.typedArray).toBe(source.buffer.buffers.get('constructor')!.typedArray);
    });

    test('the swap path leaves no stale vertex object behind in the vacated slot', () => {
      const pool = new VertexObjectPool<MyVertexObject>(descriptor, 4);

      const vo0 = pool.createVO()!;
      pool.createVO();
      const vo2 = pool.createVO()!;

      pool.freeVO(vo0);

      expect(VOUtils.getIndex(vo2)).toBe(0);
      expect(pool.getVO(2)).toBeUndefined();
    });

    test('the swap path survives a slot that createFromAttributes() never materialized', () => {
      const pool = new VertexObjectPool<MyVertexObject>(descriptor, 10);

      // each vertex object consumes `vertexCount` values per attribute, so this fills three of them
      pool.createFromAttributes({bar: [1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3]});

      expect(() => pool.freeVO(pool.getVO(0)!)).not.toThrow();
      expect(pool.usedCount).toBe(2);
    });
  });

  describe('touchVO()', () => {
    const serialsOf = (records: Array<{serial: number}>) => records.map((record) => record.serial);

    test('touchVO() marks nothing for a vertex object of another pool, a freed one, or on a disposed pool', () => {
      const pool = new VertexObjectPool<MyVertexObject>(descriptor, 10);
      const other = new VertexObjectPool<MyVertexObject>(descriptor, 10);
      pool.createVO();
      const freed = pool.createVO()!;
      pool.freeVO(freed);
      const foreign = other.createVO()!;
      const own = pool.createVO()!;

      // the records outlive dispose(), which empties the map they sit in
      const records = [...pool.buffer.buffers.values()];
      const before = serialsOf(records);

      expect(() => pool.touchVO(foreign), 'a vertex object of another pool').not.toThrow();
      expect(() => pool.touchVO(freed, 'foo'), 'a freed vertex object').not.toThrow();
      expect(serialsOf(records)).toEqual(before);

      pool.dispose();

      expect(() => pool.touchVO(own), 'on a disposed pool').not.toThrow();
      expect(serialsOf(records)).toEqual(before);

      other.dispose();
    });

    test('touchVO() skips an attribute name the descriptor does not know', () => {
      const pool = new VertexObjectPool<MyVertexObject>(descriptor, 10);
      const vo = pool.createVO()!;
      const dynamicSerial = pool.buffer.buffers.get('dynamic_float32')!.serial;
      const staticSerial = pool.buffer.buffers.get('static_float32')!.serial;

      expect(() => pool.touchVO(vo, 'unknown', 'bar')).not.toThrow();

      expect(pool.buffer.buffers.get('dynamic_float32')!.serial, 'the buffer no name reaches').toBe(dynamicSerial);
      expect(pool.buffer.buffers.get('static_float32')!.serial, 'the buffer of bar').toBeGreaterThan(staticSerial);
    });
  });

  describe('resize()', () => {
    test('resize to larger capacity preserves existing data', () => {
      const pool = new VertexObjectPool<MyVertexObject>(descriptor, 10);

      const vo0 = pool.createVO()!;
      vo0.setBar([1, 2, 3, 4]);

      const vo1 = pool.createVO()!;
      vo1.setFoo([11, 22, 33, 44, 55, 66, 77, 88]);

      expect(pool.capacity).toBe(10);
      expect(pool.usedCount).toBe(2);

      pool.resize(50);

      expect(pool.capacity).toBe(50);
      expect(pool.usedCount).toBe(2);
      expect(pool.availableCount).toBe(48);

      // Verify data is preserved
      expect(Array.from(pool.getVO(0)!.getBar())).toEqual([1, 2, 3, 4]);
      expect(Array.from(pool.getVO(1)!.getFoo())).toEqual([11, 22, 33, 44, 55, 66, 77, 88]);

      // Verify we can create more VOs
      const vo2 = pool.createVO()!;
      vo2.setBar([5, 6, 7, 8]);
      expect(pool.usedCount).toBe(3);
      expect(Array.from(pool.getVO(2)!.getBar())).toEqual([5, 6, 7, 8]);
    });

    test('resize to smaller capacity preserves data within new capacity', () => {
      const pool = new VertexObjectPool<MyVertexObject>(descriptor, 100);

      const vo0 = pool.createVO()!;
      vo0.setBar([1, 2, 3, 4]);

      const vo1 = pool.createVO()!;
      vo1.setFoo([11, 22, 33, 44, 55, 66, 77, 88]);

      const vo2 = pool.createVO()!;
      vo2.setBar([5, 6, 7, 8]);

      expect(pool.capacity).toBe(100);
      expect(pool.usedCount).toBe(3);

      pool.resize(2);

      expect(pool.capacity).toBe(2);
      expect(pool.usedCount).toBe(2);
      expect(pool.availableCount).toBe(0);

      // Verify first two VOs are preserved
      expect(Array.from(pool.getVO(0)!.getBar())).toEqual([1, 2, 3, 4]);
      expect(Array.from(pool.getVO(1)!.getFoo())).toEqual([11, 22, 33, 44, 55, 66, 77, 88]);

      // Third VO should not be accessible
      expect(pool.getVO(2)).toBeUndefined();

      // Cannot create more VOs when at capacity
      const vo3 = pool.createVO()!;
      expect(vo3).toBeUndefined();
    });

    test('resize to same capacity is a no-op', () => {
      const pool = new VertexObjectPool<MyVertexObject>(descriptor, 10);

      const vo0 = pool.createVO()!;
      vo0.setBar([1, 2, 3, 4]);

      const oldBuffer = pool.buffer;

      pool.resize(10);

      expect(pool.capacity).toBe(10);
      expect(pool.usedCount).toBe(1);
      expect(pool.buffer).toBe(oldBuffer); // Buffer should not change
      expect(Array.from(pool.getVO(0)!.getBar())).toEqual([1, 2, 3, 4]);
    });

    test('resize to 0 capacity', () => {
      const pool = new VertexObjectPool<MyVertexObject>(descriptor, 10);

      pool.createVO()!.setBar([1, 2, 3, 4]);
      pool.createVO()!.setFoo([11, 22, 33, 44, 55, 66, 77, 88]);

      pool.resize(0);

      expect(pool.capacity).toBe(0);
      expect(pool.usedCount).toBe(0);
      expect(pool.availableCount).toBe(0);

      const vo = pool.createVO()!;
      expect(vo).toBeUndefined();
    });

    test('resize preserves VO references in voIndex', () => {
      const pool = new VertexObjectPool<MyVertexObject>(descriptor, 10);

      const vo0 = pool.createVO()!;
      vo0.setBar([1, 2, 3, 4]);

      const vo1 = pool.createVO()!;
      vo1.setFoo([11, 22, 33, 44, 55, 66, 77, 88]);

      pool.resize(50);

      // The same VO instances should still be accessible
      expect(pool.getVO(0)).toBe(vo0);
      expect(pool.getVO(1)).toBe(vo1);

      // Their data should be intact
      expect(Array.from(vo0.getBar())).toEqual([1, 2, 3, 4]);
      expect(Array.from(vo1.getFoo())).toEqual([11, 22, 33, 44, 55, 66, 77, 88]);
    });

    test('resize updates buffer reference for existing VOs', () => {
      const pool = new VertexObjectPool<MyVertexObject>(descriptor, 10);

      const vo0 = pool.createVO()!;
      vo0.setBar([1, 2, 3, 4]);

      const oldBuffer = pool.buffer;

      pool.resize(50);

      // Buffer should be new
      expect(pool.buffer).not.toBe(oldBuffer);

      // VO should be accessible and functional
      expect(Array.from(pool.getVO(0)!.getBar())).toEqual([1, 2, 3, 4]);

      // Modifying the VO should work with the new buffer
      vo0.setBar([10, 20, 30, 40]);
      expect(Array.from(pool.getVO(0)!.getBar())).toEqual([10, 20, 30, 40]);
    });

    test('resize throws error for negative capacity', () => {
      const pool = new VertexObjectPool<MyVertexObject>(descriptor, 10);

      const run = () => pool.resize(-1);
      expect(run).toThrow(new RangeError('VertexObjectPool#resize(): capacity must be a whole number of 0 or more, got -1'));
    });

    test('resize names a capacity given as a string in quotes', () => {
      const pool = new VertexObjectPool<MyVertexObject>(descriptor, 10);

      const run = () => pool.resize('4' as never);
      expect(run).toThrow(new RangeError('VertexObjectPool#resize(): capacity must be a whole number of 0 or more, got "4"'));
    });

    test('resize throws error for non-integer capacity', () => {
      const pool = new VertexObjectPool<MyVertexObject>(descriptor, 10);

      const run = () => pool.resize(10.5);
      expect(run).toThrow(new RangeError('VertexObjectPool#resize(): capacity must be a whole number of 0 or more, got 10.5'));
    });

    test('shrinking unlinks every vertex object beyond the new capacity', () => {
      const pool = new VertexObjectPool<MyVertexObject>(descriptor, 6);

      const vo0 = pool.createVO()!;
      const vo1 = pool.createVO()!;
      const vo2 = pool.createVO()!;
      pool.createVO();
      const vo4 = pool.createVO()!;
      const vo5 = pool.createVO()!;

      pool.resize(3);

      expect(vo4[voBuffer]).toBeUndefined();
      expect(vo5[voBuffer]).toBeUndefined();

      expect(vo0[voBuffer]).toBe(pool.buffer);
      expect(vo1[voBuffer]).toBe(pool.buffer);
      expect(vo2[voBuffer]).toBe(pool.buffer);
    });

    test('is rejected while a geometry is attached and allowed again after the geometry is disposed', () => {
      const pool = new VertexObjectPool<MyVertexObject & VO>(descriptor, 10);
      const geometry = new VertexObjectGeometry(pool, 10);

      expect(() => pool.resize(20)).toThrow();

      geometry.dispose();

      expect(() => pool.resize(20)).not.toThrow();
    });
  });

  describe('usedCount', () => {
    test('is clamped to zero', () => {
      const pool = new VertexObjectPool<MyVertexObject>(descriptor, 10);

      pool.usedCount = -5;

      expect(pool.usedCount).toBe(0);
      expect(pool.availableCount).toBe(pool.capacity);
    });

    test('createVO() marks each buffer once, a count that stays or goes down marks nothing', () => {
      const pool = new VertexObjectPool<MyVertexObject>(descriptor, 10);
      pool.createVO();
      const records = [...pool.buffer.buffers.values()];
      const serials = () => records.map((record) => record.serial);

      const before = serials();
      pool.createVO();
      expect(serials()).toEqual(before.map((serial) => serial + 1));

      const after = serials();
      pool.usedCount = 2;
      pool.usedCount = 1;
      expect(serials()).toEqual(after);
    });

    test('fromBuffersData() writes through the clamp', () => {
      const pool = new VOBufferPool(descriptor, 4);
      const buffersData = pool.toBuffersData();

      pool.fromBuffersData({...buffersData, usedCount: 99});

      expect(pool.usedCount).toBe(4);
      expect(pool.availableCount).toBe(0);
    });

    test('usedCount refuses NaN and a fraction', () => {
      const pool = new VertexObjectPool<MyVertexObject>(descriptor, 10);
      pool.usedCount = 3;

      expect(() => (pool.usedCount = NaN)).toThrow(RangeError);
      expect(() => (pool.usedCount = 1.5)).toThrow(
        /VOBufferPool#usedCount must be a whole number, Infinity or -Infinity, got 1.5/,
      );
      expect(pool.usedCount, 'the count stays where it was').toBe(3);

      pool.dispose();

      expect(() => (pool.usedCount = NaN), 'a disposed pool turns invalid input away all the same').toThrow(RangeError);
      expect(pool.usedCount).toBe(0);
    });

    test('usedCount refuses a value that is no number, and the count stays where it was', () => {
      const pool = new VertexObjectPool<MyVertexObject>(descriptor, 10);
      pool.usedCount = 3;

      expect(() => (pool.usedCount = undefined as unknown as number)).toThrow(RangeError);
      expect(() => (pool.usedCount = undefined as unknown as number)).toThrow(
        'VOBufferPool#usedCount must be a whole number, Infinity or -Infinity, got undefined',
      );
      expect(() => (pool.usedCount = null as unknown as number)).toThrow(RangeError);
      expect(() => (pool.usedCount = '3' as unknown as number)).toThrow(RangeError);
      expect(() => (pool.usedCount = {} as unknown as number)).toThrow(RangeError);
      expect(pool.usedCount, 'the count stays where it was').toBe(3);

      pool.dispose();

      expect(() => (pool.usedCount = undefined as unknown as number), 'a disposed pool turns it away all the same').toThrow(
        RangeError,
      );
    });

    test('fromBuffersData() refuses buffers data whose usedCount is no number, and leaves the pool as it was', () => {
      const pool = new VertexObjectPool<MyVertexObject>(descriptor, 4);
      pool.createVO()!;
      pool.createVO()!;
      const buffersData = pool.toBuffersData({copy: true});
      const valuesBefore = [...pool.buffer.buffers.values()].map(({typedArray}) => Array.from(typedArray!));
      // values the pool does not hold: a write before the refusal would show in its buffers
      expect(valuesBefore.flat()).not.toContain(7);
      for (const array of Object.values(buffersData.buffers)) array.fill(7);

      const write = () => pool.fromBuffersData({...buffersData, usedCount: undefined as unknown as number});

      expect(write).toThrow(RangeError);
      expect(pool.usedCount).toBe(2);
      expect([...pool.buffer.buffers.values()].map(({typedArray}) => Array.from(typedArray!))).toEqual(valuesBefore);
    });

    test('the constructor refuses buffers data whose usedCount is no number', () => {
      const build = () => new VertexObjectPool(descriptor, {capacity: 2, buffers: {}} as unknown as VertexObjectBuffersData);

      expect(build).toThrow(RangeError);
      expect(build).toThrow('VOBufferPool#usedCount must be a whole number, Infinity or -Infinity, got undefined');
    });

    test('usedCount clamps Infinity to the capacity and -Infinity to 0', () => {
      const pool = new VertexObjectPool<MyVertexObject>(descriptor, 10);

      pool.usedCount = Infinity;
      expect(pool.usedCount).toBe(10);

      pool.usedCount = -Infinity;
      expect(pool.usedCount).toBe(0);
    });
  });

  describe('a count that goes down', () => {
    test('clear() lets go of every vertex object it handed out', () => {
      const pool = new VertexObjectPool<MyVertexObject>(descriptor, 10);
      const vo0 = pool.createVO()!;
      const vo1 = pool.createVO()!;
      const vo2 = pool.createVO()!;

      pool.clear();

      const live = pool.createVO()!;
      pool.freeVO(vo1);

      expect(VOUtils.getIndex(live), 'the live vertex object keeps its slot').toBe(0);
      expect(pool.usedCount).toBe(1);
      expect(pool.containsVO(vo0)).toBe(false);
      expect(pool.containsVO(vo1)).toBe(false);
      expect(pool.containsVO(vo2)).toBe(false);
      expect(VOUtils.hasBuffer(vo0)).toBe(false);
      expect(pool.getVO(0)).toBe(live);
    });

    test('a lower usedCount lets go of the vertex objects above it', () => {
      const pool = new VertexObjectPool<MyVertexObject>(descriptor, 10);
      const vo0 = pool.createVO()!;
      const vo1 = pool.createVO()!;
      const vo2 = pool.createVO()!;
      vo0.x0 = 1;
      vo1.x0 = 2;
      vo2.x0 = 3;

      pool.usedCount = 1;

      expect(pool.containsVO(vo0)).toBe(true);
      expect(pool.containsVO(vo1)).toBe(false);
      expect(pool.containsVO(vo2)).toBe(false);

      pool.usedCount = 3;

      const again = pool.getVO(1)!;
      expect(again, 'the slot gets a vertex object of its own').not.toBe(vo1);
      expect(again.x0, 'the data stays in the buffer').toBe(2);
      expect(pool.getVO(2)!.x0).toBe(3);
    });

    test('fromBuffersData() with a lower usedCount lets go of the vertex objects above it', () => {
      const pool = new VertexObjectPool<MyVertexObject>(descriptor, 10);
      const vo0 = pool.createVO()!;
      const vo1 = pool.createVO()!;
      const vo2 = pool.createVO()!;

      pool.fromBuffersData({...pool.toBuffersData(), usedCount: 1});

      expect(pool.usedCount).toBe(1);
      expect(pool.containsVO(vo0)).toBe(true);
      expect(pool.containsVO(vo1)).toBe(false);
      expect(pool.containsVO(vo2)).toBe(false);
    });

    test('a count that goes up keeps every vertex object', () => {
      const pool = new VertexObjectPool<MyVertexObject>(descriptor, 10);
      const vo0 = pool.createVO()!;
      const vo1 = pool.createVO()!;

      pool.usedCount = 5;

      expect(pool.containsVO(vo0)).toBe(true);
      expect(pool.containsVO(vo1)).toBe(true);
      expect(pool.getVO(1)).toBe(vo1);
    });
  });

  describe('onCreateVO', () => {
    test('is called once for every vertex object createVO() materializes, with the object the pool built', () => {
      const pool = new VertexObjectPool<MyVertexObject>(descriptor, 10);
      const seen: Array<{vo: MyVertexObject & VO; index: number}> = [];
      pool.onCreateVO = (vo) => {
        seen.push({vo, index: VOUtils.getIndex(vo)});
      };

      const first = pool.createVO()!;
      const second = pool.createVO()!;

      expect(seen.map(({index}) => index)).toEqual([0, 1]);
      expect(seen[0]!.vo).toBe(first);
      expect(seen[1]!.vo).toBe(second);
    });

    test('an object the hook returns is what createVO() and getVO() answer', () => {
      const pool = new VertexObjectPool<MyVertexObject>(descriptor, 10);
      const replacement = {marker: 'replacement'} as unknown as MyVertexObject & VO;
      pool.onCreateVO = () => replacement;

      const vo = pool.createVO();

      expect(vo).toBe(replacement);
      expect(pool.getVO(0)).toBe(replacement);
    });

    test('a hook that answers undefined leaves the vertex object the pool built', () => {
      const pool = new VertexObjectPool<MyVertexObject>(descriptor, 10);
      let built: (MyVertexObject & VO) | undefined;
      pool.onCreateVO = (vo) => {
        built = vo;
        return undefined;
      };

      const vo = pool.createVO();

      expect(built).toBeDefined();
      expect(vo).toBe(built);
      expect(pool.getVO(0)).toBe(built);
    });

    test('is called for a vertex object that getVO() materializes for a slot createFromAttributes() filled', () => {
      const pool = new VertexObjectPool<MyVertexObject>(descriptor, 10);
      let calls = 0;
      pool.onCreateVO = () => {
        calls++;
      };

      pool.createFromAttributes({bar: [1, 1, 1, 1, 2, 2, 2, 2]});

      expect(pool.usedCount).toBe(2);
      expect(calls, 'raising usedCount builds no vertex object').toBe(0);

      const vo = pool.getVO(1)!;

      expect(calls).toBe(1);
      expect(VOUtils.getIndex(vo)).toBe(1);
    });

    test('is not called again for a vertex object that already sits in the index', () => {
      const pool = new VertexObjectPool<MyVertexObject>(descriptor, 10);
      pool.createFromAttributes({bar: [1, 1, 1, 1]});
      let calls = 0;
      pool.onCreateVO = () => {
        calls++;
      };

      const first = pool.getVO(0);
      const second = pool.getVO(0);

      expect(second).toBe(first);
      expect(calls).toBe(1);
    });

    test('is not called on a disposed pool, which builds no vertex object', () => {
      const pool = new VertexObjectPool<MyVertexObject>(descriptor, 10);
      pool.createFromAttributes({bar: [1, 1, 1, 1]});
      let calls = 0;
      pool.onCreateVO = () => {
        calls++;
      };

      pool.dispose();

      expect(pool.createVO()).toBeUndefined();
      expect(pool.getVO(0)).toBeUndefined();
      expect(calls).toBe(0);
    });

    test('a hook set after the pool was built applies from the next vertex object on, and stops once it is reset', () => {
      const pool = new VertexObjectPool<MyVertexObject>(descriptor, 10);
      let calls = 0;

      pool.createVO();
      pool.onCreateVO = () => {
        calls++;
      };
      pool.createVO();
      pool.createVO();
      pool.onCreateVO = undefined;
      pool.createVO();

      expect(calls, 'the object built before the hook was set does not count').toBe(2);
    });

    test('a hook that throws in createVO() gives the slot back, unlinks the vertex object and rethrows its error', () => {
      const pool = new VertexObjectPool<Leveled>(leveledDescription, 4);
      pool.createVO();
      const error = new Error('no vertex object');
      let built: (Leveled & VO) | undefined;
      pool.onCreateVO = (vo) => {
        built = vo;
        throw error;
      };

      let thrown: unknown;
      try {
        pool.createVO();
      } catch (e) {
        thrown = e;
      }

      expect(thrown).toBe(error);
      expect(pool.usedCount).toBe(1);
      expect(pool.getVO(1)).toBeUndefined();
      expect(pool.containsVO(built!)).toBe(false);
      pool.dispose();
    });

    test('a hook that created a vertex object before it threw keeps that one', () => {
      const pool = new VertexObjectPool<Leveled>(leveledDescription, 4);
      pool.createVO();
      let companion: (Leveled & VO) | undefined;
      let first = true;
      pool.onCreateVO = () => {
        if (!first) return;
        first = false;
        companion = pool.createVO();
        throw new Error('no vertex object');
      };

      expect(() => pool.createVO()).toThrow('no vertex object');

      expect(pool.usedCount).toBe(2);
      expect(pool.containsVO(companion!)).toBe(true);
      // freeVO() drew the companion into the slot that was given back
      expect(pool.getVO(1)).toBe(companion);
      pool.dispose();
    });

    test('a hook that throws after another pool adopted this one gives the slot back in that pool', () => {
      const source = new VertexObjectPool<Leveled>(leveledDescription, 2);
      source.createVO();
      const target = new VertexObjectPool<Leveled>(leveledDescription, 4);
      source.onCreateVO = () => {
        source.onCreateVO = undefined;
        target.adoptVOs(source);
        throw new Error('no vertex object');
      };

      expect(() => source.createVO()).toThrow('no vertex object');

      expect(target.usedCount).toBe(1);
      expect(target.getVO(1)).toBeUndefined();
      expect(source.usedCount).toBe(0);
      target.dispose();
      source.dispose();
    });

    test('a hook that throws in getVO() leaves the slot in use with its data, and the next getVO() builds the vertex object again', () => {
      const pool = new VertexObjectPool<Leveled>(leveledDescription, 4);
      pool.createFromAttributes({level: [3]});
      let built: (Leveled & VO) | undefined;
      let calls = 0;
      pool.onCreateVO = (vo) => {
        calls++;
        if (calls === 1) {
          built = vo;
          throw new Error('no vertex object');
        }
      };

      expect(() => pool.getVO(0)).toThrow('no vertex object');
      expect(pool.usedCount).toBe(1);

      const again = pool.getVO(0)!;
      expect(again).not.toBe(built);
      expect(again.level).toBe(3);
      expect(calls).toBe(2);
      expect(pool.containsVO(built!)).toBe(false);
      pool.dispose();
    });
  });

  describe('voInitialize', () => {
    test('createVO() runs the hook once for the slot it hands out, with the vertex object as this, before onCreateVO', () => {
      const pool = new VertexObjectPool<Leveled>(leveledDescription, 4);
      const calls: Array<{name: string; self: unknown}> = [];
      const hook = vi.spyOn(Leveled.prototype, voInitialize).mockImplementation(function (this: Leveled) {
        calls.push({name: 'voInitialize', self: this});
        this.level = 9;
      });
      try {
        pool.onCreateVO = (vo) => {
          calls.push({name: 'onCreateVO', self: vo});
        };

        const vo = pool.createVO()!;

        expect(calls.map(({name}) => name)).toEqual(['voInitialize', 'onCreateVO']);
        expect(calls[0]!.self, 'this of the hook').toBe(vo);
        expect(hook).toHaveBeenCalledTimes(1);
        expect(vo.level).toBe(9);
      } finally {
        hook.mockRestore();
      }
    });

    test('a voInitialize hook that throws in createVO() gives the slot back as well', () => {
      const pool = new VertexObjectPool<Leveled>(leveledDescription, 4);
      const hook = vi.spyOn(Leveled.prototype, voInitialize).mockImplementation(() => {
        throw new Error('no initialize');
      });
      try {
        expect(() => pool.createVO()).toThrow('no initialize');
        expect(pool.usedCount).toBe(0);
      } finally {
        hook.mockRestore();
      }
    });

    test('getVO() leaves a slot filled through createFromAttributes() as it was written', () => {
      const pool = new VertexObjectPool<Leveled>(leveledDescription, 4);
      const hook = vi.spyOn(Leveled.prototype, voInitialize);
      try {
        pool.createFromAttributes({level: [3]});

        expect(pool.getVO(0)!.level).toBe(3);
        expect(hook).not.toHaveBeenCalled();
      } finally {
        hook.mockRestore();
      }
    });

    test('getVO() leaves a slot of a pool built from buffers data as it was', () => {
      const source = new VertexObjectPool<Leveled>(leveledDescription, 4);
      source.createFromAttributes({level: [3]});
      const data = source.toBuffersData();

      const pool = new VertexObjectPool<Leveled>(leveledDescription, data);

      expect(pool.getVO(0)!.level).toBe(3);
    });

    test('getVO() leaves a slot written through fromBuffersData() as it was', () => {
      const source = new VertexObjectPool<Leveled>(leveledDescription, 4);
      source.createFromAttributes({level: [3]});
      const data = source.toBuffersData();

      const pool = new VertexObjectPool<Leveled>(leveledDescription, 4);
      pool.fromBuffersData(data);

      expect(pool.getVO(0)!.level).toBe(3);
    });

    test('getVO() of a slot createVO() handed out does not run the hook again', () => {
      const pool = new VertexObjectPool<Leveled>(leveledDescription, 4);
      const hook = vi.spyOn(Leveled.prototype, voInitialize);
      try {
        const vo = pool.createVO()!;

        expect(pool.getVO(0)).toBe(vo);
        expect(hook).toHaveBeenCalledTimes(1);
      } finally {
        hook.mockRestore();
      }
    });
  });

  describe('getVO()', () => {
    test('answers undefined for an index that names no used slot', () => {
      const pool = new VertexObjectPool<MyVertexObject>(descriptor, 10);
      pool.usedCount = 2;

      expect(pool.getVO(-1)).toBeUndefined();
      expect(pool.getVO(0.5)).toBeUndefined();
      expect(pool.getVO(NaN)).toBeUndefined();
      expect(pool.getVO(pool.usedCount)).toBeUndefined();

      pool.usedCount = 0;
      const vo = pool.createVO()!;

      expect(VOUtils.getIndex(vo), 'getVO(-1) left no stray entry behind').toBe(0);
      expect(pool.usedCount).toBe(1);
    });

    test('materializing a vertex object in a slot that was filled from attributes marks nothing for upload', () => {
      const pool = new VertexObjectPool<MyVertexObject>(descriptor, 10);
      pool.createFromAttributes({bar: [1, 1, 1, 1, 2, 2, 2, 2]});

      const serials = new Map(Array.from(pool.buffer.buffers, ([name, buffer]) => [name, buffer.serial]));

      // the slot holds no vertex object yet, so this is the first one to reach it — and reading a
      // slot changes none of its data
      expect(pool.getVO(1)).toBeDefined();

      for (const [name, buffer] of pool.buffer.buffers) {
        expect(buffer.serial, name).toBe(serials.get(name));
      }
    });
  });

  describe('input the layout cannot hold', () => {
    test('a pool refuses a capacity that is not a whole number of 0 or more and names it', () => {
      // a string per case, not one RegExp: the text of 1.5 holds a dot
      for (const capacity of [1.5, -1, NaN]) {
        const build = () => new VertexObjectPool(descriptor, capacity);
        expect(build, String(capacity)).toThrow(
          new RangeError(`VOBufferPool: capacity must be a whole number of 0 or more, got ${capacity}`),
        );
      }

      const buffersData = new VertexObjectPool(descriptor, 2).toBuffersData();
      const build = () => new VertexObjectPool(descriptor, {...buffersData, capacity: 1.5});
      expect(build).toThrow(new RangeError('VOBufferPool: buffersData.capacity must be a whole number of 0 or more, got 1.5'));
    });

    test('fromBuffersData() refuses an array of another type and leaves the pool as it was', () => {
      const pool = new VertexObjectPool<MyVertexObject>(descriptor, 4);
      pool.usedCount = 2;
      const before = pool.buffer.buffers.get('dynamic_float32')!.typedArray;
      const buffersData = new VertexObjectPool(descriptor, 4).toBuffersData();

      const write = () =>
        pool.fromBuffersData({
          ...buffersData,
          usedCount: 3,
          buffers: {...buffersData.buffers, dynamic_float32: new Uint32Array(4 * 4 * 3)},
        });

      expect(write).toThrow(
        new TypeError(
          'VOBufferPool#fromBuffersData(): buffer "dynamic_float32" holds float32 data and takes a Float32Array, got Uint32Array',
        ),
      );
      expect(pool.usedCount).toBe(2);
      expect(pool.buffer.buffers.get('dynamic_float32')!.typedArray).toBe(before);
    });

    test('fromBuffersData() refuses an array longer than the layout and leaves the pool as it was', () => {
      const pool = new VertexObjectPool<MyVertexObject>(descriptor, 4);
      pool.usedCount = 2;
      const before = pool.buffer.buffers.get('static_float32')!.typedArray;
      const buffersData = new VertexObjectPool(descriptor, 4).toBuffersData();

      const write = () =>
        pool.fromBuffersData({
          ...buffersData,
          usedCount: 3,
          buffers: {...buffersData.buffers, static_float32: new Float32Array(4 * 4 * 4 + 1)},
        });

      expect(write).toThrow(
        new RangeError(
          'VOBufferPool#fromBuffersData(): buffer "static_float32" takes at most 64 elements (capacity × vertexCount × itemSize), got 65',
        ),
      );
      expect(pool.usedCount).toBe(2);
      expect(pool.buffer.buffers.get('static_float32')!.typedArray).toBe(before);
    });

    test('fromBuffersData() names itself and both capacities for buffers data of another size', () => {
      const pool = new VertexObjectPool<MyVertexObject>(descriptor, 4);
      const buffersData = new VertexObjectPool(descriptor, 2).toBuffersData();

      const write = () => pool.fromBuffersData(buffersData);

      expect(write, 'the message names the class, the method and the two values').toThrow(
        new RangeError('VOBufferPool#fromBuffersData(): buffersData.capacity must be the capacity of this pool, 4, got 2'),
      );
    });
  });

  describe('toBuffersData()', () => {
    test('toBuffersData() hands out the arrays of the pool', () => {
      const pool = new VertexObjectPool(descriptor, 4);

      const buffersData = pool.toBuffersData();

      for (const [name, typedArray] of Object.entries(buffersData.buffers)) {
        expect(typedArray).toBe(pool.buffer.buffers.get(name)!.typedArray);
      }
    });

    test('toBuffersData({copy: true}) hands out arrays the pool does not hold', () => {
      const pool = new VertexObjectPool(descriptor, 4);

      const buffersData = pool.toBuffersData({copy: true});

      for (const [name, typedArray] of Object.entries(buffersData.buffers)) {
        const poolArray = pool.buffer.buffers.get(name)!.typedArray!;
        expect(typedArray).not.toBe(poolArray);
        expect(typedArray).toEqual(poolArray);
        expect(typedArray.constructor).toBe(poolArray.constructor);

        (typedArray as Float32Array).fill(123);
        expect(poolArray, 'a write into the copy does not change the pool').not.toEqual(typedArray);
      }
    });
  });

  describe('geometry attachments', () => {
    const makePool = () => new VertexObjectPool<VO>(descriptor, 10);

    /** A pool whose attribute names are its own, so a route to it fits next to the routes of makePool(). */
    const makeOtherPool = (attrName = 'somethingElse') =>
      new VertexObjectPool<VO>({vertexCount: 1, attributes: {[attrName]: {size: 1, type: 'float32'}}}, 10);

    // reads the geometry side of the attachment: which attributes still point into the
    // typed arrays of this pool, regardless of how the geometry books its attachments.
    // Two pools that share their typed arrays are indistinguishable here, and so are two
    // routes to the same pool — for the question which route owns a slot, use bufferInSlot()
    const attributesBackedBy = (geometry: BufferGeometry, pool: VOBufferPool): string[] => {
      const typedArrays = new Set(Array.from(pool.buffer.buffers.values()).map((buffer) => buffer.typedArray));
      return Object.entries(geometry.attributes)
        .filter(([, attr]) => {
          const bufAttr = (attr as InterleavedBufferAttribute).isInterleavedBufferAttribute
            ? (attr as InterleavedBufferAttribute).data
            : (attr as BufferAttribute);
          return typedArrays.has(bufAttr.array);
        })
        .map(([attrName]) => attrName)
        .sort();
    };

    /** The buffer behind the attribute that currently sits in the slot `attrName`. */
    const bufferInSlot = (geometry: BufferGeometry, attrName: string): BufferLike | undefined => {
      const attr = geometry.getAttribute(attrName);
      if (attr == null) return undefined;
      return (attr as InterleavedBufferAttribute).isInterleavedBufferAttribute
        ? (attr as InterleavedBufferAttribute).data
        : (attr as BufferAttribute);
    };

    /** The buffer the route `name` built for the attribute `attrName`. */
    const bufferOfRoute = (geometry: InstancedVOBufferGeometry, name: string, attrName: string): BufferLike => {
      const {bufferName} = geometry.extraInstancedPools.get(name)!.buffer.bufferAttributes.get(attrName)!;
      return geometry.extraInstancedBuffers.get(name)!.get(bufferName)!;
    };

    test('an instanced geometry holds both its base and its instanced pool', () => {
      const basePool = makePool();
      const instancedPool = makePool();

      const geometry = new InstancedVOBufferGeometry(instancedPool, 10, basePool, 10);

      expect(basePool.isAttachedToGeometry).toBe(true);
      expect(instancedPool.isAttachedToGeometry).toBe(true);

      geometry.dispose();

      expect(basePool.isAttachedToGeometry).toBe(false);
      expect(instancedPool.isAttachedToGeometry).toBe(false);
    });

    test('a repeated dispose() does not release a pool a second time', () => {
      const pool = makePool();

      const first = new VertexObjectGeometry(pool, 10);
      const second = new VertexObjectGeometry(pool, 10);

      first.dispose();
      first.dispose();

      // the second geometry still has its attributes on this pool
      expect(pool.isAttachedToGeometry).toBe(true);
      expect(() => pool.resize(20)).toThrow();

      second.dispose();

      expect(pool.isAttachedToGeometry).toBe(false);
      expect(() => pool.resize(20)).not.toThrow();
    });

    test('attachInstancedPool() holds the pool until detachInstancedPool() gives it back', () => {
      const geometry = new InstancedVOBufferGeometry(makePool(), 10, makePool(), 10);
      const extraPool = makeOtherPool();

      geometry.attachInstancedPool('extra', extraPool);

      expect(extraPool.isAttachedToGeometry).toBe(true);
      expect(() => extraPool.resize(20)).toThrow();

      expect(attributesBackedBy(geometry, extraPool)).toEqual(['somethingElse']);

      geometry.detachInstancedPool('extra');

      // giving the attachment back means giving up the attributes too: a resize() swaps the
      // pool's typed arrays, and an attribute left behind would keep reading the old ones
      expect(attributesBackedBy(geometry, extraPool)).toEqual([]);
      expect(extraPool.isAttachedToGeometry).toBe(false);
      expect(() => extraPool.resize(20)).not.toThrow();
    });

    test('detachInstancedPool() leaves the attributes of the other pools alone', () => {
      const basePool = makePool();
      const instancedPool = makePool();
      const geometry = new InstancedVOBufferGeometry(instancedPool, 10, basePool, 10);

      const extraPool = makeOtherPool();

      geometry.attachInstancedPool('extra', extraPool);
      geometry.detachInstancedPool('extra');

      expect(attributesBackedBy(geometry, extraPool)).toEqual([]);
      expect(attributesBackedBy(geometry, instancedPool)).toEqual(['bar', 'foo', 'plah', 'zack']);
    });

    test('attaching under a name that is already taken releases the attachment of the pool it replaces', () => {
      const geometry = new InstancedVOBufferGeometry(makePool(), 10, makePool(), 10);
      const replaced = makeOtherPool();
      const replacement = makeOtherPool('yetSomethingElse');

      geometry.attachInstancedPool('extra', replaced);
      geometry.attachInstancedPool('extra', replacement);

      expect(replaced.isAttachedToGeometry).toBe(false);
      expect(replacement.isAttachedToGeometry).toBe(true);

      // the replacement covers none of the attribute names of the pool it displaced, so
      // nothing overwrites them and they have to go with the pool they belong to
      expect(attributesBackedBy(geometry, replaced)).toEqual([]);
      expect(attributesBackedBy(geometry, replacement)).toEqual(['yetSomethingElse']);
    });

    test('one pool serving as base and instanced pool at once stays held until the geometry is gone', () => {
      const pool = makePool();

      const geometry = new InstancedVOBufferGeometry(pool, 10, pool, 10);

      expect(pool.isAttachedToGeometry).toBe(true);

      geometry.dispose();

      expect(pool.isAttachedToGeometry).toBe(false);
      expect(() => pool.resize(20)).not.toThrow();
    });

    test('a pool under a second name is refused, and the route that has it keeps everything', () => {
      const geometry = new InstancedVOBufferGeometry(makePool(), 10, makePool(), 10);
      const shared = makeOtherPool();

      geometry.attachInstancedPool('one', shared);

      // a second route would push the attributes of 'one' out of their slots, and what leaves a
      // slot can never be handed back to the renderer
      expect(() => geometry.attachInstancedPool('two', shared)).toThrow();

      expect(shared.isAttachedToGeometry).toBe(true);
      expect(attributesBackedBy(geometry, shared)).toEqual(['somethingElse']);
      expect(bufferInSlot(geometry, 'somethingElse')).toBe(bufferOfRoute(geometry, 'one', 'somethingElse'));

      geometry.detachInstancedPool('one');

      expect(shared.isAttachedToGeometry).toBe(false);
      expect(attributesBackedBy(geometry, shared)).toEqual([]);
    });

    test('the default instanced pool is refused as an extra pool', () => {
      const instancedPool = makePool();
      const geometry = new InstancedVOBufferGeometry(instancedPool, 10, makePool(), 10);

      // the instanced route filled these slots in the constructor, and they stay with it
      expect(() => geometry.attachInstancedPool('again', instancedPool)).toThrow();

      expect(instancedPool.isAttachedToGeometry).toBe(true);
      expect(attributesBackedBy(geometry, instancedPool)).toEqual(['bar', 'foo', 'plah', 'zack']);
    });

    test('dispose() releases an extra pool that it leaves untouched otherwise', () => {
      const geometry = new InstancedVOBufferGeometry(makePool(), 10, makePool(), 10);
      const extraPool = makeOtherPool();

      geometry.attachInstancedPool('extra', extraPool, {autoDispose: false});
      extraPool.createVO();

      geometry.dispose();

      expect(extraPool.isAttachedToGeometry).toBe(false);
      // autoDispose: false means the caller keeps the buffers, so the pool is still populated
      expect(extraPool.usedCount).toBe(1);
    });
  });

  describe('dispose()', () => {
    // (b) has no subject here: the constructor takes a descriptor and a capacity, not a
    // resource that would need releasing. Both pools allocate everything they hold.

    // (c) every public member behaves after dispose() as its TSDoc says
    test('VOBufferPool: starts as not disposed and toggles isDisposed on dispose()', () => {
      const pool = new VOBufferPool(descriptor, 10);

      expect(pool.isDisposed).toBe(false);

      pool.dispose();

      expect(pool.isDisposed).toBe(true);
    });

    // (a) the buffers the pool built for itself are released
    test('VOBufferPool: resets usedCount and releases typed-array references', () => {
      const pool = new VOBufferPool(descriptor, 10);

      pool.createFromAttributes({bar: [1, 1, 1, 1, 2, 2, 2, 2]});
      expect(pool.usedCount).toBe(2);

      // capture references before dispose so we can verify the pool drops them
      const buffersBefore = Array.from(pool.buffer.buffers.values());
      expect(buffersBefore.length).toBeGreaterThan(0);
      for (const buf of buffersBefore) {
        expect(buf.typedArray).toBeDefined();
      }

      pool.dispose();

      expect(pool.usedCount).toBe(0);
      expect(pool.buffer.buffers.size).toBe(0);
      // the buffer entries we captured before dispose should now have null'd typedArrays
      for (const buf of buffersBefore) {
        expect(buf.typedArray).toBeUndefined();
      }
    });

    // (d) the second call throws nothing and releases nothing a second time
    test('VOBufferPool: dispose() is idempotent', () => {
      const pool = new VOBufferPool(descriptor, 4);

      expect(() => {
        pool.dispose();
        pool.dispose();
        pool.dispose();
      }).not.toThrow();

      expect(pool.isDisposed).toBe(true);
    });

    // (a) the vertex objects the pool handed out are unlinked from the buffer it built
    test('VertexObjectPool: clears buffer reference on every tracked VO', () => {
      const pool = new VertexObjectPool<MyVertexObject>(descriptor, 10);

      const vo0 = pool.createVO()!;
      const vo1 = pool.createVO()!;
      const vo2 = pool.createVO()!;

      expect(vo0[voBuffer]).toBe(pool.buffer);
      expect(vo1[voBuffer]).toBe(pool.buffer);
      expect(vo2[voBuffer]).toBe(pool.buffer);

      pool.dispose();

      expect(vo0[voBuffer]).toBeUndefined();
      expect(vo1[voBuffer]).toBeUndefined();
      expect(vo2[voBuffer]).toBeUndefined();
    });

    // (c) every public member behaves after dispose() as its TSDoc says
    test('VertexObjectPool: getVO() answers nothing after dispose()', () => {
      const pool = new VertexObjectPool<MyVertexObject>(descriptor, 5);

      pool.createVO();
      pool.createVO();

      pool.dispose();

      expect(pool.getVO(0)).toBeUndefined();
      expect(pool.getVO(1)).toBeUndefined();
      // a disposed pool is dead — nothing it handed out can be read or written again
      expect(pool.isDisposed).toBe(true);
    });

    // (d) the second call throws nothing and releases nothing a second time
    test('VertexObjectPool: dispose() is idempotent', () => {
      const pool = new VertexObjectPool<MyVertexObject>(descriptor, 5);

      const vo0 = pool.createVO()!;
      const vo1 = pool.createVO()!;

      expect(() => {
        pool.dispose();
        pool.dispose();
      }).not.toThrow();

      expect(pool.isDisposed).toBe(true);
      expect(vo0[voBuffer]).toBeUndefined();
      expect(vo1[voBuffer]).toBeUndefined();
    });

    test('VertexObjectPool: dispose() while VOs were freed-via-swap still tears the swapped slot down cleanly', () => {
      const pool = new VertexObjectPool<MyVertexObject>(descriptor, 4);

      const vo0 = pool.createVO()!;
      const vo1 = pool.createVO()!;
      const vo2 = pool.createVO()!;

      // Free vo0 → vo2 is swapped into slot 0 (see freeVO()).
      pool.freeVO(vo0);

      expect(vo0[voBuffer]).toBeUndefined();
      expect(VOUtils.getIndex(vo2)).toBe(0);

      pool.dispose();

      // every VO that survived the freeVO swap must end up unlinked
      expect(vo1[voBuffer]).toBeUndefined();
      expect(vo2[voBuffer]).toBeUndefined();
    });

    // (c) every public member behaves after dispose() as its TSDoc says
    test('VOBufferPool: toBuffersData() and fromBuffersData() refuse a disposed pool', () => {
      const pool = new VOBufferPool(descriptor, 10);
      pool.createFromAttributes({bar: [1, 1, 1, 1, 2, 2, 2, 2]});

      const buffersData = pool.toBuffersData();

      pool.dispose();

      const read = () => pool.toBuffersData();
      expect(read, 'the message names the class and the method').toThrow(/VOBufferPool#toBuffersData\(\)/);
      expect(read, 'the message names the state').toThrow(/disposed/);

      const write = () => pool.fromBuffersData(buffersData);
      expect(write, 'the message names the class and the method').toThrow(/VOBufferPool#fromBuffersData\(\)/);
      expect(write, 'the message names the state').toThrow(/disposed/);
    });

    // (c) every public member behaves after dispose() as its TSDoc says
    test('VOBufferPool: createFromAttributes() refuses a disposed pool', () => {
      const pool = new VOBufferPool(descriptor, 10);

      pool.dispose();

      const create = () => pool.createFromAttributes({bar: [1, 1, 1, 1]});
      expect(create, 'the message names the class and the method').toThrow(/VOBufferPool#createFromAttributes\(\)/);
      expect(create, 'the message names the state').toThrow(/disposed/);
    });

    // (c) every public member behaves after dispose() as its TSDoc says
    test('VOBufferPool: availableCount is zero after dispose()', () => {
      const pool = new VOBufferPool(descriptor, 10);

      expect(pool.availableCount).toBe(10);

      pool.dispose();

      expect(pool.availableCount).toBe(0);
    });

    // (c) every public member behaves after dispose() as its TSDoc says
    test('VertexObjectPool: createVO() answers nothing after dispose() and hands out no slot', () => {
      const pool = new VertexObjectPool<MyVertexObject>(descriptor, 10);

      pool.createVO();
      pool.dispose();

      expect(pool.createVO()).toBeUndefined();
      expect(pool.usedCount, 'a refused slot is not counted').toBe(0);
      expect(pool.availableCount).toBe(0);
      expect(pool.getVO(0), 'nothing landed in the index either').toBeUndefined();
    });

    // (c) every public member behaves after dispose() as its TSDoc says
    test('VertexObjectPool: resize() refuses a disposed pool and leaves it dead', () => {
      const pool = new VertexObjectPool<MyVertexObject>(descriptor, 10);

      pool.createVO();
      pool.dispose();

      const grow = () => pool.resize(20);
      expect(grow, 'the message names the class and the method').toThrow(/VertexObjectPool#resize\(\)/);
      expect(grow, 'the message names the state').toThrow(/disposed/);

      expect(pool.capacity, 'the capacity is untouched').toBe(10);
      expect(pool.buffer.buffers.size, 'no buffers were built for a dead pool').toBe(0);
      expect(pool.isDisposed).toBe(true);
    });

    // (c) every public member behaves after dispose() as its TSDoc says
    test('VOBufferPool: isAttachedToGeometry is false after dispose()', () => {
      const pool = new VertexObjectPool<VO>(descriptor, 10);
      const geometry = new VertexObjectGeometry(pool, 10);

      expect(pool.isAttachedToGeometry).toBe(true);

      pool.dispose();

      expect(pool.isAttachedToGeometry, 'a disposed pool has no buffers left for a geometry to read').toBe(false);

      // the geometry gives the pool up afterwards without complaint
      expect(() => geometry.dispose()).not.toThrow();
    });

    // (c) every public member behaves after dispose() as its TSDoc says
    test('VertexObjectPool: getVO() answers nothing after usedCount was written on a disposed pool', () => {
      const pool = new VertexObjectPool<MyVertexObject>(descriptor, 5);

      pool.createVO();
      pool.dispose();

      // the write falls through, and even a count that came through must not produce a vertex object
      pool.usedCount = 3;

      expect(pool.getVO(0)).toBeUndefined();
      expect(pool.getVO(2)).toBeUndefined();
    });

    // (c) the internal buffer setter keeps the guard its TSDoc names; only resize() writes it in the library
    test('VOBufferPool: a write to buffer falls through on a disposed pool', () => {
      const pool = new VOBufferPool(descriptor, 10);
      const spent = pool.buffer;

      pool.dispose();

      pool.buffer = new VertexObjectBuffer(pool.descriptor, 10);

      expect(pool.buffer, 'a disposed pool keeps the buffer it was disposed with').toBe(spent);
      expect(pool.buffer.buffers.size).toBe(0);
    });

    // (c) every public member behaves after dispose() as its TSDoc says
    test('VOBufferPool: a write to usedCount falls through on a disposed pool, and clear() stays a no-op', () => {
      const pool = new VOBufferPool(descriptor, 10);

      pool.createFromAttributes({bar: [1, 1, 1, 1, 2, 2, 2, 2]});
      expect(pool.usedCount).toBe(2);

      pool.dispose();
      expect(pool.usedCount).toBe(0);

      pool.usedCount = 3;
      expect(pool.usedCount, 'a disposed pool takes no count').toBe(0);

      expect(() => pool.clear()).not.toThrow();
      expect(pool.usedCount).toBe(0);
    });

    // (c) every public member behaves after dispose() as its TSDoc says
    test('VertexObjectPool: containsVO() answers false on a disposed pool, whatever the vertex object points at', () => {
      const pool = new VertexObjectPool<MyVertexObject>(descriptor, 5);
      const vo = pool.createVO()!;

      pool.dispose();

      VOUtils.setBuffer(vo, pool.buffer);

      expect(pool.containsVO(vo)).toBe(false);
    });

    // (c) every public member behaves after dispose() as its TSDoc says
    test('VertexObjectPool: freeVO() stays a no-op on a disposed pool', () => {
      const pool = new VertexObjectPool<MyVertexObject>(descriptor, 5);
      const vo = pool.createVO()!;

      pool.dispose();

      VOUtils.setBuffer(vo, pool.buffer);

      expect(() => pool.freeVO(vo)).not.toThrow();
      expect(pool.usedCount).toBe(0);
      expect(VOUtils.getBuffer(vo), 'freeVO() did not touch the vertex object').toBe(pool.buffer);
    });

    // (e) has no subject here: neither pool creates a signal or an effect.

    // (f) has no subject here: both classes under test are the pool others take slots from,
    // not a holder that borrows one.
  });

  describe('copyVOsInto() and slotMoves, which SpritePicker reads', () => {
    interface Keyed extends VO {
      key: number;
    }
    const keyedDescription: VertexObjectDescription = {attributes: {key: {size: 1}}};

    test('copyVOsInto() copies the vertex objects of the slots in use by slot, leaves a slot without one empty, cuts the array to usedCount and builds none', () => {
      const pool = new VertexObjectPool<Keyed>(keyedDescription, 4);
      const vo0 = pool.createVO()!;
      const vo1 = pool.createVO()!;
      pool.createFromAttributes({key: [7]});
      const hook = vi.fn();
      pool.onCreateVO = hook;
      const stale = {} as Keyed & VO;
      const into: Array<(Keyed & VO) | undefined> = [stale, stale, stale, stale, stale];

      pool.copyVOsInto(into);

      expect(into).toEqual([vo0, vo1, undefined]);
      expect(into).toHaveLength(3);
      expect(into[0]).toBe(vo0);
      expect(into[1]).toBe(vo1);
      expect(hook).not.toHaveBeenCalled();
      // the copy has built nothing ahead of getVO()
      const vo2 = pool.getVO(2)!;
      expect(hook).toHaveBeenCalledOnce();
      expect(hook).toHaveBeenCalledWith(vo2);
    });

    test('copyVOsInto() leaves the array empty on a disposed pool', () => {
      const pool = new VertexObjectPool<Keyed>(keyedDescription, 4);
      pool.createVO();
      pool.createVO();
      pool.dispose();
      const into: Array<(Keyed & VO) | undefined> = [undefined, undefined];

      pool.copyVOsInto(into);

      expect(into).toHaveLength(0);
    });

    test('slotMoves rises with a sort that moves a slot and whenever usedCount goes down, and not with a sort that moves nothing, createVO() or createFromAttributes()', () => {
      const pool = new VertexObjectPool<Keyed>(keyedDescription, 8);
      for (const key of [1, 2, 3, 4, 5]) pool.createVO()!.key = key;
      const step = (what: string, operation: () => unknown, rise: number) => {
        const before = pool.slotMoves;
        operation();
        expect(pool.slotMoves - before, what).toBe(rise);
      };

      step('a sort that moves nothing', () => expect(pool.sortBy('key')).toBe(false), 0);
      step('a sort that moves', () => expect(pool.sortBy('key', {descending: true})).toBe(true), 1);
      step('sortByKeys() that moves', () => expect(pool.sortByKeys([5, 4, 3, 2, 1])).toBe(true), 1);
      step('freeVO() of a slot in the middle', () => pool.freeVO(pool.getVO(2)!), 1);
      step('freeVO() of the last slot', () => pool.freeVO(pool.getVO(pool.usedCount - 1)!), 1);
      step(
        'usedCount going down',
        () => {
          pool.usedCount = 1;
        },
        1,
      );
      step('clear()', () => pool.clear(), 1);
      step('createVO()', () => pool.createVO(), 0);
      step('createFromAttributes()', () => pool.createFromAttributes({key: [9, 8]}), 0);

      const target = new VertexObjectPool<Keyed>(pool.descriptor, 8);
      step('the source of an adoption', () => target.adoptVOs(pool), 1);
    });
  });
});
