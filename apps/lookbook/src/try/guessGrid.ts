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

/** The empty run at the left, when the run at the right is as long; 0 otherwise, and 0 for an image that is empty throughout. */
const marginOf = (flags: readonly boolean[] | undefined): number => {
  if (!flags || flags.length === 0) return 0;
  let left = 0;
  while (left < flags.length && flags[left]) left++;
  let right = 0;
  while (right < flags.length && flags[flags.length - 1 - right]) right++;
  return left === right && left * 2 < flags.length ? left : 0;
};

const allEqual = (values: readonly number[]): boolean => values.every((value) => value === values[0]);

/** The tile and the gap of one axis, when its non-empty runs share one width and the empty runs between them share one. */
const guttersOf = (flags: readonly boolean[]): {tile: number; gap: number} | undefined => {
  const runs = runsOf(flags);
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

/**
 * Guesses the grid of a sprite sheet from what can be read of it, the first rule that matches
 * winning: the size in the file name, gutters between the tiles, a strip of square frames, a common
 * tile size, and last the image as one tile.
 */
export function guessGrid(image: GridImage): GridGuess {
  const margin = Math.min(marginOf(image.emptyColumns), marginOf(image.emptyRows));
  const width = image.width - 2 * margin;
  const height = image.height - 2 * margin;
  const guess = (tileWidth: number, tileHeight: number, spacing: number, source: GridGuess['source']): GridGuess => ({
    tileWidth,
    tileHeight,
    margin,
    spacing,
    source,
  });

  const named = sizeFromName(image.name);
  if (named && named.width <= width && named.height <= height && width % named.width === 0 && height % named.height === 0) {
    return guess(named.width, named.height, 0, 'file-name');
  }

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
  if (size) return guess(size, size, 0, 'common-size');

  return {tileWidth: image.width, tileHeight: image.height, margin: 0, spacing: 0, source: 'whole'};
}
