import type {WebGPURenderer} from 'three/webgpu';
import type {TryInput} from '../classifyDrop.js';
import type {DropAssets} from '../readDrop.js';
import type {TrySettings} from '../settings.js';

/**
 * A scene of the Probierstube: what one view draws of one drop, built by a {@link TrySceneBuilder}.
 * The page holds one at a time and draws it on its one display; a new drop or a change of the
 * settings builds the next one, swaps it in and disposes this one.
 */
export interface TryScene {
  /** The size of the display, in its `width` and `height`: pixels of the buffer while a pixel zoom is on. */
  resize(width: number, height: number): void;
  /**
   * Draws one frame. `seconds` counts from the moment the page swapped the scene in, as the `now` of a
   * display counts from its start in the code the panel writes: an animation played once plays when
   * the scene appears. `deltaTime` is the seconds since the last frame.
   */
  renderFrame(renderer: WebGPURenderer, seconds: number, deltaTime: number): void;
  /** Releases everything the builder built. Called once, after the next scene has been swapped in. */
  dispose(): void;
  /**
   * What the scene could not draw of the drop, worded for the visitor — parts of the art it left out —;
   * the page shows it in its message line once the scene is swapped in. `undefined` where all is drawn.
   */
  readonly notice?: string;
}

/**
 * Builds the scene of a view. It loads the files of the drop through `assets` — never anything else —
 * and leaves nothing behind when it rejects.
 */
export type TrySceneBuilder = (ctx: {
  renderer: WebGPURenderer;
  input: TryInput;
  assets: DropAssets;
  settings: TrySettings;
  /** the palette of the art, as `extractPalette()` reads it; `undefined` where it has none */
  palette?: readonly number[];
  width: number;
  height: number;
}) => Promise<TryScene>;
