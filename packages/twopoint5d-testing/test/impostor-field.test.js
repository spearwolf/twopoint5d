/** @import {ImpostorFieldApiOf, ImpostorFieldHandle, ImpostorSheet} from '@spearwolf/twopoint5d' */
/** @typedef {ImpostorFieldHandle<ImpostorFieldApiOf<readonly []>>} Handle the handle of a field without features */
/** @import {Camera, Object3D, WebGPURenderer} from 'three/webgpu' */
import {
  bakeImpostor,
  Display,
  FeatureMeshes,
  FeatureSprites,
  ImpostorField,
  ImpostorShadowPass,
  ImpostorSpriteKind,
  impostorLight,
  SpriteField,
} from '@spearwolf/twopoint5d';
import {assert, expect} from 'chai';
import {
  BoxGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Group,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  OrthographicCamera,
  PerspectiveCamera,
  PlaneGeometry,
  RenderTarget,
  Scene,
  Vector3,
} from 'three/webgpu';
import {countLit, disposeKept, isLitAt, keep, makeContainer, renderToPixels, spawnSprite} from './helpers/fixtures.js';

const SIZE = 256;
const UP = new Vector3(0, 1, 0);

// a reach no camera of these cases comes within, and one every camera is beyond, in radii
const ALWAYS_NEAR = 1000;
const NEVER_NEAR = 0.01;

// azimuth and elevation, in degrees, as in sprites-impostor.test.js: on cells of the sheet and between them
const DIRECTIONS = /** @type {const} */ ([
  [20, 3],
  [77, 12],
  [140, 25],
  [215, 40],
  [300, 55],
  [10, 70],
  [100, 84],
  [0, 90],
]);

// the colour as it is in the sheet, as the unlit materials of the models draw it
const UNLIT = impostorLight({shade: (albedo) => albedo});

/** A leaning trunk with a crown of 11 thin arched fronds, its foot at the origin: twelve parts. */
function makeTree() {
  const tree = new Group();
  const trunk = new Mesh(new CylinderGeometry(0.05, 0.09, 1.6, 12), new MeshBasicMaterial({color: new Color(0.8, 0.4, 0.2)}));
  trunk.position.y = 0.8;
  trunk.rotation.z = -0.1;
  tree.add(trunk);
  for (let i = 0; i < 11; i++) {
    const geometry = new PlaneGeometry(0.9, 0.22, 8, 1);
    const position = geometry.getAttribute('position');
    for (let k = 0; k < position.count; k++) {
      const x = position.getX(k) + 0.45;
      position.setXYZ(k, x, 0.35 * x - 0.75 * x * x, position.getY(k) * (1 - x * 0.8));
    }
    geometry.computeVertexNormals();
    const frond = new Mesh(geometry, new MeshBasicMaterial({color: new Color(0.2, 0.4 + 0.05 * i, 0.2), side: DoubleSide}));
    frond.position.set(0.08, 1.6, 0);
    frond.rotation.set(0, i * 2.4, 0.5 - i * 0.09, 'YZX');
    tree.add(frond);
  }
  return tree;
}

/** A box of one material standing on its foot at the origin: one part. */
function makeBox() {
  return new Mesh(new BoxGeometry(1, 1.6, 0.7).translate(0, 0.8, 0), new MeshBasicMaterial({color: new Color(0.3, 0.5, 0.9)}));
}

/** Releases the geometries and the materials below `object`. @param {Object3D} object */
function disposeObject(object) {
  object.traverse((node) => {
    if (!(node instanceof Mesh)) return;
    node.geometry.dispose();
    for (const material of [node.material].flat()) material.dispose();
  });
}

/**
 * The unit vector towards an azimuth about +Y, 0 on +Z, and an elevation, both in degrees.
 *
 * @param {number} azimuth
 * @param {number} elevation
 */
function directionOf(azimuth, elevation) {
  return new Vector3().setFromSphericalCoords(1, MathUtils.degToRad(90 - elevation), MathUtils.degToRad(azimuth));
}

/**
 * A camera that looks at `center` from `direction`, 8 times `radius` off, with room for the sphere.
 *
 * @param {Vector3} direction
 * @param {{center: Readonly<Vector3>, radius: number}} sphere
 */
function cameraFrom(direction, {center, radius}) {
  const camera = new PerspectiveCamera(16, 1, 0.05 * radius, 100 * radius);
  camera.position.copy(center).addScaledVector(direction, 8 * radius);
  camera.lookAt(center.x, center.y, center.z);
  camera.updateMatrixWorld();
  return camera;
}

/**
 * How much two pictures on black agree about what they cover: the pixels lit in both, as a share of
 * those lit in either.
 *
 * @param {ArrayLike<number>} a
 * @param {ArrayLike<number>} b
 */
function overlap(a, b) {
  let both = 0;
  let either = 0;
  for (let i = 0; i < a.length; i += 4) {
    const inA = isLitAt(a, i);
    const inB = isLitAt(b, i);
    if (inA && inB) both++;
    if (inA || inB) either++;
  }
  return both / either;
}

/** The pixels a white ground shows dark: those of a black shadow. @param {ArrayLike<number>} pixels */
function countDark(pixels) {
  let dark = 0;
  for (let i = 0; i < pixels.length; i += 4) if (!isLitAt(pixels, i)) dark++;
  return dark;
}

/** The handles `forEachNear()` calls back with. @param {ImpostorField} field */
function nearOf(field) {
  /** @type {Handle[]} */
  const near = [];
  field.forEachNear((handle) => near.push(handle));
  return near;
}

/** The model instances of every species of `field`, over its `FeatureMeshes`. @param {ImpostorField} field */
function modelCount(field) {
  return field.children
    .filter((child) => child instanceof FeatureMeshes)
    .reduce((sum, meshes) => sum + (meshes.instancePool?.usedCount ?? 0), 0);
}

describe('fields — models near, impostors far', function () {
  // one renderer and one bake of each species for the whole suite: no case changes a sheet
  /** @type {HTMLElement} */
  let host;
  /** @type {Display} */
  let display;
  /** @type {WebGPURenderer} */
  let renderer;
  /** @type {RenderTarget} */
  let target;
  /** @type {Group} */
  let tree;
  /** @type {ImpostorSheet} */
  let treeSheet;
  /** @type {Mesh} */
  let box;
  /** @type {ImpostorSheet} */
  let boxSheet;

  before(async () => {
    host = makeContainer({width: 64, height: 64});
    display = new Display(host);
    await display.start();
    assert.exists(display.renderer, 'the renderer of the display after start()');
    renderer = display.renderer;
    target = new RenderTarget(SIZE, SIZE);
    tree = makeTree();
    treeSheet = await bakeImpostor(renderer, tree);
    box = makeBox();
    boxSheet = await bakeImpostor(renderer, box);
  });

  afterEach(disposeKept);

  after(() => {
    for (const sheet of [treeSheet, boxSheet]) sheet?.dispose();
    for (const object of [tree, box]) if (object) disposeObject(object);
    target?.dispose();
    // not through disposeDisplay(): the hook that reports what it catches has run for the last time
    display?.dispose();
    host?.remove();
  });

  /**
   * A field of the two species, `tree` and `box`, unlit, of a fixed reach.
   *
   * @param {{reach: number, shadow?: boolean, nearLimit?: number, chunkSize?: number}} options
   */
  function makeField({reach, shadow = false, nearLimit = 16, chunkSize = 10}) {
    const field = keep(new ImpostorField({spriteFeatures: [UNLIT], chunkSize, nearLimit, reach, shadow}));
    field.addSpecies('tree', {sheet: treeSheet, parts: tree});
    field.addSpecies('box', {sheet: boxSheet, parts: box});
    return field;
  }

  /**
   * The picture of `field` through `camera` on black, after its `update()`; with `ground`, on that.
   *
   * @param {ImpostorField} field
   * @param {Camera} camera
   * @param {Object3D} [ground]
   */
  function draw(field, camera, ground) {
    field.update(camera);
    const scene = new Scene();
    scene.add(field);
    if (ground) scene.add(ground);
    return renderToPixels(renderer, scene, camera, target);
  }

  it('a near object looks as its impostor did', async () => {
    const near = makeField({reach: ALWAYS_NEAR});
    const far = makeField({reach: NEVER_NEAR});
    near.createInstance('tree', {x: 0, y: 0, z: 0});
    far.createInstance('tree', {x: 0, y: 0, z: 0});
    const shares = [];
    for (const [azimuth, elevation] of DIRECTIONS) {
      const camera = cameraFrom(directionOf(azimuth, elevation), treeSheet);
      const what = `from ${azimuth}°, ${elevation}°`;
      const model = await draw(near, camera);
      expect(nearOf(near), `${what}: the near objects of the near field`).to.have.length(1);
      // the models out of the picture: what is left is the impostor of the near object, which the GPU collapses
      const models = near.children.filter((child) => child instanceof FeatureMeshes);
      for (const meshes of models) meshes.visible = false;
      const left = await draw(near, camera);
      for (const meshes of models) meshes.visible = true;
      expect(countLit(model), `${what}: the lit pixels of the model`).to.be.above(100);
      expect(countLit(left), `${what}: the lit pixels of the near field without its models`).to.equal(0);
      const impostor = await draw(far, camera);
      expect(nearOf(far), `${what}: the near objects of the far field`).to.have.length(0);
      shares.push(overlap(model, impostor));
    }
    const mean = shares.reduce((sum, share) => sum + share, 0) / shares.length;
    const list = shares.map((share) => share.toFixed(3)).join(', ');

    // the thresholds of "covers what the mesh covers" in sprites-impostor.test.js
    expect(Math.min(...shares), `the least of ${list}`).to.be.at.least(0.78);
    expect(mean, `the mean of ${list}`).to.be.at.least(0.88);
  });

  it('its shadow is there in both forms', async () => {
    // the ground seen from straight above, 8.4 units across, a little below the plane the shadow falls on
    const camera = new OrthographicCamera(-4.2, 4.2, 4.2, -4.2, 0.1, 100);
    camera.position.set(0, 20, 0);
    camera.up.set(0, 0, -1);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
    const groundGeometry = keep(new PlaneGeometry(20, 20).rotateX(-Math.PI / 2).translate(0, -0.01, 0));
    const groundMaterial = keep(new MeshBasicMaterial({color: 'white'}));
    const light = directionOf(120, 35);
    /** @type {number[]} */
    const dark = [];
    for (const reach of [ALWAYS_NEAR, NEVER_NEAR]) {
      const field = makeField({reach, shadow: true});
      field.setUniform('shadowLight', light.x, light.y, light.z, 0);
      field.setUniform('shadowColor', 0, 0, 0, 1);
      field.createInstance('tree', {x: 0, y: 0, z: 0, yaw: 0.3});
      const pixels = await draw(field, camera, new Mesh(groundGeometry, groundMaterial));
      expect(nearOf(field), `the near objects at a reach of ${reach}`).to.have.length(reach === ALWAYS_NEAR ? 1 : 0);
      dark.push(countDark(pixels));
    }
    const [asModel = 0, asImpostor = 0] = dark;

    expect(asImpostor, 'the shadow pixels of the impostor').to.be.above(500);
    expect(
      Math.abs(asModel - asImpostor) / asImpostor,
      `the shadow pixels of the model, ${asModel}, against ${asImpostor}`,
    ).to.be.at.most(0.15);
  });

  it('two species of 5 000 objects hand over under a moving camera', () => {
    const REACH = 8;
    const NEAR_LIMIT = 60;
    const field = makeField({reach: REACH, nearLimit: NEAR_LIMIT, chunkSize: 40});
    // 10 000 objects over a square of 200, the two species side by side, every 50th hidden
    for (const [s, species] of /** @type {const} */ (['tree', 'box']).entries()) {
      const places = Array.from({length: 5000}, (_, i) => ({
        x: (i % 100) * 2 - 100 + s,
        y: 0,
        z: Math.floor(i / 100) * 4 - 100 + 2 * s,
        yaw: i * 0.7,
        scale: 0.7 + (i % 7) * 0.1,
      }));
      field.plant(species, places).forEach((handle, i) => {
        if (i % 50 === 0) handle.visible = 0;
      });
    }
    /** @type {Handle[]} */
    const all = [];
    field.forEach((handle) => all.push(handle));
    expect(all, 'the objects of the field').to.have.length(10_000);

    const sheets = {tree: treeSheet, box: boxSheet};
    const center = new Vector3();
    /**
     * The distance of the camera from the middle of the object's sphere, in its radii at its scale.
     *
     * @param {Handle} handle
     * @param {Vector3} at
     */
    const radiiOff = (handle, at) => {
      const sheet = sheets[/** @type {'tree' | 'box'} */ (handle.species)];
      center.copy(sheet.center).applyAxisAngle(UP, handle.yaw).multiplyScalar(handle.scale);
      center.x += handle.x;
      center.y += handle.y;
      center.z += handle.z;
      return center.distanceTo(at) / (sheet.radius * handle.scale);
    };

    // a flight low across the field, corner to corner, in ten steps of some 20 units — each far beyond
    // the step after which the field picks again
    const camera = new PerspectiveCamera(50, 1, 0.1, 500);
    let overLimit = 0;
    for (let step = 0; step < 10; step++) {
      const t = step / 9;
      camera.position.set(-90 + 180 * t, 3, -80 + 150 * t);
      camera.lookAt(camera.position.x + 10, 0, camera.position.z + 10);
      camera.updateMatrixWorld();
      field.update(camera);

      const near = new Set(nearOf(field));
      const what = `step ${step}`;
      expect(near.size, `${what}: the near objects`).to.be.at.most(NEAR_LIMIT);
      expect(modelCount(field), `${what}: the model instances`).to.equal(near.size);
      // float32 in the field, float64 here: a hair of slack at the line
      const within = all.filter((handle) => handle.visible >= 0.5 && radiiOff(handle, camera.position) < REACH * 0.999);
      if (within.length <= NEAR_LIMIT) {
        const missing = within.filter((handle) => !near.has(handle)).length;
        expect(missing, `${what}: of ${within.length} objects within reach, those not near`).to.equal(0);
      } else {
        overLimit++;
        expect(near.size, `${what}: the near objects of ${within.length} within reach`).to.equal(NEAR_LIMIT);
      }
      for (const handle of near) {
        expect(handle.visible, `${what}: the visible of a near object`).to.be.at.least(0.5);
        // a near object goes off only beyond 1.1 times the reach
        expect(radiiOff(handle, camera.position), `${what}: the radii off a near object`).to.be.below(REACH * 1.1 * 1.001);
      }
    }
    expect(overLimit, 'the steps with more objects within reach than nearLimit').to.be.above(0);
    expect(overLimit, 'the steps with more objects within reach than nearLimit').to.be.below(10);
  });

  it('draws per species: chunks in view, a shadow per chunk, one per part', () => {
    // straight above the squares, 60 units across: two squares of trees and three of boxes in view, one
    // square of boxes far off
    const camera = new OrthographicCamera(-30, 30, 30, -30, 0.1, 200);
    camera.position.set(0, 50, 0);
    camera.up.set(0, 0, -1);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
    const trees = [
      {x: -15, y: 0, z: -15},
      {x: -12, y: 0, z: -14},
      {x: 15, y: 0, z: -15},
    ];
    const boxes = [
      {x: -15, y: 0, z: 15},
      {x: 5, y: 0, z: 15},
      {x: 15, y: 0, z: 5},
      {x: 500, y: 0, z: 500},
    ];
    /**
     * The draw calls of one render of `object` through the camera, counted from zero.
     *
     * @param {Object3D} object
     */
    const callsOf = (object) => {
      const scene = new Scene();
      scene.add(object);
      renderer.setRenderTarget(target);
      try {
        renderer.info.reset();
        renderer.render(scene, camera);
      } finally {
        renderer.setRenderTarget(null);
      }
      return renderer.info.render.drawCalls;
    };
    /** @param {number} reach */
    const drawCalls = (reach) => {
      const field = makeField({reach, shadow: true});
      field.plant('tree', trees);
      field.plant('box', boxes);
      field.update(camera);
      const calls = callsOf(field);
      const chunks = field.children.filter((child) => child instanceof SpriteField).map((sprites) => sprites.chunks.length);
      return {calls, chunks, near: nearOf(field).length};
    };

    // what the shadow of one chunk costs, as for sprites of their own with the pass: two calls, since
    // three draws its transparent, double-sided material in two passes
    const alone = keep(new FeatureSprites(ImpostorSpriteKind, {capacity: 1, ...boxSheet.options, passes: [ImpostorShadowPass]}));
    spawnSprite(alone);
    alone.update();
    const shadow = callsOf(alone) - 1;
    expect(shadow, 'the draw calls of the shadow of sprites of their own').to.equal(2);

    const far = drawCalls(NEVER_NEAR);
    expect(far.chunks, 'the chunks of the trees and of the boxes').to.deep.equal([2, 4]);
    expect(far.near, 'the near objects of a field none is near in').to.equal(0);
    // trees: 2 chunks and their shadows; boxes: the 3 chunks in view and their shadows
    const chunkCalls = (2 + 3) * (1 + shadow);
    expect(far.calls, 'the draw calls without a near object').to.equal(chunkCalls);

    const near = drawCalls(ALWAYS_NEAR);
    expect(near.near, 'the near objects of a field every object is near in').to.equal(7);
    // the same, and one call per part of each species: 12 of the tree, 1 of the box
    expect(near.calls, 'the draw calls with every object near').to.equal(chunkCalls + 12 + 1);
  });
});
