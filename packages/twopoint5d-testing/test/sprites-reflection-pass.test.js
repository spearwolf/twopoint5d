/** @import {SpritePass} from '@spearwolf/twopoint5d' */
/** @import {WebGPURenderer} from 'three/webgpu' */
import {assert, expect} from 'chai';
import {
  BillboardPlacement,
  BillboardReflectionPass,
  Display,
  FeatureSprites,
  ReflectionPass,
  TexturedSpriteKind,
} from '@spearwolf/twopoint5d';
import {RenderTarget, Scene} from 'three/webgpu';
import {
  compareWithModel,
  countColor,
  disposeDisplay,
  disposeKept,
  keep,
  makeCameraAboveGround,
  makeColorTexture,
  makeContainer,
  readsTopDown,
  renderToPixels,
  spawnSprite,
} from './helpers/fixtures.js';

// 4 world units across 64 pixels
const TARGET_SIZE = 64;
const PIXELS_PER_UNIT = 16;
const WHITE = [255, 255, 255, 255];
const BLACK = [0, 0, 0, 255];
const GREEN = [0, 255, 0, 255];

/**
 * The picture of a sprite 2 units square that stands on the XZ ground at the origin, facing the
 * camera of makeCameraAboveGround(), and of its mirror image below the ground: a point `h` units up
 * the sprite lies at `(x, 0.6 h)` of the view, its mirror image at `(x, -0.6 h)`.
 *
 * @param {number} x
 * @param {number} y
 */
function reflectionAt(x, y) {
  if (Math.abs(x) > 1) return BLACK;
  const up = y / 0.6;
  if (up >= 0 && up <= 2) return WHITE;
  if (up < 0 && up >= -2) return GREEN;
  return BLACK;
}

describe('sprites — a reflection pass', function () {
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

  // mirroring a vertex in the shader turns the winding of every triangle; three culls by the side
  // of the material alone
  it('draws the mirror image of a sprite standing on the XZ ground below it, the camera in front and above', async function () {
    const topDown = await readsTopDown(renderer, target);
    const colorMap = keep(makeColorTexture([WHITE, WHITE, WHITE, WHITE], 2, 2));
    // mirrorPlane keeps its start value, the ground y = 0
    const sprites = keep(new FeatureSprites(TexturedSpriteKind, {capacity: 1, textures: {colorMap}, passes: [ReflectionPass]}));
    sprites.setUniform('reflectionColor', 0, 1, 0, 1);
    const sprite = spawnSprite(sprites);
    sprite.setSize(2, 2);
    sprite.setPosition(0, 1, 0);
    sprite.setTexCoords(0, 0, 1, 1);
    const scene = new Scene();
    scene.add(sprites);
    sprites.update();

    const pixels = await renderToPixels(renderer, scene, makeCameraAboveGround(TARGET_SIZE, PIXELS_PER_UNIT), target);

    const {lit, differing} = compareWithModel(pixels, {
      size: TARGET_SIZE,
      pixelsPerUnit: PIXELS_PER_UNIT,
      topDown,
      black: BLACK,
      colorAt: reflectionAt,
    });
    // the sprite covers 2 × 1.2 units of the view, 614 pixels
    expect(countColor(pixels, WHITE), 'the pixels of the sprite').to.be.within(560, 670);
    // and so does its mirror image
    expect(countColor(pixels, GREEN), 'the pixels of the mirror image').to.be.within(560, 670);
    expect(lit, 'the lit pixels of the sprite and its mirror image the model checks').to.be.greaterThan(900);
    expect(differing.length, `the pixels against the model, first ones: ${differing.slice(0, 4).join('; ')}`).to.equal(0);
  });

  for (const {name, pass} of [
    {name: 'ReflectionPass', pass: ReflectionPass},
    {name: 'BillboardReflectionPass', pass: BillboardReflectionPass},
  ]) {
    it(`draws no reflection for a mirrorPlane whose normal is (0, 0, 0), and the sprite as before: ${name}`, async function () {
      const colorMap = keep(makeColorTexture([WHITE, WHITE, WHITE, WHITE], 2, 2));
      const sprites = keep(new FeatureSprites(TexturedSpriteKind, {capacity: 1, textures: {colorMap}, passes: [pass]}));
      sprites.setUniform('reflectionColor', 0, 1, 0, 1);
      sprites.setUniform('mirrorPlane', 0, 0, 0, 0);
      const sprite = spawnSprite(sprites);
      sprite.setSize(2, 2);
      sprite.setPosition(0, 1, 0);
      sprite.setTexCoords(0, 0, 1, 1);
      const scene = new Scene();
      scene.add(sprites);
      sprites.update();

      const pixels = await renderToPixels(renderer, scene, makeCameraAboveGround(TARGET_SIZE, PIXELS_PER_UNIT), target);

      expect(countColor(pixels, GREEN), 'the pixels of a reflection').to.equal(0);
      // the sprite covers 2 × 1.2 units of the view, 614 pixels, as in the first test
      expect(countColor(pixels, WHITE), 'the pixels of the sprite').to.be.within(560, 670);
    });
  }

  /**
   * Renders a billboard 2 units square at (0, 2, 0) with its reflection of `pass` in the XZ ground,
   * through makeCameraAboveGround(), and counts the pixels of the sprite and of its reflection.
   *
   * @param {SpritePass} pass
   */
  async function countTheReflectionOf(pass) {
    const colorMap = keep(makeColorTexture([WHITE, WHITE, WHITE, WHITE], 2, 2));
    const sprites = keep(
      new FeatureSprites(TexturedSpriteKind, {
        capacity: 1,
        textures: {colorMap},
        passes: [pass],
        placement: BillboardPlacement,
      }),
    );
    sprites.setUniform('reflectionColor', 0, 1, 0, 1);
    const sprite = spawnSprite(sprites);
    sprite.setSize(2, 2);
    sprite.setPosition(0, 2, 0);
    sprite.setTexCoords(0, 0, 1, 1);
    const scene = new Scene();
    scene.add(sprites);
    sprites.update();

    const pixels = await renderToPixels(renderer, scene, makeCameraAboveGround(TARGET_SIZE, PIXELS_PER_UNIT), target);

    return {sprite: countColor(pixels, WHITE), reflection: countColor(pixels, GREEN)};
  }

  // the camera looks down at 53°, the billboard turns its face up to it: mirrored as it is, the
  // reflection faces the mirror image of the camera and shows the camera little more than its edge
  it('draws the reflection of a billboard facing the camera, as large as the sprite on screen', async function () {
    const facing = await countTheReflectionOf(BillboardReflectionPass);
    const mirrored = await countTheReflectionOf(ReflectionPass);

    // the sprite reaches from 0.2 to the top edge of the view, its reflection from -0.2 to the bottom
    // edge: 2 × 1.8 units each, 922 pixels
    expect(facing.sprite, 'the pixels of the sprite').to.be.within(860, 980);
    expect(Math.abs(facing.reflection - facing.sprite), 'the reflection against the sprite').to.be.at.most(0.06 * facing.sprite);
    expect(mirrored.reflection, 'the mirrored billboard, nearly edge on').to.be.below(0.25 * mirrored.sprite);
  });
});
