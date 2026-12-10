import {on} from '@spearwolf/eventize';
import {assert, expect} from 'chai';
import {Display, OnDisplayError} from '@spearwolf/twopoint5d';
import {WebGPURenderer} from 'three/webgpu';
import {disposeDisplay, makeContainer, makeIframeDocument} from './helpers/fixtures.js';

/** @import {CreateRendererParameters} from '@spearwolf/twopoint5d' */

// The members the display touches on its renderer before the first frame. The result of
// createRenderer is never checked against WebGPURenderer, so a failing init needs no real one —
// and a real one cannot be made to fail on demand. The stub carries what `Display` calls on the
// renderer and nothing else, so it goes through `unknown` to be handed out as a WebGPURenderer.
/**
 * @param {unknown} canvas
 * @param {Promise<void>} initResult
 * @returns {WebGPURenderer}
 */
function makeRendererStub(canvas, initResult) {
  return /** @type {WebGPURenderer} */ (
    /** @type {unknown} */ ({
      domElement: canvas,
      init: () => initResult,
      setDrawingBufferSize() {},
      setAnimationLoop() {},
      dispose() {},
    })
  );
}

describe('Display — what the constructor accepts and what it reports', function () {
  /** @type {Display | undefined} */
  let display;
  /** @type {HTMLElement | undefined} */
  let host;
  /** @type {HTMLIFrameElement | undefined} */
  let iframe;

  afterEach(() => {
    disposeDisplay(display);
    display = undefined;
    if (host && host.parentNode) {
      host.parentNode.removeChild(host);
    }
    host = undefined;
    iframe?.remove();
    iframe = undefined;
  });

  it('builds its renderer without multisampling by default, and passes antialias on when asked for it', () => {
    /** @type {(boolean | undefined)[]} */
    const antialias = [];
    const createRenderer = (/** @type {CreateRendererParameters} */ params) => {
      antialias.push(params.antialias);
      return makeRendererStub(params.canvas, Promise.resolve());
    };

    host = makeContainer();
    display = new Display(host, {createRenderer});
    disposeDisplay(display);
    display = new Display(host, {createRenderer, antialias: true});

    expect(antialias).to.deep.equal([false, true]);
  });

  it('asks its renderer for timestamps with adaptiveResolution, and only then', () => {
    /** @type {unknown[]} */
    const trackTimestamp = [];
    const createRenderer = (/** @type {CreateRendererParameters} */ params) => {
      trackTimestamp.push(params.trackTimestamp);
      return makeRendererStub(params.canvas, Promise.resolve());
    };

    host = makeContainer();
    display = new Display(host, {createRenderer});
    disposeDisplay(display);
    display = new Display(host, {createRenderer, adaptiveResolution: true});
    disposeDisplay(display);
    display = new Display(host, {createRenderer, adaptiveResolution: true, trackTimestamp: false});

    expect(trackTimestamp).to.deep.equal([undefined, true, false]);
  });

  it('takes a canvas in the document of a same-origin iframe, and measures and styles it there', () => {
    const made = makeIframeDocument({width: 200, height: 100});
    iframe = made.iframe;
    const iframeDocument = made.doc;
    const canvas = iframeDocument.createElement('canvas');
    canvas.setAttribute('resize-to', 'window');
    iframeDocument.body.appendChild(canvas);

    display = new Display(canvas, {
      createRenderer: ({canvas}) => makeRendererStub(canvas, Promise.resolve()),
    });

    const iframeWindow = iframeDocument.defaultView;
    assert.exists(iframeWindow, 'the window of the iframe');
    expect(display.width, 'width').to.equal(iframeWindow.innerWidth);
    expect(display.height, 'height').to.equal(iframeWindow.innerHeight);
    expect(display.width, 'the width of the iframe').to.equal(200);
    expect(display.styleSheetRoot, 'the default styleSheetRoot').to.equal(iframeDocument.head);

    const fullscreenClass = Array.from(canvas.classList).find((c) => c.startsWith(Display.CssRulesPrefixFullscreen));
    expect(fullscreenClass, 'the fullscreen class on the canvas').to.exist;

    /** @param {Document} doc */
    const hasRule = (doc) =>
      doc.adoptedStyleSheets.some((sheet) =>
        /** @type {CSSStyleRule[]} */ (Array.from(sheet.cssRules)).some((rule) => rule.selectorText === `.${fullscreenClass}`),
      );
    expect(hasRule(iframeDocument), 'the rule in the sheets of the iframe document').to.equal(true);
    // no other case of this file puts a canvas under resize-to="window", so the page has no
    // fullscreen rule of its own
    expect(hasRule(document), 'the rule in the sheets of the page').to.equal(false);
    expect(iframeWindow.getComputedStyle(canvas).position, 'the rule applies in the iframe').to.equal('fixed');
  });

  it('takes a host element in the document of a same-origin iframe, and builds its container and canvas there', () => {
    const made = makeIframeDocument({width: 200, height: 100});
    iframe = made.iframe;
    const iframeDocument = made.doc;
    const iframeHost = iframeDocument.createElement('div');
    iframeHost.style.width = '120px';
    iframeHost.style.height = '80px';
    iframeDocument.body.appendChild(iframeHost);

    display = new Display(iframeHost, {
      createRenderer: ({canvas}) => makeRendererStub(canvas, Promise.resolve()),
    });

    const {canvas} = display;
    expect(canvas.ownerDocument, 'the document of the canvas').to.equal(iframeDocument);
    expect(canvas.parentElement?.ownerDocument, 'the document of the container').to.equal(iframeDocument);
    expect(canvas.parentElement?.parentElement, 'the host of the container').to.equal(iframeHost);
    expect(display.width, 'width').to.equal(120);
    expect(display.height, 'height').to.equal(80);
  });

  it('refuses a first argument that is neither an element nor a renderer', () => {
    // the cast carries the null past the checker: the case hands the constructor what it refuses
    const withNull = () => new Display(/** @type {HTMLElement} */ (/** @type {unknown} */ (null)));
    // @ts-expect-error — the case hands the constructor what it refuses
    const withPlainObject = () => new Display({});

    expect(withNull, 'null names what the constructor takes').to.throw(TypeError, /WebGPURenderer or an HTML element/);
    expect(withPlainObject, 'a plain object names what the constructor takes').to.throw(
      TypeError,
      /WebGPURenderer or an HTML element/,
    );
  });

  it('reports a renderer that fails to initialize as an error event', async () => {
    const initFailed = new Error('the renderer did not come up');

    host = makeContainer();
    display = new Display(host, {
      createRenderer: ({canvas}) => makeRendererStub(canvas, Promise.reject(initFailed)),
    });

    const reported = new Promise((resolve) => {
      assert.exists(display, 'the display of the test');
      on(display, OnDisplayError, resolve);
    });

    expect(await reported, 'the error the subscriber is told about').to.equal(initFailed);

    // the constructor returns before the renderer is up, so a subscriber attaching afterwards is
    // the normal case — a renderer that failed is an end state and is still there to be read
    let reportedLate;
    on(display, OnDisplayError, (error) => {
      reportedLate = error;
    });

    expect(reportedLate, 'the error a subscriber attaching after the failure is told about').to.equal(initFailed);
  });

  it('takes the container it built back out of the host when the renderer cannot be built', () => {
    const rendererFailed = new Error('the renderer could not be built');

    host = makeContainer();

    expect(() => {
      assert.exists(host, 'the host of the test');
      display = new Display(host, {
        createRenderer: () => {
          throw rendererFailed;
        },
      });
    }, 'the constructor').to.throw(rendererFailed.constructor, rendererFailed.message);
    display = undefined;

    expect(host.children.length, 'children left in the host').to.equal(0);
  });

  it('takes the container it built out of the host and releases the renderer when the constructor fails after building it', async () => {
    const failure = new Error('the resizeTo callback fails on purpose');

    /** @type {(value?: unknown) => void} */
    let markReleased;
    const released = new Promise((resolve) => {
      markReleased = resolve;
    });

    host = makeContainer();

    expect(() => {
      assert.exists(host, 'the host of the test');
      display = new Display(host, {
        resizeTo: () => {
          throw failure;
        },
        createRenderer: (params) => {
          const renderer = new WebGPURenderer({...params});
          const realDispose = renderer.dispose.bind(renderer);
          renderer.dispose = async () => {
            await realDispose();
            markReleased();
          };
          return renderer;
        },
      });
    }, 'the constructor').to.throw(failure);
    display = undefined;

    expect(host.children.length, 'children left in the host').to.equal(0);

    // a renderer that is never released leaves this promise open and runs into the timeout of
    // this suite
    await released;
  });

  it('gives a canvas that was handed in back as it found it when the constructor fails after building the renderer', () => {
    const failure = new Error('the resizeTo callback fails on purpose');

    host = makeContainer();
    const canvas = document.createElement('canvas');
    host.appendChild(canvas);

    expect(() => {
      display = new Display(canvas, {
        resizeTo: () => {
          throw failure;
        },
      });
    }, 'the constructor').to.throw(failure);
    display = undefined;

    expect(canvas.getAttribute('class'), 'attribute class').to.equal(null);
    expect(canvas.hasAttribute('touch-action'), 'attribute touch-action').to.equal(false);
    expect(canvas.hasAttribute('data-engine'), 'attribute data-engine').to.equal(false);
    expect(canvas.getAttribute('style'), 'attribute style').to.equal(null);
  });
});
