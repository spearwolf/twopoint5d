import {CameraRig, type Stage2D} from '@spearwolf/twopoint5d';
import {MathUtils, PerspectiveCamera, Vector3} from 'three/webgpu';
import type {Bike} from './Bike';
import {SPREAD, turnBetween} from './signature';

/** `chase` behind the bike, `low` beside its wheels, `stand` a camera left on the ground, `high` over the field, `top` the drawing */
export type Shot = 'chase' | 'low' | 'stand' | 'high' | 'top';

const {clamp, damp, lerp} = MathUtils;

const NEAR = 0.15;
const FAR = 7000;

/** The cameras: each has a place of its own in every frame, and a `CameraRig` cuts or flies from one to the next. */
export class Shots {
  /** what the camera looks at on the ground: the tracks are drawn around it */
  readonly focus = {x: 0, z: 0};
  /** the middle of the drawing the top view shows; the bike where there is none */
  drawing: {x: number; z: number} | undefined;
  /** shakes and fast zooms are left out */
  calm = false;
  /** the width of the picture over its height */
  aspect = 16 / 9;
  readonly #rig: CameraRig;
  readonly #cameras: Record<Shot, PerspectiveCamera>;
  readonly #look = new Vector3();
  #shot: Shot = 'chase';
  #behind = Math.PI;
  #swing = 0;
  #shake = 0;
  #time = 0;

  constructor(stage: Stage2D) {
    this.#rig = new CameraRig(stage, {pitchLimit: Math.PI / 2});
    const camera = (fov: number) => new PerspectiveCamera(fov, 16 / 9, NEAR, FAR);
    this.#cameras = {chase: camera(56), low: camera(48), stand: camera(40), high: camera(46), top: camera(40)};
    // it looks straight down: up on the picture is the way to the city
    this.#cameras.top.up.set(0, 0, -1);
    void this.#rig.moveTo(this.#cameras.chase, 0);
  }

  /** where the camera stands */
  get eye(): Vector3 {
    return this.#cameras[this.#shot].position;
  }

  get shot(): Shot {
    return this.#shot;
  }

  /** Shows another shot: cut, or flown to within `seconds`. */
  show(shot: Shot, bike: Bike, seconds = 0): void {
    if (shot === this.#shot) return;
    this.#shot = shot;
    if (shot === 'stand') {
      // where the bike will be in a moment, a few steps to the south, so that the city stands behind it
      const {position} = this.#cameras.stand;
      position.set(bike.x + bike.vx * 1.1 - 3, 0.95, bike.z + bike.vz * 1.1 + 8.5);
    }
    if (shot === 'chase') this.#behind = this.#heading(bike);
    this.#place(bike, 0);
    void this.#rig.moveTo(this.#cameras[shot], seconds);
  }

  /** Turns the chase camera behind the bike at once, after it was set somewhere else. */
  settle(bike: Bike): void {
    this.#behind = this.#heading(bike);
    this.#place(bike, 0);
  }

  #heading({yaw, vx, vz, speed}: Bike): number {
    return speed > 3 ? yaw + turnBetween(yaw, Math.atan2(vx, vz)) * 0.7 : yaw;
  }

  update(bike: Bike, seconds: number): void {
    this.#time += seconds;
    this.#shake = damp(Math.max(this.#shake, this.calm ? 0 : Math.min(bike.landed / 12, 1)), 0, 5, seconds);
    this.#place(bike, seconds);
    this.#rig.step(seconds);
    const at = this.#shot === 'top' ? (this.drawing ?? bike) : bike;
    this.focus.x = at.x;
    this.focus.z = at.z;
  }

  #place(bike: Bike, seconds: number): void {
    const {x, y, z, speed, boost, slip, lean} = bike;
    const {chase, low, stand, high, top} = this.#cameras;
    const jolt = this.#shake * 0.22;
    const [sx, sy] = [Math.sin(this.#time * 71) * jolt, Math.sin(this.#time * 83 + 1) * jolt];

    // behind the way it goes, not the way it points: a drift shows the flank of the bike
    this.#behind += turnBetween(this.#behind, this.#heading(bike)) * (1 - Math.exp(-4.2 * seconds));
    this.#swing = damp(this.#swing, lean * 1.5, 3, seconds);
    const [sin, cos] = [Math.sin(this.#behind), Math.cos(this.#behind)];
    const back = 5.1 + clamp(speed / 40, 0, 1) * 1.5 - slip * 0.4;
    const aside = 0.85 + this.#swing;
    chase.position.set(x - sin * back + cos * aside + sx, 2.35 + y * 0.8 + sy, z - cos * back - sin * aside);
    chase.lookAt(this.#look.set(x + sin * 4.5, 1.05 + y * 0.72, z + cos * 4.5));
    chase.rotateZ(clamp(lean * 0.09, -0.08, 0.08));
    chase.fov = lerp(56, this.calm ? 60 : 74, boost);
    chase.updateProjectionMatrix();

    const drift = Math.sin(this.#time * 0.35);
    low.position.set(x + 2.4 + drift * 0.8, 0.62 + y * 0.6, z + 4.3);
    low.lookAt(this.#look.set(x - 0.5, 1 + y * 0.8, z - 1.5));

    // it follows the bike with its lens as well: the farther off, the longer
    stand.lookAt(this.#look.set(x, 1.1 + y * 0.8, z));
    const off = stand.position.distanceTo(this.#look);
    stand.fov = clamp(MathUtils.radToDeg(Math.atan(2.9 / off)) * 2, 13, 52);
    stand.updateProjectionMatrix();

    high.position.set(x - 5 + drift * 3, 10.5, z + 19);
    high.lookAt(this.#look.set(x, 0, z - 5));

    const over = this.drawing;
    // the drawing stands a little to the right, beside the panel of the page
    const [tx, tz] = over ? [over.x - (this.aspect > 1.2 ? 7 : 0), over.z + 1] : [x, z];
    top.position.set(
      tx,
      over ? Math.max(SPREAD.halfV + 6, (SPREAD.halfU + 9) / this.aspect) / Math.tan(MathUtils.degToRad(20)) : 66,
      tz,
    );
    top.lookAt(this.#look.set(tx, 0, tz));
  }

  dispose(): void {
    this.#rig.dispose();
  }
}
