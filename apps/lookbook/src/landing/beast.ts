// The beast of the landing page and the 404: a body of nothing but ink, claws and tentacles in magenta, and a face
// on it (creature.ts). The numbers of its body are those of assets-src/beast.
import {BOO_LIDS, BOO_MOUTH, IDLE_LIDS, IDLE_MOUTH} from './beastMood.js';
import {mountCreature} from './creature.js';

export const mount = mountCreature({
  name: 'beast',
  still: {width: 15.42, height: 23.23, middle: 9.29},
  // the painting, 1792 × 2352, with 21 pixels more on every side; x = 0 is its pixel 895, y = 0 its pixel 2140
  ink: {width: 18.34, height: 23.94, x: 0.01, y: 9.64},
  hips: 9.5,
  strands: {y: 15.6, from: 4, to: 9, sway: 0.5},
  face: {
    cell: 4.44,
    eye: {x: 0, y: 0.355},
    look: {x: 0.4, y: 0.32},
    layers: [
      {shows: 'face', z: 0.1},
      {shows: 'pupil', isEye: true, z: 0.4},
      {idle: IDLE_LIDS, boo: BOO_LIDS, z: 0.2},
      {idle: IDLE_MOUTH, boo: BOO_MOUTH, z: 0.2},
    ],
  },
  booPupil: 0.5,
  shade: [0.42, 0.1, 0.62],
});
