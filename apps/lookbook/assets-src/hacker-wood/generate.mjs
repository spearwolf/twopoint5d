// hacker-wood: the neon night wood of the demo hacker-wood. `blender_scene.py` builds the four tree species
// of `trees.py` in Blender, plants them as GPU instances, adds the figure of `figure.py` and exports them as
// one `.glb`; the generator checks the file against the node contract, the planting rules and the parts of
// the figure. README.md documents the files.
import fs from 'node:fs';
import path from 'node:path';
import {forEachFloat, readGlb} from '../gale-wood/generate.mjs';
import {buildBitmapFont} from '../lib/bmfont.mjs';
import {ASSETS_SRC, REPO_ROOT, check} from '../lib/output.mjs';
import {TrueTypeFont} from '../lib/ttf.mjs';
import {runBlender} from '../palm-grove/generate.mjs';

/** @typedef {import('../lib/output.mjs').Output} Output */

/**
 * The parts of the JSON chunk the checks read.
 * @typedef {object} Gltf
 * @property {{nodes: number[]}[]} scenes
 * @property {{name: string, mesh?: number, children?: number[], matrix?: number[], translation?: number[], rotation?: number[], scale?: number[], extensions?: {EXT_mesh_gpu_instancing?: {attributes: {TRANSLATION: number, ROTATION: number, SCALE: number}}}}[]} nodes
 * @property {{primitives: {attributes: {POSITION: number, NORMAL?: number, COLOR_0?: number, TEXCOORD_0?: number, TEXCOORD_1?: number}, indices: number, material: number}[]}[]} meshes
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
const SCALE = [0.85, 1.2];

/** The parts of the figure, decision 14 of the plan: the page moves each about its origin. */
const PARTS = ['figure_body', 'figure_head', 'figure_hand_l', 'figure_hand_r', 'laptop', 'laptop_screen'];
/**
 * Where each part turns, the README's table of the parts: the seat, the neck, the wrists, the underside of the
 * laptop's base and the centre of the screen (`figure.py` works it out from the hinge and the 105° lid).
 * @type {Record<string, number[]>}
 */
const PIVOTS = {
  figure_body: [0, 0.1, 0],
  figure_head: [0, 0.72, 0],
  figure_hand_l: [0.125, 0.29, 0.17],
  figure_hand_r: [-0.125, 0.29, 0.17],
  laptop: [0, 0.225, 0.2425],
  laptop_screen: [0, 0.3519, 0.3833],
};
const FONT_DIR = path.join(ASSETS_SRC, 'shared/fonts/share-tech-mono');
const GLYPH_PAGE_MAX = 1024;
/** The four neighbours of a pixel. */
const AROUND = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];
const SEATED_HEIGHT = [1, 1.15];
const FIGURE_TRIANGLES = [6000, 14000];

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
    check(sx >= SCALE[0] - 1e-4 && sx <= SCALE[1] + 1e-4, `every copy of ${name} is scaled ${SCALE.join(' to ')}, not ${sx}`);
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
 * The uv of the screen as the page reads it, raw: 0 to 1 on both axes, v = 0 at the corners along its top edge
 * (glTF's convention, the exporter flips Blender's v), u = 0 along the figure's left edge (+x), so u runs to the
 * figure's right and v down the lid.
 * @param {Parameters<typeof forEachFloat>[0]} raw
 * @param {Buffer} bin
 * @param {number} position
 * @param {number} uv
 */
function checkScreenUv(raw, bin, position, uv) {
  /** @type {number[][]} */
  const points = [];
  forEachFloat(raw, bin, position, 'VEC3', (p) => points.push(p));
  let i = 0;
  forEachFloat(raw, bin, uv, 'VEC2', ([u, v]) => {
    const [x, y] = points[i++];
    check(
      [u, v].every((c) => c === 0 || c === 1),
      `the screen's uv are its corners, 0 or 1, not (${u}, ${v})`,
    );
    check((v === 0) === y > 0, `v = 0 along the top edge of the screen, not (${u}, ${v}) at y ${y}`);
    check((u === 0) === x > 0, `u = 0 along the figure's left edge of the screen, not (${u}, ${v}) at x ${x}`);
  });
  check(i === points.length && i === 4, `the screen is one quad of four corners, not ${i}`);
}

/**
 * The figure: an empty at the origin, unturned, with the six parts as its children, each a mesh of one
 * primitive with normals and vertex colours, placed at its pivot by a translation alone; `figure` the material
 * of every part but the screen, which alone has `screen` and a uv set; every pivot that of `PIVOTS`, the
 * head's box around its own; the screen within 1.2 m of the origin, its centre 0.3 to 0.8 m high, its uv 0 to 1
 * over it, v = 0 along its top edge and u = 0 along the figure's left one (glTF's convention: v runs down); the figure 1 to 1.15 m high as it sits, nothing below the floor, 6000 to 14 000
 * triangles in all. Answers each part's measures for the README: its pivot, the triangles and the size of its
 * box.
 * @param {Gltf} gltf
 * @param {Parameters<typeof forEachFloat>[0]} raw
 * @param {Buffer} bin
 */
function checkFigure(gltf, raw, bin) {
  const figure = gltf.nodes.find((n) => n.name === 'figure');
  check(figure !== undefined, `${GLB} has a node named figure`);
  check(
    figure.mesh === undefined && !figure.matrix && !figure.translation && !figure.rotation && !figure.scale,
    'figure is an empty at the origin, unturned and unscaled',
  );
  const children = (figure.children ?? []).map((index) => gltf.nodes[index]);
  const names = children.map((n) => n.name).sort();
  check(names.join() === [...PARTS].sort().join(), `the children of figure are ${PARTS.join(', ')}, not ${names.join(', ')}`);
  let [top, bottom, triangles] = [0, Number.POSITIVE_INFINITY, 0];
  /** @type {Record<string, {pivot: number[], triangles: number, size: number[]}>} */
  const parts = {};
  for (const node of children) {
    const {name} = node;
    const screen = name === 'laptop_screen';
    check(node.mesh !== undefined && !node.children?.length, `${name} is a mesh without children`);
    check(!node.matrix && !node.rotation && !node.scale, `${name} is placed at its pivot by a translation alone`);
    const {primitives} = gltf.meshes[node.mesh ?? -1];
    check(primitives.length === 1, `${name} has one primitive, not ${primitives.length}`);
    const [{attributes, indices, material}] = primitives;
    for (const attribute of ['NORMAL', 'COLOR_0']) check(attribute in attributes, `${name} has ${attribute}`);
    check('TEXCOORD_0' in attributes === screen, `${name} ${screen ? 'has' : 'has no'} uv set`);
    const want = screen ? 'screen' : 'figure';
    check(gltf.materials[material]?.name === want, `${name} is drawn with ${want}`);
    const pivot = node.translation ?? [0, 0, 0];
    check(
      pivot.every((v, k) => Math.abs(v - PIVOTS[name][k]) <= 1e-3),
      `${name} turns about (${PIVOTS[name].join(', ')}), not (${pivot.join(', ')})`,
    );
    const {min = [], max = []} = gltf.accessors[attributes.POSITION];
    if (name === 'figure_head') {
      check(
        min.every((v, k) => v < 0 && max[k] > 0),
        `the head's box lies around the neck it turns about, not from ${min.join(', ')} to ${max.join(', ')}`,
      );
    }
    const [low, high] = [min.map((v, k) => v + pivot[k]), max.map((v, k) => v + pivot[k])];
    top = Math.max(top, high[1]);
    bottom = Math.min(bottom, low[1]);
    const count = gltf.accessors[indices].count / 3;
    triangles += count;
    parts[name] = {pivot, triangles: count, size: max.map((v, k) => v - min[k])};
    if (screen) {
      const far = Math.hypot(...low.map((v, k) => Math.max(Math.abs(v), Math.abs(high[k]))));
      check(far <= 1.2, `the screen lies within 1.2 m of the origin, not ${far}`);
      // its centre, the origin of the quad, is the place of the screen's light on the page (decision 7)
      check(pivot[1] >= 0.3 && pivot[1] <= 0.8, `the screen's centre is 0.3 to 0.8 m high, not ${pivot[1]}`);
      checkScreenUv(raw, bin, attributes.POSITION, attributes.TEXCOORD_0 ?? -1);
    }
  }
  check(top >= SEATED_HEIGHT[0] && top <= SEATED_HEIGHT[1], `the figure sits ${SEATED_HEIGHT.join(' to ')} m high, not ${top}`);
  check(bottom >= -1e-3, `nothing of the figure lies below the floor, not ${bottom}`);
  check(
    triangles >= FIGURE_TRIANGLES[0] && triangles <= FIGURE_TRIANGLES[1],
    `the figure has ${FIGURE_TRIANGLES.join(' to ')} triangles, not ${triangles}`,
  );
  return {parts, top, triangles};
}

/**
 * The characters of the burst, decision 15 of the plan: printable ASCII of *Share Tech Mono*, rasterized
 * at four times 128 px/em and box-filtered down, white with the coverage as alpha. The face carries a name
 * of its own, the source's reserved name being 'Share'. Checks the chars, their place in the page, the
 * height of the M, the size of the page, that the edge of the M is anti-aliased, and that the built
 * library reads the JSON.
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
  // what the page reads: the built library takes the JSON
  const {BitmapFont} = await import(path.join(REPO_ROOT, 'packages/twopoint5d/dist/lib/text/BitmapFont.js'));
  const [parsed] = BitmapFont.parse(built.json);
  check(parsed.face === 'hacker-wood-glyphs', `BitmapFont.parse() reads the face, not ${parsed.face}`);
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
    runBlender(path.join(HERE, 'blender_scene.py'), CACHE);
  }
  const glb = fs.readFileSync(file);
  const {gltf: raw, bin} = readGlb(glb, GLB);
  const gltf = /** @type {Gltf} */ (/** @type {unknown} */ (raw));
  const top = gltf.scenes[0].nodes.map((index) => gltf.nodes[index].name).sort();
  const names = [...NAMES, 'figure'].sort();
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
  const figure = checkFigure(gltf, raw, bin);
  // the measures the README's table of the parts is written from
  for (const [name, {pivot, triangles, size}] of Object.entries(figure.parts)) {
    const at = pivot.map((v) => v.toFixed(3)).join(', ');
    console.log(`  ${name}: pivot (${at}), ${triangles} triangles, ${size.map((v) => v.toFixed(2)).join(' × ')} m`);
  }
  console.log(`  the figure: ${figure.top.toFixed(3)} m high, ${figure.triangles} triangles`);
  check(glb.length <= MAX_BYTES, `${GLB} stays within 1.5 MB, not ${glb.length} bytes`);
  out.bytes(GLB, glb);
  await glyphs(out);
}
