import {AABB2, type IMap2DRenderableArea, Map2DSpatialHashGrid} from '@spearwolf/twopoint5d';
import type {Obstacles as Blocking} from './Ride';

/** A trunk, a stone or a wall as the circle nobody gets into. */
export interface Circle extends IMap2DRenderableArea {
  readonly x: number;
  readonly z: number;
  readonly radius: number;
}

/** What blocks the way, found by the place it stands at. It comes and goes with the squares of the land. */
export class Obstacles implements Blocking {
  readonly #grid = new Map2DSpatialHashGrid<Circle>(16, 16);
  readonly #reach = new AABB2();
  readonly #near: Circle[] = [];

  /** Answers the circle, for {@link remove}. */
  add(x: number, z: number, radius: number): Circle {
    const circle = {x, z, radius, aabb: new AABB2(x - radius, z - radius, 2 * radius, 2 * radius)};
    this.#grid.add(circle);
    return circle;
  }

  remove(circle: Circle): void {
    this.#grid.remove(circle);
  }

  pushOut(place: {x: number; z: number}, radius: number): boolean {
    let pushed = false;
    const reach = this.#reach.set(place.x - radius, place.z - radius, 2 * radius, 2 * radius);
    for (const circle of this.#grid.findWithin(reach, this.#near)) {
      const dx = place.x - circle.x;
      const dz = place.z - circle.z;
      const least = circle.radius + radius;
      const away = Math.hypot(dx, dz);
      if (away >= least) continue;
      // from the very middle there is no way out but one of its own
      place.x = circle.x + (away > 1e-6 ? dx / away : 1) * least;
      place.z = circle.z + (away > 1e-6 ? dz / away : 0) * least;
      pushed = true;
    }
    return pushed;
  }
}
