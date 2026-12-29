import {abs, max, mul, smoothstep, sub, texture, uniform} from 'three/tsl';
import {
  CustomBlending,
  LinearFilter,
  MaxEquation,
  OneFactor,
  LinearMipmapLinearFilter,
  type Node,
  OrthographicCamera,
  RedFormat,
  RenderTarget,
  UnsignedByteType,
  Vector2,
} from 'three/webgpu';

/** The material parameters of everything drawn into a map: blended by the larger value, so that two shadows over each other are no darker than one. */
export const BLEND_BY_MAX = {
  transparent: true,
  blending: CustomBlending,
  blendEquation: MaxEquation,
  blendEquationAlpha: MaxEquation,
  // WebGPU takes no other factors with max
  blendSrc: OneFactor,
  blendDst: OneFactor,
  blendSrcAlpha: OneFactor,
  blendDstAlpha: OneFactor,
} as const;

/** A camera sunk below this share of a step shrinks the near map; hovering at a step does not redraw it in full. */
const SHRINK_BELOW = 0.85;

/** The share of its half up to which the near and the middle map are read alone; from there they fade into the next map out. */
export const READ_ALONE = 0.7;

/** One map of the shadows: a square of ground seen from straight above, 1 in shadow, 0 in the sun. */
export class ShadeMap {
  readonly target: RenderTarget;
  readonly camera: OrthographicCamera;
  /** Draw at the next chance. */
  dirty = true;
  /** Draw once 250 ms have passed since `drawnAt`. */
  pending = false;
  /** Something changed where the next map in is read alone: draw once that one moves. */
  stale = false;
  drawnAt = Number.NEGATIVE_INFINITY;
  readonly #mapSize: number;
  readonly #center = uniform(new Vector2());
  readonly #halfSide = uniform(1);
  #centerX = 0;
  #centerZ = 0;
  #placed = false;

  constructor(mapSize: number, half: number, samples: 0 | 4) {
    this.#mapSize = mapSize;
    this.target = new RenderTarget(mapSize, mapSize, {
      format: RedFormat,
      type: UnsignedByteType,
      depthBuffer: false,
      samples,
      // a multisampled target gets no mipmaps: WebGL 2 leaves them empty after the resolve
      generateMipmaps: samples === 0,
      minFilter: samples === 0 ? LinearMipmapLinearFilter : LinearFilter,
    });
    // straight down, +x to the right and -z up: the texture is the ground as a map
    this.camera = new OrthographicCamera(-1, 1, 1, -1, 0, 200);
    this.camera.up.set(0, 0, -1);
    this.#resize(half);
    this.#placeAt(0, 0);
  }

  get half(): number {
    return this.#halfSide.value;
  }

  get centerX(): number {
    return this.#centerX;
  }

  get centerZ(): number {
    return this.#centerZ;
  }

  /** Moves onto the texel grid once (x, z) is `redraw`, and a texel at least, from the centre; at once for another `half`. Sets dirty when it moves or resizes, and answers whether it did. */
  follow(x: number, z: number, half: number, redraw: number): boolean {
    if (half !== this.half) {
      this.#resize(half);
      this.#placed = false;
    }
    const texel = (2 * half) / this.#mapSize;
    // the distance of (x, z), not that of its snapped place: a texel short of the redraw distance stays
    if (this.#placed && Math.hypot(x - this.#centerX, z - this.#centerZ) < Math.max(redraw, texel)) return false;
    this.#placeAt(Math.round(x / texel) * texel, Math.round(z / texel) * texel);
    return true;
  }

  /** Whether a shadow within `reach` of (x, z) touches the square. */
  sees(x: number, z: number, reach: number): boolean {
    const span = this.half + reach;
    return Math.abs(x - this.#centerX) <= span && Math.abs(z - this.#centerZ) <= span;
  }

  /** Whether a shadow within `reach` of (x, z) lies where this map is read alone, so that no map further out shows it. */
  covers(x: number, z: number, reach: number): boolean {
    return Math.max(Math.abs(x - this.#centerX), Math.abs(z - this.#centerZ)) + reach <= READ_ALONE * this.half;
  }

  /** The map at `xz`, a world position on the ground; v of the texture runs along +z, as the camera's down. */
  read(xz: Node<'vec2'>): Node<'float'> {
    const uv = sub(xz, this.#center).div(mul(this.#halfSide, 2)).add(0.5);
    return texture(this.target.texture, uv).r as unknown as Node<'float'>;
  }

  /** 1 within `from · half` of the centre, 0 beyond `to · half`, smooth between (Chebyshev distance). */
  weight(xz: Node<'vec2'>, from: number, to: number): Node<'float'> {
    const off = abs(sub(xz, this.#center));
    return sub(1, smoothstep(mul(this.#halfSide, from), mul(this.#halfSide, to), max(off.x, off.y))) as unknown as Node<'float'>;
  }

  dispose(): void {
    this.target.dispose();
  }

  #resize(half: number): void {
    this.#halfSide.value = half;
    Object.assign(this.camera, {left: -half, right: half, top: half, bottom: -half});
    this.camera.updateProjectionMatrix();
    this.dirty = true;
  }

  #placeAt(x: number, z: number): void {
    this.#placed = true;
    this.#centerX = x;
    this.#centerZ = z;
    this.#center.value.set(x, z);
    this.camera.position.set(x, 100, z);
    this.camera.lookAt(x, 0, z);
    this.camera.updateMatrixWorld();
    this.dirty = true;
  }
}

/** The near half for a camera `height` above the ground, from `current`: `nearHalf · 2^k`, the least step that reaches the camera, at most `farHalf`; shrinks a step only once the camera is below 0.85 of it. */
export function nearHalfFor(height: number, current: number, nearHalf: number, farHalf: number): number {
  const grown = stepFor(height, nearHalf, farHalf);
  return grown >= current ? grown : Math.max(grown, stepFor(height / SHRINK_BELOW, nearHalf, farHalf));
}

// a function of the module, not a closure of nearHalfFor(): a still frame of the map allocates nothing
const stepFor = (height: number, nearHalf: number, farHalf: number): number =>
  Math.min(nearHalf * 2 ** Math.ceil(Math.log2(Math.max(nearHalf, height) / nearHalf)), farHalf);
