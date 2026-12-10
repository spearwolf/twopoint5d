// Exit: 0 when the agent package is in dist/; 1 whenever it fails, whatever the cause.

import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {writeAgentPackage} from './agentPackage/writeAgentPackage.mjs';

const repoRoot = path.resolve(fileURLToPath(import.meta.url), '../../');
const projectRoot = path.resolve(process.cwd());
const packageRoot = path.resolve(projectRoot, 'dist');

try {
  const manifestPath = path.resolve(packageRoot, 'package.json');
  if (!fs.existsSync(manifestPath)) {
    throw new Error(`${manifestPath} does not exist, run makePackageJson first`);
  }
  const {version} = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  if (typeof version !== 'string' || version === '') throw new Error(`${manifestPath} has no version`);

  const written = writeAgentPackage({repoRoot, projectRoot, packageRoot, version});
  console.log(`makeAgentPackage: wrote ${written.length} files into ${packageRoot}`);
} catch (error) {
  console.error(`makeAgentPackage: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}
