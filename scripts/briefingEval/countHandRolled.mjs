#!/usr/bin/env node
// The mechanical count of the briefing eval: per consumer directory, the lines of `src/` and
// `index.html` that match a `handRolled` pattern of the catalog, and how many they are.
//
//   node scripts/briefingEval/countHandRolled.mjs <consumer-dir>…
//
// Exit 0 with or without hits; 2 when no directory is given or one does not exist.
import fs from 'node:fs';
import path from 'node:path';
import {readCatalog} from '../catalog/readCatalog.mjs';
import {findHandRolled, patternsOf} from './findHandRolled.mjs';

const EXTENSIONS = ['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.html'];
const SKIPPED_DIRS = new Set(['node_modules', 'dist']);

/** @param {string} dir @param {string[]} files the source files below `dir`, appended */
function walk(dir, files) {
  for (const item of fs.readdirSync(dir, {withFileTypes: true})) {
    const full = path.join(dir, item.name);
    if (item.isDirectory()) {
      if (!SKIPPED_DIRS.has(item.name) && !item.name.startsWith('.')) walk(full, files);
    } else if (item.isFile() && EXTENSIONS.includes(path.extname(item.name))) files.push(full);
  }
}

const dirs = process.argv.slice(2);
if (dirs.length === 0) {
  console.error('countHandRolled: give the consumer directories to count');
  process.exit(2);
}
const patterns = patternsOf(readCatalog().entries);
for (const dir of dirs) {
  if (!fs.existsSync(dir)) {
    console.error(`countHandRolled: ${dir} does not exist`);
    process.exit(2);
  }
  /** @type {string[]} */
  const files = [];
  if (fs.existsSync(path.join(dir, 'src'))) walk(path.join(dir, 'src'), files);
  if (fs.existsSync(path.join(dir, 'index.html'))) files.push(path.join(dir, 'index.html'));
  const sources = files.map((file) => ({
    file: path.relative(dir, file).split(path.sep).join('/'),
    text: fs.readFileSync(file, 'utf8'),
  }));
  const hits = findHandRolled(sources, patterns);
  for (const {file, line, endLine, says, title, entry} of hits) {
    console.log(`${dir}/${file}:${endLine > line ? `${line}-${endLine}` : line}  ${says} → ${title} (catalog/${entry})`);
  }
  const hitFiles = new Set(hits.map(({file}) => file)).size;
  console.log(`${dir}: ${hits.length} ${hits.length === 1 ? 'hint' : 'hints'} in ${hitFiles} of ${files.length} files`);
}
