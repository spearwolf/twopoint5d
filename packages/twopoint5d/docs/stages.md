# Stages: projections, layers and post-processing

A stage is a scene with a camera that knows how to fit itself into a canvas. The stage layer
turns the size of a canvas into a view in world units, draws several stages into one frame in an
order you choose, and runs the result through three.js post-processing when you want a bloom or
any other effect on top.

Three classes carry it:

```text
┌───────────────────────────────────────────────┐
│ Display                                       │  owns the WebGPURenderer and its canvas,
│   OnDisplayResize · OnDisplayRenderFrame      │  drives the frame loop
└───────────────────────┬───────────────────────┘
                        │ host
                        ▼
┌───────────────────────────────────────────────┐
│ StageRenderer                                 │  a list of stages, their order,
│   stages · renderOrder · clear …              │  the clear, and an optional
│   pipeline? · buildOutputNode?                │  post-processing pipeline
└───────────────────────┬───────────────────────┘
                        │ holds
                        ▼
┌───────────────────────────────────────────────┐
│ Stage2D            │ StageRenderer (nested)   │  a scene + a projection, or
│   scene · camera   │   stages of its own,     │  a renderer of its own;
│   projection       │   pipeline of its own?   │  ClearStage and stages of
│                    │                          │  your own beside them
└───────────────────────────────────────────────┘
```

- the `Display` measures the canvas and ticks the frame loop — [display](display.md) has
  everything about its resolution, frame rate and fullscreen;
- the `StageRenderer` hands the size of the display on to its stages and draws them, one after
  another, into the canvas — or into a pipeline that composes them;
- the `Stage2D` holds a `THREE.Scene` and builds its camera from a **projection**:
  `OrthographicProjection` or `ParallaxProjection`.

Contents:

- [A first stage](#a-first-stage)
- [Projections](#projections)
- [Several stages in one frame](#several-stages-in-one-frame)
- [Clearing](#clearing)
- [Off-screen: `outputRenderTarget`](#off-screen-outputrendertarget)
- [Post-processing](#post-processing)
- [Stage transitions](#stage-transitions)
- [A 2D canvas as a stage: `Canvas2DStage`](#a-2d-canvas-as-a-stage-canvas2dstage)
- [Pointing at things](#pointing-at-things)
- [Stages of your own](#stages-of-your-own)
- [Driving the frame loop yourself](#driving-the-frame-loop-yourself)
- [Events](#events)
- [Who disposes what](#who-disposes-what)
- [Pitfalls](#pitfalls)
- [Cheat sheet](#cheat-sheet)

## A first stage

```ts check
import {Display, ParallaxProjection, Stage2D, StageRenderer} from '@spearwolf/twopoint5d';
import {Color} from 'three/webgpu';

const display = new Display(document.getElementById('canvas')!);
const stage = new Stage2D(new ParallaxProjection('xy|bottom-left', {fit: 'contain', width: 800, height: 600}));

new StageRenderer(display)
  .setClearColor(new Color('#90b0d0'))
  .add(stage);

stage.scene.add(/* meshes, sprites, … */);

await display.start();
```

`new StageRenderer(display)` hooks the renderer into the frame loop of the display: every
resize reaches the stage, every frame updates and draws it. There is no frame handler to write.
`setClearColor()`, `add()`, `remove()`, `attach()` and `detach()` return the renderer, so they
chain.

The view of this stage shows at least 800 × 600 units around the origin of the xy plane, with
`y` pointing up; a wider canvas shows more to the left and the right, a taller one more above and
below. The next section is about how that view comes about.

## Projections

A projection answers one question: a container of `width` × `height` — the canvas, in CSS
pixels — shows how many units of the world, and from where? It works out the view, builds the
camera of the stage and places it again whenever the container changes.

```ts
new OrthographicProjection(plane, specs);
new ParallaxProjection(plane, specs);
```

- `plane` — the plane the camera looks at, see [the projection plane](#the-projection-plane);
- `specs` — how the view fits into the container, see [fitting the view](#fitting-the-view),
  plus where the camera sits: `distanceToProjectionPlane`, `near` and `far`.

A third projection has no plane: `new CameraProjection(camera, specs)` looks through a camera of
your own — of a loaded `.glb`, or one you animate — and fits the frame it was authored for into the
container, see [looking through a camera](#looking-through-a-camera-cameraprojection).

### Orthographic or parallax

| | `OrthographicProjection` | `ParallaxProjection` |
| --- | --- | --- |
| camera | `OrthographicCamera` | `PerspectiveCamera` |
| something in front of or behind the plane | as large as on the plane, moves as fast | larger in front, smaller behind; moves faster in front, slower behind |
| `getScaleFactor(d)` | always `1` | `distanceToProjectionPlane / d` |
| `getParallaxFactor(d)` | — | `1 - d / distanceToProjectionPlane` |
| default `distanceToProjectionPlane` | `100` | `300` |
| `distanceToProjectionPlane`, `near` | any finite number, `0` and below included | a finite number above `0` |
| default `near`, `far` | `0.1`, `100000` | `0.1`, `100000` |
| for | UI, tile maps, pixel art, everything flat | layered backgrounds, depth, billboards in 3D |

Both show the projection plane at the same size: one unit on the plane covers the same number
of pixels under either projection. A `ParallaxProjection` derives its field of view from the
distance — the plane at `distanceToProjectionPlane` shows exactly the height of the view —, so a
larger distance flattens the depth effect and a smaller one deepens it, while the plane itself
stays the same size.

A value of `distanceToProjectionPlane`, `near` or `far` that no camera can be built from counts
as not given and takes its default; a `far` that is not above `near` sends both back to their
defaults. An orthographic camera also sees what lies behind its position, which is why its
`near` may be `0` or negative: with the defaults it clips everything closer to the camera than
`0.1`, so a layer at `z` above `distanceToProjectionPlane - near` disappears. The lookbook demo
*stage projections* puts the orthographic camera at `300` for that reason, behind a layer at
`z = 150`.

The view is centred on the origin of the plane: with `{fit: 'fill'}` on a canvas of
800 × 600, the visible range of an `'xy|bottom-left'` plane runs from `x = -400` to `400` and
from `y = -300` to `300`. Move the camera, or the scene, to show another part of the world — see
[a camera that follows](#a-camera-that-follows).

### The projection plane

| description | the plane | the camera sits at | on the screen |
| --- | --- | --- | --- |
| `'xy\|bottom-left'` | xy | `+z`, looking down `-z` | `x` to the right, `y` up |
| `'xy\|top-left'` | xy | `-z`, looking down `+z` | `x` to the right, `y` down |
| `'xz\|bottom-left'` | xz | `-y`, looking up | `x` to the right, `z` up |
| `'xz\|top-left'` | xz | `+y`, looking down | `x` to the right, `z` down |

`'xy|bottom-left'` is the plane of a side view, with the axes of a math book. `'xy|top-left'` has
the axes of the screen and of a 2D canvas, `y` growing downwards. The two `xz` planes look at the
floor of a 3D world from above or below — a top-down view on a world whose `y` is up.

A plane of your own is a `ProjectionPlane` of a `THREE.Plane` and the up vector of the camera;
the up vector is mandatory there, and `new ProjectionPlane()` refuses a `THREE.Plane` without it
with a `TypeError`:

```ts check
import {OrthographicProjection, ProjectionPlane} from '@spearwolf/twopoint5d';
import {Plane, Vector3} from 'three/webgpu';

// the plane x = 0, looked at from +x, with z up on the screen
const plane = new ProjectionPlane(new Plane(new Vector3(1, 0, 0)), new Vector3(0, 0, 1));
const projection = new OrthographicProjection(plane, {fit: 'fill'});
```

A `ProjectionPlane` also answers where a point of the view lies in the world:
`plane.getPoint(x, y)` takes `x` to the right and `y` up on the screen and gives the point on
the plane, `getOrigin()`, `getRight()` and `getForward()` give the origin and the directions.
An `OrthographicProjection` or a `ParallaxProjection` without a plane builds no camera —
`createCamera()` and `updateCamera()` throw an error that says which field to set. Before the
first `updateViewRect()` that gives a view with an area, both throw as well; a `Stage2D` calls
them only after that.

### Framing a box

To show a box of scenery — a room, a diorama, a level — from one side, hand it to `framing()` and
name the side the camera looks from:

```ts check
import {Box3, Vector3} from 'three/webgpu';
import {ParallaxProjection, Stage2D} from '@spearwolf/twopoint5d';

const room = new Box3(new Vector3(-400, 0, -300), new Vector3(400, 300, 300));

// from +z, looking along -z; the face of the box toward the camera, and a tenth more on every edge
const projection = ParallaxProjection.framing(room, {side: 'front', margin: 0.1});
const stage = new Stage2D(projection);
```

`OrthographicProjection.framing()` takes the same arguments. The sides are `'front'` (from `+z`),
`'back'` (from `-z`), `'right'` (from `+x`), `'left'` (from `-x`), `'top'` (from `+y`, looking down)
and `'bottom'`; up on the screen is `+y`, except for `'top'` (`-z`) and `'bottom'` (`+z`).

The projection plane lies in the face of the box toward the camera, and the view is that face
grown by `margin` — a share of its width and height on every edge, `0` by default — fitted
`'contain'`: the whole face is in view on a container of any shape. Whatever lies behind the face
appears smaller under a parallax projection, so the whole box is in view as well. The other specs
pass through — `pixelSnap`, `distanceToProjectionPlane`, `near` and `far` —; a `fit`, `width` or
`height` is replaced. The result is an ordinary projection, pixel-exact on the face.

An empty box, a face without an area toward the side, an unknown side and a `margin` that is
negative or not a number are refused.

### Fitting the view

`OrthographicProjection` and `ParallaxProjection` take the same fit. The examples assume a
canvas of 1600 × 900 CSS pixels:

| spec | the view | on 1600 × 900 |
| --- | --- | --- |
| `{fit: 'fill'}` — the default | one unit per CSS pixel | 1600 × 900 |
| `{pixelZoom: 2}` | `2` CSS pixels per unit | 800 × 450 |
| `{fit: 'contain', width: 800, height: 600}` | at least 800 × 600, the canvas shows more along one axis | 1066.7 × 600 |
| `{fit: 'cover', width: 800, height: 600}` | the canvas covered, at most 800 × 600 visible | 800 × 450 |
| `{fit: 'contain', width: 800}` | exactly 800 units wide, the height follows the canvas | 800 × 450 |
| `{fit: 'cover', height: 180}` | exactly 180 units high, the width follows the canvas | 320 × 180 |
| `minPixelZoom`, `maxPixelZoom` beside `contain` or `cover` | bounds of the zoom, in CSS pixels per unit | — |
| `pixelSnap: true` beside `pixelZoom`, `contain` or `cover` | a zoom of whole pixels of the drawing buffer, the edges of the view on whole units | — |

With `contain` or `cover` and only one side, the other side follows the shape of the canvas, so
`contain` and `cover` give the same view. The zoom is the container width divided by the view
width; `minPixelZoom` and `maxPixelZoom` hold it in a range — `{fit: 'contain', width: 800,
height: 600, maxPixelZoom: 1}` never draws a unit larger than a CSS pixel, and on a large canvas
shows more than 800 × 600 instead. A `pixelZoom`, `minPixelZoom` or `maxPixelZoom` that is not a
finite number above `0` has no effect — a `pixelZoom` like that zooms by `1`.

Under a display `pixelZoom` the container counts pixels of the art instead of CSS pixels, and every
row of the table above counts in them as well. `pixelSnap` keeps pixel art crisp at a fractional
`devicePixelRatio`; how it rounds and where it does not go together with other settings is in
[display: pixel art through a projection](display.md#pixel-art-through-a-projection-pixelsnap).

The read-outs:

- `stage.width`, `stage.height` — the view, in units; `0` until the projection has given one;
- `stage.containerWidth`, `stage.containerHeight`, `stage.containerPixelRatio` — what the last
  `resize()` handed in;
- `projection.getViewRect()` — the view in units, `pixelRatioX` and `pixelRatioY` (container
  pixels per unit), and `offsetX` and `offsetY`, the shift of the middle of the view under
  `pixelSnap` (`0` without). Every call returns a new object.

### Changing the fit while it runs

A projection keeps the specs object it was given, and reads it whenever it computes the view
anew. A stage computes it anew on its own when the container changes; after a write to the specs,
tell it with `needsUpdate`:

```ts check
import {Display, OrthographicProjection, Stage2D, StageRenderer} from '@spearwolf/twopoint5d';

const display = new Display(document.querySelector('canvas')!);

const specs = {pixelZoom: 2};
const stage = new Stage2D(new OrthographicProjection('xy|bottom-left', specs));
new StageRenderer(display).add(stage);

// zoom in: the next frame computes view and camera anew
const zoomIn = () => {
  specs.pixelZoom += 1;
  stage.needsUpdate = true;
};

await display.start();

export {zoomIn};
```

`stage.updateProjection(true)` does the same at once instead of in the next frame. One specs
object can serve several projections — the lookbook demo *stage projections* switches the fit of
an orthographic and a parallax stage with one write.

A new projection goes in by assignment: `stage.projection = new ParallaxProjection(…)`. The
stage drops the size and the camera of the previous projection, and the new one builds its own
camera right away if the container already has a size.

### A camera that follows

The projection gives the camera its position whenever it computes the view — on a resize, after
`needsUpdate`, on a new projection. A camera that follows a player or scrolls a level is moved
after that, in every frame. `OnStageUpdateFrame` is the place: a stage emits it after the
projection has done its work and before the frame is drawn.

```ts check
import {on} from '@spearwolf/eventize';
import {Display, OnStageUpdateFrame, OrthographicProjection, Stage2D, StageRenderer} from '@spearwolf/twopoint5d';

const display = new Display(document.querySelector('canvas')!);
const stage = new Stage2D(new OrthographicProjection('xy|bottom-left', {fit: 'cover', height: 360}));
new StageRenderer(display).add(stage);

const player = {x: 0, y: 0};

on(stage, OnStageUpdateFrame, () => {
  // the projection set the camera on the axis of the plane, the frame moves it along the plane
  stage.camera!.position.x = player.x;
  stage.camera!.position.y = player.y;
});

await display.start();
```

The camera keeps its distance and direction; only the coordinates along the plane change. For
the `xz` planes these are `x` and `z`. Under `pixelSnap`, move it by whole units to keep the
texels whole — the lookbook *platformer* rounds its camera to whole pixels of the art.

On a stage with a `CameraRig`, the rig writes the camera in every frame, and a move of your own
lasts that frame: follow the player through the rig instead — see
[a camera that follows, with a rig](#a-camera-that-follows-with-a-rig).

### Depth under a parallax projection

Under a `ParallaxProjection` everything that is not on the projection plane appears scaled and
moves at another speed. For an `'xy|bottom-left'` plane the camera sits at
`z = distanceToProjectionPlane`, so something at `z` is `distanceToProjectionPlane - z` in front
of the camera — call it `d`:

- `projection.getScaleFactor(d)` — how many times larger it appears than on the plane:
  `distanceToProjectionPlane / d`. With the default distance of `300`, a layer at `z = 150` appears
  twice as large, a layer at `z = -150` two thirds as large. Scale a sprite by
  `1 / getScaleFactor(d)` to give it the size on the screen it would have on the plane.
- `projection.getParallaxFactor(d)` — `1 - d / distanceToProjectionPlane`: `1` at the camera,
  `0` on the plane, negative behind it. A layer at that distance that you move by this share of a
  camera movement scrolls exactly as fast as the plane.

The view, its fit and `pixelSnap` all refer to the projection plane: only the plane is drawn at
the zoom the specs ask for. `getScaleFactor()` answers `NaN` until the projection has given its
first view, since it reads the distance from the specs there.

The distance `d` is measured from the camera, and the distance `D` the projection placed its camera
at is `projection.distanceToProjectionPlane`. It is read-only and holds the value of the last view
after the fallbacks of the specs: `300` for specs that name no `distanceToProjectionPlane`, or one
no camera can be placed at. A change to the specs takes effect with the next `updateViewRect()`, so
until then the getter still answers the old `D`. It is `NaN` before the first view.

A painted scene whose layers lie at different depths needs none of this by hand: a `StageArt` on a
`ParallaxProjection` reads `D` in its `update()` and draws each layer so that the camera at rest
sees the scene as painted — see "A painted scene made deep" in [the art layers
guide](stage-art.md#a-painted-scene-made-deep).

### From the pointer to the plane

The view is centred on the point the camera looks at. A pointer position on the canvas maps
into it independently of CSS pixels, buffer pixels and zoom:

```ts check
import {Display, OrthographicProjection, Stage2D, StageRenderer} from '@spearwolf/twopoint5d';
import {Vector3} from 'three/webgpu';

const canvas = document.querySelector('canvas')!;
const display = new Display(canvas);
const projection = new OrthographicProjection('xy|top-left', {fit: 'contain', width: 640, height: 360});
const stage = new Stage2D(projection);
new StageRenderer(display).add(stage);

canvas.addEventListener('pointerdown', (event) => {
  const view = projection.getViewRect();
  // units of the view, measured from the point the camera looks at: x right, y up on the screen
  const x = (event.offsetX / canvas.clientWidth - 0.5) * view.width + view.offsetX;
  const y = (0.5 - event.offsetY / canvas.clientHeight) * view.height + view.offsetY;
  // the point the camera looks at: its foot on the plane, wherever the camera was moved along it
  const plane = projection.projectionPlane!;
  const lookAt = plane.plane.projectPoint(stage.camera!.position, new Vector3());
  // the point in the world, on the projection plane
  const point = plane.getPoint(x, y).sub(plane.getOrigin()).add(lookAt);
});

await display.start();
```

The point the camera looks at comes from the camera itself, so the recipe holds for any
`distanceToProjectionPlane` and for a camera moved along the plane. It works the same under a
`ParallaxProjection`, with one limit: the result is the point on the projection plane under the
pointer, and a layer in front of or behind the plane lies elsewhere.

On a stage with a `CameraRig`, the recipe holds for a viewpoint anywhere along the plane at the
distance of the projection, without `zoom`, `look` or lift. Another distance under a
`ParallaxProjection`, a zoom, a turned camera and a lifted picture each put the pointer elsewhere.

### Looking through a camera: `CameraProjection`

A 3D scene comes with its cameras: the viewpoints of a `.glb`, a camera a script or an animation
moves. `CameraProjection` lets a stage look through one of them. The stage builds a camera of the
kind of the source — a `PerspectiveCamera` or an `OrthographicCamera` — and places it at the world
pose of the source, with its lens, fitted into the container:

```ts check
import {CameraProjection, Display, Stage2D, StageRenderer} from '@spearwolf/twopoint5d';
import {BoxGeometry, Mesh, MeshNormalMaterial, PerspectiveCamera} from 'three/webgpu';

const display = new Display(document.querySelector('canvas')!);

// authored for 16:9: a phone held upright shows all of it, with more above and below
const camera = new PerspectiveCamera(40, 16 / 9, 0.1, 100);
camera.position.set(0, 3, 12);
camera.lookAt(0, 1, 0);

const stage = new Stage2D(new CameraProjection(camera, {fit: 'contain'}));
stage.scene.add(new Mesh(new BoxGeometry(2, 2, 2), new MeshNormalMaterial()));
new StageRenderer(display).add(stage);

display.onRenderFrame(({now}) => {
  // the camera of the stage follows: the projection sees that its source moved
  camera.position.x = Math.sin(now) * 4;
  camera.lookAt(0, 1, 0);
});

await display.start();
```

| spec | default | |
| --- | --- | --- |
| `fit` | `'contain'` | `'contain'` shows all of the frame: the side of the container narrower than the frame keeps its authored extent, the other side shows more. `'cover'` fills the container: the frame is cut where it sticks out |
| `aspect` | `aspect` of a perspective source (glTF's `aspectRatio`), the frustum of an orthographic one | the aspect the frame was authored for, a finite number above 0 |
| `near`, `far` | the source's | a value no camera of that kind can be built from counts as not given |

- The source is **read, never written**: its pose, lens and view offset stay as they are, and
  several stages may look through one camera — with a projection each, since a projection
  remembers what it placed last. The pose is its world pose, its parents included, without the
  scale; the view offset and the film offset of the source are not carried over.
- **A source that moves** — itself, a parent, its field of view or zoom — moves the camera of the
  stage in the next frame: the stage asks the projection in every `updateFrame()` and places the
  camera when the source changed. Nothing to call; a source that stands costs nothing.
- **No plane.** `getViewRect()` answers the container, one view unit per container unit; `width`
  and `height` of the stage are the container's. `getScaleFactor(d)` is `focus / d`, with the
  `focus` of a perspective source — three's default `10`, since glTF carries none —, and `1` for an
  orthographic one. [From the pointer to the plane](#from-the-pointer-to-the-plane) does not apply.
- **Another source**: `projection.source = otherCamera` takes effect in the next frame. One of the
  other kind gives the stage a camera of that kind, announced through `OnStageAfterCameraChanged`.
- Refused, with `CameraProjection` as the subject: a source that is neither a `PerspectiveCamera`
  nor an `OrthographicCamera`, an `aspect` that is not a finite number above 0, a `fit` other than
  `'contain'` and `'cover'` — in the constructor, and in the next placement for specs written since.

A `FramePacer` that draws on demand does not see a source move: the frame step that moves it reports
the motion itself. `mixer.update()` answers the mixer, not a `Motion`, so the step answers whether an
action still runs — and, through `untilSettled()`, once more for the frame of its end pose:

```ts check
import {CameraProjection, Display, FramePacer, Stage2D, StageRenderer, untilSettled} from '@spearwolf/twopoint5d';
import {AnimationClip, AnimationMixer, LoopOnce, PerspectiveCamera, VectorKeyframeTrack} from 'three/webgpu';

const display = new Display(document.querySelector('canvas')!);
const camera = new PerspectiveCamera(40, 16 / 9, 0.1, 100);
const stage = new Stage2D(new CameraProjection(camera));
const sr = new StageRenderer().add(stage); // no host

// a dolly of the camera along x, played once and held at its end
const clip = new AnimationClip('dolly', 2, [new VectorKeyframeTrack('.position', [0, 2], [0, 2, 12, 6, 2, 12])]);
const mixer = new AnimationMixer(camera);
const dolly = mixer.clipAction(clip).setLoop(LoopOnce, 1);
dolly.clampWhenFinished = true;

const frames = new FramePacer(display);
const settled = untilSettled();

frames.onFrame((frame) => {
  mixer.update(frame.deltaTime);
  // true while the dolly runs, and once more for the frame that wrote its end pose
  return settled(dolly.isRunning());
}, stage);

display.onRenderFrame((frame) => {
  sr.resize(frame.width, frame.height, frame.pixelRatio);
  sr.updateFrame(frame.now, frame.deltaTime, frame.frameNo);
  if (frames.shouldDraw(frame)) sr.renderTo(frame.renderer);
});

document.querySelector('#dolly')!.addEventListener('click', () => void dolly.reset().play());

await display.start();
```

The pacer is made before the frame handler that updates the stage, so its steps run before the
stage's `updateFrame()`, which places the camera of the moved source in the same frame. Under a
`CameraRig`, `rig.step()` answers `true` once the stage has placed the moved source — so as a step
of the pacer from the frame after the source moved until the frame after it stopped. Keep the step
of the animation beside it, so that the frame in which the source starts to move is drawn as well.

### A camera of your own

`stage.camera = myCamera` replaces the camera the projection built. The projection keeps placing
it — frustum or field of view, `near`, `far`, direction and distance — every time it computes
the view, so it has to be of the kind the projection builds: an `OrthographicCamera` for an
`OrthographicProjection`, a `PerspectiveCamera` for a `ParallaxProjection`, the kind of the source
for a `CameraProjection`; any other kind is refused with a `TypeError` at the next placement.
`stage.camera = undefined` hands back to the camera of the projection.

On a stage with a `CameraRig` the stage draws with the camera of the rig. An assignment to
`stage.camera` there is kept, not drawn with: it counts again once the rig goes, with
`rig.dispose()`.

A camera you place entirely yourself goes on a stage without a projection: `new Stage2D()`,
then `stage.camera = myCamera`. Such a stage keeps `width` and `height` at `0`.

### Moving the camera

A `CameraRig` moves the camera of a `Stage2D`: to a viewpoint at once or in an eased move, with a
look around and a lift of the picture. The projection keeps its job — it fits the view into the
container and gives the rest, the placement it gives a camera by itself —, and the rig composes its
pose over that rest. A resize, a turned phone, a new fit or a new projection re-frame the pose by
themselves; there is nothing to call after `OnStageResize`.

While the rig is attached, the stage draws with the camera of the rig: `stage.camera` answers it.
`rig.dispose()` gives the stage its camera back.

The lookbook demo *camera rig: two rooms* moves a rig through the cameras of a `.glb`: a click walks
to the camera of the other room, a drag looks around, the wheel runs a track along a camera
animated in Blender, and a lift clears the picture for a dialog.

#### Viewpoints

A viewpoint is a `CameraPose`, given in the frame of the projection: `x` and `y` on the projection
plane, then the distance from it. For an `'xy|bottom-left'` plane through the origin these are world
coordinates, so viewpoints authored in a 3D tool carry over as they are. A field left out is the
rest's, so `{}` is the projection's own placement, pixel-exact.

```ts check
import {type CameraPose, CameraRig, Display, ParallaxProjection, Stage2D, StageRenderer} from '@spearwolf/twopoint5d';

const canvas = document.querySelector('canvas')!;
const display = new Display(canvas);
const stage = new Stage2D(new ParallaxProjection('xy|bottom-left', {fit: 'contain', width: 640, height: 360}));

const rig = new CameraRig(stage);
// the clocks of the rig run on the time of the display, so a paused display pauses the camera
display.onRenderFrame(({deltaTime}) => rig.step(deltaTime));

new StageRenderer(display).add(stage);

const viewpoints: CameraPose[] = [
  {}, // the rest
  {position: [320, 0], zoom: 1.5}, // to the right, and closer in
  {position: [-200, 80, 150], look: {yaw: 0.3, pitch: -0.1}}, // up the left, at half the distance, turned
];

let next = 0;
canvas.addEventListener('click', async () => {
  next = (next + 1) % viewpoints.length;
  await rig.moveTo(viewpoints[next]!, 0.8);
  // here the camera stands: arrived, or the move ended otherwise
});

await display.start();
```

- `rig.jump(pose)` puts the camera there at once; `rig.moveTo(pose, seconds)` moves it there in
  `seconds`, eased by `'ease-in-out'` — or by `{easing: 'linear' | 'ease-in' | 'ease-out' | fn}`
  as the third argument, or by the `easing` option of the rig. The answer of an easing is clamped
  to `[0, 1]`, for every easing of the rig: a curve that overshoots stops at the ends, and an answer
  that is no number — `NaN`, `undefined` — counts as 0.
- `position` is a tuple — `[x, y]` keeps the distance of the rest, `[x, y, distance]` sets it — or
  anything with `x`, `y` and an optional `z`, such as a `Vector3`.
- `zoom` is a factor on the field of view of the fit: `2` shows half the height. It stays a factor
  through a resize. A viewpoint made with an absolute field of view converts once:
  `zoom = tan(fitFov / 2) / tan(fov / 2)`.
- `look` turns the camera from the rest, in radians: `yaw` about the up axis of the plane — positive
  turns left —, then `pitch` about the right axis of the camera — positive looks up.
- Under an `OrthographicProjection` a pose takes `x`, `y` and `zoom`. The distance is ignored, since
  it changes nothing an orthographic camera shows — one list of viewpoints serves both kinds of
  projection —, and a `look` other than 0 is refused. An orthographic camera shows no look at all:
  a look the rig kept from before an orthographic projection was assigned to `stage.projection` is
  left off it.

The promise of `moveTo()` resolves on arrival, and also when the move ends otherwise — `rig.cancel()`,
which leaves the camera where it stands, a `jump()`, a `moveTo()` that overtakes it and starts where
it stands, `rig.dispose()`. It never rejects, so an input gate that awaits it needs no `try`. A
resize during the move re-frames both its ends.

#### Looking around

`rig.look({yaw, pitch})` sets the look of the current viewpoint: at once while the camera stands, as
the new end of the move while it moves, which bends to it. The pitch stops at `pitchLimit`, 85° up or
down unless the options of the rig name another. The next viewpoint brings its own look — the `look`
of its pose, straight ahead without one —, so a drag-look starts again from there:

```ts check
import {CameraRig, Display, ParallaxProjection, Stage2D, StageRenderer} from '@spearwolf/twopoint5d';

const canvas = document.querySelector('canvas')!;
const display = new Display(canvas);
const stage = new Stage2D(new ParallaxProjection('xy|bottom-left', {fit: 'contain', width: 640, height: 360}));
const rig = new CameraRig(stage, {pitchLimit: Math.PI / 4});
display.onRenderFrame(({deltaTime}) => rig.step(deltaTime));
new StageRenderer(display).add(stage);

let yaw = 0;
let pitch = 0;

canvas.addEventListener('pointermove', (event) => {
  if (event.buttons !== 1) return;
  yaw -= event.movementX * 0.005;
  pitch = Math.max(-Math.PI / 4, Math.min(Math.PI / 4, pitch - event.movementY * 0.005));
  rig.look({yaw, pitch});
});

canvas.addEventListener('dblclick', () => {
  // a new viewpoint, straight ahead: the drag starts from 0 again
  yaw = 0;
  pitch = 0;
  void rig.moveTo({position: [0, 0]}, 0.6);
});

await display.start();
```

#### Lifting the picture over a dialog

On a phone held sideways, a dialog over the lower half of the screen covers what the camera looks at.
`rig.reframe({lift})` moves the picture up by a share of its height, through the view offset of the
camera, without turning it; `rig.reframe({})` takes the lift back. With `seconds` the lift blends on
a clock of its own, eased as the rig eases its moves, and a running move keeps running:

```ts
dialog.addEventListener('open', () => rig.reframe({lift: 0.25}, 0.3));
dialog.addEventListener('close', () => rig.reframe({}, 0.3));
```

The lift is a framing, not a viewpoint: a `jump()` or a `moveTo()` keeps it.

#### Switching projections

A projection is a target as well. `rig.moveTo(projection, seconds)` moves the camera to the rest of
that projection — the placement it gives a camera for the container of the stage — and assigns it
to `stage.projection` on arrival. The picture does not jump there: the camera already stands where
the new projection places it. `rig.jump(projection)` assigns it at once; `cancel()` on the way
leaves the stage with the projection it had. A projection that is the one of another stage as well
keeps that stage's view: the rig places the projections of the library on a copy for the container
of its own stage, and assigns the projection itself on arrival. A projection of a class of your own
it fits to its container itself — take one that no other stage uses.

```ts
// a closer framing of the same plane, as a move
await rig.moveTo(new ParallaxProjection('xy|bottom-left', {fit: 'contain', width: 320, height: 180}), 0.6);
```

#### Perspective into orthographic

A move to a projection of the other kind — an `OrthographicProjection` from a `ParallaxProjection`,
or back — is a lens change. The rig runs it as a dolly zoom: the projection plane keeps its size on
the screen while the camera backs off and its field of view narrows, so the depth of the scene
flattens out until nothing of the parallax is left. There the rig swaps its `PerspectiveCamera` for
its `OrthographicCamera`, and the stage announces the swap through `OnStageAfterCameraChanged`. The
way back swaps first and backs in. A level that turns from a diorama into its map, and back:

```ts check
import {CameraRig, Display, OrthographicProjection, ParallaxProjection, Stage2D, StageRenderer} from '@spearwolf/twopoint5d';

const display = new Display(document.querySelector('canvas')!);
const diorama = new ParallaxProjection('xy|bottom-left', {fit: 'contain', width: 640, height: 360});
const map = new OrthographicProjection('xy|bottom-left', {fit: 'contain', width: 640, height: 360});
const stage = new Stage2D(diorama);
const rig = new CameraRig(stage);
display.onRenderFrame(({deltaTime}) => rig.step(deltaTime));
new StageRenderer(display).add(stage);

await display.start();
// the materials of the scene for an orthographic camera too, so the swap builds no shader
await rig.precompile(display.renderer!);

let flat = false;
document.querySelector('#map')!.addEventListener('click', async () => {
  flat = !flat;
  // the scenery reaches 120 units in front of and behind the plane
  await rig.moveTo(flat ? map : diorama, 1.2, {depth: 120});
  // arrived: stage.projection is the map, or the diorama again
});
```

- The rig swaps where the parallax across `depth` units in front of and behind the plane stays below
  half a pixel of the container, so the swap frame looks like the frame before it. `depth` defaults
  to the visible height of the plane — a bounding box of the scene says little, since sprites are
  placed in the shader. Name the depth of your scenery where it is deeper or flatter than that.
- The camera backs off to at most 1000 times the visible height: further away, the precision of the
  view matrix shows. A scene so deep that this cap comes first swaps with a step above half a pixel.
  The move does not fail — the step just shows. With the default `depth` the cap comes first on a
  container whose larger side passes about 1000 units: a container 1920 wide swaps with a step of
  about one pixel, 0.96 of one. Name a flatter `depth` where that shows.
- The plane that keeps its size is the projection plane. A projection without one — a
  `CameraProjection`, or one of your own — needs `{focus}`, the distance from the camera to the
  plane that is to keep its size; without it a lens change is refused with an `Error`.
- During the change `rig.camera` is a `PerspectiveCamera`, also on the way out of an orthographic
  projection and where an easing that overshoots reaches 1 before the move does; at the end it is
  the camera of the kind the new projection builds. The kind swaps once.
- A `look()` while the move runs into an orthographic projection is refused, as under one.

**No hitch on the swap.** three.js builds the materials of a scene for each kind of camera, so the
first frame after a swap may build shaders. `rig.precompile(renderer)` compiles the scene with the
camera of the other kind ahead — for the current target of the renderer, as `renderTo()` draws into
it, and for the scene pass of its
`postProcess`, which it builds as its first draw would. That camera shows the view at the
projection plane; without a plane — a `CameraProjection` — at the `focus` of the last `moveTo()`
that named one, and otherwise at the middle of the objects of the scene that three.js culls by its
frustum, so that those are compiled too. The kind the stage draws with now is the job
of its first draw, or of [`StageDirector#precompile()`](#no-hitch-on-the-first-transition) with the
stage in `layers`. It takes a `WebGPURenderer` under either backend and rejects a `WebGLRenderer`,
and anything else that is no `WebGPURenderer`, with a `TypeError`.
Calls on one renderer run one after the other, of one rig or of several, each with its own result,
so the rigs of a director can precompile with `Promise.all()`. `StageDirector#precompile()` does not
share that queue: await it before or after the compiles of the rigs, not alongside them.

A `postProcess` that reads depth sees the depth of either kind of camera: a perspective one stores it
non-linearly, an orthographic one linearly. Linearize it for the kind of `stage.camera`, or rebuild
the post-process when `OnStageAfterCameraChanged` announces the swap.

#### A 3D scene through the cameras of a `.glb`

The cameras a `.glb` brings are viewpoints authored in Blender: a `CameraProjection` looks through
the first one, and a move to a `CameraProjection` of the next one carries the camera through the
scene to it. Under a `CameraProjection` the frame of the rig is the world, and the rest is the shot
of the source. An animation of the asset that moves a camera moves the picture with it.

```ts check
import {CameraProjection, CameraRig, Display, Stage2D, StageRenderer} from '@spearwolf/twopoint5d';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {AnimationMixer, type OrthographicCamera, type PerspectiveCamera} from 'three/webgpu';

const canvas = document.querySelector('canvas')!;
const display = new Display(canvas);

const gltf = await new GLTFLoader().loadAsync('/assets/rooms.glb');
const cameras = gltf.cameras as (PerspectiveCamera | OrthographicCamera)[];
// one projection per viewpoint, each fitted as the stage shows it
const viewpoints = cameras.map((camera) => new CameraProjection(camera, {fit: 'cover'}));

const stage = new Stage2D(viewpoints[0]);
stage.scene.add(gltf.scene);
const rig = new CameraRig(stage);
new StageRenderer(display).add(stage);

const mixer = new AnimationMixer(gltf.scene);
for (const clip of gltf.animations) mixer.clipAction(clip).play();

display.onRenderFrame(({deltaTime}) => {
  mixer.update(deltaTime);
  rig.step(deltaTime);
});

let room = 0;
canvas.addEventListener('click', async () => {
  room = (room + 1) % viewpoints.length;
  // on arrival the stage looks through the camera of the next room
  await rig.moveTo(viewpoints[room]!, 1.2);
});

await display.start();
```

- The scene of the asset goes into the stage, so the cameras sit in its graph; the projection reads
  their world pose, the nodes above them included.
- A move between two perspective cameras blends position, orientation and field of view. Between a
  perspective and an orthographic camera it is a lens change, which needs `{focus}` here — the
  distance to the plane that is to keep its size —, since a `CameraProjection` has no plane.
- A pose under a `CameraProjection` is given in world axes, relative to the source:
  `{position: [x, y]}` moves the camera along the world's x and y from where the source stands.
- An `Object3D` as the target lies in the middle of the picture, also under a source that looks
  down at a slant: `offset` moves the camera along its own right and up axes, and a distance counts
  from the plane through the world origin that faces the camera.
- A move to the camera itself, `rig.moveTo(cameras[room]!, 1.2)`, goes to the same picture but keeps
  the projection of the stage and locks on to the camera — see
  [a camera animated in Blender](#a-camera-animated-in-blender).

#### A camera animated in Blender

A camera itself is a target as well. `rig.moveTo(camera, seconds)` carries the camera of the stage
to its world pose and its lens — fitted into the container as a `CameraProjection` with the default
fit, `'contain'`, fits it —, and on arrival the rig **locks on**: it reads the camera in every frame
and follows it. A camera an `AnimationMixer` moves, a fly-through made in Blender, is followed
frame by frame, its field of view or zoom included where the animation changes it.

```ts check
import {CameraRig, Display, ParallaxProjection, Stage2D, StageRenderer} from '@spearwolf/twopoint5d';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {AnimationMixer, type PerspectiveCamera} from 'three/webgpu';

const canvas = document.querySelector('canvas')!;
const display = new Display(canvas);
const stage = new Stage2D(new ParallaxProjection('xy|bottom-left', {fit: 'contain', width: 640, height: 360}));
const rig = new CameraRig(stage);
new StageRenderer(display).add(stage);

const gltf = await new GLTFLoader().loadAsync('/assets/fly-through.glb');
stage.scene.add(gltf.scene);
const flyCamera = gltf.cameras[0] as PerspectiveCamera;
const mixer = new AnimationMixer(gltf.scene);
const flight = mixer.clipAction(gltf.animations[0]!);

display.onRenderFrame(({deltaTime}) => {
  // the animation first: the step reads the camera where the mixer has just put it
  mixer.update(deltaTime);
  rig.step(deltaTime);
});
await display.start();

document.querySelector('#fly')!.addEventListener('click', async () => {
  flight.reset().play();
  // glides from where the camera stands over to the animated one, then rides along with it
  await rig.moveTo(flyCamera, 0.8);
});

// a drag turns the view on top of the flight
canvas.addEventListener('pointermove', (event) => {
  if (event.buttons === 1) rig.look({yaw: (0.5 - event.offsetX / canvas.clientWidth) * 1.2, pitch: 0});
});

// back to the viewpoint of the stage: the next target lets go of the camera
document.querySelector('#leave')!.addEventListener('click', () => void rig.moveTo({}, 0.8));
```

- The move meets the camera where it is in each frame, so a camera that flies on during the move is
  caught up with, not chased to the place it started from.
- The projection of the stage stays: the rig follows the camera without assigning anything. A move
  to a `CameraProjection` of the camera instead makes it the projection of the stage on arrival —
  see [the cameras of a `.glb`](#a-3d-scene-through-the-cameras-of-a-glb).
- A `look()` lies on top of the followed camera and turns from its orientation; it holds until the
  next target, which brings its own look — the orientation of a camera, the `look` of a pose.
- A lock-on holds until the next `moveTo()`, a `jump()`, `cancel()` — which holds the camera where it
  stands — or `rig.dispose()`. `rig.jump(camera)` locks on at once.
- `rig.step()` answers `true` in the frames the camera moved or its lens changed, and `false` while
  it stands: as the frame step of a `FramePacer`, a camera the animation holds still costs no draw.
  `busy` is `true` while the last step moved the camera.
- A camera of the other kind — an orthographic one on a stage with a `ParallaxProjection` — makes the
  move a [lens change](#perspective-into-orthographic), which needs `{focus}`: a camera has no
  projection plane whose size could stay. `jump()` needs none.
- The camera is read with `updateWorldMatrix(true, false)` and never written; the scale of its
  parents is left out.

#### A page that scrolls through a scene

A track lays shots along a progress from 0 to 1, and `rig.lerp(t)` sets where the camera stands on
it. A page that scrolls through a scene hands it the scroll position: at the top the viewpoint of
the stage, through the middle of the page the flight made in Blender — its clip scrubbed by the
scroll, forward and back —, at the bottom a close look at the room behind the door. `smooth` turns
the ticks of a mouse wheel into a glide.

```ts check
import {CameraRig, type CameraTrackKey, Display, ParallaxProjection, Stage2D, StageRenderer} from '@spearwolf/twopoint5d';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {AnimationMixer, type PerspectiveCamera} from 'three/webgpu';

const display = new Display(document.querySelector('canvas')!);
const stage = new Stage2D(new ParallaxProjection('xy|bottom-left', {fit: 'contain', width: 640, height: 360}));
const rig = new CameraRig(stage);
new StageRenderer(display).add(stage);

const gltf = await new GLTFLoader().loadAsync('/assets/fly-through.glb');
stage.scene.add(gltf.scene);
const flyCamera = gltf.cameras[0] as PerspectiveCamera;
// the flight through the door: playing, and paused — the scroll sets its time, not the clock
const flight = new AnimationMixer(gltf.scene).clipAction(gltf.animations[0]!);
flight.play().paused = true;

const keys: CameraTrackKey[] = [
  // the top of the page: the viewpoint of the stage
  {at: 0, shot: {}},
  // from a third of the page to two thirds: the camera of the flight, its clip from start to end
  {at: 0.3, until: 0.7, shot: flyCamera, clip: flight, ease: 'ease-in-out'},
  // the bottom of the page: the room behind the door, looked at from close by
  {at: 1, shot: {position: [120, 40, 180], look: {yaw: 0.3, pitch: -0.1}}, ease: 'ease-out'},
];
rig.track(keys);

const scrolled = () => window.scrollY / Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
rig.lerp(scrolled());
window.addEventListener('scroll', () => rig.lerp(scrolled(), {smooth: 0.15}), {passive: true});

display.onRenderFrame(({deltaTime}) => rig.step(deltaTime));
await display.start();
```

- Inside a key — from its `at` to its `until`, which defaults to `at` — the camera holds the shot of
  the key. Between two keys it blends from one to the other at the share of the stretch, eased by
  the `ease` of the key it arrives at (`'linear'` by default). Before the first key it holds the
  first, after the last the last. `rig.track(from, to)` is the track of two keys at 0 and 1.
- A key is any target: a pose, a camera, any other `Object3D` — its foot on the plane, at the
  distance and the zoom of the rest — or a projection, whose rest the camera shows without the rig
  assigning it. Every key is resolved in every frame, so a key on a camera that moves follows it.
  A projection that is the one of another stage keeps its view there, as under "Switching
  projections".
- `lerp(t)` clamps `t` to `[0, 1]`, and the next `step()` shows it. With `{smooth}` — a time constant
  in seconds — the shown progress approaches it, critically damped, and settles once it is closer
  than `1e-4`; a new `t` on the way keeps the speed of the glide. A `smooth` above 0 and below `1e-6`
  counts as `1e-6`. `busy` is `true` until it settled, and `rig.step()` answers `false` again from
  there, so a page that stopped scrolling costs no draw.
- The first `lerp()` after `track()` jumps, `{smooth}` or not: it sets the shown progress at once,
  and the next frame shows it, before any `step()` — so a track set up halfway down a page does not
  glide in from 0. `{smooth}` glides from there on, with every later `lerp()`. A track without any
  `lerp()` shows progress 0.
- `clip` belongs to a key whose shot is a camera: the progress from `at` to `until` maps onto
  `0 … clip.getClip().duration`, before the key onto the start of the clip, after it onto its end.
  The rig sets `clip.time` and calls `clip.getMixer().update(0)`, which applies the other actions of
  that mixer along with it, so one clip can scrub a whole scene. The rig neither plays nor stops the
  action: keep it playing and paused, as above. The update is three's, and at a time that is not a
  whole number of seconds it allocates a number for each keyframe track of the clip; the rig itself
  allocates nothing on its way.
- Each key brings its own look; a `look()` lies on top of the whole track until the next target —
  on its perspective shots: an orthographic key shows no look, and `look()` is refused while the
  track shows one.
- A stretch between a perspective and an orthographic key is a [lens
  change](#perspective-into-orthographic), with the projection plane as its focus. A track names no
  focus, so a key without a plane on one end of such a stretch — a camera, a projection or a stage
  without one — is refused.
- The track stays until the next `track()`, `jump()`, `moveTo()` or `rig.dispose()`. `track()` ends
  a running move, whose promise resolves, and lets go of a camera or an object the rig was locked on
  to; `cancel()` leaves a track alone. A `moveTo()` starts from the shot the track shows.

#### A flight across a transition

A `StageDirector` blends one stage into the next; `CameraRig.across(transition)` flies the camera
through that blend. A map turns into the city it marks: as the crossfade runs, the camera dives from
the map toward the marker of the city and comes out in the city's own world, at the viewpoint it
holds there. Both stages draw their own scene from one shared viewpoint, and the director blends
their pictures.

```ts check
import {
  CameraRig,
  crossfade,
  Display,
  OrthographicProjection,
  ParallaxProjection,
  Stage2D,
  StageDirector,
} from '@spearwolf/twopoint5d';
import {Object3D} from 'three/webgpu';

const display = new Display(document.querySelector('canvas')!);
const map = new Stage2D(new OrthographicProjection('xy|bottom-left', {fit: 'contain', width: 1600, height: 900}));
const city = new Stage2D(new ParallaxProjection('xy|bottom-left', {fit: 'contain', width: 640, height: 360}));
const mapRig = new CameraRig(map);
const cityRig = new CameraRig(city);

// the same place in two worlds: the marker of the city on the map, drawn at a fiftieth of the
// city's size, and the origin of the city in its own world
const cityMarker = new Object3D();
cityMarker.position.set(420, 180, 0);
cityMarker.scale.setScalar(1 / 50);
map.scene.add(cityMarker);
const cityOrigin = new Object3D();
city.scene.add(cityOrigin);

const director = new StageDirector(display);
director.show(map);
display.onRenderFrame(({deltaTime}) => {
  mapRig.step(deltaTime);
  cityRig.step(deltaTime);
});
await display.start();

export async function enterCity() {
  const transition = director.replace(map, city, {effect: crossfade(), duration: 1.2});
  const flight = CameraRig.across(transition, {
    to: {position: [0, 80, 700], look: {yaw: 0, pitch: -0.2}},
    anchors: [cityMarker, cityOrigin],
  });
  await flight.finished; // the city rig holds the viewpoint from here on
}
```

- There is one blended shot, in the world of `from`: from the shot the rig of `from` shows when the
  flight starts to the target of `to`, at the progress of the transition. The camera of `from` shows
  it; the camera of `to` shows it carried through the anchors into the world of `to`. At progress 0
  `from` shows its own picture unchanged, at 1 `to` stands exactly on its target.
- `to` is any target of `jump()`: a pose in the frame of the projection of `to`, a camera, an
  `Object3D`, or a projection, which the rig of `to` assigns to its stage once it takes over.
  Without `to` the flight ends on the shot the rig of `to` holds when it starts.
- `anchors` are two objects whose world frames are the same place, the first in the world of `from`,
  the second in the world of `to`; without them the two worlds share their coordinates. They are
  read in every frame, so an anchor may move. Their translation, rotation and scale carry the shot:
  a scale carries the position, near and far, the focus and the height of an orthographic view. The
  scale must be even on the three axes, and the anchors must not mirror each other. Anchors that
  come to stand without a scale between them, or mirrored, during the flight carry the shot as they
  stood in the last frame with a usable one, and the rig warns once; anchors that become uneven then
  count by the mean of their three axes.
- The progress is the transition's, eased once more by `easing` (`'linear'` by default: the
  transition's own easing alone), its answer clamped to `[0, 1]`. A lens change across the flight
  swaps the kind of the cameras at the ends of the transition alone. `reverse()` flies the camera
  back.
- A flight between a perspective and an orthographic side is a [lens
  change](#perspective-into-orthographic) on both rigs alike, with the projection plane of each side
  as its focus, or `focus` — a distance in the world of `from` — where a side has none.
- Each stage needs a rig of its own, stepped as before. `across()` ends a running `moveTo()` of
  either rig where it stands, and its promise resolves. A lock-on, a track and a damped `lerp()`
  stay, their clocks stopped. During the flight `look()` on either rig turns the shared view of both
  where it is a perspective one: a rig on an orthographic stage refuses a look, and an orthographic
  shot of the flight shows none. `jump()`, `moveTo()`, `track()` and `lerp()` are refused, and
  `cancel()` does nothing.
- The end follows the transition, noticed by its state in the frame of each stage — no frame draws
  in between —, and at once by a call to either rig after `complete()` or `cancel()`, a listener of
  `OnStageTransitionEnd` included. Finished, or cancelled with `to` in its slot (`cancel('end')`):
  the rig of `to` holds its target, the look of the flight added to the target's where the camera of
  `to` is a perspective one, and the rig of `from` goes back to the state it had, out of sight, so
  that a way back finds it as it was. The look carries over exactly where the anchors keep the up
  axis of one world on the other's and the sum stays within the `pitchLimit` of the rig of `to`,
  which clamps it as it takes over; otherwise the takeover shows a small step. Cancelled with
  `from` in its slot — `cancel()`, `reverse()` back to the start, a director disposed —: both rigs
  go back. A rig disposed during the flight ends it, and the other goes back. `flight.finished`
  resolves then, and never rejects. What a rig throws as it leaves — a listener of the stage of `to`
  as it takes a projection — comes out of the call or the frame that noticed the end, after both
  rigs have left; `busy` answers `false` once the transition is over and leaves the end to them, so
  it throws nothing. An end that no frame and no call notices — a transition after which no stage
  of the flight is drawn, a director disposed — comes through `transition.finished`, and what a
  rig throws there goes out as an unhandled rejection: there is no error event.
- A frozen layer shows a still picture, not the flight: the flight warns once, naming the stage.

A scroll drives picture and camera with one number. A manual transition takes its progress by hand,
and the flight follows it:

```ts check
import {
  CameraRig,
  crossfade,
  Display,
  OrthographicProjection,
  ParallaxProjection,
  Stage2D,
  StageDirector,
} from '@spearwolf/twopoint5d';

const display = new Display(document.querySelector('canvas')!);
const map = new Stage2D(new OrthographicProjection('xy|bottom-left', {fit: 'contain', width: 1600, height: 900}));
const city = new Stage2D(new ParallaxProjection('xy|bottom-left', {fit: 'contain', width: 640, height: 360}));
new CameraRig(map);
const cityRig = new CameraRig(city);
cityRig.jump({position: [0, 80, 700]});

const director = new StageDirector(display);
director.show(map);
await display.start();

const transition = director.replace(map, city, {effect: crossfade(), manual: true});
CameraRig.across(transition);

// the section of the page that scrolls from the map into the city
const section = document.querySelector('#into-the-city')!;
window.addEventListener(
  'scroll',
  () => {
    const {top, height} = section.getBoundingClientRect();
    transition.progress = -top / Math.max(1, height - window.innerHeight);
  },
  {passive: true},
);

// once the reader moves on, the city stays: the rig of the city holds the end of the flight
export const leaveSection = () => transition.complete();
```

A manual transition clamps its progress to `[0, 1]` and stays until `complete()` or `cancel()`;
scrolled back up, the flight flies back with it.

The lookbook demo *camera rig: into the map* flies from a survey sheet on an orthographic stage
through its marker into the diorama of the place it marks, on a perspective one, and back out
again: a lens change on both rigs, its anchors the marker on the sheet and the origin of the
diorama.

#### A camera that follows, with a rig

A rig writes its camera in every frame, so a write into `rig.camera` of your own lasts one frame,
and an assignment to `stage.camera` is kept until the rig goes. A camera that follows a player goes
through the rig: any `Object3D` is a target — the anchor your game moves its player by, a chest, a
door. `rig.moveTo(player, seconds)` moves the camera over the player and locks on to it; a pan to a
point of interest and back is two more calls.

```ts check
import {CameraRig, Display, OrthographicProjection, Stage2D, StageRenderer} from '@spearwolf/twopoint5d';
import {Object3D} from 'three/webgpu';

const display = new Display(document.querySelector('canvas')!);
const stage = new Stage2D(new OrthographicProjection('xy|bottom-left', {fit: 'cover', height: 360}));
const rig = new CameraRig(stage);
new StageRenderer(display).add(stage);

// the anchor the game moves its player by, and a point of interest
const player = new Object3D();
const chest = new Object3D();
chest.position.set(480, 120, 0);
stage.scene.add(player, chest);

display.onRenderFrame(({deltaTime}) => {
  player.position.x += 60 * deltaTime; // the game moves its player
  rig.step(deltaTime);
});
await display.start();

const follow = {offset: [0, 40], smooth: 0.2} as const;
// arrives over the player, 40 units above it, then follows, trailing by a fifth of a second
void rig.moveTo(player, 0.4, follow);

export async function showChest() {
  await rig.moveTo(chest, 0.6); // pans to the chest and holds there
  await new Promise((resolve) => setTimeout(resolve, 1500));
  await rig.moveTo(player, 0.6, follow); // back to where the player is now
}
```

- The camera follows where the object is, not how it turns: the world position of the object —
  its parents included —, carried into the frame of the projection. Under a plane that is its foot
  on the plane; without one — a `CameraProjection` — its foot on the plane through the world origin
  that faces the camera of the projection, so the object lies in the middle of the picture.
  Orientation and scale are left out.
- `offset` places the camera relative to the object on the axes of the plane, `[x, y]`, or
  `[x, y, distance]` with a distance from the plane, which an orthographic camera ignores; without a
  plane on the right and up axes of the camera of the projection, the distance from the plane that
  faces it. Without a distance the camera keeps the one it had.
- The look, the zoom and the lift stay as they are: an object brings no viewpoint of its own, and a
  drag-look works while following. After a track or a camera, and on the way to a projection, the
  zoom and the distance are those of the shot it shows, and the look goes back to the rest's,
  turned by `look()`: the orientation of a key or of the camera does not carry over.
- The move meets the object where it is in each frame, so the way back from the chest ends on the
  player, who kept walking — not on the place the player stood when the move began.
- Once locked on, the camera sticks to the object; with `smooth` — a time constant in seconds — it
  trails it, critically damped, without overshooting, and settles once it is closer than `1e-4`. A
  `smooth` above 0 and below `1e-6` counts as `1e-6`. `busy` is `true` while it trails, and
  `rig.step()` answers `false` again once it has settled on a player who stands still, so drawing on
  demand draws nothing then.
- The next `moveTo()`, a `jump()`, `cancel()` and `rig.dispose()` let go of the object.

A pose object you keep, rewritten and handed to `jump()` in every frame, is the other way, where
the camera follows something that is no `Object3D`. The rig reads the pose in the call and
allocates nothing:

```ts check
import {CameraRig, Display, OrthographicProjection, Stage2D, StageRenderer} from '@spearwolf/twopoint5d';

const display = new Display(document.querySelector('canvas')!);
const stage = new Stage2D(new OrthographicProjection('xy|bottom-left', {fit: 'cover', height: 360}));
const rig = new CameraRig(stage);
new StageRenderer(display).add(stage);

const player = {x: 0, y: 0};
const pose = {position: [0, 0] as [number, number]};

display.onRenderFrame(({deltaTime}) => {
  pose.position[0] = player.x;
  pose.position[1] = player.y;
  rig.jump(pose);
  rig.step(deltaTime);
});

await display.start();
```

A `jump()` ends a running move: a cutscene that pans away with `moveTo()` stops the `jump()` of
every frame until its promise resolves.

#### Before and after the rig

Two events let code of your own into the path of the camera:

```text
projection ──places──▶ base camera ──OnStageCameraPlaced──▶ rig composes ──▶ stage.camera ──OnStageUpdateFrame──▶ draw
```

- **Before the rig: `OnStageCameraPlaced`.** With a rig attached, the camera a listener receives is
  the base the rig composes over. A listener that tilts it — the rest at an angle in
  [Events](#events) — gives the rig a tilted rest, and every pose and move runs relative to it.
- **After the rig: `OnStageUpdateFrame`.** The rig writes the camera just before the stage emits
  it, so a listener sees the camera of this frame and may change it for this frame's draw. The rig
  never reads its camera back: the next frame starts from the state of the rig again, and nothing
  of such a change leaks into a move. In every frame the rig rewrites the position, the
  quaternion, `near`, `far`, the lens — `fov`, `aspect` and `zoom`, or the frustum and `zoom` —,
  the view offset and the matrices; a field it leaves alone — `filmOffset`, `filmGauge`, `focus`,
  `up` — keeps what a listener set, beyond the frame. A camera shake is one listener:

```ts check
import {on} from '@spearwolf/eventize';
import {
  CameraRig,
  Display,
  OnStageUpdateFrame,
  ParallaxProjection,
  Stage2D,
  type StageUpdateFrameProps,
  StageRenderer,
} from '@spearwolf/twopoint5d';

const display = new Display(document.querySelector('canvas')!);
const stage = new Stage2D(new ParallaxProjection('xy|bottom-left', {fit: 'contain', width: 640, height: 360}));
const rig = new CameraRig(stage);
display.onRenderFrame(({deltaTime}) => rig.step(deltaTime));
new StageRenderer(display).add(stage);

let shakeUntil = 0;
export const shake = (seconds: number) => {
  shakeUntil = display.now + seconds;
};

on(stage, OnStageUpdateFrame, ({now}: StageUpdateFrameProps) => {
  if (now >= shakeUntil) return;
  // for this frame alone: the rig writes its own camera again in the next one
  const strength = 4 * (shakeUntil - now);
  rig.camera.position.x += Math.sin(now * 91) * strength;
  rig.camera.position.y += Math.cos(now * 77) * strength;
});

await display.start();
```

#### Drawing on demand

`rig.step(deltaSeconds)` answers a `Motion`: `true` when the camera of the frame differs from the
one of the step before — during a move, a lift, the glide of a damped `lerp()`, after a `jump()`, a
`look()`, a `lerp()` or a resize, and in the frames a camera or an object the rig is locked on to,
or a key of its track, moved —, `false` while it stands. As a frame step of a `FramePacer` (see
"Drawing on demand" in [display](display.md#a-camera-that-moves)), a camera that stands costs no
draw:

```ts
frames.onFrame((frame) => rig.step(frame.deltaTime), stage);
```

The camera itself is written in the frame of the stage, just before `OnStageUpdateFrame`, so it does
not matter whether `step()` runs before or after the stage's `updateFrame()`. A stage that is not
drawn is not written to, and its next draw shows the state the clocks of the rig have reached.

#### Reference

| member | |
| --- | --- |
| `new CameraRig(stage, {pitchLimit?, easing?})` | attaches to a `Stage2D` with a projection; one rig per stage |
| `stage`, `camera` | the stage, and the camera it draws with: a `PerspectiveCamera` under a `ParallaxProjection` and during a lens change, an `OrthographicCamera` under an `OrthographicProjection`, the kind of the source under a `CameraProjection` |
| `busy` | `true` while a move runs, while the camera trails an object by `smooth`, while a damped `lerp()` has yet to settle, while a lock-on or a key of the track moved the camera in the last step, and during a flight whose transition is not over; it throws nothing |
| `jump(target)` | at once; ends a running move; locks on to a camera or an object |
| `moveTo(target, seconds, {easing?, offset?, smooth?, focus?, depth?})` | eased; a promise that resolves when the move ends, however it ends; locks on to a camera or an object on arrival; `offset` and `smooth` for an object, `focus` and `depth` for a lens change |
| `look({yaw, pitch})` | the look of the current viewpoint; the new end of a running move |
| `reframe({lift?}, seconds?)` | the lift, a share of the picture height; on a clock of its own |
| `cancel()` | ends a move or a lock-on where it stands; leaves a track alone; does nothing during a flight |
| `track(keys)`, `track(from, to)` | a track of keys `{at, shot, until?, clip?, ease?}`, starting at 0; ends a move and a lock-on |
| `lerp(t, {smooth?})` | the progress along the track, clamped to `[0, 1]`; shown by the next step, or approached in a glide — the first after `track()` always jumps |
| `step(deltaSeconds)` | advances the clocks; answers a `Motion`; assigns a projection on arrival |
| `precompile(renderer)` | compiles the scene, and the pass of its `postProcess`, with the camera of the other kind; calls on one renderer run one after the other |
| `dispose()`, `isDisposed` | detaches; the stage takes back its camera, a running move resolves; ends a flight, the other rig goes back |
| `CameraRig.across(transition, {to?, anchors?, easing?, focus?})` | a flight across a transition of a `StageDirector`, between the rigs of its two stages; answers `{transition, finished}` |

- A target is, in the order the rig asks: a camera — a `PerspectiveCamera` or an
  `OrthographicCamera` —, any other `Object3D`, a projection — a `CameraProjection` among them —,
  and a `CameraPose` for anything else. A camera that is also something else is a camera.
- Refused, with the call as the subject of the message: a stage that is not a `Stage2D`, has no
  projection, has a rig already or is disposed; a `pitchLimit` outside `(0, π/2]`; a camera that is
  neither a `PerspectiveCamera` nor an `OrthographicCamera`; a pose with a number that is not
  finite, a pose that is an array or whose keys name none of `position`, `look` and `zoom`, a `zoom`
  that is not above 0, a `look` under an orthographic projection or camera; `seconds` that is not a
  finite number of 0 or more; an `offset` that is not a tuple of 2 or 3 finite numbers; a `smooth`
  that is not a finite number of 0 or more; a `focus` or a `depth` that is not a finite number above
  0; a lens change without a `focus` where a projection or the camera of the target has no plane; a
  stage whose projection was taken away under the rig, where `moveTo()`, `track()` or
  `CameraRig.across()` needs it. `track()` refuses keys that are not a non-empty array, an `at` or
  an `until` that is not a finite number from 0 to 1, an `until` before its `at`, keys out of order,
  a `clip` that is not an `AnimationAction` or whose key has no camera as its shot, and a lens
  change between two keys where one of them has no plane; `lerp()` refuses a `t` that is not a
  finite number and a rig without a track. During a flight `jump()`, `moveTo()`, `track()` and
  `lerp()` are refused. `CameraRig.across()` refuses what is no `StageTransition`, a transition that
  is over or from or to nothing, a stage without a rig, a rig in a flight already, `anchors` that
  are not a pair of `Object3D`, scaled unevenly or mirrored, a `focus` that is not a finite number
  above 0, a target as `jump()` refuses it, and a lens change without a `focus` where a side has no
  plane; and it refuses the flight where the rig of `from` throws as it joins — the projection of
  its running move as the rig stops it —, and the rig of `to` goes back to its state.
- After `dispose()` every method but `dispose()` throws. A stage disposed under the rig stops its
  writes: `step()` answers `false`, and `rig.dispose()` still works. The stage stays yours: the rig
  never disposes it.
- Pixel-exact only at the rest — `zoom` 1, no `look`, no lift, the distance of the projection. A
  move away from it and back lands on the exact picture again.

### When the stage draws nothing

A `Stage2D` has no camera until the first `resize()` with a width and a height that are finite
numbers above `0`, for which the specs give a view with an area. Until then `renderTo()` draws
nothing, `asPassNode()` throws, and after 100 frames without a camera the stage warns once on the
console. Under a `StageRenderer` hosted by a running `Display` this resolves itself with the first
frame; a stage driven by hand needs its `resize()` — see
[driving the frame loop yourself](#driving-the-frame-loop-yourself).

A resize to a size without an area — a hidden canvas, a width of `0` — keeps the view and the
camera the stage had, and so do specs that give no view at all, such as `{fit: 'contain'}` without
a side.

## Several stages in one frame

### Layers

A `StageRenderer` draws its stages one after another into the same target. Its clear runs once,
before the first stage; between the stages nothing is cleared, so every stage draws over the ones
before it:

```ts
const root = new StageRenderer(display)
  .setClearColor(new Color('#000000')) // one clear, once per frame
  .add(background) // drawn first
  .add(world)
  .add(ui); // drawn last, on top
```

The stages share the depth buffer: a stage drawn later still loses against the depth of an
earlier one wherever its objects lie behind it. A `ClearStage` between two stages clears what you
name:

```ts
import {ClearStage} from '@spearwolf/twopoint5d';

root.add(world);
root.add(new ClearStage()); // the depth buffer: the UI lies on top of the world, whatever its depth
root.add(ui);
```

`new ClearStage({color, depth, stencil}, name)` — `depth` is `true` by default, `color` and
`stencil` `false`; the name is `'clear'` unless you give one. A `ClearStage` works without a
pipeline and under a [pipeline that samples one target](#a-pipeline-on-the-whole-picture); a
composing pipeline refuses it, since there every stage has a depth buffer of its own anyway.

### Render order

Without anything else, stages draw in the order they were added. `renderOrder` sorts them by
name — a comma-separated list, where `*` stands for every stage the list does not name:

```ts
root.renderOrder = 'background,world,*,ui';
```

A stage's name is `stage.name`; for a `Stage2D` it is the name of its scene, `'Stage2D'` by
default, for a `StageRenderer` `'StageRenderer'`, for a `ClearStage` `'clear'`. Give stages names
of their own when the order between them matters: stages that share a listed name draw together
at its position, in the order they were added, and `add()` and every write to `renderOrder` warn
about such a name on the console. A name, or `*`, listed twice counts at its first position. A
stage renamed after `add()` is sorted under its new name from the next frame on.

`root.stages` lists every stage in the order of `add()`, `root.orderedStages` in the order they
update and draw. A stage `renderOrder` places nowhere — the list names neither it nor `*` — is in
the first list and not in the second: it is resized, but neither updated nor drawn.
`root.hasStage(stage)` asks whether a stage is in.

Both lists hold read-only records, `{stage, width, height, pixelRatio}`: the stage and the size the
renderer last handed it — `root.stages.map((item) => item.stage)` gives the stages themselves.
`add()` and `remove()` are the only way in and out, and `resize()` alone writes the size.

### Nested renderers

A `StageRenderer` is a stage itself, so one renderer goes into another. The inner renderer has its
own stages, its own order, its own clear and its own pipeline, and they apply to its children
alone:

```ts
const root = new StageRenderer(display).setClearColor(new Color('#000'));

const hud = new StageRenderer(root); // the parent is the outer renderer
hud.add(hudBackground).add(hudOverlay);

root.add(world);
// hud is in root already, through its constructor
```

`new StageRenderer(root)`, `root.add(hud)` and `hud.parent = root` are the same move. A renderer
has one holder, a host such as a `Display` or a parent renderer: `add()` to another renderer, or
`attach(host)`, takes it out of the one it was in; `detach()` lets go of the holder. A renderer
takes neither itself nor a renderer that holds it — `add()` and `parent` throw there, before
anything has moved. When a listener hangs the outer renderer into the inner one while the inner one
joins, the `add()` of the listener succeeds, and the outer call is refused: its caller gets the
error. After a listener of the resize the inner renderer still has its previous holder, after one of
`OnRemoveFromParent` it has none.

A `StageRenderer` hands its size and the pixel ratio of its host on to every stage, nested
renderers included: `resize(width, height, pixelRatio)`. `root.width`, `root.height` and
`root.pixelRatio` read what the renderer carries — `resize()` is the one way to set them —, the
`width`, `height` and `pixelRatio` of an item of `root.stages` what that stage has taken. A stage
refuses the size when its `resize()` throws:

- in `add()`, the size comes first: a stage that refuses it is not added, and neither the
  renderer nor the previous holder of a child renderer has changed;
- in `resize()`, every stage is asked, also behind one that refuses. The renderer keeps the size
  it had, and so does its record of the refusing stage, so the next `resize()` with that size asks
  that stage again; the stages that took the size keep it;
- in `attach(host)` or `parent = host` on a `Display` that already has a size, the renderer joins
  first and takes the size after: a stage that refuses it makes the call throw once the renderer
  has joined; the renderer keeps the size it had, and the next resize of the display asks again.

A listener may call `resize()` of the renderer while its stages take a size: the later call counts,
every stage ends at its size, and so does a stage that is joining through `add()` at that moment —
unless a stage refuses the later size: the renderer then goes on with the one before. The stages up
to the one whose listener made the later call keep the later size, where they took it, until the next
`resize()`, as above; those behind end at the size of the older call.

What the stage itself keeps depends on where the throw comes from. A `Stage2D` whose projection
throws keeps its previous container, view and camera. A `Stage2D` whose projection took the size
and only a listener of `OnStageResize` or `OnStageAfterCameraChanged` threw keeps the new view and
camera — refused as far as the renderer is concerned, and still showing the new size.

## Clearing

| `clear` | `clearColor` | `clearAlpha` | the effect |
| --- | --- | --- | --- |
| `false`, the default | — | — | nothing clears the target; frames accumulate unless something else clears |
| `true` | a `Color` | `a` | clears to that color and alpha |
| `true` | `null` | `a` | clears to the renderer's current clear color with alpha `a` |

- `setClearColor(color, alpha = 1)` sets all three at once and turns `clear` on, also for a
  `null` color.
- An assignment of a `Color` to `clearColor` turns `clear` on as well; to turn it off, set
  `clear = false`.
- `clearColorBuffer`, `clearDepthBuffer` and `clearStencilBuffer`, all `true` by default, choose
  the buffers — the three arguments of `renderer.clear()`.
- `setClearColor(null, 0)` gives a transparent clear, for a canvas that lies over the page.

The own clear of a renderer is its only clear. While it draws its stages, `renderer.autoClear`
is `false`, whatever you set; the renderer restores it afterwards, as it restores the clear color
and alpha right after its clear.

The `stencil` of a `ClearStage` takes effect only on a display whose renderer has a stencil buffer
(`rendererOptions: {stencil: true}`), and only in a renderer without a pipeline whose stages draw
straight into the canvas or into an `outputRenderTarget` with a stencil buffer. The targets a
renderer builds for itself have none: neither the internal target of the whole-picture mode nor
the pass target a composing parent draws it into.

The targets a renderer builds for itself start every frame empty: the internal target of
[a pipeline on the whole picture](#a-pipeline-on-the-whole-picture) and the target of a
[nested renderer](#nested-pipelines-an-effect-per-layer) its parent composes are cleared to
transparent black, color and depth; an own `clear = true` then applies on top of that.

## Off-screen: `outputRenderTarget`

`outputRenderTarget` sends the picture of a renderer into a `RenderTarget` instead of the canvas
— for a screenshot, a minimap, a texture on a mesh of another stage:

```ts
import {RenderTarget} from 'three/webgpu';

const offscreen = new RenderTarget(1024, 768);
const minimap = new StageRenderer(display).add(stage);
minimap.outputRenderTarget = offscreen;

// every frame draws into `offscreen`, and the renderer restores the target it found afterwards:
// use `offscreen.texture` anywhere else
```

It works with a pipeline as well: the output of the pipeline goes into the target.

Without a pipeline the stages draw into the target linear in the working color space and without
tone mapping, as three.js draws into every `RenderTarget`. With a pipeline its output transform
applies — tone mapping and the encoding to `renderer.outputColorSpace` while
`pipeline.outputColorTransform` is `true` —, just as on the canvas. A renderer that sits under a
parent with a pipeline writes linear in both cases: the outermost pipeline applies the transform,
once.

## Post-processing

A `StageRenderer` takes a three.js `RenderPipeline` as `pipeline`. What the pipeline gets to work
on depends on what else is set:

| `pipeline` | `buildOutputNode` | what happens |
| --- | --- | --- |
| none | — | the stages draw straight into the canvas or `outputRenderTarget` |
| a `RenderPipeline` | none | **whole picture** — the stages draw into one internal target, and the pipeline works on that one picture |
| a `RenderPipeline` | a callback | **composed** — every stage is a pass node of its own, and the callback composes them into a TSL graph |
| a `RootRenderPipeline` | none, or a callback | **composed**, with the passes added up as the default composition |

Renderers with a pipeline each, nested under a composing parent, are **nested pipelines**: an
effect per layer, composed once at the top. Under a composing pipeline — the composed mode and
nested pipelines — every stage has to provide a pass node.

An effect that belongs to one stage needs no renderer of its own: a `Stage2D` takes it as
`postProcess` and draws with it wherever it is drawn — see
[an effect on one stage](#an-effect-on-one-stage).

| the effect is on | set as | reach for it when |
| --- | --- | --- |
| the whole picture | `pipeline` of the root renderer | one look for everything on the canvas |
| one stage | `postProcess` of the `Stage2D` | a layer of a `StageDirector` has a look of its own, or gets one for a while |
| a group of stages | `pipeline` of a nested renderer | several stages share one effect, composed at the top |

Two notes on the types in the examples. `Display.renderer` is `WebGPURenderer | undefined` —
`dispose()` takes it away — so a display that is up asserts it with `!`. And `buildOutputNode`
receives its passes as plain `Node`s: neither the `Node<'vec4'>` that `bloom()` asks for nor the
arithmetic operators TSL attaches at run time are visible to the static type, so a callback of
your own casts for both.

### A pipeline on the whole picture

The whole-picture mode needs no TSL at all: the stages draw into an internal target, and the
renderer sets `pipeline.outputNode` to a `texture()` node of it.

```ts
import {RenderPipeline} from 'three/webgpu';

const sr = new StageRenderer(display).setClearColor(new Color('#000')).add(stage);
sr.pipeline = new RenderPipeline(display.renderer!);
```

The pipeline writes to `outputRenderTarget` if one is set, to the canvas otherwise. The internal
target has the size of the renderer, the output buffer type of the WebGPU renderer and its
`samples`, and starts every frame cleared. The output node is built once for a pipeline; after
a change you make to the pipeline yourself, `invalidateOutputNode()` has it built again on the
next frame.

#### Sharing the internal target: `StageRenderTargetPool`

Each renderer in the whole-picture mode holds an internal target of its own. Several of them of the
same size — children with a pipeline each under a composing root, say — can share one through a
`StageRenderTargetPool` set as `internalTargetPool`:

```ts check
import {Display, OrthographicProjection, RootRenderPipeline, Stage2D, StageRenderer, StageRenderTargetPool} from '@spearwolf/twopoint5d';
import {RenderPipeline} from 'three/webgpu';

const display = new Display(document.getElementById('canvas')!);
const renderer = display.renderer!;

const root = new StageRenderer(display);
root.pipeline = new RootRenderPipeline(renderer);

// the children have the size of the root and draw one after another: one internal target serves all of them
const pool = new StageRenderTargetPool();

for (const name of ['back', 'front']) {
  const child = new StageRenderer(root).add(new Stage2D(new OrthographicProjection('xy|bottom-left')));
  child.name = name;
  child.pipeline = new RenderPipeline(renderer);
  child.internalTargetPool = pool;
}

// the pool is yours: dispose it once the renderers are done with it
```

A renderer borrows the target for its draw and gives it back once its pipeline has run — also
when a stage or the pipeline throws. Renderers that draw one after another share one target; a
renderer that draws while another one holds the target, such as a child inside a parent that is
in the whole-picture mode as well, gets a second one from the pool. The pool lends targets of
exactly the size asked for: give renderers of different sizes a pool each, or the pool resizes its
target at every switch between them and allocates new GPU memory each time. Without a pool nothing
changes.

Code of your own may borrow from the same pool on the same terms: `pool.acquire(width, height,
type, samples)` lends a target of exactly that many pixels, and every `acquire()` is paired with
one `pool.release(target)`. A `width` or `height` that is not a whole number of 1 or more, and a
`samples` that is not a whole number of 0 or more, is refused with a `RangeError` that names the
argument and the value, before the pool changes; `release()` throws for a target that is not on
loan from that pool.

### Composed: one pass per stage, `buildOutputNode`

For a real effect, `buildOutputNode(stagePasses)` receives the pass node of every stage, in the
render order, and returns the output node of the pipeline. The bloom over everything comes ready
made from `createBloomOutputNodeBuilder()`:

```ts
import {createBloomOutputNodeBuilder} from '@spearwolf/twopoint5d';
import {RenderPipeline} from 'three/webgpu';

const sr = new StageRenderer(display).setClearColor(new Color('#000')).add(stage);
const pipeline = new RenderPipeline(display.renderer!);
const withBloom = createBloomOutputNodeBuilder({strength: 1.2, radius: 0.6});
sr.pipeline = pipeline;
sr.buildOutputNode = withBloom;

// teardown: the renderer lets go first, then the builder and the pipeline go
sr.dispose();
withBloom.dispose();
pipeline.dispose();
```

`createBloomOutputNodeBuilder({strength = 1, radius = 0, threshold = 0})` adds the passes up and
lays the bloom of the sum on top. The options go to three's `bloom()` unchanged and are read once.
Give every renderer a builder of its own: a builder shared by two renderers releases the bloom of
one whenever the other rebuilds.

What the passes are:

- a `Stage2D` gives `pass(scene, camera)`, one node for the life of the stage: a new scene or
  camera goes into that node, and the composition stays. With a
  [`postProcess`](#an-effect-on-one-stage) it gives the node of that post-process instead;
- a nested `StageRenderer` gives a `texture()` node of a target of its own, which the parent
  clears and draws the child into before its pipeline runs.

Every pass clears to transparent black, whatever clear color the renderer of the display has: a
stage covers only what it draws, and the clear color shows behind none of them. For a color behind
all stages, set `scene.background` of the lowest one, or show them through a
[`StageDirector`](#stage-transitions), which composes its layers over its own `setClearColor()`.

`buildOutputNode` runs again on the next frame after a stage was added or removed, after a change
of `renderOrder`, after a stage was renamed while `renderOrder` lists names, after a new
`pipeline` or `buildOutputNode`, after a new `postProcess` of a `Stage2D`, after a stage of your
own handed a new node following its `OnStageAfterCameraChanged`, `OnStageAfterSceneChanged` or
`OnStageAfterPostProcessChanged`, and after `invalidateOutputNode()`.
While the renderer has no size, or a `Stage2D` it composes has no camera yet, it draws nothing.
Without any stage it draws its own clear and calls neither the callback nor the pipeline.

#### A builder of your own

Neither the renderer nor three's `RenderPipeline` releases an output node a rebuild replaces. An
effect node that owns render targets — `bloom()` does — is the callback's to release: the one of
the previous call once the new one stands, the last one when you are done.

A rebuild that answers the node the pipeline holds already leaves `pipeline.outputNode` and
`pipeline.needsUpdate` alone, since three.js builds its shader again for every `needsUpdate`. A
callback that keeps its node and changes the graph behind it sets `pipeline.needsUpdate = true`
itself.

```ts
import {bloom} from 'three/examples/jsm/tsl/display/BloomNode.js';
import type {Node} from 'three/webgpu';

const sr = new StageRenderer(display).setClearColor(new Color('#000')).add(stage);
const pipeline = new RenderPipeline(display.renderer!);
sr.pipeline = pipeline;

let lastGlow: {dispose(): void} | undefined;
sr.buildOutputNode = ([scenePass]) => {
  // `sr` was given exactly one stage above, so the pass list has its first entry,
  // and `.add()` lives on the ShaderNodeProxy rather than on `Node`
  const pass = scenePass as Node<'vec4'> & {add(other: Node): Node};
  const glow = bloom(pass, 1.2, 0.6);
  lastGlow?.dispose();
  lastGlow = glow;
  return pass.add(glow);
};

// teardown: the renderer lets go first, then the glow of the last call and the pipeline go
sr.dispose();
lastGlow?.dispose();
pipeline.dispose();
```

#### Adding up layers: `RootRenderPipeline`

When all you want is every stage on top of the other, a `RootRenderPipeline` instead of a
`RenderPipeline` composes them additively — `p0.add(p1).add(p2)…` — without a callback:

```ts
import {RootRenderPipeline} from '@spearwolf/twopoint5d';

root.pipeline = new RootRenderPipeline(display.renderer!);
```

A `buildOutputNode` you set still wins over the additive default; the composition itself is
`RootRenderPipeline.buildOutputNode(passes)`, for a callback of your own to build on. What is added
up is the stages alone, without a clear color — for a color behind them, see
[what the passes are](#composed-one-pass-per-stage-buildoutputnode).

### An effect on one stage

A `Stage2D` takes a post-process of its own as `postProcess`: a function from the scene pass of
the stage to the picture the stage draws. The look is then a property of the stage, and whatever
holds the stage — a `StageDirector`, a transition, a mask, a composing renderer — gets the
processed picture without knowing of it.

#### A layer with a look of its own

```ts check
import {Display, iris, OrthographicProjection, Stage2D, StageDirector, type StagePostProcess} from '@spearwolf/twopoint5d';
import {bloom} from 'three/examples/jsm/tsl/display/BloomNode.js';
import {max, min, vec4} from 'three/tsl';

const display = new Display(document.getElementById('canvas')!);
const director = new StageDirector(display);

const glowing: StagePostProcess = {
  build: ({pass, onDispose}) => {
    const glow = bloom(pass, 1.2, 0.6);
    // what the build made on the GPU: the stage releases it when it lets go of the node
    onDispose(() => glow.dispose());
    // the glow adds to the color and spreads past what the layer draws: its brightest channel, up
    // to 1, is the coverage where it is brighter than the alpha of the layer, so the halo shows there
    const coverage = max(pass.a, min(max(glow.r, max(glow.g, glow.b)), 1));
    return vec4(pass.rgb.add(glow.rgb), coverage);
  },
};

const title = new Stage2D(new OrthographicProjection('xy|bottom-left'));
const level = new Stage2D(new OrthographicProjection('xy|bottom-left'));
level.postProcess = glowing;

director.show(title);
// the transition mixes the glowing picture of the level
director.replace(title, level, {effect: iris(), duration: 1});
```

`build()` gets the scene pass of the stage and answers the node the stage draws instead: a color
with premultiplied alpha, as the pass gives it. Any TSL node will do — a swizzle, a color grade,
one of the effect nodes of three.js. Where the stage draws nothing the alpha is 0, and the output
turns a color of alpha 0 into black: an effect that reaches past what the stage draws, as a glow
does, brings a coverage of its own there.

#### Glow only where it says so

`createEmissiveBloom()` is a ready-made post-process for a stage whose sprites glow by
`Emissive` and `EmissiveMap` (see "Glow: emissive sprites with bloom" in [sprites](sprites.md)), or
whose meshes glow by the `emissive` of their material: it blooms the `emissive` output of the stage
and nothing else, and adds the glow to the color of the stage. Its alpha is the alpha of the stage
or, where the glow is brighter, the brightest channel of the glow up to 1, as in the recipe above:
the halo shows where the stage draws nothing.

```ts
level.postProcess = createEmissiveBloom({strength: 1.2, radius: 0.5});
```

- `strength` is a finite number, default `1`; `radius` is in `[0, 1]`, default `0`. Both are
  checked when the function is called, and options that are no object are refused with a
  `TypeError`. The object it answers is a description like every post-process: one serves several
  stages.
- A mesh of your own emits by its material: the `emissiveNode` of a node material,
  `emissive × emissiveIntensity` and the `emissiveMap` of a lit one such as `MeshStandardMaterial`
  — three's TSL property `emissive`, which the output takes as its default. three adds that
  emission to the mesh's color as well, so the mesh shows its emission in its color and blooms by
  it.
- What a fragment emits not at all — a sprite without `Emissive`, a material that sets no
  emission — emits nothing, with its coverage, so that it hides a glow behind it as it hides its
  color.
- Whoever wants glow and something else writes the same MRT by hand, see [more than the color:
  MRT](#more-than-the-color-mrt).

#### A blur behind a menu

A post-process comes and goes with an assignment. The game below a pause menu blurs while the
menu is up:

```ts
import {gaussianBlur} from 'three/examples/jsm/tsl/display/GaussianBlurNode.js';

const blurred: StagePostProcess = {
  build: ({pass, onDispose}) => {
    const blur = gaussianBlur(pass, null, 4);
    onDispose(() => blur.dispose());
    return blur;
  },
};

game.postProcess = blurred;
director.push(menu, {effect: fade(), duration: 0.3, below: 'freeze'});

// the menu closes
director.pop({effect: fade(), duration: 0.3}).finished.then(() => {
  game.postProcess = undefined;
});
```

The assignment lets go of what the previous post-process built, and the next draw builds the new
one — a shader build, so a look that comes back often is better kept on a stage of its own. A
frozen layer of a director draws once more with its new post-process, without an update: the game
below the menu stands still and blurs all the same.

#### One look on several stages

A `StagePostProcess` is a description. It keeps nothing of a build, so one object serves every
stage it is assigned to, and each stage gets nodes of its own:

```ts
hall.postProcess = glowing;
cellar.postProcess = glowing;
```

#### More than the color: MRT

The pass `build()` gets is made for that build alone, so it is free to configure — an MRT with
the normals for an outline, say. Nothing of it stays on the stage once the post-process goes.

```ts
import {mrt, normalView, output} from 'three/tsl';

const inked: StagePostProcess = {
  build: ({pass}) => {
    pass.setMRT(mrt({output, normal: normalView}));
    const color = pass.getTextureNode('output');
    const normal = pass.getTextureNode('normal');
    return inkEdges(color, normal); // a TSL function of your own
  },
};
```

**The output `emissive`.** The sprites of a kind with `Emissive` write their emission to the
output named `emissive`, and every other material its `emissive` through the default of that
output; the name is part of the API. A post-process of your own that wants glow and something else
sets an MRT with the same name, gives it the default and the blending below, and reads it with
`pass.getTextureNode('emissive')`:

```ts check
import type {StagePostProcess} from '@spearwolf/twopoint5d';
import {bloom} from 'three/examples/jsm/tsl/display/BloomNode.js';
import {emissive, max, min, mrt, normalView, output, vec4} from 'three/tsl';
import {BlendMode, MaterialBlending, type Node} from 'three/webgpu';

declare function inkEdges(color: Node, normal: Node): Node<'vec4'>; // a TSL function of your own

const inkedAndGlowing: StagePostProcess = {
  build: ({pass, onDispose}) => {
    // the default of `emissive` is the emissive of the material — zero where it sets none — with the
    // coverage of the fragment: without the alpha, a fragment that writes no emission would not hide
    // the glow behind it
    const outputs = mrt({output, normal: normalView, emissive: vec4(emissive, output.a)});
    // the emission is written straight: it blends as the color of each material does
    outputs.setBlendMode('emissive', new BlendMode(MaterialBlending));
    pass.setMRT(outputs);
    const inked = inkEdges(pass.getTextureNode('output'), pass.getTextureNode('normal'));
    const glow = bloom(pass.getTextureNode('emissive'), 1, 0.5, 0);
    onDispose(() => glow.dispose());
    // the coverage of the glow where it is brighter than the stage, so the halo shows where the stage
    // draws nothing
    const coverage = max(pass.a, min(max(glow.r, max(glow.g, glow.b)), 1));
    return vec4(inked.rgb.add(glow.rgb), coverage);
  },
};
```

#### Where it draws

| the stage is | supported |
| --- | --- |
| a layer of a `StageDirector`, or the stage of a `StageMask` | yes |
| a stage of a composing renderer — a `RootRenderPipeline`, a `buildOutputNode` | yes |
| the only stage of a renderer without a pipeline, or with a pipeline on the whole picture | yes; its picture replaces the clear of the renderer |
| one of several stages of such a renderer | no — see [one writer per canvas](#one-writer-per-canvas) |

The stage draws through a pipeline of its own wherever a renderer calls its `renderTo()`, and that
pipeline clears its target and covers every pixel of it. A layer of a director has a target to
itself; beside other stages in a renderer without a pipeline, or in the internal target of the
whole-picture mode, what they drew is lost, and the renderer warns once. Compose the stages with
a `RootRenderPipeline`, or make them layers of a `StageDirector`.

The lookbook demo *stage post-process: the etching* runs a director with a post-processed room
below a caption without one, and an iris between two rooms that share one look.

#### Reference

- **`build(input)`** runs once per assignment, before the first draw that needs the node; a stage
  that is never drawn builds nothing. `input.stage` is the stage, `input.pass` its scene pass —
  a `PassNode` of three.js —, `input.onDispose(release)` registers a release.
- **Scene and camera.** A new `scene` or `camera` of the stage goes into the pass; nothing is
  built again. A `build()` that reads the camera itself reads `input.stage.camera` once: after a
  new camera, assign a new post-process.
- **Building again.** An assignment of the object the stage has already changes nothing. For new
  options, assign a new object.
- **The picture.** Where the scene draws nothing, the picture is transparent: the pass clears to
  transparent black. An effect that answers an alpha of 1 everywhere — the `bloom()` of three.js
  does — makes the stage opaque; answer the alpha of the pass, or, for an effect that spreads past
  what the stage draws, the larger of it and a coverage of the effect's own, as the first recipe does.
- **Color.** Into a render target the stage writes linear, as it does without a post-process; on
  the canvas its pipeline applies the tone mapping and the output color space of the renderer.
  Either way the transform applies once.
- **Resolution.** The pass has the size of the drawing buffer, as every pass of a pipeline has —
  also on the stage of a [mask at a share of the resolution](#a-mask-at-a-share-of-the-resolution),
  where only the target of the mask shrinks; `pass.setResolutionScale()` in `build()` brings the
  pass down with it.
- **`precompile()`** of a director builds the post-process of every stage in its `layers` — see
  [no hitch on the first transition](#no-hitch-on-the-first-transition).
- **Errors.** A `build()` that throws, or answers no node, leaves the stage without a node; the
  error comes out of the draw, and the next draw asks again. A `build()` that assigns
  `postProcess` or disposes the stage is refused the same way. A `postProcess` that is neither
  `undefined` nor an object with a `build()` method is refused with a `TypeError`.
- **`OnStageAfterPostProcessChanged`** goes out after every assignment of another value, with the
  stage and the post-process it replaced.

### Nested pipelines: an effect per layer

Nested pipelines put the pieces together: a child renderer with a pipeline of its own renders its layer
with its effect into a texture, and the parent composes that texture with the other layers in its
own pipeline.

```ts
const root = new StageRenderer(display).setClearColor(new Color('#000'));

// the world with a bloom of its own
const worldRenderer = new StageRenderer(root).add(worldStage);
const worldBloom = createBloomOutputNodeBuilder({strength: 1.5, radius: 0.5});
worldRenderer.pipeline = new RenderPipeline(display.renderer!);
worldRenderer.buildOutputNode = worldBloom;

// the UI without
root.add(uiStage);

// the root adds up every child and makes the one draw to the canvas
root.pipeline = new RootRenderPipeline(display.renderer!);
```

The child's pipeline writes linear: while the root draws its children, `renderer.toneMapping` is
`NoToneMapping` and `renderer.outputColorSpace` the working color space, restored before its own
pipeline runs. Tone mapping and the output encoding apply once, in the outermost pipeline. The same
holds for a child with a pipeline under a renderer in the whole-picture mode. The lookbook demo
*stage nested pipelines* runs this setup.

### One writer per canvas

A `RenderPipeline` expects to make the last draw to its target. A `pipeline.render()` and a plain
`renderer.render(scene, camera)` on the same canvas in one frame do not go together — one of the
two is lost, under WebGPU and under WebGL 2 alike. Two patterns are stable:

1. **One pipeline at the top.** Post-processing beside plain stages on one canvas: the outermost
   renderer gets the pipeline and composes every child — the composed mode, or nested pipelines.
   The outer pipeline makes the one draw to the canvas.
2. **No mixed writers.** A root without a pipeline whose children write to the canvas, some through
   a pipeline and some plain, is not supported. A renderer without a pipeline that draws such a
   child beside other stages warns once on the console. A `Stage2D` with a
   [`postProcess`](#an-effect-on-one-stage) is such a writer wherever a renderer draws it into a
   target it shares with other stages — without a pipeline, and in the whole-picture mode — and
   gets a warning of its own.

### What a pipeline costs

Every render target of a pipeline — a pass per stage, the half and smaller targets of a bloom —
has the size of the drawing buffer, so the resolution of the display counts for all of them; see
[display: pipelines](display.md#pipelines). A renderer leaves its own clear of the canvas out
where the draw of the pipeline covers it anyway, since on the canvas that clear would cost a
full-screen draw of its own.

## Stage transitions

A game is rarely one stage: a title menu turns into a level, a pause menu lies over the frozen
level, the level goes back to the title through black. A `StageDirector` holds a **stack of
layers** and changes it through **transitions** — each with an effect, a duration and an easing.

### From the menu into the game

```ts check
import {Display, OrthographicProjection, Stage2D, StageDirector, StageRenderer, dissolve} from '@spearwolf/twopoint5d';
import {Color} from 'three/webgpu';

const display = new Display(document.querySelector('canvas')!);
const view = {width: 640, height: 360, fit: 'contain'} as const;

const stars = new Stage2D(new OrthographicProjection('xy|bottom-left', view));
const title = new Stage2D(new OrthographicProjection('xy|bottom-left', view));
// a level of two stages, the world and its HUD — one layer for the director
const level = new StageRenderer()
  .add(new Stage2D(new OrthographicProjection('xy|bottom-left', view)))
  .add(new Stage2D(new OrthographicProjection('xy|bottom-left', view)));

// the director is the renderer of the display: it composes the stack in one pipeline
const director = new StageDirector(display).setClearColor(new Color('#05060d'));
director.setStack([stars, title]); // bottom to top

// made once and reused: the director keeps one graph per effect
const effect = dissolve({scale: 4});

window.addEventListener('keydown', async (event) => {
  if (event.code !== 'Enter' || !director.has(title)) return;
  // only the slot of the title changes: the stars below stay as they are
  const transition = director.replace(title, level, {effect, duration: 0.8, easing: 'ease-in-out'});
  await transition.finished; // the stack is [stars, level]
});

await display.start();
```

The stars sit in the bottom slot from the first frame to the last; every transition runs above
them. The level is a `StageRenderer` of its own, so it may carry a pipeline of its own — a bloom
of the world alone, a palette effect —, and the director composes its output like any other layer.
A bloom keeps the alpha of the layer only when its builder keeps it:
`createBloomOutputNodeBuilder()` adds the glow of `bloom()`, whose alpha is 1 everywhere, to the
alpha of the layer as well, and the level hides the stars below it. A builder of your own adds the
glow to the color alone — see [pitfalls](#pitfalls).

### The buttons of a menu

The buttons of the title are sprites, their labels frames of one `DynamicAtlas`: one canvas, one
texture and one draw call for every button, a label drawn anew in place when the focus moves. The
keys move the focus, and the pointer finds its button through a `SpritePicker`, pixel-exact,
whatever the fit of the view.

```ts check
import {on} from '@spearwolf/eventize';
import {
  type Display,
  DynamicAtlas,
  FeatureSprites,
  OnStageUpdateFrame,
  SpritePicker,
  type Stage2D,
  TexturedSpriteKind,
} from '@spearwolf/twopoint5d';

declare const display: Display; // started: its renderer exists
declare const title: Stage2D; // an OrthographicProjection, 'contain' 640 × 360 around the origin, y up
declare const choose: (choice: string) => void; // e.g. director.replace(title, level, {effect, duration: 0.8})

const choices = ['Start', 'Options', 'Quit'];
const labels = new DynamicAtlas({width: 512, height: 256, padding: 2});
const draw = (text: string, focused: boolean) => (ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, w: number, h: number) => {
  ctx.fillStyle = focused ? '#ffd23f' : '#2a2f45';
  ctx.fillRect(0, 0, w, h);
  ctx.font = 'bold 28px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = focused ? '#111' : '#fff';
  ctx.fillText(text, w / 2, h - 14);
};

const buttons = new FeatureSprites(TexturedSpriteKind, {capacity: choices.length, textures: {colorMap: labels.texture}, transparent: true});
title.scene.add(buttons);
const sprites = choices.map((text, i) => {
  const sprite = buttons.createSprite()!;
  sprite.setFrame(labels.add(text, draw(text, i === 0), {width: 200, height: 48}));
  sprite.setSize(200, 48);
  sprite.setPosition(0, 64 - i * 64);
  return sprite;
});

let focus = 0;
const setFocus = (next: number) => {
  if (next === focus) return;
  labels.redraw(choices[focus]!, draw(choices[focus]!, false)); // in place: no sprite is written to
  labels.redraw(choices[next]!, draw(choices[next]!, true));
  focus = next;
};

window.addEventListener('keydown', (event) => {
  if (event.code === 'ArrowDown') setFocus((focus + 1) % choices.length);
  if (event.code === 'ArrowUp') setFocus((focus + choices.length - 1) % choices.length);
  if (event.code === 'Enter') choose(choices[focus]!);
});

// the button under the pointer, asked of the gpu: no hit test against positions and sizes
const picker = new SpritePicker(display.renderer!);
const canvas = display.renderer!.domElement;
const buttonAt = async (event: PointerEvent) => {
  const pointer = {x: (event.offsetX / canvas.clientWidth) * 2 - 1, y: 1 - (event.offsetY / canvas.clientHeight) * 2};
  const hit = await picker.pick(title.camera!, pointer, [buttons]);
  return hit === undefined ? -1 : sprites.indexOf(hit.sprite);
};
canvas.addEventListener('pointermove', async (event) => {
  const i = await buttonAt(event);
  if (i >= 0) setFocus(i);
});
canvas.addEventListener('pointerdown', async (event) => {
  const i = await buttonAt(event);
  if (i >= 0) choose(choices[i]!);
});

on(title, OnStageUpdateFrame, () => {
  buttons.update();
  labels.upload(display.renderer!); // the changed cells alone, before the draw
});
```

- **One atlas, not a canvas per label.** A `CanvasTexture` per button is a texture and a draw call
  per button, and a redraw uploads the whole canvas; `labels.upload()` copies the changed cells.
- **The pointer** goes to the picker in normalized device coordinates of the canvas, which the
  camera's view fills under every fit: no `contain` fit worked out again. A sprite hidden by
  `Visible` or faded to 0 is never picked.
- **Text in a pixel font** instead of a canvas font: `writeText()` of a `BitmapFont` into sprites
  (`docs/text.md`), or a label set in it once and drawn into a frame of the atlas.
- **HTML over the canvas** is the other way, as good for a menu of a few buttons: the director
  fades the stages behind it, and the browser brings focus, keys and screen readers.
- **Fullscreen** is `display.fullscreen` (`docs/display.md`): `toggle()` in the click handler, and
  `display.onFullscreenChange()` keeps a button in step when Escape ends it.

### A pause menu over the frozen game

```ts
// made once, reused by every pause: one effect object, one shape, one shader
const menuFade = fade();
const toBlack = dipToColor({color: new Color('#000')});

// the level keeps its last picture under the menu: neither updated nor drawn
director.push(pauseMenu, {effect: menuFade, duration: 0.2, below: 'freeze'});

// back to the game, which runs on from the frame it stopped at
director.pop({effect: menuFade, duration: 0.2});

// or back to the title, through black
director.hide(pauseMenu);
director.replace(level, title, {effect: toBlack, duration: 1});
```

### A loading screen that follows the loader

```ts
const transition = director.replace(loadingScreen, level, {effect: lumaMask({mask}), manual: true});
loader.onProgress = (fraction) => (transition.progress = fraction);
loader.onDone = () => transition.complete();
```

With `manual: true` the director does not advance the transition: the caller writes `progress`,
clamped to `[0, 1]`, and ends it with `complete()` or `cancel()`. `duration` and `easing` do not
apply, and `reverse()` does nothing.

### No hitch on the first transition

The first time the stack takes a shape — the title dissolving into the level, the pause menu
fading in over it — the director builds a shader for it, in the frame the player pressed Start.
Name the shapes ahead and they compile at start, while the title runs:

```ts
const dissolveIn = dissolve({scale: 4});
const fadeIn = fade();

await director.precompile(
  display.renderer!,
  [
    ['layer', 'layer'], // the stars below the title
    ['layer', dissolveIn], // the stars below the title dissolving into the level
    ['layer', 'layer', fadeIn], // the pause menu fading in over the frozen level
  ],
  // drawn once off screen: their sprites and the bloom of the level build now
  {layers: [level, pauseMenu]},
);
```

A shape lists the slots of the stack bottom to top: `'layer'` for a slot that shows a layer, the
effect for a slot in a transition — the same effect object the transition will take, since the
director tells shapes apart by their effect objects —, and `{effect?, mask}` for a slot with a
[mask](#no-hitch-precompile-with-masks). A shape the director holds is skipped — once its compile is
through, when another `precompile()` still compiles it —, a shape whose compile failed is built and
compiled again by the next call, and what `precompile()` compiles stays until the director is
disposed, until it draws or precompiles with another renderer, or until a
[mask](#no-hitch-precompile-with-masks) its effect names is disposed. A transition without an `effect`
cannot be named ahead: give it an effect of its own to compile it ahead.

`precompile()` takes a `WebGPURenderer`, under either backend; a `WebGLRenderer`, and anything else
that is no `WebGPURenderer`, rejects the promise with a `TypeError`. A render pipeline that draws
without going through `renderer.render()` compiles nothing: the call rejects with an `Error` that
says so, and the next call builds that shape again; one that draws more than once — a pipeline of
several passes — compiles every draw, and the call waits for all of them. A director disposed while
the call runs ends the work there, and the promise resolves — also when a compile it waits for fails
after the dispose.

The shapes cover the composition of the director. A layer builds its own materials and pipelines,
and a `Stage2D` its `postProcess`, on its first draw; the stages in `layers` draw once, off screen,
as the director draws a layer, and their first frame in the stack builds nothing. That draw is no
frame of the stage: it sends no `OnStageUpdateFrame`, so sprites that wait for that event for their
first `update()` draw no instance there, and their material builds all the same. A stage that is not
in the stack yet takes the size of the director for that draw, so call `precompile()` once the
display runs, and outside of a frame.

### One scene into another, as a whole

A transition changes one slot. To fade the whole picture of one scene — stars, level and HUD —
into the whole picture of another, give each scene a director of its own and let an outer
director change between them:

```ts
const game = new StageDirector().setStack([stars, level, hud]);
const gameOver = new StageDirector().setStack([backdrop, scoreBoard]);

const screen = new StageDirector(display).setStack([game]);
const sceneChange = dissolve();
screen.replace(game, gameOver, {effect: sceneChange, duration: 1.2});
```

The outer director sees each inner one as one layer with one picture, so the effect runs over the
composed scene, not slot by slot.

An inner director draws into a target of the outer one, not onto the canvas, and its
`precompile()` compiles for that place once it is a layer. For a scene that waits for its turn,
say so ahead:

```ts
await gameOver.precompile(display.renderer!, [['layer', 'layer']], {nested: true});
await screen.precompile(display.renderer!, [[sceneChange]], {layers: [gameOver]});
```

### The stack and its slots

The stack is a list of **slots**, bottom to top. A slot shows one layer, or a transition between
two sources — a layer and a layer, a layer and nothing, nothing and a layer. The director composes
the slots bottom to top with premultiplied alpha, over its own clear color: a layer that clears
itself to an opaque color hides everything below it, a layer that clears nothing lets the slots
below show through wherever it draws nothing.

| method | the stack before → after | what transitions |
| --- | --- | --- |
| `show(stage, opts?)` | `[a]` → `[a, stage]`, or at `opts.at` | `stage` from nothing |
| `hide(stage, opts?)` | `[a, stage]` → `[a]` | `stage` into nothing |
| `replace(from, to, opts?)` | `[a, from]` → `[a, to]` | `from` into `to`, in the slot of `from` |
| `push(stage, opts?)` | `[a]` → `[a, stage]` | as `show()`; `opts.below` decides what `a` does under it |
| `pop(opts?)` | `[a, b]` → `[a]` | the top layer into nothing; the layer below runs again |
| `setStack(stages)` | anything → `stages` | nothing: an instant cut; running transitions end as cancelled, and every [mask](#masks-on-a-slot) is dropped |

- A change that is not `manual` and whose `duration` is 0 lands at once, with an `effect` or
  without — without one that is the default duration, with one it takes `duration: 0`. The stack
  changes in the call, the next frame draws it, and a `delay` does not apply.
- `director.stack` is the stack as it stands once every running transition has ended;
  `director.transitions` lists the transitions that run, `director.has(stage)` asks for one stage.
- `add(stage)` shows a stage on top at once — `new StageRenderer(director)` and
  `child.parent = director` do the same —, `remove(stage)` takes it out at once, wherever it is.
- A method refuses, with an error that names the call and the stage and before anything has
  changed: `show()` or `push()` of a stage in the stack, `hide()` or `replace()` of a stage that is
  not in it, `replace()` to a stage in the stack, `pop()` of an empty stack, a disposed stage, a
  `ClearStage`, the director itself or a renderer that holds it, and options it cannot take — a
  negative `duration` or `delay`, an easing it does not know, an `at` outside the stack.
- A change of a slot that is in a transition finishes that transition first: its end state lands
  and its events go out. So does a transition that takes a stage out of the stack, when `show()`,
  `push()` or `replace()` brings that stage back, and a transition in the slot below a `push()`
  with `below: 'freeze'` — one that ends with nothing takes its slot out, and the transition in the
  slot below that finishes as well, until a slot with a layer lies below the new one.
- `pipeline`, `buildOutputNode` and `renderOrder` are the director's own; a write to any of them
  throws until the director is disposed. The director draws only its clear while the stack is empty.

### Layers

A layer is any stage. A `StageRenderer` is the layer itself: its stages, its clear, its order and
its pipeline apply as under every composing parent, and it may be a `StageDirector` too. Any other
stage — a `Stage2D`, with or without a [`postProcess`](#an-effect-on-one-stage), a stage of your
own — goes into a `StageRenderer` the director builds for it and disposes when the stage leaves
the stack. Every layer draws into a target of its own that the
director clears to transparent black every frame.

A layer leaves the director's stages as it leaves the stack and joins them again, at the size of
the director, when it comes back; a layer that leaves releases the GPU memory of its target.

### Run and freeze

Every layer in a slot updates and draws every frame, unless it is **frozen**: then it is neither
updated nor drawn, and the composition samples the last picture it drew. Freezing costs nothing —
no draw, no copy. A frozen layer whose size changes draws once at the new size, without an update;
so does a frozen `Stage2D` that gets a new [`postProcess`](#an-effect-on-one-stage), and every
frozen layer when the director draws with a renderer other than the one it drew or precompiled
with last.

| where | option | `'run'` | `'freeze'` |
| --- | --- | --- | --- |
| under a `push()` | `below` | the default: the layer below plays on | it stops until the pushed slot goes |
| the layer a transition leaves | `outgoing` | the default | its last picture goes |
| the layer a transition brings | `incoming` | the default | its first picture comes; it runs from the end on |

`push()` with `below: 'freeze'` freezes the layer that stays below the new slot: a pause menu
pushed back while its `pop()` still fades it out comes back over a frozen level. The layer runs
again as `pop()` begins — unless a transition with `outgoing: 'freeze'` is taking it away: its last
picture goes, whatever the `pop()` does. `hide()`, `remove()` and `setStack()` let it run once the pushed slot has
left the stack — `hide()` at the end of its transition. When `reverse()` or `cancel()` takes the
`pop()` back, the pushed slot stays, and the layer below it stands still again once that transition
has ended — unless you have set it by hand in the meantime.

`director.freeze(stage)` and `director.run(stage)` set it by hand; `director.isFrozen(stage)` asks.
A state set by hand is yours: the end of a transition with the layer as a source, and the `pop()`
or `setStack()` that ends a `push()` with `below: 'freeze'`, leave it as it is.

A director that [draws on demand](#a-director-that-draws-on-demand) draws the frame of a freeze and of a `run()`
by itself, and a frame step registered with a frozen layer asks for no frames.

### The transition

Every method but `setStack()` answers a `StageTransition`, the instant ones included:

| member | |
| --- | --- |
| `from`, `to` | the stages, `undefined` for nothing |
| `effect`, `duration`, `delay`, `manual` | as handed in, or their defaults — the shared `crossfade()`, the default `duration` |
| `state` | `'pending'` until its first frame, `'running'`, then `'finished'` or `'cancelled'` |
| `elapsed`, `progress` | seconds since its start; the eased progress, `0`…`1` — writable while `manual`, see below |
| `finished` | resolves with the transition once it ended, also when it was cancelled; it never rejects |
| `complete()` | ends it now, with `to` in the slot |
| `cancel(jumpTo?)` | ends it now as cancelled: `'start'`, the default, leaves `from`, `'end'` leaves `to` |
| `reverse()` | runs it back from where it is, a second call forward again; back at the start it ends as cancelled |

- `reverse()` before the first frame ends the transition as cancelled at once, with `from` in its
  slot; on a `manual` transition and on one that has ended it does nothing.
- A write to `progress` is clamped to `[0, 1]`, and the next draw of the director shows it. On a
  transition that is not `manual` it throws, `NaN` or a value that is no number throws a
  `RangeError`, and a write to a manual transition that has ended does nothing.
- A call that changes nothing — after `dispose()`, while `setStack()` or `dispose()` end the
  running transitions, or once a listener disposed the director — answers a cancelled transition
  with the shared `crossfade()`, a `duration` and a `delay` of 0 and `manual: false`, whatever the
  call was handed.

The options of every change:

| option | default | |
| --- | --- | --- |
| `effect` | one shared `crossfade()` | |
| `duration` | `0.5` with an `effect`, `0` without | seconds |
| `easing` | `'ease-in-out'` | `'linear'`, `'ease-in'`, `'ease-out'`, `'ease-in-out'` — cubic — or a function of your own; its answer is clamped to `[0, 1]`, one that is no number counts as 0 |
| `delay` | `0` | seconds before it starts |
| `manual` | `false` | |
| `outgoing`, `incoming` | `'run'` | see [run and freeze](#run-and-freeze) |
| `at` | the top | `show()` and `push()`: the position in the stack |
| `mask` | none | `show()` and `push()`: the [mask](#masks-on-a-slot) of the new slot, from its first frame on |
| `below` | `'run'` | `push()` |

**Time.** A transition runs on the `updateFrame()` of the director, by its `deltaTime`: a paused
display pauses it, a slowed one slows it. The frame after the call is its first one, at progress
0 — a transition started in a click handler has drawn its first picture in the frame after the
click —, and the frame in which `elapsed` reaches `duration` shows `to` alone. A `deltaTime` that is
no finite number above 0 — the `NaN` of the first frame of a loop of your own — counts as no time.
The answer of the easing is clamped to `[0, 1]`: a curve that overshoots stops at the ends, and an
answer that is no number — `NaN`, `undefined` — counts as 0, so `progress` and the effect never run
past `from` or `to`. A named easing costs no allocation per frame; a function of your own is called
once per frame.

**Events.** `OnStageTransitionStart` goes out on the director in the first frame of a transition,
after its delay; `OnStageTransitionEnd` in the frame or the call that ends it. Both carry
`{director, transition}`; a change without a transition emits both at once. A listener that throws
keeps neither the other listeners, the layers nor the change of the stack from happening; its
error comes out of the call afterwards. A layer whose `updateFrame()` throws in that frame does not
drop the errors of these listeners: its own comes first, theirs after it, as an `AggregateError`.

A listener may change the stack — chain the next transition from the end of the last one, say. The
call that ended the transition goes on with the stack as the listener left it. `show()`, `hide()`
and `replace()` refuse with an error, and give back what they held, when the listener took their
stage out of its slot or put it into the stack. While `setStack()` or `dispose()` end the running
transitions, a change a listener asks for answers a cancelled `StageTransition` and changes
nothing — its arguments are checked all the same, and an invalid one is refused as anywhere —;
`remove()` still takes a stage out. A call whose listener disposes the director — one of
an end, or one of `OnStageAdded` or `OnAddToParent` as a stage joins — changes nothing more: it
answers a cancelled `StageTransition`, and `setStack()` and `setMask()` answer the director.

The same holds for a listener of `OnStageAdded`, `OnStageRemoved`, `OnAddToParent` and
`OnRemoveFromParent`, which run while a stage joins the director or leaves it: `add()`, `remove()`
and the `dispose()` of a stage change the stack there as anywhere, as if they came right after the
join. A stage that is taken out while it joins, from a listener of its resize as well, does not get
in — `show()`, `replace()` and `push()` answer a cancelled `StageTransition`, `setStack()` goes on
without it —, and a transition whose effect loses a mask stage that way is a cancelled one as well.
Of a `remove()` and an `add()` of the stage that is joining the last one counts; `show()` refuses it
with an error.

### Effects

| effect | options | what it does |
| --- | --- | --- |
| `crossfade()` | — | a mix of the two |
| `fade()` | — | `crossfade()` under the name that reads right for a layer that comes from or goes into nothing |
| `dipToColor({color})` | black | `from` into the color, the color into `to` |
| `wipe({direction, softness})` | `'left'`, `0.02` | a moving edge with `to` behind it; `'left'` starts at the right side; an angle in radians, counter-clockwise from the right, for any other |
| `slide({direction, mode})` | `'left'`, `'push'` | `'push'`: both move; `'cover'`: `to` moves in over `from`; `'reveal'`: `from` moves off `to` |
| `iris({center, softness})` | the middle, `0.02` | a circle opens on `to`; `center` in uv from the top left |
| `dissolve({scale, softness})` | `1`, `0.05` | a noise per cell of `scale` pixels decides when it switches; at `1` a pixel dissolve |
| `lumaMask({mask, softness, invert})` | —, `0.05`, `false` | the luminance of a gray texture says when each pixel switches, dark ones first; the mask covers the picture as a texture covers a mesh and stays yours |
| `pixelate({maxBlockSize})` | `32` | both sampled at blocks that grow to the middle and shrink again |
| `matte({mask, mode, softness})` | —, `'coverage'`, `0.05` | a [stage that lives](#a-transition-through-a-living-matte) decides how much of `to` shows: its coverage is the share of `to`, or the point at which each pixel switches |

Every effect works in both directions and with nothing on either side: `fade()` from nothing is an
opacity fade, `wipe()` from nothing a reveal. An effect is a description — its options are read
when you make it —, so one effect serves every director and every transition at once. Make it once
and reuse it: the director keeps one graph per shape of its stack, and a second transition with
the same effect object in the same slot swaps textures instead of building a shader. A new effect
object, even with the same options, builds a shader on its first use. A transition without an
`effect` takes the one `crossfade()` the director shares among all of them.

The director keeps the shapes `precompile()` compiled and the 16 it drew last; an older one builds
again on its next visit. Drawn or precompiled with another renderer, it builds all of them again
for that one.

### An effect of your own

An effect is one function from two sources and a progress to a premultiplied color, in TSL. It
answers `from` at progress 0 and `to` at progress 1, and anything between:

```ts check
import type {StageTransitionEffect} from '@spearwolf/twopoint5d';
import {float, mix, sin, vec2} from 'three/tsl';

export const wobble = (amplitude = 0.03): StageTransitionEffect => ({
  name: 'wobble',
  build: ({from, to, progress, uv}) => {
    const strength = sin(progress.mul(Math.PI)).mul(amplitude);
    const shifted = uv.add(vec2(sin(uv.y.mul(40)).mul(strength), float(0)));
    return mix(from.sample(shifted), to.sample(shifted), progress);
  },
});
```

`build({from, to, progress, uv, resolution, mask})` gets the sources as `sample(uv)` — transparent
black outside `[0, 1]` —, the eased progress as a float node, the uv of the pixel with its origin
at the top left of the picture, the size of the picture in pixels of the drawing buffer, and
`mask()`, which reads a mask the effect names — see [an effect that reads a
mask](#an-effect-that-reads-a-mask). An effect whose nodes own GPU memory releases it in an
optional `dispose(node)`, which the director calls whenever it lets go of a shape: in its own
`dispose()`, when the shape falls out of the ones it keeps, and when it draws or precompiles with
another renderer. A `dispose()` that throws holds up none of the others; its error comes out of the
call afterwards.

### Without a director

`createTransitionNode(effect, from, to, progress?)` builds the node of an effect for a
`buildOutputNode` of your own. A source is a `TextureNode` — what a nested `StageRenderer` hands
in —, the `PassNode` of a `Stage2D`, or `null` for nothing. Without a `progress` node it makes a
float uniform at 0 and answers it with the node:

```ts
const {node, progress} = createTransitionNode(crossfade(), null, null);
sr.buildOutputNode = ([a, b]) => createTransitionNode(crossfade(), a, b, progress).node;
// the caller drives progress.value
```

### What a transition costs

Every layer in the stack has a target the size of the drawing buffer, as a nested renderer does
(see [what a pipeline costs](#what-a-pipeline-costs)). A frozen layer keeps its target and draws
nothing. A transition costs its two sources — both draw while it runs, unless one is frozen — and
no draw of its own: it is a part of the one quad of the director's pipeline.

A shape the stack has not had before builds a shader on its first frame; every later visit to it
swaps textures and builds nothing. [`precompile()`](#no-hitch-on-the-first-transition) moves that
build to the start. The director keeps the shapes `precompile()` compiled and the 16 it drew last;
an older one builds again on its next visit, and a draw or a `precompile()` with another renderer
builds them all again. The shape of an effect that names a mask goes with the `dispose()` of that
mask, precompiled or not. A transition without an `effect` takes the shared crossfade, so that all of
them share one shape.

### A director that draws on demand

A director draws every frame of its host, also the ten thousandth frame of a title screen on which
nothing moves. With `drawing: 'on-demand'` it draws a frame only when the picture changed, and the
canvas keeps the picture of the frame before:

```ts check
import {Display, OrthographicProjection, Stage2D, StageDirector} from '@spearwolf/twopoint5d';

const display = new Display(document.querySelector('canvas')!);
const title = new Stage2D(new OrthographicProjection('xy|bottom-left'));
const level = new Stage2D(new OrthographicProjection('xy|bottom-left'));
level.name = 'level';

const director = new StageDirector(display, {drawing: 'on-demand'});
director.show(title);

// the torches of the level answer as a frame step: 30 frames a second once the level is in the
// stack, and nothing while the title stands alone
director.frames.onFrame(() => 'steady', level);

window.addEventListener('keydown', (event) => {
  if (event.code !== 'Enter' || !director.has(title)) return;
  director.replace(title, level, {duration: 0.8}); // every frame of the fade draws
});

await display.start();
```

The layers update in every frame, as in continuous mode; only the draw waits for a reason. The director knows
these by itself:

| what changes | draws |
| --- | --- |
| the stack: `show()`, `hide()`, `replace()`, `push()`, `pop()`, `setStack()`, `add()`, `remove()` | the next frame |
| a running transition | every frame of it, the one it ends in included |
| `setMask()` and every change of a mask | the next frame |
| `freeze()`, `run()`, and the freezes of `push()` and of a transition | the next frame |
| `setClearColor()`, a new `clear`, `clearColor`, `clearAlpha`, `clearColorBuffer`, `clearDepthBuffer`, `clearStencilBuffer` or `outputRenderTarget` of the director | the next frame |
| a new `clear`, `clearColor`, `clearAlpha`, `clearColorBuffer`, `clearDepthBuffer`, `clearStencilBuffer`, `pipeline`, `buildOutputNode`, `renderOrder` or `outputRenderTarget` of a `StageRenderer` among the layers, and its `invalidateOutputNode()` | the next frame |
| a `resize()` to another size | the next frame |
| a new camera, scene or `postProcess` of a stage, and the placement of a `CameraProjection` | the next frame |
| any of the above inside a `StageRenderer` that is a layer | the next frame: the renderer passes it up to the director; a running transition of a `StageDirector` in there draws every frame |
| the restart of the host after a pause, a new renderer | that frame |
| a texture the library loads — `TextureStore`, `TextureResource`, `TextureFactory#load()` and `loadAsync()` | the frame after it arrived |
| `display.renderFrame()` of your own, for a screenshot | that frame |
| a frame step that answers `true` or `'steady'`, `frames.invalidate()`, `frames.report()`, a `frames.hold()` | that frame, or the next |

What no row names is yours: a mesh you add, move or hide, a material, a uniform such as `time`, a
model your own loader brought, a clear color changed in place. Register a frame step for what moves
over several frames, call `director.frames.invalidate()` for a single change — from a listener of
`OnStageUpdateFrame` as well, which runs before the director asks, so the frame draws at once.

Every director owns its pacer, `director.frames`, in `'continuous'` mode as well; a step registered
with a stage counts only while that stage is in the stack and not frozen. A director that draws on
demand needs a host — a `Display` or [one of your own](#a-host-of-your-own) — and refuses a parent
`StageRenderer`: in the constructor, through `parent =` and `attach()`, in the `add()` of the
parent and as a layer of another director, since the parent would draw it every frame. A director that draws continuously
under a parent renderer runs no frame steps; register them on the director at the top.

[Drawing on demand](display.md#drawing-on-demand) in the guide of the display has the recipes —
frame steps, an animation that never ends, `hold()` —, the pitfalls, and the verify mode that warns
when a skipped frame changed a layer.

## Stage masks

A mask says how much of a picture shows: where it covers 1, the picture stays as it is, where it
covers 0, nothing is left of it, and in between it fades. A `StageMask` makes a stage the mask. The
stage draws as any stage does — sprites, meshes, a `Canvas2DStage` — and the coverage is read from
its picture, so a fog of war is a stage that draws soft white blobs around the player and around
every torch.

A `StageDirector` puts a mask on a **slot** of its stack: the slot shows its layer only where the
mask stage draws. The mask costs a texture fetch and a multiplication in the one quad of the
director, no pass target for the masked layer and no extra full-screen draw — and one mask serves
as many slots as you like.

### A fog of war over a level

The level is a layer. The fog is a second stage that draws a soft white blob around the player and
around every torch, and nothing else. The level, masked by the fog, shows inside the blobs; outside
of them the director's own clear color shows — the dark of the unexplored.

```ts check
import {on} from '@spearwolf/eventize';
import {
  Display,
  OnStageUpdateFrame,
  OrthographicProjection,
  Stage2D,
  StageDirector,
  StageMask,
} from '@spearwolf/twopoint5d';
import {CanvasTexture, Color, Mesh, MeshBasicMaterial, PlaneGeometry} from 'three/webgpu';

const display = new Display(document.querySelector('canvas')!);
const view = {width: 640, height: 360, fit: 'contain'} as const;

const level = new Stage2D(new OrthographicProjection('xy|bottom-left', view));
// ... the sprites and tiles of the level go into level.scene

// white in the middle, transparent at the rim: a soft blob of coverage
const blobTexture = (() => {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const gradient = ctx.createRadialGradient(64, 64, 8, 64, 64, 64);
  gradient.addColorStop(0, 'rgba(255, 255, 255, 1)');
  gradient.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 128, 128);
  return new CanvasTexture(canvas);
})();

const blob = (radius: number) =>
  new Mesh(
    new PlaneGeometry(radius * 2, radius * 2),
    new MeshBasicMaterial({map: blobTexture, transparent: true}),
  );

// the fog stage clears nothing: it draws its blobs onto transparent black
const fogStage = new Stage2D(new OrthographicProjection('xy|bottom-left', view));
const aroundPlayer = blob(90);
fogStage.scene.add(aroundPlayer);

const player = {x: 320, y: 180};
on(fogStage, OnStageUpdateFrame, () => {
  aroundPlayer.position.set(player.x, player.y, 0);
});

const director = new StageDirector(display).setClearColor(new Color('#05060d'));
director.setStack([level]);
director.setMask(level, new StageMask(fogStage, {source: 'alpha'}));

await display.start();
```

The fog stage is never in the stack: the director draws it as the mask and updates it after the
layers, every frame. The coverage is the alpha of what the stage draws, so a mesh or a sprite with
a soft edge gives a soft edge of the light. `director.setMask(level, undefined)` shows the whole
level again, and a layer that comes below the level — `director.show(stars, {at: 0})` — shows
through the dark where the fog covers 0 instead of the clear color.

### A rift into a second world

Two layers and one mask cross a world into another: the world lies in the bottom slot, the rift in
the slot above it, and the mask belongs to the slot of the rift. Where the mask is 0 the world
shows, where it is 1 the rift, between them a mix of both.

```ts check
import {on} from '@spearwolf/eventize';
import {
  Display,
  OnStageUpdateFrame,
  OrthographicProjection,
  Stage2D,
  StageDirector,
  StageMask,
} from '@spearwolf/twopoint5d';
import {CircleGeometry, Mesh, MeshBasicMaterial} from 'three/webgpu';

const display = new Display(document.querySelector('canvas')!);
const view = {width: 640, height: 360, fit: 'contain'} as const;

const world = new Stage2D(new OrthographicProjection('xy|bottom-left', view));
// ... the first world goes into world.scene
const rift = new Stage2D(new OrthographicProjection('xy|bottom-left', view));
// ... the second world goes into rift.scene

// the opening of the rift: a white disc on transparent black that grows
const riftStage = new Stage2D(new OrthographicProjection('xy|bottom-left', view));
const opening = new Mesh(new CircleGeometry(1, 48), new MeshBasicMaterial({transparent: true}));
opening.position.set(320, 180, 0);
riftStage.scene.add(opening);

let radius = 1;
on(riftStage, OnStageUpdateFrame, ({deltaTime}) => {
  radius = Math.min(radius + deltaTime * 120, 260);
  opening.scale.setScalar(radius);
});

const director = new StageDirector(display);
director.setStack([world, rift]);
director.setMask(rift, new StageMask(riftStage));

await display.start();
```

The world is not hidden by anything: it runs under the rift, and the rift runs inside the disc.
With `invert: true` on the mask of the rift the picture turns around: the rift shows everywhere but
inside the disc, where the world below shows. To cut a hole into the world itself, for a layer
below it to show through, put a second `StageMask` on the same stage with `invert: true` on the
slot of the world.

### One mask on two slots

A mask lies on as many slots as you like. Its stage draws once per frame, and every masked slot
samples the same picture — a torch that lights the hills and the ruins at once:

```ts
const torchLight = new StageMask(torchStage);

director.setStack([sky, hills, ruins]);
director.setMask(hills, torchLight);
director.setMask(ruins, torchLight); // no second draw of torchStage
```

The sky below stays unmasked and shows around the lit parts. Two `StageMask` objects on one stage
count as one mask stage that draws once — a second one with `invert: true` cuts out where the first
reveals.

### A frozen mask

A mask that never changes — a vignette, a porthole, the outline of a painted screen — need not
draw again and again. Freeze its stage and the director samples the last picture:

```ts
director.setMask(level, new StageMask(vignetteStage));
director.freeze(vignetteStage); // drawn once, then sampled: a texture fetch per pixel and nothing else

director.run(vignetteStage); // alive again
```

`freeze()` and `run()` work for the stage of a mask as they work for a layer. A frozen mask redraws
once after the size of the director changes. A freeze does not outlive the mask stage's stay in the
director: once nothing masks with the stage any more, it leaves, and a later `setMask()` finds it
running.

### Masks in the world

A mask stage with a projection of its own masks in **screen space**: a vignette, ink that spreads
from a corner, a fog of war whose blobs you move by hand with the camera of the level. The mask
knows nothing of the world; it is a picture over the slot.

A mask that lies *in* the world — the cone of a flashlight, a portal disc on a wall — is drawn
through the camera of the stage it masks, wherever that camera moves and whatever projection it
gets. `StageMask.inWorldOf(stage, scene, options?)` is that mask: you hand in the `Stage2D` of the
world and a scene of the mask, and the mask draws the scene through the current camera of the
stage.

#### A flashlight in a level

The level is a `Stage2D` whose camera follows the player. The flashlight is a white pie slice in
a scene of its own, placed in the coordinates of the level; the level shows inside the cone, the
dark clear color of the director around it.

```ts check
import {on} from '@spearwolf/eventize';
import {
  Display,
  OnStageUpdateFrame,
  OrthographicProjection,
  Stage2D,
  StageDirector,
  StageMask,
} from '@spearwolf/twopoint5d';
import {CircleGeometry, Color, Mesh, MeshBasicMaterial, Scene} from 'three/webgpu';

const display = new Display(document.querySelector('canvas')!);

const level = new Stage2D(new OrthographicProjection('xy|bottom-left', {width: 640, height: 360, fit: 'contain'}));
// ... the sprites and tiles of the level go into level.scene

const player = {x: 0, y: 0, angle: 0};

on(level, OnStageUpdateFrame, () => {
  level.camera!.position.x = player.x;
  level.camera!.position.y = player.y;
});

// the cone: a pie slice of 45 degrees and 240 units, white on transparent black
const flashlightScene = new Scene();
const cone = new Mesh(
  new CircleGeometry(240, 32, -Math.PI / 8, Math.PI / 4),
  new MeshBasicMaterial({color: new Color('#fff')}),
);
flashlightScene.add(cone);

// the cone follows the player in the world: the camera of the level does the rest
on(level, OnStageUpdateFrame, () => {
  cone.position.set(player.x, player.y, 0);
  cone.rotation.z = player.angle;
});

const flashlight = StageMask.inWorldOf(level, flashlightScene, {source: 'alpha'});

const director = new StageDirector(display).setClearColor(new Color('#05060d'));
director.setStack([level]);
director.setMask(level, flashlight);

await display.start();
```

The mask reads `level.camera` when it draws, so it needs no wiring: a camera that follows the
player, a new `projection` of the level or a `camera` of your own is the camera of the next frame.
Here the cone and the camera both follow the player, so the light stays in the middle of the
screen; a torch that stays where it is would be a mesh left in place in the scene of the mask, and
the camera moves over it.

#### A portal into a second world

Two worlds through a portal are three lines: the stack `[world, other]`, a mask in the world of
`world` on the slot of `other`, and a camera of `other` that you move with the portal. The disc of
the portal is a thing of `world`: it stays where it is in the world while the camera moves, and
the second world shows through it.

```ts check
import {on} from '@spearwolf/eventize';
import {
  Display,
  OnStageUpdateFrame,
  OrthographicProjection,
  Stage2D,
  StageDirector,
  StageMask,
} from '@spearwolf/twopoint5d';
import {CircleGeometry, Color, Mesh, MeshBasicMaterial, Scene} from 'three/webgpu';

const display = new Display(document.querySelector('canvas')!);
const view = {width: 640, height: 360, fit: 'contain'} as const;

const world = new Stage2D(new OrthographicProjection('xy|bottom-left', view));
const other = new Stage2D(new OrthographicProjection('xy|bottom-left', view));
// ... the two worlds go into world.scene and other.scene

const player = {x: 0, y: 0};
on(world, OnStageUpdateFrame, () => {
  world.camera!.position.set(player.x, player.y, world.camera!.position.z);
});

// the other world is seen through the portal as if it lay behind it: its camera moves with the
// camera of the world
on(other, OnStageUpdateFrame, () => {
  other.camera!.position.set(player.x, player.y, other.camera!.position.z);
});

// the portal: a white disc on a wall of the world, at (200, 80)
const portalScene = new Scene();
const disc = new Mesh(new CircleGeometry(60, 48), new MeshBasicMaterial({color: new Color('#fff')}));
disc.position.set(200, 80, 0);
portalScene.add(disc);

const director = new StageDirector(display);
director.setStack([world, other]);
director.setMask(other, StageMask.inWorldOf(world, portalScene));

await display.start();
```

Move the camera and the disc moves with the world, with the other world in it. To let the other
world move against the world — an inner room larger than the disc, seen through it like through a
window — move its camera by another amount than the camera of the world.

#### Reference

- **Only a `Stage2D`.** The camera of a `StageRenderer` is not one camera. `inWorldOf()` refuses
  anything else, a disposed stage, and a `scene` that is no three.js `Object3D`, each with an error
  that names the call. It takes the options of `new StageMask()`, `scale` included.
- **The camera is read at each draw.** There is no listener on the stage. While the stage has no
  camera — before its first resize, or after its `dispose()` — the mask draws nothing, a coverage of
  0: the masked slot is hidden entirely, and `invert: true` shows it entirely.
- **The mask owns the stage it built.** `mask.dispose()` disposes it; the `scene` and the world
  stage stay yours. A director treats the stage like every mask stage of a caller: the mask goes
  back into a slot, or into a `matte()`, as often as you like until it is disposed. A frozen mask
  in the world keeps its picture when the camera moves.
- **`mask.dispose()`** takes the mask off its slots and ends the transitions naming it as
  cancelled, like every mask.

Two things decide whether the mask lines up with the world:

- **The size of the world.** The mask is drawn at the size of the director, the camera has the
  aspect of the container of the world. They match when the same director sizes the world — the
  world is a layer of it — or when you size the world to the same size. A world sized elsewhere
  has its camera for another aspect, and the mask is drawn stretched against it.
- **A camera parented in the scene of the world.** The mask draws with `renderer.render()`, which
  refreshes the `matrixWorld` of a camera that has no parent. A camera that is a child of a node of
  the world scene — say, of the player — gets its `matrixWorld` refreshed only when the world
  draws its own scene. With the world as a running layer of the director that is current at every
  frame; with a frozen world, or one that is no layer of the frame, the mask sees the camera where
  it stood at the last draw of the world.

### A transition through a living matte

`lumaMask()` switches by a still texture. When the matte itself should move — ink that spreads, a
hand that wipes, flames that eat the picture — the matte is a stage, and `matte()` makes the
transition of it. The stage draws the blots, and the transition shows `to` where it draws:

```ts check
import {on} from '@spearwolf/eventize';
import {
  Display,
  matte,
  OnStageUpdateFrame,
  OrthographicProjection,
  Stage2D,
  StageDirector,
  StageMask,
} from '@spearwolf/twopoint5d';
import {CircleGeometry, Mesh, MeshBasicMaterial} from 'three/webgpu';

const display = new Display(document.querySelector('canvas')!);
const view = {width: 640, height: 360, fit: 'contain'} as const;

const title = new Stage2D(new OrthographicProjection('xy|bottom-left', view));
// ... the title screen goes into title.scene
const level = new Stage2D(new OrthographicProjection('xy|bottom-left', view));
// ... the level goes into level.scene

// the ink: white discs on transparent black, each with a size of its own
const inkStage = new Stage2D(new OrthographicProjection('xy|bottom-left', view));
const blots = Array.from({length: 24}, () => {
  const mesh = new Mesh(new CircleGeometry(1, 32), new MeshBasicMaterial({transparent: true}));
  mesh.position.set(Math.random() * 640, Math.random() * 360, 0);
  inkStage.scene.add(mesh);
  return {mesh, seed: 1 + Math.random() * 0.5};
});

const ink = new StageMask(inkStage);
const inkIn = matte({mask: ink}); // made once and reused, as every effect

// the blots grow with the transition, whatever its duration or its easing
on(inkStage, OnStageUpdateFrame, () => {
  for (const blot of blots) blot.mesh.scale.setScalar(blot.seed * ink.progress ** 2 * 800);
});

const director = new StageDirector(display);
director.setStack([title]);
director.replace(title, level, {effect: inkIn, duration: 1.2});

await display.start();
```

At progress 0 the title shows alone, with the blots at size 0; at 1 the level shows alone. Between
them every pixel shows the share of the level that the ink covers there — a pixel inside a blot the
level, outside it the title, the edge of a soft blot a mix of both. The mask stage is never in the
stack: the director draws it from the call that starts the transition, a `delay` included, and lets
it go when the transition ends, so a matte costs nothing before and after.

**Progress, not the clock.** A matte that grows with the clock of the display would end early under
a slowed transition, late under a fast one and never under a `manual: true` one. `ink.progress` is
the eased progress of the transition; the stage reads it in its `OnStageUpdateFrame`, and the blots
follow the transition at any duration and easing, also when it is [driven by
hand](#a-loading-screen-that-follows-the-loader). More in [the progress of a
mask](#the-progress-of-a-mask).

**`mode`.** The default is `'coverage'`: the stage is the transition, and its coverage is the
share of `to`. With `'threshold'` the coverage says **when** a pixel switches — a pixel of
coverage 0.3 switches at progress 0.3, as the luminance of a gray texture does in `lumaMask()`:
what is dark switches first. That is `lumaMask()` with a
mask that lives: a noise that boils while the progress sweeps through it.

```ts check
import {
  Display,
  matte,
  OrthographicProjection,
  Stage2D,
  StageDirector,
  StageMask,
} from '@spearwolf/twopoint5d';
import {DataTexture, Mesh, MeshBasicMaterial, PlaneGeometry, RGBAFormat} from 'three/webgpu';

const display = new Display(document.querySelector('canvas')!);
const view = {width: 640, height: 360, fit: 'contain'} as const;
const title = new Stage2D(new OrthographicProjection('xy|bottom-left', view));
const level = new Stage2D(new OrthographicProjection('xy|bottom-left', view));

// a gray noise of 64 × 36 texels over the whole picture, drawn again every tenth of a second
const noise = new DataTexture(new Uint8Array(64 * 36 * 4), 64, 36, RGBAFormat);
const boil = () => {
  const texels = noise.image.data as Uint8Array;
  for (let i = 0; i < texels.length; i += 4) {
    texels[i] = texels[i + 1] = texels[i + 2] = Math.random() * 255;
    texels[i + 3] = 255;
  }
  noise.needsUpdate = true;
};
boil();
setInterval(boil, 100);

const noiseStage = new Stage2D(new OrthographicProjection('xy|bottom-left', view));
const plane = new Mesh(new PlaneGeometry(640, 360), new MeshBasicMaterial({map: noise}));
plane.position.set(320, 180, 0);
noiseStage.scene.add(plane);

const boiling = matte({
  mask: new StageMask(noiseStage, {source: 'luminance'}),
  mode: 'threshold',
  softness: 0.1,
});

const director = new StageDirector(display);
director.setStack([title]);
director.replace(title, level, {effect: boiling, duration: 1.5});

await display.start();
```

`softness` belongs to `'threshold'` alone: how far a pixel blends around its switching point, in the
range of the coverage (default `0.05`). Both ends hold by the switching function — at progress 0
every pixel shows `from`, at progress 1 every pixel shows `to` — whatever the noise draws.

**The ends.** An effect answers `from` at progress 0 and `to` at progress 1, but a living stage
promises neither. In `'coverage'` mode `matte()` holds the ends itself: the share is 0 at progress 0
and 1 at progress 1, whatever the stage drew. Between them it is the stage alone — and a mask stage
that does not cover the picture by the end **jumps** there: in the last frame the transition shows
`to` in full, also at the pixels the stage never reached. The blots of the recipe grow with the
square of the progress to a size that covers the picture, so they have covered it before the jump. A
stage whose picture is not 1 everywhere at progress 1 shows the jump as a flash of `to` over what
was left of `from`.

An effect with a mask holds a stage, so it is no description any more: it serves **one director** at
a time, and a second transition with an effect that names a busy mask is refused — see
[the progress of a mask](#the-progress-of-a-mask).

### An effect that reads a mask

`matte()` is one effect of the contract that is open to every effect. An effect names the masks it
samples in `masks`, and `build()` gets their pictures through `input.mask()`:

```ts check
import type {StageMask, StageTransitionEffect} from '@spearwolf/twopoint5d';
import {float, mix, select} from 'three/tsl';

/** `to` grows out of the lit spots of a mask; a pixel without light keeps `from` until the very end. */
export const throughTheLight = (light: StageMask): StageTransitionEffect => ({
  name: 'through-the-light',
  masks: [light],
  build: ({from, to, progress, uv, mask}) => {
    const lit = mask(light).coverage(uv);
    // from at progress 0 and to at progress 1, whatever the mask draws
    const share = select(progress.greaterThanEqual(1), float(1), lit.mul(progress));
    return mix(from.sample(uv), to.sample(uv), share);
  },
});
```

- `masks` is a list of `StageMask` objects, read by the call that starts a transition with the
  effect. The director draws their stages from that call on — through a `delay` as well, with
  `progress` at 0 — and lets them go once the transition has ended. A list changed later changes no
  transition that runs.
- A change at once — `duration: 0` and not `manual` — draws no effect and drives none of its
  masks. They are checked as the mask of a slot is — a disposed one, or one whose stage another
  director holds, is refused —, but a mask busy with another transition does not refuse the call.
- `input.mask(mask)` answers a `StageMaskSource` for one of the masks the effect named. It is the
  `StageTransitionSource` of the stage, `sample(uv)` — the premultiplied picture, transparent black
  outside `[0, 1]` — with one member more: `coverage(uv)`, the coverage by the `source` and the
  `invert` of the mask, from 0 to 1. Outside `[0, 1]` it is the coverage of transparent black: 0,
  or 1 with `invert`. A mask the effect did not name throws, also another `StageMask` on the same
  stage.
- The mask is sampled at the `uv` of the effect, as the layers are: a mask stage is a picture of
  the screen, not a texture of a mesh. A mask stage that draws into its top half is the top half of
  the picture.
- The contract stays: `from` at progress 0, `to` at progress 1. A mask that lives has to be held
  to the ends by the effect, as `matte()` does.
- An effect with `masks` is compiled once per effect object, like any other.

### The mask

```ts
import {StageMask} from '@spearwolf/twopoint5d';

const fog = new StageMask(fogStage, {source: 'alpha'});
```

`new StageMask(stage, options?)` takes any stage a `StageDirector` takes as a layer: it has
`renderTo()`, it is no `ClearStage`, and it is not disposed. Anything else is refused with an
error that names the stage.

| option | default | |
| --- | --- | --- |
| `source` | `'alpha'` | what of the picture is the coverage: `'alpha'`, `'luminance'`, `'red'`, `'green'`, `'blue'` |
| `invert` | `false` | `1 - coverage`: the mask cuts out where its stage draws |
| `scale` | `1` | the share of the size of the drawing buffer the mask stage is drawn at, a number above 0 and at most 1; `0.5` costs a quarter of the memory, see [a mask at a share of the resolution](#a-mask-at-a-share-of-the-resolution) |

The options are read once, when the mask is made. A `scale` that is not a finite number above 0
and at most 1 is refused with a `RangeError`. `'alpha'` is the default because a mask stage
clears nothing and draws its shapes onto transparent black. `'luminance'` suits a gray picture, a
painting or a canvas, and is read in the linear working space. Every source reads the picture
premultiplied: the luminance of a half-transparent gray is its luminance times its alpha, so the
transparent black around the shapes of a mask stage covers 0 under every source.

Light outside the drawn shape never reaches the coverage, not even with `'luminance'`: a glow or a
bloom halo that spreads beyond a shape lies on pixels whose alpha is 0, and a picture that is
premultiplied has taken its color away there. Where light should count, give the shape alpha
there — a soft blob that reaches as far as the glow, not a hard shape with a halo around it.

`mask.stage`, `mask.source`, `mask.invert` and `mask.scale` read back what you handed in. A
`StageMask` holds its stage but does not own it: `mask.dispose()` lets go of it and leaves the
stage undisposed, which stays yours to dispose. The one stage a mask owns is the one
[`StageMask.inWorldOf()`](#masks-in-the-world) builds.

**Disposing a mask.** `mask.dispose()` ends the mask for every director that holds it: the mask
leaves every slot it lies on (the slot shows whole again) and every transition whose effect names
it ends as cancelled. A disposed mask is refused wherever a mask is taken. A second call does
nothing. If a listener of the end of a transition throws, the mask is torn down completely first
and the error reaches the caller of `dispose()` afterwards.

The mask stage is any stage a director takes as a layer: a `Stage2D`, a `StageRenderer` with stages
and a pipeline of its own, a stage of your own. A stage serves **one director** at a time as a mask,
and it is a layer or a mask, never both: a second director refuses every mask on such a stage with
an error that names the mask stage, and so does a director that has the stage as a layer. Within
one director a stage may lie under several masks and several slots.

### Masks on a slot

The mask belongs to the **slot**, not to the layer: `replace(level, nextLevel)` keeps the mask and
changes the view behind it, and a transition in that slot runs inside the mask.

| call | |
| --- | --- |
| `director.setMask(stage, mask)` | masks the slot whose end state holds `stage`; lands at once, the next frame draws it |
| `director.setMask(stage, undefined)` | takes the mask off |
| `director.maskOf(stage)` | the mask of the slot that holds `stage`, or `undefined` |
| `director.show(stage, {mask})`, `director.push(stage, {mask})` | the new slot is a masked one from its first frame |

The composition gets one factor per masked slot: the premultiplied picture of the slot times the
coverage, all four channels. Coverage 0 removes the slot, 1 keeps it, anything between scales it —
soft edges, anti-aliased silhouettes and half-transparent blobs of the mask stage come through as
they are.

- A mask that comes and goes softly is the job of the mask stage itself: it is alive, after all —
  let its shapes grow or fade. `setMask()` itself is an instant change.
- `setStack()` makes new slots and drops every mask, also those of the stages that stay in the
  stack. Set the masks again after the call.
- `hide()`, `pop()` and `remove()` of a layer take the mask off the slot that goes with it.
- `remove(maskStage)` and the `dispose()` of a mask stage take every mask on that stage off every
  slot it lies on, and end as cancelled every transition whose effect names a mask on that stage.
  The `dispose()` of a mask does the same for that one mask.
  `remove()` of a stage that is neither a layer nor a mask does what it does without masks.
- Every refusal comes before anything changes. `setMask()` refuses a `stage` that is not in the
  stack, a `mask` that is not a `StageMask`, a disposed mask or mask stage, a mask whose stage is a
  layer of the stack, is the director or holds it, and a mask stage that another director draws
  as a mask or as a layer. `show()` and `push()` refuse a `mask` the same way. The other way round,
  `show()`, `push()`, `replace()`, `setStack()` and `add()` refuse as a layer a stage that this
  director or another one draws as a mask.
- The mask stages are updated and drawn after every layer, in the order of the slots they lie on,
  bottom to top. A mask that follows something in the world of a layer reads the camera that moved
  in this frame.

### Run and freeze a mask

A mask stage updates and draws every frame for as long as a slot references it, and leaves the
stages of the director as a layer does when nothing references it any more: the GPU memory of its
pass target goes, and a `StageRenderer` the director built around a `Stage2D` is disposed.

`freeze(stage)`, `run(stage)` and `isFrozen(stage)` take the stage of a mask as they take a layer.
`freeze()` and `run()` refuse a stage that is neither a layer nor a mask of this director with "no
layer or mask of this director"; `isFrozen()` answers `false` for it. A frozen mask keeps its last
picture and costs a texture fetch per pixel; `run()` sets it going again.

### The progress of a mask

A mask that a transition uses carries the progress of that transition to its stage:

| member | |
| --- | --- |
| `mask.progress` | the eased progress of the transition, `0`…`1`, read-only |
| `mask.progressNode` | a float uniform with the same value, for a mask stage whose materials animate on the GPU — a noise threshold in a sprite material, a dissolve of its own inside the mask |

- **When it is written.** In `updateFrame()` of the director, after it advanced its transitions and
  before it updates the mask stage: an `OnStageUpdateFrame` listener of the stage reads the value of
  this very frame. A transition with `manual: true` may be set after `updateFrame()` and before the
  draw; `progressNode` is written again in the draw, so the GPU never draws a stale value, while
  `mask.progress` for the CPU side is the value of `updateFrame()`.
- **Between transitions.** The mask holds the last value: 1 after a transition that finished, the value
  of the cancel after one that was cancelled. A new transition starts it at 0.
- **One transition at a time.** A mask drives one transition; a second one whose effect names a mask that
  is busy is refused, with an error that names the mask stage. A mask is busy only after the runs that
  the call ends anyway have ended: `replace()` ends the run in its own slot first, so
  `director.replace(a, b, {effect: inkIn})` in the slot whose `inkIn` run is still going is allowed —
  the old run ends, and the mask starts again at progress 0, with the same mask and the same stage.
- **Without a transition.** A change that happens at once drives no mask, also with an effect that
  names one, and leaves `progress` as it was.
- **The reverse.** `reverse()` runs the transition back, and the mask follows it back with it.

```ts
// two slots, one ink: the second must wait for the first
const first = director.replace(title, level, {effect: inkIn});
director.replace(hud, minimap, {effect: inkIn}); // throws: the mask drives a transition already

// the slot of a running matte may start again with it
director.replace(level, nextLevel, {effect: inkIn}); // allowed: the run in this slot ends first
```

### Orientation

A mask is sampled at the same uv as the layers, the origin at the top left of the picture, under
WebGPU and under WebGL 2. A mask stage that draws into its top half masks the top half of the slot.

### A mask at a share of the resolution

A coverage needs no more resolution than its edge asks for, and the edge of a fog is a blur
anyway. With `scale` the director draws the mask stage into a pass target of that share of the
drawing buffer and samples it up to the full picture with the texture's own filtering:

```ts
director.setMask(level, new StageMask(fogStage, {scale: 0.5})); // a quarter of the memory
```

- **The stage keeps its logical size.** Its projection, its camera and the size its listeners read
  do not change; only the pixels it draws into are fewer. The sizes round down, to at least one
  pixel.
- **Hard edges show the grid.** A mask stage with hard edges draws them at the coarser grid, up to
  a texel of it (two pixels at `0.5`) off the edge at scale 1, and a line thinner than a texel may
  fall through the grid. A fog, a vignette or a soft blob does not show it.
- **One stage has one scale.** The pass target belongs to the stage, so two masks on one stage
  that ask for different scales are refused, with an error that names the stage — in `setMask()`,
  `show()`, `push()`, `hide()` and `replace()`, before anything changes. That holds when one mask
  replaces the other on a slot as well: take the old mask off first, then set the new one. The
  stage takes another scale only once nothing uses it any more: if another slot or a running
  transition still uses a mask on that stage, taking the old mask off this slot frees nothing, and
  the refusal stands until those uses have ended too.

  ```ts
  director.setMask(level, undefined);
  director.setMask(level, new StageMask(fogStage, {scale: 1}));
  ```

- **A `StageRenderer` as the mask stage** is drawn at the scale as well. The director sets the
  scale on it while it draws as a mask and gives it back to `1` once the mask has left.
- **Not a node option.** `createMaskNode()` takes `source` and `invert` alone: it builds a node,
  and the size of a pass target is the business of whoever draws the stage.

### No hitch: `precompile()` with masks

A masked slot builds its shader on the first frame as any new shape of the stack does, and
`precompile()` moves that build to the start. A slot of a shape is `'layer'`, an effect, or
`{effect?, mask}` for a masked slot:

```ts
await director.precompile(
  display.renderer!,
  [
    ['layer', {mask: fog}], // the stars below the level under its fog
    ['layer', {effect: dissolveIn, mask: fog}], // a dissolve inside the masked slot
  ],
  {layers: [level, fogStage]}, // the mask stages draw once ahead, as the layers do
);
```

An effect that names masks goes into the shape as any effect does, by its object — and the stages
of its masks go into `layers`, so that they draw once ahead:

```ts
const inkIn = matte({mask: ink});

await director.precompile(
  display.renderer!,
  [['layer', inkIn]], // the stars below the title taking the level in through the ink
  {layers: [title, level, inkStage]},
);
```

The shader holds what a mask reads: its `source`, its `invert`, and which of the slots share a mask
stage. Another `StageMask` finds the shape compiled when the same slots share a mask stage and the
source and the `invert` are the same — a mask, unlike an effect, goes by its options, not by its object.

A mask that an effect names is part of that effect: once it is disposed, the director refuses the
effect and lets go of every shape compiled with it, so a `matte()` per level leaves no pipeline
behind when the level goes. A shape drawn last stays until the next draw, one that still compiles
until its compile is through. The mask of a slot takes no shape along.

### What a mask costs

| | full-screen draws | targets of the size of the drawing buffer |
| --- | --- | --- |
| a mask that runs | the draws of its stage | 1 pass target |
| a frozen mask | none | 1 pass target, kept |
| a masked slot | none of its own: one texture fetch and one multiplication in the quad | none of its own |
| a transition through `matte()` | its two sources and the mask stage, from the call to the end of the transition, `delay` included | 1 pass target, from the call to the end of the transition |

Against a nested pipeline that masks a layer in a pass of its own, a masked slot saves a pass
target with its depth buffer — about 100 MB at 3840 × 2160 — and a full-screen quad per masked
layer, and one mask serves several slots.

The pass target of a mask is the one that costs. At 3840 × 2160 it holds a half-float color of
66 MB and a depth buffer of 33 MB, about 100 MB at `scale: 1`; at `scale: 0.5` the target is
1920 × 1080 and holds about 25 MB. A mask whose edge is soft loses nothing by it, and the
[`scale`](#a-mask-at-a-share-of-the-resolution) of a fog or a vignette is the first thing to try
on a small device.

### Masks without a director

`createMaskNode(content, mask, options?)` builds the node of a masked picture for a
`buildOutputNode` of your own: `content` times the coverage of `mask`, all four channels,
premultiplied. A source is a `TextureNode` or the `PassNode` of a `Stage2D`, as for
`createTransitionNode()`; the options are `source` and `invert` of the table above, not `scale`.
The mask stage is one of the stages of the renderer and is drawn like every other stage.
An effect that names masks, such as `matte()`, is refused by `createTransitionNode()`: its mask
stages need a `StageDirector` to draw them.

```ts check
import {
  createMaskNode,
  Display,
  OrthographicProjection,
  Stage2D,
  StageRenderer,
} from '@spearwolf/twopoint5d';
import {RenderPipeline} from 'three/webgpu';

const display = new Display(document.querySelector('canvas')!);
const sr = new StageRenderer(display);

const projection = () => new OrthographicProjection('xy|bottom-left', {fit: 'fill'});
const scene = new Stage2D(projection());
scene.name = 'scene';
const fog = new Stage2D(projection());
fog.name = 'fog';
sr.add(scene).add(fog);

// the scene shows where the fog stage draws
sr.pipeline = new RenderPipeline(display.renderer!);
sr.buildOutputNode = ([sceneNode, fogNode]) => createMaskNode(sceneNode, fogNode, {source: 'alpha'});
```

## A 2D canvas as a stage: `Canvas2DStage`

A `Canvas2DStage` shows a 2D canvas on a sprite, fitted into the container — debug overlays,
charts, anything drawn with the Canvas 2D API:

```ts check
import {on} from '@spearwolf/eventize';
import {Canvas2DStage, Display, OnCanvas2DStageRender} from '@spearwolf/twopoint5d';
import {Color} from 'three/webgpu';

const display = new Display(document.querySelector('canvas')!);
const overlay = new Canvas2DStage(display.renderer!, 320, 200, 'contain');
overlay.stageRenderer.setClearColor(new Color('#000'));

const ctx = overlay.canvas.getContext('2d')!;

on(overlay, OnCanvas2DStageRender, () => {
  ctx.clearRect(0, 0, overlay.width, overlay.height);
  ctx.fillStyle = '#ffd166';
  ctx.fillText(new Date().toLocaleTimeString(), 10, 20);
  overlay.needsUpdate = true;
});

// the stage drives its own StageRenderer: hand it the size and the pixel ratio and call render()
// once per frame
display.onResize(({width, height, pixelRatio}) => overlay.setContainerSize(width, height, pixelRatio));
display.onRenderFrame(({now, deltaTime, frameNo}) => overlay.render(now, deltaTime, frameNo));

await display.start();
```

- `new Canvas2DStage(renderer, width, height, fit?)` builds a canvas of its own;
  `new Canvas2DStage(renderer, canvas, fit?)` shows a canvas you hand in, which stays yours. `fit`
  is `'contain'` (the default) or `'cover'`, and can be changed later through `overlay.fit`.
- Draw in `OnCanvas2DStageRender` and set `needsUpdate`: only then is the canvas uploaded. It
  starts out `true`, so the first frame shows what the canvas already carries.
- `setCanvasSize(width, height)` resizes the canvas — which clears it, as every write to
  `canvas.width` does — and brings sprite and view along. `OnCanvas2DStageResize` announces a new
  size with the next `render()`, also one written straight to the canvas.
- `setContainerSize(width, height, pixelRatio)` hands the stage the size of the container and the
  pixels of the drawing buffer per unit of it, both from `OnDisplayResize`. The ratio leaves the
  view of the canvas as it is; it sizes the render targets of a pipeline on `overlay.stageRenderer`
  in pixels of the drawing buffer. Left out, it counts as `1`, and those targets have the size of
  the container.
- `render()` updates and draws the stage; without arguments it counts time and frames itself.
  It draws nothing before `setContainerSize()` has given the stage a size.
- The canvas is uploaded with `nearest` filtering: one pixel of the canvas stays one sharp pixel.
- `overlay.stage`, `overlay.stageRenderer`, `overlay.projection` (an `OrthographicProjection` on
  `'xy|bottom-left'`), `overlay.sprite` and `overlay.texture` are open for anything else — another
  clear, a pipeline on its renderer.

Do not hang `overlay.stageRenderer` on a host as well: `render()` drives it, and a host would
update and draw it a second time in every frame.

## Pointing at things

A click wants the thing under the pointer, and a tap wants more: a finger is about ten millimetres
wide, and a small or a far thing is a target of six pixels. A `PickRegistry` holds the **pick
targets** of your stages — a drawer, a key, a dial, each with an id, a label and a place in the
keyboard order — and answers "what is under this point of the screen?" in two steps:

1. **The ray first.** A ray from the camera of the stage through the point, against the hit objects
   of the targets and against the stage's **occluders** — walls, furniture, the scene itself. A
   target counts when its hit object is the first thing the ray meets.
2. **The tolerance second.** Without a hit, the nearest **anchor** within a square of 44 × 44 CSS
   pixels wins — the size the platform guidelines give a touch target —, but only an anchor the
   camera can see: one behind a wall is passed over for the next.

The same targets feed DOM markers, a focus ring, a keyboard cycle and the labels of a screen reader.
For "which sprite", pixel-exact on the GPU, see [Picking: which sprite is under the
pointer](sprites.md#picking-which-sprite-is-under-the-pointer); the registry draws sprite targets
through it in `pickAsync()`.

### A room with things to tap

```ts check
import {Display, OrthographicProjection, PickRegistry, Stage2D, StageRenderer} from '@spearwolf/twopoint5d';
import {BoxGeometry, Mesh, MeshBasicNodeMaterial, Object3D} from 'three/webgpu';

const canvas = document.querySelector('canvas')!;
const display = new Display(canvas);
const room = new Stage2D(new OrthographicProjection('xy|bottom-left', {fit: 'contain', width: 640, height: 360}));
new StageRenderer(display).add(room);

// the art: a cupboard whose drawer is a mesh of its own, a wall that hides what stands behind it
const drawer = new Mesh(new BoxGeometry(60, 20, 30), new MeshBasicNodeMaterial({color: '#7a5230'}));
drawer.position.set(-120, -40, 0);
const wall = new Mesh(new BoxGeometry(200, 360, 4), new MeshBasicNodeMaterial({color: '#3a3f4b'}));
wall.position.set(200, 0, 40);
room.scene.add(drawer, wall);

// the anchor marks the drawer; a child of the visible mesh, so a tap on the mesh picks it
const drawerAnchor = new Object3D();
drawer.add(drawerAnchor);
// a hit box larger than the drawer's handle, never drawn
const handle = new Mesh(new BoxGeometry(24, 12, 4), new MeshBasicNodeMaterial());
handle.visible = false;
handle.position.set(-120, -40, 16);
room.scene.add(handle);

let open = false;
const picks = new PickRegistry();
picks.register({id: 'drawer', label: 'Drawer', stage: room, anchor: drawerAnchor, hitObjects: [handle], order: 3, enabled: () => !open});
picks.registerOccluders(room, [room.scene]);

canvas.addEventListener('pointerdown', (event) => {
  const hit = picks.pick(room, {x: event.offsetX, y: event.offsetY}, canvas.getBoundingClientRect());
  if (hit?.target.id === 'drawer') open = true; // hit.via: 'ray' or 'tolerance'
});

await display.start();
```

- **The point and the view** are in CSS pixels: `offsetX` and `offsetY` of the event, and the size
  of the canvas — its rect, or the `Display` while its `pixelZoom` is 0. The view is the whole
  picture of the stage. The camera is read from the stage at every call, so a `CameraRig`, a fit or a
  camera of your own need nothing of the registry; a stage without a camera picks nothing.
- **The ray** tests the hit objects of the enabled targets with their children, visible or not — a
  hit box is usually invisible —, and the occluders. The nearest wins: a hit object picks its target
  (`via: 'ray'`, `point` where the ray met it); an occluder that holds the anchor of a target among
  its children — or is the anchor, or lies under it — picks that target, so a tap on the drawer
  itself picks the drawer; any other occluder hides what lies behind it.
- **Occluders follow the picture.** An object that is not visible, or under a parent that is not,
  occludes nothing, nor does one with `userData.seeThrough = true` — a light shaft, a pane of glass —
  or anything below it, nor a `FeatureSprites` mesh, whose vertices the shader places. Registering
  the whole scene is fine: the hit objects of the targets never occlude, and neither do the
  meshes that belong to a target's own anchor.
- **The tolerance** projects the anchors of the enabled targets; those inside the view, in front of
  the camera and within the square around the point are tried nearest first, and the first one the
  camera sees wins (`via: 'tolerance'`, `point` its anchor). `new PickRegistry({tolerancePx: 48})`
  sets the side of the square.
- **`enabled()`** is asked at every pick: a drawer that is open, a door that is locked, a target of a
  scene that is not loaded yet takes no pick and leaves the tolerance to the targets beside it.

### Sprites as targets

A sprite has no geometry a ray could meet. A target with `sprites` names a `FeatureSprites` mesh —
and with `sprite` one handle of it —, and `pickAsync()` draws it through the registry's
`SpritePicker`:

```ts check
import {type Display, FeatureSprites, PickRegistry, SpritePicker, type Stage2D, TexturedSpriteKind} from '@spearwolf/twopoint5d';
import {Object3D, Texture} from 'three/webgpu';

declare const display: Display; // started: its renderer exists
declare const room: Stage2D;

const items = new FeatureSprites(TexturedSpriteKind, {capacity: 8, textures: {colorMap: new Texture()}});
room.scene.add(items);
const key = items.createSprite()!;
key.setSize(16, 16);
key.setPosition(40, -60, 0);
const keyAnchor = new Object3D();
keyAnchor.position.set(40, -60, 0);
room.scene.add(keyAnchor);

const picks = new PickRegistry({picker: new SpritePicker(display.renderer!)});
picks.register({id: 'key', label: 'Key', stage: room, anchor: keyAnchor, sprites: items, sprite: key});

display.canvas.addEventListener('pointerdown', async (event) => {
  const hit = await picks.pickAsync(room, {x: event.offsetX, y: event.offsetY}, display.canvas.getBoundingClientRect());
  if (hit?.via === 'sprite') hit.sprite!.sprite; // the handle the GPU drew under the pointer
});
```

A sprite hit counts at the depth of its target's anchor: an occluder in front of that depth hides
it, and a hit object nearer to the camera wins against it. Without a sprite hit the ray and the
tolerance decide as in `pick()`, sprite targets among them by their anchors. `pick()` draws nothing:
in it a sprite target is a target of the tolerance alone. A registry without a picker refuses a
sprite target; the picker stays yours. The answer comes a frame later, as every pick of the GPU.

### Through a director

`picks.pick(director, point, view)` — and `pickAsync()` — pick on the layer of a `StageDirector`
that takes the pick, from the top of the stack down:

- a layer without an enabled target is passed over: a backdrop or a picture over the game takes no
  pick;
- a frozen layer and a layer a running transition brings or takes are passed over;
- otherwise the layer is picked. A hit is the answer; without one, a layer with a mask lets the walk
  go on to the layer below, and one without a mask ends it — it covers the view.

So a pause menu over the frozen game picks its buttons and nothing of the game, a menu that fades in
takes no click until it is there, and a HUD of a few targets over a running level hands every tap
beside them through to the level — if its slot is masked.

### Markers, focus and screen readers

```ts check
import type {PickRegistry, Stage2D} from '@spearwolf/twopoint5d';

declare const picks: PickRegistry;
declare const room: Stage2D;
declare const canvas: HTMLCanvasElement;
declare const markers: Map<string, HTMLButtonElement>; // one button per target, over the canvas

// every frame: place a button over each target the player can see
const placeMarkers = () => {
  for (const button of markers.values()) button.hidden = true;
  for (const {target, x, y} of picks.project(room, canvas.getBoundingClientRect())) {
    const button = markers.get(target.id)!;
    button.hidden = false;
    button.style.translate = `${x}px ${y}px`;
    button.ariaLabel = target.label;
  }
};

// Tab and the arrow keys: the enabled targets in their order
const cycle = picks.focusOrder(room);

// a focus ring around one of them
const ring = picks.screenBounds('drawer', canvas.getBoundingClientRect());
```

- **`project(stage, view)`** answers the enabled targets that are inside the view, in front of the
  camera and not occluded, with the screen position of their anchors, in focus order. It is cached:
  while the camera, its matrices, the view, the enabled set, the positions of the anchors and the
  registry stay as they are, it answers the same array and allocates nothing — call it every frame.
  The array and its entries are the registry's and are rewritten by the next call that computes:
  read them before it. What the registry cannot see — occluders that moved, a `visible` that changed
  — needs `picks.invalidate()`.
- **`focusOrder(stage)`** answers the enabled targets sorted by `order`, ties by registration;
  `targets(stage)` all of them. Both are new arrays.
- **`screenBounds(id, view, out?)`** answers the box of the hit objects on the screen in CSS pixels,
  `{left, top, width, height}`, or the square of the tolerance around an anchor without hit objects;
  `undefined` while the target lies outside the camera's range of depth. It does not ask whether a wall hides it.

### Dragging in stage units

```ts check
import type {PickRegistry, Stage2D} from '@spearwolf/twopoint5d';
import {Vector3} from 'three/webgpu';

declare const picks: PickRegistry;
declare const room: Stage2D;
declare const canvas: HTMLCanvasElement;
declare const dial: {rotation: {z: number}; position: Vector3};

const point = new Vector3();
canvas.addEventListener('pointermove', (event) => {
  if (!picks.get('dial')?.draggable() || event.buttons === 0) return;
  // the pointer on the plane through the dial's anchor, facing the camera, in world units
  if (picks.stagePoint('dial', {x: event.offsetX, y: event.offsetY}, canvas.getBoundingClientRect(), point)) {
    dial.rotation.z = Math.atan2(point.y - dial.position.y, point.x - dial.position.x);
  }
});
```

`stagePoint()` works under any camera, tilted or perspective, at the depth of the thing dragged. It
follows a drag beyond the edge of the canvas, and answers `undefined` when the plane lies behind the
camera or parallel to the ray.

### Reference

- `register(options)` answers a function that unregisters the target, once; `unregister(id)` does
  the same by id and answers whether there was one. `registerOccluders(stage, objects)` answers a
  function that takes the objects out again. Each change emits `OnPickTargetsChanged` with the
  registry. A listener that throws at `register()` or `registerOccluders()` has the registration
  taken back — the listeners hear that as a change of its own, the id is free again — and the call
  throws the error instead of answering a function, several as an `AggregateError`, that of the
  registration first.
- `get(id)` answers the target with its defaults filled in: `label` the id, `order` 0, `hitObjects`
  none, `enabled` always, `draggable` never.
- **Refused**, with the registry unchanged: an id that is empty or registered already, a stage that
  is no object, an anchor that is no `Object3D`, hit objects or occluders that are no array of
  `Object3D` — an object of another copy of three counts by its `isObject3D` —, `sprites` that is
  no `FeatureSprites` or a sprite target without a picker, `sprite` without `sprites`, a `label`
  that is no string, an `order` that is no finite number, an `enabled` or a `draggable` that is no
  function, a `tolerancePx` that is no finite number above 0; a point whose `x` or `y` is no finite
  number and a view whose `width` or `height` is negative or no finite number. A view of 0 × 0 — a
  page still laying out — picks and projects nothing.
- **Ownership.** The registry owns nothing it is handed: stages, anchors, hit objects, occluders,
  meshes and the picker stay yours. It holds a stage only while a target or occluders of it are
  registered, and a camera only during a call that aims through it. It brings the world matrices of
  what it tests up to date, as a render would, those of the occluders once per call. `dispose()`
  forgets every target and occluder and takes its listeners off; after it `register()` throws, the
  picks answer `undefined` — a `pickAsync()` in flight too — and the lists are empty.

## Stages of your own

Anything that implements `IStage` and `IRenderable` goes into a `StageRenderer`:

```ts check
import type {IStage, IRenderable} from '@spearwolf/twopoint5d';
import type {WebGPURenderer} from 'three/webgpu';

class MyStage implements IStage, IRenderable {
  name = 'my';
  resize(w: number, h: number) { /* … */ }
  updateFrame(now: number, dt: number, frameNo: number) { /* … */ }
  renderTo(renderer: WebGPURenderer) { /* renderer.render(myScene, myCamera) … */ }
}
```

- `name` — the key of `renderOrder`;
- `resize(width, height, pixelRatio?)` — the size of the container and the pixels of the drawing
  buffer per unit of it, whenever either changes;
- `updateFrame(now, deltaTime, frameNo)` — once per frame, before any stage draws;
- `renderTo(renderer)` — draw yourself into the current target of the renderer.

To work under a composing pipeline, a stage also implements `IPassProvider`: `asPassNode(renderer)`
returns the node that stands for it in the composition. A stage that builds a new node for a new
scene or camera announces it through `OnStageAfterSceneChanged` or `OnStageAfterCameraChanged`,
and a composing renderer rebuilds its output node for it; one that writes the new scene or camera
into the node it has, as `Stage2D` does, costs no rebuild. The renderer listens for the two events
on an eventized stage alone (`eventize(this)` from `@spearwolf/eventize`): of a stage that is not
eventized, the composition keeps the node it took until something else rebuilds it. The node
belongs to the stage — build it once, keep it as long as it stays valid, and release it in the
stage's `dispose()`:

```ts
import type {IPassProvider} from '@spearwolf/twopoint5d';
import {pass} from 'three/tsl';
import type {PassNode} from 'three/webgpu';

class MyStage implements IStage, IRenderable, IPassProvider {
  name = 'my';
  resize(w: number, h: number) { /* … as above … */ }
  updateFrame(now: number, dt: number, frameNo: number) { /* … as above … */ }
  renderTo(renderer: WebGPURenderer) { /* … as above … */ }

  // the node owns a render target: build it once and keep it, as long as scene and camera stand
  #passNode?: PassNode;
  #disposed = false;

  asPassNode(renderer: WebGPURenderer) {
    // like Stage2D, a disposed stage builds no further node: its render target would hang on a
    // node that nobody releases any more
    if (this.#disposed) throw new Error('MyStage#asPassNode() is not available: this stage has been disposed');
    return (this.#passNode ??= pass(myScene, myCamera));
  }

  dispose() {
    this.#disposed = true;
    this.#passNode?.dispose();
    this.#passNode = undefined;
  }
}
```

A `StageRenderer` refuses a stage without `asPassNode()` under a composing pipeline with a
`TypeError` that names it: in `add()`, and in a write to `pipeline` or `buildOutputNode` that would
make the renderer compose. A stage whose `isDisposed` is `true` is refused by `add()`.

A stage that ends announces it: an eventized stage (`eventize(this)` from `@spearwolf/eventize`)
that emits `OnStageDispose` in its `dispose()`, as `Stage2D` does, is taken out of every renderer
that holds it. Take any other stage out with `remove(stage)` before you dispose it — see
[pitfalls](#pitfalls).

A projection of your own for a `Stage2D` implements `IProjection`. Its
`updateViewRect(width, height, pixelRatio?)` takes the container and the pixels of the drawing
buffer per unit of it, `1` where the ratio is left out, and its `getViewRect()` answers
`{width, height, pixelRatioX, pixelRatioY, offsetX, offsetY}` as a new object on every call. The
offsets say how far the middle of the view lies right of and above the point the camera looks at;
a projection that does not shift its frustum answers `0` for both. `projectionPlane` may be
`undefined` for a projection that places its camera without one; `createCamera()` and
`updateCamera()` throw only where the projection needs the plane. A projection that follows
something that moves implements `needsPlacement(camera)`: the stage asks it in every frame with a
camera and a view, and places the camera through `updateCamera()` when it answers `true`, without
a call of `updateViewRect()` or `getViewRect()`. The stage's own code of that placement allocates
nothing, and neither should `needsPlacement()` and `updateCamera()`; the emit of
`OnStageCameraPlaced` costs what every event costs, as `OnStageUpdateFrame` does in every frame.

A subclass of `StageRenderer` has protected hooks. `renderToCurrentTarget(renderer)` is the one
draw of a renderer, called by its own `renderTo()` and by a parent that composes it into its pass
target, so an override that prepares the draw and calls `super.renderToCurrentTarget(renderer)`
covers both. `shouldRenderPass(child)` is asked in the composed mode for every nested renderer:
`false` keeps the picture its pass target holds from an earlier frame, neither cleared nor drawn,
and the composition samples that picture. `resizeStage(item, width, height, pixelRatio)` hands the
size to one stage and is the one place that writes its item: an override hands all four on to
`super.resizeStage()`, or the item keeps the size it had, and one that throws counts as the stage
refusing the size.

## Driving the frame loop yourself

Without a host, a `StageRenderer` does nothing on its own; your frame handler resizes, updates and
draws it. That is the way to interleave per-frame logic of your own — input, physics — or to draw
into a target the display does not know:

```ts
import {on} from '@spearwolf/eventize';
import {Display, OnDisplayRenderFrame, ParallaxProjection, Stage2D, StageRenderer} from '@spearwolf/twopoint5d';
import {Color} from 'three/webgpu';

const display = new Display(canvas);
const stage = new Stage2D(new ParallaxProjection('xy|bottom-left'));
const sr = new StageRenderer().setClearColor(new Color('#000')).add(stage); // no host

on(display, OnDisplayRenderFrame, ({renderer, width, height, pixelRatio, now, deltaTime, frameNo}) => {
  // the pixel ratio reaches the projections, which read it for pixelSnap
  sr.resize(width, height, pixelRatio);
  // … your per-frame logic here …
  sr.updateFrame(now, deltaTime, frameNo);
  sr.renderTo(renderer);
});

await display.start();
```

Pick one of the two ways: a renderer with a host that you also draw from a frame handler draws
every frame twice.

A frame handler of your own is also where a scene that mostly stands still stops drawing the same
picture again: a `FramePacer` tells it which frames to draw — see
[drawing on demand](display.md#drawing-on-demand). A `StageDirector` with a host does that without
a frame handler, with [`drawing: 'on-demand'`](#a-director-that-draws-on-demand).

### A host of your own

A host is anything with the `onResize` and `onRenderFrame` of a `Display` — the frame loop of an
app you do not own, for example:

```ts
import type {IStageRendererHost} from '@spearwolf/twopoint5d';

const host: IStageRendererHost = {
  onResize: (handler) => myApp.subscribe('resize', handler),
  onRenderFrame: (handler) => myApp.subscribe('frame', handler),
};

new StageRenderer(host).add(stage);
```

Each of the two subscribes a handler that receives `DisplayEventProps` and returns its
unsubscribe; the renderer calls each unsubscribe once, when it leaves the host. A host may also
offer `onRestart`, of the same shape, for the moment it resumes after a pause: the renderer
subscribes to it as well, and a director that draws on demand draws the next frame. A host may answer
`isDisposed`; one that answers `true` is refused by `new StageRenderer(host)`, `attach(host)` and
a write to `parent`. A host that throws while the renderer subscribes holds nothing of it: the
renderer gives back what it got and joins no holder.

## Events

All event names are exported from `@spearwolf/twopoint5d`; subscribe with `on()` from
`@spearwolf/eventize`.

Each value is the name of its constant without `On`, its first letter in lower case —
`OnCanvas2DStageResize` is `'canvas2DStageResize'`, `OnAddToParent` is `'addToParent'` —, so no
two of the constants share a value, and a listener object whose methods are keyed by them hears
no event of another kind. The one exception: `OnStageDispose` and `OnCanvas2DStageDispose` share
`'dispose'`, since every stage of the library announces its end under that one name.

The interface that types a listener object of an event is named `I` and the name of its constant
without `On`: `IStageResize` for `OnStageResize`, `IDisplayRenderFrame` for `OnDisplayRenderFrame`,
`IPickTargetsChanged` for `OnPickTargetsChanged`.

| emitter | event | when, and what it carries |
| --- | --- | --- |
| `StageRenderer` | `OnStageAdded`, `OnStageRemoved` | at the parent, with `{stage, renderer}` |
| `StageRenderer` | `OnAddToParent`, `OnRemoveFromParent` | at the child, when its `parent` changes |
| `StageRenderer`, `Stage2D`, the stage `StageMask.inWorldOf()` builds | `OnStageDispose` | once, from `dispose()` |
| `StageDirector` | `OnStageTransitionStart`, `OnStageTransitionEnd` | `{director, transition}`: the first frame of a transition after its delay, and the frame or the call that ends it; both at once for a change without a transition — see [The transition](#the-transition) |
| `Stage2D` | `OnStageResize` | a new view: `{stage, width, height}` |
| `Stage2D` | `OnStageCameraPlaced` | after every placement of the camera by the projection: `{stage, camera, projection}`; a listener may change `camera` |
| `Stage2D` | `OnStageFirstFrame` | the first frame with a camera; kept for late subscribers |
| `Stage2D` | `OnStageUpdateFrame` | every frame with a camera: `{stage, now, deltaTime, frameNo}` |
| `Stage2D` | `OnStageAfterCameraChanged` | a new camera, with the stage and the camera it replaced |
| `Stage2D` | `OnStageAfterSceneChanged` | a new `scene`, with the stage and the scene it replaced |
| `Stage2D` | `OnStageAfterPostProcessChanged` | a new `postProcess`, with the stage and the post-process it replaced |
| `Canvas2DStage` | `OnCanvas2DStageResize` | from `render()`, when the canvas has a new size, the first `render()` included |
| `Canvas2DStage` | `OnCanvas2DStageRender` | from every `render()`, before the upload: draw here |
| `Canvas2DStage` | `OnCanvas2DStageDispose` | once, from `dispose()` |
| `PickRegistry` | `OnPickTargetsChanged` | with the registry, after every change of its targets or occluders — see [Pointing at things](#pointing-at-things) |
| `ImpostorField` | `OnFieldChange` | from `update()`, once, when anything changed since the last one: `{field, planted, freed, moved, hidden, written}` — see [Fields of your own models](sprites.md#reading-the-objects-and-their-changes) |

`OnStageUpdateFrame` hands every frame the same props object, rewritten: copy what you need to
keep. So does `OnStageCameraPlaced` for every placement.

`OnStageCameraPlaced` is the place for a change to the camera that holds whatever the projection
does: the stage emits it each time the projection has placed the camera — on a resize, after
`needsUpdate`, on a new projection, on an assignment to `camera`, and in an `updateFrame()` where
the projection answers `true` to `needsPlacement()` — and the camera has the change before
anything is drawn or announced after it. A camera the projection creates is announced through
`OnStageAfterCameraChanged` first, and placed — with `OnStageCameraPlaced` — right after. A rest at an angle, rather than straight onto the
plane, is one listener:

```ts check
import {on} from '@spearwolf/eventize';
import {Display, OnStageCameraPlaced, ParallaxProjection, Stage2D, type StageCameraPlacedProps, StageRenderer} from '@spearwolf/twopoint5d';

const display = new Display(document.querySelector('canvas')!);
const stage = new Stage2D(new ParallaxProjection('xy|bottom-left', {fit: 'contain', width: 640, height: 360}));
new StageRenderer(display).add(stage);

const TILT = (15 * Math.PI) / 180;

on(stage, OnStageCameraPlaced, ({camera}: StageCameraPlacedProps) => {
  // the projection has just aimed the camera straight at the plane: turn it about its own right
  // axis, so it looks up the plane at an angle
  camera.rotateX(TILT);
});

await display.start();
```

The camera keeps its position and its lens; only its direction changes, so the middle of the view
moves up the plane and what lies further up appears smaller. The next placement aims the camera
straight again, and the listener tilts it again.

A listener that throws:

- in `OnStageUpdateFrame` or `OnCanvas2DStageRender` ends the frame for the listeners behind it;
  a throw in `OnCanvas2DStageRender` also keeps the canvas from being uploaded and drawn;
- in every other event, does not cut the call short: every listener hears the event, the call
  that sent it runs to its end — the stage has its new camera, scene, post-process or size, the
  renderer its new stage or holder — and the error reaches the caller afterwards, one unchanged, several as an
  `AggregateError`.

One exception to the second rule: a `Stage2D` applies a pending `needsUpdate` at the start of its
`updateFrame()`, and a placement its projection asks for through `needsPlacement()`, and a
listener of `OnStageAfterCameraChanged`, `OnStageCameraPlaced` or `OnStageResize` that throws
there ends the frame. The new camera and size stand and every listener has heard of them, but
neither `OnStageFirstFrame` nor `OnStageUpdateFrame` goes out in that frame, and the error comes
out of `updateFrame()`. A `StageRenderer` on a host then updates none of the stages behind it and
draws nothing in that frame; the first frame comes with the next call.

## Who disposes what

What you build and hand in stays yours; what a class builds for itself, its `dispose()`
releases. The general rules are in [resource lifecycle](resource-lifecycle.md).

| | releases in `dispose()` | leaves to you |
| --- | --- | --- |
| `Stage2D` | its pass node and the render target behind it; what its `postProcess` built, through the releases the build registered | the scene, the camera, the projection, the `postProcess` object |
| `StageRenderer` | the render targets it built for itself; it leaves its holder and drops its stages | the stages, `pipeline`, `outputRenderTarget`, `internalTargetPool`, a builder in `buildOutputNode` |
| `Canvas2DStage` | the sprite material and textures it built, its `StageRenderer` and its `Stage2D` | the `WebGPURenderer`, a canvas handed in, a material you set on the sprite |
| `StageRenderTargetPool` | every target back in the pool, every lent one as it comes back | — |
| a builder of `createBloomOutputNodeBuilder()` | the bloom node it built last | the pass nodes, which belong to the stages |
| `StageDirector` | as a `StageRenderer`, and the pipelines it built, the renderers it wrapped stages in, the nodes of its effects and the texture nodes of its masks; it ends every running transition as cancelled | the stages, the effects, a mask of `lumaMask()`, the mask stages, the `StageMask` objects an effect names |
| `StageMask` | lets go of its stage, leaves its slots and ends the transitions naming it as cancelled; the stage `StageMask.inWorldOf()` built | a stage handed in, which stays undisposed; the `scene` and the world stage of `inWorldOf()` |
| `Display` | its `WebGPURenderer` | a canvas handed in |
| `CameraRig` | detaches from the stage, which takes back its camera; ends a running move, whose promise resolves, and a lock-on, keeping no reference to its target; ends a flight, whose other rig goes back to its state | the stage, which a disposed rig leaves undisposed — and a disposed stage disposes no rig —, a camera or an `Object3D` it moved to or followed, and the transition and the anchors of a flight |
| `CameraProjection` | nothing; it has no `dispose()` | its source camera |
| `PickRegistry` | forgets its targets and occluders, takes its listeners off | the stages, anchors, hit objects, occluders, meshes and the `SpritePicker` |

The order of a teardown: the renderer first, then what it used.

```ts
sr.dispose(); // lets go of the stages, the pipeline and the builder
stage.dispose();
withBloom.dispose();
pipeline.dispose();
```

- A replaced `pipeline`, `outputRenderTarget`, `internalTargetPool` or builder is yours to
  dispose; so is the current one once no renderer uses it.
- Take a builder off its renderer — `buildOutputNode = undefined`, or dispose the renderer —
  before you dispose it: a renderer refuses a disposed builder and throws on its next rebuild with
  one it still holds. The same goes for a disposed pool.
- After `dispose()` a `StageRenderer` neither draws nor clears, `asPassNode()` throws, and a write
  to `pipeline`, `buildOutputNode` or `internalTargetPool` is ignored; another renderer refuses it
  as a child or a parent. A disposed `Stage2D` ignores `resize()`, `updateFrame()`, `renderTo()` and
  writes to `projection`, `camera` and `postProcess`, and `asPassNode()` throws.
- After `dispose()` every change of a `StageDirector` answers a cancelled `StageTransition` —
  `setStack()` and `setMask()` the director —, invalid arguments are refused as before, a write to
  `pipeline`, `buildOutputNode` and `renderOrder` is ignored, and `precompile()` resolves at once.
- A renderer that leaves the composed mode, or a stage that leaves a renderer, releases the GPU
  memory of the targets behind the pass nodes, but keeps the nodes: three.js allocates the memory
  again on the next draw that needs it.

## Pitfalls

- **Two frame loops.** A renderer with a host that you also call `renderTo()` on draws every frame
  twice.
- **A stage without a camera.** Nothing appears before the first `resize()` with an area — see
  [when the stage draws nothing](#when-the-stage-draws-nothing). A new projection drops the
  camera of the old one; a camera you assigned stays, and the new projection places it.
- **The camera jumps back.** The projection places the camera on every resize; moves of your own
  go into `OnStageUpdateFrame` — see [a camera that follows](#a-camera-that-follows).
- **A camera that ignores your writes.** A stage with a `CameraRig` draws with the camera of the
  rig, which writes it in every frame: a write into `rig.camera` holds for one frame, and an
  assignment to `stage.camera` is kept, not drawn with, until the rig goes. Move the camera through
  the rig — see [moving the camera](#moving-the-camera).
- **A flight that stands still.** A flight across a transition whose `outgoing` or `incoming` is
  `'freeze'` shows a still picture on that layer, not the flight: a frozen layer is neither updated
  nor drawn. The flight warns once, naming the stage; let both layers run.
- **A post-process that reads depth, under a lens change.** A `CameraRig` that moves between a
  perspective and an orthographic projection swaps the kind of the camera, and with it the way the
  depth is stored. Linearize it for the kind of `stage.camera` — see
  [perspective into orthographic](#perspective-into-orthographic).
- **One `CameraProjection` on two stages.** It remembers what it placed last, so the second stage
  finds the source placed and does not follow it. Give each stage a projection of its own; they may
  share the source camera.
- **Specs written, nothing happens.** A write to the specs needs `stage.needsUpdate = true`.
- **Clipped layers under an orthographic projection.** The camera sits `distanceToProjectionPlane`
  in front of the plane; a layer closer to it than `near` is not drawn.
- **Shared names in `renderOrder`.** Stages that share a listed name draw together at its
  position, and the renderer warns. Give them names of their own.
- **`ClearStage` under a composing pipeline.** Refused with a `TypeError`; it belongs to layers
  without a pipeline and to the whole-picture mode.
- **Mixed writers on the canvas.** One pipeline at the top composes everything — see
  [one writer per canvas](#one-writer-per-canvas); a root without a pipeline warns once when it
  draws a child with a pipeline, or a stage with a `postProcess`, beside other stages, and a
  renderer in the whole-picture mode for such a stage.
- **A clear color that is gone.** A stage with a `postProcess`, alone under a renderer without a
  pipeline, covers the clear of that renderer with its picture, which is transparent where its
  scene draws nothing. Give the scene a background, or let a `StageDirector` draw the stage: it
  composes over its clear color.
- **A post-process that keeps state.** One that holds the nodes of its last build in a closure
  breaks on the second stage it is assigned to. Make what a build needs inside `build()`, and
  release it through `onDispose()`.
- **Disposing a stage a renderer still holds.** A stage of your own without `OnStageDispose` goes
  out with `remove(stage)` first. A renderer that still lists it keeps its released pass node in
  the composition and throws on its next rebuild, in the middle of the frame loop. A `Stage2D`
  and a nested `StageRenderer` take care of this themselves.
- **One builder for two renderers.** Each rebuild of one releases the bloom of the other. One
  builder per renderer.
- **A layer that hides the stack below.** An effect that writes an alpha of 1 everywhere — the
  `bloom()` of three.js does — makes its layer opaque in a `StageDirector`, in a pipeline of a
  renderer as in a `postProcess` of a stage. Add the glow to the color of the layer and keep its
  alpha, raised to the brightest channel of the glow where that is brighter, so the halo shows
  where the layer draws nothing: `vec4(composed.rgb.add(glow.rgb), max(composed.a, min(max(glow.r,
  max(glow.g, glow.b)), 1)))`.
- **A stage that is a layer and a mask.** A director refuses it either way round, and so does a
  second director for a mask stage; give the mask its own stage.
- **Two scales on one mask stage.** A stage has one pass target, so a second mask on it with
  another `scale` is refused — also as the replacement of the first on a slot. Take the old mask off
  with `setMask(stage, undefined)`, then set the new one.
- **Masks after `setStack()`.** It makes new slots and drops every mask: set them again.
- **A new effect object per transition.** Each one builds a shader on its first use, and a shape
  compiled with one effect object does not match a transition with another. Beside the shapes
  `precompile()` compiled, the director keeps only the 16 it drew last, so a new object per
  transition builds a shader every time. Make the effects once and reuse them — in `precompile()`
  and in the transitions.

## Cheat sheet

### The classes

| class | role |
| --- | --- |
| `Display` | owns the `WebGPURenderer` and its canvas, drives the frame loop, measures the size — [display](display.md) |
| `Stage2D` | a `THREE.Scene` and a camera built by a projection; `IStage + IRenderable + IPassProvider`; `postProcess` gives it an effect of its own |
| `StagePostProcess` | the effect of one stage: `build({stage, pass, onDispose})` answers the node the stage draws |
| `StageRenderer` | a list of stages with order, clear and optional pipeline; a stage itself, so it nests |
| `OrthographicProjection` | a view without depth: everything as large as on the plane |
| `ParallaxProjection` | a view with depth: `getScaleFactor()`, `getParallaxFactor()` |
| `CameraProjection` | a view through a camera of your own — of a `.glb` —, its frame fitted `'contain'` or `'cover'`, followed when it moves |
| `ProjectionPlane` | the plane a camera looks at, four descriptions or a plane of your own |
| `CameraRig` | moves the camera of a `Stage2D`: `jump()`, `moveTo()`, `look()`, `reframe()`, `cancel()`, `track()`, `lerp()`, `step()`, `precompile()` — to a `CameraPose` in the frame of the projection, to another projection, as a dolly zoom where the kind changes, and to a camera or an `Object3D`, which it locks on to and follows, and along a track of keys whose progress `lerp()` sets; `CameraRig.across()` flies it through a transition of a `StageDirector` |
| `ClearStage` | clears depth (by default), color or stencil between two stages |
| `Canvas2DStage` | a 2D canvas on a sprite in a stage of its own |
| `RootRenderPipeline` | a `RenderPipeline` that adds up the passes of the stages |
| `StageRenderTargetPool` | one internal target for several renderers in the whole-picture mode |
| `createBloomOutputNodeBuilder()` | a ready-made `buildOutputNode`: the sum of the passes with a bloom on top |
| `StageDirector` | a stack of layers, changed through transitions — `show`, `hide`, `replace`, `push`, `pop`; `setMask()` masks a slot by a stage; `precompile()` builds the shaders of its shapes and draws layers once ahead; `{drawing: 'on-demand'}` draws only the frames that change, through its pacer `frames` |
| `StageTransition` | one change of the stack: `state`, `progress`, `finished`, `complete()`, `cancel()`, `reverse()` |
| `crossfade()`, `fade()`, `dipToColor()`, `wipe()`, `slide()`, `iris()`, `dissolve()`, `lumaMask()`, `pixelate()`, `matte()` | the transition effects; `matte()` is the one through a stage that lives |
| `createTransitionNode()` | the node of an effect, for a `buildOutputNode` of your own |
| `StageMask` | a stage bound as a mask: its picture says how much of a slot shows — `source`, `invert`, `scale`; `StageMask.inWorldOf()` for a mask in the world of a `Stage2D`; `setMask()`, `maskOf()` and the `mask` option of a `StageDirector`; `progress` and `progressNode` follow the transition whose effect names it (`masks`, `input.mask()`) |
| `createMaskNode()` | the node of a picture times the coverage of a mask, for a `buildOutputNode` of your own |
| `fitIntoRectangle()` | the arithmetic of the fit, for a layout of your own; `calculateAnchorOffset()` places the result in a container |

### The interfaces

| interface | members | for |
| --- | --- | --- |
| `IStage` | `name`, `resize(w, h, pixelRatio?)`, `updateFrame(now, dt, frameNo)` | anything a `StageRenderer` sizes and ticks |
| `IRenderable` | `renderTo(renderer)` | anything a `StageRenderer` draws |
| `IPassProvider` | `asPassNode(renderer)` | a stage under a composing pipeline |
| `IProjection` | `updateViewRect(w, h, pixelRatio?)`, `getViewRect()` with `offsetX` and `offsetY`, `projectionPlane`, `getScaleFactor()`, `createCamera()`, `updateCamera()`, `needsPlacement?(camera)` | a projection of your own for a `Stage2D` |
| `IStageRendererHost` | `onResize`, `onRenderFrame`, `onRestart?`, `isDisposed?` | the frame loop that drives a `StageRenderer` |

### The modes

| mode | set up as | the picture |
| --- | --- | --- |
| layers | no `pipeline` | every stage straight into the target, one over the other |
| whole picture | `pipeline` = a `RenderPipeline`, no `buildOutputNode` | all stages into one internal target, the pipeline on its texture |
| composed | `pipeline` + `buildOutputNode`, or a `RootRenderPipeline` | one pass per stage, composed in TSL |
| nested pipelines | nested renderers with a pipeline each, under a composing parent | an effect per layer, composed once at the top |
| an effect on one stage | `postProcess` of a `Stage2D` | the stage with its effect: as a layer of a director, under a composing pipeline, or alone in its renderer |
| a stack of layers | a `StageDirector` | every layer into a target of its own, the slots composed bottom to top with their transitions |

### The defaults

| setting | default |
| --- | --- |
| projection specs | `{fit: 'fill'}` |
| `distanceToProjectionPlane` | `100` orthographic, `300` parallax |
| `near`, `far` | `0.1`, `100000` |
| `CameraProjection` | `fit`: `'contain'`; `aspect`, `near`, `far`: the source's |
| `CameraRig` | `pitchLimit`: 85° (`Math.PI * 85 / 180`), `easing`: `'ease-in-out'`; for an `Object3D` target `offset`: `[0, 0]` at the distance of the current pose, `smooth`: `0`; a camera target fitted `'contain'`; `CameraRig.across()`: `easing` `'linear'`, `to` the shot the rig of `to` holds, no anchors — the two worlds share their coordinates |
| `CameraMoveOptions` | `focus`: the distance to the projection plane, `depth`: the visible height at the focus plane |
| `CameraPose` | the rest's: `position` and its distance, `look` `{yaw: 0, pitch: 0}`, `zoom` `1` |
| `StageRenderer#clear` | `false` |
| `StageRenderer#clearAlpha` | `1` |
| `clearColorBuffer`, `clearDepthBuffer`, `clearStencilBuffer` | `true` |
| `StageRenderer#renderOrder` | `'*'`: the order of `add()` |
| `ClearStage` | `{depth: true}`, name `'clear'` |
| `Canvas2DStage` fit | `'contain'` |
| `createBloomOutputNodeBuilder()` | `strength: 1`, `radius: 0`, `threshold: 0` |
| `StageMask` | `source: 'alpha'`, `invert: false`, `scale: 1` |
| `matte()` | `mode: 'coverage'`, `softness: 0.05` (`'threshold'` only) |
| a transition of `StageDirector` | one shared `crossfade()`, `0.5` s with an effect and `0` without, `'ease-in-out'`, no delay |
| `outgoing`, `incoming`, `below` | `'run'` |
| `StageDirector` options | `drawing: 'continuous'`, `verify: false` |
