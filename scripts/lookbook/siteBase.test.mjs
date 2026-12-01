import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {describe, it} from 'node:test';
import {fileURLToPath} from 'node:url';
import {SITE_ORIGIN} from '../agentPackage/siteOrigin.mjs';
import {demosDir} from './lookbookDemos.mjs';

// The lookbook app is the site: Astro serves it from the root, and the lookbook itself lives
// below /lookbook/, so its demo URLs are the ones it had while `base` was /lookbook. Neither
// the build nor `astro check` notices a page that moved one level too deep or a path written
// out by hand, which keeps working in the dev server of one base and breaks under another.
const lookbookDir = fileURLToPath(new URL('../../apps/lookbook/', import.meta.url));
const srcDir = path.join(lookbookDir, 'src');
const config = fs.readFileSync(path.join(lookbookDir, 'astro.config.mjs'), 'utf8');

/**
 * @param {string} dir
 * @param {RegExp} [names] the file names to keep
 * @returns {string[]} the `.astro` and `.ts` files below it — or those `names` matches —, specs left out
 */
const sourceFiles = (dir, names = /\.(astro|ts)$/) =>
  fs.readdirSync(dir, {withFileTypes: true}).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(full, names);
    if (entry.name.endsWith('.spec.ts')) return [];
    return names.test(entry.name) ? [full] : [];
  });

/** @param {string} source @returns {boolean} whether it reads BASE_URL from import.meta.env, however it spells that */
const readsEnvBaseUrl = (source) =>
  source.includes('import.meta.env.BASE_URL') ||
  /\{[^}]*\bBASE_URL\b[^}]*\}\s*=\s*import\.meta\.env\b/.test(source) ||
  /import\.meta\.env\[\s*['"`]BASE_URL['"`]\s*\]/.test(source);

describe('the BASE_URL matcher', () => {
  it('flags a property read, a destructuring and a bracket read of import.meta.env', () => {
    assert.ok(readsEnvBaseUrl('const base = import.meta.env.BASE_URL'));
    assert.ok(readsEnvBaseUrl('const {BASE_URL} = import.meta.env'));
    assert.ok(readsEnvBaseUrl("import.meta.env['BASE_URL']"));
  });

  it('leaves a local BASE_URL alone', () => {
    assert.ok(!readsEnvBaseUrl("const BASE_URL = assetsUrl('x/')"));
  });
});

describe('the base of the lookbook site', () => {
  it('serves the site from the root', () => {
    assert.match(config, /^\s*base:\s*'\/',?\s*$/m);
  });

  it('the site origin of the config is the origin the package links', () => {
    assert.match(config, new RegExp(`^\\s*site:\\s*'${SITE_ORIGIN.replace(/[.]/g, '\\.')}',?\\s*$`, 'm'));
  });

  it('serves the landing page at the root', () => {
    assert.doesNotMatch(config, /redirects:/);
    assert.ok(fs.existsSync(path.join(srcDir, 'pages/index.astro')), 'pages/index.astro is missing');
  });

  it('loads no font from a third-party host', () => {
    // a German site that embeds Google Fonts from Google's servers hands the visitor's IP
    // address to a third party without consent; the faces are self-hosted through @fontsource
    for (const file of sourceFiles(srcDir, /\.(astro|ts|css)$/)) {
      assert.doesNotMatch(fs.readFileSync(file, 'utf8'), /fonts\.(googleapis|gstatic)\.com/, file);
    }
  });

  it('keeps the explorer and the demo pages below pages/lookbook/', () => {
    assert.ok(fs.existsSync(path.join(srcDir, 'pages/lookbook/index.astro')), 'pages/lookbook/index.astro is missing');
    assert.ok(!fs.existsSync(path.join(srcDir, 'pages/demos')), 'pages/demos/ is still there');
    assert.ok(
      demosDir.endsWith(`${path.sep}src${path.sep}pages${path.sep}lookbook${path.sep}demos${path.sep}`),
      `demosDir is ${demosDir}`,
    );
  });

  it('builds every URL of the lookbook through makeUrl.ts', () => {
    const makeUrlFile = path.join(srcDir, 'demos/utils/makeUrl.ts');
    const offenders = [];
    for (const file of sourceFiles(srcDir)) {
      if (file === makeUrlFile) continue;
      const source = fs.readFileSync(file, 'utf8');
      const rel = path.relative(srcDir, file);
      if (readsEnvBaseUrl(source)) offenders.push(`${rel}: import.meta.env.BASE_URL`);
      if (/['"`]\/lookbook\b/.test(source)) offenders.push(`${rel}: a /lookbook path written out`);
    }
    assert.deepEqual(offenders, [], 'build these URLs with makeUrl() or lookbookUrl from demos/utils/makeUrl.ts');
  });

  it('writes no /lookbook path into the JSON files under public/', () => {
    // a texture catalog names its images relative to its own URL, and the TextureStore
    // resolves them there; a path from the root still pointing below /lookbook 404s
    /** @param {string} dir @returns {string[]} */
    const jsonFiles = (dir) =>
      fs.readdirSync(dir, {withFileTypes: true}).flatMap((entry) => {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) return jsonFiles(full);
        return entry.name.endsWith('.json') ? [full] : [];
      });
    const publicDir = path.join(lookbookDir, 'public');
    const offenders = jsonFiles(publicDir)
      .filter((file) => /"\/lookbook\b/.test(fs.readFileSync(file, 'utf8')))
      .map((file) => path.relative(publicDir, file));
    assert.deepEqual(offenders, [], 'name the files relative to the JSON file instead');
  });
});
