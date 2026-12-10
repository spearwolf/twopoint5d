import {shapeContext} from './internals.js';
import {refuseInputsOfOtherShapes, TextureResource} from './textureResourceBase.js';

/**
 * An image turned into a texture: `imageUrl` names the file to load. It builds `imageCoords` and a
 * `texture` alone — its `atlas`, `tileSet` and `frameBasedAnimations` stay `undefined`.
 *
 * It has no input of another shape: TypeScript refuses a write to one, and in JavaScript the write
 * throws a `TypeError`, while reading one answers `undefined`.
 */
export class ImageTextureResource extends TextureResource {
  declare readonly type: 'image';

  readonly #context = this[shapeContext];

  constructor(id: string) {
    super(id, 'image');
  }

  /**
   * The url of the image to load. A cleared url takes the `imageCoords` and the `texture` back and
   * releases the texture.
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

  override get atlas(): undefined {
    return undefined;
  }

  override get tileSet(): undefined {
    return undefined;
  }

  override get frameBasedAnimations(): undefined {
    return undefined;
  }

  /** @internal */
  protected override registerShapeEffects(): void {
    // the image effect of the base is all an image needs
  }
}

refuseInputsOfOtherShapes(ImageTextureResource, [
  'tileSetOptions',
  'atlasUrl',
  'atlasJson',
  'overrideImageUrl',
  'atlasAdapter',
  'playback',
  'frameBasedAnimationsData',
]);
