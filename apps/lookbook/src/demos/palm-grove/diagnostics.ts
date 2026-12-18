import {Frustum, Matrix4, type PerspectiveCamera, type Ray, Sphere, Vector3} from 'three/webgpu';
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

/** texels per row of `impostorHull`: nine lines and the rectangle */
const HULL_TEXELS = 10;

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
  /** the row of `impostorHull` for the three */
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

/**
 * The cuts of a sheet as tight rectangles, in the layout of `impostorHull`: in every row the lines lie on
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

const frustum = new Frustum();
const viewProjection = new Matrix4();
const sphere = new Sphere();
const middle = new Vector3();

/**
 * The palms drawn as sprites in the view of `camera`, and the area their strips cover on a screen of
 * `width × height` device pixels, in screens: the pixels the sprites shade, each counted as often as a
 * sprite covers it. A palm counts where its bounding sphere meets the view, and is not `hidden` behind
 * its mesh.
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
  frustum.setFromProjectionMatrix(viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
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
    if (!frustum.intersectsSphere(sphere.set(middle, radius * place.scale))) return;
    palms++;
    const depth = -(view[2]! * middle.x + view[6]! * middle.y + view[10]! * middle.z + view[14]!);
    if (depth <= 0) return;
    const side = (2 * radius * place.scale * pixelsAtOne) / depth;
    const {record} = sheetCells(views, eyeInPalm(eye, place, center));
    pixels += side * side * stripShare(hulls, record, side < FOLD_BELOW);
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
