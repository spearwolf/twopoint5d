import type {Contact} from './crash';

export interface Pedals {
  /** 1 full throttle, −1 the brake, and backwards once it stands */
  throttle: number;
  /** −1 to the left, 1 to the right */
  steer: number;
  handbrake: boolean;
  boost: boolean;
}

/** metres a second, flat out and on the bottle */
export const [TOP_SPEED, BOOST_SPEED] = [52, 76];
const REVERSE_SPEED = 12;
/** metres a second, each second */
const [ENGINE, BOOST, BRAKE, ROLL] = [21, 34, 40, 2.4];
/** how fast sideways motion dies, per second: on the asphalt, in the dirt, on the handbrake */
const [ASPHALT_GRIP, DIRT_GRIP, SLIDE_GRIP] = [6.5, 3.2, 0.95];
/** how hard it may be pulled aside in a bend, in metres a second, each second */
const [ASPHALT_HOLD, DIRT_HOLD] = [33, 25];
const WHEELBASE = 2.9;
/** a step of the physics, in seconds: the same drift at every frame rate */
const STEP = 1 / 120;

/** The car as physics: where it is, where it points and where it goes, which in a drift are three things. It looks along +z at `yaw` 0. */
export class Drive {
  x = 0;
  z = 0;
  yaw = 0;
  vx = 0;
  vz = 0;
  /** radians a second */
  spin = 0;
  /** the angle of the front wheels */
  wheels = 0;
  /** how much it goes sideways, 0 to 1 */
  slip = 0;
  /** the push of the engine and the brake, for the body to lean by */
  push = 0;
  #rest = 0;

  /** metres a second along the way it points; below 0 backwards */
  get speed(): number {
    return this.vx * Math.sin(this.yaw) + this.vz * Math.cos(this.yaw);
  }

  place(x: number, z: number, yaw: number, speed = 0): void {
    this.x = x;
    this.z = z;
    this.yaw = yaw;
    this.vx = Math.sin(yaw) * speed;
    this.vz = Math.cos(yaw) * speed;
    this.spin = this.wheels = this.slip = this.push = 0;
  }

  update(seconds: number, pedals: Readonly<Pedals>, onAsphalt: boolean): void {
    this.#rest += Math.min(seconds, 0.1);
    while (this.#rest >= STEP) {
      this.#rest -= STEP;
      this.#step(pedals, onAsphalt);
    }
  }

  #step({throttle, steer, handbrake, boost}: Readonly<Pedals>, onAsphalt: boolean): void {
    const [sin, cos] = [Math.sin(this.yaw), Math.cos(this.yaw)];
    let ahead = this.vx * sin + this.vz * cos;
    let aside = this.vz * sin - this.vx * cos; // to its right

    const top = (boost ? BOOST_SPEED : TOP_SPEED) * (onAsphalt ? 1 : 0.8);
    let push = 0;
    if (throttle > 0) push = ahead < 0 ? BRAKE : throttle * (boost ? BOOST : ENGINE) * Math.max(0, 1 - (ahead / top) ** 2);
    else if (throttle < 0)
      push = ahead > 0.5 ? throttle * BRAKE : throttle * ENGINE * 0.6 * Math.max(0, 1 + ahead / REVERSE_SPEED);
    this.push += (push - this.push) * Math.min(1, STEP * 9);
    ahead += push * STEP;
    // rolling, the air, and whatever is faster than the engine carries: a bottle that has run out
    const drag = (throttle === 0 ? ROLL : 0) + (handbrake ? 5 : 0) + Math.max(0, Math.abs(ahead) - top) * 0.8;
    ahead -= Math.sign(ahead) * Math.min(Math.abs(ahead), drag * STEP);

    const lock = 0.62 / (1 + Math.abs(ahead) / 17);
    this.wheels += (steer * lock - this.wheels) * Math.min(1, STEP * 11);
    // once it slides sideways for the most part the front wheels have nothing left to turn it by: it hangs in the drift
    const drifting = Math.abs(aside) / (Math.abs(ahead) + Math.abs(aside) + 1);
    const bite = (handbrake ? 1.45 : 1) * (1 - Math.min(0.9, Math.max(0, drifting - 0.28) * 2.6));
    // and at speed the tyres hold it only so tight a bend, on the handbrake a much tighter one
    const hold = ((onAsphalt ? ASPHALT_HOLD : DIRT_HOLD) * (handbrake ? 2.3 : 1)) / Math.max(6, Math.abs(ahead));
    const turn = Math.max(-hold, Math.min(hold, (-ahead * Math.tan(this.wheels) * bite) / WHEELBASE));
    this.spin += (turn - this.spin) * Math.min(1, STEP * (handbrake ? 5 : 9));

    const grip = handbrake ? SLIDE_GRIP : onAsphalt ? ASPHALT_GRIP : DIRT_GRIP;
    const held = aside * Math.exp(-grip * STEP);
    // what the tyres take from the slide they give back ahead, so that a drift does not cost all the speed
    ahead += Math.sign(ahead) * Math.abs(aside - held) * 0.6;
    aside = held;
    this.slip = Math.min(1, Math.abs(aside) / 9);

    this.vx = ahead * sin - aside * cos;
    this.vz = ahead * cos + aside * sin;
    this.yaw += this.spin * STEP;
    this.x += this.vx * STEP;
    this.z += this.vz * STEP;
  }

  /**
   * Pushes the car out of what it ran into, `along` metres ahead of its middle, and throws it back a little.
   * Answers how hard it hit, in metres a second.
   */
  bounce({nx, nz, depth}: Contact, along: number): number {
    this.x += nx * depth;
    this.z += nz * depth;
    const into = -(this.vx * nx + this.vz * nz);
    if (into <= 0) return 0;
    this.vx += nx * into * 1.35;
    this.vz += nz * into * 1.35;
    // scraping along costs speed too
    this.vx *= 0.985;
    this.vz *= 0.985;
    // hit off its middle, it turns away
    const lever = along * (Math.cos(this.yaw) * nx - Math.sin(this.yaw) * nz);
    this.spin += Math.max(-2.5, Math.min(2.5, lever * into * 0.06));
    return into;
  }
}
