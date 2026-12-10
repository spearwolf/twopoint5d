import {assert, expect} from 'chai';
import {
  defineSprite,
  Display,
  FeatureSprites,
  FlatPlacement,
  InstancePosition,
  QuadBase,
  QuadSize,
  ShadowPass,
  SpritePicker,
  TextureColor,
  Visible,
} from '@spearwolf/twopoint5d';
import {OrthographicCamera, RenderTarget, Scene, Vector3} from 'three/webgpu';
import {
  countColor,
  countLit,
  diffPixels,
  disposeDisplay,
  disposeKept,
  isNearColor,
  keep,
  makeColorTexture,
  makeContainer,
  renderToPixels,
  rgbAt,
  withSilencedInfo,
  spawnSprite,
} from './helpers/fixtures.js';

/** @import {FeatureSpritesOptions, SpriteKindApiOf} from '@spearwolf/twopoint5d' */
/** @import {WebGPURenderer} from 'three/webgpu' */

// 8 world units across 64 pixels: one unit is 8 pixels, a sprite of 2 × 2 units 256 pixels
const TARGET_SIZE = 64;
const PIXELS_PER_UNIT = 8;
const CENTER = TARGET_SIZE / 2;
const SPRITE_PIXELS = (2 * PIXELS_PER_UNIT) ** 2;
const RED = [255, 0, 0, 255];

const VisibleKind = defineSprite({
  base: QuadBase,
  features: [InstancePosition, FlatPlacement, QuadSize, TextureColor, Visible],
});

describe('sprites — Visible', function () {
  /** @type {Display} */
  let display;
  /** @type {WebGPURenderer} */
  let renderer;
  /** @type {HTMLElement} */
  let host;
  /** @type {RenderTarget} */
  let target;

  beforeEach(async () => {
    host = makeContainer({width: TARGET_SIZE, height: TARGET_SIZE});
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

  /** Red sprites of 2 × 2 units at the positions given, in a scene of their own. */
  function makeSprites(
    /** @type {[number, number, number][]} */ positions,
    /** @type {FeatureSpritesOptions<SpriteKindApiOf<typeof VisibleKind>>} */ options = {},
  ) {
    const colorMap = keep(makeColorTexture([RED]));
    const sprites = keep(new FeatureSprites(VisibleKind, {capacity: positions.length, textures: {colorMap}, ...options}));
    sprites.frustumCulled = false;
    const all = positions.map(([x, y, z]) => {
      const sprite = spawnSprite(sprites);
      sprite.setSize(2, 2);
      sprite.setPosition(x, y, z);
      return sprite;
    });
    const scene = new Scene();
    scene.add(sprites);
    sprites.update();
    return {sprites, all, scene};
  }

  const render = (/** @type {Scene} */ scene) => renderToPixels(renderer, scene, makeCamera(), target);

  it('a hidden sprite clears its pixels, and shown again it is drawn as it was', async function () {
    const {sprites, all, scene} = makeSprites([
      [-2, 0, 0],
      [2, 0, 0],
    ]);
    const [left] = all;
    assert.exists(left, 'the left sprite');
    assert.exists(sprites.spritePool, 'the sprite pool');

    const before = await render(scene);
    expect(countColor(before, [255, 0, 0]), 'both sprites').to.equal(2 * SPRITE_PIXELS);

    left.visible = 0;
    sprites.spritePool.touchVO(left, 'visible');
    sprites.update();
    const hidden = await render(scene);
    const leftRgb = rgbAt(hidden, TARGET_SIZE, CENTER - 2 * PIXELS_PER_UNIT, CENTER);
    expect(isNearColor(leftRgb, [0, 0, 0]), `where the hidden sprite was: ${leftRgb}`).to.be.true;
    expect(countColor(hidden, [255, 0, 0]), 'the other sprite alone').to.equal(SPRITE_PIXELS);
    expect([left.width, left.height], 'the size of the hidden sprite').to.deep.equal([2, 2]);

    left.visible = 1;
    sprites.spritePool.touchVO(left, 'visible');
    sprites.update();
    const shown = await render(scene);
    expect(diffPixels(before, shown).differing, 'pixels that differ from before').to.equal(0);
  });

  it('a sprite created in the slot of a hidden one it took the place of is drawn', async function () {
    const {sprites, all, scene} = makeSprites([[0, 0, 0]]);
    const [first] = all;
    assert.exists(first, 'the first sprite');
    assert.exists(sprites.spritePool, 'the sprite pool');
    first.visible = 0;
    sprites.spritePool.touchVO(first, 'visible');
    sprites.update();
    expect(countColor(await render(scene), [255, 0, 0]), 'the hidden sprite').to.equal(0);

    sprites.freeSprite(first);
    const second = spawnSprite(sprites);
    second.setSize(2, 2);
    second.setPosition(0, 0, 0);
    sprites.update();

    expect(countColor(await render(scene), [255, 0, 0]), 'the sprite in its slot').to.equal(SPRITE_PIXELS);
  });

  it('a sprite hidden before its pool grows stays hidden after the growth, and shown again it is drawn', async function () {
    const {sprites, all, scene} = makeSprites([[-2, 0, 0]], {grow: true});
    const [first] = all;
    assert.exists(first, 'the first sprite');
    assert.exists(sprites.spritePool, 'the sprite pool');
    first.visible = 0;
    sprites.spritePool.touchVO(first, 'visible');
    sprites.update();
    expect(countColor(await render(scene), [255, 0, 0]), 'the hidden sprite').to.equal(0);

    // the pool is full: this createSprite() doubles it
    const second = await withSilencedInfo(() => sprites.createSprite());
    assert.exists(second, 'the sprite of the grown pool');
    second.setSize(2, 2);
    second.setPosition(2, 0, 0);
    sprites.update();
    expect(sprites.spritePool.capacity, 'the capacity after the growth').to.equal(2);
    const grown = await render(scene);
    expect(countColor(grown, [255, 0, 0]), 'the new sprite alone').to.equal(SPRITE_PIXELS);
    const hiddenRgb = rgbAt(grown, TARGET_SIZE, CENTER - 2 * PIXELS_PER_UNIT, CENTER);
    expect(isNearColor(hiddenRgb, [0, 0, 0]), `where the hidden sprite was: ${hiddenRgb}`).to.be.true;

    first.visible = 1;
    // the pool is a new object after the growth
    sprites.spritePool.touchVO(first, 'visible');
    sprites.update();
    expect(countColor(await render(scene), [255, 0, 0]), 'both sprites').to.equal(2 * SPRITE_PIXELS);
  });

  it('a hidden sprite casts no shadow', async function () {
    async function shadowOf(/** @type {number} */ visible) {
      const {sprites, all, scene} = makeSprites([[0, 0, 1]], {
        uniforms: {shadowLight: [-0.5, 0, 1, 0], groundPlane: [0, 0, 1, 0], shadowColor: [0, 0, 1, 1]},
        passes: [ShadowPass],
      });
      const shadow = sprites.passes['shadow'];
      assert.exists(shadow, 'the shadow pass');
      shadow.frustumCulled = false;
      // the sprite itself stays out of the picture: only its shadow is looked at
      assert.exists(sprites.material, 'the material of the sprites');
      sprites.material.visible = false;
      const [caster] = all;
      assert.exists(caster, 'the sprite that casts the shadow');
      caster.visible = visible;
      assert.exists(sprites.spritePool, 'the sprite pool');
      sprites.spritePool.touchVO(caster, 'visible');
      sprites.update();
      return render(scene);
    }

    const shown = await shadowOf(1);
    const hidden = await shadowOf(0);

    expect(countLit(shown), 'the shadow of the shown sprite').to.be.above(0);
    expect(countLit(hidden), 'the shadow of the hidden sprite').to.equal(0);
  });

  it('a hidden sprite is not picked, and the one behind it is', async function () {
    const picker = new SpritePicker(renderer);
    try {
      const camera = makeCamera();
      // the back sprite first, so that the slot order is not what decides
      const {sprites, all} = makeSprites([
        [-0.5, 0, 0],
        [0.5, 0, 1],
      ]);
      const [back, front] = all;
      assert.exists(back, 'the back sprite');
      assert.exists(front, 'the front sprite');
      assert.exists(sprites.spritePool, 'the sprite pool');
      camera.updateMatrixWorld();
      const ndc = new Vector3(0, 0, 0).project(camera);
      const overlap = {x: ndc.x, y: ndc.y};

      expect((await picker.pick(camera, overlap, [sprites]))?.sprite === front, 'the front sprite while it is shown').to.be.true;

      front.visible = 0;
      sprites.spritePool.touchVO(front, 'visible');
      sprites.update();
      expect((await picker.pick(camera, overlap, [sprites]))?.sprite === back, 'the back sprite once the front one is hidden').to
        .be.true;

      back.visible = 0;
      sprites.spritePool.touchVO(back, 'visible');
      sprites.update();
      expect(await picker.pick(camera, overlap, [sprites]), 'nothing once both are hidden').to.be.undefined;
    } finally {
      picker.dispose();
    }
  });
});
