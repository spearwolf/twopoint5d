import {assert, expect} from 'chai';
import {
  AnimatedSpriteKind,
  Display,
  FeatureSprites,
  FeatureSpritesGeometry,
  FeatureSpritesMaterial,
  FrameBasedAnimations,
  TexturedSpriteKind,
  TexturePackerJson,
} from '@spearwolf/twopoint5d';
import {OrthographicCamera, RenderTarget, Scene} from 'three/webgpu';
import {
  disposeDisplay,
  disposeKept,
  isNearColor,
  keep,
  makeContainer,
  makeSheetWithTurnedCopy,
  renderToPixels,
  rgbAt,
  spawnSprite,
  spawnVO,
  valueAt,
} from './helpers/fixtures.js';

/** @import {WebGPURenderer} from 'three/webgpu' */

// 8 world units across 64 pixels: one unit is 8 pixels
const TARGET_SIZE = 64;
const PIXELS_PER_UNIT = 8;
const CENTER = TARGET_SIZE / 2;

// an image of 3 × 2 texels, six colors: not square, so a mix-up of width and height shows
const IMAGE_WIDTH = 3;
const IMAGE_HEIGHT = 2;
// biome-ignore format: the line breaks lay the numbers out row by row
const IMAGE = [
  [255, 0, 0, 255], [0, 255, 0, 255], [0, 0, 255, 255],
  [255, 255, 0, 255], [0, 255, 255, 255], [255, 0, 255, 255],
];

// the two sprites stand side by side, each drawn one unit per texel
const UPRIGHT_X = -2;
const TURNED_X = 2;

/**
 * The colors at the middles of the six cells of the sprite whose middle is at `spriteX`, each read
 * relative to that middle — so the two sprites are compared cell by cell, whichever way a backend
 * orders the rows it reads back.
 */
function cellsOfSpriteAt(/** @type {ArrayLike<number>} */ pixels, /** @type {number} */ spriteX) {
  /** @type {[number, number, number][]} */
  const colors = [];
  for (let row = 0; row < IMAGE_HEIGHT; row++) {
    for (let column = 0; column < IMAGE_WIDTH; column++) {
      const dx = column - (IMAGE_WIDTH - 1) / 2;
      const dy = row - (IMAGE_HEIGHT - 1) / 2;
      const x = Math.floor(CENTER + (spriteX + dx) * PIXELS_PER_UNIT);
      const y = Math.floor(CENTER + dy * PIXELS_PER_UNIT);
      colors.push(rgbAt(pixels, TARGET_SIZE, x, y));
    }
  }
  return colors;
}

/** Whether no two of the colors lie within the tolerance of {@link isNearColor} of each other. */
function allDifferent(/** @type {[number, number, number][]} */ colors) {
  return colors.every((a, i) => colors.every((b, j) => i === j || !isNearColor(a, b)));
}

describe('sprites — a rotated TexturePacker frame is drawn upright', function () {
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

  function makeCamera() {
    const half = TARGET_SIZE / PIXELS_PER_UNIT / 2;
    const camera = new OrthographicCamera(-half, half, half, -half, 0.1, 100);
    camera.position.z = 10;
    return camera;
  }

  /** Checks the six cells of the turned sprite against those of the upright one. */
  function expectTurnedLikeUpright(/** @type {ArrayLike<number>} */ pixels) {
    const upright = cellsOfSpriteAt(pixels, UPRIGHT_X);
    const turned = cellsOfSpriteAt(pixels, TURNED_X);

    expect(upright, 'the six cells of the upright sprite, all different').to.satisfy(allDifferent);
    turned.forEach((rgb, i) => {
      expect(rgb, `cell ${i} of the turned sprite, against ${upright[i]} of the upright one`).to.satisfy(
        (/** @type {number[]} */ c) => isNearColor(c, valueAt(upright, i)),
      );
    });
  }

  it('TexturedSpriteKind draws the turned frame as the upright one', async function () {
    const {texture, json} = makeSheetWithTurnedCopy(IMAGE, IMAGE_WIDTH, IMAGE_HEIGHT);
    keep(texture);
    const [atlas] = TexturePackerJson.parse(json);

    // the mesh releases the material it built around the texture; the texture stays the caller's
    const sprites = keep(new FeatureSprites(TexturedSpriteKind, {capacity: 2, textures: {colorMap: texture}}));
    sprites.frustumCulled = false;

    const upright = spawnSprite(sprites);
    upright.setSize(IMAGE_WIDTH, IMAGE_HEIGHT);
    upright.setPosition(UPRIGHT_X, 0, 0);
    const uprightFrame = atlas.frame('upright');
    assert.exists(uprightFrame, 'the frame "upright"');
    upright.setFrame(uprightFrame);

    const turned = spawnSprite(sprites);
    turned.setSize(IMAGE_WIDTH, IMAGE_HEIGHT);
    turned.setPosition(TURNED_X, 0, 0);
    const turnedFrame = atlas.frame('turned');
    assert.exists(turnedFrame, 'the frame "turned"');
    turned.setFrame(turnedFrame);

    const scene = new Scene();
    scene.add(sprites);
    sprites.update();

    const pixels = await renderToPixels(renderer, scene, makeCamera(), target);

    expectTurnedLikeUpright(pixels);
  });

  it('AnimatedSpriteKind draws the turned frame of an animation as the upright one', async function () {
    const {texture, json} = makeSheetWithTurnedCopy(IMAGE, IMAGE_WIDTH, IMAGE_HEIGHT);
    keep(texture);
    const [atlas] = TexturePackerJson.parse(json);

    const anims = new FrameBasedAnimations();
    const uprightFrame = atlas.frame('upright');
    assert.exists(uprightFrame, 'the frame "upright"');
    const turnedFrame = atlas.frame('turned');
    assert.exists(turnedFrame, 'the frame "turned"');
    anims.add('upright', 1, [uprightFrame.coords]);
    anims.add('turned', 1, [turnedFrame.coords]);
    const animsMap = keep(anims.bakeDataTexture());

    // the mesh gives geometry and material up; both, like the two textures, are the caller's
    const geometry = keep(new FeatureSpritesGeometry(AnimatedSpriteKind, 2));
    const material = keep(
      new FeatureSpritesMaterial(AnimatedSpriteKind, {
        textures: {colorMap: texture, animsMap},
        uniforms: {time: 0},
      }),
    );
    const sprites = keep(new FeatureSprites(AnimatedSpriteKind, {geometry, material}));
    sprites.frustumCulled = false;

    const upright = spawnVO(geometry.instancedPool);
    upright.setSize(IMAGE_WIDTH, IMAGE_HEIGHT);
    upright.setPosition(UPRIGHT_X, 0, 0);
    upright.animId = anims.animId('upright');
    upright.animOffset = 0;

    const turned = spawnVO(geometry.instancedPool);
    turned.setSize(IMAGE_WIDTH, IMAGE_HEIGHT);
    turned.setPosition(TURNED_X, 0, 0);
    turned.animId = anims.animId('turned');
    turned.animOffset = 0;

    const scene = new Scene();
    scene.add(sprites);
    sprites.update();

    const pixels = await renderToPixels(renderer, scene, makeCamera(), target);

    expectTurnedLikeUpright(pixels);
  });
});
