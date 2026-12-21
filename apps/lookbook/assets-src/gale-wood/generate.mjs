// gale-wood: the painted forest of the demo gale-wood. `paint.mjs` paints the bark, the leaf cards, the
// ground and the skin of the folk with the stamps of `stamps.mjs`, `blender_trees.py` models the four tree
// species in Blender and exports them as one `.glb`, `blender_folk.py` models the folk and renders the
// frames of its animations into the cache; `paint-world.mjs` lays the painted sky around the horizon and
// cuts the plants and the leaves free. The generator packs the atlases and checks every output. README.md
// documents the files.
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import {texturePackerHash} from '../lib/formats.mjs';
import {Img} from '../lib/image.mjs';
import {ASSETS_SRC, check} from '../lib/output.mjs';
import {pack} from '../lib/pack.mjs';
import {closes, edges, runBlender} from '../palm-grove/generate.mjs';
import {paintBark, paintFolkSkin, paintGround, paintLeaves, SPECIES} from './paint.mjs';
import {bleed, boxOf, makeSky, packLeaves, packPlants} from './paint-world.mjs';

/** @typedef {import('../lib/output.mjs').Output} Output */
/** @typedef {import('../lib/pack.mjs').PackedFrame} PackedFrame */
/** @typedef {import('./paint.mjs').Picture} Picture */

/**
 * The parts of the JSON chunk the checks read.
 * @typedef {object} Gltf
 * @property {{nodes: number[]}[]} scenes
 * @property {{name: string, mesh?: number, translation?: number[], rotation?: number[], scale?: number[]}[]} nodes
 * @property {{primitives: {attributes: {POSITION: number, TEXCOORD_0?: number, COLOR_0?: number}, indices: number, material: number}[]}[]} meshes
 * @property {{name: string, alphaMode?: string, alphaCutoff?: number, doubleSided?: boolean}[]} materials
 * @property {{bufferView: number, byteOffset?: number, componentType: number, type: string, count: number, min?: number[], max?: number[]}[]} accessors
 * @property {{byteOffset?: number, byteStride?: number}[]} bufferViews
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
/** Every output of the demo together. */
const MAX_ALL_BYTES = 6 * 1024 * 1024;
/** The animations of the folk and their frame counts, as `blender_folk.py` renders them. */
const FOLK = {peek: 8, blink: 4, hide: 1};
const FOLK_NAMES = Object.entries(FOLK).flatMap(([anim, count]) =>
  Array.from({length: count}, (_, i) => `${anim}-${String(i).padStart(2, '0')}`),
);
const FOLK_FRAMES = FOLK_NAMES.map((name) => path.join(CACHE, 'folk', `${name}.png`));
const PLANT_NAMES = ['grass-0', 'grass-1', 'grass-2', 'flower-0', 'flower-1', 'flower-2', 'flower-3', 'lantern-0', 'lantern-1'];
/** How many leaves the particles get: the page draws twelve frames, nine leaves and then three blossoms (`Leaves.ts`). */
const LEAF_COUNT = 12;
/** The cover line of the folk as a share of the frame, which the page writes down as `COVER_LINE` in `Folk.ts`. */
const COVER_U = 0.5818;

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

/**
 * An atlas of sprites: seen up close, so of a higher quality than the leaf cards, its alpha lossless, and
 * the colour that `bleed()` gave the clear pixels kept.
 * @param {Img} sheet
 */
function atlasWebp(sheet) {
  return sharp(sheet.data, {raw: {width: sheet.width, height: sheet.height, channels: 4}})
    .webp({quality: 92, alphaQuality: 100, effort: 6, smartSubsample: true, exact: true})
    .toBuffer();
}

/**
 * Near-lossless, as the sand and the sky of palm-grove: the lossy coder treats the border of a picture
 * apart from its other side and opens a seam there that the picture does not have.
 * @param {Picture} picture
 */
function seamlessWebp({width, height, data}) {
  return sharp(data, {raw: {width, height, channels: 4}})
    .removeAlpha()
    .webp({nearLossless: true, quality: 60, effort: 6})
    .toBuffer();
}

async function render() {
  fs.rmSync(CACHE, {recursive: true, force: true});
  fs.mkdirSync(CACHE, {recursive: true});
  fs.writeFileSync(path.join(CACHE, 'bark.webp'), await webp(paintBark(), false));
  fs.writeFileSync(path.join(CACHE, 'leaves.webp'), await webp(paintLeaves(), true));
  fs.writeFileSync(path.join(CACHE, 'folk-skin.webp'), await webp(paintFolkSkin(), false));
  runBlender(path.join(HERE, 'blender_trees.py'), CACHE);
  runBlender(path.join(HERE, 'blender_folk.py'), CACHE);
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
  check(
    typeof coverU === 'number' && Math.abs(coverU - COVER_U) < 1e-4,
    `folk.json has the cover line ${COVER_U} the page knows, not ${coverU}`,
  );
}

/**
 * The frames of the folk, their edges cleaned, trimmed to the box of the figure and packed 4 px apart;
 * `spriteSourceSize` and `sourceSize` keep where each box lay in its frame, so the feet and the cover line
 * stay put from frame to frame.
 */
async function packFolk() {
  const inputs = await Promise.all(
    FOLK_FRAMES.map(async (file, i) => {
      const {data, info} = await sharp(file).ensureAlpha().raw().toBuffer({resolveWithObject: true});
      const img = bleed(new Img(info.width, info.height, new Uint8Array(data.buffer, data.byteOffset, data.length)));
      return {name: FOLK_NAMES[i], img, box: boxOf(img)};
    }),
  );
  return pack(inputs, {padding: 4});
}

/**
 * An atlas has the frames by these names, in this order, each with something drawn in its rect, and no
 * frame reaches past the sheet.
 * @param {{sheet: Img, frames: PackedFrame[]}} atlas
 * @param {string} name
 * @param {string[]} names
 */
function checkAtlas({sheet, frames}, name, names) {
  check(frames.map((f) => f.name).join() === names.join(), `${name} has the frames ${names.join(', ')}`);
  for (const f of frames) {
    check(f.x + f.w <= sheet.width && f.y + f.h <= sheet.height, `${f.name} lies within ${name}`);
    check(sheet.crop(f.x, f.y, f.w, f.h).opaqueBounds() !== undefined, `${f.name} of ${name} is not blank`);
  }
}

/**
 * The foot of a plant, where the paint of its lowest tenth lies, weighted by alpha, is in the middle of
 * the bottom edge of its untrimmed frame, and that bottom edge is its lowest paint.
 * @param {{sheet: Img, frames: PackedFrame[]}} atlas
 */
function checkFeet({sheet, frames}) {
  for (const f of frames) {
    const {x, y, w, h} = f.spriteSourceSize;
    check(y + h === f.sourceSize.h, `${f.name} reaches the bottom of its frame`);
    const piece = sheet.crop(f.x, f.y, w, h);
    const bounds = piece.opaqueBounds() ?? {x: 0, y: 0, w, h};
    const band = Math.max(2, Math.round(bounds.h * 0.1));
    let [sum, weight] = [0, 0];
    for (let py = bounds.y + bounds.h - band; py < bounds.y + bounds.h; py++) {
      for (let px = 0; px < w; px++) {
        sum += (x + px + 0.5) * piece.alpha(px, py);
        weight += piece.alpha(px, py);
      }
    }
    const foot = sum / weight;
    check(Math.abs(foot - f.sourceSize.w / 2) <= 1, `the foot of ${f.name} is in the middle of its frame, not at ${foot}`);
    check(f.sourceSize.h <= 520, `${f.name} is at most 520 px tall, not ${f.sourceSize.h}`);
  }
}

/**
 * The sky closes left and right, and its first and last row are one colour each; the ground tiles both
 * ways.
 * @param {Buffer} ground
 * @param {Buffer} sky
 */
async function checkWorld(ground, sky) {
  const floor = await edges(ground);
  check(floor.info.width === 1024 && floor.info.height === 1024, 'ground.webp is 1024 × 1024');
  const [leftRight, topBottom, columns, rows] = floor.seams;
  check(closes(leftRight, columns), `ground.webp tiles left to right: ${leftRight} across the edge, ${columns} inside`);
  check(closes(topBottom, rows), `ground.webp tiles top to bottom: ${topBottom} across the edge, ${rows} inside`);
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
 * The JSON chunk of a binary glTF and its binary chunk.
 * @param {Buffer} glb
 * @param {string} name
 * @returns {{gltf: Gltf, bin: Buffer}}
 */
export function readGlb(glb, name) {
  check(glb.readUInt32LE(0) === 0x46546c67, `${name} is a binary glTF`);
  check(glb.readUInt32LE(16) === 0x4e4f534a, `${name} starts with its JSON chunk`);
  const end = 20 + glb.readUInt32LE(12);
  check(glb.readUInt32LE(end + 4) === 0x004e4942, `${name} has a binary chunk after its JSON`);
  return {
    gltf: JSON.parse(glb.subarray(20, end).toString('utf8')),
    bin: glb.subarray(end + 8, end + 8 + glb.readUInt32LE(end)),
  };
}

/**
 * Calls `visit` with each element of an accessor of floats of the given type (glTF writes `min` and
 * `max` for the positions alone, so the uv are read from the binary chunk). hacker-wood reads the
 * instance rotations of its trees through it, as `VEC4`.
 * @param {Gltf} gltf
 * @param {Buffer} bin
 * @param {number} index
 * @param {'VEC2' | 'VEC3' | 'VEC4'} type
 * @param {(element: number[]) => void} visit
 */
export function forEachFloat({accessors, bufferViews}, bin, index, type, visit) {
  const accessor = accessors[index];
  check(accessor?.componentType === 5126 && accessor.type === type, `accessor ${index} holds float ${type}`);
  const size = {VEC2: 2, VEC3: 3, VEC4: 4}[type];
  const view = bufferViews[accessor.bufferView];
  const [start, stride] = [(view.byteOffset ?? 0) + (accessor.byteOffset ?? 0), view.byteStride ?? size * 4];
  for (let i = 0; i < accessor.count; i++) {
    visit(Array.from({length: size}, (_, k) => bin.readFloatLE(start + i * stride + k * 4)));
  }
}

/**
 * Calls `visit` with the colour of each vertex of a `COLOR_0` accessor, its channels as shares of 1,
 * whichever component type the exporter wrote: float, or normalized unsigned short or byte.
 * @param {Gltf} gltf
 * @param {Buffer} bin
 * @param {number} index
 * @param {(color: number[]) => void} visit
 */
function forEachColor({accessors, bufferViews}, bin, index, visit) {
  const accessor = accessors[index];
  check(accessor !== undefined && (accessor.type === 'VEC3' || accessor.type === 'VEC4'), `accessor ${index} holds colours`);
  const readers = /** @type {Record<number, [number, (at: number) => number]>} */ ({
    5126: [4, (at) => bin.readFloatLE(at)],
    5123: [2, (at) => bin.readUInt16LE(at) / 65535],
    5121: [1, (at) => bin.readUInt8(at) / 255],
  });
  const reader = readers[accessor.componentType];
  check(reader !== undefined, `accessor ${index} holds float or normalized integer colours, not ${accessor.componentType}`);
  const [bytes, read] = reader;
  const size = accessor.type === 'VEC3' ? 3 : 4;
  const view = bufferViews[accessor.bufferView];
  const [start, stride] = [(view.byteOffset ?? 0) + (accessor.byteOffset ?? 0), view.byteStride ?? size * bytes];
  for (let i = 0; i < accessor.count; i++) {
    visit(Array.from({length: size}, (_, k) => read(start + i * stride + k * bytes)));
  }
}

/**
 * The mean luminance of the vertex colours of the bark vertices between the heights `from` and `to`
 * (metres, y up).
 * @param {Gltf} gltf
 * @param {Buffer} bin
 * @param {Gltf['meshes'][number]['primitives']} bark
 * @param {number} from
 * @param {number} to
 */
function barkLuminance(gltf, bin, bark, from, to) {
  let [sum, count] = [0, 0];
  for (const {attributes} of bark) {
    /** @type {number[]} */
    const heights = [];
    forEachFloat(gltf, bin, attributes.POSITION, 'VEC3', ([, y = 0]) => heights.push(y));
    let i = 0;
    forEachColor(gltf, bin, attributes.COLOR_0 ?? -1, ([r = 0, g = 0, b = 0]) => {
      const y = heights[i++] ?? Number.NaN;
      if (y >= from && y < to) {
        sum += 0.2126 * r + 0.7152 * g + 0.0722 * b;
        count++;
      }
    });
  }
  check(count > 0, `the bark has vertices from ${from} to ${to} m`);
  return sum / count;
}

/**
 * One tree: a mesh at the origin, unturned, its foot at y = 0, its height and triangles within their
 * bounds, every primitive with normals, uv and a vertex colour, the pods on the lantern tree alone, and
 * its bark within the strip of its species. Answers its measures for the README: the triangles, the
 * size of its box and the radius `ImpostorSheet#radius` gives it — `boundingSphereOf()` of
 * `bakeImpostor.ts`, the farthest vertex from the centre of the box.
 * @param {Gltf} gltf
 * @param {Buffer} bin
 * @param {string} name
 */
function checkTree(gltf, bin, name) {
  const {nodes, meshes, materials, accessors} = gltf;
  const node = nodes.find((n) => n.name === name);
  check(node?.mesh !== undefined, `${TREES} has a mesh node named ${name}`);
  check(!node.translation && !node.rotation && !node.scale, `${name} stands at the origin, unturned and unscaled`);
  const {primitives} = meshes[node.mesh];
  const triangles = primitives.reduce((sum, p) => sum + accessors[p.indices].count / 3, 0);
  check(
    triangles >= TRIANGLES[0] && triangles <= TRIANGLES[1],
    `${name} has ${TRIANGLES.join(' to ')} triangles, not ${triangles}`,
  );
  const min = [0, 1, 2].map((k) => Math.min(...primitives.map((p) => accessors[p.attributes.POSITION].min?.[k] ?? Number.NaN)));
  const max = [0, 1, 2].map((k) => Math.max(...primitives.map((p) => accessors[p.attributes.POSITION].max?.[k] ?? Number.NaN)));
  check(Math.abs(min[1]) < 0.01, `the foot of ${name} is at y = 0, not ${min[1]}`);
  const [low, high] = HEIGHTS[/** @type {keyof typeof HEIGHTS} */ (name)];
  check(max[1] >= low && max[1] <= high, `${name} is ${low} to ${high} m high, not ${max[1]}`);
  for (const {attributes} of primitives) {
    for (const attribute of ['NORMAL', 'TEXCOORD_0', 'COLOR_0']) check(attribute in attributes, `${name} has ${attribute}`);
    check(!('TEXCOORD_1' in attributes), `${name} has one UV set`);
  }
  const names = primitives.map((p) => materials[p.material].name).sort();
  const expected = name === 'tree_lantern' ? ['bark', 'leaves', 'pods'] : ['bark', 'leaves'];
  check(names.join() === expected.join(), `the parts of ${name} are ${expected.join(', ')}, not ${names.join(', ')}`);
  // the sampler repeats, so nothing but these bounds keeps a trunk off the bark of its neighbours
  const strip = SPECIES.indexOf(name) / SPECIES.length;
  let [u0, u1] = [1, 0];
  for (const p of primitives.filter((p) => materials[p.material].name === 'bark')) {
    forEachFloat(gltf, bin, p.attributes.TEXCOORD_0 ?? -1, 'VEC2', ([u]) => {
      [u0, u1] = [Math.min(u0, u), Math.max(u1, u)];
    });
  }
  check(u0 >= strip && u1 <= strip + 1 / SPECIES.length, `the bark of ${name} stays in its strip, not u ${u0} to ${u1}`);
  const bark = primitives.filter((p) => materials[p.material].name === 'bark');
  // the boughs of the fir hang from 1.3 m and shade its whole trunk about alike, so the foot has nothing to stand out from
  if (name !== 'fir_spire') {
    const foot = barkLuminance(gltf, bin, bark, 0, 0.3);
    const above = barkLuminance(gltf, bin, bark, 1.8, 2.5);
    check(
      foot < above * 0.85,
      `ambient occlusion darkens the foot of ${name}: ${foot.toFixed(3)} at the foot against ${above.toFixed(3)} above`,
    );
  }
  const centre = min.map((v, k) => (v + max[k]) / 2);
  let farthest = 0;
  for (const p of primitives) {
    forEachFloat(gltf, bin, p.attributes.POSITION, 'VEC3', (v) => {
      farthest = Math.max(
        farthest,
        v.reduce((sum, c, k) => sum + (c - centre[k]) ** 2, 0),
      );
    });
  }
  return {triangles, size: max.map((v, k) => v - min[k]), radius: Math.sqrt(farthest)};
}

/**
 * @param {Output} out
 * @param {{skipRender?: boolean}} [opts]
 */
export async function generate(out, opts = {}) {
  const cached = [path.join(CACHE, TREES), ...FOLK_FRAMES].every((file) => fs.existsSync(file));
  if (!opts.skipRender || !cached) await render();
  await checkFolk();

  const glb = fs.readFileSync(path.join(CACHE, TREES));
  const {gltf, bin} = readGlb(glb, TREES);
  const top = gltf.scenes[0].nodes.map((index) => gltf.nodes[index].name).sort();
  const species = [...SPECIES].sort();
  check(top.join() === species.join(), `the top-level nodes of ${TREES} are ${species.join(', ')}, not ${top.join(', ')}`);
  for (const name of SPECIES) {
    const {triangles, size, radius} = checkTree(gltf, bin, name);
    // the measures the README's table of the trees is written from
    console.log(`  ${name}: ${triangles} triangles, ${size.map((v) => v.toFixed(2)).join(' × ')} m, radius ${radius.toFixed(2)}`);
  }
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

  const folk = await packFolk();
  checkAtlas(folk, 'folk.webp', FOLK_NAMES);
  for (const f of folk.frames) check(f.sourceSize.w === 256 && f.sourceSize.h === 384, `${f.name} keeps its frame of 256 × 384`);
  const plants = await packPlants();
  checkAtlas(plants, 'plants.webp', PLANT_NAMES);
  checkFeet(plants);
  const leaves = await packLeaves();
  const count = leaves.frames.length;
  check(count === LEAF_COUNT, `leaves.webp has ${LEAF_COUNT} leaves, not ${count}`);
  checkAtlas(
    leaves,
    'leaves.webp',
    leaves.frames.map((_, i) => `leaf-${i}`),
  );
  /** @type {[string, Buffer][]} */
  const files = [[TREES, glb]];
  for (const [name, atlas] of /** @type {const} */ ([
    ['folk', folk],
    ['plants', plants],
    ['leaves', leaves],
  ])) {
    const image = `${name}.webp`;
    files.push([image, await atlasWebp(atlas.sheet)]);
    const meta = {image, width: atlas.sheet.width, height: atlas.sheet.height};
    files.push([`${name}.json`, Buffer.from(`${JSON.stringify(texturePackerHash(atlas.frames, meta), null, 2)}\n`)]);
  }

  const ground = await seamlessWebp(paintGround());
  const sky = await seamlessWebp(await makeSky());
  await checkWorld(ground, sky);
  files.push(['ground.webp', ground], ['sky.webp', sky]);
  const bytes = files.reduce((sum, [, data]) => sum + data.length, 0);
  check(bytes <= MAX_ALL_BYTES, `the outputs of gale-wood stay within 6 MB together, not ${bytes} bytes`);
  for (const [name, data] of files) out.bytes(name, data);
}
