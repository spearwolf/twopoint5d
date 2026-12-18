import {add, div, mix, mul, round, sub, varying, vec2, vec3} from 'three/tsl';
import {DataTexture, FloatType, type Node, RGBAFormat} from 'three/webgpu';
import {FrameTable} from '../../texture/FrameTable.js';
import {describeValue} from '../../utils/describeValue.js';
import {isFiniteNumber} from '../../utils/isFiniteNumber.js';
import {isObject} from '../../utils/isObject.js';
import {cutHull, HULL_BANDS, HULL_TEXELS} from '../cutHull.js';
import {gridBase} from '../GridBase.js';
import {texCoordsFromIndex} from '../node-utils.js';
import {defineFeature, LocalOrder, type SpriteShaderContext, UvOrder} from '../SpriteFeature.js';
import {isTableFrame} from './TableFrame.js';

export interface BakeFrameHullsOptions {
  /**
   * The alpha below which a pixel counts as empty, from 0 to 1. Default 1/255, the least alpha a byte holds
   * above 0: every pixel the default alpha test of the sprites, 0.001, draws counts. Hand in the `alphaTest`
   * of the material where it drops more.
   */
  readonly alphaTest?: number;
}

const WHERE = 'bakeFrameHulls';

// The cells a frame is cut at along its longer side: at most as many as an impostor picture has, and two a
// pixel in a smaller frame, so that the content grown by a cell is grown by half a pixel, as far as a linear
// filter reaches beyond it, and no further
const MASK_SIZE = 64;
const CELLS_PER_PIXEL = 2;
const DEFAULT_ALPHA_TEST = 1 / 255;
const FLOATS = HULL_TEXELS * 4;
// the texels of an entry in the bake of a FrameTable: tex coords, measures and turn, trim margins
const TEXELS_PER_ENTRY = 3;
// one row for the bake of the table, whatever its size: it is read here, never uploaded
const ONE_ROW = 2 ** 24;
// The cuts lie one after the other in rows of 2040 texels, at most 2048 rows: the measures every WebGL 2 device
// takes, and below the 8192 of a WebGPU device without raised limits. A texture beyond the limit of the device
// fails at the upload, and the sprites vanish, under WebGL 2 without a word
const GUARANTEED_TEXTURE_SIZE = 2048;
const ENTRIES_PER_ROW = Math.floor(GUARANTEED_TEXTURE_SIZE / HULL_TEXELS);
const MAX_ENTRIES = ENTRIES_PER_ROW * GUARANTEED_TEXTURE_SIZE;
// what a boundary may miss by: the tex coords are float32, times the pixels of the image
const EPS = 1e-3;

type Pixels = {readonly data: Uint8ClampedArray; readonly width: number; readonly height: number};

// the three texels of an entry in the bake of a FrameTable
type EntryTexels = [
  ...texCoords: [s: number, t: number, u: number, v: number],
  ...measures: [width: number, height: number, turn: number, unused: number],
  ...trim: [left: number, top: number, right: number, bottom: number],
];

const isMeasure = (value: unknown): value is number => Number.isInteger(value) && (value as number) >= 1;

const measuresOf = (image: CanvasImageSource): [unknown, unknown] =>
  'naturalWidth' in image
    ? [image.naturalWidth, image.naturalHeight]
    : 'videoWidth' in image
      ? [image.videoWidth, image.videoHeight]
      : 'displayWidth' in image
        ? [image.displayWidth, image.displayHeight]
        : [image.width, image.height];

// the pixels of an image, drawn into a canvas of its size and read back; the canvas lets go of them at once
function pixelsOf(image: CanvasImageSource): Pixels {
  const [width, height] = measuresOf(image);
  if (!isMeasure(width) || !isMeasure(height)) {
    throw new Error(
      `${WHERE}: the image has no measures, ${describeValue(width)} × ${describeValue(height)} — wait until it has loaded: await image.decode()`,
    );
  }
  const canvas = new OffscreenCanvas(width, height);
  try {
    const context = canvas.getContext('2d', {willReadFrequently: true});
    if (context === null) throw new Error(`${WHERE}: an OffscreenCanvas gave no 2D context to read the pixels of the image in`);
    context.drawImage(image, 0, 0);
    return {data: context.getImageData(0, 0, width, height).data, width, height};
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}

function checkedPixels(image: CanvasImageSource | Pixels): Pixels {
  if (isObject(image as unknown) && !('data' in image)) return pixelsOf(image);
  const {data, width, height} = (image ?? {}) as Partial<Pixels>;
  if (!(data instanceof Uint8ClampedArray) || !isMeasure(width) || !isMeasure(height) || data.length !== width * height * 4) {
    throw new TypeError(
      `${WHERE}: the pixels must be {data, width, height}: a Uint8ClampedArray of four bytes a pixel, row by row from the top, as getImageData() answers them — got ${describeValue(image)}`,
    );
  }
  return {data, width, height};
}

// the first and the past-the-last pixel of an image `pixels` wide that a frame from `start` over `extent`
// of the tex coords touches
const pixelSpan = (start: number, extent: number, pixels: number): [number, number] => [
  Math.max(0, Math.floor(Math.min(start, start + extent) * pixels + EPS)),
  Math.min(pixels, Math.ceil(Math.max(start, start + extent) * pixels - EPS)),
];

// the first and the last cell of `size` that the pixel `pixel` of `pixels` covers, along an axis of the
// drawn frame that starts at `start` and runs `extent` of the tex coords: past the last, where it covers none
const cellSpan = (pixel: number, pixels: number, start: number, extent: number, size: number): [number, number] => {
  const near = ((pixel / pixels - start) / extent) * size;
  const far = (((pixel + 1) / pixels - start) / extent) * size;
  return [Math.max(0, Math.floor(Math.min(near, far) + EPS)), Math.min(size - 1, Math.ceil(Math.max(near, far) - EPS) - 1)];
};

/**
 * Works out the cut of each entry of `table` from the alpha of `image`, the image of the atlas its frames
 * come from, for `FrameHull`: a strip of eight bands that covers every pixel with content and little else.
 * The image is a `CanvasImageSource` at its measures — a loaded image, a bitmap, a canvas —, drawn into an
 * `OffscreenCanvas` and read back, or its pixels as `getImageData()` answers them, read as they are.
 *
 * A frame is cut at two cells a pixel along its longer side, up to 64 cells, a cell set where a pixel at or
 * above the alpha test covers it, and the content is grown by a cell, which is at least half a pixel, as far
 * as a linear filter reaches beyond it. A frame without content gets a strip without area. The cut lies on
 * the untrimmed sprite, within the part of it a trimmed frame covers.
 *
 * The answer is a float `DataTexture` of ten texels for each entry of the table, in the order of the index of
 * `TableFrame` — with views, frames times views as the table holds them —, 204 entries to a row and at most
 * 2048 rows, which every device takes: up to 417 792 entries. Every call builds a new texture and keeps no
 * reference to it: the caller owns it and disposes it.
 *
 * @throws a `TypeError` for a `table` that is no `FrameTable`, pixels that are not four bytes a pixel of
 *   their measures and options that are no object; a `RangeError` for an `alphaTest` that is no number from
 *   0 to 1, a table of more than 417 792 entries and an image smaller than the atlas the frames lie in; an
 *   `Error` for an image without measures
 */
export function bakeFrameHulls(
  table: FrameTable,
  image: CanvasImageSource | {data: Uint8ClampedArray; width: number; height: number},
  options?: BakeFrameHullsOptions,
): DataTexture {
  if (!(table instanceof FrameTable)) {
    throw new TypeError(
      `${WHERE}: table must be a FrameTable, got ${describeValue(table)} — FrameTable.fromAtlas(atlas) or new FrameTable(frames)`,
    );
  }
  if (options !== undefined && !isObject(options as unknown)) {
    throw new TypeError(`${WHERE}: the options must be an object, {alphaTest?}, got ${describeValue(options)}`);
  }
  const alphaTest = options?.alphaTest ?? DEFAULT_ALPHA_TEST;
  if (!isFiniteNumber(alphaTest) || alphaTest < 0 || alphaTest > 1) {
    throw new RangeError(`${WHERE}: alphaTest must be a number from 0 to 1, got ${describeValue(alphaTest)}`);
  }
  if (table.size > MAX_ENTRIES) {
    throw new RangeError(
      `${WHERE}: a table of ${table.size} entries — the cuts of at most ${MAX_ENTRIES} fit into ${GUARANTEED_TEXTURE_SIZE} rows, which every device takes; split the table`,
    );
  }
  const {data, width, height} = checkedPixels(image);

  // the entries as the shader reads them
  const bake = table.bakeDataTexture({maxTextureSize: ONE_ROW});
  const entries = bake.image.data as Float32Array;
  bake.dispose();

  const columns = Math.min(table.size, ENTRIES_PER_ROW) * HULL_TEXELS;
  const rows = Math.ceil(table.size / ENTRIES_PER_ROW);
  const hulls = new Float32Array(columns * rows * 4);
  const mask = new Uint8Array(MASK_SIZE * MASK_SIZE);
  const grown = new Uint8Array(MASK_SIZE * MASK_SIZE);
  for (let entry = 0; entry < table.size; entry++) {
    const at = (1 + entry * TEXELS_PER_ENTRY) * 4;
    const [s, t, u, v, frameWidth, frameHeight, turn, , left, top, right, bottom] = Array.from(
      entries.subarray(at, at + TEXELS_PER_ENTRY * 4),
    ) as EntryTexels;
    // the drawn x runs along s, which a turned frame lays along the y of the image
    const turned = turn > 0.5;
    const atlasWidth = frameWidth / Math.abs(turned ? v : u);
    const atlasHeight = frameHeight / Math.abs(turned ? u : v);
    if (width < atlasWidth - 0.5 || height < atlasHeight - 0.5) {
      throw new RangeError(
        `${WHERE}: the image is ${width} × ${height} pixels, and entry ${entry} of the table lies in one of ${Math.round(atlasWidth)} × ${Math.round(atlasHeight)} — hand in the image the frames were cut from`,
      );
    }

    // the pixels of the image across and down the drawn frame; neither is above 0 for a frame without measures
    const across = Math.abs(u) * (turned ? height : width);
    const down = Math.abs(v) * (turned ? width : height);
    const measured = across > 0 && down > 0;
    const size = measured ? Math.min(MASK_SIZE, Math.max(1, Math.round(CELLS_PER_PIXEL * Math.max(across, down)))) : 1;
    mask.fill(0, 0, size * size);
    grown.fill(0, 0, size * size);

    if (measured) {
      const [x0, x1] = pixelSpan(turned ? t : s, turned ? v : u, width);
      const [y0, y1] = pixelSpan(turned ? s : t, turned ? u : v, height);
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          if (data[(y * width + x) * 4 + 3]! / 255 < alphaTest) continue;
          const [i0, i1] = turned ? cellSpan(y, height, s, u, size) : cellSpan(x, width, s, u, size);
          const [j0, j1] = turned ? cellSpan(x, width, t, v, size) : cellSpan(y, height, t, v, size);
          for (let j = j0; j <= j1; j++) mask.fill(1, j * size + i0, j * size + i1 + 1);
        }
      }
      // a cell, or half a pixel along a side where a pixel spans more than two cells
      const growAcross = Math.max(1, Math.ceil(size / across / 2 - EPS));
      const growDown = Math.max(1, Math.ceil(size / down / 2 - EPS));
      for (let j = 0; j < size; j++) {
        for (let i = 0; i < size; i++) {
          if (mask[j * size + i] === 0) continue;
          for (let y = Math.max(j - growDown, 0); y <= Math.min(j + growDown, size - 1); y++) {
            grown.fill(1, y * size + Math.max(i - growAcross, 0), y * size + Math.min(i + growAcross, size - 1) + 1);
          }
        }
      }
    }

    const offset = entry * FLOATS;
    cutHull(grown, size, hulls, offset);
    // from [-1, 1] over the frame to [-1, 1] over the untrimmed sprite, which the frame covers between its margins
    const toX = (x: number) => 2 * (left + ((x + 1) / 2) * (1 - left - right)) - 1;
    const toY = (y: number) => 1 - 2 * (top + ((1 - y) / 2) * (1 - top - bottom));
    for (let k = 0; k < HULL_TEXELS; k++) {
      const o = offset + k * 4;
      hulls[o] = toY(hulls[o]!);
      hulls[o + 1] = toX(hulls[o + 1]!);
      hulls[o + 2] = toX(hulls[o + 2]!);
    }
    const rectangle = offset + (HULL_TEXELS - 1) * 4;
    hulls[rectangle + 3] = toY(hulls[rectangle + 3]!);
  }

  const texture = new DataTexture(hulls, columns, rows, RGBAFormat, FloatType);
  texture.name = 'twopoint5d.FrameHulls';
  texture.needsUpdate = true;
  return texture;
}

// The point of the cut a vertex of the strip moves to, as a uv of the untrimmed sprite as drawn: x to the
// right, y down. A mirrored image takes its cut mirrored — the vertex on the left the right end of its
// line, the top line the bottom one —, so the triangles keep their winding
const pointOf = (entry: Node<'float'>, {attribute, frame, sample, textureSize}: SpriteShaderContext): Node<'vec2'> => {
  const uv = attribute<'vec2'>('uv');
  const {mirror} = frame;
  const side = mirror != null ? mix(uv.x, sub(1, uv.x), mirror.x) : uv.x;
  const line = round(mul(uv.y, HULL_BANDS));
  const mirroredLine = mirror != null ? mix(line, sub(HULL_BANDS, line), mirror.y) : line;
  // (y, left, right, 0) of the line, found by its index: the cuts lie one after the other, ENTRIES_PER_ROW to a row
  const cut = sample(
    'frameHulls',
    texCoordsFromIndex(textureSize('frameHulls'), add(mul(entry, HULL_TEXELS), mirroredLine).toInt()),
  );
  const x = mix(cut.y, cut.z, side);
  const point = mirror != null ? mix(vec2(x, cut.x), vec2(x.negate(), cut.x.negate()), mirror) : vec2(x, cut.x);
  return vec2(mul(add(point.x, 1), 0.5), mul(sub(1, point.y), 0.5));
};

/**
 * Cuts an ordinary sprite to the content of its frame: the nine lines of the base `gridBase({columns: 1, rows:
 * 8})` move to the cut of the entry of the frame table the frame comes from, out of the texture `frameHulls`
 * that `bakeFrameHulls()` works out of the alpha of the image. The strip of eight bands between them covers
 * every pixel of the frame with content and little else, and no pixel twice, so it serves blended sprites
 * as well. A local stage at `LocalOrder.Slice` moves the vertex, before `QuadSize` scales it, and a uv stage
 * at `UvOrder.Slice` the uv `TextureColor` samples at along with it; under `Flip` the cut mirrors with the
 * image. Without the texture, and while the frame comes from no table, the sprite is the full quad.
 *
 * Its `checkKind` refuses a kind on another base, and one without `TableFrame` or a form of `tableFrame()`.
 */
export const FrameHull = defineFeature({
  name: 'frameHull',
  textures: {frameHulls: {needsImage: true}},
  checkKind: ({base, features}) => {
    if (base !== gridBase({columns: 1, rows: HULL_BANDS})) {
      throw new Error(
        `needs the base gridBase({columns: 1, rows: ${HULL_BANDS}}), not ${describeValue(base.name)} — build the kind on it: defineSprite({base: gridBase({columns: 1, rows: ${HULL_BANDS}}), features})`,
      );
    }
    if (!features.some(isTableFrame)) {
      throw new Error(
        'cuts the frames of a frame table, and the kind holds no TableFrame — add TableFrame, or tableFrame({views}) for frames with views',
      );
    }
  },
  local: {
    order: LocalOrder.Slice,
    transform: (position, ctx) => {
      const {entry, trim} = ctx.frame;
      if (entry == null) return position;
      // where the trim shift has put the vertex on the sprite, and where the cut puts it
      const uv = ctx.attribute<'vec2'>('uv');
      const placed = trim != null ? add(trim.xy, mul(uv, sub(1, add(trim.xy, trim.zw)))) : uv;
      const shift = sub(pointOf(entry, ctx), placed);
      return add(position, vec3(shift.x, shift.y.negate(), 0));
    },
  },
  uv: {
    order: UvOrder.Slice,
    transform: (uv, ctx) => {
      const {entry, trim} = ctx.frame;
      if (entry == null) return uv;
      // the uv runs across the frame, which covers the part of the sprite between its trim margins. The line
      // of a vertex is known at the vertex alone: the uv is worked out there and interpolated, which is exact
      // within each triangle, for a color source that reads it per fragment as well
      const point = pointOf(entry, ctx);
      const inFrame = trim != null ? div(sub(point, trim.xy), sub(1, add(trim.xy, trim.zw))) : point;
      return varying(add(uv, sub(inFrame, ctx.attribute<'vec2'>('uv'))));
    },
  },
});
