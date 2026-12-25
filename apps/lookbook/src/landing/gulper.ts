// The gulper of the atlas: a painted head on legs of ink, two tentacles in cyan, and an eye in its mouth, which
// blinks by biting (creature.ts). The numbers of its body are those of assets-src/gulper.
import {mountCreature} from './creature.js';
import {BOO_JAWS, IDLE_JAWS} from './gulperMood.js';

// the mouth stands out of the painting by this much, and is drawn in for it as the head is
const OUT = 2.4;
const NEAR = 1 - OUT / 36;

export const mount = mountCreature({
  name: 'gulper',
  still: {width: 16.33, height: 22.79, middle: 10.62},
  // the painting, 1792 × 2352, with 21 pixels more on every side; x = 0 is its pixel 899, y = 0 its pixel 2240
  ink: {width: 18.34, height: 23.94, x: -0.03, y: 10.64},
  hips: 9,
  strands: {y: 15.4, from: 5.8, to: 9.2, sway: 0.42},
  relief: {x: 0.91, y: 13.7, height: OUT, flat: 4.3, end: 9.4},
  face: {
    cell: 8.6 * NEAR,
    eye: {x: 0.65 * NEAR, y: 0.69 * NEAR},
    look: {x: 1.1, y: 0.75},
    layers: [
      // deep in the mouth, behind its teeth
      {shows: 'iris', isEye: true, z: -1.3},
      {idle: IDLE_JAWS, boo: BOO_JAWS, z: 0},
    ],
  },
  booPupil: 1.5,
  shade: [0.12, 0.2, 0.6],
});
