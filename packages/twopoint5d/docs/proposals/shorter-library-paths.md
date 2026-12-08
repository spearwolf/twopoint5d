# Proposal: shorter library paths where agents rebuild

Status: **design sketch**

## 1. Goal

Where an agent reads the right catalog entry and still writes the code by hand, the library's way
is often the longer one. The briefing eval shows it: the treatment of brief 7 read
`catalog/sprites/sprite-picking.md` in the first run and picked by grid arithmetic all the same,
and three treatment runs of the second (briefs 3, 4 and 11) worked out the size of a `contain`
view again, where `stage.width`, `stage.height` and `projection.getViewRect()` answer it — through
a recipe of about fifteen lines in the guide ("From the pointer to the plane" in
[`stages.md`](../stages.md)).

Docs do not fix that; a shorter path does. This proposal sets the rule for when a helper is added
for that reason, and names the first candidates.

## 2. The rule

A helper is added when all three hold:

1. The eval saw the same hand-roll in at least two runs of at least two briefs.
2. The library's way today takes more lines than the hand-roll it replaces.
3. The helper adds no new concept: it shortens a path through what the library already has.

A hand-roll that fails the second point is a problem of finding, not of length; it goes to the
check ([`agent-check.md`](agent-check.md)) and the TSDoc hints
([`tsdoc-see-also.md`](tsdoc-see-also.md)), not here.

## 3. Candidate A: from the pointer to the stage

Every caller converts a pointer position by hand today: into units of the view to place
something, into the plane of the projection to hit the world, into normalized device coordinates
for `SpritePicker#pick()`, whose `PickPointer` takes `x` and `y` from -1 to 1. The eval found the
first in briefs 3, 4 and 11 (second run) and in brief 4 on both sides of the first, the third in
both runs of brief 7.

A sketch on `Stage2D`, which knows its projection, its camera and the size of its container:

```ts
stage.pointerToNdc(event, target?: Vector2): Vector2       // for SpritePicker#pick()
stage.pointerToView(event, target?: Vector2): Vector2      // units of the view, from its centre
stage.pointerToPlane(event, target?: Vector3): Vector3     // the point on the projection plane
```

`event` is anything with `offsetX` and `offsetY` relative to the canvas, a `PointerEvent` or a
`MouseEvent`. The three answer what the guide's recipe computes, for any fit and any camera
position along the plane.

Open for the design: whether the stage knows the canvas's CSS size, or takes it as an argument;
what a stage without a projection (`stage.camera = camera`) answers; whether `SpritePicker#pick()`
also takes an event and a stage directly.

## 4. Candidate B: release `animationFrameAt()`

It is built and catalogued, but unreleased (`catalog/animation/animation-frame-at.md`); the second
run of brief 8 floored the frame of a loop on the CPU where it would have answered. No new code:
it ships with the next release.

## 5. Not candidates

The eval also found these, and in each the library's way is already as short as the hand-roll, so
they go to the check and the hints:

- `TextureLoader` with its options set by hand, where a `TextureFactory` with classes loads it.
- Scroll factors per layer, where depth under a `ParallaxProjection` gives them.
- A fixed-timestep accumulator, where `FixedFrameLoop` runs it.
- A canvas sized and looped by hand, where `Display` does both.
- A sprite hidden by a size of 0, where `Visible` hides it.

## 6. Docs and tests

Each helper gets its guide section and is added to its catalog entry in the same commit, as every
feature; the guide's pointer recipe then shrinks to the call. Vitest holds the arithmetic of each
helper for `fill`, `contain`, `cover` and `pixelZoom`, with the camera moved along the plane; a
browser test picks a sprite through `pointerToNdc()`.

## 7. Open questions

- Whether candidate A belongs on `Stage2D` or on the projection, which owns the view rect.
- Whether the rule of §2 needs the eval at three runs per brief before it counts a hand-roll as
  recurring.
