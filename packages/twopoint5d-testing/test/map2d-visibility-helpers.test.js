import {assert, expect} from 'chai';
import {
  CameraBasedVisibility,
  CameraBasedVisibilityHelpers,
  Display,
  RectangularVisibilityArea,
  RectangularVisibilityAreaHelpers,
} from '@spearwolf/twopoint5d';
import {OrthographicCamera, RenderTarget, Scene} from 'three/webgpu';
import {countColor, makeContainer, disposeDisplay, makeCamera, makeMap, renderToPixels, valueAt} from './helpers/fixtures.js';

/** @import {Map2D} from '@spearwolf/twopoint5d' */
/** @import {Box3, BufferGeometry, Object3D, PerspectiveCamera, WebGPURenderer} from 'three/webgpu' */
// a box helper carries `box`, a helper that draws something carries `geometry`
/** @typedef {Object3D & {geometry?: BufferGeometry, box?: Box3}} HelperNode */

const TARGET_SIZE = 128;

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
      // destructured: `userData` is an index signature, and the direct `child.userData.isHelper`
      // would trip `noPropertyAccessFromIndexSignature`
      const {isHelper} = child.userData;
      if (isHelper) found.push(child);
    }
  }
  return found;
}

/**
 * The values every box shows, as one string: it changes as soon as one box moves. A frustum box is
 * a helper of its own and carries `box`; the tile boxes are the corners within the draw range of
 * the one node of type `LineSegments`.
 *
 * @param {HelperNode[]} nodes
 */
function boxSignature(nodes) {
  return nodes
    .map((node) => {
      if (node.box != null) return `${node.box.min.toArray().join()}|${node.box.max.toArray().join()}`;
      if (node.type !== 'LineSegments') return '';
      assert.exists(node.geometry, 'the geometry of the tile box node');
      const position = node.geometry.getAttribute('position');
      // 8 corners and 24 indices per box
      const corners = (node.geometry.drawRange.count / 24) * 8;
      return Array.from(position.array.subarray(0, corners * 3)).join();
    })
    .filter((part) => part !== '')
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

  it('draws the box of every visible tile in the tile box colors', async function () {
    const visibility = new CameraBasedVisibility(camera);
    const {map2d, tileSprites} = makeMap(visibility);
    // the tiles themselves would cover the boxes on the ground
    tileSprites.visible = false;
    scene.add(map2d);

    const helpers = new CameraBasedVisibilityHelpers(visibility);
    // a color each that survives the transfer into the target, whatever color space it is written
    // in, and that no other helper node carries
    helpers.tileBoxHelperColor.setRGB(0, 1, 1);
    helpers.tileBoxPrimaryHelperColor.setRGB(1, 0, 1);
    helpers.add(map2d);
    helpers.show = true;

    await frame(map2d, helpers);
    await frame(map2d, helpers);
    expect(visibility.visibles.length, 'visible tiles').to.be.greaterThan(0);

    // from above onto the XZ plane, wide enough for every tile the tilted camera sees
    const extent = 2048;
    const top = new OrthographicCamera(-extent, extent, extent, -extent, 0.1, 2000);
    top.position.set(0, 1000, 0);
    top.up.set(0, 0, -1);
    top.lookAt(0, 0, 0);

    const target = new RenderTarget(TARGET_SIZE, TARGET_SIZE);
    try {
      const pixels = await renderToPixels(renderer, scene, top, target);

      expect(countColor(pixels, [0, 255, 255]), 'pixels in tileBoxHelperColor').to.be.greaterThan(0);
      expect(countColor(pixels, [255, 0, 255]), 'pixels in tileBoxPrimaryHelperColor').to.be.greaterThan(0);
    } finally {
      target.dispose();
    }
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
