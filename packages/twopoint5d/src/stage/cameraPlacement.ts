import type {Camera, OrthographicCamera, PerspectiveCamera} from 'three/webgpu';
import {describeThreeValue} from '../utils/describeThreeValue.js';
import {CameraProjection} from './CameraProjection.js';
import {type Rest, readFrame, readRest} from './cameraRest.js';
import type {CameraRigState} from './cameraRigState.js';
import type {CameraShotKind} from './cameraShot.js';
import {kindOf} from './cameraTarget.js';
import type {TrackKey} from './cameraTrack.js';
import type {IProjection} from './IProjection.js';
import {OrthographicProjection} from './OrthographicProjection.js';
import {ParallaxProjection} from './ParallaxProjection.js';
import type {Stage2D} from './Stage2D.js';

const refuseKind = (camera: Camera): never => {
  throw new TypeError(
    `CameraRig: the projection builds a ${describeThreeValue(camera, 'isObject3D')}, not a PerspectiveCamera or an OrthographicCamera`,
  );
};

/**
 * The placement of the projections a `CameraRig` shows besides the one of its stage — a key of a
 * track, the target of a move, the `CameraProjection` of a camera target — for the container of the
 * stage, and the kind of camera a projection builds.
 * @internal
 */
export class CameraPlacement {
  readonly #stage: Stage2D;

  // the kind of camera a projection of a class `CameraPlacement` does not know builds, found out
  // once by a createCamera(), and that camera, kept as the next base the projection needs
  readonly #probedKinds = new WeakMap<IProjection, CameraShotKind>();
  #probe?: {projection: IProjection; camera: PerspectiveCamera | OrthographicCamera};

  // the projections of the library a key or a target of the rig names, each placed on a copy: the
  // copy is fitted to the container of the stage, and the view of the original — as the projection
  // of another stage, say — and the memory of a CameraProjection of what it placed last stay as
  // they are
  readonly #copies = new WeakMap<IProjection, IProjection>();

  constructor(stage: Stage2D) {
    this.#stage = stage;
  }

  // the kind of camera `projection` builds: known for the planar projections, the kind of the source
  // for a CameraProjection — asked anew each time, since its source may change —, and found out once
  // by a createCamera() for a projection of another class
  kindOfProjection(projection: IProjection): CameraShotKind {
    if (projection instanceof ParallaxProjection) return 'perspective';
    if (projection instanceof OrthographicProjection) return 'orthographic';
    if (projection instanceof CameraProjection) return kindOf(projection.source)!;
    const known = this.#probedKinds.get(projection);
    if (known !== undefined) return known;
    const camera = projection.createCamera();
    const kind = kindOf(camera) ?? refuseKind(camera);
    this.#probedKinds.set(projection, kind);
    this.#probe = {projection, camera: camera as PerspectiveCamera | OrthographicCamera};
    return kind;
  }

  // whether `projection` builds an orthographic camera, as far as known without a createCamera(): a
  // projection of a class of its own not asked for its kind yet counts as the rest of the stage
  // does, where `stageRest` is given
  isOrthographic(projection: IProjection | undefined, stageRest: Rest | undefined): boolean {
    if (projection instanceof OrthographicProjection) return true;
    if (projection instanceof ParallaxProjection || projection === undefined) return false;
    if (projection instanceof CameraProjection) return kindOf(projection.source) === 'orthographic';
    const known = this.#probedKinds.get(projection);
    if (known !== undefined) return known === 'orthographic';
    return stageRest !== undefined && stageRest.kind === 'orthographic';
  }

  // the projection placed in the stead of `projection`: the projection of the stage itself — the
  // stage fits it to the same container —, a copy of the same class for a projection of the
  // library, and a projection of a class of its own — a subclass included, whose overrides a copy
  // of the base class would lose — itself. The copy shares the specs and the plane or the source of
  // the original, taken over before every placement. It runs in every frame for a projection that
  // may move, and allocates nothing after the first call per projection
  placementOf(projection: IProjection): IProjection {
    if (projection === this.#stage.projection) return projection;
    const prototype = Object.getPrototypeOf(projection);
    if (prototype === OrthographicProjection.prototype || prototype === ParallaxProjection.prototype) {
      const own = projection as OrthographicProjection | ParallaxProjection;
      let copy = this.#copies.get(projection) as OrthographicProjection | ParallaxProjection | undefined;
      if (copy === undefined) {
        copy =
          prototype === OrthographicProjection.prototype
            ? new OrthographicProjection(own.projectionPlane, own.viewSpecs)
            : new ParallaxProjection(own.projectionPlane, own.viewSpecs);
        this.#copies.set(projection, copy);
      }
      copy.projectionPlane = own.projectionPlane;
      copy.viewSpecs = own.viewSpecs;
      return copy;
    }
    if (prototype === CameraProjection.prototype) {
      const own = projection as CameraProjection;
      let copy = this.#copies.get(projection) as CameraProjection | undefined;
      if (copy === undefined) {
        copy = new CameraProjection(own.source, own.viewSpecs);
        this.#copies.set(projection, copy);
      }
      copy.source = own.source;
      copy.viewSpecs = own.viewSpecs;
      return copy;
    }
    return projection;
  }

  // the base of `rest`, placed by `projection`: kept while it is of the kind the projection builds
  placeRest(projection: IProjection, rest: Rest): void {
    const kind = this.kindOfProjection(projection);
    const base = rest.base;
    if (base !== undefined && rest.kind === kind) {
      projection.updateCamera(base);
    } else {
      const created = this.#createBase(projection, kind);
      rest.base = created;
      // the kind the camera has: a projection of a class of its own may build another one by now
      rest.kind = kindOf(created)!;
    }
    readFrame(projection, rest);
  }

  // the rest of `projection` for the container of the stage, into `rest`, and that container into
  // `state`
  placeTarget(projection: IProjection, rest: Rest, state: CameraRigState): void {
    const stage = this.#stage;
    const width = stage.containerWidth;
    const height = stage.containerHeight;
    const pixelRatio = stage.containerPixelRatio;
    const placing = this.placementOf(projection);
    placing.updateViewRect(width, height, pixelRatio);
    this.placeRest(placing, rest);
    readRest(rest);
    state.width = width;
    state.height = height;
    state.pixelRatio = pixelRatio;
  }

  // the rest of the projection of `key`, placed for the container of the stage — anew where the
  // container changed, and in every frame for a projection whose rest may move, as followTarget()
  // places it —; `stageRest` where it is the projection of the stage
  placeKey(key: TrackKey, projection: IProjection, stageRest: Rest): Rest {
    const stage = this.#stage;
    if (projection === stage.projection) return stageRest;
    const rest = key.rest;
    const width = stage.containerWidth;
    const height = stage.containerHeight;
    const pixelRatio = stage.containerPixelRatio;
    const placing = this.placementOf(projection);
    if (!key.placed || width !== key.width || height !== key.height || pixelRatio !== key.pixelRatio) {
      placing.updateViewRect(width, height, pixelRatio);
      key.placed = true;
      key.width = width;
      key.height = height;
      key.pixelRatio = pixelRatio;
    } else if (projection.needsPlacement === undefined) {
      return rest;
    }
    this.placeRest(placing, rest);
    readRest(rest);
    return rest;
  }

  // a projection of the target whose rest may move — one with needsPlacement(), a CameraProjection
  // with an animated source, the one of a camera target among them — placed anew in every
  // resolve, with its source read through updateWorldMatrix(true, false); step() compares the shots
  // afterwards. Placed rather than asked through needsPlacement() first: once the rig has followed
  // cameras of both kinds, that call from here costs 16 bytes where it answers false — measured by
  // the allocation spec, under V8's inlining of the moment —, and the placement costs none. The
  // projection of the stage is the stage's to place
  followTarget(state: CameraRigState): void {
    const target = state.projection;
    if (target === undefined || !state.placed || target === this.#stage.projection) return;
    if (target.needsPlacement === undefined) return;
    const rest = state.rest;
    this.placeRest(this.placementOf(target), rest);
    readRest(rest);
  }

  #createBase(projection: IProjection, kind: CameraShotKind): PerspectiveCamera | OrthographicCamera {
    const probe = this.#probe;
    if (probe !== undefined && probe.projection === projection) {
      this.#probe = undefined;
      // built when the kind was asked for, maybe before the view it is placed for now
      projection.updateCamera(probe.camera);
      return probe.camera;
    }
    const created = projection.createCamera();
    const createdKind = kindOf(created) ?? refuseKind(created);
    // a projection of a class of its own that builds the other kind by now: the kind found out
    // before is stale, and the camera it builds now tells the new one
    if (createdKind !== kind && this.#probedKinds.has(projection)) this.#probedKinds.set(projection, createdKind);
    return created as PerspectiveCamera | OrthographicCamera;
  }
}
