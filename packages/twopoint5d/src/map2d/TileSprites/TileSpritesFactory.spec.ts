import type {InterleavedBuffer, InterleavedBufferAttribute} from 'three/webgpu';
import {Vector3} from 'three/webgpu';
import {describe, expect, test, vi} from 'vitest';

import {TextureCoords} from '../../texture/TextureCoords.js';
import {TileSet} from '../../texture/TileSet.js';
import type {VOAttrGetter} from '../../vertex-objects/types.js';
import {AABB2} from '../AABB2.js';
import {Map2DTileCoords} from '../Map2DTileCoords.js';
import {Map2D} from '../Map2D.js';
import {Map2DTileRenderer} from '../Map2DTileRenderer.js';
import {Map2DTileStreamer} from '../Map2DTileStreamer.js';
import {RectangularVisibilityArea} from '../RectangularVisibilityArea.js';
import {RepeatingTilesProvider} from '../RepeatingTilesProvider.js';
import {noTileCapacity} from '../constants.js';
import type {IMap2DTileDataProvider} from '../types.js';
import type {TileSprite} from './descriptors.js';
import {TileSprites} from './TileSprites.js';
import {TileSpritesFactory} from './TileSpritesFactory.js';
import {TileSpritesGeometry} from './TileSpritesGeometry.js';

const makeTileSet = () => new TileSet(new TextureCoords(0, 0, 256, 256), {tileWidth: 128, tileHeight: 128});

// a provider that answers any id, a broken one too: RepeatingTilesProvider refuses a pattern with an
// id that is no whole number, and the factory has to cope with a provider of one's own that does not
const rowProvider = (ids: readonly number[]): IMap2DTileDataProvider => ({
  getTileIdAt: (col, row) => (row === 0 ? (ids[col] ?? 0) : 0),
  getTileIdsWithin: (left, top, width, height, target = new Uint32Array(width * height)) => {
    for (let j = 0; j < height; j++) {
      for (let i = 0; i < width; i++) target[j * width + i] = top + j === 0 ? (ids[left + i] ?? 0) : 0;
    }
    return target;
  },
});

const bufferOf = (geometry: TileSpritesGeometry, attrName: string): InterleavedBuffer =>
  (geometry.getAttribute(attrName) as InterleavedBufferAttribute).data;

/** The state a delivered upload leaves a buffer in: without a renderer, ranges would stay and widen. */
const uploaded = (buffer: InterleavedBuffer) => buffer.clearUpdateRanges();

/** Whether the upload of `buffer` covers all elements of `slot` — no range at all means the whole array. */
const uploadsSlot = (buffer: InterleavedBuffer, slot: number) =>
  buffer.updateRanges.length === 0 ||
  buffer.updateRanges.some(({start, count}) => start <= slot * buffer.stride && start + count >= (slot + 1) * buffer.stride);

/** The four texture coordinates of the atlas frame of a tile id, as Float32 like the buffer holds them. */
const texCoordsOfTile = (tileSet: TileSet, tileId: number): number[] => {
  const c = tileSet.atlas.get(tileSet.frameId(tileId))!.coords;
  return Array.from(new Float32Array([c.s, c.t, c.u, c.v]));
};

const attrAt = (geometry: TileSpritesGeometry, attrName: string, slot: number, size: number): number[] => {
  const attr = geometry.getAttribute(attrName) as InterleavedBufferAttribute;
  return [attr.getX(slot), attr.getY(slot), attr.getZ(slot), attr.getW(slot)].slice(0, size);
};

/**
 * Calls `fn` once and answers what it threw, `undefined` when it returned. A test that counts the
 * slots of the pool after a throw calls through this, since every `toThrow()` would call again.
 */
const catchError = (fn: () => void): unknown => {
  try {
    fn();
  } catch (error) {
    return error;
  }
  return undefined;
};

describe('TileSpritesFactory', () => {
  describe('createTile()', () => {
    test('a factory without a tile set throws an Error naming the method, the field and the tile, and leaves the instanced pool as it found it', () => {
      const tileSprites = new TileSprites(new TileSpritesGeometry(4));
      const factory = new TileSpritesFactory(tileSprites, undefined, new RepeatingTilesProvider(1));
      const pool = tileSprites.geometry!.instancedPool;

      const error = catchError(() => factory.createTile(new Map2DTileCoords(0, 0)));

      expect(error).toBeInstanceOf(Error);
      expect(error).toHaveProperty(
        'message',
        'TileSpritesFactory#createTile() has no tileSet to look up tile id 1 of tile 0,0 in: set TileSpritesFactory#tileSet before the factory builds tiles',
      );
      expect(pool.usedCount, 'usedCount after a throw').toBe(0);
    });

    test('a factory without a tile data provider throws an Error naming the method, the field and the tile, and leaves the instanced pool as it found it', () => {
      const tileSprites = new TileSprites(new TileSpritesGeometry(4));
      const factory = new TileSpritesFactory(tileSprites, makeTileSet());
      const pool = tileSprites.geometry!.instancedPool;

      const error = catchError(() => factory.createTile(new Map2DTileCoords(2, 3)));

      expect(error).toBeInstanceOf(Error);
      expect(error).toHaveProperty(
        'message',
        'TileSpritesFactory#createTile() has no tileDataProvider to read tile 2,3 from: set TileSpritesFactory#tileDataProvider before the factory builds tiles',
      );
      expect(pool.usedCount, 'usedCount after a throw').toBe(0);
    });

    test('a factory without a tile set answers undefined for a coordinate whose tile id is 0 and takes no slot', () => {
      const tileSprites = new TileSprites(new TileSpritesGeometry(4));
      const factory = new TileSpritesFactory(tileSprites, undefined, new RepeatingTilesProvider(0));
      const pool = tileSprites.geometry!.instancedPool;

      expect(factory.createTile(new Map2DTileCoords(0, 0))).toBeUndefined();
      expect(pool.usedCount, 'usedCount after a coordinate without a tile').toBe(0);
    });

    test.each([
      [1.5, '1.5'],
      [NaN, 'NaN'],
    ])(
      'a tile id of %s from the tile data provider throws the RangeError of TileSet#frameId() and leaves the instanced pool as it found it',
      (tileId, shown) => {
        const tileSprites = new TileSprites(new TileSpritesGeometry(4));
        const factory = new TileSpritesFactory(tileSprites, makeTileSet(), rowProvider([tileId]));
        const pool = tileSprites.geometry!.instancedPool;

        const error = catchError(() => factory.createTile(new Map2DTileCoords(0, 0)));

        expect(error).toBeInstanceOf(RangeError);
        expect(error).toHaveProperty('message', `TileSet: tileId must be a whole number, got ${shown}`);
        expect(pool.usedCount, 'usedCount after a throw').toBe(0);
      },
    );

    test('a tile the factory can build takes a slot out of the instanced pool', () => {
      const tileSprites = new TileSprites(new TileSpritesGeometry(4));
      const tileSet = new TileSet(new TextureCoords(0, 0, 256, 256), {tileWidth: 128, tileHeight: 128});
      const factory = new TileSpritesFactory(tileSprites, tileSet, new RepeatingTilesProvider(1));
      const pool = tileSprites.geometry!.instancedPool;

      expect(factory.createTile(new Map2DTileCoords(0, 0))).toBeDefined();
      expect(pool.usedCount, 'usedCount after a tile was built').toBe(1);
    });

    test('a full instanced pool answers noTileCapacity', () => {
      const tileSprites = new TileSprites(new TileSpritesGeometry(1));
      const tileSet = new TileSet(new TextureCoords(0, 0, 256, 256), {tileWidth: 128, tileHeight: 128});
      const factory = new TileSpritesFactory(tileSprites, tileSet, new RepeatingTilesProvider(1));
      const pool = tileSprites.geometry!.instancedPool;

      const first = factory.createTile(new Map2DTileCoords(0, 0));
      expect(first, 'the tile that takes the one slot').toBeDefined();
      expect(first, 'the tile that takes the one slot').not.toBe(noTileCapacity);
      expect(factory.createTile(new Map2DTileCoords(1, 0)), 'the tile beyond the capacity').toBe(noTileCapacity);
      expect(pool.usedCount, 'usedCount after the pool refused').toBe(1);
    });

    test('a full instanced pool answers noTileCapacity without looking the tile up in the tile set', () => {
      const tileSprites = new TileSprites(new TileSpritesGeometry(1));
      const tileSet = makeTileSet();
      const tileDataProvider = new RepeatingTilesProvider(1);
      const factory = new TileSpritesFactory(tileSprites, tileSet, tileDataProvider);
      factory.createTile(new Map2DTileCoords(0, 0));

      const getTileIdAt = vi.spyOn(tileDataProvider, 'getTileIdAt');
      const frameId = vi.spyOn(tileSet, 'frameId');
      const atlasGet = vi.spyOn(tileSet.atlas, 'get');

      expect(factory.createTile(new Map2DTileCoords(1, 0)), 'the tile beyond the capacity').toBe(noTileCapacity);
      expect(getTileIdAt, 'getTileIdAt()').toHaveBeenCalledTimes(1);
      expect(frameId, 'TileSet#frameId()').not.toHaveBeenCalled();
      expect(atlasGet, 'TileSet#atlas.get()').not.toHaveBeenCalled();
    });

    test('a full instanced pool answers noTileCapacity for a tile id that is no whole number, and throws the RangeError once a slot is free', () => {
      const tileSprites = new TileSprites(new TileSpritesGeometry(1));
      // column 0 holds tile id 1, column 1 tile id 1.5
      const factory = new TileSpritesFactory(tileSprites, makeTileSet(), rowProvider([1, 1.5]));
      const pool = tileSprites.geometry!.instancedPool;
      const first = factory.createTile(new Map2DTileCoords(0, 0)) as TileSprite;

      expect(factory.createTile(new Map2DTileCoords(1, 0)), 'with the pool full').toBe(noTileCapacity);

      factory.destroyTile(first);
      const error = catchError(() => factory.createTile(new Map2DTileCoords(1, 0)));

      expect(error, 'with a slot free').toBeInstanceOf(RangeError);
      expect(error).toHaveProperty('message', 'TileSet: tileId must be a whole number, got 1.5');
      expect(pool.usedCount, 'usedCount after the throw').toBe(0);
    });

    test('a coordinate without a tile answers undefined even when the pool is full', () => {
      const tileSprites = new TileSprites(new TileSpritesGeometry(1));
      const tileSet = new TileSet(new TextureCoords(0, 0, 256, 256), {tileWidth: 128, tileHeight: 128});
      // column 0 holds tile id 1, column 1 tile id 0
      const factory = new TileSpritesFactory(tileSprites, tileSet, new RepeatingTilesProvider([[1, 0]]));

      factory.createTile(new Map2DTileCoords(0, 0));

      expect(factory.createTile(new Map2DTileCoords(1, 0))).toBeUndefined();
    });

    test('a coordinate without a tile takes no slot', () => {
      const tileSprites = new TileSprites(new TileSpritesGeometry(4));
      const factory = new TileSpritesFactory(tileSprites, makeTileSet(), new RepeatingTilesProvider([[1, 0]]));
      const pool = tileSprites.geometry!.instancedPool;

      expect(factory.createTile(new Map2DTileCoords(1, 0))).toBeUndefined();
      expect(pool.usedCount).toBe(0);
    });

    test('a TileSprites without a geometry answers noTileCapacity', () => {
      const tileSet = new TileSet(new TextureCoords(0, 0, 256, 256), {tileWidth: 128, tileHeight: 128});
      const factory = new TileSpritesFactory(new TileSprites(), tileSet, new RepeatingTilesProvider(1));

      expect(factory.createTile(new Map2DTileCoords(0, 0))).toBe(noTileCapacity);
    });

    test('a tile carries the size, position and tex coords of its coordinate', () => {
      const tileSprites = new TileSprites(new TileSpritesGeometry(4));
      const tileSet = new TileSet(new TextureCoords(0, 0, 256, 256), {tileWidth: 128, tileHeight: 128});
      const factory = new TileSpritesFactory(tileSprites, tileSet, new RepeatingTilesProvider(1));

      const tile = factory.createTile(new Map2DTileCoords(0, 0, new AABB2(64, 32, 128, 96))) as TileSprite;

      expect(tile.width).toBe(128);
      expect(tile.height).toBe(96);
      expect(tile.x).toBe(64);
      expect(tile.y).toBe(0);
      expect(tile.z).toBe(32);

      const c = tileSet.atlas.get(tileSet.frameId(1))!.coords;
      expect(Array.from((tile as TileSprite & {getTexCoords: VOAttrGetter}).getTexCoords())).toEqual(
        Array.from(new Float32Array([c.s, c.t, c.u, c.v])),
      );

      factory.updateTile(tile, new Map2DTileCoords(0, 0, new AABB2(8, 16, 128, 96)));

      expect(tile.x).toBe(8);
      expect(tile.z).toBe(16);
    });
  });

  describe('createTile() writes the diagonal flip of the frame', () => {
    // tile 1 upright, tile 2 turned the way a rotated TexturePacker frame is
    const makeTurnedTileSet = () => {
      const tileSet = makeTileSet();
      tileSet.atlas.get(tileSet.frameId(2))!.coords.flip = TextureCoords.FLIP_DIAGONAL | TextureCoords.FLIP_VERTICAL;
      return tileSet;
    };

    test('a tile carries texFlipDiagonal 1 for a frame with FLIP_DIAGONAL and 0 for an upright one', () => {
      const geometry = new TileSpritesGeometry(4);
      const factory = new TileSpritesFactory(
        new TileSprites(geometry),
        makeTurnedTileSet(),
        new RepeatingTilesProvider([[1, 2]]),
      );

      const upright = factory.createTile(new Map2DTileCoords(0, 0)) as TileSprite;
      const turned = factory.createTile(new Map2DTileCoords(1, 0)) as TileSprite;
      factory.update();

      expect(upright.texFlipDiagonal, 'texFlipDiagonal of the upright tile').toBe(0);
      expect(turned.texFlipDiagonal, 'texFlipDiagonal of the turned tile').toBe(1);
      expect(attrAt(geometry, 'texFlipDiagonal', 1, 1), 'texFlipDiagonal of slot 1 in the buffer').toEqual([1]);
    });

    test('a slot that held a turned tile carries 0 once an upright tile takes it', () => {
      const geometry = new TileSpritesGeometry(4);
      const factory = new TileSpritesFactory(
        new TileSprites(geometry),
        makeTurnedTileSet(),
        new RepeatingTilesProvider([[1, 2]]),
      );

      const turned = factory.createTile(new Map2DTileCoords(1, 0)) as TileSprite;
      factory.destroyTile(turned);
      const upright = factory.createTile(new Map2DTileCoords(0, 0)) as TileSprite;
      factory.update();

      expect(upright.texFlipDiagonal, 'texFlipDiagonal of the upright tile').toBe(0);
      expect(attrAt(geometry, 'texFlipDiagonal', 0, 1), 'texFlipDiagonal of slot 0 in the buffer').toEqual([0]);
    });

    test('texFlipDiagonal shares the buffer of texCoords, which the factory uploads', () => {
      const geometry = new TileSpritesGeometry(4);

      expect(bufferOf(geometry, 'texFlipDiagonal')).toBe(bufferOf(geometry, 'texCoords'));
    });
  });

  describe('destroyTile()', () => {
    test('gives the slot of a tile back to the instanced pool', () => {
      const tileSprites = new TileSprites(new TileSpritesGeometry(4));
      const factory = new TileSpritesFactory(tileSprites, makeTileSet(), new RepeatingTilesProvider(1));
      const pool = tileSprites.geometry!.instancedPool;

      const first = factory.createTile(new Map2DTileCoords(0, 0)) as TileSprite;
      const second = factory.createTile(new Map2DTileCoords(1, 0)) as TileSprite;
      expect(pool.usedCount, 'usedCount after two tiles were built').toBe(2);

      factory.destroyTile(first);
      expect(pool.usedCount, 'usedCount after the first was given back').toBe(1);
      expect(pool.containsVO(first), 'the first tile sits in the pool').toBe(false);
      expect(pool.containsVO(second), 'the second tile sits in the pool').toBe(true);

      factory.destroyTile(second);
      expect(pool.usedCount, 'usedCount after both were given back').toBe(0);
    });
  });

  describe('update()', () => {
    test('sets the instance count of the geometry to the tiles in use', () => {
      const geometry = new TileSpritesGeometry(4);
      const factory = new TileSpritesFactory(new TileSprites(geometry), makeTileSet(), new RepeatingTilesProvider(1));

      const first = factory.createTile(new Map2DTileCoords(0, 0)) as TileSprite;
      factory.createTile(new Map2DTileCoords(1, 0));
      factory.update();
      expect(geometry.instanceCount, 'instanceCount with two tiles').toBe(2);

      factory.destroyTile(first);
      factory.update();
      expect(geometry.instanceCount, 'instanceCount with one tile').toBe(1);
    });

    test('a tile it builds reaches the buffer that goes to the gpu', () => {
      const geometry = new TileSpritesGeometry(4);
      const tileSet = makeTileSet();
      const factory = new TileSpritesFactory(new TileSprites(geometry), tileSet, new RepeatingTilesProvider(1));
      const buffer = bufferOf(geometry, 'instancePosition');
      const version = buffer.version;

      factory.createTile(new Map2DTileCoords(0, 0, new AABB2(64, 32, 128, 96)));
      factory.update();

      expect(buffer.version, 'version of the buffer').toBeGreaterThan(version);
      expect(attrAt(geometry, 'instancePosition', 0, 3), 'instancePosition').toEqual([64, 0, 32]);
      expect(attrAt(geometry, 'quadSize', 0, 2), 'quadSize').toEqual([128, 96]);
      expect(attrAt(geometry, 'texCoords', 0, 4), 'texCoords').toEqual(texCoordsOfTile(tileSet, 1));
    });

    test('a tile it moves reaches the buffer that goes to the gpu', () => {
      const geometry = new TileSpritesGeometry(4);
      const factory = new TileSpritesFactory(new TileSprites(geometry), makeTileSet(), new RepeatingTilesProvider(1));
      const buffer = bufferOf(geometry, 'instancePosition');

      const tile = factory.createTile(new Map2DTileCoords(0, 0, new AABB2(64, 32, 128, 96))) as TileSprite;
      factory.update();
      uploaded(buffer);
      const version = buffer.version;

      factory.updateTile(tile, new Map2DTileCoords(0, 0, new AABB2(8, 16, 128, 96)));
      factory.update();

      expect(buffer.version, 'version of the buffer').toBeGreaterThan(version);
      expect(uploadsSlot(buffer, 0), 'the upload covers slot 0').toBe(true);
      expect(attrAt(geometry, 'instancePosition', 0, 3), 'instancePosition').toEqual([8, 0, 16]);
    });

    test('the tile that moves into a freed slot reaches the buffer that goes to the gpu with all of its attributes', () => {
      const geometry = new TileSpritesGeometry(4);
      const tileSet = makeTileSet();
      const factory = new TileSpritesFactory(new TileSprites(geometry), tileSet, new RepeatingTilesProvider([[1, 2]]));
      const buffer = bufferOf(geometry, 'instancePosition');

      const a = factory.createTile(new Map2DTileCoords(0, 0)) as TileSprite;
      factory.createTile(new Map2DTileCoords(1, 0, new AABB2(300, 400, 64, 48)));
      factory.update();
      uploaded(buffer);
      const version = buffer.version;

      // the pool copies the last slot into the one that became free
      factory.destroyTile(a);
      factory.update();

      expect(buffer.version, 'version of the buffer').toBeGreaterThan(version);
      expect(geometry.instanceCount, 'instanceCount').toBe(1);
      expect(uploadsSlot(buffer, 0), 'the upload covers slot 0').toBe(true);
      expect(attrAt(geometry, 'instancePosition', 0, 3), 'instancePosition').toEqual([300, 0, 400]);
      expect(attrAt(geometry, 'quadSize', 0, 2), 'quadSize').toEqual([64, 48]);
      expect(attrAt(geometry, 'texCoords', 0, 4), 'texCoords').toEqual(texCoordsOfTile(tileSet, 2));
    });

    test('a frame that moves one tile uploads the slot of that tile and no other', () => {
      const geometry = new TileSpritesGeometry(4);
      const factory = new TileSpritesFactory(new TileSprites(geometry), makeTileSet(), new RepeatingTilesProvider(1));
      const buffer = bufferOf(geometry, 'instancePosition');

      factory.createTile(new Map2DTileCoords(0, 0, new AABB2(0, 0, 128, 128)));
      factory.createTile(new Map2DTileCoords(1, 0, new AABB2(128, 0, 128, 128)));
      const third = factory.createTile(new Map2DTileCoords(2, 0, new AABB2(256, 0, 128, 128))) as TileSprite;
      factory.update();
      uploaded(buffer);

      factory.updateTile(third, new Map2DTileCoords(2, 0, new AABB2(512, 64, 128, 128)));
      factory.update();

      // no range at all would upload the whole array
      expect(buffer.updateRanges.length, 'the upload names a range').toBeGreaterThan(0);
      expect(uploadsSlot(buffer, 2), 'the upload covers slot 2').toBe(true);
      expect(
        buffer.updateRanges.every(({start}) => start >= 2 * buffer.stride),
        'the upload leaves the slots before it alone',
      ).toBe(true);
    });

    test('update() with nothing written sends nothing to the gpu', () => {
      const geometry = new TileSpritesGeometry(4);
      const factory = new TileSpritesFactory(new TileSprites(geometry), makeTileSet(), new RepeatingTilesProvider(1));
      const buffer = bufferOf(geometry, 'instancePosition');

      factory.createTile(new Map2DTileCoords(0, 0));
      factory.update();
      uploaded(buffer);
      const version = buffer.version;

      factory.update();

      expect(buffer.version, 'version of the buffer').toBe(version);
    });

    test('leaves a TileSprites without a TileSpritesGeometry alone', () => {
      const factory = new TileSpritesFactory(new TileSprites(), makeTileSet(), new RepeatingTilesProvider(1));

      expect(() => factory.update()).not.toThrow();
    });
  });

  describe('with a Map2DTileRenderer', () => {
    test('a TileSprites without a geometry goes through a whole cycle and answers noTileCapacity', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      try {
        const tileSet = new TileSet(new TextureCoords(0, 0, 256, 256), {tileWidth: 128, tileHeight: 128});
        const factory = new TileSpritesFactory(new TileSprites(), tileSet, new RepeatingTilesProvider(1));
        const renderer = new Map2DTileRenderer(factory);
        const createTile = vi.spyOn(factory, 'createTile');

        expect(() => {
          renderer.beginUpdatingTiles(new Vector3(), true);
          renderer.addTile(new Map2DTileCoords(0, 0));
          renderer.endUpdatingTiles();
        }).not.toThrow();
        expect(createTile.mock.results[0]!.value).toBe(noTileCapacity);
      } finally {
        warn.mockRestore();
      }
    });

    test('a tile the full pool could not take is built once a tile leaves the view', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      try {
        const tileSprites = new TileSprites(new TileSpritesGeometry(2));
        const tileSet = new TileSet(new TextureCoords(0, 0, 256, 256), {tileWidth: 128, tileHeight: 128});
        const factory = new TileSpritesFactory(tileSprites, tileSet, new RepeatingTilesProvider(1));
        const pool = tileSprites.geometry!.instancedPool;
        const renderer = new Map2DTileRenderer(factory);
        const createTile = vi.spyOn(factory, 'createTile');

        renderer.beginUpdatingTiles(new Vector3(), true);
        renderer.addTile(new Map2DTileCoords(0, 0));
        renderer.addTile(new Map2DTileCoords(1, 0));
        renderer.addTile(new Map2DTileCoords(2, 0));
        renderer.endUpdatingTiles();

        expect(pool.usedCount, 'usedCount after the first cycle').toBe(2);
        expect(createTile.mock.results[2]!.value, 'the tile beyond the capacity').toBe(noTileCapacity);

        renderer.beginUpdatingTiles(new Vector3(), true);
        renderer.removeTile(new Map2DTileCoords(0, 0));
        renderer.reuseTile(new Map2DTileCoords(1, 0));
        renderer.reuseTile(new Map2DTileCoords(2, 0));
        renderer.endUpdatingTiles();

        expect(pool.usedCount, 'usedCount after the second cycle').toBe(2);
        expect(createTile, 'createTile()').toHaveBeenCalledTimes(4);
        const tileAt2 = createTile.mock.results[3]!.value;
        expect(tileAt2, 'the tile at (2, 0) in the second cycle').toBeDefined();
        expect(tileAt2, 'the tile at (2, 0) in the second cycle').not.toBe(noTileCapacity);
        expect(pool.containsVO(tileAt2), 'the tile at (2, 0) sits in the pool').toBe(true);
      } finally {
        warn.mockRestore();
      }
    });

    // a map of 3 × 3 tiles of 100 or more, whose first update has drawn its tiles
    const makeDrawnMap = () => {
      const geometry = new TileSpritesGeometry(64);
      const factory = new TileSpritesFactory(new TileSprites(geometry), makeTileSet(), new RepeatingTilesProvider(1));
      const renderer = new Map2DTileRenderer(factory);
      const area = new RectangularVisibilityArea(300, 300);
      const map = new Map2D(new Map2DTileStreamer(100, 100));
      map.visibilitor = area;
      map.addTileRenderer(renderer);
      map.update();
      expect(geometry.instanceCount, 'the instance count after the first update').toBeGreaterThan(0);
      return {geometry, renderer, area, map};
    };

    test('taking the visibilitor away leaves no tile in the instance count after the next update', () => {
      const {geometry, map} = makeDrawnMap();

      map.visibilitor = undefined;
      map.update();

      expect(geometry.instanceCount, 'instanceCount').toBe(0);
      expect(geometry.instancedPool.usedCount, 'usedCount').toBe(0);
    });

    test('a clear under a visibilitor without an answer leaves no tile in the instance count', () => {
      const {geometry, area, map} = makeDrawnMap();

      // the clear empties the tile list, and the switched-off area answers an empty one with
      // `undefined`: no update cycle follows
      area.width = 0;
      map.clearTiles();
      map.update();

      expect(geometry.instanceCount, 'instanceCount').toBe(0);
    });

    test('a renderer taken off the streamer leaves no tile in the instance count', () => {
      const {geometry, renderer, map} = makeDrawnMap();

      map.tileStreamer.removeTileRenderer(renderer);

      expect(geometry.instanceCount, 'instanceCount').toBe(0);
    });
  });

  describe('another tile set or tile data provider', () => {
    // a map of 4 × 2 tiles of 100, columns -2 … 1 and rows -1 … 0, that stands still
    const makeMap = (factory: TileSpritesFactory): Map2D => {
      const map = new Map2D();
      map.tileWidth = 100;
      map.tileHeight = 100;
      map.visibilitor = new RectangularVisibilityArea(400, 100);
      map.addTileRenderer(new Map2DTileRenderer(factory));
      map.update();
      return map;
    };

    const VIEW = ['-1,-1', '-1,0', '-2,-1', '-2,0', '0,-1', '0,0', '1,-1', '1,0'];

    const texCoordsOf = (tile: unknown): number[] =>
      Array.from((tile as TileSprite & {getTexCoords: VOAttrGetter}).getTexCoords());

    test('another tileDataProvider builds every tile again on the next update, the holes of the one before included', () => {
      const tileSprites = new TileSprites(new TileSpritesGeometry(16));
      const tileSet = makeTileSet();
      // every odd column is a hole
      const factory = new TileSpritesFactory(tileSprites, tileSet, new RepeatingTilesProvider([1, 0]));
      const map = makeMap(factory);
      const pool = tileSprites.geometry!.instancedPool;
      expect(pool.usedCount, 'the tiles of the first provider').toBe(4);

      const createTile = vi.spyOn(factory, 'createTile');
      factory.tileDataProvider = new RepeatingTilesProvider(2);
      map.update();

      expect(createTile.mock.calls.map(([coords]) => coords.id).sort(), 'every coordinate of the view').toEqual(VIEW);
      for (const {value} of createTile.mock.results) {
        expect(texCoordsOf(value), 'the tile id of the second provider').toEqual(texCoordsOfTile(tileSet, 2));
      }
      expect(pool.usedCount, 'one tile for every coordinate, the holes before included').toBe(8);
    });

    test('another tileSet writes its texture coordinates into every tile on the next update', () => {
      const tileSprites = new TileSprites(new TileSpritesGeometry(16));
      const factory = new TileSpritesFactory(tileSprites, makeTileSet(), new RepeatingTilesProvider(1));
      const map = makeMap(factory);
      const otherTileSet = new TileSet(new TextureCoords(0, 0, 256, 256), {tileWidth: 64, tileHeight: 64});
      expect(texCoordsOfTile(otherTileSet, 1)).not.toEqual(texCoordsOfTile(makeTileSet(), 1));

      const createTile = vi.spyOn(factory, 'createTile');
      factory.tileSet = otherTileSet;
      map.update();

      expect(createTile.mock.calls.map(([coords]) => coords.id).sort(), 'every coordinate of the view').toEqual(VIEW);
      for (const {value} of createTile.mock.results) {
        expect(texCoordsOf(value)).toEqual(texCoordsOfTile(otherTileSet, 1));
      }
      expect(tileSprites.geometry!.instancedPool.usedCount).toBe(8);
    });

    test('a new pattern assigned to the tileIds of its RepeatingTilesProvider has every tile built again on the next update', () => {
      const tileSprites = new TileSprites(new TileSpritesGeometry(16));
      const tileSet = makeTileSet();
      const provider = new RepeatingTilesProvider([1, 0]);
      const factory = new TileSpritesFactory(tileSprites, tileSet, provider);
      const map = makeMap(factory);

      const createTile = vi.spyOn(factory, 'createTile');
      provider.tileIds = [[2]];
      map.update();

      expect(createTile.mock.calls.map(([coords]) => coords.id).sort(), 'every coordinate of the view').toEqual(VIEW);
      for (const {value} of createTile.mock.results) {
        expect(texCoordsOf(value), 'the tile id of the new pattern').toEqual(texCoordsOfTile(tileSet, 2));
      }
      expect(tileSprites.geometry!.instancedPool.usedCount, 'one tile for every coordinate, the holes before included').toBe(8);
    });

    test('another limitToAxis of its RepeatingTilesProvider has every tile built again on the next update', () => {
      const tileSprites = new TileSprites(new TileSpritesGeometry(16));
      // one row of tiles: row 0 repeats along x, row -1 is a hole once the pattern repeats only horizontally
      const provider = new RepeatingTilesProvider([1]);
      const factory = new TileSpritesFactory(tileSprites, makeTileSet(), provider);
      const map = makeMap(factory);
      expect(tileSprites.geometry!.instancedPool.usedCount, 'the tiles along both axes').toBe(8);

      const createTile = vi.spyOn(factory, 'createTile');
      provider.limitToAxis = 'horizontal';
      map.update();

      expect(createTile.mock.calls.map(([coords]) => coords.id).sort(), 'every coordinate of the view').toEqual(VIEW);
      expect(tileSprites.geometry!.instancedPool.usedCount, 'the tiles of row 0').toBe(4);
    });

    test('a provider swapped for one whose contentSerial is lower has every tile built again', () => {
      const tileSprites = new TileSprites(new TileSpritesGeometry(16));
      const tileSet = makeTileSet();
      const provider = new RepeatingTilesProvider([1]);
      provider.tileIds = [[1]];
      provider.tileIds = [[1]];
      const factory = new TileSpritesFactory(tileSprites, tileSet, provider);
      const map = makeMap(factory);
      const fresh = new RepeatingTilesProvider(2);
      expect(fresh.contentSerial, 'the serial of the provider taking over').toBeLessThan(provider.contentSerial);

      const createTile = vi.spyOn(factory, 'createTile');
      factory.tileDataProvider = fresh;
      map.update();

      expect(createTile.mock.calls.map(([coords]) => coords.id).sort(), 'every coordinate of the view').toEqual(VIEW);
      for (const {value} of createTile.mock.results) {
        expect(texCoordsOf(value), 'the tile id of the provider taking over').toEqual(texCoordsOfTile(tileSet, 2));
      }
    });

    test('a provider whose contentSerial is NaN has its tiles built once, not in every update', () => {
      const tileSprites = new TileSprites(new TileSpritesGeometry(16));
      const provider = {...rowProvider([1, 1, 1, 1]), contentSerial: Number.NaN};
      const factory = new TileSpritesFactory(tileSprites, makeTileSet(), provider);
      const map = makeMap(factory);
      const contentSerial = factory.contentSerial;

      const createTile = vi.spyOn(factory, 'createTile');
      map.update();
      map.update();

      expect(factory.contentSerial, 'contentSerial').toBe(contentSerial);
      expect(createTile, 'tiles built again').not.toHaveBeenCalled();
    });

    test('a change within a provider without contentSerial waits for Map2D#clearTiles()', () => {
      const tileSprites = new TileSprites(new TileSpritesGeometry(16));
      const ids = [1, 1, 1, 1];
      const factory = new TileSpritesFactory(tileSprites, makeTileSet(), rowProvider(ids));
      const map = makeMap(factory);
      const contentSerial = factory.contentSerial;

      const createTile = vi.spyOn(factory, 'createTile');
      ids.fill(2);
      map.update();

      expect(factory.contentSerial, 'contentSerial after the change').toBe(contentSerial);
      expect(createTile, 'tiles built before clearTiles()').not.toHaveBeenCalled();

      map.clearTiles();
      map.update();

      expect(createTile.mock.calls.map(([coords]) => coords.id).sort(), 'every coordinate of the view').toEqual(VIEW);
    });

    test('the tile set or the provider assigned again costs nothing', () => {
      const factory = new TileSpritesFactory(
        new TileSprites(new TileSpritesGeometry(16)),
        makeTileSet(),
        new RepeatingTilesProvider(1),
      );
      const map = makeMap(factory);
      const contentSerial = factory.contentSerial;

      const createTile = vi.spyOn(factory, 'createTile');
      const destroyTile = vi.spyOn(factory, 'destroyTile');
      // biome-ignore lint/correctness/noSelfAssign: the same value assigned again is the case under test
      factory.tileSet = factory.tileSet;
      // biome-ignore lint/correctness/noSelfAssign: the same value assigned again is the case under test
      factory.tileDataProvider = factory.tileDataProvider;
      map.update();

      expect(factory.contentSerial).toBe(contentSerial);
      expect(createTile).not.toHaveBeenCalled();
      expect(destroyTile).not.toHaveBeenCalled();
    });
  });
});
