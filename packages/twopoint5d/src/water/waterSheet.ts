import {BufferAttribute, BufferGeometry} from 'three/webgpu';

/** The cells of the sheet near the eye, in metres. */
export const CELL = 0.6;
/** Beyond `EVEN` each cell is a little wider than the one before, and beyond `ROUGH`, where no wave is left, much wider. */
export const EVEN = 40;
const ROUGH = 135;
/** How much wider a cell is per metre of the way out, up to `ROUGH`. */
export const GROWTH = 0.04;
const REACH = 3000;
/** the outermost cells run on to here, past the far plane of any camera */
const RIM = 200_000;

/** Where the vertices lie along a side, from the middle to the rim, in metres. */
export function halfLine(): number[] {
  const half = [0];
  for (let at = 0, step = CELL; at < REACH; ) {
    at += step;
    half.push(at);
    if (at > EVEN) step *= at < ROUGH ? 1 + GROWTH : 1.15;
  }
  half.push(RIM);
  return half;
}

/** A square sheet on the ground plane, fine around its middle and ever coarser towards its rim, in units of the scene. */
export function waterSheet(metre: number): BufferGeometry {
  const half = halfLine();
  const line = [
    ...half
      .slice(1)
      .reverse()
      .map((at) => -at),
    ...half,
  ];
  const side = line.length;
  const position = new Float32Array(side * side * 3);
  const index = new Uint32Array((side - 1) * (side - 1) * 6);
  let next = 0;
  for (let j = 0; j < side; j++) {
    for (let i = 0; i < side; i++) {
      const k = j * side + i;
      position[k * 3] = line[i]! * metre;
      position[k * 3 + 2] = line[j]! * metre;
      if (i === side - 1 || j === side - 1) continue;
      index.set([k, k + side, k + 1, k + 1, k + side, k + side + 1], next);
      next += 6;
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(position, 3));
  geometry.setIndex(new BufferAttribute(index, 1));
  return geometry;
}
