import type {FrameBasedAnimations} from '@spearwolf/twopoint5d';
import {type BrawlerSprites, Figure} from './Figure';
import type {PierLevel} from './PierLevel';

/** What the player asks for in this frame. `jump` and `punch` are true in the frame of the press alone. */
export interface Wishes {
  along: number;
  deep: number;
  jump: boolean;
  punch: boolean;
}

export const NO_WISHES: Readonly<Wishes> = {along: 0, deep: 0, jump: false, punch: false};

const WALK = 330;
const WALK_DEEP = 210;
const JUMP = 940;
/** the punches of a combination, one after the other while the player keeps punching */
const COMBINATION = ['jab', 'cross', 'lunge', 'uppercut'] as const;
/** how long before the end of a punch the next one can be asked for */
const EAGER = 0.35;

export type Strike = (typeof COMBINATION)[number] | 'dive';
export const HEALTH = 100;

type State = 'free' | 'strike' | 'air' | 'hurt' | 'down' | 'rise' | 'win';

/** The boxer: walks, jumps, and answers every question with her fists. */
export class Boxer extends Figure {
  health = HEALTH;
  strike: Strike | undefined;
  /** who and what the strike on screen has hit already */
  readonly struck = new Set<object>();

  onLand: (() => void) | undefined;

  #state: State = 'free';
  #combo = 0;
  #punchAskedAt = Number.NEGATIVE_INFINITY;

  constructor(sprites: BrawlerSprites, animations: FrameBasedAnimations, level: PierLevel) {
    // she turns now and then: a turn marks the one attribute it writes
    super(sprites, animations, level, false);
  }

  get isDown(): boolean {
    return this.#state === 'down' || this.#state === 'rise';
  }

  get isFree(): boolean {
    return this.#state === 'free';
  }

  get canBeHit(): boolean {
    return this.#state !== 'down' && this.#state !== 'rise' && this.#state !== 'win';
  }

  update(now: number, seconds: number, wishes: Readonly<Wishes>): void {
    if (wishes.punch) this.#punchAskedAt = now;
    const {body} = this;

    switch (this.#state) {
      case 'free':
        this.#walk(wishes, now);
        if (wishes.jump && body.grounded) {
          body.jump(JUMP);
          this.#fly(now);
        } else if (this.#wantsToPunch(now)) this.#punch(0, now);
        break;

      case 'strike':
        if (body.grounded) {
          // the weight behind the fist: a short slide that dies out
          body.speedAlong *= Math.max(0, 1 - seconds * 9);
          body.speedDeep = 0;
        }
        if (this.isOver(now)) {
          if (this.strike === 'dive') this.#fly(now, false);
          else if (this.#combo < COMBINATION.length - 1 && this.#wantsToPunch(now)) {
            if (wishes.along !== 0) this.turn(wishes.along > 0 ? 1 : -1);
            this.#punch(this.#combo + 1, now);
          } else this.#free(now);
        }
        break;

      case 'air':
        body.speedAlong = wishes.along * WALK * 1.05;
        body.speedDeep = wishes.deep * WALK_DEEP;
        if (wishes.along !== 0) this.turn(wishes.along > 0 ? 1 : -1);
        if (this.#wantsToPunch(now)) {
          this.#strikeWith('dive', now);
          body.speedAlong = this.facing * WALK * 1.35;
        }
        break;

      case 'hurt':
        body.speedAlong *= Math.max(0, 1 - seconds * 6);
        if (this.isOver(now)) this.#free(now);
        break;

      case 'down':
        body.speedAlong *= Math.max(0, 1 - seconds * 4);
        if (this.heldFor(now) > 0.7) {
          this.#state = 'rise';
          this.play('rise', now);
        }
        break;

      case 'rise':
        if (this.isOver(now)) {
          if (this.health <= 0) this.health = HEALTH;
          this.#free(now);
        }
        break;

      case 'win':
        body.speedAlong = body.speedDeep = 0;
        break;
    }

    const landed = body.step(seconds);
    if (landed) {
      this.onLand?.();
      if (this.#state === 'air' || this.strike === 'dive') this.#free(now);
    } else if (!body.grounded && this.#state === 'free') this.#fly(now);
  }

  /** Takes a blow from `from` (its side: 1 when it comes from the left). */
  hurt(now: number, push: number, damage: number): void {
    this.health = Math.max(0, this.health - damage);
    this.strike = undefined;
    this.body.speedAlong = push * (this.health > 0 ? 260 : 420);
    this.body.speedDeep = 0;
    this.flash(now);
    this.turn(push > 0 ? -1 : 1);
    this.#state = this.health > 0 ? 'hurt' : 'down';
    this.play(this.health > 0 ? 'hurt' : 'fall', now);
  }

  win(now: number): void {
    this.strike = undefined;
    this.#state = 'win';
    this.play('win', now);
  }

  /** Back on the deck, whole again. */
  start(now: number, along: number, deep: number): void {
    this.body.place(along, deep);
    this.facing = 1;
    this.#free(now);
  }

  #walk(wishes: Readonly<Wishes>, now: number): void {
    const {body} = this;
    const slower = wishes.along !== 0 && wishes.deep !== 0 ? 0.8 : 1;
    // straight up the screen is up and against the slant of the deck
    body.speedDeep = wishes.deep * WALK_DEEP * slower;
    body.speedAlong = wishes.along * WALK * slower - body.speedDeep * (this.level.xOf(0, 1) - this.level.xOf(0, 0));
    if (wishes.along !== 0) this.turn(wishes.along > 0 ? 1 : -1);
    this.play(wishes.along !== 0 || wishes.deep !== 0 ? 'walk' : 'idle', now, false);
  }

  #wantsToPunch(now: number): boolean {
    return now - this.#punchAskedAt < EAGER;
  }

  #punch(combo: number, now: number): void {
    this.#combo = combo;
    this.#strikeWith(COMBINATION[combo] ?? 'jab', now);
    this.body.speedAlong = this.facing * (combo === 0 ? 190 : 330);
    this.body.speedDeep = 0;
  }

  #strikeWith(strike: Strike, now: number): void {
    this.#punchAskedAt = Number.NEGATIVE_INFINITY;
    this.#state = 'strike';
    this.strike = strike;
    this.struck.clear();
    this.play(strike, now);
  }

  #fly(now: number, startOver = true): void {
    this.#state = 'air';
    this.strike = undefined;
    this.play('jump', now, startOver);
  }

  #free(now: number): void {
    this.#state = 'free';
    this.strike = undefined;
    this.play('idle', now, false);
  }
}
