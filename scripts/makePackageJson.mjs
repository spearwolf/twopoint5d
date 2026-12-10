// Exit: 0 when it has written dist/package.json; 1 whenever it fails, whatever the cause.

import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import YAML from 'yaml';
import {describeUnpublishable, findUnpublishableSpecifiers} from './publishNpmPkg/findUnpublishableSpecifiers.mjs';
import {removeDistPathPrefix} from './makePackageJson/removeDistPathPrefix.mjs';
import {resolveDependencies} from './makePackageJson/resolveDependencies.mjs';

const workspaceRoot = path.resolve(fileURLToPath(import.meta.url), '../../');
const projectRoot = path.resolve(process.cwd());

console.log('workspaceRoot:', workspaceRoot);
console.log('projectRoot:', projectRoot);

// every file the manifest is made from is input that can be wrong, and gets a message
// instead of a stack trace
/**
 * @template T
 * @param {string} filePath
 * @param {(text: string) => T} parse
 */
function readInput(filePath, parse) {
  try {
    return parse(fs.readFileSync(filePath, 'utf8'));
  } catch (error) {
    console.error(`makePackageJson: cannot read ${filePath}: ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  }
}

const packageJsonPath = path.resolve(projectRoot, 'package.json');
const inPackageJson = readInput(packageJsonPath, JSON.parse);

const sharedPackageJson = readInput(path.resolve(workspaceRoot, 'package.json'), JSON.parse);
const sharedDependencies = {...(sharedPackageJson.dependencies ?? {}), ...sharedPackageJson.devDependencies};

const pnpmWorkspaceConfig = readInput(path.resolve(workspaceRoot, 'pnpm-workspace.yaml'), YAML.parse);

const packageJsonOverridePath = path.resolve(projectRoot, 'package.override.json');
const packageJsonOverride = fs.existsSync(packageJsonOverridePath) ? readInput(packageJsonOverridePath, JSON.parse) : {};

const outPackageJson = {
  ...inPackageJson,
};

const context = {workspaceRoot, pnpmWorkspaceConfig, sharedDependencies, referencedFrom: inPackageJson.name};

resolveDependencies(outPackageJson.dependencies, context);
resolveDependencies(outPackageJson.devDependencies, context);
resolveDependencies(outPackageJson.peerDependencies, context);
resolveDependencies(outPackageJson.optionalDependencies, context);

for (const [key, value] of Object.entries(packageJsonOverride)) {
  if (value == null) {
    delete outPackageJson[key];
  } else {
    outPackageJson[key] = value;
  }
}

// the paths run through the rewrite only after the override is mixed in: a path the
// override brings would keep its dist/ prefix otherwise
removeDistPathPrefix(outPackageJson);

// a manifest that still names a pnpm protocol, a path on this machine or a `*` nothing resolved
// cannot be installed from npm
const unpublishable = findUnpublishableSpecifiers(outPackageJson);
if (unpublishable.length > 0) {
  for (const entry of unpublishable) {
    console.error(`makePackageJson: cannot publish ${inPackageJson.name}: ${describeUnpublishable(entry)}`);
  }
  process.exit(1);
}

const distDir = path.resolve(projectRoot, 'dist');
const releasePackageJsonPath = path.resolve(distDir, 'package.json');
// the manifest belongs next to the compiled library; a `dist/` holding nothing but a
// manifest would be a package without code, so the script does not create the
// directory itself
if (!fs.existsSync(distDir)) {
  console.error(`makePackageJson: cannot write ${releasePackageJsonPath}: ${distDir} does not exist, compile the package first`);
  process.exit(1);
}
console.log('Write to', releasePackageJsonPath);
try {
  fs.writeFileSync(releasePackageJsonPath, JSON.stringify(outPackageJson, null, 2));
} catch (error) {
  console.error(
    `makePackageJson: cannot write ${releasePackageJsonPath}: ${error instanceof Error ? error.message : String(error)}`,
  );
  process.exit(1);
}
