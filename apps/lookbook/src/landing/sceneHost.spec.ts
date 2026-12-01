import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {motionAllowed, type SceneEnv, type SceneModule, showStill, startScenes} from './sceneHost';

type FakeBox = ReturnType<typeof fakeBox>;
type ChangeListener = (event: {matches: boolean}) => void;

const fakeBox = () => {
  const canvas = {remove: vi.fn()};
  const img = {hidden: true};
  return {
    canvas,
    img,
    querySelectorAll: vi.fn((selector: string) => (selector === 'canvas' ? [canvas] : [])),
    querySelector: vi.fn((selector: string) => (selector === 'img' ? img : null)),
  };
};

/** Stubs `window`, `document` and `matchMedia`; `boxes` are the `[data-scene]` boxes that exist. */
const stubPage = (boxes: Record<string, FakeBox>, reduce = false) => {
  const changeListeners: ChangeListener[] = [];
  const mql = {
    matches: reduce,
    addEventListener: vi.fn((_type: string, cb: ChangeListener) => changeListeners.push(cb)),
    removeEventListener: vi.fn(),
  };
  const body = {};
  const doc = {
    readyState: 'complete',
    body,
    querySelector: (selector: string) => {
      const name = /^\[data-scene="(.+)"\]$/.exec(selector)?.[1];
      return (name && boxes[name]) || null;
    },
  };
  const win = {
    matchMedia: vi.fn(() => mql),
    addEventListener: vi.fn(),
    requestIdleCallback: undefined as undefined | ((cb: () => void) => unknown),
  };
  win.requestIdleCallback = (cb) => setTimeout(cb, 0);
  vi.stubGlobal('document', doc);
  vi.stubGlobal('window', win);
  return {
    body,
    doc,
    win,
    changeMotion: (matches: boolean) => {
      for (const cb of changeListeners) cb({matches});
    },
  };
};

const scene = (mount: SceneModule['mount']) => async (): Promise<SceneModule> => ({mount});
const noop = scene(async () => ({dispose() {}}));

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
});

describe('motionAllowed()', () => {
  it('allows motion unless the visitor asks for reduced motion', () => {
    expect(motionAllowed({matches: false})).toBe(true);
    expect(motionAllowed({matches: true})).toBe(false);
  });
});

describe('showStill()', () => {
  it('removes the canvas and shows the still again', () => {
    const box = fakeBox();
    showStill(box as unknown as HTMLElement);
    expect(box.canvas.remove).toHaveBeenCalledOnce();
    expect(box.img.hidden).toBe(false);
  });

  it('copes with a box without a still', () => {
    const box = {querySelectorAll: () => [], querySelector: () => null};
    expect(() => showStill(box as unknown as HTMLElement)).not.toThrow();
  });
});

describe('startScenes()', () => {
  it('loads nothing before the idle callback and mounts after it', async () => {
    const stack = fakeBox();
    stubPage({'layer-stack': stack});
    const mount = vi.fn(async () => ({dispose: vi.fn()}));
    const load = vi.fn(scene(mount));
    startScenes({'layer-stack': load});
    expect(load).not.toHaveBeenCalled();
    await vi.runAllTimersAsync();
    expect(load).toHaveBeenCalledOnce();
    expect(mount).toHaveBeenCalledWith(stack, expect.objectContaining({motion: true}));
  });

  it('waits for the load event while the page is still loading', async () => {
    const {doc, win} = stubPage({'layer-stack': fakeBox()});
    doc.readyState = 'loading';
    const load = vi.fn(noop);
    startScenes({'layer-stack': load});
    await vi.runAllTimersAsync();
    expect(load).not.toHaveBeenCalled();
    const [type, fire] = win.addEventListener.mock.calls[0] as unknown as [string, () => void];
    expect(type).toBe('load');
    fire();
    await vi.runAllTimersAsync();
    expect(load).toHaveBeenCalledOnce();
  });

  it('falls back to a 200 ms timeout without requestIdleCallback', async () => {
    const {win} = stubPage({'layer-stack': fakeBox()});
    win.requestIdleCallback = undefined;
    const load = vi.fn(noop);
    startScenes({'layer-stack': load});
    await vi.advanceTimersByTimeAsync(199);
    expect(load).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(load).toHaveBeenCalledOnce();
  });

  it('mounts only the scenes whose box exists, and leaves a box without loader alone', async () => {
    const comic = fakeBox();
    stubPage({'layer-stack': fakeBox(), comic});
    const loadStack = vi.fn(noop);
    const loadScroller = vi.fn(noop);
    startScenes({'layer-stack': loadStack, scroller: loadScroller});
    await vi.runAllTimersAsync();
    expect(loadStack).toHaveBeenCalledOnce();
    expect(loadScroller).not.toHaveBeenCalled();
    expect(comic.canvas.remove).not.toHaveBeenCalled();
    expect(comic.img.hidden).toBe(true);
  });

  it('mounts the horde on document.body', async () => {
    const {body} = stubPage({});
    const mount = vi.fn(async () => ({dispose() {}}));
    startScenes({horde: scene(mount)});
    await vi.runAllTimersAsync();
    expect(mount).toHaveBeenCalledWith(body, expect.anything());
  });

  it('shows the still of a scene whose import rejects, and the others still mount', async () => {
    const stack = fakeBox();
    const scroller = fakeBox();
    stubPage({'layer-stack': stack, scroller});
    const mount = vi.fn(async () => ({dispose() {}}));
    startScenes({
      'layer-stack': async () => {
        throw new Error('chunk 404');
      },
      scroller: scene(mount),
    });
    await vi.runAllTimersAsync();
    expect(stack.canvas.remove).toHaveBeenCalledOnce();
    expect(stack.img.hidden).toBe(false);
    expect(mount).toHaveBeenCalledOnce();
    expect(scroller.canvas.remove).not.toHaveBeenCalled();
  });

  it('shows the still of a scene whose mount rejects', async () => {
    const stack = fakeBox();
    stubPage({'layer-stack': stack});
    startScenes({
      'layer-stack': scene(async () => {
        throw new Error('no WebGL');
      }),
    });
    await vi.runAllTimersAsync();
    expect(stack.canvas.remove).toHaveBeenCalledOnce();
    expect(stack.img.hidden).toBe(false);
  });

  it('disposes the scene and shows the still when fail() comes after the mount, once', async () => {
    const stack = fakeBox();
    stubPage({'layer-stack': stack});
    const dispose = vi.fn();
    let env: SceneEnv | undefined;
    startScenes({
      'layer-stack': scene(async (_box, e) => {
        env = e;
        return {dispose};
      }),
    });
    await vi.runAllTimersAsync();
    env?.fail(new Error('webglcontextlost'));
    env?.fail(new Error('again'));
    expect(dispose).toHaveBeenCalledOnce();
    expect(stack.canvas.remove).toHaveBeenCalledOnce();
    expect(stack.img.hidden).toBe(false);
  });

  it('disposes a scene that fails while its mount still runs as soon as it is built', async () => {
    const stack = fakeBox();
    stubPage({'layer-stack': stack});
    const dispose = vi.fn();
    startScenes({
      'layer-stack': scene(async (_box, env) => {
        env.fail(new Error('device lost'));
        // the scene goes on building after the failure: it hides the still and adds its canvas
        stack.img.hidden = true;
        stack.canvas.remove.mockClear();
        return {dispose};
      }),
    });
    await vi.runAllTimersAsync();
    expect(dispose).toHaveBeenCalledOnce();
    expect(stack.img.hidden).toBe(false);
    expect(stack.canvas.remove).toHaveBeenCalledOnce();
  });

  it('lets a failed horde simply go, without a still', async () => {
    const stack = fakeBox();
    stubPage({'layer-stack': stack});
    const dispose = vi.fn();
    let env: SceneEnv | undefined;
    startScenes({
      horde: scene(async (_box, e) => {
        env = e;
        return {dispose};
      }),
    });
    await vi.runAllTimersAsync();
    env?.fail(new Error('lost'));
    expect(dispose).toHaveBeenCalledOnce();
    expect(stack.canvas.remove).not.toHaveBeenCalled();
  });

  it('hands motion changes to the listeners, and an unsubscribe stops them', async () => {
    const page = stubPage({'layer-stack': fakeBox()}, true);
    let env: SceneEnv | undefined;
    startScenes({
      'layer-stack': scene(async (_box, e) => {
        env = e;
        return {dispose() {}};
      }),
    });
    await vi.runAllTimersAsync();
    expect(env?.motion).toBe(false);
    const seen: boolean[] = [];
    const off = env?.onMotionChange((motion) => seen.push(motion));
    page.changeMotion(false);
    expect(seen).toEqual([true]);
    off?.();
    page.changeMotion(true);
    expect(seen).toEqual([true]);
  });
});
