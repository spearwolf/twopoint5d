# Library architecture: `@spearwolf/twopoint5d`

How the library is put together, which layer may know about which, and where the
non-obvious mechanics sit. Read this before adding a feature or moving code between
modules. Day-to-day commands and repo rules are in the root `AGENTS.md`.

Two companion docs carry the rules this one only points at:
[**resource-lifecycle.md**](./resource-lifecycle.md) — binding for anything with a `dispose()`, see
section 3 — and the [**stages guide**](./stages.md) for `Display` + `Stage2D` + `StageRenderer`,
projections and post-processing.

## 1. The public surface

`src/index.ts` re-exports one `public-api.ts` per module, plus `src/events.ts`. That set
of `public-api.ts` files _is_ the package's API contract:

- Anything not re-exported through a `public-api.ts` is internal. Consumers get no deep
  imports, so internal files can be renamed and reshaped freely.
- Every module names its exports one by one, in `export {…}` and `export type {…}` lists,
  because its files export for their neighbours as well: a new export of a file stays internal
  until it is listed. `export *` is left to `src/index.ts`, which gathers the lists of the
  modules and `events.ts`, and to `map2d/public-api.ts`, which takes in the list of
  `chunk-quad-tree/`. A helper listed only because an earlier release published it carries
  `@deprecated`.
- A new public symbol is not published until it is added to its module's
  `public-api.ts`. `pnpm checkNameableTypes` fails the build when a published
  declaration references a type that consumers cannot name — usually the symptom of a
  type that was forgotten here.
- Type-only exports are marked `type` — an `export type {…}` list, or `type` before a name in a
  list of values —, matching Biome's `useImportType` on the import side.
- A module that runs a statement as it loads — a call or an assignment at its top level,
  outside any declaration — is named in `sideEffects` of `package.json`, as
  `**/<directory>/<module>.js`. A bundler leaves a module out of a bundle that uses none of
  its exports, and the statement with it, unless `sideEffects` names the module; code inside
  a class, a function or the initializer of a constant goes and stays with the name it
  declares. `scripts/sideEffects/librarySideEffects.test.mjs` holds the list to those modules,
  both ways.

## 2. Layers

The stack is strictly bottom-up. A lower layer never imports from a higher one.

```
controls/         input: the pan control
grass/            a meadow of single blades around the camera
water/            a sheet of water with its mirror
terrain/          an endless ground from a height function, over the maps and the budget of the fields
ground-shadows/   the shadows of fields and meshes in maps seen from above
ground-tracks/    prints and presses in a map seen from above, and what bends by them
fields/           standing sprites, models and things on a wide ground, planted square by square
wind/             gusts that travel over the ground, and what bends in them
scatter/          where things stand: places out of a seed, and the integer hashes behind every noise
map2d/            Tiled-style streaming maps
meshes/           models drawn many times, with the features of the sprites
stage-art/        the layers of a painted scene as sprites, posed in artwork pixels
text/             bitmap fonts, text laid out into sprites
picking/          what lies under a point of the screen: pick targets of the stages
particles/        CPU particles drawn in one mesh of sprites
sprites/          sprite kinds built from features
stage/            scenes, projections, render pipeline
display/          canvas, renderer, frame loop
texture/          atlases, tile sets, resource cache
vertex-objects/   the buffer core everything else stands on
utils/            helpers without rendering state
```

`utils/` lies under every other layer: any of them may take its helpers from there, and
it imports no other module of the library. `src/events.ts` stands beside the stack: it
names the events of `display/`, `stage/`, `controls/`, `picking/` and `fields/` and types their
payloads against those modules through `import type` alone.

### `vertex-objects/` — the performance core

Everything else exists to make this layer usable. The idea:

1. A _vertex object description_ (`VertexObjectDescriptor`, `VertexAttributeDescriptor`)
   declares per-object attributes — how many vertices and indices an object has, which
   attributes it carries, their type and size.
2. `VertexObjectBuffer` / `VOBufferPool` / `VertexObjectPool` allocate one set of typed
   arrays for the whole pool and hand out JS objects whose generated getters and setters
   write straight into slices of those arrays.
3. `VOBufferGeometry`, `VertexObjectGeometry` and the `Instanced*` variants expose those
   arrays to three.js as a single `BufferGeometry`, so the whole pool draws in one call
   — usually via instanced rendering.

The class names in this module carry the layer they belong to. These rules are binding
for every class that is added here:

1. `VO` is the abbreviation of "vertex object" throughout the module: the `VO` type in
   `types.ts`, the `voBuffer` and `voIndex` symbols, `VOAttrSetter` and `VOAttrGetter`.
2. The layer boundary runs along one question: does the class know the type of the
   object it hands out? `VOBufferPool`, `VOBufferGeometry` and
   `InstancedVOBufferGeometry` do not; they work with buffer indices.
   `VertexObjectPool<VOType>`, `VertexObjectGeometry<VOType>` and
   `InstancedVertexObjectGeometry<VOInstancedType, VOBaseType>` extend them and hand out
   typed objects with generated accessors.
3. A new class is named `VO*` if it works without an object type and `VertexObject*` if
   it carries one.
4. Four classes stand across this line, and it is not a second rule:
   `VertexObjectBuffer`, `VertexObjectDescriptor` and `VertexAttributeDescriptor` sit
   below the line — both layers use them — and in `VOUtils` the `VO` is the type name
   from rule 1, not the layer prefix.

The consequence that matters when editing higher layers: what looks like thousands of
independent objects is one shared buffer. Reordering, freeing or copying an object
touches other objects' memory. Buffer updates are flagged for upload rather than applied
immediately — dropping a dirty flag silently renders stale data.

The generated accessors of every descriptor come from the same few factory functions in
`createVertexObjectPrototype.ts`, and V8 gives all closures of one function literal one
set of inline caches: the caches inside the accessors see the vertex objects of every
descriptor in the application. Where it counts, that costs nothing measurable. A loop
over the vertex objects of one pool sees one prototype, V8 inlines the accessors into
its optimized code and knows the shape of the object already — in
`src/vertex-objects/hot-path.bench.ts`, six pools on six descriptors, each written by a
loop of its own, run within a few percent of six pools on one descriptor. What costs is
a call site that sees the vertex objects of more than four prototypes: one loop for all
six pools takes about eighteen times as long per object there. Pools built from the same
description object share one descriptor and with it one prototype: the first of them
builds the descriptor, and every later one takes it over as long as the description
still describes what it did then — a description changed in the meantime gets a
descriptor of its own, and the pools built before keep theirs. A pool that takes over an
existing descriptor, or is handed one, checks its `basePrototype` against the names of
the vertex object again, as a new descriptor would. `new VertexObjectDescriptor()`
always builds a new one, and pools handed the same descriptor share it. The sprite and
tile geometries build their pools from the description constants of their modules, so
one loop over the sprites of several geometries of one type sees one prototype — in the
bench, one writer for six pools of one description runs as fast as a writer per pool. A
`FeatureSpritesGeometry` built with `attributeUsage` copies the description of its sprite
kind and shares its prototype with no other geometry. An accessor call that V8 does not inline
pays for the shared caches, about twice the time per call across six descriptors.
Accessors generated per descriptor with `new Function` would help only there, and they
would need `unsafe-eval` in the Content Security Policy of every application that turns
them on, so the factories are shared on purpose.

Methods on the hot path that take any number of values read them through `arguments`,
never through a rest parameter: `touch()` and `touchAttributes()` of both geometries,
`VertexObjectPool#touchVO()` and the generated `set…()` of an attribute of more than
sixteen values. Once the method of a second geometry class has run, V8 builds the rest
array on every call — 56 B with a single argument, measured on Node 24 —, while
`arguments` stays off the heap as long as the method itself reads only its `length` and
its elements; handing it to another function makes V8 build the object. Read with many
separate values it costs as well (112 B with twelve values), which is why the generated
setters of up to sixteen values declare their parameters one by one.
`src/vertex-objects/hot-path-allocations.spec.ts` measures `touch()`, `touchVO()` and the
setter of more than sixteen values.

### `texture/`

`TextureAtlas` and `TileSet` describe where a frame lives inside an image;
`TextureCoords` is the value type they hand out. `TextureFactory` builds three.js
textures with a given set of options, named as texture classes — filters, anisotropy,
`flipY`, mipmaps, color space and wrap —, which a `TextureStore` catalog names per item.

`TextureStore` with its `TextureResource`s is the way to load textures, atlases and tile sets: a
catalog names the resources, every image is fetched once however many resources name it, every
resource counts the subscriptions that hold it, and `getAsync()` and `on()` hand out what it builds;
`acquireAsync()` does as `getAsync()` and holds the resource until its lease is released. A resource
is an `ImageTextureResource`, a `TileSetTextureResource` or an `AtlasTextureResource` by its shape,
each with the inputs of that shape alone, on the base `TextureResource`; the store hands out their
union, `AnyTextureResource`, which `type` narrows. The base lives in `textureResourceBase.ts` and
each shape in a module of its own, `ImageTextureResource.ts`, `TileSetTextureResource.ts` and
`AtlasTextureResource.ts`; a shape reaches the signals and the load bookkeeping of the base through
the key `shapeContext` of `internals.ts`. `TextureResource.ts` brings the four together and is the
one module the rest of the library imports them from: it hands the base the classes of its shapes,
which `fromImage()`, `fromTileSet()` and `fromAtlas()` build, since the base cannot import the
classes that extend it. That call runs as the module loads, and so do the statements with which the
module of each shape refuses the inputs of the other shapes on its class; `sideEffects` of the
package names all four modules (§1). `TextureStore.ts` keeps the catalog, the lifecycle of the store
and its public methods, and hands the rest to modules beside it: `checkTextureStoreData.ts` checks
the json of a catalog, `loadCatalog.ts` fetches it, `SharedImageCache.ts` fetches each image url
once for the resources that want it, `atlasAdapters.ts` picks the adapter that reads the atlas json
of an item, `writeCatalogItems.ts` writes the items of a `parse()` into their resources, and
`TextureStoreSubscriptions.ts` runs the subscriptions of `on()`, `getAsync()` and `acquireAsync()`,
which follow the resource of an id from instance to instance through `ResourceFollower.ts`. Each of
them reaches the store only through what the store hands it. `TexturePackerJson` reads the
TexturePacker formats, JSON Hash and JSON Array, rotated frames included. `FrameBasedAnimations`
turns a sequence of atlas frames into the timing data the `AnimatedFrames` sprite feature reads.
`AtlasFrameTable` lays frames of an atlas into a uniform array, and `sampleAtlasFrame()` samples one
of them per fragment in a `NodeMaterial` of one's own — a repeated frame on a mesh — the first TSL
of this layer. `DynamicAtlas` packs frames drawn at run time onto the shelves of a canvas and hands
out a `CanvasTexture` of it and an ordinary `TextureAtlas` of its frames; `textureFor(filter)` hands
out a second texture of the same canvas with the other filter, owned by the atlas as the first is.
The guide of the layer is [`docs/textures.md`](./textures.md).

### `display/`

`Display` owns the three.js `WebGPURenderer` and its canvas, unless the canvas was handed to the
constructor, and drives the frame loop. The renderer draws through WebGPU, or through its WebGL 2
fallback where the browser has no WebGPU — `Display#isWebGLBackend` tells which. A `WebGLRenderer`
handed to the constructor is refused with a `TypeError`; `isWebGLRenderer` and `isWebGPURenderer`
tell the two renderer classes apart. `Chronometer` is the time source; `FrameLoop` and
`FixedFrameLoop` are the two tick strategies. Everything above this layer receives time and frame
events from here instead of reading the clock itself. The display also decides how many pixels a
frame has: a bound on the pixel ratio, a budget of pixels, a zoom of pixel art in whole device
pixels, and `AdaptiveResolution`, which sets the resolution scale by what every frame costs the GPU
— see [the display guide](display.md). The policy — the bounds of the ratio, the budget, the scale,
the rounding to an eighth, the zoom in whole device pixels — is a pure function in
`src/display/resolveDrawingBuffer.ts`, which the display measures with and `AdaptiveResolution`
predicts its steps with. The handover of a canvas between two displays — waiting for the release
of the one before, keeping its WebGL context lost but restorable, giving a canvas that was handed
in back as the display found it — is an internal module, `src/display/canvasHandover.ts`, which
`Display` enters at two places: `waitForCanvas()` before the init of its renderer and
`releaseRenderer()` after `dispose()`. How a display measures — the size watch, the size
source, the rule of a fullscreen that contains the canvas, the bookkeeping of a canvas that
measures itself under a zoom, and the drawing buffer it applies — is the internal class
`DisplaySizer` in `src/display/DisplaySizer.ts`. `Display` keeps the public options and members of
the resize model and asks the sizer at the start of each frame and in `resize()`. The hold of the
animation loop of three while a display pauses is `AnimationLoopHold` in
`src/display/AnimationLoopHold.ts`. `display.fullscreen` is a `DisplayFullscreen` the
display builds from its `fullscreen` option: the browser's native fullscreen on the element
around the canvas or another target, fullscreen when a phone turns sideways (`onLandscape`)
and a pseudo fullscreen through CSS as the opt-in `fallback`; `Display#dispose()` leaves a
fullscreen the display entered before it lets go of the renderer. A `FramePacer` decides frame by
frame whether a renderer driven by hand has to draw: it runs frame steps on the frames of a
display, takes their answers — a `Motion` — and what `invalidate()` says as reports, and answers
`shouldDraw()` once per frame; `'steady'` draws at a stride measured from the pace of the frames;
`hold()` keeps every frame drawing until released.
It imports neither three.js nor the stage layer, which builds on it. Every pacer links itself to
its source in the internal record `src/display/pacedDisplays.ts`, which keeps, per source, what
each of its pacers drew in the frame it was asked about last; `AdaptiveResolution` reads it by the
`frameNo` of the frame and judges only the frames a pacer drew.

### `stage/`

`Stage2D` is a scene plus a projection; `IProjection` implementations
(`OrthographicProjection`, `ParallaxProjection`, with `ProjectionPlane` and
`fitIntoRectangle` doing the geometry) decide how world units map to the viewport when
the canvas resizes. `framing()` on the two builds one that frames a `Box3` from a side, its plane in
the face of the box (`framing.ts`). The two fit their view, take the near and the far plane of their
camera and refuse a missing plane or a camera of the other kind through the internal
`PlaneProjectionView` and the checks beside it in `src/stage/planeProjection.ts`. `CameraProjection`
looks through a camera of one's own — of a `.glb` — and fits its frame into the container; it has no
plane, and its optional `needsPlacement()` lets `Stage2D#updateFrame()` place the camera again in a
frame in which the source moved. A stage emits `OnStageCameraPlaced` after every placement of its
camera by the projection.

`CameraRig` moves the camera of a stage: to a pose in the frame of the projection, to another
projection, to a camera or an `Object3D` it then locks on to, along a track set by `lerp()`, and
between a perspective and an orthographic lens as a dolly zoom; its `step()` is a frame step that
answers a `Motion`. It takes over the camera through an internal driver hook, `StageCameraDriver`
and `Stage2DInternals` in `Stage2D.ts`: while a rig is attached, `stage.camera` is the rig's, and
the stage hands each placement to it — the projection places a base camera of the rig
(`placeBase()`), `OnStageCameraPlaced` goes out, the rig composes its shot over that base
(`compose()`), and it writes its camera in every `updateFrame()` before `OnStageUpdateFrame`
(`write()`). The rig is the only writer of its camera it listens to: it keeps its state in fields
and never reads the camera back. Its parts are internal files beside `CameraRig.ts` —
`cameraPose.ts` (reading a pose), `cameraShot.ts` (the resolved camera state, its blend and its
write), `cameraRest.ts` (the rest and the frame a projection gives), `cameraTarget.ts` (cameras and
objects as targets), `cameraTrack.ts` (tracks), `cameraSpring.ts` (the critically damped spring of a
track and a lock-on), `cameraLift.ts` (the lift of `reframe()` on its clock), `cameraPlacement.ts`
(the placement of the projections a key or a target names — copies of the projections of the
library, the base camera, the kind of a projection of a class of its own), `lensChange.ts` (the
dolly zoom), and `cameraPrecompile.ts` (the queue of `precompile()` per renderer and its compile
with the camera of the other kind). All of them but `cameraPrecompile.ts`, which runs outside the
frame, are free of allocations on the frame path; `hot-path-allocations.camera-rig.spec.ts` holds
them to that. `CameraRig.across()` flies the cameras of two rigs through a transition of a
`StageDirector` (`CameraFlight.ts`): the flight reads the transition, which answers whether a layer
is frozen and which source it kept through `StageTransitionInternals` and its host, so the director
keeps no reference to a rig. The proposal is [`proposals/camera-rig.md`](./proposals/camera-rig.md).

A `postProcess` gives a stage an effect of its own: a `StagePostProcess`
builds the node the stage draws over its scene pass, as a layer of a director, under a composing
renderer or alone. `StageRenderer` composes several stages into one frame, and
`RootRenderPipeline` / `IPassProvider` wire in post-processing passes. `ClearStage` clears
buffers between sibling stages, the depth buffer unless told otherwise, and a
`StageRenderTargetPool` lends the internal target of the whole-picture mode to the
renderers that share it. `Canvas2DStage` shows a 2D canvas on a sprite through a
`StageRenderer` of its own.

A `StageRenderer` draws through internal classes beside it. `StageRendererHostLink` holds it to
its holder — a host whose frame and resize it subscribes to, or a parent `StageRenderer` that
drives it — and carries every move between holders: it leaves the previous one, has a parent
renderer let go of it, joins the next and sends `OnRemoveFromParent` and `OnAddToParent`, while
`add()` and `remove()` of the parent keep its list of stages. `StageRendererDraw` draws the plain
mode and holds what every mode draws with: the clears, the linear output into a target a pipeline
samples, the draw of the stages and the warning about a stage that runs a pipeline of its own
beside others. `StageRendererWholePicture` draws the whole-picture mode through the internal
target of `StageRendererTargets`, and `StageRendererComposition` the composed mode: the nested
renderers into their pass targets, then the output node built from the pass node of every stage.
The camera of a `Stage2D` — the one it draws with, every announcement of a change or a placement
of it, and the driver of a `CameraRig` that takes it over — is the internal class `Stage2DCamera`,
while the stage keeps its projection, its view and its pass node.

`StageDirector` is a `StageRenderer` that holds a stack of layers and changes it through
transitions: `show()`, `hide()`, `replace()`, `push()` and `pop()` each answer a
`StageTransition` handle, `setStack()` sets the stack at once. It draws every layer into a
target of its own and composes the stack in one `RootRenderPipeline` per shape of it; the
effects of a transition (`crossfade()`, `wipe()`, `dissolve()`, `matte()` and the others,
or a `StageTransitionEffect` of one's own in TSL) are nodes of that composition, and
`createTransitionNode()` builds one for a `buildOutputNode` of one's own. A `StageMask`
binds a stage as the mask of a slot or of an effect, by the coverage of its picture;
`StageMask.inWorldOf()` draws a scene through the camera of a `Stage2D` as such a mask, and
`createMaskNode()` multiplies a picture by the coverage of a mask in a `buildOutputNode` of
one's own. The guide of the layer, including render-target ownership, is
[`docs/stages.md`](./stages.md). Building, holding and compiling the shapes of the stack — the
graphs, their pipelines and placeholders, the 16 drawn last beside those `precompile()` pinned,
each until a mask its effect names is disposed — is the internal class `DirectorShapeCache` in `src/stage/DirectorShapeCache.ts`. The masks of
the slots and running transitions — their checks, the uses of their stages, the watch on their
`dispose()` — are the internal class `DirectorMasks` in `src/stage/DirectorMasks.ts`, both
over the records in `src/stage/directorSlots.ts`, while the director keeps the stack, the
layers and the transitions. Every director owns a `FramePacer`, `frames`, fed from the frames of
its host through the protected hook `frameFromHost()` of `StageRenderer`; with `drawing:
'on-demand'` it draws only the frames the pacer asks for. Changes of the picture reach it through
the protected `pictureChanged()`, which every renderer passes up to the one that holds it, and the
textures the library loads through the internal broadcast `src/texture/textureArrivals.ts`; the
director links its pacer into the record of its host. The verify mode, which draws the live
layers of a skipped frame off screen and compares them with the last drawn frame, is the internal
class `DirectorVerify` in `src/stage/DirectorVerify.ts`.

### `sprites/`

Sprites are defined as kinds made of features. `defineSprite()` merges a base — `QuadBase`,
the quad the presets are drawn from, or `gridBase({columns, rows})`, the quad cut into
cells for stages that move grid lines or bend — and a list of features (`InstancePosition`,
`QuadSize`, `Rotation`, `AtlasFrame`, `Tint` and the others) into a sprite kind: one merged
instanced vertex-object description, so one pool and one sprite handle per kind, and the
pipeline the features' shader stages form — a frame slot and frame stages read by both sides,
the trim shift, local stages, exactly one placement and mesh stages on the vertex side, uv
stages, a color source and color stages on the fragment side, each slot sorted by `order`. A
feature may check the kind it is part of (`checkKind`), and features that declare a uniform
shared hold one. `FeatureSpritesGeometry` holds the sprites of a kind, `FeatureSpritesMaterial`
folds its pipeline into the `positionNode` and `colorNode` of a `NodeMaterial` built with TSL
(`three/tsl`), and `SpriteResources` holds the uniforms and textures the features declare, shareable
between materials. `FeatureSprites` is the mesh: it builds the geometry and the material it is not
handed, releases only that in `dispose()`, and offers `createSprite()`, `freeSprite()` and
`spritePool`. `TexturedSpriteKind` and `AnimatedSpriteKind` are the presets for static atlas frames
and frame-based animation. The mesh slot after the placement is where the stages of passes over a
kind — shadows, mirrors — go. The guide, with the rules of each feature field and the migration from
the earlier sprite classes, is [`docs/sprites.md`](./sprites.md).

`sprites/impostor/` draws a 3D object as one sprite. `bakeImpostor()` renders the object from many
directions into one target in a single render call and answers an `ImpostorSheet`, which owns the three
textures — the colour, the normal with the depth, and the strips the sprites are cut to, worked out on
the CPU from the second one. `ImpostorSpriteKind` is a kind like any other on `gridBase({columns: 1,
rows: 8})`; its features hand the pictures they blend from one to the next in
the frame, as `SpriteFrameNodes#impostor`, so each texture belongs to one feature. The map between a
direction and its picture, `octahedron.ts`, is written once in TypeScript for the bake and once in TSL
for the shader, and a spec holds the two to each other. The design is
[`docs/proposals/octahedral-impostors.md`](./proposals/octahedral-impostors.md).

The orientation of a frame reaches the shader in two parts: `s`, `t`, `u` and `v` of the
tex coords carry where the frame lies and its horizontal and vertical flip, and the diagonal
flip of a turned frame travels as `texFlipDiagonal` — an instance attribute of `AtlasFrame`
and of the `TileSprites` in `map2d/`, and the second texel of a frame in the `animsMap` that
`AnimatedFrames` reads. The lookup of `TextureColor`, like `colorFromTextureByTexCoords()`,
swaps its two components by that value.

Where a trimmed frame lies in its untrimmed sprite travels as `texTrim`, the margins the
packer cut off — an instance attribute of `AtlasFrame` and the third texel of a frame in the
`animsMap` that `AnimatedFrames` reads — and the sprite material moves the corners of the
quad by them before every local stage.

### `particles/`

Small effects that live on their own — a breath, drips, sparks, snow — on top of the sprite layer.
A `ParticleEmitter` is a `Group` around one `FeatureSprites` mesh it owns, of an internal kind
(`particleKind.ts`): `InstancePosition`, a placement that lays every particle into the plane of the
view, `QuadSize`, `Rotation`, `AtlasFrame`, `TextureColor`, `Tint` and `Fade`. It simulates the
particles of one `ParticleDef` on the CPU — plain data, which `particleDef.ts` checks and
deep-freezes —, and a step with a camera draws them in the order of their view depth, sorted
through `sortSlots()` of `vertex-objects/`. `capacityOf()` counts the most particles a def can have
alive at once, one burst at a time. `step()` answers in the words of a frame step, the `Motion` of
`display/`. The module imports `sprites/`, `texture/`, `vertex-objects/` and `utils/`, and from
`display/` only the type `Motion`; nothing else in the library imports it.
`src/particles/hot-path-allocations.particles.spec.ts` holds its steps free of allocations. The
guide is the section [Particles](./sprites.md#particles) of `docs/sprites.md`.

### `picking/`

What lies under a point of the screen, for a mouse, a finger and a keyboard focus alike.
`PickRegistry` keeps the pick targets of the stages of a page — an anchor, hit objects, a label, a
place in the focus order — and the occluders of each stage. `pick()` casts a ray from the camera of
a stage, or of the top layer of a `StageDirector` that takes the pick, against the hit objects and
the occluders, and then looks for the nearest anchor within a square of `tolerancePx`; `pickAsync()`
picks sprite targets on the GPU through a `SpritePicker` of `sprites/`; `project()`,
`screenBounds()` and `focusOrder()` give DOM markers, a focus cycle and screen readers what they
need. The registry owns nothing it is handed and holds a stage only while a target or occluders of
it are registered, and a camera only during a call that aims through it; after every change it emits
`OnPickTargetsChanged` of `src/events.ts`. The module imports `sprites/`, `stage/`, `utils/` and
`src/events.ts`; nothing else in the library imports it, and `events.ts` names `PickRegistry`
through `import type` alone. `src/picking/hot-path-allocations.picking.spec.ts` holds `project()` of
an unchanged scene free of allocations. The guide is the section [Pointing at
things](./stages.md#pointing-at-things) of `docs/stages.md`.

### `text/`

Text out of bitmap fonts, as sprites of the layer below. `BitmapFont` reads the AngelCode
BMFont format — the text format, XML by a tokenizer of its own (no `DOMParser`, so it runs
in Node and in a worker) and the JSON of the common converters — into the metrics of its
lines, its glyphs and kerning pairs, and a `TextureAtlas` of its page with one untrimmed
frame per char. A font has one page. `layoutText()` lays a string out — boxes of the visible
glyphs, y up, the top of the first line at `y` — and `writeText()` writes such a layout into
sprites of any kind with `InstancePosition`, `QuadSize` and `AtlasFrame`: it creates them in the
`FeatureSprites` it is handed, places them by the extents of the base read off the geometry, and
hands them to the caller, who frees them. `rewriteText()` writes another text into the sprites of
one and reuses them, creating and freeing only the glyphs the new text has more or fewer. It is a
function over sprites, not a mesh of its own. The guide is [`docs/text.md`](./text.md).

### `stage-art/`

The layers of a painted scene, as sprites of the layer below — a facade like `text/`, but one that
owns its mesh. `StageArt` is a `Group` around one `FeatureSprites` of an internal kind
(`stageArtKind.ts`): `InstancePosition`, `FlatPlacement`, `QuadSize`, `Anchor`, `Rotation`,
`AtlasFrame`, `TextureColor`, `Fade`, `Visible` and `artOrder`, an attribute without a shader stage
that the sort reads, then the `features` of the caller; one sprite per layer, so a scene is one draw
call. `artSources.ts` reads the layers out of an atlas — a split-layer Aseprite sheet through the
`meta` that `AsepriteJson.parse()` keeps for the atlas it fills (`asepriteMetaOf()`, internal to
`texture/`), a trimmed atlas by the names of its frames, or a list of loose layers —, with the box,
pivot, depth, frames and tags of each. `loadArtSource.ts` loads a source the art does not hold at
once: it awaits a promise, takes the first value of a store item through a lease and then follows
the item for its reloads, and has `loadLayerFiles.ts` fetch, decode, trim and pack a list of files;
what it reads it hands to `StageArt`, which writes it into the layers. `artLayout.ts` maps artwork
pixels into the frame of the mesh, works out the depth compensation `k = (D + δ) / D` under a
`ParallaxProjection`, and turns the mesh into the plane through `ProjectionPlane#applyRotation()`.
`StageArt` keeps the pose of every layer in a `Float64Array`, writes a sprite only where a field
changed — the rotation and the fade straight into their buffers —, and sorts the stack in two stable
passes of `sortBy()`, `artOrder` and then `z`. `ArtLayer` is the handle of a layer; `artTrack()` and
`rampAt()` are pure functions of time over the shared easing of `utils/`, and `animationFrameAt()`,
which `ArtLayer#frameAt()` calls, lives in `texture/` beside `FrameBasedAnimations`. The module
imports `sprites/`, `texture/`, `vertex-objects/` and `utils/`, and from `stage/` only
`ProjectionPlane`, `IProjection` and `ParallaxProjection`; nothing else in the library imports it.
`src/stage-art/hot-path-allocations.stage-art.spec.ts` holds its hot paths free of allocations. The
guide is [`docs/stage-art.md`](./stage-art.md).

### `meshes/`

Models of one's own drawn many times, as `sprites/` draws pictures. `defineMeshKind()` merges the same features into a
kind that holds only what a model can use, and refuses the rest; `FeatureMeshes` is a `Group` with one instanced mesh
per part of the model and one pool for all of them, so a handle writes once for every part. `resolveParts.ts` reads the
parts out of an `Object3D`, each with its matrix baked into a copy of its geometry; `toNodeMaterial.ts` makes the node
material the stages are folded into, `meshMaterial.ts` folds them, and `instanceAttributeNames.ts` keeps an instance
attribute from the name of a vertex attribute of the model. The module imports `sprites/`, `vertex-objects/` and `utils/`.
`src/meshes/hot-path-allocations.spec.ts` holds `update()` free of allocations. The guide is the section
[Features on models of your own](./sprites.md#features-on-models-of-your-own-featuremeshes) of `docs/sprites.md`.

### `scatter/`

Where things stand on a ground without an edge. A `Scatter` answers the places of any rectangle from its seed alone, the
same ones whatever was asked before: `groves.ts` lays the species out, `ScatterJob.ts` makes the candidates of a rectangle
row by row under a deadline and thins them by their distance. `hash.ts` holds the integer hashes, on which every engine
answers the same bits, with one list of the salts that tell their uses apart; the noise of `wind/`, `water/` and
`grass/` and the numbers of a square of `ObjectSquares` come from it too, so a change there changes the worlds of the
pages. The module imports `utils/` alone. The guide is the section [Natural
scattering](./sprites.md#natural-scattering-scatter) of `docs/sprites.md`.

### `wind/`

Gusts that travel over the ground. `Wind` keeps the bytes of a tiling noise (`gustNoise.ts`, out of the
integer hashes of `scatter/`, worked out once per page) and a texture of the same bytes, so `gustAt()` on the
CPU and `gustNode()` in the shader read one thing; `update()` adds up how far the noise has drifted, wrapped to
one turn of it. `bendByWind()` is a feature per wind and set of options that holds the nodes of the wind itself,
no uniform per kind. `WindInternals` hands `bendByWind()` the angle of the sway, and `ground-shadows/` a count of
the changes of a wind, by which the near shadow map knows that a field has moved. The module imports `sprites/`,
`scatter/` and `utils/`. `src/wind/hot-path-allocations.spec.ts` holds `update()` and `gustAt()` free of
allocations. The guide is the section [Gusts that run over the
land](./open-world.md#gusts-that-run-over-the-land-wind) of `docs/open-world.md`.

### `map2d/`

Tiled-map integration on top of the sprite layer. `Map2D` holds a `Map2DTileStreamer` and
its `Map2DTileRenderer`s. Visibility is pluggable: `CameraBasedVisibility` culls tiles
against the camera frustum, nearest to the camera first and up to `maxVisibleTiles` of
them, `RectangularVisibilityArea` uses a plain rectangle of at most `maxVisibleTiles` tiles,
and both have `*Helpers` classes that visualise what they decided. `CameraBasedVisibility`
searches from the camera outwards through a `NearestFirstTileSearch`, over the two heaps
of `tileDistanceHeaps.ts`, and keeps the slot of every tile in a `TileSlotPool`, which
hands the slot of a tile that leaves the view to one that enters it. Both visibilities
write their result through a `VisibleTilesResult`, which holds the lists a result hands
out and writes the fields of `IMap2DVisibleTiles` for each way a call ends: the last result
handed back as it stands, a result with no tile to place, and a recomputation. Once a
frame loop has settled, neither visibility allocates anything in `computeVisibleTiles()` —
`src/map2d/hot-path-allocations.spec.ts` holds them to it —, and a tile that enters the view
costs its `Map2DTileCoords`. Both name each recomputation with the `serial` of its result,
and `Map2DTileStreamer` leaves a renderer out of `update()` while the result carries the
`serial` that renderer last laid out in a closed cycle and it reports no `hasPendingTiles`:
a standing view costs no pass over the tiles. `Map2DTileCoords`, `Map2DTileCoordsUtil` and
`tileKeys` define the coordinate and key scheme — every tile coordinate has exactly one key,
and code that invents a second spelling reintroduces duplicate tiles. `chunk-quad-tree/`
and `Map2DSpatialHashGrid` are the spatial indexes tile providers query; both empty an `out`
array before they fill it. The guide is [`docs/map2d.md`](./map2d.md).

### `fields/`

What stands on a wide ground. `SpriteField` cuts the sprites of one kind into chunks, a `FeatureSprites` each, so that
three.js culls them. `ImpostorField` holds, per species, such a field of impostors and a `FeatureMeshes` for the objects
near the camera; the sprite is the truth, and the hand-over copies its attributes into the model by the plan of
`impostorFieldKinds.ts`. Every write to a field goes out as `OnFieldChange`, which `ground-shadows/` follows. Two factories
of a `Map2D` fill the ground around a camera that travels: `FieldSquares` plants a field by a `Scatter` or a function of
places, `ObjectSquares` has the page set things down and undoes them. Both note a square in `createTile()` and work in
`PlantingBudget#update()`, which gives everything that joined its turns within the milliseconds of a frame; the terrain
and work of the page join the same way. The module imports `map2d/`, `scatter/`, `meshes/`, `sprites/`,
`vertex-objects/` and `utils/`. `src/fields/hot-path-allocations.spec.ts` holds its frames free of allocations. The guides are
[Fields](./sprites.md#fields-standing-sprites-in-chunks-spritefield) and [Endless
fields](./sprites.md#endless-fields-fieldsquares) of `docs/sprites.md` and [Things in an endless
world](./open-world.md#things-in-an-endless-world-objectsquares) of `docs/open-world.md`.

### `terrain/`

An endless ground from a height function. A `Terrain` keeps a `Map2D` per level, whose tiles it works out row by row as
work of a `PlantingBudget`, and `terrain.update()` copies those that are whole onto the tape of their level: a texture
addressed round and round, of which only the tile that arrived is uploaded, with the same heights in an array for the CPU
(`TerrainLevel.ts`). `height()` and `heightNode()` read one triangle out of the two, blended into the next coarser level at
the rim and while a tile rises. `TerrainMesh` draws one mesh per tile over the shared grids of `terrainGrid.ts`, whose index
leaves out what a finer level covers and hangs skirts from the rest; it reaches the levels through `TerrainInternals`. The
module imports `fields/`, `map2d/` and `utils/`. `src/terrain/hot-path-allocations.spec.ts` holds a still frame free of
allocations. The guide is the section [A ground with hills](./open-world.md#a-ground-with-hills-terrain-and-terrainmesh) of
`docs/open-world.md`.

### `ground-tracks/`

What marks the ground, drawn from straight above into one map around the viewer. `PrintRing.ts` keeps the prints of a kind in
a ring of slots written once, whose age the shader works out; `Press.ts` is what stands there now; `markMaterial.ts` draws
both, a push, a crush and a depth into the channels of a half-float target. `GroundTracks#update()` draws only when something
in the map changed. `bendByTracks()` is a feature whose stage runs before those of `wave()` and `bendByWind()`. The
module imports `sprites/`, `vertex-objects/` and `utils/`. `src/ground-tracks/hot-path-allocations.spec.ts` holds
a still frame and a write to a press free of allocations. The guide is the section [Tracks in the
ground](./open-world.md#tracks-in-the-ground-groundtracks) of `docs/open-world.md`.

### `ground-shadows/`

The shadows of a wide ground, drawn along the sun onto y = 0 of the world into three maps seen from above (`ShadeMap.ts`).
A `FieldMirror` keeps a copy of the objects of an `ImpostorField` in the scene of the map: it follows `OnFieldChange` for the
objects and compares the uniforms once an update, and its sprites draw the shadow pass of the impostors in white. What it
reports as changed decides which of the three maps is drawn; `runsWithTime.ts` names the attributes that change a shadow by
themselves, and the revision of a `Wind` tells of a gust. On hills a reader shifts its place along the sun by its height
instead of the map holding heights. `groundShade()` is the feature for what stands low. The module imports
`fields/`, `sprites/`, `vertex-objects/`, `wind/` and `utils/`. `src/ground-shadows/hot-path-allocations.ground-shadows.spec.ts`
holds a still frame free of allocations. The guides are [Shadows on the
ground](./sprites.md#shadows-on-the-ground-groundshadowmap) of `docs/sprites.md` and [Shadows that follow the
slope](./open-world.md#shadows-that-follow-the-slope) of `docs/open-world.md`.

### `water/`

A sheet of water as one object. `Water` holds a mesh, hidden until `update()` finds it in sight, whose world matrix it
writes itself. `waterNodes.ts` is its shader: the swell and the shore in the vertex stage; the bent copy of the
picture, the loss of light, the mirror, the sparks and the foam in the fragment stage. `swell.ts` writes the waves as
four vectors that shader and `height()` both read. `waterTextures.ts` makes two tiling textures from the integer hashes
of `scatter/`, which all waters share and the last one releases. `InFront.ts` keeps the drawing order: the sheet is
opaque with a high `renderOrder`, an object before it gets a higher one. The copy is three's `viewportTexture()`, the
mirror its `reflector()`, whose `updateBefore()` the water wraps to leave objects out and to size it by the picture
drawn. The module imports `scatter/hash.ts` and `utils/`. `src/water/hot-path-allocations.water.spec.ts` holds
`update()` and `stir()` free of allocations. The guide is the section [Water](./open-world.md#water-water) of
`docs/open-world.md`.

### `grass/`

A meadow of single blades. `grassRings.ts` holds the density by distance and the rings of patches, `grassBlades.ts` deals
the blades of a cell out by rank along a scrambled Sobol sequence, `grassNodes.ts` is the shader: place, bend and colour of
a blade in the vertex stage, and the colour of the turf. `GrassField` walks the patches from the coarsest ring down in
`update()`, counts the blades of each from its nearest place, and writes the world matrices itself. Every ring holds the
same blades in every cell, so a patch changes its ring without a blade that moves. A patch is a mesh with a geometry of its
own over the buffers its ring shares, for its `instanceCount`: three builds a shader anew for each mesh that counts by
`count`. The module reads the noise and the sway of `wind/`, `ground-tracks/` through `at()`, a terrain by its shape alone.
`src/grass/hot-path-allocations.spec.ts` holds `update()` free of allocations. The guide is the section [A meadow of single
blades](./open-world.md#a-meadow-of-single-blades-grassfield) of `docs/open-world.md`.

## 3. Resource lifecycle

**Writing or changing a `dispose()` means reading
[resource-lifecycle.md](./resource-lifecycle.md) first.** The rules there are binding —
a `dispose()` that breaks them is a bug, not a variation — and they answer:

- who owns what, and when a take-over is allowed at all (an instance releases what it
  created itself, nothing handed in, unless its own TSDoc promises otherwise);
- why a borrowed pool slot or factory tile still has to be given back;
- how to make `dispose()` idempotent, and how to prove it;
- what every public member does after `dispose()` — answer `undefined`, throw, or no-op,
  decided by its declared type;
- the teardown order for signals, eventize listeners, and `super.dispose()`;
- the checklist and the six test assertions to ship with a new `dispose()`.

## 4. Events and reactivity

The library leans on `@spearwolf/eventize` (synchronous event emitters) and
`@spearwolf/signalize` (signals, effects, memos, `SignalGroup`). Class hierarchies mix
in eventize; cross-object wiring is usually a signal link or an effect rather than a
manual subscription. When touching this code, the `using-eventize` and `using-signalize`
skills carry the semantics that differ from other libraries — especially effect re-run
conditions and cleanup.

## 5. Where tests live

- `*.spec.ts` next to the source, run by Vitest inside this package. Logic, coordinate
  math, buffer bookkeeping, descriptor parsing.
- `*.test.js` in `packages/twopoint5d-testing/test/`, run by `@web/test-runner` in real
  Chromium, Firefox and WebKit. Anything that needs a GPU context: geometry uploads, shader
  compilation, visual results.

A change to rendering or GPU-buffer code needs both.
