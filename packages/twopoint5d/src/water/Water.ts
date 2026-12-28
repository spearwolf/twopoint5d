import {float, getCurrentStack, reflector, setCurrentStack, stack, vec2, vec3, viewportTexture} from 'three/tsl';
import {
  Box3,
  type BufferGeometry,
  type Color,
  Frustum,
  type Intersection,
  Matrix4,
  Mesh,
  MeshBasicNodeMaterial,
  type Node,
  NodeUpdateType,
  Object3D,
  type PerspectiveCamera,
  Plane,
  type Raycaster,
  type RenderTarget,
  Vector2,
  Vector3,
} from 'three/webgpu';
import {assertFinite} from '../utils/assertFinite.js';
import {assertFiniteAtLeast} from '../utils/assertFiniteAtLeast.js';
import {assertPositiveFinite} from '../utils/assertPositiveFinite.js';
import {assertWholeNumber} from '../utils/assertWholeNumber.js';
import {describeThreeValue} from '../utils/describeThreeValue.js';
import {describeValue} from '../utils/describeValue.js';
import {isFiniteNumber} from '../utils/isFiniteNumber.js';
import {isObject3D} from '../utils/isObject3D.js';
import {isRecord} from '../utils/isRecord.js';
import {InFront, WATER_ORDER} from './InFront.js';
import {heightOfWaves, setWaves, WAVE_REACH} from './swell.js';
import {CLEAR_LAKE, type ReadLook, readLook, type WaterLook} from './waterLook.js';
import {
  causticsAt,
  type N,
  splitAtWhite,
  type WaterGraph,
  type WaterUniforms,
  waterColor,
  waterPosition,
  waterUniforms,
} from './waterNodes.js';
import {CELL, waterSheet} from './waterSheet.js';
import {borrowWaterTextures, returnWaterTextures} from './waterTextures.js';

const NEW = 'new Water()';

/** A rectangle on the ground: its middle and its sides along x and z. */
export interface WaterArea {
  readonly x: number;
  readonly z: number;
  /** The side along x. */
  readonly width: number;
  /** The side along z. */
  readonly depth: number;
}

export interface WaterOptions extends Partial<WaterLook> {
  /** The height of the still surface, in units of the scene. */
  readonly level: number;
  /** The rectangle the water keeps to; without one it reaches to the horizon, wherever the camera goes. */
  readonly area?: WaterArea;
  /**
   * The height of the ground at a place, as TSL nodes: `xz` is the x and z of the world. It is read in the vertex and in
   * the fragment stage, up to five times a pixel. Without it the water is `depth` deep everywhere and has no shore.
   */
  readonly groundHeight?: (xz: Node<'vec2'>) => Node<'float'>;
  /** How deep the water is without a `groundHeight`, in units of the scene; 3 metres by default. */
  readonly depth?: number;
  /**
   * The mirror: the scene drawn once more from below, at `scale` times the pixels of the picture along each side, 0.5 by
   * default. `false` leaves it out, and the `sky` colour lies on the water instead.
   */
  readonly mirror?: {readonly scale?: number} | false;
  /** How many of those who `stir()` the water in a frame are drawn, those nearest to the camera first; 8 by default. */
  readonly stirrers?: number;
  /**
   * How many units of the scene a metre has; 1 by default. The waves, the ripples, the foam and the `absorption` are laid
   * out in metres, so this one number fits them to a scene in centimetres or in pixels.
   */
  readonly unitsPerMetre?: number;
  /** How much of the sun reaches the water at a place, 0 to 1: the shadows that lie on it. All of it by default. */
  readonly sunAt?: (xz: Node<'vec2'>) => Node<'float'>;
  /**
   * How a colour of the water is lit, `sunlit` 1 in the sun to 0 in the shade; for a page with a palette or a cel shader
   * of its own. By default the colour times a mix of `shade` and `sunColor`.
   */
  readonly light?: (color: Node<'vec3'>, sunlit: Node<'float'>, position: Node<'vec3'>) => Node<'vec3'>;
  /** The last word on the colour, for a haze of one's own; with it the fog of the scene leaves the water alone. */
  readonly finish?: (color: Node<'vec3'>, position: Node<'vec3'>) => Node<'vec3'>;
}

/** What three hands a node that draws before the draw it is part of. */
interface MirrorFrame {
  readonly renderer: {getDrawingBufferSize(target: Vector2): Vector2; getRenderTarget(): RenderTarget | null};
}

/** The node behind three's `reflector()` that draws the scene from below. */
interface MirrorBase {
  updateBeforeType: string;
  resolutionScale: number;
  updateBefore(frame: MirrorFrame): boolean | undefined;
}

// the sheet of every water that is not disposed: none is drawn into the mirror of another, which could only see it from
// below, and would copy the picture for it
const sheets = new Set<Object3D>();

const over = new Box3();
/** Turns the z of an object, along which a mirror of three.js looks, to the sky. */
const UPWARDS = new Matrix4().makeRotationX(-Math.PI / 2);
const frustum = new Frustum();
const viewProjection = new Matrix4();
const box = new Box3();
const ahead = new Vector3();
const corner = new Vector3();
const size = new Vector2();
const plane = new Plane(new Vector3(0, 1, 0));

/**
 * A lake, a sea to the horizon, a harbour, a flooded street: a level sheet of water that shows its bed bent and tinted by
 * the depth, mirrors the scene, moves in waves and lays foam along its shore. It brings its own textures.
 *
 * The ground rises through the sheet, and that line is the shore. Everything opaque in the scene shows through the water
 * without a `renderOrder` or a layer of its own, because the water is drawn after it.
 *
 * ```ts
 * const water = new Water({level: 0, groundHeight: (xz) => xz.x.mul(-0.2)});
 * water.setSun(new Vector3(-0.4, 1, -0.3));
 * scene.add(water);
 *
 * // in every frame, before the draw
 * water.update(camera, seconds);
 * boat.position.y = water.height(boat.position.x, boat.position.z);
 * ```
 *
 * The water lies in the world, y up, wherever in the scene graph it hangs: a transform on it or on its parents does not
 * move it. It is seen from above, through a `PerspectiveCamera`.
 *
 * It owns its sheet, its material, its textures, the copies of the picture and its mirror. What it is handed — the ground,
 * the objects in front, those left out of the mirror — stays the caller's.
 */
export class Water extends Object3D {
  override readonly type = 'Water';

  /**
   * The ground around as boxes, for a water without an edge: the water is drawn only while a box that reaches below its
   * level is in sight, so an empty set draws none. `undefined`, as it is by default, draws it wherever the plane of the
   * water is in sight. The page fills it and takes out of it; nothing is copied.
   */
  wet: Set<Box3> | undefined;

  readonly #uniforms: WaterUniforms;
  readonly #graph: WaterGraph;
  readonly #sheet: Mesh<BufferGeometry, MeshBasicNodeMaterial>;
  readonly #behind = viewportTexture();
  readonly #mirror: ReturnType<typeof reflector> | undefined;
  readonly #mirrorScale: number;
  readonly #area: Box3 | undefined;
  readonly #metre: number;
  readonly #waves: WaterUniforms['waves'][number]['value'][];
  readonly #inFront = new Map<Object3D, InFront>();
  readonly #unmirrored = new Set<Object3D>();
  /** What the mirror hides while it is drawn. */
  readonly #hidden: Object3D[] = [];
  /** Those who stirred the water since the last update: x, z and strength. */
  readonly #stirs: Vector3[] = [];
  #stirred = 0;
  readonly #eye = new Vector3();
  #windX = 1;
  #windZ = 0;
  #windStrength = 0.5;
  #seconds = 0;
  #swell = 1;
  #ripples = 1;
  /** The factor on the height of the waves: the swell in this wind. */
  #gain = 1;
  #wetInSight = false;
  #disposed = false;

  /**
   * @throws a `TypeError` for options that are no object, a colour that is none, and a `groundHeight`, `sunAt`, `light` or
   *   `finish` that is no function or answers no node; a `RangeError` for a `level` that is not finite, an `area` with a
   *   middle that is not finite or a side that is not positive and finite, a `depth` or `unitsPerMetre` that is not
   *   positive and finite, a `mirror.scale` outside 0 (excluded) to 1, `stirrers` that is no whole number of 0 or more, a
   *   `swell`, `ripples` or `foam` below 0, a `foam` above 0 without a `groundHeight`, a `reflectivity` outside 0 to 1,
   *   and an `absorption` without three finite rates of 0 or more
   */
  constructor(options: WaterOptions) {
    super();
    if (!isRecord(options as unknown)) {
      throw new TypeError(`${NEW}: the options must be an object {level, …}, got ${describeValue(options)}`);
    }
    const {level, area, groundHeight, mirror = {}, stirrers = 8, unitsPerMetre: metre = 1, sunAt, light, finish} = options;
    assertFinite(level, NEW, 'level');
    assertPositiveFinite(metre, NEW, 'unitsPerMetre');
    const depth = assertPositiveFinite(options.depth ?? 3 * metre, NEW, 'depth');
    assertWholeNumber(stirrers, NEW, 'stirrers', 0);
    this.#mirrorScale = readMirror(mirror);
    this.#area = area === undefined ? undefined : readArea(area);
    const xz = vec2(0);
    const place = vec3(0);
    answersNode(groundHeight, 'groundHeight', xz);
    answersNode(sunAt, 'sunAt', xz);
    answersNode(light, 'light', place, float(1), place);
    answersNode(finish, 'finish', place, place);
    const look = readLook(
      {...CLEAR_LAKE, foam: groundHeight === undefined ? 0 : 1, ...defined(options)},
      NEW,
      groundHeight !== undefined,
    );

    this.#metre = metre;
    this.#uniforms = waterUniforms(stirrers);
    this.#waves = this.#uniforms.waves.map(({value}) => value);
    this.#applyLook(look);
    if (this.#area !== undefined) {
      const {min, max} = this.#area;
      this.#uniforms.area.value.set(min.x, min.z, max.x, max.z);
    }

    this.#mirror = this.#mirrorScale > 0 ? this.#makeMirror() : undefined;
    this.#graph = {
      uniforms: this.#uniforms,
      textures: borrowWaterTextures(),
      metre,
      depth,
      hasArea: this.#area !== undefined,
      groundHeight: groundHeight as ((at: N) => N) | undefined,
      sunAt: sunAt as ((at: N) => N) | undefined,
      light: light as ((color: N, sunlit: N, position: N) => N) | undefined,
      finish: finish as ((color: N, position: N) => N) | undefined,
      behind: (uv) => this.#behind.sample(uv),
      mirror: this.#mirror && ((uv) => (this.#mirror as N).sample(uv).rgb),
    };
    const material = new MeshBasicNodeMaterial({fog: finish === undefined});
    material.name = 'Water';
    material.positionNode = waterPosition(this.#graph);
    const {color, emissive} = splitAtWhite(waterColor(this.#graph));
    material.colorNode = color;
    // three reads the emission of every node material; its types name it on the lit ones alone
    (material as {emissiveNode?: N}).emissiveNode = emissive;

    this.#sheet = new Mesh(waterSheet(metre), material);
    // update() tells whether it is in sight, and where it lies
    this.#sheet.frustumCulled = false;
    this.#sheet.visible = false;
    this.#sheet.matrixAutoUpdate = this.#sheet.matrixWorldAutoUpdate = false;
    this.#sheet.raycast = () => {};
    this.add(this.#sheet);
    if (this.#mirror !== undefined) this.#sheet.add(this.#mirror.target);
    sheets.add(this.#sheet);
    this.level = level;
  }

  /** The height of the still surface, in units of the scene; write it to let the water rise or fall. A number that is not finite throws. */
  get level(): number {
    return this.#uniforms.level.value;
  }

  set level(level: number) {
    this.#uniforms.level.value = assertFinite(level, 'Water', 'level');
    // seen from above, a higher water lies in front of a lower one: drawn after it, it shows it through itself
    this.#sheet.renderOrder = WATER_ORDER + level / this.#metre;
    this.#layDown();
  }

  /** Whether the last {@link update} found the water in sight; what is not costs neither a copy of the picture nor a mirror. */
  get inSight(): boolean {
    return this.#sheet.visible;
  }

  /**
   * Changes the look while the water lies in the scene — a storm, a dusk, a spill —, without a new shader. What is left
   * out stays as it is.
   *
   * @throws as the constructor does for the same options; the look stays as it was
   */
  setLook(look: Partial<WaterLook>): void {
    if (!isRecord(look as unknown)) {
      throw new TypeError(`Water#setLook(): the look must be an object, got ${describeValue(look)}`);
    }
    this.#applyLook(readLook(look, 'Water#setLook()', this.#graph.groundHeight !== undefined));
  }

  /**
   * Where the sun stands, as a vector towards it: its sparks on the water. A sun below the horizon has none. By default
   * `normalize(−0.4, 1, −0.3)`, the light of `GroundShadowMap`.
   *
   * @throws a `TypeError` for what is no three.js `Vector3`; a `RangeError` for one that holds a number that is not finite
   *   or has a length of 0. The sun stays as it was
   */
  setSun(towardsSun: Vector3): void {
    if ((towardsSun as {isVector3?: unknown} | null | undefined)?.isVector3 !== true) {
      throw new TypeError(`Water#setSun(): towardsSun must be a three.js Vector3, got ${describeValue(towardsSun)}`);
    }
    const length = towardsSun.length();
    if (!(length > 0 && Number.isFinite(length))) {
      throw new RangeError(
        `Water#setSun(): towardsSun must hold finite numbers and have a length above 0, got ${describeValue(towardsSun.toArray())}`,
      );
    }
    this.#uniforms.sun.value.copy(towardsSun).divideScalar(length);
  }

  /**
   * Which way the wind blows, as x and z of any length, and how strongly, 0 a calm to 1 a storm: the waves run with it and
   * grow with it, and it drives the ripples along. By default `(1, 0, 0.5)`. The strength may change in every frame; a
   * wind that turns while the water is in sight turns the waves about the origin of the world.
   *
   * @throws a `RangeError` for a number that is not finite, a direction of length 0 and a strength outside 0 to 1. The
   *   wind stays as it was
   */
  setWind(x: number, z: number, strength: number): void {
    const length = Math.hypot(x, z);
    if (!(length > 0 && length < Number.POSITIVE_INFINITY)) {
      throw new RangeError(
        `Water#setWind(): x and z must be finite numbers and not both 0, got ${describeValue(x)} and ${describeValue(z)}`,
      );
    }
    if (!isFiniteNumber(strength) || strength < 0 || strength > 1) {
      throw new RangeError(`Water#setWind(): strength must be a finite number from 0 to 1, got ${describeValue(strength)}`);
    }
    this.#windX = x / length;
    this.#windZ = z / length;
    this.#windStrength = strength;
    this.#rouse();
  }

  /**
   * Draws `object`, and all that is hung into it, after the water, so that no ghost of it is bent into the water beside its
   * outline. It is for what stands before the water as the camera sees it: a figure on the shore, a railing, a quay. The
   * parts of it that lie under water no longer show. Its opaque meshes get a higher `renderOrder`. An object named already
   * stays as it is; once disposed nothing happens.
   *
   * @param object stays the caller's
   * @throws a `TypeError` for what is no `Object3D`; an `Error` for the water itself and an object that holds it
   */
  inFront(object: Object3D): void {
    this.#refuse(object, 'Water#inFront()');
    if (this.#disposed || this.#inFront.has(object)) return;
    this.#inFront.set(object, new InFront(object));
  }

  /**
   * Leaves `object`, with all it holds, out of the mirror, which draws everything else a second time: for a field of grass
   * nobody would miss in the lake. Once disposed, and without a mirror, it changes nothing.
   *
   * @param object stays the caller's
   * @throws a `TypeError` for what is no `Object3D`; an `Error` for the water itself and an object that holds it
   */
  unmirrored(object: Object3D): void {
    this.#refuse(object, 'Water#unmirrored()');
    if (!this.#disposed) this.#unmirrored.add(object);
  }

  /** Takes back {@link inFront} and {@link unmirrored}: `object` gets its drawing order back and is mirrored again. An object named in neither does nothing. */
  forget(object: Object3D): void {
    this.#inFront.get(object)?.release();
    this.#inFront.delete(object);
    this.#unmirrored.delete(object);
  }

  /**
   * Sends rings out from a place in the world, and foam with a strong one: a wader, a keel, a drop, a splash whose strength
   * the page lets fade. It holds for the next {@link update} alone, so call it before that in every frame. Of more than
   * `stirrers` places those nearest to the camera are drawn.
   *
   * @param strength 0 nothing to 1 a wild splash
   * @throws a `RangeError` for a number that is not finite and a strength below 0
   */
  stir(x: number, z: number, strength: number): void {
    assertFinite(x, 'Water#stir()', 'x');
    assertFinite(z, 'Water#stir()', 'z');
    assertFiniteAtLeast(strength, 'Water#stir()', 'strength', 0);
    if (strength === 0 || this.#uniforms.stirs === undefined) return;
    const at = this.#stirred++;
    if (at === this.#stirs.length) this.#stirs.push(new Vector3());
    this.#stirs[at]!.set(x, z, strength);
  }

  /**
   * Moves the water on: the waves to the time `seconds`, the sheet along with the camera. It also tells whether any of it
   * is in sight, and draws none otherwise. Call it once per frame, after the camera has moved and before the draw; for a
   * second view of the scene, once more with its camera before that is drawn. Once disposed it does nothing.
   *
   * @throws a `TypeError` for a camera that is no `PerspectiveCamera`; a `RangeError` for seconds that are not finite
   */
  update(camera: PerspectiveCamera, seconds: number): void {
    if ((camera as {isPerspectiveCamera?: unknown} | null | undefined)?.isPerspectiveCamera !== true) {
      throw new TypeError(
        `Water#update(): the camera must be a three.js PerspectiveCamera, got ${describeThreeValue(camera, 'isObject3D')}`,
      );
    }
    assertFinite(seconds, 'Water#update()', 'seconds');
    if (this.#disposed) return;
    const u = this.#uniforms;
    setWaves(this.#waves, this.#windX, this.#windZ, seconds, this.#gain, this.#metre);
    const passed = (seconds - this.#seconds) * 2 * this.#windStrength;
    u.drift.value.x += this.#windX * passed;
    u.drift.value.y += this.#windZ * passed;
    u.seconds.value = this.#seconds = seconds;

    camera.updateWorldMatrix(true, false);
    this.#eye.setFromMatrixPosition(camera.matrixWorld);
    this.#layDown();
    this.#takeStirs();
    this.#sheet.layers.mask = this.layers.mask;
    this.#sheet.visible = this.#isInSight(camera);
  }

  /**
   * The height of the surface at a place, as it stands after the last {@link update}: the level and the waves that are
   * drawn. It answers for open water and knows nothing of the shore, where the drawn waves die down, nor of the `area`.
   *
   * @throws a `RangeError` for a number that is not finite
   */
  height(x: number, z: number): number {
    assertFinite(x, 'Water#height()', 'x');
    assertFinite(z, 'Water#height()', 'z');
    const {x: eyeX, y: eyeY, z: eyeZ} = this.#eye;
    const level = this.level;
    const away = Math.sqrt((x - eyeX) ** 2 + (level - eyeY) ** 2 + (z - eyeZ) ** 2);
    return level + heightOfWaves(this.#waves, x, z, away / this.#metre);
  }

  /**
   * The net of light the waves gather under water, for the material of the ground, a hull or a rock: 0 above the level and
   * outside the `area`, up to 1 on a thread of the net, fading with the depth. Add it to the colour, times the colour of
   * the sun. Once the water is disposed it answers 0, and still reads the textures: take it out of the material then.
   *
   * @param position a point of the world, as a rule `positionWorld`
   * @throws a `TypeError` for what is no TSL node; an `Error` once disposed
   */
  causticsNode(position: Node<'vec3'>): Node<'float'> {
    if (this.#disposed) throw new Error('Water#causticsNode(): the water is disposed');
    if (!isNode(position)) {
      throw new TypeError(`Water#causticsNode(): position must be a TSL node, got ${describeThreeValue(position, 'isNode')}`);
    }
    return causticsAt(this.#graph, position);
  }

  /** A ray meets the still surface from above, inside the `area`: a click on the water answers its place, waves left aside. */
  override raycast(raycaster: Raycaster, intersects: Intersection[]): void {
    const {ray, near, far} = raycaster;
    if (this.#disposed || ray.direction.y >= 0) return;
    plane.constant = -this.level;
    const point = ray.intersectPlane(plane, new Vector3());
    if (point === null) return;
    const distance = ray.origin.distanceTo(point);
    if (distance < near || distance > far) return;
    if (this.#area !== undefined && !this.#area.containsPoint(point.clone().setY(0))) return;
    intersects.push({distance, point, object: this});
  }

  /**
   * Releases the sheet, its material, the copies of the picture and the mirror, and the textures with the last water; gives
   * the objects of {@link inFront} their drawing order back and leaves the scene. A second call does nothing.
   */
  override dispose(): void {
    if (this.#disposed) return;
    this.#disposed = true;
    // what still reads the net of light finds none
    this.#uniforms.lit.value = 0;
    super.dispose();
    this.removeFromParent();
    this.#sheet.visible = false;
    sheets.delete(this.#sheet);
    for (const inFront of this.#inFront.values()) inFront.release();
    this.#inFront.clear();
    this.#unmirrored.clear();
    this.#sheet.geometry.dispose();
    this.#sheet.material.dispose();
    this.#mirror?.dispose();
    this.#behind.dispose();
    returnWaterTextures();
  }

  #applyLook(look: ReadLook): void {
    const u = this.#uniforms;
    for (const name of ['shallow', 'deep', 'sky', 'foamColor', 'sunColor', 'shade'] as const) {
      const color = look[name] as Color | undefined;
      if (color !== undefined) u[name].value.copy(color);
    }
    if (look.absorption !== undefined) u.absorption.value.fromArray(look.absorption);
    if (look.reflectivity !== undefined) u.reflectivity.value = look.reflectivity;
    if (look.foam !== undefined) u.foam.value = look.foam;
    this.#swell = look.swell ?? this.#swell;
    this.#ripples = look.ripples ?? this.#ripples;
    this.#rouse();
  }

  /** What the wind makes of the swell and the ripples of the look; one of 0.5 leaves them as they are. */
  #rouse(): void {
    const u = this.#uniforms;
    this.#gain = this.#swell * (0.25 + 1.5 * this.#windStrength);
    // kept above 0, since the shader divides by it
    u.reach.value = Math.max(WAVE_REACH * this.#gain, 1e-3) * this.#metre;
    u.ripples.value = this.#ripples * (0.4 + 1.2 * this.#windStrength);
  }

  #refuse(object: unknown, subject: string): void {
    if (!isObject3D(object))
      throw new TypeError(`${subject}: the object must be a three.js Object3D, got ${describeValue(object)}`);
    for (let holder: Object3D | null = this; holder !== null; holder = holder.parent) {
      if (holder === object) {
        throw new Error(
          `${subject}: the object must not be the water itself or hold it, got ${describeThreeValue(object, 'isObject3D')}`,
        );
      }
    }
  }

  /** Lays the sheet out around the eye, on the grid of its cells, or the waves would jitter between its vertices. */
  #layDown(): void {
    const cell = CELL * this.#metre;
    const {matrixWorld} = this.#sheet;
    matrixWorld.makeTranslation(Math.round(this.#eye.x / cell) * cell, this.level, Math.round(this.#eye.z / cell) * cell);
    if (this.#mirror !== undefined) {
      // the mirror looks up
      this.#mirror.target.matrixWorld.copy(UPWARDS).copyPosition(matrixWorld);
    }
  }

  /** Hands the shader the places stirred since the last update, those nearest to the eye where there are too many. */
  #takeStirs(): void {
    const drawn = this.#uniforms.stirs?.array as Vector3[] | undefined;
    if (drawn === undefined) return;
    const {x, z} = this.#eye;
    const stirs = this.#stirs;
    let count = this.#stirred;
    // the farthest go until the rest fits
    for (; count > drawn.length; count--) {
      let farthest = 0;
      let most = -1;
      for (let i = 0; i < count; i++) {
        const away = (stirs[i]!.x - x) ** 2 + (stirs[i]!.y - z) ** 2;
        if (away <= most) continue;
        most = away;
        farthest = i;
      }
      const gone = stirs[farthest]!;
      stirs[farthest] = stirs[count - 1]!;
      stirs[count - 1] = gone;
    }
    for (let i = 0; i < count; i++) drawn[i]!.copy(stirs[i]!);
    this.#uniforms.stirred.value = count;
    this.#stirred = 0;
  }

  #isInSight(camera: PerspectiveCamera): boolean {
    // the waves and the way the edge creeps up a shore
    const reach = this.#uniforms.reach.value + 0.05 * this.#metre;
    const level = this.level;
    // from below there is nothing to see
    if (this.#eye.y < level - reach) return false;
    viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(viewProjection, camera.coordinateSystem, camera.reversedDepth);
    if (this.#area !== undefined) box.copy(this.#area);
    box.min.y = level - reach;
    box.max.y = level + reach;
    if (this.#area !== undefined && !frustum.intersectsBox(box)) return false;
    if (this.wet === undefined) return this.#area !== undefined || this.#looksDownTo(box.max.y, camera);
    this.#wetInSight = false;
    this.wet.forEach(this.#lookAt);
    return this.#wetInSight;
  }

  /** Whether a corner of the picture sees below a height before the far plane: a box around the eye would always be in sight. */
  #looksDownTo(height: number, camera: PerspectiveCamera): boolean {
    const fall = this.#eye.y - height;
    if (fall <= 0) return true;
    camera.getWorldDirection(ahead);
    for (let i = 0; i < 4; i++) {
      corner
        .set(i & 1 ? 1 : -1, i & 2 ? 1 : -1, 0.5)
        .unproject(camera)
        .sub(this.#eye);
      if ((-corner.y / corner.dot(ahead)) * camera.far >= fall) return true;
    }
    return false;
  }

  /** Whether the water over a box of the ground is in sight; `box` holds the height of the waves. */
  readonly #lookAt = (ground: Box3): void => {
    if (this.#wetInSight || ground.min.y >= box.max.y) return;
    if (this.#area !== undefined && !overlaps(ground, this.#area)) return;
    over.copy(ground);
    over.min.y = box.min.y;
    over.max.y = box.max.y;
    this.#wetInSight = frustum.intersectsBox(over);
  };

  #makeMirror(): ReturnType<typeof reflector> {
    const mirror = reflector({resolutionScale: this.#mirrorScale, bounces: false});
    mirror.target.matrixAutoUpdate = mirror.target.matrixWorldAutoUpdate = false;
    const base = mirror.reflector as unknown as MirrorBase;
    // once per draw of the scene: three draws a mirror without bounces once per tick of its own loop, which stands still
    // while a `Display` is paused, and a picture drawn then would show the mirror of another
    base.updateBeforeType = NodeUpdateType.RENDER;
    const draw = base.updateBefore.bind(base);
    base.updateBefore = (frame) => {
      // three takes the size from the canvas; the picture drawn may be smaller
      const {renderer} = frame;
      renderer.getDrawingBufferSize(size);
      const target = renderer.getRenderTarget();
      const share = target === null ? 1 : Math.max(target.width / size.x, target.height / size.y);
      base.resolutionScale = Math.max(this.#mirrorScale * share, 1 / size.x, 1 / size.y);
      // three has listed what the outer picture shows by now, so the flag reaches the mirror alone
      this.#unmirrored.forEach(this.#hide);
      sheets.forEach(this.#hide);
      try {
        return draw(frame);
      } finally {
        for (const object of this.#hidden) object.visible = true;
        this.#hidden.length = 0;
      }
    };
    return mirror;
  }

  readonly #hide = (object: Object3D): void => {
    if (!object.visible) return;
    object.visible = false;
    this.#hidden.push(object);
  };
}

const isNode = (value: unknown): boolean => (value as {isNode?: unknown} | null | undefined)?.isNode === true;

const overlaps = (a: Box3, b: Box3): boolean =>
  a.min.x <= b.max.x && a.max.x >= b.min.x && a.min.z <= b.max.z && a.max.z >= b.min.z;

/** The options without those set to `undefined`, which would cover a default. */
const defined = (options: WaterOptions): WaterOptions =>
  Object.fromEntries(Object.entries(options).filter(([, value]) => value !== undefined)) as unknown as WaterOptions;

/** The scale of the mirror, 0 for none. */
function readMirror(mirror: unknown): number {
  if (mirror === false) return 0;
  if (!isRecord(mirror)) throw new TypeError(`${NEW}: mirror must be an object {scale} or false, got ${describeValue(mirror)}`);
  const {scale = 0.5} = mirror;
  if (!isFiniteNumber(scale) || scale <= 0 || scale > 1) {
    throw new RangeError(`${NEW}: mirror.scale must be a finite number above 0 and of 1 or less, got ${describeValue(scale)}`);
  }
  return scale;
}

function readArea(area: unknown): Box3 {
  if (!isRecord(area)) throw new TypeError(`${NEW}: area must be an object {x, z, width, depth}, got ${describeValue(area)}`);
  const x = assertFinite(area['x'], NEW, 'area.x');
  const z = assertFinite(area['z'], NEW, 'area.z');
  const width = assertPositiveFinite(area['width'], NEW, 'area.width');
  const depth = assertPositiveFinite(area['depth'], NEW, 'area.depth');
  return new Box3(new Vector3(x - width / 2, 0, z - depth / 2), new Vector3(x + width / 2, 0, z + depth / 2));
}

/**
 * Refuses an option that is no function or answers no node. It is called once on a stack of its own, as it is while a
 * shader is built, because three.js logs what fails there and draws on without the material.
 */
function answersNode(option: unknown, name: string, ...args: unknown[]): void {
  if (option === undefined) return;
  if (typeof option !== 'function') throw new TypeError(`${NEW}: ${name} must be a function, got ${describeValue(option)}`);
  const before = getCurrentStack();
  setCurrentStack(stack());
  let answer: unknown;
  try {
    answer = option(...args);
  } finally {
    setCurrentStack(before);
  }
  if (!isNode(answer)) throw new TypeError(`${NEW}: ${name} must answer a TSL node, got ${describeValue(answer)}`);
}
