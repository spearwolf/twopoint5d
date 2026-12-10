import {emitStrict, type EventizedObject, eventize, off} from '@spearwolf/eventize';
import {Box3, type Camera, type Intersection, type Object3D, Plane, Raycaster, Vector2, Vector3} from 'three/webgpu';
import {OnPickTargetsChanged} from '../events.js';
import {FeatureSprites} from '../sprites/FeatureSprites/FeatureSprites.js';
import {type SpritePick, SpritePicker} from '../sprites/SpritePicker.js';
import {StageDirector, type StageDirectorLayer} from '../stage/StageDirector.js';
import {assertPositiveFinite} from '../utils/assertPositiveFinite.js';
import {describeValue} from '../utils/describeValue.js';
import {isObject3D} from '../utils/isObject3D.js';
import {throwCollected} from '../utils/throwCollected.js';

/** A point of the view in CSS pixels, from its top-left corner — `offsetX` and `offsetY` of a pointer event. */
export interface PickScreenPoint {
  readonly x: number;
  readonly y: number;
}

/**
 * The size of the view in CSS pixels: a `DOMRect`, the rect of the canvas, or a `Display` while its
 * `pixelZoom` is 0. The view is the whole picture of the stage.
 */
export interface PickViewSize {
  readonly width: number;
  readonly height: number;
}

/** What a target lives on: a `Stage2D`, or anything with a camera. The camera is read at every call. */
export interface PickStage {
  readonly camera: Camera | undefined;
}

/** What `PickRegistry#register()` takes. */
export interface PickTargetOptions {
  /** Unique in the registry. */
  id: string;
  /** The stage the target is seen through. */
  stage: PickStage;
  /** Its world position places the target for the tolerance, `project()`, the depth of a sprite and `stagePoint()`. */
  anchor: Object3D;
  /** What the ray tests, with their children, whatever their `visible`. Default none. */
  hitObjects?: readonly Object3D[];
  /** Makes it a sprite target, picked by `pickAsync()` through the registry's `SpritePicker`. */
  // biome-ignore lint/suspicious/noExplicitAny: FeatureSprites is invariant in its handle type, so only `any` admits a mesh of any kind
  sprites?: FeatureSprites<any>;
  /** One handle of `sprites`; default any sprite of the mesh. */
  sprite?: object;
  /** Default: the id. */
  label?: string;
  /** The place in the focus order; default 0, ties keep the order of registration. */
  order?: number;
  /** Asked at every pick and projection; default always. */
  enabled?: () => boolean;
  /** For the caller, when a drag starts; default never. */
  draggable?: () => boolean;
}

/** A registered target: its options with the defaults filled in. */
export interface PickTarget {
  readonly id: string;
  readonly stage: PickStage;
  readonly anchor: Object3D;
  readonly hitObjects: readonly Object3D[];
  // biome-ignore lint/suspicious/noExplicitAny: FeatureSprites is invariant in its handle type, so only `any` admits a mesh of any kind
  readonly sprites: FeatureSprites<any> | undefined;
  readonly sprite: object | undefined;
  readonly label: string;
  readonly order: number;
  readonly enabled: () => boolean;
  readonly draggable: () => boolean;
}

/** What `PickRegistry#pick()` found. */
export interface PickHit {
  readonly target: PickTarget;
  /** `'ray'` — a hit object or the visible mesh that holds the anchor; `'tolerance'` — the anchor near the point; `'sprite'` — the GPU. */
  readonly via: 'ray' | 'tolerance' | 'sprite';
  /** Where the ray met the target, or its anchor; a new vector the caller may keep. */
  readonly point: Vector3;
  /** What the `SpritePicker` found, for `via: 'sprite'`. */
  readonly sprite?: SpritePick;
}

/** A target as `PickRegistry#project()` places it: its anchor in CSS px of the view. */
export interface ProjectedPickTarget {
  readonly target: PickTarget;
  readonly x: number;
  readonly y: number;
}

/** A box on the screen in CSS px of the view. */
export interface PickBounds {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** The options of `new PickRegistry()`. */
export interface PickRegistryOptions {
  /** The side of the square around the point the tolerance searches, in CSS px. Default 44. */
  tolerancePx?: number;
  /** Draws the sprite targets for `pickAsync()`; it stays the caller's. */
  picker?: SpritePicker;
}

interface Projected {
  target: PickTarget;
  x: number;
  y: number;
}

interface StageEntry {
  /** in focus order */
  targets: PickTarget[];
  occluders: (readonly Object3D[])[];
  /** every hit object of the stage, which never occludes */
  hitObjects: Set<Object3D>;
  cache: ProjectionCache;
}

interface ProjectionCache {
  valid: boolean;
  /** the camera of the key, held weakly: a camera the stage gave up is free to be collected while the stage stays registered */
  camera: WeakRef<Camera> | undefined;
  matrices: Float64Array;
  width: number;
  height: number;
  version: number;
  enabled: Uint8Array;
  anchors: Float64Array;
  result: Projected[];
  pool: Projected[];
}

interface RayHit {
  target: PickTarget;
  distance: number;
  point: Vector3;
}

const DEFAULT_TOLERANCE_PX = 44;
// an occluder closer than this part of the distance of an anchor hides it: the anchor sits on or in
// the surface of what it marks
const OCCLUSION_MARGIN = 1e-4;

const ALWAYS = () => true;
const NEVER = () => false;
const NO_OBJECTS: readonly Object3D[] = Object.freeze([]);
const NO_PROJECTED: readonly ProjectedPickTarget[] = Object.freeze([]);

const byDistance = (a: Intersection, b: Intersection) => a.distance - b.distance;

export interface PickRegistry extends EventizedObject {}

/**
 * The pick targets of the stages of a page, and the answer to "what is under this point of the
 * screen?" for mouse and touch alike: a ray from the camera of the stage against the hit objects of
 * the targets and the stage's occluders first, then — for a finger, which is wider than a small or
 * far thing — the nearest anchor within a square of {@link tolerancePx} that the camera sees.
 * Sprite targets are picked on the GPU by {@link pickAsync}. A target has an id, a label, a place
 * in the focus order, `enabled()` and `draggable()`: what DOM markers, a keyboard focus cycle and
 * screen readers need, through {@link project}, {@link screenBounds} and {@link focusOrder}.
 *
 * The registry owns nothing it is handed: stages, anchors, hit objects, occluders, meshes and the
 * picker stay the caller's. It holds a stage only while a target or occluders of it are registered,
 * and a camera only during a call that aims through it.
 * It emits `OnPickTargetsChanged` with itself after every change of its targets or occluders; a
 * registration a listener throws at is taken back, and the listeners hear that as a change of its own.
 *
 * @see https://twopoint5d.dev/atlas/stages/pick-targets/
 */
export class PickRegistry {
  /** The side of the square around the point the tolerance searches, in CSS px. */
  readonly tolerancePx: number;

  /** Draws the sprite targets for {@link pickAsync}; the caller's. */
  readonly picker: SpritePicker | undefined;

  readonly #targets = new Map<string, PickTarget>();
  readonly #seq = new Map<PickTarget, number>();
  // the keys are the stages register() and registerOccluders() were handed, each a PickStage; typed as
  // `object`, so that a layer of a director, typed as an IStage, is looked up as it is
  readonly #stages = new Map<object, StageEntry>();
  #nextSeq = 0;
  #version = 0;
  #disposed = false;

  readonly #raycaster = new Raycaster();
  readonly #hits: Intersection[] = [];
  readonly #ndc = new Vector2();
  readonly #v = new Vector3();
  readonly #w = new Vector3();
  readonly #plane = new Plane();
  readonly #box = new Box3();

  constructor(options?: PickRegistryOptions) {
    const subject = 'new PickRegistry()';
    if (options !== undefined && (options === null || typeof options !== 'object')) {
      throw new TypeError(`${subject}: the options must be an object`);
    }
    this.tolerancePx =
      options?.tolerancePx === undefined
        ? DEFAULT_TOLERANCE_PX
        : assertPositiveFinite(options.tolerancePx, subject, 'tolerancePx');
    if (options?.picker !== undefined && !(options.picker instanceof SpritePicker)) {
      throw new TypeError(`${subject}: picker must be a SpritePicker`);
    }
    this.picker = options?.picker;
    eventize(this);
  }

  /** `true` once {@link dispose} has run. */
  get isDisposed(): boolean {
    return this.#disposed;
  }

  // ---------------------------------------------------------------------------
  // targets and occluders
  // ---------------------------------------------------------------------------

  /**
   * Registers a target and answers a function that unregisters it — once; a later call, or one after
   * {@link dispose}, does nothing. A listener of `OnPickTargetsChanged` that throws at the registration
   * has it taken back — the listeners hear that as a change of its own — and the call throws the error
   * instead of answering a function; several errors as an `AggregateError`, that of the registration
   * first.
   *
   * @throws a `TypeError` or `RangeError` for options it cannot take (see the guide), an `Error` for an
   *   id already registered, for a sprite target on a registry without a picker, and after `dispose()`;
   *   what a listener of `OnPickTargetsChanged` throws at the registration, which is taken back
   */
  register(options: PickTargetOptions): () => void {
    const subject = 'PickRegistry#register()';
    if (this.#disposed) throw new Error(`${subject}: the registry has been disposed`);
    const target = checkTarget(options, subject);
    if (target.sprites !== undefined && this.picker === undefined) {
      throw new Error(`${subject}: a target with sprites needs a registry built with a picker`);
    }
    if (this.#targets.has(target.id)) {
      throw new Error(`${subject}: a target ${describeValue(target.id)} is registered already`);
    }

    this.#targets.set(target.id, target);
    this.#seq.set(target, this.#nextSeq++);
    const entry = this.#entryOf(target.stage);
    entry.targets.push(target);
    entry.targets.sort((a, b) => a.order - b.order || this.#seq.get(a)! - this.#seq.get(b)!);
    for (const object of target.hitObjects) entry.hitObjects.add(object);
    try {
      this.#changed();
    } catch (error) {
      this.#takeBack(subject, error, () => {
        if (this.#disposed || this.#targets.get(target.id) !== target) return false;
        this.#remove(target);
        return true;
      });
    }

    return () => {
      if (this.#targets.get(target.id) === target) this.unregister(target.id);
    };
  }

  /** Takes the target of `id` out; `false` if there was none. */
  unregister(id: string): boolean {
    const target = this.#targets.get(id);
    if (target === undefined) return false;
    this.#remove(target);
    this.#changed();
    return true;
  }

  // takes the target out of the registry and its stage, and lets go of a stage left with nothing
  #remove(target: PickTarget): void {
    this.#targets.delete(target.id);
    this.#seq.delete(target);
    const entry = this.#stages.get(target.stage)!;
    entry.targets.splice(entry.targets.indexOf(target), 1);
    entry.hitObjects.clear();
    for (const other of entry.targets) for (const object of other.hitObjects) entry.hitObjects.add(object);
    this.#dropIfEmpty(target.stage, entry);
  }

  // a stage without targets and occluders is let go of, with its cache and its pool
  #dropIfEmpty(stage: object, entry: StageEntry): void {
    if (entry.targets.length === 0 && entry.occluders.length === 0 && this.#stages.get(stage) === entry) {
      this.#stages.delete(stage);
    }
  }

  // takes back a change a listener of OnPickTargetsChanged threw at — `undo` answers whether there
  // was still something to take back — and lets the listeners hear that, too; throws the error of
  // the change first, those of the way back after it
  #takeBack(subject: string, error: unknown, undo: () => boolean): void {
    const errors: unknown[] = [error];
    if (undo()) {
      try {
        this.#changed();
      } catch (again) {
        errors.push(again);
      }
    }
    throwCollected(errors, `${subject}: more than one error on the way back from a change a listener threw at`);
  }

  /** The target of `id`, `undefined` for none and after {@link dispose}. */
  get(id: string): PickTarget | undefined {
    return this.#targets.get(id);
  }

  /** Every target of `stage`, enabled or not, in focus order; a new array. */
  targets(stage: PickStage): PickTarget[] {
    return this.#stages.get(stage)?.targets.slice() ?? [];
  }

  /** The enabled targets of `stage` sorted by `order`, ties by registration; a new array — for `Tab` and the arrow keys. */
  focusOrder(stage: PickStage): PickTarget[] {
    return this.#stages.get(stage)?.targets.filter((target) => target.enabled()) ?? [];
  }

  /**
   * Registers what hides targets on `stage` — walls, furniture, a whole scene — with their children,
   * and answers a function that takes them out again, once. An object that is not visible, or under a
   * parent that is not, hides nothing, nor does one with `userData.seeThrough === true` or its
   * subtree, nor a `FeatureSprites` mesh. Moving them is not seen: call {@link invalidate}. A listener
   * of `OnPickTargetsChanged` that throws at the registration has it taken back — the listeners hear
   * that as a change of its own — and the call throws the error instead of answering a function;
   * several errors as an `AggregateError`, that of the registration first.
   *
   * @throws a `TypeError` for a stage or objects it cannot take, an `Error` after `dispose()`; what a
   *   listener of `OnPickTargetsChanged` throws at the registration, which is taken back
   */
  registerOccluders(stage: PickStage, objects: readonly Object3D[]): () => void {
    const subject = 'PickRegistry#registerOccluders()';
    if (this.#disposed) throw new Error(`${subject}: the registry has been disposed`);
    checkStage(stage, subject);
    const list = checkObjects(objects, subject, 'objects').slice();
    const entry = this.#entryOf(stage);
    entry.occluders.push(list);
    try {
      this.#changed();
    } catch (error) {
      this.#takeBack(subject, error, () => {
        const i = entry.occluders.indexOf(list);
        if (this.#disposed || i < 0) return false;
        entry.occluders.splice(i, 1);
        this.#dropIfEmpty(stage, entry);
        return true;
      });
    }
    return () => {
      const i = entry.occluders.indexOf(list);
      if (i < 0 || this.#disposed) return;
      entry.occluders.splice(i, 1);
      this.#dropIfEmpty(stage, entry);
      this.#changed();
    };
  }

  /** Makes the next {@link project} compute anew: for a change the registry cannot see, such as occluders that moved. */
  invalidate(): void {
    this.#version++;
  }

  // ---------------------------------------------------------------------------
  // picking
  // ---------------------------------------------------------------------------

  /**
   * The target under `point`: on a stage — the ray, then the tolerance —, or through a
   * `StageDirector` on the top layer that takes the pick. Sprite targets count by their anchors
   * alone here; {@link pickAsync} draws them. `undefined` for nothing, for a stage without a camera,
   * a point outside the view, a view without an area, and after {@link dispose}.
   */
  pick(stage: PickStage | StageDirector, point: PickScreenPoint, view: PickViewSize): PickHit | undefined {
    checkPointAndView(point, view, 'PickRegistry#pick()');
    if (stage instanceof StageDirector) {
      for (const layer of this.#layersOf(stage)) {
        const hit = this.#pickStage(layer, point, view);
        if (hit !== undefined) return hit;
        if (stage.maskOf(layer) === undefined) return undefined;
      }
      return undefined;
    }
    return this.#pickStage(stage, point, view);
  }

  /**
   * {@link pick}, with the sprite targets drawn under the point by the registry's `SpritePicker`: a
   * sprite hit counts at the depth of its target's anchor, behind no occluder, and wins against a
   * ray hit that is not nearer. Without enabled sprite targets on the stage it answers what `pick()`
   * answers, without a draw. A pick in flight when the registry is disposed answers `undefined`.
   */
  async pickAsync(stage: PickStage | StageDirector, point: PickScreenPoint, view: PickViewSize): Promise<PickHit | undefined> {
    checkPointAndView(point, view, 'PickRegistry#pickAsync()');
    if (stage instanceof StageDirector) {
      for (const layer of this.#layersOf(stage)) {
        const hit = await this.#pickStageAsync(layer, point, view);
        if (hit !== undefined) return hit;
        if (this.#disposed || stage.maskOf(layer) === undefined) return undefined;
      }
      return undefined;
    }
    return this.#pickStageAsync(stage, point, view);
  }

  // the layers of the director that take the pick, top down: not frozen, in no running transition,
  // with an enabled target
  #layersOf(director: StageDirector): (StageDirectorLayer & PickStage)[] {
    const layers: (StageDirectorLayer & PickStage)[] = [];
    const stack = director.stack;
    const transitions = director.transitions;
    for (let i = stack.length - 1; i >= 0; i--) {
      const layer = stack[i]!;
      if (!this.#isStage(layer)) continue;
      const entry = this.#stages.get(layer)!;
      if (!entry.targets.some((target) => target.enabled())) continue;
      if (director.isFrozen(layer)) continue;
      if (transitions.some((t) => !t.isOver && (t.to === layer || t.from === layer))) continue;
      layers.push(layer);
    }
    return layers;
  }

  // whether `layer` is a stage of this registry, which took every one of them as a PickStage
  #isStage<T extends object>(layer: T): layer is T & PickStage {
    return this.#stages.has(layer);
  }

  #pickStage(stage: PickStage, point: PickScreenPoint, view: PickViewSize): PickHit | undefined {
    const entry = this.#stages.get(stage);
    const camera = stage.camera;
    if (this.#disposed || entry === undefined || camera === undefined) return undefined;
    try {
      if (!this.#aim(camera, point, view)) return undefined;
      this.#updateOccluders(entry);
      const ray = this.#rayPass(entry);
      if (ray !== undefined) return {target: ray.target, via: 'ray', point: ray.point};
      return this.#tolerancePass(entry, camera, point, view);
    } finally {
      this.#letGoOfCamera();
    }
  }

  async #pickStageAsync(stage: PickStage, point: PickScreenPoint, view: PickViewSize): Promise<PickHit | undefined> {
    const entry = this.#stages.get(stage);
    const picker = this.picker;
    // biome-ignore lint/suspicious/noExplicitAny: FeatureSprites is invariant in its handle type, so only `any` admits a mesh of any kind
    const meshes: FeatureSprites<any>[] = [];
    if (entry !== undefined && picker !== undefined) {
      for (const target of entry.targets) {
        if (target.sprites !== undefined && !meshes.includes(target.sprites) && target.enabled()) meshes.push(target.sprites);
      }
    }
    const camera = stage.camera;
    if (meshes.length === 0 || this.#disposed || camera === undefined) return this.#pickStage(stage, point, view);
    // the ray is aimed anew after the await: nothing of the raycaster is relied on across it
    try {
      if (!this.#aim(camera, point, view)) return this.#pickStage(stage, point, view);

      const found = await picker!.pick(camera, {x: this.#ndc.x, y: this.#ndc.y}, meshes);
      if (this.#disposed) return undefined;

      // the targets, their enabled() and the camera as they are now that the gpu has answered: the ray
      // and the depth of the sprite are measured along one ray, after the draw
      // the entry as it is now, too: while the gpu answered it may have been let go of, or made anew
      const current = this.#stages.get(stage);
      if (current === undefined) return undefined;
      const now = stage.camera;
      if (now === undefined || !this.#aim(now, point, view)) return undefined;
      this.#updateOccluders(current);
      const ray = this.#rayPass(current);
      if (found !== undefined) {
        const target = current.targets.find(
          (t) => t.sprites === found.sprites && (t.sprite === undefined || t.sprite === found.sprite) && t.enabled(),
        );
        if (target !== undefined) {
          const anchor = target.anchor;
          anchor.updateWorldMatrix(true, false);
          const position = new Vector3().setFromMatrixPosition(anchor.matrixWorld);
          const depth = this.#v.copy(position).sub(this.#raycaster.ray.origin).dot(this.#raycaster.ray.direction);
          if (!this.#occluded(current, target, depth) && (ray === undefined || depth <= ray.distance)) {
            return {target, via: 'sprite', point: position, sprite: found};
          }
        }
      }
      if (ray !== undefined) return {target: ray.target, via: 'ray', point: ray.point};
      return this.#tolerancePass(current, now, point, view);
    } finally {
      this.#letGoOfCamera();
    }
  }

  // sets #ndc and the raycaster to the point; false for a point outside the view, a view without an
  // area and a camera the raycaster cannot aim from
  #aim(camera: Camera, point: PickScreenPoint, view: PickViewSize): boolean {
    if (!(view.width > 0 && view.height > 0)) return false;
    if (point.x < 0 || point.x > view.width || point.y < 0 || point.y > view.height) return false;
    this.#ndc.set((point.x / view.width) * 2 - 1, 1 - (point.y / view.height) * 2);
    return this.#aimAtNdc(camera);
  }

  #aimAtNdc(camera: Camera): boolean {
    const kind = camera as {isPerspectiveCamera?: boolean; isOrthographicCamera?: boolean};
    if (kind.isPerspectiveCamera !== true && kind.isOrthographicCamera !== true) return false;
    camera.updateWorldMatrix(true, false);
    // a perspective ray starts at the camera, so what lies before its near plane — drawn nowhere — is
    // left out; an orthographic ray starts on the near plane already
    this.#raycaster.near = kind.isPerspectiveCamera === true ? ((camera as {near?: number}).near ?? 0) : 0;
    this.#raycaster.far = Number.POSITIVE_INFINITY;
    this.#raycaster.setFromCamera(this.#ndc, camera);
    return true;
  }

  // three keeps the camera of the last aim on the raycaster for Sprite#raycast(), and starts out with
  // null there itself; @types/three 0.187 types the field without null
  #letGoOfCamera(): void {
    (this.#raycaster as {camera: Camera | null}).camera = null;
  }

  // the nearest of the hit objects of the enabled targets and the occluders under the aimed ray
  #rayPass(entry: StageEntry): RayHit | undefined {
    let best: RayHit | undefined;
    const hits = this.#hits;
    for (const target of entry.targets) {
      if (target.hitObjects.length === 0 || !target.enabled()) continue;
      for (const object of target.hitObjects) {
        object.updateWorldMatrix(true, true);
        hits.length = 0;
        this.#raycaster.intersectObject(object, true, hits);
        const first = hits[0];
        if (first !== undefined && (best === undefined || first.distance < best.distance)) {
          best = {target, distance: first.distance, point: first.point.clone()};
        }
      }
    }

    hits.length = 0;
    this.#castOccluders(entry, hits);
    for (const hit of hits) {
      if (best !== undefined && hit.distance >= best.distance) break;
      if (entry.hitObjects.has(hit.object) || this.#underHitObject(entry, hit.object)) continue;
      // the visible mesh that holds the anchor of a target is that target
      const owner = entry.targets.find((target) => target.enabled() && isOwnOf(hit.object, target.anchor));
      best = owner !== undefined ? {target: owner, distance: hit.distance, point: hit.point.clone()} : undefined;
      break;
    }
    hits.length = 0;
    return best;
  }

  #tolerancePass(entry: StageEntry, camera: Camera, point: PickScreenPoint, view: PickViewSize): PickHit | undefined {
    const half = this.tolerancePx / 2;
    const candidates: {target: PickTarget; distance: number}[] = [];
    for (const target of entry.targets) {
      if (!target.enabled() || !this.#toScreen(target.anchor, camera, view)) continue;
      const dx = this.#w.x - point.x;
      const dy = this.#w.y - point.y;
      if (Math.abs(dx) > half || Math.abs(dy) > half) continue;
      candidates.push({target, distance: Math.sqrt(dx * dx + dy * dy)});
    }
    candidates.sort((a, b) => a.distance - b.distance);
    for (const {target} of candidates) {
      if (this.#seen(entry, target, camera)) {
        return {target, via: 'tolerance', point: new Vector3().setFromMatrixPosition(target.anchor.matrixWorld)};
      }
    }
    return undefined;
  }

  // writes the anchor's position in CSS px of the view to #w.x/#w.y; false when it
  // lies outside the view or not between the near and the far plane
  #toScreen(anchor: Object3D, camera: Camera, view: PickViewSize): boolean {
    anchor.updateWorldMatrix(true, false);
    camera.updateWorldMatrix(true, false);
    const v = this.#v.setFromMatrixPosition(anchor.matrixWorld).applyMatrix4(camera.matrixWorldInverse);
    if (!inDepth(v.z, camera)) return false;
    v.setFromMatrixPosition(anchor.matrixWorld).project(camera);
    if (v.x < -1 || v.x > 1 || v.y < -1 || v.y > 1) return false;
    this.#w.set(((v.x + 1) / 2) * view.width, ((1 - v.y) / 2) * view.height, 0);
    return true;
  }

  // whether the camera sees the anchor of the target, whose world matrix is up to date
  #seen(entry: StageEntry, target: PickTarget, camera: Camera): boolean {
    const v = this.#v.setFromMatrixPosition(target.anchor.matrixWorld).project(camera);
    this.#ndc.set(v.x, v.y);
    if (!this.#aimAtNdc(camera)) return false;
    const depth = this.#v
      .setFromMatrixPosition(target.anchor.matrixWorld)
      .sub(this.#raycaster.ray.origin)
      .dot(this.#raycaster.ray.direction);
    return !this.#occluded(entry, target, depth);
  }

  // whether an occluder lies on the aimed ray before `depth`, apart from what never hides the target
  #occluded(entry: StageEntry, target: PickTarget, depth: number): boolean {
    this.#raycaster.far = depth * (1 - OCCLUSION_MARGIN);
    const hits = this.#hits;
    hits.length = 0;
    this.#castOccluders(entry, hits);
    this.#raycaster.far = Number.POSITIVE_INFINITY;
    let occluded = false;
    for (const hit of hits) {
      if (entry.hitObjects.has(hit.object) || this.#underHitObject(entry, hit.object)) continue;
      if (isOwnOf(hit.object, target.anchor)) continue;
      occluded = true;
      break;
    }
    hits.length = 0;
    return occluded;
  }

  #underHitObject(entry: StageEntry, object: Object3D): boolean {
    for (let o = object.parent; o !== null; o = o.parent) if (entry.hitObjects.has(o)) return true;
    return false;
  }

  // brings the world matrices of the visible occluders up to date, once per call that tests them:
  // they do not change between the targets of one call
  #updateOccluders(entry: StageEntry): void {
    for (const list of entry.occluders) {
      for (const root of list) if (visibleUp(root)) root.updateWorldMatrix(true, true);
    }
  }

  // the occluders under the aimed ray, nearest first; their world matrices are up to date
  #castOccluders(entry: StageEntry, into: Intersection[]): void {
    for (const list of entry.occluders) {
      for (const root of list) {
        if (!visibleUp(root)) continue;
        this.#castOccluder(root, into);
      }
    }
    into.sort(byDistance);
  }

  #castOccluder(object: Object3D, into: Intersection[]): void {
    if (!object.visible || object.userData['seeThrough'] === true || object instanceof FeatureSprites) return;
    if (object.layers.test(this.#raycaster.layers)) object.raycast(this.#raycaster, into);
    for (const child of object.children) this.#castOccluder(child, into);
  }

  // ---------------------------------------------------------------------------
  // projection, bounds, drags
  // ---------------------------------------------------------------------------

  /**
   * The visible enabled targets of `stage` — inside the view, between near and far, not occluded —
   * with the screen position of their anchors in CSS px, in focus order. Cached: while the camera,
   * its matrices, the view size, the enabled set, the anchors' world positions and the registry are
   * unchanged, the call answers the same array and allocates nothing. A call that computes keeps as
   * many entries as it answers, and builds entries anew where more targets come into view than at the
   * last one that computed. The array and its entries are the registry's and are written anew by the
   * next call that computes: read them before it.
   */
  project(stage: PickStage, view: PickViewSize): readonly ProjectedPickTarget[] {
    checkView(view, 'PickRegistry#project()');
    const entry = this.#stages.get(stage);
    const camera = stage.camera;
    if (this.#disposed || entry === undefined || camera === undefined || !(view.width > 0 && view.height > 0))
      return NO_PROJECTED;
    const cache = entry.cache;
    if (this.#cacheHolds(entry, camera, view)) return cache.result;
    const result = cache.result;
    try {
      this.#updateOccluders(entry);
      result.length = 0;
      const targets = entry.targets;
      for (let i = 0; i < targets.length; i++) {
        const target = targets[i]!;
        if (cache.enabled[i] === 0 || !this.#toScreen(target.anchor, camera, view)) continue;
        const x = this.#w.x;
        const y = this.#w.y;
        if (!this.#seen(entry, target, camera)) continue;
        let slot = cache.pool[result.length];
        if (slot === undefined) {
          slot = {target, x, y};
          cache.pool.push(slot);
        }
        slot.target = target;
        slot.x = x;
        slot.y = y;
        result.push(slot);
      }
    } finally {
      this.#letGoOfCamera();
    }
    // the slots past the result held targets nobody reads, unregistered ones perhaps; a call that
    // computes more targets makes new ones, as it makes what the raycaster makes
    cache.pool.length = result.length;
    return result;
  }

  // compares the key of the cache with the state now, and takes the state as the new key
  #cacheHolds(entry: StageEntry, camera: Camera, view: PickViewSize): boolean {
    const cache = entry.cache;
    const valid = cache.valid;
    // invalid until the key is taken whole: an enabled() that throws halfway leaves no key that holds
    cache.valid = false;
    const targets = entry.targets;
    const known = cache.camera?.deref();
    let holds =
      valid && known === camera && cache.version === this.#version && cache.width === view.width && cache.height === view.height;
    if (!holds || cache.enabled.length !== targets.length) {
      holds = false;
      if (cache.enabled.length !== targets.length) {
        cache.enabled = new Uint8Array(targets.length);
        cache.anchors = new Float64Array(targets.length * 3);
      }
    }

    camera.updateWorldMatrix(true, false);
    const world = camera.matrixWorld.elements;
    const projection = camera.projectionMatrix.elements;
    const matrices = cache.matrices;
    for (let i = 0; i < 16; i++) {
      if (matrices[i] !== world[i]) {
        holds = false;
        matrices[i] = world[i]!;
      }
      if (matrices[16 + i] !== projection[i]) {
        holds = false;
        matrices[16 + i] = projection[i]!;
      }
    }

    const enabled = cache.enabled;
    const anchors = cache.anchors;
    for (let i = 0; i < targets.length; i++) {
      const target = targets[i]!;
      const on = target.enabled() ? 1 : 0;
      if (enabled[i] !== on) {
        holds = false;
        enabled[i] = on;
      }
      const anchor = target.anchor;
      anchor.updateWorldMatrix(true, false);
      const e = anchor.matrixWorld.elements;
      const j = i * 3;
      if (anchors[j] !== e[12] || anchors[j + 1] !== e[13] || anchors[j + 2] !== e[14]) {
        holds = false;
        anchors[j] = e[12]!;
        anchors[j + 1] = e[13]!;
        anchors[j + 2] = e[14]!;
      }
    }

    cache.valid = true;
    // a WeakRef of its own only for another camera: a call under the same camera allocates nothing
    if (known !== camera) cache.camera = new WeakRef(camera);
    cache.version = this.#version;
    cache.width = view.width;
    cache.height = view.height;
    return holds;
  }

  /**
   * The box of the target on the screen in CSS px: the projected corners of the world box of its hit
   * objects that lie in front of the camera, or — without hit objects — the square of
   * {@link tolerancePx} around its anchor. Written into `target` if given. `undefined` for an unknown
   * id, a stage without a camera, a box or an anchor not in front of the camera, and after
   * {@link dispose}. Occlusion is not asked.
   */
  screenBounds(id: string, view: PickViewSize, target?: PickBounds): PickBounds | undefined {
    checkView(view, 'PickRegistry#screenBounds()');
    const pickTarget = this.#targets.get(id);
    const camera = pickTarget?.stage.camera;
    if (pickTarget === undefined || camera === undefined || !(view.width > 0 && view.height > 0)) return undefined;
    const out = target ?? {left: 0, top: 0, width: 0, height: 0};

    if (pickTarget.hitObjects.length === 0) {
      if (!this.#inFront(pickTarget.anchor, camera, view)) return undefined;
      const half = this.tolerancePx / 2;
      out.left = this.#w.x - half;
      out.top = this.#w.y - half;
      out.width = this.tolerancePx;
      out.height = this.tolerancePx;
      return out;
    }

    const box = this.#box.makeEmpty();
    for (const object of pickTarget.hitObjects) {
      object.updateWorldMatrix(true, true);
      box.expandByObject(object);
    }
    if (box.isEmpty()) return undefined;
    camera.updateWorldMatrix(true, false);
    let left = Number.POSITIVE_INFINITY;
    let top = Number.POSITIVE_INFINITY;
    let right = Number.NEGATIVE_INFINITY;
    let bottom = Number.NEGATIVE_INFINITY;
    for (let corner = 0; corner < 8; corner++) {
      this.#v.set(corner & 1 ? box.max.x : box.min.x, corner & 2 ? box.max.y : box.min.y, corner & 4 ? box.max.z : box.min.z);
      if (!inDepth(this.#w.copy(this.#v).applyMatrix4(camera.matrixWorldInverse).z, camera)) continue;
      this.#v.project(camera);
      const x = ((this.#v.x + 1) / 2) * view.width;
      const y = ((1 - this.#v.y) / 2) * view.height;
      left = Math.min(left, x);
      top = Math.min(top, y);
      right = Math.max(right, x);
      bottom = Math.max(bottom, y);
    }
    if (left > right) return undefined;
    out.left = left;
    out.top = top;
    out.width = right - left;
    out.height = bottom - top;
    return out;
  }

  // the anchor in CSS px in #w, wherever on or off the view, as long as it is in front of the camera
  #inFront(anchor: Object3D, camera: Camera, view: PickViewSize): boolean {
    anchor.updateWorldMatrix(true, false);
    camera.updateWorldMatrix(true, false);
    const v = this.#v.setFromMatrixPosition(anchor.matrixWorld);
    if (!inDepth(this.#w.copy(v).applyMatrix4(camera.matrixWorldInverse).z, camera)) return false;
    v.project(camera);
    this.#w.set(((v.x + 1) / 2) * view.width, ((1 - v.y) / 2) * view.height, 0);
    return true;
  }

  /**
   * The point of the world under `point` on the plane through the anchor of the target that faces
   * the camera — the pointer of a drag at the depth of the thing dragged. Written into `target` if
   * given. `undefined` for an unknown id, a stage without a camera, a point outside the view, a ray
   * parallel to the plane or a plane behind the camera, and after {@link dispose}.
   */
  stagePoint(id: string, point: PickScreenPoint, view: PickViewSize, target?: Vector3): Vector3 | undefined {
    checkPointAndView(point, view, 'PickRegistry#stagePoint()');
    const pickTarget = this.#targets.get(id);
    const camera = pickTarget?.stage.camera;
    if (pickTarget === undefined || camera === undefined || !(view.width > 0 && view.height > 0)) return undefined;
    // a drag goes on beyond the edge of the view: no bounds check of the point
    this.#ndc.set((point.x / view.width) * 2 - 1, 1 - (point.y / view.height) * 2);
    try {
      if (!this.#aimAtNdc(camera)) return undefined;
      pickTarget.anchor.updateWorldMatrix(true, false);
      const anchor = this.#v.setFromMatrixPosition(pickTarget.anchor.matrixWorld);
      this.#plane.setFromNormalAndCoplanarPoint(camera.getWorldDirection(this.#w), anchor);
      return this.#raycaster.ray.intersectPlane(this.#plane, target ?? new Vector3()) ?? undefined;
    } finally {
      this.#letGoOfCamera();
    }
  }

  // ---------------------------------------------------------------------------

  /** Forgets every target and occluder and takes its listeners off; every later call answers nothing, `register()` throws. */
  dispose(): void {
    if (this.#disposed) return;
    this.#disposed = true;
    this.#targets.clear();
    this.#seq.clear();
    this.#stages.clear();
    off(this);
  }

  #entryOf(stage: PickStage): StageEntry {
    let entry = this.#stages.get(stage);
    if (entry === undefined) {
      entry = {
        targets: [],
        occluders: [],
        hitObjects: new Set(),
        cache: {
          valid: false,
          camera: undefined,
          matrices: new Float64Array(32),
          width: 0,
          height: 0,
          version: 0,
          enabled: new Uint8Array(0),
          anchors: new Float64Array(0),
          result: [],
          pool: [],
        },
      };
      this.#stages.set(stage, entry);
    }
    return entry;
  }

  #changed(): void {
    this.#version++;
    emitStrict(this, OnPickTargetsChanged, this);
  }
}

// whether `object` belongs to the target of `anchor`: the anchor itself, one of its ancestors — the
// visible mesh that holds it — or one of its descendants — the meshes of a group that is the anchor
function isOwnOf(object: Object3D, anchor: Object3D): boolean {
  for (let o: Object3D | null = anchor; o !== null; o = o.parent) if (o === object) return true;
  for (let o: Object3D | null = object.parent; o !== null; o = o.parent) if (o === anchor) return true;
  return false;
}

// whether a point at `viewZ` in the space of the camera lies between its near and its far plane
function inDepth(viewZ: number, camera: Camera): boolean {
  const range = camera as {near?: number; far?: number};
  const depth = -viewZ;
  return depth > (range.near ?? 0) && (range.far === undefined || depth <= range.far);
}

function visibleUp(object: Object3D): boolean {
  for (let o: Object3D | null = object.parent; o !== null; o = o.parent) if (!o.visible) return false;
  return true;
}

function checkStage(stage: unknown, subject: string): void {
  if (stage === null || typeof stage !== 'object')
    throw new TypeError(`${subject}: stage must be an object, got ${describeValue(stage)}`);
}

function checkObjects(objects: unknown, subject: string, name: string): readonly Object3D[] {
  if (!Array.isArray(objects) || !objects.every(isObject3D)) {
    throw new TypeError(`${subject}: ${name} must be an array of Object3D`);
  }
  return objects;
}

function checkTarget(options: PickTargetOptions, subject: string): PickTarget {
  if (options === null || typeof options !== 'object') throw new TypeError(`${subject}: the options must be an object`);
  const {id, stage, anchor, hitObjects, sprites, sprite, label, order, enabled, draggable} = options;
  if (typeof id !== 'string' || id === '')
    throw new TypeError(`${subject}: id must be a non-empty string, got ${describeValue(id)}`);
  checkStage(stage, subject);
  if (!isObject3D(anchor)) throw new TypeError(`${subject}: anchor must be an Object3D`);
  const objects = hitObjects === undefined ? NO_OBJECTS : Object.freeze(checkObjects(hitObjects, subject, 'hitObjects').slice());
  if (sprites !== undefined && !(sprites instanceof FeatureSprites))
    throw new TypeError(`${subject}: sprites must be a FeatureSprites`);
  if (sprite !== undefined) {
    if (sprites === undefined) throw new TypeError(`${subject}: sprite needs sprites`);
    if (sprite === null || typeof sprite !== 'object')
      throw new TypeError(`${subject}: sprite must be an object, got ${describeValue(sprite)}`);
  }
  if (label !== undefined && typeof label !== 'string')
    throw new TypeError(`${subject}: label must be a string, got ${describeValue(label)}`);
  if (order !== undefined && (typeof order !== 'number' || !Number.isFinite(order))) {
    throw new RangeError(`${subject}: order must be a finite number, got ${describeValue(order)}`);
  }
  if (enabled !== undefined && typeof enabled !== 'function') throw new TypeError(`${subject}: enabled must be a function`);
  if (draggable !== undefined && typeof draggable !== 'function') throw new TypeError(`${subject}: draggable must be a function`);
  return Object.freeze({
    id,
    stage,
    anchor,
    hitObjects: objects,
    sprites,
    sprite,
    label: label ?? id,
    order: order ?? 0,
    enabled: enabled ?? ALWAYS,
    draggable: draggable ?? NEVER,
  });
}

function checkView(view: PickViewSize, subject: string): void {
  if (view === null || typeof view !== 'object')
    throw new TypeError(`${subject}: view must be an object, got ${describeValue(view)}`);
  // one check per name, without a list of the names: project() runs every frame and allocates nothing
  checkSize(view.width, subject, 'view.width');
  checkSize(view.height, subject, 'view.height');
}

function checkSize(value: unknown, subject: string, name: string): void {
  if (typeof value !== 'number' || !(Number.isFinite(value) && value >= 0)) {
    throw new RangeError(`${subject}: ${name} must be a finite number of 0 or more, got ${describeValue(value)}`);
  }
}

function checkPointAndView(point: PickScreenPoint, view: PickViewSize, subject: string): void {
  if (point === null || typeof point !== 'object')
    throw new TypeError(`${subject}: point must be an object, got ${describeValue(point)}`);
  checkCoordinate(point.x, subject, 'point.x');
  checkCoordinate(point.y, subject, 'point.y');
  checkView(view, subject);
}

function checkCoordinate(value: unknown, subject: string, name: string): void {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new RangeError(`${subject}: ${name} must be a finite number, got ${describeValue(value)}`);
  }
}
