import type {DisplayEventProps} from '../display/types.js';

export type StageRendererHostUnsubscribe = () => void;

export type StageRendererHostEventHandler = (handler: (props: DisplayEventProps) => unknown) => StageRendererHostUnsubscribe;

/**
 * What a `StageRenderer` needs from its frame-loop host (typically a
 * {@link Display}): a way to subscribe to per-frame and resize events.
 *
 * Implemented structurally — `Display` satisfies this without changes.
 * Used as the (non-nested) parent type of `StageRenderer`.
 *
 * `onResize()`, `onRenderFrame()` and, where the host has it, `onRestart()` each hand back
 * the unsubscribe of the subscription they take, and the renderer calls it once: when it
 * leaves the host, or right away when the host throws on another of these subscriptions as
 * the renderer joins it. A host that throws there holds nothing of the renderer, which joins
 * no holder then, and an unsubscribe that throws does not keep the renderer from giving up
 * its other subscriptions. Neither error is swallowed: both reach the caller of the call
 * that moved the renderer, see `StageRenderer#parent`.
 *
 * A host may hand its current size to the listener while `onResize()` subscribes, as a
 * `Display` does: the renderer holds that size until every subscription stands and hands it
 * to its `resize()` afterwards, so a stage that refuses it reaches the caller as well.
 *
 * The `pixelRatio` the host hands in with its resize sizes the stages and the render targets of the
 * renderer alike; a `Display` hands in the ratio it gives its `WebGPURenderer`.
 */
export interface IStageRendererHost {
  onResize: StageRendererHostEventHandler;
  onRenderFrame: StageRendererHostEventHandler;
  /**
   * Optional: the host's restart — the moment it resumes after a pause, say. A renderer that
   * finds the member subscribes to it like to the other two and gives the subscription up
   * with them; a host without it is taken as it is.
   */
  onRestart?: StageRendererHostEventHandler;
  /**
   * `true` once the host has been disposed, as `Display#isDisposed` answers. A `StageRenderer`
   * refuses a host that answers `true` here; a host without the member counts as alive.
   */
  readonly isDisposed?: boolean;
}
