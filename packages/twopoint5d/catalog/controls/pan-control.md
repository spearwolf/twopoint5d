---
id: pan-control
title: The pan control — a 2D view moved by keys and a drag
topic: controls
since: 0.22.0
exports:
  - PanControl2D
  - PanControl2DOptions
  - PanViewState
  - InputControlBase
  - OnPanControl2DUpdate
  - IPanControl2DUpdate
  - PanControl2DUpdateProps
  - OnPanControl2DHideCursor
  - IPanControl2DHideCursor
  - OnPanControl2DRestoreCursor
  - IPanControl2DRestoreCursor
builds: [endless-2d-map]
demos: [map2d-cam-visi, map2d-rect-visi]
combinesWith:
  - id: tile-map
    why: "`panControl.update(deltaTime)`, then `map2d.centerX` and `centerY` set from `panView`, every frame: the map scrolls under WASD."
variants:
  - name: Keys only
    description: "`disablePointer: true`: WASD pans, the mouse stays free for the orbit controls of the camera."
    demo: map2d-rect-visi
  - name: The pointer switched while it runs
    description: "`panControl.pointerDisabled = false` hands the drag to the control, `true` takes it away again."
    demo: map2d-cam-visi
  - name: Other keys
    description: "`keys: ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']`, by `KeyboardEvent.code`."
  - name: Following the view
    description: "`OnPanControl2DUpdate` carries the new `x` and `y` whenever `update()` moved the view, and once after a state is assigned."
  - name: A cursor of its own while it pans
    description: "`cursorPanStyle` in place of the hidden cursor; `OnPanControl2DHideCursor` and `OnPanControl2DRestoreCursor` tell the drag of a mouse begin and end."
  - name: A control of your own
    description: "A subclass of `InputControlBase`, whose DOM listeners hook up, come off and go with `subscribe()`, `unsubscribe()` and `dispose()` together."
---

A `PanControl2D` moves a 2D view state — `x` and `y` — by four keys at a speed in pixels per second
and by a drag with a mouse button, a finger or a pen, and writes the result into its `panView` on
every `update(deltaTime)`. It announces each move through `OnPanControl2DUpdate`. A key typed into
an input, one pressed with Ctrl, Meta or Alt, and a press on a button start no pan, and every key
held down is let go when the window loses focus or the page is hidden.

## Good for

- A tile map scrolled with WASD — the map2d demos.
- A level overview or a debug view dragged around with the mouse or a finger.
- A pan with the middle or the right mouse button, the left one left to the game.

## Not for

- Eased moves between viewpoints, a zoom, a look around: [The camera rig](../camera/camera-rig.md).
- A camera that orbits a point in 3D: three's `OrbitControls`, which the map2d demos hand the mouse
  to beside the pan control.

## Saves you from

A `keydown` and `keyup` bookkeeping by `KeyboardEvent.code` that lets go on `blur` and
`visibilitychange`, keys in input fields and with modifiers left alone, a drag listened for on the
document once it started, a cursor rule installed in the right root and given back, and speeds
integrated by the time of a frame.
