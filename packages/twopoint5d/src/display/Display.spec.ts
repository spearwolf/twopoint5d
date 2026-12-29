import {getSubscriptionCount, off, on, once, Priority} from '@spearwolf/eventize';
import type {WebGPURenderer} from 'three/webgpu';
import {afterEach, beforeEach, describe, expect, it, type Mock, vi} from 'vitest';
import {
  OnDisplayDispose,
  OnDisplayError,
  OnDisplayFullscreenChange,
  OnDisplayInit,
  OnDisplayPause,
  OnDisplayRenderFrame,
  OnDisplayResize,
  OnDisplayRestart,
  OnDisplayStart,
} from '../events.js';
import {type EventTargetStub, makeEventTarget} from '../testing/eventTargetStub.js';
import {AdaptiveResolution} from './AdaptiveResolution.js';
import {Display} from './Display.js';
import {DisplayFullscreen} from './DisplayFullscreen.js';
import {Stylesheets} from './Stylesheets.js';
import {FixedFrameLoop} from './FixedFrameLoop.js';
import {FrameLoop} from './FrameLoop.js';
import type {DisplayEventProps, DisplayFullscreenChangeProps, DisplayParameters} from './types.js';

// Stylesheets writes into a real CSSStyleSheet, and there is no document here to hold one
vi.mock('./Stylesheets.js', () => ({
  Stylesheets: {
    addRule: vi.fn(() => 'twopoint5d-canvas'),
    installRule: vi.fn(() => 'twopoint5d-canvas--fullscreen'),
    retainRule: vi.fn((name: string) => name),
    releaseRule: vi.fn(),
  },
}));

const LIFECYCLE_EVENTS = [OnDisplayInit, OnDisplayStart, OnDisplayPause, OnDisplayRestart];

type DocumentListenerStub = Mock<(type: string, listener: () => void, capture?: boolean) => void>;

interface DocumentStub extends EventTargetStub {
  hidden: boolean;
  fullscreenEnabled?: boolean;
  fullscreenElement?: unknown;
  exitFullscreen?: () => Promise<void>;
  head: object;
}

let doc: DocumentStub;
let getComputedStyleStub: ReturnType<typeof vi.fn>;

const displays: Display[] = [];

function makeCanvas() {
  return {
    classList: {add: vi.fn(), remove: vi.fn()},
    style: {},
    setAttribute: vi.fn(),
    hasAttribute: () => false,
    getAttribute: () => null,
    // a mock, so the measurements of the display can be counted
    getBoundingClientRect: vi.fn(() => ({width: 320, height: 200})),
  };
}

/**
 * A renderer stub with what the display calls on it. `backend` stands in for `renderer.backend`.
 * `frame` calls the callback handed to `setAnimationLoop()` last, with a timestamp in ms; while
 * that callback is `null`, a frame reaches nobody. `getAnimationLoop()` answers that callback.
 */
function makeRenderer(init: () => Promise<unknown> = () => Promise.resolve(), backend?: object) {
  const canvas = makeCanvas();
  let loop: ((now: number) => unknown) | null = null;
  const renderer = {
    isWebGPURenderer: true,
    domElement: canvas,
    backend,
    // three counts a render call in every renderer.render()
    info: {render: {calls: 0}},
    init: vi.fn(init),
    setDrawingBufferSize: vi.fn(),
    setAnimationLoop: vi.fn((callback: ((now: number) => unknown) | null) => {
      loop = callback;
    }),
    getAnimationLoop: vi.fn(() => loop),
    dispose: vi.fn(),
  };

  const frame = (now: number) => {
    loop?.(now);
  };

  return {renderer, canvas, frame};
}

/**
 * A display on an adopted renderer stub, see {@link makeRenderer}. Every call builds its own
 * renderer: the rAF driver hangs off the renderer in a WeakMap, so no two tests share one.
 */
function makeDisplay(options?: DisplayParameters, init?: () => Promise<unknown>, backend?: object) {
  return makeDisplayOn(makeRenderer(init, backend), options);
}

/**
 * {@link makeDisplay} on a canvas stub that carries `canvasProps` as well — an `ownerDocument`,
 * say, or a `getAttribute()` that answers `resize-to`.
 */
function makeDisplayOnCanvas(canvasProps: object, options?: DisplayParameters) {
  const made = makeRenderer();
  Object.assign(made.canvas, canvasProps);
  return makeDisplayOn(made, options);
}

function makeDisplayOn({renderer, canvas, frame}: ReturnType<typeof makeRenderer>, options?: DisplayParameters) {
  const display = new Display(renderer as unknown as WebGPURenderer, options);
  displays.push(display);

  const events: string[] = [];
  for (const name of LIFECYCLE_EVENTS) {
    on(display, name, () => {
      events.push(name);
    });
  }

  return {display, renderer, canvas, events, frame};
}

// the listener the display or its fullscreen controller added last to the document stub for `type`
function documentListener(type: string): (() => void) | undefined {
  return doc.addEventListener.mock.calls.filter(([t]) => t === type).at(-1)?.[1];
}

// as the browser does it: `element` becomes the fullscreen element of the document, and every
// listener the document holds for fullscreenchange hears it — the display's and the controller's
function fireFullscreenChange(element: unknown) {
  doc.fullscreenElement = element;
  doc.dispatch('fullscreenchange');
}

// lets every reaction to an already settled promise run, the ones they queue in turn included
const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

describe('Display', () => {
  beforeEach(() => {
    doc = Object.assign(makeEventTarget(), {hidden: false, head: {}});
    getComputedStyleStub = vi.fn(() => ({
      getPropertyValue: (name: string) => (name === 'box-sizing' ? 'border-box' : ''),
    }));

    // the global performance, so a spy on performance.now() reaches renderFrame() as well
    vi.stubGlobal('window', {devicePixelRatio: 1, performance});
    vi.stubGlobal('getComputedStyle', getComputedStyleStub);
    vi.stubGlobal('document', doc);
  });

  afterEach(() => {
    for (const display of displays.splice(0)) {
      display.dispose();
    }
    // the configuration restores spies, not globals
    vi.unstubAllGlobals();
  });

  describe('start()', () => {
    it('emits init before start, both before its promise resolves, and replays them to a late listener in that order', async () => {
      const {display, events} = makeDisplay();

      await display.start().then(() => {
        events.push('resolved');
      });

      expect(events).toEqual([OnDisplayInit, OnDisplayStart, 'resolved']);

      // one subscription for both names: a replay batch goes out in the order the retained
      // values were written, which is the order the display emitted them in
      const late: string[] = [];
      on(display, {
        [OnDisplayInit]: () => {
          late.push(OnDisplayInit);
        },
        [OnDisplayStart]: () => {
          late.push(OnDisplayStart);
        },
      });

      expect(late).toEqual([OnDisplayInit, OnDisplayStart]);
    });

    it('pausing and un-pausing a running display emits pause, then restart and start, and no second init', async () => {
      const {display, events} = makeDisplay();
      await display.start();
      events.length = 0;

      display.pause = true;

      expect(events).toEqual([OnDisplayPause]);
      expect(display.pause).toBe(true);

      display.pause = false;

      expect(events).toEqual([OnDisplayPause, OnDisplayRestart, OnDisplayStart]);
      expect(display.isRunning).toBe(true);
    });

    it('a stop() while start() waits for the renderer keeps the display from starting', async () => {
      const {display, events} = makeDisplay();

      const started = display.start();
      display.stop();

      await expect(started).resolves.toBe(display);
      expect(events).toEqual([]);
      expect(display.isRunning).toBe(false);
      expect(display.frameLoop.subscriptionCount).toBe(0);
    });

    it('a pause = true while start() waits for the renderer keeps the display from starting', async () => {
      const {display, events} = makeDisplay();

      const started = display.start();
      display.pause = true;

      await expect(started).resolves.toBe(display);
      expect(events).toEqual([]);
      expect(display.isRunning).toBe(false);
      expect(display.frameLoop.subscriptionCount).toBe(0);
    });

    it('a pause = false after a pause = true while start() waits lets the display start', async () => {
      const {display, events} = makeDisplay();

      const started = display.start();
      display.pause = true;
      display.pause = false;

      await expect(started).resolves.toBe(display);
      expect(events).toEqual([OnDisplayInit, OnDisplayStart]);
      expect(display.isRunning).toBe(true);
    });

    it('a stop() inside beforeStartCallback keeps the display from starting', async () => {
      const {display, events} = makeDisplay();

      await display.start(() => {
        display.stop();
      });

      expect(events).toEqual([]);
      expect(display.isRunning).toBe(false);
      expect(display.frameLoop.subscriptionCount).toBe(0);
    });

    it('a stop() before start() does not keep start() from starting the display', async () => {
      const {display, events} = makeDisplay();

      display.stop();
      await display.start();

      expect(events).toEqual([OnDisplayInit, OnDisplayStart]);
      expect(display.isRunning).toBe(true);
    });

    it('a display stopped before its first start answers pause = true, and false after pause = false', () => {
      const {display} = makeDisplay();

      display.stop();

      expect(display.pause).toBe(true);

      display.pause = false;

      expect(display.pause).toBe(false);

      display.pause = true;

      expect(display.pause).toBe(true);
    });

    it('a stop() while start() waits keeps pause at true', async () => {
      const {display} = makeDisplay();

      const started = display.start();
      display.stop();
      await started;

      expect(display.pause).toBe(true);
      expect(display.isRunning).toBe(false);
    });

    it('a disposed display that never ran answers pause = true', () => {
      const {display} = makeDisplay();

      display.dispose();

      expect(display.pause).toBe(true);
    });

    it('a stop() inside an init listener holds the display in the pause', async () => {
      const {display, events} = makeDisplay();
      once(display, OnDisplayInit, () => {
        display.stop();
      });

      await display.start();

      expect(events).toEqual([OnDisplayInit, OnDisplayPause]);
      expect(display.isRunning).toBe(false);
      expect(display.pause).toBe(true);
      expect(display.frameLoop.subscriptionCount).toBe(0);

      display.pause = false;

      expect(events).toEqual([OnDisplayInit, OnDisplayPause, OnDisplayRestart, OnDisplayStart]);
      expect(display.isRunning).toBe(true);
    });

    it('a stop() inside a restart listener holds the display in the pause', async () => {
      const {display, events} = makeDisplay();
      await display.start();
      display.pause = true;
      events.length = 0;
      // once, or the display could never run again
      once(display, OnDisplayRestart, () => {
        display.stop();
      });

      display.pause = false;

      expect(events).toEqual([OnDisplayRestart, OnDisplayPause]);
      expect(display.isRunning).toBe(false);
      expect(display.pause).toBe(true);
      expect(display.frameLoop.subscriptionCount).toBe(0);

      display.pause = false;

      expect(events).toEqual([OnDisplayRestart, OnDisplayPause, OnDisplayRestart, OnDisplayStart]);
      expect(display.isRunning).toBe(true);
    });

    it('a pause = true and a pause = false inside a restart listener restart the display once', async () => {
      const {display, events} = makeDisplay();
      await display.start();
      display.pause = true;
      events.length = 0;
      once(display, OnDisplayRestart, () => {
        display.pause = true;
        display.pause = false;
      });

      display.pause = false;

      expect(events).toEqual([OnDisplayRestart, OnDisplayStart]);
      expect(display.isRunning).toBe(true);
    });

    it('an init listener that throws rejects start(), and the next start() emits init to every listener', async () => {
      const {display, events} = makeDisplay();

      const error = new Error('init listener');
      let fail = true;
      on(display, OnDisplayInit, () => {
        if (fail) throw error;
      });

      const after: string[] = [];
      on(display, OnDisplayInit, () => {
        after.push(OnDisplayInit);
      });

      await expect(display.start()).rejects.toBe(error);

      expect(events).toEqual([OnDisplayInit]);
      expect(after).toEqual([]);
      expect(display.isRunning).toBe(false);
      expect(display.frameLoop.subscriptionCount).toBe(0);

      fail = false;
      await display.start();

      expect(events).toEqual([OnDisplayInit, OnDisplayInit, OnDisplayStart]);
      expect(after).toEqual([OnDisplayInit]);
      expect(display.isRunning).toBe(true);

      // a start that went through leaves init retained for a listener attached afterwards
      const late: string[] = [];
      on(display, OnDisplayInit, () => {
        late.push(OnDisplayInit);
      });

      expect(late).toEqual([OnDisplayInit]);
    });

    it('a restart listener that throws rejects start(), and the next start() emits restart again', async () => {
      const {display, events} = makeDisplay();
      await display.start();
      display.pause = true;

      const error = new Error('restart listener');
      let fail = true;
      on(display, OnDisplayRestart, () => {
        if (fail) throw error;
      });
      events.length = 0;

      await expect(display.start()).rejects.toBe(error);

      expect(events).toEqual([OnDisplayRestart]);
      expect(display.isRunning).toBe(false);

      fail = false;
      await display.start();

      expect(events).toEqual([OnDisplayRestart, OnDisplayRestart, OnDisplayStart]);
      expect(display.isRunning).toBe(true);
    });

    it('a start listener that throws rejects start(), pauses the display, and every start listener hears start', async () => {
      const {display, events} = makeDisplay();

      const error = new Error('start listener');
      let fail = true;
      on(display, OnDisplayStart, () => {
        if (fail) throw error;
      });

      const after: string[] = [];
      on(display, OnDisplayStart, () => {
        after.push(OnDisplayStart);
      });

      await expect(display.start()).rejects.toBe(error);

      expect(events).toEqual([OnDisplayInit, OnDisplayStart, OnDisplayPause]);
      expect(after).toEqual([OnDisplayStart]);
      expect(display.isRunning).toBe(false);
      expect(display.pause).toBe(true);
      expect(display.frameLoop.subscriptionCount).toBe(0);

      // the display did not stay started, so a listener attached now hears no start
      const late: string[] = [];
      on(display, OnDisplayStart, () => {
        late.push(OnDisplayStart);
      });
      expect(late).toEqual([]);

      fail = false;
      events.length = 0;
      await display.start();

      expect(events).toEqual([OnDisplayRestart, OnDisplayStart]);
      expect(late).toEqual([OnDisplayStart]);
      expect(display.isRunning).toBe(true);
    });

    it('two start listeners that throw reject start() with an AggregateError of both errors', async () => {
      const {display} = makeDisplay();

      const first = new Error('first start listener');
      const second = new Error('second start listener');
      on(display, OnDisplayStart, () => {
        throw first;
      });
      on(display, OnDisplayStart, () => {
        throw second;
      });

      const rejection = await display.start().then(
        () => undefined,
        (error: unknown) => error,
      );

      expect(rejection).toBeInstanceOf(AggregateError);
      expect((rejection as AggregateError).errors).toEqual([first, second]);
      expect(display.isRunning).toBe(false);
      expect(display.pause).toBe(true);
    });

    it('a pause listener that throws: every pause listener hears pause, and pause = true throws its error', async () => {
      const {display} = makeDisplay();
      await display.start();

      const error = new Error('pause listener');
      on(display, OnDisplayPause, () => {
        throw error;
      });
      const after: string[] = [];
      on(display, OnDisplayPause, () => {
        after.push(OnDisplayPause);
      });

      expect(() => {
        display.pause = true;
      }).toThrow(error);
      expect(after).toEqual([OnDisplayPause]);
      expect(display.isRunning).toBe(false);
      expect(display.frameLoop.subscriptionCount).toBe(0);
    });

    it('two pause listeners that throw make pause = true throw an AggregateError of both errors', async () => {
      const {display} = makeDisplay();
      await display.start();

      const first = new Error('first pause listener');
      const second = new Error('second pause listener');
      on(display, OnDisplayPause, () => {
        throw first;
      });
      on(display, OnDisplayPause, () => {
        throw second;
      });

      let thrown: unknown;
      try {
        display.pause = true;
      } catch (error) {
        thrown = error;
      }

      expect(thrown).toBeInstanceOf(AggregateError);
      expect((thrown as AggregateError).errors).toEqual([first, second]);
    });

    it('a start listener and a pause listener that throw reject start() with an AggregateError of both errors, and every pause listener hears pause', async () => {
      const {display, events} = makeDisplay();

      const startError = new Error('start listener');
      const pauseError = new Error('pause listener');
      let fail = true;
      on(display, OnDisplayStart, () => {
        if (fail) throw startError;
      });
      on(display, OnDisplayPause, () => {
        if (fail) throw pauseError;
      });
      const after: string[] = [];
      on(display, OnDisplayPause, () => {
        after.push(OnDisplayPause);
      });

      const rejection = await display.start().then(
        () => undefined,
        (error: unknown) => error,
      );

      expect(rejection).toBeInstanceOf(AggregateError);
      expect((rejection as AggregateError).errors).toEqual([startError, pauseError]);
      expect((rejection as AggregateError).cause).toBe(pauseError);
      expect(after).toEqual([OnDisplayPause]);
      expect(display.isRunning).toBe(false);
      expect(display.pause).toBe(true);
      expect(display.frameLoop.subscriptionCount).toBe(0);

      fail = false;
      events.length = 0;
      await display.start();

      expect(display.isRunning).toBe(true);
      expect(events).toEqual([OnDisplayRestart, OnDisplayStart]);
    });

    it('two start listeners and a pause listener that throw reject start() with an AggregateError of the start errors and the pause error', async () => {
      const {display} = makeDisplay();

      const first = new Error('first start listener');
      const second = new Error('second start listener');
      const pauseError = new Error('pause listener');
      on(display, OnDisplayStart, () => {
        throw first;
      });
      on(display, OnDisplayStart, () => {
        throw second;
      });
      on(display, OnDisplayPause, () => {
        throw pauseError;
      });

      const rejection = await display.start().then(
        () => undefined,
        (error: unknown) => error,
      );

      expect(rejection).toBeInstanceOf(AggregateError);
      const {errors} = rejection as AggregateError;
      expect(errors).toHaveLength(2);
      expect(errors[0]).toBeInstanceOf(AggregateError);
      expect((errors[0] as AggregateError).errors).toEqual([first, second]);
      expect(errors[1]).toBe(pauseError);
    });

    it('rejects with the error of an init that fails, and the error event carries the same error', async () => {
      const failure = new Error('no adapter');
      const {display, events} = makeDisplay(undefined, () => Promise.reject(failure));

      await expect(display.start()).rejects.toBe(failure);

      const errors: unknown[] = [];
      on(display, OnDisplayError, (error: unknown) => {
        errors.push(error);
      });

      expect(errors).toEqual([failure]);
      expect(events).toEqual([]);
    });

    it('lets every listener of OnDisplayError hear the error, also behind one that throws', async () => {
      const failure = new Error('no adapter');
      const thrown = new Error('a listener of the error event that throws');
      const unhandled: unknown[] = [];
      const onUnhandled = (reason: unknown) => {
        unhandled.push(reason);
      };
      process.on('unhandledRejection', onUnhandled);
      // eventize reports the listener that throws on the console
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      try {
        const {display} = makeDisplay(undefined, () => Promise.reject(failure));
        const heard: unknown[] = [];
        display.onError(() => {
          throw thrown;
        });
        display.onError((error) => {
          heard.push(error);
        });

        await expect(display.start()).rejects.toBe(failure);
        // a rejection nobody handles is reported once the microtasks of this task have run
        await new Promise((resolve) => setTimeout(resolve, 0));

        expect(heard, 'the listener behind the one that throws').toEqual([failure]);
        expect(unhandled, 'unhandled rejections').toEqual([]);
      } finally {
        process.off('unhandledRejection', onUnhandled);
        warn.mockRestore();
      }
    });
  });

  describe('frame loop', () => {
    it('keeps the display on its frame loop only while it runs', async () => {
      const {display, renderer} = makeDisplay();

      expect(display.frameLoop.subscriptionCount, 'after the constructor').toBe(0);

      await settle();

      expect(display.frameLoop.subscriptionCount, 'after the init, before start()').toBe(0);

      await display.start();

      expect(display.frameLoop.subscriptionCount, 'running').toBe(1);

      display.pause = true;

      expect(display.frameLoop.subscriptionCount, 'paused').toBe(0);
      expect(renderer.setAnimationLoop).toHaveBeenLastCalledWith(null);

      display.pause = false;

      expect(display.frameLoop.subscriptionCount, 'running again').toBe(1);

      display.dispose();

      expect(display.frameLoop.subscriptionCount, 'disposed').toBe(0);
    });

    it('stops the animation loop of three as the display goes into the pause, and starts it again once as it runs', async () => {
      const {display, renderer} = makeDisplay();
      const animation = {start: vi.fn(), stop: vi.fn()};
      Object.assign(renderer, {_animation: animation});

      await display.start();

      // the display starts no loop it does not hold: three starts its own from setAnimationLoop()
      // with the callback of the frame loop
      expect(animation.start, 'after start()').not.toHaveBeenCalled();
      expect(animation.stop, 'after start()').not.toHaveBeenCalled();

      display.pause = true;

      expect(animation.stop, 'paused').toHaveBeenCalledTimes(1);

      display.pause = false;

      expect(animation.start, 'running again').toHaveBeenCalledTimes(1);
      // three runs the first tick of a loop it starts right away, and the display is not on its
      // frame loop yet then
      expect(animation.start.mock.invocationCallOrder[0]).toBeLessThan(
        renderer.setAnimationLoop.mock.invocationCallOrder.at(-1)!,
      );

      display.pause = false;

      expect(animation.start, 'a second pause = false').toHaveBeenCalledTimes(1);
      expect(animation.stop, 'a second pause = false').toHaveBeenCalledTimes(1);
    });

    it('holds the animation loop of three through a start of it in the pause, and hands start() back as it runs', async () => {
      const {display, renderer} = makeDisplay();
      const originalStart = vi.fn();
      const animation = {start: originalStart, stop: vi.fn()};
      Object.assign(renderer, {_animation: animation});
      await display.start();

      display.pause = true;

      // as three calls it from render(), compute() and setAnimationLoop() with a callback
      animation.start();
      animation.start();

      expect(originalStart, 'a start in the pause').not.toHaveBeenCalled();

      display.pause = false;

      expect(originalStart, 'running again').toHaveBeenCalledTimes(1);
      expect(animation.start, 'running again').toBe(originalStart);

      animation.start();

      expect(originalStart, 'a start while running').toHaveBeenCalledTimes(2);
    });

    it('hands start() of the animation loop of three back without a call as a paused display is disposed', async () => {
      const {display, renderer} = makeDisplay();
      const originalStart = vi.fn();
      const animation = {start: originalStart, stop: vi.fn()};
      Object.assign(renderer, {_animation: animation});
      await display.start();

      display.pause = true;
      animation.start();
      display.dispose();

      expect(animation.start, 'disposed').toBe(originalStart);
      expect(originalStart, 'disposed').not.toHaveBeenCalled();
    });

    it('leaves the animation loop of three running while another frame loop runs on the renderer', async () => {
      const {display, renderer} = makeDisplay();
      const animation = {start: vi.fn(), stop: vi.fn()};
      Object.assign(renderer, {_animation: animation});
      await display.start();

      const other = new FrameLoop(0, renderer);
      const target = {[FrameLoop.OnFrame]() {}};
      other.start(target);

      display.pause = true;

      expect(animation.stop).not.toHaveBeenCalled();

      display.pause = false;

      expect(animation.start).not.toHaveBeenCalled();

      other.stop(target);
    });

    it('stops the animation loop of three for a display that goes into the pause as it starts', async () => {
      // the constructor reads the visibility of the document
      doc.hidden = true;
      const {display, renderer, events} = makeDisplay();
      const animation = {start: vi.fn(), stop: vi.fn()};
      Object.assign(renderer, {_animation: animation});

      await display.start();

      expect(events).toEqual([OnDisplayPause]);
      expect(animation.stop).toHaveBeenCalledTimes(1);

      const [, listener] = doc.addEventListener.mock.calls.find(([type]) => type === 'visibilitychange')!;
      doc.hidden = false;
      listener();

      expect(animation.start).toHaveBeenCalledTimes(1);
      expect(display.isRunning).toBe(true);
    });

    it('a stop() before the first start() stops the animation loop of three once the renderer is up, and pause = false starts it again once', async () => {
      const animation = {start: vi.fn(), stop: vi.fn()};
      let finishInit!: () => void;
      const {display, renderer} = makeDisplay(
        undefined,
        () =>
          new Promise<void>((resolve) => {
            finishInit = resolve;
          }),
      );

      display.stop();

      // three builds its animation loop in init()
      Object.assign(renderer, {_animation: animation});
      finishInit();
      await settle();

      expect(display.pause).toBe(true);
      expect(animation.stop, 'once the renderer is up').toHaveBeenCalledTimes(1);

      display.pause = false;

      expect(animation.start, 'pause = false').toHaveBeenCalledTimes(1);

      display.pause = false;

      expect(animation.start, 'a second pause = false').toHaveBeenCalledTimes(1);
      expect(animation.stop, 'a second pause = false').toHaveBeenCalledTimes(1);
    });

    it('a pause = true before the first start() stops the animation loop of three right away, and start() starts it again once', async () => {
      const {display, renderer} = makeDisplay();
      const animation = {start: vi.fn(), stop: vi.fn()};
      Object.assign(renderer, {_animation: animation});
      await settle();

      display.pause = true;

      expect(animation.stop, 'pause = true').toHaveBeenCalledTimes(1);

      display.pause = true;

      expect(animation.stop, 'a second pause = true').toHaveBeenCalledTimes(1);

      await display.start();

      expect(display.isRunning).toBe(true);
      expect(animation.start).toHaveBeenCalledTimes(1);
      expect(animation.stop).toHaveBeenCalledTimes(1);
    });

    it('a stop() while the first start() waits stops the animation loop of three, and the next start() starts it again once', async () => {
      // held apart from the stub: while the display holds the loop still, start() is its cover
      const start = vi.fn();
      const animation = {start, stop: vi.fn()};
      let finishInit!: () => void;
      const {display, renderer} = makeDisplay(
        undefined,
        () =>
          new Promise<void>((resolve) => {
            finishInit = resolve;
          }),
      );

      const started = display.start();
      display.stop();
      Object.assign(renderer, {_animation: animation});
      finishInit();
      await started;

      expect(display.isRunning).toBe(false);
      expect(display.pause).toBe(true);
      expect(animation.stop).toHaveBeenCalledTimes(1);
      expect(start).not.toHaveBeenCalled();

      await display.start();

      expect(display.isRunning).toBe(true);
      expect(animation.start).toHaveBeenCalledTimes(1);
      expect(animation.stop).toHaveBeenCalledTimes(1);
    });

    it('an init listener that throws after a stop() before the first start() leaves the animation loop of three running, as pause answers false', async () => {
      const {display, renderer} = makeDisplay();
      const animation = {start: vi.fn(), stop: vi.fn()};
      Object.assign(renderer, {_animation: animation});
      const error = new Error('init listener');
      on(display, OnDisplayInit, () => {
        throw error;
      });

      display.stop();
      await settle();

      expect(animation.stop).toHaveBeenCalledTimes(1);

      await expect(display.start()).rejects.toBe(error);

      expect(display.isRunning).toBe(false);
      expect(display.pause).toBe(false);
      expect(animation.start).toHaveBeenCalledTimes(1);
    });

    it('dispose() of a display that has not started stops the animation loop of three, as it does for a running display', async () => {
      const {display, renderer} = makeDisplay();
      const animation = {start: vi.fn(), stop: vi.fn()};
      Object.assign(renderer, {_animation: animation});
      await settle();

      display.dispose();

      expect(display.pause).toBe(true);
      expect(animation.stop).toHaveBeenCalledTimes(1);
      expect(animation.start).not.toHaveBeenCalled();
    });

    it('lets no time pass for a frame whose timestamp lies before the start', async () => {
      // the chronometer reads its start time in a field initializer and in the constructor
      vi.spyOn(performance, 'now').mockReturnValue(1000);
      const {display, frame} = makeDisplay();
      await display.start();

      frame(990);

      expect(display.deltaTime).toBe(0);
      expect(display.now).toBe(0);

      frame(1010);

      expect(display.deltaTime).toBeCloseTo(0.01);
    });

    it('hands the render frame the delta before maxDeltaTime cuts it as rawDeltaTime', async () => {
      vi.spyOn(performance, 'now').mockReturnValue(1000);
      const {display, frame} = makeDisplay();
      await display.start();
      const props: DisplayEventProps[] = [];
      on(display, OnDisplayRenderFrame, (p: DisplayEventProps) => {
        props.push(p);
      });

      frame(1050);
      frame(1100);

      expect(props).toHaveLength(2);
      for (const p of props) {
        expect(p.deltaTime).toBeCloseTo(1 / 30);
        expect(p.rawDeltaTime).toBeCloseTo(0.05);
      }
    });

    it('lets a FixedFrameLoop keep up with the wall clock on a display at 20 fps', async () => {
      vi.spyOn(performance, 'now').mockReturnValue(1000);
      const {display, frame} = makeDisplay();
      const sim = new FixedFrameLoop(display);
      await display.start();

      for (let i = 1; i <= 20; i++) {
        frame(1000 + i * 50);
      }

      // one second of wall clock; maxDeltaTime cuts every frame of the display to 1/30
      expect(Math.abs(sim.tickTime - 1)).toBeLessThanOrEqual(sim.fixedDelta);
    });

    it('a frame of its own while the display pauses lets no time pass: deltaTime and rawDeltaTime are 0, now stays, and a FixedFrameLoop does not tick', async () => {
      vi.spyOn(performance, 'now').mockReturnValue(1000);
      const {display, frame} = makeDisplay();
      const sim = new FixedFrameLoop(display);
      await display.start();
      frame(1016);
      display.stop();

      const nowBefore = display.now;
      const tickNo = sim.tickNo;
      const props: DisplayEventProps[] = [];
      on(display, OnDisplayRenderFrame, (p: DisplayEventProps) => {
        props.push({...p});
      });

      display.renderFrame(1100);
      display.renderFrame(1200);
      display.renderFrame(1300);

      expect(props).toHaveLength(3);
      for (const p of props) {
        expect(p.deltaTime).toBe(0);
        expect(p.rawDeltaTime).toBe(0);
        expect(p.now).toBeCloseTo(nowBefore, 9);
      }
      expect(sim.tickNo).toBe(tickNo);
    });

    it('maxFps holds back the frames that come in faster than it allows', async () => {
      const frameInterval = 1000 / 60;

      const renderFrames = async (options?: DisplayParameters) => {
        const {display, frame} = makeDisplay(options);
        await display.start();
        let count = 0;
        on(display, OnDisplayRenderFrame, () => {
          count += 1;
        });
        for (let i = 0; i < 10; i++) {
          frame(1000 + i * frameInterval);
        }
        return count;
      };

      // the first tick lays the grid at 1000 + n * 1000/30, and a tick within 2% of an interval
      // before its slot counts as on time: every second tick of a 60 Hz stream lands on a slot
      expect(await renderFrames({maxFps: 30})).toBe(5);
      expect(await renderFrames()).toBe(10);
    });

    it.each([0, undefined, null])('a maxFps of %s gives the frame loop no limit', async (maxFps) => {
      const {display, frame} = makeDisplay({maxFps: maxFps as number | undefined});
      await display.start();
      let count = 0;
      on(display, OnDisplayRenderFrame, () => {
        count += 1;
      });
      for (let i = 0; i < 10; i++) {
        frame(1000 + i * 16);
      }

      expect(count, 'every frame comes through').toBe(10);
    });

    it.each([NaN, -1, Infinity])('refuses a maxFps of %s with a RangeError, before it builds a renderer', (maxFps) => {
      class StubElement {}
      const canvas = Object.assign(new StubElement(), makeCanvas(), {
        tagName: 'CANVAS',
        style: {getPropertyValue: () => '', getPropertyPriority: () => ''},
        ownerDocument: {...doc, defaultView: {HTMLElement: StubElement, devicePixelRatio: 1, performance}},
      });
      const createRenderer = vi.fn((_params: object) => makeRenderer().renderer as unknown as WebGPURenderer);

      expect(
        () =>
          new Display(canvas as unknown as HTMLElement, {
            maxFps,
            createRenderer: createRenderer as unknown as DisplayParameters['createRenderer'],
          }),
      ).toThrow(new RangeError(`new Display(): maxFps must be a finite number of 0 or more, got ${maxFps}`));
      expect(createRenderer).not.toHaveBeenCalled();
    });

    it('resizePollIntervalMs spaces out the measurements of the frames', async () => {
      const now = vi.spyOn(performance, 'now').mockReturnValue(5000);
      const {display, canvas, frame} = makeDisplay();
      display.resizePollIntervalMs = 100;
      await display.start();

      frame(5000);
      const measured = canvas.getBoundingClientRect.mock.calls.length;

      now.mockReturnValue(5050);
      frame(5050);

      expect(canvas.getBoundingClientRect.mock.calls.length, 'within the interval').toBe(measured);

      now.mockReturnValue(5100);
      frame(5100);

      expect(canvas.getBoundingClientRect.mock.calls.length, 'once the interval is over').toBe(measured + 1);
    });

    it('a resize() of your own measures within resizePollIntervalMs, and leaves the measurements of the frames where they were', async () => {
      const now = vi.spyOn(performance, 'now').mockReturnValue(5000);
      const {display, canvas, frame} = makeDisplay();
      display.resizePollIntervalMs = 1000;
      await display.start();

      frame(5000);

      expect(display.width).toBe(320);

      canvas.getBoundingClientRect.mockReturnValue({width: 640, height: 400});
      now.mockReturnValue(5500);
      display.resize();

      expect(display.width, 'right after resize()').toBe(640);

      canvas.getBoundingClientRect.mockReturnValue({width: 800, height: 400});
      now.mockReturnValue(6000);
      frame(6000);

      expect(display.width, 'the frame one interval after the last measurement of a frame').toBe(800);
    });

    it('a listener of OnDisplayRenderFrame that throws keeps the frame from no listener behind it, and renderFrame() throws its error afterwards', async () => {
      const {display} = makeDisplay();
      await display.start();
      const error = new Error('a frame listener that throws');
      display.onRenderFrame(() => {
        throw error;
      });
      // where an AdaptiveResolution listens
      const behind = vi.fn();
      on(display, OnDisplayRenderFrame, Priority.Low, behind);

      let thrown: unknown;
      try {
        display.renderFrame(1000);
      } catch (caught) {
        thrown = caught;
      }

      expect(behind, 'the listener behind it').toHaveBeenCalledTimes(1);
      expect(thrown).toBe(error);
    });

    it('a listener of OnDisplayResize that throws keeps the frame from neither its OnDisplayRenderFrame nor the retained size', async () => {
      const {display, canvas} = makeDisplay();
      await display.start();
      const error = new Error('a resize listener that throws');
      let throws = false;
      display.onResize(() => {
        if (throws) throw error;
      });
      const resizedBehind = vi.fn();
      on(display, OnDisplayResize, Priority.Low, resizedBehind);
      const rendered = vi.fn();
      display.onRenderFrame(rendered);
      display.renderFrame(1000);

      throws = true;
      canvas.getBoundingClientRect.mockReturnValue({width: 640, height: 400});
      let thrown: unknown;
      try {
        display.renderFrame(1100);
      } catch (caught) {
        thrown = caught;
      }

      expect(thrown).toBe(error);
      expect(rendered, 'the OnDisplayRenderFrame of both frames').toHaveBeenCalledTimes(2);
      expect(resizedBehind, 'the resize listener behind it').toHaveBeenLastCalledWith(expect.objectContaining({width: 640}));
      const late = vi.fn();
      on(display, OnDisplayResize, late);
      expect(late, 'the retained size').toHaveBeenCalledWith(expect.objectContaining({width: 640}));
    });

    it('listeners of OnDisplayResize and of OnDisplayRenderFrame that throw in one frame come out as one AggregateError, the resize first', async () => {
      const {display} = makeDisplay();
      await display.start();
      const resizeError = new Error('a resize listener that throws');
      const frameError = new Error('a frame listener that throws');
      display.onResize(() => {
        throw resizeError;
      });
      display.onRenderFrame(() => {
        throw frameError;
      });

      let thrown: unknown;
      try {
        display.renderFrame(1000);
      } catch (caught) {
        thrown = caught;
      }

      expect(thrown).toBeInstanceOf(AggregateError);
      expect((thrown as AggregateError).errors).toEqual([resizeError, frameError]);
      expect((thrown as AggregateError).message).toBe(
        'Display#renderFrame(): listeners of OnDisplayResize and of OnDisplayRenderFrame threw',
      );
    });
  });

  describe('resize()', () => {
    beforeEach(() => {
      // the warning about MaxResolution goes out once per module instance and is not what these
      // cases look at
      vi.spyOn(console, 'warn').mockImplementation(() => {});
    });

    // the constructor calls resize(), so the pixel ratio has to be in place before makeDisplay()
    const stubDevicePixelRatio = (devicePixelRatio: number) => {
      vi.stubGlobal('window', {devicePixelRatio, performance});
    };

    it('leaves a canvas apart from the document unread and measures it 0 × 0, and measures it once it is in', () => {
      const {display, canvas} = makeDisplayOnCanvas({isConnected: false});

      expect(canvas.getBoundingClientRect, 'getBoundingClientRect()').not.toHaveBeenCalled();
      expect(getComputedStyleStub, 'getComputedStyle()').not.toHaveBeenCalled();
      expect(display.width).toBe(0);
      expect(display.height).toBe(0);

      Object.assign(canvas, {isConnected: true});
      display.resize();

      expect(display.width).toBe(320);
      expect(display.height).toBe(200);
    });

    it('clamps the drawing buffer to MaxResolution in device pixels', () => {
      stubDevicePixelRatio(2);
      const {display, renderer} = makeDisplay({resizeTo: () => [5000, 100]});

      expect(renderer.setDrawingBufferSize).toHaveBeenLastCalledWith(4096, 100, 2);
      expect(display.width).toBe(4096);
      expect(display.height).toBe(100);
    });

    it('rounds a clamped size down, so the drawing buffer stays within MaxResolution at a fractional pixel ratio', () => {
      stubDevicePixelRatio(3);
      const {renderer} = makeDisplay({resizeTo: () => [5000, 50], maxPixelRatio: 0});

      // Math.floor(2730 * 3) is 8190
      expect(renderer.setDrawingBufferSize).toHaveBeenLastCalledWith(2730, 50, 3);
    });

    it('holds the drawing buffer itself to MaxResolution while pixelZoom is above 0', () => {
      stubDevicePixelRatio(1);
      const {display, renderer, canvas} = makeDisplay({resizeTo: () => [20000, 100]});

      display.pixelZoom = 2;
      display.resize();

      // 10000 pixels of the buffer would fit, and the canvas takes the size of the 8192 it gets
      expect(renderer.setDrawingBufferSize).toHaveBeenLastCalledWith(8192, 50, 1);
      expect(canvas.style).toMatchObject({width: '16384px', height: '100px'});
    });

    describe('maxPixels and resolutionScale', () => {
      it('bounds the pixel ratio by a budget of pixels, rounded down to an eighth', () => {
        stubDevicePixelRatio(2);
        const {display, renderer} = makeDisplay({resizeTo: () => [3840, 2160], maxPixels: 3_000_000});

        // sqrt(3 000 000 / 8 294 400) is 0.601
        expect(display.pixelRatio).toBe(0.5);
        expect(renderer.setDrawingBufferSize).toHaveBeenLastCalledWith(3840, 2160, 0.5);
      });

      it('holds maxPixels after a resolutionScale above 1', () => {
        stubDevicePixelRatio(2);
        const {display, renderer} = makeDisplay({resizeTo: () => [3840, 2160], maxPixels: 3_000_000});

        display.resolutionScale = 2;
        display.resize();

        // 0.601 × 2 is 1.202, and the budget holds it to 0.601
        expect(renderer.setDrawingBufferSize).toHaveBeenLastCalledWith(3840, 2160, 0.5);
      });

      it('keeps the buffer within the budget', () => {
        stubDevicePixelRatio(1);
        const {display} = makeDisplay({resizeTo: () => [1920, 1080], maxPixels: 1_000_000});

        // sqrt(1 000 000 / 2 073 600) is 0.694
        expect(display.pixelRatio).toBe(0.625);
        expect(1920 * 0.625 * 1080 * 0.625).toBeLessThanOrEqual(1_000_000);
      });

      it('leaves the pixel ratio alone where the budget is not what bounds it', () => {
        stubDevicePixelRatio(2.625);
        const {display} = makeDisplay({maxPixels: 3_000_000, maxPixelRatio: 0});

        // 320 × 200 at the ratio of the screen is 441 000 pixels
        expect(display.pixelRatio).toBe(2.625);
      });

      it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY])('takes a maxPixels of %s as no budget', (maxPixels) => {
        stubDevicePixelRatio(2);
        const {display} = makeDisplay({resizeTo: () => [3840, 2160], maxPixels});

        expect(display.pixelRatio).toBe(2);
      });

      it('multiplies the pixel ratio by resolutionScale, rounded down to an eighth', () => {
        stubDevicePixelRatio(2);
        const {display, renderer} = makeDisplay();

        display.resolutionScale = 0.75;
        display.resize();
        expect(renderer.setDrawingBufferSize).toHaveBeenLastCalledWith(320, 200, 1.5);

        display.resolutionScale = 0.8;
        display.resize();
        expect(display.pixelRatio, '1.6 rounded down').toBe(1.5);

        display.resolutionScale = 0.01;
        display.resize();
        expect(display.pixelRatio, 'at least an eighth').toBe(0.125);
      });

      it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY])('takes a resolutionScale of %s as 1', (resolutionScale) => {
        stubDevicePixelRatio(2.625);
        const {display} = makeDisplay({maxPixelRatio: 0});

        display.resolutionScale = resolutionScale;
        display.resize();

        expect(display.pixelRatio).toBe(2.625);
      });

      it('scales the ratio the budget leaves', () => {
        stubDevicePixelRatio(2);
        const {display} = makeDisplay({resizeTo: () => [3840, 2160], maxPixels: 3_000_000});

        display.resolutionScale = 0.5;
        display.resize();

        // 0.601 × 0.5 is 0.300
        expect(display.pixelRatio).toBe(0.25);
      });

      it('answers with pixelRatioAt() the ratio a resolutionScale would give, at the size of the last measurement', () => {
        stubDevicePixelRatio(2);
        const {display} = makeDisplay({resizeTo: () => [3840, 2160], maxPixels: 3_000_000});

        expect(display.pixelRatioAt(1)).toBe(0.5);
        expect(display.pixelRatioAt(0.875), '0.526 rounded down').toBe(0.5);
        expect(display.pixelRatioAt(0.75)).toBe(0.375);
        expect(display.pixelRatioAt(0.5)).toBe(0.25);

        display.pixelZoom = 2;
        display.resize();

        for (const scale of [1, 0.875, 0.75, 0.5]) {
          expect(display.pixelRatioAt(scale), `${scale} under a pixelZoom`).toBe(1);
        }
        expect(display.resolutionScale, 'its own scale').toBe(1);
      });

      it('raises the whole zoom under a pixelZoom until the buffer stays within the budget', () => {
        stubDevicePixelRatio(2);
        const {display, renderer} = makeDisplay({resizeTo: () => [1000, 500], maxPixels: 100_000});

        display.pixelZoom = 1;
        display.resize();

        // 2000 × 1000 device pixels, and sqrt(2 000 000 / 100 000) is 4.47
        expect(display.devicePixelZoom).toBe(5);
        expect(renderer.setDrawingBufferSize).toHaveBeenLastCalledWith(400, 200, 1);
      });

      it('leaves the zoom alone where the budget holds it already', () => {
        stubDevicePixelRatio(2);
        const {display} = makeDisplay({resizeTo: () => [1000, 500], maxPixels: 100_000});

        display.pixelZoom = 4;
        display.resize();

        expect(display.devicePixelZoom).toBe(8);
      });

      it('ignores resolutionScale under a pixelZoom', () => {
        stubDevicePixelRatio(2);
        const {display, renderer} = makeDisplay();

        display.pixelZoom = 2;
        display.resolutionScale = 0.5;
        display.resize();

        expect(display.devicePixelZoom).toBe(4);
        expect(renderer.setDrawingBufferSize).toHaveBeenLastCalledWith(160, 100, 1);
      });
    });

    describe('pixelZoom in whole device pixels', () => {
      // the CSS size of the canvas, back in device pixels
      const devicePixels = (cssSize: string, ratio: number) => Number.parseFloat(cssSize) * ratio;

      it('draws every pixel of the buffer a whole number of device pixels large, and the canvas just as large as those pixels', () => {
        stubDevicePixelRatio(2.625);
        const {display, renderer, canvas} = makeDisplay({resizeTo: () => [412, 915]});

        display.pixelZoom = 2;
        display.resize();

        // 2 CSS pixels are 5.25 device pixels: 5 of them, and 1081.5 × 2401.875 device pixels
        // hold 216 × 480 of those
        expect(display.devicePixelZoom).toBe(5);
        expect(renderer.setDrawingBufferSize).toHaveBeenLastCalledWith(216, 480, 1);
        expect(display.width).toBe(216);
        expect(display.height).toBe(480);
        const style = canvas.style as {width: string; height: string};
        expect(devicePixels(style.width, 2.625)).toBeCloseTo(216 * 5, 9);
        expect(devicePixels(style.height, 2.625)).toBeCloseTo(480 * 5, 9);
      });

      it('never draws a pixel larger than the zoom asks for', () => {
        stubDevicePixelRatio(1.25);
        const {display, renderer} = makeDisplay();

        display.pixelZoom = 2;
        display.resize();

        // 2.5 device pixels rounded down, so a view that fits at a zoom of 2 still fits
        expect(display.devicePixelZoom).toBe(2);
        expect(renderer.setDrawingBufferSize).toHaveBeenLastCalledWith(200, 125, 1);
      });

      it('takes a zoom of whole device pixels divided by the ratio as exactly those device pixels', () => {
        stubDevicePixelRatio(2.625);
        const {display} = makeDisplay();

        display.pixelZoom = 4 / 2.625;
        display.resize();

        expect(display.devicePixelZoom).toBe(4);
      });

      it('draws a pixel of the buffer at least one device pixel large', () => {
        stubDevicePixelRatio(2);
        const {display, renderer} = makeDisplay();

        display.pixelZoom = 0.25;
        display.resize();

        expect(display.devicePixelZoom).toBe(1);
        expect(renderer.setDrawingBufferSize).toHaveBeenLastCalledWith(640, 400, 1);
      });

      it('is 0 without a zoom', () => {
        stubDevicePixelRatio(2);
        const {display} = makeDisplay();

        expect(display.devicePixelZoom).toBe(0);
      });

      it('follows a new device pixel ratio at the same CSS size', () => {
        vi.stubGlobal('window', {devicePixelRatio: 2, performance});
        const {display, renderer} = makeDisplay();
        display.pixelZoom = 2;
        display.resize();

        (window as {devicePixelRatio: number}).devicePixelRatio = 3;
        display.resize();

        expect(display.devicePixelZoom).toBe(6);
        expect(renderer.setDrawingBufferSize).toHaveBeenLastCalledWith(160, 100, 1);
      });

      it('keeps its size where the canvas measures itself and reads back its size on the grid of the layout', () => {
        stubDevicePixelRatio(2.625);
        const {display, canvas} = makeDisplay();
        // the layout holds a size to 1/64 CSS pixel, and reads it back rounded down
        canvas.getBoundingClientRect.mockImplementation(() => {
          const onGrid = (css: string) => Math.floor(Number.parseFloat(css) * 64) / 64;
          const style = canvas.style as {width: string; height: string};
          return {width: onGrid(style.width), height: onGrid(style.height)};
        });
        Object.assign(canvas.style, {width: '412px', height: '915px'});

        display.pixelZoom = 2;
        display.resize();
        const size = [display.width, display.height];
        display.resize();
        display.resize();

        expect([display.width, display.height]).toEqual(size);
        expect(size).toEqual([216, 480]);
      });

      // a canvas whose CSS size the layout reads back as written in its inline style
      const readBackInlineSize = (canvas: ReturnType<typeof makeCanvas>) => {
        canvas.getBoundingClientRect.mockImplementation(() => {
          const style = canvas.style as {width: string; height: string};
          return {width: Number.parseFloat(style.width), height: Number.parseFloat(style.height)};
        });
        Object.assign(canvas.style, {width: '1000px', height: '600px'});
      };

      it('keeps the size it had without a zoom where the canvas measures itself, through changes of the zoom', () => {
        stubDevicePixelRatio(1);
        const {display, canvas} = makeDisplay();
        readBackInlineSize(canvas);
        const style = canvas.style as {width: string; height: string};

        // the second measurement reads back what the first wrote, as the ResizeObserver makes it
        const zoomTo = (pixelZoom: number) => {
          display.pixelZoom = pixelZoom;
          display.resize();
          display.resize();
          return [display.width, style.width];
        };

        expect(zoomTo(3), 'zoom 3').toEqual([333, '999px']);
        expect(zoomTo(2), 'zoom 2').toEqual([500, '1000px']);
        expect(zoomTo(3), 'zoom 3 again').toEqual([333, '999px']);
        expect(zoomTo(0), 'no zoom').toEqual([1000, '1000px']);
        expect(style.height).toBe('600px');
      });

      it('takes a size of the canvas that the display did not write as the new base', () => {
        stubDevicePixelRatio(1);
        const {display, canvas} = makeDisplay();
        readBackInlineSize(canvas);
        const style = canvas.style as {width: string; height: string};

        display.pixelZoom = 2;
        display.resize();
        display.resize();
        expect(display.width).toBe(500);

        style.width = '800px';
        display.resize();
        expect(display.width).toBe(400);

        display.pixelZoom = 0;
        display.resize();
        display.resize();
        expect(display.width).toBe(800);
        expect(style.width).toBe('800px');
      });
    });

    it('draws at maxPixelRatio where the device pixel ratio is above it', () => {
      stubDevicePixelRatio(3);
      const {display, renderer} = makeDisplay({maxPixelRatio: 1.5});

      expect(display.pixelRatio).toBe(1.5);
      expect(display.devicePixelRatio).toBe(3);
      expect(renderer.setDrawingBufferSize).toHaveBeenLastCalledWith(320, 200, 1.5);
    });

    it('leaves a device pixel ratio below maxPixelRatio as it is', () => {
      stubDevicePixelRatio(1.25);
      const {display, renderer} = makeDisplay({maxPixelRatio: 2});

      expect(display.pixelRatio).toBe(1.25);
      expect(renderer.setDrawingBufferSize).toHaveBeenLastCalledWith(320, 200, 1.25);
    });

    it('draws at most at DefaultMaxPixelRatio without a maxPixelRatio', () => {
      stubDevicePixelRatio(3);
      const {display, renderer} = makeDisplay();

      expect(display.maxPixelRatio).toBe(Display.DefaultMaxPixelRatio);
      expect(display.pixelRatio).toBe(2);
      expect(renderer.setDrawingBufferSize).toHaveBeenLastCalledWith(320, 200, 2);
    });

    it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY])('takes a maxPixelRatio of %s as no bound', (maxPixelRatio) => {
      stubDevicePixelRatio(3);
      const {display, renderer} = makeDisplay({maxPixelRatio});

      expect(display.pixelRatio).toBe(3);
      expect(renderer.setDrawingBufferSize).toHaveBeenLastCalledWith(320, 200, 3);
    });

    it('draws at a ratio of 1 while pixelZoom is above 0, whatever maxPixelRatio says', () => {
      stubDevicePixelRatio(3);
      const {display, renderer} = makeDisplay({maxPixelRatio: 2});

      display.pixelZoom = 2;
      display.resize();

      expect(display.pixelRatio).toBe(1);
      expect(renderer.setDrawingBufferSize).toHaveBeenLastCalledWith(160, 100, 1);
    });

    it('holds the drawing buffer to MaxResolution at the bounded ratio', () => {
      stubDevicePixelRatio(4);
      const {display, renderer} = makeDisplay({resizeTo: () => [5000, 100], maxPixelRatio: 1});

      // 5000 × 1 lies within MaxResolution, where 5000 × 4 would not
      expect(renderer.setDrawingBufferSize).toHaveBeenLastCalledWith(5000, 100, 1);
      expect(display.width).toBe(5000);
    });

    it('applies styleImageRendering without a size change, also within resizePollIntervalMs', async () => {
      vi.spyOn(performance, 'now').mockReturnValue(5000);
      const {display, renderer, canvas, frame} = makeDisplay();
      const style = canvas.style as {imageRendering?: string};

      expect(style.imageRendering).toBe('auto');

      display.resizePollIntervalMs = 1000;
      await display.start();
      // uses up the interval, so the next frame does not measure
      frame(5000);
      const drawingBufferSizeCalls = renderer.setDrawingBufferSize.mock.calls.length;
      const measured = canvas.getBoundingClientRect.mock.calls.length;

      display.styleImageRendering = 'pixelated';
      frame(5016);

      expect(style.imageRendering).toBe('pixelated');
      expect(canvas.getBoundingClientRect.mock.calls.length, 'measurements').toBe(measured);
      expect(renderer.setDrawingBufferSize.mock.calls.length).toBe(drawingBufferSizeCalls);
    });

    it('treats a resizeTo result without two finite numbers as no size', () => {
      const results: (() => [number, number] | undefined)[] = [() => [NaN, 100], () => [100, Infinity], () => undefined];

      for (const resizeTo of results) {
        const {display, renderer} = makeDisplay({resizeTo});

        expect(display.width, String(resizeTo)).toBe(300);
        expect(display.height, String(resizeTo)).toBe(150);
        for (const args of renderer.setDrawingBufferSize.mock.calls) {
          expect(
            args.every((value: unknown) => Number.isFinite(value)),
            String(resizeTo),
          ).toBe(true);
        }
      }
    });
  });

  describe('size watch', () => {
    type ListenerStub = Mock<(type: string, listener: () => void) => void>;

    interface MediaQueryListStub {
      media: string;
      addEventListener: ListenerStub;
      removeEventListener: ListenerStub;
    }

    let observers: ResizeObserverStub[];
    let queries: MediaQueryListStub[];
    // the Safari of today throws for a box it does not know
    let knowsDevicePixelContentBox: boolean;

    class ResizeObserverStub {
      readonly observe = vi.fn((_target: unknown, options?: {box?: string}) => {
        if (options?.box === 'device-pixel-content-box' && !knowsDevicePixelContentBox) {
          throw new TypeError(`the box ${options.box} is not supported`);
        }
      });
      readonly unobserve = vi.fn<(target: unknown) => void>();
      readonly disconnect = vi.fn<() => void>();

      constructor(readonly callback: () => void) {
        observers.push(this);
      }
    }

    let view: {
      devicePixelRatio: number;
      innerWidth: number;
      innerHeight: number;
      performance: Performance;
      ResizeObserver: typeof ResizeObserverStub;
      matchMedia: Mock<(media: string) => MediaQueryListStub>;
      addEventListener: ListenerStub;
      removeEventListener: ListenerStub;
    };

    const listenerOf = (target: {addEventListener: ListenerStub}, type: string): (() => void) => {
      const call = target.addEventListener.mock.calls.find(([name]) => name === type);
      expect(call, `a ${type} listener`).toBeDefined();
      return call![1];
    };

    const onWindow = {getAttribute: (name: string) => (name === 'resize-to' ? 'window' : null)};

    beforeEach(() => {
      observers = [];
      queries = [];
      knowsDevicePixelContentBox = true;
      view = {
        devicePixelRatio: 1,
        innerWidth: 1024,
        innerHeight: 768,
        performance,
        ResizeObserver: ResizeObserverStub,
        matchMedia: vi.fn((media: string) => {
          const query = {media, addEventListener: vi.fn(), removeEventListener: vi.fn()};
          queries.push(query);
          return query;
        }),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      };
      vi.stubGlobal('window', view);
    });

    it('measures nothing in the frames after the first as long as nothing reports a change', async () => {
      const {display, canvas, frame} = makeDisplay();
      await display.start();
      frame(1000);
      const measured = canvas.getBoundingClientRect.mock.calls.length;
      const styled = getComputedStyleStub.mock.calls.length;

      frame(1016);
      frame(1033);
      frame(1050);

      expect(canvas.getBoundingClientRect.mock.calls.length, 'getBoundingClientRect()').toBe(measured);
      expect(getComputedStyleStub.mock.calls.length, 'getComputedStyle()').toBe(styled);
    });

    it('measures nothing in the frames after the first while maxPixels is NaN', async () => {
      const {display, canvas, frame} = makeDisplay();
      display.maxPixels = Number.NaN;
      await display.start();
      frame(1000);
      frame(1016);
      const measured = canvas.getBoundingClientRect.mock.calls.length;

      frame(1033);
      frame(1050);

      expect(canvas.getBoundingClientRect.mock.calls.length).toBe(measured);
    });

    it('counts a pixelZoom of Infinity as no zoom', async () => {
      const SIZE: [number, number] = [320, 200];
      const {display, renderer, canvas, frame} = makeDisplay({resizeTo: () => SIZE});
      let resizes = 0;
      on(display, OnDisplayResize, () => {
        resizes += 1;
      });
      display.pixelZoom = Number.POSITIVE_INFINITY;
      await display.start();
      frame(1000);
      const applied = renderer.setDrawingBufferSize.mock.calls.length;
      const emitted = resizes;

      frame(1016);
      frame(1033);
      frame(1050);

      expect(renderer.setDrawingBufferSize.mock.calls.length, 'setDrawingBufferSize()').toBe(applied);
      expect(resizes, 'OnDisplayResize').toBe(emitted);
      const style = canvas.style as {width: string; imageRendering: string};
      expect(style.width).toMatch(/^\d+(\.\d+)?px$/);
      expect(display.devicePixelZoom).toBe(0);
      expect(style.imageRendering).toBe('auto');
    });

    it('measures in the first frame without a report', async () => {
      const {display, canvas, frame} = makeDisplay();
      await display.start();
      const measured = canvas.getBoundingClientRect.mock.calls.length;

      frame(1000);

      expect(canvas.getBoundingClientRect.mock.calls.length).toBe(measured + 1);
    });

    it('lets a fullscreenchange make the next frame measure', async () => {
      const {display, canvas, frame} = makeDisplay();
      await display.start();
      frame(1000);
      const measured = canvas.getBoundingClientRect.mock.calls.length;

      fireFullscreenChange(null);
      frame(1016);

      expect(canvas.getBoundingClientRect.mock.calls.length, 'the frame after fullscreenchange').toBe(measured + 1);
    });

    it('lets a report of the ResizeObserver make the next frame measure once', async () => {
      const {display, canvas, frame} = makeDisplay();
      await display.start();
      frame(1000);
      const measured = canvas.getBoundingClientRect.mock.calls.length;

      expect(observers).toHaveLength(1);
      expect(observers[0]!.observe).toHaveBeenLastCalledWith(canvas, {box: 'device-pixel-content-box'});

      canvas.getBoundingClientRect.mockReturnValue({width: 640, height: 400});
      observers[0]!.callback();
      frame(1016);

      expect(canvas.getBoundingClientRect.mock.calls.length, 'the frame after the report').toBe(measured + 1);
      expect(display.width).toBe(640);

      frame(1033);

      expect(canvas.getBoundingClientRect.mock.calls.length, 'the frame after that').toBe(measured + 1);
    });

    it('measures with the new pixel ratio once the media query on the old one reports a change', async () => {
      const {display, renderer, frame} = makeDisplay();
      await display.start();
      frame(1000);

      expect(view.matchMedia).toHaveBeenLastCalledWith('(resolution: 1dppx)');
      const first = queries.at(-1)!;
      const onChange = listenerOf(first, 'change');

      view.devicePixelRatio = 2;
      onChange();

      expect(view.matchMedia, 'the query on the new ratio').toHaveBeenLastCalledWith('(resolution: 2dppx)');
      expect(first.removeEventListener, 'the listener of the old query').toHaveBeenCalledWith('change', onChange);
      expect(queries.at(-1)!.addEventListener).toHaveBeenCalledWith('change', onChange);

      frame(1016);

      expect(renderer.setDrawingBufferSize).toHaveBeenLastCalledWith(320, 200, 2);
    });

    it('measures a size source scaled by a CSS transform with its borders and padding in that scale', () => {
      // the layout size is half the client rect: a scale(2) on the source or on one of its ancestors
      const source = {getBoundingClientRect: () => ({width: 640, height: 400}), offsetWidth: 320, offsetHeight: 200};
      getComputedStyleStub.mockImplementation((element: unknown) => ({
        getPropertyValue: (name: string) => {
          if (name === 'box-sizing') return 'border-box';
          return element === source && name.startsWith('padding-') ? '10px' : '';
        },
      }));

      const {display} = makeDisplay({resizeToElement: source as unknown as HTMLElement});

      expect([display.width, display.height]).toEqual([600, 360]);
    });

    it('measures the window under resize-to="window" once the window reports a resize', async () => {
      const {display, frame} = makeDisplayOnCanvas(onWindow);
      await display.start();
      frame(1000);

      expect(display.width).toBe(1024);
      expect(display.height).toBe(768);

      view.innerWidth = 800;
      view.innerHeight = 600;
      listenerOf(view, 'resize')();
      frame(1016);

      expect(display.width).toBe(800);
      expect(display.height).toBe(600);
    });

    it('observes the new element once resizeToElement changes, and measures it in the next frame', async () => {
      const {display, canvas, frame} = makeDisplay();
      await display.start();
      frame(1000);
      const observer = observers[0]!;
      const host = {getBoundingClientRect: vi.fn(() => ({width: 500, height: 300}))};

      display.resizeToElement = host as unknown as HTMLElement;
      frame(1016);

      expect(observer.unobserve).toHaveBeenCalledWith(canvas);
      expect(observer.observe).toHaveBeenLastCalledWith(host, {box: 'device-pixel-content-box'});
      expect(host.getBoundingClientRect).toHaveBeenCalledTimes(1);
      expect(display.width).toBe(500);
      expect(display.height).toBe(300);
    });

    it('observes without options where the browser does not know the device-pixel-content-box', () => {
      knowsDevicePixelContentBox = false;
      const {canvas} = makeDisplay();

      expect(observers[0]!.observe.mock.calls).toEqual([[canvas, {box: 'device-pixel-content-box'}], [canvas]]);
    });

    it('measures in the next frame once pixelZoom changes', async () => {
      const {display, canvas, frame} = makeDisplay();
      await display.start();
      frame(1000);
      const measured = canvas.getBoundingClientRect.mock.calls.length;

      display.pixelZoom = 2;
      frame(1016);

      expect(canvas.getBoundingClientRect.mock.calls.length).toBe(measured + 1);
      expect(display.width).toBe(160);
    });

    it('measures in the next frame once maxPixelRatio changes, and emits the resize', async () => {
      view.devicePixelRatio = 3;
      const {display, renderer, canvas, frame} = makeDisplay();
      await display.start();
      frame(1000);
      const measured = canvas.getBoundingClientRect.mock.calls.length;
      const resizes: number[] = [];
      on(display, OnDisplayResize, ({pixelRatio}: DisplayEventProps) => {
        resizes.push(pixelRatio);
      });
      // OnDisplayResize is retained: the subscription hears the last one at once
      resizes.length = 0;

      display.maxPixelRatio = 1.5;
      frame(1016);

      expect(canvas.getBoundingClientRect.mock.calls.length).toBe(measured + 1);
      expect(renderer.setDrawingBufferSize).toHaveBeenLastCalledWith(320, 200, 1.5);
      expect(resizes).toEqual([1.5]);

      frame(1033);

      expect(canvas.getBoundingClientRect.mock.calls.length, 'the frame after that').toBe(measured + 1);
    });

    it('measures in the next frame once resolutionScale changes, and emits the resize', async () => {
      view.devicePixelRatio = 2;
      const {display, renderer, canvas, frame} = makeDisplay();
      await display.start();
      frame(1000);
      const measured = canvas.getBoundingClientRect.mock.calls.length;
      const resizes: number[] = [];
      on(display, OnDisplayResize, ({pixelRatio}: DisplayEventProps) => {
        resizes.push(pixelRatio);
      });
      resizes.length = 0;

      display.resolutionScale = 0.5;
      frame(1016);

      expect(canvas.getBoundingClientRect.mock.calls.length).toBe(measured + 1);
      expect(renderer.setDrawingBufferSize).toHaveBeenLastCalledWith(320, 200, 1);
      expect(resizes).toEqual([1]);
    });

    it('measures in the next frame once maxPixels changes under a pixelZoom', async () => {
      view.devicePixelRatio = 2;
      const {display, renderer, frame} = makeDisplay();
      display.pixelZoom = 1;
      await display.start();
      frame(1000);

      // 640 × 400 device pixels: a budget of 16 000 takes a zoom of 4
      display.maxPixels = 16_000;
      frame(1016);

      expect(display.devicePixelZoom).toBe(4);
      expect(renderer.setDrawingBufferSize).toHaveBeenLastCalledWith(160, 100, 1);
    });

    it('asks a resizeTo callback in every frame, observer or not', async () => {
      const resizeTo = vi.fn((): [number, number] => [400, 300]);
      const {display, frame} = makeDisplay({resizeTo});
      await display.start();
      frame(1000);
      const asked = resizeTo.mock.calls.length;

      frame(1016);
      frame(1033);

      expect(resizeTo.mock.calls.length).toBe(asked + 2);
    });

    it('lets go of the observer, the media query and the resize listener on dispose()', () => {
      const {display} = makeDisplay();
      const observer = observers[0]!;
      const query = queries.at(-1)!;
      const onChange = listenerOf(query, 'change');
      const onResize = listenerOf(view, 'resize');

      display.dispose();

      expect(observer.disconnect).toHaveBeenCalledTimes(1);
      expect(query.removeEventListener).toHaveBeenCalledWith('change', onChange);
      expect(view.removeEventListener).toHaveBeenCalledWith('resize', onResize);
    });
  });

  describe('document and window of the canvas', () => {
    it('takes visibility, pixel ratio, window size and the default styleSheetRoot from the document of its canvas', async () => {
      const frameDoc = {
        hidden: false,
        head: {},
        addEventListener: vi.fn() as DocumentListenerStub,
        removeEventListener: vi.fn() as DocumentListenerStub,
        defaultView: {devicePixelRatio: 3, innerWidth: 640, innerHeight: 480, performance},
      };
      const {display, events} = makeDisplayOnCanvas({
        ownerDocument: frameDoc,
        getAttribute: (name: string) => (name === 'resize-to' ? 'window' : null),
      });

      expect(frameDoc.addEventListener, 'the document of the canvas').toHaveBeenCalledWith(
        'visibilitychange',
        expect.any(Function),
        false,
      );
      expect(doc.addEventListener, 'the global document').not.toHaveBeenCalled();
      expect(display.devicePixelRatio).toBe(3);
      expect(display.width).toBe(640);
      expect(display.height).toBe(480);
      expect(display.styleSheetRoot).toBe(frameDoc.head);

      const listener = frameDoc.addEventListener.mock.calls.find(([type]) => type === 'visibilitychange')![1];
      await display.start();
      events.length = 0;

      frameDoc.hidden = true;
      listener();

      expect(events).toEqual([OnDisplayPause]);

      display.dispose();

      expect(frameDoc.removeEventListener).toHaveBeenCalledWith('visibilitychange', listener, false);
    });
  });

  describe('release', () => {
    // a device whose lost promise never settles, with a queue that answers as
    // `onSubmittedWorkDone` does
    const backendWith = (onSubmittedWorkDone: () => Promise<unknown>, lost: Promise<unknown> = new Promise(() => {})) => ({
      device: {queue: {onSubmittedWorkDone}, lost},
    });

    // the window of the page a canvas stub sits in, with animation frames driven by hand: frame()
    // runs the callbacks requested before it, as a browser runs those of one frame
    const pageWithFrames = () => {
      let requests = new Map<number, () => void>();
      let nextId = 1;
      const view = {
        requestAnimationFrame: vi.fn((callback: () => void) => {
          const id = nextId++;
          requests.set(id, callback);
          return id;
        }),
        cancelAnimationFrame: vi.fn((id: number) => {
          requests.delete(id);
        }),
      };
      const frame = () => {
        const due = requests;
        requests = new Map();
        for (const callback of due.values()) callback();
      };
      return {view, frame};
    };

    // pageWithFrames() with a document whose visibility is switched by hand: setHidden() fires
    // visibilitychange as a browser does
    const pageWithVisibility = (hidden: boolean) => {
      const {view, frame} = pageWithFrames();
      const listeners = new Set<() => void>();
      const document = {
        hidden,
        addEventListener: vi.fn((type: string, listener: () => void) => {
          if (type === 'visibilitychange') listeners.add(listener);
        }),
        removeEventListener: vi.fn((type: string, listener: () => void) => {
          if (type === 'visibilitychange') listeners.delete(listener);
        }),
      };
      const setHidden = (value: boolean) => {
        document.hidden = value;
        for (const listener of [...listeners]) listener();
      };
      return {view: Object.assign(view, {document}), frame, setHidden, listeners};
    };

    it('releases the renderer after a bounded wait when the queue never answers, with one warning', async () => {
      vi.useFakeTimers();
      try {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const {display, renderer} = makeDisplay(
          undefined,
          undefined,
          backendWith(() => new Promise(() => {})),
        );

        display.dispose();
        await vi.advanceTimersByTimeAsync(1999);

        expect(renderer.dispose, 'before the wait has run out').not.toHaveBeenCalled();

        await vi.advanceTimersByTimeAsync(1);

        expect(renderer.dispose, 'once the wait has run out').toHaveBeenCalledTimes(1);
        expect(warn).toHaveBeenCalledTimes(1);
      } finally {
        vi.useRealTimers();
      }
    });

    it('releases the renderer once the device reports itself lost, without waiting for the queue', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const {display, renderer} = makeDisplay(
        undefined,
        undefined,
        backendWith(() => new Promise(() => {}), Promise.resolve({reason: 'unknown'})),
      );

      display.dispose();
      await settle();

      expect(renderer.dispose).toHaveBeenCalledTimes(1);
      expect(warn).not.toHaveBeenCalled();
    });

    it('leaves no timer behind once the queue has run dry', async () => {
      vi.useFakeTimers();
      try {
        const {display, renderer} = makeDisplay(
          undefined,
          undefined,
          backendWith(() => Promise.resolve()),
        );

        display.dispose();
        await vi.advanceTimersByTimeAsync(0);

        expect(renderer.dispose).toHaveBeenCalledTimes(1);
        expect(vi.getTimerCount(), 'timers left').toBe(0);
      } finally {
        vi.useRealTimers();
      }
    });

    it('releases a WebGPU renderer once the page has drawn two animation frames after the queue has run dry', async () => {
      vi.useFakeTimers();
      try {
        const {display, renderer, canvas} = makeDisplay(
          undefined,
          undefined,
          backendWith(() => Promise.resolve()),
        );
        const {view, frame} = pageWithFrames();
        Object.assign(canvas, {ownerDocument: {defaultView: view}});

        display.dispose();
        await vi.advanceTimersByTimeAsync(0);

        expect(renderer.dispose, 'before the first frame').not.toHaveBeenCalled();

        frame();
        await vi.advanceTimersByTimeAsync(0);

        // two frames requested in the same tick would both have come with this one
        expect(renderer.dispose, 'after the first frame').not.toHaveBeenCalled();

        frame();
        await vi.advanceTimersByTimeAsync(0);

        expect(renderer.dispose, 'after the second frame').toHaveBeenCalledTimes(1);
        expect(vi.getTimerCount(), 'timers left').toBe(0);
      } finally {
        vi.useRealTimers();
      }
    });

    it('releases the renderer after a bounded wait when the page draws no frame, without a warning, and takes its frame request back', async () => {
      vi.useFakeTimers();
      try {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const {display, renderer, canvas} = makeDisplay(
          undefined,
          undefined,
          backendWith(() => Promise.resolve()),
        );
        const {view} = pageWithFrames();
        Object.assign(canvas, {ownerDocument: {defaultView: view}});

        display.dispose();
        await vi.advanceTimersByTimeAsync(1999);

        expect(renderer.dispose, 'before the wait has run out').not.toHaveBeenCalled();

        await vi.advanceTimersByTimeAsync(1);

        expect(renderer.dispose, 'once the wait has run out').toHaveBeenCalledTimes(1);
        expect(view.cancelAnimationFrame).toHaveBeenCalledWith(view.requestAnimationFrame.mock.results[0]!.value);
        expect(warn).not.toHaveBeenCalled();
        expect(vi.getTimerCount(), 'timers left').toBe(0);
      } finally {
        vi.useRealTimers();
      }
    });

    it('holds the release of a WebGPU renderer while the page is hidden, and releases it once the page has drawn two frames after it is visible again', async () => {
      vi.useFakeTimers();
      try {
        const {display, renderer, canvas} = makeDisplay(
          undefined,
          undefined,
          backendWith(() => Promise.resolve()),
        );
        const {view, frame, setHidden, listeners} = pageWithVisibility(true);
        Object.assign(canvas, {ownerDocument: {defaultView: view}});

        display.dispose();
        await vi.advanceTimersByTimeAsync(10_000);

        // a hidden page presents the canvas once it is visible again, so the device has to live
        expect(renderer.dispose, 'while the page is hidden').not.toHaveBeenCalled();

        setHidden(false);
        await vi.advanceTimersByTimeAsync(0);
        frame();
        await vi.advanceTimersByTimeAsync(0);
        frame();
        await vi.advanceTimersByTimeAsync(0);

        expect(renderer.dispose, 'after two frames of the visible page').toHaveBeenCalledTimes(1);
        expect(listeners.size, 'visibilitychange listeners left').toBe(0);
        expect(vi.getTimerCount(), 'timers left').toBe(0);
      } finally {
        vi.useRealTimers();
      }
    });

    it('holds the release of a WebGPU renderer when the page is hidden while the release waits for its frames', async () => {
      vi.useFakeTimers();
      try {
        const {display, renderer, canvas} = makeDisplay(
          undefined,
          undefined,
          backendWith(() => Promise.resolve()),
        );
        const {view, frame, setHidden, listeners} = pageWithVisibility(false);
        Object.assign(canvas, {ownerDocument: {defaultView: view}});

        display.dispose();
        await vi.advanceTimersByTimeAsync(0);
        setHidden(true);
        await vi.advanceTimersByTimeAsync(10_000);

        expect(renderer.dispose, 'while the page is hidden').not.toHaveBeenCalled();

        setHidden(false);
        await vi.advanceTimersByTimeAsync(0);
        frame();
        await vi.advanceTimersByTimeAsync(0);
        frame();
        await vi.advanceTimersByTimeAsync(0);

        expect(renderer.dispose, 'after two frames of the visible page').toHaveBeenCalledTimes(1);
        expect(listeners.size, 'visibilitychange listeners left').toBe(0);
        expect(vi.getTimerCount(), 'timers left').toBe(0);
      } finally {
        vi.useRealTimers();
      }
    });

    it('waits for no animation frame under the WebGL backend', async () => {
      const {display, renderer, canvas} = makeDisplay();
      const {view} = pageWithFrames();
      Object.assign(canvas, {ownerDocument: {defaultView: view}});

      display.dispose();
      await settle();

      expect(renderer.dispose).toHaveBeenCalledTimes(1);
      expect(view.requestAnimationFrame).not.toHaveBeenCalled();
    });
  });

  describe('dispose()', () => {
    const catchError = (fn: () => void): unknown => {
      try {
        fn();
      } catch (error) {
        return error;
      }
      return undefined;
    };

    it('a pause listener that throws does not stop dispose(): the display is torn down, then dispose() throws its error', async () => {
      const {display, renderer} = makeDisplay();
      await display.start();

      const pauseError = new Error('pause listener fails on purpose');
      const heard: Display[] = [];
      on(display, OnDisplayPause, () => {
        throw pauseError;
      });
      on(display, OnDisplayDispose, (d: Display) => {
        heard.push(d);
      });
      const pending = display.nextFrame();

      expect(() => display.dispose()).toThrow(pauseError);

      expect(display.isDisposed).toBe(true);
      expect(display.renderer).toBeUndefined();
      expect(heard).toHaveLength(1);
      expect(display.frameLoop.subscriptionCount).toBe(0);
      expect(getSubscriptionCount(display)).toBe(0);
      expect(doc.removeEventListener).toHaveBeenCalledWith('visibilitychange', expect.anything(), expect.anything());
      await expect(pending).rejects.toThrow(/disposed/);

      await settle();
      expect(renderer.dispose).toHaveBeenCalledTimes(1);
      expect(() => display.dispose()).not.toThrow();
    });

    it('a dispose listener that throws: every dispose listener hears dispose, the display is torn down, then dispose() throws its error', async () => {
      const {display, renderer} = makeDisplay();
      await display.start();

      const disposeError = new Error('dispose listener fails on purpose');
      const heard: Display[] = [];
      on(display, OnDisplayDispose, () => {
        throw disposeError;
      });
      on(display, OnDisplayDispose, (d: Display) => {
        heard.push(d);
      });
      const pending = display.nextFrame();

      expect(() => display.dispose()).toThrow(disposeError);

      expect(heard).toHaveLength(1);
      await expect(pending).rejects.toThrow(/disposed/);
      expect(getSubscriptionCount(display)).toBe(0);

      await settle();
      expect(renderer.dispose).toHaveBeenCalledTimes(1);
    });

    it('two dispose listeners that throw make dispose() throw an AggregateError of both errors, after the teardown', async () => {
      const {display, renderer} = makeDisplay();
      await display.start();

      const first = new Error('first dispose listener');
      const second = new Error('second dispose listener');
      on(display, OnDisplayDispose, () => {
        throw first;
      });
      on(display, OnDisplayDispose, () => {
        throw second;
      });

      const thrown = catchError(() => display.dispose());

      expect(thrown).toBeInstanceOf(AggregateError);
      expect((thrown as AggregateError).errors).toEqual([first, second]);

      await settle();
      expect(renderer.dispose).toHaveBeenCalledTimes(1);
    });

    it('a pause listener and a dispose listener that throw make dispose() throw an AggregateError of both errors, after the teardown', async () => {
      const {display, renderer} = makeDisplay();
      await display.start();

      const pauseError = new Error('pause listener fails on purpose');
      const disposeError = new Error('dispose listener fails on purpose');
      on(display, OnDisplayPause, () => {
        throw pauseError;
      });
      on(display, OnDisplayDispose, () => {
        throw disposeError;
      });

      const thrown = catchError(() => display.dispose());

      expect(thrown).toBeInstanceOf(AggregateError);
      expect((thrown as AggregateError).errors).toEqual([pauseError, disposeError]);
      expect((thrown as AggregateError).cause).toBe(disposeError);
      expect((thrown as AggregateError).message).toContain('Display#dispose()');

      await settle();
      expect(renderer.dispose).toHaveBeenCalledTimes(1);
    });

    it('a fullscreen step that throws does not hold up the teardown: its error comes between the one of the pause and the one of the dispose event', async () => {
      const {display, renderer} = makeDisplay();
      await display.start();

      const pauseError = new Error('pause listener fails on purpose');
      const fullscreenError = new Error('the fullscreen fails on purpose');
      const disposeError = new Error('dispose listener fails on purpose');
      on(display, OnDisplayPause, () => {
        throw pauseError;
      });
      on(display, OnDisplayDispose, () => {
        throw disposeError;
      });
      vi.spyOn(DisplayFullscreen.prototype, 'dispose').mockImplementationOnce(() => {
        throw fullscreenError;
      });

      const thrown = catchError(() => display.dispose());

      expect(thrown).toBeInstanceOf(AggregateError);
      expect((thrown as AggregateError).errors).toEqual([pauseError, fullscreenError, disposeError]);
      expect((thrown as AggregateError).cause).toBe(disposeError);
      expect(getSubscriptionCount(display)).toBe(0);

      await settle();
      expect(renderer.dispose).toHaveBeenCalledTimes(1);
    });
  });

  describe('constructor', () => {
    it('builds no AdaptiveResolution without the option', () => {
      const {display} = makeDisplay();

      expect(display.adaptiveResolution).toBeUndefined();
    });

    it('builds an AdaptiveResolution with adaptiveResolution: true, held to 60 frames or a lower maxFps', () => {
      expect(makeDisplay({adaptiveResolution: true}).display.adaptiveResolution).toBeInstanceOf(AdaptiveResolution);
      expect(makeDisplay({adaptiveResolution: true}).display.adaptiveResolution!.targetFps).toBe(60);
      expect(makeDisplay({adaptiveResolution: true, maxFps: 30}).display.adaptiveResolution!.targetFps).toBe(30);
      expect(makeDisplay({adaptiveResolution: true, maxFps: 120}).display.adaptiveResolution!.targetFps).toBe(60);
    });

    it('hands the options of adaptiveResolution to the controller', () => {
      const {display} = makeDisplay({adaptiveResolution: {targetFps: 90, minScale: 0.25}, maxFps: 30});

      expect(display.adaptiveResolution!.targetFps).toBe(90);
      expect(display.adaptiveResolution!.minScale).toBe(0.25);
    });

    it('a resizeTo callback that reads display.fullscreen lets the constructor run through', () => {
      const {display} = makeDisplay({resizeTo: (d) => (d.fullscreen.isActive ? [1, 1] : [300, 150])});

      expect(display.width).toBe(300);
      expect(display.height).toBe(150);
    });

    it('releases a renderer it has taken over when the constructor fails after taking it', async () => {
      const failure = new Error('the resizeTo callback fails on purpose');
      const {renderer} = makeRenderer();

      expect(
        () =>
          new Display(renderer as unknown as WebGPURenderer, {
            resizeTo: () => {
              throw failure;
            },
          }),
      ).toThrow(failure);

      await settle();

      expect(renderer.dispose).toHaveBeenCalledTimes(1);
    });

    it('a constructor that fails, and a dispose listener that throws as it takes the display down, throw an AggregateError of both errors and release the renderer', async () => {
      const failure = new Error('the resizeTo callback fails on purpose');
      const disposeError = new Error('dispose listener fails on purpose');
      const {renderer} = makeRenderer();

      let thrown: unknown;
      try {
        new Display(renderer as unknown as WebGPURenderer, {
          resizeTo: (display) => {
            on(display, OnDisplayDispose, () => {
              throw disposeError;
            });
            throw failure;
          },
        });
      } catch (error) {
        thrown = error;
      }

      expect(thrown).toBeInstanceOf(AggregateError);
      expect((thrown as AggregateError).errors).toEqual([failure, disposeError]);
      expect((thrown as AggregateError).cause).toBe(disposeError);

      await settle();

      expect(renderer.dispose).toHaveBeenCalledTimes(1);
    });

    it('refuses a renderer another display holds, and that display goes on', async () => {
      const made = makeRenderer();
      const {display} = makeDisplayOn(made);
      await display.start();

      expect(() => new Display(made.renderer as unknown as WebGPURenderer)).toThrow(
        new Error(
          'new Display(): the renderer handed in belongs to another display, which releases it in its dispose() — ' +
            'build one for each display: new WebGPURenderer({canvas})',
        ),
      );
      expect(display.isRunning).toBe(true);
      expect(made.renderer.init).toHaveBeenCalledTimes(1);
    });

    it('refuses a renderer a display has released', async () => {
      const made = makeRenderer();
      const {display} = makeDisplayOn(made);
      display.dispose();

      const released = new Error(
        'new Display(): the renderer handed in has been released by the dispose() of its display — ' +
          'build a new one: new WebGPURenderer({canvas})',
      );
      expect(() => new Display(made.renderer as unknown as WebGPURenderer)).toThrow(released);

      await settle();

      expect(() => new Display(made.renderer as unknown as WebGPURenderer)).toThrow(released);
      expect(made.renderer.dispose).toHaveBeenCalledTimes(1);
    });

    it('a constructor that fails after taking the renderer over leaves it released', () => {
      const made = makeRenderer();
      const failure = new Error('the resizeTo callback fails on purpose');

      expect(
        () =>
          new Display(made.renderer as unknown as WebGPURenderer, {
            resizeTo: () => {
              throw failure;
            },
          }),
      ).toThrow(failure);

      expect(() => new Display(made.renderer as unknown as WebGPURenderer)).toThrow(
        'has been released by the dispose() of its display',
      );
    });

    it('a constructor that refuses its options has not taken the renderer', () => {
      const made = makeRenderer();

      expect(() => new Display(made.renderer as unknown as WebGPURenderer, {maxFps: -1})).toThrow(RangeError);

      expect(() => makeDisplayOn(made)).not.toThrow();
    });
  });

  describe('adaptiveResolution', () => {
    const FRAME_MS = 1000 / 60;

    /**
     * A display on a renderer whose backend measures GPU time. `gpu.ms` is what every measurement
     * answers; with `gpu.manual` it stays open until the test resolves it from `gpu.pending`.
     * `frames()` runs frames of the frame loop and lets a measurement come in after each.
     */
    function makeMeasuringDisplay(options?: DisplayParameters) {
      const gpu = {ms: 15, manual: false, pending: [] as ((ms: number) => void)[]};
      const endTimer = vi.fn(
        (): Promise<{delta: number}> =>
          gpu.manual
            ? new Promise((resolve) => gpu.pending.push((ms) => resolve({delta: ms})))
            : Promise.resolve({delta: gpu.ms}),
      );
      // what the GPUTimer of three calls
      const made = makeDisplay(options, undefined, {hasTimestamp: true, beginTimer: () => ({}), endTimer});

      let now = 1000;
      const frames = async (count: number) => {
        for (let i = 0; i < count; i++) {
          now += FRAME_MS;
          // a display that draws in every frame, ahead of the listeners of a test
          const undraw = once(made.display, OnDisplayRenderFrame, Priority.High, () => {
            made.renderer.info.render.calls += 1;
          });
          try {
            made.frame(now);
          } finally {
            undraw();
          }
          await Promise.resolve();
          await Promise.resolve();
        }
      };
      // the start and the first frame of a display let the controller settle anew, so the frames
      // until its first measurement are counted, not derived
      const framesUntilMeasured = async () => {
        const calls = endTimer.mock.calls.length;
        for (let i = 0; i < 200 && endTimer.mock.calls.length === calls; i++) await frames(1);
        expect(endTimer.mock.calls.length, 'the controller measures').toBe(calls + 1);
      };

      return {...made, gpu, endTimer, frames, framesUntilMeasured};
    }

    it('lets go of the controller it built with dispose(): a measurement in flight writes nothing, and adaptiveResolution answers undefined', async () => {
      const {display, gpu, frames, framesUntilMeasured} = makeMeasuringDisplay({adaptiveResolution: true});
      const adaptive = display.adaptiveResolution!;
      await display.start();

      // eleven measurements of 15 ms, one short of a window
      await framesUntilMeasured();
      await frames(10);
      gpu.manual = true;
      await frames(1);

      display.dispose();
      gpu.pending.shift()!(15);
      await settle();

      expect(display.resolutionScale).toBe(1);
      expect(display.adaptiveResolution).toBeUndefined();
      adaptive.enabled = false;
      expect(adaptive.enabled, 'a controller that has let go stays as it is').toBe(true);
    });

    it('a controller disposed on its own takes its listeners off the display and gives the scale back', async () => {
      const {display, endTimer, frames} = makeMeasuringDisplay();
      await display.start();
      const before = getSubscriptionCount(display);

      const adaptive = new AdaptiveResolution(display);
      for (let i = 0; i < 200 && adaptive.scale === 1; i++) await frames(1);
      expect(display.resolutionScale, 'a step down at 15 ms').toBe(0.875);

      adaptive.dispose();

      expect(getSubscriptionCount(display)).toBe(before);
      expect(display.resolutionScale).toBe(1);
      endTimer.mockClear();
      await frames(60);
      expect(endTimer).not.toHaveBeenCalled();
    });

    it('answers a controller built with new AdaptiveResolution(display), and undefined after its dispose()', () => {
      const {display} = makeMeasuringDisplay();
      const adaptive = new AdaptiveResolution(display);

      expect(display.adaptiveResolution).toBe(adaptive);
      adaptive.dispose();
      expect(display.adaptiveResolution).toBeUndefined();
    });

    it('refuses a second controller beside the one the option built, and takes one after its dispose()', () => {
      const {display} = makeMeasuringDisplay({adaptiveResolution: true});
      const built = display.adaptiveResolution!;

      expect(() => new AdaptiveResolution(display)).toThrow('is held by another controller');
      expect(display.adaptiveResolution, 'the refused one is not it').toBe(built);

      built.dispose();
      const adaptive = new AdaptiveResolution(display);
      expect(display.adaptiveResolution).toBe(adaptive);
    });

    it('refuses a controller on a display that is disposed', () => {
      const {display} = makeMeasuringDisplay();
      display.dispose();

      expect(() => new AdaptiveResolution(display)).toThrow('has been disposed');
      expect(display.adaptiveResolution).toBeUndefined();
    });

    it('judges a frame in which a listener of OnDisplayRenderFrame in front of it throws', async () => {
      const {display, frames} = makeMeasuringDisplay({adaptiveResolution: true});
      const adaptive = display.adaptiveResolution!;
      await display.start();
      const error = new Error('a frame listener that throws');
      display.onRenderFrame(() => {
        throw error;
      });

      // the error of every frame leaves the frame of the frame loop
      const errors: unknown[] = [];
      for (let i = 0; i < 200 && adaptive.scale === 1; i++) {
        try {
          await frames(1);
        } catch (caught) {
          errors.push(caught);
        }
      }

      expect(display.resolutionScale, 'a step down at 15 ms').toBe(0.875);
      expect(errors.length, 'every frame threw').toBeGreaterThan(0);
      expect(errors.every((caught) => caught === error)).toBe(true);
    });

    it('lets the frames after a restart of the display pass', async () => {
      const {display, endTimer, frames, framesUntilMeasured} = makeMeasuringDisplay({adaptiveResolution: true});
      await display.start();
      await framesUntilMeasured();

      display.stop();
      await display.start();
      endTimer.mockClear();

      await frames(30);
      expect(endTimer, 'the frames after the restart').not.toHaveBeenCalled();
      await frames(1);
      expect(endTimer).toHaveBeenCalledTimes(1);
    });
  });

  describe('read-only state', () => {
    it('renderer, frameLoop and frameNo are accessors without a setter', () => {
      const {display} = makeDisplay();

      for (const name of ['renderer', 'frameLoop', 'frameNo']) {
        const descriptor = Object.getOwnPropertyDescriptor(Display.prototype, name);
        expect(descriptor?.get, `${name} has a getter`).toBeTypeOf('function');
        expect(descriptor?.set, `${name} has no setter`).toBeUndefined();

        const before = (display as unknown as Record<string, unknown>)[name];
        expect(() => {
          (display as unknown as Record<string, unknown>)[name] = {};
        }, `a write to ${name}`).toThrow(TypeError);
        expect((display as unknown as Record<string, unknown>)[name], `${name} after the write`).toBe(before);
      }
    });
  });

  describe('visibility', () => {
    it('pauses while the document is hidden, runs again once it is visible, and lets go of the listener on dispose()', async () => {
      const {display, events} = makeDisplay();
      const [, listener] = doc.addEventListener.mock.calls.find(([type]) => type === 'visibilitychange')!;
      await display.start();
      events.length = 0;

      doc.hidden = true;
      listener();

      expect(events).toEqual([OnDisplayPause]);
      expect(display.pause).toBe(true);

      doc.hidden = false;
      listener();

      expect(events).toEqual([OnDisplayPause, OnDisplayRestart, OnDisplayStart]);

      display.dispose();

      expect(doc.removeEventListener).toHaveBeenCalledWith('visibilitychange', listener, false);
    });

    describe('pauseOutsideViewport', () => {
      interface ObserverStub {
        callback: (entries: {isIntersecting: boolean}[]) => void;
        observed: unknown[];
        disconnect: Mock<() => void>;
      }

      let observers: ObserverStub[];

      beforeEach(() => {
        observers = [];
        vi.stubGlobal(
          'IntersectionObserver',
          class {
            readonly stub: ObserverStub;

            constructor(callback: ObserverStub['callback']) {
              this.stub = {callback, observed: [], disconnect: vi.fn()};
              observers.push(this.stub);
            }

            observe(element: unknown) {
              this.stub.observed.push(element);
            }

            disconnect() {
              this.stub.disconnect();
            }
          },
        );
      });

      it('builds no IntersectionObserver without the option', () => {
        makeDisplay();

        expect(observers).toHaveLength(0);
      });

      it('pauses while the canvas is outside the viewport and runs again once it is back', async () => {
        const {display, canvas, events} = makeDisplay({pauseOutsideViewport: true});

        expect(observers).toHaveLength(1);
        const observer = observers[0]!;
        expect(observer.observed).toEqual([canvas]);

        await display.start();
        events.length = 0;

        observer.callback([{isIntersecting: false}]);

        expect(events).toEqual([OnDisplayPause]);

        observer.callback([{isIntersecting: true}]);

        expect(events).toEqual([OnDisplayPause, OnDisplayRestart, OnDisplayStart]);

        display.dispose();

        expect(observer.disconnect).toHaveBeenCalled();
      });

      it('takes the visibilitychange listener and the IntersectionObserver down on dispose() also after an off(display) of the caller', () => {
        const {display} = makeDisplay({pauseOutsideViewport: true});
        const [, listener] = doc.addEventListener.mock.calls.find(([type]) => type === 'visibilitychange')!;

        off(display);
        display.dispose();

        expect(doc.removeEventListener).toHaveBeenCalledWith('visibilitychange', listener, false);
        expect(observers[0]!.disconnect).toHaveBeenCalledTimes(1);
      });

      it('does nothing where IntersectionObserver does not exist', () => {
        vi.stubGlobal('IntersectionObserver', undefined);

        expect(() => makeDisplay({pauseOutsideViewport: true})).not.toThrow();
      });
    });
  });
  describe('fullscreen', () => {
    // a canvas stub that sits in the document stub, below `parent`
    function inDocument(canvas: object, parent?: object) {
      Object.assign(canvas, {getRootNode: () => doc, parentElement: parent});
    }

    describe('resize-to="fullscreen"', () => {
      const onAttribute = (value: string) => ({getAttribute: (name: string) => (name === 'resize-to' ? value : null)});

      function deprecationWarnings(warn: Mock) {
        return warn.mock.calls.filter(([message]) => String(message).includes('resize-to="fullscreen" is deprecated'));
      }

      beforeEach(() => {
        vi.stubGlobal('window', {devicePixelRatio: 1, performance, innerWidth: 1024, innerHeight: 768});
      });

      // before the test that warns: the warning goes out once per page, and after it this one
      // could not tell
      it('resize-to="window" warns nothing', () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {}) as unknown as Mock;
        makeDisplayOnCanvas(onAttribute('window'));
        expect(deprecationWarnings(warn)).toHaveLength(0);
      });

      it('"fullscreen" and ":fullscreen" warn once per page and size like "window"', () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {}) as unknown as Mock;

        const {display} = makeDisplayOnCanvas(onAttribute('fullscreen'));
        display.resize();
        makeDisplayOnCanvas(onAttribute(':fullscreen'));

        expect(display.width).toBe(1024);
        expect(display.height).toBe(768);
        const warnings = deprecationWarnings(warn);
        expect(warnings).toHaveLength(1);
        expect(String(warnings[0]?.[0])).toContain('display.fullscreen');
      });
    });

    describe('the size source', () => {
      // an element stub of the document stub with a client rect of its own
      function box(width: number, height: number, parent?: object) {
        return {
          getRootNode: () => doc,
          parentElement: parent,
          getBoundingClientRect: () => ({width, height}),
        };
      }

      it('a canvas in fullscreen with its parent as size source measures the canvas', () => {
        const parent = box(800, 600);
        const {display, canvas} = makeDisplay({resizeToElement: parent as unknown as HTMLElement});
        inDocument(canvas, parent);
        // the browser forces a canvas in fullscreen to the size of the screen
        canvas.getBoundingClientRect.mockReturnValue({width: 1920, height: 1080});
        display.resize();
        expect(display.width).toBe(800);

        fireFullscreenChange(canvas);
        display.resize();

        expect(display.width).toBe(1920);
        expect(display.height).toBe(1080);
      });

      it('a canvas that measures itself measures a fullscreen parent', () => {
        const {display, canvas} = makeDisplay();
        const parent = box(800, 600);
        inDocument(canvas, parent);
        expect(display.width).toBe(320);

        fireFullscreenChange(parent);
        display.resize();

        expect(display.width).toBe(800);
        expect(display.height).toBe(600);
      });

      it('a canvas that measures itself returns to its size before the fullscreen after leaving it', () => {
        const {display, canvas} = makeDisplay();
        // the canvas reads back what the display wrote into its inline style, as in the browser
        const style = canvas.style as {width?: string; height?: string};
        canvas.getBoundingClientRect.mockImplementation(() => ({
          width: Number.parseFloat(style.width ?? '320') || 320,
          height: Number.parseFloat(style.height ?? '200') || 200,
        }));
        const parent = box(800, 600);
        inDocument(canvas, parent);
        display.resize();
        expect(display.width).toBe(320);

        fireFullscreenChange(parent);
        display.resize();
        expect(display.width).toBe(800);

        fireFullscreenChange(null);
        display.resize();

        expect(display.width).toBe(320);
        expect(display.height).toBe(200);
      });

      it('a size source inside the fullscreen element stays the size source', () => {
        const fullscreenElement = box(1920, 1080);
        const inner = box(500, 400, fullscreenElement);
        const {display, canvas} = makeDisplay({resizeToElement: inner as unknown as HTMLElement});
        inDocument(canvas, inner);

        fireFullscreenChange(fullscreenElement);
        display.resize();

        expect(display.width).toBe(500);
      });

      it('resize-to="window" stays on the window in fullscreen', () => {
        vi.stubGlobal('window', {devicePixelRatio: 1, performance, innerWidth: 1024, innerHeight: 768});
        const {display, canvas} = makeDisplayOnCanvas({
          getAttribute: (name: string) => (name === 'resize-to' ? 'window' : null),
        });
        const parent = box(800, 600);
        inDocument(canvas, parent);

        fireFullscreenChange(parent);
        display.resize();

        expect(display.width).toBe(1024);
      });

      it('resizeToCallback still wins in fullscreen', () => {
        const {display, canvas} = makeDisplay({resizeTo: () => [640, 480]});
        const parent = box(800, 600);
        inDocument(canvas, parent);

        fireFullscreenChange(parent);
        display.resize();

        expect(display.width).toBe(640);
      });

      it('a pseudo target of the controller counts as the containing fullscreen element', async () => {
        const {display, canvas} = makeDisplay({fullscreen: {fallback: 'pseudo'}});
        const parent = {...box(800, 600), classList: {add: vi.fn(), remove: vi.fn()}};
        inDocument(canvas, parent);

        await display.fullscreen.request();
        display.resize();
        expect(display.fullscreen.mode).toBe('pseudo');
        expect(display.width).toBe(800);

        await display.fullscreen.exit();
        display.resize();
        expect(display.width).toBe(320);
      });

      it('a new styleSheetRoot takes the rule of an active pseudo mode along', async () => {
        const {display, canvas} = makeDisplay({fullscreen: {fallback: 'pseudo'}});
        inDocument(canvas, {...box(800, 600), classList: {add: vi.fn(), remove: vi.fn()}});
        await display.fullscreen.request();
        // an identity of its own: an empty object would deep-equal the head stub
        const shadowRoot = {name: 'shadow-root'} as unknown as ShadowRoot;

        display.styleSheetRoot = shadowRoot;

        expect(Stylesheets.retainRule).toHaveBeenLastCalledWith(
          DisplayFullscreen.CssRulesPrefixPseudo,
          expect.any(String),
          shadowRoot,
        );
      });

      it('follows a request that resolves before the browser fires fullscreenchange', async () => {
        doc.fullscreenEnabled = true;
        const {display, canvas} = makeDisplay();
        // as the spec orders it: the fullscreen element is set and the promise resolves, the event
        // follows in the next rendering update
        const parent = {
          ...box(800, 600),
          requestFullscreen: vi.fn(() => {
            doc.fullscreenElement = parent;
            return Promise.resolve();
          }),
        };
        doc.exitFullscreen = vi.fn(() => {
          doc.fullscreenElement = null;
          return Promise.resolve();
        });
        inDocument(canvas, parent);

        await display.fullscreen.request();
        display.resize();
        expect(display.width, 'after the request').toBe(800);

        await display.fullscreen.exit();
        display.resize();
        expect(display.width, 'after the exit').toBe(320);
      });

      it('a canvas that measures itself and is the fullscreen element returns to its size after leaving it', () => {
        const {display, canvas} = makeDisplay();
        inDocument(canvas, box(800, 600));
        // the canvas reads back its inline style, and the browser forces it to the screen in fullscreen
        const style = canvas.style as {width?: string; height?: string};
        canvas.getBoundingClientRect.mockImplementation(() =>
          doc.fullscreenElement === canvas
            ? {width: 1920, height: 1080}
            : {width: Number.parseFloat(style.width ?? '320') || 320, height: Number.parseFloat(style.height ?? '200') || 200},
        );
        display.resize();
        expect(display.width).toBe(320);

        fireFullscreenChange(canvas);
        display.resize();
        expect(display.width).toBe(1920);

        fireFullscreenChange(null);
        display.resize();

        expect(display.width).toBe(320);
        expect(display.height).toBe(200);
      });

      it('a resizeToCallback keeps the inline size it made across a fullscreen', () => {
        let size: [number, number] = [300, 200];
        const {display, canvas} = makeDisplay({resizeTo: () => size});
        const parent = box(800, 600);
        inDocument(canvas, parent);
        display.resize();

        fireFullscreenChange(parent);
        size = [1920, 1080];
        display.resize();
        fireFullscreenChange(null);
        display.resize();

        expect(display.width).toBe(1920);
        expect((canvas.style as {width?: string}).width).toBe('1920px');
      });

      it('a fullscreen held past the dispose of its display: toggle() resolves false and the getters answer', async () => {
        const {display, canvas} = makeDisplay();
        inDocument(canvas, box(800, 600));
        const fs = display.fullscreen;

        display.dispose();

        expect(() => fs.isActive).not.toThrow();
        expect(fs.isActive).toBe(false);
        await expect(fs.toggle()).resolves.toBe(false);
      });

      it('stubs without getRootNode or parentElement do not throw', () => {
        const {display} = makeDisplay();

        expect(() => fireFullscreenChange({})).not.toThrow();
        expect(() => display.resize()).not.toThrow();
        expect(display.width).toBe(320);
      });

      it('dispose() takes every fullscreenchange listener off the document', () => {
        const {display} = makeDisplay();
        const added = doc.addEventListener.mock.calls.filter(([type]) => type === 'fullscreenchange').map(([, l]) => l);
        expect(added.length).toBeGreaterThanOrEqual(2);

        display.dispose();

        const removed = doc.removeEventListener.mock.calls.filter(([type]) => type === 'fullscreenchange').map(([, l]) => l);
        for (const listener of added) expect(removed).toContain(listener);
        expect(doc.listenerCount('fullscreenchange')).toBe(0);
      });
    });

    it('builds a DisplayFullscreen with the fullscreen option and answers it from fullscreen', () => {
      const {display} = makeDisplay({fullscreen: {navigationUI: 'show'}});

      expect(display.fullscreen).toBeInstanceOf(DisplayFullscreen);
      expect(display.fullscreen.navigationUI).toBe('show');
      expect(display.fullscreen.display).toBe(display);
    });

    it('does not hand the fullscreen option on to the renderer', () => {
      // a canvas of a window of its own, so it passes as an HTMLElement of that window
      class StubElement {}
      const canvas = Object.assign(new StubElement(), makeCanvas(), {
        tagName: 'CANVAS',
        // read before the renderer is built, so the canvas can be handed back as it was
        style: {getPropertyValue: () => '', getPropertyPriority: () => ''},
        ownerDocument: {...doc, defaultView: {HTMLElement: StubElement, devicePixelRatio: 1, performance}},
      });
      const createRenderer = vi.fn((_params: object) => makeRenderer().renderer as unknown as WebGPURenderer);
      try {
        displays.push(
          new Display(canvas as unknown as HTMLElement, {
            fullscreen: {navigationUI: 'show'},
            createRenderer: createRenderer as unknown as DisplayParameters['createRenderer'],
          }),
        );
      } catch {
        // the stub may not carry all the canvas path reads after the renderer; the call is what counts
      }
      expect(createRenderer).toHaveBeenCalled();
      expect(createRenderer.mock.calls[0]?.[0]).not.toHaveProperty('fullscreen');
    });

    it('fullscreen throws after dispose()', () => {
      const {display} = makeDisplay();
      display.dispose();
      expect(() => display.fullscreen).toThrow(/disposed/);
    });

    it('OnDisplayFullscreenChange goes out on the display and is retained', () => {
      doc.fullscreenEnabled = true;
      const {display, canvas} = makeDisplay();
      const parent = {getRootNode: () => doc};
      inDocument(canvas, parent);

      fireFullscreenChange(parent);

      const heard: DisplayFullscreenChangeProps[] = [];
      display.onFullscreenChange((props) => {
        heard.push(props);
      });
      expect(heard).toHaveLength(1);
      expect(heard[0]).toMatchObject({display, isActive: true, mode: 'native', element: parent});

      const named: unknown[] = [];
      on(display, OnDisplayFullscreenChange, (props: unknown) => {
        named.push(props);
      });
      expect(named).toHaveLength(1);
    });

    it('the default target is the parent of the canvas, else the canvas', () => {
      const {display, canvas} = makeDisplay();
      expect(display.fullscreen.element).toBe(canvas);

      const parent = {getRootNode: () => doc};
      inDocument(canvas, parent);
      expect(display.fullscreen.element).toBe(parent);
    });

    it('dispose() disposes the controller: its fullscreenchange listener leaves the document', () => {
      const {display} = makeDisplay();
      const listener = documentListener('fullscreenchange');
      expect(listener).toBeTypeOf('function');

      display.dispose();

      const removed = doc.removeEventListener.mock.calls.filter(([type]) => type === 'fullscreenchange').map(([, l]) => l);
      expect(removed).toContain(listener);
    });

    it('dispose() leaves a fullscreen the controller entered before it releases the renderer', async () => {
      doc.fullscreenEnabled = true;
      const order: string[] = [];
      doc.exitFullscreen = vi.fn(() => {
        order.push('exitFullscreen');
        return Promise.resolve();
      });
      const {display, canvas, renderer} = makeDisplay();
      renderer.dispose.mockImplementation(() => {
        order.push('renderer.dispose');
      });
      const parent = {
        getRootNode: () => doc,
        requestFullscreen: vi.fn(() => {
          fireFullscreenChange(parent);
          return Promise.resolve();
        }),
      };
      inDocument(canvas, parent);
      await display.fullscreen.request();

      display.dispose();

      expect(order[0]).toBe('exitFullscreen');
    });

    // eventize reports the throw of a listener that emitSafe() isolates with a console.warn line
    // that shows up in the test output. It is not asserted: eventize binds console.warn when it
    // loads, so a spy set here never sees the call (as in the specs of TextureStore)
    describe('a fullscreen listener that throws', () => {
      const thrower = () => {
        throw new Error('fullscreen listener fails on purpose');
      };

      it('a fullscreen listener that throws: request() resolves true, toggle() leaves, and the next request() asks the browser again', async () => {
        doc.fullscreenEnabled = true;
        doc.exitFullscreen = vi.fn(() => {
          fireFullscreenChange(null);
          return Promise.resolve();
        });
        const {display, canvas} = makeDisplay();
        const parent = {
          getRootNode: () => doc,
          requestFullscreen: vi.fn(() => {
            fireFullscreenChange(parent);
            return Promise.resolve();
          }),
        };
        inDocument(canvas, parent);
        const heard: boolean[] = [];
        display.onFullscreenChange(thrower);
        display.onFullscreenChange((props) => {
          heard.push(props.isActive);
        });

        await expect(display.fullscreen.request()).resolves.toBe(true);
        await expect(display.fullscreen.toggle()).resolves.toBe(false);
        expect(doc.exitFullscreen).toHaveBeenCalledTimes(1);
        await expect(display.fullscreen.request()).resolves.toBe(true);

        expect(parent.requestFullscreen).toHaveBeenCalledTimes(2);
        expect(heard).toEqual([true, false, true]);
      });

      it('exit() in the pseudo mode resolves false behind a fullscreen listener that throws', async () => {
        doc.fullscreenEnabled = false;
        const {display, canvas} = makeDisplay({fullscreen: {fallback: 'pseudo'}});
        inDocument(canvas, {getRootNode: () => doc, classList: {add: vi.fn(), remove: vi.fn()}});
        await display.fullscreen.request();
        display.onFullscreenChange(thrower);

        let exited: Promise<boolean> | undefined;
        expect(() => {
          exited = display.fullscreen.exit();
        }).not.toThrow();
        await expect(exited).resolves.toBe(false);
        expect(display.fullscreen.isActive).toBe(false);
      });

      it('dispose() runs to its end behind a fullscreen listener that throws while the pseudo mode holds', async () => {
        doc.fullscreenEnabled = false;
        const {display, canvas, renderer} = makeDisplay({fullscreen: {fallback: 'pseudo'}});
        inDocument(canvas, {getRootNode: () => doc, classList: {add: vi.fn(), remove: vi.fn()}});
        await display.fullscreen.request();
        display.onFullscreenChange(thrower);
        const disposed: Display[] = [];
        display.onDispose((d) => {
          disposed.push(d);
        });

        expect(() => display.dispose()).not.toThrow();

        expect(disposed).toEqual([display]);
        expect(display.isDisposed).toBe(true);
        expect(getSubscriptionCount(display)).toBe(0);
        await settle();
        expect(renderer.dispose).toHaveBeenCalledTimes(1);
      });
    });
  });
});
