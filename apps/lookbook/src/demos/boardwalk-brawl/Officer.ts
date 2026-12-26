import type {FrameBasedAnimations} from '@spearwolf/twopoint5d';
import type {SeededRandom} from '../utils/seededRandom';
import type {Boxer, Strike} from './Boxer';
import {type BrawlerSprites, Figure} from './Figure';
import type {PierLevel} from './PierLevel';

const WALK = 150;
const WALK_DEEP = 110;
/** how close in depth two have to stand to touch */
export const LANE = 34;
/** and how much of the pier one of them takes for herself */
const ROOM = 84;

const DAMAGE: Record<Strike, number> = {jab: 0.5, cross: 1, lunge: 1, uppercut: 2, dive: 2};
const KNOCKS_DOWN: ReadonlySet<Strike> = new Set(['uppercut', 'dive']);

type State = 'post' | 'close-in' | 'wind-up' | 'punch' | 'hurt' | 'stagger' | 'down' | 'rise' | 'leaving' | 'gone';

/** An officer of the harbour police: comes closer, winds up so that everybody can see it, and swings. */
export class Officer extends Figure {
  health: number;
  readonly fullHealth: number;
  struck = false;

  #state: State = 'post';
  #patience: number;
  /** where beside the boxer this one wants to stand */
  #side: 1 | -1;
  #lane: number;
  readonly #random: SeededRandom;
  /** from here her straight right lands: read off the art */
  readonly #arm: number;

  constructor(
    sprites: BrawlerSprites,
    animations: FrameBasedAnimations,
    level: PierLevel,
    random: SeededRandom,
    place: {along: number; deep: number; health: number},
  ) {
    // the police turns all the time: `flip` is a dynamic attribute of its mesh
    super(sprites, animations, level, true);
    this.#random = random;
    this.#arm = this.reachOf('punch');
    this.health = this.fullHealth = place.health;
    this.body.careful = true;
    this.body.place(place.along, place.deep);
    this.facing = -1;
    this.#patience = random.range(0.2, 0.7);
    this.#side = random.next() < 0.5 ? 1 : -1;
    this.#lane = random.range(-70, 70);
  }

  get isGone(): boolean {
    return this.#state === 'gone';
  }

  get isAwake(): boolean {
    return this.#state !== 'post';
  }

  get isAttacking(): boolean {
    return this.#state === 'wind-up' || this.#state === 'punch';
  }

  get canBeHit(): boolean {
    return this.#state !== 'gone' && this.#state !== 'leaving' && this.#state !== 'down' && this.#state !== 'rise';
  }

  /** Whether the blow lands in this frame: its key frame is on screen, and it has not landed yet. */
  strikes(now: number): boolean {
    return this.#state === 'punch' && !this.struck && this.showsKeyFrame(now);
  }

  alarm(): void {
    if (this.#state === 'post') this.#state = 'close-in';
  }

  /** @param mayAttack whether it is this one's turn: only a few swing at a time */
  update(now: number, seconds: number, boxer: Boxer, mayAttack: boolean): void {
    const {body} = this;
    switch (this.#state) {
      case 'post':
        break;

      case 'close-in':
        this.#closeIn(now, seconds, boxer, mayAttack);
        break;

      case 'wind-up':
        body.speedAlong = body.speedDeep = 0;
        if (this.isOver(now)) {
          this.#state = 'punch';
          this.struck = false;
          this.play('punch', now);
          body.speedAlong = this.facing * 210;
        }
        break;

      case 'punch':
        body.speedAlong *= Math.max(0, 1 - seconds * 7);
        if (this.isOver(now)) this.#closeInAgain(now);
        break;

      case 'hurt':
        body.speedAlong *= Math.max(0, 1 - seconds * 7);
        if (this.isOver(now)) this.#closeInAgain(now);
        break;

      case 'stagger':
        // the first of two one-shots: off her feet once it has played
        if (this.isOver(now)) {
          this.#state = 'down';
          this.play('fall', now);
        }
        break;

      case 'down':
        // the second one holds its last frame, on the planks
        body.speedAlong *= Math.max(0, 1 - seconds * 5);
        if (this.heldFor(now) > (this.health > 0 ? 0.6 : 0.9)) {
          this.#state = this.health > 0 ? 'rise' : 'leaving';
          if (this.health > 0) this.play('rise', now);
        }
        break;

      case 'rise':
        body.speedAlong = 0;
        if (this.isOver(now)) this.#closeInAgain(now);
        break;

      case 'leaving':
        this.sprite.fade = Math.max(0, this.sprite.fade - seconds * 1.8);
        if (this.sprite.fade <= 0) this.#state = 'gone';
        break;

      case 'gone':
        break;
    }
    body.step(seconds);
  }

  /** Two who stand in the same place step apart, into the depth more than along the pier. */
  makeRoom(other: Officer, seconds: number): void {
    if (!this.#isOnHerFeet || !other.#isOnHerFeet) return;
    const along = this.body.along - other.body.along;
    const deep = this.body.deep - other.body.deep;
    if (Math.abs(along) > ROOM || Math.abs(deep) > ROOM * 0.5) return;
    const way = (deep || 1) > 0 ? 1 : -1;
    this.#lane += way * 90 * seconds;
    other.#lane -= way * 90 * seconds;
    this.body.nudge(Math.sign(along || 1) * 60 * seconds, way * 80 * seconds);
    other.body.nudge(-Math.sign(along || 1) * 60 * seconds, -way * 80 * seconds);
  }

  get #isOnHerFeet(): boolean {
    return this.#state === 'close-in';
  }

  hurt(now: number, push: number, strike: Strike): void {
    this.health -= DAMAGE[strike];
    this.flash(now);
    this.turn(push > 0 ? -1 : 1);
    this.body.speedDeep = 0;
    if (this.health <= 0 || KNOCKS_DOWN.has(strike)) {
      this.#state = 'stagger';
      this.play('stagger', now);
      this.body.speedAlong = push * 430;
      if (strike === 'uppercut') this.body.jump(520);
    } else {
      this.#state = 'hurt';
      this.play('hurt', now);
      this.body.speedAlong = push * 250;
    }
  }

  #closeInAgain(now: number): void {
    this.#state = 'close-in';
    this.#patience = this.#random.range(0.2, 0.9);
    this.#lane = this.#random.range(-80, 80);
    this.#side = this.#random.next() < 0.5 ? 1 : -1;
    this.play('idle', now);
  }

  #closeIn(now: number, seconds: number, boxer: Boxer, mayAttack: boolean): void {
    const {body} = this;
    this.#patience -= seconds;
    const attacks = mayAttack && this.#patience <= 0 && boxer.canBeHit;

    const toBoxer = boxer.body.along - body.along;
    this.turn(toBoxer > 0 ? 1 : -1);
    if (attacks) this.#side = toBoxer > 0 ? -1 : 1;

    // up to arm's length for a swing, a few steps off while it is another one's turn
    const along = toBoxer + this.#side * (attacks ? this.#arm * 0.85 : this.#arm * 1.9);
    const deep = boxer.body.deep + (attacks ? 0 : this.#lane) - body.deep;

    if (
      attacks &&
      Math.abs(toBoxer) < this.#arm &&
      Math.abs(deep) < LANE * 0.6 &&
      Math.abs(boxer.body.height - body.height) < 60
    ) {
      this.#state = 'wind-up';
      this.play('windup', now);
      return;
    }
    body.speedAlong = Math.abs(along) > 16 ? Math.sign(along) * WALK : 0;
    body.speedDeep = Math.abs(deep) > 10 ? Math.sign(deep) * WALK_DEEP : 0;
    this.play(body.speedAlong !== 0 || body.speedDeep !== 0 ? 'walk' : 'idle', now, false);
  }
}
