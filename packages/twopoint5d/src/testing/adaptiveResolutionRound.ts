import {eventize} from '@spearwolf/eventize';
import {expect} from 'vitest';

import {AdaptiveResolution} from '../display/AdaptiveResolution.js';
import type {Display} from '../display/Display.js';
import {FramePacer} from '../display/FramePacer.js';
import {linkPacer} from '../display/pacedDisplays.js';
import type {DisplayEventProps} from '../display/types.js';

export const CALLS = 1000;

// a whole number: a round hands its calls no fraction it works out (AGENTS.md)
export const GPU_MS = 10;
// answers synchronously, so the measurement and the window it fills fall inside the round; the
// controller only calls then() on what the end() of a GPUTimer answers
type Timing = {delta: number} | null;
const GPU_TIMING: Timing = {delta: GPU_MS};
// biome-ignore lint/suspicious/noThenProperty: a stand-in for the promise the end() of a GPUTimer answers
export const measurement = {then: (onFulfilled: (timing: Timing) => void) => onFulfilled(GPU_TIMING)};
// a renderer that draws and resolves no time: three answers null where it cannot read a query back
// biome-ignore lint/suspicious/noThenProperty: a stand-in for the promise the end() of a GPUTimer answers
export const noMeasurement = {then: (onFulfilled: (timing: Timing) => void) => onFulfilled(null)};
const TIMER = {};

/**
 * A controller on a display double that answers what the controller reads in a frame, and a
 * round of {@link CALLS} frames of the frame loop: every frame a new one, at the pace of 60 frames
 * per second. With `paced`, a `FramePacer` linked to the display stands for a director that draws
 * on demand: it is asked before every frame and draws every second one, the stride of a steady
 * animation, so the controller reads what it drew in every frame. The renderer counts
 * `info.render.calls` up in every frame that draws, as three does.
 *
 * The spec catches the two listeners of `OnDisplayRenderFrame` through a `vi.mock` of
 * `@spearwolf/eventize` of its own, which pushes them onto `frameListeners`; the round calls the
 * last two directly, the one that begins the timer of the GPU and the one that judges the frame.
 */
export const makeAdaptiveResolutionRound = (
  frameListeners: readonly ((props: DisplayEventProps) => void)[],
  timestamps: boolean,
  answer: typeof measurement | typeof noMeasurement = measurement,
  paced = false,
) => {
  const frameLoop = {frameNo: 0, longestRafInterval: 1000 / 60};
  const info = {render: {calls: 0}};
  const display = eventize({
    renderer: {
      backend: {hasTimestamp: timestamps, beginTimer: () => TIMER, endTimer: () => answer},
      info,
    },
    resolutionScale: 1,
    pixelZoom: 0,
    isDisposed: false,
    isRunning: true,
    frameLoop,
    pixelRatioAt: () => 1,
  }) as unknown as Display;
  const adaptive = new AdaptiveResolution(display);
  expect(frameListeners.length, 'the listeners of the frame').toBeGreaterThanOrEqual(2);
  const onFrameBegins = frameListeners.at(-2)!;
  const onFrame = frameListeners.at(-1)!;
  // one props object for every frame, counting frameNo as a display does
  const props = {rawDeltaTime: 1 / 60, deltaTime: 1 / 60, frameNo: 0} as DisplayEventProps;
  const pacer = paced ? new FramePacer({onRenderFrame: () => () => {}}) : undefined;
  if (pacer !== undefined) linkPacer(display, pacer);
  const round = () => {
    for (let i = 0; i < CALLS; i++) {
      frameLoop.frameNo += 1;
      props.frameNo += 1;
      pacer?.shouldDraw(props, i % 2 === 0);
      onFrameBegins(props);
      // the listeners that draw the frame come between the two of the controller
      if (pacer === undefined || i % 2 === 0) info.render.calls += 1;
      onFrame(props);
    }
  };
  return {adaptive, round};
};
