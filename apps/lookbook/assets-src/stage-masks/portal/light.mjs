// stage-masks/portal: the light on the floor of the hallway. Not worked out but **baked**: Blender
// builds the hallway as a real room (`blender_hallway.py`) from the numbers of `kit.mjs` and the
// albedo drawn by `hall.mjs`, and Cycles bakes what each lamp alone throws on the floor. The bakes
// are packed here as the strips of one atlas, each at the level the demo lights its hallway with.
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import {ASSETS_SRC, check} from '../../lib/output.mjs';
import {DOOR, DOORS, FLOOR_LIGHT, FLOOR_PERIOD, FRAME, HALL, LAMPS, LIT_DOOR, PORTAL, sat, WALL, WALL_PERIOD} from './kit.mjs';

const HERE = path.join(ASSETS_SRC, 'stage-masks', 'portal');
const CACHE = path.join(HERE, '.render-cache');

/** The strips of the atlas, in this order: the sconces as the demo counts them, then the other two. */
const LIGHTS = [...Array.from({length: LAMPS.perSide * 2}, (_, i) => `sconce-${i}`), 'picture-lamp', 'door'];
/** texels of the neighbouring strip never reach a filtered sample: each strip repeats its edge this far */
const GUTTER = 2;
const COLUMNS = 6;

/**
 * What a bake is multiplied with, by the kind of its lamp. Blender's lamps shine at a level of their
 * own; these put the floor where the demo had it — as dark as before: the ten sconces at full power
 * light it on average as much as the light the demo used to work out for them (0.2 in the red).
 */
const LEVEL = {sconce: 1, 'picture-lamp': 3, door: 0.15};
/**
 * The light under the door is cut off at this much, before its level: next to the slit it is a
 * thousand times what it is two steps into the hallway, and a strip that held all of it would
 * spend its 8 bits on a few texels the demo covers with a glowing line anyway.
 */
const DOOR_CEILING = 8;

/** @param {string} name */
const kindOf = (name) => /** @type {keyof typeof LEVEL} */ (name.startsWith('sconce') ? 'sconce' : name);

function blender() {
  const which = spawnSync('which', ['blender'], {encoding: 'utf8'});
  return which.status === 0 ? which.stdout.trim() : '/usr/bin/blender';
}

/**
 * Empties the cache and lays out what Blender reads: the numbers of the hallway and the albedo.
 * @param {{wall: Buffer, floor: Buffer, doors: Buffer, doorFrames: Record<string, {x: number, y: number, w: number, h: number}>}} albedo
 */
export function prepare(albedo) {
  fs.rmSync(CACHE, {recursive: true, force: true});
  fs.mkdirSync(CACHE, {recursive: true});
  fs.writeFileSync(path.join(CACHE, 'wall.webp'), albedo.wall);
  fs.writeFileSync(path.join(CACHE, 'floor.webp'), albedo.floor);
  fs.writeFileSync(path.join(CACHE, 'doors.webp'), albedo.doors);
  const scene = {
    hall: HALL,
    wall: WALL,
    wallPeriod: WALL_PERIOD,
    floorPeriod: FLOOR_PERIOD,
    frame: FRAME,
    portal: PORTAL,
    door: {...DOOR, frames: albedo.doorFrames},
    doors: DOORS,
    litDoor: LIT_DOOR,
    lamps: LAMPS,
    light: FLOOR_LIGHT,
  };
  fs.writeFileSync(path.join(CACHE, 'scene.json'), `${JSON.stringify(scene, null, 2)}\n`);
}

function bake() {
  const run = spawnSync(blender(), ['-b', '--factory-startup', '--python', path.join(HERE, 'blender_hallway.py'), '--', CACHE], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  if (run.status !== 0)
    throw new Error(`blender failed (${run.status}):\n${run.stdout.slice(-2000)}\n${run.stderr.slice(-2000)}`);
}

/** The sRGB transfer of a linear value in 0..1, as a byte: the texture is decoded by the GPU. */
function srgbByte(/** @type {number} */ v) {
  const c = sat(v);
  return Math.round((c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055) * 255);
}

/**
 * The light of the floor: bakes it, unless `skipRender` finds the last bake in the cache, and packs
 * the strips. `albedo`: the images Blender colours the hallway with.
 * @param {Parameters<typeof prepare>[0]} albedo
 * @param {{skipRender?: boolean}} [opts]
 */
export async function renderFloorLight(albedo, opts = {}) {
  const cached = fs.existsSync(path.join(CACHE, 'light.json'));
  if (!opts.skipRender || !cached) {
    prepare(albedo);
    bake();
  }
  /** @type {{width: number, height: number, names: string[]}} */
  const baked = JSON.parse(fs.readFileSync(path.join(CACHE, 'light.json'), 'utf8'));
  const {width: w, height: h} = baked;
  check(
    w === HALL.halfWidth * 2 * FLOOR_LIGHT.texelsPerUnit && h === FLOOR_LIGHT.length * FLOOR_LIGHT.texelsPerUnit,
    `the bake has the size of the floor's light, got ${w} × ${h}`,
  );
  check(LIGHTS.join() === baked.names.join(), `the bake has the lights ${LIGHTS.join(', ')}, got ${baked.names.join(', ')}`);

  const cellW = w + 2 * GUTTER;
  const cellH = h + 2 * GUTTER;
  const rows = Math.ceil(LIGHTS.length / COLUMNS);
  const W = cellW * COLUMNS;
  const H = cellH * rows;
  const bytes = new Uint8Array(W * H * 3);
  const strips = LIGHTS.map((name, index) => {
    const file = fs.readFileSync(path.join(CACHE, `${name}.f32`));
    check(file.length === w * h * 12, `${name}.f32 holds ${w} × ${h} texels of three floats`);
    const light = new Float32Array(file.buffer, file.byteOffset, w * h * 3);
    let peak = 0;
    for (const v of light) if (v > peak) peak = v;
    check(peak > 0, `${name} lights the floor`);
    if (kindOf(name) === 'door') peak = Math.min(peak, DOOR_CEILING);
    const x0 = (index % COLUMNS) * cellW;
    const y0 = Math.floor(index / COLUMNS) * cellH;
    for (let y = 0; y < cellH; y++) {
      const sy = Math.min(h - 1, Math.max(0, y - GUTTER));
      for (let x = 0; x < cellW; x++) {
        const sx = Math.min(w - 1, Math.max(0, x - GUTTER));
        const s = (sy * w + sx) * 3;
        const d = ((y0 + y) * W + x0 + x) * 3;
        bytes[d] = srgbByte(light[s] / peak);
        bytes[d + 1] = srgbByte(light[s + 1] / peak);
        bytes[d + 2] = srgbByte(light[s + 2] / peak);
      }
    }
    // the strip holds its light over its peak: `scale` gives it back, at the level of the demo
    return {name, x: x0 + GUTTER, y: y0 + GUTTER, scale: Number((peak * LEVEL[kindOf(name)]).toPrecision(4))};
  });
  const image = await sharp(Buffer.from(bytes.buffer), {raw: {width: W, height: H, channels: 3}})
    .webp({quality: 92, effort: 6, smartSubsample: true})
    .toBuffer();
  return {image, layout: {length: FLOOR_LIGHT.length, size: {w: W, h: H}, strip: {w, h}, strips}};
}
