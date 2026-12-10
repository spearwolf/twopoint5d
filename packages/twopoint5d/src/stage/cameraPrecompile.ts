import {type OrthographicCamera, type PerspectiveCamera, type Scene, Sphere, Vector3, type WebGPURenderer} from 'three/webgpu';
import type {Rest} from './cameraRest.js';
import {type CameraShot, writeAspect, writeShotAtAspect} from './cameraShot.js';
import {cullingSphereOf} from './cullingSphere.js';
import {type Stage2D, Stage2DInternals} from './Stage2D.js';

// the last precompile() of any rig on each renderer, settled once it is over, rejected or not
const precompiling = new WeakMap<WebGPURenderer, Promise<void>>();
const noop = (): void => {};

/**
 * Runs `compile` behind the calls that run on `renderer` already, and answers its result: two
 * compiles of three.js at once on one renderer trip over each other. The queue holds the settling of
 * each call, not its result, so that a rejection stays the caller's and the next call still runs.
 * @internal
 */
export function queuePrecompile(renderer: WebGPURenderer, compile: () => Promise<void>): Promise<void> {
  const previous = precompiling.get(renderer);
  // without a call before it, the compile starts within this call
  const run = previous === undefined ? compile() : previous.then(compile);
  const settled = run.then(noop, noop);
  precompiling.set(renderer, settled);
  void settled.then(() => {
    if (precompiling.get(renderer) === settled) precompiling.delete(renderer);
  });
  return run;
}

/**
 * Writes into `camera` — of the other kind than `shot` — the shot that shows the view of `shot` as a
 * lens change meets it: the same height at the focus plane (the plane of `rest`, `focus` where it
 * has none and `focus` is a number, otherwise the middle of what three.js culls in `scene`).
 * @internal
 */
export function writeOtherKind(
  shot: CameraShot,
  rest: Rest,
  focus: number,
  scene: Scene,
  camera: PerspectiveCamera | OrthographicCamera,
): void {
  const forward = new Vector3(0, 0, -1).applyQuaternion(shot.quaternion);
  // to the plane, the focus of the move, or the middle of what three.js culls in the scene — so
  // that a stage without a plane compiles the meshes of its scene before a move names a focus
  let distance = 0;
  if (rest.hasPlane) distance = new Vector3().subVectors(shot.position, rest.origin).dot(rest.normal);
  else if (!Number.isNaN(focus)) distance = focus;
  else {
    const sphere = cullingSphereOf(scene, new Sphere());
    if (!sphere.isEmpty()) distance = new Vector3().subVectors(sphere.center, shot.position).dot(forward);
  }
  if (shot.kind === 'perspective') {
    shot.lens = 2 * Math.max(distance, rest.near) * shot.lens;
    shot.kind = 'orthographic';
  } else {
    // from the focus point, backed off by its distance or by the height of the view
    const height = shot.lens;
    const backOff = distance > 0 ? distance : height;
    shot.position.addScaledVector(forward, distance - backOff);
    shot.lens = height / (2 * backOff);
    shot.near = Math.max(backOff + shot.near - distance, backOff * 1e-3);
    shot.far = Math.max(backOff + shot.far - distance, shot.near + backOff);
    shot.kind = 'perspective';
  }
  writeAspect[0] = rest.aspect;
  writeShotAtAspect(shot, rest.base!, camera);
}

/**
 * Compiles the scene of `stage` with `camera` for the current target of `renderer`, and each scene
 * pass the stage has built — the pass of its `postProcess` built first, as its first draw would.
 * Stops before the next pass where `gone()` answers true.
 * @internal
 */
export async function compileOtherKind(
  renderer: WebGPURenderer,
  stage: Stage2D,
  camera: PerspectiveCamera | OrthographicCamera,
  gone: () => boolean,
): Promise<void> {
  // the post-process as its first draw builds it, so that its pass is there to compile
  if (stage.postProcess !== undefined) stage.asPassNode(renderer);

  await renderer.compileAsync(stage.scene, camera);
  for (const pass of Stage2DInternals.scenePassesOf(stage)) {
    if (gone()) return;
    // the pass reads its camera in the synchronous part of its compile, and gets its own back
    // before anything else runs
    const own = pass.camera;
    pass.camera = camera;
    let compiling: Promise<void>;
    try {
      compiling = pass.compileAsync(renderer);
    } finally {
      pass.camera = own;
    }
    await compiling;
  }
}
