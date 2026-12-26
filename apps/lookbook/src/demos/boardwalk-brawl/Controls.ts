import {ignoredKey} from '../utils/demoKeys';
import type {Wishes} from './Boxer';

const DIRECTIONS: Readonly<Record<string, readonly [along: number, deep: number]>> = {
  ArrowLeft: [-1, 0],
  KeyA: [-1, 0],
  ArrowRight: [1, 0],
  KeyD: [1, 0],
  ArrowUp: [0, 1],
  KeyW: [0, 1],
  ArrowDown: [0, -1],
  KeyS: [0, -1],
};
const PUNCH: ReadonlySet<string> = new Set(['KeyJ', 'KeyX', 'Enter']);
const JUMP: ReadonlySet<string> = new Set(['Space', 'KeyK']);

/** a thumb that has moved this far, in CSS pixels, walks */
const DEAD_ZONE = 14;

/** Keys, and on a touch screen a thumb anywhere on the canvas, with a button for each fist and foot. */
export class Controls {
  /** performance.now() of the last time somebody played */
  lastUsedAt = Number.NEGATIVE_INFINITY;

  readonly #held = new Set<string>();
  readonly #listening = new AbortController();
  #thumb: {id: number; x: number; y: number} | undefined;
  #stick: [along: number, deep: number] = [0, 0];
  #jump = false;
  #punch = false;

  constructor(canvas: HTMLCanvasElement, buttons: {punch: HTMLElement; jump: HTMLElement}) {
    const {signal} = this.#listening;

    addEventListener(
      'keydown',
      (event) => {
        const {code} = event;
        const known = code in DIRECTIONS || PUNCH.has(code) || JUMP.has(code);
        if (!known || ignoredKey(event)) return;
        event.preventDefault();
        this.#used();
        if (event.repeat) return;
        this.#held.add(code);
        if (PUNCH.has(code)) this.#punch = true;
        if (JUMP.has(code)) this.#jump = true;
      },
      {signal},
    );
    addEventListener('keyup', ({code}) => this.#held.delete(code), {signal});
    addEventListener('blur', () => this.#letGo(), {signal});

    canvas.addEventListener(
      'pointerdown',
      (event) => {
        this.#used();
        if (event.pointerType === 'mouse') {
          this.#punch = true;
          return;
        }
        if (this.#thumb != null) return;
        this.#thumb = {id: event.pointerId, x: event.clientX, y: event.clientY};
        canvas.setPointerCapture(event.pointerId);
      },
      {signal},
    );
    canvas.addEventListener(
      'pointermove',
      ({pointerId, clientX, clientY}) => {
        if (this.#thumb?.id !== pointerId) return;
        const x = clientX - this.#thumb.x;
        const y = this.#thumb.y - clientY;
        this.#used();
        // eight ways, as on the stick of the cabinet
        const far = Math.hypot(x, y);
        const way = (value: number) => (far > DEAD_ZONE && Math.abs(value) > far * 0.38 ? Math.sign(value) : 0);
        this.#stick = [way(x), way(y)];
      },
      {signal},
    );
    const lift = ({pointerId}: PointerEvent) => {
      if (this.#thumb?.id !== pointerId) return;
      this.#thumb = undefined;
      this.#stick = [0, 0];
    };
    canvas.addEventListener('pointerup', lift, {signal});
    canvas.addEventListener('pointercancel', lift, {signal});

    const press = (button: HTMLElement, action: () => void) =>
      button.addEventListener(
        'pointerdown',
        (event) => {
          event.preventDefault();
          this.#used();
          action();
        },
        {signal},
      );
    press(buttons.punch, () => {
      this.#punch = true;
    });
    press(buttons.jump, () => {
      this.#jump = true;
    });
  }

  /** What is asked for since the last call. */
  take(): Wishes {
    let [along, deep] = this.#stick;
    for (const code of this.#held) {
      const way = DIRECTIONS[code];
      if (way == null) continue;
      along += way[0];
      deep += way[1];
    }
    if (along !== 0 || deep !== 0) this.#used();
    const wishes = {along: Math.sign(along), deep: Math.sign(deep), jump: this.#jump, punch: this.#punch};
    this.#jump = this.#punch = false;
    return wishes;
  }

  dispose(): void {
    this.#listening.abort();
  }

  #used(): void {
    this.lastUsedAt = performance.now();
  }

  #letGo(): void {
    this.#held.clear();
    this.#thumb = undefined;
    this.#stick = [0, 0];
  }
}
