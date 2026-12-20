import {
  BoxGeometry,
  type BufferGeometry,
  DataTexture,
  DoubleSide,
  FrontSide,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicNodeMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Quaternion,
  Ray,
  RenderTarget,
  type Side,
  Vector3,
} from 'three/webgpu';
import {afterEach, beforeEach, describe, expect, test, vi} from 'vitest';

import {bakeImpostor} from '../sprites/impostor/bakeImpostor.js';
import {Dissolve} from '../sprites/features/Dissolve.js';
import {ImpostorSheet} from '../sprites/impostor/ImpostorSheet.js';
import {ImpostorField, type ImpostorFieldHandle} from './ImpostorField.js';

vi.mock('../sprites/impostor/bakeImpostor.js', () => ({bakeImpostor: vi.fn()}));

afterEach(() => {
  vi.restoreAllMocks();
});

// a sheet whose sphere holds the parts: centre (0, 1, 0), radius 1.25
const makeSheet = (radius = 1.25, center = new Vector3(0, 1, 0)) =>
  new ImpostorSheet({
    target: new RenderTarget(64, 64, {count: 2}),
    hull: new DataTexture(),
    views: 4,
    cellSize: 16,
    center,
    radius,
  });

beforeEach(() => {
  vi.mocked(bakeImpostor).mockReset();
  vi.mocked(bakeImpostor).mockImplementation(async () => makeSheet());
});

const boxGeometry = () => new BoxGeometry(1, 2, 1).translate(0, 1, 0);
type Part = Mesh<BufferGeometry, MeshBasicNodeMaterial>;
const boxPart = () => new Mesh(boxGeometry(), new MeshBasicNodeMaterial());

const grove = (options: {reach?: number; parts?: Part | Part[]; radius?: number; center?: Vector3} = {}) => {
  const {parts = boxPart(), radius, center, ...rest} = options;
  const field = new ImpostorField({features: [Dissolve], chunkSize: 50, nearLimit: 4, reach: 9, ...rest});
  field.addSpecies('oak', {sheet: makeSheet(radius, center), parts});
  return field;
};

const rayFrom = (origin: Vector3, direction: Vector3) => new Ray(origin, direction.clone().normalize());
// from in front of the field, along -z
const alongMinusZ = (x = 0, y = 1) => rayFrom(new Vector3(x, y, 10), new Vector3(0, 0, -1));

type Planted = ImpostorFieldHandle<{visible: number; scale: number; setPosition(x: number, y: number, z: number): void}>;

const handleOf = (field: ImpostorField, ...places: [number, number, number][]) =>
  field.plant(
    'oak',
    places.map(([x, y, z]) => ({x, y, z})),
  ) as unknown as Planted[];

describe('ImpostorField#pick()', () => {
  test('answers the nearest of two objects in a row, with the point and its distance', () => {
    const field = grove();
    const [back, front] = handleOf(field, [0, 0, -5], [0, 0, 0]);
    const hit = field.pick(alongMinusZ())!;
    expect(hit.handle).toBe(front);
    expect(hit.handle).not.toBe(back);
    expect(hit.point.x).toBeCloseTo(0, 5);
    expect(hit.point.y).toBeCloseTo(1, 5);
    expect(hit.point.z).toBeCloseTo(0.5, 5);
    expect(hit.distance).toBeCloseTo(9.5, 5);
  });

  test('answers a new point each time, and nothing for a ray that misses', () => {
    const field = grove();
    handleOf(field, [0, 0, 0]);
    expect(field.pick(alongMinusZ())!.point).not.toBe(field.pick(alongMinusZ())!.point);
    expect(field.pick(alongMinusZ(5))).toBeUndefined();
    expect(field.pick(rayFrom(new Vector3(0, 1, 10), new Vector3(0, 0, 1)))).toBeUndefined();
  });

  test('the yaw, the scale and the place of an object count', () => {
    // a box off the axis, x 0.5 to 1.5, its sphere centred on it: a turn of a quarter about +Y carries
    // +x to -z, so at scale 2 and place x 3 it stands at x 2 to 4, y 0 to 4, z -3 to -1
    const field = grove({
      parts: new Mesh(new BoxGeometry(1, 2, 1).translate(1, 1, 0), new MeshBasicNodeMaterial()),
      center: new Vector3(1, 1, 0),
    });
    const [handle] = field.plant('oak', [{x: 3, y: 0, z: 0, yaw: Math.PI / 2, scale: 2}]);
    const hit = field.pick(alongMinusZ(3, 2))!;
    expect(hit.handle).toBe(handle);
    expect(hit.point.z).toBeCloseTo(-1, 5);
    expect(hit.distance).toBeCloseTo(11, 5);
    expect(field.pick(alongMinusZ(3, 5))).toBeUndefined();
    expect(field.pick(alongMinusZ(0, 2))).toBeUndefined();
  });

  test('a ray through a gap between the parts passes the object and hits the one behind', () => {
    const left = new Mesh(new BoxGeometry(1, 2, 1).translate(-0.6, 1, 0), new MeshBasicNodeMaterial());
    const right = new Mesh(new BoxGeometry(1, 2, 1).translate(0.6, 1, 0), new MeshBasicNodeMaterial());
    const field = grove({parts: [left, right], radius: 1.8});
    const [front] = handleOf(field, [0, 0, 0]);
    // a box of the second object stands at x 0
    const [behind] = handleOf(field, [0.6, 0, -5]);
    expect(field.pick(alongMinusZ(0.7))!.handle).toBe(front);
    expect(field.pick(alongMinusZ(0))!.handle).toBe(behind);
    behind!.visible = 0;
    field.update(new PerspectiveCamera());
    expect(field.pick(alongMinusZ(0))).toBeUndefined();
  });

  test('a hidden object and one of scale 0 are not hit', () => {
    const field = grove();
    const [front, middle, back] = handleOf(field, [0, 0, 0], [0, 0, -3], [0, 0, -6]);
    expect(field.pick(alongMinusZ())!.handle).toBe(front);
    front!.visible = 0;
    field.update(new PerspectiveCamera());
    expect(field.pick(alongMinusZ())!.handle).toBe(middle);
    middle!.visible = 0.4;
    field.update(new PerspectiveCamera());
    expect(field.pick(alongMinusZ())!.handle).toBe(back);
    back!.scale = 0;
    field.update(new PerspectiveCamera());
    expect(field.pick(alongMinusZ())).toBeUndefined();
  });

  test('near and far forms alike', () => {
    const view = new PerspectiveCamera();
    view.position.set(0, 1, 10);
    const hits = [1000, 0.01].map((reach) => {
      const field = grove({reach});
      const [handle] = handleOf(field, [0, 0, 0]);
      field.update(view);
      let near = 0;
      field.forEachNear(() => near++);
      expect(near).toBe(reach === 1000 ? 1 : 0);
      const hit = field.pick(alongMinusZ())!;
      expect(hit.handle).toBe(handle);
      return hit;
    });
    expect(hits[0]!.point.distanceTo(hits[1]!.point)).toBeCloseTo(0, 6);
    expect(hits[0]!.point.z).toBeCloseTo(0.5, 5);
  });

  test("the field's own matrix counts", () => {
    const field = grove();
    field.position.set(20, 0, 0);
    field.rotation.y = Math.PI / 2;
    const [handle] = handleOf(field, [0, 0, 0]);
    // the box front at +z of the field points to +x in the world
    const hit = field.pick(rayFrom(new Vector3(30, 1, 0), new Vector3(-1, 0, 0)))!;
    expect(hit.handle).toBe(handle);
    expect(hit.point.x).toBeCloseTo(20.5, 5);
    expect(hit.point.z).toBeCloseTo(0, 5);
    expect(hit.distance).toBeCloseTo(9.5, 5);
    expect(field.pick(alongMinusZ())).toBeUndefined();
  });

  test("a ray from inside an object's sphere hits it", () => {
    const field = grove();
    const [handle] = handleOf(field, [0, 0, 0]);
    // 0.9 from the middle of the sphere, outside the box of half a unit
    const hit = field.pick(rayFrom(new Vector3(0, 1, 0.9), new Vector3(0, 0, -1)))!;
    expect(hit.handle).toBe(handle);
    expect(hit.point.z).toBeCloseTo(0.5, 5);
  });

  test("the side of the part's material counts", () => {
    const plane = (side: Side) => new Mesh(new PlaneGeometry(2, 2).translate(0, 1, 0), new MeshBasicNodeMaterial({side}));
    // a plane faces +z: seen from +z it is a front, from -z a back
    const fromFront = alongMinusZ();
    const fromBehind = rayFrom(new Vector3(0, 1, -10), new Vector3(0, 0, 1));
    const single = grove({parts: plane(FrontSide)});
    handleOf(single, [0, 0, 0]);
    expect(single.pick(fromFront)).toBeDefined();
    expect(single.pick(fromBehind)).toBeUndefined();
    const double = grove({parts: plane(DoubleSide)});
    handleOf(double, [0, 0, 0]);
    expect(double.pick(fromBehind)).toBeDefined();
  });

  test('a write counts from the next update()', () => {
    const field = grove();
    const [handle] = handleOf(field, [0, 0, 0]);
    handle!.setPosition(5, 0, 0);
    expect(field.pick(alongMinusZ())!.handle).toBe(handle);
    expect(field.pick(alongMinusZ(5))).toBeUndefined();
    field.update(new PerspectiveCamera());
    expect(field.pick(alongMinusZ())).toBeUndefined();
    expect(field.pick(alongMinusZ(5))!.handle).toBe(handle);
  });

  test('a tilted copy of plantFrom() is not hit', async () => {
    const field = grove();
    const tilted = new InstancedMesh(boxGeometry(), new MeshBasicNodeMaterial(), 1);
    tilted.name = 'oaks';
    tilted.setMatrixAt(
      0,
      new Matrix4().compose(new Vector3(), new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), 0.4), new Vector3(1, 1, 1)),
    );
    const planted = await field.plantFrom(undefined as never, tilted, {species: 'oak', straighten: false});
    expect(planted).toHaveLength(0);
    expect(field.children.some((child) => (child as InstancedMesh).isInstancedMesh)).toBe(true);
    expect(field.pick(alongMinusZ())).toBeUndefined();
  });

  test('a disposed field answers undefined', () => {
    const field = grove();
    handleOf(field, [0, 0, 0]);
    field.dispose();
    expect(field.pick(alongMinusZ())).toBeUndefined();
  });

  describe('refuses', () => {
    test('what is no Ray', () => {
      const field = grove();
      for (const ray of [undefined, null, {}, {origin: new Vector3(), direction: 1}, 'ray']) {
        expect(() => field.pick(ray as never)).toThrow(TypeError);
        expect(() => field.pick(ray as never)).toThrow(
          /^ImpostorField#pick\(\): the ray must be a three\.js Ray, got .* — of a Raycaster, pass raycaster\.ray$/,
        );
      }
    });

    test('a coordinate that is not finite', () => {
      const field = grove();
      expect(() => field.pick(new Ray(new Vector3(0, Number.NaN, 0), new Vector3(0, 0, -1)))).toThrow(RangeError);
      expect(() => field.pick(new Ray(new Vector3(0, 0, 0), new Vector3(0, Number.POSITIVE_INFINITY, -1)))).toThrow(
        /^ImpostorField#pick\(\): the ray must hold finite numbers, got origin \[0, 0, 0\] and direction \[0, Infinity, -1\]/,
      );
    });

    test('a direction of length 0', () => {
      const field = grove();
      expect(() => field.pick(new Ray(new Vector3(0, 0, 0), new Vector3(0, 0, 0)))).toThrow(
        new RangeError('ImpostorField#pick(): the direction of the ray has a length of 0'),
      );
    });
  });
});
