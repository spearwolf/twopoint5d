// The path of PixelEdge.astro, worked out as the page is built: the same seed, the same tear.
import {SeededRandom} from '~demos/utils/seededRandom';

/**
 * Blocks of 1 × 1 on a grid of `columns` × `rows`, `y` down, as one SVG path: the last row whole, every
 * row above it with fewer blocks than the one below. A block has company below it more often than not,
 * so the tear grows out of its lower edge in clumps rather than as noise.
 */
export function tornPixels(columns: number, rows: number, seed: number): string {
  const random = new SeededRandom(seed);
  let below: boolean[] = Array.from({length: columns}, () => true);
  let path = '';
  for (let y = rows - 1; y >= 0; y--) {
    // the share of the row a block with one below it, and one without, is filled at
    const height = (rows - 1 - y) / rows;
    const row = below.map((held) => y === rows - 1 || random.range(0, 1) < (held ? 0.82 - 0.4 * height : 0.09));
    for (let x = 0; x < columns; x++) {
      if (!row[x]) continue;
      let end = x + 1;
      while (end < columns && row[end]) end++;
      path += `M${x} ${y}H${end}V${y + 1}H${x}Z`;
      x = end;
    }
    below = row;
  }
  return path;
}
