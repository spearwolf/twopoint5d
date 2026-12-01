// landing: the art of the landing page of twopoint5d.dev. The critter, its mascot, is painted by
// `critter.mjs` frame by frame; `critter.lua` lays the frames out in Aseprite with their durations,
// a tag per animation and a pivot slice, and Aseprite exports the file as an Aseprite json-hash
// sheet. The palette that turns the green critter into the other four is written beside it.
// README.md documents the files.
//
// Needs the Aseprite binary: the one ASEPRITE names, else `aseprite` on the PATH.
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {hex, Img, toHex} from '../lib/image.mjs';
import {ASSETS_SRC, check} from '../lib/output.mjs';
import {decodeImage, encodePng} from '../lib/png.mjs';
import {ANIMATIONS, drawCritter, ENTRIES, PIVOT, SIZE, VARIANTS} from './critter.mjs';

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
 * exported as `critter.png` and `critter.json`; its palette as `critter-palette.png`.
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
}
