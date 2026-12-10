import {on} from '@spearwolf/eventize';
import {assert, expect} from 'chai';
import {Display, OnDisplayDispose} from '@spearwolf/twopoint5d';
import {PerspectiveCamera, Scene, WebGPURenderer} from 'three/webgpu';
import {disposeDisplay, makeContainer, whenPageAnimates, whenRejectionsReported, whenReleased} from './helpers/fixtures.js';

/**
 * The backend of a renderer, read only now: three can fall back to the WebGL backend during
 * the init and swap the backend then. The three.js typings leave device and gl off the backend.
 *
 * @param {WebGPURenderer} renderer
 */
function backendOf(renderer) {
  return /** @type {{isWebGPUBackend?: boolean, isWebGLBackend?: boolean, device?: {lost: Promise<{reason: string}>}, gl?: WebGL2RenderingContext}} */ (
    renderer.backend
  );
}

/**
 * Fails unless the backend of the display still draws: a WebGL context that is not lost, or a
 * WebGPU device that delivers a frame before it reports itself lost.
 *
 * @param {Display} display
 */
async function expectLiveBackend(display) {
  assert.exists(display.renderer, 'the renderer of the display');
  const backend = backendOf(display.renderer);
  if (backend.isWebGPUBackend) {
    assert.exists(backend.device, 'the device of the WebGPU backend');
    const outcome = await Promise.race([backend.device.lost.then(() => 'lost'), display.nextFrame().then(() => 'frame')]);
    expect(outcome, 'the device of the second display').to.equal('frame');
  } else {
    assert.exists(backend.gl, 'the context of the WebGL backend');
    expect(backend.gl.isContextLost(), 'the context of the second display').to.equal(false);
  }
}

describe('Display — the contract after dispose()', function () {
  /** @type {Display | undefined} */
  let display;
  /** @type {Display | undefined} */
  let previous;
  /** @type {HTMLElement | undefined} */
  let host;

  // every test disposes in its own body; the teardown only has to catch the ones that did not get
  // that far, and it must not call start() — that is one of the calls a disposed display refuses
  afterEach(() => {
    disposeDisplay(previous);
    previous = undefined;
    disposeDisplay(display);
    display = undefined;
    if (host && host.parentNode) {
      host.parentNode.removeChild(host);
    }
    host = undefined;
  });

  // The cases follow the dispose test pattern of packages/twopoint5d/docs/resource-lifecycle.md
  // (§7), one describe() for each of its assertions (a) to (d). Assertion (e) — "leaks no signals
  // and no effects" — has no subject: Display creates neither, and its events run through eventize,
  // whose teardown the case of (d) covers. Assertion (f) — "gives every slot it took back" — has no
  // subject either: a Display takes no slot from a pool and no tile from a factory.

  describe('(a) releases what it built itself', function () {
    describe('the container', function () {
      // the container the display built comes out of the host again

      it('takes the container it built out of the host', () => {
        host = makeContainer();
        display = new Display(host);

        expect(host.children.length, 'the host while the display is alive').to.equal(1);

        display.dispose();

        expect(host.children.length, 'the host after dispose()').to.equal(0);
      });
    });

    describe('the renderer', function () {
      // when renderer.dispose() runs: after an init that dispose() landed in, not at all after a failed
      // one — whose webglcontextlost listener comes off the canvas all the same —, only once the queue has
      // run dry, and late enough that the page keeps its animation frames, for a display in a host element
      // and one on a canvas that was handed in (the case of an adopted renderer lives in
      // display-adopt-renderer.test.js)

      it('releases the renderer once an init that dispose() landed in is through', async () => {
        host = makeContainer();
        display = new Display(host);

        const renderer = display.renderer;
        assert.exists(renderer, 'the renderer of the new display');
        // three always initializes asynchronously, so the init has not finished at this point
        expect(renderer.hasInitialized(), 'the init is still running').to.equal(false);

        let initializedAtRelease;
        /** @type {(value?: unknown) => void} */
        let markReleased;
        const released = new Promise((resolve) => {
          markReleased = resolve;
        });
        const realDispose = renderer.dispose.bind(renderer);
        renderer.dispose = async () => {
          initializedAtRelease = renderer.hasInitialized();
          await realDispose();
          markReleased();
        };

        display.dispose();
        // a renderer that is never released leaves this promise open and runs into the timeout of
        // this suite
        await released;

        expect(initializedAtRelease, 'renderer.dispose() ran after the init').to.equal(true);

        const backend = backendOf(renderer);
        if (backend.isWebGPUBackend) {
          assert.exists(backend.device, 'the device of the WebGPU backend');
          const info = await backend.device.lost;
          expect(info.reason, 'the reason the device was lost').to.equal('destroyed');
        } else {
          expect(backend.isWebGLBackend, 'the backend is WebGL when it is not WebGPU').to.equal(true);
          // the release gives the context up through WEBGL_lose_context.loseContext() right after
          // renderer.dispose() resolves, after this test resumes; a task later it has run
          await new Promise((resolve) => setTimeout(resolve, 0));
          assert.exists(backend.gl, 'the context of the WebGL backend');
          expect(backend.gl.isContextLost(), 'the context is lost').to.equal(true);
        }
      });

      it('lets no rejection escape when the init that dispose() landed in fails', async () => {
        const initFailure = new Error('the init of this renderer fails on purpose');

        /** @type {Promise<WebGPURenderer> | undefined} */
        let initPromise;
        /** @type {((reason?: unknown) => void) | undefined} */
        let failInit;

        host = makeContainer();
        display = new Display(host, {
          createRenderer: (params) => {
            const renderer = new WebGPURenderer({...params});
            // three hands out one init promise for every call, and renderer.dispose() asks for it
            // again through setAnimationLoop(null); the wrapper has to do the same, or this case
            // proves something other than its name
            renderer.init = () =>
              (initPromise ??= new Promise((_, reject) => {
                failInit = reject;
              }));
            return renderer;
          },
        });

        /** @type {unknown[]} */
        const escaped = [];
        /** @param {PromiseRejectionEvent} event */
        const onUnhandledRejection = (event) => {
          if (event.reason !== initFailure) return;
          escaped.push(event.reason);
          // an escaped rejection is what this case reports; left alone it would fail the whole suite
          event.preventDefault();
        };
        window.addEventListener('unhandledrejection', onUnhandledRejection);

        try {
          display.dispose();
          assert.exists(failInit, 'the reject of the init, which renderer.init() takes when it runs');
          failInit(initFailure);
          assert.exists(initPromise, 'the promise renderer.init() handed out');
          await initPromise.catch(() => {});
          // the failure settles in microtasks — the release of a failed init awaits nothing else — so a
          // rejection it left unhandled is reported before the control
          await whenRejectionsReported();
        } finally {
          window.removeEventListener('unhandledrejection', onUnhandledRejection);
        }

        expect(escaped, 'rejections of the failed init that nobody handled').to.have.length(0);
      });

      it('takes the webglcontextlost listener of a failed WebGL init off the canvas', async () => {
        const initFailure = new Error('the init of this renderer fails on purpose');

        host = makeContainer();
        display = new Display(host, {
          createRenderer: (params) => {
            const renderer = new WebGPURenderer({...params, forceWebGL: true});
            const {backend} = renderer;
            const realInit = backend.init.bind(backend);
            // the real init runs first and puts the listener of three on the canvas; what fails after
            // it stands for a WebGLState that cannot be built
            backend.init = async (...args) => {
              await realInit(...args);
              throw initFailure;
            };
            return renderer;
          },
        });
        const canvas = display.canvas;

        await new Promise((resolve) => {
          assert.exists(display, 'the display of the test');
          display.onError(resolve);
        });
        display.dispose();
        // the release runs after dispose() has returned
        await new Promise((resolve) => setTimeout(resolve, 0));

        const event = new Event('webglcontextlost', {cancelable: true});
        canvas.dispatchEvent(event);

        // the handler of three prevents the default of every loss it hears about
        expect(event.defaultPrevented, 'a loss that a listener of three has heard about').to.equal(false);
      });

      it('releases the renderer only after the GPU has run the work submitted to it', async function () {
        host = makeContainer();
        display = new Display(host);
        await display.start();
        await display.nextFrame();

        // the WebGL2 backend has no queue to wait for
        if (!display.isWebGPUBackend) this.skip();

        const renderer = display.renderer;
        assert.exists(renderer, 'the renderer of the started display');
        // one piece of real work on the queue, submitted right before the release
        renderer.render(new Scene(), new PerspectiveCamera());

        /** @type {string[]} */
        const steps = [];

        // the three.js typings leave the device off WebGPUBackend
        const {device} = /** @type {{device?: {queue: {onSubmittedWorkDone(): Promise<unknown>}}}} */ (renderer.backend);
        assert.exists(device, 'the device of the WebGPU backend');
        const {queue} = device;
        const realOnSubmittedWorkDone = queue.onSubmittedWorkDone.bind(queue);
        queue.onSubmittedWorkDone = () => {
          steps.push('queue asked');
          return realOnSubmittedWorkDone().then((value) => {
            steps.push('queue drained');
            return value;
          });
        };

        /** @type {(value?: unknown) => void} */
        let markReleased;
        const released = new Promise((resolve) => {
          markReleased = resolve;
        });
        const realDispose = renderer.dispose.bind(renderer);
        renderer.dispose = async () => {
          steps.push('renderer.dispose()');
          await realDispose();
          markReleased();
        };

        display.dispose();
        await released;

        expect(steps).to.deep.equal(['queue asked', 'queue drained', 'renderer.dispose()']);
      });

      it('the page keeps its animation frames when a display built in a host element is disposed right after a render()', async () => {
        host = makeContainer();
        display = new Display(host);
        await display.start();
        await display.nextFrame();

        // one piece of work outside the frame loop, right before dispose(): the page has not presented it yet
        assert.exists(display.renderer, 'the renderer of the started display');
        display.renderer.render(new Scene(), new PerspectiveCamera());

        const released = whenReleased(display.renderer);
        display.dispose();
        await released;

        expect(await whenPageAnimates(), 'the animation frames of the page after the release').to.equal('frames');
      });

      it('the page keeps its animation frames when a display on a canvas that was handed in is disposed right after a render()', async () => {
        host = makeContainer();
        const canvas = document.createElement('canvas');
        host.appendChild(canvas);
        display = new Display(canvas);
        await display.start();
        await display.nextFrame();

        // one piece of work outside the frame loop, right before dispose(): the page has not presented it yet
        assert.exists(display.renderer, 'the renderer of the started display');
        display.renderer.render(new Scene(), new PerspectiveCamera());

        const released = whenReleased(display.renderer);
        display.dispose();
        await released;

        expect(await whenPageAnimates(), 'the animation frames of the page after the release').to.equal('frames');
      });
    });

    describe('the canvas that was handed in, for the display after it', function () {
      // the canvas is the caller's and carries the next display after the release, and what the backend
      // reports afterwards: a destroyed device or a lost WebGL context

      it('a canvas that was handed in carries a second display built while the first one is being released', async () => {
        host = makeContainer();
        const canvas = document.createElement('canvas');
        host.appendChild(canvas);

        previous = new Display(canvas);
        await previous.start();
        await previous.nextFrame();

        assert.exists(previous.renderer, 'the renderer of the first display');
        const released = whenReleased(previous.renderer);
        previous.dispose();

        display = new Display(canvas);
        await display.start();
        await released;
        await display.nextFrame();

        await expectLiveBackend(display);
      });

      it('a canvas that was handed in carries a second display built after the first one has been released', async () => {
        host = makeContainer();
        const canvas = document.createElement('canvas');
        host.appendChild(canvas);

        previous = new Display(canvas);
        await previous.start();
        await previous.nextFrame();

        // the three.js typings leave gl off the backend
        assert.exists(previous.renderer, 'the renderer of the first display');
        const gl = previous.isWebGLBackend
          ? /** @type {{gl?: WebGL2RenderingContext}} */ (previous.renderer.backend).gl
          : undefined;

        const released = whenReleased(previous.renderer);
        previous.dispose();
        await released;
        // the release settles a few microtasks after renderer.dispose(); a task later it is through,
        // and the canvas waits for a display of its own. Under WebGL only the display built now can
        // bring the context back; under WebGPU there is nothing to restore, and the case checks that
        // the second display draws
        await new Promise((resolve) => setTimeout(resolve, 0));
        if (gl) expect(gl.isContextLost(), 'the context the second display has to bring back').to.equal(true);

        display = new Display(canvas);
        await display.start();
        await display.nextFrame();

        await expectLiveBackend(display);
      });

      it('a canvas that was handed in carries a second display when dispose() lands in the init of the first one', async () => {
        host = makeContainer();
        const canvas = document.createElement('canvas');
        host.appendChild(canvas);

        // a mount, an unmount and a mount again in one tick, as React StrictMode does it
        previous = new Display(canvas);
        assert.exists(previous.renderer, 'the renderer of the first display');
        const released = whenReleased(previous.renderer);
        previous.dispose();

        display = new Display(canvas);
        await display.start();
        await released;
        await display.nextFrame();

        await expectLiveBackend(display);
      });

      it('a WebGL context that does not come back holds the next display on its canvas up for a bounded time', async function () {
        host = makeContainer();
        const canvas = document.createElement('canvas');
        host.appendChild(canvas);

        previous = new Display(canvas);
        await previous.start();

        // only a WebGL context is lost on release and has to be restored
        if (!previous.isWebGLBackend) this.skip();

        // the three.js typings leave gl off the backend
        assert.exists(previous.renderer, 'the renderer of the first display');
        const {gl} = /** @type {{gl?: WebGL2RenderingContext}} */ (previous.renderer.backend);
        assert.exists(gl, 'the context of the WebGL backend');
        // the browser keeps the context lost: restoreContext() on this extension object does nothing
        const loseContext = gl.getExtension('WEBGL_lose_context');
        assert.exists(loseContext, 'the extension WEBGL_lose_context');
        loseContext.restoreContext = () => {};

        /** @type {string[]} */
        const warnings = [];
        const realWarn = console.warn;
        console.warn = (...args) => {
          warnings.push(args.map(String).join(' '));
        };

        try {
          previous.dispose();
          display = new Display(canvas);
          // either is an outcome: the second display starts on a lost context, and what counts is
          // that start() comes back at all — without a bound this case runs into the suite timeout
          await display.start().then(
            () => 'resolved',
            () => 'rejected',
          );
        } finally {
          console.warn = realWarn;
        }

        expect(
          warnings.some((w) => w.includes('new Display()')),
          'a warning names the display that waited',
        ).to.equal(true);
      });

      it('a WebGL context that did not come back in time gets another restore from the next display on its canvas', async function () {
        host = makeContainer();
        const canvas = document.createElement('canvas');
        host.appendChild(canvas);

        previous = new Display(canvas);
        await previous.start();

        // only a WebGL context is lost on release and has to be restored
        if (!previous.isWebGLBackend) this.skip();

        // the three.js typings leave gl off the backend
        assert.exists(previous.renderer, 'the renderer of the first display');
        const {gl} = /** @type {{gl?: WebGL2RenderingContext}} */ (previous.renderer.backend);
        assert.exists(gl, 'the context of the WebGL backend');
        // the same object for as long as the context lives, and the one the release keeps
        // restoreContext is optional here: the test deletes the stub it puts on the object
        /** @type {{restoreContext?: () => void} | null} */
        const extension = gl.getExtension('WEBGL_lose_context');
        assert.exists(extension, 'the extension WEBGL_lose_context');
        // the browser keeps the context lost while the display after the first one waits for it
        extension.restoreContext = () => {};

        /** @type {string[]} */
        const warnings = [];
        const realWarn = console.warn;
        console.warn = (...args) => {
          warnings.push(args.map(String).join(' '));
        };

        try {
          previous.dispose();
          previous = new Display(canvas);
          // it starts on the lost context once its wait has run out, or fails to; either will do
          await previous.start().then(
            () => 'resolved',
            () => 'rejected',
          );

          // from here on the browser lets the context come back
          delete extension.restoreContext;

          previous.dispose();
          display = new Display(canvas);
          await display.start();
          await display.nextFrame();
        } finally {
          console.warn = realWarn;
        }

        await expectLiveBackend(display);
        expect(
          warnings.filter((w) => w.includes('new Display()')),
          'warnings of a display that waited for the context in vain',
        ).to.have.length(1);
      });

      it('a canvas that was handed in keeps its WebGL context lost while no display follows', async function () {
        host = makeContainer();
        const canvas = document.createElement('canvas');
        host.appendChild(canvas);

        previous = new Display(canvas);
        await previous.start();

        // only a WebGL context is lost on release
        if (!previous.isWebGLBackend) this.skip();

        // the three.js typings leave gl off the backend
        assert.exists(previous.renderer, 'the renderer of the first display');
        const {gl} = /** @type {{gl?: WebGL2RenderingContext}} */ (previous.renderer.backend);
        assert.exists(gl, 'the context of the WebGL backend');
        // the same object for as long as the context lives, and the one the release keeps to restore it
        const extension = gl.getExtension('WEBGL_lose_context');
        assert.exists(extension, 'the extension WEBGL_lose_context');
        // two probes: who asks for the context back, and whether it comes
        let restoreCalls = 0;
        const realRestore = extension.restoreContext.bind(extension);
        extension.restoreContext = () => {
          restoreCalls += 1;
          realRestore();
        };
        let restoredEvents = 0;
        const onRestored = () => {
          restoredEvents += 1;
        };
        canvas.addEventListener('webglcontextrestored', onRestored);
        const lost = new Promise((resolve) => {
          canvas.addEventListener('webglcontextlost', resolve, {once: true});
        });

        try {
          const released = whenReleased(previous.renderer);
          previous.dispose();
          await released;
          await lost;
          // a display built on the canvas asks for the context a task after the loss has been
          // dispatched (restoreContext() in Display.ts); two animation frames of the page are many
          // tasks more
          expect(await whenPageAnimates(), 'the animation frames of the page').to.equal('frames');

          expect(restoreCalls, 'restores asked for while no display follows').to.equal(0);
          expect(restoredEvents, 'restores heard while no display follows').to.equal(0);
          // a live context on a canvas nobody draws to counts against the few the browser keeps alive
          expect(gl.isContextLost(), 'the context of a canvas with no display on it').to.equal(true);

          // the control: the display that follows asks for the context, and both probes hear it
          display = new Display(canvas);
          await display.start();
          expect(restoreCalls, 'restores asked for by the display that followed').to.be.at.least(1);
          expect(restoredEvents, 'restores heard once a display followed').to.be.at.least(1);
        } finally {
          canvas.removeEventListener('webglcontextrestored', onRestored);
        }
      });
    });

    describe('the canvas of an adopted renderer, for the display after it', function () {
      // the renderer goes with the display, its canvas stays where the caller put it and carries
      // the next display after the release, as a canvas that was handed in does. The renderers are
      // built without parameters: the harness sets the backend (pinBackend() in
      // web-test-runner.config.js)

      it('the canvas of an adopted renderer carries a second display built while the first one is being released', async () => {
        host = makeContainer();
        const canvas = document.createElement('canvas');
        host.appendChild(canvas);

        previous = new Display(new WebGPURenderer({canvas}));
        await previous.start();
        await previous.nextFrame();

        assert.exists(previous.renderer, 'the renderer of the first display');
        const released = whenReleased(previous.renderer);
        previous.dispose();

        display = new Display(new WebGPURenderer({canvas}));
        await display.start();
        await released;
        await display.nextFrame();

        await expectLiveBackend(display);
      });

      it('the canvas of an adopted renderer carries a second display built after the first one has been released', async () => {
        host = makeContainer();
        const canvas = document.createElement('canvas');
        host.appendChild(canvas);

        previous = new Display(new WebGPURenderer({canvas}));
        await previous.start();
        await previous.nextFrame();

        assert.exists(previous.renderer, 'the renderer of the first display');
        const released = whenReleased(previous.renderer);
        previous.dispose();
        await released;
        // the release settles a few microtasks after renderer.dispose(); a task later it is through
        await new Promise((resolve) => setTimeout(resolve, 0));

        display = new Display(new WebGPURenderer({canvas}));
        await display.start();
        await display.nextFrame();

        await expectLiveBackend(display);
      });
    });
  });

  describe('(b) does not touch what was handed in', function () {
    // holds word for word for a canvas passed to the constructor; for a WebGPURenderer passed to it, it
    // turns around: that one is adopted and released with the display (the case lives in
    // display-adopt-renderer.test.js)

    it('leaves a canvas that was handed in where it stands', () => {
      host = makeContainer();
      const canvas = document.createElement('canvas');
      host.appendChild(canvas);

      display = new Display(canvas);
      display.dispose();

      expect(canvas.parentNode, 'the canvas the caller put into the document').to.equal(host);
    });

    it('gives a canvas that was handed in back as it found it', async () => {
      host = makeContainer();
      const canvas = document.createElement('canvas');
      host.appendChild(canvas);
      const before = canvas.outerHTML;

      display = new Display(canvas);
      await display.start();
      await display.nextFrame();

      // proves that the display has written on the canvas, so the comparison below means something
      expect(canvas.outerHTML, 'the canvas while the display is alive').not.to.equal(before);

      display.dispose();

      expect(canvas.outerHTML, 'the canvas after dispose()').to.equal(before);
    });

    it('gives a canvas that was handed in its own classes, styles and attributes back, the fullscreen class included', async () => {
      host = makeContainer();
      const canvas = document.createElement('canvas');
      canvas.className = 'caller';
      canvas.setAttribute('style', 'display: block; width: 50%');
      canvas.setAttribute('width', '64');
      canvas.setAttribute('height', '32');
      canvas.setAttribute('touch-action', 'pan-y');
      canvas.setAttribute('resize-to', 'window');
      host.appendChild(canvas);

      display = new Display(canvas);
      await display.start();
      await display.nextFrame();

      expect(
        [...canvas.classList].some((c) => c.startsWith(Display.CssRulesPrefixFullscreen)),
        'the fullscreen class while the display is alive',
      ).to.equal(true);

      display.dispose();

      expect([...canvas.classList], 'classes').to.deep.equal(['caller']);
      expect(canvas.style.getPropertyValue('display'), 'style display').to.equal('block');
      expect(canvas.style.getPropertyValue('width'), 'style width').to.equal('50%');
      expect(canvas.style.getPropertyValue('height'), 'style height').to.equal('');
      expect(canvas.style.getPropertyValue('image-rendering'), 'style image-rendering').to.equal('');
      expect(canvas.getAttribute('width'), 'attribute width').to.equal('64');
      expect(canvas.getAttribute('height'), 'attribute height').to.equal('32');
      expect(canvas.getAttribute('touch-action'), 'attribute touch-action').to.equal('pan-y');
      expect(canvas.getAttribute('resize-to'), 'attribute resize-to').to.equal('window');
    });

    it('leaves no data-engine on a canvas that was handed in once the release is through', async () => {
      host = makeContainer();
      const canvas = document.createElement('canvas');
      host.appendChild(canvas);

      display = new Display(canvas);
      await display.start();
      await display.nextFrame();
      // under WebGPU the getter of the backend's context writes data-engine, and a render reads it
      assert.exists(display.renderer, 'the renderer of the started display');
      display.renderer.render(new Scene(), new PerspectiveCamera());
      if (display.isWebGPUBackend) {
        expect(canvas.hasAttribute('data-engine'), 'attribute data-engine while the display is alive').to.equal(true);
      }

      const released = whenReleased(display.renderer);
      display.dispose();
      await released;

      expect(canvas.hasAttribute('data-engine'), 'attribute data-engine').to.equal(false);
    });

    it('leaves no data-engine on a canvas that was handed in once the release is through, also when dispose() lands in the init', async () => {
      host = makeContainer();
      const canvas = document.createElement('canvas');
      host.appendChild(canvas);

      display = new Display(canvas);
      assert.exists(display.renderer, 'the renderer of the new display');
      const released = whenReleased(display.renderer);
      display.dispose();
      await released;

      expect(canvas.hasAttribute('data-engine'), 'attribute data-engine').to.equal(false);
    });
  });

  describe('(c) every public member behaves after dispose() as its TSDoc says', function () {
    // canvas, getEventProps(), isWebGPUBackend and isWebGLBackend throw; start() and nextFrame()
    // reject, a call still open when dispose() comes as well; resize(), renderFrame() and stop()
    // are silent; the disposed state with the last values it kept stays readable

    it('canvas throws after dispose()', () => {
      host = makeContainer();
      display = new Display(host);

      display.dispose();

      const readCanvas = () => {
        assert.exists(display, 'the display of the test');
        return display.canvas;
      };

      expect(readCanvas, 'the message names the class').to.throw(/Display/);
      expect(readCanvas, 'the message names the member').to.throw(/canvas/);
      expect(readCanvas, 'the message names the state').to.throw(/disposed/);
    });

    it('start() rejects after dispose()', async () => {
      host = makeContainer();
      display = new Display(host);

      display.dispose();

      /** @type {Promise<Display> | undefined} */
      let pending;
      expect(() => {
        assert.exists(display, 'the display of the test');
        pending = display.start();
      }, 'start() throws nothing synchronously').to.not.throw();

      /** @type {Error | undefined} */
      let error;
      try {
        await pending;
      } catch (err) {
        error = /** @type {Error} */ (err);
      }

      assert.exists(error, 'start() fails');
      expect(error, 'start() fails').to.be.an.instanceOf(Error);
      expect(error.message).to.contain('Display#start()');
      expect(error.message).to.contain('disposed');
    });

    it('getEventProps() throws after dispose()', () => {
      host = makeContainer();
      display = new Display(host);

      display.dispose();

      const readEventProps = () => {
        assert.exists(display, 'the display of the test');
        return display.getEventProps();
      };

      expect(readEventProps, 'the message names the class and the member').to.throw(/Display#getEventProps\(\)/);
      expect(readEventProps, 'the message names the state').to.throw(/disposed/);
    });

    it('resize(), renderFrame() and stop() are silent no-ops after dispose()', () => {
      host = makeContainer();
      display = new Display(host);

      display.dispose();

      expect(() => {
        assert.exists(display, 'the display of the test');
        display.resize();
      }, 'resize()').to.not.throw();
      expect(() => {
        assert.exists(display, 'the display of the test');
        display.renderFrame();
      }, 'renderFrame()').to.not.throw();
      expect(() => {
        assert.exists(display, 'the display of the test');
        display.stop();
      }, 'stop()').to.not.throw();
    });

    it('reports the disposed state and keeps its last values', () => {
      host = makeContainer({width: 320, height: 200});
      display = new Display(host);

      // one frame by hand, so frameNo carries something other than its initial value
      display.renderFrame();

      expect(display.isDisposed, 'isDisposed while alive').to.equal(false);

      const {width, height, frameNo} = display;
      expect(width, 'width while alive').to.be.greaterThan(0);
      expect(height, 'height while alive').to.be.greaterThan(0);
      expect(frameNo, 'frameNo while alive').to.equal(1);

      display.dispose();

      expect(display.isDisposed, 'isDisposed').to.equal(true);
      expect(display.renderer, 'renderer').to.equal(undefined);
      expect(display.isRunning, 'isRunning').to.equal(false);
      expect(display.width, 'width').to.equal(width);
      expect(display.height, 'height').to.equal(height);
      expect(display.frameNo, 'frameNo').to.equal(frameNo);
    });

    it('isWebGPUBackend and isWebGLBackend throw after dispose()', () => {
      host = makeContainer();
      display = new Display(host);

      expect(display.isWebGPUBackend, 'isWebGPUBackend while alive').to.be.a('boolean');
      expect(display.isWebGLBackend, 'isWebGLBackend while alive').to.be.a('boolean');

      display.dispose();

      const readWebGPUBackend = () => {
        assert.exists(display, 'the display of the test');
        return display.isWebGPUBackend;
      };
      const readWebGLBackend = () => {
        assert.exists(display, 'the display of the test');
        return display.isWebGLBackend;
      };

      expect(readWebGPUBackend, 'the message names the class and the member').to.throw(/Display#isWebGPUBackend/);
      expect(readWebGPUBackend, 'the message names the state').to.throw(/disposed/);

      expect(readWebGLBackend, 'the message names the class and the member').to.throw(/Display#isWebGLBackend/);
      expect(readWebGLBackend, 'the message names the state').to.throw(/disposed/);
    });

    it('a start() that dispose() lands in while it waits for the renderer rejects and leaves the frame loop empty', async () => {
      /** @type {((value?: unknown) => void) | undefined} */
      let releaseInit;
      const initReleased = new Promise((resolve) => {
        releaseInit = resolve;
      });

      let initSettled;

      host = makeContainer();
      display = new Display(host, {
        createRenderer: (params) => {
          const renderer = new WebGPURenderer({...params});
          const realInit = renderer.init.bind(renderer);
          // the display waits on a promise that outlives the real init, so the test can land its
          // dispose() inside the window the constructor waits in
          renderer.init = () => {
            // three hands out one init promise for every call; the wrapper does the same
            initSettled ??= realInit().then(() => initReleased);
            return initSettled;
          };
          return renderer;
        },
      });

      expect(display.frameLoop.subscriptionCount, 'before the display is up').to.equal(0);

      const started = display.start();

      display.dispose();
      assert.exists(releaseInit, 'the resolve of initReleased, which the executor of that promise takes');
      releaseInit();

      // start() comes back once the renderer is ready, after the display has given it up
      /** @type {Error | undefined} */
      let error;
      try {
        await started;
      } catch (err) {
        error = /** @type {Error} */ (err);
      }

      assert.exists(error, 'start() with a dispose() while it waits');
      expect(error, 'start() with a dispose() while it waits').to.be.an.instanceOf(Error);
      expect(error.message).to.contain('Display#start()');
      expect(error.message).to.contain('disposed');
      expect(display.frameLoop.subscriptionCount, 'after start() has come back').to.equal(0);
      expect(display.isRunning, 'isRunning').to.equal(false);
    });

    it('stays stopped after dispose(), whatever a caller does to it', async () => {
      host = makeContainer();
      display = new Display(host);

      // the loop has to run before dispose(): without a started display the state machine never
      // reaches RUNNING, and a display that never ran is no evidence that dispose() stops one
      await display.start();
      await display.nextFrame();

      expect(display.isRunning, 'isRunning while alive').to.equal(true);

      display.dispose();

      expect(display.isRunning, 'isRunning').to.equal(false);

      const timeAtDispose = display.now;
      const deltaTimeAtDispose = display.deltaTime;

      // the pause setter is the way left into the state machine, and un-pausing is what would
      // restart it — a display that answers this call is running again, and its clock with it
      display.pause = false;

      expect(display.isRunning, 'isRunning after pause = false').to.equal(false);
      expect(display.now, 'now after pause = false').to.equal(timeAtDispose);
      expect(display.deltaTime, 'deltaTime after pause = false').to.equal(deltaTimeAtDispose);
    });

    it('start() is refused when dispose() lands inside beforeStartCallback', async () => {
      host = makeContainer();
      display = new Display(host);

      /** @type {(value?: unknown) => void} */
      let enterCallback;
      const callbackEntered = new Promise((resolve) => {
        enterCallback = resolve;
      });

      /** @type {((value?: unknown) => void) | undefined} */
      let releaseCallback;
      const callbackReleased = new Promise((resolve) => {
        releaseCallback = resolve;
      });

      // the rejection handler is attached in the same turn as the call: this case means to be
      // rejected, and an unhandled rejection would take the whole suite down with it
      let outcome = 'pending';
      /** @type {Error | undefined} */
      let rejection;
      const started = display
        .start(() => {
          enterCallback();
          return callbackReleased;
        })
        .then(
          () => {
            outcome = 'resolved';
          },
          (err) => {
            outcome = 'rejected';
            rejection = /** @type {Error} */ (err);
          },
        );

      await callbackEntered;

      // start() is suspended in foreign code here, which is exactly where a component teardown
      // reaches a display that is still loading its assets
      display.dispose();
      assert.exists(releaseCallback, 'the resolve of callbackReleased, which the executor of that promise takes');
      releaseCallback();

      await started;

      expect(outcome, 'start() with a dispose() inside its callback').to.equal('rejected');
      assert.exists(rejection, 'the rejection of start()');
      expect(rejection.message).to.contain('Display#start()');
      expect(rejection.message).to.contain('disposed');
      expect(display.isRunning, 'isRunning').to.equal(false);
    });

    it('nextFrame() is rejected by dispose(), and refused after it', async () => {
      host = makeContainer();
      display = new Display(host);

      // no start(): without a running loop no frame arrives, so the only thing that can
      // settle this promise is dispose() itself
      const settled = display.nextFrame().then(
        () => ({outcome: 'resolved', rejection: undefined}),
        (err) => ({outcome: 'rejected', rejection: err}),
      );

      display.dispose();

      // dispose() rejects the open promise before it returns; one that stays open runs into the
      // timeout of this suite instead
      const {outcome, rejection} = await settled;

      expect(outcome, 'a nextFrame() promise open at dispose()').to.equal('rejected');
      expect(rejection.message).to.contain('Display#nextFrame()');
      expect(rejection.message).to.contain('disposed');

      /** @type {Error | undefined} */
      let error;
      try {
        await display.nextFrame();
      } catch (err) {
        error = /** @type {Error} */ (err);
      }

      assert.exists(error, 'nextFrame() called after dispose()');
      expect(error, 'nextFrame() called after dispose()').to.be.an.instanceOf(Error);
      expect(error.message).to.contain('Display#nextFrame()');
      expect(error.message).to.contain('disposed');
    });
  });

  describe('(d) the second call throws nothing and releases nothing a second time', function () {
    it('a second dispose() throws nothing and emits nothing', () => {
      host = makeContainer();
      display = new Display(host);

      display.dispose();

      let disposeEvents = 0;
      on(display, OnDisplayDispose, () => {
        disposeEvents += 1;
      });

      expect(() => {
        assert.exists(display, 'the display of the test');
        display.dispose();
      }, 'the second call').to.not.throw();
      expect(disposeEvents, 'OnDisplayDispose after the first dispose()').to.equal(0);
    });
  });
});
