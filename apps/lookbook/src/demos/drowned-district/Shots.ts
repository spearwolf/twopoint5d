import {PerspectiveCamera, Vector3} from 'three/webgpu';
import {type Course, headway, TOP_SPEED} from './drive';
import {keepOffWalls} from './plan';

/** What the cameras know of the boat. */
export interface Subject extends Readonly<Course> {
  /** The height of the water it lies in. */
  readonly y: number;
}

/** seconds until the film cuts to the next camera */
const LENGTHS = [9, 6, 7, 6.5, 7];

const UP = new Vector3(0, 1, 0);

/**
 * The cameras of the film. Each is a `PerspectiveCamera` of its own that goes where it wants; the `CameraRig` of the stage
 * locks on to the one that is on. None goes higher than it has to: the lower a lens is over the water, the more it mirrors.
 */
export class Shots {
  readonly camera = new PerspectiveCamera(56, 16 / 9, 0.1, 1600);
  /** Which camera is on; 0 is the one behind the boat, which the visitor drives by. */
  shot = 0;
  #since = 0;
  #yaw: number | undefined;
  readonly #look = new Vector3();
  readonly #place = new Vector3();
  /** where the camera that lies in wait has been set down */
  readonly #post = new Vector3();

  /** Cuts to a camera. */
  cut(shot: number, {x, z, yaw}: Subject): void {
    this.shot = shot;
    this.#since = 0;
    if (shot === 2) {
      // some way ahead, close to a wall
      const side = Math.sin(x + z) > 0 ? 1 : -1;
      const [sin, cos] = [Math.sin(yaw), Math.cos(yaw)];
      const [px, pz] = keepOffWalls(x - sin * 34 + cos * 6.5 * side, z - cos * 34 - sin * 6.5 * side, 1);
      this.#post.set(px, 0, pz);
    }
  }

  /** Goes on with the film: the next camera once this one has had its time. On the lift the view is the one ahead. */
  roll(subject: Subject, aloft: boolean): void {
    if (aloft) {
      if (this.shot !== 0) this.cut(0, subject);
    } else if (this.#since > LENGTHS[this.shot]!) this.cut((this.shot + 1) % LENGTHS.length, subject);
  }

  /** Moves the camera that is on. `heightAt` answers the water, which no lens may touch, `eye` how high over it one sees the most of it; `calm` leaves out what sways. */
  update(subject: Subject, heightAt: (x: number, z: number) => number, eye: number, seconds: number, calm: boolean): void {
    this.#since += seconds;
    const {x, y, z, yaw} = subject;
    const speed = Math.max(0, headway(subject)) / TOP_SPEED;
    // it comes round after the boat, not with it
    const behind =
      this.#yaw === undefined
        ? yaw
        : this.#yaw + Math.atan2(Math.sin(yaw - this.#yaw), Math.cos(yaw - this.#yaw)) * (1 - Math.exp(-2.6 * seconds));
    this.#yaw = behind;
    const [sin, cos] = [Math.sin(behind), Math.cos(behind)];
    const t = this.#since;
    const {camera} = this;
    let fov = 56;
    let clearance = 0.55;
    /** along the bow, to the right of it, and up */
    const from = (ahead: number, right: number, up: number, into: Vector3) =>
      into.set(x - sin * ahead + cos * right, y + up, z - cos * ahead - sin * right);
    switch (this.shot) {
      case 1: // before the bow, looking back at the boat and the way it has come
        from(8.5 - t * 0.3, -3.6 + t * 0.5, 0.75, this.#place);
        from(-3, 0.6, 1.7, this.#look);
        fov = 50;
        break;
      case 2: // lies in wait at the waterline and lets it pass
        this.#place.copy(this.#post).setY(y + 0.6);
        from(1, 0, 1.4, this.#look);
        fov = 44;
        clearance = 0.4;
        break;
      case 3: // beside it, the walls passing behind
        from(1 - t * 0.4, 7.4, eye * 0.75, this.#place);
        from(-0.4, 0, 1.5, this.#look);
        fov = 52;
        break;
      case 4: // from a crane, over the street
        from(-15, 1.5, 6 + t * 1.1, this.#place);
        from(12, 0, 1.6, this.#look);
        fov = 54;
        break;
      default:
        from(-7.6 - speed * 1.2, -2.5, eye, this.#place);
        from(10, -0.9, 4.6 - eye * 0.9, this.#look);
        fov = 56 + (calm ? 0 : speed * 7);
    }
    // a lens stays out of the walls and over the waves
    const [px, pz] = keepOffWalls(this.#place.x, this.#place.z, 0.7);
    this.#place.set(px, Math.max(this.#place.y, heightAt(px, pz) + clearance), pz);
    camera.position.copy(this.#place);
    camera.up.copy(UP);
    camera.lookAt(this.#look);
    if (camera.fov !== fov) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    camera.updateMatrixWorld();
  }
}
