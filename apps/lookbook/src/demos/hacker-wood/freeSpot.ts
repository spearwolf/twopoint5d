import {Scatter, type ScatterPlace} from '@spearwolf/twopoint5d';
import {Frustum, Matrix4, type PerspectiveCamera, Vector3} from 'three/webgpu';
import {CLEARING_RADIUS, LOOK_AT, laneDistance, WOOD_RADIUS} from './cameraPath';
import type {Species} from './Wood';

/** what a tree of a species keeps free around it: its least gap to other trees and its clearance off the lane, in metres */
export interface Room {
  readonly gap: number;
  readonly clearance: number;
}

/**
 * the least gap and the lane clearance of each species, the table of `## hacker-wood` in `assets-src/README.md`; two
 * trees stand at least the mean of their species' gaps apart, as the generator plants them
 */
export const ROOM: Readonly<Record<Species, Room>> = {
  maskwood: {gap: 7, clearance: 5},
  bulbtree: {gap: 4.5, clearance: 2.4},
  lampstalks: {gap: 3.5, clearance: 2},
  paleferns: {gap: 1.5, clearance: 2.6},
};
const WIDEST_GAP = Math.max(...Object.values(ROOM).map(({gap}) => gap));

/** a tree a field reports: its foot, and its species where it has one of {@link ROOM} */
export interface Neighbour {
  readonly x: number;
  readonly z: number;
  readonly species?: string;
}

/** every moved tree keeps at least this far off the clearing's edge, off the lane and inside the rim of the wood, in metres */
const CLEARING_MARGIN = 2;
const LANE_CLEARANCE = 2.4;
const RIM_MARGIN = 10;

/**
 * the free spot in view is looked for this far past the figure along the flattened view, but no farther ahead of the
 * camera than `AHEAD_MAX`; 22 m ahead when the camera looks away from the figure; within `AHEAD_RADIUS` of that aim
 */
const PAST_CLEARING = CLEARING_RADIUS + CLEARING_MARGIN + 8;
const AHEAD_MAX = 60;
const AHEAD_AWAY = 22;
const AHEAD_RADIUS = 16;
/** the aim of each tree is moved by up to this far sideways and along the view, drawn from the tree's own spot */
const SPREAD_SIDE = 18;
const SPREAD_ALONG = 8;
/** a spot in view stands at least this far from the camera and from the line on the ground from it to the figure */
const NEAREST = 6;
const SIGHTLINE = 4;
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

/** the ground distance from (`x`, `z`) to the line from the camera at (`cx`, `cz`) to the figure */
function sightlineDistance(x: number, z: number, cx: number, cz: number): number {
  const dx = LOOK_AT.x - cx;
  const dz = LOOK_AT.z - cz;
  const t = Math.min(1, Math.max(0, ((x - cx) * dx + (z - cz) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(x - cx - t * dx, z - cz - t * dz);
}

/** a value in [−1, 1) drawn from a spot and a salt, the same for the same spot */
function spotNoise(x: number, z: number, salt: number): number {
  const h = Math.sin(x * 12.9898 + z * 78.233 + salt) * 43758.5453;
  return 2 * (h - Math.floor(h)) - 1;
}

/**
 * A free spot for a tree that glitched away, a place of `scatter` with no tree of `field` within its spacing or the
 * mean of the two trees' gaps (`room.gap` for the moved one), whichever is larger, and at least `room.clearance` off
 * the lane. First in view: around an aim
 * past the clearing — 8 m beyond its edge along the flattened view, at most 60 m ahead, 22 m when the camera looks away
 * from the figure —, moved sideways and along by a draw from `from`, so that trees glitched one after another spread
 * over the view; within 16 m of that aim, the point 1.5 m above the ground in the camera's frustum, at least 6 m from
 * it and 4 m from the line on the ground from it to the figure. Failing that, one within 30 m of `from`, the tree's own
 * spot, without the view test; failing that, `undefined`: the tree stays where it stood. The same call answers the
 * same place. Reads the camera's world and projection matrices as they stand.
 */
export function freeSpotInView({
  scatter,
  field,
  camera,
  from,
  room,
}: {
  scatter: Scatter;
  field: {forEachWithin(x: number, z: number, radius: number, callback: (tree: Neighbour) => void): void};
  camera: PerspectiveCamera;
  from: {x: number; z: number};
  room: Room;
}): ScatterPlace | undefined {
  const free = (x: number, z: number, spacing: number) => {
    if (laneDistance(x, z) < room.clearance) return false;
    let empty = true;
    field.forEachWithin(x, z, Math.max(spacing, (room.gap + WIDEST_GAP) / 2), (tree) => {
      // a tree of no species of the wood keeps the moved tree's own gap
      const gap = (ROOM as Partial<Record<string, Room>>)[tree.species ?? '']?.gap ?? room.gap;
      if (Math.hypot(tree.x - x, tree.z - z) < Math.max(spacing, (room.gap + gap) / 2)) empty = false;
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
  // how far along the view the figure stands
  const along = ahead.x * (LOOK_AT.x - position.x) + ahead.z * (LOOK_AT.z - position.z);
  const distance =
    (along > 0 ? Math.min(along + PAST_CLEARING, AHEAD_MAX) : AHEAD_AWAY) + SPREAD_ALONG * spotNoise(from.x, from.z, 1);
  const side = SPREAD_SIDE * spotNoise(from.x, from.z, 2);
  // the side is the flattened view turned a quarter about the up axis
  const aimX = position.x + ahead.x * distance - ahead.z * side;
  const aimZ = position.z + ahead.z * distance + ahead.x * side;
  const inView = scatter.findPlace(aimX, aimZ, AHEAD_RADIUS, (x, z, spacing) => {
    point.set(x, TEST_HEIGHT, z);
    return (
      frustum.containsPoint(point) &&
      point.distanceTo(position) >= NEAREST &&
      sightlineDistance(x, z, position.x, position.z) >= SIGHTLINE &&
      free(x, z, spacing)
    );
  });
  return inView ?? scatter.findPlace(from.x, from.z, OWN_RADIUS, free);
}
