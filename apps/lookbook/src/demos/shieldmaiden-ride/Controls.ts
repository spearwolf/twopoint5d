import {ignoredKey} from '../utils/demoKeys';

/** What the hands of the player say in this frame. */
export interface Reins {
  /** -1 left to 1 right, against the way the camera looks */
  x: number;
  /** -1 back to 1 ahead */
  y: number;
  gallop: boolean;
  /** the bow is held drawn */
  draw: boolean;
}

/** radians the view turns per pixel of the pointer */
const LOOK = 0.0026;

/**
 * Keyboard and mouse: WASD or the arrow keys ride, Shift gallops, the mouse looks — captured after a click, or
 * dragged without —, the left button or Space draws the bow and lets go of the string, R has the unicorn rear.
 */
export class Controls {
  readonly #keys = new Set<string>();
  readonly #canvas: HTMLCanvasElement;
  readonly #listeners = new AbortController();
  #button = false;
  #dragging = false;
  #lookX = 0;
  #lookY = 0;
  #wheel = 0;
  /** the last time the player touched anything, in the clock of `performance.now()` */
  touchedAt = Number.NEGATIVE_INFINITY;
  onRear: (() => void) | undefined;

  constructor(canvas: HTMLCanvasElement) {
    this.#canvas = canvas;
    const {signal} = this.#listeners;
    const touched = () => {
      this.touchedAt = performance.now();
    };
    window.addEventListener(
      'keydown',
      (event) => {
        if (ignoredKey(event)) return;
        if (/^(Arrow|Key[WASDR]|Space|Shift)/.test(event.code)) {
          if (event.code === 'Space' || event.code.startsWith('Arrow')) event.preventDefault();
          touched();
          if (event.code === 'KeyR' && !event.repeat) this.onRear?.();
          this.#keys.add(event.code);
        }
      },
      {signal},
    );
    window.addEventListener('keyup', ({code}) => this.#keys.delete(code), {signal});
    window.addEventListener('blur', () => this.#letGo(), {signal});
    canvas.addEventListener(
      'pointerdown',
      (event) => {
        touched();
        if (event.button === 0) {
          // the first click takes the pointer, the next ones the bow
          if (this.captured || event.pointerType !== 'mouse') this.#button = true;
          else canvas.requestPointerLock?.();
        }
        if (!this.captured) {
          this.#dragging = true;
          canvas.setPointerCapture(event.pointerId);
        }
      },
      {signal},
    );
    window.addEventListener(
      'pointerup',
      () => {
        this.#button = false;
        this.#dragging = false;
      },
      {signal},
    );
    window.addEventListener(
      'pointermove',
      ({movementX, movementY}) => {
        if (!this.captured && !this.#dragging) return;
        touched();
        this.#lookX += movementX * LOOK;
        this.#lookY += movementY * LOOK;
      },
      {signal},
    );
    canvas.addEventListener(
      'wheel',
      (event) => {
        event.preventDefault();
        touched();
        this.#wheel += event.deltaY;
      },
      {signal, passive: false},
    );
    canvas.addEventListener('contextmenu', (event) => event.preventDefault(), {signal});
  }

  /** whether the canvas holds the pointer */
  get captured(): boolean {
    return document.pointerLockElement === this.#canvas;
  }

  #letGo(): void {
    this.#keys.clear();
    this.#button = this.#dragging = false;
  }

  read(): Reins {
    const held = (...codes: string[]): number => (codes.some((code) => this.#keys.has(code)) ? 1 : 0);
    return {
      x: held('KeyD', 'ArrowRight') - held('KeyA', 'ArrowLeft'),
      y: held('KeyW', 'ArrowUp') - held('KeyS', 'ArrowDown'),
      gallop: held('ShiftLeft', 'ShiftRight') === 1,
      draw: this.#button || held('Space') === 1,
    };
  }

  /** How far the view was turned since the last call, in radians, and the wheel in its own units. */
  takeLook(): {x: number; y: number; wheel: number} {
    const look = {x: this.#lookX, y: this.#lookY, wheel: this.#wheel};
    this.#lookX = this.#lookY = this.#wheel = 0;
    return look;
  }

  dispose(): void {
    this.#listeners.abort();
    if (this.captured) document.exitPointerLock();
  }
}
