/** @import {StagePostProcess} from '@spearwolf/twopoint5d' */
/** @import {NodeBuilder, NodeMaterial, WebGPURenderer} from 'three/webgpu' */
import {assert, expect} from 'chai';
import {Display, FeatureSprites, OrthographicProjection, Stage2D, StageRenderer, TexturedSpriteKind} from '@spearwolf/twopoint5d';
import {mrt, output, vec4} from 'three/tsl';
import {Color, DataUtils, HalfFloatType, RenderPipeline, RenderTarget} from 'three/webgpu';
import {
  diffPixels,
  disposeDisplay,
  disposeKept,
  isNearColor,
  keep,
  makeColorTexture,
  makeContainer,
  pageScreenshot,
  readTargetPixels,
  rgbAt,
  spawnSprite,
  valueAt,
} from './helpers/fixtures.js';

const TARGET_SIZE = 64;
const CENTER = TARGET_SIZE / 2;
const SPRITE_SIZE = 16;

// the emission of a glowing sprite: a red above 1, so that a target of floats shows it survives
const EMISSION = vec4(2, 0, 0, 1);

/**
 * The MRT of the emissive bloom without the bloom: the pass names `output` and `emissive`, the
 * default of `emissive` is no emission with the coverage of the fragment, and the stage shows its
 * `emissive` output instead of its color.
 *
 * @type {StagePostProcess}
 */
const showEmissive = {
  build: ({pass}) => {
    pass.setMRT(mrt({output, emissive: vec4(0, 0, 0, output.a)}));
    return pass.getTextureNode('emissive');
  },
};

/**
 * Makes `material` write {@link EMISSION} into the output `emissive` of an MRT.
 *
 * The `mrtNode` goes into a build only under an MRT of the renderer. Without one three.js draws
 * the `mrtNode` of a material alone into a render target, and of its outputs only those named as
 * a texture of the target: into a plain target, whose texture has no name, nothing at all —
 * WebGPU refuses the shader, WebGL 2 draws black. Naming `output` in the `mrtNode` as well serves
 * only the target of a pass, whose texture is named `output`. three.js builds a material once per
 * MRT state, so the same material draws under the MRT and without one.
 *
 * @param {NodeMaterial} material
 */
function writeEmission(material) {
  const mrtNode = mrt({emissive: EMISSION});
  const setup = material.setup.bind(material);
  /** @param {NodeBuilder} builder */
  material.setup = (builder) => {
    material.mrtNode = builder.renderer.getMRT() !== null ? mrtNode : null;
    try {
      return setup(builder);
    } finally {
      material.mrtNode = null;
    }
  };
}

/**
 * @typedef {object} SpriteSpec
 * @property {number} x the centre of the sprite, in pixels right of the centre of the target
 * @property {number} [z]
 * @property {boolean} [glow] whether its material writes {@link EMISSION}
 * @property {number} [renderOrder]
 */

describe('emissive — MRT through a stage post-process: the test of the ground', function () {
  /** @type {Display} */
  let display;
  /** @type {WebGPURenderer} */
  let renderer;
  /** @type {HTMLElement} */
  let host;

  beforeEach(async () => {
    host = makeContainer({width: TARGET_SIZE, height: TARGET_SIZE});
    display = new Display(host);
    await display.start();
    assert.exists(display.renderer, 'the renderer of the display after start()');
    renderer = display.renderer;
  });

  afterEach(() => {
    disposeKept();
    disposeDisplay(display);
    host?.parentNode?.removeChild(host);
  });

  /**
   * A stage of white sprites 16 pixels square, each through a `FeatureSprites` of its own, as an
   * `mrtNode` belongs to a material.
   *
   * @param {SpriteSpec[]} specs
   */
  function makeStage(specs) {
    const colorMap = keep(makeColorTexture([[255, 255, 255, 255]]));
    const stage = keep(new Stage2D(new OrthographicProjection('xy|bottom-left')));
    for (const {x, z = 0, glow = false, renderOrder = 0} of specs) {
      const sprites = keep(new FeatureSprites(TexturedSpriteKind, {capacity: 1, textures: {colorMap}}));
      if (glow) {
        assert.exists(sprites.material, 'the material of the sprites');
        writeEmission(sprites.material);
      }
      sprites.renderOrder = renderOrder;
      const sprite = spawnSprite(sprites);
      sprite.setSize(SPRITE_SIZE, SPRITE_SIZE);
      sprite.setTexCoords(0, 0, 1, 1);
      sprite.setPosition(x, 0, z);
      sprites.update();
      stage.scene.add(sprites);
    }
    return stage;
  }

  /**
   * Draws `stage` 64 × 64 and answers red, green, blue, alpha per pixel. Route `target` draws into
   * a target of bytes through a renderer without a pipeline — into one of half floats with `float`,
   * answering their values —, `pipeline` through a `RenderPipeline` over the pass of the stage,
   * `canvas` onto the canvas of the display, read through a screenshot of the page.
   *
   * @param {Stage2D} stage
   * @param {{float?: boolean, route?: 'target' | 'pipeline' | 'canvas'}} [options]
   * @returns {Promise<ArrayLike<number>>}
   */
  async function draw(stage, {float = false, route = 'target'} = {}) {
    if (route === 'canvas') {
      const sr = keep(new StageRenderer(display).add(stage));
      for (let i = 0; i < 5; i++) await display.nextFrame();
      const image = await pageScreenshot({x: 0, y: 0, width: TARGET_SIZE, height: TARGET_SIZE});
      sr.remove(stage);
      return image.data;
    }

    const target = keep(new RenderTarget(TARGET_SIZE, TARGET_SIZE, float ? {type: HalfFloatType} : {}));
    const sr = new StageRenderer().setClearColor(new Color('#000'), 1).add(stage);
    if (route === 'pipeline') {
      sr.pipeline = keep(new RenderPipeline(renderer));
      sr.buildOutputNode = (passes) => valueAt(passes, 0);
    }
    // the renderer lets go first, then its pipeline
    keep(sr);
    sr.outputRenderTarget = target;
    sr.resize(TARGET_SIZE, TARGET_SIZE);
    sr.renderTo(renderer);
    sr.remove(stage);
    if (!float) return readTargetPixels(renderer, target);

    const values = await renderer.readRenderTargetPixelsAsync(target, 0, 0, TARGET_SIZE, TARGET_SIZE);
    expect(values.length, 'the read-back of the half-float target: four channels per pixel, rows packed tightly').to.equal(
      TARGET_SIZE * TARGET_SIZE * 4,
    );
    if (values instanceof Uint16Array) return Array.from(values, (half) => DataUtils.fromHalfFloat(half));
    if (values instanceof Float32Array) return values;
    throw new Error(`the read-back of the half-float target is a ${values.constructor.name}, no Uint16Array nor Float32Array`);
  }

  /**
   * @param {SpriteSpec[]} specs
   * @param {{float?: boolean}} [options]
   */
  function drawEmissive(specs, options) {
    const stage = makeStage(specs);
    stage.postProcess = showEmissive;
    return draw(stage, options);
  }

  /** The pixel `x` pixels right of the centre, on the middle row. @param {ArrayLike<number>} pixels @param {number} x */
  const at = (pixels, x) => rgbAt(pixels, TARGET_SIZE, CENTER + x, CENTER);

  it('the emissive output carries the emission of the material that writes it', async function () {
    const bytes = await drawEmissive([{x: 0, glow: true}]);
    const floats = await drawEmissive([{x: 0, glow: true}], {float: true});

    expect(at(bytes, 0)[0], `the red of the emission, as a byte: ${at(bytes, 0)}`).to.be.above(0.9 * 255);
    expect(at(floats, 0)[0], `the red of the emission, as a half float: ${at(floats, 0)}`).to.be.at.least(1.9);
  });

  it('a material without mrtNode writes no emission', async function () {
    const pixels = await drawEmissive([{x: -12, glow: true}, {x: 12}]);

    expect(at(pixels, -12)[0], `the glowing sprite: ${at(pixels, -12)}`).to.be.above(0.9 * 255);
    expect(isNearColor(at(pixels, 12), [0, 0, 0]), `the sprite without mrtNode: ${at(pixels, 12)}`).to.be.true;
  });

  it('a plain sprite in front hides the emission behind it', async function () {
    // the glowing sprite covers x = -8 … 8, the plain one in front of it x = -16 … 0
    for (const glowFirst of [true, false]) {
      const pixels = await drawEmissive([
        {x: 0, z: 0, glow: true, renderOrder: glowFirst ? 0 : 1},
        {x: -8, z: 1, renderOrder: glowFirst ? 1 : 0},
      ]);
      const order = glowFirst ? 'the glowing sprite drawn first' : 'the plain sprite drawn first';

      expect(isNearColor(at(pixels, -4), [0, 0, 0]), `${order}, where the plain sprite covers it: ${at(pixels, -4)}`).to.be.true;
      expect(at(pixels, 4)[0], `${order}, where it shows: ${at(pixels, 4)}`).to.be.above(0.9 * 255);
    }
  });

  it('a material with mrtNode on a stage without MRT draws its plain color', async function () {
    for (const route of /** @type {const} */ (['target', 'pipeline', 'canvas'])) {
      const glowing = await draw(makeStage([{x: 0, glow: true}]), {route});
      const plain = await draw(makeStage([{x: 0}]), {route});

      expect(isNearColor(at(glowing, 0), [255, 255, 255]), `${route}: the glowing sprite: ${at(glowing, 0)}`).to.be.true;
      expect(diffPixels(glowing, plain).differing, `${route}: pixels that differ from the sprite without mrtNode`).to.equal(0);
    }

    // one material, drawn without the MRT, under it and without it again
    const stage = makeStage([{x: 0, glow: true}]);
    const before = await draw(stage);
    stage.postProcess = showEmissive;
    const emissive = await draw(stage);
    stage.postProcess = undefined;
    const after = await draw(stage);

    expect(isNearColor(at(before, 0), [255, 255, 255]), `without the MRT, first: ${at(before, 0)}`).to.be.true;
    expect(at(emissive, 0)[0], `under the MRT: ${at(emissive, 0)}`).to.be.above(0.9 * 255);
    expect(isNearColor(at(after, 0), [255, 255, 255]), `without the MRT, again: ${at(after, 0)}`).to.be.true;
  });
});
