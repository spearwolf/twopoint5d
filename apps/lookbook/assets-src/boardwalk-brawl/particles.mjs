// The frames of the particles, painted here: soft shapes and torn paper, white where the def tints them.
import {texturePackerHash} from '../lib/formats.mjs';
import {fbm, Img} from '../lib/image.mjs';
import {pack} from '../lib/pack.mjs';

/** @typedef {import('../lib/output.mjs').Output} Output */
/** @typedef {[number, number, number]} RGB */

/** @param {number} t */
const smoothstep = (t) => {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
};

/**
 * A frame painted by a function of u and v, −1 to 1 across it.
 * @param {number} w @param {number} h @param {(u: number, v: number) => [...RGB, number]} at
 */
function painted(w, h, at) {
  const img = new Img(w, h);
  img.paint((x, y) => {
    const [r, g, b, a] = at(((x + 0.5) / w) * 2 - 1, ((y + 0.5) / h) * 2 - 1);
    return a > 0.004 ? [Math.min(255, r), Math.min(255, g), Math.min(255, b), Math.round(255 * Math.min(1, a))] : undefined;
  });
  return img;
}

/** The star of a blow: a white-hot core and rays of uneven length, bursting and burning out. @param {number} step */
const impact = (step) =>
  painted(192, 192, (u, v) => {
    const r = Math.hypot(u, v);
    const angle = Math.atan2(v, u);
    const rays = 0.5 + 0.5 * Math.cos(angle * 9 + step * 0.5 + 1.4 * Math.sin(angle * 2));
    const size = [0.5, 0.86, 0.96, 1][step];
    const hollow = [0, 0.05, 0.34, 0.66][step];
    const edge = size * (0.34 + 0.66 * rays ** 2.2);
    const inside = smoothstep((edge - r) / 0.09) * smoothstep((r - hollow * edge) / 0.12 + (step < 2 ? 1 : 0));
    const heat = 1 - r / Math.max(0.01, edge);
    return [255, 150 + 105 * smoothstep(heat * 2.4), 60 + 195 * smoothstep(heat * 1.7 - 0.2), inside * [1, 1, 0.85, 0.5][step]];
  });

const spark = () => painted(24, 24, (u, v) => [255, 255, 255, (1 - smoothstep(Math.hypot(u, v))) ** 1.6]);

const puff = () =>
  painted(80, 80, (u, v) => {
    const cloud = fbm((u + 1) * 2.4, (v + 1) * 2.4, 17, 4);
    return [255, 255, 255, (1 - smoothstep(Math.hypot(u, v) * (0.85 + 0.6 * cloud))) * (0.45 + 0.7 * cloud)];
  });

const splinter = () =>
  painted(20, 64, (u, v) => {
    const grain = fbm(u * 5, v * 1.2, 5, 3);
    const width = (1 - Math.abs(v) ** 1.6) * (0.55 + 0.45 * grain);
    const light = 0.75 + 0.45 * grain - u * 0.25;
    return [176 * light, 124 * light, 78 * light, Math.abs(u) < width ? 1 : 0];
  });

const drop = () =>
  painted(24, 40, (u, v) => {
    const y = (v + 1) / 2;
    const half = y < 0.6 ? y / 0.6 : Math.sqrt(Math.max(0, 1 - ((y - 0.6) / 0.4) ** 2));
    return [255, 255, 255, 1 - smoothstep((Math.abs(u) - half * 0.75) / 0.25)];
  });

/** A piece of confetti as it turns. @param {number} step */
const paper = (step) => {
  const [r, g, b] = /** @type {RGB[]} */ ([
    [255, 92, 84],
    [255, 226, 122],
    [96, 224, 214],
    [255, 240, 224],
  ])[step];
  const width = [1, 0.6, 0.2, 0.6][step];
  return painted(20, 20, (u, v) => [r, g, b, Math.abs(u) < width && Math.abs(v) < 0.8 ? 1 : 0]);
};

/** @param {Output} out */
export function buildParticles(out) {
  const frames = {spark: spark(), puff: puff(), splinter: splinter(), drop: drop()};
  const packed = pack([
    ...[0, 1, 2, 3].map((step) => ({name: `impact-${step}`, img: impact(step)})),
    ...Object.entries(frames).map(([name, img]) => ({name, img})),
    ...[0, 1, 2, 3].map((step) => ({name: `paper-${step}`, img: paper(step)})),
  ]);
  out.png('particles.png', packed.sheet);
  out.json(
    'particles.json',
    texturePackerHash(packed.frames, {image: 'particles.png', width: packed.sheet.width, height: packed.sheet.height}),
  );
}
