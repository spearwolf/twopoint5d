/** @import {SpriteKind} from '@spearwolf/twopoint5d' */
/** @import {Texture, WebGPURenderer} from 'three/webgpu' */
import {assert, expect} from 'chai';
import {
  AtlasFrame,
  createEmissiveBloom,
  defineSprite,
  Display,
  Emissive,
  EmissiveMap,
  Fade,
  FeatureSprites,
  FlatPlacement,
  InstancePosition,
  OrthographicProjection,
  QuadBase,
  QuadSize,
  ReflectionPass,
  ShadowPass,
  SpritePicker,
  Stage2D,
  StageDirector,
  StageRenderer,
  TextureColor,
  Tint,
  Visible,
} from '@spearwolf/twopoint5d';
import {emissive, mrt, output, vec3, vec4} from 'three/tsl';
import {
  AdditiveBlending,
  Color,
  Mesh,
  MeshBasicMaterial,
  MeshBasicNodeMaterial,
  MeshStandardMaterial,
  OrthographicCamera,
  PlaneGeometry,
  RenderTarget,
} from 'three/webgpu';
import {
  diffPixels,
  disposeDisplay,
  disposeKept,
  isNearColor,
  keep,
  makeColorTexture,
  makeContainer,
  pageScreenshot,
  readTargetPixels,
  renderToPixels,
  rgbAt,
  spawnSprite,
  valueAt,
} from './helpers/fixtures.js';

const TARGET_SIZE = 64;
const CENTER = TARGET_SIZE / 2;
// a sprite 16 pixels square in the middle covers the pixels 24 … 39; each probe lies 6 pixels
// beyond its edge, the centre of pixel 46 on the right and of pixel 17 on the left
const SPRITE_SIZE = 16;
const PROBE_RIGHT = CENTER + SPRITE_SIZE / 2 + 6;
const PROBE_LEFT = CENTER - SPRITE_SIZE / 2 - 6 - 1;

const WHITE = [255, 255, 255, 255];
const BLACK = [0, 0, 0];

/** Textured sprites with a tint, a fade and `Visible` that glow: by their color, or by an `emissiveMap` once it is set. */
const GlowingKind = defineSprite({
  base: QuadBase,
  features: [InstancePosition, FlatPlacement, QuadSize, AtlasFrame, TextureColor, Tint, Fade, Visible, Emissive, EmissiveMap],
});

/** {@link GlowingKind} without `Emissive` and `EmissiveMap`. */
const PlainKind = defineSprite({
  base: QuadBase,
  features: [InstancePosition, FlatPlacement, QuadSize, AtlasFrame, TextureColor, Tint, Fade, Visible],
});

/** The emissive bloom of every stage of this file: radius 0 keeps the glow near its sprite. */
const glow = createEmissiveBloom({strength: 1, radius: 0});

/** A camera on the stage of this file: a pixel to the unit, the origin in the middle, looking along -z. */
function makeCamera() {
  const half = TARGET_SIZE / 2;
  const camera = new OrthographicCamera(-half, half, half, -half, 0.1, 1000);
  camera.position.z = 100;
  return camera;
}

/** The left and right half of an emission map: lit on the left, dark on the right. */
const leftHalfLit = () => keep(makeColorTexture([WHITE, [0, 0, 0, 255]], 2, 1));

describe('sprites — Emissive and the emissive bloom of a stage', function () {
  /** @type {Display} */
  let display;
  /** @type {WebGPURenderer} */
  let renderer;
  /** @type {HTMLElement} */
  let host;

  beforeEach(async () => {
    host = makeContainer({width: TARGET_SIZE, height: TARGET_SIZE});
    display = new Display(host);
    await display.start();
    assert.exists(display.renderer, 'the renderer of the display after start()');
    renderer = display.renderer;
  });

  afterEach(() => {
    disposeKept();
    disposeDisplay(display);
    host?.parentNode?.removeChild(host);
  });

  /** A stage of the projection the tests draw through, with the emissive bloom unless `bloom` is false. */
  function makeStage({bloom = true} = {}) {
    const stage = keep(new Stage2D(new OrthographicProjection('xy|bottom-left')));
    if (bloom) stage.postProcess = glow;
    return stage;
  }

  /**
   * One sprite of `kind`, 16 pixels square on a white color map, in a `FeatureSprites` of its own
   * on `stage`. `options` go to the sprites, beside the textures; `tint` colors the sprite.
   *
   * @template {{setSize(w: number, h: number): void, setTexCoords(s: number, t: number, u: number, v: number): void, setPosition(x: number, y: number, z: number): void, setColorValues(r: number, g: number, b: number, a: number): void}} Api
   * @param {Stage2D} stage
   * @param {SpriteKind<Api>} kind
   * @param {{x?: number, y?: number, z?: number, renderOrder?: number, tint?: [number, number, number, number], textures?: Record<string, Texture>, transparent?: boolean, opacity?: number, blending?: import('three/webgpu').Blending, passes?: import('@spearwolf/twopoint5d').SpritePass[]}} [options]
   */
  function addSprite(stage, kind, {x = 0, y = 0, z = 0, renderOrder = 0, tint = [1, 1, 1, 1], textures = {}, ...options} = {}) {
    const colorMap = keep(makeColorTexture([WHITE]));
    const sprites = keep(new FeatureSprites(kind, {capacity: 1, textures: {colorMap, ...textures}, ...options}));
    sprites.renderOrder = renderOrder;
    const sprite = spawnSprite(sprites);
    sprite.setSize(SPRITE_SIZE, SPRITE_SIZE);
    sprite.setTexCoords(0, 0, 1, 1);
    sprite.setPosition(x, y, z);
    sprite.setColorValues(...tint);
    sprites.update();
    stage.scene.add(sprites);
    return {sprites, sprite};
  }

  /**
   * A mesh of one's own, a plane 16 units square facing the camera in the middle of `stage`, drawn
   * with `material`, which the test releases.
   *
   * @param {Stage2D} stage
   * @param {import('three/webgpu').Material} material
   */
  function addMesh(stage, material) {
    stage.scene.add(new Mesh(keep(new PlaneGeometry(SPRITE_SIZE, SPRITE_SIZE)), keep(material)));
  }

  /** A renderer without a host that draws onto opaque black into a target of its own, 64 × 64. */
  function makeRenderer() {
    const target = keep(new RenderTarget(TARGET_SIZE, TARGET_SIZE));
    const sr = keep(new StageRenderer().setClearColor(new Color('#000'), 1));
    sr.outputRenderTarget = target;
    sr.resize(TARGET_SIZE, TARGET_SIZE);
    return {sr, target};
  }

  /**
   * Draws `stage` 64 × 64 and answers red, green, blue, alpha per pixel. Route `renderTo` draws it
   * through `StageRenderer#renderTo()` into a target, `director` as the layer of a `StageDirector`
   * into a target, `render` its scene through `renderer.render()` into a target, `canvas` onto the
   * canvas of the display, read through a screenshot of the page.
   *
   * @param {Stage2D} stage
   * @param {'renderTo' | 'director' | 'render' | 'canvas'} [route]
   * @returns {Promise<ArrayLike<number>>}
   */
  async function draw(stage, route = 'renderTo') {
    if (route === 'canvas') {
      const sr = keep(new StageRenderer(display).add(stage));
      for (let i = 0; i < 5; i++) await display.nextFrame();
      const image = await pageScreenshot({x: 0, y: 0, width: TARGET_SIZE, height: TARGET_SIZE});
      sr.remove(stage);
      return image.data;
    }
    if (route === 'render') {
      const target = keep(new RenderTarget(TARGET_SIZE, TARGET_SIZE));
      return renderToPixels(renderer, stage.scene, makeCamera(), target);
    }
    if (route === 'director') {
      const target = keep(new RenderTarget(TARGET_SIZE, TARGET_SIZE));
      const director = keep(new StageDirector().setClearColor(new Color('#000'), 1));
      director.outputRenderTarget = target;
      director.resize(TARGET_SIZE, TARGET_SIZE);
      director.setStack([stage]);
      director.updateFrame(0, 0, 0);
      director.renderTo(renderer);
      director.setStack([]);
      return readTargetPixels(renderer, target);
    }
    const {sr, target} = makeRenderer();
    sr.add(stage);
    sr.renderTo(renderer);
    sr.remove(stage);
    return readTargetPixels(renderer, target);
  }

  /** The pixel at `x` on the middle row. @param {ArrayLike<number>} pixels @param {number} x */
  const at = (pixels, x) => rgbAt(pixels, TARGET_SIZE, x, CENTER);

  /** The largest value of `channel` (0 red … 2 blue) over all pixels. @param {ArrayLike<number>} pixels @param {number} channel */
  const maxOf = (pixels, channel) => {
    let max = 0;
    for (let i = channel; i < pixels.length; i += 4) max = Math.max(max, valueAt(pixels, i));
    return max;
  };

  it('a sprite with Emissive glows, and is not brighter itself', async function () {
    const bloomed = makeStage();
    addSprite(bloomed, GlowingKind);
    const withBloom = await draw(bloomed);

    const alone = makeStage({bloom: false});
    addSprite(alone, GlowingKind);
    const withoutBloom = await draw(alone);

    // the MRT of the bloom without the bloom: the color of the pass, a grey sprite glowing at 4
    const colorOnly = makeStage({bloom: false});
    colorOnly.postProcess = {
      build: ({pass}) => {
        pass.setMRT(mrt({output, emissive: vec4(emissive, output.a)}));
        return pass;
      },
    };
    addSprite(colorOnly, GlowingKind, {tint: [0.5, 0.5, 0.5, 1]}).sprite.setEmission(1, 1, 1, 4);
    const grey = makeStage({bloom: false});
    addSprite(grey, PlainKind, {tint: [0.5, 0.5, 0.5, 1]});
    const underTheMrt = await draw(colorOnly);
    const plainGrey = await draw(grey);

    expect(at(withBloom, PROBE_RIGHT)[0], `6 px beyond its edge: ${at(withBloom, PROBE_RIGHT)}`).to.be.above(30);
    expect(isNearColor(at(withBloom, CENTER), at(withoutBloom, CENTER)), `the sprite: ${at(withBloom, CENTER)}`).to.be.true;
    expect(
      isNearColor(at(underTheMrt, CENTER), at(plainGrey, CENTER)),
      `the grey sprite under the MRT: ${at(underTheMrt, CENTER)}, plain: ${at(plainGrey, CENTER)}`,
    ).to.be.true;
  });

  it('a tint above white without Emissive does not glow', async function () {
    const stage = makeStage();
    addSprite(stage, PlainKind, {tint: [4, 3, 1, 1]});
    const pixels = await draw(stage);

    expect(isNearColor(at(pixels, CENTER), [255, 255, 255]), `the sprite, clamped to white: ${at(pixels, CENTER)}`).to.be.true;
    expect(isNearColor(at(pixels, PROBE_RIGHT), BLACK), `beside it: ${at(pixels, PROBE_RIGHT)}`).to.be.true;
  });

  it("a mesh of one's own with an emissiveNode glows", async function () {
    const stage = makeStage();
    // three reads the emissiveNode of every node material; @types/three declares it on the lit ones only
    const material = /** @type {MeshBasicNodeMaterial & {emissiveNode: import('three/webgpu').Node | null}} */ (
      new MeshBasicNodeMaterial({color: 0x202020})
    );
    material.emissiveNode = vec3(1, 0.2, 1).mul(4);
    addMesh(stage, material);
    const probe = at(await draw(stage), PROBE_RIGHT);

    expect(probe[0], `the red 6 px beyond its edge: ${probe}`).to.be.above(30);
    expect(probe[2], `the blue 6 px beyond its edge: ${probe}`).to.be.above(30);
  });

  it('a MeshStandardMaterial with an emissive colour glows by its intensity', async function () {
    /** @param {number} emissiveIntensity */
    const probeAt = async (emissiveIntensity) => {
      const stage = makeStage();
      addMesh(stage, new MeshStandardMaterial({emissive: 0xff40ff, emissiveIntensity}));
      return at(await draw(stage), PROBE_RIGHT);
    };
    const bright = await probeAt(3);
    const dark = await probeAt(0);

    expect(bright[0], `at intensity 3, the red beside it: ${bright}`).to.be.above(30);
    expect(bright[2], `at intensity 3, the blue beside it: ${bright}`).to.be.above(30);
    expect(isNearColor(dark, BLACK), `at intensity 0, beside it: ${dark}`).to.be.true;
  });

  it('a mesh without emission does not glow', async function () {
    for (const [what, material] of /** @type {const} */ ([
      ['a white MeshBasicMaterial', new MeshBasicMaterial({color: 0xffffff})],
      ['a MeshStandardMaterial of a black emissive', new MeshStandardMaterial({emissive: 0x000000})],
    ])) {
      const stage = makeStage();
      addMesh(stage, material);
      const pixels = await draw(stage);

      expect(isNearColor(at(pixels, PROBE_RIGHT), BLACK), `${what}, beside it: ${at(pixels, PROBE_RIGHT)}`).to.be.true;
      expect(isNearColor(at(pixels, PROBE_LEFT), BLACK), `${what}, left of it: ${at(pixels, PROBE_LEFT)}`).to.be.true;
    }
  });

  it('a pure red emission at intensity 1 glows', async function () {
    const stage = makeStage();
    addSprite(stage, GlowingKind).sprite.setEmission(1, 0, 0, 1);
    const pixels = await draw(stage);
    const probe = at(pixels, PROBE_RIGHT);

    expect(probe[0], `the red beside it: ${probe}`).to.be.above(20);
    expect(probe[1], `the green beside it: ${probe}`).to.be.at.most(2);
    expect(probe[2], `the blue beside it: ${probe}`).to.be.at.most(2);
  });

  it('an emissiveMap lit in its left half glows on the left only', async function () {
    const stage = makeStage();
    addSprite(stage, GlowingKind, {textures: {emissiveMap: leftHalfLit()}});
    const pixels = await draw(stage);
    const left = at(pixels, PROBE_LEFT);
    const right = at(pixels, PROBE_RIGHT);

    expect(left[0], `left of it: ${left}`).to.be.above(20);
    expect(right[0], `right of it: ${right}, left of it: ${left}`).to.be.below(0.5 * left[0]);
  });

  it('intensity 0, fade 0 and visible 0 do not glow', async function () {
    for (const [what, change] of /** @type {const} */ ([
      ['intensity 0', 'intensity'],
      ['fade 0', 'fade'],
      ['visible 0', 'visible'],
    ])) {
      const stage = makeStage();
      const {sprites, sprite} = addSprite(stage, GlowingKind);
      if (change === 'intensity') sprite.emissionIntensity = 0;
      if (change === 'fade') sprite.fade = 0;
      if (change === 'visible') {
        sprite.visible = 0;
        sprites.spritePool?.touchVO(sprite, 'visible');
      }
      sprites.update();
      const pixels = await draw(stage);

      expect(isNearColor(at(pixels, PROBE_RIGHT), BLACK), `${what}, beside it: ${at(pixels, PROBE_RIGHT)}`).to.be.true;
      expect(isNearColor(at(pixels, PROBE_LEFT), BLACK), `${what}, left of it: ${at(pixels, PROBE_LEFT)}`).to.be.true;
    }
  });

  it('a sprite at fade 0.5 glows about half as strong', async function () {
    /** @param {number} fade */
    const probeAt = async (fade) => {
      const stage = makeStage();
      const {sprites, sprite} = addSprite(stage, GlowingKind, {transparent: true});
      sprite.fade = fade;
      sprites.update();
      return at(await draw(stage), PROBE_RIGHT);
    };
    const full = await probeAt(1);
    const half = await probeAt(0.5);

    expect(full[0], `at fade 1: ${full}`).to.be.above(30);
    expect(half[0] / full[0], `at fade 0.5: ${half}, at fade 1: ${full}`).to.be.within(0.35, 0.65);
  });

  it('a sprite of a material at opacity 0.5 glows about half as strong', async function () {
    /** @param {number} opacity */
    const probeAt = async (opacity) => {
      const stage = makeStage();
      addSprite(stage, GlowingKind, {transparent: true, opacity});
      return at(await draw(stage), PROBE_RIGHT);
    };
    const full = await probeAt(1);
    const half = await probeAt(0.5);

    expect(full[0], `at opacity 1: ${full}`).to.be.above(30);
    expect(half[0] / full[0], `at opacity 0.5: ${half}, at opacity 1: ${full}`).to.be.within(0.35, 0.65);
  });

  it('a plain sprite in front hides the glow, drawn before or after it', async function () {
    for (const glowFirst of [true, false]) {
      const stage = makeStage();
      addSprite(stage, GlowingKind, {z: 0, renderOrder: glowFirst ? 0 : 1});
      addSprite(stage, PlainKind, {z: 1, renderOrder: glowFirst ? 1 : 0, tint: [0, 0, 1, 1]});
      const pixels = await draw(stage);
      const order = glowFirst ? 'the glowing sprite drawn first' : 'the plain sprite drawn first';

      expect(isNearColor(at(pixels, CENTER), [0, 0, 255]), `${order}, the plain sprite: ${at(pixels, CENTER)}`).to.be.true;
      expect(isNearColor(at(pixels, PROBE_RIGHT), BLACK), `${order}, beside them: ${at(pixels, PROBE_RIGHT)}`).to.be.true;
      expect(isNearColor(at(pixels, PROBE_LEFT), BLACK), `${order}, left of them: ${at(pixels, PROBE_LEFT)}`).to.be.true;
    }
  });

  /**
   * The probe beside a glowing sprite, alone and behind a plain blue sprite at alpha `alpha` of
   * the material `options` give, in front of it.
   *
   * @param {number} alpha
   * @param {{transparent?: boolean, blending?: import('three/webgpu').Blending}} options
   */
  async function probeBehind(alpha, options) {
    const open = makeStage();
    addSprite(open, GlowingKind);
    const alone = at(await draw(open), PROBE_RIGHT);

    const covered = makeStage();
    addSprite(covered, GlowingKind, {z: 0});
    addSprite(covered, PlainKind, {z: 1, tint: [0, 0, 1, alpha], ...options});
    const behind = at(await draw(covered), PROBE_RIGHT);
    expect(alone[0], `the glow alone: ${alone}`).to.be.above(30);
    return {alone, behind};
  }

  it('a plain sprite at alpha 0.5 in front halves the glow', async function () {
    const {alone, behind} = await probeBehind(0.5, {transparent: true});

    expect(behind[0] / alone[0], `behind the sprite at alpha 0.5: ${behind}, alone: ${alone}`).to.be.within(0.3, 0.7);
  });

  // the texels at the soft edge of a color map: an opaque material draws them over what lies
  // behind, its color and its emission alike
  it('an opaque sprite with soft edges in front hides the glow alike under every backend', async function () {
    const {behind} = await probeBehind(0.5, {});

    expect(isNearColor(behind, BLACK), `behind the opaque sprite at alpha 0.5: ${behind}`).to.be.true;
  });

  it('an additive plain sprite in front leaves the glow as it is', async function () {
    const {alone, behind} = await probeBehind(1, {transparent: true, blending: AdditiveBlending});

    expect(isNearColor(behind, alone), `behind the additive sprite: ${behind}, alone: ${alone}`).to.be.true;
  });

  it('the reflection glows dimmer; the shadow does not glow', async function () {
    // the sprite above the picture, at y = 44, its mirror image at y = 22 in the middle of it
    const mirrored = makeStage();
    const reflecting = addSprite(mirrored, GlowingKind, {y: 44, passes: [ReflectionPass]});
    reflecting.sprites.setUniform('mirrorPlane', 0, 1, 0, 22);
    reflecting.sprites.setUniform('reflectionColor', 0.5, 0.5, 0.5, 1);
    const reflection = await draw(mirrored);

    const direct = makeStage();
    addSprite(direct, GlowingKind);
    const sprite = await draw(direct);

    // the sprite left of the picture, at x = -60 and 60 in front of the ground z = 0: the light from
    // (-1, 0, 1) throws its shadow onto the middle of the picture, in blue
    const lit = makeStage();
    const throwing = addSprite(lit, GlowingKind, {x: -60, z: 60, passes: [ShadowPass]});
    throwing.sprites.setUniform('shadowLight', -1, 0, 1, 0);
    throwing.sprites.setUniform('groundPlane', 0, 0, 1, 0);
    throwing.sprites.setUniform('shadowColor', 0, 0, 1, 1);
    const shadow = await draw(lit);

    const ratio = at(reflection, PROBE_RIGHT)[0] / at(sprite, PROBE_RIGHT)[0];
    expect(
      ratio,
      `beside the mirror image: ${at(reflection, PROBE_RIGHT)}, beside the sprite: ${at(sprite, PROBE_RIGHT)}`,
    ).to.be.within(0.3, 0.7);

    expect(isNearColor(at(shadow, CENTER), [0, 0, 255]), `the shadow: ${at(shadow, CENTER)}`).to.be.true;
    // the sprite glows white: a glow of its shadow would show in the red of the picture
    expect(maxOf(shadow, 0), 'the red of the reddest pixel of the picture').to.be.at.most(2);
  });

  it('a kind with Emissive draws as without it on a stage without the bloom, and as a director layer', async function () {
    for (const route of /** @type {const} */ (['renderTo', 'director', 'render', 'canvas'])) {
      const glowing = makeStage({bloom: false});
      addSprite(glowing, GlowingKind, {tint: [1, 0.5, 0.25, 1]}).sprite.setEmission(1, 1, 1, 4);
      const plain = makeStage({bloom: false});
      addSprite(plain, PlainKind, {tint: [1, 0.5, 0.25, 1]});

      const withEmissive = await draw(glowing, route);
      const without = await draw(plain, route);

      expect(at(withEmissive, CENTER)[0], `${route}: the red of the sprite: ${at(withEmissive, CENTER)}`).to.be.above(250);
      expect(diffPixels(withEmissive, without).differing, `${route}: pixels that differ from the kind without Emissive`).to.equal(
        0,
      );
    }
  });

  it('setting the emissiveMap later switches the glow to the map; reassigning postProcess draws the glow again', async function () {
    const stage = makeStage();
    const {sprites} = addSprite(stage, GlowingKind);
    const {sr, target} = makeRenderer();
    sr.add(stage);
    const drawAgain = async () => {
      sr.renderTo(renderer);
      return readTargetPixels(renderer, target);
    };

    const own = await drawAgain();
    sprites.setTexture('emissiveMap', leftHalfLit());
    const mapped = await drawAgain();
    stage.postProcess = undefined;
    const away = await drawAgain();
    stage.postProcess = glow;
    const back = await drawAgain();
    sr.remove(stage);

    expect(at(own, PROBE_LEFT)[0], `without a map, left of it: ${at(own, PROBE_LEFT)}`).to.be.above(30);
    expect(at(own, PROBE_RIGHT)[0], `without a map, right of it: ${at(own, PROBE_RIGHT)}`).to.be.above(30);
    expect(at(mapped, PROBE_LEFT)[0], `with the map, left of it: ${at(mapped, PROBE_LEFT)}`).to.be.above(20);
    expect(at(mapped, PROBE_RIGHT)[0], `with the map, right of it: ${at(mapped, PROBE_RIGHT)}`).to.be.below(
      0.5 * at(mapped, PROBE_LEFT)[0],
    );
    expect(isNearColor(at(away, PROBE_LEFT), BLACK), `without the bloom: ${at(away, PROBE_LEFT)}`).to.be.true;
    expect(diffPixels(back, mapped).differing, 'the bloom assigned again, against the first draw with the map').to.equal(0);
  });

  it('a SpritePicker picks a sprite with Emissive', async function () {
    const stage = makeStage();
    const left = addSprite(stage, GlowingKind, {x: -12});
    const right = addSprite(stage, GlowingKind, {x: 12});
    // drawn under the MRT of the bloom first
    await draw(stage);

    const picker = keep(new SpritePicker(renderer));
    const camera = makeCamera();
    const mrtOfTheCaller = mrt({output, emissive: vec4(0, 0, 0, output.a)});
    renderer.setMRT(mrtOfTheCaller);
    try {
      // a pixel to the unit across 64 pixels: x = ±12 lies at ±12/32 of the view
      const pickedLeft = await picker.pick(camera, {x: -12 / 32, y: 0}, [left.sprites, right.sprites]);
      const pickedRight = await picker.pick(camera, {x: 12 / 32, y: 0}, [left.sprites, right.sprites]);
      const between = await picker.pick(camera, {x: 0, y: 0}, [left.sprites, right.sprites]);

      expect(pickedLeft?.sprite === left.sprite, 'the left sprite').to.be.true;
      expect(pickedRight?.sprite === right.sprite, 'the right sprite').to.be.true;
      expect(between, 'between the two').to.be.undefined;
      expect(renderer.getMRT() === mrtOfTheCaller, 'the MRT of the renderer after the picks').to.be.true;
    } finally {
      renderer.setMRT(null);
    }
  });
});
