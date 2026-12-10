/** @import {AnimationTimingOptions} from '@spearwolf/twopoint5d' */
/** @import {WebGPURenderer} from 'three/webgpu' */
import {assert, expect} from 'chai';
import {
  AnimatedSpriteKind,
  Display,
  FeatureSprites,
  FeatureSpritesGeometry,
  FeatureSpritesMaterial,
  FrameBasedAnimations,
  TextureCoords,
} from '@spearwolf/twopoint5d';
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
  spawnVO,
} from './helpers/fixtures.js';

// 8 world units across 64 pixels: one unit is 8 pixels
const TARGET_SIZE = 64;
const PIXELS_PER_UNIT = 8;
const CENTER = TARGET_SIZE / 2;

// frame i of every animation here shows texel i of the color map
const COLORS = [
  [255, 0, 0, 255],
  [0, 255, 0, 255],
  [0, 0, 255, 255],
  [255, 255, 255, 255],
];

/** @typedef {{name: string, timing: number | AnimationTimingOptions, frames: number[]}} Animation */

describe('sprites — AnimatedFrames plays once, ping-pong and per-frame durations', function () {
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
   * Draws one sprite of 4 × 4 units over the middle of the target, the animation named `draw` out of
   * `animations`, once for each of `times`, and answers the frame each render shows — the index of
   * the color of the middle pixel in {@link COLORS}, `-1` for none of them.
   *
   * @param {{
   *   animations: Animation[],
   *   draw: string,
   *   times: number[],
   *   animOffset?: number,
   * }} options
   */
  async function framesShown({animations, draw, times, animOffset = 0}) {
    const half = TARGET_SIZE / PIXELS_PER_UNIT / 2;
    const camera = new OrthographicCamera(-half, half, half, -half, 0.1, 100);
    camera.position.z = 10;

    const colorMap = keep(makeColorTexture(COLORS));
    const sheet = new TextureCoords(0, 0, COLORS.length, 1);
    const anims = new FrameBasedAnimations();
    for (const {name, timing, frames} of animations) {
      anims.add(
        name,
        timing,
        frames.map((i) => new TextureCoords(sheet, i, 0, 1, 1)),
      );
    }
    const animsMap = keep(anims.bakeDataTexture());

    const geometry = keep(new FeatureSpritesGeometry(AnimatedSpriteKind, 1));
    const material = keep(new FeatureSpritesMaterial(AnimatedSpriteKind, {textures: {colorMap, animsMap}}));
    const sprites = keep(new FeatureSprites(AnimatedSpriteKind, {geometry, material}));
    sprites.frustumCulled = false;

    const sprite = spawnVO(geometry.instancedPool);
    sprite.setSize(4, 4);
    sprite.setPosition(0, 0, 0);
    sprite.animId = anims.animId(draw);
    sprite.animOffset = animOffset;

    const scene = new Scene();
    scene.add(sprites);
    sprites.update();

    /** @type {number[]} */
    const shown = [];
    for (const time of times) {
      material.setUniform('time', time);
      const rgb = rgbAt(await renderToPixels(renderer, scene, camera, target), TARGET_SIZE, CENTER, CENTER);
      shown.push(COLORS.findIndex((color) => isNearColor(rgb, color)));
    }

    return shown;
  }

  it("'once' shows the first frame before its start, plays through and holds its last frame", async function () {
    const shown = await framesShown({
      animations: [{name: 'kick', timing: {duration: 1, playback: 'once'}, frames: [0, 1, 2, 3]}],
      draw: 'kick',
      times: [-0.5, 0.1, 0.35, 0.6, 0.85, 1.1, 5],
    });

    expect(shown).to.deep.equal([0, 0, 1, 2, 3, 3, 3]);
  });

  it("'once' started at animOffset = -now shows its first frame at now", async function () {
    const shown = await framesShown({
      animations: [{name: 'kick', timing: {duration: 1, playback: 'once'}, frames: [0, 1, 2, 3]}],
      draw: 'kick',
      animOffset: -10,
      times: [9, 10.1, 10.6, 12],
    });

    expect(shown).to.deep.equal([0, 0, 2, 3]);
  });

  it("'pingpong' over 4 frames turns at both ends and shows each end frame once", async function () {
    // a quarter of a second per frame, a turn of six frames: 0 1 2 3 2 1, then 0 again
    const shown = await framesShown({
      animations: [{name: 'idle', timing: {duration: 1, playback: 'pingpong'}, frames: [0, 1, 2, 3]}],
      draw: 'idle',
      times: [0.125, 0.375, 0.625, 0.875, 1.125, 1.375, 1.625, 1.875, -0.125],
    });

    expect(shown).to.deep.equal([0, 1, 2, 3, 2, 1, 0, 1, 1]);
  });

  it('per-frame durations show each frame for its own time, on either side of every boundary', async function () {
    const shown = await framesShown({
      animations: [{name: 'attack', timing: {durations: [0.25, 0.25, 1, 0.5]}, frames: [0, 1, 2, 3]}],
      draw: 'attack',
      times: [0.05, 0.24, 0.26, 0.49, 0.51, 1.49, 1.51, 1.99, 2.05],
    });

    expect(shown).to.deep.equal([0, 0, 1, 1, 2, 2, 3, 3, 0]);
  });

  it("'once' with per-frame durations holds its last frame", async function () {
    const shown = await framesShown({
      animations: [{name: 'attack', timing: {durations: [0.25, 0.25, 1, 0.5], playback: 'once'}, frames: [0, 1, 2, 3]}],
      draw: 'attack',
      times: [-1, 0.3, 1.9, 10],
    });

    expect(shown).to.deep.equal([0, 1, 3, 3]);
  });

  it("'pingpong' with per-frame durations runs back through the middle frames at their own times", async function () {
    // 2.5 s there; back over frame 2 (0.75 s) and frame 1 (0.5 s): a turn of 3.75 s
    const shown = await framesShown({
      animations: [{name: 'breathe', timing: {durations: [0.25, 0.5, 0.75, 1], playback: 'pingpong'}, frames: [0, 1, 2, 3]}],
      draw: 'breathe',
      times: [0.1, 0.3, 0.8, 1.6, 2.4, 2.6, 3.2, 3.3, 3.7, 3.8],
    });

    expect(shown).to.deep.equal([0, 1, 2, 3, 3, 2, 2, 1, 1, 0]);
  });

  it('per-frame durations run backwards in their cycle before time + animOffset reaches 0', async function () {
    // 2 s a run: -0.1 lies 1.9 s into the run before, -1.9 at 0.1 s
    const loop = await framesShown({
      animations: [{name: 'attack', timing: {durations: [0.25, 0.25, 1, 0.5]}, frames: [0, 1, 2, 3]}],
      draw: 'attack',
      animOffset: -10,
      times: [9.9, 8.1, 10.3],
    });
    // a turn of 3.75 s: -0.2 lies 3.55 s into it, on the way back over frame 1
    const pingpong = await framesShown({
      animations: [{name: 'breathe', timing: {durations: [0.25, 0.5, 0.75, 1], playback: 'pingpong'}, frames: [0, 1, 2, 3]}],
      draw: 'breathe',
      times: [-0.2, -3.7],
    });

    expect(loop, 'the loop').to.deep.equal([3, 0, 1]);
    expect(pingpong, 'the ping-pong').to.deep.equal([1, 0]);
  });

  it("'pingpong' with durations over one frame shows that frame", async function () {
    const shown = await framesShown({
      animations: [{name: 'still', timing: {durations: [0.5], playback: 'pingpong'}, frames: [2]}],
      draw: 'still',
      times: [-0.3, 0.1, 0.6, 5],
    });

    expect(shown).to.deep.equal([2, 2, 2, 2]);
  });

  it("'pingpong' with durations over two frames alternates them, each at its own time", async function () {
    // a turn of 2 · 1 − 0.25 − 0.75 = 1 s: frame 0 for 0.25 s, frame 1 for 0.75 s
    const shown = await framesShown({
      animations: [{name: 'blink', timing: {durations: [0.25, 0.75], playback: 'pingpong'}, frames: [0, 1]}],
      draw: 'blink',
      times: [0.1, 0.3, 0.9, 1.1, 1.3, -0.1],
    });

    expect(shown).to.deep.equal([0, 1, 1, 0, 1, 1]);
  });

  it('every animation of a bake keeps its own playback, behind one with durations', async function () {
    /** @type {Animation[]} */
    const animations = [
      {name: 'attack', timing: {durations: [0.25, 0.75]}, frames: [3, 2]},
      {name: 'kick', timing: {duration: 1, playback: 'once'}, frames: [0, 1]},
      {name: 'walk', timing: 1, frames: [1, 0]},
    ];

    const kick = await framesShown({animations, draw: 'kick', times: [0.25, 0.75, 1.25]});
    const walk = await framesShown({animations, draw: 'walk', times: [0.25, 0.75, 1.25]});

    expect(kick, 'the once animation').to.deep.equal([0, 1, 1]);
    expect(walk, 'the loop animation').to.deep.equal([1, 0, 1]);
  });
});
