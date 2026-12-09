// particles: "a cold night", the art of the demo particles — a yard in winter at night, built in
// Blender (`blender_yard.py`) and rendered once as the backdrop, and the soft frames of its particles
// painted here: a puff of breath, a drop and a droplet of water, a spark, a snowflake. README.md
// documents the files and the frame names.
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import {texturePackerHash} from '../lib/formats.mjs';
import {fbm, Img} from '../lib/image.mjs';
import {ASSETS_SRC, check} from '../lib/output.mjs';
import {pack} from '../lib/pack.mjs';

/** @typedef {import('../lib/output.mjs').Output} Output */

const HERE = path.join(ASSETS_SRC, 'particles');
const CACHE = path.join(HERE, '.render-cache');
const CANVAS = {width: 1280, height: 800};

function blender() {
  const which = spawnSync('which', ['blender'], {encoding: 'utf8'});
  return which.status === 0 ? which.stdout.trim() : '/usr/bin/blender';
}

function render() {
  fs.rmSync(CACHE, {recursive: true, force: true});
  const run = spawnSync(
    blender(),
    ['-b', '--factory-startup', '--python-exit-code', '1', '--python', path.join(HERE, 'blender_yard.py'), '--', CACHE],
    {encoding: 'utf8', maxBuffer: 64 * 1024 * 1024},
  );
  if (run.status !== 0)
    throw new Error(`blender failed (${run.status}):\n${run.stdout.slice(-2000)}\n${run.stderr.slice(-2000)}`);
}

/** @param {number} t */
const smoothstep = (t) => {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
};

/**
 * A frame of `size` pixels whose alpha is `alphaAt(u, v)` — u and v from −1 to 1 across the frame —
 * in the colour `rgb`: straight alpha, the colour kept under every pixel the alpha reaches.
 * @param {number} w
 * @param {number} h
 * @param {[number, number, number]} rgb
 * @param {(u: number, v: number) => number} alphaAt
 */
function soft(w, h, rgb, alphaAt) {
  const img = new Img(w, h);
  img.paint((x, y) => {
    const u = ((x + 0.5) / w) * 2 - 1;
    const v = ((y + 0.5) / h) * 2 - 1;
    const a = Math.round(255 * Math.min(1, Math.max(0, alphaAt(u, v))));
    return a > 0 ? [rgb[0], rgb[1], rgb[2], a] : undefined;
  });
  return img;
}

/** A puff of breath: a round falloff broken up by noise, so that it reads as vapour, not as a disc. */
const puff = () =>
  soft(64, 64, [236, 242, 255], (u, v) => {
    const r = Math.hypot(u, v);
    const cloud = fbm((u + 1) * 2.2, (v + 1) * 2.2, 41, 4);
    return (1 - smoothstep(r * (0.8 + 0.5 * cloud))) * (0.55 + 0.6 * cloud);
  });

/** A drop: a teardrop, round below and pointed above, with a light rim on its left. */
const drop = () =>
  soft(12, 28, [196, 222, 255], (u, v) => {
    // the width of the drop at the height v: a point at the top, the round body below
    const y = (v + 1) / 2;
    const half = y < 0.62 ? y / 0.62 : Math.sqrt(Math.max(0, 1 - ((y - 0.62) / 0.38) ** 2));
    const edge = half <= 0 ? 0 : 1 - smoothstep((Math.abs(u) - half * 0.85) / 0.25);
    const rim = 0.65 + 0.35 * smoothstep(-u * 2);
    return edge * rim;
  });

/** A droplet: a small soft bead. */
const droplet = () => soft(10, 10, [210, 230, 255], (u, v) => 1 - smoothstep(Math.hypot(u, v) * 1.15 - 0.15));

/** A spark: a white-hot core in an orange glow, made for an additive blend. */
const spark = () => {
  const img = new Img(24, 24);
  img.paint((x, y) => {
    const r = Math.hypot((x + 0.5) / 12 - 1, (y + 0.5) / 12 - 1);
    const core = 1 - smoothstep(r / 0.28);
    const glow = (1 - smoothstep(r)) ** 2;
    const a = Math.min(1, core + glow * 0.75);
    if (a <= 0) return undefined;
    const hot = core / Math.max(a, 1e-6);
    return [255, Math.round(150 + 105 * hot), Math.round(60 + 195 * hot), Math.round(a * 255)];
  });
  return img;
};

/** A snowflake: six arms with a soft glow around them. */
const flake = () =>
  soft(24, 24, [240, 246, 255], (u, v) => {
    const r = Math.hypot(u, v);
    const angle = Math.atan2(v, u);
    // the distance from the nearest of the six arms, in the units of the frame
    const sector = Math.PI / 3;
    const off = Math.abs((((angle % sector) + sector) % sector) - sector / 2) - sector / 2;
    const toArm = Math.abs(Math.sin(off)) * r;
    const arms = (1 - smoothstep(toArm / 0.09)) * (1 - smoothstep((r - 0.7) / 0.2));
    const glow = 0.35 * (1 - smoothstep(r));
    return Math.max(arms, glow);
  });

/**
 * @param {Output} out
 * @param {{skipRender?: boolean}} [opts]
 */
export async function generate(out, opts = {}) {
  const cached = fs.existsSync(path.join(CACHE, 'points.json')) && fs.existsSync(path.join(CACHE, 'yard.png'));
  if (!opts.skipRender || !cached) render();
  const points = JSON.parse(fs.readFileSync(path.join(CACHE, 'points.json'), 'utf8'));
  check(
    points.canvas[0] === CANVAS.width && points.canvas[1] === CANVAS.height,
    `the canvas of the render is ${CANVAS.width} × ${CANVAS.height}`,
  );

  // the backdrop
  out.bytes('yard.webp', await sharp(path.join(CACHE, 'yard.png')).webp({quality: 90, effort: 6}).toBuffer());
  out.json('yard.json', points);

  // the particles, untrimmed: the emitter takes the aspect of a frame from its size
  const {sheet, frames} = pack(
    [
      {name: 'puff', img: puff()},
      {name: 'drop', img: drop()},
      {name: 'droplet', img: droplet()},
      {name: 'spark', img: spark()},
      {name: 'flake', img: flake()},
    ],
    {padding: 2},
  );
  out.png('particles.png', sheet);
  out.json('particles.json', texturePackerHash(frames, {image: 'particles.png', width: sheet.width, height: sheet.height}));
}
