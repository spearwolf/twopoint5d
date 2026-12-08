import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {test} from 'node:test';
import ts from '@typescript/typescript6';
import {findUndeclaredImports} from '../checkPeerDependenciesOnly/findUndeclaredImports.mjs';

const SHIPPED = ['twopoint5d.mjs', 'handRolledCheck.mjs'];

test("the command shipped in the package's bin/ imports nothing but Node's built-ins and its own module: a project that runs it installs nothing for it", () => {
  const files = SHIPPED.map((file) => ({file, text: fs.readFileSync(path.join(import.meta.dirname, file), 'utf8')}));
  const packages = findUndeclaredImports(files, undefined).filter(({specifier}) => !specifier.startsWith('node:'));
  assert.deepEqual(packages, []);

  // findUndeclaredImports passes over relative specifiers; each one has to land on a shipped file
  const elsewhere = files.flatMap(({file, text}) =>
    ts
      .preProcessFile(text, true, true)
      .importedFiles.map(({fileName}) => fileName)
      .filter((specifier) => specifier.startsWith('.'))
      .filter((specifier) => !SHIPPED.includes(path.posix.normalize(specifier)))
      .map((specifier) => ({file, specifier})),
  );
  assert.deepEqual(elsewhere, []);
});
