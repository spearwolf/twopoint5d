import type {Camera, Scene} from 'three/webgpu';
import type {PanControl2D} from './controls/PanControl2D.js';
import type {Display} from './display/Display.js';
import type {DisplayEventProps, DisplayFullscreenChangeProps} from './display/types.js';
import type {ImpostorField, ImpostorFieldHandle} from './fields/ImpostorField.js';
import type {PickRegistry} from './picking/PickRegistry.js';
import type {Canvas2DStage} from './stage/Canvas2DStage.js';
import type {IProjection} from './stage/IProjection.js';
import type {IStage} from './stage/IStage.js';
import type {StageDirector} from './stage/StageDirector.js';
import type {StagePostProcess} from './stage/StagePostProcess.js';
import type {StageRenderer} from './stage/StageRenderer.js';
import type {StageTransition} from './stage/StageTransition.js';

// the value of every constant below is its name without `On`, the first letter in lower case. It
// names the emitter, so two emitters never share a name by accident, and a listener object whose
// methods are keyed by these names hears only the emitter it hangs on. The one exception is
// 'dispose', under which every stage of the library — Stage2D, StageRenderer, StageMaskWorldStage,
// Canvas2DStage — announces its end
//
// Every event has an interface for a listener object, named `I` and the name of its constant without
// `On`: `IDisplayResize` for `OnDisplayResize`

// ------------------------------------------------------------

export const OnDisplayResize = 'displayResize';
export const OnDisplayRenderFrame = 'displayRenderFrame';

export const OnDisplayInit = 'displayInit';
export const OnDisplayStart = 'displayStart';
export const OnDisplayRestart = 'displayRestart';
export const OnDisplayPause = 'displayPause';
export const OnDisplayDispose = 'displayDispose';
export const OnDisplayError = 'displayError';
export const OnDisplayFullscreenChange = 'displayFullscreenChange';

export interface IDisplayResize {
  [OnDisplayResize](props: DisplayEventProps): void;
}

/** @deprecated The listener interface of `OnDisplayResize` is {@link IDisplayResize}. */
export type IOnDisplayResize = IDisplayResize;

export interface IDisplayRenderFrame {
  [OnDisplayRenderFrame](props: DisplayEventProps): void;
}

/** @deprecated The listener interface of `OnDisplayRenderFrame` is {@link IDisplayRenderFrame}. */
export type IOnDisplayRenderFrame = IDisplayRenderFrame;

export interface IDisplayInit {
  [OnDisplayInit](props: DisplayEventProps): void;
}

/** @deprecated The listener interface of `OnDisplayInit` is {@link IDisplayInit}. */
export type IOnDisplayInit = IDisplayInit;

export interface IDisplayStart {
  [OnDisplayStart](props: DisplayEventProps): void;
}

/** @deprecated The listener interface of `OnDisplayStart` is {@link IDisplayStart}. */
export type IOnDisplayStart = IDisplayStart;

export interface IDisplayRestart {
  [OnDisplayRestart](props: DisplayEventProps): void;
}

/** @deprecated The listener interface of `OnDisplayRestart` is {@link IDisplayRestart}. */
export type IOnDisplayRestart = IDisplayRestart;

export interface IDisplayPause {
  [OnDisplayPause](props: DisplayEventProps): void;
}

/** @deprecated The listener interface of `OnDisplayPause` is {@link IDisplayPause}. */
export type IOnDisplayPause = IDisplayPause;

export interface IDisplayDispose {
  [OnDisplayDispose](display: Display): void;
}

/** @deprecated The listener interface of `OnDisplayDispose` is {@link IDisplayDispose}. */
export type IOnDisplayDispose = IDisplayDispose;

export interface IDisplayError {
  [OnDisplayError](error: unknown, display: Display): void;
}

/** @deprecated The listener interface of `OnDisplayError` is {@link IDisplayError}. */
export type IOnDisplayError = IDisplayError;

export interface IDisplayFullscreenChange {
  [OnDisplayFullscreenChange](props: DisplayFullscreenChangeProps): void;
}

/** @deprecated The listener interface of `OnDisplayFullscreenChange` is {@link IDisplayFullscreenChange}. */
export type IOnDisplayFullscreenChange = IDisplayFullscreenChange;

// ------------------------------------------------------------

export const OnStageAdded = 'stageAdded';
export const OnStageRemoved = 'stageRemoved';

export interface StageAddedProps {
  stage: IStage;
  renderer: StageRenderer;
}

export interface StageRemovedProps {
  stage: IStage;
  renderer: StageRenderer;
}

export interface IStageAdded {
  [OnStageAdded](props: StageAddedProps): void;
}

export interface IStageRemoved {
  [OnStageRemoved](props: StageRemovedProps): void;
}

// ------------------------------------------------------------

export const OnStageResize = 'stageResize';

export interface StageResizeProps {
  width: number;
  height: number;
  stage: IStage;
}

export interface IStageResize {
  [OnStageResize](props: StageResizeProps): void;
}

// ------------------------------------------------------------

export const OnStageUpdateFrame = 'stageUpdateFrame';
export const OnStageFirstFrame = 'stageFirstFrame';

/**
 * A `Stage2D` hands every `OnStageUpdateFrame` of its frames the same object, rewritten before
 * each emit: the values hold for the call they arrive in, and whoever needs one of them later
 * copies it. The props of `OnStageFirstFrame` are an object of their own, which the stage keeps
 * for a subscriber that comes after the first frame.
 */
export interface StageUpdateFrameProps {
  stage: IStage;
  now: number;
  deltaTime: number;
  frameNo: number;
}

export interface IStageFirstFrame {
  [OnStageFirstFrame](props: StageUpdateFrameProps): void;
}

export interface IStageUpdateFrame {
  [OnStageUpdateFrame](props: StageUpdateFrameProps): void;
}

// ------------------------------------------------------------

/**
 * Emitted by a `Stage2D` after every placement of a camera by its projection — in `resize()`,
 * `updateProjection()`, an assignment to `projection` or `camera`, and the placement
 * `updateFrame()` makes when `IProjection#needsPlacement()` answers `true` —, with the camera the
 * projection placed. A listener may change that camera: a tilted rest, a near and far fitted to
 * the scene. Every listener hears it, also behind one that throws; the error reaches the caller of
 * the placement afterwards, as for {@link OnStageResize}.
 */
export const OnStageCameraPlaced = 'stageCameraPlaced';

/**
 * A `Stage2D` hands every `OnStageCameraPlaced` the same object, rewritten before each emit: the
 * values hold for the call they arrive in, and whoever needs one of them later copies it.
 */
export interface StageCameraPlacedProps {
  stage: IStage;
  /** The camera the projection just placed. A listener may change it. */
  camera: Camera;
  projection: IProjection;
}

export interface IStageCameraPlaced {
  [OnStageCameraPlaced](props: StageCameraPlacedProps): void;
}

export const OnStageAfterCameraChanged = 'stageAfterCameraChanged';

export type StageAfterCameraChangedArgs = [stage: IStage, prevCamera: Camera | undefined];

export interface IStageAfterCameraChanged {
  [OnStageAfterCameraChanged](...args: StageAfterCameraChangedArgs): void;
}

export const OnStageAfterSceneChanged = 'stageAfterSceneChanged';

export type StageAfterSceneChangedArgs = [stage: IStage, prevScene: Scene];

export interface IStageAfterSceneChanged {
  [OnStageAfterSceneChanged](...args: StageAfterSceneChangedArgs): void;
}

/**
 * Emitted by a `Stage2D` after an assignment to `postProcess` of another value than it had, with
 * the stage and the post-process it replaced — `undefined` for a stage that had none. The stage
 * has let go of what the previous one built by then; the new one builds with the next draw.
 */
export const OnStageAfterPostProcessChanged = 'stageAfterPostProcessChanged';

export type StageAfterPostProcessChangedArgs = [stage: IStage, prevPostProcess: StagePostProcess | undefined];

export interface IStageAfterPostProcessChanged {
  [OnStageAfterPostProcessChanged](...args: StageAfterPostProcessChangedArgs): void;
}

// ------------------------------------------------------------

/**
 * Emitted once by `dispose()` of a `Stage2D`, of a `StageRenderer` — a `StageDirector` is one — and
 * of the mask stage `StageMask.inWorldOf()` builds, with the stage itself, before the stage stops
 * listening. A `StageRenderer` listens for it on every eventized stage it
 * holds and takes that stage out; a stage of your own that emits it from its `dispose()` gets the
 * same treatment.
 *
 * Shares its name, `'dispose'`, with {@link OnCanvas2DStageDispose}: every stage of the library
 * announces its end under that one name, so a listener of it hears the end of any of them.
 */
export const OnStageDispose = 'dispose';

export interface IStageDispose {
  [OnStageDispose](stage: IStage): void;
}

// ------------------------------------------------------------

export const OnAddToParent = 'addToParent';
export const OnRemoveFromParent = 'removeFromParent';

export interface IAddToParent {
  [OnAddToParent](): void;
}

export interface IRemoveFromParent {
  [OnRemoveFromParent](): void;
}

// ------------------------------------------------------------

/**
 * Emitted by a `StageDirector` in the first `updateFrame()` of a transition — the first one after
 * its `delay` —, and right away for a change without a transition.
 */
export const OnStageTransitionStart = 'stageTransitionStart';

/**
 * Emitted by a `StageDirector` when a transition ends: in the `updateFrame()` that ends it, or in
 * the call that ends it — `complete()`, `cancel()`, a change of its slot, `dispose()`.
 * `transition.state` says how it ended, `'finished'` or `'cancelled'`.
 */
export const OnStageTransitionEnd = 'stageTransitionEnd';

export interface StageTransitionProps {
  director: StageDirector;
  transition: StageTransition;
}

export interface IStageTransitionStart {
  [OnStageTransitionStart](props: StageTransitionProps): void;
}

export interface IStageTransitionEnd {
  [OnStageTransitionEnd](props: StageTransitionProps): void;
}

// ------------------------------------------------------------

/**
 * Emitted by `Canvas2DStage#render()`, with the stage, when the canvas has another size than at
 * the previous `render()`; the first `render()` counts as a change.
 */
export const OnCanvas2DStageResize = 'canvas2DStageResize';
/**
 * Emitted by every `Canvas2DStage#render()`, with the stage, before the canvas is uploaded: the
 * moment to draw into the canvas and set `needsUpdate`.
 */
export const OnCanvas2DStageRender = 'canvas2DStageRender';
/**
 * Emitted once by `Canvas2DStage#dispose()`, with the stage, before it stops listening.
 *
 * Shares its name, `'dispose'`, with {@link OnStageDispose}: every stage of the library announces
 * its end under that one name, so a listener of it hears the end of any of them.
 */
export const OnCanvas2DStageDispose = 'dispose';

export interface ICanvas2DStageResize {
  [OnCanvas2DStageResize](stage: Canvas2DStage): void;
}

export interface ICanvas2DStageRender {
  [OnCanvas2DStageRender](stage: Canvas2DStage): void;
}

export interface ICanvas2DStageDispose {
  [OnCanvas2DStageDispose](stage: Canvas2DStage): void;
}

// ------------------------------------------------------------

/**
 * Emitted by `PanControl2D#update()` when the call moved the view, and on the first call
 * after a state was assigned to `panView`, whether it moved or not. A disposed control
 * emits it no more.
 */
export const OnPanControl2DUpdate = 'panControl2DUpdate';
/**
 * Emitted by `PanControl2D`, with the control, when a mouse drag with the pan button starts to move
 * and the control hides the cursor.
 */
export const OnPanControl2DHideCursor = 'panControl2DHideCursor';
/**
 * Emitted by `PanControl2D`, with the control, when a cursor it hid comes back — the pan button
 * goes up, the browser cancels the pointer, the pointer is switched off, the control unsubscribes
 * or is disposed. A cursor it never hid is not reported.
 */
export const OnPanControl2DRestoreCursor = 'panControl2DRestoreCursor';

/** Where `PanControl2D#update()` moved the view to: a new object for every event, the listener may keep it. */
export interface PanControl2DUpdateProps {
  x: number;
  y: number;
}

export interface IPanControl2DUpdate {
  [OnPanControl2DUpdate](props: PanControl2DUpdateProps): void;
}

export interface IPanControl2DHideCursor {
  [OnPanControl2DHideCursor](control: PanControl2D): void;
}

export interface IPanControl2DRestoreCursor {
  [OnPanControl2DRestoreCursor](control: PanControl2D): void;
}

// ------------------------------------------------------------

/**
 * Emitted by a `PickRegistry`, with the registry, after every change of its targets or occluders:
 * `register()`, `unregister()`, `registerOccluders()` and the functions both give back. Every
 * listener hears it, and the errors of listeners reach the caller of the change afterwards. A
 * registration — `register()`, `registerOccluders()` — a listener throws at is taken back, which the
 * listeners hear as a change of its own, and the caller gets the error instead of a function;
 * `unregister()` and the functions given back stay done.
 */
export const OnPickTargetsChanged = 'pickTargetsChanged';

export interface IPickTargetsChanged {
  [OnPickTargetsChanged](registry: PickRegistry): void;
}

// ------------------------------------------------------------

/**
 * Emitted by `ImpostorField#update()`, once, after its uploads, when anything changed since the last
 * call — a plant, a free, a move, a write of `visible` or a write to a species —, with an
 * {@link ImpostorFieldChange}.
 */
export const OnFieldChange = 'fieldChange';

/**
 * What changed in an {@link ImpostorField} since its last `update()`, as `OnFieldChange` reports it. A
 * handle planted and freed in between is in `freed` alone, one freed after a write in `freed` alone.
 */
export interface ImpostorFieldChange<Api extends object = object> {
  readonly field: ImpostorField<never, Api>;
  /** The objects planted. */
  readonly planted: readonly ImpostorFieldHandle<Api>[];
  /** The objects freed, `clear()` and `dispose()` included. */
  readonly freed: readonly ImpostorFieldHandle<Api>[];
  /** The objects whose foot, turn or size is another. */
  readonly moved: readonly ImpostorFieldHandle<Api>[];
  /** The objects whose `visible` is another, either way. */
  readonly hidden: readonly ImpostorFieldHandle<Api>[];
  /**
   * The names of the species with an object written to whose place and `visible` stayed as they were. An
   * object that moved or changed `visible` is in `moved` or `hidden` alone, even if it wrote another
   * value in the same frame: an approximation.
   */
  readonly written: ReadonlySet<string>;
}

export interface IFieldChange {
  [OnFieldChange](change: ImpostorFieldChange): void;
}
