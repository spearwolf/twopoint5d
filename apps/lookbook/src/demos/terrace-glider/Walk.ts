import type {GroundBelow} from './Flight';

/** What walking asks of the land. */
export interface GroundUnderfoot extends GroundBelow {
  /** the cosine of the slope at a place: 1 level, 0 upright */
  level(x: number, z: number): number;
}

const RUN = 7.5;
const GRAVITY = 24;
/** steeper than this nobody climbs */
const STEEPEST = Math.cos((50 * Math.PI) / 180);
/** a step no higher than this is taken in the stride: the wall of a terrace is not */
const STRIDE = 0.7;

/** The pilot on foot, on the same ground the glider flew over: `height()` carries the feet, the slope says where they get no hold. */
export class Walk {
  x = 0;
  y = 0;
  z = 0;
  yaw = 0;
  /** metres a second over the ground */
  speed = 0;
  /** metres a second upwards */
  rise = 0;
  standing = true;
  /** the speed the last landing was hit with */
  impact = 0;
  onLand: ((speed: number) => void) | undefined;

  /** Drops the pilot at a place in the air, or sets the feet down on the ground. */
  drop(x: number, y: number, z: number, yaw: number, speed: number, rise: number): void {
    Object.assign(this, {x, y, z, yaw, speed, rise, standing: false});
  }

  jump(): void {
    if (!this.standing) return;
    this.rise = 9.5;
    this.standing = false;
  }

  /** `towards` is where to go, in radians, `undefined` to stand. */
  step(seconds: number, towards: number | undefined, ground: GroundUnderfoot): void {
    const dt = Math.min(seconds, 0.05);
    const hold = this.standing ? 9 : 1.2;
    this.speed += ((towards === undefined ? 0 : RUN) - this.speed) * (1 - Math.exp(-dt * hold));
    if (towards !== undefined) {
      const turn = Math.atan2(Math.sin(towards - this.yaw), Math.cos(towards - this.yaw));
      this.yaw += turn * (1 - Math.exp(-dt * (this.standing ? 11 : 3)));
    }
    this.#move(Math.sin(this.yaw) * this.speed * dt, 0, ground);
    this.#move(0, Math.cos(this.yaw) * this.speed * dt, ground);

    this.rise -= GRAVITY * dt;
    this.y += this.rise * dt;
    const floor = ground.height(this.x, this.z);
    // feet stay on a slope that falls away, unless they jumped
    if (this.y <= floor || (this.standing && this.y - floor < STRIDE)) {
      if (!this.standing) {
        this.impact = -this.rise;
        this.onLand?.(this.impact);
      }
      this.y = floor;
      this.rise = 0;
      this.standing = true;
    } else this.standing = false;
  }

  /** One axis at a time, so that a wall is walked along and not stuck to. */
  #move(dx: number, dz: number, ground: GroundUnderfoot): void {
    const [x, z] = [this.x + dx, this.z + dz];
    const up = ground.height(x, z) - this.y;
    if (up > STRIDE) return;
    if (up > 0 && ground.level(x, z) < STEEPEST) return;
    this.x = x;
    this.z = z;
  }
}
