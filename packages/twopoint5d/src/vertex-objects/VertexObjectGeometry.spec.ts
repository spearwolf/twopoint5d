import type {BufferAttribute, InterleavedBufferAttribute} from 'three/webgpu';
import {BufferGeometry} from 'three/webgpu';
import {describe, expect, test, vi} from 'vitest';

import {VOBufferGeometry} from './VOBufferGeometry.js';
import {VOBufferPool} from './VOBufferPool.js';
import {VertexObjectDescriptor} from './VertexObjectDescriptor.js';
import {VertexObjectGeometry} from './VertexObjectGeometry.js';
import {VertexObjectPool} from './VertexObjectPool.js';
import type {VO} from './types.js';

describe('VertexObjectGeometry', () => {
  const descriptor = new VertexObjectDescriptor({
    vertexCount: 4,
    indices: [0, 1, 2, 0, 2, 3],

    attributes: {
      position: {
        components: ['x', 'y', 'z'],
        type: 'float32',
        usage: 'dynamic',
      },
      color: {
        components: ['r', 'g', 'b'],
        type: 'float32',
        usage: 'dynamic',
      },
      strength: {
        size: 1,
        type: 'float32',
        usage: 'static',
      },
      impact: {
        size: 1,
        type: 'uint32',
        usage: 'dynamic',
      },
    },
  });

  test('construct with descriptor', () => {
    const geometry = new VertexObjectGeometry(descriptor, 10);

    expect(geometry).toBeDefined();
    expect(geometry.buffers).toBeDefined();

    expect(geometry.buffers.get('dynamic_float32')!.array).toBe(geometry.pool.buffer.buffers.get('dynamic_float32')!.typedArray);
    expect(geometry.buffers.get('static_float32')!.array).toBe(geometry.pool.buffer.buffers.get('static_float32')!.typedArray);
    expect(geometry.buffers.get('dynamic_uint32')!.array).toBe(geometry.pool.buffer.buffers.get('dynamic_uint32')!.typedArray);
  });

  test('index array buffer is created', () => {
    const capacity = 10;
    const geometry = new VertexObjectGeometry(descriptor, capacity);

    expect(geometry.index).toBeDefined();
    expect(geometry.index!.array.length).toBe(descriptor.indices.length * capacity);

    // biome-ignore format: the line breaks lay the numbers out row by row
    expect(Array.from(geometry.index!.array).slice(0, descriptor.indices.length * 3)).toEqual([
      0, 1, 2, 0, 2, 3,
      4, 5, 6, 4, 6, 7,
      8, 9, 10, 8, 10, 11,
    ]);
  });

  test('a description whose indices leave a vertex unused draws every object from its own vertices', () => {
    const geometry = new VertexObjectGeometry(
      {vertexCount: 4, indices: [0, 1, 2], attributes: {position: {components: ['x', 'y', 'z']}}},
      2,
    );

    expect(Array.from(geometry.index!.array)).toEqual([0, 1, 2, 4, 5, 6]);
  });

  test('touch() marks the buffers behind every argument for the next update(), each argument on its own', () => {
    const geometry = new VertexObjectGeometry(descriptor, 10);
    geometry.pool.createVO();
    geometry.update();

    // `strength` is the one static attribute here, and the only buffer that uploads on nothing but a touch
    const staticBuffer = geometry.buffers.get('static_float32')!;
    const settled = staticBuffer.version;

    geometry.update();
    expect(staticBuffer.version, 'nothing touched').toBe(settled);

    geometry.touch('strength');
    expect(staticBuffer.version, 'not before update()').toBe(settled);
    geometry.update();
    expect(staticBuffer.version, 'by attribute name').toBeGreaterThan(settled);

    const byName = staticBuffer.version;
    geometry.touch({static: true}, {static: false});
    geometry.update();
    expect(staticBuffer.version, 'a later {static: false} leaves an earlier {static: true} standing').toBeGreaterThan(byName);

    const byUsage = staticBuffer.version;
    geometry.touch('position', {dynamic: true});
    geometry.update();
    expect(staticBuffer.version, 'names and usage types that do not reach it').toBe(byUsage);
  });

  describe('touch(), touchAttributes() and touchBuffers() refuse what they cannot use, and mark nothing then', () => {
    /** A geometry past its first update(), and the version of its one static buffer, which uploads on a touch alone. */
    const settled = () => {
      const geometry = new VertexObjectGeometry(descriptor, 10);
      geometry.pool.createVO();
      geometry.update();
      const staticBuffer = geometry.buffers.get('static_float32')!;
      const before = staticBuffer.version;
      // after an update(), so that a mark the refused call left standing would show
      const marked = () => {
        geometry.update();
        return staticBuffer.version > before;
      };
      return {geometry, marked};
    };

    test('touch({foo: true}) and touch({}) after it: the first is refused, the second marks nothing, in either order', () => {
      const message = 'VOBufferGeometry#touch(): a usage object takes static, dynamic and stream, got the key "foo"';

      const first = settled();
      expect(() => first.geometry.touch({foo: true} as never)).toThrow(new TypeError(message));
      first.geometry.touch({});
      expect(first.marked(), 'touch({}) after the refused call').toBe(false);

      const second = settled();
      second.geometry.touch({});
      expect(second.marked(), 'touch({}) first').toBe(false);
      expect(() => second.geometry.touch({foo: true} as never)).toThrow(new TypeError(message));
      expect(second.marked(), 'the refused call after it').toBe(false);
    });

    test('refuses a usage object with a key other than static, dynamic and stream, and marks nothing', () => {
      const {geometry, marked} = settled();
      expect(() => geometry.touch('strength', {static: true, foo: true} as never)).toThrow(
        new TypeError('VOBufferGeometry#touch(): a usage object takes static, dynamic and stream, got the key "foo"'),
      );
      expect(() => geometry.touchBuffers({static: true, Static: true} as never)).toThrow(
        new TypeError('VOBufferGeometry#touchBuffers(): a usage object takes static, dynamic and stream, got the key "Static"'),
      );
      expect(marked()).toBe(false);
    });

    test('refuses a usage flag that is neither true nor false', () => {
      const {geometry, marked} = settled();
      expect(() => geometry.touch({static: 1} as never)).toThrow(
        new TypeError('VOBufferGeometry#touch(): static must be true or false, got 1'),
      );
      expect(() => geometry.touchBuffers({static: true, dynamic: 'yes'} as never)).toThrow(
        new TypeError('VOBufferGeometry#touchBuffers(): dynamic must be true or false, got "yes"'),
      );
      expect(marked()).toBe(false);
      geometry.touch({static: true, dynamic: false, stream: undefined});
      expect(marked(), 'true, false and undefined are taken').toBe(true);
    });

    test('refuses an attribute name no route of the geometry carries, also among names it carries, and marks none of them', () => {
      const {geometry, marked} = settled();
      const message = (subject: string) =>
        `${subject}: the geometry has no attribute "strenght"; its attributes are "color", "impact", "position", "strength"`;
      expect(() => geometry.touch('strength', 'strenght')).toThrow(new TypeError(message('VOBufferGeometry#touch()')));
      expect(() => geometry.touchAttributes('strength', 'strenght')).toThrow(
        new TypeError(message('VOBufferGeometry#touchAttributes()')),
      );
      expect(marked()).toBe(false);
    });

    test('refuses an argument that is neither a name nor an object', () => {
      const {geometry, marked} = settled();
      expect(() => geometry.touch('strength', 42 as never)).toThrow(
        new TypeError('VOBufferGeometry#touch(): an argument must be an attribute name or an object of usage types, got 42'),
      );
      expect(() => geometry.touch(null as never)).toThrow(
        new TypeError('VOBufferGeometry#touch(): an argument must be an attribute name or an object of usage types, got null'),
      );
      expect(() => geometry.touchAttributes('strength', {static: true} as never)).toThrow(
        new TypeError('VOBufferGeometry#touchAttributes(): an attribute name must be a string, got {static: true}'),
      );
      expect(() => geometry.touchBuffers('strength' as never)).toThrow(
        new TypeError('VOBufferGeometry#touchBuffers(): the argument must be an object of usage types, got "strength"'),
      );
      expect(marked()).toBe(false);
    });

    test('touches nothing and throws nothing after dispose()', () => {
      const {geometry} = settled();
      geometry.dispose();
      expect(() => {
        geometry.touch('strength', 'strenght', {foo: true} as never, 42 as never);
        geometry.touchAttributes('strenght');
        geometry.touchBuffers(null as never);
      }).not.toThrow();
    });
  });

  test('an attribute whose buffer carries padding reaches the geometry as an interleaved attribute at offset 0', () => {
    const geometry = new VertexObjectGeometry(
      {
        attributes: {
          color: {size: 3, type: 'uint8', normalized: true},
          position: {size: 3},
        },
      },
      4,
    );

    const color = geometry.getAttribute('color') as InterleavedBufferAttribute;
    expect(color.isInterleavedBufferAttribute).toBe(true);
    expect(color.data.stride).toBe(4);
    expect(color.itemSize).toBe(3);
    expect(color.offset).toBe(0);
    expect(color.normalized).toBe(true);

    const position = geometry.getAttribute('position') as BufferAttribute;
    expect(position.isBufferAttribute).toBe(true);
    expect(position.itemSize).toBe(3);
  });

  test('every attribute three draws from starts on a 4-byte boundary of a stride that is a multiple of 4 bytes', () => {
    const geometry = new VertexObjectGeometry(
      {
        vertexCount: 4,
        indices: [0, 1, 2, 0, 2, 3],
        attributes: {
          base: {size: 3, type: 'uint8', normalized: true},
          tint: {size: 3, type: 'uint8', normalized: true},
          level: {size: 1, type: 'int16'},
          normal: {size: 3, type: 'int16', normalized: true},
          uv0: {size: 3, type: 'float16'},
          uv1: {size: 3, type: 'float16'},
          position: {size: 3},
        },
      },
      4,
    );

    // WebGPU takes a vertex buffer layout only when its arrayStride is a multiple of 4 bytes and
    // every attribute starts on a multiple of min(4, the byte size of its format); three widens the
    // format of an attribute of more than one value to whole 4 bytes, so a start on a multiple of 4
    // bytes is what every attribute here needs
    const names = Object.keys(geometry.attributes);
    expect(names.sort()).toEqual(['base', 'level', 'normal', 'position', 'tint', 'uv0', 'uv1']);

    for (const name of names) {
      const attr = geometry.getAttribute(name) as BufferAttribute | InterleavedBufferAttribute;
      const bpe = attr.array.BYTES_PER_ELEMENT;
      if ((attr as InterleavedBufferAttribute).isInterleavedBufferAttribute) {
        const interleaved = attr as InterleavedBufferAttribute;
        expect((interleaved.offset * bpe) % 4, `${name}: offset in bytes`).toBe(0);
        expect((interleaved.data.stride * bpe) % 4, `${name}: stride in bytes`).toBe(0);
      } else {
        expect((attr.itemSize * bpe) % 4, `${name}: stride in bytes`).toBe(0);
      }
    }
  });

  test.each([
    ['VOBufferGeometry', (pool: VertexObjectPool<VO>, capacity: number) => new VOBufferGeometry(pool, capacity)],
    ['VertexObjectGeometry', (pool: VertexObjectPool<VO>, capacity: number) => new VertexObjectGeometry(pool, capacity)],
  ])(
    '%s refuses a capacity other than the one of the pool handed in, and leaves the pool alive and unattached',
    (name, build) => {
      const pool = new VertexObjectPool<VO>(descriptor, 10);

      expect(() => build(pool, 1000)).toThrow(RangeError);
      expect(() => build(pool, 1000)).toThrow(`new ${name}(): capacity must be the capacity of the pool handed in, 10, got 1000`);

      expect(pool.isDisposed).toBe(false);
      expect(pool.isAttachedToGeometry).toBe(false);
    },
  );

  test('holds the indices of a pool of up to 65535 vertices in a Uint16Array, and of a larger one in a Uint32Array', () => {
    // 4 vertices per object: 16383 objects are 65532 vertices, 16384 are 65536
    const small = new VertexObjectGeometry(descriptor, 16383);
    const large = new VertexObjectGeometry(descriptor, 16384);

    expect(small.index!.array).toBeInstanceOf(Uint16Array);
    expect(small.index!.array.at(-1)).toBe(65531);
    expect(large.index!.array).toBeInstanceOf(Uint32Array);
    expect(large.index!.array.at(-1)).toBe(65535);

    small.dispose();
    large.dispose();
  });

  describe('a pool that has been disposed', () => {
    test('the constructor refuses it', () => {
      const pool = new VertexObjectPool<VO>(descriptor, 10);
      pool.dispose();

      const build = () => new VertexObjectGeometry(pool, 10);
      expect(build, 'the message names the class').toThrow(/VOBufferGeometry/);
      expect(build, 'the message names the state').toThrow(/disposed/);
    });
  });

  describe('a constructor that throws', () => {
    /** The pools built for `descriptor` that `dispose` saw a call on, each once. */
    const disposedPoolsOf = (dispose: {mock: {contexts: unknown[]}}, descriptor: VertexObjectDescriptor) => [
      ...new Set((dispose.mock.contexts as VOBufferPool[]).filter((pool) => pool.descriptor === descriptor)),
    ];

    // the descriptor has indices, so setIndex() runs through before the first setAttribute()
    const failSetAttribute = () =>
      vi.spyOn(BufferGeometry.prototype, 'setAttribute').mockImplementation(() => {
        throw new Error('setAttribute');
      });

    test('new VOBufferGeometry() disposes the pool it built from the descriptor', () => {
      const dispose = vi.spyOn(VOBufferPool.prototype, 'dispose');
      failSetAttribute();

      expect(() => new VOBufferGeometry(descriptor, 10)).toThrow('setAttribute');

      const built = disposedPoolsOf(dispose, descriptor);
      expect(built).toHaveLength(1);
      expect(built[0]!.isDisposed).toBe(true);
    });

    test('new VOBufferGeometry() leaves a pool handed in alive and unattached', () => {
      const handedIn = new VertexObjectPool<VO>(descriptor, 10);
      const setAttribute = failSetAttribute();

      expect(() => new VOBufferGeometry(handedIn, 10)).toThrow('setAttribute');
      setAttribute.mockRestore();

      expect(handedIn.isDisposed).toBe(false);
      expect(handedIn.isAttachedToGeometry).toBe(false);
      expect(() => handedIn.resize(20)).not.toThrow();
      expect(handedIn.capacity).toBe(20);
    });

    test('new VertexObjectGeometry() disposes the VertexObjectPool it built from the descriptor', () => {
      const dispose = vi.spyOn(VOBufferPool.prototype, 'dispose');
      failSetAttribute();

      expect(() => new VertexObjectGeometry(descriptor, 10)).toThrow('setAttribute');

      const built = disposedPoolsOf(dispose, descriptor);
      expect(built).toHaveLength(1);
      expect(built[0]).toBeInstanceOf(VertexObjectPool);
      expect(built[0]!.isDisposed).toBe(true);
    });

    test('new VertexObjectGeometry() leaves a pool handed in alive and unattached', () => {
      const handedIn = new VertexObjectPool<VO>(descriptor, 10);
      const setAttribute = failSetAttribute();

      expect(() => new VertexObjectGeometry(handedIn, 10)).toThrow('setAttribute');
      setAttribute.mockRestore();

      expect(handedIn.isDisposed).toBe(false);
      expect(handedIn.isAttachedToGeometry).toBe(false);
      expect(() => handedIn.resize(20)).not.toThrow();
      expect(handedIn.capacity).toBe(20);
    });
  });
});
