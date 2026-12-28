import type {Terrain} from '@spearwolf/twopoint5d';
import {abs, color, dot, float, floor, fract, max, mix, smoothstep, step, texture, uniform, vec2, vec3} from 'three/tsl';
import {type Box3, DataTexture, FloatType, NearestFilter, RedFormat, Vector2} from 'three/webgpu';
import {MAGENTA, type N} from './daylight';

/** the sides of the tiles of the three levels, as `Ground` asks for them */
export const TILES = [64, 256, 1024] as const;
/** a window is at most 15 tiles wide, so 16 columns and rows tell all of them apart */
const SIDE = 16;
const GONE = -1000;

/**
 * The land with its workings laid open: every tile in the colour of its level, framed, and flaring up as it arrives.
 * `terrain.onTile` tells which tiles are held; a small texture carries that to the paint.
 */
export class TileChart {
  /** 0 the land as it is painted, 1 the chart */
  readonly open = uniform(0);
  readonly #held = new Float32Array(SIDE * SIDE * TILES.length).fill(GONE);
  readonly #texture = new DataTexture(this.#held, SIDE, SIDE * TILES.length, RedFormat, FloatType);
  /** where the windows of the levels lie around */
  readonly #middle = uniform(new Vector2());
  readonly #time: N;

  constructor(time: N) {
    this.#time = time;
    this.#texture.minFilter = this.#texture.magFilter = NearestFilter;
    this.#texture.needsUpdate = true;
  }

  /** Follows the tiles of a terrain. */
  read(terrain: Terrain): void {
    this.#held.fill(GONE);
    this.#texture.needsUpdate = true;
    terrain.onTile = ({min, max: end}: Box3, arrived) => {
      const side = Math.round(end.x - min.x);
      const level = TILES.indexOf(side as (typeof TILES)[number]);
      if (level < 0) return;
      const [col, row] = [Math.round(min.x / side) & (SIDE - 1), Math.round(min.z / side) & (SIDE - 1)];
      this.#held[(level * SIDE + row) * SIDE + col] = arrived ? this.#time.value : GONE;
      this.#texture.needsUpdate = true;
    };
  }

  /** The windows move with whoever the terrain follows. */
  follow(x: number, z: number): void {
    this.#middle.value.set(x, z);
  }

  /** The colour of the chart over the paint of the ground. */
  over(paint: N, position: N): N {
    const off: N = abs(position.xz.sub(this.#middle));
    const chart = (level: number): {born: N; tone: N} => {
      const at: N = position.xz.div(TILES[level]!);
      const place: N = floor(at).mod(SIDE);
      // outside the window another tile answers to the same column and row
      const inside = step(max(off.x, off.y), TILES[level]! * 7.5);
      const known: N = (
        texture(
          this.#texture,
          place
            .add(0.5)
            .div(SIDE)
            .mul(vec2(1, 1 / TILES.length))
            .add(vec2(0, level / TILES.length)),
        ) as N
      ).level(0).r;
      const born = mix(float(GONE), known, inside);
      const rim: N = float(0.5).sub(abs(fract(at).sub(0.5)));
      const line = smoothstep(0.02, 0.008, rim.x.min(rim.y));
      const age = this.#time.sub(born);
      const flare = smoothstep(2.4, 0, age);
      const tone = mix(color(['#f5e04c', '#1fc3b2', '#5a55d6'][level]!), color(MAGENTA).mul(1.3), flare);
      return {born, tone: mix(tone, vec3(1), line.mul(0.85))};
    };
    const [fine, middle, far] = [chart(0), chart(1), chart(2)];
    const held = (born: N): N => step(GONE + 1, born);
    const tone = mix(mix(far.tone, middle.tone, held(middle.born)), fine.tone, held(fine.born));
    const drawn = dot(paint, vec3(0.35, 0.5, 0.15))
      .mul(1.5)
      .add(0.3);
    return mix(paint, tone.mul(drawn), this.open.mul(0.82));
  }

  dispose(): void {
    this.#texture.dispose();
  }
}
