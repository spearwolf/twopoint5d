import type {DataTexture, RenderTarget, Texture, Vector3} from 'three/webgpu';
import {deepFreeze} from '../../utils/deepFreeze.js';

/**
 * What an {@link ImpostorSheet} hands to `new FeatureSprites(ImpostorSpriteKind, …)`, to be spread into
 * its options.
 */
export interface ImpostorSpriteOptions {
  readonly textures: {
    /** The colour of the object before any light, premultiplied. */
    readonly impostorColor: Texture;
    /** Its normal and its depth in each picture, weighed by the coverage. */
    readonly impostorSurface: Texture;
    /** The strips the sprites are cut to. */
    readonly impostorHulls: Texture;
  };
  readonly uniforms: {
    /** `[views, cellSize, radius, 0]` */
    readonly impostorSheet: readonly [number, number, number, number];
    /** The centre of the bounding sphere, from the origin of the object. */
    readonly impostorCenter: readonly [number, number, number];
  };
  readonly alphaTest: number;
}

/**
 * The alpha test of the sprites of a sheet; `ImpostorColor` spreads its threshold around it. A pass over
 * them is built without the options of the sprites, so a pass that draws their coverage brings it too.
 *
 * @internal
 */
export const IMPOSTOR_ALPHA_TEST = 0.5;

/** What a sheet is built from. @internal */
export interface ImpostorSheetParts {
  /** The target whose two textures hold the colour and the surface; the sheet takes it over. */
  readonly target: RenderTarget;
  /** The cuts of `cutImpostorHulls()`, a row per triangle of pictures; the sheet takes it over too. */
  readonly hull: DataTexture;
  readonly views: number;
  readonly cellSize: number;
  readonly center: Vector3;
  readonly radius: number;
}

/**
 * An object baked into `views × views` pictures, each from another direction of the upper hemisphere.
 * `bakeImpostor()` builds it for its caller, who disposes it; it owns its textures, and the sprites that
 * draw them do not release them.
 */
export class ImpostorSheet {
  /** The pictures along each side of the sheet. */
  readonly views: number;
  /** The texels along each side of a picture. */
  readonly cellSize: number;
  /** The centre of the bounding sphere of the object, in the space of the object. Frozen. */
  readonly center: Readonly<Vector3>;
  /** The radius of the bounding sphere of the object. */
  readonly radius: number;

  readonly #target: RenderTarget;
  readonly #options: ImpostorSpriteOptions;
  #disposed = false;

  /** `bakeImpostor()` builds a sheet; it is not built on its own. @internal */
  constructor({target, hull, views, cellSize, center, radius}: ImpostorSheetParts) {
    this.views = views;
    this.cellSize = cellSize;
    this.center = Object.freeze(center);
    this.radius = radius;
    this.#target = target;
    const [impostorColor, impostorSurface] = target.textures as [Texture, Texture];
    this.#options = deepFreeze<ImpostorSpriteOptions>({
      textures: {impostorColor, impostorSurface, impostorHulls: hull},
      uniforms: {impostorSheet: [views, cellSize, radius, 0], impostorCenter: [center.x, center.y, center.z]},
      alphaTest: IMPOSTOR_ALPHA_TEST,
    });
  }

  /**
   * What `new FeatureSprites(ImpostorSpriteKind, {...sheet.options})` takes: the textures, the uniforms
   * and the alpha test. Frozen, the textures excepted.
   *
   * @throws an `Error` once the sheet is disposed
   */
  get options(): ImpostorSpriteOptions {
    if (this.#disposed) throw new Error('ImpostorSheet#options is not available: this sheet has been disposed');
    return this.#options;
  }

  /**
   * Releases the textures. Dispose the sprites that draw them first. Afterwards {@link options} throws,
   * and the plain values answer what they held. A second call does nothing.
   */
  dispose(): void {
    if (this.#disposed) return;
    this.#disposed = true;
    // three frees the textures of a target along with it
    this.#target.dispose();
    this.#options.textures.impostorHulls.dispose();
  }
}
