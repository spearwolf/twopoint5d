import {MathUtils} from 'three/webgpu';

/** What the hands on the bike say in this frame. */
export interface Grip {
  /** -1 left to 1 right */
  steer: number;
  /** -1 brakes, 1 full throttle */
  throttle: number;
  /** the rear wheel lets go of the ground */
  drift: boolean;
  boost: boolean;
  /** jump, as soon as the wheels are on the ground */
  jump: boolean;
}

/** How high the ground stands at a place: 0 on the lake bed, more on a ramp. */
export type FloorAt = (x: number, z: number) => number;

/** the pull down, in units a second²: twice the earth's, so that a jump is over before the hand lets go */
export const GRAVITY = 21;
/** from the middle of the bike to the hub of each wheel */
export const HUB = 1.02;

const [TOP, TOP_BOOST] = [25, 40];
const [PULL, PULL_BOOST, BRAKE] = [15, 30, 26];
/** how fast the way across dies away, a second: on grip and in a drift */
const [HOLD, HOLD_DRIFT] = [8.5, 1.35];
const JUMP = 8.2;
/** a step up the wheels climb; anything higher is a wall */
const STEP = 0.7;

const {clamp, damp, lerp} = MathUtils;

/**
 * The bike as a point with a heading: where it points and where it goes are two things, and what lies between them is
 * the drift. The tracks, the dust, the lean and the camera read it; it knows none of them.
 */
export class Bike {
  x = 0;
  y = 0;
  z = 0;
  /** the way it points, as `rotation.y` of what looks along +z */
  yaw = Math.PI;
  /** the way it goes, in units a second */
  vx = 0;
  vy = 0;
  vz = 0;
  /** about its long axis, in radians: positive to the left */
  lean = 0;
  /** nose up, in radians */
  pitch = 0;
  /** 0 rolling to 1 sliding */
  slip = 0;
  boost = 0;
  airborne = false;
  /** how hard it came down in this frame, in units a second; 0 in every other */
  landed = 0;

  get speed(): number {
    return Math.hypot(this.vx, this.vz);
  }

  /** Whether it goes backwards, as it does when it brakes at a standstill. */
  get #ahead(): number {
    return this.vx * Math.sin(this.yaw) + this.vz * Math.cos(this.yaw);
  }

  ride({steer, throttle, drift, boost, jump}: Grip, seconds: number, floorAt: FloorAt): void {
    const steps = Math.max(1, Math.ceil(seconds / 0.017));
    let landed = 0;
    for (let i = 0; i < steps; i++) {
      this.#step(steer, throttle, drift, boost, jump && i === 0, seconds / steps, floorAt);
      landed = Math.max(landed, this.landed);
    }
    this.landed = landed;
  }

  #step(steer: number, throttle: number, drift: boolean, boost: boolean, jump: boolean, dt: number, floorAt: FloorAt): void {
    this.boost = damp(this.boost, boost && throttle >= 0 ? 1 : 0, 6, dt);
    let ahead = this.#ahead;
    const speed = this.speed;
    let turn = 0;
    if (!this.airborne) {
      // a slow bike turns on the spot only as far as it rolls, a fast one runs wide
      const rolling = clamp(speed / 5, 0, 1);
      turn = -steer * rolling * (drift ? lerp(3.4, 2.3, speed / TOP_BOOST) : lerp(2.5, 1.25, clamp(speed / TOP, 0, 1)));
      if (ahead < -0.5) turn = -turn;
      this.yaw += turn * dt;
      ahead = this.#ahead;
    } else {
      this.yaw += -steer * 0.8 * dt;
    }

    const [fx, fz] = [Math.sin(this.yaw), Math.cos(this.yaw)];
    let across = this.vx * fz - this.vz * fx;
    if (!this.airborne) {
      const before = Math.abs(across);
      across *= Math.exp(-(drift ? HOLD_DRIFT : HOLD) * dt);
      const top = boost ? TOP_BOOST : TOP;
      if (throttle > 0 || boost) {
        const pull = boost ? PULL_BOOST : PULL * throttle;
        if (ahead < top) ahead = Math.min(top, ahead + pull * dt * (1 - 0.6 * clamp(ahead / top, 0, 1)));
      } else if (throttle < 0) {
        ahead = Math.max(-6, ahead - (ahead > 0 ? BRAKE : 8) * dt);
      }
      if (ahead > top || throttle === 0) ahead *= Math.exp(-(ahead > top ? 0.9 : 0.55) * dt);
      // what the slide gives up drives the bike on: a drift costs little
      ahead += Math.sign(ahead) * (before - Math.abs(across)) * 0.45;
    }
    this.vx = fx * ahead + fz * across;
    this.vz = fz * ahead - fx * across;

    const nextX = this.x + this.vx * dt;
    const nextZ = this.z + this.vz * dt;
    if (floorAt(nextX, nextZ) - this.y > STEP) {
      // a wall: thrown back, and slower
      this.vx *= -0.35;
      this.vz *= -0.35;
    } else {
      this.x = nextX;
      this.z = nextZ;
    }

    this.landed = 0;
    const floor = floorAt(this.x, this.z);
    if (this.airborne) {
      this.vy -= GRAVITY * dt;
      this.y += this.vy * dt;
      if (this.y <= floor) {
        this.landed = -this.vy;
        this.#putDown(floor);
      }
    } else {
      const climb = (floor - this.y) / dt;
      if (jump) this.vy = JUMP + Math.max(0, climb);
      // off the edge of a ramp it flies on the way it climbed
      if (jump || floor < this.y - 0.12) {
        this.airborne = true;
        this.y += this.vy * dt;
      } else {
        this.y = floor;
        this.vy = clamp(climb, -4, 14);
      }
    }
    this.#posture(turn, across, dt);
  }

  /** Takes the bike along a way worked out beforehand: at `(x, y, z)`, `yaw` where it points, `vx, vz` where it goes. */
  carry(x: number, y: number, z: number, yaw: number, vx: number, vz: number, seconds: number): void {
    const dt = Math.max(seconds, 1e-4);
    const turn = MathUtils.euclideanModulo(yaw - this.yaw + Math.PI, 2 * Math.PI) - Math.PI;
    const flew = this.airborne;
    this.vy = (y - this.y) / dt;
    this.airborne = y > 0.02;
    this.landed = flew && !this.airborne ? Math.max(6, -this.vy) : 0;
    Object.assign(this, {x, y, z, yaw, vx, vz});
    if (this.landed > 0) this.#putDown(y);
    this.boost = damp(this.boost, 0, 6, dt);
    this.#posture(turn / dt, vx * Math.cos(yaw) - vz * Math.sin(yaw), dt);
  }

  #putDown(floor: number): void {
    this.y = floor;
    this.vy = 0;
    this.airborne = false;
  }

  #posture(turn: number, across: number, dt: number): void {
    const speed = this.speed;
    this.slip = damp(this.slip, this.airborne ? 0 : clamp((Math.abs(across) - 1.2) / 6, 0, 1), 14, dt);
    const lean = this.airborne ? 0 : clamp((turn * speed) / 40, -0.8, 0.8);
    this.lean = damp(this.lean, lean, 7, dt);
    const pitch = this.airborne ? clamp(this.vy * 0.04, -0.4, 0.35) : clamp(Math.atan2(this.vy, Math.max(speed, 6)), -0.5, 0.5);
    this.pitch = damp(this.pitch, pitch + this.boost * 0.05, 9, dt);
  }
}
