import {emit, eventize, getSubscribedEventNames, getSubscriptionCount, type UnsubscribeFunc} from '@spearwolf/eventize';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';
import {OnDisplayDispose, OnDisplayRenderFrame} from '../events.js';
import {FixedFrameLoop, type FixedFrameLoopRenderProps, type FixedFrameLoopTickProps} from './FixedFrameLoop.js';
import type {Display} from './Display.js';
import type {DisplayEventProps} from './types.js';

function makeFakeDisplay(isDisposed = false): Display {
  return eventize({isDisposed}) as unknown as Display;
}

function makeFrame(deltaTime: number, extra?: Partial<DisplayEventProps>): DisplayEventProps {
  return {
    width: 100,
    height: 100,
    pixelRatio: 1,
    now: 0,
    deltaTime,
    rawDeltaTime: deltaTime,
    frameNo: 1,
    display: null as unknown as Display,
    renderer: null as unknown as DisplayEventProps['renderer'],
    ...extra,
  };
}

describe('FixedFrameLoop', () => {
  it('OnTick and OnRender are read-only for TypeScript', () => {
    // never called: the check is the one of the compiler
    const write = () => {
      // @ts-expect-error — onTick() subscribes under the name the loop emits under
      FixedFrameLoop.OnTick = Symbol('other');
      // @ts-expect-error — onRender() subscribes under the name the loop emits under
      FixedFrameLoop.OnRender = Symbol('other');
    };
    expect(write).toBeTypeOf('function');
  });

  let display: Display;
  let sim: FixedFrameLoop;
  let ticks: FixedFrameLoopTickProps[];
  let renders: FixedFrameLoopRenderProps[];

  beforeEach(() => {
    display = makeFakeDisplay();
    sim = new FixedFrameLoop(display, {fps: 60});
    ticks = [];
    renders = [];
    sim.onTick((p) => ticks.push(p));
    sim.onRender((p) => renders.push(p));
  });

  it('onTick() and onRender() hand back the function that takes the handler off again', () => {
    let calls = 0;
    const handler = () => {
      calls += 1;
    };

    const offTick: UnsubscribeFunc = sim.onTick(handler);
    const offRender: UnsubscribeFunc = sim.onRender(handler);

    offTick();
    offRender();

    emit(display, OnDisplayRenderFrame, makeFrame(1 / 60));

    expect(calls).toBe(0);
  });

  it('emits exactly one sim tick when deltaTime equals fixedDelta', () => {
    emit(display, OnDisplayRenderFrame, makeFrame(1 / 60));

    expect(ticks).toHaveLength(1);
    expect(ticks[0]!.tickNo).toBe(0);
    expect(ticks[0]!.tickTime).toBe(0);
    expect(ticks[0]!.fixedDelta).toBeCloseTo(1 / 60);

    expect(renders).toHaveLength(1);
    expect(renders[0]!.alpha).toBeCloseTo(0);
    expect(renders[0]!.tickTime).toBeCloseTo(1 / 60);
    expect(renders[0]!.tickNo).toBe(1);
  });

  it('emits no sim ticks when render frames are faster than the sim rate', () => {
    // 240Hz render frame vs 60Hz sim — accumulator below threshold
    emit(display, OnDisplayRenderFrame, makeFrame(1 / 240));

    expect(ticks).toHaveLength(0);
    expect(renders).toHaveLength(1);
    expect(renders[0]!.alpha).toBeCloseTo(0.25, 2);
  });

  it('accumulator drains over multiple short frames and produces one tick', () => {
    for (let i = 0; i < 4; i++) {
      emit(display, OnDisplayRenderFrame, makeFrame(1 / 240));
    }
    expect(ticks).toHaveLength(1);
    expect(renders).toHaveLength(4);
    // After the tick, alpha drops back near zero
    expect(renders[3]!.alpha).toBeLessThan(0.1);
  });

  it('alpha increases monotonically across render frames between sim ticks', () => {
    emit(display, OnDisplayRenderFrame, makeFrame(1 / 240));
    emit(display, OnDisplayRenderFrame, makeFrame(1 / 240));
    emit(display, OnDisplayRenderFrame, makeFrame(1 / 240));

    expect(renders[0]!.alpha).toBeLessThan(renders[1]!.alpha);
    expect(renders[1]!.alpha).toBeLessThan(renders[2]!.alpha);
    expect(renders[2]!.alpha).toBeLessThan(1);
  });

  it('emits multiple sim ticks when deltaTime is larger than fixedDelta', () => {
    // 50ms ≈ 3 * (1/60) + leftover
    emit(display, OnDisplayRenderFrame, makeFrame(0.05));

    expect(ticks).toHaveLength(3);
    expect(ticks.map((t) => t.tickNo)).toEqual([0, 1, 2]);
    expect(renders[0]!.tickNo).toBe(3);
    expect(renders[0]!.alpha).toBeGreaterThan(0);
    expect(renders[0]!.alpha).toBeLessThan(1);
  });

  it('spiral-of-death guard caps ticks per frame and discards the backlog', () => {
    sim.maxStepsPerFrame = 3;

    emit(display, OnDisplayRenderFrame, makeFrame(1.0)); // huge backlog

    expect(ticks).toHaveLength(3);
    expect(sim.tickTime).toBeCloseTo(3 / 60);

    // Next normal frame: accumulator was discarded, no immediate catch-up
    emit(display, OnDisplayRenderFrame, makeFrame(1 / 240));
    expect(ticks).toHaveLength(3);
  });

  describe('the delta it accumulates', () => {
    const makeLoop = (options: {fps?: number; maxStepsPerFrame?: number}) => {
      const loop = new FixedFrameLoop(makeFakeDisplay(), options);
      const loopTicks: FixedFrameLoopTickProps[] = [];
      const loopRenders: FixedFrameLoopRenderProps[] = [];
      loop.onTick((p) => loopTicks.push(p));
      loop.onRender((p) => loopRenders.push(p));
      return {loop, ticks: loopTicks, renders: loopRenders};
    };

    it('is rawDeltaTime, not the deltaTime that maxDeltaTime of the display has cut', () => {
      const {loop, ticks: loopTicks} = makeLoop({fps: 20});

      // a display at 20 fps under a maxDeltaTime of 1/30
      for (let i = 0; i < 10; i++) {
        emit(loop.display, OnDisplayRenderFrame, makeFrame(1 / 30, {rawDeltaTime: 1 / 20}));
      }

      expect(loopTicks).toHaveLength(10);
      expect(loop.tickTime).toBeCloseTo(0.5);
    });

    it('is deltaTime for props without a finite rawDeltaTime', () => {
      for (const rawDeltaTime of [undefined, NaN, Infinity]) {
        const {ticks: loopTicks, loop} = makeLoop({fps: 60});

        emit(loop.display, OnDisplayRenderFrame, makeFrame(1 / 60, {rawDeltaTime: rawDeltaTime as unknown as number}));

        expect(loopTicks, String(rawDeltaTime)).toHaveLength(1);
        expect(Number.isFinite(loop.alpha), String(rawDeltaTime)).toBe(true);
      }
    });

    it('meets the spiral-of-death guard uncut', () => {
      const {loop, ticks: loopTicks, renders: loopRenders} = makeLoop({fps: 60, maxStepsPerFrame: 5});

      emit(loop.display, OnDisplayRenderFrame, makeFrame(1 / 30, {rawDeltaTime: 0.2}));

      expect(loopTicks).toHaveLength(5);
      // the rest is discarded
      expect(loopRenders[0]!.alpha).toBe(0);
    });
  });

  it('forwards the original Display event props on OnRender', () => {
    emit(display, OnDisplayRenderFrame, makeFrame(1 / 60, {width: 1920, height: 1080, pixelRatio: 2, frameNo: 42, now: 123.45}));

    expect(renders[0]!.width).toBe(1920);
    expect(renders[0]!.height).toBe(1080);
    expect(renders[0]!.pixelRatio).toBe(2);
    expect(renders[0]!.frameNo).toBe(42);
    expect(renders[0]!.now).toBe(123.45);
  });

  it('fps can be updated at runtime', () => {
    sim.fps = 120;
    expect(sim.fixedDelta).toBeCloseTo(1 / 120);

    emit(display, OnDisplayRenderFrame, makeFrame(1 / 120));
    expect(ticks).toHaveLength(1);
  });

  it.each([-10, 0, NaN, Infinity, '30'])('fps refuses %s with a RangeError, and the loop keeps its rate', (value) => {
    expect(() => {
      sim.fps = value as number;
    }).toThrow(
      new RangeError(
        `FixedFrameLoop: fps must be a finite number above 0, got ${typeof value === 'string' ? `"${value}"` : value}`,
      ),
    );
    expect(sim.fps).toBe(60);
    expect(sim.fixedDelta).toBeCloseTo(1 / 60);
  });

  it.each([0, -60, NaN, Infinity])('the constructor refuses an fps of %s and builds no loop', (fps) => {
    const ownDisplay = makeFakeDisplay();

    expect(() => new FixedFrameLoop(ownDisplay, {fps})).toThrow(
      new RangeError(`new FixedFrameLoop(): fps must be a finite number above 0, got ${fps}`),
    );
    expect(getSubscriptionCount(ownDisplay), 'the listeners of the display').toBe(0);
  });

  it.each([undefined, null])('the constructor takes DefaultFps and DefaultMaxStepsPerFrame for options of %s', (value) => {
    const loop = new FixedFrameLoop(makeFakeDisplay(), {
      fps: value as number | undefined,
      maxStepsPerFrame: value as number | undefined,
    });

    expect(loop.fps).toBe(60);
    expect(loop.maxStepsPerFrame).toBe(5);
  });

  it.each([0, -1, 0.5, 2.5, NaN, Infinity])(
    'maxStepsPerFrame refuses %s with a RangeError, and the loop keeps its bound',
    (value) => {
      expect(() => {
        sim.maxStepsPerFrame = value;
      }).toThrow(new RangeError(`FixedFrameLoop: maxStepsPerFrame must be a whole number of 1 or more, got ${value}`));
      expect(sim.maxStepsPerFrame).toBe(5);

      emit(display, OnDisplayRenderFrame, makeFrame(0.05));
      expect(ticks).toHaveLength(3);
    },
  );

  it.each([0, 2.5])('the constructor refuses a maxStepsPerFrame of %s and builds no loop', (value) => {
    const ownDisplay = makeFakeDisplay();

    expect(() => new FixedFrameLoop(ownDisplay, {maxStepsPerFrame: value})).toThrow(
      new RangeError(`new FixedFrameLoop(): maxStepsPerFrame must be a whole number of 1 or more, got ${value}`),
    );
    expect(getSubscriptionCount(ownDisplay), 'the listeners of the display').toBe(0);
  });

  it('maxStepsPerFrame takes 1 and above', () => {
    sim.maxStepsPerFrame = 2;
    expect(sim.maxStepsPerFrame).toBe(2);
  });

  it('keeps the whole number it has when it is handed a fraction, and runs no tick above it', () => {
    sim.maxStepsPerFrame = 2;
    expect(() => {
      sim.maxStepsPerFrame = 2.5;
    }).toThrow(RangeError);

    expect(sim.maxStepsPerFrame).toBe(2);

    emit(display, OnDisplayRenderFrame, makeFrame(10 / 60));
    expect(ticks).toHaveLength(2);
  });

  it('reset() clears accumulator, tickTime, tickNo and alpha', () => {
    emit(display, OnDisplayRenderFrame, makeFrame(0.05));
    expect(sim.tickNo).toBe(3);
    expect(sim.tickTime).toBeGreaterThan(0);

    sim.reset();

    expect(sim.tickNo).toBe(0);
    expect(sim.tickTime).toBe(0);
    expect(sim.alpha).toBe(0);
  });

  describe('a listener of OnTick that changes the loop', () => {
    // the loop of the beforeEach above runs at 60 fps; its recording listeners stand in front

    it('reset() ends the frame with that tick, which does not count', () => {
      sim.onTick(() => {
        if (ticks.length === 2) sim.reset();
      });

      emit(display, OnDisplayRenderFrame, makeFrame(3.5 / 60));

      expect(ticks).toHaveLength(2);
      expect(renders).toHaveLength(1);
      expect(renders[0]!.alpha).toBe(0);
      expect(renders[0]!.tickNo).toBe(0);
      expect(renders[0]!.tickTime).toBe(0);

      emit(display, OnDisplayRenderFrame, makeFrame(1 / 60));

      expect(ticks).toHaveLength(3);
      expect(ticks[2]!.tickNo).toBe(0);
    });

    it('a new fps counts the running tick with the step it went out with', () => {
      sim.onTick(() => {
        sim.fps = 20;
      });

      emit(display, OnDisplayRenderFrame, makeFrame(1 / 60));

      expect(renders[0]!.alpha).toBeCloseTo(0);
      expect(renders[0]!.tickTime).toBeCloseTo(1 / 60);
    });

    it('a higher fps runs the following ticks of the frame with the new step', () => {
      sim.fps = 20;
      sim.onTick(() => {
        sim.fps = 100;
      });

      emit(display, OnDisplayRenderFrame, makeFrame(0.065));

      expect(ticks).toHaveLength(2);
      expect(renders[0]!.tickTime).toBeCloseTo(0.06);
      expect(renders[0]!.alpha).toBeCloseTo(0.5);
    });

    it('dispose() leaves that tick uncounted and sends nothing more', () => {
      sim.onTick(() => {
        if (ticks.length === 2) sim.dispose();
      });

      emit(display, OnDisplayRenderFrame, makeFrame(3.5 / 60));

      expect(ticks).toHaveLength(2);
      expect(renders).toHaveLength(0);
      expect(sim.tickNo).toBe(1);
      expect(sim.tickTime).toBeCloseTo(1 / 60);
    });

    it('the error of a listener that calls dispose() and then throws comes out of the frame unchanged', () => {
      const failure = new Error('tick');
      sim.onTick(() => {
        sim.dispose();
        throw failure;
      });

      let thrown: unknown;
      try {
        emit(display, OnDisplayRenderFrame, makeFrame(1 / 60));
      } catch (error) {
        thrown = error;
      }

      expect(thrown).toBe(failure);
      expect(renders).toHaveLength(0);
    });
  });

  describe('default statics the loop cannot run with', () => {
    // the statics are global: a value left behind would spoil every following test of the file
    const shippedFps = FixedFrameLoop.DefaultFps;
    const shippedMaxStepsPerFrame = FixedFrameLoop.DefaultMaxStepsPerFrame;

    afterEach(() => {
      FixedFrameLoop.DefaultFps = shippedFps;
      FixedFrameLoop.DefaultMaxStepsPerFrame = shippedMaxStepsPerFrame;
    });

    it.each([0, -60, NaN, Infinity])(
      'a DefaultFps of %s makes the constructor throw, when no fps option stands in for it',
      (fps) => {
        FixedFrameLoop.DefaultFps = fps;
        const ownDisplay = makeFakeDisplay();

        expect(() => new FixedFrameLoop(ownDisplay)).toThrow(
          new RangeError(`new FixedFrameLoop(): FixedFrameLoop.DefaultFps must be a finite number above 0, got ${fps}`),
        );
        expect(getSubscriptionCount(ownDisplay), 'the listeners of the display').toBe(0);
        expect(new FixedFrameLoop(makeFakeDisplay(), {fps: 30}).fps, 'with an fps option').toBe(30);
      },
    );

    it.each([0, -1, 0.5, 2.5, NaN, Infinity])(
      'a DefaultMaxStepsPerFrame of %s makes the constructor throw, when no maxStepsPerFrame option stands in for it',
      (value) => {
        FixedFrameLoop.DefaultMaxStepsPerFrame = value;

        expect(() => new FixedFrameLoop(makeFakeDisplay())).toThrow(
          new RangeError(
            `new FixedFrameLoop(): FixedFrameLoop.DefaultMaxStepsPerFrame must be a whole number of 1 or more, got ${value}`,
          ),
        );
        expect(new FixedFrameLoop(makeFakeDisplay(), {maxStepsPerFrame: 3}).maxStepsPerFrame, 'with the option').toBe(3);
      },
    );

    it('starts from a DefaultFps and DefaultMaxStepsPerFrame it can run with', () => {
      FixedFrameLoop.DefaultFps = 30;
      FixedFrameLoop.DefaultMaxStepsPerFrame = 2;

      const loop = new FixedFrameLoop(makeFakeDisplay());
      expect(loop.fps).toBe(30);
      expect(loop.fixedDelta).toBeCloseTo(1 / 30);
      expect(loop.maxStepsPerFrame).toBe(2);

      // the option wins
      const optioned = new FixedFrameLoop(makeFakeDisplay(), {fps: 120, maxStepsPerFrame: 4});
      expect(optioned.fps).toBe(120);
      expect(optioned.maxStepsPerFrame).toBe(4);
    });
  });

  describe('a listener that throws', () => {
    let ownDisplay: Display;
    let loop: FixedFrameLoop;
    let heardTicks: number[];
    let heardRenders: number[];

    // the listener that throws is subscribed first, so that every recording listener stands
    // behind it
    const build = (onTick?: (props: FixedFrameLoopTickProps) => void, onRender?: () => void) => {
      ownDisplay = makeFakeDisplay();
      loop = new FixedFrameLoop(ownDisplay, {fps: 60});
      heardTicks = [];
      heardRenders = [];
      if (onTick) loop.onTick(onTick);
      if (onRender) loop.onRender(onRender);
      loop.onTick(({tickNo}) => heardTicks.push(tickNo));
      loop.onRender(({tickNo}) => heardRenders.push(tickNo));
    };

    const thrownBy = (run: () => void): unknown => {
      try {
        run();
      } catch (error) {
        return error;
      }
      return undefined;
    };

    it('every listener of OnTick hears the tick behind one that throws, the tick counts, OnRender goes out, and the error comes out afterwards', () => {
      const tickError = new Error('tick');
      let thrown = false;
      build(() => {
        if (thrown) return;
        thrown = true;
        throw tickError;
      });

      expect(() => emit(ownDisplay, OnDisplayRenderFrame, makeFrame(1 / 60))).toThrow(tickError);
      expect(heardTicks).toEqual([0]);
      expect(heardRenders).toEqual([1]);
      expect(loop.tickNo).toBe(1);

      emit(ownDisplay, OnDisplayRenderFrame, makeFrame(1 / 60));

      // the next frame brings the next tick, not the one that threw again
      expect(heardTicks).toEqual([0, 1]);
    });

    it('hands the error out as it was thrown', () => {
      const tickError = new Error('tick');
      build(() => {
        throw tickError;
      });

      expect(thrownBy(() => emit(ownDisplay, OnDisplayRenderFrame, makeFrame(1 / 60)))).toBe(tickError);
    });

    it('a listener that throws in every tick of a frame: every tick runs, and the errors come out together as an AggregateError', () => {
      const errors = [new Error('tick 0'), new Error('tick 1'), new Error('tick 2')];
      build(({tickNo}) => {
        throw errors[tickNo];
      });

      const thrown = thrownBy(() => emit(ownDisplay, OnDisplayRenderFrame, makeFrame(0.05)));

      expect(thrown).toBeInstanceOf(AggregateError);
      expect((thrown as AggregateError).errors).toEqual(errors);
      expect((thrown as AggregateError).errors[0]).toBe(errors[0]);
      expect((thrown as AggregateError).message).toBe(
        'FixedFrameLoop: listeners threw in more than one OnTick or OnRender of the frame',
      );
      expect(heardTicks).toEqual([0, 1, 2]);
      expect(heardRenders).toEqual([3]);
      expect(loop.tickNo).toBe(3);
    });

    it('a tick listener and a render listener that throw come out together', () => {
      const tickError = new Error('tick');
      const renderError = new Error('render');
      build(
        () => {
          throw tickError;
        },
        () => {
          throw renderError;
        },
      );

      const thrown = thrownBy(() => emit(ownDisplay, OnDisplayRenderFrame, makeFrame(1 / 60)));

      expect(thrown).toBeInstanceOf(AggregateError);
      expect((thrown as AggregateError).errors).toStrictEqual([tickError, renderError]);
      expect((thrown as AggregateError).errors[1]).toBe(renderError);
    });

    it('a render listener that throws ends the dispatch for the render listeners behind it, comes out unchanged, and the next frame runs as usual', () => {
      const renderError = new Error('render');
      let thrown = false;
      build(undefined, () => {
        if (thrown) return;
        thrown = true;
        throw renderError;
      });

      expect(thrownBy(() => emit(ownDisplay, OnDisplayRenderFrame, makeFrame(1 / 60)))).toBe(renderError);
      expect(heardTicks).toEqual([0]);
      expect(heardRenders).toEqual([]);

      emit(ownDisplay, OnDisplayRenderFrame, makeFrame(1 / 60));

      expect(heardTicks).toEqual([0, 1]);
      expect(heardRenders).toEqual([2]);
    });
  });

  describe('a display that has been disposed', () => {
    it('the constructor refuses it and builds no loop', () => {
      const deadDisplay = makeFakeDisplay(true);
      const subscriptionsBefore = getSubscriptionCount(deadDisplay);

      expect(() => new FixedFrameLoop(deadDisplay)).toThrow(/has been disposed/);

      // nothing came into being, so nothing listens on the display either
      expect(getSubscriptionCount(deadDisplay)).toBe(subscriptionsBefore);
    });
  });

  describe('dispose()', () => {
    // (a) has no subject here: this loop builds nothing that needs releasing. It holds the
    // Display it was handed and a handful of numbers of its own.

    // (b) the Display is handed in and belongs to the caller — the loop leaves it holding
    // exactly the subscriptions it found on it
    it('leaves the Display it was handed exactly as it found it', () => {
      const ownDisplay = makeFakeDisplay();
      const subscriptionsBefore = getSubscriptionCount(ownDisplay);

      const loop = new FixedFrameLoop(ownDisplay, {fps: 60});

      expect(getSubscriptionCount(ownDisplay), 'the loop subscribes while it is alive').toBeGreaterThan(subscriptionsBefore);

      loop.dispose();

      // naming the events makes a leftover subscription readable in the failure message
      expect(getSubscribedEventNames(ownDisplay)).toEqual([]);
      expect(getSubscriptionCount(ownDisplay)).toBe(subscriptionsBefore);
    });

    // (c) every public member behaves after dispose() as its TSDoc says
    it('dispose() unsubscribes from Display and ignores further frames', () => {
      sim.dispose();

      emit(display, OnDisplayRenderFrame, makeFrame(1 / 60));

      expect(ticks).toHaveLength(0);
      expect(renders).toHaveLength(0);
      expect(sim.isDisposed).toBe(true);
    });

    it('behaves as documented after dispose()', () => {
      emit(display, OnDisplayRenderFrame, makeFrame(0.05));

      const {fps, fixedDelta, tickTime, tickNo, alpha} = sim;
      expect(tickNo, 'the loop ran before it was disposed').toBe(3);
      expect(alpha, 'the loop ran before it was disposed').toBeGreaterThan(0);

      sim.dispose();

      expect(sim.isDisposed).toBe(true);

      expect(sim.fps).toBe(fps);
      expect(sim.fixedDelta).toBe(fixedDelta);
      expect(sim.tickTime).toBe(tickTime);
      expect(sim.tickNo).toBe(tickNo);
      expect(sim.alpha).toBe(alpha);

      sim.reset();

      expect(sim.tickTime, 'reset() after dispose()').toBe(tickTime);
      expect(sim.tickNo, 'reset() after dispose()').toBe(tickNo);
      expect(sim.alpha, 'reset() after dispose()').toBe(alpha);

      let lateCalls = 0;
      sim.onTick(() => {
        lateCalls += 1;
      });
      sim.onRender(() => {
        lateCalls += 1;
      });

      emit(display, OnDisplayRenderFrame, makeFrame(0.05));

      expect(lateCalls, 'a handler subscribed after dispose()').toBe(0);
    });

    // (d) the second call throws nothing and releases nothing a second time
    it('dispose() is idempotent', () => {
      sim.dispose();
      expect(() => sim.dispose()).not.toThrow();
      expect(sim.isDisposed).toBe(true);
    });

    it('disposes itself when Display fires OnDisplayDispose', () => {
      emit(display, OnDisplayDispose, display);
      expect(sim.isDisposed).toBe(true);
    });

    // (e) has no subject here: this loop creates neither signals nor effects.

    // (f) has no subject here: this loop borrows nothing — no pool hands it a slot and no
    // factory hands it a tile.
  });
});
