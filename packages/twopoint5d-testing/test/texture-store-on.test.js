import {assert, expect} from 'chai';
import {
  FrameBasedAnimations,
  TextureAtlas,
  TextureCoords,
  TextureResourceSubtypes,
  TextureStore,
  TileSet,
} from '@spearwolf/twopoint5d';
import {Texture} from 'three/webgpu';

/** @import {AnyTextureResource} from '@spearwolf/twopoint5d' */
/** @import {WebGPURenderer} from 'three/webgpu' */

// Real assets shipped with the lookbook app — reachable because
// web-test-runner is configured with rootDir at the monorepo root.
const ASSET_BASE = '/apps/lookbook/public/assets';
const IMG_URL = `${ASSET_BASE}/skinball-256.png`;
const TILES_URL = `${ASSET_BASE}/nobinger-anim-sheet.png`;
const BALL_ATLAS_URL = `${ASSET_BASE}/ball-patterns.json`;
const BALL_ATLAS_IMG = `${ASSET_BASE}/ball-patterns.png`;
const FIRE_ATLAS_URL = `${ASSET_BASE}/fire-particles.json`;

// Black-box stub renderer — TextureFactory only consults `getMaxAnisotropy()`.
// No GPU upload is required because `on()` resolves before any rendering.
const stubRenderer = /** @type {WebGPURenderer} */ (/** @type {unknown} */ ({getMaxAnisotropy: () => 16}));

/**
 * Serve a TextureStoreData object via a transient Blob URL.
 *
 * @param {object} data
 */
function makeCatalogUrl(data) {
  const blob = new Blob([JSON.stringify(data)], {type: 'application/json'});
  return URL.createObjectURL(blob);
}

/**
 * Resolve with the first truthy value `cb` returns; reject when `cb` throws or when the deadline elapses first.
 *
 * @template T
 * @param {() => T} cb
 * @param {{timeout?: number, interval?: number}} [options]
 * @returns {Promise<NonNullable<T>>}
 */
function waitUntil(cb, {timeout = 4000, interval = 10} = {}) {
  return new Promise((resolve, reject) => {
    const start = performance.now();
    const tick = () => {
      let val;
      try {
        val = cb();
      } catch (err) {
        reject(err);
        return;
      }
      if (val) return resolve(val);
      if (performance.now() - start >= timeout) {
        return reject(new Error(`waitUntil: timed out after ${timeout}ms`));
      }
      setTimeout(tick, interval);
    };
    tick();
  });
}

const CATALOG = {
  defaultTextureClasses: ['nearest', 'no-flipy'],
  items: {
    plain: {
      imageUrl: IMG_URL,
    },
    sheet: {
      imageUrl: TILES_URL,
      tileSet: {tileWidth: 64, tileHeight: 64, margin: 1},
      frameBasedAnimations: {
        anim0: {frameRate: 12, tileIds: [1, 2, 3, 4, 5, 4, 3, 2]},
      },
    },
    balls: {
      atlasUrl: BALL_ATLAS_URL,
      overrideImageUrl: BALL_ATLAS_IMG,
    },
    fire: {
      atlasUrl: FIRE_ATLAS_URL,
      frameBasedAnimations: {
        flames: {duration: 0.5, frameNameQuery: '^fire\\d+$'},
      },
    },
  },
};

describe('TextureStore.on() — black-box workflow', function () {
  /** @type {TextureStore} */
  let store;
  /** @type {string} */
  let catalogUrl;

  beforeEach(() => {
    store = new TextureStore(stubRenderer);
    catalogUrl = makeCatalogUrl(CATALOG);
  });

  afterEach(() => {
    try {
      store?.dispose();
    } catch {
      // ignore
    }
    if (catalogUrl) URL.revokeObjectURL(catalogUrl);
  });

  describe('plain image resource', () => {
    it('on(id, "imageCoords") delivers TextureCoords after load', async () => {
      /** @type {TextureCoords | undefined} */
      let received;
      const unsubscribe = store.on('plain', 'imageCoords', (coords) => {
        received = coords;
      });
      expect(unsubscribe).to.be.a('function');

      await store.loadAsync(catalogUrl);

      const coords = await waitUntil(() => received);
      expect(coords).to.be.instanceOf(TextureCoords);
      expect(coords.width).to.be.greaterThan(0);
      expect(coords.height).to.be.greaterThan(0);
      expect(coords.x).to.equal(0);
      expect(coords.y).to.equal(0);

      unsubscribe();
    });

    it('on(id, "texture") delivers a Texture after load', async () => {
      /** @type {Texture | undefined} */
      let received;
      const unsubscribe = store.on('plain', 'texture', (texture) => {
        received = texture;
      });
      await store.loadAsync(catalogUrl);

      const texture = await waitUntil(() => received);
      expect(texture).to.be.instanceOf(Texture);
      expect(texture.name).to.equal('plain');
      expect(texture.image).to.exist;
      unsubscribe();
    });

    it('on(id, ["texture", "imageCoords"]) delivers a tuple in the requested order, once', async () => {
      let calls = 0;
      /** @type {[Texture, TextureCoords] | undefined} */
      let tuple;
      const unsubscribe = store.on('plain', ['texture', 'imageCoords'], (values) => {
        calls++;
        tuple = values;
      });

      await store.loadAsync(catalogUrl);

      await waitUntil(() => tuple);
      expect(tuple).to.be.an('array').with.length(2);
      assert.exists(tuple, 'the tuple of the callback');
      const [texture, coords] = tuple;
      expect(texture).to.be.instanceOf(Texture);
      expect(coords).to.be.instanceOf(TextureCoords);
      expect(calls).to.equal(1, 'tuple callback should fire only after all values arrive');

      unsubscribe();
    });

    it('late subscriber (after load+ready) is still notified thanks to retained events', async () => {
      await store.loadAsync(catalogUrl);

      // wait until the underlying resource has finished loading via a primary subscription
      /** @type {Texture | undefined} */
      let primaryTexture;
      const unsubPrimary = store.on('plain', 'texture', (t) => {
        primaryTexture = t;
      });
      await waitUntil(() => primaryTexture);

      /** @type {Texture | undefined} */
      let lateTexture;
      const unsubLate = store.on('plain', 'texture', (t) => {
        lateTexture = t;
      });
      await waitUntil(() => lateTexture);
      expect(lateTexture).to.equal(primaryTexture);

      unsubPrimary();
      unsubLate();
    });

    it('unsubscribe() stops further callbacks and is idempotent', async () => {
      let calls = 0;
      /** @type {Texture | undefined} */
      let firstTexture;
      const unsubscribe = store.on('plain', 'texture', (texture) => {
        calls++;
        firstTexture ??= texture;
      });
      await store.loadAsync(catalogUrl);

      await waitUntil(() => calls > 0);
      const callsAfterFirst = calls;

      unsubscribe();
      unsubscribe(); // idempotent — no throw

      // the subscriber that stays on proves the re-parse delivered a new texture; the event
      // reaches every listener in one synchronous emit, so the unsubscribed callback has had its
      // chance by then
      /** @type {Texture[]} */
      const controlTextures = [];
      const unsubscribeControl = store.on('plain', 'texture', (texture) => controlTextures.push(texture));

      // a texture class the catalog does not carry makes the resource build a new texture
      store.parse({
        defaultTextureClasses: [],
        items: {plain: {imageUrl: IMG_URL, texture: ['linear']}},
      });

      // the event is retained on the resource, so the control subscriber is handed the old
      // texture on subscribing; only a different one is the re-parse arriving
      await waitUntil(() => controlTextures.some((texture) => texture !== firstTexture));
      unsubscribeControl();

      expect(calls).to.equal(callsAfterFirst, 'no callbacks after unsubscribe()');
    });

    it('multiple independent subscribers each receive the same value', async () => {
      /** @type {[string, Texture][]} */
      const received = [];
      const u1 = store.on('plain', 'texture', (t) => received.push(['a', t]));
      const u2 = store.on('plain', 'texture', (t) => received.push(['b', t]));

      await store.loadAsync(catalogUrl);
      await waitUntil(() => received.length >= 2);

      const byTag = new Map(received);
      expect(byTag.has('a')).to.equal(true);
      expect(byTag.has('b')).to.equal(true);
      expect(byTag.get('a')).to.equal(byTag.get('b'));

      u1();
      u2();
    });
  });

  describe('tileset resource', () => {
    it('on(id, "tileSet") delivers a TileSet derived from imageCoords + options', async () => {
      /** @type {TileSet | undefined} */
      let tileSet;
      const unsub = store.on('sheet', 'tileSet', (ts) => {
        tileSet = ts;
      });

      await store.loadAsync(catalogUrl);

      const ts = await waitUntil(() => tileSet);
      expect(ts).to.be.instanceOf(TileSet);
      expect(ts.tileWidth).to.equal(64);
      expect(ts.tileHeight).to.equal(64);
      expect(ts.tileCount).to.be.greaterThan(0);

      unsub();
    });

    it('on(id, "atlas") on a tileset resource yields the tileset\'s atlas', async () => {
      /** @type {TextureAtlas | undefined} */
      let atlas;
      const unsub = store.on('sheet', 'atlas', (a) => {
        atlas = a;
      });

      await store.loadAsync(catalogUrl);

      const a = await waitUntil(() => atlas);
      expect(a).to.be.instanceOf(TextureAtlas);
      expect(a.size).to.be.greaterThan(0);
      unsub();
    });

    it('on(id, "frameBasedAnimations") delivers a FrameBasedAnimations with the catalog animations', async () => {
      /** @type {FrameBasedAnimations | undefined} */
      let fba;
      const unsub = store.on('sheet', 'frameBasedAnimations', (anims) => {
        fba = anims;
      });

      await store.loadAsync(catalogUrl);

      const anims = await waitUntil(() => fba);
      expect(anims).to.be.instanceOf(FrameBasedAnimations);
      const id = anims.animId('anim0');
      expect(id).to.be.a('number').and.greaterThanOrEqual(0);
      unsub();
    });

    it('tuple ["texture", "tileSet", "frameBasedAnimations"] fires once with all three values', async () => {
      let calls = 0;
      /** @type {[Texture, TileSet, FrameBasedAnimations] | undefined} */
      let payload;
      const unsub = store.on('sheet', ['texture', 'tileSet', 'frameBasedAnimations'], (values) => {
        calls++;
        payload = values;
      });

      await store.loadAsync(catalogUrl);

      await waitUntil(() => payload);
      assert.exists(payload, 'the tuple of the callback');
      const [texture, tileSet, fba] = payload;
      expect(texture).to.be.instanceOf(Texture);
      expect(tileSet).to.be.instanceOf(TileSet);
      expect(fba).to.be.instanceOf(FrameBasedAnimations);
      expect(calls).to.equal(1, 'tuple callback fires once when all subtypes have arrived');

      unsub();
    });
  });

  describe('atlas resource (atlasUrl)', () => {
    it('on(id, "atlas") delivers a TextureAtlas with the expected frame names', async () => {
      /** @type {TextureAtlas | undefined} */
      let atlas;
      const unsub = store.on('balls', 'atlas', (a) => {
        atlas = a;
      });

      await store.loadAsync(catalogUrl);

      const a = await waitUntil(() => atlas);
      expect(a).to.be.instanceOf(TextureAtlas);
      const names = a.frameNames();
      expect(names).to.include.members(['ball-pattern-blau', 'ball-pattern-dunkelrot', 'ball-pattern-pink', 'ball-pattern-rot']);

      unsub();
    });

    it('on(id, "texture") on an atlas resource delivers a Texture once the override image is loaded', async () => {
      /** @type {Texture | undefined} */
      let texture;
      const unsub = store.on('balls', 'texture', (t) => {
        texture = t;
      });

      await store.loadAsync(catalogUrl);

      const tex = await waitUntil(() => texture);
      expect(tex).to.be.instanceOf(Texture);
      expect(tex.name).to.equal('balls');
      unsub();
    });

    it('on(id, "frameBasedAnimations") (frameNameQuery) delivers atlas-based animations', async () => {
      /** @type {FrameBasedAnimations | undefined} */
      let fba;
      const unsub = store.on('fire', 'frameBasedAnimations', (anims) => {
        fba = anims;
      });

      await store.loadAsync(catalogUrl);

      const anims = await waitUntil(() => fba);
      expect(anims).to.be.instanceOf(FrameBasedAnimations);
      const id = anims.animId('flames');
      expect(id).to.be.a('number').and.greaterThanOrEqual(0);
      // the catalog comes from a blob: url, so the atlasUrl stays as written; the image the
      // atlas json names is resolved against that url and the document
      expect((await store.whenResource('fire')).imageUrl).to.equal(
        new URL(`${ASSET_BASE}/fire-particles.png`, document.baseURI).href,
      );

      unsub();
    });

    it('tuple ["texture", "atlas"] fires once with both values', async () => {
      let calls = 0;
      /** @type {[Texture, TextureAtlas] | undefined} */
      let payload;
      const unsub = store.on('balls', ['texture', 'atlas'], (values) => {
        calls++;
        payload = values;
      });

      await store.loadAsync(catalogUrl);

      await waitUntil(() => payload);
      assert.exists(payload, 'the tuple of the callback');
      const [texture, atlas] = payload;
      expect(texture).to.be.instanceOf(Texture);
      expect(atlas).to.be.instanceOf(TextureAtlas);
      expect(calls).to.equal(1);

      unsub();
    });
  });

  describe('subscription bookkeeping', () => {
    it('on() bumps refCount; unsubscribe() decrements it; clearUnused() removes idle resources', async () => {
      // subscribe to 'plain' only — leave the other items idle
      const unsub = store.on('plain', 'texture', () => {});
      await store.loadAsync(catalogUrl);

      // wait until all four resources are present
      /** @typedef {'plain' | 'sheet' | 'balls' | 'fire'} Id */
      /** @type {Partial<Record<Id, AnyTextureResource>>} */
      const resourceById = {};
      /** @param {Id} id */
      const collect = (id) => {
        store.onResource(id, (r) => {
          resourceById[id] = r;
        });
      };
      /** @type {const} */ (['plain', 'sheet', 'balls', 'fire']).forEach(collect);

      await waitUntil(() => Object.keys(resourceById).length === 4);

      assert.exists(resourceById.plain, 'the resource plain');
      assert.exists(resourceById.sheet, 'the resource sheet');
      assert.exists(resourceById.balls, 'the resource balls');
      assert.exists(resourceById.fire, 'the resource fire');
      expect(resourceById.plain.refCount).to.equal(1, 'plain bumped by on() subscription');
      expect(resourceById.sheet.refCount).to.equal(0);
      expect(resourceById.balls.refCount).to.equal(0);
      expect(resourceById.fire.refCount).to.equal(0);

      const removed = store.clearUnused();
      expect(removed).to.equal(3, 'sheet/balls/fire are unused and should be cleared');

      unsub();
      // After unsubscribe, the previously-pinned resource is also idle and can be cleared.
      const removedAfterUnsub = store.clearUnused();
      expect(removedAfterUnsub).to.equal(1);
    });

    it('accepts the TextureResourceSubtypes constants interchangeably with string literals', async () => {
      /** @type {Texture | undefined} */
      let viaLiteral;
      /** @type {Texture | undefined} */
      let viaConst;
      const u1 = store.on('plain', 'texture', (t) => {
        viaLiteral = t;
      });
      const u2 = store.on('plain', TextureResourceSubtypes.Texture, (t) => {
        viaConst = t;
      });

      await store.loadAsync(catalogUrl);
      await waitUntil(() => viaLiteral && viaConst);
      expect(viaConst).to.equal(viaLiteral);

      u1();
      u2();
    });
  });

  describe('order independence: subscribe before vs. after parse()', () => {
    it('subscriber attached before parse() receives the value', async () => {
      /** @type {Texture | undefined} */
      let received;
      const unsub = store.on('plain', 'texture', (t) => {
        received = t;
      });
      // synchronous parse — no fetch involved
      store.parse({
        defaultTextureClasses: [],
        items: {plain: {imageUrl: IMG_URL}},
      });
      const tex = await waitUntil(() => received);
      expect(tex).to.be.instanceOf(Texture);
      unsub();
    });

    it('subscriber attached after parse() also receives the value', async () => {
      store.parse({
        defaultTextureClasses: [],
        items: {plain: {imageUrl: IMG_URL}},
      });
      /** @type {Texture | undefined} */
      let received;
      const unsub = store.on('plain', 'texture', (t) => {
        received = t;
      });
      const tex = await waitUntil(() => received);
      expect(tex).to.be.instanceOf(Texture);
      unsub();
    });
  });
});
