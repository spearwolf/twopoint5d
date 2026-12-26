// The props of shieldmaiden-ride: `paint-props.mjs` paints their atlas and the carving of the runestone,
// `blender_props.py` builds them in Blender and exports them as `props.glb`. `generate.mjs` calls
// `generateProps()`; run by itself, `node props.mjs [--skip-render]`, it writes that one file.
import fs from 'node:fs';
import path from 'node:path';
import {ASSETS_SRC, check, Output} from '../lib/output.mjs';
import {gltfJson, runBlender} from '../palm-grove/generate.mjs';
import {paintProps, paintRune} from './paint-props.mjs';

const HERE = path.join(ASSETS_SRC, 'shieldmaiden-ride');
const CACHE = path.join(HERE, '.render-cache', 'props');
const GLB = 'props.glb';
const MAX_BYTES = 2.5 * 1024 * 1024;
const PROPS = ['boulder_a', 'boulder_b', 'boulder_c', 'fence', 'longhouse', 'longship', 'runestone', 'target'];

async function render() {
  fs.rmSync(CACHE, {recursive: true, force: true});
  fs.mkdirSync(CACHE, {recursive: true});
  fs.writeFileSync(path.join(CACHE, 'props.webp'), await paintProps());
  fs.writeFileSync(path.join(CACHE, 'rune.webp'), await paintRune());
  runBlender(path.join(HERE, 'blender_props.py'), CACHE);
}

/**
 * @param {Output} out
 * @param {{skipRender?: boolean}} [opts]
 */
export async function generateProps(out, opts = {}) {
  if (!opts.skipRender || !fs.existsSync(path.join(CACHE, GLB))) await render();
  const glb = fs.readFileSync(path.join(CACHE, GLB));
  const {scenes, nodes, meshes, materials, accessors, images} = gltfJson(glb, GLB);
  const top = scenes[0].nodes.map((index) => nodes[index].name).sort();
  check(top.join() === PROPS.join(), `the top-level nodes of ${GLB} are ${PROPS.join()}, not ${top.join()}`);
  for (const name of PROPS) {
    const node = nodes.find((n) => n.name === name);
    check(
      node?.mesh !== undefined && !node.translation && !node.rotation && !node.scale,
      `${name} is a mesh at the origin, unturned and unscaled`,
    );
    const {primitives} = meshes[node.mesh];
    const foot = Math.min(...primitives.map((p) => accessors[p.attributes.POSITION].min?.[1] ?? Number.NaN));
    check(Math.abs(foot) < 0.01, `the foot of ${name} is at y = 0, not ${foot}`);
    const own = primitives.map((p) => materials[p.material].name).sort();
    check(own.join() === (name === 'runestone' ? 'props,rune' : 'props'), `${name} has materials of its own: ${own.join()}`);
    for (const {attributes} of primitives) {
      for (const attribute of ['NORMAL', 'TEXCOORD_0', 'COLOR_0']) check(attribute in attributes, `${name} has ${attribute}`);
    }
  }
  check(
    materials.every(({name, alphaMode, doubleSided}) => (alphaMode === 'MASK') === (name === 'rune') && !doubleSided),
    'the rune alone is cut out, and nothing is double-sided',
  );
  check(images.length === 2 && images.every((i) => i.mimeType === 'image/webp'), `${GLB} carries two textures, as WebP`);
  check(glb.length <= MAX_BYTES, `${GLB} stays within 2.5 MB, not ${glb.length} bytes`);
  out.bytes(GLB, glb);
}

if (import.meta.main) await generateProps(new Output('shieldmaiden-ride'), {skipRender: process.argv.includes('--skip-render')});
