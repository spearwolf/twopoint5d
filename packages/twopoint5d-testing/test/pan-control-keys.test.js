import {assert, expect} from 'chai';
import {PanControl2D} from '@spearwolf/twopoint5d';
import {key, makeState} from './helpers/fixtures.js';

// every keydown a test sends is followed by its keyup, so no key stays held for the next control
/**
 * @param {KeyboardEventInit} init
 * @param {EventTarget} [target]
 */
function press(init, target) {
  key('keydown', init, target);
}

/**
 * @param {KeyboardEventInit} init
 * @param {EventTarget} [target]
 */
function release(init, target) {
  key('keyup', init, target);
}

/** @param {PanControl2D} control */
function speeds(control) {
  return {
    speedNorth: control.speedNorth,
    speedSouth: control.speedSouth,
    speedWest: control.speedWest,
    speedEast: control.speedEast,
  };
}

const STILL = {speedNorth: 0, speedSouth: 0, speedWest: 0, speedEast: 0};

/** @type {[string, string, string, string]} */
const ARROWS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];

describe('PanControl2D — which keys it pans by', () => {
  /** @type {PanControl2D | undefined} */
  let control;

  /** @param {ConstructorParameters<typeof PanControl2D>[0]} [options] */
  function makeControl(options) {
    control = new PanControl2D({state: makeState(), disablePointer: true, ...options});
    return control;
  }

  afterEach(() => {
    control?.dispose();
    control = undefined;
  });

  it('moves north by the key at the W position whatever the layout calls it', () => {
    makeControl();
    assert.exists(control, 'the control of makeControl()');

    // AZERTY: the key at the W position is labelled Z
    const azertyZ = {code: 'KeyW', keyCode: 90, key: 'z'};
    press(azertyZ);
    const held = speeds(control);
    release(azertyZ);

    expect(held).to.deep.equal({...STILL, speedNorth: control.pixelsPerSecond});
  });

  it('ignores the key labelled W where the layout moved it', () => {
    makeControl();
    assert.exists(control, 'the control of makeControl()');

    // AZERTY: the key labelled W sits at the Z position
    const azertyW = {code: 'KeyZ', keyCode: 87, key: 'w'};
    press(azertyW);
    const held = speeds(control);
    release(azertyW);

    expect(held).to.deep.equal(STILL);
  });

  it('pans by the keys it is given', () => {
    makeControl({keys: [...ARROWS]});
    assert.exists(control, 'the control of makeControl()');

    const left = {code: 'ArrowLeft', keyCode: 37};
    press(left);
    const held = speeds(control);
    release(left);

    expect(held).to.deep.equal({...STILL, speedWest: control.pixelsPerSecond});
  });

  it('does not pan by a key typed into an input in an open shadow root', () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    try {
      const shadowRoot = host.attachShadow({mode: 'open'});
      const input = document.createElement('input');
      const canvas = document.createElement('canvas');
      shadowRoot.append(input, canvas);

      makeControl();
      assert.exists(control, 'the control of makeControl()');

      const w = {code: 'KeyW'};
      press(w, input);
      const heldInInput = speeds(control);
      release(w, input);

      press(w, canvas);
      const heldInCanvas = speeds(control);
      release(w, canvas);

      expect(heldInInput, 'a key typed into the input').to.deep.equal(STILL);
      expect(heldInCanvas, 'a key that goes into the canvas beside it').to.deep.equal({
        ...STILL,
        speedNorth: control.pixelsPerSecond,
      });
    } finally {
      host.remove();
    }
  });
});
