import {LAND, LANDS, type LandName} from './looks';

/** What the field device shows. */
export interface Reading {
  readonly blades: number;
  /** what the graphics card took for a frame lately, in milliseconds; none where it does not say */
  readonly gpu: number | undefined;
  /** the time from the last frame to this one, in milliseconds */
  readonly frame: number;
  /** the wind where the scavenger stands, 0 to 1 */
  readonly gust: number;
  readonly line: string;
  readonly alarm: boolean;
}

const digits = new Intl.NumberFormat('en', {maximumFractionDigits: 0});

/** The field device in the corner: the blades and what they cost, the dial of the wind, and one button for each land. */
export class Device {
  readonly #find: (name: string) => HTMLElement;
  readonly #listeners = new AbortController();
  #needle = 0;
  #since = 1;
  /** the time of a frame, evened out */
  #frame = 0;

  constructor(root: HTMLElement, onQuality: (quality: number) => void) {
    this.#find = (name) => root.querySelector<HTMLElement>(`[data-${name}]`)!;
    const slider = root.querySelector<HTMLInputElement>('[data-quality]')!;
    slider.addEventListener(
      'input',
      () => {
        this.#find('share').textContent = slider.value;
        onQuality(Number(slider.value) / 100);
      },
      {signal: this.#listeners.signal},
    );
  }

  /** Sets the slider, as a hand would. */
  set quality(quality: number) {
    const slider = this.#find('quality') as HTMLInputElement;
    slider.value = String(Math.round(quality * 100));
    slider.dispatchEvent(new Event('input'));
  }

  show(land: LandName): void {
    this.#find('land').textContent = LAND[land].title;
    this.#find('note').textContent = LAND[land].note;
    for (const name of LANDS)
      document.querySelector(`[data-command="${name}"]`)?.setAttribute('aria-pressed', String(name === land));
  }

  update({blades, gpu, frame, gust, line, alarm}: Reading, seconds: number): void {
    // a needle has weight: it swings past the gust and comes back
    this.#needle += (gust - this.#needle) * (1 - Math.exp(-7 * seconds));
    this.#find('needle').style.rotate = `${-120 + 240 * this.#needle}deg`;
    this.#frame += (frame - this.#frame) * (this.#frame === 0 ? 1 : 0.1);
    this.#since += seconds;
    if (this.#since < 0.25) return;
    this.#since = 0;
    this.#find('blades').textContent = digits.format(blades);
    this.#find('clock').textContent = gpu === undefined ? 'frame ms' : 'gpu ms';
    this.#find('frame').textContent = (gpu ?? this.#frame).toFixed(1);
    const text = this.#find('line');
    if (text.textContent !== line) text.textContent = line;
    text.toggleAttribute('data-alarm', alarm);
  }

  dispose(): void {
    this.#listeners.abort();
  }
}
