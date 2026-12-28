/** What a cloth feels at a place: the speed of the air. The page answers it out of `gustAt()`. */
export type AirAt = (x: number, z: number, out: {x: number; y: number; z: number}) => void;

export interface ClothOptions {
  /** 1 is a rope, or a ribbon whoever draws it lays across the rope */
  readonly columns: number;
  readonly rows: number;
  /** across at the upper edge and at the lower one, and how far down it hangs */
  readonly width: readonly [top: number, bottom: number];
  readonly length: number;
  /** how eagerly it takes on the speed of the air, a second: silk 3, a heavy coat 1 */
  readonly drag: number;
  /** 0 to 1: how much of its depth it keeps from one step to the next — a cloth that shows its face to the eye keeps less */
  readonly depth?: number;
  /** nothing falls through this height */
  readonly floor?: number;
}

const GRAVITY = -9.8;
const STEP = 1 / 120;
const MOST_STEPS = 6;
const ROUNDS = 5;

/**
 * A cloth of points on strings, held by its upper row. A `Wind` bends what is fixed at one end and stays where it
 * is; what is tied to a body that runs, jumps and turns swings by itself, and is pushed by the same gusts.
 */
export class Cloth {
  readonly columns: number;
  readonly rows: number;
  /** how wide it was cut, at the upper edge and at the lower one */
  readonly width: readonly [top: number, bottom: number];
  /** x, y, z of every point, row by row from the held edge */
  readonly points: Float32Array;

  readonly #before: Float32Array;
  /** two points are never farther apart than `length`, and never closer than `least` */
  readonly #strings: {a: number; b: number; length: number; least: number}[] = [];
  readonly #drag: number;
  readonly #floor: number;
  readonly #depth: number;
  readonly #air = {x: 0, y: 0, z: 0};
  #rest = 0;

  constructor({columns, rows, width, length, drag, depth = 1, floor = Number.NEGATIVE_INFINITY}: ClothOptions) {
    this.columns = columns;
    this.rows = rows;
    this.width = width;
    this.#drag = drag;
    this.#floor = floor;
    this.#depth = depth;
    this.points = new Float32Array(columns * rows * 3);
    this.#before = new Float32Array(this.points.length);

    const place = (column: number, row: number): [number, number] => {
      const down = row / (rows - 1);
      const across = width[0] + (width[1] - width[0]) * down;
      return [columns === 1 ? 0 : (column / (columns - 1) - 0.5) * across, -down * length];
    };
    const tie = (column: number, row: number, toColumn: number, toRow: number, stiffness = 0) => {
      if (toColumn < 0 || toColumn >= columns || toRow >= rows) return;
      const [ax, ay] = place(column, row);
      const [bx, by] = place(toColumn, toRow);
      const length = Math.hypot(ax - bx, ay - by);
      this.#strings.push({a: row * columns + column, b: toRow * columns + toColumn, length, least: length * stiffness});
    };
    for (let row = 0; row < rows; row++) {
      for (let column = 0; column < columns; column++) {
        tie(column, row, column, row + 1);
        // across it keeps its width: a ribbon that is no thread
        tie(column, row, column + 1, row, 1);
        tie(column, row, column + 1, row + 1);
        tie(column, row, column - 1, row + 1);
        // over two rows it gives way to a curve, and to no sharp fold
        tie(column, row, column, row + 2, 0.7);
        const [x, y] = place(column, row);
        this.points.set([x, y, 0], (row * columns + column) * 3);
      }
    }
    this.#before.set(this.points);
  }

  /** Holds the upper edge from one place to another; the points between them spread evenly. */
  hold(ax: number, ay: number, az: number, bx: number, by: number, bz: number): void {
    for (let column = 0; column < this.columns; column++) {
      const t = this.columns === 1 ? 0 : column / (this.columns - 1);
      const at = column * 3;
      this.points[at] = this.#before[at] = ax + (bx - ax) * t;
      this.points[at + 1] = this.#before[at + 1] = ay + (by - ay) * t;
      this.points[at + 2] = this.#before[at + 2] = az + (bz - az) * t;
    }
  }

  /** Lets it hang still below its upper edge: after a jump cut, or it would be dragged across the picture. */
  drop(): void {
    for (let i = this.columns; i < this.columns * this.rows; i++) {
      const above = (i - this.columns) * 3;
      this.points[i * 3] = this.points[above] ?? 0;
      this.points[i * 3 + 1] = (this.points[above + 1] ?? 0) - 0.08;
      this.points[i * 3 + 2] = this.points[above + 2] ?? 0;
    }
    this.#before.set(this.points);
  }

  update(seconds: number, airAt: AirAt): void {
    this.#rest = Math.min(this.#rest + seconds, STEP * MOST_STEPS);
    while (this.#rest >= STEP) {
      this.#rest -= STEP;
      this.#swing(airAt);
      for (let round = 0; round < ROUNDS; round++) this.#pull();
    }
  }

  #swing(airAt: AirAt): void {
    const {points, columns, rows} = this;
    const before = this.#before;
    const air = this.#air;
    const drag = this.#drag * STEP;
    for (let row = 1; row < rows; row++) {
      // the gust is read once a row: a cloth is narrow, and a front runs down a long scarf
      const middle = (row * columns + (columns >> 1)) * 3;
      airAt(points[middle] ?? 0, points[middle + 2] ?? 0, air);
      for (let column = 0; column < columns; column++) {
        const at = (row * columns + column) * 3;
        for (let axis = 0; axis < 3; axis++) {
          const now = points[at + axis] ?? 0;
          let way = now - (before[at + axis] ?? 0);
          const wind = (axis === 0 ? air.x : axis === 1 ? air.y : air.z) * STEP;
          way += (wind - way) * drag;
          if (axis === 1) way += GRAVITY * STEP * STEP;
          before[at + axis] = now;
          points[at + axis] = now + way;
        }
        const held = points[2] ?? 0;
        points[at + 2] = held + ((points[at + 2] ?? 0) - held) * this.#depth;
        if ((points[at + 1] ?? 0) < this.#floor) points[at + 1] = this.#floor;
      }
    }
  }

  #pull(): void {
    const {points, columns} = this;
    for (const {a, b, length, least} of this.#strings) {
      const from = a * 3;
      const to = b * 3;
      const dx = (points[to] ?? 0) - (points[from] ?? 0);
      const dy = (points[to + 1] ?? 0) - (points[from + 1] ?? 0);
      const dz = (points[to + 2] ?? 0) - (points[from + 2] ?? 0);
      const apart = Math.hypot(dx, dy, dz) || 1e-6;
      const held = a < columns;
      // a held point gives nothing, its neighbour all of it
      if (held && b < columns) continue;
      const wanted = Math.max(least, Math.min(length, apart));
      if (wanted === apart) continue;
      const share = ((apart - wanted) / apart) * (held ? 1 : 0.5);
      if (!held) {
        points[from] = (points[from] ?? 0) + dx * share;
        points[from + 1] = (points[from + 1] ?? 0) + dy * share;
        points[from + 2] = (points[from + 2] ?? 0) + dz * share;
      }
      points[to] = (points[to] ?? 0) - dx * share;
      points[to + 1] = (points[to + 1] ?? 0) - dy * share;
      points[to + 2] = (points[to + 2] ?? 0) - dz * share;
    }
  }
}
