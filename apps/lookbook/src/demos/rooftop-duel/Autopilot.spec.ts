import {describe, expect, it} from 'vitest';
import {Autopilot} from './Autopilot';
import type {Fighter} from './Fighter';
import type {Storm} from './Storm';

const fighter = (x: number, extra = {}) =>
  ({
    x,
    y: 0,
    speedY: 0,
    isInAir: false,
    isLost: false,
    playing: 'idle',
    canBeHit: () => true,
    traits: {speed: 3.5, jump: 6.5, gravity: 17.5, sail: 14},
    ...extra,
  }) as unknown as Fighter;
const storm = (push: number) => ({pushAt: () => push}) as unknown as Storm;

describe('Autopilot', () => {
  it('waits at the street for a gust from behind, and jumps with it', () => {
    const pilot = new Autopilot(1, 1);
    const [self, foe] = [fighter(2.6), fighter(9)];
    expect(pilot.steer(0, self, foe, storm(-0.6))).toMatchObject({way: 0, jump: false});
    expect(pilot.steer(0.1, self, foe, storm(0))).toMatchObject({way: 0, jump: false});
    expect(pilot.steer(0.2, self, foe, storm(0.9))).toMatchObject({way: 1, jump: true});
  });

  it('takes a run-up where no gust comes', () => {
    const pilot = new Autopilot(1, 1);
    const [self, foe] = [fighter(2.6), fighter(9)];
    pilot.steer(0, fighter(0), foe, storm(0));
    expect(pilot.steer(3, self, foe, storm(0)).dash).toBe(true);
    expect(pilot.steer(3.1, fighter(2.7, {playing: 'dash'}), foe, storm(0)).jump).toBe(true);
  });

  it('never walks backwards over the edge', () => {
    const pilot = new Autopilot(3, 0.5);
    const [self, foe] = [fighter(6.5), fighter(7.2)];
    for (let now = 0; now < 60; now += 0.2) expect(pilot.steer(now, self, foe, storm(0)).way).toBeGreaterThanOrEqual(0);
  });
});
