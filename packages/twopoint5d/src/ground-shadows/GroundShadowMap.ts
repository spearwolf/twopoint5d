import {mix, mul, sub, uniform} from 'three/tsl';
import {
  type Camera,
  Color,
  DoubleSide,
  Matrix4,
  Mesh,
  MeshBasicNodeMaterial,
  type Node,
  Scene,
  Sphere,
  Vector2,
  Vector3,
  type WebGPURenderer,
} from 'three/webgpu';
import {ImpostorField} from '../fields/ImpostorField.js';
import {assertPositiveFinite} from '../utils/assertPositiveFinite.js';
import {describeThreeValue} from '../utils/describeThreeValue.js';
import {describeValue} from '../utils/describeValue.js';
import {isNode} from '../utils/isNode.js';
import {isPowerOf2} from '../utils/isPowerOf2.js';
import {isRecord} from '../utils/isRecord.js';
import {isTargetRenderer} from '../utils/isTargetRenderer.js';
import {readTowardsSun} from '../utils/readTowardsSun.js';
import {SUMMER_SUN} from '../utils/summerDay.js';
import {unfilledInternal} from '../utils/unfilledInternal.js';
import {FieldMirror, type FieldMirrorHost, NEAR_LAYER, REST_LAYER} from './FieldMirror.js';
import {BLEND_BY_MAX, nearHalfFor, READ_ALONE, ShadeMap} from './ShadeMap.js';

const NEW = 'new GroundShadowMap()';
const ADD = 'GroundShadowMap#add()';
const ADD_MESH = 'GroundShadowMap#addMesh()';
const SET_SUN = 'GroundShadowMap#setSun()';
const UPDATE = 'GroundShadowMap#update()';
const SHADE_AT = 'GroundShadowMap#shadeAt()';
const SHADE_AT_POINT = 'GroundShadowMap#shadeAtPoint()';

const MIN_MAP_SIZE = 256;
const MAX_MAP_SIZE = 8192;

/** A pending map is drawn once this many milliseconds have passed since its last draw. */
const PENDING_DELAY = 250;

/**
 * How much farther than three.js assumes a mesh laid flat reaches out of its middle, at most: three.js scales a bounding
 * sphere by the longest axis of the matrix, and the flatten stretches between the axes.
 */
const FLAT_REACH = Math.sqrt(3);

/** A mesh in the scene of the map, with a sphere of its own for three.js to cull it by. */
type Proxy = Mesh & {boundingSphere: Sphere};

// the sphere of a proxy where it lies on the ground, while #redrawAround() asks the maps about it
const shadow = new Sphere();

export interface GroundShadowMapOptions {
  /** Texels along each side of every map: a power of two from 256 to 8192; 2048 by default. */
  readonly mapSize?: number;
  /** The least half of the side of the near map, in units of the scene. */
  readonly nearHalf: number;
  /** Half the side of the middle map, around the camera; not below nearHalf. */
  readonly middleHalf: number;
  /** Half the side of the far map: about the origin, or around the camera with `endless`; not below middleHalf. */
  readonly farHalf: number;
  /** The far map follows the camera, for a field planted square by square; false by default. */
  readonly endless?: boolean;
  /**
   * The height of the ground at a place of the world, for a ground that is not the plane y = 0: read the map
   * with `shadeAtPoint()` then. `update()` asks it for the place under the camera and, without `endless`, for
   * the origin; it must answer a finite number at both.
   */
  readonly heightAt?: (x: number, z: number) => number;
}

/** What `GroundShadowMap#update()` calls on its renderer: a `WebGPURenderer` has it all. */
export type GroundShadowRenderer = Pick<
  WebGPURenderer,
  'getRenderTarget' | 'setRenderTarget' | 'getClearColor' | 'getClearAlpha' | 'setClearColor' | 'clear' | 'render'
>;

/**
 * The bridge from `groundShade()` to the state of a map, filled by `GroundShadowMap`'s `static` block.
 *
 * @internal
 */
export const GroundShadowMapInternals: {
  /** Whether the map was given a `heightAt`. */
  onHills(map: GroundShadowMap): boolean;
} = {
  onHills: unfilledInternal('GroundShadowMapInternals.onHills()'),
};

/**
 * The shadows on the ground — the plane y = 0 of the world, or hills — in three maps seen from straight above,
 * 1 in shadow and 0 in the sun: the near map around the camera, as wide as the camera is high and at
 * least `nearHalf`, with four samples a pixel; the middle map of `middleHalf` around the camera; the far
 * map of `farHalf` about the origin, or around the camera with `endless`. The near and middle maps fade
 * out over 0.7 → 0.95 of their half into the next map out, the far map into the sun over its outer 5 %.
 *
 * On a ground that is not flat, give the map the height of the ground, `heightAt`, and read it with the
 * whole position, `shadeAtPoint()`: every shadow starts at the foot of its caster and follows the slope it
 * falls on.
 *
 * ```ts
 * const shadows = new GroundShadowMap({nearHalf: 48, middleHalf: 210, farHalf: 720, endless: true, heightAt});
 * shadows.setSun(sun.position); // towards the sun
 * shadows.add(trees); // an ImpostorField, planted at the heights of the ground
 * shadows.addMesh(pylon); // a mesh of one's own
 * ground.colorNode = mix(lit, shade, shadows.shadeAtPoint(positionWorld));
 *
 * // every frame, after the update() of the fields and before the scene is drawn
 * shadows.update(camera, renderer);
 * ```
 *
 * The objects of an added `ImpostorField` cast as the light sees their impostors, kept in step by the
 * field's change events; meshes of one's own cast flattened onto the ground along the sun. `update()`
 * draws a map only when what it shows changed or moves: the sun, an object or a mesh, or its place,
 * which follows the camera on the map's texel grid. A figure that walks beside the camera costs the near
 * map in every frame, the wider ones only as the camera goes on. The map owns its targets, the sprites
 * that mirror its fields and the proxies of its meshes; a field, its sheets, a mesh, its geometry and its
 * material stay the caller's.
 */
export class GroundShadowMap {
  readonly #nearHalf: number;
  readonly #middleHalf: number;
  readonly #farHalf: number;
  readonly #endless: boolean;
  readonly #heightAt: ((x: number, z: number) => number) | undefined;
  readonly #far: ShadeMap;
  readonly #middle: ShadeMap;
  readonly #near: ShadeMap;
  /** Far, middle, near: the order of the draws. */
  readonly #maps: readonly ShadeMap[];
  readonly #scene = new Scene();
  /** 1 while the middle map is wider than the near map, 0 once the near map covers it. */
  readonly #middleInUse = uniform(1);
  readonly #towardsSun = SUMMER_SUN.clone();
  /** How far along x and z a point shifts, per unit of its height, as it is laid onto y = 0 along the sun; 0 while the sun is down. */
  readonly #sunShift = new Vector2();
  /** The shift the maps are drawn with, which their readers take: `update()` writes it, so that both change together. */
  readonly #shift = uniform(new Vector2());
  /** What `#follow()` last worked with: the camera, the heights of the ground under it and at the origin, the shift. */
  readonly #followed = new Float64Array(7).fill(Number.NaN);
  /** Lays a point onto the plane y = 0 along the sun. */
  readonly #flatten = new Matrix4();
  readonly #proxyMaterial = new MeshBasicNodeMaterial({color: 0xffffff, side: DoubleSide, ...BLEND_BY_MAX});
  readonly #proxyOf = new Map<Mesh, Proxy>();
  // dense, side by side: update() walks arrays, not the map
  readonly #meshes: Mesh[] = [];
  readonly #proxies: Proxy[] = [];
  readonly #mirrorOf = new Map<ImpostorField<never, object>, FieldMirror>();
  readonly #mirrors: FieldMirror[] = [];
  readonly #host: FieldMirrorHost;
  readonly #cameraAt = new Vector3();
  readonly #matrix = new Matrix4();
  readonly #clearColor = new Color();
  #disposed = false;

  static {
    GroundShadowMapInternals.onHills = (map) => map.#heightAt !== undefined;
  }

  /**
   * @throws a `TypeError` for options that are no object, an `endless` that is no boolean and a `heightAt`
   *   that is no function; a `RangeError` for a `mapSize` that is no power of two from 256 to 8192, a half
   *   that is no finite number above 0, a `nearHalf` larger than `middleHalf` and a `middleHalf` larger
   *   than `farHalf`
   */
  constructor(options: GroundShadowMapOptions) {
    if (!isRecord(options as unknown)) {
      throw new TypeError(`${NEW}: the options must be an object {nearHalf, middleHalf, farHalf}, got ${describeValue(options)}`);
    }
    const {mapSize = 2048, nearHalf, middleHalf, farHalf, endless = false, heightAt} = options;
    if (typeof mapSize !== 'number' || !isPowerOf2(mapSize) || mapSize < MIN_MAP_SIZE || mapSize > MAX_MAP_SIZE) {
      throw new RangeError(
        `${NEW}: mapSize must be a power of two from ${MIN_MAP_SIZE} to ${MAX_MAP_SIZE}, got ${describeValue(mapSize)}`,
      );
    }
    assertPositiveFinite(nearHalf, NEW, 'nearHalf');
    assertPositiveFinite(middleHalf, NEW, 'middleHalf');
    assertPositiveFinite(farHalf, NEW, 'farHalf');
    if (nearHalf > middleHalf) {
      throw new RangeError(`${NEW}: nearHalf must not be larger than middleHalf, got ${nearHalf} and ${middleHalf}`);
    }
    if (middleHalf > farHalf) {
      throw new RangeError(`${NEW}: middleHalf must not be larger than farHalf, got ${middleHalf} and ${farHalf}`);
    }
    if (typeof endless !== 'boolean') {
      throw new TypeError(`${NEW}: endless must be true or false, got ${describeValue(endless)}`);
    }
    if (heightAt !== undefined && typeof heightAt !== 'function') {
      throw new TypeError(`${NEW}: heightAt must be a function, got ${describeValue(heightAt)}`);
    }
    this.#nearHalf = nearHalf;
    this.#middleHalf = middleHalf;
    this.#farHalf = farHalf;
    this.#endless = endless;
    this.#heightAt = heightAt;
    this.#far = new ShadeMap(mapSize, farHalf, 0);
    this.#middle = new ShadeMap(mapSize, middleHalf, 0);
    this.#near = new ShadeMap(mapSize, nearHalf, 4);
    this.#maps = [this.#far, this.#middle, this.#near];
    this.#near.camera.layers.set(NEAR_LAYER);
    this.#middle.camera.layers.set(REST_LAYER);
    this.#far.camera.layers.set(REST_LAYER);
    this.#setFlatten();
    const map = this;
    this.#host = {
      changedAt: (x, z, reach, throttled) => this.#changedAt(x, z, reach, throttled),
      changedEverywhere: (nearOnly) => this.#changedEverywhere(nearOnly),
      get sunSlope() {
        const {x, y, z} = map.#towardsSun;
        return y > 0 ? Math.hypot(x, z) / y : Number.NaN;
      },
      onHills: heightAt !== undefined,
      sunShift: this.#sunShift,
      fieldDisposed: (field) => this.remove(field),
    };
  }

  /** Whether {@link dispose} has been called. */
  get isDisposed(): boolean {
    return this.#disposed;
  }

  /**
   * Casts the objects of `field` into every map from the next `update()` on, as the light sees their
   * impostors — near ones included —, and keeps them in step through the field's change events: a
   * plant, a free, a move or a hide draws every map that sees the object at once; a written attribute —
   * a dissolve — the near map at once and the middle and far maps at most four times a second. The near
   * map sways with the field's `wave` or `bendByWind`; the middle and far maps show the trees at rest. Uniforms set
   * through the field's and a species' `setUniform()` are followed. A field disposed leaves the map.
   * Adding a field added does nothing.
   *
   * @param field stays the caller's, with its sheets
   * @throws a `TypeError` for what is no `ImpostorField`; an `Error` once disposed
   */
  add(field: ImpostorField<never, object>): void {
    if (this.#disposed) throw new Error(`${ADD}: the map is disposed`);
    if (!(field instanceof ImpostorField)) {
      throw new TypeError(`${ADD}: the field must be an ImpostorField, got ${describeThreeValue(field, 'isObject3D')}`);
    }
    if (this.#mirrorOf.has(field)) return;
    const mirror = new FieldMirror(field, this.#host);
    mirror.setSun(this.#towardsSun);
    this.#mirrorOf.set(field, mirror);
    this.#mirrors.push(mirror);
    this.#scene.add(mirror.group);
    this.#changedEverywhere(false);
  }

  /** Takes the objects of `field` out of every map; a field not added does nothing, and once disposed neither does anything else. */
  remove(field: ImpostorField<never, object>): void {
    const mirror = this.#mirrorOf.get(field);
    if (mirror === undefined) return;
    this.#mirrorOf.delete(field);
    this.#mirrors.splice(this.#mirrors.indexOf(mirror), 1);
    mirror.dispose();
    this.#changedEverywhere(false);
  }

  /**
   * Casts the shadow of `mesh` from the next `update()` on, flattened onto the ground along the sun at the
   * mesh's world matrix, whatever its `visible`. Adding a mesh added does nothing. A map leaves out what lies
   * beyond it, by the `boundingSphere` of the geometry; a mesh with `frustumCulled` off is drawn into every
   * map. A mesh added, moved or given another geometry draws the maps that show its shadow, where it lay and
   * where it lies: beside the camera the near map alone, as the wider ones are not read there; they take it in
   * once the camera has gone on. A `boundingSphere` computed anew after a write into the positions counts as
   * another geometry. With `frustumCulled` off it draws every map.
   *
   * @param mesh stays the caller's, with its geometry and material
   * @throws a `TypeError` for what is no three.js `Mesh` and for an `InstancedMesh`, a `BatchedMesh` and
   *   a `SkinnedMesh`; an `Error` once disposed
   */
  addMesh(mesh: Mesh): void {
    if (this.#disposed) throw new Error(`${ADD_MESH}: the map is disposed`);
    if ((mesh as {isMesh?: unknown} | null | undefined)?.isMesh !== true) {
      throw new TypeError(`${ADD_MESH}: the mesh must be a three.js Mesh, got ${describeThreeValue(mesh, 'isObject3D')}`);
    }
    // named by its flag: the type of an InstancedMesh is 'Mesh'
    const kind = mesh as Partial<Record<'isInstancedMesh' | 'isBatchedMesh' | 'isSkinnedMesh', boolean>>;
    const refused = kind.isInstancedMesh
      ? 'InstancedMesh'
      : kind.isBatchedMesh
        ? 'BatchedMesh'
        : kind.isSkinnedMesh
          ? 'SkinnedMesh'
          : '';
    if (refused !== '') {
      throw new TypeError(
        `${ADD_MESH}: takes a plain Mesh, got ${refused} — the map flattens one geometry at its world matrix, not instances, batches or bones`,
      );
    }
    if (this.#proxyOf.has(mesh)) return;
    const proxy = Object.assign(new Mesh(mesh.geometry, this.#proxyMaterial), {boundingSphere: new Sphere()});
    proxy.matrixAutoUpdate = false;
    proxy.visible = this.#sunUp();
    // the near camera sees layer 1, the middle and the far camera layer 2
    proxy.layers.set(NEAR_LAYER);
    proxy.layers.enable(REST_LAYER);
    this.#proxyOf.set(mesh, proxy);
    this.#meshes.push(mesh);
    this.#proxies.push(proxy);
    this.#scene.add(proxy);
    // the next update() places the proxy, as it does a moved one, and draws the maps that show it
  }

  /**
   * Takes the shadow of `mesh` out of every map and frees the renderer's state of its proxy; the next
   * `update()` draws the maps that show the shadow, as {@link addMesh} says. A mesh not added does nothing, and
   * once disposed nothing happens either. The mesh, its geometry and its material stay the caller's.
   */
  removeMesh(mesh: Mesh): void {
    const proxy = this.#proxyOf.get(mesh);
    if (proxy === undefined) return;
    // nothing casts while the sun is down
    if (this.#sunUp()) this.#redrawAround(proxy);
    this.#proxyOf.delete(mesh);
    const at = this.#proxies.indexOf(proxy);
    this.#meshes.splice(at, 1);
    this.#proxies.splice(at, 1);
    proxy.removeFromParent();
    // the renderer holds one render object per proxy, geometry included, until the proxy says it is gone
    proxy.dispatchEvent({type: 'dispose'});
  }

  /**
   * Points the shadows away from `towardsSun`, a vector to the sun, normalized; the next `update()` draws
   * every map again and turns the readers with them. A sun at or below the horizon casts nothing. By
   * default `normalize(−0.4, 1, −0.3)`, the light of `PlanarShadow`.
   *
   * @throws a `TypeError` for what is no three.js `Vector3`; a `RangeError` for one that holds a number
   *   that is not finite or has a length of 0. The sun stays as it was. Once disposed it still refuses such
   *   input, still takes the sun it is given, but draws nothing
   */
  setSun(towardsSun: Vector3): void {
    readTowardsSun(towardsSun, SET_SUN, this.#towardsSun);
    this.#setFlatten();
    const up = this.#sunUp();
    for (const proxy of this.#proxies) proxy.visible = up;
    for (const mirror of this.#mirrors) mirror.setSun(this.#towardsSun);
    this.#redrawAll();
  }

  /**
   * How deep in shadow the ground is at `xz`, a world position on the plane y = 0: 0 in the sun, 1 in
   * shadow; a ground at any other height is read with {@link shadeAtPoint}. The near map fades into the
   * middle one, the middle one into the far one, and the far one into the sun, each inside its own square.
   *
   * @throws a `TypeError` for an `xz` that is no TSL node; an `Error` once disposed
   */
  shadeAt(xz: Node<'vec2'>): Node<'float'> {
    if (this.#disposed) throw new Error(`${SHADE_AT}: the map is disposed`);
    if (!isNode(xz)) {
      throw new TypeError(`${SHADE_AT}: xz must be a TSL node, got ${describeThreeValue(xz, 'isNode')}`);
    }
    return this.#read(xz);
  }

  /**
   * How deep in shadow the ground is at `point`, a world position on it at any height — `positionWorld` in the
   * material of a terrain: 0 in the sun, 1 in shadow. At a `y` of 0 it is `shadeAt(point.xz)`. Made for a map
   * with `heightAt`, whose squares lie where such a ground reads them.
   *
   * The map knows the ray of the sun a caster stands on, not whether it stands before or behind the point: where
   * the land falls away from the sun more steeply than the sun stands, a caster farther down shades the
   * point as well.
   *
   * @throws a `TypeError` for a `point` that is no TSL node; an `Error` once disposed
   */
  shadeAtPoint(point: Node<'vec3'>): Node<'float'> {
    if (this.#disposed) throw new Error(`${SHADE_AT_POINT}: the map is disposed`);
    if (!isNode(point)) {
      throw new TypeError(`${SHADE_AT_POINT}: point must be a TSL node, got ${describeThreeValue(point, 'isNode')}`);
    }
    // a caster and the ground it shades lie on one ray of the sun, so both land on the same spot of y = 0
    return this.#read(sub(point.xz, mul(this.#shift, point.y)));
  }

  #read(xz: Node<'vec2'>): Node<'float'> {
    const far = mul(this.#far.read(xz), this.#far.weight(xz, 0.95, 1));
    const middle = mix(far, this.#middle.read(xz), mul(this.#middle.weight(xz, READ_ALONE, 0.95), this.#middleInUse));
    return mix(middle, this.#near.read(xz), this.#near.weight(xz, READ_ALONE, 0.95)) as unknown as Node<'float'>;
  }

  /**
   * Moves the maps along with `camera` and draws, far, middle and near, each whose sun, objects, meshes
   * or place changed since its last draw, or that shows a field swaying or dissolving; a still frame
   * draws nothing. A mesh that changed where the next map in is read alone leaves a map as it is until that one
   * moves on. Call it after the fields' `update()`. The renderer is handed back with the target
   * and the clear colour and alpha it had. A camera at a position that is not finite moves no map. Once
   * disposed it does nothing.
   *
   * @throws a `TypeError` for a camera that is no three.js `Camera` and a renderer that lacks a call of
   *   {@link GroundShadowRenderer}; a `RangeError` for a `heightAt` that answers no finite number, with
   *   every map where it was
   */
  update(camera: Camera, renderer: GroundShadowRenderer): void {
    if ((camera as {isCamera?: unknown} | null | undefined)?.isCamera !== true) {
      throw new TypeError(`${UPDATE}: the camera is no three.js Camera, got ${describeThreeValue(camera, 'isObject3D')}`);
    }
    if (!isTargetRenderer(renderer)) {
      throw new TypeError(`${UPDATE}: the renderer must be a three.js WebGPURenderer, got ${describeValue(renderer)}`);
    }
    if (this.#disposed) return;
    const now = performance.now();
    camera.getWorldPosition(this.#cameraAt);
    this.#follow();
    this.#shift.value.copy(this.#sunShift);
    this.#sync();
    this.#decide(now);
    this.#draw(renderer, now);
  }

  /** Releases the targets, the sprites that mirror the fields and the material of the mesh proxies; a field and a mesh stay the caller's. A second call does nothing. */
  dispose(): void {
    if (this.#disposed) return;
    this.#disposed = true;
    for (const map of this.#maps) map.dispose();
    for (const mirror of this.#mirrors) mirror.dispose();
    this.#mirrorOf.clear();
    this.#mirrors.length = 0;
    this.#proxyMaterial.dispose();
    this.#scene.clear();
    this.#proxyOf.clear();
    this.#meshes.length = 0;
    this.#proxies.length = 0;
  }

  /** Centres the maps on the ground under the camera, laid onto y = 0 as its readers are, and sizes the near map by the camera's height above it. */
  #follow(): void {
    const {x, y, z} = this.#cameraAt;
    if (!(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z))) return;
    // asked here, not in a method of its own: the answer of one would be boxed in every frame
    const heightAt = this.#heightAt;
    const ground = heightAt === undefined ? 0 : heightAt(x, z);
    if (!Number.isFinite(ground)) refuseHeight(ground);
    const originGround = heightAt === undefined || this.#endless ? 0 : heightAt(0, 0);
    if (!Number.isFinite(originGround)) refuseHeight(originGround);
    const shift = this.#sunShift;
    const followed = this.#followed;
    // the same places again leave every map where it is: a still frame ends here and allocates nothing
    if (
      followed[0] === x &&
      followed[1] === y &&
      followed[2] === z &&
      followed[3] === ground &&
      followed[4] === originGround &&
      followed[5] === shift.x &&
      followed[6] === shift.y
    ) {
      return;
    }
    followed[0] = x;
    followed[1] = y;
    followed[2] = z;
    followed[3] = ground;
    followed[4] = originGround;
    followed[5] = shift.x;
    followed[6] = shift.y;
    const centerX = x - ground * shift.x;
    const centerZ = z - ground * shift.y;
    const half = nearHalfFor(y - ground, this.#near.half, this.#nearHalf, this.#farHalf);
    const nearMoved = this.#near.follow(centerX, centerZ, half, half / 8);
    const middleMoved = this.#middle.follow(centerX, centerZ, this.#middleHalf, this.#middleHalf / 8);
    if (this.#endless) this.#far.follow(centerX, centerZ, this.#farHalf, this.#farHalf / 8);
    else this.#far.follow(-originGround * shift.x, -originGround * shift.y, this.#farHalf, 0);
    const inUse = half < this.#middleHalf ? 1 : 0;
    const toggled = inUse !== this.#middleInUse.value;
    // a middle map read again is drawn at once: it was not drawn while covered
    if (inUse === 1 && toggled) this.#middle.dirty = true;
    // what a map left undrawn under the next one in may show once that one has moved
    if (nearMoved && this.#middle.stale) this.#middle.dirty = true;
    if (this.#far.stale && (toggled || (inUse === 1 ? middleMoved : nearMoved))) this.#far.dirty = true;
    this.#middleInUse.value = inUse;
  }

  /** Follows every field: its matrix and uniforms; a sway draws the near map, an object running with time every map, throttled. */
  #sync(): void {
    const mirrors = this.#mirrors;
    const up = this.#sunUp();
    for (let i = 0; i < mirrors.length; i++) {
      const {timeAdvanced, swaying, running} = mirrors[i]!.sync();
      if (!up || !timeAdvanced) continue;
      if (swaying || running) this.#near.dirty = true;
      if (running) {
        this.#middle.pending = true;
        this.#far.pending = true;
      }
    }
  }

  /** Sets `dirty` per map from the meshes and the pending delay. */
  #decide(now: number): void {
    if (this.#sunUp()) {
      const meshes = this.#meshes;
      for (let i = 0; i < meshes.length; i++) {
        const mesh = meshes[i]!;
        const proxy = this.#proxies[i]!;
        mesh.updateWorldMatrix(true, false);
        this.#matrix.multiplyMatrices(this.#flatten, mesh.matrixWorld);
        const sameGeometry = proxy.geometry === mesh.geometry;
        if (sameGeometry && this.#matrix.equals(proxy.matrix) && this.#isBound(mesh, proxy)) continue;
        // the shadow goes from where it lay — the proxy keeps that outline until here, since a map may still show it …
        this.#redrawAround(proxy);
        // a geometry given to the mesh after addMesh() is followed
        if (!sameGeometry) {
          // the render objects built on the old geometry go; the caller's geometry stays theirs
          proxy.dispatchEvent({type: 'dispose'});
          proxy.geometry = mesh.geometry;
        }
        proxy.matrix.copy(this.#matrix);
        proxy.matrixWorldNeedsUpdate = true;
        // … to where it lies
        this.#bound(mesh, proxy);
        this.#redrawAround(proxy);
      }
    }
    const maps = this.#maps;
    for (let i = 0; i < maps.length; i++) {
      const map = maps[i]!;
      if (map.pending && now - map.drawnAt >= PENDING_DELAY) map.dirty = true;
    }
  }

  #draw(renderer: GroundShadowRenderer, now: number): void {
    const maps = this.#maps;
    const middleInUse = this.#middleInUse.value === 1;
    let drawing = false;
    for (let i = 0; i < maps.length; i++) {
      const map = maps[i]!;
      if (map.dirty && (middleInUse || map !== this.#middle)) drawing = true;
    }
    if (!drawing) return;
    const mirrors = this.#mirrors;
    for (let i = 0; i < mirrors.length; i++) mirrors[i]!.updateSprites();
    const target = renderer.getRenderTarget();
    renderer.getClearColor(this.#clearColor);
    const clearAlpha = renderer.getClearAlpha();
    renderer.setClearColor(0x000000, 0);
    try {
      for (let i = 0; i < maps.length; i++) {
        const map = maps[i]!;
        // a middle map the near map covers is not read, and drawn only once it is read again
        if (!map.dirty || (!middleInUse && map === this.#middle)) continue;
        renderer.setRenderTarget(map.target);
        renderer.clear();
        renderer.render(this.#scene, map.camera);
        // once it is drawn: a renderer that throws leaves it to the next update()
        map.dirty = false;
        map.pending = false;
        map.stale = false;
        map.drawnAt = now;
      }
    } finally {
      // three throws before its init() is through, and a page that goes on would draw its scene into a map
      renderer.setRenderTarget(target);
      renderer.setClearColor(this.#clearColor, clearAlpha);
    }
  }

  /** Whether `proxy` is culled as `mesh` is now: by the sphere of its geometry, or not at all. */
  #isBound({geometry, frustumCulled}: Mesh, {boundingSphere, frustumCulled: culled}: Proxy): boolean {
    if (frustumCulled !== culled) return false;
    if (!frustumCulled) return true;
    if (geometry.boundingSphere === null) geometry.computeBoundingSphere();
    const {center, radius} = geometry.boundingSphere!;
    return boundingSphere.center.equals(center) && boundingSphere.radius === radius * FLAT_REACH;
  }

  /** Has every map draw the shadow of `mesh` only where it can reach it. A mesh its owner does not have culled is always drawn. */
  #bound({geometry, frustumCulled}: Mesh, proxy: Proxy): void {
    proxy.frustumCulled = frustumCulled;
    if (!frustumCulled) return;
    if (geometry.boundingSphere === null) geometry.computeBoundingSphere();
    proxy.boundingSphere.copy(geometry.boundingSphere!).radius *= FLAT_REACH;
  }

  /**
   * Has the maps drawn that show the shadow of `proxy` where it lies: by the sphere three.js culls it by, so that a
   * map drawn with it is a map marked. One whose next map in is read alone there is only `stale`: the squares lie
   * within each other, and without this a figure beside the camera would draw all three in every frame.
   */
  #redrawAround(proxy: Proxy): void {
    if (!proxy.frustumCulled) {
      this.#redrawAll();
      return;
    }
    // not placed yet: no map has drawn it
    if (proxy.boundingSphere.isEmpty()) return;
    const {center, radius} = shadow.copy(proxy.boundingSphere).applyMatrix4(proxy.matrix);
    const near = this.#near;
    const middle = this.#middle;
    const maps = this.#maps;
    for (let i = 0; i < maps.length; i++) {
      const map = maps[i]!;
      if (!map.sees(center.x, center.z, radius)) continue;
      const inner = map === this.#far && this.#middleInUse.value === 1 ? middle : near;
      if (map !== near && inner.covers(center.x, center.z, radius)) map.stale = true;
      else map.dirty = true;
    }
  }

  #sunUp(): boolean {
    return this.#towardsSun.y > 0;
  }

  /** The rows `x − (sx/sy)·y`, `0`, `z − (sz/sy)·y`: a point laid onto y = 0 along the sun, and the shift per height its readers take. */
  #setFlatten(): void {
    if (!this.#sunUp()) {
      this.#sunShift.set(0, 0);
      return;
    }
    const {x, y, z} = this.#towardsSun;
    this.#sunShift.set(x / y, z / y);
    this.#flatten.set(1, -x / y, 0, 0, 0, 0, 0, 0, 0, -z / y, 1, 0, 0, 0, 0, 1);
  }

  /** An object of a field changed at (x, z): every map that sees its shadow draws, at once or — the middle and far maps of a written attribute — throttled. */
  #changedAt(x: number, z: number, reach: number, throttled: boolean): void {
    const maps = this.#maps;
    for (let i = 0; i < maps.length; i++) {
      const map = maps[i]!;
      if (!map.sees(x, z, reach)) continue;
      if (throttled && map !== this.#near) map.pending = true;
      else map.dirty = true;
    }
  }

  /** A field added, removed, moved or disposed, or a uniform followed changed: nothing casts while the sun is down. */
  #changedEverywhere(nearOnly: boolean): void {
    if (!this.#sunUp()) return;
    if (nearOnly) this.#near.dirty = true;
    else this.#redrawAll();
  }

  #redrawAll(): void {
    const maps = this.#maps;
    for (let i = 0; i < maps.length; i++) maps[i]!.dirty = true;
  }
}

function refuseHeight(height: number): never {
  throw new RangeError(`${UPDATE}: heightAt must answer a finite number, got ${describeValue(height)}`);
}
