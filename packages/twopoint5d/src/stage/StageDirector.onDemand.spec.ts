import {on} from '@spearwolf/eventize';
import {Color, PerspectiveCamera} from 'three/webgpu';
import {afterEach, beforeEach, describe, expect, it, type MockInstance, vi} from 'vitest';
import {OnStageUpdateFrame} from '../events.js';
import {createRendererMock, type FakeStage, fakeHost, fakeStage} from '../testing/stageFixtures.js';
import {announceTextureArrival, textureArrivalListenerCount} from '../texture/textureArrivals.js';
import {CameraProjection} from './CameraProjection.js';
import {ParallaxProjection} from './ParallaxProjection.js';
import {Stage2D} from './Stage2D.js';
import {StageDirector} from './StageDirector.js';
import {StageMask} from './StageMask.js';
import {StageRenderer} from './StageRenderer.js';

describe('StageDirector drawing on demand', () => {
  let host: ReturnType<typeof fakeHost>;
  let director: StageDirector;
  let renderTo: MockInstance<StageDirector['renderTo']>;
  let a: FakeStage;
  let b: FakeStage;

  /** Runs `count` frames of the host and answers how many of them drew. */
  const drawsIn = (count = 1, opts?: Parameters<typeof host.frame>[0]): number => {
    const before = renderTo.mock.calls.length;
    for (let i = 0; i < count; i++) host.frame(opts);
    return renderTo.mock.calls.length - before;
  };

  const onDemand = (h = host) => {
    const d = new StageDirector(h, {drawing: 'on-demand'});
    renderTo = vi.spyOn(d, 'renderTo').mockImplementation(() => {});
    return d;
  };

  /** A director whose first frame has drawn and whose next frame draws nothing. */
  const idle = (setup?: (d: StageDirector) => void) => {
    director = onDemand();
    setup?.(director);
    host.frame();
    host.frame();
    expect(drawsIn(1)).toBe(0);
    return director;
  };

  beforeEach(() => {
    host = fakeHost();
    a = fakeStage('a');
    b = fakeStage('b');
  });

  afterEach(() => {
    director?.dispose();
  });

  it('continuous draws every frame and still runs the steps', () => {
    director = new StageDirector(host);
    renderTo = vi.spyOn(director, 'renderTo').mockImplementation(() => {});
    const step = vi.fn(() => false);
    director.frames.onFrame(step);
    expect(director.drawing).toBe('continuous');
    expect(drawsIn(5)).toBe(5);
    expect(step).toHaveBeenCalledTimes(5);
    expect(director.frames.frames).toBe(0);
  });

  it('on-demand draws the first frame and then nothing while nothing changes', () => {
    director = onDemand();
    director.show(a);
    expect(director.drawing).toBe('on-demand');
    expect(drawsIn(1)).toBe(1);
    expect(drawsIn(10)).toBe(0);
    // the frames run on: the layer is updated in every one of them
    expect(a.updateFrame).toHaveBeenCalledTimes(11);
    expect(renderTo).toHaveBeenCalledWith(host.renderer);
  });

  it('a frame step and a draw that throw in one frame both come out, the step first', () => {
    director = onDemand();
    const stepError = new Error('a frame step that throws');
    const drawError = new Error('a draw that throws');
    director.frames.onFrame(() => {
      throw stepError;
    });
    renderTo.mockImplementation(() => {
      throw drawError;
    });

    let thrown: unknown;
    try {
      host.frame();
    } catch (caught) {
      thrown = caught;
    }

    expect(thrown).toBeInstanceOf(AggregateError);
    expect((thrown as AggregateError).errors).toEqual([stepError, drawError]);
    expect((thrown as AggregateError).message).toBe('StageDirector: a frame step and the draw of the frame threw');
  });

  it('a step answering true draws its own frame', () => {
    idle();
    let moved = false;
    director.frames.onFrame(() => moved);
    moved = true;
    expect(drawsIn(1)).toBe(1);
    moved = false;
    expect(drawsIn(3)).toBe(0);
  });

  it('a step of a frozen layer draws nothing', () => {
    idle((d) => d.show(a));
    director.freeze(a);
    host.frame();
    director.frames.onFrame(() => true, a);
    expect(drawsIn(3)).toBe(0);
  });

  it('a step of a stage outside the stack draws nothing', () => {
    idle((d) => d.show(a));
    director.frames.onFrame(() => true, b);
    // never shown: its step runs and asks for nothing
    expect(drawsIn(3)).toBe(0);
    director.show(b);
    expect(drawsIn(3)).toBe(3);
    director.hide(b);
    host.frame(); // the frame of the change of the stack
    expect(drawsIn(3)).toBe(0);
    director.show(b);
    host.frame();
    director.remove(b);
    host.frame();
    expect(drawsIn(3)).toBe(0);
  });

  it('a step of a mask stage counts while the mask is on a slot', () => {
    idle((d) => d.show(a));
    const maskStage = fakeStage('mask');
    director.frames.onFrame(() => true, maskStage);
    expect(drawsIn(2)).toBe(0);
    director.setMask(a, new StageMask(maskStage as never));
    expect(drawsIn(3)).toBe(3);
  });

  it('a running transition draws every frame, the frame it ends in included', () => {
    idle((d) => d.show(a));
    director.replace(a, b, {duration: 0.04, easing: 'linear'});
    let frames = 0;
    while (director.transitions.length > 0 && frames < 10) {
      expect(drawsIn(1)).toBe(1);
      frames++;
    }
    // the last of these frames is the one the transition ended in
    expect(director.transitions).toHaveLength(0);
    expect(frames).toBeGreaterThanOrEqual(3);
    expect(drawsIn(3)).toBe(0);
  });

  describe('a running transition of a director inside', () => {
    let inner: StageDirector;

    beforeEach(() => {
      inner = new StageDirector();
      inner.setStack([a]);
    });

    it.each([
      ['as a layer', () => inner],
      [
        'in a StageRenderer that is a layer',
        () => {
          const room = new StageRenderer();
          room.add(inner);
          return room;
        },
      ],
    ])('draws every frame, the frame it ends in included: %s', (_place, layer) => {
      idle((d) => d.show(layer()));
      inner.replace(a, b, {duration: 0.08, easing: 'linear'});
      let frames = 0;
      while (inner.transitions.length > 0 && frames < 20) {
        expect(drawsIn(1), `frame ${frames}`).toBe(1);
        frames++;
      }
      expect(inner.transitions).toHaveLength(0);
      expect(frames).toBeGreaterThanOrEqual(5);
      expect(drawsIn(3)).toBe(0);
    });

    it('draws every frame while a manual one runs', () => {
      idle((d) => d.show(inner));
      const t = inner.replace(a, b, {manual: true});
      expect(drawsIn(6)).toBe(6);
      t.complete();
      host.frame();
      expect(drawsIn(3)).toBe(0);
    });

    it('draws nothing while the director inside is frozen', () => {
      idle((d) => d.show(inner));
      inner.replace(a, b, {duration: 1});
      expect(drawsIn(3)).toBe(3);
      director.freeze(inner);
      host.frame();
      expect(drawsIn(3)).toBe(0);
    });
  });

  describe('a change of the stack draws the next frame', () => {
    const c = () => fakeStage('c');
    it.each<[string, (d: StageDirector, x: {a: FakeStage; b: FakeStage}) => void]>([
      ['show', (d) => d.show(c())],
      ['hide', (d, {a}) => d.hide(a)],
      ['replace', (d, {a}) => d.replace(a, c())],
      ['push', (d) => d.push(c())],
      ['pop', (d) => d.pop()],
      ['setStack', (d, {b}) => d.setStack([b])],
      ['add', (d) => d.add(c())],
      ['remove', (d, {a}) => d.remove(a)],
      ['setMask', (d, {a}) => d.setMask(a, new StageMask(fakeStage('mask') as never))],
      ['freeze', (d, {a}) => d.freeze(a)],
      ['run', (d, {b}) => d.run(b)],
      ['setClearColor', (d) => d.setClearColor(new Color(0x123456))],
    ])('%s', (_name, change) => {
      idle((d) => {
        d.setStack([a, b]);
        d.freeze(b);
      });
      change(director, {a, b});
      expect(drawsIn(1)).toBe(1);
    });
  });

  it.each<['clear' | 'clearColorBuffer' | 'clearDepthBuffer' | 'clearStencilBuffer', boolean] | ['clearAlpha', number]>([
    ['clear', true],
    ['clearAlpha', 0],
    ['clearColorBuffer', false],
    ['clearDepthBuffer', false],
    ['clearStencilBuffer', false],
  ])(
    'a write to %s draws the next frame, of the director and of a StageRenderer among its layers; a write of the value it has draws none',
    (field, value) => {
      const write = (target: StageRenderer, v: boolean | number) => {
        (target as unknown as Record<string, boolean | number>)[field] = v;
      };
      const nested = new StageRenderer();
      idle((d) => d.show(nested));

      const before = director[field];
      write(director, before);
      expect(drawsIn(1)).toBe(0);
      write(director, value);
      expect(drawsIn(1)).toBe(1);
      expect(drawsIn(1)).toBe(0);

      write(nested, nested[field]);
      expect(drawsIn(1)).toBe(0);
      write(nested, value);
      expect(drawsIn(1)).toBe(1);
      expect(drawsIn(1)).toBe(0);
    },
  );

  it('a resize while idle draws', () => {
    idle((d) => d.show(a));
    host.resize(80, 60);
    expect(drawsIn(1)).toBe(1);
    // the same size is no change
    host.resize(80, 60);
    expect(drawsIn(1)).toBe(0);
  });

  it('a change of the pixel ratio alone draws', () => {
    idle((d) => d.show(a));
    // the way Display#resolutionScale reaches a host: OnDisplayResize with the size as it was
    host.resize(64, 64, 1.5);
    expect(director.pixelRatio).toBe(1.5);
    expect(drawsIn(1)).toBe(1);
    expect(drawsIn(1)).toBe(0);
  });

  it('a restart of the host draws', () => {
    idle((d) => d.show(a));
    host.restart();
    expect(drawsIn(1)).toBe(1);
  });

  it('a new renderer in the props draws', () => {
    idle((d) => d.show(a));
    const other = createRendererMock();
    expect(drawsIn(1, {renderer: other})).toBe(1);
    expect(renderTo).toHaveBeenLastCalledWith(other);
    expect(drawsIn(1, {renderer: other})).toBe(0);
  });

  it('a frame the loop did not emit draws', () => {
    idle((d) => d.show(a));
    expect(drawsIn(1, {byHand: true})).toBe(1);
    // the frames of the loop after it are judged as before: the frameNo of the display has run
    // ahead of the frameNo of its loop for good
    expect(drawsIn(3)).toBe(0);
    expect(drawsIn(1, {byHand: true})).toBe(1);
  });

  it('a host whose props carry no display counts every frame as one of the loop', () => {
    const plain = fakeHost();
    const frame = plain.frame;
    plain.frame = (opts) => {
      (plain.display as {frameLoop?: unknown}).frameLoop = undefined;
      frame(opts);
    };
    host = plain;
    idle((d) => d.show(a));
    expect(drawsIn(3, {byHand: true})).toBe(0);
  });

  it('a report from OnStageUpdateFrame draws the same frame', () => {
    const stage = new Stage2D(new ParallaxProjection('xy|bottom-left', {fit: 'contain', width: 100}));
    idle((d) => d.show(stage));
    let move = false;
    on(stage, OnStageUpdateFrame, () => {
      if (move) director.frames.invalidate();
    });
    move = true;
    expect(drawsIn(1)).toBe(1);
    move = false;
    expect(drawsIn(2)).toBe(0);
  });

  it("a layer's camera placed by its projection draws", () => {
    const source = new PerspectiveCamera(50, 1, 0.1, 100);
    const stage = new Stage2D(new CameraProjection(source));
    idle((d) => d.show(stage));
    source.position.x += 1;
    expect(drawsIn(1)).toBe(1);
    expect(drawsIn(2)).toBe(0);
  });

  it('a drawn frame does not invalidate the next one', () => {
    director = new StageDirector(host, {drawing: 'on-demand'});
    // the draw goes through: the director picks the shape of its stack and sets its pipeline
    renderTo = vi.spyOn(director, 'renderTo');
    director.show(a);
    expect(drawsIn(1)).toBe(1);
    expect(director.pipeline).toBeDefined();
    expect(drawsIn(3)).toBe(0);
    director.show(b, {duration: 0.016, easing: 'linear'});
    expect(drawsIn(1)).toBe(1);
    // the shape of the transition and then the shape of the stack after it: drawn, not invalidated
    host.frame();
    expect(drawsIn(3)).toBe(0);
  });

  it('the pacer follows the host', () => {
    director = onDemand();
    const step = vi.fn(() => false);
    director.frames.onFrame(step);
    host.frame();
    expect(step).toHaveBeenCalledTimes(1);

    director.detach();
    host.frame();
    expect(step).toHaveBeenCalledTimes(1);

    const second = fakeHost();
    director.attach(second);
    host.frame();
    expect(step).toHaveBeenCalledTimes(1);
    second.frame();
    expect(step).toHaveBeenCalledTimes(2);
    // the first frame on the new host draws: its canvas has never shown the director
    expect(renderTo).toHaveBeenLastCalledWith(second.renderer);

    // moved by parent =, straight from one host to the other
    director.parent = host;
    second.frame();
    expect(step).toHaveBeenCalledTimes(2);
    host.frame();
    expect(step).toHaveBeenCalledTimes(3);
  });

  describe('refusals', () => {
    it("drawing must be 'continuous' or 'on-demand'", () => {
      expect(() => new StageDirector(undefined, {drawing: 'always' as never})).toThrow(
        new TypeError(`new StageDirector(): drawing must be 'continuous' or 'on-demand', got "always"`),
      );
      expect(host.frameListeners).toBe(0);
      expect(() => new StageDirector(host, {drawing: 'always' as never})).toThrow(TypeError);
      expect(host.frameListeners).toBe(0);
    });

    it('verify must be a boolean', () => {
      expect(() => new StageDirector(undefined, {drawing: 'on-demand', verify: 'yes' as never})).toThrow(
        new TypeError('new StageDirector(): verify must be a boolean, got "yes"'),
      );
    });

    it("verify takes drawing: 'on-demand'", () => {
      expect(() => new StageDirector(undefined, {verify: true})).toThrow(
        new Error("new StageDirector(): verify takes drawing: 'on-demand'"),
      );
      expect(() => new StageDirector(undefined, {drawing: 'continuous', verify: true})).toThrow(Error);
      expect(() => new StageDirector(undefined, {drawing: 'on-demand', verify: true}).dispose()).not.toThrow();
      expect(() => new StageDirector(undefined, {verify: false}).dispose()).not.toThrow();
    });

    it('the options must be an object', () => {
      expect(() => new StageDirector(undefined, 'on-demand' as never)).toThrow(
        new TypeError('new StageDirector(): the options must be an object, got "on-demand"'),
      );
    });

    const needsHost = 'StageDirector: a director that draws on demand needs a host such as a Display, not a parent StageRenderer';

    it('an on-demand director refuses a parent StageRenderer in the constructor', () => {
      const parent = new StageRenderer();
      expect(() => new StageDirector(parent, {drawing: 'on-demand'})).toThrow(new Error(needsHost));
      expect(parent.stages).toHaveLength(0);
      parent.dispose();
    });

    it('an on-demand director refuses a parent StageRenderer through parent = and attach(), and keeps its holder', () => {
      director = onDemand();
      const parent = new StageRenderer();
      expect(() => {
        director.parent = parent;
      }).toThrow(new Error(needsHost));
      expect(() => director.attach(parent)).toThrow(new Error(needsHost));
      expect(director.parent).toBe(host);
      expect(parent.stages).toHaveLength(0);
      // still driven by its host
      const step = vi.fn();
      director.frames.onFrame(step);
      host.frame();
      expect(step).toHaveBeenCalledTimes(1);
      parent.dispose();
    });

    it("a parent renderer's add() refuses an on-demand director and changes nothing", () => {
      director = onDemand();
      const parent = new StageRenderer();
      const other = fakeStage('other');
      parent.add(other);
      expect(() => parent.add(director)).toThrow(new Error(needsHost));
      expect(director.parent).toBe(host);
      expect(parent.stages.map((item) => item.stage)).toEqual([other]);
      const step = vi.fn();
      director.frames.onFrame(step);
      host.frame();
      expect(step).toHaveBeenCalledTimes(1);
      parent.dispose();
    });

    it('a director refuses an on-demand director as a layer and changes nothing', () => {
      director = onDemand();
      const outer = new StageDirector();
      outer.show(a);
      expect(() => outer.show(director)).toThrow(new Error(needsHost));
      expect(() => outer.add(director)).toThrow(new Error(needsHost));
      expect(outer.stack).toEqual([a]);
      expect(outer.stages).toHaveLength(1);
      expect(director.parent).toBe(host);
      outer.dispose();
    });

    it('a continuous director takes a parent StageRenderer', () => {
      const parent = new StageRenderer();
      director = new StageDirector(parent);
      expect(director.parent).toBe(parent);
      parent.dispose();
    });
  });

  it('a texture arrival draws the next frame', () => {
    idle();
    announceTextureArrival();
    expect(drawsIn(1)).toBe(1);
    expect(drawsIn(3)).toBe(0);
  });

  it('a disposed director hears no arrivals', () => {
    idle();
    director.dispose();
    const invalidate = vi.spyOn(director.frames, 'invalidate');
    announceTextureArrival();
    expect(invalidate).not.toHaveBeenCalled();
  });

  it('a constructor that throws on its host leaves no arrival listener', () => {
    const before = textureArrivalListenerCount();
    const refusing = Object.assign(fakeHost(), {
      onRestart() {
        throw new Error('no restarts here');
      },
    });
    expect(() => new StageDirector(refusing, {drawing: 'on-demand'})).toThrow('no restarts here');
    const disposed = Object.assign(fakeHost(), {isDisposed: true});
    expect(() => new StageDirector(disposed, {drawing: 'on-demand'})).toThrow('that host has been disposed');
    expect(textureArrivalListenerCount()).toBe(before);
  });

  it('a continuous director holds no arrival listener', () => {
    const before = textureArrivalListenerCount();
    director = new StageDirector(host);
    expect(textureArrivalListenerCount()).toBe(before);
  });

  it('an unhosted on-demand director holds no arrival listener; joining a host subscribes, leaving unsubscribes', () => {
    const before = textureArrivalListenerCount();
    director = new StageDirector(undefined, {drawing: 'on-demand'});
    expect(textureArrivalListenerCount()).toBe(before);
    director.attach(host);
    expect(textureArrivalListenerCount()).toBe(before + 1);
    // moved straight to another host: still one listener
    director.parent = fakeHost();
    expect(textureArrivalListenerCount()).toBe(before + 1);
    director.detach();
    expect(textureArrivalListenerCount()).toBe(before);
    director.attach(host);
    director.dispose();
    expect(textureArrivalListenerCount()).toBe(before);
  });

  it('dispose() disposes frames', () => {
    director = onDemand();
    const release = director.frames.hold();
    director.dispose();
    expect(director.frames.isDisposed).toBe(true);
    expect(() => release()).not.toThrow();
    expect(host.frameListeners).toBe(0);
  });
});
