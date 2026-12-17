// palm-grove: the three date palms of the demo palm-grove. `paint.mjs` paints their fronds, dates and
// bark, `blender_palms.py` models them in Blender and exports them as one `.glb`. README.md documents
// the file.
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {ASSETS_SRC, check} from '../lib/output.mjs';
import {paintBark, paintFronds} from './paint.mjs';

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
 */

const HERE = path.join(ASSETS_SRC, 'palm-grove');
const CACHE = path.join(HERE, '.render-cache');
const GLB = 'palms.glb';

/** The nodes the demo looks the palms up by. */
const PALMS = ['palm_pair', 'palm_tall', 'palm_young'];
const TRIANGLES = [3000, 5000];
const MAX_BYTES = 1.5 * 1024 * 1024;

function blender() {
  const which = spawnSync('which', ['blender'], {encoding: 'utf8'});
  return which.status === 0 ? which.stdout.trim() : '/usr/bin/blender';
}

async function render() {
  fs.rmSync(CACHE, {recursive: true, force: true});
  fs.mkdirSync(CACHE, {recursive: true});
  fs.writeFileSync(path.join(CACHE, 'fronds.webp'), await paintFronds());
  fs.writeFileSync(path.join(CACHE, 'bark.webp'), await paintBark());
  const script = path.join(HERE, 'blender_palms.py');
  // without --python-exit-code Blender answers 0 for a script that threw
  const run = spawnSync(blender(), ['-b', '--factory-startup', '--python-exit-code', '1', '--python', script, '--', CACHE], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  if (run.status !== 0)
    throw new Error(`blender failed (${run.status}):\n${run.stdout.slice(-2000)}\n${run.stderr.slice(-2000)}`);
}

/**
 * The JSON chunk of a binary glTF.
 * @param {Buffer} glb
 * @returns {Gltf}
 */
function gltfJson(glb) {
  check(glb.readUInt32LE(0) === 0x46546c67, `${GLB} is a binary glTF`);
  check(glb.readUInt32LE(16) === 0x4e4f534a, `${GLB} starts with its JSON chunk`);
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
 * @param {Output} out
 * @param {{skipRender?: boolean}} [opts]
 */
export async function generate(out, opts = {}) {
  if (!opts.skipRender || !fs.existsSync(path.join(CACHE, GLB))) await render();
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
}
