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
  Raycaster,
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
 * A camera straight above `(x, z)`, 20 units over a ground at `y`, looking down, 8 units across: the
 * world point `(x + dx, y, z + dz)` lands at `(dx, -dz)` of the view.
 *
 * @param {number} x
 * @param {number} z
 * @param {number} [y]
 */
function cameraAbove(x, z, y = 0) {
  const half = ACROSS / 2;
  const camera = new OrthographicCamera(-half, half, half, -half, 0.1, 100);
  camera.position.set(x, y + 20, z);
  camera.up.set(0, 0, -1);
  camera.lookAt(x, y, z);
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
   * @param {number} [y]
   */
  function picture(objects, x, z, y = 0) {
    const scene = new Scene();
    for (const object of objects) scene.add(object);
    return renderToPixels(renderer, scene, cameraAbove(x, z, y), target);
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

  it('a field turned as a whole casts as one planted there', async () => {
    /** @type {Uint8Array[]} */
    const pictures = [];
    for (const turned of [false, true]) {
      const field = makeField(NEVER_NEAR);
      if (turned) field.rotation.y = 2;
      // the tree itself faces the same way in both: turned back by as much
      field.createInstance('tree', {x: 0, y: 0, z: 0, yaw: turned ? -2 : 0});
      const map = makeMap();
      map.add(field);
      updateAll([field], map);
      pictures.push(await picture([makeGround(map)], 0, 0));
    }
    const [planted, turned] = pictures;
    assert.exists(planted);
    assert.exists(turned);
    expect(countDark(planted), 'the dark pixels under the tree').to.be.above(1500);
    expect(diffPixels(planted, turned).differing, 'the pixels that differ').to.be.at.most(0.005 * SIZE * SIZE);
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

  it('a mesh moved beside the camera lies where a map built there shows it, once the camera has gone on', async () => {
    const map = makeMap();
    const mesh = new Mesh(keep(new BoxGeometry(0.5, 0.5, 0.5)), keep(new MeshBasicMaterial()));
    // the near map of half 8 is read alone up to 5.6, and it alone is drawn while the mesh moves there
    const [x, from, to] = [-4.2, -2, 2];
    mesh.position.set(x, 0.25, from);
    map.addMesh(mesh);
    map.update(viewer, renderer);
    const home = viewer.position.clone();
    try {
      for (let step = 1; step <= 10; step++) {
        mesh.position.z = from + ((to - from) * step) / 10;
        map.update(viewer, renderer);
      }
      // the near map comes along and ends at x = -3.7, the middle one stays and is read at both places
      viewer.position.x = 3.9;
      map.update(viewer, renderer);
      const fresh = makeMap();
      fresh.addMesh(mesh);
      fresh.update(viewer, renderer);

      const [ground, freshGround] = [makeGround(map), makeGround(fresh)];
      const newPlace = await picture([ground], x, to + 2);
      const freshNewPlace = await picture([freshGround], x, to + 2);
      expect(countDark(freshNewPlace), 'the dark pixels where the mesh stands').to.be.above(100);
      expect(diffPixels(newPlace, freshNewPlace).differing, 'the pixels that differ where the mesh stands').to.equal(0);
      // the picture ends short of the shadow at the new place
      const oldPlace = await picture([ground], x, from - 2);
      const freshOldPlace = await picture([freshGround], x, from - 2);
      expect(countDark(freshOldPlace), 'the dark pixels where the mesh stood').to.equal(0);
      expect(diffPixels(oldPlace, freshOldPlace).differing, 'the pixels that differ where the mesh stood').to.equal(0);
    } finally {
      viewer.position.copy(home);
      viewer.updateMatrixWorld();
    }
  });

  describe('on hills', () => {
    const SUN = new Vector3(0.5, 1, 0.3);
    // 10° above the horizon: a pole casts nearly six times its height
    const LOW_SUN = new Vector3(Math.cos(Math.PI / 18), Math.sin(Math.PI / 18), 0);

    /** @typedef {(x: number, z: number) => number} HeightAt */

    /** A ground at `height` at the origin, rising by `slope` per unit of x. @type {(height: number, slope: number) => HeightAt} */
    const slopeAt = (height, slope) => (x) => height + slope * x;

    /** @param {HeightAt} heightAt @param {Vector3} sun */
    function makeHillMap(heightAt, sun) {
      const map = keep(new GroundShadowMap({mapSize: 1024, nearHalf: 8, middleHalf: 32, farHalf: 256, heightAt}));
      map.setSun(sun);
      return map;
    }

    /** An even slope, white in the sun and black in the shadow of `map`. @param {GroundShadowMap} map @param {HeightAt} heightAt */
    function makeHill(map, heightAt) {
      const geometry = keep(new PlaneGeometry(200, 200).rotateX(-Math.PI / 2));
      const positions = geometry.getAttribute('position');
      for (let i = 0; i < positions.count; i++) positions.setY(i, heightAt(positions.getX(i), positions.getZ(i)));
      const material = keep(new MeshBasicNodeMaterial());
      material.colorNode = vec4(vec3(sub(1, map.shadeAtPoint(positionWorld))), 1);
      return new Mesh(geometry, material);
    }

    /** The viewer 4 units over the ground at the origin. @param {HeightAt} heightAt */
    function viewerOver(heightAt) {
      const above = viewer.clone();
      above.position.set(0, heightAt(0, 0) + 4, 0);
      above.updateMatrixWorld();
      return above;
    }

    /**
     * Holds a picture of the ground against the shadow worked out by a ray from each place towards the sun: the
     * share of the places that differ, of those that lie `margin` and more from the rim of the shadow.
     *
     * @param {ArrayLike<number>} pixels a picture straight above `(x, 0)`
     * @param {number} x
     * @param {HeightAt} heightAt
     * @param {Vector3} sun
     * @param {Object3D} caster
     * @param {number} margin
     */
    function againstRays(pixels, x, heightAt, sun, caster, margin) {
      caster.updateMatrixWorld(true);
      const raycaster = new Raycaster();
      const towardsSun = sun.clone().normalize();
      const from = new Vector3();
      /** @param {number} wx @param {number} wz */
      const inShadow = (wx, wz) => {
        raycaster.set(from.set(wx, heightAt(wx, wz), wz), towardsSun);
        return raycaster.intersectObject(caster, true).length > 0;
      };
      let shaded = 0;
      let compared = 0;
      let differing = 0;
      for (let wz = -3.45; wz < 3.5; wz += 0.1) {
        for (let wx = x - 3.45; wx < x + 3.5; wx += 0.1) {
          const dark = inShadow(wx, wz);
          const rim = [
            [margin, 0],
            [-margin, 0],
            [0, margin],
            [0, -margin],
          ].some(([dx = 0, dz = 0]) => inShadow(wx + dx, wz + dz) !== dark);
          if (rim) continue;
          compared++;
          if (dark) shaded++;
          if (isLitAt(pixels, offsetOf(wx, wz, x, 0)) === dark) differing++;
        }
      }
      return {shaded, share: differing / compared};
    }

    for (const height of [0, 20, -20]) {
      for (const slope of [0.3, -0.3]) {
        const where = `${slope > 0 ? 'uphill' : 'downhill'} towards the sun, ${height} units up`;

        it(`a box on a slope shades the ground its rays reach: ${where}`, async () => {
          const heightAt = slopeAt(height, slope);
          const map = makeHillMap(heightAt, SUN);
          const box = new Mesh(keep(new BoxGeometry(0.5, 2, 0.5)), keep(new MeshBasicMaterial()));
          box.position.set(1, heightAt(1, 0) + 1 + 0.3 * 0.25, 0); // its lower edge on the ground
          map.addMesh(box);
          map.update(viewerOver(heightAt), renderer);

          const pixels = await picture([makeHill(map, heightAt)], 0, 0, height);
          const {shaded, share} = againstRays(pixels, 0, heightAt, SUN, box, 0.06);
          expect(shaded, 'the places in the shadow of the box').to.be.above(30);
          expect(share, 'the share of the places that differ from the rays').to.equal(0);
        });

        it(`a tree on a slope shades the ground its rays reach: ${where}`, async () => {
          const heightAt = slopeAt(height, slope);
          const map = makeHillMap(heightAt, SUN);
          const field = makeField(NEVER_NEAR);
          field.createInstance('tree', {x: 0.5, y: heightAt(0.5, 0), z: 0});
          map.add(field);
          const above = viewerOver(heightAt);
          field.update(above);
          map.update(above, renderer);

          const pixels = await picture([makeHill(map, heightAt)], 0, 0, height);
          const standing = tree.clone();
          standing.position.set(0.5, heightAt(0.5, 0), 0);
          const {shaded, share} = againstRays(pixels, 0, heightAt, SUN, standing, 0.15);
          expect(shaded, 'the places in the shadow of the tree').to.be.above(100);
          expect(share, 'the share of the places that differ from the rays').to.be.below(0.005);
        });
      }
    }

    it('a field moved up and turned casts as one planted there', async () => {
      const heightAt = slopeAt(20, 0.3);
      const above = viewerOver(heightAt);
      /** @type {Uint8Array[]} */
      const pictures = [];
      for (const moved of [false, true]) {
        const map = makeHillMap(heightAt, SUN);
        const field = makeField(NEVER_NEAR);
        if (moved) {
          field.position.set(0.5, 20, 0);
          field.rotation.y = Math.PI / 2;
        }
        const y = heightAt(0.5, 0);
        field.createInstance('tree', moved ? {x: 0, y: y - 20, z: 0, yaw: -Math.PI / 2} : {x: 0.5, y, z: 0});
        map.add(field);
        field.update(above);
        map.update(above, renderer);
        pictures.push(await picture([makeHill(map, heightAt)], 0, 0, 20));
      }
      const [planted, moved] = pictures;
      assert.exists(planted);
      assert.exists(moved);
      expect(countDark(planted), 'the dark pixels under the tree').to.be.above(1000);
      expect(diffPixels(planted, moved).differing, 'the pixels that differ').to.be.at.most(0.005 * SIZE * SIZE);
    });

    it('under a low sun a pole throws its long shadow up a slope, from its foot to its tip', async () => {
      const heightAt = slopeAt(20, -0.1);
      const map = makeHillMap(heightAt, LOW_SUN);
      const pole = new Mesh(keep(new BoxGeometry(0.4, 3, 0.4)), keep(new MeshBasicMaterial()));
      pole.position.set(0, heightAt(0, 0) + 1.5 + 0.02, 0);
      map.addMesh(pole);
      map.update(viewerOver(heightAt), renderer);

      const hill = makeHill(map, heightAt);
      // the ground rises towards the shadow: 3 of height over a sun of 0.176 and a slope of 0.1 reach 11 units far
      for (const x of [0, -5.5, -11]) {
        const pixels = await picture([hill], x, 0, heightAt(x, 0));
        const {shaded, share} = againstRays(pixels, x, heightAt, LOW_SUN, pole, 0.12);
        expect(shaded, `the places in the shadow of the pole about x = ${x}`).to.be.above(20);
        expect(share, `the share of the places about x = ${x} that differ from the rays`).to.be.below(0.005);
      }
    });

    it('what stands low on a slope takes the shadow at its foot', async () => {
      const heightAt = slopeAt(20, 0.3);
      const map = makeHillMap(heightAt, SUN);
      const wall = new Mesh(keep(new BoxGeometry(0.5, 2, 2)), keep(new MeshBasicMaterial()));
      wall.position.set(1.5, heightAt(1.5, 0) + 1, 0);
      map.addMesh(wall);
      map.update(viewerOver(heightAt), renderer);

      const Figure = defineMeshKind({features: [InstancePosition, groundShade(map)]});
      const geometry = keep(new BoxGeometry(0.4, 0.05, 0.4));
      const material = keep(new MeshBasicMaterial({color: 0xffffff}));
      const figures = keep(new FeatureMeshes(Figure, {parts: [{geometry, material}], capacity: 2}));
      figures.setUniform('groundShadeDarkness', 1);
      // the wall ends at x 1.25 and casts towards -x: one figure right behind it, one in the sun before it
      for (const x of [0.9, 2.5]) {
        const figure = figures.createInstance();
        assert.exists(figure, 'an instance of the figures with room left');
        figure.setPosition(x, heightAt(x, 0), 0);
      }
      figures.update();
      const pixels = await picture([figures], 0, 0, 20);
      expect(meanRed(pixels, 0.9, 0, 0.12, 0, 0), 'the mean red of the figure in the shadow').to.be.below(30);
      expect(meanRed(pixels, 2.5, 0, 0.12, 0, 0), 'the mean red of the figure in the sun').to.be.above(200);
    });

    it('at y = 0 shadeAtPoint() draws what shadeAt() draws', async () => {
      const map = makeHillMap(() => 0, SUN);
      const field = makeField(NEVER_NEAR);
      field.createInstance('tree', {x: 0, y: 0, z: 0});
      map.add(field);
      updateAll([field], map);
      const byPoint = keep(new MeshBasicNodeMaterial());
      byPoint.colorNode = vec4(vec3(sub(1, map.shadeAtPoint(vec3(positionWorld.x, 0, positionWorld.z)))), 1);
      const ground = makeGround(map);
      const flat = await picture([ground], 0, 0);
      const pointed = await picture([new Mesh(ground.geometry, byPoint)], 0, 0);
      expect(countDark(flat), 'the dark pixels of the ground').to.be.above(1500);
      expect(diffPixels(flat, pointed).differing, 'the pixels that differ').to.equal(0);
    });
  });
});
