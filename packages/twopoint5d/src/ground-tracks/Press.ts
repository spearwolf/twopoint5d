import type {VO} from '../vertex-objects/types.js';
import {describeValue} from '../utils/describeValue.js';

const PRESS = 'GroundPress';

/** What stands on the ground now. Every value may be written at any time; the next `update()` of its tracks draws it. */
export interface GroundPress {
  /** The place, in world units. */
  x: number;
  z: number;
  /** Half its width, in world units. The push reaches three times as far. */
  radius: number;
  /** How far things around are pushed away from it, 0 or more; readers see at most 1. */
  push: number;
  /** How flat things under it lie, 0 upright to 1. */
  crush: number;
  /** `false` once freed, by `freePress()` or with its tracks; the values stay readable, a write throws. */
  readonly alive: boolean;
}

/** The slot of a press in its pool. @internal */
export interface PressVO extends VO {
  setPressPlace(x: number, z: number, radius: number): void;
  setPressEffect(push: number, crush: number): void;
}

/** What a press starts with. @internal */
export type PressValues = Pick<GroundPress, 'x' | 'z' | 'radius' | 'push' | 'crush'>;

/**
 * The handle `GroundTracks#press()` answers. It keeps its values itself, so that they read as they were
 * written and outlive the slot. @internal
 */
export class Press implements GroundPress {
  /** The slot; `undefined` once freed. */
  vo: PressVO | undefined;
  readonly #changed: (vo: PressVO) => void;
  #x: number;
  #z: number;
  #radius: number;
  #push: number;
  #crush: number;

  constructor(vo: PressVO, {x, z, radius, push, crush}: PressValues, changed: (vo: PressVO) => void) {
    this.vo = vo;
    this.#changed = changed;
    this.#x = x;
    this.#z = z;
    this.#radius = radius;
    this.#push = push;
    this.#crush = crush;
    this.#write(vo);
  }

  get alive(): boolean {
    return this.vo !== undefined;
  }

  // the checks stand inline: a leg writes several values a frame, and a helper V8 does not inline boxes each
  get x(): number {
    return this.#x;
  }
  set x(value: number) {
    const vo = this.#live();
    if (!Number.isFinite(value)) refuse('x', 'a finite number', value);
    if (value === this.#x) return;
    this.#x = value;
    this.#write(vo);
  }

  get z(): number {
    return this.#z;
  }
  set z(value: number) {
    const vo = this.#live();
    if (!Number.isFinite(value)) refuse('z', 'a finite number', value);
    if (value === this.#z) return;
    this.#z = value;
    this.#write(vo);
  }

  get radius(): number {
    return this.#radius;
  }
  set radius(value: number) {
    const vo = this.#live();
    if (!(Number.isFinite(value) && value > 0)) refuse('radius', 'a finite number above 0', value);
    if (value === this.#radius) return;
    this.#radius = value;
    this.#write(vo);
  }

  get push(): number {
    return this.#push;
  }
  set push(value: number) {
    const vo = this.#live();
    if (!(Number.isFinite(value) && value >= 0)) refuse('push', 'a finite number of 0 or more', value);
    if (value === this.#push) return;
    this.#push = value;
    this.#write(vo);
  }

  get crush(): number {
    return this.#crush;
  }
  set crush(value: number) {
    const vo = this.#live();
    if (!(Number.isFinite(value) && value >= 0 && value <= 1)) refuse('crush', 'a finite number from 0 to 1', value);
    if (value === this.#crush) return;
    this.#crush = value;
    this.#write(vo);
  }

  #live(): PressVO {
    if (this.vo === undefined) throw new Error(`${PRESS}: the press was freed — check press.alive before writing`);
    return this.vo;
  }

  #write(vo: PressVO): void {
    vo.setPressPlace(this.#x, this.#z, this.#radius);
    vo.setPressEffect(this.#push, this.#crush);
    this.#changed(vo);
  }
}

function refuse(name: string, what: string, value: unknown): never {
  throw new RangeError(`${PRESS}: ${name} must be ${what}, got ${describeValue(value)}`);
}
