# Proposal: drawing on demand — a `FramePacer` that draws a frame only when the picture changed

Status: **phases A to D implemented** — see [`docs/display.md`](../display.md), "Drawing on
demand", the cheat sheet "Drawing on demand" and the reference "The steady stride", and
[`docs/stages.md`](../stages.md), "A director that draws on demand"; the lookbook demo
`drawing-on-demand`; the Vitest specs `src/display/FramePacer.spec.ts`,
`src/display/untilSettled.spec.ts`, `src/display/hot-path-allocations.frame-pacer.spec.ts`,
`src/stage/StageDirector.onDemand.spec.ts`, `src/stage/StageDirector.verify.spec.ts`,
`src/texture/textureArrivals.spec.ts`, `src/display/AdaptiveResolution.spec.ts`,
`src/stage/StageDirector.adaptiveResolution.spec.ts`,
`src/display/pacedDisplays.spec.ts` and `src/stage/hot-path-allocations.director.spec.ts`; the
browser tests `packages/twopoint5d-testing/test/display-drawing-on-demand.test.js` and
`packages/twopoint5d-testing/test/stage-director-drawing-on-demand.test.js`. Phases B to D (§7 to
§9) were the binding spec of the work on [issue #59](https://github.com/spearwolf/twopoint5d/issues/59);
the tests that hold them are listed in §11.4 to §11.6. Checked by hand: Safari on macOS under
WebGPU and WebGL 2, and Safari on the iPhone in the iOS simulator under WebGL 2 (§2); open: Safari
on a device with iOS, WebGPU there, and Firefox under WebGPU (§14). From
[issue #52](https://github.com/spearwolf/twopoint5d/issues/52), which splits into
[#58](https://github.com/spearwolf/twopoint5d/issues/58) (phase A) and
[#59](https://github.com/spearwolf/twopoint5d/issues/59) (phases B to D).

The frame loop of a `Display` runs at the rate of the screen, and a `StageRenderer` on it draws
every frame — also the ten thousandth frame of a title screen on which nothing moves. Drawing on
demand keeps the loop and takes the draw out of it: `updateFrame()`, `OnStageUpdateFrame`,
transitions and every listener keep pace with the clock, but the renderer draws a frame only when
something in the picture has changed. The canvas keeps the last picture it was given, so a frame
that draws nothing looks the same as one that draws an unchanged scene.

The idea is proven in a consumer of the library, a point-and-click game on one `Display` and one
`StageDirector` driven by hand. Measured there on Chromium, WebGPU and WebGL 2: the CPU share of
the page falls from 0.109 to 0.010 on a title screen that stands still (no frame drawn), and from
0.21 to 0.16 in a room with a lasting animation (30 frames drawn per second instead of 60);
pictures taken at the same moment are identical to continuous rendering. Continuous rendering
stays the default of the library.

## 1. Goal

| who | what they get | § | phase |
| --- | --- | --- | --- |
| an app with a scene that mostly stands still — a menu, a map viewer, a point-and-click room | a `FramePacer` beside a renderer driven by hand: the frame handler asks `shouldDraw()` and draws only then | 4, 6 | A |
| a building block that moves something — a camera rig, a particle emitter, animated layers | one vocabulary to answer in: a `FrameStep` that returns a `Motion` | 3 | A |
| an animation that never ends — a fire, a pendulum | `'steady'`: drawn at 30 frames per second on every screen, as long as nothing else moves | 5.3 | A |
| a test or a debug HUD | the counters `frames` and `draws` | 4.1 | A |
| an app on a `StageDirector` | `drawing: 'on-demand'`: the director owns a pacer (`director.frames`, `hold()`) and invalidates for everything it knows about | 7 | B |
| an app with `AdaptiveResolution`, `maxFps`, shader animations or temporal post-processing | `AdaptiveResolution` that judges drawn frames only; the guide's rules for `time` and temporal post-processing | 8 | C |
| every user of the feature | `verify: true`: a warning, naming the layer, when a skipped frame would have changed the picture | 9 | D |

## 2. The premise: a canvas keeps its picture

The whole feature rests on one behaviour of the platform: a canvas whose frame presents nothing
goes on showing the last picture presented.

- **WebGPU.** A frame presents the texture `getCurrentTexture()` handed out. A frame in which the
  renderer draws nothing asks for none, and the compositor keeps the picture of the frame before.
- **WebGL 2.** Without `preserveDrawingBuffer`, the drawing buffer is cleared after it was
  presented — but a frame that draws nothing presents nothing, and the compositor keeps the buffer
  it was handed last.
- **A resize** of the drawing buffer clears the canvas under both. The frame after a resize has to
  draw (§4.2).

`packages/twopoint5d-testing/test/display-drawing-on-demand.test.js` holds it with screenshots of
the page, the one way to read what the compositor shows instead of what the drawing buffer holds:
after 40 frames that drew nothing, the canvas still shows the picture; a change nobody reported
does not reach it — the control that a screenshot shows the canvas and not a picture drawn for the
screenshot; after a change and an `invalidate()`, it shows the same as a display that draws every
frame; after a resize it shows the picture again. The test passes under the four launchers of the
browser tests — Chromium under WebGPU and under WebGL 2, Firefox under WebGL 2 and Playwright's
WebKit under WebGL 2, all headless on Linux. Not held by a test: Safari on macOS and on iOS, and
Firefox and WebKit under WebGPU, which the launchers do not offer.

Safari was checked by hand instead, on 2026-12-11: the set-up of the test on a page of its own,
the same four cases, and a counter the page wrote into the DOM with every frame, so the compositor
went on composing the page while the canvas presented nothing.

- **Safari on macOS** — Safari Technology Preview 27.0 on macOS 26.7.1, an Apple M1, at a device
  pixel ratio of 2 — keeps the picture under WebGPU and under WebGL 2 without
  `preserveDrawingBuffer`: it still stood after more than 3000 frames that drew nothing under
  WebGPU and after more than 900 under WebGL 2, the change nobody reported did not reach it, a
  change with an `invalidate()` drew one frame and showed, pixel for pixel, the picture of a
  display that draws every frame, and a resize drew one frame without a report. Read from the
  screenshots of `safaridriver`; a capture of the screen itself was not to be had, so the control
  case stands for the screenshot showing the canvas.
- **Safari on the iPhone** — an iPhone 17 under iOS 27.0 in the iOS simulator, at a device pixel
  ratio of 3 — passes the same four cases under WebGL 2, read from screenshots of the simulated
  screen. The simulator hands out no WebGPU adapter — `requestAdapter()` answers `null` — and
  three falls back to WebGL 2 there, so it says nothing about WebGPU on an iPhone.

WebGPU needs a secure context, which a page served over plain HTTP under a host name of the
network is not: the page reached both Safaris as `localhost`, through a reverse tunnel of SSH
(`ssh -R`) from the Mac to the dev server. §14 keeps what is still open.

## 3. The frame-step contract

### 3.1 `Motion`

```ts
export type Motion = boolean | 'steady' | undefined;
```

What a piece of code says about the picture after it ran:

| answer | meaning | the pacer |
| --- | --- | --- |
| `false`, `undefined`, nothing | nothing it shows has changed | draws nothing for it |
| `true` | it moved something visible | draws the next frame that asks — for a step, the frame it ran in (§3.3) |
| `'steady'` | it animates on and on | draws at the steady rate (§5.3) while nothing asks for more |

The three form an order — nothing, steady, full — and several answers in one frame add up to the
highest. Any other truthy value counts as `true`: an answer the pacer does not know draws rather
than freezes.

### 3.2 `FrameStep`

```ts
export type FrameStep = (frame: DisplayEventProps) => Motion | void;
```

A frame step is a function the pacer runs once per frame, with the props of the frame, and whose
answer it takes as a report. It is the shape every building block that moves something answers
in: the `step()` of a camera rig answers whether the camera moved, a particle emitter answers
`'steady'` while it is busy, a set of animated layers answers whether one of them changed. A block
ships an adapter of this shape and needs to know nothing else of the pacer.

The `CameraRig` is the first block that does (`src/stage/CameraRig.ts`, proposal
[`camera-rig.md`](camera-rig.md) §3.4): `pacer.onFrame((frame) => rig.step(frame.deltaTime), stage)`.
Its `step()` answers `true` in every frame whose resolved shot differs from the one written before,
the frame a move arrives in included, so it needs no `untilSettled()`; the write itself happens in
`Stage2D#updateFrame()`, not in the step, so a stage the pacer does not draw is not written to. The
guide has it under "A camera that moves" in [`display.md`](../display.md); a Vitest case of
`src/stage/CameraRig.spec.ts` holds it against a real `FramePacer`.

`StageArt` is the second (`src/stage-art/StageArt.ts`, proposal
[`stage-art-layers.md`](stage-art-layers.md) §3.6): `pacer.onFrame(() => { …pose the layers…;
return art.takeChanged(); }, stage)`. `takeChanged()` answers `true` when a shown layer changed a
field of its pose to another value, turned from shown to hidden or back, or changed its place in the
stack, and starts over; the art writes in the step itself, so the step reports what it writes
(§3.5). A pose that leaves a layer as it was, and a hidden layer that moves, answer `false`. The
guide has it under "Painted layers that move" in [`display.md`](../display.md) and "Drawing on
demand" in [`stage-art.md`](../stage-art.md).

### 3.3 A report draws the next frame that asks

A report — the answer of a step, `report()`, `invalidate()` — stays pending until the next
`shouldDraw()` that answers `true`, and that draw takes every pending report with it. A report
that comes in before the frame handler asks draws this frame, one that comes in after it draws
the next.

The steps of a frame always come in before the ask: `shouldDraw(frame)` runs them itself where
the subscription of the pacer has not run them for that frame yet, and the subscription leaves
them out for a frame `shouldDraw()` has run them for. So what a step moves in frame N is on the
canvas with frame N, whichever of the pacer and the frame handler subscribed first. Only a
`report()` or an `invalidate()` after the ask — from an event handler, a promise — draws with the
next frame. The pacer tells frames apart by their props object and its `frameNo`: a `Display`
hands every event props of its own, and a host that hands one object again counts `frameNo` in
it.

### 3.4 The end of a motion: `untilSettled()`

```ts
export function untilSettled(): (moving: boolean) => boolean;
```

A step that sets its pose from the clock usually knows whether its motion is still running. In
the frame the motion comes to rest it writes the end pose and answers "not moving" — and the end
pose is never drawn. `untilSettled()` hands out a function with one frame of memory: it answers
`true` while its argument is `true`, and once more in the frame its argument turns `false`. Every
motion gets a function of its own.

A transition of a `StageDirector` has the same edge: the frame handler reads whether a transition
runs *before* `updateFrame()`, so the frame the transition ends in still draws (§6).

### 3.5 A step reports what it writes itself

A step that reads state set elsewhere and writes it into the scene only in its own frame has to
report the change itself. An `invalidate()` at the place the state was set may come a frame too
early: it draws the picture before the step wrote into it, and nothing draws the frame after.

## 4. API (phase A)

Module `display`, exported through `src/display/public-api.ts`: `FramePacer`
(`src/display/FramePacer.ts`), `untilSettled` (`src/display/untilSettled.ts`) and the types
`Motion`, `FrameStep`, `FramePacerSource`, `FramePacerOptions`. No file of it imports three.js or
the `stage` module.

### 4.1 `FramePacer`

```ts
export class FramePacer<TStage extends object = object> {
  static readonly DefaultSteadyFps = 30;

  constructor(source: FramePacerSource, options?: FramePacerOptions<TStage>);

  /** Runs `step` once per frame; its answer is a report. Returns the unsubscribe. */
  onFrame(step: FrameStep, stage?: TStage): () => void;
  /** What something outside a step moved, with the meaning of a step's answer. */
  report(motion: Motion | void): void;
  /** Something changed: the next frame draws. The same as `report(true)`. */
  invalidate(): void;
  /** Asked once per frame, before the draw. `busy` forces the draw. */
  shouldDraw(frame: DisplayEventProps, busy?: boolean): boolean;

  readonly steadyFps: number;
  readonly frames: number; // the calls of shouldDraw()
  readonly draws: number;  // those it answered with true

  readonly isDisposed: boolean;
  dispose(): void;
}
```

- **`onFrame(step, stage?)`** — `stage` is an opaque key: with it, the answer of the step counts
  only while `live(stage)` answers `true` (§5.4). Its type is the type parameter of the pacer,
  which the `live` option infers — `{live: (stage: IStage) => !director.isFrozen(stage)}` makes a
  `FramePacer<IStage>` —, so the module names no stage type and a step cannot be registered with
  a key `live` does not know. The step itself runs every frame either way, so
  its state keeps pace with the clock. One function registered twice runs twice, and each
  registration has an unsubscribe of its own. A step registered while the steps of a frame run
  first runs in the next frame; one unsubscribed while they run does not run any more, in this
  frame included.
- **`shouldDraw(frame, busy?)`** — the one question of a frame handler. It counts the frame,
  measures the cadence of the frames from `frame.rawDeltaTime` (§5.3) and answers whether to
  draw. `busy` is for what the caller knows without a step: a running transition, a stage being
  prepared. A draw that `busy` forces takes the pending reports as any draw does. Call it once per
  frame; a frame handler that does not ask leaves every report pending.
- **A new pacer has a report pending**: the first frame draws.
- **`frames` and `draws`** — for a test ("a silent room draws nothing"), a debug HUD, and the
  specs of every later phase.

### 4.2 The source

```ts
export interface FramePacerSource {
  onRenderFrame(listener: (frame: DisplayEventProps) => unknown): () => void;
  onResize?(listener: (frame: DisplayEventProps) => unknown): () => void;
  onRestart?(listener: (frame: DisplayEventProps) => unknown): () => void;
  readonly isDisposed?: boolean;
}
```

A `Display` is one, structurally, and so is every `IStageRendererHost`. The pacer subscribes in
its constructor and gives every subscription back in `dispose()`:

- **`onRenderFrame`** runs the steps.
- **`onResize`**, where the source has it, invalidates: a resize clears the canvas (§2), and a
  frame handler that forgot to wire it would show an empty canvas until something else moves. A
  `Display` hands its current size to a new listener right away; that is one more report on a
  pacer that has one pending anyway.
- **`onRestart`**, where the source has it, invalidates: a display back from a pause — a hidden
  tab, a canvas out of the viewport — may have lost the picture of its canvas.

The pacer takes no order among the listeners of a frame for granted (§3.3). On a `Display` a pacer
built before the frame handler subscribes runs its steps from its subscription, one built after
it runs them from `shouldDraw()`; either way they have run before the handler draws.

### 4.3 The options

```ts
export interface FramePacerOptions<TStage extends object = object> {
  /** The frames per second `'steady'` draws at. Default `FramePacer.DefaultSteadyFps`, 30. */
  steadyFps?: number;
  /** Whether `stage` is drawn live. Default: every stage is. */
  live?: (stage: TStage) => boolean;
}
```

Both are read once, by the constructor.

### 4.4 Refusals

In the message format of the library (`AGENTS.md`, "Error and warning messages"):

- `new FramePacer(): source must have an onRenderFrame() method, got …` — a `TypeError`;
- `new FramePacer(): the source handed to the constructor has been disposed` — an `Error`, for a
  source whose `isDisposed` is `true`: its frames never come, and a pacer on it would look alive
  and run no step;
- `new FramePacer(): steadyFps must be a finite number above 0, got …` — a `RangeError`, through
  `assertPositiveFinite()`;
- `new FramePacer(): live must be a function, got …` — a `TypeError`;
- `FramePacer#onFrame(): step must be a function, got …` — a `TypeError`.

The refusals come before the first subscription. A source that throws while the pacer subscribes
holds nothing of it: the pacer gives back what it had subscribed, and an unsubscribe that throws
there joins the error of the source in an `AggregateError`.

### 4.5 After `dispose()`

`dispose()` gives the subscriptions back to the source and lets go of every step; the source
stays the caller's. It is idempotent. Afterwards, by the rules of
[`resource-lifecycle.md`](../resource-lifecycle.md) §3:

- `shouldDraw()` answers `true` and counts nothing: a pacer that paces nothing lets every frame
  draw, so a frame handler that outlives its pacer never freezes the picture;
- `report()` and `invalidate()` do nothing;
- `onFrame()` throws `FramePacer#onFrame() is not available: this pacer has been disposed` — it
  promises a step that runs, and none ever would;
- an unsubscribe handed out before does nothing;
- `frames`, `draws` and `steadyFps` answer what they held.

An unsubscribe of the source that throws does not keep the others from being called; the errors
come out of `dispose()` once the pacer is down, one unchanged, several as an `AggregateError`.

### 4.6 Against the pacer of the reference consumer

The consumer of issue #52 migrates onto this API (phase B); what differs from its own pacer:

| reference | here | why |
| --- | --- | --- |
| `shouldDraw(busy, now)`, `now` from `display.frameLoop.now` in milliseconds | `shouldDraw(frame, busy?)` | the frame handler has the props of the frame already; `rawDeltaTime` is the gap of the frames the loop emits, so the stride is right under `maxFps` without a rule of its own (§8), and a host that is no `Display` needs no `frameLoop` |
| steps run "after the draw", by the order of the subscriptions | the steps of a frame run before `shouldDraw()` answers for it, whatever the order of the subscriptions | §3.3 |
| `STEADY_FPS` | `FramePacer.DefaultSteadyFps` | the defaults of the module are statics of their class, as `Display.DefaultMaxPixelRatio` |
| the frame handler invalidates on resize and restart | the pacer does, on a source that has the two | §4.2 |
| a stride that follows the average of the frame gaps directly | the same stride, moved only by a pick that lasts 30 frames | §5.3: at 144 Hz the ratio lies 1 % from the edge between two strides |
| — | `dispose()`, `isDisposed`, the refusals of §4.4 | the rules of the library |

`hold()`, the ref-counted busy of the consumer's wish list, comes in phase B, on the pacer (§7.5);
in phase A, `busy` is an argument.

## 5. How the pacer decides

### 5.1 State

Two flags and a handful of numbers, no object per frame:

- `full` and `steady` — the pending reports; `full` starts `true`;
- `sinceDraw` — the frames asked about since the last draw;
- `frameMs` — the average gap between two frames, `0` until the first gap is measured;
- `stride` — every how many frames `'steady'` draws, `0` until `frameMs` is known;
- `strideDoubt` — the measurements in a row that picked another stride than the one that stands;
- `frames`, `draws`.

### 5.2 `shouldDraw()`

```text
if the steps have not run for this frame: run them, and mark the frame (§3.3)
frames += 1
measure the gap of this frame (§5.3)
sinceDraw += 1
draw = busy or full or (steady and sinceDraw >= max(1, stride))
if draw: full = steady = false, sinceDraw = 0, draws += 1
```

A `'steady'` that comes in after a long silence draws with the next frame — `sinceDraw` has run
far past the stride —, and a `'steady'` that was reported once and never again still draws once,
at its stride: the last state of an animation that ended reaches the canvas.

### 5.3 The steady stride

`'steady'` draws every n-th frame. The stride follows the screen, so that 30 frames per second
are 30 on every refresh rate:

- **The gap** of a frame is `frame.rawDeltaTime`, in milliseconds — the time since the frame the
  loop emitted before, pauses of the display not counted; where the props carry no finite
  `rawDeltaTime`, `deltaTime` stands in, as in `FixedFrameLoop`. A gap of 0 or less (the first
  frame, a frame rendered during a pause) and a gap of 250 ms and more (a hidden tab, a
  breakpoint — no frame rate) measure nothing.
- **`frameMs`** is the exponential average of the gaps, smoothing 0.1; the first gap sets it.
- **The ratio** `r = (1000 / steadyFps) / frameMs`, and the stride a measurement picks is
  `floor(r + 0.25)`, at least 1: a screen may be a quarter of a frame too slow for a stride and
  still gets it.
- **A pick has to last.** The first measurement sets the stride. Afterwards the stride moves only
  once 30 measurements in a row have picked another one than the one that stands, and it moves to
  the pick of the thirtieth.

| screen | ratio at 30 fps | stride | drawn per second |
| --- | --- | --- | --- |
| 60 Hz | 2.0 | 2 | 30 |
| 75 Hz | 2.5 | 2 | 37.5 |
| 90 Hz | 3.0 | 3 | 30 |
| 100 Hz | 3.33 | 3 | 33.3 |
| 120 Hz | 4.0 | 4 | 30 |
| 144 Hz | 4.8 | 5 | 28.8 |
| 165 Hz | 5.5 | 5 | 33 |
| 240 Hz | 8.0 | 8 | 30 |
| `maxFps: 30` on any screen | 1.0 | 1 | 30 |

The stride of a 144 Hz screen stands 1 % from an edge — `r = 4.8`, and below 4.75 the pick is 4 —,
so the jitter of single frames, or timestamps a browser rounds, would flip a fire between 28.8 and
36 frames per second from one frame to the next. A pick that has to last ends that: jitter crosses
the edge for a frame or two, never for thirty. A few dropped frames in a row do not move the
stride either.

The rule goes by time and not by a band around the ratio, because a band keeps what the average
passed on its way: a first frame of 100 ms — the shaders compile — starts the average far off,
the ratio climbs through the band of stride 4 on its way to 4.8, and a band of ±0.1 around the
edges would hold it there, at 36 frames per second on one start and 28.8 on the next. With the
rule the stride ends where the average ends, whatever the start: a change of regime — a slow
start, a new screen, a new `maxFps` — reaches its stride some 30 frames after the average has
arrived.

Until the first gap is measured the stride counts as 1: `'steady'` draws every frame rather than
guess a screen.

### 5.4 Stages that are not live

A stage behind an overlay keeps its picture: the director draws it from its pass memory, not
anew. The steps of such a stage run on, but nothing they move reaches the canvas, so their answers
draw nothing: the answer of a step registered with a `stage` counts only if `live(stage)` answers
`true` in that frame. `live` is asked only for a step that reports something. The stage comes back
through a change of the stack, and that change invalidates — by hand in phase A (§6), by the
director in phase B, where `live` is whether the stage is in its stack and not frozen (§7.1).

`report()` and `invalidate()` name no stage and always count.

### 5.5 A step that throws

Every step of the frame runs, also behind one that throws; the errors come out of the frame
listener afterwards, one unchanged, several as an `AggregateError`
(`FramePacer: more than one frame step threw`). A frame in which a step threw invalidates: what
the step wrote before it threw is unknown, and a picture that may be stale is drawn anew.

### 5.6 The hot path

`shouldDraw()` and the run of the steps allocate nothing per frame: the steps live in an array of
records built by `onFrame()`, the run walks it by index, an unsubscribe during the run marks its
record and the array is compacted after the run, and the array of errors exists only in a frame
that throws. `src/display/hot-path-allocations.frame-pacer.spec.ts` holds both.

## 6. By hand: a director without a host

Phase A is used with a `StageRenderer` or a `StageDirector` that has no host, driven from a frame
handler — the guide has the program under "Drawing on demand" in [`display.md`](../display.md):

```ts
const director = new StageDirector(); // no host
const frames = new FramePacer(display, {live: (stage: IStage) => !director.isFrozen(stage)});

display.onRenderFrame((frame) => {
  const transitioning = director.transitions.length > 0; // read before updateFrame()
  director.resize(frame.width, frame.height, frame.pixelRatio);
  director.updateFrame(frame.now, frame.deltaTime, frame.frameNo); // always
  if (frames.shouldDraw(frame, transitioning)) director.renderTo(frame.renderer);
});
```

What the app invalidates itself in phase A, because the pacer cannot know of it: every change of
the stack and of the scene outside a step, a texture that finished loading, a state change of the
app. The resize and the restart are the pacer's (§4.2).

## 7. Phase B — the director integration

An option of the hosted renderer, and a pacer every director owns:

```ts
const director = new StageDirector(display, {drawing: 'on-demand'}); // default 'continuous'
director.frames.onFrame(step, stage); // the pacer the director owns
director.frames.invalidate();
const release = director.frames.hold(); // busy until released
```

### 7.1 API

Module `stage`, exported through `src/stage/public-api.ts`:

```ts
export type StageDirectorDrawing = 'continuous' | 'on-demand';

export interface StageDirectorOptions {
  /** `'continuous'` draws every frame, as always; `'on-demand'` asks the pacer. Default `'continuous'`. */
  drawing?: StageDirectorDrawing;
  /** The verify mode of §9. Only with `drawing: 'on-demand'`. Default `false`. */
  verify?: boolean;
}

new StageDirector(parent?: StageRendererParentType, options?: StageDirectorOptions);

director.frames: FramePacer<IStage>; // live: the stage is in the stack and not frozen
director.drawing: StageDirectorDrawing;
```

- **`director.frames` always exists.** Every director owns its pacer, in `'continuous'` mode too;
  `drawing` only decides whether the director asks it. A building block registers its frame step the
  same way in both modes, and an app can switch the option without touching a block. `live(stage)`
  answers whether the director draws the stage: it is a layer or a mask stage of the director — a
  layer a transition brings or takes away included — and not frozen. A step registered for a frozen
  layer, or for a stage that is not in the stack yet or any more, draws nothing (§5.4). The steps run from
  the frames of a host (§7.3): a continuous director under a parent `StageRenderer` is drawn by the
  parent's `updateFrame()` and `renderTo()`, gets no frame of a host and runs no steps — an app
  registers them on the director at the top.
- **`FramePacer#hold(): () => void`** and **`FramePacer#holds`** come with this phase (§7.5).
- Both options are read once, by the constructor. The pacer is disposed with the director.
- **Refusals**, in the message format of the library:
  - `new StageDirector(): the options must be an object, got …` — a `TypeError`, for options that
    are given and are no object;
  - `new StageDirector(): drawing must be 'continuous' or 'on-demand', got …` — a `TypeError`;
  - `new StageDirector(): verify must be a boolean, got …` — a `TypeError`;
  - `new StageDirector(): verify takes drawing: 'on-demand'` — an `Error`: a director that draws
    every frame has no skipped frame to verify;
  - the host requirement of §7.2.

A refusal comes before the director holds anything, and the object keeps what it held.

### 7.2 On demand needs a host

A director with `drawing: 'on-demand'` refuses a parent `StageRenderer`, in the constructor, in the
`parent` setter and `attach()`, and in `StageRenderer#add()` of the parent — so also as a layer of
another director: the parent draws its children every frame anyway, and the steps of the director
would never run. `add()` asks an internal parent guard the director installs on itself
(`StageRendererInternals.guardParent()`) before the child leaves its holder. The message is

`StageDirector: a director that draws on demand needs a host such as a Display, not a parent StageRenderer`

and the director keeps its holder. A `Display`, or any `IStageRendererHost`, is the host. Without
any holder the director draws whenever `renderTo()` is called — it is the by-hand setup of §6, with
a `FramePacer` of the app's own.

### 7.3 The frame of a hosted director

The host link hands every frame of its host to the director through `StageRenderer#frameFromHost()`,
a protected hook phase B adds to the base, whose default is `updateFrame()` and then
`renderTo(frame.renderer)`. Phase B adds two more protected hooks beside it: `restartFromHost()`
(§7.4) and `pictureChanged()` (§7.4). None of the three is public API. The director overrides
`frameFromHost()`:

```text
busy = a transition runs
    or frame.renderer is not the renderer drawn last
    or frame.display.frameLoop.frameNo has not moved         // an app's Display#renderFrame()
       since the director's last frame
updateFrame(now, deltaTime, frameNo)                         // always, as in continuous mode
the steps of the pacer run                                   // the pacer's own listener
if drawing === 'continuous' or frames.shouldDraw(frame, busy):
    renderTo(frame.renderer); remember the renderer
```

- **`busy` is read before `updateFrame()`**: the frame a transition ends in still draws, the edge
  `untilSettled()` closes for a step (§3.4, §6). The same read makes the first frame under a new
  renderer draw — the canvas of a renderer that has not drawn yet is empty.
- **A frame the loop did not emit** is `Display#renderFrame()`, called by the app for a screenshot
  or a capture. It draws, whatever the pacer says: whoever asks for a frame by hand wants to see
  one. The director tells the two apart by the loop: a frame the loop emitted has moved
  `frame.display.frameLoop.frameNo` since the director's last frame, and one in which it has not
  moved is the app's. The director does not compare `frame.frameNo` with the loop's: `Display`
  counts its `renderFrame()` calls in its own `frameNo` as well, so after the first screenshot the
  two would stay apart for good. Props that carry no display with a `frameLoop` — a host of the
  app's own — count every frame as one of the loop. `precompile()` and `SpritePicker#pick()` are no
  frames (§8.7).
- **The steps run before the ask** (§3.3), so what a step moves in frame N is on the canvas with
  frame N. `updateFrame()` runs before both, so a report from one of its listeners counts for the
  same frame (§7.6).
- **A continuous director never asks `shouldDraw()`**, so its counters stay at 0; its steps run all
  the same: the pacer is there for the blocks, and the draw is not its business.
- **The pacer follows the host.** The pacer's source is an internal adapter the director feeds from
  `frameFromHost()`. A director that moves from one display to another runs its steps from the
  frames of the new one, and the old display no longer sees the pacer (§8.1).

### 7.4 What invalidates by itself

The director invalidates for everything it knows about. The mechanism is the same for the whole
tree of renderers: `StageRenderer` has a protected `pictureChanged()`, added in phase B, that every
source below calls;
by default it forwards to a parent `StageRenderer`, so a nested renderer reaches the director at the
top, and the director's override is `frames.invalidate()`.

| source | mechanism |
| --- | --- |
| a change of the stack — `show`, `hide`, `replace`, `push`, `pop`, `setStack` — and of the layers — `add`, `remove` | `#slotsChanged()` of the director; `add()` and `remove()` of the base call `pictureChanged()` as well |
| `setMask` and every change of a mask | `#slotsChanged()` where the path ends in it, an explicit `frames.invalidate()` in every path of `DirectorMasks` that does not |
| `freeze`, `run` | `#setFrozen()`: a layer that runs again, or that freezes, changes what the frame shows |
| `setClearColor()` and `clearColor` | `pictureChanged()` of the base |
| `pipeline`, `buildOutputNode`, `invalidateOutputNode()` | `pictureChanged()` of the base |
| `outputRenderTarget` | `pictureChanged()` of the base |
| `renderOrder` | `pictureChanged()` of the base |
| `resize()` to a new size; `resolutionScale` of the display, as far as it reaches the director as a resize | `pictureChanged()` of the base; the same size is no change. A resize clears the canvas (§2) |
| a stage's `OnStageAfterCameraChanged`, `OnStageAfterSceneChanged`, `OnStageAfterPostProcessChanged` | the base listens, as it does for its stages today, and calls `pictureChanged()`; the director's own listener of the post-process event stays |
| a stage's `OnStageCameraPlaced` | the base listens: the placement of a `CameraProjection` (§7.6) |
| a running transition | `busy` (§7.3) — every frame, the one it ends in included |
| the restart of the host | the host link subscribes `onRestart` where the host has one and calls `restartFromHost()` (protected, a no-op by default); the director invalidates. A host without `onRestart` is taken. The link gives the subscription back when the director leaves the host |
| a new renderer | `busy` (§7.3) |
| a frame the loop did not emit | `busy` (§7.3) |
| a texture of the library that arrives | the internal broadcast of §7.7 |
| the answer of a frame step | `frames.onFrame()` (§3.2) |

A change that no row names is the app's: a state change of its logic, the loader of its own, the
scene it edits outside a step. It calls `frames.invalidate()` (§13).

### 7.5 `hold()`

```ts
class FramePacer {
  /** A hold keeps every frame drawing until released. Ref-counted: the holds add up. */
  hold(): () => void;
  /** The holds that are not released yet. */
  readonly holds: number;
}
```

`hold()` is the ref-counted `busy` of the consumer's wish list (§4.6): the busy phases of an app — a
camera move, a stage being prepared — without a flag threaded into the frame handler. `shouldDraw()`
takes `holds > 0` as `busy`, and a draw it forces takes the pending reports as any draw does. It
lives on `FramePacer` and not on the director, so the by-hand setup of §6 has it too.

The release is idempotent: called twice, it counts once; called after `dispose()` of the pacer, it
does nothing and throws nothing. `hold()` on a disposed pacer hands out a release that does
nothing, and `holds` answers what it held (§4.5).

### 7.6 `OnStageUpdateFrame` and the placement of a projection

- **`OnStageUpdateFrame` gets no new API.** Its listeners change the scene and cannot report by the
  event. `updateFrame()` runs before the director asks the pacer (§7.3), so a listener that moves
  something calls `director.frames.invalidate()` — or `report()` — and that very frame draws. A
  frame step is the preferred form, because it answers in the vocabulary of §3.1 and, with a
  `stage`, is silent while the layer is frozen; the guide says so.
- **The placement of a `CameraProjection`** (see [`camera-rig.md`](camera-rig.md) §3.6) is a source
  of invalidation. A source camera that is animated moves the stage camera without a rig, in the
  frame in which `IProjection#needsPlacement()` answers `true` (§3.8 there), and nothing reports that
  to a pacer. `Stage2D` announces such a placement with `OnStageCameraPlaced`, and the base turns it
  into `pictureChanged()` (§7.4), so the director invalidates for the placement of the stages it
  draws, as it does for a rig's `step()` answering `true` through the frame step.

### 7.7 Texture loading

The loads of the library invalidate through an internal broadcast: `TextureResource` announces a
texture that arrived and `TextureFactory` the result of `load()` and `loadAsync()`; the director
subscribes in its constructor and gives the subscription back in `dispose()`. The broadcast is
internal (`src/texture/textureArrivals.ts`), not in any `public-api.ts`; a listener that throws does
not keep the others from hearing the arrival, and its error goes to `console.error`, not to the
loader.

**There is no chaining into `DefaultLoadingManager`.** Hooking `onProgress` of a three.js global is
a side effect the library does not take. The loaders of the app — a `GLTFLoader`, a
`TextureLoader` of its own — call `frames.invalidate()` when their result reaches the scene.

### 7.8 After `dispose()`

`dispose()` of the director disposes `director.frames`: its subscriptions are given back, an
outstanding release of a `hold()` does nothing, and the link that records what each frame drew
(§8.1) is cut. The rest follows [`resource-lifecycle.md`](../resource-lifecycle.md).

## 8. Phase C — interactions

1. **`AdaptiveResolution`** assumes every frame is drawn: `gpu-time` resolves a timestamp per
   frame, and a frame that drew nothing has none; `frame-pacing` reads the pace of the frames, and
   frames that draw nothing are cheap and would push the scale up. The rule:
   - **A skipped frame is no sample.** It neither counts toward a window nor resets one: the
     controller returns before it looks at the frame.
   - **`gpu-time`** samples every frame a pacer drew. The GPU time of a drawn frame is valid at any
     stride, a steady animation's every second frame included; a skipped frame has no timestamp
     and counts no silent frame.
   - **`frame-pacing`** samples only a frame drawn right after a drawn frame. The interval to a
     frame after a skip is the length of a silence, not of a frame: a draw after 100 skipped frames
     is not a late frame.
   - **A display without a pacer behaves as today.** A display, a director, a pacer — the controller
     learns what a frame drew from an internal per-display record the pacers write into (the
     pacer of a source links itself to it, `dispose()` and the director that leaves the display cut
     the link), and reads it once per frame with the `frameNo` of the props of the frame, the one
     each pacer recorded with its last `shouldDraw()`. Two pacers on one display count as drawn when
     either drew; a pacer that was not asked in this frame counts as no pacer. The record is
     internal; it is not an API.
   - **`frame-pacing` still probes the GPU time.** On a frame drawn after a skip it returns before
     it judges the pace, but first asks the renderer for a GPU time as on every judged frame: a
     controller that fell back from `gpu-time` (a renderer that drew nothing or resolved no time
     for a while) comes back to it with the first measurement of a frame that drew, the drawn frame
     of a steady animation included. A frame without a render call of the renderer has no GPU time
     — three answers the time it measured last for it —, so the controller asks only once the
     render calls of the renderer have moved since it asked last.
2. **`maxFps`** throttles the loop, the stride throttles draws. The stride is measured on the gaps
   of the frames the loop emits (§5.3), so under `maxFps: 30` a steady animation draws every
   frame. Held by a spec of phase A already.
3. **The shader uniform `time`** (`AnimatedFrames`, `wave()`): an animation that runs on the GPU
   alone changes the picture without a step on the CPU, and under drawing on demand it freezes
   without a word unless something reports `'steady'`. **The guide rules, the library does not
   register.** The code that writes `time` is the app's frame step, and it answers `'steady'`; a
   sprite feature does not report for it. The reasons: whether a `time` runs is the app's
   decision, and a feature that cannot tell a visible animation from a hidden one would keep a
   screen at 30 frames per second for nothing. The verify mode (§9) catches the case that was
   forgotten. The guide of phase A names the pitfall first of all.
4. **Temporal post-processing** in a `RenderPipeline` — anything that reads the frame before —
   does not go with skipped frames, and the guide rules that too. A stage with such a
   post-process gets a frame step answering `'steady'`, or a `hold()` while the effect settles.
   `StagePostProcess` carries no marker, and the library refuses nothing: it cannot see inside a
   node graph whether it reads the previous frame.
5. **Canvas retention** on the engines §2 leaves open.
6. **A lost and restored context.** The library emits no event for it — `Display` handles the
   context only when it hands a canvas over (`src/display/canvasHandover.ts`) — so there is
   nothing for the pacer to subscribe to. An app that listens for `webglcontextrestored` calls
   `invalidate()`, as it does for any other source it owns (§13). Not part of phases B to D.
7. **Calls that are not frames.** `Display#renderFrame()` calls of the app *do* draw under a hosted
   director (§7.3, a frame the loop did not emit); `SpritePicker#pick()` and `precompile()` are no
   frames and not paced.

## 9. Phase D — a safety net

The risk of the feature is a silent one: a building block that forgets to report throws nothing,
its part of the picture just stands still. So phase B does not ship without a **verify mode**, for
development. A frame the pacer would skip is drawn, layer by layer, into a small off-screen target
and compared with what the same layer drew last; a difference warns once, naming the layer:

`StageDirector: on-demand drawing skipped a frame although layer "<name>" changed; report it from a frame step or call invalidate()`

It is the constructor option `verify: true`, and only with `drawing: 'on-demand'` (§7.1). The rules:

- **The target** is 128 px on the long side, the aspect of the director's size: 1280 × 720 is
  128 × 72. One target per live layer, created lazily and resized with the director; drawn through
  the director's own off-screen draw of a stage (`#drawOffScreen()`), the one it draws a frozen
  layer's picture with.
- **A drawn frame** captures a reference per live layer — an asynchronous read-back of the target,
  tagged with an epoch. **A skipped frame** compares: the layer is drawn anew and read back, and a
  difference above 2 per colour channel in any pixel counts as a change. The threshold swallows
  the rounding of the read-back and the noise of a dither; it is no tolerance for a moving layer.
- **No check while a steady animation is pending.** A frame between two strides of `'steady'`
  (§5.3) is skipped by design while the steps move the picture, so a skipped frame starts no check
  while a `'steady'` report waits for its stride; the director reads that flag of its pacer
  through `FramePacerInternals`. A change no one reported during a steady phase is checked only
  once the steady phase ends.
- **One verification in flight.** A second skipped frame while a read-back is pending starts none.
  **A draw while a verification is pending discards its result**: the reference it compares with
  is stale, and a warning from a stale comparison would blame a layer that was reported. The
  mechanism is an epoch: every drawn frame, every new size of the targets and `dispose()` bump it,
  every read-back is tagged with the epoch it started in, and a result of an older epoch is
  dropped. Every drawn frame captures the references anew, so a skip after a draw whose capture has
  not resolved finds the read-back pending and starts nothing; a layer with no reference yet is not
  compared. Before each off-screen draw the target is cleared to transparent black, so the layer
  draws over nothing, as into its pass target.
- **Each layer warns once while it stays live**, by name. A second difference of the same layer
  warns nothing; a different layer warns. A layer that leaves the stack or is frozen is forgotten
  with its target, and once it comes back it is checked anew and may warn again.
- **Frozen layers and mask stages are not checked.** A frozen layer shows its picture from memory
  by design, and a mask stage draws into the mask, not into the picture.
- **A director that draws continuously builds no verify**: there is no skipped frame, and no
  off-screen draw happens. `dispose()` releases the targets and drops pending results.

What it cannot catch: a layer that changed and was reported in the same frame is a drawn frame and
needs no verification; a change below the threshold; and a change the 128 px target loses (a thin
line, a small detail). It is a net for the forgotten report, not a pixel-exact comparison — that is
what the browser tests do (§11.3).

**The overlay** that flashes drawn against skipped frames stays left out (§13). The counters of
phase A (`frames`, `draws`) are the part of it that exists.

## 10. Phases

| phase | what | waits for |
| --- | --- | --- |
| A | `FramePacer`, `untilSettled()`, the frame-step contract, the browser test of §2, the guide section | — |
| B | `drawing: 'on-demand'` on `StageDirector`, `director.frames`, `hold()`, the texture arrivals | a stage that carries its own post-process (issue #53), and the building blocks that answer in frame steps (issues #54, #56, #57), which the integration is tested against |
| C | the interactions of §8: `AdaptiveResolution` judges drawn frames only; the rules of the guide | B |
| D | the verify mode of §9 | B; B does not ship without it |

## 11. Tests

### 11.1 Vitest (`src/display/FramePacer.spec.ts`, `src/display/untilSettled.spec.ts`)

- the first frame draws; a frame without a report draws nothing; `invalidate()` and
  `report(true)` draw the next frame, once; `report(false)` and `report(undefined)` draw nothing;
  an unknown truthy answer counts as `true`;
- `busy` forces the draw and takes the pending reports; a draw takes every report, `'steady'`
  included;
- the answer of a step is a report; a step runs with the props of its frame; steps run in the
  order they were registered; a step registered in a run first runs in the next frame; one
  unsubscribed in a run does not run any more; one function registered twice runs twice;
- the stride: 60, 75, 90, 100, 120, 144, 165 and 240 Hz draw at the stride of the table of §5.3;
  165 Hz and 144 Hz with a jitter of single frames keep 5; 144 Hz ends at 5 after first frames
  of 100 ms; three dropped frames in a row do not move the stride;
  gaps of 0 and of 250 ms and more measure nothing; `maxFps: 30` — gaps of 33.3 ms — draws every
  frame; `steadyFps` moves the stride; a screen that changes its rate moves it; without a
  measured gap `'steady'` draws every frame; props without `rawDeltaTime` fall back to
  `deltaTime`;
- `'steady'` after a silence draws the next frame; a `'steady'` reported once draws once;
- the answers of a step with a stage that is not live draw nothing, the step runs all the same;
  `live` is asked only for a step that reports; a step without a stage always counts;
- a step that throws: every step runs, the frame invalidates, one error unchanged, two as an
  `AggregateError`; a step that throws in a run `shouldDraw()` started makes `shouldDraw()`
  throw, and the next frame draws;
- the steps of a frame run before `shouldDraw()` answers, also for a pacer built after the frame
  handler subscribed; they run once a frame, whichever asks first; a source that hands one props
  object with a new `frameNo` runs them in every frame;
- a source with `onResize` and `onRestart` invalidates through them; one without them is taken;
- the refusals of §4.4; a source that throws while the pacer subscribes holds nothing of it;
- the type of a stage: `onFrame()` takes nothing but the stage type `live` names;
- `dispose()`: gives every subscription back, is idempotent, and the members behave as §4.5 says;
- `untilSettled()`: `true` while moving, once more as it comes to rest, `false` afterwards and
  before; two functions do not share their memory.

### 11.2 Allocations (`src/display/hot-path-allocations.frame-pacer.spec.ts`)

`shouldDraw()` on a pacer that is idle, steady and busy, the run of the steps with steps that
report nothing, `true` and `'steady'`, with and without a stage, and a `shouldDraw()` that runs
the steps of its frame itself: nothing per call.

### 11.3 Browser (`packages/twopoint5d-testing/test/display-drawing-on-demand.test.js`)

Under WebGPU and WebGL 2, with screenshots of the page: `pageScreenshot()` in
`test/helpers/fixtures.js` sends the server command `page-screenshot`, a plugin of
`web-test-runner.config.js` that asks Playwright for a screenshot of the page of the session.

- the canvas keeps its picture across frames that draw nothing;
- a change nobody reported does not reach the canvas;
- after a change and an `invalidate()` the canvas shows the same as a display that draws every
  frame;
- after a resize the canvas shows the picture again, without a report of the test.

### 11.4 Vitest of phases B to D

The tests are named here, not written out; each name is a case of the spec file named with it.

`src/display/FramePacer.spec.ts`, `describe('hold()')`:

- `a hold draws every frame until released`, `holds count`, `a release is idempotent`,
  `a hold takes the pending reports`, `after dispose() hold() hands out a release that does nothing`.

`src/display/pacedDisplays.spec.ts` (the internal record of §8.1):

- `a source without a pacer is unpaced`; `a pacer built on a source is linked to it`; `two draws in a
  row read drawn-in-a-row, the first after a skip reads drawn`; `any of two pacers that drew counts`;
  `a pacer not asked in this frameNo counts as unpaced`; `dispose() unlinks`; `the returned unlink
  unlinks`.

`src/stage/StageRenderer.spec.ts`, `describe('picture changes')`, with a subclass that counts
`pictureChanged()`:

- one case per source of §7.4 that the base owns: `setClearColor()`, `clearColor =`, `pipeline =`,
  `buildOutputNode =`, `outputRenderTarget =`, `renderOrder =`, `add()`, `remove()`, `resize()` with a
  new size, `invalidateOutputNode()`, and a stage that emits `OnStageAfterCameraChanged`,
  `OnStageAfterSceneChanged`, `OnStageAfterPostProcessChanged` or `OnStageCameraPlaced`;
- `resize() to the same size is no change`; `a nested renderer's change reaches its parent`;
- `a host frame goes through frameFromHost()`; `a host with onRestart reaches restartFromHost()`;
  `a host without onRestart is taken`; `leaving the host gives the restart subscription back`.

`src/stage/StageDirector.onDemand.spec.ts`, against a fake host that hands out fresh props:

- `continuous draws every frame and still runs the steps`; `on-demand draws the first frame and then
  nothing while nothing changes`;
- `a step answering true draws its own frame`; `a step of a frozen layer draws nothing`;
- `a running transition draws every frame, the frame it ends in included`;
- one case per call of §7.4 that draws the next frame: `show`, `hide`, `replace`, `push`, `pop`,
  `setStack`, `add`, `remove`, `setMask`, `freeze`, `run`, `setClearColor`;
- `a resize while idle draws` — and a change of `resolutionScale`, which has to reach the director as
  a resize; if the display does not emit `OnDisplayResize` for it, that is a finding, not a case to
  patch around; `a restart of the host draws`; `a new renderer in the props draws`;
- `a frame the loop did not emit draws`; `a report from OnStageUpdateFrame draws the same frame`;
  `a layer's camera placed by its projection draws`;
- `the pacer follows the host`: the steps run from the frames of the second host only;
- the refusals of §7.1 and §7.2, for the constructor and for the `parent` setter, the director
  keeping its holder;
- `dispose() disposes frames`, an outstanding release does nothing;
- `a texture arrival draws the next frame`; `a disposed director hears no arrivals`.

`src/texture/textureArrivals.spec.ts`:

- `a listener hears an arrival`; `an unsubscribed listener hears nothing`; `a listener that throws
  does not keep the others from hearing it`; `TextureResource announces a loaded image`;
  `TextureFactory announces load() and loadAsync()`.

`src/display/AdaptiveResolution.spec.ts`, `describe('with a FramePacer on the display')`:

- `frame-pacing: frames a pacer skipped do not raise the scale`; `frame-pacing: the first draw after
  a silence is not late`; `frame-pacing: draws in a row are judged as today`;
- `gpu-time: skipped frames count no silent frame`; `gpu-time: steady draws are sampled`;
- `a display without a pacer behaves as before`; `a director that left the display paces it no more`.

`src/stage/StageDirector.verify.spec.ts`, with a renderer stub whose read-back resolves the bytes the
test chooses per layer:

- `a skipped frame whose layers are unchanged warns nothing`;
- `a changed layer warns once, naming it`, with the exact text of §9; a different layer still warns;
- `a difference of 2 per channel is no change; 3 is`;
- `one verification at a time`; `a draw while a verification is pending discards its result`;
- `frozen layers and mask stages are not checked`; `the target is 128 px on the long side`;
- `dispose() releases the targets and drops pending results`; `continuous mode builds no verify`.

### 11.5 Allocations of phases B to D

- `src/display/hot-path-allocations.frame-pacer.spec.ts`: `shouldDraw()` with a hold active, and the
  read of the record of §8.1 over two linked pacers: nothing per call.
- `src/display/hot-path-allocations.adaptive-resolution*.spec.ts`: the frame of the controller with
  a pacer on the display stays free of allocations.
- `src/stage/hot-path-allocations.director.spec.ts`: a hosted on-demand director with two layers —
  an idle frame, a frame with a step answering `true`, one with `'steady'`, one under `hold()`:
  nothing per frame.

### 11.6 Browser tests of phases B to D (`packages/twopoint5d-testing/test/stage-director-drawing-on-demand.test.js`)

Under WebGPU and WebGL 2, with screenshots of the page as in §11.3:

- `a director that stands still draws nothing after its first frame` — `frames.draws` is 1 after 40
  frames and the canvas still shows the picture;
- `after show(), setClearColor() and freeze() the canvas equals a director that draws every frame`,
  one case each;
- `a transition draws its end frame`;
- `a resize shows the picture again without a report`;
- `verify mode warns when a layer changed without a report` — a material colour changed without
  `invalidate()`, the warning names the layer.

## 12. Docs and CHANGELOG

- [`docs/display.md`](../display.md): "Drawing on demand" — the recipes (a scene that stands
  still, a motion that ends, an animation that never ends, a layer behind an overlay), the
  pitfalls with the `time` uniform first, a row in "Which setup?", a block in the cheat sheet,
  the stride in the reference; a pointer in "Driving the frame loop yourself" of
  [`docs/stages.md`](../stages.md).
- [`docs/architecture.md`](../architecture.md): the pacer in the paragraph of `display/`.
- `CHANGELOG.md`: "Added" under `## [Unreleased]`.

Phases B to D add to it:

- [`docs/display.md`](../display.md), "Drawing on demand": a recipe "On a StageDirector" first; the
  pitfalls of `OnStageUpdateFrame` (§7.6), the `time` uniform (§8.3) and temporal post-processing
  (§8.4); `hold()` (§7.5); "Checking it: the verify mode" (§9); the cheat sheet block; and in the
  reference of `AdaptiveResolution` the rule that it judges drawn frames only (§8.1).
- [`docs/stages.md`](../stages.md): a pointer in "Run and freeze" and in "Driving the frame loop
  yourself"; a section "Drawing on demand" under "Stage transitions" with what invalidates by itself
  (§7.4).
- The catalog entry `catalog/display/drawing-on-demand.md` (exports, variants, guide anchors), the
  entry of the stage director and the rows and recipes of `skills/using-twopoint5d/` that show the
  by-hand wiring; `docs/architecture.md` (the pacer registry, the pacer of the director);
  `CHANGELOG.md`, "Added".
- `apps/lookbook/published-urls.txt` for every new anchor the URL contract asks for.

## 13. Left out

- **Throttling the frame loop.** That is `maxFps`; here the loop runs on and the draw becomes
  conditional.
- **Invalidation sources of an app** — a sync of its logic, its state events. They call
  `invalidate()`.
- **A pacer that subscribes to nothing** and is ticked by the frame handler. The source is what
  lets a building block register a step without the frame handler knowing of it.
- **A lookbook demo** in phase A: the demo of the feature is the director option of phase B, with
  one steady element, a move on a click and the counters on screen.
- **An overlay** that flashes drawn against skipped frames. The verify mode (§9) and the counters
  say what it would say.
- **A marker on `StagePostProcess`** for a temporal effect, and a sprite feature that registers
  `time` as steady (§8.3, §8.4): the guide rules, the library does not guess.
- **Chaining into `DefaultLoadingManager`** for the loaders of the app (§7.7).

## 14. Open questions

- **Safari on a device with iOS.** Canvas retention is checked by hand in Safari on macOS and in
  the iOS simulator (§2), not on an iPhone or an iPad, and not under WebGPU there, which the
  simulator does not offer. The check on macOS ran in Safari Technology Preview, not in the Safari
  of a release.
- **Firefox and WebKit under WebGPU as a test**, once a launcher of the browser tests offers them.
  WebKit under WebGPU is checked by hand on macOS (§2); Firefox under WebGPU is not checked at
  all.
