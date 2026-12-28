// Cuts the drawings out of a painted sheet: the green screen goes, what is left falls into one image per
// drawing, in reading order.
import path from 'node:path';
import {Img} from '../lib/image.mjs';
import {ASSETS_SRC, check} from '../lib/output.mjs';
import {decodeImage} from '../lib/png.mjs';

/** The labels are worked out on a mask this many times smaller. */
const CELL = 4;

/** @param {string} name */
export async function readRaw(name) {
  const {width, height, data} = await decodeImage(path.join(ASSETS_SRC, `rooftop-duel/raw/${name}.webp`));
  return new Img(width, height, data);
}

/**
 * Takes the green screen away. Nothing in the drawings is green, so whatever green exceeds red and blue
 * comes from the screen: it lowers the alpha, and it is taken out of the colour.
 * @param {Img} img
 */
export function keyGreen(img) {
  const {data} = img;
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i] ?? 0;
    const g = data[i + 1] ?? 0;
    const b = data[i + 2] ?? 0;
    const spill = g - Math.max(r, b);
    if (spill <= 0) continue;
    // the pure screen exceeds by about a hundred
    const clear = Math.min(1, Math.max(0, (spill - 12) / 70));
    data[i + 1] = Math.max(r, b);
    data[i + 3] = Math.round((data[i + 3] ?? 0) * (1 - clear));
  }
  return img;
}

/**
 * The `count` drawings of a sheet, row by row. A splinter beside a drawing goes with the nearest one.
 * @param {Img} img
 * @param {{count: number, columns: number}} grid
 * @returns {Img[]}
 */
export function splitDrawings(img, {count, columns}) {
  const w = Math.ceil(img.width / CELL);
  const h = Math.ceil(img.height / CELL);
  const solid = new Uint8Array(w * h);
  for (let y = 0; y < img.height; y++) {
    for (let x = 0; x < img.width; x++) {
      if ((img.data[(y * img.width + x) * 4 + 3] ?? 0) > 40) solid[Math.floor(y / CELL) * w + Math.floor(x / CELL)] = 1;
    }
  }
  const label = new Int32Array(w * h).fill(-1);
  /** @type {{id: number, size: number, x: number, y: number, x0: number, x1: number, y0: number, y1: number}[]} */
  const parts = [];
  for (let start = 0; start < solid.length; start++) {
    if (!solid[start] || label[start] !== -1) continue;
    const part = {id: parts.length, size: 0, x: 0, y: 0, x0: w, x1: 0, y0: h, y1: 0};
    const open = [start];
    label[start] = part.id;
    while (open.length > 0) {
      const at = /** @type {number} */ (open.pop());
      const x = at % w;
      const y = (at - x) / w;
      part.size++;
      part.x += x;
      part.y += y;
      part.x0 = Math.min(part.x0, x);
      part.x1 = Math.max(part.x1, x);
      part.y0 = Math.min(part.y0, y);
      part.y1 = Math.max(part.y1, y);
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const [nx, ny] = [x + dx, y + dy];
          const next = ny * w + nx;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h || !solid[next] || label[next] !== -1) continue;
          label[next] = part.id;
          open.push(next);
        }
      }
    }
    part.x /= part.size;
    part.y /= part.size;
    parts.push(part);
  }
  const drawings = [...parts].sort((a, b) => b.size - a.size).slice(0, count);
  check(drawings.length === count, `the sheet holds ${count} drawings`);
  // the rows by the lower edge, which the drawings of a row share, the columns by the middle
  drawings.sort((a, b) => a.y1 - b.y1);
  const rows = Array.from({length: Math.ceil(count / columns)}, (_, row) =>
    drawings.slice(row * columns, (row + 1) * columns).sort((a, b) => a.x - b.x),
  ).flat();

  const owner = parts.map((part) => {
    const own = rows.indexOf(part);
    if (own !== -1) return own;
    let best = -1;
    let least = 40;
    rows.forEach((drawing, i) => {
      const dx = Math.max(drawing.x0 - part.x, 0, part.x - drawing.x1);
      const dy = Math.max(drawing.y0 - part.y, 0, part.y - drawing.y1);
      if (Math.hypot(dx, dy) < least && part.size > 2) {
        best = i;
        least = Math.hypot(dx, dy);
      }
    });
    return best;
  });
  return rows.map((_, i) => {
    const mine = parts.filter(({id}) => owner[id] === i);
    const x0 = Math.max(0, (Math.min(...mine.map((p) => p.x0)) - 1) * CELL);
    const y0 = Math.max(0, (Math.min(...mine.map((p) => p.y0)) - 1) * CELL);
    const x1 = Math.min(img.width, (Math.max(...mine.map((p) => p.x1)) + 2) * CELL);
    const y1 = Math.min(img.height, (Math.max(...mine.map((p) => p.y1)) + 2) * CELL);
    const cut = new Img(x1 - x0, y1 - y0);
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const id = labelNear(label, w, h, Math.floor(x / CELL), Math.floor(y / CELL));
        if (id === -1 || owner[id] !== i) continue;
        const from = (y * img.width + x) * 4;
        cut.data.set(img.data.subarray(from, from + 4), ((y - y0) * cut.width + x - x0) * 4);
      }
    }
    return cut;
  });
}

/** The label of a cell or, for the soft edge around a drawing, of a neighbour. */
/** @param {Int32Array} label @param {number} w @param {number} h @param {number} x @param {number} y */
function labelNear(label, w, h, x, y) {
  const own = label[y * w + x] ?? -1;
  if (own !== -1) return own;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const [nx, ny] = [x + dx, y + dy];
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const id = label[ny * w + nx] ?? -1;
      if (id !== -1) return id;
    }
  }
  return -1;
}
