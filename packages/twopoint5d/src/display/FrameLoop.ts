import {type EventizedObject, emitStrict, eventize, off, on, type UnsubscribeFunc} from '@spearwolf/eventize';
import {assertFiniteAtLeast} from '../utils/assertFiniteAtLeast.js';

interface ISetAnimationLoop {
  // `null` is how three.js stops the loop again, and `stop()` below uses it. three's
  // setAnimationLoop() is async: it waits for renderer.init() and rejects with its error. The
  // return type stays `unknown`, because `unknown | Promise<unknown>` collapses into `unknown`
  setAnimationLoop(callback: ((now: number) => unknown) | null): unknown;
}

const OnRAF = Symbol.for('twopoint5d:FrameLoop.OnRAF');
const OnFrame = Symbol.for('twopoint5d:FrameLoop.OnFrame');

const MEASURE_FPS_AFTER_NTH_FRAME = 30;

// what #reportedLoopError holds before a failure has been reported: a promise may reject with
// undefined, and that one is reported as well
const NO_LOOP_ERROR = Symbol('no loop error');
const MEASURE_COLLECTION_SIZE = 10;

// WebKit hands out rAF timestamps in whole milliseconds, so a frame may come up to 1 ms ahead of
// its slot on the maxFps grid
const EMIT_TOLERANCE_MS = 1.1;

// `let`, because a WeakMap cannot be emptied — only replaced. See FrameLoop.resetRAF().
let rafUniqueInstances: WeakMap<object, RAF> = new WeakMap();
let rafUniqueInstance: RAF | null = null;

// biome-ignore lint/correctness/noUnusedVariables: merges into the class RAF below
interface RAF extends EventizedObject {}

class RAF {
  static get(renderer?: ISetAnimationLoop): RAF {
    if (renderer != null) {
      let raf = rafUniqueInstances.get(renderer);
      if (raf == null) {
        raf = new RAF(renderer);
        rafUniqueInstances.set(renderer, raf);
      }
      return raf;
    }
    if (rafUniqueInstance == null) {
      rafUniqueInstance = new RAF();
    }
    return rafUniqueInstance;
  }

  #rafID = 0;

  // The driver runs exactly as long as somebody drives it: a rAF chain nobody listens to keeps
  // the page awake and measures fps into the void.
  #loops = new Map<FrameLoop, UnsubscribeFunc>();

  // Set whenever the driver picks its work back up. The first tick after that has no previous
  // timestamp to measure against, so it anchors the window instead of producing a sample.
  #needsMeasureAnchor = true;

  #frameNo = 0;

  #measureOnFrame = 0;
  #measureTimeBegin = 0;

  #measuredFps = 0;
  #measuredFpsCollection: number[] = [];

  // three answers every setAnimationLoop() after a failed init with the same rejected promise,
  // the null of stop() included; one failure is reported once
  #reportedLoopError: unknown = NO_LOOP_ERROR;

  readonly #renderer?: ISetAnimationLoop;

  constructor(renderer?: ISetAnimationLoop) {
    this.#renderer = renderer;
    eventize(this);
  }

  attach(loop: FrameLoop, onRAF: (now: number, frameNo: number, measuredFps: number) => void): void {
    if (this.#loops.has(loop)) return;

    this.#loops.set(loop, on(this, OnRAF, onRAF));

    this.start();
  }

  detach(loop: FrameLoop): void {
    const unsubscribe = this.#loops.get(loop);
    if (unsubscribe == null) return;

    this.#loops.delete(loop);
    unsubscribe();

    if (this.#loops.size === 0) {
      this.stop();
    }
  }

  readonly #onAnimationFrame = (now: number) => {
    if (this.#renderer == null) {
      this.#rafID = requestAnimationFrame(this.#onAnimationFrame);
    }

    // three runs the first tick of its animation loop right away as the loop starts, without a
    // timestamp — after whoever stopped the loop has started it again, and at the end of an XR
    // session. A tick without one measures nothing and reaches no FrameLoop
    if (!Number.isFinite(now)) return;

    this.#measureFps(now);

    ++this.#frameNo;

    // every loop gets the frame, also behind one whose target throws; the next frame is asked for
    // already — three asks before it calls back, the rAF path at the top
    emitStrict(this, OnRAF, now, this.#frameNo, this.#measuredFps);
  };

  start() {
    if (this.#rafID !== 0) return;
    if (this.#renderer) {
      this.#handleLoopResult(this.#renderer.setAnimationLoop(this.#onAnimationFrame));
      this.#rafID = 1; // Using 1 to indicate that the renderer is set
    } else {
      this.#rafID = requestAnimationFrame(this.#onAnimationFrame);
    }
  }

  stop() {
    // an already halted driver has nothing to hand back, and cancelAnimationFrame(0) needs a
    // global that a bare node process does not have
    if (this.#rafID === 0) return;

    if (this.#renderer) {
      this.#handleLoopResult(this.#renderer.setAnimationLoop(null));
    } else {
      cancelAnimationFrame(this.#rafID);
    }
    this.#rafID = 0;
    // the anchor and the samples are one state: a window that has to be anchored again has no
    // samples to average, or the first fresh sample would be mixed with the rate from before
    this.#needsMeasureAnchor = true;
    this.#measuredFpsCollection.length = 0;
  }

  // A renderer whose init fails rejects the promise of its setAnimationLoop(); left alone that
  // is an unhandled rejection without a word about the loop that asked for frames
  #handleLoopResult(result: unknown): void {
    if (result == null || typeof (result as {then?: unknown}).then !== 'function') return;
    (result as PromiseLike<unknown>).then(undefined, (error: unknown) => {
      if (error === this.#reportedLoopError) return;
      this.#reportedLoopError = error;
      // biome-ignore lint/suspicious/noConsole: no caller is left to hand the error to
      console.error('FrameLoop: the renderer could not run its animation loop', error);
    });
  }

  #measureFps(now: number) {
    if (this.#needsMeasureAnchor) {
      // The tick that opens a measurement window anchors it. There is no previous timestamp to
      // measure against yet, and a window anchored at 0 — or across the span in which nobody
      // asked for a frame — reports an fps the renderer never ran at.
      this.#measureTimeBegin = now;
      this.#measureOnFrame = this.#frameNo + MEASURE_FPS_AFTER_NTH_FRAME;
      this.#needsMeasureAnchor = false;
      return;
    }
    if (this.#frameNo >= this.#measureOnFrame) {
      const measuredFps = Math.round(1000 / ((now - this.#measureTimeBegin) / MEASURE_FPS_AFTER_NTH_FRAME));
      this.#measureOnFrame = this.#frameNo + MEASURE_FPS_AFTER_NTH_FRAME;
      this.#measureTimeBegin = now;

      this.#measuredFpsCollection.push(measuredFps);

      // Trimmed before it is averaged: a collection that still carries the sample beyond the
      // window would average over one value more than the window is named for.
      while (this.#measuredFpsCollection.length > MEASURE_COLLECTION_SIZE) {
        this.#measuredFpsCollection.shift();
      }

      if (this.#measuredFpsCollection.length >= MEASURE_COLLECTION_SIZE) {
        this.#measuredFps = Math.round(
          this.#measuredFpsCollection.reduce((sum, fps) => sum + fps, 0) / this.#measuredFpsCollection.length,
        );
      } else {
        this.#measuredFps = measuredFps;
      }
    }
  }
}

export interface FrameLoop extends EventizedObject {}

/**
 * Sends {@link FrameLoop.OnFrame} to every target on it, once per animation frame — out of the
 * animation loop of the renderer handed in, or out of `requestAnimationFrame` without one —, at
 * most `maxFps` times per second. The payload carries `now`, `lastNow` and `deltaTime` in
 * seconds, `frameNo` and `measuredFps`.
 *
 * The loops share one driver per renderer and one without; a driver runs as long as a loop on it
 * has a target. A `Display` builds one for itself.
 *
 * Every target hears its frame, also behind one that throws. The errors leave the animation frame
 * after that — a single one unchanged, several as an `AggregateError` —, the browser reports them
 * on the console, and the next frame comes all the same. The same holds for the loops on one
 * driver.
 */
export class FrameLoop {
  /**
   * The name of the event every frame goes out under; a target handed to {@link start} receives
   * it through its method of this name.
   */
  static readonly OnFrame = OnFrame;

  /**
   * Drops the rAF drivers that every `FrameLoop` of this module shares, so the next
   * `FrameLoop` builds a fresh one.
   *
   * This is a testing aid. A test file that constructs several loops in one worker
   * otherwise inherits the frame counter and the fps measurement of the previous case;
   * after this call every case starts at frame zero with an unmeasured fps.
   *
   * A `FrameLoop` that is still running keeps pointing at its old driver: on the
   * renderer-less driver it stops receiving frames, because that one is stopped here;
   * on a renderer-bound driver it goes on ticking until the next `FrameLoop` built on that
   * renderer takes its frames away without a sound. Either way this belongs in a
   * teardown hook, next to nothing that is still alive.
   *
   * The drivers bound to a renderer are not stopped here: they live in a `WeakMap`,
   * which cannot be walked. They also need no stopping, because `Renderer.dispose()`
   * of three.js stops the animation loop of the renderer and drops its callback.
   *
   * The call is safe in any environment, `requestAnimationFrame` or not: without it
   * no renderer-less driver can ever have been built.
   */
  static resetRAF(): void {
    rafUniqueInstance?.stop();
    rafUniqueInstance = null;
    rafUniqueInstances = new WeakMap();
  }

  #maxFps = 0;
  #subscribers = new Set<object>();
  #lastNow?: number = undefined;

  // Rastered emit-schedule for the maxFps throttle. `0` means "no schedule
  // yet" (first tick or after setFps()); afterwards the next slot is kept
  // on a stable grid so vsync jitter cannot drift it.
  #nextEmitAt = 0;
  #emitTolerance = 0;

  #frameNo = 0;
  #now = 0;
  #deltaTime = 0;
  #measuredFps = 0;

  // every tick of the rAF driver, the ones maxFps holds back included: the longest gap between two
  // of them since the frame emitted before, and that gap as of the frame emitted last
  #lastRafNow?: number = undefined;
  #longestRafGap = 0;
  #longestRafInterval = 0;

  /**
   * The number of frames this loop has emitted — `0` before the first, one more with every frame
   * it emits; a frame `maxFps` holds back does not count.
   */
  get frameNo(): number {
    return this.#frameNo;
  }

  /**
   * The rAF timestamp of the frame this loop emitted last, in milliseconds; `0` before the first.
   * `FrameLoop.OnFrame` carries it in seconds.
   */
  get now(): number {
    return this.#now;
  }

  /**
   * The milliseconds between the last two frames this loop emitted; `0` for the first, and for
   * the first after the loop has lost its last subscriber and got one again.
   * `FrameLoop.OnFrame` carries it in seconds, and on those frames a `lastNow` equal to `now`.
   */
  get deltaTime(): number {
    return this.#deltaTime;
  }

  /**
   * The longest interval between two animation frames of the rAF driver since the frame this loop
   * emitted before, in milliseconds — equal to {@link FrameLoop.deltaTime} where `maxFps` holds no
   * frame back. `0` for the first frame, and for the first after the loop has lost its last
   * subscriber and got one again. {@link AdaptiveResolution} tells a late frame of the page by it
   * from one that `maxFps` held back.
   *
   * @internal
   */
  get longestRafInterval(): number {
    return this.#longestRafInterval;
  }

  /**
   * The frame rate the rAF driver has measured, as of the frame this loop emitted last; `0` until
   * the driver has measured its first window.
   */
  get measuredFps(): number {
    return this.#measuredFps;
  }

  /**
   * The number of targets on the loop: {@link start} adds a target that is not on it yet,
   * {@link stop} and {@link clear} take them off. Above 0 the loop takes frames from its driver.
   */
  get subscriptionCount(): number {
    return this.#subscribers.size;
  }

  readonly #raf: RAF;

  /**
   * Builds a loop on the animation loop of `renderer`, or on `requestAnimationFrame` without one,
   * that emits at most `maxFps` frames per second — every animation frame with `0`, the default.
   *
   * @throws {RangeError} for a `maxFps` that is no finite number of 0 or more, before the loop
   *   takes a driver.
   */
  // the shape is written out, so the published signature names nothing the package keeps inside
  constructor(maxFps = 0, renderer?: {setAnimationLoop(callback: ((now: number) => unknown) | null): unknown}) {
    assertFiniteAtLeast(maxFps, 'new FrameLoop()', 'maxFps', 0);
    eventize(this);
    this.#raf = RAF.get(renderer);
    this.setFps(maxFps);
  }

  /**
   * Limits the frames this loop emits to `maxFps` per second; with `0` it emits on every animation
   * frame. The schedule starts anew with the next frame.
   *
   * @throws {RangeError} for a `maxFps` that is no finite number of 0 or more — the loop keeps the
   *   limit it has.
   */
  setFps(maxFps: number): void {
    assertFiniteAtLeast(maxFps, 'FrameLoop#setFps()', 'maxFps', 0);
    this.#maxFps = maxFps;
    this.#nextEmitAt = 0;
    const interval = this.#maxFps > 0 ? 1000 / this.#maxFps : 0;
    // half the interval bounds the tolerance where maxFps is above 450; the mean rate is held by
    // the grid, not by the tolerance
    this.#emitTolerance = Math.min(Math.max(interval * 0.02, EMIT_TOLERANCE_MS), interval / 2);
  }

  /**
   * Subscribe `target` to the loop.
   *
   * A `target` that is already on the loop stays subscribed exactly once.
   *
   * @returns a function that takes `target` off the loop again — every call hands one back.
   */
  start(target: object): () => void {
    if (target != null && !this.#subscribers.has(target)) {
      this.#subscribers.add(target);

      if (this.subscriptionCount === 1) {
        this.#raf.attach(this, this.#onRAF);
      }

      // the module constant, not the static: a write over FrameLoop.OnFrame from JavaScript cannot
      // pull on() here, emit() in #onRAF and off() in stop() apart
      on(this as FrameLoop, OnFrame, target);
    }

    return () => {
      this.stop(target);
    };
  }

  /**
   * Takes `target` off the loop; a target that is not on it, `null` and `undefined` change
   * nothing. With the last target the loop lets go of its driver, and the first frame after the
   * next {@link start} has a `deltaTime` of 0 and begins the `maxFps` schedule anew.
   */
  stop(target: object): void {
    if (target == null) return;
    if (this.#subscribers.has(target)) {
      this.#subscribers.delete(target);

      off(this, OnFrame, target);

      if (this.subscriptionCount === 0) {
        this.#raf.detach(this);
        // the first frame after the loop runs again would measure the whole span in which nobody
        // asked for a frame, and the maxFps grid would still stand where it stood before it —
        // the driver starts its fps window anew for the same reason
        this.#lastNow = undefined;
        this.#nextEmitAt = 0;
        this.#lastRafNow = undefined;
        this.#longestRafGap = 0;
      }
    }
  }

  readonly #onRAF = (now: number, _frameNo: number, measuredFps: number): void => {
    // before the throttle: a tick that maxFps holds back is an animation frame of the page as well
    if (this.#lastRafNow != null) {
      const gap = now - this.#lastRafNow;
      if (gap > this.#longestRafGap) this.#longestRafGap = gap;
    }
    this.#lastRafNow = now;

    // Rastered throttle: emit when `now` reaches the next scheduled slot
    // (minus a small jitter tolerance). The schedule stays on a fixed grid
    // so individual rAF jitter cannot drift the cadence; a long pause
    // (tab hidden, GC) snaps the schedule forward instead of producing a
    // catch-up burst.
    if (this.#maxFps !== 0 && now < this.#nextEmitAt - this.#emitTolerance) {
      return;
    }

    const prevNow = this.#lastNow;
    this.#now = now;
    ++this.#frameNo;
    this.#measuredFps = measuredFps;
    this.#deltaTime = prevNow == null ? 0 : now - prevNow;
    this.#lastNow = now;
    this.#longestRafInterval = this.#longestRafGap;
    this.#longestRafGap = 0;

    if (this.#maxFps > 0) {
      const interval = 1000 / this.#maxFps;
      this.#nextEmitAt = this.#nextEmitAt === 0 ? now + interval : this.#nextEmitAt + interval;
      if (now >= this.#nextEmitAt) {
        this.#nextEmitAt = now + interval;
      }
    }

    // call FrameLoop subscribers. A new object per frame on purpose: a listener may keep the
    // props, and an object used again would change under it. Every target gets the frame, also
    // behind one that throws
    emitStrict(this, OnFrame, {
      now: now / 1000,
      lastNow: (prevNow ?? now) / 1000,
      frameNo: this.#frameNo,
      deltaTime: this.#deltaTime / 1000,
      measuredFps: this.#measuredFps,
    });
  };

  /** Takes every target off the loop, as {@link stop} does one after the other. */
  clear(): void {
    for (const target of Array.from(this.#subscribers)) {
      this.stop(target);
    }
  }
}
