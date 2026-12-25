// beast: the monster of the landing page and the 404 in 2.5D. Its body of ink is flat (`ink.mjs`), its face a
// sheet of sprites (`face.mjs`), its arms and tentacles are a skinned model (`blender_beast.py`). README.md
// documents the files.
import {MAGENTA} from '../poster/generate.mjs';
import {dyeTo, faceOf, inkOf, modelOf} from './creature.mjs';
import {CELL, CELLS, COLUMNS, paintFace} from './face.mjs';
import {paintInk} from './ink.mjs';

/**
 * @param {import('../lib/output.mjs').Output} out
 * @param {{skipRender?: boolean}} [opts]
 */
export async function generate(out, opts = {}) {
  const dye = dyeTo(MAGENTA);
  modelOf(out, 'beast', opts);
  await inkOf(out, await paintInk());
  await faceOf(out, await paintFace(dye), {cells: CELLS, columns: COLUMNS, size: CELL});
}
