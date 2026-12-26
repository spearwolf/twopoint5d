/** One gait of the unicorn as `unicorn.json` describes its clip. */
export interface Gait {
  /** the seconds of one cycle */
  duration: number;
  /** the metres a second the hooves of the clip run at */
  speed: number;
  /** the phase of the cycle at which each hoof lands, 0 to 1 */
  landings: Readonly<Record<Hoof, number>>;
}

export type Hoof = 'fl' | 'fr' | 'bl' | 'br';
export const HOOVES: readonly Hoof[] = ['fl', 'fr', 'bl', 'br'];

export type GaitName = 'walk' | 'trot' | 'gallop';
export type Gaits = Readonly<Record<GaitName, Gait>>;

export interface GaitMix {
  /** the share of each clip, together 1 */
  idle: number;
  walk: number;
  trot: number;
  gallop: number;
  /** the gait that leads: its hooves leave the prints */
  lead: GaitName;
  /** the cycles a second, so that no hoof slides */
  rate: number;
}

const between = (from: number, to: number, x: number): number => Math.min(1, Math.max(0, (x - from) / (to - from)));

/** Which gaits a horse of `speed` metres a second mixes. A gait takes over from the one before halfway between their speeds. */
export function gaitsAt(speed: number, gaits: Gaits): GaitMix {
  const {walk, trot, gallop} = gaits;
  const go = between(0.05, walk.speed * 0.6, speed);
  const toTrot = between(walk.speed * 1.25, trot.speed * 0.8, speed);
  const toGallop = between(trot.speed * 1.3, gallop.speed * 0.62, speed);
  const mix = {
    idle: 1 - go,
    walk: go * (1 - toTrot),
    trot: go * toTrot * (1 - toGallop),
    gallop: go * toTrot * toGallop,
  };
  const lead: GaitName = mix.gallop > 0.5 ? 'gallop' : mix.trot > 0.5 ? 'trot' : 'walk';
  // each gait covers speed · duration metres a cycle; the mix covers the mean of them
  const moving = mix.walk + mix.trot + mix.gallop;
  const stride =
    moving > 0
      ? (mix.walk * walk.speed * walk.duration +
          mix.trot * trot.speed * trot.duration +
          mix.gallop * gallop.speed * gallop.duration) /
        moving
      : walk.speed * walk.duration;
  return {...mix, lead, rate: speed / stride};
}

/** The hooves that land between two phases of a cycle, the second possibly wrapped round. */
export function landingsBetween(before: number, after: number, {landings}: Gait): Hoof[] {
  if (before === after) return [];
  return HOOVES.filter((hoof) => {
    const at = landings[hoof];
    return before < after ? at > before && at <= after : at > before || at <= after;
  });
}
