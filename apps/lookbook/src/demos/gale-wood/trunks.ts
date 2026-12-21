import {type BufferAttribute, type BufferGeometry, type Material, Matrix4, Mesh, type Object3D, Vector3} from 'three/webgpu';
import type {FolkForest, FolkPlace, FolkTrunk} from './Folk';

/** The outline of a trunk between two heights: a convex polygon as x, z pairs, in order around the trunk. */
export interface TrunkBand {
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

/** The trunk of a species in the tree's own space, before it is placed. */
export type SpeciesTrunk = Omit<Trunk, 'solid'>;

/**
 * The species whose trunk is solid within its outlines up to the top of a folk: the roots of the
 * corkscrew part and leave a gap at its foot that a convex outline fills, and a folk crouching there
 * shows through it.
 */
export const SOLID: ReadonlySet<string> = new Set(['tree_lantern', 'tree_knot', 'fir_spire']);

/** the corners of the outline of a {@link TrunkBand} */
const OUTLINE_SIDES = 16;
/**
 * Where the bands of {@link Trunk.bands} part, in metres of the tree's own space: up to the top of the
 * frame of a folk drawn 1.6 times its size, 1.76 m, under the smallest tree, scaled by 0.8 — 2.2 m here —,
 * with a margin; above the last level the last band reaches up the whole trunk.
 */
const BAND_LEVELS = [0, 0.3, 0.6, 0.9, 1.2, 1.5, 1.8, 2.1, 2.4] as const;

const UP = new Vector3(0, 1, 0);

/**
 * The trunk of a tree in its own space, measured from the vertices of its bark: the axis of the bark
 * below 1.5 m, and the outlines of its bands, the last one up to the highest bark within twice the mean
 * radius of the axis, so that branches reaching out do not make the trunk taller.
 */
export function trunkOf(tree: Object3D): SpeciesTrunk {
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

/** The trunk of a species where a tree stands at `place`: its outlines and its axis turned by the yaw, scaled and moved there. */
export function placeTrunk(
  trunk: SpeciesTrunk,
  {x, z, yaw, scale}: {readonly x: number; readonly z: number; readonly yaw: number; readonly scale: number},
  solid: boolean,
): Trunk {
  const axis = new Vector3();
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
  return {x: x + axis.x, z: z + axis.z, bands, solid};
}

/** A tree of the field as the trunks read it: a handle of the `ImpostorField`, dead once its square is freed. */
export interface TreeHandle {
  readonly alive: boolean;
  readonly species: string;
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
  readonly scale: number;
  readonly dissolve: number;
}

/** What the trees are found in: `ImpostorField#forEachWithin()`. */
export interface TreesWithin {
  forEachWithin(x: number, z: number, radius: number, callback: (tree: TreeHandle) => void): void;
}

/** the trunks within this many metres of the camera are gathered for the folk */
export const TRUNK_REACH = 30;
/** the trunks are gathered anew once the camera moved this many metres on the ground */
export const REGATHER = 2;

/** How far `tree` is dissolved now: as its handle says while it stands, whole once its square is freed. */
const dissolveOf = (tree: TreeHandle): number => (tree.alive ? tree.dissolve : 1);

/**
 * The trunks of the trees near the camera, for the folk to hide behind, gathered out of the field
 * through `forEachWithin()` — once the eye moved {@link REGATHER} m, or after the page noted a change
 * of the trees ({@link noteChange}). Each trunk and each place follows the handle of its tree in its
 * `dissolve`, so a folk dissolves with its tree, and is whole gone once the tree is freed; a regather
 * leaves the freed trees out.
 */
export class NearTrunks implements FolkForest {
  readonly #trees: TreesWithin;
  readonly #species: ReadonlyMap<string, SpeciesTrunk>;
  readonly #solid: ReadonlySet<string>;
  #trunks: readonly FolkTrunk[] = [];
  #version = 0;
  /** whether the next update gathers whatever the eye did */
  #changed = true;
  #atX = 0;
  #atZ = 0;

  /**
   * @param trunks the trunk of each species in its own space, by the name of the species
   * @param solid the species whose bark hides a folk
   */
  constructor(trees: TreesWithin, trunks: ReadonlyMap<string, SpeciesTrunk>, solid: ReadonlySet<string>) {
    this.#trees = trees;
    this.#species = trunks;
    this.#solid = solid;
  }

  /** the trunks within {@link TRUNK_REACH} of the eye at the last gather */
  get trunks(): readonly FolkTrunk[] {
    return this.#trunks;
  }

  /** counts up with each gather, so that a reader every frame moves what follows the trunks only when it changed */
  get trunksVersion(): number {
    return this.#version;
  }

  /** Gathers the trunks around `eye` anew, if it moved {@link REGATHER} m since the last gather or a change was noted. */
  update(eye: {readonly x: number; readonly z: number}): void {
    if (!this.#changed && Math.hypot(eye.x - this.#atX, eye.z - this.#atZ) < REGATHER) return;
    this.#changed = false;
    this.#atX = eye.x;
    this.#atZ = eye.z;
    const trunks: FolkTrunk[] = [];
    this.#trees.forEachWithin(eye.x, eye.z, TRUNK_REACH, (tree) => {
      const trunk = this.#species.get(tree.species);
      if (trunk === undefined) return;
      const placed = placeTrunk(trunk, tree, this.#solid.has(tree.species));
      trunks.push({
        ...placed,
        get dissolve() {
          return dissolveOf(tree);
        },
      });
    });
    this.#trunks = trunks;
    this.#version++;
  }

  /** Has the next {@link update} gather anew: trees were planted or freed. */
  noteChange(): void {
    this.#changed = true;
  }

  /** The trees whose foot lies within `radius` of `(x, z)`, each a place that follows its handle. */
  treesWithin(x: number, z: number, radius: number): readonly FolkPlace[] {
    const places: FolkPlace[] = [];
    this.#trees.forEachWithin(x, z, radius, (tree) =>
      places.push({
        get x() {
          return tree.x;
        },
        get z() {
          return tree.z;
        },
        get dissolve() {
          return dissolveOf(tree);
        },
      }),
    );
    return places;
  }
}
