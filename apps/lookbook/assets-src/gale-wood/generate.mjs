// gale-wood: the painted forest of the demo gale-wood. `paint.mjs` paints the bark, the leaf cards and
// the skin of the folk with the stamps of `stamps.mjs`, `blender_trees.py` models the four tree species
// in Blender and exports them as one `.glb`, `blender_folk.py` models the folk and renders the frames of
// its animations into the cache. README.md documents the files.
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import {ASSETS_SRC, check} from '../lib/output.mjs';
import {paintBark, paintFolkSkin, paintLeaves, SPECIES} from './paint.mjs';

/** @typedef {import('../lib/output.mjs').Output} Output */
/** @typedef {import('./paint.mjs').Picture} Picture */

/**
 * The parts of the JSON chunk the checks read.
 * @typedef {object} Gltf
 * @property {{nodes: number[]}[]} scenes
 * @property {{name: string, mesh?: number, translation?: number[], rotation?: number[], scale?: number[]}[]} nodes
 * @property {{primitives: {attributes: {POSITION: number, [name: string]: number}, indices: number, material: number}[]}[]} meshes
 * @property {{name: string, alphaMode?: string, alphaCutoff?: number, doubleSided?: boolean}[]} materials
 * @property {{count: number, min?: number[], max?: number[]}[]} accessors
 * @property {{mimeType: string}[]} images
 * @property {string[]} [extensionsRequired]
 */

const HERE = path.join(ASSETS_SRC, 'gale-wood');
const CACHE = path.join(HERE, '.render-cache');
const TREES = 'trees.glb';

const TRIANGLES = [2000, 6000];
/** The height of each species, in metres, from the table of the brief the trees are modelled to. */
const HEIGHTS = {tree_corkscrew: [8, 9], tree_lantern: [5, 6], tree_knot: [7, 8], fir_spire: [10, 12]};
const MAX_BYTES = 2.5 * 1024 * 1024;
/** The animations of the folk and their frame counts, as `blender_folk.py` renders them. */
const FOLK = {peek: 8, blink: 4, hide: 1};
const FOLK_FRAMES = Object.entries(FOLK).flatMap(([anim, count]) =>
  Array.from({length: count}, (_, i) => path.join(CACHE, 'folk', `${anim}-${String(i).padStart(2, '0')}.png`)),
);

/**
 * @param {Picture} picture
 * @param {boolean} alpha
 */
function webp({width, height, data}, alpha) {
  const image = sharp(data, {raw: {width, height, channels: 4}});
  // the clear pixels of the leaves keep their colour (`exact`), or the mipmaps would darken every edge
  return alpha
    ? image.webp({quality: 82, alphaQuality: 80, effort: 6, smartSubsample: true, exact: true}).toBuffer()
    : image.removeAlpha().webp({quality: 84, effort: 6, smartSubsample: true}).toBuffer();
}

function blender() {
  const which = spawnSync('which', ['blender'], {encoding: 'utf8'});
  return which.status === 0 ? which.stdout.trim() : '/usr/bin/blender';
}

/**
 * Runs one of the Blender scripts on the cache.
 * @param {string} script
 */
function runBlender(script) {
  // without --python-exit-code Blender answers 0 for a script that threw
  const run = spawnSync(
    blender(),
    ['-b', '--factory-startup', '--python-exit-code', '1', '--python', path.join(HERE, script), '--', CACHE],
    {encoding: 'utf8', maxBuffer: 64 * 1024 * 1024},
  );
  if (run.status !== 0)
    throw new Error(`blender failed (${run.status}):\n${run.stdout.slice(-2000)}\n${run.stderr.slice(-2000)}`);
}

async function render() {
  fs.rmSync(CACHE, {recursive: true, force: true});
  fs.mkdirSync(CACHE, {recursive: true});
  fs.writeFileSync(path.join(CACHE, 'bark.webp'), await webp(paintBark(), false));
  fs.writeFileSync(path.join(CACHE, 'leaves.webp'), await webp(paintLeaves(), true));
  fs.writeFileSync(path.join(CACHE, 'folk-skin.webp'), await webp(paintFolkSkin(), false));
  runBlender('blender_trees.py');
  runBlender('blender_folk.py');
}

/**
 * Every frame of the folk is in the cache, 256 × 384 with an alpha channel and something drawn on it,
 * and `folk.json` beside them names the cover line the peek leans past.
 */
async function checkFolk() {
  for (const file of FOLK_FRAMES) {
    const name = path.relative(CACHE, file);
    check(fs.existsSync(file), `blender_folk.py rendered ${name}`);
    const image = sharp(file);
    const {width, height, hasAlpha} = await image.metadata();
    check(width === 256 && height === 384 && hasAlpha, `${name} is 256 × 384 with alpha, not ${width} × ${height}`);
    const {channels} = await image.stats();
    check((channels[3]?.max ?? 0) > 0, `${name} is not blank`);
  }
  const meta = path.join(CACHE, 'folk', 'folk.json');
  check(fs.existsSync(meta), 'blender_folk.py wrote folk/folk.json');
  const {coverU} = JSON.parse(fs.readFileSync(meta, 'utf8'));
  check(typeof coverU === 'number' && coverU > 0 && coverU < 1, `folk.json has a cover line within the frame, not ${coverU}`);
}

/**
 * The JSON chunk of a binary glTF.
 * @param {Buffer} glb
 * @param {string} name
 * @returns {Gltf}
 */
function gltfJson(glb, name) {
  check(glb.readUInt32LE(0) === 0x46546c67, `${name} is a binary glTF`);
  check(glb.readUInt32LE(16) === 0x4e4f534a, `${name} starts with its JSON chunk`);
  return JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString('utf8'));
}

/**
 * One tree: a mesh at the origin, unturned, its foot at y = 0, its height and triangles within their
 * bounds, every primitive with normals, uv and a vertex colour, and the pods on the lantern tree alone.
 * @param {Gltf} gltf
 * @param {string} name
 */
function checkTree({nodes, meshes, materials, accessors}, name) {
  const node = nodes.find((n) => n.name === name);
  check(node?.mesh !== undefined, `${TREES} has a mesh node named ${name}`);
  check(!node.translation && !node.rotation && !node.scale, `${name} stands at the origin, unturned and unscaled`);
  const {primitives} = meshes[node.mesh];
  const triangles = primitives.reduce((sum, p) => sum + accessors[p.indices].count / 3, 0);
  check(
    triangles >= TRIANGLES[0] && triangles <= TRIANGLES[1],
    `${name} has ${TRIANGLES.join(' to ')} triangles, not ${triangles}`,
  );
  const foot = Math.min(...primitives.map((p) => accessors[p.attributes.POSITION].min?.[1] ?? Number.NaN));
  check(Math.abs(foot) < 0.01, `the foot of ${name} is at y = 0, not ${foot}`);
  const top = Math.max(...primitives.map((p) => accessors[p.attributes.POSITION].max?.[1] ?? Number.NaN));
  const [low, high] = HEIGHTS[/** @type {keyof typeof HEIGHTS} */ (name)];
  check(top >= low && top <= high, `${name} is ${low} to ${high} m high, not ${top}`);
  for (const {attributes} of primitives) {
    for (const attribute of ['NORMAL', 'TEXCOORD_0', 'COLOR_0']) check(attribute in attributes, `${name} has ${attribute}`);
    check(!('TEXCOORD_1' in attributes), `${name} has one UV set`);
  }
  const names = primitives.map((p) => materials[p.material].name).sort();
  const expected = name === 'tree_lantern' ? ['bark', 'leaves', 'pods'] : ['bark', 'leaves'];
  check(names.join() === expected.join(), `the parts of ${name} are ${expected.join(', ')}, not ${names.join(', ')}`);
}

/**
 * @param {Output} out
 * @param {{skipRender?: boolean}} [opts]
 */
export async function generate(out, opts = {}) {
  const cached = [path.join(CACHE, TREES), ...FOLK_FRAMES].every((file) => fs.existsSync(file));
  if (!opts.skipRender || !cached) await render();
  // the frames stay in the cache: packing them into the atlas of the folk is a later step
  await checkFolk();

  const glb = fs.readFileSync(path.join(CACHE, TREES));
  const gltf = gltfJson(glb, TREES);
  const top = gltf.scenes[0].nodes.map((index) => gltf.nodes[index].name).sort();
  const species = [...SPECIES].sort();
  check(top.join() === species.join(), `the top-level nodes of ${TREES} are ${species.join(', ')}, not ${top.join(', ')}`);
  for (const name of SPECIES) checkTree(gltf, name);
  const materials = gltf.materials.map((m) => m.name).sort();
  check(materials.join() === 'bark,leaves,pods', `${TREES} has the materials bark, leaves and pods, not ${materials.join(', ')}`);
  for (const {name, alphaMode, alphaCutoff, doubleSided} of gltf.materials) {
    const leaves = name === 'leaves';
    check(
      leaves ? alphaMode === 'MASK' && Math.abs((alphaCutoff ?? 0) - 0.4) < 1e-6 : !alphaMode,
      `the leaves alone are cut out, by MASK at 0.4, not ${name} by ${alphaMode} at ${alphaCutoff}`,
    );
    check((doubleSided === true) === leaves, `the leaves alone are double-sided, not ${name}`);
  }
  check(
    gltf.images.length === 2 && gltf.images.every((i) => i.mimeType === 'image/webp'),
    `${TREES} carries two textures, as WebP`,
  );
  check(gltf.extensionsRequired?.includes('EXT_texture_webp') === true, `${TREES} requires EXT_texture_webp`);
  check(glb.length <= MAX_BYTES, `${TREES} stays within 2.5 MB, not ${glb.length} bytes`);
  out.bytes(TREES, glb);
}
