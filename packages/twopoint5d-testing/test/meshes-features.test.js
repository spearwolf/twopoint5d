/** @import {WebGPURenderer} from 'three/webgpu' */
import {
  defineMeshKind,
  defineSprite,
  Display,
  Dissolve,
  Fade,
  FeatureMeshes,
  FeatureSprites,
  FlatPlacement,
  Flash,
  InstancePosition,
  InstanceScale,
  QuadBase,
  QuadSize,
  TextureColor,
  Tint,
  Visible,
  wave,
  Yaw,
} from '@spearwolf/twopoint5d';
import {assert, expect} from 'chai';
import {
  BoxGeometry,
  BufferGeometry,
  DirectionalLight,
  Float32BufferAttribute,
  MeshBasicMaterial,
  MeshLambertMaterial,
  OrthographicCamera,
  RenderTarget,
  Scene,
  SphereGeometry,
} from 'three/webgpu';
import {
  compareWithModel,
  countColor,
  countLit,
  disposeDisplay,
  disposeKept,
  isLitAt,
  isNearColor,
  keep,
  makeColorTexture,
  makeContainer,
  readsTopDown,
  renderToPixels,
  rgbAt,
  spawnSprite,
} from './helpers/fixtures.js';

// 8 world units across 64 pixels: one unit is 8 pixels
const TARGET_SIZE = 64;
const PIXELS_PER_UNIT = 8;
const CENTER = TARGET_SIZE / 2;
const BLACK = [0, 0, 0, 255];
const WHITE = [255, 255, 255, 255];

const PlacedKind = defineMeshKind({features: [InstancePosition, Yaw, InstanceScale, Visible]});
const TintedKind = defineMeshKind({features: [InstancePosition, Tint]});
const FadingKind = defineMeshKind({features: [InstancePosition, Fade, Flash]});
const DissolvingKind = defineMeshKind({features: [InstancePosition, Dissolve]});
const DissolvingSpriteKind = defineSprite({
  base: QuadBase,
  features: [InstancePosition, FlatPlacement, QuadSize, TextureColor, Dissolve],
});
const SwayingKind = defineMeshKind({features: [InstancePosition, wave({weight: 'height'})]});
// what an impostor is placed as: a quad standing on its foot, flat in the XY plane
const SwayingSpriteKind = defineSprite({
  base: QuadBase,
  features: [InstancePosition, FlatPlacement, QuadSize, TextureColor, wave({weight: 'height'})],
});

/**
 * A new instance of `meshes`. Fails the test where the pool is full and hands out none.
 *
 * @template {object} T
 * @param {{createInstance(): T | undefined}} meshes
 * @returns {T}
 */
function spawnInstance(meshes) {
  const instance = meshes.createInstance();
  assert.exists(instance, 'an instance of meshes with room left');
  return instance;
}

describe('meshes — the sprite features on models', function () {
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

  /** An orthographic camera on the XY plane, looking along -z: a world point `(x, y)` lands `(x, y)` units from the centre. */
  function makeFrontCamera() {
    const half = TARGET_SIZE / PIXELS_PER_UNIT / 2;
    const camera = new OrthographicCamera(-half, half, half, -half, 0.1, 100);
    camera.position.z = 10;
    return camera;
  }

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
   * The pixel of the world point `(x, y)` under {@link makeFrontCamera}, in the row order the
   * backend read the target back in.
   *
   * @param {Uint8Array} pixels
   * @param {boolean} topDown
   * @param {number} x
   * @param {number} y
   */
  function frontRgbAt(pixels, topDown, x, y) {
    const fromTop = Math.floor(CENTER - y * PIXELS_PER_UNIT);
    return rgbAt(pixels, TARGET_SIZE, Math.floor(CENTER + x * PIXELS_PER_UNIT), topDown ? fromTop : TARGET_SIZE - 1 - fromTop);
  }

  /**
   * Which pixels of a read-back target are lit, one flag per pixel.
   *
   * @param {Uint8Array} pixels
   */
  function coverage(pixels) {
    return Array.from({length: pixels.length / 4}, (_, i) => isLitAt(pixels, i * 4));
  }

  it('draws 1 000 instances of a three-part model in 3 draw calls', function () {
    const geometries = [new BoxGeometry(0.2, 0.2, 0.2), new SphereGeometry(0.1), new BoxGeometry(0.1, 0.3, 0.1)].map(keep);
    const material = keep(new MeshBasicMaterial({color: 0xffffff}));
    const meshes = keep(
      new FeatureMeshes(PlacedKind, {parts: geometries.map((geometry) => ({geometry, material})), capacity: 1000}),
    );
    for (let i = 0; i < 1000; i++) {
      spawnInstance(meshes).setPosition((i % 32) / 8 - 2, Math.floor(i / 32) / 8 - 2, 0);
    }

    const scene = new Scene();
    scene.add(meshes);
    meshes.update();
    renderer.setRenderTarget(target);
    try {
      renderer.info.reset();
      renderer.render(scene, makeFrontCamera());
    } finally {
      renderer.setRenderTarget(null);
    }

    expect(renderer.info.render.drawCalls, 'the draw calls of one render').to.equal(3);
  });

  it('places an instance by position, yaw and scale as an impostor stands', async function () {
    const topDown = await readsTopDown(renderer, target);
    // a unit box whose middle lies half a unit along +x: a turn shows from above
    const geometry = keep(new BoxGeometry(1, 1, 1).translate(0.5, 0, 0));
    const material = keep(new MeshBasicMaterial({color: 0xffffff}));
    const meshes = keep(new FeatureMeshes(PlacedKind, {parts: [{geometry, material}], capacity: 1}));
    const box = spawnInstance(meshes);
    box.setPosition(2, 0, 0);
    box.yaw = Math.PI / 2;
    box.scale = 2;

    const scene = new Scene();
    scene.add(meshes);
    meshes.update();
    const pixels = await renderToPixels(renderer, scene, makeTopCamera(), target);

    // scaled: x in [0, 2], z in [-1, 1]; turned by π/2 as Object3D.rotation.y turns, (x, z) → (z, -x):
    // x in [-1, 1], z in [-2, 0]; moved: x in [1, 3], z in [-2, 0] — (x, -z) of the view
    const {checked, lit, differing} = compareWithModel(pixels, {
      size: TARGET_SIZE,
      pixelsPerUnit: PIXELS_PER_UNIT,
      topDown,
      black: BLACK,
      colorAt: (x, y) => (x > 1 && x < 3 && y > 0 && y < 2 ? WHITE : BLACK),
    });
    expect(lit, 'the pixels the model of the box lights').to.be.above(0);
    expect(checked, 'the pixels checked').to.be.above(lit);
    expect(differing, 'the pixels that differ from the model of the box').to.deep.equal([]);
  });

  it('a turned model is lit from the same side', async function () {
    const topDown = await readsTopDown(renderer, target);
    const geometry = keep(new BoxGeometry(2, 2, 2));
    const material = keep(new MeshLambertMaterial({color: 0xffffff}));
    const meshes = keep(new FeatureMeshes(PlacedKind, {parts: [{geometry, material}], capacity: 2}));
    const unturned = spawnInstance(meshes);
    unturned.setPosition(-2, 0, 0);
    // the face of -z, unturned facing away from the light, faces it once turned
    const turned = spawnInstance(meshes);
    turned.setPosition(2, 0, 0);
    turned.yaw = Math.PI;

    const scene = new Scene();
    scene.add(meshes);
    // along -z, from the camera's side: only a face whose normal is +z in the world is lit
    const light = new DirectionalLight(0xffffff, 2);
    light.position.set(0, 0, 10);
    scene.add(light);
    meshes.update();
    const pixels = await renderToPixels(renderer, scene, makeFrontCamera(), target);

    const unturnedRgb = frontRgbAt(pixels, topDown, -2, 0);
    const turnedRgb = frontRgbAt(pixels, topDown, 2, 0);
    expect(unturnedRgb[0], `the face of the unturned box towards the light is lit: ${unturnedRgb}`).to.be.above(16);
    expect(isNearColor(turnedRgb, unturnedRgb, 3), `the turned box ${turnedRgb} against the unturned ${unturnedRgb}`).to.be.true;
  });

  it('Visible hides an instance', async function () {
    const topDown = await readsTopDown(renderer, target);
    const geometry = keep(new BoxGeometry(2, 2, 2));
    const material = keep(new MeshBasicMaterial({color: 0xffffff}));
    const meshes = keep(new FeatureMeshes(PlacedKind, {parts: [{geometry, material}], capacity: 2}));
    const shown = spawnInstance(meshes);
    shown.setPosition(-2, 0, 0);
    const hidden = spawnInstance(meshes);
    hidden.setPosition(2, 0, 0);
    hidden.visible = 0;

    const scene = new Scene();
    scene.add(meshes);
    meshes.update();
    const pixels = await renderToPixels(renderer, scene, makeFrontCamera(), target);

    const shownRgb = frontRgbAt(pixels, topDown, -2, 0);
    const hiddenRgb = frontRgbAt(pixels, topDown, 2, 0);
    expect(isNearColor(shownRgb, WHITE), `the shown instance: ${shownRgb}`).to.be.true;
    expect(isNearColor(hiddenRgb, BLACK), `the hidden instance: ${hiddenRgb}`).to.be.true;
  });

  it('Tint tints the lit model and keeps its vertex colours', async function () {
    const topDown = await readsTopDown(renderer, target);
    // two quads side by side on the XY plane, the left one red, the right one green, by vertex colour
    const geometry = keep(new BufferGeometry());
    // biome-ignore format: two quads of two triangles each
    geometry.setAttribute('position', new Float32BufferAttribute([
      -2, -1, 0, 0, -1, 0, 0, 1, 0, -2, -1, 0, 0, 1, 0, -2, 1, 0,
      0, -1, 0, 2, -1, 0, 2, 1, 0, 0, -1, 0, 2, 1, 0, 0, 1, 0,
    ], 3));
    geometry.setAttribute(
      'color',
      new Float32BufferAttribute([...Array(6).fill([1, 0, 0]).flat(), ...Array(6).fill([0, 1, 0]).flat()], 3),
    );
    const material = keep(new MeshBasicMaterial({vertexColors: true}));
    const meshes = keep(new FeatureMeshes(TintedKind, {parts: [{geometry, material}], capacity: 1}));
    const model = spawnInstance(meshes);
    model.setColorValues(0.5, 0.5, 0.5, 1);

    const scene = new Scene();
    scene.add(meshes);
    meshes.update();
    const pixels = await renderToPixels(renderer, scene, makeFrontCamera(), target);

    const leftRgb = frontRgbAt(pixels, topDown, -1, 0);
    const rightRgb = frontRgbAt(pixels, topDown, 1, 0);
    expect(isNearColor(leftRgb, [128, 0, 0]), `the red half: ${leftRgb}`).to.be.true;
    expect(isNearColor(rightRgb, [0, 128, 0]), `the green half: ${rightRgb}`).to.be.true;
  });

  describe('Fade and Flash', function () {
    it('Fade fades a model of a transparent material', async function () {
      const topDown = await readsTopDown(renderer, target);
      const geometry = keep(new BoxGeometry(2, 2, 2));
      const material = keep(new MeshBasicMaterial({color: 0xff0000, transparent: true}));
      const meshes = keep(new FeatureMeshes(FadingKind, {parts: [{geometry, material}], capacity: 1}));
      const faded = spawnInstance(meshes);
      faded.fade = 0.5;

      const scene = new Scene();
      scene.add(meshes);
      meshes.update();
      const pixels = await renderToPixels(renderer, scene, makeFrontCamera(), target);

      const fadedRgb = frontRgbAt(pixels, topDown, 0, 0);
      expect(isNearColor(fadedRgb, [128, 0, 0]), `the faded model: ${fadedRgb}`).to.be.true;
    });

    it('Flash whitens a model', async function () {
      const topDown = await readsTopDown(renderer, target);
      const geometry = keep(new BoxGeometry(2, 2, 2));
      const material = keep(new MeshBasicMaterial({color: 0xff0000}));
      const meshes = keep(new FeatureMeshes(FadingKind, {parts: [{geometry, material}], capacity: 1}));
      const flashed = spawnInstance(meshes);
      flashed.setFlash(1, 1, 1, 0.5);

      const scene = new Scene();
      scene.add(meshes);
      meshes.update();
      const pixels = await renderToPixels(renderer, scene, makeFrontCamera(), target);

      const flashedRgb = frontRgbAt(pixels, topDown, 0, 0);
      expect(isNearColor(flashedRgb, [255, 128, 128]), `the flashed model: ${flashedRgb}`).to.be.true;
    });

    it('Flash acts after the light: a face turned away from it flashes white', async function () {
      const topDown = await readsTopDown(renderer, target);
      const geometry = keep(new BoxGeometry(2, 2, 2));
      const material = keep(new MeshLambertMaterial({color: 0xff0000}));
      const meshes = keep(new FeatureMeshes(FadingKind, {parts: [{geometry, material}], capacity: 1}));
      const flashed = spawnInstance(meshes);

      const scene = new Scene();
      scene.add(meshes);
      // from behind the box: the face the camera sees is turned away from the light
      const light = new DirectionalLight(0xffffff, 2);
      light.position.set(0, 0, -10);
      scene.add(light);
      const camera = makeFrontCamera();
      meshes.update();
      const darkRgb = frontRgbAt(await renderToPixels(renderer, scene, camera, target), topDown, 0, 0);
      flashed.setFlash(1, 1, 1, 1);
      meshes.update();
      const flashedRgb = frontRgbAt(await renderToPixels(renderer, scene, camera, target), topDown, 0, 0);

      expect(isNearColor(darkRgb, BLACK), `the face turned away from the light: ${darkRgb}`).to.be.true;
      // a flash before the light would whiten the colour of a face no light reaches, which would stay dark
      expect(isNearColor(flashedRgb, WHITE), `the flashed face: ${flashedRgb}`).to.be.true;
    });
  });

  it('setMaterials() keeps the instances in place', async function () {
    // a two-part model, a box with a smaller box on top, placed by every attribute of the placement
    const base = keep(new BoxGeometry(1, 1, 1).translate(0.5, 0, 0));
    const top = keep(new BoxGeometry(0.5, 0.5, 0.5).translate(0.25, 0.75, 0));
    const first = keep(new MeshBasicMaterial({color: 0xffffff}));
    const second = keep(new MeshLambertMaterial({color: 0x00ff00, emissive: 0x00ff00}));
    const meshes = keep(
      new FeatureMeshes(PlacedKind, {
        parts: [
          {geometry: base, material: first},
          {geometry: top, material: first},
        ],
        capacity: 3,
      }),
    );
    for (const {x, y, yaw, scale} of [
      {x: -3, y: -2, yaw: 0, scale: 1},
      {x: 0, y: 1, yaw: Math.PI / 2, scale: 1.5},
      {x: 2, y: -1, yaw: -Math.PI / 4, scale: 0.75},
    ]) {
      const instance = spawnInstance(meshes);
      instance.setPosition(x, y, 0);
      instance.yaw = yaw;
      instance.scale = scale;
    }

    const scene = new Scene();
    scene.add(meshes);
    meshes.update();
    const camera = makeFrontCamera();
    const before = await renderToPixels(renderer, scene, camera, target);
    meshes.setMaterials(second);
    const switched = await renderToPixels(renderer, scene, camera, target);
    meshes.setMaterials(first);
    const back = await renderToPixels(renderer, scene, camera, target);

    const covered = coverage(before);
    const firstCovered = covered.indexOf(true);
    expect(firstCovered, 'a pixel the instances cover').to.be.at.least(0);
    // the first material draws white, the second its emissive green
    const atFirst = (/** @type {Uint8Array} */ pixels) =>
      rgbAt(pixels, TARGET_SIZE, firstCovered % TARGET_SIZE, Math.floor(firstCovered / TARGET_SIZE));
    expect(isNearColor(atFirst(before), WHITE), `the first material: ${atFirst(before)}`).to.be.true;
    expect(isNearColor(atFirst(switched), [0, 255, 0]), `the second material: ${atFirst(switched)}`).to.be.true;
    expect(coverage(switched), 'the pixels covered with the second material').to.deep.equal(covered);
    expect(coverage(back), 'the pixels covered with the first material again').to.deep.equal(covered);
  });

  it('wave height sways a model and an impostor-like sprite alike', async function () {
    const topDown = await readsTopDown(renderer, target);
    // a model 1 unit wide and 2 high on its foot, a sprite of the same size on a flat placement with
    // its pivot at the bottom edge: the placed vertex of both lies 2 units above the foot at the top, so
    // wave({weight: 'height'}) weighs both alike. The quad of the sprite is a shear as the box is,
    // so the same rows of the two pictures line up. Same uniforms, time and instance position
    const geometry = keep(new BoxGeometry(1, 2, 1).translate(0, 1, 0));
    const material = keep(new MeshBasicMaterial({color: 0xffffff}));
    const meshes = keep(new FeatureMeshes(SwayingKind, {parts: [{geometry, material}], capacity: 1}));
    spawnInstance(meshes).setPosition(-2, -1, 0);
    const colorMap = keep(makeColorTexture([WHITE], 1, 1));
    const sprites = keep(
      new FeatureSprites(SwayingSpriteKind, {capacity: 1, textures: {colorMap}, baseArgs: [0.5, 0.5, 0, 0.5]}),
    );
    const sprite = spawnSprite(sprites);
    sprite.setSize(1, 2);
    sprite.setPosition(2, -1, 0);

    // the instances stand 4 units apart: with a frequency of 0 the phase is that of the time alone,
    // and a time of -0.25 makes the sine 1 for both
    for (const holder of [meshes, sprites]) {
      holder.setUniform('waveAmplitude', 1);
      holder.setUniform('waveHeight', 2);
      holder.setUniform('waveFrequency', 0);
      holder.setUniform('waveSpeed', 1);
      holder.setUniform('time', -0.25);
    }

    const scene = new Scene();
    scene.add(meshes, sprites);
    meshes.update();
    sprites.update();
    const pixels = await renderToPixels(renderer, scene, makeFrontCamera(), target);

    /** The first lit column of the pixel row `fromTop` pixels below the top of the picture, within a half of it. */
    const leftEdge = (/** @type {number} */ fromTop, /** @type {boolean} */ rightHalf) => {
      const row = topDown ? fromTop : TARGET_SIZE - 1 - fromTop;
      for (let x = rightHalf ? CENTER : 0; x < (rightHalf ? TARGET_SIZE : CENTER); x++) {
        if (isLitAt(pixels, (row * TARGET_SIZE + x) * 4)) return x;
      }
      return -1;
    };
    // the foot lies at y = -1, 8 pixels under the middle of the picture, the top at y = 1, 8 above it
    const footRow = CENTER + 1 * PIXELS_PER_UNIT - 1;
    const topRow = CENTER - 1 * PIXELS_PER_UNIT + 1;
    const modelFoot = leftEdge(footRow, false);
    const spriteFoot = leftEdge(footRow, true);
    expect(modelFoot, 'the foot of the model').to.be.at.least(0);
    expect(spriteFoot, 'the foot of the sprite').to.be.at.least(0);
    const modelSway = leftEdge(topRow, false) - modelFoot;
    const spriteSway = leftEdge(topRow, true) - spriteFoot;

    expect(modelSway, 'the top of the model moved by about the amplitude, 8 pixels').to.be.within(6, 8);
    expect(
      Math.abs(modelSway - spriteSway),
      `the top of the model, ${modelSway}, against the sprite, ${spriteSway}`,
    ).to.be.at.most(1);
  });

  describe('Dissolve', function () {
    /**
     * A white square of 6 × 6 units, 48 × 48 pixels, as a model and as a sprite, one render for each form,
     * both centred, at `dissolve`.
     *
     * @param {number} dissolve
     * @returns {Promise<{model: Uint8Array, sprite: Uint8Array}>}
     */
    async function renderDissolved(dissolve) {
      const geometry = keep(new BoxGeometry(6, 6, 0.1));
      const material = keep(new MeshBasicMaterial({color: 0xffffff}));
      const meshes = keep(new FeatureMeshes(DissolvingKind, {parts: [{geometry, material}], capacity: 1}));
      spawnInstance(meshes).dissolve = dissolve;
      const colorMap = keep(makeColorTexture([WHITE], 1, 1));
      const sprites = keep(new FeatureSprites(DissolvingSpriteKind, {capacity: 1, textures: {colorMap}}));
      // the noise lies on the base position, a unit quad here against the 6 units of the model: as many cells
      sprites.setUniform('dissolveScale', 24);
      const sprite = spawnSprite(sprites);
      sprite.setSize(6, 6);
      sprite.dissolve = dissolve;

      meshes.update();
      sprites.update();
      const render = async (/** @type {FeatureMeshes<any> | FeatureSprites<any>} */ holder) => {
        const scene = new Scene();
        scene.add(holder);
        return renderToPixels(renderer, scene, makeFrontCamera(), target);
      };
      return {model: await render(meshes), sprite: await render(sprites)};
    }

    it('dissolve 0 draws whole and 1 draws nothing, on a sprite and a model', async function () {
      const whole = await renderDissolved(0);
      const gone = await renderDissolved(1);

      for (const form of /** @type {const} */ (['model', 'sprite'])) {
        expect(countLit(whole[form]), `the pixels of the whole ${form}`).to.equal(48 * 48);
        expect(countLit(gone[form]), `the pixels of the dissolved ${form}`).to.equal(0);
      }
    });

    it('dissolve 0.5 cuts about half the pixels and colours an edge', async function () {
      const half = await renderDissolved(0.5);

      // the target holds the colours as the shader wrote them, as the other tests of this file read them: the
      // edge colour [1, 0.6, 0.2] is [255, 153, 51] in bytes, within the tolerance of 2 of countColor()
      for (const form of /** @type {const} */ (['model', 'sprite'])) {
        const share = countLit(half[form]) / (48 * 48);
        expect(share, `the share of the ${form} that remains`).to.be.within(0.35, 0.65);
        expect(countColor(half[form], [255, 153, 51]), `the edge pixels of the ${form}`).to.be.at.least(1);
      }
    });
  });
});
