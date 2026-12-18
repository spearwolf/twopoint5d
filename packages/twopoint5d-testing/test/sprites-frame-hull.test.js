import {assert, expect} from 'chai';
import {
  bakeFrameHulls,
  defineSprite,
  Display,
  Fade,
  FeatureSprites,
  FlatPlacement,
  Flip,
  FrameHull,
  FrameTable,
  gridBase,
  InstancePosition,
  QuadSize,
  TableFrame,
  TextureColor,
  TexturePackerJson,
} from '@spearwolf/twopoint5d';
import {OrthographicCamera, RenderTarget, Scene} from 'three/webgpu';
import {
  countLit,
  diffPixels,
  disposeDisplay,
  disposeKept,
  keep,
  makeContainer,
  makeSheetWithTurnedCopy,
  renderToPixels,
  spawnSprite,
} from './helpers/fixtures.js';

/** @import {FadeApi, FlipApi, InstancePositionApi, QuadSizeApi, SpriteFeature, TableFrameApi} from '@spearwolf/twopoint5d' */
/** @import {DataTexture, WebGPURenderer} from 'three/webgpu' */

const TARGET_SIZE = 128;
const STRIP = gridBase({columns: 1, rows: 8});

/** @param {readonly SpriteFeature[]} features */
const kindOf = (features) => defineSprite({base: STRIP, features});
const FEATURES = [InstancePosition, FlatPlacement, QuadSize, TableFrame, Flip, TextureColor, Fade];
const CutKind = kindOf([...FEATURES, FrameHull]);
const QuadKind = kindOf(FEATURES);
// no color source: every pixel of the sprite is drawn, flat grey
const PaintedCutKind = kindOf([InstancePosition, FlatPlacement, QuadSize, TableFrame, FrameHull]);
const PaintedQuadKind = kindOf([InstancePosition, FlatPlacement, QuadSize, TableFrame]);

// a leaf of 12 × 18 texels on a stem, its colours running across and down, every fifth texel half
// transparent, with a clear margin all around: its content lies in the columns 2 to 9 and the rows 1 to 14
const WIDTH = 12;
const HEIGHT = 18;
const leafAlphaAt = (/** @type {number} */ x, /** @type {number} */ y) => {
  const inLeaf = ((x - 5.5) / 4) ** 2 + ((y - 9) / 5.8) ** 2 < 1;
  const inStem = x === 6 && y >= 1 && y <= 4;
  if (!inLeaf && !inStem) return 0;
  return (x + y) % 5 === 0 ? 128 : 255;
};
const LEAF = Array.from({length: WIDTH * HEIGHT}, (_, i) => {
  const [x, y] = [i % WIDTH, Math.floor(i / WIDTH)];
  return [40 + x * 18, 30 + y * 13, 200 - x * 9, leafAlphaAt(x, y)];
});
// one column more on the right than the content needs: margins of 2 and 1 texels to the left and the right, of 1
// and 3 above and below, so a mix-up of the sides shows
const BOX = {x: 2, y: 1, w: 9, h: 14};

/**
 * The sheet of the leaf: `upright`, `turned` as TexturePacker lays a turned sprite in, and `trimmed`, the
 * upright leaf cut to its content as a packer trims it.
 */
function leafSheet() {
  const {texture, json} = makeSheetWithTurnedCopy(LEAF, WIDTH, HEIGHT);
  const trimmed = {frame: {...BOX}, trimmed: true, spriteSourceSize: {...BOX}, sourceSize: {w: WIDTH, h: HEIGHT}};
  const [atlas] = TexturePackerJson.parse({...json, frames: {...json.frames, trimmed}});
  const table = FrameTable.fromAtlas(atlas, ['upright', 'turned', 'trimmed']);
  const {data, width, height} = /** @type {{data: Uint8Array, width: number, height: number}} */ (texture.image);
  const frameHulls = keep(bakeFrameHulls(table, {data: new Uint8ClampedArray(data.buffer), width, height}));
  return {colorMap: keep(texture), frameTable: keep(table.bakeDataTexture()), frameHulls, table};
}

describe('sprites — FrameHull', function () {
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
   * One leaf of the frame `frameIndex` through `kind`, seen straight on from +z, 8 units across: 6 pixels a
   * texel, a little off the grid of the pixels, so that no pixel samples on the edge between two texels.
   *
   * @param {ReturnType<typeof kindOf>} kind
   * @param {Record<string, DataTexture>} textures
   * @param {{frameIndex: number, flipX?: number, flipY?: number, fade?: number, transparent?: boolean}} options
   */
  async function draw(kind, textures, {frameIndex, flipX = 0, flipY = 0, fade = 1, transparent = false}) {
    const sprites = keep(new FeatureSprites(kind, {capacity: 1, textures, transparent}));
    // every kind here has a size, a position and a frame index; a flip and a fade only those that draw a color
    const sprite = /** @type {QuadSizeApi & InstancePositionApi & TableFrameApi & Partial<FlipApi & FadeApi>} */ (
      /** @type {unknown} */ (spawnSprite(sprites))
    );
    sprite.setSize(WIDTH * 0.375, HEIGHT * 0.375);
    sprite.setPosition(0.0137, -0.017);
    sprite.frameIndex = frameIndex;
    if ('flipX' in sprite) sprite.flipX = flipX;
    if ('flipY' in sprite) sprite.flipY = flipY;
    if ('fade' in sprite) sprite.fade = fade;
    const scene = new Scene();
    scene.add(sprites);
    sprites.update();
    const camera = new OrthographicCamera(-4, 4, 4, -4, 0.1, 100);
    camera.position.z = 10;
    return renderToPixels(renderer, scene, camera, target);
  }

  // the share of the quad the strip draws; the leaf itself takes 0.35 of the untrimmed quad and 0.6 of the trimmed one
  const UNTRIMMED = /** @type {const} */ ([0.47, 0.54]);
  const TRIMMED = /** @type {const} */ ([0.77, 0.84]);
  const CASES = /** @type {const} */ ([
    ['upright', {frameIndex: 0}, UNTRIMMED],
    ['turned', {frameIndex: 1}, UNTRIMMED],
    ['trimmed', {frameIndex: 2}, TRIMMED],
    ['trimmed and flipped left for right', {frameIndex: 2, flipX: 1}, TRIMMED],
    ['trimmed and flipped top for bottom', {frameIndex: 2, flipY: 1}, TRIMMED],
    ['turned and flipped left for right', {frameIndex: 1, flipX: 1}, UNTRIMMED],
    ['turned, blended at a fade of 0.5', {frameIndex: 1, fade: 0.5, transparent: true}, UNTRIMMED],
    ['trimmed, blended at a fade of 0.5', {frameIndex: 2, fade: 0.5, transparent: true}, TRIMMED],
  ]);

  it('the cut changes no pixel: upright, turned, trimmed, flipped and blended', async () => {
    const {colorMap, frameTable, frameHulls} = leafSheet();
    for (const [what, options] of CASES) {
      const quad = await draw(QuadKind, {colorMap, frameTable}, options);
      const cut = await draw(CutKind, {colorMap, frameTable, frameHulls}, options);
      const {lit, differing} = diffPixels(quad, cut);
      expect(lit, `${what}: pixels of the leaf`).to.be.above(1000);
      expect(differing, `${what}: pixels that differ`).to.equal(0);
    }
  });

  it('it draws fewer pixels than the quad', async () => {
    const {frameTable, frameHulls} = leafSheet();
    for (const [what, options, [least, most]] of CASES) {
      const quad = countLit(await draw(PaintedQuadKind, {frameTable}, options));
      const cut = countLit(await draw(PaintedCutKind, {frameTable, frameHulls}, options));
      expect(quad, `${what}: pixels of the quad`).to.be.above(4000);
      expect(cut / quad, `${what}: the share of the quad the strip draws`).to.be.within(least, most);
    }
  });
});
