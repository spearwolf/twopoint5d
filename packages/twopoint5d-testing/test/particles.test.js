import {
  createEmissiveBloom,
  Display,
  OrthographicProjection,
  ParticleEmitter,
  Stage2D,
  StageRenderer,
} from '@spearwolf/twopoint5d';
import {assert, expect} from 'chai';
import {Color, OrthographicCamera, RenderTarget, Scene} from 'three/webgpu';
import {
  countColor,
  disposeDisplay,
  disposeKept,
  isNearColor,
  keep,
  makeColorTexture,
  makeContainer,
  readTargetPixels,
  readsTopDown,
  renderToPixels,
  rgbAt,
} from './helpers/fixtures.js';

/** @import {WebGPURenderer} from 'three/webgpu' */
/** @typedef {(x: number, y: number) => number[]} ColorAt */

// 16 units across 64 pixels, the origin in the middle: a unit is 4 pixels
const TARGET_SIZE = 64;
const PPU = 4;

const BLACK = [0, 0, 0];
const RED = [255, 0, 0];

describe('particles', function () {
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

  const camera = () => {
    const half = TARGET_SIZE / PPU / 2;
    const c = new OrthographicCamera(-half, half, half, -half, 0.1, 100);
    c.position.z = 50;
    c.updateMatrixWorld();
    return c;
  };

  // draws the emitter on black and answers the color at (x, y) in units, y up on the screen, and the pixels
  /**
   * @param {ParticleEmitter} emitter
   * @param {OrthographicCamera} cam
   */
  async function render(emitter, cam) {
    const topDown = await readsTopDown(renderer, target);
    const scene = new Scene();
    scene.add(emitter);
    const pixels = await renderToPixels(renderer, scene, cam, target);
    const colorAt = (/** @type {number} */ x, /** @type {number} */ y) => {
      const column = Math.floor(TARGET_SIZE / 2 + x * PPU);
      const fromTop = Math.floor(TARGET_SIZE / 2 - y * PPU);
      return rgbAt(pixels, TARGET_SIZE, column, topDown ? fromTop : TARGET_SIZE - 1 - fromTop);
    };
    return {colorAt, pixels};
  }

  /**
   * @param {ColorAt} colorAt
   * @param {number} x
   * @param {number} y
   * @param {number[]} rgb
   * @param {string} what
   */
  const expectColor = (colorAt, x, y, rgb, what) =>
    expect(colorAt(x, y), `${what} at (${x}, ${y})`).to.satisfy((/** @type {number[]} */ c) => isNearColor(c, rgb));

  it('draws a burst of three particles where their motion has carried them', async function () {
    const texture = keep(makeColorTexture([[...RED, 255]], 1, 1));
    // three births a third of a second apart, flying right at 6 units a second: after a second they
    // stand 6, 4 and 2 units right of the emitter, which stands 4 units left of the middle
    const emitter = keep(
      new ParticleEmitter({burst: {count: 3, seconds: 1}, life: 10, size: 1, velocity: [6, 0, 0]}, {texture, seed: 1}),
    );
    emitter.position.x = -4;
    const cam = camera();
    emitter.fire();
    for (let i = 0; i < 4; i++) emitter.step(0.25, cam);
    expect(emitter.alive).to.equal(3);

    const {colorAt, pixels} = await render(emitter, cam);
    for (const x of [-2, 0, 2]) expectColor(colorAt, x, 0, RED, 'a particle');
    for (const x of [-1, 1, 3]) expectColor(colorAt, x, 0, BLACK, 'the gap beside a particle');
    expectColor(colorAt, 0, 1, BLACK, 'above the particles');
    // three quads of a unit square, 4 × 4 pixels each
    expect(countColor(pixels, RED)).to.equal(3 * PPU * PPU);
  });

  it('draws nothing once its particles have lived their life', async function () {
    const texture = keep(makeColorTexture([[...RED, 255]], 1, 1));
    const emitter = keep(new ParticleEmitter({burst: {count: 5}, life: 0.5, size: 2}, {texture, seed: 1}));
    const cam = camera();
    emitter.fire();
    expect(emitter.step(0.1, cam)).to.equal('steady');
    const alive = await render(emitter, cam);
    expect(countColor(alive.pixels, RED), 'while alive').to.be.greaterThan(0);

    expect(emitter.step(0.5, cam)).to.equal(true);
    const gone = await render(emitter, cam);
    expect(countColor(gone.pixels, RED), 'once gone').to.equal(0);
  });

  it('draws a particle far from the middle as a whole square, under an orthographic camera close to the plane', async function () {
    // the camera stands 2 units in front of the particles; one 6 units off the middle would be turned
    // almost edge-on if it faced the position of the camera rather than lying in the plane of the view
    const texture = keep(makeColorTexture([[...RED, 255]], 1, 1));
    const emitter = keep(new ParticleEmitter({burst: {count: 1}, life: 10, size: 1}, {texture, seed: 1}));
    emitter.position.x = 6;
    const cam = camera();
    cam.position.z = 2;
    cam.updateMatrixWorld();
    emitter.fire();
    emitter.step(0.1, cam);

    const {colorAt, pixels} = await render(emitter, cam);
    expectColor(colorAt, 6, 0, RED, 'the particle');
    expect(countColor(pixels, RED)).to.equal(PPU * PPU);
  });

  it('an emitter with an emission ramp glows at its start and not at its end', async function () {
    // a particle 16 pixels square in the middle, glowing at 4 at its birth and out at its death; the
    // probe lies 6 pixels beyond its edge, as in sprites-emissive.test.js
    const probe = TARGET_SIZE / 2 + 8 + 6;
    const emitter = keep(
      new ParticleEmitter(
        {
          burst: {count: 1},
          life: 1,
          size: 16,
          emission: [
            [0, '#ff0000', 4],
            [1, '#ff0000', 0],
          ],
        },
        {texture: keep(makeColorTexture([[255, 255, 255, 255]], 1, 1)), seed: 1},
      ),
    );
    const stage = keep(new Stage2D(new OrthographicProjection('xy|bottom-left')));
    stage.postProcess = createEmissiveBloom({strength: 1, radius: 0});
    stage.scene.add(emitter);
    const sr = keep(new StageRenderer().setClearColor(new Color('#000'), 1));
    const out = keep(new RenderTarget(TARGET_SIZE, TARGET_SIZE));
    sr.outputRenderTarget = out;
    sr.resize(TARGET_SIZE, TARGET_SIZE);
    sr.add(stage);
    const probeAfter = async (/** @type {number} */ seconds) => {
      emitter.step(seconds);
      sr.renderTo(renderer);
      return rgbAt(await readTargetPixels(renderer, out), TARGET_SIZE, probe, TARGET_SIZE / 2);
    };
    emitter.fire();
    const start = await probeAfter(0.01);
    const end = await probeAfter(0.98);
    expect(emitter.alive, 'the particle is still alive at its end').to.equal(1);
    expect(start[0], `at its start: ${start}`).to.be.above(30);
    expect(isNearColor(end, BLACK), `at its end: ${end}`).to.be.true;
  });
});
