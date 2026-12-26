// The shieldmaiden of shieldmaiden-ride: her pictures are drawn by maiden-paint.mjs, her model comes from
// blender_maiden.py, out of raw/maiden-{body,legs,head}.glb. `generateMaiden` writes maiden.glb. Alone: node maiden.mjs
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {check, Output} from '../lib/output.mjs';
import {gltfJson, runBlender} from '../palm-grove/generate.mjs';
import {paintCape, paintFace, paintGear, paintHair, paintPlate} from './maiden-paint.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const GLB = 'maiden.glb';
const PICTURES = {cape: paintCape, face: paintFace, gear: paintGear, hair: paintHair, plate: paintPlate};
const NODES = ['arrow', 'body', 'bow', 'bowstring', 'cape', 'hair', 'outfit', 'quiver', 'shield'];
const BONES = [
  'hips',
  'spine',
  'chest',
  'head',
  'hand_l',
  'hand_r',
  'bow_grip',
  'arrow_rest',
  'arrow_hand',
  'string_nock',
  'spring_hair0_5',
  'spring_hair7_4',
  'spring_cape4_4',
];
const CLIPS = ['aim_draw', 'aim_hold', 'aim_release', 'ride_gallop', 'ride_idle', 'ride_trot', 'ride_walk'];
const TRIANGLES = 115000;
const BYTES = 8 * 1024 * 1024;

/** @param {Output} out @param {{skipRender?: boolean}} [opts] */
export async function generateMaiden(out, opts = {}) {
  const cache = path.join(HERE, '.render-cache', 'maiden');
  if (!opts.skipRender || !fs.existsSync(path.join(cache, GLB))) {
    fs.rmSync(cache, {recursive: true, force: true});
    fs.mkdirSync(cache, {recursive: true});
    for (const [name, paint] of Object.entries(PICTURES)) fs.writeFileSync(path.join(cache, `${name}.png`), await paint());
    runBlender(path.join(HERE, 'blender_maiden.py'), cache);
  }
  const glb = fs.readFileSync(path.join(cache, GLB));
  check(glb.length <= BYTES, `${GLB} has at most ${BYTES} bytes, not ${glb.length}`);
  const {nodes, meshes, accessors, animations, skins} = gltfJson(glb, GLB);
  check(skins?.length === 1, `${GLB} has one skeleton`);
  for (const name of [...NODES, ...BONES])
    check(
      nodes.some((n) => n.name === name),
      `${GLB} has a node named ${name}`,
    );
  const triangles = meshes.flatMap((m) => m.primitives).reduce((sum, p) => sum + accessors[p.indices].count / 3, 0);
  check(triangles <= TRIANGLES, `${GLB} has at most ${TRIANGLES} triangles, not ${triangles}`);
  const clips = (animations ?? []).map((clip) => clip.name).sort();
  check(clips.join() === CLIPS.join(), `the clips of ${GLB} are ${CLIPS.join(', ')}, not ${clips.join(', ')}`);
  out.bytes(GLB, glb);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await generateMaiden(new Output('shieldmaiden-ride'));
