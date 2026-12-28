import {bakeImpostor, ImpostorField, type ImpostorSheet, impostorLight} from '@spearwolf/twopoint5d';
import {normalWorld, positionWorld, texture, uv, vec2} from 'three/tsl';
import {
  type BufferGeometry,
  Mesh,
  MeshBasicNodeMaterial,
  MeshStandardMaterial,
  type Texture,
  type Vector3,
  type WebGPURenderer,
} from 'three/webgpu';
import type {Ink, N} from './ink';
import {heightAt} from './land';
import {poseAfter} from './poses';

/** the drawings of a step: each is a species of the field, and a walker goes from one to the next */
export const POSES = 8;
/** the pictures of a sheet along each side, and the texels of each: 24 sheets take some 200 MB */
const BAKE = {views: 8, cellSize: 128} as const;

/** One of the three who come: the poses of a step and the metres it carries them. */
export interface Cast {
  readonly name: string;
  readonly poses: readonly BufferGeometry[];
  readonly map: Texture;
  readonly stride: number;
}

type Handle = ReturnType<ImpostorField['createInstance']>;

interface Walker {
  readonly who: number;
  readonly scale: number;
  readonly pace: number;
  x: number;
  z: number;
  yaw: number;
  /** the metres it has come so far, which say the pose */
  way: number;
  pose: number;
  handle: Handle;
  /** the wandering: where it turns while it sees nobody */
  drift: number;
  hunts: boolean;
}

/** Where they look for somebody, and who is there to be seen. */
export interface Prey {
  readonly at: Readonly<Vector3>;
  /** stands in the light */
  readonly seen: boolean;
}

const TAU = Math.PI * 2;
/** how far one of them sees somebody who stands in the light, in metres */
const SIGHT = 80;
/** where a new one comes from, in metres around the walker, and where it is given up */
const [FROM, TO, LOST] = [55, 150, 210];

const turnBetween = (from: number, to: number): number => {
  const turn = (((to - from) % TAU) + TAU) % TAU;
  return turn > Math.PI ? turn - TAU : turn;
};

/**
 * The dead: a crowd in one `ImpostorField`, models near and impostors far off, which casts into the map of the shadows
 * as a whole. They are drawn as a comic draws a walk, in eight poses, each held until the next: a pose is a species, and
 * a step frees the object of one and creates that of the next in its place.
 */
export class Dead {
  readonly field: ImpostorField;
  readonly #cast: readonly Cast[];
  readonly #sheets: ImpostorSheet[] = [];
  readonly #materials: {dispose(): void}[] = [];
  readonly #walkers: Walker[] = [];
  readonly #ink: Ink;
  /** how far off the nearest of them is, in metres */
  closest = Number.POSITIVE_INFINITY;
  /** the push of the wrecks and rocks on whoever walks into them */
  pushOut: (at: {x: number; z: number}, girth: number) => void = () => {};

  static async rise(renderer: WebGPURenderer, ink: Ink, cast: readonly Cast[], breathe: () => Promise<boolean>): Promise<Dead> {
    const dead = new Dead(ink, cast);
    try {
      for (const {name, poses, map} of cast) {
        // the sheet holds the drawing without a light, and one material draws the models of all eight poses
        const plain = new MeshStandardMaterial({map});
        const inked = dead.#draw(map);
        dead.#materials.push(plain, inked);
        for (let pose = 0; pose < POSES; pose++) {
          const sheet = await bakeImpostor(renderer, new Mesh(poses[pose]!, plain), BAKE);
          dead.#sheets.push(sheet);
          dead.field.addSpecies(`${name}-${pose}`, {sheet, parts: [{geometry: poses[pose]!, material: inked}]});
        }
        if (!(await breathe())) break;
      }
    } catch (error) {
      dead.dispose();
      throw error;
    }
    return dead;
  }

  private constructor(ink: Ink, cast: readonly Cast[]) {
    this.#ink = ink;
    this.#cast = cast;
    this.field = new ImpostorField({
      // a hundred and fifty objects of 24 species: large squares, or every one of them would be a draw call of its own
      chunkSize: 600,
      nearLimit: 40,
      texelZoom: 1.2,
      // the ink of the models, on the impostors as well: nobody sees one turn into the other
      spriteFeatures: [impostorLight({shade: (paint: N, normal: N) => ink.haze(ink.drawn(paint, normal), positionWorld)})],
    });
  }

  #draw(map: Texture): MeshBasicNodeMaterial {
    const material = new MeshBasicNodeMaterial({fog: false});
    const streaks: N = this.#ink.streaks((uv() as N).mul(vec2(3, 3)));
    material.colorNode = this.#ink.haze(this.#ink.drawn(texture(map, uv()).rgb, normalWorld, {streaks})) as never;
    return material;
  }

  /** How many are on to somebody. */
  get hunting(): number {
    return this.#walkers.reduce((sum, {hunts}) => sum + (hunts ? 1 : 0), 0);
  }

  /** Has `count` of them walk the plain around `prey`, coming out of the direction `sunWay`, in packs. */
  gather(count: number, {at}: Prey, sunWay: number): void {
    while (this.#walkers.length > count) this.field.freeInstance(this.#walkers.pop()!.handle);
    while (this.#walkers.length < count) {
      // some are there already when the page opens, the rest are still behind the hills
      this.#pack(Math.min(count - this.#walkers.length, 5 + Math.floor(Math.random() * 9)), at, sunWay);
    }
  }

  /** Scatters all of them anew. */
  scatter(prey: Prey, sunWay: number): void {
    const count = this.#walkers.length;
    this.gather(0, prey, sunWay);
    this.gather(count, prey, sunWay);
  }

  #pack(size: number, {x, z}: Readonly<Vector3>, sunWay: number): void {
    const [px, pz] = this.#start(x, z, sunWay);
    for (let i = 0; i < size; i++) {
      const [wx, wz] = [px + (Math.random() - 0.5) * 26, pz + (Math.random() - 0.5) * 26];
      const who = Math.floor(Math.random() * this.#cast.length);
      const scale = 0.93 + Math.random() * 0.16;
      const yaw = Math.atan2(x - wx, z - wz) + (Math.random() - 0.5);
      const way = Math.random() * 10;
      const pose = poseAfter(way, this.#cast[who]!.stride, POSES);
      const handle = this.field.createInstance(this.#species(who, pose), {x: wx, y: heightAt(wx, wz), z: wz, yaw, scale});
      this.#walkers.push({
        who,
        scale,
        pace: 0.62 + Math.random() * 0.5,
        x: wx,
        z: wz,
        yaw,
        way,
        pose,
        handle,
        drift: Math.random() * TAU,
        hunts: false,
      });
    }
  }

  /** A place to come from: most of them out of the light, so that their shadows arrive before they do. */
  #start(x: number, z: number, sunWay: number): [number, number] {
    const way = sunWay + (Math.random() < 0.7 ? (Math.random() - 0.5) * 2 : Math.random() * TAU);
    const away = FROM + Math.random() * (TO - FROM);
    return [x + Math.cos(way) * away, z + Math.sin(way) * away];
  }

  #species(who: number, pose: number): string {
    return `${this.#cast[who]!.name}-${pose}`;
  }

  /** Bends `way` around those who are near `at`, as somebody walks who wants to live. */
  shun({x, z}: Readonly<Vector3>, way: Vector3): void {
    for (const walker of this.#walkers) {
      const [dx, dz] = [x - walker.x, z - walker.z];
      const away = Math.hypot(dx, dz);
      if (away > 11 || away === 0) continue;
      const push = ((11 - away) / 11) ** 2 * 2.2;
      way.x += (dx / away) * push;
      way.z += (dz / away) * push;
    }
  }

  /** Lets everybody walk for `seconds`. Answers whether one of them has reached who they are after. */
  update(prey: Prey, seconds: number, sunWay: number): boolean {
    let caught = false;
    this.closest = Number.POSITIVE_INFINITY;
    const {x, z} = prey.at;
    for (const walker of this.#walkers) {
      let [dx, dz] = [x - walker.x, z - walker.z];
      let away = Math.hypot(dx, dz);
      if (away > LOST) {
        [walker.x, walker.z] = this.#start(x, z, sunWay);
        [dx, dz] = [x - walker.x, z - walker.z];
        away = Math.hypot(dx, dz);
        walker.yaw = Math.atan2(dx, dz);
      }
      this.closest = Math.min(this.closest, away);
      // what stands in the light they see; what stands in the shadow they pass by, unless they walk into it
      walker.hunts = prey.seen ? away < SIGHT : away < 2.2;
      walker.drift += (Math.random() - 0.5) * seconds * 1.6;
      // far off they come nearer all the same, as if they smelled something, but none keeps the way for long
      const wanted = walker.hunts
        ? Math.atan2(dx, dz)
        : away > SIGHT * 0.7
          ? Math.atan2(dx, dz) + Math.sin(walker.drift)
          : walker.drift;
      walker.yaw += turnBetween(walker.yaw, wanted) * Math.min(1, seconds * (walker.hunts ? 1.3 : 0.5));
      const step = walker.pace * walker.scale * (walker.hunts ? 1.35 : 0.8) * seconds;
      walker.way += step;
      walker.x += Math.sin(walker.yaw) * step;
      walker.z += Math.cos(walker.yaw) * step;
      this.#keepApart(walker);
      this.pushOut(walker, 0.35);
      if (walker.hunts && away < 0.85) caught = true;

      const pose = poseAfter(walker.way, this.#cast[walker.who]!.stride, POSES);
      const y = heightAt(walker.x, walker.z);
      if (pose !== walker.pose) {
        walker.pose = pose;
        this.field.freeInstance(walker.handle);
        const {x: atX, z: atZ, yaw, scale} = walker;
        walker.handle = this.field.createInstance(this.#species(walker.who, pose), {x: atX, y, z: atZ, yaw, scale});
      } else if (away < 45) {
        // near by they glide between two drawings; far off nobody sees that they do not
        walker.handle.setPosition(walker.x, y, walker.z);
        walker.handle.yaw = walker.yaw;
      }
    }
    return caught;
  }

  #keepApart(walker: Walker): void {
    for (const other of this.#walkers) {
      const [dx, dz] = [walker.x - other.x, walker.z - other.z];
      const square = dx * dx + dz * dz;
      if (square > 0.8 || square === 0) continue;
      const away = Math.sqrt(square);
      walker.x += (dx / away) * (0.9 - away) * 0.3;
      walker.z += (dz / away) * (0.9 - away) * 0.3;
    }
  }

  dispose(): void {
    // the field first, then what it drew with
    this.field.dispose();
    for (const sheet of this.#sheets) sheet.dispose();
    for (const material of this.#materials) material.dispose();
  }
}
