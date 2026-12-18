import {type PerspectiveCamera, type Ray, Sphere, Vector3} from 'three/webgpu';
import type {PalmSphere} from './nearPalms';
import type {PalmPlace} from './scatter';

/** A point or a direction. */
export interface XYZ {
  x: number;
  y: number;
  z: number;
}

/** How the sprites of the grove are cut: to their strip, to the tight rectangle, or not at all. */
export type DrawAs = 'cut' | 'rectangle' | 'square';

/** texels per row of `impostorHulls`: nine lines and the rectangle */
export const HULL_TEXELS = 10;

/** the lines of a cut, from the top */
const HULL_LINES = 9;

/** below this height of the uncut square on the screen, in device pixels, the library folds a strip to its rectangle */
const FOLD_BELOW = 16;

/** The three cells of a sheet a direction falls between, how much each counts, and the row of the cut of the three. */
export interface SheetCells {
  /** column and row of each cell in the sheet, the rows from the top */
  cells: [[number, number], [number, number], [number, number]];
  /** sum to 1 */
  weights: [number, number, number];
  /** the row of `impostorHulls` for the three */
  record: number;
}

/**
 * The three cells of a sheet of `views × views` pictures that the direction `d` falls between, after the
 * hemi-octahedral map of spec §2.1: `p = d.xz / (|x| + |y| + |z|)`, `uv = (p.x + p.y, p.x − p.y)`. A
 * direction below the horizon is taken at the horizon.
 */
export function sheetCells(views: number, d: XYZ): SheetCells {
  const size = Math.abs(d.x) + Math.max(d.y, 0) + Math.abs(d.z);
  const px = size > 0 ? d.x / size : 0;
  const pz = size > 0 ? d.z / size : 0;
  // a direction on the horizon may round past the border of the sheet
  const onto = (u: number) => Math.min(Math.max((u / 2 + 0.5) * (views - 1), 0), views - 1);
  const gx = onto(px + pz);
  const gy = onto(px - pz);
  const i = Math.min(Math.floor(gx), views - 2);
  const j = Math.min(Math.floor(gy), views - 2);
  const fx = gx - i;
  const fy = gy - j;
  const upper = fx + fy > 1 ? 1 : 0;
  return {
    cells: [upper ? [i + 1, j + 1] : [i, j], [i + 1, j], [i, j + 1]],
    weights: upper ? [fx + fy - 1, 1 - fy, 1 - fx] : [1 - fx - fy, fx, fy],
    record: 2 * (j * (views - 1) + i) + upper,
  };
}

/**
 * The eye as seen from the middle of a palm, in the space of the palm: what picks the three pictures of
 * its sheet. `center` is the middle of the sheet's bounding sphere, from the foot.
 */
export function eyeInPalm(eye: XYZ, {x, z, yaw, scale}: PalmPlace, center: XYZ): XYZ {
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  // the yaw turns the palm about +Y as three.js does: +x of the palm towards -z of the grove
  const dx = eye.x - (x + (cos * center.x + sin * center.z) * scale);
  const dy = eye.y - center.y * scale;
  const dz = eye.z - (z + (cos * center.z - sin * center.x) * scale);
  return {x: cos * dx - sin * dz, y: dy, z: sin * dx + cos * dz};
}

/** The image of a `DataTexture`, as far as it is known. */
export interface HullImage {
  readonly data?: unknown;
  readonly width?: unknown;
  readonly height?: unknown;
}

/**
 * The floats of the texture `impostorHulls` of a sheet of `views × views` pictures, which the library does not
 * document: one row of {@link HULL_TEXELS} texels per triangle of pictures, `2 · (views − 1)²` rows, none
 * wrapped. Throws where the texture is laid out otherwise, before the page reads a row at the wrong place.
 */
export function hullRowsOf(image: HullImage | null | undefined, views: number): Float32Array {
  const data = image?.data;
  if (!(data instanceof Float32Array)) throw new Error('hullRowsOf: the texture of the cuts holds no rows of floats');
  const rows = 2 * (views - 1) ** 2;
  const {width, height} = image!;
  if (width !== HULL_TEXELS || height !== rows) {
    throw new Error(
      `hullRowsOf: the texture of the cuts is ${String(width)} × ${String(height)} texels, not ${HULL_TEXELS} × ${rows} — a row of ${HULL_TEXELS} texels for each of the ${rows} triangles of a sheet of ${views} views`,
    );
  }
  if (data.length !== HULL_TEXELS * rows * 4) {
    throw new Error(
      `hullRowsOf: the texture of the cuts holds ${data.length} floats, not the ${HULL_TEXELS * rows * 4} of ${HULL_TEXELS} × ${rows} texels`,
    );
  }
  return data;
}

/**
 * The cuts of a sheet as tight rectangles, in the layout of `impostorHulls`: in every row the lines lie on
 * the top of the rectangle of that row, the last on its bottom, as the library folds a strip far away.
 * The rectangle texel stays.
 */
export function rectangleHulls(hulls: Float32Array): Float32Array<ArrayBuffer> {
  const rows = new Float32Array(hulls.length);
  for (let row = 0; row < hulls.length; row += HULL_TEXELS * 4) {
    const rectangle = row + (HULL_TEXELS - 1) * 4;
    const [top, left, right, bottom] = hulls.subarray(rectangle, rectangle + 4) as unknown as [number, number, number, number];
    for (let k = 0; k < HULL_LINES; k++) rows.set([k < HULL_LINES - 1 ? top : bottom, left, right, 0], row + k * 4);
    rows.set([top, left, right, bottom], rectangle);
  }
  return rows;
}

/**
 * The share of the square of a sprite that the strip of row `record` covers, or its rectangle where the
 * strip is `far` — less than 16 px high, where the library folds it. Without cuts, the whole square.
 */
export function stripShare(hulls: Float32Array | undefined, record: number, far: boolean): number {
  if (hulls === undefined) return 1;
  const row = record * HULL_TEXELS * 4;
  if (far) {
    const [top, left, right, bottom] = hulls.subarray(row + (HULL_TEXELS - 1) * 4, row + HULL_TEXELS * 4);
    return ((top! - bottom!) * (right! - left!)) / 4;
  }
  let area = 0;
  for (let k = 0; k < HULL_LINES - 1; k++) {
    const [y0, left0, right0] = hulls.subarray(row + k * 4, row + k * 4 + 3);
    const [y1, left1, right1] = hulls.subarray(row + (k + 1) * 4, row + (k + 1) * 4 + 3);
    area += ((y0! - y1!) * (right0! - left0! + right1! - left1!)) / 2;
  }
  // the square spans [−1, 1]²
  return area / 4;
}

/** What the count needs of a sheet: its measures and the cuts the sprites are drawn with, none for the square. */
export interface SheetShape {
  views: number;
  radius: number;
  center: XYZ;
  hulls?: Float32Array;
}

const sphere = new Sphere();
const middle = new Vector3();
const onScreen = new Vector3();

/** how much of `[from, from + size]` lies within `[0, end]` */
const overlap = (from: number, size: number, end: number): number => Math.max(0, Math.min(from + size, end) - Math.max(from, 0));

/**
 * The palms drawn as sprites on a screen of `width × height` device pixels, seen by `camera`, and the
 * area their strips cover on it, in screens: the pixels the sprites shade, each counted as often as a
 * sprite covers it. A palm counts where its square lies on the screen, at least in part, and it is not
 * `hidden` behind its mesh. Its area is that of its strip times the share of its square on the screen,
 * so a strip half off the screen counts half, whatever part of it the screen cuts off. A palm whose middle
 * lies at or behind the camera is left out: its square stands across the direction to the camera, through
 * that middle, behind it.
 */
export function countSprites({
  places,
  shapes,
  hidden,
  camera,
  width,
  height,
}: {
  places: readonly PalmPlace[];
  shapes: readonly SheetShape[];
  hidden: ReadonlySet<number>;
  camera: PerspectiveCamera;
  width: number;
  height: number;
}): {palms: number; screens: number} {
  const eye = camera.getWorldPosition(new Vector3());
  const view = camera.matrixWorldInverse.elements;
  // the height of the screen over that of the view, one unit away
  const pixelsAtOne = (camera.projectionMatrix.elements[5]! * height) / 2;
  let palms = 0;
  let pixels = 0;
  places.forEach((place, index) => {
    if (hidden.has(index)) return;
    const {views, radius, center, hulls} = shapes[place.growth]!;
    const cos = Math.cos(place.yaw);
    const sin = Math.sin(place.yaw);
    middle.set(
      place.x + (cos * center.x + sin * center.z) * place.scale,
      center.y * place.scale,
      place.z + (cos * center.z - sin * center.x) * place.scale,
    );
    const depth = -(view[2]! * middle.x + view[6]! * middle.y + view[10]! * middle.z + view[14]!);
    if (depth <= 0) return;
    const side = (2 * radius * place.scale * pixelsAtOne) / depth;
    onScreen.copy(middle).project(camera);
    const left = ((onScreen.x + 1) / 2) * width - side / 2;
    const top = ((1 - onScreen.y) / 2) * height - side / 2;
    const seen = overlap(left, side, width) * overlap(top, side, height);
    if (seen <= 0) return;
    palms++;
    const {record} = sheetCells(views, eyeInPalm(eye, place, center));
    pixels += seen * stripShare(hulls, record, side < FOLD_BELOW);
  });
  return {palms, screens: pixels / (width * height)};
}

const hit = new Vector3();

/** The palm whose bounding sphere the ray meets first, in front of its origin; none where it meets none. */
export function palmOnRay(ray: Ray, spheres: readonly PalmSphere[]): number | undefined {
  let nearest: number | undefined;
  let nearestDistance = Number.POSITIVE_INFINITY;
  spheres.forEach(({x, y, z, radius}, index) => {
    if (ray.intersectSphere(sphere.set(middle.set(x, y, z), radius), hit) === null) return;
    const distance = hit.distanceTo(ray.origin);
    if (distance < nearestDistance) {
      nearestDistance = distance;
      nearest = index;
    }
  });
  return nearest;
}

const whole = new Intl.NumberFormat('en');

/** The line of numbers under the picture; `gpuMs` is undefined where the device reports no GPU time. */
export function reportLine({
  palms,
  draws,
  triangles,
  screens,
  gpuMs,
}: {
  palms: number;
  draws: number;
  triangles: number;
  screens: number;
  gpuMs: number | undefined;
}): string {
  const tris = triangles >= 1_000_000 ? `${(triangles / 1_000_000).toFixed(2)} M` : whole.format(triangles);
  const gpu = gpuMs === undefined ? 'GPU time not reported' : `GPU ${gpuMs.toFixed(2)} ms`;
  return `${whole.format(palms)} palms · ${whole.format(draws)} draws · ${tris} triangles · ${screens.toFixed(2)} screens shaded · ${gpu}`;
}
