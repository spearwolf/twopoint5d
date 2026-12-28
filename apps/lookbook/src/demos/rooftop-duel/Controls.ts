import {ignoredKey} from '../utils/demoKeys';
import type {Wishes} from './moves';

const WAYS: Readonly<Record<string, number>> = {ArrowLeft: -1, KeyA: -1, ArrowRight: 1, KeyD: 1};
const ACTS = {
  ArrowUp: 'jump',
  KeyW: 'jump',
  Space: 'jump',
  KeyJ: 'punch',
  KeyX: 'punch',
  KeyK: 'kick',
  KeyC: 'kick',
  KeyL: 'dash',
  ShiftLeft: 'dash',
  ShiftRight: 'dash',
} as const satisfies Record<string, Act>;

export type Act = 'jump' | 'punch' | 'kick' | 'dash';

/** a thumb that has moved this far, in CSS pixels, walks */
const DEAD_ZONE = 14;
/** and this far up it jumps */
const FLICK = 46;

/** Keys, and on a touch screen a thumb anywhere on the picture with a button for each move. */
export class Controls {
  /** performance.now() of the last time somebody played */
  lastUsedAt = Number.NEGATIVE_INFINITY;

  readonly #held = new Set<string>();
  readonly #asked = new Set<Act>();
  readonly #listening = new AbortController();
  #thumb: {id: number; x: number; y: number; hasJumped: boolean} | undefined;
  #stick = 0;

  constructor(canvas: HTMLCanvasElement, buttons: Iterable<HTMLElement>) {
    const {signal} = this.#listening;
    addEventListener(
      'keydown',
      (event) => {
        const {code} = event;
        const act = (ACTS as Record<string, Act | undefined>)[code];
        if ((act === undefined && !(code in WAYS)) || ignoredKey(event)) return;
        event.preventDefault();
        this.#used();
        if (event.repeat) return;
        this.#held.add(code);
        if (act !== undefined) this.#asked.add(act);
      },
      {signal},
    );
    addEventListener('keyup', ({code}) => this.#held.delete(code), {signal});
    addEventListener('blur', () => this.#letGo(), {signal});

    canvas.addEventListener(
      'pointerdown',
      (event) => {
        if (event.pointerType === 'mouse' || this.#thumb != null) return;
        this.#used();
        this.#thumb = {id: event.pointerId, x: event.clientX, y: event.clientY, hasJumped: false};
        canvas.setPointerCapture(event.pointerId);
      },
      {signal},
    );
    canvas.addEventListener(
      'pointermove',
      ({pointerId, clientX, clientY}) => {
        const thumb = this.#thumb;
        if (thumb?.id !== pointerId) return;
        this.#used();
        const x = clientX - thumb.x;
        this.#stick = Math.abs(x) > DEAD_ZONE ? Math.sign(x) : 0;
        if (thumb.y - clientY > FLICK && !thumb.hasJumped) {
          thumb.hasJumped = true;
          this.#asked.add('jump');
        }
      },
      {signal},
    );
    const lift = ({pointerId}: PointerEvent) => {
      if (this.#thumb?.id !== pointerId) return;
      this.#thumb = undefined;
      this.#stick = 0;
    };
    canvas.addEventListener('pointerup', lift, {signal});
    canvas.addEventListener('pointercancel', lift, {signal});
    for (const button of buttons) {
      button.addEventListener(
        'pointerdown',
        (event) => {
          event.preventDefault();
          this.#used();
          this.#asked.add(button.dataset['act'] as Act);
        },
        {signal},
      );
    }
  }

  /** What is asked for since the last call. */
  take(): Wishes {
    let way = this.#stick;
    for (const code of this.#held) way += WAYS[code] ?? 0;
    if (way !== 0) this.#used();
    const asked = (act: Act) => this.#asked.has(act);
    const wishes = {way: Math.sign(way), jump: asked('jump'), punch: asked('punch'), kick: asked('kick'), dash: asked('dash')};
    this.#asked.clear();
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
    this.#stick = 0;
  }
}
