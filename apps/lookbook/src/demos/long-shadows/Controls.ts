import {ignoredKey} from '../utils/demoKeys';

/** pixels a pointer may slip before a tap becomes a drag */
const SLIP = 7;
const DEGREES_PER_PIXEL = 0.16;

/**
 * Keys, mouse and finger. A drag pulls the sun across the sky, a tap names a place to walk to, the right button or Q
 * and E turn the eye, the wheel brings it nearer.
 */
export class Controls {
  readonly #keys = new Set<string>();
  readonly #listeners = new AbortController();
  /** where the pointer went down and what it does since */
  #press: {id: number; x: number; y: number; does: 'tap' | 'sun' | 'look'} | undefined;
  /** the last time anybody touched anything, in the clock of `performance.now()` */
  touchedAt = Number.NEGATIVE_INFINITY;
  onTap: ((x: number, y: number) => void) | undefined;
  onSun: ((way: number, height: number) => void) | undefined;
  onLook: ((turn: number, lift: number) => void) | undefined;
  onZoom: ((factor: number) => void) | undefined;
  onKey: ((code: string) => void) | undefined;

  constructor(canvas: HTMLCanvasElement) {
    const {signal} = this.#listeners;
    window.addEventListener(
      'keydown',
      (event) => {
        if (ignoredKey(event)) return;
        if (!/^(Arrow|Key[WASDQEFM]|Digit[1-4]|Shift)/.test(event.code)) return;
        if (event.code.startsWith('Arrow')) event.preventDefault();
        this.#touch();
        this.#keys.add(event.code);
        if (!event.repeat) this.onKey?.(event.code);
      },
      {signal},
    );
    window.addEventListener('keyup', ({code}) => this.#keys.delete(code), {signal});
    window.addEventListener('blur', () => this.#keys.clear(), {signal});
    canvas.addEventListener(
      'pointerdown',
      ({pointerId, clientX: x, clientY: y, button}) => {
        this.#touch();
        if (this.#press !== undefined) return;
        this.#press = {id: pointerId, x, y, does: button === 0 ? 'tap' : 'look'};
        canvas.setPointerCapture(pointerId);
      },
      {signal},
    );
    canvas.addEventListener(
      'pointermove',
      ({pointerId, clientX, clientY}) => {
        const press = this.#press;
        if (press?.id !== pointerId) return;
        const [dx, dy] = [clientX - press.x, clientY - press.y];
        if (press.does === 'tap' && Math.hypot(dx, dy) < SLIP) return;
        if (press.does === 'tap') press.does = 'sun';
        this.#touch();
        press.x = clientX;
        press.y = clientY;
        if (press.does === 'sun') this.onSun?.(dx * DEGREES_PER_PIXEL, -dy * DEGREES_PER_PIXEL);
        else this.onLook?.(-dx * 0.005, dy * 0.004);
      },
      {signal},
    );
    const letGo = ({pointerId, clientX, clientY, type}: PointerEvent) => {
      if (this.#press?.id !== pointerId) return;
      if (this.#press.does === 'tap' && type === 'pointerup') this.onTap?.(clientX, clientY);
      this.#press = undefined;
    };
    canvas.addEventListener('pointerup', letGo, {signal});
    canvas.addEventListener('pointercancel', letGo, {signal});
    canvas.addEventListener(
      'wheel',
      (event) => {
        event.preventDefault();
        this.#touch();
        this.onZoom?.(Math.exp(event.deltaY * 0.001));
      },
      {signal, passive: false},
    );
    canvas.addEventListener('contextmenu', (event) => event.preventDefault(), {signal});
  }

  #touch(): void {
    this.touchedAt = performance.now();
  }

  #axis(more: readonly string[], less: readonly string[]): number {
    const held = (codes: readonly string[]): number => (codes.some((code) => this.#keys.has(code)) ? 1 : 0);
    return held(more) - held(less);
  }

  /** -1 left to 1 right, against the way the eye looks. */
  get aside(): number {
    return this.#axis(['KeyD', 'ArrowRight'], ['KeyA', 'ArrowLeft']);
  }

  /** -1 back to 1 ahead. */
  get ahead(): number {
    return this.#axis(['KeyW', 'ArrowUp'], ['KeyS', 'ArrowDown']);
  }

  /** -1 to 1: the eye goes around. */
  get turn(): number {
    return this.#axis(['KeyE'], ['KeyQ']);
  }

  get runs(): boolean {
    return this.#axis(['ShiftLeft', 'ShiftRight'], []) === 1;
  }

  dispose(): void {
    this.#listeners.abort();
  }
}
