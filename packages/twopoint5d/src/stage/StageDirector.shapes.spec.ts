import {RenderPipeline, type RenderTarget} from 'three/webgpu';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {createRendererMock, type FakeStage, fakeStage} from '../testing/stageFixtures.js';
import {RootRenderPipeline} from './RootRenderPipeline.js';
import {StageDirector} from './StageDirector.js';
import {StageMask} from './StageMask.js';
import {crossfade, matte, type StageTransitionEffect, type StageTransitionInput} from './transitionEffects.js';

/** A crossfade of its own, whose `build()` and `dispose()` are mocks. */
function spiedEffect(name: string) {
  const base = crossfade();
  return {
    name,
    build: vi.fn((input: StageTransitionInput) => base.build(input)),
    dispose: vi.fn(),
  } satisfies StageTransitionEffect;
}

type SpiedEffect = ReturnType<typeof spiedEffect>;

/** The node the first `build()` of `effect` answered. */
const nodeOf = (effect: SpiedEffect) => effect.build.mock.results[0]!.value;

describe('StageDirector shapes', () => {
  let renderer: ReturnType<typeof createRendererMock>;
  let director: StageDirector;
  let a: FakeStage;
  let b: FakeStage;
  let c: FakeStage;

  const frame = (deltaTime = 0.25) => director.updateFrame(0, deltaTime, 0);
  const draw = () => director.renderTo(renderer as any);

  /** The stage the stack holds, and the one the next replace() brings. */
  let current: FakeStage;
  let other: FakeStage;

  /** One transition through `effect` in the only slot, drawn once while it runs and once after its end. */
  const drawThrough = (effect: StageTransitionEffect) => {
    const t = director.replace(current, other, {effect, manual: true});
    draw();
    t.complete();
    draw();
    [current, other] = [other, current];
  };

  beforeEach(() => {
    renderer = createRendererMock();
    director = new StageDirector();
    director.resize(64, 64);
    a = fakeStage('a');
    b = fakeStage('b');
    c = fakeStage('c');
    current = a;
    other = b;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    if (!director.isDisposed) director.dispose();
  });

  it('a transition without an effect takes one shared crossfade, so that its shapes are the same', () => {
    director.setStack([a]);
    draw();
    const effects = new Set<StageTransitionEffect>();
    const pipelines = new Set([director.pipeline]);
    for (let i = 0; i < 5; i++) {
      const pushed = director.push(c, {duration: 0.2});
      effects.add(pushed.effect);
      draw();
      pipelines.add(director.pipeline);
      frame();
      frame();
      expect(pushed.state).toBe('finished');
      draw();
      pipelines.add(director.pipeline);

      const popped = director.pop({duration: 0.2});
      effects.add(popped.effect);
      draw();
      pipelines.add(director.pipeline);
      frame();
      frame();
      draw();
      pipelines.add(director.pipeline);
    }
    expect(effects.size).toBe(1);
    expect(Object.isFrozen([...effects][0])).toBe(true);
    // [layer], [layer, transition] and [layer, layer]
    expect(pipelines.size).toBe(3);
  });

  it('lets go of the shape it drew longest ago once it holds more than 16 it drew itself', () => {
    const effects = Array.from({length: 17}, (_, i) => spiedEffect(`effect ${i}`));
    director.setStack([a]);
    for (const effect of effects) drawThrough(effect);

    // 17 shapes of a transition and the one of the layer: the two drawn longest ago are gone
    expect(effects[0]!.dispose).toHaveBeenCalledTimes(1);
    expect(effects[0]!.dispose).toHaveBeenCalledWith(nodeOf(effects[0]!));
    expect(effects[1]!.dispose).toHaveBeenCalledTimes(1);
    expect(effects[1]!.dispose).toHaveBeenCalledWith(nodeOf(effects[1]!));
    expect(effects[2]!.dispose).not.toHaveBeenCalled();

    // a shape it let go of builds again
    director.replace(current, other, {effect: effects[0]!, manual: true});
    draw();
    expect(effects[0]!.build).toHaveBeenCalledTimes(2);
  });

  it('keeps a shape precompile() compiled, however many it draws after it', async () => {
    const pinned = spiedEffect('pinned');
    await director.precompile(renderer as any, [[pinned]]);
    director.setStack([a]);
    for (let i = 0; i < 20; i++) drawThrough(spiedEffect(`effect ${i}`));

    expect(pinned.dispose).not.toHaveBeenCalled();
    director.replace(current, other, {effect: pinned, manual: true});
    draw();
    expect(pinned.build).toHaveBeenCalledTimes(1);
  });

  it('precompile() pins every shape it holds within the call, so that draws right after it let go of none of them', async () => {
    // 15 shapes of a transition and the one of the layer: 16 the director drew itself, none let go of yet
    const effects = Array.from({length: 15}, (_, i) => spiedEffect(`effect ${i}`));
    director.setStack([a]);
    for (const effect of effects) drawThrough(effect);
    renderer.compileAsync.mockClear();

    // not awaited: the two draws below run before any microtask of the call
    const done = director.precompile(renderer as any, [[effects[1]!], [effects[0]!]]);
    drawThrough(spiedEffect('x'));
    drawThrough(spiedEffect('y'));
    await done;

    expect(effects[0]!.dispose).not.toHaveBeenCalled();
    expect(effects[0]!.build).toHaveBeenCalledTimes(1);
    expect(renderer.compileAsync).not.toHaveBeenCalled();
  });

  it('builds its shapes again for another renderer and lets go of those of the first', () => {
    const second = createRendererMock();
    const cleared: unknown[] = [];
    second.clear.mockImplementation(() => {
      cleared.push(second.__renderTarget);
    });
    const pipelineDispose = vi.spyOn(RootRenderPipeline.prototype, 'dispose');
    const effect = spiedEffect('fadeIn');
    director.setStack([a]);
    director.replace(a, b, {effect, manual: true});
    draw();
    const first = director.pipeline;

    director.renderTo(second as any);
    expect(director.pipeline).toBeDefined();
    expect(director.pipeline).not.toBe(first);
    expect(pipelineDispose.mock.contexts).toContain(first);
    expect(effect.dispose).toHaveBeenCalledWith(nodeOf(effect));
    expect(effect.build).toHaveBeenCalledTimes(2);
    // the placeholders are made again, through the second renderer
    expect(second.getOutputBufferType).toHaveBeenCalled();
    expect(cleared.some((target) => (target as RenderTarget | null)?.width === 1)).toBe(true);
  });

  it('draws a frozen layer once for another renderer, which has no picture of it yet', () => {
    const second = createRendererMock();
    director.setStack([a]);
    director.freeze(a);
    draw();
    draw();
    expect(a.renderTo).toHaveBeenCalledTimes(1);
    director.renderTo(second as any);
    expect(a.renderTo).toHaveBeenCalledTimes(2);
    director.renderTo(second as any);
    expect(a.renderTo).toHaveBeenCalledTimes(2);
  });

  it('precompile() rejects with the error of a failed compile and those of the shapes it let go of', async () => {
    const disposeError = new Error('dispose failed');
    const compileError = new Error('compile failed');
    const first = spiedEffect('first');
    first.dispose.mockImplementation(() => {
      throw disposeError;
    });
    director.setStack([a]);
    director.replace(a, b, {effect: first, manual: true});
    draw();

    const second = createRendererMock();
    second.compileAsync.mockRejectedValueOnce(compileError);
    let thrown: unknown;
    try {
      await director.precompile(second as any, [[spiedEffect('other')]]);
    } catch (caught) {
      thrown = caught;
    }
    expect(thrown).toBeInstanceOf(AggregateError);
    expect((thrown as AggregateError).errors).toEqual([compileError, disposeError]);
    expect((thrown as AggregateError).message).toBe(
      'StageDirector#precompile(): more than one error on the way back from a build that failed',
    );
  });

  it('precompile() rejects when the render pipeline draws without renderer.render(), and builds that shape again next time', async () => {
    const effect = spiedEffect('fadeIn');
    const pipelineRender = vi.spyOn(RenderPipeline.prototype, 'render').mockImplementation(() => {});
    await expect(director.precompile(renderer as any, [[effect]])).rejects.toThrow(
      new Error(
        'StageDirector#precompile(): the render pipeline drew without calling renderer.render(), and nothing was compiled',
      ),
    );
    expect(renderer.compileAsync).not.toHaveBeenCalled();

    pipelineRender.mockRestore();
    await expect(director.precompile(renderer as any, [[effect]])).resolves.toBeUndefined();
    expect(renderer.compileAsync).toHaveBeenCalledTimes(1);
    expect(effect.build).toHaveBeenCalledTimes(2);
  });

  it('precompile() waits for every compileAsync() of a render pipeline that draws more than once, and rejects with the error of any of them', async () => {
    // a pipeline of two passes, each drawn through renderer.render()
    vi.spyOn(RenderPipeline.prototype, 'render').mockImplementation(function (this: RenderPipeline) {
      this.renderer.render(undefined as never, undefined as never);
      this.renderer.render(undefined as never, undefined as never);
    });

    let openFirst = () => {};
    renderer.compileAsync.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          openFirst = resolve;
        }),
    );
    let done = false;
    const precompiled = director.precompile(renderer as any, [[spiedEffect('fadeIn')]]).then(() => {
      done = true;
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(done, 'while the first compile is open').toBe(false);
    openFirst();
    await precompiled;
    expect(renderer.compileAsync).toHaveBeenCalledTimes(2);

    const compileError = new Error('compile failed');
    renderer.compileAsync.mockRejectedValueOnce(compileError);
    await expect(director.precompile(renderer as any, [[spiedEffect('fadeOut')]])).rejects.toBe(compileError);
    expect(renderer.compileAsync).toHaveBeenCalledTimes(4);
  });

  it('dispose() goes on past an effect whose dispose() throws, and throws its error afterwards', () => {
    const error = new Error('dispose failed');
    const first = spiedEffect('first');
    first.dispose.mockImplementation(() => {
      throw error;
    });
    const second = spiedEffect('second');
    director.setStack([a]);
    director.replace(a, b, {effect: first, manual: true});
    draw();
    // ends the first transition and starts the second: two shapes, one of each effect
    director.replace(b, c, {effect: second, manual: true});
    draw();

    const pipelineDispose = vi.spyOn(RootRenderPipeline.prototype, 'dispose');
    let thrown: unknown;
    try {
      director.dispose();
    } catch (caught) {
      thrown = caught;
    }
    expect(thrown).toBe(error);
    expect(second.dispose).toHaveBeenCalledTimes(1);
    expect(pipelineDispose).toHaveBeenCalledTimes(2);
    expect(director.isDisposed).toBe(true);
  });

  describe('the shape of an effect whose mask is disposed', () => {
    /** A spied effect that names `mask`. */
    const maskedEffect = (name: string, mask: StageMask) => ({...spiedEffect(name), masks: [mask]});

    const pipelineDisposals = () => vi.spyOn(RootRenderPipeline.prototype, 'dispose');

    it('leaves with the mask, however many precompile() compiled', async () => {
      const disposals = pipelineDisposals();
      for (let i = 0; i < 40; i++) {
        const mask = new StageMask(fakeStage(`mask ${i}`));
        await director.precompile(renderer as any, [[matte({mask})]]);
        mask.dispose();
      }
      expect(disposals).toHaveBeenCalledTimes(40);
    });

    it('takes no other shape along: neither one of another mask nor one with the mask on a slot', async () => {
      const mask = new StageMask(fakeStage('mask'));
      const kept = maskedEffect('kept', new StageMask(fakeStage('other')));
      const gone = maskedEffect('gone', mask);
      await director.precompile(renderer as any, [[kept], [gone], [{mask}]]);
      const disposals = pipelineDisposals();
      renderer.compileAsync.mockClear();
      mask.dispose();
      expect(disposals).toHaveBeenCalledTimes(1);
      expect(gone.dispose).toHaveBeenCalledTimes(1);
      expect(kept.dispose).not.toHaveBeenCalled();

      // a masked slot counts by the options of its mask: another mask with the same finds the shape
      await director.precompile(renderer as any, [[kept], [{mask: new StageMask(fakeStage('next'))}]]);
      expect(renderer.compileAsync).not.toHaveBeenCalled();
    });

    it('stays while it is the shape drawn last, and leaves with the next draw', () => {
      const mask = new StageMask(fakeStage('mask'));
      const effect = maskedEffect('running', mask);
      director.setStack([a]);
      const t = director.replace(a, b, {effect, manual: true});
      draw();
      const pipeline = director.pipeline;
      const disposals = pipelineDisposals();
      mask.dispose();
      expect(t.state).toBe('cancelled');
      expect(disposals).not.toHaveBeenCalled();
      expect(director.pipeline).toBe(pipeline);
      draw();
      expect(disposals.mock.contexts).toEqual([pipeline]);
      expect(director.pipeline).not.toBe(pipeline);
      expect(effect.dispose).toHaveBeenCalledTimes(1);
    });

    it('stays while it compiles, and leaves once the compile is through', async () => {
      const mask = new StageMask(fakeStage('mask'));
      let open = () => {};
      renderer.compileAsync.mockImplementationOnce(
        () =>
          new Promise<void>((resolve) => {
            open = resolve;
          }),
      );
      const disposals = pipelineDisposals();
      const precompiled = director.precompile(renderer as any, [[matte({mask})]]);
      await Promise.resolve();
      expect(renderer.compileAsync).toHaveBeenCalledTimes(1);
      mask.dispose();
      expect(disposals).not.toHaveBeenCalled();
      open();
      await expect(precompiled).resolves.toBeUndefined();
      expect(disposals).toHaveBeenCalledTimes(1);
    });

    it('compiles for a mask disposed before the call, and does not stay', async () => {
      const mask = new StageMask(fakeStage('mask'));
      const effect = matte({mask});
      mask.dispose();
      const disposals = pipelineDisposals();
      await expect(director.precompile(renderer as any, [[effect]])).resolves.toBeUndefined();
      expect(renderer.compileAsync).toHaveBeenCalledTimes(1);
      expect(disposals).toHaveBeenCalledTimes(1);
    });

    it('hands the error of an effect whose dispose() throws to the caller of dispose() of the mask', async () => {
      const mask = new StageMask(fakeStage('mask'));
      const effect = maskedEffect('fails', mask);
      const error = new Error('dispose failed');
      effect.dispose.mockImplementation(() => {
        throw error;
      });
      await director.precompile(renderer as any, [[effect]]);
      expect(() => mask.dispose()).toThrow(error);
      expect(mask.isDisposed).toBe(true);
    });

    it('is gone with the director: the mask disposes nothing after it', async () => {
      const mask = new StageMask(fakeStage('mask'));
      const effect = maskedEffect('gone', mask);
      await director.precompile(renderer as any, [[effect]]);
      director.dispose();
      expect(effect.dispose).toHaveBeenCalledTimes(1);
      const disposals = pipelineDisposals();
      mask.dispose();
      expect(effect.dispose).toHaveBeenCalledTimes(1);
      expect(disposals).not.toHaveBeenCalled();
    });
  });
});
