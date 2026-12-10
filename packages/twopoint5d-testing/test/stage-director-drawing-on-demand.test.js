import {assert, expect} from 'chai';
import {Display, StageDirector, crossfade} from '@spearwolf/twopoint5d';
import {Color} from 'three/webgpu';
import {
  diffPixels,
  disposeDisplay,
  disposeKept,
  isNearColor,
  makeContainer,
  makeFilledStage,
  pageScreenshot,
  valueAt,
} from './helpers/fixtures.js';

const WIDTH = 320;
const HEIGHT = 200;

// in the bytes of a screenshot: the clear color of the director and the colors of the squares
const BACKDROP = [16, 32, 48];
const OTHER_BACKDROP = [96, 64, 32];
const RED = [255, 0, 0];
const GREEN = [0, 255, 0];
const BLUE = [0, 0, 255];
const css = (/** @type {number[]} */ [r, g, b]) => `rgb(${r}, ${g}, ${b})`;

// a screenshot goes through the color management of the browser and a PNG
const TOLERANCE = 6;

// the middle of the picture, where the base square stands, and a point only the shifted square of
// the top layer covers
/** @type {[number, number]} */
const MIDDLE = [WIDTH >> 1, HEIGHT >> 1];
/** @type {[number, number]} */
const TOP_ONLY = [220, HEIGHT >> 1];
/** @type {[number, number]} */
const CORNER = [8, 8];

/**
 * A `StageDirector` that draws on demand holds the picture of one that draws every frame. Both
 * are driven through the same steps, once each, and the screenshots of the page — the picture the
 * compositor shows — are compared, under every launcher.
 */
describe('StageDirector — drawing on demand shows the picture of a director that draws every frame', function () {
  /** @type {Display} */
  let display;
  /** @type {HTMLElement} */
  let host;
  /** @type {StageDirector | undefined} */
  let director;

  afterEach(() => {
    director?.dispose();
    director = undefined;
    disposeKept();
    disposeDisplay(display);
    host?.remove();
  });

  /**
   * Lets `count` frames of the display pass.
   *
   * @param {number} count
   */
  async function passFrames(count) {
    for (let i = 0; i < count; i++) await display.nextFrame();
  }

  /**
   * A started display with a director on it, whose stack is `base` — a red square in the middle —
   * and, with `withTop`, `top` — a green square shifted to the right. It returns once the director
   * has drawn for the size of the display and the draws stand still.
   *
   * @param {import('@spearwolf/twopoint5d').StageDirectorOptions} options
   * @param {{withTop?: boolean}} [layers]
   */
  async function makeDirector(options, {withTop = false} = {}) {
    host = makeContainer({width: WIDTH, height: HEIGHT});
    display = new Display(host);
    director = new StageDirector(display, options).setClearColor(new Color(css(BACKDROP)), 1);
    const base = makeFilledStage('base', css(RED));
    const top = makeFilledStage('top', css(GREEN), {rect: {x: 40, y: 0, width: 64, height: 64}});
    director.setStack(withTop ? [base.stage, top.stage] : [base.stage]);
    await display.start();
    let draws;
    do {
      draws = director.frames.draws;
      await passFrames(10);
    } while (director.frames.draws !== draws);
    return {director, base, top};
  }

  /** What the page shows where the display is. */
  async function shown() {
    const {clientWidth: width, clientHeight: height} = host;
    const image = await pageScreenshot({x: 0, y: 0, width, height});
    expect([image.width, image.height], 'a screenshot of one pixel per CSS pixel').to.deep.equal([width, height]);
    return image;
  }

  const at = (/** @type {ImageData} */ image, /** @type {[number, number]} */ [x, y]) => {
    const i = (y * image.width + x) * 4;
    return [valueAt(image.data, i), valueAt(image.data, i + 1), valueAt(image.data, i + 2)];
  };

  const expectColor = (/** @type {number[]} */ rgb, /** @type {number[]} */ expected, /** @type {string} */ what) => {
    expect(isNearColor(rgb, expected, TOLERANCE), `${what}: ${css(rgb)}, expected ${css(expected)}`).to.equal(true);
  };

  /**
   * The picture after `scenario` under `drawing`: the scenario changes the director and hands back
   * what it needs the frames to pass for. Under on-demand drawing the draws after the settled
   * frames are returned beside it.
   *
   * @param {'continuous' | 'on-demand'} drawing
   * @param {{withTop?: boolean}} layers
   * @param {(parts: Awaited<ReturnType<typeof makeDirector>>) => Promise<void> | void} scenario
   */
  async function pictureOf(drawing, layers, scenario) {
    const parts = await makeDirector({drawing}, layers);
    await scenario(parts);
    await passFrames(10);
    const draws = parts.director.frames.draws;
    await passFrames(30);
    const image = await shown();
    const drawsAfter = parts.director.frames.draws;
    // the stack and the director go before the next picture is made
    assert.exists(director, 'the director of this picture');
    director.dispose();
    director = undefined;
    disposeKept();
    disposeDisplay(display);
    host.remove();
    return {image, drawsAfterSettling: drawsAfter - draws, drawing};
  }

  /**
   * The picture of both ways of drawing, which must be the same; the on-demand one stood still.
   *
   * @param {Parameters<typeof pictureOf>[1]} layers
   * @param {Parameters<typeof pictureOf>[2]} scenario
   */
  async function bothPictures(layers, scenario) {
    const continuous = await pictureOf('continuous', layers, scenario);
    const onDemand = await pictureOf('on-demand', layers, scenario);
    expect(onDemand.drawsAfterSettling, 'frames that drew nothing, once the picture was settled').to.equal(0);
    expect(diffPixels(onDemand.image.data, continuous.image.data, TOLERANCE).differing, 'pixels that differ').to.equal(0);
    return onDemand.image;
  }

  it('a director that stands still draws nothing after its first frame', async () => {
    const {director: d} = await makeDirector({drawing: 'on-demand'});
    expect(d.drawing).to.equal('on-demand');
    const draws = d.frames.draws;
    const framesBefore = d.frames.frames;

    await passFrames(40);

    expect(d.frames.frames - framesBefore, 'the frame loop ran on').to.be.at.least(40);
    expect(d.frames.draws, 'and none of its frames drew').to.equal(draws);
    expect(draws, 'after the one frame it drew for its size').to.equal(1);
    const image = await shown();
    expectColor(at(image, MIDDLE), RED, 'the square');
    expectColor(at(image, CORNER), BACKDROP, 'the backdrop');
  });

  describe('after a change of the stack the canvas equals a director that draws every frame', () => {
    it('show()', async () => {
      const image = await bothPictures({}, ({director: d, top}) => {
        d.show(top.stage);
      });
      expectColor(at(image, TOP_ONLY), GREEN, 'the shown layer');
      expectColor(at(image, MIDDLE), RED, 'the base layer below');
    });

    it('setClearColor()', async () => {
      const image = await bothPictures({}, ({director: d}) => {
        d.setClearColor(new Color(css(OTHER_BACKDROP)), 1);
      });
      expectColor(at(image, CORNER), OTHER_BACKDROP, 'the backdrop');
      expectColor(at(image, MIDDLE), RED, 'the square');
    });

    it('freeze()', async () => {
      const image = await bothPictures({withTop: true}, async ({director: d, top}) => {
        await passFrames(5);
        d.freeze(top.stage);
        await passFrames(5);
        // a frozen layer shows its picture from memory, whatever happens to its material
        assert.exists(top.material, 'the material of the top square');
        top.material.color.set(css(BLUE));
        d.frames.invalidate();
      });
      expectColor(at(image, TOP_ONLY), GREEN, 'the frozen layer');
      expectColor(at(image, MIDDLE), RED, 'the layer that runs');
    });
  });

  it('a transition draws its end frame', async () => {
    const alone = await pictureOf('continuous', {}, async ({director: d, top}) => {
      d.setStack([top.stage]);
    });
    const onDemand = await pictureOf('on-demand', {}, async ({director: d, base, top}) => {
      const transition = d.replace(base.stage, top.stage, {effect: crossfade(), duration: 0.2});
      await transition.finished;
      await passFrames(3);
    });

    expect(onDemand.drawsAfterSettling, 'frames that drew nothing, once the picture was settled').to.equal(0);
    expectColor(at(onDemand.image, TOP_ONLY), GREEN, 'the target layer');
    expectColor(at(onDemand.image, MIDDLE), BACKDROP, 'nothing of the layer that went');
    expect(diffPixels(onDemand.image.data, alone.image.data, TOLERANCE).differing, 'pixels that differ').to.equal(0);
  });

  it('a resize shows the picture again without a report', async () => {
    const image = await bothPictures({}, async () => {
      host.style.width = `${WIDTH + 80}px`;
      await passFrames(10);
      expect(display.width, 'the display took the new size').to.equal(WIDTH + 80);
    });
    expect(image.width).to.equal(WIDTH + 80);
    expectColor(at(image, [(WIDTH + 80) >> 1, HEIGHT >> 1]), RED, 'the square');
    expectColor(at(image, CORNER), BACKDROP, 'the backdrop');
  });

  it('verify mode warns when a layer changed without a report', async () => {
    const {director: d, base} = await makeDirector({drawing: 'on-demand', verify: true});
    /** @type {unknown[][]} */
    const warnings = [];
    const warn = console.warn;
    console.warn = (...args) => {
      warnings.push(args);
    };
    const expected =
      'StageDirector: on-demand drawing skipped a frame although layer "base" changed; report it from a frame step or call invalidate()';
    try {
      // a drawn frame took its reference; the change below is nobody's report
      assert.exists(base.material, 'the material of the base square');
      base.material.color.set(css(BLUE));
      // the read-back is asynchronous: frames, a bounded number of them
      for (let i = 0; i < 300 && !warnings.some(([text]) => text === expected); i++) await passFrames(1);

      expect(warnings.map(([text]) => text)).to.include(expected);
      expect(
        warnings.filter(([text]) => text === expected),
        'once per layer',
      ).to.have.length(1);
      expect(d.frames.draws, 'the frame it warned about was not drawn').to.equal(1);
    } finally {
      console.warn = warn;
    }
  });
});
