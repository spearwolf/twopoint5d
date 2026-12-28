import type {GroundShadowMap} from '@spearwolf/twopoint5d';
import {attribute, float, normalWorld, texture, uv, vec2, vec3} from 'three/tsl';
import {
  BufferGeometry,
  CatmullRomCurve3,
  Float32BufferAttribute,
  Group,
  Matrix4,
  Mesh,
  MeshBasicNodeMaterial,
  type MeshStandardMaterial,
  type Object3D,
  type Raycaster,
  type Texture,
  TubeGeometry,
  Vector3,
} from 'three/webgpu';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import type {Ink, N} from './ink';
import {GIRTH, heightAt, nearest, type Place, places, SPAN} from './land';

/** the height over which a thing takes on the lie of the land: a tower stands upright on uneven feet */
const FOOTING: Partial<Record<Place['kind'], number>> = {
  pylon: 6,
  tower: 5,
  billboard: 4,
  windpump: 3,
  fence: Number.POSITIVE_INFINITY,
};
/** what the page asks for a shadow to hide in: these are big enough */
const COVER = new Set(['pylon', 'tower', 'billboard', 'windpump', 'car', 'tree_a', 'tree_b', 'rock_a']);

const point = new Vector3();
const HUB = new Vector3(0, 9.8, 0.55);

/** One thing on the plain, for once in every world: `mesh` stands at the copy of its place nearest to the walker. */
interface Standing {
  readonly mesh: Mesh;
  readonly x: number;
  readonly z: number;
}

/** What people left standing. Every one is a plain mesh, and every one casts into the map of the shadows. */
export class Structures {
  readonly root = new Group();
  readonly #standing: Standing[] = [];
  readonly #wheels: {mesh: Mesh; yaw: number; turn: number}[] = [];
  readonly #cover: Mesh[] = [];
  readonly #obstacles: {x: number; z: number; girth: number}[] = [];
  readonly #materials: MeshBasicNodeMaterial[] = [];
  readonly #made: BufferGeometry[] = [];

  constructor(ink: Ink, shadows: GroundShadowMap, models: Object3D, straw: Texture) {
    const dressed = new Map<string, MeshBasicNodeMaterial>();
    const dress = (source: MeshStandardMaterial): MeshBasicNodeMaterial => {
      let material = dressed.get(source.name);
      if (material === undefined) {
        material = this.#ink(ink, source, straw);
        dressed.set(source.name, material);
      }
      return material;
    };
    const cast = (mesh: Mesh, x: number, z: number): Mesh => {
      mesh.position.set(x, heightAt(x, z), z);
      this.root.add(mesh);
      this.#standing.push({mesh, x, z});
      shadows.addMesh(mesh); // its shadow runs from its foot over whatever land lies behind it
      return mesh;
    };

    const all = places();
    for (const place of all) {
      const {kind, x, z} = place;
      const {geometries, materials} = partsOf(models, kind);
      const geometry = settle(place.run ? row(geometries, place.run) : geometries, place);
      this.#made.push(geometry);
      const mesh = cast(new Mesh(geometry, materials.map(dress)), x, z);
      if (COVER.has(kind)) this.#cover.push(mesh);
      const girth = GIRTH[kind];
      if (girth !== undefined) this.#obstacles.push({x, z, girth: girth * place.scale});
      if (kind !== 'windpump') continue;
      // the wheel still turns, and its shadow with it
      const wheel = partsOf(models, 'windwheel');
      const turning = wheel.geometries.length === 1 ? wheel.geometries[0]!.clone() : mergeGeometries(wheel.geometries, true);
      this.#made.push(turning);
      const mounted = new Mesh(turning, wheel.materials.map(dress));
      cast(mounted, x, z);
      this.#wheels.push({mesh: mounted, yaw: place.yaw, turn: 0});
    }

    // the wires that still hold, from each pylon to the next
    const steel = dress(partsOf(models, 'pylon').materials[0]!);
    const pylons = all.filter(({kind}) => kind === 'pylon');
    const tips = models.getObjectByName('pylon')!.userData['tips'] as number[];
    pylons.forEach((from, i) => {
      const to = pylons[(i + 1) % pylons.length]!;
      const wires = wiresBetween(from, to, tips, i);
      if (wires === undefined) return;
      this.#made.push(wires);
      cast(new Mesh(wires, steel), from.x, from.z);
    });
  }

  #ink(ink: Ink, source: MeshStandardMaterial, straw: Texture): MeshBasicNodeMaterial {
    const material = new MeshBasicNodeMaterial({fog: false, alphaTest: source.name === 'poster' ? 0.5 : 0});
    const at: N = uv();
    const normal: N = normalWorld;
    let paint: N;
    if (source.map) {
      paint = texture(source.map, at);
      if (source.name === 'poster') material.opacityNode = paint.a;
      paint = paint.rgb;
    } else {
      // how light a part is painted, worn by the brush: along the boards, down the plates, around the bark
      const tone: N = attribute('color', 'vec4').g;
      const worn: N =
        source.name === 'rock'
          ? texture(straw, at.mul(0.45)).r.mul(1.5).sub(0.55)
          : ink.streaks(source.name === 'sheet' ? at.yx.mul(vec2(0.35, 0.16)) : at.yx.mul(vec2(0.22, 1.5)));
      paint = vec3(tone.mul(worn.mul(0.7).add(0.45)));
    }
    // the poster keeps its words: no brush goes over them
    const streaks: N = source.name === 'poster' ? float(0.5) : ink.streaks(at.mul(0.7));
    material.colorNode = ink.haze(ink.drawn(paint, normal, {streaks, cover: float(0)})) as never;
    this.#materials.push(material);
    return material;
  }

  /** Brings every thing to the copy of its place that is nearest to the walker, and turns the wheels by `gust`. */
  update({x, z}: Readonly<Vector3>, seconds: number, gustAt: (x: number, z: number) => number): void {
    for (const {mesh, x: atX, z: atZ} of this.#standing) {
      mesh.position.x = nearest(atX, x);
      mesh.position.z = nearest(atZ, z);
    }
    for (const wheel of this.#wheels) {
      const {position, rotation} = wheel.mesh;
      wheel.turn += seconds * (0.5 + 2.4 * gustAt(position.x, position.z));
      const foot = heightAt(position.x, position.z);
      position.add(point.copy(HUB).applyAxisAngle(UP, wheel.yaw)).setY(foot + HUB.y);
      rotation.set(0, wheel.yaw, wheel.turn);
    }
  }

  /** Whether something large stands between `from` and the sun. */
  covers(raycaster: Raycaster): boolean {
    for (const mesh of this.#cover) {
      if (raycaster.intersectObject(mesh, false).length > 0) return true;
    }
    return false;
  }

  /** Bends `way` around the wrecks, trunks and rocks ahead. */
  shun({x, z}: Readonly<Vector3>, way: Vector3): void {
    for (const obstacle of this.#obstacles) {
      const [dx, dz] = [x - nearest(obstacle.x, x), z - nearest(obstacle.z, z)];
      const reach = obstacle.girth + 4;
      const away = Math.hypot(dx, dz);
      if (away > reach || away === 0) continue;
      const push = ((reach - away) / 4) * 1.4;
      // past it rather than back from it
      const side = Math.sign(way.x * dz - way.z * dx) || 1;
      way.x += ((dx - dz * side) / away) * push;
      way.z += ((dz + dx * side) / away) * push;
    }
  }

  /** Pushes a walker out of the wrecks, trunks and rocks. */
  pushOut(at: {x: number; z: number}, girth: number): void {
    for (const obstacle of this.#obstacles) {
      const [dx, dz] = [at.x - nearest(obstacle.x, at.x), at.z - nearest(obstacle.z, at.z)];
      const reach = obstacle.girth + girth;
      const away = Math.hypot(dx, dz);
      if (away >= reach || away === 0) continue;
      at.x += (dx / away) * (reach - away);
      at.z += (dz / away) * (reach - away);
    }
  }

  dispose(): void {
    this.root.removeFromParent();
    for (const geometry of this.#made) geometry.dispose();
    for (const material of this.#materials) material.dispose();
  }
}

const UP = new Vector3(0, 1, 0);

/** The geometries and materials of a node of the model: glTF gives a mesh to each material. */
function partsOf(models: Object3D, name: string): {geometries: BufferGeometry[]; materials: MeshStandardMaterial[]} {
  const node = models.getObjectByName(name);
  if (node === undefined) throw new Error(`Structures: structures.glb has no node ${JSON.stringify(name)}`);
  const geometries: BufferGeometry[] = [];
  const materials: MeshStandardMaterial[] = [];
  node.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    geometries.push(object.geometry as BufferGeometry);
    materials.push(object.material as MeshStandardMaterial);
  });
  return {geometries, materials};
}

/** the metres one piece of the fence takes along x, its middle at the origin */
const PIECE = 12;

/** Piece after piece of a fence, from the origin along x. */
const row = (parts: readonly BufferGeometry[], {pieces, bend}: NonNullable<Place['run']>): BufferGeometry[] =>
  parts.map((part) => {
    const [step, turn] = [new Matrix4().makeTranslation(PIECE, 0, 0), new Matrix4().makeRotationY(-bend)];
    const at = new Matrix4().makeTranslation(PIECE / 2, 0, 0);
    const copies = Array.from({length: pieces}, () => {
      const copy = part.clone().applyMatrix4(at);
      at.multiply(step).multiply(turn);
      return copy;
    });
    return mergeGeometries(copies)!;
  });

/**
 * The parts of a model in one geometry, turned and scaled as `place` says, with every foot on the ground under it: what
 * stands lower is let down over the height of its footing, so that nothing is buried and nothing hovers.
 */
function settle(parts: readonly BufferGeometry[], {kind, x, z, yaw, scale, lean}: Place): BufferGeometry {
  const copies = parts.map((part) => {
    const copy = part.clone();
    // the pictures of the car and the poster need no vertex colours, but a merge wants the same attributes of all
    if (!copy.hasAttribute('color')) copy.deleteAttribute('tangent');
    return copy;
  });
  const geometry = copies.length === 1 ? copies[0]! : mergeGeometries(copies, true);
  if (copies.length === 1) geometry.addGroup(0, geometry.index?.count ?? geometry.getAttribute('position').count, 0);
  geometry.applyMatrix4(new Matrix4().makeRotationY(yaw).scale(new Vector3(scale, scale, scale)));
  const footing = FOOTING[kind] ?? 0;
  const at = geometry.getAttribute('position');
  const ground = heightAt(x, z);
  // what has no legs lies on the slope as a whole
  const slopeX = (heightAt(x + 1, z) - heightAt(x - 1, z)) / 2;
  const slopeZ = (heightAt(x, z + 1) - heightAt(x, z - 1)) / 2;
  for (let i = 0; i < at.count; i++) {
    const [px, py, pz] = [at.getX(i), at.getY(i), at.getZ(i)];
    const down =
      footing === 0
        ? slopeX * px + slopeZ * pz
        : (heightAt(x + px, z + pz) - ground) * (footing === Number.POSITIVE_INFINITY ? 1 : Math.max(0, 1 - py / footing));
    at.setXYZ(i, px + py * lean[0], py + down, pz + py * lean[1]);
  }
  geometry.computeBoundingSphere();
  geometry.computeBoundingBox();
  return geometry;
}

/** Where a tip of the arms ends up, from the foot of its pylon. */
function tipOf({yaw, lean}: Place, [x, y, z]: readonly [number, number, number]): Vector3 {
  const tip = new Vector3(x, y, z).applyAxisAngle(UP, yaw);
  return tip.set(tip.x + y * lean[0], y, tip.z + y * lean[1]);
}

/** Sagging wires in the space of `from`; some of them tore long ago. */
function wiresBetween(from: Place, to: Place, tips: readonly number[], index: number): BufferGeometry | undefined {
  const base = new Vector3(SPAN, heightAt(to.x, to.z) - heightAt(from.x, from.z), nearest(to.z, from.z) - from.z);
  const ends = (place: Place): Vector3[] => {
    const all: Vector3[] = [];
    for (let i = 0; i < tips.length; i += 3) all.push(tipOf(place, [tips[i]!, tips[i + 1]!, tips[i + 2]!]));
    // the pylons look one way or the other: their tips are met side by side, not crosswise
    return all.sort((a, b) => a.y - b.y || a.z - b.z);
  };
  const [starts, stops] = [ends(from), ends(to)];
  const wires = starts.flatMap((start, i) => {
    if ((index * 5 + i * 3) % 7 < 3) return [];
    const stop = stops[i]!.clone().add(base);
    const sag = 3.4 + ((index + i) % 3) * 1.1;
    const points = Array.from({length: 9}, (_, k) => {
      const t = k / 8;
      return start
        .clone()
        .lerp(stop, t)
        .setY(start.y + (stop.y - start.y) * t - sag * 4 * t * (1 - t));
    });
    return [new TubeGeometry(new CatmullRomCurve3(points), 20, 0.055, 4)];
  });
  if (wires.length === 0) return undefined;
  const merged = mergeGeometries(wires)!;
  const count = merged.getAttribute('position').count;
  const dark = new BufferGeometry().copy(merged);
  dark.setAttribute('color', new Float32BufferAttribute(new Float32Array(count * 4).fill(0.15), 4));
  dark.computeBoundingSphere();
  for (const wire of wires) wire.dispose();
  return dark;
}
