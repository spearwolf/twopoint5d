/** @import {SpriteFieldPlace} from '@spearwolf/twopoint5d' */
/** @import {WebGPURenderer} from 'three/webgpu' */
import {
  BillboardPlacement,
  defineSprite,
  Display,
  Dissolve,
  FieldSquares,
  InstancePosition,
  Map2D,
  Map2DTileRenderer,
  QuadBase,
  QuadSize,
  RectangularVisibilityArea,
  SpriteField,
} from '@spearwolf/twopoint5d';
import {assert, expect} from 'chai';
import {OrthographicCamera, RenderTarget, Scene} from 'three/webgpu';
import {
  countLit,
  diffPixels,
  disposeDisplay,
  disposeKept,
  isLitAt,
  keep,
  makeContainer,
  readTargetPixels,
} from './helpers/fixtures.js';

// 160 world units across 128 pixels, the view of the camera and the rectangle of the map alike
const TARGET_SIZE = 128;
const VIEW = 160;
const SQUARE = 20;
// standing frames the planting of every square of the view may take under the real clock
const MAX_FRAMES = 120;

// a billboard faces the camera, so one seen from straight above lies flat in the picture; a quad of
// 6 × 6 reaches 4.3 units from its foot, which the extent of 5 covers
const Billboard = defineSprite({base: QuadBase, features: [InstancePosition, BillboardPlacement, QuadSize, Dissolve]});

/**
 * A 2 × 2 lattice in each square of 20, `offset` units in from its corner.
 *
 * @param {number} offset
 * @returns {(col: number, row: number) => SpriteFieldPlace[]}
 */
const latticeAt = (offset) => (col, row) => [
  {x: SQUARE * col + offset, y: 0, z: SQUARE * row + offset},
  {x: SQUARE * col + offset + 10, y: 0, z: SQUARE * row + offset},
  {x: SQUARE * col + offset, y: 0, z: SQUARE * row + offset + 10},
  {x: SQUARE * col + offset + 10, y: 0, z: SQUARE * row + offset + 10},
];

/**
 * How many pixels of the square `[x0, x0 + size) × [y0, y0 + size)` of a read-back target are lit.
 *
 * @param {Uint8Array} pixels
 * @param {number} x0
 * @param {number} y0
 * @param {number} size
 */
function countLitIn(pixels, x0, y0, size) {
  let lit = 0;
  for (let y = y0; y < y0 + size; y++) {
    for (let x = x0; x < x0 + size; x++) if (isLitAt(pixels, (y * TARGET_SIZE + x) * 4)) lit++;
  }
  return lit;
}

describe('fields — an endless field through FieldSquares', function () {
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
   * A field of billboards of 6 × 6 over a map of squares of 20 around the camera, planted by
   * `FieldSquares` under its own budget, and a camera straight above the map's center looking down.
   *
   * @param {(col: number, row: number) => SpriteFieldPlace[]} places
   * @param {{growIn?: number}} [options]
   */
  function makeFlight(places, options = {}) {
    const field = keep(new SpriteField(Billboard, {chunkSize: SQUARE, extent: 5, alphaTest: 0.5}));
    const squares = keep(new FieldSquares(field, places, {...options, init: (billboard) => billboard.setSize(6, 6)}));
    const map = keep(new Map2D());
    map.tileWidth = map.tileHeight = SQUARE;
    map.visibilitor = new RectangularVisibilityArea(VIEW, VIEW);
    map.addTileRenderer(new Map2DTileRenderer(squares));
    const scene = new Scene();
    scene.add(field);
    // high above: a billboard turns to the camera's position, and from 1000 up one at the rim of the
    // view tilts by 6° and shows as large as one in the middle
    const camera = new OrthographicCamera(-VIEW / 2, VIEW / 2, VIEW / 2, -VIEW / 2, 900, 1100);
    camera.position.y = 1000;
    camera.rotation.x = -Math.PI / 2;

    /**
     * One frame at `x`: the map around it, the budget, the field.
     *
     * @param {number} x
     * @param {number} [seconds]
     */
    const frame = (x, seconds = 1 / 60) => {
      map.centerX = x;
      map.update();
      squares.budget.update(seconds);
      field.update();
    };

    /**
     * Frames standing at `x` until every square the map holds is planted, at most {@link MAX_FRAMES}.
     *
     * @param {number} x
     * @param {number} [seconds]
     */
    const settle = (x, seconds = 1 / 60) => {
      for (let i = 0; i < MAX_FRAMES; i++) {
        frame(x, seconds);
        if (field.chunks.length === map.tileStreamer.tiles.length) return;
      }
      expect.fail(`the ${map.tileStreamer.tiles.length} squares around ${x} were not planted within ${MAX_FRAMES} frames`);
    };

    /**
     * The picture of the camera above `x` on an opaque black background, and the draw calls of that
     * render, read before the frame loop of the display renders again.
     *
     * @param {number} x
     */
    const picture = async (x) => {
      let drawCalls = 0;
      camera.position.x = x;
      camera.updateMatrixWorld();
      renderer.setClearColor(0x000000, 1);
      renderer.setRenderTarget(target);
      try {
        renderer.info.reset();
        renderer.render(scene, camera);
        drawCalls = renderer.info.render.drawCalls;
      } finally {
        renderer.setRenderTarget(null);
      }
      return {pixels: await readTargetPixels(renderer, target), drawCalls};
    };

    return {field, squares, map, frame, settle, picture};
  }

  it('an endless field stands all around the camera after 10 km and comes back the same', async function () {
    const {field, frame, settle, picture} = makeFlight(latticeAt(5));
    const half = TARGET_SIZE / 2;
    /** @type {[number, number][]} */
    const quadrants = [
      [0, 0],
      [half, 0],
      [0, half],
      [half, half],
    ];
    /** @param {Uint8Array} pixels @param {number} x */
    const expectQuadrantsLit = (pixels, x) => {
      for (const [x0, y0] of quadrants) {
        expect(countLitIn(pixels, x0, y0, half), `the quadrant at ${x0}, ${y0} of the picture at ${x}`).to.be.above(0);
      }
    };

    settle(0);
    const {pixels: first} = await picture(0);
    expectQuadrantsLit(first, 0);

    for (let n = 1; n <= 500; n++) frame(20 * n);
    settle(10_000);
    const {pixels: far, drawCalls} = await picture(10_000);
    expectQuadrantsLit(far, 10_000);
    expect(drawCalls, 'the draw calls of one render, one per chunk').to.equal(field.chunks.length);

    for (let n = 499; n >= 0; n--) frame(20 * n);
    settle(0);
    const {pixels: back} = await picture(0);
    expect(diffPixels(first, back).differing, 'the pixels that differ from the first picture at 0').to.equal(0);
  });

  it('a replant dissolves out and in', async function () {
    const {squares, frame, settle, picture} = makeFlight(latticeAt(5), {growIn: 0.5});
    settle(0, 0.1);
    // every object planted, and grown in from its last plant on
    for (let i = 0; i < 8; i++) frame(0, 0.1);
    const {pixels: grown} = await picture(0);
    const lit0 = countLit(grown);
    expect(lit0, 'the lit pixels of the field grown in').to.be.above(0);

    squares.replant(latticeAt(0), {seconds: 2, from: {x: 0, z: 0}});
    frame(0, 0.5);
    const {pixels: swapping} = await picture(0);
    const lit = countLit(swapping);
    expect(lit, 'the lit pixels half a second into the replant').to.be.above(0).and.below(lit0);
    // the middle 32 × 32 pixels — 40 × 40 units around the point the field dissolves out from — and
    // the rim of 16 pixels, both a whole number of lattice cells across
    const middle = countLitIn(swapping, 48, 48, 32) / (32 * 32);
    const rim = (lit - countLitIn(swapping, 16, 16, 96)) / (TARGET_SIZE * TARGET_SIZE - 96 * 96);
    expect(middle, 'the share of lit pixels in the middle against the rim').to.be.below(rim);

    for (let i = 0; i < 4; i++) frame(0, 0.5);
    settle(0, 0.1);
    for (let i = 0; i < 8; i++) frame(0, 0.1);
    const {pixels: replanted} = await picture(0);
    expect(countLit(replanted), 'the lit pixels of the new field grown in').to.be.within(0.9 * lit0, 1.1 * lit0);
    expect(diffPixels(grown, replanted).differing, 'the pixels the new places change').to.be.above(0);
  });
});
