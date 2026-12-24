// landing: the art of the landing page of twopoint5d.dev. The critter, its mascot, is painted by
// `critter.mjs` frame by frame; `critter.lua` lays the frames out in Aseprite with their durations,
// a tag per animation and a pivot slice, and Aseprite exports the file as an Aseprite json-hash
// sheet. The palette that turns the green critter into the other four is written beside it. The
// three layers behind it in the layer stack are painted by `layers.mjs`; the bitmap font of the
// scroller and the labels is built from Press Start 2P, with the one glyph it lacks drawn here.
// README.md documents the files.
//
// Needs the Aseprite binary: the one ASEPRITE names, else `aseprite` on the PATH.
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {ASCII, buildBitmapFont} from '../lib/bmfont.mjs';
import {hex, Img, toHex} from '../lib/image.mjs';
import {ASSETS_SRC, check} from '../lib/output.mjs';
import {decodeImage, encodePng} from '../lib/png.mjs';
import {TrueTypeFont} from '../lib/ttf.mjs';
import {FONT_DIR} from '../sine-scroller/generate.mjs';
import {ANIMATIONS, drawCritter, ENTRIES, PIVOT, SIZE, VARIANTS} from './critter.mjs';
import {FAR, HEIGHT, NEAR, paintFarCity, paintNearCity, paintSky, SKY, WIDTH} from './layers.mjs';

/** @typedef {import('../lib/output.mjs').Output} Output */

const HERE = path.join(ASSETS_SRC, 'landing');

/**
 * Runs Aseprite and answers what it printed; fails naming `ASEPRITE` where there is no binary.
 * @param {string[]} args
 * @param {string} [cwd]
 */
function aseprite(args, cwd) {
  const binary = process.env['ASEPRITE'] || 'aseprite';
  const run = spawnSync(binary, args, {cwd, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024});
  if (/** @type {NodeJS.ErrnoException | undefined} */ (run.error)?.code === 'ENOENT') {
    throw new Error(
      `landing: no Aseprite binary at ${JSON.stringify(binary)} — set ASEPRITE to the path of the Aseprite binary, or put \`aseprite\` on the PATH`,
    );
  }
  if (run.error) throw run.error;
  if (run.status !== 0)
    throw new Error(`landing: aseprite ${args.join(' ')} exited with ${run.status}\n${run.stdout}${run.stderr}`);
  return run.stdout;
}

/**
 * The critter: its frames painted, laid out in an Aseprite file in a directory of its own, and
 * exported as `critter.png` and `critter.json`; its palette as `critter-palette.png`; its rest pose
 * as the site's `favicon.png`.
 * @param {Output} out
 */
function critter(out) {
  /** @type {Img[]} */
  const images = [];
  /** @type {boolean[]} whether a frame stands on the ground: every one its pose does not lift */
  const grounded = [];
  /** @type {number[]} */
  const durations = [];
  /** @type {{name: string, from: number, to: number, direction: string, color: string}[]} */
  const tags = [];
  for (const anim of ANIMATIONS) {
    const from = images.length;
    for (const [pose, ms] of anim.frames) {
      images.push(drawCritter(pose));
      grounded.push((pose.lift ?? 0) <= 0);
      durations.push(ms);
    }
    tags.push({name: anim.name, from, to: images.length - 1, direction: anim.direction, color: anim.color});
  }

  const source = new Set(VARIANTS[0].colours.map((c) => toHex(hex(c))));
  check(source.size === ENTRIES.length, `the ${ENTRIES.length} source colours of the critter are distinct`);
  images.forEach((img, i) => {
    const box = img.opaqueBounds();
    check(box && box.x > 0 && box.x + box.w < SIZE && box.y > 0, `critter frame ${i} keeps off the left, right and top edge`);
    if (grounded[i]) check(box.y + box.h - 1 === PIVOT.y, `critter frame ${i} stands on row ${PIVOT.y}`);
    for (const c of img.opaqueColours()) check(source.has(c), `critter colour ${c} of frame ${i} is in palette row 0`);
  });

  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'landing-critter-'));
  try {
    const frames = images.map((img, i) => {
      const file = `frame-${i}.png`;
      img.clearTransparent();
      fs.writeFileSync(path.join(work, file), encodePng(img.width, img.height, img.data));
      return file;
    });
    const layout = {size: SIZE, durations, frames, tags, pivot: PIVOT};
    fs.writeFileSync(path.join(work, 'layout.json'), JSON.stringify(layout));

    const file = path.join(work, 'critter.aseprite');
    aseprite([
      '-b',
      '--script-param',
      `dir=${work}`,
      '--script-param',
      `out=${file}`,
      '--script',
      path.join(HERE, 'critter.lua'),
    ]);

    // the frames untrimmed, packed two pixels apart, a frame that repeats once
    out.path('critter.png');
    out.path('critter.json');
    aseprite(
      [
        '-b',
        file,
        '--sheet',
        'critter.png',
        '--sheet-type',
        'packed',
        '--shape-padding',
        '2',
        '--merge-duplicates',
        '--data',
        'critter.json',
        '--format',
        'json-hash',
        '--list-tags',
        '--list-slices',
      ],
      out.dir,
    );
  } finally {
    fs.rmSync(work, {recursive: true, force: true});
  }

  const palette = new Img(ENTRIES.length, VARIANTS.length);
  VARIANTS.forEach((variant, y) => {
    check(variant.colours.length === ENTRIES.length, `critter palette row ${y} has ${ENTRIES.length} entries`);
    variant.colours.forEach((c, x) => palette.set(x, y, hex(c)));
  });
  out.png('critter-palette.png', palette);

  // the icon of the site: the rest pose, enlarged by a whole number, so a browser that takes it
  // down to 32 pixels is back at the pixels of the frame
  const rest = tags.find((tag) => tag.name === 'blink');
  check(rest, 'the critter has a tag "blink", which opens with the rest pose');
  out.png('favicon.png', images[rest.from].scale(6));

  const json = JSON.parse(fs.readFileSync(path.join(out.dir, 'critter.json'), 'utf8'));
  const keys = Object.keys(json.frames);
  check(keys.length === images.length, `the sheet lists the ${images.length} frames`);
  check(
    keys.every((key, i) => key === `critter ${i}.aseprite` && json.frames[key].duration === durations[i]),
    'the frames are named "critter <n>.aseprite" in order, each with its duration',
  );
  check(
    keys.every(
      (key) => json.frames[key].sourceSize.w === SIZE && json.frames[key].sourceSize.h === SIZE && !json.frames[key].trimmed,
    ),
    `every frame is ${SIZE} × ${SIZE}, untrimmed`,
  );
  check(
    json.meta.frameTags.map((/** @type {{name: string}} */ t) => t.name).join() === tags.map((t) => t.name).join(),
    `the sheet lists the tags ${tags.map((t) => t.name).join(', ')}`,
  );
  check(json.meta.slices.length === 1 && json.meta.slices[0].name === 'pivot', 'the sheet lists the slice "pivot"');
  return json.meta.image;
}

/**
 * The three layers: the sky opaque, the two cities clear above their skyline and opaque below it,
 * each in exactly the colours of its palette.
 * @param {Output} out
 */
function layers(out) {
  /** @type {[string, Img, Record<string, string>][]} */
  const all = [
    ['sky.png', paintSky(), SKY],
    ['city-far.png', paintFarCity(), FAR],
    ['city-near.png', paintNearCity(), NEAR],
  ];
  for (const [name, img, palette] of all) {
    check(img.width === WIDTH && img.height === HEIGHT, `${name} is ${WIDTH} × ${HEIGHT}`);
    const colours = new Set(Object.values(palette).map((c) => toHex(hex(c))));
    check(colours.size === Object.keys(palette).length, `the colours of the ${name} palette are distinct`);
    for (const c of img.opaqueColours()) check(colours.has(c), `${name} colour ${c} is in its palette`);
    const opaqueRow = (/** @type {number} */ y) => Array.from({length: WIDTH}, (_, x) => img.alpha(x, y)).every((a) => a === 255);
    const clearRow = (/** @type {number} */ y) => Array.from({length: WIDTH}, (_, x) => img.alpha(x, y)).every((a) => a === 0);
    if (name === 'sky.png') check(Array.from({length: HEIGHT}, (_, y) => y).every(opaqueRow), 'sky.png is opaque');
    else check(clearRow(0) && opaqueRow(HEIGHT - 1), `${name} is clear along its top row and opaque along its bottom row`);
    out.png(name, img);
  }
}

/** The one glyph Press Start 2P lacks: U+2212 MINUS SIGN, the bar of its plus without the stem. */
const MINUS = ['........', '........', '........', '.######.', '........', '........', '........', '........'];

/** The code points of the font: printable ASCII, the middle dot, the minus sign and the arrows. */
const FONT_CODE_POINTS = [...ASCII, 0xb7, 0x2190, 0x2192, 0x2212];

/**
 * The bitmap font of the scroller and the labels: Press Start 2P at its native 8 px, white with a
 * black outline, so a tint colours the letters and leaves the outline black.
 * @param {Output} out
 */
function font(out) {
  const ttf = new TrueTypeFont(path.join(FONT_DIR, 'PressStart2P-Regular.ttf'));
  const plus = ttf.rasterize(0x2b, 8);
  check(plus && plus.width === 8 && plus.height === 8, 'Press Start 2P draws its glyphs in 8 × 8 cells');
  check(!ttf.rasterize(0x2212, 8), 'Press Start 2P has no minus sign, so the generator draws it');
  const minusMask = Uint8Array.from(MINUS.join(''), (ch) => (ch === '#' ? 1 : 0));
  // the plus without its stem: the rows of the plus with more than its two stem pixels
  const rowOfPlus = (/** @type {number} */ y) => plus.mask.subarray(y * 8, y * 8 + 8);
  const bar = plus.mask.map((on, i) => (rowOfPlus(Math.floor(i / 8)).reduce((a, b) => a + b, 0) > 2 ? on : 0));
  check(
    bar.every((on, i) => on === minusMask[i]),
    'the minus sign is the bar of the plus',
  );
  const source = {
    /** @type {TrueTypeFont['rasterize']} */
    rasterize: (codePoint, pixelsPerEm) =>
      codePoint === 0x2212 ? {...plus, mask: minusMask} : ttf.rasterize(codePoint, pixelsPerEm),
  };
  const built = buildBitmapFont({
    font: source,
    pixelsPerEm: 8,
    scale: 1,
    face: 'landing 8',
    page: 'landing-8.png',
    codePoints: FONT_CODE_POINTS,
    style: {fill: () => [255, 255, 255, 255], outline: [0, 0, 0, 255], outlineWidth: 1},
    lineHeight: 10,
    base: 7,
  });
  const ids = new Set(built.doc.chars.filter((ch) => ch.width > 0 || ch.id === 0x20).map((ch) => ch.id));
  for (const cp of FONT_CODE_POINTS) check(ids.has(cp), `landing-8 draws U+${cp.toString(16).padStart(4, '0')}`);
  const colours = built.sheet.opaqueColours();
  check(colours.size === 2 && colours.has('#ffffff') && colours.has('#000000'), 'landing-8 is white and black');
  out.png('landing-8.png', built.sheet);
  out.text('landing-8.fnt', built.text);
  out.json('landing-8.json', built.json);
  out.copy('OFL.txt', path.join(FONT_DIR, 'OFL.txt'));
}

/**
 * @param {Output} out
 */
export async function generate(out) {
  const version = aseprite(['--version']).trim();
  check(version.startsWith('Aseprite 1.3'), `Aseprite 1.3 builds the file, got ${version}`);

  const image = critter(out);
  check(image === 'critter.png', `the sheet names its image critter.png, got ${image}`);
  // the sheet Aseprite wrote: every pixel opaque or clear, every opaque one a colour of palette row 0
  const sheet = await decodeImage(path.join(out.dir, 'critter.png'));
  const colours = new Img(sheet.width, sheet.height, sheet.data).opaqueColours();
  const source = new Set(VARIANTS[0].colours.map((c) => toHex(hex(c))));
  for (const c of colours) check(source.has(c), `critter.png colour ${c} is in palette row 0`);

  layers(out);
  font(out);
}
