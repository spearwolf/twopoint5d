import {type GroundShadowMap, type ObjectSquare, ObjectSquares, type PlantingBudget, SquareWindow} from '@spearwolf/twopoint5d';
import type {GLTF} from 'three/addons/loaders/GLTFLoader.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {
  type BufferAttribute,
  type BufferGeometry,
  CatmullRomCurve3,
  CylinderGeometry,
  Euler,
  Float32BufferAttribute,
  Group,
  LOD,
  Matrix4,
  Mesh,
  Quaternion,
  TubeGeometry,
  Vector3,
} from 'three/webgpu';
import {flareOf, HIGH} from './Flares';
import type {Paint} from './paint';
import {heightAt, type Pole, plotAt, poleOf, SQUARE, type Thing, VIEW} from './plan';

/** from how far a model is drawn in its far form, and from how far without its line of ink */
const [FAR, NO_INK] = [75, 170];
/** the side of the land in which houses, wagons and trees throw a shadow, in metres */
export const SHADOWS = 420;
/** the side of the land in which the small things stand */
const SMALLS = 270;
/** the insulators of a pole that carry a wire, by its model: across the arm, up, ahead */
const WIRES: readonly (readonly [number, number, number])[] = [
  [-1.2, 8.86, 0.17],
  [-0.55, 8.86, 0.17],
  [0.55, 8.86, 0.17],
  [1.2, 8.86, 0.17],
];
const UP = new Vector3(0, 1, 0);
const SMALL = ['fence', 'hoop', 'letterbox', 'pole', 'swing'] as const;
type Small = (typeof SMALL)[number];
type Tone = readonly [number, number, number];

/**
 * The suburb without an end: an `ObjectSquares` sets it down square by square around the walker and takes it away behind them.
 * Three of them, since not everything is worth the same distance: a roof is seen from afar, its shadow is not, and a fence is
 * lost in the grass three gardens on. Houses, wagons and trees are clones of their models; everything of boards, tubes and wire
 * in a square is one mesh, built for it and gone with it.
 */
export class Suburb {
  readonly #paint: Paint;
  readonly #shadows: GroundShadowMap;
  readonly #forms = new Map<string, Mesh>();
  readonly #small: Record<Small | 'post', BufferGeometry>;
  readonly #squares: ObjectSquares[] = [];
  readonly #windows: readonly SquareWindow[];
  /** All that stands: add it to the scene. */
  readonly figure = new Group();

  constructor(gltf: GLTF, paint: Paint, shadows: GroundShadowMap, budget: PlantingBudget) {
    this.#paint = paint;
    this.#shadows = shadows;
    const model = (name: string): Mesh => {
      const mesh = gltf.scene.getObjectByName(name);
      if (!(mesh instanceof Mesh)) throw new Error(`tall-grass: suburb.glb has no mesh named "${name}"`);
      return mesh;
    };
    for (const name of ['cottage', 'cottage-far', 'burnt-house', 'burnt-house-far', 'wagon', 'wagon-far', 'tree', 'pole']) {
      const mesh = paint.dress(model(name).clone());
      mesh.position.set(0, 0, 0);
      mesh.quaternion.identity();
      this.#forms.set(name, mesh);
    }
    const post = new CylinderGeometry(0.035, 0.045, HIGH + 0.3, 5).translate(0, HIGH / 2 - 0.25, 0);
    this.#small = {
      ...(Object.fromEntries(SMALL.map((name) => [name, bare(model(name).geometry)])) as Record<Small, BufferGeometry>),
      post: bare(post, [0.024, 0.012, 0.009]),
    };
    post.dispose();

    const window = (view: number, make: (square: ObjectSquare) => void): SquareWindow => {
      const squares = new ObjectSquares(make, {budget});
      this.figure.add(squares.root);
      this.#squares.push(squares);
      return new SquareWindow(squares, {tileSize: SQUARE, view});
    };
    this.#windows = [
      window(VIEW, (square) => this.#build(square)),
      window(SHADOWS, (square) => this.#shade(square)),
      window(SMALLS, (square) => this.#clutter(square)),
    ];
  }

  /** The squares around the walker, once per frame; the `update()` of the budget builds them. */
  follow(x: number, z: number): void {
    for (const window of this.#windows) window.follow(x, z);
  }

  /** What is seen from afar. Called once for each square, nearest first, and again when somebody comes back. */
  #build(square: ObjectSquare): void {
    const {col, row} = square;
    for (const [name, at] of standingIn(col, row)) {
      const lod = this.#inLevels(this.#forms.get(name)!.clone(), this.#forms.get(`${name}-far`));
      lod.applyMatrix4(at);
      square.group.add(lod);
    }
    const line = this.#join(square, this.#line(col, row));
    if (line) square.group.add(this.#inLevels(line));
    settle(square.group);
  }

  /** The shadows of all that is large: the far form of a model throws the same one for a sixth of the work. */
  #shade(square: ObjectSquare): void {
    for (const [name, at] of standingIn(square.col, square.row))
      this.#cast(square, (this.#forms.get(`${name}-far`) ?? this.#forms.get(name)!).geometry, at);
  }

  /** What is seen from near by alone, and the shadow of the wires. */
  #clutter(square: ObjectSquare): void {
    const {col, row} = square;
    const {house, letterbox, fence, swings, hoops} = plotAt(col, row);
    const parts: BufferGeometry[] = [];
    for (const swing of swings) parts.push(this.#part('swing', on(swing)));
    for (const hoop of hoops) parts.push(this.#part('hoop', on(hoop)));
    if (letterbox) parts.push(this.#part('letterbox', on(letterbox)));
    if (house) {
      const {x, y, z} = flareOf(house);
      parts.push(this.#part('post', new Matrix4().setPosition(x, y, z)));
    }
    if (fence) {
      for (let i = 0; i < fence.panels; i++) {
        const [x, z] = [fence.x + Math.cos(fence.yaw) * (i + 0.5) * 2.5, fence.z + 0.12 * Math.sin(i * 2.3)];
        parts.push(this.#part('fence', on({x, z, yaw: fence.yaw})));
      }
    }
    const things = this.#join(square, parts);
    if (things) {
      square.group.add(this.#inked(things));
      settle(square.group);
      this.#cast(square, things.geometry, things.matrix);
    }
    const line = this.#join(square, this.#line(col, row));
    if (line) this.#cast(square, line.geometry, line.matrix);
  }

  /** The pole of a square and its wires to the next one: they end where that one will stand, whether it is there yet or not. */
  #line(col: number, row: number): BufferGeometry[] {
    const {house, pole} = plotAt(col, row);
    if (!house || !pole) return [];
    const from = standing(pole);
    return [this.#part('pole', from), ...wires(from, standing(poleOf(house.street, row + 1)), row)];
  }

  #part(name: Small | 'post', at: Matrix4): BufferGeometry {
    return this.#small[name].clone().applyMatrix4(at);
  }

  /**
   * One mesh of all the parts. Its places are counted from the middle of the square: from the middle of the land they would run
   * out of digits a few hundred streets away, and the wires would tremble.
   */
  #join({x, z, onFree}: ObjectSquare, parts: BufferGeometry[]): Mesh | undefined {
    if (parts.length === 0) return undefined;
    const [middleX, middleZ] = [x + SQUARE / 2, z + SQUARE / 2];
    const joined = mergeGeometries(parts).translate(-middleX, 0, -middleZ);
    for (const part of parts) part.dispose();
    onFree(() => joined.dispose());
    const mesh = new Mesh(joined, this.#forms.get('pole')!.material);
    mesh.position.set(middleX, 0, middleZ);
    mesh.updateMatrix();
    return mesh;
  }

  /** A mesh in its place, drawn simpler and without its line of ink from afar. */
  #inLevels(mesh: Mesh, far = mesh): LOD {
    const lod = new LOD();
    lod.position.copy(mesh.position);
    mesh.position.set(0, 0, 0);
    lod.addLevel(this.#inked(mesh), 0);
    if (far !== mesh) lod.addLevel(this.#inked(far.clone()), FAR);
    return lod.addLevel(far.clone(), NO_INK);
  }

  #inked(mesh: Mesh): Group {
    return new Group().add(mesh, this.#paint.inked(mesh));
  }

  #cast({onFree}: ObjectSquare, geometry: BufferGeometry, at: Matrix4): void {
    const caster = new Mesh(geometry);
    caster.matrixAutoUpdate = false;
    caster.matrix.copy(at);
    caster.matrixWorld.copy(at);
    this.#shadows.addMesh(caster);
    onFree(() => this.#shadows.removeMesh(caster));
  }

  dispose(): void {
    for (const part of [...this.#windows, ...this.#squares, ...Object.values(this.#small)]) part.dispose();
  }
}

/**
 * Works out where everything in a square stands, once: three goes through all objects of a scene in every frame for that, and
 * there are thousands of them here that never move.
 */
function settle(group: Group): void {
  group.updateMatrixWorld(true);
  group.updateMatrixWorld = () => undefined;
}

/** The models that stand in a square, each with its place. */
function standingIn(col: number, row: number): (readonly [name: string, at: Matrix4])[] {
  const {house, wagons, trees} = plotAt(col, row);
  const at = ({x, z, yaw}: Thing, y: number): Matrix4 => new Matrix4().makeRotationY(yaw).setPosition(x, y, z);
  return [
    ...(house ? [[house.name, at(house, house.floor - 0.12)] as const] : []),
    ...wagons.map((wagon) => ['wagon', at(wagon, heightAt(wagon.x, wagon.z) - 0.05)] as const),
    ...trees.map((tree) => ['tree', at(tree, heightAt(tree.x, tree.z) - 0.2)] as const),
  ];
}

const on = ({x, z, yaw}: Thing): Matrix4 => new Matrix4().makeRotationY(yaw).setPosition(x, heightAt(x, z), z);

const standing = (pole: Pole): Matrix4 =>
  new Matrix4().compose(
    new Vector3(pole.x, heightAt(pole.x, pole.z), pole.z),
    new Quaternion().setFromEuler(new Euler(pole.tilt, 0, pole.lean)).multiply(new Quaternion().setFromAxisAngle(UP, pole.yaw)),
    new Vector3(1, 1, 1),
  );

/** The wires from one pole to the next. */
function wires(from: Matrix4, to: Matrix4, row: number): BufferGeometry[] {
  return WIRES.map((wire, k) => {
    const [a, b] = [new Vector3(...wire).applyMatrix4(from), new Vector3(...wire).applyMatrix4(to)];
    const turn = Math.abs(row);
    // some have snapped and hang down from one pole
    const snapped = (turn * 5 + k * 3) % 7 === 2;
    const points = Array.from({length: 9}, (_, n) => {
      const t = n / 8;
      if (snapped) return new Vector3(a.x + 0.5 * Math.sin(t * 5), a.y - 7.6 * t, a.z - 2.6 * Math.sqrt(t));
      return a
        .clone()
        .lerp(b, t)
        .addScaledVector(UP, -(1.3 + 0.5 * ((turn + k) % 3)) * 4 * t * (1 - t));
    });
    const tube = new TubeGeometry(new CatmullRomCurve3(points), 16, 0.028, 4);
    const joined = bare(tube, [0.012, 0.012, 0.016]);
    tube.dispose();
    return joined;
  });
}

/** A copy with places, normals and colours alone, all of one kind of number, so that it joins the others. */
function bare(from: BufferGeometry, tone?: Tone): BufferGeometry {
  const geometry = from.index ? from.toNonIndexed() : from.clone();
  const {count} = geometry.getAttribute('position');
  const source = geometry.getAttribute('color') as BufferAttribute | undefined;
  const colours = new Float32Array(count * 4).fill(1);
  for (let i = 0; i < count; i++) {
    colours[i * 4] = tone?.[0] ?? source?.getX(i) ?? 1;
    colours[i * 4 + 1] = tone?.[1] ?? source?.getY(i) ?? 1;
    colours[i * 4 + 2] = tone?.[2] ?? source?.getZ(i) ?? 1;
  }
  for (const name of Object.keys(geometry.attributes))
    if (name !== 'position' && name !== 'normal') geometry.deleteAttribute(name);
  geometry.setAttribute('color', new Float32BufferAttribute(colours, 4));
  return geometry;
}
