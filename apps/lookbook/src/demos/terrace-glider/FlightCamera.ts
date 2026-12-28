import {MathUtils, type PerspectiveCamera, Quaternion, Vector3} from 'three/webgpu';
import {type Flight, type GroundBelow, STALL} from './Flight';

const UP = new Vector3(0, 1, 0);
const ease = (seconds: number, rate: number): number => 1 - Math.exp(-seconds * rate);

/** The camera behind the glider: it lags, leans into the turn, widens with the speed and shakes where the ground is close. */
export class FlightCamera {
  readonly eye = new Vector3();
  readonly #aim = new Vector3();
  readonly #way = new Vector3();
  readonly #want = new Vector3();
  readonly #roll = new Quaternion();
  #lean = 0;
  #fov = 62;
  #blow = 0;
  #time = 0;
  /** no shake and no leaning for whom motion makes ill */
  calm = false;

  /** A blow the picture staggers under: 1 for a crash. */
  hit(strength: number): void {
    this.#blow = Math.max(this.#blow, strength);
  }

  /** Behind the glider at once, after a cut. */
  cut(flight: Flight): void {
    this.#behind(flight);
    this.eye.copy(this.#want);
    this.#aim.set(flight.x, flight.y, flight.z).addScaledVector(this.#way, 24);
    this.#lean = flight.bank * 0.4;
  }

  #behind(flight: Flight): void {
    this.#way.set(...flight.ahead);
    // a crash is watched from a step farther off
    const down = flight.crashed >= 0;
    const back = down ? 13 : 8.4 + Math.max(0, flight.speed - 40) * 0.03;
    this.#want.set(flight.x, flight.y + (down ? 7 : 2.9), flight.z).addScaledVector(this.#way, -back);
  }

  chase(camera: PerspectiveCamera, seconds: number, flight: Flight, ground: GroundBelow): void {
    this.#time += seconds;
    this.#behind(flight);
    // the eye keeps up with the way and lags behind the turn: along the way it is stiff, across it soft
    const move = flight.speed * seconds;
    this.eye.addScaledVector(this.#way, flight.crashed < 0 ? move : 0);
    this.eye.lerp(this.#want, ease(seconds, 5.5));
    this.#want.set(flight.x, flight.y - 1.2, flight.z).addScaledVector(this.#way, flight.crashed < 0 ? 24 : 2);
    this.#aim.addScaledVector(this.#way, move).lerp(this.#want, ease(seconds, 9));
    this.eye.y = Math.max(this.eye.y, ground.height(this.eye.x, this.eye.z) + 1.4);

    this.#lean += ((this.calm || flight.crashed >= 0 ? 0 : flight.bank * 0.42) - this.#lean) * ease(seconds, 4);
    const fast = MathUtils.clamp((flight.speed - STALL) / 75, 0, 1);
    this.#fov += (58 + fast * 28 + (flight.boosting ? 7 : 0) - this.#fov) * ease(seconds, 3);
    this.#blow *= Math.exp(-seconds * 4.5);

    camera.position.copy(this.eye);
    const rough = this.calm ? 0 : this.#blow * 1.1 + flight.skid * 0.09 + fast * fast * 0.03 + (flight.stalled ? 0.05 : 0);
    if (rough > 0.002) {
      camera.position.x += Math.sin(this.#time * 61) * rough;
      camera.position.y += Math.sin(this.#time * 73 + 1) * rough;
    }
    camera.up.copy(UP);
    camera.lookAt(this.#aim);
    this.#roll.setFromAxisAngle(this.#way.set(0, 0, 1), -this.#lean);
    camera.quaternion.multiply(this.#roll);
    camera.fov = this.#fov;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }
}
