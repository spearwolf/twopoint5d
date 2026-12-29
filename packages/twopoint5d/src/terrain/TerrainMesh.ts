import {
  clamp,
  distance,
  Fn,
  floor,
  If,
  mix,
  modelWorldMatrix,
  normalLocal,
  positionGeometry,
  positionWorld,
  round,
  step,
  transformNormalToView,
  uniform,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import {
  Box3,
  type BufferGeometry,
  type Camera,
  Group,
  type Intersection,
  Mesh,
  type Node,
  type NodeMaterial,
  type Raycaster,
  Sphere,
  Vector3,
} from 'three/webgpu';
import {assertFiniteAtLeast} from '../utils/assertFiniteAtLeast.js';
import {describeThreeValue} from '../utils/describeThreeValue.js';
import {describeValue} from '../utils/describeValue.js';
import {isRecord} from '../utils/isRecord.js';
import {normalOf, Terrain, TerrainInternals} from './Terrain.js';
import type {TerrainLevel, TerrainTile} from './TerrainLevel.js';
import {type GridAttributes, gridAttributes, gridGeometry, maxIndices, writeGrid} from './terrainGrid.js';

const NEW = 'new TerrainMesh()';

/** A tile far off is drawn with every fourth sample. */
const COARSE_STRIDE = 4;

/** The share of `fineWithin` from which the samples a far tile leaves out sink onto its triangles. */
const MORPH_FROM = 0.6;

export interface TerrainMeshOptions {
  /**
   * How far from the camera a tile is drawn with every sample, in cells of its level: beyond it every fourth
   * sample is drawn, and over the last two fifths of the way the others sink onto what is left. 160 by default — 200
   * units on a level with a sample every 1.25. More for a silhouette of sharp rocks and for steps, less for soft dunes and
   * slow devices. The `spacing` a height function is told is that of all samples, not that of those drawn beyond.
   */
  readonly fineWithin?: number;
}

/** The mesh of one tile. It is used again for another once its tile is gone. */
class TileMesh extends Mesh<BufferGeometry, NodeMaterial> {
  tile: TerrainTile | undefined;
  /** Around the ground of the tile, the coarser ground it may blend into included. */
  readonly ground = new Box3();
  /** What three's culling reads in place of the sphere of the shared geometry. */
  readonly boundingSphere = new Sphere();
  /** Which tiles of the finer level lie over this one, by block; empty on the finest level. */
  readonly covered: Uint8Array;
  coveredCount = 0;
  /** The grid without the cells covered, once it had some. */
  cut: {geometry: BufferGeometry; index: Uint32Array} | undefined;

  constructor(geometry: BufferGeometry, material: NodeMaterial, blocks: number) {
    super(geometry, material);
    this.covered = new Uint8Array(blocks * blocks);
    this.matrixAutoUpdate = false;
  }

  // the ground is hit as a whole, by TerrainMesh#raycast(): the grid of a tile is flat on the CPU
  override raycast(): void {}
}

/** What the tiles of one level share. */
interface LevelGrids {
  readonly level: TerrainLevel;
  /** How many tiles of the finer level lie along a tile; 0 on the finest level. */
  readonly blocks: number;
  readonly attributes: GridAttributes;
  readonly fine: BufferGeometry;
  readonly coarse: BufferGeometry;
  readonly spare: TileMesh[];
}

/**
 * The visible ground of a {@link Terrain}: a group with a mesh for each tile held, whose material is the
 * page's. The heights and normals come from the terrain, in the shader; colour, roughness and light stay the
 * material's own, which reads the place as `positionWorld` and the layers through `terrain.layerNode()`.
 *
 * ```ts
 * const material = new MeshStandardNodeMaterial({roughness: 1});
 * const wear = terrain.layerNode('wear', positionWorld.xz);
 * material.colorNode = mix(color('#4d5a34'), color('#8b7a5a'), wear.r);
 * const ground = new TerrainMesh(terrain, material);
 * ground.receiveShadow = true;
 * scene.add(ground);
 *
 * // once per frame, after terrain.update(renderer)
 * ground.update(camera);
 *
 * // a click answers the place on the hillside
 * const [hit] = raycaster.intersectObject(ground);
 * ```
 *
 * - **It stands in the world of the height function.** Leave the group at the origin, unturned and unscaled:
 *   the ground is where `heightAt` says it is.
 * - **It takes `positionNode` and `normalNode`** of the material, a `normalNode` of the page's own excepted.
 *   The geometry has no `uv`: a texture is laid out by `positionWorld.xz`.
 * - **It is the ground of `terrain.height()`** near the camera. From three fifths of `fineWithin` on, samples are
 *   left out bit by bit, and the ground drawn is off by what they held; {@link raycast} goes on answering `height()`.
 * - **`castShadow`, `receiveShadow` and `layers`** of the group are those of its tiles from the next
 *   {@link update} on.
 *
 * It owns its geometries. The terrain and the material stay the caller's; {@link dispose} gives the material
 * its nodes back.
 */
export class TerrainMesh extends Group {
  readonly terrain: Terrain;
  readonly material: NodeMaterial;

  readonly #fineWithin: number;
  readonly #grids: readonly LevelGrids[];
  // the meshes in use, dense, so that a still frame walks an array
  readonly #shown: TileMesh[] = [];
  // every mesh ever made: a mesh is hidden and used again, since three keeps the state of each one it drew
  readonly #meshes: TileMesh[] = [];
  readonly #meshOf = new Map<TerrainTile, TileMesh>();
  readonly #positionNode: Node<'vec3'>;
  readonly #normalNode: Node<'vec3'> | undefined;
  /** Around every tile shown. */
  readonly #bounds = new Box3();
  // where update() was told the camera is, for the shader too: in a shadow pass its own is the sun
  readonly #eye = uniform(new Vector3());
  #serial = -1;
  #disposed = false;

  /**
   * @throws a `TypeError` for a terrain that is no `Terrain`, a material that is no node material and options
   *   that are no object; an `Error` for a disposed terrain and a material with a `positionNode` of its own;
   *   a `RangeError` for a `fineWithin` that is no finite number of 0 or more. Nothing is built then
   */
  constructor(terrain: Terrain, material: NodeMaterial, options: TerrainMeshOptions = {}) {
    super();
    if (!(terrain instanceof Terrain)) throw new TypeError(`${NEW}: terrain must be a Terrain, got ${describeValue(terrain)}`);
    if (terrain.isDisposed) throw new Error(`${NEW}: the terrain is disposed`);
    if ((material as {isNodeMaterial?: unknown} | null | undefined)?.isNodeMaterial !== true) {
      throw new TypeError(
        `${NEW}: material must be a node material of three/webgpu, such as MeshStandardNodeMaterial, got ${describeThreeValue(material, 'isMaterial')}`,
      );
    }
    if (material.positionNode !== null) {
      throw new Error(
        `${NEW}: the material has a positionNode, which the mesh sets itself — a material draws one TerrainMesh, and relief finer than the cells belongs into heightAt or a normalNode`,
      );
    }
    if (!isRecord(options as unknown)) throw new TypeError(`${NEW}: options must be an object, got ${describeValue(options)}`);
    this.#fineWithin = assertFiniteAtLeast(options.fineWithin ?? 160, NEW, 'options.fineWithin', 0);
    this.terrain = terrain;
    this.material = material;

    const levels = TerrainInternals.levels(terrain);
    this.#grids = levels.map((level, i) => gridsOf(level, i === 0 ? 0 : Math.round(level.tileSize / levels[i - 1]!.tileSize)));

    this.#positionNode = positionNodeOf(terrain, this.#eye as unknown as Node<'vec3'>, this.#fineWithin);
    material.positionNode = this.#positionNode;
    if (material.normalNode === null) {
      this.#normalNode = transformNormalToView(terrain.normalNode(positionWorld.xz)) as unknown as Node<'vec3'>;
      material.normalNode = this.#normalNode;
    }
    material.needsUpdate = true;
  }

  /** Whether {@link dispose} has been called. */
  get isDisposed(): boolean {
    return this.#disposed;
  }

  /**
   * Shows the tiles the terrain holds and picks how finely each is drawn from its distance to `camera`; a
   * coarse tile leaves out what a finer level holds. A still frame allocates nothing. Call it once per frame,
   * after `terrain.update()`, and before each draw where several cameras share the mesh. Once disposed it does
   * nothing.
   *
   * @throws a `TypeError` for a camera that is no three.js `Camera`
   */
  update(camera: Camera): void {
    if ((camera as {isCamera?: unknown} | null | undefined)?.isCamera !== true) {
      throw new TypeError(
        `TerrainMesh#update(): the camera must be a three.js Camera, got ${describeThreeValue(camera, 'isObject3D')}`,
      );
    }
    if (this.#disposed) return;
    const serial = TerrainInternals.serial(this.terrain);
    if (serial !== this.#serial) {
      this.#serial = serial;
      this.#sync();
    }
    const eye = camera.getWorldPosition(this.#eye.value);
    for (let i = 0; i < this.#shown.length; i++) {
      const mesh = this.#shown[i]!;
      mesh.castShadow = this.castShadow;
      mesh.receiveShadow = this.receiveShadow;
      mesh.layers.mask = this.layers.mask;
      if (mesh.coveredCount > 0) continue;
      const {level} = mesh.tile!;
      const near = mesh.ground.distanceToPoint(eye) <= this.#fineWithin * level.texel;
      const grids = this.#grids[level.index]!;
      mesh.geometry = near ? grids.fine : grids.coarse;
    }
  }

  /**
   * Answers the place where the ray first comes down onto the ground the mesh shows, in steps of a cell: its
   * `point`, `distance` and `normal`, with the mesh as `object`. A ray that starts below the ground hits
   * nothing before it has come out of it. While no tile is shown, and once disposed, it hits nothing.
   */
  override raycast({ray, near, far}: Raycaster, intersects: Intersection[]): void {
    // an empty box holds infinities the wrong way round: every ray passes the test against its sides below,
    // and the way walked has no end
    if (this.#bounds.isEmpty()) return;
    const {terrain} = this;
    const {origin, direction} = ray;
    let from = near;
    let to = far;
    for (const axis of ['x', 'y', 'z'] as const) {
      const a = (this.#bounds.min[axis] - origin[axis]) / direction[axis];
      const b = (this.#bounds.max[axis] - origin[axis]) / direction[axis];
      // along the axis the ray does not move, 0 / 0 on the border itself, it lies within or it does not
      if (direction[axis] === 0) {
        if (origin[axis] < this.#bounds.min[axis] || origin[axis] > this.#bounds.max[axis]) return;
        continue;
      }
      from = Math.max(from, Math.min(a, b));
      to = Math.min(to, Math.max(a, b));
    }
    if (!(from <= to)) return;
    const above = (t: number): number =>
      origin.y + direction.y * t - terrain.height(origin.x + direction.x * t, origin.z + direction.z * t);
    const speed = Math.hypot(direction.x, direction.z);
    let was = above(from);
    for (let t = from; t < to; ) {
      const x = origin.x + direction.x * t;
      const z = origin.z + direction.z * t;
      const texel = TerrainInternals.texelAt(terrain, x, z);
      const next = speed * (to - t) <= texel ? to : t + texel / speed;
      const is = above(next);
      if (was >= 0 && is < 0) {
        let high = t;
        let low = next;
        for (let i = 0; i < 30; i++) {
          const middle = (high + low) / 2;
          if (above(middle) >= 0) high = middle;
          else low = middle;
        }
        const point = ray.at(high, new Vector3());
        intersects.push({distance: high, point, normal: terrain.normal(point.x, point.z, new Vector3()), object: this});
        return;
      }
      t = next;
      was = is;
    }
  }

  /**
   * Takes the mesh out of its parent, releases its geometries and takes its nodes off the material, which
   * stays the caller's with the terrain. A second call does nothing.
   */
  override dispose(): void {
    if (this.#disposed) return;
    this.#disposed = true;
    this.removeFromParent();
    const {material} = this;
    if (material.positionNode === this.#positionNode) material.positionNode = null;
    if (this.#normalNode !== undefined && material.normalNode === this.#normalNode) material.normalNode = null;
    material.needsUpdate = true;
    for (const mesh of this.#meshes) {
      // the renderer holds the state of each mesh, by the material that lives on, until it says it is gone
      mesh.dispatchEvent({type: 'dispose'} as never);
      mesh.cut?.geometry.dispose();
    }
    for (const {fine, coarse} of this.#grids) {
      fine.dispose();
      coarse.dispose();
    }
    this.clear();
    this.#meshes.length = 0;
    this.#shown.length = 0;
    this.#meshOf.clear();
    this.#bounds.makeEmpty();
    super.dispose();
  }

  // brings the meshes in line with the tiles held
  #sync(): void {
    let kept = 0;
    for (const mesh of this.#shown) {
      const tile = mesh.tile!;
      if (tile.state === 'held') {
        this.#shown[kept++] = mesh;
        continue;
      }
      this.#meshOf.delete(tile);
      mesh.tile = undefined;
      mesh.visible = false;
      this.#grids[tile.level.index]!.spare.push(mesh);
    }
    this.#shown.length = kept;
    // the coarse ones first: a fine tile reaches down as far as the coarse ground it blends into
    for (let i = this.#grids.length - 1; i >= 0; i--) {
      for (const tile of this.#grids[i]!.level.held) if (tile !== undefined && !this.#meshOf.has(tile)) this.#show(tile);
    }
    this.#bounds.makeEmpty();
    for (const mesh of this.#shown) {
      this.#bounds.union(mesh.tile!.box);
      if (mesh.covered.length > 0) this.#cover(mesh);
    }
    // a ray is walked from above the highest ground to below the lowest, and a flat ground is no box
    const {texel} = this.#grids[0]!.level;
    this.#bounds.min.y -= texel;
    this.#bounds.max.y += texel;
  }

  #show(tile: TerrainTile): void {
    const {level, box} = tile;
    const grids = this.#grids[level.index]!;
    let mesh = grids.spare.pop();
    if (mesh === undefined) {
      mesh = new TileMesh(grids.coarse, this.material, grids.blocks);
      this.#meshes.push(mesh);
      this.add(mesh);
    }
    mesh.tile = tile;
    mesh.visible = true;
    this.#meshOf.set(tile, mesh);
    this.#shown.push(mesh);

    // the tile stands on the lowest ground around it, where its skirt ends
    let {y: bottom} = box.min;
    let {y: top} = box.max;
    const x = (box.min.x + box.max.x) / 2;
    const z = (box.min.z + box.max.z) / 2;
    for (let i = level.index + 1; i < this.#grids.length; i++) {
      const {level: coarser} = this.#grids[i]!;
      const under = coarser.tileAt(Math.floor(x / coarser.tileSize), Math.floor(z / coarser.tileSize));
      if (under === undefined) continue;
      bottom = Math.min(bottom, under.box.min.y);
      top = Math.max(top, under.box.max.y);
    }
    mesh.ground.min.set(box.min.x, bottom, box.min.z);
    mesh.ground.max.set(box.max.x, top, box.max.z);
    mesh.matrix.makeTranslation(box.min.x, bottom, box.min.z);
    mesh.matrixWorldNeedsUpdate = true;
    const half = level.tileSize / 2;
    mesh.boundingSphere.center.set(half, (top - bottom) / 2, half);
    mesh.boundingSphere.radius = Math.hypot(half, (top - bottom) / 2, half);
  }

  // leaves out of a coarse tile what the finer level holds
  #cover(mesh: TileMesh): void {
    const {level, col, row} = mesh.tile!;
    const {blocks, attributes} = this.#grids[level.index]!;
    const finer = this.#grids[level.index - 1]!.level;
    const {covered} = mesh;
    let changed = false;
    let count = 0;
    for (let k = 0; k < covered.length; k++) {
      const is = finer.tileAt(col * blocks + (k % blocks), row * blocks + Math.floor(k / blocks)) === undefined ? 0 : 1;
      if (is !== covered[k]) changed = true;
      covered[k] = is;
      count += is;
    }
    mesh.coveredCount = count;
    mesh.visible = count < covered.length;
    if (!changed || count === 0 || count === covered.length) return;
    const {texels} = level;
    mesh.cut ??= gridGeometry(attributes, maxIndices(texels, blocks));
    const {geometry, index} = mesh.cut;
    // a cell goes once every finer tile it reaches into is held
    const first = (i: number): number => Math.floor((i * blocks) / texels);
    const last = (i: number): number => Math.ceil(((i + 1) * blocks) / texels) - 1;
    const indices = writeGrid(index, texels, 1, (i, j) => {
      for (let r = first(j); r <= last(j); r++) {
        for (let c = first(i); c <= last(i); c++) if (covered[r * blocks + c] === 0) return false;
      }
      return true;
    });
    geometry.setDrawRange(0, indices);
    geometry.index!.needsUpdate = true;
    mesh.geometry = geometry;
  }
}

function gridsOf(level: TerrainLevel, blocks: number): LevelGrids {
  const {texels, tileSize} = level;
  const attributes = gridAttributes(texels, tileSize);
  const whole = (stride: number): BufferGeometry => {
    const {geometry, index} = gridGeometry(attributes, maxIndices(texels / stride, 1));
    writeGrid(index, texels, stride, () => false);
    return geometry;
  };
  return {level, blocks, attributes, fine: whole(1), coarse: whole(COARSE_STRIDE), spare: []};
}

/**
 * The vertex of a tile: its height, or 0 — where its mesh stands — at the foot of a skirt. Towards the distance
 * at which the tile drops to every fourth sample, a vertex sinks onto the triangle those samples make: by then
 * the two grids lie on each other, and the switch from one to the other moves nothing.
 */
function positionNodeOf(terrain: Terrain, eye: Node<'vec3'>, fineWithin: number): Node<'vec3'> {
  return Fn(() => {
    const inWorld = (x: Node<'float'>, z: Node<'float'>) => modelWorldMatrix.mul(vec4(x, 0, z, 1)).xz as unknown as Node<'vec2'>;
    const xz = inWorld(positionGeometry.x, positionGeometry.z).toVar() as unknown as Node<'vec2'>;
    const size = TerrainInternals.levels(terrain)[0]!.tileSize;
    // half a tile of the finest level into the tile, which lies in one tile of every level
    const origin = modelWorldMatrix.mul(vec4(size / 2, 0, size / 2, 1)).xyz.toVar();
    const inside = origin.xz as unknown as Node<'vec2'>;
    const ground = TerrainInternals.groundNode(terrain, xz, inside).toVar();
    // for the materials that shade by the normal of the vertex; the others take the normalNode
    normalLocal.assign(normalOf(ground.yz as unknown as Node<'vec2'>));

    const height = ground.x.toVar();
    const cell = positionGeometry.y.abs();
    const block = cell.mul(COARSE_STRIDE);
    // the block of cells the vertex lies in, and where in it: 0, 1/4, 1/2 or 3/4, freed of what rounding left
    const at = round(positionGeometry.xz.div(cell)).div(COARSE_STRIDE);
    const first = floor(at).toVar();
    const f = at.sub(first).toVar();
    const reach = cell.mul(fineWithin);
    const far = distance(vec3(xz.x, height, xz.y), eye).div(reach);
    const sunk = clamp(far.sub(MORPH_FROM).div(1 - MORPH_FROM), 0, 1).toVar();
    // the four samples cost as much again each, so only the vertices that sink read them
    If(sunk.greaterThan(0).and(f.x.add(f.y).greaterThan(0)), () => {
      const corner = (i: number, j: number) => {
        const from = first.add(vec2(i, j)).mul(block);
        return TerrainInternals.groundNode(terrain, inWorld(from.x as never, from.y as never), inside).x;
      };
      const [right, below] = [corner(1, 0).toVar(), corner(0, 1).toVar()];
      const lower = step(1, f.x.add(f.y));
      // the third corner of the triangle the vertex lies on
      const third = corner(0, 0).toVar();
      If(lower.greaterThan(0), () => {
        third.assign(corner(1, 1));
      });
      const [u, v] = [mix(f.x, f.y.oneMinus(), lower), mix(f.y, f.x.oneMinus(), lower)];
      const triangle = third.add(right.sub(third).mul(u), below.sub(third).mul(v));
      height.assign(mix(height, triangle, sunk));
    });
    return vec3(positionGeometry.x, height.sub(origin.y).mul(step(0, positionGeometry.y)), positionGeometry.z);
  })() as unknown as Node<'vec3'>;
}
