import type {Terrain} from '@spearwolf/twopoint5d';
import type {GLTF} from 'three/addons/loaders/GLTFLoader.js';
import {type Bone, Group, type Material, MathUtils, type Object3D, Quaternion, Vector3} from 'three/webgpu';
import type {Atmosphere} from './atmosphere';
import {WIND} from './atmosphere';
import type {Reins} from './Controls';
import {ClipBlend, dress} from './figures';
import {speedOfDraw} from './flight';
import {type Gaits, type GaitMix, gaitsAt, type Hoof, HOOVES, landingsBetween} from './gait';
import {WATER_LEVEL} from './landscape';
import {type SpringBall, SpringBones, type SpringSettings} from './SpringBones';
import type {Trail} from './Trail';

/** half the way between the hooves in front and behind, in metres */
const HALF_STEP = 0.62;
const UP = new Vector3(0, 1, 0);

/** the seconds from the quiver to the cheek, and from there to the full draw */
const DRAW_SECONDS = 0.6;
const CHARGE_SECONDS = 0.9;
const RELEASE_SECONDS = 0.5;

/** how loose parts hang, by the first letters of their chain */
const SPRINGS: readonly (readonly [string, SpringSettings])[] = [
  ['tail', {stiffness: 700, damping: 18, gravity: 10, wind: 1.7}],
  ['mane', {stiffness: 1300, damping: 18, gravity: 6, wind: 3.4}],
  ['forelock', {stiffness: 1500, damping: 20, gravity: 6, wind: 2}],
  ['braid', {stiffness: 420, damping: 12, gravity: 9, wind: 0.8}],
  ['hair', {stiffness: 460, damping: 13, gravity: 7, wind: 2.8}],
  ['cape', {stiffness: 340, damping: 14, gravity: 7, wind: 3.4}],
];

/** how something that can be stood on the ground and run into blocks the way */
export interface Obstacles {
  /** Pushes a place out of what stands there; answers whether it had to. */
  pushOut(place: {x: number; z: number}, radius: number): boolean;
}

const at = new Vector3();
const turn = new Quaternion();
const parentTurn = new Quaternion();
const apparent = new Vector3();

/** The angle from `from` to `to`, the short way round, -π to π. */
export const turnBetween = (from: number, to: number): number => {
  const d = (to - from) % (Math.PI * 2);
  return d > Math.PI ? d - Math.PI * 2 : d < -Math.PI ? d + Math.PI * 2 : d;
};

/**
 * The shieldmaiden on her unicorn: where they are, how fast, which gaits the legs mix, what the hooves leave in the
 * grass, and the bow. The page steers it by {@link Reins} and asks it for its place.
 */
export class Ride {
  readonly root = new Group();
  readonly position = new Vector3();
  /** the way the unicorn faces, about the up axis; 0 looks towards +z */
  yaw = Math.PI;
  /** metres a second */
  speed = 0;
  /** how far the bow is drawn, 0 to 1; 0 while the arrow is still on its way to the cheek */
  drawn = 0;
  aiming = false;
  mix: GaitMix;

  readonly #tilt = new Group();
  readonly #land: Terrain;
  readonly #trail: Trail;
  readonly #obstacles: Obstacles;
  readonly #gaits: Gaits;
  readonly #horse: ClipBlend;
  readonly #rider: ClipBlend;
  readonly #springs: SpringBones;
  readonly #hooves: Partial<Record<Hoof, Object3D>> = {};
  readonly #spine: Bone[] = [];
  readonly #materials: Material[];
  /** the arrow between string and bow, and the bone of the string its nock lies on */
  readonly #held: Object3D | undefined;
  readonly #nock: Object3D | undefined;
  readonly #grip: Object3D;
  #phase = 0;
  #idlePhase = 0;
  #pitch = 0;
  #roll = 0;
  #turning = 0;
  #aimWeight = 0;
  #aimYaw = 0;
  #drawTime = -1;
  #releaseTime = -1;
  #rearTime = -1;
  /** called as a hoof lands: `hard` is 0 at a walk and 1 at a full gallop */
  onLanding: ((place: Vector3, hard: number) => void) | undefined;
  /** called as the string is let go: where the arrow starts and how fast it flies */
  onRelease: ((from: Vector3, speed: number) => void) | undefined;

  constructor(
    {unicorn, maiden, gaits}: {unicorn: GLTF; maiden: GLTF | undefined; gaits: Gaits},
    {land, air, trail, obstacles}: {land: Terrain; air: Atmosphere; trail: Trail; obstacles: Obstacles},
  ) {
    this.#land = land;
    this.#trail = trail;
    this.#obstacles = obstacles;
    this.#gaits = gaits;
    this.mix = gaitsAt(0, gaits);
    this.root.add(this.#tilt);
    this.#tilt.add(unicorn.scene);
    this.#materials = dress(unicorn.scene, air);
    for (const hoof of HOOVES) this.#hooves[hoof] = unicorn.scene.getObjectByName(`hoof_${hoof}`);
    this.#horse = new ClipBlend(unicorn.scene, unicorn.animations);

    const seat = unicorn.scene.getObjectByName('seat');
    if (seat === undefined) throw new Error('unicorn.glb has no bone named seat');
    if (maiden) {
      this.#materials.push(...dress(maiden.scene, air));
      seat.add(maiden.scene);
      maiden.scene.traverse((object) => {
        if ((object as Bone).isBone && /^(spine|chest|upper_?chest)/i.test(object.name)) this.#spine.push(object as Bone);
      });
      this.#held = maiden.scene.getObjectByName('arrow');
      if (this.#held) {
        this.#held.visible = false;
        this.root.add(this.#held);
      }
      this.#nock = maiden.scene.getObjectByName('string_nock');
    }
    this.#rider = new ClipBlend(maiden?.scene ?? new Group(), maiden?.animations ?? []);
    this.#grip = maiden?.scene.getObjectByName('arrow_rest') ?? maiden?.scene.getObjectByName('bow_grip') ?? seat;

    // the balls the loose parts stay out of: the back of the rider and the croup and flanks under her
    const balls: SpringBall[] = [];
    const chest = this.#spine.at(-1);
    if (chest) balls.push({bone: chest, offset: new Vector3(0, 0.06, -0.02), radius: 0.19});
    balls.push({bone: seat, offset: new Vector3(0, -0.24, -0.42), radius: 0.34});
    balls.push({bone: seat, offset: new Vector3(0, 0.08, -0.02), radius: 0.2});
    this.#springs = new SpringBones(this.root, (chain) => {
      const found = SPRINGS.find(([start]) => chain.startsWith(start));
      return found && {settings: found[1], balls: /^(hair|cape)/.test(chain) ? balls : []};
    });
  }

  /** Puts the two down at a place, at rest. */
  place(x: number, z: number, yaw: number): void {
    this.position.set(x, this.#land.height(x, z), z);
    this.yaw = yaw;
    this.speed = 0;
    this.#stand(1);
    this.root.updateMatrixWorld(true);
    this.#springs.reset();
  }

  /** the point between the shoulders of the rider the camera looks at */
  heart(out: Vector3): Vector3 {
    return out.set(this.position.x, this.position.y + 2.05, this.position.z);
  }

  /** Has the unicorn rise on its hind legs, if it stands or walks. */
  rear(): void {
    if (this.#rearTime < 0 && this.speed < 5 && this.#horse.has('rear')) this.#rearTime = 0;
  }

  /** `viewYaw` is the way the camera looks, which the reins and the bow go by. */
  update(delta: number, time: number, reins: Reins, viewYaw: number, gust: number): void {
    this.#steer(delta, reins, viewYaw);
    this.#stand(1 - Math.exp(-delta * 9));
    this.#bow(delta, reins.draw, viewYaw);
    this.#pose(delta, time);
    this.root.updateMatrixWorld(true);

    // the air the strands feel: the wind over the land and the ride against it
    apparent.set(WIND.x, 0, WIND.y).multiplyScalar(1.2 + 3.4 * gust);
    apparent.x -= Math.sin(this.yaw) * this.speed * 0.95;
    apparent.z -= Math.cos(this.yaw) * this.speed * 0.95;
    this.#springs.update(delta, time, apparent);
    if (this.#held?.visible && this.#nock) {
      // from the string over the rest on the bow
      this.root.worldToLocal(this.#nock.getWorldPosition(this.#held.position));
      this.#held.lookAt(this.#grip.getWorldPosition(at));
      this.#held.updateMatrixWorld();
    }
  }

  #steer(delta: number, {x, y, gallop}: Reins, viewYaw: number): void {
    const wish = Math.min(1, Math.hypot(x, y));
    const rearing = this.#rearTime >= 0;
    const top = this.#gaits[gallop ? 'gallop' : 'trot'].speed;
    let target = rearing ? 0 : wish * top;
    let turning = 0;
    if (wish > 0.05 && !rearing) {
      const off = turnBetween(this.yaw, viewYaw - Math.atan2(x, y));
      const limit = MathUtils.lerp(2.9, 1.5, Math.min(1, this.speed / 11));
      turning = MathUtils.clamp(off * 3.2, -limit, limit);
      // a horse that is to turn right round slows down for it
      target *= MathUtils.lerp(1, 0.35, MathUtils.smoothstep(Math.abs(off), 0.9, 2.4));
    }
    this.#turning = MathUtils.damp(this.#turning, turning, 7, delta);
    this.yaw += this.#turning * delta;
    const change = (target > this.speed ? 4.6 : 6.5) * delta;
    this.speed += MathUtils.clamp(target - this.speed, -change, change);

    const next = {
      x: this.position.x + Math.sin(this.yaw) * this.speed * delta,
      z: this.position.z + Math.cos(this.yaw) * this.speed * delta,
    };
    if (this.#obstacles.pushOut(next, 0.75)) this.speed = Math.min(this.speed, 5);
    const {x: nx, z: nz} = next;
    const depth = WATER_LEVEL - this.#land.height(nx, nz);
    if (depth > 0.35) {
      // a unicorn wades, it does not swim: it turns up the bank by itself
      this.speed = Math.min(this.speed, 2.2);
      const uphillX = this.#land.height(nx + 2, nz) - this.#land.height(nx - 2, nz);
      const uphillZ = this.#land.height(nx, nz + 2) - this.#land.height(nx, nz - 2);
      this.yaw += turnBetween(this.yaw, Math.atan2(uphillX, uphillZ)) * Math.min(1, delta * 2.4);
      if (depth > 0.8 && this.#land.height(this.position.x, this.position.z) > this.#land.height(nx, nz)) return;
    }
    this.position.x = next.x;
    this.position.z = next.z;
  }

  /** Stands the body on the slope between the fore and the hind hooves and leans it into the turn. */
  #stand(share: number): void {
    const {x, z} = this.position;
    const sin = Math.sin(this.yaw) * HALF_STEP;
    const cos = Math.cos(this.yaw) * HALF_STEP;
    const front = this.#land.height(x + sin, z + cos);
    const back = this.#land.height(x - sin, z - cos);
    this.position.y = MathUtils.lerp(this.position.y, (front + back) / 2, Math.max(share, 0.35));
    this.#pitch = MathUtils.lerp(this.#pitch, Math.atan2(back - front, HALF_STEP * 2), share);
    this.#roll = MathUtils.lerp(this.#roll, -this.#turning * Math.min(1, this.speed / 9) * 0.16, share);
    this.root.position.copy(this.position);
    this.root.rotation.y = this.yaw;
    this.#tilt.rotation.set(this.#pitch, 0, this.#roll);
  }

  #bow(delta: number, draw: boolean, viewYaw: number): void {
    if (this.#releaseTime >= 0) {
      this.#releaseTime += delta;
      if (this.#releaseTime > RELEASE_SECONDS) this.#releaseTime = -1;
    }
    if (draw && this.#drawTime < 0 && this.#releaseTime < 0) this.#drawTime = 0;
    if (this.#drawTime >= 0) {
      this.#drawTime += delta;
      const ready = this.#drawTime >= DRAW_SECONDS;
      this.drawn = ready ? Math.min(1, 0.15 + (this.#drawTime - DRAW_SECONDS) / CHARGE_SECONDS) : 0;
      // a tap still shoots, once the arrow is at the cheek
      if (!draw && ready) {
        this.#grip.getWorldPosition(at);
        this.onRelease?.(at, speedOfDraw(this.drawn));
        this.#drawTime = -1;
        this.drawn = 0;
        this.#releaseTime = 0;
      }
    }
    this.aiming = this.#drawTime >= 0;
    const busy = this.aiming || this.#releaseTime >= 0;
    this.#aimWeight = MathUtils.damp(this.#aimWeight, busy ? 1 : 0, busy ? 14 : 7, delta);
    const wanted = busy ? MathUtils.clamp(turnBetween(this.yaw, viewYaw), -1.9, 1.9) : 0;
    this.#aimYaw = MathUtils.damp(this.#aimYaw, wanted, 9, delta);
    if (this.#held) this.#held.visible = this.#drawTime > DRAW_SECONDS * 0.56;
  }

  #pose(delta: number, time: number): void {
    const mix = gaitsAt(this.speed, this.#gaits);
    this.mix = mix;
    const before = this.#phase;
    this.#phase = (this.#phase + mix.rate * delta) % 1;
    this.#idlePhase = (this.#idlePhase + delta / this.#horse.durationOf('idle')) % 1;

    let calm = 1;
    if (this.#rearTime >= 0) {
      this.#rearTime += delta / this.#horse.durationOf('rear');
      if (this.#rearTime >= 1) this.#rearTime = -1;
      else calm = 1 - MathUtils.smoothstep(Math.min(this.#rearTime, 1 - this.#rearTime), 0, 0.12);
    }
    this.#horse.pose('rear', Math.max(0, this.#rearTime), 1 - calm);
    this.#horse.pose('idle', this.#idlePhase, mix.idle * calm);
    this.#rider.pose('ride_idle', this.#idlePhase, mix.idle);
    for (const name of ['walk', 'trot', 'gallop'] as const) {
      this.#horse.pose(name, this.#phase, mix[name] * calm);
      this.#rider.pose(`ride_${name}`, this.#phase, mix[name]);
    }
    this.#horse.apply();

    // the bow lies over the seat: its clips hold only the upper body, which their weight takes from the ride below
    const over = this.#aimWeight / Math.max(0.02, 1 - this.#aimWeight);
    const drawing = this.#drawTime >= 0 && this.#drawTime < DRAW_SECONDS;
    const holding = this.#drawTime >= DRAW_SECONDS;
    this.#rider.pose('aim_draw', Math.min(1, Math.max(0, this.#drawTime / DRAW_SECONDS)), drawing ? over : 0);
    this.#rider.pose('aim_hold', time % 1, holding ? over : 0);
    this.#rider.pose(
      'aim_release',
      this.#releaseTime >= 0 ? this.#releaseTime / RELEASE_SECONDS : 1,
      drawing || holding ? 0 : over,
    );
    this.#rider.apply();
    this.#twist();
    this.root.updateMatrixWorld(true);

    const hard = Math.min(1, this.speed / this.#gaits.gallop.speed);
    if (mix.idle < 0.6) {
      for (const hoof of landingsBetween(before, this.#phase, this.#gaits[mix.lead])) {
        const bone = this.#hooves[hoof];
        if (bone === undefined) continue;
        bone.getWorldPosition(at);
        this.#trail.leave({x: at.x, z: at.z, yaw: this.yaw, radius: 0.17, push: 0.4, crush: 1, soil: 1, life: 70});
        // the grass between the prints stays bent for a while: the way she came
        this.#trail.leave({
          x: at.x,
          z: at.z,
          yaw: this.yaw,
          radius: 0.52,
          push: 0.34,
          crush: 0.5 + 0.25 * hard,
          soil: 0,
          life: 40,
        });
        this.onLanding?.(at, hard);
      }
    }
    // what stands in the grass right now: the legs and the breast that parts it
    HOOVES.forEach((hoof, slot) => {
      const bone = this.#hooves[hoof];
      if (bone === undefined) return;
      bone.getWorldPosition(at);
      const low = 1 - MathUtils.smoothstep(at.y - this.#land.height(at.x, at.z), 0.1, 0.6);
      this.#trail.press(slot, {
        x: at.x,
        z: at.z,
        yaw: this.yaw,
        radius: 0.2,
        push: 0.75 * low,
        crush: 0.6 * low,
        soil: 0,
        life: 1e6,
      });
    });
    this.#trail.press(4, {
      x: this.position.x + Math.sin(this.yaw) * 0.3,
      z: this.position.z + Math.cos(this.yaw) * 0.3,
      yaw: this.yaw,
      radius: 0.42,
      push: 0.35 + 0.3 * hard,
      crush: 0.25,
      soil: 0,
      life: 1e6,
    });
  }

  /** Turns the upper body of the rider towards where the bow aims, an even share in every bone of the spine. */
  #twist(): void {
    if (Math.abs(this.#aimYaw) < 0.001 || this.#spine.length === 0) return;
    const share = this.#aimYaw / this.#spine.length;
    for (const bone of this.#spine) {
      bone.parent!.updateWorldMatrix(true, false);
      bone.parent!.getWorldQuaternion(parentTurn);
      turn.setFromAxisAngle(UP, share);
      // the turn about the up axis of the world, written in the space of the parent
      bone.quaternion.premultiply(parentTurn.clone().invert().multiply(turn).multiply(parentTurn));
    }
  }

  dispose(): void {
    this.#horse.dispose();
    this.#rider.dispose();
    for (const material of this.#materials) material.dispose();
    this.root.removeFromParent();
  }
}
