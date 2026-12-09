import {emit, eventize, on} from '@spearwolf/eventize';
import {describe, expect, it, vi} from 'vitest';
import {AdaptiveResolution} from '../display/AdaptiveResolution.js';
import type {Display} from '../display/Display.js';
import {OnDisplayRenderFrame, OnDisplayResize} from '../events.js';
import {StageDirector, type StageDirectorDrawing} from './StageDirector.js';

const FRAME_MS = 1000 / 60;

// the frames after a start that count for nothing
const SETTLE = 30;

/**
 * A display double that holds to what the controller and the director read off a display: the
 * renderer without timestamps, resolutionScale, pixelZoom, the frame loop and `pixelRatioAt()`.
 * Every frame comes from the frame loop, 16.7 ms apart, and carries the display and its renderer.
 */
function makeDisplay(resolutionScale: number) {
  const renderer = {backend: {trackTimestamp: false, hasTimestamp: false}};
  const frameLoop = {frameNo: 0, longestRafInterval: 0};
  let frameNo = 0;
  const display = eventize({
    onRenderFrame(listener: (props: unknown) => unknown) {
      return on(this, OnDisplayRenderFrame, listener);
    },
    onResize(listener: (props: unknown) => unknown) {
      return on(this, OnDisplayResize, listener);
    },
    renderer,
    resolutionScale,
    pixelZoom: 0,
    isDisposed: false,
    isRunning: true,
    devicePixelRatio: 1,
    maxPixelRatio: 0,
    maxPixels: 0,
    frameLoop,
    pixelRatioAt: (scale: number) => scale,
  }) as unknown as Display;

  const frames = async (count: number) => {
    for (let i = 0; i < count; i++) {
      frameLoop.frameNo += 1;
      frameLoop.longestRafInterval = FRAME_MS;
      frameNo += 1;
      const deltaTime = FRAME_MS / 1000;
      emit(display, OnDisplayRenderFrame, {
        display,
        renderer,
        width: 320,
        height: 200,
        pixelRatio: 1,
        deltaTime,
        rawDeltaTime: deltaTime,
        frameNo,
        now: frameNo * FRAME_MS,
      });
      await Promise.resolve();
    }
  };
  return {display, frames};
}

describe('StageDirector with AdaptiveResolution', () => {
  const idleRun = async (drawing: StageDirectorDrawing) => {
    const {display, frames} = makeDisplay(0.75);
    const director = new StageDirector(display, {drawing});
    const renderTo = vi.spyOn(director, 'renderTo').mockImplementation(() => {});
    const adaptive = new AdaptiveResolution(display);
    await frames(SETTLE + 600);
    const result = {scale: adaptive.scale, method: adaptive.method, draws: renderTo.mock.calls.length};
    adaptive.dispose();
    director.dispose();
    return result;
  };

  it('a director that draws on demand keeps AdaptiveResolution from judging its idle frames', async () => {
    const onDemand = await idleRun('on-demand');
    expect(onDemand.method).toBe('frame-pacing');
    expect(onDemand.draws, 'only the first frame draws').toBe(1);
    expect(onDemand.scale, 'the skipped frames raise nothing').toBe(0.75);

    // the control: a director that draws every frame is judged as before, and its clean frames raise the scale
    const continuous = await idleRun('continuous');
    expect(continuous.draws).toBe(SETTLE + 600);
    expect(continuous.scale).toBeGreaterThan(0.75);
  });
});
