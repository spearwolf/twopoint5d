import {MathUtils} from 'three/webgpu';
import {turnBetween} from './signature';

/** What a hunter runs after. */
export interface Prey {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
  readonly speed: number;
  /** how hard it came down in this frame, 0 in every other */
  readonly landed: number;
}

/** A place to keep clear of. */
export interface Obstacle {
  readonly x: number;
  readonly z: number;
}

/** One foot: it stands on its place while the body goes on, and steps when it hangs too far behind. */
export interface Foot {
  /** where the foot belongs, beside the body: across to its left, and ahead */
  readonly aside: number;
  readonly ahead: number;
  x: number;
  y: number;
  z: number;
  /** 0 to 1 on its way through the air; 1 while it stands */
  swing: number;
  fromX: number;
  fromZ: number;
  toX: number;
  toZ: number;
}

export const STANDING = 1.5;
const [TOP, PULL, TURN] = [23, 17, 3.4];
const [STRETCH, STEP_SECONDS] = [1.15, 0.13];
const GRAVITY = 21;
/** the shock ring of a landing reaches this far, the bike itself this near */
const [BLAST, BUMP] = [7.5, 1.9];
const [DOWN, UP] = [1.7, 0.6];

const {clamp, damp, lerp} = MathUtils;

/** A drone on four legs: it takes its place in the pack behind the prey, trots on two legs of four, and is thrown over by a blow. */
export class Hunter {
  x: number;
  y = STANDING;
  z: number;
  yaw = 0;
  /** how far it is turned over, in radians about its long axis */
  roll = 0;
  vx = 0;
  vy = 0;
  vz = 0;
  /** the seconds since it was thrown over; none while it runs */
  thrown = Number.POSITIVE_INFINITY;
  readonly feet: readonly Foot[];
  readonly #place: number;
  #spin = 0;

  /** `place` is its number in the pack. */
  constructor(place: number, x: number, z: number) {
    this.#place = place;
    this.x = x;
    this.z = z;
    // front left, front right, rear left, rear right
    this.feet = [
      [1.35, 1.5],
      [-1.35, 1.5],
      [1.5, -0.85],
      [-1.5, -0.85],
    ].map(([aside, ahead]) => ({
      aside: aside!,
      ahead: ahead!,
      x: x + aside!,
      y: 0,
      z: z + ahead!,
      swing: 1,
      fromX: x,
      fromZ: z,
      toX: x + aside!,
      toZ: z + ahead!,
    }));
  }

  get running(): boolean {
    return this.thrown === Number.POSITIVE_INFINITY;
  }

  /**
   * `pack` are the others it keeps clear of, and whatever else it must not run into — the camera, say. `onStep` is called as a
   * foot comes down, `onThrown` as a blow takes it off its feet.
   */
  update(seconds: number, prey: Prey, pack: readonly Obstacle[], onStep: (foot: Foot) => void, onThrown: () => void): void {
    if (this.running) {
      const away = Math.hypot(this.x - prey.x, this.z - prey.z);
      const blow =
        prey.landed > 5 && away < BLAST ? 1 - (away / BLAST) * 0.6 : prey.speed > 9 && prey.y < 1.4 && away < BUMP ? 0.8 : 0;
      if (blow > 0) {
        this.#throw(prey, blow);
        onThrown();
      }
    }
    if (this.running) this.#run(seconds, prey, pack);
    else this.#tumble(seconds);
    this.#walk(seconds, onStep);
  }

  #throw(prey: Prey, blow: number): void {
    const way = Math.atan2(this.x - prey.x, this.z - prey.z);
    const force = 7 + 6 * blow;
    this.vx = Math.sin(way) * force + this.vx * 0.3;
    this.vz = Math.cos(way) * force + this.vz * 0.3;
    this.vy = 5 + 4 * blow;
    this.#spin = (this.#place % 2 === 0 ? 1 : -1) * (5 + 4 * blow);
    this.thrown = 0;
  }

  #tumble(seconds: number): void {
    this.thrown += seconds;
    const floor = 0.42;
    if (this.y > floor || this.vy > 0) {
      this.vy -= GRAVITY * seconds;
      this.y = Math.max(floor, this.y + this.vy * seconds);
      this.roll += this.#spin * seconds;
      if (this.y === floor) this.vy = 0;
    } else {
      // it lies on its back, slides to a stop, and turns itself over again
      const drag = Math.exp(-5 * seconds);
      this.vx *= drag;
      this.vz *= drag;
      const rising = clamp((this.thrown - DOWN) / UP, 0, 1);
      this.roll = damp(
        this.roll,
        Math.round(this.roll / (2 * Math.PI)) * 2 * Math.PI + (rising > 0 ? 0 : Math.PI),
        rising > 0 ? 9 : 6,
        seconds,
      );
      this.y = lerp(floor, STANDING, rising * rising);
      if (rising === 1) {
        this.thrown = Number.POSITIVE_INFINITY;
        this.roll = 0;
      }
    }
    this.x += this.vx * seconds;
    this.z += this.vz * seconds;
  }

  #run(seconds: number, prey: Prey, pack: readonly Obstacle[]): void {
    // its place in the pack: a wedge behind a prey that runs, a ring around one that stands
    const side = this.#place % 2 === 0 ? 1 : -1;
    const row = 1 + Math.floor(this.#place / 2);
    const ringed = clamp(1 - prey.speed / 7, 0, 1);
    const [aside, behind] = [side * (2.6 + 1.9 * row), 5.5 + 3.6 * row];
    const around = prey.yaw + this.#place * 2.4;
    const goalX = lerp(
      prey.x - Math.sin(prey.yaw) * behind + Math.cos(prey.yaw) * aside,
      prey.x + Math.sin(around) * 6.5,
      ringed,
    );
    const goalZ = lerp(
      prey.z - Math.cos(prey.yaw) * behind - Math.sin(prey.yaw) * aside,
      prey.z + Math.cos(around) * 6.5,
      ringed,
    );
    let [wx, wz] = [goalX - this.x, goalZ - this.z];
    const far = Math.hypot(wx, wz);
    const pace = clamp(far * 1.6, 0, TOP + clamp(far - 25, 0, 12)) / Math.max(far, 0.01);
    wx *= pace;
    wz *= pace;
    for (const other of pack) {
      const [ox, oz] = [this.x - other.x, this.z - other.z];
      const near = Math.hypot(ox, oz);
      if (other === this || near > 4.4 || near === 0) continue;
      wx += (ox / near) * (4.4 - near) * 6;
      wz += (oz / near) * (4.4 - near) * 6;
    }
    const change = Math.hypot(wx - this.vx, wz - this.vz);
    const share = Math.min(1, (PULL * seconds) / Math.max(change, 0.001));
    this.vx += (wx - this.vx) * share;
    this.vz += (wz - this.vz) * share;
    this.x += this.vx * seconds;
    this.z += this.vz * seconds;
    const speed = Math.hypot(this.vx, this.vz);
    const look = speed > 1.5 ? Math.atan2(this.vx, this.vz) : Math.atan2(prey.x - this.x, prey.z - this.z);
    this.yaw += clamp(turnBetween(this.yaw, look), -TURN * seconds, TURN * seconds);
    this.y = damp(this.y, STANDING - clamp(speed / TOP, 0, 1) * 0.18, 8, seconds);
  }

  #walk(seconds: number, onStep: (foot: Foot) => void): void {
    const [sin, cos] = [Math.sin(this.yaw), Math.cos(this.yaw)];
    const speed = Math.hypot(this.vx, this.vz);
    const step = STEP_SECONDS * lerp(1.5, 1, clamp(speed / 12, 0, 1));
    this.feet.forEach((foot, i) => {
      const homeX = this.x + cos * foot.aside + sin * foot.ahead;
      const homeZ = this.z - sin * foot.aside + cos * foot.ahead;
      if (!this.running) {
        // the legs of one thrown over hang where its body is
        foot.x = damp(foot.x, this.x + (homeX - this.x) * 0.75, 14, seconds);
        foot.z = damp(foot.z, this.z + (homeZ - this.z) * 0.75, 14, seconds);
        foot.y = this.y + Math.cos(this.roll) * -0.9 + 0.5;
        foot.swing = 0.99;
        foot.fromX = foot.toX = foot.x;
        foot.fromZ = foot.toZ = foot.z;
        return;
      }
      if (foot.swing < 1) {
        foot.swing = Math.min(1, foot.swing + seconds / step);
        // the place it goes to runs on with the body until it is reached
        const lead = step * 0.9 + (1 - foot.swing) * step;
        foot.toX = homeX + this.vx * lead;
        foot.toZ = homeZ + this.vz * lead;
        foot.x = lerp(foot.fromX, foot.toX, foot.swing);
        foot.z = lerp(foot.fromZ, foot.toZ, foot.swing);
        foot.y = Math.sin(foot.swing * Math.PI) * lerp(0.35, 0.75, clamp(speed / TOP, 0, 1));
        if (foot.swing === 1) {
          foot.y = 0;
          onStep(foot);
        }
        return;
      }
      // two feet stand while two step: the pairs across, front left with rear right
      const pair = i === 0 || i === 3 ? [1, 2] : [0, 3];
      const stands = pair.every((k) => this.feet[k]!.swing === 1);
      const lag = Math.hypot(homeX - foot.x, homeZ - foot.z);
      if ((stands && lag > STRETCH * lerp(0.45, 1, clamp(speed / 8, 0, 1))) || lag > 3.2) {
        foot.fromX = foot.x;
        foot.fromZ = foot.z;
        foot.swing = 0;
      }
    });
  }
}
