import {mix} from 'three/tsl';
import {type Node, PerspectiveCamera, RenderPipeline, Scene} from 'three/webgpu';
import {describe, expect, test} from 'vitest';
import type {FrameStep} from '../display/FramePacer.js';
import type {DisplayEventProps} from '../display/types.js';
import {measureSettledBytes} from '../testing/measureSettledBytes.js';
import {createPlainRenderer, plainStage} from '../testing/stageFixtures.js';
import type {IRenderable} from './IRenderable.js';
import type {IStage} from './IStage.js';
import {Stage2D} from './Stage2D.js';
import {StageDirector} from './StageDirector.js';
import {StageMask} from './StageMask.js';
import {matte, type StageTransitionEffect} from './transitionEffects.js';

// a call that allocates anything costs 16 B at least; the allocation-free paths below
// measure a small fraction of a byte per call, the noise of a round spread over its calls
const BYTES_PER_CALL_LIMIT = 1;
const CALLS = 1000;

/** Measures `updateFrame()` and `renderTo()` of `director` per call, the pipeline kept off the GPU. */
async function bytesPerFrame(director: StageDirector): Promise<number> {
  const renderer = createPlainRenderer();
  const render = RenderPipeline.prototype.render;
  RenderPipeline.prototype.render = function () {};
  try {
    // the first frame builds the order of the layers; the first draw builds the shape
    director.updateFrame(0, 0, 0);
    director.renderTo(renderer as any);
    const bytesPerRound = await measureSettledBytes(() => {
      for (let i = 0; i < CALLS; i++) {
        director.updateFrame(0, 1, 0);
        director.renderTo(renderer as any);
      }
    });
    return bytesPerRound / CALLS;
  } finally {
    RenderPipeline.prototype.render = render;
  }
}

describe('StageDirector on the hot path', () => {
  test('updateFrame() with a running transition allocates nothing per call', async () => {
    const director = new StageDirector();
    director.resize(64, 64);
    const from = plainStage('from');
    const to = plainStage('to');
    director.setStack([plainStage('below'), from]);
    // long enough that no round reaches its end
    director.replace(from, to, {duration: 1e9, easing: 'ease-in-out'});
    // the first frame starts the transition and builds the order of the layers
    director.updateFrame(0, 0, 0);

    const bytesPerRound = await measureSettledBytes(() => {
      for (let i = 0; i < CALLS; i++) director.updateFrame(0, 1, 0);
    });
    const bytesPerCall = bytesPerRound / CALLS;

    expect(bytesPerCall, `${bytesPerCall.toFixed(2)} bytes per call`).toBeLessThan(BYTES_PER_CALL_LIMIT);
    director.dispose();
  });

  test('updateFrame() and renderTo() with a masked slot allocate nothing per call', async () => {
    const director = new StageDirector();
    director.resize(64, 64);
    const level = plainStage('level');
    director.setStack([plainStage('below'), level]);
    director.setMask(level, new StageMask(plainStage('fog')));

    const bytesPerCall = await bytesPerFrame(director);

    expect(bytesPerCall, `${bytesPerCall.toFixed(2)} bytes per call`).toBeLessThan(BYTES_PER_CALL_LIMIT);
    director.dispose();
  });

  test('a running transition whose effect names a mask allocates nothing', async () => {
    const director = new StageDirector();
    director.resize(64, 64);
    const from = plainStage('from');
    const ink = new StageMask(plainStage('ink'), {source: 'luminance'});
    const inkIn: StageTransitionEffect = {
      name: 'inkIn',
      masks: [ink],
      build: ({from, to, uv, mask}) => mix(from.sample(uv), to.sample(uv), mask(ink).coverage(uv)) as Node<'vec4'>,
    };
    director.setStack([plainStage('below'), from]);
    // long enough that no round reaches its end
    const t = director.replace(from, plainStage('to'), {effect: inkIn, manual: true});
    t.progress = 0.25;

    const bytesPerCall = await bytesPerFrame(director);

    expect(bytesPerCall, `${bytesPerCall.toFixed(2)} bytes per call`).toBeLessThan(BYTES_PER_CALL_LIMIT);
    expect(director.transitions).toHaveLength(1);
    director.dispose();
  });

  test('a running matte allocates nothing', async () => {
    const director = new StageDirector();
    director.resize(64, 64);
    const from = plainStage('from');
    // a mask stage that reads the progress of its mask in every frame, as a living matte does
    let reads = 0;
    const inkStage: IStage & IRenderable = {
      ...plainStage('ink'),
      updateFrame() {
        if (ink.progress > 0) reads++;
      },
    };
    const ink = new StageMask(inkStage, {source: 'luminance'});
    const inkIn: StageTransitionEffect = {
      name: 'inkIn',
      masks: [ink],
      build: ({from, to, uv, mask}) =>
        mix(from.sample(uv), to.sample(uv), mask(ink).coverage(uv).mul(ink.progressNode)) as Node<'vec4'>,
    };
    director.setStack([plainStage('below'), from]);
    // a fixed progress: a uniform written with a changing double boxes it, 16 B per write
    const t = director.replace(from, plainStage('to'), {effect: inkIn, manual: true});
    t.progress = 0.25;

    const bytesPerCall = await bytesPerFrame(director);

    expect(bytesPerCall, `${bytesPerCall.toFixed(2)} bytes per call`).toBeLessThan(BYTES_PER_CALL_LIMIT);
    expect(ink.progress).toBe(0.25);
    expect(ink.progressNode.value).toBe(0.25);
    expect(reads).toBeGreaterThan(0);
    director.dispose();
  });

  test('a mask in the world of a stage, on a slot and in a running matte, allocates nothing', async () => {
    const director = new StageDirector();
    director.resize(64, 64);
    // the world is no layer here: what is measured is the mask, which reads the camera of the world at
    // every draw. A Stage2D updated beside stages of other classes allocates in its own updateFrame()
    // whether or not a mask is in play
    const world = new Stage2D();
    world.name = 'world';
    world.camera = new PerspectiveCamera();
    const from = plainStage('from');
    const level = plainStage('level');
    director.setStack([from, level]);
    // the mask reads the camera of the world at every draw
    director.setMask(level, StageMask.inWorldOf(world, new Scene()));
    const flashlight = StageMask.inWorldOf(world, new Scene(), {source: 'luminance'});
    // a fixed progress: a uniform written with a changing double boxes it, 16 B per write
    const t = director.replace(from, plainStage('next'), {effect: matte({mask: flashlight}), manual: true});
    t.progress = 0.25;

    const bytesPerCall = await bytesPerFrame(director);

    expect(bytesPerCall, `${bytesPerCall.toFixed(2)} bytes per call`).toBeLessThan(BYTES_PER_CALL_LIMIT);
    expect(director.transitions).toHaveLength(1);
    expect(flashlight.progress).toBe(0.25);
    expect(director.orderedStages).toHaveLength(5);
    director.dispose();
  });

  describe('a hosted director that draws on demand', () => {
    /**
     * A director on a host that keeps the frame listener, and a `frame()` that drives it as a display
     * does: the loop counts whole numbers, and every call hands the listener a props object of its
     * own, built beforehand — a display builds fresh props per frame, and the pacer tells frames
     * apart by props object and `frameNo`. Fresh props measured 0 B per idle frame with a whole
     * `rawDeltaTime` as with a fractional one; the 16 B per frame a rotated pool of four props
     * objects showed came from writing `frameNo` into objects that came round again. A round
     * hands its calls no fraction it works out: `rawDeltaTime`, which only the pacer reads, is
     * the one fraction, set when the props are built. The `deltaTime` that `updateFrame()` takes
     * on is a whole number: V8 boxes a fraction at that call in a frame that draws, 16 B, also in
     * fresh props (AGENTS.md).
     */
    const hosted = () => {
      const renderer = createPlainRenderer();
      const frameLoop = {frameNo: 0};
      const display = {frameLoop, frameNo: 0};
      const PROPS = 100_000;
      const pool = Array.from(
        {length: PROPS},
        (_, i) =>
          ({
            display,
            renderer,
            width: 64,
            height: 64,
            pixelRatio: 1,
            now: 0,
            deltaTime: 1,
            rawDeltaTime: 1 / 60,
            frameNo: i + 1,
          }) as unknown as DisplayEventProps,
      );
      const props = pool[0]!;
      let listener: (frame: DisplayEventProps) => unknown = () => {};
      const host = {
        onResize(l: (frame: DisplayEventProps) => unknown) {
          l(props);
          return () => {};
        },
        onRenderFrame(l: (frame: DisplayEventProps) => unknown) {
          listener = l;
          return () => {};
        },
        onRestart: () => () => {},
      };
      const director = new StageDirector(host as any, {drawing: 'on-demand'});
      director.setStack([plainStage('below'), plainStage('level')]);
      let next = 0;
      const frame = () => {
        frameLoop.frameNo += 1;
        listener(pool[next++ % PROPS]!);
      };
      return {
        director,
        frame,
        get calls() {
          return next;
        },
      };
    };

    /** The bytes per frame of `frame()`, after two frames that build the order and the first draw. */
    async function bytesPerHostFrame(frame: () => void): Promise<number> {
      const render = RenderPipeline.prototype.render;
      RenderPipeline.prototype.render = function () {};
      try {
        frame();
        frame();
        const bytesPerRound = await measureSettledBytes(() => {
          for (let i = 0; i < CALLS; i++) frame();
        });
        return bytesPerRound / CALLS;
      } finally {
        RenderPipeline.prototype.render = render;
      }
    }

    test('an idle frame, which skips its draw, allocates nothing', async () => {
      const host = hosted();
      const {director, frame} = host;

      const bytesPerCall = await bytesPerHostFrame(frame);

      // every call of every round reached the pacer, so that a listener that returns early cannot pass
      expect(director.frames.frames, 'every frame was asked about').toBe(host.calls);
      expect(director.frames.draws, 'only the first frame drew').toBe(1);
      expect(bytesPerCall, `${bytesPerCall.toFixed(2)} bytes per frame`).toBeLessThan(BYTES_PER_CALL_LIMIT);
      director.dispose();
    });

    test('a frame whose step answers true, and draws, allocates nothing', async () => {
      const {director, frame} = hosted();
      const step: FrameStep = () => true;
      director.frames.onFrame(step);

      const bytesPerCall = await bytesPerHostFrame(frame);

      expect(director.frames.draws, 'every frame drew').toBe(director.frames.frames);
      expect(bytesPerCall, `${bytesPerCall.toFixed(2)} bytes per frame`).toBeLessThan(BYTES_PER_CALL_LIMIT);
      director.dispose();
    });

    test("a frame whose step answers 'steady' allocates nothing", async () => {
      const {director, frame} = hosted();
      const step: FrameStep = () => 'steady';
      director.frames.onFrame(step);

      const bytesPerCall = await bytesPerHostFrame(frame);

      // every 2. frame at 60 Hz
      expect(director.frames.draws / director.frames.frames).toBeCloseTo(0.5, 2);
      expect(bytesPerCall, `${bytesPerCall.toFixed(2)} bytes per frame`).toBeLessThan(BYTES_PER_CALL_LIMIT);
      director.dispose();
    });

    test('a frame under hold() allocates nothing', async () => {
      const {director, frame} = hosted();
      director.frames.hold();

      const bytesPerCall = await bytesPerHostFrame(frame);

      expect(director.frames.draws, 'every frame drew').toBe(director.frames.frames);
      expect(bytesPerCall, `${bytesPerCall.toFixed(2)} bytes per frame`).toBeLessThan(BYTES_PER_CALL_LIMIT);
      director.dispose();
    });
  });
});
