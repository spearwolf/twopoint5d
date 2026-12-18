import {Sphere} from 'three/webgpu';

/**
 * The distance below which a texel of the sheet covers more than `zoom` device pixels: the square around
 * a palm of `radius` is sharp while it is no higher on the screen than 15/16 of `cellSize`. Never nearer
 * than 6 radii, where an impostor blurs whatever its cell.
 *
 * @param o.fov the vertical field of view of the camera, in degrees
 * @param o.height the height of the drawing buffer, in device pixels
 */
export function meshDistance({
  radius,
  cellSize,
  fov,
  height,
  zoom,
}: {
  radius: number;
  cellSize: number;
  fov: number;
  height: number;
  zoom: number;
}): number {
  const sharp = (((2 * radius) / ((cellSize * 15) / 16)) * (height / 2 / Math.tan((fov * Math.PI) / 360))) / zoom;
  return Math.max(sharp, 6 * radius);
}

/** The bounding sphere of a palm as it stands in the grove. */
export interface PalmSphere {
  x: number;
  y: number;
  z: number;
  radius: number;
}

/**
 * Sets `target` to the sphere around the palms of `spheres` that `indices` name — empty for none. The page
 * gives it to the geometry of each mesh part, so three.js culls the near palms of each growth
 * against the view.
 */
export function sphereAround(spheres: readonly PalmSphere[], indices: Iterable<number>, target: Sphere): Sphere {
  target.makeEmpty();
  const palm = new Sphere();
  for (const index of indices) {
    const {x, y, z, radius} = spheres[index]!;
    palm.center.set(x, y, z);
    palm.radius = radius;
    target.union(palm);
  }
  return target;
}

/** how far the camera moves before the near palms are picked again, in metres */
const REPICK_AFTER = 1;

/** a mesh palm goes back to its sprite only beyond this many times the reach, so that it does not flicker */
const LEAVE_AT = 1.1;

/**
 * Which palms are drawn as meshes: those whose middle lies nearer to the camera than `reach` times their
 * radius, the nearest `limit` of them; a mesh palm stays one up to 1.1 times the reach. Picked again only
 * once the camera has moved 1 m, or the reach has changed.
 */
export class NearPalms {
  readonly #palms: readonly PalmSphere[];
  readonly #limit: number;
  #near = new Set<number>();
  #entered: number[] = [];
  #left: number[] = [];
  #at: {x: number; y: number; z: number} | undefined;
  #reach = Number.NaN;

  constructor(palms: readonly PalmSphere[], limit: number) {
    this.#palms = palms;
    this.#limit = limit;
  }

  /** the indices of the palms drawn as meshes */
  get near(): ReadonlySet<number> {
    return this.#near;
  }

  /** the palms that came near with the last change */
  get entered(): readonly number[] {
    return this.#entered;
  }

  /** the palms that went off with the last change */
  get left(): readonly number[] {
    return this.#left;
  }

  /** Picks the near palms again if the camera has moved far enough; answers whether they changed. */
  update(camera: {x: number; y: number; z: number}, reach: number): boolean {
    const at = this.#at;
    if (at && reach === this.#reach && Math.hypot(camera.x - at.x, camera.y - at.y, camera.z - at.z) < REPICK_AFTER) return false;
    this.#at = {x: camera.x, y: camera.y, z: camera.z};
    this.#reach = reach;

    const found: {index: number; distance: number}[] = [];
    this.#palms.forEach(({x, y, z, radius}, index) => {
      const distance = Math.hypot(x - camera.x, y - camera.y, z - camera.z);
      if (distance < (this.#near.has(index) ? LEAVE_AT : 1) * reach * radius) found.push({index, distance});
    });
    found.sort((a, b) => a.distance - b.distance);
    const near = new Set(found.slice(0, this.#limit).map(({index}) => index));

    const entered = [...near].filter((index) => !this.#near.has(index));
    const left = [...this.#near].filter((index) => !near.has(index));
    if (entered.length === 0 && left.length === 0) return false;
    this.#near = near;
    this.#entered = entered;
    this.#left = left;
    return true;
  }
}

/** the least half of the side of the near shadow map, in metres: 3 cm a texel */
export const NEAR_HALF = 32;

/** the near map shrinks a step only once the camera has sunk this far below it, so that it does not flip at the step */
const SHRINK_BELOW = 0.85;

/**
 * Half the side of the near shadow map of `GroundShade` for a camera `height` metres above the sand: the
 * next power of two at or above it, 32 m at least and never wider than `extent`, the half of the far map.
 * It grows as soon as the camera rises past a step, and shrinks from `current` only once the camera has
 * sunk 15 % below the step, so that a camera hovering at a step does not redraw the map in full again and
 * again.
 */
export function nearMapHalf(height: number, current: number, extent: number): number {
  const step = (h: number) => Math.min(2 ** Math.ceil(Math.log2(Math.max(NEAR_HALF, h))), extent);
  const grown = step(height);
  return grown >= current ? grown : Math.max(grown, step(height / SHRINK_BELOW));
}
