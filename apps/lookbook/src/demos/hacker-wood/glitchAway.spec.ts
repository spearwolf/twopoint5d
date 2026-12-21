import {describe, expect, it} from 'vitest';
import {GLITCH, type Glitchable, GlitchAway} from './glitchAway';

/** a plain object as handle, counting its moves */
const tree = (x = 4, z = -7) => {
  const moves: [number, number, number][] = [];
  const handle = {
    glitch: 0,
    yaw: 0.3,
    alive: true as boolean,
    x,
    z,
    setPosition(px: number, py: number, pz: number) {
      moves.push([px, py, pz]);
      handle.x = px;
      handle.z = pz;
    },
  } satisfies Glitchable;
  return {handle, moves};
};

const place = {x: 30, z: 12, yaw: 2};

describe('GlitchAway', () => {
  it('glitch runs 0 → 1 over 0.5 s, holds 0.15 s, the handle moves once, then 1 → 0 over 0.5 s', () => {
    const {handle, moves} = tree();
    const runs = new GlitchAway<typeof handle>();
    let asked = 0;
    const placeFor = () => {
      asked++;
      return place;
    };
    expect(runs.start(handle, 10)).toBe(true);
    expect(runs.running).toBe(1);

    let last = -1;
    for (let step = 0; step <= 10; step++) {
      runs.update(10 + (GLITCH.out * step) / 10, placeFor);
      expect(handle.glitch).toBeGreaterThanOrEqual(last);
      last = handle.glitch;
    }
    expect(handle.glitch).toBeCloseTo(1, 9);
    runs.update(10 + GLITCH.out + GLITCH.gone - 0.01, placeFor);
    expect(handle.glitch).toBe(1);
    expect(moves).toHaveLength(0);
    expect(asked).toBe(0);

    runs.update(10 + GLITCH.out + GLITCH.gone, placeFor);
    expect(moves).toHaveLength(1);
    expect(asked).toBe(1);
    expect(handle.glitch).toBe(1);

    last = 2;
    for (let step = 1; step < 10; step++) {
      runs.update(10 + GLITCH.out + GLITCH.gone + (GLITCH.in * step) / 10, placeFor);
      expect(handle.glitch).toBeLessThan(last);
      expect(handle.glitch).toBeGreaterThan(0);
      last = handle.glitch;
    }
    runs.update(10 + GLITCH.out + GLITCH.gone + GLITCH.in, placeFor);
    expect(handle.glitch).toBe(0);
    expect(runs.running).toBe(0);
    expect(moves).toHaveLength(1);
    expect(asked).toBe(1);
  });

  it("the move takes the place's x, z and yaw, y 0", () => {
    const {handle, moves} = tree();
    const runs = new GlitchAway<typeof handle>();
    runs.start(handle, 0);
    runs.update(GLITCH.out + GLITCH.gone, (h) => {
      expect(h).toBe(handle);
      return place;
    });
    expect(moves).toEqual([[30, 0, 12]]);
    expect(handle.yaw).toBe(2);
  });

  it('a second start on a running handle is refused', () => {
    const {handle} = tree();
    const other = tree().handle;
    const runs = new GlitchAway<typeof handle>();
    expect(runs.start(handle, 0)).toBe(true);
    runs.update(0.3, () => place);
    expect(runs.start(handle, 0.3)).toBe(false);
    expect(runs.start(other, 0.3)).toBe(true);
    expect(runs.running).toBe(2);
    // the refused start did not restart the run: it ends at its own time
    runs.update(GLITCH.out + GLITCH.gone + GLITCH.in, () => place);
    expect(handle.glitch).toBe(0);
    expect(runs.start(handle, 2)).toBe(true);
  });

  it('no place leaves the handle where it stood and still glitches it back in', () => {
    const {handle, moves} = tree();
    const runs = new GlitchAway<typeof handle>();
    runs.start(handle, 0);
    runs.update(GLITCH.out + GLITCH.gone, () => undefined);
    expect(moves).toHaveLength(0);
    expect(handle.yaw).toBe(0.3);
    runs.update(GLITCH.out + GLITCH.gone + GLITCH.in / 2, () => place);
    expect(moves).toHaveLength(0);
    expect(handle.glitch).toBeGreaterThan(0);
    expect(handle.glitch).toBeLessThan(1);
    runs.update(GLITCH.out + GLITCH.gone + GLITCH.in, () => place);
    expect(handle.glitch).toBe(0);
    expect(runs.running).toBe(0);
  });

  it('a handle freed meanwhile is dropped without a write', () => {
    const {handle, moves} = tree();
    const runs = new GlitchAway<typeof handle>();
    runs.start(handle, 0);
    runs.update(0.25, () => place);
    const glitch = handle.glitch;
    handle.alive = false;
    let asked = 0;
    runs.update(GLITCH.out + GLITCH.gone, () => {
      asked++;
      return place;
    });
    expect(runs.running).toBe(0);
    expect(handle.glitch).toBe(glitch);
    expect(moves).toHaveLength(0);
    expect(asked).toBe(0);
  });

  it('a frame of 10 s finishes the run', () => {
    const {handle, moves} = tree();
    const runs = new GlitchAway<typeof handle>();
    runs.start(handle, 0);
    runs.update(0.1, () => place);
    runs.update(10.1, () => place);
    expect(moves).toEqual([[30, 0, 12]]);
    expect(handle.glitch).toBe(0);
    expect(runs.running).toBe(0);
  });
});
