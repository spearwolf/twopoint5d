import {assert, expect} from 'chai';
import {Display, ParallaxProjection, Stage2D, StageRenderer} from '@spearwolf/twopoint5d';
import {Color, Mesh, MeshBasicMaterial, PlaneGeometry} from 'three/webgpu';
import {makeContainer, disposeDisplay, disposeKept, keep} from './helpers/fixtures.js';

/** @import {TextureNode} from 'three/webgpu' */

// `Texture.image` is `unknown` in the three.js typings; a render target texture carries its size there
/** @param {TextureNode} node */
const imageSize = (node) => {
  const image = /** @type {{width: number, height: number}} */ (node.value.image);
  return [image.width, image.height];
};

describe('StageRenderer — integration with Display', () => {
  /** @type {Display} */
  let display;
  /** @type {HTMLElement} */
  let host;

  afterEach(() => {
    disposeKept();
    disposeDisplay(display);
    if (host && host.parentNode) {
      host.parentNode.removeChild(host);
    }
  });

  it('auto-drives updateFrame + renderTo when attached to Display', async () => {
    host = makeContainer({width: 400, height: 240});
    display = new Display(host);
    const geom = keep(new PlaneGeometry(50, 50));
    const mat = keep(new MeshBasicMaterial({color: new Color('#ff8800')}));
    const stage = keep(new Stage2D(new ParallaxProjection('xy|bottom-left', {fit: 'contain', width: 400})));
    const sr = keep(new StageRenderer(display));
    sr.setClearColor(new Color('#102030'), 1);
    sr.add(stage);

    stage.scene.add(new Mesh(geom, mat));

    let updateCount = 0;
    let renderToCount = 0;
    const origUpdate = stage.updateFrame.bind(stage);
    const origRender = stage.renderTo.bind(stage);
    stage.updateFrame = (...a) => {
      updateCount += 1;
      return origUpdate(...a);
    };
    stage.renderTo = (...a) => {
      renderToCount += 1;
      return origRender(...a);
    };

    await display.start();
    await display.nextFrame();
    await display.nextFrame();

    expect(updateCount).to.be.greaterThan(0);
    expect(renderToCount).to.be.greaterThan(0);
    expect(stage.width).to.be.greaterThan(0);
    expect(stage.height).to.be.greaterThan(0);
  });

  it('renders multiple stages in renderOrder additively (no per-stage clear)', async () => {
    host = makeContainer({width: 320, height: 200});
    display = new Display(host);

    const sr = keep(new StageRenderer(display));
    sr.setClearColor(new Color('#000000'), 1);

    /** @type {string[]} */
    const order = [];
    const stub = (/** @type {string} */ name) => ({
      name,
      resize() {},
      updateFrame() {},
      renderTo() {
        order.push(name);
      },
    });

    sr.add(stub('background')).add(stub('world')).add(stub('ui'));
    sr.renderOrder = 'background,world,ui';

    await display.start();
    await display.nextFrame();
    // wait one more frame to ensure stages were rendered at least once
    await display.nextFrame();

    // order should contain at least one full sequence
    const i = order.indexOf('background');
    expect(i).to.be.greaterThan(-1);
    expect(order[i + 1]).to.equal('world');
    expect(order[i + 2]).to.equal('ui');
  });

  it('nested StageRenderer: parent renders child stages through child.renderTo', async () => {
    host = makeContainer({width: 320, height: 200});
    display = new Display(host);

    // kept after the child it holds, so that the parent lets go first
    const parent = new StageRenderer(display);
    const child = keep(new StageRenderer(parent));
    keep(parent);

    let innerWidth = -1;
    let innerRenders = 0;
    const inner = {
      name: 'inner',
      /** @param {number} w */
      resize(w) {
        innerWidth = w;
      },
      updateFrame() {},
      renderTo() {
        innerRenders += 1;
      },
    };
    child.add(inner);

    await display.start();
    await display.nextFrame();
    await display.nextFrame();

    expect(innerWidth, 'the width the stage under the child renderer gets').to.be.greaterThan(0);
    expect(innerRenders, 'the renders of the stage under the child renderer').to.be.greaterThan(0);
  });

  it('detach() unhooks from the Display frame loop', async () => {
    host = makeContainer({width: 200, height: 200});
    display = new Display(host);
    const sr = keep(new StageRenderer(display));

    let renders = 0;
    sr.add({
      name: 's',
      resize() {},
      updateFrame() {},
      renderTo() {
        renders += 1;
      },
    });

    await display.start();
    await display.nextFrame();
    const beforeDetach = renders;
    sr.detach();
    await display.nextFrame();
    await display.nextFrame();

    // detached: no further renders driven by the display
    expect(renders).to.equal(beforeDetach);
  });

  it('sizes its pass target in device pixels, before and after a resize', async () => {
    host = makeContainer({width: 320, height: 200});
    display = new Display(host);
    await display.start();

    const {renderer} = display;
    assert.exists(renderer, 'the renderer of the display after start()');
    // the ratio of the renderer is not the one that counts: the targets take the one of resize()
    renderer.setPixelRatio(1);

    const sr = keep(new StageRenderer());
    sr.resize(100, 50, 2);

    const passNode = /** @type {TextureNode} */ (sr.asPassNode(renderer));
    expect(imageSize(passNode)).to.deep.equal([200, 100]);

    sr.resize(300, 150, 2);
    expect(imageSize(passNode)).to.deep.equal([600, 300]);
  });
});
