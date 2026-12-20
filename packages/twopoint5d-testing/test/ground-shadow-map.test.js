/** @import {ImpostorSheet} from '@spearwolf/twopoint5d' */
/** @import {Object3D, WebGPURenderer} from 'three/webgpu' */
import {
  bakeImpostor,
  defineMeshKind,
  defineSprite,
  Display,
  FeatureMeshes,
  FeatureSprites,
  GroundPlacement,
  GroundShadowMap,
  groundShade,
  ImpostorField,
  InstancePosition,
  impostorLight,
  QuadBase,
  QuadSize,
  TextureColor,
} from '@spearwolf/twopoint5d';
import {assert, expect} from 'chai';
import {positionWorld, sub, vec3, vec4} from 'three/tsl';
import {
  BoxGeometry,
  ConeGeometry,
  CylinderGeometry,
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
  diffPixels,
  disposeKept,
  disposeObject,
  isLitAt,
  keep,
  makeColorTexture,
  makeContainer,
  readsTopDown,
  renderToPixels,
  spawnSprite,
  valueAt,
} from './helpers/fixtures.js';

// every picture: 8 units across 256 pixels, straight above the spot asked
const SIZE = 256;
const ACROSS = 8;
const PIXELS_PER_UNIT = SIZE / ACROSS;

// a reach no camera of these cases comes within, and one every camera is beyond, in radii
const ALWAYS_NEAR = 1000;
const NEVER_NEAR = 0.01;

const WHITE = [255, 255, 255, 255];

// the foot of a sprite and of the box 0.6 units along +x of it, and a tenth of a unit around both
const FEET_AROUND = /** @type {const} */ ([
  [0, 0],
  [-0.1, 0],
  [0, 0.1],
  [0, -0.1],
  [0.6, 0],
  [0.7, 0],
  [0.6, 0.1],
  [0.6, -0.1],
]);

// the colour as it is in the sheet, as the unlit materials of the tree draw it
const UNLIT = impostorLight({shade: (albedo) => albedo});

/** A trunk and a cone of a crown from 1 to 3, unlit, the foot at the origin. */
function makeConeTree() {
  const tree = new Group();
  const trunk = new Mesh(new CylinderGeometry(0.1, 0.15, 1).translate(0, 0.5, 0), new MeshBasicMaterial({color: 0x8a5a2a}));
  const crown = new Mesh(new ConeGeometry(1, 2).translate(0, 2, 0), new MeshBasicMaterial({color: 0x2a7a3a}));
  tree.add(trunk, crown);
  return tree;
}

/** The handles `forEachNear()` calls back with. @param {ImpostorField} field */
function nearCount(field) {
  let near = 0;
  field.forEachNear(() => near++);
  return near;
}

/**
 * A camera straight above `(x, z)`, looking down, 8 units across: the world point `(x + dx, 0, z + dz)`
 * lands at `(dx, -dz)` of the view.
 *
 * @param {number} x
 * @param {number} z
 */
function cameraAbove(x, z) {
  const half = ACROSS / 2;
  const camera = new OrthographicCamera(-half, half, half, -half, 0.1, 100);
  camera.position.set(x, 20, z);
  camera.up.set(0, 0, -1);
  camera.lookAt(x, 0, z);
  camera.updateMatrixWorld();
  return camera;
}

describe('ground shadows — the shadows of the trees on the ground and the grass', function () {
  // one renderer and one bake for the whole suite: no case changes the sheet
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
  /** @type {Group} */
  let tree;
  /** @type {ImpostorSheet} */
  let treeSheet;

  // the viewer, whose place the maps follow
  const viewer = new PerspectiveCamera(50, 1, 0.1, 1000);
  viewer.position.set(0, 4, 0);
  viewer.updateMatrixWorld();

  before(async () => {
    host = makeContainer({width: 64, height: 64});
    display = new Display(host);
    await display.start();
    assert.exists(display.renderer, 'the renderer of the display after start()');
    renderer = display.renderer;
    target = new RenderTarget(SIZE, SIZE);
    topDown = await readsTopDown(renderer, target);
    tree = makeConeTree();
    treeSheet = await bakeImpostor(renderer, tree);
  });

  afterEach(disposeKept);

  after(() => {
    treeSheet?.dispose();
    if (tree) disposeObject(tree);
    target?.dispose();
    // not through disposeDisplay(): the hook that reports what it catches has run for the last time
    display?.dispose();
    host?.remove();
  });

  /** A field of the one species `tree`, unlit. @param {number} reach */
  function makeField(reach) {
    const field = keep(new ImpostorField({spriteFeatures: [UNLIT], chunkSize: 32, nearLimit: 8, reach}));
    field.addSpecies('tree', {sheet: treeSheet, parts: tree});
    return field;
  }

  /** A map of the three squares of these cases, in the sun of these cases. */
  function makeMap() {
    const map = keep(new GroundShadowMap({mapSize: 1024, nearHalf: 8, middleHalf: 32, farHalf: 256}));
    map.setSun(new Vector3(0.5, 1, 0.3));
    return map;
  }

  /** A ground white in the sun and black in the shadow of `map`, a hair below the plane y = 0. @param {GroundShadowMap} map */
  function makeGround(map) {
    const material = keep(new MeshBasicNodeMaterial());
    material.colorNode = vec4(vec3(sub(1, map.shadeAt(positionWorld.xz))), 1);
    const geometry = keep(new PlaneGeometry(600, 600).rotateX(-Math.PI / 2).translate(0, -0.001, 0));
    return new Mesh(geometry, material);
  }

  /**
   * The fields first, then the map: as a frame calls them.
   *
   * @param {ImpostorField[]} fields
   * @param {GroundShadowMap} map
   */
  function updateAll(fields, map) {
    for (const field of fields) field.update(viewer);
    map.update(viewer, renderer);
  }

  /**
   * The picture of `objects` on black, straight above `(x, z)`.
   *
   * @param {Object3D[]} objects
   * @param {number} x
   * @param {number} z
   */
  function picture(objects, x, z) {
    const scene = new Scene();
    for (const object of objects) scene.add(object);
    return renderToPixels(renderer, scene, cameraAbove(x, z), target);
  }

  /**
   * The world XZ of the middle of the pixel `(px, row)` — the row in the order the backend read the
   * target back in — of a picture straight above `(x, z)`.
   *
   * @param {number} px
   * @param {number} row
   * @param {number} x
   * @param {number} z
   */
  function worldOf(px, row, x, z) {
    const fromTop = topDown ? row : SIZE - 1 - row;
    return {x: x + (px + 0.5 - SIZE / 2) / PIXELS_PER_UNIT, z: z + (fromTop + 0.5 - SIZE / 2) / PIXELS_PER_UNIT};
  }

  /**
   * The byte offset of the pixel of the world point `(wx, wz)` in a picture straight above `(x, z)`.
   *
   * @param {number} wx
   * @param {number} wz
   * @param {number} x
   * @param {number} z
   */
  function offsetOf(wx, wz, x, z) {
    const px = Math.floor((wx - x) * PIXELS_PER_UNIT + SIZE / 2);
    const fromTop = Math.floor((wz - z) * PIXELS_PER_UNIT + SIZE / 2);
    return ((topDown ? fromTop : SIZE - 1 - fromTop) * SIZE + px) * 4;
  }

  /**
   * The mean red, 0 … 255, of the square `half` units about the world point `(wx, wz)` in a picture
   * straight above `(x, z)`.
   *
   * @param {ArrayLike<number>} pixels
   * @param {number} wx
   * @param {number} wz
   * @param {number} half
   * @param {number} x
   * @param {number} z
   */
  function meanRed(pixels, wx, wz, half, x, z) {
    const steps = Math.floor(half * PIXELS_PER_UNIT);
    let sum = 0;
    let count = 0;
    for (let j = -steps; j < steps; j++) {
      for (let i = -steps; i < steps; i++) {
        sum += valueAt(pixels, offsetOf(wx + i / PIXELS_PER_UNIT, wz + j / PIXELS_PER_UNIT, x, z));
        count++;
      }
    }
    return sum / count;
  }

  it('a field of trees shadows the ground and the grass beside it', async () => {
    const field = makeField(NEVER_NEAR);
    field.createInstance('tree', {x: 0, y: 0, z: 0});
    const map = makeMap();
    map.add(field);
    updateAll([field], map);

    const ground = makeGround(map);
    const pixels = await picture([ground], 0, 0);
    expect(countDark(pixels), 'the dark pixels of the ground').to.be.above(1500);

    // the box stands 0.6 units along +x of its sprite: a place counts where both feet lie deep in the
    // shadow — or in the sun — of the ground's picture, a unit and more from the foot of the tree
    /** @param {number} wx @param {number} wz @param {boolean} dark */
    const allAre = (wx, wz, dark) => {
      for (const [dx, dz] of FEET_AROUND) {
        if (isLitAt(pixels, offsetOf(wx + dx, wz + dz, 0, 0)) === dark) return false;
      }
      return true;
    };
    /** @type {{x: number, z: number} | undefined} */
    let inShadow;
    /** @type {{x: number, z: number} | undefined} */
    let inSun;
    // the dark pixels' middle, to tell the side the shadow lies on
    let darkX = 0;
    let darkZ = 0;
    let dark = 0;
    // a margin of a unit inside the picture, for the box beside the sprite
    const margin = PIXELS_PER_UNIT;
    for (let row = margin; row < SIZE - margin; row++) {
      for (let px = margin; px < SIZE - margin; px++) {
        const at = worldOf(px, row, 0, 0);
        const isDark = !isLitAt(pixels, (row * SIZE + px) * 4);
        if (isDark) {
          darkX += at.x;
          darkZ += at.z;
          dark++;
        }
        if (Math.hypot(at.x, at.z) < 1) continue;
        if (isDark && inShadow === undefined && allAre(at.x, at.z, true)) inShadow = at;
        if (!isDark && inSun === undefined && allAre(at.x, at.z, false)) inSun = at;
      }
    }
    assert.exists(inShadow, 'a place in the shadow of the ground a unit and more from the foot');
    assert.exists(inSun, 'a place in the sun of the ground a unit and more from the foot');
    // the sun stands towards +x and +z: the disc of the crown's base, at a height of 1, falls 0.5 along
    // -x and 0.3 along -z of the foot, and the tip of the cone barely reaches out of it — a map turned
    // or shifted against the world would put the shadow elsewhere
    const middle = new Vector3(darkX / dark, 0, darkZ / dark);
    expect(
      middle.distanceTo(new Vector3(-0.5, 0, -0.3)),
      `the middle of the dark pixels, at ${middle.x}, ${middle.z}, off -0.5, -0.3`,
    ).to.be.below(0.1);

    const Grass = defineSprite({
      base: QuadBase,
      features: [InstancePosition, GroundPlacement, QuadSize, TextureColor, groundShade(map)],
    });
    const colorMap = keep(makeColorTexture([WHITE]));
    const grass = keep(new FeatureSprites(Grass, {capacity: 2, textures: {colorMap}}));
    grass.setUniform('groundShadeDarkness', 1);
    const Figure = defineMeshKind({features: [InstancePosition, groundShade(map)]});
    const boxGeometry = keep(new BoxGeometry(0.4, 0.05, 0.4));
    const boxMaterial = keep(new MeshBasicMaterial({color: 0xffffff}));
    const boxes = keep(new FeatureMeshes(Figure, {parts: [{geometry: boxGeometry, material: boxMaterial}], capacity: 2}));
    boxes.setUniform('groundShadeDarkness', 1);
    for (const place of [inShadow, inSun]) {
      const sprite = spawnSprite(grass);
      sprite.setSize(0.5, 0.5);
      sprite.setPosition(place.x, 0.01, place.z);
      const box = boxes.createInstance();
      assert.exists(box, 'an instance of the boxes with room left');
      box.setPosition(place.x + 0.6, 0.03, place.z);
    }
    grass.update();
    boxes.update();

    // the grass and the boxes alone on black, without the ground: their own colour
    const lowPixels = await picture([grass, boxes], 0, 0);
    const spriteInShadow = meanRed(lowPixels, inShadow.x, inShadow.z, 0.15, 0, 0);
    const spriteInSun = meanRed(lowPixels, inSun.x, inSun.z, 0.15, 0, 0);
    const boxInShadow = meanRed(lowPixels, inShadow.x + 0.6, inShadow.z, 0.12, 0, 0);
    const boxInSun = meanRed(lowPixels, inSun.x + 0.6, inSun.z, 0.12, 0, 0);

    expect(spriteInSun, 'the mean red of the sprite in the sun').to.be.above(200);
    expect(boxInSun, 'the mean red of the box in the sun').to.be.above(200);
    expect(spriteInShadow, `the mean red of the sprite in shadow against ${spriteInSun} in the sun`).to.be.below(
      0.25 * spriteInSun,
    );
    expect(boxInShadow, `the mean red of the box in shadow against ${boxInSun} in the sun`).to.be.below(0.25 * boxInSun);
  });

  it('the shadow of a near tree is the shadow of a far one', async () => {
    /** @type {Uint8Array[]} */
    const pictures = [];
    for (const reach of [ALWAYS_NEAR, NEVER_NEAR]) {
      const field = makeField(reach);
      field.createInstance('tree', {x: 0, y: 0, z: 0});
      const map = makeMap();
      map.add(field);
      updateAll([field], map);
      expect(nearCount(field), `the near objects at a reach of ${reach}`).to.equal(reach === ALWAYS_NEAR ? 1 : 0);
      pictures.push(await picture([makeGround(map)], 0, 0));
    }
    const [near, far] = pictures;
    assert.exists(near);
    assert.exists(far);
    const {differing} = diffPixels(near, far);

    expect(countDark(far), 'the dark pixels of the ground under the far tree').to.be.above(1500);
    expect(differing, 'the pixels the grounds under the near and the far tree differ in').to.be.at.most(0.005 * SIZE * SIZE);
  });

  it('the near, the middle and the far map each cast', async () => {
    // under a viewer 4 units up the near map has a half of 8 and is read alone to 5.6, the middle map
    // alone from 7.6 to 22.4, the far map alone from 30.4 on: one tree within each
    const field = makeField(NEVER_NEAR);
    const xs = [3, 20, 150];
    for (const x of xs) field.createInstance('tree', {x, y: 0, z: 0});
    const map = makeMap();
    map.add(field);
    updateAll([field], map);

    const ground = makeGround(map);
    /** @type {number[]} */
    const counts = [];
    // the shadow lies towards -x and -z of each foot, within two units
    for (const x of xs) counts.push(countDark(await picture([ground], x - 1, -0.5)));
    const [near = 0, middle = 0, far = 0] = counts;

    expect(near, 'the dark pixels of the tree in the near map').to.be.above(0);
    expect(middle, `the dark pixels of the tree in the middle map against ${near} in the near one`).to.be.at.least(0.6 * near);
    expect(far, `the dark pixels of the tree in the far map against ${near} in the near one`).to.be.at.least(0.2 * near);
  });

  it('a mesh of your own casts its flattened shadow', async () => {
    const map = makeMap();
    const geometry = keep(new BoxGeometry(0.5, 2, 0.5));
    const material = keep(new MeshBasicMaterial({color: 0xffffff}));
    const mesh = new Mesh(geometry, material);
    mesh.position.set(2, 1, 0);
    map.addMesh(mesh);
    map.update(viewer, renderer);

    const ground = makeGround(map);
    const cast = countDark(await picture([ground], 2, 0));
    expect(cast, 'the dark pixels of the ground under the mesh').to.be.above(300);

    map.removeMesh(mesh);
    map.update(viewer, renderer);
    expect(countDark(await picture([ground], 2, 0)), 'the dark pixels after removeMesh()').to.equal(0);
  });
});
