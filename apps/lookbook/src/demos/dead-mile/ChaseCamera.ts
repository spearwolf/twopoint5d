import {MathUtils, type PerspectiveCamera, Vector3} from 'three/webgpu';
import {type Drive, TOP_SPEED} from './Drive';
import {highwayAt} from './highways';

export const VIEWS = ['chase', 'bumper', 'drone'] as const;
export type View = (typeof VIEWS)[number];

/** One shot of the film that runs while nobody drives: where the camera stands around the car, from and to. */
interface Shot {
  readonly seconds: number;
  /** the side it stands on against the way of the car, in radians; 0 behind it */
  readonly side: readonly [number, number];
  readonly away: readonly [number, number];
  readonly height: readonly [number, number];
  readonly fov: number;
  /** metres it looks ahead of the car */
  readonly ahead: number;
  /** it waits at the edge of the highway, so many metres down the road, and lets the car come by */
  readonly waits?: number;
}

const FILM: readonly Shot[] = [
  {seconds: 9, side: [0.42, 0.24], away: [6.6, 7.4], height: [2.3, 2.0], fov: 54, ahead: 12},
  {seconds: 7, side: [2.75, 2.45], away: [9, 7], height: [0.7, 1.1], fov: 36, ahead: 0},
  {seconds: 4.6, side: [0, 0], away: [7, 7], height: [0.8, 0.8], fov: 40, ahead: 0, waits: 100},
  {seconds: 9, side: [-0.5, -0.9], away: [13, 30], height: [4.5, 21], fov: 50, ahead: 14},
  {seconds: 6, side: [-1.5, -1.25], away: [6.2, 5.4], height: [1.0, 1.3], fov: 42, ahead: 1},
  {seconds: 8, side: [0.02, 0.5], away: [2, 24], height: [78, 62], fov: 44, ahead: 16},
  {seconds: 7, side: [0.12, -0.18], away: [5.4, 6.4], height: [1.2, 1.5], fov: 66, ahead: 16},
];

const [target, place] = [new Vector3(), new Vector3()];
const smooth = (t: number): number => t * t * (3 - 2 * t);

/** The eye on the car: it lags behind the bends, widens with the speed, takes the crashes to heart — and makes a film of its own when nobody drives. */
export class ChaseCamera {
  view: View = 'chase';
  /** 0 for whom shaking pictures make ill */
  unrest = 1;
  /** 1 while something covers the right of the picture: the car moves over to the left of it */
  aside = 0;
  #aside = 0;
  #yaw = Math.PI;
  #fov = 58;
  #away = 6.6;
  #height = 2.4;
  #shake = 0;
  #shot = 0;
  #shotTime = 0;
  #filming = false;
  readonly #stand = new Vector3();

  shake(strength: number): void {
    this.#shake = Math.min(1.2, this.#shake + strength);
  }

  next(): View {
    this.view = VIEWS[(VIEWS.indexOf(this.view) + 1) % VIEWS.length]!;
    return this.view;
  }

  /** Has the film begin with a shot, the first of them without one. */
  film(shot = 0): void {
    this.#shot = shot % FILM.length;
    this.#shotTime = 0;
    this.#filming = false;
  }

  /** On to the next shot: something came between the camera and the car. */
  cut(): void {
    if (this.#shotTime > 0.4) this.#shotTime = Number.POSITIVE_INFINITY;
  }

  /** Behind the car at once, after a new world. */
  settle(drive: Drive): void {
    this.#yaw = drive.yaw;
  }

  update(camera: PerspectiveCamera, drive: Drive, delta: number, time: number, filming: boolean, boost: boolean): void {
    if (filming) this.#film(camera, drive, delta);
    else this.#follow(camera, drive, delta, boost);
    this.#filming = filming;

    this.#shake = MathUtils.damp(this.#shake, 0, 5.5, delta);
    const rumble = (Math.abs(drive.speed) / TOP_SPEED) ** 2 * 0.012 + drive.slip * 0.012 + this.#shake * 0.2;
    const shaken = rumble * this.unrest;
    camera.position.x += Math.sin(time * 61) * shaken;
    camera.position.y += Math.sin(time * 73 + 1) * shaken;
    camera.lookAt(target);
    this.#aside = MathUtils.damp(this.#aside, this.aside, 6, delta);
    camera.rotateY(-0.2 * this.#aside);
    camera.rotateZ(Math.sin(time * 53 + 2) * shaken * 0.12 - (filming ? 0 : drive.spin * 0.018 * this.unrest));
    if (Math.abs(camera.fov - this.#fov) > 0.01) {
      camera.fov = this.#fov;
      camera.updateProjectionMatrix();
    }
    camera.updateMatrixWorld();
  }

  #follow(camera: PerspectiveCamera, drive: Drive, delta: number, boost: boolean): void {
    const speed = Math.abs(drive.speed);
    const fast = Math.min(1, speed / TOP_SPEED);
    // half the way it points, half the way it goes: a drift shows its flank
    const going = Math.hypot(drive.vx, drive.vz) > 4 && drive.speed > 0 ? Math.atan2(drive.vx, drive.vz) : drive.yaw;
    const half = drive.yaw + Math.atan2(Math.sin(going - drive.yaw), Math.cos(going - drive.yaw)) * 0.5;
    const off = Math.atan2(Math.sin(half - this.#yaw), Math.cos(half - this.#yaw));
    this.#yaw += off * (1 - Math.exp(-6.5 * delta));

    const [away, height, fov, ahead, up] =
      this.view === 'chase'
        ? [6.3 + fast * 1.1, 2.35 - fast * 0.35, 56 + fast * 13 + (boost ? 9 : 0), 9, 1.25]
        : this.view === 'bumper'
          ? [-2.05, 1.05, 66 + fast * 12 + (boost ? 8 : 0), 14, 0.95]
          : [17, 46 + fast * 12, 48, 12, 0];
    this.#away = MathUtils.damp(this.#away, away, 5, delta);
    this.#height = MathUtils.damp(this.#height, height, 5, delta);
    this.#fov = MathUtils.damp(this.#fov, fov, 4, delta);
    const yaw = this.view === 'bumper' ? drive.yaw : this.#yaw;
    const [sin, cos] = [Math.sin(yaw), Math.cos(yaw)];
    camera.position.set(drive.x - sin * this.#away, this.#height, drive.z - cos * this.#away);
    target.set(drive.x + sin * ahead, up, drive.z + cos * ahead);
  }

  #film(camera: PerspectiveCamera, drive: Drive, delta: number): void {
    this.#shotTime += delta;
    let shot = FILM[this.#shot]!;
    let begins = !this.#filming;
    if (this.#shotTime > shot.seconds) {
      this.#shot = (this.#shot + 1) % FILM.length;
      this.#shotTime = 0;
      shot = FILM[this.#shot]!;
      begins = true;
    }
    const t = smooth(this.#shotTime / shot.seconds);
    const mix = ([from, to]: readonly [number, number]): number => from + (to - from) * t;
    const going = Math.atan2(drive.vx, drive.vz);
    if (begins) this.#yaw = going;
    this.#yaw += Math.atan2(Math.sin(going - this.#yaw), Math.cos(going - this.#yaw)) * (1 - Math.exp(-2.5 * delta));
    if (shot.waits !== undefined) {
      const down = Math.sign(Math.cos(going)) || 1;
      if (begins) this.#stand.set(highwayAt(drive.x) + 8.2, shot.height[0], drive.z + down * shot.waits);
      camera.position.copy(this.#stand);
      target.set(drive.x, 0.9, drive.z);
    } else {
      const angle = this.#yaw + mix(shot.side);
      const away = mix(shot.away);
      place.set(drive.x - Math.sin(angle) * away, mix(shot.height), drive.z - Math.cos(angle) * away);
      camera.position.copy(place);
      target.set(drive.x + Math.sin(this.#yaw) * shot.ahead, 1, drive.z + Math.cos(this.#yaw) * shot.ahead);
    }
    this.#fov = shot.fov;
  }
}
