import {ACESFilmicToneMapping, Color, FloatType, SRGBColorSpace, type TextureDataType, type ToneMapping} from 'three/webgpu';
import {type Mock, vi} from 'vitest';
import type {DisplayEventProps} from '../display/types.js';
import type {IRenderable} from '../stage/IRenderable.js';
import type {IStage} from '../stage/IStage.js';

/**
 * The members of a `WebGPURenderer` a `StageDirector` and its pipelines touch. Both factories below
 * satisfy it, so a member added to one and not to the other fails the type check.
 */
export interface RendererSurface {
  autoClear: boolean;
  autoClearColor: boolean;
  autoClearDepth: boolean;
  autoClearStencil: boolean;
  samples: number;
  toneMapping: ToneMapping;
  outputColorSpace: string;
  xr: {enabled: boolean};
  initialized: boolean;
  setClearColor(color: Color, alpha?: number): void;
  getClearColor(out: Color): Color;
  setClearAlpha(alpha: number): void;
  getClearAlpha(): number;
  clear(color?: boolean, depth?: boolean, stencil?: boolean): unknown;
  render(scene: unknown, camera: unknown): unknown;
  setRenderTarget(target: unknown): void;
  getRenderTarget(): unknown;
  getOutputRenderTarget(): unknown;
  getPixelRatio(): number;
  getOutputBufferType(): TextureDataType;
  init(): Promise<unknown>;
  compileAsync(scene: unknown, camera: unknown): Promise<unknown>;
}

/** A renderer whose members are mocks; the clear color, the clear alpha and the target are kept in `__` fields. */
export function createRendererMock() {
  const m = {
    autoClear: true,
    autoClearColor: true,
    autoClearDepth: true,
    autoClearStencil: true,
    __clearColor: new Color(0x111111),
    __clearAlpha: 1,
    __renderTarget: null as unknown,
    setClearColor: vi.fn<RendererSurface['setClearColor']>(),
    getClearColor: vi.fn<RendererSurface['getClearColor']>(),
    setClearAlpha: vi.fn<RendererSurface['setClearAlpha']>(),
    getClearAlpha: vi.fn<RendererSurface['getClearAlpha']>(),
    clear: vi.fn<RendererSurface['clear']>(),
    render: vi.fn<RendererSurface['render']>(),
    setRenderTarget: vi.fn<RendererSurface['setRenderTarget']>(),
    getRenderTarget: vi.fn<RendererSurface['getRenderTarget']>(),
    getOutputRenderTarget: vi.fn<RendererSurface['getOutputRenderTarget']>(() => null),
    getPixelRatio: vi.fn<RendererSurface['getPixelRatio']>(() => 1),
    samples: 0,
    getOutputBufferType: vi.fn<RendererSurface['getOutputBufferType']>(() => FloatType),
    toneMapping: ACESFilmicToneMapping,
    outputColorSpace: SRGBColorSpace,
    xr: {enabled: false},
    initialized: true,
    init: vi.fn<RendererSurface['init']>(async () => {}),
    compileAsync: vi.fn<RendererSurface['compileAsync']>(async () => {}),
  } satisfies RendererSurface & {__clearColor: Color; __clearAlpha: number; __renderTarget: unknown};
  m.setRenderTarget.mockImplementation((rt) => {
    m.__renderTarget = rt;
  });
  m.getRenderTarget.mockImplementation(() => m.__renderTarget);
  m.setClearColor.mockImplementation((c, a) => {
    m.__clearColor.copy(c);
    if (typeof a === 'number') m.__clearAlpha = a;
  });
  m.getClearColor.mockImplementation((out) => out.copy(m.__clearColor));
  m.setClearAlpha.mockImplementation((a) => {
    m.__clearAlpha = a;
  });
  m.getClearAlpha.mockImplementation(() => m.__clearAlpha);
  return m;
}

/** The members of a renderer as plain functions: a mock records its calls, and the record allocates. */
export function createPlainRenderer() {
  let target: unknown = null;
  const clearColor = new Color(0x111111);
  return {
    autoClear: true,
    autoClearColor: true,
    autoClearDepth: true,
    autoClearStencil: true,
    samples: 0,
    toneMapping: ACESFilmicToneMapping,
    outputColorSpace: SRGBColorSpace,
    xr: {enabled: false},
    initialized: true,
    setClearColor() {},
    getClearColor: (out: Color) => out.copy(clearColor),
    setClearAlpha() {},
    getClearAlpha: () => 1,
    clear() {},
    render() {},
    setRenderTarget(rt: unknown) {
      target = rt;
    },
    getRenderTarget: () => target,
    getOutputRenderTarget: () => null,
    getPixelRatio: () => 1,
    getOutputBufferType: () => FloatType,
    init: async () => {},
    compileAsync: async () => {},
  } satisfies RendererSurface;
}

export type FakeStage = IStage & IRenderable & {renderTo: Mock; resize: Mock; updateFrame: Mock};

/** A layer whose methods are mocks. */
export function fakeStage(name: string): FakeStage {
  return {name, resize: vi.fn(), updateFrame: vi.fn(), renderTo: vi.fn()};
}

/** A layer whose methods are plain functions that do nothing. */
export const plainStage = (name: string): IStage & IRenderable => ({name, resize() {}, updateFrame() {}, renderTo() {}});

export const names = (stages: ReadonlyArray<IStage>) => stages.map((s) => s.name);

type Listener = (props: DisplayEventProps) => unknown;

/**
 * A host as a `Display` is one: fresh props per frame, a `display` whose `frameNo` counts every
 * frame and whose `frameLoop.frameNo` counts only the frames the loop emits; it hands its size to a
 * new resize listener at once.
 */
export function fakeHost(renderer: unknown = createRendererMock()) {
  const frameLoop = {frameNo: 0};
  const display = {frameLoop, frameNo: 0};
  const resizes = new Set<Listener>();
  const frames = new Set<Listener>();
  const restarts = new Set<Listener>();
  let width = 64;
  let height = 64;
  let pixelRatio = 1;
  const props = (r: unknown = renderer): DisplayEventProps =>
    ({
      display,
      renderer: r,
      width,
      height,
      pixelRatio,
      now: display.frameNo * 16,
      deltaTime: 0.016,
      rawDeltaTime: 0.016,
      frameNo: display.frameNo,
    }) as unknown as DisplayEventProps;
  return {
    renderer,
    display,
    onResize(listener: Listener) {
      resizes.add(listener);
      listener(props());
      return () => resizes.delete(listener);
    },
    onRenderFrame(listener: Listener) {
      frames.add(listener);
      return () => frames.delete(listener);
    },
    onRestart(listener: Listener) {
      restarts.add(listener);
      return () => restarts.delete(listener);
    },
    /** One frame of the loop; `byHand` is a frame the app renders itself, `Display#renderFrame()`. */
    frame({byHand = false, renderer: r = renderer}: {byHand?: boolean; renderer?: unknown} = {}) {
      display.frameNo += 1;
      if (!byHand) frameLoop.frameNo += 1;
      const p = props(r);
      for (const listener of [...frames]) listener(p);
    },
    resize(w: number, h: number, ratio = pixelRatio) {
      width = w;
      height = h;
      pixelRatio = ratio;
      for (const listener of [...resizes]) listener(props());
    },
    restart() {
      for (const listener of [...restarts]) listener(props());
    },
    get frameListeners() {
      return frames.size;
    },
  };
}
