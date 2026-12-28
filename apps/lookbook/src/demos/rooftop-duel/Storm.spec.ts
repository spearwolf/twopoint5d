import {describe, expect, it} from 'vitest';
import {approach, Storm} from './Storm';

const run = (storm: Storm, seconds: number) => {
  for (let t = 0; t < seconds; t += 1 / 60) storm.update(1 / 60);
};

describe('Storm', () => {
  it('reaches a strength in about a second, without a jump', () => {
    const storm = new Storm();
    storm.strength = 1;
    storm.update(1 / 60);
    expect(storm.strength).toBeLessThan(0.3);
    run(storm, 1.2);
    expect(storm.strength).toBe(1);
    expect(storm.wind.strength).toBe(1);
    storm.dispose();
  });

  it('turns through a lull, and blows as hard from the other side', () => {
    const storm = new Storm();
    storm.strength = 0.8;
    run(storm, 1);
    storm.turn();
    let least = 1;
    for (let i = 0; i < 150; i++) {
      const {heading} = storm;
      storm.update(1 / 60);
      // it changes sides only while nothing leans
      if (storm.heading !== heading) expect(storm.strength).toBe(0);
      least = Math.min(least, storm.strength);
    }
    expect(least).toBe(0);
    expect(storm.heading).toBe('left');
    expect(storm.wind.x).toBeLessThan(0);
    expect(storm.strength).toBeCloseTo(0.8);
    storm.dispose();
  });

  it('pushes the way it blows', () => {
    const storm = new Storm();
    storm.strength = 1;
    for (const sign of [1, -1]) {
      run(storm, 3);
      let strongest = 0;
      for (let x = -20; x < 20; x += 0.5) {
        const push = storm.pushAt(x, 0) * sign;
        expect(push).toBeGreaterThanOrEqual(0);
        strongest = Math.max(strongest, push);
      }
      expect(strongest).toBeGreaterThan(0.5);
      storm.turn();
    }
    storm.dispose();
  });

  it('knows upwind what is here a moment later', () => {
    const storm = new Storm();
    storm.strength = 1;
    run(storm, 2);
    // a storm runs at 10 metres a second
    let apart = 0;
    for (let x = -10; x < 10; x++) apart = Math.max(apart, Math.abs(storm.gustAhead(x, 0, 0) - storm.gustAt(x, 0)));
    expect(apart).toBe(0);
    const ahead = Array.from({length: 40}, (_, x) => storm.gustAhead(x - 20, 0, 2));
    run(storm, 0.2);
    const now = Array.from({length: 40}, (_, x) => storm.gustAt(x - 20, 0));
    const error = ahead.reduce((sum, gust, i) => sum + Math.abs(gust - (now[i] ?? 0)), 0) / ahead.length;
    expect(error).toBeLessThan(0.12);
    storm.dispose();
  });
});

describe('approach()', () => {
  it('comes no farther than the target', () => {
    expect(approach(0, 1, 0.4)).toBe(0.4);
    expect(approach(0.9, 1, 0.4)).toBe(1);
    expect(approach(1, 0, 0.4)).toBeCloseTo(0.6);
    expect(approach(0.1, 0, 0.4)).toBe(0);
  });
});
