import {assert, expect} from 'chai';
import {
  AxisBillboardPlacement,
  BillboardPlacement,
  defineSprite,
  Display,
  FeatureSprites,
  FlatPlacement,
  flatPlacement,
  FrameTable,
  InstancePosition,
  QuadBase,
  QuadSize,
  TableFrame,
  tableFrame,
  TexturedSpriteKind,
  TexturePackerJson,
  TextureColor,
  TextureCoords,
  Yaw,
} from '@spearwolf/twopoint5d';
import {OrthographicCamera, PerspectiveCamera, RenderTarget, Scene, Vector3} from 'three/webgpu';
import {
  diffPixels,
  disposeDisplay,
  disposeKept,
  keep,
  isNearColor,
  makeColorTexture,
  makeContainer,
  makeTrimmedSheet,
  renderToPixels,
  rgbAt,
  spawnSprite,
  valueAt,
} from './helpers/fixtures.js';

/** @import {Object3D, WebGPURenderer} from 'three/webgpu' */

const TARGET_SIZE = 64;

const TableKind = defineSprite({base: QuadBase, features: [InstancePosition, FlatPlacement, QuadSize, TableFrame, TextureColor]});

const ViewKind = defineSprite({
  base: QuadBase,
  features: [InstancePosition, AxisBillboardPlacement, QuadSize, Yaw, tableFrame({views: 8}), TextureColor],
});

const SphericalViewKind = defineSprite({
  base: QuadBase,
  features: [InstancePosition, BillboardPlacement, QuadSize, Yaw, tableFrame({views: 8}), TextureColor],
});

const FlatViewKind = defineSprite({
  base: QuadBase,
  features: [InstancePosition, flatPlacement({orientation: 'yaw'}), QuadSize, Yaw, tableFrame({views: 8}), TextureColor],
});

// sixteen colours, far enough apart for the tolerance of isNearColor(): two blocks of eight views
const COLORS = Array.from({length: 16}, (_, i) => [(i * 16 + 8) % 256, 255 - i * 15, i % 2 === 0 ? 40 : 220, 255]);

describe('sprites — tableFrame()', function () {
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

  /** Renders `sprites` alone, seen straight on from +z, 8 units across. */
  const renderFront = async (/** @type {Object3D & {update(): void}} */ sprites) => {
    const scene = new Scene();
    scene.add(sprites);
    sprites.update();
    const camera = new OrthographicCamera(-4, 4, 4, -4, 0.1, 100);
    camera.position.z = 10;
    const pixels = await renderToPixels(renderer, scene, camera, target);
    scene.remove(sprites);
    return pixels;
  };

  /**
   * The colour at the middle of the view of `sprites` from the camera at `angle` about +y, counted from
   * +z, around the point `centre` of the world; `angle` null puts the camera straight above it.
   *
   * @param {Object3D & {update(): void}} sprites
   * @param {number | null} angle
   * @param {[number, number, number]} [centre]
   */
  const centreSeenFrom = async (sprites, angle, centre = [0, 0, 0]) => {
    const scene = new Scene();
    scene.add(sprites);
    sprites.update();
    const camera = new OrthographicCamera(-2, 2, 2, -2, 0.1, 100);
    const [cx, cy, cz] = centre;
    if (angle === null) {
      camera.position.set(cx, cy + 10, cz);
      camera.up.set(0, 0, -1);
    } else {
      camera.position.set(cx + 10 * Math.sin(angle), cy, cz + 10 * Math.cos(angle));
    }
    camera.lookAt(cx, cy, cz);
    const pixels = await renderToPixels(renderer, scene, camera, target);
    scene.remove(sprites);
    return rgbAt(pixels, TARGET_SIZE, TARGET_SIZE / 2, TARGET_SIZE / 2);
  };

  /** A colour map of the sixteen colours side by side, and a frame table of one texel each. */
  const colourTable = () => {
    const colorMap = keep(makeColorTexture(COLORS, 16, 1));
    const root = new TextureCoords(0, 0, 16, 1);
    const table = new FrameTable(COLORS.map((_, i) => new TextureCoords(root, i, 0, 1, 1)));
    return {colorMap, frameTable: keep(table.bakeDataTexture())};
  };

  it('draws an upright, a trimmed and a turned trimmed frame where AtlasFrame draws them, and clamps an index outside the table', async () => {
    const {texture: colorMap, json} = makeTrimmedSheet();
    keep(colorMap);
    const [atlas] = TexturePackerJson.parse(json);
    const names = ['reference', 'trimmed', 'trimmed-turned'];
    const table = FrameTable.fromAtlas(atlas, names);

    const viaTable = keep(
      new FeatureSprites(TableKind, {capacity: 1, textures: {colorMap, frameTable: keep(table.bakeDataTexture())}}),
    );
    const tableSprite = spawnSprite(viaTable);
    tableSprite.setSize(5, 4);
    const viaAtlas = keep(new FeatureSprites(TexturedSpriteKind, {capacity: 1, textures: {colorMap}}));
    const atlasSprite = spawnSprite(viaAtlas);
    atlasSprite.setSize(5, 4);

    const expected = [];
    for (const name of names) {
      const frame = atlas.frame(name);
      assert.exists(frame, `the frame "${name}"`);
      atlasSprite.setFrame(frame);
      assert.exists(viaAtlas.spritePool, 'the sprite pool of the atlas sprites');
      viaAtlas.spritePool.touchVO(atlasSprite, 'texCoords');
      expected.push(await renderFront(viaAtlas));
    }

    for (const [index, shown] of /** @type {const} */ ([
      [0, 0],
      [1, 1],
      [2, 2],
      [7, 2],
      [-3, 0],
      [1.4, 1],
    ])) {
      tableSprite.frameIndex = index;
      assert.exists(viaTable.spritePool, 'the sprite pool of the table sprites');
      viaTable.spritePool.touchVO(tableSprite, 'frameIndex');
      const {lit, differing} = diffPixels(await renderFront(viaTable), valueAt(expected, shown));
      expect(lit, `frameIndex ${index}`).to.be.greaterThan(0);
      expect(differing, `frameIndex ${index} shows ${names[shown]}`).to.equal(0);
    }
  });

  it('reads frames whose three texels straddle the end of a row of the table', async () => {
    const {texture: colorMap, json} = makeTrimmedSheet();
    keep(colorMap);
    const [atlas] = TexturePackerJson.parse(json);
    const names = ['reference', 'trimmed', 'trimmed-turned'];
    // three times over, nine frames in 28 texels, eight a row: frame 2 takes texels 7, 8 and 9 — the end
    // of the first row and the start of the second — and frame 7 the texels 22 to 24 across the next end
    const frames = [...names, ...names, ...names].map((name) => {
      const frame = atlas.frame(name);
      assert.exists(frame, `the frame "${name}"`);
      return frame;
    });
    const frameTable = keep(new FrameTable(frames).bakeDataTexture({maxTextureSize: 8}));
    expect([frameTable.image.width, frameTable.image.height]).to.deep.equal([8, 4]);

    const viaTable = keep(new FeatureSprites(TableKind, {capacity: 1, textures: {colorMap, frameTable}}));
    const tableSprite = spawnSprite(viaTable);
    tableSprite.setSize(5, 4);
    const viaAtlas = keep(new FeatureSprites(TexturedSpriteKind, {capacity: 1, textures: {colorMap}}));
    const atlasSprite = spawnSprite(viaAtlas);
    atlasSprite.setSize(5, 4);

    const expected = [];
    for (const name of names) {
      const frame = atlas.frame(name);
      assert.exists(frame, `the frame "${name}"`);
      atlasSprite.setFrame(frame);
      assert.exists(viaAtlas.spritePool, 'the sprite pool of the atlas sprites');
      viaAtlas.spritePool.touchVO(atlasSprite, 'texCoords');
      expected.push(await renderFront(viaAtlas));
    }
    for (let index = 0; index < frames.length; index++) {
      tableSprite.frameIndex = index;
      assert.exists(viaTable.spritePool, 'the sprite pool of the table sprites');
      viaTable.spritePool.touchVO(tableSprite, 'frameIndex');
      const {lit, differing} = diffPixels(await renderFront(viaTable), valueAt(expected, index % 3));
      expect(lit, `frameIndex ${index}`).to.be.greaterThan(0);
      expect(differing, `frameIndex ${index} shows ${names[index % 3]}`).to.equal(0);
    }
  });

  it('picks view k of eight for the camera k · 45° counter-clockwise, seen from above, from the front', async () => {
    const textures = colourTable();
    const sprites = keep(new FeatureSprites(ViewKind, {capacity: 1, textures}));
    const sprite = spawnSprite(sprites);
    sprite.setSize(2, 2);

    for (let k = 0; k < 8; k++) {
      for (const offset of [0, 0.3, -0.3]) {
        const rgb = await centreSeenFrom(sprites, (k * Math.PI) / 4 + offset);
        expect(isNearColor(rgb, valueAt(COLORS, k)), `camera at ${k} · 45° ${offset >= 0 ? '+' : ''}${offset}: ${rgb}`).to.be
          .true;
      }
    }
  });

  it('a yaw turns the views with the sprite, and frameIndex picks the frame whose views the shader reads', async () => {
    const textures = colourTable();
    const sprites = keep(new FeatureSprites(ViewKind, {capacity: 1, textures}));
    const sprite = spawnSprite(sprites);
    sprite.setSize(2, 2);
    // facing +x: the camera on +z sees the sprite from its right — view 6, two steps short of a turn
    sprite.yaw = Math.PI / 2;
    sprite.frameIndex = 1;
    assert.exists(sprites.spritePool, 'the sprite pool');
    sprites.spritePool.touchVO(sprite);

    for (let k = 0; k < 8; k++) {
      const rgb = await centreSeenFrom(sprites, (k * Math.PI) / 4);
      expect(isNearColor(rgb, valueAt(COLORS, 8 + ((k + 6) % 8))), `camera at ${k} · 45°: ${rgb}`).to.be.true;
    }
  });

  it('a frameIndex past the last frame shows the view of the last frame, one below the first that of the first', async () => {
    // sixteen entries: two frames of eight views each
    const textures = colourTable();
    const sprites = keep(new FeatureSprites(ViewKind, {capacity: 1, textures}));
    const sprite = spawnSprite(sprites);
    sprite.setSize(2, 2);

    for (const [frameIndex, frame] of /** @type {const} */ ([
      [5, 1],
      [-3, 0],
      [0.6, 1],
    ])) {
      sprite.frameIndex = frameIndex;
      assert.exists(sprites.spritePool, 'the sprite pool');
      sprites.spritePool.touchVO(sprite, 'frameIndex');
      for (let k = 0; k < 8; k++) {
        const rgb = await centreSeenFrom(sprites, (k * Math.PI) / 4);
        expect(isNearColor(rgb, valueAt(COLORS, frame * 8 + k)), `frameIndex ${frameIndex}, camera at ${k} · 45°: ${rgb}`).to.be
          .true;
      }
    }
  });

  it('a frameIndex of 2.5 shows frame 3, one of 1.5 frame 2', async () => {
    // sixteen frames of one colour each; a half rounds up on WebGPU and WebGL 2 alike
    const textures = colourTable();
    const sprites = keep(new FeatureSprites(TableKind, {capacity: 1, textures}));
    const sprite = spawnSprite(sprites);
    sprite.setSize(2, 2);

    for (const [frameIndex, frame] of /** @type {const} */ ([
      [2.5, 3],
      [1.5, 2],
    ])) {
      sprite.frameIndex = frameIndex;
      assert.exists(sprites.spritePool, 'the sprite pool');
      sprites.spritePool.touchVO(sprite, 'frameIndex');
      const rgb = await centreSeenFrom(sprites, 0);
      expect(isNearColor(rgb, valueAt(COLORS, frame)), `frameIndex ${frameIndex}: ${rgb}`).to.be.true;
    }
  });

  it('measures the views in the local space of a moved and turned mesh', async () => {
    const textures = colourTable();
    const sprites = keep(new FeatureSprites(ViewKind, {capacity: 1, textures}));
    const sprite = spawnSprite(sprites);
    sprite.setSize(2, 2);
    sprite.setPosition(1, 0, -1);
    // the mesh turned by 90°: the sprite of yaw 0 faces +x of the world. Its local (1, 0, −1) lies at
    // (−1, 0, −1) turned, at (2, 0.5, −4) moved
    sprites.rotation.y = Math.PI / 2;
    sprites.position.set(3, 0.5, -3);
    /** @type {[number, number, number]} */
    const centre = [2, 0.5, -4];

    for (let k = 0; k < 8; k++) {
      const rgb = await centreSeenFrom(sprites, Math.PI / 2 + (k * Math.PI) / 4, centre);
      expect(isNearColor(rgb, valueAt(COLORS, k)), `camera ${k} · 45° from the front: ${rgb}`).to.be.true;
    }
  });

  for (const {kind, camera, view} of [
    {kind: 'an orthographic camera by its direction', camera: new OrthographicCamera(-12, 12, 12, -12, 0.1, 100), view: 0},
    // from (0, 10, 10) a sprite at x = 8 is seen 38.7° from its left
    {kind: 'a perspective camera by its place', camera: new PerspectiveCamera(90, 1, 0.1, 100), view: 7},
  ]) {
    it(`a sprite off to the side is seen by ${kind}`, async () => {
      const textures = colourTable();
      const sprites = keep(new FeatureSprites(ViewKind, {capacity: 1, textures}));
      const sprite = spawnSprite(sprites);
      sprite.setSize(4, 4);
      sprite.setPosition(8, 0, 0);
      sprites.update();
      const scene = new Scene();
      scene.add(sprites);
      camera.position.set(0, 10, 10);
      camera.lookAt(0, 0, 0);
      camera.updateMatrixWorld();

      const pixels = await renderToPixels(renderer, scene, camera, target);
      scene.remove(sprites);
      // the sprite lies at the height of the origin, so on the middle row, whichever way round it is read back
      const at = new Vector3(8, 0, 0).project(camera);
      const rgb = rgbAt(pixels, TARGET_SIZE, Math.floor(((at.x + 1) / 2) * TARGET_SIZE), TARGET_SIZE / 2);
      expect(isNearColor(rgb, valueAt(COLORS, view)), `view ${view}: ${rgb}`).to.be.true;
    });
  }

  it('straight above the sprite the camera sees the front view, whatever the yaw', async () => {
    const textures = colourTable();
    const sprites = keep(new FeatureSprites(SphericalViewKind, {capacity: 1, textures}));
    const sprite = spawnSprite(sprites);
    sprite.setSize(2, 2);
    sprite.yaw = 1.2;
    assert.exists(sprites.spritePool, 'the sprite pool');
    sprites.spritePool.touchVO(sprite);

    const rgb = await centreSeenFrom(sprites, null);
    expect(isNearColor(rgb, valueAt(COLORS, 0)), `from above: ${rgb}`).to.be.true;
  });

  it('a flat sprite turned by its yaw picks the same views', async () => {
    const textures = colourTable();
    const sprites = keep(new FeatureSprites(FlatViewKind, {capacity: 1, textures}));
    const sprite = spawnSprite(sprites);
    sprite.setSize(2, 2);
    sprite.yaw = 0.3;
    assert.exists(sprites.spritePool, 'the sprite pool');
    sprites.spritePool.touchVO(sprite);

    for (const k of [7, 0, 1]) {
      const rgb = await centreSeenFrom(sprites, 0.3 + (k * Math.PI) / 4);
      expect(isNearColor(rgb, valueAt(COLORS, k)), `camera ${k} · 45° from the front: ${rgb}`).to.be.true;
    }
  });
});
