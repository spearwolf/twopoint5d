import type {RenderTarget} from 'three/webgpu';
import {afterEach, beforeEach, describe, expect, it, type MockInstance, vi} from 'vitest';
import {createRendererMock, type FakeStage, fakeHost, fakeStage} from '../testing/stageFixtures.js';
import {StageDirector} from './StageDirector.js';
import {StageMask} from './StageMask.js';

const warning = (name: string) =>
  `StageDirector: on-demand drawing skipped a frame although layer "${name}" changed; report it from a frame step or call invalidate()`;

/**
 * A renderer whose read-back answers, for the target a layer drew into last, bytes of the value the
 * test sets for that layer; each read-back stays pending until `settle()`.
 */
function verifyRenderer() {
  const renderer = createRendererMock();
  const value = new Map<string, number>();
  const drawnInto = new Map<unknown, string>();
  const pending: {resolve(): void; reject(error: unknown): void}[] = [];
  const readNames: string[] = [];
  const readRenderTargetPixelsAsync = vi.fn(
    (target: RenderTarget, _x: number, _y: number, width: number, height: number) =>
      new Promise<Uint8Array>((resolve, reject) => {
        const name = drawnInto.get(target) ?? '';
        readNames.push(name);
        // the copy is taken when the read-back is asked for, as the GPU takes it
        const bytes = new Uint8Array(width * height * 4).fill(value.get(name) ?? 0);
        pending.push({resolve: () => resolve(bytes), reject});
      }),
  );
  return {
    renderer: Object.assign(renderer, {readRenderTargetPixelsAsync}),
    readRenderTargetPixelsAsync,
    value,
    readNames,
    /** A layer that notes the target it draws into. */
    layer(name: string): FakeStage {
      const stage = fakeStage(name);
      stage.renderTo.mockImplementation(() => drawnInto.set(renderer.getRenderTarget(), name));
      return stage;
    },
    /** Resolves every pending read-back and lets their answers arrive. */
    async settle() {
      for (const read of pending.splice(0)) read.resolve();
      await new Promise((resolve) => setTimeout(resolve, 0));
    },
    async fail(error: unknown) {
      for (const read of pending.splice(0)) read.reject(error);
      await new Promise((resolve) => setTimeout(resolve, 0));
    },
  };
}

describe('StageDirector verify mode', () => {
  let gpu: ReturnType<typeof verifyRenderer>;
  let host: ReturnType<typeof fakeHost>;
  let director: StageDirector;
  let renderTo: MockInstance<StageDirector['renderTo']>;
  let warn: MockInstance<typeof console.warn>;
  let level: FakeStage;
  let hud: FakeStage;

  const verifying = (stages: FakeStage[] = [level]) => {
    director = new StageDirector(host, {drawing: 'on-demand', verify: true});
    renderTo = vi.spyOn(director, 'renderTo').mockImplementation(() => {});
    director.setStack(stages);
    return director;
  };

  /** One frame of the host; answers whether it drew. */
  const frame = (): boolean => {
    const before = renderTo.mock.calls.length;
    host.frame();
    return renderTo.mock.calls.length > before;
  };

  beforeEach(() => {
    gpu = verifyRenderer();
    host = fakeHost(gpu.renderer);
    level = gpu.layer('level');
    hud = gpu.layer('hud');
    warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    director?.dispose();
    warn.mockRestore();
  });

  it('a skipped frame whose layers are unchanged warns nothing', async () => {
    verifying([level, hud]);
    expect(frame()).toBe(true);
    await gpu.settle();
    expect(frame()).toBe(false);
    await gpu.settle();
    // a reference and a verification per layer
    expect(gpu.readNames).toEqual(['level', 'hud', 'level', 'hud']);
    expect(warn).not.toHaveBeenCalled();
  });

  it('a changed layer warns once, naming it', async () => {
    verifying([level, hud]);
    frame();
    await gpu.settle();
    gpu.value.set('level', 50);
    expect(frame()).toBe(false);
    await gpu.settle();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(warning('level'));

    gpu.value.set('level', 90);
    frame();
    await gpu.settle();
    expect(warn).toHaveBeenCalledTimes(1);

    gpu.value.set('hud', 9);
    frame();
    await gpu.settle();
    expect(warn).toHaveBeenCalledTimes(2);
    expect(warn).toHaveBeenLastCalledWith(warning('hud'));
  });

  it('a layer that left the stack and comes back is checked again, and warns again', async () => {
    verifying([level, hud]);
    frame();
    await gpu.settle();
    gpu.value.set('level', 50);
    expect(frame()).toBe(false);
    await gpu.settle();
    expect(warn).toHaveBeenCalledTimes(1);

    director.setStack([hud]);
    expect(frame(), 'the change of the stack draws').toBe(true);
    await gpu.settle();
    director.setStack([level, hud]);
    expect(frame(), 'the change of the stack draws').toBe(true);
    await gpu.settle();

    gpu.value.set('level', 90);
    expect(frame()).toBe(false);
    await gpu.settle();
    expect(warn).toHaveBeenCalledTimes(2);
    expect(warn).toHaveBeenLastCalledWith(warning('level'));
  });

  it("a layer that moves under a 'steady' step warns nothing", async () => {
    // a screen at 120 Hz: 'steady' at 30 fps draws every 4th frame
    const onRenderFrame = host.onRenderFrame;
    host.onRenderFrame = (listener) => onRenderFrame((props) => listener({...props, rawDeltaTime: 1 / 120}));
    verifying();
    let value = 0;
    director.frames.onFrame(() => {
      gpu.value.set('level', (value += 10) % 250);
      return 'steady';
    }, level);
    let draws = 0;
    for (let i = 0; i < 16; i++) {
      if (frame()) draws += 1;
      await gpu.settle();
    }
    expect(draws, 'the steady stride skips frames').toBeLessThanOrEqual(5);
    expect(warn).not.toHaveBeenCalled();
  });

  it('a difference of 2 per channel is no change; 3 is', async () => {
    gpu.value.set('level', 10);
    verifying();
    frame();
    await gpu.settle();
    gpu.value.set('level', 12);
    frame();
    await gpu.settle();
    expect(warn).not.toHaveBeenCalled();
    gpu.value.set('level', 13);
    frame();
    await gpu.settle();
    expect(warn).toHaveBeenCalledWith(warning('level'));
  });

  it('one verification at a time', async () => {
    verifying();
    frame();
    // the capture of the reference is pending: a skip starts no verification
    expect(frame()).toBe(false);
    expect(gpu.readRenderTargetPixelsAsync).toHaveBeenCalledTimes(1);
    await gpu.settle();
    frame();
    expect(gpu.readRenderTargetPixelsAsync).toHaveBeenCalledTimes(2);
    // the verification is pending: the next skip starts none
    frame();
    frame();
    expect(gpu.readRenderTargetPixelsAsync).toHaveBeenCalledTimes(2);
    await gpu.settle();
    frame();
    expect(gpu.readRenderTargetPixelsAsync).toHaveBeenCalledTimes(3);
  });

  it('a draw while a verification is pending discards its result', async () => {
    verifying();
    frame();
    await gpu.settle();
    gpu.value.set('level', 99);
    expect(frame()).toBe(false);
    // reported: the frame draws, and the reference the pending verification compares with is stale
    director.frames.invalidate();
    expect(frame()).toBe(true);
    await gpu.settle();
    expect(warn).not.toHaveBeenCalled();
    // the new reference holds the new picture
    expect(frame()).toBe(false);
    await gpu.settle();
    expect(warn).not.toHaveBeenCalled();
  });

  it('frozen layers and mask stages are not checked', async () => {
    const shape = gpu.layer('shape');
    verifying([level, hud]);
    director.freeze(hud);
    director.setMask(level, new StageMask(shape as never));
    frame();
    await gpu.settle();
    gpu.value.set('hud', 40);
    gpu.value.set('shape', 40);
    frame();
    await gpu.settle();
    expect(gpu.readNames).toEqual(['level', 'level']);
    expect(hud.renderTo).not.toHaveBeenCalled();
    expect(shape.renderTo).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
  });

  it('the target is 128 px on the long side', async () => {
    host.resize(1280, 720);
    verifying();
    frame();
    const [target, x, y, width, height] = gpu.readRenderTargetPixelsAsync.mock.calls[0]!;
    expect([x, y, width, height]).toEqual([0, 0, 128, 72]);
    expect([target.width, target.height]).toEqual([128, 72]);

    host.resize(360, 640);
    frame();
    const [portrait] = gpu.readRenderTargetPixelsAsync.mock.calls.at(-1)!;
    expect([portrait.width, portrait.height]).toEqual([72, 128]);
  });

  it('dispose() releases the targets and drops pending results', async () => {
    verifying([level, hud]);
    frame();
    await gpu.settle();
    gpu.value.set('level', 70);
    frame();
    const targets = new Set(gpu.readRenderTargetPixelsAsync.mock.calls.map(([target]) => target));
    expect(targets.size).toBe(2);
    const disposes = [...targets].map((target) => vi.spyOn(target, 'dispose'));
    director.dispose();
    await gpu.settle();
    expect(warn).not.toHaveBeenCalled();
    for (const dispose of disposes) expect(dispose).toHaveBeenCalledTimes(1);
  });

  it('continuous mode builds no verify', async () => {
    director = new StageDirector(host);
    renderTo = vi.spyOn(director, 'renderTo').mockImplementation(() => {});
    director.show(level);
    for (let i = 0; i < 3; i++) frame();
    await gpu.settle();
    expect(gpu.readRenderTargetPixelsAsync).not.toHaveBeenCalled();
    expect(level.renderTo).not.toHaveBeenCalled();
    director.dispose();

    // nor does a director that draws on demand without verify
    director = new StageDirector(host, {drawing: 'on-demand'});
    renderTo = vi.spyOn(director, 'renderTo').mockImplementation(() => {});
    director.show(level);
    for (let i = 0; i < 3; i++) frame();
    expect(gpu.readRenderTargetPixelsAsync).not.toHaveBeenCalled();
    expect(level.renderTo).not.toHaveBeenCalled();
  });

  it('a clear of the verify mode that throws gives the renderer its clear color and alpha back', () => {
    gpu.renderer.__clearColor.set(0x445566);
    gpu.renderer.__clearAlpha = 0.42;
    gpu.renderer.clear.mockImplementation(() => {
      throw new Error('a clear that throws');
    });
    verifying();
    expect(frame()).toBe(true);
    expect(gpu.renderer.__clearColor.getHex(), 'clear color restored').toBe(0x445566);
    expect(gpu.renderer.__clearAlpha, 'clear alpha restored').toBe(0.42);
    // the error goes to the one warning of the verify mode, and the frame stands
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]![0])).toMatch(/^StageDirector: /);
  });

  it('a read-back that fails breaks no frame and warns once', async () => {
    verifying();
    frame();
    await gpu.fail(new Error('lost'));
    frame();
    frame();
    await gpu.fail(new Error('lost again'));
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]![0])).toMatch(/^StageDirector: /);
    // the next draw captures again
    director.frames.invalidate();
    expect(frame()).toBe(true);
    expect(gpu.readRenderTargetPixelsAsync).toHaveBeenCalledTimes(2);
  });
});
