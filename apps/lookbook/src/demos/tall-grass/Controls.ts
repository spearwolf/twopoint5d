import {ignoredKey} from '../utils/demoKeys';
import {LANDS, type LandName} from './looks';

/** the pixels a thumb travels to full pace, and the turn of the head for a pixel */
const [FULL, TURN] = [62, 0.0042];

export type Command = 'throw' | 'mower' | 'regrow' | LandName;

/** Keys, a pointer that looks around, a thumb on the left half of a touch screen and buttons, read once per frame. */
export class Controls {
  /** when a hand was last on it, in the clock of `performance.now()` */
  touchedAt = Number.NEGATIVE_INFINITY;
  /** where one looks, in radians: around, and down */
  look = Math.PI;
  tilt = 0.1;
  onCommand: ((command: Command) => void) | undefined;
  readonly #keys = new Set<string>();
  readonly #listeners = new AbortController();
  #crouch = false;
  #thumb: {id: number; x: number; y: number; dx: number; dy: number} | undefined;
  #gaze: {id: number; x: number; y: number} | undefined;

  /** `buttons` holds elements with `data-command`, and `data-hold` for what a key does while it is held. */
  constructor(canvas: HTMLCanvasElement, buttons: HTMLElement) {
    const {signal} = this.#listeners;
    const touched = () => {
      this.touchedAt = performance.now();
    };
    const press = (code: string) => {
      touched();
      if (code === 'KeyC' || code === 'Space') this.#crouch = !this.#crouch;
      // whoever wants to run gets up for it
      if (code.startsWith('Shift')) this.#crouch = false;
      this.#keys.add(code);
    };
    window.addEventListener(
      'keydown',
      (event) => {
        if (ignoredKey(event)) return;
        const {code, repeat} = event;
        if (/^(Arrow|Key[WASDC]$|Space$|Shift)/.test(code)) {
          if (code === 'Space' || code.startsWith('Arrow')) event.preventDefault();
          if (!repeat) press(code);
          return;
        }
        if (repeat) return;
        const land = LANDS[Number(/^(?:Digit|Numpad)([1-4])$/.exec(code)?.[1]) - 1];
        const command = land ?? ({KeyF: 'throw', KeyE: 'mower', KeyX: 'regrow'} as const)[code];
        if (command === undefined) return;
        if (!land) touched();
        this.onCommand?.(command);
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
      const command = button.dataset['command'] as Command;
      button.addEventListener(
        'click',
        () => {
          if (!LANDS.includes(command as LandName)) touched();
          this.onCommand?.(command);
        },
        {signal},
      );
    }

    canvas.addEventListener(
      'pointerdown',
      ({pointerId: id, pointerType, clientX: x, clientY: y}) => {
        const walks = pointerType === 'touch' && x < innerWidth * 0.45;
        if (walks ? this.#thumb : this.#gaze) return;
        canvas.setPointerCapture(id);
        if (walks) this.#thumb = {id, x, y, dx: 0, dy: 0};
        else this.#gaze = {id, x, y};
        touched();
      },
      {signal},
    );
    canvas.addEventListener(
      'pointermove',
      ({pointerId, clientX, clientY}) => {
        if (this.#thumb?.id === pointerId) {
          this.#thumb.dx = clientX - this.#thumb.x;
          this.#thumb.dy = clientY - this.#thumb.y;
        } else if (this.#gaze?.id === pointerId) {
          this.look -= (clientX - this.#gaze.x) * TURN;
          this.tilt = Math.min(0.9, Math.max(-0.22, this.tilt + (clientY - this.#gaze.y) * TURN * 0.8));
          this.#gaze.x = clientX;
          this.#gaze.y = clientY;
          touched();
        }
      },
      {signal},
    );
    for (const end of ['pointerup', 'pointercancel'] as const) {
      canvas.addEventListener(
        end,
        ({pointerId}) => {
          if (this.#thumb?.id === pointerId) this.#thumb = undefined;
          if (this.#gaze?.id === pointerId) this.#gaze = undefined;
        },
        {signal},
      );
    }
  }

  #letGo(): void {
    this.#keys.clear();
    this.#thumb = this.#gaze = undefined;
  }

  /** Whether one creeps: a key turns it on and off. */
  get crouch(): boolean {
    return this.#crouch;
  }

  /** Turned on while the key to run is held, one stays up: that key may be the one the player takes over with. */
  set crouch(on: boolean) {
    this.#crouch = on && !this.#runs;
  }

  get #runs(): boolean {
    return this.#keys.has('ShiftLeft') || this.#keys.has('ShiftRight');
  }

  /** The way that is asked for, over the ground and by where one looks. */
  read(wish: {x: number; z: number; run: boolean; crouch: boolean}): void {
    const held = (...codes: string[]): number => (codes.some((code) => this.#keys.has(code)) ? 1 : 0);
    if (this.#keys.size > 0 || this.#thumb) this.touchedAt = performance.now();
    let ahead = held('KeyW', 'ArrowUp') - held('KeyS', 'ArrowDown');
    let right = held('KeyD', 'ArrowRight') - held('KeyA', 'ArrowLeft');
    if (this.#thumb) {
      ahead -= this.#thumb.dy / FULL;
      right += this.#thumb.dx / FULL;
    }
    const long = Math.max(1, Math.hypot(ahead, right));
    const [sin, cos] = [Math.sin(this.look), Math.cos(this.look)];
    wish.x = (sin * ahead - cos * right) / long;
    wish.z = (cos * ahead + sin * right) / long;
    wish.run = this.#runs;
    wish.crouch = this.#crouch;
  }

  dispose(): void {
    this.#listeners.abort();
  }
}
