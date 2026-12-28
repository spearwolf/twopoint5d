import {float, texture, vec2} from 'three/tsl';
import {ClampToEdgeWrapping, DataTexture, LinearFilter, type Node, RedFormat, RGFormat, type Texture} from 'three/webgpu';
import {SeededRandom} from '../utils/seededRandom';
import {BURNT, doorstep, HOUSES, insideHouse, KERB, STREET, WAGONS} from './plan';

/** The square of land the picture covers: its middle and its side, in metres. Its outermost texels go on beyond it. */
const [MIDDLE_X, MIDDLE_Z, SIDE] = [0, -72, 256];
const TEXELS = 1024;
const TEXEL = SIDE / TEXELS;
/** how high it is cut */
const STUBBLE = 0.07;

const {abs, floor, hypot, min, max} = Math;
const smooth = (a: number, b: number, v: number): number => {
  const t = min(1, max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** A noise by place, 0 to 1, whose spots are about `size` metres wide. */
const patches = (seed: number, size: number): ((x: number, z: number) => number) => {
  const dice = new SeededRandom(seed);
  const cells = Float32Array.from({length: 4096}, () => dice.next());
  const at = (i: number, k: number): number => cells[(((k & 63) << 6) | (i & 63)) >>> 0]!;
  return (x, z) => {
    const [u, v] = [x / size, z / size];
    const [i, k] = [floor(u), floor(v)];
    const [s, t] = [smooth(0, 1, u - i), smooth(0, 1, v - k)];
    const near = at(i, k) * (1 - s) + at(i + 1, k) * s;
    const far = at(i, k + 1) * (1 - s) + at(i + 1, k + 1) * s;
    return near * (1 - t) + far * t;
  };
};

/**
 * How high the grass grows, place by place: a picture of the land from above, held on the CPU and handed to the shaders. The
 * meadow grows by it, the mower cuts into it, the ground shows through where it is low, and the combers hide only where it is
 * high. A field of its own that says what grows where is all a `GrassField` needs for a mown lane.
 */
export class Lawn {
  readonly #growth = new Uint8Array(TEXELS * TEXELS);
  readonly #picture = new DataTexture(this.#growth, TEXELS, TEXELS, RedFormat);
  readonly #soil: DataTexture;
  readonly #grown: Uint8Array;
  #changed = false;

  constructor() {
    const soil = new Uint8Array(TEXELS * TEXELS * 2);
    const [broad, small] = [patches(3, 17), patches(5, 3.1)];
    const steps = HOUSES.map((house) => doorstep(house, 6.6));
    for (let k = 0; k < TEXELS; k++) {
      for (let i = 0; i < TEXELS; i++) {
        const x = MIDDLE_X + (i + 0.5 - TEXELS / 2) * TEXEL;
        const z = MIDDLE_Z + (k + 0.5 - TEXELS / 2) * TEXEL;
        const uneven = broad(x, z) * 0.6 + small(x, z) * 0.4;
        const lawn = 0.72 + 0.36 * uneven;
        // it has come up through the broken street as well, but not everywhere, and not as high
        const street = 1 - smooth(STREET - 0.6, KERB, abs(x));
        let weeds = 0.72 * smooth(0.22, 0.62, small(x + 40, z) * 0.55 + broad(x, z + 9) * 0.45);
        // around what was left standing it is thickest
        for (const wagon of WAGONS) weeds = max(weeds, 0.8 * (1 - smooth(1.8, 4.2 + uneven, hypot(x - wagon.x, z - wagon.z))));
        let growth = lawn * (1 - street) + weeds * street;
        growth *= 1 - smooth(-0.6, 0.1, insideHouse(x, z).depth);
        for (const step of steps) growth *= smooth(0.9, 2.2 + uneven, hypot(x - step.x, z - step.z));
        let ash = 0;
        for (const spot of BURNT) {
          const away = hypot(x - spot.x, z - spot.z) + (uneven - 0.5) * 3.2;
          ash = max(ash, 1 - smooth(spot.radius - 0.7, spot.radius + 0.9, away));
        }
        growth *= 1 - smooth(0.1, 0.7, ash);
        const at = k * TEXELS + i;
        this.#growth[at] = Math.round(255 * min(1, growth));
        soil[at * 2] = Math.round(255 * street);
        soil[at * 2 + 1] = Math.round(255 * ash);
      }
    }
    this.#grown = this.#growth.slice();
    this.#soil = new DataTexture(soil, TEXELS, TEXELS, RGFormat);
    for (const picture of [this.#picture, this.#soil]) {
      picture.minFilter = picture.magFilter = LinearFilter;
      picture.wrapS = picture.wrapT = ClampToEdgeWrapping;
      picture.needsUpdate = true;
    }
  }

  #read = (picture: Texture, xz: Node<'vec2'>) =>
    texture(picture, xz.sub(vec2(MIDDLE_X, MIDDLE_Z)).div(SIDE).add(0.5)).level(float(0));

  /** For the `height` of the meadow: 0 bare ground to 1 full grown. */
  growthNode = (xz: Node<'vec2'>): Node<'float'> => this.#read(this.#picture, xz).r;

  /** What the ground is made of where no grass hides it: x the street, y ash. */
  soilNode = (xz: Node<'vec2'>): Node<'vec2'> => this.#read(this.#soil, xz).rg;

  /** The same height on the CPU: what is below a third hides nobody. */
  growthAt(x: number, z: number): number {
    const i = min(TEXELS - 1, max(0, floor((x - MIDDLE_X) / TEXEL + TEXELS / 2)));
    const k = min(TEXELS - 1, max(0, floor((z - MIDDLE_Z) / TEXEL + TEXELS / 2)));
    return this.#growth[k * TEXELS + i]! / 255;
  }

  /** Mows what stands within `radius` of a place. Answers how much came down, 0 where it was short already. */
  mow(x: number, z: number, radius: number): number {
    const [u, v, r] = [(x - MIDDLE_X) / TEXEL + TEXELS / 2, (z - MIDDLE_Z) / TEXEL + TEXELS / 2, radius / TEXEL];
    let cut = 0;
    for (let k = max(0, floor(v - r)); k <= min(TEXELS - 1, v + r); k++) {
      for (let i = max(0, floor(u - r)); i <= min(TEXELS - 1, u + r); i++) {
        const left = STUBBLE * 255 + 255 * smooth(r - 1, r + 0.5, hypot(i + 0.5 - u, k + 0.5 - v));
        const at = k * TEXELS + i;
        const stands = this.#growth[at]!;
        if (stands <= left) continue;
        this.#growth[at] = left;
        cut += (stands - left) / 255;
      }
    }
    if (cut > 0) this.#changed = true;
    return cut;
  }

  /** Lets everything grow back. */
  regrow(): void {
    this.#growth.set(this.#grown);
    this.#changed = true;
  }

  /** Hands what was cut since the last call to the GPU; once per frame. */
  update(): void {
    if (!this.#changed) return;
    this.#changed = false;
    this.#picture.needsUpdate = true;
  }

  dispose(): void {
    this.#picture.dispose();
    this.#soil.dispose();
  }
}
