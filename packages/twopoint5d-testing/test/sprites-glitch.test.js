/** @import {WebGPURenderer} from 'three/webgpu' */
import {
  defineMeshKind,
  defineSprite,
  Display,
  FeatureMeshes,
  FeatureSprites,
  FlatPlacement,
  Glitch,
  gridBase,
  InstancePosition,
  QuadSize,
  TextureColor,
} from '@spearwolf/twopoint5d';
import {assert, expect} from 'chai';
import {BoxGeometry, MeshBasicMaterial, OrthographicCamera, RenderTarget, Scene} from 'three/webgpu';
import {
  countColor,
  countLit,
  disposeDisplay,
  disposeKept,
  isLitAt,
  keep,
  makeColorTexture,
  makeContainer,
  readsTopDown,
  renderToPixels,
  spawnInstance,
  spawnSprite,
} from './helpers/fixtures.js';

// 8 world units across 128 pixels: one unit is 16 pixels. The object, 2 units wide and 4 high with its foot
// at (0, -2), covers the columns 48 … 79 and the rows 32 … 95: 32 · 64 pixels
const TARGET_SIZE = 128;
const PIXELS_PER_UNIT = 16;
const CENTER = TARGET_SIZE / 2;
const AREA = 32 * 64;
const LEFT_EDGE = 48;
const RIGHT_EDGE = 79;
const BANDS = 8;
const HEIGHT = 4;
const FOOT_Y = -2;
const WHITE = [255, 255, 255, 255];

// the model's vertex rows lie on the band borders as the eight rows of the sprite's grid base do
const Model = defineMeshKind({features: [InstancePosition, Glitch]});
const Sprite = defineSprite({
  base: gridBase({columns: 1, rows: BANDS}),
  features: [InstancePosition, FlatPlacement, QuadSize, TextureColor, Glitch],
});

/** An orthographic camera on the XY plane, looking along -z: a world point `(x, y)` lands `(x, y)` units from the centre. */
function makeFrontCamera() {
  const half = TARGET_SIZE / PIXELS_PER_UNIT / 2;
  const camera = new OrthographicCamera(-half, half, half, -half, 0.1, 100);
  camera.position.z = 10;
  return camera;
}

/**
 * How many pixels one of `a` and `b` lights and the other does not, and how many either lights.
 *
 * @param {Uint8Array} a
 * @param {Uint8Array} b
 */
function coverageDiff(a, b) {
  let differing = 0;
  let union = 0;
  for (let i = 0; i < a.length; i += 4) {
    const litA = isLitAt(a, i);
    const litB = isLitAt(b, i);
    if (litA || litB) union++;
    if (litA !== litB) differing++;
  }
  return {differing, union};
}

describe('Glitch — a sprite and a model of one object glitch alike', function () {
  /** @type {HTMLElement} */
  let host;
  /** @type {Display} */
  let display;
  /** @type {WebGPURenderer} */
  let renderer;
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
   * The object as a model and as a sprite at `glitch`, each in a scene of its own: the same instance
   * position, so the same seed, and the same uniforms and time on both.
   *
   * @param {number} glitch
   * @returns {Promise<{model: Uint8Array, sprite: Uint8Array}>}
   */
  async function renderGlitched(glitch) {
    const geometry = keep(new BoxGeometry(2, HEIGHT, 0.1, 1, BANDS, 1).translate(0, HEIGHT / 2, 0));
    const material = keep(new MeshBasicMaterial({color: 0xffffff}));
    const meshes = keep(new FeatureMeshes(Model, {parts: [{geometry, material}], capacity: 1}));
    const instance = spawnInstance(meshes);
    instance.setPosition(0, FOOT_Y, 0);
    instance.glitch = glitch;

    const colorMap = keep(makeColorTexture([WHITE], 1, 1));
    // the pivot at the middle of the bottom edge: the foot on the instance position, as the model's
    const sprites = keep(new FeatureSprites(Sprite, {capacity: 1, textures: {colorMap}, baseArgs: [0.5, 0.5, 0, 0.5]}));
    const sprite = spawnSprite(sprites);
    sprite.setSize(2, HEIGHT);
    sprite.setPosition(0, FOOT_Y, 0);
    sprite.glitch = glitch;

    for (const holder of [meshes, sprites]) {
      holder.setUniform('glitchHeight', HEIGHT);
      holder.setUniform('glitchBands', BANDS);
      holder.setUniform('glitchShift', 1);
      holder.setUniform('glitchRate', 12);
      holder.setUniform('time', 0.3);
    }
    meshes.update();
    sprites.update();

    const render = async (/** @type {FeatureMeshes<any> | FeatureSprites<any>} */ holder) => {
      const scene = new Scene();
      scene.add(holder);
      return renderToPixels(renderer, scene, makeFrontCamera(), target);
    };
    return {model: await render(meshes), sprite: await render(sprites)};
  }

  it('glitch 0 draws both whole and alike', async function () {
    const {model, sprite} = await renderGlitched(0);

    for (const [form, pixels] of /** @type {const} */ ([
      ['model', model],
      ['sprite', sprite],
    ])) {
      expect(countLit(pixels), `the lit pixels of the ${form}`).to.equal(AREA);
      expect(countColor(pixels, WHITE.slice(0, 3)), `the white pixels of the ${form}`).to.equal(AREA);
    }
    expect(coverageDiff(model, sprite).differing, 'the pixels only one of the two lights').to.equal(0);
  });

  it('glitch 1 draws nothing of either', async function () {
    const {model, sprite} = await renderGlitched(1);

    expect(countLit(model), 'the lit pixels of the model').to.equal(0);
    expect(countLit(sprite), 'the lit pixels of the sprite').to.equal(0);
  });

  it('glitch 0.5 breaks both in the same bands with fringes', async function () {
    const topDown = await readsTopDown(renderer, target);
    const {model, sprite} = await renderGlitched(0.5);

    for (const [form, pixels] of /** @type {const} */ ([
      ['model', model],
      ['sprite', sprite],
    ])) {
      const lit = countLit(pixels);
      expect(lit / AREA, `the share of the ${form} that remains, ${lit} pixels`).to.be.within(0.15, 0.75);
      const fringe = countColor(pixels, [0, 255, 255]) + countColor(pixels, [255, 0, 255]);
      expect(fringe, `the cyan and magenta pixels of the ${form}`).to.be.at.least(1);
    }
    const {differing, union} = coverageDiff(model, sprite);
    expect(differing / union, `the pixels only one of the two lights, ${differing} of ${union}`).to.be.at.most(0.03);

    /** The first and the last lit column of the pixel row `fromTop` pixels below the top of the picture, -1 for none. */
    const litColumns = (/** @type {Uint8Array} */ pixels, /** @type {number} */ fromTop) => {
      const row = topDown ? fromTop : TARGET_SIZE - 1 - fromTop;
      let first = -1;
      let last = -1;
      for (let x = 0; x < TARGET_SIZE; x++) {
        if (!isLitAt(pixels, (row * TARGET_SIZE + x) * 4)) continue;
        if (first < 0) first = x;
        last = x;
      }
      return {first, last};
    };
    /** @type {string[]} */
    const apart = [];
    // off column 48 by a slip or by dropped leading blocks, which lie on a grid of 8 pixels from the foot
    /** @type {number[]} */
    const broken = [];
    // a lit pixel outside the columns 48 … 79 of the whole object: only a slip puts one there
    /** @type {number[]} */
    const slipped = [];
    for (let band = 0; band < BANDS; band++) {
      // the middle of the band, a quarter of a unit above its bottom border
      const y = FOOT_Y + ((band + 0.5) * HEIGHT) / BANDS;
      const fromTop = Math.floor(CENTER - y * PIXELS_PER_UNIT);
      const modelRow = litColumns(model, fromTop);
      const spriteRow = litColumns(sprite, fromTop);
      if (modelRow.first < 0 || spriteRow.first < 0) continue;
      const modelColumn = modelRow.first;
      const spriteColumn = spriteRow.first;
      if (Math.abs(modelColumn - spriteColumn) > 1) apart.push(`band ${band}: model ${modelColumn}, sprite ${spriteColumn}`);
      if (Math.abs(modelColumn - LEFT_EDGE) >= 2 && Math.abs(spriteColumn - LEFT_EDGE) >= 2) broken.push(band);
      const outside = (/** @type {{first: number, last: number}} */ lit) => lit.first < LEFT_EDGE || lit.last > RIGHT_EDGE;
      if (outside(modelRow) && outside(spriteRow)) slipped.push(band);
    }
    expect(apart, 'the bands whose first lit column differs by more than a pixel').to.deep.equal([]);
    expect(broken.length, `the bands off the unglitched column ${LEFT_EDGE} in both, ${broken}`).to.be.at.least(3);
    expect(slipped.length, `the bands lit beyond the whole object in both, ${slipped}`).to.be.at.least(1);
  });
});
