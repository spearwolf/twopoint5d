import type {IMap2DTileDataProvider} from '@spearwolf/twopoint5d';

export const TILE = 64;
export const COLS = 96;
export const ROWS = 18;
export const TOP = 8 * TILE; // y of the upper edge of row 0; the street surface is y = 0
export const WIDTH = COLS * TILE;

const STREET_ROW = 8;
const GAPS = [30, 31, 60, 61];

// [first column, length, height of the surface in tiles]: one-way beams
const BEAMS: [number, number, number][] = [
  [12, 4, 3], [19, 4, 5], [29, 4, 3], [44, 3, 3], [49, 5, 5], [59, 4, 3], [72, 4, 3], [78, 3, 5],
];
// [column, height in tiles]: solid crates
const CRATES: [number, number][] = [[9, 1], [25, 1], [26, 2], [40, 1], [55, 2], [56, 1], [68, 1], [86, 1], [87, 2]];

const grid = new Uint32Array(COLS * ROWS);
const set = (col: number, row: number, id: number) => (grid[row * COLS + col] = id);
const isGap = (col: number) => col < 0 || col >= COLS || GAPS.includes(col);

for (let col = 0; col < COLS; col++) {
  if (isGap(col)) continue;
  set(col, STREET_ROW, isGap(col - 1) ? 1 : isGap(col + 1) ? 4 : col % 11 === 5 ? 3 : 2);
  for (let row = STREET_ROW + 1; row < ROWS; row++) {
    set(col, row, isGap(col - 1) ? 5 : isGap(col + 1) ? 8 : (col * 7 + row * 3) % 13 === 0 ? 7 : 6);
  }
}
for (const col of [3, 4, 5, 34, 35, 36, 65, 66, 91, 92, 93]) set(col, STREET_ROW - 1, 15); // fence
for (const [first, length, height] of BEAMS) {
  const row = STREET_ROW - height;
  for (let i = 0; i < length; i++) set(first + i, row, i === 0 ? 9 : i === length - 1 ? 11 : 10);
  // scaffold below both ends
  for (const col of [first, first + length - 1]) {
    if (isGap(col)) continue;
    for (let r = row + 1; r < STREET_ROW; r++) set(col, r, 12);
  }
}
for (const [col, height] of CRATES) {
  for (let i = 0; i < height; i++) set(col, STREET_ROW - 1 - i, (col + i) % 2 ? 14 : 13);
}
// neon signs hang below the beams
for (const [col, row] of [[13, 6], [20, 4], [50, 4], [73, 6]]) set(col, row, 16);

const idAt = (col: number, row: number) => (col >= 0 && col < COLS && row >= 0 && row < ROWS ? grid[row * COLS + col] : 0);

export const tileData: IMap2DTileDataProvider = {
  getTileIdAt: idAt,
  getTileIdsWithin(left, top, width, height, target = new Uint32Array(width * height)) {
    for (let j = 0; j < height; j++) {
      for (let i = 0; i < width; i++) target[j * width + i] = idAt(left + i, top + j);
    }
    return target;
  },
};

export interface Body {
  x: number;
  y: number;
  vy: number;
  onGround: boolean;
}

const isCrate = (id: number) => id === 13 || id === 14;
const at = (x: number, y: number) => idAt(Math.floor(x / TILE), Math.floor((TOP - y) / TILE));

export const hasGround = (x: number) => !isGap(Math.floor(x / TILE));

const crateBeside = (x: number, y: number, half: number) =>
  [x - half, x + half].some((px) => isCrate(at(px, y + 2)) || isCrate(at(px, y + TILE)));

/** Moves a body against the level: crates are solid, street and beams carry from above. */
export function move(body: Body, dx: number, dt: number, half: number): boolean {
  let blocked = false;
  const nx = Math.min(WIDTH - half, Math.max(half, body.x + dx));
  if (crateBeside(nx, body.y, half) && !crateBeside(body.x, body.y, half)) blocked = true;
  else body.x = nx;

  body.vy = Math.max(-1400, body.vy - 2200 * dt);
  const ny = body.y + body.vy * dt;
  body.onGround = false;
  if (body.vy <= 0) {
    // the highest surface the feet cross in this step
    const first = Math.ceil(ny / TILE) * TILE;
    for (let top = Math.floor(body.y / TILE) * TILE; top >= first; top -= TILE) {
      const carries = [body.x - half, body.x, body.x + half].some((px) => {
        const id = at(px, top - 1);
        return (id >= 1 && id <= 4) || (id >= 9 && id <= 11) || isCrate(id);
      });
      if (carries) {
        body.y = top;
        body.vy = 0;
        body.onGround = true;
        return blocked;
      }
    }
  }
  body.y = ny;
  return blocked;
}
