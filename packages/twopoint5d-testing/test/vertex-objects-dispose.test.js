import {assert, expect} from 'chai';
import {Display, InstancedVertexObjectGeometry, VertexObjectGeometry, VertexObjects} from '@spearwolf/twopoint5d';
import {attribute} from 'three/tsl';
import {MeshBasicMaterial, MeshBasicNodeMaterial, PerspectiveCamera, Scene} from 'three/webgpu';
import {makeContainer, disposeDisplay, quadDescription, instancedDescription, spawnVO} from './helpers/fixtures.js';

/** @import {VO, VOAttrSetter, VertexObjectDescription, VertexObjectPool} from '@spearwolf/twopoint5d' */
/** @import {WebGPURenderer} from 'three/webgpu' */
/** @typedef {VO & {setPosition: VOAttrSetter}} QuadVO */
/** @typedef {VO & {setInstanceOffset: VOAttrSetter}} InstanceVO */
/** @typedef {VO & {setExtraOffset: VOAttrSetter}} ExtraVO */

/** @type {VertexObjectDescription} */
const extraInstancedDescription = {
  attributes: {extraOffset: {components: ['x', 'y', 'z'], type: 'float32', usage: 'dynamic'}},
};

describe('vertex-objects — dispose', function () {
  /** @type {Display} */
  let display;
  /** @type {WebGPURenderer} */
  let renderer;
  /** @type {HTMLElement} */
  let host;
  /** @type {Scene} */
  let scene;
  /** @type {PerspectiveCamera} */
  let camera;

  beforeEach(async () => {
    host = makeContainer();
    display = new Display(host);
    await display.start();
    assert.exists(display.renderer, 'the renderer of the display after start()');
    renderer = display.renderer;
    scene = new Scene();
    camera = new PerspectiveCamera(75, 1.6, 0.1, 100);
    camera.position.z = 5;
  });

  afterEach(() => {
    disposeDisplay(display);
    if (host && host.parentNode) {
      host.parentNode.removeChild(host);
    }
  });

  /**
   * Renders the mesh once, so the renderer has built its bookkeeping for this geometry.
   *
   * @param {VertexObjects} mesh
   */
  async function renderOnce(mesh) {
    scene.add(mesh);
    mesh.update();
    renderer.render(scene, camera);
    await display.nextFrame();
  }

  /**
   * The number of attributes the renderer holds before anything of the test is in the scene. The
   * renderer builds attributes of its own with the first frame, and how many depends on the
   * backend, and every file runs under both. Every count below is compared
   * against this line, never against a fixed number.
   */
  async function attributesBaseline() {
    renderer.render(scene, camera);
    await display.nextFrame();
    return renderer.info.memory.attributes;
  }

  // Assertion (a) of the dispose test pattern in
  // packages/twopoint5d/docs/resource-lifecycle.md — "releases what it built itself" — is
  // what this file is for. Every geometry below builds its pools from a descriptor, and
  // the cases watch the gpu buffers behind their attributes reach the renderer's free
  // list, which no unit test can see.

  // Assertion (b) — "does not touch what was handed in" — has no subject here: no geometry
  // in these tests is handed a pool, every one of them builds its own.

  // Assertion (c) — "every public member behaves after dispose() as its TSDoc says" — is
  // covered by the attribute and index checks the cases below carry: a disposed geometry
  // answers with no attributes and a null index.

  // Assertion (d) — "the second call throws nothing and releases nothing a second time" —
  // is the case "a second dispose() frees nothing a second time" below. That the call throws
  // nothing is a unit test; that the renderer's free list does not move again is only visible
  // here.

  // Assertion (e) — "leaks no signals and no effects" — has no subject: nothing in
  // vertex-objects creates a signal or an effect.

  // Assertion (f) of the dispose test pattern in
  // packages/twopoint5d/docs/resource-lifecycle.md — "gives every slot it took back" — has
  // no subject here: no geometry in these tests takes a vertex object from a foreign pool.
  // The slots the cases below speak of are three.js attribute slots, which a route claims
  // on the geometry, not slots lent out by a pool.

  it('a rendered geometry disposes and gives up its slots', async function () {
    /** @type {VertexObjectGeometry<QuadVO>} */
    const geometry = new VertexObjectGeometry(quadDescription, 8);
    spawnVO(geometry.pool).setPosition([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0]);
    await renderOnce(new VertexObjects(geometry, new MeshBasicMaterial()));

    expect(() => geometry.dispose()).to.not.throw();

    // the slots are given up either way — that is what keeps a re-added geometry from
    // getting fresh gpu buffers built out of the old typed arrays
    expect(Object.keys(geometry.attributes)).to.deep.equal([]);
    expect(geometry.index).to.be.null;
  });

  it('a rendered geometry taken out of the scene disposes and gives up its slots', async function () {
    /** @type {VertexObjectGeometry<QuadVO>} */
    const geometry = new VertexObjectGeometry(quadDescription, 8);
    spawnVO(geometry.pool).setPosition([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0]);
    const mesh = new VertexObjects(geometry, new MeshBasicMaterial());
    await renderOnce(mesh);

    // the path a consumer walks: FeatureSprites#dispose() calls geometry.dispose()
    // on a geometry that has rendered
    scene.remove(mesh);
    renderer.render(scene, camera);
    await display.nextFrame();

    expect(() => geometry.dispose()).to.not.throw();
    expect(Object.keys(geometry.attributes)).to.deep.equal([]);
    expect(geometry.index).to.be.null;
  });

  it('a rendered instanced geometry disposes and gives up its slots', async function () {
    /** @type {InstancedVertexObjectGeometry<InstanceVO, QuadVO>} */
    const geometry = new InstancedVertexObjectGeometry(instancedDescription, 8, quadDescription, 1);
    const material = new MeshBasicNodeMaterial();
    // an attribute has to be read by a shader, otherwise three never builds a gpu buffer for it
    material.positionNode = attribute('position', /** @type {const} */ ('vec3')).add(attribute('instanceOffset', 'vec3'));
    assert.exists(geometry.basePool, 'the base pool');
    spawnVO(geometry.basePool).setPosition([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0]);
    spawnVO(geometry.instancedPool).setInstanceOffset([1, 1, 1]);
    await renderOnce(new VertexObjects(geometry, material));

    expect(() => geometry.dispose()).to.not.throw();

    expect(Object.keys(geometry.attributes)).to.deep.equal([]);
    expect(geometry.index).to.be.null;
  });

  /** A geometry with a third route, and a material whose shader reads all three attributes. */
  function makeGeometryWithExtraRoute() {
    /** @type {InstancedVertexObjectGeometry<InstanceVO, QuadVO>} */
    const geometry = new InstancedVertexObjectGeometry(instancedDescription, 8, quadDescription, 1);
    /** @type {VertexObjectPool<ExtraVO>} */
    const extraPool = geometry.attachInstancedPool('extra', extraInstancedDescription);
    const material = new MeshBasicNodeMaterial();
    material.positionNode = attribute('position', /** @type {const} */ ('vec3'))
      .add(attribute('instanceOffset', 'vec3'))
      .add(attribute('extraOffset', 'vec3'));
    assert.exists(geometry.basePool, 'the base pool');
    spawnVO(geometry.basePool).setPosition([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0]);
    spawnVO(geometry.instancedPool).setInstanceOffset([1, 1, 1]);
    spawnVO(extraPool).setExtraOffset([0, 0, 0]);
    return {geometry, material};
  }

  it('a rendered geometry disposes after one of its routes was detached', async function () {
    const {geometry, material} = makeGeometryWithExtraRoute();
    await renderOnce(new VertexObjects(geometry, material));

    geometry.detachInstancedPool('extra');
    expect(geometry.getAttribute('extraOffset'), 'the detached route gives up its slot').to.be.undefined;

    const geometriesBefore = renderer.info.memory.geometries;
    expect(() => geometry.dispose()).to.not.throw();

    // the dispose event reached the renderer's handler, so this is the real path and not a
    // geometry it never saw
    expect(renderer.info.memory.geometries).to.equal(geometriesBefore - 1);
    expect(Object.keys(geometry.attributes)).to.deep.equal([]);
    expect(geometry.index).to.be.null;
  });

  it("every attribute of a detached route reaches the renderer's free list", async function () {
    const attributesBefore = await attributesBaseline();
    const {geometry, material} = makeGeometryWithExtraRoute();
    await renderOnce(new VertexObjects(geometry, material));

    const extraAttribute = geometry.getAttribute('extraOffset');
    geometry.detachInstancedPool('extra');
    expect(extraAttribute.array.length, 'the attribute left behind lets go of the array of its pool').to.equal(0);
    geometry.dispose();

    expect(renderer.info.memory.attributes).to.equal(attributesBefore);
  });

  it("every attribute of a detached route reaches the renderer's free list across a further frame", async function () {
    const attributesBefore = await attributesBaseline();
    const {geometry, material} = makeGeometryWithExtraRoute();
    const mesh = new VertexObjects(geometry, material);
    await renderOnce(mesh);

    geometry.detachInstancedPool('extra');

    // the slot of the detached route is empty, so the shader may not read it any more
    const withoutExtra = new MeshBasicNodeMaterial();
    withoutExtra.positionNode = attribute('position', /** @type {const} */ ('vec3')).add(attribute('instanceOffset', 'vec3'));
    mesh.material = withoutExtra;

    renderer.render(scene, camera);
    await display.nextFrame();

    geometry.dispose();

    expect(renderer.info.memory.attributes).to.equal(attributesBefore);
  });

  it('a route may not take a slot another route filled', async function () {
    const attributesBefore = await attributesBaseline();
    const {geometry, material} = makeGeometryWithExtraRoute();
    await renderOnce(new VertexObjects(geometry, material));

    // instanceOffset sits in a slot the instanced route filled, and the attribute that a second
    // route pushes out of it could never be handed back to the renderer
    expect(() => geometry.attachInstancedPool('colliding', instancedDescription)).to.throw(/instanceOffset/);

    renderer.render(scene, camera);
    await display.nextFrame();

    geometry.dispose();

    expect(renderer.info.memory.attributes).to.equal(attributesBefore);
  });

  it('a rendered geometry disposes after a route was replaced by one with other attributes', async function () {
    const {geometry, material} = makeGeometryWithExtraRoute();
    await renderOnce(new VertexObjects(geometry, material));

    geometry.attachInstancedPool('extra', {
      attributes: {someOtherOffset: {components: ['x', 'y', 'z'], type: 'float32', usage: 'dynamic'}},
    });
    expect(geometry.getAttribute('extraOffset'), 'the replaced route gives up its slot').to.be.undefined;

    const geometriesBefore = renderer.info.memory.geometries;
    expect(() => geometry.dispose()).to.not.throw();

    // the dispose event reached the renderer's handler, so this is the real path and not a
    // geometry it never saw
    expect(renderer.info.memory.geometries).to.equal(geometriesBefore - 1);
    expect(Object.keys(geometry.attributes)).to.deep.equal([]);
    expect(geometry.index).to.be.null;
  });

  it('a second dispose() frees nothing a second time', async function () {
    const attributesBefore = await attributesBaseline();
    /** @type {VertexObjectGeometry<QuadVO>} */
    const geometry = new VertexObjectGeometry(quadDescription, 8);
    spawnVO(geometry.pool).setPosition([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0]);
    await renderOnce(new VertexObjects(geometry, new MeshBasicMaterial()));

    const attributesWhileRendered = renderer.info.memory.attributes;

    geometry.dispose();

    const attributesAfterFirstDispose = renderer.info.memory.attributes;

    expect(() => geometry.dispose()).to.not.throw();

    // the free list moved once and stays where it is
    expect(attributesAfterFirstDispose).to.not.equal(attributesWhileRendered);
    expect(attributesAfterFirstDispose).to.equal(attributesBefore);
    expect(renderer.info.memory.attributes).to.equal(attributesAfterFirstDispose);
  });
});
