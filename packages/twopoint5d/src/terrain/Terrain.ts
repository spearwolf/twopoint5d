import {dot, mix, sqrt, vec3} from 'three/tsl';
import {Box3, type Node, type Vector3} from 'three/webgpu';
import {type BudgetWork, PlantingBudget} from '../fields/PlantingBudget.js';
import {Map2D} from '../map2d/Map2D.js';
import {Map2DTileRenderer} from '../map2d/Map2DTileRenderer.js';
import {RectangularVisibilityArea} from '../map2d/RectangularVisibilityArea.js';
import type {IMap2DTileCoords, IMapTileFactory} from '../map2d/types.js';
import {assertPositiveFinite} from '../utils/assertPositiveFinite.js';
import {assertWholeNumber} from '../utils/assertWholeNumber.js';
import {describeThreeValue} from '../utils/describeThreeValue.js';
import {describeValue} from '../utils/describeValue.js';
import {isFiniteNumber} from '../utils/isFiniteNumber.js';
import {isNode} from '../utils/isNode.js';
import {isRecord} from '../utils/isRecord.js';
import {throwCollected} from '../utils/throwCollected.js';
import {unfilledInternal} from '../utils/unfilledInternal.js';
import {
  checkHeight,
  HEIGHT,
  NORMAL_X,
  NORMAL_Z,
  type PlaceNodes,
  PROBE_LENGTH,
  TerrainLevel,
  type TerrainLayerSource,
  type TerrainRenderer,
  type TerrainTile,
  tapeSize,
  tilesAcross,
  WEIGHT,
  X,
  Z,
} from './TerrainLevel.js';

const NEW = 'new Terrain()';
const MAX_TAPE = 8192;

/** One level of a {@link Terrain}: a window of ground around the point of `follow()`, in tiles of one size. */
export interface TerrainLevelOptions {
  /** The side of a tile, in units of the scene; a whole multiple of that of the finer level before it. */
  readonly tileSize: number;
  /** The side of the square of ground around the point of `follow()` that the level holds; it grows from level to level. */
  readonly view: number;
  /**
   * The cells along a tile, a multiple of 4: the heights are sampled every `tileSize / texels`, a distance
   * that grows from level to level.
   */
  readonly texels: number;
}

/** Four values by place that a {@link Terrain} keeps beside its heights: where a path runs, how wet the ground is. */
export interface TerrainLayerOptions {
  /** The cells along a tile, on every level; the `texels` of the level without it. */
  readonly texels?: number;
  /**
   * Writes the values of the place `(x, z)`, `height` high, into `out`: up to four numbers from 0 to 1, what
   * lies beyond counts as 0 or 1. They are 0 before the call. A pure function of the place, as `heightAt` is.
   */
  readonly fill: (x: number, z: number, height: number, out: Float32Array) => void;
}

export interface TerrainOptions {
  /**
   * The height of the ground at a place, from −32 768 to 32 768: a pure function, so that a place looks the
   * same on every visit. Noise, a painted picture sampled, terraces — whatever answers a number.
   *
   * `spacing` is the distance between two samples of the level the height is worked out for, in units. What is finer
   * than that cannot be drawn there and turns into teeth: a function may soften its steps or leave out its finest
   * noise by it. A `TerrainMesh` draws every sample only within its `fineWithin` and every fourth beyond, so what the
   * function leaves in shows its teeth there, unless `fineWithin` covers the `view` of the level. A function of two
   * parameters never notices. It is `undefined` where no level is worked out — in
   * {@link Terrain.height} and {@link Terrain.normal} at a place no level holds, and for whoever else takes the
   * function, a `Scatter` or a `GroundShadowMap` —, so give it a default: `(x, z, spacing = 0) => …`.
   */
  readonly heightAt: (x: number, z: number, spacing?: number) => number;
  /** From fine to coarse; one level of 64 cells to a tile of 80 over 1120 without it. */
  readonly levels?: readonly TerrainLevelOptions[];
  /** By name, read with `layerNode()`. */
  readonly layers?: Readonly<Record<string, TerrainLayerOptions>>;
  /** The milliseconds a frame shares with the fields of the scene; one of its own, of 3 ms, without it. */
  readonly budget?: PlantingBudget;
}

/**
 * The bridge to `TerrainMesh`, filled by `Terrain`'s `static` block.
 *
 * @internal
 */
export const TerrainInternals: {
  levels(terrain: Terrain): readonly TerrainLevel[];
  /** Counts up whenever a tile is held or let go. */
  serial(terrain: Terrain): number;
  /** The distance between two samples of the level a place is read from. */
  texelAt(terrain: Terrain, x: number, z: number): number;
  /** The height, and the x and z of the normal, at `xz`, a place of the tile `inside` lies in or of its edge. */
  groundNode(terrain: Terrain, xz: Node<'vec2'>, inside: Node<'vec2'>): Node<'vec3'>;
} = {
  levels: unfilledInternal('TerrainInternals.levels()'),
  serial: unfilledInternal('TerrainInternals.serial()'),
  texelAt: unfilledInternal('TerrainInternals.texelAt()'),
  groundNode: unfilledInternal('TerrainInternals.groundNode()'),
};

/**
 * An endless ground of hills and valleys from a height function, `(x, z) => height`: it works the land
 * around a moving point out square by square, and answers one height at every place to the shader
 * ({@link heightNode}) and to your code ({@link height}). `TerrainMesh` draws it; water, shadows, grass or a
 * material of your own read it.
 *
 * ```ts
 * const terrain = new Terrain({
 *   heightAt: (x, z) => 12 * Math.sin(x / 90) * Math.cos(z / 70),
 *   levels: [
 *     {tileSize: 80, view: 1120, texels: 64}, // a height every 1.25 units around the viewer
 *     {tileSize: 320, view: 3200, texels: 20}, // one every 16 units out to the horizon
 *   ],
 * });
 * const ground = new TerrainMesh(terrain, new MeshStandardNodeMaterial({color: 0x6b7a4a}));
 * scene.add(ground);
 *
 * // once per frame, in this order
 * terrain.follow(walker.x, walker.z);
 * terrain.budget.update(deltaTime);
 * terrain.update(renderer);
 * ground.update(camera);
 * walker.y = terrain.height(walker.x, walker.z);
 * ```
 *
 * - **Levels.** Each level holds the ground around the point of {@link follow} on a texture of its own, from
 *   fine to coarse. A place is read from the finest level that holds it, blended into the next one over the
 *   outer half tile. The coarse levels are worked out first, so land not finished yet shows as the coarse
 *   land and never as a hole.
 * - **The budget.** A tile is worked out row by row by {@link budget}, nearest first, whose `update()` is the
 *   page's to call; {@link update} then uploads what is finished.
 * - **Between the samples** a height is the straight line, so a crest narrower than a cell is rounded off.
 *   `height()` and `heightNode()` round alike; the page's own `heightAt` does not.
 *
 * It owns its textures. The budget and the functions handed in stay the caller's. Once disposed,
 * {@link height} and {@link normal} answer from `heightAt`, {@link follow} and {@link update} do nothing,
 * and the calls that build a node throw.
 */
export class Terrain {
  /** The budget the tiles are worked out under: the one handed in, or one of the terrain's own of 3 ms. */
  readonly budget: PlantingBudget;

  #onTile: ((box: Box3, arrived: boolean) => void) | undefined;
  readonly #heightAt: TerrainOptions['heightAt'];
  readonly #levels: readonly TerrainLevel[];
  readonly #maps: readonly Map2D[];
  readonly #layerNames: readonly string[];
  // the tiles handed in and not begun, by level
  readonly #pending: readonly Set<TerrainTile>[];
  // the tile that is worked out: it keeps its turn until it is whole
  #current: TerrainTile | undefined;
  // the tiles worked out that wait for the renderer
  readonly #waiting: TerrainTile[] = [];
  readonly #work: BudgetWork;
  // a place and what is read there
  readonly #probe = new Float64Array(PROBE_LENGTH);
  // the point of follow() the maps are laid out around
  #centerX = Number.NaN;
  #centerZ = Number.NaN;
  // whether tiles grew in the last update(), and when that was, a time of performance.now()
  #growing = false;
  #updatedAt = 0;
  #serial = 0;
  #errors: unknown[] | undefined;
  #disposed = false;

  static {
    TerrainInternals.levels = (terrain) => terrain.#levels;
    TerrainInternals.serial = (terrain) => terrain.#serial;
    TerrainInternals.texelAt = (terrain, x, z) => terrain.#texelAt(x, z);
    TerrainInternals.groundNode = (terrain, xz, inside) => terrain.#groundNode(xz, inside);
  }

  /**
   * @throws a `TypeError` for options that are no object, a `heightAt` that is no function, `levels` that are
   *   no list of one or more, a layer without a `fill` and a `budget` that is no `PlantingBudget`; a
   *   `RangeError` for a `tileSize` or `view` that is no finite number above 0, `texels` that are no multiple
   *   of 4 (those of a layer: no whole number of 1 or more), levels that do not grow from fine to coarse and
   *   a level whose texture would be wider than 8192 texels
   */
  constructor(options: TerrainOptions) {
    if (!isRecord(options as unknown)) {
      throw new TypeError(`${NEW}: the options must be an object {heightAt}, got ${describeValue(options)}`);
    }
    const {heightAt, levels = [{tileSize: 80, view: 1120, texels: 64}], layers = {}, budget} = options;
    if (typeof heightAt !== 'function') {
      throw new TypeError(`${NEW}: heightAt must be a function (x, z) => height, got ${describeValue(heightAt)}`);
    }
    if (budget !== undefined && !(budget instanceof PlantingBudget)) {
      throw new TypeError(`${NEW}: budget must be a PlantingBudget, got ${describeValue(budget)}`);
    }
    const sources = checkLayers(layers);
    checkLevels(levels, sources);

    this.#heightAt = heightAt;
    this.#layerNames = sources.map(({name}) => name);
    this.#levels = levels.map(({tileSize, view, texels}, i) => new TerrainLevel(i, tileSize, view, texels, sources));
    this.#pending = this.#levels.map(() => new Set());
    this.#maps = this.#levels.map((level) => this.#mapOf(level));
    this.budget = budget ?? new PlantingBudget();
    const terrain = this;
    this.#work = {
      step: () => this.#step(),
      get settled() {
        return terrain.#current === undefined && terrain.#nothingPending();
      },
    };
    this.budget.join(this.#work);
  }

  /** Whether {@link dispose} has been called. */
  get isDisposed(): boolean {
    return this.#disposed;
  }

  /**
   * Called with the box of a tile of any level as it arrives in {@link update}, `arrived` `true`, and with
   * the same box, `arrived` `false`, as it goes, in {@link follow} or {@link dispose}. `box.min.y` and
   * `box.max.y` are the lowest and the highest ground of the tile — so the tiles with ground below a level of
   * water are those that show it. A function set is told of every tile held at once, so it may come late; the
   * one it takes the place of hears no more. What it throws comes out of the call once the terrain is in order.
   *
   * @throws a `TypeError` for what is no function and not `undefined`; `onTile` keeps what it held
   */
  get onTile(): ((box: Box3, arrived: boolean) => void) | undefined {
    return this.#onTile;
  }

  set onTile(onTile: ((box: Box3, arrived: boolean) => void) | undefined) {
    if (onTile !== undefined && typeof onTile !== 'function') {
      throw new TypeError(`Terrain#onTile: must be a function (box, arrived) or undefined, got ${describeValue(onTile)}`);
    }
    if (onTile === this.#onTile) return;
    this.#onTile = onTile;
    for (const {held} of this.#levels) for (const tile of held) if (tile !== undefined) this.#tell(tile, true);
    this.#throwErrors('onTile');
  }

  /**
   * Whether the ground stands: every tile {@link follow} asked for is worked out, uploaded and grown to its
   * full weight, so that {@link height} answers at a place what it will go on answering — for a loading
   * screen, read after {@link update}. `true` as well before the first `follow()`.
   */
  get settled(): boolean {
    return this.#waiting.length === 0 && this.#work.settled && !this.#anyRising();
  }

  /**
   * Lays the windows of every level out around `(x, z)`, the place of a walker, a car or the camera: the
   * tiles left behind go at once, the new ones wait for the {@link budget}, the nearest to this point first.
   * The windows move once the point is a quarter of a finest tile away from their middle, so pacing to and fro
   * over the border of a tile works nothing out anew. Call it once per frame, before the budget's `update()`.
   *
   * @throws a `RangeError` for an `x` or a `z` that is not finite; the windows stay where they were
   */
  follow(x: number, z: number): void {
    // checked inline and not through `assertFinite()`: a double handed to a call the compiler does not inline is boxed
    if (!(Number.isFinite(x) && Number.isFinite(z))) refusePlace('Terrain#follow()', x, z);
    if (this.#disposed) return;
    const slack = this.#levels[0]!.tileSize / 4;
    // NaN before the first call: no distance to it is small
    if (Math.abs(x - this.#centerX) <= slack && Math.abs(z - this.#centerZ) <= slack) return;
    this.#centerX = x;
    this.#centerZ = z;
    for (let i = 0; i < this.#maps.length; i++) {
      const map = this.#maps[i]!;
      map.centerX = x;
      map.centerY = z;
      map.update();
    }
    this.#throwErrors('follow()');
  }

  /**
   * Uploads the tiles worked out since the last call, and hands them to {@link height} at the same moment. A
   * tile grows out of the coarser land beneath it over about half a second, for the shader and for `height()`
   * alike; a call with nothing new and nothing growing does nothing. Call it once per frame, after the budget's `update()` and before what
   * reads the ground: a walker, `TerrainMesh#update()`, the draw.
   *
   * @param renderer the one that draws the ground, initialized
   * @throws a `TypeError` for a renderer without `copyTextureToTexture()`
   */
  update(renderer: TerrainRenderer): void {
    if (typeof (renderer as Partial<TerrainRenderer> | null | undefined)?.copyTextureToTexture !== 'function') {
      throw new TypeError(`Terrain#update(): the renderer must be a three.js WebGPURenderer, got ${describeValue(renderer)}`);
    }
    if (this.#disposed) return;
    const waiting = this.#waiting;
    while (waiting.length > 0) {
      const tile = waiting[0]!;
      // a renderer that throws leaves the tile waiting for the next call
      tile.level.take(renderer, tile);
      waiting.shift();
      this.#serial++;
      this.#tell(tile, true);
    }
    if (this.#anyRising()) {
      const now = performance.now();
      // the first step is that of a frame, and a page that paused goes on where it was
      const elapsed = this.#growing ? Math.min(now - this.#updatedAt, 100) : 1000 / 60;
      this.#updatedAt = now;
      this.#growing = true;
      for (const level of this.#levels) level.rise(elapsed);
    } else this.#growing = false;
    for (let i = 0; i < this.#levels.length; i++) this.#levels[i]!.flush();
    this.#throwErrors('update()');
  }

  /**
   * The height of the ground at `(x, z)`, as {@link heightNode} reads it there; from `heightAt` where no
   * level holds the place. Four array reads and no allocation: call it for every foot, wheel and camera of a
   * frame.
   *
   * @throws a `RangeError` for an `x` or a `z` that is not finite
   */
  height(x: number, z: number): number {
    if (!(Number.isFinite(x) && Number.isFinite(z))) refusePlace('Terrain#height()', x, z);
    const probe = this.#probe;
    probe[X] = x;
    probe[Z] = z;
    this.#probeHeight();
    return probe[HEIGHT]!;
  }

  /**
   * Writes the normal of the ground at `(x, z)`, of length 1, into `target` and answers it, as
   * {@link normalNode} reads it there; from the slope of `heightAt` where no level holds the place.
   *
   * @throws a `RangeError` for an `x` or a `z` that is not finite; `target` stays as it was
   */
  normal(x: number, z: number, target: Vector3): Vector3 {
    if (!(Number.isFinite(x) && Number.isFinite(z))) refusePlace('Terrain#normal()', x, z);
    const probe = this.#probe;
    probe[X] = x;
    probe[Z] = z;
    this.#probeNormal();
    target.x = probe[NORMAL_X]!;
    target.z = probe[NORMAL_Z]!;
    target.y = Math.sqrt(Math.max(0, 1 - target.x * target.x - target.z * target.z));
    return target.normalize();
  }

  /**
   * The height of the ground at `xz`, a place of the world, in the vertex and in the fragment stage. Beyond
   * the coarsest level the ground goes on as high as it ends there. On a tile of that level that is not worked
   * out yet — at the start, for a moment after a jump — it answers what lay in its place before, or 0, while
   * {@link height} asks `heightAt`: fade by {@link heldNode}, which is 0 in both cases.
   *
   * @throws a `TypeError` for an `xz` that is no TSL node; an `Error` once disposed
   */
  heightNode(xz: Node<'vec2'>): Node<'float'> {
    this.#checkNode('heightNode', xz);
    return this.#groundNode(xz, xz).x as unknown as Node<'float'>;
  }

  /**
   * The normal of the ground at `xz`, in world space and of length 1, in the vertex and in the fragment stage.
   *
   * @throws a `TypeError` for an `xz` that is no TSL node; an `Error` once disposed
   */
  normalNode(xz: Node<'vec2'>): Node<'vec3'> {
    this.#checkNode('normalNode', xz);
    return normalOf(this.#blend(xz, xz, (level, place) => level.slopeNode(place)));
  }

  /**
   * The four values of the layer `name` at `xz`, 0 to 1, in the vertex and in the fragment stage: from the
   * levels the heights come from, so one material serves the ground at the feet and at the horizon.
   *
   * @throws an `Error` for a `name` that is no layer, with the names that are, and once disposed; a
   *   `TypeError` for an `xz` that is no TSL node
   */
  layerNode(name: string, xz: Node<'vec2'>): Node<'vec4'> {
    this.#checkNode('layerNode', xz);
    const index = this.#layerNames.indexOf(name);
    if (index === -1) {
      const known =
        this.#layerNames.length === 0
          ? 'the terrain has no layers'
          : `the layers are: ${this.#layerNames.map(describeValue).join(', ')}`;
      throw new Error(`Terrain#layerNode(): there is no layer ${describeValue(name)} — ${known}`);
    }
    return this.#blend(xz, xz, (level, place) => level.layerNode(index, place));
  }

  /**
   * 1 where the terrain holds the ground at `xz`, falling to 0 over the outer half tile of the coarsest level
   * and around a tile not worked out yet: what is drawn beyond the ground, a far range or a sea, fades by it.
   *
   * @throws a `TypeError` for an `xz` that is no TSL node; an `Error` once disposed
   */
  heldNode(xz: Node<'vec2'>): Node<'float'> {
    this.#checkNode('heldNode', xz);
    return this.#levels.at(-1)!.place(xz).weight;
  }

  /**
   * Releases the textures, tells {@link onTile} of every tile that goes and leaves the {@link budget}, which
   * stays the caller's. What still draws with a node of the terrain has to go first. A second call does nothing.
   */
  dispose(): void {
    if (this.#disposed) return;
    this.#disposed = true;
    this.budget.leave(this.#work);
    for (const map of this.#maps) map.dispose();
    this.#waiting.length = 0;
    for (const level of this.#levels) level.dispose();
    this.#throwErrors('dispose()');
  }

  // the map of a level says which tiles exist; it draws nothing and stands in no scene
  #mapOf(level: TerrainLevel): Map2D {
    const map = new Map2D();
    map.tileWidth = map.tileHeight = level.tileSize;
    const area = new RectangularVisibilityArea(level.view, level.view);
    // the size of the texture is the limit, checked by the constructor
    area.maxVisibleTiles = Number.POSITIVE_INFINITY;
    map.visibilitor = area;
    const nothing = () => {};
    const tiles: IMapTileFactory<TerrainTile> = {
      createTile: ({x, y}: IMap2DTileCoords) => {
        const tile: TerrainTile = {level, col: x, row: y, state: 'pending', box: new Box3(), work: undefined};
        this.#pending[level.index]!.add(tile);
        return tile;
      },
      destroyTile: (tile) => this.#drop(tile),
      updateTile: nothing,
      update: nothing,
      addToNode: nothing,
      removeFromNode: nothing,
    };
    map.addTileRenderer(new Map2DTileRenderer(tiles as IMapTileFactory));
    return map;
  }

  #drop(tile: TerrainTile): void {
    const {level, state} = tile;
    tile.state = 'gone';
    if (state === 'held') {
      level.drop(tile);
      this.#serial++;
      this.#tell(tile, false);
      return;
    }
    if (state === 'waiting') this.#waiting.splice(this.#waiting.indexOf(tile), 1);
    else if (tile === this.#current) this.#current = undefined;
    else this.#pending[level.index]!.delete(tile);
    level.end(tile);
  }

  #tell({box}: TerrainTile, arrived: boolean): void {
    if (this.#onTile === undefined) return;
    try {
      this.#onTile(box, arrived);
    } catch (error) {
      // the terrain and its maps finish first: a tile half taken back would come back twice
      (this.#errors ??= []).push(error);
    }
  }

  #throwErrors(call: string): void {
    const errors = this.#errors;
    if (errors === undefined) return;
    this.#errors = undefined;
    throwCollected(errors, `Terrain#${call}: more than one onTile threw`);
  }

  #anyRising(): boolean {
    for (let i = 0; i < this.#levels.length; i++) if (this.#levels[i]!.rising) return true;
    return false;
  }

  #nothingPending(): boolean {
    for (let i = 0; i < this.#pending.length; i++) if (this.#pending[i]!.size > 0) return false;
    return true;
  }

  // one step of the budget: a row of the tile in work
  #step(): void {
    const tile = (this.#current ??= this.#nearestPending());
    if (tile === undefined) return;
    try {
      const whole = tile.level.step(tile, this.#heightAt);
      // the page's function may have disposed the terrain or followed another point
      if (!whole || this.#current !== tile) return;
      this.#current = undefined;
      tile.state = 'waiting';
      this.#waiting.push(tile);
    } catch (error) {
      // the tile stays out until the map hands it in anew: the next frame would fail alike
      if (this.#current === tile) this.#current = undefined;
      if (tile.state !== 'gone') tile.state = 'failed';
      tile.level.end(tile);
      throw error;
    }
  }

  // the coarse levels first: they cost little, and a hole in the ground is worse than a coarse ground
  #nearestPending(): TerrainTile | undefined {
    for (let i = this.#levels.length - 1; i >= 0; i--) {
      const {tileSize} = this.#levels[i]!;
      let nearest: TerrainTile | undefined;
      let best = Number.POSITIVE_INFINITY;
      for (const tile of this.#pending[i]!) {
        const dx = (tile.col + 0.5) * tileSize - this.#centerX;
        const dz = (tile.row + 0.5) * tileSize - this.#centerZ;
        const distance = dx * dx + dz * dz;
        if (distance < best) {
          best = distance;
          nearest = tile;
        }
      }
      if (nearest === undefined) continue;
      this.#pending[i]!.delete(nearest);
      nearest.level.begin(nearest);
      return nearest;
    }
    return undefined;
  }

  // the height at the place of #probe, from fine to coarse until nothing is left to a coarser level
  #probeHeight(): void {
    const probe = this.#probe;
    const last = this.#levels.length - 1;
    let sum = 0;
    let rest = 1;
    for (let i = 0; i <= last && rest > 0; i++) {
      this.#levels[i]!.probeHeight(probe, i === last);
      if (probe[WEIGHT] === 0) continue;
      sum += rest * probe[WEIGHT]! * probe[HEIGHT]!;
      rest *= 1 - probe[WEIGHT]!;
    }
    probe[HEIGHT] = rest === 1 ? checkHeight(this.#heightAt(probe[X]!, probe[Z]!)) : sum / (1 - rest);
  }

  #texelAt(x: number, z: number): number {
    const probe = this.#probe;
    probe[X] = x;
    probe[Z] = z;
    for (const level of this.#levels) {
      level.probeHeight(probe, false);
      if (probe[WEIGHT]! > 0) return level.texel;
    }
    return this.#levels.at(-1)!.texel;
  }

  // the x and z of the normal there
  #probeNormal(): void {
    const probe = this.#probe;
    const last = this.#levels.length - 1;
    let nx = 0;
    let nz = 0;
    let rest = 1;
    for (let i = 0; i <= last && rest > 0; i++) {
      const level = this.#levels[i]!;
      level.probeHeight(probe, i === last);
      if (probe[WEIGHT] === 0) continue;
      level.probeNormal(probe);
      nx += rest * probe[WEIGHT]! * probe[NORMAL_X]!;
      nz += rest * probe[WEIGHT]! * probe[NORMAL_Z]!;
      rest *= 1 - probe[WEIGHT]!;
    }
    if (rest === 1) {
      this.#probeSlope();
      return;
    }
    probe[NORMAL_X] = nx / (1 - rest);
    probe[NORMAL_Z] = nz / (1 - rest);
  }

  // the same from the page's function, where no level holds the place: a method of its own, since the
  // closure would cost every call of #probeNormal() its context
  #probeSlope(): void {
    const probe = this.#probe;
    const {texel} = this.#levels[0]!;
    const x = probe[X]!;
    const z = probe[Z]!;
    const at = (dx: number, dz: number): number => checkHeight(this.#heightAt(x + dx, z + dz));
    const sx = (at(-texel, 0) - at(texel, 0)) / (2 * texel);
    const sz = (at(0, -texel) - at(0, texel)) / (2 * texel);
    const length = Math.hypot(sx, 1, sz);
    probe[NORMAL_X] = sx / length;
    probe[NORMAL_Z] = sz / length;
  }

  #groundNode(xz: Node<'vec2'>, inside: Node<'vec2'>): Node<'vec3'> {
    return this.#blend(xz, inside, (level, place) => level.groundNode(place));
  }

  // what `read` answers of each level at `xz`, each finer one over the next coarser by its weight
  #blend<T extends Node>(xz: Node<'vec2'>, inside: Node<'vec2'>, read: (level: TerrainLevel, place: PlaceNodes) => T): T {
    const last = this.#levels.length - 1;
    let node = read(this.#levels[last]!, this.#levels[last]!.placeWithin(xz, inside));
    for (let i = last - 1; i >= 0; i--) {
      const place = this.#levels[i]!.place(xz);
      node = mix(node as never, read(this.#levels[i]!, place) as never, place.weight) as unknown as T;
    }
    return node;
  }

  #checkNode(call: string, xz: Node<'vec2'>): void {
    if (this.#disposed) throw new Error(`Terrain#${call}(): the terrain is disposed`);
    if (!isNode(xz)) {
      throw new TypeError(`Terrain#${call}(): xz must be a TSL node, got ${describeThreeValue(xz, 'isNode')}`);
    }
  }
}

/** The normal, of length 1, from its x and z. */
export const normalOf = (slope: Node<'vec2'>): Node<'vec3'> => {
  const up = sqrt(dot(slope, slope).oneMinus().max(0));
  return vec3(slope.x, up, slope.y).normalize() as unknown as Node<'vec3'>;
};

function refusePlace(call: string, x: number, z: number): never {
  const [name, value] = isFiniteNumber(x) ? ['z', z] : ['x', x];
  throw new RangeError(`${call}: ${name} must be a finite number, got ${describeValue(value)}`);
}

function checkLayers(layers: unknown): TerrainLayerSource[] {
  if (!isRecord(layers)) throw new TypeError(`${NEW}: layers must be an object of {fill} by name, got ${describeValue(layers)}`);
  return Object.entries(layers).map(([name, layer]) => {
    const fill = isRecord(layer) ? layer['fill'] : undefined;
    if (typeof fill !== 'function') {
      throw new TypeError(
        `${NEW}: the layer ${describeValue(name)} must have a fill(x, z, height, out), got ${describeValue(layer)}`,
      );
    }
    const texels = (layer as TerrainLayerOptions).texels;
    if (texels !== undefined) assertWholeNumber(texels, NEW, `the texels of the layer ${describeValue(name)}`, 1);
    return {name, texels, fill: fill as TerrainLayerOptions['fill']};
  });
}

function checkLevels(levels: unknown, layers: readonly TerrainLayerSource[]): void {
  if (!Array.isArray(levels) || levels.length === 0) {
    throw new TypeError(`${NEW}: levels must be a list of one or more {tileSize, view, texels}, got ${describeValue(levels)}`);
  }
  let finer: TerrainLevelOptions | undefined;
  for (let i = 0; i < levels.length; i++) {
    const at = `levels[${i}]`;
    const level = levels[i] as TerrainLevelOptions;
    if (!isRecord(level))
      throw new TypeError(`${NEW}: ${at} must be an object {tileSize, view, texels}, got ${describeValue(level)}`);
    const {tileSize, view, texels} = level;
    assertPositiveFinite(tileSize, NEW, `${at}.tileSize`);
    assertPositiveFinite(view, NEW, `${at}.view`);
    if (typeof texels !== 'number' || !Number.isInteger(texels) || texels < 4 || texels % 4 !== 0) {
      throw new RangeError(`${NEW}: ${at}.texels must be a multiple of 4, got ${describeValue(texels)}`);
    }
    if (finer !== undefined) {
      const times = tileSize / finer.tileSize;
      if (Math.round(times) < 1 || Math.abs(times - Math.round(times)) > 1e-6 * times) {
        throw new RangeError(
          `${NEW}: ${at}.tileSize must be a whole multiple of that of the finer level, ${finer.tileSize}, got ${tileSize}`,
        );
      }
      if (!(view > finer.view)) {
        throw new RangeError(`${NEW}: ${at}.view must be larger than that of the finer level, ${finer.view}, got ${view}`);
      }
      if (!(tileSize / texels > finer.tileSize / finer.texels)) {
        throw new RangeError(
          `${NEW}: ${at} must be coarser than the level before it, whose cells are ${finer.tileSize / finer.texels} wide, got tileSize ${tileSize} / texels ${texels} = ${tileSize / texels}`,
        );
      }
    }
    for (const {name, texels: cells} of [{name: undefined, texels}, ...layers]) {
      const size = tapeSize(view, tileSize, cells ?? texels);
      if (size <= MAX_TAPE) continue;
      const whose = name === undefined ? at : `the layer ${describeValue(name)} on ${at}`;
      throw new RangeError(
        `${NEW}: ${whose} would need a texture ${size} texels wide, more than ${MAX_TAPE}: ${tilesAcross(view, tileSize)} tiles of ${tileSize} across a view of ${view}, ${cells ?? texels} texels each — make the view smaller, the tiles larger or the texels fewer`,
      );
    }
    finer = level;
  }
}
