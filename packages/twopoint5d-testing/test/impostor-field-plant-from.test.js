/** @import {WebGPURenderer} from 'three/webgpu' */
import {Display, ImpostorField, impostorLight} from '@spearwolf/twopoint5d';
import {assert, expect} from 'chai';
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {
  BoxGeometry,
  Color,
  InstancedMesh,
  MathUtils,
  Matrix4,
  MeshBasicMaterial,
  PerspectiveCamera,
  Quaternion,
  Raycaster,
  RenderTarget,
  Scene,
  Vector2,
  Vector3,
} from 'three/webgpu';
import {countLit, disposeKept, isLitAt, keep, makeContainer, renderToPixels} from './helpers/fixtures.js';

const SIZE = 256;

// a reach no camera of these cases comes within, and one every camera is beyond, in radii
const ALWAYS_NEAR = 1000;
const NEVER_NEAR = 0.01;

const UNLIT = impostorLight({shade: (albedo) => albedo});

/** The five straight copies of the fixture: along x, turned by 0.9 rad a step, 10 % larger a step. */
const STRAIGHT = Array.from({length: 5}, (_, i) => ({x: -4 + 2 * i, z: 0, yaw: 0.9 * i, scale: 0.8 + 0.1 * i}));

/** The sixth copy, the tilted one: at (0, 0, -3), turned 25° about X. */
const TILTED = new Matrix4().compose(
  new Vector3(0, 0, -3),
  new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), MathUtils.degToRad(25)),
  new Vector3(1, 1, 1),
);

/** @param {number} angle an angle in radians, brought into (−π, π] */
const wrapped = (angle) => angle - 2 * Math.PI * Math.ceil((angle - Math.PI) / (2 * Math.PI));

/** The warning text of decision 7, singular, for the tilted copy of the fixture. */
const WARNING =
  'ImpostorField: 1 copy of "boxes" is tilted and stays as it is — no handle; plantFrom(…, {straighten: true}) stands it upright in the field, {straighten: false} keeps it tilted without this warning';

describe('fields — an instanced .glb planted into an ImpostorField', function () {
  /** @type {HTMLElement} */
  let host;
  /** @type {Display} */
  let display;
  /** @type {WebGPURenderer} */
  let renderer;
  /** @type {RenderTarget} */
  let target;
  /** @type {ArrayBuffer} */
  let glb;

  before(async () => {
    host = makeContainer({width: 64, height: 64});
    display = new Display(host);
    await display.start();
    assert.exists(display.renderer, 'the renderer of the display after start()');
    renderer = display.renderer;
    target = new RenderTarget(SIZE, SIZE);

    const boxes = new InstancedMesh(
      new BoxGeometry(1, 1.6, 0.7).translate(0, 0.8, 0),
      new MeshBasicMaterial({color: new Color(0.3, 0.5, 0.9)}),
      STRAIGHT.length + 1,
    );
    boxes.name = 'boxes';
    const matrix = new Matrix4();
    const up = new Vector3(0, 1, 0);
    STRAIGHT.forEach(({x, z, yaw, scale}, i) => {
      boxes.setMatrixAt(
        i,
        matrix.compose(new Vector3(x, 0, z), new Quaternion().setFromAxisAngle(up, yaw), new Vector3(scale, scale, scale)),
      );
    });
    boxes.setMatrixAt(STRAIGHT.length, TILTED);
    const scene = new Scene();
    scene.add(boxes);
    const written = await new GLTFExporter().parseAsync(scene, {binary: true});
    assert.instanceOf(written, ArrayBuffer);
    glb = written;
    boxes.geometry.dispose();
    boxes.material.dispose();
    boxes.dispose();
  });

  afterEach(disposeKept);

  after(() => {
    target?.dispose();
    display?.dispose();
    host?.remove();
  });

  /** A copy of the .glb as the loader builds it: its scene and the `boxes` of it. */
  async function load() {
    const gltf = await new GLTFLoader().parseAsync(glb, '');
    assert.include(gltf.parser.json.extensionsUsed, 'EXT_mesh_gpu_instancing', 'the file uses the extension');
    const boxes = gltf.scene.getObjectByName('boxes');
    assert.instanceOf(boxes, InstancedMesh, 'boxes in the loaded scene');
    keep({
      dispose() {
        boxes.geometry.dispose();
        for (const material of [boxes.material].flat()) material.dispose();
        boxes.dispose();
      },
    });
    return {scene: new Scene().add(gltf.scene), boxes};
  }

  /** @param {{reach: number}} options */
  function makeField({reach}) {
    return keep(new ImpostorField({spriteFeatures: [UNLIT], chunkSize: 10, nearLimit: 16, reach}));
  }

  /** @template T @param {() => Promise<T>} body */
  async function warned(body) {
    const warn = console.warn;
    /** @type {unknown[]} */
    const lines = [];
    console.warn = (...args) => void lines.push(args[0]);
    try {
      return {result: await body(), lines};
    } finally {
      console.warn = warn;
    }
  }

  it('an instanced .glb plants as straighten says', async () => {
    for (const [straighten, handles, tilted, warnings] of /** @type {const} */ ([
      [undefined, 5, 1, [WARNING]],
      [false, 5, 1, []],
      [true, 6, 0, []],
    ])) {
      const what = `straighten ${straighten}`;
      const {boxes} = await load();
      const field = makeField({reach: ALWAYS_NEAR});
      const {result, lines} = await warned(() => field.plantFrom(renderer, boxes, {straighten, bake: {views: 8, cellSize: 64}}));
      expect(result, `${what}: the handles`).to.have.length(handles);
      const meshes = field.children.filter((child) => child instanceof InstancedMesh);
      expect(meshes, `${what}: the tilted meshes`).to.have.length(tilted);
      for (const mesh of meshes) {
        expect(mesh.name).to.equal('twopoint5d.ImpostorField.tilted');
        expect(/** @type {InstancedMesh} */ (mesh).count, `${what}: the tilted copies`).to.equal(1);
      }
      expect(lines, `${what}: the warnings`).to.deep.equal(warnings);
      expect(boxes.parent, `${what}: boxes in its parent`).to.equal(null);
      STRAIGHT.forEach((copy, i) => {
        const handle = result[i];
        assert.exists(handle, `${what}: handle ${i}`);
        expect(handle.x, `${what}: x of ${i}`).to.be.closeTo(copy.x, 1e-4);
        expect(handle.z, `${what}: z of ${i}`).to.be.closeTo(copy.z, 1e-4);
        expect(handle.yaw, `${what}: yaw of ${i}`).to.be.closeTo(wrapped(copy.yaw), 1e-4);
        expect(handle.scale, `${what}: scale of ${i}`).to.be.closeTo(copy.scale, 1e-4);
      });
    }
  });

  it('the copies stand where the .glb put them', async () => {
    const camera = new PerspectiveCamera(50, 1, 0.1, 100);
    camera.position.set(0, 9, 9);
    camera.lookAt(0, 0, -1);
    camera.updateMatrixWorld();

    const {scene, boxes} = await load();
    const model = await renderToPixels(renderer, scene, camera, target);

    const field = makeField({reach: ALWAYS_NEAR});
    await field.plantFrom(renderer, boxes, {straighten: false, bake: {views: 8, cellSize: 64}});
    field.update(camera);
    const planted = new Scene();
    planted.add(field);
    const ours = await renderToPixels(renderer, planted, camera, target);

    expect(countLit(model), 'the lit pixels of the loaded scene').to.be.above(500);
    expect(countLit(ours), 'the lit pixels of the field').to.be.above(500);
    let both = 0;
    let either = 0;
    for (let i = 0; i < model.length; i += 4) {
      const inA = isLitAt(model, i);
      const inB = isLitAt(ours, i);
      if (inA && inB) both++;
      if (inA || inB) either++;
    }
    expect(both / either, 'the lit pixels of both, over those of either').to.be.at.least(0.97);
  });

  it('a click hits the object under it, near and far', async () => {
    const camera = new PerspectiveCamera(50, 1, 0.1, 100);
    camera.position.set(0, 9, 9);
    camera.lookAt(0, 0, -1);
    camera.updateMatrixWorld();
    const raycaster = new Raycaster();
    /** @param {Vector3} point */
    const rayAt = (point) => {
      const ndc = point.clone().project(camera);
      raycaster.setFromCamera(new Vector2(ndc.x, ndc.y), camera);
      return raycaster.ray;
    };

    for (const reach of [ALWAYS_NEAR, NEVER_NEAR]) {
      const {boxes} = await load();
      const field = makeField({reach});
      const handles = await field.plantFrom(renderer, boxes, {straighten: false, bake: {views: 8, cellSize: 64}});
      field.update(camera);
      expect(handles).to.have.length(5);
      handles.forEach((handle, i) => {
        const hit = field.pick(rayAt(new Vector3(handle.x, 0.8 * handle.scale, handle.z)));
        expect(hit?.handle, `reach ${reach}: the click on ${i}`).to.equal(handle);
      });
      expect(field.pick(rayAt(new Vector3(1, 0, 3))), `reach ${reach}: a click on the ground`).to.equal(undefined);
      const tilted = new Vector3(0, 0.8, 0).applyMatrix4(TILTED);
      expect(field.pick(rayAt(tilted)), `reach ${reach}: a click on the tilted copy`).to.equal(undefined);
    }
  });
});
