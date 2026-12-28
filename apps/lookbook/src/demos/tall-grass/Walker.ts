import {MathUtils} from 'three/webgpu';
import {BOUNDS, keepOut} from './plan';

/** What the hand on the keys, a thumb or the pilot wants. */
export interface Wish {
  /** the way over the ground, together at most 1 long */
  x: number;
  z: number;
  run: boolean;
  crouch: boolean;
}

/** The clips of the scavenger that go on for as long as one likes. */
export type Stance = 'idle' | 'walk' | 'run' | 'crouch' | 'creep' | 'push';

const PACE = {walk: 2.2, run: 4.9, creep: 1.35, push: 1.25};
/** how far ahead of the scavenger the mower rolls */
export const HANDLE = 1.12;
const {clamp, damp} = MathUtils;
const {sin, cos, atan2, hypot, PI} = Math;
export const turnBetween = (from: number, to: number): number => ((((to - from + PI) % (2 * PI)) + 2 * PI) % (2 * PI)) - PI;

/** The scavenger on foot: walks, runs, creeps, and pushes the mower once it is in hand. */
export class Walker {
  x: number;
  z: number;
  /** as `rotation.y` of a figure that looks along +z */
  yaw = PI;
  vx = 0;
  vz = 0;
  crouched = false;
  /** the seconds since it was pulled down; none while it stands */
  down = Number.POSITIVE_INFINITY;
  readonly mower = {x: 0, z: 0, yaw: 0, held: false};

  constructor(x: number, z: number) {
    this.x = x;
    this.z = z;
  }

  get speed(): number {
    return hypot(this.vx, this.vz);
  }

  get isDown(): boolean {
    return this.down !== Number.POSITIVE_INFINITY;
  }

  get stance(): Stance {
    const {speed} = this;
    if (this.mower.held) return 'push';
    if (this.crouched) return speed > 0.15 ? 'creep' : 'crouch';
    return speed < 0.15 ? 'idle' : speed < 3.2 ? 'walk' : 'run';
  }

  /** Whether the mower is near enough to be taken. */
  get canTake(): boolean {
    return !this.mower.held && hypot(this.mower.x - this.x, this.mower.z - this.z) < 2;
  }

  /** Takes the mower, or lets it stand. */
  handle(): void {
    if (this.mower.held) this.mower.held = false;
    else if (this.canTake) {
      this.mower.held = true;
      this.yaw = this.mower.yaw;
      this.crouched = false;
    }
  }

  /** Stands somewhere, at rest. */
  place(x: number, z: number, yaw: number): void {
    Object.assign(this, {x, z, yaw, vx: 0, vz: 0, down: Number.POSITIVE_INFINITY, crouched: false});
    this.mower.held = false;
  }

  update(wish: Wish, seconds: number): void {
    if (this.isDown) {
      this.down += seconds;
      this.vx = damp(this.vx, 0, 6, seconds);
      this.vz = damp(this.vz, 0, 6, seconds);
      return;
    }
    const push = this.mower.held;
    this.crouched = wish.crouch && !push;
    const want = Math.min(1, hypot(wish.x, wish.z));
    const pace = want * (push ? PACE.push : this.crouched ? PACE.creep : wish.run ? PACE.run : PACE.walk);
    if (want > 0.05) {
      const turn = turnBetween(this.yaw, atan2(wish.x, wish.z));
      // the mower is turned like a ship
      this.yaw += push ? clamp(turn, -0.9 * seconds, 0.9 * seconds) : turn * (1 - Math.exp(-9 * seconds));
    }
    const ease = push ? 4 : 9;
    this.vx = damp(this.vx, sin(this.yaw) * pace, ease, seconds);
    this.vz = damp(this.vz, cos(this.yaw) * pace, ease, seconds);
    this.x = clamp(this.x + this.vx * seconds, BOUNDS.left, BOUNDS.right);
    this.z = clamp(this.z + this.vz * seconds, BOUNDS.far, BOUNDS.near);
    keepOut(this, 0.4);
    if (push) {
      const [x, z] = [this.x + sin(this.yaw) * HANDLE, this.z + cos(this.yaw) * HANDLE];
      Object.assign(this.mower, {x, z, yaw: this.yaw});
    }
  }
}
