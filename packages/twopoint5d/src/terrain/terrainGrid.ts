import {BufferAttribute, BufferGeometry} from 'three/webgpu';

/** The attributes every grid of a level shares. */
export interface GridAttributes {
  readonly position: BufferAttribute;
  readonly normal: BufferAttribute;
}

/**
 * The points of a tile of `cells` × `cells` cells: `y` is the width of a cell for a point of the ground, and
 * that width negated for its twin at the foot of a skirt, which hangs down from every edge the ground ends at.
 * The height of a point is the shader's to find, so its `y` is free to tell the two apart and the levels too.
 */
export function gridAttributes(cells: number, tileSize: number): GridAttributes {
  const side = cells + 1;
  const count = side * side;
  const position = new Float32Array(count * 2 * 3);
  const normal = new Float32Array(count * 2 * 3);
  for (let k = 0; k < count * 2; k++) {
    position[k * 3] = ((k % side) / cells) * tileSize;
    position[k * 3 + 1] = ((k < count ? 1 : -1) * tileSize) / cells;
    position[k * 3 + 2] = ((Math.floor(k / side) % side) / cells) * tileSize;
    normal[k * 3 + 1] = 1;
  }
  return {position: new BufferAttribute(position, 3), normal: new BufferAttribute(normal, 3)};
}

/** The indices a grid takes at most whose holes are blocks of `1 / blocks` of a tile. */
export const maxIndices = (cells: number, blocks: number): number => 6 * (cells * cells + 2 * cells * (blocks + 1));

/**
 * Writes the triangles of a grid of `cells` × `cells` cells into `index`, `stride` cells drawn as one, and
 * answers how many indices they take. A cell for which `covered` answers `true` is left out; where the ground
 * ends, at the border of the tile and at such a cell, a skirt hangs down from it, its face outwards.
 */
export function writeGrid(index: Uint32Array, cells: number, stride: number, covered: (i: number, j: number) => boolean): number {
  const side = cells + 1;
  // from a point of the ground to its twin at the foot of the skirt
  const foot = side * side;
  const n = cells / stride;
  const open = (i: number, j: number): boolean => i < 0 || j < 0 || i >= n || j >= n || covered(i, j);
  let k = 0;
  const quad = (a: number, b: number, c: number, d: number): void => {
    index[k++] = a;
    index[k++] = b;
    index[k++] = c;
    index[k++] = c;
    index[k++] = b;
    index[k++] = d;
  };
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      if (covered(i, j)) continue;
      const a = (j * side + i) * stride;
      const b = a + side * stride;
      const c = a + stride;
      const d = b + stride;
      quad(a, b, c, d);
      if (open(i, j - 1)) quad(c, c + foot, a, a + foot);
      if (open(i, j + 1)) quad(b, b + foot, d, d + foot);
      if (open(i - 1, j)) quad(a, a + foot, b, b + foot);
      if (open(i + 1, j)) quad(d, d + foot, c, c + foot);
    }
  }
  return k;
}

/** A grid over `attributes`; its index has room for `size` indices. */
export function gridGeometry({position, normal}: GridAttributes, size: number): {geometry: BufferGeometry; index: Uint32Array} {
  const index = new Uint32Array(size);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', position);
  geometry.setAttribute('normal', normal);
  geometry.setIndex(new BufferAttribute(index, 1));
  return {geometry, index};
}
