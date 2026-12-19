// a texel stays sharp while the square around an object is no higher on the screen than 15/16 of a cell
const SHARP_SHARE = 15 / 16;
// nearer than this many radii an impostor blurs, whatever its cell
const LEAST_REACH = 6;
// a near object goes back to its sprite only beyond this many times its reach, so nothing flickers at the line
const LEAVE_AT = 1.1;

/**
 * @internal The multiple of the radius at which a texel of a sheet of `cellSize` covers `texelZoom`
 * device pixels — `meshDistance()` of the palm grove over the radius —; never below 6.
 *
 * @param fovDegrees the vertical field of view of the camera
 * @param bufferHeight the height of the drawing buffer, in device pixels
 */
export function reachOf(cellSize: number, fovDegrees: number, bufferHeight: number, texelZoom: number): number {
  const sharp = ((2 / (cellSize * SHARP_SHARE)) * (bufferHeight / 2 / Math.tan((fovDegrees * Math.PI) / 360))) / texelZoom;
  return Math.max(sharp, LEAST_REACH);
}

/**
 * @internal The near objects of a field, by object index: those whose sphere centre lies nearer to the
 * camera than `reach` times its radius — 1.1 times for one near already —, the nearest `limit` of them.
 * Every array is reused; one grows only when `count` outgrows it.
 */
export class NearPick {
  readonly #limit: number;
  #near = new Uint8Array(0);
  // the candidates of a pick and their squared distance, by object index
  #order = new Int32Array(0);
  #distance = new Float32Array(0);
  readonly #byDistance = (a: number, b: number): number => this.#distance[a]! - this.#distance[b]!;
  readonly #entered: Int32Array;
  readonly #left: Int32Array;
  #enteredCount = 0;
  #leftCount = 0;
  #stale = true;
  /** How far the camera moves before the next pick runs; set before {@link pick}. */
  step = Number.POSITIVE_INFINITY;
  #atX = 0;
  #atY = 0;
  #atZ = 0;

  constructor(limit: number) {
    this.#limit = limit;
    // no more than limit come near or go off at once
    this.#entered = new Int32Array(limit);
    this.#left = new Int32Array(limit);
  }

  /** Per object index, 1 = near; grown with `count`, an index beyond it is off. */
  get near(): Uint8Array {
    return this.#near;
  }

  /** The object indices that came near with the last change, the first {@link enteredCount}. */
  get entered(): Int32Array {
    return this.#entered;
  }

  get enteredCount(): number {
    return this.#enteredCount;
  }

  /** The object indices that went off with the last change, the first {@link leftCount}. */
  get left(): Int32Array {
    return this.#left;
  }

  get leftCount(): number {
    return this.#leftCount;
  }

  /** Marks the pick stale: the next {@link pick} runs whatever the camera did — a plant, a free, a move, a reach changed. */
  invalidate(): void {
    this.#stale = true;
  }

  /**
   * Picks again when invalidated or when the camera moved {@link step} or more since the last pick. `count`
   * objects: `cx`, `cy`, `cz` the sphere centres, `radius` the sphere radii, `reach` the multiple of
   * each, `hidden` 1 for an object never near.
   *
   * @returns whether the near set changed; {@link entered} and {@link left} hold the change
   */
  pick(
    cam: {readonly x: number; readonly y: number; readonly z: number},
    count: number,
    cx: Float32Array,
    cy: Float32Array,
    cz: Float32Array,
    radius: Float32Array,
    reach: Float32Array,
    hidden: Uint8Array,
  ): boolean {
    // the camera comes as an object and the step as a property: a number handed to a call that is not
    // inlined is boxed, and the camera of each frame is a fraction
    const step = this.step;
    const camX = cam.x;
    const camY = cam.y;
    const camZ = cam.z;
    const mx = camX - this.#atX;
    const my = camY - this.#atY;
    const mz = camZ - this.#atZ;
    if (!this.#stale && mx * mx + my * my + mz * mz < step * step) return false;
    this.#stale = false;
    this.#atX = camX;
    this.#atY = camY;
    this.#atZ = camZ;
    if (count > this.#near.length) this.#grow(count);

    const near = this.#near;
    const order = this.#order;
    const distance = this.#distance;
    let found = 0;
    for (let i = 0; i < count; i++) {
      if (hidden[i] === 1) continue;
      const dx = cx[i]! - camX;
      const dy = cy[i]! - camY;
      const dz = cz[i]! - camZ;
      const d = dx * dx + dy * dy + dz * dz;
      const within = (near[i] === 1 ? LEAVE_AT : 1) * reach[i]! * radius[i]!;
      if (d < within * within) {
        distance[i] = d;
        order[found++] = i;
      }
    }
    // the nearest limit: a sort only when more are within reach
    if (found > this.#limit) {
      order.subarray(0, found).sort(this.#byDistance);
      found = this.#limit;
    }

    // the chosen ones marked with bit 2 beside the near flag: 1 went off, 2 came near, 3 stays
    for (let k = 0; k < found; k++) near[order[k]!]! |= 2;
    let entered = 0;
    let left = 0;
    for (let i = 0; i < count; i++) {
      const mark = near[i]!;
      if (mark === 0) continue;
      if (mark === 1) this.#left[left++] = i;
      else if (mark === 2) this.#entered[entered++] = i;
      near[i] = mark >> 1;
    }
    this.#enteredCount = entered;
    this.#leftCount = left;
    return entered !== 0 || left !== 0;
  }

  /**
   * The object at `from` takes the slot `to` of an object that is gone — the field swaps its last object
   * into a freed gap —: its near flag follows, and `from` is off. `from === to` only clears the flag.
   */
  moveIndex(from: number, to: number): void {
    const near = this.#near;
    if (to < near.length) near[to] = from !== to && from < near.length ? near[from]! : 0;
    if (from < near.length) near[from] = 0;
  }

  #grow(count: number): void {
    let size = Math.max(this.#near.length, 16);
    while (size < count) size *= 2;
    const near = new Uint8Array(size);
    near.set(this.#near);
    this.#near = near;
    this.#order = new Int32Array(size);
    this.#distance = new Float32Array(size);
  }
}
