import {float, vec2, vec3} from 'three/tsl';
import {
  Box3,
  BoxGeometry,
  Color,
  Group,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  OrthographicCamera,
  PerspectiveCamera,
  Raycaster,
  Scene,
  type Vector2,
  Vector3,
} from 'three/webgpu';
import {afterEach, describe, expect, test, vi} from 'vitest';
import {Water, type WaterOptions} from './Water.js';
import type {WaterLook} from './waterLook.js';
import * as nodes from './waterNodes.js';
import * as textures from './waterTextures.js';

interface MirrorUnderTest {
  resolutionScale: number;
  updateBefore(frame: unknown): void;
}

const waters: Water[] = [];
const uniforms = new Map<Water, nodes.WaterUniforms>();
const makeWater = (options: Partial<WaterOptions> = {}): Water => {
  const made = vi.spyOn(nodes, 'waterUniforms');
  const water = new Water({level: 0, ...options});
  waters.push(water);
  uniforms.set(water, made.mock.results.at(-1)!.value as nodes.WaterUniforms);
  return water;
};
/** The numbers `water` hands to the GPU, which it keeps to itself. */
const waterUniformsOf = (water: Water): nodes.WaterUniforms => uniforms.get(water)!;

afterEach(() => {
  for (const water of waters.splice(0)) water.dispose();
});

/** A camera 10 above the origin that looks along -z and down. */
const lookOut = (x = 0, y = 10, z = 0, down = -10): PerspectiveCamera => {
  const camera = new PerspectiveCamera(50, 16 / 9, 0.1, 1000);
  camera.position.set(x, y, z);
  camera.lookAt(x, y + down, z - 20);
  camera.updateMatrixWorld();
  return camera;
};

const sheetOf = (water: Water): Mesh => water.children[0] as Mesh;
const box = (x: number, z: number, low = -2, high = 3, half = 5): Box3 =>
  new Box3(new Vector3(x - half, low, z - half), new Vector3(x + half, high, z + half));
const makeMesh = (transparent = false): Mesh => new Mesh(new BoxGeometry(), new MeshBasicMaterial({transparent}));

describe('Water', () => {
  describe('height()', () => {
    /** The swell by hand: a wind along +x of strength 0.5, a scene in metres. */
    const wavesAt = (x: number, z: number, seconds: number): number =>
      [
        [0.15, 17, 0.075],
        [-0.55, 10.5, 0.05],
        [0.8, 6.4, 0.028],
        [-1.2, 3.9, 0.014],
      ].reduce((sum, [turn, length, height]) => {
        const k = (Math.PI * 2) / length!;
        return sum + height! * Math.sin(k * (x * Math.cos(turn!) + z * Math.sin(turn!)) - seconds * Math.sqrt(9.81 * k) * 0.55);
      }, 0);

    test('answers the level and the waves of the last update', () => {
      const water = makeWater({level: 41});
      water.update(lookOut(0, 45), 12.5);
      expect(water.height(8, -5)).toBeCloseTo(41 + wavesAt(8, -5, 12.5), 6);
      water.update(lookOut(0, 45), 0.5);
      expect(water.height(8, -5)).toBeCloseTo(41 + wavesAt(8, -5, 13), 6);
    });

    test('takes the seconds of the frame, as the wind and the tracks do, and a second view of the moment takes none', () => {
      const water = makeWater();
      for (let i = 0; i < 300; i++) water.update(lookOut(), 1 / 60);
      const height = water.height(3, 4);
      expect(height).toBeCloseTo(wavesAt(3, 4, 5), 6);
      const u = waterUniformsOf(water);
      const [seconds, drift] = [u.seconds.value, u.drift.value.x];
      expect([seconds, drift]).toEqual([expect.closeTo(5), expect.closeTo(5)]);
      water.update(lookOut(1), 0);
      expect(water.height(3, 4)).toBe(height);
      expect([u.seconds.value, u.drift.value.x]).toEqual([seconds, drift]);
    });

    test('answers the level alone with a swell of 0, and far from the eye, where no wave is drawn', () => {
      const still = makeWater({level: -7, swell: 0});
      still.update(lookOut(), 3);
      expect(still.height(3, 4)).toBe(-7);
      const water = makeWater();
      water.update(lookOut(), 3);
      expect(water.height(0, -400)).toBe(0);
    });

    test('the waves grow with the wind and the swell', () => {
      const water = makeWater();
      water.setWind(3, 0, 1);
      water.update(lookOut(), 2);
      const storm = water.height(5, 5);
      expect(storm).toBeCloseTo(wavesAt(5, 5, 2) * 1.75, 6);
      water.setLook({swell: 2});
      water.update(lookOut(), 0);
      expect(water.height(5, 5)).toBeCloseTo(storm * 2, 6);
    });
  });

  describe('the sheet', () => {
    test('travels with the eye on the grid of its cells, whatever it hangs in', () => {
      const holder = new Group();
      holder.position.set(500, 60, 0);
      holder.scale.setScalar(3);
      const water = makeWater({level: 2});
      holder.add(water);
      water.update(lookOut(100.2, 10, -31), 0);
      holder.updateMatrixWorld(true);
      const at = new Vector3().setFromMatrixPosition(sheetOf(water).matrixWorld);
      expect(at.y).toBe(2);
      expect(Math.abs(at.x - 100.2)).toBeLessThanOrEqual(0.3 + 1e-9);
      expect(at.x / 0.6).toBeCloseTo(Math.round(at.x / 0.6), 6);
      expect(at.z / 0.6).toBeCloseTo(Math.round(at.z / 0.6), 6);
      // its scale stays its own
      expect(sheetOf(water).matrixWorld.getMaxScaleOnAxis()).toBeCloseTo(1);
    });

    test('takes the layers of the water', () => {
      const water = makeWater();
      water.layers.set(3);
      water.update(lookOut(), 0);
      expect(sheetOf(water).layers.mask).toBe(1 << 3);
    });

    test('is drawn after every opaque mesh, and a higher water after a lower one', () => {
      const low = sheetOf(makeWater({level: -7}));
      const high = makeWater({level: 41});
      expect(low.renderOrder).toBeGreaterThan(100_000);
      expect(sheetOf(high).renderOrder).toBeGreaterThan(low.renderOrder);
      high.level = -20;
      expect(high.level).toBe(-20);
      expect(sheetOf(high).renderOrder).toBeLessThan(low.renderOrder);
    });
  });

  describe('in sight', () => {
    const sees = (water: Water, camera: PerspectiveCamera): boolean => {
      water.update(camera, 0);
      return water.inSight;
    };

    test('is hidden until the first update, and leaves the visible of the water alone', () => {
      const water = makeWater();
      expect(water.inSight).toBe(false);
      expect(sees(water, lookOut())).toBe(true);
      water.visible = false;
      water.update(lookOut(), 1);
      expect(water.visible).toBe(false);
    });

    test('a water without an edge is in sight unless one looks up or stands below it', () => {
      const water = makeWater();
      expect(sees(water, lookOut(0, 10, 0, 30))).toBe(false);
      expect(sees(water, lookOut(0, 10, 0, 0))).toBe(true);
      expect(sees(water, lookOut(0, -3, 0, 5))).toBe(false);
    });

    test('an eye between the still level and the crests has the water in sight, wherever it looks', () => {
      const water = makeWater();
      water.setWind(1, 0, 1);
      expect(sees(water, lookOut(0, 0.02, 0, 0))).toBe(true);
    });

    test('an area is in sight where the camera looks at it', () => {
      const water = makeWater({area: {x: 0, z: -30, width: 20, depth: 10}});
      expect(sees(water, lookOut())).toBe(true);
      expect(sees(water, lookOut(200))).toBe(false);
      expect(sees(water, lookOut(0, 10, -60))).toBe(false);
    });

    test('the wet boxes decide where there are any, and an empty set is dry land', () => {
      const water = makeWater();
      water.wet = new Set();
      expect(sees(water, lookOut())).toBe(false);
      const behind = box(0, 80);
      water.wet.add(behind);
      expect(sees(water, lookOut())).toBe(false);
      water.wet.add(box(0, -30));
      expect(sees(water, lookOut())).toBe(true);
      water.wet = new Set([behind]);
      expect(sees(water, lookOut())).toBe(false);
      water.wet = undefined;
      expect(sees(water, lookOut())).toBe(true);
    });

    test('a box of ground that stays above the level is dry, until the water rises', () => {
      const water = makeWater();
      water.wet = new Set([box(0, -30, 1, 6)]);
      expect(sees(water, lookOut())).toBe(false);
      water.level = 2;
      expect(sees(water, lookOut())).toBe(true);
    });

    test('a wet box beside the area does not count', () => {
      const water = makeWater({area: {x: 0, z: -30, width: 20, depth: 10}});
      water.wet = new Set([box(25, -50)]);
      expect(sees(water, lookOut())).toBe(false);
      water.wet.add(box(12, -30));
      expect(sees(water, lookOut())).toBe(true);
    });
  });

  describe('stir()', () => {
    const drawn = (water: Water): {count: number; places: number[][]} => {
      const {stirs, stirred} = waterUniformsOf(water);
      const count = stirred.value as number;
      return {count, places: (stirs!.array as Vector3[]).slice(0, count).map((at) => at.toArray())};
    };

    test('is drawn after the next update, for every view of the moment, and forgotten with the one after', () => {
      const water = makeWater();
      water.stir(1, 2, 0.5);
      expect(drawn(water).count).toBe(0);
      water.update(lookOut(), 0);
      expect(drawn(water).places).toEqual([[1, 2, 0.5]]);
      // another view of the same moment
      water.update(lookOut(5), 0);
      expect(drawn(water).places).toEqual([[1, 2, 0.5]]);
      water.update(lookOut(), 0.1);
      expect(drawn(water).count).toBe(0);
    });

    test('keeps those nearest to the eye beyond the stirrers', () => {
      const water = makeWater({stirrers: 3});
      for (const x of [40, 3, 90, -1, 25, 7]) water.stir(x, 0, 1);
      water.update(lookOut(), 0);
      expect(
        drawn(water)
          .places.map(([x]) => x)
          .sort((a, b) => a! - b!),
      ).toEqual([-1, 3, 7]);
    });

    test('a strength of 0 takes no place, and a water with no stirrers takes none', () => {
      const water = makeWater({stirrers: 1});
      water.stir(0, 0, 0);
      water.update(lookOut(), 0);
      expect(drawn(water).count).toBe(0);
      const calm = makeWater({stirrers: 0});
      expect(() => {
        calm.stir(0, 0, 1);
        calm.update(lookOut(), 0);
      }).not.toThrow();
    });

    test.each([
      [1023, 0],
      [1024, 50],
    ])('keeps the last 1024 places without an update: %i after the nearest', (others, nearest) => {
      const water = makeWater({stirrers: 1});
      water.stir(0, 0, 1);
      for (let i = 0; i < others; i++) water.stir(50 + i, 0, 1);
      water.update(lookOut(), 0);
      expect(drawn(water).places).toEqual([[nearest, 0, 1]]);
    });

    test('keeps four times the stirrers where that is more', () => {
      const water = makeWater({stirrers: 300});
      for (let i = 0; i < 1201; i++) water.stir(i, 0, 1);
      water.update(lookOut(), 0);
      const xs = drawn(water).places.map(([x]) => x!);
      // the first of 1201 has made room for the last
      expect([xs.length, Math.min(...xs), Math.max(...xs)]).toEqual([300, 1, 300]);
    });

    test('once disposed it does nothing, and still refuses what is no number', () => {
      const water = makeWater();
      water.dispose();
      expect(() => water.stir(1, 2, 1)).not.toThrow();
      expect(() => water.stir(Number.NaN, 0, 1)).toThrow(RangeError);
    });
  });

  describe('inFront()', () => {
    test('lifts the opaque meshes of nested groups and those added later, and leaves transparent ones alone', () => {
      const water = makeWater();
      const holder = new Group();
      const inner = new Group();
      const [deep, glass, late] = [makeMesh(), makeMesh(true), makeMesh()];
      deep.renderOrder = 4;
      inner.add(deep, glass);
      holder.add(inner);
      water.inFront(holder);
      expect(deep.renderOrder).toBeGreaterThan(sheetOf(water).renderOrder);
      expect([holder.renderOrder, inner.renderOrder, glass.renderOrder]).toEqual([0, 0, 0]);

      const branch = new Group();
      inner.add(branch);
      branch.add(late);
      expect(late.renderOrder).toBeGreaterThan(sheetOf(water).renderOrder);
      expect(deep.renderOrder - late.renderOrder).toBe(4);
      inner.remove(branch);
      expect(late.renderOrder).toBe(0);
      branch.add(makeMesh());
      expect(branch.children.at(-1)!.renderOrder).toBe(0);
    });

    test('forget() and dispose() give the order back, and an order written since stays', () => {
      const water = makeWater();
      const [one, two, three] = [makeMesh(), makeMesh(), makeMesh()];
      one.renderOrder = -2;
      for (const mesh of [one, two, three]) water.inFront(mesh);
      water.inFront(one);
      three.renderOrder = 7;
      water.forget(one);
      expect(one.renderOrder).toBe(-2);
      water.dispose();
      expect([two.renderOrder, three.renderOrder]).toEqual([0, 7]);
      expect(() => water.forget(two)).not.toThrow();
    });

    test('two waters lift the same object and each takes back its own', () => {
      const [a, b] = [makeWater(), makeWater({level: 5})];
      const mesh = makeMesh();
      a.inFront(mesh);
      b.inFront(mesh);
      a.forget(mesh);
      expect(mesh.renderOrder).toBeGreaterThan(sheetOf(b).renderOrder);
      b.forget(mesh);
      expect(mesh.renderOrder).toBe(0);
    });
  });

  describe('the mirror', () => {
    /** The base of the mirror, as the material of the water samples it. */
    const mirrorOf = (options: Partial<WaterOptions>) => {
      const built = vi.spyOn(nodes, 'waterPosition');
      const water = makeWater(options);
      const {mirror} = built.mock.results.length ? (built.mock.calls.at(-1)![0] as {mirror?: (uv: unknown) => unknown}) : {};
      return {water, mirror};
    };

    test('leaves out the water itself, other waters and what is unmirrored, and shows them again', () => {
      const {water, mirror} = mirrorOf({mirror: {scale: 0.5}});
      const other = makeWater({level: 5});
      const [boat, hidden, mast] = [makeMesh(), makeMesh(), makeMesh()];
      hidden.visible = false;
      for (const mesh of [boat, hidden]) water.unmirrored(mesh);
      const camera = lookOut();
      for (const each of [water, other]) each.update(camera, 0);

      const all = [sheetOf(water), sheetOf(other), boat, hidden, mast];
      const seen: boolean[][] = [];
      const target = {width: 400, height: 200};
      const renderer = {
        getDrawingBufferSize: (size: Vector2) => size.set(800, 400),
        getRenderTarget: () => target,
        getActiveCubeFace: () => 0,
        getActiveMipmapLevel: () => 0,
        getMRT: () => null,
        getRenderObjectFunction: () => null,
        getClearColor: (color: Color) => color,
        getClearAlpha: () => 1,
        getPixelRatio: () => 1,
        getScissorTest: () => false,
        setScissorTest: () => {},
        setPixelRatio: () => {},
        setMRT: () => {},
        setRenderObjectFunction: () => {},
        setClearColor: () => {},
        setRenderTarget: () => {},
        render: () => seen.push(all.map(({visible}) => visible)),
      };
      const base = (mirror!(vec2(0)) as {node: {reflector: MirrorUnderTest}}).node.reflector;
      base.updateBefore({renderer, camera, scene: new Scene(), material: sheetOf(water).material});
      expect(seen).toEqual([[false, false, false, false, true]]);
      expect(all.map(({visible}) => visible)).toEqual([true, true, true, false, true]);
      expect(base.resolutionScale).toBe(0.25); // half of a picture half as wide as the canvas
    });

    test('is not there without a scale', () => {
      expect(mirrorOf({mirror: false}).mirror).toBeUndefined();
    });
  });

  test('setSun() takes the direction of a vector of any length', () => {
    const water = makeWater();
    const towardsSun = new Vector3(0, 30, -40);
    water.setSun(towardsSun);
    expect(waterUniformsOf(water).sun.value.toArray()).toEqual([0, 0.6, -0.8]);
    expect(towardsSun.toArray()).toEqual([0, 30, -40]);
  });

  describe('raycast()', () => {
    test('answers only between near and far of the ray', () => {
      const water = makeWater();
      const down = (near: number, far: number) =>
        new Raycaster(new Vector3(0, 10, 0), new Vector3(0, -1, 0), near, far).intersectObject(water);
      expect(down(0, 9)).toHaveLength(0);
      expect(down(11, 100)).toHaveLength(0);
      expect(down(0, 11)).toMatchObject([{distance: 10, object: water}]);
    });

    const hits = (water: Water, x: number, y: number, z: number, down: number): Vector3[] =>
      new Raycaster(new Vector3(x, y, z), new Vector3(0, down, -1).normalize()).intersectObject(water).map(({point}) => point);

    test('answers the place of the still surface', () => {
      const water = makeWater({level: 2});
      const [point, ...more] = hits(water, 1, 12, 0, -1);
      expect(point?.toArray().map((c) => Math.round(c * 1e6) / 1e6)).toEqual([1, 2, -10]);
      expect(more).toEqual([]);
    });

    test('misses from below, beside the area, and once disposed', () => {
      const water = makeWater({area: {x: 0, z: -10, width: 4, depth: 4}});
      expect(hits(water, 0, 10, 0, -1)).toHaveLength(1);
      expect(hits(water, 3, 10, 0, -1)).toHaveLength(0);
      expect(hits(water, 0, -10, 0, 1)).toHaveLength(0);
      water.dispose();
      expect(hits(water, 0, 10, 0, -1)).toHaveLength(0);
    });
  });

  describe('refuses', () => {
    test.each<[string, unknown, string]>([
      ['options that are none', undefined, 'the options must be an object {level, …}, got undefined'],
      ['no level', {}, 'level must be a finite number, got undefined'],
      ['a level that is not finite', {level: Number.NaN}, 'level must be a finite number, got NaN'],
      ['an area that is none', {area: 4}, 'area must be an object {x, z, width, depth}, got 4'],
      ['an area without a middle', {area: {x: 0, width: 3, depth: 3}}, 'area.z must be a finite number, got undefined'],
      ['an area without a side', {area: {x: 0, z: 0, width: 0, depth: 3}}, 'area.width must be a finite number above 0, got 0'],
      ['a depth of 0', {depth: 0}, 'depth must be a finite number above 0, got 0'],
      ['a metre of 0', {unitsPerMetre: 0}, 'unitsPerMetre must be a finite number above 0, got 0'],
      ['a mirror that is true', {mirror: true}, 'mirror must be an object {scale} or false, got true'],
      ['a mirror of 0', {mirror: {scale: 0}}, 'mirror.scale must be a finite number above 0 and of 1 or less, got 0'],
      ['a mirror above 1', {mirror: {scale: 2}}, 'mirror.scale must be a finite number above 0 and of 1 or less, got 2'],
      ['half a stirrer', {stirrers: 1.5}, 'stirrers must be a whole number of 0 or more, got 1.5'],
      ['a swell below 0', {swell: -1}, 'swell must be a finite number of 0 or more, got -1'],
      ['ripples below 0', {ripples: -1}, 'ripples must be a finite number of 0 or more, got -1'],
      ['foam without a ground', {foam: 1}, 'foam above 0 needs a ground'],
      ['a reflectivity above 1', {reflectivity: 1.5}, 'reflectivity must be a finite number from 0 to 1, got 1.5'],
      ['two rates', {absorption: [1, 2]}, 'absorption must be three finite numbers of 0 or more, [red, green, blue], got [1, 2]'],
      ['a rate below 0', {absorption: [1, 2, -1]}, 'absorption must be three finite numbers of 0 or more'],
      ['a colour that is none', {deep: {}}, 'deep must be a color'],
      ['a ground that is not finite', {ground: Number.NaN}, 'ground must be a finite number, got NaN'],
      [
        'a ground without heightNode()',
        {ground: {height: () => 3}},
        'ground must be a height or an object with heightNode(xz), such as a Terrain, got ',
      ],
      [
        'a ground of null',
        {ground: null},
        'ground must be a height or an object with heightNode(xz), such as a Terrain, got null',
      ],
      ['a ground that answers a number', {ground: {heightNode: () => 3}}, 'ground.heightNode must answer a TSL node, got 3'],
      ['a sunAt that answers nothing', {sunAt: () => undefined}, 'sunAt must answer a TSL node, got undefined'],
      ['a light that is no function', {light: 'sun'}, 'light must be a function, got "sun"'],
      ['a finish that answers a colour', {finish: () => 'red'}, 'finish must answer a TSL node, got "red"'],
    ])('new Water(): %s', (_, options, message) => {
      const given = (options === undefined || 'level' in (options as object) || Object.keys(options as object).length === 0
        ? options
        : {level: 0, ...(options as object)}) as unknown as WaterOptions;
      expect(() => new Water(given)).toThrow(`new Water(): ${message}`);
    });

    test('a name three.js does not know as a colour', () => {
      vi.spyOn(console, 'warn').mockImplementation(() => {});
      expect(() => new Water({level: 0, shallow: 'swampish'})).toThrow('new Water(): shallow must be a color');
    });

    test('what a refused water has borrowed is nothing', () => {
      const borrow = vi.spyOn(textures, 'borrowWaterTextures');
      expect(() => new Water({level: 0, mirror: {scale: 9}})).toThrow();
      expect(borrow).not.toHaveBeenCalled();
    });

    test('an unusable level, sun, wind, look, place, time and camera, and keeps what it had', () => {
      const water = makeWater({level: 3});
      expect(() => {
        water.level = Number.POSITIVE_INFINITY;
      }).toThrow('Water: level must be a finite number, got Infinity');
      expect(water.level).toBe(3);
      const bad = <T>(value: unknown): T => value as T;
      expect(() => water.setSun(bad([0, 1, 0]))).toThrow('Water#setSun(): towardsSun must be a three.js Vector3, got [0, 1, 0]');
      expect(() => water.setSun(new Vector3())).toThrow(
        'Water#setSun(): towardsSun must hold finite numbers and have a length above 0',
      );
      expect(() => water.setWind(0, 0, 0.5)).toThrow(
        'Water#setWind(): x and z must be finite numbers and not both 0, got 0 and 0',
      );
      expect(() => water.setWind(Number.NaN, 0, 0.5)).toThrow('got NaN and 0');
      expect(() => water.setWind(1, 0, 2)).toThrow('Water#setWind(): strength must be a finite number from 0 to 1, got 2');
      expect(() => water.setLook(bad(7))).toThrow('Water#setLook(): the look must be an object, got 7');
      expect(() => water.setLook({swell: 3, foam: 1})).toThrow('Water#setLook(): foam above 0 needs a ground');
      expect(() => water.stir(Number.NaN, 0, 1)).toThrow('Water#stir(): x must be a finite number, got NaN');
      expect(() => water.stir(0, 0, -1)).toThrow('Water#stir(): strength must be a finite number of 0 or more, got -1');
      expect(() => water.height(0, bad('1'))).toThrow('Water#height(): z must be a finite number, got "1"');
      for (const [seconds, written] of [
        [Number.NaN, 'NaN'],
        [-0.1, '-0.1'],
      ] as const) {
        expect(() => water.update(lookOut(), seconds)).toThrow(
          `Water#update(): seconds must be a finite number of 0 or more, got ${written}`,
        );
      }
      expect(() => water.update(bad(new OrthographicCamera()), 0)).toThrow(
        'Water#update(): the camera must be a three.js PerspectiveCamera, got OrthographicCamera',
      );
      expect(() => water.causticsNode(bad(3))).toThrow('Water#causticsNode(): position must be a TSL node, got 3');
      // the swell of the refused look has not been taken
      water.update(lookOut(0, 13), 1);
      const plain = makeWater({level: 3});
      plain.update(lookOut(0, 13), 1);
      expect(water.height(4, 4)).toBe(plain.height(4, 4));
    });

    test.each(['inFront', 'unmirrored'] as const)('%s(): what is no object, and what holds the water', (call) => {
      const water = makeWater();
      const scene = new Scene();
      const group = new Group();
      scene.add(group);
      group.add(water);
      expect(() => water[call]({} as Object3D)).toThrow(`Water#${call}(): the object must be a three.js Object3D, got {}`);
      expect(() => water[call](water)).toThrow(`Water#${call}(): the object must not be the water itself or hold it, got Water`);
      expect(() => water[call](scene)).toThrow('got Scene');
      expect(() => water[call](new Object3D())).not.toThrow();
    });
  });

  describe('setLook()', () => {
    test('writes what is named and leaves the rest', () => {
      const water = makeWater({ground: -3, deep: '#000011'});
      const u = waterUniformsOf(water);
      const shallow = (u.shallow.value as Color).getHex();
      water.setLook({deep: new Color(2, 0, 0), absorption: [1, 2, 3], reflectivity: 0.5, foam: 0} satisfies Partial<WaterLook>);
      expect((u.deep.value as Color).r).toBe(2);
      expect((u.absorption.value as Vector3).toArray()).toEqual([1, 2, 3]);
      expect([u.reflectivity.value, u.foam.value]).toEqual([0.5, 0]);
      expect((u.shallow.value as Color).getHex()).toBe(shallow);
    });

    test('foam starts at 1 over a ground with a shore and at 0 elsewhere; a level bed takes one that is asked for', () => {
      expect(waterUniformsOf(makeWater({ground: {heightNode: () => float(-3)}})).foam.value).toBe(1);
      expect(waterUniformsOf(makeWater({ground: -3})).foam.value).toBe(0);
      expect(waterUniformsOf(makeWater({ground: -3, foam: 3})).foam.value).toBe(3);
      expect(waterUniformsOf(makeWater({swell: undefined} as unknown as WaterOptions)).foam.value).toBe(0);
    });
  });

  test('hands the page functions nodes, and takes what they answer', () => {
    const slope = {
      fall: -0.2,
      heightNode: vi.fn(function (this: {fall: number}, xz) {
        return xz.x.mul(this.fall);
      }),
    };
    const light = vi.fn((color, sunlit) => color.mul(sunlit));
    const sunAt = vi.fn((position) => position.y);
    const water = makeWater({ground: slope, light, sunAt, finish: (color) => color});
    expect(slope.heightNode).toHaveBeenCalled();
    expect(sunAt).toHaveBeenCalled();
    expect(light).toHaveBeenCalled();
    expect((sheetOf(water).material as MeshBasicMaterial).fog).toBe(false);
    expect((sheetOf(makeWater()).material as MeshBasicMaterial).fog).toBe(true);
    expect((water.causticsNode(vec3(0)) as {isNode?: boolean}).isNode).toBe(true);
    expect(
      (makeWater({area: {x: 0, z: 0, width: 1, depth: 1}}).causticsNode(vec3(vec2(0), 0)) as {isNode?: boolean}).isNode,
    ).toBe(true);
  });

  describe('dispose()', () => {
    test('releases the sheet and its material, gives the textures back and leaves the scene, once', () => {
      const scene = new Scene();
      const water = makeWater();
      scene.add(water);
      const back = vi.spyOn(textures, 'returnWaterTextures');
      const geometry = vi.spyOn(sheetOf(water).geometry, 'dispose');
      const material = vi.spyOn(sheetOf(water).material as MeshBasicMaterial, 'dispose');

      water.dispose();
      water.dispose();

      for (const call of [back, geometry, material]) expect(call).toHaveBeenCalledOnce();
      expect(scene.children).toEqual([]);
    });

    test('afterwards an update draws nothing, causticsNode() throws and the rest does no harm', () => {
      const water = makeWater();
      water.update(lookOut(), 1);
      const height = water.height(5, 5);
      water.dispose();
      water.update(lookOut(), 2);
      expect(water.inSight).toBe(false);
      expect(() => water.causticsNode(vec3(0))).toThrow('Water#causticsNode(): the water is disposed');
      const mesh = makeMesh();
      water.inFront(mesh);
      water.unmirrored(mesh);
      water.setWind(1, 1, 1);
      water.setLook({swell: 3});
      // height() answers from the waves of the last update(), so only a further one would show the new wind and swell
      water.update(lookOut(), 2);
      expect(mesh.renderOrder).toBe(0);
      expect(water.height(5, 5)).toBe(height);
      // a water that lives moves under the same calls, so the height above holds for dispose() alone
      const living = makeWater();
      living.update(lookOut(), 1);
      living.setWind(1, 1, 1);
      living.setLook({swell: 3});
      living.update(lookOut(), 2);
      expect(living.height(5, 5)).not.toBeCloseTo(height);
    });

    test('leaves what it was handed alone', () => {
      const mesh = makeMesh();
      const water = makeWater();
      const geometry = vi.spyOn(mesh.geometry, 'dispose');
      water.inFront(mesh);
      water.unmirrored(mesh);
      water.dispose();
      expect(geometry).not.toHaveBeenCalled();
      expect(mesh.visible).toBe(true);
    });
  });
});
