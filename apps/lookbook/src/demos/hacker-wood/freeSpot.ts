import {Scatter, type ScatterPlace} from '@spearwolf/twopoint5d';
import {Frustum, Matrix4, type PerspectiveCamera, Vector3} from 'three/webgpu';
import {CLEARING_RADIUS, laneDistance, WOOD_RADIUS} from './cameraPath';

/** a moved tree keeps this far off the clearing's edge, off the lane and inside the rim of the wood, in metres */
const CLEARING_MARGIN = 2;
const LANE_CLEARANCE = 2.4;
const RIM_MARGIN = 10;

/** the free spot in view is looked for this far ahead of the camera on the ground, within this radius */
const AHEAD = 22;
const AHEAD_RADIUS = 16;
/** a spot in view stands at least this far from the camera, its test point this high */
const NEAREST = 6;
const TEST_HEIGHT = 1.5;
/** failing a spot in view, one within this radius of the tree's own spot, in view or not */
const OWN_RADIUS = 30;

/**
 * Where a moved tree may stand: 0 within `CLEARING_RADIUS + 2` of the figure, within 2.4 m of the lane and beyond
 * `WOOD_RADIUS − 10`, else 1.
 */
export function woodDensity(x: number, z: number): number {
  const r = Math.hypot(x, z);
  if (r < CLEARING_RADIUS + CLEARING_MARGIN || r > WOOD_RADIUS - RIM_MARGIN) return 0;
  return laneDistance(x, z) < LANE_CLEARANCE ? 0 : 1;
}

/** The scatter the free spots of moved trees are found in: an even ground of one species, 3.2 m apart, masked by {@link woodDensity}. */
export function woodScatter(): Scatter {
  return new Scatter({seed: 20261221, spacing: [3.2, 3.2], density: {fn: woodDensity}, species: {tree: 1}});
}

const frustum = new Frustum();
const viewProjection = new Matrix4();
const ahead = new Vector3();
const point = new Vector3();

/**
 * A free spot for a tree that glitched away: around the ground point 22 m ahead of `camera` along its flattened
 * view, within 16 m, a place of `scatter` with no tree of `field` within its spacing, whose point 1.5 m above the
 * ground lies in the camera's frustum and at least 6 m from it. Failing that, one within 30 m of `from`, the tree's
 * own spot, without the view test; failing that, `undefined`: the tree stays where it stood. Reads the camera's
 * world and projection matrices as they stand.
 */
export function freeSpotInView({
  scatter,
  field,
  camera,
  from,
}: {
  scatter: Scatter;
  field: {forEachWithin(x: number, z: number, radius: number, callback: (handle: object) => void): void};
  camera: PerspectiveCamera;
  from: {x: number; z: number};
}): ScatterPlace | undefined {
  const free = (x: number, z: number, spacing: number) => {
    let empty = true;
    field.forEachWithin(x, z, spacing, () => {
      empty = false;
    });
    return empty;
  };
  frustum.setFromProjectionMatrix(
    viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
    camera.coordinateSystem,
    camera.reversedDepth,
  );
  camera.getWorldDirection(ahead).setY(0).normalize();
  const {position} = camera;
  const inView = scatter.findPlace(position.x + ahead.x * AHEAD, position.z + ahead.z * AHEAD, AHEAD_RADIUS, (x, z, spacing) => {
    point.set(x, TEST_HEIGHT, z);
    return frustum.containsPoint(point) && point.distanceTo(position) >= NEAREST && free(x, z, spacing);
  });
  return inView ?? scatter.findPlace(from.x, from.z, OWN_RADIUS, free);
}
