/** @import {WebGPURenderer} from 'three/webgpu' */
import {
  BillboardPlacement,
  defineSprite,
  Display,
  Fade,
  Flash,
  FlatPlacement,
  InstancePosition,
  QuadBase,
  QuadSize,
  SpriteField,
} from '@spearwolf/twopoint5d';
import {assert, expect} from 'chai';
import {Frustum, Matrix4, OrthographicCamera, PerspectiveCamera, RenderTarget, Scene} from 'three/webgpu';
import {bufferOf, disposeDisplay, disposeKept, isLitAt, keep, makeContainer, readTargetPixels} from './helpers/fixtures.js';

// 8 world units across 64 pixels: one unit is 8 pixels
const TARGET_SIZE = 64;
const PIXELS_PER_UNIT = 8;
const CENTER = TARGET_SIZE / 2;

const Billboard = defineSprite({base: QuadBase, features: [InstancePosition, BillboardPlacement, QuadSize]});
// flat on the XY plane, flat grey without a colour source: seen from the front, a square where it stands
const Card = defineSprite({base: QuadBase, features: [InstancePosition, FlatPlacement, QuadSize]});
// fade and flash are dynamic by default: a FeatureSprites of this kind uploads them with every update()
const FadingCard = defineSprite({base: QuadBase, features: [InstancePosition, FlatPlacement, QuadSize, Fade, Flash]});

describe('fields — standing sprites in chunks of the ground', function () {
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
   * Renders `scene` through `camera` into the target on an opaque black background, the draw calls
   * of that render counted from zero.
   *
   * @param {Scene} scene
   * @param {import('three/webgpu').Camera} camera
   */
  function render(scene, camera) {
    renderer.setClearColor(0x000000, 1);
    renderer.setRenderTarget(target);
    try {
      renderer.info.reset();
      renderer.render(scene, camera);
    } finally {
      renderer.setRenderTarget(null);
    }
  }

  /** An orthographic camera on the XY plane, looking along -z: a world point `(x, y)` lands `(x, y)` units from the centre. */
  function makeFrontCamera() {
    const half = TARGET_SIZE / PIXELS_PER_UNIT / 2;
    const camera = new OrthographicCamera(-half, half, half, -half, 0.1, 100);
    camera.position.z = 10;
    return camera;
  }

  /**
   * Whether the pixel `x` world units right of the centre, on the middle row, is lit — the middle
   * row, so that the row order the backend reads the target back in does not matter.
   *
   * @param {Uint8Array} pixels
   * @param {number} x
   */
  const isLitAtX = (pixels, x) => isLitAt(pixels, (CENTER * TARGET_SIZE + Math.floor(CENTER + x * PIXELS_PER_UNIT)) * 4);

  it('only the chunks in view are drawn', function () {
    // 100 000 billboards over a square kilometre, 400 × 250 on a grid of 2.5 × 4 units
    const places = Array.from({length: 100_000}, (_, i) => ({x: (i % 400) * 2.5 + 1.25, y: 0, z: Math.floor(i / 400) * 4 + 2}));
    const field = keep(new SpriteField(Billboard, {chunkSize: 120, extent: 1}));
    field.plant(places, (billboard) => billboard.setSize(1, 2));
    const scene = new Scene();
    scene.add(field);
    field.update();

    // a camera at one corner, looking into the field, that sees no farther than 200 units
    const camera = new PerspectiveCamera(50, 1, 1, 200);
    camera.position.set(-10, 30, -10);
    camera.lookAt(60, 0, 60);
    camera.updateMatrixWorld();
    render(scene, camera);

    // the renderer sets the coordinate system of the camera as it renders, so the frustum is taken after
    const frustum = new Frustum().setFromProjectionMatrix(
      new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
      camera.coordinateSystem,
      camera.reversedDepth,
    );
    const {chunks} = field;
    const inView = chunks.filter((chunk) => {
      const sphere = chunk.geometry?.boundingSphere;
      assert.exists(sphere, 'the bounding sphere update() set on the geometry of a chunk');
      return frustum.intersectsSphere(sphere.clone().applyMatrix4(chunk.matrixWorld));
    }).length;

    expect(chunks.length, 'the chunks of 9 × 9 squares of 120').to.equal(81);
    expect(inView, 'the chunks whose spheres meet the frustum').to.be.above(0);
    expect(inView * 8, 'the chunks in view against all of them').to.be.below(chunks.length);
    expect(renderer.info.render.drawCalls, 'the draw calls of one render').to.equal(inView);
  });

  it('a sprite moved into another square is drawn there', async function () {
    const field = keep(new SpriteField(Card, {chunkSize: 2, extent: 1}));
    const [card] = field.plant([{x: -2, y: 0, z: 0}], (card) => card.setSize(1, 1));
    assert.exists(card, 'the handle of the planted sprite');
    const scene = new Scene();
    scene.add(field);
    const camera = makeFrontCamera();

    field.update();
    render(scene, camera);
    const before = await readTargetPixels(renderer, target);
    expect(isLitAtX(before, -2), 'the sprite where it was planted').to.equal(true);
    expect(isLitAtX(before, 2), 'the place it moves to, before the move').to.equal(false);
    const [from] = field.chunks;

    // from the square -1 into the square 1, two squares to the right
    card.setPosition(2, 0, 0);
    field.update();
    render(scene, camera);
    const after = await readTargetPixels(renderer, target);

    expect(isLitAtX(after, 2), 'the sprite at its new place').to.equal(true);
    expect(isLitAtX(after, -2), 'the place it left').to.equal(false);
    expect(field.chunks, 'the one chunk the sprite stands in now').to.have.length(1);
    expect(field.chunks[0], 'the chunk of its new square').to.not.equal(from);
    expect(card.alive, 'the handle of the moved sprite').to.equal(true);
  });

  it('a frame without a write uploads nothing', function () {
    const places = Array.from({length: 1000}, (_, i) => ({x: (i % 40) * 3, y: 0, z: Math.floor(i / 40) * 3}));
    const field = keep(new SpriteField(FadingCard, {chunkSize: 30, extent: 1}));
    const handles = field.plant(places, (card) => card.setSize(1, 1));
    const scene = new Scene();
    scene.add(field);
    const camera = makeFrontCamera();
    field.update();
    render(scene, camera);

    /** The version of the buffer behind every attribute of every chunk, which counts its uploads. */
    const versions = () =>
      field.chunks.flatMap((chunk) => {
        const geometry = chunk.geometry;
        assert.exists(geometry, 'the geometry of a chunk');
        return Object.values(geometry.attributes).map((attr) => bufferOf(attr).version);
      });
    const first = versions();

    field.update();
    render(scene, camera);
    expect(versions(), 'the versions after a frame without a write').to.deep.equal(first);

    // a write shows in the versions: the check above can see an upload
    const handle = handles[500];
    assert.exists(handle, 'a handle of the field');
    handle.fade = 0.5;
    field.update();
    expect(versions(), 'the versions after a frame with a write').to.not.deep.equal(first);
  });
});
