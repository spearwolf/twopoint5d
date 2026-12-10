/** @import {Object3D, WebGPURenderer} from 'three/webgpu' */
import {assert, expect} from 'chai';
import {BillboardPlacement, Display, FeatureSprites, TexturedSpriteKind} from '@spearwolf/twopoint5d';
import {Group, OrthographicCamera, RenderTarget, Scene} from 'three/webgpu';
import {coveredBox, disposeDisplay, disposeKept, keep, makeContainer, renderToPixels, spawnSprite} from './helpers/fixtures.js';

// 8 world units across 64 pixels: one unit is 8 pixels
const TARGET_SIZE = 64;
const PIXELS_PER_UNIT = 8;

describe('sprites — billboards on a moved and turned mesh', function () {
  /** @type {Display} */
  let display;
  /** @type {WebGPURenderer} */
  let renderer;
  /** @type {HTMLElement} */
  let host;
  /** @type {RenderTarget} */
  let target;

  beforeEach(async () => {
    host = makeContainer();
    display = new Display(host);
    await display.start();
    assert.exists(display.renderer, 'the renderer of the display after start()');
    renderer = display.renderer;
    target = new RenderTarget(TARGET_SIZE, TARGET_SIZE);
  });

  afterEach(() => {
    disposeKept();
    target?.dispose();
    disposeDisplay(display);
    host?.parentNode?.removeChild(host);
  });

  /**
   * Draws one billboard of `width` × `height` units at the local origin of a mesh that `place`
   * puts into the scene, looks at it from straight in front of the world point (2, 0, 0), and
   * measures what it covers.
   *
   * @param {{width: number, height: number, place: (scene: Scene, mesh: Object3D) => void}} params
   */
  async function renderBillboard({width, height, place}) {
    const half = TARGET_SIZE / PIXELS_PER_UNIT / 2;
    const camera = new OrthographicCamera(-half, half, half, -half, 0.1, 100);
    camera.position.set(2, 0, 10);

    const sprites = keep(new FeatureSprites(TexturedSpriteKind, {capacity: 1, placement: BillboardPlacement}));
    sprites.frustumCulled = false;
    const sprite = spawnSprite(sprites);
    sprite.setSize(width, height);
    sprite.setPosition(0, 0, 0);

    const scene = new Scene();
    place(scene, sprites);
    sprites.update();

    const pixels = await renderToPixels(renderer, scene, camera, target);

    return coveredBox(pixels, TARGET_SIZE);
  }

  it('a billboard on a mesh moved and turned by a quarter faces the camera', async function () {
    const box = await renderBillboard({
      width: 4,
      height: 1,
      place: (scene, mesh) => {
        mesh.position.set(2, 0, 0);
        mesh.rotation.y = Math.PI / 2;
        scene.add(mesh);
      },
    });

    expect(box, 'a billboard that faces the camera, not one turned with its mesh').to.deep.equal({
      width: 4 * PIXELS_PER_UNIT,
      height: 1 * PIXELS_PER_UNIT,
    });
  });

  it('a billboard on a mesh whose parent is moved and turned by a quarter faces the camera', async function () {
    const box = await renderBillboard({
      width: 4,
      height: 1,
      place: (scene, mesh) => {
        const group = new Group();
        group.position.set(2, 0, 0);
        group.rotation.y = Math.PI / 2;
        group.add(mesh);
        scene.add(group);
      },
    });

    expect(box, 'a billboard that faces the camera, not one turned with its mesh').to.deep.equal({
      width: 4 * PIXELS_PER_UNIT,
      height: 1 * PIXELS_PER_UNIT,
    });
  });

  it('a billboard on a mesh scaled by 2 grows with it and faces the camera', async function () {
    const box = await renderBillboard({
      width: 2,
      height: 0.5,
      place: (scene, mesh) => {
        mesh.position.set(2, 0, 0);
        mesh.rotation.y = Math.PI / 2;
        mesh.scale.setScalar(2);
        scene.add(mesh);
      },
    });

    expect(box, 'a billboard that faces the camera, not one turned with its mesh').to.deep.equal({
      width: 4 * PIXELS_PER_UNIT,
      height: 1 * PIXELS_PER_UNIT,
    });
  });
});
