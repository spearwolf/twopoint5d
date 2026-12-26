import {beforeEach, describe, expect, it} from 'vitest';
import {Body} from './Body';
import {PierLevel} from './PierLevel';

const column = (height: number, ...holes: [number, number][]) => ({height, holes});
const HEIGHTS = [column(0), column(0), column(32), column(32), column(96), column(96), column(0), column(0, [0, 256]), column(0)];

const level = new PierLevel({
  tile: 64,
  depth: 256,
  shear: 0.5,
  top: 0,
  cols: HEIGHTS.length,
  rows: 1,
  columns: HEIGHTS,
  tiles: HEIGHTS.map(() => 1),
});

const run = (body: Body, seconds: number) => {
  let landed = 0;
  for (let i = 0; i < seconds * 60; i++) if (body.step(1 / 60)) landed += 1;
  return landed;
};

describe('Body', () => {
  let body: Body;
  beforeEach(() => {
    body = new Body(level);
    body.place(64, 100);
  });

  it('walks up a stair and stops at a ledge', () => {
    body.speedAlong = 200;
    run(body, 2);
    expect(body.height).toBeCloseTo(32, 0);
    expect(body.along).toBeLessThan(256);
    expect(body.grounded).toBe(true);
  });

  it('gets onto the ledge by a jump, and lands once', () => {
    body.place(220, 100);
    body.speedAlong = 200;
    body.jump(700);
    expect(run(body, 0.7)).toBe(1);
    expect(body.height).toBe(96);
  });

  it('falls off the far side of the ledge, down to the deck', () => {
    body.place(350, 100);
    body.speedAlong = 200;
    run(body, 0.4);
    body.speedAlong = 0;
    run(body, 0.6);
    expect(body.height).toBe(0);
    expect(body.grounded).toBe(true);
  });

  it('drowns in a hole, unless it is careful', () => {
    body.place(420, 100);
    body.speedAlong = 200;
    run(body, 1.2);
    expect(body.drowned).toBe(true);

    const careful = new Body(level);
    careful.careful = true;
    careful.place(420, 100);
    careful.speedAlong = 200;
    run(careful, 1.2);
    expect(careful.grounded).toBe(true);
    expect(careful.along).toBeLessThan(448);
  });

  it('stays between the front edge and the railing', () => {
    body.speedDeep = 400;
    run(body, 1);
    expect(body.deep).toBeLessThan(256);
    body.speedDeep = -400;
    run(body, 2);
    expect(body.deep).toBeGreaterThan(0);
  });
});
