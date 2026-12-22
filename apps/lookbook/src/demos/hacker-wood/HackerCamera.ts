import {Euler, MathUtils, type PerspectiveCamera, Quaternion, Vector3} from 'three/webgpu';
import {PATH, poseAt} from './cameraPath';

/** a press that moved more than this many pixels is a drag, not a click */
const DRAG_PX = 6;
/** the view turns by at most this far to the sides and up and down, in radians */
const MAX_YAW = Math.PI;
const MAX_PITCH = 1;
/** a drag stays this many seconds, then the view eases back over the next */
const HOLD_SECONDS = 4;
const EASE_SECONDS = 2;

export interface HackerCameraOptions {
  camera: PerspectiveCamera;
  /** the element a drag on it looks around */
  canvas: HTMLElement;
  /** whether the visitor asked for less motion: the camera stands still where it is */
  reduceMotion: () => boolean;
  /** where on the flight the camera starts, in seconds; default 0 */
  startSeconds?: number;
}

/**
 * The camera of the wood: it circles the clearing along the lane the wood keeps clear (`poseAt()`),
 * looking over the hacker's hood, and a drag looks around — a yaw and a pitch on top of that look — and
 * eases back by itself 4 s after the last drag, over 2 s. With `circling` off or under reduced motion
 * the flight stands still; the drag still turns the view.
 */
export class HackerCamera {
  /** whether the camera circles; the panel's `circle` */
  circling = true;

  readonly #camera: PerspectiveCamera;
  readonly #reduceMotion: () => boolean;
  readonly #pose = {position: new Vector3(), target: new Vector3()};
  readonly #turn = new Quaternion();
  readonly #euler = new Euler();
  readonly #listeners = new AbortController();
  #seconds: number;
  #yaw = 0;
  #pitch = 0;
  /** the offset the ease back starts from, and the seconds since the last drag ended */
  #fromYaw = 0;
  #fromPitch = 0;
  #idle = 0;
  /** the pointer that drags, one at a time; `undefined` while none does */
  #pointerId: number | undefined = undefined;
  /** where the last press began; kept past its release, since the click that follows reads it */
  #pressedAt = {x: Number.NaN, y: Number.NaN};

  constructor({camera, canvas, reduceMotion, startSeconds = 0}: HackerCameraOptions) {
    this.#camera = camera;
    this.#reduceMotion = reduceMotion;
    this.#seconds = startSeconds;
    this.#apply();

    const {signal} = this.#listeners;
    canvas.addEventListener(
      'pointerdown',
      (event) => {
        // a second finger or a mouse button other than the main one starts no drag
        if (this.#pointerId !== undefined || event.button !== 0) return;
        this.#pressedAt = {x: event.clientX, y: event.clientY};
        this.#pointerId = event.pointerId;
        canvas.setPointerCapture(event.pointerId);
      },
      {signal},
    );
    canvas.addEventListener(
      'pointermove',
      (event) => {
        if (event.pointerId !== this.#pointerId) return;
        // a drag across the canvas' height turns the view by the field of view
        const perPixel = MathUtils.degToRad(camera.fov) / Math.max(1, canvas.clientHeight);
        this.#yaw = MathUtils.clamp(this.#yaw + event.movementX * perPixel, -MAX_YAW, MAX_YAW);
        this.#pitch = MathUtils.clamp(this.#pitch + event.movementY * perPixel, -MAX_PITCH, MAX_PITCH);
      },
      {signal},
    );
    const release = (event: PointerEvent) => {
      if (event.pointerId !== this.#pointerId) return;
      this.#pointerId = undefined;
      this.#idle = 0;
      if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
    };
    canvas.addEventListener('pointerup', release, {signal});
    canvas.addEventListener('pointercancel', release, {signal});
  }

  /** Whether `event` moved more than 6 px from the press it ends (or follows), so that it is no click. */
  isDrag(event: PointerEvent | MouseEvent): boolean {
    return Math.hypot(event.clientX - this.#pressedAt.x, event.clientY - this.#pressedAt.y) > DRAG_PX;
  }

  /** Moves the camera on by `deltaTime` seconds. Called before every frame. */
  update(deltaTime: number): void {
    if (this.circling && !this.#reduceMotion()) this.#seconds = (this.#seconds + deltaTime) % PATH.seconds;
    if (this.#pointerId === undefined && (this.#yaw !== 0 || this.#pitch !== 0)) {
      if (this.#idle === 0) {
        this.#fromYaw = this.#yaw;
        this.#fromPitch = this.#pitch;
      }
      this.#idle += deltaTime;
      const eased = MathUtils.smootherstep((this.#idle - HOLD_SECONDS) / EASE_SECONDS, 0, 1);
      this.#yaw = this.#fromYaw * (1 - eased);
      this.#pitch = this.#fromPitch * (1 - eased);
    }
    this.#apply();
  }

  /** Takes the pointer listeners off the canvas; the camera stays the caller's. */
  dispose(): void {
    this.#listeners.abort();
  }

  #apply(): void {
    poseAt(this.#seconds, this.#pose);
    const camera = this.#camera;
    camera.position.copy(this.#pose.position);
    camera.lookAt(this.#pose.target);
    // the drag turns the view about the camera's own axes, yaw first
    // dragging right turns the camera left, as if the picture were pulled along
    this.#turn.setFromEuler(this.#euler.set(this.#pitch, this.#yaw, 0, 'YXZ'));
    camera.quaternion.multiply(this.#turn);
  }
}
