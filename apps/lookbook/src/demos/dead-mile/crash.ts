/** Something solid as the wheels see it: a box on the ground, turned by `yaw` about its middle. */
export interface Block {
  x: number;
  z: number;
  yaw: number;
  /** half its extent along its own X and along its own Z */
  halfX: number;
  halfZ: number;
}

export interface Contact {
  /** the way out, a unit vector on the ground */
  nx: number;
  nz: number;
  /** how deep the circle stands in the block */
  depth: number;
}

/**
 * The nearest way out of `block` for a circle, written into `out`; `false` where the two do not touch.
 * A circle whose middle lies inside leaves through the nearest side.
 */
export function touches(block: Block, x: number, z: number, radius: number, out: Contact): boolean {
  const cos = Math.cos(block.yaw);
  const sin = Math.sin(block.yaw);
  const dx = x - block.x;
  const dz = z - block.z;
  // into the space of the block: the turn of `rotation.y` taken back
  const localX = dx * cos - dz * sin;
  const localZ = dx * sin + dz * cos;
  const nearX = Math.max(-block.halfX, Math.min(block.halfX, localX));
  const nearZ = Math.max(-block.halfZ, Math.min(block.halfZ, localZ));
  let nx = localX - nearX;
  let nz = localZ - nearZ;
  const away = Math.hypot(nx, nz);
  if (away >= radius) return false;
  if (away > 0) {
    nx /= away;
    nz /= away;
    out.depth = radius - away;
  } else {
    const roomX = block.halfX - Math.abs(localX);
    const roomZ = block.halfZ - Math.abs(localZ);
    nx = roomX < roomZ ? Math.sign(localX) || 1 : 0;
    nz = roomX < roomZ ? 0 : Math.sign(localZ) || 1;
    out.depth = radius + Math.min(roomX, roomZ);
  }
  out.nx = nx * cos + nz * sin;
  out.nz = nz * cos - nx * sin;
  return true;
}

/** Half the extent of the square around a block that holds it whatever way it is turned: for the grid it is looked up in. */
export const reachOf = ({halfX, halfZ}: Pick<Block, 'halfX' | 'halfZ'>): number => Math.hypot(halfX, halfZ);
