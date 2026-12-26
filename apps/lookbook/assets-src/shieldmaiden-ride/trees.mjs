// The trees of shieldmaiden-ride: `paint-trees.mjs` paints the leaves and the barks, `blender_trees.py`
// grows the six trees in Blender and exports them as `trees.glb`. `generate.mjs` calls `generateTrees()`;
// run by itself, `node trees.mjs [--skip-render]`, it writes that one file and leaves the others alone.
import fs from 'node:fs';
import path from 'node:path';
import {ASSETS_SRC, check, Output} from '../lib/output.mjs';
import {gltfJson, runBlender} from '../palm-grove/generate.mjs';
import {paintBark, paintLeaves} from './paint-trees.mjs';

const HERE = path.join(ASSETS_SRC, 'shieldmaiden-ride');
const CACHE = path.join(HERE, '.render-cache', 'trees');
const GLB = 'trees.glb';
const MAX_BYTES = 4 * 1024 * 1024;

/**
 * The nodes a page looks the trees up by: the range of their height in metres, and of their triangles.
 * @type {Record<string, {height: [number, number], triangles: [number, number]}>}
 */
const TREES = {
  birch: {height: [10, 12], triangles: [4000, 12000]},
  juniper: {height: [1.4, 1.9], triangles: [1000, 3000]},
  oak: {height: [11.5, 13], triangles: [4000, 12000]},
  pine: {height: [12.5, 14], triangles: [4000, 12000]},
  rowan: {height: [5.7, 6.8], triangles: [4000, 12000]},
  spruce: {height: [14.5, 16], triangles: [4000, 12000]},
};

async function render() {
  fs.rmSync(CACHE, {recursive: true, force: true});
  fs.mkdirSync(CACHE, {recursive: true});
  fs.writeFileSync(path.join(CACHE, 'leaves.webp'), await paintLeaves());
  fs.writeFileSync(path.join(CACHE, 'bark.webp'), await paintBark());
  runBlender(path.join(HERE, 'blender_trees.py'), CACHE);
}

/**
 * @param {Output} out
 * @param {{skipRender?: boolean}} [opts]
 */
export async function generateTrees(out, opts = {}) {
  if (!opts.skipRender || !fs.existsSync(path.join(CACHE, GLB))) await render();
  const glb = fs.readFileSync(path.join(CACHE, GLB));
  const {scenes, nodes, meshes, materials, accessors, images} = gltfJson(glb, GLB);
  const names = Object.keys(TREES).join();
  const top = scenes[0].nodes.map((index) => nodes[index].name).sort();
  check(top.join() === names, `the top-level nodes of ${GLB} are ${names}, not ${top.join()}`);
  for (const [name, {height, triangles}] of Object.entries(TREES)) {
    const node = nodes.find((n) => n.name === name);
    check(
      node?.mesh !== undefined && !node.translation && !node.rotation && !node.scale,
      `${name} is a mesh at the origin, unturned and unscaled`,
    );
    const {primitives} = meshes[node.mesh];
    const count = primitives.reduce((sum, p) => sum + accessors[p.indices].count / 3, 0);
    check(count >= triangles[0] && count <= triangles[1], `${name} has ${triangles.join(' to ')} triangles, not ${count}`);
    const foot = Math.min(...primitives.map((p) => accessors[p.attributes.POSITION].min?.[1] ?? Number.NaN));
    const tip = Math.max(...primitives.map((p) => accessors[p.attributes.POSITION].max?.[1] ?? Number.NaN));
    check(Math.abs(foot) < 0.01, `the foot of ${name} is at y = 0, not ${foot}`);
    check(tip >= height[0] && tip <= height[1], `${name} is ${height.join(' to ')} m high, not ${tip}`);
    for (const {attributes} of primitives) {
      for (const attribute of ['NORMAL', 'TEXCOORD_0', 'TEXCOORD_1', 'COLOR_0'])
        check(attribute in attributes, `${name} has ${attribute}`);
    }
  }
  check(
    materials
      .map(({name, alphaMode, doubleSided}) => `${name} ${alphaMode ?? 'OPAQUE'} ${doubleSided ? 2 : 1}`)
      .sort()
      .join() === 'bark OPAQUE 1,leaves MASK 2',
    `${GLB} has the materials bark, opaque, and leaves, cut out and double-sided`,
  );
  check(images.length === 2 && images.every((i) => i.mimeType === 'image/webp'), `${GLB} carries two textures, as WebP`);
  check(glb.length <= MAX_BYTES, `${GLB} stays within 4 MB, not ${glb.length} bytes`);
  out.bytes(GLB, glb);
}

if (import.meta.main) await generateTrees(new Output('shieldmaiden-ride'), {skipRender: process.argv.includes('--skip-render')});
