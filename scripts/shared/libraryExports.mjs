import path from 'node:path';
import {fileURLToPath} from 'node:url';
import ts from '@typescript/typescript6';

// One list of what `packages/twopoint5d/src/index.ts` publishes, shared by the checks that
// hold a document or a metadata file to the library's exports. The sources are read and
// not `dist`, so a check runs without a build, and type-only exports such as `VO` count as
// well. Each export carries the module that declares it — the first path segment below
// `src/` — resolved through the re-exports, so `OnDisplayResize` belongs to `events`
// although `display` is where a reader meets it.
const srcDir = fileURLToPath(new URL('../../packages/twopoint5d/src/', import.meta.url));
const defaultEntry = path.join(srcDir, 'index.ts');

/**
 * @param {string} [entry] absolute path of the entry file
 * @returns {{name: string, module: string}[]} one item per exported name, sorted by name
 */
export function libraryExports(entry = defaultEntry) {
  const program = ts.createProgram([entry], {
    target: ts.ScriptTarget.ESNext,
    module: ts.ModuleKind.NodeNext,
    moduleResolution: ts.ModuleResolutionKind.NodeNext,
    skipLibCheck: true,
    strict: true,
  });
  const checker = program.getTypeChecker();
  const entrySymbol = /** @type {ts.Symbol} */ (
    checker.getSymbolAtLocation(/** @type {ts.SourceFile} */ (program.getSourceFile(entry)))
  );

  /** @type {Map<string, string>} */
  const byName = new Map();
  for (const exported of checker.getExportsOfModule(entrySymbol)) {
    const symbol = exported.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(exported) : exported;
    const file = symbol.declarations?.[0]?.getSourceFile().fileName ?? '';
    const relative = path.relative(srcDir, file);
    const module = relative.startsWith('..') ? '' : (relative.split(path.sep)[0] ?? '').replace(/\.ts$/, '');
    byName.set(exported.getName(), module);
  }

  return [...byName].map(([name, module]) => ({name, module})).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
}
