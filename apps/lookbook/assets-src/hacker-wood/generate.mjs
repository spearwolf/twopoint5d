// hacker-wood: the painted horror wood of the demo hacker-wood. `paint.mjs` closes the paintings of `raw/` into
// tiles, cuts the thicket, the hacker and the moon; `blender_scene.py` builds the four tree species of `models.py`
// with the bark and the bone on them, plants them as GPU instances (`planting.py`) and exports one `.glb`; the
// generator checks the file against the node contract and the planting rules. README.md documents the files.
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import {forEachFloat, readGlb} from '../gale-wood/generate.mjs';
import {buildBitmapFont} from '../lib/bmfont.mjs';
import {texturePackerHash} from '../lib/formats.mjs';
import {ASSETS_SRC, check} from '../lib/output.mjs';
import {TrueTypeFont} from '../lib/ttf.mjs';
import {runBlender} from '../palm-grove/generate.mjs';
import {cutHacker, cutMoon, packThicket, relief, THICKET, tile} from './paint.mjs';

/** @typedef {import('../lib/output.mjs').Output} Output */

/**
 * The parts of the JSON chunk the checks read.
 * @typedef {object} Gltf
 * @property {{nodes: number[]}[]} scenes
 * @property {{name: string, mesh?: number, children?: number[], matrix?: number[], translation?: number[], rotation?: number[], scale?: number[], extensions?: {EXT_mesh_gpu_instancing?: {attributes: {TRANSLATION: number, ROTATION: number, SCALE: number}}}}[]} nodes
 * @property {{primitives: {attributes: {POSITION: number, NORMAL?: number, COLOR_0?: number, TEXCOORD_0?: number, TEXCOORD_1?: number}, indices: number, material: number}[]}[]} meshes
 * @property {{name: string}[]} materials
 * @property {{count: number, min?: number[], max?: number[]}[]} accessors
 * @property {{name: string}[]} [images]
 * @property {string[]} [extensionsUsed]
 */

const HERE = path.join(ASSETS_SRC, 'hacker-wood');
const CACHE = path.join(HERE, '.render-cache');
const GLB = 'hacker-wood.glb';
/** the `.glb`, and all files of the art together */
const MAX_GLB = 2 * 1024 * 1024;
const MAX_TOTAL = 9 * 1024 * 1024;
const INSTANCING = 'EXT_mesh_gpu_instancing';

/**
 * The species: copies (straight and tilted), the angles of the tilted ones in degrees, the least gap and the lane
 * clearance in metres, the height and the triangles.
 */
const SPECIES = {
  mawtree: {copies: 120, tilts: [10, 13], gap: 6, clearance: 3.8, height: [12, 15], triangles: [7000, 11000]},
  clawtree: {copies: 2300, tilts: [], gap: 1.5, clearance: 1.5, height: [11, 13], triangles: [1200, 2500]},
  hollowtree: {copies: 420, tilts: [12], gap: 3, clearance: 2.2, height: [7, 9], triangles: [2500, 4500]},
  skullstalks: {copies: 400, tilts: [12, 16], gap: 2, clearance: 1.6, height: [7, 9], triangles: [4500, 7000]},
};
/** the only species that stand between the lane and the clearing */
const THIN = ['clawtree', 'skullstalks'];
/** @typedef {keyof typeof SPECIES} Species */
const NAMES = /** @type {Species[]} */ (Object.keys(SPECIES));
const SCALE = [0.85, 1.2];

/** The materials of a species, in the order of its primitives; each has a picture and a normal map embedded. */
const MATERIALS = ['bark', 'bone'];
const FONT_DIR = path.join(ASSETS_SRC, 'shared/fonts/share-tech-mono');
const GLYPH_PAGE_MAX = 1024;
/** The four neighbours of a pixel. */
const AROUND = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

// the lane, the contract in README.md: r(θ) = 13 + 3 sin 3θ, x = r cos θ, z = r sin θ
const LANE = {radius: 13, swing: 3, lobes: 3, samples: 720};
const CLEARING_RADIUS = 7;
const WOOD_RADIUS = 95;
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
 * One species' mesh: a primitive of `bark` and, but for the clawtree, one of `bone`, each with normals, one uv set and
 * vertex colours; its foot at y = 0, its height and triangles within their bounds, enough vertices in every band of
 * its height. Answers its measures for the README: the triangles, the size of its box and the radius
 * `ImpostorSheet#radius` gives it, the farthest vertex from the centre of the box.
 * @param {Gltf} gltf
 * @param {Parameters<typeof forEachFloat>[0]} raw
 * @param {Buffer} bin
 * @param {Species} name
 * @param {number} mesh
 */
function checkMesh(gltf, raw, bin, name, mesh) {
  const {primitives} = gltf.meshes[mesh];
  const drawn = primitives.map(({material}) => gltf.materials[material]?.name);
  const want = name === 'clawtree' ? MATERIALS.slice(0, 1) : MATERIALS;
  check(drawn.join() === want.join(), `${name} is drawn with ${want.join(' and ')}, not ${drawn.join(' and ')}`);
  let triangles = 0;
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (const {attributes, indices} of primitives) {
    for (const attribute of ['NORMAL', 'TEXCOORD_0', 'COLOR_0']) check(attribute in attributes, `${name} has ${attribute}`);
    check(!('TEXCOORD_1' in attributes), `${name} has no second uv set`);
    triangles += gltf.accessors[indices].count / 3;
    const box = gltf.accessors[attributes.POSITION];
    for (let k = 0; k < 3; k++) {
      min[k] = Math.min(min[k], box.min?.[k] ?? Infinity);
      max[k] = Math.max(max[k], box.max?.[k] ?? -Infinity);
    }
  }
  const [few, many] = SPECIES[name].triangles;
  check(triangles >= few && triangles <= many, `${name} has ${few} to ${many} triangles, not ${triangles}`);
  check(Math.abs(min[1]) < 0.01, `the foot of ${name} is at y = 0, not ${min[1]}`);
  const [low, high] = SPECIES[name].height;
  check(max[1] >= low && max[1] <= high, `${name} is ${low} to ${high} m high, not ${max[1]}`);
  const bands = new Array(BANDS).fill(0);
  const centre = min.map((v, k) => (v + max[k]) / 2);
  let farthest = 0;
  for (const {attributes} of primitives) {
    forEachFloat(raw, bin, attributes.POSITION, 'VEC3', (v) => {
      bands[Math.min(BANDS - 1, Math.floor((v[1] / max[1]) * BANDS))]++;
      farthest = Math.max(
        farthest,
        v.reduce((sum, c, k) => sum + (c - centre[k]) ** 2, 0),
      );
    });
  }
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
    check(sx >= SCALE[0] - 1e-4 && sx <= SCALE[1] + 1e-4, `every copy of ${name} is scaled ${SCALE.join(' to ')}, not ${sx}`);
  });
  return {node, places};
}

/**
 * Where the copies stand: on the ground, in the wood, out of the clearing and off the lane by their
 * species' clearance, inside the lane only thin ones, the tilted ones 4 to 10 m outside it, some brushing past the
 * lane, and every two at least the mean of their species' gaps apart.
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
      const inside = r < LANE.radius + LANE.swing * Math.sin(LANE.lobes * Math.atan2(z, x));
      check(!inside || THIN.includes(name), `the ${name} at (${x}, ${z}) stands between the lane and the clearing`);
      if (lean > TILT_TOLERANCE) {
        leans.push(lean);
        check(
          !inside && off >= 4 && off <= 10,
          `the tilted ${name} at (${x}, ${z}) stands 4 to 10 m outside the lane, not ${off}`,
        );
      }
      if (THIN.includes(name) && off <= clearance + 1) brushing++;
      all.push({x, z, gap});
    }
    leans.sort((a, b) => a - b);
    check(
      leans.length === tilts.length && leans.every((lean, k) => Math.abs(lean - tilts[k]) < 0.05),
      `the tilted ${name} lean by ${tilts.join(', ') || 'nothing'}°, not ${leans.map((l) => l.toFixed(2)).join(', ')}`,
    );
  }
  check(brushing >= BRUSHING, `at least ${BRUSHING} thin copies brush the lane, not ${brushing}`);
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
 * @param {import('./paint.mjs').Rgb} picture
 * @param {number} quality
 */
const webp = ({width, height, data}, quality) =>
  sharp(data, {raw: {width, height, channels: 3}})
    .webp({quality, effort: 6})
    .toBuffer();

/** @param {import('../lib/image.mjs').Img} img */
const cutWebp = ({width, height, data}) =>
  sharp(data, {raw: {width, height, channels: 4}})
    .webp({quality: 88, alphaQuality: 95, exact: true, effort: 6})
    .toBuffer();

/** The bark and the bone with their relief, for Blender to put on the trees. */
async function paintSkins() {
  const skins = /** @type {const} */ ([
    ['bark', {mirrored: true, gain: 1.15}, 2.2],
    ['bone', {inset: 0.12}, 1.6],
  ]);
  for (const [name, options, depth] of skins) {
    const picture = await tile(name, 1024, options);
    fs.writeFileSync(path.join(CACHE, `${name}.webp`), await webp(picture, 86));
    fs.writeFileSync(path.join(CACHE, `${name}-normal.webp`), await webp(relief(picture, depth), 86));
  }
}

/**
 * The files the page paints with: the two grounds and their relief, the thicket, the hacker, the moon.
 * @returns {Promise<{name: string, bytes: Buffer}[]>}
 */
async function pictures() {
  const files = /** @type {{name: string, bytes: Buffer}[]} */ ([]);
  for (const [name, gain, depth] of /** @type {const} */ ([
    ['litter', 1.25, 2.4],
    ['mud', 1.2, 3],
  ])) {
    const picture = await tile(name, 1024, {gain});
    files.push({name: `${name}.webp`, bytes: await webp(picture, 84)});
    files.push({name: `${name}-normal.webp`, bytes: await webp(relief(picture, depth), 84)});
  }
  const {sheet, frames} = await packThicket();
  check(frames.map((f) => f.name).join() === Object.keys(THICKET).join(), 'the thicket has a frame for every motif');
  for (const f of frames) {
    check(f.x + f.w <= sheet.width && f.y + f.h <= sheet.height, `${f.name} lies within the thicket's sheet`);
    check(sheet.crop(f.x, f.y, f.w, f.h).opaqueBounds() !== undefined, `${f.name} is not blank`);
  }
  const {width, height} = sheet;
  files.push({name: 'thicket.webp', bytes: await cutWebp(sheet)});
  const atlas = texturePackerHash(frames, {image: 'thicket.webp', width, height});
  files.push({name: 'thicket.json', bytes: Buffer.from(`${JSON.stringify(atlas, null, 2)}\n`)});
  const hacker = await cutHacker();
  // the page lays the sprite out by these measures (`Hacker.ts`)
  check(hacker.width === 1352 && hacker.height === 616, `the hacker is 1352 × 616, not ${hacker.width} × ${hacker.height}`);
  files.push({name: 'hacker.webp', bytes: await cutWebp(hacker)});
  files.push({name: 'moon.webp', bytes: await (await cutMoon()).webp({quality: 88}).toBuffer()});
  // the sizes the README names
  for (const {name, bytes} of files) {
    if (!name.endsWith('.webp') || name === 'hacker.webp') continue;
    const side = name === 'thicket.webp' ? 2048 : name === 'moon.webp' ? 512 : 1024;
    const {width: w, height: h} = await sharp(bytes).metadata();
    check(w === side && h === side, `${name} is ${side} × ${side}, not ${w} × ${h}`);
  }
  return files;
}

/**
 * The characters of the serpents: printable ASCII of *Share Tech Mono*, rasterized
 * at four times 128 px/em and box-filtered down, white with the coverage as alpha. The face carries a name
 * of its own, the source's reserved name being 'Share'. Checks the chars, their place in the page, the
 * height of the M, the size of the page and that the edge of the M is anti-aliased; `glyphs.spec.ts` of the
 * page's modules has the library read the JSON.
 * @param {Output} out
 */
async function glyphs(out) {
  const ppem = 128;
  const codePoints = Array.from({length: 94}, (_, i) => 33 + i);
  const font = new TrueTypeFont(path.join(FONT_DIR, 'ShareTechMono-Regular.ttf'));
  const built = buildBitmapFont({
    font,
    pixelsPerEm: ppem,
    supersample: 4,
    scale: 1,
    face: 'hacker-wood-glyphs',
    page: 'glyphs.png',
    codePoints,
    style: {fill: () => [255, 255, 255, 255]},
    lineHeight: Math.round(((font.ascender - font.descender) * ppem) / font.unitsPerEm),
    base: Math.round((font.ascender * ppem) / font.unitsPerEm),
  });
  const {sheet, doc} = built;
  check(doc.chars.length === 94, `glyphs.json has 94 chars, not ${doc.chars.length}`);
  check(!doc.face.includes('Share'), `the face name ${doc.face} does not carry the reserved font name`);
  check(
    sheet.width <= GLYPH_PAGE_MAX && sheet.height <= GLYPH_PAGE_MAX,
    `glyphs.png is at most ${GLYPH_PAGE_MAX} × ${GLYPH_PAGE_MAX}, not ${sheet.width} × ${sheet.height}`,
  );
  for (const c of doc.chars) {
    const char = String.fromCharCode(c.id);
    check(c.width > 0 && c.height > 0, `glyph ${char} has pixels`);
    check(
      c.x >= 0 && c.y >= 0 && c.x + c.width <= sheet.width && c.y + c.height <= sheet.height,
      `glyph ${char} lies within the page`,
    );
  }
  const m = doc.chars.find((c) => c.id === 0x4d);
  check(m !== undefined && m.height >= 70, `the M is at least 70 px tall, not ${m?.height}`);
  // an edge pixel of the M: covered, with a neighbour (four ways) that is less so
  let [edge, soft] = [0, 0];
  for (let y = m.y; y < m.y + m.height; y++) {
    for (let x = m.x; x < m.x + m.width; x++) {
      const a = sheet.alpha(x, y);
      if (!a || !AROUND.some(([dx, dy]) => sheet.alpha(x + dx, y + dy) < a)) continue;
      edge++;
      if (a < 255) soft++;
    }
  }
  check(soft * 5 >= edge, `at least a fifth of the edge pixels of the M are anti-aliased, ${soft} of ${edge}`);
  console.log(`  glyphs: ${sheet.width} × ${sheet.height}, the M ${m.width} × ${m.height}, ${soft} of ${edge} edge pixels soft`);
  out.png('glyphs.png', sheet);
  out.json('glyphs.json', built.json);
  out.copy('OFL.txt', path.join(FONT_DIR, 'OFL.txt'));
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
    await paintSkins();
    runBlender(path.join(HERE, 'blender_scene.py'), CACHE);
  }
  const glb = fs.readFileSync(file);
  const {gltf: raw, bin} = readGlb(glb, GLB);
  const gltf = /** @type {Gltf} */ (/** @type {unknown} */ (raw));
  const top = gltf.scenes[0].nodes.map((index) => gltf.nodes[index].name).sort();
  const names = [...NAMES].sort();
  check(top.join() === names.join(), `the top-level nodes of ${GLB} are ${names.join(', ')}, not ${top.join(', ')}`);
  check(gltf.extensionsUsed?.includes(INSTANCING) === true, `${GLB} names ${INSTANCING} in extensionsUsed`);
  check(gltf.images?.length === 4, `${GLB} carries the bark, the bone and their normal maps, not ${gltf.images?.length} images`);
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
  check(glb.length <= MAX_GLB, `${GLB} stays within 2 MB, not ${glb.length} bytes`);
  const files = await pictures();
  const total = files.reduce((sum, {bytes}) => sum + bytes.length, glb.length);
  check(total <= MAX_TOTAL, `the .glb and the pictures stay within 9 MB together, not ${total} bytes`);
  out.bytes(GLB, glb);
  for (const {name, bytes} of files) {
    console.log(`  ${name}: ${bytes.length} bytes`);
    out.bytes(name, bytes);
  }
  await glyphs(out);
}
