import {executeServerCommand} from '@web/test-runner-commands';
import {Scatter} from '@spearwolf/twopoint5d';
import {expect} from 'chai';
import {testBrowser} from './helpers/fixtures.js';

// The still of the guide's "A forest that grows in groves": one square of ground, about 10 000
// trees, placed by Math.random() on the left and by Scatter on the right. A plain run asserts and
// writes nothing; with TWOPOINT5D_WRITE_STILLS=1 Chromium writes the canvas as the guide's image.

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
      await executeServerCommand('write-forest-still', canvas.toDataURL('image/png').split(',')[1]);
    }
  });
});
