import {getSubscriptionCount} from '@spearwolf/eventize';
import {afterEach, describe, expect, it, vi} from 'vitest';
import {FrameLoop} from './FrameLoop.js';

interface FrameProps {
  now: number;
  lastNow: number;
  frameNo: number;
  deltaTime: number;
  measuredFps: number;
}

/** Renderer stub that captures the rAF callback so the test can drive it. */
function makeFakeRenderer() {
  return {
    callback: null as ((now: number) => unknown) | null,
    setAnimationLoop(cb: ((now: number) => unknown) | null) {
      this.callback = cb;
    },
    tick(now: number) {
      this.callback!(now);
    },
  };
}

function subscribe(loop: FrameLoop) {
  const events: FrameProps[] = [];
  const target = {
    [FrameLoop.OnFrame](props: FrameProps) {
      events.push(props);
    },
  };
  loop.start(target);
  return {events, target};
}

describe('FrameLoop', () => {
  it('first emitted frame has deltaTime === 0, not NaN', () => {
    const renderer = makeFakeRenderer();
    const loop = new FrameLoop(0, renderer);
    const {events} = subscribe(loop);

    renderer.tick(1000);

    expect(events).toHaveLength(1);
    expect(Number.isNaN(events[0]!.deltaTime)).toBe(false);
    expect(events[0]!.deltaTime).toBe(0);
  });

  it('emits a single OnFrame per rAF tick with monotonically increasing frameNo', () => {
    const renderer = makeFakeRenderer();
    const loop = new FrameLoop(0, renderer);
    const {events} = subscribe(loop);

    renderer.tick(1000);
    renderer.tick(1016);
    renderer.tick(1032);

    expect(events.map((e) => e.frameNo)).toEqual([1, 2, 3]);
  });

  it('lastNow in emitted props reflects the previous frame timestamp (not the current one)', () => {
    const renderer = makeFakeRenderer();
    const loop = new FrameLoop(0, renderer);
    const {events} = subscribe(loop);

    renderer.tick(1000);
    renderer.tick(1016);

    // first frame: no previous timestamp — falls back to `now`
    expect(events[0]!.now).toBe(1);
    expect(events[0]!.lastNow).toBe(1);

    // second frame: lastNow is the first frame's now
    expect(events[1]!.now).toBeCloseTo(1.016);
    expect(events[1]!.lastNow).toBe(1);
    expect(events[1]!.deltaTime).toBeCloseTo(0.016);
  });

  it('measuredFps is 0 until the first measurement window completes', () => {
    const renderer = makeFakeRenderer();
    const loop = new FrameLoop(0, renderer);
    const {events} = subscribe(loop);

    // 10 frames is far short of MEASURE_FPS_AFTER_NTH_FRAME (= 30)
    for (let i = 0; i < 10; i++) {
      renderer.tick(1000 + i * 16);
    }

    for (const evt of events) {
      expect(evt.measuredFps).toBe(0);
    }
  });

  it('measuredFps produces a plausible value once the first window completes', () => {
    const renderer = makeFakeRenderer();
    const loop = new FrameLoop(0, renderer);
    const {events} = subscribe(loop);

    // 31 frames at exactly 60Hz: first sample arrives on frame 31.
    // The first frame anchors the window; frames 1..30 span 30 * 1000/60 ms.
    for (let i = 0; i < 31; i++) {
      renderer.tick(1000 + i * (1000 / 60));
    }

    expect(events).toHaveLength(31);
    expect(events[30]!.measuredFps).toBe(60);
  });

  it('averages the fps over MEASURE_COLLECTION_SIZE samples, not one more', () => {
    const renderer = makeFakeRenderer();
    const loop = new FrameLoop(0, renderer);
    const {events} = subscribe(loop);

    // A sample is taken every 30th frame. Sample 2 runs at 30fps, every other one at 60:
    // a window of ten has let go of sample 2 by the time sample 12 arrives, a window of
    // eleven still carries it.
    let now = 1000;
    renderer.tick(now);
    for (let sample = 1; sample <= 12; sample++) {
      const dt = sample === 2 ? 1000 / 30 : 1000 / 60;
      for (let i = 0; i < 30; i++) {
        now += dt;
        renderer.tick(now);
      }
    }

    expect(events).toHaveLength(361);
    expect(events[360]!.measuredFps, 'the average over the last ten samples').toBe(60);
  });

  it('maxFps throttles emissions to the target rate', () => {
    const renderer = makeFakeRenderer();
    const loop = new FrameLoop(30, renderer);
    const {events} = subscribe(loop);

    // 60Hz incoming stream; 30fps target (interval ≈ 33.33ms, tolerance 1.1ms)
    renderer.tick(0); //  emit (initial), nextEmitAt = 33.33
    renderer.tick(16); //  16  < 32.23 → throttled
    renderer.tick(33); //  33  ≥ 32.23 → emit, nextEmitAt = 66.67
    renderer.tick(50); //  50  < 65.57 → throttled
    renderer.tick(66); //  66  ≥ 65.57 → emit
    expect(events).toHaveLength(3);
  });

  it('maxFps grid stays stable across many frames (no drift)', () => {
    const renderer = makeFakeRenderer();
    const loop = new FrameLoop(60, renderer); // interval 16.67ms
    const {events} = subscribe(loop);

    // 240Hz stream → every 4th tick should emit
    const VSYNC = 1000 / 240;
    for (let i = 0; i < 41; i++) {
      renderer.tick(i * VSYNC);
    }

    // After 41 vsyncs at 240Hz: 41 * 4.17 ≈ 170.8ms
    // At 60fps target we expect ⌈170.8 / 16.67⌉ + 1 ≈ 11 emissions
    expect(events.length).toBeGreaterThanOrEqual(10);
    expect(events.length).toBeLessThanOrEqual(12);

    // The frame-to-frame deltas (in seconds) should cluster tightly around
    // the target interval; drift would show as a growing or shrinking spread.
    const targetDelta = 1 / 60; // seconds
    for (let i = 1; i < events.length; i++) {
      expect(events[i]!.deltaTime).toBeGreaterThan(targetDelta * 0.95);
      expect(events[i]!.deltaTime).toBeLessThan(targetDelta * 1.1);
    }
  });

  it('maxFps tolerates rAF ticks arriving slightly early (jitter tolerance)', () => {
    const renderer = makeFakeRenderer();
    const loop = new FrameLoop(60, renderer); // interval 16.67, tolerance 1.1
    const {events} = subscribe(loop);

    renderer.tick(0); //  emit, nextEmitAt = 16.67
    renderer.tick(16.5); //  16.5 ≥ 15.57 (within tolerance) → emit
    renderer.tick(33.0); //  33.0 ≥ 32.23 (16.67 + 16.67 - 1.1) → emit

    expect(events).toHaveLength(3);
  });

  it.each([60, 120])(
    'a maxFps of %i on a screen of that rate emits every frame, also with timestamps in whole milliseconds',
    (hz) => {
      // WebKit hands out rAF timestamps in whole milliseconds, at any phase against the grid
      for (const toWholeMs of [Math.floor, Math.round]) {
        for (let p = 0; p < 40; p++) {
          const renderer = makeFakeRenderer();
          const loop = new FrameLoop(hz, renderer);
          const {events} = subscribe(loop);

          for (let i = 0; i < 600; i++) renderer.tick(toWholeMs(1000 + p / 40 + (i * 1000) / hz));

          expect(events.length, `${toWholeMs.name}, phase ${p / 40} ms`).toBe(600);
          loop.clear();
        }
      }
    },
  );

  it('a maxFps of 60 on a screen of 144 Hz stays at 60 frames per second with timestamps in whole milliseconds', () => {
    const renderer = makeFakeRenderer();
    const loop = new FrameLoop(60, renderer);
    const {events} = subscribe(loop);

    for (let i = 0; i < 1440; i++) renderer.tick(Math.round(1000 + (i * 1000) / 144));

    expect(events.length).toBeGreaterThanOrEqual(599);
    expect(events.length).toBeLessThanOrEqual(601);
  });

  it('after a long pause the schedule snaps forward — no catch-up burst', () => {
    const renderer = makeFakeRenderer();
    const loop = new FrameLoop(30, renderer); // interval 33.33
    const {events} = subscribe(loop);

    renderer.tick(0); //  emit
    renderer.tick(1000); //  1 second later (would be ~30 "missed" slots)
    expect(events).toHaveLength(2); //  exactly one extra emission, not 30

    // Schedule was snapped to now + interval. The next tick at 1001ms is too soon.
    renderer.tick(1001);
    expect(events).toHaveLength(2);

    // A tick around 1033ms (one interval after the snap) should emit again.
    renderer.tick(1034);
    expect(events).toHaveLength(3);
  });

  it('setFps() resets the schedule mid-loop', () => {
    const renderer = makeFakeRenderer();
    const loop = new FrameLoop(30, renderer);
    const {events} = subscribe(loop);

    renderer.tick(0);
    renderer.tick(33);
    expect(events).toHaveLength(2);

    loop.setFps(120); // interval 8.33ms; schedule reset
    renderer.tick(40); //  first emission after setFps, nextEmitAt = 48.33
    renderer.tick(45); //  too soon
    renderer.tick(49); //  emit (>= 47.23)

    expect(events).toHaveLength(4);
  });

  it.each([NaN, Infinity, -Infinity, -1, '30'])('setFps() refuses %o with a RangeError and keeps the limit it had', (maxFps) => {
    const renderer = makeFakeRenderer();
    const loop = new FrameLoop(0, renderer);
    const {events} = subscribe(loop);
    loop.setFps(30);

    expect(() => loop.setFps(maxFps as number)).toThrow(RangeError);

    renderer.tick(0); //  emit, nextEmitAt = 33.33
    renderer.tick(16); //  held back at 30 frames per second
    renderer.tick(33); //  emit (>= 32.67)

    expect(events).toHaveLength(2);
  });

  it('setFps() names itself and the value it refuses', () => {
    const loop = new FrameLoop(0, makeFakeRenderer());

    expect(() => loop.setFps(NaN)).toThrow(
      new RangeError('FrameLoop#setFps(): maxFps must be a finite number of 0 or more, got NaN'),
    );
    expect(() => loop.setFps(-1)).toThrow(
      new RangeError('FrameLoop#setFps(): maxFps must be a finite number of 0 or more, got -1'),
    );
  });

  it.each([
    [NaN, 'NaN'],
    [Infinity, 'Infinity'],
    [-Infinity, '-Infinity'],
    [-1, '-1'],
    ['30', '"30"'],
  ])('new FrameLoop() refuses %o in its own name', (maxFps, written) => {
    expect(() => new FrameLoop(maxFps as number, makeFakeRenderer())).toThrow(
      new RangeError(`new FrameLoop(): maxFps must be a finite number of 0 or more, got ${written}`),
    );
  });

  it('takes a maxFps of 0 and of -0 as no limit', () => {
    for (const maxFps of [0, -0]) {
      const renderer = makeFakeRenderer();
      const {events} = subscribe(new FrameLoop(maxFps, renderer));

      renderer.tick(0);
      renderer.tick(1);
      renderer.tick(2);

      expect(events).toHaveLength(3);
    }
  });

  it('keeps emitting to a target subscribed under FrameLoop.OnFrame when JavaScript writes over the static', () => {
    const renderer = makeFakeRenderer();
    const loop = new FrameLoop(0, renderer);
    const {events, target} = subscribe(loop);
    const statics = FrameLoop as unknown as {OnFrame: symbol};
    const onFrame = statics.OnFrame;

    try {
      statics.OnFrame = Symbol('other');

      renderer.tick(1000);
      expect(events, 'the frame reaches the target').toHaveLength(1);

      loop.stop(target);
      expect(getSubscriptionCount(loop), 'and stop() takes it off the loop again').toBe(0);
    } finally {
      statics.OnFrame = onFrame;
    }
  });

  it('FrameLoop.OnFrame is read-only for TypeScript', () => {
    // never called: the check is the one of the compiler
    const write = () => {
      // @ts-expect-error — the event name the loop emits under is not the caller's to change
      FrameLoop.OnFrame = Symbol('other');
    };
    expect(write).toBeTypeOf('function');
  });

  it('subscriptionCount tracks start()/stop() idempotently', () => {
    const renderer = makeFakeRenderer();
    const loop = new FrameLoop(0, renderer);

    const a = {[FrameLoop.OnFrame]() {}};
    const b = {[FrameLoop.OnFrame]() {}};

    expect(loop.subscriptionCount).toBe(0);

    loop.start(a);
    expect(loop.subscriptionCount).toBe(1);

    loop.start(a);
    expect(loop.subscriptionCount).toBe(1);

    loop.start(b);
    expect(loop.subscriptionCount).toBe(2);

    loop.stop(a);
    expect(loop.subscriptionCount).toBe(1);

    loop.stop(a);
    expect(loop.subscriptionCount).toBe(1);

    loop.stop(b);
    expect(loop.subscriptionCount).toBe(0);
  });

  it('start() returns an unsubscribe function', () => {
    const renderer = makeFakeRenderer();
    const loop = new FrameLoop(0, renderer);

    const target = {[FrameLoop.OnFrame]() {}};
    const unsubscribe = loop.start(target);

    expect(loop.subscriptionCount).toBe(1);
    expect(typeof unsubscribe).toBe('function');

    unsubscribe();

    expect(loop.subscriptionCount).toBe(0);
  });

  it('start() hands back an unsubscribe function for a target that is already on the loop', () => {
    const renderer = makeFakeRenderer();
    const loop = new FrameLoop(0, renderer);

    const target = {[FrameLoop.OnFrame]() {}};
    loop.start(target);
    const unsubscribe = loop.start(target);

    expect(loop.subscriptionCount, 'the second start() adds nothing').toBe(1);
    expect(typeof unsubscribe, 'what the second start() hands back').toBe('function');

    unsubscribe();

    expect(loop.subscriptionCount, 'after the returned function ran').toBe(0);
  });

  it('clear() removes all subscribers', () => {
    const renderer = makeFakeRenderer();
    const loop = new FrameLoop(0, renderer);

    loop.start({[FrameLoop.OnFrame]() {}});
    loop.start({[FrameLoop.OnFrame]() {}});
    expect(loop.subscriptionCount).toBe(2);

    loop.clear();

    expect(loop.subscriptionCount).toBe(0);
  });

  it('a target that throws keeps the frame from no target behind it, and its error comes out after them', () => {
    const renderer = makeFakeRenderer();
    const loop = new FrameLoop(0, renderer);
    const error = new Error('a target that throws');
    loop.start({
      [FrameLoop.OnFrame]() {
        throw error;
      },
    });
    const {events} = subscribe(loop);

    let thrown: unknown;
    try {
      renderer.tick(1000);
    } catch (caught) {
      thrown = caught;
    }

    expect(events, 'the target behind it').toHaveLength(1);
    expect(thrown).toBe(error);
  });

  it('carries its event keys under a namespaced symbol', () => {
    // Symbol.for() reaches into the realm-wide registry: a key such as 'onFrame' is handed to
    // every other library that asks for the same name, and their listeners meet in one channel
    expect(FrameLoop.OnFrame).toBe(Symbol.for('twopoint5d:FrameLoop.OnFrame'));
  });

  it('starts the delta anew once the loop has lost its last subscriber and got one again', () => {
    const renderer = makeFakeRenderer();
    const loop = new FrameLoop(0, renderer);
    const {events, target} = subscribe(loop);

    renderer.tick(1000);
    renderer.tick(1016);

    loop.stop(target);
    loop.start(target);

    // five seconds in which nobody asked for a frame
    renderer.tick(6016);

    expect(events).toHaveLength(3);
    expect(events[2]!.deltaTime, 'deltaTime of the first frame after the restart').toBe(0);
    expect(events[2]!.lastNow, 'lastNow of the first frame after the restart').toBe(events[2]!.now);
    expect(loop.deltaTime, 'the getter').toBe(0);
    expect(events[2]!.frameNo, 'frameNo counts on').toBe(3);

    renderer.tick(6032);

    expect(events[3]!.deltaTime).toBeCloseTo(0.016);
  });

  it('lays the maxFps grid anew with the first frame after the loop has lost its last subscriber and got one again', () => {
    const renderer = makeFakeRenderer();
    const loop = new FrameLoop(30, renderer); // interval 33.33, tolerance 1.1
    const {events, target} = subscribe(loop);

    renderer.tick(0); //  emit, nextEmitAt = 33.33

    loop.stop(target);
    loop.start(target);

    renderer.tick(20); //  the first frame after the restart emits, nextEmitAt = 53.33
    renderer.tick(50); //  50 < 52.23 → throttled
    renderer.tick(54); //  emit

    expect(events.map((e) => e.now * 1000)).toEqual([0, 20, 54]);
  });

  describe('longestRafInterval', () => {
    // what the loop answers while it emits a frame
    function record(loop: FrameLoop) {
      const frames: {now: number; deltaTime: number; longestRafInterval: number}[] = [];
      const target = {
        [FrameLoop.OnFrame]() {
          frames.push({now: loop.now, deltaTime: loop.deltaTime, longestRafInterval: loop.longestRafInterval});
        },
      };
      loop.start(target);
      return {frames, target};
    }

    it('is the deltaTime where maxFps holds no frame back', () => {
      const renderer = makeFakeRenderer();
      const loop = new FrameLoop(0, renderer);
      const {frames} = record(loop);

      renderer.tick(1000);
      renderer.tick(1016);
      renderer.tick(1040);

      expect(frames.map((f) => f.longestRafInterval)).toEqual([0, 16, 24]);
      expect(frames.map((f) => f.longestRafInterval)).toEqual(frames.map((f) => f.deltaTime));
    });

    it('is the longest gap between the animation frames since the frame emitted before, across the ticks maxFps holds back', () => {
      const VSYNC = 1000 / 60;
      const renderer = makeFakeRenderer();
      const loop = new FrameLoop(50, renderer); // interval 20, tolerance 1.1
      const {frames} = record(loop);

      // the grid of 50 frames on 60 Hz: the tick at 16.7 is held back, every fifth frame comes
      // after two animation frames
      for (let i = 0; i <= 8; i++) renderer.tick(i * VSYNC);
      // an animation frame the page missed: no tick at 150
      renderer.tick(10 * VSYNC);

      const emitted = frames.map((f) => Math.round(f.now));
      expect(emitted).toEqual([0, 33, 50, 67, 83, 100, 133, 167]);

      const across = frames[1]!;
      expect(across.deltaTime, 'the frame after a held-back tick').toBeCloseTo(2 * VSYNC);
      expect(across.longestRafInterval, 'the frame after a held-back tick').toBeCloseTo(VSYNC);
      expect(frames[6]!.longestRafInterval, 'the next one held back').toBeCloseTo(VSYNC);
      expect(frames[7]!.longestRafInterval, 'the missed animation frame').toBeCloseTo(2 * VSYNC);
    });

    it('is 0 for the first frame, and for the first after the loop has lost its last subscriber and got one again', () => {
      const renderer = makeFakeRenderer();
      const loop = new FrameLoop(0, renderer);
      const {frames, target} = record(loop);

      renderer.tick(1000);
      renderer.tick(1016);

      loop.stop(target);
      loop.start(target);

      // five seconds in which nobody asked for a frame
      renderer.tick(6016);
      renderer.tick(6032);

      expect(frames.map((f) => f.longestRafInterval)).toEqual([0, 16, 0, 16]);
    });
  });

  it('reports a renderer whose animation loop fails once per error, and leaves no unhandled rejection', async () => {
    const error = new Error('the init of the renderer fails on purpose');
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    // three answers every setAnimationLoop() after a failed init with the same rejected promise,
    // the null of a stop included
    const failed = Promise.reject(error);
    const renderer = {setAnimationLoop: vi.fn(() => failed)};
    const loop = new FrameLoop(0, renderer);
    const target = {[FrameLoop.OnFrame]() {}};

    loop.start(target);
    loop.stop(target);
    await new Promise<void>((resolve) => setTimeout(resolve, 0));

    expect(renderer.setAnimationLoop).toHaveBeenCalledTimes(2);
    expect(consoleError).toHaveBeenCalledTimes(1);
    expect(consoleError).toHaveBeenCalledWith(expect.stringContaining('FrameLoop'), error);
  });

  it('reports a renderer whose animation loop rejects with undefined', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const failed = Promise.reject(undefined);
    const renderer = {setAnimationLoop: vi.fn(() => failed)};
    const loop = new FrameLoop(0, renderer);
    const target = {[FrameLoop.OnFrame]() {}};

    loop.start(target);
    loop.stop(target);
    await new Promise<void>((resolve) => setTimeout(resolve, 0));

    expect(consoleError).toHaveBeenCalledTimes(1);
    expect(consoleError).toHaveBeenCalledWith(expect.stringContaining('FrameLoop'), undefined);
  });

  it('frameNo, now, deltaTime and measuredFps are accessors without a setter', () => {
    const loop = new FrameLoop();

    for (const name of ['frameNo', 'now', 'deltaTime', 'measuredFps']) {
      const descriptor = Object.getOwnPropertyDescriptor(FrameLoop.prototype, name);
      expect(descriptor?.get, `${name} has a getter`).toBeTypeOf('function');
      expect(descriptor?.set, `${name} has no setter`).toBeUndefined();

      const before = (loop as unknown as Record<string, unknown>)[name];
      expect(() => {
        (loop as unknown as Record<string, unknown>)[name] = 1;
      }, `a write to ${name}`).toThrow(TypeError);
      expect((loop as unknown as Record<string, unknown>)[name], `${name} after the write`).toBe(before);
    }
  });

  describe('resetRAF()', () => {
    afterEach(() => {
      // the module state must not travel from one case into the next; the globals go last,
      // because the reset above still cancels through them
      FrameLoop.resetRAF();
      vi.unstubAllGlobals();
    });

    it('gives the same renderer a fresh driver', () => {
      const renderer = makeFakeRenderer();

      const first = new FrameLoop(0, renderer);
      expect(first.subscriptionCount, 'a fresh loop has no subscribers').toBe(0);
      first.start({[FrameLoop.OnFrame]() {}});
      const firstCallback = renderer.callback;
      expect(firstCallback, 'the driver installs itself on the renderer').not.toBeNull();

      const second = new FrameLoop(0, renderer);
      expect(second.subscriptionCount).toBe(0);
      second.start({[FrameLoop.OnFrame]() {}});
      expect(renderer.callback, 'a second loop shares the driver of the first').toBe(firstCallback);

      FrameLoop.resetRAF();

      const third = new FrameLoop(0, renderer);
      expect(third.subscriptionCount).toBe(0);
      third.start({[FrameLoop.OnFrame]() {}});
      expect(renderer.callback, 'after the reset the renderer drives a new driver').not.toBe(firstCallback);
    });

    it('stops the driver that runs without a renderer', () => {
      // requestAnimationFrame and cancelAnimationFrame do not exist under node at all,
      // so there is nothing to spy on — they have to be put there
      const rafIDs: number[] = [];
      const cancelled: number[] = [];
      let nextRafID = 100;

      vi.stubGlobal('requestAnimationFrame', () => {
        nextRafID += 1;
        rafIDs.push(nextRafID);
        return nextRafID;
      });
      vi.stubGlobal('cancelAnimationFrame', (id: number) => {
        cancelled.push(id);
      });

      const first = new FrameLoop(0);
      expect(first.subscriptionCount, 'a fresh loop has no subscribers').toBe(0);
      first.start({[FrameLoop.OnFrame]() {}});
      expect(rafIDs, 'the driver has asked for a frame').toHaveLength(1);

      FrameLoop.resetRAF();

      expect(cancelled, 'the pending frame request is cancelled').toEqual([rafIDs[0]]);

      const second = new FrameLoop(0);
      expect(second.subscriptionCount).toBe(0);
      second.start({[FrameLoop.OnFrame]() {}});
      expect(rafIDs, 'the next loop builds a new driver').toHaveLength(2);
    });

    it('does nothing when no driver ever ran without a renderer', () => {
      // no stubs here on purpose: this runs under bare node, where requestAnimationFrame
      // is missing — and that is exactly the environment a test suite calls the reset from
      expect(() => FrameLoop.resetRAF()).not.toThrow();
    });
  });

  describe('the shared rAF driver', () => {
    afterEach(() => {
      // the module state must not travel from one case into the next; the globals go last,
      // because the reset above still cancels through them
      FrameLoop.resetRAF();
      vi.unstubAllGlobals();
    });

    /**
     * requestAnimationFrame and cancelAnimationFrame do not exist under node — they have to be put
     * there
     */
    function stubAnimationFrame() {
      const rafIDs: number[] = [];
      const cancelled: number[] = [];
      let nextRafID = 100;

      vi.stubGlobal('requestAnimationFrame', () => {
        nextRafID += 1;
        rafIDs.push(nextRafID);
        return nextRafID;
      });
      vi.stubGlobal('cancelAnimationFrame', (id: number) => {
        cancelled.push(id);
      });

      return {rafIDs, cancelled};
    }

    it('stops when the last loop lets go of it', () => {
      const {rafIDs, cancelled} = stubAnimationFrame();

      const loop = new FrameLoop(0);
      const target = {[FrameLoop.OnFrame]() {}};

      loop.start(target);
      expect(rafIDs, 'the driver has asked for a frame').toHaveLength(1);

      loop.stop(target);

      expect(cancelled, 'the pending frame request is cancelled').toEqual([rafIDs[0]]);
    });

    it('starts again when a loop comes back', () => {
      const {rafIDs} = stubAnimationFrame();

      const loop = new FrameLoop(0);
      const target = {[FrameLoop.OnFrame]() {}};

      loop.start(target);
      loop.stop(target);

      expect(rafIDs, 'the driver has asked for a frame').toHaveLength(1);

      loop.start(target);

      expect(rafIDs, 'the returning loop puts the driver back to work').toHaveLength(2);
    });

    it('is taken off the renderer when the last loop lets go', () => {
      const renderer = makeFakeRenderer();
      const loop = new FrameLoop(0, renderer);
      const target = {[FrameLoop.OnFrame]() {}};

      loop.start(target);
      expect(renderer.callback, 'the driver drives the renderer').not.toBeNull();

      loop.stop(target);

      expect(renderer.callback, 'the renderer is left alone').toBeNull();
    });

    it('keeps running while another loop still holds it', () => {
      const renderer = makeFakeRenderer();
      const first = new FrameLoop(0, renderer);
      const second = new FrameLoop(0, renderer);

      const firstTarget = {[FrameLoop.OnFrame]() {}};
      const secondTarget = {[FrameLoop.OnFrame]() {}};

      first.start(firstTarget);
      second.start(secondTarget);

      first.stop(firstTarget);

      expect(renderer.callback, 'the second loop still wants frames').not.toBeNull();

      second.stop(secondTarget);

      expect(renderer.callback, 'nobody wants frames any more').toBeNull();
    });

    it('a loop whose target throws keeps the frame from no other loop on the driver', () => {
      const renderer = makeFakeRenderer();
      const first = new FrameLoop(0, renderer);
      const second = new FrameLoop(0, renderer);
      const error = new Error('a target that throws');
      first.start({
        [FrameLoop.OnFrame]() {
          throw error;
        },
      });
      const {events} = subscribe(second);

      let thrown: unknown;
      try {
        renderer.tick(1000);
      } catch (caught) {
        thrown = caught;
      }

      expect(events, 'the target of the other loop').toHaveLength(1);
      expect(thrown).toBe(error);
    });

    it('re-anchors its fps window after a pause', () => {
      const VSYNC = 1000 / 60;
      const renderer = makeFakeRenderer();
      const loop = new FrameLoop(0, renderer);
      const {events, target} = subscribe(loop);

      // the first window: an anchoring tick plus 30 at exactly 60Hz
      for (let i = 0; i < 31; i++) {
        renderer.tick(1000 + i * VSYNC);
      }

      expect(events, 'the first window').toHaveLength(31);
      expect(events[30]!.measuredFps, 'the first sample').toBe(60);

      loop.stop(target);

      // five seconds in which nobody asks for a frame
      const resumeAt = 1000 + 30 * VSYNC + 5000;

      loop.start(target);

      for (let i = 1; i <= 31; i++) {
        renderer.tick(resumeAt + i * VSYNC);
      }

      expect(events, 'the second window').toHaveLength(62);
      expect(events[61]!.measuredFps, 'the sample after the pause').toBe(60);
    });

    it('measures the rate after a pause without the samples from before it', () => {
      const VSYNC_60 = 1000 / 60;
      const VSYNC_30 = 1000 / 30;
      const renderer = makeFakeRenderer();
      const loop = new FrameLoop(0, renderer);
      const {events, target} = subscribe(loop);

      // ten full windows at 60Hz, so the fps collection is filled to its limit: only a full
      // collection is averaged, and only then does a stale sample show up in the result
      const anchorAt = 1000;
      for (let i = 0; i <= 300; i++) {
        renderer.tick(anchorAt + i * VSYNC_60);
      }

      expect(events[300]!.measuredFps, 'the rate before the pause').toBe(60);

      loop.stop(target);

      // five seconds in which nobody asks for a frame, and a different rate afterwards
      const resumeAt = anchorAt + 300 * VSYNC_60 + 5000;

      loop.start(target);

      for (let i = 1; i <= 31; i++) {
        renderer.tick(resumeAt + i * VSYNC_30);
      }

      expect(events.at(-1)!.measuredFps, 'the first sample after the pause').toBe(30);
    });

    it('lets frameNo, now, deltaTime and measuredFps read what the last frame carried', () => {
      const VSYNC = 1000 / 60;
      const renderer = makeFakeRenderer();
      const loop = new FrameLoop(0, renderer);
      const {events} = subscribe(loop);

      // a full measurement window, so each of the four holds a value of its own
      for (let i = 0; i < 31; i++) {
        renderer.tick(1000 + i * VSYNC);
      }
      const last = events.at(-1)!;

      expect(loop.frameNo, 'frameNo').toBe(31);
      expect(loop.frameNo, 'frameNo against the props').toBe(last.frameNo);
      // the getters answer in milliseconds, the props carry seconds
      expect(loop.now, 'now').toBeCloseTo(1500);
      expect(loop.now / 1000, 'now against the props').toBeCloseTo(last.now);
      expect(loop.deltaTime, 'deltaTime').toBeCloseTo(VSYNC);
      expect(loop.deltaTime / 1000, 'deltaTime against the props').toBeCloseTo(last.deltaTime);
      expect(loop.measuredFps, 'measuredFps').toBe(60);
      expect(loop.measuredFps, 'measuredFps against the props').toBe(last.measuredFps);
    });

    it('skips a tick of the renderer without a timestamp', () => {
      const renderer = makeFakeRenderer();
      const loop = new FrameLoop(0, renderer);
      const {events} = subscribe(loop);

      renderer.callback!(undefined as unknown as number);

      expect(events, 'after the tick without a timestamp').toHaveLength(0);
      expect(loop.frameNo).toBe(0);

      renderer.tick(1000);
      renderer.tick(1016);

      expect(events).toHaveLength(2);
      expect(events[0]!.deltaTime).toBe(0);
      expect(events[1]!.frameNo).toBe(2);
      expect(Number.isFinite(events[1]!.now)).toBe(true);
      // no measurement window has closed yet, and none is NaN
      expect(loop.measuredFps).toBe(0);
    });
  });
});
