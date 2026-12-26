// The unicorn of shieldmaiden-ride: its pictures are drawn here, its model comes from blender_unicorn.py, out of
// raw/unicorn.glb. `generateUnicorn` writes unicorn.glb and unicorn.json. Alone: node unicorn.mjs
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import sharp from 'sharp';
import {check, Output} from '../lib/output.mjs';
import {gltfJson, runBlender} from '../palm-grove/generate.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const GLB = 'unicorn.glb';
const NODES = ['body', 'horn', 'eyes', 'mane', 'tail', 'tack'];
const BONES = [
  'seat',
  'reins',
  'hoof_fl',
  'hoof_fr',
  'hoof_bl',
  'hoof_br',
  'spring_mane5_4',
  'spring_forelock_3',
  'spring_tail2_5',
];
const CLIPS = ['gallop', 'graze', 'idle', 'rear', 'trot', 'walk'];
const BODY_TRIANGLES = 25000;
const BYTES = 6 * 1024 * 1024;

/** @param {string} svg */
const drawn = (svg) => sharp(Buffer.from(svg)).png().toBuffer();

/** The left eye, its front corner to the right, over a strip of ink for the lashes. */
export function eyePicture() {
  const lashes = '#3b1f3a';
  return drawn(`<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
  <defs>
    <linearGradient id="white" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#b9b4dc"/><stop offset=".34" stop-color="#e9e6fb"/><stop offset=".6" stop-color="#ffffff"/></linearGradient>
    <linearGradient id="iris" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#12257f"/><stop offset=".38" stop-color="#1c5fe0"/><stop offset=".68" stop-color="#2fb4ff"/><stop offset="1" stop-color="#a5f6ff"/></linearGradient>
    <radialGradient id="glow" cx=".5" cy=".86" r=".5"><stop offset="0" stop-color="#d8ffff" stop-opacity=".95"/><stop offset="1" stop-color="#6fe3ff" stop-opacity="0"/></radialGradient>
    <clipPath id="disc"><ellipse cx="540" cy="450" rx="262" ry="352"/></clipPath>
  </defs>
  <rect width="1024" height="1024" fill="url(#white)"/>
  <ellipse cx="540" cy="450" rx="276" ry="366" fill="#141a52"/>
  <ellipse cx="540" cy="450" rx="256" ry="346" fill="url(#iris)"/>
  <g clip-path="url(#disc)">
    <ellipse cx="540" cy="450" rx="262" ry="352" fill="url(#glow)"/>
    ${Array.from({length: 26}, (_, i) => {
      const a = (i / 26) * Math.PI * 2;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      return `<path d="M${540 + c * 128} ${450 + s * 170}L${540 + c * 236} ${450 + s * 322}" stroke="${i % 2 ? '#0f2fa8' : '#8fe9ff'}" stroke-width="${i % 2 ? 9 : 6}" stroke-linecap="round" opacity=".5"/>`;
    }).join('')}
    <ellipse cx="540" cy="432" rx="118" ry="176" fill="#0b0f35"/>
    <path d="M270 40H820V262C700 188 400 188 270 262Z" fill="#0d1450" opacity=".62"/>
  </g>
  <ellipse cx="642" cy="262" rx="82" ry="98" fill="#ffffff" transform="rotate(14 642 262)"/>
  <ellipse cx="424" cy="610" rx="44" ry="54" fill="#ffffff" opacity=".95"/>
  <circle cx="500" cy="700" r="20" fill="#ffffff" opacity=".8"/>
  <path d="M0 0H1024V92C760 30 300 30 0 110Z" fill="#6a63a8" opacity=".45"/>
  <rect y="896" width="1024" height="128" fill="${lashes}"/>
</svg>`);
}

/**
 * The hair, roots above: four kinds side by side, each a quarter wide, from left to right golden, light, dark and with
 * tips that run into turquoise.
 */
export function hairPicture() {
  const kinds = [
    ['#a8651f', '#e0a032', '#f7c552', '#ffe295', '#fff0bd'],
    ['#c78a30', '#f2bd4a', '#ffd978', '#fff0b4', '#fffbe0'],
    ['#94531c', '#cf8c2c', '#eaae3c', '#f7cb5c', '#ffe08a'],
    ['#b06a20', '#eab040', '#fbd878', '#c9f0cf', '#74dfe2'],
  ];
  // a small generator of its own keeps the strands where they are
  let seed = 7;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const strands = kinds
    .map((_, k) =>
      Array.from({length: 9}, (_, i) => {
        const x = k * 256 + 22 + ((i + random() * 0.8) / 9) * 212;
        const [from, to] = [random() * 300 - 80, 640 + random() * 440];
        const w = 5 + random() * 9;
        const dark = i % 3 !== 1;
        const bend = (random() - 0.5) * 20;
        return `<path d="M${x} ${from}Q${x + w + bend} ${(from + to) / 2} ${x + bend} ${to}Q${x - w + bend} ${(from + to) / 2} ${x} ${from}Z" fill="${dark ? '#b06a1e' : '#fff6cf'}" opacity="${dark ? 0.24 : 0.36}"/>`;
      }).join(''),
    )
    .join('');
  return drawn(`<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
  <defs>${kinds
    .map(
      (stops, k) =>
        `<linearGradient id="k${k}" x1="0" y1="0" x2="0" y2="1">${stops.map((c, i) => `<stop offset="${[0, 0.2, 0.5, 0.8, 1][i]}" stop-color="${c}"/>`).join('')}</linearGradient>`,
    )
    .join('')}</defs>
  ${kinds.map((_, k) => `<rect x="${k * 256}" width="256" height="1024" fill="url(#k${k})"/>`).join('')}
  ${strands}
</svg>`);
}

/**
 * Two strands that wind around each other, over and under in turn, with a bead in every eye, from x 0 to `length`
 * around y 0, as SVG.
 * @param {number} length @param {number} step from one crossing to the next @param {number} height
 * @param {string} color @param {string} edge @param {string} bead
 */
function weave(length, step, height, color, edge, bead) {
  const count = Math.round(length / step);
  const h = height / 2;
  // from the middle of an eye to the next one, crossing halfway
  const piece = (/** @type {number} */ i, /** @type {number} */ from) => {
    const x = (i - 0.5) * step;
    return `M${x - 1} ${from * h}C${x + step * 0.5} ${from * h} ${x + step * 0.5} ${-from * h} ${x + step + 1} ${-from * h}`;
  };
  const stroke = (/** @type {string} */ d) =>
    `<path d="${d}" fill="none" stroke="${edge}" stroke-width="${height * 0.42}"/><path d="${d}" fill="none" stroke="${color}" stroke-width="${height * 0.25}"/>`;
  let out = '';
  for (let i = 0; i <= count; i++) {
    const under = i % 2 ? 1 : -1;
    out += stroke(piece(i, under)) + stroke(piece(i, -under));
  }
  for (let i = 0; i < count; i++) out += `<circle cx="${(i + 0.5) * step}" r="${height * 0.13}" fill="${bead}"/>`;
  return `<svg x="0" y="${-height}" width="${length}" height="${height * 2}" viewBox="0 ${-height} ${length} ${height * 2}">${out}</svg>`;
}

/** The tack, 2048 pixels square; its boxes and swatches are those at the top of blender_unicorn_tack.py. */
export function tackPicture() {
  const [gold, goldDark, goldLight] = ['#f0b83c', '#a8641c', '#ffe695'];
  const [blue, blueDark, blueLight] = ['#2350c4', '#152c7d', '#4b83ee'];
  const swatches = [
    [64, 1536, gold],
    [192, 1536, goldDark],
    [320, 1536, goldLight],
    [448, 1536, '#8a4a26'],
    [576, 1536, '#54291a'],
    [704, 1536, '#6e3a22'],
    [832, 1536, blue],
  ];
  // the border runs around the cloth 26 pixels from its edge, 104 broad
  const frame = (/** @type {number} */ inset, /** @type {string} */ color, /** @type {number} */ width) =>
    `<rect x="${inset}" y="${inset}" width="${2048 - 2 * inset}" height="${1152 - 2 * inset}" fill="none" stroke="${color}" stroke-width="${width}"/>`;
  const side = weave(1152 - 208, 59, 56, gold, blueDark, goldLight);
  const long = weave(2048 - 208, 57.5, 56, gold, blueDark, goldLight);
  const corner = (/** @type {number} */ x, /** @type {number} */ y) =>
    `<g transform="translate(${x} ${y})"><rect x="-52" y="-52" width="104" height="104" fill="${blueDark}"/><rect x="-34" y="-34" width="68" height="68" transform="rotate(45)" fill="${gold}"/><rect x="-20" y="-20" width="40" height="40" transform="rotate(45)" fill="${blueDark}"/><circle r="12" fill="${goldLight}"/></g>`;
  // a triquetra in a ring, for the back corners of the cloth
  const leaf = 'M0 8C-62 -20 -58 -96 0 -128C58 -96 62 -20 0 8Z';
  const knot = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ s, /** @type {number} */ r) =>
    `<g transform="translate(${x} ${y}) rotate(${r}) scale(${s})" fill="none" stroke-linejoin="round"><circle r="86" stroke="${blueDark}" stroke-width="30"/><circle r="86" stroke="${gold}" stroke-width="16"/>${[
      0, 120, 240,
    ]
      .map((a) => `<path d="${leaf}" transform="rotate(${a})" stroke="${blueDark}" stroke-width="32"/>`)
      .join(
        '',
      )}${[0, 120, 240].map((a) => `<path d="${leaf}" transform="rotate(${a})" stroke="${gold}" stroke-width="18"/>`).join('')}</g>`;
  const diamonds = Array.from({length: 17 * 9}, (_, i) => {
    const [cx, cy] = [240 + (i % 17) * 98, 222 + Math.floor(i / 17) * 88.5];
    return `<path d="M${cx} ${cy - 13}L${cx + 10} ${cy}L${cx} ${cy + 13}L${cx - 10} ${cy}Z" fill="${blueLight}" opacity=".75"/>`;
  }).join('');
  const stitches = (/** @type {number} */ y) =>
    `<path d="M0 ${y}H2048" stroke="#f2cf8e" stroke-width="5" stroke-dasharray="20 12"/>`;
  const seat = (
    /** @type {number} */ x,
    /** @type {number} */ w,
    /** @type {string} */ inner,
  ) => `<g transform="translate(${x} 1472)">
    <rect width="${w}" height="576" fill="#8a4a26"/><rect x="16" y="16" width="${w - 32}" height="544" rx="22" fill="none" stroke="#54291a" stroke-width="10"/>
    <rect x="30" y="30" width="${w - 60}" height="516" rx="16" fill="none" stroke="#f2cf8e" stroke-width="4" stroke-dasharray="16 10"/>${inner}</g>`;
  return drawn(`<svg xmlns="http://www.w3.org/2000/svg" width="2048" height="2048" viewBox="0 0 2048 2048">
  <defs><radialGradient id="stone" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#c9f8ff"/><stop offset=".45" stop-color="#36b9ff"/><stop offset="1" stop-color="#0c3fa8"/></radialGradient></defs>
  <rect width="2048" height="2048" fill="${blueDark}"/>
  <rect width="2048" height="1152" fill="${blue}"/>
  ${diamonds}
  <rect x="80" y="80" width="1888" height="992" fill="none" stroke="${blueDark}" stroke-width="112"/>
  <g transform="translate(104 78)">${long}</g><g transform="translate(104 1074)">${long}</g>
  <g transform="translate(78 104) rotate(90)">${side}</g><g transform="translate(1970 104) rotate(90)">${side}</g>
  ${frame(12, gold, 24)}${frame(27, goldDark, 5)}${frame(134, gold, 12)}${frame(145, blueDark, 6)}
  ${[
    [78, 78],
    [1970, 78],
    [78, 1074],
    [1970, 1074],
  ]
    .map(([x, y]) => corner(x, y))
    .join('')}
  ${knot(330, 850, 1.05, -90)}${knot(1718, 850, 1.05, 90)}
  <rect y="1168" width="2048" height="128" fill="#8a4a26"/><rect y="1184" width="2048" height="10" fill="#54291a"/><rect y="1270" width="2048" height="10" fill="#54291a"/>
  ${stitches(1204)}${stitches(1260)}
  ${Array.from({length: 16}, (_, i) => `<circle cx="${64 + i * 128}" cy="1232" r="17" fill="#54291a"/><circle cx="${64 + i * 128}" cy="1230" r="14" fill="${gold}"/><circle cx="${60 + i * 128}" cy="1225" r="5" fill="${goldLight}"/>`).join('')}
  <rect y="1304" width="2048" height="144" fill="${blueDark}"/><g transform="translate(0 1376)">${weave(2048, 64, 52, gold, '#0e1f5c', goldLight)}</g>
  <rect y="1312" width="2048" height="15" fill="${gold}"/><rect y="1425" width="2048" height="15" fill="${gold}"/>
  <rect y="1472" width="1024" height="576" fill="${goldDark}"/>
  ${swatches.map(([x, y, c]) => `<rect x="${Number(x) - 64}" y="${Number(y) - 64}" width="128" height="128" fill="${c}"/>`).join('')}
  <rect y="1600" width="128" height="200" fill="#0c3fa8"/><circle cx="104" cy="1700" r="86" fill="url(#stone)"/>
  <rect x="128" y="1600" width="160" height="200" fill="${blue}"/>
  ${Array.from({length: 8}, (_, i) => `<rect x="${134 + i * 20}" y="1622" width="7" height="178" fill="${i % 2 ? goldLight : gold}"/>`).join('')}
  <rect x="128" y="1600" width="160" height="66" fill="${gold}"/>
  ${seat(1024, 512, Array.from({length: 5}, (_, i) => `<path d="M${76 + i * 90} 60V516" stroke="#6b3520" stroke-width="7"/>`).join(''))}
  ${seat(1536, 512, `<g transform="translate(256 300)" fill="none" stroke="#e7a94a" stroke-width="12">${[0, 120, 240].map((a) => `<path d="${leaf}" transform="rotate(${a})"/>`).join('')}<circle r="86"/></g>`)}
</svg>`);
}

/**
 * Runs Blender, or takes its last output, checks the model and writes it with its clips' data.
 * @param {Output} out
 * @param {{skipRender?: boolean}} [opts]
 */
export async function generateUnicorn(out, opts = {}) {
  const cache = path.join(HERE, '.render-cache', 'unicorn');
  if (!opts.skipRender || !fs.existsSync(path.join(cache, GLB))) {
    fs.rmSync(cache, {recursive: true, force: true});
    fs.mkdirSync(cache, {recursive: true});
    fs.writeFileSync(path.join(cache, 'eye.png'), await eyePicture());
    fs.writeFileSync(path.join(cache, 'hair.png'), await hairPicture());
    fs.writeFileSync(path.join(cache, 'tack.png'), await tackPicture());
    runBlender(path.join(HERE, 'blender_unicorn.py'), cache);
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
  const body = meshes[nodes.find((n) => n.name === 'body')?.mesh ?? -1];
  const triangles = body.primitives.reduce((sum, p) => sum + accessors[p.indices].count / 3, 0);
  check(triangles <= BODY_TRIANGLES, `the body has at most ${BODY_TRIANGLES} triangles, not ${triangles}`);
  const clips = (animations ?? []).map((clip) => clip.name).sort();
  check(clips.join() === CLIPS.join(), `the clips of ${GLB} are ${CLIPS.join(', ')}, not ${clips.join(', ')}`);
  out.bytes(GLB, glb);
  out.json('unicorn.json', JSON.parse(fs.readFileSync(path.join(cache, 'unicorn.json'), 'utf8')));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await generateUnicorn(new Output('shieldmaiden-ride'));
