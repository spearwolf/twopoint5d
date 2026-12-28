import {ignoredKey} from '../utils/demoKeys';
import type {Pedals} from './Drive';

/** what a key does once, as it goes down */
export type Command = 'map' | 'view' | 'world' | 'horn';
const COMMANDS: Readonly<Record<string, Command>> = {KeyM: 'map', KeyC: 'view', KeyN: 'world', KeyH: 'horn'};
const DRIVING = /^(Arrow|Key[WASD]$|Space|Shift)/;
/** pixels a finger moves aside for a full lock */
const FINGER = 90;

/** Keyboard and touch: a finger that rests on the picture drives, moved aside it steers, a second one pulls the handbrake. */
export class Controls {
  readonly #keys = new Set<string>();
  readonly #fingers = new Map<number, {from: number; to: number}>();
  readonly #listeners = new AbortController();
  readonly #pedals: Pedals = {throttle: 0, steer: 0, handbrake: false, boost: false};
  /** the last time the player touched anything, in the clock of `performance.now()` */
  touchedAt = Number.NEGATIVE_INFINITY;
  onCommand: ((command: Command) => void) | undefined;

  constructor(canvas: HTMLCanvasElement) {
    const {signal} = this.#listeners;
    window.addEventListener(
      'keydown',
      (event) => {
        if (ignoredKey(event)) return;
        const command = COMMANDS[event.code];
        if (command && !event.repeat) this.onCommand?.(command);
        if (!DRIVING.test(event.code)) return;
        if (event.code === 'Space' || event.code.startsWith('Arrow')) event.preventDefault();
        this.touchedAt = performance.now();
        this.#keys.add(event.code);
      },
      {signal},
    );
    window.addEventListener('keyup', ({code}) => this.#keys.delete(code), {signal});
    window.addEventListener(
      'blur',
      () => {
        this.#keys.clear();
        this.#fingers.clear();
      },
      {signal},
    );
    canvas.addEventListener(
      'pointerdown',
      ({pointerId, pointerType, clientX}) => {
        if (pointerType === 'mouse') return;
        canvas.setPointerCapture(pointerId);
        this.#fingers.set(pointerId, {from: clientX, to: clientX});
      },
      {signal},
    );
    canvas.addEventListener(
      'pointermove',
      ({pointerId, clientX}) => {
        const finger = this.#fingers.get(pointerId);
        if (finger) finger.to = clientX;
      },
      {signal},
    );
    for (const end of ['pointerup', 'pointercancel'] as const) {
      canvas.addEventListener(end, ({pointerId}) => this.#fingers.delete(pointerId), {signal});
    }
  }

  read(): Pedals {
    if (this.#keys.size > 0 || this.#fingers.size > 0) this.touchedAt = performance.now();
    const held = (...codes: string[]): number => (codes.some((code) => this.#keys.has(code)) ? 1 : 0);
    const pedals = this.#pedals;
    pedals.steer = held('KeyD', 'ArrowRight') - held('KeyA', 'ArrowLeft');
    pedals.throttle = held('KeyW', 'ArrowUp') - held('KeyS', 'ArrowDown');
    pedals.handbrake = held('Space') === 1;
    pedals.boost = held('ShiftLeft', 'ShiftRight') === 1;
    const [finger] = this.#fingers.values();
    if (finger) {
      pedals.steer = Math.max(-1, Math.min(1, (finger.to - finger.from) / FINGER));
      pedals.throttle = 1;
      pedals.handbrake = this.#fingers.size > 1;
    }
    return pedals;
  }

  dispose(): void {
    this.#listeners.abort();
  }
}
