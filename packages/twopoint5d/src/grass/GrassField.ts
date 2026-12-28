import {float, mix, vec2, vec3} from 'three/tsl';
import {
  Box3,
  Color,
  DataTexture,
  DoubleSide,
  Frustum,
  type InstancedBufferGeometry,
  LinearFilter,
  LinearMipmapLinearFilter,
  Matrix4,
  Mesh,
  MeshBasicNodeMaterial,
  type Node,
  Object3D,
  type PerspectiveCamera,
  RepeatWrapping,
  RGFormat,
  UnsignedByteType,
  Vector3,
  Vector4,
} from 'three/webgpu';
import {GroundTracks} from '../ground-tracks/GroundTracks.js';
import type {WindRange} from '../sprites/features/windAt.js';
import {assertAnswersNode} from '../utils/assertAnswersNode.js';
import {assertFinite} from '../utils/assertFinite.js';
import {assertFiniteAtLeast} from '../utils/assertFiniteAtLeast.js';
import {assertPositiveFinite} from '../utils/assertPositiveFinite.js';
import {describeThreeValue} from '../utils/describeThreeValue.js';
import {describeValue} from '../utils/describeValue.js';
import {isFiniteNumber} from '../utils/isFiniteNumber.js';
import {isRecord} from '../utils/isRecord.js';
import {GUST_TEXELS, gustNoise} from '../wind/gustNoise.js';
import {Wind, WindInternals} from '../wind/Wind.js';
import {EAR_LENGTH, type PatchBlades, patchBlades, patchGeometry} from './grassBlades.js';
import {type GrassLook, type ReadGrassLook, readGrassLook, SUMMER_DAY} from './grassLook.js';
import {type GrassGraph, type GrassUniforms, glowOf, grassBlade, grassUniforms, type N, turf} from './grassNodes.js';
import {bladesOf, bladesPerCell, CELL, type GrassRing, grassRings, shareAt} from './grassRings.js';

const NEW = 'new GrassField()';
const UPDATE = 'GrassField#update()';
const TURF_NODE = 'GrassField#turfNode()';
const TURF_GLOW_NODE = 'GrassField#turfGlowNode()';

const MAX_BLADES = 1_000_000;

/** How far a blade may reach beyond its root, in blade heights: the tallest with a seed head, blown over. */
const OVERHANG = 1.9;

/** Half the picture a camera of 50° sees at a distance of 1: a longer lens brings the grass nearer. */
const PLAIN_LENS = Math.tan((25 * Math.PI) / 180);

/** What a {@link GrassField} asks of the ground it grows on: a `Terrain`, or two functions of a page. */
export interface GrassGround {
  /** The height of the ground at `(x, z)`: which patches are in sight and how far they lie away. */
  height(x: number, z: number): number;
  /** The same height as a TSL node, read once a vertex. */
  heightNode(xz: Node<'vec2'>): Node<'float'>;
  /** The normal of the ground, of length 1; worked out from two more reads of `heightNode` without it. */
  normalNode?(xz: Node<'vec2'>): Node<'vec3'>;
}

/** A rectangle on the ground: its middle and its sides along x and z. */
export interface GrassArea {
  readonly x: number;
  readonly z: number;
  /** The side along x. */
  readonly width: number;
  /** The side along z. */
  readonly depth: number;
}

export interface GrassFieldOptions extends Partial<GrassLook> {
  /**
   * The height of a full-grown blade in units of the scene, 1 by default; some stand a little higher, some lower. Every
   * other length of the options counts in blade heights, so this one number fits the field to a lawn, a corn field or a
   * scene in pixels.
   */
  readonly bladeHeight?: number;
  /** The width of a blade at the feet of the camera, in blade heights; 0.021 by default. */
  readonly bladeWidth?: number;
  /** How many blades grow on a square of one blade height at the feet of the camera; 420 by default. */
  readonly density?: number;
  /** How far from the camera blades grow, in blade heights; 300 by default. Beyond it the ground carries {@link GrassField.turfNode}. */
  readonly reach?: number;
  /** How far a blade goes over by itself, in radians from its root to its tip: 0 a rod, 0.33 by default, 0.8 withered. */
  readonly lean?: number;
  /**
   * How far the wind bends a blade at the crest of a gust, in a breeze and in a storm, in radians from its root to its
   * tip; `[0.85, 2]` by default. Nothing goes over farther than 1.75, where the tip hangs down.
   */
  readonly bend?: WindRange;
  /** The rectangle the grass keeps to: a roof garden, a verge, a pitch. Without one it grows wherever the camera goes. */
  readonly area?: GrassArea;
  /** What the grass grows on: a height for level ground, 0 by default, or an object such as a `Terrain`. */
  readonly ground?: number | GrassGround;
  /** How high it grows at a place, from 0, nothing, to 1, full: roads, clearings, tufts. 1 everywhere by default. */
  readonly height?: (xz: Node<'vec2'>) => Node<'float'>;
  /**
   * The colour before any light, at a place and at a height on the blade, `up` from 0 at its root to 1 at its tip. A
   * green by default. The dark between the roots, tufts of their own tone and the light come on top.
   */
  readonly color?: (xz: Node<'vec2'>, up: Node<'float'>) => Node<'vec3'>;
  /** The share of the blades that carry a seed head at a place, 0 to 1; none by default. */
  readonly ears?: (xz: Node<'vec2'>) => Node<'float'>;
  /**
   * How much of its stalk a seed head takes, above 0 to 1: 0.2 by default, a short, thick ear of wheat; 0.5 a slender
   * panicle, as meadow grass has it; 0.8 a dry blade among green ones. The longer, the slimmer.
   */
  readonly earLength?: number;
  /** The wind that bends the blades and runs over them as light. Without one they stand still. It stays the caller's. */
  readonly wind?: Wind;
  /** The tracks the blades bend away from and lie down in. They stay the caller's. */
  readonly tracks?: GroundTracks;
  /** How much of the sun reaches the ground at a place, 0 to 1: the shadows that lie on it. All of it by default. */
  readonly sunAt?: (xz: Node<'vec2'>) => Node<'float'>;
  /**
   * How a colour is lit, `sunlit` 1 in the sun to 0 in the shade; for a page with a palette or a cel shader of its own, or
   * for grass that glows. By default the colour times a mix of `shade` and `sunColor`.
   */
  readonly light?: (color: Node<'vec3'>, sunlit: Node<'float'>, position: Node<'vec3'>) => Node<'vec3'>;
  /** The last word on the colour of a blade, for a haze of one's own; with it the fog of the scene leaves the grass alone. */
  readonly finish?: (color: Node<'vec3'>, position: Node<'vec3'>) => Node<'vec3'>;
}

/** The patches of one size: the blades they share and a mesh for each in sight. */
interface Ring extends GrassRing {
  /** The side of a patch in units. */
  readonly side: number;
  readonly blades: PatchBlades;
  readonly patches: Mesh<InstancedBufferGeometry, MeshBasicNodeMaterial>[];
  used: number;
}

const frustum = new Frustum();
const viewProjection = new Matrix4();
const box = new Box3();

/**
 * A meadow of single blades around the camera, that bends in the wind and never ends: grass to walk through, to race
 * past and to fly over, on level ground and on hills. The blades thin out with the distance and widen as they do, each
 * growing out of the ground, so none pops up; {@link turfNode} gives the ground their colour, so there is no rim.
 *
 * ```ts
 * const wind = new Wind({strength: 0.4});
 * const grass = new GrassField({wind, color: (xz, up) => mix(color('#3d7a4a'), color('#a8b84a'), up)});
 * grass.setSun(towardsSun);
 * scene.add(grass);
 *
 * const ground = new Mesh(plane, new MeshBasicNodeMaterial());
 * ground.material.colorNode = grass.turfNode(positionWorld);
 *
 * // in every frame, before the draw
 * wind.update(deltaTime);
 * grass.update(camera);
 * ```
 *
 * What grows where is told by functions from a place to a TSL node: `height`, `color`, `ears`, `sunAt`. They run for
 * every vertex of the blades, so keep them to a few reads. The blades themselves lie on the GPU for good; a frame hands
 * over which patches are in sight.
 *
 * The field stands in the world, y up, wherever in the scene graph it hangs: a transform on it or on its parents does not
 * move it. It takes no lights of the scene, casts no shadow and is hit by no ray.
 *
 * It owns its geometries, its material and a texture. The ground, the wind and the tracks stay the caller's.
 */
export class GrassField extends Object3D {
  override readonly type = 'GrassField';

  readonly #uniforms: GrassUniforms = grassUniforms();
  readonly #graph: GrassGraph;
  readonly #bladeHeight: number;
  readonly #reach: number;
  readonly #ground: number | GrassGround;
  readonly #area: Box3 | undefined;
  /** The blades of a cell where the grass stands thickest. */
  readonly #full: number;
  readonly #rings: readonly Ring[];
  readonly #material: MeshBasicNodeMaterial;
  readonly #noise: DataTexture;
  readonly #eye = new Vector3();
  readonly #turf = new WeakMap<Node<'vec3'>, N>();
  #quality = 1;
  #bladeCount = 0;
  #disposed = false;

  /**
   * @throws a `TypeError` for options that are no object, a `ground` that is no number and has no `height()` and
   *   `heightNode()`, a function that is none or answers no node, a `wind` or `tracks` that is none, a `bend` that is no
   *   pair and a colour that is none; a `RangeError` for a `bladeHeight`, `bladeWidth`, `density` or `reach` that is no
   *   finite number above 0, a `lean`, `bend` or `shine` that is not finite or below 0, an `area` with a middle that is not
   *   finite or a side that is not above 0, and a `density` and `reach` that take more than a million blades; an `Error`
   *   for a `wind` or `tracks` that are disposed
   */
  constructor(options: GrassFieldOptions = {}) {
    super();
    if (!isRecord(options as unknown)) {
      throw new TypeError(`${NEW}: the options must be an object, got ${describeValue(options)}`);
    }
    const {bladeHeight = 1, bladeWidth = 0.021, density = 420, reach = 300, lean = 0.33, bend = [0.85, 2]} = options;
    const {ground = 0, height, color, ears, earLength = EAR_LENGTH, wind, tracks, sunAt, light, finish} = options;
    assertPositiveFinite(bladeHeight, NEW, 'bladeHeight');
    assertPositiveFinite(bladeWidth, NEW, 'bladeWidth');
    assertPositiveFinite(density, NEW, 'density');
    assertPositiveFinite(reach, NEW, 'reach');
    assertFiniteAtLeast(lean, NEW, 'lean', 0);
    if (!Array.isArray(bend) || bend.length !== 2) {
      throw new TypeError(`${NEW}: bend must be a pair [breeze, storm] of numbers, got ${describeValue(bend)}`);
    }
    assertFiniteAtLeast(bend[0], NEW, 'bend[0]', 0);
    assertFiniteAtLeast(bend[1], NEW, 'bend[1]', 0);
    if (!isFiniteNumber(earLength) || earLength <= 0 || earLength > 1) {
      throw new RangeError(`${NEW}: earLength must be a finite number above 0 up to 1, got ${describeValue(earLength)}`);
    }
    this.#area = options.area === undefined ? undefined : readArea(options.area);
    const xz = vec2(0);
    const place = vec3(0);
    checkGround(ground, xz);
    assertAnswersNode(height, NEW, 'height', xz);
    assertAnswersNode(color, NEW, 'color', xz, float(1));
    assertAnswersNode(ears, NEW, 'ears', xz);
    assertAnswersNode(sunAt, NEW, 'sunAt', xz);
    assertAnswersNode(light, NEW, 'light', place, float(1), place);
    assertAnswersNode(finish, NEW, 'finish', place, place);
    if (wind !== undefined) {
      if (!(wind instanceof Wind)) throw new TypeError(`${NEW}: wind must be a Wind, got ${describeValue(wind)}`);
      if (WindInternals.isDisposed(wind)) throw new Error(`${NEW}: the wind is disposed`);
    }
    if (tracks !== undefined) {
      if (!(tracks instanceof GroundTracks)) {
        throw new TypeError(`${NEW}: tracks must be a GroundTracks, got ${describeValue(tracks)}`);
      }
      if (tracks.isDisposed) throw new Error(`${NEW}: the tracks are disposed`);
    }
    const look = readGrassLook(options, NEW);
    const rings = grassRings(reach, density, ears !== undefined);
    const blades = bladesOf(rings);
    if (blades > MAX_BLADES) {
      throw new RangeError(
        `${NEW}: density ${density} over a reach of ${reach} takes ${blades} blades, more than ${MAX_BLADES} — lower one of the two`,
      );
    }

    this.#applyLook(readGrassLook(SUMMER_DAY, NEW));
    this.#applyLook(look);
    this.#bladeHeight = bladeHeight;
    this.#reach = reach;
    this.#ground = ground;
    this.#full = bladesPerCell(density);
    this.#rings = rings.map((ring) => ({
      ...ring,
      side: ring.cells * CELL * bladeHeight,
      blades: patchBlades(ring, this.#full, earLength),
      patches: [],
      used: 0,
    }));

    // what tells one tuft from the next: the noise of the winds, which the page has in memory once
    this.#noise = new DataTexture(gustNoise(), GUST_TEXELS, GUST_TEXELS, RGFormat, UnsignedByteType);
    this.#noise.name = 'twopoint5d.GrassField.tufts';
    this.#noise.wrapS = this.#noise.wrapT = RepeatWrapping;
    this.#noise.magFilter = LinearFilter;
    this.#noise.minFilter = LinearMipmapLinearFilter;
    this.#noise.generateMipmaps = true;
    this.#noise.needsUpdate = true;

    const green = new Color('#5a9642');
    this.#graph = {
      uniforms: this.#uniforms,
      noise: this.#noise,
      bladeHeight,
      bladeWidth,
      reach,
      lean,
      bend,
      area: this.#area && new Vector4(this.#area.min.x, this.#area.min.z, this.#area.max.x, this.#area.max.z),
      groundHeight: typeof ground === 'number' ? () => float(ground) : (at) => ground.heightNode(at),
      groundNormal:
        typeof ground === 'number'
          ? () => vec3(0, 1, 0)
          : typeof ground.normalNode === 'function'
            ? (at) => ground.normalNode!(at)
            : undefined,
      height: height as GrassGraph['height'],
      color: (color as GrassGraph['color'] | undefined) ?? (() => vec3(green.r, green.g, green.b)),
      ears: ears as GrassGraph['ears'],
      earLength,
      wind,
      tracks,
      sunAt: sunAt as GrassGraph['sunAt'],
      light: light as GrassGraph['light'],
      finish: finish as GrassGraph['finish'],
    };
    this.#material = new MeshBasicNodeMaterial({side: DoubleSide, fog: finish === undefined});
    this.#material.name = 'GrassField';
    const {position, tone} = grassBlade(this.#graph);
    const glow = glowOf(tone);
    this.#material.positionNode = position;
    this.#material.colorNode = tone.sub(glow);
    // three reads the emission of every node material; its types name it on the lit ones alone
    (this.#material as {emissiveNode?: N}).emissiveNode = glow;
  }

  /**
   * How thick the grass stands, above 0 up to 1, its default: the control for slower machines. The fewer the blades the
   * wider they are, so the meadow stays closed. Written at any time; a value that changes in small steps from frame to
   * frame lets the blades grow and shrink, a jump exchanges them at once.
   *
   * @throws a `RangeError` for a value that is no number above 0 up to 1; the quality stays as it was
   */
  get quality(): number {
    return this.#quality;
  }

  set quality(quality: number) {
    if (typeof quality !== 'number' || !(quality > 0 && quality <= 1)) {
      throw new RangeError(`GrassField: quality must be a finite number above 0 and of 1 or less, got ${describeValue(quality)}`);
    }
    this.#quality = quality;
    this.#uniforms.quality.value = quality;
  }

  /** How many blades the last {@link update} handed to the GPU. */
  get bladeCount(): number {
    return this.#bladeCount;
  }

  /**
   * Changes the light on the grass while it stands in the scene — a dusk, a storm —, without a new shader. What is left
   * out stays as it is.
   *
   * @throws as the constructor does for the same options; the look stays as it was
   */
  setLook(look: Partial<GrassLook>): void {
    if (!isRecord(look as unknown)) {
      throw new TypeError(`GrassField#setLook(): the look must be an object, got ${describeValue(look)}`);
    }
    this.#applyLook(readGrassLook(look, 'GrassField#setLook()'));
  }

  /**
   * Where the sun stands, as a vector towards it. Below the horizon it leaves the grass in the shade. By default
   * `normalize(−0.4, 1, −0.3)`, the light of `GroundShadowMap`. Level ground takes all of its light from about 38° above
   * the horizon on, half of it at 19°: under a lower sun the field lies mostly in its `shade`.
   *
   * @throws a `TypeError` for what is no three.js `Vector3`; a `RangeError` for one that holds a number that is not finite
   *   or has a length of 0. The sun stays as it was
   */
  setSun(towardsSun: Vector3): void {
    if ((towardsSun as {isVector3?: unknown} | null | undefined)?.isVector3 !== true) {
      throw new TypeError(`GrassField#setSun(): towardsSun must be a three.js Vector3, got ${describeValue(towardsSun)}`);
    }
    const length = towardsSun.length();
    if (!(length > 0 && Number.isFinite(length))) {
      throw new RangeError(
        `GrassField#setSun(): towardsSun must hold finite numbers and have a length above 0, got ${describeValue(towardsSun.toArray())}`,
      );
    }
    this.#uniforms.sun.value.copy(towardsSun).divideScalar(length);
  }

  /**
   * Lays the grass out around the camera: which patches are in sight and how many blades each draws. Call it once per
   * frame, after the camera has moved and before the draw; for a second view of the scene, once more with its camera
   * before that is drawn. Nothing is uploaded and, once the patches stand, nothing allocated. Once disposed it does nothing.
   *
   * @throws a `TypeError` for a camera that is no `PerspectiveCamera`
   */
  update(camera: PerspectiveCamera): void {
    if ((camera as {isPerspectiveCamera?: unknown} | null | undefined)?.isPerspectiveCamera !== true) {
      throw new TypeError(
        `${UPDATE}: the camera must be a three.js PerspectiveCamera, got ${describeThreeValue(camera, 'isObject3D')}`,
      );
    }
    if (this.#disposed) return;
    camera.updateWorldMatrix(true, false);
    this.#eye.setFromMatrixPosition(camera.matrixWorld);
    viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(viewProjection, camera.coordinateSystem, camera.reversedDepth);
    this.#uniforms.lens.value = Math.min(1, 1 / (Math.abs(camera.projectionMatrix.elements[5]!) * PLAIN_LENS));

    const rings = this.#rings;
    for (let i = 0; i < rings.length; i++) rings[i]!.used = 0;
    this.#bladeCount = 0;
    const last = rings.length - 1;
    const {side} = rings[last]!;
    const {x, z} = this.#eye;
    const reach = this.#reach * this.#bladeHeight;
    const right = Math.floor((x + reach) / side);
    const bottom = Math.floor((z + reach) / side);
    for (let row = Math.floor((z - reach) / side); row <= bottom; row++) {
      for (let column = Math.floor((x - reach) / side); column <= right; column++) this.#layOut(last, column, row);
    }
    for (let i = 0; i < rings.length; i++) {
      const {patches, used} = rings[i]!;
      for (let j = used; j < patches.length; j++) patches[j]!.visible = false;
    }
  }

  /**
   * The colour of the ground under the grass and beyond the last blade: dark soil between near blades, the meadow itself,
   * with its gusts, where they thin out. It is lit already, so it belongs into the `colorNode` of a material without lights,
   * `MeshBasicNodeMaterial`. The `finish` of the field is not in it: the page applies its own to the whole ground, or
   * leaves both to the fog of the scene.
   *
   * It reads the functions of the field once a pixel. Take it out of the material before {@link dispose}.
   *
   * @param position a point of the ground in the world, as a rule `positionWorld`
   * @param bare the lit colour of the ground where no grass grows: where `height` answers 0, and beyond the `area`.
   *   Without it the answer is grass everywhere, and the page mixes its own ground in
   * @throws a `TypeError` for what is no TSL node; an `Error` once disposed
   */
  turfNode(position: Node<'vec3'>, bare?: Node<'vec3'> | Node<'color'>): Node<'vec3'> {
    const ground = this.#turfAt(position, TURF_NODE);
    if (bare === undefined) return ground.xyz;
    if (!isNode(bare)) {
      throw new TypeError(`${TURF_NODE}: bare must be a TSL node, got ${describeThreeValue(bare, 'isNode')}`);
    }
    return mix(bare as Node<'vec3'>, ground.xyz, ground.w) as Node<'vec3'>;
  }

  /**
   * The part of {@link turfNode} that is brighter than white, for the `emissiveNode` of the ground: with it a field that
   * glows under a bloom of what the materials emit glows on beyond its last blade. Take it off the colour, or it counts
   * twice. It is 0 where no grass grows.
   *
   * ```ts
   * const glow = grass.turfGlowNode(positionWorld);
   * soil.colorNode = grass.turfNode(positionWorld).sub(glow);
   * soil.emissiveNode = glow;
   * ```
   *
   * @param position a point of the ground in the world, as a rule `positionWorld`
   * @throws a `TypeError` for what is no TSL node; an `Error` once disposed
   */
  turfGlowNode(position: Node<'vec3'>): Node<'vec3'> {
    const ground = this.#turfAt(position, TURF_GLOW_NODE);
    return glowOf(ground.xyz).mul(ground.w);
  }

  /** Releases the geometries, the material and the texture and leaves the scene. A second call does nothing. */
  override dispose(): void {
    if (this.#disposed) return;
    this.#disposed = true;
    super.dispose();
    this.removeFromParent();
    this.clear();
    for (const {patches} of this.#rings) {
      for (const {geometry} of patches) geometry.dispose();
      patches.length = 0;
    }
    this.#material.dispose();
    this.#noise.dispose();
    this.#bladeCount = 0;
  }

  #applyLook({sunColor, shade, earColor, shine}: ReadGrassLook): void {
    const u = this.#uniforms;
    if (sunColor !== undefined) u.sunColor.value.copy(sunColor);
    if (shade !== undefined) u.shade.value.copy(shade);
    if (earColor !== undefined) u.earColor.value.copy(earColor);
    if (shine !== undefined) u.shine.value = shine;
  }

  /** The turf at a point, one node for its colour and its glow, so that a material which reads both works it out once. */
  #turfAt(position: Node<'vec3'>, subject: string): N {
    if (this.#disposed) throw new Error(`${subject}: the field is disposed`);
    if (!isNode(position)) {
      throw new TypeError(`${subject}: position must be a TSL node, got ${describeThreeValue(position, 'isNode')}`);
    }
    let node = this.#turf.get(position);
    if (node === undefined) this.#turf.set(position, (node = turf(this.#graph, position)));
    return node;
  }

  /** Draws the patch at `(column, row)` of a ring if it is in sight, or, where it lies too near for the ring or mostly outside the area, the nine patches of the finer ring it consists of. */
  #layOut(index: number, column: number, row: number): void {
    const ring = this.#rings[index]!;
    const {side} = ring;
    const height = this.#bladeHeight;
    const {x: eyeX, y: eyeY, z: eyeZ} = this.#eye;
    const {min, max} = box;
    min.x = column * side;
    max.x = min.x + side;
    min.z = row * side;
    max.z = min.z + side;
    const beside = Math.max(min.x - eyeX, eyeX - max.x, 0);
    const ahead = Math.max(min.z - eyeZ, eyeZ - max.z, 0);
    const reach = this.#reach * height;
    if (beside * beside + ahead * ahead >= reach * reach) return;
    const area = this.#area;
    let split = false;
    if (area !== undefined) {
      const wide = Math.min(max.x, area.max.x) - Math.max(min.x, area.min.x);
      const deep = Math.min(max.z, area.max.z) - Math.max(min.z, area.min.z);
      if (wide <= 0 || deep <= 0) return;
      // the blades beside a small bed would cost their vertices for nothing
      split = wide * deep < (side * side) / 4;
    }

    this.#measureGround();
    const above = Math.max(min.y - eyeY, eyeY - max.y, 0);
    // the nearest a root of the patch may lie: the shader thins no blade out later than this
    const away = Math.sqrt(beside * beside + above * above + ahead * ahead) / height;
    if (away >= this.#reach) return;
    const y = (min.y + max.y) / 2;
    const near = away * this.#uniforms.lens.value;

    const over = OVERHANG * height;
    min.x -= over;
    min.y -= over;
    min.z -= over;
    max.x += over;
    max.y += over;
    max.z += over;
    if (!frustum.intersectsBox(box)) return;

    if (near < ring.from || (split && index > 0)) {
      for (let i = 0; i < 9; i++) this.#layOut(index - 1, column * 3 + (i % 3), row * 3 + ((i / 3) | 0));
      return;
    }
    const ranks = Math.min(ring.ranks, Math.ceil(this.#full * shareAt(near) * this.#quality));
    const count = ranks * ring.cells * ring.cells;
    const patch = (ring.patches[ring.used++] ??= this.#makePatch(ring));
    patch.geometry.instanceCount = count;
    patch.visible = true;
    patch.layers.mask = this.layers.mask;
    patch.matrixWorld.makeTranslation((column + 0.5) * side, y, (row + 0.5) * side);
    this.#bladeCount += count;
  }

  /** Writes how low and how high the ground lies in the patch that `box` spans into the box. */
  #measureGround(): void {
    const ground = this.#ground;
    const {min, max} = box;
    if (typeof ground === 'number') {
      min.y = max.y = ground;
      return;
    }
    let low = Number.POSITIVE_INFINITY;
    let high = Number.NEGATIVE_INFINITY;
    for (let i = 0; i < 9; i++) {
      const y = ground.height(min.x + ((max.x - min.x) * (i % 3)) / 2, min.z + ((max.z - min.z) * ((i / 3) | 0)) / 2);
      if (y < low) low = y;
      if (y > high) high = y;
    }
    // between the nine places it may go on by as much again
    const beyond = (high - low) / 2;
    min.y = low - beyond;
    max.y = high + beyond;
  }

  #makePatch({blades}: Ring): Mesh<InstancedBufferGeometry, MeshBasicNodeMaterial> {
    const patch = new Mesh(patchGeometry(blades), this.#material);
    // update() tells whether it is in sight, and where it lies
    patch.frustumCulled = false;
    patch.matrixAutoUpdate = patch.matrixWorldAutoUpdate = false;
    patch.raycast = () => {};
    this.add(patch);
    return patch;
  }
}

const isNode = (value: unknown): boolean => (value as {isNode?: unknown} | null | undefined)?.isNode === true;

function checkGround(ground: unknown, xz: Node<'vec2'>): void {
  if (typeof ground === 'number') {
    assertFinite(ground, NEW, 'ground');
    return;
  }
  const {height, heightNode, normalNode} = (ground ?? {}) as Partial<Record<keyof GrassGround, unknown>>;
  if (typeof height !== 'function' || typeof heightNode !== 'function') {
    throw new TypeError(
      `${NEW}: ground must be a height or an object with height(x, z) and heightNode(xz), such as a Terrain, got ${describeValue(ground)}`,
    );
  }
  assertAnswersNode(heightNode.bind(ground), NEW, 'ground.heightNode', xz);
  assertAnswersNode(normalNode === undefined ? undefined : bound(normalNode, ground), NEW, 'ground.normalNode', xz);
}

const bound = (method: unknown, of: unknown): unknown => (typeof method === 'function' ? method.bind(of) : method);

function readArea(area: unknown): Box3 {
  if (!isRecord(area)) throw new TypeError(`${NEW}: area must be an object {x, z, width, depth}, got ${describeValue(area)}`);
  const x = assertFinite(area['x'], NEW, 'area.x');
  const z = assertFinite(area['z'], NEW, 'area.z');
  const width = assertPositiveFinite(area['width'], NEW, 'area.width');
  const depth = assertPositiveFinite(area['depth'], NEW, 'area.depth');
  return new Box3(new Vector3(x - width / 2, 0, z - depth / 2), new Vector3(x + width / 2, 0, z + depth / 2));
}
