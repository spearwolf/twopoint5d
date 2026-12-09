import {type CheckedParticleDef, checkParticleDef, type ParticleDef} from './particleDef.js';

/** The most particles of `def` born within any span of `seconds`. */
function births(def: CheckedParticleDef, seconds: number): number {
  switch (def.mode) {
    case 'rate':
      return Math.ceil(def.rate * seconds) + 1;
    case 'puffs':
      return def.count * (Math.floor(seconds / def.everyMin) + 1);
    case 'burst':
      return def.count;
  }
}

/** @internal {@link capacityOf} of a def checked already. */
export function capacityOfChecked(def: CheckedParticleDef): number {
  const particles = births(def, def.lifeMax);
  if (def.splash === undefined) return particles;
  // a droplet alive at a time t comes from a particle that landed after t − splash.lifeMax, so was born
  // after t − splash.lifeMax − lifeMax; each particle splashes once at most
  return particles + def.splash.count * births(def, def.lifeMax + def.splash.lifeMax);
}

/**
 * The most particles `def` can have alive at once, under every draw of its ranges, a `share` of 1 and
 * one burst at a time — the capacity a `ParticleEmitter` gives its mesh unless it is told another.
 *
 * @throws a `TypeError` or a `RangeError`, under the subject `capacityOf`, for a def a
 *   `ParticleEmitter` refuses
 */
export function capacityOf(def: ParticleDef): number {
  return capacityOfChecked(checkParticleDef(def, 'capacityOf'));
}
