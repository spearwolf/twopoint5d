import {emit, on} from '@spearwolf/eventize';
import {assert, expect} from 'chai';
import {OnPanControl2DUpdate, PanControl2D, Stylesheets} from '@spearwolf/twopoint5d';
import {pointer, key, makeState, valueAt} from './helpers/fixtures.js';

// the default keys of PanControl2D, in the order the class reads them: up, down, left, right —
// each as the init of a key event, naming the KeyboardEvent.code of the keys at the W, S, A and D positions
const KEY_NORTH = {code: 'KeyW'};
const KEY_SOUTH = {code: 'KeyS'};
const KEY_WEST = {code: 'KeyA'};
const KEY_EAST = {code: 'KeyD'};

describe('PanControl2D — the contract after dispose()', () => {
  /** @type {PanControl2D | undefined} */
  let control;

  // every test disposes in its own body; the teardown only catches the ones that did not get
  // that far, and a second dispose() is part of the contract anyway
  afterEach(() => {
    if (control) {
      control.dispose();
    }
    control = undefined;
  });

  // Assertion (a) of the dispose test pattern in
  // packages/twopoint5d/docs/resource-lifecycle.md (§7) — "releases what it built itself" — has
  // no subject here. The control allocates a map of pointer states and a set of DOM listeners;
  // neither is a resource with a dispose() to spy on, and the listeners are what the cases
  // below observe through their effect.

  // Assertion (b) — "does not touch what was handed in" — is about the cursor styles target:
  // the element belongs to the caller, and the case below checks it is left as it was found.

  // Assertion (c) — "every public member behaves after dispose() as its TSDoc says" — is
  // what the cases below are about: a disposed control ignores keyboard and pointer,
  // hooks nothing up again through subscribe(), moves the view no further through
  // update(), takes no listener through its on…() helpers and cannot be brought back
  // through its public setters.

  // Assertion (d) — "the second call throws nothing and releases nothing a second time" —
  // is the case "is safe to call twice" below.

  // Assertion (e) — "leaks no signals and no effects" — has no subject: the control creates
  // neither. Its events run through eventize, and the case about a listener from before
  // dispose() is what covers their teardown.

  // Assertion (f) — "gives every slot it took back" — has as its subject the cursor rule the
  // control retains from Stylesheets: dispose() gives it back, and only once. The pointer states
  // in `#pointersDown` are its own objects and have nothing to give back.

  it('reacts to keyboard and pointer while it is alive', () => {
    control = new PanControl2D({state: makeState()});

    expect(control.isActive, 'isActive').to.equal(true);

    key('keydown', KEY_NORTH);
    expect(control.speedNorth, 'speedNorth on keydown').to.equal(control.pixelsPerSecond);
    key('keyup', KEY_NORTH);
    expect(control.speedNorth, 'speedNorth on keyup').to.equal(0);

    pointer('pointerdown', {x: 10, y: 10});
    pointer('pointermove', {x: 30, y: 10});
    control.update(1 / 60);

    expect(control.panView.x, 'panView.x after a 20px drag').to.equal(-20);
  });

  it('ignores keyboard and pointer after dispose()', () => {
    const target = document.createElement('div');
    control = new PanControl2D({state: makeState(), cursorStylesTarget: target});

    control.dispose();

    expect(control.isActive, 'isActive').to.equal(false);

    key('keydown', KEY_NORTH);
    key('keydown', KEY_SOUTH);
    key('keydown', KEY_WEST);
    key('keydown', KEY_EAST);

    expect(control.speedNorth, 'speedNorth').to.equal(0);
    expect(control.speedSouth, 'speedSouth').to.equal(0);
    expect(control.speedWest, 'speedWest').to.equal(0);
    expect(control.speedEast, 'speedEast').to.equal(0);

    // update() of a disposed control does nothing, so the drag is watched at the cursor:
    // a pointer listener that dispose() left behind would show it
    pointer('pointerdown', {x: 10, y: 10});
    pointer('pointermove', {x: 30, y: 10});

    expect(target.classList.length, 'the cursor class after a drag').to.equal(0);

    // every key that went down goes up again and the pointer lets go, as in the other
    // tests of these files, so nothing is left pressed for the next control
    key('keyup', KEY_NORTH);
    key('keyup', KEY_SOUTH);
    key('keyup', KEY_WEST);
    key('keyup', KEY_EAST);
    pointer('pointerup', {x: 30, y: 10, buttons: 0});
  });

  it('subscribe() after dispose() hooks nothing up again', () => {
    control = new PanControl2D({state: makeState()});

    control.dispose();
    control.subscribe();

    expect(control.isActive, 'isActive').to.equal(false);

    key('keydown', KEY_EAST);
    expect(control.speedEast, 'speedEast').to.equal(0);
    key('keyup', KEY_EAST);
  });

  it('a listener subscribed before dispose() is never called again', () => {
    control = new PanControl2D({state: makeState()});

    let updates = 0;
    on(control, OnPanControl2DUpdate, () => {
      updates += 1;
    });

    control.update(1 / 60);
    expect(updates, 'while alive').to.equal(1);

    control.dispose();

    // update() of a disposed control emits nothing, so a direct emit is what shows
    // whether the listener is still there
    emit(control, OnPanControl2DUpdate, {x: 0, y: 0});

    expect(updates, 'after dispose()').to.equal(1);
  });

  it('update() moves the view no further, not even by a speed set by hand', () => {
    control = new PanControl2D({state: makeState()});

    control.dispose();

    control.speedNorth = 100;
    control.update(1 / 60);

    expect(control.panView.y, 'panView.y').to.equal(0);
  });

  it('leaves the cursor styles target as it found it', () => {
    const target = document.createElement('div');
    control = new PanControl2D({state: makeState(), cursorStylesTarget: target});

    pointer('pointerdown', {x: 10, y: 10});
    pointer('pointermove', {x: 30, y: 10});
    expect(target.classList.length, 'the cursor class while panning').to.equal(1);

    control.dispose();

    expect(target.classList.length, 'after dispose()').to.equal(0);
  });

  it('cannot be brought back through its public setters', () => {
    const target = document.createElement('div');
    control = new PanControl2D({state: makeState(), cursorStylesTarget: target});

    control.dispose();

    // the way that needs no subscribe() call at all: both setters re-register, and a write
    // to isActive is what would hook the list back onto document
    control.pointerDisabled = false;
    control.keyboardDisabled = false;
    control.isActive = true;

    expect(control.isDisposed, 'isDisposed').to.equal(true);
    expect(control.isActive, 'isActive').to.equal(false);

    // update() of a disposed control does nothing, so the drag is watched at the cursor:
    // a pointer listener that is back would hide it
    pointer('pointerdown', {x: 10, y: 10});
    pointer('pointermove', {x: 30, y: 10});

    expect(target.classList.length, 'the cursor class after a drag').to.equal(0);

    key('keydown', KEY_EAST);
    expect(control.speedEast, 'speedEast').to.equal(0);
    key('keyup', KEY_EAST);
  });

  it('gives its cursor rule back, and only once', () => {
    const release = Stylesheets.releaseRule;
    /** @type {Parameters<typeof release>[]} */
    const calls = [];
    Stylesheets.releaseRule = (...args) => {
      calls.push(args);
      return release.apply(Stylesheets, args);
    };

    try {
      control = new PanControl2D({state: makeState(), cursorPanStyle: 'grabbing'});

      control.dispose();
      control.dispose();
    } finally {
      Stylesheets.releaseRule = release;
    }

    expect(calls.length, 'releaseRule() calls').to.equal(1);
    expect(valueAt(calls, 0)[0], 'the name of the rule').to.equal('PanControl2D-grabbing');
    expect(valueAt(calls, 0)[1], 'the root of the rule').to.equal(document.head);
  });

  it('is safe to call twice', () => {
    control = new PanControl2D({state: makeState()});

    expect(() => {
      assert.exists(control, 'the control of the test');
      control.dispose();
      control.dispose();
    }, 'the second call').to.not.throw();

    expect(control.isActive, 'isActive').to.equal(false);
  });
});
