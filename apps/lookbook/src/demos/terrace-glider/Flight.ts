/** What flying asks of the land: `Terrain` answers it, or a function of a spec. */
export interface GroundBelow {
  height(x: number, z: number): number;
}

/** What the hands of the pilot say, each from -1 to 1. */
export interface Stick {
  /** left to right */
  roll: number;
  /** nose down to nose up */
  pitch: number;
  boost: boolean;
}

export type FlightEvent = 'touch' | 'brush' | 'crash' | 'relaunch' | 'stall';

const GRAVITY = 9.8;
/** metres a second: what the motor alone keeps up, and what the wing needs to carry */
const CRUISE = 44;
export const STALL = 21;
/** the height the glider lies above the ground when it skids, and the one below which the air under the wing carries */
const BELLY = 1.3;
export const CUSHION = 12;
/** the slope is felt over this many metres, so that the wall of a terrace is a bump and a cliff is a cliff */
const FEEL = 7;
/** flown into the ground more steeply than this, the glider breaks */
const BREAKS = Math.sin((27 * Math.PI) / 180);
const TUMBLE = 1.5;

const clamp = (value: number, low: number, high: number): number => Math.min(high, Math.max(low, value));

/**
 * The flight of the glider: an arcade wing with weight. Height is traded for speed and back, a bank turns it, too
 * little speed lets the nose fall, and close above the ground a cushion of air carries it and charges the motor. All
 * it knows of the land is `height()`.
 */
export class Flight {
  x = 0;
  y = 0;
  z = 0;
  /** where the nose points, in radians: 0 along +Z, growing to the left */
  yaw = 0;
  pitch = 0;
  /** below 0 leaning to the left */
  bank = 0;
  speed = CRUISE;
  /** the charge of the motor, 0 to 1 */
  charge = 0.6;
  /** metres above the ground */
  clearance = 100;
  boosting = false;
  stalled = false;
  /** how hard the belly drags over the ground, 0 to 1 */
  skid = 0;
  /** the seconds since a crash, or below 0 in flight */
  crashed = -1;
  onEvent: ((event: FlightEvent) => void) | undefined;
  #bankRate = 0;
  #pitchRate = 0;
  #brushed = 0;

  /** Puts the glider into the air. */
  launch(x: number, y: number, z: number, yaw: number, speed = CRUISE, pitch = 0): void {
    Object.assign(this, {x, y, z, yaw, pitch, speed, bank: 0, skid: 0, crashed: -1, stalled: false});
    this.#bankRate = this.#pitchRate = 0;
  }

  /** where the nose points */
  get ahead(): [number, number, number] {
    const flat = Math.cos(this.pitch);
    return [Math.sin(this.yaw) * flat, Math.sin(this.pitch), Math.cos(this.yaw) * flat];
  }

  /** Into something solid. */
  strike(): void {
    if (this.crashed >= 0) return;
    this.crashed = 0;
    this.onEvent?.('crash');
  }

  /** Through the crown of a tree: it costs speed. */
  brush(seconds: number): void {
    if (this.crashed >= 0) return;
    if (!this.#brushed) this.onEvent?.('brush');
    this.#brushed = 0.4;
    this.speed = Math.max(24, this.speed * Math.exp(-seconds * 1.8));
  }

  step(seconds: number, stick: Stick, ground: GroundBelow): void {
    this.#brushed = Math.max(0, this.#brushed - seconds);
    // a dropped frame is flown in short steps: at 90 m/s one long one ends inside the hill
    for (let left = Math.min(seconds, 0.1); left > 1e-6; left -= 1 / 90) this.#step(Math.min(left, 1 / 90), stick, ground);
  }

  #step(dt: number, stick: Stick, ground: GroundBelow): void {
    if (this.crashed >= 0) {
      this.#tumble(dt, ground);
      return;
    }
    const grip = clamp((this.speed - STALL * 0.6) / STALL, 0.25, 1);

    // the bank swings in like a weight on a spring, the turn follows from it
    const wanted = stick.roll * 1.2;
    this.#bankRate += ((wanted - this.bank) * 26 - this.#bankRate * 8.4) * dt * grip;
    this.bank += this.#bankRate * dt;
    this.yaw -= ((GRAVITY * 2.1 * Math.tan(clamp(this.bank, -1.25, 1.25))) / Math.max(this.speed, 26)) * dt;

    if (!this.stalled && this.speed < STALL && this.clearance > 4) {
      this.stalled = true;
      this.onEvent?.('stall');
    } else if (this.stalled && this.speed > STALL * 1.45) this.stalled = false;

    const pull = this.stalled ? -0.9 : stick.pitch;
    this.#pitchRate += (pull * 1.25 * grip - this.#pitchRate) * (1 - Math.exp(-dt * 6));
    if (stick.pitch === 0 && !this.stalled) this.#pitchRate -= (this.pitch + 0.03) * 1.6 * dt;
    this.pitch = clamp(this.pitch + this.#pitchRate * dt, -1.25, 1.05);

    this.boosting = stick.boost && this.charge > 0.01 && !this.stalled;
    this.charge = clamp(this.charge + (this.boosting ? -0.24 : 0.02) * dt, 0, 1);
    const drag = (this.speed / CRUISE) ** 2 * 7;
    this.speed += (7 - drag + (this.boosting ? 21 : 0) - GRAVITY * 1.7 * Math.sin(this.pitch)) * dt;
    this.speed = Math.max(8, this.speed);

    const [dx, dy, dz] = this.ahead;
    this.x += dx * this.speed * dt;
    this.z += dz * this.speed * dt;
    // a wing on its side carries less, and a stalled one nothing
    const sink = (1 - Math.cos(this.bank)) * 7 + (this.stalled ? 9 : 0);
    this.y += (dy * this.speed - sink) * dt;

    this.#meetGround(dt, ground);
  }

  #meetGround(dt: number, ground: GroundBelow): void {
    const {x, z} = this;
    const floor = ground.height(x, z);
    const [dx, dy, dz] = this.ahead;
    // the slope along the way and across it, felt over a wing's width
    const slopeX = (ground.height(x + FEEL, z) - ground.height(x - FEEL, z)) / (2 * FEEL);
    const slopeZ = (ground.height(x, z + FEEL) - ground.height(x, z - FEEL)) / (2 * FEEL);
    this.clearance = this.y - floor;

    if (this.clearance < CUSHION) {
      const close = 1 - Math.max(0, this.clearance) / CUSHION;
      const climb = slopeX * dx + slopeZ * dz;
      // the air under the wing pushes the nose along the slope, the harder the closer
      if (dy < climb) this.pitch += (Math.atan(climb) - this.pitch) * close * close * 3.4 * dt;
      this.charge = clamp(this.charge + close * 0.22 * dt, 0, 1);
    }

    if (this.clearance > BELLY) {
      this.skid = Math.max(0, this.skid - dt * 4);
      return;
    }
    const into = -(dy - slopeX * dx - slopeZ * dz) / Math.hypot(slopeX, 1, slopeZ);
    if (into > BREAKS) {
      this.strike();
      return;
    }
    if (this.skid === 0) this.onEvent?.('touch');
    this.skid = Math.min(1, this.skid + dt * 6);
    this.y = floor + BELLY;
    this.clearance = BELLY;
    const along = Math.atan(slopeX * dx + slopeZ * dz);
    if (this.pitch < along + 0.05) this.pitch += (along + 0.06 - this.pitch) * (1 - Math.exp(-dt * 14));
    this.speed -= 13 * dt;
    this.bank *= Math.exp(-dt * 5);
    // too slow to skid on: the motors lift it off again
    if (this.speed < 13) this.launch(this.x, this.y + 1.5, this.z, this.yaw, 34, 0.62);
  }

  /** After a crash the glider rolls over the ground, and is back in the air above the place. */
  #tumble(dt: number, ground: GroundBelow): void {
    this.crashed += dt;
    this.speed *= Math.exp(-dt * 3);
    const [dx, , dz] = this.ahead;
    this.x += dx * this.speed * dt;
    this.z += dz * this.speed * dt;
    this.y = ground.height(this.x, this.z) + BELLY + Math.abs(Math.sin(this.crashed * 7)) * 2 * (1 - this.crashed / TUMBLE);
    this.bank += 9 * dt * (1 - this.crashed / TUMBLE);
    if (this.crashed < TUMBLE) return;
    // out of the hill: over whatever stands ahead
    let top = this.y;
    for (let way = 0; way <= 240; way += 20) top = Math.max(top, ground.height(this.x + dx * way, this.z + dz * way));
    this.launch(this.x, top + 30, this.z, this.yaw, CRUISE);
    this.clearance = this.y - ground.height(this.x, this.z);
    this.onEvent?.('relaunch');
  }
}
