/** @import {Node, WebGPURenderer} from 'three/webgpu' */
import {
  bakeImpostor,
  bendByWind,
  Display,
  GrassField,
  GroundShadowMap,
  GroundTracks,
  ImpostorField,
  Map2D,
  Map2DTileRenderer,
  ObjectSquares,
  PlantingBudget,
  RectangularVisibilityArea,
  Terrain,
  TerrainMesh,
  Water,
  Wind,
} from '@spearwolf/twopoint5d';
import {assert, expect} from 'chai';
import {mix, positionWorld, vec3} from 'three/tsl';
import {
  BoxGeometry,
  Color,
  Mesh,
  MeshBasicMaterial,
  MeshBasicNodeMaterial,
  PerspectiveCamera,
  RenderTarget,
  Scene,
  Vector3,
} from 'three/webgpu';
import {diffPixels, disposeDisplay, disposeKept, keep, makeContainer, renderToPixels} from './helpers/fixtures.js';

// the frame of the guide "Open worlds", "One frame, in order": every block of an open world in one scene, called in that
// order and in others

// small, since Chromium draws in software here, and a meadow is a lot of vertices
const SIZE = 128;
const LEVEL = -1;

/** The steps of a frame as the guide numbers them. */
const ORDER = /** @type {const} */ (['move', 'want', 'work', 'land', 'stand', 'water', 'tracks', 'fields', 'shadows', 'lay']);
/** @typedef {typeof ORDER[number]} Step */

/**
 * `ORDER` with `step` put right before `other`.
 *
 * @param {Step} step
 * @param {Step} other
 */
const early = (step, other) => ORDER.flatMap((name) => (name === step ? [] : name === other ? [step, other] : [name]));

describe('a frame of an open world', function () {
  this.timeout(60000);

  /** @type {Display} */
  let display;
  /** @type {HTMLElement} */
  let host;
  /** @type {WebGPURenderer} */
  let renderer;
  /** @type {RenderTarget} */
  let target;
  // one world for all cases: each goes on where the last one stopped
  /** @type {Awaited<ReturnType<typeof makeWorld>>} */
  let world;

  before(async () => {
    host = makeContainer({width: 64, height: 64});
    display = new Display(host);
    await display.start();
    assert.exists(display.renderer, 'the renderer of the display after start()');
    renderer = display.renderer;
    display.pause = true;
    target = new RenderTarget(SIZE, SIZE);
    world = await makeWorld();
  });

  after(() => {
    disposeKept();
    target?.dispose();
    disposeDisplay(display);
    host?.remove();
  });

  /** A slope that runs down into a lake, a walker, a boat, a tree that is moved, blocks, tracks and grass. */
  async function makeWorld() {
    const scene = new Scene();
    scene.background = new Color('#89a');
    const camera = new PerspectiveCamera(55, 1, 0.1, 400);
    /** @param {number} x @param {number} z */
    const heightAt = (x, z) => 0.12 * x + Math.sin(z / 9);

    const wind = keep(new Wind({strength: 1, size: 12, speed: [6, 6]}));
    const budget = new PlantingBudget(1000);
    const terrain = keep(new Terrain({heightAt, budget, levels: [{tileSize: 40, view: 160, texels: 16}]}));
    const shadows = keep(
      new GroundShadowMap({mapSize: 512, nearHalf: 24, middleHalf: 60, farHalf: 120, endless: true, heightAt}),
    );
    shadows.setSun(new Vector3(0.3, 1, 0.8));
    /** @param {Node<'vec3'>} at */
    const sunlit = (at) => shadows.shadeAtPoint(at).oneMinus();
    const tracks = keep(new GroundTracks({size: 40, mapSize: 512, prints: {lane: {life: 60, radius: 0.6, depth: 1}}}));
    const legs = tracks.press({radius: 1, push: 1, crush: 0.6});
    const grass = keep(
      new GrassField({
        ground: terrain,
        wind,
        tracks,
        density: 40,
        bladeWidth: 0.07,
        reach: 30,
        sunAt: (xz) => sunlit(vec3(xz.x, terrain.heightNode(xz), xz.y)),
      }),
    );
    const lake = keep(new Water({level: LEVEL, groundHeight: (xz) => terrain.heightNode(xz)}));

    lake.unmirrored(grass);

    const soil = keep(new MeshBasicNodeMaterial());
    const bare = mix(vec3(0.8, 0.7, 0.5), vec3(0.2, 0.1, 0), tracks.at(positionWorld.xz).w).mul(sunlit(positionWorld));
    soil.colorNode = mix(grass.turfNode(positionWorld), bare, 0.7);
    const ground = keep(new TerrainMesh(terrain, soil));

    const post = new Mesh(
      keep(new BoxGeometry(0.6, 5, 0.6, 1, 8, 1).translate(0, 2.5, 0)),
      keep(new MeshBasicMaterial({color: '#c33'})),
    );
    const sheet = keep(await bakeImpostor(renderer, post));
    const trees = keep(
      new ImpostorField({
        features: [bendByWind(wind, {weight: 'height', bend: [1, 2.5]})],
        chunkSize: 40,
        nearLimit: 4,
        reach: 1000,
      }),
    );
    trees.addSpecies('post', {sheet, parts: post}).setUniform('windHeight', 5);
    const [tree] = trees.plant('post', [{x: 6, y: heightAt(6, -6), z: -6}]);
    assert.exists(tree);
    shadows.add(trees);

    /** @type {Set<string>} */
    const made = new Set();
    const blocks = new ObjectSquares(
      ({col, row, onFree}) => {
        made.add(`${col},${row}`);
        onFree(() => made.delete(`${col},${row}`));
      },
      {budget},
    );
    keep(blocks);
    const map = keep(new Map2D());
    map.tileWidth = map.tileHeight = 40;
    map.visibilitor = new RectangularVisibilityArea(80, 80);
    map.addTileRenderer(keep(new Map2DTileRenderer(blocks)));

    const box = keep(new BoxGeometry(1, 1, 1));
    const walker = new Mesh(box, keep(new MeshBasicMaterial({color: '#fff'})));
    const boat = new Mesh(box, walker.material);
    boat.position.set(-14, 0, -8);
    walker.position.set(-2, 0, 0);
    scene.add(ground, grass, lake, trees, walker, boat);

    let seconds = 0;
    let time = 0;
    let looksUp = false;
    /** @type {Record<Step, () => void>} */
    const steps = {
      move() {
        time += seconds;
        walker.position.x += 3 * seconds;
        tree.setPosition(6 - 2 * time, heightAt(6 - 2 * time, -6), -6);
        wind.update(seconds);
      },
      want() {
        terrain.follow(walker.position.x, walker.position.z);
        map.centerX = walker.position.x;
        map.centerY = walker.position.z;
        map.update();
      },
      work: () => budget.update(seconds),
      land: () => terrain.update(renderer),
      stand() {
        walker.position.y = terrain.height(walker.position.x, walker.position.z);
        camera.position.set(walker.position.x + 1, walker.position.y + 9, walker.position.z + 12);
        if (looksUp) camera.lookAt(camera.position.x, camera.position.y + 9, camera.position.z + 3);
        else camera.lookAt(walker.position.x - 2, walker.position.y, walker.position.z - 4);
        camera.updateMatrixWorld();
      },
      water() {
        lake.update(camera, seconds);
        boat.position.y = lake.height(boat.position.x, boat.position.z);
      },
      tracks() {
        const {x, z} = walker.position;
        if (seconds > 0) tracks.leave('lane', {x, z, yaw: Math.PI / 2, length: 3 * seconds});
        legs.x = x;
        legs.z = z;
        tracks.follow(x, z);
        tracks.update(seconds, renderer);
      },
      fields: () => trees.update(camera, renderer),
      shadows: () => shadows.update(camera, renderer),
      lay() {
        ground.update(camera);
        grass.update(camera);
      },
    };
    /** @param {number} delta @param {readonly Step[]} [order] */
    const frame = (delta, order = ORDER) => {
      seconds = delta;
      for (const step of order) steps[step]();
    };
    const picture = () => renderToPixels(renderer, scene, camera, target);

    // the land grows in by the clock of the page
    do {
      frame(0);
      await new Promise(requestAnimationFrame);
    } while (!terrain.settled || !budget.settled);
    await picture();
    const lookUp = (/** @type {boolean} */ up) => {
      looksUp = up;
    };
    return {frame, picture, walker, made, lookUp};
  }

  /**
   * The share of the picture of a frame in motion, the first after a cut of the camera from the sky down to the ground,
   * that a second frame, in which nothing moves on, draws otherwise: what one block of the first one read before
   * another had written it.
   *
   * @param {readonly Step[]} order
   */
  async function lagOf(order) {
    const {frame, picture, lookUp} = world;
    lookUp(true);
    for (let i = 0; i < 3; i++) {
      frame(0.1);
      await picture();
    }
    lookUp(false);
    frame(0.1, order);
    const moving = await picture();
    frame(0);
    const still = await picture();
    const {lit, differing} = diffPixels(moving, still);
    expect(lit, 'the lit pixels of the picture').to.be.above(0.9 * SIZE * SIZE);
    return differing / SIZE ** 2;
  }

  it('in the order of the guide, every block draws the frame it is called in', async () => {
    expect(await lagOf(ORDER)).to.equal(0);
  });

  for (const [what, step, other] of /** @type {const} */ ([
    ['the shadows before the fields that throw them', 'shadows', 'fields'],
    ['the shadows before the wind', 'shadows', 'move'],
    ['the grass and the ground before the camera', 'lay', 'stand'],
    ['the water before the camera', 'water', 'stand'],
    ['the tracks before who treads', 'tracks', 'move'],
  ])) {
    it(`${what} lags by a frame`, async () => {
      expect(await lagOf(early(step, other)), 'the share of the picture that differs').to.be.above(0.0005);
    });
  }

  it('squares handed in before the budget works are made in the same frame, after it a frame later', async () => {
    const {frame, walker, made} = world;
    const wanted = () => [...made].sort().join(' ');
    walker.position.x += 80;
    frame(0);
    const right = wanted();
    frame(0);
    expect(wanted(), 'a second frame makes nothing new').to.equal(right);

    walker.position.x += 80;
    frame(0, early('work', 'want'));
    const late = wanted();
    frame(0);
    expect(wanted()).not.to.equal(late);
  });
});
