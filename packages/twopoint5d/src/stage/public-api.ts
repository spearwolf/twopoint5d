// Named one by one: a file of this module exports for its neighbours as well, and only what is
// listed here is published
export type {CameraFlight, CameraFlightOptions} from './CameraFlight.js';
export type {CameraPose} from './cameraPose.js';
export type {CameraProjectionFit, CameraProjectionSpecs} from './CameraProjection.js';
export {CameraProjection} from './CameraProjection.js';
export type {CameraLerpOptions, CameraMoveOptions, CameraRigOptions, CameraTarget, CameraTrackKey} from './CameraRig.js';
export {CameraRig} from './CameraRig.js';
export type {Canvas2DStageFitType} from './Canvas2DStage.js';
export {Canvas2DStage} from './Canvas2DStage.js';
export type {ClearStageOptions} from './ClearStage.js';
export {ClearStage} from './ClearStage.js';
export type {EmissiveBloomOptions} from './emissiveBloom.js';
export {createEmissiveBloom} from './emissiveBloom.js';
export type {
  AnchorPosition,
  AnchorPositionX,
  AnchorPositionY,
  FitIntoRectangleSpecs,
  ProjectionFitSpecs,
} from './fitIntoRectangle.js';
export {calculateAnchorOffset, fitIntoRectangle, parseAnchorPosition} from './fitIntoRectangle.js';
export type {FramingOptions, FramingSide} from './framing.js';
export type {IPassProvider} from './IPassProvider.js';
export type {IProjection, ProjectionViewRect} from './IProjection.js';
export type {IRenderable} from './IRenderable.js';
export type {IStage} from './IStage.js';
export type {IStageRendererHost, StageRendererHostEventHandler, StageRendererHostUnsubscribe} from './IStageRendererHost.js';
export type {MaskNodeOptions} from './maskNodes.js';
export {createMaskNode} from './maskNodes.js';
export type {OrthographicProjectionSpecs} from './OrthographicProjection.js';
export {OrthographicProjection} from './OrthographicProjection.js';
export type {BloomOutputNodeBuilderOptions, OutputNodeBuilder} from './outputNodeBuilders.js';
export {createBloomOutputNodeBuilder} from './outputNodeBuilders.js';
export type {ParallaxProjectionSpecs} from './ParallaxProjection.js';
export {ParallaxProjection} from './ParallaxProjection.js';
export type {ProjectionPlaneDescription} from './ProjectionPlane.js';
export {ProjectionPlane} from './ProjectionPlane.js';
export {RootRenderPipeline} from './RootRenderPipeline.js';
export {Stage2D} from './Stage2D.js';
export type {
  StageDirectorDrawing,
  StageDirectorLayer,
  StageDirectorOptions,
  StageDirectorShape,
  StageDirectorShapeSlot,
  StageLayerMode,
  StagePrecompileOptions,
  StagePushOptions,
  StageShowOptions,
  StageTransitionOptions,
} from './StageDirector.js';
export {StageDirector} from './StageDirector.js';
export type {StageMaskCoverageSource, StageMaskOptions} from './StageMask.js';
export {StageMask} from './StageMask.js';
export type {StagePostProcess, StagePostProcessInput} from './StagePostProcess.js';
export type {StageItem, StageRendererBuildOutputNode, StageRendererParentType} from './StageRenderer.js';
export {StageRenderer} from './StageRenderer.js';
export {StageRenderTargetPool} from './StageRenderTargetPool.js';
export type {StageTransitionEasing, StageTransitionState} from './StageTransition.js';
export {StageTransition} from './StageTransition.js';
export type {
  DipToColorOptions,
  DissolveOptions,
  IrisOptions,
  LumaMaskOptions,
  MatteOptions,
  PixelateOptions,
  SlideMode,
  SlideOptions,
  StageMaskSource,
  StageTransitionDirection,
  StageTransitionEffect,
  StageTransitionInput,
  StageTransitionSource,
  StageTransitionSourceNode,
  TransitionNode,
  WipeOptions,
} from './transitionEffects.js';
export {
  createTransitionNode,
  crossfade,
  dipToColor,
  dissolve,
  fade,
  iris,
  lumaMask,
  matte,
  pixelate,
  slide,
  wipe,
} from './transitionEffects.js';
