import {expect} from 'chai';
import {Display} from '@spearwolf/twopoint5d';
import {PerspectiveCamera, Scene, WebGPURenderer} from 'three/webgpu';
import {disposeDisplay, makeContainer, whenPageAnimates, whenReleased} from './helpers/fixtures.js';

describe('Display — the constructor that adopts a renderer', function () {
  /** @type {Display | undefined} */
  let display;
  /** @type {WebGPURenderer} */
  let renderer;

  beforeEach(() => {
    renderer = new WebGPURenderer();
    document.body.appendChild(renderer.domElement);
  });

  // this block cleans up whatever got as far as existing — including the case where the
  // constructor threw and no display ever took the renderer over
  afterEach(() => {
    if (display) {
      // Display.dispose() releases the renderer it was handed
      disposeDisplay(display);
    } else if (renderer) {
      renderer.dispose();
    }
    display = undefined;
    if (renderer && renderer.domElement.parentNode) {
      renderer.domElement.parentNode.removeChild(renderer.domElement);
    }
  });

  it('adopts the renderer and the canvas it brings', () => {
    display = new Display(renderer);

    expect(display.renderer, 'the renderer the display works with').to.equal(renderer);
    expect(display.canvas, 'the canvas the display works with').to.equal(renderer.domElement);
  });

  it('starts and renders a frame', async () => {
    display = new Display(renderer);

    await display.start();
    await display.nextFrame();

    expect(display.frameNo, 'frames rendered').to.be.greaterThan(0);
  });

  it('releases the renderer it was handed', async () => {
    display = new Display(renderer);

    // the constructor waits on renderer.init(); a dispose() dropped into that window would prove
    // something other than the name of this case
    await display.start();

    let disposeCalls = 0;
    /** @type {(value?: unknown) => void} */
    let markReleased;
    const released = new Promise((resolve) => {
      markReleased = resolve;
    });
    const realDispose = renderer.dispose.bind(renderer);
    renderer.dispose = async () => {
      disposeCalls++;
      await realDispose();
      markReleased();
    };

    display.dispose();
    // the display releases its renderer after dispose() has returned, once the GPU has run dry
    // and, under WebGPU, the page has drawn two more frames
    await released;

    expect(disposeCalls, 'calls to renderer.dispose()').to.equal(1);
  });

  it('the page keeps its animation frames when the display is disposed right after a render() while the canvas of the renderer stays in the document', async () => {
    display = new Display(renderer);
    await display.start();
    await display.nextFrame();

    // one piece of work outside the frame loop, right before dispose(): the page has not presented it yet
    renderer.render(new Scene(), new PerspectiveCamera());

    const released = whenReleased(renderer);
    display.dispose();
    await released;

    expect(await whenPageAnimates(), 'the animation frames of the page after the release').to.equal('frames');
  });

  it('refuses a renderer another display holds, and that display goes on drawing', async () => {
    display = new Display(renderer);
    await display.start();

    expect(() => new Display(renderer)).to.throw('belongs to another display');

    expect(display.isRunning, 'isRunning').to.be.true;
    await display.nextFrame();
  });

  it('refuses a renderer a display has released, right after dispose() and after the release', async () => {
    display = new Display(renderer);
    await display.start();

    const released = whenReleased(renderer);
    display.dispose();

    expect(() => new Display(renderer), 'right after dispose()').to.throw('has been released');

    await released;

    expect(() => new Display(renderer), 'after the release').to.throw('has been released');
  });

  it('refuses a renderer createRenderer answers a second time, and takes its container back out of the host', async () => {
    const host = makeContainer();
    const createRenderer = () => renderer;
    display = new Display(host, {createRenderer});
    await display.start();

    const released = whenReleased(renderer);
    display.dispose();
    await released;

    expect(() => new Display(host, {createRenderer})).to.throw('createRenderer answered has been released');
    expect(host.children.length, 'children of the host').to.equal(0);
    host.remove();
  });
});
