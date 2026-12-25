// What the mouth of the gulper does, which has its eye in it: it blinks by biting (creatureMood.ts).
import type {Beat} from './creatureMood.js';

const BITE: readonly Beat[] = [
  ['bite-1', 0.04],
  ['bite-2', 0.04],
  ['bite-3', 0.09],
  ['bite-2', 0.04],
  ['bite-1', 0.04],
];

const CHATTER: readonly Beat[] = [
  ['bite-3', 0.07],
  ['bite-2', 0.07],
];

/** The mouth while it idles: a bite, a double one, a long squint between its teeth, and a chatter. */
export const IDLE_JAWS: readonly Beat[] = [
  ['none', 2.6],
  ...BITE,
  ['none', 2.1],
  ...BITE,
  ['none', 0.14],
  ...BITE,
  ['none', 1.7],
  ['bite-1', 0.1],
  ['bite-2', 1.8],
  ['bite-1', 0.08],
  ['none', 1.1],
  ['bite-1', 0.04],
  ['bite-2', 0.04],
  ...CHATTER,
  ...CHATTER,
  ...CHATTER,
  ...CHATTER,
  ['bite-1', 0.04],
  ['none', 2.2],
];

const SNAP: readonly Beat[] = [
  ['bite-2', 0.04],
  ['bite-3', 0.08],
  ['bite-2', 0.04],
];

/** The mouth of a boo: shut while it ducks, then three snaps, at the nods of the clip (blender_gulper.py). */
export const BOO_JAWS: readonly Beat[] = [
  ['bite-1', 0.04],
  ['bite-2', 0.04],
  ['bite-3', 0.38],
  ['bite-1', 0.04],
  ['none', 0.37],
  ...SNAP,
  ['none', 0.09],
  ...SNAP,
  ['none', 0.09],
  ...SNAP,
  ['none', 0.87],
];
