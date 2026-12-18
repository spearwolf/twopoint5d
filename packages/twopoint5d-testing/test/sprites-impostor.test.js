/** @import {ImpostorSheet, SpriteKind} from '@spearwolf/twopoint5d' */
/** @import {Camera, Node, Object3D, WebGPURenderer} from 'three/webgpu' */
import {on} from '@spearwolf/eventize';
import {
  bakeImpostor,
  defineSprite,
  Display,
  FeatureSprites,
  gridBase,
  ImpostorColor,
  ImpostorHull,
  ImpostorPlacement,
  ImpostorScale,
  ImpostorShadowPass,
  ImpostorSpriteKind,
  ImpostorSurface,
  ImpostorView,
  impostorLight,
  InstancePosition,
  OnDisplayRenderFrame,
  SpritePicker,
  Yaw,
} from '@spearwolf/twopoint5d';
import {assert, expect} from 'chai';
import {add, expression, mul, normalWorld} from 'three/tsl';
import {
  BoxGeometry,
  Color,
  CylinderGeometry,
  DataTexture,
  DoubleSide,
  Group,
  LinearFilter,
  LinearMipmapLinearFilter,
  MathUtils,
  Matrix4,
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
  countColor,
  countLit,
  diffPixels,
  disposeKept,
  expectedBackend,
  isLitAt,
  isNearColor,
  keep,
  makeColorTexture,
  makeContainer,
  pageScreenshot,
  pointerAt,
  readsTopDown,
  renderToPixels,
  rgbAt,
  spawnSprite,
  valueAt,
  whenPageAnimates,
  whenRejectionsReported,
} from './helpers/fixtures.js';

const SIZE = 256;
const UP = new Vector3(0, 1, 0);

/** The sides of the box: the normal and the colour of each, in the order of the groups of a `BoxGeometry`. */
const SIDES = /** @type {const} */ ([
  {name: '+x', normal: [1, 0, 0], color: [255, 0, 0]},
  {name: '-x', normal: [-1, 0, 0], color: [0, 255, 255]},
  {name: '+y', normal: [0, 1, 0], color: [0, 255, 0]},
  {name: '-y', normal: [0, -1, 0], color: [255, 0, 255]},
  {name: '+z', normal: [0, 0, 1], color: [0, 0, 255]},
  {name: '-z', normal: [0, 0, -1], color: [255, 255, 0]},
]);
const BOX = new Vector3(1, 1.6, 0.7);

// azimuth and elevation, in degrees, from the horizon to the zenith, on cells of the sheet and between them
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

// the colour as it is in the sheet: what a case says about the pictures, no light blurs
const UnlitKind = makeKind(impostorLight({shade: (albedo) => albedo}));

// no colour, so flat grey on every pixel the strip covers, also where it shows nothing
const PaintedKind = defineSprite({
  base: gridBase({columns: 1, rows: 8}),
  features: [InstancePosition, Yaw, ImpostorScale, ImpostorView, ImpostorHull, ImpostorPlacement],
});

// the normal as a colour, which a target without a colour space stores as it is
const NormalKind = makeKind(impostorLight({shade: (_albedo, normal) => add(mul(normal, 0.5), 0.5)}));

/**
 * The kind of `ImpostorSpriteKind` with another light.
 *
 * @param {ReturnType<typeof impostorLight>} light
 */
function makeKind(light) {
  return defineSprite({
    base: gridBase({columns: 1, rows: 8}),
    features: [
      InstancePosition,
      Yaw,
      ImpostorScale,
      ImpostorView,
      ImpostorHull,
      ImpostorSurface,
      ImpostorPlacement,
      ImpostorColor,
      light,
    ],
  });
}

/** A box with a colour of its own on each side, its centre at the origin. */
function makeBox() {
  const materials = SIDES.map(({color: [r, g, b]}) => new MeshBasicMaterial({color: new Color(r / 255, g / 255, b / 255)}));
  return new Mesh(new BoxGeometry(BOX.x, BOX.y, BOX.z), materials);
}

/** A leaning trunk with a crown of 11 thin arched fronds, its foot at the origin. */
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
 * The direction the picture in column `i` and row `j` of a sheet of 12 × 12 was taken from; in between
 * for what is no whole number.
 *
 * @param {number} i
 * @param {number} j
 */
function cellDirection(i, j) {
  const u = (2 * i) / 11 - 1;
  const v = (2 * j) / 11 - 1;
  const x = (u + v) / 2;
  const z = (u - v) / 2;
  return new Vector3(x, 1 - Math.abs(x) - Math.abs(z), z).normalize();
}

/**
 * A camera that looks at `center` from `direction`, `radii` times `radius` off. Its default field of
 * view has room for a sphere of `radius` at 8 radii.
 *
 * @param {Vector3} direction
 * @param {{center: Readonly<Vector3>, radius: number}} sphere
 * @param {{radii?: number, fov?: number}} [options]
 */
function cameraFrom(direction, {center, radius}, {radii = 8, fov = 16} = {}) {
  const camera = new PerspectiveCamera(fov, 1, 0.05 * radius, 100 * radius);
  camera.position.copy(center).addScaledVector(direction, radii * radius);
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

/**
 * The pixels of `drawn` farther than 3 pixels from every lit pixel of `expected`, as a share of the lit
 * pixels of `expected`. Both are pictures of {@link SIZE} × {@link SIZE} on black.
 *
 * @param {ArrayLike<number>} expected
 * @param {ArrayLike<number>} drawn
 */
function strayShare(expected, drawn) {
  const near = new Uint8Array(SIZE * SIZE);
  for (let i = 0; i < near.length; i++) {
    if (!isLitAt(expected, i * 4)) continue;
    const x = i % SIZE;
    const y = Math.floor(i / SIZE);
    for (let v = Math.max(y - 3, 0); v <= Math.min(y + 3, SIZE - 1); v++) {
      for (let u = Math.max(x - 3, 0); u <= Math.min(x + 3, SIZE - 1); u++) {
        if (Math.hypot(u - x, v - y) <= 3) near[v * SIZE + u] = 1;
      }
    }
  }
  return near.reduce((sum, isNear, i) => sum + (isNear === 0 && isLitAt(drawn, i * 4) ? 1 : 0), 0) / countLit(expected);
}

/** @param {number[]} values */
const medianOf = (values) =>
  valueAt(
    [...values].sort((a, b) => a - b),
    values.length >> 1,
  );

describe('sprites — octahedral impostors', function () {
  // one renderer and one bake of the tree and of the box for the whole suite: most cases draw these two
  // sheets, and none changes them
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
  /** @type {ReturnType<typeof makeBox>} */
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
    topDown = await readsTopDown(renderer, target);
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
   * One impostor of `sheet`, its origin at the origin.
   *
   * @template {object} Api
   * @param {SpriteKind<Api>} kind
   * @param {ImpostorSheet} sheet
   */
  function makeImpostor(kind, sheet) {
    const sprites = keep(new FeatureSprites(kind, {capacity: 1, ...sheet.options}));
    const sprite = spawnSprite(sprites);
    sprites.update();
    return {sprites, sprite};
  }

  /**
   * The picture of `object` through `camera` on black, the colours linear.
   *
   * @param {Object3D} object
   * @param {Camera} camera
   */
  function draw(object, camera, into = target) {
    const scene = new Scene();
    scene.add(object);
    return renderToPixels(renderer, scene, camera, into);
  }

  /** The colour at a world point in a picture of {@link draw}. @param {ArrayLike<number>} pixels @param {Camera} camera @param {Vector3} point */
  function colorAt(pixels, camera, {x, y, z}) {
    const ndc = pointerAt(camera, x, y, z);
    const row = Math.floor((0.5 - ndc.y / 2) * SIZE);
    return rgbAt(pixels, SIZE, Math.floor((0.5 + ndc.x / 2) * SIZE), topDown ? row : SIZE - 1 - row);
  }

  /**
   * Holds the picture of an impostor of the box to the sides `camera` sees, which looks at its centre:
   * 5 × 5 points on each show its colour, and the colour of a side that faces away is nowhere. Answers
   * the picture.
   *
   * @param {Object3D} impostor
   * @param {Camera} camera
   * @param {string} what
   * @param {Matrix4} [matrix] where the box stands
   */
  async function expectSides(impostor, camera, what, matrix = new Matrix4()) {
    const pixels = await draw(impostor, camera);
    const towardsEye = camera.getWorldDirection(new Vector3()).negate();
    let seen = 0;
    for (const {name, normal, color} of SIDES) {
      const out = new Vector3(...normal);
      const facing = out.clone().transformDirection(matrix).dot(towardsEye);
      if (facing < -0.15) expect(countColor(pixels, [...color]), `${what}: pixels of ${name}, which faces away`).to.equal(0);
      // at a flatter angle a side is a few pixels wide
      if (facing < 0.25) continue;
      seen++;
      const along = new Vector3(normal[1], normal[2], normal[0]);
      const across = new Vector3().crossVectors(out, along);
      for (let k = 0; k < 25; k++) {
        // from the middle of the side up to 0.6 of the way to its edges
        const point = out
          .clone()
          .addScaledVector(along, 0.3 * ((k % 5) - 2))
          .addScaledVector(across, 0.3 * (Math.floor(k / 5) - 2))
          .multiply(BOX)
          .multiplyScalar(0.5)
          .applyMatrix4(matrix);
        const rgb = colorAt(pixels, camera, point);
        expect(isNearColor(rgb, color), `${what}: point ${k} of ${name} is ${rgb}`).to.be.true;
      }
    }
    expect(seen, `${what}: the sides that face the camera`).to.be.above(0);
    return pixels;
  }

  /** A sprite of `sheet` that paints every pixel it covers. @param {ImpostorSheet} sheet */
  function makePainted(sheet) {
    const {uniforms, textures} = sheet.options;
    const options = {capacity: 1, uniforms, textures: {impostorHulls: textures.impostorHulls}};
    const painted = keep(new FeatureSprites(PaintedKind, options));
    spawnSprite(painted);
    painted.update();
    return painted;
  }

  /**
   * A target for a sprite whose square is `height` pixels high, seen from 8 radii off, and the field of view
   * that makes it so: as wide as the square, or 64 pixels.
   *
   * @param {number} height
   */
  function makeViewOf(height) {
    const size = Math.max(height, 64);
    const fov = MathUtils.radToDeg(2 * Math.atan(size / (8 * height)));
    return {into: keep(new RenderTarget(size, size)), fov};
  }

  /**
   * What the cut takes from the sprite of the tree, summed over `directions`: the strip against the full
   * square, both `height` pixels high.
   *
   * - `covered`: the pixels the mesh covers and the square shows
   * - `lost`: those of them the strip does not show
   * - `outside`: those of the lost ones that lie beyond the strip
   * - `unreached`: the pixels the mesh covers beyond the strip, whether the square shows them or not. A
   *   small sprite drops the thin tips, and those lie closest to the edge of a cut
   * - `differing`: all pixels that are not the same
   *
   * Within the strip a few pixels at the edges of the fronds differ, lost and gained alike: the rasterizer
   * snaps the corners of the strip to a grid, of 16 steps a pixel in SwiftShader, so the same pixel reads
   * the sheet a hair aside of where it does on the square, and the alpha test decides the other way.
   *
   * @param {number} height
   * @param {readonly (readonly [number, number])[]} [directions]
   */
  async function compareWithSquare(height, directions = DIRECTIONS) {
    const {into, fov} = makeViewOf(height);
    const strip = makeImpostor(UnlitKind, treeSheet).sprites;
    const painted = makePainted(treeSheet);
    const square = makeImpostor(UnlitKind, treeSheet).sprites;
    square.setTexture('impostorHulls', undefined);
    const sum = {covered: 0, lost: 0, outside: 0, unreached: 0, differing: 0};
    for (const [azimuth, elevation] of directions) {
      const camera = cameraFrom(directionOf(azimuth, elevation), treeSheet, {fov});
      const mesh = await draw(tree, camera, into);
      const full = await draw(square, camera, into);
      const cut = await draw(strip, camera, into);
      const reached = await draw(painted, camera, into);
      for (let i = 0; i < mesh.length; i += 4) {
        if (!isLitAt(mesh, i)) continue;
        const beyond = !isLitAt(reached, i);
        if (beyond) sum.unreached++;
        if (!isLitAt(full, i)) continue;
        sum.covered++;
        if (isLitAt(cut, i)) continue;
        sum.lost++;
        if (beyond) sum.outside++;
      }
      sum.differing += diffPixels(full, cut).differing;
    }
    return sum;
  }

  it('the cut changes no pixel', async () => {
    for (const height of [256, 64]) {
      const {covered, lost, unreached, differing} = await compareWithSquare(height);
      const what = `${height} pixels high`;
      expect(unreached, `${what}: pixels of the mesh beyond the strip`).to.equal(0);
      expect(lost / covered, `${what}: the share of the mesh that is lost`).to.be.below(0.001);
      expect(differing / covered, `${what}: the share that differs at all`).to.be.below(0.002);
    }
  });

  it('nor does the far cut', async () => {
    for (const height of [40, 28, 20, 17, 15, 12]) {
      const {covered, lost, unreached, differing} = await compareWithSquare(height);
      const what = `${height} pixels high`;
      expect(unreached, `${what}: pixels of the mesh beyond the cut`).to.equal(0);
      expect(lost / covered, `${what}: the share of the mesh that is lost`).to.be.at.most(0.01);
      expect(differing / covered, `${what}: the share that differs at all`).to.be.below(0.04);
    }
  });

  // an eye down there is taken at the horizon: the border of the sheet, beyond which no cut lies. The sprite
  // shows the object as from the horizon, so only what the square shows counts as taken away
  it('from below the horizon the cut takes nothing away either, whatever the side', async () => {
    const directions = Array.from({length: 36}, (_, k) => /** @type {const} */ ([10 * k + 3, k % 2 === 0 ? -3 : -12]));
    const {covered, lost, outside} = await compareWithSquare(64, directions);
    expect(outside, 'pixels of the mesh beyond the strip').to.equal(0);
    expect(lost / covered, 'the share of the mesh that is lost').to.be.at.most(0.01);
  });

  it('the strip is watertight', async () => {
    const painted = makePainted(boxSheet);
    // at this field of view the square fills the target from 6 radii off, and from 90 it is 17 pixels high:
    // the smallest strip there is, as below 16 it folds into one rectangle
    const fov = 19;
    for (const radii of [6, 9, 20, 45, 90]) {
      for (const [azimuth, elevation] of DIRECTIONS) {
        const camera = cameraFrom(directionOf(azimuth, elevation), boxSheet, {radii, fov});
        // so that the lines between the bands cross the rows of pixels
        camera.rotateZ(MathUtils.degToRad(17));
        const mesh = await draw(box, camera);
        const pixels = await draw(painted, camera);
        let holes = 0;
        for (let i = 0; i < mesh.length; i += 4) if (isLitAt(mesh, i) && !isLitAt(pixels, i)) holes++;
        const what = `${radii} radii off at ${azimuth}°, ${elevation}° up`;
        // 17 pixels high, the box has fewer than 100
        expect(countLit(mesh), `${what}: pixels of the box`).to.be.above(radii === 90 ? 50 : 100);
        expect(holes, `${what}: holes`).to.equal(0);
      }
    }
  });

  /**
   * The area the strip of the tree paints from the eight directions, as a share of the full square's, both
   * `height` pixels high.
   *
   * @param {number} height
   */
  async function shareOfSquare(height) {
    const {into, fov} = makeViewOf(height);
    const strip = makePainted(treeSheet);
    const square = makePainted(treeSheet);
    square.setTexture('impostorHulls', undefined);
    let cut = 0;
    let full = 0;
    for (const [azimuth, elevation] of DIRECTIONS) {
      const camera = cameraFrom(directionOf(azimuth, elevation), treeSheet, {fov});
      cut += countLit(await draw(strip, camera, into));
      full += countLit(await draw(square, camera, into));
    }
    expect(full / (DIRECTIONS.length * height * height), `the square, ${height} pixels high`).to.be.closeTo(1, 0.04);
    return cut / full;
  }

  it('the strip covers at most 0.55 of the square', async () => {
    expect(await shareOfSquare(256), 'the strip as a share of the square').to.be.within(0.3, 0.55);
  });

  it('less than 16 pixels high it is one rectangle', async () => {
    const strip = await shareOfSquare(17);
    const rectangle = await shareOfSquare(15);
    expect(strip, 'the share of the square, 17 pixels high').to.be.within(0.3, 0.55);
    expect(rectangle, 'the share of the square, 15 pixels high').to.be.within(0.6, 0.9);
  });

  it('shows the face the camera looks at', async () => {
    const {sprites} = makeImpostor(UnlitKind, boxSheet);
    const directions = /** @type {const} */ ([
      // on a cell: a corner of the sheet, the horizon, half way up, beside the zenith
      [0, 0],
      [11, 4],
      [3, 11],
      [2, 3],
      [8, 4],
      [5, 6],
      // between cells
      [0.5, 0],
      [10.3, 10.4],
      [1.5, 7.5],
      [8.4, 2.8],
      [4.2, 6.6],
      [5.5, 5.5],
    ]);
    for (const [i, j] of directions) {
      await expectSides(sprites, cameraFrom(cellDirection(i, j), boxSheet), `from cell (${i}, ${j})`);
    }
  });

  it('covers what the mesh covers', async () => {
    const {sprites} = makeImpostor(UnlitKind, treeSheet);
    const shares = [];
    for (const [azimuth, elevation] of DIRECTIONS) {
      const camera = cameraFrom(directionOf(azimuth, elevation), treeSheet);
      shares.push(overlap(await draw(tree, camera), await draw(sprites, camera)));
    }
    const mean = shares.reduce((sum, share) => sum + share, 0) / shares.length;
    const list = shares.map((share) => share.toFixed(3)).join(', ');

    expect(Math.min(...shares), `the least of ${list}`).to.be.at.least(0.78);
    expect(mean, `the mean of ${list}`).to.be.at.least(0.88);
  });

  // half way up the three pictures differ most, and what one of them shows elsewhere would lie beside the tree
  it('draws nothing away from the object', async () => {
    const {sprites} = makeImpostor(UnlitKind, treeSheet);
    const shares = [];
    for (let azimuth = 11; azimuth < 360; azimuth += 45) {
      const camera = cameraFrom(directionOf(azimuth, 45), treeSheet);
      shares.push(strayShare(await draw(tree, camera), await draw(sprites, camera)));
    }
    const mean = shares.reduce((sum, share) => sum + share, 0) / shares.length;

    expect(mean, `the mean of ${shares.map((share) => share.toFixed(4)).join(', ')}`).to.be.at.most(0.004);
  });

  it('does not pop', async () => {
    const {sprites} = makeImpostor(UnlitKind, treeSheet);
    /** @type {number[]} */
    const steps = [];
    /** @type {Uint8Array | undefined} */
    let before;
    for (let k = 0; k < 49; k++) {
      const direction = directionOf(MathUtils.radToDeg(0.6 + 0.01 * k), MathUtils.radToDeg(0.5));
      const pixels = await draw(sprites, cameraFrom(direction, treeSheet));
      expect(countLit(pixels), `the lit pixels of picture ${k}`).to.be.above(0);
      if (before) steps.push(before.reduce((sum, value, i) => sum + Math.abs(value - valueAt(pixels, i)), 0));
      before = pixels;
    }

    expect(medianOf(steps), 'the median change between two pictures').to.be.above(0);
    expect(Math.max(...steps) / medianOf(steps), 'the largest change between two pictures, in medians').to.be.at.most(2);
  });

  it('a yaw turns picture and light', async () => {
    const turn = Math.PI / 2;
    const direction = directionOf(35, 25);
    const turned = direction.clone().applyAxisAngle(UP, turn);
    const sun = new Vector3(0.8, 0.5, -0.4);
    // about the axis of the yaw, which the centre of the tree lies beside
    const onAxis = {center: new Vector3(0, treeSheet.center.y, 0), radius: treeSheet.radius};
    const turnedCamera = cameraFrom(turned, onAxis);
    const {sprites, sprite} = makeImpostor(ImpostorSpriteKind, treeSheet);

    sprites.setUniform('impostorSun', sun.x, sun.y, sun.z, 0);
    const straight = await draw(sprites, cameraFrom(direction, onAxis));
    sprite.yaw = turn;
    sprites.spritePool?.touchVO(sprite, 'yaw');
    sprites.update();
    const sunStays = await draw(sprites, turnedCamera);
    sun.applyAxisAngle(UP, turn);
    sprites.setUniform('impostorSun', sun.x, sun.y, sun.z, 0);
    const allTurned = await draw(sprites, turnedCamera);
    const turnedTree = tree.clone();
    turnedTree.rotation.y = turn;
    const mesh = await draw(turnedTree, turnedCamera);

    const {lit, differing} = diffPixels(straight, allTurned);
    expect(differing / lit, 'the share that differs with the camera and the sun turned along').to.be.below(0.01);
    expect(diffPixels(straight, sunStays).differing / lit, 'the share that differs where the sun stays').to.be.above(0.5);
    expect(overlap(straight, sunStays), 'the outline, whatever the sun does').to.be.above(0.99);
    expect(overlap(mesh, allTurned), 'the tree turned as far').to.be.at.least(0.7);
  });

  it('its normals are those of the mesh', async () => {
    const {sprites} = makeImpostor(NormalKind, treeSheet);
    const normals = tree.clone();
    normals.traverse((node) => {
      if (!(node instanceof Mesh)) return;
      const material = keep(new MeshBasicNodeMaterial({side: node.material.side}));
      material.colorNode = add(mul(normalWorld, 0.5), 0.5);
      node.material = material;
    });
    /** @type {number[]} */
    const angles = [];
    const a = new Vector3();
    const b = new Vector3();
    for (const [azimuth, elevation] of DIRECTIONS) {
      const camera = cameraFrom(directionOf(azimuth, elevation), treeSheet);
      const expected = await draw(normals, camera);
      const drawn = await draw(sprites, camera);
      for (let i = 0; i < expected.length; i += 4) {
        // a normal is never black
        if (!isLitAt(expected, i) || !isLitAt(drawn, i)) continue;
        a.fromArray(expected, i).subScalar(127.5);
        b.fromArray(drawn, i).subScalar(127.5);
        angles.push(MathUtils.radToDeg(a.angleTo(b)));
      }
    }

    expect(angles.length, 'the pixels both cover').to.be.above(1000);
    expect(medianOf(angles), 'the median angle between the normals, in degrees').to.be.below(3);
  });

  it('an object with nested transforms, its origin at its foot, a hidden child and an alpha-tested map stands where the mesh stands', async () => {
    const ORANGE = [255, 128, 0];
    const GREY = [90, 90, 160];
    const HIDDEN = [255, 0, 255];
    /** @param {number[]} color */
    const colored = ([r = 0, g = 0, b = 0]) => new MeshBasicMaterial({color: new Color(r / 255, g / 255, b / 255)});
    // a signpost: the lower left quarter of its board is cut out by the map
    const signpost = new Group();
    const post = new Mesh(new BoxGeometry(0.16, 1.6, 0.16), colored(GREY));
    post.position.y = 0.8;
    const arm = new Group();
    arm.position.set(0.1, 1.3, 0.1);
    arm.rotation.set(0, 0.4, 0.3);
    arm.scale.set(1.5, 1, 1);
    const texels = [[0, 0, 0, 0], ...Array.from({length: 3}, () => [...ORANGE, 255])];
    const map = keep(makeColorTexture(texels, 2, 2));
    const board = new Mesh(new PlaneGeometry(0.8, 0.8), new MeshBasicMaterial({map, alphaTest: 0.5, side: DoubleSide}));
    board.position.x = 0.4;
    board.rotation.z = -0.2;
    const hidden = new Mesh(new BoxGeometry(2, 2, 2), colored(HIDDEN));
    hidden.position.set(2, 2, 0);
    hidden.visible = false;
    signpost.add(post, arm, hidden);
    arm.add(board);
    keep({dispose: () => disposeObject(signpost)});

    // the bake leaves its own transform out
    signpost.position.set(5, -3, 2);
    signpost.rotation.set(0.5, 1, 0);
    signpost.scale.setScalar(3);
    const sheet = keep(await bakeImpostor(renderer, signpost));
    signpost.position.set(2, 0.5, -1);
    signpost.rotation.set(0, 0.7, 0);
    signpost.scale.setScalar(1.3);
    signpost.updateMatrixWorld(true);

    const {sprites, sprite} = makeImpostor(UnlitKind, sheet);
    sprite.setPosition(2, 0.5, -1);
    sprite.yaw = 0.7;
    sprite.scale = 1.3;
    sprites.update();

    for (const [azimuth, elevation] of /** @type {const} */ ([
      [50, 10],
      [80, 35],
      [40, 60],
    ])) {
      const camera = cameraFrom(directionOf(azimuth, elevation), {center: new Vector3(2, 1.5, -1), radius: 2});
      const mesh = await draw(signpost, camera);
      const pixels = await draw(sprites, camera);
      const what = `from ${azimuth}°, ${elevation}° up`;
      expect(overlap(mesh, pixels), `${what}: the overlap`).to.be.at.least(0.9);
      expect(countColor(pixels, HIDDEN), `${what}: the hidden child`).to.equal(0);
      for (const [name, part, at, color] of /** @type {const} */ ([
        ['the hole of the board', board, [-0.2, -0.2, 0], [0, 0, 0]],
        ['the board beside the hole', board, [0.2, -0.2, 0], ORANGE],
        ['the board above the hole', board, [-0.2, 0.2, 0], ORANGE],
        ['the post at its foot', post, [0, -0.7, 0.08], GREY],
      ])) {
        const point = part.localToWorld(new Vector3(...at));
        expect(isNearColor(colorAt(mesh, camera, point), color), `${what}: ${name}, the mesh`).to.be.true;
        const rgb = colorAt(pixels, camera, point);
        expect(isNearColor(rgb, color), `${what}: ${name} is ${rgb}`).to.be.true;
      }
    }
  });

  it('an orthographic camera shows it as it shows the mesh', async () => {
    const {sprites} = makeImpostor(UnlitKind, boxSheet);
    const direction = directionOf(35, 30);
    const right = new Vector3().crossVectors(UP, direction).normalize();
    const {radius} = boxSheet;
    for (const aside of [0, 3]) {
      // 2 radii off and `aside` radii beside the box: the direction to its position is not the one it looks from
      const camera = new OrthographicCamera((-aside - 1.2) * radius, (-aside + 1.2) * radius, 1.2 * radius, -1.2 * radius);
      const ahead = right.clone().multiplyScalar(aside * radius);
      camera.position.copy(ahead).addScaledVector(direction, 2 * radius);
      camera.lookAt(ahead);
      const pixels = await expectSides(sprites, camera, `${aside} radii aside`);
      expect(overlap(await draw(box, camera), pixels), `${aside} radii aside: the overlap`).to.be.at.least(0.95);
    }
  });

  it('a moved, turned and evenly scaled mesh shows it where it takes the object', async () => {
    const {sprites, sprite} = makeImpostor(UnlitKind, boxSheet);
    sprite.setPosition(0.5, 0.2, -0.3);
    sprite.yaw = 0.4;
    sprites.update();
    sprites.position.set(3, -2, 5);
    sprites.rotation.set(0.5, 2, -0.3);
    sprites.scale.setScalar(2.5);
    sprites.updateMatrixWorld();
    const matrix = new Matrix4().makeRotationY(0.4).setPosition(0.5, 0.2, -0.3).premultiply(sprites.matrixWorld);
    const sphere = {center: new Vector3().setFromMatrixPosition(matrix), radius: 2.5 * boxSheet.radius};
    const movedBox = box.clone();
    movedBox.applyMatrix4(matrix);

    for (const [azimuth, elevation] of /** @type {const} */ ([
      [20, 20],
      [130, 50],
    ])) {
      // above the horizon of the mesh, which is tilted itself
      const direction = directionOf(azimuth, elevation).transformDirection(sprites.matrixWorld);
      const camera = cameraFrom(direction, sphere);
      const what = `from ${azimuth}°, ${elevation}° up`;
      const pixels = await expectSides(sprites, camera, what, matrix);
      expect(overlap(await draw(movedBox, camera), pixels), `${what}: the overlap`).to.be.at.least(0.95);
    }
  });

  it('a target half the size picks the next level', async () => {
    // a sheet of 4 × 4 pictures of 128 texels whose level n has a red of 40 · n all over: the sprite shows
    // the level it is read at
    const levels = Array.from({length: 10}, (_, level) => {
      const width = 512 >> level;
      const texel = [Math.min(40 * level, 255), 255, 0, 255];
      return {data: new Uint8Array(width * width * 4).map((_, i) => valueAt(texel, i % 4)), width, height: width};
    });
    const impostorColor = keep(new DataTexture(valueAt(levels, 0).data, 512, 512));
    impostorColor.mipmaps = levels;
    impostorColor.minFilter = LinearMipmapLinearFilter;
    impostorColor.magFilter = LinearFilter;
    impostorColor.needsUpdate = true;
    const uniforms = /** @type {const} */ ({impostorSheet: [4, 128, 1, 0], impostorCenter: [0, 0, 0]});
    const ramp = keep(new FeatureSprites(UnlitKind, {capacity: 1, textures: {impostorColor}, uniforms, alphaTest: 0.5}));
    spawnSprite(ramp);
    ramp.update();
    const {sprites} = makeImpostor(UnlitKind, boxSheet);
    const rampCamera = cameraFrom(directionOf(35, 25), {center: new Vector3(), radius: 1});
    const camera = cameraFrom(directionOf(35, 25), boxSheet);

    for (const size of [256, 128, 64, 32]) {
      const into = keep(new RenderTarget(size, size));
      const [red] = rgbAt(await draw(ramp, rampCamera, into), size, size / 2, size / 2);
      // 120 of the 128 texels of a cell are the picture, and it is drawn this many pixels high
      const height = size / (8 * Math.tan(MathUtils.degToRad(8)));
      expect(red / 40, `the level on ${size} pixels`).to.be.closeTo(Math.max(Math.log2(120 / height), 0), 0.05);

      // and a baked sheet has its pictures on every level
      const share = overlap(await draw(box, camera, into), await draw(sprites, camera, into));
      expect(share, `the overlap on ${size} pixels`).to.be.at.least(0.95);
    }
  });

  /** The device under WebGPU. */
  const deviceOf = () => /** @type {{device: GPUDevice}} */ (/** @type {unknown} */ (renderer.backend)).device;

  /** The context under WebGL 2. */
  const contextOf = () => /** @type {WebGL2RenderingContext} */ (/** @type {unknown} */ (renderer.getContext()));

  /**
   * The errors of the GPU that three does not log, once those it does log are on the console. Under WebGPU
   * three logs every error of the device, but Chromium hands it one only when the page next waits for the
   * device, however many frames go by. Under WebGL 2 three logs a program that does not link and nothing
   * else: the other errors stay as flags on the context.
   *
   * @returns {Promise<string[]>}
   */
  async function takeGPUErrors() {
    if (expectedBackend() === 'WebGPU') {
      await deviceOf().queue.onSubmittedWorkDone();
      return [];
    }
    const gl = contextOf();
    const errors = [];
    // a flag per kind of error, so few that a longer list would be a context that answers without end
    for (let code = gl.getError(); code !== gl.NO_ERROR && errors.length < 8; code = gl.getError()) {
      errors.push(`WebGL error ${code}`);
    }
    return errors;
  }

  /**
   * Runs `body` and answers the errors the page has seen meanwhile: on the console, where three writes
   * what the GPU reports, in {@link takeGPUErrors} and as events of the window.
   *
   * @param {() => unknown} body
   */
  async function errorsDuring(body) {
    // what an earlier case has left behind
    await takeGPUErrors();
    /** @type {string[]} */
    const errors = [];
    const onError = (/** @type {ErrorEvent} */ {message}) => errors.push(message);
    const onRejection = (/** @type {PromiseRejectionEvent} */ {reason}) => errors.push(String(reason));
    const consoleError = console.error;
    console.error = (...args) => errors.push(args.join(' '));
    window.addEventListener('error', onError);
    window.addEventListener('unhandledrejection', onRejection);
    try {
      await body();
      errors.push(...(await takeGPUErrors()));
      await whenRejectionsReported();
    } finally {
      window.removeEventListener('error', onError);
      window.removeEventListener('unhandledrejection', onRejection);
      console.error = consoleError;
    }
    return errors;
  }

  it('errorsDuring() sees a shader that does not compile and a call the GPU refuses', async () => {
    const material = keep(new MeshBasicNodeMaterial());
    material.colorNode = /** @type {Node<'vec3'>} */ (/** @type {unknown} */ (expression('no_such_name', 'vec3')));
    const broken = new Mesh(keep(new PlaneGeometry(1, 1)), material);
    const camera = cameraFrom(directionOf(0, 0), boxSheet);

    const ofShader = await errorsDuring(() => draw(broken, camera));
    const ofCall = await errorsDuring(() => {
      // a buffer without a usage, and a capability that does not exist
      if (expectedBackend() === 'WebGPU') deviceOf().createBuffer({size: 4, usage: 0});
      else contextOf().enable(0);
    });
    const ofBox = await errorsDuring(() => draw(box, camera));

    expect(ofShader.join('\n'), 'the errors of the shader').to.include('no_such_name');
    expect(ofCall, 'the errors of the call').to.have.lengthOf(1);
    expect(ofBox, 'the errors of a picture of the box').to.deep.equal([]);
  });

  it('an eye at the zenith, below the ground and inside the sphere raises no error and draws nothing stray', async () => {
    const {sprites} = makeImpostor(UnlitKind, boxSheet);
    const errors = await errorsDuring(async () => {
      await expectSides(sprites, cameraFrom(UP, boxSheet), 'from the zenith');

      // from below it shows the pictures of the horizon: the two sides there, neither top nor bottom
      for (const elevation of [-20, -60]) {
        const camera = cameraFrom(directionOf(35, elevation), boxSheet);
        const pixels = await draw(sprites, camera);
        const shown = SIDES.filter(({color}) => countColor(pixels, [...color]) > 0).map(({name}) => name);
        expect(shown, `the sides seen from ${elevation}°`).to.deep.equal(['+x', '+z']);
        if (elevation === -20) {
          expect(overlap(await draw(box, camera), pixels), 'the overlap from -20°').to.be.at.least(0.8);
        }
      }
      // straight below, the sprite is seen edge on or from behind
      const nadir = await draw(sprites, cameraFrom(directionOf(0, -90), boxSheet));
      expect(countLit(nadir), 'lit pixels from straight below').to.equal(0);
      // and at its centre the eye lies in its plane
      const atCentre = cameraFrom(directionOf(35, 25), boxSheet, {fov: 150});
      atCentre.position.copy(boxSheet.center);
      expect(countLit(await draw(sprites, atCentre)), 'lit pixels from the centre').to.equal(0);

      // half a radius off the sprite reaches 2 · tan⁻¹ 2 far, 1 radius to each side of the centre
      const half = (SIZE / 2) * (2 / Math.tan(MathUtils.degToRad(75))) + 1;
      for (const [azimuth, elevation] of DIRECTIONS) {
        const what = `inside, at ${azimuth}°, ${elevation}° up`;
        const camera = cameraFrom(directionOf(azimuth, elevation), boxSheet, {radii: 0.5, fov: 150});
        const pixels = await draw(sprites, camera);
        let beyond = 0;
        for (let i = 0; i < SIZE * SIZE; i++) {
          const x = Math.abs((i % SIZE) + 0.5 - SIZE / 2);
          const y = Math.abs(Math.floor(i / SIZE) + 0.5 - SIZE / 2);
          if (Math.max(x, y) > half && isLitAt(pixels, i * 4)) beyond++;
        }
        expect(countLit(pixels), `${what}: lit pixels`).to.be.above(0);
        expect(beyond, `${what}: lit pixels beyond the sprite`).to.equal(0);
        camera.rotateY(Math.PI);
        expect(countLit(await draw(sprites, camera)), `${what}: lit pixels with the back to it`).to.equal(0);
      }
    });
    expect(errors, 'the errors on the page').to.deep.equal([]);
  });

  // the ground the shadows fall on, seen from straight above: 8.4 units across the target, the foot of the
  // tree in the middle, -z at the top
  const GROUND = 4.2;
  const SHADOW_LAYER = 1;

  function makeGroundCamera() {
    const camera = new OrthographicCamera(-GROUND, GROUND, GROUND, -GROUND, 0.1, 100);
    camera.position.set(0, 20, 0);
    camera.up.set(0, 0, -1);
    camera.lookAt(0, 0, 0);
    camera.layers.set(SHADOW_LAYER);
    return camera;
  }

  /**
   * The shadow of the tree as a mesh, turned by `yaw`: every vertex carried along the light onto the ground,
   * `p − L · p.y / L.y`, the projection of `PlanarShadow`, white on both sides.
   *
   * @param {Vector3} light the direction towards the light
   * @param {number} yaw
   */
  function makeFlattenedTree(light, yaw) {
    const white = keep(new MeshBasicMaterial({color: 'white', side: DoubleSide}));
    const turned = tree.clone();
    turned.rotation.y = yaw;
    turned.traverse((node) => {
      if (node instanceof Mesh) node.material = white;
    });
    const flattened = new Group();
    flattened.matrixAutoUpdate = false;
    flattened.matrix.set(1, -light.x / light.y, 0, 0, 0, 0, 0, 0, 0, -light.z / light.y, 1, 0, 0, 0, 0, 1);
    flattened.add(turned);
    flattened.traverse((node) => node.layers.set(SHADOW_LAYER));
    return flattened;
  }

  /**
   * An impostor of the tree turned by `yaw` whose shadow alone a camera on {@link SHADOW_LAYER} sees, in
   * white, under the light towards `light`.
   *
   * @param {Vector3} light
   * @param {number} yaw
   */
  function makeShadowedTree(light, yaw) {
    const sprites = keep(
      new FeatureSprites(ImpostorSpriteKind, {capacity: 1, ...treeSheet.options, passes: [ImpostorShadowPass]}),
    );
    const sprite = spawnSprite(sprites);
    sprite.yaw = yaw;
    sprites.setUniform('shadowLight', light.x, light.y, light.z, 0);
    sprites.setUniform('shadowColor', 1, 1, 1, 1);
    sprites.update();
    sprites.passes['shadow']?.layers.set(SHADOW_LAYER);
    return sprites;
  }

  /**
   * Where a picture of {@link makeGroundCamera} is lit, as a ground point of each lit pixel.
   *
   * @param {ArrayLike<number>} pixels
   */
  function litGround(pixels) {
    /** @type {{x: number, z: number}[]} */
    const points = [];
    for (let i = 0; i < SIZE * SIZE; i++) {
      if (!isLitAt(pixels, i * 4)) continue;
      const row = Math.floor(i / SIZE);
      // -z at the top of the picture
      const fromTop = topDown ? row : SIZE - 1 - row;
      points.push({x: (((i % SIZE) + 0.5) / SIZE - 0.5) * 2 * GROUND, z: ((fromTop + 0.5) / SIZE - 0.5) * 2 * GROUND});
    }
    return points;
  }

  it('the shadow is the one of the mesh', async () => {
    const camera = makeGroundCamera();
    const yaw = 0.8;
    for (const elevation of [35, 70]) {
      for (const azimuth of [30, 160, 250]) {
        const light = directionOf(azimuth, elevation);
        const what = `the light at ${elevation}° from ${azimuth}°`;
        const mesh = await draw(makeFlattenedTree(light, yaw), camera);
        const shadow = await draw(makeShadowedTree(light, yaw), camera);
        expect(countLit(mesh), `${what}: pixels of the shadow of the mesh`).to.be.above(500);
        expect(overlap(mesh, shadow), `${what}: the overlap`).to.be.at.least(0.75);
      }
    }
  });

  it('the shadow starts at the foot of the object', async () => {
    const camera = makeGroundCamera();
    const light = directionOf(120, 35);
    const towards = new Vector3(light.x, 0, light.z).normalize();
    const shadow = await draw(makeShadowedTree(light, 0), camera);
    const ground = litGround(shadow);
    // the trunk is 0.09 in radius at its foot
    const rim = 0.2;
    const beyond = ground.filter(({x, z}) => x * towards.x + z * towards.z > rim).length;
    const away = ground.filter(({x, z}) => x * towards.x + z * towards.z < -2).length;

    expect(ground.length, 'pixels of the shadow').to.be.above(500);
    expect(away, 'pixels of the shadow more than 2 units away from the light').to.be.above(100);
    expect(beyond, `pixels of the shadow more than ${rim} towards the light`).to.equal(0);
  });

  it('the shadow does not change when the camera moves', async () => {
    const light = directionOf(200, 35);
    const sprites = makeShadowedTree(light, 0.3);
    const size = 512;
    const into = keep(new RenderTarget(size, size));
    // two cameras as far from the tree, so that both see it as large: the shadow takes its size from the camera
    const cameras = [directionOf(20, 30), directionOf(250, 70)].map((direction) => {
      const camera = cameraFrom(direction, treeSheet, {radii: 6, fov: 60});
      camera.layers.set(SHADOW_LAYER);
      return camera;
    });
    /** @type {Uint8Array[]} */
    const pictures = [];
    for (const camera of cameras) pictures.push(await draw(sprites, camera, into));
    /** @param {number} k @param {number} x @param {number} z */
    const litFrom = (k, x, z) => {
      const ndc = pointerAt(valueAt(cameras, k), x, 0, z);
      if (Math.abs(ndc.x) > 0.98 || Math.abs(ndc.y) > 0.98) return undefined;
      const row = Math.floor((0.5 - ndc.y / 2) * size);
      const column = Math.floor((0.5 + ndc.x / 2) * size);
      return isLitAt(valueAt(pictures, k), ((topDown ? row : size - 1 - row) * size + column) * 4);
    };
    let both = 0;
    let either = 0;
    for (let x = -4; x <= 4; x += 0.02) {
      for (let z = -4; z <= 4; z += 0.02) {
        const a = litFrom(0, x, z);
        const b = litFrom(1, x, z);
        if (a === undefined || b === undefined) continue;
        if (a && b) both++;
        if (a || b) either++;
      }
    }
    expect(either, 'points of the ground in the shadow').to.be.above(1000);
    // the edges of the thin fronds fall on other pixels from each camera
    expect(both / either, 'the points both cameras see in the shadow, of those either sees in it').to.be.at.least(0.85);
  });

  it('SpritePicker hits the trunk and misses the empty corner', async () => {
    const {sprites, sprite} = makeImpostor(UnlitKind, treeSheet);
    const picker = keep(new SpritePicker(renderer));
    const {center, radius} = treeSheet;
    const direction = directionOf(35, 20);
    const camera = cameraFrom(direction, treeSheet);

    const right = new Vector3().crossVectors(UP, direction).normalize();
    // on the axis of the trunk, which leans, half way between the ground and the fronds
    const trunk = new Vector3(-0.04, 0.4, 0);
    const pickAt = (/** @type {Vector3} */ {x, y, z}) => picker.pick(camera, pointerAt(camera, x, y, z), [sprites]);

    const hit = await pickAt(trunk);
    expect(hit?.sprite === sprite, 'the trunk').to.be.true;
    // a boolean: chai would print the sprites of a hit, which walks the object graph of three for minutes
    for (const aside of [-0.25, 0.25]) {
      const missed = (await pickAt(trunk.clone().addScaledVector(right, aside))) === undefined;
      expect(missed, `nothing ${aside} beside the trunk`).to.be.true;
    }
    const up = new Vector3().crossVectors(direction, right);
    for (const [x, y] of /** @type {const} */ ([
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ])) {
      const corner = center
        .clone()
        .addScaledVector(right, 0.95 * x * radius)
        .addScaledVector(up, 0.95 * y * radius);
      expect((await pickAt(corner)) === undefined, `nothing at the corner (${x}, ${y})`).to.be.true;
    }
  });

  it('a display that renders during a bake draws its own scene, unchanged', async () => {
    const material = keep(new MeshBasicMaterial({color: 'red'}));
    const scene = new Scene();
    scene.add(new Mesh(keep(new PlaneGeometry(1, 1)), material));
    const camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const off = on(display, OnDisplayRenderFrame, () => {
      renderer.setClearColor(0x102030, 1);
      renderer.render(scene, camera);
    });
    const screenshot = async () => {
      // Firefox shows a frame drawn outside of the frame loop only with the next frames of the page
      await whenPageAnimates();
      return (await pageScreenshot({x: 0, y: 0, width: 64, height: 64})).data;
    };
    let sheet;
    // a paused display draws when it is told to, so that no later frame paints over the one that counts
    display.pause = true;
    try {
      display.renderFrame();
      const expected = await screenshot();
      material.color.set('lime');
      display.renderFrame();
      // the square is 32 of the 64 pixels wide
      expect(diffPixels(expected, await screenshot()).differing, 'a frame shows on the screen').to.equal(32 * 32);

      const pending = bakeImpostor(renderer, tree);
      material.color.set('red');
      display.renderFrame();
      sheet = keep(await pending);
      expect(diffPixels(expected, await screenshot()).differing, 'pixels that differ from the frame without a bake').to.equal(0);
    } finally {
      off();
      display.pause = false;
    }

    // and the bake did not mind the frame
    const view = cameraFrom(directionOf(35, 25), treeSheet);
    const alone = await draw(makeImpostor(UnlitKind, treeSheet).sprites, view);
    const beside = await draw(makeImpostor(UnlitKind, sheet).sprites, view);
    const {lit, differing} = diffPixels(alone, beside);
    expect(lit, 'lit pixels of the tree').to.be.above(0);
    expect(differing, 'pixels of the tree that differ from a bake without a frame').to.equal(0);
  });
});
