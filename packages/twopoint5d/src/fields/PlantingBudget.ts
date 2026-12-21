import {assertFiniteAtLeast} from '../utils/assertFiniteAtLeast.js';
import {assertPositiveFinite} from '../utils/assertPositiveFinite.js';
import {throwCollected} from '../utils/throwCollected.js';
import {unfilledInternal} from '../utils/unfilledInternal.js';

const NEW = 'new PlantingBudget()';
const MS = 'PlantingBudget#ms';
const UPDATE = 'PlantingBudget#update()';

/**
 * @internal What a {@link PlantingBudget} drives: the work of one factory in a frame.
 */
export interface PlantingWork {
  /**
   * Advances the dissolves of the factory by `seconds`, freeing the squares whose objects are gone;
   * answers `errors` with what failed added, a list made where none was handed in.
   */
  advance(seconds: number, errors: unknown[] | undefined): unknown[] | undefined;
  /**
   * Plants until `performance.now()` reaches `deadline`, checked before each step; answers `errors`
   * with what failed added, a list made where none was handed in.
   */
  plant(deadline: number, errors: unknown[] | undefined): unknown[] | undefined;
  /** Whether the factory holds no square handed in and not planted, and no dissolve running. */
  settled(): boolean;
}

/**
 * The work a {@link PlantingBudget} shares out, filled in by its `static` block. Not part of the public API.
 * @internal
 */
export const PlantingBudgetInternals: {
  /** Adds `work` behind the work that joined before. */
  join(budget: PlantingBudget, work: PlantingWork): void;
  /** Takes `work` out; does nothing for work that did not join. */
  leave(budget: PlantingBudget, work: PlantingWork): void;
} = {
  join: unfilledInternal('PlantingBudgetInternals.join()'),
  leave: unfilledInternal('PlantingBudgetInternals.leave()'),
};

/**
 * The milliseconds of a frame that the `FieldSquares` handed this budget share to plant their
 * squares. Call {@link update} once per frame, after `map.update()` and before the fields'
 * `update()`. It holds no resource and has no `dispose()`.
 */
export class PlantingBudget {
  #ms: number;

  // the work of each factory, in the order it joined, and the one that goes first in the next frame
  readonly #works: PlantingWork[] = [];
  #first = 0;
  // the copy of #works a frame loops over, its first #frameCount entries, refilled each frame so that
  // update() allocates nothing: its length stays, since setting it to 0 would drop the backing store,
  // and its entries are cleared after the frame, so it holds no factory between frames
  readonly #frameWorks: (PlantingWork | undefined)[] = [];
  // how many entries of #frameWorks a running update() loops over, 0 between frames
  #frameCount = 0;

  static {
    PlantingBudgetInternals.join = (budget, work) => {
      budget.#works.push(work);
    };
    PlantingBudgetInternals.leave = (budget, work) => {
      const works = budget.#works;
      const index = works.indexOf(work);
      if (index === -1) return;
      works.splice(index, 1);
      // the work that was to go first keeps its turn
      if (index < budget.#first) budget.#first--;
      if (budget.#first >= works.length) budget.#first = 0;
    };
  }

  /**
   * @param ms 3 by default
   * @throws a `RangeError` for an `ms` that is no finite number above 0
   */
  constructor(ms = 3) {
    this.#ms = assertPositiveFinite(ms, NEW, 'ms');
  }

  /**
   * The milliseconds a frame's planting may take, past which it works one step at most. May be set
   * between frames — a page plants faster behind a loading screen and slower once the field stands —;
   * the next {@link update} reads it.
   *
   * @throws a `RangeError` for a value that is no finite number above 0; `ms` keeps its value then
   */
  get ms(): number {
    return this.#ms;
  }

  set ms(value: number) {
    this.#ms = assertPositiveFinite(value, MS, 'ms');
  }

  /**
   * Whether the field stands: no factory that shares the budget holds a square handed in and not
   * planted — pending, its places waiting, its job running —, nor a running dissolve, a grow-in or a
   * replant. A square whose places failed counts as settled, and a disposed factory has left the
   * budget. Read it after {@link update}; it is `true` for a budget without factories.
   */
  get settled(): boolean {
    for (const work of this.#works) if (!work.settled()) return false;
    return true;
  }

  /**
   * Advances the dissolves of each factory that shares the budget by `seconds` — the grow-ins and
   * the replants, outside the budget's milliseconds —, then opens {@link ms} for this frame and lets
   * each factory plant its pending squares, nearest first, one step at a time — one call of its
   * function of places, one step of its `Scatter`'s job, or one square planted —, as long as
   * `performance.now()` lies before the deadline: no frame works past it by more than one step. The
   * factories take turns going first, one further each frame, in the order they joined.
   *
   * @param seconds the time since the last frame
   * @throws a `RangeError` for `seconds` that are no finite number of 0 or more, before anything is
   *   planted; what a factory's work threw — its function of places, a step of its `Scatter`, a
   *   refusal of its places or of the field's `plant()`, an `init`, an `onFree` of a square freed
   *   after its replant —, once the frame's other work is done. Several as an `AggregateError`
   */
  update(seconds: number): void {
    assertFiniteAtLeast(seconds, UPDATE, 'seconds', 0);
    if (this.#works.length === 0) return;
    // a copy: an init or an onFree may dispose a factory, which leaves the list in the middle of the loop;
    // an update() called from inside a running one takes a copy of its own, the frame's being in use
    const count = this.#works.length;
    const nested = this.#frameCount > 0;
    const works = nested ? this.#works.slice() : this.#frameWorks;
    if (!nested) {
      for (let i = 0; i < count; i++) works[i] = this.#works[i];
      this.#frameCount = count;
    }
    let errors: unknown[] | undefined;
    try {
      for (let i = 0; i < count; i++) {
        const work = works[i]!;
        if (this.#works.includes(work)) errors = work.advance(seconds, errors);
      }
      const deadline = performance.now() + this.#ms;
      const first = this.#first;
      this.#first = (first + 1) % count;
      for (let i = 0; i < count; i++) {
        const work = works[(first + i) % count]!;
        if (this.#works.includes(work)) errors = work.plant(deadline, errors);
      }
    } finally {
      if (!nested) {
        for (let i = 0; i < count; i++) works[i] = undefined;
        this.#frameCount = 0;
      }
    }
    if (errors !== undefined) throwCollected(errors, `${UPDATE}: more than one step of the frame failed`);
  }
}
