// A bundler leaves a module of the library out of a bundle that uses none of its exports, unless
// `sideEffects` in packages/twopoint5d/package.json names the module, and every statement the
// module runs as it loads goes with it. `TextureResource.ts` hands the base of the texture
// resources the classes of its shapes that way: left out, it leaves `TextureResource.fromImage()`
// throwing in a bundled app, while the specs, which load the sources unbundled, stay green.
// This spec holds `sideEffects` to the modules that run such a statement — one at the top level
// of the module, outside any declaration — both ways: every such module is named, and no entry
// reaches a module without such a statement. Code inside a declaration (a class with its
// `static {}` blocks, a function, the initializer of a constant) is kept and left out together
// with the name it declares, and does not count.
// A namespace is such a declaration, and an ambient module (`declare module`, `declare global`)
// runs nothing; an import of a module alone (`import './x.js'`) runs that module, and counts.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {describe, it} from 'node:test';
import ts from '@typescript/typescript6';

const libraryRoot = path.resolve(import.meta.dirname, '../../packages/twopoint5d');
const srcDir = path.join(libraryRoot, 'src');

// the modules `pnpm build` compiles, read from its config: specs, benches and src/testing/ stay out
const buildConfig = ts.getParsedCommandLineOfConfigFile(path.join(libraryRoot, 'tsconfig.build.json'), undefined, {
  ...ts.sys,
  onUnRecoverableConfigFileDiagnostic: (diagnostic) => {
    throw new Error(ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n'));
  },
});
if (buildConfig === undefined || buildConfig.errors.length > 0) {
  const reasons = buildConfig?.errors.map((error) => ts.flattenDiagnosticMessageText(error.messageText, '\n'));
  throw new Error(`cannot read packages/twopoint5d/tsconfig.build.json: ${reasons?.join('; ')}`);
}

const DECLARATIONS = new Set([
  ts.SyntaxKind.ImportDeclaration,
  ts.SyntaxKind.ImportEqualsDeclaration,
  ts.SyntaxKind.ExportDeclaration,
  ts.SyntaxKind.FunctionDeclaration,
  ts.SyntaxKind.ClassDeclaration,
  ts.SyntaxKind.VariableStatement,
  ts.SyntaxKind.InterfaceDeclaration,
  ts.SyntaxKind.TypeAliasDeclaration,
  ts.SyntaxKind.EnumDeclaration,
  ts.SyntaxKind.EmptyStatement,
  ts.SyntaxKind.ModuleDeclaration,
]);

/**
 * Whether `statement`, at the top level of its module, runs as the module loads: an import of a
 * module alone (`import './x.js'`) runs that module; a declaration — a namespace and an ambient
 * module among them — is kept and left out with the name it declares.
 * @param {ts.Statement} statement
 * @returns {boolean}
 */
const runsAsItLoads = (statement) =>
  ts.isImportDeclaration(statement) ? statement.importClause === undefined : !DECLARATIONS.has(statement.kind);

// each module below src/, with the lines of the statements it runs as it loads
const modules = buildConfig.fileNames
  .filter((file) => !file.endsWith('.d.ts'))
  .map((file) => {
    const source = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
    const lines = source.statements
      .filter(runsAsItLoads)
      .map((statement) => source.getLineAndCharacterOfPosition(statement.getStart(source)).line + 1);
    return {module: path.relative(srcDir, file), lines};
  });
const loadingModules = modules.filter(({lines}) => lines.length > 0);

/**
 * @param {unknown} value
 * @returns {value is string[]}
 */
const isPatternList = (value) => Array.isArray(value) && value.every((entry) => typeof entry === 'string');

/** @type {{sideEffects?: unknown}} */
const manifest = JSON.parse(fs.readFileSync(path.join(libraryRoot, 'package.json'), 'utf8'));
// false says that no module runs anything as it loads; true or a missing field would keep every
// module of the library in every bundle that reaches it
if (manifest.sideEffects !== false && !isPatternList(manifest.sideEffects)) {
  throw new Error(
    'sideEffects of packages/twopoint5d/package.json must be false or a list of glob patterns, ' +
      `got ${JSON.stringify(manifest.sideEffects)}`,
  );
}
const entries = isPatternList(manifest.sideEffects) ? manifest.sideEffects : [];

// `pnpm build` writes src/<path>.ts to dist/lib/<path>.js, and the package goes to npm from within
// dist/: a bundler matches an entry against dist/lib/<path>.js in the workspace and against
// lib/<path>.js in an installed copy. An entry names a module only where it matches both, and
// reaches it, keeping it in bundles, where it matches either. An entry without a slash matches the
// file name in any directory, as bundlers read it.
/**
 * @param {string} entry
 * @param {string} module path below src/
 * @returns {boolean[]} whether the entry matches in the workspace and in an installed copy
 */
const matchesPerLayout = (entry, module) => {
  const pattern = entry.includes('/') ? entry : `**/${entry}`;
  const compiled = module.replace(/\.ts$/, '.js');
  return [`dist/lib/${compiled}`, `lib/${compiled}`].map((file) => path.posix.matchesGlob(file, pattern));
};

/**
 * @param {string} entry
 * @param {string} module path below src/
 */
const names = (entry, module) => matchesPerLayout(entry, module).every(Boolean);

/**
 * @param {string} entry
 * @param {string} module path below src/
 */
const reaches = (entry, module) => matchesPerLayout(entry, module).some(Boolean);

describe('sideEffects of the library', () => {
  it('names every module that runs a statement as it loads', () => {
    const missing = loadingModules
      .filter(({module}) => !entries.some((entry) => names(entry, module)))
      .map(({module, lines}) => `${module}:${lines.join(',')}`);
    assert.deepEqual(
      missing,
      [],
      'modules that run a statement at their top level, outside any declaration, and that sideEffects of ' +
        `packages/twopoint5d/package.json does not name: ${missing.join(' ')}. A bundler leaves such a module ` +
        'out where a bundle uses none of its exports, and the statement with it. Add "**/<directory>/<module>.js" ' +
        "for each — or, where the statement only sets up a class of its module, move it into the class's static {} block",
    );
  });

  it('names nothing but modules that run a statement as they load', () => {
    const wrong = entries.flatMap((entry) => {
      const reasons = [];
      if (!loadingModules.some(({module}) => names(entry, module))) {
        reasons.push(`"${entry}" names no module running a statement as it loads`);
      }
      const others = modules.filter(({module, lines}) => lines.length === 0 && reaches(entry, module));
      if (others.length > 0) {
        reasons.push(`"${entry}" matches modules running none: ${others.map(({module}) => module).join(' ')}`);
      }
      return reasons;
    });
    assert.deepEqual(
      wrong,
      [],
      'entries of sideEffects in packages/twopoint5d/package.json that name no module running a statement as it ' +
        'loads, under dist/lib/ (the workspace) and lib/ (the published package) alike, or that match a module ' +
        `running none under either, which keeps it in bundles for nothing: ${wrong.join('; ')}`,
    );
  });
});

describe('which statement runs as its module loads', () => {
  const firstStatement = (/** @type {string} */ code) =>
    ts.createSourceFile('snippet.ts', code, ts.ScriptTarget.Latest, true).statements[0];

  /** @param {string} code */
  const runs = (code) => {
    const statement = firstStatement(code);
    assert.ok(statement);
    return runsAsItLoads(statement);
  };

  it('an import of a module alone runs that module', () => {
    assert.equal(runs("import './x.js';"), true);
  });

  it('a statement outside any declaration runs', () => {
    assert.equal(runs('setUp({});'), true);
  });

  it('an ambient module, a global augmentation and a namespace are declarations', () => {
    for (const code of ["declare module 'x' {}", 'declare global {}', 'namespace N { export const a = 1; }']) {
      assert.equal(runs(code), false, code);
    }
  });

  it('an import that names something, and an import of types, run nothing of their own', () => {
    for (const code of ["import {a} from './a.js';", "import type {T} from './t.js';"]) {
      assert.equal(runs(code), false, code);
    }
  });
});
