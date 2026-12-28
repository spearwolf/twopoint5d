/** @import {GroundPrintKind, SpriteFeature} from '@spearwolf/twopoint5d' */
/** @import {Object3D, WebGPURenderer} from 'three/webgpu' */
import {
  bendByTracks,
  defineMeshKind,
  defineSprite,
  Display,
  FeatureMeshes,
  FeatureSprites,
  FlatPlacement,
  GroundTracks,
  gridBase,
  InstancePosition,
  QuadSize,
  TextureColor,
  wave,
} from '@spearwolf/twopoint5d';
import {assert, expect} from 'chai';
import {mul, positionWorld, step} from 'three/tsl';
import {
  BoxGeometry,
  Color,
  FloatType,
  Group,
  Mesh,
  MeshBasicMaterial,
  NodeMaterial,
  OrthographicCamera,
  PlaneGeometry,
  RenderTarget,
  Scene,
} from 'three/webgpu';
import {
  disposeKept,
  isNearColor,
  keep,
  makeColorTexture,
  makeContainer,
  readsTopDown,
  renderToPixels,
  rgbAt,
  spawnSprite,
  valueAt,
} from './helpers/fixtures.js';

// what the map answers is read over 8 units of ground on 128 pixels
const PROBE = 128;
const ACROSS = 8;
// the map itself: 32 texels to the unit
const SIZE = 32;
const MAP_SIZE = 1024;

const WHITE = [255, 255, 255, 255];

describe('ground tracks — prints in the ground and grass that gives way', function () {
  /** @type {HTMLElement} */
  let host;
  /** @type {Display} */
  let display;
  /** @type {WebGPURenderer} */
  let renderer;
  /** @type {boolean} */
  let topDown;

  before(async () => {
    host = makeContainer({width: 64, height: 64});
    display = new Display(host);
    await display.start();
    assert.exists(display.renderer, 'the renderer of the display after start()');
    renderer = display.renderer;
    const target = new RenderTarget(64, 64);
    topDown = await readsTopDown(renderer, target);
    target.dispose();
  });

  afterEach(disposeKept);

  after(() => {
    display?.dispose();
    host?.remove();
  });

  /**
   * @template {string} [Kind=never]
   * @param {Record<Kind, GroundPrintKind>} [prints]
   */
  const makeTracks = (prints) => keep(new GroundTracks({size: SIZE, mapSize: MAP_SIZE, prints}));

  /**
   * What `tracks.at()` answers on the ground around `(cx, cz)`, read in a fragment stage: a function of a place in
   * the world.
   *
   * @param {GroundTracks} tracks
   * @param {number} [cx]
   * @param {number} [cz]
   */
  async function readMap(tracks, cx = 0, cz = 0) {
    const target = keep(new RenderTarget(PROBE, PROBE, {type: FloatType, depthBuffer: false}));
    const material = keep(new NodeMaterial());
    material.fragmentNode = tracks.at(positionWorld.xz);
    const geometry = keep(new PlaneGeometry(ACROSS, ACROSS).rotateX(-Math.PI / 2).translate(cx, 0, cz));
    const scene = new Scene();
    scene.add(new Mesh(geometry, material));
    const camera = new OrthographicCamera(-ACROSS / 2, ACROSS / 2, ACROSS / 2, -ACROSS / 2, 0.1, 100);
    camera.position.set(cx, 10, cz);
    camera.up.set(0, 0, -1);
    camera.lookAt(cx, 0, cz);
    renderer.setRenderTarget(target);
    try {
      renderer.render(scene, camera);
    } finally {
      renderer.setRenderTarget(null);
    }
    const texels = await renderer.readRenderTargetPixelsAsync(target, 0, 0, PROBE, PROBE);
    expect(texels, 'the read-back of the probe').to.be.an.instanceof(Float32Array);
    return (/** @type {number} */ x, /** @type {number} */ z) => {
      const px = Math.floor(((x - cx) / ACROSS + 0.5) * PROBE);
      const fromTop = Math.floor(((z - cz) / ACROSS + 0.5) * PROBE);
      const i = ((topDown ? fromTop : PROBE - 1 - fromTop) * PROBE + px) * 4;
      return {
        pushX: Number(valueAt(texels, i)),
        pushZ: Number(valueAt(texels, i + 1)),
        crush: Number(valueAt(texels, i + 2)),
        depth: Number(valueAt(texels, i + 3)),
      };
    };
  }

  it('the push of a press points away from it on all four sides, and the crush lies under it', async () => {
    const tracks = makeTracks();
    tracks.press({x: 1, z: -0.5, radius: 0.5, push: 0.8, crush: 0.75});
    tracks.update(0, renderer);
    const at = await readMap(tracks);

    for (const [dx, dz] of /** @type {const} */ ([
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ])) {
      const {pushX, pushZ, crush, depth} = at(1 + dx * 0.7, -0.5 + dz * 0.7);
      const where = `on the side ${dx}, ${dz}`;
      expect(pushX * dx + pushZ * dz, `the push away ${where}`).to.be.within(0.3, 0.8);
      expect(Math.abs(pushX * dz) + Math.abs(pushZ * dx), `the push across ${where}`).to.be.below(0.08);
      expect(crush, `the crush ${where}`).to.equal(0);
      expect(depth, `the depth ${where}`).to.equal(0);
    }
    expect(at(1, -0.5).crush).to.be.closeTo(0.75, 0.01);
    expect(at(3.5, 3)).to.deep.equal({pushX: 0, pushZ: 0, crush: 0, depth: 0});
  });

  it('two presses side by side cancel between them, and add up to no more than a push of 1 and a crush of 1', async () => {
    const tracks = makeTracks();
    for (const x of [-0.6, 0.6]) tracks.press({x, radius: 0.5, push: 0.8, crush: 0});
    for (let i = 0; i < 3; i++) tracks.press({x: 0, z: 2.5, radius: 0.5, push: 1, crush: 0.6});
    tracks.update(0, renderer);
    const at = await readMap(tracks);

    expect(Math.abs(at(0.03, 0.03).pushX)).to.be.below(0.1);
    expect(at(-1.2, 0.03).pushX).to.be.below(-0.3);
    expect(at(1.2, 0.03).pushX).to.be.above(0.3);
    expect(at(0.03, 2.53).crush).to.equal(1);
    expect(at(0.6, 2.53).pushX).to.be.closeTo(1, 0.01);
  });

  it('the depth of two prints over each other is the larger, not the sum', async () => {
    const tracks = makeTracks({deep: {life: 60, radius: 1, depth: 0.7}, shallow: {life: 60, radius: 1, depth: 0.4}});
    tracks.leave('deep', {x: -0.4, z: 0});
    tracks.leave('shallow', {x: 0.4, z: 0});
    tracks.leave('shallow', {x: 0.4, z: 0});
    tracks.update(0, renderer);
    const at = await readMap(tracks);

    expect(at(0, 0).depth).to.be.closeTo(0.7, 0.01);
    expect(at(1, 0).depth).to.be.closeTo(0.4, 0.01);
    expect(at(0, 0).crush, 'the crush of three adds up to its bound').to.equal(1);
  });

  it('a print turns with its yaw, as a figure that faces +z does, and mirrored it swaps left and right', async () => {
    // deep in the quarter ahead and to the left alone
    const tracks = makeTracks({
      sole: {life: 60, radius: 1, depth: 1, shape: (p) => mul(step(0.1, p.x), step(0.1, p.y))},
    });
    /** @param {(x: number, z: number) => {depth: number}} at @param {number} x @param {number} z */
    const quarters = (at, x, z) =>
      [
        [0.5, 0.5],
        [0.5, -0.5],
        [-0.5, -0.5],
        [-0.5, 0.5],
      ].map(([dx, dz]) => Math.round(at(x + Number(dx), z + Number(dz)).depth));

    tracks.leave('sole', {x: -2, z: -2});
    tracks.leave('sole', {x: 2, z: -2, mirrored: true});
    tracks.leave('sole', {x: -2, z: 2, yaw: Math.PI / 2});
    tracks.leave('sole', {x: 2, z: 2, yaw: Math.PI / 2, mirrored: true});
    tracks.update(0, renderer);
    const at = await readMap(tracks);

    // looking along +z, +x is on the left
    expect(quarters(at, -2, -2)).to.deep.equal([1, 0, 0, 0]);
    expect(quarters(at, 2, -2)).to.deep.equal([0, 0, 0, 1]);
    // looking along +x, −z is on the left
    expect(quarters(at, -2, 2)).to.deep.equal([0, 1, 0, 0]);
    expect(quarters(at, 2, 2)).to.deep.equal([1, 0, 0, 0]);
  });

  it('strength and scale are those of the print, and a print fades over its life', async () => {
    const tracks = makeTracks({boot: {life: 10, radius: 0.5, depth: 1}});
    tracks.leave('boot', {x: -2, z: 0});
    tracks.leave('boot', {x: 2, z: 0, scale: 2, strength: 0.5});
    tracks.update(0, renderer);
    let at = await readMap(tracks);
    expect(at(-2, 0).depth).to.be.closeTo(1, 0.01);
    expect(at(-1.4, 0).depth).to.equal(0);
    expect(at(2, 0).depth).to.be.closeTo(0.5, 0.01);
    expect(at(2.6, 0).depth).to.be.closeTo(0.5, 0.01);

    // the middle of the fade, from 3.5 to 10 seconds
    tracks.update(6.75, renderer);
    at = await readMap(tracks);
    expect(at(-2, 0).depth).to.be.closeTo(0.5, 0.02);
    tracks.update(3.25, renderer);
    at = await readMap(tracks);
    expect(at(-2, 0).depth).to.equal(0);
  });

  it('follow() alone moves no print: the map and what reads it move together, with the next update', async () => {
    const tracks = makeTracks({boot: {life: 60, radius: 0.3, depth: 1}});
    tracks.leave('boot', {x: 0, z: 0});
    tracks.update(0, renderer);
    tracks.follow(1.5, -1);
    const waiting = await readMap(tracks);
    expect(waiting(0, 0).depth).to.be.closeTo(1, 0.01);
    expect(waiting(1.5, -1).depth).to.equal(0);
    tracks.update(0, renderer);
    const drawn = await readMap(tracks);
    expect(drawn(0, 0).depth).to.be.closeTo(1, 0.01);
    expect(drawn(1.5, -1).depth).to.equal(0);
  });

  it('after a step of the viewer the same prints lie at the same places, and nothing is seen at the rim', async () => {
    const tracks = makeTracks({boot: {life: 60, radius: 0.5, depth: 1, push: 0.5}});
    tracks.leave('boot', {x: 0.4, z: -0.7, yaw: 0.3});
    tracks.leave('boot', {x: 100, z: 0});
    tracks.update(0, renderer);
    const before = await readMap(tracks);
    tracks.follow(7.3, -5.1);
    tracks.update(0, renderer);
    const after = await readMap(tracks);
    for (let x = -1.5; x < 2.5; x += 0.25) {
      for (let z = -2.5; z < 1.5; z += 0.25) {
        const a = before(x, z);
        const b = after(x, z);
        for (const channel of /** @type {const} */ (['pushX', 'pushZ', 'crush', 'depth'])) {
          expect(b[channel], `${channel} at ${x}, ${z}`).to.be.closeTo(a[channel], 0.01);
        }
      }
    }

    // a print left outside the map is there once the map is
    tracks.follow(100, 0);
    tracks.update(0, renderer);
    expect((await readMap(tracks, 100, 0))(100, 0).depth).to.be.closeTo(1, 0.01);
    // the half side is 16, its last 3 % are 0.48 units
    tracks.follow(100 - 15.9, 0);
    tracks.update(0, renderer);
    expect((await readMap(tracks, 100, 0))(100, 0).depth).to.be.below(0.1);
  });

  /**
   * The least and the most of a value along the middle of a track from x = −3 to 3.
   *
   * @param {(x: number, z: number) => {crush: number, depth: number, pushZ: number}} at
   * @param {'crush' | 'depth' | 'pushZ'} channel
   * @param {number} [z]
   */
  function along(at, channel, z = 0) {
    let least = Infinity;
    let most = -Infinity;
    for (let x = -3; x <= 3; x += ACROSS / PROBE) {
      const value = at(x, z)[channel];
      least = Math.min(least, value);
      most = Math.max(most, value);
    }
    return {least, most};
  }

  it('round prints every half radius read as one track', async () => {
    const radius = 0.4;
    const tracks = makeTracks({wheel: {life: 60, radius, depth: 0.8, crush: 0.5, push: 0.4}});
    for (let x = -4; x <= 4; x += radius / 2) tracks.leave('wheel', {x, z: 0, yaw: Math.PI / 2});
    tracks.update(0, renderer);
    const at = await readMap(tracks);

    const middle = along(at, 'depth');
    expect(middle.least).to.be.closeTo(0.8, 0.01);
    // on the edge of the track as well: no scallops
    const edge = along(at, 'depth', radius * 0.7);
    expect(edge.least).to.be.above(0.7);
    expect(along(at, 'crush').least).to.equal(1);
  });

  it('prints drawn out by the way travelled join into one even track, at 40 units a second and in a curve', async () => {
    const tracks = makeTracks({wheel: {life: 60, radius: 0.2, depth: 0.8, crush: 0.5, push: 0.4}});
    // frames of uneven length, as a page has them
    let x = -5;
    for (let i = 0; x < 5; i++) {
      const way = 40 / valueAt([60, 30, 90, 144, 50], i % 5);
      x += way;
      tracks.leave('wheel', {x, z: 0.03, yaw: Math.PI / 2, length: way});
    }
    // a circle of 1.2 units in 16 pieces, below it
    const turns = 16;
    for (let i = 0; i < turns; i++) {
      const from = [1.2 * Math.cos((i / turns) * 2 * Math.PI), 2.4 + 1.2 * Math.sin((i / turns) * 2 * Math.PI)];
      const to = [1.2 * Math.cos(((i + 1) / turns) * 2 * Math.PI), 2.4 + 1.2 * Math.sin(((i + 1) / turns) * 2 * Math.PI)];
      const dx = Number(to[0]) - Number(from[0]);
      const dz = Number(to[1]) - Number(from[1]);
      tracks.leave('wheel', {x: Number(to[0]), z: Number(to[1]), yaw: Math.atan2(dx, dz), length: Math.hypot(dx, dz)});
    }
    tracks.update(0, renderer);
    const at = await readMap(tracks);

    // neither a gap nor a bead at the joints: the depth, the crush and the push beside it
    for (const [channel, z, value] of /** @type {const} */ ([
      ['depth', 0.03, 0.8],
      ['crush', 0.03, 0.5],
    ])) {
      const {least, most} = along(at, channel, z);
      expect(least, channel).to.be.closeTo(value, 0.02);
      expect(most, channel).to.be.closeTo(value, 0.02);
    }
    const north = along(at, 'pushZ', -0.3);
    expect(north.most, 'the push beside the track, away from it').to.be.below(-0.1);
    expect(north.most - north.least).to.be.below(0.02);

    for (let i = 0; i < 64; i++) {
      const angle = (i / 64) * 2 * Math.PI;
      const {depth, crush} = at(1.19 * Math.cos(angle), 2.4 + 1.19 * Math.sin(angle));
      expect(depth, `the depth of the curve at ${i}`).to.be.closeTo(0.8, 0.03);
      expect(crush, `the crush of the curve at ${i}`).to.be.closeTo(0.5, 0.08);
    }
  });

  it('hands the renderer back with its target and clear state', () => {
    const tracks = makeTracks();
    const target = keep(new RenderTarget(8, 8));
    renderer.setRenderTarget(target);
    renderer.setClearColor(0x336699, 0.5);
    tracks.press();
    tracks.update(0, renderer);
    expect(renderer.getRenderTarget()).to.equal(target);
    const color = new Color();
    // three writes into a Color as well as into the Color4 it is typed to take
    renderer.getClearColor(/** @type {any} */ (color));
    expect(color.getHex()).to.equal(0x336699);
    expect(renderer.getClearAlpha()).to.equal(0.5);
    renderer.setRenderTarget(null);
  });

  it('two hundred presses grow the pool and are all drawn', async () => {
    const tracks = makeTracks();
    const presses = Array.from({length: 200}, () => tracks.press({x: 50, radius: 0.3}));
    tracks.update(0, renderer);
    presses.forEach((press, i) => {
      press.x = -3 + (i % 5) * 1.5;
    });
    tracks.update(0, renderer);
    const at = await readMap(tracks);
    for (let i = 0; i < 5; i++) expect(at(-3 + i * 1.5, 0).crush, `the press ${i}`).to.equal(1);
    expect(at(-2.25, 0).crush).to.equal(0);
  });

  describe('bendByTracks()', () => {
    const PIXELS = 128;
    const PPU = 16;

    /** @param {Object3D} object */
    async function sideView(object) {
      const target = keep(new RenderTarget(PIXELS, PIXELS));
      const half = PIXELS / PPU / 2;
      const camera = new OrthographicCamera(-half, half, half, -half, 0.1, 100);
      // the ground at a quarter of the picture
      camera.position.set(0, half / 2, 20);
      const scene = new Scene();
      scene.add(object);
      const pixels = await renderToPixels(renderer, scene, camera, target);
      /** @type {{x: number, y: number}[]} */
      const lit = [];
      for (let row = 0; row < PIXELS; row++) {
        for (let px = 0; px < PIXELS; px++) {
          if (isNearColor(rgbAt(pixels, PIXELS, px, row), [0, 0, 0])) continue;
          const fromTop = topDown ? row : PIXELS - 1 - row;
          lit.push({x: (px + 0.5) / PPU - half, y: half * 1.5 - (fromTop + 0.5) / PPU});
        }
      }
      expect(lit.length, 'the lit pixels').to.be.above(10);
      const top = Math.max(...lit.map(({y}) => y));
      const middle = (/** @type {{x: number}[]} */ of) => of.reduce((sum, {x}) => sum + x, 0) / of.length;
      return {
        top,
        /** the middle of the uppermost and of the lowest rows */
        topX: middle(lit.filter(({y}) => y > top - 0.15)),
        footX: middle(lit.filter(({y}) => y < 0.15)),
        reach: Math.max(...lit.map(({x, y}) => Math.hypot(x, y))),
      };
    }

    /**
     * A blade 3 units high and 0.25 wide with its foot at the origin of the world, as a sprite or as a model.
     *
     * @param {'sprite' | 'model'} kind
     * @param {readonly SpriteFeature[]} features
     */
    function blade(kind, features) {
      if (kind === 'sprite') {
        const Kind = defineSprite({
          base: gridBase({columns: 1, rows: 6}),
          features: [InstancePosition, FlatPlacement, QuadSize, TextureColor, ...features],
        });
        const colorMap = keep(makeColorTexture([WHITE], 1, 1));
        const sprites = keep(new FeatureSprites(Kind, {capacity: 1, textures: {colorMap}, baseArgs: [0.5, 0.5, 0, 0.5]}));
        spawnSprite(sprites).setSize(0.25, 3);
        sprites.update();
        return sprites;
      }
      const Kind = defineMeshKind({features: [InstancePosition, ...features]});
      const geometry = keep(new BoxGeometry(0.25, 3, 0.25, 1, 6, 1).translate(0, 1.5, 0));
      const material = keep(new MeshBasicMaterial({color: 0xffffff}));
      const meshes = keep(new FeatureMeshes(Kind, {parts: [{geometry, material}], capacity: 1}));
      const instance = meshes.createInstance();
      assert.exists(instance, 'an instance of the blade');
      instance.setPosition(0, 0, 0);
      meshes.update();
      return meshes;
    }

    for (const kind of /** @type {const} */ (['sprite', 'model'])) {
      it(`a ${kind} leans away from a press beside it, its foot in place and no longer than it was`, async () => {
        const tracks = makeTracks();
        const leg = tracks.press({x: -0.6, radius: 0.5, push: 1, crush: 0});
        tracks.update(0, renderer);
        const plant = blade(kind, [bendByTracks(tracks)]);

        const right = await sideView(plant);
        expect(right.topX, 'the top, pushed towards +x').to.be.above(1);
        expect(Math.abs(right.footX), 'the foot').to.be.below(0.3);
        expect(right.top).to.be.below(2.95);
        expect(right.reach).to.be.below(3.2);

        leg.x = 0.6;
        tracks.update(0, renderer);
        expect((await sideView(plant)).topX, 'the top, pushed towards −x').to.be.below(-1);

        plant.setUniform('tracksStrength', 0);
        const stiff = await sideView(plant);
        expect(Math.abs(stiff.topX)).to.be.below(0.1);
        expect(stiff.top).to.be.closeTo(3, 0.1);
      });

      it(`a ${kind} lies down where something trod, and hardly sways there in the wave listed after it`, async () => {
        const tracks = makeTracks();
        const sway = wave({weight: 'height'});
        const plant = blade(kind, [sway, bendByTracks(tracks)]);
        tracks.update(0, renderer);
        plant.setUniform('waveHeight', 3);
        plant.setUniform('waveAmplitude', 1);
        // the sine at 1: a phase of a quarter
        plant.setUniform('time', -0.25);
        const upright = await sideView(plant);
        expect(upright.top).to.be.closeTo(3, 0.1);
        expect(upright.topX, 'the sway of a blade that stands').to.be.above(0.8);

        tracks.press({x: 0, radius: 0.5, crush: 1});
        tracks.update(0, renderer);
        const trodden = await sideView(plant);
        expect(trodden.top, 'a tenth of its height is left').to.be.closeTo(0.3, 0.1);
        expect(Math.abs(trodden.topX), 'the sway of one that lies').to.be.below(0.1);
      });
    }

    it('the push is one of the world, whichever way the mesh is moved, turned and scaled', async () => {
      const tracks = makeTracks();
      tracks.press({x: -0.6, radius: 0.5, push: 1, crush: 0});
      tracks.update(0, renderer);
      const straight = await sideView(blade('model', [bendByTracks(tracks)]));
      for (const yaw of [Math.PI / 2, Math.PI, -Math.PI / 2]) {
        const plant = blade('model', [bendByTracks(tracks)]);
        const parent = new Group();
        parent.add(plant);
        parent.rotation.y = yaw;
        parent.scale.setScalar(0.5);
        // the instance stands at the origin of the world again
        parent.position.set(0, 0, 0);
        const turned = await sideView(parent);
        expect(turned.topX, `turned by ${yaw}`).to.be.closeTo(straight.topX / 2, 0.1);
        expect(turned.top, `turned by ${yaw}`).to.be.closeTo(straight.top / 2, 0.1);
      }
    });
  });
});
