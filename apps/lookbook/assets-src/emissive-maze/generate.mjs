// emissive-maze: the art of the demo emissive-maze — two figures rendered in Blender
// (`blender_figures.py`), each frame twice, as a colour atlas and an emission atlas laid out frame
// for frame alike; one module of the maze walls and its cap, rendered in Blender as textures
// (`blender_walls.py`); the mirror floor and a white spark, painted here. README.md documents the
// files and the frame names.
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import {texturePackerHash} from '../lib/formats.mjs';
import {fbm, Img} from '../lib/image.mjs';
import {ASSETS_SRC, check} from '../lib/output.mjs';
import {pack} from '../lib/pack.mjs';
import {decodeImage} from '../lib/png.mjs';

/** @typedef {import('../lib/output.mjs').Output} Output */

const HERE = path.join(ASSETS_SRC, 'emissive-maze');
const CACHE = path.join(HERE, '.render-cache');
const FIGURES = path.join(CACHE, 'figures');
const WALLS = path.join(CACHE, 'walls');
const FLOOR_PX = 512;
// apart in the sheets, so that the mipmaps of one frame do not reach into the next
const PADDING = 4;

function blender() {
  const which = spawnSync('which', ['blender'], {encoding: 'utf8'});
  return which.status === 0 ? which.stdout.trim() : '/usr/bin/blender';
}

/**
 * @param {string} script
 * @param {string} dir
 */
function render(script, dir) {
  fs.rmSync(dir, {recursive: true, force: true});
  const run = spawnSync(
    blender(),
    ['-b', '--factory-startup', '--python-exit-code', '1', '--python', path.join(HERE, script), '--', dir],
    {encoding: 'utf8', maxBuffer: 64 * 1024 * 1024},
  );
  if (run.status !== 0)
    throw new Error(`blender failed (${run.status}):\n${run.stdout.slice(-2000)}\n${run.stderr.slice(-2000)}`);
}

/** @param {string} file */
async function load(file) {
  const {width, height, data} = await decodeImage(file);
  return new Img(width, height, data);
}

/**
 * @param {Img} img
 * @param {import('sharp').WebpOptions} options
 */
function webp(img, options) {
  img.clearTransparent();
  return sharp(Buffer.from(img.data), {raw: {width: img.width, height: img.height, channels: 4}})
    .webp(options)
    .toBuffer();
}

/** @param {number} t */
const smoothstep = (t) => {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
};

/**
 * The mirror floor: four tiles of black glass to a cell of the maze, a thin seam between them with a
 * light edge above and to the left of it, and a haze of smudges. Opaque; the demo draws it
 * translucent over the mirror image of the walls. Tiles both ways: the noise repeats across the
 * width (its period) and is blended into itself across the height.
 */
function floor() {
  const n = FLOOR_PX;
  const tile = n / 2;
  const cells = 6; // noise cells across the texture
  const haze = (/** @type {number} */ x, /** @type {number} */ y) => fbm((x / n) * cells, (y / n) * cells, 77, 5, cells);
  const img = new Img(n, n);
  img.paint((x, y) => {
    // blended with itself one height further on, the noise meets its own start at the bottom edge
    const w = y / n;
    const smudge = (1 - w) * haze(x, y) + w * haze(x, y - n);
    const fine = fbm((x / n) * 48, (y / n) * 48, 13, 2, 48);
    let v = 0.85 + 0.3 * smudge + 0.06 * (fine - 0.5);
    const sx = x % tile;
    const sy = y % tile;
    // the seam: two dark pixels at the edge of each tile, a light pixel after them
    if (sx < 2 || sy < 2) v = 0.35;
    else if (sx === 2 || sy === 2) v = 2.8;
    else if (sx === tile - 1 || sy === tile - 1) v = 0.7;
    const base = [17, 21, 31];
    return [
      Math.min(255, Math.round(base[0] * v)),
      Math.min(255, Math.round(base[1] * v)),
      Math.min(255, Math.round(base[2] * v)),
      255,
    ];
  });
  return img;
}

/** A spark: a white core in a soft white halo, straight alpha; the emission ramp of the demo colours it. */
function spark() {
  const size = 32;
  const img = new Img(size, size);
  img.paint((x, y) => {
    const r = Math.hypot((x + 0.5) / (size / 2) - 1, (y + 0.5) / (size / 2) - 1);
    const core = 1 - smoothstep(r / 0.3);
    const halo = (1 - smoothstep(r)) ** 2.2;
    const a = Math.min(1, core + halo * 0.7);
    return a > 0 ? [255, 255, 255, Math.round(a * 255)] : undefined;
  });
  return img;
}

/**
 * @param {Output} out
 * @param {{skipRender?: boolean}} [opts]
 */
export async function generate(out, opts = {}) {
  const cachedFigures = fs.existsSync(path.join(FIGURES, 'renders.json'));
  if (!opts.skipRender || !cachedFigures) render('blender_figures.py', FIGURES);
  const cachedWalls = fs.existsSync(path.join(WALLS, 'wall.png')) && fs.existsSync(path.join(WALLS, 'cap.png'));
  if (!opts.skipRender || !cachedWalls) render('blender_walls.py', WALLS);

  // --- the figures: a colour atlas and an emission atlas, frame for frame alike ----------------
  /** @type {{framePx: number, renders: {name: string}[]}} */
  const renders = JSON.parse(fs.readFileSync(path.join(FIGURES, 'renders.json'), 'utf8'));
  check(renders.renders.length === 128, 'two figures, eight views, eight frames each');
  const colour = [];
  const glow = [];
  for (const {name} of renders.renders) {
    colour.push({name, img: await load(path.join(FIGURES, `${name}.png`)), trim: true});
    glow.push({name, img: await load(path.join(FIGURES, 'glow', `${name}.png`))});
  }
  const colourSheet = pack(colour, {padding: PADDING});
  // the glow of each frame is cut to the box its colour was trimmed to, so it packs to the same place
  const glowSheet = pack(
    glow.map((frame, i) => ({...frame, box: colourSheet.frames[i].spriteSourceSize})),
    {padding: PADDING},
  );
  for (const [i, f] of colourSheet.frames.entries()) {
    const g = glowSheet.frames[i];
    check(g.name === f.name && g.x === f.x && g.y === f.y && g.w === f.w && g.h === f.h, `${f.name} lies alike in both atlases`);
  }
  check(
    colourSheet.sheet.width === glowSheet.sheet.width && colourSheet.sheet.height === glowSheet.sheet.height,
    'both atlases are of one size',
  );
  // the colour as WebP of quality 92 with lossless alpha; the glow lossless, so that the black
  // around a glowing part stays black and nothing faint glows where the map is dark
  out.bytes('figures.webp', await webp(colourSheet.sheet, {quality: 92, alphaQuality: 100, effort: 6}));
  out.bytes('figures-glow.webp', await webp(glowSheet.sheet, {lossless: true, effort: 6}));
  const sheetMeta = {width: colourSheet.sheet.width, height: colourSheet.sheet.height};
  out.json('figures.json', texturePackerHash(colourSheet.frames, {image: 'figures.webp', ...sheetMeta}));

  // --- the walls and the floor -------------------------------------------------------------------
  out.bytes('wall.webp', await sharp(path.join(WALLS, 'wall.png')).webp({quality: 92, effort: 6}).toBuffer());
  out.bytes('cap.webp', await sharp(path.join(WALLS, 'cap.png')).webp({quality: 92, effort: 6}).toBuffer());
  out.bytes('floor.webp', await webp(floor(), {quality: 92, effort: 6}));

  // --- the spark ---------------------------------------------------------------------------------
  const sparks = pack([{name: 'spark', img: spark()}], {padding: 2});
  out.png('spark.png', sparks.sheet);
  out.json(
    'spark.json',
    texturePackerHash(sparks.frames, {image: 'spark.png', width: sparks.sheet.width, height: sparks.sheet.height}),
  );
}
