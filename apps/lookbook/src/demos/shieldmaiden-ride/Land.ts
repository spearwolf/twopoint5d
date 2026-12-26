import type {IMap2DTileCoords, IMapTileFactory} from '@spearwolf/twopoint5d';
import {
  DataTexture,
  DataUtils,
  HalfFloatType,
  LinearFilter,
  LinearMipmapLinearFilter,
  NearestFilter,
  type Object3D,
  RepeatWrapping,
  RGBAFormat,
  UnsignedByteType,
  Vector2,
  type WebGPURenderer,
} from 'three/webgpu';
import {heightAt, meadowAt, WATER_LEVEL} from './landscape';
import {fbm, threads, valueNoise} from './noise';

/** the side of a tile of the land, in metres */
export const LAND_TILE = 80;
/**
 * The side of the square of land the maps hold, in metres: 16 tiles. The maps are used round and round, as a tape:
 * a place lies in them at its coordinates modulo this. So the `Map2D` may show at most 16 tiles a side.
 */
export const LAND_WINDOW = LAND_TILE * 16;
/** how far around the rider the land is worked out, the side of the square in metres; with the tiles cut by its rim at most 15 tiles */
export const LAND_VIEW = LAND_TILE * 14;

/** the texels of the heights along a tile: one every 1.25 m */
const TILE_TEXELS = 64;
const TEXELS = TILE_TEXELS * 16;
const TEXEL = LAND_TILE / TILE_TEXELS;
/** what grows where is held half as fine */
const MEADOW_TILE_TEXELS = TILE_TEXELS / 2;
const MEADOW_TEXELS = TEXELS / 2;
/** the texels along a side of the tiling noise */
const NOISE_TEXELS = 256;

const byte = (share: number): number => Math.round(Math.min(1, Math.max(0, share)) * 255);
const wrap = (i: number, n: number): number => ((i % n) + n) % n;

/** One tile of the land, from the moment the map hands it in; `ready` once its heights are worked out. */
export interface LandTile {
  readonly col: number;
  readonly row: number;
  ready: boolean;
  /** whether some of it lies under the water */
  wet: boolean;
}

/**
 * The land around the rider as the maps every shader reads: heights and normals, what grows where, and a tiling noise
 * for wind and brushwork. It is the tile factory of a `Map2D`: the map says which squares exist, and each is worked
 * out from the {@link heightAt} of its places and written over the square that lay there a window ago. The rider asks
 * the same heights through {@link height}, so that hooves, grass and ground agree.
 */
export class Land implements IMapTileFactory<LandTile> {
  /** height in metres, the x and z of the normal, how high the grass stands */
  readonly heights = tape(TEXELS, HalfFloatType);
  /** warmth, seed heads, path, clumps — see `MeadowPlace` */
  readonly meadow = tape(MEADOW_TEXELS, UnsignedByteType);
  /** four tiling noises: broad, broad and shifted, fine, a stretched one for brush strokes */
  readonly noise = tilingNoise();
  /** the ripples of water: their slope along x and z, a net of threads, their height; it tiles */
  readonly ripples = tilingRipples();

  // the heights once more for the CPU, laid out as the texture is
  readonly #height = new Float32Array(TEXELS * TEXELS);
  // which tile lies in each of the 16 × 16 squares of the tape
  readonly #held: (LandTile | undefined)[] = new Array(256);
  readonly #pending = new Set<LandTile>();
  // the squares on their way to the GPU: a tile is written into these and copied from them
  readonly #heightPatch = patch(TILE_TEXELS, HalfFloatType);
  readonly #meadowPatch = patch(MEADOW_TILE_TEXELS, UnsignedByteType);
  // the heights of a tile with a rim of one texel, for the normals at its border
  readonly #rimmed = new Float32Array((TILE_TEXELS + 2) ** 2);
  readonly #corner = new Vector2();

  /** called with each tile once it can be drawn, and with each before it goes */
  onReady: ((tile: LandTile) => void) | undefined;
  onGone: ((tile: LandTile) => void) | undefined;

  addToNode(_node: Object3D): void {}
  removeFromNode(_node: Object3D): void {}
  updateTile(): void {}
  update(): void {}

  createTile({view}: IMap2DTileCoords): LandTile {
    const tile = {col: Math.round(view.left / LAND_TILE), row: Math.round(view.top / LAND_TILE), ready: false, wet: false};
    this.#pending.add(tile);
    return tile;
  }

  destroyTile(tile: LandTile): void {
    this.#pending.delete(tile);
    if (tile.ready) this.onGone?.(tile);
  }

  /** whether every tile the map handed in is worked out */
  get settled(): boolean {
    return this.#pending.size === 0;
  }

  /** Works out the tiles handed in, those nearest to `(x, z)` first, for `ms` milliseconds; at least one where one waits. */
  work(renderer: WebGPURenderer, x: number, z: number, ms: number): void {
    const until = performance.now() + ms;
    while (this.#pending.size > 0) {
      let nearest: LandTile | undefined;
      let best = Number.POSITIVE_INFINITY;
      for (const tile of this.#pending) {
        const away = Math.hypot((tile.col + 0.5) * LAND_TILE - x, (tile.row + 0.5) * LAND_TILE - z);
        if (away < best) {
          best = away;
          nearest = tile;
        }
      }
      this.#pending.delete(nearest!);
      this.#workOut(renderer, nearest!);
      if (performance.now() >= until) return;
    }
  }

  #workOut(renderer: WebGPURenderer, tile: LandTile): void {
    const {col, row} = tile;
    const n = TILE_TEXELS;
    const rim = n + 2;
    const x0 = col * LAND_TILE;
    const z0 = row * LAND_TILE;
    const i0 = wrap(col, 16) * n;
    const j0 = wrap(row, 16) * n;
    const rimmed = this.#rimmed;
    // a texel stands for its middle, as a sampler reads it
    for (let j = 0; j < rim; j++) {
      for (let i = 0; i < rim; i++) rimmed[j * rim + i] = heightAt(x0 + (i - 0.5) * TEXEL, z0 + (j - 0.5) * TEXEL);
    }

    const m = MEADOW_TILE_TEXELS;
    const meadow = this.#meadowPatch.image.data as Uint8Array;
    const grass = new Float32Array(m * m);
    for (let j = 0; j < m; j++) {
      for (let i = 0; i < m; i++) {
        const x = x0 + (i + 0.5) * TEXEL * 2;
        const z = z0 + (j + 0.5) * TEXEL * 2;
        const at = meadowAt(x, z, rimmed[(j * 2 + 1) * rim + i * 2 + 1]);
        const k = (j * m + i) * 4;
        grass[j * m + i] = at.grass;
        meadow[k] = byte(at.warmth);
        meadow[k + 1] = byte(at.seeds);
        meadow[k + 2] = byte(at.path);
        meadow[k + 3] = byte(valueNoise(x / 4, z / 4, 201));
      }
    }

    const heights = this.#heightPatch.image.data as Uint16Array;
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const c = (j + 1) * rim + i + 1;
        const nx = (rimmed[c - 1]! - rimmed[c + 1]!) / (2 * TEXEL);
        const nz = (rimmed[c - rim]! - rimmed[c + rim]!) / (2 * TEXEL);
        const length = Math.hypot(nx, 1, nz);
        const k = (j * n + i) * 4;
        this.#height[(j0 + j) * TEXELS + i0 + i] = rimmed[c]!;
        heights[k] = DataUtils.toHalfFloat(rimmed[c]!);
        heights[k + 1] = DataUtils.toHalfFloat(nx / length);
        heights[k + 2] = DataUtils.toHalfFloat(nz / length);
        heights[k + 3] = DataUtils.toHalfFloat(grass[(j >> 1) * m + (i >> 1)]!);
      }
    }
    tile.wet = rimmed.some((height) => height < WATER_LEVEL);
    this.#heightPatch.needsUpdate = this.#meadowPatch.needsUpdate = true;
    renderer.copyTextureToTexture(this.#heightPatch, this.heights, null, this.#corner.set(i0, j0));
    renderer.copyTextureToTexture(this.#meadowPatch, this.meadow, null, this.#corner.set(i0 / 2, j0 / 2));

    this.#held[wrap(row, 16) * 16 + wrap(col, 16)] = tile;
    tile.ready = true;
    this.onReady?.(tile);
  }

  /** The height of the ground at a place, read as the shaders read it; worked out anew where the maps do not hold it. */
  height(x: number, z: number): number {
    const u = x / TEXEL - 0.5;
    const v = z / TEXEL - 0.5;
    const i = Math.floor(u);
    const j = Math.floor(v);
    if (!this.#holds(i, j) || !this.#holds(i + 1, j + 1)) return heightAt(x, z);
    const fu = u - i;
    const fv = v - j;
    const at = this.#height;
    const left = wrap(i, TEXELS);
    const right = wrap(i + 1, TEXELS);
    const top = wrap(j, TEXELS) * TEXELS;
    const bottom = wrap(j + 1, TEXELS) * TEXELS;
    return (
      (at[top + left]! * (1 - fu) + at[top + right]! * fu) * (1 - fv) +
      (at[bottom + left]! * (1 - fu) + at[bottom + right]! * fu) * fv
    );
  }

  #holds(i: number, j: number): boolean {
    const col = Math.floor(i / TILE_TEXELS);
    const row = Math.floor(j / TILE_TEXELS);
    const tile = this.#held[wrap(row, 16) * 16 + wrap(col, 16)];
    return tile !== undefined && tile.col === col && tile.row === row;
  }

  dispose(): void {
    this.#pending.clear();
    for (const map of [this.heights, this.meadow, this.noise, this.ripples, this.#heightPatch, this.#meadowPatch]) map.dispose();
  }
}

type Texel = typeof HalfFloatType | typeof UnsignedByteType;

const cells = (n: number, type: Texel) => (type === HalfFloatType ? new Uint16Array(n * n * 4) : new Uint8Array(n * n * 4));

/** A map that is written tile by tile and read round and round. */
function tape(n: number, type: Texel): DataTexture {
  const map = new DataTexture(cells(n, type), n, n, RGBAFormat, type);
  map.wrapS = map.wrapT = RepeatWrapping;
  map.minFilter = map.magFilter = LinearFilter;
  map.needsUpdate = true;
  return map;
}

/** The square a tile is written into on its way to a tape. */
function patch(n: number, type: Texel): DataTexture {
  const map = new DataTexture(cells(n, type), n, n, RGBAFormat, type);
  map.minFilter = map.magFilter = NearestFilter;
  return map;
}

function tilingNoise(): DataTexture {
  const n = NOISE_TEXELS;
  const data = new Uint8Array(n * n * 4);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const u = i / n;
      const v = j / n;
      const k = (j * n + i) * 4;
      // value noise keeps to the middle of its range; the stretch uses the whole byte
      const wide = (x: number) => byte((x - 0.5) * 1.6 + 0.5);
      data[k] = wide(fbm(u * 4, v * 4, 4, 301, 4));
      data[k + 1] = wide(fbm(u * 6, v * 6, 4, 407, 6));
      data[k + 2] = wide(fbm(u * 24, v * 24, 3, 503, 24));
      data[k + 3] = wide(fbm(u * 5, v * 40, 2, 601, 5));
    }
  }
  return tiling(data);
}

function tilingRipples(): DataTexture {
  const n = NOISE_TEXELS;
  const height = new Float32Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) height[j * n + i] = fbm((i / n) * 9, (j / n) * 9, 3, 709, 9);
  const data = new Uint8Array(n * n * 4);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const slope = (a: number, b: number) => byte((height[a]! - height[b]!) * 9 + 0.5);
      const row = j * n;
      const k = (row + i) * 4;
      data[k] = slope(row + wrap(i + 1, n), row + wrap(i - 1, n));
      data[k + 1] = slope(wrap(j + 1, n) * n + i, wrap(j - 1, n) * n + i);
      data[k + 2] = byte(threads((i / n) * 9, (j / n) * 9, 83, 9));
      data[k + 3] = byte(height[row + i]!);
    }
  }
  return tiling(data);
}

/** A map that repeats without a seam. */
function tiling(data: Uint8Array): DataTexture {
  const map = new DataTexture(data as Uint8Array<ArrayBuffer>, NOISE_TEXELS, NOISE_TEXELS, RGBAFormat, UnsignedByteType);
  map.wrapS = map.wrapT = RepeatWrapping;
  map.magFilter = LinearFilter;
  map.minFilter = LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}
