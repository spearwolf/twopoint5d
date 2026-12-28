import {AABB2, type Map2DSpatialHashGrid} from '@spearwolf/twopoint5d';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import {
  type AnimationAction,
  type AnimationClip,
  AnimationMixer,
  Group,
  MathUtils,
  Mesh,
  type MeshStandardMaterial,
  type MeshToonNodeMaterial,
  type Object3D,
  SkinnedMesh,
  Vector3,
} from 'three/webgpu';
import {type Contact, touches} from './crash';
import type {Drive} from './Drive';
import type {Look} from './look';
import type {Solid} from './Wasteland';

/** metres a second the clip `shamble` walks at */
const PACE = 0.72;
/** the car closer than this wakes one who stands; a siren wakes all in its reach */
const [EARSHOT, SIREN_REACH] = [15, 95];
/** closer than this one is lent a figure, farther than that it gives it back: beyond, nobody could tell it from a post */
const [SEEN, UNSEEN] = [165, 180];
/** beyond this nobody sees them breathe */
const ANIMATED = 110;
/** the figures there are before the first of them is asked for */
const READY = 24;
const GRAVITY = -17;

interface Figure {
  root: Object3D;
  mixer: AnimationMixer;
  stand: AnimationAction;
  shamble: AnimationAction;
}

interface Walker {
  id: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  haste: number;
  awake: boolean;
  /** how fast it flies, once the car has met it */
  flight: Vector3 | undefined;
  /** what one sees of it, lent while it is close enough */
  figure: Figure | undefined;
}

const contact: Contact = {nx: 0, nz: 0, depth: 0};
const around = new AABB2();

/**
 * The dead. A square asks for one through {@link spawn} and hands what it answers to its `onFree()`; what they do while
 * the square stands is their own business. So a square pays for a few numbers, and not for a skeleton: the figures are
 * lent to those near the car, and go from one to the next.
 */
export class Horde {
  readonly root = new Group();
  readonly walkers = new Set<Walker>();
  /** who was run over: stays away */
  readonly fallen = new Set<string>();
  /** called where one bursts into dust */
  onBurst: ((place: Vector3) => void) | undefined;
  onHit: ((x: number, z: number) => void) | undefined;

  readonly #model: Object3D;
  readonly #clips: AnimationClip[];
  readonly #skins: MeshToonNodeMaterial[];
  readonly #idle: Figure[] = [];
  readonly #near: Solid[] = [];
  readonly #place = new Vector3();
  #made = 0;

  constructor(model: Object3D, clips: AnimationClip[], look: Look) {
    this.#model = model;
    this.#clips = clips;
    let map: MeshStandardMaterial['map'] = null;
    model.traverse((part) => {
      if (part instanceof Mesh) map = (part.material as MeshStandardMaterial).map;
    });
    this.#skins = ['#d9c3a8', '#a99a92', '#e8a878'].map((tint) => look.toon({map, tint}));
    for (let i = 0; i < READY; i++) this.#idle.push(this.#build());
  }

  /** Has one stand at a place; answers the function that takes it back. Nobody comes for an `id` that has fallen. */
  spawn(id: string, {x, z, yaw}: {x: number; z: number; yaw: number}): () => void {
    if (this.fallen.has(id)) return () => undefined;
    const haste = 1 + ((Math.abs(x * 7.13 + z * 3.7) % 1) + 0.2) * 1.5;
    const walker: Walker = {id, x, y: 0, z, yaw, haste, awake: false, flight: undefined, figure: undefined};
    this.walkers.add(walker);
    return () => this.#leave(walker);
  }

  #build(): Figure {
    const root = SkeletonUtils.clone(this.#model);
    const skin = this.#skins[this.#made++ % this.#skins.length]!;
    root.traverse((part) => {
      if (!(part instanceof Mesh)) return;
      part.material = skin;
      part.castShadow = part.receiveShadow = true;
    });
    const mixer = new AnimationMixer(root);
    const clip = (name: string): AnimationAction => {
      const found = this.#clips.find((each) => each.name === name);
      if (found === undefined) throw new Error(`Horde: dead.glb has no clip ${JSON.stringify(name)}`);
      return mixer.clipAction(found);
    };
    return {root, mixer, stand: clip('stand'), shamble: clip('shamble')};
  }

  /** A figure in each of the skins, for a look at the shaders; they are not lent. */
  sample(): Object3D[] {
    return this.#skins.map((_, i) => SkeletonUtils.clone(this.#idle[i]!.root));
  }

  #leave(walker: Walker): void {
    if (this.walkers.delete(walker)) this.#giveBack(walker);
  }

  #lend(walker: Walker): Figure {
    const figure = this.#idle.pop() ?? this.#build();
    const {stand, shamble, mixer, root} = figure;
    const clip = walker.awake ? shamble : stand;
    clip.reset().play();
    clip.time = (Math.abs(walker.x + walker.z) % 1) * clip.getClip().duration;
    mixer.update(0);
    this.root.add(root);
    walker.figure = figure;
    return figure;
  }

  #giveBack(walker: Walker): void {
    const {figure} = walker;
    if (figure === undefined) return;
    figure.root.removeFromParent();
    figure.root.rotation.set(0, 0, 0);
    figure.mixer.stopAllAction();
    this.#idle.push(figure);
    walker.figure = undefined;
  }

  /** The howl of a siren at a place. Answers how many it woke. */
  wake(x: number, z: number, reach = SIREN_REACH): number {
    let woken = 0;
    for (const walker of this.walkers) {
      if (walker.awake || Math.hypot(walker.x - x, walker.z - z) > reach) continue;
      walker.awake = true;
      if (walker.figure) {
        walker.figure.shamble.reset().play();
        walker.figure.stand.crossFadeTo(walker.figure.shamble, 0.6, false);
      }
      woken++;
    }
    return woken;
  }

  update(delta: number, car: Drive, solids: Map2DSpatialHashGrid<Solid>): void {
    for (const walker of this.walkers) {
      if (walker.flight) {
        this.#fly(walker, walker.flight, delta);
        continue;
      }
      const [dx, dz] = [car.x - walker.x, car.z - walker.z];
      const away = Math.hypot(dx, dz);
      if (!walker.awake && away < EARSHOT) this.wake(walker.x, walker.z, 9);
      if (this.#met(walker, car, dx, dz)) continue;
      if (walker.awake && away > 2.6) {
        const turn = Math.atan2(Math.sin(Math.atan2(dx, dz) - walker.yaw), Math.cos(Math.atan2(dx, dz) - walker.yaw));
        walker.yaw += MathUtils.clamp(turn, -1.6 * delta, 1.6 * delta);
        const step = PACE * walker.haste * delta;
        walker.x += Math.sin(walker.yaw) * step;
        walker.z += Math.cos(walker.yaw) * step;
        this.#stepAside(walker, solids);
      }
      if (away > UNSEEN) this.#giveBack(walker);
      const figure = walker.figure ?? (away < SEEN ? this.#lend(walker) : undefined);
      if (figure && away < ANIMATED) {
        figure.shamble.timeScale = walker.haste;
        figure.mixer.update(delta);
      }
      this.#pose(walker);
    }
  }

  /** Whether the car has just run into one. In a car that crawls they lean against the door instead. */
  #met(walker: Walker, car: Drive, dx: number, dz: number): boolean {
    const [sin, cos] = [Math.sin(car.yaw), Math.cos(car.yaw)];
    const [ahead, aside] = [Math.abs(dx * sin + dz * cos), Math.abs(dz * sin - dx * cos)];
    if (ahead > 2.75 || aside > 1.5 || Math.hypot(car.vx, car.vz) < 5) return false;
    const side = Math.sign(dz * sin - dx * cos) || 1;
    walker.flight = new Vector3(
      car.vx * 0.8 + side * cos * 5,
      5 + Math.hypot(car.vx, car.vz) * 0.13,
      car.vz * 0.8 - side * sin * 5,
    );
    this.fallen.add(walker.id);
    this.onHit?.(walker.x, walker.z);
    return true;
  }

  #fly(walker: Walker, flight: Vector3, delta: number): void {
    flight.y += GRAVITY * delta;
    walker.x += flight.x * delta;
    walker.y += flight.y * delta;
    walker.z += flight.z * delta;
    this.#pose(walker);
    if (walker.figure) {
      walker.figure.root.rotation.x -= 7 * delta;
      walker.figure.root.rotation.z += 3 * delta;
    }
    if (walker.y > 0) return;
    // nothing is left of it but dust
    this.onBurst?.(this.#place.set(walker.x, 0.5, walker.z));
    this.#leave(walker);
  }

  #stepAside(walker: Walker, solids: Map2DSpatialHashGrid<Solid>): void {
    for (const solid of solids.findWithin(around.set(walker.x - 0.5, walker.z - 0.5, 1, 1), this.#near)) {
      if (!touches(solid, walker.x, walker.z, 0.45, contact)) continue;
      walker.x += contact.nx * contact.depth;
      walker.z += contact.nz * contact.depth;
    }
  }

  #pose({x, y, z, yaw, figure}: Walker): void {
    if (figure === undefined) return;
    figure.root.position.set(x, y, z);
    figure.root.rotation.y = yaw;
  }

  dispose(): void {
    for (const walker of [...this.walkers]) this.#leave(walker);
    this.root.removeFromParent();
    for (const {mixer, root} of this.#idle) {
      mixer.uncacheRoot(root);
      root.traverse((part) => {
        if (part instanceof SkinnedMesh) part.skeleton.dispose();
      });
    }
    for (const skin of this.#skins) skin.dispose();
  }
}
