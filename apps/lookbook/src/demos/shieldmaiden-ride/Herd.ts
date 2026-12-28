import type {GroundPress, Terrain} from '@spearwolf/twopoint5d';
import type {GLTF} from 'three/addons/loaders/GLTFLoader.js';
import {clone} from 'three/addons/utils/SkeletonUtils.js';
import {color} from 'three/tsl';
import {Color, Group, type Material, MathUtils, type Object3D, Vector3} from 'three/webgpu';
import {SeededRandom} from '../utils/seededRandom';
import type {Atmosphere} from './atmosphere';
import {ClipBlend, dress, INK} from './figures';
import {type Gaits, gaitsAt} from './gait';
import {pathDistance, WATER_LEVEL} from './landscape';
import {type Obstacles, turnBetween} from './Ride';
import {SpringBones} from './SpringBones';
import type {Tracks} from './tracks';

/** the coats of the wild horses, and of their manes: the dun of the fjord horses, chestnut, bay, black, grey */
const COATS = [
  ['#e2bd86', '#4a3a2e'],
  ['#c47a45', '#eccb8e'],
  ['#8a5535', '#2c2224'],
  ['#d9a566', '#f3e4bf'],
  ['#5d5560', '#2a2630'],
  ['#efe2cc', '#c9b79a'],
] as const;

/** how near the rider may come before the herd runs, and how far it runs */
const [SHY, SAFE] = [22, 58];
/** where the herd grazes at first */
const PASTURE = {x: 62, z: -28};
/** a herd this far behind is let go of, and another one grazes this far ahead */
const [LOST, AHEAD] = [420, 250];
/** the ink is drawn on a horse nearer than this, where a line is wider than a pixel */
const INKED = 38;
/** a horse farther than this is posed in every third frame */
const CALM = 70;

interface Horse {
  readonly root: Group;
  readonly clips: ClipBlend;
  readonly springs: SpringBones;
  readonly ink: readonly Object3D[];
  /** the seconds since it was posed last */
  waited: number;
  readonly position: Vector3;
  readonly nth: number;
  /** where it stands in the grass */
  readonly press: GroundPress;
  /** its place in the herd, against the middle */
  readonly own: {x: number; z: number};
  yaw: number;
  speed: number;
  phase: number;
  graze: number;
}

const wind = new Vector3();

/** Wild horses that graze on the prairie, lift their heads and gallop off together as the unicorn comes near. */
export class Herd {
  readonly #group = new Group();
  readonly #horses: Horse[] = [];
  readonly #materials: Material[] = [];
  readonly #land: Terrain;
  readonly #air: Atmosphere;
  readonly #gaits: Gaits;
  readonly #obstacles: Obstacles;
  readonly #goal = {...PASTURE};
  #running = false;
  #frame = 0;

  constructor(
    unicorn: GLTF,
    gaits: Gaits,
    {
      scene,
      land,
      air,
      tracks,
      obstacles,
    }: {scene: Object3D; land: Terrain; air: Atmosphere; tracks: Tracks; obstacles: Obstacles},
  ) {
    this.#land = land;
    this.#air = air;
    this.#gaits = gaits;
    this.#obstacles = obstacles;
    const random = new SeededRandom(8);
    COATS.forEach(([coat, hair], i) => {
      const figure = clone(unicorn.scene);
      // a wild horse has no horn and bears no saddle
      for (const name of ['horn', 'tack']) figure.getObjectByName(name)?.removeFromParent();
      const size = random.range(0.86, 1);
      figure.scale.setScalar(size);
      this.#materials.push(
        ...dress(figure, air, {tintOf: (name) => color(new Color(/mane|tail|forelock/.test(name) ? hair : coat)) as never}),
      );
      const root = new Group();
      root.add(figure);
      const ink: Object3D[] = [];
      figure.traverse((part) => {
        if (part.name.startsWith(INK)) ink.push(part);
      });
      const angle = (i / COATS.length) * Math.PI * 2 + random.range(-0.3, 0.3);
      const out = i === 0 ? 0 : random.range(4, 9);
      const own = {x: Math.sin(angle) * out, z: Math.cos(angle) * out};
      const position = new Vector3(this.#goal.x + own.x, 0, this.#goal.z + own.z);
      const horse: Horse = {
        root,
        clips: new ClipBlend(figure, unicorn.animations),
        springs: new SpringBones(root, (chain) => ({
          settings: {stiffness: chain.startsWith('tail') ? 330 : 1300, damping: 14, gravity: 6, wind: 1.8},
        })),
        ink,
        waited: 0,
        position,
        nth: i,
        press: tracks.press({x: position.x, z: position.z, radius: 0.45, push: 0.45, crush: 0.5}),
        own,
        yaw: random.range(0, Math.PI * 2),
        speed: 0,
        phase: random.next(),
        graze: random.next(),
      };
      this.#horses.push(horse);
      this.#group.add(root);
    });
    scene.add(this.#group);
  }

  update(delta: number, time: number, rider: Readonly<Vector3>, heading: number, eye: Readonly<Vector3>): void {
    const middle = {x: 0, z: 0};
    this.#frame++;
    this.#meet(rider, heading);
    for (const {position} of this.#horses) {
      middle.x += position.x / this.#horses.length;
      middle.z += position.z / this.#horses.length;
    }
    const dx = middle.x - rider.x;
    const dz = middle.z - rider.z;
    const away = Math.hypot(dx, dz) || 1;
    if (away < SHY && !this.#running) {
      this.#running = true;
      this.#flee(rider, middle);
    }
    if (this.#running && Math.hypot(this.#goal.x - middle.x, this.#goal.z - middle.z) < 9) {
      if (away < SHY * 1.4) this.#flee(rider, middle);
      else this.#running = false;
    }
    for (const horse of this.#horses) this.#move(horse, delta, time, rider, eye);
  }

  /** Lets go of a herd she has left far behind and has it graze anew ahead of her, off to one side: there are more horses than these on the land. */
  #meet(rider: Readonly<Vector3>, heading: number): void {
    const [first] = this.#horses;
    if (first === undefined || Math.hypot(first.position.x - rider.x, first.position.z - rider.z) < LOST) return;
    for (const turn of [0.5, -0.5, 0.9, -0.9, 0.2, -0.2]) {
      const x = rider.x + Math.sin(heading + turn) * AHEAD;
      const z = rider.z + Math.cos(heading + turn) * AHEAD;
      if (this.#land.height(x, z) < WATER_LEVEL + 3.5) continue;
      this.#goal.x = x;
      this.#goal.z = z;
      this.#running = false;
      for (const {position, own, root, springs} of this.#horses) {
        position.set(x + own.x, this.#land.height(x + own.x, z + own.z), z + own.z);
        root.position.copy(position);
        root.updateMatrixWorld(true);
        springs.reset();
      }
      return;
    }
  }

  /** Picks open ground away from the rider, to the side where there is none ahead. */
  #flee(rider: Readonly<Vector3>, middle: {x: number; z: number}): void {
    const off = Math.atan2(middle.x - rider.x, middle.z - rider.z);
    for (const turn of [0, 0.5, -0.5, 1, -1, 1.6, -1.6, 2.3, -2.3, Math.PI]) {
      const x = middle.x + Math.sin(off + turn) * SAFE;
      const z = middle.z + Math.cos(off + turn) * SAFE;
      if (this.#land.height(x, z) < WATER_LEVEL + 3 || pathDistance(x, z) < 8) continue;
      this.#goal.x = x;
      this.#goal.z = z;
      return;
    }
  }

  #move(horse: Horse, delta: number, time: number, rider: Readonly<Vector3>, eye: Readonly<Vector3>): void {
    const {position, own, clips, root, nth, press} = horse;
    const dx = this.#goal.x + own.x - position.x;
    const dz = this.#goal.z + own.z - position.z;
    const left = Math.hypot(dx, dz);
    const target = this.#running ? MathUtils.clamp(left * 0.8, 1.5, 9.5 + own.x * 0.12) : left > 3 ? 1.5 : 0;
    horse.speed += MathUtils.clamp(target - horse.speed, -6 * delta, 5 * delta);
    if (left > 1.2) horse.yaw += turnBetween(horse.yaw, Math.atan2(dx, dz)) * Math.min(1, delta * 2.2);
    const next = {
      x: position.x + Math.sin(horse.yaw) * horse.speed * delta,
      z: position.z + Math.cos(horse.yaw) * horse.speed * delta,
    };
    this.#obstacles.pushOut(next, 0.7);
    // and out of the way of the unicorn
    const rx = next.x - rider.x;
    const rz = next.z - rider.z;
    const near = Math.hypot(rx, rz);
    if (near < 2.4 && near > 0) {
      next.x = rider.x + (rx / near) * 2.4;
      next.z = rider.z + (rz / near) * 2.4;
    }
    position.set(next.x, this.#land.height(next.x, next.z), next.z);
    const seen = position.distanceTo(eye);
    root.visible = seen < 420;
    if (!root.visible) return;

    const sin = Math.sin(horse.yaw) * 0.6;
    const cos = Math.cos(horse.yaw) * 0.6;
    const front = this.#land.height(position.x + sin, position.z + cos);
    const back = this.#land.height(position.x - sin, position.z - cos);
    root.position.copy(position);
    root.rotation.set(Math.atan2(back - front, 1.2), horse.yaw, 0, 'YXZ');

    const inked = seen < INKED;
    for (const hull of horse.ink) hull.visible = inked;
    horse.waited += delta;
    if (seen > CALM && (this.#frame + nth) % 3 !== 0) return;
    const elapsed = horse.waited;
    horse.waited = 0;
    const mix = gaitsAt(horse.speed, this.#gaits);
    horse.phase = (horse.phase + mix.rate * elapsed) % 1;
    horse.graze = (horse.graze + elapsed / clips.durationOf('graze')) % 1;
    clips.pose('graze', horse.graze, mix.idle);
    for (const gait of ['walk', 'trot', 'gallop'] as const) clips.pose(gait, horse.phase, mix[gait]);
    clips.apply();
    root.updateMatrixWorld(true);
    if (seen < 90) {
      this.#air.airAt(position.x, position.z, wind);
      wind.x -= Math.sin(horse.yaw) * horse.speed * 0.5;
      wind.z -= Math.cos(horse.yaw) * horse.speed * 0.5;
      horse.springs.update(delta, time, wind);
    }
    press.x = position.x;
    press.z = position.z;
  }

  dispose(): void {
    for (const {clips} of this.#horses) clips.dispose();
    for (const material of this.#materials) material.dispose();
    this.#group.removeFromParent();
  }
}
