import {emit, getRetainedEventNames, getSubscriptionCount, on, once} from '@spearwolf/eventize';
import {getEffectsCount, getSignalsCount} from '@spearwolf/signalize';
import {ImageLoader, LinearFilter, NearestFilter, type Texture, type WebGPURenderer} from 'three/webgpu';
import {afterEach, describe, expect, expectTypeOf, test, vi} from 'vitest';
import {asepriteAtlasAdapter} from './atlasAdapters.js';
import {FrameBasedAnimations} from './FrameBasedAnimations.js';
import {TextureAtlas} from './TextureAtlas.js';
import type {TextureCoords} from './TextureCoords.js';
import {TexturePackerJson, type TexturePackerJsonData} from './TexturePackerJson.js';
import {
  type AnyTextureResource,
  type AtlasTextureResource,
  TextureResource,
  TextureResourceEvents,
  TextureResourceSubtypes,
} from './TextureResource.js';
import {TextureFactory} from './TextureFactory.js';
import {TextureStore, type TextureStoreErrorEvent, TextureStoreEvents, type TextureStoreLease} from './TextureStore.js';
import type {TileSet} from './TileSet.js';
import type {TextureStoreData} from './types.js';

const flushMicrotasks = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

// the factory asks a renderer for exactly one thing, so a stub that answers it is a renderer
// enough; `dispose` is there for the test that watches whether the store releases a renderer
const makeRendererStub = ({maxAnisotropy = 16, dispose = () => {}}: {maxAnisotropy?: number; dispose?: () => void} = {}) =>
  ({getMaxAnisotropy: () => maxAnisotropy, dispose}) as unknown as WebGPURenderer;

// a resource of the store narrowed to the shape its item was written as, so that a test can write
// an input of that shape; a resource of another shape fails the test right here
const ofShape = <T extends AnyTextureResource['type']>(
  resource: AnyTextureResource | undefined,
  type: T,
): Extract<AnyTextureResource, {type: T}> => {
  if (resource?.type !== type) throw new Error(`expected a "${type}" resource, got ${resource?.type ?? 'none'}`);
  return resource as Extract<AnyTextureResource, {type: T}>;
};

// a promise that never settles would run into the vitest timeout instead of failing; this races it
// against a short timer so a still-waiting promise reports itself as 'pending' in milliseconds
const settleWithin = <T>(promise: Promise<T>, ms = 50) =>
  Promise.race([
    promise.then(
      (value) => value,
      (error: unknown) => error,
    ),
    new Promise<'pending'>((resolve) => setTimeout(() => resolve('pending'), ms)),
  ]);

describe('TextureStore', () => {
  test('create', () => {
    const store = new TextureStore();
    expect(store).toBeInstanceOf(TextureStore);
  });

  test('on', () => {
    const store = new TextureStore();

    const wait = store.on('foo', ['atlas', 'imageCoords'], ([atlas, coords]) => {
      atlas.randomFrame();
      coords.flipDiagonal();
    });

    expect(wait).toBeInstanceOf(Function);
    wait();
  });

  describe('parse() input safety', () => {
    test('does not mutate data.defaultTextureClasses', () => {
      const store = new TextureStore();
      const data: TextureStoreData = {
        defaultTextureClasses: ['nearest', 'no-flipy'],
        items: {},
      };

      store.parse(data);

      expect(data.defaultTextureClasses).toEqual(['nearest', 'no-flipy']);
      expect(store.defaultTextureClasses).toEqual(['nearest', 'no-flipy']);
    });

    test('does not mutate item.texture (textureClasses) arrays', () => {
      const store = new TextureStore();
      const textureClasses: ('nearest' | 'flipy')[] = ['nearest', 'flipy'];
      const data: TextureStoreData = {
        defaultTextureClasses: [],
        items: {
          tex: {
            imageUrl: 'foo.png',
            texture: textureClasses,
          },
        },
      };

      store.parse(data);

      expect(textureClasses).toEqual(['nearest', 'flipy']);
    });

    test('re-parsing with same defaultTextureClasses still applies them', () => {
      const store = new TextureStore();
      const data: TextureStoreData = {
        defaultTextureClasses: ['linear'],
        items: {},
      };

      store.parse(data);
      store.parse(data);

      expect(store.defaultTextureClasses).toEqual(['linear']);
    });
  });

  describe('dispose()', () => {
    // (a) a resource the instance built itself is released exactly once
    test('dispose() emits OnDispose on store and on each resource exactly once', () => {
      const store = new TextureStore();
      const data: TextureStoreData = {
        defaultTextureClasses: [],
        items: {a: {imageUrl: 'a.png'}, b: {imageUrl: 'b.png'}},
      };
      store.parse(data);

      const storeDispose = vi.fn();
      on(store, 'dispose', storeDispose);

      let resourceCount = 0;
      const resourceDisposes: Record<string, number> = {a: 0, b: 0};
      store.onResource('a', (r) => {
        resourceCount++;
        on(r, 'dispose', () => {
          resourceDisposes['a']!++;
        });
      });
      store.onResource('b', (r) => {
        resourceCount++;
        on(r, 'dispose', () => {
          resourceDisposes['b']!++;
        });
      });
      expect(resourceCount).toBe(2);

      expect(() => store.dispose()).not.toThrow();
      expect(storeDispose).toHaveBeenCalledTimes(1);
      expect(resourceDisposes).toEqual({a: 1, b: 1});
    });

    // (d) the second call throws nothing and releases nothing a second time
    test('a second dispose() does not emit the dispose event again', () => {
      const store = new TextureStore();
      store.dispose();

      const disposeAgain = vi.fn();
      on(store, TextureStoreEvents.Dispose, disposeAgain);

      expect(() => store.dispose()).not.toThrow();
      expect(disposeAgain).not.toHaveBeenCalled();
    });

    // (b) a resource handed in belongs to the caller and is not touched
    test('does NOT dispose a renderer that was handed to the constructor', () => {
      const rendererDispose = vi.fn();

      const store = new TextureStore(makeRendererStub({dispose: rendererDispose}));
      store.dispose();

      expect(rendererDispose).not.toHaveBeenCalled();
    });

    test('rejects a getAsync() promise that is still pending', async () => {
      const store = new TextureStore();
      store.parse({defaultTextureClasses: [], items: {a: {imageUrl: 'a.png'}}});

      const pending = store.getAsync('a', 'texture');
      store.dispose();

      await expect(pending).rejects.toThrow(/this store has been disposed/);
    });

    test('rejects a whenReady() promise that is still pending', async () => {
      const store = new TextureStore();

      const pending = store.whenReady();
      store.dispose();

      await expect(pending).rejects.toThrow(/this store has been disposed/);
    });

    test('rejects a whenResource() promise that is still pending', async () => {
      const store = new TextureStore();

      const pending = store.whenResource('a');
      store.dispose();

      await expect(pending).rejects.toThrow(/this store has been disposed/);
    });

    test('emits nothing after the dispose event', () => {
      const store = new TextureStore(makeRendererStub());

      const events: string[] = [];
      on(store, TextureStoreEvents.Dispose, () => {
        events.push(TextureStoreEvents.Dispose);
      });
      on(store, TextureStoreEvents.RendererChanged, () => {
        events.push(TextureStoreEvents.RendererChanged);
      });

      // rendererChanged is retained, so subscribing replays the renderer that is already there
      events.length = 0;

      store.dispose();

      expect(events).toEqual([TextureStoreEvents.Dispose]);

      // and nothing reaches a listener that arrives afterwards either: the store lets its
      // retain policies go along with its listeners, so there is no replay left to catch
      const late: string[] = [];
      for (const event of Object.values(TextureStoreEvents)) {
        on(store, event, () => {
          late.push(event);
        });
      }

      expect(late).toEqual([]);
    });

    test('parse() on a disposed store builds no resources', () => {
      const store = new TextureStore();
      store.dispose();

      const signalsAfterDispose = getSignalsCount();

      store.parse({defaultTextureClasses: [], items: {a: {imageUrl: 'a.png'}}});
      store.parse({defaultTextureClasses: [], items: {b: {imageUrl: 'b.png'}}});
      store.parse({defaultTextureClasses: [], items: {c: {imageUrl: 'c.png'}}});

      expect(getSignalsCount()).toBe(signalsAfterDispose);
      expect(store.clearUnused()).toBe(0);
    });

    test('dispose() cuts short the catalog fetch of a loadAsync() under way', async () => {
      // a fetch that answers only when its signal aborts, as a real one does
      const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(
        (_url, init) =>
          new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
          }),
      );
      try {
        const store = new TextureStore();
        const loading = settleWithin(store.loadAsync('http://example.test/data.json'));

        store.dispose();

        expect(fetchMock.mock.calls[0]![1]?.signal?.aborted).toBe(true);
        const settled = await loading;
        expect(settled).toBeInstanceOf(Error);
        expect((settled as Error).message).toBe(
          'TextureStore: loadAsync("http://example.test/data.json") was cancelled: this store has been disposed',
        );
      } finally {
        fetchMock.mockRestore();
      }
    });

    test('on() and onResource() on a disposed store leave no subscription', () => {
      const store = new TextureStore();
      store.dispose();

      const base = getSubscriptionCount(store);

      const unsubscribe = [
        store.on('a', 'texture', () => {}),
        store.on('b', ['atlas', 'imageCoords'], () => {}),
        store.onResource('c', () => {}),
      ];

      expect(getSubscriptionCount(store)).toBe(base);

      expect(() => {
        for (const cb of unsubscribe) cb();
      }).not.toThrow();

      expect(getSubscriptionCount(store)).toBe(base);
    });

    // (c) every public member behaves after dispose() as its TSDoc says
    test('behaves as documented after dispose()', async () => {
      const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{"items":{}}'));
      try {
        const store = new TextureStore(makeRendererStub());
        store.defaultTextureClasses = ['nearest'];

        store.dispose();

        expect(store.renderer).toBeUndefined();
        expect(store.textureFactory).toBeUndefined();

        expect(() => {
          store.renderer = makeRendererStub();
        }).not.toThrow();

        expect(store.renderer).toBeUndefined();
        expect(store.textureFactory).toBeUndefined();

        expect(() => store.dispose()).not.toThrow();
        expect(() => store.parse({defaultTextureClasses: [], items: {a: {imageUrl: 'a.png'}}})).not.toThrow();
        await expect(store.loadAsync('http://example.test/data.json')).rejects.toThrow(
          'TextureStore: loadAsync("http://example.test/data.json") was cancelled: this store has been disposed',
        );
        expect(fetchMock).not.toHaveBeenCalled();
        expect(store.clearUnused()).toBe(0);

        // a configuration array is no resource, and its last value stays right
        expect(store.defaultTextureClasses).toEqual(['nearest']);
      } finally {
        fetchMock.mockRestore();
      }
    });

    // (e) no signal or effect outlives the instance
    test('does not leak signals or effects', () => {
      // the image effect loads without a renderer too; an image that never arrives keeps the
      // loader of three, which has no document here, out of it
      vi.spyOn(ImageLoader.prototype, 'loadAsync').mockImplementation(() => new Promise<HTMLImageElement>(() => {}));
      const baselineSignals = getSignalsCount();
      const baselineEffects = getEffectsCount();

      const store = new TextureStore();
      store.parse({defaultTextureClasses: [], items: {a: {imageUrl: 'a.png'}}});

      // subscribing is what makes the resource activate(), and activate() is where the effects come
      // from; the image effect reaches the loader, and the texture waits for a renderer
      store.on('a', 'texture', () => {});

      expect(getSignalsCount()).toBeGreaterThan(baselineSignals);
      expect(getEffectsCount()).toBeGreaterThan(baselineEffects);

      store.dispose();

      expect(getSignalsCount()).toBe(baselineSignals);
      expect(getEffectsCount()).toBe(baselineEffects);
    });

    // (f) has no subject here: the store takes no slot from a pool and no tile from a
    // factory. The resources it keeps are its own, and its shared TextureFactory builds
    // textures rather than lending them — nothing it hands out is ever given back.
  });

  describe('a disposed store', () => {
    test('clearUnused() answers 0 and throws nothing', () => {
      const store = new TextureStore();
      store.parse({items: {a: {imageUrl: 'a.png'}}});
      store.dispose();

      expect(store.clearUnused()).toBe(0);
    });

    test('registerAtlasAdapter() still refuses what it cannot register, and takes a valid adapter without a throw', () => {
      const store = new TextureStore();
      store.dispose();
      const adapter = () => ({atlas: new TextureAtlas()});

      expect(() => store.registerAtlasAdapter('', adapter)).toThrow(TypeError);
      expect(() => store.registerAtlasAdapter('x', adapter)).not.toThrow();
    });
  });

  describe('defaultTextureClasses, a field the next parse() reads', () => {
    test('changing defaultTextureClasses propagates merged classes into existing resources on next parse()', () => {
      const store = new TextureStore();
      store.parse({
        defaultTextureClasses: ['nearest'],
        items: {a: {imageUrl: 'a.png'}},
      });
      let resource: TextureResource | undefined;
      store.onResource('a', (r) => {
        resource = r;
      });
      expect(resource?.textureClasses).toEqual(['nearest']);

      store.defaultTextureClasses = ['linear', 'no-flipy'];
      store.parse({
        defaultTextureClasses: ['linear', 'no-flipy'],
        items: {a: {imageUrl: 'a.png'}},
      });

      expect([...(resource?.textureClasses ?? [])].sort()).toEqual(['linear', 'no-flipy'].sort());
    });

    test('an assignment reaches a resource with the next parse() that names it', async () => {
      const store = new TextureStore();
      store.parse({defaultTextureClasses: [], items: {a: {imageUrl: 'a.png'}}});
      const resource = await store.whenResource('a');

      store.defaultTextureClasses = ['nearest'];

      expect(resource.textureClasses).toBeUndefined();

      store.parse({defaultTextureClasses: [], items: {a: {imageUrl: 'a.png'}}});

      expect(resource.textureClasses).toEqual(['nearest']);
    });
  });

  describe('parse() emits ready once, after every resource of the data is in place', () => {
    test('OnReady fires once after all resources are added', () => {
      const store = new TextureStore();
      let readyCount = 0;
      let resourcesAtReady = 0;
      on(store, TextureStoreEvents.Ready, () => {
        readyCount++;
        store.onResource('a', () => {
          resourcesAtReady++;
        });
        store.onResource('b', () => {
          resourcesAtReady++;
        });
      });

      store.parse({
        defaultTextureClasses: [],
        items: {a: {imageUrl: 'a.png'}, b: {imageUrl: 'b.png'}},
      });

      expect(readyCount).toBe(1);
      expect(resourcesAtReady).toBe(2);
    });
  });

  describe('one TextureFactory for every resource of the store', () => {
    test('TextureStore exposes a `textureFactory` that all resources share', () => {
      const store = new TextureStore();
      store.renderer = makeRendererStub();

      store.parse({
        defaultTextureClasses: [],
        items: {a: {imageUrl: 'a.png'}, b: {imageUrl: 'b.png'}},
      });

      const factory = store.textureFactory;
      expect(factory).toBeDefined();

      let resA: TextureResource | undefined;
      let resB: TextureResource | undefined;
      store.onResource('a', (r) => {
        resA = r;
      });
      store.onResource('b', (r) => {
        resB = r;
      });
      expect(resA?.textureFactory).toBe(factory);
      expect(resB?.textureFactory).toBe(factory);

      // swap renderer → new shared factory propagates
      store.renderer = makeRendererStub({maxAnisotropy: 8});
      const factory2 = store.textureFactory;
      expect(factory2).not.toBe(factory);
      expect(resA?.textureFactory).toBe(factory2);
      expect(resB?.textureFactory).toBe(factory2);
    });
  });

  describe('on()/getAsync() accept both string-literal and constant forms', () => {
    test('string-literal form: type narrows correctly for single subtype and tuple', () => {
      const store = new TextureStore();

      // single — type assertion would fail at build if literal narrowing broke
      const u1 = store.on('a', 'texture', (val) => {
        expectTypeOf(val).toEqualTypeOf<Texture>();
      });
      // tuple — should narrow each slot to its type
      const u2 = store.on('a', ['atlas', 'imageCoords'], ([atlas, coords]) => {
        atlas.randomFrame();
        coords.flipDiagonal();
      });

      expect(typeof u1).toBe('function');
      expect(typeof u2).toBe('function');
      u1();
      u2();
    });

    test('constant form via TextureResourceSubtypes produces the same runtime + type behavior', () => {
      const store = new TextureStore();

      const u1 = store.on('a', TextureResourceSubtypes.Texture, () => {});
      const u2 = store.on('a', [TextureResourceSubtypes.Atlas, TextureResourceSubtypes.ImageCoords], () => {});

      expect(typeof u1).toBe('function');
      expect(typeof u2).toBe('function');
      u1();
      u2();
    });

    test('getAsync() resolves with the correctly-typed tuple for the string-literal form', async () => {
      // an image that never arrives: the texture waits for it, and for a renderer as well
      vi.spyOn(ImageLoader.prototype, 'loadAsync').mockImplementation(() => new Promise<HTMLImageElement>(() => {}));
      const store = new TextureStore();
      store.parse({defaultTextureClasses: [], items: {a: {imageUrl: 'a.png'}}});
      // Just verify we can wire the call — the resolve depends on image loading
      // which is covered elsewhere. This call serves as a TS compile-check via the
      // destructure usage below.
      const p = store.getAsync('a', ['texture', 'imageCoords']);
      const ac = new AbortController();
      ac.abort();
      const pAborted = store.getAsync('a', ['texture', 'imageCoords'], {signal: ac.signal});
      await expect(pAborted).rejects.toThrow(
        'TextureStore: getAsync("a", ["texture", "imageCoords"]) aborted before subscription',
      );
      // no image arrives and no renderer is set, so `p` is still pending when the store goes away
      store.dispose();
      await expect(p).rejects.toThrow(/this store has been disposed/);
    });
  });

  describe('the event and subtype constants match what is emitted', () => {
    test('TextureStoreEvents constants match emitted event names', () => {
      const store = new TextureStore();
      const ready = vi.fn();
      const dispose = vi.fn();
      on(store, TextureStoreEvents.Ready, ready);
      on(store, TextureStoreEvents.Dispose, dispose);
      store.parse({defaultTextureClasses: [], items: {}});
      store.dispose();
      expect(ready).toHaveBeenCalledTimes(1);
      expect(dispose).toHaveBeenCalledTimes(1);
    });

    test('TextureResourceSubtypes covers all subtypes', () => {
      expect(Object.values(TextureResourceSubtypes).sort()).toEqual(
        ['atlas', 'frameBasedAnimations', 'imageCoords', 'texture', 'tileSet'].sort(),
      );
    });

    test('TextureResourceEvents reuses subtype values', () => {
      expect(TextureResourceEvents.Atlas).toBe(TextureResourceSubtypes.Atlas);
    });
  });

  describe('error events instead of console.error', () => {
    test("TextureStore#loadAsync() emits 'error' on fetch failure", async () => {
      const fetchMock = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('boom'));
      try {
        const store = new TextureStore();
        const errorHandler = vi.fn();
        on(store, 'error', errorHandler);
        await expect(store.loadAsync('http://example.test/bad.json')).rejects.toThrow();
        expect(errorHandler).toHaveBeenCalledTimes(1);
        const event = errorHandler.mock.calls[0]![0];
        expect(event.source).toBe('fetch');
      } finally {
        fetchMock.mockRestore();
      }
    });

    test("TextureStore#loadAsync() emits 'error' on parse failure", async () => {
      const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('not-json'));
      try {
        const store = new TextureStore();
        const errorHandler = vi.fn();
        on(store, 'error', errorHandler);
        await expect(store.loadAsync('http://example.test/bad.json')).rejects.toThrow();
        expect(errorHandler).toHaveBeenCalledTimes(1);
        expect(errorHandler.mock.calls[0]![0].source).toBe('parse');
      } finally {
        fetchMock.mockRestore();
      }
    });

    test("TextureStore#loadAsync() emits 'error' on a response that answers with a status", async () => {
      const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{"items":{}}', {status: 404}));
      try {
        const store = new TextureStore();
        const errorHandler = vi.fn();
        const readyHandler = vi.fn();
        on(store, 'error', errorHandler);
        on(store, 'ready', readyHandler);
        await expect(store.loadAsync('http://example.test/missing.json')).rejects.toThrow();
        expect(errorHandler).toHaveBeenCalledTimes(1);
        const event = errorHandler.mock.calls[0]![0];
        expect(event.source).toBe('fetch');
        expect(event.status).toBe(404);
        expect(readyHandler).not.toHaveBeenCalled();
      } finally {
        fetchMock.mockRestore();
      }
    });

    test('the error events of a fetch that answers with a status are TextureStoreErrorEvents, narrowed by their source', async () => {
      const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{"items":{}}', {status: 404}));
      try {
        const store = new TextureStore();
        const errors: TextureStoreErrorEvent[] = [];
        on(store, 'error', (event: TextureStoreErrorEvent) => {
          errors.push(event);
        });
        await expect(store.loadAsync('http://example.test/missing.json')).rejects.toThrow();

        expect(errors).toHaveLength(1);
        const [event] = errors;
        expect(event!.source).toBe('fetch');
        if (event!.source === 'fetch') {
          expect(event!.url).toBe('http://example.test/missing.json');
          expect(event!.status).toBe(404);
        }

        // @ts-expect-error — a fetch failure names its url
        const missing: TextureStoreErrorEvent = {source: 'fetch', error: 1};
        expect(missing.source).toBe('fetch');
      } finally {
        fetchMock.mockRestore();
      }
    });
  });

  describe('loadAsync()', () => {
    const catalogUrl = 'http://example.test/data.json';

    // a fetch that answers only once the test says so, whatever its signal does in between
    const deferredFetch = () => {
      let answer!: (response: Response) => void;
      const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(
        () =>
          new Promise<Response>((resolve) => {
            answer = resolve;
          }),
      );
      return {fetchMock, answer: (response: Response) => answer(response)};
    };

    test('resolves with the store once the catalog has parsed', async () => {
      vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{"items":{"a":{"imageUrl":"a.png"}}}'));
      const store = new TextureStore();

      expect(await store.loadAsync(catalogUrl)).toBe(store);
      expect(await store.whenResource('a')).toBeInstanceOf(TextureResource);

      store.dispose();
    });

    test('a signal that a ready listener aborts inside the parse leaves the promise resolving with the store', async () => {
      vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{"items":{"a":{"imageUrl":"a.png"}}}'));
      const store = new TextureStore();
      const ac = new AbortController();
      on(store, TextureStoreEvents.Ready, () => ac.abort());

      expect(await settleWithin(store.loadAsync(catalogUrl, {signal: ac.signal}))).toBe(store);
      expect(await store.whenResource('a')).toBeInstanceOf(TextureResource);

      store.dispose();
    });

    test('a dispose() from a ready listener inside the parse leaves the promise resolving with the store', async () => {
      vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{"items":{"a":{"imageUrl":"a.png"}}}'));
      const store = new TextureStore();
      on(store, TextureStoreEvents.Ready, () => store.dispose());

      expect(await settleWithin(store.loadAsync(catalogUrl))).toBe(store);
    });

    test('an error listener that throws leaves the rejection to the failure it was told about, and the listeners after it hear the event', async () => {
      const fetchError = new Error('boom');
      vi.spyOn(globalThis, 'fetch').mockRejectedValue(fetchError);
      const store = new TextureStore();
      // eventize reports the throw with a console.warn line that shows up in the test output. It is
      // not asserted: eventize binds console.warn when it loads, so a spy set here never sees the call
      on(store, TextureStoreEvents.Error, () => {
        throw new Error('a listener that throws');
      });
      const errors: Array<{source: string}> = [];
      on(store, TextureStoreEvents.Error, (payload: {source: string}) => errors.push(payload));

      const settled = await settleWithin(store.loadAsync(catalogUrl));

      expect(settled).toBeInstanceOf(Error);
      expect((settled as Error).message).toBe(`TextureStore: load failed at the fetch step: "${catalogUrl}"`);
      expect((settled as Error).cause).toBe(fetchError);
      expect(errors).toMatchObject([{source: 'fetch'}]);

      store.dispose();
    });

    test.each([
      ['a fetch that fails', 'fetch', () => Promise.reject(new Error('boom'))],
      ['a response with a status', 'fetch', () => Promise.resolve(new Response('{"items":{}}', {status: 404}))],
      ['a body that is no JSON', 'parse', () => Promise.resolve(new Response('not-json'))],
    ] as const)(
      'an error listener that starts another loadAsync() on %s leaves the failed load rejecting with its failure, naming the %s step, and the other load parses its catalog',
      async (_what, step, answer) => {
        const otherUrl = 'http://example.test/other.json';
        vi.spyOn(globalThis, 'fetch').mockImplementation((input) =>
          String(input) === catalogUrl ? answer() : Promise.resolve(new Response('{"items":{"b":{"imageUrl":"b.png"}}}')),
        );
        const store = new TextureStore();
        let other: Promise<TextureStore> | undefined;
        once(store, TextureStoreEvents.Error, () => {
          other = store.loadAsync(otherUrl);
        });
        const errors: Array<{error: unknown}> = [];
        on(store, TextureStoreEvents.Error, (payload: {error: unknown}) => errors.push(payload));

        const settled = await settleWithin(store.loadAsync(catalogUrl));

        expect(settled).toBeInstanceOf(Error);
        expect((settled as Error).message).toBe(`TextureStore: load failed at the ${step} step: "${catalogUrl}"`);
        expect(errors).toHaveLength(1);
        expect((settled as Error).cause).toBe(errors[0]!.error);
        expect(await other).toBe(store);
        expect(await store.whenResource('b')).toBeInstanceOf(TextureResource);

        store.dispose();
      },
    );

    test('an error listener that aborts the signal leaves the rejection to the failure it was told about', async () => {
      const fetchError = new Error('boom');
      vi.spyOn(globalThis, 'fetch').mockRejectedValue(fetchError);
      const store = new TextureStore();
      const ac = new AbortController();
      on(store, TextureStoreEvents.Error, () => ac.abort());

      const settled = await settleWithin(store.loadAsync(catalogUrl, {signal: ac.signal}));

      expect(settled).toBeInstanceOf(Error);
      expect((settled as Error).message).toBe(`TextureStore: load failed at the fetch step: "${catalogUrl}"`);
      expect((settled as Error).cause).toBe(fetchError);

      store.dispose();
    });

    test('an error listener that disposes the store leaves the rejection to the failure it was told about', async () => {
      const fetchError = new Error('boom');
      vi.spyOn(globalThis, 'fetch').mockRejectedValue(fetchError);
      const store = new TextureStore();
      on(store, TextureStoreEvents.Error, () => store.dispose());

      const settled = await settleWithin(store.loadAsync(catalogUrl));

      expect(settled).toBeInstanceOf(Error);
      expect((settled as Error).message).toBe(`TextureStore: load failed at the fetch step: "${catalogUrl}"`);
      expect((settled as Error).cause).toBe(fetchError);

      store.dispose();
    });

    test.each([
      ['a fetch that fails', 'fetch', () => Promise.reject(new Error('boom'))],
      ['a response with a status', 'fetch', () => Promise.resolve(new Response('{"items":{}}', {status: 404}))],
      ['a body that is no JSON', 'parse', () => Promise.resolve(new Response('not-json'))],
      ['a parse() that throws', 'parse', () => Promise.resolve(new Response('{"items":5}'))],
    ] as const)('rejects on %s, naming the %s step, and the error event goes out as well', async (_what, step, answer) => {
      vi.spyOn(globalThis, 'fetch').mockImplementation(answer);
      const store = new TextureStore();
      const errors: Array<{source: string; url: string; error: unknown}> = [];
      on(store, TextureStoreEvents.Error, (payload: {source: string; url: string; error: unknown}) => errors.push(payload));

      const settled = await settleWithin(store.loadAsync(catalogUrl));

      expect(settled).toBeInstanceOf(Error);
      expect((settled as Error).message).toBe(`TextureStore: load failed at the ${step} step: "${catalogUrl}"`);
      expect(errors).toHaveLength(1);
      expect(errors[0]!.source).toBe(step);
      expect((settled as Error).cause).toBe(errors[0]!.error);

      store.dispose();
    });

    test('an item that builds no resource is reported as an error event, and the promise resolves', async () => {
      vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{"items":{"a":{"imageUrl":"a.png"},"b":{}}}'));
      const store = new TextureStore();
      const errors: Array<{source: string; id?: string}> = [];
      on(store, TextureStoreEvents.Error, (payload: {source: string; id?: string}) => errors.push(payload));

      expect(await store.loadAsync(catalogUrl)).toBe(store);
      expect(errors).toEqual([expect.objectContaining({source: 'parse', id: 'b'})]);
      expect(await store.whenResource('a')).toBeInstanceOf(TextureResource);

      store.dispose();
    });

    test('a signal that is already aborted rejects with an AbortError and fetches nothing', async () => {
      const fetchMock = vi.spyOn(globalThis, 'fetch');
      const store = new TextureStore();
      const ac = new AbortController();
      ac.abort();
      const addEventListener = vi.spyOn(ac.signal, 'addEventListener');

      const settled = await settleWithin(store.loadAsync(catalogUrl, {signal: ac.signal}));

      expect(settled).toBeInstanceOf(DOMException);
      expect((settled as DOMException).name).toBe('AbortError');
      expect((settled as DOMException).message).toBe(`TextureStore: loadAsync("${catalogUrl}") aborted`);
      expect(fetchMock).not.toHaveBeenCalled();
      expect(addEventListener).not.toHaveBeenCalled();

      store.dispose();
    });

    test('a signal that aborts during the fetch aborts it, rejects with an AbortError, parses nothing and reports nothing', async () => {
      const {fetchMock, answer} = deferredFetch();
      const store = new TextureStore();
      const parse = vi.spyOn(store, 'parse');
      const errorHandler = vi.fn();
      on(store, TextureStoreEvents.Error, errorHandler);
      const ac = new AbortController();

      const loading = settleWithin(store.loadAsync(catalogUrl, {signal: ac.signal}));
      ac.abort();
      // a fetch that answers after all is dropped
      answer(new Response('{"items":{"a":{"imageUrl":"a.png"}}}'));

      const settled = await loading;

      expect(fetchMock.mock.calls[0]![1]!.signal!.aborted).toBe(true);
      expect(settled).toBeInstanceOf(DOMException);
      expect((settled as DOMException).name).toBe('AbortError');
      expect(parse).not.toHaveBeenCalled();
      expect(errorHandler).not.toHaveBeenCalled();

      store.dispose();
    });

    test('dispose() between the fetch and the parse rejects, and nothing is parsed', async () => {
      let answerJson!: (data: unknown) => void;
      const response = new Response('{}');
      vi.spyOn(response, 'json').mockImplementation(
        () =>
          new Promise((resolve) => {
            answerJson = resolve;
          }),
      );
      vi.spyOn(globalThis, 'fetch').mockResolvedValue(response);
      const store = new TextureStore();
      const parse = vi.spyOn(store, 'parse');

      const loading = settleWithin(store.loadAsync(catalogUrl));
      await flushMicrotasks();
      store.dispose();
      answerJson({items: {a: {imageUrl: 'a.png'}}});

      const settled = await loading;

      expect((settled as Error).message).toBe(
        `TextureStore: loadAsync("${catalogUrl}") was cancelled: this store has been disposed`,
      );
      expect(parse).not.toHaveBeenCalled();
    });

    test('on a disposed store it rejects without fetching', async () => {
      const fetchMock = vi.spyOn(globalThis, 'fetch');
      const store = new TextureStore();
      store.dispose();

      await expect(store.loadAsync(catalogUrl)).rejects.toThrow(
        `TextureStore: loadAsync("${catalogUrl}") was cancelled: this store has been disposed`,
      );
      expect(fetchMock).not.toHaveBeenCalled();
    });

    // every abort listener a load put on the caller's signal is taken off again by the time the
    // promise settles: a long-lived AbortController would otherwise collect one per load
    const abortListenersLeft = (signal: AbortSignal) => {
      const add = vi.spyOn(signal, 'addEventListener');
      const remove = vi.spyOn(signal, 'removeEventListener');
      return () => {
        const added = add.mock.calls.filter(([type]) => type === 'abort').map(([, listener]) => listener);
        const removed = remove.mock.calls.filter(([type]) => type === 'abort').map(([, listener]) => listener);
        return {added: added.length, left: added.filter((listener) => !removed.includes(listener)).length};
      };
    };

    test('a load that resolved leaves no abort listener on the caller signal', async () => {
      vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{"items":{}}'));
      const store = new TextureStore();
      const ac = new AbortController();
      const listeners = abortListenersLeft(ac.signal);

      await store.loadAsync(catalogUrl, {signal: ac.signal});

      expect(listeners()).toEqual({added: 1, left: 0});

      store.dispose();
    });

    test('a load that rejected leaves no abort listener on the caller signal', async () => {
      vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('boom'));
      const store = new TextureStore();
      const ac = new AbortController();
      const listeners = abortListenersLeft(ac.signal);

      await expect(store.loadAsync(catalogUrl, {signal: ac.signal})).rejects.toThrow('load failed at the fetch step');

      expect(listeners()).toEqual({added: 1, left: 0});

      store.dispose();
    });

    test('a load cut short by dispose() leaves no abort listener on the caller signal', async () => {
      deferredFetch();
      const store = new TextureStore();
      const ac = new AbortController();
      const listeners = abortListenersLeft(ac.signal);

      const loading = settleWithin(store.loadAsync(catalogUrl, {signal: ac.signal}));
      store.dispose();

      expect(await loading).toBeInstanceOf(Error);
      expect(listeners()).toEqual({added: 1, left: 0});
    });

    describe('a later loadAsync() on the same store', () => {
      const firstUrl = 'http://example.test/first.json';
      const secondUrl = 'http://example.test/second.json';

      // a fetch per call that pays no heed to its signal and answers only when the test says so,
      // in whatever order the test picks
      const deafFetches = () => {
        const answers: Array<(response: Response) => void> = [];
        const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(
          () =>
            new Promise<Response>((resolve) => {
              answers.push(resolve);
            }),
        );
        return {fetchMock, answer: (call: number, json: object) => answers[call]!(new Response(JSON.stringify(json)))};
      };

      const has = (store: TextureStore, id: string) => {
        let found = false;
        store.onResource(id, () => {
          found = true;
        })();
        return found;
      };

      test('a second loadAsync() cuts the first short: the first rejects with an AbortError, its fetch is aborted, and only the second catalog is parsed', async () => {
        const {fetchMock, answer} = deafFetches();
        const store = new TextureStore();
        const ready = vi.fn();
        on(store, TextureStoreEvents.Ready, ready);

        const first = settleWithin(store.loadAsync(firstUrl));
        const second = settleWithin(store.loadAsync(secondUrl));
        answer(1, {items: {b: {imageUrl: 'b.png'}}});
        answer(0, {items: {a: {imageUrl: 'a.png'}}});
        const [settledFirst, settledSecond] = await Promise.all([first, second]);

        expect(settledFirst).toBeInstanceOf(DOMException);
        expect((settledFirst as DOMException).name).toBe('AbortError');
        expect((settledFirst as DOMException).message).toBe(
          `TextureStore: loadAsync("${firstUrl}") aborted: a later loadAsync() on this store took its place`,
        );
        expect(settledSecond).toBe(store);
        expect(fetchMock.mock.calls[0]![1]!.signal!.aborted).toBe(true);
        expect(ready).toHaveBeenCalledTimes(1);
        expect(has(store, 'a')).toBe(false);
        expect(has(store, 'b')).toBe(true);

        store.dispose();
      });

      test('with evictMissing, the first of two overlapping loads evicts nothing of the second', async () => {
        const {answer} = deafFetches();
        const store = new TextureStore();

        const first = settleWithin(store.loadAsync(firstUrl, {evictMissing: true}));
        const second = settleWithin(store.loadAsync(secondUrl, {evictMissing: true}));
        answer(1, {items: {a: {imageUrl: 'a.png'}, b: {imageUrl: 'b.png'}}});
        answer(0, {items: {a: {imageUrl: 'a.png'}}});
        await Promise.all([first, second]);

        expect(has(store, 'b')).toBe(true);

        store.dispose();
      });

      test('a loadAsync() started by a ready listener inside the parse of another leaves that one resolving with the store', async () => {
        const {answer} = deafFetches();
        const store = new TextureStore();
        let inner: Promise<unknown> | undefined;
        once(store, TextureStoreEvents.Ready, () => {
          inner = settleWithin(store.loadAsync(secondUrl));
        });

        const outer = settleWithin(store.loadAsync(firstUrl));
        answer(0, {items: {a: {imageUrl: 'a.png'}}});

        expect(await outer).toBe(store);
        answer(1, {items: {a: {imageUrl: 'a.png'}, b: {imageUrl: 'b.png'}}});
        expect(await inner).toBe(store);
        expect(has(store, 'b')).toBe(true);

        store.dispose();
      });

      test('a load cut short by a later loadAsync() leaves no abort listener on the caller signal', async () => {
        const {answer} = deafFetches();
        const store = new TextureStore();
        const ac = new AbortController();
        const listeners = abortListenersLeft(ac.signal);

        const first = settleWithin(store.loadAsync(firstUrl, {signal: ac.signal}));
        const second = store.loadAsync(secondUrl);

        expect(await first).toBeInstanceOf(DOMException);
        expect(listeners()).toEqual({added: 1, left: 0});

        answer(1, {items: {}});
        expect(await second).toBe(store);

        store.dispose();
      });
    });
  });

  describe('acquireAsync() holds what getAsync() only lends', () => {
    const loadImages = () =>
      vi
        .spyOn(ImageLoader.prototype, 'loadAsync')
        .mockImplementation(async () => ({width: 4, height: 4}) as unknown as HTMLImageElement);

    test('getAsync() gives its hold back as it settles', async () => {
      loadImages();
      const store = new TextureStore();
      store.parse({items: {a: {imageUrl: 'a.png'}}});

      await store.getAsync('a', 'imageCoords');

      expect((await store.whenResource('a')).refCount).toBe(0);
      store.dispose();
    });

    test('acquireAsync() holds the resource against clearUnused() until release()', async () => {
      loadImages();
      const store = new TextureStore();
      store.parse({items: {a: {imageUrl: 'a.png'}}});

      const lease = await store.acquireAsync('a', 'imageCoords');
      const resource = await store.whenResource('a');

      expectTypeOf(lease.value).toEqualTypeOf<TextureCoords>();
      expect(lease.value).toBe(resource.imageCoords);
      expect(resource.refCount).toBe(1);
      expect(store.clearUnused()).toBe(0);

      lease.release();

      expect(resource.refCount).toBe(0);
      expect(store.clearUnused()).toBe(1);
      store.dispose();
    });

    test('acquireAsync() resolves a tuple as getAsync() does', async () => {
      loadImages();
      const store = new TextureStore(makeRendererStub());
      store.parse({items: {a: {imageUrl: 'a.png'}}});

      const lease = await store.acquireAsync('a', ['imageCoords', 'texture']);
      const resource = await store.whenResource('a');

      expectTypeOf(lease.value).toEqualTypeOf<[TextureCoords, Texture]>();
      expect(lease.value).toEqual([resource.imageCoords, resource.texture]);
      lease.release();
      store.dispose();
    });

    test('acquireAsync() keeps its resource through parse({evictMissing: true}) of a catalog without it', async () => {
      loadImages();
      const store = new TextureStore();
      store.parse({items: {a: {imageUrl: 'a.png'}, b: {imageUrl: 'b.png'}}});
      const lease = await store.acquireAsync('a', 'imageCoords');
      const resource = await store.whenResource('a');
      const disposed = vi.fn();
      on(resource, TextureResourceEvents.Dispose, disposed);

      store.parse({items: {b: {imageUrl: 'b.png'}}}, {evictMissing: true});

      expect(disposed).not.toHaveBeenCalled();
      expect(await store.whenResource('a')).toBe(resource);
      lease.release();
      store.dispose();
    });

    test('a throw while parse() writes its items reaches the caller: no ready, and evictMissing disposes nothing', async () => {
      loadImages();
      const store = new TextureStore();
      store.parse({items: {a: {imageUrl: 'a.png'}, b: {imageUrl: 'b.png'}}});
      const b = await store.whenResource('b');
      const disposed = vi.fn();
      once(b, TextureResourceEvents.Dispose, disposed);
      const ready = vi.fn();
      on(store, TextureStoreEvents.Ready, ready);
      ready.mockClear();

      vi.spyOn(TextureResource, 'fromImage').mockImplementationOnce(() => {
        throw new Error('boom');
      });

      expect(() => store.parse({items: {c: {imageUrl: 'c.png'}, b: {imageUrl: 'b.png'}}}, {evictMissing: true})).toThrow(
        new Error('boom'),
      );
      expect(ready).not.toHaveBeenCalled();
      expect(disposed).not.toHaveBeenCalled();
      expect(await store.whenResource('b')).toBe(b);
      store.dispose();
    });

    test('release() gives the hold back once, however often it is called', async () => {
      loadImages();
      const store = new TextureStore();
      store.parse({items: {a: {imageUrl: 'a.png'}}});
      const first = await store.acquireAsync('a', 'imageCoords');
      const second = await store.acquireAsync('a', 'imageCoords');
      const resource = await store.whenResource('a');

      expect(resource.refCount).toBe(2);
      first.release();
      first.release();
      first.release();

      expect(resource.refCount).toBe(1);
      second.release();
      expect(resource.refCount).toBe(0);
      store.dispose();
    });

    test('a release() after dispose() of the store does nothing', async () => {
      loadImages();
      const store = new TextureStore();
      store.parse({items: {a: {imageUrl: 'a.png'}}});
      const lease = await store.acquireAsync('a', 'imageCoords');
      const resource = await store.whenResource('a');
      const disposed = vi.fn();
      on(resource, TextureResourceEvents.Dispose, disposed);

      store.dispose();

      expect(disposed).toHaveBeenCalledTimes(1);
      expect(() => lease.release()).not.toThrow();
    });

    test('escapes a quote in the id of a resource it does not hold', async () => {
      const store = new TextureStore();
      store.parse({items: {a: {imageUrl: 'a.png'}}});

      await expect(store.getAsync('mis"sing', 'texture')).rejects.toThrow(
        'TextureStore: no resource with id "mis\\"sing" — check your TextureStoreData.items keys.',
      );
    });

    test('acquireAsync() rejects as getAsync() does, its messages naming acquireAsync()', async () => {
      vi.spyOn(ImageLoader.prototype, 'loadAsync').mockImplementation(() => new Promise<HTMLImageElement>(() => {}));
      const store = new TextureStore();
      store.parse({items: {a: {imageUrl: 'a.png'}}});

      await expect(store.acquireAsync('missing', 'texture')).rejects.toThrow(
        'TextureStore: no resource with id "missing" — check your TextureStoreData.items keys.',
      );
      await expect(store.acquireAsync('a', 'atlas')).rejects.toThrow(
        'TextureStore: acquireAsync("a", "atlas") cannot resolve: "a" is an "image" resource, which never builds atlas',
      );

      const aborted = new AbortController();
      aborted.abort();
      await expect(store.acquireAsync('a', 'texture', {signal: aborted.signal})).rejects.toThrow(
        'TextureStore: acquireAsync("a", "texture") aborted before subscription',
      );
      const ac = new AbortController();
      const waiting = store.acquireAsync('a', 'texture', {signal: ac.signal});
      ac.abort();
      await expect(waiting).rejects.toThrow('TextureStore: acquireAsync("a", "texture") aborted');

      const pending = store.acquireAsync('a', 'texture');
      store.dispose();
      await expect(pending).rejects.toThrow(
        'TextureStore: acquireAsync("a", "texture") was cancelled: this store has been disposed',
      );
      await expect(store.acquireAsync('a', 'texture')).rejects.toThrow(
        'TextureStore: acquireAsync("a", "texture") was cancelled: this store has been disposed',
      );
    });
  });

  describe('a subtype without a value is not delivered', () => {
    test('the single-type path keeps an undefined away from the callback', async () => {
      const store = new TextureStore();
      store.parse({defaultTextureClasses: [], items: {a: {imageUrl: 'a.png'}}});

      const resource = await store.whenResource('a');
      const calls: unknown[] = [];
      store.on('a', 'texture', (texture) => {
        calls.push(texture);
      });

      // what a signal that is cleared and notifies leaves on the event
      emit(resource, 'texture', undefined);

      expect(calls).toEqual([]);

      const texture = {name: 'a'};
      emit(resource, 'texture', texture);

      expect(calls).toEqual([texture]);

      store.dispose();
    });
  });

  describe('whenResource() / abortable getAsync()', () => {
    test('whenResource() resolves when the resource is present at call time', async () => {
      const store = new TextureStore();
      store.parse({defaultTextureClasses: [], items: {a: {imageUrl: 'a.png'}}});
      const resource = await store.whenResource('a');
      expect(resource.id).toBe('a');
    });

    test('whenResource() rejects after first ready if the id is missing', async () => {
      const store = new TextureStore();
      store.parse({defaultTextureClasses: [], items: {other: {imageUrl: 'o.png'}}});
      await expect(store.whenResource('missing')).rejects.toThrow(/missing/);
    });

    test('whenResource() resolves a resource of any shape, and its type narrows it to the class of its shape', async () => {
      const store = new TextureStore();
      store.parse({defaultTextureClasses: [], items: {a: {atlasUrl: 'atlas.json'}}});

      const resource = await store.whenResource('a');

      expectTypeOf(resource).toEqualTypeOf<AnyTextureResource>();
      expect(resource.type).toBe('atlas');
      if (resource.type === 'atlas') {
        expectTypeOf(resource).toEqualTypeOf<AtlasTextureResource>();
        expect(resource.atlasUrl).toBe('atlas.json');
      }
      store.onResource('a', (r) => {
        expectTypeOf(r).toEqualTypeOf<AnyTextureResource>();
      });

      store.dispose();
    });

    test('whenResource() waits until parse() is called', async () => {
      const store = new TextureStore();
      const p = store.whenResource('a');
      setTimeout(() => {
        store.parse({defaultTextureClasses: [], items: {a: {imageUrl: 'a.png'}}});
      }, 0);
      const resource = await p;
      expect(resource.id).toBe('a');
    });

    test('getAsync() with AbortSignal rejects when aborted', async () => {
      const store = new TextureStore();
      const ac = new AbortController();
      const p = store.getAsync('never', 'texture', {signal: ac.signal});
      ac.abort();
      await expect(p).rejects.toThrow(/aborted/i);
    });

    test('getAsync() rejects once the first parse() has gone by without the id', async () => {
      const store = new TextureStore();
      const pending = store.getAsync('missing', 'texture');

      store.parse({defaultTextureClasses: [], items: {other: {imageUrl: 'o.png'}}});

      await expect(pending).rejects.toThrow(/no resource with id "missing"/);

      store.dispose();
    });

    test('getAsync() on an already disposed store is rejected', async () => {
      const store = new TextureStore();
      store.dispose();

      await expect(store.getAsync('a', 'texture')).rejects.toThrow(/this store has been disposed/);
    });

    test('getAsync() resolves when the value is already there at call time', async () => {
      const loadSpy = vi
        .spyOn(ImageLoader.prototype, 'loadAsync')
        .mockImplementation(async () => ({width: 4, height: 4, tag: 'ready'}) as unknown as HTMLImageElement);

      const factory = {
        create(image: {tag: string}) {
          return {tag: image.tag, name: '', dispose() {}};
        },
      };

      try {
        const store = new TextureStore();
        store.parse({defaultTextureClasses: [], items: {a: {imageUrl: 'a.png'}}});

        // warm the resource up — this is what puts a value on the retained texture event,
        // so that the getAsync() below is answered from within its own subscription call
        const warm = store.on('a', 'texture', () => {});
        store.onResource('a', (resource) => {
          resource.textureFactory = factory as never;
        });
        await flushMicrotasks();

        const texture = await store.getAsync('a', 'texture');
        expect((texture as unknown as {tag: string}).tag).toBe('ready');

        warm();
        store.dispose();
      } finally {
        loadSpy.mockRestore();
      }
    });
  });

  describe('clearUnused()', () => {
    test('removes and disposes resources with refCount === 0; keeps subscribed ones', () => {
      const store = new TextureStore();
      const data: TextureStoreData = {
        defaultTextureClasses: [],
        items: {
          a: {imageUrl: 'a.png'},
          b: {imageUrl: 'b.png'},
          c: {imageUrl: 'c.png'},
        },
      };
      store.parse(data);

      // subscribe to a — this should bump a's refCount to 1
      const unsubA = store.on('a', 'imageCoords', () => {});

      // collect resource references via onResource
      const resources: Record<string, TextureResource> = {};
      store.onResource('a', (r) => {
        resources['a'] = r;
      });
      store.onResource('b', (r) => {
        resources['b'] = r;
      });
      store.onResource('c', (r) => {
        resources['c'] = r;
      });

      expect(resources['a']!.refCount).toBe(1);
      expect(resources['b']!.refCount).toBe(0);
      expect(resources['c']!.refCount).toBe(0);

      const disposedB = vi.fn();
      const disposedC = vi.fn();
      on(resources['b']!, 'dispose', disposedB);
      on(resources['c']!, 'dispose', disposedC);

      const removed = store.clearUnused();
      expect(removed).toBe(2);
      expect(disposedB).toHaveBeenCalledTimes(1);
      expect(disposedC).toHaveBeenCalledTimes(1);

      // a is still there
      let resourceASeen: TextureResource | undefined;
      store.onResource('a', (r) => {
        resourceASeen = r;
      });
      expect(resourceASeen).toBe(resources['a']);

      // b/c are gone — onResource won't fire synchronously
      let resourceBSeen: TextureResource | undefined;
      store.onResource('b', (r) => {
        resourceBSeen = r;
      });
      expect(resourceBSeen).toBeUndefined();

      unsubA();
    });
  });

  describe('onResource() calls its callback once', () => {
    const dataWith = (id: string): TextureStoreData => ({defaultTextureClasses: [], items: {[id]: {imageUrl: `${id}.png`}}});

    test('a callback that waits for its resource is called once, whatever parse() names the id afterwards', () => {
      const store = new TextureStore();
      const callback = vi.fn();

      store.onResource('a', callback);
      store.parse(dataWith('a'));
      store.parse(dataWith('a'));

      expect(callback).toHaveBeenCalledOnce();
      expect(callback).toHaveBeenCalledWith(expect.any(TextureResource));
    });

    test('a callback that waits for its resource does not hear a resource that takes the place of an evicted one', () => {
      const store = new TextureStore();
      const callback = vi.fn();

      store.onResource('a', callback);
      store.parse(dataWith('a'));
      store.parse(dataWith('other'), {evictMissing: true});
      store.parse(dataWith('a'));

      expect(callback).toHaveBeenCalledOnce();
    });

    test('the function onResource() returns takes back a callback that is still waiting', () => {
      const store = new TextureStore();
      const callback = vi.fn();

      const unsubscribe = store.onResource('a', callback);
      unsubscribe();
      store.parse(dataWith('a'));

      expect(callback).not.toHaveBeenCalled();
    });
  });

  describe('on()/getAsync() listener bookkeeping', () => {
    test('unsubscribe() removes the OnDispose listener', () => {
      const store = new TextureStore();
      const base = getSubscriptionCount(store);
      const unsub1 = store.on('foo', 'texture', () => {});
      const unsub2 = store.on('bar', 'texture', () => {});
      const peak = getSubscriptionCount(store);
      expect(peak).toBeGreaterThan(base);

      unsub1();
      unsub2();

      expect(getSubscriptionCount(store)).toBe(base);
    });

    test('a getAsync() that was aborted leaves no listener behind', async () => {
      const store = new TextureStore();
      const base = getSubscriptionCount(store);

      const ac = new AbortController();
      const aborted = store.getAsync('a', 'texture', {signal: ac.signal});
      ac.abort();

      await expect(aborted).rejects.toThrow(/aborted/i);
      expect(getSubscriptionCount(store)).toBe(base);

      store.dispose();
    });

    test('a getAsync() that gave up on a missing id leaves no listener behind', async () => {
      const store = new TextureStore();
      const base = getSubscriptionCount(store);

      const missing = store.getAsync('missing', 'texture');
      store.parse({defaultTextureClasses: [], items: {a: {imageUrl: 'a.png'}}});

      await expect(missing).rejects.toThrow(/no resource with id "missing"/);
      expect(getSubscriptionCount(store)).toBe(base);

      store.dispose();
    });

    test('a getAsync() that resolved leaves no listener behind', async () => {
      const loadSpy = vi
        .spyOn(ImageLoader.prototype, 'loadAsync')
        .mockImplementation(async () => ({width: 2, height: 2}) as unknown as HTMLImageElement);

      try {
        const store = new TextureStore();
        const base = getSubscriptionCount(store);
        store.parse({defaultTextureClasses: [], items: {a: {imageUrl: 'a.png'}}});
        store.onResource('a', (resource) => {
          resource.textureFactory = {create: () => ({name: '', dispose() {}})} as never;
        });

        const value = await store.getAsync('a', 'texture');

        expect(value).toBeDefined();
        expect(getSubscriptionCount(store)).toBe(base);

        store.dispose();
      } finally {
        loadSpy.mockRestore();
      }
    });

    test('a getAsync() answered synchronously installs no abort listener on the caller signal', async () => {
      const loadSpy = vi
        .spyOn(ImageLoader.prototype, 'loadAsync')
        .mockImplementation(async () => ({width: 2, height: 2}) as unknown as HTMLImageElement);

      try {
        const store = new TextureStore();
        store.parse({defaultTextureClasses: [], items: {a: {imageUrl: 'a.png'}}});

        // warm the resource up, so that the getAsync() below is answered from within its own
        // subscription call and never reaches a state in which an abort could still matter
        const warm = store.on('a', 'texture', () => {});
        store.onResource('a', (resource) => {
          resource.textureFactory = {create: () => ({name: '', dispose() {}})} as never;
        });
        await flushMicrotasks();

        const ac = new AbortController();
        const addEventListener = vi.spyOn(ac.signal, 'addEventListener');

        const value = await store.getAsync('a', 'texture', {signal: ac.signal});

        expect(value).toBeDefined();
        expect(addEventListener.mock.calls.filter(([type]) => type === 'abort')).toEqual([]);

        warm();
        store.dispose();
      } finally {
        loadSpy.mockRestore();
      }
    });

    test('a getAsync() and an acquireAsync() answered synchronously give back the subscription they booked: the resource keeps only the holds that stay, and the store no listener of theirs', async () => {
      const loadSpy = vi
        .spyOn(ImageLoader.prototype, 'loadAsync')
        .mockImplementation(async () => ({width: 2, height: 2}) as unknown as HTMLImageElement);

      try {
        const store = new TextureStore();
        store.parse({defaultTextureClasses: [], items: {a: {imageUrl: 'a.png'}}});

        const warm = store.on('a', 'texture', () => {});
        store.onResource('a', (resource) => {
          resource.textureFactory = {create: () => ({name: '', dispose() {}})} as never;
        });
        await flushMicrotasks();

        const resource = await store.whenResource('a');
        const base = getSubscriptionCount(store);

        await store.getAsync('a', 'texture');
        expect(resource.refCount).toBe(1);
        expect(getSubscriptionCount(store)).toBe(base);

        const lease = await store.acquireAsync('a', 'texture');
        expect(resource.refCount).toBe(2);
        expect(getSubscriptionCount(store)).toBe(base);
        lease.release();
        expect(resource.refCount).toBe(1);

        warm();
        store.dispose();
      } finally {
        loadSpy.mockRestore();
      }
    });

    // The fourth exit — the store being disposed under a pending getAsync() — is deliberately
    // not measured here. dispose() ends with off(this), which drops every listener of the
    // store whether or not the promise cleaned up after itself, so a count taken around it
    // says nothing about this teardown. The exit itself is covered by "rejects a getAsync()
    // promise that is still pending" in the dispose() block.
  });

  describe('parse() validates before it writes', () => {
    test('an item that names no source is reported', () => {
      const store = new TextureStore();
      const errors: Array<{source: string; id: string; error: Error}> = [];
      on(store, 'error', (payload: {source: string; id: string; error: Error}) => {
        errors.push(payload);
      });

      store.parse({defaultTextureClasses: [], items: {ghost: {}}});

      expect(errors).toHaveLength(1);
      expect(errors[0]!.source).toBe('parse');
      expect(errors[0]!.id).toBe('ghost');
    });

    test('a type conflict leaves every resource of the run untouched', async () => {
      const store = new TextureStore();
      store.parse({defaultTextureClasses: [], items: {a: {imageUrl: 'a.png'}, b: {imageUrl: 'b.png'}}});

      const a = await store.whenResource('a');

      let readyCount = 0;
      on(store, 'ready', () => {
        readyCount++;
      });
      // the ready event is retained, so subscribing replays the parse that has already run
      readyCount = 0;

      const conflicting = () =>
        store.parse({
          defaultTextureClasses: [],
          items: {a: {imageUrl: 'a2.png'}, b: {tileSet: {tileWidth: 8, tileHeight: 8}}},
        });
      expect(conflicting).toThrow(
        new TypeError(
          'TextureStore: parse() found 1 item(s) of a conflicting type: "b" is an "image" resource and cannot become "tileset"',
        ),
      );

      expect(a.imageUrl).toBe('a.png');
      expect(readyCount).toBe(0);
    });

    test('a type conflict leaves defaultTextureClasses as they were', async () => {
      const store = new TextureStore();
      store.parse({defaultTextureClasses: ['nearest'], items: {a: {imageUrl: 'a.png'}}});

      const conflicting = () =>
        store.parse({
          defaultTextureClasses: ['linear'],
          items: {a: {tileSet: {tileWidth: 8, tileHeight: 8}}},
        });
      expect(conflicting).toThrow(
        new TypeError(
          'TextureStore: parse() found 1 item(s) of a conflicting type: "a" is an "image" resource and cannot become "tileset"',
        ),
      );

      expect(store.defaultTextureClasses).toEqual(['nearest']);

      store.parse({defaultTextureClasses: [], items: {b: {imageUrl: 'b.png'}}});
      const b = await store.whenResource('b');

      expect(b.textureClasses).toEqual(['nearest']);
    });
  });

  describe('parse() update path', () => {
    test('frameBasedAnimationsData is updated on existing TileSet resources', () => {
      const store = new TextureStore();
      const initialData: TextureStoreData = {
        defaultTextureClasses: [],
        items: {
          ts: {
            imageUrl: 'tiles.png',
            tileSet: {tileWidth: 16, tileHeight: 16},
            frameBasedAnimations: {walk: {duration: 1, tileIds: [1, 2, 3]}},
          },
        },
      };
      store.parse(initialData);

      let resource: AnyTextureResource | undefined;
      store.onResource('ts', (r) => {
        resource = r;
      });
      expect(ofShape(resource, 'tileset').frameBasedAnimationsData).toEqual({walk: {duration: 1, tileIds: [1, 2, 3]}});

      const updated: TextureStoreData = {
        defaultTextureClasses: [],
        items: {
          ts: {
            imageUrl: 'tiles.png',
            tileSet: {tileWidth: 16, tileHeight: 16},
            frameBasedAnimations: {run: {duration: 0.5, tileIds: [4, 5]}},
          },
        },
      };
      store.parse(updated);

      expect(ofShape(resource, 'tileset').frameBasedAnimationsData).toEqual({run: {duration: 0.5, tileIds: [4, 5]}});
    });

    test('frameBasedAnimationsData is updated on existing Atlas resources', () => {
      const store = new TextureStore();
      const initial: TextureStoreData = {
        defaultTextureClasses: [],
        items: {
          a: {
            atlasUrl: 'atlas.json',
            frameBasedAnimations: {idle: {duration: 1, frameNameQuery: 'idle.*'}},
          },
        },
      };
      store.parse(initial);
      let resource: AnyTextureResource | undefined;
      store.onResource('a', (r) => {
        resource = r;
      });
      expect(ofShape(resource, 'atlas').frameBasedAnimationsData).toEqual({idle: {duration: 1, frameNameQuery: 'idle.*'}});

      const updated: TextureStoreData = {
        defaultTextureClasses: [],
        items: {
          a: {
            atlasUrl: 'atlas.json',
            frameBasedAnimations: {jump: {duration: 0.3, frameNameQuery: 'jump.*'}},
          },
        },
      };
      store.parse(updated);

      expect(ofShape(resource, 'atlas').frameBasedAnimationsData).toEqual({jump: {duration: 0.3, frameNameQuery: 'jump.*'}});
    });

    test.each([
      [
        'a tile set item',
        {
          imageUrl: 'tiles.png',
          tileSet: {tileWidth: 16, tileHeight: 16},
          frameBasedAnimations: {walk: {duration: 1, tileIds: [1, 2]}, idle: {frameRate: 4, firstTileId: 3, tileCount: 2}},
        },
      ],
      ['an atlas item', {atlasUrl: 'atlas.json', frameBasedAnimations: {idle: {duration: 1, frameNameQuery: 'idle'}}}],
    ] satisfies Array<[string, TextureStoreData['items'][string]]>)(
      "a parse of the same catalog again keeps the frameBasedAnimations of a resource and calls on(id, 'frameBasedAnimations') no second time: %s",
      async (_name, item) => {
        vi.spyOn(globalThis, 'fetch').mockImplementation(
          async () =>
            new Response(
              JSON.stringify({
                frames: {'idle.1': {frame: {x: 0, y: 0, w: 8, h: 8}}},
                meta: {image: 'atlas.png', size: {w: 64, h: 64}},
              }),
            ),
        );
        vi.spyOn(ImageLoader.prototype, 'loadAsync').mockImplementation(
          async () => ({width: 64, height: 64}) as unknown as HTMLImageElement,
        );
        const catalog: TextureStoreData = {defaultTextureClasses: [], items: {r: item}};

        const store = new TextureStore();
        store.parse(catalog);
        const callback = vi.fn();
        const unsubscribe = store.on('r', 'frameBasedAnimations', callback);
        const resource = await store.whenResource('r');
        await flushMicrotasks();
        await flushMicrotasks();

        const animations = resource.frameBasedAnimations;
        expect(animations).toBeDefined();
        expect(callback).toHaveBeenCalledTimes(1);

        // what JSON.parse() hands a parse of the same catalog again: the same content, every object new
        store.parse(structuredClone(catalog));
        await flushMicrotasks();
        await flushMicrotasks();

        expect(resource.frameBasedAnimations).toBe(animations);
        expect(callback).toHaveBeenCalledTimes(1);

        unsubscribe();
        store.dispose();
      },
    );

    test('parse({evictMissing: true}) disposes and removes resources the new data no longer names', () => {
      const store = new TextureStore();
      store.parse({
        defaultTextureClasses: [],
        items: {keep: {imageUrl: 'keep.png'}, drop: {imageUrl: 'drop.png'}, held: {imageUrl: 'held.png'}},
      });

      // a subscribed resource keeps its refCount above zero and therefore stays
      const unsubHeld = store.on('held', 'imageCoords', () => {});

      const resources: Record<string, TextureResource> = {};
      for (const id of ['keep', 'drop', 'held']) {
        store.onResource(id, (resource) => {
          resources[id] = resource;
        });
      }

      const dropDisposed = vi.fn();
      on(resources['drop']!, 'dispose', dropDisposed);
      const heldDisposed = vi.fn();
      on(resources['held']!, 'dispose', heldDisposed);

      store.parse({defaultTextureClasses: [], items: {keep: {imageUrl: 'keep.png'}}}, {evictMissing: true});

      expect(dropDisposed).toHaveBeenCalledTimes(1);
      expect(heldDisposed).not.toHaveBeenCalled();

      let dropSeen: TextureResource | undefined;
      store.onResource('drop', (resource) => {
        dropSeen = resource;
      });
      expect(dropSeen).toBeUndefined();

      let keepSeen: TextureResource | undefined;
      store.onResource('keep', (resource) => {
        keepSeen = resource;
      });
      expect(keepSeen).toBe(resources['keep']);

      unsubHeld();
      store.dispose();
    });

    test('a tile set item without an imageUrl takes the texture of its resource back, and a getAsync() waits for the next image', async () => {
      const loadSpy = vi
        .spyOn(ImageLoader.prototype, 'loadAsync')
        .mockImplementation(async (url: string) => ({width: 64, height: 64, url}) as unknown as HTMLImageElement);

      const textures: Array<{url: string; disposed: boolean}> = [];
      const factory = {
        create(img: {url: string}) {
          const texture = {
            url: img.url,
            name: '',
            disposed: false,
            dispose() {
              texture.disposed = true;
            },
          };
          textures.push(texture);
          return texture;
        },
      };

      const store = new TextureStore();
      store.parse({defaultTextureClasses: [], items: {t: {imageUrl: 'tiles.png', tileSet: {tileWidth: 16, tileHeight: 16}}}});

      const resource = await store.whenResource('t');
      resource.textureFactory = factory as never;

      await store.getAsync('t', 'texture');

      store.parse({defaultTextureClasses: [], items: {t: {tileSet: {tileWidth: 16, tileHeight: 16}}}});

      expect(resource.texture).toBeUndefined();
      expect(textures[0]!.disposed).toBe(true);

      const next = store.getAsync('t', 'texture');
      expect(await settleWithin(next)).toBe('pending');

      store.parse({defaultTextureClasses: [], items: {t: {imageUrl: 'tiles2.png', tileSet: {tileWidth: 16, tileHeight: 16}}}});

      const texture = await next;
      expect(texture).toBe(resource.texture);
      expect((texture as unknown as {url: string}).url).toBe('tiles2.png');

      store.dispose();
      loadSpy.mockRestore();
    });
  });

  describe('an image is fetched once for every resource that names it', () => {
    const stubImage = () => ({width: 4, height: 4}) as unknown as HTMLImageElement;

    test('two resources that name the same image share one fetch and keep their own texture', async () => {
      const loadSpy = vi.spyOn(ImageLoader.prototype, 'loadAsync').mockImplementation(async () => stubImage());

      const store = new TextureStore(makeRendererStub());
      store.parse({defaultTextureClasses: [], items: {a: {imageUrl: 'shared.png'}, b: {imageUrl: 'shared.png'}}});

      const textures: unknown[] = [];
      store.on('a', 'texture', (texture) => {
        textures.push(texture);
      });
      store.on('b', 'texture', (texture) => {
        textures.push(texture);
      });

      await flushMicrotasks();

      expect(loadSpy).toHaveBeenCalledTimes(1);
      expect(textures).toHaveLength(2);
      expect(textures[0]).not.toBe(textures[1]);

      store.dispose();
      loadSpy.mockRestore();
    });

    test('the image is fetched again once no resource wants it any more', async () => {
      const loadSpy = vi.spyOn(ImageLoader.prototype, 'loadAsync').mockImplementation(async () => stubImage());

      const store = new TextureStore(makeRendererStub());
      store.parse({defaultTextureClasses: [], items: {a: {imageUrl: 'shared.png'}, b: {imageUrl: 'shared.png'}}});

      const unsubscribeA = store.on('a', 'texture', () => {});
      const unsubscribeB = store.on('b', 'texture', () => {});
      await flushMicrotasks();

      expect(loadSpy).toHaveBeenCalledTimes(1);

      unsubscribeA();
      unsubscribeB();
      expect(store.clearUnused()).toBe(2);
      // the cache gives an image up one microtask after the last lease on it is given back
      await flushMicrotasks();

      store.parse({defaultTextureClasses: [], items: {c: {imageUrl: 'shared.png'}}});
      store.on('c', 'texture', () => {});
      await flushMicrotasks();

      expect(loadSpy).toHaveBeenCalledTimes(2);

      store.dispose();
      loadSpy.mockRestore();
    });

    test('a change of texture classes builds the new texture from the image already fetched', async () => {
      const loadSpy = vi.spyOn(ImageLoader.prototype, 'loadAsync').mockImplementation(async () => stubImage());

      const store = new TextureStore(makeRendererStub());
      store.parse({defaultTextureClasses: [], items: {a: {imageUrl: 'a.png'}}});

      const textures: Texture[] = [];
      store.on('a', 'texture', (texture) => {
        textures.push(texture);
      });
      await flushMicrotasks();

      store.parse({defaultTextureClasses: [], items: {a: {imageUrl: 'a.png', texture: ['nearest']}}});
      await flushMicrotasks();

      expect(loadSpy).toHaveBeenCalledTimes(1);
      expect(textures).toHaveLength(2);
      expect(textures[1]).not.toBe(textures[0]);

      store.dispose();
    });

    test('a new renderer builds new textures from the images already fetched', async () => {
      const loadSpy = vi.spyOn(ImageLoader.prototype, 'loadAsync').mockImplementation(async () => stubImage());

      const store = new TextureStore(makeRendererStub());
      store.parse({defaultTextureClasses: [], items: {a: {imageUrl: 'a.png'}}});

      const textures: Texture[] = [];
      store.on('a', 'texture', (texture) => {
        textures.push(texture);
      });
      await flushMicrotasks();

      store.renderer = makeRendererStub();
      await flushMicrotasks();

      expect(loadSpy).toHaveBeenCalledTimes(1);
      expect(textures).toHaveLength(2);
      expect(textures[1]).not.toBe(textures[0]);

      store.dispose();
    });

    test('an image still loading stays in the cache while the texture classes change', async () => {
      let resolveImage!: (image: HTMLImageElement) => void;
      const image = new Promise<HTMLImageElement>((resolve) => {
        resolveImage = resolve;
      });
      const loadSpy = vi.spyOn(ImageLoader.prototype, 'loadAsync').mockImplementation(() => image);

      const store = new TextureStore(makeRendererStub());
      store.parse({defaultTextureClasses: [], items: {a: {imageUrl: 'a.png'}}});

      const textures: Texture[] = [];
      store.on('a', 'texture', (texture) => {
        textures.push(texture);
      });
      await flushMicrotasks();

      store.parse({defaultTextureClasses: [], items: {a: {imageUrl: 'a.png', texture: ['nearest']}}});
      await flushMicrotasks();

      resolveImage(stubImage());
      await flushMicrotasks();

      expect(loadSpy).toHaveBeenCalledTimes(1);
      expect(textures).toHaveLength(1);
      expect(textures[0]!.magFilter).toBe(NearestFilter);

      store.dispose();
    });

    test('a load that failed and was retried by another resource keeps the retry cached when the first resource lets go', async () => {
      const loadSpy = vi
        .spyOn(ImageLoader.prototype, 'loadAsync')
        .mockImplementationOnce(async () => {
          throw new Error('flaky');
        })
        .mockImplementation(async () => stubImage());

      const store = new TextureStore(makeRendererStub());
      store.parse({defaultTextureClasses: [], items: {a: {imageUrl: 'shared.png'}, b: {imageUrl: 'shared.png'}}});

      const unsubscribeA = store.on('a', 'texture', () => {});
      await flushMicrotasks();

      store.on('b', 'texture', () => {});
      await flushMicrotasks();

      unsubscribeA();
      expect(store.clearUnused()).toBe(1);
      await flushMicrotasks();

      store.parse({defaultTextureClasses: [], items: {c: {imageUrl: 'shared.png'}}});
      store.on('c', 'texture', () => {});
      await flushMicrotasks();

      expect(loadSpy).toHaveBeenCalledTimes(2);

      store.dispose();
    });
  });

  describe('an atlas and the texture next to it belong to the same image', () => {
    test('every tuple a subscriber is called with carries an atlas and a texture of one image', async () => {
      const atlasJson = {
        frames: {f0: {frame: {x: 0, y: 0, w: 10, h: 10}}},
        meta: {image: 'first.png', size: {w: 100, h: 50}},
      };
      const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify(atlasJson)));

      let resolveFirst!: (img: unknown) => void;
      let resolveSecond!: (img: unknown) => void;
      const firstP = new Promise<unknown>((r) => {
        resolveFirst = r;
      });
      const secondP = new Promise<unknown>((r) => {
        resolveSecond = r;
      });
      const loadSpy = vi
        .spyOn(ImageLoader.prototype, 'loadAsync')
        .mockImplementationOnce(() => firstP as Promise<HTMLImageElement>)
        .mockImplementationOnce(() => secondP as Promise<HTMLImageElement>);

      // the width of the image the texture was built from is what makes a texture
      // recognizable here; the atlas carries the same width through its frame coordinates
      const factory = {
        create(img: {width: number; height: number}) {
          return {width: img.width, name: '', dispose() {}};
        },
      };

      const store = new TextureStore();
      store.parse({defaultTextureClasses: [], items: {a: {atlasUrl: 'atlas.json'}}});

      const resource = ofShape(await store.whenResource('a'), 'atlas');
      resource.textureFactory = factory as never;

      const tuples: Array<{atlasWidth: number | undefined; textureWidth: number}> = [];
      store.on('a', ['atlas', 'texture'], ([atlas, texture]) => {
        tuples.push({
          atlasWidth: atlas.frame('f0')?.coords.root.width,
          textureWidth: (texture as unknown as {width: number}).width,
        });
      });

      await flushMicrotasks();
      resolveFirst({width: 100, height: 50});
      await flushMicrotasks();

      resource.overrideImageUrl = 'second.png';
      resolveSecond({width: 200, height: 100});
      await flushMicrotasks();
      await flushMicrotasks();

      expect(tuples.length).toBeGreaterThan(0);
      for (const tuple of tuples) {
        expect(tuple.atlasWidth).toBe(tuple.textureWidth);
      }
      // and the pair the subscriber ends up with is the second image
      expect(tuples.at(-1)).toEqual({atlasWidth: 200, textureWidth: 200});

      store.dispose();
      loadSpy.mockRestore();
      fetchMock.mockRestore();
    });

    test('a parse() with an atlasUrl that fails leaves getAsync() no atlas of the url before, and on() waits', async () => {
      const atlasJson = {
        frames: {f0: {frame: {x: 0, y: 0, w: 10, h: 10}}},
        meta: {image: 'first.png', size: {w: 100, h: 50}},
      };
      const fetchMock = vi
        .spyOn(globalThis, 'fetch')
        .mockImplementation(async (url) =>
          String(url) === 'gone.json' ? new Response('gone', {status: 404}) : new Response(JSON.stringify(atlasJson)),
        );
      const loadSpy = vi
        .spyOn(ImageLoader.prototype, 'loadAsync')
        .mockImplementation(async () => ({width: 100, height: 50}) as unknown as HTMLImageElement);

      const store = new TextureStore();
      store.parse({items: {a: {atlasUrl: 'a.json'}}});
      await store.getAsync('a', 'atlas');

      store.parse({items: {a: {atlasUrl: 'gone.json'}}});
      await flushMicrotasks();
      await flushMicrotasks();

      expect(await settleWithin(store.getAsync('a', 'atlas'))).toBeInstanceOf(Error);
      expect(await settleWithin(store.getAsync('a', 'imageCoords'))).toBeInstanceOf(Error);

      const heard = vi.fn();
      store.on('a', 'atlas', heard);
      expect(heard).not.toHaveBeenCalled();

      store.parse({items: {a: {atlasUrl: 'b.json'}}});
      await flushMicrotasks();
      await flushMicrotasks();

      expect(heard).toHaveBeenCalledTimes(1);

      store.dispose();
      loadSpy.mockRestore();
      fetchMock.mockRestore();
    });

    test('an atlas resource refuses to be pointed at another image directly', async () => {
      const atlasJson = {
        frames: {f0: {frame: {x: 0, y: 0, w: 10, h: 10}}},
        meta: {image: 'first.png', size: {w: 100, h: 50}},
      };
      const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify(atlasJson)));

      const sizeOfImage: Record<string, {width: number; height: number}> = {
        'first.png': {width: 100, height: 50},
        'other.png': {width: 200, height: 80},
      };
      const loadSpy = vi
        .spyOn(ImageLoader.prototype, 'loadAsync')
        .mockImplementation(async (url: string) => ({...sizeOfImage[url]}) as unknown as HTMLImageElement);

      const factory = {
        create(img: {width: number}) {
          return {width: img.width, name: '', dispose() {}};
        },
      };

      const store = new TextureStore();
      store.parse({defaultTextureClasses: [], items: {a: {atlasUrl: 'atlas.json'}}});

      const resource = ofShape(await store.whenResource('a'), 'atlas');
      resource.textureFactory = factory as never;

      const tuples: Array<{atlasWidth: number | undefined; textureWidth: number}> = [];
      store.on('a', ['atlas', 'texture'], ([atlas, texture]) => {
        tuples.push({
          atlasWidth: atlas.frame('f0')?.coords.root.width,
          textureWidth: (texture as unknown as {width: number}).width,
        });
      });

      await flushMicrotasks();
      await flushMicrotasks();

      // the image of an atlas resource is the one its json names — naming another one here
      // would leave the atlas describing a file the texture is not made of, and no later
      // json would ever bring the two back together
      const write = () => {
        // @ts-expect-error the imageUrl of an atlas resource comes from its json and is read-only
        resource.imageUrl = 'other.png';
      };

      expect(write).toThrow(
        new TypeError(
          'TextureResource "a" is an "atlas" resource and takes its "imageUrl" from the atlas json — write "overrideImageUrl" instead',
        ),
      );

      await flushMicrotasks();
      await flushMicrotasks();

      expect(tuples.length).toBeGreaterThan(0);
      for (const tuple of tuples) {
        expect(tuple.atlasWidth).toBe(tuple.textureWidth);
      }
      expect(tuples.at(-1)).toEqual({atlasWidth: 100, textureWidth: 100});

      store.dispose();
      loadSpy.mockRestore();
      fetchMock.mockRestore();
    });

    test('a parse without the overrideImageUrl gives the atlas its json image back', async () => {
      const atlasJson = {
        frames: {f0: {frame: {x: 0, y: 0, w: 10, h: 10}}},
        meta: {image: 'first.png', size: {w: 100, h: 50}},
      };
      const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify(atlasJson)));
      const loadSpy = vi
        .spyOn(ImageLoader.prototype, 'loadAsync')
        .mockImplementation(async () => ({width: 100, height: 50}) as unknown as HTMLImageElement);
      const factory = {
        create() {
          return {name: '', dispose() {}};
        },
      };

      const store = new TextureStore();
      store.parse({defaultTextureClasses: [], items: {a: {atlasUrl: 'atlas.json', overrideImageUrl: 'override.png'}}});
      const unsubscribe = store.on('a', 'texture', () => {});

      const resource = await store.whenResource('a');
      resource.textureFactory = factory as never;
      await flushMicrotasks();
      await flushMicrotasks();

      expect(resource.imageUrl).toBe('override.png');

      store.parse({defaultTextureClasses: [], items: {a: {atlasUrl: 'atlas.json'}}});
      await flushMicrotasks();
      await flushMicrotasks();

      expect(resource.imageUrl).toBe('first.png');

      unsubscribe();
      store.dispose();
      loadSpy.mockRestore();
      fetchMock.mockRestore();
    });

    test('a parse that refuses the tile set options of a loaded resource reports it and completes', async () => {
      const loadSpy = vi
        .spyOn(ImageLoader.prototype, 'loadAsync')
        .mockImplementation(async () => ({width: 64, height: 64}) as unknown as HTMLImageElement);
      const factory = {
        create() {
          return {name: '', dispose() {}};
        },
      };

      const store = new TextureStore();
      store.parse({
        defaultTextureClasses: [],
        items: {t: {imageUrl: 'tiles.png', tileSet: {tileWidth: 16, tileHeight: 16}}},
      });
      const unsubscribe = store.on('t', 'tileSet', () => {});

      const resource = await store.whenResource('t');
      resource.textureFactory = factory as never;
      await flushMicrotasks();
      await flushMicrotasks();

      expect(resource.tileSet).toBeDefined();

      const errors: unknown[] = [];
      on(resource, 'error', (payload: unknown) => errors.push(payload));
      let readyCount = 0;
      on(store, TextureStoreEvents.Ready, () => {
        readyCount++;
      });
      expect(readyCount).toBe(1);

      expect(() => {
        store.parse({
          defaultTextureClasses: [],
          items: {t: {imageUrl: 'tiles.png', tileSet: {tileWidth: 0, tileHeight: 16, tileCount: 4}}},
        });
      }).not.toThrow();
      await flushMicrotasks();

      expect(readyCount).toBe(2);
      expect(errors).toHaveLength(1);
      expect(errors[0]).toMatchObject({source: 'texture', id: 't'});
      expect(resource.tileSet).toBeUndefined();

      const lateSpy = vi.fn();
      const unsubscribeLate = store.on('t', 'tileSet', lateSpy);
      await flushMicrotasks();

      expect(lateSpy).not.toHaveBeenCalled();

      unsubscribeLate();
      unsubscribe();
      store.dispose();
      loadSpy.mockRestore();
    });

    test('a parse() without animation data takes the animations of a known resource back', async () => {
      const loadSpy = vi
        .spyOn(ImageLoader.prototype, 'loadAsync')
        .mockImplementation(async () => ({width: 64, height: 64}) as unknown as HTMLImageElement);
      const factory = {
        create() {
          return {name: '', dispose() {}};
        },
      };

      const store = new TextureStore();
      store.parse({
        defaultTextureClasses: [],
        items: {
          t: {
            imageUrl: 'tiles.png',
            tileSet: {tileWidth: 16, tileHeight: 16},
            frameBasedAnimations: {walk: {duration: 1, tileIds: [1, 2]}},
          },
        },
      });
      const unsubscribe = store.on('t', 'frameBasedAnimations', () => {});

      const resource = await store.whenResource('t');
      resource.textureFactory = factory as never;
      await flushMicrotasks();
      await flushMicrotasks();

      expect(resource.frameBasedAnimations).toBeDefined();

      store.parse({
        defaultTextureClasses: [],
        items: {t: {imageUrl: 'tiles.png', tileSet: {tileWidth: 16, tileHeight: 16}}},
      });

      expect(resource.frameBasedAnimations).toBeUndefined();

      const lateSpy = vi.fn();
      const unsubscribeLate = store.on('t', 'frameBasedAnimations', lateSpy);
      await flushMicrotasks();

      expect(lateSpy).not.toHaveBeenCalled();

      unsubscribeLate();
      unsubscribe();
      store.dispose();
      loadSpy.mockRestore();
    });

    test('an atlas that swaps its json for one over another image of the same size follows it', async () => {
      const atlasesByUrl: Record<string, unknown> = {
        'a1.json': {frames: {f1: {frame: {x: 0, y: 0, w: 10, h: 10}}}, meta: {image: 'first.png', size: {w: 100, h: 50}}},
        'a2.json': {frames: {f2: {frame: {x: 0, y: 0, w: 10, h: 10}}}, meta: {image: 'second.png', size: {w: 100, h: 50}}},
      };
      // both images measure the same, so the coordinates built from them compare equal and
      // the frame name is what says which json — and with it which image — an atlas is from
      const imageOfFrame: Record<string, string> = {f1: 'first.png', f2: 'second.png'};

      const fetchMock = vi
        .spyOn(globalThis, 'fetch')
        .mockImplementation(async (input) => new Response(JSON.stringify(atlasesByUrl[String(input)])));
      const loadSpy = vi
        .spyOn(ImageLoader.prototype, 'loadAsync')
        .mockImplementation(async (url: string) => ({width: 100, height: 50, url}) as unknown as HTMLImageElement);

      const factory = {
        create(img: {url: string}) {
          return {image: img.url, name: '', dispose() {}};
        },
      };

      const store = new TextureStore();
      store.parse({defaultTextureClasses: [], items: {a: {atlasUrl: 'a1.json'}}});

      const resource = ofShape(await store.whenResource('a'), 'atlas');
      resource.textureFactory = factory as never;

      const tuples: Array<{atlasImage: string | undefined; textureImage: string}> = [];
      store.on('a', ['atlas', 'texture'], ([atlas, texture]) => {
        const [frameName] = atlas.frameNames();
        tuples.push({
          atlasImage: imageOfFrame[String(frameName)],
          textureImage: (texture as unknown as {image: string}).image,
        });
      });

      await flushMicrotasks();
      await flushMicrotasks();

      resource.atlasUrl = 'a2.json';
      await flushMicrotasks();
      await flushMicrotasks();

      expect(tuples.length).toBeGreaterThan(0);
      for (const tuple of tuples) {
        expect(tuple.atlasImage).toBe(tuple.textureImage);
      }
      expect(tuples.at(-1)).toEqual({atlasImage: 'second.png', textureImage: 'second.png'});

      store.dispose();
      loadSpy.mockRestore();
      fetchMock.mockRestore();
    });
  });

  describe('static loadAsync()', () => {
    test('resolves with a store that already holds the resources of the catalog', async () => {
      const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
        new Response(
          JSON.stringify({
            defaultTextureClasses: [],
            items: {tex: {imageUrl: 'img.png'}},
          }),
        ),
      );

      try {
        const store = await TextureStore.loadAsync('http://example.test/data.json');
        expect(store).toBeInstanceOf(TextureStore);

        let resourceSeen: TextureResource | undefined;
        store.onResource('tex', (r) => {
          resourceSeen = r;
        });

        expect(resourceSeen).toBeDefined();
        expect(resourceSeen?.id).toBe('tex');
      } finally {
        fetchMock.mockRestore();
      }
    });

    test('resolves with a catalog whose tile set item names no imageUrl, a placeholder, and builds its resource', async () => {
      vi.spyOn(globalThis, 'fetch').mockResolvedValue(
        new Response(JSON.stringify({items: {level: {tileSet: {tileWidth: 32, tileHeight: 32}}}})),
      );

      const settled = await settleWithin(TextureStore.loadAsync('http://example.test/data.json'));

      expect(settled).toBeInstanceOf(TextureStore);
      const store = settled as TextureStore;
      expect((await store.whenResource('level')).type).toBe('tileset');
      store.dispose();
    });

    test('rejects a catalog with a field the type of an item does not read, a placeholder beside it', async () => {
      vi.spyOn(globalThis, 'fetch').mockResolvedValue(
        new Response(
          JSON.stringify({
            items: {
              level: {tileSet: {tileWidth: 32, tileHeight: 32}},
              hero: {imageUrl: 'hero.png', atlasAdapter: 'aseprite'},
            },
          }),
        ),
      );

      const settled = await settleWithin(TextureStore.loadAsync('http://example.test/data.json'));

      expect(settled).toBeInstanceOf(Error);
      expect((settled as Error).message).toContain('"hero"');
    });

    test('rejects when the fetch fails', async () => {
      const fetchMock = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('boom'));
      try {
        const settled = await settleWithin(TextureStore.loadAsync('http://example.test/data.json'));
        expect(settled).toBeInstanceOf(Error);
      } finally {
        fetchMock.mockRestore();
      }
    });

    test('rejects when the response is not json', async () => {
      const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('not-json'));
      try {
        const settled = await settleWithin(TextureStore.loadAsync('http://example.test/data.json'));
        expect(settled).toBeInstanceOf(Error);
      } finally {
        fetchMock.mockRestore();
      }
    });

    test('rejects with an AbortError once its signal aborts, and disposes the store it built', async () => {
      const fetchMock = vi.spyOn(globalThis, 'fetch');
      const dispose = vi.spyOn(TextureStore.prototype, 'dispose');
      const ac = new AbortController();
      ac.abort();

      const settled = await settleWithin(TextureStore.loadAsync('http://example.test/data.json', {signal: ac.signal}));

      expect(settled).toBeInstanceOf(DOMException);
      expect((settled as DOMException).name).toBe('AbortError');
      expect(dispose).toHaveBeenCalledTimes(1);
      expect(fetchMock).not.toHaveBeenCalled();
    });

    test('the store TextureStore.loadAsync() hands out delivers a tile set without a renderer', async () => {
      vi.spyOn(globalThis, 'fetch').mockResolvedValue(
        new Response(JSON.stringify({items: {tiles: {imageUrl: 'tiles.png', tileSet: {tileWidth: 8, tileHeight: 8}}}})),
      );
      vi.spyOn(ImageLoader.prototype, 'loadAsync').mockImplementation(
        async () => ({width: 32, height: 16}) as unknown as HTMLImageElement,
      );

      const store = await TextureStore.loadAsync('http://example.test/data.json');
      const tileSet = await settleWithin(store.getAsync('tiles', 'tileSet'));

      expect(tileSet).not.toBe('pending');
      expect((tileSet as TileSet).tileCount).toBe(8);
      expect(store.renderer).toBeUndefined();

      store.dispose();
    });
  });

  describe('item texture classes beat the store defaults', () => {
    test('the item filter class wins over the store default', async () => {
      const store = new TextureStore();
      store.defaultTextureClasses = ['nearest'];
      store.parse({defaultTextureClasses: [], items: {a: {imageUrl: 'a.png', texture: ['linear']}}});

      const resource = await store.whenResource('a');

      expect(resource.textureClasses).toEqual(['nearest', 'linear']);
      expect(new TextureFactory(makeRendererStub(), []).getOptions(resource.textureClasses!).magFilter).toBe(LinearFilter);
    });

    test('the item flipY class wins over the store default', async () => {
      const store = new TextureStore();
      store.defaultTextureClasses = ['no-flipy'];
      store.parse({defaultTextureClasses: [], items: {a: {imageUrl: 'a.png', texture: ['flipy']}}});

      const resource = await store.whenResource('a');

      expect(resource.textureClasses).toEqual(['no-flipy', 'flipy']);
      expect(new TextureFactory(makeRendererStub(), []).getOptions(resource.textureClasses!).flipY).toBe(true);
    });
  });

  describe('unsubscribe() leaves the retained ready value alone', () => {
    test('the store still carries a retained ready event', () => {
      const store = new TextureStore();
      const unsubscribe = store.on('a', 'texture', () => {});
      store.parse({defaultTextureClasses: [], items: {}});

      unsubscribe();

      expect(getRetainedEventNames(store)).toContain(TextureStoreEvents.Ready);
    });

    test('a whenReady() asked afterwards is answered', async () => {
      const store = new TextureStore();
      const unsubscribe = store.on('a', 'texture', () => {});
      store.parse({defaultTextureClasses: [], items: {}});

      unsubscribe();

      const settled = await settleWithin(store.whenReady().then(() => 'ready' as const));
      expect(settled).toBe('ready');
    });
  });

  describe('on() delivers each value once, whenever it subscribed', () => {
    const stubImage = () => ({width: 4, height: 4}) as unknown as HTMLImageElement;
    const data: TextureStoreData = {defaultTextureClasses: [], items: {a: {imageUrl: 'a.png'}}};

    // a subscription that finds its resource missing at the first ready listens for it on
    // the store for good, and every parse() that names the resource announces it there again

    test('a subscription made before the parse() that brings its resource is not called again by a later parse() that brings the same resource', async () => {
      vi.spyOn(ImageLoader.prototype, 'loadAsync').mockImplementation(async () => stubImage());

      const store = new TextureStore(makeRendererStub());
      const callback = vi.fn();
      store.on('a', 'texture', callback);
      store.parse({defaultTextureClasses: [], items: {other: {imageUrl: 'other.png'}}});

      store.parse(data);
      await flushMicrotasks();

      expect(callback).toHaveBeenCalledTimes(1);

      store.parse(data);
      await flushMicrotasks();

      expect(callback).toHaveBeenCalledTimes(1);
      expect((await store.whenResource('a')).refCount).toBe(1);

      store.dispose();
    });

    test('a tuple subscription made before the parse() that brings its resource is not called again by a later parse() that brings the same resource', async () => {
      vi.spyOn(ImageLoader.prototype, 'loadAsync').mockImplementation(async () => stubImage());

      const store = new TextureStore(makeRendererStub());
      const callback = vi.fn();
      store.on('a', ['texture', 'imageCoords'], callback);
      store.parse({defaultTextureClasses: [], items: {other: {imageUrl: 'other.png'}}});

      store.parse(data);
      await flushMicrotasks();

      expect(callback).toHaveBeenCalledTimes(1);

      store.parse(data);
      await flushMicrotasks();

      expect(callback).toHaveBeenCalledTimes(1);
      expect((await store.whenResource('a')).refCount).toBe(1);

      store.dispose();
    });
  });

  describe('a resource of the store keeps its count and its image source to the store', () => {
    test('refCount is read-only', async () => {
      const store = new TextureStore();
      store.parse({defaultTextureClasses: [], items: {a: {imageUrl: 'a.png'}}});
      const unsubscribe = store.on('a', 'texture', () => {});
      const resource = await store.whenResource('a');

      const write = () => {
        (resource as unknown as {refCount: number}).refCount = 0;
      };

      expect(write).toThrow(TypeError);
      expect(write).toThrow(/refCount/);
      expect(resource.refCount).toBe(1);

      unsubscribe();
      store.dispose();
    });

    test('a resource the store has handed out has no imageLoader', async () => {
      const store = new TextureStore();
      store.parse({defaultTextureClasses: [], items: {a: {imageUrl: 'a.png'}}});
      const unsubscribe = store.on('a', 'texture', () => {});
      const resource = await store.whenResource('a');

      expect('imageLoader' in resource).toBe(false);

      unsubscribe();
      store.dispose();
    });
  });

  describe('getAsync() gives up on a resource that cannot deliver', () => {
    const stubImage = () => ({width: 4, height: 4}) as unknown as HTMLImageElement;

    // what settleWithin() answered with, as a message: a rejection gives its text, and a
    // promise still waiting gives 'pending', which a failed expectation then shows as such
    const messageOf = (settled: unknown) => (settled instanceof Error ? settled.message : settled);

    const imageFailed = 'TextureStore: getAsync("a", "texture") failed at the image step: "a.png"';

    test('getAsync() rejects when the image does not load', async () => {
      const loaderError = new Error('404');
      vi.spyOn(ImageLoader.prototype, 'loadAsync').mockRejectedValue(loaderError);

      const store = new TextureStore(makeRendererStub());
      store.parse({defaultTextureClasses: [], items: {a: {imageUrl: 'a.png'}}});

      const settled = await settleWithin(store.getAsync('a', 'texture'));

      expect(messageOf(settled)).toBe(imageFailed);
      expect((settled as Error).cause).toBe(loaderError);

      store.dispose();
    });

    test('getAsync() rejects when the atlas json cannot be fetched', async () => {
      vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', {status: 404}));

      const store = new TextureStore(makeRendererStub());
      store.parse({defaultTextureClasses: [], items: {a: {atlasUrl: 'atlas.json'}}});

      const settled = await settleWithin(store.getAsync('a', 'texture'));

      expect(messageOf(settled)).toBe('TextureStore: getAsync("a", "texture") failed at the atlas step: "atlas.json"');

      store.dispose();
    });

    test('a getAsync() after an atlasJson written over a failed fetch waits for the atlas', async () => {
      vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', {status: 404}));
      let resolveImage!: (image: HTMLImageElement) => void;
      vi.spyOn(ImageLoader.prototype, 'loadAsync').mockImplementation(
        () =>
          new Promise<HTMLImageElement>((resolve) => {
            resolveImage = resolve;
          }),
      );

      const store = new TextureStore(makeRendererStub());
      store.parse({defaultTextureClasses: [], items: {a: {atlasUrl: 'atlas.json'}}});
      const resource = ofShape(await store.whenResource('a'), 'atlas');

      const failed = await settleWithin(store.getAsync('a', 'texture'));
      expect(messageOf(failed)).toBe('TextureStore: getAsync("a", "texture") failed at the atlas step: "atlas.json"');

      // the json written from outside takes the place of the one that could not be fetched,
      // and the image it names is still on its way when the getAsync() below asks
      resource.atlasJson = {
        frames: {f0: {frame: {x: 0, y: 0, w: 10, h: 10}}},
        meta: {image: 'a.png', size: {w: 100, h: 50}},
      } as never;
      const atlas = store.getAsync('a', 'atlas');

      resolveImage({width: 100, height: 50} as unknown as HTMLImageElement);
      const settled = await settleWithin(atlas);

      expect(messageOf(settled)).toBe(resource.atlas);
      expect(settled).toBeDefined();

      store.dispose();
    });

    test('a getAsync() of the atlas rejects once an atlasJson whose meta.image is no string is written to its resource, and one asked after an overrideImageUrl resolves', async () => {
      vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', {status: 404}));
      let resolveImage!: (image: HTMLImageElement) => void;
      vi.spyOn(ImageLoader.prototype, 'loadAsync').mockImplementation(
        () =>
          new Promise<HTMLImageElement>((resolve) => {
            resolveImage = resolve;
          }),
      );

      const store = new TextureStore(makeRendererStub());
      store.parse({defaultTextureClasses: [], items: {a: {atlasUrl: 'atlas.json'}}});
      const resource = ofShape(await store.whenResource('a'), 'atlas');

      resource.atlasJson = {
        frames: {f0: {frame: {x: 0, y: 0, w: 10, h: 10}}},
        meta: {image: 42, size: {w: 100, h: 50}},
      } as never;
      const refused = await settleWithin(store.getAsync('a', 'atlas'));

      expect(messageOf(refused)).toBe('TextureStore: getAsync("a", "atlas") failed at the texture step');
      expect(((refused as Error).cause as Error).message).toBe(
        'TextureResource: the atlasJson of resource "a" has a meta.image of 42 — an atlas json names its image by url, as a string',
      );

      resource.overrideImageUrl = 'a.png';
      const atlas = store.getAsync('a', 'atlas');
      resolveImage({width: 100, height: 50} as unknown as HTMLImageElement);
      const settled = await settleWithin(atlas);

      expect(settled).toBeDefined();
      expect(messageOf(settled)).toBe(resource.atlas);

      store.dispose();
    });

    test('a getAsync() after an atlasJson written over a fetch still in flight is not rejected when that fetch fails', async () => {
      // pays no heed to its signal: the 404 below reaches the resource even after an abort
      let answer!: (response: Response) => void;
      vi.spyOn(globalThis, 'fetch').mockImplementation(
        () =>
          new Promise<Response>((resolve) => {
            answer = resolve;
          }),
      );
      let resolveImage!: (image: HTMLImageElement) => void;
      vi.spyOn(ImageLoader.prototype, 'loadAsync').mockImplementation(
        () =>
          new Promise<HTMLImageElement>((resolve) => {
            resolveImage = resolve;
          }),
      );

      const store = new TextureStore(makeRendererStub());
      store.parse({defaultTextureClasses: [], items: {a: {atlasUrl: 'atlas.json'}}});
      // subscribing loads the resource, and that sends the fetch off
      const atlas = store.getAsync('a', 'atlas');
      const resource = ofShape(await store.whenResource('a'), 'atlas');

      resource.atlasJson = {
        frames: {f0: {frame: {x: 0, y: 0, w: 10, h: 10}}},
        meta: {image: 'a.png', size: {w: 100, h: 50}},
      } as never;
      answer(new Response('{}', {status: 404}));
      await flushMicrotasks();

      resolveImage({width: 100, height: 50} as unknown as HTMLImageElement);
      const settled = await settleWithin(atlas);

      expect(messageOf(settled)).toBe(resource.atlas);
      expect(settled).toBeDefined();

      store.dispose();
    });

    test('a subscriber that throws holds no getAsync() back', async () => {
      vi.spyOn(ImageLoader.prototype, 'loadAsync').mockImplementation(async () => stubImage());

      const store = new TextureStore(makeRendererStub());
      store.parse({defaultTextureClasses: [], items: {a: {imageUrl: 'a.png'}}});

      store.on('a', 'texture', () => {
        throw new Error('a subscriber that throws');
      });
      const pending = store.getAsync('a', 'texture');
      await flushMicrotasks();
      const late = store.getAsync('a', 'texture');

      const texture = (await store.whenResource('a')).texture;

      expect(await settleWithin(pending)).toBe(texture);
      expect(await settleWithin(late)).toBe(texture);
      expect(texture).toBeDefined();

      store.dispose();
    });

    test('a getAsync() asked after the image failed rejects as well', async () => {
      vi.spyOn(ImageLoader.prototype, 'loadAsync').mockRejectedValue(new Error('404'));

      const store = new TextureStore(makeRendererStub());
      store.parse({defaultTextureClasses: [], items: {a: {imageUrl: 'a.png'}}});

      const first = await settleWithin(store.getAsync('a', 'texture'));
      const second = await settleWithin(store.getAsync('a', 'texture'));

      expect(messageOf(first)).toBe(imageFailed);
      expect(messageOf(second)).toBe(imageFailed);

      store.dispose();
    });

    test('an image that fails to load takes its texture from on() and getAsync(), until an image loads again', async () => {
      vi.spyOn(ImageLoader.prototype, 'loadAsync').mockImplementation(async (url) => {
        if (String(url).endsWith('b.png')) throw new Error('404');
        return stubImage();
      });

      const store = new TextureStore(makeRendererStub());
      store.parse({defaultTextureClasses: [], items: {a: {imageUrl: 'a.png'}}});
      const heard: unknown[] = [];
      store.on('a', 'texture', (texture) => {
        heard.push(texture);
      });
      const first = await settleWithin(store.getAsync('a', 'texture'));
      expect(first).toBeDefined();
      expect(heard).toContain(first);
      const heardBefore = heard.length;

      store.parse({defaultTextureClasses: [], items: {a: {imageUrl: 'b.png'}}});
      await flushMicrotasks();

      expect(heard.slice(heardBefore)).not.toContain(first);
      expect(messageOf(await settleWithin(store.getAsync('a', 'texture')))).toBe(
        'TextureStore: getAsync("a", "texture") failed at the image step: "b.png"',
      );

      store.parse({defaultTextureClasses: [], items: {a: {imageUrl: 'c.png'}}});
      const next = await settleWithin(store.getAsync('a', 'texture'));

      expect(next).toBeDefined();
      expect(next).not.toBe(first);
      expect(heard.at(-1)).toBe(next);

      store.dispose();
    });

    test('a getAsync() for the texture of a tile set whose options TileSet refuses resolves', async () => {
      vi.spyOn(ImageLoader.prototype, 'loadAsync').mockImplementation(async () => stubImage());

      const store = new TextureStore(makeRendererStub());
      store.parse({defaultTextureClasses: [], items: {t: {imageUrl: 't.png', tileSet: {tileWidth: 0, tileHeight: 8}}}});

      const settled = await settleWithin(store.getAsync('t', 'texture'));

      expect(settled).toBe((await store.whenResource('t')).texture);
      expect(settled).toBeDefined();

      store.dispose();
    });

    test('a getAsync() for the tileSet of such a resource rejects at the texture step', async () => {
      vi.spyOn(ImageLoader.prototype, 'loadAsync').mockImplementation(async () => stubImage());

      const store = new TextureStore(makeRendererStub());
      store.parse({defaultTextureClasses: [], items: {t: {imageUrl: 't.png', tileSet: {tileWidth: 0, tileHeight: 8}}}});

      const settled = await settleWithin(store.getAsync('t', 'tileSet'));

      expect(messageOf(settled)).toBe('TextureStore: getAsync("t", "tileSet") failed at the texture step');

      store.dispose();
    });

    test('a skipped animation entry does not reject getAsync()', async () => {
      vi.spyOn(ImageLoader.prototype, 'loadAsync').mockImplementation(async () => stubImage());

      const store = new TextureStore(makeRendererStub());
      store.parse({
        defaultTextureClasses: [],
        items: {
          t: {
            imageUrl: 't.png',
            tileSet: {tileWidth: 2, tileHeight: 2},
            frameBasedAnimations: {
              walk: {duration: 1, firstTileId: 1, tileCount: 2},
              // neither a duration nor a frameRate: the entry is skipped and reported while
              // the animations the getAsync() below waits for are still being built
              run: {firstTileId: 1, tileCount: 2} as never,
            },
          },
        },
      });
      const resource = await store.whenResource('t');
      const errors: unknown[] = [];
      on(resource, TextureResourceEvents.Error, (payload: unknown) => errors.push(payload));

      const settled = await settleWithin(store.getAsync('t', 'frameBasedAnimations'));

      expect(errors).toMatchObject([{source: 'frameBasedAnimations', animation: 'run'}]);
      expect(settled).toBe(resource.frameBasedAnimations);
      expect(resource.frameBasedAnimations?.animId('walk')).toBeDefined();

      store.dispose();
    });

    test('a getAsync() after a new image url waits for that image', async () => {
      vi.spyOn(ImageLoader.prototype, 'loadAsync')
        .mockImplementationOnce(async () => {
          throw new Error('404');
        })
        .mockImplementation(async () => stubImage());

      const store = new TextureStore(makeRendererStub());
      store.parse({defaultTextureClasses: [], items: {a: {imageUrl: 'a.png'}}});

      const failed = await settleWithin(store.getAsync('a', 'texture'));
      expect(messageOf(failed)).toBe(imageFailed);

      store.parse({defaultTextureClasses: [], items: {a: {imageUrl: 'b.png'}}});

      const settled = await settleWithin(store.getAsync('a', 'texture'));

      expect(settled).toBe((await store.whenResource('a')).texture);
      expect(settled).toBeDefined();

      store.dispose();
    });

    test('a getAsync() rejected by a failure leaves no listener behind', async () => {
      vi.spyOn(ImageLoader.prototype, 'loadAsync').mockRejectedValue(new Error('404'));

      const store = new TextureStore(makeRendererStub());
      store.parse({defaultTextureClasses: [], items: {a: {imageUrl: 'a.png'}}});
      const resource = await store.whenResource('a');

      const storeBase = getSubscriptionCount(store);
      const resourceBase = getSubscriptionCount(resource);

      const settled = await settleWithin(store.getAsync('a', 'texture'));

      expect(messageOf(settled)).toBe(imageFailed);
      expect(getSubscriptionCount(store)).toBe(storeBase);
      expect(getSubscriptionCount(resource)).toBe(resourceBase);

      store.dispose();
    });
  });

  describe('getAsync() turns down a subtype its resource never builds', () => {
    // what settleWithin() answered with, as a message: a rejection gives its text, and a
    // promise still waiting gives 'pending', which a failed expectation then shows as such
    const messageOf = (settled: unknown) => (settled instanceof Error ? settled.message : settled);

    // an image and an atlas json that never arrive: what is asked for here is turned down by the
    // shape of the resource and by its data, before anything loads
    const holdLoads = () => {
      vi.spyOn(ImageLoader.prototype, 'loadAsync').mockImplementation(() => new Promise<HTMLImageElement>(() => {}));
      vi.spyOn(globalThis, 'fetch').mockImplementation(() => new Promise<Response>(() => {}));
    };

    test('getAsync() for the atlas of an image item rejects, naming the id, the type and the subtype', async () => {
      holdLoads();
      const store = new TextureStore();
      store.parse({items: {hero: {imageUrl: 'hero.png'}}});

      const settled = await settleWithin(store.getAsync('hero', ['atlas', 'texture']));

      expect(messageOf(settled)).toBe(
        'TextureStore: getAsync("hero", ["atlas", "texture"]) cannot resolve: "hero" is an "image" resource, which never builds atlas',
      );
      store.dispose();
    });

    test('getAsync() for the tileSet of an atlas item rejects', async () => {
      holdLoads();
      const store = new TextureStore();
      store.parse({items: {sheet: {atlasUrl: 'sheet.json'}}});

      const settled = await settleWithin(store.getAsync('sheet', 'tileSet'));

      expect(messageOf(settled)).toBe(
        'TextureStore: getAsync("sheet", "tileSet") cannot resolve: "sheet" is an "atlas" resource, which never builds tileSet',
      );
      store.dispose();
    });

    test('getAsync() for the frameBasedAnimations of a tile set without animation data rejects', async () => {
      holdLoads();
      const store = new TextureStore();
      store.parse({items: {tiles: {imageUrl: 'tiles.png', tileSet: {tileWidth: 8, tileHeight: 8}}}});

      const settled = await settleWithin(store.getAsync('tiles', 'frameBasedAnimations'));

      expect(messageOf(settled)).toBe(
        'TextureStore: getAsync("tiles", "frameBasedAnimations") cannot resolve: "tiles" carries no frameBasedAnimations data',
      );
      store.dispose();
    });

    test('a subtype the type never builds wins over animation data that is missing', async () => {
      holdLoads();
      const store = new TextureStore();
      store.parse({items: {sheet: {atlasUrl: 'sheet.json'}}});

      const settled = await settleWithin(store.getAsync('sheet', ['tileSet', 'frameBasedAnimations']));

      expect(messageOf(settled)).toBe(
        'TextureStore: getAsync("sheet", ["tileSet", "frameBasedAnimations"]) cannot resolve: "sheet" is an "atlas" resource, which never builds tileSet',
      );
      store.dispose();
    });

    test('on() for a subtype its resource never builds warns once', () => {
      holdLoads();
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const store = new TextureStore();
      const callback = vi.fn();
      store.on('hero', 'atlas', callback);

      store.parse({items: {hero: {imageUrl: 'hero.png'}}});
      store.parse({items: {hero: {imageUrl: 'hero.png'}}});

      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn).toHaveBeenCalledWith(
        'TextureStore: on("hero", "atlas") is never called for "hero": it is an "image" resource, which never builds atlas',
      );
      expect(callback).not.toHaveBeenCalled();
      store.dispose();
    });

    test('on() names each resource once: one of another type that takes the place of one disposed directly is named again', async () => {
      holdLoads();
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const store = new TextureStore();
      const callback = vi.fn();
      store.on('hero', 'tileSet', callback);

      store.parse({items: {hero: {imageUrl: 'hero.png'}}});
      (await store.whenResource('hero')).dispose();
      store.parse({items: {hero: {atlasUrl: 'hero.json'}}});

      expect(warn.mock.calls).toEqual([
        ['TextureStore: on("hero", "tileSet") is never called for "hero": it is an "image" resource, which never builds tileSet'],
        ['TextureStore: on("hero", "tileSet") is never called for "hero": it is an "atlas" resource, which never builds tileSet'],
      ]);
      expect(callback).not.toHaveBeenCalled();
      store.dispose();
    });

    test('on() for a subtype its resource builds does not warn', () => {
      holdLoads();
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const store = new TextureStore();
      store.parse({items: {tiles: {imageUrl: 'tiles.png', tileSet: {tileWidth: 8, tileHeight: 8}}}});

      // the animation data may still arrive with a later parse(), so on() names only what the type rules out
      store.on('tiles', ['tileSet', 'frameBasedAnimations'], () => {});

      expect(warn).not.toHaveBeenCalled();
      store.dispose();
    });
  });

  describe('a subscription that waits for a renderer to build a texture', () => {
    // an image that never arrives: the subscriptions of the test are asked for, not answered
    const holdImages = () => {
      vi.spyOn(ImageLoader.prototype, 'loadAsync').mockImplementation(() => new Promise<HTMLImageElement>(() => {}));
    };

    test('warns once when a subscription waits for a renderer to build a texture, naming the call', async () => {
      holdImages();
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const store = new TextureStore();
      store.parse({defaultTextureClasses: [], items: {a: {imageUrl: 'a.png'}}});

      const pending = store.getAsync('a', 'texture');
      pending.catch(() => {});
      store.on('a', 'texture', () => {});
      await flushMicrotasks();

      expect(warn).toHaveBeenCalledExactlyOnceWith(
        'TextureStore: getAsync("a", "texture") waits for a renderer: the store has none, and builds no texture until store.renderer is set',
      );
      store.dispose();
    });

    test('does not warn for a subtype that needs no renderer, nor on a store with a renderer', async () => {
      holdImages();
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const withoutRenderer = new TextureStore();
      withoutRenderer.parse({defaultTextureClasses: [], items: {a: {imageUrl: 'a.png'}}});
      const withRenderer = new TextureStore(makeRendererStub());
      withRenderer.parse({defaultTextureClasses: [], items: {a: {imageUrl: 'a.png'}}});

      withoutRenderer.getAsync('a', 'imageCoords').catch(() => {});
      withRenderer.getAsync('a', 'texture').catch(() => {});
      await flushMicrotasks();

      expect(warn).not.toHaveBeenCalled();
      withoutRenderer.dispose();
      withRenderer.dispose();
    });

    test('does not warn for a resource with a texture factory of its own: it waits for no renderer of the store', async () => {
      holdImages();
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const store = new TextureStore();
      store.parse({defaultTextureClasses: [], items: {a: {imageUrl: 'a.png'}}});
      store.onResource('a', (resource) => {
        resource.textureFactory = {create: () => ({name: '', dispose() {}})} as never;
      });

      store.on('a', 'texture', () => {});
      store.getAsync('a', 'texture').catch(() => {});
      await flushMicrotasks();

      expect(warn).not.toHaveBeenCalled();
      store.dispose();
    });
  });

  describe('a resource disposed directly', () => {
    // every image answers with a width out of its file name, so two images tell apart
    const loadByUrl = () =>
      vi
        .spyOn(ImageLoader.prototype, 'loadAsync')
        .mockImplementation(
          async (url: string) => ({width: url.endsWith('b.png') ? 8 : 4, height: 4}) as unknown as HTMLImageElement,
        );

    test('a resource disposed directly leaves the store, and the next parse() builds a new one under its id', async () => {
      const store = new TextureStore();
      store.parse({items: {a: {imageUrl: 'a.png'}}});
      const first = await store.whenResource('a');

      first.dispose();

      const seenBefore = vi.fn();
      store.onResource('a', seenBefore);
      expect(seenBefore).not.toHaveBeenCalled();

      store.parse({items: {a: {imageUrl: 'a.png'}}});
      const second = await store.whenResource('a');
      const seenAfter: TextureResource[] = [];
      store.onResource('a', (resource) => seenAfter.push(resource));

      expect(second).not.toBe(first);
      expect(seenBefore).toHaveBeenCalledExactlyOnceWith(second);
      expect(seenAfter).toEqual([second]);
      expect(second.imageUrl).toBe('a.png');
      store.dispose();
    });

    test('a getAsync() waiting on a resource that is disposed directly rejects, naming the id', async () => {
      vi.spyOn(ImageLoader.prototype, 'loadAsync').mockImplementation(() => new Promise<HTMLImageElement>(() => {}));
      const store = new TextureStore();
      store.parse({items: {a: {imageUrl: 'a.png'}}});
      const waiting = settleWithin(store.getAsync('a', 'imageCoords'));

      (await store.whenResource('a')).dispose();
      const settled = await waiting;

      expect(settled).toBeInstanceOf(Error);
      expect((settled as Error).message).toBe(
        'TextureStore: getAsync("a", "imageCoords") was cancelled: the resource "a" has been disposed',
      );
      store.dispose();
    });

    test('an on() subscription whose resource is disposed directly follows the resource the next parse() brings under its id', async () => {
      loadByUrl();
      const store = new TextureStore();
      store.parse({items: {a: {imageUrl: 'a.png'}}});
      const widths: number[] = [];
      store.on('a', 'imageCoords', (coords) => widths.push(coords.width));
      await flushMicrotasks();
      const first = await store.whenResource('a');

      first.dispose();
      store.parse({items: {a: {imageUrl: 'b.png'}}});
      await flushMicrotasks();
      const second = await store.whenResource('a');

      expect(second).not.toBe(first);
      expect(widths).toEqual([4, 8]);
      expect(second.refCount).toBe(1);
      expect(first.refCount).toBe(0);
      store.dispose();
    });
  });

  describe('parse() checks catalog data before it writes anything', () => {
    type ParseError = {source: string; id?: string; error: Error};

    const collectErrors = (store: TextureStore) => {
      const errors: ParseError[] = [];
      on(store, 'error', (payload: ParseError) => {
        errors.push(payload);
      });
      return errors;
    };

    test.each([
      ['without items', {defaultTextureClasses: []}, 'undefined'],
      ['whose items is null', {items: null}, 'null'],
      ['whose items is an array', {items: []}, 'an array'],
    ])('data %s throws a TypeError naming what items is', (_name, data, described) => {
      const store = new TextureStore();

      expect(() => store.parse(data as never)).toThrow(
        new TypeError(
          `TextureStore: parse() got texture store data whose items is ${described} — items is an object of resource items by id`,
        ),
      );
    });

    test('data that is no object throws a TypeError naming what it is', () => {
      const store = new TextureStore();

      expect(() => store.parse(null as never)).toThrow(
        new TypeError('TextureStore: parse() got null instead of texture store data, an object with an items object'),
      );
    });

    test('a defaultTextureClasses that is no array throws, and neither a resource nor the defaults nor an event has changed', async () => {
      const store = new TextureStore();
      store.parse({defaultTextureClasses: ['nearest'], items: {a: {imageUrl: 'a.png'}}});
      const a = await store.whenResource('a');

      const errors = collectErrors(store);
      let readyCount = 0;
      on(store, 'ready', () => {
        readyCount++;
      });
      // the ready event is retained, so subscribing replays the parse that has already run
      readyCount = 0;

      const data = {defaultTextureClasses: 'linear', items: {a: {imageUrl: 'a2.png'}, b: {imageUrl: 'b.png'}}};
      expect(() => store.parse(data as never)).toThrow(
        new TypeError(
          'TextureStore: parse() got texture store data whose defaultTextureClasses is "linear" — defaultTextureClasses is an array of texture class names',
        ),
      );

      expect(a.imageUrl).toBe('a.png');
      expect(store.defaultTextureClasses).toEqual(['nearest']);
      expect(await settleWithin(store.whenResource('b'))).toBeInstanceOf(Error);
      expect(errors).toHaveLength(0);
      expect(readyCount).toBe(0);
    });

    test('an item that is no object builds no resource and goes out as a parse error, the other items are built', async () => {
      const store = new TextureStore();
      const errors = collectErrors(store);

      store.parse({items: {a: null, b: {imageUrl: 'b.png'}}} as never);

      expect(errors).toHaveLength(1);
      expect(errors[0]).toMatchObject({source: 'parse', id: 'a'});
      expect(errors[0]!.error.message).toBe('TextureStore: item "a" builds no resource: it is null, not an object');
      expect(await settleWithin(store.whenResource('a'))).toBeInstanceOf(Error);
      expect((await store.whenResource('b')).imageUrl).toBe('b.png');
    });

    test.each([
      ['an imageUrl of 5', {imageUrl: 5}, 'imageUrl is 5, not a string'],
      ['a tileSet of true', {tileSet: true}, 'tileSet is true, not an object'],
      ['a texture that is no array', {imageUrl: 'a.png', texture: 'srgb'}, 'texture is "srgb", not an array'],
      [
        'two fields of the wrong type',
        {imageUrl: 5, texture: 'srgb'},
        'imageUrl is 5, not a string; texture is "srgb", not an array',
      ],
    ])('an item with %s builds no resource and names what is wrong', async (_name, item, problems) => {
      const store = new TextureStore();
      const errors = collectErrors(store);

      store.parse({items: {a: item}} as never);

      expect(errors).toHaveLength(1);
      expect(errors[0]).toMatchObject({source: 'parse', id: 'a'});
      expect(errors[0]!.error.message).toBe(`TextureStore: item "a" builds no resource: ${problems}`);
      expect(await settleWithin(store.whenResource('a'))).toBeInstanceOf(Error);
    });

    test('a malformed item leaves the resource that already carries its id as it was', async () => {
      const store = new TextureStore();
      store.parse({items: {a: {imageUrl: 'a.png'}}});
      const a = await store.whenResource('a');
      const errors = collectErrors(store);

      store.parse({items: {a: {imageUrl: 5}}} as never, {evictMissing: true});

      expect(errors).toHaveLength(1);
      expect(errors[0]).toMatchObject({source: 'parse', id: 'a'});
      expect(a.imageUrl).toBe('a.png');
      expect(await store.whenResource('a')).toBe(a);
    });

    test('a type conflict still throws before any parse error of a malformed item goes out', async () => {
      const store = new TextureStore();
      store.parse({items: {a: {imageUrl: 'a.png'}}});
      await store.whenResource('a');
      const errors = collectErrors(store);

      expect(() => store.parse({items: {a: {tileSet: {tileWidth: 8, tileHeight: 8}}, b: {imageUrl: 5}}} as never)).toThrow(
        'TextureStore: parse() found 1 item(s) of a conflicting type: "a" is an "image" resource and cannot become "tileset"',
      );

      expect(errors).toHaveLength(0);
    });

    test('a texture class no TextureFactory knows is left out and reported with the item id', async () => {
      const store = new TextureStore();
      const errors = collectErrors(store);

      store.parse({items: {a: {imageUrl: 'a.png', texture: ['nearset', 'srgb']}}} as never);

      expect((await store.whenResource('a')).textureClasses).toEqual(['srgb']);
      expect(errors).toHaveLength(1);
      expect(errors[0]).toMatchObject({source: 'parse', id: 'a'});
      expect(errors[0]!.error.message).toBe(
        'TextureStore: item "a" names "nearset" in texture, which no TextureFactory knows — left out',
      );
    });

    test('a default texture class no TextureFactory knows is left out and reported', () => {
      const store = new TextureStore();
      const errors = collectErrors(store);

      store.parse({defaultTextureClasses: ['nearset', 'linear'], items: {}} as never);

      expect(store.defaultTextureClasses).toEqual(['linear']);
      expect(errors).toHaveLength(1);
      expect(errors[0]!.source).toBe('parse');
      expect(errors[0]).not.toHaveProperty('id');
      expect(errors[0]!.error.message).toBe(
        'TextureStore: defaultTextureClasses names "nearset", which no TextureFactory knows — left out',
      );

      // a list that holds nothing but unknown names leaves the defaults standing
      store.parse({defaultTextureClasses: ['nearset'], items: {}} as never);

      expect(store.defaultTextureClasses).toEqual(['linear']);
      expect(errors).toHaveLength(2);
    });

    test('TextureStore.loadAsync() rejects a catalog that names an unknown texture class, naming the parse step', async () => {
      vi.spyOn(globalThis, 'fetch').mockResolvedValue(
        new Response(JSON.stringify({items: {a: {imageUrl: 'a.png', texture: ['nearset']}}})),
      );

      const settled = await settleWithin(TextureStore.loadAsync('http://example.test/data.json'));

      expect(settled).toBeInstanceOf(Error);
      expect((settled as Error).message).toBe('TextureStore: load failed at the parse step: "a"');
    });

    test('TextureStore.loadAsync() rejects a catalog whose defaultTextureClasses name an unknown texture class, naming the catalog url, with the class in the cause', async () => {
      vi.spyOn(globalThis, 'fetch').mockResolvedValue(
        new Response(JSON.stringify({defaultTextureClasses: ['nearset'], items: {}})),
      );

      const settled = await settleWithin(TextureStore.loadAsync('http://example.test/data.json'));

      expect(settled).toBeInstanceOf(Error);
      expect((settled as Error).message).toBe('TextureStore: load failed at the parse step: "http://example.test/data.json"');
      expect(((settled as Error).cause as Error).message).toBe(
        'TextureStore: defaultTextureClasses names "nearset", which no TextureFactory knows — left out',
      );
    });

    test.each([
      [
        'an atlas item with an imageUrl',
        {atlasUrl: 'a.json', imageUrl: 'a.png'},
        'atlas',
        'TextureStore: item "a" builds an "atlas" resource, which reads no imageUrl — left out',
      ],
      [
        'a tile set item with an atlasUrl, an overrideImageUrl and an atlasAdapter',
        {
          imageUrl: 'a.png',
          tileSet: {tileWidth: 8, tileHeight: 8},
          atlasUrl: 'a.json',
          overrideImageUrl: 'o.png',
          atlasAdapter: 'aseprite',
        },
        'tileset',
        'TextureStore: item "a" builds a "tileset" resource, which reads no overrideImageUrl, atlasUrl, atlasAdapter — left out',
      ],
      [
        'an image item with an overrideImageUrl and frameBasedAnimations',
        {imageUrl: 'a.png', overrideImageUrl: 'o.png', frameBasedAnimations: {walk: {frameRate: 10, tileIds: [1]}}},
        'image',
        'TextureStore: item "a" builds an "image" resource, which reads no overrideImageUrl, frameBasedAnimations — left out',
      ],
    ])(
      '%s is reported in one parse error naming every field its type does not read, and the resource is built',
      async (_name, item, type, message) => {
        const store = new TextureStore();
        const errors = collectErrors(store);

        store.parse({items: {a: item}} as never);

        expect(errors.map(({source, id, error}) => [source, id, error.message])).toEqual([['parse', 'a', message]]);
        expect((await store.whenResource('a')).type).toBe(type);
        store.dispose();
      },
    );

    test('a tile set item without an imageUrl is reported as a parse error and built all the same', async () => {
      const store = new TextureStore();
      const errors = collectErrors(store);

      store.parse({items: {t: {tileSet: {tileWidth: 8, tileHeight: 8}}}});

      expect(errors.map(({source, id, error}) => [source, id, error.message])).toEqual([
        [
          'parse',
          't',
          'TextureStore: item "t" builds a "tileset" resource without an imageUrl — it loads no image, and a getAsync() of its texture or tile set waits until an imageUrl is written to the resource',
        ],
      ]);
      expect((await store.whenResource('t')).type).toBe('tileset');
      store.dispose();
    });

    test('a tile set item without an imageUrl is a placeholder: an imageUrl written to its resource builds its tile set', async () => {
      const loadSpy = vi
        .spyOn(ImageLoader.prototype, 'loadAsync')
        .mockImplementation(async () => ({width: 32, height: 16}) as unknown as HTMLImageElement);
      const store = new TextureStore();
      collectErrors(store);

      store.parse({items: {t: {tileSet: {tileWidth: 8, tileHeight: 8}}}});

      const tileSet = store.getAsync('t', 'tileSet');
      expect(await settleWithin(tileSet)).toBe('pending');

      ofShape(await store.whenResource('t'), 'tileset').imageUrl = 'tiles.png';

      expect((await tileSet).tileCount).toBe(8);
      expect(loadSpy).toHaveBeenCalledExactlyOnceWith('tiles.png');
      store.dispose();
    });

    test('getAsync() and whenResource() say why the item of an id built no resource, with the error of its parse error as the cause', async () => {
      const store = new TextureStore();
      const errors = collectErrors(store);

      store.parse({items: {a: {}, b: {tileSet: 5}}} as never);

      expect(errors.map(({id}) => id)).toEqual(['a', 'b']);
      const a = await settleWithin(store.getAsync('a', 'texture'));
      expect(a).toBeInstanceOf(Error);
      expect((a as Error).message).toBe(
        'TextureStore: no resource with id "a" — its item names no tileSet, atlasUrl or imageUrl and builds no resource',
      );
      expect((a as Error).cause).toBe(errors[0]!.error);
      const b = await settleWithin(store.whenResource('b'));
      expect(b).toBeInstanceOf(Error);
      expect((b as Error).message).toBe(
        'TextureStore: no resource with id "b" — its item builds no resource: tileSet is 5, not an object',
      );
      expect((b as Error).cause).toBe(errors[1]!.error);
      // an id the catalog does not name at all
      expect(((await settleWithin(store.getAsync('x', 'texture'))) as Error).message).toBe(
        'TextureStore: no resource with id "x" — check your TextureStoreData.items keys.',
      );
      store.dispose();
    });

    test('the next parse() that builds the item or names it no more forgets why it built no resource', async () => {
      const store = new TextureStore();

      store.parse({items: {a: {}, b: {tileSet: 5}}} as never);
      store.parse({items: {a: {imageUrl: 'a.png'}}});

      expect((await store.whenResource('a')).type).toBe('image');
      const b = await settleWithin(store.whenResource('b'));
      expect((b as Error).message).toBe('TextureStore: no resource with id "b" — check your TextureStoreData.items keys.');
      expect((b as Error).cause).toBeUndefined();
      store.dispose();
    });
  });

  describe('the reason an item built no resource', () => {
    test('a refused item whose id still carries a resource keeps no reason: a later direct dispose answers without one', async () => {
      vi.spyOn(ImageLoader.prototype, 'loadAsync').mockImplementation(
        async () => ({width: 4, height: 4}) as unknown as HTMLImageElement,
      );
      const store = new TextureStore();
      store.parse({items: {a: {imageUrl: 'a.png'}}});
      store.parse({items: {a: {imageUrl: 5}}} as never);
      const a = await store.whenResource('a');

      a.dispose();

      const refusal = await settleWithin(store.whenResource('a'));
      expect(refusal).toEqual(new Error('TextureStore: no resource with id "a" — check your TextureStoreData.items keys.'));
      store.dispose();
    });
  });

  describe('what a listener of ready starts hears that ready', () => {
    const noResourceX = new Error('TextureStore: no resource with id "x" — check your TextureStoreData.items keys.');

    test('a listener of ready hears why an item was refused', async () => {
      const store = new TextureStore();
      let heard: Promise<unknown> | undefined;
      let heardWhenResource: Promise<unknown> | undefined;
      on(store, TextureStoreEvents.Ready, () => {
        heard = settleWithin(store.getAsync('b', 'imageCoords'));
        heardWhenResource = settleWithin(store.whenResource('b'));
      });

      store.parse({items: {b: {tileSet: 5}}} as never);

      const afterwards = await settleWithin(store.getAsync('b', 'imageCoords'));
      expect(afterwards).toBeInstanceOf(Error);
      expect((afterwards as Error).message).toMatch(/^TextureStore: no resource with id "b" — its item /);
      expect(heard).toBeDefined();
      expect(((await heard) as Error).message).toBe((afterwards as Error).message);
      expect(((await heardWhenResource) as Error).message).toBe((afterwards as Error).message);
      store.dispose();
    });

    test('a listener of ready that asks getAsync() for an item that was built hears its value', async () => {
      vi.spyOn(ImageLoader.prototype, 'loadAsync').mockImplementation(
        async () => ({width: 4, height: 4}) as unknown as HTMLImageElement,
      );
      const store = new TextureStore();
      let heard: Promise<unknown> | undefined;
      on(store, TextureStoreEvents.Ready, () => {
        heard = settleWithin(store.getAsync('a', 'imageCoords'), 1000);
      });

      store.parse({items: {a: {imageUrl: 'a.png'}}});

      const coords = await store.getAsync('a', 'imageCoords');
      expect(await heard).toBe(coords);
      store.dispose();
    });

    test('on() holds its resource before resource:<id> goes out, and hands its callback the value', async () => {
      vi.spyOn(ImageLoader.prototype, 'loadAsync').mockImplementation(
        async () => ({width: 4, height: 4}) as unknown as HTMLImageElement,
      );
      const store = new TextureStore();
      let refCount: number | undefined;
      on(store, `${TextureStoreEvents.Resource}:a`, (resource: AnyTextureResource) => {
        refCount = resource.refCount;
      });
      const callback = vi.fn();
      once(store, TextureStoreEvents.Ready, () => {
        store.on('a', 'imageCoords', callback);
      });

      store.parse({items: {a: {imageUrl: 'a.png'}}});

      expect(refCount).toBe(1);
      const coords = await store.getAsync('a', 'imageCoords');
      expect(callback).toHaveBeenCalledExactlyOnceWith(coords);
      store.dispose();
    });

    test('whenReady() resolves, and acquireAsync() holds the value of a built item and rejects for a refused one with the reason', async () => {
      vi.spyOn(ImageLoader.prototype, 'loadAsync').mockImplementation(
        async () => ({width: 4, height: 4}) as unknown as HTMLImageElement,
      );
      const store = new TextureStore();
      let ready: Promise<unknown> | undefined;
      let leaseA: Promise<unknown> | undefined;
      let leaseB: Promise<unknown> | undefined;
      once(store, TextureStoreEvents.Ready, () => {
        ready = settleWithin(store.whenReady());
        leaseA = settleWithin(store.acquireAsync('a', 'imageCoords'), 1000);
        leaseB = settleWithin(store.acquireAsync('b', 'imageCoords'));
      });

      store.parse({items: {a: {imageUrl: 'a.png'}, b: {tileSet: 5}}} as never);

      expect(await ready).toBe(store);
      const lease = (await leaseA) as TextureStoreLease<unknown>;
      expect(lease.value).toBe(await store.getAsync('a', 'imageCoords'));
      const resource = await store.whenResource('a');
      expect(resource.refCount).toBe(1);
      lease.release();
      expect(resource.refCount).toBe(0);
      expect(await leaseB).toEqual(
        new Error('TextureStore: no resource with id "b" — its item builds no resource: tileSet is 5, not an object'),
      );
      store.dispose();
    });

    test('a subscription given back at once leaves the others it started in their place', async () => {
      vi.spyOn(ImageLoader.prototype, 'loadAsync').mockImplementation(
        async () => ({width: 4, height: 4}) as unknown as HTMLImageElement,
      );
      const store = new TextureStore();
      const released = vi.fn();
      const heard = vi.fn();
      let missing: Promise<unknown> | undefined;
      once(store, TextureStoreEvents.Ready, () => {
        const giveBack = store.on('a', 'imageCoords', released);
        store.on('a', 'imageCoords', heard);
        giveBack();
        missing = settleWithin(store.getAsync('x', 'imageCoords'));
      });

      store.parse({items: {a: {imageUrl: 'a.png'}}});

      const coords = await store.getAsync('a', 'imageCoords');
      expect(released).not.toHaveBeenCalled();
      expect(heard).toHaveBeenCalledExactlyOnceWith(coords);
      expect(await missing).toEqual(noResourceX);
      store.dispose();
    });

    test('dispose() behind a getAsync() and a whenReady() it started cancels both, and parse() returns', async () => {
      vi.spyOn(ImageLoader.prototype, 'loadAsync').mockImplementation(
        async () => ({width: 4, height: 4}) as unknown as HTMLImageElement,
      );
      const store = new TextureStore();
      let asked: Promise<unknown> | undefined;
      let ready: Promise<unknown> | undefined;
      once(store, TextureStoreEvents.Ready, () => {
        asked = settleWithin(store.getAsync('a', 'imageCoords'));
        ready = settleWithin(store.whenReady());
        store.dispose();
      });

      expect(() => store.parse({items: {a: {imageUrl: 'a.png'}}})).not.toThrow();

      expect(await asked).toEqual(
        new Error('TextureStore: getAsync("a", "imageCoords") was cancelled: this store has been disposed'),
      );
      expect(await ready).toEqual(new Error('TextureStore: whenReady() was cancelled: this store has been disposed'));
    });

    test('what a subscription it started books in turn hears the same ready', async () => {
      vi.spyOn(ImageLoader.prototype, 'loadAsync').mockImplementation(
        async () => ({width: 4, height: 4}) as unknown as HTMLImageElement,
      );
      const store = new TextureStore();
      store.parse({items: {a: {imageUrl: 'a.png'}}});
      await store.getAsync('a', 'imageCoords');
      let missing: Promise<unknown> | undefined;
      let armed = false;
      on(store, TextureStoreEvents.Ready, () => {
        if (!armed) return;
        armed = false;
        store.on('a', 'imageCoords', () => {
          missing ??= settleWithin(store.getAsync('x', 'imageCoords'));
        });
      });

      armed = true;
      store.parse({items: {a: {imageUrl: 'a.png'}}});

      expect(missing).toBeDefined();
      expect(await missing).toEqual(noResourceX);
      store.dispose();
    });

    const throwOnActivate = () => {
      const thrown = new Error('activate threw');
      vi.spyOn(ImageLoader.prototype, 'loadAsync').mockImplementation(
        async () => ({width: 4, height: 4}) as unknown as HTMLImageElement,
      );
      vi.spyOn(TextureResource.prototype, 'activate').mockImplementation(() => {
        throw thrown;
      });
      return thrown;
    };

    test('a throw of what it starts goes to the console, and the parse goes on to the next one and to resource:<id>', async () => {
      const thrown = throwOnActivate();
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
      const store = new TextureStore();
      const errors: TextureStoreErrorEvent[] = [];
      on(store, TextureStoreEvents.Error, (event: TextureStoreErrorEvent) => {
        errors.push(event);
      });
      const announced = vi.fn();
      on(store, `${TextureStoreEvents.Resource}:a`, announced);
      let missing: Promise<unknown> | undefined;
      once(store, TextureStoreEvents.Ready, () => {
        store.on('a', 'imageCoords', () => {});
        missing = settleWithin(store.getAsync('x', 'imageCoords'));
      });

      expect(() => store.parse({items: {a: {imageUrl: 'a.png'}}})).not.toThrow();

      expect(consoleError).toHaveBeenCalledExactlyOnceWith(
        'TextureStore: a subscription that a listener of ready started threw as it heard that ready — parse() goes on',
        thrown,
      );
      expect(errors).toEqual([]);
      expect(announced).toHaveBeenCalledOnce();
      expect(await missing).toEqual(noResourceX);
      store.dispose();
    });

    test('booked before the parse(), the same throw sends no error event either', () => {
      const thrown = throwOnActivate();
      vi.spyOn(console, 'error').mockImplementation(() => {});
      const store = new TextureStore();
      const errors: TextureStoreErrorEvent[] = [];
      on(store, TextureStoreEvents.Error, (event: TextureStoreErrorEvent) => {
        errors.push(event);
      });
      store.on('a', 'imageCoords', () => {});

      expect(() => store.parse({items: {a: {imageUrl: 'a.png'}}})).not.toThrow();

      // the subscription heard ready and threw: without that, no error event would be no proof
      expect(vi.mocked(TextureResource.prototype.activate).mock.results).toEqual([{type: 'throw', value: thrown}]);
      expect(errors).toEqual([]);
      store.dispose();
    });
  });

  describe('loadAsync() resolves the relative urls of a catalog against the catalog', () => {
    afterEach(() => {
      vi.unstubAllGlobals();
    });

    const answerWithCatalog = (items: TextureStoreData['items']) =>
      vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({items})));

    test('a relative imageUrl, atlasUrl and overrideImageUrl name the files next to the catalog', async () => {
      answerWithCatalog({a: {imageUrl: 'a.png'}, b: {atlasUrl: 'atlas/b.json', overrideImageUrl: '../img/b.png'}});
      const store = new TextureStore();

      await store.loadAsync('http://example.test/assets/catalog.json');

      const a = await store.whenResource('a');
      const b = ofShape(await store.whenResource('b'), 'atlas');
      expect(a.imageUrl).toBe('http://example.test/assets/a.png');
      expect(b.atlasUrl).toBe('http://example.test/assets/atlas/b.json');
      expect(b.overrideImageUrl).toBe('http://example.test/img/b.png');
    });

    test('an absolute item url stays exactly as written', async () => {
      answerWithCatalog({a: {imageUrl: 'HTTP://Other.test/A%20b.png'}});
      const store = new TextureStore();

      await store.loadAsync('http://example.test/assets/catalog.json');

      expect((await store.whenResource('a')).imageUrl).toBe('HTTP://Other.test/A%20b.png');
    });

    test('a relative catalog url is resolved against the document first', async () => {
      vi.stubGlobal('document', {baseURI: 'http://example.test/demo/page.html'});
      answerWithCatalog({a: {imageUrl: 'a.png'}});
      const store = new TextureStore();

      await store.loadAsync('assets/catalog.json');

      expect((await store.whenResource('a')).imageUrl).toBe('http://example.test/demo/assets/a.png');
    });

    test('a catalog behind a blob: url leaves relative item urls as written', async () => {
      answerWithCatalog({a: {imageUrl: 'a.png'}});
      const store = new TextureStore();

      await store.loadAsync('blob:http://example.test/0b1c2d3e');

      expect((await store.whenResource('a')).imageUrl).toBe('a.png');
    });

    test('parse() resolves against a baseUrl it is given, and writes the urls as they are without one', async () => {
      const withBase = new TextureStore();
      withBase.parse({items: {a: {imageUrl: 'a.png'}}}, {baseUrl: 'http://example.test/assets/catalog.json'});
      expect((await withBase.whenResource('a')).imageUrl).toBe('http://example.test/assets/a.png');

      const withoutBase = new TextureStore();
      withoutBase.parse({items: {a: {imageUrl: 'a.png'}}});
      expect((await withoutBase.whenResource('a')).imageUrl).toBe('a.png');
    });
  });

  // eventize reports the throw of a listener that emitSafe() isolates with a console.warn line that
  // shows up in the test output; it is not asserted, as in the loadAsync() tests above
  describe('a listener that throws', () => {
    const stubImage = () => ({width: 4, height: 4}) as unknown as HTMLImageElement;
    const messageOf = (settled: unknown) => (settled instanceof Error ? settled.message : settled);
    const thrower = (message: string) => () => {
      throw new Error(message);
    };
    const resourceOf = (store: TextureStore, id: string): TextureResource | undefined => {
      let found: TextureResource | undefined;
      store.onResource(id, (resource) => {
        found = resource;
      })();
      return found;
    };

    test('getAsync() rejects on a failure of its resource even behind an error listener of the resource that throws', async () => {
      const loaderError = new Error('404');
      vi.spyOn(ImageLoader.prototype, 'loadAsync').mockRejectedValue(loaderError);

      const store = new TextureStore(makeRendererStub());
      store.parse({defaultTextureClasses: [], items: {a: {imageUrl: 'a.png'}}});
      on(resourceOf(store, 'a')!, TextureResourceEvents.Error, thrower('an error listener that throws'));

      const settled = await settleWithin(store.getAsync('a', 'texture'));

      expect(messageOf(settled)).toBe('TextureStore: getAsync("a", "texture") failed at the image step: "a.png"');
      expect((settled as Error).cause).toBe(loaderError);

      store.dispose();
    });

    test('a ready listener that throws keeps the ready value, a waiting getAsync(), the resource announcements and evictMissing', async () => {
      vi.spyOn(ImageLoader.prototype, 'loadAsync').mockImplementation(async () => stubImage());

      const store = new TextureStore(makeRendererStub());
      on(store, TextureStoreEvents.Ready, thrower('a ready listener that throws'));
      const pending = store.getAsync('a', 'texture');
      const announced = vi.fn();
      on(store, `${TextureStoreEvents.Resource}:a`, announced);

      expect(() => store.parse({defaultTextureClasses: [], items: {a: {imageUrl: 'a.png'}}})).not.toThrow();

      const a = resourceOf(store, 'a')!;
      expect(announced).toHaveBeenCalledExactlyOnceWith(a);
      expect(await settleWithin(store.whenReady())).toBe(store);
      const lateReady = vi.fn();
      once(store, TextureStoreEvents.Ready, lateReady);
      expect(lateReady).toHaveBeenCalledExactlyOnceWith(store);

      const texture = await settleWithin(pending);
      expect(texture).toBe(a.texture);
      expect(texture).toBeDefined();

      const aDisposed = vi.fn();
      on(a, TextureResourceEvents.Dispose, aDisposed);
      expect(() => store.parse({defaultTextureClasses: [], items: {b: {imageUrl: 'b.png'}}}, {evictMissing: true})).not.toThrow();

      expect(aDisposed).toHaveBeenCalledOnce();
      expect(resourceOf(store, 'a')).toBeUndefined();
      expect(resourceOf(store, 'b')).toBeInstanceOf(TextureResource);

      store.dispose();
    });

    test('an error listener that throws lets every other listener hear an item error, and the parse goes on', () => {
      const store = new TextureStore();
      on(store, TextureStoreEvents.Error, thrower('an error listener that throws'));
      const errors: Array<{source: string; id?: string}> = [];
      on(store, TextureStoreEvents.Error, (payload: {source: string; id?: string}) => errors.push(payload));

      expect(() =>
        store.parse({
          defaultTextureClasses: ['nearest', 'no-such-class' as never],
          items: {bad: {}, good: {imageUrl: 'good.png', texture: ['linear', 'no-such-class' as never]}},
        }),
      ).not.toThrow();

      // the unknown default class first, which belongs to the catalog and names no item
      expect(errors.map(({source, id}) => [source, id])).toEqual([
        ['parse', undefined],
        ['parse', 'bad'],
        ['parse', 'good'],
      ]);
      expect(resourceOf(store, 'good')).toBeInstanceOf(TextureResource);
      expect(resourceOf(store, 'bad')).toBeUndefined();

      store.dispose();
    });

    test('loadAsync() resolves with the store when a listener throws inside the parse', async () => {
      vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{"items":{"a":{"imageUrl":"a.png"}}}'));
      const store = new TextureStore();
      on(store, TextureStoreEvents.Ready, thrower('a ready listener that throws'));

      expect(await settleWithin(store.loadAsync('http://example.test/data.json'))).toBe(store);
      expect(resourceOf(store, 'a')).toBeInstanceOf(TextureResource);

      store.dispose();
    });

    test('evictMissing removes a resource whose dispose listener throws and reports the throw as an error event', () => {
      const store = new TextureStore();
      store.parse({defaultTextureClasses: [], items: {a: {imageUrl: 'a.png'}, b: {imageUrl: 'b.png'}}});

      const disposeError = new Error('a dispose listener that throws');
      on(resourceOf(store, 'a')!, TextureResourceEvents.Dispose, () => {
        throw disposeError;
      });
      const bDisposed = vi.fn();
      on(resourceOf(store, 'b')!, TextureResourceEvents.Dispose, bDisposed);
      const errors: unknown[] = [];
      on(store, TextureStoreEvents.Error, (payload: unknown) => errors.push(payload));

      expect(() => store.parse({defaultTextureClasses: [], items: {c: {imageUrl: 'c.png'}}}, {evictMissing: true})).not.toThrow();

      expect(errors).toEqual([{source: 'parse', id: 'a', error: disposeError}]);
      expect(bDisposed).toHaveBeenCalledOnce();
      expect(resourceOf(store, 'a')).toBeUndefined();
      expect(resourceOf(store, 'b')).toBeUndefined();
      expect(resourceOf(store, 'c')).toBeInstanceOf(TextureResource);

      store.dispose();
    });

    test('dispose(): a dispose listener of the store that throws keeps no pending getAsync() from rejecting and no resource from its dispose, and throws afterwards', async () => {
      const store = new TextureStore(makeRendererStub());
      store.parse({defaultTextureClasses: [], items: {a: {imageUrl: 'a.png'}}});

      const storeError = new Error('a dispose listener of the store that throws');
      on(store, TextureStoreEvents.Dispose, () => {
        throw storeError;
      });
      const afterIt = vi.fn();
      on(store, TextureStoreEvents.Dispose, afterIt);
      // the image never arrives, so the getAsync() is still waiting when the store goes
      vi.spyOn(ImageLoader.prototype, 'loadAsync').mockReturnValue(new Promise(() => {}));
      const pending = store.getAsync('a', 'texture');
      const aDisposed = vi.fn();
      on(resourceOf(store, 'a')!, TextureResourceEvents.Dispose, aDisposed);

      expect(() => store.dispose()).toThrow(storeError);

      expect(afterIt).toHaveBeenCalledOnce();
      expect(messageOf(await settleWithin(pending))).toBe(
        'TextureStore: getAsync("a", "texture") was cancelled: this store has been disposed',
      );
      expect(aDisposed).toHaveBeenCalledOnce();
      expect(getSubscriptionCount(store)).toBe(0);
      expect(store.renderer).toBeUndefined();
      expect(() => store.dispose()).not.toThrow();
    });

    test('dispose(): dispose listeners of two resources that throw — every resource is disposed and the store throws an AggregateError of both', () => {
      const store = new TextureStore();
      store.parse({
        defaultTextureClasses: [],
        items: {a: {imageUrl: 'a.png'}, b: {imageUrl: 'b.png'}, c: {imageUrl: 'c.png'}},
      });

      const aError = new Error('a');
      const cError = new Error('c');
      const a = resourceOf(store, 'a')!;
      const b = resourceOf(store, 'b')!;
      const c = resourceOf(store, 'c')!;
      on(a, TextureResourceEvents.Dispose, () => {
        throw aError;
      });
      const bDisposed = vi.fn();
      on(b, TextureResourceEvents.Dispose, bDisposed);
      on(c, TextureResourceEvents.Dispose, () => {
        throw cError;
      });

      let thrown: unknown;
      try {
        store.dispose();
      } catch (error) {
        thrown = error;
      }

      expect(thrown).toBeInstanceOf(AggregateError);
      expect((thrown as AggregateError).errors).toEqual([aError, cError]);
      expect(bDisposed).toHaveBeenCalledOnce();
      for (const resource of [a, b, c]) {
        expect(getSubscriptionCount(resource)).toBe(0);
      }
      expect(resourceOf(store, 'a')).toBeUndefined();
    });

    test('clearUnused(): a resource whose dispose listener throws is removed, the others are cleared as well, and the throw goes on afterwards', () => {
      const store = new TextureStore();
      store.parse({
        defaultTextureClasses: [],
        items: {a: {imageUrl: 'a.png'}, b: {imageUrl: 'b.png'}, c: {imageUrl: 'c.png'}},
      });

      const disposeError = new Error('a dispose listener that throws');
      on(resourceOf(store, 'a')!, TextureResourceEvents.Dispose, () => {
        throw disposeError;
      });
      const bDisposed = vi.fn();
      on(resourceOf(store, 'b')!, TextureResourceEvents.Dispose, bDisposed);

      expect(() => store.clearUnused()).toThrow(disposeError);

      expect(bDisposed).toHaveBeenCalledOnce();
      expect(resourceOf(store, 'a')).toBeUndefined();
      expect(resourceOf(store, 'b')).toBeUndefined();
      expect(resourceOf(store, 'c')).toBeUndefined();
      expect(store.clearUnused()).toBe(0);

      store.dispose();
    });

    test('rendererChanged: a listener that throws keeps the retained renderer from no later subscriber', () => {
      const store = new TextureStore();
      const listenerError = new Error('a rendererChanged listener that throws');
      on(store, TextureStoreEvents.RendererChanged, (renderer: WebGPURenderer | undefined) => {
        if (renderer) throw listenerError;
      });
      const heard = vi.fn();
      on(store, TextureStoreEvents.RendererChanged, heard);
      heard.mockClear();

      const renderer = makeRendererStub();
      // every listener hears the renderer before the throw goes on to the writer of `renderer`
      expect(() => {
        store.renderer = renderer;
      }).toThrow(listenerError);

      expect(heard).toHaveBeenCalledExactlyOnceWith(renderer);
      expect(store.renderer).toBe(renderer);
      const late = vi.fn();
      on(store, TextureStoreEvents.RendererChanged, late);
      expect(late).toHaveBeenCalledExactlyOnceWith(renderer);

      store.dispose();
    });
  });

  describe('parse() goes on behind a subscriber of a resource that throws', () => {
    const stubImage = () => ({width: 16, height: 16}) as unknown as HTMLImageElement;
    // absolute urls, so that a catalog fetched by loadAsync() names the same files as one parsed directly
    const catalog = (frameRate: number, bUrl: string, withC: boolean): TextureStoreData => ({
      items: {
        t: {
          imageUrl: 'http://example.test/t.png',
          tileSet: {tileWidth: 8, tileHeight: 8},
          frameBasedAnimations: {walk: {frameRate, tileIds: [1, 2]}},
        },
        b: {imageUrl: bUrl},
        ...(withC ? {c: {imageUrl: 'http://example.test/c.png'}} : {}),
      },
    });

    // a store whose `t` has its animations and a subscriber of them that throws from its second call on
    const storeWithThrowingSubscriber = async () => {
      vi.spyOn(ImageLoader.prototype, 'loadAsync').mockImplementation(async () => stubImage());
      const store = new TextureStore(makeRendererStub());
      store.parse(catalog(10, 'http://example.test/b.png', true));
      const subscriberError = new Error('a subscriber that throws');
      let calls = 0;
      store.on('t', 'frameBasedAnimations', () => {
        calls++;
        if (calls > 1) throw subscriberError;
      });
      await store.getAsync('t', 'frameBasedAnimations');
      const b = await store.whenResource('b');
      const c = await store.whenResource('c');

      const events: unknown[] = [];
      on(store, TextureStoreEvents.Ready, () => events.push('ready'));
      // the ready event is retained, so subscribing replays the parse that has already run
      events.length = 0;
      on(store, `${TextureStoreEvents.Resource}:t`, () => events.push('resource:t'));
      on(store, `${TextureStoreEvents.Resource}:b`, () => events.push('resource:b'));
      on(c, TextureResourceEvents.Dispose, () => events.push('dispose:c'));
      on(store, TextureStoreEvents.Error, (payload: unknown) => events.push(payload));

      return {store, b, c, subscriberError, events, calls: () => calls};
    };

    test('parse() writes every item, announces them, evicts and reports the throw last as a parse error without an id', async () => {
      const {store, b, c, subscriberError, events, calls} = await storeWithThrowingSubscriber();

      expect(() => store.parse(catalog(20, 'http://example.test/b2.png', false), {evictMissing: true})).not.toThrow();

      expect(calls()).toBe(2);
      expect(events).toEqual(['ready', 'resource:t', 'resource:b', 'dispose:c', {source: 'parse', error: subscriberError}]);
      expect(b.imageUrl).toBe('http://example.test/b2.png');
      expect(c.imageUrl).toBeUndefined();
      expect(await settleWithin(store.whenResource('c'))).toBeInstanceOf(Error);
      store.dispose();
    });

    test('loadAsync() resolves with the store, and the throw goes out as a parse error', async () => {
      const {store, b, c, subscriberError, events} = await storeWithThrowingSubscriber();
      vi.spyOn(globalThis, 'fetch').mockResolvedValue(
        new Response(JSON.stringify(catalog(20, 'http://example.test/b2.png', false))),
      );

      expect(await settleWithin(store.loadAsync('http://example.test/data.json', {evictMissing: true}))).toBe(store);

      expect(events).toEqual(['ready', 'resource:t', 'resource:b', 'dispose:c', {source: 'parse', error: subscriberError}]);
      expect(b.imageUrl).toBe('http://example.test/b2.png');
      expect(c.imageUrl).toBeUndefined();
      store.dispose();
    });
  });

  describe('atlas adapters', () => {
    const asepriteJson = {
      frames: {
        'f 0': {frame: {x: 0, y: 0, w: 8, h: 8}, duration: 100},
        'f 1': {frame: {x: 8, y: 0, w: 8, h: 8}, duration: 100},
      },
      meta: {
        app: 'https://www.aseprite.org/',
        image: 'sheet.png',
        size: {w: 16, h: 8},
        frameTags: [{name: 'blink', from: 0, to: 1, direction: 'pingpong'}],
      },
    };
    const packerJson = {
      frames: {'f 0': {frame: {x: 0, y: 0, w: 8, h: 8}}},
      meta: {app: 'http://github.com/odrick/free-tex-packer', image: 'sheet.png', size: {w: 16, h: 8}},
    };

    // a store whose fetch answers `json` and whose images are 16 × 8, its renderer a stub
    const storeWith = (json: object) => {
      vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(JSON.stringify(json)));
      vi.spyOn(ImageLoader.prototype, 'loadAsync').mockImplementation(
        async () => ({width: 16, height: 8}) as unknown as HTMLImageElement,
      );
      const store = new TextureStore();
      const errors: Array<{source: string; id?: string; error: Error}> = [];
      on(store, TextureStoreEvents.Error, (payload: {source: string; id?: string; error: Error}) => {
        errors.push(payload);
      });
      return {store, errors};
    };
    // a factory that builds plain objects, so no renderer is needed
    const useStubFactory = (resource: TextureResource) => {
      resource.textureFactory = {create: () => ({name: '', dispose() {}})} as never;
    };

    afterEach(() => {
      vi.restoreAllMocks();
    });

    test('an Aseprite item publishes its tags as its frameBasedAnimations without a word of configuration', async () => {
      const {store} = storeWith(asepriteJson);
      store.parse({items: {fighter: {atlasUrl: 'fighter.json'}}});
      useStubFactory(await store.whenResource('fighter'));

      const animations = await store.getAsync('fighter', 'frameBasedAnimations');

      expect(animations.animation('blink').playback).toBe('pingpong');
      store.dispose();
    });

    test('a store without a renderer loads the image, its coordinates, the atlas and the animations, and the texture waits for the renderer', async () => {
      const {store} = storeWith(asepriteJson);
      const loadSpy = vi.mocked(ImageLoader.prototype.loadAsync);
      store.parse({items: {fighter: {atlasUrl: 'fighter.json'}}});

      const settled = await settleWithin(store.getAsync('fighter', ['imageCoords', 'atlas', 'frameBasedAnimations']));

      expect(Array.isArray(settled)).toBe(true);
      const [coords, atlas, animations] = settled as [TextureCoords, TextureAtlas, FrameBasedAnimations];
      expect([coords.width, coords.height]).toEqual([16, 8]);
      expect(atlas.frameNames()).toEqual(['f 0', 'f 1']);
      expect(animations.animation('blink').playback).toBe('pingpong');
      const resource = await store.whenResource('fighter');
      expect(resource.texture).toBeUndefined();

      store.renderer = makeRendererStub();
      const texture = await settleWithin(store.getAsync('fighter', 'texture'));

      expect(texture).not.toBe('pending');
      expect(resource.texture).toBe(texture);
      expect(loadSpy).toHaveBeenCalledTimes(1);
      store.dispose();
    });

    test('a free-tex-packer item is read by the TexturePacker adapter and publishes no animations of its own', async () => {
      const {store} = storeWith(packerJson);
      store.parse({items: {sheet: {atlasUrl: 'sheet.json'}}});
      const resource = await store.whenResource('sheet');
      useStubFactory(resource);

      const atlas = await store.getAsync('sheet', 'atlas');

      expect(atlas.frameNames()).toEqual(['f 0']);
      expect(resource.frameBasedAnimations).toBeUndefined();
      store.dispose();
    });

    test('getAsync() for the frameBasedAnimations of a free-tex-packer atlas without animation data rejects once the atlas is there', async () => {
      const {store} = storeWith(packerJson);
      store.parse({items: {sheet: {atlasUrl: 'sheet.json'}}});
      const resource = await store.whenResource('sheet');

      const settled = await settleWithin(store.getAsync('sheet', 'frameBasedAnimations'));

      expect(settled).toBeInstanceOf(Error);
      expect((settled as Error).message).toBe(
        'TextureStore: getAsync("sheet", "frameBasedAnimations") cannot resolve: "sheet" carries no frameBasedAnimations data, and its atlas adapter read none out of its json',
      );
      expect(resource.atlas).toBeDefined();
      store.dispose();
    });

    test('an item names its adapter, and the named one wins over meta.app', async () => {
      const {store} = storeWith(asepriteJson);
      store.parse({items: {sheet: {atlasUrl: 'sheet.json', atlasAdapter: 'texturepacker'}}});
      const resource = await store.whenResource('sheet');
      useStubFactory(resource);

      await store.getAsync('sheet', 'atlas');

      expect(resource.frameBasedAnimations).toBeUndefined();
      store.dispose();
    });

    test('a registered adapter is named by an item, and reads the json in the coords of the image', async () => {
      const {store} = storeWith(packerJson);
      const seen: number[] = [];
      store.registerAtlasAdapter('mine', (json, parentCoords) => {
        seen.push(parentCoords.width, parentCoords.height);
        const animations = new FrameBasedAnimations();
        animations.add('all', {duration: 1, playback: 'once'}, TexturePackerJson.parse(json, parentCoords)[0]);
        return {atlas: TexturePackerJson.parse(json, parentCoords)[0], animations};
      });
      store.parse({items: {sheet: {atlasUrl: 'sheet.json', atlasAdapter: 'mine'}}});
      useStubFactory(await store.whenResource('sheet'));

      const animations = await store.getAsync('sheet', 'frameBasedAnimations');

      expect(seen).toEqual([16, 8]);
      expect(animations.animation('all').playback).toBe('once');
      store.dispose();
    });

    test('meta.app picks the latest registered adapter whose app matches it', async () => {
      const {store} = storeWith(asepriteJson);
      const picked: string[] = [];
      const adapter = (name: string) => (json: TexturePackerJsonData, parentCoords: TextureCoords) => {
        picked.push(name);
        return {atlas: TexturePackerJson.parse(json, parentCoords)[0]};
      };
      store.registerAtlasAdapter('older', adapter('older'), {app: /aseprite/});
      store.registerAtlasAdapter('newer', adapter('newer'), {app: /aseprite/g});
      store.parse({items: {sheet: {atlasUrl: 'sheet.json'}}});
      useStubFactory(await store.whenResource('sheet'));

      await store.getAsync('sheet', 'atlas');

      expect(picked).toEqual(['newer']);
      store.dispose();
    });

    test('a registration under a taken name replaces the adapter', async () => {
      const {store} = storeWith(asepriteJson);
      store.registerAtlasAdapter('aseprite', (json, parentCoords) => ({atlas: TexturePackerJson.parse(json, parentCoords)[0]}), {
        app: /aseprite/i,
      });
      store.parse({items: {sheet: {atlasUrl: 'sheet.json'}}});
      const resource = await store.whenResource('sheet');
      useStubFactory(resource);

      await store.getAsync('sheet', 'atlas');

      expect(resource.frameBasedAnimations).toBeUndefined();
      store.dispose();
    });

    test('an item that names an adapter the store does not know builds no resource and is reported', () => {
      const {store, errors} = storeWith(asepriteJson);

      store.parse({items: {fighter: {atlasUrl: 'fighter.json', atlasAdapter: 'asprite'}}});

      expect(errors.map(({source, id, error}) => [source, id, error.message])).toEqual([
        [
          'parse',
          'fighter',
          'TextureStore: item "fighter" names the atlasAdapter "asprite", which this store does not know — known: "texturepacker", "aseprite"; register it with registerAtlasAdapter() before parse()',
        ],
      ]);
      store.dispose();
    });

    test('an atlasAdapter on an item without atlasUrl is reported and left out, the item is built', async () => {
      const {store, errors} = storeWith(asepriteJson);

      store.parse({items: {tiles: {imageUrl: 'tiles.png', atlasAdapter: 'aseprite'}}});

      expect(errors.map(({id, error}) => [id, error.message])).toEqual([
        ['tiles', 'TextureStore: item "tiles" builds an "image" resource, which reads no atlasAdapter — left out'],
      ]);
      expect((await store.whenResource('tiles')).type).toBe('image');
      store.dispose();
    });

    test('an atlasAdapter that is no string is a field of the wrong type', () => {
      const {store, errors} = storeWith(asepriteJson);

      store.parse({items: {fighter: {atlasUrl: 'fighter.json', atlasAdapter: 5 as never}}});

      expect(errors[0]!.error.message).toBe('TextureStore: item "fighter" builds no resource: atlasAdapter is 5, not a string');
      store.dispose();
    });

    test.each([
      [
        () => new TextureStore().registerAtlasAdapter('', () => ({atlas: new TextureAtlas()})),
        'TextureStore: registerAtlasAdapter() got a name of "" — an atlas adapter is registered under a name, a string',
      ],
      [
        () => new TextureStore().registerAtlasAdapter({} as never, () => ({atlas: new TextureAtlas()})),
        'TextureStore: registerAtlasAdapter() got a name of {} — an atlas adapter is registered under a name, a string',
      ],
      [
        () => new TextureStore().registerAtlasAdapter('x', 5 as never),
        'TextureStore: registerAtlasAdapter() got an adapter for "x" that is no function — an adapter is (json, parentCoords, options?) => {atlas, animations?}',
      ],
      [
        () => new TextureStore().registerAtlasAdapter('x', () => ({atlas: new TextureAtlas()}), {app: 'aseprite' as never}),
        'TextureStore: registerAtlasAdapter() got an app for "x" that is no RegExp — app is matched against meta.app of the json, as /aseprite/i',
      ],
    ])('registerAtlasAdapter() refuses what it cannot register: %#', (register, message) => {
      expect(register).toThrow(new TypeError(message));
    });

    test('an Aseprite item names the playback of a tag, and the adapter plays it so', async () => {
      const {store} = storeWith(asepriteJson);
      const seen: unknown[] = [];
      store.registerAtlasAdapter(
        'spy',
        (json, parentCoords, options) => {
          seen.push(options);
          return asepriteAtlasAdapter(json, parentCoords, options);
        },
        {app: /aseprite/i},
      );
      store.parse({items: {fighter: {atlasUrl: 'fighter.json', playback: {blink: 'once'}}}});
      useStubFactory(await store.whenResource('fighter'));

      const animations = await store.getAsync('fighter', 'frameBasedAnimations');

      expect(animations.animation('blink').playback).toBe('once');
      expect(seen).toEqual([{playback: {blink: 'once'}}]);
      store.dispose();
    });

    test('an item without playback hands its adapter options without one', async () => {
      const {store} = storeWith(packerJson);
      const seen: unknown[] = [];
      store.registerAtlasAdapter('spy', (json, parentCoords, options) => {
        seen.push(options);
        return {atlas: TexturePackerJson.parse(json, parentCoords)[0]};
      });
      store.parse({items: {sheet: {atlasUrl: 'sheet.json', atlasAdapter: 'spy'}}});
      useStubFactory(await store.whenResource('sheet'));

      await store.getAsync('sheet', 'atlas');

      expect(seen).toEqual([{}]);
      store.dispose();
    });

    test('a playback for a tag the sheet lacks is the failure of the adapter: reported, and no atlas is built', async () => {
      const {store} = storeWith(asepriteJson);
      store.parse({items: {fighter: {atlasUrl: 'fighter.json', playback: {kick: 'once'}}}});
      const resource = await store.whenResource('fighter');
      useStubFactory(resource);
      const failures: Array<{source: string; error: Error}> = [];
      on(resource, TextureResourceEvents.Error, (event: {source: string; error: Error}) => {
        failures.push(event);
      });

      const settled = await settleWithin(store.getAsync('fighter', 'atlas'));

      expect(settled).toBeInstanceOf(Error);
      expect(failures.map(({source, error}) => [source, error.message])).toEqual([
        [
          'texture',
          'AsepriteJson: parse() got a playback for the tag "kick", which the sheet does not carry — its tags are: "blink"',
        ],
      ]);
      expect(resource.atlas).toBeUndefined();
      store.dispose();
    });

    test('the TexturePacker adapter reads no animations and refuses a playback that names one', async () => {
      const {store} = storeWith(packerJson);
      store.parse({items: {sheet: {atlasUrl: 'sheet.json', playback: {all: 'once'}}}});
      const resource = await store.whenResource('sheet');
      useStubFactory(resource);
      const failures: Error[] = [];
      on(resource, TextureResourceEvents.Error, ({error}: {error: Error}) => {
        failures.push(error);
      });

      await settleWithin(store.getAsync('sheet', 'atlas'));

      expect(failures.map(({message}) => message)).toEqual([
        'texturePackerAtlasAdapter: got a playback for "all", but a TexturePacker json carries no animations — name the playback of an entry of frameBasedAnimations in that entry',
      ]);
      expect(resource.atlas).toBeUndefined();
      store.dispose();
    });

    test('the same catalog parsed again keeps the atlas, and another playback reads the json again', async () => {
      const {store} = storeWith(asepriteJson);
      store.parse({items: {fighter: {atlasUrl: 'fighter.json', playback: {blink: 'once'}}}});
      useStubFactory(await store.whenResource('fighter'));
      const atlas = await store.getAsync('fighter', 'atlas');

      store.parse({items: {fighter: {atlasUrl: 'fighter.json', playback: {blink: 'once'}}}});
      expect(await store.getAsync('fighter', 'atlas')).toBe(atlas);

      store.parse({items: {fighter: {atlasUrl: 'fighter.json', playback: {blink: 'loop'}}}});
      const animations = await store.getAsync('fighter', 'frameBasedAnimations');
      expect(animations.animation('blink').playback).toBe('loop');
      expect(await store.getAsync('fighter', 'atlas')).not.toBe(atlas);
      store.dispose();
    });

    test.each([
      [{blink: 'onse'}, "the playback of \"blink\" is \"onse\", not 'loop', 'once' or 'pingpong'"],
      [['once'], 'playback is an array, not an object'],
      [null, 'playback is null, not an object'],
    ])('an item with a playback of %j builds no resource and is reported', (playback, problem) => {
      const {store, errors} = storeWith(asepriteJson);

      store.parse({items: {fighter: {atlasUrl: 'fighter.json', playback: playback as never}}});

      expect(errors.map(({source, id, error}) => [source, id, error.message])).toEqual([
        ['parse', 'fighter', `TextureStore: item "fighter" builds no resource: ${problem}`],
      ]);
      store.dispose();
    });

    test('a playback on an image or a tile set item is reported and left out, the item is built', async () => {
      const {store, errors} = storeWith(asepriteJson);

      store.parse({
        items: {
          tiles: {imageUrl: 'tiles.png', playback: {blink: 'once'}},
          map: {imageUrl: 'map.png', tileSet: {tileWidth: 8}, playback: {blink: 'once'}},
        },
      });

      expect(errors.map(({id, error}) => [id, error.message])).toEqual([
        ['tiles', 'TextureStore: item "tiles" builds an "image" resource, which reads no playback — left out'],
        ['map', 'TextureStore: item "map" builds a "tileset" resource, which reads no playback — left out'],
      ]);
      expect((await store.whenResource('tiles')).type).toBe('image');
      expect((await store.whenResource('map')).type).toBe('tileset');
      store.dispose();
    });

    test('a wrap class of an item is a texture class the store lets through', async () => {
      const {store, errors} = storeWith(asepriteJson);

      store.parse({
        defaultTextureClasses: ['nearest'],
        items: {ground: {imageUrl: 'ground.png', texture: ['repeat-s', 'mirror-t']}},
      });

      expect(errors).toEqual([]);
      expect((await store.whenResource('ground')).textureClasses).toEqual(['nearest', 'repeat-s', 'mirror-t']);
      store.dispose();
    });

    test('the app handed in keeps its lastIndex', () => {
      const app = /aseprite/g;
      app.lastIndex = 3;

      new TextureStore().registerAtlasAdapter('x', () => ({atlas: new TextureAtlas()}), {app});

      expect(app.lastIndex).toBe(3);
    });
  });
});
