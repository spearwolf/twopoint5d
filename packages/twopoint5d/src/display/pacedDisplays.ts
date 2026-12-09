// The record of which pacers pace a source — a `Display`, a host of a `StageRenderer` — and what
// each of them drew in the frame it was asked about last. `AdaptiveResolution` reads it to tell a
// frame that drew from one that did not; the verify mode of a `StageDirector` reads whether a
// 'steady' report is pending. This module is not in `public-api.ts`: only `FramePacer`
// reaches it, and through `FramePacerInternals` the classes next to it.

import {unfilledInternal} from '../utils/unfilledInternal.js';
import type {FramePacer} from './FramePacer.js';

// a pacer of any stage type: FramePacer<TStage> is invariant in TStage, and the record does not
// look at the stages
// biome-ignore lint/suspicious/noExplicitAny: see above
type AnyFramePacer = FramePacer<any>;

/**
 * The functions through which this module reads the record a `FramePacer` keeps of its last
 * `shouldDraw()`; they are not part of the public API. `FramePacer` fills them in when its class is
 * defined.
 * @internal
 */
export const FramePacerInternals: {
  /** The `frameNo` the last `shouldDraw()` of `pacer` was asked for; `undefined` before the first. */
  askedFrameNoOf(pacer: AnyFramePacer): number | undefined;
  /** Whether the last `shouldDraw()` of `pacer` answered `true`. */
  drewAskedOf(pacer: AnyFramePacer): boolean;
  /** Whether the `shouldDraw()` before the last one answered `true`. */
  drewBeforeOf(pacer: AnyFramePacer): boolean;
  /** Whether a `'steady'` report of `pacer` waits for its stride: no draw has taken it yet. */
  steadyPendingOf(pacer: AnyFramePacer): boolean;
} = {
  askedFrameNoOf: unfilledInternal('FramePacerInternals.askedFrameNoOf()'),
  drewAskedOf: unfilledInternal('FramePacerInternals.drewAskedOf()'),
  drewBeforeOf: unfilledInternal('FramePacerInternals.drewBeforeOf()'),
  steadyPendingOf: unfilledInternal('FramePacerInternals.steadyPendingOf()'),
};

/** What the pacers of a source did in one frame: no pacer asked, none drew, one drew, one drew after a draw. */
export type PacedFrame = 'unpaced' | 'skipped' | 'drawn' | 'drawn-in-a-row';

// weak: a source nobody holds any more takes its pacers' links with it
const pacersOf = new WeakMap<object, AnyFramePacer[]>();

/**
 * Records that `pacer` paces `source`.
 * @returns the unlink; calling it again does nothing.
 */
export function linkPacer(source: object, pacer: AnyFramePacer): () => void {
  let pacers = pacersOf.get(source);
  if (pacers === undefined) pacersOf.set(source, (pacers = []));
  pacers.push(pacer);

  let linked = true;
  return () => {
    if (!linked) return;
    linked = false;
    const list = pacersOf.get(source);
    if (list === undefined) return;
    const at = list.indexOf(pacer);
    if (at >= 0) list.splice(at, 1);
    if (list.length === 0) pacersOf.delete(source);
  };
}

/**
 * What the pacers linked to `source` did in the frame `frameNo`. Only a pacer whose last
 * `shouldDraw()` was for that frame counts; none → `'unpaced'`. Of those, one that drew right
 * after a draw makes `'drawn-in-a-row'`, else one that drew makes `'drawn'`, else `'skipped'`.
 * Allocates nothing.
 */
export function pacedFrameOf(source: object, frameNo: number): PacedFrame {
  const pacers = pacersOf.get(source);
  if (pacers === undefined) return 'unpaced';

  let result: PacedFrame = 'unpaced';
  for (let i = 0; i < pacers.length; i++) {
    const pacer = pacers[i] as AnyFramePacer;
    if (FramePacerInternals.askedFrameNoOf(pacer) !== frameNo) continue;
    if (!FramePacerInternals.drewAskedOf(pacer)) {
      if (result === 'unpaced') result = 'skipped';
    } else if (FramePacerInternals.drewBeforeOf(pacer)) {
      return 'drawn-in-a-row';
    } else {
      result = 'drawn';
    }
  }
  return result;
}
