/** @import {Camera, WebGPURenderer} from 'three/webgpu' */
import {assert, expect} from 'chai';
import {
  AtlasFrame,
  AxisBillboardPlacement,
  BillboardPlacement,
  defineSprite,
  Display,
  Fade,
  FeatureSprites,
  FlatPlacement,
  gridBase,
  InstancePosition,
  NineSlice,
  paletteSwap,
  QuadBase,
  QuadSize,
  SpritePicker,
  TextureColor,
  Tint,
} from '@spearwolf/twopoint5d';
import {ClippingGroup, Color, Group, OrthographicCamera, PerspectiveCamera, Plane, Scene, Vector3} from 'three/webgpu';
import {
  disposeDisplay,
  disposeKept,
  keep,
  makeColorTexture,
  makeContainer,
  release,
  spawnSprite,
  valueAt,
  withSilencedInfo,
} from './helpers/fixtures.js';

const WHITE = [255, 255, 255, 255];
const CLEAR = [0, 0, 0, 0];

const FlatKind = defineSprite({base: QuadBase, features: [InstancePosition, FlatPlacement, QuadSize, TextureColor, Tint, Fade]});
const BillboardKind = defineSprite({base: QuadBase, features: [InstancePosition, BillboardPlacement, QuadSize, TextureColor]});
const PanelKind = defineSprite({
  base: gridBase({columns: 3, rows: 3}),
  features: [InstancePosition, FlatPlacement, QuadSize, NineSlice, AtlasFrame, TextureColor],
});
const SwappedKind = defineSprite({
  base: QuadBase,
  features: [InstancePosition, FlatPlacement, QuadSize, TextureColor, paletteSwap({colors: 2})],
});
const AxisKind = defineSprite({base: QuadBase, features: [InstancePosition, AxisBillboardPlacement, QuadSize, TextureColor]});

/**
 * The pointer at the world point `(x, y, z)` as `camera` sees it.
 *
 * @param {Camera} camera
 * @param {number} x
 * @param {number} y
 */
const pointerAt = (camera, x, y, z = 0) => {
  // project() reads the inverse of the world matrix, which lookAt() and a moved position leave stale
  camera.updateMatrixWorld();
  const ndc = new Vector3(x, y, z).project(camera);
  return {x: ndc.x, y: ndc.y};
};

describe('sprites — picking', function () {
  /** @type {Display} */
  let display;
  /** @type {WebGPURenderer} */
  let renderer;
  /** @type {HTMLElement} */
  let host;
  /** @type {SpritePicker} */
  let picker;

  beforeEach(async () => {
    host = makeContainer({width: 64, height: 64});
    display = new Display(host);
    await display.start();
    assert.exists(display.renderer, 'the renderer of the display after start()');
    renderer = display.renderer;
    picker = new SpritePicker(renderer);
  });

  afterEach(() => {
    picker?.dispose();
    disposeKept();
    disposeDisplay(display);
    host?.parentNode?.removeChild(host);
  });

  // 8 world units across the view, the camera on +z looking along -z
  const makeFlatCamera = () => {
    const camera = new OrthographicCamera(-4, 4, 4, -4, 0.1, 100);
    camera.position.z = 10;
    return camera;
  };

  /**
   * Sprites of `kind` 2 units square at the positions given, drawn on a texture of `texels` (2 × 2 or 1 × 1).
   *
   * @template {{setSize(width: number, height: number): void, setPosition(x: number, y: number, z: number): void}} Api
   * @param {import('@spearwolf/twopoint5d').SpriteKind<Api>} kind
   * @param {[x: number, y: number, z: number][]} positions
   * @param {{texels?: number[][], capacity?: number, grow?: boolean}} [options] `texels`, `capacity` and the options of the sprites
   */
  const makeSprites = (kind, positions, {texels = [WHITE], capacity = positions.length, ...options} = {}) => {
    const colorMap = keep(makeColorTexture(texels, texels.length === 4 ? 2 : 1, texels.length === 4 ? 2 : 1));
    const sprites = keep(new FeatureSprites(kind, {capacity, textures: {colorMap}, ...options}));
    const all = positions.map(([x, y, z]) => {
      const sprite = spawnSprite(sprites);
      sprite.setSize(2, 2);
      sprite.setPosition(x, y, z);
      return sprite;
    });
    sprites.update();
    return {sprites, all};
  };

  it('picks the front sprite where two overlap, and the back one where it shows alone', async () => {
    const camera = makeFlatCamera();
    // the back sprite first, so that the slot order is not what decides
    const {sprites, all} = makeSprites(FlatKind, [
      [-0.5, 0, 0],
      [0.5, 0, 1],
    ]);
    const [back, front] = all;

    const overlap = await picker.pick(camera, pointerAt(camera, 0, 0), [sprites]);
    const alone = await picker.pick(camera, pointerAt(camera, -1.25, 0), [sprites]);
    const frontAlone = await picker.pick(camera, pointerAt(camera, 1.25, 0), [sprites]);

    expect(overlap?.sprite === front, 'the front sprite in the overlap').to.be.true;
    expect(overlap?.sprites === sprites).to.be.true;
    expect(overlap?.index).to.equal(1);
    expect(alone?.sprite === back, 'the back sprite where it shows alone').to.be.true;
    expect(frontAlone?.sprite === front).to.be.true;
  });

  it('picks the front sprite under a reversed depth buffer, through a camera three has not drawn with and one it has', async () => {
    const reversedHost = makeContainer({width: 64, height: 64});
    let reversed;
    let reversedPicker;
    try {
      reversed = new Display(reversedHost, {reversedDepthBuffer: true});
      await reversed.start();
      const {renderer} = reversed;
      assert.exists(renderer, 'the renderer of the display with a reversed depth buffer');
      reversedPicker = new SpritePicker(renderer);
      if (reversed.isWebGPUBackend) {
        // WebGL 2 falls back to a plain depth buffer without EXT_clip_control (three 0.187.0, WebGLBackend.js)
        expect(renderer.reversedDepthBuffer, 'WebGPU takes a reversed depth buffer').to.be.true;
      }
      const {sprites, all} = makeSprites(FlatKind, [
        [-0.5, 0, 0],
        [0.5, 0, 1],
      ]);
      const front = all[1];
      const perspective = new PerspectiveCamera(50, 1, 0.1, 100);
      perspective.position.set(0, 0, 10);
      perspective.lookAt(0, 0, 0);

      for (const {name, camera} of [
        {name: 'flat', camera: makeFlatCamera()},
        {name: 'perspective', camera: perspective},
      ]) {
        const first = await reversedPicker.pick(camera, pointerAt(camera, 0, 0), [sprites]);
        expect(first?.sprite === front, `${name}: the front sprite through a camera three has not drawn with`).to.be.true;
        expect(camera.reversedDepth, `${name}: the camera keeps its depth convention`).to.be.false;

        const scene = new Scene();
        scene.add(sprites);
        renderer.render(scene, camera);
        scene.remove(sprites);
        expect(camera.reversedDepth, `${name}: three prepares the camera for its depth buffer`).to.equal(
          renderer.reversedDepthBuffer,
        );

        const second = await reversedPicker.pick(camera, pointerAt(camera, 0, 0), [sprites]);
        expect(second?.sprite === front, `${name}: the front sprite through a camera three has drawn with`).to.be.true;
      }
    } finally {
      reversedPicker?.dispose();
      disposeDisplay(reversed);
      reversedHost.remove();
    }
  });

  it('picks the sprite behind through the transparent corner of a frame', async () => {
    const camera = makeFlatCamera();
    // the top left texel of the frame is transparent: the quarter of each sprite left of and above its centre
    const {sprites, all} = makeSprites(
      FlatKind,
      [
        [-0.5, 0, 0],
        [0.5, 0, 1],
      ],
      {texels: [CLEAR, WHITE, WHITE, WHITE]},
    );
    const [back, front] = all;

    // left of and above the centre of the front sprite: its transparent texel, over the opaque quarter of the back one
    const throughCorner = await picker.pick(camera, pointerAt(camera, 0, 0.5), [sprites]);
    // below its centre the front sprite is opaque
    const belowCorner = await picker.pick(camera, pointerAt(camera, 0, -0.5), [sprites]);
    // the transparent quarter of the back sprite, where nothing lies behind
    const nothing = await picker.pick(camera, pointerAt(camera, -1.25, 0.5), [sprites]);

    expect(throughCorner?.sprite === back, 'through the transparent corner, the sprite behind').to.be.true;
    expect(belowCorner?.sprite === front, 'the opaque part of the front sprite').to.be.true;
    expect(nothing, 'a transparent texel over nothing').to.be.undefined;
  });

  it('answers the same handles after a sort, and nothing where no sprite is', async () => {
    const camera = makeFlatCamera();
    const {sprites, all} = makeSprites(FlatKind, [
      [2, 0, 0],
      [-2, 0, 0],
      [0, 2, 0],
    ]);
    const moved = sprites.sortBy('x');
    sprites.update();

    const left = await picker.pick(camera, pointerAt(camera, -2, 0), [sprites]);
    const right = await picker.pick(camera, pointerAt(camera, 2, 0), [sprites]);
    const top = await picker.pick(camera, pointerAt(camera, 0, 2), [sprites]);
    const nothing = await picker.pick(camera, pointerAt(camera, 0, -3), [sprites]);

    expect(moved).to.be.true;
    expect(left?.sprite === valueAt(all, 1) && left.index === 0, `the left sprite, now in slot 0: ${left?.index}`).to.be.true;
    expect(right?.sprite === valueAt(all, 0) && right.index === 2, `the right sprite, now in slot 2: ${right?.index}`).to.be.true;
    expect(top?.sprite === all[2]).to.be.true;
    expect(nothing).to.be.undefined;
  });

  it('picks billboards and axis billboards under a camera that looks down at a slant', async () => {
    const camera = new PerspectiveCamera(50, 1, 0.1, 100);
    camera.position.set(0, 6, 8);
    camera.lookAt(0, 0, 0);
    const billboards = makeSprites(BillboardKind, [
      [-2, 1, 0],
      [2, 1, 0],
    ]);
    const axis = makeSprites(AxisKind, [
      [-2, 1, -3],
      [2, 1, -3],
    ]);
    const list = [billboards.sprites, axis.sprites];

    const hits = [];
    for (const [x, y, z] of /** @type {[number, number, number][]} */ ([
      [-2, 1, 0],
      [2, 1, 0],
      [-2, 1, -3],
      [2, 1, -3],
    ])) {
      hits.push(await picker.pick(camera, pointerAt(camera, x, y, z), list));
    }
    const between = await picker.pick(camera, pointerAt(camera, 0, 1, 0), list);

    expect(hits[0]?.sprite === billboards.all[0], 'the left billboard').to.be.true;
    expect(hits[1]?.sprite === billboards.all[1], 'the right billboard').to.be.true;
    expect(hits[2]?.sprite === valueAt(axis.all, 0) && hits[2].sprites === axis.sprites, 'the left axis billboard').to.be.true;
    expect(hits[3]?.sprite === axis.all[1], 'the right axis billboard').to.be.true;
    expect(between, 'between the sprites').to.be.undefined;
  });

  it('tells two meshes in one list apart', async () => {
    const camera = makeFlatCamera();
    const left = makeSprites(FlatKind, [[-2, 0, 0]]);
    const right = makeSprites(FlatKind, [[2, 0, 0]]);

    const hitLeft = await picker.pick(camera, pointerAt(camera, -2, 0), [right.sprites, left.sprites]);
    const hitRight = await picker.pick(camera, pointerAt(camera, 2, 0), [right.sprites, left.sprites]);

    expect(hitLeft?.sprites === left.sprites && hitLeft.sprite === left.all[0]).to.be.true;
    expect(hitRight?.sprites === right.sprites && hitRight.sprite === right.all[0]).to.be.true;
  });

  it('picks a sprite created past the first capacity of a mesh that grows', async () => {
    await withSilencedInfo(async () => {
      const camera = makeFlatCamera();
      const {sprites, all} = makeSprites(
        FlatKind,
        [
          [-2, 0, 0],
          [0, 0, 0],
          [2, 0, 0],
        ],
        {capacity: 1, grow: true},
      );

      const hit = await picker.pick(camera, pointerAt(camera, 2, 0), [sprites]);

      assert.exists(sprites.spritePool, 'the pool of the grown sprites');
      expect(sprites.spritePool.capacity).to.equal(4);
      expect(hit?.sprite === valueAt(all, 2) && hit.index === 2).to.be.true;
    });
  });

  it('picks again after a growth of a mesh it has drawn, and a sort or a growth after the call changes nothing', async () => {
    await withSilencedInfo(async () => {
      const camera = makeFlatCamera();
      const {sprites, all} = makeSprites(FlatKind, [[-2, 0, 0]], {capacity: 1, grow: true});
      const first = await picker.pick(camera, pointerAt(camera, -2, 0), [sprites]);

      // the picker drew the first geometry; the growth replaces it
      const grown = [0, 2].map((x) => {
        const sprite = spawnSprite(sprites);
        sprite.setSize(2, 2);
        sprite.setPosition(x, 0, 0);
        return sprite;
      });
      sprites.update();
      const afterGrowth = await picker.pick(camera, pointerAt(camera, 2, 0), [sprites]);
      const oldOne = await picker.pick(camera, pointerAt(camera, -2, 0), [sprites]);

      // drawn now, read back after a sort and a growth that move its slot
      const pending = picker.pick(camera, pointerAt(camera, -2, 0), [sprites]);
      const sorted = sprites.sortBy('x', {descending: true});
      for (let i = 0; i < 2; i++) spawnSprite(sprites).setPosition(0, 3, 0);
      sprites.update();
      const moved = await pending;

      expect(first?.sprite === all[0]).to.be.true;
      assert.exists(sprites.spritePool, 'the pool of the grown sprites');
      expect(sprites.spritePool.capacity).to.equal(8);
      expect(afterGrowth?.sprite === valueAt(grown, 1) && afterGrowth.index === 2, `after the growth: ${afterGrowth?.index}`).to
        .be.true;
      expect(oldOne?.sprite === all[0]).to.be.true;
      expect(sorted).to.be.true;
      expect(moved?.sprite === valueAt(all, 0) && moved.index === 0, 'the handle drawn, slot 0 at the draw').to.be.true;
      expect(sprites.spritePool.getVO(0) === all[0], 'the sort moved it').to.be.false;
      expect(sprites.spritePool.containsVO(valueAt(all, 0))).to.be.true;
    });
  });

  it('lets the geometry a growth replaced go, without another pick', async function () {
    // Firefox and WebKit have no gc() to call, and only the collector sees a geometry that stays reachable
    if (typeof globalThis.gc !== 'function') this.skip();
    const camera = makeFlatCamera();
    const old = await withSilencedInfo(async () => {
      const {sprites} = makeSprites(FlatKind, [[-2, 0, 0]], {capacity: 1, grow: true});
      const hit = await picker.pick(camera, pointerAt(camera, -2, 0), [sprites]);
      expect(hit, 'the pick drew the geometry').to.not.be.undefined;
      assert.exists(sprites.geometry, 'the geometry of the sprites');
      const ref = new WeakRef(sprites.geometry);
      // the growth disposes the geometry the pick mesh draws
      spawnSprite(sprites);
      sprites.update();
      return ref;
    });

    // three keeps the render list of the last pick, the geometry in it, until a render finds it unused
    // for more than 10 frames of the animation loop — the frames of an app that renders on
    const pickedAt = renderer.info.frame;
    while (renderer.info.frame - pickedAt <= 10) await new Promise((resolve) => requestAnimationFrame(resolve));
    renderer.render(new Scene(), camera);

    // a WeakRef keeps its target alive up to the end of the task it was made or read in
    await new Promise((resolve) => setTimeout(resolve, 0));
    for (let i = 0; i < 3; i++) globalThis.gc({execution: 'sync', type: 'major'});
    await new Promise((resolve) => setTimeout(resolve, 50));

    // a boolean: chai would print a geometry it finds alive, which walks three's object graph for minutes
    expect(old.deref() === undefined, 'the geometry the growth replaced is collected').to.be.true;
  });

  it('answers two picks in flight at once, each from its own list', async () => {
    const camera = makeFlatCamera();
    const left = makeSprites(FlatKind, [[-2, 0, 0]]);
    const right = makeSprites(FlatKind, [
      [2, 0, 0],
      [2, 2, 0],
    ]);

    const [hitLeft, hitRight, missed] = await Promise.all([
      picker.pick(camera, pointerAt(camera, -2, 0), [left.sprites]),
      picker.pick(camera, pointerAt(camera, 2, 2), [right.sprites, left.sprites]),
      picker.pick(camera, pointerAt(camera, -2, 0), [right.sprites]),
    ]);

    expect(hitLeft?.sprites === left.sprites && hitLeft.sprite === left.all[0], 'the left mesh').to.be.true;
    expect(hitRight?.sprites === right.sprites && hitRight.sprite === right.all[1], 'the upper right sprite').to.be.true;
    expect(missed, 'the left sprite was not listed').to.be.undefined;
  });

  it('picks a nine-slice panel by its corners as drawn, not as the frame stretched', async () => {
    const camera = makeFlatCamera();
    const back = makeSprites(FlatKind, [[0, 0, 0]]);
    valueAt(back.all, 0).setSize(6, 6);
    back.sprites.update();
    // a frame of 4 × 4 texels whose top left texel is transparent, its border one texel: the panel of
    // 4 × 4 units keeps that texel 1 unit square in its corner, where a stretched frame would make it 2
    const texels = Array.from({length: 16}, (_, i) => (i === 0 ? CLEAR : WHITE));
    const colorMap = keep(makeColorTexture(texels, 4, 4));
    const panels = keep(new FeatureSprites(PanelKind, {capacity: 1, textures: {colorMap}}));
    const panel = spawnSprite(panels);
    panel.setTexCoords(0, 0, 1, 1);
    panel.setSliceInsets(1, 1, 1, 1);
    panel.setSize(4, 4);
    panel.setPosition(0, 0, 1);
    panels.update();
    const list = [panels, back.sprites];

    const corner = await picker.pick(camera, pointerAt(camera, -1.5, 1.5), list);
    const besideCorner = await picker.pick(camera, pointerAt(camera, -0.5, 0.5), list);

    expect(corner?.sprites === back.sprites, 'through the transparent corner texel').to.be.true;
    expect(besideCorner?.sprite === panel, 'where a stretched frame would be transparent, the panel').to.be.true;
  });

  it('picks a palette-swapped sprite by the alpha of its frame', async () => {
    const camera = makeFlatCamera();
    const back = makeSprites(FlatKind, [[0, 0, 0]]);
    // the left texel of the frame is transparent, the right one red, which row 1 of the palette draws blue
    const colorMap = makeColorTexture([CLEAR, [255, 0, 0, 255]]);
    const palette = makeColorTexture(
      [
        [255, 0, 0, 255],
        [0, 255, 0, 255],
        [0, 0, 255, 255],
        [255, 255, 0, 255],
      ],
      2,
      2,
    );
    keep(colorMap);
    keep(palette);
    const swapped = keep(new FeatureSprites(SwappedKind, {capacity: 1, textures: {colorMap, palette}}));
    const sprite = spawnSprite(swapped);
    sprite.setSize(2, 2);
    sprite.setPosition(0, 0, 1);
    sprite.paletteRow = 1;
    swapped.update();

    const left = await picker.pick(camera, pointerAt(camera, -0.5, 0), [swapped, back.sprites]);
    const right = await picker.pick(camera, pointerAt(camera, 0.5, 0), [swapped, back.sprites]);

    expect(left?.sprites === back.sprites, 'the transparent half lets the pick through').to.be.true;
    expect(right?.sprite === sprite, 'the swapped half').to.be.true;
  });

  it('does not hit a sprite faded to nothing, but what lies behind it', async () => {
    const camera = makeFlatCamera();
    const {sprites, all} = makeSprites(FlatKind, [
      [0, 0, 0],
      [0, 0, 1],
    ]);
    const [back, front] = all;
    assert.exists(front, 'the front sprite');
    front.fade = 0;
    sprites.update();

    const hit = await picker.pick(camera, pointerAt(camera, 0, 0), [sprites]);

    expect(hit?.sprite === back, 'the faded front sprite lets the pick through').to.be.true;
  });

  it('does not hit a sprite where a ClippingGroup above it clips it away, but what lies behind, and hits it where the plane keeps it', async () => {
    const camera = makeFlatCamera();
    const back = makeSprites(FlatKind, [[0, 0, 0]]);
    const front = makeSprites(FlatKind, [[0, 0, 1]]);
    // keeps x > 0
    const clipping = new ClippingGroup();
    clipping.clippingPlanes = [new Plane(new Vector3(1, 0, 0), 0)];
    clipping.add(front.sprites);

    const left = await picker.pick(camera, pointerAt(camera, -0.5, 0), [back.sprites, front.sprites]);
    const right = await picker.pick(camera, pointerAt(camera, 0.5, 0), [back.sprites, front.sprites]);

    expect(left?.sprite === back.all[0], 'the back sprite where the plane cuts the front one away').to.be.true;
    expect(right?.sprite === front.all[0], 'the front sprite where the plane keeps it').to.be.true;
  });

  it('picks the mesh drawn later at one depth by the renderOrder of the group above it before its own', async () => {
    const camera = makeFlatCamera();
    const a = makeSprites(FlatKind, [[-0.5, 0, 0]]);
    const b = makeSprites(FlatKind, [[0.5, 0, 0]]);
    a.sprites.renderOrder = 1;
    b.sprites.renderOrder = 0;
    const groupOfA = new Group();
    groupOfA.renderOrder = 0;
    groupOfA.add(a.sprites);
    const groupOfB = new Group();
    groupOfB.renderOrder = 1;
    groupOfB.add(b.sprites);

    // three draws b after a: its group comes later
    const hit = await picker.pick(camera, pointerAt(camera, 0, 0), [a.sprites, b.sprites]);

    expect(hit?.sprites === b.sprites, 'the mesh whose group draws later').to.be.true;
    expect(hit?.sprite === b.all[0]).to.be.true;
  });

  it('builds nothing more over 50 picks of a mesh under a ClippingGroup', async () => {
    const memory = () => {
      const {textures, renderTargets, uniformBuffers, programs, geometries, attributes} = renderer.info.memory;
      return {textures, renderTargets, uniformBuffers, programs, geometries, attributes};
    };
    const camera = makeFlatCamera();
    const {sprites} = makeSprites(FlatKind, [[0, 0, 0]]);
    const clipping = new ClippingGroup();
    clipping.clippingPlanes = [new Plane(new Vector3(1, 0, 0), 0)];
    clipping.add(sprites);

    const first = await picker.pick(camera, pointerAt(camera, 0.5, 0), [sprites]);
    const afterFirst = memory();
    for (let i = 0; i < 49; i++) await picker.pick(camera, pointerAt(camera, 0.5, 0), [sprites]);

    expect(first, 'the sprite where the plane keeps it').to.not.be.undefined;
    expect(memory(), 'after 50 picks').to.deep.equal(afterFirst);
  });

  it('leaves the renderer as it found it', async () => {
    const camera = makeFlatCamera();
    const {sprites} = makeSprites(FlatKind, [[0, 0, 0]]);
    renderer.setClearColor(0x336699, 0.75);
    renderer.autoClear = false;

    const hit = await picker.pick(camera, pointerAt(camera, 0, 0), [sprites]);

    expect(hit).to.not.be.undefined;
    expect(renderer.getRenderTarget()).to.be.null;
    expect(renderer.getClearColor(new Color()).getHex()).to.equal(0x336699);
    expect(renderer.getClearAlpha()).to.equal(0.75);
    expect(renderer.autoClear).to.be.false;
    // and it renders the scene as before
    renderer.autoClear = true;
    const scene = new Scene();
    scene.add(sprites);
    expect(() => renderer.render(scene, camera)).to.not.throw();
  });

  it('builds nothing more over 50 picks, and gives back what it built with the mesh and with dispose()', async () => {
    const memory = () => {
      const {textures, renderTargets, uniformBuffers, programs, geometries, attributes} = renderer.info.memory;
      return {textures, renderTargets, uniformBuffers, programs, geometries, attributes};
    };
    const camera = makeFlatCamera();
    // not drawn on the screen: the only render objects of the sprites are the ones of the pick
    const {sprites} = makeSprites(FlatKind, [[0, 0, 0]]);
    const colorMap = sprites.getTexture('colorMap');
    assert.exists(colorMap, 'the color map of the sprites');
    const before = memory();

    await picker.pick(camera, pointerAt(camera, 0, 0), [sprites]);
    const afterFirst = memory();
    for (let i = 0; i < 49; i++) await picker.pick(camera, pointerAt(camera, 0, 0), [sprites]);
    expect(memory(), 'after 50 picks').to.deep.equal(afterFirst);

    // the pick mesh and its render object go with the mesh, the geometry of the sprites with them
    release(sprites);
    const {uniformBuffers, programs, geometries, attributes} = memory();
    expect({uniformBuffers, programs, geometries, attributes}, 'once the sprites are disposed').to.deep.equal({
      uniformBuffers: before.uniformBuffers,
      programs: before.programs,
      geometries: before.geometries,
      attributes: before.attributes,
    });

    // released here, so that the count below is read without it; the dispose() of the afterEach does
    // nothing on a disposed picker
    picker.dispose();
    expect(memory().renderTargets, 'once the picker is disposed').to.equal(before.renderTargets);

    // the color map is the caller's
    release(colorMap);
    expect(memory().textures, 'once the color map is disposed').to.equal(before.textures);
  });
});
