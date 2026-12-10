import type {Object3D} from 'three/webgpu';
import type {TileSet} from '../../texture/TileSet.js';
import {undefinedValueError} from '../../utils/expectDefined.js';
import {VOUtils} from '../../vertex-objects/VOUtils.js';
import {noTileCapacity} from '../constants.js';
import type {IMap2DTileCoords, IMap2DTileDataProvider, IMapTileFactory} from '../types.js';
import type {TileSprite} from './descriptors.js';
import type {TileSprites} from './TileSprites.js';
import {TileSpritesGeometry} from './TileSpritesGeometry.js';

// setTexCoords() copies the four values into the buffer of the sprite, so one tuple serves every call
const texCoordsScratch: [s: number, t: number, u: number, v: number] = [0, 0, 0, 0];

// the view coordinates go on in tuples as well: V8 boxes a fractional value handed on as an
// argument of its own to a setter it does not inline, 16 B per value; in a tuple it stays unboxed
const quadSizeScratch: [width: number, height: number] = [0, 0];
const positionScratch: [x: number, y: number, z: number] = [0, 0, 0];

export class TileSpritesFactory implements IMapTileFactory<TileSprite> {
  readonly tileSprites: TileSprites;

  #tileSet: TileSet<unknown> | undefined;
  #tileDataProvider: IMap2DTileDataProvider | undefined;
  #contentSerial = 0;
  // the contentSerial of the provider that #contentSerial last took in
  #providerContentSerial: number | undefined;

  /**
   * The tile set the frames of the tiles come from. Another value has every `Map2DTileRenderer` of
   * this factory build all of its tiles again in its next update cycle, the holes included. A
   * change made within the tile set is not seen by the factory — after one, call
   * `Map2D#clearTiles()`.
   */
  get tileSet(): TileSet<unknown> | undefined {
    return this.#tileSet;
  }

  set tileSet(tileSet: TileSet<unknown> | undefined) {
    if (this.#tileSet === tileSet) return;
    this.#tileSet = tileSet;
    this.#contentSerial += 1;
  }

  /**
   * The provider of the tile id of each coordinate. Another value has every `Map2DTileRenderer` of
   * this factory build all of its tiles again in its next update cycle, the holes included. So
   * does a change within a provider that has a `contentSerial` — a new pattern assigned to
   * `RepeatingTilesProvider#tileIds`, another `limitToAxis`. Only a provider without
   * `contentSerial` needs `Map2D#clearTiles()` after a change within it.
   */
  get tileDataProvider(): IMap2DTileDataProvider | undefined {
    return this.#tileDataProvider;
  }

  set tileDataProvider(tileDataProvider: IMap2DTileDataProvider | undefined) {
    if (this.#tileDataProvider === tileDataProvider) return;
    this.#tileDataProvider = tileDataProvider;
    this.#providerContentSerial = tileDataProvider?.contentSerial;
    this.#contentSerial += 1;
  }

  /**
   * Moves each time {@link tileSet} or {@link tileDataProvider} gets another value, and each time
   * the provider answers another `contentSerial`, see {@link IMapTileFactory.contentSerial}.
   */
  get contentSerial(): number {
    // The provider's serial is taken in here, where the renderer reads it on every frame, rather
    // than added to the own one: a sum could come out the same across a swap of providers. Moving
    // the own counter on every change the provider reports never meets a value from before.
    const providerContentSerial = this.#tileDataProvider?.contentSerial;
    // Object.is: a NaN would differ from itself on every read and have every tile built in every frame
    if (!Object.is(providerContentSerial, this.#providerContentSerial)) {
      this.#providerContentSerial = providerContentSerial;
      this.#contentSerial += 1;
    }
    return this.#contentSerial;
  }

  constructor(tileSprites: TileSprites, tileSet?: TileSet<unknown>, tileDataProvider?: IMap2DTileDataProvider) {
    this.tileSprites = tileSprites;
    this.tileSprites.update();
    this.tileSet = tileSet;
    this.tileDataProvider = tileDataProvider;
  }

  addToNode(node: Object3D): void {
    node.add(this.tileSprites);
  }

  removeFromNode(node: Object3D): void {
    node.remove(this.tileSprites);
  }

  /**
   * Builds the tile sprite for a coordinate. Answers `undefined` for a coordinate the tile
   * data provider gives the tile id `0`, and {@link noTileCapacity} when the instanced pool of the
   * geometry has no slot left — or when `tileSprites` has no geometry, and so no pool.
   *
   * @throws an `Error` naming the method and the field to set when the factory has no
   * `tileDataProvider`, or no `tileSet` for a coordinate whose tile id is not `0`; the `RangeError`
   * of `TileSet#frameId()` when the provider answers a tile id that is no whole number. The tile set
   * is asked only while the instanced pool has a free slot: a full pool answers
   * {@link noTileCapacity} for every coordinate whose tile id is not `0`, a tile id that is no whole
   * number included. Nothing is taken out of the pool then.
   */
  createTile(tileCoords: IMap2DTileCoords): TileSprite | undefined | typeof noTileCapacity {
    const {tileDataProvider} = this;
    if (tileDataProvider == null) {
      throw new Error(
        `TileSpritesFactory#createTile() has no tileDataProvider to read tile ${tileCoords.x},${tileCoords.y} from: ` +
          'set TileSpritesFactory#tileDataProvider before the factory builds tiles',
      );
    }
    const tileDataId = tileDataProvider.getTileIdAt(tileCoords.x, tileCoords.y);

    if (tileDataId === 0) return;

    const {tileSet} = this;
    if (tileSet == null) {
      throw new Error(
        `TileSpritesFactory#createTile() has no tileSet to look up tile id ${tileDataId} of tile ${tileCoords.x},${tileCoords.y} in: ` +
          'set TileSpritesFactory#tileSet before the factory builds tiles',
      );
    }

    // asked before the tile set: a full pool answers the same whatever the tile set holds, and the
    // renderer asks again for every tile it could not place, in every cycle until a slot is free —
    // a TileSprites without a geometry has no pool and so no slot either
    const pool = this.#tileSpritesGeometry()?.instancedPool;
    if (pool === undefined || pool.usedCount >= pool.capacity) return noTileCapacity;

    const frameId = tileSet.frameId(tileDataId);
    // frameId() answers a frame id inside the range of the tile set, and its atlas holds a frame for
    // each of them: a missing frame is a broken invariant, not a field the caller left empty
    const frame = tileSet.atlas.get(frameId);
    if (frame == null) throw undefinedValueError(`the atlas frame of tile ${tileDataId}`);
    const texCoords = frame.coords;

    // everything that can throw has thrown by now: the slot below comes out of the instanced
    // pool, and the `freeVO()` that would book it back is out of reach on this path — whoever
    // gives a tile back is the renderer, and it never sees one this call threw over
    const sprite = pool.createVO();

    // a disposed pool hands out no slot even below its capacity
    if (sprite == null) return noTileCapacity;

    const {view} = tileCoords;
    quadSizeScratch[0] = view.width;
    quadSizeScratch[1] = view.height;
    sprite.setQuadSize(quadSizeScratch);
    positionScratch[0] = view.left;
    positionScratch[1] = 0;
    positionScratch[2] = view.top;
    sprite.setInstancePosition(positionScratch);
    sprite.setTexCoords(texCoords.getTexCoords(texCoordsScratch));
    // written for an upright frame too: a slot that comes back out of the pool still holds the
    // value of the tile before it
    sprite.texFlipDiagonal = texCoords.flipD ? 1 : 0;

    return sprite;
  }

  updateTile(tile: TileSprite, tileCoords: IMap2DTileCoords): void {
    positionScratch[0] = tileCoords.view.left;
    positionScratch[1] = 0;
    positionScratch[2] = tileCoords.view.top;
    tile.setInstancePosition(positionScratch);

    // the instance attributes carry no `autoTouch`, so the factory says itself which slot it
    // wrote, and update() uploads that slot and no other; createVO() and freeVO() mark theirs
    const pool = this.#tileSpritesGeometry()?.instancedPool;
    if (pool?.containsVO(tile)) {
      const idx = VOUtils.getIndex(tile);
      pool.buffer.touch(idx, idx);
    }
  }

  // `THREE.Mesh` gives a TileSprites built without a geometry a plain `BufferGeometry`, which
  // has no instanced pool to take a slot from or to mark a slot in; every method of this factory
  // that reaches for the geometry goes through here
  #tileSpritesGeometry(): TileSpritesGeometry | undefined {
    const geometry = this.tileSprites.geometry;
    return geometry instanceof TileSpritesGeometry ? geometry : undefined;
  }

  destroyTile(tile: TileSprite): void {
    this.#tileSpritesGeometry()?.instancedPool.freeVO(tile);
  }

  update(): void {
    const geometry = this.#tileSpritesGeometry();
    if (geometry) {
      this.tileSprites.update();
    }
  }
}
