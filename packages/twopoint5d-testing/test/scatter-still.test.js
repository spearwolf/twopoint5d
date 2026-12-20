import {executeServerCommand} from '@web/test-runner-commands';
import {Scatter} from '@spearwolf/twopoint5d';
import {expect} from 'chai';
import {testBrowser} from './helpers/fixtures.js';

// The stills of the guide's part "Natural scattering: `Scatter`". "A forest that grows in groves":
// one square of ground, about 10 000 trees, placed by Math.random() on the left and by Scatter on the
// right. "A forest with its undergrowth": the glade of its recipe, the crowns of the trees, the grass,
// the flowers and the lanterns. A plain run asserts and writes nothing; with TWOPOINT5D_WRITE_STILLS=1
// Chromium writes each canvas as the guide's image. A write run rewrites both stills, and the forest
// still's left panel (Math.random()) changes on every run — revert it unless meant.

const SIDE = 1100; // the square of ground, tuned for about 10 000 places
const PANEL = 600;
const PATCHES = 20;
const WEIGHTS = {oak: 3, fir: 2, birch: 1};
// Okabe-Ito blue, orange and reddish purple: apart for the colour-blind, on a light ground
const COLOURS = {oak: '#0072b2', fir: '#e69f00', birch: '#cc79a7'};
const SPECIES = /** @type {Array<keyof typeof WEIGHTS>} */ (Object.keys(WEIGHTS));

/** @typedef {{x: number, z: number, scale: number, species: string}} Tree */

/** @param {Tree[]} trees */
function patchStats(trees) {
  /** @type {Array<Record<string, number>>} */
  const patches = Array.from({length: PATCHES * PATCHES}, () => ({}));
  for (const {x, z, species} of trees) {
    const col = Math.min(PATCHES - 1, Math.floor(((x + SIDE / 2) / SIDE) * PATCHES));
    const row = Math.min(PATCHES - 1, Math.floor(((z + SIDE / 2) / SIDE) * PATCHES));
    const patch = patches[row * PATCHES + col];
    if (patch) patch[species] = (patch[species] ?? 0) + 1;
  }
  const filled = patches.filter((patch) => Object.keys(patch).length > 0);
  const shares = filled.map((patch) => {
    const counts = Object.values(patch);
    return Math.max(...counts) / counts.reduce((sum, count) => sum + count, 0);
  });
  return {
    emptyShare: 1 - filled.length / patches.length,
    meanDominantShare: shares.reduce((sum, share) => sum + share, 0) / shares.length,
  };
}

/** @param {number} count */
function evenScatter(count) {
  const total = Object.values(WEIGHTS).reduce((sum, weight) => sum + weight, 0);
  return Array.from({length: count}, () => {
    let pick = Math.random() * total;
    const species = SPECIES.find((name) => (pick -= WEIGHTS[name]) < 0) ?? 'oak';
    return {
      x: (Math.random() - 0.5) * SIDE,
      z: (Math.random() - 0.5) * SIDE,
      scale: 0.7 + Math.random() * 0.6,
      species,
    };
  });
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {Tree[]} trees
 * @param {number} left the panel's left edge in canvas pixels
 * @param {string} label
 */
function drawPanel(ctx, trees, left, label) {
  for (const {x, z, scale, species} of trees) {
    ctx.fillStyle = COLOURS[/** @type {keyof typeof COLOURS} */ (species)] ?? '#000';
    // square dots on whole pixels: an antialiased circle per tree makes a PNG of 800 KB
    const size = Math.round(1.8 * scale);
    ctx.fillRect(Math.round(left + ((x + SIDE / 2) / SIDE) * PANEL), Math.round(((z + SIDE / 2) / SIDE) * PANEL), size, size);
  }
  ctx.fillStyle = '#2b2b2b';
  ctx.fillText(label, left + PANEL / 2, PANEL + 22);
}

// The forest of §3 pinned to the last bit, the same file ScatterJob.spec.ts of twopoint5d holds Node to:
// the places come out of + − × / and Math.sqrt alone, which every engine rounds alike, and this file
// runs under Chromium, Firefox and WebKit.
const FINGERPRINT = '/packages/twopoint5d/src/scatter/fixtures/forest-fingerprint.json';

describe('Scatter — the same bits on every engine', function () {
  it('answers the places and groves of the fingerprint to the last bit', async function () {
    /** @type {{options: import('@spearwolf/twopoint5d').ScatterOptions, rectangles: Array<{rectangle: [number, number, number, number], places: import('@spearwolf/twopoint5d').ScatterPlace[]}>, groves: Array<{x: number, z: number, species: string, age: number}>}} */
    const fingerprint = await (await fetch(FINGERPRINT)).json();
    const forest = new Scatter(fingerprint.options);

    expect(fingerprint.rectangles).to.have.length.above(0);
    for (const {rectangle, places} of fingerprint.rectangles) {
      expect(forest.placesWithin(...rectangle)).to.deep.equal(places);
    }
    for (const {x, z, species, age} of fingerprint.groves) {
      expect(forest.groveAt(x, z)).to.deep.equal({species, age});
    }
  });
});

describe('Scatter — the still of groves and clearings', function () {
  it('puts groves and clearings beside an even scatter, and writes the still when asked', async function () {
    const scatter = new Scatter({
      seed: 7,
      density: {scale: 180, octaves: 3, clearings: 0.3},
      groves: {size: 110, mix: 8, species: WEIGHTS}, // the guide's forest with larger groves: a patch of 55 units holds one grove, not the corners of four
      spacing: [3, 9],
      scale: {range: [0.7, 1.3], byAge: true},
    });
    const grown = scatter.placesWithin(-SIDE / 2, -SIDE / 2, SIDE / 2, SIDE / 2);
    const even = evenScatter(grown.length);

    const canvas = document.createElement('canvas');
    canvas.width = PANEL * 2;
    canvas.height = PANEL + 34;
    const ctx = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
    ctx.fillStyle = '#f4f1ea';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.font = '16px sans-serif';
    ctx.textAlign = 'center';
    drawPanel(ctx, even, 0, 'Math.random()');
    drawPanel(ctx, grown, PANEL, 'Scatter');
    ctx.fillStyle = '#b9b3a5';
    ctx.fillRect(PANEL - 1, 0, 2, PANEL);

    const evenStats = patchStats(even);
    const grownStats = patchStats(grown);
    // eslint-disable-next-line no-console
    console.log(`scatter still: ${grown.length} trees`, JSON.stringify({evenStats, grownStats}));

    expect(grown.length).to.be.within(9000, 11000);
    expect(grownStats.emptyShare, 'clearings: patches without a tree').to.be.at.least(0.1);
    expect(grownStats.meanDominantShare, 'groves: the share of the main species').to.be.above(0.8);
    expect(evenStats.meanDominantShare, 'the even scatter has no groves').to.be.below(0.7);

    if (testBrowser().product === 'chromium') {
      await executeServerCommand('write-scatter-still', {name: 'forest', png: canvas.toDataURL('image/png').split(',')[1]});
    }
  });
});

// The recipe "A forest with its undergrowth", option for option, over its square of 120 units
const GLADE = 120;
const GLADE_PANEL = 600;
const GLADE_PATCHES = 12; // patches of 10 units
const trees = new Scatter({
  seed: 7,
  density: {scale: 60, octaves: 3, clearings: 0.35},
  groves: {size: 30, mix: 4, species: WEIGHTS},
  spacing: [2.5, 7],
  scale: {range: [0.7, 1.3], byAge: true},
});
/** @type {import('@spearwolf/twopoint5d').ScatterOptions} */
const UNDERGROWTH = {
  seed: 12,
  density: {scale: 15, octaves: 2},
  spacing: [0.6, 1.4],
  under: {scatter: trees, shade: 1},
  avoid: {scatter: trees, radius: 0.8},
  species: {grass: 8, flower: 1, lantern: {weight: 0.3, around: {scatter: trees, from: 0.8, to: 2.5, weight: 1}}},
};

/** @param {{x: number, z: number}} a @param {{x: number, z: number}} b */
const distance2 = (a, b) => (a.x - b.x) * (a.x - b.x) + (a.z - b.z) * (a.z - b.z);

/**
 * Whether a place of `others` lies within `radius` of `point`, `radius` itself included, as `around` counts it.
 *
 * @param {{x: number, z: number}} point
 * @param {Array<{x: number, z: number}>} others
 * @param {number} radius
 */
const within = (point, others, radius) => others.some((other) => distance2(point, other) <= radius * radius);

describe('Scatter — the still of a forest with its undergrowth', function () {
  it('grows grass in the clearings, none in a trunk, lanterns at the trunks, and writes the still when asked', async function () {
    const half = GLADE / 2;
    const undergrowth = new Scatter(UNDERGROWTH);
    // the controls: the same undergrowth without under, and with lanterns that do not gather
    const withoutUnder = new Scatter({...UNDERGROWTH, under: undefined});
    const withoutAround = new Scatter({...UNDERGROWTH, species: {grass: 8, flower: 1, lantern: 0.3}});
    const places = undergrowth.placesWithin(-half, -half, half, half);
    // the trees of the square and of a margin as wide as the farthest a layer reads
    const standing = trees.placesWithin(-half - 2.5, -half - 2.5, half + 2.5, half + 2.5);
    /** @param {import('@spearwolf/twopoint5d').ScatterPlace[]} list @param {string} name */
    const ofSpecies = (list, name) => list.filter(({species}) => species === name);

    // grass per patch, in clearings (no tree density at the middle of the patch) and in groves (0.5 or more)
    /** @param {import('@spearwolf/twopoint5d').ScatterPlace[]} grass */
    const clearingsOverGroves = (grass) => {
      const size = GLADE / GLADE_PATCHES;
      const counts = new Array(GLADE_PATCHES * GLADE_PATCHES).fill(0);
      for (const {x, z} of grass) counts[Math.floor((z + half) / size) * GLADE_PATCHES + Math.floor((x + half) / size)]++;
      let clearing = 0;
      let clearings = 0;
      let grove = 0;
      let groves = 0;
      for (let i = 0; i < counts.length; i++) {
        const density = trees.densityAt(
          -half + ((i % GLADE_PATCHES) + 0.5) * size,
          -half + (Math.floor(i / GLADE_PATCHES) + 0.5) * size,
        );
        if (density === 0) {
          clearing += counts[i];
          clearings++;
        } else if (density >= 0.5) {
          grove += counts[i];
          groves++;
        }
      }
      return {clearings, groves, ratio: clearing / clearings / (grove / groves)};
    };
    const grass = clearingsOverGroves(ofSpecies(places, 'grass'));
    const grassWithoutUnder = clearingsOverGroves(ofSpecies(withoutUnder.placesWithin(-half, -half, half, half), 'grass'));

    // the share of the lanterns within around.to of a tree, against the share of the ground and of lanterns that do not gather
    /** @param {import('@spearwolf/twopoint5d').ScatterPlace[]} lanterns */
    const nearShare = (lanterns) => lanterns.filter((place) => within(place, standing, 2.5)).length / lanterns.length;
    const lanterns = ofSpecies(places, 'lantern');
    const lanternsNear = nearShare(lanterns);
    const lanternsNearWithoutAround = nearShare(ofSpecies(withoutAround.placesWithin(-half, -half, half, half), 'lantern'));
    let groundNear = 0;
    let groundPoints = 0;
    for (let z = -half + 0.25; z < half; z += 0.5) {
      for (let x = -half + 0.25; x < half; x += 0.5) {
        groundPoints++;
        if (within({x, z}, standing, 2.5)) groundNear++;
      }
    }
    const groundShare = groundNear / groundPoints;

    // eslint-disable-next-line no-console
    console.log(
      `undergrowth still: ${standing.length} trees, ${places.length} places, ${lanterns.length} lanterns`,
      JSON.stringify({grass, grassWithoutUnder, lanternsNear, lanternsNearWithoutAround, groundShare}),
    );

    expect(grass.clearings, 'patches of clearing').to.be.at.least(5);
    expect(grass.groves, 'patches of grove').to.be.at.least(5);
    expect(grass.ratio, 'grass in the clearings over grass in the groves').to.be.above(2);
    expect(grass.ratio, 'the same against the undergrowth without under').to.be.above(2 * grassWithoutUnder.ratio);
    expect(
      // closer than radius, as avoid counts it
      places.filter((place) => standing.some((tree) => distance2(place, tree) < 0.8 * 0.8)),
      'places within avoid.radius of a tree',
    ).to.have.length(0);
    expect(lanterns.length).to.be.above(100);
    expect(lanternsNear, 'lanterns within around.to of a tree, against the ground there').to.be.at.least(2 * groundShare);
    expect(lanternsNear, 'the same against lanterns without around').to.be.at.least(2 * lanternsNearWithoutAround);

    const canvas = document.createElement('canvas');
    canvas.width = GLADE_PANEL;
    canvas.height = GLADE_PANEL + 34;
    const ctx = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
    const unit = GLADE_PANEL / GLADE;
    /** @param {number} v a coordinate of the ground */
    const px = (v) => (v + half) * unit;
    ctx.fillStyle = '#f4f1ea';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    // the crowns, two units times the scale of a tree, then its trunk
    for (const {x, z, scale} of standing) {
      ctx.beginPath();
      ctx.arc(px(x), px(z), 2 * scale * unit, 0, 2 * Math.PI);
      ctx.fillStyle = 'rgba(122, 150, 104, 0.35)';
      ctx.fill();
    }
    ctx.fillStyle = '#6b5440';
    for (const {x, z} of standing) ctx.fillRect(Math.round(px(x)) - 2, Math.round(px(z)) - 2, 4, 4);
    // square marks on whole pixels, which keep the PNG small
    /** @param {import('@spearwolf/twopoint5d').ScatterPlace[]} list @param {string} colour @param {number} size */
    const marks = (list, colour, size) => {
      ctx.fillStyle = colour;
      for (const {x, z} of list) ctx.fillRect(Math.round(px(x) - size / 2), Math.round(px(z) - size / 2), size, size);
    };
    marks(ofSpecies(places, 'grass'), '#3f6b2f', 2);
    marks(ofSpecies(places, 'flower'), '#cc79a7', 3);
    marks(lanterns, '#3a2a00', 6);
    marks(lanterns, '#ffb000', 4);

    // the legend
    ctx.font = '15px sans-serif';
    ctx.textBaseline = 'middle';
    const legend = [
      {label: 'tree: crown and trunk', colour: 'rgba(122, 150, 104, 0.6)'},
      {label: 'grass', colour: '#3f6b2f'},
      {label: 'flower', colour: '#cc79a7'},
      {label: 'lantern', colour: '#ffb000'},
    ];
    let left = 16;
    for (const {label, colour} of legend) {
      ctx.fillStyle = colour;
      ctx.fillRect(left, GLADE_PANEL + 12, 10, 10);
      ctx.fillStyle = '#2b2b2b';
      ctx.fillText(label, left + 16, GLADE_PANEL + 17);
      left += 32 + ctx.measureText(label).width;
    }

    if (testBrowser().product === 'chromium') {
      await executeServerCommand('write-scatter-still', {name: 'undergrowth', png: canvas.toDataURL('image/png').split(',')[1]});
    }
  });
});
