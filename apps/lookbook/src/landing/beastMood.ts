// What the face of the beast does: which lid and which mouth it shows for how long (creatureMood.ts).
import {BOO_SECONDS, type Beat} from './creatureMood.js';

const BLINK: readonly Beat[] = [
  ['lid-half', 0.05],
  ['lid-shut', 0.08],
  ['lid-half', 0.05],
];

/** The lids while it idles: a blink, a double one, and a long look from under a heavy lid. */
export const IDLE_LIDS: readonly Beat[] = [
  ['none', 2.4],
  ...BLINK,
  ['none', 2.9],
  ...BLINK,
  ['none', 0.12],
  ...BLINK,
  ['none', 1.84],
  ['lid-half', 2.3],
  ...BLINK,
  ['none', 2.72],
];

const CHATTER: readonly Beat[] = [
  ['mouth-ooh', 0.09],
  ['none', 0.09],
];

/** The mouth while it idles, as long as the lids: it chatters its teeth, and sticks its tongue out under the heavy lid. */
export const IDLE_MOUTH: readonly Beat[] = [
  ['none', 3.5],
  ...CHATTER,
  ...CHATTER,
  ...CHATTER,
  ...CHATTER,
  ['none', 1.6],
  ['mouth-ooh', 0.08],
  ['mouth-open', 1.1],
  ['mouth-ooh', 0.08],
  ['none', 0.94],
  ['mouth-ooh', 0.06],
  ['mouth-tongue', 2.1],
  ['mouth-ooh', 0.12],
  ['none', 2.7],
];

/** The lids of a boo: shut while it ducks, then wide open. */
export const BOO_LIDS: readonly Beat[] = [
  ['lid-half', 0.06],
  ['lid-shut', 0.3],
  ['none', BOO_SECONDS - 0.36],
];

/** The mouth of a boo: a laugh from the lunge on. */
export const BOO_MOUTH: readonly Beat[] = [
  ['none', 0.36],
  ['mouth-open', 0.07],
  ['mouth-laugh', 0.6],
  ['mouth-open', 0.1],
  ['mouth-laugh', 0.14],
  ['mouth-open', 0.1],
  ['mouth-laugh', 0.14],
  ['mouth-open', 0.1],
  ['mouth-laugh', 0.3],
  ['mouth-ooh', 0.1],
  ['none', BOO_SECONDS - 2.01],
];
