import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {it} from 'node:test';
import {fileURLToPath} from 'node:url';
import {listLookbookDemos} from '../lookbook/lookbookDemos.mjs';
import {libraryExports} from '../shared/libraryExports.mjs';
import {checkCatalog, GUIDE_FILES} from './checkCatalog.mjs';
import {changelogReleases, markdownAnchors} from './markdown.mjs';
import {catalogDir, readCatalog} from './readCatalog.mjs';

// The feature catalog under `packages/twopoint5d/catalog/` held to what it describes: the
// exports of `src/index.ts`, the lookbook demos, the headings of the guides and the changelog.
// The rules are in `checkCatalog.mjs`, how an entry is written in the catalog's README.
const docsDir = fileURLToPath(new URL('../../packages/twopoint5d/docs/', import.meta.url));
const changelogFile = fileURLToPath(new URL('../../packages/twopoint5d/CHANGELOG.md', import.meta.url));

/**
 * The modules whose exports have no entries yet: their exports may stay unclaimed. A module
 * leaves the set with the commit that writes its entries.
 */
const PENDING_MODULES = new Set([
  'controls',
  'display',
  'events',
  'map2d',
  'sprites',
  'stage',
  'stage-art',
  'text',
  'texture',
  'utils',
  'vertex-objects',
]);

it('holds the feature catalog to the library, the lookbook, the guides and the changelog', () => {
  const catalog = readCatalog(catalogDir);
  const guides = new Map(GUIDE_FILES.map((file) => [file, markdownAnchors(fs.readFileSync(path.join(docsDir, file), 'utf8'))]));

  const offences = checkCatalog({
    ...catalog,
    exported: libraryExports(),
    demos: new Set(listLookbookDemos().map(({id}) => id)),
    guides,
    releases: changelogReleases(fs.readFileSync(changelogFile, 'utf8')),
    pendingModules: PENDING_MODULES,
  });

  assert.deepEqual(
    offences,
    [],
    'the catalog disagrees with the library, the lookbook, the guides or the changelog: fix the catalog entry (or plumbing.yaml), not the check — packages/twopoint5d/catalog/README.md says how an entry is written',
  );
});
