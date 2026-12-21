import {SeededRandom} from '~demos/utils/seededRandom';

/** A tree a folk can hide behind: where its trunk stands on the ground. */
export interface FolkTree {
  readonly x: number;
  readonly z: number;
}

/** Where the camera stands on the ground, and where it looks along it (a unit vector). */
export interface FolkView {
  readonly x: number;
  readonly z: number;
  readonly dirX: number;
  readonly dirZ: number;
}

/** One of the folk, as the schedule keeps it. */
export interface Folk<Tree extends FolkTree = FolkTree> {
  /** the tree it hides behind; while gone, the tree it was found at. None while no tree is free */
  tree: Tree | undefined;
  /** found, and not back yet */
  gone: boolean;
  /** when its peek starts, or started if it peeks now */
  peekAt: number;
  /** when it was found last */
  foundAt: number;
  /** when a found folk is back */
  returnAt: number;
}

export interface FolkScheduleOptions {
  seed: number;
  /** how long a peek lasts, in seconds: out, a look round, back in */
  peekLength: number;
  /** how many folk; 12 */
  count?: number;
  /** the folk hide at trees within this many metres of the camera where there are any; 20, so that one shows large enough to click */
  reach?: number;
}

/** the pause between two peeks of a folk, in seconds */
const PAUSE = [3, 8] as const;
/** how long a found folk stays away, in seconds */
const AWAY = [4, 8] as const;
/** the first peeks come sooner, so a visitor sees the folk soon after the wood stands */
const FIRST_PEEK = [1, 6] as const;
/** a tree out of view lies more than 60° off where the camera looks */
const OUT_OF_VIEW = 0.5;

const sameTree = (a: FolkTree, b: FolkTree) => a.x === b.x && a.z === b.z;

/**
 * Who of the blue folk hides where, when each peeks, and how many were found — no drawing, so that it
 * runs in a spec. A folk peeks out from behind its tree every 3 to 8 s. Found, it is gone for 4 to 8 s
 * and turns up at another tree, one away from where the camera looks, so that it does not appear in
 * plain sight. The trees come from the page, the trees near the camera; a folk whose tree leaves that
 * list moves to another at once, a peek cut short, since the page keeps occluders for the near trees alone.
 * A folk follows the tree the list holds at its place, so it dissolves with a tree planted there anew.
 */
export class FolkSchedule<Tree extends FolkTree = FolkTree> {
  readonly folk: readonly Folk<Tree>[];
  readonly #random: SeededRandom;
  readonly #peekLength: number;
  readonly #reach: number;
  #found = 0;

  constructor({seed, peekLength, count = 12, reach = 20}: FolkScheduleOptions) {
    this.#random = new SeededRandom(seed);
    this.#peekLength = peekLength;
    this.#reach = reach;
    this.folk = Array.from({length: count}, () => ({
      tree: undefined,
      gone: false,
      peekAt: 0,
      foundAt: Number.NEGATIVE_INFINITY,
      returnAt: 0,
    }));
  }

  /** how many folk were found */
  get found(): number {
    return this.#found;
  }

  /** whether the folk `index` peeks out at `time` */
  isPeeking(index: number, time: number): boolean {
    const folk = this.folk[index];
    return (
      folk !== undefined && !folk.gone && folk.tree !== undefined && time >= folk.peekAt && time < folk.peekAt + this.#peekLength
    );
  }

  /** Moves the folk on to `time`, among `trees`, the camera at `view`. Called before every frame. */
  update(time: number, trees: readonly Tree[], view: FolkView): void {
    for (const folk of this.folk) {
      if (folk.gone) {
        if (time < folk.returnAt) continue;
        folk.gone = false;
        folk.tree = this.#pick(trees, view, folk.tree);
        folk.peekAt = time + this.#random.range(...PAUSE);
        continue;
      }
      if (folk.tree === undefined) {
        folk.tree = this.#pick(trees, view, undefined);
        folk.peekAt = time + this.#random.range(...FIRST_PEEK);
        continue;
      }
      const tree = folk.tree;
      const now = trees.find((t) => sameTree(t, tree));
      if (now === undefined) {
        // its trunk is no near tree any more and has no occluder: it dives back, a peek ends early
        folk.tree = this.#pick(trees, view, tree);
        folk.peekAt = time + this.#random.range(...PAUSE);
        continue;
      }
      // the tree of the list, not the one it was given: a tree freed and planted again at the same place is a new one
      folk.tree = now;
      if (time >= folk.peekAt + this.#peekLength) folk.peekAt = time + this.#random.range(...PAUSE);
    }
  }

  /** The folk `index` is found at `time`: answers whether it counted, which it does not for one gone or without a tree. */
  find(index: number, time: number): boolean {
    const folk = this.folk[index];
    if (folk === undefined || folk.gone || folk.tree === undefined) return false;
    folk.gone = true;
    folk.foundAt = time;
    folk.returnAt = time + this.#random.range(...AWAY);
    this.#found++;
    return true;
  }

  /**
   * A free tree among `trees` other than `from`, near the camera where any is. A folk that leaves a
   * tree — found, or its tree out of the list — turns up out of view where it can; the first planting
   * takes any.
   */
  #pick(trees: readonly Tree[], view: FolkView, from: Tree | undefined): Tree | undefined {
    const free = trees.filter(
      (tree) =>
        (from === undefined || !sameTree(tree, from)) && !this.folk.some((f) => f.tree !== undefined && sameTree(f.tree, tree)),
    );
    const near = free.filter((tree) => Math.hypot(tree.x - view.x, tree.z - view.z) <= this.#reach);
    let choice = near.length > 0 ? near : free;
    if (from !== undefined) {
      const away = choice.filter((tree) => {
        const dx = tree.x - view.x;
        const dz = tree.z - view.z;
        return dx * view.dirX + dz * view.dirZ < OUT_OF_VIEW * Math.hypot(dx, dz);
      });
      if (away.length > 0) choice = away;
    }
    if (choice.length === 0) return undefined;
    return choice[Math.floor(this.#random.next() * choice.length)];
  }
}
