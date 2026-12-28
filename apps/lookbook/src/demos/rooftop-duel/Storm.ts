import {Wind} from '@spearwolf/twopoint5d';
import {mix, uniform} from 'three/tsl';
import type {Node} from 'three/webgpu';

/** Where the storm blows to. Both ways it also comes towards the camera: a gust is seen before it is here. */
export type Heading = 'right' | 'left';

/** the units the gusts travel in a second, in a breeze and in a storm */
const SPEED = [4, 10] as const;

/** seconds from one strength to the next, and of the lull in which the storm turns */
const EASE = 0.9;
const LULL = 0.7;

/**
 * The weather of the page. The direction of a `Wind` is fixed for its life, so a storm that turns is two of them:
 * it dies down, the other wind takes over, it rises again. Whatever bends is there once for each, and only the
 * one of the wind that blows is drawn.
 */
export class Storm {
  // the camera sees 9 metres of the roof: one gust on it at a time, about two seconds from one to the next in a storm
  readonly winds: Readonly<Record<Heading, Wind>> = {
    right: new Wind({direction: [0.85, 0.53], size: 22, speed: SPEED}),
    left: new Wind({direction: [-0.85, 0.53], size: 22, speed: SPEED}),
  };

  /** how far along x the picture of a gust has come: what is drawn on a front travels with it */
  readonly drift = uniform(0);
  readonly seconds = uniform(0);

  readonly #blowsLeft = uniform(0);
  #heading: Heading = 'right';
  /** how far its gusts had come when the wind that blows took over */
  #before = 0;
  #next: Heading = 'right';
  #wanted = 0.2;
  #strength = 0.2;

  /** The wind that blows. */
  get wind(): Wind {
    return this.winds[this.#heading];
  }

  get heading(): Heading {
    return this.#heading;
  }

  /** 0 a breeze, 1 a storm: written at any time, reached in about a second. */
  set strength(strength: number) {
    this.#wanted = strength;
  }

  get strength(): number {
    return this.#strength;
  }

  /** Turns the storm: a lull first, then it comes from the other side. */
  turn(to: Heading = this.#next === 'right' ? 'left' : 'right'): void {
    this.#next = to;
  }

  update(seconds: number): void {
    const isTurning = this.#next !== this.#heading;
    this.#strength = approach(this.#strength, isTurning ? 0 : this.#wanted, seconds / (isTurning ? LULL : EASE));
    if (isTurning && this.#strength === 0) this.#blow(this.#next);
    // the wind that does not blow runs along, so that it takes over in the middle of its gusts
    for (const wind of [this.winds.right, this.winds.left]) {
      wind.strength = this.#strength;
      wind.update(seconds);
    }
    this.seconds.value += seconds;
    const {wind} = this;
    this.drift.value = (wind.drift - this.#before) / wind.x;
  }

  /** The gust at a place, 0 to 1. */
  gustAt(x: number, z: number): number {
    return this.wind.gustAt(x, z);
  }

  /** How hard a gust shoves what stands at a place along x: below 0 to the left, ±1 at the crest of a storm. */
  pushAt(x: number, z: number): number {
    return Math.sign(this.wind.x) * this.gustAt(x, z) * (0.12 + 0.88 * this.#strength);
  }

  /** The gust `metres` upwind of a place: what will be here in a moment. */
  gustAhead(x: number, z: number, metres: number): number {
    const {wind} = this;
    return wind.gustAt(x - wind.x * metres, z - wind.z * metres);
  }

  /** The gust for a material of the page, whichever wind blows. */
  gustNode(xz: Node<'vec2'>): Node<'float'> {
    return mix(this.winds.right.gustNode(xz), this.winds.left.gustNode(xz), this.#blowsLeft) as unknown as Node<'float'>;
  }

  get strengthNode(): Node<'float'> {
    return this.winds.right.strengthNode;
  }

  /** 1 while it blows to the right, −1 to the left. */
  get signNode(): Node<'float'> {
    return this.#blowsLeft.mul(-2).add(1) as unknown as Node<'float'>;
  }

  dispose(): void {
    this.winds.right.dispose();
    this.winds.left.dispose();
  }

  #blow(heading: Heading): void {
    this.#heading = heading;
    this.#blowsLeft.value = heading === 'left' ? 1 : 0;
    this.#before = this.wind.drift;
    this.drift.value = 0;
  }
}

/** `value` moved towards `target` by at most `step`. */
export const approach = (value: number, target: number, step: number): number =>
  value < target ? Math.min(target, value + step) : Math.max(target, value - step);
