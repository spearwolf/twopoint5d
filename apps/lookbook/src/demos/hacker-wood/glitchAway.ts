import {MathUtils} from 'three/webgpu';

/** the seconds a run takes: it glitches out, stays gone, and glitches in again at its new place */
export const GLITCH = {out: 0.5, gone: 0.15, in: 0.5} as const;

/** the seconds into a run at which its tree moves, and at which the run ends */
const MOVE_AT = GLITCH.out + GLITCH.gone;
const END_AT = GLITCH.out + GLITCH.gone + GLITCH.in;

/** what a run reads and writes of a tree: a handle of the wood's field, or a plain object in a spec */
export interface Glitchable {
  glitch: number;
  yaw: number;
  setPosition(x: number, y: number, z: number): void;
  readonly alive: boolean;
  readonly x: number;
  readonly z: number;
}

interface Run<H> {
  readonly handle: H;
  readonly startedAt: number;
  moved: boolean;
}

/**
 * The trees a click glitched away: each run takes its tree's `glitch` from 0 to 1 over 0.5 s (eased), keeps it
 * gone 0.15 s, moves it to the place `placeFor` answers — or leaves it where it stood when there is none — and
 * takes it back from 1 to 0 over 0.5 s. The handle stays the same throughout.
 */
export class GlitchAway<H extends Glitchable> {
  readonly #runs: Run<H>[] = [];

  /** how many trees are glitching now */
  get running(): number {
    return this.#runs.length;
  }

  /** Starts a run of `handle` at `now` (seconds) and answers `true`; `false`, starting nothing, while that handle runs. */
  start(handle: H, now: number): boolean {
    if (this.#runs.some((run) => run.handle === handle)) return false;
    this.#runs.push({handle, startedAt: now, moved: false});
    return true;
  }

  /**
   * Writes the `glitch` of every run at `now` (seconds), before the field's `update()`. A run asks `placeFor` once,
   * the moment its tree has been gone 0.15 s; a frame however long still ends a run whole and moved. A handle freed
   * meanwhile is dropped without a write.
   */
  update(now: number, placeFor: (handle: H) => {x: number; z: number; yaw: number} | undefined): void {
    const runs = this.#runs;
    for (let i = runs.length - 1; i >= 0; i--) {
      const run = runs[i]!;
      const {handle} = run;
      if (!handle.alive) {
        runs.splice(i, 1);
        continue;
      }
      const t = now - run.startedAt;
      if (t >= MOVE_AT && !run.moved) {
        run.moved = true;
        const place = placeFor(handle);
        if (place !== undefined) {
          handle.setPosition(place.x, 0, place.z);
          handle.yaw = place.yaw;
        }
      }
      if (t < MOVE_AT) {
        handle.glitch = MathUtils.smoothstep(t, 0, GLITCH.out);
      } else if (t < END_AT) {
        handle.glitch = 1 - MathUtils.smoothstep(t, MOVE_AT, END_AT);
      } else {
        handle.glitch = 0;
        runs.splice(i, 1);
      }
    }
  }
}
