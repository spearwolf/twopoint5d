import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {describe, it} from 'node:test';
import {catalog, demoAssets, lookbookDir, shippedFiles} from './assetCredits.mjs';
import {listDemoPages} from './lookbookDemos.mjs';

// The dialog of a demo and the page /credits/ say who made what the site shows and under which license.
// This spec holds the catalog behind them to the files the site ships and to the art the demos load: a new
// picture without a credit, or a demo that keeps quiet about one, fails here.
const {licenses, credits, software} = catalog;
const shipped = shippedFiles();
const covers = (/** @type {{files?: string[]}} */ {files = []}, /** @type {string} */ file) =>
  files.some((glob) => path.posix.matchesGlob(file, glob));

describe('the credits of the assets', () => {
  it('covers every file the site ships by exactly one entry', () => {
    const entries = [...credits.map((credit) => ({name: credit.id, ...credit})), ...software];
    const offenders = shipped
      .map((file) => ({file, names: entries.filter((entry) => covers(entry, file)).map(({name}) => name)}))
      .filter(({names}) => names.length !== 1)
      .map(({file, names}) => `${file}: ${names.length ? `claimed by ${names.join(', ')}` : 'no credit'}`);
    assert.deepEqual(offenders, [], 'add the file to an entry of apps/lookbook/src/data/credits.json, or write one');
  });

  it('names no file the site does not ship', () => {
    const offenders = [...credits, ...software].flatMap(({files = []}) =>
      files.filter((glob) => !shipped.some((file) => path.posix.matchesGlob(file, glob))),
    );
    assert.deepEqual(offenders, []);
  });

  it('lists with every demo the credits of the art it loads, and no others', () => {
    const offenders = [];
    for (const id of listDemoPages()) {
      const assets = demoAssets(id);
      const loaded = credits.filter((credit) => assets.some((file) => covers(credit, file))).map((credit) => credit.id);
      const listed = credits.filter(({demos}) => demos?.includes(id)).map((credit) => credit.id);
      for (const credit of loaded)
        if (!listed.includes(credit)) offenders.push(`${id} loads "${credit}", which does not list it`);
      for (const credit of listed)
        if (!loaded.includes(credit)) offenders.push(`"${credit}" lists ${id}, which does not load it`);
    }
    assert.deepEqual(offenders, [], 'correct `demos` of these entries in apps/lookbook/src/data/credits.json');
  });

  it('writes every entry in the words the site knows', () => {
    const pages = listDemoPages();
    const offenders = [];
    const ids = new Set();
    for (const {id, title, origin, by, license, demos = [], links = [], image, files, packages} of credits) {
      if (ids.has(id)) offenders.push(`${id}: twice`);
      ids.add(id);
      if (!title) offenders.push(`${id}: no title`);
      if (!['own', 'ai', 'code', 'other'].includes(origin)) offenders.push(`${id}: origin ${origin}`);
      if (origin === 'other' && !by) offenders.push(`${id}: made by others, and "by" does not say who`);
      if (!Object.hasOwn(licenses, license)) offenders.push(`${id}: license ${license}`);
      if (!files && !packages) offenders.push(`${id}: neither files nor packages`);
      if (image && !(image.startsWith('public/') && shipped.includes(image))) offenders.push(`${id}: no image ${image}`);
      for (const demo of demos) if (!pages.includes(demo)) offenders.push(`${id}: no demo ${demo}`);
      for (const {url} of links) if (!url.startsWith('https://')) offenders.push(`${id}: ${url} is no https link`);
    }
    assert.deepEqual(offenders, []);
  });

  it('names every package the app depends on, under the license of its manifest', () => {
    const readJson = (/** @type {string} */ file) => JSON.parse(fs.readFileSync(path.join(lookbookDir, file), 'utf8'));
    const offenders = Object.keys(readJson('package.json').dependencies).flatMap((name) => {
      const entry = [...credits, ...software].find(({packages}) => packages?.includes(name));
      if (!entry) return [`${name}: no entry`];
      const {license} = readJson(`node_modules/${name}/package.json`);
      return entry.license === license ? [] : [`${name}: ${entry.license} in the catalog, ${license} in its manifest`];
    });
    assert.deepEqual(offenders, []);
  });
});
