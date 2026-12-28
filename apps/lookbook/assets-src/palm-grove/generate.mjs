// palm-grove: the three date palms of the demo palm-grove and the world around them. `paint.mjs` paints
// the fronds, dates and bark, `blender_palms.py` models the palms in Blender and exports them as one
// `.glb`; `paint-world.mjs` paints the sand, the sky and the paint of the radio telescope dish, which
// `blender_dish.py` models. README.md documents the files.
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import {ASSETS_SRC, check} from '../lib/output.mjs';
import {paintBark, paintFronds} from './paint.mjs';
import {paintDish, paintSand, paintSky} from './paint-world.mjs';

/** @typedef {import('../lib/output.mjs').Output} Output */

/**
 * The parts of the JSON chunk the checks read.
 * @typedef {object} Gltf
 * @property {{nodes: number[]}[]} scenes
 * @property {{name: string, mesh?: number, translation?: number[], rotation?: number[], scale?: number[]}[]} nodes
 * @property {{primitives: {attributes: {POSITION: number}, indices: number, material: number}[]}[]} meshes
 * @property {{name: string, alphaMode?: string, doubleSided?: boolean}[]} materials
 * @property {{count: number, min?: number[], max?: number[]}[]} accessors
 * @property {{mimeType: string}[]} images
 * @property {{name: string}[]} [animations]
 * @property {object[]} [skins]
 */

const HERE = path.join(ASSETS_SRC, 'palm-grove');
const CACHE = path.join(HERE, '.render-cache');
const GLB = 'palms.glb';
const DISH = 'dish.glb';
const WORLD = ['sand.webp', 'sky.webp'];

/** The nodes the demo looks the palms up by. */
const PALMS = ['palm_pair', 'palm_tall', 'palm_young'];
const TRIANGLES = [3000, 5000];
const MAX_BYTES = 1.5 * 1024 * 1024;
/** The dish, the sand and the sky together; the palms are not counted. */
const MAX_WORLD_BYTES = 3 * 1024 * 1024;
const DISH_TRIANGLES = 20000;
const SPOTS = ['palm_spot_1', 'palm_spot_2', 'palm_spot_3'];
/** The meshes of `dish.glb`, by name. */
const DISH_MESHES = ['dish', 'drift'];

function blender() {
  const which = spawnSync('which', ['blender'], {encoding: 'utf8'});
  return which.status === 0 ? which.stdout.trim() : '/usr/bin/blender';
}

/**
 * Runs a Blender script headless, with the cache directory as its first argument; other demos run their
 * scripts through it too.
 * @param {string} script the path of the script
 * @param {string} cache
 * @param {string[]} more what else the script takes
 */
export function runBlender(script, cache, ...more) {
  // without --python-exit-code Blender answers 0 for a script that threw
  const run = spawnSync(
    blender(),
    ['-b', '--factory-startup', '--python-exit-code', '1', '--python', script, '--', cache, ...more],
    {
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
    },
  );
  if (run.status !== 0)
    throw new Error(`blender failed (${run.status}):\n${run.stdout.slice(-2000)}\n${run.stderr.slice(-2000)}`);
}

async function render() {
  fs.rmSync(CACHE, {recursive: true, force: true});
  fs.mkdirSync(CACHE, {recursive: true});
  fs.writeFileSync(path.join(CACHE, 'fronds.webp'), await paintFronds());
  fs.writeFileSync(path.join(CACHE, 'bark.webp'), await paintBark());
  fs.writeFileSync(path.join(CACHE, 'dish.webp'), await paintDish());
  fs.writeFileSync(path.join(CACHE, 'sand.webp'), await paintSand());
  fs.writeFileSync(path.join(CACHE, 'sky.webp'), await paintSky());
  runBlender(path.join(HERE, 'blender_palms.py'), CACHE);
  runBlender(path.join(HERE, 'blender_dish.py'), CACHE);
}

/**
 * The JSON chunk of a binary glTF.
 * @param {Buffer} glb
 * @param {string} [name]
 * @returns {Gltf}
 */
export function gltfJson(glb, name = GLB) {
  check(glb.readUInt32LE(0) === 0x46546c67, `${name} is a binary glTF`);
  check(glb.readUInt32LE(16) === 0x4e4f534a, `${name} starts with its JSON chunk`);
  return JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString('utf8'));
}

/**
 * @param {Gltf} gltf
 * @param {string} name
 */
function checkPalm({nodes, meshes, accessors}, name) {
  const node = nodes.find((n) => n.name === name);
  check(node?.mesh !== undefined, `${GLB} has a mesh node named ${name}`);
  check(!node.translation && !node.rotation && !node.scale, `${name} stands at the origin, unturned and unscaled`);
  const {primitives} = meshes[node.mesh];
  const triangles = primitives.reduce((sum, p) => sum + accessors[p.indices].count / 3, 0);
  check(
    triangles >= TRIANGLES[0] && triangles <= TRIANGLES[1],
    `${name} has ${TRIANGLES.join(' to ')} triangles, not ${triangles}`,
  );
  const foot = Math.min(...primitives.map((p) => accessors[p.attributes.POSITION].min?.[1] ?? Number.NaN));
  check(Math.abs(foot) < 0.01, `the foot of ${name} is at y = 0, not ${foot}`);
  for (const {attributes} of primitives) {
    for (const attribute of ['NORMAL', 'TEXCOORD_0', 'COLOR_0']) check(attribute in attributes, `${name} has ${attribute}`);
  }
}

/**
 * The dish: two meshes at the origin, the dish cut at the ground and the drift of sand along the cut,
 * within their triangles, and the three places of the palms that grow through it.
 * @param {Buffer} glb
 */
function checkDish(glb) {
  const {scenes, nodes, meshes, materials, accessors, images} = gltfJson(glb, DISH);
  const top = scenes[0].nodes.map((index) => nodes[index].name).sort();
  const names = [...DISH_MESHES, ...SPOTS].sort();
  check(top.join() === names.join(), `the top-level nodes of ${DISH} are ${names.join(', ')}, not ${top.join(', ')}`);
  let triangles = 0;
  for (const name of DISH_MESHES) {
    const node = nodes.find((n) => n.name === name);
    check(
      node?.mesh !== undefined && !node.translation && !node.rotation && !node.scale,
      `${name} is a mesh at the origin, unturned`,
    );
    triangles += meshes[node.mesh].primitives.reduce((sum, p) => sum + accessors[p.indices].count / 3, 0);
  }
  check(triangles <= DISH_TRIANGLES, `dish and drift have at most ${DISH_TRIANGLES} triangles, not ${triangles}`);
  const dish = nodes.find((n) => n.name === 'dish');
  const {primitives} = meshes[dish?.mesh ?? 0];
  const min = [0, 1, 2].map((k) => Math.min(...primitives.map((p) => accessors[p.attributes.POSITION].min?.[k] ?? Number.NaN)));
  const max = [0, 1, 2].map((k) => Math.max(...primitives.map((p) => accessors[p.attributes.POSITION].max?.[k] ?? Number.NaN)));
  check(Math.abs(min[1]) < 0.01, `the dish is cut at the ground, y = 0, not ${min[1]}`);
  const across = Math.max(max[0] - min[0], max[2] - min[2]);
  check(across > 13.5 && across < 15, `the dish is about 14 m across, not ${across}`);
  for (const {attributes} of primitives) {
    for (const attribute of ['NORMAL', 'TEXCOORD_0', 'COLOR_0']) check(attribute in attributes, `dish has ${attribute}`);
  }
  check(
    materials.map((m) => m.name).join() === 'dish,sand' && materials.every((m) => !m.alphaMode && !m.doubleSided),
    `${DISH} has two opaque, one-sided materials, dish and sand`,
  );
  check(images.length === 1 && images[0].mimeType === 'image/webp', `${DISH} carries one texture, as WebP`);
  for (const name of SPOTS) {
    const spot = nodes.find((n) => n.name === name);
    check(spot?.mesh === undefined && spot?.translation?.[1] === 0, `${name} is an empty on the ground`);
  }
}

/**
 * How far apart the pixels across the edges of a picture are, against how far apart neighbours are
 * inside it, per channel and pixel: `[across the left and right edge, across the top and bottom edge,
 * between neighbouring columns, between neighbouring rows]`, the last two the mean over the picture.
 * @param {Buffer} webp
 */
export async function edges(webp) {
  const {data, info} = await sharp(webp).raw().toBuffer({resolveWithObject: true});
  const {width, height, channels} = info;
  const px = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ c) => data[(y * width + x) * channels + c];
  let [leftRight, topBottom, columns, rows] = [0, 0, 0, 0];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      for (let c = 0; c < 3; c++) {
        const here = px(x, y, c);
        if (x > 0) columns += Math.abs(here - px(x - 1, y, c));
        else leftRight += Math.abs(here - px(width - 1, y, c));
        if (y > 0) rows += Math.abs(here - px(x, y - 1, c));
        else topBottom += Math.abs(here - px(x, height - 1, c));
      }
    }
  }
  const seams = [leftRight / height, topBottom / width, columns / (width - 1) / height, rows / (height - 1) / width];
  return {info, data, seams: seams.map((v) => v / 3)};
}

/** Whether a seam is no wider than the steps between neighbours inside the picture. */
export const closes = (/** @type {number} */ seam, /** @type {number} */ inside) => seam <= 2 * inside + 0.1;

/**
 * The sand tiles without a seam; the sky closes left and right, and its first and last row are one
 * colour each.
 * @param {Buffer} sand
 * @param {Buffer} sky
 */
async function checkWorld(sand, sky) {
  const ground = await edges(sand);
  check(ground.info.width === 1024 && ground.info.height === 1024, 'sand.webp is 1024 × 1024');
  const [leftRight, topBottom, columns, rows] = ground.seams;
  check(closes(leftRight, columns), `sand.webp tiles left to right: ${leftRight} across the edge, ${columns} inside`);
  check(closes(topBottom, rows), `sand.webp tiles top to bottom: ${topBottom} across the edge, ${rows} inside`);
  const dome = await edges(sky);
  const {width, height, channels} = dome.info;
  check(width === 4096 && height === 2048, 'sky.webp is 4096 × 2048');
  check(closes(dome.seams[0], dome.seams[2]), `sky.webp closes left and right: ${dome.seams[0]} across, ${dome.seams[2]} inside`);
  for (const y of [0, height - 1]) {
    let spread = 0;
    for (let c = 0; c < 3; c++) {
      const row = Array.from({length: width}, (_, x) => dome.data[(y * width + x) * channels + c]);
      spread = Math.max(spread, Math.max(...row) - Math.min(...row));
    }
    check(spread <= 3, `row ${y} of sky.webp is one colour, not ${spread} apart`);
  }
}

/**
 * @param {Output} out
 * @param {{skipRender?: boolean}} [opts]
 */
export async function generate(out, opts = {}) {
  const cached = [GLB, DISH, ...WORLD].every((file) => fs.existsSync(path.join(CACHE, file)));
  if (!opts.skipRender || !cached) await render();
  const glb = fs.readFileSync(path.join(CACHE, GLB));
  const gltf = gltfJson(glb);
  const top = gltf.scenes[0].nodes.map((index) => gltf.nodes[index].name).sort();
  check(top.join() === PALMS.join(), `the top-level nodes of ${GLB} are ${PALMS.join(', ')}, not ${top.join(', ')}`);
  for (const name of PALMS) checkPalm(gltf, name);
  for (const {name, alphaMode, doubleSided} of gltf.materials) {
    check((alphaMode === 'MASK') === (name !== 'bark'), `the fronds alone are cut out, by MASK, not ${name} by ${alphaMode}`);
    check((doubleSided === true) === (name === 'fronds'), `fronds alone is double-sided, not ${name}`);
  }
  check(gltf.materials.length === 3, `${GLB} has three materials`);
  check(
    gltf.images.length === 2 && gltf.images.every((i) => i.mimeType === 'image/webp'),
    `${GLB} carries two textures, as WebP`,
  );
  check(glb.length < MAX_BYTES, `${GLB} stays below 1.5 MB, not ${glb.length} bytes`);
  out.bytes(GLB, glb);

  const dish = fs.readFileSync(path.join(CACHE, DISH));
  checkDish(dish);
  const [sand, sky] = WORLD.map((file) => fs.readFileSync(path.join(CACHE, file)));
  await checkWorld(sand, sky);
  const bytes = dish.length + sand.length + sky.length;
  check(bytes < MAX_WORLD_BYTES, `dish, sand and sky stay below 3 MB together, not ${bytes} bytes`);
  out.bytes(DISH, dish);
  out.bytes('sand.webp', sand);
  out.bytes('sky.webp', sky);
}
