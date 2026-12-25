// The mouth of the gulper, whose eye sits in it: a sheet of cells that lie on top of one another over the
// painted, open mouth. The iris, and the mouth on its way shut in three steps: both rows of teeth are the
// painted ones, moved towards the bite, column by column, with lips drawn behind them.
//
// The places below are pixels of the cell, a square of 860 of the painting.
import sharp from 'sharp';
import {IRIS, painting} from './ink.mjs';

/** The square of the painting a cell shows, in its pixels; its middle is the bone `face`. */
export const FACE = {left: 560, top: 440, size: 860};
export const CELL = 512;
export const COLUMNS = 3;
/** The cells, in the order of the sheet, row by row; `none` is clear: the mouth as it is painted. */
export const CELLS = ['none', 'iris', 'bite-1', 'bite-2', 'bite-3'];

/** @typedef {[x: number, y: number][]} Curve */
/** @type {Curve} the upper edge of the mouth, above the gums */
const TOP = [
  [25, 345],
  [100, 345],
  [135, 325],
  [170, 285],
  [200, 240],
  [235, 192],
  [275, 142],
  [330, 98],
  [395, 70],
  [450, 55],
  [510, 50],
  [570, 60],
  [630, 92],
  [690, 140],
  [735, 212],
  [765, 305],
  [778, 380],
  [790, 440],
]; // prettier-ignore
/** @type {Curve} below the tips of the upper teeth */
const UPPER_TIPS = [
  [25, 350],
  [100, 372],
  [130, 376],
  [170, 378],
  [205, 358],
  [250, 304],
  [305, 262],
  [370, 224],
  [440, 198],
  [510, 192],
  [585, 217],
  [620, 238],
  [665, 264],
  [710, 310],
  [735, 376],
  [765, 465],
  [790, 460],
]; // prettier-ignore
/** @type {Curve} above the tips of the lower teeth */
const LOWER_TIPS = [
  [25, 352],
  [85, 396],
  [118, 424],
  [160, 490],
  [185, 530],
  [210, 565],
  [255, 604],
  [310, 634],
  [365, 666],
  [430, 684],
  [490, 680],
  [540, 664],
  [600, 644],
  [640, 618],
  [690, 556],
  [712, 540],
  [750, 470],
  [790, 460],
]; // prettier-ignore
/** @type {Curve} the lower edge of the mouth, below the gums */
const BOTTOM = [
  [25, 354],
  [85, 405],
  [105, 480],
  [130, 545],
  [170, 607],
  [220, 667],
  [280, 716],
  [340, 746],
  [430, 762],
  [500, 755],
  [570, 733],
  [640, 693],
  [690, 633],
  [720, 572],
  [760, 490],
  [790, 462],
]; // prettier-ignore
/** @type {Curve} where the teeth meet: a grin */
const BITE = [
  [25, 351],
  [120, 410],
  [220, 455],
  [330, 487],
  [430, 498],
  [540, 492],
  [640, 474],
  [720, 452],
  [790, 455],
]; // prettier-ignore

const [FROM, TO] = [26, 789];

/** The height of a curve at every x of the mouth, its corners rounded. @param {Curve} curve */
function heights(curve) {
  const at = (/** @type {number} */ x) => {
    const i = Math.max(
      1,
      curve.findIndex(([to]) => to >= x),
    );
    const [[x0, y0], [x1, y1]] = [curve[i - 1], curve[i]];
    return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
  };
  const rounded = [];
  for (let x = 0; x < TO; x++) {
    let sum = 0;
    // narrower to the ends, which stay where they are
    const reach = Math.max(0, Math.min(18, x - FROM, TO - 1 - x));
    for (let dx = -reach; dx <= reach; dx++) sum += x < FROM ? 0 : at(x + dx);
    rounded.push(sum / (2 * reach + 1));
  }
  return rounded;
}

// in the colours of the painting, before it is dyed
const LIP = [146, 162, 108];
const LIP_SHADE = [76, 104, 92];
const LINE = [6, 8, 8];
const GLOSS = [238, 246, 222];

/**
 * The colour of a lip that follows its teeth into the mouth.
 * @param {number} share 0 at the edge of the mouth, 1 at the teeth
 * @param {number} left pixels to the teeth
 * @param {number} x
 */
function lip(share, left, x) {
  if (left < 9) return LINE;
  // folds that run along the mouth, broken off to its corners
  const fold = [0.3, 0.62].some(
    (at, i) => Math.abs(share - at - 0.02 * Math.sin(x / 47 + i * 2)) * 180 < 3 && x > 150 + i * 60 && x < 660 - i * 90,
  );
  if (fold) return LINE;
  if (((x - 390) / 85) ** 2 + ((share - 0.17) / 0.045) ** 2 < 1) return GLOSS;
  return left < 34 || share < 0.06 ? LIP_SHADE : LIP;
}

/**
 * The mouth `shut` of the way to the bite, RGB of the painting with alpha.
 * @param {Buffer} source RGB of the cell @param {number} shut 0 to 1
 */
function bite(source, shut) {
  const {size} = FACE;
  const rgb = Buffer.alloc(size * size * 3);
  const alpha = Buffer.alloc(size * size);
  const put = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number[]} */ color) => {
    const i = Math.round(y) * size + x;
    rgb.set(color, i * 3);
    alpha[i] = 255;
  };
  const painted = (/** @type {number} */ x, /** @type {number} */ y) => {
    const i = (Math.round(y) * size + x) * 3;
    return [source[i], source[i + 1], source[i + 2]];
  };
  // teeth and gums, not the dark between them
  const isTooth = (/** @type {number[]} */ [r, g, b]) => Math.max(r, g, b) > 62 && r > b + 4;
  const curves = [TOP, UPPER_TIPS, LOWER_TIPS, BOTTOM, BITE].map(heights);
  for (let x = FROM; x < TO; x++) {
    const [top, upper, lower, bottom, seam] = curves.map((curve) => Math.round(curve[x]));
    // the teeth reach a little past one another
    const down = Math.max(0, Math.round((seam + 16 - upper) * shut));
    const up = Math.max(0, Math.round((lower - seam + 16) * shut));
    // nothing painted shows beside the moved teeth, and shut the eye is gone
    for (let y = top; y <= bottom; y++) if (shut === 1 || y <= upper + 2 || y >= lower - 2) put(x, y, LINE);
    for (let y = lower; y <= bottom; y++) {
      const color = painted(x, y);
      if (isTooth(color)) put(x, y - up, color);
    }
    for (let y = bottom - up; y <= bottom; y++) put(x, y, lip((bottom - y) / Math.max(1, up), y - (bottom - up), x));
    for (let y = top; y <= upper; y++) {
      const color = painted(x, y);
      if (isTooth(color)) put(x, y + down, color);
    }
    for (let y = top; y <= top + down; y++) put(x, y, lip((y - top) / Math.max(1, down), top + down - y, x));
  }
  return {rgb, alpha};
}

/** @param {{rgb: Buffer, alpha: Buffer}} cell @param {(rgb: Buffer) => Buffer} dye */
async function cellOf({rgb, alpha}, dye) {
  const {size} = FACE;
  const colors = dye(rgb);
  const data = Buffer.alloc(size * size * 4);
  for (let i = 0; i < alpha.length; i++) data.set([colors[i * 3], colors[i * 3 + 1], colors[i * 3 + 2], alpha[i]], i * 4);
  return sharp(data, {raw: {width: size, height: size, channels: 4}})
    .resize(CELL, CELL, {kernel: 'lanczos3'})
    .png()
    .toBuffer();
}

/** The sheet. @param {(rgb: Buffer) => Buffer} dye */
export async function paintFace(dye) {
  const {left, top, size} = FACE;
  const raw = {raw: {width: 1792, height: 2352, channels: /** @type {const} */ (3)}};
  const whole = await painting();
  const source = await sharp(whole, raw).extract({left, top, width: size, height: size}).raw().toBuffer();

  // the iris in the middle of its cell, about which it is moved and scaled
  const iris = {rgb: Buffer.alloc(size * size * 3), alpha: Buffer.alloc(size * size)};
  const reach = IRIS.radius + 2;
  for (let dy = -reach; dy <= reach; dy++) {
    for (let dx = -reach; dx <= reach; dx++) {
      const far = Math.hypot(dx, dy);
      if (far > reach) continue;
      const to = (size / 2 + dy) * size + size / 2 + dx;
      const from = ((IRIS.y + dy) * 1792 + IRIS.x + dx) * 3;
      iris.rgb.set(whole.subarray(from, from + 3), to * 3);
      iris.alpha[to] = Math.round(255 * Math.min(1, reach - far));
    }
  }

  /** @type {Record<string, {rgb: Buffer, alpha: Buffer}>} */
  const drawn = {iris, 'bite-1': bite(source, 0.36), 'bite-2': bite(source, 0.72), 'bite-3': bite(source, 1)};
  const cells = [];
  for (const [i, name] of CELLS.entries()) {
    if (!drawn[name]) continue;
    cells.push({input: await cellOf(drawn[name], dye), left: (i % COLUMNS) * CELL, top: Math.floor(i / COLUMNS) * CELL});
  }
  const rows = Math.ceil(CELLS.length / COLUMNS);
  return sharp({
    create: {width: COLUMNS * CELL, height: rows * CELL, channels: 4, background: {r: 0, g: 0, b: 0, alpha: 0}},
  }).composite(cells);
}
