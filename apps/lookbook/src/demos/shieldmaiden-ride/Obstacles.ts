import type {Obstacles as Blocking} from './Ride';

/** the side of a cell of the grid, in metres; no obstacle is wider */
const CELL = 16;

/** The trunks, stones and walls on the ground as circles, kept in a grid. They come and go with the squares of the land. */
export class Obstacles implements Blocking {
  readonly #cells = new Map<string, {x: number; z: number; radius: number}[]>();

  add(x: number, z: number, radius: number): void {
    const key = `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`;
    const cell = this.#cells.get(key);
    if (cell) cell.push({x, z, radius});
    else this.#cells.set(key, [{x, z, radius}]);
  }

  /** Takes a circle away that was added with the same numbers. */
  remove(x: number, z: number, radius: number): void {
    const key = `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`;
    const cell = this.#cells.get(key);
    const at = cell?.findIndex((circle) => circle.x === x && circle.z === z && circle.radius === radius) ?? -1;
    if (cell === undefined || at < 0) return;
    cell.splice(at, 1);
    if (cell.length === 0) this.#cells.delete(key);
  }

  pushOut(place: {x: number; z: number}, radius: number): boolean {
    let pushed = false;
    const i = Math.floor(place.x / CELL);
    const j = Math.floor(place.z / CELL);
    for (let dj = -1; dj <= 1; dj++) {
      for (let di = -1; di <= 1; di++) {
        for (const circle of this.#cells.get(`${i + di},${j + dj}`) ?? []) {
          const dx = place.x - circle.x;
          const dz = place.z - circle.z;
          const least = circle.radius + radius;
          const away = Math.hypot(dx, dz);
          if (away >= least) continue;
          // from the very middle there is no way out but one of its own
          place.x = circle.x + (away > 1e-6 ? dx / away : 1) * least;
          place.z = circle.z + (away > 1e-6 ? dz / away : 0) * least;
          pushed = true;
        }
      }
    }
    return pushed;
  }
}
