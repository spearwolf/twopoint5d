import {
  defineMeshKind,
  defineSprite,
  Dissolve,
  FeatureMeshes,
  FeatureSprites,
  FeatureSpritesMaterial,
  gridBase,
  ImpostorColor,
  ImpostorHull,
  ImpostorPlacement,
  ImpostorScale,
  type ImpostorSheet,
  ImpostorSurface,
  ImpostorView,
  impostorLight,
  InstancePosition,
  InstanceScale,
  type MeshInstanceOf,
  type MeshKindApiOf,
  type SpriteKindApiOf,
  type SpriteOf,
  Visible,
  wave,
  Yaw,
} from '@spearwolf/twopoint5d';
import {
  cameraWorldMatrix,
  cos,
  equirectUV,
  float,
  fog,
  mul,
  normalize,
  normalWorld,
  positionLocal,
  positionView,
  positionWorld,
  rangeFogFactor,
  sin,
  texture,
  uniform,
  vec3,
  vec4,
  vertexColor,
} from 'three/tsl';
import {
  BackSide,
  type BufferAttribute,
  type BufferGeometry,
  Color,
  Group,
  type Material,
  Matrix4,
  Mesh,
  MeshBasicNodeMaterial,
  type Node,
  type Object3D,
  PlaneGeometry,
  RepeatWrapping,
  type Scene,
  Sphere,
  SphereGeometry,
  SRGBColorSpace,
  type Texture,
  Vector3,
} from 'three/webgpu';
import {NearPalms, type PalmSphere, sphereAround} from '~demos/palm-grove/nearPalms';
import {CHUNK_SIZE, type TreePlace} from './plant';
import {FIR_HEIGHT, WIND_DIRECTION, type Wind} from './wind';
import {woodShade} from './woodShade';

/** the height of each tree in metres, in the order of `TREE_NAMES` (`## gale-wood` in `assets-src/README.md`) */
const TREE_HEIGHTS = [8.7, 5.8, 7.8, FIR_HEIGHT] as const;

/**
 * Whether the trunk of each species, in the order of `TREE_NAMES`, is solid within its outlines up to the
 * top of a folk: the roots of the corkscrew part and leave a gap at its foot that a convex outline fills,
 * and a folk crouching there shows through it.
 */
const SOLID_TRUNKS = [false, true, true, true] as const;

/** the most trees drawn as models at a time */
const MESH_LIMIT = 120;

/** the blue haze of the far hills on the horizon row of `sky.webp`, on average: the colour behind the sky */
export const HAZE = new Color('#475577');

/** the haze begins this far from the camera and hides all from there, in metres of depth */
const HAZE_NEAR = 80;
const HAZE_FAR = 700;
/** the foot of the far hills in `sky.webp`, 1.5° under the horizon, as the height of a unit direction */
const HILLS_FOOT = -0.026;

/** the largest scale of a tree, see `scatterPalms()` */
const LARGEST = 1.2;

/** metres of forest floor per tile of `ground.webp` */
const GROUND_TILE = 6;

/** how long the old forest takes to dissolve out, and the new one to grow in, in seconds */
const LEAVE_SECONDS = 0.8;
const GROW_SECONDS = 1.5;

/** the share of a phase one tree takes to dissolve; the rest is its wait, by its distance to the camera */
const OWN_SHARE = 0.5;

/** the trees this far from the camera and farther wait the longest */
const STAGGER_REACH = 160;

/** cells of the dissolve noise per metre of a model; a sprite takes as many across its quad, which is two radii wide */
const NOISE_PER_METRE = 1.2;

const SWAY = wave({weight: 'height', axis: 'wind'});

/** An impostor tree lit by the light of the wood, swayed by the wind, planted by dissolving, hidden where its model takes over. */
const TreeSprite = defineSprite({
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
    impostorLight({shade: woodShade}),
    SWAY,
    Dissolve,
    Visible,
  ],
});

/** The model of the same tree, swayed and dissolved by the same features as its sprite. */
const TreeMesh = defineMeshKind({features: [InstancePosition, Yaw, InstanceScale, SWAY, Dissolve]});

type TreeSprites = FeatureSprites<SpriteKindApiOf<typeof TreeSprite>>;
type TreeMaterial = FeatureSpritesMaterial<SpriteKindApiOf<typeof TreeSprite>>;
type TreeMeshes = FeatureMeshes<MeshKindApiOf<typeof TreeMesh>>;

/** The outline of a trunk between two heights: a convex polygon as x, z pairs, in order around the trunk. */
interface TrunkBand {
  bottom: number;
  top: number;
  corners: readonly number[];
}

/** The trunk of a tree, for what must not see through it: where it stands, and the outlines of its bark low down. */
export interface Trunk {
  x: number;
  z: number;
  /**
   * The outlines of the bark in the bands of {@link BAND_LEVELS}, from the ground up, the last one up to
   * the top of the trunk: the trunks are twisted, knotted and flared, and their silhouette reaches twice
   * as far out as their mean radius on one side and not on another, and at one height and not at another.
   */
  bands: readonly TrunkBand[];
  /** whether the bark fills its outlines up to the top of a folk, so that a folk can hide behind it */
  solid: boolean;
}

/** the corners of the outline of a {@link TrunkBand} */
const OUTLINE_SIDES = 16;
/**
 * Where the bands of {@link Trunk.bands} part, in metres of the tree's own space: up to the top of the
 * frame of a folk drawn 1.6 times its size, 1.76 m, under the smallest tree, scaled by 0.8 — 2.2 m here —,
 * with a margin; above the last level the last band reaches up the whole trunk.
 */
const BAND_LEVELS = [0, 0.3, 0.6, 0.9, 1.2, 1.5, 1.8, 2.1, 2.4] as const;

/** A tree as the page draws it: as a sprite in its chunk, or as a model near the camera. */
interface Tree {
  readonly place: TreePlace;
  readonly chunk: TreeSprites;
  readonly sprite: SpriteOf<typeof TreeSprite>;
}

/** A dissolve running over the whole forest: out, or in. */
interface Phase {
  readonly leaving: boolean;
  readonly seconds: number;
  /** the time it started at, taken at the first update after it was asked for */
  start?: number;
  /** each tree's dissolve when it started */
  from?: Float32Array;
  /** each tree's wait, by its distance to the camera */
  wait?: Float32Array;
  /** where the camera stood on the ground when it started: the stagger counts the distance from here */
  origin?: {x: number; z: number};
  /** the grow phase a leave cut short: each tree dissolves out from where that one had got to */
  readonly before?: Phase;
}

/** The wait of a plant at `(x, z)` in a started `phase`: the nearer the camera, the sooner it goes. */
const waitIn = ({seconds, origin}: Phase, x: number, z: number): number =>
  (1 - OWN_SHARE) * seconds * Math.min(1, Math.hypot(x - origin!.x, z - origin!.z) / STAGGER_REACH);

/** How far a plant at `(x, z)` with `wait` has got through a started `phase` at `time`, from 0 to 1. */
const progressIn = ({start, seconds}: Phase, wait: number, time: number): number =>
  Math.min(Math.max((time - start! - wait) / (OWN_SHARE * seconds), 0), 1);

/** The dissolve of a plant at `(x, z)` at `time` under `phase`, worked out as the trees of the phase get theirs. */
function dissolveIn(phase: Phase | undefined, x: number, z: number, time: number): number {
  if (phase === undefined) return 0;
  // a grow phase starts from a planting dissolved whole; a leave from where a grow it cut short had got to
  const from = phase.leaving ? (phase.before ? dissolveIn(phase.before, x, z, phase.start ?? time) : 0) : 1;
  if (phase.start === undefined) return from;
  const progress = progressIn(phase, waitIn(phase, x, z), time);
  return phase.leaving ? from + (1 - from) * progress : from * (1 - progress);
}

/** The trees of one planting: the places, the chunks of sprites, which trees are models now, and how far each is dissolved. */
interface Planting {
  readonly places: readonly TreePlace[];
  readonly spheres: readonly PalmSphere[];
  readonly near: NearPalms;
  readonly chunks: TreeSprites[];
  readonly trees: Tree[];
  /** the model instance of each tree drawn as a model now, by its index in `places` */
  readonly instances: Map<number, MeshInstanceOf<typeof TreeMesh>>;
  readonly dissolve: Float32Array;
  phase: Phase | undefined;
}

/** What the flowers, the lanterns and the folk grow in step with: the forest, which dissolves them as it dissolves its trees. */
export interface Growth {
  /** whether nothing dissolves now */
  readonly settled: boolean;
  /** the dissolve of a plant standing at `(x, z)` now */
  dissolveAt(x: number, z: number): number;
}

export interface ForestAssets {
  /** the four trees out of `trees.glb`, in the order of `TREE_NAMES` */
  trees: readonly Object3D[];
  ground: Texture;
  sky: Texture;
}

/** Puts a sprite or a model instance where `place` says: the same position, yaw and scale into both. */
const stand = (
  tree: {setPosition(x: number, y: number, z: number): void; yaw: number; scale: number},
  {x, z, yaw, scale}: TreePlace,
): void => {
  tree.setPosition(x, 0, z);
  tree.yaw = yaw;
  tree.scale = scale;
};

const UP = new Vector3(0, 1, 0);

/**
 * The trunk of a tree in its own space, measured from the vertices of its bark: the axis of the bark
 * below 1.5 m, and the outlines of its bands, the last one up to the highest bark within twice the mean
 * radius of the axis, so that branches reaching out do not make the trunk taller.
 */
function trunkOf(tree: Object3D): Omit<Trunk, 'solid'> {
  tree.updateMatrixWorld(true);
  const toTree = new Matrix4().copy(tree.matrixWorld).invert();
  const points: Vector3[] = [];
  tree.traverse((part) => {
    if (!(part instanceof Mesh) || (part.material as Material).name !== 'bark') return;
    const toLocal = new Matrix4().multiplyMatrices(toTree, part.matrixWorld);
    const position = (part.geometry as BufferGeometry).getAttribute('position') as BufferAttribute;
    for (let i = 0; i < position.count; i++) points.push(new Vector3().fromBufferAttribute(position, i).applyMatrix4(toLocal));
  });
  const low = points.filter(({y}) => y < 1.5);
  if (low.length === 0) return {x: 0, z: 0, bands: []};
  const x = low.reduce((sum, p) => sum + p.x, 0) / low.length;
  const z = low.reduce((sum, p) => sum + p.z, 0) / low.length;
  const radius = low.reduce((sum, p) => sum + Math.hypot(p.x - x, p.z - z), 0) / low.length;
  // a loop, not Math.max(...): a dense bark would pass more arguments than a call takes
  let height = 0;
  for (const p of points) if (Math.hypot(p.x - x, p.z - z) < 2 * radius && p.y > height) height = p.y;
  const bands = BAND_LEVELS.slice(1).map((top, k): TrunkBand => {
    const bottom = BAND_LEVELS[k]!;
    return {
      bottom,
      top,
      corners: outlineOf(
        points.filter(({y}) => y >= bottom && y < top),
        x,
        z,
      ),
    };
  });
  // the last band reaches up the whole trunk, for what looks down at it
  bands[bands.length - 1]!.top = Math.max(height, BAND_LEVELS.at(-1)!);
  return {x, z, bands};
}

/**
 * The convex polygon of {@link OUTLINE_SIDES} corners around `points` that touches them from every one
 * of as many directions, centred on `(x, z)`: the corners are where the lines that touch the points from
 * two neighbouring directions cross. It holds the points, and its silhouette matches theirs from those
 * directions and lies at most 2 % outside it in between.
 */
function outlineOf(points: readonly Vector3[], x: number, z: number): number[] {
  const step = (Math.PI * 2) / OUTLINE_SIDES;
  // how far the points reach from the centre towards each direction
  const reach = Array.from({length: OUTLINE_SIDES}, (_, k) => {
    const nx = Math.cos(k * step);
    const nz = Math.sin(k * step);
    let most = 0.05;
    for (const p of points) most = Math.max(most, (p.x - x) * nx + (p.z - z) * nz);
    return most;
  });
  return reach.flatMap((here, k) => {
    // the crossing of the lines n_k · p = here and n_k+1 · p = next
    const next = reach[(k + 1) % OUTLINE_SIDES]!;
    const [ax, az, bx, bz] = [Math.cos(k * step), Math.sin(k * step), Math.cos((k + 1) * step), Math.sin((k + 1) * step)];
    const det = ax * bz - az * bx;
    return [x + (here * bz - next * az) / det, z + (ax * next - bx * here) / det];
  });
}

/**
 * The forest of the wood: the trees as impostors in chunks of one `FeatureSprites` per species and
 * square, the trees near the camera as models in one `FeatureMeshes` per species, the forest floor, the
 * sky and the haze. Everything is lit by `woodShade` and swayed by one wind. The trees are planted by
 * {@link plant} and {@link replant}, growing in by dissolving; the world stays.
 */
export class Forest implements Growth {
  /** the direction towards the sun, for every model lit by `woodShade` */
  readonly #sun = uniform(new Vector3(0, 1, 0));
  readonly #scene: Scene;
  readonly #group = new Group();
  readonly #nearTrees: TreeMeshes[];
  /** the trunk of each species in its own space */
  readonly #trunks: Omit<Trunk, 'solid'>[];
  readonly #sky: Mesh;
  /** the turn of the sky dome about +Y, which the haze takes to read the sky where the dome shows it */
  readonly #skyTurn = uniform(0);
  readonly #materials: Material[] = [];
  readonly #geometries: BufferGeometry[] = [];
  readonly #dirtyChunks = new Set<TreeSprites>();
  #sheets: readonly ImpostorSheet[] = [];
  /** the material of each species' sprites, built from its sheet */
  #looks: TreeMaterial[] = [];
  #planting: Planting | undefined;
  /** the places to plant once the forest of now has dissolved out */
  #pending: readonly TreePlace[] | undefined;
  #towardsSun = new Vector3(0, 1, 0);
  /** the trunks of the trees drawn as models now, built when the hand-over changes them, not when read */
  #nearTrunks: readonly Trunk[] = [];
  #trunksVersion = 0;
  /** the time of the last update */
  #now = 0;

  constructor(scene: Scene, {trees, ground, sky}: ForestAssets) {
    this.#scene = scene;
    scene.add(this.#group);

    // --- the models near the camera, at most MESH_LIMIT of each species -----------------------------
    this.#trunks = trees.map(trunkOf);
    this.#nearTrees = trees.map((tree, species) => {
      const meshes: TreeMeshes = new FeatureMeshes(TreeMesh, {parts: tree, capacity: MESH_LIMIT});
      // one per part, in the order FeatureMeshes takes its parts in
      const lit: Material[] = [];
      tree.traverseVisible((part) => {
        if (!(part instanceof Mesh)) return;
        const source = part.material as Material & {map: Texture};
        lit.push(this.#lit(source, source.map));
      });
      meshes.setMaterials(lit);
      // the top of each tree sways by the full amplitude of the wind and no part of it farther
      meshes.setUniform('waveHeight', TREE_HEIGHTS[species]!);
      meshes.setUniform('dissolveScale', NOISE_PER_METRE);
      meshes.setUniform('windDirection', ...WIND_DIRECTION);
      // the page gives each part a sphere around the near trees in #handOver(); nothing is drawn before
      for (const mesh of meshes.meshes) mesh.frustumCulled = true;
      this.#group.add(meshes);
      return meshes;
    });

    // --- the world: ground, sky, haze ---------------------------------------------------------------
    ground.colorSpace = SRGBColorSpace;
    ground.wrapS = ground.wrapT = RepeatWrapping;
    ground.anisotropy = 16;
    const floor = this.#own(new MeshBasicNodeMaterial());
    const earth = texture(ground, mul(positionWorld.xz, 1 / GROUND_TILE)).rgb as unknown as Node<'vec3'>;
    floor.colorNode = vec4(woodShade(earth, vec3(0, 1, 0) as unknown as Node<'vec3'>, this.#sun), 1);
    const plane = new Mesh(this.#ownGeometry(new PlaneGeometry(6000, 6000).rotateX(-Math.PI / 2)), floor);

    sky.colorSpace = SRGBColorSpace;
    const dome = this.#own(new MeshBasicNodeMaterial({side: BackSide, depthWrite: false, fog: false}));
    // the top mip level: the sky is magnified on any screen, and the level of the derivatives would pick the
    // smallest one along the seam where the longitude of equirectUV() wraps round, a line down the sky
    dome.colorNode = texture(sky, equirectUV(normalize(positionLocal))).level(float(0));
    this.#sky = new Mesh(this.#ownGeometry(new SphereGeometry(1500, 64, 32)), dome);
    this.#sky.renderOrder = -1;

    this.#group.add(plane, this.#sky);
    // The haze is the sky behind what it hides, read in the direction from the camera, and no lower than
    // the foot of the far hills painted just under the horizon: the floor beyond the wood fades into the
    // hills and their foot, the crowns against the sky into the sky, with no band of a haze of another
    // colour between the end of the floor and the painted horizon. The direction is turned into the space
    // of the dome.
    const view = normalize(cameraWorldMatrix.mul(vec4(positionView, 0)).xyz);
    const towards = normalize(vec3(view.x, view.y.max(HILLS_FOOT), view.z));
    const cosTurn = cos(this.#skyTurn);
    const sinTurn = sin(this.#skyTurn);
    const inDome = vec3(
      towards.x.mul(cosTurn).add(towards.z.mul(sinTurn)),
      towards.y,
      towards.z.mul(cosTurn).sub(towards.x.mul(sinTurn)),
    );
    const skyBehind = texture(sky, equirectUV(inDome)).level(float(0)).rgb;
    // three's typings know no fogNode on a scene, which the WebGPU renderer draws with in place of scene.fog
    (scene as Scene & {fogNode: Node | null}).fogNode = fog(skyBehind, rangeFogFactor(HAZE_NEAR, HAZE_FAR));
  }

  /**
   * Plants the trees at `places`, each of the species of its sheet in `sheets` (in the order of
   * `TREE_NAMES`), in place of the trees before, at once; they grow in by dissolving. The sheets stay the
   * caller's and are drawn until the next `plant()` or {@link dispose}.
   */
  plant(places: readonly TreePlace[], sheets: readonly ImpostorSheet[]): void {
    this.#uproot();
    this.#pending = undefined;
    for (const look of this.#looks) look.dispose();
    this.#sheets = sheets;
    this.#looks = sheets.map((sheet, species) => {
      const look = new FeatureSpritesMaterial(TreeSprite, {...sheet.options});
      look.setUniform('waveHeight', TREE_HEIGHTS[species]!);
      // the quad of a sprite is a unit across and covers two radii of the tree: the same grain as on the model
      look.setUniform('dissolveScale', NOISE_PER_METRE * 2 * sheet.radius);
      look.setUniform('windDirection', ...WIND_DIRECTION);
      return look;
    });
    this.#applySun();
    this.#build(places);
  }

  /**
   * Plants the trees at `places` with the sheets of the last {@link plant}: the forest of now dissolves
   * out over 0.8 s, then the new one grows in over 1.5 s, both staggered by the distance to the camera.
   * Asked again before the new one stands, the last places asked for win; a forest that was growing in
   * dissolves out from where it got to.
   */
  replant(places: readonly TreePlace[]): void {
    if (this.#sheets.length === 0) throw new Error('Forest: replant() needs the sheets of a plant() first');
    this.#pending = places;
    const planting = this.#planting;
    const ungrown = planting?.phase !== undefined && !planting.phase.leaving && planting.phase.start === undefined;
    if (planting === undefined || ungrown) {
      // nothing has grown in yet, so there is nothing to dissolve out first
      this.#uproot();
      this.#pending = undefined;
      this.#build(places);
    } else if (!planting.phase?.leaving) {
      planting.phase = {leaving: true, seconds: LEAVE_SECONDS, before: planting.phase};
    }
  }

  /** whether the forest stands whole: no dissolve runs and no planting waits */
  get settled(): boolean {
    return this.#pending === undefined && this.#planting?.phase === undefined;
  }

  /**
   * The dissolve a plant standing at `(x, z)` has now, as if it were a tree of the forest: 0 for a forest
   * that stands whole, 1 for none or one that has not grown in yet, and in between under the same timing
   * and the same stagger by the distance to the camera as the trees. What grows with the trees — the
   * flowers, the lanterns — reads it after each {@link update} and grows in and out with them.
   */
  dissolveAt(x: number, z: number): number {
    const planting = this.#planting;
    return planting === undefined ? 1 : dissolveIn(planting.phase, x, z, this.#now);
  }

  /** the places of the trees planted now */
  get places(): readonly TreePlace[] {
    return this.#planting?.places ?? [];
  }

  /** how many trees are drawn as models now */
  get meshCount(): number {
    return this.#planting?.near.near.size ?? 0;
  }

  /** the trunks of the trees drawn as models now, where they stand */
  get trunks(): readonly Trunk[] {
    return this.#nearTrunks;
  }

  /**
   * Counts up each time {@link trunks} changes — a hand-over, a planting, an uproot —, so that a reader
   * every frame moves what follows the trunks only when this differs from the count it saw last.
   */
  get trunksVersion(): number {
    return this.#trunksVersion;
  }

  /** Builds {@link trunks} anew from the near trees of `planting`, none for no planting. */
  #placeTrunks(planting: Planting | undefined): void {
    const axis = new Vector3();
    this.#nearTrunks = [...(planting?.near.near ?? [])].map((index) => {
      const {x, z, yaw, scale, species} = planting!.places[index]!;
      const trunk = this.#trunks[species]!;
      const bands = trunk.bands.map(({bottom, top, corners}) => {
        const placed: number[] = [];
        for (let k = 0; k < corners.length; k += 2) {
          axis
            .set(corners[k]!, 0, corners[k + 1]!)
            .applyAxisAngle(UP, yaw)
            .multiplyScalar(scale);
          placed.push(x + axis.x, z + axis.z);
        }
        return {bottom: bottom * scale, top: top * scale, corners: placed};
      });
      axis.set(trunk.x, 0, trunk.z).applyAxisAngle(UP, yaw).multiplyScalar(scale);
      return {x: x + axis.x, z: z + axis.z, bands, solid: SOLID_TRUNKS[species]};
    });
    this.#trunksVersion++;
  }

  /**
   * Puts the sun at `elevation` above the horizon and `azimuth` from +x towards +z, both in radians: the
   * light of the sprites, the models and the ground, and the glow of the sky.
   */
  setSun(elevation: number, azimuth: number): void {
    this.#towardsSun.set(Math.cos(azimuth) * Math.cos(elevation), Math.sin(elevation), Math.sin(azimuth) * Math.cos(elevation));
    this.#sun.value.copy(this.#towardsSun);
    this.#applySun();
    // the glow of sky.webp lies towards +x of the dome
    this.#sky.rotation.y = -azimuth;
    this.#skyTurn.value = azimuth;
  }

  /** the direction towards the sun of the last {@link setSun}, for what the forest does not draw itself */
  get towardsSun(): Readonly<Vector3> {
    return this.#towardsSun;
  }

  #applySun(): void {
    const {x, y, z} = this.#towardsSun;
    for (const look of this.#looks) look.setUniform('impostorSun', x, y, z, 0);
  }

  /**
   * Sways the trees in `wind`, hands the trees nearer than `reach` radii to the camera over to the models
   * — none for a reach of 0 — and moves the dissolve of a planting on. Called before every frame, `time`
   * in seconds.
   */
  update(camera: Vector3, reach: number, time: number, wind: Wind): void {
    this.#now = time;
    this.#sky.position.copy(camera);
    for (const target of [...this.#looks, ...this.#nearTrees]) {
      target.setUniform('time', time);
      target.setUniform('waveAmplitude', wind.treeAmplitude);
      target.setUniform('waveFrequency', wind.frequency);
      target.setUniform('waveSpeed', wind.speed);
    }

    let planting = this.#planting;
    // taken before the dissolve moves on, so that the frame a phase ends in uploads its last values too
    const animating = planting?.phase !== undefined;
    if (planting?.phase && this.#dissolve(planting, camera, time)) {
      // the old forest is gone: the new one is planted and starts to grow in with the next frame
      this.#uproot();
      const places = this.#pending;
      this.#pending = undefined;
      planting = places === undefined ? undefined : this.#build(places);
    }
    if (planting === undefined) return;

    const handOver = planting.near.update(camera, reach);
    if (handOver) this.#handOver(planting);
    if (animating) {
      for (const chunk of planting.chunks) chunk.update();
    } else {
      for (const chunk of this.#dirtyChunks) chunk.update();
    }
    this.#dirtyChunks.clear();
    if (handOver || animating) for (const meshes of this.#nearTrees) meshes.update();
  }

  /** Moves the dissolve of each tree on and writes it into sprite and model; answers whether a forest dissolving out is gone. */
  #dissolve(planting: Planting, camera: Vector3, time: number): boolean {
    const phase = planting.phase!;
    const {dissolve, places, trees, instances} = planting;
    if (phase.start === undefined) {
      phase.start = time;
      phase.origin = {x: camera.x, z: camera.z};
      phase.from = dissolve.slice();
      phase.wait = Float32Array.from(places, ({x, z}) => waitIn(phase, x, z));
    }
    const elapsed = time - phase.start;
    for (let i = 0; i < dissolve.length; i++) {
      const progress = progressIn(phase, phase.wait![i]!, time);
      const from = phase.from![i]!;
      dissolve[i] = phase.leaving ? from + (1 - from) * progress : from * (1 - progress);
      trees[i]!.sprite.dissolve = dissolve[i]!;
    }
    for (const [index, instance] of instances) instance.dissolve = dissolve[index]!;
    if (elapsed < phase.seconds) return false;
    planting.phase = undefined;
    return phase.leaving;
  }

  /** Builds the chunks of a planting, every tree dissolved, ready to grow in. */
  #build(places: readonly TreePlace[]): Planting {
    const spheres = places.map(({x, z, yaw, scale, species}) => {
      const {center, radius} = this.#sheets[species]!;
      const middle = new Vector3().copy(center).applyAxisAngle(UP, yaw).multiplyScalar(scale);
      return {x: x + middle.x, y: middle.y, z: z + middle.z, radius: radius * scale};
    });
    // kept before anything is built, so that what was built before a throw goes with the next uproot
    const planting: Planting = {
      places,
      spheres,
      near: new NearPalms(spheres, MESH_LIMIT),
      chunks: [],
      trees: [],
      instances: new Map(),
      dissolve: new Float32Array(places.length).fill(1),
      phase: {leaving: false, seconds: GROW_SECONDS},
    };
    this.#planting = planting;

    const squares = new Map<string, TreePlace[]>();
    for (const place of places) {
      const key = `${Math.floor(place.x / CHUNK_SIZE)},${Math.floor(place.z / CHUNK_SIZE)},${place.species}`;
      squares.get(key)?.push(place) ?? squares.set(key, [place]);
    }
    const reach = this.#sheets.map((sheet) => LARGEST * (sheet.center.length() + sheet.radius));
    const treeOf = new Map<TreePlace, Tree>();
    for (const square of squares.values()) {
      const species = square[0]!.species;
      const chunk: TreeSprites = new FeatureSprites(TreeSprite, {
        capacity: square.length,
        material: this.#looks[species]!,
        attributeUsage: {static: ['position']},
      });
      planting.chunks.push(chunk);
      for (const place of square) {
        const sprite = chunk.createSprite()!;
        stand(sprite, place);
        sprite.dissolve = 1;
        treeOf.set(place, {place, chunk, sprite});
      }
      chunk.update();
      // what three.js tests against the view: the feet of the trees and the reach of the largest
      const sphere = new Sphere().setFromPoints(square.map(({x, z}) => new Vector3(x, 0, z)));
      sphere.radius += reach[species]!;
      chunk.geometry!.boundingSphere = sphere;
      chunk.frustumCulled = true;
      this.#group.add(chunk);
    }
    planting.trees.push(...places.map((place) => treeOf.get(place)!));
    return planting;
  }

  /** Takes the trees of now away, their chunks and their model instances. */
  #uproot(): void {
    const planting = this.#planting;
    if (planting === undefined) return;
    this.#planting = undefined;
    this.#dirtyChunks.clear();
    for (const chunk of planting.chunks) {
      chunk.removeFromParent();
      chunk.dispose();
    }
    for (const [index, instance] of planting.instances) this.#nearTrees[planting.places[index]!.species]!.freeInstance(instance);
    planting.instances.clear();
    for (const meshes of this.#nearTrees) meshes.update();
    this.#placeTrunks(undefined);
  }

  #handOver({near, trees, places, spheres, instances, dissolve}: Planting): void {
    for (const index of near.left) {
      this.#nearTrees[places[index]!.species]!.freeInstance(instances.get(index)!);
      instances.delete(index);
      this.#show(trees[index]!, 1);
    }
    for (const index of near.entered) {
      const place = places[index]!;
      // never undefined: NearPalms picks at most MESH_LIMIT trees in all, freed instances went first, and
      // each species holds MESH_LIMIT
      const instance = this.#nearTrees[place.species]!.createInstance()!;
      stand(instance, place);
      instance.dissolve = dissolve[index]!;
      instances.set(index, instance);
      this.#show(trees[index]!, 0);
    }
    this.#nearTrees.forEach((meshes, species) => {
      const indices = [...near.near].filter((index) => places[index]!.species === species);
      const sphere = sphereAround(spheres, indices, new Sphere());
      for (const {geometry} of meshes.meshes) (geometry.boundingSphere ??= new Sphere()).copy(sphere);
    });
    this.#placeTrunks(this.#planting);
  }

  #show({chunk, sprite}: Tree, visible: 0 | 1): void {
    sprite.visible = visible;
    chunk.spritePool!.touchVO(sprite, 'visible');
    this.#dirtyChunks.add(chunk);
  }

  /** A material of the glb, lit by `woodShade`: its map times the vertex colour, alpha test and sides kept. */
  #lit(source: Material, map: Texture): MeshBasicNodeMaterial {
    const material = this.#own(new MeshBasicNodeMaterial({side: source.side, alphaTest: source.alphaTest}));
    const texel = texture(map);
    const albedo = mul(texel.rgb, vertexColor().rgb) as unknown as Node<'vec3'>;
    material.colorNode = vec4(woodShade(albedo, normalWorld as unknown as Node<'vec3'>, this.#sun), texel.a);
    return material;
  }

  #own<M extends Material>(material: M): M {
    this.#materials.push(material);
    return material;
  }

  #ownGeometry<G extends BufferGeometry>(geometry: G): G {
    this.#geometries.push(geometry);
    return geometry;
  }

  /** Releases what the forest built; the sheets, the glb and the textures stay the caller's. */
  dispose(): void {
    this.#uproot();
    this.#pending = undefined;
    this.#group.removeFromParent();
    (this.#scene as Scene & {fogNode: Node | null}).fogNode = null;
    for (const look of this.#looks) look.dispose();
    this.#looks = [];
    for (const meshes of this.#nearTrees) meshes.dispose();
    for (const material of this.#materials) material.dispose();
    for (const geometry of this.#geometries) geometry.dispose();
  }
}
