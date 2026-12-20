import {assertFinite} from '../../utils/assertFinite.js';
import {describeValue} from '../../utils/describeValue.js';

/** `[breeze, storm]`, in the units of the uniform it feeds. */
export type WindRange = readonly [breeze: number, storm: number];

export interface WindOptions {
  /** Metres at the top of the layer → `waveAmplitude`; default `[0.2, 1.4]`, the trees of a wood. */
  readonly amplitude?: WindRange;
  /** Waves per metre over the ground → `waveFrequency`; default `[0.05, 0.12]`. */
  readonly frequency?: WindRange;
  /** Waves per second → `waveSpeed`; default `[0.15, 0.6]`. */
  readonly speed?: WindRange;
}

export interface WindValues {
  /** → `waveAmplitude` */
  amplitude: number;
  /** → `waveFrequency` */
  frequency: number;
  /** → `waveSpeed` */
  speed: number;
  /** The clamped input, 0 … 1: the curve of amplitude, frequency and speed. */
  strength: number;
  /** `strength²`: the curve a rate takes that rises faster than the wave, the leaves of a gale. */
  eased: number;
}

const DEFAULTS = {
  amplitude: [0.2, 1.4],
  frequency: [0.05, 0.12],
  speed: [0.15, 0.6],
} as const satisfies Required<WindOptions>;

type WindKey = keyof typeof DEFAULTS;
const KEYS: readonly string[] = Object.keys(DEFAULTS);
const KNOWN = KEYS.map((key) => describeValue(key));

function readRange(options: WindOptions, key: WindKey): WindRange {
  const range: unknown = options[key];
  if (range === undefined) return DEFAULTS[key];
  if (!Array.isArray(range) || range.length !== 2) {
    throw new TypeError(`windAt(): ${key} must be a pair [breeze, storm] of numbers, got ${describeValue(range)}`);
  }
  return [assertFinite(range[0], 'windAt()', `${key}[0]`), assertFinite(range[1], 'windAt()', `${key}[1]`)];
}

function blend(options: WindOptions, key: WindKey, t: number): number {
  const [breeze, storm] = readRange(options, key);
  return breeze * (1 - t) + storm * t;
}

/**
 * Turns one strength, from 0 (a breeze) to 1 (a storm), into the uniforms of `wave()` for one layer:
 *
 * ```text
 * value  = breeze · (1 − t) + storm · t      for amplitude, frequency and speed
 * eased  = t²
 * ```
 *
 * `t` is the strength clamped to 0 … 1, so the ends are the given numbers to the last bit. Write the
 * result with `setUniform('waveAmplitude', …)` and its two siblings `waveFrequency` and `waveSpeed`;
 * `strength` and `eased` are for values of the page's own. A range left out takes its default, the
 * trees of a wood — `{amplitude: [0.08, 0.5]}` alone gives grass its own bend in the wave of the wood.
 * Any finite pair is a range: an equal pair is a constant, to rounding, a storm below the breeze falls with the
 * strength, a negative speed runs the wave the other way.
 *
 * Answers a fresh object per call, no state: meant for a slider or a gust per frame, not for a loop
 * over sprites.
 *
 * @throws a `RangeError` for a strength or a range end that is no finite number
 * @throws a `TypeError` for options that are no object, a key other than `amplitude`, `frequency` and
 * `speed`, and a range that is no array of two
 */
export function windAt(strength: number, options?: WindOptions): WindValues {
  const t = Math.min(Math.max(assertFinite(strength, 'windAt()', 'strength'), 0), 1);
  const opts = options === undefined ? {} : options;
  if (opts === null || typeof opts !== 'object') {
    throw new TypeError(`windAt(): options must be an object, got ${describeValue(options)}`);
  }
  for (const key of Object.keys(opts)) {
    if (!KEYS.includes(key)) {
      throw new TypeError(
        `windAt(): unknown option ${describeValue(key)} — the options are ${KNOWN.slice(0, -1).join(', ')} and ${KNOWN[KNOWN.length - 1]}`,
      );
    }
  }
  return {
    amplitude: blend(opts, 'amplitude', t),
    frequency: blend(opts, 'frequency', t),
    speed: blend(opts, 'speed', t),
    strength: t,
    eased: t * t,
  };
}
