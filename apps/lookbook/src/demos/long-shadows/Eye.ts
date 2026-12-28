import {MathUtils, type PerspectiveCamera, Vector3} from 'three/webgpu';
import {heightAt} from './land';

/** One shot of the film that runs while nobody plays. */
interface Shot {
  readonly seconds: number;
  /** what the angles count from: the way the figure walks, or the way its shadow falls */
  readonly by: 'walk' | 'shadow';
  /** where the eye stands around the figure, from and to, in radians: 0 behind it, or out where its shadow points */
  readonly around: readonly [number, number];
  readonly distance: readonly [number, number];
  /** metres above the ground under the eye */
  readonly height: readonly [number, number];
  /** metres above the feet it looks at */
  readonly at: number;
  readonly fov: number;
}

/** The first is the picture on the poster: from the shadow side, over the shoulder, into the sun. */
export const SHOTS: readonly Shot[] = [
  {seconds: 14, by: 'shadow', around: [-0.5, -0.32], distance: [6.6, 5.4], height: [1.9, 1.75], at: 2.15, fov: 46},
  {seconds: 10, by: 'shadow', around: [1.75, 1.45], distance: [15, 13], height: [4.4, 3.6], at: 1.2, fov: 42},
  // the sun in the back: what comes over the hill behind shows on the ground before it shows itself
  {seconds: 11, by: 'shadow', around: [2.65, 2.95], distance: [9, 7.5], height: [2.9, 2.5], at: 0.9, fov: 50},
  {seconds: 9, by: 'shadow', around: [-0.12, 0.1], distance: [12, 8.5], height: [0.8, 1.0], at: 1.8, fov: 34},
  {seconds: 12, by: 'shadow', around: [2.5, 2.1], distance: [52, 60], height: [27, 35], at: 0, fov: 44},
  {seconds: 9, by: 'walk', around: [0.35, -0.25], distance: [5.4, 5], height: [2.4, 2.1], at: 1.5, fov: 50},
];

const target = new Vector3();

/** The eye: behind the walker while somebody plays, and a film of its own while nobody does. */
export class Eye {
  /** the way it looks over the ground, a turn about the up axis as that of the figure */
  yaw = 0;
  #lift = 0.2;
  #distance = 6;
  #shot = 0;
  #time = 0;
  #filming = false;
  #turnedAt = Number.NEGATIVE_INFINITY;
  readonly #look = new Vector3();

  film(shot: number): void {
    this.#shot = ((shot % SHOTS.length) + SHOTS.length) % SHOTS.length;
    this.#time = 0;
    this.#filming = false;
  }

  turn(turn: number, lift = 0): void {
    if (turn !== 0 || lift !== 0) this.#turnedAt = performance.now();
    this.yaw += turn;
    this.#lift = MathUtils.clamp(this.#lift + lift, -0.12, 1.2);
  }

  zoom(factor: number): void {
    this.#distance = MathUtils.clamp(this.#distance * factor, 3, 60);
  }

  /** `sunWay` is the angle of the sun around the horizon, counted as `yaw` is. */
  update(
    camera: PerspectiveCamera,
    {position, yaw, speed}: {position: Vector3; yaw: number; speed: number},
    sunWay: number,
    seconds: number,
    filming: boolean,
  ): void {
    if (filming) {
      this.#film(camera, position, yaw, sunWay, seconds);
      return;
    }
    if (this.#filming) {
      // whoever takes over looks on from where the film stood
      this.#filming = false;
      this.yaw = Math.atan2(position.x - camera.position.x, position.z - camera.position.z);
      this.#look.copy(position);
    }
    // it comes around behind whoever walks, but not for somebody who comes towards it
    const behind = Math.atan2(Math.sin(yaw - this.yaw), Math.cos(yaw - this.yaw));
    if (speed > 0.5 && Math.abs(behind) < 2.4 && performance.now() - this.#turnedAt > 2500) {
      this.yaw += behind * (1 - Math.exp(-seconds * 0.7));
    }
    this.#look.x = position.x;
    this.#look.z = position.z;
    this.#look.y = MathUtils.damp(this.#look.y, position.y, 8, seconds);
    const flat = Math.cos(this.#lift) * this.#distance;
    // a little to the side, so that the way ahead is free
    const [aside, ahead] = [0.55, 1.45 + this.#distance * 0.05];
    target.set(this.#look.x - Math.cos(this.yaw) * aside, this.#look.y + ahead, this.#look.z + Math.sin(this.yaw) * aside);
    this.#stand(
      camera,
      target.x - Math.sin(this.yaw) * flat,
      target.y + Math.sin(this.#lift) * this.#distance,
      target.z - Math.cos(this.yaw) * flat,
    );
    camera.lookAt(target);
    this.#open(camera, 50 + Math.min(1, speed / 5) * 5, seconds);
  }

  #stand(camera: PerspectiveCamera, x: number, y: number, z: number): void {
    camera.position.set(x, Math.max(y, heightAt(x, z) + 0.5), z);
  }

  #film(camera: PerspectiveCamera, position: Vector3, yaw: number, sunWay: number, seconds: number): void {
    this.#time += seconds;
    if (this.#time > SHOTS[this.#shot]!.seconds) this.film(this.#shot + 1);
    const cut = !this.#filming;
    this.#filming = true;
    const shot = SHOTS[this.#shot]!;
    const t = MathUtils.smoothstep(this.#time / shot.seconds, 0, 1);
    const mixed = ([from, to]: readonly [number, number]): number => MathUtils.lerp(from, to, t);
    const base = shot.by === 'walk' ? yaw : sunWay;
    this.yaw = cut
      ? base
      : this.yaw + Math.atan2(Math.sin(base - this.yaw), Math.cos(base - this.yaw)) * (1 - Math.exp(-seconds * 1.5));
    const around = this.yaw + mixed(shot.around);
    const distance = mixed(shot.distance);
    const [x, z] = [position.x - Math.sin(around) * distance, position.z - Math.cos(around) * distance];
    const y = Math.max(heightAt(x, z), position.y - 1.5) + mixed(shot.height);
    this.#stand(camera, x, cut ? y : MathUtils.damp(camera.position.y, y, 2.5, seconds), z);
    target.set(position.x, position.y + shot.at, position.z);
    if (cut) this.#look.copy(target);
    this.#look.x = target.x;
    this.#look.z = target.z;
    this.#look.y = MathUtils.damp(this.#look.y, target.y, 5, seconds);
    camera.lookAt(this.#look);
    this.#open(camera, shot.fov, cut ? 100 : seconds);
  }

  #open(camera: PerspectiveCamera, fov: number, seconds: number): void {
    camera.fov = MathUtils.damp(camera.fov, fov, 5, seconds);
    camera.updateProjectionMatrix();
  }
}
