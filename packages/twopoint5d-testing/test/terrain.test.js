/** @import {Camera, Node, WebGPURenderer} from 'three/webgpu' */
import {Display, Terrain, TerrainMesh} from '@spearwolf/twopoint5d';
import {assert, expect} from 'chai';
import {normalWorld, positionWorld, texture, uv, vec4} from 'three/tsl';
import {
  DataTexture,
  FloatType,
  Mesh,
  MeshBasicNodeMaterial,
  NearestFilter,
  OrthographicCamera,
  PerspectiveCamera,
  PlaneGeometry,
  Raycaster,
  RenderTarget,
  RGBAFormat,
  Scene,
  Vector2,
  Vector3,
} from 'three/webgpu';
import {disposeKept, keep, makeContainer, readsTopDown, valueAt} from './helpers/fixtures.js';

// the places of a probe: SIDE × SIDE of them, one a pixel
const SIDE = 64;

/** Hills up to ±40, steep enough to tell a wrong sample from a right one. @type {(x: number, z: number) => number} */
const hills = (x, z) => 30 * Math.sin(x / 41) * Math.cos(z / 33) + 7 * Math.sin(x / 9.1 + 1) + 3 * Math.cos(z / 5.3);

const LEVELS = [
  {tileSize: 40, view: 280, texels: 32},
  {tileSize: 160, view: 1100, texels: 20},
];

describe('terrain — one height for the shader and the page', function () {
  // a case works out some hundred tiles, and a software renderer draws the picture of them
  this.timeout(60_000);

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
    topDown = await readsTopDown(renderer, keep(new RenderTarget(64, 64)));
  });

  afterEach(disposeKept);

  after(() => {
    display?.dispose();
    host?.remove();
  });

  /** Works everything around `(x, z)` out. @param {Terrain} terrain @param {number} x @param {number} z */
  async function settle(terrain, x, z) {
    terrain.budget.ms = 1000;
    terrain.follow(x, z);
    while (!terrain.settled) {
      terrain.budget.update(0);
      terrain.update(renderer);
      await new Promise(requestAnimationFrame);
    }
  }

  /**
   * Draws `scene` into a target of `width` × `height` floats, cleared to 0, and reads it back.
   *
   * @param {Scene} scene
   * @param {Camera} camera
   * @param {number} width
   * @param {number} height
   * @returns {Promise<Float32Array>}
   */
  async function drawFloats(scene, camera, width, height) {
    const target = keep(new RenderTarget(width, height, {type: FloatType, format: RGBAFormat}));
    target.texture.minFilter = target.texture.magFilter = NearestFilter;
    renderer.setClearColor(0x000000, 0);
    renderer.setRenderTarget(target);
    try {
      renderer.render(scene, camera);
    } finally {
      renderer.setRenderTarget(null);
    }
    const pixels = await renderer.readRenderTargetPixelsAsync(target, 0, 0, width, height);
    assert.instanceOf(pixels, Float32Array);
    assert.equal(pixels.length, width * height * 4);
    return /** @type {Float32Array} */ (pixels);
  }

  /**
   * What `nodeOf(xz)` answers at each of `places`, in their order.
   *
   * @param {[x: number, z: number][]} places
   * @param {(xz: Node<'vec2'>) => Node<'vec3'>} nodeOf
   * @returns {Promise<[number, number, number][]>}
   */
  async function probe(places, nodeOf) {
    const data = new Float32Array(SIDE * SIDE * 4);
    places.forEach(([x, z], i) => {
      data.set([x, z, i + 1, 0], i * 4);
    });
    const map = keep(new DataTexture(data, SIDE, SIDE, RGBAFormat, FloatType));
    map.minFilter = map.magFilter = NearestFilter;
    map.needsUpdate = true;
    const material = keep(new MeshBasicNodeMaterial());
    const texel = texture(map, uv());
    // alpha carries the number of the place, so the order a backend reads the rows back in does not matter
    material.outputNode = vec4(nodeOf(/** @type {Node<'vec2'>} */ (/** @type {unknown} */ (texel.xy))), texel.z);
    const scene = new Scene();
    scene.add(new Mesh(keep(new PlaneGeometry(2, 2)), material));
    const camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 10);
    camera.position.z = 1;
    const pixels = await drawFloats(scene, camera, SIDE, SIDE);
    /** @type {[number, number, number][]} */
    const answers = [];
    for (let k = 0; k < pixels.length; k += 4) {
      const number = Math.round(valueAt(pixels, k + 3));
      if (number > 0) answers[number - 1] = [valueAt(pixels, k), valueAt(pixels, k + 1), valueAt(pixels, k + 2)];
    }
    assert.equal(answers.filter(Boolean).length, places.length);
    return answers;
  }

  /** Places thrown over a square, half of them on the borders of the tiles of 40 units. @param {number} cx @param {number} cz @param {number} reach */
  function placesAround(cx, cz, reach) {
    /** @type {[number, number][]} */
    const places = [];
    for (let i = 0; i < SIDE * SIDE; i++) {
      // the fractions of multiples of two irrational numbers, spread evenly
      const x = Math.fround(cx + (((i * 0.7548776662466927) % 1) * 2 - 1) * reach);
      const z = Math.fround(cz + (((i * 0.5698402909980532) % 1) * 2 - 1) * reach);
      places.push([i % 4 === 0 ? Math.round(x / 40) * 40 : x, i % 4 === 1 ? Math.round(z / 40) * 40 : z]);
    }
    return places;
  }

  /**
   * The largest distance between `heightNode()` and `height()` over `places`.
   *
   * @param {Terrain} terrain
   * @param {[number, number][]} places
   */
  async function worstHeight(terrain, places) {
    const answers = await probe(places, (xz) => {
      const height = terrain.heightNode(xz);
      return vec4(height, terrain.heldNode(xz), 0, 0).xyz;
    });
    let worst = 0;
    answers.forEach(([height], i) => {
      const [x, z] = valueAt(places, i);
      worst = Math.max(worst, Math.abs(height - terrain.height(x, z)));
    });
    return worst;
  }

  for (const [name, cx, cz] of /** @type {const} */ ([
    ['around the origin', 3, -7],
    ['on a seam of the tape far out', 8_003, -12_333],
  ])) {
    it(`heightNode() and height() agree within 2 cm where the finest level holds the place, ${name}`, async () => {
      const terrain = keep(new Terrain({heightAt: hills, levels: LEVELS}));
      await settle(terrain, cx, cz);
      // the finest level blends out over the last 20 units of its window of 280 and more
      expect(await worstHeight(terrain, placesAround(cx, cz, 118))).to.be.below(0.02);
    });
  }

  it('heights up to ±2000 keep the 2 cm', async () => {
    /** @type {(x: number, z: number) => number} */
    const alps = (x, z) => 2000 * Math.sin(x / 3000 + 1.2) * Math.cos(z / 2500) + hills(x, z) * 0.5;
    const terrain = keep(new Terrain({heightAt: alps, levels: LEVELS}));
    for (const x of [1200, -8300]) {
      await settle(terrain, x, 90);
      expect(Math.abs(terrain.height(x, 90))).to.be.above(1500);
      expect(await worstHeight(terrain, placesAround(x, 90, 118))).to.be.below(0.02);
    }
  });

  it('agree over the rim where the levels blend, and on the coarse level as its cells allow', async () => {
    const terrain = keep(new Terrain({heightAt: hills, levels: LEVELS}));
    await settle(terrain, 3, -7);
    expect(await worstHeight(terrain, placesAround(3, -7, 540))).to.be.below(0.06);
  });

  it('normalNode() and normal() agree, layerNode() answers what fill wrote, heldNode() falls to 0 at the rim', async () => {
    const terrain = keep(
      new Terrain({
        heightAt: hills,
        levels: LEVELS,
        layers: {
          other: {texels: 4, fill() {}},
          band: {
            fill: (x, z, height, out) => {
              out[0] = 0.5 + 0.5 * Math.sin(x / 60);
              out[1] = 0.5 + 0.5 * Math.cos(z / 60);
              out[2] = height / 100 + 0.5;
            },
          },
        },
      }),
    );
    await settle(terrain, 3, -7);
    const places = placesAround(3, -7, 500);
    const normals = await probe(places, (xz) => terrain.normalNode(xz));
    const bands = await probe(places, (xz) => terrain.layerNode('band', xz).xyz);
    const target = new Vector3();
    let worstNormal = 0;
    let worstBand = 0;
    places.forEach(([x, z], i) => {
      worstNormal = Math.max(worstNormal, terrain.normal(x, z, target).distanceTo(new Vector3(...valueAt(normals, i))));
      const [r, g, b] = valueAt(bands, i);
      worstBand = Math.max(
        worstBand,
        Math.abs(r - 0.5 - 0.5 * Math.sin(x / 60)),
        Math.abs(g - 0.5 - 0.5 * Math.cos(z / 60)),
        Math.abs(b - 0.5 - terrain.height(x, z) / 100),
      );
    });
    expect(worstNormal).to.be.below(0.02);
    expect(worstBand).to.be.below(0.02);

    // the coarse window reaches over the tiles from -640 to 640 on x
    const held = await probe(
      [
        [0, 0],
        [500, 0],
        [600, 0],
        [639.9, 0],
        [641, 0],
        [5000, 0],
      ],
      (xz) => vec4(terrain.heldNode(xz), terrain.heightNode(xz), 0, 0).xyz,
    );
    expect(held.map(([value]) => Math.round(value * 100) / 100)).to.deep.equal([1, 1, 0.5, 0, 0, 0]);
    // beyond the ground it goes on as high as it ends
    expect(valueAt(held, 5)[1]).to.be.closeTo(terrain.height(639.999, 0), 0.05);
  });

  it('a tile that is not worked out shows the coarser level', async () => {
    let fine = false;
    const terrain = keep(
      new Terrain({
        heightAt: (x, z) => {
          // the fine level asks between the samples of the coarse one
          if (x % 8 !== 0 || z % 8 !== 0) fine = true;
          return hills(x, z);
        },
        levels: LEVELS,
      }),
    );
    terrain.follow(3, -7);
    terrain.budget.ms = 0.01;
    while (!fine) terrain.budget.update(0);
    terrain.update(renderer);
    expect(terrain.settled).to.equal(false);
    const places = placesAround(3, -7, 100);
    expect(await worstHeight(terrain, places)).to.be.below(0.06);
    let off = 0;
    for (const [x, z] of places) off = Math.max(off, Math.abs(terrain.height(x, z) - hills(x, z)));
    // coarse land, neither the bottom of an empty tape nor the fine land
    expect(off).to.be.within(0.5, 12);
  });

  it('a tile that comes grows out of the coarse land in the shader as height() does', async () => {
    const terrain = keep(new Terrain({heightAt: hills, levels: LEVELS}));
    await settle(terrain, 0, 0);
    terrain.follow(100, 0);
    while (!terrain.budget.settled) terrain.budget.update(0);
    terrain.update(renderer);
    await new Promise((resolve) => setTimeout(resolve, 80));
    terrain.update(renderer);
    expect(terrain.settled).to.equal(false);
    // the land that came lies beyond x = 160
    const places = placesAround(200, 0, 38);
    expect(await worstHeight(terrain, places)).to.be.below(0.06);
    const growing = places.map(([x, z]) => terrain.height(x, z));
    await settle(terrain, 100, 0);
    const grown = places.map(([x, z]) => terrain.height(x, z));
    expect(Math.max(...grown.map((height, i) => Math.abs(height - valueAt(growing, i))))).to.be.above(0.3);
  });

  describe('TerrainMesh', () => {
    const WIDTH = 320;
    const HEIGHT = 200;

    /** @param {Vector3} eye @param {Vector3} at */
    function cameraFrom(eye, at) {
      const camera = new PerspectiveCamera(60, WIDTH / HEIGHT, 0.1, 4000);
      camera.position.copy(eye);
      camera.lookAt(at);
      camera.updateMatrixWorld();
      return camera;
    }

    /** The ground whose colour is the place it shows, with an alpha of 1. @param {Terrain} terrain @param {number} [fineWithin] */
    function makeGround(terrain, fineWithin) {
      const material = keep(new MeshBasicNodeMaterial());
      material.outputNode = vec4(positionWorld, 1);
      const ground = keep(new TerrainMesh(terrain, material, fineWithin === undefined ? {} : {fineWithin}));
      const scene = new Scene();
      scene.add(ground);
      return {ground, scene};
    }

    it('stands where height() says, and raycast() answers the place of the picture', async () => {
      const terrain = keep(new Terrain({heightAt: hills, levels: LEVELS}));
      const {ground, scene} = makeGround(terrain, 10_000);
      await settle(terrain, 3, -7);
      const camera = cameraFrom(new Vector3(0, 90, 0), new Vector3(60, 0, 50));
      ground.update(camera);
      const pixels = await drawFloats(scene, camera, WIDTH, HEIGHT);
      const ray = new Raycaster();
      let hits = 0;
      let worstNear = 0;
      let worstFar = 0;
      let worstHit = 0;
      for (let k = 0; k < pixels.length; k += 4 * 97) {
        if (valueAt(pixels, k + 3) === 0) continue;
        const shown = new Vector3(valueAt(pixels, k), valueAt(pixels, k + 1), valueAt(pixels, k + 2));
        const place = shown.clone().project(camera);
        ray.setFromCamera(new Vector2(place.x, place.y), camera);
        const [hit] = ray.intersectObject(ground);
        assert.exists(hit, `a hit at ${place.toArray()}`);
        const off = Math.abs(shown.y - terrain.height(shown.x, shown.z));
        if (Math.hypot(shown.x, shown.z) < 110) worstNear = Math.max(worstNear, off);
        else worstFar = Math.max(worstFar, off);
        worstHit = Math.max(worstHit, hit.point.distanceTo(shown) / hit.distance);
        hits++;
      }
      expect(hits).to.be.above(500);
      expect(worstNear).to.be.below(0.02);
      // where two levels blend, a triangle is flat between corners that each take their own share
      expect(worstFar).to.be.below(0.2);
      expect(worstHit).to.be.below(0.002);
    });

    for (const [name, up, down, fineWithin] of /** @type {const} */ ([
      ['from 1 unit above the ground', 1, 2.5, undefined],
      ['from 200 units above it', 200, 200, undefined],
      ['with every tile drawn coarsely but the one beneath', 30, 60, 4],
    ])) {
      it(`shows no crack at the borders of tiles and levels, ${name}`, async () => {
        // terraces with steps of 9 units beside hills: a coarse neighbour is off by a lot
        /** @type {(x: number, z: number) => number} */
        const heightAt = (x, z) => hills(x, z) + (x > 0 ? 9 * Math.floor(hills(z, x) / 9) : 0);
        const terrain = keep(new Terrain({heightAt, levels: LEVELS}));
        const {ground, scene} = makeGround(terrain, fineWithin);
        await settle(terrain, 3, -7);
        // corners of four tiles, the rim of the fine level at x = -160 and x = 160, and a place in the coarse one
        for (const [x, z] of /** @type {const} */ ([
          [0, 0],
          [40, 80],
          [-160, 0],
          [160, -40],
          [160, 120],
          [320, 160],
        ])) {
          for (const [dx, dz] of /** @type {const} */ ([
            [1, 0.3],
            [-0.8, 0.9],
            [0.1, -1],
          ])) {
            const eye = new Vector3(x - dx, terrain.height(x - dx, z - dz) + up, z - dz);
            const at = new Vector3(x + dx * up, terrain.height(x, z) + up - down, z + dz * up);
            const camera = cameraFrom(eye, at.lerp(new Vector3(x, terrain.height(x, z), z), 0.7));
            ground.update(camera);
            const pixels = await drawFloats(scene, camera, WIDTH, HEIGHT);
            const ray = new Raycaster();
            let cracks = 0;
            for (let k = 0; k < WIDTH * HEIGHT; k++) {
              if (valueAt(pixels, k * 4 + 3) !== 0) continue;
              const row = Math.floor(k / WIDTH);
              const y = 1 - ((topDown ? row : HEIGHT - 1 - row) + 0.5) * (2 / HEIGHT);
              ray.setFromCamera(new Vector2((((k % WIDTH) + 0.5) * 2) / WIDTH - 1, y), camera);
              const [hit] = ray.intersectObject(ground);
              // nothing is drawn where the ray meets the ground: a crack, but for a ray that only grazes a crest
              if (hit?.normal != null && hit.normal.dot(ray.ray.direction) < -0.1) cracks++;
            }
            expect(cracks, `at ${x}, ${z} towards ${dx}, ${dz}`).to.equal(0);
          }
        }
      });
    }

    it('a tile that drops samples as the camera leaves moves nothing', async () => {
      const terrain = keep(new Terrain({heightAt: hills, levels: LEVELS}));
      const {ground, scene} = makeGround(terrain, 40); // every sample within 50 units
      await settle(terrain, 0, 0);
      // straight above the tiles from 0 to 80, so that a pixel stands for a place whatever moves
      const above = new OrthographicCamera(-40, 40, 25, -25, 0.1, 400);
      above.position.set(40, 200, 0);
      above.up.set(0, 0, -1);
      above.lookAt(40, 0, 0);
      above.updateMatrixWorld();
      const eye = new PerspectiveCamera();
      /** @type {Float32Array | undefined} */
      let last;
      /** @type {number[]} */
      let lastCounts = [];
      let switched = 0;
      let worst = 0;
      let off = 0;
      for (let x = 20; x > -60; x -= 1) {
        eye.position.set(x, 20, 0);
        eye.updateMatrixWorld();
        ground.update(eye);
        const counts = ground.children.map((mesh) => /** @type {Mesh} */ (mesh).geometry.index?.count ?? 0);
        const pixels = await drawFloats(scene, above, 80, 50);
        for (let k = 0; k < pixels.length; k += 4) {
          const [px, y, z] = [valueAt(pixels, k), valueAt(pixels, k + 1), valueAt(pixels, k + 2)];
          if (last !== undefined) worst = Math.max(worst, Math.abs(y - valueAt(last, k + 1)));
          off = Math.max(off, Math.abs(y - terrain.height(px, z)));
        }
        if (last !== undefined) switched += counts.filter((count, i) => count !== lastCounts[i]).length;
        lastCounts = counts;
        last = pixels;
      }
      expect(switched).to.be.above(4);
      // what the samples left out hold goes bit by bit over 20 units of the way
      expect(off).to.be.above(0.6);
      expect(worst).to.be.below(0.06);
    });

    it('gives a material that shades by the vertex the normal of the ground', async () => {
      const terrain = keep(new Terrain({heightAt: (x, z) => 0.5 * x - 0.25 * z, levels: LEVELS}));
      const material = keep(new MeshBasicNodeMaterial());
      material.outputNode = vec4(normalWorld, 1);
      const ground = keep(new TerrainMesh(terrain, material));
      const scene = new Scene();
      scene.add(ground);
      await settle(terrain, 0, 0);
      const camera = cameraFrom(new Vector3(0, 60, 0), new Vector3(1, 0, 1));
      ground.update(camera);
      const pixels = await drawFloats(scene, camera, WIDTH, HEIGHT);
      const expected = new Vector3(-0.5, 1, 0.25).normalize();
      for (let k = 0; k < pixels.length; k += 4 * 1009) {
        const normal = new Vector3(valueAt(pixels, k), valueAt(pixels, k + 1), valueAt(pixels, k + 2));
        expect(normal.distanceTo(expected)).to.be.below(0.01);
      }
    });
  });
});
