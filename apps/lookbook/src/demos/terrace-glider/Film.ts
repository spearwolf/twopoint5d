import {MathUtils, type PerspectiveCamera, Vector3} from 'three/webgpu';
import type {Flight, GroundBelow} from './Flight';

/** The shots of the attract mode after the one from behind, and how long each lasts. */
const SHOTS = [
  {name: 'chase', seconds: 7},
  {name: 'wing', seconds: 5},
  {name: 'pass', seconds: 4.2},
  {name: 'chase', seconds: 6},
  {name: 'nose', seconds: 5},
  {name: 'hawk', seconds: 6},
  {name: 'pass', seconds: 4.2},
] as const;
export type Shot = (typeof SHOTS)[number]['name'];

/** Films the glider while it flies by itself: from the wing, from a stand in the fields it rushes past, from before its nose. */
export class Film {
  #shot = 0;
  #since = 0;
  #fresh = true;
  readonly #stand = new Vector3();
  readonly #ahead = new Vector3();
  readonly #side = new Vector3();
  readonly #aim = new Vector3();

  start(shot = 0): void {
    this.#shot = shot % SHOTS.length;
    this.#since = 0;
    this.#fresh = true;
  }

  get shot(): Shot {
    return SHOTS[this.#shot]!.name;
  }

  /** Places the camera; `false` where the shot is the one from behind, which is not the film's. */
  take(camera: PerspectiveCamera, seconds: number, flight: Flight, ground: GroundBelow): boolean {
    this.#since += seconds;
    if (this.#since > SHOTS[this.#shot]!.seconds) this.start(this.#shot + 1);
    const {shot} = this;
    if (shot === 'chase') return false;
    const ahead = this.#ahead.set(...flight.ahead);
    const right = this.#side.set(-Math.cos(flight.yaw), 0, Math.sin(flight.yaw));
    const {position} = camera;
    this.#aim.set(flight.x, flight.y, flight.z);
    camera.up.set(0, 1, 0);
    if (shot === 'pass') {
      if (this.#fresh) {
        // beside the way it will come, close to the ground
        const way = flight.speed * 2.1;
        this.#stand.copy(this.#aim).addScaledVector(ahead.setY(0).normalize(), way).addScaledVector(right, 9);
        this.#stand.y = ground.height(this.#stand.x, this.#stand.z) + 3.2;
      }
      position.copy(this.#stand);
      camera.fov = MathUtils.lerp(48, 34, MathUtils.smoothstep(position.distanceTo(this.#aim), 20, 140));
    } else if (shot === 'wing') {
      const lean = Math.cos(flight.bank);
      position
        .copy(this.#aim)
        .addScaledVector(right, 6.6 * lean)
        .addScaledVector(ahead, -4.2);
      position.y += 1.5 - 5 * Math.sin(flight.bank);
      this.#aim.addScaledVector(ahead, 9).addScaledVector(right, -1.5);
      camera.up.addScaledVector(right, Math.sin(flight.bank) * 0.7).normalize();
      camera.fov = 68;
    } else if (shot === 'nose') {
      position
        .copy(this.#aim)
        .addScaledVector(ahead, 9.5)
        .addScaledVector(right, -2.4 + this.#since * 0.9);
      position.y += 0.5;
      this.#aim.y -= 0.3;
      camera.fov = 52;
    } else {
      position.copy(this.#aim).addScaledVector(ahead, -34).addScaledVector(right, 16);
      position.y += 40;
      this.#aim.addScaledVector(ahead, 14);
      camera.fov = 50;
    }
    position.y = Math.max(position.y, ground.height(position.x, position.z) + 1);
    camera.lookAt(this.#aim);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    this.#fresh = false;
    return true;
  }
}
