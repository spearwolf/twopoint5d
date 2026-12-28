import {ignoredKey} from '../utils/demoKeys';
import type {Wish} from './drive';

const GAS: Readonly<Record<string, number>> = {ArrowUp: 1, KeyW: 1, ArrowDown: -1, KeyS: -1};
const TURN: Readonly<Record<string, number>> = {ArrowRight: 1, KeyD: 1, ArrowLeft: -1, KeyA: -1};

/** how far a thumb goes for the whole of a wish, in CSS pixels */
const THROW = 70;

/** The hand on the bar: keys, and on a touch screen a thumb anywhere on the canvas. */
export class Controls {
  /** performance.now() of the last time somebody drove. */
  touchedAt = Number.NEGATIVE_INFINITY;
  readonly #held = new Set<string>();
  readonly #listening = new AbortController();
  #thumb: {id: number; x: number; y: number; gas: number; turn: number} | undefined;

  /** @param press the keys that are pressed once, by their code */
  constructor(canvas: HTMLCanvasElement, press: Readonly<Record<string, () => void>>) {
    const {signal} = this.#listening;
    addEventListener(
      'keydown',
      (event) => {
        const {code} = event;
        const steers = code in GAS || code in TURN;
        if ((!steers && !(code in press)) || ignoredKey(event)) return;
        // the arrows on the slider of time are the slider's
        if (event.target instanceof HTMLInputElement) return;
        event.preventDefault();
        this.touchedAt = performance.now();
        if (steers) this.#held.add(code);
        else if (!event.repeat) press[code]!();
      },
      {signal},
    );
    addEventListener('keyup', ({code}) => this.#held.delete(code), {signal});
    addEventListener('blur', () => this.#held.clear(), {signal});
    canvas.addEventListener(
      'pointerdown',
      ({pointerId, clientX, clientY}) => {
        if (this.#thumb !== undefined) return;
        this.#thumb = {id: pointerId, x: clientX, y: clientY, gas: 1, turn: 0};
        canvas.setPointerCapture(pointerId);
        this.touchedAt = performance.now();
      },
      {signal},
    );
    canvas.addEventListener(
      'pointermove',
      ({pointerId, clientX, clientY}) => {
        const thumb = this.#thumb;
        if (thumb?.id !== pointerId) return;
        const clamp = (value: number) => Math.max(-1, Math.min(1, value));
        thumb.turn = clamp((clientX - thumb.x) / THROW);
        // held down it goes ahead; pulled down far it goes astern
        thumb.gas = clientY - thumb.y > THROW ? -1 : 1;
      },
      {signal},
    );
    const lift = ({pointerId}: PointerEvent) => {
      if (this.#thumb?.id === pointerId) this.#thumb = undefined;
    };
    canvas.addEventListener('pointerup', lift, {signal});
    canvas.addEventListener('pointercancel', lift, {signal});
  }

  /** What is asked for now. */
  read(): Wish {
    let [gas, turn] = [this.#thumb?.gas ?? 0, this.#thumb?.turn ?? 0];
    for (const code of this.#held) {
      gas += GAS[code] ?? 0;
      turn += TURN[code] ?? 0;
    }
    if (gas !== 0 || turn !== 0) this.touchedAt = performance.now();
    return {gas: Math.sign(gas) * Math.min(1, Math.abs(gas)), turn: Math.max(-1, Math.min(1, turn))};
  }

  dispose(): void {
    this.#listening.abort();
  }
}
