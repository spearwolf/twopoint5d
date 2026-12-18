import {float, vec3} from 'three/tsl';
import {
  BatchedMesh,
  BoxGeometry,
  type BufferAttribute,
  BufferGeometry,
  Color,
  CustomBlending,
  type DataTexture,
  DoubleSide,
  Float32BufferAttribute,
  FloatType,
  Group,
  InstancedMesh,
  LinearFilter,
  LinearMipmapLinearFilter,
  LOD,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  type MRTNode,
  type Node,
  NearestFilter,
  NoColorSpace,
  Object3D,
  OneFactor,
  OneMinusSrcAlphaFactor,
  type OrthographicCamera,
  PointLight,
  RenderTarget,
  RGBAFormat,
  SkinnedMesh,
  SRGBColorSpace,
  type Texture,
  Vector3,
  type WebGPURenderer,
} from 'three/webgpu';
import {describe, expect, test, vi} from 'vitest';

import {evaluateNode} from '../../testing/spriteGraph.js';
import {bakeImpostor, type BakeImpostorOptions, surfaceTexel} from './bakeImpostor.js';
import {HULL_TEXELS} from '../cutHull.js';
import {cutImpostorHulls} from './impostorHulls.js';
import {PICTURE_SHARE} from './impostorNodes.js';
import {cellDirection, viewBasis} from './octahedron.js';

/** The smallest sheet, 128 texels wide. */
const SMALL = {views: 4, cellSize: 32} as const;

interface Rendered {
  readonly meshes: readonly Mesh[];
  readonly camera: OrthographicCamera;
  readonly target: RenderTarget;
  readonly mrt: MRTNode;
  readonly autoClear: readonly boolean[];
}

interface FakeOptions {
  readonly backend?: object;
  readonly initialized?: boolean;
  /** Whether the texel in the column `x` and the row `y`, counted from the top, is covered, in the plane of its picture. */
  readonly isCovered?: (x: number, y: number) => boolean;
  readonly renderError?: Error;
  readonly readBackError?: Error;
}

const WEBGPU = {device: {limits: {maxTextureDimension2D: 8192}}};
const WEBGL2 = {isWebGLBackend: true};

/** A renderer as the bake sees it: it records every call, and answers the read-back in the row order of its backend. */
function makeRenderer({
  backend = WEBGPU,
  initialized = true,
  isCovered = () => false,
  renderError,
  readBackError,
}: FakeOptions = {}) {
  const calls: string[] = [];
  const rendered: Rendered[] = [];
  const copies: [Texture, Texture][] = [];
  const reads: RenderTarget[] = [];
  const disposed: RenderTarget[] = [];
  const caller = {target: {isRenderTarget: true}, mrt: {isMRTNode: true}};
  const state = {target: caller.target as unknown, face: 3, level: 2, mrt: caller.mrt as unknown};
  const seen = new Set<RenderTarget>();
  const watch = (target: RenderTarget) => {
    if (seen.has(target)) return;
    seen.add(target);
    target.addEventListener('dispose', () => {
      calls.push('dispose');
      disposed.push(target);
    });
  };
  const renderer = {
    isWebGPURenderer: true,
    initialized,
    backend,
    autoClear: false,
    autoClearColor: false,
    autoClearDepth: false,
    autoClearStencil: false,
    clearColor: new Color(0.25, 0.5, 0.75),
    clearAlpha: 0.5,
    getRenderTarget: () => state.target,
    getActiveCubeFace: () => state.face,
    getActiveMipmapLevel: () => state.level,
    setRenderTarget(target: unknown, face = 0, level = 0) {
      Object.assign(state, {target, face, level});
    },
    getMRT: () => state.mrt,
    setMRT(mrt: unknown) {
      state.mrt = mrt;
    },
    render(scene: Object3D, camera: OrthographicCamera) {
      calls.push('render');
      const target = state.target as RenderTarget;
      watch(target);
      scene.updateMatrixWorld();
      const meshes: Mesh[] = [];
      scene.traverse((node) => {
        if (!(node as Mesh).isMesh) return;
        const mesh = node as Mesh;
        meshes.push(mesh);
        // three 0.187 does so for every mesh it sorts, which is its default
        if (mesh.geometry.boundingSphere === null) mesh.geometry.computeBoundingSphere();
      });
      const {autoClear, autoClearColor, autoClearDepth, autoClearStencil} = renderer;
      rendered.push({
        meshes,
        camera,
        target,
        mrt: state.mrt as MRTNode,
        autoClear: [autoClear, autoClearColor, autoClearDepth, autoClearStencil],
      });
      if (renderError) throw renderError;
    },
    initRenderTarget(target: RenderTarget) {
      calls.push('init');
      watch(target);
    },
    copyTextureToTexture(from: Texture, to: Texture) {
      calls.push('copy');
      copies.push([from, to]);
    },
    async readRenderTargetPixelsAsync(
      target: RenderTarget,
      x: number,
      y: number,
      width: number,
      height: number,
      texture: number,
    ) {
      calls.push(`read ${x} ${y} ${width} ${height} ${texture}`);
      reads.push(target);
      await Promise.resolve();
      if (readBackError) throw readBackError;
      const pixels = new Uint8Array(width * height * 4);
      for (let row = 0; row < height; row++) {
        const fromTop = backend === WEBGL2 ? height - 1 - row : row;
        for (let column = 0; column < width; column++) {
          if (isCovered(column, fromTop)) pixels.set([128, 128, 128, 255], (row * width + column) * 4);
        }
      }
      return pixels;
    },
  };
  /** Everything of the renderer the bake might change. */
  const snapshot = () => ({
    ...state,
    autoClear: [renderer.autoClear, renderer.autoClearColor, renderer.autoClearDepth, renderer.autoClearStencil],
    clear: [renderer.clearColor.getHexString(), renderer.clearAlpha],
  });
  return {renderer: renderer as unknown as WebGPURenderer, calls, rendered, copies, reads, disposed, snapshot};
}

const material = new MeshBasicMaterial();

const geometryOf = (...points: [number, number, number][]): BufferGeometry =>
  new BufferGeometry().setAttribute('position', new Float32BufferAttribute(points.flat(), 3));

/** A mesh whose vertices are the tips of the axes: the radius is 1, half the diagonal of its box √3. */
const makeTips = () => new Mesh(geometryOf([1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]), material);

const bake = (object: Object3D, options: BakeImpostorOptions = SMALL) => bakeImpostor(makeRenderer().renderer, object, options);

const expectPoint = (actual: Vector3, x: number, y: number, z: number) => {
  expect(actual.x).toBeCloseTo(x, 6);
  expect(actual.y).toBeCloseTo(y, 6);
  expect(actual.z).toBeCloseTo(z, 6);
};

describe('bakeImpostor()', () => {
  describe('refuses', () => {
    const viewsMessage = (got: string) => new RangeError(`bakeImpostor: views must be a whole number from 4 to 24, got ${got}`);
    const cellSizeMessage = (got: string) =>
      new RangeError(`bakeImpostor: cellSize must be a power of 2 from 32 to 512, got ${got}`);
    const optionsMessage = (got: string) =>
      new TypeError(`bakeImpostor: the options must be an object, {views?, cellSize?}, got ${got}`);
    const noMesh = new TypeError('bakeImpostor: object holds no visible mesh');
    const noRadius = (got: string) =>
      new RangeError(`bakeImpostor: the radius of the bounding sphere of object must be a finite number above 0, got ${got}`);

    const hidden = () => Object.assign(makeTips(), {visible: false});

    test.each<[string, () => unknown, unknown, Error]>([
      ['views below 4', makeTips, {views: 3}, viewsMessage('3')],
      ['views above 24', makeTips, {views: 25}, viewsMessage('25')],
      ['views that are no whole number', makeTips, {views: 12.5}, viewsMessage('12.5')],
      ['views that are no number', makeTips, {views: '12'}, viewsMessage('"12"')],
      ['a cellSize that is no power of 2', makeTips, {cellSize: 100}, cellSizeMessage('100')],
      ['a cellSize below 32', makeTips, {cellSize: 16}, cellSizeMessage('16')],
      ['a cellSize above 512', makeTips, {cellSize: 1024}, cellSizeMessage('1024')],
      ['a cellSize that is no number', makeTips, {cellSize: '64'}, cellSizeMessage('"64"')],
      ['options that are no object', makeTips, 12, optionsMessage('12')],
      ['options that are null', makeTips, null, optionsMessage('null')],
      ['options that are a list', makeTips, [], optionsMessage('[]')],
      ['an object that is no Object3D', () => ({}), SMALL, new TypeError('bakeImpostor: object must be an Object3D, got {}')],
      ['an object without a mesh', () => new Group().add(new PointLight()), SMALL, noMesh],
      ['an object whose mesh is hidden', () => new Group().add(hidden()), SMALL, noMesh],
      ['an object that is hidden itself', hidden, SMALL, noMesh],
      ['an LOD without levels', () => new LOD(), SMALL, noMesh],
      [
        'an object whose material is hidden',
        () => new Mesh(makeTips().geometry, [new MeshBasicMaterial({visible: false})]),
        SMALL,
        noMesh,
      ],
      [
        'a SkinnedMesh',
        () => new Group().add(makeTips(), new SkinnedMesh(makeTips().geometry, material)),
        SMALL,
        new TypeError(
          'bakeImpostor: object holds a SkinnedMesh, whose clones would all follow its one skeleton — bake its pose into a geometry first',
        ),
      ],
      [
        'a BatchedMesh',
        () => new BatchedMesh(1, 3, 3, material),
        SMALL,
        new TypeError('bakeImpostor: object holds a BatchedMesh, which cannot be baked — hand in meshes or an InstancedMesh'),
      ],
      ['a mesh without a vertex', () => new Mesh(new BufferGeometry(), material), SMALL, noRadius('0')],
      ['a mesh of one point', () => new Mesh(geometryOf([1, 2, 3]), material), SMALL, noRadius('0')],
      ['a vertex at infinity', () => new Mesh(geometryOf([0, 0, 0], [Infinity, 0, 0]), material), SMALL, noRadius('NaN')],
    ])('%s', async (_name, makeObject, options, error) => {
      const {renderer, calls} = makeRenderer();
      await expect(bakeImpostor(renderer, makeObject() as Object3D, options as BakeImpostorOptions)).rejects.toStrictEqual(error);
      expect(calls).toEqual([]);
    });

    test('a renderer that is no WebGPURenderer', async () => {
      await expect(bakeImpostor(null as unknown as WebGPURenderer, makeTips())).rejects.toStrictEqual(
        new TypeError('bakeImpostor: renderer must be a WebGPURenderer, got null'),
      );
    });

    test('a renderer that is not initialized', async () => {
      const {renderer, calls} = makeRenderer({initialized: false});
      await expect(bakeImpostor(renderer, makeTips())).rejects.toStrictEqual(
        new Error('bakeImpostor: the renderer is not initialized — await renderer.init() first'),
      );
      expect(calls).toEqual([]);
    });

    test('a sheet above the texture limit of the device', async () => {
      const {renderer, calls} = makeRenderer();
      await expect(bakeImpostor(renderer, makeTips(), {views: 17, cellSize: 512})).rejects.toStrictEqual(
        new RangeError(
          'bakeImpostor: a sheet of 17 × 17 pictures of 512 texels is 8704 texels wide, and the device takes 8192 — lower views or cellSize',
        ),
      );
      expect(calls).toEqual([]);
    });
  });

  test('takes 12 views of 128 texels by default, the bounds, and a device that names no limit', async () => {
    const sheet = await bakeImpostor(makeRenderer({backend: {}}).renderer, makeTips());
    expect([sheet.views, sheet.cellSize]).toEqual([12, 128]);

    const {renderer, rendered} = makeRenderer();
    await bakeImpostor(renderer, makeTips(), {views: 24, cellSize: 32});
    await bakeImpostor(renderer, makeTips(), {views: 4, cellSize: 512});
    expect(rendered.map(({target}) => target.width)).toEqual([768, 2048]);
  });

  describe('frames the visible content', () => {
    test('the radius is the farthest vertex from the centre, not half the diagonal of the box', async () => {
      const tips = makeTips();
      tips.geometry.translate(5, 0, 0);
      const {center, radius} = await bake(tips);
      expectPoint(center as Vector3, 5, 0, 0);
      expect(radius).toBeCloseTo(1, 6);
    });

    test('a hidden child far away does not count, nor does its visible child', async () => {
      const object = new Group().add(makeTips());
      const far = new Group();
      far.position.x = 100;
      far.visible = false;
      object.add(far.add(makeTips()));

      const {center, radius} = await bake(object);
      expectPoint(center as Vector3, 0, 0, 0);
      expect(radius).toBeCloseTo(1, 6);
    });

    test('the transform of the object is left out, those of its children count', async () => {
      const inner = makeTips();
      inner.position.set(0, 3, 0);
      inner.scale.setScalar(2);
      // a matrix written by hand, as three leaves it without matrixAutoUpdate
      const holder = new Group();
      holder.matrixAutoUpdate = false;
      holder.matrix.makeTranslation(0, 0, 7);
      const object = new Group().add(holder.add(inner));
      object.position.set(50, 60, 70);
      object.scale.setScalar(9);
      new Group().add(object).position.set(1000, 0, 0);

      const {center, radius} = await bake(object);
      expectPoint(center as Vector3, 0, 3, 7);
      expect(radius).toBeCloseTo(2, 6);
    });

    test('an InstancedMesh counts with every instance it draws', async () => {
      const mesh = new InstancedMesh(makeTips().geometry, material, 3);
      mesh.setMatrixAt(0, new Matrix4().makeTranslation(-4, 0, 0));
      mesh.setMatrixAt(1, new Matrix4().makeTranslation(6, 0, 0));
      mesh.setMatrixAt(2, new Matrix4().makeTranslation(900, 0, 0));
      mesh.count = 2;

      const {center, radius} = await bake(mesh);
      expectPoint(center as Vector3, 1, 0, 0);
      expect(radius).toBeCloseTo(6, 6);
    });

    test('an LOD counts with its first level alone, whichever of them shows', async () => {
      const fine = makeTips();
      const coarse = makeTips();
      coarse.position.x = 50;
      const lod = new LOD().addLevel(coarse, 100).addLevel(fine, 0);
      lod.position.y = 4;
      const object = new Group().add(lod);

      // as built, when no LOD#update() has hidden a level yet, and as a far camera leaves it
      for (const [fineShows, coarseShows] of [
        [true, true],
        [false, true],
      ] as const) {
        fine.visible = fineShows;
        coarse.visible = coarseShows;
        const {renderer, rendered} = makeRenderer();
        const {center, radius} = await bakeImpostor(renderer, object, SMALL);
        expectPoint(center as Vector3, 0, 4, 0);
        expect(radius).toBeCloseTo(1, 6);
        expect(rendered[0]!.meshes).toHaveLength(16);
        for (const clone of rendered[0]!.meshes) expect(clone.geometry).toBe(fine.geometry);
        expect([fine.visible, coarse.visible]).toEqual([fineShows, coarseShows]);
        expect(lod.getCurrentLevel()).toBe(0);
      }
    });

    test('a hidden part of the first level of an LOD does not count', async () => {
      const part = makeTips();
      part.position.x = 50;
      part.visible = false;
      const lod = new LOD().addLevel(new Group().add(makeTips(), part));
      expect((await bake(lod)).radius).toBeCloseTo(1, 6);

      lod.visible = false;
      await expect(bake(new Group().add(makeTips(), lod))).resolves.toMatchObject({radius: 1});
    });

    test('a morphed mesh counts as it stands', async () => {
      const tips = makeTips();
      const {position} = tips.geometry.attributes;
      tips.geometry.morphAttributes.position = [(position as BufferAttribute).clone()];
      tips.geometry.morphTargetsRelative = true;
      tips.updateMorphTargets();
      tips.morphTargetInfluences![0] = 2;

      expect((await bake(tips)).radius).toBeCloseTo(3, 6);
    });
  });

  describe('draws', () => {
    test('every mesh once per view, framed in its cell and turned to show the view', async () => {
      const inner = makeTips();
      inner.position.set(0, 3, 0);
      const {renderer, rendered} = makeRenderer();
      await bakeImpostor(renderer, new Group().add(inner), SMALL);

      expect(rendered).toHaveLength(1);
      const {meshes, camera} = rendered[0]!;
      const {left, right, top, bottom, near, far} = camera;
      expect([left, right, top, bottom, near, far]).toEqual([0, 4, 0, -4, -1, 1]);
      expect(camera.matrixWorld.equals(new Matrix4())).toBe(true);
      expect(meshes).toHaveLength(16);

      const [d, r, u] = [new Vector3(), new Vector3(), new Vector3()];
      meshes.forEach((mesh, n) => {
        const [i, j] = [n % 4, Math.floor(n / 4)];
        viewBasis(cellDirection(4, i, j, d), r, u);
        // the mesh sits in the centre of the bounding sphere, whose radius is 1
        const at = (point: Vector3) => point.clone().applyMatrix4(mesh.matrixWorld);
        const half = PICTURE_SHARE / 2;
        expectPoint(at(new Vector3()), i + 0.5, -(j + 0.5), 0);
        expectPoint(at(r), i + 0.5 + half, -(j + 0.5), 0);
        expectPoint(at(u), i + 0.5, -(j + 0.5) + half, 0);
        expectPoint(at(d), i + 0.5, -(j + 0.5), half);
        expect(mesh.frustumCulled).toBe(false);
      });
    });

    test('with the geometry, the materials and the state of each mesh', async () => {
      const materials = [new MeshBasicMaterial(), new MeshBasicMaterial({visible: false})];
      const mesh = new Mesh(new BoxGeometry(), materials);
      mesh.renderOrder = 7;
      // three draws it as 3 instances
      mesh.count = 3;
      mesh.userData = {tint: 0.5};
      mesh.morphTargetInfluences = [0.25];
      const {renderer, rendered} = makeRenderer();
      await bakeImpostor(renderer, mesh, SMALL);

      for (const clone of rendered[0]!.meshes) {
        expect(clone).not.toBe(mesh);
        expect(clone.geometry).toBe(mesh.geometry);
        expect(clone.material).toBe(materials);
        expect(clone.renderOrder).toBe(7);
        expect(clone.count).toBe(3);
        expect(clone.userData).toBe(mesh.userData);
        expect(clone.morphTargetInfluences).toBe(mesh.morphTargetInfluences);
      }
    });

    test('an InstancedMesh as one, with its matrices and colours', async () => {
      const mesh = new InstancedMesh(makeTips().geometry, material, 2);
      mesh.setColorAt(0, new Color('red'));
      const {renderer, rendered} = makeRenderer();
      await bakeImpostor(renderer, mesh, SMALL);

      for (const clone of rendered[0]!.meshes as InstancedMesh[]) {
        expect(clone.isInstancedMesh).toBe(true);
        expect(clone.count).toBe(2);
        expect(clone.instanceMatrix).toBe(mesh.instanceMatrix);
        expect(clone.instanceColor).toBe(mesh.instanceColor);
        expect(clone.morphTexture).toBe(mesh.morphTexture);
      }
    });

    test('into a multisampled target of two textures, both cleared to nothing', async () => {
      const {renderer, rendered} = makeRenderer();
      await bakeImpostor(renderer, makeTips(), SMALL);

      const {target, mrt, autoClear} = rendered[0]!;
      expect([target.width, target.height, target.samples, target.depthBuffer]).toEqual([128, 128, 4, true]);
      expect(target.textures.map(({name}) => name)).toEqual(['output', 'surface']);
      expect(target.textures.map(({colorSpace}) => colorSpace)).toEqual([SRGBColorSpace, NoColorSpace]);
      expect(autoClear).toEqual([true, true, true, true]);
      for (const name of ['output', 'surface']) {
        expect(mrt.has(name)).toBe(true);
        expect(mrt.getClearColor(name)).toMatchObject({r: 0, g: 0, b: 0, a: 0});
        // both outputs are premultiplied, whatever the material says about its own
        expect(mrt.getBlendMode(name)).toMatchObject({
          blending: CustomBlending,
          blendSrc: OneFactor,
          blendDst: OneMinusSrcAlphaFactor,
        });
      }
    });

    test('then copies both textures into the target of the sheet and drops the first one', async () => {
      const {renderer, rendered, copies, calls, reads, disposed} = makeRenderer();
      const sheet = await bakeImpostor(renderer, makeTips(), SMALL);

      expect(calls).toEqual(['render', 'init', 'copy', 'copy', 'dispose', 'read 0 0 128 128 1']);
      const working = rendered[0]!.target;
      const target = reads[0]!;
      expect(copies).toEqual([
        [working.textures[0], target.textures[0]],
        [working.textures[1], target.textures[1]],
      ]);
      expect(disposed).toEqual([working]);
      expect([target.width, target.height, target.samples, target.depthBuffer]).toEqual([128, 128, 0, false]);
      expect(target.textures.map(({colorSpace}) => colorSpace)).toEqual([SRGBColorSpace, NoColorSpace]);
      for (const texture of target.textures) {
        expect(texture.generateMipmaps).toBe(true);
        expect(texture.minFilter).toBe(LinearMipmapLinearFilter);
        expect(texture.magFilter).toBe(LinearFilter);
      }
      expect(sheet.options.textures.impostorColor).toBe(target.textures[0]);
      expect(sheet.options.textures.impostorSurface).toBe(target.textures[1]);
    });

    test('a texel of the surface holds the normal and the height, weighed by the coverage', () => {
      const normal = new Vector3(0.48, -0.6, 0.64);
      // 0.3 radii over the plane of the picture, in the units of the grid
      const z = (0.3 * PICTURE_SHARE) / 2;
      const texel = surfaceTexel(vec3(...normal.toArray()) as unknown as Node<'vec3'>, float(z), float(0.75));
      const [r, g, b, a] = evaluateNode(texel) as [number, number, number, number];

      // decoded as ImpostorSurface does it
      expect((2 * r - a) / a).toBeCloseTo(normal.x, 6);
      expect((2 * g - a) / a).toBeCloseTo(normal.y, 6);
      expect((2 * b - a) / a).toBeCloseTo(0.3, 6);
      expect(a).toBe(0.75);
    });
  });

  describe('leaves the object alone', () => {
    const renderError = new Error('render lost');
    test.each<[string, FakeOptions]>([
      ['when all goes well', {}],
      ['when render() throws', {renderError}],
    ])('%s', async (_name, fake) => {
      const own = new MeshBasicMaterial({side: DoubleSide, transparent: true});
      const instanced = new InstancedMesh(makeTips().geometry, own, 1);
      const measured = new Mesh(makeTips().geometry, own);
      measured.geometry.computeBoundingSphere();
      const child = new Mesh(makeTips().geometry, own);
      child.position.set(1, 2, 3);
      // leads back to itself, which a copy through JSON would not take
      const userData: Record<string, unknown> = {tint: {value: 0.5}};
      userData['self'] = userData;
      child.userData = userData;
      const object = new Group().add(child, instanced, measured);
      object.position.set(4, 5, 6);
      const parent = new Group().add(object);
      const nodes = [parent, object, child, instanced, measured];
      const meshes = [child, instanced, measured];

      /** The objects hung on each node, to be the same ones. */
      const references = () => [
        ...nodes.flatMap((node) => [node.parent, ...node.children, node.userData]),
        ...meshes.flatMap(({geometry, material}) => [geometry, material, geometry.boundingSphere]),
      ];
      /** What they hold, as copies. */
      const contents = () => ({
        nodes: nodes.map(({matrix, matrixWorld, visible, userData, children}) => ({
          matrix: matrix.toArray(),
          matrixWorld: matrixWorld.toArray(),
          visible,
          userData: structuredClone(userData),
          children: children.length,
        })),
        geometries: meshes.map(({geometry}) => ({
          position: Array.from(geometry.attributes['position']!.array),
          version: (geometry.attributes['position'] as BufferAttribute).version,
          boundingBox: geometry.boundingBox,
          boundingSphere: geometry.boundingSphere && [
            ...geometry.boundingSphere.center.toArray(),
            geometry.boundingSphere.radius,
          ],
        })),
        material: {version: own.version, side: own.side, transparent: own.transparent, visible: own.visible},
      });

      const disposed = vi.fn();
      for (const target of [...nodes, ...meshes.map(({geometry}) => geometry), own]) {
        (target as Object3D).addEventListener('dispose', disposed);
      }
      const freed = vi.spyOn(instanced.instanceMatrix, 'dispose');
      const referencesBefore = references();
      const before = contents();

      const {renderer, calls} = makeRenderer(fake);
      const baked = bakeImpostor(renderer, object, SMALL).catch((error: unknown) => expect(error).toBe(renderError));
      // once the promise is out the object may change again, so it is as it was by then
      expect(calls).toContain('render');
      expect(child.geometry.boundingSphere).toBeNull();
      expect(instanced.geometry.boundingSphere).toBeNull();
      await baked;

      expect(contents()).toStrictEqual(before);
      const referencesAfter = references();
      expect(referencesAfter).toHaveLength(referencesBefore.length);
      referencesAfter.forEach((value, n) => {
        expect(value).toBe(referencesBefore[n]);
      });
      expect(disposed).not.toHaveBeenCalled();
      expect(freed).not.toHaveBeenCalled();
    });
  });

  test('lets the renderer drop the clones, also when it throws', async () => {
    for (const renderError of [undefined, new Error('lost')]) {
      const {renderer, rendered} = makeRenderer({renderError});
      const dropped = vi.spyOn(Object3D.prototype, 'dispatchEvent');
      await bakeImpostor(renderer, makeTips(), SMALL).catch(() => {});
      for (const clone of rendered[0]!.meshes) {
        const events = dropped.mock.calls.filter((_, n) => dropped.mock.contexts[n] === clone);
        expect(events.filter(([event]) => event.type === 'dispose')).toHaveLength(1);
      }
      dropped.mockRestore();
    }
  });

  describe('gives the renderer back before the first await', () => {
    test('when all goes well', async () => {
      const {renderer, calls, snapshot} = makeRenderer();
      const before = snapshot();
      const baked = bakeImpostor(renderer, makeTips(), SMALL);
      expect(calls).toContain('render');
      expect(snapshot()).toEqual(before);
      await baked;
      expect(snapshot()).toEqual(before);
    });

    test('when render() throws, and disposes both targets', async () => {
      const renderError = new Error('render lost');
      const {renderer, rendered, snapshot} = makeRenderer({renderError});
      const dispose = vi.spyOn(RenderTarget.prototype, 'dispose');
      const before = snapshot();
      const baked = bakeImpostor(renderer, makeTips(), SMALL);
      expect(snapshot()).toEqual(before);
      await expect(baked).rejects.toBe(renderError);
      // the one of the sheet the renderer has not seen yet
      expect(dispose.mock.contexts).toHaveLength(2);
      expect(new Set(dispose.mock.contexts).size).toBe(2);
      expect(dispose.mock.contexts).toContain(rendered[0]!.target);
    });

    test('when the read-back rejects, and disposes both targets', async () => {
      const readBackError = new Error('device lost');
      const {renderer, rendered, reads, disposed, snapshot} = makeRenderer({readBackError});
      const before = snapshot();
      const baked = bakeImpostor(renderer, makeTips(), SMALL);
      expect(snapshot()).toEqual(before);
      await expect(baked).rejects.toBe(readBackError);
      expect(disposed).toEqual([rendered[0]!.target, reads[0]]);
    });
  });

  test('cuts the pictures, with the rows of WebGL 2 turned around', async () => {
    // the upper left quarter of picture (1, 0)
    const isCovered = (x: number, y: number) => x >= 32 && x < 48 && y < 16;
    const surface = new Uint8Array(128 * 128 * 4);
    for (let y = 0; y < 16; y++) for (let x = 32; x < 48; x++) surface.set([128, 128, 128, 255], (y * 128 + x) * 4);
    const expected = cutImpostorHulls(surface, 4, 32);

    for (const backend of [WEBGPU, WEBGL2]) {
      const sheet = await bakeImpostor(makeRenderer({backend, isCovered}).renderer, makeTips(), SMALL);
      const hull = sheet.options.textures.impostorHulls as DataTexture;
      expect(hull.image.data).toEqual(expected);
      expect([hull.image.width, hull.image.height]).toEqual([HULL_TEXELS, 18]);
      expect([hull.format, hull.type, hull.colorSpace]).toEqual([RGBAFormat, FloatType, NoColorSpace]);
      expect([hull.minFilter, hull.magFilter, hull.generateMipmaps]).toEqual([NearestFilter, NearestFilter, false]);
      expect(hull.version).toBe(1);
    }
  });

  test('answers a sheet that frees its target', async () => {
    const {renderer, reads, disposed} = makeRenderer();
    const sheet = await bakeImpostor(renderer, makeTips(), SMALL);
    expect(sheet.options.uniforms).toEqual({impostorSheet: [4, 32, sheet.radius, 0], impostorCenter: [0, 0, 0]});
    expect(disposed).not.toContain(reads[0]);
    sheet.dispose();
    expect(disposed.at(-1)).toBe(reads[0]);
  });
});
