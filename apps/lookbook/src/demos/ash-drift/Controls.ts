import {ignoredKey} from '../utils/demoKeys';
import type {Grip} from './Bike';
import {type GroundName, GROUNDS} from './grounds';

/** the pixels a thumb travels to full lock */
const LOCK = 70;

export type Command = GroundName | 'top' | 'wipe';

/** Keys, buttons on the glass and a thumb on the left half of the screen, as one grip on the bike. */
export class Controls {
  /** the last time a hand was on the bike, in the clock of `performance.now()` */
  touchedAt = Number.NEGATIVE_INFINITY;
  onCommand: ((command: Command) => void) | undefined;
  readonly #keys = new Set<string>();
  readonly #listeners = new AbortController();
  #thumb: {id: number; x: number; y: number; dx: number; dy: number} | undefined;
  #jump = false;

  /** `buttons` hold elements with `data-hold="<key code>"`, pressed as that key, and `data-command`. */
  constructor(canvas: HTMLCanvasElement, buttons: HTMLElement) {
    const {signal} = this.#listeners;
    const press = (code: string) => {
      if (code === 'KeyE') this.#jump = true;
      this.#keys.add(code);
      this.touchedAt = performance.now();
    };
    window.addEventListener(
      'keydown',
      (event) => {
        if (ignoredKey(event)) return;
        const {code, repeat} = event;
        if (/^(Arrow|Key[WASDE]$|Space|Shift)/.test(code)) {
          if (code === 'Space' || code.startsWith('Arrow')) event.preventDefault();
          if (repeat) this.touchedAt = performance.now();
          else press(code);
          return;
        }
        if (repeat) return;
        const ground = GROUNDS[Number(/^(?:Digit|Numpad)([1-3])$/.exec(code)?.[1]) - 1];
        const command = ground ?? (code === 'KeyT' ? 'top' : code === 'KeyX' ? 'wipe' : undefined);
        if (command) this.onCommand?.(command);
      },
      {signal},
    );
    window.addEventListener('keyup', ({code}) => this.#keys.delete(code), {signal});
    window.addEventListener('blur', () => this.#letGo(), {signal});

    for (const button of buttons.querySelectorAll<HTMLElement>('[data-hold]')) {
      const code = button.dataset['hold']!;
      button.addEventListener(
        'pointerdown',
        (event) => {
          event.preventDefault();
          button.setPointerCapture(event.pointerId);
          press(code);
        },
        {signal},
      );
      for (const end of ['pointerup', 'pointercancel']) button.addEventListener(end, () => this.#keys.delete(code), {signal});
    }
    for (const button of buttons.querySelectorAll<HTMLElement>('[data-command]')) {
      button.addEventListener('click', () => this.onCommand?.(button.dataset['command'] as Command), {signal});
    }

    canvas.addEventListener(
      'pointerdown',
      ({pointerId, clientX, clientY}) => {
        if (this.#thumb) return;
        canvas.setPointerCapture(pointerId);
        this.#thumb = {id: pointerId, x: clientX, y: clientY, dx: 0, dy: 0};
        this.touchedAt = performance.now();
      },
      {signal},
    );
    canvas.addEventListener(
      'pointermove',
      ({pointerId, clientX, clientY}) => {
        if (this.#thumb?.id !== pointerId) return;
        this.#thumb.dx = clientX - this.#thumb.x;
        this.#thumb.dy = clientY - this.#thumb.y;
      },
      {signal},
    );
    for (const end of ['pointerup', 'pointercancel']) {
      canvas.addEventListener(
        end,
        (event) => {
          if (this.#thumb?.id === (event as PointerEvent).pointerId) this.#thumb = undefined;
        },
        {signal},
      );
    }
  }

  #letGo(): void {
    this.#keys.clear();
    this.#thumb = undefined;
  }

  read(): Grip {
    const held = (...codes: string[]): number => (codes.some((code) => this.#keys.has(code)) ? 1 : 0);
    const jump = this.#jump;
    this.#jump = false;
    if (this.#keys.size > 0 || this.#thumb) this.touchedAt = performance.now();
    const clamp = (value: number) => Math.min(1, Math.max(-1, value));
    // a thumb on the glass drives by itself, and brakes when it is drawn far down
    const thumb = this.#thumb
      ? {steer: clamp(this.#thumb.dx / LOCK), throttle: this.#thumb.dy > LOCK ? -1 : 1}
      : {steer: 0, throttle: 0};
    return {
      steer: clamp(held('KeyD', 'ArrowRight') - held('KeyA', 'ArrowLeft') + thumb.steer),
      throttle: clamp(held('KeyW', 'ArrowUp') - held('KeyS', 'ArrowDown') + thumb.throttle),
      drift: held('Space') === 1,
      boost: held('ShiftLeft', 'ShiftRight') === 1,
      jump,
    };
  }

  dispose(): void {
    this.#listeners.abort();
  }
}
