import {assert, expect} from 'chai';
import {CameraBasedVisibility, Display} from '@spearwolf/twopoint5d';
import {Scene, Vector3} from 'three/webgpu';
import {makeContainer, disposeDisplay, makeCamera, makeMap} from './helpers/fixtures.js';

/** @import {Map2D} from '@spearwolf/twopoint5d' */
/** @import {PerspectiveCamera, WebGPURenderer} from 'three/webgpu' */

describe('map2d — placement of a moved map', function () {
  /** @type {Display} */
  let display;
  /** @type {WebGPURenderer} */
  let renderer;
  /** @type {HTMLElement} */
  let host;

  beforeEach(async () => {
    host = makeContainer();
    display = new Display(host);
    await display.start();
    assert.exists(display.renderer, 'the renderer of the display after start()');
    renderer = display.renderer;
  });

  afterEach(() => {
    disposeDisplay(display);
    if (host && host.parentNode) {
      host.parentNode.removeChild(host);
    }
  });

  /**
   * Two frames: the first render puts the camera projection onto the coordinate system of the renderer.
   *
   * @param {Map2D} map2d
   * @param {Scene} scene
   * @param {PerspectiveCamera} camera
   */
  async function renderTwice(map2d, scene, camera) {
    for (let i = 0; i < 2; i++) {
      map2d.update();
      renderer.render(scene, camera);
      await display.nextFrame();
    }
  }

  it('a moved map draws as many tiles as the same map at the origin', async function () {
    const originCamera = makeCamera();
    const origin = makeMap(new CameraBasedVisibility(originCamera));
    const originScene = new Scene();
    originScene.add(origin.map2d);
    await renderTwice(origin.map2d, originScene, originCamera);

    assert.exists(origin.tileSprites.geometry, 'the geometry of the tile sprites at the origin');
    const usedCount = origin.tileSprites.geometry.instancedPool.usedCount;
    // without tiles the comparison below would hold for two empty maps
    expect(usedCount, 'tiles on screen for the map at the origin').to.be.greaterThan(0);

    const movedCamera = makeCamera(4096);
    const moved = makeMap(new CameraBasedVisibility(movedCamera));
    moved.map2d.position.x = 4096;
    const movedScene = new Scene();
    movedScene.add(moved.map2d);
    await renderTwice(moved.map2d, movedScene, movedCamera);

    assert.exists(moved.tileSprites.geometry, 'the geometry of the moved tile sprites');
    expect(moved.tileSprites.geometry.instancedPool.usedCount, 'tiles on screen for the moved map').to.equal(usedCount);

    const nodeWorld = moved.tileRenderer.node.getWorldPosition(new Vector3());
    expect(nodeWorld.distanceTo(new Vector3(4096 - 128, 0, -128)), 'world position of the renderer node').to.be.lessThan(1e-6);
  });
});
