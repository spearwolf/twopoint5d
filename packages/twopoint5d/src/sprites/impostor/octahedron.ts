import {abs, add, clamp, div, float, floor, length, max, min, mul, normalize, select, sub, vec2, vec3} from 'three/tsl';
import type {Node, Vector3} from 'three/webgpu';
import {Vector2} from 'three/webgpu';

// below this sum of |x| + y + |z| a direction counts as none and answers the zenith; far above
// the smallest normal float, so that the division in the shader stays finite
const NO_LENGTH = 1e-20;

// the length across the horizon below which the right of a view is undefined: straight up
const ZENITH = 1e-6;

/**
 * The hemi-octahedral map: the cell of the sheet a direction belongs to, as `uv` in [−1, 1]². A
 * direction below the horizon is taken at the horizon, no direction at the zenith.
 *
 * @internal
 */
export function encodeView(d: {x: number; y: number; z: number}, out: Vector2): Vector2 {
  const x = d.x;
  const z = d.z;
  const size = Math.abs(x) + Math.max(d.y, 0) + Math.abs(z);
  if (size < NO_LENGTH) return out.set(0, 0);
  const px = x / size;
  const pz = z / size;
  return out.set(px + pz, px - pz);
}

/**
 * The unit direction the cell at `uv` in [−1, 1]² was taken from, y ≥ 0; the inverse of
 * {@link encodeView}.
 *
 * @internal
 */
export function decodeView(u: number, v: number, out: Vector3): Vector3 {
  const px = (u + v) / 2;
  const pz = (u - v) / 2;
  return out.set(px, Math.max(1 - Math.abs(px) - Math.abs(pz), 0), pz).normalize();
}

/**
 * The right and up of the picture taken from the unit direction `d`, which looks along `-d`: right
 * runs along the horizon, up is `d × right`, so that right, up and `d` are right-handed. At the
 * zenith there is no horizon to run along, right is the x axis.
 *
 * @internal
 */
export function viewBasis(d: Vector3, right: Vector3, up: Vector3): void {
  const {x, y, z} = d;
  const size = Math.hypot(x, z);
  if (size < ZENITH) {
    right.set(1, 0, 0);
    up.set(0, 0, -1);
    return;
  }
  const rx = z / size;
  const rz = -x / size;
  right.set(rx, 0, rz);
  up.set(y * rz, z * rx - x * rz, -y * rx);
}

/** The direction cell `(i, j)` of a sheet of `views × views` pictures was taken from. @internal */
export function cellDirection(views: number, i: number, j: number, out: Vector3): Vector3 {
  return decodeView((2 * i) / (views - 1) - 1, (2 * j) / (views - 1) - 1, out);
}

/**
 * The three cells that carry a direction, and how much each one weighs. `i` and `j` are the corner
 * of the square of the cells it falls in, `upper` the half of that square cut by its diagonal.
 *
 * @internal
 */
export interface ViewTriangle {
  i: number;
  j: number;
  upper: 0 | 1;
  cells: [number, number][];
  weights: [number, number, number];
}

const uv = new Vector2();

// The sheet ends at its border, and the sum of a direction at the horizon may round past it: such a
// direction would fall into a square that does not exist, and take the cut of one
const ontoSheet = (u: number, views: number): number => Math.min(Math.max((u * 0.5 + 0.5) * (views - 1), 0), views - 1);

/**
 * The triangle of three neighbouring cells the direction `d` falls into, with its barycentric
 * weights. At a border the weight of the cell that changes is 0, so the blend is continuous.
 *
 * @internal
 */
export function viewTriangle(views: number, d: Vector3): ViewTriangle {
  encodeView(d, uv);
  const gx = ontoSheet(uv.x, views);
  const gy = ontoSheet(uv.y, views);
  const i = Math.min(Math.floor(gx), views - 2);
  const j = Math.min(Math.floor(gy), views - 2);
  const fx = gx - i;
  const fy = gy - j;
  const upper = fx + fy > 1 ? 1 : 0;
  return {
    i,
    j,
    upper,
    cells: [upper ? [i + 1, j + 1] : [i, j], [i + 1, j], [i, j + 1]],
    weights: upper ? [fx + fy - 1, 1 - fy, 1 - fx] : [1 - fx - fy, fx, fy],
  };
}

/** The index of a triangle of the sheet, the order a mesh of `views − 1` squares of two triangles each has. @internal */
export const triangleIndex = (views: number, i: number, j: number, upper: 0 | 1): number => 2 * (j * (views - 1) + i) + upper;

/** {@link encodeView} for the shader. @internal */
export const encodeViewNode = (d: Node<'vec3'>): Node<'vec2'> => {
  const size = max(add(add(abs(d.x), max(d.y, 0)), abs(d.z)), NO_LENGTH);
  const px = div(d.x, size);
  const pz = div(d.z, size);
  return vec2(add(px, pz), sub(px, pz)) as unknown as Node<'vec2'>;
};

/** {@link decodeView} for the shader. @internal */
export const decodeViewNode = (uv: Node<'vec2'>): Node<'vec3'> => {
  const px = mul(add(uv.x, uv.y), 0.5);
  const pz = mul(sub(uv.x, uv.y), 0.5);
  return normalize(vec3(px, max(sub(sub(1, abs(px)), abs(pz)), 0), pz)) as unknown as Node<'vec3'>;
};

/** The right of {@link viewBasis} for the shader. @internal */
export const viewRightNode = (d: Node<'vec3'>): Node<'vec3'> => {
  const size = length(vec2(d.x, d.z));
  return select(
    size.lessThan(ZENITH),
    vec3(1, 0, 0),
    vec3(div(d.z, max(size, ZENITH)), 0, div(mul(d.x, -1), max(size, ZENITH))),
  ) as unknown as Node<'vec3'>;
};

/**
 * {@link viewTriangle} for the shader, with the cells in the sheet, the weights and the `record` of
 * the triangle, its {@link triangleIndex}.
 *
 * @internal
 */
export const viewTriangleNode = (
  views: Node<'float'>,
  d: Node<'vec3'>,
): {cells: [Node<'vec2'>, Node<'vec2'>, Node<'vec2'>]; weights: Node<'vec3'>; record: Node<'float'>} => {
  // held to the sheet, as ontoSheet() does
  const g = clamp(mul(add(mul(encodeViewNode(d), 0.5), 0.5), sub(views, 1)), 0, sub(views, 1));
  const c = min(floor(g), sub(views, 2)) as unknown as Node<'vec2'>;
  const f = sub(g, c);
  const total = add(f.x, f.y);
  const upper = float(1).lessThan(total);
  const pick = <T extends 'float' | 'vec2'>(ifUpper: Node<T>, ifLower: Node<T>) =>
    select(upper, ifUpper, ifLower) as unknown as Node<T>;
  return {
    cells: [add(c, pick(vec2(1, 1), vec2(0, 0))), add(c, vec2(1, 0)), add(c, vec2(0, 1))] as unknown as [
      Node<'vec2'>,
      Node<'vec2'>,
      Node<'vec2'>,
    ],
    weights: vec3(pick(sub(total, 1), sub(1, total)), pick(sub(1, f.y), f.x), pick(sub(1, f.x), f.y)) as unknown as Node<'vec3'>,
    record: add(mul(2, add(mul(c.y, sub(views, 1)), c.x)), pick(float(1), float(0))) as unknown as Node<'float'>,
  };
};
