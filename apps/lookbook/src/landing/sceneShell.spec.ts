import {describe, expect, it, vi} from 'vitest';
import type {SceneEnv} from './sceneHost';
import {openSceneShell, type ShellDisplay} from './sceneShell';

type Listener = () => void;

const fakeCanvas = () => {
  const listeners = new Map<string, {cb: Listener; signal?: AbortSignal}>();
  return {
    className: '',
    attributes: {} as Record<string, string>,
    setAttribute(name: string, value: string) {
      this.attributes[name] = value;
    },
    removeAttribute(name: string) {
      delete this.attributes[name];
    },
    listeners,
    remove: vi.fn(),
    append: vi.fn(),
    addEventListener: vi.fn((type: string, cb: Listener, options?: {signal?: AbortSignal}) => {
      listeners.set(type, {cb, signal: options?.signal});
    }),
    fire(type: string) {
      const listener = listeners.get(type);
      if (listener && !listener.signal?.aborted) listener.cb();
    },
  };
};

type FakeCanvas = ReturnType<typeof fakeCanvas>;

/** Stubs `document.createElement('canvas')`; answers the canvas it hands out. */
const stubCanvas = (): FakeCanvas => {
  const canvas = fakeCanvas();
  vi.stubGlobal('document', {createElement: vi.fn(() => canvas)});
  return canvas;
};

const fakeEnv = (motion = true) => {
  const listeners = new Set<(motion: boolean) => void>();
  const off = vi.fn();
  const env = {
    motion,
    fail: vi.fn(),
    onMotionChange: vi.fn((cb: (motion: boolean) => void) => {
      listeners.add(cb);
      return () => {
        off();
        listeners.delete(cb);
      };
    }),
  };
  return {
    env,
    off,
    change(allowed: boolean) {
      for (const cb of listeners) cb(allowed);
    },
  };
};

const fakeDisplay = () => {
  const deviceLost = vi.fn();
  const renderer = {onDeviceLost: deviceLost as (info: {api: string; message: string}) => void};
  return {renderer, deviceLost, dispose: vi.fn()};
};

const asDisplay = (display: ReturnType<typeof fakeDisplay>) => display as unknown as ShellDisplay;
const asEnv = (env: ReturnType<typeof fakeEnv>['env']) => env as unknown as SceneEnv;
const asBox = (box: {append: unknown}) => box as unknown as HTMLElement;

const open = (
  options: {still?: {hidden: boolean} | null; container?: FakeCanvas; describedBy?: FakeCanvas; motion?: boolean} = {},
) => {
  const canvas = stubCanvas();
  const box = {append: vi.fn()};
  const still = options.still === undefined ? {hidden: false} : options.still;
  const env = fakeEnv(options.motion);
  const onMotionChange = vi.fn();
  const shell = openSceneShell({
    subject: 'aScene',
    env: asEnv(env.env),
    box: asBox(box),
    className: 'a-canvas',
    still: still as HTMLImageElement | null,
    container: options.container as unknown as HTMLElement | undefined,
    describedBy: options.describedBy as unknown as HTMLElement | undefined,
    onMotionChange,
  });
  return {shell, canvas, box, still, env, onMotionChange};
};

describe('openSceneShell()', () => {
  it('puts a canvas with its class into the box', () => {
    const {shell, canvas, box} = open();
    expect(shell.canvas).toBe(canvas);
    expect(canvas.className).toBe('a-canvas');
    expect(box.append).toHaveBeenCalledWith(canvas);
  });

  it('puts the canvas into a container, and the container into the box', () => {
    const container = fakeCanvas();
    const {canvas, box} = open({container});
    expect(container.append).toHaveBeenCalledWith(canvas);
    expect(box.append).toHaveBeenCalledWith(container);
  });

  it('hides the still on the first frame shown, once', () => {
    const {shell, still} = open();
    expect(still?.hidden).toBe(false);
    shell.shown();
    expect(still?.hidden).toBe(true);
    still!.hidden = false;
    shell.shown();
    expect(still?.hidden).toBe(false);
  });

  it('names the canvas after the alt of the still once it is shown, so the scene keeps its text alternative', () => {
    const {shell, canvas, still} = open({still: {hidden: false, alt: 'Four layers of a city'} as {hidden: boolean}});
    expect(canvas.attributes).toEqual({});
    shell.shown();
    expect(canvas.attributes).toEqual({role: 'img', 'aria-label': 'Four layers of a city'});
    expect(still?.hidden).toBe(true);
  });

  it('reads the alt at the moment the scene is shown', () => {
    const still = {hidden: false, alt: 'before'};
    const {shell, canvas} = open({still: still as {hidden: boolean}});
    still.alt = 'after';
    shell.shown();
    expect(canvas.attributes['aria-label']).toBe('after');
  });

  it('leaves the canvas of a scene in its own container unnamed: that layer is hidden from assistive technology', () => {
    const {shell, canvas} = open({container: fakeCanvas(), still: {hidden: false, alt: 'A comic critter'} as {hidden: boolean}});
    shell.shown();
    expect(canvas.attributes).toEqual({});
  });

  it('names the panel instead while the scene draws in a layer of its own, and gives the name up as it goes', () => {
    const panel = fakeCanvas();
    const {shell, canvas} = open({
      container: fakeCanvas(),
      describedBy: panel,
      still: {hidden: false, alt: 'A comic critter'} as {hidden: boolean},
    });
    shell.shown();
    expect(panel.attributes).toEqual({role: 'img', 'aria-label': 'A comic critter'});
    expect(canvas.attributes).toEqual({});
    shell.dispose();
    expect(panel.attributes).toEqual({});
  });

  it('takes the name of the canvas back as the scene goes', () => {
    const {shell, canvas} = open({still: {hidden: false, alt: 'x'} as {hidden: boolean}});
    shell.shown();
    shell.dispose();
    expect(canvas.attributes).toEqual({});
  });

  it('copes with a scene without a still', () => {
    const {shell} = open({still: null});
    expect(() => {
      shell.shown();
      shell.dispose();
    }).not.toThrow();
  });

  it('follows the motion preference and hands every change on', () => {
    const {shell, env, onMotionChange} = open({motion: false});
    expect(shell.motion).toBe(false);
    env.change(true);
    expect(shell.motion).toBe(true);
    expect(onMotionChange).toHaveBeenCalledWith(true);
  });

  it('disposes in order: the listeners, the motion subscription, the display, then the canvas and the still', () => {
    const {shell, canvas, still, env} = open();
    const display = fakeDisplay();
    shell.adopt(asDisplay(display));
    shell.shown();
    const seen: string[] = [];
    display.dispose.mockImplementation(() => {
      seen.push(`display, listeners aborted: ${shell.signal.aborted}, motion off: ${env.off.mock.calls.length}`);
    });
    canvas.remove.mockImplementation(() => seen.push('canvas'));
    shell.dispose();
    expect(seen).toEqual(['display, listeners aborted: true, motion off: 1', 'canvas']);
    expect(still?.hidden).toBe(false);
    expect(shell.isDisposed).toBe(true);
  });

  it('disposes once', () => {
    const {shell, canvas} = open();
    const display = fakeDisplay();
    shell.adopt(asDisplay(display));
    shell.dispose();
    shell.dispose();
    expect(display.dispose).toHaveBeenCalledOnce();
    expect(canvas.remove).toHaveBeenCalledOnce();
  });

  it('removes the container rather than the canvas alone', () => {
    const container = fakeCanvas();
    const {shell, canvas} = open({container});
    shell.dispose();
    expect(container.remove).toHaveBeenCalledOnce();
    expect(canvas.remove).not.toHaveBeenCalled();
  });

  it('removes the canvas and shows the still even when the display throws as it goes', () => {
    const {shell, canvas, still} = open();
    const display = fakeDisplay();
    display.dispose.mockImplementation(() => {
      throw new Error('release failed');
    });
    shell.adopt(asDisplay(display));
    shell.shown();
    expect(() => shell.dispose()).toThrow('release failed');
    expect(canvas.remove).toHaveBeenCalledOnce();
    expect(still?.hidden).toBe(false);
  });

  it('fails the scene on a lost WebGL context', () => {
    const {shell, canvas, env} = open();
    shell.adopt(asDisplay(fakeDisplay()));
    canvas.fire('webglcontextlost');
    expect(env.env.fail).toHaveBeenCalledWith(new Error('aScene: the WebGL context was lost'));
  });

  it('fails the scene on a lost device, after the handler the renderer had', () => {
    const {shell, env} = open();
    const display = fakeDisplay();
    shell.adopt(asDisplay(display));
    const info = {api: 'WebGPU', message: 'gone'};
    display.renderer.onDeviceLost(info);
    expect(display.deviceLost).toHaveBeenCalledWith(info);
    expect(env.env.fail).toHaveBeenCalledWith(new Error('aScene: the WebGPU device was lost: gone'));
  });

  it('fails nothing for the context its own dispose loses', () => {
    const {shell, canvas, env} = open();
    const display = fakeDisplay();
    shell.adopt(asDisplay(display));
    shell.dispose();
    canvas.fire('webglcontextlost');
    display.renderer.onDeviceLost({api: 'WebGL', message: 'released'});
    expect(env.env.fail).not.toHaveBeenCalled();
  });

  it('takes a display without a renderer', () => {
    const {shell} = open();
    const display = {renderer: undefined, dispose: vi.fn()} as unknown as ShellDisplay;
    expect(shell.adopt(display)).toBe(display);
  });
});
