import {applyEasingInPlace, type EasingSpec} from '../utils/easing.js';

/**
 * The lift of `CameraRig#reframe()`, on a clock of its own: the lift asked for, the blend towards a
 * new one, and the lift shown in the frame.
 * @internal
 */
export interface CameraLift {
  /** The lift where no blend runs; the end of a blend once it is over. */
  lift: number;
  lifting: boolean;
  from: number;
  to: number;
  elapsed: number;
  duration: number;
  /** The lift of the frame, written by `updateLift()`. */
  shown: number;
  /** The time of the step, handed in through a field: a fraction handed to a call that V8 does not inline is boxed. */
  delta: number;
  /** The easing of the blend: the one of the rig. */
  readonly easing: EasingSpec;
}

// the progress of a blend, eased in place: a fraction in a typed array stays as it is, where one
// handed to a call that V8 does not inline, or answered by one, is boxed
const liftProgress = new Float64Array(1);

/** @internal */
export const createLift = (easing: EasingSpec): CameraLift => ({
  lift: 0,
  lifting: false,
  from: 0,
  to: 0,
  elapsed: 0,
  duration: 0,
  shown: 0,
  delta: 0,
  easing,
});

/** Sets the lift at once (`seconds` undefined or 0), or as a blend from the lift shown now. @internal */
export function setLift(lift: CameraLift, value: number, seconds: number | undefined): void {
  if (seconds === undefined || seconds === 0) {
    lift.lifting = false;
    lift.lift = value;
    return;
  }
  updateLift(lift);
  lift.from = lift.shown;
  lift.to = value;
  lift.elapsed = 0;
  lift.duration = seconds;
  lift.lifting = true;
}

/** Advances the clock of a blend by `lift.delta`; ends it once its time is over. @internal */
export function advanceLift(lift: CameraLift): void {
  if (!lift.lifting) return;
  lift.elapsed += lift.delta;
  if (lift.elapsed >= lift.duration) {
    lift.lifting = false;
    lift.lift = lift.to;
  }
}

/** The lift the clock has reached, into `lift.shown`. @internal */
export function updateLift(lift: CameraLift): void {
  if (!lift.lifting) {
    lift.shown = lift.lift;
    return;
  }
  liftProgress[0] = lift.elapsed / lift.duration;
  applyEasingInPlace(lift.easing, liftProgress);
  const e = liftProgress[0]!;
  lift.shown = lift.from * (1 - e) + lift.to * e;
}
