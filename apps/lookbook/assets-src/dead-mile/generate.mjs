// dead-mile: a car, wrecks and the dead out of models by Higgsfield, everything else along the highway modelled by code
// and dressed in painted sheets, the ground, and the painted cut-outs. README.md documents the files.
import fs from 'node:fs';
import path from 'node:path';
import {ASSETS_SRC, check} from '../lib/output.mjs';
import {gltfJson, runBlender} from '../palm-grove/generate.mjs';
import {generateCutouts} from './cutouts.mjs';
import {paintGround, paintPrints, paintWalls} from './paint.mjs';

/** @typedef {import('../lib/output.mjs').Output} Output */

const HERE = path.join(ASSETS_SRC, 'dead-mile');
const CACHE = path.join(HERE, '.render-cache');
/** the nodes the page asks each file for, and the most bytes it may have */
const MODELS = {
  'car.glb': {nodes: ['body', 'wheel_fl', 'wheel_fr', 'wheel_rl', 'wheel_rr'], megabytes: 2.5},
  'wrecks.glb': {nodes: ['bus', 'pickup', 'sedan'], megabytes: 2.3},
  'dead.glb': {nodes: ['rig'], megabytes: 1},
  'props.glb': {
    nodes: [
      ...['barrels', 'barrier', 'billboard', 'crate', 'drum', 'fuel', 'lamp', 'motel', 'motel_sign', 'pole'],
      ...['poster_0', 'poster_1', 'poster_2', 'poster_3', 'poster_4', 'poster_5'],
      ...['road_sign', 'rock_a', 'rock_b', 'rock_c', 'shack', 'siren', 'station', 'tyres', 'water_tower'],
    ],
    megabytes: 3.5,
  },
};

async function render() {
  fs.rmSync(CACHE, {recursive: true, force: true});
  fs.mkdirSync(CACHE, {recursive: true});
  fs.writeFileSync(path.join(CACHE, 'walls.webp'), await paintWalls());
  fs.writeFileSync(path.join(CACHE, 'prints.webp'), await paintPrints());
  runBlender(path.join(HERE, 'blender_props.py'), CACHE);
  runBlender(path.join(HERE, 'blender_vehicles.py'), CACHE, path.join(HERE, 'raw'));
}

/** @param {Output} out @param {{skipRender?: boolean}} [opts] */
export async function generate(out, opts = {}) {
  if (!opts.skipRender || !Object.keys(MODELS).every((name) => fs.existsSync(path.join(CACHE, name)))) await render();
  for (const [name, {nodes: wanted, megabytes}] of Object.entries(MODELS)) {
    const glb = fs.readFileSync(path.join(CACHE, name));
    const {scenes, nodes} = gltfJson(glb, name);
    const top = scenes[0].nodes.map((index) => nodes[index].name).sort();
    check(top.join() === wanted.join(), `the nodes of ${name} are ${wanted.join()}, not ${top.join()}`);
    check(glb.length <= megabytes * 1024 * 1024, `${name} stays within ${megabytes} MB, not ${glb.length} bytes`);
    out.bytes(name, glb);
  }
  out.bytes('dirt.webp', await paintGround('dirt', 1024));
  out.bytes('asphalt.webp', await paintGround('asphalt', 1024));
  await generateCutouts(out);
}
