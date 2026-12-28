import {dot, float, length, mix, mx_noise_float, smoothstep, step, uniform, vec3} from 'three/tsl';
import {Vector2, Vector3} from 'three/webgpu';

/** The types of three's nodes are lost at every swizzle; the shaders of the demo name their nodes plainly. */
export type N = any;

/** the way from one age into the next takes this many seconds */
const SECONDS = 7;
/** how far the front runs: past the last tower that is seen */
const REACH = 300;

/**
 * The front of time. It runs over the city as a circle that starts at the boat: inside it is the new age already,
 * outside still the old one. What is built of pieces asks {@link presence} in the vertex stage, what is painted asks
 * {@link weights} for the pixel; the water, which is one body, goes by {@link progress} as a whole.
 */
export class TimeSweep {
  /** The ages as numbers 0 to 2: the one left behind, and the one it is, or is about to be. */
  was: number;
  is: number;
  /** 0 as the front starts to 1 once it has passed everything. */
  progress = 1;

  /** 1 at the age it stands for, 0 at the other two. */
  readonly #from = uniform(new Vector3());
  readonly #to = uniform(new Vector3());
  readonly #origin = uniform(new Vector2());
  readonly #radius = uniform(REACH);
  readonly #running = uniform(0);

  constructor(age: number) {
    this.was = this.is = age;
    this.#from.value.setComponent(age, 1);
    this.#to.value.setComponent(age, 1);
  }

  get travels(): boolean {
    return this.progress < 1;
  }

  /** The age it is around the boat, which the front passes soon after it has started. */
  get around(): number {
    return this.progress > 0.12 ? this.is : this.was;
  }

  /** Sends the front out from a place. While one is on its way it answers `false`. */
  travel(age: number, x: number, z: number): boolean {
    if (this.travels || age === this.is) return false;
    this.was = this.is;
    this.is = age;
    this.progress = 0;
    this.#from.value.copy(this.#to.value);
    this.#to.value.set(0, 0, 0).setComponent(age, 1);
    this.#origin.value.set(x, z);
    this.#show();
    return true;
  }

  update(seconds: number): void {
    if (!this.travels) return;
    this.progress = Math.min(1, this.progress + seconds / SECONDS);
    this.#show();
  }

  /** How much each age counts at a point of the world, as (neon, dead, solar), with a torn edge. */
  weights(at: N): N {
    const ragged = mx_noise_float(at.mul(0.45)).mul(3.5).mul(this.#running);
    return mix(this.#from as N, this.#to as N, step(this.#away(at.xz), (this.#radius as N).add(ragged)));
  }

  /** How much of a piece of the city is there, 0 to 1: `ages` is 1 for each age it belongs to, `centre` its middle. */
  presence(ages: N, centre: N): N {
    // the front takes some metres to pass a piece, which shrinks away or grows meanwhile
    const passed = smoothstep(0, 9, (this.#radius as N).sub(this.#away(centre.xz)).add(4));
    return mix(dot(ages, this.#from as N), dot(ages, this.#to as N), passed);
  }

  /** The light of the front itself on what it passes. */
  edge(at: N): N {
    const off = this.#away(at.xz)
      .sub(this.#radius as N)
      .abs();
    // threads of it, not a pane: a wall that lies along the front is passed over its whole length at once
    const threads = smoothstep(0.16, 0, mx_noise_float(at.mul(1.3)).abs());
    return smoothstep(1.4, 0, off).mul(threads).mul(this.#running);
  }

  /** A colour, or anything else, that differs from age to age. */
  static byAge(weights: N, neon: readonly number[], dead: readonly number[], solar: readonly number[]): N {
    const [a, b, c] = [neon, dead, solar].map((v) => vec3(v[0]!, v[1]!, v[2]!) as N);
    return a.mul(weights.x).add(b.mul(weights.y)).add(c.mul(weights.z));
  }

  #away(xz: N): N {
    return length(xz.sub(this.#origin)) ?? float(0);
  }

  #show(): void {
    const t = this.progress;
    // slowly through the street around the boat, then off to the skyline
    this.#radius.value = this.travels ? REACH * t ** 1.8 : REACH * 4;
    this.#running.value = this.travels ? 1 : 0;
  }
}
