import {CameraProjection, CameraRig, type CameraTrackKey, type Stage2D} from '@spearwolf/twopoint5d';
import {MapControls} from 'three/addons/controls/MapControls.js';
import {PointerLockControls} from 'three/addons/controls/PointerLockControls.js';
import {Euler, MathUtils, Matrix4, PerspectiveCamera, Quaternion, Vector3} from 'three/webgpu';
import {ignoredKey} from '~demos/utils/demoKeys';

/** How the camera goes: the flight on its own, the map from above, on foot, or flying with WASD. */
export type CameraMode = 'flight' | 'map' | 'walk' | 'fly';

type Point = readonly [x: number, y: number, z: number];

/**
 * The poses of the flight round the clearing at the origin, where the eye stands and what it looks at:
 * low across the clearing, up out of it, over the crowns towards the sun and round, and down again.
 * The tallest tree reaches 14 m: out of the clearing the eye stays above 20 m, so that no stretch
 * between two poses runs through a trunk or a crown, whatever the planting.
 */
const FLIGHT: readonly (readonly [eye: Point, look: Point])[] = [
  [
    [7, 2.2, 5],
    [0, 4.2, 0],
  ],
  [
    [-4, 1.8, 6],
    [-20, 3, -8],
  ],
  [
    [-6, 3, -4],
    [6, 6, -25],
  ],
  [
    [0, 20, 0],
    [30, 8, -40],
  ],
  [
    [40, 24, -30],
    [100, 8, -75],
  ],
  [
    [70, 26, 20],
    [20, 8, 30],
  ],
  [
    [8, 26, 10],
    [0, 0, 0],
  ],
  [
    [2, 6, 5],
    [-10, 3, -12],
  ],
];
/** one round of the flight, in seconds */
const FLIGHT_SECONDS = 60;
/** the glide onto the flight from where the camera stands: metres a second, and its least and most seconds */
const FLIGHT_JOIN = {speed: 10, least: 1.5, most: 6};

/** the map looks down from this high, tilted this far off the vertical */
const MAP_HEIGHT = 60;
const MAP_TILT = MathUtils.degToRad(30);
/** the map looks at a point within this many metres of the clearing: the undergrowth fills 120 m, the haze takes the rest */
const MAP_REACH = 70;
/** how far the camera of the map may come in and go out, and how flat it may look */
const MAP_NEAREST = 6;
const MAP_FARTHEST = 90;
const MAP_FLATTEST = MathUtils.degToRad(72);

/** the eye on foot, over the ground */
const EYE = 1.6;
/** metres a second on foot and in flight */
const WALK_SPEED = 3.5;
const FLY_SPEED = 10;
/** on foot and in flight the camera stays within this many metres of the clearing, where the wood looks full */
const REACH = 110;
/** the camera never goes lower than this, nor flies higher than that */
const FLOOR = 1.2;
const CEILING = 150;
/** the glide from the pose of one mode to that of the next, in seconds */
const GLIDE = 2;

/** the keys that move the camera on foot and in flight, by `KeyboardEvent#code` */
const MOVES: Readonly<Record<string, readonly [forward: number, right: number, up: number]>> = {
  KeyW: [1, 0, 0],
  ArrowUp: [1, 0, 0],
  KeyS: [-1, 0, 0],
  ArrowDown: [-1, 0, 0],
  KeyD: [0, 1, 0],
  ArrowRight: [0, 1, 0],
  KeyA: [0, -1, 0],
  ArrowLeft: [0, -1, 0],
  Space: [0, 0, 1],
  ShiftLeft: [0, 0, -1],
  ShiftRight: [0, 0, -1],
};

const UP = new Vector3(0, 1, 0);

interface Glide {
  readonly fromPosition: Vector3;
  readonly fromQuaternion: Quaternion;
  readonly toPosition: Vector3;
  readonly toQuaternion: Quaternion;
  readonly seconds: number;
  elapsed: number;
  readonly then: () => void;
}

export interface CamerasOptions {
  /** the stage, looking through `camera` with a `CameraProjection` */
  stage: Stage2D;
  /** the source of the projection of the stage: the camera the map, the walk and the flight with WASD move */
  camera: PerspectiveCamera;
  canvas: HTMLCanvasElement;
  /** whether the visitor asked for less motion: no flight, and a cut where a mode would glide */
  reduceMotion: () => boolean;
  /** told of every change of the mode, the one an input makes when it ends the flight included */
  onMode: (mode: CameraMode) => void;
}

/**
 * The cameras of the wood: an automatic flight, a map from above, a walk and a flight with WASD.
 *
 * The flight is a `CameraRig` on the stage with a track of the poses of {@link FLIGHT}, each a
 * `CameraProjection` of a camera of its own, fitted as the stage is fitted, and `rig.lerp()` runs it
 * on the clock in a round of 60 s. Every other mode moves the source of the projection of the stage
 * with the controls of three.js: `MapControls` for the map, `PointerLockControls` to look round on
 * foot and in flight, and WASD of its own to move. Leaving the flight, the source takes the pose the
 * rig showed and the rig goes, so the stage looks through the same picture; entering it, the source
 * glides to the nearest pose of the flight and the rig takes over there. So every mode starts from
 * the picture as it is, without a jump.
 */
export class Cameras {
  readonly #stage: Stage2D;
  readonly #camera: PerspectiveCamera;
  readonly #canvas: HTMLCanvasElement;
  readonly #reduceMotion: () => boolean;
  readonly #onMode: (mode: CameraMode) => void;
  /** the controls of the map, made anew each time the map is entered, so that no glide of a drag before carries over */
  #map: MapControls | undefined;
  readonly #look: PointerLockControls;
  /** the cameras of the poses of the flight, and the track of their projections, closed on the first */
  readonly #poses: PerspectiveCamera[];
  readonly #track: CameraTrackKey[];
  #rig: CameraRig | undefined;
  /** where on the track the flight joined it, and the seconds since */
  #flightFrom = 0;
  #flightTime = 0;
  #glide: Glide | undefined;
  #mode: CameraMode;
  /** whether the click of the press now locks the pointer: one that ends the flight does not */
  #lockOnClick = false;
  readonly #pressed = new Set<string>();
  readonly #listeners = new AbortController();

  constructor({stage, camera, canvas, reduceMotion, onMode}: CamerasOptions) {
    this.#stage = stage;
    this.#camera = camera;
    this.#canvas = canvas;
    this.#reduceMotion = reduceMotion;
    this.#onMode = onMode;

    this.#poses = FLIGHT.map(([eye, look]) => {
      const pose = new PerspectiveCamera(camera.fov, camera.aspect, camera.near, camera.far);
      pose.position.set(...eye);
      pose.lookAt(...look);
      pose.updateMatrixWorld();
      return pose;
    });
    // the fit of the stage, so that the picture of the rig is the one the stage shows once the rig is gone
    const shots = this.#poses.map((pose) => new CameraProjection(pose, {fit: 'cover'}));
    this.#track = [
      ...shots.map((shot, i) => ({at: i / shots.length, shot, ease: 'ease-in-out' as const})),
      {at: 1, shot: shots[0]!, ease: 'ease-in-out' as const},
    ];

    this.#look = new PointerLockControls(camera, canvas);
    this.#look.enabled = false;

    const signal = this.#listeners.signal;
    canvas.addEventListener('pointerdown', () => this.#press(), {signal});
    canvas.addEventListener('wheel', () => this.#endFlight(), {signal, passive: true});
    window.addEventListener('keydown', (event) => this.#keyDown(event), {signal});
    window.addEventListener('keyup', (event) => this.#pressed.delete(event.code), {signal});
    window.addEventListener('blur', () => this.#pressed.clear(), {signal});

    if (reduceMotion()) {
      this.#mode = 'map';
      this.#camera.position.copy(this.#poses[0]!.position);
      this.#camera.quaternion.copy(this.#poses[0]!.quaternion);
      this.#enterMap();
    } else {
      this.#mode = 'flight';
      this.#camera.position.copy(this.#poses[0]!.position);
      this.#camera.quaternion.copy(this.#poses[0]!.quaternion);
      this.#startRig(0);
    }
  }

  get mode(): CameraMode {
    return this.#mode;
  }

  /** Switches to `mode`, from the picture as it is; the flight is refused under reduced motion. */
  set mode(mode: CameraMode) {
    if (mode === this.#mode) return;
    if (mode === 'flight' && this.#reduceMotion()) return;
    this.#leaveFlight();
    this.#glide = undefined;
    this.#map?.dispose();
    this.#map = undefined;
    const looks = mode === 'walk' || mode === 'fly';
    // the look round waits for the end of a glide, which would turn the camera back to where the glide goes
    this.#look.enabled = mode === 'fly';
    if (!looks && this.locked) this.#look.unlock();
    this.#mode = mode;
    this.#onMode(mode);
    if (mode === 'flight') this.#enterFlight();
    else if (mode === 'map') this.#enterMap();
    else if (mode === 'walk') this.#enterWalk();
  }

  /**
   * the camera the picture is seen through now: the rig's during the flight, else the source of the
   * projection. A perspective camera either way: the shots of the rig are perspective, and so is its camera
   */
  get view(): PerspectiveCamera {
    return (this.#rig?.camera as PerspectiveCamera | undefined) ?? this.#camera;
  }

  /** whether the pointer is locked to look round */
  get locked(): boolean {
    return this.#look.isLocked;
  }

  /** the point of the ground the map looks at, once the map is entered; none in the other modes */
  get mapTarget(): Vector3 | undefined {
    return this.#map?.target;
  }

  /**
   * A click at `point` (CSS pixels of the canvas): answers where it picks — the crosshair in the middle
   * while the pointer is locked, else the point itself —, or nothing for a click on foot or in flight
   * that took the lock of the pointer to look round. Where the browser has no pointer lock or refuses it,
   * the click picks at the point.
   */
  async click(point: {x: number; y: number}): Promise<{x: number; y: number} | undefined> {
    if (this.locked) return {x: this.#canvas.clientWidth / 2, y: this.#canvas.clientHeight / 2};
    if (!this.#lockOnClick || !this.#look.enabled || this.#glide !== undefined) return point;
    return (await this.#lock()) ? undefined : point;
  }

  /** Moves the camera on by `deltaTime` seconds. Called before every frame. */
  update(deltaTime: number): void {
    const camera = this.#camera;
    if (this.#glide !== undefined) {
      this.#advanceGlide(this.#glide, deltaTime);
      return;
    }
    if (this.#rig !== undefined) {
      this.#flightTime += deltaTime;
      this.#rig.lerp((this.#flightFrom + this.#flightTime / FLIGHT_SECONDS) % 1);
      this.#rig.step(deltaTime);
      return;
    }
    if (this.#map !== undefined) {
      this.#map.update(deltaTime);
    } else if (this.#mode === 'walk' || this.#mode === 'fly') {
      this.#move(deltaTime);
    }
    camera.position.y = Math.max(camera.position.y, FLOOR);
  }

  /** Releases the controls, the listeners and the rig; the stage and the camera stay the caller's. */
  dispose(): void {
    this.#listeners.abort();
    if (this.locked) this.#look.unlock();
    this.#look.dispose();
    this.#map?.dispose();
    this.#rig?.dispose();
    this.#rig = undefined;
  }

  // --- the modes ---------------------------------------------------------------------------------

  /** Glides onto the flight at its nearest pose, where the rig takes over. */
  #enterFlight(): void {
    const here = this.#camera.position;
    let nearest = 0;
    for (const [i, pose] of this.#poses.entries()) {
      if (pose.position.distanceTo(here) < this.#poses[nearest]!.position.distanceTo(here)) nearest = i;
    }
    const pose = this.#poses[nearest]!;
    const {speed, least, most} = FLIGHT_JOIN;
    const seconds = MathUtils.clamp(pose.position.distanceTo(here) / speed, least, most);
    this.#glideTo(pose.position, pose.quaternion, seconds, () => this.#startRig(nearest));
  }

  /** The rig, on the track at the pose `index`, which the source of the projection stands at now. */
  #startRig(index: number): void {
    const rig = new CameraRig(this.#stage);
    rig.track(this.#track);
    this.#flightFrom = index / this.#poses.length;
    this.#flightTime = 0;
    // the first lerp() after track() is shown at once: the pose the source stands at
    rig.lerp(this.#flightFrom);
    this.#rig = rig;
  }

  /** The source takes the picture the rig showed, and the rig goes: the stage looks through the same picture. */
  #leaveFlight(): void {
    const rig = this.#rig;
    if (rig === undefined) return;
    this.#camera.position.copy(rig.camera.position);
    this.#camera.quaternion.copy(rig.camera.quaternion);
    rig.dispose();
    this.#rig = undefined;
  }

  /** An input during the flight ends it where it stands: on in flight with WASD, without a move. */
  #endFlight(): void {
    if (this.#mode === 'flight') this.mode = 'fly';
  }

  /**
   * Glides up to the map: over the point of the ground the camera looks at — straight ahead when it
   * looks at no ground near —, within the reach of the map, from 60 m.
   */
  #enterMap(): void {
    const camera = this.#camera;
    const forward = camera.getWorldDirection(new Vector3());
    const ahead = new Vector3(forward.x, 0, forward.z);
    if (ahead.lengthSq() < 1e-8) ahead.set(0, 0, -1).applyQuaternion(camera.quaternion).setY(0);
    if (ahead.lengthSq() < 1e-8) ahead.set(0, 0, -1);
    ahead.normalize();
    const target = new Vector3();
    const toGround = forward.y < 0 ? camera.position.y / -forward.y : Number.POSITIVE_INFINITY;
    if (toGround * Math.hypot(forward.x, forward.z) < MAP_FARTHEST)
      target.copy(camera.position).addScaledVector(forward, toGround);
    else target.copy(camera.position).addScaledVector(ahead, 25);
    target.y = 0;
    const off = Math.hypot(target.x, target.z);
    if (off > MAP_REACH) target.multiplyScalar(MAP_REACH / off);

    const position = target
      .clone()
      .addScaledVector(ahead, -MAP_HEIGHT * Math.tan(MAP_TILT))
      .setY(MAP_HEIGHT);
    const quaternion = new Quaternion().setFromRotationMatrix(new Matrix4().lookAt(position, target, UP));
    this.#glideTo(position, quaternion, GLIDE, () => {
      const map = new MapControls(this.#camera, this.#canvas);
      map.minDistance = MAP_NEAREST;
      map.maxDistance = MAP_FARTHEST;
      map.maxPolarAngle = MAP_FLATTEST;
      // the map keeps to where the wood looks full: the point it looks at stays within its reach of the clearing
      map.maxTargetRadius = MAP_REACH;
      map.target.copy(target);
      map.enableDamping = !this.#reduceMotion();
      map.update();
      this.#map = map;
    });
  }

  /** Glides down to the eye on foot, beneath where the camera is, looking level in the direction it looked. */
  #enterWalk(): void {
    const camera = this.#camera;
    const position = camera.position.clone().setY(EYE);
    clampToReach(position);
    const yaw = new Euler().setFromQuaternion(camera.quaternion, 'YXZ').y;
    const quaternion = new Quaternion().setFromEuler(new Euler(0, yaw, 0, 'YXZ'));
    this.#glideTo(position, quaternion, GLIDE, () => {
      this.#look.enabled = true;
    });
  }

  // --- glides and moves --------------------------------------------------------------------------

  /** Glides the source of the projection to a pose in `seconds`, then calls `then`; a cut under reduced motion. */
  #glideTo(position: Vector3, quaternion: Quaternion, seconds: number, then: () => void): void {
    const glide: Glide = {
      fromPosition: this.#camera.position.clone(),
      fromQuaternion: this.#camera.quaternion.clone(),
      toPosition: position.clone(),
      toQuaternion: quaternion.clone(),
      seconds: this.#reduceMotion() ? 0 : seconds,
      elapsed: 0,
      then,
    };
    this.#glide = glide;
    this.#advanceGlide(glide, 0);
  }

  #advanceGlide(glide: Glide, deltaTime: number): void {
    glide.elapsed += deltaTime;
    const t = glide.seconds > 0 ? Math.min(1, glide.elapsed / glide.seconds) : 1;
    const eased = MathUtils.smootherstep(t, 0, 1);
    this.#camera.position.lerpVectors(glide.fromPosition, glide.toPosition, eased);
    this.#camera.quaternion.slerpQuaternions(glide.fromQuaternion, glide.toQuaternion, eased);
    if (t < 1) return;
    this.#glide = undefined;
    glide.then();
  }

  /** WASD and the arrows move along the view, on foot level with the ground; Space and Shift rise and sink in flight. */
  #move(deltaTime: number): void {
    let forward = 0;
    let right = 0;
    let up = 0;
    for (const code of this.#pressed) {
      const move = MOVES[code];
      if (move === undefined) continue;
      forward += move[0];
      right += move[1];
      up += move[2];
    }
    const camera = this.#camera;
    const walk = this.#mode === 'walk';
    if (forward !== 0 || right !== 0 || (!walk && up !== 0)) {
      const ahead = camera.getWorldDirection(new Vector3());
      if (walk) ahead.setY(0).normalize();
      const side = new Vector3().crossVectors(ahead, UP).normalize();
      const step = new Vector3()
        .addScaledVector(ahead, forward)
        .addScaledVector(side, right)
        .addScaledVector(UP, walk ? 0 : up);
      if (step.lengthSq() > 1) step.normalize();
      camera.position.addScaledVector(step, (walk ? WALK_SPEED : FLY_SPEED) * deltaTime);
    }
    if (walk) camera.position.y = EYE;
    else camera.position.y = MathUtils.clamp(camera.position.y, FLOOR, CEILING);
    clampToReach(camera.position);
  }

  // --- inputs ------------------------------------------------------------------------------------

  /**
   * Asks for the lock of the pointer; answers whether the browser granted it. A browser without pointer
   * lock answers no at once; one that refuses — a lock asked for again right after Escape, a frame
   * without the right — answers through `pointerlockerror`, or the promise of newer browsers.
   */
  #lock(): Promise<boolean> {
    const canvas = this.#canvas;
    if (typeof canvas.requestPointerLock !== 'function') return Promise.resolve(false);
    return new Promise((resolve) => {
      const listeners = new AbortController();
      const answer = (granted: boolean) => {
        listeners.abort();
        resolve(granted);
      };
      const {signal} = listeners;
      document.addEventListener('pointerlockchange', () => answer(document.pointerLockElement === canvas), {signal});
      document.addEventListener('pointerlockerror', () => answer(false), {signal});
      try {
        canvas.requestPointerLock()?.catch(() => answer(false));
      } catch {
        answer(false);
      }
    });
  }

  #press(): void {
    this.#lockOnClick = this.#mode === 'walk' || this.#mode === 'fly';
    this.#endFlight();
  }

  #keyDown(event: KeyboardEvent): void {
    if (ignoredKey(event) || MOVES[event.code] === undefined) return;
    this.#endFlight();
    if (this.#mode !== 'walk' && this.#mode !== 'fly') return;
    // Space and Shift do nothing on foot, so they keep what the browser does with them
    if (this.#mode === 'walk' && MOVES[event.code]![2] !== 0) return;
    this.#pressed.add(event.code);
    // a key that moves the camera is the page's: no scroll, no button pressed by it
    event.preventDefault();
  }
}

/** Keeps `position` within {@link REACH} of the clearing. */
function clampToReach(position: Vector3): void {
  const off = Math.hypot(position.x, position.z);
  if (off <= REACH) return;
  position.x *= REACH / off;
  position.z *= REACH / off;
}
