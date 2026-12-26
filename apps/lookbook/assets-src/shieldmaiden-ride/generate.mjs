// shieldmaiden-ride: a prairie, what grows and stands on it, and who rides over it. Each part has a generator of its
// own, which also runs by itself: the trees, the things people left, the unicorn, the shieldmaiden and the painted
// billboards. README.md documents the files.
import {generateBillboards} from './billboards.mjs';
import {generateMaiden} from './maiden.mjs';
import {generateProps} from './props.mjs';
import {generateTrees} from './trees.mjs';
import {generateUnicorn} from './unicorn.mjs';

/** @typedef {import('../lib/output.mjs').Output} Output */

/** @param {Output} out @param {{skipRender?: boolean}} [opts] */
export async function generate(out, opts = {}) {
  await generateBillboards(out);
  await generateTrees(out, opts);
  await generateProps(out, opts);
  await generateUnicorn(out, opts);
  await generateMaiden(out, opts);
}
