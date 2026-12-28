import type {Terrain} from '@spearwolf/twopoint5d';
import {MathUtils, type PerspectiveCamera, Vector3} from 'three/webgpu';
import {type Ride, turnBetween} from './Ride';

/** metres between the camera and the rider */
const [NEAREST, FARTHEST] = [3.2, 16];
/** the seconds without a look after which the camera swings back behind the unicorn */
const PATIENCE = 2.2;

/** One shot of the film that runs while nobody rides: where the camera stands around the rider, from and to. */
interface Shot {
  readonly seconds: number;
  /** the side it stands on against the way she rides, in radians; 0 behind her */
  readonly yaw: readonly [number, number];
  readonly distance: readonly [number, number];
  /** metres above the ground under it */
  readonly height: readonly [number, number];
  readonly fov: number;
  /** metres it looks ahead of the rider */
  readonly ahead: number;
}

const SHOTS: readonly Shot[] = [
  {seconds: 9, yaw: [0.55, 0.15], distance: [7, 5.6], height: [2.6, 2.3], fov: 50, ahead: 2},
  {seconds: 7, yaw: [1.75, 1.35], distance: [6.4, 5], height: [1.1, 1.5], fov: 42, ahead: 1.2},
  {seconds: 7, yaw: [2.75, 2.35], distance: [6.5, 4.4], height: [1.5, 2.1], fov: 36, ahead: 0.6},
  {seconds: 9, yaw: [-0.5, -0.9], distance: [16, 24], height: [6, 13], fov: 50, ahead: 5},
  {seconds: 7, yaw: [-1.2, -1.7], distance: [4.4, 4], height: [2.2, 2.3], fov: 34, ahead: 0.5},
  {seconds: 8, yaw: [0.12, -0.12], distance: [4.2, 6.5], height: [2.9, 2.5], fov: 54, ahead: 5},
];

const target = new Vector3();
const place = new Vector3();

/** The eye behind the rider: turned by the mouse, drawn in over her shoulder with the bow, and a film of its own while nobody plays. */
export class RideCamera {
  /** the way it looks over the ground, in the measure of `Ride#yaw` */
  yaw = Math.PI;
  /** up is positive */
  pitch = -0.1;
  distance = 6;
  readonly #land: Terrain;
  readonly #look = new Vector3();
  #fov = 50;
  #shoulder = 0;
  #idle = 0;
  #shot = 0;
  #shotTime = 0;
  #filming = false;

  constructor(land: Terrain) {
    this.#land = land;
  }

  /** Starts the film from its first shot, or from `shot`. */
  film(shot = 0): void {
    this.#shot = shot % SHOTS.length;
    this.#shotTime = 0;
  }

  update(
    camera: PerspectiveCamera,
    ride: Ride,
    delta: number,
    look: {x: number; y: number; wheel: number},
    filming: boolean,
  ): void {
    if (filming) {
      this.#film(camera, ride, delta);
      this.#filming = true;
      return;
    }
    if (this.#filming) {
      // the player takes over: behind the unicorn, at once
      this.#filming = false;
      this.yaw = ride.yaw;
      this.pitch = -0.1;
      this.#look.copy(ride.heart(target));
    }
    this.yaw -= look.x;
    this.pitch = MathUtils.clamp(this.pitch - look.y, -0.9, 0.55);
    this.distance = MathUtils.clamp(this.distance * Math.exp(look.wheel * 0.0012), NEAREST, FARTHEST);
    this.#idle = look.x !== 0 || look.y !== 0 || ride.aiming ? 0 : this.#idle + delta;
    if (this.#idle > PATIENCE && ride.speed > 1) {
      const back = turnBetween(this.yaw, ride.yaw);
      this.yaw += back * (1 - Math.exp(-delta * 1.1));
      this.pitch = MathUtils.damp(this.pitch, -0.1, 0.8, delta);
    }

    this.#shoulder = MathUtils.damp(this.#shoulder, ride.aiming ? 1 : 0, 7, delta);
    const distance = MathUtils.lerp(this.distance, Math.min(this.distance, 3.9), this.#shoulder);
    ride.heart(target);
    // to the right of her while she aims, so that the arrow flies through the free half of the picture
    const side = MathUtils.lerp(0, 0.85, this.#shoulder);
    target.x -= Math.cos(this.yaw) * side;
    target.z += Math.sin(this.yaw) * side;
    target.y += MathUtils.lerp(0.1, 0.42, this.#shoulder);
    if (this.#look.lengthSq() === 0) this.#look.copy(target);
    this.#look.x = target.x;
    this.#look.z = target.z;
    // the steps of the unicorn do not shake the picture
    this.#look.y = MathUtils.damp(this.#look.y, target.y, 9, delta);

    const flat = Math.cos(this.pitch) * distance;
    place.set(
      this.#look.x - Math.sin(this.yaw) * flat,
      this.#look.y - Math.sin(this.pitch) * distance,
      this.#look.z - Math.cos(this.yaw) * flat,
    );
    place.y = Math.max(place.y, this.#land.height(place.x, place.z) + 0.55);
    camera.position.copy(place);
    camera.lookAt(
      this.#look.x + Math.sin(this.yaw) * 4,
      this.#look.y + Math.tan(this.pitch) * 4 + 0.15,
      this.#look.z + Math.cos(this.yaw) * 4,
    );
    const fast = Math.min(1, ride.speed / 11);
    this.#zoom(camera, MathUtils.lerp(50 + 9 * fast, 40, this.#shoulder), delta);
  }

  #film(camera: PerspectiveCamera, ride: Ride, delta: number): void {
    this.#shotTime += delta;
    let shot = SHOTS[this.#shot]!;
    const cut = this.#shotTime > shot.seconds || !this.#filming;
    if (this.#shotTime > shot.seconds) {
      this.film(this.#shot + 1);
      shot = SHOTS[this.#shot]!;
    }
    const t = MathUtils.smootherstep(this.#shotTime / shot.seconds, 0, 1);
    const mixed = ([from, to]: readonly [number, number]): number => MathUtils.lerp(from, to, t);
    // the rider turns under the camera, the camera follows more slowly
    this.yaw = cut ? ride.yaw : this.yaw + turnBetween(this.yaw, ride.yaw) * (1 - Math.exp(-delta * 1.4));
    const around = this.yaw + mixed(shot.yaw);
    const distance = mixed(shot.distance);
    ride.heart(target);
    place.set(target.x - Math.sin(around) * distance, 0, target.z - Math.cos(around) * distance);
    const ground = Math.max(this.#land.height(place.x, place.z), ride.position.y - 1.2);
    const height = ground + mixed(shot.height);
    place.y = cut ? height : MathUtils.damp(camera.position.y, height, 3, delta);
    camera.position.copy(place);
    target.x += Math.sin(ride.yaw) * shot.ahead;
    target.z += Math.cos(ride.yaw) * shot.ahead;
    target.y -= 0.2;
    if (cut) this.#look.copy(target);
    this.#look.x = MathUtils.damp(this.#look.x, target.x, 14, delta);
    this.#look.y = MathUtils.damp(this.#look.y, target.y, 5, delta);
    this.#look.z = MathUtils.damp(this.#look.z, target.z, 14, delta);
    camera.lookAt(this.#look);
    if (cut) this.#fov = shot.fov;
    this.#zoom(camera, shot.fov, delta);
  }

  #zoom(camera: PerspectiveCamera, fov: number, delta: number): void {
    this.#fov = MathUtils.damp(this.#fov, fov, 5, delta);
    if (Math.abs(camera.fov - this.#fov) < 0.01) return;
    camera.fov = this.#fov;
    camera.updateProjectionMatrix();
  }
}
