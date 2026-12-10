import {assert, expect} from 'chai';
import {
  CameraBasedVisibility,
  CameraBasedVisibilityHelpers,
  Display,
  RectangularVisibilityArea,
  RectangularVisibilityAreaHelpers,
} from '@spearwolf/twopoint5d';
import {Scene} from 'three/webgpu';
import {makeContainer, disposeDisplay, makeCamera, makeMap, valueAt} from './helpers/fixtures.js';

/** @import {Map2D} from '@spearwolf/twopoint5d' */
/** @import {Box3, BufferGeometry, Object3D, PerspectiveCamera, WebGPURenderer} from 'three/webgpu' */
// a box helper carries `box`, a helper that draws something carries `geometry`
/** @typedef {Object3D & {geometry?: BufferGeometry, box?: Box3}} HelperNode */

/**
 * Every node the helpers put into the scene graph carries the mark HelpersManager sets.
 *
 * @param {...Object3D} roots
 */
function helperNodes(...roots) {
  /** @type {HelperNode[]} */
  const found = [];
  for (const root of roots) {
    for (const child of root.children) {
      const {isHelper} = child.userData;
      if (isHelper) found.push(child);
    }
  }
  return found;
}

/**
 * The values every box helper shows, as one string: it changes as soon as one box moves.
 *
 * @param {HelperNode[]} nodes
 */
function boxSignature(nodes) {
  return nodes
    .filter((node) => node.box != null)
    .map((node) => {
      assert.exists(node.box, 'the box of a box helper');
      return `${node.box.min.toArray().join()}|${node.box.max.toArray().join()}`;
    })
    .join(';');
}

describe('map2d — visibility helper nodes', function () {
  /** @type {Display} */
  let display;
  /** @type {WebGPURenderer} */
  let renderer;
  /** @type {HTMLElement} */
  let host;
  /** @type {Scene} */
  let scene;
  /** @type {PerspectiveCamera} */
  let camera;

  beforeEach(async () => {
    host = makeContainer();
    display = new Display(host);
    await display.start();
    assert.exists(display.renderer, 'the renderer of the display after start()');
    renderer = display.renderer;
    scene = new Scene();
    // the camera belongs to the test and not to the display, so a resize does not move it
    camera = makeCamera();
  });

  afterEach(() => {
    disposeDisplay(display);
    if (host && host.parentNode) {
      host.parentNode.removeChild(host);
    }
  });

  /**
   * @param {Map2D} map2d
   * @param {CameraBasedVisibilityHelpers | RectangularVisibilityAreaHelpers} helpers
   */
  async function frame(map2d, helpers) {
    map2d.update();
    helpers.update();
    renderer.render(scene, camera);
    await display.nextFrame();
  }

  it('a still frame leaves every helper node in place', async function () {
    const visibility = new CameraBasedVisibility(camera);
    const {map2d} = makeMap(visibility);
    scene.add(map2d);

    const helpers = new CameraBasedVisibilityHelpers(visibility);
    helpers.add(map2d);
    helpers.show = true;

    // the first render puts the camera projection onto the coordinate system of the renderer,
    // which moves the projection matrix once; from the second frame on it stands still
    await frame(map2d, helpers);
    await frame(map2d, helpers);

    const before = helperNodes(scene, map2d);
    expect(before.length, 'helper nodes after the warm-up frames').to.be.greaterThan(0);
    const geometries = before.map((node) => node.geometry);
    const serial = visibility.serial;

    await frame(map2d, helpers);

    expect(visibility.serial, 'the visibility recomputed nothing').to.equal(serial);

    const after = helperNodes(scene, map2d);
    expect(after.length, 'the number of helper nodes').to.equal(before.length);
    for (let i = 0; i < after.length; ++i) {
      expect(after[i], `helper node ${i}`).to.equal(before[i]);
      expect(valueAt(after, i).geometry, `geometry of helper node ${i}`).to.equal(geometries[i]);
    }
  });

  it('a moved map writes into the helper nodes it already has', async function () {
    const visibility = new CameraBasedVisibility(camera);
    const {map2d} = makeMap(visibility);
    scene.add(map2d);

    const helpers = new CameraBasedVisibilityHelpers(visibility);
    helpers.add(map2d);
    helpers.show = true;

    await frame(map2d, helpers);
    await frame(map2d, helpers);

    const before = helperNodes(scene, map2d);
    expect(before.length, 'helper nodes after the warm-up frames').to.be.greaterThan(0);
    const signature = boxSignature(before);
    const serial = visibility.serial;

    map2d.centerX = 1024;
    await frame(map2d, helpers);

    expect(visibility.serial, 'the visibility recomputed').to.be.greaterThan(serial);

    const after = helperNodes(scene, map2d);
    expect(after.length, 'no node was taken out').to.be.at.least(before.length);
    for (let i = 0; i < before.length; ++i) {
      expect(after[i], `helper node ${i} survived the recomputation`).to.equal(before[i]);
    }
    expect(boxSignature(after), 'the boxes moved with the map').to.not.equal(signature);
  });

  it('a scene the helpers were never handed leaves their nodes alone', async function () {
    const visibility = new CameraBasedVisibility(camera);
    const {map2d} = makeMap(visibility);
    scene.add(map2d);

    const helpers = new CameraBasedVisibilityHelpers(visibility);
    helpers.add(map2d);
    helpers.show = true;

    await frame(map2d, helpers);
    await frame(map2d, helpers);

    const before = helperNodes(scene, map2d);
    expect(before.length, 'helper nodes after the warm-up frames').to.be.greaterThan(0);

    // the set was handed `map2d`, and the scene above it is a different one
    helpers.remove(scene);

    // node by node and not `deep.equal`: identity is the question here, and a failing
    // `deep.equal` would serialize both arrays of scene graph nodes — parents, geometries,
    // typed arrays and all — to build a diff nobody can read
    const untouched = helperNodes(scene, map2d);
    expect(untouched.length, 'nothing was taken out').to.equal(before.length);
    for (let i = 0; i < before.length; ++i) {
      expect(untouched[i], `helper node ${i} is still there`).to.equal(before[i]);
    }

    map2d.centerX = 1024;
    await frame(map2d, helpers);

    const after = helperNodes(scene, map2d);
    expect(after.length, 'and no second set was built on top').to.equal(before.length);
    for (let i = 0; i < before.length; ++i) {
      expect(after[i], `helper node ${i} survived`).to.equal(before[i]);
    }
  });

  it('dispose() takes the whole set down and releases what it built', async function () {
    const visibility = new CameraBasedVisibility(camera);
    const {map2d} = makeMap(visibility);
    scene.add(map2d);

    const helpers = new CameraBasedVisibilityHelpers(visibility);
    helpers.add(map2d);
    helpers.show = true;

    await frame(map2d, helpers);
    await frame(map2d, helpers);

    const before = helperNodes(scene, map2d);
    expect(before.length, 'helper nodes after the warm-up frames').to.be.greaterThan(0);

    // three.js announces a release through the dispose event of the geometry itself, which is
    // what a renderer listens to before it drops the buffers behind it
    const withGeometry = before.filter((node) => node.geometry != null);
    const released = new Set();
    for (const node of withGeometry) {
      assert.exists(node.geometry, 'the geometry of a helper node');
      node.geometry.addEventListener('dispose', () => released.add(node.geometry));
    }

    helpers.dispose();

    expect(helperNodes(scene, map2d).length, 'no helper node is left in the scene graph').to.equal(0);
    expect(released.size, 'every geometry of the set was released').to.equal(withGeometry.length);

    // the map goes on without them, and nothing builds a second set
    map2d.centerX = 1024;
    await frame(map2d, helpers);

    expect(helperNodes(scene, map2d).length, 'and none came back').to.equal(0);
  });

  it('the rectangular helper keeps its node across frames and takes it down with show', async function () {
    const visibility = new RectangularVisibilityArea(640, 480);
    const {map2d} = makeMap(visibility);
    scene.add(map2d);

    const helpers = new RectangularVisibilityAreaHelpers(visibility);
    helpers.add(map2d);
    helpers.show = true;

    await frame(map2d, helpers);
    await frame(map2d, helpers);

    const before = helperNodes(scene, map2d);
    expect(before.length, 'helper nodes after the warm-up frames').to.equal(1);
    const node = valueAt(before, 0);
    const geometry = node.geometry;
    assert.exists(geometry, 'the geometry of the helper node');

    await frame(map2d, helpers);

    const after = helperNodes(scene, map2d);
    expect(after.length, 'the number of helper nodes').to.equal(1);
    expect(after[0], 'the node that stands is the one that stood').to.equal(node);
    expect(valueAt(after, 0).geometry, 'and it kept its geometry').to.equal(geometry);

    // three.js announces a release through the dispose event of the geometry itself, which is
    // what a renderer listens to before it drops the buffers behind it
    let released = false;
    geometry.addEventListener('dispose', () => {
      released = true;
    });

    helpers.show = false;

    expect(helperNodes(scene, map2d).length, 'no helper node is left in the scene graph').to.equal(0);
    expect(released, 'the geometry of the node was released').to.equal(true);
  });
});
