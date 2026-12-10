import {assert, expect} from 'chai';
import {
  defineSprite,
  Display,
  FeatureSprites,
  FlatPlacement,
  InstancePosition,
  PickRegistry,
  QuadBase,
  QuadSize,
  SpritePicker,
  TextureColor,
} from '@spearwolf/twopoint5d';
import {BoxGeometry, Mesh, MeshBasicNodeMaterial, Object3D, OrthographicCamera} from 'three/webgpu';
import {disposeDisplay, disposeKept, keep, makeColorTexture, makeContainer} from './helpers/fixtures.js';

const WHITE = [255, 255, 255, 255];
const FlatKind = defineSprite({base: QuadBase, features: [InstancePosition, FlatPlacement, QuadSize, TextureColor]});

// a view of 64 × 64 CSS px over 8 world units: 8 px a unit, the origin in the middle, y up
const view = {width: 64, height: 64};
const at = (/** @type {number} */ x, /** @type {number} */ y) => ({x: 32 + x * 8, y: 32 - y * 8});

describe('picking — pick targets', function () {
  /** @type {Display} */
  let display;
  /** @type {HTMLElement} */
  let host;
  /** @type {SpritePicker} */
  let picker;
  /** @type {PickRegistry} */
  let picks;
  /** @type {{camera: OrthographicCamera}} */
  let stage;

  beforeEach(async () => {
    host = makeContainer({width: 64, height: 64});
    display = new Display(host);
    await display.start();
    assert.exists(display.renderer, 'the renderer of the display after start()');
    picker = new SpritePicker(display.renderer);
    picks = new PickRegistry({picker});
    const camera = new OrthographicCamera(-4, 4, 4, -4, 0.1, 100);
    camera.position.z = 10;
    stage = {camera};
  });

  afterEach(() => {
    picks?.dispose();
    picker?.dispose();
    disposeKept();
    disposeDisplay(display);
    host?.parentNode?.removeChild(host);
  });

  /**
   * One sprite 2 units square at `(x, y, z)`, with an anchor at its centre.
   *
   * @param {number} x
   * @param {number} y
   * @param {number} [z]
   */
  const makeSprite = (x, y, z = 0) => {
    const colorMap = keep(makeColorTexture([WHITE]));
    const sprites = keep(new FeatureSprites(FlatKind, {capacity: 1, textures: {colorMap}}));
    const sprite = sprites.createSprite();
    assert.exists(sprite, 'a sprite of a mesh with room left');
    sprite.setSize(2, 2);
    sprite.setPosition(x, y, z);
    sprites.update();
    const anchor = new Object3D();
    anchor.position.set(x, y, z);
    return {sprites, sprite, anchor};
  };

  /**
   * @param {number} size
   * @param {number} x
   * @param {number} y
   * @param {number} z
   */
  const box = (size, x, y, z) => {
    const mesh = new Mesh(keep(new BoxGeometry(size, size, size)), keep(new MeshBasicNodeMaterial()));
    mesh.position.set(x, y, z);
    return mesh;
  };

  it('picks the sprite under the point through the GPU', async () => {
    const {sprites, sprite, anchor} = makeSprite(1, 1);
    picks.register({id: 'coin', stage, anchor, sprites});

    const hit = await picks.pickAsync(stage, at(1.6, 0.5), view);

    expect(hit?.target.id).to.equal('coin');
    expect(hit?.via).to.equal('sprite');
    expect(hit?.sprite?.sprite === sprite, 'the handle of the sprite').to.be.true;
    expect(await picks.pickAsync(stage, at(-3, -3), view)).to.be.undefined;
  });

  it('merges a sprite hit with the ray by depth', async () => {
    const {sprites, anchor} = makeSprite(0, 0);
    picks.register({id: 'coin', stage, anchor, sprites});
    picks.register({id: 'front', stage, anchor: new Object3D(), hitObjects: [box(1, 0.5, 0, 2)]});
    picks.register({id: 'back', stage, anchor: new Object3D(), hitObjects: [box(1, -0.5, 0, -2)]});

    expect((await picks.pickAsync(stage, at(0.5, 0), view))?.target.id, 'a hit box in front of the sprite').to.equal('front');
    expect((await picks.pickAsync(stage, at(-0.5, 0), view))?.target.id, 'a hit box behind the sprite').to.equal('coin');
  });

  it('does not pick a sprite behind a wall', async () => {
    const {sprites, anchor} = makeSprite(0, 0);
    picks.register({id: 'coin', stage, anchor, sprites});
    picks.registerOccluders(stage, [box(4, 0, 0, 3)]);

    expect(await picks.pickAsync(stage, at(0, 0), view)).to.be.undefined;
  });

  it('a tap 20 px beside a small target hits it, the same tap beside one behind a wall does not', async () => {
    const anchor = new Object3D();
    picks.register({id: 'key', stage, anchor, hitObjects: [box(0.25, 0, 0, 0)]});
    const tap = {x: 32 + 20, y: 32};

    const hit = await picks.pickAsync(stage, tap, view);
    expect(hit?.target.id).to.equal('key');
    expect(hit?.via).to.equal('tolerance');

    picks.registerOccluders(stage, [box(1, 0, 0, 3)]);
    expect(await picks.pickAsync(stage, tap, view)).to.be.undefined;
  });
});
