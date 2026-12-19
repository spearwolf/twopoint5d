// the first size of the cache, doubled whenever it is full
const FIRST_SIZE = 16;

type CacheArray = Float32Array | Uint16Array | Uint8Array;

const grown = <A extends CacheArray>(array: A, size: number): A => {
  const next = new (array.constructor as new (length: number) => A)(size);
  next.set(array);
  return next;
};

/**
 * @internal What an impostor field reads of every live object each frame, one slot per object, dense:
 * a freed object's slot takes the last object. Each array is read where it stands at the time — a
 * growth replaces it.
 */
export class ObjectCache<Handle> {
  count = 0;
  readonly handles: (Handle | undefined)[] = [];
  // the placement as the sprite holds it
  x = new Float32Array(FIRST_SIZE);
  y = new Float32Array(FIRST_SIZE);
  z = new Float32Array(FIRST_SIZE);
  yaw = new Float32Array(FIRST_SIZE);
  scale = new Float32Array(FIRST_SIZE);
  visible = new Float32Array(FIRST_SIZE);
  species = new Uint16Array(FIRST_SIZE);
  // the bounding sphere of the object where it stands, its reach as a multiple of the radius, and 1 for
  // an object hidden through visible or of a refused scale, which is never near
  cx = new Float32Array(FIRST_SIZE);
  cy = new Float32Array(FIRST_SIZE);
  cz = new Float32Array(FIRST_SIZE);
  radius = new Float32Array(FIRST_SIZE);
  reach = new Float32Array(FIRST_SIZE);
  hidden = new Uint8Array(FIRST_SIZE);

  /** Room for `count` objects, the size doubled as often as needed. */
  reserve(count: number): void {
    let size = this.x.length;
    if (count <= size) return;
    while (size < count) size *= 2;
    this.x = grown(this.x, size);
    this.y = grown(this.y, size);
    this.z = grown(this.z, size);
    this.yaw = grown(this.yaw, size);
    this.scale = grown(this.scale, size);
    this.visible = grown(this.visible, size);
    this.species = grown(this.species, size);
    this.cx = grown(this.cx, size);
    this.cy = grown(this.cy, size);
    this.cz = grown(this.cz, size);
    this.radius = grown(this.radius, size);
    this.reach = grown(this.reach, size);
    this.hidden = grown(this.hidden, size);
  }

  /**
   * Gives the slot `index` up: the last object moves into it.
   *
   * @returns the slot the last object left — `index` itself when it was the last
   */
  remove(index: number): number {
    const last = --this.count;
    const {handles} = this;
    if (index !== last) {
      handles[index] = handles[last];
      this.x[index] = this.x[last]!;
      this.y[index] = this.y[last]!;
      this.z[index] = this.z[last]!;
      this.yaw[index] = this.yaw[last]!;
      this.scale[index] = this.scale[last]!;
      this.visible[index] = this.visible[last]!;
      this.species[index] = this.species[last]!;
      this.cx[index] = this.cx[last]!;
      this.cy[index] = this.cy[last]!;
      this.cz[index] = this.cz[last]!;
      this.radius[index] = this.radius[last]!;
      this.reach[index] = this.reach[last]!;
      this.hidden[index] = this.hidden[last]!;
    }
    handles[last] = undefined;
    return last;
  }
}
