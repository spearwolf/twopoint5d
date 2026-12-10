/** @import {Texture, WebGPURenderer} from 'three/webgpu' */
import {assert, expect} from 'chai';
import {Display, FeatureSprites, TexturedSpriteKind} from '@spearwolf/twopoint5d';
import {OrthographicCamera, RenderTarget, Scene} from 'three/webgpu';
import {
  disposeDisplay,
  disposeKept,
  isNearColor,
  keep,
  makeColorTexture,
  makeContainer,
  renderToPixels,
  rgbAt,
  spawnSprite,
} from './helpers/fixtures.js';

// 8 world units across 64 pixels: one unit is 8 pixels
const TARGET_SIZE = 64;
const PIXELS_PER_UNIT = 8;
const CENTER = TARGET_SIZE / 2;

const WHITE = [255, 255, 255, 255];
const GREEN = [0, 255, 0, 255];
const RED = [255, 0, 0, 255];

describe('sprites — TexturedSpriteKind draws its color map', function () {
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
   * Draws one sprite of 4 × 4 units over the middle of the target, with the whole of `colorMap`
   * on it and, when given, `color` as its color, and answers the color of the middle pixel.
   *
   * @param {{colorMap: Texture, color?: [r: number, g: number, b: number, a: number]}} options
   */
  async function renderSprite({colorMap, color}) {
    const half = TARGET_SIZE / PIXELS_PER_UNIT / 2;
    const camera = new OrthographicCamera(-half, half, half, -half, 0.1, 100);
    camera.position.z = 10;

    keep(colorMap);
    const sprites = keep(new FeatureSprites(TexturedSpriteKind, {capacity: 1, textures: {colorMap}}));
    sprites.frustumCulled = false;
    const sprite = spawnSprite(sprites);
    sprite.setSize(4, 4);
    sprite.setPosition(0, 0, 0);
    sprite.setTexCoords(0, 0, 1, 1);
    if (color) sprite.setColorValues(...color);

    const scene = new Scene();
    scene.add(sprites);
    sprites.update();

    const pixels = await renderToPixels(renderer, scene, camera, target);

    return rgbAt(pixels, TARGET_SIZE, CENTER, CENTER);
  }

  it('draws the color of its color map', async function () {
    const rgb = await renderSprite({colorMap: makeColorTexture([GREEN, GREEN, GREEN, GREEN], 2, 2)});

    expect(rgb, 'the green of the color map').to.satisfy((/** @type {number[]} */ c) => isNearColor(c, [0, 255, 0]));
  });

  // the tint is a color stage that reads `color`, an instance attribute of its own feature, in the
  // fragment stage: red here means the attribute reached the fragment shader under this backend
  it('tints the color map by the color of the sprite', async function () {
    const rgb = await renderSprite({colorMap: makeColorTexture([WHITE, WHITE, WHITE, WHITE], 2, 2), color: [1, 0, 0, 1]});

    expect(rgb, 'white tinted red').to.satisfy((/** @type {number[]} */ c) => isNearColor(c, [255, 0, 0]));
  });

  it('a texture swapped for one of the same kind is drawn from the next frame on', async function () {
    const half = TARGET_SIZE / PIXELS_PER_UNIT / 2;
    const camera = new OrthographicCamera(-half, half, half, -half, 0.1, 100);
    camera.position.z = 10;

    const red = keep(makeColorTexture([RED, RED, RED, RED], 2, 2));
    const green = keep(makeColorTexture([GREEN, GREEN, GREEN, GREEN], 2, 2));

    // the mesh releases the material it built around a texture; the textures stay the caller's
    const sprites = keep(new FeatureSprites(TexturedSpriteKind, {capacity: 1, textures: {colorMap: red}}));
    const sprite = spawnSprite(sprites);
    sprite.setSize(4, 4);
    sprite.setPosition(0, 0, 0);
    sprite.setTexCoords(0, 0, 1, 1);

    const scene = new Scene();
    scene.add(sprites);
    sprites.update();

    const before = rgbAt(await renderToPixels(renderer, scene, camera, target), TARGET_SIZE, CENTER, CENTER);

    assert.exists(sprites.material, 'the material of the sprites');
    const {colorNode, version} = sprites.material;
    sprites.setTexture('colorMap', green);
    sprites.update();

    const after = rgbAt(await renderToPixels(renderer, scene, camera, target), TARGET_SIZE, CENTER, CENTER);

    // the swap reached the gpu through the texture node alone, without a new color graph
    const rebuilt = sprites.material.colorNode !== colorNode || sprites.material.version !== version;

    expect(before, 'the red of the first texture').to.satisfy((/** @type {number[]} */ c) => isNearColor(c, [255, 0, 0]));
    expect(rebuilt, 'the color graph was built anew').to.equal(false);
    expect(after, 'the green of the second texture').to.satisfy((/** @type {number[]} */ c) => isNearColor(c, [0, 255, 0]));
  });

  it('does not draw a sprite whose color has an alpha of 0', async function () {
    const rgb = await renderSprite({colorMap: makeColorTexture([WHITE, WHITE, WHITE, WHITE], 2, 2), color: [1, 1, 1, 0]});

    expect(rgb, 'the clear color, the sprite fell through the alpha test').to.satisfy((/** @type {number[]} */ c) =>
      isNearColor(c, [0, 0, 0]),
    );
  });
});
