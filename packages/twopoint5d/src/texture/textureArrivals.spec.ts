import {afterEach, describe, expect, it, vi} from 'vitest';
import {announceTextureArrival, onTextureArrival} from './textureArrivals.js';

describe('textureArrivals', () => {
  const unsubscribes: Array<() => void> = [];
  const listen = (listener: () => void) => {
    const off = onTextureArrival(listener);
    unsubscribes.push(off);
    return off;
  };

  afterEach(() => {
    for (const off of unsubscribes.splice(0)) off();
    vi.restoreAllMocks();
  });

  it('a listener hears an arrival', () => {
    const listener = vi.fn();
    listen(listener);
    announceTextureArrival();
    announceTextureArrival();
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('an unsubscribed listener hears nothing', () => {
    const listener = vi.fn();
    listen(listener)();
    announceTextureArrival();
    expect(listener).not.toHaveBeenCalled();
  });

  it('a listener that throws does not keep the others from hearing it', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const before = vi.fn();
    const after = vi.fn();
    listen(before);
    listen(() => {
      throw new Error('boom');
    });
    listen(after);
    expect(() => announceTextureArrival()).not.toThrow();
    expect(before).toHaveBeenCalledTimes(1);
    expect(after).toHaveBeenCalledTimes(1);
    expect(error).toHaveBeenCalledTimes(1);
    expect(String(error.mock.calls[0]![0])).toMatch(/^textureArrivals: /);
  });

  it('a listener may unsubscribe another one during the broadcast', () => {
    const second = vi.fn();
    let offSecond = () => {};
    listen(() => offSecond());
    offSecond = listen(second);
    announceTextureArrival();
    expect(second).not.toHaveBeenCalled();
  });
});
