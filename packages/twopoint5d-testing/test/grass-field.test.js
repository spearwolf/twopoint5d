/** @import {GrassFieldOptions} from '@spearwolf/twopoint5d' */
/** @import {InstancedBufferGeometry, Node, Object3D, WebGPURenderer} from 'three/webgpu' */
import {Display, GrassField, GroundTracks, Wind} from '@spearwolf/twopoint5d';
import {assert, expect} from 'chai';
import {mul, positionLocal, positionWorld, sin, step, vec3} from 'three/tsl';
import {Mesh, MeshBasicNodeMaterial, PerspectiveCamera, PlaneGeometry, RenderTarget, Scene, Vector3} from 'three/webgpu';
import {disposeKept, keep, makeContainer, readsTopDown, renderToPixels, rgbAt} from './helpers/fixtures.js';

const SIZE = 256;

/** @type {(color: Node<'vec3'>) => Node<'vec3'>} the colour as it is, without a light */
const unlit = (color) => color;
const white = () => vec3(1, 1, 1);

describe('grass field — blades on the ground, in the wind and under feet', function () {
  this.timeout(60000);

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
    display?.dispose();
    host?.remove();
  });

  /**
   * A camera so far off that a unit has the same size all over the picture, `across` units wide around `at`.
   *
   * @param {[number, number, number]} at
   * @param {[number, number, number]} from the way from `at` to the camera, 1 long
   * @param {number} across
   * @param {number} [away]
   */
  function lookAt(at, from, across, away = 60) {
    const camera = new PerspectiveCamera((Math.atan(across / 2 / away) * 360) / Math.PI, 1, 1, away * 4);
    camera.position.set(at[0] + from[0] * away, at[1] + from[1] * away, at[2] + from[2] * away);
    if (from[1] > 0.9) camera.up.set(0, 0, -1);
    camera.lookAt(...at);
    return camera;
  }

  /**
   * Draws the field and answers the brightness of the picture, 0 to 255, at a place in units from its middle, up
   * positive.
   *
   * @param {GrassField} grass
   * @param {PerspectiveCamera} camera
   * @param {number} across
   * @param {Object3D[]} [others]
   */
  async function draw(grass, camera, across, others = []) {
    const scene = new Scene();
    scene.add(grass, ...others);
    grass.update(camera);
    const pixels = await renderToPixels(renderer, scene, camera, target);
    const pixel = across / SIZE;
    const read = (/** @type {number} */ x, /** @type {number} */ y) => {
      const column = Math.floor(x / pixel + SIZE / 2);
      const row = Math.floor(SIZE / 2 - y / pixel);
      const [r, g, b] = rgbAt(pixels, SIZE, column, topDown ? row : SIZE - 1 - row);
      return (r + g + b) / 3;
    };
    /** The mean over a square around a place. */
    const mean = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ side) => {
      let sum = 0;
      let count = 0;
      for (let dx = -side / 2; dx <= side / 2; dx += pixel) {
        for (let dy = -side / 2; dy <= side / 2; dy += pixel, count++) sum += read(x + dx, y + dy);
      }
      return sum / count;
    };
    /** The highest and the lowest lit place of a column, in units. */
    const column = (/** @type {number} */ x) => {
      const lit = [];
      for (let row = 0; row < SIZE; row++) {
        const y = (SIZE / 2 - row - 0.5) * pixel;
        if (read(x, y) > 40) lit.push(y);
      }
      return {top: Math.max(...lit), bottom: Math.min(...lit), count: lit.length};
    };
    return {pixels, read, mean, column};
  }

  /** @param {GrassFieldOptions} options */
  const makeField = (options) => keep(new GrassField({color: white, light: unlit, shine: 0, ...options}));

  it('a blade grows no longer at its strongest bend', async () => {
    const across = 9;
    // one blade to a cell of 8 by 8
    const alone = {density: 1 / 64, bladeWidth: 0.4, area: {x: 4, z: 4, width: 7.9, depth: 7.9}};
    /**
     * How high the lit part of the picture is, in units.
     *
     * @param {GrassField} grass
     * @param {[number, number, number]} from
     */
    const extent = async (grass, from) => {
      const {column} = await draw(grass, lookAt([4, 0, 4], from, across), across);
      let top = -Infinity;
      let bottom = Infinity;
      for (let i = 0; i < SIZE; i++) {
        const lit = column(((i + 0.5) / SIZE - 0.5) * across);
        if (lit.count === 0) continue;
        top = Math.max(top, lit.top);
        bottom = Math.min(bottom, lit.bottom);
      }
      return top - bottom;
    };
    /** @type {[number, number, number]} */
    const front = [0, 0, 1];
    // a little to the front, or the blade would not know which way to turn
    /** @type {[number, number, number]} */
    const above = [0, 0.995, 0.0999];
    const upright = makeField({...alone, lean: 0});
    const length = await extent(upright, front);
    expect(length, 'the height of a blade that stands').to.be.within(0.5, 1.6);
    expect(await extent(upright, above), 'one that stands, from above').to.be.below(length * 0.25);

    const wind = keep(new Wind({direction: [0, 1], strength: 1}));
    const bent = makeField({...alone, lean: 0, wind, bend: [9, 9]});
    // an arc of 1.75 radians goes up to 1 / 1.75 of its length high and (1 − cos 1.75) / 1.75 of it sideways
    expect((await extent(bent, front)) / length, 'its height').to.be.closeTo(0.57, 0.06);
    expect((await extent(bent, above)) / length, 'its way to the side').to.be.closeTo(0.63, 0.07);
  });

  it('grows nothing where the height is 0 and beyond the area', async () => {
    const across = 12;
    const grass = makeField({density: 200, height: ({x}) => step(0, x), area: {x: 0, z: 0, width: 20, depth: 6}, lean: 1});
    const {mean} = await draw(grass, lookAt([0, 0, 0], [0, 1, 0], across), across);
    expect(mean(-3.5, 0, 4), 'the side of height 0').to.equal(0);
    expect(mean(3, 0, 4), 'the side of height 1').to.be.above(20);
    expect(mean(3, 5.2, 1), 'beside the area').to.equal(0);
    expect(mean(3, -5.2, 1), 'beside the area').to.equal(0);
  });

  it('its feet stand on a sloping ground', async () => {
    const across = 12;
    const grass = makeField({
      density: 300,
      bladeHeight: 0.5,
      lean: 0,
      reach: 1000,
      area: {x: 0, z: 0, width: 20, depth: 0.5},
      ground: {height: (x) => x / 2, heightNode: ({x}) => x.mul(0.5)},
    });
    const {column} = await draw(grass, lookAt([0, 0, 0], [0, 0, 1], across), across);
    for (const x of [-5, -2.5, 0, 2.5, 5]) {
      const {top, bottom} = column(x);
      expect(bottom, `the feet at x = ${x}`).to.be.closeTo(x / 2, 0.12);
      expect(top - bottom, `the height at x = ${x}`).to.be.within(0.2, 0.8);
    }
  });

  it('draws every blade that shows: a patch that draws all it holds makes the same picture', async () => {
    const hills = {
      height: (/** @type {number} */ x, /** @type {number} */ z) => 4 * Math.sin(x / 9) * Math.sin(z / 7),
      heightNode: (/** @type {Node<'vec2'>} */ {x, y}) =>
        sin(x.div(9))
          .mul(sin(y.div(7)))
          .mul(4),
    };
    const grass = keep(new GrassField({density: 12, reach: 120, ground: hills}));
    grass.quality = 0.6;
    const camera = new PerspectiveCamera(50, 1, 0.1, 500);
    camera.position.set(0, 12, 0);
    camera.lookAt(30, 0, -40);
    const scene = new Scene();
    scene.add(grass);
    grass.update(camera);
    const some = await renderToPixels(renderer, scene, camera, target);
    const drawn = grass.bladeCount;
    let held = 0;
    for (const patch of /** @type {Mesh<InstancedBufferGeometry>[]} */ (grass.children)) {
      const {count} = patch.geometry.getAttribute('bladePlace');
      patch.geometry.instanceCount = count;
      if (patch.visible) held += count;
    }
    const all = await renderToPixels(renderer, scene, camera, target);
    expect(drawn, 'the blades drawn').to.be.below(held * 0.8);
    expect(
      some.some((value, i) => i % 4 === 1 && value > 40),
      'grass in the picture',
    ).to.equal(true);
    expect(all).to.deep.equal(some);
  });

  it('the ground carries the colour of the field on at the rim', async () => {
    const wind = keep(new Wind({strength: 0.4}));
    const area = {x: 0, z: -170, width: 60, depth: 50};
    const grass = keep(new GrassField({wind, area}));
    const camera = new PerspectiveCamera(16, 1, 1, 1000);
    camera.position.set(0, 16, 0);
    camera.lookAt(0, 0, -170);
    const material = keep(new MeshBasicNodeMaterial());
    material.colorNode = grass.turfNode(positionWorld);
    const ground = new Mesh(keep(new PlaneGeometry(2000, 2000).rotateX(-Math.PI / 2)), material);
    const colourOf = async (/** @type {Object3D[]} */ objects) => {
      const scene = new Scene();
      scene.add(...objects);
      grass.update(camera);
      const pixels = await renderToPixels(renderer, scene, camera, target);
      const sum = [0, 0, 0];
      for (let y = SIZE / 2 - 12; y < SIZE / 2 + 12; y++) {
        for (let x = 40; x < SIZE - 40; x++) rgbAt(pixels, SIZE, x, y).forEach((value, i) => (sum[i] = (sum[i] ?? 0) + value));
      }
      return sum.map((value) => value / (24 * (SIZE - 80)));
    };
    const turf = await colourOf([ground]);
    const field = await colourOf([ground, grass]);
    expect(grass.bladeCount, 'the blades drawn').to.be.above(1000);
    expect(field, 'the blades show').to.not.deep.equal(turf);
    turf.forEach((value, i) => {
      expect(field[i], `channel ${i} of the field against ${value} of the ground`).to.be.closeTo(value, 0.15 * value);
    });
  });

  it('parts around a press and lies flat under it', async () => {
    const across = 8;
    const tracks = keep(new GroundTracks({size: 32, mapSize: 512}));
    const press = tracks.press({x: 0, z: 0, radius: 0.8, push: 1, crush: 1});
    tracks.update(0, renderer);
    const grass = makeField({density: 200, lean: 0, tracks, area: {x: 0, z: 0, width: 12, depth: 0.6}});
    const camera = lookAt([0, 0, 0], [0, 0, 1], across);
    const {column} = await draw(grass, camera, across);
    const beside = column(3).top;
    expect(column(0).top, 'the grass under the press').to.be.below(beside * 0.4);
    expect(column(-3).top).to.be.closeTo(beside, 0.5);

    tracks.freePress(press);
    tracks.update(0, renderer);
    const after = await draw(grass, camera, across);
    expect(after.column(0).top, 'the grass once the press is gone').to.be.closeTo(beside, 0.5);
  });

  it('the light of a gust travels with the wind, over the blades and over the ground', async () => {
    const across = 40;
    const wind = keep(new Wind({size: 14, strength: 0.7}));
    const grass = makeField({density: 40, wind, shine: 1, color: () => vec3(0.02, 0.1, 0.02)});
    const material = keep(new MeshBasicNodeMaterial());
    // the ground as far off, where it stands for the grass
    material.positionNode = positionLocal;
    material.colorNode = grass.turfNode(positionWorld);
    const ground = new Mesh(keep(new PlaneGeometry(200, 200).rotateX(-Math.PI / 2)), material);
    const camera = lookAt([0, 0, 0], [0, 1, 0], across, 150);
    /** The places of the picture in a gust and in the calm, 2 apart. */
    const places = () => {
      /** @type {{gust: [number, number][], calm: [number, number][]}} */
      const found = {gust: [], calm: []};
      for (let x = -17; x <= 17; x += 2) {
        for (let z = -17; z <= 17; z += 2) {
          const gust = wind.gustAt(x, z);
          if (gust > 0.8) found.gust.push([x, z]);
          if (gust < 0.05) found.calm.push([x, z]);
        }
      }
      return found;
    };
    for (const objects of [[], [ground]]) {
      for (let second = 0; second < 2; second++) {
        // on to the next moment with a gust in the picture
        let {gust, calm} = places();
        do {
          wind.update(0.9);
          ({gust, calm} = places());
        } while (gust.length < 3 || calm.length < 3);
        grass.visible = objects.length === 0;
        const {mean} = await draw(grass, camera, across, objects);
        const over = (/** @type {[number, number][]} */ at) => at.reduce((sum, [x, z]) => sum + mean(x, -z, 1.5), 0) / at.length;
        expect(over(gust), `the ${objects.length === 0 ? 'blades' : 'ground'} in a gust`).to.be.above(over(calm) * 1.25);
      }
    }
  });

  it('glows brighter than white as emission, and a sun below the horizon leaves the shade', async () => {
    const across = 6;
    const camera = lookAt([0, 0, 0], [0, 1, 0], across);
    const lit = keep(
      new GrassField({density: 300, lean: 1, color: () => vec3(0.4, 0.4, 0.4), sunColor: '#ffffff', shade: '#000000'}),
    );
    lit.setSun(new Vector3(0, 1, 0));
    const day = await draw(lit, camera, across);
    lit.setSun(new Vector3(0, -1, 0));
    const night = await draw(lit, camera, across);
    expect(day.mean(0, 0, 4)).to.be.above(15);
    expect(night.mean(0, 0, 4)).to.equal(0);
    // twice as bright as white: the emission adds what the colour cannot hold
    const glowing = makeField({density: 300, lean: 1, color: () => mul(vec3(1, 1, 1), 3)});
    const {read} = await draw(glowing, camera, across);
    let brightest = 0;
    for (let x = -2; x < 2; x += across / SIZE) brightest = Math.max(brightest, read(x, 0));
    expect(brightest).to.equal(255);
  });
});
