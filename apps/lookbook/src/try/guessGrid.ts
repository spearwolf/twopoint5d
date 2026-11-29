/** What the page takes a sheet's grid to be, and the evidence it went by. */
export interface GridGuess {
  tileWidth: number;
  tileHeight: number;
  margin: number;
  spacing: number;
  source: 'file-name' | 'gutters' | 'strip' | 'common-size' | 'whole';
}

/** A dropped image: its name, its size and, when read from the pixels, which columns and rows are fully transparent. */
export interface GridImage {
  name: string;
  width: number;
  height: number;
  emptyColumns?: readonly boolean[];
  emptyRows?: readonly boolean[];
}

const COMMON_SIZES = [128, 96, 64, 48, 32, 24, 16];

/** A run of equal flags: where it starts, how long it is and whether its lines are empty. */
interface Run {
  start: number;
  length: number;
  empty: boolean;
}

const runsOf = (flags: readonly boolean[]): Run[] => {
  const runs: Run[] = [];
  for (let i = 0; i < flags.length; i++) {
    const empty = flags[i] === true;
    const last = runs[runs.length - 1];
    if (last && last.empty === empty) {
      last.length++;
    } else {
      runs.push({start: i, length: 1, empty});
    }
  }
  return runs;
};

/** How many empty lines lead `flags`, from the start or from the end. */
const leadingEmpty = (flags: readonly boolean[], fromEnd: boolean): number => {
  let count = 0;
  while (count < flags.length && flags[fromEnd ? flags.length - 1 - count : count]) count++;
  return count;
};

/**
 * The largest margin worth trying: the shortest empty run on the four sides, where both the columns and
 * the rows were read; 0 otherwise. A margin is the same on every side, and the art inside it may leave
 * more empty on one side than on another.
 */
const largestMargin = (image: GridImage): number => {
  const {emptyColumns: columns, emptyRows: rows} = image;
  if (!columns || !rows || columns.length === 0 || rows.length === 0) return 0;
  return Math.min(leadingEmpty(columns, false), leadingEmpty(columns, true), leadingEmpty(rows, false), leadingEmpty(rows, true));
};

const allEqual = (values: readonly number[]): boolean => values.every((value) => value === values[0]);

/**
 * The tile and the gap of one axis, when its non-empty runs share one width and the empty runs between
 * them share one. The first tile starts the axis: an empty run before it is a margin, which the caller
 * tries on its own.
 */
const guttersOf = (flags: readonly boolean[]): {tile: number; gap: number} | undefined => {
  const runs = runsOf(flags);
  if (runs[0]?.empty) return undefined;
  const content = runs.filter((run) => run.empty === false);
  if (content.length < 2) return undefined;
  const first = content[0] as Run;
  const last = content[content.length - 1] as Run;
  const gaps = runs.filter((run) => run.empty && run.start > first.start && run.start < last.start);
  if (!allEqual(content.map((run) => run.length)) || !allEqual(gaps.map((run) => run.length))) return undefined;
  return {tile: first.length, gap: (gaps[0] as Run).length};
};

const sizeFromName = (name: string): {width: number; height: number} | undefined => {
  if (/@\d+x/.test(name)) return undefined;
  // the size is read through a lookahead, so that "4x256x256" yields the pairs 4x256 and 256x256
  let found: {width: number; height: number} | undefined;
  for (const match of name.matchAll(/(\d+)x(?=(\d+))/g)) {
    found = {width: Number(match[1]), height: Number(match[2])};
  }
  return found && found.width > 0 && found.height > 0 ? found : undefined;
};

/** Gutters, a strip or a common size on the image inside a margin of `margin` on every side. */
const gridWithin = (image: GridImage, margin: number): GridGuess | undefined => {
  const width = image.width - 2 * margin;
  const height = image.height - 2 * margin;
  const guess = (tileWidth: number, tileHeight: number, spacing: number, source: GridGuess['source']): GridGuess => ({
    tileWidth,
    tileHeight,
    margin,
    spacing,
    source,
  });

  const innerColumns = image.emptyColumns?.slice(margin, margin + width);
  const innerRows = image.emptyRows?.slice(margin, margin + height);
  const across = innerColumns && guttersOf(innerColumns);
  const down = innerRows && guttersOf(innerRows);
  if ((across || down) && !(across && down && across.gap !== down.gap)) {
    return guess(across?.tile ?? width, down?.tile ?? height, (across ?? down)?.gap ?? 0, 'gutters');
  }

  if (height >= 1 && width % height === 0 && width / height >= 2) return guess(height, height, 0, 'strip');
  if (width >= 1 && height % width === 0 && height / width >= 2) return guess(width, width, 0, 'strip');

  const size = COMMON_SIZES.find(
    (candidate) => width % candidate === 0 && height % candidate === 0 && (width / candidate) * (height / candidate) >= 2,
  );
  return size ? guess(size, size, 0, 'common-size') : undefined;
};

/**
 * Guesses the grid of a sprite sheet from what can be read of it, the first rule that matches
 * winning: the size in the file name; then, for margins of 0, 1, … up to the shortest empty run on the
 * four sides, gutters between the tiles, a strip of square frames or a common tile size on the image
 * inside that margin; and last the image as one tile.
 */
export function guessGrid(image: GridImage): GridGuess {
  const named = sizeFromName(image.name);
  const {width, height} = image;
  if (named && named.width <= width && named.height <= height && width % named.width === 0 && height % named.height === 0) {
    return {tileWidth: named.width, tileHeight: named.height, margin: 0, spacing: 0, source: 'file-name'};
  }

  const largest = largestMargin(image);
  for (let margin = 0; margin <= largest && 2 * margin < Math.min(width, height); margin++) {
    const found = gridWithin(image, margin);
    if (found) return found;
  }

  return {tileWidth: width, tileHeight: height, margin: 0, spacing: 0, source: 'whole'};
}
