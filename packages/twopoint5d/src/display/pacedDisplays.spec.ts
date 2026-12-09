import {describe, expect, test} from 'vitest';

import {FramePacer, type FramePacerSource} from './FramePacer.js';
import {linkPacer, pacedFrameOf} from './pacedDisplays.js';
import type {DisplayEventProps} from './types.js';

/** A source as a `Display` is one, with nothing to emit: the tests ask the pacer by hand. */
const makeSource = (): FramePacerSource => ({onRenderFrame: () => () => {}});

const frameNo = (no: number) => ({rawDeltaTime: 1 / 60, deltaTime: 1 / 60, frameNo: no}) as DisplayEventProps;

/** A pacer whose first frame (no. 0) is drawn: it skips what comes next without a report. */
const makeSettled = (source = makeSource()) => {
  const pacer = new FramePacer(source);
  pacer.shouldDraw(frameNo(0));
  return {source, pacer};
};

describe('pacedDisplays', () => {
  test('a source without a pacer is unpaced', () => {
    expect(pacedFrameOf(makeSource(), 1)).toBe('unpaced');
  });

  test('a pacer built on a source is linked to it', () => {
    const {source, pacer} = makeSettled();
    const frame = frameNo(1);

    expect(pacer.shouldDraw(frame)).toBe(false);

    expect(pacedFrameOf(source, frame.frameNo)).toBe('skipped');
  });

  test('two draws in a row read drawn-in-a-row, the first after a skip reads drawn', () => {
    const {source, pacer} = makeSettled();
    pacer.shouldDraw(frameNo(1));

    pacer.invalidate();
    pacer.shouldDraw(frameNo(2));
    expect(pacedFrameOf(source, 2), 'after a skip').toBe('drawn');

    pacer.invalidate();
    pacer.shouldDraw(frameNo(3));
    expect(pacedFrameOf(source, 3), 'after a draw').toBe('drawn-in-a-row');

    pacer.shouldDraw(frameNo(4));
    expect(pacedFrameOf(source, 4)).toBe('skipped');
  });

  test('any of two pacers that drew counts', () => {
    const source = makeSource();
    const skipping = makeSettled(source).pacer;
    const drawing = makeSettled(source).pacer;

    skipping.shouldDraw(frameNo(1));
    drawing.shouldDraw(frameNo(1));
    skipping.shouldDraw(frameNo(2));
    drawing.invalidate();
    drawing.shouldDraw(frameNo(2));

    expect(pacedFrameOf(source, 2)).toBe('drawn');
  });

  test('a pacer not asked in this frameNo counts as unpaced', () => {
    const {source, pacer} = makeSettled();
    pacer.shouldDraw(frameNo(1));

    expect(pacedFrameOf(source, 2)).toBe('unpaced');
  });

  test('dispose() unlinks', () => {
    const {source, pacer} = makeSettled();
    pacer.shouldDraw(frameNo(1));

    pacer.dispose();

    expect(pacedFrameOf(source, 1)).toBe('unpaced');
  });

  test('the returned unlink unlinks', () => {
    const source = makeSource();
    const pacer = new FramePacer(makeSource());
    const unlink = linkPacer(source, pacer);
    pacer.shouldDraw(frameNo(1));
    expect(pacedFrameOf(source, 1)).toBe('drawn');

    unlink();
    unlink();

    expect(pacedFrameOf(source, 1)).toBe('unpaced');
  });
});
