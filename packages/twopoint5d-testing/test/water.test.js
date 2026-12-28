/** @import {WaterOptions} from '@spearwolf/twopoint5d' */
/** @import {Node, WebGPURenderer} from 'three/webgpu' */
import {
  createEmissiveBloom,
  Display,
  ParallaxProjection,
  Stage2D,
  StageDirector,
  StageRenderer,
  Water,
} from '@spearwolf/twopoint5d';
import {assert, expect} from 'chai';
import {emissive, float, mix, mrt, output, positionWorld, vec3, vec4} from 'three/tsl';
import {
  BoxGeometry,
  Color,
  Mesh,
  MeshBasicMaterial,
  MeshBasicNodeMaterial,
  PerspectiveCamera,
  RenderTarget,
  Scene,
  SphereGeometry,
  Vector3,
} from 'three/webgpu';
import {
  countColor,
  countLit,
  diffPixels,
  disposeDisplay,
  disposeKept,
  isNearColor,
  keep,
  makeContainer,
  readsTopDown,
  renderToPixels,
  readTargetPixels,
  rgbAt,
} from './helpers/fixtures.js';

const SIZE = 128;

const BLACK = [0, 0, 0];
const RED = [255, 0, 0];
const GREEN = [0, 255, 0];
const WHITE = [255, 255, 255];

/**
 * A water without a mirror, waves, sparks or a colour of its own: a sheet of glass over what lies below it.
 *
 * @type {Omit<WaterOptions, 'level'>}
 */
const GLASS = {
  mirror: false,
  swell: 0,
  ripples: 0,
  foam: 0,
  absorption: [0, 0, 0],
  reflectivity: 0,
  sky: '#000000',
  light: (color) => color,
};

describe('Water', () => {
  /** @type {Display} */
  let display;
  /** @type {HTMLElement} */
  let host;
  /** @type {WebGPURenderer} */
  let renderer;
  /** @type {RenderTarget} */
  let target;
  /** @type {boolean} */
  let topDown;
  /** @type {Scene} */
  let scene;

  before(async () => {
    host = makeContainer({width: 300, height: 200});
    display = new Display(host);
    await display.start();
    assert.exists(display.renderer, 'the renderer of the display after start()');
    renderer = display.renderer;
    // the tests draw by hand, each a picture of its own
    display.pause = true;
    const probe = new RenderTarget(SIZE, SIZE);
    topDown = await readsTopDown(renderer, probe);
    probe.dispose();
  });

  beforeEach(() => {
    target = keep(new RenderTarget(SIZE, SIZE));
    scene = new Scene();
  });

  afterEach(() => disposeKept());

  after(() => {
    disposeDisplay(display);
    host?.remove();
  });

  /**
   * A water in the scene, its sun below the horizon.
   *
   * @param {Partial<WaterOptions>} [options]
   */
  function makeWater(options) {
    const water = keep(new Water({level: 0, ...GLASS, ...options}));
    water.setSun(new Vector3(0, -1, 0));
    scene.add(water);
    return water;
  }

  /**
   * An unlit box in the scene, its colour by a node or a hex number.
   *
   * @param {number | Node<'vec3'>} color
   * @param {[width: number, height: number, depth: number]} size
   * @param {[x: number, y: number, z: number]} at
   */
  function makeBox(color, size, at) {
    const material = keep(new MeshBasicNodeMaterial(typeof color === 'number' ? {color} : {}));
    if (typeof color !== 'number') material.colorNode = color;
    const box = new Mesh(keep(new BoxGeometry(...size)), material);
    box.position.set(...at);
    scene.add(box);
    return box;
  }

  /**
   * @param {[x: number, y: number, z: number]} from
   * @param {[x: number, y: number, z: number]} to
   */
  function look(from, to) {
    const camera = new PerspectiveCamera(50, 1, 0.1, 500);
    camera.position.set(...from);
    camera.lookAt(...to);
    camera.updateMatrixWorld();
    return camera;
  }

  /** @param {PerspectiveCamera} camera */
  const draw = (camera) => renderToPixels(renderer, scene, camera, target);

  /**
   * The colour of the picture where `camera` sees the point.
   *
   * @param {ArrayLike<number>} pixels
   * @param {PerspectiveCamera} camera
   * @param {[x: number, y: number, z: number]} point
   */
  function colorAt(pixels, camera, point) {
    const {x, y} = new Vector3(...point).project(camera);
    const row = Math.floor(((1 - y) / 2) * SIZE);
    return rgbAt(pixels, SIZE, Math.floor(((x + 1) / 2) * SIZE), topDown ? row : SIZE - 1 - row);
  }

  /** @param {number[]} rgb @param {number[]} expected @param {string} what @param {number} [tolerance] */
  const expectColor = (rgb, expected, what, tolerance = 8) => {
    expect(isNearColor(rgb, expected, tolerance), `${what}: [${rgb}], expected [${expected}]`).to.equal(true);
  };

  /** A bed of red and blue stripes, a unit wide, 2 below the level. */
  const makeStripedBed = () =>
    makeBox(mix(vec3(1, 0, 0), vec3(0, 0, 1), positionWorld.x.mul(0.5).fract().step(0.5)), [60, 0.1, 60], [0, -2, 0]);

  /** Counts the copies of the picture and the draws of a scene, the one from outside included, until `stop()`. */
  function countWork() {
    const {copyFramebufferToTexture, render} = renderer;
    const work = {copies: 0, draws: 0, stop: () => Object.assign(renderer, {copyFramebufferToTexture, render})};
    renderer.copyFramebufferToTexture = (...args) => {
      work.copies++;
      return copyFramebufferToTexture.apply(renderer, args);
    };
    renderer.render = (...args) => {
      work.draws++;
      return render.apply(renderer, args);
    };
    return work;
  }

  describe('seen through', () => {
    it('shows a striped bed where it lies through a still surface, and shifted through a moving one', async () => {
      const camera = look([0, 9, 1], [0, 0, 0]);
      makeStripedBed();
      const dry = await draw(camera);
      const water = makeWater({depth: 2});
      water.update(camera, 1);
      const still = await draw(camera);
      expect(diffPixels(dry, still, 6).differing, 'pixels a still surface changes').to.equal(0);

      water.setLook({swell: 2, ripples: 1.5});
      water.update(camera, 0);
      const moved = await draw(camera);
      const {differing} = diffPixels(dry, moved, 60);
      expect(differing, 'pixels a moving surface shifts').to.be.greaterThan(200);
      // bent, not tinted: each is of one stripe or of the other, or of the edge between two
      let foreign = 0;
      for (let i = 0; i < SIZE * SIZE; i++) if (rgbAt(moved, SIZE, i % SIZE, Math.floor(i / SIZE))[1] > 12) foreign++;
      expect(foreign, 'pixels of a colour the bed does not have').to.equal(0);
    });

    it('turns from the colour of the bed to its own with the depth', async () => {
      // the ground falls by 1 in 2 along x, white, from the shore at x = 0
      const camera = look([10, 40, 0.01], [10, 0, 0]);
      const slope = makeBox(0xffffff, [80, 0.1, 40], [0, 0, 0]);
      slope.rotation.z = -Math.atan(0.5);
      const water = makeWater({
        ground: {heightNode: (xz) => xz.x.mul(-0.5)},
        absorption: [0.6, 0.5, 0.4],
        shallow: '#00ff00',
        deep: '#0000ff',
      });
      water.update(camera, 0);
      const pixels = await draw(camera);
      expectColor(colorAt(pixels, camera, [-4, 2, 0]), WHITE, 'dry land');
      const [red, green, blue] = [0.8, 4, 24].map((x) => colorAt(pixels, camera, [x, 0, 0]));
      assert.exists(red);
      assert.exists(green);
      assert.exists(blue);
      expect(red[0], 'the bed close to the shore').to.be.greaterThan(110);
      expect(green[1], 'the shallow colour takes over').to.be.greaterThan(green[0] + 70);
      expect(blue[2], 'the deep colour at the bottom').to.be.greaterThan(170);
      expect(blue[0], 'nothing of the bed at the bottom').to.be.lessThan(6);
    });

    it('never bends dry land into the water', async () => {
      // a red shore that rises out of a black bed
      const camera = look([3, 14, 6], [3, 0, 0]);
      const ground = makeBox(mix(vec3(0, 0, 0), vec3(1, 0, 0), positionWorld.y.step(0)), [40, 0.1, 40], [0, 0, 0]);
      ground.rotation.z = -Math.atan(0.5);
      const water = makeWater({ground: {heightNode: (xz) => xz.x.mul(-0.5).add(0.05)}, swell: 0, ripples: 3});
      water.update(camera, 2);
      const pixels = await draw(camera);
      expectColor(colorAt(pixels, camera, [-1, 0.5, 0]), RED, 'the shore');
      for (const x of [0.5, 0.8, 1.2, 2, 4]) {
        for (const z of [-2, -1, 0, 1, 2]) expect(colorAt(pixels, camera, [x, 0, z])[0], `(${x}, ${z})`).to.be.lessThan(30);
      }
    });
  });

  it('lays foam along the shore, and none without a ground it knows', async () => {
    const camera = look([6, 26, 0.01], [6, 0, 0]);
    const ground = makeBox(0x000000, [80, 0.1, 60], [0, 0, 0]);
    ground.rotation.z = -Math.atan(0.25);
    const known = makeWater({ground: {heightNode: (xz) => xz.x.mul(-0.25)}, foam: 1, foamColor: '#ffffff', shallow: 0, deep: 0});
    known.update(camera, 3);
    const pixels = await draw(camera);
    let [near, far] = [0, 0];
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        if (rgbAt(pixels, SIZE, x, y)[1] < 128) continue;
        // from above the picture is some 24 units wide around x = 6
        const at = 6 + ((x + 0.5) / SIZE - 0.5) * 2 * 26 * Math.tan((25 * Math.PI) / 180);
        if (at < 6) near++;
        else if (at > 14) far++;
      }
    }
    expect(near, 'pixels of foam at the shore').to.be.greaterThan(100);
    expect(far, 'pixels of foam far out').to.be.lessThan(near / 10);

    known.removeFromParent();
    makeWater({depth: 3, shallow: 0, deep: 0, foamColor: '#ffffff'}).update(camera, 3);
    expect(countColor(await draw(camera), BLACK), 'black pixels without a ground').to.be.greaterThan(SIZE * SIZE * 0.6);
    const bare = await draw(camera);
    for (const x of [1, 2, 4, 9]) expectColor(colorAt(bare, camera, [x, 0, 0]), BLACK, `the water at ${x}`);
  });

  it('keeps the foam of the shore white from high above', async () => {
    const ground = makeBox(0x000000, [80, 0.1, 60], [0, 0, 0]);
    ground.rotation.z = -Math.atan(0.25);
    const water = makeWater({ground: {heightNode: (xz) => xz.x.mul(-0.25)}, foam: 1, foamColor: '#ffffff', shallow: 0, deep: 0});
    water.update(look([6, 26, 0.01], [6, 0, 0]), 3);
    /** @param {number} height */
    const foamFrom = async (height) => {
      const camera = look([6, height, 0.01], [6, 0, 0]);
      // the same 24 units of the shore, however high the eye
      camera.fov = (Math.atan(12 / height) * 360) / Math.PI;
      camera.updateProjectionMatrix();
      water.update(camera, 0);
      const pixels = await draw(camera);
      let count = 0;
      for (let i = 0; i < SIZE * SIZE; i++) if (rgbAt(pixels, SIZE, i % SIZE, Math.floor(i / SIZE))[1] > 128) count++;
      return count;
    };
    const near = await foamFrom(26);
    expect(await foamFrom(160), 'pixels of foam from high above').to.be.within(near * 0.7, near * 1.4);
  });

  it('sends rings and foam out where it is stirred', async () => {
    const camera = look([0, 9, 1], [0, 0, 0]);
    makeStripedBed();
    const water = makeWater({depth: 2, foamColor: '#00ff00'});
    water.update(camera, 1);
    const still = await draw(camera);
    water.stir(0, 0, 1);
    water.update(camera, 0);
    const stirred = await draw(camera);
    expect(diffPixels(still, stirred, 60).differing).to.be.greaterThan(100);
    let foam = 0;
    for (let i = 0; i < SIZE * SIZE; i++) if (rgbAt(stirred, SIZE, i % SIZE, Math.floor(i / SIZE))[1] > 100) foam++;
    expect(foam, 'pixels of foam around the place').to.be.greaterThan(4);
    water.update(camera, 0);
    expect(diffPixels(stirred, await draw(camera)).differing, 'pixels another view of the moment lacks').to.equal(0);
    water.update(camera, 0.001);
    expect(diffPixels(still, await draw(camera), 60).differing, 'pixels left of it a frame later').to.equal(0);
  });

  it('leaves no ghost of an object beside it once that is in front', async () => {
    const camera = look([0, 6, 14], [0, 0, 0]);
    makeBox(0x000000, [60, 0.1, 60], [0, -2.5, 0]);
    const post = makeBox(0xff0000, [0.8, 7, 0.8], [0, 3.6, 3]);
    const water = makeWater({depth: 2.5, ripples: 4, swell: 1, shallow: 0, deep: 0});
    water.update(camera, 1);
    /** @param {Uint8Array} pixels */
    const redPixels = (pixels) => {
      let red = 0;
      for (let i = 0; i < pixels.length; i += 4) if ((pixels[i] ?? 0) > 60) red++;
      return red;
    };
    water.visible = false;
    const alone = redPixels(await draw(camera));
    water.visible = true;
    expect(redPixels(await draw(camera)), 'red pixels with a ghost').to.be.greaterThan(alone + 10);
    water.inFront(post);
    expect(redPixels(await draw(camera)), 'red pixels without one').to.equal(alone);
    water.forget(post);
    expect(redPixels(await draw(camera)), 'red pixels once forgotten').to.be.greaterThan(alone + 10);
  });

  it('draws the surface where height() says it is', async () => {
    const camera = look([0, 5, 16], [0, 0, 0]);
    const water = makeWater({depth: 3, swell: 5, absorption: [50, 50, 50], shallow: 0, deep: 0});
    water.update(camera, 7.3);
    const dot = keep(new SphereGeometry(0.12, 8, 6));
    const material = keep(new MeshBasicMaterial({color: 0x00ff00}));
    /** @type {[number, number][]} */
    const places = [];
    for (let x = -4; x <= 4; x += 2) for (let z = -4; z <= 6; z += 2) places.push([x, z]);
    const dots = places.map(([x, z]) => {
      const mesh = new Mesh(dot, material);
      mesh.position.set(x, 0, z);
      scene.add(mesh);
      water.inFront(mesh);
      return mesh;
    });
    /** @param {number} above */
    const greenWith = async (above) => {
      for (const mesh of dots) mesh.position.y = water.height(mesh.position.x, mesh.position.z) + above;
      const pixels = await draw(camera);
      let seen = 0;
      for (const mesh of dots) {
        const [, green] = colorAt(pixels, camera, [mesh.position.x, mesh.position.y, mesh.position.z]);
        if (green > 100) seen++;
      }
      return seen;
    };
    const heights = dots.map(({position}) => water.height(position.x, position.z));
    expect(Math.max(...heights) - Math.min(...heights), 'the waves are higher than the dots').to.be.greaterThan(0.3);
    // a crest between the eye and a dot may hide it
    expect(await greenWith(0.2), 'dots above the surface').to.be.greaterThan(dots.length - 4);
    expect(await greenWith(-0.2), 'dots below it').to.equal(0);
  });

  it('gathers light on the bed below its level, inside its area alone', async () => {
    const camera = look([0, 20, 0.01], [0, 0, 0]);
    const water = makeWater({area: {x: 5, z: 0, width: 10, depth: 40}});
    water.update(camera, 4);
    water.visible = false;
    const net = water.causticsNode(/** @type {Node<'vec3'>} */ (positionWorld));
    makeBox(/** @type {Node<'vec3'>} */ (vec3(net)), [30, 0.1, 30], [0, -1, 0]);
    const pixels = await draw(camera);
    let [inside, outside] = [0, 0];
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        if (rgbAt(pixels, SIZE, x, y)[0] < 40) continue;
        if (x > SIZE / 2 + 1) inside++;
        else if (x < SIZE / 2 - 1) outside++;
      }
    }
    expect(inside).to.be.greaterThan(50);
    expect(outside).to.equal(0);
  });

  it('leaves no light on the bed once it is disposed', async () => {
    const camera = look([0, 20, 0.01], [0, 0, 0]);
    const water = makeWater();
    water.update(camera, 4);
    makeBox(
      /** @type {Node<'vec3'>} */ (vec3(water.causticsNode(/** @type {Node<'vec3'>} */ (positionWorld)))),
      [30, 0.1, 30],
      [0, -1, 0],
    );
    water.visible = false;
    expect(countLit(await draw(camera)), 'lit pixels before').to.be.greaterThan(100);
    water.dispose();
    expect(countLit(await draw(camera)), 'lit pixels after').to.equal(0);
  });

  describe('the mirror', () => {
    // a red post from the surface to 4 above it, seen from 2 above: its mirror image reaches as far down
    const makeShore = () => {
      const camera = look([0, 2, 10], [0, 0, -4]);
      return {camera, post: makeBox(0xff0000, [2, 4, 1], [1.5, 2, -3])};
    };

    it('stands a post on its head, at the right place and on the right side', async () => {
      const {camera} = makeShore();
      makeWater({mirror: {scale: 1}, reflectivity: 1, depth: 3}).update(camera, 0);
      const pixels = await draw(camera);
      for (const y of [0.4, 2, 3.7]) {
        expectColor(colorAt(pixels, camera, [1.5, y, -2.5]), RED, `the post at ${y}`);
        const mirrored = colorAt(pixels, camera, [1.5, -y, -2.5]);
        expect(mirrored[0], `its image at ${-y}`).to.be.greaterThan(200);
      }
      for (const [x, y] of [
        [1.5, -4.4],
        [-1.5, -2],
        [3, -2],
      ]) {
        expectColor(colorAt(pixels, camera, [x ?? 0, y ?? 0, -2.5]), BLACK, `beside the image at (${x}, ${y})`);
      }
    });

    it('leaves out what is unmirrored, and shows the sky colour without a mirror', async () => {
      const {camera, post} = makeShore();
      const water = makeWater({reflectivity: 1, depth: 3, mirror: {scale: 1}});
      water.update(camera, 0);
      water.unmirrored(post);
      const bare = await draw(camera);
      expectColor(colorAt(bare, camera, [1.5, -2, -2.5]), BLACK, 'no image');
      expectColor(colorAt(bare, camera, [1.5, 2, -2.5]), RED, 'the post itself');
      expect(post.visible).to.equal(true);
      water.forget(post);
      expect(colorAt(await draw(camera), camera, [1.5, -2, -2.5])[0], 'the image is back').to.be.greaterThan(200);

      water.removeFromParent();
      const plain = makeWater({reflectivity: 1, depth: 3, sky: '#0000ff'});
      plain.update(camera, 0);
      const sky = colorAt(await draw(camera), camera, [1.5, -2, -2.5]);
      expect(sky[2], 'the sky on it').to.be.greaterThan(200);
      expect(sky[0], 'no image in it').to.be.lessThan(8);
    });

    it('follows two pictures drawn within one tick, as a paused display draws them', async () => {
      const {camera, post} = makeShore();
      makeWater({mirror: {scale: 1}, reflectivity: 1, depth: 3}).update(camera, 0);
      // no await in between: three.js counts a frame per tick of its loop, and both fall into one
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      post.material.color.set(0x00ff00);
      renderer.render(scene, camera);
      renderer.setRenderTarget(null);
      const image = colorAt(await readTargetPixels(renderer, target), camera, [1.5, -2, -2.5]);
      expect(image[1], 'the image is green by now').to.be.greaterThan(200);
      expect(image[0]).to.be.lessThan(8);
    });

    for (const [name, columns, rows] of /** @type {const} */ ([
      ['side by side', 2, 1],
      ['one above the other', 1, 2],
    ])) {
      it(`belongs to its own view in a split screen, ${name}`, async () => {
        const {camera: left} = makeShore();
        makeStripedBed();
        const right = look([4, 3, 8], [1.5, 0, -4]);
        const water = makeWater({mirror: {scale: 1}, reflectivity: 0.6, depth: 2, ripples: 0.5});
        const split = keep(new RenderTarget(SIZE * columns, SIZE * rows));
        const views = [left, right];
        /** @type {Uint8Array[]} */
        const alone = [];
        for (const camera of views) {
          water.update(camera, 0);
          alone.push(await draw(camera));
        }

        split.scissorTest = true;
        renderer.setClearColor(0x000000, 1);
        renderer.setRenderTarget(split);
        views.forEach((camera, i) => {
          const [x, y] = columns === 2 ? [i * SIZE, 0] : [0, i * SIZE];
          split.viewport.set(x, y, SIZE, SIZE);
          split.scissor.set(x, y, SIZE, SIZE);
          water.update(camera, 0);
          renderer.autoClear = i === 0;
          renderer.render(scene, camera);
        });
        renderer.autoClear = true;
        renderer.setRenderTarget(null);
        const pixels = await readTargetPixels(renderer, split);

        const width = SIZE * columns;
        const height = SIZE * rows;
        views.forEach((_, i) => {
          const [x0, y0] = columns === 2 ? [i * SIZE, 0] : [0, i * SIZE];
          const view = alone[i];
          assert.exists(view);
          let differing = 0;
          for (let y = 0; y < SIZE; y++) {
            for (let x = 0; x < SIZE; x++) {
              // the rows of a read-back run from the top or from the bottom, the viewport counts from the top
              const row = topDown ? y0 + y : height - 1 - (y0 + y);
              const same = rgbAt(view, SIZE, x, topDown ? y : SIZE - 1 - y);
              if (!isNearColor(rgbAt(pixels, width, x0 + x, row), same, 24)) differing++;
            }
          }
          expect(differing, `pixels of view ${i} that differ from the view alone`).to.be.lessThan(SIZE * SIZE * 0.03);
        });
      });
    }

    it('has the size of the picture drawn, times its scale, whatever the canvas', async () => {
      const {camera} = makeShore();
      makeWater({mirror: {scale: 0.5}}).update(camera, 0);
      /** @type {number[][]} */
      const sizes = [];
      const {setRenderTarget} = renderer;
      renderer.setRenderTarget = (drawn, ...rest) => {
        if (drawn != null && drawn !== target) sizes.push([drawn.width, drawn.height]);
        return setRenderTarget.call(renderer, drawn, ...rest);
      };
      try {
        await draw(camera);
      } finally {
        renderer.setRenderTarget = setRenderTarget;
      }
      const {width, height} = renderer.domElement;
      const share = Math.max(SIZE / width, SIZE / height) * 0.5;
      expect(sizes).to.deep.include([Math.round(width * share), Math.round(height * share)]);
    });
  });

  it('copies and mirrors nothing while it is out of sight, and once each while it is in sight', async () => {
    makeStripedBed();
    const water = makeWater({mirror: {scale: 0.5}, area: {x: 0, z: 0, width: 10, depth: 10}});
    const [towards, away] = [look([0, 5, 14], [0, 0, 0]), look([0, 5, 14], [0, 4, 40])];
    const work = countWork();
    try {
      water.update(away, 0);
      await draw(away);
      expect([work.copies, work.draws], 'out of sight').to.deep.equal([0, 1]);
      water.update(towards, 0);
      await draw(towards);
      expect([work.copies, work.draws], 'in sight').to.deep.equal([1, 3]);
      water.wet = new Set();
      water.update(towards, 0);
      await draw(towards);
      expect([work.copies, work.draws], 'over dry land').to.deep.equal([1, 4]);
    } finally {
      work.stop();
    }
  });

  it('two waters at different levels stand in one scene, each with a copy and a mirror of its own', async () => {
    const camera = look([0, 12, 16], [0, 2, 0]);
    makeBox(0xffffff, [60, 0.1, 60], [0, -3, 0]);
    // a tub on the lake, its water 4 above that
    makeBox(0xffffff, [6, 6, 6], [6, 0, 0]);
    const lake = makeWater({mirror: {}, absorption: [9, 9, 9], shallow: '#0000ff', deep: '#0000ff', depth: 3});
    const tub = makeWater({
      level: 4,
      area: {x: 6, z: 0, width: 5, depth: 5},
      depth: 1,
      mirror: {},
      absorption: [9, 9, 9],
      shallow: '#00ff00',
      deep: '#00ff00',
    });
    lake.update(camera, 0);
    tub.update(camera, 0);
    const work = countWork();
    try {
      const pixels = await draw(camera);
      expect([work.copies, work.draws]).to.deep.equal([2, 3]);
      const [blue, green] = [colorAt(pixels, camera, [-5, 0, 0]), colorAt(pixels, camera, [6, 4, 0])];
      expect(blue[2] - blue[1], 'the lake is blue').to.be.greaterThan(150);
      expect(green[1] - green[2], 'the tub is green').to.be.greaterThan(150);

      // glass over the lake shows the lake: the lower water is drawn before the higher one
      tub.setLook({absorption: [0, 0, 0]});
      scene.remove(...scene.children.filter((child) => child instanceof Mesh));
      const through = colorAt(await draw(camera), camera, [6, 4, 0]);
      expect(through[2] - through[1], 'the lake through the tub').to.be.greaterThan(120);
    } finally {
      work.stop();
    }
  });

  it('shows the same picture through a plain stage, a stage that blooms and a layer of a director, multisampled or not', async () => {
    const projection = () =>
      new ParallaxProjection('xy|bottom-left', {fit: 'contain', width: 12, distanceToProjectionPlane: 12, far: 500});
    /** @type {{name: string, colors: number[][]}[]} */
    const pictures = [];
    for (const samples of [0, 4]) {
      for (const name of /** @type {const} */ (['plain', 'bloom', 'director'])) {
        const stage = keep(new Stage2D(projection()));
        scene = stage.scene;
        makeStripedBed();
        makeBox(0xff0000, [2, 4, 1], [1.5, 2, -3]);
        const water = makeWater({
          mirror: {scale: 1},
          reflectivity: 0.5,
          depth: 2,
          absorption: [0.2, 0.2, 0.2],
          shallow: '#00ff00',
          deep: '#00ff00',
        });
        if (name === 'bloom') stage.postProcess = createEmissiveBloom({strength: 0});
        const output = keep(new RenderTarget(SIZE, SIZE, {samples}));
        const host = keep(name === 'director' ? new StageDirector() : new StageRenderer());
        host.setClearColor(new Color(0), 1);
        host.outputRenderTarget = output;
        host.resize(SIZE, SIZE);
        if (host instanceof StageDirector) host.setStack([stage]);
        else host.add(stage);
        host.updateFrame(0, 0, 0);
        const camera = /** @type {PerspectiveCamera} */ (stage.camera);
        camera.position.set(0, 3, 10);
        camera.lookAt(0, 0, -4);
        water.update(camera, 0);
        host.renderTo(renderer);
        const pixels = await readTargetPixels(renderer, output);
        /** @type {[number, number, number][]} */
        const points = [
          [1.5, 2, -2.5],
          [1.5, -2, -2.5],
          [-2.5, 0, 4],
          [-1.5, 0, 4],
        ];
        // a director writes its picture as a screen takes it, the two others as linear bytes
        const linear = (/** @type {number} */ byte) =>
          name === 'director' ? Math.round(255 * new Color().setRGB(byte / 255, 0, 0, 'srgb').r) : byte;
        const colors = points.map((point) => colorAt(pixels, camera, point).map(linear));
        pictures.push({name: `${name}, ${samples} samples`, colors});
        disposeKept();
      }
    }
    const [first] = pictures;
    assert.exists(first);
    expectColor(first.colors[0] ?? [], RED, 'the post');
    expect(first.colors[1]?.[0], 'its image').to.be.greaterThan(60);
    for (const {name, colors} of pictures) {
      colors.forEach((rgb, i) => {
        expectColor(rgb, first.colors[i] ?? [], `${name}, point ${i}`, 12);
      });
    }
  });

  it('hands on what it mirrors brighter than white as emission, and nothing else', async () => {
    const stage = keep(
      new Stage2D(new ParallaxProjection('xy|bottom-left', {fit: 'contain', width: 12, distanceToProjectionPlane: 12, far: 500})),
    );
    scene = stage.scene;
    // a sign of 5 in red and one of 1 in green, both of a plain colour, so that neither emits by itself
    makeBox(/** @type {Node<'vec3'>} */ (vec3(float(5), float(0), float(0))), [2, 4, 1], [-2, 2, -3]);
    makeBox(0x00ff00, [2, 4, 1], [2, 2, -3]);
    const water = makeWater({mirror: {scale: 1}, reflectivity: 1, depth: 3});
    stage.postProcess = {
      build: ({pass}) => {
        pass.setMRT(mrt({output, emissive: vec4(emissive, output.a)}));
        return pass.getTextureNode('emissive');
      },
    };
    const stages = keep(new StageRenderer());
    stages.setClearColor(new Color(0), 1);
    stages.outputRenderTarget = target;
    stages.resize(SIZE, SIZE);
    stages.add(stage);
    stages.updateFrame(0, 0, 0);
    const camera = /** @type {PerspectiveCamera} */ (stage.camera);
    camera.position.set(0, 2, 10);
    camera.lookAt(0, 0, -4);
    water.update(camera, 0);
    stages.renderTo(renderer);
    const emission = await readTargetPixels(renderer, target);
    expectColor(colorAt(emission, camera, [-2, -2, -2.5]), RED, 'the image of the bright sign');
    for (const point of /** @type {[number, number, number][]} */ ([
      [2, -2, -2.5],
      [0, 0, 5],
      [-2, 2, -2.5],
    ])) {
      expectColor(colorAt(emission, camera, point), BLACK, `no emission at ${point}`);
    }
  });

  it('is gone after a dispose, and the scene draws on', async () => {
    const camera = look([0, 2, 10], [0, 0, -4]);
    makeBox(0x00ff00, [2, 4, 1], [0, 2, -3]);
    const water = makeWater({mirror: {scale: 1}, reflectivity: 1, depth: 3});
    water.update(camera, 0);
    expect(colorAt(await draw(camera), camera, [0, -2, -2.5])[1], 'the image').to.be.greaterThan(200);
    water.dispose();
    const after = await draw(camera);
    expectColor(colorAt(after, camera, [0, 2, -2.5]), GREEN, 'the post');
    expectColor(colorAt(after, camera, [0, -2, -2.5]), BLACK, 'no water');
  });
});
