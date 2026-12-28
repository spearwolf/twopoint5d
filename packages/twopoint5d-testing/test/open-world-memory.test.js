/** @import {WebGPURenderer} from 'three/webgpu' */
import {
  bakeImpostor,
  bendByTracks,
  bendByWind,
  BillboardPlacement,
  defineSprite,
  Display,
  FieldSquares,
  GrassField,
  GroundShadowMap,
  GroundTracks,
  gridBase,
  ImpostorField,
  InstancePosition,
  ObjectSquares,
  PlantingBudget,
  QuadSize,
  SpriteField,
  SquareWindow,
  Terrain,
  TerrainMesh,
  Water,
  Wind,
} from '@spearwolf/twopoint5d';
import {assert, expect} from 'chai';
import {positionWorld} from 'three/tsl';
import {
  Bone,
  BoxGeometry,
  Float32BufferAttribute,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshBasicNodeMaterial,
  PerspectiveCamera,
  RenderTarget,
  Scene,
  Skeleton,
  SkinnedMesh,
  Uint16BufferAttribute,
} from 'three/webgpu';
import {countLit, disposeKept, keep, makeContainer, renderToPixels} from './helpers/fixtures.js';

const SQUARE = 20;
const VIEW = 100;
const heightAt = (/** @type {number} */ x, /** @type {number} */ z) => 2 * Math.sin(x / 17) * Math.cos(z / 13);

/**
 * @typedef {object} World
 * @property {Scene} scene
 * @property {PerspectiveCamera} camera
 * @property {PlantingBudget} budget
 * @property {WebGPURenderer} renderer
 */
/** @typedef {(x: number, z: number) => void} Step what a block does in a frame, after the budget */

describe('open world — memory of the renderer over a long way', function () {
  this.timeout(120000);

  /** @type {HTMLElement} */
  let host;
  /** @type {Display} */
  let display;
  /** @type {WebGPURenderer} */
  let renderer;
  /** @type {RenderTarget} */
  let target;

  before(async () => {
    host = makeContainer({width: 64, height: 64});
    display = new Display(host);
    await display.start();
    assert.exists(display.renderer, 'the renderer of the display after start()');
    renderer = display.renderer;
    target = new RenderTarget(64, 64);
  });

  afterEach(disposeKept);

  after(() => {
    target?.dispose();
    display?.dispose();
    host?.remove();
  });

  /**
   * Walks to and fro over the same land and answers what the renderer holds back at the start of the way, lap for lap.
   *
   * @param {(world: World) => Step | Promise<Step>} build
   * @param {number} [laps]
   */
  async function walk(build, laps = 4) {
    const scene = new Scene();
    const camera = new PerspectiveCamera(80, 1, 0.1, 400);
    const budget = new PlantingBudget(1000);
    const step = await build({scene, camera, budget, renderer});
    const held = [];
    renderer.setRenderTarget(target);
    try {
      for (let lap = 0; lap < laps; lap++) {
        // farther than the view is wide: nothing that stood at the start is left at the turn
        for (const x of [0, 40, 80, 120, 160, 200, 160, 120, 80, 40, 0]) {
          step(x, 0);
          renderer.render(scene, camera);
        }
        const {uniformBuffers, geometries, textures, attributes, programs} = renderer.info.memory;
        held.push({uniformBuffers, geometries, textures, attributes, programs});
      }
    } finally {
      renderer.setRenderTarget(null);
    }
    return held;
  }

  /** @param {World} world @param {number} x @param {number} z */
  const lookFrom = ({camera}, x, z) => {
    camera.position.set(x - 10, 30, z + 40);
    camera.lookAt(x, 0, z);
    camera.updateMatrixWorld();
  };

  /** @param {World} world @param {(square: import('@spearwolf/twopoint5d').ObjectSquare) => void} make @returns {Step} */
  const thingsOf = (world, make) => {
    const things = keep(new ObjectSquares(make, {budget: world.budget}));
    const window = keep(new SquareWindow(things, {tileSize: SQUARE, view: VIEW}));
    world.scene.add(things.root);
    return (x, z) => {
      window.follow(x, z);
      world.budget.update(0);
      lookFrom(world, x, z);
    };
  };

  /** @type {Record<string, (world: World) => Step | Promise<Step>>} */
  const blocks = {
    'the clones of ObjectSquares'(world) {
      const material = keep(new MeshBasicMaterial());
      const crate = new Mesh(keep(new BoxGeometry(2, 2, 2)), material);
      crate.add(new Mesh(keep(new BoxGeometry(1, 1, 1)), material));
      return thingsOf(world, ({x, z, group}) => {
        const clone = crate.clone();
        clone.position.set(x + 10, 0, z + 10);
        group.add(clone);
      });
    },
    'walkers of ObjectSquares with bones of their own'(world) {
      const material = keep(new MeshBasicMaterial());
      const geometry = keep(new BoxGeometry(2, 4, 2));
      const {count} = geometry.getAttribute('position');
      geometry.setAttribute('skinIndex', new Uint16BufferAttribute(new Uint16Array(4 * count), 4));
      geometry.setAttribute(
        'skinWeight',
        new Float32BufferAttribute(
          Array.from({length: 4 * count}, (_, i) => +(i % 4 === 0)),
          4,
        ),
      );
      return thingsOf(world, ({x, z, group, onFree}) => {
        const walker = new SkinnedMesh(geometry, material);
        const bone = new Bone();
        walker.add(bone);
        walker.bind(new Skeleton([bone]));
        walker.position.set(x + 10, 0, z + 10);
        group.add(walker);
        onFree(() => walker.skeleton.dispose());
      });
    },
    'the InstancedMesh of a square of ObjectSquares'(world) {
      const material = keep(new MeshBasicMaterial());
      const geometry = keep(new BoxGeometry(2, 2, 2));
      return thingsOf(world, ({x, z, group, onFree}) => {
        const stones = new InstancedMesh(geometry, material, 3);
        for (let i = 0; i < 3; i++) stones.setMatrixAt(i, new Matrix4().makeTranslation(x + 4 + 5 * i, 0, z + 10));
        group.add(stones);
        onFree(() => stones.dispose());
      });
    },
    'things of ObjectSquares with a geometry of their own, which throw shadows'(world) {
      const material = keep(new MeshBasicMaterial());
      const shadows = keep(new GroundShadowMap({mapSize: 256, nearHalf: 30, middleHalf: 60, farHalf: 100, endless: true}));
      const things = keep(
        new ObjectSquares(
          ({x, z, group, random, onFree}) => {
            const house = new Mesh(new BoxGeometry(4, 2 + random(), 4), material);
            house.position.set(x + 10, 1, z + 10);
            group.add(house);
            shadows.addMesh(house);
            onFree(() => {
              shadows.removeMesh(house);
              house.geometry.dispose();
            });
          },
          {budget: world.budget},
        ),
      );
      const window = keep(new SquareWindow(things, {tileSize: SQUARE, view: VIEW}));
      world.scene.add(things.root);
      return (x, z) => {
        window.follow(x, z);
        world.budget.update(0);
        lookFrom(world, x, z);
        shadows.update(world.camera, renderer);
      };
    },
    'Terrain and TerrainMesh'(world) {
      const terrain = keep(
        new Terrain({
          heightAt,
          budget: world.budget,
          levels: [
            {tileSize: 20, view: 100, texels: 8},
            {tileSize: 80, view: 320, texels: 8},
          ],
        }),
      );
      const ground = keep(new TerrainMesh(terrain, keep(new MeshBasicNodeMaterial())));
      world.scene.add(ground);
      return (x, z) => {
        terrain.follow(x, z);
        world.budget.update(0);
        terrain.update(renderer);
        lookFrom(world, x, z);
        ground.update(world.camera);
      };
    },
    async 'an ImpostorField with near models and its shadows'(world) {
      const pole = new Mesh(keep(new BoxGeometry(1, 6, 1).translate(0, 3, 0)), keep(new MeshBasicMaterial()));
      const sheet = keep(await bakeImpostor(renderer, pole, {views: 4, cellSize: 32}));
      const field = keep(new ImpostorField({chunkSize: SQUARE, nearLimit: 6}));
      field.addSpecies('pole', {sheet, parts: pole});
      const shadows = keep(new GroundShadowMap({mapSize: 256, nearHalf: 30, middleHalf: 60, farHalf: 100, endless: true}));
      shadows.add(field);
      const places = (/** @type {number} */ col, /** @type {number} */ row) => [
        {species: 'pole', x: col * SQUARE + 5, y: 0, z: row * SQUARE + 5},
        {species: 'pole', x: col * SQUARE + 14, y: 0, z: row * SQUARE + 9},
      ];
      const squares = keep(new FieldSquares(field, places, {budget: world.budget}));
      const window = keep(new SquareWindow(squares, {tileSize: SQUARE, view: VIEW}));
      world.scene.add(field);
      return (x, z) => {
        window.follow(x, z);
        world.budget.update(0);
        lookFrom(world, x, z);
        field.update(world.camera, renderer);
        shadows.update(world.camera, renderer);
      };
    },
    'a SpriteField bent by the wind and by tracks'(world) {
      const wind = keep(new Wind());
      const tracks = keep(new GroundTracks({size: 40, mapSize: 256, prints: {lane: {life: 2, capacity: 8}}}));
      const Reed = defineSprite({
        base: gridBase({columns: 1, rows: 2}),
        features: [InstancePosition, BillboardPlacement, QuadSize, bendByTracks(tracks), bendByWind(wind, {weight: 'height'})],
      });
      const field = keep(new SpriteField(Reed, {chunkSize: SQUARE, extent: 3}));
      const places = (/** @type {number} */ col, /** @type {number} */ row) => [{x: col * SQUARE + 5, y: 0, z: row * SQUARE + 5}];
      const squares = keep(
        new FieldSquares(field, places, {budget: world.budget, init: (reed) => /** @type {any} */ (reed).setSize(2, 4)}),
      );
      const window = keep(new SquareWindow(squares, {tileSize: SQUARE, view: VIEW}));
      world.scene.add(field);
      return (x, z) => {
        window.follow(x, z);
        world.budget.update(0);
        wind.update(0.1);
        tracks.leave('lane', {x, z});
        tracks.follow(x, z);
        tracks.update(0.1, renderer);
        lookFrom(world, x, z);
        field.update();
      };
    },
    'a Water with a mirror and a GrassField'(world) {
      const ground = {height: heightAt, heightNode: (/** @type {any} */ xz) => xz.x.div(17).sin().mul(xz.y.div(13).cos()).mul(2)};
      const lake = keep(new Water({level: 0, ground}));
      const grass = keep(new GrassField({density: 4, reach: 80, ground}));
      const bed = new Mesh(keep(new BoxGeometry(400, 1, 400)), keep(new MeshBasicNodeMaterial()));
      bed.position.y = -4;
      bed.material.colorNode = grass.turfNode(positionWorld);
      world.scene.add(lake, grass, bed);
      return (x, z) => {
        lookFrom(world, x, z);
        lake.stir(x, z, 1);
        lake.update(world.camera, 0.1);
        grass.update(world.camera);
      };
    },
  };

  it('draws a thing again that the page sets down anew after its square was given back', async () => {
    const thing = new Mesh(keep(new BoxGeometry(200, 1, 200)), keep(new MeshBasicMaterial({color: '#fff'})));
    /** @type {World | undefined} */
    let world;
    await walk((given) => {
      world = given;
      const things = keep(
        new ObjectSquares(({col, row, group}) => col === 0 && row === 0 && group.add(thing), {budget: given.budget}),
      );
      const window = keep(new SquareWindow(things, {tileSize: SQUARE, view: VIEW}));
      given.scene.add(things.root);
      return (x, z) => {
        window.follow(x, z);
        given.budget.update(0);
        lookFrom(given, x, z);
      };
    }, 2);
    assert.exists(world);
    expect(countLit(await renderToPixels(renderer, world.scene, world.camera, target))).to.be.above(100);
  });

  for (const [name, build] of Object.entries(blocks)) {
    it(`leaves nothing behind: ${name}`, async () => {
      const held = await walk(build);
      expect(held.at(-1)).to.deep.equal(held.at(1));
    });
  }
});
