// platformer: the fighter and the bot as Aseprite sheets, the palette of the bot, the layers of the
// city, the tile set of the street, the bursts of a strike — and all of it once more as the starter kit
// of twopoint5d.dev/agents/.
import {asepriteHash, texturePackerHash} from '../lib/formats.mjs';
import {hex, Img, toHex} from '../lib/image.mjs';
import {check} from '../lib/output.mjs';
import {pack} from '../lib/pack.mjs';
import {encodePng} from '../lib/png.mjs';
import {zip} from '../lib/zip.mjs';
import * as bot from './bot.mjs';
import {sky, skyline, streets} from './city.mjs';
import * as fighter from './fighter.mjs';
import {KIT_README} from './kit.mjs';
import {bursts, tileSheet} from './street.mjs';

/**
 * @template P
 * @param {string} title
 * @param {{name: string, direction: 'forward' | 'pingpong', repeat?: number, color: string, frames: [P, number][]}[]} animations
 * @param {(pose: P) => Promise<Img>} draw
 * @param {{w: number, h: number}} canvas
 * @param {{x: number, y: number}} pivot the pixel its feet stand on
 */
async function asepriteSheet(title, animations, draw, canvas, pivot) {
  /** @type {Img[]} */
  const images = [];
  /** @type {number[]} */
  const durations = [];
  /** @type {import('../lib/formats.mjs').AsepriteTag[]} */
  const tags = [];
  /** @type {Map<string, Img>} */
  const drawn = new Map();
  for (const anim of animations) {
    const from = images.length;
    for (const [pose, ms] of anim.frames) {
      // a pose shown twice is drawn once
      const key = JSON.stringify(pose);
      const image = drawn.get(key) ?? (await draw(pose));
      drawn.set(key, image);
      images.push(image);
      durations.push(ms);
    }
    tags.push({name: anim.name, from, to: images.length - 1, direction: anim.direction, repeat: anim.repeat, color: anim.color});
  }
  images.forEach((img, i) => {
    check(img.width === canvas.w && img.height === canvas.h, `${title}: every frame is ${canvas.w} × ${canvas.h}`);
    const box = img.opaqueBounds();
    check(box && box.x > 0 && box.x + box.w < canvas.w && box.y > 0, `${title}: frame ${i} touches the left, right or top edge`);
  });
  const {sheet, frames} = pack(
    images.map((img, i) => ({name: String(i), img, trim: true})),
    {padding: 2},
  );
  const json = asepriteHash({
    title,
    frames,
    durations,
    tags,
    slices: [{name: 'pivot', color: '#ff0000ff', keys: [{frame: 0, bounds: {x: 0, y: 0, w: canvas.w, h: canvas.h}, pivot}]}],
    image: `${title}.png`,
    width: sheet.width,
    height: sheet.height,
  });
  return {sheet, json, images};
}

/** @param {import('../lib/output.mjs').Output} out */
export async function generate(out) {
  /** @type {{name: string, bytes: Uint8Array}[]} */
  const kit = [];
  const text = new TextEncoder();
  /** @param {string} name @param {Img} img */
  const png = (name, img) => {
    out.png(name, img);
    kit.push({name, bytes: encodePng(img.width, img.height, img.data)});
  };
  /** @param {string} name @param {unknown} data */
  const json = (name, data) => {
    out.json(name, data);
    kit.push({name, bytes: text.encode(`${JSON.stringify(data, null, 2)}\n`)});
  };

  const hero = await asepriteSheet('fighter', fighter.ANIMATIONS, fighter.drawFighter, fighter.CANVAS, fighter.PIVOT);
  png('fighter.png', hero.sheet);
  json('fighter.json', hero.json);

  const enemy = await asepriteSheet('bot', bot.ANIMATIONS, bot.drawBot, bot.CANVAS, bot.PIVOT);
  const palette = new Img(16, bot.VARIANTS.length);
  bot.VARIANTS.forEach(({name, colours}, y) => {
    check(colours.length === 16, `the bot in ${name} has 16 colours`);
    colours.forEach((c, x) => palette.set(x, y, hex(c)));
  });
  const source = new Set(bot.VARIANTS[0].colours.map((c) => toHex(hex(c))));
  check(source.size === 16, 'the 16 source colours of the bot are distinct');
  for (const c of enemy.sheet.opaqueColours()) check(source.has(c), `the bot colour ${c} is in palette row 0`);
  png('bot.png', enemy.sheet);
  json('bot.json', enemy.json);
  png('bot-palette.png', palette);

  png('sky.png', sky());
  png('skyline.png', await skyline());
  png('streets.png', await streets());
  png('tiles.png', await tileSheet());

  const stars = pack(await bursts(), {padding: 2, keepOrder: true});
  png('bursts.png', stars.sheet);
  json(
    'bursts.json',
    texturePackerHash(stars.frames, {image: 'bursts.png', width: stars.sheet.width, height: stars.sheet.height}),
  );

  kit.push({name: 'README.md', bytes: text.encode(KIT_README)});
  out.bytes('street-fight-kit.zip', zip(kit));
}
