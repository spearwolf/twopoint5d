import {Scatter, type ScatterPlace} from '@spearwolf/twopoint5d';
import {type Camera, Frustum, Matrix4, type PerspectiveCamera, Ray, Vector3} from 'three/webgpu';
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
 * the free spot in view is aimed at this far past the figure along the flattened view — 10 m beyond the clearing's
 * edge, 8 m beyond the margin moved trees keep off it —, but no farther ahead of the camera than `AHEAD_MAX`; 22 m
 * ahead when the camera looks away from the figure; within `AHEAD_RADIUS` of that aim
 */
const PAST_FIGURE = CLEARING_RADIUS + CLEARING_MARGIN + 8;
const AHEAD_MAX = 60;
const AHEAD_AWAY = 22;
const AHEAD_RADIUS = 16;
/** the aim of each tree is moved by up to this far sideways and along the view, drawn from the tree's own spot */
const SPREAD_SIDE = 18;
const SPREAD_ALONG = 8;
/** a spot in view stands at least this far from the camera and from the line on the ground from it to the figure */
const NEAREST = 6;
const SIGHTLINE = 4;
/** a spot is tested at this height above the ground: in the frustum, and for what hides it */
const TEST_HEIGHT = 1.5;
/** a tree whose model the ray to a spot meets within this far before the spot stands beside it rather than before it */
const OCCLUSION_MARGIN = 1.5;
/** a look past the moved tree starts this far beyond where the ray met it, in metres */
const PAST_MOVED = 0.01;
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
const sight = new Ray();
const spot = new Vector3();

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
 * A free spot for a tree that glitched away, a place of `scatter` at least `room.clearance` off the lane and 4 m off
 * the line on the ground from the camera to the figure. Its aim lies past the clearing — 24 m past the figure along
 * the flattened view, 10 m beyond the clearing's edge, at most 60 m ahead, 22 m ahead when the camera looks away from
 * the figure —, moved sideways and along by a draw from `from`, so that trees glitched one after another spread over
 * the view. The stages, each tried before the next:
 *
 * 1. within 16 m of that aim, in view — the point 1.5 m above the ground in the camera's frustum, at least 6 m from
 *    it, and not `occluded` —, no tree of `field` within its spacing or the mean of the two trees' gaps (`room.gap`
 *    for the moved one), whichever is larger;
 * 2. the same, the spacing the only gap: a wood too dense for the species' room;
 * 3. within 30 m of `from`, the tree's own spot, with the gaps of stage 1, without the view test;
 * 4. `undefined`: the tree stays where it stood.
 *
 * The same call answers the same place. Reads the camera's world and projection matrices as they stand; asks
 * `occluded` last, of a spot that passed every other test.
 */
export function freeSpotInView({
  scatter,
  field,
  camera,
  from,
  room,
  occluded,
}: {
  scatter: Scatter;
  field: {forEachWithin(x: number, z: number, radius: number, callback: (tree: Neighbour) => void): void};
  camera: PerspectiveCamera;
  from: {x: number; z: number};
  room: Room;
  /** whether something stands between the camera and the spot, {@link occlusionTest} */
  occluded: (x: number, z: number) => boolean;
}): ScatterPlace | undefined {
  const {position} = camera;
  // whether (x, z) keeps the lane clearance, the sightline, and from every tree the spacing — with `roomy` also the
  // mean of the two trees' gaps. The field still finds the moved tree at its own old foot, so a spot within that
  // gap of the foot is not free either
  const free = (x: number, z: number, spacing: number, roomy: boolean) => {
    if (laneDistance(x, z) < room.clearance || sightlineDistance(x, z, position.x, position.z) < SIGHTLINE) return false;
    let empty = true;
    field.forEachWithin(x, z, roomy ? Math.max(spacing, (room.gap + WIDEST_GAP) / 2) : spacing, (tree) => {
      // a tree of no species of the wood keeps the moved tree's own gap
      const gap = (ROOM as Partial<Record<string, Room>>)[tree.species ?? '']?.gap ?? room.gap;
      const least = roomy ? Math.max(spacing, (room.gap + gap) / 2) : spacing;
      if (Math.hypot(tree.x - x, tree.z - z) < least) empty = false;
    });
    return empty;
  };
  frustum.setFromProjectionMatrix(
    viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
    camera.coordinateSystem,
    camera.reversedDepth,
  );
  camera.getWorldDirection(ahead).setY(0).normalize();
  // how far along the view the figure stands
  const along = ahead.x * (LOOK_AT.x - position.x) + ahead.z * (LOOK_AT.z - position.z);
  const distance =
    (along > 0 ? Math.min(along + PAST_FIGURE, AHEAD_MAX) : AHEAD_AWAY) + SPREAD_ALONG * spotNoise(from.x, from.z, 1);
  const side = SPREAD_SIDE * spotNoise(from.x, from.z, 2);
  // the side is the flattened view turned a quarter about the up axis
  const aimX = position.x + ahead.x * distance - ahead.z * side;
  const aimZ = position.z + ahead.z * distance + ahead.x * side;
  const inView = (roomy: boolean) => (x: number, z: number, spacing: number) => {
    point.set(x, TEST_HEIGHT, z);
    return frustum.containsPoint(point) && point.distanceTo(position) >= NEAREST && free(x, z, spacing, roomy) && !occluded(x, z);
  };
  return (
    scatter.findPlace(aimX, aimZ, AHEAD_RADIUS, inView(true)) ??
    scatter.findPlace(aimX, aimZ, AHEAD_RADIUS, inView(false)) ??
    scatter.findPlace(from.x, from.z, OWN_RADIUS, (x, z, spacing) => free(x, z, spacing, true))
  );
}

/** what {@link occlusionTest} picks from: an `ImpostorField`, whose `pick()` answers the nearest object a ray meets */
interface Pickable<H> {
  pick(ray: Ray): {readonly handle: H; readonly point: Vector3; readonly distance: number} | undefined;
}

/**
 * The `occluded` of {@link freeSpotInView}: whether the ray from the camera to the point 1.5 m above (`x`, `z`)
 * meets a tree of `field` more than 1.5 m before it. The `moved` tree still stands at its old spot until it moves,
 * so the ray looks on past it. Each call picks from the whole field: for the spots of a click, not for every frame.
 */
export function occlusionTest<H>({field, camera, moved}: {field: Pickable<H>; camera: Camera; moved: H}) {
  return (x: number, z: number): boolean => {
    spot.set(x, TEST_HEIGHT, z);
    sight.origin.copy(camera.position);
    const reach = sight.origin.distanceTo(spot) - OCCLUSION_MARGIN;
    sight.direction.subVectors(spot, sight.origin).normalize();
    let travelled = 0;
    while (travelled < reach) {
      const hit = field.pick(sight);
      if (hit === undefined) return false;
      if (hit.handle !== moved) return travelled + hit.distance < reach;
      travelled += hit.distance + PAST_MOVED;
      sight.origin.copy(hit.point).addScaledVector(sight.direction, PAST_MOVED);
    }
    return false;
  };
}
