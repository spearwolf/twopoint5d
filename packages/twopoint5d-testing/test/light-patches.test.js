/** @import {ImpostorSheet} from '@spearwolf/twopoint5d' */
/** @import {Camera, Object3D, WebGPURenderer} from 'three/webgpu' */
import {
  bakeImpostor,
  defineMeshKind,
  defineSprite,
  Display,
  FeatureMeshes,
  FeatureSprites,
  GroundPlacement,
  gridBase,
  ImpostorColor,
  ImpostorHull,
  ImpostorPlacement,
  ImpostorScale,
  ImpostorShadowPass,
  ImpostorSurface,
  ImpostorView,
  InstancePosition,
  impostorLight,
  LightPatches,
  lightPatchesAt,
  QuadBase,
  QuadSize,
  TextureColor,
  Yaw,
} from '@spearwolf/twopoint5d';
import {assert, expect} from 'chai';
import {positionWorld, vec3, vec4} from 'three/tsl';
import {
  BoxGeometry,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  MeshBasicNodeMaterial,
  OrthographicCamera,
  PerspectiveCamera,
  PlaneGeometry,
  RenderTarget,
  Scene,
  Vector3,
} from 'three/webgpu';
import {
  countLit,
  diffPixels,
  disposeDisplay,
  disposeKept,
  disposeObject,
  isNearColor,
  keep,
  makeColorTexture,
  makeContainer,
  readsTopDown,
  renderToPixels,
  rgbAt,
  spawnInstance,
  spawnSprite,
  valueAt,
} from './helpers/fixtures.js';

// 32 world units across 128 pixels: one unit is 4 pixels, and the white square of each form, x and z
// in [-16, 16], fills the view
const TARGET_SIZE = 128;
const PIXELS_PER_UNIT = 4;
const CENTER = TARGET_SIZE / 2;
const SIDE = 32;
// patches of 6 units instead of the 30 of the default: full shade and full light both lie in view
const SCALE = 6;
const PIXELS = TARGET_SIZE * TARGET_SIZE;
const WHITE = [255, 255, 255, 255];

const Ground = defineSprite({
  base: QuadBase,
  features: [InstancePosition, GroundPlacement, QuadSize, TextureColor, LightPatches],
});
const Model = defineMeshKind({features: [InstancePosition, LightPatches]});

/** An orthographic camera above the XZ ground, looking down: a world point `(x, y, z)` lands at `(x, -z)` of the view. */
function makeTopCamera() {
  const half = TARGET_SIZE / PIXELS_PER_UNIT / 2;
  const camera = new OrthographicCamera(-half, half, half, -half, 0.1, 100);
  camera.position.set(0, 10, 0);
  camera.up.set(0, 0, -1);
  camera.lookAt(0, 0, 0);
  return camera;
}

/**
 * How many pixels of a read-back target lie within `tolerance` of `rgb` in every channel.
 *
 * @param {Uint8Array} pixels
 * @param {number[]} rgb
 * @param {number} tolerance
 */
function countNear(pixels, rgb, tolerance) {
  let count = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    if (isNearColor([valueAt(pixels, i), valueAt(pixels, i + 1), valueAt(pixels, i + 2)], rgb, tolerance)) count++;
  }
  return count;
}

describe('light patches — a sprite, a model and a plain plane darken alike', function () {
  /** @type {HTMLElement} */
  let host;
  /** @type {Display} */
  let display;
  /** @type {WebGPURenderer} */
  let renderer;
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
   * The white square three times over: a sprite laid on the ground, a model of a flat plane and a plain
   * plane whose material multiplies white by `lightPatchesAt()` of the sprites' nodes — so a uniform
   * written on the sprites reaches the plane as well.
   */
  function makeForms() {
    const colorMap = keep(makeColorTexture([WHITE]));
    const sprites = keep(new FeatureSprites(Ground, {capacity: 1, textures: {colorMap}}));
    // the quad of QuadBase is centred on its origin: at the origin it covers the square
    const sprite = spawnSprite(sprites);
    sprite.setSize(SIDE, SIDE);
    sprite.setPosition(0, 0, 0);

    const modelGeometry = keep(new PlaneGeometry(SIDE, SIDE).rotateX(-Math.PI / 2));
    const modelMaterial = keep(new MeshBasicMaterial({color: 0xffffff}));
    const meshes = keep(new FeatureMeshes(Model, {parts: [{geometry: modelGeometry, material: modelMaterial}], capacity: 1}));
    spawnInstance(meshes).setPosition(0, 0, 0);

    for (const holder of [sprites, meshes]) holder.setUniform('lightPatchesScale', SCALE);
    sprites.update();
    meshes.update();

    assert.exists(sprites.uniforms, 'the uniforms of the sprites');
    const material = keep(new MeshBasicNodeMaterial());
    material.colorNode = vec4(vec3(lightPatchesAt(positionWorld, sprites.uniforms)), 1);
    const plane = makePlane(material);

    /** Writes a uniform on all three forms. @param {string} name @param {number} x @param {number} [y] */
    const setUniform = (name, x, y) => {
      sprites.setUniform(name, x, y);
      meshes.setUniform(name, x, y);
      sprites.update();
      meshes.update();
    };
    return {sprites, meshes, plane, setUniform};
  }

  /** The plain plane of the square under `material`. @param {MeshBasicNodeMaterial} material */
  function makePlane(material) {
    return new Mesh(keep(new PlaneGeometry(SIDE, SIDE).rotateX(-Math.PI / 2)), material);
  }

  /** `object` alone in a scene of its own, from straight above. @param {Object3D} object */
  function render(object) {
    const scene = new Scene();
    scene.add(object);
    return renderToPixels(renderer, scene, makeTopCamera(), target);
  }

  /**
   * The rgb at the centre of the plain plane under a constant colour: a reference as the target holds it.
   *
   * @param {number} value
   */
  async function referenceOf(value) {
    const material = keep(new MeshBasicNodeMaterial());
    material.colorNode = vec4(value, value, value, 1);
    return rgbAt(await render(makePlane(material)), TARGET_SIZE, CENTER, CENTER);
  }

  it('a sprite, a model and a plain plane under the same patches darken alike', async function () {
    const {sprites, meshes, plane} = makeForms();
    const sprite = await render(sprites);
    const model = await render(meshes);
    const plain = await render(plane);
    const dark = await referenceOf(0.65);
    const white = await referenceOf(1);

    expect(diffPixels(sprite, model, 2).differing, 'the pixels the sprite and the model differ in').to.equal(0);
    expect(diffPixels(sprite, plain, 2).differing, 'the pixels the sprite and the plain plane differ in').to.equal(0);
    const shaded = countNear(sprite, dark, 3);
    const lit = countNear(sprite, white, 2);
    expect(shaded, `the pixels in full shade, at ${dark}`).to.be.at.least(0.05 * PIXELS);
    expect(lit, `the pixels in full light, at ${white}`).to.be.at.least(0.05 * PIXELS);
  });

  it('the patches drift along windDirection by lightPatchesSpeed · time', async function () {
    const {plane, setUniform} = makeForms();
    setUniform('windDirection', 1, 0);
    setUniform('lightPatchesSpeed', 2);
    const before = await render(plane);
    setUniform('time', 2);
    const after = await render(plane);

    // 2 units a second for 2 seconds along +x: 4 units, 16 pixels to the right in the view; the rows
    // are compared to themselves, so the order a backend reads them back in does not matter
    const shift = 4 * PIXELS_PER_UNIT;
    /** @type {string[]} */
    const differing = [];
    for (let y = 0; y < TARGET_SIZE; y++) {
      for (let x = shift; x < TARGET_SIZE; x++) {
        const later = rgbAt(after, TARGET_SIZE, x, y);
        const earlier = rgbAt(before, TARGET_SIZE, x - shift, y);
        if (!isNearColor(later, earlier, 3)) differing.push(`${x}, ${y}: ${later} against ${earlier}`);
      }
    }
    expect(diffPixels(before, after, 2).differing, 'the pixels the drift changes').to.be.above(0);
    expect(differing.slice(0, 5), `the pixels off the earlier ones 16 pixels to the left, of ${differing.length}`).to.deep.equal(
      [],
    );
  });

  it('after ten hours of drift the plane still shows full shade and full light', async function () {
    const {plane, setUniform} = makeForms();
    setUniform('time', 36_000);
    const pixels = await render(plane);
    const dark = await referenceOf(0.65);
    const white = await referenceOf(1);

    const shaded = countNear(pixels, dark, 3);
    const lit = countNear(pixels, white, 2);
    expect(shaded, `the pixels in full shade, at ${dark}`).to.be.at.least(0.05 * PIXELS);
    expect(lit, `the pixels in full light, at ${white}`).to.be.at.least(0.05 * PIXELS);
  });

  it('a zero windDirection holds the patches still', async function () {
    const {plane, setUniform} = makeForms();
    setUniform('windDirection', 0, 0);
    const before = await render(plane);
    setUniform('time', 100);
    const after = await render(plane);

    expect(diffPixels(before, after, 2).differing, 'the pixels a time of 100 changes').to.equal(0);
  });

  it('lightPatchesShade 1 leaves every form white', async function () {
    const {sprites, meshes, plane, setUniform} = makeForms();
    setUniform('lightPatchesShade', 1);
    const white = await referenceOf(1);

    for (const [form, object] of /** @type {const} */ ([
      ['sprite', sprites],
      ['model', meshes],
      ['plain plane', plane],
    ])) {
      const pixels = await render(object);
      expect(countNear(pixels, white, 2), `the white pixels of the ${form}, at ${white}`).to.equal(PIXELS);
    }
  });

  it('draws the same patches on every browser and backend', async function () {
    // The grey of the plain plane at fixed pixels (rows counted from the top of the picture) under the
    // default uniforms: shade, light and the blends between. The integer hash has no browser or GPU of
    // its own, so one table holds for all; each channel is held to ±1.
    /** @type {[number, number, number][]} */
    const pinned = [
      [8, 8, 166],
      [40, 8, 197],
      [56, 8, 250],
      [72, 8, 254],
      [24, 24, 166],
      [72, 24, 249],
      [8, 56, 172],
      [40, 56, 241],
      [56, 56, 235],
      [72, 56, 168],
      [88, 56, 203],
      [104, 56, 209],
      [56, 72, 184],
      [56, 120, 191],
      [88, 120, 243],
      [120, 120, 255],
    ];
    const {plane} = makeForms();
    const pixels = await render(plane);

    const topDown = await readsTopDown(renderer, target);
    for (const [x, y, grey] of pinned) {
      // y counts from the top of the picture, whichever row order the backend read it back in
      const rgb = rgbAt(pixels, TARGET_SIZE, x, topDown ? y : TARGET_SIZE - 1 - y);
      expect(isNearColor(rgb, [grey, grey, grey], 1), `the pixel (${x}, ${y}), grey ${grey}, read ${rgb}`).to.equal(true);
    }
  });
});

describe('light patches — an impostor darkens by the patch at the surface it shows', function () {
  // a white box of 1 × 1.6 × 0.7 under patches of 0.8 units: patch edges run across every side of it, and
  // the quad of the impostor lies up to half a unit off the surface the model shows there
  const IMPOSTOR_SIZE = 256;
  const PATCH_SCALE = 0.8;
  // unlit, so that the colour of either form is its albedo times the light of the patches
  const UnlitImpostor = defineSprite({
    base: gridBase({columns: 1, rows: 8}),
    features: [
      InstancePosition,
      Yaw,
      ImpostorScale,
      ImpostorView,
      ImpostorHull,
      ImpostorSurface,
      ImpostorPlacement,
      ImpostorColor,
      impostorLight({shade: (albedo) => albedo}),
      LightPatches,
    ],
  });
  const BoxModel = defineMeshKind({features: [InstancePosition, LightPatches]});

  /** @type {HTMLElement} */
  let host;
  /** @type {Display} */
  let display;
  /** @type {WebGPURenderer} */
  let renderer;
  /** @type {RenderTarget} */
  let target;
  /** @type {Mesh} */
  let box;
  /** @type {ImpostorSheet} */
  let sheet;

  before(async () => {
    host = makeContainer({width: 64, height: 64});
    display = new Display(host);
    await display.start();
    assert.exists(display.renderer, 'the renderer of the display after start()');
    renderer = display.renderer;
    target = new RenderTarget(IMPOSTOR_SIZE, IMPOSTOR_SIZE);
    box = new Mesh(new BoxGeometry(1, 1.6, 0.7), new MeshBasicMaterial({color: 0xffffff}));
    sheet = await bakeImpostor(renderer, box);
  });

  afterEach(disposeKept);

  after(() => {
    sheet?.dispose();
    if (box) disposeObject(box);
    target?.dispose();
    // not through disposeDisplay(): the hook that reports what it catches has run for the last time
    display?.dispose();
    host?.remove();
  });

  /** A camera 8 radii off the box, from an azimuth and an elevation in degrees. @param {number} azimuth @param {number} elevation */
  function cameraFrom(azimuth, elevation) {
    const camera = new PerspectiveCamera(16, 1, 0.05, 100);
    const direction = new Vector3().setFromSphericalCoords(1, MathUtils.degToRad(90 - elevation), MathUtils.degToRad(azimuth));
    camera.position.copy(direction).multiplyScalar(8 * sheet.radius);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
    return camera;
  }

  /** The box as an impostor and as a model, both at the origin, under patches of `shade`. @param {number} shade */
  function makeForms(shade) {
    const sprites = keep(new FeatureSprites(UnlitImpostor, {capacity: 1, ...sheet.options}));
    spawnSprite(sprites);
    const meshes = keep(new FeatureMeshes(BoxModel, {parts: box, capacity: 1}));
    spawnInstance(meshes).setPosition(0, 0, 0);
    for (const holder of [sprites, meshes]) {
      holder.setUniform('lightPatchesScale', PATCH_SCALE);
      holder.setUniform('lightPatchesShade', shade);
      holder.update();
    }
    return {sprites, meshes};
  }

  /** @param {Object3D} object @param {Camera} camera */
  function draw(object, camera) {
    const scene = new Scene();
    scene.add(object);
    return renderToPixels(renderer, scene, camera, target);
  }

  /**
   * The light each pixel of a form gets: its grey under the patches over its grey under a shade of 1,
   * `NaN` where the form under a shade of 1 is not bright — off the object or on its edge.
   *
   * @param {Uint8Array} shaded
   * @param {Uint8Array} white
   */
  function lightOf(shaded, white) {
    const light = new Float32Array(shaded.length / 4);
    for (let i = 0; i < light.length; i++) {
      const grey = (/** @type {Uint8Array} */ a) => (valueAt(a, i * 4) + valueAt(a, i * 4 + 1) + valueAt(a, i * 4 + 2)) / 3;
      light[i] = grey(white) >= 200 ? grey(shaded) / grey(white) : Number.NaN;
    }
    return light;
  }

  it('an impostor and its model darken alike where a patch edge crosses the object', async function () {
    const [patched, plain] = [makeForms(0.65), makeForms(1)];
    const camera = cameraFrom(35, 30);
    const impostor = lightOf(await draw(patched.sprites, camera), await draw(plain.sprites, camera));
    const model = lightOf(await draw(patched.meshes, camera), await draw(plain.meshes, camera));

    let compared = 0;
    let apart = 0;
    let shaded = 0;
    let lit = 0;
    for (let i = 0; i < model.length; i++) {
      const m = valueAt(model, i);
      const s = valueAt(impostor, i);
      if (Number.isNaN(m) || Number.isNaN(s)) continue;
      compared++;
      apart += Math.abs(m - s);
      if (m < 0.75) shaded++;
      if (m > 0.95) lit++;
    }
    expect(compared, 'the pixels both forms cover').to.be.above(2000);
    expect(shaded, 'the pixels of the model in shade').to.be.above(0.1 * compared);
    expect(lit, 'the pixels of the model in light').to.be.above(0.1 * compared);
    // The mean difference of the light of the two forms, measured on every browser and backend: 0.114
    // where the impostor read the patch at its quad, 0.010 where it reads it at the surface it shows —
    // what is left lies along the edges of the box, where the depth the sheet carries is coarse
    expect(apart / compared, 'the mean difference of the light of impostor and model').to.be.below(0.02);
  });

  it('its shadow pass builds with LightPatches in the kind and throws the shadow of the box', async function () {
    // the shadow alone, in white, on a layer of its own
    const shadowLayer = 1;
    const sprites = keep(new FeatureSprites(UnlitImpostor, {capacity: 1, ...sheet.options, passes: [ImpostorShadowPass]}));
    spawnSprite(sprites);
    const light = new Vector3(0.3, 1, 0.2).normalize();
    sprites.setUniform('lightPatchesScale', PATCH_SCALE);
    sprites.setUniform('shadowLight', light.x, light.y, light.z, 0);
    sprites.setUniform('shadowColor', 1, 1, 1, 1);
    sprites.update();
    assert.exists(sprites.passes['shadow'], 'the shadow pass of the sprites');
    sprites.passes['shadow'].layers.set(shadowLayer);
    const camera = new OrthographicCamera(-2, 2, 2, -2, 0.1, 100);
    camera.position.set(0, 20, 0);
    camera.up.set(0, 0, -1);
    camera.lookAt(0, 0, 0);
    camera.layers.set(shadowLayer);

    // 64 pixels a unit: the box covers 1 × 0.7 units of the ground from above, its shadow more
    expect(countLit(await draw(sprites, camera)), 'the pixels of the shadow').to.be.above(2000);
  });
});
