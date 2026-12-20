/** @import {Display, IMap2DVisibilitor, TexturePackerJsonData, VertexObjectDescription} from '@spearwolf/twopoint5d' */
/** @import {BufferAttribute, Camera, InterleavedBufferAttribute, Object3D, RenderTarget, WebGPURenderer} from 'three/webgpu' */
import {executeServerCommand} from '@web/test-runner-commands';
import {assert, expect} from 'chai';
import {
  FeatureSprites,
  Map2D,
  Map2DTileRenderer,
  OrthographicProjection,
  RepeatingTilesProvider,
  Stage2D,
  TexturedSpriteKind,
  TextureCoords,
  TileSet,
  TileSprites,
  TileSpritesFactory,
  TileSpritesGeometry,
  TileSpritesMaterial,
} from '@spearwolf/twopoint5d';
import {
  Color,
  DataTexture,
  LinearMipmapLinearFilter,
  Mesh,
  MeshBasicMaterial,
  MeshBasicNodeMaterial,
  NearestFilter,
  OrthographicCamera,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  Vector3,
} from 'three/webgpu';

// The fixtures the browser tests build their cases from. A helper that a second test file
// needs moves here instead of being copied.

// --- backend ---

/**
 * The backend this run renders under. Each browser of web-test-runner.config.js pins one before
 * the page loads, and a test file that renders runs under every one of them.
 *
 * @returns {'WebGPU' | 'WebGL2'}
 */
export function expectedBackend() {
  const backend = Reflect.get(globalThis, 'twopoint5dTestBackend');
  if (backend !== 'WebGPU' && backend !== 'WebGL2') {
    throw new Error(`no renderer backend pinned for this run (got ${backend}) — see web-test-runner.config.js`);
  }
  return backend;
}

/**
 * The browser this run happens in and whether its page offered WebGPU before the launcher pinned
 * a backend — `navigator.gpu` is gone from a page pinned to WebGL2. web-test-runner.config.js
 * records both before the page loads.
 *
 * @returns {{product: 'chromium' | 'firefox' | 'webkit', offersWebGPU: boolean}}
 */
export function testBrowser() {
  const browser = Reflect.get(globalThis, 'twopoint5dTestBrowser');
  if (browser === undefined || browser === null) {
    throw new Error(`no browser recorded for this run (got ${browser}) — see web-test-runner.config.js`);
  }
  return browser;
}

// --- containers and displays ---

/**
 * A box of exactly `width` × `height` CSS pixels at the top left of the page, appended to
 * `document.body`. The display measures its container, so nothing — padding, margin, border —
 * may add to that size. `id` names the box for a `resize-to` selector; without one it gets a
 * random id.
 *
 * @param {{width?: number, height?: number, id?: string}} [options]
 */
export function makeContainer({width = 320, height = 200, id} = {}) {
  const el = document.createElement('div');
  el.id = id ?? `fixture-${Math.random().toString(36).slice(2, 8)}`;
  el.style.position = 'absolute';
  el.style.left = '0';
  el.style.top = '0';
  el.style.width = `${width}px`;
  el.style.height = `${height}px`;
  el.style.boxSizing = 'border-box';
  el.style.padding = '0';
  el.style.margin = '0';
  el.style.border = '0';
  document.body.appendChild(el);
  return el;
}

/**
 * A fresh iframe in `document.body` and its document: a document of another realm, with a
 * window of its own. `width` and `height` size the iframe in CSS pixels, without a border, so
 * they are the size of its window; without them the browser's default applies. The caller takes
 * the iframe out again.
 *
 * @param {{width?: number, height?: number}} [options]
 * @returns {{iframe: HTMLIFrameElement, doc: Document}}
 */
export function makeIframeDocument({width, height} = {}) {
  const iframe = document.createElement('iframe');
  iframe.style.border = '0';
  if (width != null) iframe.style.width = `${width}px`;
  if (height != null) iframe.style.height = `${height}px`;
  document.body.appendChild(iframe);
  const doc = iframe.contentDocument;
  assert.exists(doc, 'the document of the iframe');
  return {iframe, doc};
}

// the errors a dispose() threw in the teardown of the running test, for the hook below
/** @type {unknown[]} */
const teardownErrors = [];

/**
 * Teardown must not mask the failure that got it here: no display is fine, and an error
 * `dispose()` throws is held for the hook below, which reports it once the dom is cleaned up — it
 * fails a test that passed and logs it for one that failed. It calls `dispose()` and nothing else —
 * a disposed display refuses `start()`, and a start in the teardown would cost a renderer init per
 * test.
 *
 * @param {Display | undefined} display
 */
export function disposeDisplay(display) {
  if (!display) return;
  try {
    display.dispose();
  } catch (error) {
    teardownErrors.push(error);
  }
}

// Registered on the root suite of every test file that imports this module, so it runs after the
// afterEach hooks of the file's own suites — the dom is cleaned up when it throws
afterEach(function () {
  if (teardownErrors.length === 0) return;
  const errors = teardownErrors.splice(0);
  if (this.currentTest?.state === 'failed') {
    // biome-ignore lint/suspicious/noConsole: the teardown error goes into the log beside the failure it must not mask
    console.error(`dispose() threw in the teardown of "${this.currentTest.fullTitle()}":`, ...errors);
    return;
  }
  // the reporter prints the message alone, so it carries the errors as well
  throw new AggregateError(
    errors,
    `dispose() threw in the teardown of "${this.currentTest?.fullTitle()}": ${errors.map(String).join('; ')}`,
  );
});

// --- what a test builds itself ---

/** @type {{dispose(): unknown}[]} */
const kept = [];

/**
 * Hands `item` back and keeps it for {@link disposeKept}, which the `afterEach` of the suite
 * calls: what a test builds itself — a render target, a pipeline, a geometry, a material,
 * sprites — is released after the test, also when an assertion fails half way through it.
 * Keep a part before what holds it, so that the holder lets go first. A test whose subject is the
 * release of a kept item releases it through {@link release}.
 *
 * @template {{dispose(): unknown}} T
 * @param {T} item
 * @returns {T}
 */
export function keep(item) {
  kept.push(item);
  return item;
}

/**
 * Releases `item` now, as the subject of a test, and takes it off the list of {@link keep}, so
 * that {@link disposeKept} does not release it a second time. An item `keep()` does not hold is
 * released all the same.
 *
 * @template {{dispose(): unknown}} T
 * @param {T} item
 * @returns {ReturnType<T['dispose']>}
 */
export function release(item) {
  const at = kept.lastIndexOf(item);
  if (at >= 0) kept.splice(at, 1);
  return /** @type {ReturnType<T['dispose']>} */ (item.dispose());
}

/**
 * Releases what {@link keep} kept, the last one kept first. Call it in `afterEach` before
 * `disposeDisplay()`: the items were drawn with the renderer of that display. An error a
 * `dispose()` throws is held for the hook above, like one of {@link disposeDisplay}, and the
 * items after it are released all the same.
 */
export function disposeKept() {
  for (let item = kept.pop(); item !== undefined; item = kept.pop()) {
    try {
      item.dispose();
    } catch (error) {
      teardownErrors.push(error);
    }
  }
}

/**
 * Releases the geometries and the materials of the meshes below `object`, `object` included: the
 * model a test builds and bakes itself.
 *
 * @param {Object3D} object
 */
export function disposeObject(object) {
  object.traverse((node) => {
    if (!(node instanceof Mesh)) return;
    node.geometry.dispose();
    for (const material of [node.material].flat()) material.dispose();
  });
}

/**
 * Resolves once renderer.dispose() has settled — the release of a display happens after its dispose() has returned.
 *
 * @param {{dispose(): Promise<void>}} renderer
 * @returns {Promise<void>}
 */
export function whenReleased(renderer) {
  return new Promise((resolve) => {
    const realDispose = renderer.dispose.bind(renderer);
    renderer.dispose = async () => {
      await realDispose();
      resolve();
    };
  });
}

/**
 * Settles with `'frames'` once the page has drawn two animation frames, or with `'no frame'`
 * when they have not come within a second — a page whose requestAnimationFrame has stopped.
 *
 * @returns {Promise<'frames' | 'no frame'>}
 */
export function whenPageAnimates() {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve('no frame'), 1000);
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        clearTimeout(timer);
        resolve('frames');
      });
    });
  });
}

// --- console ---

/**
 * Runs `body` with `console.info` silenced and puts it back afterwards, also when `body` throws or
 * its promise rejects — for a test whose code notes something on the console on purpose, such as
 * the first growth of `FeatureSprites`.
 *
 * @template T
 * @param {() => T | Promise<T>} body
 * @returns {Promise<T>}
 */
export async function withSilencedInfo(body) {
  // biome-ignore lint/suspicious/noConsole: held to be put back, not called
  const info = console.info;
  console.info = () => {};
  try {
    return await body();
  } finally {
    console.info = info;
  }
}

// --- node builds ---

// makes the cache key of every calibration material one three has never seen
let probesBuilt = 0;

/**
 * Counts the node builders three creates for `renderer` until `stop()` — one per shader build of a
 * render object or a compute node — through `renderer.debug.onNodeBuilderCreated`, which three
 * calls at each of them. Before it counts, it has three compile a material no render object has
 * used yet and throws when that build goes uncounted: a count of 0 then says that a frame built
 * nothing, not that the hook went quiet.
 *
 * @param {WebGPURenderer} renderer
 * @returns {Promise<{count: number, stop: () => void}>}
 */
export async function countNodeBuilds(renderer) {
  const previous = renderer.debug.onNodeBuilderCreated;
  const counter = {
    count: 0,
    stop: () => {
      renderer.debug.onNodeBuilderCreated = previous;
    },
  };
  /** @type {NonNullable<typeof previous>} */
  const countAndForward = (builder, object) => {
    counter.count++;
    previous?.(builder, object);
  };

  // a cache key nobody has used: three finds no NodeBuilderState for it and builds one
  const material = new MeshBasicNodeMaterial();
  material.customProgramCacheKey = () => `countNodeBuilds probe ${++probesBuilt}`;
  const geometry = new PlaneGeometry(1, 1);
  const scene = new Scene();
  scene.add(new Mesh(geometry, material));
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 10);
  camera.position.z = 1;

  renderer.debug.onNodeBuilderCreated = countAndForward;
  try {
    // compiles without drawing and leaves the state of the renderer as it was
    await renderer.compileAsync(scene, camera);
  } finally {
    renderer.debug.onNodeBuilderCreated = previous;
    geometry.dispose();
    material.dispose();
  }
  if (counter.count === 0) {
    throw new Error(
      'countNodeBuilds(): three compiled a material it had never seen without a call of renderer.debug.onNodeBuilderCreated, so a count of 0 would prove nothing',
    );
  }

  counter.count = 0;
  renderer.debug.onNodeBuilderCreated = countAndForward;
  return counter;
}

// --- unhandled rejections ---

/**
 * Settles once the browser has reported every rejection that went unhandled before the call. It
 * leaves a rejection of its own unhandled one task later and waits for the browser to report it:
 * the browser reports unhandled rejections in the order they occurred, so the control comes after
 * all of them. The control goes through `twopoint5dExpectRejection()`, which an init script of
 * web-test-runner.config.js puts into the page, and its report reaches neither the console nor the
 * browser logs of the run nor a listener of the test. A browser that reported none would hold the
 * test up until its timeout — red, not green.
 *
 * @returns {Promise<void>}
 */
export function whenRejectionsReported() {
  const expectRejection = Reflect.get(globalThis, 'twopoint5dExpectRejection');
  if (typeof expectRejection !== 'function') {
    throw new Error('no twopoint5dExpectRejection() in this page — see web-test-runner.config.js');
  }
  const control = new Error('the control rejection of whenRejectionsReported()');
  const reported = expectRejection(control);
  setTimeout(() => {
    // left unhandled on purpose: it is the control the hook waits for
    void Promise.reject(control);
  }, 0);
  return reported;
}

// --- input for PanControl2D ---

/**
 * PanControl2D listens on `document`, so a pointer event dispatched on any element
 * bubbles up to it — composed, as a pointer event of the browser is, so from inside a
 * shadow root as well. The element it is dispatched on — `document.body` unless `target`
 * names another — is what the control sees as `event.target`. `isPrimary` is `true`
 * unless named otherwise: the first pointer of its type, which a second finger on a
 * touch screen is not.
 *
 * @param {string} type
 * @param {{x?: number, y?: number, buttons?: number, pointerId?: number, pointerType?: string, isPrimary?: boolean, target?: EventTarget}} [options]
 */
export function pointer(
  type,
  {x = 0, y = 0, buttons = 1, pointerId = 1, pointerType = 'mouse', isPrimary = true, target = document.body} = {},
) {
  target.dispatchEvent(
    new PointerEvent(type, {
      bubbles: true,
      composed: true,
      pointerId,
      isPrimary,
      pointerType,
      buttons,
      clientX: x,
      clientY: y,
    }),
  );
}

/**
 * A key event on `target` — `document` unless another is named —, bubbling and composed,
 * so that it reaches the listener of PanControl2D on `document` from inside a shadow
 * root as well; `init` names the key, usually by `code`.
 *
 * @param {string} type
 * @param {KeyboardEventInit} init
 * @param {EventTarget} [target]
 */
export function key(type, init, target = document) {
  target.dispatchEvent(new KeyboardEvent(type, {bubbles: true, composed: true, ...init}));
}

/** The pan state a PanControl2D writes into: at the origin, at a pixel ratio of 1. */
export function makeState() {
  return {x: 0, y: 0, pixelRatio: 1};
}

// --- vertex objects ---

/**
 * The buffer behind an attribute — an interleaved attribute shares it with its siblings. It
 * carries the version that counts the uploads and the update ranges that steer them.
 *
 * @param {BufferAttribute | InterleavedBufferAttribute} attr
 */
export function bufferOf(attr) {
  return 'isInterleavedBufferAttribute' in attr ? attr.data : attr;
}

/**
 * Reads an attribute back out of the gpu buffer three has uploaded it into.
 *
 * @param {WebGPURenderer} renderer
 * @param {BufferAttribute | InterleavedBufferAttribute} attr what `geometry.getAttribute()` answers
 * @returns {Promise<number[]>}
 */
export async function readBack(renderer, attr) {
  // the types of three take a BufferAttribute alone, whereas getAttribute() answers either kind
  return Array.from(new Float32Array(await renderer.getArrayBufferAsync(/** @type {BufferAttribute} */ (attr))));
}

/** @type {VertexObjectDescription} */
export const quadDescription = {
  vertexCount: 4,
  indices: [0, 1, 2, 0, 2, 3],
  attributes: {position: {components: ['x', 'y', 'z'], type: 'float32', usage: 'dynamic'}},
};

/** @type {VertexObjectDescription} */
export const instancedDescription = {
  attributes: {instanceOffset: {components: ['x', 'y', 'z'], type: 'float32', usage: 'dynamic'}},
};

/**
 * A new vertex object of `pool`. Fails the test where the pool is full and hands out none.
 *
 * @template T
 * @param {{createVO(): T | undefined}} pool
 * @returns {T}
 */
export function spawnVO(pool) {
  const vo = pool.createVO();
  assert.exists(vo, 'a vertex object of a pool with room left');
  return vo;
}

/**
 * A new instance of `meshes`. Fails the test where the pool is full and hands out none.
 *
 * @template {object} T
 * @param {{createInstance(): T | undefined}} meshes
 * @returns {T}
 */
export function spawnInstance(meshes) {
  const instance = meshes.createInstance();
  assert.exists(instance, 'an instance of meshes with room left');
  return instance;
}

/**
 * A new sprite of `sprites`. Fails the test where the mesh is full and hands out none.
 *
 * @template T
 * @param {{createSprite(): T | undefined}} sprites
 * @returns {T}
 */
export function spawnSprite(sprites) {
  const sprite = sprites.createSprite();
  assert.exists(sprite, 'a sprite of a mesh with room left');
  return sprite;
}

// --- map2d ---

/** The tilted camera the map is watched through, looking at `x` on the ground plane from behind and above. */
export function makeCamera(x = 0) {
  const camera = new PerspectiveCamera(75, 1.6, 0.1, 4000);
  camera.position.set(x, 350, 500);
  camera.lookAt(x, 0, 0);
  return camera;
}

/**
 * A map on the XZ ground plane, seen through `visibilitor`, without a loaded texture: the tile set builds its own atlas.
 *
 * @param {IMap2DVisibilitor} visibilitor
 */
export function makeMap(visibilitor) {
  const tileSet = new TileSet(new TextureCoords(0, 0, 256, 256), {tileWidth: 128, tileHeight: 128});
  const tileData = new RepeatingTilesProvider([
    [1, 2],
    [3, 4],
  ]);
  const tileSprites = new TileSprites(new TileSpritesGeometry(512), new TileSpritesMaterial());
  const tileRenderer = new Map2DTileRenderer(new TileSpritesFactory(tileSprites, tileSet, tileData));

  const map2d = new Map2D();
  map2d.tileWidth = 256;
  map2d.tileHeight = 256;
  map2d.xOffset = -128;
  map2d.yOffset = -128;
  map2d.visibilitor = visibilitor;
  map2d.addTileRenderer(tileRenderer);

  return {map2d, tileSprites, tileRenderer};
}

// --- stages that fill a rect ---

/**
 * A stage that fills rects of its picture and draws nothing elsewhere: a mask stage clears nothing
 * and draws its shapes onto transparent black. The picture is `size` × `size` units on as many
 * pixels. A `rect` is `{x, y, width, height}` in units from the bottom left corner of the picture
 * (the projection puts its origin in the middle). With a `color` the stage fills `rect` with it at
 * `opacity`, or the whole picture without a `rect`; without a `color` it starts empty. `fill()`
 * adds a further rect, `material` is the one of the first; without a `color` it is `undefined`.
 * The meshes, the geometries and the materials go into {@link keep}, the stage as well — release
 * them with {@link disposeKept}.
 *
 * @param {string} name
 * @param {string | undefined} color
 * @param {{opacity?: number, rect?: {x: number, y: number, width: number, height: number}, size?: number}} [options]
 */
export function makeFilledStage(name, color, {opacity = 1, rect, size = 64} = {}) {
  const stage = keep(new Stage2D(new OrthographicProjection('xy|bottom-left')));
  stage.name = name;
  /** @type {Mesh<PlaneGeometry, MeshBasicMaterial>[]} */
  const meshes = [];
  /** @param {string} fillColor @param {number} fillOpacity @param {{x: number, y: number, width: number, height: number}} area */
  const fill = (fillColor, fillOpacity, area) => {
    const material = keep(
      new MeshBasicMaterial({color: new Color(fillColor), transparent: fillOpacity < 1, opacity: fillOpacity}),
    );
    const mesh = new Mesh(keep(new PlaneGeometry(area.width, area.height)), material);
    mesh.position.set(area.x + area.width / 2 - size / 2, area.y + area.height / 2 - size / 2, 0);
    stage.scene.add(mesh);
    meshes.push(mesh);
    return mesh;
  };
  if (color !== undefined) fill(color, opacity, rect ?? {x: 0, y: 0, width: size, height: size});
  return {stage, fill, meshes, material: meshes[0]?.material};
}

// --- sprites and pixels ---

/**
 * The world point `(x, y, z)` as `camera` sees it, in the normalized device coordinates a
 * `SpritePicker` takes: from -1 to 1, `y` up.
 *
 * @param {Camera} camera
 * @param {number} x
 * @param {number} y
 */
export function pointerAt(camera, x, y, z = 0) {
  // project() reads the inverse of the world matrix, which lookAt() and a moved position leave stale
  camera.updateMatrixWorld();
  const ndc = new Vector3(x, y, z).project(camera);
  return {x: ndc.x, y: ndc.y};
}

/**
 * A texture of the given texels, row by row from the first, each an `[r, g, b, a]` of 0 … 255.
 * A `DataTexture` samples with `NearestFilter` and builds no mipmaps, so a texel comes out of the
 * shader as it went in.
 *
 * @param {number[][]} texels
 * @param {number} [width]
 * @param {number} [height]
 */
export function makeColorTexture(texels, width = texels.length, height = 1) {
  const texture = new DataTexture(new Uint8Array(texels.flat()), width, height);
  texture.needsUpdate = true;
  return texture;
}

/**
 * A checkerboard of 4 × 4 red and green texels with mipmaps, for drawing magnified: every texel is
 * drawn by nearest, and only the smallest mip levels show the mix of the two colors — a seam of a
 * mip level picked too small at the wrap of a repeat shows as pixels {@link countMixed} counts. The
 * caller disposes it.
 */
export function makeMipmappedChecker() {
  const red = [255, 0, 0, 255];
  const green = [0, 255, 0, 255];
  const texels = Array.from({length: 16}, (_, i) => (((i % 4) + Math.floor(i / 4)) % 2 ? green : red));
  const texture = makeColorTexture(texels, 4, 4);
  texture.generateMipmaps = true;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = NearestFilter;
  return texture;
}

/**
 * How many lit pixels of a read-back target are neither red nor green: the seam of a mip level picked too small.
 *
 * @param {ArrayLike<number>} pixels
 * @returns {number}
 */
export function countMixed(pixels) {
  let mixed = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    const rgb = [valueAt(pixels, i), valueAt(pixels, i + 1), valueAt(pixels, i + 2)];
    if (isNearColor(rgb, [0, 0, 0])) continue;
    if (!isNearColor(rgb, [255, 0, 0], 8) && !isNearColor(rgb, [0, 255, 0], 8)) mixed++;
  }
  return mixed;
}

/**
 * A sheet that holds an image twice: upright at `(0, 0)`, and right beside it at `(width, 0)` turned by 90°
 * clockwise, the way TexturePacker lays a sprite with `rotated: true` into its sheet — the pixel `(px, py)`
 * of the image lies at `(width + height - 1 - py, px)` there, so the top edge of the image runs down the
 * right column of the turned copy. The sheet is `width + height` texels wide and `max(width, height)`
 * high, a texel neither copy covers is black with an alpha of 0, and it samples as
 * {@link makeColorTexture} does.
 *
 * `json` is the TexturePacker json of the sheet, for `TexturePackerJson.parse()`: the frame `upright`
 * and the frame `turned`, which carries `rotated: true` and — as TexturePacker writes it — the measures
 * of the image in `w` and `h`, while its area in the sheet is `h` wide and `w` high.
 *
 * @param {number[][]} texels the image, row by row from the first, each an `[r, g, b, a]` of 0 … 255
 * @param {number} width
 * @param {number} height
 * @returns {{texture: DataTexture, json: TexturePackerJsonData}}
 */
export function makeSheetWithTurnedCopy(texels, width, height) {
  const sheetWidth = width + height;
  const sheetHeight = Math.max(width, height);
  const sheet = Array.from({length: sheetWidth * sheetHeight}, () => [0, 0, 0, 0]);
  for (let py = 0; py < height; py++) {
    for (let px = 0; px < width; px++) {
      const texel = valueAt(texels, py * width + px);
      sheet[py * sheetWidth + px] = texel;
      sheet[px * sheetWidth + (width + height - 1 - py)] = texel;
    }
  }
  return {
    texture: makeColorTexture(sheet, sheetWidth, sheetHeight),
    json: {
      frames: {
        upright: {frame: {x: 0, y: 0, w: width, h: height}},
        turned: {frame: {x: width, y: 0, w: width, h: height}, rotated: true},
      },
      meta: {image: 'sheet.png', size: {w: sheetWidth, h: sheetHeight}},
    },
  };
}

/**
 * A sheet of 8 × 4 texels and its TexturePacker json. The frame `reference` is the untrimmed sprite,
 * 5 × 4 texels at `(0, 0)` with a red texel at `(1, 2)` and a green one at `(2, 2)` and nothing else.
 * The frame `trimmed` is the same sprite with its transparent border cut off: the red and the green
 * texel, 2 × 1 at `(5, 0)`. The frame `trimmed-turned` is `trimmed` laid into the sheet turned by 90°
 * clockwise, the way TexturePacker does it — 1 × 2 at `(7, 0)`, red above green.
 *
 * Both trimmed frames lie at `(1, 2)` in a sprite of 5 × 4, which makes their margins
 * `[0.2, 0.5, 0.4, 0.25]`: four different values, so that a mix-up of two sides shows.
 */
export function makeTrimmedSheet() {
  const width = 8;
  const height = 4;
  const texels = Array.from({length: width * height}, () => [0, 0, 0, 0]);
  /** @param {number} x @param {number} y @param {number[]} color */
  const put = (x, y, color) => {
    texels[y * width + x] = color;
  };

  const red = [255, 0, 0, 255];
  const green = [0, 255, 0, 255];
  put(1, 2, red);
  put(2, 2, green);

  put(5, 0, red);
  put(6, 0, green);

  put(7, 0, red);
  put(7, 1, green);

  const trim = {trimmed: true, spriteSourceSize: {x: 1, y: 2, w: 2, h: 1}, sourceSize: {w: 5, h: 4}};

  return {
    texture: makeColorTexture(texels, width, height),
    json: {
      frames: {
        reference: {frame: {x: 0, y: 0, w: 5, h: 4}},
        trimmed: {frame: {x: 5, y: 0, w: 2, h: 1}, ...trim},
        'trimmed-turned': {frame: {x: 7, y: 0, w: 2, h: 1}, rotated: true, ...trim},
      },
      meta: {image: 'sheet.png', size: {w: width, h: height}},
    },
  };
}

/**
 * Reads all of `target` back: four bytes per pixel — red, green, blue, alpha —, row after row
 * with nothing between them, which is what rgbAt() and the other pixel helpers read. A read-back
 * that holds anything else — a target of another format, rows a backend has padded — throws,
 * so that a helper fails instead of reading the wrong pixel.
 *
 * @param {WebGPURenderer} renderer
 * @param {RenderTarget} target
 * @returns {Promise<Uint8Array>}
 */
export async function readTargetPixels(renderer, target) {
  const pixels = await renderer.readRenderTargetPixelsAsync(target, 0, 0, target.width, target.height);
  const bytes = target.width * target.height * 4;
  if (!(pixels instanceof Uint8Array) || pixels.length !== bytes) {
    throw new Error(
      `readTargetPixels(): the read-back of a target of ${target.width} × ${target.height} is a ${pixels.constructor.name} of ${pixels.length}, not the ${bytes} bytes of rows packed tightly at four bytes per pixel`,
    );
  }
  return pixels;
}

/**
 * Renders `scene` through `camera` into `target` on an opaque black background and reads the
 * target back through {@link readTargetPixels}: four bytes per pixel, red, green, blue, alpha.
 *
 * @param {WebGPURenderer} renderer
 * @param {Scene} scene
 * @param {Camera} camera
 * @param {RenderTarget} target
 * @returns {Promise<Uint8Array>}
 */
export async function renderToPixels(renderer, scene, camera, target) {
  renderer.setClearColor(0x000000, 1);
  renderer.setRenderTarget(target);
  try {
    renderer.render(scene, camera);
  } finally {
    renderer.setRenderTarget(null);
  }
  return readTargetPixels(renderer, target);
}

/**
 * The entry at `index` of `values`. Throws a `RangeError` that names the index and the length
 * where there is none: a helper handed measures that do not fit the pixels or texels it reads
 * fails there, instead of computing on `undefined`.
 *
 * @template T
 * @param {ArrayLike<T>} values
 * @param {number} index
 * @returns {T}
 */
export function valueAt(values, index) {
  const value = values[index];
  if (value === undefined) throw new RangeError(`valueAt: index ${index} lies outside the ${values.length} entries`);
  return value;
}

/**
 * The `[r, g, b]` of the pixel at `x`, `y` of a read-back target `size` pixels wide.
 *
 * The pixels are read at a row length of `size * 4` bytes, as tightly packed as
 * {@link readTargetPixels} checks them.
 *
 * @param {ArrayLike<number>} pixels
 * @param {number} size
 * @param {number} x
 * @param {number} y
 * @returns {[number, number, number]}
 */
export function rgbAt(pixels, size, x, y) {
  const i = (y * size + x) * 4;
  return [valueAt(pixels, i), valueAt(pixels, i + 1), valueAt(pixels, i + 2)];
}

/**
 * A screenshot of the page, or of the `clip` of it in CSS pixels: what the compositor shows, as
 * the `ImageData` of a canvas — four bytes per pixel, the first row at the top. The pages of the
 * launchers have a `devicePixelRatio` of 1, so a CSS pixel is a pixel of the screenshot.
 *
 * A read of a canvas from the page — `drawImage()`, `readPixels()`, a read-back of a target —
 * reads the drawing buffer or a target, never the picture a frame that drew nothing has left on
 * the screen. The server command behind this is `page-screenshot` in web-test-runner.config.js.
 *
 * @param {{x: number, y: number, width: number, height: number}} [clip]
 * @returns {Promise<ImageData>}
 */
export async function pageScreenshot(clip) {
  const base64 = /** @type {string} */ (await executeServerCommand('page-screenshot', {clip}));
  const png = await (await fetch(`data:image/png;base64,${base64}`)).blob();
  // the bytes as the PNG has them: no conversion into the color space of the page, no premultiply
  const bitmap = await createImageBitmap(png, {colorSpaceConversion: 'none', premultiplyAlpha: 'none'});
  try {
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext('2d', {willReadFrequently: true});
    assert.exists(ctx, 'the 2d context of the canvas the screenshot is drawn into');
    ctx.drawImage(bitmap, 0, 0);
    return ctx.getImageData(0, 0, bitmap.width, bitmap.height);
  } finally {
    bitmap.close();
  }
}

/**
 * Whether every channel of `rgb` lies within `tolerance` of the one in `expected`.
 *
 * @param {number[]} rgb
 * @param {ArrayLike<number>} expected
 * @param {number} [tolerance]
 * @returns {boolean}
 */
export function isNearColor(rgb, expected, tolerance = 2) {
  return rgb.every((value, i) => Math.abs(value - valueAt(expected, i)) <= tolerance);
}

/**
 * How many pixels of a read-back target have the color `rgb`, within the tolerance of {@link isNearColor}.
 *
 * @param {ArrayLike<number>} pixels
 * @param {number[]} rgb
 * @returns {number}
 */
export function countColor(pixels, rgb) {
  let count = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    if (isNearColor([valueAt(pixels, i), valueAt(pixels, i + 1), valueAt(pixels, i + 2)], rgb)) count++;
  }
  return count;
}

/**
 * Whether the pixel at byte offset `i` is brighter than the black clear color in any channel, by more than 16.
 *
 * @param {ArrayLike<number>} pixels
 * @param {number} i
 * @returns {boolean}
 */
export function isLitAt(pixels, i) {
  return valueAt(pixels, i) > 16 || valueAt(pixels, i + 1) > 16 || valueAt(pixels, i + 2) > 16;
}

/**
 * How many pixels of a read-back target are lit: brighter than the black clear color in any
 * channel, by more than 16. Independent of the order in which a backend reads the rows back.
 *
 * @param {ArrayLike<number>} pixels
 * @returns {number}
 */
export function countLit(pixels) {
  let lit = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    if (isLitAt(pixels, i)) lit++;
  }
  return lit;
}

/**
 * How many pixels of a read-back target are dark: no brighter than the black clear color in any
 * channel, by more than 16 — on a white ground, the pixels of a black shadow. Independent of the
 * order in which a backend reads the rows back.
 *
 * @param {ArrayLike<number>} pixels
 * @returns {number}
 */
export function countDark(pixels) {
  return pixels.length / 4 - countLit(pixels);
}

/**
 * Compares two read-back targets of the same size pixel by pixel: `lit` counts the pixels of `a`
 * brighter than the clear color, `differing` the pixels where any channel differs by more than
 * `tolerance`. Independent of the order in which a backend reads the rows back. For a count of the
 * lit pixels without a comparison, {@link countLit} does it.
 *
 * @param {ArrayLike<number>} a
 * @param {ArrayLike<number>} b
 * @param {number} [tolerance]
 * @returns {{lit: number, differing: number}}
 */
export function diffPixels(a, b, tolerance = 2) {
  let lit = 0;
  let differing = 0;
  for (let i = 0; i < a.length; i += 4) {
    if (isLitAt(a, i)) lit++;
    if (
      Math.abs(valueAt(a, i) - valueAt(b, i)) > tolerance ||
      Math.abs(valueAt(a, i + 1) - valueAt(b, i + 1)) > tolerance ||
      Math.abs(valueAt(a, i + 2) - valueAt(b, i + 2)) > tolerance
    ) {
      differing++;
    }
  }
  return {lit, differing};
}

/**
 * An orthographic camera on a target `size` pixels square, `pixelsPerUnit` pixels to the unit,
 * that looks at the origin from in front and above, along `(0, -4, -3)`: the view of a sprite that
 * stands upright on the XZ ground and faces `+z`. A world point `(x, y, z)` lands at
 * `(x, 0.6 y - 0.8 z)` of the view, in world units from its centre — the coordinates of
 * {@link compareWithModel}.
 *
 * @param {number} size
 * @param {number} pixelsPerUnit
 */
export function makeCameraAboveGround(size, pixelsPerUnit) {
  const half = size / pixelsPerUnit / 2;
  const camera = new OrthographicCamera(-half, half, half, -half, 0.1, 100);
  camera.position.set(0, 8, 6);
  camera.lookAt(0, 0, 0);
  return camera;
}

/**
 * Whether `renderer` reads a target back from its top row down — WebGPU does, WebGL 2 reads from
 * the bottom up. A sprite above the middle of `target`, one unit a pixel, answers it.
 *
 * It needs a square target, `target.width` pixels to a side. The probe sprites are released when
 * the render throws as well.
 *
 * @param {WebGPURenderer} renderer
 * @param {RenderTarget} target
 * @returns {Promise<boolean>}
 */
export async function readsTopDown(renderer, target) {
  const size = target.width;
  const sprites = new FeatureSprites(TexturedSpriteKind, {capacity: 1});
  let pixels;
  try {
    const sprite = spawnSprite(sprites);
    sprite.setSize(4, 4);
    sprite.setPosition(0, size / 4, 0);
    const scene = new Scene();
    scene.add(sprites);
    sprites.update();
    const camera = new OrthographicCamera(-size / 2, size / 2, size / 2, -size / 2, 0.1, 100);
    camera.position.z = 10;
    pixels = await renderToPixels(renderer, scene, camera, target);
  } finally {
    sprites.dispose();
  }

  const upperRow = size / 2 - size / 4;
  const upper = !isNearColor(rgbAt(pixels, size, size / 2, upperRow), [0, 0, 0]);
  const lower = !isNearColor(rgbAt(pixels, size, size / 2, size - 1 - upperRow), [0, 0, 0]);
  if (upper === lower) throw new Error('readsTopDown: the probe sprite shows in both or neither of the two rows it may land in');
  return upper;
}

/**
 * The colors at the middles of the cells of a sprite `columns × rows` units large whose middle is at
 * `(x, y)`, row by row from the top of the picture, on a target `size` pixels square drawn at
 * `pixelsPerUnit` pixels to the unit around the origin — `topDown` is the row order the backend read
 * the target back in (see {@link readsTopDown}).
 *
 * @param {ArrayLike<number>} pixels
 * @param {number} size
 * @param {number} pixelsPerUnit
 * @param {boolean} topDown
 * @param {number} x
 * @param {number} y
 * @param {number} columns
 * @param {number} rows
 * @returns {number[][][]}
 */
export function cellColors(pixels, size, pixelsPerUnit, topDown, x, y, columns, rows) {
  const center = size / 2;
  /** @type {number[][][]} */
  const colors = [];
  for (let row = 0; row < rows; row++) {
    /** @type {number[][]} */
    const line = [];
    for (let column = 0; column < columns; column++) {
      const px = Math.floor(center + (x + column - (columns - 1) / 2) * pixelsPerUnit);
      const fromTop = Math.floor(center - (y + (rows - 1) / 2 - row) * pixelsPerUnit);
      line.push(rgbAt(pixels, size, px, topDown ? fromTop : size - 1 - fromTop));
    }
    colors.push(line);
  }
  return colors;
}

/**
 * The cells of {@link cellColors} mirrored left for right.
 *
 * @param {number[][][]} cells
 */
export const mirroredX = (cells) => cells.map((line) => [...line].reverse());

/**
 * The cells of {@link cellColors} mirrored upside down.
 *
 * @param {number[][][]} cells
 */
export const mirroredY = (cells) => [...cells].reverse();

/**
 * Holds the cells of {@link cellColors} to `expected`, cell by cell; the reference has to light more than one cell.
 *
 * @param {number[][][]} actual
 * @param {number[][][]} expected
 * @param {string} what
 */
export function expectSameCells(actual, expected, what) {
  expect(
    expected.flat().filter((rgb) => !isNearColor(rgb, [0, 0, 0])),
    `the cells of the reference of ${what} that are lit`,
  ).to.have.length.above(1);
  actual.forEach((line, row) =>
    line.forEach((rgb, column) => {
      const cell = valueAt(valueAt(expected, row), column);
      expect(rgb, `${what}: cell (${column}, ${row}) against ${cell}`).to.satisfy((/** @type {number[]} */ c) =>
        isNearColor(c, cell),
      );
    }),
  );
}

/**
 * Holds a read-back target to a model of the picture. `colorAt(x, y)` answers the color the model
 * shows at the point `(x, y)` of the view, in world units from its centre, `y` upwards — one of a
 * few `[r, g, b, a]` constants, compared by identity. A pixel whose centre lies closer than
 * `edgeMargin` pixels to an edge of the model is left out: rasterisation may put it on either side.
 * `topDown` is the row order the backend read the target back in (see {@link readsTopDown}).
 *
 * Answers how many pixels it checked, how many of those the model lights — where it answers
 * anything but `black` — and the ones that differ.
 *
 * It needs a square target, `size` pixels to a side.
 *
 * @param {ArrayLike<number>} pixels
 * @param {{
 *   size: number,
 *   pixelsPerUnit: number,
 *   topDown: boolean,
 *   black: number[],
 *   colorAt: (x: number, y: number) => number[],
 *   edgeMargin?: number,
 * }} model
 * @returns {{checked: number, lit: number, differing: string[]}}
 */
export function compareWithModel(pixels, {size, pixelsPerUnit, topDown, black, colorAt, edgeMargin = 0.75}) {
  /** @type {[number, number][]} */
  const ring = Array.from({length: 16}, (_, i) => [Math.cos((i * Math.PI) / 8), Math.sin((i * Math.PI) / 8)]);
  /** @param {number} px @param {number} py */
  const viewAt = (px, py) => colorAt((px - size / 2) / pixelsPerUnit, (size / 2 - py) / pixelsPerUnit);
  let checked = 0;
  let lit = 0;
  /** @type {string[]} */
  const differing = [];
  for (let row = 0; row < size; row++) {
    for (let column = 0; column < size; column++) {
      // row counts from the top of the picture
      const expected = viewAt(column + 0.5, row + 0.5);
      const unambiguous = ring.every(
        ([dx, dy]) => viewAt(column + 0.5 + dx * edgeMargin, row + 0.5 + dy * edgeMargin) === expected,
      );
      if (!unambiguous) continue;
      checked++;
      if (expected !== black) lit++;
      const rgb = rgbAt(pixels, size, column, topDown ? row : size - 1 - row);
      if (!isNearColor(rgb, expected)) differing.push(`(${column}, ${row}) ${rgb} for ${expected.slice(0, 3)}`);
    }
  }
  return {checked, lit, differing};
}

/**
 * The width and height, in pixels, of the box around every pixel the sprite covered.
 *
 * It needs a square target, `size` pixels to a side.
 *
 * @param {ArrayLike<number>} pixels
 * @param {number} size
 * @returns {{width: number, height: number}}
 */
export function coveredBox(pixels, size) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // the clear color is black, and every sprite these tests measure draws brighter than that
      if (valueAt(pixels, (y * size + x) * 4) > 16) {
        minX = Math.min(minX, x);
        minY = Math.min(minY, y);
        maxX = Math.max(maxX, x);
        maxY = Math.max(maxY, y);
      }
    }
  }
  if (maxX < minX) return {width: 0, height: 0};
  return {width: maxX - minX + 1, height: maxY - minY + 1};
}
