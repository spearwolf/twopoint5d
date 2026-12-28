import {clamp, floor, ivec2, mix, mul, step, sub, texture, textureLoad, uniform, vec3} from 'three/tsl';
import {
  type Box3,
  DataTexture,
  DataUtils,
  HalfFloatType,
  LinearFilter,
  type Node,
  RedFormat,
  RepeatWrapping,
  RGBAFormat,
  type TextureDataType,
  UnsignedByteType,
  Vector2,
  type WebGPURenderer,
} from 'three/webgpu';
import {describeValue} from '../utils/describeValue.js';

/** What `Terrain#update()` calls on its renderer: a `WebGPURenderer` has it. */
export type TerrainRenderer = Pick<WebGPURenderer, 'copyTextureToTexture'>;

/** The page's function, asked with the distance between two samples of the level. */
type HeightAt = (x: number, z: number, spacing: number) => number;

/** A height splits into a multiple of this and a rest of at most half of it, each a half float of its own. */
const HEIGHT_STEP = 16;
/** Up to 2048 steps a half float holds every whole number. */
const MAX_HEIGHT = 2048 * HEIGHT_STEP;

/** The share of a tile over which a level blends into the next coarser one at its rim. */
const BLEND_SHARE = 0.5;

/** The milliseconds a corner of the tiles takes to its full weight; at BLEND_SHARE of them the land around it stands. */
const RISE = 1000;

/** A square of ground of one level. */
export interface TerrainTile {
  readonly level: TerrainLevel;
  readonly col: number;
  readonly row: number;
  /** `held` once its heights lie on the tape. */
  state: 'pending' | 'waiting' | 'held' | 'failed' | 'gone';
  /** The ground of the tile, from its lowest to its highest height; empty until it is worked out. */
  readonly box: Box3;
  /** What was worked out, until it is copied onto the tape. */
  work: TileWork | undefined;
}

/** A layer of the page: four bytes by place, beside the heights. */
export interface TerrainLayerSource {
  readonly name: string;
  readonly texels: number | undefined;
  readonly fill: (x: number, z: number, height: number, out: Float32Array) => void;
}

/** A tile on its way to the tape. */
export interface TileWork {
  readonly heights: Float32Array;
  readonly texels: Uint16Array;
  readonly layers: readonly Uint8Array[];
  /** The next row to work out. */
  row: number;
}

// What a level reads and writes at a place, by index: numbers handed on as arguments and answers would be
// boxed wherever the compiler does not inline the call.
export const X = 0;
export const Z = 1;
export const WEIGHT = 2;
export const HEIGHT = 3;
export const NORMAL_X = 4;
export const NORMAL_Z = 5;
export const PROBE_LENGTH = 6;

const modulo = (i: number, n: number): number => ((i % n) + n) % n;

/** A texel a tile has on each side beyond its own, so that no filter reads the tile that lies beside it on the tape. */
const GUTTER = 1;
/** The texels a tile takes along a side of its tape: one for each end of its cells, and the gutters. */
const sideOf = (texels: number): number => texels + 1 + 2 * GUTTER;

/** How many tiles a window of `view` needs along a side wherever it lies. */
export const tilesAcross = (view: number, tileSize: number): number => Math.ceil(view / tileSize) + 1;
/** The texels along a side of the tape of such a window. */
export const tapeSize = (view: number, tileSize: number, texels: number): number => tilesAcross(view, tileSize) * sideOf(texels);

/** A texture written tile by tile and never as a whole, with the patch a tile is copied from. */
class Tape {
  readonly texels: number;
  readonly side: number;
  readonly size: number;
  readonly texture: DataTexture;
  readonly #patch: DataTexture;
  readonly #corner = new Vector2();

  constructor(across: number, texels: number, type: TextureDataType) {
    this.texels = texels;
    this.side = sideOf(texels);
    this.size = across * this.side;
    this.texture = new DataTexture(null, this.size, this.size, RGBAFormat, type);
    this.texture.minFilter = this.texture.magFilter = LinearFilter;
    // three makes the texture and uploads nothing: it starts empty, and no copy of it stays on the CPU
    this.texture.source.dataReady = false;
    this.texture.needsUpdate = true;
    this.#patch = new DataTexture(null, this.side, this.side, RGBAFormat, type);
  }

  copy(renderer: TerrainRenderer, data: Uint16Array | Uint8Array, slotX: number, slotZ: number): void {
    this.#patch.image.data = data as Uint16Array<ArrayBuffer>;
    this.#patch.needsUpdate = true;
    renderer.copyTextureToTexture(this.#patch, this.texture, null, this.#corner.set(slotX * this.side, slotZ * this.side));
  }

  /** The tape at a place `within` (0 to 1) the tile in `slot`, through the sampler. */
  sample(slot: Node<'vec2'>, within: Node<'vec2'>): Node<'vec4'> {
    const uv = mul(slot, this.side)
      .add(mul(within, this.texels), GUTTER + 0.5)
      .div(this.size);
    // the level is named, so the vertex stage reads it too and no derivative jumps from tile to tile
    return texture(this.texture, uv, 0) as unknown as Node<'vec4'>;
  }

  /** The tape there on the triangle of its cell, from the texels themselves and mixed in full precision. */
  load(slot: Node<'vec2'>, within: Node<'vec2'>): Node<'vec4'> {
    const at = mul(slot, this.side).add(mul(within, this.texels), GUTTER);
    const from = floor(at);
    const f = sub(at, from);
    const texel = (i: number, j: number) => textureLoad(this.texture, ivec2(from).add(ivec2(i, j)), 0);
    const [here, right, below, across] = [texel(0, 0), texel(1, 0), texel(0, 1), texel(1, 1)];
    const upper = here.add(right.sub(here).mul(f.x), below.sub(here).mul(f.y));
    const lower = across.add(below.sub(across).mul(f.x.oneMinus()), right.sub(across).mul(f.y.oneMinus()));
    return mix(upper, lower, step(1, f.x.add(f.y))) as unknown as Node<'vec4'>;
  }

  dispose(): void {
    this.texture.dispose();
    this.#patch.dispose();
  }
}

/** Where a place lies: the slot of its tile on the tape, and the place within the tile, 0 to 1. */
export interface PlaceNodes {
  readonly slot: Node<'vec2'>;
  readonly within: Node<'vec2'>;
  /** 1 where the level holds the place, falling to 0 at its rim. */
  readonly weight: Node<'float'>;
}

/**
 * One level of a terrain: the heights, normals and layers of the tiles in its window, on tapes that are
 * written round and round, and the same heights once more for the CPU.
 *
 * A tile lies on the tape with the samples at both its ends and a gutter around them, so it is read without
 * its neighbours: what lies beside it on the tape may be land from the other end of the window.
 */
export class TerrainLevel {
  readonly index: number;
  readonly tileSize: number;
  readonly view: number;
  readonly texels: number;
  /** The distance between two samples. */
  readonly texel: number;
  /** The tiles along a side of the tape. */
  readonly across: number;
  /** The tiles whose heights lie on the tape, by slot. */
  readonly held: (TerrainTile | undefined)[];

  readonly #heightTape: Tape;
  readonly #layerTapes: readonly Tape[];
  readonly #layers: readonly TerrainLayerSource[];
  // the heights for the CPU, laid out as the tape is
  readonly #heights: Float32Array;
  // one texel for each corner of the tiles, 255 where the four tiles around it are held: read between
  // the corners it falls to 0 exactly at the border of every tile that is not. A corner rises to its 255
  // over RISE and falls at once: a tile that comes grows out of the coarse land
  readonly #corners: DataTexture;
  readonly #cornerData: Uint8Array;
  // the slots of the corners that rise
  readonly #rising = new Set<number>();
  // the columns and rows the tiles held reach over, first and last
  readonly #first = uniform(new Vector2(1, 1));
  readonly #last = uniform(new Vector2(0, 0));
  readonly #spare: TileWork[] = [];
  #changed = false;

  constructor(index: number, tileSize: number, view: number, texels: number, layers: readonly TerrainLayerSource[]) {
    this.index = index;
    this.tileSize = tileSize;
    this.view = view;
    this.texels = texels;
    this.texel = tileSize / texels;
    const across = tilesAcross(view, tileSize);
    this.across = across;
    this.held = new Array<TerrainTile | undefined>(across * across).fill(undefined);
    this.#heightTape = new Tape(across, texels, HalfFloatType);
    this.#layers = layers;
    this.#layerTapes = layers.map((layer) => new Tape(across, layer.texels ?? texels, UnsignedByteType));
    this.#heights = new Float32Array(this.#heightTape.size ** 2);
    this.#cornerData = new Uint8Array(across * across);
    this.#corners = new DataTexture(this.#cornerData as Uint8Array<ArrayBuffer>, across, across, RedFormat, UnsignedByteType);
    this.#corners.wrapS = this.#corners.wrapT = RepeatWrapping;
    this.#corners.minFilter = this.#corners.magFilter = LinearFilter;
    this.#corners.unpackAlignment = 1;
    this.#corners.needsUpdate = true;
  }

  // --- working a tile out ---

  /** Starts the work of `tile`, in buffers another tile left behind where there are some. */
  begin(tile: TerrainTile): void {
    const {side} = this.#heightTape;
    const work = this.#spare.pop() ?? {
      heights: new Float32Array(side * side),
      texels: new Uint16Array(side * side * 4),
      layers: this.#layerTapes.map((tape) => new Uint8Array(tape.side * tape.side * 4)),
      row: 0,
    };
    work.row = 0;
    tile.work = work;
    tile.box.makeEmpty();
  }

  /** Takes the buffers of `tile` back. */
  end(tile: TerrainTile): void {
    if (tile.work !== undefined) this.#spare.push(tile.work);
    tile.work = undefined;
  }

  /** Works one row of `tile` out — of its heights, then of each layer, then of what goes to the tape —, and answers whether it was the last. */
  step(tile: TerrainTile, heightAt: HeightAt): boolean {
    const work = tile.work!;
    const {side} = this.#heightTape;
    let row = work.row++;
    if (row < side) {
      this.#workHeights(tile, work.heights, row, heightAt);
      return false;
    }
    row -= side;
    for (let i = 0; i < this.#layers.length; i++) {
      const rows = this.#layerTapes[i]!.texels + 1;
      if (row < rows) {
        this.#workLayer(tile, i, row);
        return false;
      }
      row -= rows;
    }
    this.#encode(work, row);
    return row === side - 1;
  }

  #workHeights(tile: TerrainTile, heights: Float32Array, row: number, heightAt: HeightAt): void {
    const {texels, tileSize, texel} = this;
    const {side} = this.#heightTape;
    // counted from the origin and not from the tile: two tiles ask for the samples they share at the same place
    const z = ((tile.row * texels + row - GUTTER) * tileSize) / texels;
    let min = Number.POSITIVE_INFINITY;
    let max = Number.NEGATIVE_INFINITY;
    for (let i = 0; i < side; i++) {
      const height = checkHeight(heightAt(((tile.col * texels + i - GUTTER) * tileSize) / texels, z, texel));
      heights[row * side + i] = height;
      if (i < GUTTER || i > texels + GUTTER) continue;
      if (height < min) min = height;
      if (height > max) max = height;
    }
    if (row < GUTTER || row > texels + GUTTER) return;
    const {box} = tile;
    box.min.set(tile.col * tileSize, Math.min(box.min.y, min), tile.row * tileSize);
    box.max.set((tile.col + 1) * tileSize, Math.max(box.max.y, max), (tile.row + 1) * tileSize);
  }

  #workLayer(tile: TerrainTile, index: number, row: number): void {
    const {name, fill} = this.#layers[index]!;
    const {texels, side} = this.#layerTapes[index]!;
    const {heights, layers} = tile.work!;
    const data = layers[index]!;
    const stride = side * 4;
    const z = ((tile.row * texels + row) * this.tileSize) / texels;
    const at = (row + GUTTER) * stride;
    for (let i = 0; i <= texels; i++) {
      const x = ((tile.col * texels + i) * this.tileSize) / texels;
      out.fill(0);
      fill(x, z, readBetween(heights, 0, this.#heightTape.side, (i / texels) * this.texels, (row / texels) * this.texels), out);
      for (let c = 0; c < 4; c++) {
        const value = out[c]!;
        if (Number.isNaN(value)) {
          throw new RangeError(`Terrain: the fill of the layer ${describeValue(name)} must write numbers, got NaN`);
        }
        data[at + (i + GUTTER) * 4 + c] = Math.round(Math.min(1, Math.max(0, value)) * 255);
      }
    }
    // the gutter carries the edge on
    data.copyWithin(at, at + 4, at + 8);
    data.copyWithin(at + stride - 4, at + stride - 8, at + stride - 4);
    if (row === 0) data.copyWithin(0, stride, 2 * stride);
    if (row === texels) data.copyWithin((side - 1) * stride, (side - 2) * stride, (side - 1) * stride);
  }

  #encode({heights, texels}: TileWork, row: number): void {
    const {side} = this.#heightTape;
    const up = Math.max(row - 1, 0);
    const down = Math.min(row + 1, side - 1);
    for (let i = 0; i < side; i++) {
      const height = heights[row * side + i]!;
      const left = Math.max(i - 1, 0);
      const right = Math.min(i + 1, side - 1);
      const nx = (heights[row * side + left]! - heights[row * side + right]!) / ((right - left) * this.texel);
      const nz = (heights[up * side + i]! - heights[down * side + i]!) / ((down - up) * this.texel);
      const length = Math.sqrt(nx * nx + 1 + nz * nz);
      const steps = Math.round(height / HEIGHT_STEP);
      const at = (row * side + i) * 4;
      texels[at] = DataUtils.toHalfFloat(steps);
      texels[at + 1] = DataUtils.toHalfFloat(height - steps * HEIGHT_STEP);
      texels[at + 2] = DataUtils.toHalfFloat(nx / length);
      texels[at + 3] = DataUtils.toHalfFloat(nz / length);
    }
  }

  // --- the tape ---

  #slot(col: number, row: number): number {
    return modulo(row, this.across) * this.across + modulo(col, this.across);
  }

  /** The tile at (col, row) if its heights lie on the tape. */
  tileAt(col: number, row: number): TerrainTile | undefined {
    const tile = this.held[this.#slot(col, row)];
    return tile !== undefined && tile.col === col && tile.row === row ? tile : undefined;
  }

  /** Copies what was worked out for `tile` onto the tapes, for the shader and the CPU at once. */
  take(renderer: TerrainRenderer, tile: TerrainTile): void {
    const work = tile.work!;
    const slotX = modulo(tile.col, this.across);
    const slotZ = modulo(tile.row, this.across);
    this.#heightTape.copy(renderer, work.texels, slotX, slotZ);
    for (let i = 0; i < this.#layerTapes.length; i++) this.#layerTapes[i]!.copy(renderer, work.layers[i]!, slotX, slotZ);
    const {side, size} = this.#heightTape;
    for (let j = 0; j < side; j++) {
      this.#heights.set(work.heights.subarray(j * side, (j + 1) * side), (slotZ * side + j) * size + slotX * side);
    }
    this.end(tile);
    this.held[slotZ * this.across + slotX] = tile;
    tile.state = 'held';
    this.#cornersChanged(tile);
  }

  /** Lets go of a tile held: its place is read from the next coarser level again. */
  drop(tile: TerrainTile): void {
    this.held[this.#slot(tile.col, tile.row)] = undefined;
    this.#cornersChanged(tile);
  }

  #cornersChanged({col, row}: TerrainTile): void {
    for (let r = row; r <= row + 1; r++) {
      for (let c = col; c <= col + 1; c++) {
        const inside =
          this.tileAt(c - 1, r - 1) !== undefined &&
          this.tileAt(c, r - 1) !== undefined &&
          this.tileAt(c - 1, r) !== undefined &&
          this.tileAt(c, r) !== undefined;
        const slot = this.#slot(c, r);
        if (inside) this.#rising.add(slot);
        else {
          this.#rising.delete(slot);
          this.#cornerData[slot] = 0;
        }
      }
    }
    this.#changed = true;
  }

  /** Whether a tile still grows out of the coarse land. */
  get rising(): boolean {
    return this.#rising.size > 0;
  }

  /** Lets the corners rise by the `elapsed` ms. */
  rise(elapsed: number): void {
    const by = Math.ceil((255 * elapsed) / RISE);
    for (const slot of this.#rising) {
      const value = Math.min(255, this.#cornerData[slot]! + by);
      this.#cornerData[slot] = value;
      if (value === 255) this.#rising.delete(slot);
      this.#corners.needsUpdate = true;
    }
  }

  /** Hands the shader which tiles are held, where that changed. */
  flush(): void {
    if (!this.#changed) return;
    this.#changed = false;
    this.#corners.needsUpdate = true;
    const first = this.#first.value.set(Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY);
    const last = this.#last.value.set(Number.NEGATIVE_INFINITY, Number.NEGATIVE_INFINITY);
    for (const tile of this.held) {
      if (tile === undefined) continue;
      first.set(Math.min(first.x, tile.col), Math.min(first.y, tile.row));
      last.set(Math.max(last.x, tile.col), Math.max(last.y, tile.row));
    }
    if (first.x > last.x) {
      first.set(1, 1);
      last.set(0, 0);
    }
  }

  // --- reading on the CPU ---

  /**
   * Writes how much this level counts at the place of `probe` — 1 where it holds it, falling to 0 over its
   * rim; with `whole` 1 up to its edge — and, where that is above 0, the height there.
   */
  probeHeight(probe: Float64Array, whole: boolean): void {
    const col = Math.floor(probe[X]! / this.tileSize);
    const row = Math.floor(probe[Z]! / this.tileSize);
    probe[WEIGHT] = 0;
    if (this.tileAt(col, row) === undefined) return;
    const fx = probe[X]! / this.tileSize - col;
    const fz = probe[Z]! / this.tileSize - row;
    if (whole) probe[WEIGHT] = 1;
    else {
      const corners = this.#cornerData;
      const top = corners[this.#slot(col, row)]! * (1 - fx) + corners[this.#slot(col + 1, row)]! * fx;
      const bottom = corners[this.#slot(col, row + 1)]! * (1 - fx) + corners[this.#slot(col + 1, row + 1)]! * fx;
      probe[WEIGHT] = Math.min(1, (top * (1 - fz) + bottom * fz) / (255 * BLEND_SHARE));
      if (probe[WEIGHT] === 0) return;
    }
    const {size} = this.#heightTape;
    probe[HEIGHT] = readBetween(this.#heights, this.#origin(col, row), size, fx * this.texels, fz * this.texels);
  }

  /** Writes the x and z of the normal at the place of `probe`, whose tile is held, as the sampler reads them. */
  probeNormal(probe: Float64Array): void {
    const {size} = this.#heightTape;
    const {texels, texel} = this;
    const heights = this.#heights;
    const col = Math.floor(probe[X]! / this.tileSize);
    const row = Math.floor(probe[Z]! / this.tileSize);
    const u = (probe[X]! / this.tileSize - col) * texels;
    const v = (probe[Z]! / this.tileSize - row) * texels;
    const i = Math.min(Math.floor(u), texels - 1);
    const j = Math.min(Math.floor(v), texels - 1);
    const at = this.#origin(col, row) + (j + GUTTER) * size + i + GUTTER;
    probe[NORMAL_X] = 0;
    probe[NORMAL_Z] = 0;
    for (let k = 0; k < 4; k++) {
      const di = k & 1;
      const dj = k >> 1;
      const c = at + dj * size + di;
      const nx = (heights[c - 1]! - heights[c + 1]!) / (2 * texel);
      const nz = (heights[c - size]! - heights[c + size]!) / (2 * texel);
      const share = ((di === 1 ? u - i : 1 - u + i) * (dj === 1 ? v - j : 1 - v + j)) / Math.sqrt(nx * nx + 1 + nz * nz);
      probe[NORMAL_X]! += nx * share;
      probe[NORMAL_Z]! += nz * share;
    }
  }

  #origin(col: number, row: number): number {
    const {side, size} = this.#heightTape;
    return modulo(row, this.across) * side * size + modulo(col, this.across) * side;
  }

  // --- reading in the shader ---

  /** The nodes of a place, whose tile is the one it lies in. */
  place(xz: Node<'vec2'>): PlaceNodes {
    const at = xz.div(this.tileSize);
    const tile = floor(at);
    const within = sub(at, tile) as unknown as Node<'vec2'>;
    const slot = this.#slotNode(tile as unknown as Node<'vec2'>);
    const inside = step(this.#first, tile).mul(step(tile, this.#last));
    const corners = texture(this.#corners, slot.add(within, 0.5).div(this.across), 0).r;
    const weight = clamp(corners.div(BLEND_SHARE), 0, 1).mul(inside.x, inside.y) as unknown as Node<'float'>;
    return {slot, within, weight};
  }

  /**
   * The nodes of a place read from the tile that `inside` lies in, or from the outermost one where that is
   * none held; a place beyond the tile is read at its edge. So the ground goes on past the last tile as
   * high as it ends, and the outer edge of a mesh never reads what lies next to its tile.
   */
  placeWithin(xz: Node<'vec2'>, inside: Node<'vec2'>): PlaceNodes {
    const tile = clamp(floor(inside.div(this.tileSize)), this.#first, this.#last) as unknown as Node<'vec2'>;
    const within = clamp(xz.div(this.tileSize).sub(tile), 0, 1) as unknown as Node<'vec2'>;
    return {slot: this.#slotNode(tile), within, weight: this.place(xz).weight};
  }

  #slotNode(tile: Node<'vec2'>): Node<'vec2'> {
    // half a tile keeps the division off the whole numbers, which a GPU may round down
    return sub(tile, floor(tile.add(0.5).div(this.across)).mul(this.across)) as unknown as Node<'vec2'>;
  }

  /**
   * The height, and the x and z of the normal. Not through the sampler: some filter half floats in half
   * precision, which leaves a height of 2000 half a unit off, and none follows the triangles that are drawn.
   */
  groundNode({slot, within}: PlaceNodes): Node<'vec3'> {
    const texel = this.#heightTape.load(slot, within);
    return vec3(texel.x.mul(HEIGHT_STEP).add(texel.y), texel.z, texel.w) as unknown as Node<'vec3'>;
  }

  /** The x and z of the normal alone. */
  slopeNode({slot, within}: PlaceNodes): Node<'vec2'> {
    return this.#heightTape.sample(slot, within).zw as unknown as Node<'vec2'>;
  }

  layerNode(index: number, {slot, within}: PlaceNodes): Node<'vec4'> {
    return this.#layerTapes[index]!.sample(slot, within);
  }

  dispose(): void {
    this.#heightTape.dispose();
    for (const tape of this.#layerTapes) tape.dispose();
    this.#corners.dispose();
    this.#spare.length = 0;
  }
}

/** What a `fill` writes into; read before the next call. */
const out = new Float32Array(4);

/** Answers `height`, and throws where a height function answers what no tape can hold. */
export function checkHeight(height: number): number {
  if (typeof height !== 'number' || !(Math.abs(height) <= MAX_HEIGHT)) {
    throw new RangeError(
      `Terrain: heightAt must answer a finite number from -${MAX_HEIGHT} to ${MAX_HEIGHT}, got ${describeValue(height)}`,
    );
  }
  return height;
}

/** The value `(u, v)` samples into the tile that starts at `origin` of a tape `size` wide, on the triangle of its cell that is drawn. */
function readBetween(tape: Float32Array, origin: number, size: number, u: number, v: number): number {
  const i = Math.floor(u);
  const j = Math.floor(v);
  const at = origin + (j + GUTTER) * size + i + GUTTER;
  const fu = u - i;
  const fv = v - j;
  const right = tape[at + 1]!;
  const below = tape[at + size]!;
  if (fu + fv < 1) return tape[at]! * (1 - fu - fv) + right * fu + below * fv;
  return tape[at + size + 1]! * (fu + fv - 1) + below * (1 - fu) + right * (1 - fv);
}
