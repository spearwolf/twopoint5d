// gulper: the monster of the atlas in 2.5D, the eye in a mouth. Its head and its legs are flat (`ink.mjs`), its
// mouth is a sheet of sprites that bites (`face.mjs`), its two tentacles are a skinned model
// (`blender_gulper.py`). README.md documents the files.
import {CYAN} from '../poster/generate.mjs';
import {dyeTo, faceOf, inkOf, modelOf} from '../beast/creature.mjs';
import {CELL, CELLS, COLUMNS, paintFace} from './face.mjs';
import {paintInk} from './ink.mjs';

/**
 * @param {import('../lib/output.mjs').Output} out
 * @param {{skipRender?: boolean}} [opts]
 */
export async function generate(out, opts = {}) {
  const dye = dyeTo(CYAN);
  modelOf(out, 'gulper', opts);
  await inkOf(out, await paintInk(dye));
  await faceOf(out, await paintFace(dye), {cells: CELLS, columns: COLUMNS, size: CELL});
}
