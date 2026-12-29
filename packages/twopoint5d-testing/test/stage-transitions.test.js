/** @import {WebGPURenderer} from 'three/webgpu' */
import {assert, expect} from 'chai';
import {
  Display,
  FeatureSprites,
  OrthographicProjection,
  Stage2D,
  StageDirector,
  StageRenderer,
  TexturedSpriteKind,
  crossfade,
  dissolve,
  fade,
  lumaMask,
  pixelate,
  slide,
  wipe,
} from '@spearwolf/twopoint5d';
import {CanvasTexture, Color, Mesh, MeshBasicMaterial, PlaneGeometry, RenderPipeline, RenderTarget} from 'three/webgpu';
import {
  countNodeBuilds,
  disposeDisplay,
  disposeKept,
  isNearColor,
  keep,
  makeColorTexture,
  makeContainer,
  readsTopDown,
  rgbAt,
  readTargetPixels,
  spawnSprite,
} from './helpers/fixtures.js';

const SIZE = 64;

/** The 8-bit sRGB value of a linear channel, as the output transform of the pipeline writes it. */
const srgb = (/** @type {number} */ linear) =>
  Math.round(255 * (linear <= 0.0031308 ? linear * 12.92 : 1.055 * linear ** (1 / 2.4) - 0.055));

describe('StageDirector — transitions on the GPU', () => {
  /** @type {Display} */
  let display;
  /** @type {WebGPURenderer} */
  let renderer;
  /** @type {HTMLElement} */
  let host;
  /** @type {RenderTarget} */
  let target;
  /** @type {StageDirector} */
  let director;

  /**
   * A layer that fills the whole picture with `color` at `opacity`, as a Stage2D of 64 × 64 units on
   * 64 × 64 pixels.
   *
   * @param {string} name
   * @param {string} color
   * @param {number} [opacity]
   */
  function layer(name, color, opacity = 1) {
    const stage = keep(new Stage2D(new OrthographicProjection('xy|bottom-left')));
    stage.name = name;
    const material = keep(new MeshBasicMaterial({color: new Color(color), transparent: opacity < 1, opacity}));
    stage.scene.add(new Mesh(keep(new PlaneGeometry(SIZE, SIZE)), material));
    return {stage, material};
  }

  async function draw() {
    director.updateFrame(0, 0, 0);
    director.renderTo(renderer);
    return readTargetPixels(renderer, target);
  }

  beforeEach(async () => {
    host = makeContainer({width: SIZE, height: SIZE});
    display = new Display(host);
    await display.start();
    assert.exists(display.renderer, 'the renderer of the display after start()');
    renderer = display.renderer;
    target = keep(new RenderTarget(SIZE, SIZE));
    // driven by hand, no host
    director = new StageDirector().setClearColor(new Color('#000'), 1);
    director.outputRenderTarget = target;
    director.resize(SIZE, SIZE);
  });

  afterEach(() => {
    director.dispose();
    disposeKept();
    disposeDisplay(display);
    host?.remove();
  });

  it('crossfade() shows from at progress 0, the mix at 0.5 and to at 1', async () => {
    const red = layer('red', '#f00');
    const green = layer('green', '#0f0');
    director.setStack([red.stage]);
    const t = director.replace(red.stage, green.stage, {effect: crossfade(), manual: true});

    t.progress = 0;
    expect(isNearColor(rgbAt(await draw(), SIZE, 32, 32), [255, 0, 0]), 'progress 0').to.be.true;
    t.progress = 0.5;
    const half = srgb(0.5);
    expect(isNearColor(rgbAt(await draw(), SIZE, 32, 32), [half, half, 0], 3), 'progress 0.5').to.be.true;
    t.progress = 1;
    expect(isNearColor(rgbAt(await draw(), SIZE, 32, 32), [0, 255, 0]), 'progress 1').to.be.true;
    t.complete();
    expect(isNearColor(rgbAt(await draw(), SIZE, 32, 32), [0, 255, 0]), 'the end').to.be.true;
  });

  it('a director drawn by a second renderer draws its stack there', async () => {
    const secondHost = makeContainer({width: SIZE, height: SIZE});
    const second = new Display(secondHost);
    try {
      await second.start();
      const secondRenderer = second.renderer;
      assert.exists(secondRenderer, 'the renderer of the second display after start()');
      const red = layer('red', '#f00');
      const green = layer('green', '#0f0');
      director.setStack([red.stage]);
      const t = director.replace(red.stage, green.stage, {effect: crossfade(), manual: true});
      t.progress = 0.5;
      const half = srgb(0.5);
      expect(isNearColor(rgbAt(await draw(), SIZE, 32, 32), [half, half, 0], 3), 'the first renderer').to.be.true;

      director.updateFrame(0, 0, 0);
      director.renderTo(secondRenderer);
      const pixels = await readTargetPixels(secondRenderer, target);
      expect(isNearColor(rgbAt(pixels, SIZE, 32, 32), [half, half, 0], 3), 'the second renderer').to.be.true;
    } finally {
      disposeDisplay(second);
      secondHost.remove();
    }
  });

  it('wipe() "left" starts at the right side, "up" at the bottom', async () => {
    const topDown = await readsTopDown(renderer, target);
    const red = layer('red', '#f00');
    const green = layer('green', '#0f0');
    director.setStack([red.stage]);

    const left = director.replace(red.stage, green.stage, {effect: wipe({direction: 'left', softness: 0}), manual: true});
    left.progress = 0.5;
    let pixels = await draw();
    expect(isNearColor(rgbAt(pixels, SIZE, 8, 32), [255, 0, 0]), 'the left half still shows from').to.be.true;
    expect(isNearColor(rgbAt(pixels, SIZE, 56, 32), [0, 255, 0]), 'the right half shows to').to.be.true;
    left.cancel();

    const up = director.replace(red.stage, green.stage, {effect: wipe({direction: 'up', softness: 0}), manual: true});
    up.progress = 0.5;
    pixels = await draw();
    // the row of the picture at `fromTop` rows from its top edge
    const row = (/** @type {number} */ fromTop) => (topDown ? fromTop : SIZE - 1 - fromTop);
    expect(isNearColor(rgbAt(pixels, SIZE, 32, row(8)), [255, 0, 0]), 'the upper half still shows from').to.be.true;
    expect(isNearColor(rgbAt(pixels, SIZE, 32, row(56)), [0, 255, 0]), 'the lower half shows to').to.be.true;
  });

  it('dissolve() switches about half of the picture at progress 0.5, at the cells of a 4K picture as well', async () => {
    const red = layer('red', '#f00');
    const green = layer('green', '#0f0');
    director.setStack([red.stage]);

    // at 64 pixels a scale of 1 / 64 makes the cells run to 4096 along each axis
    for (const scale of [1, 1 / 64]) {
      const t = director.replace(red.stage, green.stage, {effect: dissolve({scale, softness: 0}), manual: true});
      t.progress = 0.5;
      const pixels = await draw();
      let switched = 0;
      for (let y = 0; y < SIZE; y++) {
        for (let x = 0; x < SIZE; x++) {
          const rgb = rgbAt(pixels, SIZE, x, y);
          const isGreen = isNearColor(rgb, [0, 255, 0]);
          expect(isGreen || isNearColor(rgb, [255, 0, 0]), `the pixel (${x}, ${y}) at scale ${scale} is red or green`).to.be.true;
          if (isGreen) switched++;
        }
      }
      const share = switched / (SIZE * SIZE);
      expect(share, `the green share at scale ${scale}`).to.be.within(0.4, 0.6);
      t.cancel();
    }
  });

  it('pixelate() fills the blocks that reach past the edge of the picture', async () => {
    const red = layer('red', '#f00');
    const green = layer('green', '#0f0');
    director.setStack([red.stage]);
    // two blocks per axis on 64 pixels: the second one runs from 48 to 96, and its middle lies outside
    const t = director.replace(red.stage, green.stage, {effect: pixelate({maxBlockSize: 48}), manual: true});
    t.progress = 0.5;
    const pixels = await draw();
    const half = srgb(0.5);
    // rows at both ends: the order of the rows of a read-back depends on the backend
    for (const [x, y] of /** @type {const} */ ([
      [32, 32],
      [60, 32],
      [32, 60],
      [32, 3],
      [60, 60],
    ])) {
      const rgb = rgbAt(pixels, SIZE, x, y);
      expect(isNearColor(rgb, [half, half, 0], 3), `the pixel (${x}, ${y}), got ${rgb}`).to.be.true;
    }
  });

  it('slide() "left" pushes from out to the left and to in from the right', async () => {
    const red = layer('red', '#f00');
    const green = layer('green', '#0f0');
    director.setStack([red.stage]);
    const t = director.replace(red.stage, green.stage, {effect: slide({direction: 'left'}), manual: true});
    t.progress = 0.25;
    const pixels = await draw();
    expect(isNearColor(rgbAt(pixels, SIZE, 8, 32), [255, 0, 0]), 'from on the left').to.be.true;
    expect(isNearColor(rgbAt(pixels, SIZE, 56, 32), [0, 255, 0]), 'to comes in on the right').to.be.true;
  });

  it('lumaMask() lies on the picture as a texture on a mesh: a mask dark on top switches the top first', async () => {
    const topDown = await readsTopDown(renderer, target);
    const canvas = document.createElement('canvas');
    canvas.width = 4;
    canvas.height = 4;
    const ctx = canvas.getContext('2d');
    assert.exists(ctx, 'the 2d context of the canvas');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, 4, 4);
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, 4, 2);
    const mask = keep(new CanvasTexture(canvas));

    const red = layer('red', '#f00');
    const green = layer('green', '#0f0');
    director.setStack([red.stage]);
    const t = director.replace(red.stage, green.stage, {effect: lumaMask({mask, softness: 0}), manual: true});
    t.progress = 0.5;
    const pixels = await draw();
    const row = (/** @type {number} */ fromTop) => (topDown ? fromTop : SIZE - 1 - fromTop);
    expect(isNearColor(rgbAt(pixels, SIZE, 32, row(8)), [0, 255, 0]), 'the dark top has switched').to.be.true;
    expect(isNearColor(rgbAt(pixels, SIZE, 32, row(56)), [255, 0, 0]), 'the bright bottom has not').to.be.true;
  });

  it('composes the slots over each other with premultiplied alpha', async () => {
    const blue = layer('blue', '#00f');
    const halfRed = layer('half red', '#f00', 0.5);
    const empty = keep(new Stage2D(new OrthographicProjection('xy|bottom-left')));
    empty.name = 'empty';
    director.setStack([blue.stage, empty, halfRed.stage]);
    const half = srgb(0.5);
    expect(isNearColor(rgbAt(await draw(), SIZE, 32, 32), [half, 0, half], 3), 'half red over blue').to.be.true;

    director.hide(halfRed.stage);
    expect(isNearColor(rgbAt(await draw(), SIZE, 32, 32), [0, 0, 255]), 'a layer that draws nothing shows the one below').to.be
      .true;
  });

  it('fade() from nothing shows the slot below alone at progress 0', async () => {
    const blue = layer('blue', '#00f');
    const red = layer('red', '#f00');
    director.setStack([blue.stage]);
    const t = director.show(red.stage, {effect: fade(), manual: true});
    expect(isNearColor(rgbAt(await draw(), SIZE, 32, 32), [0, 0, 255]), 'progress 0').to.be.true;
    t.progress = 1;
    expect(isNearColor(rgbAt(await draw(), SIZE, 32, 32), [255, 0, 0]), 'progress 1').to.be.true;
  });

  it('a frozen layer keeps its picture until it runs again', async () => {
    const red = layer('red', '#f00');
    director.setStack([red.stage]);
    await draw();
    director.freeze(red.stage);
    red.material.color.set('#0f0');
    expect(isNearColor(rgbAt(await draw(), SIZE, 32, 32), [255, 0, 0]), 'frozen').to.be.true;
    director.run(red.stage);
    expect(isNearColor(rgbAt(await draw(), SIZE, 32, 32), [0, 255, 0]), 'running').to.be.true;
  });

  it('a second transition of the same shape shows its own layers through the same pipeline', async () => {
    const red = layer('red', '#f00');
    const green = layer('green', '#0f0');
    const blue = layer('blue', '#00f');
    const effect = crossfade();
    director.setStack([red.stage]);

    const first = director.replace(red.stage, green.stage, {effect, manual: true});
    first.progress = 1;
    await draw();
    const pipeline = director.pipeline;
    first.complete();
    await draw();

    const second = director.replace(green.stage, blue.stage, {effect, manual: true});
    second.progress = 0;
    expect(isNearColor(rgbAt(await draw(), SIZE, 32, 32), [0, 255, 0]), 'from is the new layer').to.be.true;
    second.progress = 1;
    expect(isNearColor(rgbAt(await draw(), SIZE, 32, 32), [0, 0, 255]), 'to is the new layer').to.be.true;
    expect(director.pipeline, 'the shape keeps its pipeline').to.equal(pipeline);
  });

  it('precompile() builds the shader of a shape ahead, and its first frame builds none', async () => {
    const red = layer('red', '#f00');
    const green = layer('green', '#0f0');
    // the meshes of both layers are built before the count starts
    director.setStack([green.stage]);
    await draw();
    director.setStack([red.stage]);
    await draw();

    const effect = crossfade();
    await director.precompile(renderer, [[effect]]);
    expect(Object.hasOwn(renderer, 'render'), 'the renderer draws as before').to.be.false;

    const builds = await countNodeBuilds(renderer);
    try {
      const t = director.replace(red.stage, green.stage, {effect, manual: true});
      t.progress = 0.5;
      const half = srgb(0.5);
      expect(isNearColor(rgbAt(await draw(), SIZE, 32, 32), [half, half, 0], 3), 'progress 0.5').to.be.true;
      expect(builds.count, 'node builds in the first frame of the shape').to.equal(0);
    } finally {
      builds.stop();
    }
  });

  it('precompile() draws the layers it is given once, and their first frame in the stack builds nothing', async () => {
    const red = layer('red', '#f00');
    const green = layer('green', '#0f0');
    director.setStack([red.stage]);
    await draw();

    const effect = crossfade();
    await director.precompile(renderer, [[effect]], {layers: [green.stage]});
    const builds = await countNodeBuilds(renderer);
    try {
      const t = director.replace(red.stage, green.stage, {effect, manual: true});
      t.progress = 1;
      expect(isNearColor(rgbAt(await draw(), SIZE, 32, 32), [0, 255, 0]), 'the new layer').to.be.true;
      expect(builds.count, 'node builds in the first frame of the new layer').to.equal(0);
    } finally {
      builds.stop();
    }
  });

  it('precompile() draws a layer whose sprites wait for their first update(), and resolves', async () => {
    const red = layer('red', '#f00');
    const stage = keep(new Stage2D(new OrthographicProjection('xy|bottom-left')));
    stage.name = 'sprites';
    const colorMap = keep(makeColorTexture([[255, 0, 0, 255]]));
    const sprites = keep(new FeatureSprites(TexturedSpriteKind, {capacity: 2, textures: {colorMap}}));
    const sprite = spawnSprite(sprites);
    sprite.setSize(SIZE, SIZE);
    sprite.setTexCoords(0, 0, 1, 1);
    stage.scene.add(sprites);
    director.setStack([red.stage]);
    await draw();

    const effect = crossfade();
    await director.precompile(renderer, [[effect]], {layers: [stage]});

    sprites.update();
    const t = director.replace(red.stage, stage, {effect, manual: true});
    t.progress = 1;
    expect(isNearColor(rgbAt(await draw(), SIZE, 32, 32), [255, 0, 0]), 'the sprite, once it is updated').to.be.true;
  });

  it('precompile() of a director inside another one compiles for its place there', async () => {
    const red = layer('red', '#f00');
    const green = layer('green', '#0f0');
    const inner = keep(new StageDirector().setStack([red.stage]));
    director.setStack([inner]);
    await draw();

    const effect = crossfade();
    await inner.precompile(renderer, [[effect]], {layers: [green.stage]});
    const builds = await countNodeBuilds(renderer);
    try {
      const t = inner.replace(red.stage, green.stage, {effect, manual: true});
      t.progress = 0.5;
      const half = srgb(0.5);
      expect(isNearColor(rgbAt(await draw(), SIZE, 32, 32), [half, half, 0], 3), 'progress 0.5').to.be.true;
      expect(builds.count, 'node builds in the first frame of the shape').to.equal(0);
    } finally {
      builds.stop();
    }
  });

  it('a shape first built with two sources of nothing shows each source of its own later', async () => {
    const blue = layer('blue', '#00f');
    const red = layer('red', '#f00');
    const green = layer('green', '#0f0');
    const effect = fade();
    // both transitions come from nothing: the shape is built while both their from sample nothing
    const first = director.show(red.stage, {effect, manual: true});
    const second = director.show(green.stage, {effect, manual: true});
    first.progress = 1;
    second.progress = 1;
    await draw();
    first.cancel();
    second.cancel();

    // the same shape: the lower slot fades from blue to red, the upper one from nothing to green
    director.setStack([blue.stage]);
    const lower = director.replace(blue.stage, red.stage, {effect, manual: true});
    const upper = director.show(green.stage, {effect, manual: true});
    // a shared uniform would show the one from in both slots, whichever of the two it kept
    lower.progress = 0;
    upper.progress = 0;
    expect(isNearColor(rgbAt(await draw(), SIZE, 32, 32), [0, 0, 255]), 'blue, with nothing above it').to.be.true;
    lower.progress = 1;
    expect(isNearColor(rgbAt(await draw(), SIZE, 32, 32), [255, 0, 0]), 'red, with nothing above it').to.be.true;
  });

  it('a director as a layer of another one changes its whole picture through one effect', async () => {
    const red = layer('red', '#f00');
    const blue = layer('blue', '#00f', 0.5);
    const green = layer('green', '#0f0');
    // a scene of two slots, a half blue over red, and a scene of one
    const first = keep(new StageDirector().setStack([red.stage, blue.stage]));
    const second = keep(new StageDirector().setStack([green.stage]));
    director.setStack([first]);
    const half = srgb(0.5);
    expect(isNearColor(rgbAt(await draw(), SIZE, 32, 32), [half, 0, half], 3), 'the first scene, composed').to.be.true;

    const t = director.replace(first, second, {effect: crossfade(), manual: true});
    t.progress = 1;
    expect(isNearColor(rgbAt(await draw(), SIZE, 32, 32), [0, 255, 0]), 'the second scene').to.be.true;
    t.progress = 0.5;
    const quarter = srgb(0.25);
    expect(isNearColor(rgbAt(await draw(), SIZE, 32, 32), [quarter, half, quarter], 3), 'the two pictures mixed').to.be.true;
  });

  it('a material with premultipliedAlpha composes as the default blending does', async () => {
    const blue = layer('blue', '#00f');
    const halfRed = layer('half red', '#f00', 0.5);
    halfRed.material.premultipliedAlpha = true;
    director.setStack([blue.stage, halfRed.stage]);
    const half = srgb(0.5);
    expect(isNearColor(rgbAt(await draw(), SIZE, 32, 32), [half, 0, half], 3), 'half red over blue').to.be.true;
  });

  it('a layer with a pipeline of its own keeps it, and the output transform applies once', async () => {
    const gray = layer('gray', '#000');
    // linear 0.5, written into the material as it is
    gray.material.color.setRGB(0.5, 0.5, 0.5);
    const own = keep(new StageRenderer().add(gray.stage));
    own.pipeline = keep(new RenderPipeline(renderer));
    director.setStack([own]);
    const half = srgb(0.5);
    expect(isNearColor(rgbAt(await draw(), SIZE, 32, 32), [half, half, half], 3), 'encoded once').to.be.true;
  });
});
