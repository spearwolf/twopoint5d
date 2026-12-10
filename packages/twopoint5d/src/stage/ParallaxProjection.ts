import type {Box3, Camera} from 'three/webgpu';
import {PerspectiveCamera} from 'three/webgpu';

import {isPositiveFinite} from '../utils/isPositiveFinite.js';
import type {IProjection, ProjectionViewRect} from './IProjection.js';
import {ProjectionPlane, type ProjectionPlaneDescription} from './ProjectionPlane.js';
import type {ProjectionFitSpecs} from './fitIntoRectangle.js';
import {type FramingOptions, framingSetup} from './framing.js';
import {DEFAULT_NEAR, PlaneProjectionView, assertCameraKind, requireProjectionPlane, requireView} from './planeProjection.js';

// the distance of the camera for specs that leave it out or give one no camera can be placed at
const DEFAULT_DISTANCE_TO_PROJECTION_PLANE = 300;

/**
 * How a `ParallaxProjection` fits its view into the container, and where its camera sits. The view
 * stands in the middle of the projection plane; the specs take no `anchorPosition`.
 *
 * With `pixelSnap`, the zoom is a whole number of pixels of the drawing buffer per unit (see
 * `fitIntoRectangle()`), and the window of the camera is shifted with `setViewOffset()` so that the
 * left and the bottom edge of the view lie on a whole unit of the projection plane, as with an
 * `OrthographicProjection`. The camera stays where it is, and the field of view and the parallax
 * factor stay as they are; `getViewRect()` reports the shift of the middle in `offsetX` and
 * `offsetY`. Only the projection plane itself is pixel-exact: a layer in front of or behind it is
 * drawn {@link ParallaxProjection.getScaleFactor} times as large.
 */
export type ParallaxProjectionSpecs = ProjectionFitSpecs & {
  /**
   * How far the camera sits from the projection plane. The field of view follows from it, so that
   * the plane shows the height of the view. Defaults to `300`; a value that is not a finite number
   * above 0 counts as not given.
   */
  distanceToProjectionPlane?: number;
  /**
   * The near plane of the camera. Defaults to `0.1`; a value that is not a finite number above 0
   * counts as not given.
   */
  near?: number;
  /**
   * The far plane of the camera. Defaults to `100000`; a value that is not a finite number counts
   * as not given. A `far` that is not above the `near` in effect sends both back to their defaults.
   */
  far?: number;
};

/**
 * A projection with depth — what lies behind the projection plane appears smaller, what lies in
 * front of it larger, and the plane itself at the size of the view: it fits a view of its
 * `ParallaxProjectionSpecs` into the container and places a `PerspectiveCamera` in front of the
 * projection plane, looking at its origin. It holds the specs and the plane it is handed; the
 * camera `createCamera()` builds belongs to the caller — on a `Stage2D`, to the stage.
 */
export class ParallaxProjection implements IProjection {
  /**
   * How the view fits into the container, and where the camera sits. The object handed to the
   * constructor is held, not copied: a write to it, or a new object here, applies at the next
   * `updateViewRect()` — on a `Stage2D`, once `needsUpdate` is set or `updateProjection(true)` is
   * called, or with the next `resize()` that brings a new container size. How a value no view can
   * be fitted with is read, `ProjectionFitSpecs` says.
   */
  viewSpecs: Partial<ParallaxProjectionSpecs>;

  /**
   * The plane the camera looks at, held as it is handed: a `ProjectionPlane` stays the caller's
   * object, a description builds one of its own. A change to it applies when the camera is placed
   * next. `undefined` leaves the projection without a camera: `createCamera()` and `updateCamera()`
   * throw then.
   */
  projectionPlane: ProjectionPlane | undefined;

  readonly #view = new PlaneProjectionView();

  // the cameras this projection gave a view offset: without pixelSnap it clears theirs and leaves
  // the offset a caller set on a camera of their own alone
  #offsetCameras = new WeakSet<PerspectiveCamera>();

  // The fields below are `NaN` until the first `updateViewRect()` that gives a view with an area;
  // `createCamera()` and `updateCamera()` build no camera before that.
  #halfHeight = Number.NaN;

  #distanceToProjectionPlane = Number.NaN;

  #aspect = Number.NaN;
  #fovy = Number.NaN;

  /**
   * A projection that frames `box` from one of its sides: the projection plane lies in the face of
   * the box toward the camera, with its origin in the middle of that face, and the view is that
   * face grown by `margin` on every edge, fitted `'contain'` into the container. Everything behind
   * the face appears smaller, so the whole box lies in the view. The other specs —
   * `pixelSnap`, `distanceToProjectionPlane`, `near`, `far` — pass through; the result is an ordinary
   * projection, pixel-exact on the face.
   *
   * @param box - The box to frame; not empty, with an area on the face toward `options.side`.
   * @param options - The `side` the camera looks from, the `margin` (a share, default `0`) and the specs.
   * @throws {TypeError} for a `box` that is no `THREE.Box3` or a `side` that is none of the six.
   * @throws {RangeError} for an empty box, a face without area or a `margin` that is not a finite number of 0 or more.
   */
  static framing(box: Box3, options: FramingOptions<ParallaxProjectionSpecs>): ParallaxProjection {
    const {projectionPlane, specs} = framingSetup<ParallaxProjectionSpecs>('ParallaxProjection.framing()', box, options);
    return new ParallaxProjection(projectionPlane, specs);
  }

  /**
   * @param projectionPlane - The plane the camera looks at.
   * @param specs - How the view fits into the container. Defaults to `{fit: 'fill'}`: one view
   * unit per container pixel.
   */
  constructor(projectionPlane?: ProjectionPlane | ProjectionPlaneDescription, specs?: Partial<ParallaxProjectionSpecs>) {
    this.projectionPlane = projectionPlane != null ? ProjectionPlane.get(projectionPlane) : undefined;
    // without specs the view is the container itself; specs handed in stay the caller's object,
    // so a later write to them reaches the next updateViewRect()
    this.viewSpecs = specs ?? {fit: 'fill'};
  }

  /**
   * Fits the view into a container of `width` × `height`. A width or a height that is not a finite
   * number above 0 leaves the projection as it is. Specs that give no view with an area keep the
   * last view, while the pixel ratio follows the new container; a projection that has no view yet
   * stays as it is. Until the first call that gives a view with an area, `getViewRect()` reports
   * `{width: 0, height: 0, pixelRatioX: 0, pixelRatioY: 0, offsetX: 0, offsetY: 0}`, and
   * `createCamera()` and `updateCamera()` throw. A call that
   * gives a view with an area also takes `near`, `far` and `distanceToProjectionPlane` from the
   * specs; a value no camera can be built from counts as not given, as `ParallaxProjectionSpecs`
   * describes.
   *
   * @param pixelRatio - The pixels of the drawing buffer per unit of the container, read by
   * `pixelSnap` alone; `1` where it is left out or is not a finite number above 0.
   */
  updateViewRect(width: number, height: number, pixelRatio = 1): void {
    if (!this.#view.fit(width, height, pixelRatio, this.viewSpecs)) return;

    this.#halfHeight = this.#view.height / 2;

    // a perspective camera divides by its near, by the depth from near to far and, for the field of
    // view below, by the distance: each needs a finite number above 0
    const {near, far, distanceToProjectionPlane} = this.viewSpecs;

    this.#view.takeNearAndFar(isPositiveFinite(near) ? near : DEFAULT_NEAR, far);

    this.#distanceToProjectionPlane = isPositiveFinite(distanceToProjectionPlane)
      ? distanceToProjectionPlane
      : DEFAULT_DISTANCE_TO_PROJECTION_PLANE;

    this.#aspect = this.#view.width / this.#view.height;

    this.#fovy = (2 * Math.atan(this.#halfHeight / this.#distanceToProjectionPlane) * 180) / Math.PI;
  }

  getViewRect(): ProjectionViewRect {
    return this.#view.getViewRect();
  }

  /**
   * The distance from the camera to the projection plane that this projection placed the camera at
   * for the last {@link updateViewRect} that gave a view with an area. It is the
   * `distanceToProjectionPlane` of the specs after their fallbacks, so `300` for specs that name no
   * distance or one no camera can be placed at. The spec of that name is the value the next view
   * takes; this getter answers the value in force. `NaN` until the first such view, as
   * {@link getScaleFactor} answers.
   */
  get distanceToProjectionPlane(): number {
    return this.#distanceToProjectionPlane;
  }

  /**
   * Builds a camera with the setup of the last {@link updateViewRect}, aimed at the projection plane
   * and placed at its distance.
   *
   * @throws {Error} if the projection has no {@link projectionPlane}.
   * @throws {Error} before the first updateViewRect() that gives a view with an area.
   */
  createCamera(): PerspectiveCamera {
    const projectionPlane = requireProjectionPlane('ParallaxProjection', 'createCamera()', this.projectionPlane);
    requireView('ParallaxProjection', 'createCamera()', this.#view);
    const camera = new PerspectiveCamera();
    this.#applyToCamera(camera, projectionPlane);
    return camera;
  }

  /**
   * Gives `camera` the setup {@link createCamera} gives a new one: the field of view, aspect, near
   * and far of the last {@link updateViewRect}, the direction of the projection plane and the
   * position at its distance. Whatever the camera carried in these is replaced. Under `pixelSnap`
   * that includes the view offset (`camera.view`); without it, the projection clears an offset it
   * wrote itself and leaves one the caller set alone.
   *
   * @throws {TypeError} if `camera` is not a `PerspectiveCamera`.
   * @throws {Error} if the projection has no {@link projectionPlane}.
   * @throws {Error} before the first updateViewRect() that gives a view with an area.
   */
  updateCamera(camera: Camera): void {
    assertCameraKind('ParallaxProjection', camera, 'isPerspectiveCamera');
    const projectionPlane = requireProjectionPlane('ParallaxProjection', 'updateCamera()', this.projectionPlane);
    requireView('ParallaxProjection', 'updateCamera()', this.#view);
    this.#applyToCamera(camera, projectionPlane);
  }

  #applyToCamera(camera: PerspectiveCamera, projectionPlane: ProjectionPlane): void {
    camera.fov = this.#fovy;
    camera.aspect = this.#aspect;
    camera.near = this.#view.near;
    camera.far = this.#view.far;

    // applyRotation() multiplies onto the orientation the camera already carries: without this
    // reset a camera updated a second time would turn a second time
    camera.quaternion.identity();
    projectionPlane.applyRotation(camera);

    projectionPlane.getPointByDistance(this.#distanceToProjectionPlane, camera.position);

    if (this.#view.pixelSnap) {
      // a full size of the view in units of the projection plane makes the offset count those
      // units as well: the window moves right by offsetX and up by offsetY on the plane. `0 - offsetY`
      // rather than `-offsetY`: for an offset of 0 the negation is -0, which V8 can hold in no small
      // integer and boxes on the heap at every call that setViewOffset() is not inlined into
      const {width, height, offsetX, offsetY} = this.#view;
      camera.setViewOffset(width, height, offsetX, 0 - offsetY, width, height);
      this.#offsetCameras.add(camera);
    } else if (this.#offsetCameras.delete(camera)) {
      camera.clearViewOffset();
    }

    camera.updateProjectionMatrix();
  }

  /**
   * `D / distanceToCamera`, with `D` the distance at which this projection puts the camera from its
   * projection plane (`distanceToProjectionPlane` of the specs, `300` by default): `1` on the
   * projection plane, `2` halfway between it and the camera. `Infinity` at the camera itself,
   * negative behind it. `NaN` until the first `updateViewRect()` that gives a view with an area,
   * since `D` is taken from the specs there.
   *
   * @param distanceToCamera - How far the thing sits from the camera.
   */
  getScaleFactor(distanceToCamera: number): number {
    return this.#distanceToProjectionPlane / distanceToCamera;
  }

  /**
   * The factor a plane sitting `distanceToCamera` in front of the camera is carried along with,
   * measured against the projection plane.
   *
   * The field of view of this projection follows the distance `D` at which it puts its own
   * projection plane — `fovy = 2·atan(halfHeight / D)` — so the term comes down to
   * `1 - distanceToCamera / D`: `1` at the camera, `0` on the projection plane, negative behind
   * it, and falling linearly in between.
   *
   * Not part of {@link IProjection}: an orthographic projection carries nothing along. For how large
   * something appears at that distance, see {@link getScaleFactor}.
   *
   * @param distanceToCamera - How far the plane sits from the camera.
   */
  getParallaxFactor(distanceToCamera: number): number {
    if (distanceToCamera === 0) return 1;

    const d = this.#distanceToProjectionPlane - distanceToCamera;
    return (Math.tan(((this.#fovy / 2) * Math.PI) / 180) * d) / this.#halfHeight;
  }
}
