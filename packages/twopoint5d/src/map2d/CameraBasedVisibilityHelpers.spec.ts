import type {BufferAttribute, BufferGeometry, Box3Helper, LineBasicMaterial, LineSegments, Material} from 'three/webgpu';
import {Box3, Color, Matrix4, Object3D, Plane, Vector2, Vector3} from 'three/webgpu';
import {describe, expect, test, vi} from 'vitest';

import type {CameraBasedVisibility, TileBox} from './CameraBasedVisibility.js';
import {CameraBasedVisibilityHelpers} from './CameraBasedVisibilityHelpers.js';
import {createTilesWithinCoords} from './createTilesWithinCoords.js';
import {Map2DTileCoordsUtil} from './Map2DTileCoordsUtil.js';
import {packTileCoords} from './tileKeys.js';

// The helpers read a handful of members off the visibility and never call back into it, so an
// object carrying those members is enough to drive them. The tile set comes from the caller,
// because the tile helpers are built from it.
function makeTileBox(x: number, y: number, primary: boolean): TileBox {
  return {
    packedKey: packTileCoords(x, y),
    x,
    y,
    coords: createTilesWithinCoords(),
    primary,
    box: new Box3(new Vector3(x, 0, y), new Vector3(x + 1, 1, y + 1)),
    frustumBox: new Box3(new Vector3(x - 1, -1, y - 1), new Vector3(x + 2, 2, y + 2)),
    centerWorld: new Vector3(x + 0.5, 0, y + 0.5),
    distanceToCamera: 0,
    map2dTile: undefined,
  };
}

function makeVisibility(visibles: TileBox[] = [], pointsOnPlane: Vector3[] = []): CameraBasedVisibility {
  return {
    planeWorld: new Plane(new Vector3(0, 1, 0), 0),
    pointOnPlane: new Vector3(1, 0, 1),
    pointsOnPlane,
    planeOrigin: new Vector3(),
    visibles,
    map2dTileCoords: new Map2DTileCoordsUtil(),
    matrixWorld: new Matrix4(),
    planeCoords2D: new Vector2(),
    serial: 0,
  } as unknown as CameraBasedVisibility;
}

/** The frustum box helpers of the current set, in the order they were built. */
function boxHelpers(scene: Object3D): Box3Helper[] {
  return scene.children.filter((node): node is Box3Helper => node.type === 'Box3Helper');
}

function boxHelperColors(scene: Object3D): string[] {
  return boxHelpers(scene).map((helper) => (helper.material as LineBasicMaterial).color.getHexString());
}

/**
 * The frustum box helpers on show for the tiles that are not primary — not around a point where a
 * probe ray met the plane — and what `maxDebugHelpers` limits. They are told apart by
 * `frustumBoxHelperColor`, the one colour only they carry.
 */
function debugFrustumBoxes(scene: Object3D): Box3Helper[] {
  return boxHelpers(scene).filter(
    (helper) => helper.visible && (helper.material as LineBasicMaterial).color.getHexString() === '777777',
  );
}

/** The one node of `scene` that draws the tile boxes, or `undefined` before the first tile box. */
function tileBoxNode(scene: Object3D): LineSegments<BufferGeometry, LineBasicMaterial> | undefined {
  const nodes = scene.children.filter((node) => node.type === 'LineSegments');
  expect(nodes.length, 'tile box nodes').toBeLessThanOrEqual(1);
  return nodes[0] as LineSegments<BufferGeometry, LineBasicMaterial> | undefined;
}

interface DrawnTileBox {
  min: number[];
  max: number[];
  color: string;
}

/** The tile boxes the tile box node of `scene` draws, read off its draw range, its corners and its colors. */
function tileBoxes(scene: Object3D): DrawnTileBox[] {
  const node = tileBoxNode(scene);
  if (node === undefined || !node.visible) return [];
  const position = node.geometry.getAttribute('position') as BufferAttribute;
  const color = node.geometry.getAttribute('color') as BufferAttribute;
  const boxes: DrawnTileBox[] = [];
  for (let box = 0; box < node.geometry.drawRange.count / 24; box++) {
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    for (let corner = box * 8; corner < box * 8 + 8; corner++) {
      for (let axis = 0; axis < 3; axis++) {
        const value = position.getComponent(corner, axis);
        min[axis] = Math.min(min[axis]!, value);
        max[axis] = Math.max(max[axis]!, value);
      }
    }
    const hex = new Color(color.getX(box * 8), color.getY(box * 8), color.getZ(box * 8)).getHexString();
    boxes.push({min, max, color: hex});
  }
  return boxes;
}

const tileBoxColors = (scene: Object3D): string[] => tileBoxes(scene).map((box) => box.color);

function spyOnReleases(scene: Object3D) {
  return scene.children.map((node) => {
    const geometry = (node as unknown as {geometry?: BufferGeometry}).geometry;
    const material = (node as unknown as {material?: Material}).material;
    return {
      geometry: geometry ? vi.spyOn(geometry, 'dispose') : undefined,
      material: material ? vi.spyOn(material, 'dispose') : undefined,
    };
  });
}

describe('CameraBasedVisibilityHelpers', () => {
  test('builds its set in a host without a document', () => {
    // this suite runs in Node, and there — as in a worker — no DOM exists
    expect(typeof document).toBe('undefined');

    const scene = new Object3D();
    const helpers = new CameraBasedVisibilityHelpers(makeVisibility());

    helpers.add(scene);

    expect(() => {
      helpers.show = true;
    }).not.toThrow();

    // one PlaneHelper and four point helpers
    expect(scene.children).toHaveLength(5);
  });

  test('releases the geometry and the material of every helper node it takes down', () => {
    const scene = new Object3D();
    const helpers = new CameraBasedVisibilityHelpers(makeVisibility());

    helpers.add(scene);
    helpers.show = true;

    // one PlaneHelper and four point helpers
    expect(scene.children).toHaveLength(5);
    expect(scene.children.filter((node) => node.type === 'Mesh')).toHaveLength(4);

    const released = spyOnReleases(scene);

    helpers.show = false;

    expect(scene.children).toHaveLength(0);

    for (const node of released) {
      expect(node.geometry).toBeDefined();
      expect(node.material).toBeDefined();
      expect(node.geometry!).toHaveBeenCalledTimes(1);
      expect(node.material!).toHaveBeenCalledTimes(1);
    }
  });

  test('an update finds nothing to do while the visibility stands still', () => {
    const scene = new Object3D();
    const helpers = new CameraBasedVisibilityHelpers(makeVisibility());

    helpers.add(scene);
    helpers.show = true;

    const nodes = [...scene.children];
    const released = spyOnReleases(scene);

    helpers.update();

    expect(scene.children, 'the same nodes, in the same order').toEqual(nodes);
    for (const node of released) {
      expect(node.geometry!).toHaveBeenCalledTimes(0);
      expect(node.material!).toHaveBeenCalledTimes(0);
    }
  });

  test('an update after a recomputation writes into the nodes it already has', () => {
    const scene = new Object3D();
    const visibility = makeVisibility();
    const helpers = new CameraBasedVisibilityHelpers(visibility);

    helpers.add(scene);
    helpers.show = true;

    const nodes = [...scene.children];
    const released = spyOnReleases(scene);

    visibility.pointOnPlane!.set(5, 0, 7);
    (visibility as unknown as {serial: number}).serial += 1;
    helpers.update();

    expect(scene.children, 'the same nodes, in the same order').toEqual(nodes);
    expect(
      scene.children.some((node) => node.type === 'Mesh' && node.position.equals(new Vector3(5, 0, 7))),
      'and the point helper followed the point it marks',
    ).toBe(true);
    for (const node of released) {
      expect(node.geometry!).toHaveBeenCalledTimes(0);
      expect(node.material!).toHaveBeenCalledTimes(0);
    }
  });

  test('marks every point the probe rays of the view frustum found', () => {
    const scene = new Object3D();
    const helpers = new CameraBasedVisibilityHelpers(
      makeVisibility([], [new Vector3(1, 0, 1), new Vector3(9, 0, 3), new Vector3(-4, 0, 7)]),
    );

    helpers.add(scene);
    helpers.show = true;

    // the five nodes of a single point on the plane, and one more per further point
    expect(scene.children).toHaveLength(7);

    const marked = scene.children.filter((node) => node.type === 'Mesh').map((node) => node.position.toArray());

    expect(marked, 'the points of the second and the third ray are marked as well').toEqual(
      expect.arrayContaining([
        [9, 0, 3],
        [-4, 0, 7],
      ]),
    );
  });

  test('builds no helper while no scene has been handed over', () => {
    const helpers = new CameraBasedVisibilityHelpers(makeVisibility());

    expect(() => {
      helpers.show = true;
      helpers.update();
    }, 'a helper set with nowhere to go is not built').not.toThrow();

    const scene = new Object3D();
    helpers.add(scene);
    helpers.update();

    expect(scene.children, 'and the scene gets the full set once it is there').toHaveLength(5);
  });

  test('a color written on the helpers reaches the next update', () => {
    const scene = new Object3D();
    const visibles = [makeTileBox(0, 0, true), makeTileBox(1, 0, false)];
    const helpers = new CameraBasedVisibilityHelpers(makeVisibility(visibles));

    helpers.add(scene);
    helpers.show = true;

    expect(boxHelperColors(scene), 'the frustum box of each tile').toEqual(['ffffff', '777777']);
    expect(tileBoxColors(scene), 'the tile box of each tile').toEqual(['ff0066', '772222']);

    helpers.tileBoxHelperColor.set(0x00ff00);
    helpers.update();

    expect(tileBoxColors(scene), 'the tile box of the plain tile followed').toEqual(['ff0066', '00ff00']);
  });

  test('maxDebugHelpers counts the frustum boxes that were built, not the tiles walked past', () => {
    const scene = new Object3D();
    const visibles = [
      makeTileBox(0, 0, true),
      makeTileBox(1, 0, true),
      makeTileBox(2, 0, false),
      makeTileBox(3, 0, false),
      makeTileBox(4, 0, false),
    ];
    const helpers = new CameraBasedVisibilityHelpers(makeVisibility(visibles));
    helpers.maxDebugHelpers = 2;

    helpers.add(scene);
    helpers.show = true;

    // the two primary tiles stand where a bound read off the loop index would have been spent on
    // them, and three plain tiles stand where the number itself has to hold
    expect(debugFrustumBoxes(scene), 'two of the three plain tiles got their frustum box').toHaveLength(2);
  });

  test('maxDebugHelpers reaches the next update', () => {
    const scene = new Object3D();
    const visibles = [makeTileBox(0, 0, true), makeTileBox(1, 0, false)];
    const helpers = new CameraBasedVisibilityHelpers(makeVisibility(visibles));

    helpers.add(scene);
    helpers.show = true;

    expect(boxHelpers(scene).map((helper) => helper.visible)).toEqual([true, true]);

    helpers.maxDebugHelpers = 0;
    helpers.update();

    expect(
      boxHelpers(scene).map((helper) => helper.visible),
      'the frustum box of the plain tile is out of sight',
    ).toEqual([true, false]);
    expect(tileBoxes(scene), 'the tile boxes').toHaveLength(2);
  });

  test('a scene this set was never handed keeps its nodes where they are', () => {
    const scene = new Object3D();
    const visibility = makeVisibility();
    const helpers = new CameraBasedVisibilityHelpers(visibility);

    helpers.add(scene);
    helpers.show = true;

    const nodes = [...scene.children];
    const released = spyOnReleases(scene);

    helpers.remove(new Object3D());

    expect(scene.children, 'the set stays where it was put').toEqual(nodes);
    for (const node of released) {
      expect(node.geometry!).toHaveBeenCalledTimes(0);
      expect(node.material!).toHaveBeenCalledTimes(0);
    }

    // a build the pools survived writes into the nodes that are already there; one that lost
    // them would put a second set on top of the first
    (visibility as unknown as {serial: number}).serial += 1;
    helpers.update();

    expect(scene.children, 'and the next build writes into the same nodes').toEqual(nodes);
    for (const node of released) {
      expect(node.geometry!).toHaveBeenCalledTimes(0);
      expect(node.material!).toHaveBeenCalledTimes(0);
    }
  });

  test('a shrinking tile set keeps its frustum box helpers and takes the surplus out of sight', () => {
    const scene = new Object3D();
    const visibles = [makeTileBox(0, 0, true), makeTileBox(1, 0, false)];
    const visibility = makeVisibility(visibles);
    const helpers = new CameraBasedVisibilityHelpers(visibility);

    helpers.add(scene);
    helpers.show = true;

    expect(scene.children, 'plane, four points, two frustum boxes, the tile box node').toHaveLength(8);

    const nodes = [...scene.children];
    const released = spyOnReleases(scene);

    visibles.length = 1;
    (visibility as unknown as {serial: number}).serial += 1;
    helpers.update();

    expect(scene.children, 'the same nodes, in the same order').toEqual(nodes);
    expect(
      boxHelpers(scene).map((helper) => helper.visible),
      'the frustum box of the tile that fell away is hidden',
    ).toEqual([true, false]);
    for (const node of released) {
      expect(node.geometry!).toHaveBeenCalledTimes(0);
      expect(node.material!).toHaveBeenCalledTimes(0);
    }
  });

  test('draws every tile box in one node, whatever the number of tiles', () => {
    const scene = new Object3D();
    const visibles = Array.from({length: 40}, (_, i) => makeTileBox(i % 8, Math.floor(i / 8), i === 0));
    const helpers = new CameraBasedVisibilityHelpers(makeVisibility(visibles));
    helpers.maxDebugHelpers = 0;

    helpers.add(scene);
    helpers.show = true;

    expect(scene.children, 'plane, four points, one frustum box, the tile box node').toHaveLength(7);
    const drawn = tileBoxes(scene);
    expect(drawn, 'a box for every tile').toHaveLength(40);
    for (const [i, tile] of visibles.entries()) {
      // the default tileBoxHelperExpand of -0.01 takes a hundredth of the size off each side
      const box = drawn[i]!;
      for (let axis = 0; axis < 3; axis++) {
        expect(box.min[axis], `min of box ${i}, axis ${axis}`).toBeCloseTo(tile.box.min.getComponent(axis) + 0.01, 5);
        expect(box.max[axis], `max of box ${i}, axis ${axis}`).toBeCloseTo(tile.box.max.getComponent(axis) - 0.01, 5);
      }
      expect(box.color, `color of box ${i}`).toBe(i === 0 ? 'ff0066' : '772222');
    }
  });

  test('a tile set that grows past the room of the node builds a larger geometry and releases the one before', () => {
    const scene = new Object3D();
    const visibles = [makeTileBox(0, 0, true), makeTileBox(1, 0, false)];
    const visibility = makeVisibility(visibles);
    const helpers = new CameraBasedVisibilityHelpers(visibility);
    helpers.maxDebugHelpers = 0;

    helpers.add(scene);
    helpers.show = true;

    const node = tileBoxNode(scene)!;
    expect(node, 'the tile box node').toBeDefined();
    const before = node.geometry;
    const release = vi.spyOn(before, 'dispose');

    for (let i = 2; i < 40; i++) visibles.push(makeTileBox(i, 0, false));
    (visibility as unknown as {serial: number}).serial += 1;
    helpers.update();

    expect(tileBoxNode(scene), 'the same node').toBe(node);
    expect(node.geometry, 'a geometry of its own for the larger set').not.toBe(before);
    expect(release, 'the geometry before').toHaveBeenCalledTimes(1);
    expect(tileBoxes(scene), 'a box for every tile').toHaveLength(40);
  });

  test('a shrinking tile set keeps its tile box node and draws only the boxes it has', () => {
    const scene = new Object3D();
    const visibles = [makeTileBox(0, 0, true), makeTileBox(1, 0, false)];
    const visibility = makeVisibility(visibles);
    const helpers = new CameraBasedVisibilityHelpers(visibility);

    helpers.add(scene);
    helpers.show = true;

    const node = tileBoxNode(scene)!;
    expect(node, 'the tile box node').toBeDefined();
    const geometry = node.geometry;
    const released = vi.spyOn(geometry, 'dispose');

    visibles.length = 1;
    (visibility as unknown as {serial: number}).serial += 1;
    helpers.update();

    expect(tileBoxNode(scene), 'the same node').toBe(node);
    expect(node.geometry, 'the same geometry').toBe(geometry);
    expect(released).not.toHaveBeenCalled();
    expect(tileBoxColors(scene), 'the box of the tile that stays').toEqual(['ff0066']);

    visibles.length = 0;
    (visibility as unknown as {serial: number}).serial += 1;
    helpers.update();

    expect(node.visible, 'a node without a box is out of sight').toBe(false);
    expect(tileBoxes(scene)).toHaveLength(0);
  });

  test('the scene it was handed takes the whole set down again', () => {
    const scene = new Object3D();
    const helpers = new CameraBasedVisibilityHelpers(makeVisibility());

    helpers.add(scene);
    helpers.show = true;

    const released = spyOnReleases(scene);

    helpers.remove(scene);

    expect(scene.children).toHaveLength(0);
    for (const node of released) {
      expect(node.geometry!).toHaveBeenCalledTimes(1);
      expect(node.material!).toHaveBeenCalledTimes(1);
    }
  });

  test('a map added to the scene graph after show = true gets the plane, the points and the frustum boxes in the root on the next update', () => {
    const map = new Object3D();
    const scene = new Object3D();
    const helpers = new CameraBasedVisibilityHelpers(makeVisibility([makeTileBox(0, 0, true), makeTileBox(1, 0, false)]));

    // built while the map is a root of its own
    helpers.add(map);
    helpers.show = true;

    // the visibility has not recomputed, so the set stands as it was built
    scene.add(map);
    helpers.update();

    const worldNodes = scene.children.filter((node) => node !== map);
    expect(
      worldNodes.filter((node) => node.type === 'PlaneHelper'),
      'the plane',
    ).toHaveLength(1);
    expect(
      worldNodes.filter((node) => node.type === 'Mesh'),
      'the four points',
    ).toHaveLength(4);
    expect(boxHelperColors(scene), 'the frustum boxes').toEqual(['ffffff', '777777']);
    expect(map.children, 'nothing but the tile box node stays in the map').toHaveLength(1);
    expect(tileBoxColors(map), 'the tile boxes').toEqual(['ff0066', '772222']);
  });

  test('a map moved to another scene graph takes those nodes along, and remove() finds them there', () => {
    const map = new Object3D();
    const sceneA = new Object3D();
    const sceneB = new Object3D();
    sceneA.add(map);
    const helpers = new CameraBasedVisibilityHelpers(makeVisibility([makeTileBox(0, 0, true)]));

    helpers.add(map);
    helpers.show = true;
    expect(sceneA.children, 'the map, the plane, four points and a frustum box').toHaveLength(7);

    sceneB.add(map);
    helpers.update();

    expect(sceneA.children, 'nothing stays behind').toHaveLength(0);
    expect(sceneB.children, 'the map, the plane, four points and a frustum box').toHaveLength(7);

    helpers.remove(map);

    const isHelper = (node: Object3D): boolean => node.userData['isHelper'] === true;
    expect(sceneA.children.filter(isHelper)).toHaveLength(0);
    expect(sceneB.children.filter(isHelper)).toHaveLength(0);
    expect(map.children.filter(isHelper)).toHaveLength(0);
    expect(sceneB.children).toEqual([map]);
  });

  describe('dispose()', () => {
    test('releases the geometry and the material of every node it built', () => {
      const scene = new Object3D();
      const helpers = new CameraBasedVisibilityHelpers(makeVisibility());

      helpers.add(scene);
      helpers.show = true;

      const released = spyOnReleases(scene);
      expect(released, 'the set stands before it is taken down').not.toHaveLength(0);

      helpers.dispose();

      expect(scene.children).toHaveLength(0);
      for (const node of released) {
        expect(node.geometry).toBeDefined();
        expect(node.material).toBeDefined();
        expect(node.geometry!).toHaveBeenCalledTimes(1);
        expect(node.material!).toHaveBeenCalledTimes(1);
      }
    });

    test('leaves the scene it was handed and the visibility it reads alone', () => {
      const scene = new Object3D();
      const visibility = makeVisibility();
      const helpers = new CameraBasedVisibilityHelpers(visibility);

      helpers.add(scene);
      helpers.show = true;

      // a node this set never built, in the scene it was handed
      const ownNode = new Object3D();
      scene.add(ownNode);

      helpers.dispose();

      expect(scene.children, 'only the node of the caller is left').toEqual([ownNode]);

      // the scene is still a scene: it takes another node and gives it up again
      const oneMore = new Object3D();
      scene.add(oneMore);
      expect(scene.children).toEqual([ownNode, oneMore]);
      oneMore.removeFromParent();

      expect(helpers.cameraBasedVisibility, 'the visibility was handed in and stays').toBe(visibility);
      expect(visibility.pointOnPlane, 'and nothing in it was cleared').toEqual(new Vector3(1, 0, 1));
    });

    test('stays down after dispose()', () => {
      const scene = new Object3D();
      const visibility = makeVisibility();
      const helpers = new CameraBasedVisibilityHelpers(visibility);

      helpers.add(scene);
      helpers.show = true;

      helpers.dispose();

      expect(helpers.isDisposed).toBe(true);
      expect(helpers.show).toBe(false);

      const otherScene = new Object3D();

      expect(() => {
        helpers.show = true;
        helpers.add(otherScene);
        helpers.remove(scene);
        (visibility as unknown as {serial: number}).serial += 1;
        helpers.update();
      }).not.toThrow();

      expect(helpers.show, 'a write to show does nothing').toBe(false);
      expect(scene.children, 'the scene it was handed stays empty').toHaveLength(0);
      expect(otherScene.children, 'and no set is built anywhere else').toHaveLength(0);
    });

    test('a second dispose() releases nothing a second time', () => {
      const scene = new Object3D();
      const helpers = new CameraBasedVisibilityHelpers(makeVisibility());

      helpers.add(scene);
      helpers.show = true;

      const released = spyOnReleases(scene);
      expect(released, 'the set stands before it is taken down').not.toHaveLength(0);

      expect(() => {
        helpers.dispose();
        helpers.dispose();
      }).not.toThrow();

      for (const node of released) {
        expect(node.geometry!).toHaveBeenCalledTimes(1);
        expect(node.material!).toHaveBeenCalledTimes(1);
      }
    });
  });

  describe('the number fields', () => {
    const subject = 'CameraBasedVisibilityHelpers';

    test.each([Number.NaN, -1, 2.5])('maxDebugHelpers refuses %p and keeps its value', (value) => {
      const helpers = new CameraBasedVisibilityHelpers(makeVisibility());
      const set = () => {
        helpers.maxDebugHelpers = value;
      };

      expect(set).toThrow(
        new RangeError(`${subject}: maxDebugHelpers must be a whole number of 0 or more, or Infinity, got ${String(value)}`),
      );
      expect(helpers.maxDebugHelpers).toBe(9);
    });

    test('maxDebugHelpers takes 0, a whole number and Infinity', () => {
      const helpers = new CameraBasedVisibilityHelpers(makeVisibility());

      for (const value of [0, 3, Number.POSITIVE_INFINITY]) {
        helpers.maxDebugHelpers = value;
        expect(helpers.maxDebugHelpers).toBe(value);
      }
    });

    test.each([
      ['tileBoxHelperExpand', -0.01],
      ['frustumBoxHelperExpand', 0],
    ] as const)('%s refuses NaN and Infinity and keeps its value', (name, start) => {
      const helpers = new CameraBasedVisibilityHelpers(makeVisibility());

      for (const value of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
        const set = () => {
          helpers[name] = value;
        };
        expect(set).toThrow(new RangeError(`${subject}: ${name} must be a finite number, got ${String(value)}`));
        expect(helpers[name]).toBe(start);
      }
    });

    test.each(['tileBoxHelperExpand', 'frustumBoxHelperExpand'] as const)('%s takes any sign', (name) => {
      const helpers = new CameraBasedVisibilityHelpers(makeVisibility());

      helpers[name] = -0.5;
      expect(helpers[name]).toBe(-0.5);
      helpers[name] = 0.5;
      expect(helpers[name]).toBe(0.5);
    });

    test('they refuse and keep taking values after dispose()', () => {
      const helpers = new CameraBasedVisibilityHelpers(makeVisibility());
      helpers.dispose();

      expect(() => {
        helpers.maxDebugHelpers = 2.5;
      }).toThrow(RangeError);
      expect(() => {
        helpers.tileBoxHelperExpand = Number.NaN;
      }).toThrow(RangeError);
      expect(() => {
        helpers.frustumBoxHelperExpand = Number.NaN;
      }).toThrow(RangeError);

      helpers.maxDebugHelpers = Number.POSITIVE_INFINITY;
      helpers.tileBoxHelperExpand = 0.25;
      helpers.frustumBoxHelperExpand = 0.5;
      expect(helpers.maxDebugHelpers).toBe(Number.POSITIVE_INFINITY);
      expect(helpers.tileBoxHelperExpand).toBe(0.25);
      expect(helpers.frustumBoxHelperExpand).toBe(0.5);
    });
  });
});
