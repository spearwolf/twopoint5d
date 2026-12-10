// The verify mode of a `StageDirector` that draws on demand: a safety net for a building block that
// forgets to report a change. After a drawn frame it draws every live layer into a small target of
// its own and reads it back as the reference; in a frame the pacer skipped it draws the layers anew
// and compares, and a layer that changed warns once while it stays live. The director keeps its layers and its draw of a
// stage off screen, and reaches them through a host. This module is not in `public-api.ts`: only
// `StageDirector.ts` reaches it.

import {Color, RenderTarget, type WebGPURenderer} from 'three/webgpu';
import {describeValue} from '../utils/describeValue.js';
import {withTarget} from './DirectorShapeCache.js';
import type {StageDirectorLayer} from './StageDirector.js';

/** The long side of a target, in pixels; the short side follows the aspect of the director. */
const LONG_SIDE = 128;

/**
 * The difference of a colour channel that still counts as no change: it swallows the rounding of
 * the read-back and the noise of a dither, and is no tolerance for a moving layer.
 */
const THRESHOLD = 2;

const TRANSPARENT_BLACK = new Color(0, 0, 0);

type Pixels = ArrayLike<number>;

/** Whether two read-backs differ by more than {@link THRESHOLD} in any channel of any pixel. */
function differs(reference: Pixels, pixels: Pixels): boolean {
  if (reference.length !== pixels.length) return true;
  for (let i = 0; i < pixels.length; i++) {
    if (Math.abs(reference[i]! - pixels[i]!) > THRESHOLD) return true;
  }
  return false;
}

/**
 * What a {@link DirectorVerify} reaches of its director. The director fills it. Not exported from
 * the package.
 * @internal
 */
export interface DirectorVerifyHost {
  /** The layers of the stack that are not frozen; no mask stage. */
  liveLayers(): readonly StageDirectorLayer[];
  /** Draws `stage` once into `target`, as the director draws a layer into its pass target. */
  drawOffScreen(renderer: WebGPURenderer, stage: StageDirectorLayer, target: RenderTarget): void;
  /** The size of the director, for the aspect of the targets. */
  size(): {readonly width: number; readonly height: number};
  /** Whether a `'steady'` report waits for its stride: the frames in between skip by design. */
  steadyPending(): boolean;
}

/** @internal */
export class DirectorVerify {
  readonly #host: DirectorVerifyHost;
  /** One target per live layer, made when the layer is first drawn. */
  readonly #targets = new Map<StageDirectorLayer, RenderTarget>();
  /** The read-back of each layer after the last drawn frame. */
  readonly #references = new Map<StageDirectorLayer, Pixels>();
  readonly #warned = new Set<StageDirectorLayer>();
  readonly #clearColor = new Color();
  #width = 0;
  #height = 0;
  /**
   * Counts the drawn frames, the resizes and `dispose()`: a read-back answered under an older epoch
   * is dropped, since the reference it belongs to or compares with is stale.
   */
  #epoch = 0;
  /** The read-backs of the current epoch still on their way. */
  #pending = 0;
  #failed = false;
  #disposed = false;

  constructor(host: DirectorVerifyHost) {
    this.#host = host;
  }

  /** A frame drew: every live layer is captured anew as its reference. */
  afterDraw(renderer: WebGPURenderer): void {
    if (this.#disposed) return;
    this.#newEpoch();
    if (!this.#fitTargets()) return;
    const live = this.#host.liveLayers();
    // a layer that left the stack or froze is checked anew, and may warn again, once it is back; a
    // read-back of it still on its way belongs to the epoch that ended above
    for (const [stage, target] of this.#targets) {
      if (live.includes(stage)) continue;
      target.dispose();
      this.#targets.delete(stage);
      this.#warned.delete(stage);
    }
    for (const stage of live) {
      this.#read(renderer, stage, (pixels) => this.#references.set(stage, pixels));
    }
  }

  /**
   * A frame the pacer skipped: every live layer with a reference that has not warned is drawn anew
   * and compared with it — unless a capture or a verification is still on its way, or a `'steady'`
   * report waits for its stride: a steady animation moves its layers in the frames it skips.
   */
  afterSkip(renderer: WebGPURenderer): void {
    if (this.#disposed || this.#pending > 0 || this.#host.steadyPending() || !this.#fitTargets()) return;
    for (const stage of this.#host.liveLayers()) {
      const reference = this.#references.get(stage);
      if (reference === undefined || this.#warned.has(stage)) continue;
      this.#read(renderer, stage, (pixels) => {
        if (this.#warned.has(stage) || !differs(reference, pixels)) return;
        this.#warned.add(stage);
        // biome-ignore lint/suspicious/noConsole: the warning to the developer is the point
        console.warn(
          `StageDirector: on-demand drawing skipped a frame although layer ${describeValue(stage.name)} changed; report it from a frame step or call invalidate()`,
        );
      });
    }
  }

  /** Releases the targets; a read-back still on its way is dropped. */
  dispose(): void {
    if (this.#disposed) return;
    this.#disposed = true;
    this.#newEpoch();
    for (const target of this.#targets.values()) target.dispose();
    this.#targets.clear();
    this.#warned.clear();
  }

  #newEpoch(): void {
    this.#epoch++;
    this.#pending = 0;
    this.#references.clear();
  }

  /**
   * Brings the size of the targets in step with the director: 128 px on the long side. A new size
   * starts a new epoch. Answers `false` while the director has no area.
   */
  #fitTargets(): boolean {
    const {width, height} = this.#host.size();
    if (!(width > 0 && height > 0)) return false;
    const w = width >= height ? LONG_SIDE : Math.max(1, Math.round((LONG_SIDE * width) / height));
    const h = width >= height ? Math.max(1, Math.round((LONG_SIDE * height) / width)) : LONG_SIDE;
    if (w !== this.#width || h !== this.#height) {
      this.#width = w;
      this.#height = h;
      for (const target of this.#targets.values()) target.setSize(w, h);
      this.#newEpoch();
    }
    return true;
  }

  /** Draws `stage` into its target and reads it back; `done` gets the pixels if the epoch still holds. */
  #read(renderer: WebGPURenderer, stage: StageDirectorLayer, done: (pixels: Pixels) => void): void {
    const epoch = this.#epoch;
    let target = this.#targets.get(stage);
    if (target === undefined) {
      target = new RenderTarget(this.#width, this.#height);
      this.#targets.set(stage, target);
    }
    let reading: Promise<Pixels>;
    // verify is an aid of development and never breaks a frame
    try {
      withTarget(renderer, target, false, () => this.#clear(renderer));
      this.#host.drawOffScreen(renderer, stage, target);
      reading = renderer.readRenderTargetPixelsAsync(target, 0, 0, this.#width, this.#height);
    } catch (error) {
      this.#fail(error);
      return;
    }
    this.#pending++;
    reading.then(
      (pixels) => {
        if (epoch !== this.#epoch) return;
        this.#pending--;
        done(pixels);
      },
      (error: unknown) => {
        if (epoch !== this.#epoch) return;
        this.#pending--;
        this.#fail(error);
      },
    );
  }

  /** Clears the current target to transparent black: the layer draws over nothing, as into its pass target. */
  #clear(renderer: WebGPURenderer): void {
    const clearAlpha = renderer.getClearAlpha();
    renderer.getClearColor(this.#clearColor);
    renderer.setClearColor(TRANSPARENT_BLACK, 0);
    try {
      renderer.clear(true, true, false);
    } finally {
      renderer.setClearColor(this.#clearColor, clearAlpha);
    }
  }

  /** A draw or read-back failed: that layer is not checked this time, and the first failure warns. */
  #fail(error: unknown): void {
    if (this.#failed) return;
    this.#failed = true;
    // biome-ignore lint/suspicious/noConsole: verify has no caller to hand the error to, and must not break the frame
    console.warn('StageDirector: the verify mode could not draw or read back a layer, and checks no layer it fails on', error);
  }
}
