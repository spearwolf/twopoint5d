import {SeededRandom} from '~demos/utils/seededRandom';

/** A way out of a cell: north is −z, away from the camera; south +z, towards it; west −x, east +x. */
export type Heading = 'north' | 'east' | 'south' | 'west';

const STEPS: Record<Heading, readonly [dc: number, dr: number]> = {
  north: [0, -1],
  east: [1, 0],
  south: [0, 1],
  west: [-1, 0],
};
const HEADINGS = Object.keys(STEPS) as Heading[];
const BACK: Record<Heading, Heading> = {north: 'south', east: 'west', south: 'north', west: 'east'};

/**
 * A maze of `cols` × `rows` cells, carved by a seeded depth-first walk, with `loops` walls taken out
 * afterwards so that the corridors meet in rings and the walkers do not only shuttle. Every cell is
 * reachable. The walls lie on the edges of the cells:
 *
 * - `across[r][c]` — the wall along x on the north edge of row `r`, `r` from 0 to `rows`;
 * - `along[r][c]` — the wall along z on the west edge of column `c`, `c` from 0 to `cols`.
 */
export class Maze {
  readonly across: boolean[][];
  readonly along: boolean[][];

  constructor(
    readonly cols: number,
    readonly rows: number,
    seed: number,
    loops: number,
  ) {
    this.across = Array.from({length: rows + 1}, () => Array<boolean>(cols).fill(true));
    this.along = Array.from({length: rows}, () => Array<boolean>(cols + 1).fill(true));
    const random = new SeededRandom(seed);
    const pick = <T>(items: readonly T[]): T => items[Math.floor(random.next() * items.length)]!;

    const seen = Array.from({length: rows}, () => Array<boolean>(cols).fill(false));
    const stack: [number, number][] = [[0, 0]];
    seen[0]![0] = true;
    while (stack.length > 0) {
      const [c, r] = stack[stack.length - 1]!;
      const fresh = HEADINGS.filter((h) => {
        const [nc, nr] = [c + STEPS[h][0], r + STEPS[h][1]];
        return this.inside(nc, nr) && !seen[nr]![nc];
      });
      if (fresh.length === 0) {
        stack.pop();
        continue;
      }
      const heading = pick(fresh);
      this.#setWall(c, r, heading, false);
      const next: [number, number] = [c + STEPS[heading][0], r + STEPS[heading][1]];
      seen[next[1]]![next[0]] = true;
      stack.push(next);
    }

    for (let taken = 0, tries = 0; taken < loops && tries < loops * 20; tries++) {
      const c = Math.floor(random.next() * cols);
      const r = Math.floor(random.next() * rows);
      const heading = pick(HEADINGS);
      if (this.inside(c + STEPS[heading][0], r + STEPS[heading][1]) && !this.isOpen(c, r, heading)) {
        this.#setWall(c, r, heading, false);
        taken++;
      }
    }
  }

  inside(c: number, r: number): boolean {
    return c >= 0 && c < this.cols && r >= 0 && r < this.rows;
  }

  /** Whether a walker in cell `(c, r)` can go `heading`. */
  isOpen(c: number, r: number, heading: Heading): boolean {
    const [dc, dr] = STEPS[heading];
    if (!this.inside(c + dc, r + dr)) return false;
    if (heading === 'north') return !this.across[r]![c];
    if (heading === 'south') return !this.across[r + 1]![c];
    if (heading === 'west') return !this.along[r]![c];
    return !this.along[r]![c + 1];
  }

  #setWall(c: number, r: number, heading: Heading, wall: boolean): void {
    if (heading === 'north') this.across[r]![c] = wall;
    else if (heading === 'south') this.across[r + 1]![c] = wall;
    else if (heading === 'west') this.along[r]![c] = wall;
    else this.along[r]![c + 1] = wall;
  }
}

/**
 * A figure that walks the corridors of a maze from cell centre to cell centre. At each centre it
 * takes a way out at random, never the way back unless the cell is a dead end. Positions are in
 * cells; the caller maps them into the world.
 */
export class Walker {
  /** The cell the walker left, and the share of the way to the next one it has gone. */
  #c: number;
  #r: number;
  #t = 0;
  heading: Heading;
  /** Metres walked, for the frame of the walk cycle. */
  distance = 0;

  constructor(
    readonly maze: Maze,
    c: number,
    r: number,
    readonly random: SeededRandom,
  ) {
    this.#c = c;
    this.#r = r;
    this.heading = this.#choose(undefined);
  }

  /** The cell position, fractional while between two centres. */
  get c(): number {
    return this.#c + STEPS[this.heading][0] * this.#t;
  }

  get r(): number {
    return this.#r + STEPS[this.heading][1] * this.#t;
  }

  /** Walks `cells` cell lengths on; answers whether it passed the centre of a cell. */
  walk(cells: number, cellSize: number): boolean {
    this.distance += cells * cellSize;
    this.#t += cells;
    let passed = false;
    while (this.#t >= 1) {
      this.#t -= 1;
      this.#c += STEPS[this.heading][0];
      this.#r += STEPS[this.heading][1];
      this.heading = this.#choose(BACK[this.heading]);
      passed = true;
    }
    return passed;
  }

  /** Steps back onto the centre of the cell it last passed, the way on it chose kept. */
  halt(): void {
    this.#t = 0;
  }

  #choose(back: Heading | undefined): Heading {
    const open = HEADINGS.filter((h) => this.maze.isOpen(this.#c, this.#r, h));
    const ahead = open.filter((h) => h !== back);
    const choices = ahead.length > 0 ? ahead : open;
    return choices[Math.floor(this.random.next() * choices.length)]!;
  }
}
