import {type ObjectSquare, ObjectSquares, type PlantingBudget, SquareWindow} from '@spearwolf/twopoint5d';
import {float, mix, smoothstep, texture, uniform, vec2} from 'three/tsl';
import {DataTexture, LinearFilter, type Node, RedFormat, RepeatWrapping, RGFormat, type Texture, Vector2} from 'three/webgpu';
import {SeededRandom} from '../utils/seededRandom';
import type {N} from './light';
import {doorstep, houseNear, insideHouse, KERB, type Plot, plotsAround, STREET, STREETS, streetOf} from './plan';

/** The side of the land the picture has room for, in metres, and of the squares it is sown in. */
const [SIDE, SQUARE] = [256, 16];
const TEXELS = 1024;
const TEXEL = SIDE / TEXELS;
/** the texels along a square */
const CELLS = SQUARE / TEXEL;
/** a square less than the picture has room for, so that no two of those that stand share a place in it */
const VIEW = SIDE - SQUARE;
/** from how far around the walker the picture fades into what a lawn is like in general, and where it has */
const [FADES, FADED] = [88, 112];
/** how high it is cut */
const STUBBLE = 0.07;

const {abs, floor, hypot, min, max, round} = Math;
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
const [broad, small] = [patches(3, 17), patches(5, 3.1)];

/** what grew at a place before anybody came with a mower, and what the ground is made of there */
const grown = {height: 0, street: 0, ash: 0};
const grow = (x: number, z: number, plots: readonly Plot[]): typeof grown => {
  const uneven = broad(x, z) * 0.6 + small(x, z) * 0.4;
  const lawn = 0.72 + 0.36 * uneven;
  // it has come up through the broken street as well, but not everywhere, and not as high
  const street = 1 - smooth(STREET - 0.6, KERB, abs(x - streetOf(x) * STREETS));
  let weeds = street > 0 ? 0.72 * smooth(0.22, 0.62, small(x + 40, z) * 0.55 + broad(x, z + 9) * 0.45) : 0;
  let ash = 0;
  for (const {wagons, burnt} of plots) {
    // around what was left standing it is thickest
    for (const wagon of wagons) weeds = max(weeds, 0.8 * (1 - smooth(1.8, 4.2 + uneven, hypot(x - wagon.x, z - wagon.z))));
    for (const spot of burnt) {
      const away = hypot(x - spot.x, z - spot.z) + (uneven - 0.5) * 3.2;
      ash = max(ash, 1 - smooth(spot.radius - 0.7, spot.radius + 0.9, away));
    }
  }
  let height = lawn * (1 - street) + weeds * street;
  height *= 1 - smooth(-0.6, 0.1, insideHouse(x, z).depth);
  const step = doorstep(houseNear(x, z), 6.6);
  height *= smooth(0.9, 2.2 + uneven, hypot(x - step.x, z - step.z));
  height *= 1 - smooth(0.1, 0.7, ash);
  return Object.assign(grown, {height: min(1, height), street, ash});
};

/** the texel of a place, in a picture that begins anew every `SIDE` metres */
const wrapped = (cell: number): number => cell - TEXELS * floor(cell / TEXELS);
const squareId = (col: number, row: number): string => `${col},${row}`;

/**
 * How high the grass grows, place by place: a picture of the land around the walker, held on the CPU and handed to the shaders.
 * The meadow grows by it, the mower cuts into it, the ground shows through where it is low, and the combers hide only where it
 * is high. A field of its own that says what grows where is all a `GrassField` needs for a mown lane.
 *
 * The land has no end and the picture has: it repeats, and every place of the land has its texel in it for good. An
 * `ObjectSquares` whose squares are no objects but pieces of the picture sows what comes near over what fell behind, and what
 * was mown there is remembered until one comes back.
 */
export class Lawn {
  readonly #growth = new Uint8Array(TEXELS * TEXELS);
  readonly #soil = new Uint8Array(TEXELS * TEXELS * 2);
  readonly #picture = new DataTexture(this.#growth, TEXELS, TEXELS, RedFormat);
  readonly #ground = new DataTexture(this.#soil, TEXELS, TEXELS, RGFormat);
  readonly #squares: ObjectSquares;
  readonly #window: SquareWindow;
  /** the squares that are in the picture, and those of them the mower was in */
  readonly #sown = new Set<string>();
  readonly #mown = new Set<string>();
  /** what the mower left of the squares behind: all that is ever kept, 4 kB for each square somebody has mown in */
  readonly #kept = new Map<string, Uint8Array>();
  readonly #middle = uniform(new Vector2());
  #changed = false;
  #sowed = false;

  constructor(budget?: PlantingBudget) {
    for (const picture of [this.#picture, this.#ground]) {
      picture.minFilter = picture.magFilter = LinearFilter;
      picture.wrapS = picture.wrapT = RepeatWrapping;
      picture.needsUpdate = true;
    }
    this.#squares = new ObjectSquares((square) => this.#sow(square), budget ? {budget} : {});
    this.#window = new SquareWindow(this.#squares, {tileSize: SQUARE, view: VIEW});
  }

  /** The squares of the picture that were mown and lie behind. */
  get kept(): number {
    return this.#kept.size;
  }

  /** Moves the picture along; the budget sows what comes into it. */
  follow(x: number, z: number): void {
    this.#window.follow(x, z);
    this.#middle.value.set(x, z);
  }

  #sow({col, row, x, z, onFree}: ObjectSquare): void {
    const id = squareId(col, row);
    const kept = this.#kept.get(id);
    const plots = plotsAround(x, z, x + SQUARE, z + SQUARE);
    const [left, top] = [wrapped(col * CELLS), wrapped(row * CELLS)];
    for (let k = 0; k < CELLS; k++) {
      for (let i = 0; i < CELLS; i++) {
        const {height, street, ash} = grow(x + (i + 0.5) * TEXEL, z + (k + 0.5) * TEXEL, plots);
        const at = (top + k) * TEXELS + left + i;
        this.#growth[at] = kept ? kept[k * CELLS + i]! : round(255 * height);
        this.#soil[at * 2] = round(255 * street);
        this.#soil[at * 2 + 1] = round(255 * ash);
      }
    }
    this.#sown.add(id);
    if (kept) this.#mown.add(id);
    this.#kept.delete(id);
    this.#changed = this.#sowed = true;
    onFree(() => {
      this.#sown.delete(id);
      if (!this.#mown.delete(id)) return;
      const cut = new Uint8Array(CELLS * CELLS);
      for (let k = 0; k < CELLS; k++) {
        const from = (top + k) * TEXELS + left;
        cut.set(this.#growth.subarray(from, from + CELLS), k * CELLS);
      }
      this.#kept.set(id, cut);
    });
  }

  /** 0 where the picture holds the land, 1 where it is too far away for it */
  #beyond = (xz: N): N => smoothstep(FADES, FADED, xz.distance(this.#middle));
  /** 1 on a street, 0 beside it, at any distance */
  #streetAt = (xz: N): N =>
    float(1).sub(smoothstep(STREET - 0.6, KERB, xz.x.sub(xz.x.div(STREETS).add(0.5).floor().mul(STREETS)).abs()));
  #read = (picture: Texture, xz: N): N => texture(picture, xz.div(SIDE)).level(float(0));

  /** For the `growth` of the meadow: 0 bare ground to 1 full grown. */
  growthNode = (xz: Node<'vec2'>): Node<'float'> =>
    mix(this.#read(this.#picture, xz).r, mix(float(0.9), float(0.36), this.#streetAt(xz)), this.#beyond(xz)) as N;

  /** What the ground is made of where no grass hides it: x the street, y ash. */
  soilNode = (xz: Node<'vec2'>): Node<'vec2'> =>
    mix(this.#read(this.#ground, xz).rg, vec2(this.#streetAt(xz), 0), this.#beyond(xz)) as N;

  /** The same height on the CPU, at any place: what is below a third hides nobody. */
  growthAt(x: number, z: number): number {
    if (!this.#sown.has(squareId(floor(x / SQUARE), floor(z / SQUARE)))) return grow(x, z, plotsAround(x, z, x, z)).height;
    return this.#growth[wrapped(floor(z / TEXEL)) * TEXELS + wrapped(floor(x / TEXEL))]! / 255;
  }

  /** Mows what stands within `radius` of a place. Answers how much came down, 0 where it was short already. */
  mow(x: number, z: number, radius: number): number {
    const [u, v, r] = [x / TEXEL, z / TEXEL, radius / TEXEL];
    let cut = 0;
    for (let k = floor(v - r); k <= v + r; k++) {
      for (let i = floor(u - r); i <= u + r; i++) {
        const id = squareId(floor(i / CELLS), floor(k / CELLS));
        if (!this.#sown.has(id)) continue;
        const left = STUBBLE * 255 + 255 * smooth(r - 1, r + 0.5, hypot(i + 0.5 - u, k + 0.5 - v));
        const at = wrapped(k) * TEXELS + wrapped(i);
        const stands = this.#growth[at]!;
        if (stands <= left) continue;
        this.#growth[at] = left;
        this.#mown.add(id);
        cut += (stands - left) / 255;
      }
    }
    if (cut > 0) this.#changed = true;
    return cut;
  }

  /** Lets everything grow back, the nearest first. */
  regrow(): void {
    this.#kept.clear();
    this.#mown.clear();
    this.#window.map.clearTiles();
  }

  /** Hands what was sown and cut since the last call to the GPU; once per frame. */
  update(): void {
    if (this.#changed) this.#picture.needsUpdate = true;
    if (this.#sowed) this.#ground.needsUpdate = true;
    this.#changed = this.#sowed = false;
  }

  dispose(): void {
    this.#window.dispose();
    this.#squares.dispose();
    this.#picture.dispose();
    this.#ground.dispose();
  }
}
