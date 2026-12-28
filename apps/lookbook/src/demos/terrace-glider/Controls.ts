import {ignoredKey} from '../utils/demoKeys';
import type {Stick} from './Flight';

/** What a key or a button asks for once. */
export type Order = 'terraces' | 'badland' | 'city' | 'open' | 'foot';

const ORDERS: Record<string, Order> = {
  Digit1: 'terraces',
  Digit2: 'badland',
  Digit3: 'city',
  KeyX: 'open',
  KeyF: 'foot',
};
/** pixels a finger is dragged for the full stick, and the ones a tap may slip */
const REACH = 90;
const SLIP = 8;

/**
 * Keys, mouse and finger: WASD or the arrow keys steer, Shift or Space is the motor — and the jump, on foot —, a click
 * or a tap points at the ground, a finger that drags is the stick.
 */
export class Controls {
  readonly stick: Stick = {roll: 0, pitch: 0, boost: false};
  readonly #keys = new Set<string>();
  readonly #listeners = new AbortController();
  #drag: {id: number; x: number; y: number; dx: number; dy: number; touch: boolean} | undefined;
  #held = false;
  #look = 0;
  /** the last time the visitor steered, in the clock of `performance.now()` */
  touchedAt = Number.NEGATIVE_INFINITY;
  onOrder: ((order: Order) => void) | undefined;
  /** a click on the picture, from -1 to 1 */
  onPoint: ((x: number, y: number) => void) | undefined;

  constructor(canvas: HTMLCanvasElement, buttons: Iterable<HTMLElement>) {
    const {signal} = this.#listeners;
    window.addEventListener(
      'keydown',
      (event) => {
        if (ignoredKey(event)) return;
        const order = ORDERS[event.code];
        if (order) {
          if (!event.repeat) this.#order(order);
          return;
        }
        if (!/^(Arrow|Key[WASD]$|Space|Shift)/.test(event.code)) return;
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
        this.#held = false;
        this.#drag = undefined;
      },
      {signal},
    );
    canvas.addEventListener(
      'pointerdown',
      (event) => {
        if (this.#drag || event.button !== 0) return;
        this.#drag = {
          id: event.pointerId,
          x: event.clientX,
          y: event.clientY,
          dx: 0,
          dy: 0,
          touch: event.pointerType !== 'mouse',
        };
        canvas.setPointerCapture(event.pointerId);
      },
      {signal},
    );
    canvas.addEventListener(
      'pointermove',
      (event) => {
        const drag = this.#drag;
        if (drag?.id !== event.pointerId) return;
        this.#look += event.clientX - drag.x - drag.dx;
        drag.dx = event.clientX - drag.x;
        drag.dy = event.clientY - drag.y;
        if (Math.hypot(drag.dx, drag.dy) > SLIP) this.touchedAt = performance.now();
      },
      {signal},
    );
    const up = (event: PointerEvent) => {
      const drag = this.#drag;
      if (drag?.id !== event.pointerId) return;
      this.#drag = undefined;
      if (event.type === 'pointercancel' || Math.hypot(drag.dx, drag.dy) > SLIP) return;
      const {left, top, width, height} = canvas.getBoundingClientRect();
      this.onPoint?.(((event.clientX - left) / width) * 2 - 1, 1 - ((event.clientY - top) / height) * 2);
    };
    canvas.addEventListener('pointerup', up, {signal});
    canvas.addEventListener('pointercancel', up, {signal});
    for (const button of buttons) {
      const order = button.dataset['order'];
      if (order === 'boost') {
        const hold = (on: boolean) => () => {
          this.#held = on;
          if (on) this.touchedAt = performance.now();
        };
        button.addEventListener('pointerdown', hold(true), {signal});
        for (const type of ['pointerup', 'pointercancel', 'pointerleave']) button.addEventListener(type, hold(false), {signal});
      } else button.addEventListener('click', () => this.#order(order as Order), {signal});
    }
  }

  #order(order: Order): void {
    // whoever drops out of the wing wants to walk; the lands and the tiles are watched as well from the film
    if (order === 'foot') this.touchedAt = performance.now();
    this.onOrder?.(order);
  }

  /** The stick as it is held now. */
  read(): Stick {
    const {stick} = this;
    const held = (...codes: string[]): number => (codes.some((code) => this.#keys.has(code)) ? 1 : 0);
    stick.roll = held('KeyD', 'ArrowRight') - held('KeyA', 'ArrowLeft');
    stick.pitch = held('KeyS', 'ArrowDown') - held('KeyW', 'ArrowUp');
    if (this.#drag?.touch) {
      const clamp = (value: number) => Math.min(1, Math.max(-1, value));
      stick.roll = clamp(this.#drag.dx / REACH);
      stick.pitch = clamp(this.#drag.dy / REACH);
    }
    stick.boost = this.#held || held('ShiftLeft', 'ShiftRight', 'Space') === 1;
    if (stick.roll || stick.pitch || stick.boost) this.touchedAt = performance.now();
    return stick;
  }

  /** The pixels the mouse was dragged sideways since the last call: the walker looks around with it. */
  takeLook(): number {
    const look = this.#drag?.touch ? 0 : this.#look;
    this.#look = 0;
    return look;
  }

  dispose(): void {
    this.#listeners.abort();
  }
}
