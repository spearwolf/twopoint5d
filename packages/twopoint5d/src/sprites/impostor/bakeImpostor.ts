import {add, diffuseColor, div, mrt, mul, normalView, positionView, vec3, vec4} from 'three/tsl';
import {
  type BatchedMesh,
  BlendMode,
  Box3,
  CustomBlending,
  DataTexture,
  FloatType,
  InstancedMesh,
  LinearMipmapLinearFilter,
  type LOD,
  Matrix4,
  Mesh,
  type Node,
  Object3D,
  OneFactor,
  OrthographicCamera,
  RenderTarget,
  RGBAFormat,
  Scene,
  type SkinnedMesh,
  SRGBColorSpace,
  type Texture,
  Vector3,
  type WebGPURenderer,
} from 'three/webgpu';
import {isWebGPURenderer} from '../../display/isWebGPURenderer.js';
import {readMaxTextureSize} from '../../texture/readMaxTextureSize.js';
import {assertPositiveFinite} from '../../utils/assertPositiveFinite.js';
import {describeValue} from '../../utils/describeValue.js';
import {isObject3D} from '../../utils/isObject3D.js';
import {isPowerOf2} from '../../utils/isPowerOf2.js';
import {isRecord} from '../../utils/isRecord.js';
import {HULL_TEXELS} from '../cutHull.js';
import {ImpostorSheet} from './ImpostorSheet.js';
import {cutImpostorHulls} from './impostorHulls.js';
import {PICTURE_SHARE} from './impostorNodes.js';
import {cellDirection, viewBasis} from './octahedron.js';

/** The options of {@link bakeImpostor}. */
export interface BakeImpostorOptions {
  /** Pictures along each side of the sheet, a whole number from 4 to 24. Default 12. */
  readonly views?: number;
  /** Texels along each side of a picture, a power of 2 from 32 to 512. Default 128. */
  readonly cellSize?: number;
}

const WHERE = 'bakeImpostor';

/** A mesh to bake, and where it stands in the space of the object. */
interface PlacedMesh {
  readonly mesh: Mesh;
  readonly matrix: Matrix4;
}

/**
 * A texel of the surface texture, `vec4((n.xy · 0.5 + 0.5) · a, depth · a, a)`, as `ImpostorSurface`
 * reads it: `normal` in the view of the picture, `z` the height over the plane of the picture, where a
 * cell is 1 wide. A depth of 0 to 1 spans the bounding sphere.
 *
 * @internal
 */
export const surfaceTexel = (normal: Node<'vec3'>, z: Node<'float'>, coverage: Node<'float'>): Node<'vec4'> =>
  vec4(mul(vec3(add(mul(normal.xy, 0.5), 0.5), add(div(z, PICTURE_SHARE), 0.5)), coverage), coverage);

// Both outputs are premultiplied, also for a material that is not: what lies in front covers what lies
// behind by its alpha, in the colour and in the surface alike. `CustomBlending`, as three 0.187 reads the
// flag for premultiplied alpha of its other modes from a field `BlendMode` does not have
const OVER = Object.assign(new BlendMode(CustomBlending), {blendSrc: OneFactor});

// one for every bake: the renderer keeps a context, and the materials a shader, per MRT node
const OUTPUTS = mrt({
  output: vec4(mul(diffuseColor.rgb, diffuseColor.a), diffuseColor.a),
  surface: surfaceTexel(normalView, positionView.z, diffuseColor.a),
})
  .setClearColor('output', 0x000000, 0)
  .setClearColor('surface', 0x000000, 0)
  .setBlendMode('output', OVER)
  .setBlendMode('surface', OVER);

const local = new Object3D();

// the matrix of `node` in its parent, as three would work it out, without writing it into the node: the
// caller may not have rendered the object yet, or never will
const localMatrixOf = (node: Object3D): Matrix4 => {
  if (!node.matrixAutoUpdate) return node.matrix;
  local.position.copy(node.position);
  local.quaternion.copy(node.quaternion);
  local.scale.copy(node.scale);
  local.pivot = node.pivot;
  local.updateMatrix();
  return local.matrix;
};

const isDrawn = ({material}: Mesh): boolean => (Array.isArray(material) ? material : [material]).some(({visible}) => visible);

// An LOD shows its first level alone, the finest, whether that is visible or not: until LOD#update() has
// run for a camera all its levels are, and after that the one that camera saw is
const shownChildrenOf = (node: Object3D): Object3D[] =>
  (node as LOD).isLOD ? (node as LOD).levels.slice(0, 1).map(({object}) => object) : node.children.filter(({visible}) => visible);

// collects from a `node` that is shown; what is no mesh is passed over: an object may bring lights and helpers along
function collectMeshes(node: Object3D, matrix: Matrix4, meshes: PlacedMesh[]): void {
  if ((node as Mesh).isMesh) {
    if ((node as SkinnedMesh).isSkinnedMesh) {
      throw new TypeError(
        `${WHERE}: object holds a SkinnedMesh, whose clones would all follow its one skeleton — bake its pose into a geometry first`,
      );
    }
    if ((node as BatchedMesh).isBatchedMesh) {
      throw new TypeError(`${WHERE}: object holds a BatchedMesh, which cannot be baked — hand in meshes or an InstancedMesh`);
    }
    if (isDrawn(node as Mesh)) meshes.push({mesh: node as Mesh, matrix});
  }
  for (const child of shownChildrenOf(node)) {
    collectMeshes(child, new Matrix4().multiplyMatrices(matrix, localMatrixOf(child)), meshes);
  }
}

function forEachVertex(meshes: readonly PlacedMesh[], visit: (vertex: Vector3) => void): void {
  const vertex = new Vector3();
  const placed = new Matrix4();
  for (const {mesh, matrix} of meshes) {
    const vertices = mesh.geometry.attributes['position']?.count ?? 0;
    const instanced = (mesh as InstancedMesh).isInstancedMesh ? (mesh as InstancedMesh) : undefined;
    for (let k = 0; k < (instanced?.count ?? 1); k++) {
      if (instanced) {
        instanced.getMatrixAt(k, placed);
        placed.premultiply(matrix);
      } else {
        placed.copy(matrix);
      }
      // getVertexPosition() counts the morph targets in
      for (let i = 0; i < vertices; i++) visit(mesh.getVertexPosition(i, vertex).applyMatrix4(placed));
    }
  }
}

// the radius is that of the vertices about the centre of their box: half the diagonal of the box, which
// three takes for a sphere, would draw the pictures up to 42 % smaller
function boundingSphereOf(meshes: readonly PlacedMesh[]): {center: Vector3; radius: number} {
  const box = new Box3();
  forEachVertex(meshes, (vertex) => box.expandByPoint(vertex));
  const center = box.getCenter(new Vector3());
  let farthest = 0;
  forEachVertex(meshes, (vertex) => {
    farthest = Math.max(farthest, vertex.distanceToSquared(center));
  });
  return {center, radius: assertPositiveFinite(Math.sqrt(farthest), WHERE, 'the radius of the bounding sphere of object')};
}

// A clone by hand, with everything of the caller shared: Mesh#clone() copies userData through JSON, which
// throws where it leads back to an object, and the matrices of every instance
function cloneOf(mesh: Mesh): Mesh {
  let clone: Mesh;
  if ((mesh as InstancedMesh).isInstancedMesh) {
    const {instanceMatrix, instanceColor, morphTexture} = mesh as InstancedMesh;
    const instanced = new InstancedMesh(mesh.geometry, mesh.material, 0);
    clone = Object.assign(instanced, {instanceMatrix, instanceColor, morphTexture});
  } else {
    clone = new Mesh(mesh.geometry, mesh.material);
    clone.morphTargetInfluences = mesh.morphTargetInfluences;
  }
  clone.count = mesh.count;
  clone.renderOrder = mesh.renderOrder;
  clone.userData = mesh.userData;
  clone.matrixAutoUpdate = false;
  clone.frustumCulled = false;
  return clone;
}

/** One clone of every mesh per view, each view in a cell of its own, 1 wide, the first at the top left. */
function layOut(meshes: readonly PlacedMesh[], views: number, center: Vector3, radius: number): Scene {
  const scene = new Scene();
  const scale = PICTURE_SHARE / (2 * radius);
  const [direction, right, up] = [new Vector3(), new Vector3(), new Vector3()];
  const step = new Matrix4();
  for (let j = 0; j < views; j++) {
    for (let i = 0; i < views; i++) {
      viewBasis(cellDirection(views, i, j, direction), right, up);
      // read from the last factor: the centre to the origin, the direction of the view towards the camera,
      // the sphere to the size of a picture, the picture into its cell
      const cell = new Matrix4()
        .makeTranslation(i + 0.5, -(j + 0.5), 0)
        .multiply(step.makeScale(scale, scale, scale))
        .multiply(step.makeBasis(right, up, direction).transpose())
        .multiply(step.makeTranslation(-center.x, -center.y, -center.z));
      for (const {mesh, matrix} of meshes) {
        const clone = cloneOf(mesh);
        clone.matrix.multiplyMatrices(cell, matrix);
        scene.add(clone);
      }
    }
  }
  return scene;
}

/** Draws `scene` into both textures of `target`; the renderer is as it was afterwards. */
function drawPictures(renderer: WebGPURenderer, scene: Scene, views: number, target: RenderTarget): void {
  const renderTarget = renderer.getRenderTarget();
  const cubeFace = renderer.getActiveCubeFace();
  const mipmapLevel = renderer.getActiveMipmapLevel();
  const mrtBefore = renderer.getMRT();
  const {autoClear, autoClearColor, autoClearDepth, autoClearStencil} = renderer;
  try {
    renderer.setRenderTarget(target);
    renderer.setMRT(OUTPUTS);
    // the clear colour of the renderer stays: the outputs bring their own
    Object.assign(renderer, {autoClear: true, autoClearColor: true, autoClearDepth: true, autoClearStencil: true});
    renderer.render(scene, new OrthographicCamera(0, views, 0, -views, -1, 1));
  } finally {
    renderer.setRenderTarget(renderTarget, cubeFace, mipmapLevel);
    renderer.setMRT(mrtBefore);
    Object.assign(renderer, {autoClear, autoClearColor, autoClearDepth, autoClearStencil});
  }
}

/** Draws the pictures and copies them into `sheet`, with mipmaps. */
function fillSheet(renderer: WebGPURenderer, scene: Scene, views: number, sheet: RenderTarget): void {
  const working = new RenderTarget(sheet.width, sheet.height, {count: 2, samples: 4});
  const [output, surface] = working.textures as [Texture, Texture];
  // the names the outputs of the MRT are matched by
  output.name = 'output';
  output.colorSpace = SRGBColorSpace;
  surface.name = 'surface';
  // three works out the bounding sphere of a geometry without one to sort its mesh, and the geometries are
  // the caller's: a sphere left on one would be stale as soon as the caller moves its vertices
  const unmeasured = scene.children
    .map((clone) => (clone as Mesh).geometry)
    .filter((geometry) => geometry.boundingSphere === null);
  try {
    drawPictures(renderer, scene, views, working);
    // The copy makes the mipmaps. The working target cannot have them: under WebGL 2 three 0.187 makes the
    // mipmaps of a multisampled target before it resolves the samples, so every level above 0 stays empty
    renderer.initRenderTarget(sheet);
    working.textures.forEach((texture, k) => {
      renderer.copyTextureToTexture(texture, sheet.textures[k]!);
    });
  } finally {
    working.dispose();
    for (const geometry of unmeasured) geometry.boundingSphere = null;
    // The materials of the caller would hold what the renderer keeps for each clone as long as they live.
    // The event alone, as InstancedMesh#dispose() would free the matrices of the caller's instances
    for (const clone of scene.children) clone.dispatchEvent({type: 'dispose'});
  }
}

/** The RGBA `pixels` of a square `size` wide with the last row first. */
function turnRowsAround(pixels: Uint8Array, size: number): Uint8Array {
  const turned = new Uint8Array(pixels.length);
  const row = size * 4;
  for (let at = 0; at < pixels.length; at += row) turned.set(pixels.subarray(at, at + row), pixels.length - row - at);
  return turned;
}

/** The cuts as the vertex shader loads them: one row per triangle of pictures. */
function hullTextureOf(hulls: Float32Array<ArrayBuffer>): DataTexture {
  const texture = new DataTexture(hulls, HULL_TEXELS, hulls.length / (HULL_TEXELS * 4), RGBAFormat, FloatType);
  texture.name = 'twopoint5d.impostorHulls';
  texture.needsUpdate = true;
  return texture;
}

/**
 * Renders `object` from `views × views` directions of the upper hemisphere into one sheet, which
 * `ImpostorSpriteKind` draws as sprites. The sheet belongs to the caller, who disposes it.
 *
 * The object is read as it stands, its own position, rotation and scale left out, and not changed; once
 * the call has returned its promise, it may change again or be disposed. It need not be in a scene. What
 * is baked are its visible meshes, with the colour of their materials before any light; lights, lines,
 * points and sprites are passed over. Of an `LOD` the first level is baked, the finest, whichever level
 * shows at the moment. The images of its textures have to be loaded. The pictures are
 * framed by the vertices of the geometries: what a material moves beyond them in its shader may be cut off.
 *
 * The renderer is as it was when the call returns its promise, also when the bake fails.
 *
 * @param object stays the caller's, and so do its geometries and materials
 * @throws (rejects with) a `TypeError` for a renderer that is no `WebGPURenderer`, an object that is no
 *   `Object3D`, holds no visible mesh, or holds a `SkinnedMesh` or a `BatchedMesh`, and options that are
 *   no object; a `RangeError` for `views` and `cellSize` out of their range, a sheet wider than the device
 *   takes, and an object whose vertices span no sphere of a finite radius above 0; an `Error` for a
 *   renderer that is not initialized; and whatever the renderer throws
 */
export async function bakeImpostor(
  renderer: WebGPURenderer,
  object: Object3D,
  options: BakeImpostorOptions = {},
): Promise<ImpostorSheet> {
  if (!isWebGPURenderer(renderer)) {
    throw new TypeError(`${WHERE}: renderer must be a WebGPURenderer, got ${describeValue(renderer)}`);
  }
  if (!renderer.initialized) throw new Error(`${WHERE}: the renderer is not initialized — await renderer.init() first`);
  if (!isObject3D(object)) throw new TypeError(`${WHERE}: object must be an Object3D, got ${describeValue(object)}`);
  if (!isRecord(options as unknown)) {
    throw new TypeError(`${WHERE}: the options must be an object, {views?, cellSize?}, got ${describeValue(options)}`);
  }
  const {views = 12, cellSize = 128} = options;
  if (!Number.isInteger(views) || views < 4 || views > 24) {
    throw new RangeError(`${WHERE}: views must be a whole number from 4 to 24, got ${describeValue(views)}`);
  }
  if (!isPowerOf2(cellSize) || cellSize < 32 || cellSize > 512) {
    throw new RangeError(`${WHERE}: cellSize must be a power of 2 from 32 to 512, got ${describeValue(cellSize)}`);
  }
  const size = views * cellSize;
  const limit = readMaxTextureSize(renderer);
  if (limit !== undefined && size > limit) {
    throw new RangeError(
      `${WHERE}: a sheet of ${views} × ${views} pictures of ${cellSize} texels is ${size} texels wide, and the device takes ${limit} — lower views or cellSize`,
    );
  }

  const meshes: PlacedMesh[] = [];
  if (object.visible) collectMeshes(object, new Matrix4(), meshes);
  if (meshes.length === 0) throw new TypeError(`${WHERE}: object holds no visible mesh`);
  const {center, radius} = boundingSphereOf(meshes);

  const target = new RenderTarget(size, size, {
    count: 2,
    depthBuffer: false,
    generateMipmaps: true,
    minFilter: LinearMipmapLinearFilter,
  });
  target.texture.colorSpace = SRGBColorSpace;
  try {
    fillSheet(renderer, layOut(meshes, views, center, radius), views, target);
    // the second texture, the surface: its coverage and depth say where the content stands
    const pixels = (await renderer.readRenderTargetPixelsAsync(target, 0, 0, size, size, 1)) as Uint8Array;
    // WebGL 2 reads a target back from the bottom row up, WebGPU from the top row down
    const bottomUp = (renderer.backend as {isWebGLBackend?: boolean}).isWebGLBackend === true;
    const hulls = cutImpostorHulls(bottomUp ? turnRowsAround(pixels, size) : pixels, views, cellSize);
    return new ImpostorSheet({target, hull: hullTextureOf(hulls), views, cellSize, center, radius});
  } catch (error) {
    target.dispose();
    throw error;
  }
}
