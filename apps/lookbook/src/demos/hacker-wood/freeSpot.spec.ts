import {Scatter} from '@spearwolf/twopoint5d';
import {Frustum, Matrix4, PerspectiveCamera, Vector3} from 'three/webgpu';
import {describe, expect, it} from 'vitest';
import {SeededRandom} from '../utils/seededRandom';
import {CLEARING_RADIUS, LOOK_AT, laneDistance, pathAt, WOOD_RADIUS} from './cameraPath';
import {freeSpotInView, woodScatter} from './freeSpot';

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
  points?: readonly {x: number; z: number}[];
  full?: (x: number, z: number) => boolean;
}) => ({
  forEachWithin(x: number, z: number, radius: number, callback: (handle: object) => void) {
    if (full?.(x, z)) callback({});
    for (const point of points) if (Math.hypot(point.x - x, point.z - z) <= radius) callback(point);
  },
});

const SPACING = 3.2;

describe('freeSpotInView', () => {
  it('answers a place in the frustum at least 6 m from the camera and free of trees within the spacing', () => {
    const camera = cameraAt();
    const points = new Scatter({seed: 7, spacing: [5, 5], species: {tree: 1}}).placesWithin(-80, -80, 80, 80);
    const scatter = woodScatter();
    const place = freeSpotInView({scatter, field: stubField({points}), camera, from: {x: 100, z: 100}});
    expect(place).toBeDefined();
    const {x, z} = place!;
    expect(frustumOf(camera).containsPoint(new Vector3(x, 1.5, z))).toBe(true);
    expect(camera.position.distanceTo(new Vector3(x, 1.5, z))).toBeGreaterThanOrEqual(6);
    for (const point of points) expect(Math.hypot(point.x - x, point.z - z)).toBeGreaterThan(SPACING);
  });

  it('never answers a place in the clearing or on the lane', () => {
    const scatter = woodScatter();
    const field = stubField({});
    const random = new SeededRandom(20261221);
    for (let k = 0; k < 50; k++) {
      const theta = (2 * Math.PI * k) / 50;
      const at = pathAt(theta, new Vector3());
      // at the figure, up into the haze, out towards the rim of the wood, or anywhere
      const outward = new Vector3(at.x, 0, at.z).normalize();
      const targets = [
        LOOK_AT,
        at.clone().add(new Vector3(-outward.x, 1.5, -outward.z)),
        at.clone().add(outward.multiplyScalar(10)),
        at.clone().add(new Vector3(random.next() * 2 - 1, random.next() - 0.6, random.next() * 2 - 1)),
      ];
      const camera = cameraAt(theta, targets[k % targets.length]);
      const place = freeSpotInView({scatter, field, camera, from: {x: 40, z: 0}});
      expect(place).toBeDefined();
      const {x, z} = place!;
      expect(Math.hypot(x, z)).toBeGreaterThanOrEqual(CLEARING_RADIUS + 2);
      expect(Math.hypot(x, z)).toBeLessThanOrEqual(WOOD_RADIUS - 10);
      expect(laneDistance(x, z)).toBeGreaterThanOrEqual(2.4);
    }
  });

  it("falls back to the tree's own spot, then to staying", () => {
    const camera = cameraAt();
    const frustum = frustumOf(camera);
    const inView = (x: number, z: number) => frustum.containsPoint(new Vector3(x, 1.5, z));
    const scatter = woodScatter();
    // a tree behind the camera, out of view
    const from = pathAt(0.35, new Vector3()).multiplyScalar(1.6);
    expect(inView(from.x, from.z)).toBe(false);

    const place = freeSpotInView({scatter, field: stubField({full: inView}), camera, from});
    expect(place).toBeDefined();
    expect(Math.hypot(place!.x - from.x, place!.z - from.z)).toBeLessThanOrEqual(30);
    expect(inView(place!.x, place!.z)).toBe(false);

    expect(freeSpotInView({scatter, field: stubField({full: () => true}), camera, from})).toBeUndefined();
  });

  it('the same call answers the same place', () => {
    const camera = cameraAt();
    const field = stubField({});
    const a = freeSpotInView({scatter: woodScatter(), field, camera, from: {x: 40, z: 0}});
    const b = freeSpotInView({scatter: woodScatter(), field, camera, from: {x: 40, z: 0}});
    expect(a).toBeDefined();
    expect(b).toEqual(a);
  });
});
