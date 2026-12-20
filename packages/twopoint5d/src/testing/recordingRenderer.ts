import {Color, type ColorRepresentation, type OrthographicCamera, type RenderTarget, type Scene} from 'three/webgpu';
import type {GroundShadowRenderer} from '../ground-shadows/GroundShadowMap.js';

/** One `render()` a {@link recordingRenderer} was given: the target in force, the camera and the scene. */
export interface RecordedDraw {
  readonly target: RenderTarget | null;
  readonly camera: OrthographicCamera;
  readonly scene: Scene;
}

/**
 * A renderer for the specs of a ground shadow map: it draws nothing, keeps the target and the clear
 * colour and alpha it is set to, and records every `render()`. `halvesDrawn()` answers the `right` of
 * each draw's camera since the last `reset()`, as it was at the draw — the specs tell the maps apart by
 * their halves.
 */
export function recordingRenderer(): GroundShadowRenderer & {
  readonly draws: RecordedDraw[];
  halvesDrawn(): number[];
  reset(): void;
} {
  const draws: RecordedDraw[] = [];
  const halves: number[] = [];
  const clearColor = new Color(0x000000);
  let clearAlpha = 1;
  let target: RenderTarget | null = null;
  return {
    draws,
    halvesDrawn: () => [...halves],
    reset: () => {
      draws.length = 0;
      halves.length = 0;
    },
    getRenderTarget: () => target,
    setRenderTarget: (renderTarget: RenderTarget | null) => {
      target = renderTarget;
    },
    getClearColor: (into: Color) => into.copy(clearColor),
    getClearAlpha: () => clearAlpha,
    setClearColor: (color: ColorRepresentation, alpha = 1) => {
      clearColor.set(color);
      clearAlpha = alpha;
    },
    clear: () => {},
    render: (scene, camera) => {
      const ortho = camera as OrthographicCamera;
      draws.push({target, camera: ortho, scene: scene as Scene});
      halves.push(ortho.right);
    },
  };
}
