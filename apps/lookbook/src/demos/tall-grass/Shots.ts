import {CameraRig, type Stage2D} from '@spearwolf/twopoint5d';
import {MathUtils, PerspectiveCamera, Vector3} from 'three/webgpu';
import type {Comber} from './Comber';
import {heightAt, insideHouse, inTheWay, keepOut} from './plan';
import type {Walker} from './Walker';

/**
 * `follow` behind the scavenger, over the grass or down in it, `low` before them between the blades, `high` over the gardens,
 * `hunter` over the back of the nearest comber, `long` from two gardens off through a long lens
 */
export type Shot = 'follow' | 'low' | 'high' | 'hunter' | 'long';

const {damp, lerp, clamp} = MathUtils;
const [NEAR, FAR] = [0.12, 5000];
const {sin, cos, atan2, hypot} = Math;

/** Where the camera of a shot stands that keeps to one side of the scavenger. */
const placeOf = (shot: 'low' | 'long', side: number, x: number, z: number, yaw: number): [x: number, z: number] => {
  if (shot === 'long') return [x + 31 * side, z + 15];
  const [s, c] = [sin(yaw), cos(yaw)];
  return [x + s * 4.6 + c * 1.5 * side, z + c * 4.6 - s * 1.5 * side];
};

/** The cameras: each has a place of its own in every frame, and a `CameraRig` cuts or flies from one to the next. */
export class Shots {
  /** where one looks, in radians: around, and down */
  look = Math.PI;
  tilt = 0.1;
  /** the camera breathes no more */
  calm = false;
  readonly #rig: CameraRig;
  readonly #cameras: Record<Shot, PerspectiveCamera>;
  readonly #at = new Vector3();
  readonly #eye = {x: 0, z: 0};
  #shot: Shot = 'follow';
  #low = 0;
  #time = 0;
  #fear = 0;
  #side = 1;
  #cut = false;
  readonly #hunter = new Vector3();

  constructor(stage: Stage2D) {
    this.#rig = new CameraRig(stage, {pitchLimit: Math.PI / 2});
    const camera = (fov: number) => new PerspectiveCamera(fov, 16 / 9, NEAR, FAR);
    this.#cameras = {follow: camera(52), low: camera(44), high: camera(42), hunter: camera(46), long: camera(19)};
    void this.#rig.moveTo(this.#cameras.follow, 0);
  }

  get shot(): Shot {
    return this.#shot;
  }

  /** where the camera stands */
  get eye(): Vector3 {
    return this.#cameras[this.#shot].position;
  }

  /** Shows another shot: cut, or flown to within `seconds`. */
  show(shot: Shot, seconds = 0): void {
    if (shot === this.#shot) return;
    this.#shot = shot;
    this.#cut = true;
    void this.#rig.moveTo(this.#cameras[shot], seconds);
  }

  /** `near` is the comber next to the scavenger, `dread` how close it is, 0 to 1. */
  update(walker: Walker, near: Comber, dread: number, seconds: number): void {
    this.#time += seconds;
    this.#low = damp(this.#low, walker.isDown ? 1 : walker.crouched ? 0.85 : 0, 5.5, seconds);
    this.#fear = damp(this.#fear, dread, 2, seconds);
    this.#follow(walker);
    this.#film(walker, near, seconds);
    this.#rig.step(seconds);
  }

  /** Whether something stands between the scavenger and the camera of a shot, on both of its sides. */
  blocked({x, z, yaw}: Walker, shot: Shot): boolean {
    if (shot !== 'low' && shot !== 'long') return false;
    return this.#shot === shot && !this.#cut
      ? this.#covered(shot, this.#side, x, z, yaw)
      : this.#covered(shot, 1, x, z, yaw) && this.#covered(shot, -1, x, z, yaw);
  }

  #covered(shot: Shot, side: number, x: number, z: number, yaw: number): boolean {
    return (shot === 'low' || shot === 'long') && inTheWay(...placeOf(shot, side, x, z, yaw), x, z);
  }

  #follow({x, z, speed}: Walker): void {
    const {follow} = this.#cameras;
    const breath = this.calm ? 0 : 1;
    const sway = breath * (0.012 + 0.012 * this.#fear) * sin(this.#time * 1.7) + breath * 0.006 * speed * sin(this.#time * 7.3);
    const back = lerp(4.1, 2.7, this.#low);
    const [s, c] = [sin(this.look), cos(this.look)];
    const [down, level] = [sin(this.tilt), cos(this.tilt)];
    const ground = heightAt(x, z);
    const chest = ground + lerp(1.72, 0.82, this.#low);
    // the camera stands to the right of them, so that the way ahead is free
    const aside = lerp(0.95, 0.62, this.#low);
    const [ax, az] = [x - c * aside, z + s * aside];
    this.#eye.x = ax - s * back * level;
    this.#eye.z = az - c * back * level;
    if (insideHouse(this.#eye.x, this.#eye.z, 0.5).depth > 0) keepOut(this.#eye, 0.5);
    const floor = heightAt(this.#eye.x, this.#eye.z) + 0.42;
    follow.position.set(this.#eye.x, Math.max(floor, chest + lerp(0.42, 0.1, this.#low) + down * back + sway), this.#eye.z);
    follow.lookAt(this.#at.set(ax + s * 6 * level, chest + 0.12 - down * 6 + sway * 2, az + c * 6 * level));
    follow.fov = lerp(52, 58, clamp(speed / 5, 0, 1)) + this.#low * 3;
    follow.updateProjectionMatrix();
  }

  #film({x, z, vx, vz, yaw, crouched}: Walker, near: Comber, seconds: number): void {
    const {low, high, hunter, long} = this.#cameras;
    const drift = this.calm ? 0 : sin(this.#time * 0.31);
    const ground = heightAt(x, z);
    const [s, c] = [sin(yaw), cos(yaw)];
    if (this.#cut) {
      // from the side on which nothing stands in the picture
      this.#side = -this.#side;
      if (this.#covered(this.#shot, this.#side, x, z, yaw) && !this.#covered(this.#shot, -this.#side, x, z, yaw))
        this.#side = -this.#side;
      this.#hunter.y = 0;
      this.#cut = false;
    }
    // it stands before them in the grass and is walked up to
    const [lx, lz] = placeOf('low', this.#side, x, z, yaw);
    low.position.set(lx, heightAt(lx, lz) + (crouched ? 0.78 : 1.05), lz);
    low.lookAt(this.#at.set(x - s * 1.5, ground + (crouched ? 0.95 : 1.35), z - c * 1.5));

    const [mx, mz] = [(x * 2 + near.x) / 3, (z * 2 + near.z) / 3];
    high.position.set(mx + 7 * this.#side + drift * 3, heightAt(mx, mz) + 15, mz + 21);
    high.lookAt(this.#at.set(mx, heightAt(mx, mz), mz - 3));

    // over the quills, a little late in every turn
    const way = atan2(x - near.x, z - near.z);
    const away = hypot(x - near.x, z - near.z);
    const [hx, hz] = [near.x - sin(way) * 3.5 + cos(way) * 0.95, near.z - cos(way) * 3.5 - sin(way) * 0.95];
    const ease = this.#hunter.y === 0 ? 1 : 1 - Math.exp(-3 * seconds);
    this.#hunter.x += (hx - this.#hunter.x) * ease;
    this.#hunter.z += (hz - this.#hunter.z) * ease;
    this.#hunter.y = 1;
    hunter.position.set(this.#hunter.x, heightAt(this.#hunter.x, this.#hunter.z) + 1.85, this.#hunter.z);
    hunter.lookAt(this.#at.set(x, ground + 1.15, z));
    hunter.fov = clamp(MathUtils.radToDeg(atan2(3.4, away + 4)) * 2, 24, 52);
    hunter.updateProjectionMatrix();

    const [ox, oz] = placeOf('long', this.#side, x, z, yaw);
    long.position.set(ox, heightAt(ox, oz) + 2.5, oz);
    long.lookAt(this.#at.set(x + vx * 0.7 - 1.5 * this.#side, ground + 1.7, z + vz * 0.7));
  }

  dispose(): void {
    this.#rig.dispose();
  }
}
