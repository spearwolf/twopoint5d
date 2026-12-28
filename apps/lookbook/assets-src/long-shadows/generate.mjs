// long-shadows: a plain at the last hour of the day, what people left standing on it, who still walks there and what
// follows. The pictures and the raw models are curated results of Higgsfield under raw/ (raw/source.json); here they
// lose their colour, and Blender builds the structures and teaches the figures to walk. README.md documents the files.
import fs from 'node:fs';
import path from 'node:path';
import {ASSETS_SRC, check} from '../lib/output.mjs';
import {gltfJson, runBlender} from '../palm-grove/generate.mjs';
import {paintCar, paintFigure, paintPoster, paintSurfaces, paintPlants} from './paint.mjs';

/** @typedef {import('../lib/output.mjs').Output} Output */

const HERE = path.join(ASSETS_SRC, 'long-shadows');
const CACHE = path.join(HERE, '.render-cache');
const STRUCTURES = [
  'billboard',
  'car',
  'fence',
  'pylon',
  'rock_a',
  'rock_b',
  'tower',
  'tree_a',
  'tree_b',
  'tree_c',
  'windpump',
  'windwheel',
];
const FIGURES = {survivor: ['run', 'stand', 'walk'], suit: ['shamble'], dress: ['shamble'], hood: ['shamble']};

async function render() {
  fs.rmSync(CACHE, {recursive: true, force: true});
  fs.mkdirSync(CACHE, {recursive: true});
  fs.writeFileSync(path.join(CACHE, 'poster.webp'), await paintPoster());
  fs.writeFileSync(path.join(CACHE, 'car.webp'), await paintCar());
  for (const name of ['car', ...Object.keys(FIGURES)])
    fs.copyFileSync(path.join(HERE, 'raw', `${name}.glb`), path.join(CACHE, `${name}.glb`));
  for (const name of Object.keys(FIGURES)) fs.writeFileSync(path.join(CACHE, `${name}.webp`), await paintFigure(name));
  runBlender(path.join(HERE, 'blender_structures.py'), CACHE);
  runBlender(path.join(HERE, 'blender_figures.py'), CACHE);
}

/** @param {Output} out @param {{skipRender?: boolean}} [opts] */
export async function generate(out, opts = {}) {
  await paintSurfaces(out);
  await paintPlants(out);
  if (!opts.skipRender || !fs.existsSync(path.join(CACHE, 'out'))) await render();

  const structures = fs.readFileSync(path.join(CACHE, 'out', 'structures.glb'));
  const {scenes, nodes, meshes, accessors} = gltfJson(structures, 'structures.glb');
  const top = scenes[0].nodes.map((index) => nodes[index].name).sort();
  check(top.join() === STRUCTURES.join(), `the nodes of structures.glb are ${STRUCTURES.join()}, not ${top.join()}`);
  for (const {name, mesh} of nodes) {
    if (mesh === undefined || name === 'windwheel') continue; // the wheel turns about its hub
    const foot = Math.min(...meshes[mesh].primitives.map((p) => accessors[p.attributes.POSITION].min?.[1] ?? Number.NaN));
    check(Math.abs(foot) < 0.06, `the foot of ${name} is at y = 0, not ${foot}`);
  }
  out.bytes('structures.glb', structures);

  for (const [name, clips] of Object.entries(FIGURES)) {
    const glb = fs.readFileSync(path.join(CACHE, 'out', `${name}.glb`));
    const json = /** @type {{animations?: {name: string}[], nodes: {name: string, extras?: Record<string, number>}[]}} */ (
      /** @type {unknown} */ (gltfJson(glb, `${name}.glb`))
    );
    const found = (json.animations ?? []).map((clip) => clip.name).sort();
    check(found.join() === clips.join(), `${name}.glb has the clips ${clips.join()}, not ${found.join()}`);
    const extras = json.nodes.find((node) => node.name === name)?.extras ?? {};
    for (const clip of clips) check(extras[`${clip}_stride`] >= 0, `${name}.glb tells the stride of ${clip}`);
    out.bytes(`${name}.glb`, glb);
  }
}
