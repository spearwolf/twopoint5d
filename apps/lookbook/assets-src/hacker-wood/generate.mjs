// hacker-wood: the neon night wood of the demo hacker-wood. `blender_scene.py` builds the four tree species
// of `trees.py` in Blender, plants them as GPU instances and exports them as one `.glb`; the generator
// checks the file against the node contract and the planting rules. README.md documents the files.
import fs from 'node:fs';
import path from 'node:path';
import {forEachFloat, readGlb} from '../gale-wood/generate.mjs';
import {ASSETS_SRC, check} from '../lib/output.mjs';
import {runBlender} from '../palm-grove/generate.mjs';

/** @typedef {import('../lib/output.mjs').Output} Output */

/**
 * The parts of the JSON chunk the checks read.
 * @typedef {object} Gltf
 * @property {{nodes: number[]}[]} scenes
 * @property {{name: string, mesh?: number, children?: number[], matrix?: number[], translation?: number[], rotation?: number[], scale?: number[], extensions?: {EXT_mesh_gpu_instancing?: {attributes: {TRANSLATION: number, ROTATION: number, SCALE: number}}}}[]} nodes
 * @property {{primitives: {attributes: {POSITION: number, NORMAL?: number, COLOR_0?: number, TEXCOORD_1?: number}, indices: number, material: number}[]}[]} meshes
 * @property {{name: string}[]} materials
 * @property {{count: number, min?: number[], max?: number[]}[]} accessors
 * @property {unknown[]} [images]
 * @property {string[]} [extensionsUsed]
 */

const HERE = path.join(ASSETS_SRC, 'hacker-wood');
const CACHE = path.join(HERE, '.render-cache');
const GLB = 'hacker-wood.glb';
const MAX_BYTES = 1.5 * 1024 * 1024;
const INSTANCING = 'EXT_mesh_gpu_instancing';

/**
 * The species of decisions 4 and 5 of the plan: copies (straight and tilted), the angles of the tilted
 * ones in degrees, the least gap and the lane clearance in metres, the height and the triangles.
 */
const SPECIES = {
  maskwood: {copies: 320, tilts: [11, 14], gap: 7, clearance: 5, height: [9, 11], triangles: [4000, 7000]},
  bulbtree: {copies: 520, tilts: [9], gap: 4.5, clearance: 2.4, height: [6, 7.5], triangles: [2500, 4500]},
  lampstalks: {copies: 700, tilts: [12, 16], gap: 3.5, clearance: 2, height: [7, 9], triangles: [1500, 3000]},
  paleferns: {copies: 1400, tilts: [], gap: 1.5, clearance: 2.6, height: [1.6, 2.4], triangles: [800, 2000]},
};
/** @typedef {keyof typeof SPECIES} Species */
const NAMES = /** @type {Species[]} */ (Object.keys(SPECIES));

// the lane of decision 12, the contract in README.md: r(θ) = 24 + 9 sin 3θ, x = r cos θ, z = r sin θ
const LANE = {radius: 24, swing: 9, lobes: 3, samples: 720};
const CLEARING_RADIUS = 14;
const WOOD_RADIUS = 170;
/** A copy is tilted when its turned up axis leans from +y by more than this (§3.3 of sprite-fields). */
const TILT_TOLERANCE = 0.5;
/** Glitch slips a model in eight bands of its height; each needs vertices to slip. */
const BANDS = 8;
const VERTICES_PER_BAND = 12;
const BRUSHING = 6;

const LANE_POINTS = Array.from({length: LANE.samples}, (_, k) => {
  const theta = (2 * Math.PI * k) / LANE.samples;
  const r = LANE.radius + LANE.swing * Math.sin(LANE.lobes * theta);
  return [r * Math.cos(theta), r * Math.sin(theta)];
});

/**
 * The ground distance from (x, z) to the lane, a closed polyline through its samples.
 * @param {number} x
 * @param {number} z
 */
function laneDistance(x, z) {
  let nearest = Number.POSITIVE_INFINITY;
  for (let k = 0; k < LANE.samples; k++) {
    const [ax, az] = LANE_POINTS[k];
    const [bx, bz] = LANE_POINTS[(k + 1) % LANE.samples];
    const [sx, sz] = [bx - ax, bz - az];
    const t = Math.min(1, Math.max(0, ((x - ax) * sx + (z - az) * sz) / (sx * sx + sz * sz)));
    nearest = Math.min(nearest, Math.hypot(x - ax - sx * t, z - az - sz * t));
  }
  return nearest;
}

/**
 * One species' mesh: one primitive of material `ink` with normals and vertex colours, its foot at y = 0,
 * its height and triangles within their bounds, enough vertices in every band of its height. Answers its
 * measures for the README: the triangles, the size of its box and the radius `ImpostorSheet#radius`
 * gives it, the farthest vertex from the centre of the box.
 * @param {Gltf} gltf
 * @param {Parameters<typeof forEachFloat>[0]} raw
 * @param {Buffer} bin
 * @param {Species} name
 * @param {number} mesh
 */
function checkMesh(gltf, raw, bin, name, mesh) {
  const {primitives} = gltf.meshes[mesh];
  check(primitives.length === 1, `${name} has one primitive, not ${primitives.length}`);
  const [{attributes, indices, material}] = primitives;
  check(gltf.materials[material]?.name === 'ink', `${name} is drawn with ink`);
  for (const attribute of ['NORMAL', 'COLOR_0']) check(attribute in attributes, `${name} has ${attribute}`);
  check(!('TEXCOORD_1' in attributes), `${name} has no second uv set`);
  const triangles = gltf.accessors[indices].count / 3;
  const [few, many] = SPECIES[name].triangles;
  check(triangles >= few && triangles <= many, `${name} has ${few} to ${many} triangles, not ${triangles}`);
  const {min = [], max = []} = gltf.accessors[attributes.POSITION];
  check(Math.abs(min[1]) < 0.01, `the foot of ${name} is at y = 0, not ${min[1]}`);
  const [low, high] = SPECIES[name].height;
  check(max[1] >= low && max[1] <= high, `${name} is ${low} to ${high} m high, not ${max[1]}`);
  const bands = new Array(BANDS).fill(0);
  const centre = min.map((v, k) => (v + max[k]) / 2);
  let farthest = 0;
  forEachFloat(raw, bin, attributes.POSITION, 'VEC3', (v) => {
    bands[Math.min(BANDS - 1, Math.floor((v[1] / max[1]) * BANDS))]++;
    farthest = Math.max(
      farthest,
      v.reduce((sum, c, k) => sum + (c - centre[k]) ** 2, 0),
    );
  });
  check(
    bands.every((count) => count >= VERTICES_PER_BAND),
    `${name} has ${VERTICES_PER_BAND} vertices in every eighth of its height, not ${bands.join(', ')}`,
  );
  return {triangles, size: max.map((v, k) => v - min[k]), radius: Math.sqrt(farthest)};
}

/**
 * The copies of one species: their places, and how far each one's up axis leans from +y, in degrees.
 * @param {Gltf} gltf
 * @param {Parameters<typeof forEachFloat>[0]} raw
 * @param {Buffer} bin
 * @param {Species} name
 */
function readCopies(gltf, raw, bin, name) {
  const node = gltf.nodes.find((n) => n.name === name);
  check(node?.mesh !== undefined, `${GLB} has a node named ${name} with a mesh`);
  check(
    !node.matrix && !node.translation && !node.rotation && !node.scale,
    `${name} stands at the origin, unturned and unscaled`,
  );
  check(!node.children?.length, `${name} has no children`);
  const attributes = node.extensions?.[INSTANCING]?.attributes;
  check(attributes !== undefined, `${name} carries ${INSTANCING}`);
  const {copies} = SPECIES[name];
  for (const attribute of /** @type {const} */ (['TRANSLATION', 'ROTATION', 'SCALE'])) {
    const count = gltf.accessors[attributes[attribute]]?.count;
    check(count === copies, `${name} has ${copies} instance ${attribute}s, not ${count}`);
  }
  /** @type {{x: number, y: number, z: number, lean: number}[]} */
  const places = [];
  forEachFloat(raw, bin, attributes.TRANSLATION, 'VEC3', ([x, y, z]) => places.push({x, y, z, lean: 0}));
  let i = 0;
  forEachFloat(raw, bin, attributes.ROTATION, 'VEC4', ([x, y, z, w]) => {
    // the y of the up axis (0, 1, 0) turned by the quaternion
    const up = (w * w + y * y - x * x - z * z) / (x * x + y * y + z * z + w * w);
    places[i++].lean = (Math.acos(Math.min(1, Math.max(-1, up))) * 180) / Math.PI;
  });
  forEachFloat(raw, bin, attributes.SCALE, 'VEC3', ([sx, sy, sz]) => {
    check(Math.max(sx, sy, sz) <= Math.min(sx, sy, sz) * 1.005, `every copy of ${name} is scaled alike on its axes`);
  });
  return {node, places};
}

/**
 * Where the copies stand: on the ground, in the wood, out of the clearing and off the lane by their
 * species' clearance, the tilted ones those of decision 5, some brushing past the lane, and every two at
 * least the mean of their species' gaps apart.
 * @param {Record<Species, {x: number, y: number, z: number, lean: number}[]>} copies
 */
function checkPlanting(copies) {
  let brushing = 0;
  /** @type {{x: number, z: number, gap: number}[]} */
  const all = [];
  for (const name of NAMES) {
    const {clearance, tilts, gap} = SPECIES[name];
    /** @type {number[]} */
    const leans = [];
    for (const {x, y, z, lean} of copies[name]) {
      check(Math.abs(y) <= 1e-4, `every copy of ${name} stands on the ground, not at y = ${y}`);
      const r = Math.hypot(x, z);
      check(r <= WOOD_RADIUS, `a ${name} at (${x}, ${z}) stands outside the wood`);
      check(r >= CLEARING_RADIUS, `a ${name} at (${x}, ${z}) stands in the clearing`);
      const off = laneDistance(x, z);
      check(off >= clearance, `a ${name} at (${x}, ${z}) stands ${off} m off the lane, closer than ${clearance}`);
      if (lean > TILT_TOLERANCE) {
        leans.push(lean);
        check(off >= 6 && off <= 12, `the tilted ${name} at (${x}, ${z}) stands 6 to 12 m off the lane, not ${off}`);
      }
      if ((name === 'bulbtree' || name === 'lampstalks') && off <= clearance + 1) brushing++;
      all.push({x, z, gap});
    }
    leans.sort((a, b) => a - b);
    check(
      leans.length === tilts.length && leans.every((lean, k) => Math.abs(lean - tilts[k]) < 0.05),
      `the tilted ${name} lean by ${tilts.join(', ') || 'nothing'}°, not ${leans.map((l) => l.toFixed(2)).join(', ')}`,
    );
  }
  check(brushing >= BRUSHING, `at least ${BRUSHING} bulbtree or lampstalks copies brush the lane, not ${brushing}`);
  all.sort((a, b) => a.x - b.x);
  for (let i = 0; i < all.length; i++) {
    for (let j = i + 1; j < all.length && all[j].x - all[i].x < 7; j++) {
      const [a, b] = [all[i], all[j]];
      const apart = Math.hypot(a.x - b.x, a.z - b.z);
      check(apart >= (a.gap + b.gap) / 2 - 1e-3, `two copies at (${a.x}, ${a.z}) stand only ${apart} m apart`);
    }
  }
  return brushing;
}

/**
 * @param {Output} out
 * @param {{skipRender?: boolean}} [opts]
 */
export async function generate(out, opts = {}) {
  const file = path.join(CACHE, GLB);
  if (!opts.skipRender || !fs.existsSync(file)) {
    fs.rmSync(CACHE, {recursive: true, force: true});
    fs.mkdirSync(CACHE, {recursive: true});
    runBlender(path.join(HERE, 'blender_scene.py'), CACHE);
  }
  const glb = fs.readFileSync(file);
  const {gltf: raw, bin} = readGlb(glb, GLB);
  const gltf = /** @type {Gltf} */ (/** @type {unknown} */ (raw));
  const top = gltf.scenes[0].nodes.map((index) => gltf.nodes[index].name).sort();
  const names = [...NAMES].sort();
  check(top.join() === names.join(), `the top-level nodes of ${GLB} are ${names.join(', ')}, not ${top.join(', ')}`);
  check(gltf.extensionsUsed?.includes(INSTANCING) === true, `${GLB} names ${INSTANCING} in extensionsUsed`);
  check(!gltf.images?.length, `${GLB} carries no images`);
  const copies = /** @type {Record<Species, {x: number, y: number, z: number, lean: number}[]>} */ ({});
  for (const name of NAMES) {
    const {node, places} = readCopies(gltf, raw, bin, name);
    copies[name] = places;
    const {triangles, size, radius} = checkMesh(gltf, raw, bin, name, node.mesh ?? -1);
    // the measures the README's table of the species is written from
    console.log(`  ${name}: ${triangles} triangles, ${size.map((v) => v.toFixed(2)).join(' × ')} m, radius ${radius.toFixed(2)}`);
  }
  const brushing = checkPlanting(copies);
  console.log(`  ${brushing} copies brush the lane`);
  check(glb.length <= MAX_BYTES, `${GLB} stays within 1.5 MB, not ${glb.length} bytes`);
  out.bytes(GLB, glb);
}
