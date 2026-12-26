import {describe, expect, it} from 'vitest';
import {type Gaits, gaitsAt, landingsBetween} from './gait';

const landings = {fl: 0.75, fr: 0.25, bl: 0.5, br: 0};
const gaits: Gaits = {
  walk: {duration: 1.1, speed: 1.6, landings},
  trot: {duration: 0.7, speed: 4, landings},
  gallop: {duration: 0.52, speed: 11, landings},
};

describe('gaitsAt', () => {
  it('shares one whole between the clips at every speed', () => {
    for (let speed = 0; speed < 16; speed += 0.25) {
      const {idle, walk, trot, gallop} = gaitsAt(speed, gaits);
      expect(idle + walk + trot + gallop).toBeCloseTo(1);
    }
  });

  it('stands still at 0 and gallops at full speed', () => {
    expect(gaitsAt(0, gaits)).toMatchObject({idle: 1, rate: 0});
    expect(gaitsAt(11, gaits)).toMatchObject({gallop: 1, lead: 'gallop'});
  });

  it('runs a clip at its own rate at its own speed, so that no hoof slides', () => {
    expect(gaitsAt(11, gaits).rate).toBeCloseTo(1 / 0.52);
    expect(gaitsAt(1.6, gaits).rate).toBeCloseTo(1 / 1.1);
  });
});

describe('landingsBetween', () => {
  it('names each hoof once a cycle', () => {
    const seen: string[] = [];
    for (let i = 0; i < 10; i++) seen.push(...landingsBetween(i / 10, ((i + 1) % 10) / 10, gaits.walk));
    expect(seen.sort()).toEqual(['bl', 'br', 'fl', 'fr']);
  });

  it('finds none where time stands still', () => {
    expect(landingsBetween(0.5, 0.5, gaits.walk)).toEqual([]);
  });
});
