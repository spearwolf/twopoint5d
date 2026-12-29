import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {Controls} from './Controls';

describe('Controls', () => {
  let controls: Controls;
  const key = (type: 'keydown' | 'keyup', code: string) =>
    window.dispatchEvent(Object.assign(new Event(type), {code, repeat: false}));
  const wish = () => {
    const wanted = {x: 0, z: 0, run: false, crouch: false};
    controls.read(wanted);
    return wanted;
  };

  beforeEach(() => {
    vi.stubGlobal('window', new EventTarget());
    vi.stubGlobal('HTMLElement', class {});
    const buttons = {querySelectorAll: () => []} as unknown as HTMLElement;
    controls = new Controls(new EventTarget() as HTMLCanvasElement, buttons);
  });
  afterEach(() => {
    controls.dispose();
    vi.unstubAllGlobals();
  });

  it('gets up to run, and stays up after it', () => {
    controls.crouch = true;
    key('keydown', 'ShiftLeft');
    expect(wish()).toMatchObject({run: true, crouch: false});
    key('keyup', 'ShiftLeft');
    expect(wish()).toMatchObject({run: false, crouch: false});
  });

  it('runs for whoever takes over from a crouching pilot with the key to run', () => {
    key('keydown', 'ShiftRight');
    // what the page does as it hands over
    controls.crouch = true;
    expect(wish()).toMatchObject({run: true, crouch: false});
  });

  it('still crouches and gets up with its own key, in the middle of a run as well', () => {
    key('keydown', 'KeyC');
    expect(wish().crouch).toBe(true);
    key('keydown', 'KeyC');
    expect(wish().crouch).toBe(false);
    key('keydown', 'ShiftLeft');
    key('keydown', 'KeyC');
    expect(wish().crouch).toBe(true);
  });
});
