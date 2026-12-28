import {Color, PointLight} from 'three/webgpu';

/** Something that burns or shines, somewhere in the squares that stand. */
export interface Lamp {
  x: number;
  y: number;
  z: number;
  color: string;
  power: number;
  /** metres it shines */
  reach: number;
  /** how unsteady it is, 0 to 1 */
  flicker: number;
}

const COUNT = 6;

/** How bright a tube with a loose contact is at `time`: mostly on, with a stutter now and then. */
export function flickerAt(time: number, phase: number, amount: number): number {
  const stutter = Math.sin(time * 1.7 + phase * 9) + Math.sin(time * 0.61 + phase * 23) > 1.25;
  const drop = stutter && Math.sin(time * 47 + phase) > -0.2 ? 1 : 0;
  return 1 - amount * (0.86 * drop + 0.1 * Math.abs(Math.sin(time * 13 + phase * 5)));
}

/**
 * Six lights from the first frame to the last, however many lamps the world has: each frame they are at the lamps
 * nearest to the car. A light that came and went with its square would have three.js build every lit material anew.
 */
export class Lamps {
  readonly lights = Array.from({length: COUNT}, () => new PointLight('#ffffff', 0, 10, 1.6));
  readonly #nearest: {lamp: Lamp; away: number}[] = [];
  readonly #colors = new Map<string, Color>();
  /** 0 for whom flashes are too much */
  unrest = 1;

  update(lamps: ReadonlySet<Lamp>, x: number, z: number, time: number): void {
    this.#nearest.length = 0;
    for (const lamp of lamps) this.#nearest.push({lamp, away: Math.hypot(lamp.x - x, lamp.z - z)});
    this.#nearest.sort((a, b) => a.away - b.away);
    this.lights.forEach((light, i) => {
      const found = this.#nearest[i];
      // off by its intensity: `visible` would count as a light less, and that is what costs
      light.intensity = 0;
      if (found === undefined) return;
      const {lamp, away} = found;
      light.position.set(lamp.x, lamp.y, lamp.z);
      light.distance = lamp.reach;
      let color = this.#colors.get(lamp.color);
      if (color === undefined) this.#colors.set(lamp.color, (color = new Color(lamp.color)));
      light.color.copy(color);
      // one that is about to be given up has faded out by then
      const last = this.#nearest[COUNT]?.away ?? Number.POSITIVE_INFINITY;
      const fade = Math.min(1, Math.max(0, (last - away) / 25));
      light.intensity = lamp.power * fade * flickerAt(time, lamp.x * 0.37 + lamp.z, lamp.flicker * this.unrest);
    });
  }

  dispose(): void {
    for (const light of this.lights) light.dispose();
  }
}
