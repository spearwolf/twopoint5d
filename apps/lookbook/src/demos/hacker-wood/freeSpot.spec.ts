import {Scatter} from '@spearwolf/twopoint5d';
import {Frustum, Matrix4, PerspectiveCamera, type Ray, Sphere, Vector3} from 'three/webgpu';
import {describe, expect, it} from 'vitest';
import {SeededRandom} from '../utils/seededRandom';
import {CLEARING_RADIUS, LOOK_AT, laneDistance, pathAt, WOOD_RADIUS} from './cameraPath';
import {freeSpotInView, occlusionTest, ROOM, woodScatter} from './freeSpot';

/** the camera of the page at θ = 0.35, looking at the figure */
const cameraAt = (theta = 0.35, target: Vector3 = LOOK_AT) => {
  const camera = new PerspectiveCamera(55, 16 / 9, 0.1, 600);
  pathAt(theta, camera.position);
  camera.lookAt(target);
  camera.updateMatrixWorld();
  return camera;
};

const frustumOf = (camera: PerspectiveCamera) =>
  new Frustum().setFromProjectionMatrix(new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));

/** a field that answers a tree for every point `full` says one stands at, or for every point of `points` within the radius */
const stubField = ({
  points = [],
  full,
}: {
  points?: readonly {x: number; z: number; species?: string}[];
  full?: (x: number, z: number) => boolean;
}) => ({
  forEachWithin(x: number, z: number, radius: number, callback: (tree: {x: number; z: number; species?: string}) => void) {
    if (full?.(x, z)) callback({x, z});
    for (const point of points) if (Math.hypot(point.x - x, point.z - z) <= radius) callback(point);
  },
});

/** a field to pick from: every tree a sphere, the nearest one the ray meets answered */
const stubPicks = (trees: readonly {handle: object; center: Vector3; radius: number}[]) => ({
  pick(ray: Ray) {
    let nearest: {handle: object; point: Vector3; distance: number} | undefined;
    for (const {handle, center, radius} of trees) {
      // from inside a sphere the ray meets it where it leaves
      const point = ray.intersectSphere(new Sphere(center, radius), new Vector3());
      if (point === null) continue;
      const distance = point.distanceTo(ray.origin);
      if (nearest === undefined || distance < nearest.distance) nearest = {handle, point, distance};
    }
    return nearest;
  },
});

/** nothing stands between the camera and any spot */
const unoccluded = () => false;

const SPACING = 3.2;
const SPECIES = Object.keys(ROOM) as (keyof typeof ROOM)[];

/** the ground distance from (`x`, `z`) to the line from the camera to the figure */
const fromSightline = (x: number, z: number, camera: PerspectiveCamera) => {
  const {x: cx, z: cz} = camera.position;
  const dx = LOOK_AT.x - cx;
  const dz = LOOK_AT.z - cz;
  const t = Math.min(1, Math.max(0, ((x - cx) * dx + (z - cz) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(x - cx - t * dx, z - cz - t * dz);
};

/** the camera at each of 50 places of the lane, looking at the figure, up into the haze, out towards the rim, or anywhere */
const fiftyPoses = () => {
  const random = new SeededRandom(20261221);
  return Array.from({length: 50}, (_, k) => {
    const theta = (2 * Math.PI * k) / 50;
    const at = pathAt(theta, new Vector3());
    const outward = new Vector3(at.x, 0, at.z).normalize();
    const targets = [
      LOOK_AT,
      at.clone().add(new Vector3(-outward.x, 1.5, -outward.z)),
      at.clone().add(outward.multiplyScalar(10)),
      at.clone().add(new Vector3(random.next() * 2 - 1, random.next() - 0.6, random.next() * 2 - 1)),
    ];
    return cameraAt(theta, targets[k % targets.length]);
  });
};

describe('freeSpotInView', () => {
  it('answers a place in the frustum at least 6 m from the camera and free of trees within the spacing or the gap', () => {
    const camera = cameraAt();
    const points = new Scatter({seed: 7, spacing: [5, 5], species: {tree: 1}}).placesWithin(-80, -80, 80, 80);
    const scatter = woodScatter();
    const place = freeSpotInView({
      scatter,
      field: stubField({points}),
      camera,
      from: {x: 100, z: 100},
      room: ROOM.lampstalks,
      occluded: unoccluded,
    });
    expect(place).toBeDefined();
    const {x, z} = place!;
    expect(frustumOf(camera).containsPoint(new Vector3(x, 1.5, z))).toBe(true);
    expect(camera.position.distanceTo(new Vector3(x, 1.5, z))).toBeGreaterThanOrEqual(6);
    for (const point of points)
      expect(Math.hypot(point.x - x, point.z - z)).toBeGreaterThan(Math.max(SPACING, ROOM.lampstalks.gap));
  });

  it('never answers a place in the clearing, on the lane or on the sightline to the figure', () => {
    const scatter = woodScatter();
    const field = stubField({});
    fiftyPoses().forEach((camera, k) => {
      const room = ROOM[SPECIES[k % SPECIES.length]!];
      const place = freeSpotInView({scatter, field, camera, from: {x: 40 + k, z: -k}, room, occluded: unoccluded});
      expect(place).toBeDefined();
      const {x, z} = place!;
      expect(Math.hypot(x, z)).toBeGreaterThanOrEqual(CLEARING_RADIUS + 2);
      expect(Math.hypot(x, z)).toBeLessThanOrEqual(WOOD_RADIUS - 10);
      expect(laneDistance(x, z)).toBeGreaterThanOrEqual(room.clearance);
      expect(fromSightline(x, z, camera)).toBeGreaterThanOrEqual(4);
    });
  });

  it('a maskwood keeps 5 m off the lane and 7 m from every tree, in view the spacing at least, and finds a spot in view where bare ground has one', () => {
    const scatter = woodScatter();
    const points = new Scatter({seed: 7, spacing: [6, 6], species: {tree: 1}}).placesWithin(-120, -120, 120, 120);
    const seen = (camera: PerspectiveCamera, x: number, z: number) => frustumOf(camera).containsPoint(new Vector3(x, 1.5, z));
    fiftyPoses().forEach((camera, k) => {
      const from = {x: 40 + k, z: -k};
      const room = ROOM.maskwood;
      const place = freeSpotInView({scatter, field: stubField({points}), camera, from, room, occluded: unoccluded});
      expect(place).toBeDefined();
      const {x, z} = place!;
      expect(laneDistance(x, z)).toBeGreaterThanOrEqual(5);
      const nearest = Math.min(...points.map((point) => Math.hypot(point.x - x, point.z - z)));
      expect(nearest).toBeGreaterThanOrEqual(seen(camera, x, z) ? SPACING : room.gap);
      // a camera looking up into the haze sees no ground near its aim, wood or not
      const bare = freeSpotInView({scatter, field: stubField({}), camera, from, room, occluded: unoccluded})!;
      expect(seen(camera, x, z)).toBe(seen(camera, bare.x, bare.z));
    });
  });

  it("keeps the mean of the two species' gaps from a tree of the wood, as the planting does", () => {
    const camera = cameraAt();
    // ferns every 7 m: no spot is 7 m from all of them, but the middles of their squares are 4.95 m from the nearest
    const ferns: {x: number; z: number; species: string}[] = [];
    for (let x = -105; x <= 105; x += 7) for (let z = -105; z <= 105; z += 7) ferns.push({x, z, species: 'paleferns'});
    const place = freeSpotInView({
      scatter: woodScatter(),
      field: stubField({points: ferns}),
      camera,
      from: {x: 40, z: 0},
      room: ROOM.maskwood,
      occluded: unoccluded,
    });
    expect(place).toBeDefined();
    const nearest = Math.min(...ferns.map(({x, z}) => Math.hypot(x - place!.x, z - place!.z)));
    expect(nearest).toBeGreaterThanOrEqual((ROOM.maskwood.gap + ROOM.paleferns.gap) / 2);
  });

  it('trees glitched one after another spread over the view', () => {
    const camera = cameraAt();
    const scatter = woodScatter();
    const points: {x: number; z: number}[] = [];
    const field = stubField({points});
    const froms = new Scatter({seed: 11, spacing: [5, 5], species: {tree: 1}}).placesWithin(-60, -60, 60, 60).slice(0, 20);
    const cells = new Set<string>();
    // with nothing added between them, the trees aim at places of their own
    const alone = new Set<string>();
    froms.forEach((from, k) => {
      const first = freeSpotInView({scatter, field: stubField({}), camera, from, room: ROOM.bulbtree, occluded: unoccluded});
      alone.add(`${first?.x},${first?.z}`);
      const place = freeSpotInView({
        scatter,
        field,
        camera,
        from,
        room: ROOM[SPECIES[k % SPECIES.length]!],
        occluded: unoccluded,
      });
      expect(place).toBeDefined();
      points.push(place!);
      cells.add(`${Math.floor(place!.x / 10)},${Math.floor(place!.z / 10)}`);
      expect(fromSightline(place!.x, place!.z, camera)).toBeGreaterThanOrEqual(4);
    });
    expect(cells.size).toBeGreaterThan(5);
    expect(alone.size).toBeGreaterThan(5);
  });

  it("falls back to the tree's own spot, then to staying", () => {
    const camera = cameraAt();
    const frustum = frustumOf(camera);
    const inView = (x: number, z: number) => frustum.containsPoint(new Vector3(x, 1.5, z));
    const scatter = woodScatter();
    // a tree behind the camera, out of view
    const from = pathAt(0.35, new Vector3()).multiplyScalar(1.6);
    expect(inView(from.x, from.z)).toBe(false);

    const room = ROOM.bulbtree;
    const place = freeSpotInView({scatter, field: stubField({full: inView}), camera, from, room, occluded: unoccluded});
    expect(place).toBeDefined();
    expect(Math.hypot(place!.x - from.x, place!.z - from.z)).toBeLessThanOrEqual(30);
    expect(inView(place!.x, place!.z)).toBe(false);

    expect(
      freeSpotInView({scatter, field: stubField({full: () => true}), camera, from, room, occluded: unoccluded}),
    ).toBeUndefined();
  });

  it("in view, a wood too dense for the species' gap leaves the spacing as the only gap, the lane clearance kept", () => {
    const camera = cameraAt();
    // maskwoods every 6 m: no spot is 7 m from all of them, but the middles of their squares are 4.24 m from the nearest
    const trees: {x: number; z: number; species: string}[] = [];
    for (let x = -120; x <= 120; x += 6) for (let z = -120; z <= 120; z += 6) trees.push({x, z, species: 'maskwood'});
    const place = freeSpotInView({
      scatter: woodScatter(),
      field: stubField({points: trees}),
      camera,
      from: {x: 40, z: 0},
      room: ROOM.maskwood,
      occluded: unoccluded,
    });
    expect(place).toBeDefined();
    const {x, z} = place!;
    expect(frustumOf(camera).containsPoint(new Vector3(x, 1.5, z))).toBe(true);
    expect(laneDistance(x, z)).toBeGreaterThanOrEqual(ROOM.maskwood.clearance);
    const nearest = Math.min(...trees.map((tree) => Math.hypot(tree.x - x, tree.z - z)));
    expect(nearest).toBeGreaterThanOrEqual(SPACING);
    expect(nearest).toBeLessThan(ROOM.maskwood.gap);
  });

  it('passes over a spot in view that a nearer tree hides', () => {
    const camera = cameraAt();
    const scatter = woodScatter();
    const field = stubField({});
    const from = {x: 40, z: 0};
    const room = ROOM.bulbtree;
    const first = freeSpotInView({scatter, field, camera, from, room, occluded: unoccluded})!;
    // a tree halfway between the camera and that spot
    const halfway = new Vector3(first.x, 1.5, first.z).lerp(camera.position, 0.5);
    const occluded = occlusionTest({field: stubPicks([{handle: {}, center: halfway, radius: 1}]), camera, moved: {}});
    expect(occluded(first.x, first.z)).toBe(true);

    const place = freeSpotInView({scatter, field, camera, from, room, occluded});
    expect(place).toBeDefined();
    expect(place).not.toEqual(first);
    expect(occluded(place!.x, place!.z)).toBe(false);
    expect(frustumOf(camera).containsPoint(new Vector3(place!.x, 1.5, place!.z))).toBe(true);
  });

  it('the moved tree, still standing at its old spot, hides nothing, and a look past it finds a tree behind it', () => {
    const camera = cameraAt();
    const spot = new Vector3(30, 1.5, 0);
    const along = (t: number) => spot.clone().lerp(camera.position, 1 - t);
    const moved = {};
    const alone = occlusionTest({field: stubPicks([{handle: moved, center: along(0.4), radius: 1}]), camera, moved});
    expect(alone(spot.x, spot.z)).toBe(false);
    const behind = occlusionTest({
      field: stubPicks([
        {handle: moved, center: along(0.4), radius: 1},
        {handle: {}, center: along(0.7), radius: 1},
      ]),
      camera,
      moved,
    });
    expect(behind(spot.x, spot.z)).toBe(true);
    // a tree just in front of the spot stands beside it rather than before it
    const beside = occlusionTest({field: stubPicks([{handle: {}, center: along(0.99), radius: 0.3}]), camera, moved});
    expect(beside(spot.x, spot.z)).toBe(false);
  });

  it("the fallback around the tree's own spot keeps off the sightline too", () => {
    const camera = cameraAt();
    const frustum = frustumOf(camera);
    // every spot the stages in view could take is taken, the strip along the sightline left free
    const takenInView = (x: number, z: number) =>
      frustum.containsPoint(new Vector3(x, 1.5, z)) && fromSightline(x, z, camera) >= 4;
    // the tree stood on the sightline, between the camera and the clearing
    const from = pathAt(0.35, new Vector3()).multiplyScalar(0.75);
    expect(fromSightline(from.x, from.z, camera)).toBeLessThan(0.01);
    const place = freeSpotInView({
      scatter: woodScatter(),
      field: stubField({full: takenInView}),
      camera,
      from,
      room: ROOM.paleferns,
      occluded: unoccluded,
    });
    expect(place).toBeDefined();
    expect(fromSightline(place!.x, place!.z, camera)).toBeGreaterThanOrEqual(4);
  });

  it('the same call answers the same place', () => {
    const camera = cameraAt();
    const field = stubField({});
    const a = freeSpotInView({
      scatter: woodScatter(),
      field,
      camera,
      from: {x: 40, z: 0},
      room: ROOM.maskwood,
      occluded: unoccluded,
    });
    const b = freeSpotInView({
      scatter: woodScatter(),
      field,
      camera,
      from: {x: 40, z: 0},
      room: ROOM.maskwood,
      occluded: unoccluded,
    });
    expect(a).toBeDefined();
    expect(b).toEqual(a);
  });
});
