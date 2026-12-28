/** @import {FeatureSprites as Sprites, ImpostorSheet} from '@spearwolf/twopoint5d' */
/** @import {Object3D, WebGPURenderer} from 'three/webgpu' */
import {
  Anchor,
  bakeImpostor,
  bendByWind,
  defineMeshKind,
  defineSprite,
  Display,
  FeatureMeshes,
  FeatureSprites,
  FlatPlacement,
  GroundShadowMap,
  gridBase,
  ImpostorField,
  InstancePosition,
  QuadSize,
  TextureColor,
  Wind,
} from '@spearwolf/twopoint5d';
import {assert, expect} from 'chai';
import {positionWorld, sub, varying, vec3, vec4} from 'three/tsl';
import {
  BoxGeometry,
  ConeGeometry,
  Group,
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
  countDark,
  disposeKept,
  disposeObject,
  isLitAt,
  keep,
  makeColorTexture,
  makeContainer,
  readsTopDown,
  renderToPixels,
  spawnInstance,
  spawnSprite,
  valueAt,
} from './helpers/fixtures.js';

const SIZE = 128;
const WHITE = [255, 255, 255, 255];

/** A camera that looks at `(x, y)` from the front, `across` units wide. @param {number} across @param {number} x @param {number} y */
function cameraInFront(across, x, y) {
  const half = across / 2;
  const camera = new OrthographicCamera(-half, half, half, -half, 0.1, 100);
  camera.position.set(x, y, 50);
  return camera;
}

/** A camera straight above the origin, x to the right and z down the picture. @param {number} across */
function cameraAbove(across) {
  const half = across / 2;
  const camera = new OrthographicCamera(-half, half, half, -half, 0.1, 100);
  camera.position.set(0, 50, 0);
  camera.up.set(0, 0, -1);
  camera.lookAt(0, 0, 0);
  return camera;
}

/** A place along x in the crest of a gust. @param {Wind} wind */
function crestOf(wind) {
  for (let x = 0; x < 5000; x += 3) if (wind.gustAt(x, 0) > 0.999) return x;
  throw new Error('no gust along x');
}

describe('wind — gusts that travel, and what bends in them', function () {
  /** @type {HTMLElement} */
  let host;
  /** @type {Display} */
  let display;
  /** @type {WebGPURenderer} */
  let renderer;
  /** @type {RenderTarget} */
  let target;
  /** @type {boolean} */
  let topDown;

  before(async () => {
    host = makeContainer({width: 64, height: 64});
    display = new Display(host);
    await display.start();
    assert.exists(display.renderer, 'the renderer of the display after start()');
    renderer = display.renderer;
    target = new RenderTarget(SIZE, SIZE);
    topDown = await readsTopDown(renderer, target);
  });

  afterEach(disposeKept);

  after(() => {
    target?.dispose();
    // not through disposeDisplay(): the hook that reports what it catches has run for the last time
    display?.dispose();
    host?.remove();
  });

  /** @param {Object3D[]} objects @param {OrthographicCamera} camera */
  function picture(objects, camera) {
    const scene = new Scene();
    scene.add(...objects);
    return renderToPixels(renderer, scene, camera, target);
  }

  /** The byte offset of the pixel `column`, `fromTop`. @param {number} column @param {number} fromTop */
  const offsetOf = (column, fromTop) => ((topDown ? fromTop : SIZE - 1 - fromTop) * SIZE + column) * 4;

  it('gustNode() in the vertex and the fragment stage answers gustAt()', async () => {
    const wind = keep(new Wind({direction: [0.86, 0.51], strength: 0.7}));
    wind.update(777);
    const ACROSS = 400;
    // a vertex in the middle of every fourth pixel, so that the vertex stage is read where it was worked out
    const STEP = 4;
    const columns = SIZE / STEP;
    const width = ((columns - 1) * STEP * ACROSS) / SIZE;
    const middle = (((columns - 1) * STEP + 1 - SIZE) / 2) * (ACROSS / SIZE);
    const geometry = keep(
      new PlaneGeometry(width, width, columns - 1, columns - 1).rotateX(-Math.PI / 2).translate(middle, 0, middle),
    );
    const material = keep(new MeshBasicNodeMaterial());
    material.colorNode = vec4(wind.gustNode(positionWorld.xz), varying(wind.gustNode(positionWorld.xz)), 0, 1);
    const pixels = await picture([new Mesh(geometry, material)], cameraAbove(ACROSS));

    let checked = 0;
    let crests = 0;
    // from the second vertex on to the last but one: those on the edge of the plane may leave their pixel out
    for (let row = STEP; row < SIZE - STEP; row += STEP) {
      for (let column = STEP; column < SIZE - STEP; column += STEP) {
        const at = offsetOf(column, row);
        const x = ((column + 0.5) / SIZE - 0.5) * ACROSS;
        const z = ((row + 0.5) / SIZE - 0.5) * ACROSS;
        const gust = wind.gustAt(x, z);
        checked++;
        if (gust > 0.9) crests++;
        expect(Math.abs(valueAt(pixels, at) / 255 - gust), `fragment stage at ${x}, ${z}, gust ${gust}`).to.be.below(0.02);
        expect(Math.abs(valueAt(pixels, at + 1) / 255 - gust), `vertex stage at ${x}, ${z}, gust ${gust}`).to.be.below(0.02);
      }
    }
    expect(checked).to.be.above(800);
    expect(crests, 'places in the crest of a gust').to.be.above(20);
  });

  describe('bendByWind()', () => {
    const ACROSS = 8;
    const PPU = SIZE / ACROSS;
    const HEIGHT = 4;

    /** The columns lit in the row of the height `y`, in units from the middle of the picture. @param {Uint8Array} pixels @param {number} fromTop */
    function litColumns(pixels, fromTop) {
      let from = Infinity;
      let to = -Infinity;
      for (let column = 0; column < SIZE; column++) {
        if (!isLitAt(pixels, offsetOf(column, fromTop))) continue;
        from = Math.min(from, column);
        to = Math.max(to, column);
      }
      return {from, to};
    }

    /** Where the thing begins from the top, where it ends, and the middle of its lit columns in both rows, in units. @param {Uint8Array} pixels */
    function extentOf(pixels) {
      let first = -1;
      let last = -1;
      for (let row = 0; row < SIZE; row++) {
        if (litColumns(pixels, row).to < 0) continue;
        if (first < 0) first = row;
        last = row;
      }
      const middle = (/** @type {number} */ row) => {
        const {from, to} = litColumns(pixels, row);
        return ((from + to + 1) / 2 - SIZE / 2) / PPU;
      };
      return {top: (SIZE / 2 - first) / PPU, bottom: (SIZE / 2 - last - 1) / PPU, topAt: middle(first), bottomAt: middle(last)};
    }

    /** A sprite of a grid, a model of as many rows, both `HEIGHT` high on their foot at `x`, in `wind`. @param {Wind} wind @param {number} x */
    function plantsIn(wind, x) {
      const options = /** @type {const} */ ({bend: [0, 2], sway: 0});
      const Blade = defineSprite({
        base: gridBase({columns: 1, rows: 16}),
        features: [InstancePosition, FlatPlacement, QuadSize, Anchor, TextureColor, bendByWind(wind, options)],
      });
      /** @type {Sprites<any>} */
      const blades = keep(new FeatureSprites(Blade, {capacity: 1, textures: {colorMap: keep(makeColorTexture([WHITE], 1, 1))}}));
      const blade = spawnSprite(blades);
      blade.setSize(0.5, HEIGHT);
      blade.setAnchor(0.5, 1);
      blade.setPosition(x, 0, 0);
      blades.update();

      const Post = defineMeshKind({features: [InstancePosition, bendByWind(wind, {...options, weight: 'height'})]});
      const Banner = defineMeshKind({features: [InstancePosition, bendByWind(wind, {...options, weight: 'hang'})]});
      const material = keep(new MeshBasicMaterial({color: 0xffffff}));
      const post = keep(new BoxGeometry(0.5, HEIGHT, 0.5, 1, 16, 1).translate(0, HEIGHT / 2, 0));
      const banner = keep(new BoxGeometry(0.5, HEIGHT, 0.5, 1, 16, 1).translate(0, -HEIGHT / 2, 0));
      const posts = keep(new FeatureMeshes(Post, {parts: [{geometry: post, material}], capacity: 1}));
      const banners = keep(new FeatureMeshes(Banner, {parts: [{geometry: banner, material}], capacity: 1}));
      for (const meshes of [posts, banners]) {
        meshes.setUniform('windHeight', HEIGHT);
        spawnInstance(meshes).setPosition(x, 0, 0);
        meshes.update();
      }
      return {blades, posts, banners};
    }

    it('bends a sprite and a model alike, the foot stays and the stem keeps its length', async () => {
      const wind = keep(new Wind({strength: 1}));
      const x = crestOf(wind);
      const {blades, posts} = plantsIn(wind, x);
      const camera = cameraInFront(ACROSS, x, 0);
      const blade = extentOf(await picture([blades], camera));
      const post = extentOf(await picture([posts], camera));

      for (const [name, plant] of Object.entries({blade, post})) {
        expect(plant.bottom, `the foot of the ${name}`).to.be.closeTo(0, 1.5 / PPU);
        expect(plant.bottomAt, `the foot of the ${name} along the wind`).to.be.closeTo(0, 2 / PPU);
        expect(plant.topAt, `the top of the ${name} along the wind`).to.be.closeTo(2, 0.15);
        // the chord of a stem of 4 units curled by 1.08 radians: 4 · sin(0.54) / 0.54, its top at cos(0.54) of it
        expect(plant.top, `the height of the ${name}`).to.be.closeTo(3.26, 0.15);
      }
      expect(Math.abs(blade.topAt - post.topAt), 'the tops of the two').to.be.at.most(1.5 / PPU);
      expect(Math.abs(blade.top - post.top), 'the heights of the two').to.be.at.most(1.5 / PPU);
    });

    it('lets go of the lower end of what hangs', async () => {
      const wind = keep(new Wind({strength: 1}));
      const x = crestOf(wind);
      const {banners} = plantsIn(wind, x);
      const banner = extentOf(await picture([banners], cameraInFront(ACROSS, x, 0)));
      expect(banner.top, 'where it hangs from').to.be.closeTo(0, 1.5 / PPU);
      expect(banner.topAt).to.be.closeTo(0, 2 / PPU);
      expect(banner.bottomAt, 'its lower end').to.be.closeTo(2, 0.15);
      expect(banner.bottom, 'lifted').to.be.closeTo(-3.26, 0.15);
    });

    it('blows in the world: a mesh that is turned and moved bends as its neighbour', async () => {
      const wind = keep(new Wind({strength: 1}));
      const x = crestOf(wind);
      const {posts} = plantsIn(wind, x);
      const camera = cameraInFront(ACROSS, x, 0);
      const before = extentOf(await picture([posts], camera));
      // turned by a half turn, the instance at x lands on −x: moved back, it stands where it stood
      posts.rotation.y = Math.PI;
      posts.position.x = 2 * x;
      const turned = extentOf(await picture([posts], camera));
      expect(turned.topAt).to.be.closeTo(before.topAt, 1.5 / PPU);
      expect(turned.top).to.be.closeTo(before.top, 1.5 / PPU);
    });
  });

  describe('beside a GroundShadowMap', () => {
    /** @type {Group} */
    let tree;
    /** @type {ImpostorSheet} */
    let sheet;

    before(async () => {
      tree = new Group();
      const material = new MeshBasicMaterial({color: 0x2a7a3a});
      tree.add(new Mesh(new BoxGeometry(0.2, 2, 0.2, 1, 6, 1).translate(0, 1, 0), material));
      tree.add(new Mesh(new ConeGeometry(0.8, 2, 16, 4).translate(0, 3, 0), material));
      sheet = await bakeImpostor(renderer, tree);
    });

    after(() => {
      sheet?.dispose();
      if (tree) disposeObject(tree);
    });

    it('the near shadow bends with the tree', async () => {
      // still until the strength changes: a wind of no bend in a breeze
      const wind = keep(new Wind({strength: 0}));
      const field = keep(
        new ImpostorField({
          features: [bendByWind(wind, {weight: 'height', bend: [0, 1.5], sway: 0})],
          chunkSize: 32,
          nearLimit: 4,
          reach: 0.01,
        }),
      );
      field.addSpecies('tree', {sheet, parts: tree}).setUniform('windHeight', 4);
      field.createInstance('tree', {x: 0, y: 0, z: 0});
      const map = keep(new GroundShadowMap({mapSize: 1024, nearHalf: 8, middleHalf: 32, farHalf: 256}));
      map.setSun(new Vector3(0, 1, 0.6));
      map.add(field);
      const material = keep(new MeshBasicNodeMaterial());
      material.colorNode = vec4(vec3(sub(1, map.shadeAt(positionWorld.xz))), 1);
      const ground = new Mesh(keep(new PlaneGeometry(40, 40).rotateX(-Math.PI / 2)), material);
      const viewer = new PerspectiveCamera(50, 1, 0.1, 1000);
      viewer.position.set(0, 4, 0);
      viewer.updateMatrixWorld();

      /** The middle of the dark pixels along the wind, in units. */
      const shadowAt = async () => {
        field.update(viewer);
        map.update(viewer, renderer);
        const pixels = await picture([ground], cameraAbove(8));
        expect(countDark(pixels), 'the dark pixels of the ground').to.be.above(200);
        let sum = 0;
        let dark = 0;
        for (let row = 0; row < SIZE; row++) {
          for (let column = 0; column < SIZE; column++) {
            if (isLitAt(pixels, offsetOf(column, row))) continue;
            sum += column + 0.5 - SIZE / 2;
            dark++;
          }
        }
        return sum / dark / (SIZE / 8);
      };

      expect(await shadowAt(), 'in the calm').to.be.closeTo(0, 0.06);
      wind.strength = 1;
      const lean = 1.5 * (0.3 + 0.7 * wind.gustAt(0, 0));
      const leaning = await shadowAt();
      expect(leaning, `the shadow of a tree whose top went ${lean} along the wind`).to.be.within(0.25 * lean, lean);
    });
  });
});
