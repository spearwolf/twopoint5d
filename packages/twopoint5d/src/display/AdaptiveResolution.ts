import {on, once, Priority, type UnsubscribeFunc} from '@spearwolf/eventize';
import {GPUTimer} from 'three/webgpu';
import {OnDisplayDispose, OnDisplayRenderFrame, OnDisplayResize, OnDisplayRestart, OnDisplayStart} from '../events.js';
import {assertPositiveFinite} from '../utils/assertPositiveFinite.js';
import {isPositiveFinite} from '../utils/isPositiveFinite.js';
import type {Display} from './Display.js';
import type {FramePacer} from './FramePacer.js';
import {pacedFrameOf} from './pacedDisplays.js';
import type {DisplayEventProps} from './types.js';

export interface AdaptiveResolutionOptions {
  /**
   * The frames per second the display is to hold, `60` by default — or the `maxFps` of the
   * display where that is lower, when the display builds the controller itself. A finite number
   * above 0; anything else makes the constructor throw a `RangeError`.
   */
  targetFps?: number;

  /**
   * The lowest {@link Display.resolutionScale} the controller goes down to, `0.5` by default: a
   * quarter of the pixels. A finite number above 0, else the constructor throws a `RangeError`.
   * Rounded up to a step of an eighth, at least one eighth, at most
   * {@link AdaptiveResolutionOptions.maxScale}.
   */
  minScale?: number;

  /**
   * The highest {@link Display.resolutionScale} the controller goes up to, `1` by default. A
   * finite number above 0, else the constructor throws a `RangeError`. Rounded down to a step of
   * an eighth, at least one eighth. Above `1` the controller goes
   * beyond {@link Display.maxPixelRatio}, within {@link Display.maxPixels}: a step that the budget
   * holds to the same pixel ratio is skipped.
   */
  maxScale?: number;
}

/**
 * How the controller tells a frame that costs too much: by the time the GPU spent on it, or —
 * where the renderer measures no GPU time — by the frames that came later than the target allows.
 */
export type AdaptiveResolutionMethod = 'gpu-time' | 'frame-pacing';

// The scale moves in eighths: a step down from 1 shades 23 % fewer pixels, and the ratio ladder of
// the display rounds to an eighth as well
const SCALE_STEP = 1 / 8;

// The frames after a start, a restart and every resize — one of the controller's own included —
// that count for nothing: shaders compile, and the render targets are built anew at the new size
const SETTLE_FRAMES = 30;

// gpu-time: a window of this many measured frames is judged by its median, which a single spike
// does not move. The GPU may take this share of the frame interval
const GPU_WINDOW = 12;
const GPU_HEADROOM = 0.8;
// one step up, where the time of the window scaled by the pixels of the next step stays below this
// share of the budget, in this many windows in a row
const GPU_STEP_UP_SHARE = 0.9;
const GPU_STEP_UP_WINDOWS = 3;
// a step up that the next window takes back doubles the windows the next one waits for, up to
// about as many measured frames as frame-pacing waits at most
const GPU_MAX_STEP_UP_WINDOWS = 300;
// a window far above the budget goes down two steps at once
const GPU_STEEP_DOWN_FACTOR = 1.5;
// a renderer that has measured nothing for this many frames measures nothing: frame pacing
const GPU_SILENT_FRAMES = 60;

// frame-pacing: a frame is late beyond this factor of the frame interval, and a window of this
// many frames with this many late ones goes down a step
const PACING_WINDOW = 30;
const PACING_LATE_FACTOR = 1.5;
const PACING_LATE_FRAMES = 3;
// a descent has gained where the mean interval of the animation frames of a window falls below
// this share of the one that began it
const PACING_GAIN_SHARE = 0.9;
// Frame pacing shows no headroom, so the controller tries a step up after this many clean frames,
// and keeps it if the next two windows stay clean; a failed try doubles the wait, up to the maximum
const PACING_PROBE_FRAMES = 180;
const PACING_MAX_PROBE_FRAMES = 3600;
const PACING_PROBE_WINDOWS = 2;

// the median of a full window, sorted in place: the samples of a judged window are done with.
// A typed array sorts its numbers without a compare function
const medianOfWindow = (values: Float64Array): number => {
  values.sort();
  const mid = values.length >> 1;
  return values.length % 2 === 1 ? values[mid]! : (values[mid - 1]! + values[mid]!) / 2;
};

// what the controller reads off the backend of three to know whether it measures GPU time
interface TimestampBackend {
  hasTimestamp?: boolean;
}

// what a GPUTimer of three answers: null where the backend could not read its queries back
type GpuTiming = Awaited<ReturnType<GPUTimer['end']>>;

// the controller that holds a display: one at a time, from its constructor to its dispose() or the
// dispose of the display
const controllers = new WeakMap<Display, AdaptiveResolution>();

/**
 * The controller that holds `display`, `undefined` while none does — what
 * {@link Display.adaptiveResolution} answers.
 *
 * @internal
 */
export function adaptiveResolutionOf(display: Display): AdaptiveResolution | undefined {
  return controllers.get(display);
}

/**
 * Holds the frame rate of a {@link Display} by its {@link Display.resolutionScale}: down a step
 * where a frame costs more than the target allows, up a step where there is room for the pixels
 * of it. `new Display(canvas, {adaptiveResolution: true})` builds one, with the defaults.
 *
 * The cost of a frame is read in one of two ways, see {@link AdaptiveResolution.method}:
 *
 * - **`gpu-time`** — the time the GPU spent on the frame, through the timestamp queries of three
 *   (`timestamp-query` under WebGPU, `EXT_disjoint_timer_query_webgl2` under WebGL 2), on every
 *   renderer whose device has them. A `GPUTimer` runs from the first listener of
 *   `OnDisplayRenderFrame` to the last, so a draw outside of them is not measured, and one
 *   measurement at a time is in flight. While the controller holds still, is disabled or disposed,
 *   the renderer measures nothing. The GPU may take 80 % of the frame interval; a step up is taken
 *   where the time, scaled by the pixels the display would draw at that step, stays below 90 % of
 *   that, three windows in a row. A step up that the next window takes back makes the next one
 *   wait twice as many windows, up to 300.
 * - **`frame-pacing`** — the frames that come late, where the renderer measures no GPU time, read
 *   off the intervals between the animation frames of the page: a frame that `maxFps` holds back
 *   is not late. It cannot tell the GPU from the CPU — a load of the CPU that holds every frame to
 *   the same slower pace leads back as a 30 Hz screen does, one that comes and goes keeps the
 *   scale down —, and a frame on time shows no headroom: the controller tries a step up after
 *   three clean seconds and goes back where it fails, waiting twice as long before the next try.
 *   A frame is late where it comes more than half a frame interval after the pace the page
 *   reaches — 1.5 frame intervals while that pace is the target. Where a descent down to
 *   {@link AdaptiveResolution.minScale} brought frames that came at a steady pace no sooner — a
 *   `requestAnimationFrame` that a power-saving mode or a 30 Hz screen holds to 30 frames — the
 *   pixels are not what holds the frame rate: the controller goes back to the scale the descent
 *   began at and measures against that pace from then on. It takes that one descent, and the
 *   return, to find out: with the default scales four steps of 60 frames each — 30 that settle
 *   and a window of 30 —, 240 frames at a lower resolution, eight seconds at 30 frames per
 *   second. Once the frames come sooner again, the target counts again.
 *
 * A frame without a render call of the renderer has no GPU time. A renderer that has timestamp
 * queries but draws nothing in the listeners of the frame or resolves no GPU
 * time for 60 frames in a row takes the controller over to `frame-pacing`, after it has measured
 * as well, and only the measurement of a frame that drew brings it back to `gpu-time`.
 *
 * On a display a {@link FramePacer} paces — one built on the display, or the pacer of a
 * `StageDirector` that draws on demand — the controller judges only the frames that drew: a
 * skipped frame counts toward no window and resets none, `gpu-time` samples every drawn frame,
 * and `frame-pacing` reads the pace only of a frame drawn right after a drawn one, since the
 * interval before the first draw after a skip is the length of a silence. A display without a
 * pacer is judged in every frame.
 *
 * A step is an eighth of the scale, between {@link AdaptiveResolution.minScale} and
 * {@link AdaptiveResolution.maxScale}. A step that leaves the pixel ratio of the display as it is
 * — under {@link Display.maxPixels}, or through the rounding of the ratio to an eighth — is
 * skipped: for every ratio the controller sets the highest scale that draws at it. Every resize,
 * a start and a restart let 30 frames pass before the controller judges again: three builds
 * render targets and shaders anew in them. While {@link Display.pixelZoom} is above `0` the scale
 * does not apply and the controller holds still — pixel art keeps its size. A measurement of the
 * GPU time still in flight when the controller is disabled, or when the display goes over to a
 * pixel zoom, is dropped.
 *
 * A display carries one controller at a time: `new AdaptiveResolution(display)` throws on a display
 * another controller holds, enabled or not, and on a disposed display.
 * {@link Display.adaptiveResolution} names the controller that holds the display. The controller
 * lets go of the display with {@link AdaptiveResolution.dispose}, and when the display is
 * disposed; after that its options, {@link AdaptiveResolution.display} and
 * {@link AdaptiveResolution.scale} keep their values, {@link AdaptiveResolution.method} and
 * {@link AdaptiveResolution.gpuTime} answer `undefined`, and {@link AdaptiveResolution.isDisposed}
 * answers `true`.
 */
export class AdaptiveResolution {
  readonly display: Display;
  readonly targetFps: number;
  readonly minScale: number;
  readonly maxScale: number;

  // the scales of the steps, from maxScale down to minScale
  readonly #levels: number[];
  #level = 0;

  #enabled = true;
  #disposed = false;
  // the scale the display had when the controller took over last, given back when it lets go;
  // every takeover sets it
  #scaleBefore = 1;
  #unsubscribe: UnsubscribeFunc[];

  #method?: AdaptiveResolutionMethod;
  #settleFrames = SETTLE_FRAMES;
  // a measurement that started before the last reset belongs to frames that count for nothing
  #epoch = 0;

  // the measurements of the window that runs, in an array that is kept, as the intervals of
  // frame-pacing are: a frame allocates nothing
  readonly #gpuSamples = new Float64Array(GPU_WINDOW);
  #gpuSampleCount = 0;
  #gpuTime?: number;
  // the timer of the renderer of the display, and whether it runs: from the first listener of a
  // frame to the controller's own, the last
  #gpuTimer?: GPUTimer;
  #gpuTiming = false;
  #gpuResolving = false;
  // the epoch the measurement in flight started in; one at a time is in flight
  #gpuResolvingEpoch = 0;
  #gpuSilentFrames = 0;
  // the render calls of the renderer when the timer began: a frame that adds none has no GPU time
  #gpuRenderCalls = 0;
  #gpuGoodWindows = 0;
  #gpuStepUpWindows = GPU_STEP_UP_WINDOWS;
  // a step up whose window is still to come: that window tells whether it held
  #gpuStepUpPending = false;

  #pacingFrames = 0;
  #pacingLateFrames = 0;
  #pacingCleanFrames = 0;
  #pacingProbeFrames = PACING_PROBE_FRAMES;
  #pacingProbeWindows = 0;
  // the interval of the animation frames the page reaches; the target until a descent finds a
  // slower one
  #pacingCadenceMs: number;
  // the intervals of the window that runs, in an array that is kept: a frame allocates nothing
  readonly #pacingIntervals = new Float64Array(PACING_WINDOW);
  #pacingIntervalSum = 0;
  // a descent over late windows, one step a window: the level it began at (-1 while none runs),
  // the mean interval of its first window, whether that window came at a steady pace, and whether
  // a window since has come sooner
  #pacingDescentFrom = -1;
  #pacingDescentMs = 0;
  #pacingDescentSteady = false;
  #pacingDescentGained = false;
  // the frame of the frame loop the controller read last
  #loopFrameNo = -1;
  // The interval between the animation frames of the page before the frame being judged. A field,
  // not a return value or an argument: V8 boxes a fraction it hands across a call it does not
  // inline, and writes a number field in place
  #pacingRafMs = 0;

  /**
   * Takes over the {@link Display.resolutionScale} of `display`, at the highest step at or below
   * the scale it has.
   *
   * @throws when `display` is disposed, and when another controller holds it that is not
   * disposed, enabled or not. The message names the class and the state; no controller comes into
   * being, and the display keeps its scale and its listeners.
   * @throws {RangeError} for a `targetFps`, `minScale` or `maxScale` that is given and no finite
   * number above 0, with the display left as it was in the same way.
   */
  constructor(display: Display, options?: AdaptiveResolutionOptions) {
    // before anything is written: a controller that cannot hold the display never comes into
    // being, and the display keeps its scale and its listeners
    if (display.isDisposed) {
      throw new Error(
        'AdaptiveResolution: the display handed to the constructor has been disposed and sends no more ' +
          'render frames to judge. Build the controller while the display is alive, or hand it a live display.',
      );
    }
    if (controllers.has(display)) {
      throw new Error(
        'AdaptiveResolution: the display handed to the constructor is held by another controller, which ' +
          'sets its resolutionScale as well. dispose() that one first — it is display.adaptiveResolution — ' +
          'or keep it and set its enabled.',
      );
    }

    // the options as well, before anything is written; undefined and null are the defaults
    const targetFps = assertPositiveFinite(options?.targetFps ?? 60, 'new AdaptiveResolution()', 'targetFps');
    const minScale = assertPositiveFinite(options?.minScale ?? 0.5, 'new AdaptiveResolution()', 'minScale');
    const maxScale = assertPositiveFinite(options?.maxScale ?? 1, 'new AdaptiveResolution()', 'maxScale');

    this.display = display;
    this.targetFps = targetFps;
    this.#pacingCadenceMs = 1000 / this.targetFps;

    this.maxScale = Math.max(SCALE_STEP, Math.floor(maxScale / SCALE_STEP + 1e-6) * SCALE_STEP);
    this.minScale = Math.min(this.maxScale, Math.max(SCALE_STEP, Math.ceil(minScale / SCALE_STEP - 1e-6) * SCALE_STEP));

    this.#levels = [];
    for (let scale = this.maxScale; scale >= this.minScale - 1e-6; scale -= SCALE_STEP) {
      this.#levels.push(scale);
    }

    this.#takeOverScale();

    this.#unsubscribe = [
      // before the listeners that draw the frame: the timer runs over all of them
      on(display, OnDisplayRenderFrame, Priority.Max, this.#beginGpuTimer),
      // after the listeners that draw the frame: its measurement is in by then
      on(display, OnDisplayRenderFrame, Priority.Low, this.#onRenderFrame),
      on(display, [OnDisplayResize, OnDisplayStart, OnDisplayRestart], this.#settle),
      // the display takes every listener off with its dispose; the controller holds still from then
      once(display, OnDisplayDispose, () => this.#letGo()),
    ];
    controllers.set(display, this);
  }

  /**
   * The {@link Display.resolutionScale} the controller has set, one of its steps. After
   * {@link AdaptiveResolution.dispose}, and once the display is disposed, the step it set last.
   */
  get scale(): number {
    return this.#levels[this.#level]!;
  }

  /**
   * How the controller reads the cost of a frame, set in the first frame it runs in — the frames
   * that settle after a start count, a frame it holds still in, disabled or under a
   * {@link Display.pixelZoom}, does not. `undefined` until then, after
   * {@link AdaptiveResolution.dispose}, and once the display is disposed.
   *
   * A renderer that measures GPU time starts on `gpu-time`. A frame without a render call of the
   * renderer has no GPU time. A renderer that
   * draws nothing or resolves no GPU time for 60 frames in a row — a loading screen that draws
   * nothing — takes the controller over to `frame-pacing`, after it has measured as well, and the
   * controller goes on asking it for the GPU time: only the measurement of a frame that drew
   * brings it back to `gpu-time`. Both changes let 30 frames settle before the controller judges
   * again.
   */
  get method(): AdaptiveResolutionMethod | undefined {
    return this.#disposed ? undefined : this.#method;
  }

  /**
   * The median of the GPU time of the frames the controller judged last, in milliseconds;
   * `undefined` until a window is through, under `frame-pacing`, after
   * {@link AdaptiveResolution.dispose}, and once the display is disposed.
   */
  get gpuTime(): number | undefined {
    return this.#disposed ? undefined : this.#gpuTime;
  }

  /**
   * `true` by default. `false` holds the controller still, drops a measurement still in flight
   * and gives the display back the {@link Display.resolutionScale} it had when the controller took
   * over last — `1` where that was no positive finite number, which the display counts as `1`;
   * `true` takes over again from the scale the display has then, counting the windows toward the next
   * step up from 0 while the pace it found and the waits it doubled stay. After
   * {@link AdaptiveResolution.dispose}, and once the display is disposed, it keeps its value and a
   * write does nothing.
   */
  get enabled(): boolean {
    return this.#enabled;
  }

  set enabled(enabled: boolean) {
    if (this.#disposed || enabled === this.#enabled) return;
    this.#enabled = enabled;
    if (enabled) {
      this.#takeOverScale();
      this.#settle();
    } else {
      // a measurement in flight belongs to the controller that held the display, not to the scale
      // it gives back
      this.#settle();
      this.display.resolutionScale = this.#scaleBefore;
    }
  }

  /**
   * `true` after {@link AdaptiveResolution.dispose}, and once the display is disposed: the
   * controller lets go of it then.
   */
  get isDisposed(): boolean {
    return this.#disposed;
  }

  /**
   * Lets go of the display, and gives it back the {@link Display.resolutionScale} it had when the
   * controller took over last — `1` where that was no positive finite number, which the display
   * counts as `1`. Safe to call twice.
   */
  dispose(): void {
    if (this.#disposed) return;
    this.#letGo();
    if (this.#enabled) this.display.resolutionScale = this.#scaleBefore;
  }

  #letGo(): void {
    this.#disposed = true;
    // disposed by a listener of the frame: the controller's own does not come any more
    void this.#endGpuTimer();
    for (const unsubscribe of this.#unsubscribe) unsubscribe();
    this.#unsubscribe = [];
    if (controllers.get(this.display) === this) controllers.delete(this.display);
  }

  // The highest step at or below the scale the display has — one that is no positive finite
  // number counts as 1, as it does for the display. A takeover starts every try afresh
  #takeOverScale(): void {
    const scale = isPositiveFinite(this.display.resolutionScale) ? this.display.resolutionScale : 1;
    this.#scaleBefore = scale;
    this.#resetTries();
    const level = this.#levels.findIndex((step) => step <= scale + 1e-6);
    this.#setLevel(level === -1 ? this.#levels.length - 1 : level);
  }

  // Every try starts afresh — a descent, a step up and the windows counted toward the next one —,
  // and what the tries have taught stays: the pace a descent found and the waits that failed steps
  // up doubled
  #resetTries(): void {
    this.#pacingDescentFrom = -1;
    this.#gpuStepUpPending = false;
    this.#gpuGoodWindows = 0;
    this.#pacingCleanFrames = 0;
    this.#pacingProbeWindows = 0;
  }

  #setLevel(level: number): void {
    this.#level = Math.min(this.#levels.length - 1, Math.max(0, level));
    // a display measures in the next frame once its scale changes, and the resize lets the
    // controller settle
    this.display.resolutionScale = this.#levels[this.#level]!;
  }

  // the pixel ratio the display draws at on a level
  #ratioAt(level: number): number {
    return this.display.pixelRatioAt(this.#levels[level]!);
  }

  // the first level below whose ratio differs from the one of `level`; `level` where none does
  #levelBelow(level: number): number {
    const ratio = this.#ratioAt(level);
    for (let below = level + 1; below < this.#levels.length; below++) {
      if (this.#ratioAt(below) !== ratio) return below;
    }
    return level;
  }

  // The first level above whose ratio differs from the one of `level`, and further up while the
  // next draws at that ratio too: for every ratio the controller sets the highest scale that draws
  // at it. `level` where none differs
  #levelAbove(level: number): number {
    const ratio = this.#ratioAt(level);
    let above = level - 1;
    while (above >= 0 && this.#ratioAt(above) === ratio) above -= 1;
    if (above < 0) return level;
    const next = this.#ratioAt(above);
    while (above > 0 && this.#ratioAt(above - 1) === next) above -= 1;
    return above;
  }

  // A descent over many steps is not reset here: every step is a resize
  readonly #settle = (): void => {
    this.#settleFrames = SETTLE_FRAMES;
    this.#epoch += 1;
    this.#gpuSampleCount = 0;
    this.#gpuSilentFrames = 0;
    this.#pacingFrames = 0;
    this.#pacingLateFrames = 0;
    this.#pacingIntervalSum = 0;
  };

  readonly #onRenderFrame = ({rawDeltaTime, frameNo}: DisplayEventProps): void => {
    // whatever a listener of the frame has done to the controller, a timer that runs ends here
    const timing = this.#endGpuTimer();

    if (!this.#enabled || isPositiveFinite(this.display.pixelZoom)) return;

    this.#method ??= this.#tracksGpuTime() ? 'gpu-time' : 'frame-pacing';

    // every frame the controller runs in reads the frame of the frame loop, the frames that settle
    // included: a renderFrame() of one's own right after them has nothing but its own delta
    const loop = this.display.frameLoop;
    const fromLoop = loop.frameNo !== this.#loopFrameNo;
    this.#loopFrameNo = loop.frameNo;

    if (this.#settleFrames > 0) {
      this.#settleFrames -= 1;
      return;
    }

    // What a FramePacer on the display drew in this frame, by the frameNo it was asked with. A
    // frame it skipped is no sample: it neither counts toward a window nor resets one, and has no
    // GPU time to resolve. The interval before the first draw after a skip is the length of a
    // silence, not of a frame. A display without a pacer answers 'unpaced' and is judged as before
    const paced = pacedFrameOf(this.display, frameNo);
    if (paced === 'skipped') return;

    if (this.#method === 'gpu-time') {
      this.#sampleGpuTime(timing);
      return;
    }

    // a renderer that measured nothing for a while — one that drew nothing, a loading screen —
    // may measure later: the first measurement of a frame that drew brings the controller back to
    // gpu-time. A frame that drew after a skip has a GPU time as well, a steady animation's every
    // second frame
    this.#awaitGpuTime(timing);
    // the interval to the frame before belongs to a frame that drew nothing
    if (paced === 'drawn') return;
    // a frame a display renders while it is not running — paused, or not started yet — lies
    // between no two animation frames of the page and says nothing about the pace; paused, its
    // rawDeltaTime is 0
    if (this.display.isRunning) {
      // The interval between the animation frames of the page before this frame: a frame maxFps
      // held back is no late frame. A frame the frame loop of the display did not run — a
      // renderFrame() of one's own — has nothing but its own delta. Read here and handed to no
      // method: rawDeltaTime is a fraction, and V8 boxes it at every call it leaves un-inlined
      this.#pacingRafMs = fromLoop && loop.longestRafInterval > 0 ? loop.longestRafInterval : rawDeltaTime * 1000;
      this.#samplePacing();
    }
  };

  #tracksGpuTime(): boolean {
    const backend = (this.display.renderer as {backend?: TimestampBackend} | undefined)?.backend;
    // WebGPU has timestamps with the timestamp-query feature, WebGL 2 with
    // EXT_disjoint_timer_query_webgl2
    return backend?.hasTimestamp === true;
  }

  // --- gpu-time ---

  #sampleGpuTime(timing: Promise<GpuTiming> | undefined): void {
    this.#awaitGpuTime(timing);

    this.#gpuSilentFrames += 1;
    if (this.#gpuSilentFrames > GPU_SILENT_FRAMES) {
      this.#method = 'frame-pacing';
      this.#gpuTime = undefined;
      this.#resetTries();
      this.#settle();
    }
  }

  // starts the timer ahead of the listeners that draw the frame, one measurement in flight at a time
  readonly #beginGpuTimer = (): void => {
    if (
      // a renderFrame() inside a frame: the timer of the outer one runs
      this.#gpuTiming ||
      this.#gpuResolving ||
      !this.#enabled ||
      this.#settleFrames > 0 ||
      isPositiveFinite(this.display.pixelZoom) ||
      !this.#tracksGpuTime()
    ) {
      return;
    }
    const renderer = this.display.renderer!;
    if (this.#gpuTimer?.renderer !== renderer) this.#gpuTimer = new GPUTimer(renderer);
    this.#gpuTimer.begin();
    this.#gpuTiming = true;
    this.#gpuRenderCalls = renderer.info.render.calls;
    this.#gpuResolvingEpoch = this.#epoch;
  };

  // Ends a timer that runs, and answers its measurement where the renderer has drawn since it began.
  // The one of a frame that drew nothing is let go of without a wait for it: in flight, it would keep
  // the next frame, one that draws, from being measured
  #endGpuTimer(): Promise<GpuTiming> | undefined {
    if (!this.#gpuTiming) return undefined;
    this.#gpuTiming = false;
    const timer = this.#gpuTimer!;
    const timing = timer.end();
    return timer.renderer.info.render.calls === this.#gpuRenderCalls ? undefined : timing;
  }

  #awaitGpuTime(timing: Promise<GpuTiming> | undefined): void {
    if (timing === undefined) return;
    this.#gpuResolving = true;
    timing.then(this.#onGpuTime, this.#onGpuTimeFailed);
  }

  // the handlers of a measurement, built once: a measurement allocates no closure
  readonly #onGpuTime = (timing: GpuTiming): void => {
    this.#gpuResolving = false;
    const ms = timing?.delta;
    // what holds #onRenderFrame still drops a measurement that comes in after it
    if (
      this.#disposed ||
      !this.#enabled ||
      isPositiveFinite(this.display.pixelZoom) ||
      this.#gpuResolvingEpoch !== this.#epoch ||
      !isPositiveFinite(ms)
    ) {
      return;
    }
    if (this.#method === 'frame-pacing') {
      // the renderer measures again: the measurement counts in no window, the frames after it settle
      this.#method = 'gpu-time';
      this.#resetTries();
      this.#settle();
      return;
    }
    this.#gpuSilentFrames = 0;
    this.#gpuSamples[this.#gpuSampleCount] = ms;
    this.#gpuSampleCount += 1;
    if (this.#gpuSampleCount >= GPU_WINDOW) this.#judgeGpuWindow();
  };

  readonly #onGpuTimeFailed = (): void => {
    this.#gpuResolving = false;
  };

  #judgeGpuWindow(): void {
    const time = medianOfWindow(this.#gpuSamples);
    this.#gpuSampleCount = 0;
    this.#gpuTime = time;

    const budget = (GPU_HEADROOM * 1000) / this.targetFps;

    if (this.#gpuStepUpPending) {
      // the first window after a step up: one that did not hold makes the next wait longer, and
      // one that holds leaves the wait as it is
      this.#gpuStepUpPending = false;
      if (time > budget) this.#gpuStepUpWindows = Math.min(this.#gpuStepUpWindows * 2, GPU_MAX_STEP_UP_WINDOWS);
    }

    if (time > budget) {
      this.#gpuGoodWindows = 0;
      const below = this.#levelBelow(this.#level);
      this.#setLevel(time > budget * GPU_STEEP_DOWN_FACTOR ? this.#levelBelow(below) : below);
      return;
    }

    const up = this.#levelAbove(this.#level);
    // the cost of a frame grows with its pixels, the square of the ratio the display draws at;
    // what does not grow with them makes the guess err on the safe side
    if (up !== this.#level && time * (this.#ratioAt(up) / this.#ratioAt(this.#level)) ** 2 < budget * GPU_STEP_UP_SHARE) {
      this.#gpuGoodWindows += 1;
      if (this.#gpuGoodWindows >= this.#gpuStepUpWindows) {
        this.#gpuGoodWindows = 0;
        this.#gpuStepUpPending = true;
        this.#setLevel(up);
      }
    } else {
      this.#gpuGoodWindows = 0;
    }
  }

  // --- frame-pacing ---

  #samplePacing(): void {
    const rafMs = this.#pacingRafMs;
    const targetMs = 1000 / this.targetFps;
    // late is half a target interval behind the pace the page reaches: a frame that missed one
    // animation frame of a page at the target, or of a page at a slower pace
    const lateMarginMs = (PACING_LATE_FACTOR - 1) * targetMs;

    this.#pacingIntervals[this.#pacingFrames] = rafMs;
    this.#pacingIntervalSum += rafMs;
    this.#pacingFrames += 1;
    if (rafMs > this.#pacingCadenceMs + lateMarginMs) this.#pacingLateFrames += 1;
    if (this.#pacingFrames < PACING_WINDOW) return;

    const late = this.#pacingLateFrames >= PACING_LATE_FRAMES;
    const meanMs = this.#pacingIntervalSum / PACING_WINDOW;
    // the frames of the window came at one pace; one or two outliers — a collection of the
    // garbage — do not count against it
    let outliers = 0;
    for (let i = 0; i < PACING_WINDOW; i++) {
      if (this.#pacingIntervals[i]! > meanMs + lateMarginMs) outliers += 1;
    }
    const steady = outliers < PACING_LATE_FRAMES;
    this.#pacingFrames = 0;
    this.#pacingLateFrames = 0;
    this.#pacingIntervalSum = 0;

    if (this.#pacingProbeWindows > 0) {
      if (late) {
        // the step up did not hold: back down, and wait longer before the next try
        this.#pacingProbeWindows = 0;
        this.#pacingCleanFrames = 0;
        this.#pacingProbeFrames = Math.min(this.#pacingProbeFrames * 2, PACING_MAX_PROBE_FRAMES);
        this.#setLevel(this.#levelBelow(this.#level));
      } else {
        this.#pacingProbeWindows -= 1;
      }
      return;
    }

    if (late) {
      this.#pacingCleanFrames = 0;
      if (this.#pacingDescentFrom === -1) {
        this.#pacingDescentFrom = this.#level;
        this.#pacingDescentMs = meanMs;
        this.#pacingDescentSteady = steady;
        this.#pacingDescentGained = false;
      } else if (meanMs < this.#pacingDescentMs * PACING_GAIN_SHARE) {
        this.#pacingDescentGained = true;
      }

      const below = this.#levelBelow(this.#level);
      if (below !== this.#level) {
        this.#setLevel(below);
        return;
      }

      // At the bottom. A descent over steps that brought frames of a steady pace no sooner shows
      // that the pixels do not hold the frame rate — a requestAnimationFrame held to 30 Hz, a
      // 30 Hz panel, a load of the CPU that holds every frame to the same slower pace: back where
      // it began, and the pace it found is the one to measure against. A pace without that
      // steadiness — a load that comes and goes — stays down here: minScale is how far that goes
      if (this.#pacingDescentFrom !== this.#level && !this.#pacingDescentGained && this.#pacingDescentSteady) {
        this.#pacingCadenceMs = Math.max(targetMs, this.#pacingDescentMs);
        const from = this.#pacingDescentFrom;
        this.#pacingDescentFrom = -1;
        this.#setLevel(from);
      }
      return;
    }

    this.#pacingDescentFrom = -1;
    // frames that come sooner than the pace found are what the page reaches now; the target
    // counts again once they reach it
    if (meanMs < this.#pacingCadenceMs) this.#pacingCadenceMs = Math.max(targetMs, meanMs);

    this.#pacingCleanFrames += PACING_WINDOW;
    if (this.#pacingCleanFrames >= this.#pacingProbeFrames) {
      const up = this.#levelAbove(this.#level);
      if (up !== this.#level) {
        this.#pacingCleanFrames = 0;
        this.#pacingProbeWindows = PACING_PROBE_WINDOWS;
        this.#setLevel(up);
      }
    }
  }
}
