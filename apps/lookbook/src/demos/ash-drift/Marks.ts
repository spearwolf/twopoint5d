import type {GroundPress, GroundTracks} from '@spearwolf/twopoint5d';
import {type Bike, HUB} from './Bike';
import {type GroundName, type PrintName, STRIDE} from './grounds';

/** where a wheel left its last print */
interface Wheel {
  readonly reach: number;
  readonly press: GroundPress;
  x: number;
  z: number;
}

interface Shock {
  readonly press: GroundPress;
  readonly force: number;
  time: number;
}

/** the seconds the shock ring of a landing runs outwards */
const SHOCK = 0.6;

/** What the bike does to the ground: a print behind each wheel, a press under it, and a crater with a shock ring where it lands. */
export class Marks {
  readonly #tracks: GroundTracks<PrintName>;
  readonly #wheels: readonly Wheel[];
  readonly #shocks: Shock[] = [];

  constructor(tracks: GroundTracks<PrintName>) {
    this.#tracks = tracks;
    // what stands on the ground now is a press: the reeds part around the wheels before a print lies behind them
    this.#wheels = [HUB, -HUB].map((reach) => ({reach, press: tracks.press({radius: 0.34, push: 0, crush: 0}), x: 0, z: 0}));
  }

  update({x, y, z, yaw, slip, speed, landed}: Bike, ground: GroundName, seconds: number): void {
    const onGround = y < 0.03;
    for (const wheel of this.#wheels) {
      const wx = x + Math.sin(yaw) * wheel.reach;
      const wz = z + Math.cos(yaw) * wheel.reach;
      wheel.press.x = wx;
      wheel.press.z = wz;
      // a wheel in the air presses on nothing
      wheel.press.push = onGround ? 0.9 : 0;
      wheel.press.crush = onGround ? 0.9 : 0;
      this.#roll(wheel, wx, wz, ground, wheel.reach < 0 ? slip : slip * 0.5, onGround);
    }
    if (landed > 3 && onGround) this.#land(x, z, ground, Math.min(landed / 11, 1), speed);
    this.#shake(seconds);
  }

  #roll(wheel: Wheel, x: number, z: number, ground: GroundName, slip: number, onGround: boolean): void {
    const dx = x - wheel.x;
    const dz = z - wheel.z;
    const way = Math.hypot(dx, dz);
    // a slow wheel waits until it has a way to draw
    if (onGround && way < STRIDE) return;
    // in the air it leaves nothing, and its last place goes along: no line is drawn over the jump
    if (onGround && way < 4) {
      this.#tracks.leave(slip > 0.3 ? `${ground}-skid` : `${ground}-tyre`, {
        x,
        z,
        yaw: Math.atan2(dx, dz), // the way it went, not the way it points: in a drift the two differ
        length: way,
        scale: 0.85 + 0.35 * slip,
        strength: 0.85 + 0.15 * slip,
      });
    }
    wheel.x = x;
    wheel.z = z;
  }

  #land(x: number, z: number, ground: GroundName, force: number, speed: number): void {
    this.#tracks.leave(`${ground}-crater`, {x, z, yaw: x * 7 + z, scale: 0.55 + 0.45 * force, strength: 0.6 + 0.4 * force});
    // the wave of the blow: a press that grows, lets go and is freed
    const press = this.#tracks.press({x, z, radius: 0.6, push: 1.6, crush: 0.9});
    this.#shocks.push({press, force: force * (0.8 + speed / 60), time: 0});
  }

  #shake(seconds: number): void {
    for (let i = this.#shocks.length - 1; i >= 0; i--) {
      const shock = this.#shocks[i]!;
      shock.time += seconds;
      const t = shock.time / SHOCK;
      if (t >= 1) {
        this.#tracks.freePress(shock.press);
        this.#shocks.splice(i, 1);
        continue;
      }
      shock.press.radius = 0.6 + 4.2 * shock.force * (1 - (1 - t) ** 2);
      shock.press.push = 1.6 * (1 - t);
      shock.press.crush = 0.9 * (1 - t);
    }
  }
}
