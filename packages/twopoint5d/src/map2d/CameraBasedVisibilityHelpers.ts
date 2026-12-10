import type {ColorRepresentation, Object3D} from 'three/webgpu';
import {
  Box3,
  Box3Helper,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  PlaneHelper,
  Vector2,
  Vector3,
} from 'three/webgpu';
import {assertFinite} from '../utils/assertFinite.js';
import {assertWholeNumberOrInfinity} from '../utils/assertWholeNumberOrInfinity.js';
import {Dependencies, type DependencyValues} from '../utils/Dependencies.js';
import type {CameraBasedVisibility, TileBox} from './CameraBasedVisibility.js';
import {HelpersManager} from './HelpersManager.js';
import type {IMap2DVisibilitorHelpers} from './types.js';

const _size = new Vector3();

// where `#seenKnobs` keeps each of the number fields that shape the set
const SEEN_MAX_DEBUG_HELPERS = 0;
const SEEN_TILE_BOX_HELPER_EXPAND = 1;
const SEEN_FRUSTUM_BOX_HELPER_EXPAND = 2;

/** The color fields of {@link CameraBasedVisibilityHelpers} the dependency gate compares. */
interface HelperColors {
  frustumBoxHelperColor: Color;
  frustumBoxPrimaryHelperColor: Color;
  tileBoxHelperColor: Color;
  tileBoxPrimaryHelperColor: Color;
}

/**
 * A solid box marking a point in the scene, in the shape the three.js helpers have: it owns
 * the geometry and the material it is built from and releases both in {@link dispose}. That
 * is what {@link HelpersManager.add} asks of a node handed to it.
 *
 * It is built as a unit cube and takes its size from `scale`, so the same node can mark a
 * point of any size.
 */
class PointHelper extends Mesh<BoxGeometry, MeshBasicMaterial> {
  constructor() {
    super(new BoxGeometry(1, 1, 1), new MeshBasicMaterial());
  }

  override dispose(): void {
    // a mesh whose geometry slot is empty cannot be rendered, so it leaves the scene graph
    // before it gives geometry and material up, rather than asking the caller for that order
    this.removeFromParent();

    super.dispose();

    this.geometry.dispose();
    this.material.dispose();
  }
}

// the corners of a box as three's `Box3Helper` orders them — the sign of x, y and z per corner, `1`
// for the `max` side —, and the 12 edges between them as pairs of corner indices
const BOX_CORNERS = [1, 1, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1, 1, 1, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0] as const;
const BOX_EDGES = [0, 1, 1, 2, 2, 3, 3, 0, 4, 5, 5, 6, 6, 7, 7, 4, 0, 4, 1, 5, 2, 6, 3, 7] as const;

const MIN_TILE_BOXES = 16;

/**
 * The boxes of every visible tile in one node: line segments over the 8 corners and 12 edges of
 * each box, colored per corner. The geometry has room for a number of boxes and is built anew,
 * twice as large, only when a set needs more; it never shrinks, and goes with the node.
 */
class TileBoxesHelper extends LineSegments<BufferGeometry, LineBasicMaterial> {
  #capacity = 0;

  constructor() {
    super(new BufferGeometry(), new LineBasicMaterial({vertexColors: true, toneMapped: false}));
    // the corners are written anew on every build, and a bounding sphere worked out once would cut
    // off the boxes that lie beyond it
    this.frustumCulled = false;
    this.visible = false;
  }

  /** Makes room for `count` boxes. */
  reserve(count: number): void {
    if (count <= this.#capacity) return;
    let capacity = MIN_TILE_BOXES;
    while (capacity < count) capacity *= 2;

    const index = new Uint32Array(capacity * BOX_EDGES.length);
    for (let box = 0; box < capacity; box++) {
      for (let i = 0; i < BOX_EDGES.length; i++) index[box * BOX_EDGES.length + i] = box * 8 + BOX_EDGES[i]!;
    }
    const geometry = new BufferGeometry();
    geometry.setIndex(new BufferAttribute(index, 1));
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(capacity * 8 * 3), 3));
    geometry.setAttribute('color', new BufferAttribute(new Float32Array(capacity * 8 * 3), 3));
    geometry.setDrawRange(0, 0);

    this.geometry.dispose();
    this.geometry = geometry;
    this.#capacity = capacity;
  }

  /** Writes the corners of `box` and `color` into the box at `index`, which {@link reserve} made room for. */
  setBox(index: number, box: Box3, color: Color): void {
    const position = this.geometry.getAttribute('position').array as Float32Array;
    const colors = this.geometry.getAttribute('color').array as Float32Array;
    const {min, max} = box;
    for (let corner = 0; corner < 8; corner++) {
      const offset = (index * 8 + corner) * 3;
      position[offset] = BOX_CORNERS[corner * 3] === 1 ? max.x : min.x;
      position[offset + 1] = BOX_CORNERS[corner * 3 + 1] === 1 ? max.y : min.y;
      position[offset + 2] = BOX_CORNERS[corner * 3 + 2] === 1 ? max.z : min.z;
      colors[offset] = color.r;
      colors[offset + 1] = color.g;
      colors[offset + 2] = color.b;
    }
  }

  /** Draws the first `count` boxes and uploads what {@link setBox} wrote, once per build. */
  setCount(count: number): void {
    this.geometry.setDrawRange(0, count * BOX_EDGES.length);
    if (this.#capacity > 0) {
      this.geometry.getAttribute('position').needsUpdate = true;
      this.geometry.getAttribute('color').needsUpdate = true;
    }
    this.visible = count > 0;
  }

  override dispose(): void {
    // as PointHelper does: out of the scene graph before geometry and material are given up
    this.removeFromParent();

    super.dispose();

    this.geometry.dispose();
    this.material.dispose();
  }
}

export class CameraBasedVisibilityHelpers implements IMap2DVisibilitorHelpers {
  #show = false;
  #disposed = false;

  // read by `update()` through the fields, never through the accessors: an accessor the compiler
  // leaves un-inlined boxes the double it answers
  #maxDebugHelpers = 9;
  #tileBoxHelperExpand = -0.01;
  #frustumBoxHelperExpand = 0;

  /**
   * How many frustum box helpers are built for the tiles that are not primary — every tile but
   * those around the points where a probe ray met the plane: the tile a point lies in and those a
   * rectangle of one tile size around it reaches into. The frustum boxes of the primary tiles and
   * the tile boxes are not meant: those follow the number of visible tiles.
   *
   * A whole number of 0 or more, or `Infinity`; any other value throws a `RangeError` and the
   * field keeps what it held. Taken and checked after {@link dispose} as well.
   */
  get maxDebugHelpers(): number {
    return this.#maxDebugHelpers;
  }

  set maxDebugHelpers(value: number) {
    this.#maxDebugHelpers = assertWholeNumberOrInfinity(value, 'CameraBasedVisibilityHelpers', 'maxDebugHelpers', 0);
  }

  /**
   * The factor of its size by which the box of a tile helper grows on every side: the box is
   * widened by its size times this factor, so `0.1` adds a tenth of the size on each side and a
   * negative value shrinks the box. The default `-0.01` keeps the boxes of neighbouring tiles
   * apart.
   *
   * Any finite number; another value throws a `RangeError` and the field keeps what it held.
   * Taken and checked after {@link dispose} as well.
   */
  get tileBoxHelperExpand(): number {
    return this.#tileBoxHelperExpand;
  }

  set tileBoxHelperExpand(value: number) {
    this.#tileBoxHelperExpand = assertFinite(value, 'CameraBasedVisibilityHelpers', 'tileBoxHelperExpand');
  }

  /**
   * The factor of its size by which the box of a frustum helper grows on every side, as
   * {@link tileBoxHelperExpand} does for the tile boxes. The default `0` draws the boxes as they
   * are.
   *
   * Any finite number; another value throws a `RangeError` and the field keeps what it held.
   * Taken and checked after {@link dispose} as well.
   */
  get frustumBoxHelperExpand(): number {
    return this.#frustumBoxHelperExpand;
  }

  set frustumBoxHelperExpand(value: number) {
    this.#frustumBoxHelperExpand = assertFinite(value, 'CameraBasedVisibilityHelpers', 'frustumBoxHelperExpand');
  }

  frustumBoxHelperColor = new Color(0x777777);
  frustumBoxPrimaryHelperColor = new Color(0xffffff);

  tileBoxHelperColor = new Color(0x772222);
  tileBoxPrimaryHelperColor = new Color(0xff0066);

  readonly #helpers = new HelpersManager();

  // The helper nodes this class keeps alive across updates. A node is built once and then
  // written to; `HelpersManager` disposes it when the whole set goes down, and only then.
  #planeHelper?: PlaneHelper;
  readonly #pointHelpers: PointHelper[] = [];
  readonly #frustumBoxHelpers: Box3Helper[] = [];
  #tileBoxes: TileBoxesHelper | undefined;

  // How many of each pool the current set uses. Whatever sits above that is kept, hidden.
  #pointCount = 0;
  #frustumBoxCount = 0;
  #tileBoxCount = 0;

  // The `serial` of the visibility the current set was built from. -1 means: nothing built.
  #builtSerial = -1;

  // The public fields of this class shape the set that gets built, so a set built from other
  // values is out of date just as a set built from an older visibility is. The colors go through
  // here: `cloneable` keeps a copy of each, which catches a color written in place as well as one
  // assigned.
  readonly #knobs = new Dependencies<HelperColors>([
    Dependencies.cloneable<Color>('frustumBoxHelperColor'),
    Dependencies.cloneable<Color>('frustumBoxPrimaryHelperColor'),
    Dependencies.cloneable<Color>('tileBoxHelperColor'),
    Dependencies.cloneable<Color>('tileBoxPrimaryHelperColor'),
  ]);

  // what `#knobs` is asked about, written again on every pass rather than built as a new literal
  readonly #knobValues: DependencyValues<HelperColors> = {
    frustumBoxHelperColor: null,
    frustumBoxPrimaryHelperColor: null,
    tileBoxHelperColor: null,
    tileBoxPrimaryHelperColor: null,
  };

  // The number fields the last pass saw, held against the fields instead of through `#knobs`: a
  // fractional value read through the generic lookup of `Dependencies` is boxed on every pass, and
  // a typed array holds a double as it is. `NaN` equals nothing, so the first pass counts as a
  // change.
  readonly #seenKnobs = new Float64Array([NaN, NaN, NaN]);

  // Scratch of `#updatePlaneHelpers()`: the points that mark the axes of the plane, written again on
  // every build. `#placePointHelper()` copies a point, so the next build may write over them.
  readonly #planeAxisOrigin = new Vector3();
  readonly #planeAxisShift = new Vector3();
  readonly #planeAxisX = new Vector3();
  readonly #planeAxisY = new Vector3();
  // the offset of the grid of the visibility, read once per build through `readOffset()`: a getter
  // the compiler leaves un-inlined boxes the double it answers, one held in a field is not
  readonly #planeGridOffset = new Vector2();
  // the box of a tile, widened by `tileBoxHelperExpand` before it is written into `#tileBoxes`
  readonly #tileBoxScratch = new Box3();

  constructor(public readonly cameraBasedVisibility: CameraBasedVisibility) {}

  /** `true` once {@link dispose} has run. */
  get isDisposed(): boolean {
    return this.#disposed;
  }

  /**
   * Whether the helper nodes are built at all. Switching it off takes the current set down and
   * releases every node in it. Switching it on builds the set right away when {@link add} has
   * named a scene; without one, the first {@link update} after `add()` builds it. The plane, the
   * points and the frustum boxes built here go into the root the map has at that moment, and the
   * next `update()` moves them into the root the map has then — a map that comes into the scene
   * graph after this switch takes them along.
   *
   * On a disposed set this answers `false` and a write to it does nothing.
   */
  get show() {
    return this.#show;
  }

  set show(show: boolean) {
    if (this.#disposed) return;
    if (this.#show === show) return;
    this.#show = show;
    if (show) {
      this.update();
    } else {
      this.#helpers.remove();
      this.#releasePools();
    }
  }

  #createHelpers(): void {
    this.#pointCount = 0;
    this.#frustumBoxCount = 0;
    this.#tileBoxCount = 0;

    this.#updatePlaneHelpers();
    this.#updateTileHelpers(this.cameraBasedVisibility.visibles);

    this.#hideSurplus();
  }

  #updatePlaneHelpers(): void {
    this.cameraBasedVisibility.map2dTileCoords.readOffset(this.#planeGridOffset);

    if (this.#planeHelper === undefined) {
      // the helper holds the plane as a reference and follows it on its own
      this.#planeHelper = new PlaneHelper(this.cameraBasedVisibility.planeWorld, 100, 0x20f040);
      this.#helpers.add(this.#planeHelper, true);
    }

    if (this.cameraBasedVisibility.pointOnPlane) {
      this.#placePointHelper(this.cameraBasedVisibility.pointOnPlane, 10, 0xc0c0c0);
    }

    // the further points the probe rays of the view frustum found — the first of them is the
    // one `pointOnPlane` carries, and that one is already marked
    const pointsOnPlane = this.cameraBasedVisibility.pointsOnPlane;
    for (let i = 1; i < pointsOnPlane.length; ++i) {
      // The loop bound is `pointsOnPlane.length`.
      this.#placePointHelper(pointsOnPlane[i]!, 6, 0x20c0ff);
    }

    this.#placePointHelper(this.cameraBasedVisibility.planeOrigin, 5, 0x406090);

    const origin = this.#makePointOnPlane(0, 0, this.#planeAxisOrigin);
    const shift = this.#planeAxisShift.subVectors(this.cameraBasedVisibility.planeOrigin, origin);
    const axisX = this.#makePointOnPlane(50, 0, this.#planeAxisX).add(shift);
    const axisY = this.#makePointOnPlane(0, 50, this.#planeAxisY).add(shift);

    this.#placePointHelper(axisX, 5, 0xff0000);
    this.#placePointHelper(axisY, 5, 0x00ff00);
  }

  #updateTileHelpers(visibles: readonly TileBox[]): void {
    if (visibles.length > 0 && this.#tileBoxes === undefined) {
      this.#tileBoxes = new TileBoxesHelper();
      // in the local space of the map node, as the tile boxes are
      this.#helpers.add(this.#tileBoxes, false);
    }
    this.#tileBoxes?.reserve(visibles.length);

    // the frustum boxes of the primary tiles first, the ones of the other tiles after them
    for (let i = 0; i < visibles.length; ++i) {
      // The loop bound is `visibles.length`.
      const tile = visibles[i]!;
      if (!tile.primary) continue;

      this.#placeFrustumBoxHelper(tile.frustumBox, this.frustumBoxPrimaryHelperColor);
    }

    // counted rather than read off the loop index: `maxDebugHelpers` is a number of helpers, and
    // the index says how many tiles the walk has passed
    let debugHelpers = 0;

    for (let i = 0; i < visibles.length; ++i) {
      // The loop bound is `visibles.length`.
      const tile = visibles[i]!;

      if (!tile.primary && debugHelpers < this.#maxDebugHelpers) {
        debugHelpers += 1;
        this.#placeFrustumBoxHelper(tile.frustumBox, this.frustumBoxHelperColor);
      }

      this.#placeTileBoxHelper(tile.box, tile.primary ? this.tileBoxPrimaryHelperColor : this.tileBoxHelperColor);
    }
  }

  #placePointHelper(point: Vector3, size: number, color: ColorRepresentation): void {
    let helper = this.#pointHelpers[this.#pointCount];
    if (helper === undefined) {
      helper = new PointHelper();
      this.#pointHelpers.push(helper);
      this.#helpers.add(helper, true);
    }
    helper.visible = true;
    helper.position.copy(point);
    helper.scale.setScalar(size);
    helper.material.color.set(color);
    this.#pointCount += 1;
  }

  #placeFrustumBoxHelper(box: Box3, color: Color): void {
    this.#placeBoxHelper(this.#frustumBoxCount, box, color);
    this.#frustumBoxCount += 1;
  }

  // `#updateTileHelpers()` has made room in `#tileBoxes` for every visible tile before
  #placeTileBoxHelper(box: Box3, color: Color): void {
    const scratch = this.#tileBoxScratch.copy(box);
    // the factor is read here and multiplied in place rather than handed on as an argument: a
    // fractional value handed to a call the compiler does not inline is boxed, once per box
    const expand = this.#tileBoxHelperExpand;
    const size = scratch.getSize(_size);
    size.x *= expand;
    size.y *= expand;
    size.z *= expand;
    scratch.expandByVector(size);
    this.#tileBoxes!.setBox(this.#tileBoxCount, scratch, color);
    this.#tileBoxCount += 1;
  }

  // a frustum box is in world space and goes into the root above the map node
  #placeBoxHelper(index: number, box: Box3, color: Color): void {
    const pool = this.#frustumBoxHelpers;
    let helper = pool[index];
    if (helper === undefined) {
      // its own Box3: the helper follows whatever sits in `box`, and the boxes of a TileBox
      // belong to the visibility and are rewritten there
      helper = new Box3Helper(new Box3(), color);
      pool.push(helper);
      this.#helpers.add(helper, true);
    }
    helper.visible = true;
    helper.box.copy(box);
    // the factor is read here and multiplied in place rather than handed on as an argument: a
    // fractional value handed to a call the compiler does not inline is boxed, once per box
    const expand = this.#frustumBoxHelperExpand;
    const size = helper.box.getSize(_size);
    size.x *= expand;
    size.y *= expand;
    size.z *= expand;
    helper.box.expandByVector(size);
    // `Box3Helper` types its material as `Material | Material[]`; three builds it with a single
    // `LineBasicMaterial`, and the color of that one is what the caller picked
    (helper.material as LineBasicMaterial).color.copy(color);
  }

  /** A node the current set does not need stays in the pool and out of sight. */
  #hideSurplus(): void {
    for (let i = this.#pointCount; i < this.#pointHelpers.length; ++i) this.#pointHelpers[i]!.visible = false;
    for (let i = this.#frustumBoxCount; i < this.#frustumBoxHelpers.length; ++i) this.#frustumBoxHelpers[i]!.visible = false;
    this.#tileBoxes?.setCount(this.#tileBoxCount);
  }

  /**
   * Forgets the pooled nodes. Whoever calls this has just handed the whole set to the manager
   * to take down, and the manager disposes what it takes down — a pool that kept its entries
   * would hand out released geometry on the next update.
   */
  #releasePools(): void {
    this.#planeHelper = undefined;
    this.#pointHelpers.length = 0;
    this.#frustumBoxHelpers.length = 0;
    this.#tileBoxes = undefined;
    this.#pointCount = 0;
    this.#frustumBoxCount = 0;
    this.#tileBoxCount = 0;
    this.#builtSerial = -1;
  }

  #makePointOnPlane(x: number, y: number, target: Vector3): Vector3 {
    return target
      .set(this.#planeGridOffset.x + x, 0, this.#planeGridOffset.y + y)
      .applyMatrix4(this.cameraBasedVisibility.matrixWorld);
  }

  /**
   * Names the scene the helper nodes go into. The scene named here is the map node: the tile
   * boxes are in its local space and go into it, while the plane, the points and the frustum
   * boxes are in world space and go into the root above it, as that root is at each
   * {@link update} — a map that comes into the scene graph after `add()`, or moves into another
   * one, takes them along on the next `update()`.
   *
   * On a disposed set this does nothing: no scene is taken, and none is built for.
   */
  add(scene: Object3D): void {
    if (this.#disposed) return;
    if (this.#helpers.scene === scene) return;
    this.#helpers.scene = scene;
    this.#releasePools();
  }

  /**
   * Takes the whole set down and gives the nodes it holds up. Its nodes sit in the scene
   * {@link add} was given and in the root above it, and they only ever come down together —
   * so that scene is the one to hand over here, and a call naming another is turned away:
   * taking the set down by halves would leave the pools pointing at released nodes.
   *
   * The scene stays named and {@link show} stays on, so this takes the current nodes down and
   * not the set as such: the next {@link update} builds the same set again, out of fresh nodes.
   * Whoever wants it to stay down turns {@link show} off.
   *
   * On a disposed set this does nothing — its nodes are already down and released.
   */
  remove(scene: Object3D): void {
    if (this.#disposed) return;
    if (this.#helpers.scene !== scene) return;
    this.#helpers.remove();
    this.#releasePools();
  }

  /**
   * Builds the set the visibility currently describes, unless exactly that set already stands.
   * A pass finds nothing to do as long as the visibility hands back the same tile set and none
   * of the public fields of this class has moved since the last build. A value written into one
   * of those fields is in the picture with the next pass.
   *
   * On a disposed set this does nothing: no pass runs and no node is built.
   */
  update(): void {
    if (this.#disposed) return;
    if (!this.#show) return;
    // the manager refuses a node it cannot place, so nothing is built until there is a scene
    if (this.#helpers.scene == null) return;

    // before the gate: a set that stands still still has to follow a map that moved into
    // another scene graph
    this.#helpers.followRoot();

    // asked on every pass and before the gate, never behind a `&&`: the state it keeps has to
    // follow every value written to those fields, not only the ones that fall on a pass that
    // rebuilds anyway
    const values = this.#knobValues;
    values.frustumBoxHelperColor = this.frustumBoxHelperColor;
    values.frustumBoxPrimaryHelperColor = this.frustumBoxPrimaryHelperColor;
    values.tileBoxHelperColor = this.tileBoxHelperColor;
    values.tileBoxPrimaryHelperColor = this.tileBoxPrimaryHelperColor;
    const colorsChanged = this.#knobs.changed(values);

    const seen = this.#seenKnobs;
    const numbersChanged =
      this.#maxDebugHelpers !== seen[SEEN_MAX_DEBUG_HELPERS] ||
      this.#tileBoxHelperExpand !== seen[SEEN_TILE_BOX_HELPER_EXPAND] ||
      this.#frustumBoxHelperExpand !== seen[SEEN_FRUSTUM_BOX_HELPER_EXPAND];
    seen[SEEN_MAX_DEBUG_HELPERS] = this.#maxDebugHelpers;
    seen[SEEN_TILE_BOX_HELPER_EXPAND] = this.#tileBoxHelperExpand;
    seen[SEEN_FRUSTUM_BOX_HELPER_EXPAND] = this.#frustumBoxHelperExpand;

    const knobsChanged = colorsChanged || numbersChanged;

    if (!knobsChanged && this.#builtSerial === this.cameraBasedVisibility.serial) return;

    this.#builtSerial = this.cameraBasedVisibility.serial;
    this.#createHelpers();
  }

  /**
   * Takes the whole set down for good and gives up the scene it was handed. The manager
   * disposes every node it takes down, so geometry and material of the helper nodes go with
   * this call; the visibility this instance reads was handed in and is left as it is.
   *
   * Afterwards {@link isDisposed} is `true` and {@link show} answers `false`, while a write to
   * `show`, {@link add}, {@link remove}, {@link update} and a second {@link dispose} do
   * nothing. The public fields of this class still take values and go on turning away invalid
   * ones, and none of them has an effect any more.
   */
  dispose(): void {
    if (this.#disposed) return;
    this.#disposed = true;
    // written directly and not through the setter: the setter would start the same work a
    // second time, and behind the guard above it would do nothing at all
    this.#show = false;
    // the manager takes every node out of the scene and the root above it and disposes it
    this.#helpers.scene = undefined;
    this.#releasePools();
  }
}
