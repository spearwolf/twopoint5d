import {SeededRandom} from '../utils/seededRandom';
import type {Boxer, Wishes} from './Boxer';
import {LANE, type Officer} from './Officer';
import type {PierLevel} from './PierLevel';
import type {Thing} from './Things';

/** what a foot climbs by itself, and how far ahead she looks for what it does not */
const STEP = 36;
const TAKE_OFF = 52;
const USUAL_LANE = 120;

/** Plays the demo while nobody else does: walks to the right, jumps where it has to, boxes who comes close. */
export class Autopilot {
  readonly #level: PierLevel;
  readonly #random = new SeededRandom(77);
  #nextPunch = 0;
  #nextDive = 0;

  constructor(level: PierLevel) {
    this.#level = level;
  }

  steer(now: number, boxer: Boxer, officers: readonly Officer[], things: readonly Thing[]): Wishes {
    const wishes: Wishes = {along: 0, deep: 0, jump: false, punch: false};
    const arm = boxer.reachOf('jab');

    const enemy = nearest(boxer, officers);
    if (enemy != null) {
      const to = enemy.body.along - boxer.body.along;
      const over = enemy.body.deep - boxer.body.deep;
      const gap = Math.abs(to);
      if (gap > arm * 0.85) wishes.along = Math.sign(to);
      else if (gap < arm * 0.35) wishes.along = -Math.sign(to);
      if (Math.abs(over) > LANE * 0.4) wishes.deep = Math.sign(over);

      if (!boxer.body.grounded) {
        wishes.along = Math.sign(to);
        wishes.punch = gap < arm * 1.9 && boxer.body.rise < 260;
      } else if (gap > arm * 1.4 && gap < arm * 2.6 && Math.abs(over) < LANE && now > this.#nextDive) {
        this.#nextDive = now + this.#random.range(3, 6);
        wishes.jump = true;
        wishes.along = Math.sign(to);
      } else if (gap < arm && Math.abs(over) < LANE && now > this.#nextPunch) {
        this.#nextPunch = now + this.#random.range(0.12, 0.3);
        // a step in her direction turns her to who stands behind her
        wishes.along = Math.sign(to);
        wishes.punch = true;
      }
      return wishes;
    }

    const goal = things.find((thing) => this.#isWorthIt(thing, boxer, arm));
    if (goal != null && goal.kind !== 'snack') {
      const over = goal.deep - boxer.body.deep;
      const to = goal.along - boxer.body.along;
      if (Math.abs(over) > 12) wishes.deep = Math.sign(over);
      if (Math.abs(to) > arm * 0.8) wishes.along = Math.sign(to);
      else if (Math.abs(over) < LANE && now > this.#nextPunch) {
        this.#nextPunch = now + 0.22;
        wishes.along = Math.sign(to);
        wishes.punch = true;
      }
      if (goal.kind === 'machine') return wishes;
      return this.#watchYourStep(boxer, wishes, goal.deep);
    }
    wishes.along = 1;
    return this.#watchYourStep(boxer, wishes, goal?.deep ?? USUAL_LANE);
  }

  #isWorthIt(thing: Thing, boxer: Boxer, arm: number): boolean {
    const ahead = thing.along - boxer.body.along;
    if (thing.kind === 'monitor') return false;
    if (thing.kind === 'machine') return ahead < arm * 5;
    return ahead > -20 && ahead < arm * 2.6;
  }

  #watchYourStep(boxer: Boxer, wishes: Wishes, lane: number): Wishes {
    const {body} = boxer;
    if (!body.grounded) {
      wishes.along = 1;
      return wishes;
    }
    // the lane that goes on ahead and lies closest to where she wants to be
    const ahead = body.along + 150;
    let best: number | undefined;
    for (let deep = 30; deep <= 220; deep += 10) {
      if (this.#level.deckAt(ahead, deep) === undefined || this.#level.deckAt(body.along + TAKE_OFF, deep) === undefined)
        continue;
      if (best === undefined || Math.abs(deep - lane) < Math.abs(best - lane)) best = deep;
    }
    const over = (best ?? Math.min(Math.max(body.deep, 90), 160)) - body.deep;
    if (Math.abs(over) > 8) wishes.deep = Math.sign(over);

    const next = this.#level.deckAt(body.along + TAKE_OFF, body.deep);
    if (next === undefined) {
      // a hole: around it when there is a way, over it when there is none
      if (best !== undefined && Math.abs(over) > 8) wishes.along = 0;
      else if (this.#level.deckAt(body.along + 26, body.deep) === undefined) wishes.jump = true;
    } else if (next > body.height + STEP) wishes.jump = true;
    return wishes;
  }
}

function nearest(boxer: Boxer, officers: readonly Officer[]): Officer | undefined {
  let found: Officer | undefined;
  let distance = Number.POSITIVE_INFINITY;
  for (const officer of officers) {
    if (!officer.isAwake || !officer.canBeHit) continue;
    const away = Math.abs(officer.body.along - boxer.body.along) + 2 * Math.abs(officer.body.deep - boxer.body.deep);
    if (away < distance) {
      distance = away;
      found = officer;
    }
  }
  return found;
}
