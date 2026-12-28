/** @import {GrassFieldOptions} from '@spearwolf/twopoint5d' */
/** @import {InstancedBufferGeometry, Node, Object3D, WebGPURenderer} from 'three/webgpu' */
import {Display, GrassField, GroundTracks, Wind} from '@spearwolf/twopoint5d';
import {assert, expect} from 'chai';
import {mix, mul, positionLocal, positionWorld, sin, step, vec3} from 'three/tsl';
import {
  FloatType,
  Mesh,
  MeshBasicNodeMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  RenderTarget,
  Scene,
  Vector3,
} from 'three/webgpu';
import {disposeKept, keep, makeContainer, readsTopDown, renderToPixels, rgbAt, valueAt} from './helpers/fixtures.js';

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

  it('grows nothing where the growth is 0 and beyond the area', async () => {
    const across = 12;
    const grass = makeField({density: 200, growth: ({x}) => step(0, x), area: {x: 0, z: 0, width: 20, depth: 6}, lean: 1});
    const {mean} = await draw(grass, lookAt([0, 0, 0], [0, 1, 0], across), across);
    expect(mean(-3.5, 0, 4), 'the side of growth 0').to.equal(0);
    expect(mean(3, 0, 4), 'the side of growth 1').to.be.above(20);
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

  it('hands `sunAt` the point of the ground the shadow lies on, for the blades and the turf alike', async () => {
    const across = 12;
    const ground = {height: (/** @type {number} */ x) => x / 2, heightNode: (/** @type {Node<'vec2'>} */ {x}) => x.mul(0.5)};
    // the lower half of the slope lies in the sun
    const sunAt = (/** @type {Node<'vec3'>} */ {y}) => step(y, 0);
    const grass = makeField({density: 300, bladeHeight: 0.5, ground, sunAt, light: (color, sunlit) => color.mul(sunlit)});
    const slope = new Mesh(keep(new PlaneGeometry(20, 20).rotateX(-Math.PI / 2)), keep(new MeshBasicNodeMaterial()));
    slope.material.colorNode = grass.turfNode(positionWorld);
    slope.rotation.z = Math.atan(0.5);
    const camera = lookAt([0, 0, 0], [0, 1, 0], across);
    const lit = await draw(grass, camera, across, [slope]);
    expect(lit.mean(-3, 0, 3), 'the lower half').to.be.above(20);
    expect(lit.mean(3, 0, 3), 'the upper half').to.equal(0);
    grass.quality = 0.001;
    const bare = await draw(grass, camera, across, [slope]);
    expect(bare.mean(-3, 0, 3), 'the turf of the lower half').to.be.above(4);
    expect(bare.mean(3, 0, 3), 'the turf of the upper half').to.equal(0);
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

  /**
   * The colour of a strip of land at the rim, 155 to 205 blade heights away, in the gusts and in the calm: that of the
   * field and that of the ground alone.
   *
   * @param {GrassFieldOptions} options
   */
  async function rimOf(options) {
    const height = options.bladeHeight ?? 1;
    const wind = keep(new Wind({strength: 0.6, size: 70 * height, direction: [0.8, 0.6]}));
    const area = {x: 0, z: -180 * height, width: 90 * height, depth: 50 * height};
    const grass = keep(new GrassField({...options, wind, area}));
    const camera = new PerspectiveCamera(24, 1, 1, 1000);
    camera.position.set(0, 24 * height, 0);
    camera.lookAt(0, 0, -180 * height);
    const material = keep(new MeshBasicNodeMaterial());
    material.colorNode = grass.turfNode(positionWorld);
    const ground = new Mesh(keep(new PlaneGeometry(2000, 2000).rotateX(-Math.PI / 2)), material);
    const float = keep(new RenderTarget(SIZE, SIZE, {type: FloatType}));
    const scene = new Scene();
    scene.add(ground, grass);
    const read = async () => {
      renderer.setRenderTarget(float);
      renderer.render(scene, camera);
      renderer.setRenderTarget(null);
      return Float32Array.from(/** @type {Float32Array} */ (await renderer.readRenderTargetPixelsAsync(float, 0, 0, SIZE, SIZE)));
    };
    const sums = {gust: {field: [0, 0, 0], turf: [0, 0, 0], count: 0}, calm: {field: [0, 0, 0], turf: [0, 0, 0], count: 0}};
    const ray = new Vector3();
    while (sums.gust.count < 2000 || sums.calm.count < 2000) {
      wind.update(2.3 * height);
      grass.update(camera);
      expect(grass.bladeCount, 'the blades drawn').to.be.above(1000);
      const field = await read();
      grass.visible = false;
      const turf = await read();
      grass.visible = true;
      for (let row = 0; row < SIZE; row++) {
        for (let x = 0; x < SIZE; x++) {
          ray
            .set(((x + 0.5) / SIZE) * 2 - 1, 1 - ((row + 0.5) / SIZE) * 2, 0.5)
            .unproject(camera)
            .sub(camera.position);
          const way = -camera.position.y / ray.y;
          const [wx, wz] = [ray.x * way, ray.z * way];
          // a blade shows before the ground some way behind it: the gusts are far wider than that, and the edge is left out
          if (Math.abs(wx) > 38 * height || wz > -160 * height || wz < -195 * height) continue;
          const gust = wind.gustAt(wx, wz);
          const sum = gust > 0.8 ? sums.gust : gust < 0.05 ? sums.calm : undefined;
          if (sum === undefined) continue;
          sum.count++;
          const i = ((topDown ? row : SIZE - 1 - row) * SIZE + x) * 4;
          for (let k = 0; k < 3; k++) {
            sum.field[k] = Number(sum.field[k]) + Number(field[i + k]);
            sum.turf[k] = Number(sum.turf[k]) + Number(turf[i + k]);
          }
        }
      }
    }
    return sums;
  }

  /** @type {[string, GrassFieldOptions][]} */
  const looks = [
    ['a meadow', {}],
    ['a lawn', {bladeHeight: 0.12}],
    [
      'wheat',
      {
        bladeWidth: 0.012,
        density: 500,
        lean: 0.12,
        bend: [0.4, 1.1],
        color: (_xz, up) => mix(vec3(0.21, 0.14, 0.02), vec3(0.69, 0.41, 0.06), up),
        ears: () => vec3(0.7).x,
        earColor: '#e9c46a',
      },
    ],
    [
      'a meadow in seed',
      {
        color: (_xz, up) => mix(vec3(0.05, 0.2, 0.04), vec3(0.2, 0.4, 0.06), up),
        ears: () => vec3(0.2).x,
        earLength: 0.6,
        earColor: '#e9d9a0',
      },
    ],
    ['a plain that glows', {lean: 0.1, density: 260, light: unlit, color: (_xz, up) => vec3(0.02, 1.2, 1.4).mul(up.mul(up))}],
  ];
  for (const [name, options] of looks) {
    it(`the ground carries the colour of ${name} on at the rim, in the gusts as in the calm`, async () => {
      const {gust, calm} = await rimOf(options);
      for (const [weather, {field, turf, count}] of Object.entries({gust, calm})) {
        for (let k = 0; k < 3; k++) {
          const [blades, ground] = [Number(field[k]) / count, Number(turf[k]) / count];
          if (ground < 0.02) continue;
          expect(blades / ground, `channel ${k} in the ${weather}: ${blades} against ${ground}`).to.be.closeTo(1, 0.08);
        }
      }
      const [windy, still] = [Number(gust.turf[1]) / gust.count, Number(calm.turf[1]) / calm.count];
      expect(windy / still, 'the gust shows').to.be.above(1.1);
    });
  }

  it('shows no sparks at the rim under multisampling, where the blades are thinner than a pixel', async () => {
    const samples = keep(new RenderTarget(SIZE, SIZE, {samples: 4}));
    const grass = keep(new GrassField({bladeHeight: 0.12, area: {x: 0, z: -29, width: 8, depth: 16}}));
    const material = keep(new MeshBasicNodeMaterial());
    material.colorNode = grass.turfNode(positionWorld);
    const ground = new Mesh(keep(new PlaneGeometry(200, 200).rotateX(-Math.PI / 2)), material);
    const camera = new PerspectiveCamera(14, 1, 0.1, 500);
    camera.position.set(0, 5, 0);
    camera.lookAt(0, 0, -29);
    const scene = new Scene();
    scene.add(ground, grass);
    grass.update(camera);
    const plain = await renderToPixels(renderer, scene, camera, target);
    const smooth = await renderToPixels(renderer, scene, camera, samples);
    const brightest = (/** @type {Uint8Array} */ pixels) => {
      let most = 0;
      for (let i = 0; i < pixels.length; i += 4) most = Math.max(most, valueAt(pixels, i) + valueAt(pixels, i + 1));
      return most;
    };
    expect(grass.bladeCount, 'the blades drawn').to.be.above(1000);
    expect(brightest(smooth)).to.be.at.most(brightest(plain) * 1.1);
  });

  it('the turf ends with the area where it is told what lies beside, and hands its glow on apart', async () => {
    const across = 12;
    const grass = makeField({density: 1, area: {x: 0, z: 0, width: 6, depth: 6}, color: () => vec3(8, 8, 8), reach: 600});
    const camera = lookAt([0, 0, 0], [0, 1, 0], across, 400);
    grass.visible = false;
    /** @param {Node<'vec3'>} color */
    const groundOf = async (color) => {
      const material = keep(new MeshBasicNodeMaterial());
      material.colorNode = color;
      const ground = new Mesh(keep(new PlaneGeometry(200, 200).rotateX(-Math.PI / 2)), material);
      return draw(grass, camera, across, [ground]);
    };
    const painted = await groundOf(grass.turfNode(positionWorld, vec3(0.2, 0.2, 0.2)));
    expect(painted.mean(0, 0, 3), 'the grass').to.equal(255);
    expect(painted.mean(4.5, 0, 1), 'what lies beside').to.be.closeTo(51, 1);
    const glow = await groundOf(grass.turfGlowNode(positionWorld).mul(0.1));
    expect(glow.mean(0, 0, 3), 'the glow of the grass').to.be.within(30, 90);
    expect(glow.mean(4.5, 0, 1), 'beside it').to.equal(0);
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
