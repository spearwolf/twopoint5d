import {Scatter} from '@spearwolf/twopoint5d';
import {Frustum, Matrix4, PerspectiveCamera, Vector3} from 'three/webgpu';
import {describe, expect, it} from 'vitest';
import {SeededRandom} from '../utils/seededRandom';
import {CLEARING_RADIUS, LOOK_AT, laneDistance, pathAt, WOOD_RADIUS} from './cameraPath';
import {freeSpotInView, ROOM, woodScatter} from './freeSpot';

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
    const place = freeSpotInView({scatter, field: stubField({points}), camera, from: {x: 100, z: 100}, room: ROOM.lampstalks});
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
      const place = freeSpotInView({scatter, field, camera, from: {x: 40 + k, z: -k}, room});
      expect(place).toBeDefined();
      const {x, z} = place!;
      expect(Math.hypot(x, z)).toBeGreaterThanOrEqual(CLEARING_RADIUS + 2);
      expect(Math.hypot(x, z)).toBeLessThanOrEqual(WOOD_RADIUS - 10);
      expect(laneDistance(x, z)).toBeGreaterThanOrEqual(room.clearance);
      expect(fromSightline(x, z, camera)).toBeGreaterThanOrEqual(4);
    });
  });

  it('a maskwood is never answered within 7 m of a tree or 5 m of the lane', () => {
    const scatter = woodScatter();
    const points = new Scatter({seed: 7, spacing: [6, 6], species: {tree: 1}}).placesWithin(-120, -120, 120, 120);
    const field = stubField({points});
    let answered = 0;
    fiftyPoses().forEach((camera, k) => {
      const place = freeSpotInView({scatter, field, camera, from: {x: 40 + k, z: -k}, room: ROOM.maskwood});
      if (place === undefined) return;
      answered++;
      expect(laneDistance(place.x, place.z)).toBeGreaterThanOrEqual(5);
      for (const point of points) expect(Math.hypot(point.x - place.x, point.z - place.z)).toBeGreaterThan(7);
    });
    expect(answered).toBeGreaterThan(25);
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
      const first = freeSpotInView({scatter, field: stubField({}), camera, from, room: ROOM.bulbtree});
      alone.add(`${first?.x},${first?.z}`);
      const place = freeSpotInView({scatter, field, camera, from, room: ROOM[SPECIES[k % SPECIES.length]!]});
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
    const place = freeSpotInView({scatter, field: stubField({full: inView}), camera, from, room});
    expect(place).toBeDefined();
    expect(Math.hypot(place!.x - from.x, place!.z - from.z)).toBeLessThanOrEqual(30);
    expect(inView(place!.x, place!.z)).toBe(false);

    expect(freeSpotInView({scatter, field: stubField({full: () => true}), camera, from, room})).toBeUndefined();
  });

  it('the same call answers the same place', () => {
    const camera = cameraAt();
    const field = stubField({});
    const a = freeSpotInView({scatter: woodScatter(), field, camera, from: {x: 40, z: 0}, room: ROOM.maskwood});
    const b = freeSpotInView({scatter: woodScatter(), field, camera, from: {x: 40, z: 0}, room: ROOM.maskwood});
    expect(a).toBeDefined();
    expect(b).toEqual(a);
  });
});
