import {emit, emitStrict, type EventizedObject, eventize, off, on, once, type UnsubscribeFunc} from '@spearwolf/eventize';
import {OnDisplayDispose, OnDisplayRenderFrame} from '../events.js';
import {assertPositiveFinite} from '../utils/assertPositiveFinite.js';
import {assertWholeNumber} from '../utils/assertWholeNumber.js';
import {throwCollected} from '../utils/throwCollected.js';
import type {Display} from './Display.js';
import type {DisplayEventProps} from './types.js';

const OnTick = Symbol.for('twopoint5d:FixedFrameLoop.OnTick');
const OnRender = Symbol.for('twopoint5d:FixedFrameLoop.OnRender');

/**
 * The props of every `OnTick`: a new object per tick, which a listener may keep — the loop
 * never writes to it again.
 */
export interface FixedFrameLoopTickProps {
  /** Fixed time step in seconds (`1 / fps`). */
  fixedDelta: number;
  /** Total simulation time at the START of this tick, in seconds. */
  tickTime: number;
  /** Monotonically increasing tick counter, starting at 0. */
  tickNo: number;
}

/**
 * The props of every `OnRender`: the `DisplayEventProps` of the render frame and the state of
 * the interpolation after the ticks of that frame, in a new object per frame.
 */
export interface FixedFrameLoopRenderProps extends DisplayEventProps {
  /**
   * Interpolation factor in `[0, 1)`. Use it to compute the visual state
   * between the previous and the most-recent simulation state:
   * `lerp(previous, current, alpha)`. `alpha === 0` means "exactly at the
   * latest sim state"; `alpha → 1` means "almost at the next sim state
   * (which hasn't run yet)".
   */
  alpha: number;
  /** Total simulation time elapsed AFTER this frame's ticks, in seconds. */
  tickTime: number;
  /** Total number of simulation ticks that have run so far. */
  tickNo: number;
}

export interface FixedFrameLoop extends EventizedObject {}

/**
 * Fixed-timestep simulation loop. Decouples simulation cadence from
 * render cadence by accumulating real wall-clock deltas and emitting
 * exactly one `OnTick` per fixed-delta slot that has elapsed,
 * followed by one `OnRender` per render frame with an `alpha` factor
 * for interpolating the visual state between sim states.
 *
 * The delta the loop accumulates is the `rawDeltaTime` of every render
 * frame: the wall-clock time between the frames, the pauses of the
 * `Display` not counted, before `Display.maxDeltaTime` cuts it. Below the
 * sim rate several ticks run per frame, up to `maxStepsPerFrame`; a frame
 * that needs more — below `fps / maxStepsPerFrame` render fps, 12 with the
 * defaults — has the rest discarded by the guard, and the simulation falls
 * behind the wall clock. While `maxDeltaTime` cuts frames, `tickTime` can
 * run ahead of `display.now`. Props without a finite `rawDeltaTime` — from
 * a `getEventProps()` override that does not know the field — count their
 * `deltaTime` instead.
 *
 * @example
 * ```ts
 * const display = new Display(canvas);
 * const sim = new FixedFrameLoop(display, {fps: 60});
 *
 * let prevX = 0, currX = 0;
 *
 * sim.onTick(({fixedDelta}) => {
 *   prevX = currX;
 *   currX += velocity * fixedDelta;   // deterministic integration
 * });
 *
 * sim.onRender(({alpha, renderer}) => {
 *   mesh.position.x = prevX + (currX - prevX) * alpha;
 *   // …draw, all original Display event-props are forwarded as well
 * });
 *
 * await display.start();
 * ```
 *
 * **What this helps with.** Variable per-frame JS cost (physics,
 * animation curves, IK solvers, …) driven directly off `deltaTime`
 * causes visible micro-stutter even when fps is technically high — the
 * simulated position lags or jumps relative to wall-clock time. The
 * fixed-timestep + alpha-interpolation pattern decouples simulation
 * from frame timing, so motion stays smooth as long as render frames
 * keep arriving.
 *
 * **What this does NOT help with.** When the GPU itself cannot sustain
 * the target refresh rate, frames are dropped at the swap chain and the
 * user sees stutter regardless of any JS-side smoothing. That's a
 * render-budget problem — scene optimisation, `pixelZoom`, lower
 * `pixelRatio` or capping `Display`'s `maxFps` are the right tools.
 *
 * Every listener of `OnTick` hears every tick, also behind one that throws. The tick counts
 * all the same — `tickNo` and `tickTime` go on, and the next frame does not bring it again —,
 * and the frame goes on with its remaining ticks and `OnRender`. The error reaches the one who
 * sent the frame afterwards (`Display#renderFrame()` and its caller): a single one unchanged,
 * several as an `AggregateError` in the order they were thrown. The error of one dispatch is the
 * one `emitStrict()` throws for it — several listeners of the same tick already as an
 * `AggregateError` of their own. `OnRender` goes out through `emit()`: a listener that throws ends
 * the dispatch for the listeners behind it.
 *
 * The loop pauses automatically when `Display` pauses (no `OnDisplayRenderFrame`
 * events fire) and disposes when `Display` disposes (via `OnDisplayDispose`).
 */
export class FixedFrameLoop {
  /** The event of every simulation step; {@link onTick} subscribes to it. */
  static readonly OnTick = OnTick;

  /** The event of every render frame; {@link onRender} subscribes to it. */
  static readonly OnRender = OnRender;

  /**
   * The rate a loop starts at when its options name none, `60`. Read each time a loop is built
   * without an `fps` option; a value that is no finite number above 0 makes that constructor
   * throw a `RangeError`.
   */
  static DefaultFps = 60;

  /**
   * The `maxStepsPerFrame` a loop starts with when its options name none, `5`. Read each time a
   * loop is built without a `maxStepsPerFrame` option; a value that is no whole number of 1 or
   * more makes that constructor throw a `RangeError`.
   */
  static DefaultMaxStepsPerFrame = 5;

  /**
   * The display the loop ticks on, handed to the constructor. It stays the caller's, see
   * {@link dispose}.
   */
  readonly display: Display;

  #fps: number;
  #fixedDelta: number;
  #maxStepsPerFrame: number;
  #accumulator = 0;
  #tickTime = 0;
  #tickNo = 0;
  #alpha = 0;
  #disposed = false;
  // counts the calls of reset(), so a frame can tell that a listener of OnTick has called it
  #resets = 0;

  // the loop puts a listener on a Display it does not own, so it keeps the handle that takes
  // that listener off again — the Display outlives the loop and would carry it forever
  readonly #unsubscribeFromDisplayDispose: () => void;

  /**
   * Hard upper bound on simulation ticks per render frame. Prevents the
   * "spiral of death" where slow rendering accumulates more sim work
   * than the next frame can drain. When hit, the leftover accumulator
   * is discarded (sim time stays consistent with the ticks that did
   * run; `alpha` drops back to ~0 on the next frame).
   *
   * A whole number of 1 or more. Anything else throws a `RangeError`, and the loop keeps the
   * bound it has; the constructor throws for such an option, or for such a
   * `DefaultMaxStepsPerFrame` where no option stands in for it.
   */
  get maxStepsPerFrame(): number {
    return this.#maxStepsPerFrame;
  }

  set maxStepsPerFrame(value: number) {
    // an unbounded value would take away the very guard this field is, one below 1 runs no
    // tick at all while discarding the backlog of every frame, and a fraction lets the check
    // `steps < maxStepsPerFrame` run one tick more than the bound says
    this.#maxStepsPerFrame = assertWholeNumber(value, 'FixedFrameLoop', 'maxStepsPerFrame', 1);
  }

  /**
   * Target simulation rate in frames per second.
   *
   * A finite number above 0. Anything else throws a `RangeError`, and the loop keeps the rate it
   * has; the constructor throws for such an option, or for such a `DefaultFps` where no option
   * stands in for it.
   *
   * A rate written from a listener of `OnTick` applies from the next tick on; the running one
   * counts with the `fixedDelta` it went out with.
   */
  get fps(): number {
    return this.#fps;
  }

  set fps(value: number) {
    this.#fps = assertPositiveFinite(value, 'FixedFrameLoop', 'fps');
    this.#fixedDelta = 1 / value;
  }

  /** Time between consecutive simulation ticks, in seconds. */
  get fixedDelta(): number {
    return this.#fixedDelta;
  }

  /** Total simulation time elapsed, in seconds. */
  get tickTime(): number {
    return this.#tickTime;
  }

  /** Total number of simulation ticks that have run so far. */
  get tickNo(): number {
    return this.#tickNo;
  }

  /** Current interpolation factor, in `[0, 1)`. */
  get alpha(): number {
    return this.#alpha;
  }

  /**
   * `true` once {@link dispose} has run — also through the `dispose()` of the display, which
   * takes the loop with it.
   */
  get isDisposed(): boolean {
    return this.#disposed;
  }

  /**
   * @throws when the display handed in has been disposed and sends no more render frames for
   *   the loop to tick on. The message names the class and the state, and no loop comes into
   *   being.
   * @throws {RangeError} for an `fps` that is no finite number above 0 and a `maxStepsPerFrame`
   *   that is no whole number of 1 or more — in the options, or in
   *   {@link FixedFrameLoop.DefaultFps} and {@link FixedFrameLoop.DefaultMaxStepsPerFrame} where
   *   the options name none. No loop comes into being, and the display keeps its listeners.
   */
  constructor(display: Display, options?: {fps?: number; maxStepsPerFrame?: number}) {
    // before eventize(), so that a loop which can never be ticked never comes into being
    if (display.isDisposed) {
      throw new Error(
        'FixedFrameLoop: the display handed to the constructor has been disposed and sends no more ' +
          'render frames to tick on. Build the loop while the display is alive, or hand it a live display.',
      );
    }

    // before eventize() as well: a loop that cannot run at its rate never comes into being. A
    // writable default gets the same check as an option, where it stands in for one
    const fps =
      options?.fps != null
        ? assertPositiveFinite(options.fps, 'new FixedFrameLoop()', 'fps')
        : assertPositiveFinite(FixedFrameLoop.DefaultFps, 'new FixedFrameLoop()', 'FixedFrameLoop.DefaultFps');
    const maxStepsPerFrame =
      options?.maxStepsPerFrame != null
        ? assertWholeNumber(options.maxStepsPerFrame, 'new FixedFrameLoop()', 'maxStepsPerFrame', 1)
        : assertWholeNumber(
            FixedFrameLoop.DefaultMaxStepsPerFrame,
            'new FixedFrameLoop()',
            'FixedFrameLoop.DefaultMaxStepsPerFrame',
            1,
          );

    eventize(this);

    this.display = display;

    this.#fps = fps;
    this.#fixedDelta = 1 / fps;
    this.#maxStepsPerFrame = maxStepsPerFrame;

    on(display, OnDisplayRenderFrame, this as FixedFrameLoop);
    this.#unsubscribeFromDisplayDispose = once(display, OnDisplayDispose, () => this.dispose());
  }

  /**
   * Takes every render frame of the display: runs the ticks the frame has room for and sends
   * `OnRender`.
   *
   * @throws what the listeners of `OnTick` and `OnRender` threw, once the frame is through —
   *   see the class documentation on listeners that throw.
   */
  [OnDisplayRenderFrame](props: DisplayEventProps): void {
    if (this.#disposed) return;

    // a getEventProps() override that builds its props without rawDeltaTime would leave the
    // accumulator NaN and the loop standing still without a word; deltaTime keeps it running
    const delta = Number.isFinite(props.rawDeltaTime) ? props.rawDeltaTime : props.deltaTime;
    this.#accumulator += delta;

    let errors: unknown[] | undefined;
    let steps = 0;
    while (this.#accumulator >= this.#fixedDelta && steps < this.#maxStepsPerFrame) {
      const fixedDelta = this.#fixedDelta;
      const resets = this.#resets;
      try {
        // every listener hears the tick, also behind one that throws: a listener left out would
        // fall a step behind the others and behind tickNo.
        // A new object per tick on purpose: a listener may keep the props, and an object used
        // again would change under it
        emitStrict(this, OnTick, {
          fixedDelta,
          tickTime: this.#tickTime,
          tickNo: this.#tickNo,
        });
      } catch (error) {
        (errors ??= []).push(error);
      }
      // a listener may change the loop inside the tick: after reset() and dispose() the tick is no
      // longer part of the numbers of the loop, and after a new fps it counts with the step it
      // went out with
      if (this.#disposed || this.#resets !== resets) break;
      // the tick counts whatever its listeners throw, or the next frame would bring the same
      // tick (the same tickNo) again
      this.#accumulator -= fixedDelta;
      this.#tickTime += fixedDelta;
      this.#tickNo += 1;
      steps += 1;
    }

    if (steps >= this.#maxStepsPerFrame && this.#accumulator >= this.#fixedDelta) {
      // Spiral-of-death guard — discard backlog.
      this.#accumulator = 0;
    }

    // a loop disposed by a listener of the frame sends nothing more and keeps the alpha it had
    if (!this.#disposed) {
      this.#alpha = this.#accumulator / this.#fixedDelta;

      try {
        // a new object per frame on purpose, for the same reason as the tick props above
        emit(this, OnRender, {
          ...props,
          alpha: this.#alpha,
          tickTime: this.#tickTime,
          tickNo: this.#tickNo,
        });
      } catch (error) {
        if (!errors) throw error;
        errors.push(error);
      }
    }

    if (errors) {
      throwCollected(errors, 'FixedFrameLoop: listeners threw in more than one OnTick or OnRender of the frame');
    }
  }

  /**
   * Reset accumulator, simulation time and tick counter to zero. The
   * `Display` subscription stays active. Useful when changing scenes or
   * after a long external pause where the simulation history should be
   * discarded rather than caught up.
   *
   * Called from a listener of `OnTick`, the frame ends with that tick, which does not count, and
   * `OnRender` goes out with an `alpha`, `tickTime` and `tickNo` of `0`.
   *
   * Does nothing once {@link dispose} has run: a disposed loop keeps the
   * values it was left with.
   */
  reset(): void {
    if (this.#disposed) return;

    this.#resets += 1;
    this.#accumulator = 0;
    this.#tickTime = 0;
    this.#tickNo = 0;
    this.#alpha = 0;
  }

  /**
   * Stop the loop and let the `Display` go. The `Display` is handed to the constructor and
   * belongs to the caller: it is not disposed, and it is left holding exactly the
   * subscriptions it carried before this loop was built.
   *
   * Afterwards `isDisposed` is `true` and no further `OnTick` or `OnRender` is emitted — a
   * handler subscribed through {@link onTick} or {@link onRender} after this call is never
   * reached. Called from a listener of `OnTick`, the running tick does not count and the frame
   * sends nothing more. `display`, `tickTime`, `tickNo` and `alpha` keep the values the loop was left
   * with; nothing behind them was released. {@link reset} and a further `dispose()` do
   * nothing. `fps` and `maxStepsPerFrame` stay writable and keep their values until someone
   * writes them: a write the setter accepts lands, one it refuses throws as on a live loop,
   * `fps` recomputes `fixedDelta` with an accepted one, and no tick ever reads either one again.
   */
  dispose(): void {
    if (this.#disposed) return;
    this.#disposed = true;
    off(this.display, OnDisplayRenderFrame, this);
    this.#unsubscribeFromDisplayDispose();
    off(this);
  }

  /**
   * Subscribes `handler` to every simulation tick. Returns the function that takes it off again.
   */
  readonly onTick = (handler: (props: FixedFrameLoopTickProps) => unknown): UnsubscribeFunc => on(this, OnTick, handler);

  /**
   * Subscribes `handler` to every render frame of the loop. Returns the function that takes it off
   * again.
   */
  readonly onRender = (handler: (props: FixedFrameLoopRenderProps) => unknown): UnsubscribeFunc => on(this, OnRender, handler);
}
