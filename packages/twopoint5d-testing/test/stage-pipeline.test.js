import {assert, expect} from 'chai';
import {
  createBloomOutputNodeBuilder,
  Display,
  OrthographicProjection,
  ParallaxProjection,
  RootRenderPipeline,
  Stage2D,
  StageRenderer,
  StageRenderTargetPool,
} from '@spearwolf/twopoint5d';
import {Color, Mesh, MeshBasicMaterial, PlaneGeometry, RenderPipeline, RenderTarget, Scene} from 'three/webgpu';
import {
  countNodeBuilds,
  makeContainer,
  disposeDisplay,
  disposeKept,
  isNearColor,
  keep,
  release,
  rgbAt,
  readTargetPixels,
  valueAt,
} from './helpers/fixtures.js';

/** @import {PassNode, TextureNode} from 'three/webgpu' */

describe('StageRenderer — pipeline integration', () => {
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

  it('whole-picture mode: pipeline samples internal RT; the pipeline runs once per frame', async () => {
    host = makeContainer({width: 320, height: 200});
    display = new Display(host);
    const {renderer} = display;
    assert.exists(renderer, 'the renderer of the display');
    const stage = keep(new Stage2D(new ParallaxProjection('xy|bottom-left', {fit: 'contain', width: 320})));
    const geometry = keep(new PlaneGeometry(50, 50));
    const material = keep(new MeshBasicMaterial({color: new Color('#0f0')}));
    stage.scene.add(new Mesh(geometry, material));

    const pipeline = keep(new RenderPipeline(renderer));
    const sr = new StageRenderer(display).setClearColor(new Color('#102030'), 1).add(stage);
    // the renderer lets go first: it holds the stage and the pipeline
    keep(sr);
    sr.pipeline = pipeline;
    // No buildOutputNode → whole-picture mode (samples internal RT as texture)

    // subscribed after the renderer, so it runs in the same emit right behind it
    let frames = 0;
    display.onRenderFrame(() => {
      frames += 1;
    });

    let runs = 0;
    const origRender = sr.pipeline.render.bind(sr.pipeline);
    sr.pipeline.render = (...a) => {
      runs += 1;
      return origRender(...a);
    };

    await display.start();
    await display.nextFrame();
    await display.nextFrame();

    expect(frames, 'frames').to.be.at.least(2);
    expect(runs, 'pipeline runs').to.equal(frames);
    expect(sr.pipeline.outputNode).to.exist;
  });

  it('composed mode: buildOutputNode is invoked, pipeline.outputNode is the composed graph', async () => {
    host = makeContainer({width: 320, height: 200});
    display = new Display(host);
    const {renderer} = display;
    assert.exists(renderer, 'the renderer of the display');
    const stage = keep(new Stage2D(new ParallaxProjection('xy|bottom-left', {fit: 'contain', width: 320})));
    const geometry = keep(new PlaneGeometry(50, 50));
    const material = keep(new MeshBasicMaterial({color: new Color('#f80')}));
    stage.scene.add(new Mesh(geometry, material));

    const pipeline = keep(new RenderPipeline(renderer));
    const sr = new StageRenderer(display).setClearColor(new Color('#000'), 1).add(stage);
    // the renderer lets go first: it holds the stage and the pipeline
    keep(sr);
    sr.pipeline = pipeline;

    let buildCalls = 0;
    /** @type {PassNode[] | undefined} */
    let lastPasses;
    sr.buildOutputNode = (passes) => {
      buildCalls += 1;
      lastPasses = /** @type {PassNode[]} */ (passes);
      return valueAt(passes, 0);
    };

    await display.start();
    await display.nextFrame();
    await display.nextFrame();

    expect(buildCalls).to.equal(1, 'buildOutputNode runs once while nothing it composes changes');
    expect(lastPasses).to.have.length(1);
  });

  /**
   * A 50 x 50 orange square at the origin, drawn by a renderer on the display through a
   * `RenderPipeline` and a `buildOutputNode` that hands on the first pass. The renderer writes into
   * a target of the size of the display and `pixels()` reads it back.
   */
  async function makeComposedSquare() {
    host = makeContainer({width: 320, height: 200});
    display = new Display(host);
    const {renderer} = display;
    assert.exists(renderer, 'the renderer of the display');
    const stage = keep(new Stage2D(new ParallaxProjection('xy|bottom-left', {fit: 'contain', width: 320})));
    const geometry = keep(new PlaneGeometry(50, 50));
    const material = keep(new MeshBasicMaterial({color: new Color('#f80')}));
    stage.scene.add(new Mesh(geometry, material));
    const target = keep(new RenderTarget(320, 200));

    const pipeline = keep(new RenderPipeline(renderer));
    const sr = new StageRenderer(display).setClearColor(new Color('#000'), 1).add(stage);
    // the renderer lets go first: it holds the stage and the pipeline
    keep(sr);
    sr.pipeline = pipeline;
    sr.outputRenderTarget = target;

    /** @type {{calls: number, passes: PassNode[]}} */
    const built = {calls: 0, passes: []};
    sr.buildOutputNode = (passes) => {
      built.calls += 1;
      built.passes = /** @type {PassNode[]} */ (passes);
      return valueAt(passes, 0);
    };

    await display.start();
    await display.nextFrame();
    await display.nextFrame();

    const pixels = () => readTargetPixels(renderer, target);
    return {stage, built, pixels, renderer};
  }

  const ORANGE = [255, 136, 0];
  const BLACK = [0, 0, 0];

  it('composed mode: swapping the stage projection after the first frame keeps the output node and draws through the new camera', async () => {
    const {stage, built, pixels} = await makeComposedSquare();
    expect(built.calls).to.equal(1);
    const node = valueAt(built.passes, 0);
    // 40 pixels right of the middle lies outside the square of 50 pixels
    expect(isNearColor(rgbAt(await pixels(), 320, 200, 100), BLACK), 'outside the square before the zoom').to.be.true;

    stage.projection = new ParallaxProjection('xy|bottom-left', {fit: 'contain', width: 160});
    await display.nextFrame();

    expect(built.calls, 'the output node stays').to.equal(1);
    expect(built.passes[0], 'the same pass node').to.equal(node);
    expect(node.camera, 'the pass node renders through the camera of the new projection').to.equal(stage.camera);
    const zoomed = rgbAt(await pixels(), 320, 200, 100);
    expect(isNearColor(zoomed, ORANGE, 8), `inside the square zoomed by 2, got ${zoomed}`).to.be.true;
  });

  it('composed mode: swapping the stage scene after the first frame keeps the output node and draws the new scene', async () => {
    const {stage, built, pixels} = await makeComposedSquare();
    expect(built.calls).to.equal(1);
    const node = valueAt(built.passes, 0);

    const scene = new Scene();
    const geometry = keep(new PlaneGeometry(50, 50));
    const material = keep(new MeshBasicMaterial({color: new Color('#08f')}));
    scene.add(new Mesh(geometry, material));
    stage.scene = scene;
    await display.nextFrame();

    expect(built.calls, 'the output node stays').to.equal(1);
    expect(built.passes[0], 'the same pass node').to.equal(node);
    expect(node.scene, 'the pass node renders the new scene').to.equal(stage.scene);
    const middle = rgbAt(await pixels(), 320, 160, 100);
    expect(isNearColor(middle, [0, 136, 255], 8), `the square of the new scene, got ${middle}`).to.be.true;
  });

  it('composed mode: a new projection of the same kind builds no node', async () => {
    const {stage, built, renderer} = await makeComposedSquare();
    const a = new ParallaxProjection('xy|bottom-left', {fit: 'contain', width: 320});
    const b = new ParallaxProjection('xy|bottom-left', {fit: 'contain', width: 160});
    // warmed through A, B and A again: whatever three builds once for the kind of camera is built
    for (const projection of [a, b, a]) {
      stage.projection = projection;
      await display.nextFrame();
    }

    const counter = await countNodeBuilds(renderer);
    try {
      stage.projection = b;
      await display.nextFrame();
    } finally {
      counter.stop();
    }

    expect(counter.count, 'node builds for the switch to B').to.equal(0);
    expect(built.calls, 'the output node stays').to.equal(1);
  });

  it('composed mode: a stage disposed while the renderer holds it leaves the renderer, and the next frame composes the stages that are left', async () => {
    host = makeContainer({width: 320, height: 200});
    display = new Display(host);
    const {renderer} = display;
    assert.exists(renderer, 'the renderer of the display');
    const first = new Stage2D(new ParallaxProjection('xy|bottom-left', {fit: 'contain', width: 320}));
    first.name = 'first';
    const firstGeometry = keep(new PlaneGeometry(50, 50));
    const firstMaterial = keep(new MeshBasicMaterial({color: new Color('#f80')}));
    first.scene.add(new Mesh(firstGeometry, firstMaterial));
    const second = new Stage2D(new ParallaxProjection('xy|bottom-left', {fit: 'contain', width: 320}));
    second.name = 'second';
    const secondGeometry = keep(new PlaneGeometry(50, 50));
    const secondMaterial = keep(new MeshBasicMaterial({color: new Color('#08f')}));
    second.scene.add(new Mesh(secondGeometry, secondMaterial));

    const sr = new StageRenderer(display).setClearColor(new Color('#000'), 1).add(first).add(second);
    const pipeline = new RenderPipeline(renderer);
    sr.pipeline = pipeline;
    // the pipeline and the stages belong to this test: the renderer lets go first
    keep(pipeline);
    keep(first);
    keep(second);
    keep(sr);

    /** @type {PassNode[][]} */
    const calls = [];
    sr.buildOutputNode = (passes) => {
      calls.push(/** @type {PassNode[]} */ (passes));
      return valueAt(passes, 0);
    };

    await display.start();
    await display.nextFrame();
    await display.nextFrame();

    expect(calls).to.have.length(1);
    expect(calls[0]).to.have.length(2);

    release(second);

    expect(sr.hasStage(second), 'the renderer let go of the disposed stage').to.be.false;

    await display.nextFrame();

    expect(calls, 'the output node is composed again').to.have.length(2);
    expect(calls[1], 'from the stage that is left').to.have.length(1);
    const [, composedAgain] = calls;
    assert.exists(composedAgain, 'the passes of the second composition');
    expect(composedAgain[0], 'the pass node of the first stage').to.equal(first.asPassNode(renderer));
  });

  it('composed mode: a rebuild without a camera change keeps the pass node and its render target', async () => {
    host = makeContainer({width: 320, height: 200});
    display = new Display(host);
    const {renderer} = display;
    assert.exists(renderer, 'the renderer of the display');
    const stage = keep(new Stage2D(new ParallaxProjection('xy|bottom-left', {fit: 'contain', width: 320})));
    const geometry = keep(new PlaneGeometry(50, 50));
    const material = keep(new MeshBasicMaterial({color: new Color('#f80')}));
    stage.scene.add(new Mesh(geometry, material));

    const pipeline = keep(new RenderPipeline(renderer));
    const sr = new StageRenderer(display).setClearColor(new Color('#000'), 1).add(stage);
    // the renderer lets go first: it holds the stage and the pipeline
    keep(sr);
    sr.pipeline = pipeline;

    let buildCalls = 0;
    /** @type {PassNode[] | undefined} */
    let lastPasses;
    sr.buildOutputNode = (passes) => {
      buildCalls += 1;
      lastPasses = /** @type {PassNode[]} */ (passes);
      return valueAt(passes, 0);
    };

    await display.start();
    await display.nextFrame();
    await display.nextFrame();

    expect(buildCalls).to.equal(1);
    assert.exists(lastPasses, 'the passes of the first composition');
    const passNode = valueAt(lastPasses, 0);
    const renderTarget = passNode.renderTarget;

    sr.invalidateOutputNode();
    await display.nextFrame();

    expect(buildCalls, 'the output node is composed again').to.equal(2);
    expect(lastPasses[0], 'the same scene through the same camera is the same pass node').to.equal(passNode);
    expect(valueAt(lastPasses, 0).renderTarget, 'and so no second render target was allocated').to.equal(renderTarget);
  });

  it('stage.dispose() releases the render target of its pass node and closes the stage', async () => {
    host = makeContainer({width: 320, height: 200});
    display = new Display(host);
    const {renderer} = display;
    assert.exists(renderer, 'the renderer of the display');
    const stage = keep(new Stage2D(new ParallaxProjection('xy|bottom-left', {fit: 'contain', width: 320})));
    const geometry = keep(new PlaneGeometry(50, 50));
    const material = keep(new MeshBasicMaterial({color: new Color('#08f')}));
    stage.scene.add(new Mesh(geometry, material));

    const sr = new StageRenderer(display).setClearColor(new Color('#000'), 1).add(stage);
    // the pipeline was handed to the renderer and belongs to this test
    const pipeline = keep(new RenderPipeline(renderer));
    // the renderer lets go first: it holds the stage and the pipeline
    keep(sr);
    sr.pipeline = pipeline;
    sr.buildOutputNode = (passes) => valueAt(passes, 0);

    await display.start();
    await display.nextFrame();

    const renderTarget = /** @type {PassNode} */ (stage.asPassNode(renderer)).renderTarget;
    let disposeCalls = 0;
    const origDispose = renderTarget.dispose.bind(renderTarget);
    renderTarget.dispose = (...a) => {
      disposeCalls += 1;
      return origDispose(...a);
    };

    // the renderer composed the pass node into its output and is driven by the display: it lets go
    // of the stage before the stage gives the node up, so no frame reaches a released render target.
    // Letting go, it releases the memory of the render target, which the node keeps
    release(sr);
    expect(disposeCalls, 'the renderer releases the memory of the render target it no longer composes').to.equal(1);
    release(stage);

    expect(disposeCalls, 'the stage gives up the render target it allocated').to.equal(2);
    expect(() => stage.asPassNode(renderer), 'and builds no further pass node').to.throw();
  });

  it('whole-picture mode: a replaced pipeline takes over the output', async () => {
    host = makeContainer({width: 320, height: 200});
    display = new Display(host);
    const {renderer} = display;
    assert.exists(renderer, 'the renderer of the display');
    const stage = keep(new Stage2D(new ParallaxProjection('xy|bottom-left', {fit: 'contain', width: 320})));
    const geometry = keep(new PlaneGeometry(50, 50));
    const material = keep(new MeshBasicMaterial({color: new Color('#0f0')}));
    stage.scene.add(new Mesh(geometry, material));

    const sr = new StageRenderer(display).setClearColor(new Color('#102030'), 1).add(stage);
    const first = keep(new RenderPipeline(renderer));
    sr.pipeline = first;

    await display.start();
    await display.nextFrame();
    await display.nextFrame();

    const next = keep(new RenderPipeline(renderer));
    // both pipelines belong to this test: the renderer lets go first
    keep(sr);
    // a fresh pipeline carries a placeholder output of its own
    const placeholder = next.outputNode;
    let runs = 0;
    const origRender = next.render.bind(next);
    next.render = (...a) => {
      runs += 1;
      return origRender(...a);
    };
    sr.pipeline = next;

    await display.nextFrame();

    expect(next.outputNode).to.exist;
    expect(next.outputNode, 'the replaced pipeline carries the output node of the renderer').to.not.equal(placeholder);
    expect(runs).to.be.greaterThan(0);
  });

  it('dispose() drops the pipeline reference and leaves the pipeline itself to its owner', async () => {
    host = makeContainer({width: 200, height: 200});
    display = new Display(host);
    const {renderer} = display;
    assert.exists(renderer, 'the renderer of the display');
    const sr = new StageRenderer(display);
    const pipeline = keep(new RenderPipeline(renderer));
    const stage = keep(new Stage2D(new ParallaxProjection('xy|bottom-left', {fit: 'contain', width: 200})));
    // the renderer lets go first: it holds the stage and the pipeline
    keep(sr);
    sr.pipeline = pipeline;
    sr.add(stage);
    await display.start();
    await display.nextFrame();

    let disposeCalls = 0;
    const origDispose = pipeline.dispose.bind(pipeline);
    pipeline.dispose = (...a) => {
      disposeCalls += 1;
      return origDispose(...a);
    };

    release(sr);

    expect(sr.pipeline).to.be.undefined;
    expect(disposeCalls, 'the renderer does not dispose a pipeline it was handed').to.equal(0);

    // the owner disposes it, and the pipeline is still there to take the call
    release(pipeline);
    expect(disposeCalls).to.equal(1);
  });

  it('a nested StageRenderer without a pipeline shows only the content of the current frame', async () => {
    host = makeContainer({width: 64, height: 64});
    display = new Display(host);
    await display.start();
    const {renderer} = display;
    assert.exists(renderer, 'the renderer of the display after start()');

    const target = keep(new RenderTarget(64, 64));
    // no specs: 64 x 64 units on 64 x 64 pixels, the camera centred on the origin
    const stage = keep(new Stage2D(new OrthographicProjection('xy|bottom-left')));
    const geometry = keep(new PlaneGeometry(16, 16));
    const material = keep(new MeshBasicMaterial({color: new Color('#0f0')}));
    const mesh = new Mesh(geometry, material);
    mesh.position.x = -16;
    stage.scene.add(mesh);

    // driven by hand, no host: the child keeps clear = false and has no pipeline of its own
    const child = new StageRenderer().add(stage);
    const root = new StageRenderer().add(child);
    const pipeline = keep(new RootRenderPipeline(renderer));
    // the renderers let go first
    keep(child);
    keep(root);
    root.pipeline = pipeline;
    root.outputRenderTarget = target;
    root.resize(64, 64);

    root.renderTo(renderer);
    const first = await readTargetPixels(renderer, target);

    mesh.position.x = 16;
    root.renderTo(renderer);
    const second = await readTargetPixels(renderer, target);

    // pure green and black, so the color transform of the pipeline does not shift the result
    expect(isNearColor(rgbAt(first, 64, 16, 32), [0, 255, 0]), 'the content in the first frame').to.be.true;
    expect(isNearColor(rgbAt(second, 64, 16, 32), [0, 0, 0]), 'where the content stood a frame before').to.be.true;
    expect(isNearColor(rgbAt(second, 64, 48, 32), [0, 255, 0]), 'the content in the second frame').to.be.true;
  });

  it('composed mode: a RootRenderPipeline without stages shows the clear color of its renderer, and composes the first stage that joins it', async () => {
    host = makeContainer({width: 64, height: 64});
    display = new Display(host);
    await display.start();
    const {renderer} = display;
    assert.exists(renderer, 'the renderer of the display after start()');

    const target = keep(new RenderTarget(64, 64));
    const root = new StageRenderer().setClearColor(new Color('#f00'), 1);
    const pipeline = keep(new RootRenderPipeline(renderer));
    root.pipeline = pipeline;
    root.outputRenderTarget = target;
    root.resize(64, 64);

    expect(() => root.renderTo(renderer), 'a frame without stages').not.to.throw();
    const empty = await readTargetPixels(renderer, target);
    // pure colors, so the color transform of the pipeline does not shift the result
    expect(isNearColor(rgbAt(empty, 64, 32, 32), [255, 0, 0]), 'the clear color without a stage').to.be.true;

    // no specs: 64 x 64 units on 64 x 64 pixels, the camera centred on the origin
    const geometry = keep(new PlaneGeometry(16, 16));
    const material = keep(new MeshBasicMaterial({color: new Color('#0f0')}));
    const stage = keep(new Stage2D(new OrthographicProjection('xy|bottom-left')));
    // the renderer lets go first: it holds the stage that joined
    keep(root);
    stage.scene.add(new Mesh(geometry, material));
    root.add(stage);

    root.renderTo(renderer);
    const joined = await readTargetPixels(renderer, target);
    expect(isNearColor(rgbAt(joined, 64, 32, 32), [0, 255, 0]), 'the first stage that joined').to.be.true;
  });

  /**
   * A 16 x 16 square on black in a 64 x 64 target, drawn by a renderer without a host through
   * a `RenderPipeline` and the `buildOutputNode` `makeBuild` answers.
   *
   * @param {() => import('@spearwolf/twopoint5d').StageRendererBuildOutputNode & {dispose?: () => void}} makeBuild
   * @param {(ctx: {
   *   sr: StageRenderer,
   *   target: RenderTarget,
   *   renderer: import('three/webgpu').WebGPURenderer,
   * }) => Promise<void>} run
   * @param {string} [color] the color of the square, white by default
   */
  async function withSquare(makeBuild, run, color = '#fff') {
    const target = new RenderTarget(64, 64);
    const stage = new Stage2D(new OrthographicProjection('xy|bottom-left'));
    const geometry = new PlaneGeometry(16, 16);
    const material = new MeshBasicMaterial({color: new Color(color)});
    stage.scene.add(new Mesh(geometry, material));
    const sr = new StageRenderer().setClearColor(new Color('#000'), 1).add(stage);

    // a display of its own, released here: a test that calls this twice must not leave the first one to
    // the afterEach of the suite, which knows only the last one. The try begins with the display, and
    // its finally releases what was built before it as well, the container included, so a display that
    // fails to start or a builder that throws leaves nothing behind
    const squareHost = makeContainer({width: 64, height: 64});
    /** @type {Display | undefined} */
    let squareDisplay;
    /** @type {RenderPipeline | undefined} */
    let pipeline;
    let build;
    try {
      squareDisplay = new Display(squareHost);
      await squareDisplay.start();
      const renderer = squareDisplay.renderer;
      assert.exists(renderer, 'the renderer of the display after start()');

      pipeline = new RenderPipeline(renderer);
      build = makeBuild();
      sr.pipeline = pipeline;
      sr.buildOutputNode = build;
      sr.outputRenderTarget = target;
      sr.resize(64, 64);

      await run({sr, target, renderer});
    } finally {
      // the renderer lets go first, then the builder, the stage, the pipeline and the rest, the display last
      sr.dispose();
      build?.dispose?.();
      stage.dispose();
      pipeline?.dispose();
      target.dispose();
      geometry.dispose();
      material.dispose();
      disposeDisplay(squareDisplay);
      squareHost.remove();
    }
  }

  /**
   * The pixels of the 64 x 64 target once `withSquare()` has drawn the square through the
   * `buildOutputNode` `makeBuild` answers.
   *
   * @param {Parameters<typeof withSquare>[0]} makeBuild
   * @param {string} [color] the color of the square, white by default
   */
  async function readSquare(makeBuild, color) {
    /** @type {Uint8Array | undefined} */
    let pixels;
    await withSquare(
      makeBuild,
      async ({sr, target, renderer}) => {
        sr.renderTo(renderer);
        pixels = await readTargetPixels(renderer, target);
      },
      color,
    );
    assert.exists(pixels, 'the pixels of the square');
    return pixels;
  }

  it('composed mode: createBloomOutputNodeBuilder() keeps the stage and lays a glow around what is bright', async () => {
    const withBloom = await readSquare(() => createBloomOutputNodeBuilder({strength: 1, radius: 0, threshold: 0}));
    const control = await readSquare(() => (passes) => valueAt(passes, 0));

    const center = rgbAt(withBloom, 64, 32, 32);
    const probe = rgbAt(withBloom, 64, 46, 32);
    const controlProbe = rgbAt(control, 64, 46, 32);

    // measured under Chromium and Firefox, both on the WebGL2 backend: center 255, probe 116, control 0 —
    // the threshold sits well below the glow and far above the control
    expect(isNearColor(center, [255, 255, 255], 8), 'the stage stands in the output').to.be.true;
    expect(probe[0], 'a glow 6 px outside the edge of the square').to.be.above(60);
    expect(isNearColor(controlProbe, [0, 0, 0]), 'the same point without the builder').to.be.true;
  });

  it('composed mode: createBloomOutputNodeBuilder() draws what stays below its threshold as the stage draws it', async () => {
    const pixels = await readSquare(() => createBloomOutputNodeBuilder({strength: 1, radius: 0, threshold: 0.9}), '#808080');

    // linear 0.216 is far below the threshold, so no glow is added and the composition alone stands
    // in the output: encoded to sRGB once it reads 128
    expect(isNearColor(rgbAt(pixels, 64, 32, 32), [128, 128, 128], 4), 'the middle of the square').to.be.true;
    expect(isNearColor(rgbAt(pixels, 64, 46, 32), [0, 0, 0]), 'six pixels outside its edge').to.be.true;
  });

  it('composed mode: a rebuild through createBloomOutputNodeBuilder() leaves the texture count of the renderer where the first build left it', async () => {
    await withSquare(
      () => createBloomOutputNodeBuilder({strength: 1, radius: 0, threshold: 0}),
      async ({sr, renderer}) => {
        sr.renderTo(renderer);
        const texturesAfterFirstBuild = renderer.info.memory.textures;

        sr.invalidateOutputNode();
        sr.renderTo(renderer);

        expect(renderer.info.memory.textures).to.equal(texturesAfterFirstBuild);
      },
    );
  });

  /**
   * Draws a mid-gray square through a child with a pipeline of its own under `root`, into a
   * 64 x 64 target, and answers the pixel in its middle. The gray is linear 0.216: encoded to
   * sRGB once it reads 128, encoded twice about 187.
   *
   * @param {(renderer: import('three/webgpu').WebGPURenderer) => RenderPipeline} makeRootPipeline
   * @param {boolean} childComposes whether the child composes its pass through `buildOutputNode`
   * @param {StageRenderTargetPool} [pool] set as `internalTargetPool` on the child and the root
   */
  async function grayThroughNestedPipeline(makeRootPipeline, childComposes, pool) {
    if (pool) keep(pool);
    host = makeContainer({width: 64, height: 64});
    display = new Display(host);
    await display.start();
    assert.exists(display.renderer, 'the renderer of the display after start()');
    const renderer = display.renderer;

    const target = keep(new RenderTarget(64, 64));
    const stage = keep(new Stage2D(new OrthographicProjection('xy|bottom-left')));
    const geometry = keep(new PlaneGeometry(32, 32));
    const material = keep(new MeshBasicMaterial({color: new Color('#808080')}));
    stage.scene.add(new Mesh(geometry, material));

    const child = new StageRenderer().add(stage);
    const childPipeline = keep(new RenderPipeline(renderer));
    child.pipeline = childPipeline;
    if (childComposes) child.buildOutputNode = (passes) => valueAt(passes, 0);

    const root = new StageRenderer().add(child);
    const rootPipeline = keep(makeRootPipeline(renderer));
    // the renderers let go first
    keep(child);
    keep(root);
    root.pipeline = rootPipeline;
    root.outputRenderTarget = target;
    root.resize(64, 64);
    if (pool) {
      child.internalTargetPool = pool;
      root.internalTargetPool = pool;
    }

    root.renderTo(renderer);
    const pixels = await readTargetPixels(renderer, target);

    return rgbAt(pixels, 64, 32, 32);
  }

  it('nested pipelines: a nested pipeline under a composing root applies the output transform once', async () => {
    const rgb = await grayThroughNestedPipeline((renderer) => new RootRenderPipeline(renderer), true);
    expect(isNearColor(rgb, [128, 128, 128], 3), `mid-gray encoded once, got ${rgb}`).to.be.true;
  });

  it('whole-picture mode: a nested pipeline under a whole-picture root applies the output transform once', async () => {
    const rgb = await grayThroughNestedPipeline((renderer) => new RenderPipeline(renderer), false);
    expect(isNearColor(rgb, [128, 128, 128], 3), `mid-gray encoded once, got ${rgb}`).to.be.true;
  });

  it('whole-picture mode: a nested pipeline under a whole-picture root, both on one StageRenderTargetPool, applies the output transform once', async () => {
    const rgb = await grayThroughNestedPipeline((renderer) => new RenderPipeline(renderer), false, new StageRenderTargetPool());
    expect(isNearColor(rgb, [128, 128, 128], 3), `mid-gray encoded once, got ${rgb}`).to.be.true;
  });

  it('whole-picture mode: two renderers of the same size on one StageRenderTargetPool draw through one internal target, each only its own stages', async () => {
    host = makeContainer({width: 64, height: 64});
    display = new Display(host);
    await display.start();
    assert.exists(display.renderer, 'the renderer of the display after start()');
    const renderer = display.renderer;

    // what is kept first is released last: the renderers let go before the pool and the shared parts
    const geometry = keep(new PlaneGeometry(16, 16));
    const material = keep(new MeshBasicMaterial({color: new Color('#0f0')}));
    const pool = keep(new StageRenderTargetPool());

    /**
     * A renderer with a pipeline of its own and a green square at `x`, and the targets its stages
     * were drawn into.
     *
     * @param {number} x
     */
    const makeRenderer = (x) => {
      const stage = keep(new Stage2D(new OrthographicProjection('xy|bottom-left')));
      const mesh = new Mesh(geometry, material);
      mesh.position.x = x;
      stage.scene.add(mesh);

      /** @type {unknown[]} */
      const seen = [];
      const capture = {
        name: 'capture',
        resize() {},
        updateFrame() {},
        /** @param {import('three/webgpu').WebGPURenderer} r */
        renderTo(r) {
          seen.push(r.getRenderTarget());
        },
      };

      const target = keep(new RenderTarget(64, 64));
      const pipeline = keep(new RenderPipeline(renderer));
      const sr = keep(new StageRenderer().add(stage).add(capture));
      sr.pipeline = pipeline;
      sr.outputRenderTarget = target;
      sr.internalTargetPool = pool;
      sr.resize(64, 64);
      return {sr, target, seen};
    };

    const a = makeRenderer(-16);
    const b = makeRenderer(16);

    // two frames by hand, the renderers one after another
    a.sr.renderTo(renderer);
    b.sr.renderTo(renderer);
    a.sr.renderTo(renderer);
    b.sr.renderTo(renderer);

    const pixelsA = await readTargetPixels(renderer, a.target);
    const pixelsB = await readTargetPixels(renderer, b.target);

    const internalRT = a.seen[0];
    assert.exists(internalRT, 'the stages draw into an internal target');
    expect(a.seen, 'a draws once per frame').to.have.length(2);
    expect(b.seen, 'b draws once per frame').to.have.length(2);
    // by identity: a deep comparison would take two targets of the same size for one
    for (const [who, seen] of /** @type {const} */ ([
      ['a', a.seen],
      ['b', b.seen],
    ])) {
      seen.forEach((rt, frame) => expect(rt === internalRT, `${who} in frame ${frame + 1}`).to.be.true);
    }

    // pure green and black, so the color transform of the pipeline does not shift the result
    expect(isNearColor(rgbAt(pixelsA, 64, 16, 32), [0, 255, 0]), 'the square of a in a').to.be.true;
    expect(isNearColor(rgbAt(pixelsA, 64, 48, 32), [0, 0, 0]), 'nothing of b in a').to.be.true;
    expect(isNearColor(rgbAt(pixelsB, 64, 16, 32), [0, 0, 0]), 'nothing of a in b').to.be.true;
    expect(isNearColor(rgbAt(pixelsB, 64, 48, 32), [0, 255, 0]), 'the square of b in b').to.be.true;
  });

  it('whole-picture mode without clear leaves no tint of the renderer clear color in its internal target', async () => {
    host = makeContainer({width: 64, height: 64});
    // a WebGPU clear premultiplies its color only for a renderer with alpha: without it, a clear
    // at alpha 0 keeps the RGB of the clear color. The WebGL2 backend premultiplies always.
    display = new Display(host, {alpha: false});
    await display.start();
    assert.exists(display.renderer, 'the renderer of the display after start()');
    const renderer = display.renderer;
    renderer.setClearColor(new Color('#f00'), 1);

    const target = keep(new RenderTarget(64, 64));
    const stage = keep(new Stage2D(new OrthographicProjection('xy|bottom-left')));
    const geometry = keep(new PlaneGeometry(16, 16));
    const material = keep(new MeshBasicMaterial({color: new Color('#0f0')}));
    const mesh = new Mesh(geometry, material);
    mesh.position.x = -16;
    stage.scene.add(mesh);

    const root = new StageRenderer().add(stage);
    const pipeline = keep(new RenderPipeline(renderer));
    // the renderer lets go first
    keep(root);
    // without the output transform the pipeline hands the RGB of the internal target through as
    // it is, whatever its alpha
    pipeline.outputColorTransform = false;
    root.pipeline = pipeline;
    root.outputRenderTarget = target;
    root.resize(64, 64);

    root.renderTo(renderer);
    const pixels = await readTargetPixels(renderer, target);

    const rgb = rgbAt(pixels, 64, 48, 32);
    expect(isNearColor(rgb, [0, 0, 0]), `where no stage draws, got ${rgb}`).to.be.true;
  });

  for (const alpha of [true, false]) {
    describe(`an opaque clear color of the renderer, ${alpha ? 'with' : 'without'} alpha`, () => {
      /**
       * A display whose renderer clears to opaque red, and `count` stages of the size of a target of
       * 64 x 64 pixels, each with a green square left of the middle.
       *
       * @param {number} count
       */
      async function makeSquares(count) {
        host = makeContainer({width: 64, height: 64});
        display = alpha ? new Display(host) : new Display(host, {alpha: false});
        await display.start();
        assert.exists(display.renderer, 'the renderer of the display after start()');
        const renderer = display.renderer;
        renderer.setClearColor(new Color('#f00'), 1);

        const target = keep(new RenderTarget(64, 64));
        const geometry = keep(new PlaneGeometry(16, 16));
        const material = keep(new MeshBasicMaterial({color: new Color('#0f0')}));
        const stages = Array.from({length: count}, () => {
          const stage = keep(new Stage2D(new OrthographicProjection('xy|bottom-left')));
          const mesh = new Mesh(geometry, material);
          mesh.position.x = -16;
          stage.scene.add(mesh);
          return stage;
        });

        /** Draws the stages through a renderer of their own, composed or not, and reads the target back. */
        const draw = async (/** @type {{composed: boolean}} */ {composed}) => {
          const root = new StageRenderer();
          if (composed) {
            const pipeline = keep(new RootRenderPipeline(renderer));
            // without the output transform the pipeline hands the RGB of the passes through as it is
            pipeline.outputColorTransform = false;
            root.pipeline = pipeline;
          }
          // the renderer lets go first
          keep(root);
          for (const stage of stages) root.add(stage);
          root.outputRenderTarget = target;
          root.resize(64, 64);
          root.renderTo(renderer);
          return readTargetPixels(renderer, target);
        };
        return {stages, draw};
      }

      /** @param {ArrayLike<number>} pixels */
      const expectSquareOnNothing = (pixels) => {
        expect(isNearColor(rgbAt(pixels, 64, 16, 32), [0, 255, 0]), `the square, got ${rgbAt(pixels, 64, 16, 32)}`).to.be.true;
        const rgb = rgbAt(pixels, 64, 48, 32);
        expect(isNearColor(rgb, [0, 0, 0]), `where no stage draws, got ${rgb}`).to.be.true;
      };
      const alphaAt = (/** @type {ArrayLike<number>} */ pixels, /** @type {number} */ x, /** @type {number} */ y) =>
        valueAt(pixels, (y * 64 + x) * 4 + 3);

      it('composed mode: leaves no tint behind the stages of a RootRenderPipeline', async () => {
        const {draw} = await makeSquares(2);
        expectSquareOnNothing(await draw({composed: true}));
      });

      it('composed mode: leaves a stage with a post-process as transparent as without a pipeline', async () => {
        const {stages, draw} = await makeSquares(1);
        const stage = valueAt(stages, 0);
        stage.postProcess = {build: ({pass}) => pass};
        for (const composed of [true, false]) {
          const pixels = await draw({composed});
          expectSquareOnNothing(pixels);
          if (alpha)
            expect(alphaAt(pixels, 48, 32), `the alpha where the stage draws nothing, composed: ${composed}`).to.equal(0);
        }
      });
    });
  }

  it('whole-picture mode with a clear that leaves out the color buffer shows only the content of the current frame', async () => {
    host = makeContainer({width: 64, height: 64});
    display = new Display(host);
    await display.start();
    assert.exists(display.renderer, 'the renderer of the display after start()');
    const renderer = display.renderer;

    const target = keep(new RenderTarget(64, 64));
    const stage = keep(new Stage2D(new OrthographicProjection('xy|bottom-left')));
    const geometry = keep(new PlaneGeometry(16, 16));
    const material = keep(new MeshBasicMaterial({color: new Color('#0f0')}));
    const mesh = new Mesh(geometry, material);
    mesh.position.x = -16;
    stage.scene.add(mesh);

    const root = new StageRenderer().setClearColor(new Color('#000'), 1).add(stage);
    root.clearColorBuffer = false;
    const pipeline = keep(new RenderPipeline(renderer));
    // the renderer lets go first
    keep(root);
    root.pipeline = pipeline;
    root.outputRenderTarget = target;
    root.resize(64, 64);

    root.renderTo(renderer);
    const first = await readTargetPixels(renderer, target);

    mesh.position.x = 16;
    root.renderTo(renderer);
    const second = await readTargetPixels(renderer, target);

    // pure green and black, so the color transform of the pipeline does not shift the result
    expect(isNearColor(rgbAt(first, 64, 16, 32), [0, 255, 0]), 'the content in the first frame').to.be.true;
    expect(isNearColor(rgbAt(second, 64, 16, 32), [0, 0, 0]), 'where the content stood a frame before').to.be.true;
    expect(isNearColor(rgbAt(second, 64, 48, 32), [0, 255, 0]), 'the content in the second frame').to.be.true;
  });

  it('the internal targets have the output buffer type and the samples of the renderer', async () => {
    host = makeContainer({width: 64, height: 64});
    display = new Display(host);
    await display.start();
    assert.exists(display.renderer, 'the renderer of the display after start()');
    const renderer = display.renderer;

    let captured = /** @type {RenderTarget | null} */ (null);
    const stage = {
      name: 'capture',
      resize() {},
      updateFrame() {},
      /** @param {import('three/webgpu').WebGPURenderer} r */
      renderTo(r) {
        captured = r.getRenderTarget();
      },
    };

    const sr = new StageRenderer().add(stage);
    const pipeline = keep(new RenderPipeline(renderer));
    // the renderer lets go first
    keep(sr);
    sr.pipeline = pipeline;
    sr.resize(64, 64);
    sr.renderTo(renderer);

    const internalRT = captured;
    assert.exists(internalRT, 'the stage draws into the internal target');
    expect(internalRT.samples, 'internal target samples').to.equal(renderer.samples);
    expect(internalRT.texture.type, 'internal target type').to.equal(renderer.getOutputBufferType());

    const passRT = /** @type {TextureNode} */ (sr.asPassNode(renderer)).value.renderTarget;
    assert.exists(passRT, 'the target of the pass texture');
    expect(passRT.samples, 'pass target samples').to.equal(renderer.samples);
    expect(passRT.texture.type, 'pass target type').to.equal(renderer.getOutputBufferType());
  });
});
