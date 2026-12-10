import {emit, getSubscriptionCount, on} from '@spearwolf/eventize';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {
  OnPanControl2DHideCursor,
  OnPanControl2DRestoreCursor,
  OnPanControl2DUpdate,
  type PanControl2DUpdateProps,
} from '../events.js';
import {Stylesheets} from '../display/Stylesheets.js';
import {PanControl2D, type PanControl2DOptions} from './PanControl2D.js';

// Stylesheets writes into a real CSSStyleSheet, and there is no document here to hold one
vi.mock('../display/Stylesheets.js', () => ({
  Stylesheets: {retainRule: vi.fn(() => 'pan-cursor'), releaseRule: vi.fn()},
}));

// The suite runs under node without a DOM: `document` and `window` are plain EventTargets, so
// the listeners of the control are hooked up for real and an event reaches them through
// dispatchEvent(). What the control reads off the document besides is added by hand.
let doc: EventTarget & {head: object; body: object};
let win: EventTarget;

const controls: PanControl2D[] = [];

function makeControl(options?: PanControl2DOptions): PanControl2D {
  const control = new PanControl2D({state: {x: 0, y: 0, pixelRatio: 1}, ...options});
  controls.push(control);
  return control;
}

interface KeyInit {
  code?: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
  // the first entry of composedPath(): the element the key went into
  origin?: object;
}

// KeyboardEvent and PointerEvent do not exist in node: a plain Event carries their fields
function keyEvent(type: 'keydown' | 'keyup', {origin, ...init}: KeyInit): Event {
  const event = new Event(type);
  Object.defineProperties(event, {
    code: {value: init.code ?? ''},
    ctrlKey: {value: init.ctrlKey ?? false},
    metaKey: {value: init.metaKey ?? false},
    altKey: {value: init.altKey ?? false},
    shiftKey: {value: init.shiftKey ?? false},
    composedPath: {value: () => (origin ? [origin] : [])},
  });
  return event;
}

function key(type: 'keydown' | 'keyup', init: KeyInit): void {
  doc.dispatchEvent(keyEvent(type, init));
}

interface PointerInit {
  buttons: number;
  clientX?: number;
  clientY?: number;
  // what the event is dispatched on, `doc` without one
  target?: EventTarget;
  // what composedPath() answers: the element pressed first, then the ones around it
  path?: object[];
}

function pointer(
  type: 'pointerdown' | 'pointermove' | 'pointerup',
  {buttons, clientX = 0, clientY = 0, target = doc, path = []}: PointerInit,
): void {
  const event = new Event(type);
  Object.defineProperties(event, {
    pointerId: {value: 1},
    isPrimary: {value: true},
    pointerType: {value: 'mouse'},
    buttons: {value: buttons},
    clientX: {value: clientX},
    clientY: {value: clientY},
    composedPath: {value: () => path},
  });
  target.dispatchEvent(event);
}

function drag(buttons: number): void {
  pointer('pointerdown', {buttons, clientX: 0});
  pointer('pointermove', {buttons, clientX: 10});
}

describe('PanControl2D', () => {
  beforeEach(() => {
    const body = {
      classList: {add: vi.fn(), remove: vi.fn()},
      getBoundingClientRect: () => ({left: 0, top: 0}),
    };
    doc = Object.assign(new EventTarget(), {head: {}, body});
    // pinnedRootOf() in PanCursorRule.ts asks the root for its root node and falls back to the head of its document
    Object.assign(doc.head, {getRootNode: () => doc, ownerDocument: {head: doc.head}});
    win = new EventTarget();

    vi.stubGlobal('document', doc);
    vi.stubGlobal('window', win);
    vi.stubGlobal('CSS', {supports: () => true});
  });

  afterEach(() => {
    for (const control of controls.splice(0)) control.dispose();
    // the config restores spies, not globals
    vi.unstubAllGlobals();
  });

  describe('keys the page loses', () => {
    it('lets go of a held key when the window loses focus', () => {
      const control = makeControl();
      key('keydown', {code: 'KeyW'});
      expect(control.speedNorth).toBe(100);

      win.dispatchEvent(new Event('blur'));

      expect(control.speedNorth).toBe(0);
      control.update(1);
      expect(control.panView.y).toBe(0);
    });

    it('lets go of a held key when the visibility of the page changes', () => {
      const control = makeControl();
      key('keydown', {code: 'KeyD'});
      expect(control.speedEast).toBe(100);

      doc.dispatchEvent(new Event('visibilitychange'));

      expect(control.speedEast).toBe(0);
      control.update(1);
      expect(control.panView.x).toBe(0);
    });

    it('keeps a speed field a caller wrote by hand', () => {
      const control = makeControl();
      control.speedWest = 50;

      win.dispatchEvent(new Event('blur'));

      expect(control.speedWest).toBe(50);
    });

    it('still lets go on blur after the keyboard was switched off and on again', () => {
      const control = makeControl();
      control.keyboardDisabled = true;
      control.keyboardDisabled = false;

      key('keydown', {code: 'KeyW'});
      win.dispatchEvent(new Event('blur'));

      expect(control.speedNorth).toBe(0);
    });

    it('takes the blur and visibilitychange listeners off on dispose()', () => {
      const winAdd = vi.spyOn(win, 'addEventListener');
      const docAdd = vi.spyOn(doc, 'addEventListener');
      const winRemove = vi.spyOn(win, 'removeEventListener');
      const docRemove = vi.spyOn(doc, 'removeEventListener');

      const control = makeControl();
      const onBlur = winAdd.mock.calls.find(([type]) => type === 'blur')?.[1];
      const onVisibilityChange = docAdd.mock.calls.find(([type]) => type === 'visibilitychange')?.[1];
      expect(onBlur).toBeTypeOf('function');
      expect(onVisibilityChange).toBeTypeOf('function');

      control.dispose();

      expect(winRemove).toHaveBeenCalledWith('blur', onBlur);
      expect(docRemove).toHaveBeenCalledWith('visibilitychange', onVisibilityChange);
    });
  });

  describe('a cursorPanStyle the browser does not know', () => {
    it('warns with the value quoted as a refused value is', () => {
      vi.stubGlobal('CSS', {supports: () => false});
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const control = makeControl();
      // the constructor writes the default cursors against the same CSS.supports()
      warn.mockClear();

      control.cursorPanStyle = 5 as never;
      control.cursorPanStyle = 'grabby';

      expect(warn.mock.calls.map(([message]) => message)).toEqual([
        'PanControl2D: cursorPanStyle 5 is not a value of the CSS property cursor in this browser; the write is refused',
        'PanControl2D: cursorPanStyle "grabby" is not a value of the CSS property cursor in this browser; the write is refused',
      ]);
    });
  });

  describe('the cursor rule', () => {
    it("a write from '' to 'auto' retains the rule both share before it gives it back", () => {
      const control = makeControl({cursorPanStyle: ''});
      const retain = vi.mocked(Stylesheets.retainRule);
      const release = vi.mocked(Stylesheets.releaseRule);
      retain.mockClear();
      release.mockClear();

      control.cursorPanStyle = 'auto';

      expect(retain).toHaveBeenCalledExactlyOnceWith('PanControl2D-auto', 'cursor: auto', doc.head);
      expect(release).toHaveBeenCalledExactlyOnceWith('PanControl2D-auto', doc.head);
      expect(retain.mock.invocationCallOrder[0]).toBeLessThan(release.mock.invocationCallOrder[0]!);
      expect(control.cursorPanStyle).toBe('auto');
    });
  });

  describe('keys meant for something else', () => {
    it.each(['ctrlKey', 'metaKey', 'altKey'] as const)('does not pan by a key pressed with %s', (modifier) => {
      const control = makeControl();
      key('keydown', {code: 'KeyW', [modifier]: true});
      expect(control.speedNorth).toBe(0);
    });

    it.each([
      ['input', {localName: 'input'}],
      ['textarea', {localName: 'textarea'}],
      ['select', {localName: 'select'}],
      ['contenteditable', {localName: 'div', isContentEditable: true}],
    ])('does not pan by a key typed into %s', (_name, origin) => {
      const control = makeControl();
      key('keydown', {code: 'KeyW', origin});
      expect(control.speedNorth).toBe(0);
    });

    it('pans by a key pressed with Shift', () => {
      const control = makeControl();
      key('keydown', {code: 'KeyW', shiftKey: true});
      expect(control.speedNorth).toBe(100);
    });

    it('pans by a key that goes into a canvas', () => {
      const control = makeControl();
      key('keydown', {code: 'KeyW', origin: {localName: 'canvas'}});
      expect(control.speedNorth).toBe(100);
    });

    it('lets go of a held key by a keyup from wherever it comes', () => {
      const control = makeControl();
      key('keydown', {code: 'KeyW'});
      expect(control.speedNorth).toBe(100);

      key('keyup', {code: 'KeyW', origin: {localName: 'input'}, ctrlKey: true});

      expect(control.speedNorth).toBe(0);
    });

    it('leaves a speed set by hand alone at the keyup of a key typed into an input', () => {
      const control = makeControl();
      control.speedEast = 40;
      key('keydown', {code: 'KeyD', origin: {localName: 'input'}});
      key('keyup', {code: 'KeyD', origin: {localName: 'input'}});
      expect(control.speedEast).toBe(40);
    });

    it('leaves a speed set by hand alone at the keyup of a key pressed with Ctrl', () => {
      const control = makeControl();
      control.speedEast = 40;
      key('keydown', {code: 'KeyD', ctrlKey: true});
      key('keyup', {code: 'KeyD'});
      expect(control.speedEast).toBe(40);
    });

    it('leaves a speed set by hand alone at a keyup without its keydown', () => {
      const control = makeControl();
      control.speedEast = 40;
      key('keyup', {code: 'KeyD'});
      expect(control.speedEast).toBe(40);
    });
  });

  describe('options', () => {
    it('speed sets the pixels per second a key moves the view by', () => {
      const control = makeControl({speed: 40});
      expect(control.pixelsPerSecond).toBe(40);

      key('keydown', {code: 'KeyS'});
      control.update(0.5);

      expect(control.panView.y).toBe(20);
    });

    it('keys rebinds the four directions', () => {
      const control = makeControl({keys: ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']});

      key('keydown', {code: 'KeyA'});
      expect(control.speedWest).toBe(0);

      key('keydown', {code: 'ArrowLeft'});
      expect(control.speedWest).toBe(100);
    });

    it('copies keys of the options: a rebinding in place on one control leaves the options and a second control built from them as they are', () => {
      const keys: [string, string, string, string] = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
      const first = makeControl({keys});
      const second = makeControl({keys});

      first.keys[2] = 'KeyJ';

      expect(keys).toEqual(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);
      expect(second.keys).toEqual(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);

      key('keydown', {code: 'ArrowLeft'});
      expect(second.speedWest).toBe(100);
      expect(first.speedWest).toBe(0);
    });

    it('disableKeyboard keeps the keys out until keyboardDisabled is written false', () => {
      const control = makeControl({disableKeyboard: true});

      key('keydown', {code: 'KeyW'});
      expect(control.speedNorth).toBe(0);

      control.keyboardDisabled = false;
      key('keydown', {code: 'KeyW'});
      expect(control.speedNorth).toBe(100);
    });

    it('mouseButton picks the button that pans', () => {
      const control = makeControl({mouseButton: 2});

      drag(1);
      control.update(0);
      expect(control.panView.x, 'the left button').toBe(0);

      pointer('pointerup', {buttons: 0});
      drag(2);
      control.update(0);
      expect(control.panView.x, 'the right button').toBe(-10);
    });

    it('disablePointer keeps a drag from panning', () => {
      const control = makeControl({disablePointer: true});

      drag(1);
      control.update(0);

      expect(control.panView.x).toBe(0);
    });

    it('state is the panView the control writes into, announced by the first update()', () => {
      const state = {x: 3, y: 4, pixelRatio: 1};
      const control = makeControl({state});
      expect(control.panView).toBe(state);

      const updates: unknown[] = [];
      on(control, OnPanControl2DUpdate, (props: unknown) => updates.push(props));

      control.update(0);
      expect(updates).toEqual([{x: 3, y: 4}]);

      key('keydown', {code: 'KeyD'});
      control.update(1);
      expect(state.x).toBe(103);
    });
  });

  describe('pointerTarget', () => {
    // a press on `target`, then a move of 10 on the document
    const pressAndMove = (target: EventTarget, path: object[] = []): void => {
      pointer('pointerdown', {buttons: 1, clientX: 0, target, path});
      pointer('pointermove', {buttons: 1, clientX: 10});
    };

    it('a press elsewhere starts no pan, a press on the target starts one the moves on the document carry on', () => {
      const canvas = new EventTarget();
      const control = makeControl({pointerTarget: canvas});

      pressAndMove(doc);
      control.update(0);
      expect(control.panView.x, 'a press on the document').toBe(0);

      pointer('pointerup', {buttons: 0});
      pressAndMove(canvas);
      control.update(0);
      expect(control.panView.x, 'a press on the canvas').toBe(-10);
    });

    it('is the document without the option', () => {
      const control = makeControl();

      pressAndMove(doc);
      control.update(0);

      expect(control.panView.x).toBe(-10);
    });

    it('pointerDisabled takes the listener off the target and puts it back', () => {
      const canvas = new EventTarget();
      const control = makeControl({pointerTarget: canvas});

      control.pointerDisabled = true;
      pressAndMove(canvas);
      control.update(0);
      expect(control.panView.x, 'switched off').toBe(0);

      control.pointerDisabled = false;
      pressAndMove(canvas);
      control.update(0);
      expect(control.panView.x, 'switched on again').toBe(-10);
    });

    it('dispose() takes the listener off the target', () => {
      const canvas = new EventTarget();
      const add = vi.spyOn(canvas, 'addEventListener');
      const remove = vi.spyOn(canvas, 'removeEventListener');
      const control = makeControl({pointerTarget: canvas});
      const onPointerDown = add.mock.calls.find(([type]) => type === 'pointerdown')?.[1];
      expect(onPointerDown).toBeTypeOf('function');

      control.dispose();

      // update() of a disposed control moves nothing whatever reaches it, so the listener is what
      // tells
      expect(remove).toHaveBeenCalledWith('pointerdown', onPointerDown);
    });
  });

  describe('destroyAllListeners()', () => {
    it('destroyAllListeners() leaves pointerDisabled and keyboardDisabled true, and writing false takes their listeners on again, which subscribe() hooks up', () => {
      const control = makeControl();

      control.destroyAllListeners();

      expect(control.pointerDisabled, 'pointerDisabled').toBe(true);
      expect(control.keyboardDisabled, 'keyboardDisabled').toBe(true);
      expect(control.isActive, 'isActive').toBe(false);

      control.pointerDisabled = false;
      control.keyboardDisabled = false;
      control.subscribe();

      drag(1);
      control.update(0);
      expect(control.panView.x, 'the pointer pans again').toBe(-10);

      key('keydown', {code: 'KeyD'});
      expect(control.speedEast, 'a key reaches the control again').toBe(100);
    });

    it('destroyAllListeners() with an onRestoreCursor() listener that throws leaves both flags true, then throws', () => {
      const control = makeControl();
      const error = new Error('onRestoreCursor() listener fails on purpose');
      control.onRestoreCursor(() => {
        throw error;
      });
      drag(1);

      expect(() => control.destroyAllListeners()).toThrow(error);

      expect(control.pointerDisabled, 'pointerDisabled').toBe(true);
      expect(control.keyboardDisabled, 'keyboardDisabled').toBe(true);
      expect(control.isActive, 'isActive').toBe(false);
    });
  });

  describe('a press on an interactive element', () => {
    const pressAndMove = (path: object[], target: EventTarget = doc): void => {
      pointer('pointerdown', {buttons: 1, clientX: 0, target, path});
      pointer('pointermove', {buttons: 1, clientX: 10});
    };

    it.each(['input', 'textarea', 'select', 'button'])('starts no pan on %s', (localName) => {
      const control = makeControl();

      pressAndMove([{localName}]);
      control.update(0);

      expect(control.panView.x).toBe(0);
    });

    it('starts no pan on an element with contenteditable', () => {
      const control = makeControl();

      pressAndMove([{localName: 'div', isContentEditable: true}]);
      control.update(0);

      expect(control.panView.x).toBe(0);
    });

    it('starts a pan on an element that is none of them, within one that is none of them', () => {
      const control = makeControl();

      pressAndMove([{localName: 'canvas'}, {localName: 'div'}]);
      control.update(0);

      expect(control.panView.x).toBe(-10);
    });

    it('starts no pan on an element within a button, and one on the canvas', () => {
      const canvas = new EventTarget();
      const control = makeControl({pointerTarget: canvas});

      pressAndMove([{localName: 'span'}, {localName: 'button'}, canvas], canvas);
      control.update(0);
      expect(control.panView.x, 'the span in the button').toBe(0);

      pointer('pointerup', {buttons: 0});
      pressAndMove([{localName: 'canvas'}, canvas], canvas);
      control.update(0);
      expect(control.panView.x, 'the canvas').toBe(-10);
    });

    it('an interactive element around the pointer target does not count', () => {
      const canvas = new EventTarget();
      const control = makeControl({pointerTarget: canvas});

      pressAndMove([canvas, {localName: 'button'}], canvas);
      control.update(0);

      expect(control.panView.x).toBe(-10);
    });

    it('reads the target of the event while composedPath() answers nothing', () => {
      const input = Object.assign(new EventTarget(), {localName: 'input'});
      const onTheDocument = makeControl();
      const onAnInput = makeControl({pointerTarget: input});

      pressAndMove([]);
      pressAndMove([], input);
      onTheDocument.update(0);
      onAnInput.update(0);

      expect(onTheDocument.panView.x, 'the document').toBe(-10);
      expect(onAnInput.panView.x, 'an input').toBe(0);
    });
  });

  describe('update() with a delta time that is no finite number above 0', () => {
    it.each([
      ['NaN', Number.NaN],
      ['undefined', undefined],
      ['Infinity', Number.POSITIVE_INFINITY],
      ['-Infinity', Number.NEGATIVE_INFINITY],
      ['-1', -1],
    ])('update() with a delta time of %s moves the view by no speed field', (_, t) => {
      const control = makeControl();
      control.speedEast = 10;
      control.speedNorth = 10;

      control.update(t as number);

      expect(control.panView.x).toBe(0);
      expect(control.panView.y).toBe(0);
    });

    it('a delta time of NaN with every speed at 0 emits no update after the first', () => {
      const control = makeControl();
      const spy = vi.fn();
      on(control, OnPanControl2DUpdate, spy);

      control.update(Number.NaN);
      control.update(Number.NaN);
      control.update(Number.NaN);

      expect(spy).toHaveBeenCalledExactlyOnceWith({x: 0, y: 0});
    });

    it('a delta time of NaN still delivers the pan a pointer collected', () => {
      const control = makeControl();
      control.speedEast = 10;

      drag(1);
      control.update(Number.NaN);

      expect(control.panView.x).toBe(-10);
    });
  });

  describe('speeds that are no finite number', () => {
    it.each([
      ['NaN', Number.NaN],
      ['Infinity', Number.POSITIVE_INFINITY],
    ])('refuses a speed option that is no finite number: %s', (written, speed) => {
      expect(() => makeControl({speed})).toThrow(new RangeError(`PanControl2D: speed must be a finite number, got ${written}`));
    });

    it.each(['pixelsPerSecond', 'speedNorth', 'speedEast', 'speedSouth', 'speedWest'] as const)(
      'refuses a speed field set to NaN and keeps the one it holds: %s',
      (field) => {
        const control = makeControl();
        control[field] = 7;

        expect(() => {
          control[field] = Number.NaN;
        }).toThrow(new RangeError(`PanControl2D: ${field} must be a finite number, got NaN`));
        expect(control[field]).toBe(7);
      },
    );

    it('takes a negative speed', () => {
      const control = makeControl({speed: -50});
      control.speedEast = -10;

      control.update(1);

      expect(control.pixelsPerSecond).toBe(-50);
      expect(control.panView.x).toBe(-10);
    });
  });

  describe('a mouseButton that names no button', () => {
    it.each([
      ['0', 0],
      ['32', 32],
      ['1.5', 1.5],
      ['"1"', '1'],
    ])('refuses a mouseButton option of %s', (written, mouseButton) => {
      expect(() => makeControl({mouseButton: mouseButton as number})).toThrow(
        new RangeError(`PanControl2D: mouseButton must be a whole number from 1 to 31, got ${written}`),
      );
    });

    it.each([
      ['0', 0],
      ['32', 32],
      ['1.5', 1.5],
      ['"1"', '1'],
    ])('refuses mouseButton set to %s and keeps the one it holds', (written, mouseButton) => {
      const control = makeControl({mouseButton: 2});

      expect(() => {
        control.mouseButton = mouseButton as number;
      }).toThrow(new RangeError(`PanControl2D: mouseButton must be a whole number from 1 to 31, got ${written}`));
      expect(control.mouseButton).toBe(2);
    });

    it('takes several buttons at once, and each of them pans', () => {
      const control = makeControl({mouseButton: 3});
      expect(control.mouseButton).toBe(3);

      drag(2);
      control.update(0);
      expect(control.panView.x).toBe(-10);
    });
  });

  describe('keys that are not four strings', () => {
    const wrongKeys: [string, unknown][] = [
      ['["KeyW"]', ['KeyW']],
      ['["KeyW", "KeyS", "KeyA", "KeyD", "KeyQ"]', ['KeyW', 'KeyS', 'KeyA', 'KeyD', 'KeyQ']],
      ['["KeyW", "KeyS", "KeyA", 68]', ['KeyW', 'KeyS', 'KeyA', 68]],
      ['"KeyW"', 'KeyW'],
      ['{}', {}],
    ];
    const message = (written: string) =>
      new TypeError(
        `PanControl2D: keys must be an array of four KeyboardEvent.code strings, for up, down, left and right, got ${written}`,
      );

    it.each(wrongKeys)('refuses a keys option of %s before the control holds a cursor rule', (written, keys) => {
      vi.mocked(Stylesheets.retainRule).mockClear();

      expect(() => makeControl({keys: keys as never})).toThrow(message(written));
      expect(Stylesheets.retainRule).not.toHaveBeenCalled();
    });

    it.each(wrongKeys)('refuses keys set to %s and keeps the array it holds', (written, keys) => {
      const control = makeControl();
      const held = control.keys;

      expect(() => {
        control.keys = keys as never;
      }).toThrow(message(written));
      expect(control.keys).toBe(held);
    });
  });

  describe('on…() shorthands', () => {
    it('onUpdate() hears where update() moved the view, until the function it returns takes it off', () => {
      const control = makeControl();
      const seen: PanControl2DUpdateProps[] = [];
      const off = control.onUpdate((props) => seen.push(props));

      control.update(0);
      off();
      control.speedEast = 10;
      control.update(1);

      expect(seen).toEqual([{x: 0, y: 0}]);
    });

    it('onHideCursor() and onRestoreCursor() hear a drag that hides the cursor and gives it back, with the control', () => {
      const control = makeControl();
      const hidden = vi.fn();
      const restored = vi.fn();
      control.onHideCursor(hidden);
      control.onRestoreCursor(restored);

      drag(1);

      expect(hidden).toHaveBeenCalledExactlyOnceWith(control);
      expect(restored).not.toHaveBeenCalled();

      pointer('pointerup', {buttons: 0});

      expect(restored).toHaveBeenCalledExactlyOnceWith(control);
    });

    it('an onRestoreCursor() listener that throws does not stop dispose(): every listener hears it, the cursor rule goes back, the control lets go of its listeners, then dispose() throws its error', () => {
      const control = makeControl();
      const error = new Error('onRestoreCursor() listener fails on purpose');
      control.onRestoreCursor(() => {
        throw error;
      });
      const heard = vi.fn();
      control.onRestoreCursor(heard);
      drag(1);
      vi.mocked(Stylesheets.releaseRule).mockClear();

      expect(() => control.dispose()).toThrow(error);

      expect(heard).toHaveBeenCalledExactlyOnceWith(control);
      expect(Stylesheets.releaseRule).toHaveBeenCalledOnce();
      expect(vi.mocked(Stylesheets.releaseRule).mock.calls[0]?.[0]).toBe('PanControl2D-none');
      expect(getSubscriptionCount(control)).toBe(0);
      expect(control.isDisposed).toBe(true);
      expect(() => control.dispose()).not.toThrow();
    });

    it('pointerDisabled = true with an onRestoreCursor() listener that throws: every listener hears it, the pointer is off, then the setter throws', () => {
      const control = makeControl();
      const error = new Error('onRestoreCursor() listener fails on purpose');
      const hidden = vi.fn();
      control.onHideCursor(hidden);
      control.onRestoreCursor(() => {
        throw error;
      });
      const heard = vi.fn();
      control.onRestoreCursor(heard);
      drag(1);
      expect(hidden).toHaveBeenCalledOnce();

      expect(() => {
        control.pointerDisabled = true;
      }).toThrow(error);

      expect(heard).toHaveBeenCalledOnce();
      drag(1);
      expect(hidden).toHaveBeenCalledOnce();
    });

    it('update() on a disposed control leaves the view where it is and emits nothing', () => {
      const control = makeControl();
      const spy = vi.fn();
      control.dispose();
      on(control, OnPanControl2DUpdate, spy);

      control.panView = {x: 1, y: 1};
      control.speedEast = 10;
      control.update(1);

      expect(control.panView).toEqual({x: 1, y: 1});
      expect(spy).not.toHaveBeenCalled();
    });

    it('onUpdate(), onHideCursor() and onRestoreCursor() subscribe nothing on a disposed control', () => {
      const control = makeControl();
      control.dispose();
      const spy = vi.fn();
      const offs = [control.onUpdate(spy), control.onHideCursor(spy), control.onRestoreCursor(spy)];

      // straight through eventize, past update() and the pointer: whoever is subscribed
      // hears these
      emit(control, OnPanControl2DUpdate, {x: 0, y: 0});
      emit(control, OnPanControl2DHideCursor, control);
      emit(control, OnPanControl2DRestoreCursor, control);

      expect(spy).not.toHaveBeenCalled();
      for (const off of offs) expect(off).not.toThrow();
    });

    it('a listener added through onRestoreCursor() after dispose() hears nothing', () => {
      const control = makeControl();
      control.dispose();
      const spy = vi.fn();
      control.onRestoreCursor(spy);

      drag(1);
      pointer('pointerup', {buttons: 0});

      expect(spy).not.toHaveBeenCalled();
    });
  });
});
