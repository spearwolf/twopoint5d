import {batch, createEffect, createSignal} from '@spearwolf/signalize';
import {describeValue} from '../utils/describeValue.js';
import {shapeContext} from './internals.js';
import {
  animationDataShape,
  cmpShallow,
  DERIVED_FROM_IMAGE_PRIORITY,
  refuseInputsOfOtherShapes,
  TextureResource,
  wrongAnimationDataError,
} from './textureResourceBase.js';
import {TileSet, type TileSetOptions} from './TileSet.js';
import type {FrameBasedAnimationsDataMap} from './types.js';

/**
 * An image cut into tiles: `imageUrl` names the file to load, `tileSetOptions` how to cut it, and
 * `frameBasedAnimationsData` the animations over its tiles. It builds `imageCoords`, a `texture`, a
 * `tileSet`, the `atlas` of that tile set and `frameBasedAnimations`.
 *
 * It has no input of another shape: TypeScript refuses a write to one, and in JavaScript the write
 * throws a `TypeError`, while reading one answers `undefined`.
 */
export class TileSetTextureResource extends TextureResource {
  declare readonly type: 'tileset';

  readonly #context = this[shapeContext];

  readonly #tileSetOptions = createSignal<Readonly<TileSetOptions> | undefined>(undefined, {compare: cmpShallow, attach: this});

  constructor(id: string) {
    super(id, 'tileset');
  }

  /**
   * The url of the image to load. A cleared url takes the `imageCoords` and the `texture` back,
   * together with the `tileSet`, its `atlas` and the `frameBasedAnimations`, and releases the
   * texture.
   *
   * Answers `undefined` once {@link TextureResource.dispose} has run; a write afterwards does nothing.
   */
  override get imageUrl(): string | undefined {
    return super.imageUrl;
  }

  override set imageUrl(url: string | undefined) {
    if (this.#context.isDisposed()) return;
    this.#context.imageUrl.set(url);
  }

  /**
   * The options of the tile set. What is stored is a frozen copy: a change to the object after the
   * write reaches the tile set only once it is written again, and writing it again after a change
   * builds a new tile set.
   *
   * Answers `undefined` once {@link TextureResource.dispose} has run; a write afterwards does nothing.
   */
  get tileSetOptions(): Readonly<TileSetOptions> | undefined {
    return this.#context.isDisposed() ? undefined : this.#tileSetOptions.value;
  }

  set tileSetOptions(value: TileSetOptions | undefined) {
    if (this.#context.isDisposed()) return;
    this.#tileSetOptions.set(value == null ? undefined : Object.freeze({...value}));
  }

  /**
   * The animations over the tiles of the tile set, by name: each entry names its tiles by `tileIds`
   * or by `firstTileId` and `tileCount`.
   *
   * - It is compared by content: data equal to the current — the same catalog parsed again, for
   *   one — keeps the animations, and no event goes out.
   * - The object is kept as it was written: a change to it after the write reaches the resource
   *   only with data that differs from it.
   *
   * Answers `undefined` once {@link TextureResource.dispose} has run; a write afterwards does nothing.
   */
  get frameBasedAnimationsData(): FrameBasedAnimationsDataMap | undefined {
    return this.#context.isDisposed() ? undefined : this.#context.frameBasedAnimationsData.value;
  }

  set frameBasedAnimationsData(value: FrameBasedAnimationsDataMap | undefined) {
    if (this.#context.isDisposed()) return;
    this.#context.frameBasedAnimationsData.set(value);
  }

  /** @internal */
  protected override registerShapeEffects(): void {
    const context = this.#context;
    const tileSetOptions = this.#tileSetOptions;

    createEffect(
      () => {
        context.clearFailure('tileSet');
        const imageCoords = this.imageCoords;
        const options = tileSetOptions.value;

        let tileSet: TileSet | undefined;
        let refusal: {error: unknown} | undefined;
        if (imageCoords && options) {
          try {
            tileSet = new TileSet(imageCoords, options);
          } catch (error) {
            refusal = {error};
          }
        }

        if (tileSet) {
          // one batch: a subscriber of the tile set that throws makes its set() throw, and
          // the atlas of that tile set would never reach the resource
          const built = tileSet;
          batch(() => {
            context.tileSet.set(built);
            context.atlas.set(built.atlas);
          });
          return;
        }

        // Nothing on the resource may have been built from an image or from options other than
        // the current ones, so without a tile set from both of them the tile set, its atlas and
        // the animations built on it are taken back — the animations here as well, because
        // inside a batch the animation effect runs after this one and an error listener
        // reading the resource would still find them. A refusal is reported here instead of
        // thrown: thrown, it would reach whoever wrote the options — a setter, a
        // `TextureStore#parse()` cut short before its ready event — or the image effect,
        // whose load would then end as a texture failure.
        context.tileSet.set(undefined);
        context.atlas.set(undefined);
        context.frameBasedAnimations.set(undefined);

        if (refusal) {
          context.fail('tileSet', {source: 'texture', id: this.id, error: refusal.error});
        }
      },
      [context.imageCoords, tileSetOptions],
      {attach: this, priority: DERIVED_FROM_IMAGE_PRIORITY},
    );

    context.registerAnimationsEffect(context.tileSet, (animations, name, data, tileSet) => {
      const shape = animationDataShape(data);
      if (shape !== 'tileIds' && shape !== 'firstTileId') throw wrongAnimationDataError(this, name, shape);
      // the entry goes in as the timing: add() reads its duration or frameRate, and it is the one
      // place that refuses an entry carrying neither, with the name of the animation
      if ('tileIds' in data) {
        // add() would read a number here as a `firstTileId` and quietly build an animation
        // over the whole tile set
        const {tileIds} = data as {tileIds: unknown};
        if (!Array.isArray(tileIds)) {
          throw new TypeError(
            `TextureResource: animation ${describeValue(name)} of resource ${describeValue(this.id)} carries tileIds of ${describeValue(tileIds)} ` +
              `— tileIds is an array of tile ids`,
          );
        }
        animations.add(name, data, tileSet, data.tileIds);
      } else if ('firstTileId' in data) {
        animations.add(name, data, tileSet, data.firstTileId, data.tileCount);
      }
    });
  }
}

refuseInputsOfOtherShapes(TileSetTextureResource, ['atlasUrl', 'atlasJson', 'overrideImageUrl', 'atlasAdapter', 'playback']);
