// The sheets of the two fighters. Four painted sheets of six poses each (raw/<fighter>-a … -d) are cut into
// drawings, brought to one scale, set down on one canvas by the ground under the hips, and written as an
// Aseprite export: tags with durations, and slices for the ground and for where the loose cloth is tied on.
import sharp from 'sharp';
import {asepriteHash} from '../lib/formats.mjs';
import {Img} from '../lib/image.mjs';
import {pack} from '../lib/pack.mjs';
import {keyGreen, readRaw, splitDrawings} from './cutouts.mjs';

/** @typedef {import('../lib/output.mjs').Output} Output */
/** @typedef {[x: number, y: number]} Point in pixels of the drawing as it is cut out of the raw sheet */
/**
 * @typedef {object} Pose
 * @property {number} root the x of the ground under the body
 * @property {number} [belt] in the air: the y of the belt, which stays as high over the ground as in the guard
 * @property {Point[]} ties where the cloth is tied on: the nape for the scarf, the back and the front of the sash for the coat
 */

/** The canvas of every frame, and the point on it that stands on the ground. */
const CANVAS = {width: 1080, height: 900};
const PIVOT = {x: 440, y: 800};
/** Pixels of the sheet to a pixel of the raw drawing. */
const SCALE = 0.86;

/** The painter drew each sheet at a scale of its own: the head of each against that of sheet `d`. */
const SHEET_SCALE = {a: 1.03, b: 1.08, c: 1.07, d: 1};

/** @type {Record<'kite' | 'anvil', {belt: number, poses: Record<string, Pose>}>} */
const FIGURES = {
  kite: {
    belt: 380,
    poses: {
      a0: {root: 270, ties: [[264, 96]]},
      a1: {root: 320, ties: [[336, 108]]},
      a2: {root: 92, ties: [[38, 96]]},
      a3: {root: 130, ties: [[40, 98]]},
      a4: {root: 190, ties: [[144, 168]]},
      a5: {root: 165, ties: [[176, 98]]},
      b0: {root: 190, belt: 292, ties: [[148, 122]]},
      b1: {root: 270, belt: 245, ties: [[226, 92]]},
      b2: {root: 150, belt: 276, ties: [[120, 106]]},
      b3: {root: 320, ties: [[452, 106]]},
      b4: {root: 230, ties: [[104, 142]]},
      b5: {root: 330, ties: [[130, 112]]},
      c0: {root: 280, ties: [[216, 106]]},
      c1: {root: 215, ties: [[160, 106]]},
      c2: {root: 115, ties: [[44, 106]]},
      c3: {root: 150, ties: [[104, 102]]},
      c4: {root: 240, ties: [[320, 86]]},
      c5: {root: 200, ties: [[120, 158]]},
      d0: {root: 225, ties: [[164, 118]]},
      d1: {root: 225, ties: [[226, 118]]},
      d2: {root: 215, ties: [[166, 118]]},
      d3: {root: 200, belt: 288, ties: [[104, 118]]},
      d4: {root: 150, ties: [[176, 78]]},
      d5: {root: 300, belt: 210, ties: [[76, 172]]},
    },
  },
  anvil: {
    belt: 360,
    poses: {
      a0: {
        root: 250,
        ties: [
          [180, 288],
          [336, 288],
        ],
      },
      a1: {
        root: 310,
        ties: [
          [280, 288],
          [444, 296],
        ],
      },
      a2: {
        root: 145,
        ties: [
          [104, 282],
          [170, 222],
        ],
      },
      a3: {
        root: 215,
        ties: [
          [196, 282],
          [280, 202],
        ],
      },
      a4: {
        root: 230,
        ties: [
          [212, 352],
          [364, 352],
        ],
      },
      a5: {
        root: 216,
        ties: [
          [130, 232],
          [236, 252],
        ],
      },
      b0: {
        root: 260,
        belt: 260,
        ties: [
          [192, 256],
          [336, 264],
        ],
      },
      b1: {
        root: 290,
        belt: 235,
        ties: [
          [154, 232],
          [220, 192],
        ],
      },
      b2: {
        root: 140,
        belt: 335,
        ties: [
          [44, 328],
          [184, 342],
        ],
      },
      b3: {
        root: 370,
        ties: [
          [308, 172],
          [416, 212],
        ],
      },
      b4: {
        root: 255,
        ties: [
          [204, 242],
          [344, 202],
        ],
      },
      b5: {
        root: 330,
        ties: [
          [330, 150],
          [370, 40],
        ],
      },
      c0: {
        root: 290,
        ties: [
          [204, 298],
          [380, 298],
        ],
      },
      c1: {
        root: 230,
        ties: [
          [148, 290],
          [316, 290],
        ],
      },
      c2: {
        root: 134,
        ties: [
          [56, 286],
          [212, 286],
        ],
      },
      c3: {
        root: 190,
        ties: [
          [112, 294],
          [268, 294],
        ],
      },
      c4: {
        root: 270,
        ties: [
          [176, 236],
          [250, 280],
        ],
      },
      c5: {
        root: 204,
        ties: [
          [116, 352],
          [288, 352],
        ],
      },
      d0: {
        root: 230,
        ties: [
          [136, 316],
          [320, 316],
        ],
      },
      d1: {
        root: 235,
        ties: [
          [150, 312],
          [336, 316],
        ],
      },
      d2: {
        root: 230,
        ties: [
          [140, 316],
          [324, 316],
        ],
      },
      d3: {
        root: 224,
        belt: 280,
        ties: [
          [150, 308],
          [296, 252],
        ],
      },
      d4: {
        root: 170,
        ties: [
          [20, 216],
          [100, 240],
        ],
      },
      d5: {
        root: 260,
        belt: 220,
        ties: [
          [204, 302],
          [300, 222],
        ],
      },
    },
  },
};

/**
 * What a tag shows, and for how many milliseconds. A strike lands while its longest frame is on screen.
 * @type {{name: string, frames: [pose: string, milliseconds: number][], once?: boolean}[]}
 */
const TAGS = [
  {
    name: 'idle',
    frames: [
      ['d0', 420],
      ['d1', 420],
    ],
  },
  {
    name: 'walk',
    frames: [
      ['c0', 120],
      ['c1', 120],
      ['c2', 120],
      ['c3', 120],
    ],
  },
  {
    name: 'jab',
    once: true,
    frames: [
      ['d2', 130],
      ['d1', 70],
    ],
  },
  {
    name: 'cross',
    once: true,
    frames: [
      ['a0', 70],
      ['a1', 170],
      ['d1', 70],
    ],
  },
  {
    name: 'uppercut',
    once: true,
    frames: [
      ['a5', 70],
      ['a4', 240],
      ['d0', 80],
    ],
  },
  {
    name: 'kick',
    once: true,
    frames: [
      ['a2', 110],
      ['a3', 200],
      ['a2', 90],
    ],
  },
  {name: 'dash', once: true, frames: [['b3', 260]]},
  {name: 'rise', once: true, frames: [['b0', 1000]]},
  {name: 'tuck', once: true, frames: [['b1', 1000]]},
  {name: 'fall', once: true, frames: [['b2', 1000]]},
  {
    name: 'airkick',
    once: true,
    frames: [
      ['b1', 50],
      ['d3', 600],
    ],
  },
  {name: 'land', once: true, frames: [['a5', 110]]},
  {name: 'hurt', once: true, frames: [['b4', 260]]},
  {name: 'doubled', once: true, frames: [['d4', 300]]},
  {name: 'thrown', once: true, frames: [['d5', 1000]]},
  {name: 'down', once: true, frames: [['b5', 1000]]},
  {
    name: 'getup',
    once: true,
    frames: [
      ['c4', 330],
      ['a5', 90],
    ],
  },
  {
    name: 'win',
    once: true,
    frames: [
      ['a5', 160],
      ['c5', 2000],
    ],
  },
];

/** @param {Output} out */
export async function buildFigures(out) {
  for (const name of /** @type {const} */ (['kite', 'anvil'])) {
    const figure = FIGURES[name];
    /** @type {Map<string, {img: Img, ties: Point[]}>} */
    const drawn = new Map();
    for (const sheet of /** @type {const} */ (['a', 'b', 'c', 'd'])) {
      const drawings = splitDrawings(keyGreen(await readRaw(`${name}-${sheet}`)), {count: 6, columns: 3});
      for (const [i, drawing] of drawings.entries()) {
        const pose = /** @type {Pose} */ (figure.poses[`${sheet}${i}`]);
        drawn.set(`${sheet}${i}`, await setDown(drawing, pose, SHEET_SCALE[sheet], figure.belt));
      }
    }

    const order = [...drawn.keys()];
    const packed = pack(
      order.map((pose) => ({name: pose, img: /** @type {{img: Img}} */ (drawn.get(pose)).img, trim: true})),
      {padding: 6, width: 4096},
    );
    // Aseprite plays its frames in a row, a pose shown twice is one place of the sheet listed twice
    const shown = TAGS.flatMap((tag) => tag.frames);
    const frames = shown.map(([pose]) => /** @type {(typeof packed.frames)[number]} */ (packed.frames[order.indexOf(pose)]));
    let next = 0;
    const tags = TAGS.map(({name: tag, once, frames: of}) => {
      const from = next;
      next += of.length;
      return {name: tag, from, to: next - 1, direction: /** @type {const} */ ('forward'), ...(once ? {repeat: 1} : {})};
    });
    const tie = (/** @type {number} */ at) => ({
      name: `tie-${at}`,
      keys: shown.map(([pose], frame) => {
        const [x, y] = /** @type {Point} */ (/** @type {{ties: Point[]}} */ (drawn.get(pose)).ties[at]);
        return {frame, bounds: {x: Math.round(x), y: Math.round(y), w: 1, h: 1}};
      }),
    });
    out.json(
      `${name}.json`,
      asepriteHash({
        title: name,
        frames,
        durations: shown.map(([, milliseconds]) => milliseconds),
        tags,
        slices: [
          {
            name: 'pivot',
            keys: [{frame: 0, bounds: {x: 0, y: 0, w: CANVAS.width, h: CANVAS.height}, pivot: PIVOT}],
          },
          ...(figure.poses['d0']?.ties ?? []).map((_, at) => tie(at)),
        ],
        image: `${name}.webp`,
        width: packed.sheet.width,
        height: packed.sheet.height,
      }),
    );
    out.bytes(`${name}.webp`, await toWebp(packed.sheet, 86));
  }
}

/**
 * Sets a drawing down on the canvas, its root over the pivot.
 * @param {Img} drawing
 * @param {Pose} pose
 * @param {number} sheetScale
 * @param {number} beltHeight the height of the belt over the ground in the guard
 */
async function setDown(drawing, pose, sheetScale, beltHeight) {
  const k = SCALE * sheetScale;
  const width = Math.round(drawing.width * k);
  const height = Math.round(drawing.height * k);
  const {data} = await sharp(drawing.data, {raw: {width: drawing.width, height: drawing.height, channels: 4}})
    .resize(width, height, {kernel: 'lanczos3', fit: 'fill'})
    .raw()
    .toBuffer({resolveWithObject: true});
  const small = new Img(width, height, new Uint8Array(data));
  const box = small.opaqueBounds() ?? {x: 0, y: 0, w: width, h: height};
  const ground = pose.belt === undefined ? box.y + box.h : pose.belt * k + beltHeight * SCALE;
  const dx = Math.round(PIVOT.x - pose.root * k);
  const dy = Math.round(PIVOT.y - ground);
  const img = new Img(CANVAS.width, CANVAS.height);
  img.blit(small, dx, dy, {mode: 'copy'});
  return {img, ties: pose.ties.map(([x, y]) => /** @type {Point} */ ([x * k + dx, y * k + dy]))};
}

/** @param {Img} img @param {number} quality */
export function toWebp(img, quality) {
  img.clearTransparent();
  return sharp(img.data, {raw: {width: img.width, height: img.height, channels: 4}})
    .webp({quality, alphaQuality: 100})
    .toBuffer();
}
