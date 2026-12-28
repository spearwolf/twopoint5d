import {BufferAttribute, BufferGeometry, Vector3} from 'three/webgpu';

/** The ages a piece belongs to, as (neon, dead, solar): 1 or 0 each. */
export type InAges = readonly [neon: number, dead: number, solar: number];

export const ALWAYS: InAges = [1, 1, 1];

/** A rectangle of a picture, from its lower left corner: `[u, v, width, height]`, 0 to 1. */
export type Patch = readonly [u: number, v: number, width: number, height: number];

/** A cell of the painted sheets of 4 × 4, counted from the upper left; `part` cuts a piece out of it. */
export function cell(index: number, part: Patch = [0, 0, 1, 1]): Patch {
  const [column, row] = [index % 4, Math.floor(index / 4)];
  // two texels in, or the neighbour would shine through at the rim
  const inset = 2 / 2048;
  const side = 0.25 - inset * 2;
  return [column / 4 + inset + part[0] * side, (3 - row) / 4 + inset + part[1] * side, part[2] * side, part[3] * side];
}

/** What is told of every corner: the neon that falls on it, and how far it is gone in the ruined ages. */
export interface Weathering {
  /** The neon at a point facing `normal`, added to `into` as red, green and blue. */
  neonAt(point: Vector3, normal: Vector3, into: Vector3): void;
  /** Above 0 the point is gone once the city is dead, in units of about 3 m; below 0 it stands. */
  goneAt(point: Vector3): number;
}

/** the brightest neon a corner holds; a byte stands for this */
export const NEON_RANGE = 4;

/**
 * Collects quads into one geometry. The city is some thousand pieces in four meshes: what a mirror draws a second time
 * should be few draw calls. Each corner knows the middle of its piece and the ages of it, so that a piece comes and goes
 * as a whole.
 */
export class Kit {
  readonly #positions: number[] = [];
  readonly #normals: number[] = [];
  readonly #uvs: number[] = [];
  readonly #centres: number[] = [];
  readonly #ages: number[] = [];
  readonly #marks: number[] = [];
  readonly #index: number[] = [];
  readonly #weathering: Weathering;
  readonly #centre = new Vector3();
  #piece: InAges = ALWAYS;
  #open = 1;
  #lasting = false;

  constructor(weathering: Weathering) {
    this.#weathering = weathering;
  }

  /** What follows belongs to one piece around `centre`. `lasting` pieces are spared by the ruin. */
  piece(centre: Vector3, ages: InAges = ALWAYS, lasting = false): this {
    this.#centre.copy(centre);
    this.#piece = ages;
    this.#lasting = lasting;
    return this;
  }

  /** How open what follows lies to the sky, 1 to 0. */
  open(open: number): this {
    this.#open = open;
    return this;
  }

  /** A quad from its corners, counterclockwise from the lower left one; `patch` is laid onto it, `flip` mirrors it. */
  quad(a: Vector3, b: Vector3, c: Vector3, d: Vector3, [u, v, w, h]: Patch, flip = false): this {
    const normal = new Vector3().subVectors(b, a).cross(new Vector3().subVectors(d, a)).normalize();
    const first = this.#positions.length / 3;
    const [left, right] = flip ? [u + w, u] : [u, u + w];
    this.#corner(a, normal, left, v);
    this.#corner(b, normal, right, v);
    this.#corner(c, normal, right, v + h);
    this.#corner(d, normal, left, v + h);
    this.#index.push(first, first + 1, first + 2, first, first + 2, first + 3);
    return this;
  }

  /**
   * A box between two corners, its faces cut into patches of at most `step` metres, so that the paint keeps its size.
   * The faces that look along one of `hidden` are left out: nobody sees the back of what stands at a wall.
   */
  box(
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    patch: Patch,
    step = 3,
    hidden: readonly Vector3[] = [],
  ): this {
    const v = (x: number, y: number, z: number) => new Vector3(x, y, z);
    this.#face(v(x0, y0, z1), v(x1 - x0, 0, 0), v(0, y1 - y0, 0), patch, step, hidden);
    this.#face(v(x1, y0, z0), v(x0 - x1, 0, 0), v(0, y1 - y0, 0), patch, step, hidden);
    this.#face(v(x1, y0, z1), v(0, 0, z0 - z1), v(0, y1 - y0, 0), patch, step, hidden);
    this.#face(v(x0, y0, z0), v(0, 0, z1 - z0), v(0, y1 - y0, 0), patch, step, hidden);
    this.#face(v(x0, y1, z1), v(x1 - x0, 0, 0), v(0, 0, z0 - z1), patch, step, hidden);
    this.#face(v(x0, y0, z0), v(x1 - x0, 0, 0), v(0, 0, z1 - z0), patch, step, hidden);
    return this;
  }

  /** A rod between two points: three sides, enough for a cable or a rail. */
  rod(from: Vector3, to: Vector3, radius: number, patch: Patch): this {
    const along = new Vector3().subVectors(to, from);
    const side = new Vector3(0, 1, 0).cross(along);
    if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
    side.setLength(radius);
    const up = new Vector3().crossVectors(along, side).setLength(radius);
    const ring = [0, 1, 2].map((i) => {
      const angle = (i * Math.PI * 2) / 3;
      return side.clone().multiplyScalar(Math.cos(angle)).addScaledVector(up, Math.sin(angle));
    });
    for (let i = 0; i < 3; i++) {
      const [p, q] = [ring[i]!, ring[(i + 1) % 3]!];
      this.quad(from.clone().add(q), from.clone().add(p), to.clone().add(p), to.clone().add(q), patch);
    }
    return this;
  }

  build(): BufferGeometry {
    const geometry = new BufferGeometry();
    const floats = (name: string, values: number[], size: number) =>
      geometry.setAttribute(name, new BufferAttribute(new Float32Array(values), size));
    const bytes = (name: string, values: number[]) =>
      geometry.setAttribute(name, new BufferAttribute(new Uint8Array(values), 4, true));
    floats('position', this.#positions, 3);
    floats('normal', this.#normals, 3);
    floats('uv', this.#uvs, 2);
    floats('centre', this.#centres, 3);
    bytes('ages', this.#ages);
    bytes('marks', this.#marks);
    geometry.setIndex(this.#index);
    geometry.computeBoundingSphere();
    return geometry;
  }

  #corner(point: Vector3, normal: Vector3, u: number, v: number): void {
    this.#positions.push(point.x, point.y, point.z);
    this.#normals.push(normal.x, normal.y, normal.z);
    this.#uvs.push(u, v);
    this.#centres.push(this.#centre.x, this.#centre.y, this.#centre.z);
    const byte = (value: number) => Math.round(Math.min(1, Math.max(0, value)) * 255);
    this.#ages.push(...this.#piece.map(byte), byte(this.#open));
    const neon = new Vector3();
    this.#weathering.neonAt(point, normal, neon);
    const gone = this.#lasting ? -1 : this.#weathering.goneAt(point);
    this.#marks.push(byte(neon.x / NEON_RANGE), byte(neon.y / NEON_RANGE), byte(neon.z / NEON_RANGE), byte(gone * 0.5 + 0.5));
  }

  #face(corner: Vector3, along: Vector3, up: Vector3, [u, v, w, h]: Patch, step: number, hidden: readonly Vector3[]): void {
    const looks = new Vector3().crossVectors(along, up).normalize();
    if (hidden.some((way) => way.dot(looks) > 0.9)) return;
    const [columns, rows] = [Math.max(1, Math.ceil(along.length() / step)), Math.max(1, Math.ceil(up.length() / step))];
    const [dx, dy] = [along.clone().divideScalar(columns), up.clone().divideScalar(rows)];
    const [shareX, shareY] = [Math.min(1, dx.length() / step), Math.min(1, dy.length() / step)];
    const patch: Patch = [u, v, w * shareX, h * shareY];
    for (let i = 0; i < columns; i++) {
      for (let j = 0; j < rows; j++) {
        const a = corner.clone().addScaledVector(dx, i).addScaledVector(dy, j);
        const b = a.clone().add(dx);
        this.quad(a, b, b.clone().add(dy), a.clone().add(dy), patch);
      }
    }
  }
}
