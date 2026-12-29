# CHANGELOG

All notable changes to [@spearwolf/twopoint5d](https://github.com/spearwolf/twopoint5d/tree/main/packages/twopoint5d) will be documented in this file.

The format is loosely based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- add `GrassField` with the types `GrassFieldOptions`, `GrassGround`, `GrassLook` and `GroundArea`: a meadow of single blades around the camera that never ends, on level ground (`ground`, a height) or on hills (`ground`, a `Terrain` or an object with `height(x, z)`, `heightNode(xz)` and optionally `normalNode(xz)`). The blades thin out with the distance and widen as they do, each sinking into the ground before it is left out; `update(camera)` lays the patches out once per frame and uploads no blade. All lengths but `area` count in blade heights: `bladeHeight` (1), `bladeWidth` (0.021), `density` (420), `reach` (300); `lean` (0.33) and `bend` (`[0.85, 2]`) shape a blade in radians, and `growth(xz)`, `color(xz, up)` and `ears(xz)` say as TSL nodes what grows where; `earLength` (0.2) makes the seed heads of `ears` thick ears or slender panicles. A `Wind` bends the blades and runs over them as light, a `GroundTracks` parts them and lays them down, and `sunAt(position)`, `light`, `finish`, `sunColor` and `shade` light them as they light a `Water`. `turfNode(position, bare)` answers the lit colour of the ground under and beyond the blades, `bare` where none grow, and `turfGlowNode(position)` the part of it brighter than white, for a bloom; `quality` (above 0 to 1) trades blades for width while the page runs, `bladeCount` counts them, `setSun()` and `setLook()` change the light. `new GrassField()` refuses what it cannot use, a `density` and `reach` of more than a million blades among it (see "A meadow of single blades: `GrassField`" in `docs/open-world.md`)
- add `PlantingBudget#join(work)` and `leave(work)`, with the type `BudgetWork`: work of the page that comes in steps — `{step(deadline), settled}` — takes its turn within the milliseconds the `FieldSquares` of a scene share, and `settled` of the budget counts it in. A work whose step throws gets no further step in that frame, and the error comes out of `update()` once the other work is done; what has no `step()` or no `settled` of `true` or `false` is refused with a `TypeError` (see "The time budget and the order of the squares" in `docs/sprites.md`)
- add `Terrain`, an endless ground of hills and valleys from a height function `(x, z) => height`, worked out square by square around the point of `follow()` within the milliseconds of a `PlantingBudget`: `height()` and `normal()` answer the ground as it is drawn to your code, `heightNode()`, `normalNode()`, `layerNode()` and `heldNode()` answer it to the shader, in the vertex and the fragment stage. `levels` run from fine tiles around the viewer to coarse ones out to the horizon, `layers` keep up to four values by place beside the heights, a tile that comes grows out of the coarser land over about half a second, for the shader and for `height()` alike, `settled` tells when the ground stands, and `onTile`, set at any time, is called with the box of every tile held and of every one that comes and goes. It refuses heights that are not finite or lie beyond ±32 768, levels that do not fit into each other and a texture wider than 8192 texels; `dispose()` leaves the budget to the caller (see "A ground with hills: `Terrain` and `TerrainMesh`" in `docs/open-world.md`)
- add a third argument, `spacing`, to the calls of `heightAt` of a `Terrain`: the distance between two samples of the level a height is worked out for, in units, so that a function softens steps and leaves out noise finer than that, which a coarse level draws as teeth. A `TerrainMesh` draws every fourth sample beyond its `fineWithin`, whatever the function was told. `height()` and `normal()` at a place no level holds, a `Scatter` and a `GroundShadowMap` go on asking with `x` and `z` alone, so give it a default (see "Steps and terraces far off" in `docs/open-world.md`)
- add `TerrainMesh`, the visible ground of a `Terrain`, drawn with a node material of the page's own whose `positionNode` and `normalNode` it sets and gives back on `dispose()`: no cracks between tiles and levels, tiles far off drawn with every fourth sample (`fineWithin`) after the others have sunk onto what is left, and a raycast that answers the place on the hillside. A material that is no node material or has a `positionNode` is refused (see "What stands on it, drives over it and clicks on it" in `docs/open-world.md`)
- add `SquareWindow` with the type `SquareWindowOptions`: `new SquareWindow(factories, {tileSize, view})` hands the squares of the ground around a moving point to one or several factories — `FieldSquares`, `ObjectSquares`, an `IMapTileFactory` —, `follow(x, z)` once per frame moves it, `dispose()` gives every square back, and `map` is the `Map2D` behind it. It refuses what is no factory with a `TypeError`, a `tileSize` or a `view` that is no finite number above 0 and a place that is not finite with a `RangeError`; what a factory throws as it takes a square back comes out of `dispose()` once all are given back, several as an `AggregateError` (see "The squares around whoever moves: `SquareWindow`" in `docs/open-world.md`)
- add `ObjectSquares` with the types `ObjectSquare` and `ObjectSquaresOptions`: `new ObjectSquares(make, {budget, seed})` is a factory for a `SquareWindow` or a `Map2D` (an `IMapTileFactory`), for things that come in ones and twos in an endless world — houses, lamps, colliders, triggers, sounds. `make({col, row, x, z, width, depth, group, random, onFree})` is called once for each square the map hands in, by `PlantingBudget#update()`, one square a step and nearest first to the middle of the squares held or to the point of `setFocus(x, z)`; what it adds to `group` stands in world coordinates under `root`, which the page adds to its scene, and not under the node of the renderer, which travels with the center of the map. When the map takes the square back, the functions given to `onFree()` run, the last one first, and the group leaves; a function given to `onFree()` of a square that is gone already runs at once. `random()` answers the numbers of the square from 0 up to 1, the same ones in the same order each time it is made, worked out from `seed` (a whole number, 0 by default) and the place of the square. A `make` that throws leaves nothing of its square behind, and the error comes out of the budget's `update()`; what `onFree()` functions throw comes out of `map.update()` or `dispose()` once all have run, several as an `AggregateError`. It disposes no geometry, material or texture, but has the renderer let go of the uniform buffers three.js keeps for each object still in the group, so that the clones of a model do not pile up over a long drive; what an object holds for itself, the bones of a `SkinnedMesh` with a skeleton of its own or the matrices of an `InstancedMesh`, goes through `onFree()`. A `make` or an `onFree()` argument that is no function, options that are no object and a `budget` that is no `PlantingBudget` are refused with a `TypeError`, a focus that is not finite and a `seed` that is no whole number with a `RangeError` (see "Things in an endless world: `ObjectSquares`" in `docs/open-world.md`)
- add `ObjectSquares#randomOf(col, row)`, the random numbers of any square of the grid, held or not, from the first one on: what two squares share — a wire from pole to pole, a fence, a river — is worked out by both from the same numbers. A `col` or a `row` that is no whole number throws a `RangeError` (see "Poles whose wires run from square to square" in `docs/open-world.md`)
- add `GroundTracks` with the types `GroundTracksOptions`, `GroundTracksRenderer`, `GroundPrint`, `GroundPrintKind`, `GroundPrintShape`, `GroundPress` and `GroundPressOptions`: footsteps, wheels and landings mark the ground, drawn from straight above into one map around the viewer (`size` units across, `mapSize` 2048 texels by default). `leave(kind, {x, z, yaw, length, scale, strength, mirrored})` leaves a print that fades over the `life` of its kind — each kind a ring of its own `capacity` (512), a full one giving up its oldest —, `length` draws it out behind its place by the way travelled, so that the prints of a wheel join into one even line at any speed; `press()` answers a handle for what stands there now, until `freePress()`. `at(xz)` answers push, crush and depth as a node for the vertex and the fragment stage, `follow(x, z)` moves the map on its texel grid, and `update(seconds, renderer)` draws it only when something in it changed, one draw call per kind (see "Tracks in the ground: `GroundTracks`" in `docs/open-world.md`)
- add the feature `bendByTracks(tracks)` for a sprite kind and a mesh kind: grass, bushes and litter lean out of the way of what comes and lie down where something trod, never longer than they were, before `wave()` at `MeshOrder.Offset − 10`; the uniform `tracksStrength` (1) sets how far. `GroundShadowMap` casts the objects of a field with the feature upright
- add `isDisposed` to `GroundShadowMap`; `Terrain`, `TerrainMesh`, `ObjectSquares`, `Water`, `Wind`, `GroundTracks` and `GrassField` have it as well
- add the option `heightAt` and the method `shadeAtPoint(point)` to `GroundShadowMap`, for a ground that is not the plane y = 0 — hills, a sloping street, a roof: `heightAt(x, z)` answers the height of the ground, and `shadeAtPoint()` reads the shadow at a whole position of the world, a `vec3` node, so every shadow starts at the foot of its caster and follows the slope it falls on. The maps lie around the ground under the camera as the sun lays it onto y = 0, the far map without `endless` around the ground at the origin, and the near map grows by the height of the camera above its ground; `groundShade()` reads by the height of the foot on such a map, and an added field that is moved, turned or lifted as a whole casts onto y = 0 of the world. A `heightAt` that is no function is refused with a `TypeError`, one that answers no finite number with a `RangeError` in `update()`, and `shadeAtPoint()` refuses what is no TSL node and a disposed map as `shadeAt()` does. A map without `heightAt` draws and reads as before (see "Shadows on hills and roofs" in `docs/sprites.md` and "Shadows that follow the slope" in `docs/open-world.md`)
- add `Wind` and its options `WindSettings`: gusts that travel over the ground along a fixed `direction` (`[1, 0]` by default, any length above 0), the same at the same place for the shader and the page. `gustAt(x, z)` answers the gust on the CPU, 0 calm to 1 its crest, `gustNode(xz)` the same as a TSL node in the vertex and the fragment stage, `x`, `z`, `directionNode` and `strengthNode` the direction and the strength; `update(seconds)` moves the gusts on, `speed` units a second (`[4, 13]`, a breeze and a storm), the gusts about `size` units apart (45); `strength` (0.5, from 0 a breeze to 1 a storm) is written at any time without a jump, since the way of the gusts is added up. `new Wind()` refuses a `direction` or `speed` that is no pair with a `TypeError`, a `direction` of length 0, a `strength` outside 0 to 1, a `speed` below 0 and a `size` that is not above 0 with a `RangeError`; a write of such a `strength` throws and leaves the old one. `dispose()` releases the texture of the noise, after which `gustNode()` throws and the numbers go on answering (see "Gusts that run over the land: `Wind`" in `docs/open-world.md`)
- add `Wind#drift`, how far the gusts have come along the direction since the wind was built, in units: what a page wants to travel with them as a whole — mist, the shadows of clouds, a texture that scrolls — moves by `wind.x * wind.drift` and `wind.z * wind.drift` (see "Dust, smoke and a cape: the gust on the page" in `docs/open-world.md`)
- add the feature `bendByWind(wind, options)` and its type `BendByWindOptions`, for sprites, impostors and models alike: what stands or hangs in the wind leans, is pressed by the gust at its foot and sways a little in between, curls evenly from the end that stays and keeps its length however hard it blows. `weight` is `'top'` (the default, sprites with `QuadSize`), `'height'` (models and impostors) or `'hang'` (banners and laundry, from their instance position down), `bend` how far the moving end goes in a breeze and in a storm (`[0.08, 0.5]`), `sway` the share that swings (0.15); its uniforms are `windBend` and, with `'height'` and `'hang'`, `windHeight` (1). `defineSprite()` and `defineMeshKind()` refuse a second one and a `wave()` of the weight `'top'` or `'height'` beside it, and `'top'` on a mesh kind, without `QuadSize` and beside `bendByTracks()`, where grass that gives way to feet takes `'height'`; a `GroundShadowMap` draws its near map with the bend in the frames in which the wind has moved on
- add `Water` with the types `WaterOptions`, `WaterLook`, `GroundArea` and `GroundHeight`: a level sheet of water for a lake, a sea to the horizon, a harbour, a flooded street or a basin of sludge, `new Water({level, ground, …})`, drawn after every other opaque object of the scene without a `renderOrder` or a layer on any of them. It shows the bed bent and turns it into the colours `shallow` and `deep` by the `absorption` per metre and channel, lays foam along the line where its `ground` — a `Terrain`, an object with `heightNode(xz)` in TSL nodes, or a number for a level bed — rises out of it, and mirrors the scene at `mirror: {scale: 0.5}`, or shows its `sky` colour with `mirror: false`; without a `ground` it is `depth` deep everywhere and has no shore. An `area` keeps it inside a rectangle, `unitsPerMetre` fits its waves to a scene that does not count in metres, `sunAt(position)`, `light` and `finish` hand its light and its haze to the page. What it shows brighter than white is written into the emission as well and glows under `createEmissiveBloom()`. Its lighting reads no light of the scene, it needs a `PerspectiveCamera`, and it is seen from above alone; an option it cannot use throws. `dispose()` releases all it built and leaves the scene (see "Water" in `docs/open-world.md`)
- add `Water#update(camera, seconds)`, which moves the waves on by the seconds since the last frame — 0 for a second view of the same moment, which shows the same waves and rings — and finds out whether the water is in sight — by its `area`, by the horizon, or by `Water#wet`, a set of boxes of the ground —, so that a water nobody sees copies and mirrors nothing (`Water#inSight` answers what it found); `Water#height(x, z)`, the surface as it is drawn, for what floats; `Water#stir(x, z, strength)`, rings and foam around a place for one frame, of which the last 1024, or four times `stirrers` where that is more, are kept without an `update()`; `Water#causticsNode(position)`, the net of light on the bed for the materials of the page; `Water#setSun()`, `Water#setWind()`, `Water#setLook()` and a writable `Water#level`, which change it while it lies in the scene without a new shader; and `Water#raycast()`, so that a `Raycaster` finds the still surface
- add `Water#inFront(object)`, which draws the opaque meshes of an object, those hung into it later included, after the water, so that no ghost of it is bent into the water beside its outline; `Water#unmirrored(object)`, which leaves an object out of the mirror; and `Water#forget(object)`, which takes both back

### Changed

- `GroundShadowMap#update()` and `FieldSquares#setFocus()` refuse a camera, a renderer or a place they cannot use after `dispose()` as they do before it; they had passed it over. What they can use they still pass over then
- perf: `GroundShadowMap` draws a mesh given to `addMesh()` only into those of its three maps its shadow can reach, by the `boundingSphere` of its geometry; it had drawn every mesh into every map. A mesh with `frustumCulled` off is drawn into all of them, for a geometry whose bounding sphere does not hold what it draws
- perf: `GroundShadowMap` draws, for a mesh added, removed, moved, given another geometry or a new `boundingSphere`, only the maps that show its shadow, where it lay and where it lies: beside the camera the near map alone, the middle and the far map once the next map in has moved on. A mesh with `frustumCulled` off draws every map (see "What the map draws, and when" in `docs/sprites.md`)
- perf: `FieldSquares` frees the objects of a square in one piece, in `destroyTile()`, a replant and `dispose()`: a row of ten squares of 1500 sprites given back takes 1.5 ms instead of 14. That holds for a square that fills its chunk alone: one that shares it with sprites of the page, or with another `FieldSquares` over the same field, is freed sprite by sprite as before. `onFree` is called with every object of the square first, and then all of them are freed; it had been called before each was freed, one by one
- perf: `GroundShadowMap#update()` allocates nothing in a still frame, wherever the camera stands: it had boxed 96 bytes a call for a camera at fractional places
- perf: an eased move of a `CameraRig`, a `StageTransition` and `rampAt()` allocate nothing per frame on V8 14.6 (Node 26) either: it had kept the progress of every easing as a heap number, 16 to 96 bytes a call, since an easing may be a function of the caller
- perf: `DynamicAtlas#upload()` sizes its staging canvas by the cells the call copies, so a small change goes up as a small upload also after a large frame; a canvas of up to four times the area a call needs is kept

### Fixed

- an `ImpostorField` turned as a whole casts along the sun of the world in a `GroundShadowMap` without `heightAt`, as one planted unturned does; its shadows had been turned along with the field. A page that turned the direction of `setSun()` back to make up for it leaves that out
- `GroundShadowMap#update()` hands the renderer back with its target and clear state when the renderer throws, as three does before its `init()` is through, and draws the maps with the next call
- `FeatureMeshes` draws a model with quantized geometry (`KHR_mesh_quantization`, as `gltfpack` writes it) where and as large as it stands: `position`, `normal` and `tangent` of its copy are floats before the matrix of the mesh is baked in; the species of an `ImpostorField` built from such an `Object3D` too (see "A forest of your own models" in `docs/sprites.md`)
- `ImpostorField#plantFrom()` refuses an `InstancedMesh` with children of its own, alone or in a group, with a `TypeError` that names the first child: the `GLTFLoader` hangs the child nodes of an instanced node there, and they would leave the scene with the object (see "A wood out of Blender: `plantFrom()`" in `docs/sprites.md`) (**BREAKING**). See the Migration Guide
- `ImpostorField#plantFrom()` refuses a `SkinnedMesh` and a `BatchedMesh` among the children of the object with a `TypeError` that names the child: planted, the one would stand in its bind pose and the other as a single geometry (see "A wood out of Blender: `plantFrom()`" in `docs/sprites.md`) (**BREAKING**). See the Migration Guide
- a `ParticleEmitter` with `puffs` keeps the interval `every` across `hold(false)` and `hold(true)`: held again within it, it puffs at its end, and after it at once, so the particles alive never outgrow `capacityOf(def)`. The interval counts on in `step()`, and `busy` is `true` until it has run out, so a host that steps only while `busy` keeps it as well (see "Breath at a door" and "Drawing on demand" in `docs/sprites.md`) (**BREAKING**). See the Migration Guide
- `ParticleEmitter#busy` is `true` after a `clearParticles()` that took particles, until the next `step()` has taken them off the mesh, so a host that steps only while `busy` shows none of them any longer (see "Drawing on demand" in `docs/sprites.md`)
- `tableFrame({views})` picks the view by the direction of an orthographic camera, as `ImpostorView` does: sprites of one `yaw` show one view, wherever they stand (see "Frames out of a table: `tableFrame()`" in `docs/sprites.md`)
- `StageRenderer#add()` looks at the stage and at itself again after every event of the join. A listener of the `resize()` of the stage that disposes the stage or the renderer keeps the stage out of `stages`, and one that adds the stage itself does not bring it in twice; a child `StageRenderer` keeps its holder then. A listener of that resize, or of the move of a child out of its holder, that gives the renderer another size has the stage take that size before it joins; one that hangs the renderer into the child, or makes the renderer compose while the stage has no `asPassNode()`, has the call refuse the stage with the error it throws up front. `OnAddToParent` goes out only from a child the renderer still holds after `OnStageAdded`
- a listener of `OnStageRemoved` may `add()` the child `StageRenderer` that `StageRenderer#remove()` takes out again: the child stays, once, with the renderer as its `parent`
- `StageRenderer#resize()` called by a listener while the renderer hands on another size has the last word: every stage and its `StageItem` end at the size of the later call, also when a stage refuses the older one — unless a stage refuses the later size: the renderer then goes on with the one before, the stages up to the one whose listener made the later call keep the later size, where they took it, until the next `resize()`, and those behind end at the size of the older call (see "Nested renderers" in `docs/stages.md`)
- a listener of `OnStageAdded`, `OnStageRemoved`, `OnAddToParent` or `OnRemoveFromParent` that calls `add()` or `remove()` of a `StageDirector`, or disposes one of its stages, changes the stack: the stage of an `add()` is a layer and drawn, a disposed or removed one leaves `stack` and `stages` alike. A stage taken out while it joins, from a listener of its resize as well, does not get in: `show()`, `replace()` and `push()` answer a cancelled `StageTransition`, `setStack()` goes on without it; of a `remove()` and an `add()` of that stage the last one counts. `replace()` whose listener of the join changes the slot of `from` is refused with an error, and `to` leaves the director (see "The transition" in `docs/stages.md`)
- a `StageDirector` with `drawing: 'on-demand'` draws every frame of a transition that runs in a director among its layers, directly or inside a `StageRenderer`, a `manual` one included (see "A director that draws on demand" in `docs/stages.md`)
- a `StageDirector#pop()` taken back by `reverse()` or `cancel()` freezes the layer below a `push()` with `below: 'freeze'` again, unless `run()` or `freeze()` has set it by hand meanwhile. A cancelled `hide()` or `replace()` of that layer gives it back running once a `pop()` has let it run, and one with `outgoing: 'freeze'` keeps it frozen until its own end, whatever the `pop()` does (see "Run and freeze" in `docs/stages.md`)
- `pixelate()` fills the blocks at the edge that reach past the picture by more than half: they take the last pixel of the picture
- the passes of a composing `StageRenderer` — a `RootRenderPipeline` or a `buildOutputNode` — clear to transparent black, whatever the clear color of the `WebGPURenderer` is, also with `alpha: false`: it tints none of the stages, and a `Stage2D` with a `postProcess` stays transparent where it draws nothing (see "Composed: one pass per stage, `buildOutputNode`" in `docs/stages.md`) (**BREAKING**). See the Migration Guide
- a `StageDirector` lets go of a shape, one `precompile()` compiled included, once a `StageMask` its effect names is disposed, so a `matte()` per level leaves neither a pipeline nor the scene of its mask behind. The shape drawn last goes with the next draw, one that still compiles once it is through, and what an effect throws from `dispose()` comes out of `dispose()` of the mask (see "No hitch: `precompile()` with masks" in `docs/stages.md`)
- a `FrameLoop` with a `maxFps` at the rate of the screen emits every frame where the rAF timestamps come in whole milliseconds, as in WebKit
- `FixedFrameLoop#reset()`, a write of `fps` and `dispose()` from a listener of `OnTick` keep `alpha`, `tickTime` and `tickNo` right: after `reset()` or `dispose()` the running tick does not count, `reset()` sends `OnRender` with all three at 0 and `dispose()` sends nothing more, and a new `fps` applies from the next tick on
- `new Display()` refuses a `WebGPURenderer` that another display holds or a display has released, one answered by `createRenderer` included (**BREAKING**). See the Migration Guide
- a new `AtlasTextureResource#atlasUrl` whose json cannot be fetched or read takes back the `atlasJson`, `imageUrl`, `imageCoords`, `texture`, `atlas` and `frameBasedAnimations` of the url before it, before the `error` event goes out; a failure of the url the values came from leaves them, and so does an `atlasJson` written from outside (see "Reloading and swapping" in `docs/textures.md`) (**BREAKING**). See the Migration Guide
- a `dispose` listener of the texture that a failed image, a failed `atlasUrl`, an atlas json without an image or an unreadable `atlasJson` releases may write another `imageUrl`, `atlasUrl`, `atlasJson` or `overrideImageUrl`, or dispose the `TextureResource`: the failure it leaves behind is neither recorded nor sent as an `error` event. A new `atlasUrl` does not leave the failure of an `atlasJson` written from outside behind: that json stays until the one of the url is there, and its `error` goes out
- `DynamicAtlas#add()` and `redraw()` take back a `save()` a draw callback leaves open, and ignore a `restore()` without a `save()` of its own, so no later frame is clipped to the cell of that one
- raising `VOBufferPool#usedCount` marks the slots it takes into use for upload in every buffer, static ones included, so what was written into them through the buffer reaches the GPU

### Migration Guide

#### `ImpostorField#plantFrom()` and the children of an `InstancedMesh`

**Before**

```ts
await forest.plantFrom(renderer, lamps);
```

**After**

```ts
for (const child of [...lamps.children]) scene.attach(child);
await forest.plantFrom(renderer, lamps);
```

`attach()` leaves each child where it stands in the world. Where `lamps` is a `Group` of `InstancedMesh`es, do so for the children of each of them.

#### `ImpostorField#plantFrom()` and a `SkinnedMesh`

**Before**

```ts
await forest.plantFrom(renderer, statues); // a Group of SkinnedMeshes
```

**After**

```ts
scene.updateMatrixWorld(true);
const first = statues.children[0] as SkinnedMesh;
const posed = first.geometry.clone();
// floats of its own: a quantized `position` cannot hold a posed vertex outside [-1, 1]
const position = new Float32BufferAttribute(posed.getAttribute('position').count * 3, 3);
const vertex = new Vector3();
for (let i = 0; i < position.count; i++) {
  first.getVertexAttribute('position', i, vertex);
  position.setXYZ(i, vertex.x, vertex.y, vertex.z);
}
posed.setAttribute('position', position);
posed.computeVertexNormals();

const copies = new Group();
copies.name = statues.name;
for (const statue of statues.children) {
  const copy = new Mesh(posed, first.material);
  copy.applyMatrix4(statue.matrixWorld);
  copies.add(copy);
}
statues.removeFromParent();
await forest.plantFrom(renderer, copies);
```

All copies stand in the pose of the first. Of a `BatchedMesh`, make an `InstancedMesh` of each of its geometries.

#### `ParticleEmitter#hold()` with `puffs`

A `hold(true)` within the interval `every` of the last puff waits for its end. An emitter that is to puff with every change of the hold to `true` takes a def with `burst`, which fires with each change from `false` to `true` and with `fire()`, and a `capacity` for the bursts alive at once:

**Before**

```ts
const def: ParticleDef = {puffs: {count: 5, every: 2}, life: 1, size: 1};
const breath = new ParticleEmitter(def, {texture});
```

**After**

```ts
const def: ParticleDef = {burst: {count: 5}, life: 1, size: 1};
const breath = new ParticleEmitter(def, {texture, capacity: 3 * capacityOf(def)});
breath.hold(false); // the first report fires no burst; from here on each change from false to true does
```

A burst does not repeat while the hold stays `true`.

#### The clear color of the renderer under a composing pipeline

**Before**

```ts
display.renderer!.setClearColor(new Color('#203040'), 1);
root.pipeline = new RootRenderPipeline(display.renderer!);
```

**After**

```ts
backdrop.scene.background = new Color('#203040'); // the lowest stage of `root`
root.pipeline = new RootRenderPipeline(display.renderer!);
```

A `StageDirector` composes its layers over a color of its own instead: `director.setClearColor(new Color('#203040'))`.

#### A `WebGPURenderer` for each `Display`

**Before**

```ts
const next = new Display(renderer); // the renderer of an earlier display
```

**After**

```ts
const next = new Display(new WebGPURenderer({canvas: renderer.domElement}));
```

A renderer belongs to one display for good; the canvas carries the next one.

#### A new `atlasUrl` that fails

**Before**

```ts
resource.atlasUrl = next; // the atlas of before stayed when it failed
```

**After**

```ts
resource.atlasJson = resource.atlasJson;
resource.atlasUrl = next;
```

A json written from outside has no url and stays until the new one is there.

## [0.29.0] - 2026-12-25

This release fills a wide ground with standing scenery: `bakeImpostor()` turns a model into pictures
from every side, `FeatureMeshes` draws your own models many times with the features of the sprites,
`ImpostorField` and `SpriteField` hold a forest or a meadow in chunks, `Scatter` says where it grows
and `FieldSquares` plants it around a camera without an end. `GroundShadowMap`, `LightPatches`,
`windAt()`, `Dissolve`, `Glitch` and the emission features with `createEmissiveBloom()` light it, move
it and break it up. The `three` peer dependency moves to `~0.188.0`; the Migration Guide at the end of
this section walks a project through it.

### Added

- add the feature `Glitch` and its type `GlitchApi`, written for a sprite kind and a mesh kind alike: the dynamic attribute `glitch` (0 whole, 1 gone, 0 for a new sprite or instance; values beyond the ends act as the ends) breaks the object up like a broken render — its bands, cut by the height above the foot, slip along the right of the camera by a new draw every step, with fringes of two colours, flicker, scanlines and blocks dropping out. The uniforms are `glitchBands` (8), `glitchHeight` (1), `glitchShift` (0.25), `glitchRate` (12, steps per second), `glitchColorA` (`[0, 1, 1]`) and `glitchColorB` (`[1, 0, 1]`), and `time` is shared with `wave()` and `AnimatedFrames`. The mesh stage runs at `MeshOrder.Offset + 50` (150) and the colour stage at `ColorOrder.Dissolve + 50` (450), so the shadow of a pass and its reflection follow it, and a `GroundShadowMap` redraws its maps while a `glitch` between 0 and 1 runs (see "Glitch" in `docs/sprites.md`)
- add `GroundShadowMap` and the feature `groundShade()` with the types `GroundShadowMapOptions` and `GroundShadowRenderer`: the shadows of the objects of an `ImpostorField` — the near ones included, swaying, dissolving and hiding as the field draws them — and of meshes of one's own flattened along the sun (an object off y = 0 casts its shadow shifted along the sun onto the ground), drawn from straight above into three maps (near, middle, far; `mapSize` 2048 by default, `endless` lets the far map follow the camera) that follow the camera on their texel grid and blend by the larger value, and drawn only in the frames in which something they show changed or moves; `add()` and `remove()` take a field in and out (a disposed field leaves by itself), `addMesh()` and `removeMesh()` a plain `Mesh`, `setSun()` the direction towards the sun, `shadeAt(xz)` answers 0 in the sun to 1 in shadow for any material, `update(camera, renderer)` draws what needs it after the fields' `update()` and hands the renderer back as it was, `removeMesh()` frees the renderer's state of the mesh's proxy, `dispose()` releases the targets, the mirrors and the proxy material; `groundShade(map)` darkens a sprite or a model by the shadow at its foot, by `groundShadeDarkness` (0.4); `new GroundShadowMap()` refuses options that are no object and an `endless` that is no boolean with a `TypeError`, a `mapSize` that is no power of two from 256 to 8192, a half that is no finite number above 0 and a `nearHalf` larger than `middleHalf` or a `middleHalf` larger than `farHalf` with a `RangeError`; `add()` refuses what is no `ImpostorField` with a `TypeError`, `addMesh()` what is no `Mesh` and an `InstancedMesh`, a `BatchedMesh` or a `SkinnedMesh` with a `TypeError`, both with an `Error` once the map is disposed; `setSun()` refuses what is no `Vector3` with a `TypeError` and a number that is not finite or a length of 0 with a `RangeError`, the sun staying as it was; `update()` refuses a camera that is no `Camera` and a renderer that is no `WebGPURenderer` with a `TypeError` and does nothing once the map is disposed; `shadeAt()` refuses an `xz` that is no TSL node with a `TypeError` and a disposed map with an `Error`; `groundShade()` refuses what is no `GroundShadowMap` with a `TypeError` and a disposed map with an `Error` (see "Shadows on the ground: `GroundShadowMap`" in `docs/sprites.md`)
- add the feature `Dissolve` and its type `DissolveApi`, the first written for a sprite kind and a mesh kind alike: the dynamic attribute `dissolve` (0 whole, 1 gone, 0 for a new sprite or instance) cuts the object through a deterministic 3D value noise of the base position, built on an integer hash so that it is the same on every browser and device, with no texture, alpha 0 where the noise lies under `dissolve` and a band of `dissolveEdge` above it mixed towards `dissolveEdgeColor`, while `dissolve` is above 0; its uniforms are `dissolveScale` (4), `dissolveEdge` (0.06) and `dissolveEdgeColor` (`[1, 0.6, 0.2]`), and its stage sits in the new band `ColorOrder.Dissolve` (400), after `Flash` (see "Dissolve" in `docs/sprites.md`)
- add the emission slots to `SpriteFeature`: `emissionSource`, `(frame, ctx) => vec3` with `ctx.color`, the color after the color stages of the kind and before `ColorOrder.Pass`, at most one feature per kind, and `emission`, ordered stages on it in the bands of `EmissionOrder` (`Base 0, Pass 1000`); `SpritePipeline` gets `emissionSource` and `emission`, `defineFeature()` refuses an `emissionSource` that is no function and an `emission` stage without a finite order, and the types `SpriteEmissionContext` and `SpriteEmissionStage` are exported (see "Writing a feature" in `docs/sprites.md`)
- add the sprite features `Emissive` and `EmissiveMap` and the type `EmissiveApi`: `Emissive` brings the dynamic attribute `emission` (`emissionR`, `emissionG`, `emissionB`, `emissionIntensity`, `setEmission()`, a new sprite at `(1, 1, 1, 1)`) and an `emissionSource` of the color of the sprite times it, its coverage the alpha of the sprite times the `opacity` of the material, `EmissiveMap` an emission stage at `EmissionOrder.Base` that reads the `emissiveMap` at the frame uv of the color source instead and requires `Emissive` (see "Glow: emissive sprites with bloom" in `docs/sprites.md`)
- add an emission stage at `EmissionOrder.Pass` to `Darken` and `ShadowMask`: the reflection of `ReflectionPass` and `BillboardReflectionPass` glows as dimmed as it is drawn, its emission times `reflectionColor.rgb` (the alpha `reflectionColor.a` reaches the coverage through the color stage), and the shadow of `ShadowPass` and `SegmentShadowPass` does not glow, its emission is `vec3(0)` while its coverage still darkens a glow beneath it; a pass of one's own leaves the emission out with `without: ['emissive']` (see "Passes" in `docs/sprites.md`)
- add `createEmissiveBloom()` and the type `EmissiveBloomOptions`: a `StagePostProcess` for `stage.postProcess = createEmissiveBloom({strength, radius})` that sets an MRT of `output` and `emissive` on the pass of the stage — the `emissive` output defaults to `vec4(emissive, output.a)`, the `emissive` property of three's TSL with the coverage of the fragment, so a mesh of one's own glows by its material (the `emissiveNode` of a node material, `emissive × emissiveIntensity` and the `emissiveMap` of a lit one such as `MeshStandardMaterial`), a material that sets neither writes no emission, and a sprite kind with an emission source writes its own —, blends that output as each material blends its color (an opaque material covers a glow behind it, a transparent one dims it by its coverage, an additive one leaves it), blooms the `emissive` texture with a threshold of 0 and adds the glow to the color, its alpha the alpha of the stage or, where the glow is brighter, the brightest channel of the glow up to 1, so the glow shows where the stage draws nothing; `strength` is a finite number, `radius` is in `[0, 1]`, and both are checked when the function is called, as are options that are no object, refused with a `TypeError`; the name of the output, `emissive`, is for a post-process of one's own as well (see "Glow only where it says so" and "More than the color: MRT" in `docs/stages.md`, and "Glow: emissive sprites with bloom" and "What runs on a mesh kind" in `docs/sprites.md`)
- add `emission` to `ParticleDef`, the glow over the life of a particle as stops `[t, color, intensity]` (`t` from 0 to 1 and never below the one before, a hex color, an intensity of 0 or more): the emitter writes the `emission` attribute of every particle and droplet each step, linear between stops, the first held before and the last after, and with intensity 0 — no glow — where a def has no `emission`; `ParticleSpriteApi` gains `EmissiveApi` (see "Particles" in `docs/sprites.md`)
- add the order bands `FrameOrder.Hull` (200), for a frame stage that cuts the quad to the content of what it shows, and `FrameOrder.Surface` (300), for one that works out from the depth and the normals of that content where the image is read and how it lies to the light, as `ImpostorSurface` does; `ImpostorHull` sits in `FrameOrder.Hull` (see "The pipeline" in `docs/sprites.md`)
- add the order band `ColorOrder.Light` (120), for a color stage that lights the sprite after `ColorOrder.Tint` and before `ColorOrder.Mask`, so that no light changes a mask, a fade or a flash; `ImpostorLight` sits in it (see "The pipeline" in `docs/sprites.md`)
- add `SpriteFrameNodes#impostor` and its type `ImpostorFrameNodes`, the pictures a sprite that shows an object from every side is blended from, the quad they are drawn on and, from a frame stage, where each picture is read (`at`), how far it is trusted there (`trust`), the `normal` and the `surface`, where the ray of the fragment meets the object, for the stages after the frame slot. Optional; of the built-in frame slots `ImpostorView` answers it (see "Writing a feature" in `docs/sprites.md`)
- add `bakeImpostor(renderer, object, {views, cellSize})` and the type `BakeImpostorOptions`: draws a three.js object from `views × views` directions of the upper hemisphere into one sheet and answers a promise of an `ImpostorSheet`; `views` is a whole number from 4 to 24, 12 by default, `cellSize`, the texels along a side of a picture, a power of 2 from 32 to 512, 128 by default. It bakes the colour of the materials before any light and the normals of every visible mesh, instances included, and of an `LOD` the first level; lights, points, lines and sprites are passed over, the object and the renderer are left as they were. It rejects with a `TypeError` for a renderer that is no `WebGPURenderer`, an object that is no `Object3D`, holds no visible mesh or holds a `SkinnedMesh` or a `BatchedMesh`, and options that are no object, with a `RangeError` for `views`, `cellSize` or a sheet out of range and for an object whose vertices span no finite radius above 0, and with an `Error` for a renderer that is not initialized (see "Impostors: a 3D object as a sprite" in `docs/sprites.md`)
- add the types `ImpostorSheet`, what `bakeImpostor()` answers, and `ImpostorSpriteOptions`: `options` is spread into those of `FeatureSprites`, `{...sheet.options}`, and holds the textures, the uniforms that describe the sheet and `alphaTest: 0.5`; `views`, `cellSize`, `center` and `radius` describe the sheet and the bounding sphere of the object; the sheet is the caller's, `dispose()` releases its three textures, and `options` throws afterwards (see "Who disposes an impostor" in `docs/sprites.md`)
- add `ImpostorSpriteKind`, the sprite kind that draws the object of a sheet from every side and from above, each sprite blended from the three pictures nearest to the direction of the camera, opaque, lit per pixel and cut to its content, with `position`, `yaw` and `scale` per sprite; and its features `ImpostorView`, `ImpostorScale` (type `ImpostorScaleApi`, the static attribute `scale`, 1 for a new sprite), `ImpostorSurface`, `ImpostorPlacement` and `ImpostorColor`, for a kind of one's own (see "The features of an impostor" in `docs/sprites.md`)
- add `ImpostorHull`, the feature of `ImpostorSpriteKind` that draws an impostor as a strip of eight bands cut to what its pictures show from the direction of the camera, in place of the full square: the same picture with fewer pixels, for three palm models 0.45 to 0.61 of those of the square on average over all directions, and up to 0.73 for a squat, dense palm from above; where the uncut square is less than 16 device pixels high on the screen, the strip is one rectangle around the object. It reads the texture `impostorHulls`, which `bakeImpostor()` works out and `sheet.options` holds; without it the sprite is the full square. It requires `ImpostorView`, and `defineSprite()` refuses it on another base than `gridBase({columns: 1, rows: 8})` and beside `QuadSize`, `Shear`, `Rotation`, `Anchor`, `Flip` and `NineSlice`, naming the fix (see "The features of an impostor" in `docs/sprites.md`)
- add `ImpostorLight` and `impostorLight({shade})`, with the types `ImpostorLightOptions` and `ImpostorShade`: the light of an impostor, a sun over an ambient of sky and ground, through the uniforms `impostorSun` — homogeneous as `shadowLight`, so `lightOf()` binds it —, `impostorSunColor`, `impostorSkyColor` and `impostorGroundColor`, or a TSL function `(albedo, normal, towardsSun)` in its place; a sun of `[0, 0, 0, 0]`, or a lamp where the sprite stands, gives no direction, and the ambient alone lights it; options that are no object and a `shade` that is no function are refused with a `TypeError` (see "The light on an impostor" in `docs/sprites.md`)
- add `ImpostorShadowPass` and its frame slot `ImpostorLightView`: the planar shadow of an impostor, `ShadowPass` with the view of the light `shadowLight` in place of that of the camera — the pass leaves out `ImpostorView` — and the placement of the sprites, so each object throws the outline it has as the light sees it, from its foot, turned by its `yaw`, whatever the camera sees; the camera decides only how sharp it is drawn, as for the sprite. Named `shadow`, with the uniforms `shadowLight`, `groundPlane` and `shadowColor` and the hook `shadowFallsOnPlane` of `ShadowPass`; its material tests the coverage against the alpha test of the sheet, 0.5, and no light of the kind reaches the shadow. A Fade or the alpha of a Tint fades the shadow, also below the 0.5 at which the sprite is switched off. `new FeatureSprites()` refuses it for a kind without `ImpostorView`, and refuses an impostor kind under `ShadowPass` and `SegmentShadowPass` — every pass that brings `PlanarShadow` and keeps `ImpostorView` —, naming `ImpostorShadowPass`, and under `ReflectionPass` and `BillboardReflectionPass` — every pass that brings `MirrorAtPlane` and keeps `ImpostorView` —, saying that no ready-made pass mirrors an impostor yet (see "The shadow of an impostor" in `docs/sprites.md`)
- add `FrameHull`, `bakeFrameHulls(table, image, {alphaTest})` and the type `BakeFrameHullsOptions`: the cut to content for ordinary sprites. `bakeFrameHulls()` works out, from the alpha of the image a `FrameTable` was cut from — a `CanvasImageSource` at its measures, drawn into an `OffscreenCanvas`, or its pixels as `getImageData()` answers them —, a strip of eight bands around the content of each entry, the content grown by at least half a texel, and answers a float `DataTexture` of ten texels per entry, 204 entries to a row, the caller's; a pixel counts from an `alphaTest` of 1/255 on by default. `FrameHull` reads it as the texture `frameHulls` and moves the lines of `gridBase({columns: 1, rows: 8})` to the cut of the entry the frame comes from, a local stage at `LocalOrder.Slice` and a uv stage at `UvOrder.Slice`, so the sprite draws the same picture with fewer pixels — the plants of the lookbook's `swaying-grass` 0.56 of their quads —, turned, trimmed and flipped frames and blended sprites included; without the texture it is the full quad. `defineSprite()` refuses it on another base and in a kind without `TableFrame` or a form of `tableFrame()`, naming the fix; `bakeFrameHulls()` refuses a table that is no `FrameTable`, pixels that are not four bytes a pixel of their measures and options that are no object with a `TypeError`, an `alphaTest` that is no number from 0 to 1, a table of more than 417 792 entries — more than 2048 rows of cuts, the most every device takes — and an image smaller than the atlas its frames lie in with a `RangeError`, and an image without measures with an `Error` (see "Cut to the content: `FrameHull`" in `docs/sprites.md`)
- add `SpriteFrameNodes#entry`, the entry of the frame table a frame was read from — with views, `frame · views + view` —, for a stage that reads more of that entry; `TableFrame` and `tableFrame()` answer it (see "Writing a feature" in `docs/sprites.md`)
- add the feature `InstanceScale` and its type `InstanceScaleApi`: the static attribute `scale`, one uniform factor per instance, 1 for a new one, data alone — the built-in placement of a mesh kind reads it, no placement of a sprite kind does; it shares the attribute name `scale` with `ImpostorScale`, so a hand-over from an impostor writes `sprite.scale` and `instance.scale` alike (see "Built-in features" in `docs/sprites.md`)
- add `defineMeshKind({features})` and the types `MeshKind`, `MeshKindApiOf` and `MeshInstanceOf`: the features of a sprite kind merged without a base, the base being the geometry of each part of a model; it refuses a kind without `InstancePosition` and a feature that fills `frame`, `frameStage`, `local`, `uv`, `colorSource`, `placement`, `emissionSource` or `emission`, naming the slot and the fix, and `Orientation`, which the built-in placement does not read, naming `Yaw`, and `SegmentEnd`; the `checkKind` of a feature is shown a kind whose `base` is `undefined` (see "What runs on a mesh kind" in `docs/sprites.md`)
- add `FeatureMeshes` and the types `FeatureMeshesOptions` and `FeatureMeshesPart`: a `Group` that draws a mesh kind over models of one's own, one `Mesh` per part — every `Mesh` under an `Object3D`, its place relative to the root baked into a copy of its geometry, or a list of `{geometry, material}` — all over one pool of a fixed `capacity`, so one handle (`createInstance()`, `freeInstance()`, `instancePool`) moves every part; the built-in placement scales by `InstanceScale`, turns by `Yaw`, the normals included, and moves by `InstancePosition`, the `mesh` stages follow it and the `color` stages act on the lit colour, ahead of fog; each part draws with a node material derived from the one handed in — a node material cloned, one of `MeshBasicMaterial`, `MeshLambertMaterial`, `MeshPhongMaterial`, `MeshStandardMaterial`, `MeshPhysicalMaterial` and `MeshToonMaterial` converted as three's renderer converts it, sharing its colours and `userData` with the source —, and `setMaterials()` swaps them, deriving each source once per part; an instance attribute named like a base attribute is stored as `instance_<name>` (the vertex colours of a `.glb` beside `Tint`), and the handle, `attributeUsage` and `instancePool.touchVO()` keep the name of the feature; `update()`, `setUniform()`, `bindUniform()`, `unbindUniform()`, `getTexture()`, `setTexture()` and `touchTexture()` as on `FeatureSprites`; a full pool answers `undefined` and warns once; `dispose()` releases the copies of the geometries, the derived materials, the pool and the uniforms and textures, never a geometry or material of the caller, and fires the `dispose` event of the group once; an invisible mesh is no part, and a mirrored one keeps its winding; the parts are no raycast targets; the constructor refuses parts without a `Mesh` — naming an invisible root —, a part without `position`, with a list of materials or with morph targets, a `SkinnedMesh`, an `InstancedMesh` or a `BatchedMesh` among the parts, an `instance_<name>` taken already, a `capacity` that is no whole number of 1 or more, a stage that reads `ctx.frame` or `ctx.uv` — destructuring included —, a node material that sets its own `positionNode`, `vertexNode`, `outputNode` or `fragmentNode`, naming the property and a mesh or colour stage as the fix, and an instance attribute whose new name would change the handle (see "Features on models of your own: `FeatureMeshes`" in `docs/sprites.md`)
- add the weight `'height'` and the axis `'wind'` to `wave()`: `'height'` weighs a vertex by `clamp((vertex.y − instancePosition.y) / waveHeight, 0, 1)²`, the height of the placed vertex above its instance position, and reads neither frame nor uv, so a model of `FeatureMeshes` and an impostor sprite sway by the same amount; it brings the uniform `waveHeight`, 1 to start, and takes `'x'` as its default axis. `axis: 'wind'` moves along `(windDirection.x, 0, windDirection.y)`, the shared `vec2` uniform `windDirection`, starting at `[1, 0]`, normalized in the stage; a zero direction is calm, and a `waveHeight` of 0 sways everything above the foot, neither a NaN. `wave({weight: 'top'})` is refused on a mesh kind, naming `'height'`, and an unknown weight is refused naming `'top'`, `'uniform'` and `'height'` (see "Waves: sway and scroller" in `docs/sprites.md`)
- add `SpriteField` and the types `SpriteFieldOptions`, `SpriteFieldHandle` and `SpriteFieldPlace`: a `Group` that draws standing sprites of one kind cut into squares of its XZ plane, `chunkSize` to a side, one `FeatureSprites` per square that holds sprites — a chunk with a bounding sphere around the feet of its sprites widened by `extent` and `frustumCulled` on, its passes culled with it, so only the chunks in view are drawn, one draw call each and those of each pass — two for a ready-made pass, whose transparent, double-sided material three draws in two passes; `chunkSize` and `extent` are required — `extent` may be set later, the next `update()` sets every sphere anew —, the other options are those of `FeatureSprites` every chunk shares, every attribute of the kind is static on every chunk — one a feature makes dynamic by default, `Fade`, `Flash`, `Rotation`, as well — unless `attributeUsage` names it `dynamic` or `stream`, and `geometry`, `material`, `capacity`, `grow` and `maxCapacity` are refused as the field's; without `passes` the chunks share one material the field builds. `plant(places, init?)` sizes each new chunk to its square before the first sprite and answers the handles in the order of `places`; `createInstance(x, y, z)` puts one sprite into the chunk of its square — a new chunk of 64, a full one grown to twice its capacity without a note on the console — and never answers `undefined`; `freeInstance()` disposes the chunk it empties, and `clear()` frees every sprite and chunk and, unlike `Object3D#clear()`, leaves a child the caller added. A handle forwards the API of the kind to its sprite wherever it lives; a sprite written into another square moves into that square's chunk in the next `update()` with its handle and values; once freed, `alive` is `false`, the handle reads the last values and every write and method call throws. `forEachWithin(x, z, radius, callback)` calls back with the handles whose foot lies within the circle, reading only the chunks it touches; `chunks` hands out the `FeatureSprites` for a `SpritePicker`; `setUniform()`, `bindUniform()`, `unbindUniform()`, `setTexture()`, `getTexture()` and `touchTexture()` reach every chunk, later ones included. `update()` once per frame makes the moves, sets the bounds and uploads what was written through a handle — nothing in a frame without a write, but for an attribute named `dynamic` or `stream` — and throws a `RangeError`, several as an `AggregateError`, for a sprite written outside the squares a field tells apart (`floor(x / chunkSize)` and `floor(z / chunkSize)` within [-33554432, 33554431]) or into a full square, after the rest of the frame is done, the sprite left in its chunk, and with it what a chunk's `update()` throws, once every chunk has uploaded; `plant()` and `createInstance()` refuse such places and squares of more than 2^24 sprites up front. `uniforms`, the record of uniform nodes of its sprites, the very nodes `setUniform()` writes, there from construction and `undefined` once disposed, lets a ground read them — `lightPatchesAt(positionWorld, field.uniforms!)` — and follow every `setUniform()` with no `uniform()` nodes of its own. `dispose()` releases the chunks and the material the field built, never a texture of the caller (see "Fields: standing sprites in chunks: `SpriteField`" in `docs/sprites.md`)
- add `ImpostorField`, the types `ImpostorFieldOptions`, `ImpostorFieldHandle`, `ImpostorFieldHit`, `ImpostorFieldPlace`, `ImpostorSpeciesOptions`, `ImpostorFieldSpecies`, `ImpostorFieldApiOf`, `PlantFromOptions` and `UniformReach`, and the event `OnFieldChange` with `IFieldChange` and `ImpostorFieldChange`: a `Group` that draws standing objects of one's own models as models near the camera and as impostors far off. `addSpecies(name, {sheet, parts, materials?})` adds a species — a sheet out of `bakeImpostor()` and the parts of the model as `FeatureMeshes` takes them —, drawn as a `SpriteField` of impostors of the field's `chunkSize` and a `FeatureMeshes` of `nearLimit` instances; `features`, listed once, run on both forms and are refused, naming the form, where one cannot run them, and `spriteFeatures` light the impostor in the place of `ImpostorLight`. `plant(species, places)` and `createInstance(species, place)` plant objects at `{x, y, z, yaw?, scale?}`; every object is one handle with the API of the mesh kind, `species` and `alive`, and writes into its impostor, which the field copies into the model instance of a near object, by name, at the hand-over and at every later write. `update(camera, renderer)` once per frame picks as models the nearest `nearLimit` objects whose sphere lies nearer than `reach` times its radius — `reach` worked out from `texelZoom`, 1 by default, the field of view and the drawing buffer, never below 6 radii, or fixed through `reach` —, lets one go only beyond 1.1 times the reach, picks again once the camera moved 5 % of the shortest near distance or after a plant, a free, a move, a change of `visible` or of the reach, culls the parts of each species around its near objects, hides them without one, and uploads only what was written. `visible` below 0.5 hides an object in both forms and keeps it from being near; `shadow: true` throws the impostor shadow of every object, the near ones included. `setUniform()` and `bindUniform()` reach every form of every species that declares the name, `species(name).setUniform()` one species, and `{form: 'sprite' | 'model'}` narrows either to one form. `forEach()`, `forEachWithin()` and `forEachNear()` read the objects; `OnFieldChange` reports `{field, planted, freed, moved, hidden, written}` once per `update()` that had a change. `freeInstance()`, `clear()` — which leaves a child the caller added — and `dispose()` free handles, which then read their last values and throw on every write; `dispose()` releases the sprite fields, the models and the derived materials, never a sheet, a part or a material of the caller. `plantFrom(renderer, object, {species, straighten, bake, materials})` plants the copies of one object of a loaded scene — an `InstancedMesh` as `GLTFLoader` builds it for `EXT_mesh_gpu_instancing`, a `Group` of `InstancedMesh`es of one count (each mesh a part) or an `Object3D` of `Mesh`es sharing one geometry and material — each copy at the place of its matrix in the local space of the field, taken apart into position, `yaw` and the mean of its axis scales, and answers the handles in the order of the copies. Into a species added before (`species`) it plants; without `species` it adds a species under the name of the object, its parts the geometries and materials of the object and its sheet baked by `bakeImpostor(renderer, …, bake)`, and the sheet is the field's, disposed by `dispose()`; `materials` — one source material per part or one for all, as `addSpecies()` takes them — are those of the species it adds, so its models and its tilted copies draw with them and can be lit by the same `shade` as its impostors. A copy is tilted when its up axis leans more than 0.5° from +Y, its axis scales differ by more than 0.5 % or it is mirrored: with `straighten` left out it stays tilted in an `InstancedMesh` per part and call that the field owns — no handle, no feature, no shadow — and the first such call of a field warns once, `straighten: false` keeps it silently, `straighten: true` stands it upright; the object leaves its parent and stays the caller's, and `clear()` and `dispose()` take the tilted meshes away. Refused: `reach` beside `texelZoom`, a `chunkSize`, `texelZoom` or `reach` that is no finite number above 0, a `nearLimit` that is no whole number of 1 or more, a feature the field lists itself, a sprite feature that is no light, a species name taken or not added, a place whose numbers are no finite numbers, a uniform no form declares, an `update()` with a camera that is no three.js `Camera` and, with `texelZoom`, one without a renderer or with a camera that is no `PerspectiveCamera`, and in `update()` a `scale` written through a handle that is no finite number of 0 or more, which keeps the object out of the pick until a later write, and in `plantFrom()`, which rejects, options that are no object, a `species` that is no string, a `straighten` that is no boolean, a `bake` or `materials` beside `species`, `materials` that are no material or list of them and an object that is none of the three forms, with a `TypeError`, a mesh of a group that is moved, turned or scaled within it, an object without a name or with the name of a species where it adds one, a species not added and parts that differ from the species', with an `Error`, a copy whose matrix is not finite and a list of `materials` of another length than the parts, with a `RangeError` — nothing is planted or baked then, and a sheet baked is disposed; a species added stays where only `plant()` refused the places. `pick(ray)` answers the nearest object a world-space three.js `Ray` hits as `{handle, point, distance}`, or `undefined`, model or impostor alike: each object that passes a sphere test is tested as its model stands at rest at its place — scale, a turn about +Y by `yaw`, the position, under the matrix of the field — through `Mesh#raycast()`, so the `side` of the materials counts, `point` and `distance` in world space. It sees each object where the last `update()` read it or where it was planted since, never one hidden through `visible` or of scale 0 nor a tilted copy of `plantFrom()`, and it runs over every object and allocates: for a click, not every frame. It refuses a `ray` that is no `Ray` with a `TypeError`, a coordinate that is not finite and a direction of length 0 with a `RangeError`, and answers `undefined` once disposed. `species(name).uniforms` (`ImpostorFieldSpecies#uniforms`) answers the record of uniform nodes of a species' impostors, the very nodes `setUniform()` writes, there from construction and `undefined` once disposed: `lightPatchesAt(positionWorld, field.species('oak').uniforms!)` follows every `field.setUniform()` (see "Fields of your own models: `ImpostorField`" in `docs/sprites.md`)
- add `Scatter` and the types `ScatterOptions`, `ScatterPlace`, `ScatterGrove` and `ScatterJob`: the places of a forest — groves, thickets and clearings — answered from values over the ground at each point and never from a list of what was placed, so the same `seed` answers the same places for the same ground on every machine, whichever rectangle asks. `new Scatter({seed, spacing, density?, groves?, species?, scale?, heightAt?})` takes a whole-number `seed`; `spacing`, `[densest, sparsest]`, the least distance between two places where the density is 1 and where it is 0, of two candidates closer than the larger of their spacings the one of higher priority standing; `density`, a value noise of a feature about `scale` units across and `octaves` octaves (3 by default), 0 below `clearings` (0 by default) and rising from 0 above it, handed to `fn(x, z, density)` where given, which answers the density that counts — 1 everywhere without `density`, and `scale` required unless `fn` is given; `groves`, the cells of a Voronoi diagram about `size` units apart, each of one species drawn by weight from `groves.species`, a place within `mix` (0 by default) of a border perhaps of the neighbour's, or `species` beside them, drawn by weight at each place — the species stand in exactly one of the two; `scale.range`, required with `scale` and `[1, 1]` without it, by the age of the grove where `scale.byAge` is set; `heightAt(x, z)` for the `y` of a place, 0 without it; `under: {scatter, shade}`, the density shaded by the density of another scatter — `min(1, density · (1 − shade · its density))`, `shade` from −1 to 1, so an undergrowth thins under dense trees and a negative `shade` thickens it, `densityAt()` and `spacingAt()` including it —, `avoid: {scatter, radius}`, no place closer than `radius` to a place of the other scatter whatever its scale, and `around: {scatter, from, to, weight}`, `weight` added once to the density a candidate stands by, up to 1, where a place of the other scatter lies from `from` to `to` away — both read the places of the other scatter around the rectangle asked, so an undergrowth is seamless across squares too, a `squareJob()` works their rows first under the same deadline and `findPlace()` honours them, while `densityAt()` and `spacingAt()` leave them out — (the types `ScatterUnder`, `ScatterAvoid`, `ScatterAround`, `ScatterSpecies`), where a species entry may be `{weight, under?, avoid?, around?}` instead of a number and its layers replace the scatter's of the same name, its own `under` in the stand test of its candidates. A place is `{x, y, z, yaw, scale, species, age}`, `age` 1 in the middle of its grove, 0 on its border and 0 without groves, as `SpriteField#plant()` and `ImpostorField#plant()` take it. Three ways to the places: `placesWithin(x0, z0, x1, z1)` answers those of the rectangle `x0 ≤ x < x1`, `z0 ≤ z < z1`, ordered by their grid cell, two rectangles side by side the places of their union to the last bit; `placesOfSquare(col, row, size)` those of a square of a grid; `squareJob(col, row, size)` the same work in steps, its `step(deadline)` working grid row by grid row until a read of `performance.now()` is at or past `deadline`, at least one row per call, answering whether it is done, and `places` then those of `placesOfSquare()` bit for bit. `findPlace(x, z, radius, isFree)` answers a place within `radius` of a point where the density and the layers let one stand and `isFree(x, z, spacing)` agrees, or `undefined`, nearest candidate first, so the same call answers the same place; `densityAt()`, `groveAt()` — `{species, age}`, without groves drawn by the unit square of the point and so no prediction of a place's species — and `spacingAt()` read the fields at a point. Refused: in `new Scatter()` options that are no object, a `density`, `groves` or `scale` that are no object, a `spacing` or `scale.range` that is not two numbers, a `density` with neither `scale` nor `fn`, a `density.fn` or `heightAt` that is no function, weights that are no object, species in both places or in neither, a `scale.byAge` that is not `true` or `false`, `scale.byAge` without groves, an `under`, `avoid` or `around` that is no object and a `scatter` in them that is no `Scatter`, with a `TypeError`, and an `under.shade` outside −1 to 1, an `avoid.radius` or `around.weight` that is no finite number above 0, an `around.from` below 0 or an `around.to` not above it, a species entry that is no number above 0 and no object with such a `weight`, a `seed` that is no whole number, a `spacing` or `scale.range` whose values are no finite numbers above 0 or out of order, a `density.scale` or `groves.size` that is no finite number above 0, a `groves.mix` below 0, `octaves` that are no whole number of 1 or more, `clearings` outside 0 to 1 — checked beside a `density.fn` without `scale` as well — and a weight that is no finite number above 0 or weights without a species, with a `RangeError`; in `placesWithin()` a coordinate that is not finite and a rectangle whose end lies before its start, in `placesOfSquare()` and `squareJob()` a `col` or `row` that is no whole number and a `size` that is no finite number above 0, in `findPlace()` an `x`, `z` or `radius` that is not finite or a `radius` not above 0, with a `RangeError`, and an `isFree` that is no function, with a `TypeError`; in `ScatterJob#step()` a deadline that is no number or `NaN`, with a `TypeError` (`Infinity` finishes the job), and every step after one that threw, with an `Error`; a `density.fn` answer that is no number from 0 to 1 and a `heightAt` answer that is no finite number throw a `RangeError` out of the call that read them, nothing clamped. `Scatter` imports nothing of three.js and nothing of the DOM, so it runs in a worker (see "Natural scattering: `Scatter`" in `docs/sprites.md`, and its recipe "A forest with its undergrowth": trees, then grass, flowers and lanterns that follow them through `under`, `avoid` and a lantern's own `around`)
- add the feature `LightPatches`, the node `lightPatchesAt()` and the type `LightPatchesUniforms`: slow patches of cloud and leaf shadow drifting over the ground with the wind, a colour stage that multiplies `rgb` by a light factor between `lightPatchesShade` and 1 — two octaves of a 2D slice of the value noise of `Dissolve`, the same patches on every browser and device, scrolled along the normalized `windDirection` by `lightPatchesSpeed · time` — and written for a sprite kind and a mesh kind alike, with no attribute; the uniforms `lightPatchesScale` (30 units, about the size of a patch), `lightPatchesShade` (0.65) and `lightPatchesSpeed` (2 units per second) belong to the kind, `windDirection` and `time` are declared shared exactly as `wave()` and `AnimatedFrames` declare them, so one `setUniform('windDirection', …)` turns sway and drift alike and a zero `windDirection` holds the patches still; it acts at `ColorOrder.Light + 10` (130), after `ImpostorLight` and the tint and before `Mask`, `Fade`, `Flash` and `Dissolve`, and reads three's `positionWorld`, the placed vertex carried to the fragment, so a sprite and a model standing in one patch darken alike — on an impostor kind with `ImpostorSurface` the point where the ray of the fragment meets the object, which the frame carries as the new `ImpostorFrameNodes#surface`, so an impostor darkens by the patch at the surface it shows and the hand-over of an `ImpostorField` keeps the patch; `lightPatchesAt(position, uniforms)` answers the light factor to multiply a plain material's colour by — `uniforms` the record of nodes of sprites or meshes with `LightPatches`, or `uniform()` nodes of one's own — and throws a `TypeError` for a `position` that is no node, for `uniforms` that are no object (`undefined` after `dispose()` included) and for the first of the five names that holds no node; the uniform values are not checked (see "Patches of light: `LightPatches`" in `docs/sprites.md`)
- add `windAt()` and the types `WindOptions`, `WindRange` and `WindValues`: one strength from 0 to 1 answers `amplitude`, `frequency` and `speed`, the values of `waveAmplitude`, `waveFrequency` and `waveSpeed`, blended between a breeze and a storm per layer by the option ranges (defaults `[0.2, 1.4]`, `[0.05, 0.12]`, `[0.15, 0.6]`), and `strength`, the clamped input, and `eased`, its square, for values of one's own; a strength outside 0 to 1 is clamped, one that is not finite, a range that is no pair of finite numbers, options that are no object and an option it does not know are refused (see "Wind: `windAt()`" in `docs/sprites.md`)
- add `FieldSquares` and `PlantingBudget` with the types `FieldSquaresOptions`, `FieldSquaresPlaces`, `FieldSquaresPlace`, `FieldSquaresHandle` and `FieldSquaresReplantOptions`: `new FieldSquares(field, (col, row) => places, {budget?, init?, onFree?, growIn?})` is a factory of a `Map2D` (an `IMapTileFactory`) that makes a `SpriteField` or an `ImpostorField` endless — `createTile()` takes note of the square the map hands in and answers it at once, never `noTileCapacity`, and `destroyTile()` frees the objects planted for that square, `onFree(handle)` called before each while it is alive, an object the page freed passed over and objects planted outside the map left alone; the squares are planted by `PlantingBudget#update(seconds)`, called once per frame after `map.update()` and before the fields' `update()`: within `ms` milliseconds a frame (3 by default), checked through `performance.now()` before each step — one call of the function of places or one square planted —, so no frame works past it by more than one step, the pending square nearest to the focus of `setFocus(x, z)` first while one is set, else nearest to the middle of the squares held, the factories handed one budget taking turns to go first and a factory without one working under one of its own of 3 ms; places may be `{scatter, species?}` in place of a function — the factory works the `squareJob()` of each square grid row by grid row under the budget, a started job keeping its turn until its square is planted and a square taken back mid-job dropping it, `species` keeping the places of the species named, `init` handed the `ScatterPlace`, and two fields of one scatter each working its squares —; a place of an `ImpostorField` names its `species`, and `init(handle, place)` is called in the order of the places; with `growIn` seconds, each object a square plants starts at `dissolve` 1, written before `init`, and runs linearly down to 0 over `growIn` seconds, whatever `init` wrote to `dissolve`, the frame that plants leaving it at 1 and a `growIn` of 0 dissolving nothing in; `replant(places, {seconds, from?, reach?})` takes the places in the forms of the constructor's and dissolves each object from the `dissolve` it holds to 1 over `seconds / 2`, starting after `seconds / 2 · min(1, d / reach)` — `d` its distance on the ground from `from`, a point `{x, z}` in the local space of the field and by default the focus while one is set, else the middle of the squares held, `reach` by default the farthest object, so that layers of different extent stagger alike with one `reach` handed to each —, frees a square whose last object is gone, `onFree` first, and plants it anew from the new places under the budget, dissolving in over `growIn`, else over `seconds / 2`, a factory built from `{scatter}` replanted from a `{scatter}` only, since its `init` is handed a `ScatterPlace`, and one built from a function from either; squares not planted yet, a started `Scatter` job and squares whose places failed are planted from the new places, objects already dissolving out for an earlier replant keep their run and the newest places win; on a kind without `Dissolve`, and with `seconds` 0, every square is freed at once; `setFocus(x, z)` sets a point in the local space of the field, `x` and `z` on the ground, and allocates nothing, so that a page under `CameraBasedVisibility`, whose squares reach towards the horizon and whose middle lies out in the view, calls it every frame with the camera's `x` and `z` and the squares at the camera are planted first, and `clearFocus()` goes back to the middle of the squares held; `PlantingBudget#ms` may be set between frames, the next `update()` reading it, and `PlantingBudget#settled` is `true` when no factory sharing the budget holds a square handed in and not planted — pending, its places waiting, its `Scatter` job running — nor a dissolve running, a square whose places failed and a disposed factory counting as settled; `PlantingBudget#update(seconds)` advances every running dissolve by `seconds` before it plants, outside its milliseconds, a handle the page freed passed over, and a square taken back while it dissolves out is freed at once; the map's `tileWidth` and `tileHeight` must be the field's `chunkSize` and its offsets 0, and the field stays where the page put it, its places in its local space; `new FieldSquares()` refuses a field that is neither, places that are no function or `{scatter}`, a `scatter` that is no `Scatter`, `species` that are no list of one or more names, options that are no object, a `budget` that is no `PlantingBudget`, an `init` or `onFree` that is no function and a `growIn` on a kind without `Dissolve` with a `TypeError`, a `growIn` that is no finite number of 0 or more with a `RangeError` and a disposed field with an `Error`, `replant()` places the constructor refuses, a function for a factory built from `{scatter}`, options that are no object and a `from` that is none with a `TypeError`, `seconds` that are no finite number of 0 or more, a `from.x` or `from.z` that is not finite and a `reach` that is no finite number above 0 with a `RangeError` and every call after `dispose()` with an `Error`, `setFocus()` an `x` or a `z` that is not finite with a `RangeError`, keeping the focus it had, nothing changed then, `createTile()` another tile size with a `RangeError`, `new PlantingBudget()` and `PlantingBudget#ms` an `ms` and `update()` `seconds` that are no finite number above 0 and of 0 or more with a `RangeError`; a function of places that throws or answers no list, a place without a species or of a species not added, what a step of a `Scatter` and `plant()` refuse and what `init` and the `onFree` of a square freed after its dissolve throw leave the frame's other squares going and come out of `PlantingBudget#update()` after it, several as an `AggregateError`, a square whose places failed staying empty until the map hands it in anew; what `onFree` throws for squares `replant()` frees at once comes out of `replant()`; `dispose()` frees every object it planted, `onFree` first, drops the dissolves running and leaves its budget, after which `createTile()` answers `undefined`, `setFocus()` and `clearFocus()` do nothing and `replant()` throws (see "Endless fields: `FieldSquares`", "The time budget and the order of the squares" and "Growing in and replanting" in `docs/sprites.md`)

### Changed

- change `CAPABILITIES.md`: the features by topic, one line each with page, entry and exports, stand first, so that a tool that hands on only the beginning of a long file still hands on every feature; below them "I have …" and "I build …" name title and entry alone, which shortens the file by more than two fifths
- change the install command of the README and the skill to name the minor of `three` the release goes with, `three@0.188`, so that it runs in a project that has another one, and link the skill with `npx skills sync --include '@spearwolf/twopoint5d' -a claude-code codex -y`, for Claude Code and for the agents that read `.agents/skills`, on Windows too; the link by hand stays in both
- add to the skill `using-twopoint5d` what two agents tripped over: a `StageRenderer` clears nothing without `setClearColor()` — its first example, the recipe "Platformer or top-down game" and the pitfalls say so —, and `resize-to="window"` on the canvas makes it follow the window
- upgrade the `three` peer dependency to `~0.188.0` and `@types/three` to `~0.188.0` (**BREAKING**). See the Migration Guide
- `AdaptiveResolution` measures the GPU time of a frame with the `GPUTimer` of three.js, in the place of `trackTimestamp` and `resolveTimestampsAsync()`, which three.js 0.188 has removed: `gpu-time` runs on every renderer whose device has timestamp queries, built with an option or not, covers the listeners of `OnDisplayRenderFrame` from the first to the last — a draw outside of them is not measured — and costs nothing while the controller holds still, is disabled or disposed. `Display` no longer hands `trackTimestamp: true` to the renderer it builds, and `trackTimestamp: false` beside `adaptiveResolution` no longer selects `frame-pacing` (**BREAKING**). See the Migration Guide
- `SpriteKindShape#base`, what `checkKind` of a feature is shown, may be `undefined`: it is, for a mesh kind from `defineMeshKind()`, whose base is the geometry of each part; a `checkKind` of one's own that reads the base guards it (**BREAKING**). See the Migration Guide

### Fixed

- the recipe `glowing` in "A layer with a look of its own" of `docs/stages.md` answers the alpha of the stage or, where the glow is brighter, the brightest channel of the glow up to 1, `max(pass.a, min(max(glow.r, max(glow.g, glow.b)), 1))`: with the alpha of the stage alone, the output turned the halo to black where the stage draws nothing (see "A layer with a look of its own" in `docs/stages.md`)

### Migration Guide

#### The `three` peer dependency range

**Before**

```json
{
  "dependencies": {
    "three": "~0.187.0"
  },
  "devDependencies": {
    "@types/three": "~0.187.0"
  }
}
```

**After**

```json
{
  "dependencies": {
    "three": "~0.188.0"
  },
  "devDependencies": {
    "@types/three": "~0.188.0"
  }
}
```

three.js 0.188 lights the materials of its own differently: `AmbientLight` and `HemisphereLight` reflect on a `MeshStandardMaterial`, and its ambient occlusion is weaker on bright surfaces. Sprites are not lit by them; models drawn by `FeatureMeshes`, `ImpostorField` or three.js itself may look brighter. See the [migration guide of three.js](https://github.com/mrdoob/three.js/wiki/Migration-Guide#187--188).

#### `trackTimestamp` is gone

**Before**

```ts
const renderer = new WebGPURenderer({canvas, trackTimestamp: true});
const adaptive = new AdaptiveResolution(new Display(renderer));
```

**After**

```ts
const renderer = new WebGPURenderer({canvas});
const adaptive = new AdaptiveResolution(new Display(renderer));
```

Leave `trackTimestamp` out of the options of `Display` as well. A controller that is to read the GPU time needs the draws of the frame in listeners of `OnDisplayRenderFrame`. GPU times of your own come from `new GPUTimer(renderer)` of `three/webgpu`, with `begin()` before the draws and `await end()` after them.

#### The `base` in `checkKind` may be `undefined`

Only for a sprite feature of your own whose `checkKind` reads `kind.base`: a mesh kind has none.

**Before**

```ts
checkKind: (kind) => {
  if (kind.base.name !== 'quad') throw new Error(`needs the quad, not ${kind.base.name}`);
},
```

**After**

```ts
checkKind: (kind) => {
  if (kind.base?.name !== 'quad') throw new Error(`needs the quad, not ${kind.base?.name}`);
},
```

## [0.28.0] - 2026-12-11

This release brings the `filter` of the `files` source of a `StageArt`: `'nearest'` reads the
atlas the art packs its layer files into with every texel whole, as pixel art wants it, where the
texture had to be patched by hand before. Nothing breaks, so this section has no Migration Guide.

### Added

- add `filter` to the `files` source of a `StageArt`, `{files, baseUrl, filter}`: `'linear'` or `'nearest'`, the values of `DynamicAtlasOptions.filter`, for magnification and minification alike — the art reads the atlas it packs its layer files into with it, `'nearest'` for pixel art, which wants every texel whole, as the texture class `nearest` does for the texture of a store item; without it the atlas is read linearly, as before; `new StageArt()` refuses another value with a `TypeError` that names the art and the two, and a promise that resolves with such a source is a problem of the source (see "A scene out of layer PNGs" in `docs/stage-art.md`)

## [0.27.0] - 2026-12-11

This release brings `ParticleEmitter`, CPU particles of one plain-data `ParticleDef` drawn in
one `FeatureSprites`, `PickRegistry`, the answer to what lies under a point of the screen across
the stages of a page, and a `StageDirector` that draws on demand — only the frames a change asks
for —, with a verify mode that warns of a layer that changed unreported. `FramePacer#hold()`,
`maxCapacity` of a growing sprite pool, the `pixelRatio` of a `Canvas2DStage` and `contentSerial`
of a tile data provider join them. A listener that throws no longer keeps the listeners behind it
from their frame, and many calls refuse input they took silently before; the Migration Guide at
the end of this section walks a project through every break.

### Added

- add `ParticleEmitter`, CPU particles of one `ParticleDef` drawn in one `FeatureSprites` the emitter owns as its only child, each lying in the plane of the view — upright in the plane of a 2D stage wherever it stands: a def is plain data — exactly one of `rate`, `puffs: {count, every}` and `burst: {count, seconds, delay}`, with `life`, `size`, `grow`, `area`, `velocity`, `spread`, `gravity`, `spin`, `opacity`, `fade`, `tint`, `frame` or `frames` and `fps` of an atlas, and `splash: {drop, count, size, life, speed, frame}` for droplets where a particle has fallen its drop along the gravity —, a range is `[min, max]` or one number; `hold(on)` emits a rate and puffs while the condition holds and fires a burst on its change from `false` to `true`, but not on its first report, `fire()` starts a burst at once; `step(deltaSeconds, camera?)` ages, moves, births and writes the particles, back to front as the camera sees them, and answers a `Motion` — `'steady'` while particles are alive, `true` as the last goes —, `busy` says whether anything is alive or about to come, `alive` counts them, `share` thins the emission for reduced motion without going to none, `origin` births them at the world position of a node, `seed` makes the draws repeatable, `clearParticles()` takes every particle; the mesh holds `capacityOf(def)` particles and a birth beyond it is dropped with one warning; a def or an option it cannot take is refused with a `TypeError` or a `RangeError` naming the field; `step()`, `hold()`, `fire()` and `share` allocate nothing (see "Particles" in `docs/sprites.md`)
- add `capacityOf(def)`, the most particles a `ParticleDef` can have alive at once, and the types `ParticleDef`, `ParticleEmitterOptions`, `ParticleRange`, `ParticleVec3` and `ParticleSpriteApi`
- add `PickRegistry`, the pick targets of the stages of a page and the answer to what lies under a point of the screen for mouse and touch alike: `register({id, stage, anchor, hitObjects, sprites, sprite, label, order, enabled, draggable})` answers a function that unregisters the target, `registerOccluders(stage, objects)` adds walls and scenery; `pick(stage, point, view)` — the point and the view in CSS px — answers `{target, via, point}` from a ray from the camera of the stage against the hit objects and the occluders first (`via: 'ray'`, an occluder that is a target's anchor, holds it among its children or lies under it picking that target), and otherwise the nearest anchor within a square of `tolerancePx` (default 44) the camera sees (`via: 'tolerance'`); occluders that are not visible, `userData.seeThrough` and `FeatureSprites` hide nothing; `pickAsync()` draws the sprite targets through the registry's `SpritePicker` and merges a sprite hit with the ray by the depth of its anchor (`via: 'sprite'`); both take a `StageDirector` and pick on the top layer with an enabled target, passing over frozen layers, layers in a transition and, without a hit, a masked layer; `project(stage, view)` answers the visible enabled targets with their screen positions, cached and without allocation while nothing changed, `invalidate()` for what the registry cannot see; `screenBounds()`, `focusOrder()`, `targets()`, `get()`, `unregister()`, `stagePoint()` — the pointer on the plane through a target's anchor — and `dispose()`; input it cannot take is refused with a `TypeError` or a `RangeError` (see "Pointing at things" in `docs/stages.md`)
- add `OnPickTargetsChanged`, emitted by a `PickRegistry` with itself after every change of its targets or occluders, and the types `PickRegistryOptions`, `PickTargetOptions`, `PickTarget`, `PickHit`, `PickStage`, `PickScreenPoint`, `PickViewSize`, `PickBounds` and `ProjectedPickTarget`
- add `IPickTargetsChanged`, the listener interface of `OnPickTargetsChanged`
- add `IDisplayResize`, `IDisplayRenderFrame`, `IDisplayInit`, `IDisplayStart`, `IDisplayRestart`, `IDisplayPause`, `IDisplayDispose`, `IDisplayError` and `IDisplayFullscreenChange`, the listener interfaces of the events of a `Display`, named as every listener interface of the library: `I` and the name of the constant without `On` (see "Events" in `docs/stages.md`)
- add `FramePacer#hold()`, which keeps every frame drawing until the function it hands out is called — the holds add up, a release called twice counts once and one called after `dispose()` does nothing —, and `FramePacer#holds`, the holds not released yet, which answers what it held after `dispose()`; `shouldDraw()` takes a held pacer as `busy`, and a draw it forces takes the pending reports as any draw does, and it allocates nothing
- add `IStageRendererHost#onRestart`, an optional member a `StageRenderer` subscribes to as it joins a host that has one (a `Display` does) and gives up with the other two subscriptions
- add the options of `new StageDirector(parent, {drawing, verify})`: `drawing: 'on-demand'` draws a frame of the host only when `director.frames` asks for it — a frame step that answers a change, `frames.invalidate()` or `report()`, a hold — or when the director knows the picture has to be drawn anew: a change of the stack, of a mask, of a freeze, of the clear color, the pipeline or the size, a restart of the host, a running transition, a new renderer, a frame the app renders itself with `Display#renderFrame()`; `'continuous'`, the default, draws every frame as before. A director that draws on demand refuses a parent `StageRenderer`. `verify` is taken only with `drawing: 'on-demand'`. Add `StageDirector#frames`, the `FramePacer` every director owns, in either mode — its steps run in every frame of the host, and a step registered with a stage counts only while that stage is in the stack — a layer, one in a transition, the stage of a mask — and not frozen; it is disposed with the director —, `StageDirector#drawing`, and the types `StageDirectorDrawing` and `StageDirectorOptions`
- a `StageDirector` that draws on demand draws its next frame when a texture the library loads arrives — a `TextureResource` image, `TextureFactory#load()` and `loadAsync()`
- add the verify mode of a `StageDirector` that draws on demand, `new StageDirector(display, {drawing: 'on-demand', verify: true})`, a net for development: after each drawn frame it draws every layer that is not frozen into a small target of its own (128 px on the long side) and reads it back, and in a frame the pacer skipped it draws the layers anew and compares; a layer whose picture changed by more than 2 in a colour channel warns once, by name — `StageDirector: on-demand drawing skipped a frame although layer "level" changed; report it from a frame step or call invalidate()`. One check runs at a time, a drawn frame discards a check still on its way, no check runs while a `'steady'` report waits for its stride, mask stages are not checked, and `dispose()` releases the targets
- add `maxCapacity` of `FeatureSprites`: the capacity a pool under `grow: true` stops at — `2 ** 24` by default, the most sprites a `SpritePicker` tells apart in one mesh, `Infinity` for none; a full pool at that capacity answers `undefined` from `createSprite()` and warns once (see "Growing capacity" in `docs/sprites.md`); `new FeatureSprites()` refuses a `maxCapacity` without `grow: true` with a `TypeError`, and one that is no whole number of 1 or more or `Infinity`, or a `capacity` above it, with a `RangeError`
- add the `pixelRatio` of `Canvas2DStage#setContainerSize(width, height, pixelRatio)`, the pixels of the drawing buffer per unit of the container — the `pixelRatio` of `OnDisplayResize`: it reaches `stageRenderer` and its stage as `StageRenderer#resize()` hands it on, and sizes the render targets of a pipeline on `stageRenderer` in pixels of the drawing buffer; the view of the canvas stays as it is. Left out, or not a finite number above 0, it counts as `1` (see "A 2D canvas as a stage: `Canvas2DStage`" in `docs/stages.md`). See the Migration Guide
- add `contentSerial` to `IMap2DTileDataProvider`, an optional number that moves as soon as the provider answers another id for a coordinate, and `RepeatingTilesProvider#contentSerial`, which moves with every pattern `tileIds` takes and with every other `limitToAxis`; a `TileSpritesFactory` whose provider answers another `contentSerial` has its renderers build every tile again in their next update cycle, the holes included, and a provider without it is not watched — after a change within one, call `Map2D#clearTiles()` (see "Changing a map while it runs" in `docs/map2d.md`)

### Changed

- `AdaptiveResolution` judges only the frames a `FramePacer` on its display drew: a frame the pacer of a `StageDirector` with `drawing: 'on-demand'` — or a pacer built on the `Display` — skipped is no sample, counts toward no window and resets none; `gpu-time` samples every drawn frame and counts no silent frame for a skipped one, and `frame-pacing` judges the pace only of a frame drawn right after a drawn one, so idle frames do not push the scale up and the first draw after a silence is not late. Two pacers on one display count a frame as drawn when either drew; a display without a pacer, and one whose director has left it, is judged as before
- `OnDisplayRenderFrame` and `OnDisplayResize` of a `Display`, and the frames of a `FrameLoop`, reach every listener and every target, also behind one that throws; the error comes out afterwards — out of `Display#renderFrame()` or `Display#resize()`, out of the animation frame of a frame loop —, a single one unchanged, several as an `AggregateError`, those of the resize first. A resize listener that throws holds up neither the `OnDisplayRenderFrame` of the frame nor the retained size, and an `AdaptiveResolution` on `Priority.Low` judges a frame in which a listener in front of it throws (see "A listener that throws" in `docs/display.md`). See the Migration Guide
- `FrameBasedAnimations#add()` refuses a value of the wrong kind with a `TypeError` and a number out of its range with a `RangeError`, and `bakeDataTexture()` a bake wider than its limit with a `RangeError`, as `FrameTable`, `TileSet` and `DynamicAtlas` do; a name another animation carries, a frame name the atlas does not carry and frames that come out empty are refused with an `Error`. `AsepriteJson.parse()` refuses an unknown `direction` of a tag and a playback that is none of the three with a `TypeError`, and a tag range outside the frames or running backwards, a `repeat` that is no whole number of 0 or more and a tag that plays more frames than an animation holds with a `RangeError`; two tags of one name and a playback for a tag the sheet does not carry are refused with an `Error`. The `error` a `TextureResource` reports for an animation entry of the wrong shape, or with `tileIds` that are no array, is a `TypeError`. All of them are subclasses of `Error`: a `catch` and an `instanceof Error` take them as they are
- a files source of a `StageArt` sends every request at once and decodes and trims four files at a time, in the order of the list, so a scene of many full-canvas files holds no more than four of them decoded at once (see "A scene out of layer PNGs" in `docs/stage-art.md`)
- `OrthographicProjection` and `ParallaxProjection` throw an `Error` from `createCamera()` and `updateCamera()` as long as no `updateViewRect()` has given a view with an area, naming the class, the method and `updateViewRect()`; a `Stage2D` calls them only after that (see "Projections" in `docs/stages.md`) (**BREAKING**). See the Migration Guide
- the render targets of a `StageRenderer` — the internal target of the whole-picture mode and the pass target under a composing parent — have their size in device pixels by `StageRenderer#pixelRatio`, the ratio of its `resize()`, as its stages do; under a `Display` that is the same size, and a host of your own that reports another ratio than its renderer gets targets by the reported one
- `ProjectionPlane#applyRotation()` allocates nothing, nor do `getPointByDistance()` and `getPoint()` with a `target`, and `updateCamera()` of `OrthographicProjection` and `ParallaxProjection` allocates nothing
- `VertexObjectDescriptor` refuses an attribute whose `type` is none of the `VertexAttributeDataType`s, or whose `usage` is none of `'static'`, `'dynamic'` and `'stream'`, with a `TypeError` that names the attribute and the value (**BREAKING**). See the Migration Guide
- `CameraRig#jump()`, `CameraRig#moveTo()` and the keys of `CameraRig#track()` refuse a pose that is an array, or an object whose keys name none of `position`, `look` and `zoom` — `{postion: [10, 5]}`, a `Vector3` — with a `TypeError`; `{}` stays the rest (**BREAKING**). See the Migration Guide
- `DataIdsChunk2D` refuses a `width` or a `height` that is no whole number of 0 or more with a `RangeError` as the chunk is built (**BREAKING**). See the Migration Guide
- `StageDirector#precompile()` and `CameraRig#precompile()` reject a `renderer` that is no `WebGPURenderer` — `undefined`, an object without `compileAsync()` and `init()` — with a `TypeError` that names the call, as they reject a `WebGLRenderer`
- `Map2DTileStreamer#renderers` is read-only, a `ReadonlySet` changed through `addTileRenderer()` and `removeTileRenderer()`; an assignment throws a `TypeError` (**BREAKING**). See the Migration Guide
- `RepeatingTilesProvider#limitToAxis`, and the second parameter of `new RepeatingTilesProvider()`, refuse a value that is none of `'horizontal'`, `'vertical'` and `'none'` with a `TypeError` and keep the axis they held (**BREAKING**). See the Migration Guide
- `CameraBasedVisibilityHelpers` draws the box of every visible tile in one `LineSegments` node in the local space of the map, colored per box, instead of a `Box3Helper` per tile: a search of the scene for these nodes finds one, and its geometry grows with the number of tiles and goes with the node
- `layoutText()` and `writeText()` drop a combining mark or a variation selector — every char of Mn and Me, U+0301, U+20E3, U+FE0F — that the font lacks, instead of drawing it as the `fallback`; a mark the font has is drawn as its glyph (see "Writing text into sprites" in `docs/text.md`)
- `new ProjectionPlane()` refuses a `THREE.Plane` without `up` with a `TypeError` (see "The projection plane" in `docs/stages.md`)
- `touch()`, `touchAttributes()` and `touchBuffers()` of `VOBufferGeometry` and `InstancedVOBufferGeometry` — and so of every geometry built on them, `FeatureSpritesGeometry` included — refuse with a `TypeError` what they cannot use, and mark nothing then: an argument that is neither an attribute name nor an object, a name no route of the geometry carries now (that of a pool `detachInstancedPool()` took off included), a usage object with a key other than `static`, `dynamic` and `stream` or a value other than `true`, `false` and `undefined`, and an object of the halves with a key other than `base` and `instanced`. Every argument is checked before any is marked; after `dispose()` a call does nothing and throws nothing (**BREAKING**). See the Migration Guide
- `layoutText()`, `writeText()` and `rewriteText()` refuse an `align` they do not know and a `fallback` that is no single char or no glyph of the font with a `TypeError` (see "Writing text into sprites" in `docs/text.md`)
- `layoutText()`, `writeText()` and `rewriteText()` refuse `null` for an option with the error of any value that option cannot use — a `RangeError` for `x`, `y`, `z`, `scale`, `letterSpacing` and `lineHeight`, a `TypeError` for `align` —, and options that are no object — `null`, an array, a number — with a `TypeError`; an option left out or `undefined` takes its default (see "Writing text into sprites" in `docs/text.md`) (**BREAKING**). See the Migration Guide
- `new StageArt()` refuses `features` that hold a feature the art brings itself, or one `defineSprite()` refuses, with a `TypeError` — the refusal of `defineSprite()` in its words and as its `cause` (see "Picking and more features" in `docs/stage-art.md`)
- `sideEffects` in `package.json` names the four modules of the texture resources — `TextureResource.js`, `ImageTextureResource.js`, `TileSetTextureResource.js`, `AtlasTextureResource.js` —: they set up the classes of the shapes as they load, so a bundler keeps them wherever it bundles the package

### Deprecated

- deprecate `IOnDisplayResize`, `IOnDisplayRenderFrame`, `IOnDisplayInit`, `IOnDisplayStart`, `IOnDisplayRestart`, `IOnDisplayPause`, `IOnDisplayDispose`, `IOnDisplayError` and `IOnDisplayFullscreenChange`, each an alias of the interface of its name without `On` — `IOnDisplayResize` of `IDisplayResize` — that types a listener object

### Removed

- `FrameBasedAnimDef` is no longer exported: no call of the library takes or answers it. `FrameBasedAnimations#animation(nameOrId)` answers a `FrameBasedAnimationInfo` for a registered animation (**BREAKING**). See the Migration Guide
- `ChunkQuadTreeNode#isNorthWest()`, `#isNorthEast()`, `#isSouthEast()` and `#isSouthWest()` are no longer public: they told only whether `findChunks()` goes down into a quadrant. `AABB2#isNorthWest()` and its kin stay (**BREAKING**). See the Migration Guide

### Fixed

- `PickRegistry#register()` and `PickRegistry#registerOccluders()` take the registration back when a listener of `OnPickTargetsChanged` throws at it: the target or the occluders are out again, the listeners hear that as a change of its own, the id is free again, and the caller gets the error instead of a function — that of the registration first, those of the way back after it, as an `AggregateError` (see "Pointing at things" in `docs/stages.md`)
- a `PickRegistry` lets go of a stage once its last target and its last occluders are gone, and of a target `project()` placed once it is unregistered and `project()` has computed anew
- `PickRegistry` takes an anchor, hit objects and occluders of another copy of three, known by `isObject3D`, as `ParticleEmitter#origin` does
- `AdaptiveResolution` counts a frame without a render call of the renderer as no measurement, where three answers the GPU time it measured last: a scene that stops drawing takes the controller over to `frame-pacing` after 60 frames, after it has measured as well, and only the measurement of a frame that drew brings it back to `gpu-time` (see "Adaptive resolution in detail" in `docs/display.md`)
- `StageDirector#updateFrame()` keeps the errors of the listeners of `OnStageTransitionStart` and `OnStageTransitionEnd` of the frame where a layer's `updateFrame()` throws: the layer's comes first, theirs after it, as an `AggregateError`
- a frame of a `StageDirector` in which a frame step and the draw both throw reports both, the step's first, as an `AggregateError`
- `StageDirector#dispose()` goes on past a listener that throws as it lets go of a layer, and releases its shapes, its verify mode and its pacer
- `StageDirector#precompile()` compiles every draw of a render pipeline that draws more than once and waits for all of them; a compile that fails rejects the call and leaves no unhandled rejection
- the verify mode of a `StageDirector` forgets a layer that left the stack or was frozen, and checks it anew, warning again, once it comes back
- a `TextureResource` whose image fails to load — a new `imageUrl`, or the image a new atlas json names — or whose texture cannot be built takes back what the image before it built: `imageCoords`, `texture`, released, and the `tileSet`, `atlas` and `frameBasedAnimations` built from them, so later `tileSetOptions` build no tile set out of the coordinates of the image before; a failure of the image those values were built from leaves them standing (see "Reloading and swapping" in `docs/textures.md`)
- the static `TextureStore.loadAsync()` loads a catalog with a tile set item without an `imageUrl`, the placeholder an `imageUrl` written to its resource fills in later; every other problem of the catalog rejects it, and the instance `loadAsync()` reports the placeholder as an `error` event (see "Loading a catalog" in `docs/textures.md`)
- `AsepriteJson.parse()` copies the `frame`, `spriteSourceSize` and `sourceSize` of each frame into its data: a change to the json after the call reaches no atlas, and two atlases parsed from one json share none of them
- a frame name `<layer>#<n>` of a `StageArt` source — a frame of an Aseprite sheet or a trimmed atlas, a file of a files source — with an n of 65535 or more is a problem of its layer, and its frame is left out: a layer holds at most 65535 frames, as many as an Aseprite sprite (see "`loaded` and `problems`" in `docs/stage-art.md`)
- the query of a url in a files source of a `StageArt` — `wall@600.png?v=3` — is no part of the layer's name: the layer is `wall` at a depth of 600, and the request carries the query (see "A scene out of layer PNGs" in `docs/stage-art.md`)
- `StageArt#dispose()` releases the `DynamicAtlas` of a files source, with its texture, also where reading the files failed after they were packed
- a reloaded sheet a `StageArt` cannot read leaves its layers, their frames and the texture as they were, with one problem of the source in `problems`, said once on the console; no error leaves the art into the store, and the next sheet it can read takes it (see "Reloading a sheet while the page runs" in `docs/stage-art.md`)
- a write to `clear`, `clearAlpha`, `clearColorBuffer`, `clearDepthBuffer` or `clearStencilBuffer` of a `StageRenderer` or a `StageDirector` draws the next frame under `drawing: 'on-demand'`; a write of the value it has draws none (see "A director that draws on demand" in `docs/stages.md`)
- a clear that throws gives the renderer its clear color and alpha back — the own clear of a `StageRenderer`, its clear to transparent black and the verify mode of a `StageDirector` —, and the error comes out
- a `Canvas2DStage` whose texture cannot be built keeps `needsUpdate` set, and the next `render()` uploads the canvas
- a `CameraRig` leaves the view of a projection of the library it takes as a key or a target as it is — the projection of another stage, say —, and so what a `CameraProjection` placed last: it places a copy for the container of its stage, and assigns the projection itself on arrival (see "Switching projections" in `docs/stages.md`)
- a flight of `CameraRig.across()` whose anchors stand without a scale between them, or mirrored against each other, carries its shot as the anchors stood in the last frame with a usable one, and warns once
- `CameraRig.across()` whose rig of `from` throws as it joins — the projection of its running move as the rig stops it — refuses the flight, and the rig of `to` goes back to its state
- an instanced geometry whose base and instanced pool both carry an attribute of one name uploads the buffer of the one without `autoTouch` only when it is touched, no longer on every `update()`
- `PanControl2D#pointerDisabled` and `PanControl2D#keyboardDisabled` read `true` after `destroyAllListeners()` and `dispose()`, which leave no listener behind, also when a listener of `OnPanControl2DRestoreCursor` throws on the way; writing `false` to one of them takes its listeners on again, and `subscribe()` hooks them up
- a `smooth` of `CameraRig#moveTo()` or `CameraRig#lerp()` above 0 and below `1e-6` counts as `1e-6`: the trailing of an object and the glide of a track stay finite for every `smooth` they take, `1e-320` included, and `1e-300` behind an object far away
- a `PickRegistry` holds a camera only during a call that aims through it — `pick()`, `pickAsync()`, `project()`, `stagePoint()` —, also where a `raycast()` of an object or the `updateWorldMatrix()` of an anchor throws: the camera of a stage it let go of, and one a stage gave up, are free to be collected
- a `StageArt` reads its options, the loose layers of its source and the list of a files source as they are when it is built — those of a promise as it resolves them —, and keeps copies of them: a change to them afterwards reaches neither its load nor a reload of a store item (see "The options" in `docs/stage-art.md`)
- a source of a `StageArt` whose numbered frames make more than 1 048 576 frames over its layers — a layer of numbered frames counts its highest number + 1, a layer of an Aseprite sheet the frames of the sheet — is one problem of the source, read before a frame list is built, and the art shows none of its layers (see "`loaded` and `problems`" in `docs/stage-art.md`)
- `updateViewRect()` of `OrthographicProjection` and `ParallaxProjection` allocates nothing
- `layoutText()` and `writeText()` set a combining mark the font has on its char: no `letterSpacing` before it, and the kerning pair forms between its char and the char after it, so the char after a mark stands where it stands behind the char alone (see "Writing text into sprites" in `docs/text.md`)

### Migration Guide

#### Listeners of `OnDisplayRenderFrame` and `OnDisplayResize` that throw

Every listener hears the event, and the errors come out after the last one. A `try` around `renderFrame()` or `resize()` that expects the error of a listener gets an `AggregateError` where several listeners throw, and where listeners of both events throw in one frame, what the resize listeners threw comes first inside it — an `AggregateError` of its own where several of them threw:

**Before**

```ts
try {
  display.renderFrame();
} catch (error) {
  report(error);
}
```

**After**

```ts
const errorsOf = (error: unknown): unknown[] =>
  error instanceof AggregateError ? error.errors.flatMap(errorsOf) : [error];

try {
  display.renderFrame();
} catch (error) {
  for (const each of errorsOf(error)) report(each);
}
```

A listener that counted on a throw in front of it to keep the listeners behind it from the frame checks that condition itself.

#### `FrameBasedAnimDef` is no longer exported

Read a registered animation through `animations.animation(nameOrId)`, whose `frameCount`, `frames`, `duration`, `durations` and `playback` describe it.

**Before**

```ts
import type {FrameBasedAnimDef} from '@spearwolf/twopoint5d';

const describeAnimation = (anim: FrameBasedAnimDef) => `${String(anim.name)}: ${anim.frames.length} frames`;
```

**After**

```ts
import type {FrameBasedAnimationInfo} from '@spearwolf/twopoint5d';

const describeAnimation = (anim: FrameBasedAnimationInfo) => `${String(anim.name)}: ${anim.frameCount} frames`;
```

#### A camera of a planar projection before its first view

Code that calls `createCamera()` or `updateCamera()` of an `OrthographicProjection` or a `ParallaxProjection` itself calls `updateViewRect(width, height, pixelRatio)` with an area first, or checks `getViewRect().width > 0`. A `Stage2D` does that by itself.

**Before**

```ts
projection.updateViewRect(width, height, pixelRatio);
projection.updateCamera(camera); // a camera with NaN in its frustum while width or height is 0
```

**After**

```ts
projection.updateViewRect(width, height, pixelRatio);
if (projection.getViewRect().width > 0) projection.updateCamera(camera);
```

#### A pipeline on the `stageRenderer` of a `Canvas2DStage`

The render targets of a pipeline set on the `stageRenderer` of a `Canvas2DStage` have their size by the pixel ratio `setContainerSize()` hands in. Pass the `pixelRatio` of `OnDisplayResize` along; without it they have the size of the container at a ratio of 1, coarser than the drawing buffer on a HiDPI screen. A `Canvas2DStage` without a pipeline draws the same picture either way.

**Before**

```ts
display.onResize(({width, height}) => overlay.setContainerSize(width, height));
```

**After**

```ts
display.onResize(({width, height, pixelRatio}) => overlay.setContainerSize(width, height, pixelRatio));
```

#### Input refused where it is taken

A vertex attribute declares a `type` of `VertexAttributeDataType` and a `usage` of `'static'`, `'dynamic'` or `'stream'`; any other value throws a `TypeError` as the `VertexObjectDescriptor` is built. A misspelt value took the default before the check — the attribute that should be dynamic was static —, so the fix is the value that was meant.

**Before**

```ts
const description = {attributes: {tint: {size: 4, usage: 'dynamc'}}};
```

**After**

```ts
const description = {attributes: {tint: {size: 4, usage: 'dynamic'}}};
```

A pose of a `CameraRig` is an object with `position`, `look` or `zoom`. An array or an object that names none of them — a typo, a `Vector3` handed in as it is — throws a `TypeError` from `jump()`, `moveTo()` and `track()`; hand the position in as `{position: [x, y]}`, a vector as `{position: v}`.

**Before**

```ts
rig.jump(player.position);
```

**After**

```ts
rig.jump({position: player.position});
```

The `width` and the `height` of a `DataIdsChunk2D` are whole numbers of 0 or more; a fraction, a negative number or `NaN` throws a `RangeError` as the chunk is built. Round the measures of chunk data computed elsewhere before they reach the constructor, or fix the data they come from.

An option of `layoutText()`, `writeText()` and `rewriteText()` takes its default when it is left out or `undefined`; `null` throws, as do options that are no object. A value that comes as `null` out of JSON or a settings store is handed in as `undefined`.

**Before**

```ts
writeText(sprites, font, label, {x: 0, y: 0, lineHeight: settings.lineHeight});
```

**After**

```ts
writeText(sprites, font, label, {x: 0, y: 0, lineHeight: settings.lineHeight ?? undefined});
```

#### `Map2DTileStreamer#renderers` is read-only

**Before**

```ts
streamer.renderers.add(renderer);
streamer.renderers.delete(renderer);
```

**After**

```ts
streamer.addTileRenderer(renderer);
streamer.removeTileRenderer(renderer);
```

`removeTileRenderer()` has the renderer give back the tiles laid out in it.

#### `RepeatingTilesProvider#limitToAxis` takes one of three values

A value other than `'horizontal'`, `'vertical'` and `'none'` throws a `TypeError`, from the setter and from the constructor, and the provider keeps the axis it held. A value that comes from a level file or other configuration nothing checks is checked before it reaches the provider, with `'none'` as the fallback the provider used to take on its own.

**Before**

```ts
tileData.limitToAxis = level.repeat as LimitToAxisType;
```

**After**

```ts
const repeat = level.repeat;
tileData.limitToAxis = repeat === 'horizontal' || repeat === 'vertical' ? repeat : 'none';
```

A `clearTiles()` after a new pattern for `tileIds`, or another `limitToAxis`, can go: the next `update()` builds the tiles again.

**Before**

```ts
tileData.tileIds = [[3, 4]];
map2d.clearTiles();
```

**After**

```ts
tileData.tileIds = [[3, 4]];
```

#### The quadrant tests of `ChunkQuadTreeNode`

`isNorthWest()`, `isNorthEast()`, `isSouthEast()` and `isSouthWest()` of a `ChunkQuadTreeNode` have no replacement: ask the tree with `findChunks(aabb)` or `findChunksAt(x, y)`.

**Before**

```ts
if (node.isNorthWest(aabb)) visit(node.nodes.northWest);
```

**After**

```ts
const chunks = node.findChunks(aabb);
```

#### The arguments of `touch()`

`touch()`, `touchAttributes()` and `touchBuffers()` of a vertex object geometry throw a `TypeError` for what they cannot use, and mark nothing then. A name the geometry does not carry selected no buffer, and a usage object with another key — `{Static: true}` — selected the static buffers or none, by what was touched before; the attribute meant was never uploaded. The fix is the name or the key that was meant; the message lists the attributes of the geometry.

**Before**

```ts
geometry.touch('quadsize', {Static: true});
```

**After**

```ts
geometry.touch('quadSize', {static: true});
```

## [0.26.0] - 2026-12-09

This release ships an agent package inside the npm package — `CAPABILITIES.md`, the feature
catalog, the guides and the skill `using-twopoint5d` for coding agents —, and brings `CameraRig`,
which moves the camera of a `Stage2D` through poses, tracks and flights across a transition of a
`StageDirector`, `CameraProjection` for a camera of one's own, `StageArt`, the layers of a painted
scene on a stage with its art tracks, `Stage2D#postProcess`, an effect on one stage, `FramePacer`,
which draws on demand, and `animationFrameAt()`. Many calls refuse input they took silently before,
and the deprecated names and loaders are gone; the Migration Guide at the end of this section walks
a project through every break.

### Added

- add the agent package to the files `pnpm build` writes into the npm package: `CAPABILITIES.md`, the capability map generated from the catalog, with one line per feature and its entry and exports; `catalog/`, the entries with `topics.yaml` and `kinds.yaml`; `docs/`, the guides with their images, their links outside the package pointing at GitHub at the tag of the version; and `skills/using-twopoint5d/`, a skill for coding agents whose `README.md` holds the install line. The README of the package has a section "For coding agents" that names them, and the site serves the same map at `https://twopoint5d.dev/llms.txt`
- add `File` entries to the `files` of a `StageArt` source: `{files: [...event.dataTransfer.files]}` reads a dropped `File` through `createImageBitmap()` without a request, and names its layer, depth, frames and pivot by `file.name` (`wall@240.png`, `motes-1.png`, `coral.pivot.png`); a list may mix urls and `File`s, `baseUrl` applies to the urls alone, a problem names a `File` by its `name`, and an entry that is neither a string nor a `File` is refused with a `TypeError` (see "Files from a drop zone" in `docs/stage-art.md`)
- add `animationFrameAt(animation, seconds)` and `AnimationTiming`: the index of the frame an animation shows `seconds` into it — the frame `AnimatedFrames` picks in the shader at `time + animOffset`, for `'loop'`, `'once'` and `'pingpong'`, at one duration or at per-frame `durations` — for a sprite animated on the CPU; a `FrameBasedAnimationInfo` is an `AnimationTiming`, a `duration` of 0 answers 0, and a `frameCount` that is not a whole number of 1 or more or seconds that are not finite are refused with a `RangeError`; it allocates nothing (see "Animated frames" in `docs/sprites.md`)
- add `Easing`, the type of a named easing (`'linear'`, `'ease-in'`, `'ease-out'`, `'ease-in-out'`) or a function from the linear progress `0…1` to the eased one, shared through `utils`; `StageTransitionEasing` stays as its alias. Its answer is clamped to `[0, 1]`, and an answer that is no number — `NaN`, `undefined` — counts as 0
- add `FramePacer`, drawing on demand for a renderer driven from a frame handler: the frame loop runs on, and `shouldDraw(frame, busy?)` answers once per frame whether the picture has to be drawn anew — for a pending report, or for `busy`. Reports are `invalidate()`, `report(motion)` and the answers of the frame steps registered through `onFrame(step, stage?)`; a draw takes every pending report, a new pacer draws its first frame, and the pacer invalidates on the resize and the restart of a source that has them. A step that throws leaves the steps behind it running and draws the frame. The steps of a frame run before `shouldDraw()` answers for it, whichever subscribed first — the pacer or the frame handler that asks: `shouldDraw()` runs them itself where the subscription of the pacer has not yet, once a frame, told apart by the props object and its `frameNo`, so what a step moves in a frame, that frame draws. And the types `FramePacerSource` — a `Display` is one — and `FramePacerOptions` (see "Drawing on demand" in `docs/display.md`)
- add `Motion` and `FrameStep`, the contract a building block that moves something answers in: `false`, `undefined` or nothing for a picture that did not change, `true` for one that did, and `'steady'` for an animation that never ends, which a `FramePacer` draws at `steadyFps` frames a second (default `FramePacer.DefaultSteadyFps`, 30) — every n-th frame, n measured from the `rawDeltaTime` of the frames and moved only by a measurement that lasts 30 frames, so 60 Hz draws every 2nd, 120 Hz every 4th, 144 and 165 Hz every 5th frame, and `maxFps: 30` every frame
- add the `live` option of `FramePacer`: the answer of a step registered with a stage counts only while `live(stage)` answers `true`, for a layer that keeps its picture behind an overlay; the type of the stage is the type parameter of `FramePacer` and `FramePacerOptions`
- add `untilSettled()`, a function with one frame of memory for a frame step that sets a pose from the clock: `true` while its argument is `true`, and once more in the frame it turns `false`, so the end pose of a motion is drawn
- add `FramePacer#frames` and `FramePacer#draws`, the frames asked about and the frames drawn, and `FramePacer#dispose()` with `isDisposed`: it gives the subscriptions back to the source, which stays the caller's; afterwards `shouldDraw()` answers `true` for every frame, `report()` and `invalidate()` do nothing and `onFrame()` throws
- add `Stage2D#postProcess`, an effect on one stage: the stage draws the output node its post-process builds over the scene pass wherever it is drawn — `renderTo()` runs a pipeline of the stage over it, linear into a render target and with the output transform of the renderer on the canvas, and `asPassNode()` answers it to a composing renderer —, so a layer of a `StageDirector`, a transition and a mask get the processed picture; `undefined`, the default, draws the scene as before, an assignment lets go of what the previous post-process built, and a value that is neither `undefined` nor an object with a `build()` method is refused with a `TypeError` (see "An effect on one stage" in `docs/stages.md`)
- add `StagePostProcess` and `StagePostProcessInput`, the contract of such an effect: `build({stage, pass, onDispose})` answers the node the stage draws, over a `PassNode` made for that build alone, and registers through `onDispose()` what the stage releases when it lets go of the node — on an assignment and in `Stage2D#dispose()`; the object keeps nothing of a build, belongs to the caller and may serve several stages; a `build()` that throws, answers no node, or assigns `postProcess` or disposes the stage leaves nothing behind, and the error comes out of the draw that asked
- add `OnStageAfterPostProcessChanged` with `StageAfterPostProcessChangedArgs` and `IStageAfterPostProcessChanged`: a `Stage2D` emits it after an assignment of another `postProcess`, with the stage and the post-process it replaced; a composing `StageRenderer` builds its output node again for it
- add `OnStageCameraPlaced` with `StageCameraPlacedProps` (`{stage, camera, projection}`) and `IStageCameraPlaced`: a `Stage2D` emits it after every placement of its camera by the projection — in `resize()`, `updateProjection()`, an assignment to `projection` or `camera`, and the placement of `needsPlacement()` —, with the camera the projection placed, which a listener may change, as for a rest at an angle onto the plane. One props object per stage, rewritten before each emit; every listener hears it, also behind one that throws, and the error reaches the caller of the placement afterwards; in `updateFrame()` it ends the frame, as a throw of `OnStageResize` does there (see "Events" in `docs/stages.md`)
- add `CameraRig`, which moves the camera of a `Stage2D` over the placement of its projection: `new CameraRig(stage, {pitchLimit, easing})` attaches it — the stage draws with the camera of the rig, a `PerspectiveCamera` or an `OrthographicCamera` of the kind its projection builds —, `jump(target)` puts the camera on a target at once, `moveTo(target, seconds, {easing})` moves it there eased (`'ease-in-out'` by default) and answers a promise that resolves when the move ends, by arrival, `cancel()`, a `jump()`, an overtaking `moveTo()`, a `track()` or `dispose()`, and never rejects; `look({yaw, pitch})` turns the current viewpoint, at once or as the new end of a running move, its pitch clamped to `pitchLimit` (default 85°); the answer of every easing of the rig is clamped to `[0, 1]`, so a curve that overshoots stops at the ends, and a lens change swaps the kind of the camera once, on arrival; `reframe({lift}, seconds?)` moves the picture up by a share of its height through the view offset, on a clock of its own; `step(deltaSeconds)` advances the clocks and answers a `Motion`, `true` only for a camera that changed; the stage asks the rig to write its camera in `updateFrame()` just before `OnStageUpdateFrame`, so a listener there changes the camera for that frame alone. A resize, a new fit and a new projection re-frame the pose by themselves, the ends of a running move included. One rig per stage; `dispose()` gives the stage its camera back, and afterwards every method but `dispose()` throws; a stage disposed under the rig stops its writes and `step()` answers `false`. `step()`, the write, `look()` while moving and `jump()` with a pose the caller keeps allocate nothing (see "Moving the camera" in `docs/stages.md`)
- add `CameraPose` (`{position?, look?, zoom?}` in the frame of the projection: x and y on the plane, then the distance; a tuple or anything with x, y and an optional z; a field left out is the rest's, so `{}` is the placement of the projection, pixel-exact; for any orthographic camera — of an `OrthographicProjection`, or of a `CameraProjection` with an orthographic source — the distance is ignored and a `look` other than 0 is refused), `CameraRigOptions`, `CameraMoveOptions` and `CameraTarget`
- add projections as targets of `CameraRig#jump()` and `CameraRig#moveTo()`: the camera moves to the rest of the projection for the container of the stage, and the rig assigns it to `stage.projection` on arrival — at once for `jump()` and for 0 seconds — without a jump of the picture; a `cancel()` assigns nothing. A move to a projection of the other kind is a lens change, a dolly zoom: the focus plane — the projection plane, or at the distance `focus` of `CameraMoveOptions` where the projection has none — keeps its height on the screen while the camera backs off and its field of view narrows in log space, and the rig swaps to its `OrthographicCamera` where the parallax across `depth` (default: the visible height) in front of and behind the focus plane stays below half a pixel of the container, at a distance capped at 1000 times the visible height; from an orthographic projection it swaps first and backs in. The stage announces each swap through `OnStageAfterCameraChanged`; a resize during the change re-frames both ends. A lens change without a plane and without a `focus` is refused with an `Error`; `step()`, the write and the placement through a lens change allocate nothing but in the frame of the swap and on arrival (see "Switching projections" in `docs/stages.md`)
- add cameras and other `Object3D`s as targets of `CameraRig#jump()` and `CameraRig#moveTo()`, asked in this order: a camera, any other `Object3D`, a projection, a pose. A camera — a `PerspectiveCamera` or an `OrthographicCamera`, of three.js or of a loaded `.glb` — resolves to its world pose, its parents included and their scale left out, and its lens, fitted into the container as a `CameraProjection` with the default fit (`'contain'`) fits it; no projection is assigned, a `look()` lies on top of it, and a camera of the other kind is a lens change that needs `focus`, except for `jump()`. Any other `Object3D` — a player, a point of interest — resolves to its world position carried into the frame, under a plane its foot on the plane, plus the `offset` of `CameraMoveOptions` (`[x, y]` or `[x, y, distance]`, default `[0, 0]`), its orientation and scale ignored; the look, the zoom and the distance stay those of the current pose — after a track or a camera the zoom and the distance of the shot it shows, the look the rest's turned by `look()`. Under a projection without a plane — a `CameraProjection` — the object lies in the middle of the picture: it is carried into the plane through the world origin that faces the camera of the rest, `offset` moves the camera along the right and the up axis of that camera, and the distance counts from that plane. Both are met where they stand in every frame of the move, and on arrival — at once for `jump()` — the rig locks on and follows them: an animated camera with its field of view or zoom, an object stuck to or trailed by `smooth`, a time constant in seconds of a critically damped spring that settles where the gap falls below `1e-4`. The next `moveTo()`, a `jump()`, `cancel()` — which holds the camera where it stands — and `dispose()` let go. `step()` answers `true` only in the frames the target moved the camera, `busy` is `true` while the camera trails and while a lock-on moved it in the last step; a camera that is neither kind is refused with a `TypeError`. A projection whose rest moves — a `CameraProjection` with an animated source — is met where it stands in every frame of a move to it as well. `step()`, the write and the placement during a move to, or a lock-on onto, a moving camera or object allocate nothing (see "A camera animated in Blender" and "A camera that follows, with a rig" in `docs/stages.md`)
- add tracks to `CameraRig`: `track(keys)` lays the shots of `CameraTrackKey`s (`{at, shot, until?, clip?, ease?}`) along a progress from 0 to 1, `track(from, to)` is two keys at 0 and 1, and `lerp(t, {smooth})` sets the progress, clamped to `[0, 1]`. Inside a key — `at` to `until`, which defaults to `at` — the camera holds its shot, between two keys it blends at the share of the stretch eased by the `ease` of the key it arrives at (`'linear'` by default), and before the first and after the last key it holds them; every key is any target, resolved anew in every frame, a projection shown without being assigned, and a stretch between a perspective and an orthographic key runs the lens change with the projection plane as its focus. A `clip`, an `AnimationAction` the caller keeps playing and paused, is scrubbed through the span of a key whose shot is a camera: the rig sets `clip.time` to the share of the span on `0 … clip.getClip().duration` — its start before the key, its end after it — and applies it through `clip.getMixer().update(0)`, which applies the other actions of that mixer as well. Without `smooth` the next `step()` shows the progress; with it — a time constant in seconds — the shown progress approaches the asked one, critically damped, keeps its speed when asked anew, and settles where the gap falls below `1e-4`; `busy` is `true` until then. The first `lerp()` after `track()` jumps, `smooth` or not — it sets the shown progress at once, at rest, and the next frame of the stage shows it, before any `step()` —, and `smooth` glides from there with every later `lerp()`; a track without any `lerp()` shows progress 0. A track starts at 0, ends a running move and a lock-on, and stays until the next `track()`, `jump()`, `moveTo()` or `dispose()`; `cancel()` leaves it alone. Keys that are not a non-empty array, an `at` or `until` outside `[0, 1]`, an `until` before its `at` and keys out of order are refused with a `RangeError` or `TypeError`, a `clip` without a camera as the shot of its key with a `TypeError`, a lens change between keys where one has no plane with an `Error`; `lerp()` refuses a `t` or `smooth` that is not a finite number, and a rig without a track. `lerp()` and `step()` on a track allocate nothing of the rig's own; three's `AnimationMixer#update()` allocates a number per keyframe track at a time that is not a whole number. And the types `CameraTrackKey` and `CameraLerpOptions` (see "A page that scrolls through a scene" in `docs/stages.md`)
- add `CameraRig#precompile(renderer)`, which compiles the scene of the stage, and the scene pass of its `postProcess` and of `asPassNode()`, with the camera of the other kind, so that the first frame of a lens change builds no shader; that camera shows the view the rig shows at the projection plane, and on a stage without one — a `CameraProjection` — at the `focus` of the last `moveTo()` that named one, otherwise at the middle of the objects of the scene that three.js culls by its frustum, so that they are compiled as well; calls on one renderer, of one rig or of several, run one after the other, each with its own result — one that rejects does not stop the next —, so `Promise.all()` over the rigs of a director is safe; a `WebGLRenderer` rejects with a `TypeError`
- add `CameraProjection`, a projection that looks through a camera of your own — of a loaded `.glb`, or one you animate: `new CameraProjection(source, {fit, aspect, near, far})` builds and places a camera of the kind of the source, a `PerspectiveCamera` or an `OrthographicCamera`, at the world pose of the source, its parents included and its scale left out, with its lens fitted into the container — `'contain'` (default) shows all of the frame authored at `aspect` (default: the aspect of a perspective source, the frustum of an orthographic one), `'cover'` fills the container —, near and far of the source unless the specs name others. The source is read, never written, so several stages may look through one camera, each with a projection of its own; a source that moves or whose lens changes is placed again in the next `updateFrame()` through `needsPlacement()`, and a new `source` of the other kind gives the stage — or its `CameraRig` — a camera of that kind. It has no plane: `getViewRect()` answers the container, one view unit per container unit, and `getScaleFactor(d)` is `focus / d` of a perspective source, `1` of an orthographic one. A source of another kind and a `fit` other than `'contain'` and `'cover'` are refused with a `TypeError`, an `aspect` that is not a finite number above 0 with a `RangeError`; `needsPlacement()` and `updateCamera()` allocate nothing. A `CameraProjection` is a target of `CameraRig#moveTo()` as every projection is, a move from one camera to another. And the types `CameraProjectionSpecs` and `CameraProjectionFit` (see "Looking through a camera" and "A 3D scene through the cameras of a `.glb`" in `docs/stages.md`)
- add `IProjection#needsPlacement?(camera)`, optional: `Stage2D#updateFrame()` asks it in every frame with a camera and a view, and places the camera through `updateCamera()` when it answers `true` — for a projection that follows something that moves —, without `updateViewRect()` and `getViewRect()`
- add `ParallaxProjection.framing(box, {side, margin})` and `OrthographicProjection.framing(…)`, a projection that frames a `Box3` from one of its six sides (`FramingSide`: `'front'` from `+z`, `'back'`, `'right'`, `'left'`, `'top'` from `+y` looking down, `'bottom'`): the projection plane lies in the face toward the camera with its origin in the middle of that face, and the view is the face grown by `margin` (a share of its extent on every edge, default `0`), fitted `'contain'`, so the whole box lies in the view; the other specs (`pixelSnap`, `distanceToProjectionPlane`, `near`, `far`) pass through. An empty box, a face without area, an unknown side and a negative `margin` are refused. And the types `FramingSide` and `FramingOptions` (see "Framing a box" in `docs/stages.md`)
- add `CameraRig.across(transition, {to, anchors, easing, focus})`, a camera flight through a transition of a `StageDirector`, between the `CameraRig`s of its two stages: one blended shot in the world of `from`, from the shot the rig of `from` shows when the flight starts to the target `to` — any target of `jump()`, by default the shot the rig of `to` holds —, at the progress of the transition, read in the frame of each stage and eased once more by `easing` (default `'linear'`); the camera of `from` shows it, the camera of `to` shows it carried through `anchors`, two `Object3D`s whose world frames are the same place, read in every frame, whose translation, rotation and even scale carry position, near, far, the focus and the height of an orthographic view. At progress 0 `from` shows its own picture, at 1 `to` stands exactly on its target; a manual transition flies the camera by the progress it is given, `reverse()` flies it back, and a lens change across the flight runs as the dolly zoom on both rigs alike, its focus the projection plane of each side or `focus`. `across()` ends a running `moveTo()` of either rig where it stands, its promise resolved, and keeps a lock-on, a track and a damped `lerp()` with their clocks stopped; during the flight `look()` turns the shared view of both rigs, `cancel()` does nothing, and `jump()`, `moveTo()`, `track()` and `lerp()` are refused. The rigs notice the end by the state of the transition in their step and in the frame of their stage: finished, or cancelled with `to` in its slot, the rig of `to` holds its target — a projection assigned to its stage, the look of the flight added — and the rig of `from` goes back to the state it had; cancelled with `from` in its slot, both go back; a rig disposed during the flight ends it and the other goes back. It answers a `CameraFlight` (`{transition, finished}`), whose `finished` resolves when the flight is over and never rejects; a flight whose end no frame and no call notices — a transition after which no stage of the flight is drawn, a director disposed — ends through `transition.finished`, and what a rig throws there goes out as an unhandled rejection. A refusal of `to` names it `to` (`to must be …`, `to.position[0] must be …`). A frozen layer of the flight warns once, naming the stage. Refused: what is no `StageTransition` (`TypeError`), a transition that is over or from or to nothing, a stage without a rig, a rig in a flight already, and a lens change without a focus where a side has no plane (`Error`), anchors that are not a pair of `Object3D` (`TypeError`), scaled unevenly or mirrored, and a `focus` that is not a finite number above 0 (`RangeError`). `step()` and the write in the frame of the stage of both rigs during a flight allocate nothing. And the types `CameraFlight` and `CameraFlightOptions` (see "A flight across a transition" in `docs/stages.md`)
- a `TextureStore` without a renderer warns once on the console when an `on()`, `getAsync()` or `acquireAsync()` waits for a texture, naming the call (see "The renderer" in `docs/textures.md`)
- `Map2DSpatialHashGrid#add()` and `#remove()` take the renderables as one list as well — `grid.add(list)`, one argument that is an array counts as the list —, for sets that a spread would run into the argument limit of the engine with; the list is read, neither copied nor kept, and `add()` checks every `aabb` of it before the first renderable moves (see "Renderables in a spatial hash grid" in `docs/map2d.md`)
- `RectangularVisibilityArea#atLimit`: `'throw'` (the default) or `'cap'`, which keeps the tiles of a rectangle in the middle of an area over `maxVisibleTiles`, no more than that many, and warns once, as `CameraBasedVisibility` does at its limit; anything else throws a `TypeError` and the area keeps the value it had (see "A map in a rectangle" in `docs/map2d.md`)
- `VertexObjectPool#releaseSortScratch()` lets go of the scratch the sorts of a pool have built — the keys, the order of the slots, the merge scratch, the slot array of the vertex objects and the copy of the largest buffer, which together hold more than that buffer —, for a large pool that has sorted and will not sort again soon; the next sort builds it anew and allocates on that one call, and `sortByPreparedKeys()` throws until `prepareSortKeys()` has prepared keys again. A no-op on a pool that has not sorted and on a disposed pool; called from the key function of a running `sortBy()`, it makes that sort throw, and nothing moves (see "Sorting a pool" in `src/vertex-objects/README.md` and "Performance" in `docs/sprites.md`)
- add `artTrack(keys, options?)`, a timeline of poses for art layers: each `ArtKey` is an `at` in seconds (0 or more, ascending, equal times make a cut), any fields of an `ArtPose` and an optional `ease`; a key holds what it leaves out, a field the first key leaves out is not part of the track, and `sample(seconds, target)` writes the fields the track has into `target` and answers it, leaving the others alone. `x`, `y`, `depth`, `deg`, `scaleX`, `scaleY` and `opacity` blend at the eased share of the stretch that arrives at a key (`deg` as written), `frame`, `visible` and `order` change at their key; before the first key the track shows the first, after the last the last, and `playback: 'loop'` or `'pingpong'` runs on over `duration`; `isMoving(seconds)` is true within the keys and always for a loop and a pingpong with a duration above 0 (a track of duration 0 never changes). `ease` defaults to `'linear'` per track and per key, `playback` to `'once'`. Keys that are no non-empty array, an `at` that is no finite number of 0 or more or is smaller than the one before, a field a later key sets that the first key leaves out, a field outside what a pose takes (an `opacity` outside 0 to 1, a `frame` or `order` that is no whole number in range), a key that is no field of a pose, an `ease` that is none, a `playback` other than the three and a `seconds` that is no finite number are refused with a `TypeError` or `RangeError`; `sample()` and `isMoving()` allocate nothing (see "A timeline with a scrubber" in `docs/stage-art.md`)
- add `rampAt(seconds, start, duration, ease?)`: the share of a ramp that has run, 0 until `start`, 1 from `start + duration`, eased in between; it refuses a `duration` that is no finite number above 0 and allocates nothing
- add the types `ArtPose` (`{x, y, depth, deg, scaleX, scaleY, opacity, frame, visible, order}`, every field optional), `ArtKey`, `ArtTrack` and `ArtTrackOptions`
- add `ParallaxProjection#distanceToProjectionPlane`, a read-only getter: the distance from the camera to the projection plane the projection placed its camera at for the last view, after the fallbacks of its specs (`300` for a distance the specs leave out or that no camera can be placed at), and `NaN` before the first view; see "Depth under a parallax projection" in `docs/stages.md`
- add `StageArt`, art layers on a stage: `new StageArt(source, options?)` is a `Group` that draws the layers of a painted scene as one `FeatureSprites` (`art.mesh`) in the plane of the stage — that of `projection`, else `plane`, else `'xy|bottom-left'` — each at the place it was painted at. It reads a split-layer Aseprite sheet (names, stacking order, boxes, pivots from slices, depths from the user data `depth=…` of a layer or its group, tags; a frame grown by `--inner-padding` drawn from its picture alone), a trimmed atlas whose frame names follow `layer`, `layer-suffix`, `layer#n`, `layer@depth` and `layer.pivot`, or loose layers; `only` picks the layers and their stacking order, `layers` overrides `pivot`, `depth`, `order`, `frames` and `rest`. Poses are in artwork pixels and clockwise degrees (`pxPerUnit`, default 1; `origin`, default the middle of the canvas, `[0, 0]` without one): `set(name, pose)` writes the fields it is given and keeps the rest, `apply(name, track, seconds)` samples an `artTrack()` into a layer, `reset()` puts every layer back to its rest; `layer(name)` answers the handle, `layerOf(sprite)` the layer of a sprite of the mesh — the `sprite` of a `SpritePicker` answer, `undefined` for another mesh and once disposed —, and `features` adds sprite features (`Flash`, `Tint`, `PaletteSwap`, …) to the kind of the art, built once per list of feature objects (kept as long as every one of them lives; hoist a feature factory call) and written through `layer.sprite`, typed by the features handed in (`StageArt<Features>`, `ArtLayer<Extra>`), which goes past the change detection; a feature that takes a slot the art fills (a second frame source, another placement) is refused with the message of `defineSprite()` under `new StageArt()`. `takeChanged()` answers whether a shown layer changed a field, turned shown or hidden or changed its place in the stack since the last call — the frame step of a `FramePacer`; `update()` sorts the layers back to front — by depth, then `order`, then as painted — where one changed, says once per layer that a layer painted above another lies behind it, and updates the mesh. A layer is hidden until its picture is there; a pose set before is kept, and a `frame` beyond the frames of the layer at the load shows frame 0. A source is `{store, id}`, loaded through `store.acquireAsync(id, ['atlas', 'texture'])` and then followed and held through `store.on()` until `dispose()`, `{atlas, texture}`, either with `layers` for loose layers, or a promise of one; `loaded` resolves once every picture loaded or failed and never rejects, and what failed goes into `problems` and once onto the console. The material is `transparent: true`, `depthWrite: false` by default; `material` takes material parameters alone and refuses the keys of the mesh (`capacity`, `geometry`, `grow`, `passes`, …) and those the art sets itself. A source of none of the shapes, options it cannot use and a pose field outside what a pose takes are refused with a `TypeError` or a `RangeError` naming the art or `ArtLayer "<name>"` and the field. `set()`, `apply()`, `takeChanged()`, `update()` without a sort and `layer.frameAt()` allocate nothing. After `dispose()` — the mesh disposed, the store item let go of, a load still on its way dropped — `set()`, `apply()`, `reset()` and `update()` write nothing, `set()` and `apply()` still refuse what they cannot use, `takeChanged()` answers `false` and `layer()` throws (see "A scene out of an Aseprite file", "A scene out of a packed atlas", "Loose props", "Moving a layer", "A pestle in a circle", "A strip of steam", "Drawing on demand" and "A click on a layer" in `docs/stage-art.md`)
- add the depth of a painted scene to `StageArt`, a multiplane camera: under a `ParallaxProjection` as `projection` and with `compensateDepth` (default `true`), a layer at a `depth` is drawn at `z = −depth / pxPerUnit` and scaled by `k = (D + δ) / D` about `focus` (default `origin`, in artwork pixels), with `D` the `distanceToProjectionPlane` of the projection's last view, so the camera at rest sees the scene as painted and a camera that moves parts the layers. `update()` reads `D` and lays the layers at a depth out anew where it changed, and `takeChanged()` answers `true` once for it. Before the first view (`D` is `NaN`) depth is drawn uncompensated until an `update()` reads one; an `OrthographicProjection`, a `CameraProjection`, no projection and `compensateDepth: false` draw it uncompensated for good. `set()` and `apply()` refuse a `depth` at or behind the camera (`δ ≤ −D`) where `D` is known — under a `ParallaxProjection` with `compensateDepth: false` as well —, with a `RangeError` naming `ArtLayer "<name>"` and `depth`, and the layer keeps its pose; a layer a new `D` leaves there is hidden, and said once on the console where it would otherwise be shown, until a depth or a `D` brings it in front of the camera again. `set()` of a layer at a depth and `update()` without a new `D` allocate nothing (see "A painted scene made deep" in `docs/stage-art.md`)
- add the setters `StageArt#projection` and `StageArt#plane`: a stage whose projection is swapped hands the new one to the art (`art.projection = stage.projection`), and `plane` takes a `ProjectionPlane` or one of the four descriptions, which counts where the projection has no plane. The mesh turns to another plane (`ProjectionPlane#equals()`) in the next `update()`, writing no sprite, and `takeChanged()` answers `true` for it; an equal plane is no change. A value that is no `IProjection`, or neither a `ProjectionPlane` nor a description, is refused with a `TypeError` under `StageArt` or `StageArt "<name>"`, and the art keeps what it held; an art handed a projection with a plane and a plane, by the options or the setters, says so once (see "Art on a `top-left` stage" in `docs/stage-art.md`)
- add the following of a store item to `StageArt`: a `{store, id}` art loads through `store.acquireAsync()` and then follows the item through `store.on(id, ['atlas', 'texture'])`, which holds it in place of the lease, so a sheet exported anew and parsed again under the id reaches the running art. The sheet is read again with the options of the art; a layer it has takes its new frames, box, pivot, tags and rest (overrides still beat the file) and keeps its handle, its sprite and the fields of its pose set off its rest, while a field at its rest takes the new rest; a `frame` beyond the new frames is a problem and shows frame 0. A layer the new sheet lacks stays posed and hidden with a problem, and shows again when an export brings it back; a layer new in the sheet does not join the running art — one problem names it, a new `StageArt` takes it. A new texture alone (another image, a new renderer) is swapped into the mesh without reading the sheet again. `problems` is replaced by the list of the reload, said once on the console per reload with problems; `takeChanged()` answers `true` once for the swap where a layer is shown; `dispose()` ends the following, and a value delivered afterwards is dropped (see "Reloading a sheet while the page runs" in `docs/stage-art.md`)
- add `ArtLayer`, the handle of a layer of a `StageArt`, made by its art: `set(pose)`, `apply(track, seconds)`, `reset()`, `frameAt(tag, seconds)` — the frame a tag of the layer shows at a time, through `animationFrameAt()`, refusing a tag the layer lacks with the tags it has —, `name`, `sprite`, and `rest`, `box`, `pivot`, `frameCount`, `tags` and `loaded`, read out of the source at the load
- add the types `StageArtOptions`, `StageArtSource`, `StageArtProblem` (`{layer, reason, url?}`), `ArtLayerOptions`, `ArtLayerDef`, `StageArtSpriteApi`, the sprite handle of an art layer, and `StageArtExtraApi`, the api the `features` of an art add to it
- add the files source of `StageArt`, `{files, baseUrl?}`: the full-canvas layer PNGs a paint tool exports, one per layer, listed bottom first. The art fetches every file at once under `baseUrl` (a `#` in a name sent as `%23`, which the server has to decode — the Vite dev server answers 404), decodes it with `createImageBitmap()`, trims it to the box of its pixels with an alpha above 0 — the place of the layer on the canvas, which is the size of the files — and packs the boxes into a `DynamicAtlas` of its own with padding 2 and extrude 1, the next power of two that holds them up to the largest texture the device of the new option `renderer` allows (4096 × 4096 without one); the art owns that atlas and its texture and disposes them. Names follow those of a packed atlas: `<layer>-<suffix>` listed after the file `<layer>` and `<layer>#<n>` are frames — the file of the layer frame 0, its `-suffix` files after it in the order of the list; listed before it, a `-suffix` file is a layer of its own —, `<layer>@<depth>` gives a depth (`@-120` in front of the plane), and `<layer>.pivot` is not drawn, the middle of its dot the pivot of its layer. The layers are known from the list at once. A file that does not load, is no image or has another size than the first file that loaded leaves its layer without that picture and is a problem with its `url`; a layer of files without a pixel is a problem; pictures too large for one atlas are one problem of the source naming the size and the way out, two arts. `dispose()` during the load aborts the requests and closes every decoded bitmap, one that lands later the moment it lands. `new StageArt()` refuses a `renderer` that is no renderer, and a list of files that names more than 8192 layers with a `RangeError` (see "A scene out of layer PNGs" in `docs/stage-art.md`)

### Changed

- `StageRenderer` without a pipeline, and one with a pipeline on the whole picture, warns once when it draws a `Stage2D` with a `postProcess` beside other stages into one target: the pipeline of the stage clears that target and covers what the stages before it drew
- `StageDirector` draws a frozen layer once more, without an update, after its `Stage2D` got a new `postProcess`, and every frozen layer once more after a draw of the director that threw
- a composing `StageRenderer` asks its stages for their pass nodes again in the frame after one of them threw from `asPassNode()`, instead of composing the nodes it had
- `Stage2D#asPassNode()` hands the same node for as long as `postProcess` stays, which is the life of a stage without one; `Stage2D#releasePassNodeMemory()` releases the render target of the pass of a post-process as well
- the `AggregateError` of `Stage2D#dispose()` reads `Stage2D#dispose(): more than one of the listeners of the dispose event, the releases of the post-process and the release of the pass node threw`
- the contract of `IProjection`: `projectionPlane` may be `undefined` for a projection that places its camera without one, and `createCamera()` and `updateCamera()` throw without a plane only where the projection needs one — `OrthographicProjection` and `ParallaxProjection` throw as before
- the `AggregateError` of `Stage2D#resize()`, `Stage2D#updateProjection()` and of an assignment to `Stage2D#projection` or `Stage2D#camera` names `OnStageCameraPlaced` among the events whose listeners threw, and the CameraRig of the stage beside them, as in `Stage2D#resize(): more than one of the listeners of OnStageAfterCameraChanged, OnStageCameraPlaced and OnStageResize and the CameraRig of the stage threw`
- `OnDisplayError` goes out through `emitSafe()`: every listener of `display.onError()` hears the error, also behind one that throws; a listener that throws is reported on the console by eventize, and the error leaves no unhandled rejection
- `new Display()` throws a `RangeError` for a `maxFps` that is no finite number of 0 or more — `NaN`, a negative number, `Infinity` —, before it builds or takes over a renderer; without it, with `undefined`, `null` and `0` the display draws as many frames as the page gives it (**BREAKING**). See the Migration Guide
- `new AdaptiveResolution()`, and the `adaptiveResolution` option of `Display`, throw a `RangeError` for a `targetFps`, `minScale` or `maxScale` that is given and no finite number above 0, before the controller takes the display over; `undefined` and `null` are the defaults, `60`, `0.5` and `1` (**BREAKING**). See the Migration Guide
- `FixedFrameLoop#fps` and `FixedFrameLoop#maxStepsPerFrame` throw a `RangeError` for a value they cannot run with — a rate that is no finite number above 0, a bound that is no whole number of 1 or more — and the loop keeps what it has; `new FixedFrameLoop()` throws for such an option, and for such a `FixedFrameLoop.DefaultFps` or `FixedFrameLoop.DefaultMaxStepsPerFrame` where no option stands in for it, and builds no loop (**BREAKING**). See the Migration Guide
- `PanControl2D#mouseButton` is an accessor and, like the option `mouseButton`, takes a whole number from 1 to 31, the bits of `MouseEvent.buttons` — several bits pan with each of their buttons; anything else throws a `RangeError` and the control keeps the value it holds (**BREAKING**). See the Migration Guide
- `PanControl2D#keys` is an accessor and, like the option `keys`, takes an array of four strings, the `KeyboardEvent.code` of the keys for up, down, left and right; anything else throws a `TypeError` and the control keeps the keys it holds. The array is held as it is assigned, so a rebinding in place (`control.keys[0] = 'ArrowUp'`) takes effect (**BREAKING**). See the Migration Guide
- `Map2DSpatialHashGrid#getTiles()` throws a `RangeError` for a `tileX` or `tileY` that is no finite number and for a query whose cells reach beyond ±`Number.MAX_SAFE_INTEGER`; `add()` and `findWithin()` throw one for an `aabb` whose cells lie beyond that range, `add()` before the first renderable moves (**BREAKING**). See the Migration Guide
- `new RepeatingTilesProvider()` takes a tile id, a row of tile ids or an array of rows and passes each through the checks of the `tileIds` setter: a pattern such as `[[], [1, 2]]` throws the row-length `Error`, a row with a value that is no tile id a `RangeError`, and a value of any other kind a `TypeError`; no pattern, `null` and `[]` give a pattern without cells (**BREAKING**). See the Migration Guide
- the `tileIds` setter of `RepeatingTilesProvider` throws a `TypeError` naming the row for a pattern with a row that is no array — `[1, 2]` —, and one for a pattern that is no array, and keeps the pattern it had
- `parseAnchorPosition()` and `calculateAnchorOffset()` throw a `TypeError` for an `anchorPosition` that is none of the ten values of `AnchorPosition`, `''` included; `undefined` means `'center'` (**BREAKING**). See the Migration Guide
- `SpriteResources#setUniform()` — and with it `setUniform()` of `FeatureSpritesMaterial` and `FeatureSprites` — throws a `TypeError` for a component that is no finite number, and the uniform keeps the value it holds (**BREAKING**). See the Migration Guide
- the `TypeError` of `SpriteResources#setUniform()` — and of `setUniform()` of `FeatureSpritesMaterial` and `FeatureSprites` — for another count of values than the uniform takes names the values it got: `SpriteResources: the uniform "light" is a vec3 and takes 3 values, got [1, 2]`
- `TextureAtlas#frameNames()` throws a `SyntaxError` that names the pattern for a string that is no valid regular expression, and `FrameBasedAnimations#add()` one that names the animation for such a `frameNameQuery`, both with the error of the `RegExp` as `cause`; a texture resource skips that entry of its catalog and reports it as an `error` event with `source: 'frameBasedAnimations'` (**BREAKING**). See the Migration Guide
- `StageRenderer#width`, `#height` and `#pixelRatio` are read-only: `resize()` sets them, and a write throws a `TypeError` (**BREAKING**). See the Migration Guide
- `StageRenderer#outputRenderTarget` is a get/set accessor pair: a subclass overrides it as an accessor, not as a field
- `TextureFactory` sorts its default classes together with the classes of each call, as `TextureStore` sorts its defaults with the classes of an item: a class of the call overrules a default of the same breadth, and a narrower default keeps the last word against a broader class of the call — `new TextureFactory(renderer, ['mag-linear']).create(image, 'nearest')` builds a texture with a linear `magFilter` (**BREAKING**). See the Migration Guide
- `SpritePicker` holds the meshes it has drawn weakly: a mesh its owner drops without `dispose()` is collected, and once the engine reports that, the picker releases its pick mesh and pick material — at a time the engine chooses; up to then the pick mesh holds the geometry, the uniforms and the textures it reads, and disposing the mesh has them back at once (see "Picking: which sprite is under the pointer" in `docs/sprites.md`)
- `Map2DSpatialHashGrid#clear()` takes the table of its cells back to the size it started with
- the index buffer of `VOBufferGeometry`, `VertexObjectGeometry`, `InstancedVOBufferGeometry` and `InstancedVertexObjectGeometry` is a `Uint16Array` as long as the pool that holds the indices has at most 65 535 vertices in all (`capacity × vertexCount`), and a `Uint32Array` beyond: half the memory and half the upload for every smaller pool, and no index ever reaches `0xFFFF`, the restart index of 16-bit indices (**BREAKING**). See the Migration Guide
- `new VOBufferGeometry()`, `new VertexObjectGeometry()`, `new InstancedVOBufferGeometry()` and `new InstancedVertexObjectGeometry()` throw a `RangeError` when they are handed a pool together with a capacity other than its own — `new VertexObjectGeometry(): capacity must be the capacity of the pool handed in, 10, got 1000` —, and for a base pool when a base capacity follows that is not its own; a base pool without a base capacity is taken as it is. The check comes before anything else, and the pool is left alive and unattached (**BREAKING**). See the Migration Guide
- `InstancedVOBufferGeometry#dispose()` empties the buffer and serial maps of a pool attached under a name, as it does those of the base and the instanced pool: a map read from `extraInstancedBuffers` or `extraInstancedBufferSerials` before `dispose()` is empty afterwards
- `TextureAtlas` finds a frame name it lets go of by binary search over the ids of its named frames, so `DynamicAtlas#remove()` takes a logarithmic search per frame, not a linear one
- perf: a frame of a `StageDirector` with a running transition reads its progress through a typed array, where `StageTransition#progress` answered to a caller V8 left it un-inlined into boxed the fraction — 16 bytes per frame
- perf: `CameraProjection#updateCamera()` fits the lens of its source without handing fractions through a call, which allocated up to 384 bytes per frame of a `CameraRig` on a moving camera wherever V8 left that call un-inlined
- perf: a recomputation of `CameraBasedVisibility` places `planeWorld` without `Plane#applyMatrix4()`, whose calls allocated 32 bytes per recomputation wherever V8 left them un-inlined; the plane is the one three answers

### Removed

- `TextureStore.load(url)` and `TextureStore#load(url, options)`, the deprecated names of `loadAsync()` (**BREAKING**). See the Migration Guide
- `Map2DSpatialHashGrid.getKey()` and the type `Map2DSpatialHashGridKeyType`, deprecated (**BREAKING**). See the Migration Guide
- the export of `base64toUint32Arr()`, deprecated (**BREAKING**). See the Migration Guide
- `PowerOf2ImageLoader`, `TextureImageLoader`, `TextureAtlasLoader` and `TileSetLoader`, with `ImageWithTexCoords`, `TextureImage`, `TextureAtlasData`, `TextureAtlasLoadOptions`, `TileSetData` and their callback types, deprecated (**BREAKING**). See the Migration Guide
- `TextureResource#load()` and `TextureStore#get()`, the deprecated names of `activate()` and `getAsync()` (**BREAKING**). See the Migration Guide
- `TextureOptions#anisotrophy` and the texture classes `anisotrophy`, `anisotrophy-2`, `anisotrophy-4` and `no-anisotrophy`, deprecated: a catalog of a `TextureStore` that names one of them gets it reported as a class no `TextureFactory` knows (**BREAKING**). See the Migration Guide
- the `keyCodes` option and the `PanControl2D#keyCodes` field, deprecated: the control pans by `keys` alone, compared with `event.code` (**BREAKING**). See the Migration Guide
- the exports of the types `MapTuple` and `MapSubTypes`, deprecated (**BREAKING** for TypeScript). See the Migration Guide

### Fixed

- `StageTransition#progress` stays inside `[0, 1]`: an easing that overshoots stops at the ends, and an answer of the easing that is no number — `NaN`, a function without `return` — counts as 0; the progress uniforms of its effect and of a `StageMask` carry that value (see "The transition" in `docs/stages.md`)
- `StageDirector#updateFrame()` counts a `deltaTime` that is no finite number above 0 — the `NaN` of the first frame of a loop of your own, a negative or an infinite one — as 0 for its transitions: a transition and its delay go on and end after their duration
- a keyup of `PanControl2D` lets go only of a speed its key raised: the keyup of a key typed into an `input` or pressed with Ctrl, Meta or Alt — which the control did not take — and one without its keydown leave a `speedNorth`, `speedEast`, `speedSouth` or `speedWest` set by hand as it is
- the canvas of a `WebGPURenderer` handed to `new Display()` carries a new `Display` after `display.dispose()`, as a canvas handed in does: a `Display` around a new `WebGPURenderer({canvas})` on it waits for the release of the old renderer and brings the WebGL context of the canvas back (see "The canvas after `dispose()`" in `docs/display.md`)
- an `AdaptiveResolution` that went over to `frame-pacing` because its renderer resolved no GPU time for 60 frames — a loading screen that draws nothing — goes on asking for it and goes back to `gpu-time` with the first valid measurement (see "Adaptive resolution in detail" in `docs/display.md`)
- `Chronometer#time` moves only by the `deltaTime` of `update()`: the span from the last time seen to `stop()` counts as lost, as the pause after it does, so `stop()` and `start()` leave `time` where the last `update()` put it, whether or not `update()` ran in the pause
- `StageDirector` throws every error it meets as it lets go of a layer: when a listener throws as the stage leaves the director and another one as the director disposes the renderer it wrapped the stage in, both reach the caller, as an `AggregateError`; where several listeners throw as the stage leaves, their `AggregateError` is one error of it
- `StageDirector#precompile()` rejects with an `Error` when the render pipeline draws a shape without going through `renderer.render()`, which compiles nothing, and the next call builds that shape again (see "No hitch on the first transition" in `docs/stages.md`)
- `new Stage2D()` takes its scene before its projection: a subclass that reads `scene` or `name` while the projection is set finds them
- an `atlasJson` written to an `AtlasTextureResource` after its fetch answered and before the resource read the answer stays in place: the fetched json does not replace it, and the aborted fetch reports no error
- `defineSprite()` takes usage words, attributes and methods named like a member of `Object.prototype` — `constructor`, `toString`, `__proto__` — as words, attributes and methods of their own, a method `__proto__` on the sprite handle included, and refuses an alias to such a name that the feature declares no attribute for with `defineSprite: feature "…" aliases "…" to "toString", which it does not declare`
- the frame context of a feature refuses a read of a texture named like a member of `Object.prototype`, such as `toString`, that the feature does not declare: `FeatureSpritesMaterial: feature "…" reads the texture "toString", which it does not declare`
- `SpriteResources` holds a uniform named `__proto__` as a uniform of its own, and `uniforms` keeps `Object.prototype` as its prototype
- `FrameBasedAnimations#add()` over a range of a `TileSet` ends for every `firstTileId`: a range whose ids reach beyond ±`Number.MAX_SAFE_INTEGER` is refused with an `Error` naming the animation, and so is a tile id of a list beyond it, naming its index
- `TileSet#frameId()` and `TileSet#frame()` answer the frame of every tile id within ±`Number.MAX_SAFE_INTEGER` exactly, also far from `firstId`, and throw a `RangeError` for a tile id beyond it; `new TileSet()` throws one for a `firstId` whose tiles reach beyond it
- a frame of `AdaptiveResolution` under `frame-pacing` allocates nothing wherever V8 inlines its calls or not: the delta of the frame, a fraction, is handed to no call that V8 would box it for, 16 bytes a frame

### Migration Guide

#### Rates of the display module throw

`maxFps` of `Display`, `targetFps`, `minScale` and `maxScale` of `AdaptiveResolution`, and `fps` and `maxStepsPerFrame` of `FixedFrameLoop` refuse a value they cannot run with. Leave the option out, or pass `undefined`, for its default; `maxFps: 0` stays no limit.

**Before**

```ts
new Display(canvas, {maxFps: Number(config.fps)}); // NaN drew without a limit
loop.fps = 0; // ignored, the loop kept its rate
```

**After**

```ts
new Display(canvas, {maxFps: Number.isFinite(Number(config.fps)) ? Number(config.fps) : undefined});
if (fps > 0) loop.fps = fps;
```

#### `PanControl2D#mouseButton` takes a whole number from 1 to 31

A `0` or a string from a config throws.

**Before**

```ts
new PanControl2D({mouseButton: '1' as unknown as number}); // panned with no button
```

**After**

```ts
new PanControl2D({mouseButton: Number('1')});
```

#### `PanControl2D#keys` takes four strings

A list of another length, or a string, throws.

**Before**

```ts
new PanControl2D({keys: ['ArrowUp'] as unknown as [string, string, string, string]}); // panned up only
```

**After**

```ts
new PanControl2D({keys: ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']});
```

#### `PanControl2D#keyCodes` is gone

**Before**

```ts
new PanControl2D({keyCodes: [38, 40, 37, 39]});
control.keyCodes[0] = 38;
```

**After**

```ts
new PanControl2D({keys: ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']});
control.keys[0] = 'ArrowUp';
```

`keys` names the `KeyboardEvent.code` of a key, its position, whatever the layout labels it; a `keyCodes` passed in is not read.

#### Map queries and tile patterns refuse what they dropped

`Map2DSpatialHashGrid#getTiles()` takes finite tile coordinates, and the cells of a query or of an `aabb` stay within ±`Number.MAX_SAFE_INTEGER`. `new RepeatingTilesProvider()` takes a pattern the `tileIds` setter takes: rows of equal length.

**Before**

```ts
new RepeatingTilesProvider([[], [1, 2]]); // an empty map
```

**After**

```ts
new RepeatingTilesProvider([[1, 2]]);
```

#### `anchorPosition`, `setUniform()` and `frameNameQuery` refuse what they took

An `anchorPosition` outside `AnchorPosition` throws instead of leaving the target as it was, a component of `setUniform()` that is no finite number throws instead of landing in the uniform, and a `frameNameQuery` that is no valid regular expression throws a `SyntaxError` that names the animation — from a catalog, an `error` event of the texture resource.

**Before**

```ts
sprites.setUniform('offset', 1, undefined, 3); // undefined landed in the vec3
```

**After**

```ts
sprites.setUniform('offset', 1, 0, 3);
```

#### `StageRenderer#width`, `height` and `pixelRatio` are read-only

The renderer carries the size that `resize()` gave every stage; a size goes in through `resize()`.

**Before**

```ts
renderer.width = 800;
```

**After**

```ts
renderer.resize(800, renderer.height, renderer.pixelRatio);
```

#### `TextureStore.load()` and `TextureStore#load()` are gone

**Before**

```ts
const store = await TextureStore.load(url);
await store.load(url);
```

**After**

```ts
const store = await TextureStore.loadAsync(url); // rejects on every reported error, as the static load() did
await store.loadAsync(url).catch(() => {}); // for a caller that listens to the `error` event and expects no rejection
```

Otherwise `await store.loadAsync(url)` with a handling of its own.

#### A narrower default class of a `TextureFactory` stands against a broader class of the call

**Before**

```ts
const factory = new TextureFactory(renderer, ['mag-linear']);
factory.create(image, 'nearest'); // magFilter: NearestFilter
```

**After**

```ts
factory.create(image, 'nearest'); // magFilter: LinearFilter, the narrower default stands
factory.create(image, 'nearest', 'mag-nearest'); // name the narrow class in the call to override it
```

Or build the factory without the narrow default.

#### The texture loaders are gone

**Before**

```ts
const {texture, texCoords} = await new TextureImageLoader().loadAsync('hero.png', ['nearest']);
const {atlas} = await new TextureAtlasLoader().loadAsync('sheet.json', ['nearest']);
const {tileSet} = await new TileSetLoader().loadAsync('tiles.png', {tileWidth: 16, tileHeight: 16}, ['nearest']);
```

**After**

```ts
const store = new TextureStore(renderer);
store.parse({
  defaultTextureClasses: ['nearest'],
  items: {
    hero: {imageUrl: 'hero.png'},
    sheet: {atlasUrl: 'sheet.json'},
    tiles: {imageUrl: 'tiles.png', tileSet: {tileWidth: 16, tileHeight: 16}},
  },
});
const [texture, imageCoords] = await store.getAsync('hero', ['texture', 'imageCoords']);
const atlas = await store.getAsync('sheet', 'atlas');
const tileSet = await store.getAsync('tiles', 'tileSet');
```

A loader pads an image whose sides are no powers of 2 onto a canvas whose sides are, hands out its coordinates as a child of that canvas, starts from the texture class `nearest` and gives the texture to its caller to dispose. The store loads the image as it is, its `imageCoords` are the root of the image, it starts from no texture class — name `nearest` in the catalog where the loader gave it — and it keeps the texture (`acquireAsync()` holds it). `PowerOf2ImageLoader` built no texture; an image item with `getAsync(id, 'imageCoords')` takes its place, unpadded, and the padding to powers of 2 has no counterpart.

#### `TextureResource#load()` and `TextureStore#get()` are gone

**Before**

```ts
resource.load();
const texture = await store.get('hero', 'texture');
```

**After**

```ts
resource.activate();
const texture = await store.getAsync('hero', 'texture');
```

The messages of a refusal name `getAsync()`.

#### The `anisotrophy` spelling is gone

**Before**

```ts
new TextureFactory(renderer, ['anisotrophy-4'], {anisotrophy: 4});
factory.getOptions(['no-anisotrophy']).anisotrophy; // 0
```

**After**

```ts
new TextureFactory(renderer, ['anisotropy-4'], {anisotropy: 4}); // the same values
factory.getOptions(['no-anisotropy']).anisotropy; // 1, which three.js counts as none
```

A catalog renames the classes in `texture` and `defaultTextureClasses`; one that keeps them gets an `error` event from `parse()` and the class left out, and the static `TextureStore.loadAsync()` rejects.

#### The deprecated exports of map2d are gone

**Before**

```ts
const key: Map2DSpatialHashGridKeyType = Map2DSpatialHashGrid.getKey(x, y);
const ids = base64toUint32Arr(data);
```

**After**

```ts
const key: string = tileKey(x, y);

class MyChunk extends DataIdsChunk2D {
  protected override prepareData(data: string): Uint32Array {
    return super.prepareData(data);
  }
}
```

`base64toUint32Arr()` is the helper of `DataIdsChunk2D`; a subclass that overrides `prepareData()` decodes the ids through `super.prepareData()`.

#### `MapTuple` and `MapSubTypes` are no longer exported

**Before**

```ts
const values: MapSubTypes<['atlas', 'texture']> = await store.getAsync('hero', ['atlas', 'texture']);
```

**After**

```ts
const values: [TextureResourceSubTypeMap['atlas'], TextureResourceSubTypeMap['texture']] = await store.getAsync('hero', ['atlas', 'texture']);
```

Or leave the type to inference.

#### A geometry handed a pool takes the capacity of the pool

Hand a geometry the capacity of the pool it is built on, `pool.capacity`; for the base pool of an instanced geometry, that capacity or none.

**Before**

```ts
const geometry = new VertexObjectGeometry(pool, 1000); // a pool of 10 slots: 1000 went unread
```

**After**

```ts
const geometry = new VertexObjectGeometry(pool, pool.capacity);
const instanced = new InstancedVertexObjectGeometry(instancedPool, instancedPool.capacity, basePool);
```

#### The index buffer of a vertex object geometry is 16 bit where it can be

`geometry.index.array` is a `Uint16Array` for a pool of at most 65 535 vertices in all and a `Uint32Array` beyond. Read it as the typed array it is, or read the gpu buffer back in its type.

**Before**

```ts
const indices = new Uint32Array(await renderer.getArrayBufferAsync(geometry.index));
```

**After**

```ts
const IndexArray = geometry.index.array instanceof Uint16Array ? Uint16Array : Uint32Array;
const indices = new IndexArray(await renderer.getArrayBufferAsync(geometry.index));
```

## [0.25.0] - 2026-11-01

This release brings the `StageDirector`, a stack of stages that changes through transitions —
`crossfade()`, `wipe()`, `slide()`, `iris()`, `dissolve()`, `lumaMask()`, `pixelate()`, `matte()`
and effects of one's own in TSL —, and stage masks: a stage that masks a slot or drives an
effect, also in the world of a `Stage2D`. A `Display` gains native fullscreen with a pseudo
fallback and a turn to landscape on phones, projections gain `pixelSnap` for crisp pixel art at
any pixel ratio, sprites the `Visible` feature, and textures the wrap and mipmap classes,
`DynamicAtlas#textureFor()` and the `playback` of a catalog atlas. The `three` peer dependency
moves to `~0.187.0`, the event constants carry their emitter, and many calls refuse input they
took silently before; the Migration Guide at the end of this section walks a project through
every break.

### Added

- add `StageMask`, a stage bound as a mask (`source`: `'alpha'`, `'luminance'`, `'red'`, `'green'` or `'blue'`, read from the premultiplied picture of the stage; `invert`), and `createMaskNode(content, mask, options?)`, the node of a picture times the coverage of a mask for a `buildOutputNode` of one's own; and the types `StageMaskOptions`, `StageMaskCoverageSource` and `MaskNodeOptions`. A `StageMask` holds its stage and leaves it undisposed (see "Stage masks" in `docs/stages.md`)
- add `masks` to `StageTransitionEffect` and `mask(mask)` to `StageTransitionInput`, which answers a `StageMaskSource` — the `sample(uv)` of the premultiplied picture of the mask stage and `coverage(uv)`, its coverage by the `source` and `invert` of the mask. A `StageDirector` draws the mask stages of an effect while a transition with it runs and lets them go afterwards; an effect with masks holds stages and serves one director at a time, and a mask drives one transition at a time (see "An effect that reads a mask" in `docs/stages.md`)
- add `StageMask#progress` and `StageMask#progressNode`: the eased progress of the transition whose effect names the mask, written in `StageDirector#updateFrame()` before the mask stage updates — a float and a float uniform for a mask stage that animates on the GPU. A new transition starts them at 0 and between transitions they hold the last value
- add `matte({mask, mode?, softness?})`, a transition through a stage that lives: in `'coverage'` mode (default) the coverage of the mask is the share of `to` and the effect holds both ends itself, in `'threshold'` mode the coverage is the progress at which each pixel switches, as the luminance is in `lumaMask()`; `softness` (default `0.05`) is for `'threshold'`. And the types `MatteOptions`, `StageMaskSource`
- add masked slots to `StageDirector`: `setMask(stage, mask)` and `maskOf(stage)`, the `mask` option of `show()` and `push()` (`StageShowOptions`), and `{effect?, mask}` as a slot of a `precompile()` shape. A slot shows its layer only where the picture of the mask stage covers it, all four channels premultiplied; one mask serves several slots and its stage draws once per frame. `freeze()` and `run()` take mask stages as layers; `setStack()` drops every mask; a stage is a layer or a mask, never both, and serves one director as a mask. The `stencil` of a `ClearStage` is documented under "Clearing" in `docs/stages.md`
- add `StageMask.inWorldOf(stage, scene, options?)`, a mask in the world of a `Stage2D`: it draws `scene` through the camera `stage` has at each draw, so a moved camera, a camera of one's own or a new `projection` is the camera of the next frame, and draws nothing (a coverage of 0) while the stage has none. The mask owns the stage it built and `dispose()` disposes it; `scene` and `stage` stay the caller's (see "Masks in the world" in `docs/stages.md`)
- add `scale` to `StageMaskOptions` and `StageMask#scale`: the share of the size of the drawing buffer, above 0 and at most 1 (default `1`), a mask stage is drawn at — `0.5` costs a quarter of the memory of the pass target (about 25 MB instead of 100 MB at 3840 × 2160) and shows the coarser grid on hard edges. The stage keeps its logical size; one stage has one scale, and a second mask on it with another one is refused, also as the replacement of the first on a slot. `MaskNodeOptions` is `Omit<StageMaskOptions, 'scale'>`
- a disposed `StageMask` leaves every slot of a `StageDirector` it lies on and ends the transitions whose effect names it as cancelled; `StageMask#dispose()` is idempotent and may throw the errors of listeners of those ends after the teardown
- add the wrap classes of `TextureFactory`: `repeat`, `mirror` and `clamp` write `wrapS` and `wrapT`, their forms with `-s` and `-t` one axis alone (`TextureOptions` gains `wrapS` and `wrapT`); an axis class has the last word over one of both axes, and a texture without a wrap class keeps its wrap. A `TextureStore` catalog names them like any other class, so a tiling floor no longer sets `RepeatWrapping` by hand after the load. `docs/textures.md`, a new guide, lists every texture class
- add `FrameBasedAnimationInfo#frames`, the frames an animation plays in their order: out of an atlas its own frame objects with `coords` and `data`, out of a `TileSet` the frame of each tile, out of a list of coords `{coords}`; frozen and the same array at every `animation()` call. A hit box or the key frame of a strike is read there instead of looked up by frame name
- add `isAsepriteFrameData(data)`, a type guard for the data `AsepriteJson.parse()` gives a frame — `frame`, a `duration` above 0, a whole `index`, `slices` — that reads the slices of a frame out of a `TextureStore` atlas or `FrameBasedAnimationInfo#frames` without a cast to `AsepriteFrameData`
- add `DynamicAtlas#textureFor(filter)` and `DynamicAtlas#filter`: a second `CanvasTexture` of the same canvas with the other filter, built at the first call and owned by the atlas, so smooth portraits and pixel labels come out of one atlas; every change marks both, `upload()` copies each changed cell into both, and `dispose()` releases both. The type `DynamicAtlasFilter` names the two filters
- add `playback` to a `TextureStore` catalog item: the playback of an animation its atlas adapter reads, by name — `{kick: 'once'}` for an Aseprite sheet exported without "Repeat". The store hands it to the adapter as `options.playback` (`AtlasAdapter` takes an optional third argument, `AtlasAdapterOptions`; `AtlasTextureResource#playback` is the input behind it, compared by content); `asepriteAtlasAdapter` refuses a tag the sheet lacks and `texturePackerAtlasAdapter` any playback, as a failure of the atlas. `parse()` refuses an item whose `playback` is no object or names a value other than `'loop'`, `'once'` and `'pingpong'`; an image or a tile set item leaves it out and reports it. The `TypeError` of `registerAtlasAdapter()` for an adapter that is no function names the third argument: `(json, parentCoords, options?) => {atlas, animations?}`
- add `pixelSnap` to the fit of `OrthographicProjection` and `ParallaxProjection` (the `pixelZoom`, `contain` and `cover` arms of `FitIntoRectangleSpecs`): the zoom becomes a whole number of pixels of the drawing buffer per unit — rounded down for `pixelZoom` and `contain`, up for `cover`, at least 1, the buffer rounded down as `WebGPURenderer#setSize()` rounds it — and the left and the bottom edge of the frustum lie on a whole unit of the projection plane, through `left`/`bottom` of the orthographic camera and `setViewOffset()` of the perspective one, so pixel art stays crisp at a fractional `devicePixelRatio` and does not shimmer as it scrolls. `fitIntoRectangle()` takes the pixel ratio as a fourth argument, read by `pixelSnap` alone. `docs/display.md` has it under "Pixel art through a projection: `pixelSnap`"
- add the sprite feature `Visible`: a static `visible` per sprite, 1 to draw it and 0 to hide it, that keeps every other value of the sprite; a hidden sprite moves its vertices onto one point in the new last mesh band `MeshOrder.Hide` (1000), so it draws no fragment, casts no shadow, shows no reflection and is never picked by `SpritePicker`. `docs/sprites.md` has it under "Showing and hiding sprites"
- add `display.fullscreen`, a `DisplayFullscreen` the display builds from the new option `fullscreen` (`DisplayFullscreenOptions`): `request()`, `exit()` and `toggle()` of the browser's native fullscreen, each resolving with `isActive` and never rejecting — a refusal is told once per page on the console; `isSupported`, `isAvailable`, `isActive`, `mode`; the default target is the element around the canvas, `element` names another; `navigationUI` (default `'hide'`) and `orientationLock`, a lock of the screen while in native fullscreen; `isDisposed`: after `Display#dispose()` the three calls resolve `false`, a call still open at the dispose as well, `isAvailable` is `false`, and a fullscreen the browser grants after the dispose is left again. `docs/display.md` has it under "Fullscreen"
- add `onLandscape` to `DisplayFullscreenOptions`: on a device whose primary input is a finger, turning the screen sideways enters fullscreen — at once where the browser lets the turn count as a gesture, else with the next tap on the target (`isArmed`) — and turning it back leaves it (`exitOnPortrait`, off by default while a landscape lock holds); the user who leaves in landscape is not thrown back in until the screen has turned upright and back; a tap the browser refuses as well arms the display again for the next one
- add `fallback: 'pseudo'` to `DisplayFullscreenOptions`: where native fullscreen is not available — an iframe without `allow="fullscreen"`, a browser that keeps fullscreen for videos — the target covers the viewport through CSS, with the same calls and `mode: 'pseudo'`; Escape leaves it. `DisplayFullscreen.CssRulesPrefixPseudo` and `DisplayFullscreen.CssRulesPrefixPseudoRoot` name the base of the classes the target and the root element of the document carry while the pseudo mode holds
- add the event `OnDisplayFullscreenChange` with `DisplayFullscreenChangeProps` (`isActive`, `mode`, `isArmed`, `element`), retained, and `Display#onFullscreenChange()` — every listener hears it, and one that throws is reported on the console and changes neither the fullscreen nor a promise of its calls; the types `FullscreenMode` and `DisplayOrientationLock`
- add `StageDirector`, a `StageRenderer` that holds a stack of layers and changes it through transitions: `show()`, `hide()`, `replace()`, `push()`, `pop()` and `setStack()`, `freeze()` and `run()` for a layer that keeps its last picture, `stack`, `transitions`, `has()` and `isFrozen()`. A layer is any stage — a `StageRenderer` with a pipeline of its own as it is, every other stage in a renderer the director builds —, every layer draws into a target of its own, and the director composes the slots bottom to top with premultiplied alpha in one pipeline per shape of its stack, so a second transition with the same effect swaps textures instead of building a shader. The director keeps the shapes `precompile()` compiled and the 16 it drew last, and builds them again when it draws or precompiles with another renderer; a transition without an `effect` takes one `crossfade()` the director shares. A state set by `freeze()` or `run()` is the caller's and outlasts the end of a transition and the `pop()` or `setStack()` after a `push()` with `below: 'freeze'`. After `dispose()` every change answers a cancelled transition — `setStack()` and `setMask()` the director —, a write to `pipeline`, `buildOutputNode` or `renderOrder` does nothing, and invalid arguments are refused all the same (see "Stage transitions" in `docs/stages.md`)
- add `StageDirector#precompile(renderer, shapes, options?)`, which builds and compiles the composition of the shapes a game names ahead — each a list of `'layer'`, effect objects and `{effect?, mask}` for a masked slot, bottom to top —, draws the stages of `options.layers` once off screen so that their materials and pipelines are built before their first frame in the stack, and compiles a director inside a renderer that composes for its pass target there (`options.nested` says so ahead); the first transition of a shape starts without a shader build. What it compiles stays until `dispose()`, or until the director draws or precompiles with another renderer. A second call waits for a compile a first one still runs, a shape whose compile failed compiles again with the next call, and a director disposed during the call makes it resolve. And the types `StageDirectorShape`, `StageDirectorShapeSlot` and `StagePrecompileOptions`
- add `StageTransition`, the handle every change of a `StageDirector` answers: `state`, `elapsed`, `progress` (writable with `manual: true`), `finished` — resolved also for a cancelled transition, never rejected —, `complete()`, `cancel(jumpTo?)` and `reverse()`; the options `effect`, `duration`, `easing` (`'linear'`, `'ease-in'`, `'ease-out'`, `'ease-in-out'` or a function), `delay`, `manual`, `outgoing`, `incoming`, and `at` and `below` for `show()` and `push()`
- add the transition effects `crossfade()`, `fade()`, `dipToColor()`, `wipe()`, `slide()`, `iris()`, `dissolve()`, `lumaMask()` and `pixelate()`, the interface `StageTransitionEffect` for an effect of one's own in TSL, and `createTransitionNode()` for the node of an effect in a `buildOutputNode` of one's own
- add the events `OnStageTransitionStart` and `OnStageTransitionEnd` with `StageTransitionProps` (`director`, `transition`)
- add `StageRenderer#renderToCurrentTarget(renderer)`, protected: the one draw of a renderer, called by its `renderTo()` and by a parent that composes it into its pass target, so a subclass prepares its draw for both
- add `StageRenderer#shouldRenderPass(child)`, protected: a subclass that answers `false` keeps the picture of a nested renderer from an earlier frame in the composed mode
- add `Map2DSpatialHashGrid#clear()`, which takes every renderable out of every cell and leaves the grid as a new one with the same cells and the same `maxCellsPerRenderable` — for a change of map or the reset of a level —, and `Map2DSpatialHashGrid#size`, how many renderables the grid holds, each counted once however many cells it lies in
- add the quad tree over chunks, the data chunks and the spatial hash grid to the tile map guide `docs/map2d.md`: "Chunks of a map, found by a quad tree" and "Renderables in a spatial hash grid", with their defaults and who disposes what
- add the texture classes `mipmaps` and `no-mipmaps` of `TextureFactory`, which write `generateMipmaps` (`TextureOptions` gains `generateMipmaps`); a texture without either keeps what it has, and a `TextureStore` catalog names them like any other class — a texture of data such as ids names `nearest` and `no-mipmaps` (see "Texture classes" in `docs/textures.md`)

### Changed

- upgrade the `three` peer dependency to `~0.187.0` and `@types/three` to `~0.187.0`
- change the `AggregateError` of `Display#dispose()` when more than one step of the teardown throws: it carries the errors in the order of the teardown — a listener of `OnDisplayPause`, leaving the fullscreen of `display.fullscreen`, a listener of `OnDisplayDispose` —, its message is `Display#dispose(): more than one step of the teardown threw`, and its `cause` is the error of the last step that threw
- change the composed mode of `StageRenderer` to leave `pipeline.outputNode` and `needsUpdate` alone when a rebuild answers the node the pipeline has already: three.js builds its shader again for every `needsUpdate`. A `buildOutputNode` that answers the same node after changing the graph behind it sets `pipeline.needsUpdate = true` itself
- change the stage cheat-sheet `src/stage/README.md` into the guide `docs/stages.md`: projections (the projection plane, the fit, a camera that follows, depth under a `ParallaxProjection`, the pointer on the plane), several stages in one frame, clearing, post-processing, `Canvas2DStage`, stages and hosts of one's own, events and who disposes what; `src/stage/README.md` is gone. The post-processing setups of a `StageRenderer` go by names that say what they do — the whole-picture mode, the composed mode and nested pipelines — in the guide, the JSDoc and the lookbook
- change `StageRenderer#resize()`, `Stage2D#resize()`, `IStage#resize()` and `IProjection#updateViewRect()` to take the pixel ratio as an optional third argument, `1` where it is left out or not a finite number above 0: a `StageRenderer` hands the `pixelRatio` of its host on to every stage, nested renderers included, and a change of the ratio alone reaches them as well. `StageRenderer#pixelRatio`, `StageItem#pixelRatio` and `Stage2D#containerPixelRatio` read the ratio a renderer, an item and a stage carry
- change `ProjectionViewRect` to carry `offsetX` and `offsetY`, how far the middle of the view lies right of and above the point the camera looks at: `0`, or in `[0, 1)` under `pixelSnap`
- change the size source of a `Display` while an element that contains its canvas is in fullscreen — native, by anyone, or the pseudo fullscreen: a size source element outside it, or the canvas as its own size source while the fullscreen element is not the canvas, gives way to the fullscreen element, so the drawing buffer takes the size of the screen; `resize-to="window"` and a `resizeTo` callback stay as they are, and a canvas that measured a fullscreen parent gets back its inline size once the fullscreen is left
- `StageItem` is read-only: `stage`, `width`, `height` and `pixelRatio` of an item in `StageRenderer#stages` and `orderedStages` are `readonly`, so a write into the record of the renderer no longer compiles
- `StageRenderTargetPool#acquire()` refuses a `width` or `height` that is not a whole number of 1 or more and a `samples` that is not a whole number of 0 or more with a `RangeError`, before it lends, resizes or releases a target
- a `StageRenderer` without a pipeline warns once on the console when it draws a nested renderer with a pipeline of its own and without an `outputRenderTarget` beside other stages into one target — the combination the stages guide calls not supported
- `Stage2D#asPassNode()` hands the same node back for the life of the stage: a new `scene` or `camera` goes into it as it is assigned, so a node handed out before follows it, and a `StageRenderer` that composes the stage keeps its output node — a new camera, a change of the projection or a new scene builds neither a pass node nor a shader. A composing `StageRenderer` rebuilds its output node after `OnStageAfterCameraChanged` or `OnStageAfterSceneChanged` only for a stage that hands a new pass node
- change `AtlasTextureResource#atlasUrl`: clearing it takes back the json fetched from it and, with it, `imageUrl`, `imageCoords`, `texture` (released), `atlas` and `frameBasedAnimations`, as clearing `imageUrl` does on an image or a tile set resource; an `atlasJson` written from outside stays (**BREAKING**). See the Migration Guide
- `new FeatureSprites()` refuses a `material` built for a pass — one whose `pass` is set — with a `TypeError` that names the pass
- `SpritePicker#pick()` refuses a mesh whose material slot holds a material built for a pass, one of another sprite kind or none with a `TypeError` that names the entry — the pick cannot draw such a mesh as the screen does
- `SpriteResources#setTexture()`, `FeatureSpritesMaterial#setTexture()` and `FeatureSprites#setTexture()`, and the `textures` of their options, refuse a value that is neither a three.js texture (`isTexture`) nor `undefined` or `null` with a `TypeError` that names the texture, before a texture changes; `null` unsets a texture as `undefined` does, and `getTexture()` answers `undefined` for it
- a segment placement refuses a feature named `rotation` or `shear` as it refuses `Rotation` and `Shear`, judged by name as `NineSlice` is
- `BitmapFont#info` and `BitmapFont#common` are frozen copies all the way down: `info.padding`, `info.spacing` and a `charset` list are frozen lists of their own, and `BitmapFontInfo` types them `readonly` — a write into them throws, and the font data handed in shares no list with the font (**BREAKING**). See the Migration Guide
- change the values of the event constants of `Display`, `Canvas2DStage` and `PanControl2D`: each is the name of its constant without `On` — `OnDisplayResize` is `'displayResize'`, `OnDisplayRenderFrame` `'displayRenderFrame'`, `OnDisplayInit` `'displayInit'`, `OnDisplayStart` `'displayStart'`, `OnDisplayRestart` `'displayRestart'`, `OnDisplayPause` `'displayPause'`, `OnDisplayDispose` `'displayDispose'`, `OnDisplayError` `'displayError'`, `OnCanvas2DStageResize` `'canvas2DStageResize'`, `OnCanvas2DStageRender` `'canvas2DStageRender'`, `OnPanControl2DUpdate` `'panControl2DUpdate'`, `OnPanControl2DHideCursor` `'panControl2DHideCursor'` and `OnPanControl2DRestoreCursor` `'panControl2DRestoreCursor'`; `OnStageDispose` and `OnCanvas2DStageDispose` keep `'dispose'`, under which every stage of the library announces its end. A listener through the constants, computed keys or `display.onResize()` and the other `on…()` methods changes nothing; one through a string or a listener object with methods under the old names does (**BREAKING**). See the Migration Guide
- the `RangeError` of a refused number reads alike throughout the library — `… must be a finite number of 0 or more, got …`, `… must be a whole number of 1 or more, got …`, `… must be a whole number of 1 or more, or Infinity, got …`. The wording changes at `CameraBasedVisibility` (`frustumBoxScale`, `depth`, `maxVisibleTiles`), `RectangularVisibilityArea` (`width`, `height`, `maxVisibleTiles`), `Map2DSpatialHashGrid#maxCellsPerRenderable`, `StageDirector` (`duration`, `delay`, `at`), the effects with a `softness` (`wipe()`, `iris()`, `dissolve()`, `lumaMask()`, `matte()`), `VertexObjectPool#resize()`, the constructor, `copy()`, `copyArray()` and `copyAttributes()` of `VertexObjectBuffer`, the constructor of `VOBufferPool` and the `vertexCount` of `new VertexObjectDescriptor()`, and for a value that is no finite number — `NaN`, `Infinity`, `-Infinity` or no number at all — at the measures of a frame in `TexturePackerJson.parse()`, the `w` and `h` of a slice key in `AsepriteJson.parse()` and the `x`, `y`, `width` and `height` of a char in `BitmapFont`. The kind of error and what is refused stay as they are
- `RectangularVisibilityAreaHelpers#visibilityArea` is `readonly`: the area is handed to the constructor and fixed for the life of the helper, as the visibility of `CameraBasedVisibilityHelpers` is, so a write to it does not compile (**BREAKING**). See the Migration Guide

### Deprecated

- deprecate `resize-to="fullscreen"` (and `":fullscreen"`): an alias of `"window"` that means the window, not the fullscreen of the browser; it keeps working and warns once per page
- deprecate `Display.CssRulesPrefixFullscreen`: it names the class of the canvas under `resize-to="window"`, and it is renamed to `CssRulesPrefixWindow`, the class to `twopoint5d-canvas--window`, together with the removal of `resize-to="fullscreen"`

### Fixed

- an `InstancedVOBufferGeometry` — and with it the geometry of `FeatureSprites` and `InstancedVertexObjectGeometry` — draws no instance before its first `update()`, under WebGPU as under WebGL 2, built from a `BufferGeometry` as well: `instanceCount` starts at 0. `StageDirector#precompile()` draws a stage of `layers` whose sprites wait for their first `update()` without an error from `drawIndexed()`
- `Stage2D` keeps `needsUpdate` set when `updateViewRect()` or `getViewRect()` of its projection throws, so the next `updateFrame()` tries the update again, as its documentation says
- a `StageRenderer` that joins a `Display` — or another host that hands its current size to a new subscriber — takes that size once it has joined: a stage that refuses it makes `attach()` or the `parent` assignment throw that error, and a listener of that resize that disposes the renderer or attaches it elsewhere leaves no subscription behind at the host
- `AsepriteJson.parse()` refuses a tag whose repeat plays more than `FrameBasedAnimations.MaxTextureSize` frames — more fit into no data texture —, naming the tag, the frames and the repeat, before it lays out a frame list and before the first frame reaches `options.target`, and so it refuses a tag that spans more frames itself, with `options.playback` as well; the message advises a lower `repeat` only where one pass of the tag fits, and a split of the tag otherwise, and so does the refusal of a tag that plays more than `FrameBasedAnimations.MaxFramesWithDurations` frames of differing durations; a ping-pong over one frame plays that frame once, whatever its repeat
- the slices of a frame of `AsepriteJson.parse()` are frozen copies of their key, one object per key, shared by every frame the key is in force at: the json handed in shares no object with the atlas
- `TexturePackerJson.parse()` refuses a `meta` that is no object with a `TypeError`, with `parentCoords` as well, before the first frame reaches the `target`
- `FrameBasedAnimations#add()` refuses timing that is neither a number nor an object — `null`, a string, a boolean, an array — and a frame of a list that is no `TextureCoords`, naming its index, each with the name of the animation and before a name of the counter is spent
- `PowerOf2ImageLoader#load()` without an `onErrorCallback` writes an image that does not load and a padding that fails to the console
- `AtlasTextureResource` reads `meta` and `meta.image` of an `atlasJson` written from outside without a raw throw: a `meta` that is no object is reported as an `error` with `source: 'texture'`, beside an `overrideImageUrl` as well, and so is a `meta.image` that is set but is no string while no `overrideImageUrl` stands beside it — once per write, and a `getAsync()` of its atlas rejects; without an `overrideImageUrl` neither names an image
- a `TextureResource` reports a listener of the `dispose` event of a texture it lets go of — one a new image replaced, or one taken back with its image — that throws as an `error` event with `source: 'texture'`, after an error of the publish it goes with, each as an event of its own
- `gridBase()` holds a base only while a kind, its geometries or the caller hold it: a grid nothing holds is let go and built anew by the next call with its options, so grid sizes derived from data hold no more bases than are in use
- `VOBufferGeometry` and `VertexObjectGeometry` whose constructor throws dispose a pool they built from a descriptor or a description and leave a pool handed in alive and unattached, so `VertexObjectPool#resize()` takes it again
- a pool built from buffers data takes a buffer only from an own property of `buffers`: a buffer named `constructor`, `toString` or `__proto__` that the data does not hold gets a fresh array
- every generated accessor of a vertex object its pool has let go of — through `freeVO()`, a `usedCount` or `resize()` that leaves its slot behind, or `dispose()` — throws an `Error` that names the accessor: `VO#x is not available: this vertex object has been released by its pool …`
- `ChunkQuadTreeNode#subdivide()` splits a node whose chunks only one axis separates — a row or a column of chunks — into two quadrants, the other axis on the outer edge of the chunks, and `findChunks()`/`findChunksAt()` descend into them
- `DataIdsChunk2D#readDataIdAt()` answers the id of the cell a fractional point of the chunk lies in, counted from the corner of the chunk
- a recomputation of `RectangularVisibilityArea` costs the tiles of its own area, whatever area it covered before
- a pick of `SpritePicker` clips a mesh under a `ClippingGroup` as the screen does and, at one depth, orders meshes by the `renderOrder` of the nearest group above them first
- `writeText()` and `rewriteText()` take a kind whose `InstancePosition`, `QuadSize` or `AtlasFrame` is a copy, judged by name
- a refused string and every name an error or warning message writes — of a feature, an attribute, a stage, a frame, a resource, a url — are quoted with their quotes, backslashes, control chars, line and paragraph separators and lone surrogates escaped as in a JSON string, so each stays on one line and ends at its closing quote; a list of the names that are known quotes each of them (`its tags are: "idle", "run"`)
- `AsepriteJson.parse()` keeps a frame and a slice named `__proto__`
- `VOBufferPool#usedCount`, and with it `VertexObjectPool#usedCount`, throws its `RangeError` for a value that is no number — `undefined`, `null`, a string — as it does for `NaN` and a fraction, on a disposed pool and from buffers data handed to `fromBuffersData()` or to the constructor as well; the message reads `VOBufferPool#usedCount must be a whole number, Infinity or -Infinity, got …`
- `VertexObjectBuffer#copy()` from the buffer of a disposed pool names the source: `VertexObjectBuffer#copy(): the source buffer holds no typed array any more — the pool behind it has been disposed`

### Migration Guide

#### Clearing `atlasUrl` takes the atlas back

An atlas resource whose `atlasUrl` is cleared takes back the json fetched from it, the image, the texture, the atlas and the animations. To keep them, write the json from outside before clearing the url.

**Before**

```ts
resource.atlasUrl = undefined; // the atlas and the texture stayed
```

**After**

```ts
resource.atlasJson = resource.atlasJson; // a json written from outside has no url
resource.atlasUrl = undefined;
```

#### `IProjection#getViewRect()` answers `offsetX` and `offsetY`

A projection of your own adds both fields to the view it answers; without a frustum of its own to align, both are `0`.

**Before**

```ts
getViewRect(): ProjectionViewRect {
  return {width, height, pixelRatioX, pixelRatioY};
}
```

**After**

```ts
getViewRect(): ProjectionViewRect {
  return {width, height, pixelRatioX, pixelRatioY, offsetX: 0, offsetY: 0};
}
```

#### `StageRenderer#resizeStage()` takes the pixel ratio

A subclass that overrides the protected `resizeStage()` takes the fourth argument and hands it on; a `StageItem` built by hand carries `pixelRatio`.

**Before**

```ts
protected resizeStage(item: StageItem, width: number, height: number): void {
  super.resizeStage(item, width, height);
}
```

**After**

```ts
protected resizeStage(item: StageItem, width: number, height: number, pixelRatio: number): void {
  super.resizeStage(item, width, height, pixelRatio);
}
```

#### `StageItem` is read-only

An item of `StageRenderer#stages` or `orderedStages` is the record of the renderer: its size goes in through `resize()`, its stage through `add()` and `remove()`. A subclass that wrote into the item in its `resizeStage()` override calls `super.resizeStage()`, the one place that writes it.

**Before**

```ts
renderer.stages[0].width = 800;

protected resizeStage(item: StageItem, width: number, height: number, pixelRatio: number): void {
  item.stage.resize(width, height, pixelRatio);
  item.width = width;
  item.height = height;
  item.pixelRatio = pixelRatio;
}
```

**After**

```ts
renderer.resize(800, renderer.height, renderer.pixelRatio);

protected resizeStage(item: StageItem, width: number, height: number, pixelRatio: number): void {
  super.resizeStage(item, width, height, pixelRatio);
}
```

#### `resize-to="fullscreen"` warns

The attribute value warns once per page; it sizes the canvas like `"window"`, which is what to write. The fullscreen of the browser is `display.fullscreen`.

**Before**

```html
<canvas resize-to="fullscreen"></canvas>
```

**After**

```html
<canvas resize-to="window"></canvas>
```

#### The lists of `BitmapFont#info` are read-only

`info.padding`, `info.spacing` and a `charset` list of a font are frozen copies; a change goes into a copy of one's own.

**Before**

```ts
font.info.padding!.push(0);
```

**After**

```ts
const padding = [...(font.info.padding ?? [])];
padding.push(0);
```

#### Event names carry their emitter

A listener through the constants, computed keys or the `on…()` methods of `Display` stays as it is. One that names an event of `Display`, `Canvas2DStage` or `PanControl2D` by a string, or a listener object with methods under those strings, takes the constant.

**Before**

```ts
on(display, 'resize', ({width, height}) => {});
on(stage, {render(stage) {}});
```

**After**

```ts
on(display, OnDisplayResize, ({width, height}) => {});
on(stage, {[OnCanvas2DStageRender](stage) {}});
```

#### `RectangularVisibilityAreaHelpers#visibilityArea` is read-only

A helper draws the area it was built for. For another area, build a helper for it and take the old one down with `dispose()`.

**Before**

```ts
helpers.visibilityArea = otherArea;
```

**After**

```ts
helpers.dispose();
helpers = new RectangularVisibilityAreaHelpers(otherArea);
helpers.add(map2d);
helpers.show = true;
```

#### The `three` peer dependency range

**Before**

```json
{
  "dependencies": {
    "three": "~0.186.1"
  },
  "devDependencies": {
    "@types/three": "~0.186.0"
  }
}
```

**After**

```json
{
  "dependencies": {
    "three": "~0.187.0"
  },
  "devDependencies": {
    "@types/three": "~0.187.0"
  }
}
```

## [0.24.0] - 2026-10-25

This release fills the sprite kinds of 0.23 with features — `Flip`, `Anchor`, `NineSlice`,
`Fade`, `Flash`, `wave()`, `paletteSwap()`, `tableFrame()`, the axis billboard and segment
sprites —, sorts, grows and picks sprites on the GPU, brings bitmap text in the new module
`text/`, Aseprite and run-time atlases to the texture side, and a `Display` that bounds its
pixel ratio and holds its frame rate. `TextureResource` splits into one class per shape, the
`@spearwolf/eventize` peer dependency moves to `^6.3.0`, and many calls refuse input they
took silently before; the Migration Guide at the end of this section walks a project through
every break.

### Added

- add the built-in features `Fade` and `Flash`, the first in the bands `ColorOrder.Fade` and `ColorOrder.Flash`: `Fade` multiplies the alpha by the dynamic `fade` (a new sprite starts at 1), `Flash` mixes the rgb towards the flash color of the dynamic `flash` attribute by `flashAmount`, alpha kept (`flashR`, `flashG`, `flashB`, `flashAmount`, `setFlash(r, g, b, amount)`; a new sprite starts white at an amount of 0). The guide's example under "Writing a feature" is now `Grayscale`, a feature the library does not ship
- add `axisBillboardPlacement({axis})` and `AxisBillboardPlacement`, the cylindrical billboard: every sprite turns about +Y of the mesh (or +Z, `axis: 'z'`) to face the camera and stays upright along the axis, and within a sine of 0.1 of the axis it takes the right of the camera. One frozen feature per axis that brings nothing but its placement, so it swaps with `FlatPlacement`, `flatPlacement()` and `BillboardPlacement` on a live material; `ShadowPass` turns it to the light as any placement, `ReflectionPass` draws its reflection. `docs/sprites.md` has it under "Axis billboards", with a table of the passes for each placement
- add a one-time warning of a full pool: the first `FeatureSprites#createSprite()` that answers `undefined` because every sprite is in use says so on the console, once per mesh, with the `name` of the mesh, its capacity and the fix — twice the capacity for `new FeatureSprites(kind, {capacity})`, or for the `FeatureSpritesGeometry` in the `geometry` slot, handed in or put there later. A disposed mesh stays silent, and a refusal after the warning allocates nothing
- add a fixture of a real free-tex-packer export — JSON Hash and JSON Array, a rotated and a rotated trimmed frame — and specs and a browser test that hold `TexturePackerJson` to it: free-tex-packer is supported as TexturePacker is
- add the glow recipe to `docs/sprites.md`, "Glow: emissive sprites with bloom": a tint above white and `createBloomOutputNodeBuilder({threshold: 1})` let only the sprites brighter than white glow, held to it by a browser test; the threshold compares luminance, so a saturated red or blue needs a factor of about 5 or 14 to pass
- add `ColorOrder.Pass` (1000), the band of the color stages a pass brings to recolor the sprite as a whole, after every color stage of the kind
- add playback modes and per-frame durations to `FrameBasedAnimations#add()`: the timing options take `playback` — `'loop'` (the default), `'once'`, which holds the last frame, or `'pingpong'`, which runs back and forth and shows each end frame once per turn (`0 1 2 3 2 1 0 1 …`) — and `durations`, seconds per frame in place of a `duration` or a `frameRate`, whose sum is the duration of the animation. `add()` refuses a playback that is none of the three, durations beside a duration or a frameRate, durations that are no array, of another count than the frames or with a value that is no finite number above zero, and more than 8191 frames with durations — `FrameBasedAnimations.MaxFramesWithDurations` — each naming the animation. The catalog types of `TextureStore` take both fields as well
- add `FrameBasedAnimations#add(name, timing, atlas, frameNames)`: the frames of an atlas named in a list, in the order of the list and as often as they are named, with their trim margins; a name the atlas does not carry and an entry that is no string are refused, naming the index
- add `FrameBasedAnimations#animation(nameOrId)`, a frozen `FrameBasedAnimationInfo` — frame count, duration, playback, per-frame durations and `cycleDuration`, the seconds after which a `'once'` holds its last frame and a `'pingpong'` starts its next turn — and `FrameBasedAnimations#clone()`, a copy under the same names and ids that grows apart from the original. `FrameBasedAnimDef` gains `playback` and `durations`
- add `AsepriteJson.parse(json, options?)`, which reads the json of Aseprite's "Export Sprite Sheet" in the layout "Hash" or "Array" into an atlas, its `meta` and a `FrameBasedAnimations` with one animation per frame tag: `forward` and `reverse` loop, `pingpong` and `pingpong_reverse` run back and forth, the reversed directions over the frames backwards; the durations of the frames come along (ms to s), a `repeat` of `r` ≥ 1 becomes a one-shot over the frames played `r` times, and `options.playback` names the playback of a tag from code. Every frame's `data` adds its `index` and the `slices` in force at it (`bounds`, `center`, `pivot`). A range outside the frames, an unknown direction, a bad repeat, two tags of one name, a frame name twice in the layout "Array", a repeat that plays more than 8191 frames of differing durations and a playback in `options.playback` that is none of `'loop'`, `'once'` and `'pingpong'` are refused, naming the tag or the frame; so are a frame without a duration above 0, in a tag or outside every tag, with a `RangeError` naming it, `meta.frameTags` that is no list and a frame tag or a frame that is no object, with a `TypeError`, a json, `frames` or `meta` that is no object, a frame of the layout "Array" without a string `filename` and a frame tag without a string `name`, with a `TypeError` as well, `meta.slices` that is no list, a slice that is no object or without a string `name`, keys that are no list, a key that is no object and a `bounds`, `center` or `pivot` that is no object, with a `TypeError`, a `frame` of a slice key that is no whole number of 0 or more and a coordinate of a `bounds`, `center` or `pivot` that is no finite number (or, as `w` or `h`, lies below 0), with a `RangeError`, two slices of one name, and what `TexturePackerJson.parse()` refuses of a frame and of `meta.size` — all before the first frame reaches `options.target`; `options.playback` is read by its own keys only, so an inherited one such as `constructor` names no tag. `docs/sprites.md` has the rules under "Aseprite sheets"
- add atlas adapters to `TextureStore`: `registerAtlasAdapter(name, adapter, {app})` registers a function `(json, parentCoords) => {atlas, animations?}` under a name, a catalog item names one with `atlasAdapter`, and an item that names none is read by the latest registered adapter whose `app` matches `meta.app` of its json, else by `'texturepacker'`. The store starts with `'texturepacker'` (`texturePackerAtlasAdapter`, TexturePacker and free-tex-packer) and `'aseprite'` (`asepriteAtlasAdapter`), so an Aseprite item publishes its frame tags as its `frameBasedAnimations` without configuration; the item's own animation entries are added to a copy of them, and one named like a tag is skipped and reported. `TextureResource#atlasAdapter` is the input behind it on an atlas resource. An item naming an adapter the store does not know builds no resource and is reported; an adapter that throws or answers no `TextureAtlas` is reported as a failure of the atlas
- add frame stages and uv stages to the sprite pipeline: a feature's `frameStage` — `{order, transform(frame, ctx)}`, in the bands of `FrameOrder` (`Flip 100`) — changes the frame after the frame slot (or the defaults) and before the trim shift and both pipelines read it; a feature's `uv` — a stage on a `vec2`, in the bands of `UvOrder` (`Slice 100`) — moves where the color source samples. Every stage after the frame slot reads the result as `ctx.uv`, built the first time a stage of a graph reads it, so a graph that never reads it builds no uv stage; `TextureColor` samples at `ctx.uv` and builds the graph it built before. A pass brings both like any other stage, and a renamed copy of `uniformNames` wraps them
- add `checkKind` to the sprite features: `({base, features}) => void` throws for a kind the feature cannot work in, with a message that names the fix. `defineSprite()` runs it after every check of its own and refuses the kind as `defineSprite: feature "name": <message>`, with the thrown error as the `cause`; a pass runs the checks of its features against the features it draws with, and a placement that carries one still stands in on a live material, its check run against the kind with it in place of the kind's placement. `defineFeature()` refuses a `checkKind` that is no function. The type `SpriteKindShape` names what it is shown
- add `gridBase({columns, rows})`, a base of `columns × rows` cells: `(columns + 1) × (rows + 1)` vertices laid out by the same `make(halfWidth, halfHeight, xOffset, yOffset)` as `QuadBase` — `uv` `(i / columns, j / rows)` from the top left, the position the point of the quad there — and two triangles per cell with the quad's winding and diagonal, so that a stage moves each grid line on its own: a bend, a wave, a nine-slice. One frozen `GridBase` per pair, with its `columns` and `rows`, named `grid 3x3`; the uv names the grid line of a vertex exactly (`round(uv.x · columns)`). `position` and `uv` are sized attributes (`setPosition()`, `setUv()`), no property per vertex. Columns and rows are whole numbers from 1 to 1024 and a grid holds at most 4096 cells, anything else is refused with a `TypeError`. Instancing, passes, placements, the trim shift and every frame feature work on it unchanged; `QuadBase` is unchanged
- add shared uniforms: a feature declares a uniform as `{value, shared: true}` (`SpriteUniformDeclaration`), and the features that declare one name shared, with the same type and start value, hold one uniform — in a kind and in its passes alike — so one `setUniform()` or `bindUniform()` writes it for all of them. A shared and a plain declaration of one name, two shared ones of another type or start value, and two plain ones are refused, each message naming the fix; a renamed copy of a pass declares a shared uniform under its new name, shared. A declaration that is neither a value nor `{value, shared?}` is refused
- add `Flip`, the built-in feature that mirrors the image of a sprite without turning its triangles over: `flipX` and `flipY` (static `flip`, `setFlip()`, a value above 0.5 counts as 1) drive a frame stage at `FrameOrder.Flip` that swaps `s` with `s + u` and the trim margins left with right, so it mirrors every frame alike — an atlas frame, a turned or trimmed one, which stays on its foot, and every frame `AnimatedFrames` picks in every playback mode — on the quad and on `gridBase()`, and every pass draws the flipped image. `docs/sprites.md` has it under "Flip"
- add `SpriteFrameNodes#mirror`, `vec2`, 1 along each axis a frame stage mirrored the drawn image on, which `Flip` writes: a stage that places something on the image mirrors it along. Optional; every frame slot and stage of today answers none and reads as unmirrored
- add `Anchor`, the built-in feature that says where the position of a sprite sits on its image: `anchorX` and `anchorY` (static `anchor`, `setAnchor()`), fractions of the untrimmed sprite from its top left, `(0.5, 0.5)` by default, drive a local stage at `LocalOrder.Anchor` before `QuadSize` scales, so a sprite turns about its anchor; it adds to a `baseArgs` offset, and mirrors with the image under `Flip`. `setAnchorFromPivot(frame, sliceName?)` takes the bottom left corner of the pixel the pivot of an Aseprite slice marks — the one slice with a pivot without a name — and refuses a frame without slices, a missing slice or pivot and an ambiguous one, naming the fix. `writeText()` writes no anchor, and its glyphs keep the middle. `docs/sprites.md` has it under "Anchor"
- add `NineSlice`, the built-in feature that keeps the border of a frame at its size and stretches the middle, on `gridBase({columns: 3, rows: 3})` with `QuadSize`: `sliceInsets` (static, `setSliceInsets(left, top, right, bottom)`, in pixels of the upright frame) and `sliceScale` (static, units per pixel of the border, 1 by default) drive a local stage at the new band `LocalOrder.Slice` (175) and a uv stage at `UvOrder.Slice` that move the inner grid lines of position and uv; borders wider than the sprite or the frame shrink in proportion until they meet, a turned frame slices as its upright copy, and the border mirrors with the image under `Flip`. `setSliceFrame(frame, slice?)` writes the frame through `AtlasFrame` and the insets out of the `center` of an Aseprite slice — the part of the frame its `bounds` cover — or the insets handed in, and refuses a trimmed frame, naming the fix. `checkKind` refuses another base and a kind without a `colorMap`. `sliceInsets` is part of the usage word `texCoords`, so a geometry that uploads the frame with every `update()` uploads the insets along. `docs/sprites.md` has it under "Nine-slice panels"
- add `wave({weight, axis})`, a mesh stage at `MeshOrder.Offset` that moves the placed vertex along an axis of the mesh by `waveAmplitude · weight · sin(2π · (waveFrequency · (x + z) − waveSpeed · time))`, the phase from the instance position: `weight: 'top'` sways grass and flags by `(1 − uv.y)²` of the base uv — the top of the image, so under `flipY` the bottom of the quad sways — a shear on the quad, a bend on `gridBase()` — along x by default, `weight: 'uniform'` moves the whole sprite, the glyphs of a sine scroller, along y by default. `waveAmplitude` in units of the mesh, `waveFrequency` in waves per unit, `waveSpeed` in waves per second, each starting at 1; `time` is declared shared, so `AnimatedFrames` and a wave hold one. One frozen feature per option set, every one named `wave`; a second wave in a kind is refused, `a kind takes one wave — pick one weight and one axis, or write a mesh stage of your own for a second motion`; options without a weight, an unknown weight and an unknown axis are refused with a `TypeError`. `docs/sprites.md` has it under "Waves: sway and scroller", and the sine scroller of `docs/text.md` bends its glyphs with it
- add segment sprites: `SegmentEnd` gives a sprite the dynamic `segmentEnd` (`endX`, `endY`, `endZ`, `setSegmentEnd(x, y, z?)`, which keeps `z` without one; a new segment ends at the origin), and `segmentPlacement({facing, plane})` lays the quad from `instancePosition` to `segmentEnd` — the base `uv.x` says where along the segment a vertex lies, the local x after `QuadSize` the caps (`width`, half beyond each end), the local y the thickness (`height`). `facing: 'plane'` (the default) lays it in `'xy'` (the default) or `'xz'`, its thickness to the left of its direction, `facing: 'camera'` turns it about the segment to face the camera. A segment of no length draws its caps quad, one along the normal of its plane takes the plane's up, one that points at the camera turns over to the camera's up within a sine of 0.1 — nothing is NaN. One frozen feature per option set (`segmentPlacement`, `segmentPlacement+xz`, `segmentPlacement+camera`, `SegmentPlacement` the first), which swap on a live material; a facing or a plane it does not know and a plane next to `facing: 'camera'` are refused with a `TypeError`, and `defineSprite()` refuses a kind with `Rotation` or `Shear` beside it, naming the fix. `docs/sprites.md` has them under "Segments: ropes, chains, lasers"
- add `SegmentShadowPass`, the shadow of segment sprites: `ShadowPass` without `LightFacingPlacement` — `PlanarShadow` and `ShadowMask` with its material, `renderOrder` and `shadowFallsOnPlane` — so each segment is projected onto `groundPlane` as it lies; named `shadow` as `ShadowPass` is, a kind takes one or the other. It is also the shadow of decals. `ShadowPass` and `BillboardReflectionPass` refuse a kind of segment sprites, whose caps quad at the start they would draw instead of the segment: `LightFacingPlacement` names `SegmentShadowPass`, `MirroredBillboardPlacement` names `ReflectionPass`, which mirrors a segment in a plane as it lies
- add `RepeatingTextureColor`, a color source for segment sprites that repeats the frame along the segment with its texels kept square — `(length / thickness) / aspect` times, the length that of the segment and its caps, the aspect the frame's as drawn, so a 64 × 16 frame on a segment 8 long and 1 thick repeats twice — and holds it at its edges across (`wrap: ['repeat', 'clamp']`), half a texel inside the frame, a trimmed frame stretched. Worked out per fragment through the math of `sampleAtlasFrame()`, now one internal helper for both, with explicit gradients unless both filters of the `colorMap` are `NearestFilter`, so a mipmapped frame repeats without a seam. It declares `colorMap` and requires `InstancePosition`, `SegmentEnd` and `QuadSize`; it takes the place of `TextureColor`. Under `Flip` a segment draws the mirror image of the unflipped one, its repeat counted from the end; `Anchor` says where across the thickness a segment runs and how its caps split
- add `DynamicAtlas`, an atlas packed at run time: `add(name, source, {width, height}?)` draws a frame by a callback `(context, width, height)` — clipped to the frame, moved to its top left — or from an `ImageBitmap`, an image element, a canvas or an `OffscreenCanvas` (`DynamicAtlasSource`) onto the shelves of a canvas, and answers the frame of an ordinary `TextureAtlas` (untrimmed, `data` the rectangle as `{frame: {x, y, w, h}}`), so `setFrame()`, `AtlasFrameTable` and `sampleAtlasFrame()` read it unchanged. `padding` (default 1) and `extrude` (default 0) keep linear filtering inside a frame; `redraw()` draws a frame anew in place, `remove()` clears it and frees its name and its cell, which the next frame that fits takes — the frame keeps its id, `atlas.get(id)` still answers it and shows what is packed into the cell later, and it leaves the random draws of the atlas (`randomFrame()` and its siblings) and a table of every frame (`frameTable(atlas)`, `atlasFrameTable(atlas)`), whose later frames move up one —, `clear()` starts a new atlas. A frame that does not fit throws naming the size of the atlas and the frames it holds — the atlas never grows. The `CanvasTexture` is read with `flipY = false`, in sRGB, with straight alpha and without mipmaps, `filter: 'nearest'` or `'linear'` (the default); every change marks it for upload until `upload(renderer)`, called once per frame before the render, is called for the first time; from then on a change waits for the next call, which copies the changed cells alone into the texture from a staging texture through `renderer.copyTextureToTexture()`, and marks the whole texture where they cover half the atlas or more. The canvas is an `OffscreenCanvas`, a canvas element, or one handed in, which stays the caller's; `dispose()` releases the texture, a canvas of its own and the staging canvas and texture. `docs/sprites.md` has it under "Atlases built at run time"
- add the module `text/` and `BitmapFont`: `BitmapFont.parse(source, {parentCoords}?)` reads a font in the AngelCode BMFont format — the text format, XML (by a tokenizer of its own, no `DOMParser`) or the JSON of `msdf-bmfont-xml`, `bmfont2json` and `load-bmfont`, as an object or a string — and answers `[font, atlas]`: the font with `lineHeight`, `base`, `size` (the amount of `info.size`, which BMFont writes negative for "match char height"), `face`, `page` (the image file, relative to the font file), `glyph(char)` and `kerning(first, second)`, and a `TextureAtlas` with one untrimmed frame per char, named by the char. Font data that is no object, a font of more than one page, a glyph beyond the page, two chars of one id, a missing `common` block, values that are no numbers, a `lineHeight` that is not above 0, a char id that is no whole number from 0 to 0x10FFFF and a kerning pair whose chars are no code points are refused naming the char or the field; `kerning()` answers 0 for a number that is no code point. A numeric entity of the XML that is no code point stays as it is written; the binary format is refused naming the export. `docs/text.md` is the guide
- add `writeText(sprites, font, text, options?)` and `layoutText(font, text, options?)` to `text/`: the text is laid out in the x/y plane of the mesh, y up, `(x, y)` the top of the first line, every line aligned on its own (`align: 'left' | 'center' | 'right'`), with the glyph offsets, kerning pairs, `letterSpacing`, `lineHeight` (above 0) and `scale`, line ends at `\n`, U+2028 and U+2029, and a greedy word wrap at `maxWidth` that breaks at a breakable space (the tab and every space of Zs but the no-break ones), after U+200B and before an ideograph or a kana (one the font lacks and no `fallback` draws leaves no place to break). A tab is set as a space; control and format chars are dropped and never drawn as the `fallback`; the breakable spaces at the end of a line hang out of its width and its alignment; a char the font lacks is skipped or drawn as `fallback`. `writeText()` creates one sprite per visible glyph in the `FeatureSprites` handed in — any kind with `InstancePosition`, `QuadSize` and `AtlasFrame` — writes its frame, size and position (by the extents of the base, so `baseArgs` count), and answers the sprites in reading order for the caller to free. A kind lacking a feature is refused naming it; a pool that runs full is refused and an error of `createSprite()` goes on, both after every sprite created for the text is freed again. `layoutText()` answers the boxes, the line count and the size without writing anything. `docs/text.md` has the rules
- add `rewriteText(sprites, glyphs, font, text, options?)` to `text/`: writes another text into the sprites `writeText()` or `rewriteText()` answered — reuses the glyphs in reading order, frees the ones left over from the last backwards, creates only the ones missing, marks the slots of the reused glyphs for upload, and rewrites `glyphs` in place. A reused glyph keeps its tint and rotation; a glyph of other sprites is refused naming its index, and on a pool that runs full the glyphs keep the text they had
- add `FrameTable` and `frameTable(atlas, selection?)`: the frames of an atlas — a list of names, a `RegExp` in the order of the json, or every frame by id, the selection of `AtlasFrameTable` — baked by `bakeDataTexture({maxTextureSize, renderer}?)` into a float `DataTexture`, the `frameTable` of `tableFrame()`: a header texel `[frameCount, 0, 0, 0]`, then three texels a frame — tex coords, measures and diagonal flip, trim margins — row by row, so a table holds up to 5 592 405 frames — 2^24 texels, a bound that keeps the frame index the shader reads as a float exact; more are refused — and not the 341 of `AtlasFrameTable`. `indexOf(name)` answers the index of a frame. Each bake is a new texture the caller owns
- add `tableFrame(options?)` and `TableFrame`, a frame feature that stores one number per sprite, `frameIndex` (static), and reads the frame — tex coords, diagonal flip, trim margins — out of the texture `frameTable` a `FrameTable` bakes; an index outside the table shows its first or last frame, and until the table has an image the sprite shows the whole color map. `tableFrame({views: n})` requires `Yaw` and `InstancePosition` and reads the view the camera sees the sprite from — view `k` the camera `k · 360° / n` counter-clockwise from above from the sprite's front, `round((atan2(toCamera.x, toCamera.z) − yaw) / (2π / n)) mod n` in the local space of the mesh — out of the block of the frame `frameIndex`, entry `floor(frameIndex + 0.5) · n + view` — a half rounds up on WebGPU and WebGL 2 alike — (straight above or below the sprite view 0, whatever the yaw); `frameIndex` counts frames as it does without views, and a `frameIndex` past the last frame shows the matching view of the last: the 8-direction sprites of a boomer shooter, the lookbook's `stalker` as its json lists it. One frozen feature per option set. `docs/sprites.md` has it under "Frames out of a table"
- add `nearestTextures` to the fields of a feature: the textures, its own or another feature's, it reads texel for texel. The sprites say once on the console, per mesh and texture, when one is set with an image and filtered with anything but `NearestFilter`, naming the filters, the feature and the fix; a texture whose image a loader fills in later is judged when `touchTexture()` re-reads it. `defineFeature()` refuses a value that is no list of names. Add `ColorOrder.Palette` (50), the band before `Tint` where `PaletteSwap` swaps the colours of the color source
- add `paletteSwap(options?)` and `PaletteSwap`, a color stage in `ColorOrder.Palette` that draws every sprite in a row of the texture `palette` — row 0 the source colours, every row below a replacement set: the stage compares the colour of the color source with the first `colors` entries of row 0 (16 by default, 1 to 64), unrolled and branch-free, within `1/512` per channel, and draws it with that entry of the static `paletteRow`, rounded to the nearest row, a half up, its alpha kept; a colour no entry holds stays. The uniforms `paletteCycle` `(first, count)` and `paletteShift` cycle a range of entries by whole steps, the colour cycling of Deluxe Paint. It names the `colorMap` in `nearestTextures`. The lookbook's `goblin-palette.png` and `chrome-32-palette.png` draw texel for texel, held to it by a browser test. `docs/sprites.md` has it under "Palette swap and colour cycling"
- add `VertexObjectPool#sortBy(key, {descending})` and `#sortByKeys(keys, {descending})`, the draw order of a pool: `key` is the name of a value property — an attribute of one value or a component property, read straight from the buffer — or a key function `(vo) => number` (`VOSortKey`), `keys[i]` the key of slot `i`. Stable, ascending unless `descending`, `NaN` last either way. Every buffer moves as whole vertex objects and every handle keeps its identity and its values, its index following its slot; the slots from the first to the last that moved are marked for upload in every buffer, static ones included, and a sort that moves nothing answers `false` and marks nothing. A name that is no value property is refused with the list of the ones there are, a key function that creates or frees vertex objects and a key array shorter than `usedCount` as well, before anything moves; a disposed pool answers `false`. The first sort allocates the scratch of the pool, every later one nothing. `src/vertex-objects/README.md` has it under "Sorting a pool"
- add `FeatureSprites#sortBy(key, {descending})` and `FeatureSprites#sortByViewDepth(camera)`, the draw order of the sprites: `sortBy()` takes the name of a number property of the handle (`SpriteSortKeyName<Api>` — `'y'`, `'z'`, `'rotation'` …) or a function of the sprite, `sortByViewDepth()` sorts back to front by the view-space depth of `instancePosition` through the world matrices of the mesh and the camera, which it refreshes, and refuses a kind without `instancePosition`, naming the fix. The passes draw the geometry of the sprites and follow the order. Both answer whether a sprite moved, `false` once disposed, and allocate nothing once their scratch is there. `docs/sprites.md` has it under "Draw order: sorting the sprites", with the upload price: a mesh sorted every frame whose order changes uploads every attribute, the static ones included
- add `VertexObjectPool#adoptVOs(source)`: a pool takes the vertex objects of another one over — every buffer copied whole and marked for upload, `usedCount`, and every handle, which keeps its identity, its values and its slot and writes the new buffer from then on; the source is left empty with its data, so its `dispose()` unlinks nothing. The way to grow a pool behind a geometry, which `resize()` refuses: a new geometry on a pool of the larger capacity and the same descriptor. A disposed pool on either side, the pool itself, a source on another descriptor, a pool with objects in use and one smaller than the source are refused, each naming the fix. `src/vertex-objects/README.md` has it under "Growing a pool"
- add `grow: true` to `FeatureSprites`: a full pool grows instead of refusing — the `createSprite()` that finds every slot in use builds a geometry of twice the capacity (at least 1) on the same descriptor and base, moves every sprite over with `adoptVOs()`, handles, values and order included, points the mesh and every pass mesh at it, disposes the old geometry and answers a sprite of the new pool. Materials, textures, uniforms and bindings stay as they are. The first growth of a mesh says so once through `console.info`, naming the capacity to start with, and the warning of a full pool does not come under `grow`. `geometry` and `spritePool` are new objects after a growth. `grow: true` next to a `geometry` handed in and a `grow` that is no boolean are refused with a `TypeError`, a growth of a geometry with pools attached throws, each naming the fix. `docs/sprites.md` has it under "FeatureSprites"
- add `SpritePicker`, GPU picking of the sprites: `await new SpritePicker(renderer).pick(camera, pointer, [sprites, …])` draws the listed `FeatureSprites` into the one pixel under `pointer` (normalized device coordinates, snapped to the pixel centre of the drawing buffer) and answers `{sprites, sprite, index}` (`SpritePick`, typed over the kinds listed by `SpritePickOf`) or `undefined`. Every sprite draws through its own graph and its own alpha test — pixel-perfect, a transparent texel picks what lies behind —, then writes `instanceIndex + 1` and the place of its mesh as the material's `outputNode`, after every colour stage; the nearest sprite wins by the depth test, passes are not drawn. The slot resolves to the handle as it stood at the draw, so a sort or a growth before the read back changes nothing and a sprite freed since answers `undefined`. A 1 × 1 float target (three's WebGL 2 backend reads no integer target back), the renderer's state restored, a pick material per mesh on the mesh's resources that follows a swapped placement and goes with the mesh; `dispose()` releases them and rejects the picks in flight. A mesh of more than 2^24 sprites, whose slots the float target cannot name, is refused with a `RangeError` before the draw. A mesh whose material is not visible is left out; the pointer and the list are taken as they are at the call; the camera keeps its depth convention, and under a reversed depth buffer the pick turns its projection over itself; the pick mesh and its material go with the geometry a growth disposes and are built anew on the next pick; the handles are copied at the draw without `getVO()`, so a sprite without a handle (`createFromAttributes()`) gets one only when the pick hits it. `docs/sprites.md` has it under "Picking: which sprite is under the pointer"
- add `FeatureSpritesOf<K>` and `SpriteKindApiOf<K>`, the types from a kind to its mesh and to its api: `FeatureSpritesOf<typeof Kind>` is the `FeatureSprites` of the kind — the type of a field or a parameter that holds one — and `SpriteKindApiOf<typeof Kind>` the intersection of its feature apis, the type argument of `FeatureSprites`, `FeatureSpritesGeometry` and `FeatureSpritesMaterial`; `SpriteOf<typeof Kind>` is that api with the `VO`. Both answer `never` for a type that is no kind
- add `Display#maxPixelRatio` and the option `maxPixelRatio`, the upper bound of `Display#pixelRatio`: above 0 the display draws at `min(devicePixelRatio, maxPixelRatio)` and the browser scales the canvas up, so a phone with a ratio of 3 and a bound of 1.5 shades a quarter of the pixels — in the drawing buffer and in every target that follows its size, the passes and the bloom of a `RenderPipeline` included. `Display.DefaultMaxPixelRatio` (`2`) is the bound of a display created without one, `0` or anything else but a positive finite number is no bound, and a bound does not apply while `pixelZoom` is above 0; a change takes effect with the next measurement and emits `OnDisplayResize`. A `resolutionScale` above 1 draws beyond the bound, and `maxPixels` bounds that as well
- add `Display#devicePixelZoom`, the whole device pixels a pixel of the drawing buffer takes on the screen while `pixelZoom` is above 0, and `0` without a zoom
- add `Display#maxPixels` and the option `maxPixels`, a budget of pixels for the drawing buffer: above 0 the display draws at a pixel ratio of at most `sqrt(maxPixels / (width × height))`, rounded down to an eighth and below 1 where it has to be, so a 4K screen and a phone stay within the same budget, which `maxPixelRatio` alone does not hold for the 4K screen at a ratio of 1. Under a `pixelZoom` the budget raises `devicePixelZoom` to the smallest whole zoom that keeps the buffer within it. `0` (the default) or anything but a positive finite number is no budget; a change takes effect with the next measurement and emits `OnDisplayResize`. The budget holds after `resolutionScale` as well: a 4K screen on a budget of 3 million stays at a ratio of 0.5 at a scale of 2
- add `Display#resolutionScale`, a factor on the pixel ratio, `1` by default: below 1 the display draws fewer pixels than its bounds allow, the ratio rounded down to an eighth; it does not apply under a `pixelZoom`, and a change takes effect with the next measurement and emits `OnDisplayResize`. Above 1 it is supersampling, beyond `maxPixelRatio` and within `maxPixels`
- add `AdaptiveResolution` and the option `adaptiveResolution` of `Display` (`true` or `{targetFps, minScale, maxScale}`): a controller that holds 60 frames per second — or a lower `maxFps` — by `Display#resolutionScale`, in steps of an eighth between 0.5 and 1 by default. It reads the GPU time of a frame through the timestamp queries of three.js, for which a display that builds its renderer asks for `trackTimestamp: true`, and predicts a step up from the pixel ratio the display would draw at that step; a step that leaves the ratio as it is is skipped, and a step up that does not hold makes the next one wait twice as long. Where the renderer measures no GPU time it reads the pace of the animation frames of the page, so a frame `maxFps` holds back is not late, and where a descent to `minScale` brings frames of a steady pace no sooner — a `requestAnimationFrame` held to 30 Hz — it goes back and measures against the pace the page reaches. It lets 30 frames pass after every resize, start and restart, holds still under a `pixelZoom`, drops a GPU measurement still in flight when it is disabled, and gives the display the scale it had at the last takeover back with `dispose()` or `enabled = false` — `1` where that was no positive finite number, which it takes over as `1`. `Display#adaptiveResolution` is the controller that holds the display — the one the option built, or one of `new AdaptiveResolution(display)` —, and `undefined` once that one or the display is disposed; a display carries one controller at a time, and the constructor throws on a display another one holds, enabled or not, and on a disposed display. `AdaptiveResolution#isDisposed` says whether the controller has let go; after that `method` and `gpuTime` answer `undefined`, and `scale` keeps the step it set last. A `maxScale` above 1 lets it draw beyond `maxPixelRatio`, within `maxPixels`. A renderer the display built with `trackTimestamp: true` measures timestamps for its whole life, also while the controller holds still, is disabled or disposed; `trackTimestamp: false` beside the option builds it without them and leaves the controller the pace of the frames
- add the option `pointerTarget` of `PanControl2D`, the `EventTarget` the `pointerdown` that starts a pan is listened for on — `document` by default. Name the canvas, or an element around it, and a press elsewhere on the page starts no pan; `pointermove`, `pointerup` and `pointercancel` stay on `document`, so a drag that leaves the element goes on until it is let go
- add `TextureStore#acquireAsync(id, type, {signal}?)` and the type `TextureStoreLease`: it resolves as `getAsync()` does, with `{value, release()}`, and holds the resource the value came from — `clearUnused()` and `parse({evictMissing: true})` leave it standing — until `release()`, which gives the hold back once however often it is called. The hold is on the resource, not on the value: a new renderer, other texture classes or another image still make it build a new texture. Its rejections are those of `getAsync()`, their messages naming `acquireAsync()`
- add `SpriteFrameContext#colorSpace(name)`: the `colorSpace` of a texture any feature of the material declares, as it is set — `undefined` while it is unset — and a tracked read, so a texture in another colour space builds the graph anew
- add `Stage2D#releasePassNodeMemory()`: releases the GPU memory of the render target of the pass node `asPassNode()` built and keeps the node, so every node and pipeline on it stays valid; three.js allocates the memory again on the next draw of the node
- add `VOSortKeyName<VOType>`: the names `VertexObjectPool#sortBy()` takes as its key
- add the guide `docs/map2d.md`: how a tile map is put together, under a camera and in a rectangle, how the defaults play together, what a change while the map runs takes, the debug view and who disposes what
- add `IMapTileFactory#contentSerial` (optional) and `TileSpritesFactory#contentSerial`: a number that moves when what the factory builds for a coordinate changes, and on which `Map2DTileRenderer` builds its tiles again
- add `ImageTextureResource`, `TileSetTextureResource` and `AtlasTextureResource`, one class per shape of `TextureResource`, each with the inputs of its shape alone — `imageUrl` on an image; `imageUrl`, `tileSetOptions` and `frameBasedAnimationsData` on a tile set; `atlasUrl`, `atlasJson`, `overrideImageUrl`, `atlasAdapter` and `frameBasedAnimationsData` on an atlas — and their union `AnyTextureResource`, which `TextureStore` hands out and `type` narrows to the class of its shape. An output a shape never builds is `undefined` in its type: `atlas`, `tileSet` and `frameBasedAnimations` of an image, `tileSet` of an atlas
- add `frameTrimMargins(data, target?)` and its type `FrameTrimMargins` to the exports: the trim margins of a frame by the rule `AtlasFrame#setFrame()`, `prepareSpriteFrame()`, `AtlasFrameTable`, `FrameTable` and `FrameBasedAnimations#bakeDataTexture()` write them with; with a `target` of its own the call allocates nothing
- add `RectangularVisibilityArea#maxVisibleTiles`, 10 000 by default, a whole number above 0 or `Infinity`: a rectangle that covers more tiles of the grid throws a `RangeError` before it builds a tile, and the next call computes again (**BREAKING** for an area of more than 10 000 tiles, which ran before). See the Migration Guide
- add `Map2DSpatialHashGrid#maxCellsPerRenderable`, 65 536 (256 × 256) by default, a whole number above 0 or `Infinity`: `add()` refuses a renderable whose `aabb` reaches into more cells with a `RangeError` and adds none of the renderables it is handed (**BREAKING** for a renderable of more than 65 536 cells, which was added before). See the Migration Guide
- add `TextureResourceErrorEvent` and `TextureStoreErrorEvent`, the payloads of the `error` events of `TextureResource` and `TextureStore` as unions over `source`
- add `TileSet.MaxTiles`, the most tiles a tile set holds: 2^20, every tile of 8 × 8 texels or more on an image of 8192 × 8192

### Changed

- upgrade the `@spearwolf/eventize` peer dependency to `^6.3.0` (was `^6.2.0`). eventize 6.3 changes types only: a helper generic over the event key forwards to the standalone `emit()` and its five siblings without a cast. See the Migration Guide
- `Map2DTileCoordsUtil#getTileCoords()` and `#computeTilesWithinCoords()` refuse a selection that is no finite area with a `RangeError` that names the call and the field — `left` and `top` take a finite number, `width` and `height` a finite number of 0 or more — and leave `target` as it was. The fields `maxDebugHelpers`, `tileBoxHelperExpand` and `frustumBoxHelperExpand` of `CameraBasedVisibilityHelpers` and `viewRectHelperHeight` of `RectangularVisibilityAreaHelpers` refuse the values the helpers cannot draw with, after `dispose()` as well
- `definePass()` — and every place that takes a pass — refuses a pass that is no object, or whose `features`, `without`, `uniformNames`, `material` or `renderOrder` it cannot read, with a `TypeError` that names the pass and the field and quotes the value (a `RangeError` for a `renderOrder` that is no finite number); `tableFrame()`, `paletteSwap()`, `axisBillboardPlacement()`, `flatPlacement()`, `segmentPlacement()` and `new FeatureSprites()` refuse options that are no object, and `new FeatureSprites()` refuses `passes` that are no list
- `SpritePicker#pick()`, `gridBase()` and `FeatureSprites#bindUniform()` quote the value they refuse, as every other refusal of the library does — a three.js object by its `type`: `SpritePicker#pick(): the camera is no three.js Camera, got Mesh`
- `new FeatureSprites()`, `new FeatureSpritesGeometry()` and `new FeatureSpritesMaterial()` refuse a kind that did not come from `defineSprite()` — a copy of one included — with a `TypeError` that names the class, before anything is built (**BREAKING**). See the Migration Guide. `new FeatureSpritesGeometry()` refuses parameters that are neither a number nor an object, `baseArgs` that are no list and an `attributeUsage` that is no object of name lists; `baseArgs: null` takes the `defaultArgs` of the base. `new FeatureSpritesMaterial()` refuses options that are no object and `resources` that are no `SpriteResources`. `new SpriteResources()` refuses `features` that are no list, a feature as `defineFeature()` refuses it, options that are no object and `textures` or `uniforms` that are no object by name. `new FeatureSprites()` refuses a `geometry` or a `material` that is no `FeatureSpritesGeometry` or `FeatureSpritesMaterial`
- the `placement` setter of `FeatureSprites` refuses a placement that cannot stand in in its own name, before a pass or the material sees it, and goes on refusing what it refuses otherwise once the sprites are disposed; `bindUniform()` of disposed sprites goes on refusing what is no source
- `ShadowMask` and `Darken` run in `ColorOrder.Pass` (were `ColorOrder.Mask` and `ColorOrder.Fade`): a `Flash` no longer turns the shadow of `ShadowPass` into the flash color, and the reflection of `ReflectionPass` and `BillboardReflectionPass` flashes darkened
- `FrameBasedAnimations#bakeDataTexture()` writes a second header texel behind the frames of each animation, `[playback, hasDurations, cycleDuration, -2]` — the `-2` marks it, since no texel of a header or a frame lying within its image goes below `-1` (the `v` of a frame flipped vertically as high as its image), and the end time of a frame of an animation with `durations` into the fourth component of its second texel, `[width, height, flipDiagonal, endTime]`; an animation with durations gives every frame of the bake a second texel. The first header texel keeps its layout and the frames of the first animation still begin at texel `n`, but the frames of every later animation begin one texel later per animation before them: a reader of its own that follows `firstFrameTexel` of the header reads them right, one that counted the texels itself has to follow it
- `AnimatedFrames` plays the playback and the per-frame durations of the animsMap: `'once'` clamps the frame count and holds the last frame (the first before the start), `'pingpong'` runs a triangle wave over a turn of `2 · frameCount − 2` frames, and an animation with durations finds its frame by a binary search of 13 lookups over the end times of its frames. An animsMap without second header texels — one built by hand in the layout before — plays every animation as a loop, as it did. `animOffset = -now` starts an animation now; `docs/sprites.md` has the rules under "Animated frames"
- `textureSize(name)` of a stage context reads the size of a texture any feature of the material declares, not only one of its own — `(0, 0)` while a texture of another feature is unset, and the stage does not wait for it; a name no feature declares is refused, naming it. For a set texture without `needsImage` it is the size of the texture the shader binds, read on the gpu (three's `textureSize()`), so it follows an image that a loader fills in after `setTexture()`; a texture with `needsImage` keeps the uniform of `SpriteResources`
- `SpriteShaderContext` holds `uv`, the uv the color source samples at: code that calls a stage with a context of its own adds it (`attribute('uv')` without uv stages)
- `SpriteFrameContext`, and with it `SpriteShaderContext`, holds `colorSpace(name)`: code that calls a stage with a context of its own adds it (`() => undefined` without textures)
- `AnimatedFrames` declares its `time` shared, `{value: 0, shared: true}`: a feature of one's own that reads it — the guide's `Bob` — declares `time` shared as well and no longer needs `requires: ['animatedFrames']`. A feature that declares a plain `time` next to `AnimatedFrames` is still refused, now with the fix
- the refusal of two features that declare one uniform names the fix — rename one, or declare it shared in both — and the refusal of a malformed start value reads `a uniform takes a finite number, 2 to 4 finite numbers, or {value, shared}`
- `defineSprite()` opens a usage word named after an attribute to the other features of a kind when the feature of that attribute declares the word: each adds attributes of its own to it, in the order of the feature list (`NineSlice` adds `sliceInsets` to `texCoords` of `AtlasFrame`). A word named after the attribute of a feature that does not declare it, and a word that is no attribute declared twice, are still refused
- `defineSprite()` asks the `checkKind` of the first of two features of one name before it refuses the pair as `two features are named "x"`, so that the forms of one factory — `wave()` — say why a kind takes one of them; a check that passes leaves the plain refusal
- perf `StageRenderer` leaves its own clear of the target a pipeline writes to — in Mode C and in the composed modes — to the draw of the pipeline where `renderer.autoClear` covers every buffer of that clear with `autoClearColor`, `autoClearDepth` and `autoClearStencil`, the defaults of three.js: three.js clears the target itself before that draw, and the quad of the pipeline covers every pixel without blending, so the target ends up the same. On the canvas the clear cost a full-screen draw of its own, since three.js clears through its frame buffer target and copies that onto the canvas — about a fifth of the GPU time of a frame with a bloom at full resolution
- `Display#pixelZoom` draws every pixel of the drawing buffer a whole number of device pixels large: the zoom times the `devicePixelRatio`, rounded down, at least 1, so that a zoom of 2 on a screen of a ratio of 2.625 draws every pixel 5 device pixels wide. `width` and `height` count the whole pixels of the buffer that fit into the size source, the canvas takes just their size, up to one pixel of the buffer short of the source on its right and bottom edge, and `Display.MaxResolution` bounds the zoomed buffer itself rather than the CSS size. Rounded down, a pixel is never larger than the zoom asks for, so `Math.min(cssWidth / 400, cssHeight / 240)` is the largest whole zoom at which 400 × 240 pixels fit. A canvas that is its own size source keeps the size it had without the zoom through every change of the zoom, and a zoom that is not a positive finite number counts as 0
- perf `Display` draws at most at 2 device pixels per CSS pixel unless told otherwise — `Display.DefaultMaxPixelRatio` — where it drew at the full `devicePixelRatio` before: a phone with a ratio of 3 shades less than half of the pixels of every frame, a screen of a ratio of 2 or below draws as before
- perf `Display` builds its renderer with `antialias: false`, where it asked for four samples per pixel before: a `RenderPipeline` takes that sample count for its scene pass, which then rendered four samples into half floats and resolved them before every pass after it. Pixel art, sprites cut out by the alpha test and textured quads gain nothing from multisampling; a scene of geometry edges asks for it with `antialias: true`
- `PanControl2D` starts no pan with a press on an `input`, `textarea`, `select`, `button` or an element with `contenteditable`, nor on an element within one of them up to the `pointerTarget` — read through `composedPath()`, in an open shadow root as well: a range slider, a text selection or a button of an HTML interface over the canvas works as it does without the control
- perf `CameraBasedVisibility` tests a tile with a box that reaches no further above and below the map plane than the view frustum: under a camera at a height of 5, tilted by 45° with a `far` of 20, the default `depth` of 100 on tiles of 1 takes 936 tiles as visible — about 500 of them meet the frustum — and a recomputation of that view takes some 0.3 ms. `TileBox#frustumBox`, and the boxes `CameraBasedVisibilityHelpers` draws for it, are cut the same way; `TileBox#box` keeps the full `depth`
- perf `CameraBasedVisibility` allocates nothing in a recomputation under a tilted camera once a frame loop has settled, however many rows its view spans, and neither does `Map2D#update()` under a standing or a moving camera; `src/map2d/hot-path-allocations.spec.ts` holds both to it
- a `TextureStore` without a renderer loads its images and builds `imageCoords`, `atlas`, `tileSet` and `frameBasedAnimations`; only `texture` waits until `store.renderer` is set. This holds for the store `TextureStore.loadAsync()` hands out, and for a `TextureResource` on its own without a `textureFactory`, which takes back a texture built from another image than the one it loads now
- a later `TextureStore#loadAsync()` on the same store cuts short one whose fetch is still under way: that fetch is aborted, nothing of it is parsed, no `error` event goes out, and its promise rejects with an `AbortError`, so the catalogs are parsed in the order of the calls. A load whose parse has begun is done and stays so, and so is a load whose fetch, status or body has failed once its `error` event goes out: a `loadAsync()` that a listener of that event starts does not take its place, and its promise rejects with the failure
- `TextureStore#getAsync()` rejects for a subtype its resource never builds, naming the id, the type and the subtype: an `image` resource builds `imageCoords` and `texture` alone, an `atlas` resource no `tileSet`, and a resource without `frameBasedAnimationsData` whose atlas adapter reads no animations out of its json no `frameBasedAnimations`. `TextureStore#on()` for a subtype the type of its resource never builds says so once on the console
- a `TextureResource` of a `TextureStore` that is disposed directly leaves the store: the next `parse()` naming its id builds a new resource, `on()` follows that one, and a `getAsync()` waiting on the disposed one rejects, naming the id
- `VertexObjectPool#sortBy()` takes as a name only a number property of `VOType` (`VOSortKeyName<VOType>`), and any string on a pool without a vertex object type (**BREAKING** for TypeScript). See the Migration Guide
- `Dependencies#value()` answers `Shape[K] | null | undefined`: `null` after an `update()` that wrote `null` (**BREAKING** for TypeScript). See the Migration Guide
- `VertexObjectPool#adoptVOs()` hands the `onCreateVO` hook of the source to a pool without a hook of its own; the source keeps its hook
- `StageRenderer#add()` refuses a stage without `asPassNode()` — a `ClearStage`, say — under a composing pipeline (`buildOutputNode` over a pipeline, or a `RootRenderPipeline`) with a `TypeError` that names the stage, before the stage gets the size, joins `stages` or is announced; the `pipeline` and the `buildOutputNode` setter refuse a pipeline or a builder that would compose such a stage among the `stages` and keep the value they had (**BREAKING**). See the Migration Guide
- `StageRenderTargetPool#acquire()` resizes the oldest free target of the type and the samples asked for when no free target has the size, and releases the other free targets; the `texture()` node of Mode C and the pipeline on it stay across a change of the pixel ratio
- the TSDoc of `dispose()` of `StageRenderer`, `Stage2D` and `Canvas2DStage` and of `StageRenderer#add()`, `remove()` and `parent` names what reaches the caller — one error unchanged, several as an `AggregateError` — and leaves the order of the errors open
- the TSDoc and the sprites guide say that `setTexture()` with the texture that is set does nothing, and that a change of its filters, `colorSpace`, `type` or `format` needs `touchTexture()` to give the graphs the new kind of the texture
- `CameraBasedVisibility` hands out what it computes for reading only: `TileBox` with `readonly` fields, `visibles` and `pointsOnPlane` as `readonly` arrays, `planeWorld`, `planeOrigin`, `planeCoords2D` and `matrixWorld` as `readonly`, `pointOnPlane` as a getter, and `CameraBasedVisibility.Plane` a new copy on every access (**BREAKING**). An `x` or `y` of a slot written by hand leaves the slot behind in the slot table, and an assigned `planeWorld` cuts the helpers off from the plane the class writes. See the Migration Guide
- the setter `Map2D#visibilitor` takes `undefined`, which takes the visibilitor away; the next `update()` empties every tile renderer
- `RepeatingTilesProvider#tileIds` keeps and hands out a frozen copy of the pattern, typed `readonly (readonly number[])[]` (**BREAKING**). See the Migration Guide
- `Map2DTileStreamer#tiles` is read-only, typed `readonly IMap2DTileCoords[]`: the streamer alone writes the list it hands its visibilitor as `previousTiles` (**BREAKING**). See the Migration Guide
- `InputControlBase` tells its listeners apart as the DOM does, by host, event and callback: a second `addEventListener()` with another `passive` replaces the listener, and `removeEventListener()` takes no `passive` (**BREAKING** for a control of one's own). See the Migration Guide
- `TexturePackerJson.parse()` takes the type of the frame entries as a type parameter: the `target` it fills and the atlas it answers carry that type — `TextureAtlas<TexturePackerFrameData>` for a TexturePacker json, `TextureAtlas<AsepriteFrameData>` for the frames `AsepriteJson.parse()` hands it
- `new TileSet()` throws a `RangeError` for a `tileCount` that does not fit into the `baseCoords` with its `margin`, `padding` and `spacing`, naming how many tiles fit, and leaves the atlas handed in as it was; a `TextureResource` reports it as an `error` with `source: 'texture'` (**BREAKING**). See the Migration Guide
- every error message and warning of the library starts with its subject, unbracketed: the messages of `TextureStore`, `TextureResource`, `TileSet`, `CameraBasedVisibility`, `RectangularVisibilityArea`, `Map2DSpatialHashGrid`, `Map2DTileStreamer`, `Map2DTileCoordsUtil`, `PanControl2D` and `Display` read `Subject: …`, and those of `new Display()`, `StageRenderer#renderTo()`, `ProjectionPlane`, `RootRenderPipeline.buildOutputNode()`, `createBloomOutputNodeBuilder` and `VertexObjectPool#resize()` carry their subject in front. A log filter or a test on `[TextureStore]` matches on `TextureStore:`
- `TextureResource` is the abstract base of `ImageTextureResource`, `TileSetTextureResource` and `AtlasTextureResource`: the inputs of a shape stand on its class alone, `imageUrl` of an atlas is read-only, `TextureResource.fromImage()`, `fromTileSet()` and `fromAtlas()` answer the class of the shape, `activate()` and `load()` answer `this`, and `TextureStore#whenResource()` and `onResource()` hand out `AnyTextureResource` (**BREAKING** for TypeScript). See the Migration Guide
- `new TextureResource(id, type)` throws a `TypeError` that names the three classes; `new ImageTextureResource(id)`, `new TileSetTextureResource(id)` and `new AtlasTextureResource(id)` build a resource (**BREAKING**). See the Migration Guide
- a write of `frameBasedAnimationsData` on an image resource throws the `TypeError` of an input of another shape in JavaScript, as `tileSetOptions` and the inputs of an atlas do; reading it answers `undefined` (**BREAKING**)
- `frameBasedAnimationsData` of a `TextureResource` is compared by content, every field in its order and a `RegExp` by `source` and `flags`: data equal to the current, such as the same catalog parsed again by `TextureStore#parse()`, keeps the `frameBasedAnimations` and announces nothing, so an `on(id, 'frameBasedAnimations')` bakes no new data texture for it
- `TextureFactory` built with a renderer asks it for the anisotropy maximum at every texture it builds and caps against the maximum the renderer names at that moment; while the renderer names none, the texture gets no anisotropic filtering
- `Chronometer#update()` on a stopped chronometer sets `deltaTime` and `rawDeltaTime` to `0`: no active phase elapses in a pause. `stop()` leaves both as they are until the next `update()` (**BREAKING**). See the Migration Guide
- `PanControl2D` works on copies of the arrays `keys` and `keyCodes` of its options: a rebinding in place (`control.keys[0] = 'ArrowUp'`) changes neither the options nor another control built from them; whoever wants to rebind several controls writes into each
- `OrthographicProjectionSpecs` and `ParallaxProjectionSpecs` take no `anchorPosition`: they build on the new type `ProjectionFitSpecs`, the arms of `FitIntoRectangleSpecs` without it, and a projection centers its view on the projection plane (**BREAKING** for TypeScript). See the Migration Guide
- a write to `StageRenderer#parent`, `attach()` and the constructor refuse a disposed `StageRenderer` and a host whose `isDisposed` is `true` with an error that names the call and the state, before the renderer leaves its holder; `IStageRendererHost` has the optional member `isDisposed`, which `Display` answers (**BREAKING**). See the Migration Guide
- `TextureStore#parse()` throws a `TypeError` for items whose type conflicts with the resource that already carries their id, as its TSDoc says; it is still `instanceof Error`
- `TextureStore#parse()` reports every field the type of an item does not read — an `imageUrl` beside an `atlasUrl`, an `atlasUrl` or an `overrideImageUrl` on a tile set, `frameBasedAnimations` on an image — in one `error` event of the item with `source: 'parse'`, and a tile set item without an `imageUrl`, which it builds all the same: `TextureStore: item "hero" builds an "atlas" resource, which reads no imageUrl — left out`. An `atlasAdapter` on an item that is no atlas is reported in the same words. The static `TextureStore.loadAsync()` rejects such a catalog (**BREAKING**). See the Migration Guide
- `TextureStore#getAsync()`, `acquireAsync()`, `get()` and `whenResource()` say why the last `parse()` refused the item of an id they give up on — `TextureStore: no resource with id "a" — its item names no tileSet, atlasUrl or imageUrl and builds no resource` — and carry the error of the `error` event of that item as their `cause`
- the `AbortError`s of `TextureStore` start with `TextureStore: ` and name the call with its arguments: `TextureStore: getAsync("a", "texture") aborted before subscription`
- the `AggregateError` that `Display#start()` throws when a listener of start and one of the pause after it both throw starts with `Display: `
- `BitmapFont` refuses a metric of `common`, a field of a char and the `amount` of a kerning pair with a `RangeError`, still `instanceof Error`; the messages of a char and of a pair read `BitmapFont: the x of the char "A" (65) must be a finite number, got NaN` and `BitmapFont: the amount of kerning pair 0 must be a finite number, got NaN`
- error messages cut a string of more than 120 UTF-16 units short after its first 120, with `…`, a key of an object the same way, always in double quotes, and show a typed array by its kind and at most eight entries, `Float32Array [1.5, NaN]`, instead of every element of it
- `TextureResource#textureClasses` stores a frozen copy of what is written, and its getter answers `readonly TextureOptionClasses[] | undefined` (**BREAKING**): an array changed and written again builds the texture with the new classes. `TextureResource.fromImage()`, `fromTileSet()`, `fromAtlas()` and `TextureFactory#getOptions()` take `readonly` arrays. See the Migration Guide
- `ChunkQuadTreeNode#findChunks()` and `#findChunksAt()` empty the `out` array before they fill it, as `Map2DSpatialHashGrid#findWithin()` and `#getTiles()` do (**BREAKING**). See the Migration Guide
- `ChunkQuadTreeNode.IntersectDistanceFactor` and `BeforeAfterDeltaFactor` are `static readonly`, and `originX`, `originY`, `isLeaf`, `chunks` (`readonly ChunkType[]`) and `nodes` (`Readonly<IChunkQuadTreeChildNodes>`) of a node are read-only (**BREAKING**). See the Migration Guide
- `RepeatingTilesProvider#getTileIdAt()` and `#getTileIdsWithin()` throw a `RangeError` naming the call for a coordinate that is no whole number and for a width or a height that is no whole number of 0 or more, before a cell of the target is written; the `RangeError` of `getTileIdsWithin()` for a `target` shorter than `width × height` names the call as well
- `Map2D` and `Map2DTileStreamer` throw a `RangeError` for an `xOffset`, a `yOffset`, a `centerX` or a `centerY` that is no finite number, in the setters and the constructor of the streamer; a refused value leaves the one before and clears no tile. The setters of `Map2D` name `Map2D` in the message, for `tileWidth` and `tileHeight` as well. The constructors of `Map2DTileCoordsUtil` and `Map2DSpatialHashGrid` refuse an `xOffset` or a `yOffset` that is no finite number with a `RangeError`, and so do the setters `xOffset` and `yOffset` of `Map2DTileCoordsUtil`, which leave the offset as it was. `xOffset` and `yOffset` of `Map2DTileCoordsUtil` are accessors, as `tileWidth` and `tileHeight` are: a spread, `Object.keys()` or a comparison field by field of an instance lists none of the four, and `copy()` and `equals()` take only an instance of the class this copy of the library defines — one of another copy throws a `TypeError`
- `computeVisibleTiles()` of `CameraBasedVisibility` and of `RectangularVisibilityArea` throws a `RangeError` for a `centerPoint` that is not two finite numbers, before anything changes; `Map2DTileStreamer` checks its center before it hands it on
- `TileBox` names the packed key of its tile coordinate `packedKey` and types every field as present: `coords`, `box`, `frustumBox`, `centerWorld`, `distanceToCamera` and `primary` carry a value on every tile of `CameraBasedVisibility#visibles`, and `map2dTile` is `IMap2DTileCoords | undefined` (**BREAKING**). See the Migration Guide
- `DataIdsChunk2D` holds neither its params object nor, once the first read has decoded it, its base64 string; `protected data` is gone, and `prepareData()` takes the string as its argument (**BREAKING** for a subclass). See the Migration Guide
- perf `Map2DSpatialHashGrid#findWithin()` and `#getTiles()` over more cells than the grid holds walk the cells it holds instead of the cells of the query
- perf `base64toUint32Arr()` lays the array over the decoded bytes without a copy when the byte order asked for is the one of the host
- `defineFeature()` checks every field of a feature for its type — `attributes`, `usageAliases`, `methods`, `initialize`, `uniforms`, `textures`, `frame`, `placement`, `colorSource`, the `transform` of every stage, `requires` — with a `TypeError` naming the feature and the field and quoting the value (**BREAKING**). See the Migration Guide
- `defineSprite()`, `definePass()` and the `placement` of `FeatureSprites` and `FeatureSpritesMaterial` check a feature that never passed through `defineFeature()` the same way, in their own name, and `defineSprite()` refuses options that are no object, a base that is none and features that are no list (**BREAKING**). See the Migration Guide
- `defineFeature()`, `QuadBase`, `gridBase()` and `defineSprite()` freeze what they answer all the way down — a write into the attributes, methods, uniforms, textures or stages of a feature, or into the description of a base or a kind, throws a `TypeError` (**BREAKING**). The description of a kind is a copy of its own; the features handed to `defineSprite()` and the base stay as their authors left them. See the Migration Guide
- `tableFrame()` takes `views` from 2 to 64 (**BREAKING**). See the Migration Guide
- `new TileSet()` works out how many tiles fit and refuses more than `TileSet.MaxTiles` of them without a `tileCount`, and a `tileCount` above it, with a `RangeError` before it lays a tile (**BREAKING**). See the Migration Guide
- `FrameBasedAnimations#add()` refuses timing that gives more than one of `duration`, `frameRate` and `durations` with an error that names the animation and the fields; a `TextureResource` skips such an entry of its animation data and reports it with `source: 'frameBasedAnimations'` (**BREAKING** for JavaScript and catalog json). See the Migration Guide
- `FrameBasedAnimations.MaxTextureSize` is `static readonly`: a bake takes a limit of its own through `maxTextureSize` or `renderer` (**BREAKING** for TypeScript). See the Migration Guide
- `FrameLoop#setFps()` and `new FrameLoop()` throw a `RangeError` for a `maxFps` that is no finite number of 0 or more — `NaN`, an infinite value, a negative one —, and `setFps()` keeps the limit it has (**BREAKING**). A `maxFps` of `Display` that is no positive finite number gives the frame loop no limit, as `adaptiveResolution` reads it. See the Migration Guide
- `FrameLoop.OnFrame`, `FixedFrameLoop.OnTick` and `FixedFrameLoop.OnRender` are `static readonly` (**BREAKING** for TypeScript), and a `FrameLoop` subscribes, emits and unsubscribes under the event name of its module, whatever stands at the static. See the Migration Guide
- `new Canvas2DStage()` and a write to `fit` refuse a fit other than `'contain'` and `'cover'` with a `TypeError` that names the call — the constructor before anything is built, the write on a disposed stage as well, and the fit stays as it is (**BREAKING**). See the Migration Guide
- `TextureAtlas#randomFrameIds()`, `#randomFrames()` and `#randomFrameNames()` throw a `RangeError` that names the call for a `count` that is no whole number of 0 or more (**BREAKING** for a fractional `count`, `NaN` and a negative one). See the Migration Guide

### Deprecated

- deprecate `MapTuple`, `MapSubTypes` and `base64toUint32Arr`: helpers of `TextureStore` and `DataIdsChunk2D` the public surface carries without meaning to. Name a value of `getAsync()` through `TextureResourceSubTypeMap`; a subclass of `DataIdsChunk2D` decodes its ids through `super.prepareData(base64)`. They stay until a breaking release takes them out

### Removed

- remove `VertexObjectBuffer#pickUpDirtyRange()`, and `dirtyFrom` and `dirtyTo` of `AttributeBuffer` (**BREAKING**). See the Migration Guide
- remove `Stylesheets.getGlobalSheet()`, deprecated in 0.22.0 (**BREAKING**). See the Migration Guide

### Fixed

- fix `Display` on a canvas in a shadow root whose host is not in the document yet, in WebKit: the canvas lacked `touch-action: none` and every other rule of `Stylesheets` once the host went in — on Linux for good, on macOS until the first frame. The constructor measured the canvas while it was apart, and in WebKit a style or layout read in a shadow root of a host apart from the document leaves the adopted stylesheets of that root out after the host goes in. A display now leaves a canvas and a size source apart from the document unread and measures them 0 × 0, as the browser does
- a `whenReady()`, `whenResource()`, `getAsync()`, `get()`, `acquireAsync()` or `on()` of a `TextureStore` that a listener of the first `ready` of the store starts hears that `ready`, as one started after the `parse()` does: `whenReady()` resolves, `on()` follows the resource of its id from this `ready` on, and `whenResource()`, `getAsync()`, `get()` and `acquireAsync()` resolve for an item that was built and reject for an item that built no resource with the reason
- `RectangularVisibilityArea` and `CameraBasedVisibility` hand their last result back unchanged only for the `tiles` list of that result; any other `previousTiles` is held against a computation, its tiles that fall out come back in `removeTiles`, and `CameraBasedVisibility` answers `undefined` only for an empty one
- `RectangularVisibilityArea` keeps a tile of the last view for reuse only while its tile coordinate lies among the columns and rows of the new view: on a grid of tiles of 0.1, the tile set after every step of a scroll is the one a fresh area computes for the same center
- `DynamicAtlas#add()` and `redraw()` refuse an image element that is still loading — `complete` still `false` — with a `size` as well and also when its natural size is already known, and a closed `ImageBitmap` or a canvas of no size, each with a message that names the case; an image element that has loaded without a natural size, an SVG without `width` and `height`, is drawn at the `size` of `add()` and at the size of the frame by `redraw()`
- `TextureStore#loadAsync()` rejects with the failure of its fetch, its status or its body also when a listener of that `error` event aborts the signal or disposes the store
- `FeatureSprites#dispose()` releases the geometry and the material the mesh built also after the caller put another into the `geometry` or `material` slot, and leaves what the caller put there alone; `placement`, `uniforms`, `setUniform()`, `bindUniform()`, the textures and `update()` stay with the material of the sprites and its passes, whatever the slot holds; under `grow`, `createSprite()` throws for a full pool behind a geometry the caller put into the slot, which is not the mesh's to replace
- the pass meshes of `FeatureSprites` draw the geometry in the `geometry` slot and follow a geometry the caller puts there, so the mesh and every pass draw the sprites that `createSprite()`, `freeSprite()`, `sortBy()`, `sortByViewDepth()` and `spritePool` work on
- `AnimatedFrames` holds the frame of a looped and of a ping-pong animation within the animation where the modulo of the GPU lands on its edge: under a division a few ULP off the sprite shows a frame of the animation rather than a header texel of the `animsMap` read as tex coords
- `FeatureSprites` refuses a segment placement swapped in through `placement` or handed in as the option `placement` under `ShadowPass` or `BillboardReflectionPass`, with a message that names the pass to take, before any material takes it: of a segment, both would draw the quad of its caps at its start
- every refusal of the library quotes the value it refuses the same way: a string in double quotes, `NaN`, an infinity and a BigInt as themselves (`1n`), an array or a plain object by its content — `[1.5, NaN, -1]`, `{value: 1n}` — up to eight entries and three levels deep, and a function by its name. A uniform declared as `{value: 1n}` and a `wrap` of `sampleAtlasFrame()` given as a BigInt are refused with such a message. A name that may be a symbol — of a frame, of an animation — stands as `Symbol(a)`, told apart from `"a"`, and an animation name stands in double quotes; a call that a message of `TextureStore` names stands with its arguments as written, `getAsync("hero", ["atlas", "texture"])`. An accessor of a plain object or an array stands as `[Getter]`, `[Setter]` or `[Getter/Setter]` and is not called; a value that throws while it is shown stands as `[object]`, so that no message is lost to the value it quotes
- `MirrorAtPlane` and `PlanarShadow` draw nothing for a plane whose normal is `(0, 0, 0)`: every vertex of `ReflectionPass`, `BillboardReflectionPass`, `ShadowPass` and `SegmentShadowPass` goes to the origin of the mesh, and none becomes `NaN`
- `PanControl2D` refuses an option `speed`, a `pixelsPerSecond` and a value of `speedNorth`, `speedEast`, `speedSouth` or `speedWest` that is no finite number with a `RangeError` that names it, and keeps the value it holds — a `NaN` there would turn `panView` into `NaN` for good
- `RepeatingTilesProvider` refuses, through its constructor and `tileIds`, a pattern with a tile id that is no whole number from 0 to 4294967295 with a `RangeError` that names row, column and value, and keeps its pattern: `getTileIdAt()` and `getTileIdsWithin()` answer the same id for every cell
- `TexturePackerJson.parse()` refuses a frame of the "JSON Array" format whose `filename` is no string, naming its index, before the first frame goes into the atlas
- `TexturePackerJson.parse()` refuses a json that is no object and `frames` that are neither an object nor a list with a `TypeError`, naming the json or the frames, before the first frame goes into the atlas
- `TexturePackerJson.parse()` refuses a frame that is no object or has no `frame` with a `TypeError`, an `x`, `y`, `w` or `h` of `frame` that is no finite number of 0 or more with a `RangeError`, and — without `parentCoords` — a `meta.size` that is missing (`TypeError`) or has no area above 0 (`RangeError`), each naming the frame or the field, before the first frame goes into the atlas: a refused json leaves the `target` as it was
- `frameTrimMargins()` — and with it `AtlasFrame#setFrame()`, `prepareSpriteFrame()`, `AtlasFrameTable`, `FrameTable` and the animations of `FrameBasedAnimations` — gives four zeros to a frame whose `spriteSourceSize` does not lie within its `sourceSize`: the margins of a trimmed area of no width or height, or of one reaching outside the sprite, would put Infinity or NaN into the lookup of the shader
- an `AtlasTextureResource` whose fetched json names no image takes `imageUrl`, `imageCoords`, `texture` (released), `atlas`, `frameBasedAnimations` and `atlasJson` back when its `overrideImageUrl` is cleared, and reports it as an `error` with `source: 'atlas'`, as a json without an image that never had an override does
- a `TextureResource` on its own lets go of the `TextureFactory` it built for its `renderer` once `renderer` is cleared, and holds the renderer no more; a factory written from outside stays, and the texture stays while the image stays the same
- `NineSlice` next to a form of `segmentPlacement()` is refused by `defineSprite()` and when a segment placement is to stand in for the placement of a live material, with a message that names the alternative: a segment holds only its caps in the local quad, where `NineSlice` sets its border
- `PaletteSwap` compares sRGB textures in their 8-bit values: under a palette of `colorSpace` `srgb` both colours are encoded back before the comparison, so black or a dark colour next to a close palette entry keeps its colour
- `StageRenderer` releases the GPU memory of the pass targets of its nested renderers and of the pass nodes of its `Stage2D`s when a write to `pipeline` or `buildOutputNode` leaves the composed mode, and `remove()` releases that of the pass node of a removed `Stage2D` as it does for a child renderer
- a `VertexObjectPool` whose vertex objects another pool adopted stays usable: a later `createVO()` gives the replacement of its `onCreateVO` hook its own slot, and two pools can adopt each other's vertex objects back and forth without `createVO()` hanging
- `VertexObjectPool#sortBy()` refuses a key function that frees a vertex object and creates another, which leaves `usedCount` where it was, as it refuses one that changes the count
- `VertexObjectPool#createVO()` gives its slot back when the `voInitialize` or the `onCreateVO` hook throws, and `getVO()` leaves no vertex object in its slot then; the error reaches the caller as it was thrown
- `StageRenderer` calls `releasePassNodeMemory()` only on a stage that has the method: a stage flagged `isStage2D` without it leaves through `remove()`, `dispose()` and a write that leaves the composed mode without an error
- `CameraBasedVisibilityHelpers` puts the plane, the points and the frustum boxes into the root the map has at each `update()`, also when the map comes into the scene graph after `show = true` or moves into another one
- a `RectangularVisibilityArea` with a width or a height of 0 takes its tiles down on the next update, and a `Map2DTileStreamer` whose visibilitor is taken away empties every renderer on the next update
- another `tileSet` or another `tileDataProvider` on a `TileSpritesFactory` builds the tiles laid out with it again on the next update, the holes of the provider before included
- `PanControl2D#update()` takes a delta time that is no finite number above 0 as 0: a `NaN` moves the view by no speed field and emits no `OnPanControl2DUpdate` after the first
- `sampleAtlasFrame()` rounds a float index half up, `floor(index + 0.5)`, on WebGPU and WebGL 2 alike: an index of 2.5 draws frame 3 on both
- `AnimatedFrames` and `tableFrame()` find the texel of an index in int arithmetic, so a data texture whose width is no power of 2 — a `maxTextureSize` such as 3000 handed to the bake — reads every texel at its place
- a `TextureFactory` built before `renderer.init()` of a WebGL backend — the factory of a `TextureStore` or of a `TextureResource` whose `renderer` is set before `init()` — gives the textures it builds after `init()` the anisotropy that backend names
- a `TextureResource` on its own lets go of the image it fetched last once its `imageUrl` is cleared: a resource whose url stays cleared holds no image, and the same url written again fetches it anew
- a frame that `Display#renderFrame()` renders during the pause gives its listeners a `deltaTime` and `rawDeltaTime` of `0` and leaves `now` where it is: a `FixedFrameLoop` on the display does not tick, and an `AdaptiveResolution` in `frame-pacing` reads no pace from the frame
- `Display#dispose()` takes the `visibilitychange` listener on the document and the `IntersectionObserver` of `pauseOutsideViewport` down also after an `off(display)` of the caller
- `PanControl2D#dispose()` gives the cursor rule back and lets go of every listener also when a listener of `OnPanControl2DRestoreCursor` throws: every listener hears the event, and `dispose()` throws the error once the control is down — an `AggregateError` when more than one listener throws; `pointerDisabled = true` and `unsubscribe()` likewise let every listener hear it before they throw, and `InputControlBase#destroyAllListeners()` empties its list also when the `unsubscribe()` of a subclass throws
- `StageRenderer#add()` refuses a `StageRenderer` that is the renderer it is added to or holds it, further up as well, with an error that names the call and the stage, before anything moves; a write to `parent` goes through `add()` and refuses it the same way
- `StageRenderer#resize()` refuses a width or a height that is `NaN` or infinite with a `RangeError` that names the call, before anything changes, and the render targets of a `StageRenderer` get at least 1 × 1 device pixels also for a `width` or `height` that is no finite number
- every listener of `OnStageAfterCameraChanged`, `OnStageAfterSceneChanged`, `OnStageResize` and `OnStageFirstFrame` of a `Stage2D` hears the event, also behind one that throws: the stage has taken the camera, the scene, the container and the size or the end of its first frame by then, a composing `StageRenderer` builds its output node anew, a new projection gives its camera, `isFirstFrame` turns `false` and frame 1 reaches the listeners of `OnStageUpdateFrame`; the error reaches the caller afterwards — one unchanged, several as an `AggregateError`
- `Canvas2DStage` brings sprite and view to the size of a canvas handed to its constructor and resized in place, on the next `render()` and before `OnCanvas2DStageResize` goes out, as `setCanvasSize()` does; a canvas a listener of `OnCanvas2DStageRender` resizes in place is drawn in its new size in that frame, and its `OnCanvas2DStageResize` goes out with the next `render()`
- `Canvas2DStage` writes the canvas texture into the `SpriteMaterial` it built and `dispose()` releases that one, also after the caller set another into the `material` slot of `sprite`, which stays the caller's
- `Canvas2DStage` uploads no canvas of width or height 0 — WebGPU builds no texture without area —, and `needsUpdate` stays set for the first `render()` with one
- `new Canvas2DStage(renderer, width, height)` and `setCanvasSize()` refuse a width or a height that is no finite number of 1 or more — a canvas rounds its width and its height down to whole numbers and would have no area below 1 — with a `RangeError` that names the call, before anything is built or written; `setCanvasSize()` refuses it on a disposed stage as well. `setContainerSize()` refuses a width or a height that is `NaN` or infinite with a `RangeError` that names it, before the size reaches `stageRenderer`, also on a disposed stage; 0 and negative values go on to `StageRenderer#resize()` as they are
- every listener of `OnCanvas2DStageResize` hears the event from `Canvas2DStage#render()`, also behind one that throws: the stage has taken the new size — the next `render()` sends no second event for it —, the frame is uploaded and drawn, and the error reaches the caller afterwards — one unchanged, several as an `AggregateError`
- every listener of `OnTick` of a `FixedFrameLoop` hears each tick, also behind one that throws: the tick counts — the next frame does not run it again —, the frame goes on with its remaining ticks and `OnRender`, and the error reaches the caller of the frame afterwards — one unchanged, several as an `AggregateError`
- `Canvas2DStage#setCanvasSize()` with the size the canvas has — a fraction rounded down to it included — leaves the canvas and what is drawn on it as they are
- `getContentAreaSize()` and the measurement of the size source of a `Display` take the borders and the padding of an element a CSS transform scales off in the scale of that transform: an element under `scale(2)` measures twice its content box; a rotated element measures the bounding box `getBoundingClientRect()` gives it, its borders and padding in the ratio of that box to its layout size
- `new ProjectionPlane()`, and with it a projection, refuses a plane description that is neither one of the four nor a `THREE.Plane` with a `TypeError` that quotes it and names the four
- `TextureStore#parse()` runs to its end behind a subscriber of a resource that throws while the values are written, a callback of `on()` among them: every item is written, `ready` and the `resource:<id>` events go out, `evictMissing` runs, and the throw goes out last as an `error` with `source: 'parse'`; `TextureStore#loadAsync()` resolves with the store
- `TextureStore#registerAtlasAdapter()` registers nothing on a disposed store; it still refuses the arguments it refuses on a live one
- `Map2DTileRenderer#clearTiles()` brings its factory up to date itself: after `Map2D#visibilitor = undefined`, after `Map2D#clearTiles()` under a visibilitor without an answer and after `Map2DTileStreamer#removeTileRenderer()`, no tile stays drawn up to the next update cycle
- `CameraBasedVisibility` keeps the tiles nearest to the camera under `maxVisibleTiles` also on a map node that is tilted or stands upright: the margin by which the search goes on beyond the furthest kept tile is the diagonal of a tile in the plane of the map
- `FeatureSprites#update()` uploads the sprites of the frame when a bound source or a `visible` hook throws, lets every other source and hook run, and throws afterwards, naming the uniform or the pass (several as an `AggregateError`); a pass whose hook threw keeps the visibility of its last judgement
- a material parameter handed to `FeatureSpritesMaterial` or `FeatureSprites` as `undefined` leaves the one of the pass in place and is not passed to `setValues()`
- `BitmapFont.parse()` keeps an attribute named `__proto__` of the text and the XML format as a field of its block, as `JSON.parse()` keeps such a key of the JSON format: no attribute sets the prototype of a block
- `BitmapFont.parse()` leaves a named entity of the XML that is none of the five of XML — `&constructor;`, `&toString;`, `&__proto__;` — as it is written, as it leaves every entity it does not know
- `new BitmapFont()` and `BitmapFont.parse()` read a font of any number of chars, a pan-Unicode font of several hundred thousand among them, and refuse one of several pages with the message of its pages
- on a mesh scaled evenly, `segmentPlacement({facing: 'camera'})` draws the caps quad of a segment of no length at the scale of the mesh, and it, `axisBillboardPlacement()` and the placement of `ShadowPass` weigh the camera within their turnover at a sine of 0.1 as on a mesh of scale 1: the right, the up and the back of the camera they read are unit vectors in the local space of the mesh
- `lightOf()` refuses a node that is no `Object3D`, and `planeOf()` a target that is neither an `Object3D` nor a `Plane`, options that are no object and an `options.plane` that is no `Plane`, each with a `TypeError` that names the function and quotes the value; `planeOf()` refuses a plane whose normal or constant is no finite number with a `RangeError` that names the field, and a plane without a normal with a `TypeError`. Both refuse at the call, before the source reaches `bindUniform()`
- a second `dispose()` of a `VOBufferGeometry`, a `VertexObjectGeometry`, an `InstancedVOBufferGeometry` or an `InstancedVertexObjectGeometry` does nothing and sends no second `dispose` event, and a listener of that event that throws holds up none of the teardown: the pools are released or given back, the attributes and the index leave the geometry, and the error reaches the caller afterwards
- `InstancedVOBufferGeometry#attachInstancedPool()` disposes the pool it built from a descriptor when it refuses the slots that pool would take, and a throw while the attributes of a pool are built leaves the geometry as it was: the route that holds the name keeps its pool and its attributes, a pool handed in is left unattached, and its attribute names stay free; the constructors of `InstancedVOBufferGeometry` and `InstancedVertexObjectGeometry` dispose the pools they built when they throw — a base capacity they refuse, or a disposed pool on the other side
- an attribute that `detachInstancedPool()` leaves behind for the dispose event of the geometry lets go of the typed array of its pool: a pool released with its route is not kept alive by the geometry until it is disposed
- `InstancedVOBufferGeometry#update()` of a geometry built from a `BufferGeometry` keeps the draw range it copied from it, and one set on it since; a geometry with a base pool takes its draw range from that pool on every `update()`
- `new SpriteResources()` — and with it the `uniforms` of `new FeatureSpritesMaterial()` and `new FeatureSprites()` — refuses a start value that is not of the type of its uniform with a `TypeError` that names the uniform and quotes the value, before any signal is built: a finite number for a `float`, a list of 2 to 4 finite numbers for a `vec2` to `vec4`, the rule the start values a feature declares follow. A start value of `null` keeps the declared one, as `undefined` does

### Migration Guide

#### A pointer position mapped through `Display#pixelZoom`

A pixel of the buffer is `devicePixelZoom / devicePixelRatio` CSS pixels large, no longer `pixelZoom` itself.

**Before**

```ts
const x = event.offsetX / display.pixelZoom;
```

**After**

```ts
const x = (event.offsetX * display.devicePixelRatio) / display.devicePixelZoom;
```

#### A display that should keep its full pixel ratio or multisampling

`Display` builds its renderer without multisampling and draws at most at `Display.DefaultMaxPixelRatio` (`2`) device pixels per CSS pixel. A display that relied on either asks for it.

**Before**

```ts
const display = new Display(canvas);
```

**After**

```ts
const display = new Display(canvas, {antialias: true, maxPixelRatio: 0});
```

#### A color stage of one's own that ran after `ShadowMask` or `Darken`

`ShadowMask` and `Darken` moved from the orders 150 and 200 to `ColorOrder.Pass` (1000). A color stage of one's own with an order between them that has to run after the mask or the darkening of a pass takes an order above `ColorOrder.Pass`.

**Before**

```ts
color: {order: ColorOrder.Fade + 10, transform: tintTheShadow}
```

**After**

```ts
color: {order: ColorOrder.Pass + 10, transform: tintTheShadow}
```

#### A reader of the animsMap of one's own

`FrameBasedAnimations#bakeDataTexture()` writes a second header texel behind the frames of every animation, so the frames of the second and every later animation begin one texel later per animation before them. A reader — a shader or a tool of one's own — that works out where the frames of an animation begin by counting texels follows `firstFrameTexel` of the first header texel instead, which the bake keeps right; `AnimatedFrames` does so already.

**Before**

```ts
const firstFrame = animCount + previousFrames * texelsPerFrame;
```

**After**

```ts
const firstFrame = header[2]; // firstFrameTexel of [frameCount, duration, firstFrameTexel, texelsPerFrame]
```

#### A stage context of one's own, and code that reads `SpritePipeline`

`SpriteShaderContext` holds `uv`, the uv the color source samples at, and `colorSpace(name)`, the colour space of a declared texture. Code that calls a stage with a context of its own — a unit test of a feature, a helper that folds stages by hand — adds both; without uv stages `uv` is the base uv attribute, and without textures `colorSpace` answers `undefined`. `SpritePipeline` holds `frameStage` and `uv`, the sorted features of the two new slots: code that walks every slot of a pipeline walks them too.

**Before**

```ts
const ctx: SpriteShaderContext = {frame, attribute, uniform, sample, textureSize};
```

**After**

```ts
const ctx: SpriteShaderContext = {
  frame,
  uv: attribute('uv'),
  attribute,
  uniform,
  sample,
  textureSize,
  colorSpace: () => undefined,
};
```

#### Two `TextureStore#loadAsync()` calls that overlap on one store

The earlier of two calls rejects with an `AbortError` once the later one starts, and only the later catalog is parsed. Code that needs both catalogs loads them one after the other.

**Before**

```ts
await Promise.all([store.loadAsync('base.json'), store.loadAsync('level.json')]);
```

**After**

```ts
await store.loadAsync('base.json');
await store.loadAsync('level.json');
```

#### `NineSlice` next to `segmentPlacement()`

A kind that holds both is refused: the border of `NineSlice` would land inside the segment. A bar with fixed ends is a nine-slice panel under `FlatPlacement`, turned and stretched.

**Before**

```ts
const Bar = defineSprite({base: gridBase({columns: 3, rows: 3}), features: [InstancePosition, SegmentEnd, SegmentPlacement, QuadSize, NineSlice, AtlasFrame, TextureColor]});
bar.setSegmentEnd(x1, y1, 0);
```

**After**

```ts
const Bar = defineSprite({base: gridBase({columns: 3, rows: 3}), features: [InstancePosition, FlatPlacement, QuadSize, Rotation, NineSlice, AtlasFrame, TextureColor]});
bar.setPosition((x0 + x1) / 2, (y0 + y1) / 2, 0);
bar.rotation = Math.atan2(y1 - y0, x1 - x0);
bar.setSize(Math.hypot(x1 - x0, y1 - y0), thickness);
```

#### A material put into the slot of `FeatureSprites`

`setUniform()`, `bindUniform()`, the textures and `placement` write into the material the sprites were built with, not into one put into `sprites.material` later, and `dispose()` leaves that one to its caller. A material that is to follow them reads the resources of the sprites.

**Before**

```ts
sprites.material = new FeatureSpritesMaterial(kind);
sprites.setTexture('colorMap', colorMap);
sprites.dispose();
```

**After**

```ts
const own = sprites.material!;
const other = new FeatureSpritesMaterial(kind, {resources: own.resources});
sprites.material = other;
sprites.setTexture('colorMap', colorMap); // reaches own, and other through the shared resources
sprites.dispose();
other.dispose();
```

#### A sort by a name held in a string

`VertexObjectPool#sortBy()` types the name of a value property as `VOSortKeyName<VOType>`, the number properties of the vertex object type; a `string` does not compile on a pool with a vertex object type, so a name held in a variable takes the type `VOSortKeyName<VOType>`. The pool checks the name again when it sorts.

**Before**

```ts
const key: string = 'y';
pool.sortBy(key);
```

**After**

```ts
const key: VOSortKeyName<Ball> = 'y';
pool.sortBy(key);
```

#### A value of Dependencies that can be null

`Dependencies#value()` answers `null` for a key that an `update()` wrote `null` for, besides `undefined` for a key nothing has written.

**Before**

```ts
const pos: Vector2 | undefined = deps.value('pos');
```

**After**

```ts
const pos = deps.value('pos');
if (pos != null) {
  // …
}
```

#### The upload range of a vertex object buffer

`VertexObjectBuffer` has no `pickUpDirtyRange()`, and `AttributeBuffer` has no hull `dirtyFrom`/`dirtyTo`. The geometries take the ranges they upload themselves (`pickUpDirtyRanges()`), and `serial` says whether a buffer has moved on since the serial a consumer holds. A record of `AttributeBuffer` built by hand carries neither field.

**Before**

```ts
const range = buffer.pickUpDirtyRange('position', seenSerial, pool.usedCount);
const record: AttributeBuffer = {bufferName, itemSize, dataType, usageType, typedArray, serial: 0, dirtyFrom: -1, dirtyTo: -1, dirtySince: 0, pickedUpSerial: 0, dirtyRanges, dirtyRangeCount: 0};
```

**After**

```ts
const moved = buffer.buffers.get('position')!.serial !== seenSerial;
const record: AttributeBuffer = {bufferName, itemSize, dataType, usageType, typedArray, serial: 0, dirtySince: 0, pickedUpSerial: 0, dirtyRanges, dirtyRangeCount: 0};
```

#### A stage without `asPassNode()` under a composing pipeline

Under a pipeline with `buildOutputNode` or a `RootRenderPipeline`, every stage draws into a target with a depth buffer of its own and the composition lays them over each other, so a `ClearStage` has nothing to clear there. `add()` throws a `TypeError` for it, and the `pipeline` and `buildOutputNode` setters throw while one is among the stages.

**Before**

```ts
root.buildOutputNode = (passes) => passes[0]!;
root.pipeline = pipeline;
root.add(world).add(new ClearStage({depth: true})).add(ui);
```

**After**

```ts
root.buildOutputNode = (passes) => passes[0]!;
root.pipeline = pipeline;
root.add(world).add(ui);
```

A stage of your own gets an `asPassNode(renderer)` that answers its pass node. Without a pipeline and in Mode C, the `ClearStage` works as before.

#### What CameraBasedVisibility hands out

`visibles`, `pointsOnPlane` and the fields of a `TileBox` are the visibility's own and written again by every recomputation. Whoever sorts or filters copies the list first; whoever needs a `TileBox` beyond the next recomputation copies the fields they need. `pointOnPlane` and `CameraBasedVisibility.Plane` are getters: an assignment to either throws a `TypeError` in strict code, and `Plane` answers a new copy on every access, so a change to it reaches no visibility.

The packed key of a `TileBox` is `packedKey`, the number `packTileCoords(x, y)` answers; the `id` of a `Map2DTileCoords` is the string `tileKey(x, y)`. A `TileBox` has no `id`: in JavaScript as well, `tile.id` reads `undefined`, and whoever read it reads `tile.packedKey`. Every field of a `TileBox` is typed as present, and a `!` behind one is no longer needed; `map2dTile` is `IMap2DTileCoords | undefined`.

**Before**

```ts
const nearestFirst = visibility.visibles.sort((a, b) => a.distanceToCamera! - b.distanceToCamera!);
const kept = visibility.visibles[0];
const byKey = new Map(visibility.visibles.map((tile) => [tile.id, tile]));
```

**After**

```ts
const nearestFirst = [...visibility.visibles].sort((a, b) => a.distanceToCamera - b.distanceToCamera);
const {x, y} = visibility.visibles[0]!;
const byKey = new Map(visibility.visibles.map((tile) => [tile.packedKey, tile]));
```

#### The tile pattern of RepeatingTilesProvider

The pattern is a frozen copy. A changed pattern is assigned to `tileIds` again; then `Map2D#clearTiles()` has the tiles laid out take it over, since the provider reports no change.

**Before**

```ts
tileData.tileIds[0]![0] = 5;
```

**After**

```ts
tileData.tileIds = [[5, ...tileData.tileIds[0]!.slice(1)], ...tileData.tileIds.slice(1)];
map2d.clearTiles();
```

#### The tiles of Map2DTileStreamer

The streamer hands the list of its tiles to the visibilitor as `previousTiles`, and a list assigned from outside would go there as tiles laid out that no renderer holds. `clearTiles()` has the next `update()` lay out the whole set again.

**Before**

```ts
streamer.tiles = [];
```

**After**

```ts
streamer.clearTiles();
```

#### A control of one's own that removes its listeners

The fourth argument of `InputControlBase#removeEventListener()` goes away; the listener is removed whatever `passive` it was added with.

**Before**

```ts
this.removeEventListener(canvas, 'wheel', this.#onWheel, false);
```

**After**

```ts
this.removeEventListener(canvas, 'wheel', this.#onWheel);
```

#### A TileSet whose tileCount does not fit

`new TileSet()` throws a `RangeError` for a `tileCount` larger than the tiles that fit into the `baseCoords` with its `margin`, `padding` and `spacing`; the message names how many fit. Lower the `tileCount` to that number, leave it out to take as many tiles as fit, or check `margin`, `padding` and `spacing` against the image.

**Before**

```ts
const tiles = new TileSet(new TextureCoords(0, 0, 64, 64), {tileWidth: 16, tileHeight: 16, tileCount: 20}); // 16 tiles
```

**After**

```ts check
import {TextureCoords, TileSet} from '@spearwolf/twopoint5d';

const tiles = new TileSet(new TextureCoords(0, 0, 64, 64), {tileWidth: 16, tileHeight: 16, tileCount: 16});
```

#### The shapes of TextureResource

`TextureResource` is the abstract base of one class per shape. Build a resource with the class of its shape, or with `TextureResource.fromImage()`, `fromTileSet()` or `fromAtlas()`, which answer that class. A resource out of `TextureStore#whenResource()` or `onResource()` is an `AnyTextureResource`: narrow it by `type` before writing an input of its shape. In JavaScript a write of an input of another shape throws a `TypeError`, `frameBasedAnimationsData` on an image resource among them.

**Before**

```ts
const hero = new TextureResource('hero', 'atlas');
hero.atlasUrl = 'hero.json';

const fighter = await store.whenResource('fighter');
fighter.overrideImageUrl = 'fighter-red.png';
```

**After**

```ts check
import {AtlasTextureResource, TextureStore} from '@spearwolf/twopoint5d';

const hero = new AtlasTextureResource('hero');
hero.atlasUrl = 'hero.json';

const store = new TextureStore();
store.parse({items: {fighter: {atlasUrl: 'fighter.json'}}});
store.whenResource('fighter').then((fighter) => {
  if (fighter.type === 'atlas') fighter.overrideImageUrl = 'fighter-red.png';
});
```

#### `Stylesheets.getGlobalSheet()`

There is one sheet per document or shadow root. `Stylesheets.getSheet()` takes the same `root`, so `getSheet(shadowRoot)` replaces `getGlobalSheet(shadowRoot)` one for one.

**Before**

```ts
const sheet = Stylesheets.getGlobalSheet(shadowRoot);
```

**After**

```ts check
import {Stylesheets} from '@spearwolf/twopoint5d';

declare const shadowRoot: ShadowRoot;

const sheet = Stylesheets.getSheet(shadowRoot);

export {sheet};
```

#### The projection specs without `anchorPosition`

No projection ever read `anchorPosition`: the view stands in the middle of the projection plane, with the field or without it. Leave it out.

**Before**

```ts
new OrthographicProjection('xy|bottom-left', {fit: 'contain', width: 640, height: 480, anchorPosition: 'top left'});
```

**After**

```ts check
import {OrthographicProjection} from '@spearwolf/twopoint5d';

const projection = new OrthographicProjection('xy|bottom-left', {fit: 'contain', width: 640, height: 480});

export {projection};
```

A view anchored in its container is the caller's to place: `fitIntoRectangle()` gives the size of the view, `calculateAnchorOffset()` its offset for an `anchorPosition`, and the camera is set from both.

#### A disposed holder of a `StageRenderer`

A disposed `StageRenderer` and a host whose `isDisposed` is `true` never drive a renderer again; a write to `parent`, `attach()` and the constructor throw for them. Ask `isDisposed` first, or build a new holder.

**Before**

```ts
child.parent = holder;
```

**After**

```ts check
import {StageRenderer} from '@spearwolf/twopoint5d';

declare const child: StageRenderer;
declare let holder: StageRenderer;

if (holder.isDisposed) holder = new StageRenderer();
child.parent = holder;
```

#### A catalog item with a field its type does not read

The static `TextureStore.loadAsync()` rejects a catalog with an item that names a field its type does not read, or a tile set item without an `imageUrl`, as it rejects every other failure the attempt reports. Take the field out of the item — an atlas reads its image from its json or from `overrideImageUrl`, never from `imageUrl` —, or load with the instance method, which reports the field as an `error` event and resolves.

**Before**

```ts
// catalog.json: {"items": {"hero": {"atlasUrl": "hero.json", "imageUrl": "hero-red.png"}}}
const store = await TextureStore.loadAsync('catalog.json');
```

**After**

```ts check
import {TextureStore} from '@spearwolf/twopoint5d';

// catalog.json: {"items": {"hero": {"atlasUrl": "hero.json", "overrideImageUrl": "hero-red.png"}}}
const store = await TextureStore.loadAsync('catalog.json');

// or the catalog as it is: the field goes out as an `error` event, and the promise resolves
const lenient = new TextureStore();
const loaded = await lenient.loadAsync('catalog.json');
```

#### The texture classes of a TextureResource

`TextureResource#textureClasses` stores a frozen copy of the array written to it, and the getter answers that copy as `readonly TextureOptionClasses[] | undefined`. A `push()` or a `sort()` on what the getter answers throws in strict-mode code, and assigning it to a variable of type `TextureOptionClasses[]` does not compile. Write a new array instead; one that differs from the stored classes builds the texture again.

**Before**

```ts
resource.textureClasses?.push('linear');
```

**After**

```ts check
import {TextureResource} from '@spearwolf/twopoint5d';

const resource = TextureResource.fromImage('hero', 'hero.png', ['nearest']);

resource.textureClasses = [...(resource.textureClasses ?? []), 'linear'];
```

#### A RectangularVisibilityArea over more than 10 000 tiles

An area that covers more than `maxVisibleTiles` tiles of its grid throws a `RangeError` on the next `update()`. The default area of 320 × 240 on the default grid of 1 covers 76 800. Give the map larger tiles, make the area smaller, or raise the limit.

**Before**

```ts
const map2d = new Map2D();
map2d.visibilitor = new RectangularVisibilityArea(); // 76 800 tiles of 1
```

**After**

```ts check
import {Map2D, RectangularVisibilityArea} from '@spearwolf/twopoint5d';

const map2d = new Map2D();
map2d.tileWidth = 32;
map2d.tileHeight = 32;
map2d.visibilitor = new RectangularVisibilityArea(); // 10 × 8 tiles of 32

// or keep the grid and raise the limit
const area = new RectangularVisibilityArea();
area.maxVisibleTiles = 80_000;
```

#### A renderable of the spatial hash grid over more than 65 536 cells

`Map2DSpatialHashGrid#add()` refuses a renderable whose `aabb` reaches into more than `maxCellsPerRenderable` cells. Give the grid larger cells or raise the limit.

**Before**

```ts
const grid = new Map2DSpatialHashGrid(1, 1);
grid.add({aabb: new AABB2(0, 0, 1000, 1000)}); // 1 000 000 cells
```

**After**

```ts check
import {AABB2, Map2DSpatialHashGrid} from '@spearwolf/twopoint5d';

const grid = new Map2DSpatialHashGrid(16, 16);
grid.add({aabb: new AABB2(0, 0, 1000, 1000)}); // 63 × 63 cells

// or keep the cells and raise the limit
const fine = new Map2DSpatialHashGrid(1, 1);
fine.maxCellsPerRenderable = 1_000_000;
fine.add({aabb: new AABB2(0, 0, 1000, 1000)});
```

#### The out array of the chunk queries

`ChunkQuadTreeNode#findChunks()` and `#findChunksAt()` empty the `out` array they are handed before they fill it. A caller that collected the chunks of several queries in one array collects them in a list of its own.

**Before**

```ts
const found: StringDataChunk2D[] = [];
root.findChunks(a, found);
root.findChunks(b, found); // the chunks of a and of b
```

**After**

```ts check
import {AABB2, ChunkQuadTreeNode, StringDataChunk2D} from '@spearwolf/twopoint5d';

const root = new ChunkQuadTreeNode<StringDataChunk2D>([
  new StringDataChunk2D({x: 0, y: 0, width: 8, height: 8, data: 'A'.repeat(64)}),
]);
const out: StringDataChunk2D[] = [];
const found: StringDataChunk2D[] = [];
for (const query of [new AABB2(0, 0, 4, 4), new AABB2(4, 4, 4, 4)]) {
  found.push(...root.findChunks(query, out));
}
```

#### The state of a ChunkQuadTreeNode

`originX`, `originY`, `isLeaf`, `chunks` and `nodes` of a node are read-only, and so are the factors `ChunkQuadTreeNode.IntersectDistanceFactor` and `BeforeAfterDeltaFactor`. Build a tree through the constructor, `appendChunk()`, `subdivide()` and `clear()`.

**Before**

```ts
node.chunks.push(chunk);
node.isLeaf = true;
```

**After**

```ts check
import {ChunkQuadTreeNode, StringDataChunk2D} from '@spearwolf/twopoint5d';

const node = new ChunkQuadTreeNode<StringDataChunk2D>();
node.appendChunk(new StringDataChunk2D({x: 0, y: 0, width: 1, height: 1, data: 'A'}));
node.subdivide();
node.clear(); // a leaf again, without chunks
```

#### A subclass of DataIdsChunk2D

`DataIdsChunk2D` has no `protected data` any more. A subclass that overrides `prepareData()` gets the base64 string of its params as the argument.

The ids as `DataIdsChunk2D` decodes them come from `super.prepareData(base64)`.

**Before**

```ts
class MyChunk extends DataIdsChunk2D {
  protected override prepareData(): Uint32Array {
    return decode((this.data as StringDataIdsChunk2DParams).data);
  }
}
```

**After**

```ts check
import {DataIdsChunk2D} from '@spearwolf/twopoint5d';

declare function decode(base64: string): Uint32Array;

class MyChunk extends DataIdsChunk2D {
  protected override prepareData(base64: string): Uint32Array {
    return decode(base64);
  }
}
```

#### A feature written as a plain object

`defineSprite()`, `definePass()` and the `placement` setters hold a feature that never passed through `defineFeature()` to the rules of `defineFeature()`, and `defineFeature()` checks every field: a field of the wrong type is refused with a `TypeError` that names the feature and the field. Bring the field into the type `SpriteFeature` gives it — a stage is `{order, transform}`, a method a function, a texture `{}` or `{needsImage: true}`.

**Before**

```ts
const glow = {name: 'glow', textures: {glowMap: true}, color: {order: 150}};
defineSprite({base: QuadBase, features: [InstancePosition, FlatPlacement, glow as never]});
```

**After**

```ts check
import {ColorOrder, defineFeature, defineSprite, FlatPlacement, InstancePosition, QuadBase} from '@spearwolf/twopoint5d';

const glow = defineFeature({
  name: 'glow',
  textures: {glowMap: {}},
  color: {order: ColorOrder.Tint + 25, transform: (color) => color},
});
const GlowKind = defineSprite({base: QuadBase, features: [InstancePosition, FlatPlacement, glow]});
```

#### A write into a feature, a base or a sprite kind

The features out of `defineFeature()` — every built-in one among them —, `QuadBase`, the bases of `gridBase()` and every sprite kind are frozen down to their records and lists, and a write throws a `TypeError`. Another usage of an attribute is `attributeUsage` of the geometry; any other variant is a feature or a kind of its own.

**Before**

```ts
(Tint.attributes!['color'] as {usage?: string}).usage = 'dynamic';
Tint.methods!['setTint'] = setTint;
```

**After**

```ts check
import {
  ColorOrder,
  defineFeature,
  defineSprite,
  FeatureSprites,
  FlatPlacement,
  InstancePosition,
  QuadBase,
  Tint,
} from '@spearwolf/twopoint5d';

const TintedKind = defineSprite({base: QuadBase, features: [InstancePosition, FlatPlacement, Tint]});
// another usage: asked of the geometry, not written into the feature
const sprites = new FeatureSprites(TintedKind, {attributeUsage: {dynamic: ['color']}});

// another variant: a feature of its own, built from the fields of the one it varies — a tint that
// colors the flash as well
const LateTint = defineFeature({...Tint, name: 'lateTint', color: {...Tint.color!, order: ColorOrder.Flash + 50}});
```

#### More than 64 views in tableFrame()

`tableFrame()` refuses `views` above 64; no directional sheet has more. A table of more entries per frame is a table without views, and the sprite writes the entry it shows into `frameIndex`.

**Before**

```ts
const Many = tableFrame({views: 128});
```

**After**

```ts check
import {
  defineSprite,
  FeatureSprites,
  FlatPlacement,
  FrameTable,
  InstancePosition,
  QuadBase,
  QuadSize,
  TableFrame,
  type TextureAtlas,
  TextureColor,
} from '@spearwolf/twopoint5d';
import type {Texture} from 'three/webgpu';

declare const atlas: TextureAtlas; // ship_000 … ship_<n>, 128 views a frame, frame by frame
declare const colorMap: Texture;

const VIEWS = 128;
const Ship = defineSprite({base: QuadBase, features: [InstancePosition, FlatPlacement, QuadSize, TableFrame, TextureColor]});
const frameTable = FrameTable.fromAtlas(atlas, /^ship_/).bakeDataTexture(); // the caller's
const ships = new FeatureSprites(Ship, {
  capacity: 16,
  attributeUsage: {dynamic: ['frameIndex']},
  textures: {colorMap, frameTable},
});

const ship = ships.createSprite()!;
ship.setSize(64, 64);

// every frame: the entry of frame `frame` in the view the game picks from the camera, 0 to 127
export function show(frame: number, view: number) {
  ship.frameIndex = frame * VIEWS + view;
}
```

#### A TileSet of more than 1 048 576 tiles

`new TileSet()` refuses a set of more than `TileSet.MaxTiles` tiles — 1 048 576 — with a `RangeError` before it lays a tile: without a `tileCount` when more tiles fit into the `baseCoords`, and a `tileCount` above it. Give a `tileCount` of the tiles you use, or larger tiles.

**Before**

```ts
const tiles = new TileSet(new TextureCoords(0, 0, 2048, 1024), {tileWidth: 1, tileHeight: 1}); // 2 097 152 tiles
```

**After**

```ts check
import {TextureCoords, TileSet} from '@spearwolf/twopoint5d';

const tiles = new TileSet(new TextureCoords(0, 0, 2048, 1024), {tileWidth: 1, tileHeight: 1, tileCount: 4096});
const largerTiles = new TileSet(new TextureCoords(0, 0, 2048, 1024), {tileWidth: 8, tileHeight: 8});
```

#### Animation timing with more than one of duration, frameRate and durations

`FrameBasedAnimations#add()` refuses timing that gives more than one of `duration`, `frameRate` and `durations`, and a `TextureResource` skips such an entry of its animation data and reports it as an `error` with `source: 'frameBasedAnimations'`. Timing that gave both `duration` and `frameRate` got its duration from `frameRate`: keep `frameRate` and drop `duration`.

**Before**

```ts
animations.add('walk', {duration: 1, frameRate: 12} as never, frames);
// or in the catalog json: {"duration": 1, "frameRate": 12, "tileIds": [1, 2, 3]}
```

**After**

```ts check
import {FrameBasedAnimations, TextureCoords} from '@spearwolf/twopoint5d';

declare const frames: TextureCoords[];

const animations = new FrameBasedAnimations();
animations.add('walk', {frameRate: 12}, frames);
// in the catalog json: {"frameRate": 12, "tileIds": [1, 2, 3]}
```

#### A bake limit set through FrameBasedAnimations.MaxTextureSize

`FrameBasedAnimations.MaxTextureSize` is `static readonly`, and a write to it does not compile. Hand the limit to the bake. The bound of a `tileCount` in `add()` is 8192.

**Before**

```ts
FrameBasedAnimations.MaxTextureSize = 4096;
animations.bakeDataTexture();
```

**After**

```ts check
import {FrameBasedAnimations} from '@spearwolf/twopoint5d';

declare const animations: FrameBasedAnimations;

const animsMap = animations.bakeDataTexture({maxTextureSize: 4096});
```

#### The frame rate of a FrameLoop

`new FrameLoop()` and `setFps()` take a `maxFps` that is a finite number of 0 or more. A negative value is no limit of its own, and `0` is the one that sets none.

**Before**

```ts
const loop = new FrameLoop(-30);
loop.setFps(Number.POSITIVE_INFINITY);
```

**After**

```ts check
import {FrameLoop} from '@spearwolf/twopoint5d';

const loop = new FrameLoop(30);
loop.setFps(0); // no limit: a frame on every animation frame
```

#### Writing over the event names of the frame loops

`FrameLoop.OnFrame`, `FixedFrameLoop.OnTick` and `FixedFrameLoop.OnRender` are `static readonly`, and a write to one of them does not compile. The event names are fixed: a target handed to `loop.start(target)` receives every frame through its method named `FrameLoop.OnFrame`, and `onTick()` and `onRender()` subscribe a handler to the ticks and the render frames of a `FixedFrameLoop`.

**Before**

```ts
FrameLoop.OnFrame = Symbol('frame');
loop.start({[FrameLoop.OnFrame]() {}});
```

**After**

```ts check
import {FixedFrameLoop, FrameLoop} from '@spearwolf/twopoint5d';

declare const loop: FrameLoop;
declare const sim: FixedFrameLoop;

const stop = loop.start({[FrameLoop.OnFrame]() {}});
sim.onTick(({fixedDelta}) => fixedDelta);
sim.onRender(({alpha}) => alpha);
```

#### A Canvas2DStage given a fit or a size it cannot show

The fit of a `Canvas2DStage` is `'contain'` or `'cover'`; another one, which only JavaScript can hand in, throws a `TypeError`. The width and the height of its canvas are finite numbers of 1 or more; a fraction above 1 is rounded down by the canvas.

**Before**

```js
const stage = new Canvas2DStage(renderer, 0.5, 240, 'fill');
stage.fit = 'fill';
```

**After**

```ts check
import {Canvas2DStage} from '@spearwolf/twopoint5d';
import type {WebGPURenderer} from 'three/webgpu';

declare const renderer: WebGPURenderer;

const stage = new Canvas2DStage(renderer, 1, 240, 'contain');
stage.fit = 'cover';
```

#### A count of random frames that is no whole number

`TextureAtlas#randomFrameIds()`, `#randomFrames()` and `#randomFrameNames()` take a `count` that is a whole number of 0 or more; another one throws a `RangeError` that names the call.

**Before**

```ts
atlas.randomFrames(n / 2);
```

**After**

```ts check
import {TextureAtlas} from '@spearwolf/twopoint5d';

declare const atlas: TextureAtlas;
declare const n: number;

atlas.randomFrames(Math.floor(n / 2));
```

#### A sprite kind that did not come from defineSprite()

A sprite kind comes from `defineSprite()` alone. A copy of one (`{...kind}`, `Object.create(kind)`) or an object of the same shape ran none of its checks, and `new FeatureSprites()`, `new FeatureSpritesGeometry()` and `new FeatureSpritesMaterial()` refuse it with a `TypeError`. A variant of a kind is a call of `defineSprite()` with the changed inputs.

**Before**

```ts
const variant = {...kind};
const sprites = new FeatureSprites(variant);
```

**After**

```ts check
import {defineSprite, FeatureSprites, FlatPlacement, InstancePosition, QuadBase, Tint} from '@spearwolf/twopoint5d';

const kind = defineSprite({base: QuadBase, features: [InstancePosition, FlatPlacement]});
// a variant: defineSprite() once more, with the inputs of the kind and what changes
const variant = defineSprite({base: kind.base, features: [...kind.features, Tint]});
const sprites = new FeatureSprites(variant);
```

#### The deltas of a stopped Chronometer

An `update()` of a stopped `Chronometer` sets `deltaTime` and `rawDeltaTime` to `0`, and so does a `renderFrame()` of a paused `Display` for the props it hands out. Code that needs the delta of the last running frame reads it before that `update()`.

**Before**

```ts
chronometer.update(); // a running frame
chronometer.stop();
chronometer.update();
const last = chronometer.deltaTime; // the delta of the last running frame
```

**After**

```ts check
import {Chronometer} from '@spearwolf/twopoint5d';

const chronometer = new Chronometer(0);
chronometer.update(1 / 60); // a running frame
// read before the update() of the pause, which sets it to 0
const last = chronometer.deltaTime;
chronometer.stop();
chronometer.update();

export {last};
```

#### The `@spearwolf/eventize` peer dependency range

**Before**

```json
{
  "dependencies": {
    "@spearwolf/eventize": "^6.2.0"
  }
}
```

**After**

```json
{
  "dependencies": {
    "@spearwolf/eventize": "^6.3.0"
  }
}
```

A project on eventize 6.2 meets a peer conflict until it moves to 6.3; nothing at run time changes.

## [0.23.0] - 2026-10-18

The sprite meshes of this release are built from features: `TexturedSprites` and
`AnimatedSprites` give way to `FeatureSprites` and the sprite kinds `TexturedSpriteKind` and
`AnimatedSpriteKind`, and the `three` peer dependency moves to 0.186. Both break the API;
the Migration Guide at the end of this section walks a project through the upgrade.

### Added

- add sprite kinds made of features: `defineFeature()` checks one feature and freezes it, `defineSprite()` merges a base and a list of features into a `SpriteKind` — one instanced vertex object description, the sprite-handle methods of every feature and a pipeline of shader stages (frame slot, trim shift, local stages, one placement, mesh stages; color source, color stages) — and `SpriteOf<typeof Kind>` names the type of its sprite handle. `LocalOrder`, `MeshOrder` and `ColorOrder` name the order bands of the stages. `docs/sprites.md` is the guide, with the rules of each feature field under "Writing a feature"
- add the built-in features `InstancePosition`, `FlatPlacement`, `BillboardPlacement`, `QuadSize`, `Shear`, `Rotation`, `AtlasFrame`, `AnimatedFrames`, `TextureColor` and `Tint`. They keep the attribute names, usage words and sprite-handle methods of the textured and animated sprites; `Shear` is new: `shearX`, `shearY` and `setShear()`, a dynamic attribute, sheared after the size and before the rotation
- add `QuadBase`, the quad of four vertices with `position` and `uv` every built-in kind is drawn from, and the `SpriteBase` contract a base of one's own fulfils
- add `FeatureSprites`, the mesh of a sprite kind: it builds the `FeatureSpritesGeometry` and the `FeatureSpritesMaterial` it is not handed, releases only those in `dispose()`, and offers `createSprite()`, `freeSprite()`, `spritePool`, `placement`, `uniforms`, `setUniform()`, `getTexture()`, `setTexture()` and `touchTexture()`
- add `FeatureSpritesGeometry` (`capacity`, `attributeUsage` by attribute name or usage word, `baseArgs`) and `FeatureSpritesMaterial`, which folds the pipeline of a kind into `positionNode` and `colorNode` and rebuilds a graph only when the kind of a texture it reads changes
- add `SpriteResources`: the uniforms and textures the features of a kind declare, held once and shareable between materials; a texture of the same kind takes the place of the one set without a rebuild
- add the placement swap on a live material: `FeatureSpritesMaterial#placement` (and `FeatureSprites#placement`) takes another placement that brings nothing but its stage, `BillboardPlacement` for `FlatPlacement` and back, and rebuilds the position graph alone
- add the presets `TexturedSpriteKind` and `AnimatedSpriteKind`, which draw what `TexturedSprites` and `AnimatedSprites` drew, and the types of their sprite handles `TexturedSprite` and `AnimatedSprite`
- add passes, other ways to draw the sprites of a kind: `definePass()` checks a pass — features that bring stages, uniforms and textures but no data, the features of the kind it leaves out (`without`), material parameters and a `renderOrder` — and freezes it along with copies of its `features`, `without` and `material`. `FeatureSprites` and `FeatureSpritesMaterial` check a pass that did not come out of `definePass()` the same way. The `passes` option of `FeatureSprites` builds a `FeatureSpritesPass` for each, a child mesh over the geometry of the sprites with a material of its own, answered by `FeatureSprites#passes`; every material shares one set of uniforms and textures, a placement swap reaches every pass, `update()` uploads the geometry once for all of them, and `dispose()` releases the pass meshes with their materials. `docs/sprites.md` has the rules under "Passes: shadows and reflections"
- add the pass features `PlanarShadow` (projects the placed vertex from the homogeneous light `shadowLight` — a direction towards the light, or a point light whose shadow is clamped to stay finite and in the plane — onto `groundPlane`), `ShadowMask` (keeps the alpha, takes `shadowColor`), `MirrorAtPlane` (mirrors the placed vertex at `mirrorPlane`, whose normal need not be a unit vector) and `Darken` (multiplies by `reflectionColor`), and the passes `ShadowPass` — `PlanarShadow` and `ShadowMask` behind `LightFacingPlacement`, which turns each sprite to the light first — and `ReflectionPass` built from them, both transparent, without a depth write, drawn from both sides (`side: DoubleSide`, since a mirror or a projection towards the camera turns the winding of the triangles) and before the sprites; `ShadowPass` takes a polygon offset that pulls it in front of a ground mesh in its plane. `ShadowPass` leaves the tint in — `ShadowMask` replaces the color anyway, and the alpha of the tint fades the shadow with the sprite — so it draws `AnimatedSpriteKind`, which holds no tint, as well. `ReflectionPass` fades evenly; a fade by the distance from the ground is not part of it
- add `SpritePass#uniformNames`: a pass reads and declares the uniforms of its features under other names, so that a renamed copy of `ShadowPass` — `definePass({...ShadowPass, name, uniformNames})` — throws a second shadow from a second light. The pass draws with copies of its features that declare the renamed uniforms at the start values of the feature; the features of the kind and the textures are not renamed. `definePass()` refuses a name no feature of the pass declares (looked up as an own key, so a member of `Object.prototype` such as `toString` is no such name and is never renamed), a target that is no string or the empty string, two names with one target and a target that a feature of the pass declares under its own name, and a target that collides with another uniform is refused as "both declare the uniform", as is one target that two renamed copies of one pass give to two different uniforms. A copy of a pass without `uniformNames` shares the uniforms of the pass it copies
- add `SpritePass#visible`, a hook that `FeatureSprites#update()` asks every frame whether to draw the pass, `FeatureSpritesPass#enabled`, the caller's switch next to it, and `shadowFallsOnPlane`, the hook of `ShadowPass`, which leaves the shadow out while its light does not fall onto the side of `groundPlane` the normal points to
- add uniform bindings: `FeatureSprites#bindUniform()` and `#unbindUniform()` bind a uniform to a `SpriteUniformSource` that `update()` runs every frame, in the local space of the sprites, for the sprites and every pass; `planeOf()` takes a plane from a node — its local XY plane, the normal +Z, or a plane of its own in the space of the node — or from a `Plane` in world space, `lightOf()` a light from a `DirectionalLight` (a direction towards it, `w = 0`) or any other node (a point light, `w = 1`). `bindUniform()` refuses a name no feature declares, a source of another type than the uniform and something that is no source, and binds nothing then; a rebinding keeps its place, the bindings run in the order they were made and before the `visible` hooks, a `setUniform()` on a bound name holds until the next `update()`, and `dispose()` drops every binding. `update()` refreshes the world matrices it reads and allocates nothing with bindings either. `docs/sprites.md` has the rules under "Binding uniforms to the scene graph"
- add placements of a pass: one feature of a pass may bring a `placement`, which the pass draws with in place of the placement of the kind; `definePass()` refuses a second. A placement swap of the sprites leaves such a pass alone, and a renamed copy of the pass renames what its placement reads
- add `LightFacingPlacement`, which turns every sprite to face `shadowLight` before `PlanarShadow` projects it, flat or billboard alike, so a shadow is never smaller than the sprite: x across the light and level with `groundPlane`, y up and away from the light, the view of the camera for up only within a sine of 0.1 of the normal. `ShadowPass` is built from `LightFacingPlacement`, `PlanarShadow` and `ShadowMask`; `definePass({...ShadowPass, features: [PlanarShadow, ShadowMask]})` projects the sprites as they stand
- add `MirroredBillboardPlacement` and `BillboardReflectionPass` (`MirroredBillboardPlacement`, `MirrorAtPlane`, `Darken`, named `reflection`): the reflection of a billboard faces the camera, as large as the sprite on screen and flipped across the mirror, where a mirrored billboard faces the mirror image of the camera and shrinks by `|cos 2θ|` at a camera `θ` above the mirror. `ReflectionPass` stays the reflection of flat sprites
- add `AtlasFrameTable`, `atlasFrameTable()` and `sampleAtlasFrame()`: the frames of an atlas — by frame id, by a list of names or by a `RegExp` — as a uniform array of three `vec4` per frame (tex coords, measures with the diagonal flip, trim margins; at most `AtlasFrameTable.MaxFrames`, 341), sampled per fragment in a `NodeMaterial` of one's own. `origin` (`'top-left'` or `'bottom-left'`) is required; `wrap: 'repeat'` repeats a frame inside its area, a pair `[u, v]` wraps each axis on its own, `trim: 'mask'` lays a trimmed frame where the untrimmed sprite has it, `inset` keeps the lookup texels away from the neighbouring frames, and a texture with mipmaps is sampled with explicit gradients, so a wrap leaves no seam. Turned and flipped frames are drawn upright. `docs/sprites.md` has the rules under "Atlas frames on meshes of one's own"
- add `flatPlacement(options)`, the flat placement for a plane — `'xy'`, facing +Z, or `'xz'`, on the ground facing +Y with the top of the image towards −Z — and with `orientation: 'yaw'` turned per sprite about +Y of the mesh; one frozen feature per set of options. `FlatPlacement` is `flatPlacement()`, the new `GroundPlacement` is `flatPlacement({plane: 'xz'})`. Add `Yaw`, the static `yaw` attribute that placement reads, turning as `Object3D.rotation.y` does: sprites that face every way share one mesh and one draw call, in the coordinates of the mesh. `docs/sprites.md` has the axes and the senses of the turns under "Planes and turns"
- add `flatPlacement({orientation: 'quaternion'})`, which turns every sprite by a unit quaternion — any tilt off the vertical — in either plane, as `Object3D.quaternion` turns, by two cross products per vertex. Add `Orientation`, the static `orientation` attribute it reads (`qx`, `qy`, `qz`, `qw`, 16 bytes per sprite; a new sprite starts at the identity), with `setQuaternion(q)`, `getQuaternion(target?)` and `setYaw(angle)`, which writes the quaternion of the facing a `yaw` of that angle gives

### Changed

- upgrade the `three` peer dependency to `~0.186.1` (was `~0.185.1`) and `@types/three` to `~0.186.0`. three 0.186 makes `Renderer.dispose()` asynchronous — the WebGL backend loses its context only after an await of its own — so the release of a `Display` now awaits `renderer.dispose()` before it hands a canvas back with a restorable context
- `FeatureSprites#dispose()` and `Map2D#dispose()` override the `Object3D.dispose()` that three 0.186 introduces and fire its `dispose` event, so the renderer drops the render objects it built for the mesh — also those of a geometry or a material handed to the constructor, which the mesh leaves alive. Each fires it once; a second call still does nothing
- an attribute of `int8` or `int16` with a single value and without `normalized` is laid out as `int32`, one of `uint8` or `uint16` as `uint32`: three builds no vertex format of one value for these types. `VertexAttributeDescriptor#dataType` answers the 32-bit type, and the buffer, its default `bufferName` (`static_int32` instead of `static_int16`, for one), the buffers data and the arrays the getter answers follow it. The attribute holds every value of the 32-bit type; a value its declared type would have wrapped is stored as it is
- the gpu reads the arrays of the pool as the descriptor lays them out, and nothing is copied on the way. A buffer of `int8`, `uint8`, `int16` or `uint16` without `normalized` reaches three as an `InterleavedBuffer` — also one that holds a single attribute without padding — because three widens such an array to 32 bits only as a `BufferAttribute`, and the geometry then copied every upload into that copy. `getAttribute()` answers an `InterleavedBufferAttribute` for such an attribute; its `array` is the array of the pool, its `version` and `updateRanges` sit on `data`
- document what `Map2D#centerX`/`#centerY` (and `Map2DTileStreamer#centerX`/`#centerY`) mean under each visibilitor: with `CameraBasedVisibility` and its default `lookAtCenter = false` the view center shifts the map under the camera, so it stays `0` for a world-fixed map under a moving camera — feeding the camera position in scrolls the map twice over; with `lookAtCenter = true` it is the map point the camera looks at; under `RectangularVisibilityArea` it is the map point laid out at the origin of the map node. `xOffset`/`yOffset` now state the tile grid they anchor: a tile `(c, r)` covers `[c · tileWidth + xOffset, (c + 1) · tileWidth + xOffset)` on X, corner-anchored and not centered on its coordinates

### Removed

- remove `TexturedSprites`, `TexturedSpritesGeometry`, `TexturedSpritesMaterial`, `TexturedSpriteDescriptor` and the class `TexturedSprite`, with `TexturedSpritesPool`, `TexturedSpritesBasePool`, `TexturedSpritesMakeBaseSpriteArgs`, `TexturedSpritesGeometryParameters` and `TexturedSpritesMaterialParameters` (**BREAKING**). `TexturedSprite` is now the type of the sprite handle of `TexturedSpriteKind`, a type only. See the Migration Guide
- remove `AnimatedSprites`, `AnimatedSpritesGeometry`, `AnimatedSpritesMaterial`, `AnimatedSpriteDescriptor` and the class `AnimatedSprite`, with `AnimatedSpritesPool`, `AnimatedSpritesBasePool`, `AnimatedSpritesMakeBaseSpriteArgs`, `AnimatedSpritesGeometryParameters` and `AnimatedSpritesMaterialParameters` (**BREAKING**). `AnimatedSprite` is now the type of the sprite handle of `AnimatedSpriteKind`, a type only
- remove `BaseSprite` and `BaseSpriteDescriptor` (**BREAKING**); `QuadBase` and `QuadBase.description` take their place
- remove the `TAttributeNode*` types — `TAttributeNodeQuadSize`, `TAttributeNodeTexCoords`, `TAttributeNodeTexFlipDiagonal`, `TAttributeNodeTexTrim`, `TAttributeNodeVertexPosition`, `TAttributeNodeInstancePosition`, `TAttributeNodeRotation`, `TAttributeNodeColor` — and the `*AttributeName` statics of the removed materials (**BREAKING**)
- remove the deprecated aliases `TexturedSpritePool`, `TexturedSpriteMakeBaseSpriteArgs` and `TexturedSpriteGeometryParameters` of the plural types (**BREAKING**)

### Fixed

- an attribute of `int8`, `uint8`, `int16` or `uint16` with a single value and without `normalized` is drawn under both backends. Under WebGPU three 0.186 builds no vertex format for it and the render pipeline failed; the WebGL backend declared it with a broken GLSL type already under three 0.185 and drew nothing

### Migration Guide

#### The `three` peer dependency range

**Before**

```json
{
  "dependencies": {
    "three": "~0.185.1"
  }
}
```

**After**

```json
{
  "dependencies": {
    "three": "~0.186.1"
  }
}
```

A class of your own that extends `TexturedSprites`, `AnimatedSprites`, `Map2D` or any other `Object3D` and declares a `dispose()` now overrides one: under `noImplicitOverride` it needs the `override` modifier, and it should call `super.dispose()` so three's `dispose` event still fires.

#### An 8- or 16-bit integer of one value is laid out in 32 bits

A description with an attribute of `int8`, `uint8`, `int16` or `uint16`, a single value and no `normalized` builds another buffer than before: its elements are 32 bits wide, and without a `bufferName` it lands in the buffer of the 32-bit type.

Buffers data that an earlier release wrote for such a description no longer fits — `fromBuffersData()` and the pool constructors refuse an array of the old type or length. Write it anew from the vertex objects, or rebuild the buffers of the attribute from the old ones.

An attribute like this that shares a named buffer with one of its declared type and more values now breaks the rule that every attribute of a buffer agrees on its type, and the descriptor throws:

**Before**

```ts
const description = {
  attributes: {
    level: {size: 1, type: 'int16', bufferName: 'shared'},
    offset: {size: 2, type: 'int16', bufferName: 'shared'},
  },
};
```

**After**

```ts
const description = {
  attributes: {
    level: {size: 1, type: 'int16', bufferName: 'levels'},
    offset: {size: 2, type: 'int16', bufferName: 'shared'},
  },
};
```

#### Integer attributes without `normalized` are interleaved attributes

`geometry.getAttribute()` answers an `InterleavedBufferAttribute` for an attribute of `int8`, `uint8`, `int16` or `uint16` without `normalized`, where it answered a `BufferAttribute` for one alone in its buffer. `array` answers the same array; `version`, `updateRanges` and `needsUpdate` belong to its `data`:

**Before**

```ts
const uploads = (geometry.getAttribute('rgba') as BufferAttribute).version;
```

**After**

```ts
const uploads = (geometry.getAttribute('rgba') as InterleavedBufferAttribute).data.version;
```

#### TexturedSprites and AnimatedSprites become sprite kinds

`FeatureSprites` with `TexturedSpriteKind` or `AnimatedSpriteKind` draws what the removed meshes drew; the sprite handles keep their attribute and method names. Textures and uniforms are set by name, the billboard toggle is a swap of the placement, and a node setter of the old materials becomes a feature of one's own (`docs/sprites.md`, "Writing a feature").

| before | after |
| --- | --- |
| `new TexturedSprites(capacity, texture)` | `new FeatureSprites(TexturedSpriteKind, {capacity, textures: {colorMap: texture}})` |
| `new TexturedSprites(n, {renderAsBillboards: true})` | `new FeatureSprites(TexturedSpriteKind, {capacity: n, placement: BillboardPlacement})` |
| `material.renderAsBillboards = b` | `sprites.placement = b ? BillboardPlacement : FlatPlacement` |
| `sprites.texture = t`, `material.colorMap = t` | `sprites.setTexture('colorMap', t)` |
| `sprites.texture`, `material.colorMap`, `material.animsMap` | `sprites.getTexture('colorMap')`, `sprites.getTexture('animsMap')` |
| `material.animsMap = t` | `sprites.setTexture('animsMap', t)` |
| `new AnimatedSpritesMaterial({colorMap, animsMap, time})` | `new FeatureSpritesMaterial(AnimatedSpriteKind, {textures: {colorMap, animsMap}, uniforms: {time}})` |
| `material.time = t` | `sprites.setUniform('time', t)` |
| `material.time` | `sprites.uniforms!['time']!.value`, a `number` |
| `material.touchAnimsMap()` | `sprites.touchTexture('animsMap')` |
| `new TexturedSpritesGeometry(n, [hw, hh, ox, oy])` | `new FeatureSpritesGeometry(TexturedSpriteKind, {capacity: n, baseArgs: [hw, hh, ox, oy]})` |
| `new AnimatedSpritesGeometry(n, [hw, hh])` | `new FeatureSpritesGeometry(AnimatedSpriteKind, {capacity: n, baseArgs: [hw, hh]})` |
| `new TexturedSpritesMaterial({colorMap, transparent: true})` | `new FeatureSpritesMaterial(TexturedSpriteKind, {textures: {colorMap}, transparent: true})` |
| `TexturedSpritesGeometryParameters`, `AnimatedSpritesGeometryParameters` | `FeatureSpritesGeometryParameters` |
| `TexturedSpritesMaterialParameters`, `AnimatedSpritesMaterialParameters` | `FeatureSpritesMaterialParameters`; the options of the mesh: `FeatureSpritesOptions` |
| `TexturedSpritesMakeBaseSpriteArgs`, `AnimatedSpritesMakeBaseSpriteArgs` | `QuadBaseArgs` |
| `TexturedSpritesPool`, `AnimatedSpritesPool` | `VertexObjectPool<TexturedSprite>`, `VertexObjectPool<AnimatedSprite>` |
| `BaseSprite`, `BaseSpriteDescriptor` | `QuadBase`, `QuadBase.description` |
| `TexturedSpriteDescriptor`, `AnimatedSpriteDescriptor` | `TexturedSpriteKind.description`, `AnimatedSpriteKind.description` |
| `material.rotationNode = node` and the other node setters | a feature of your own in the slot (see "Writing a feature" in `docs/sprites.md`) |
| `TAttributeNode*` types, `*AttributeName` statics | — (`Node<'vec3'>` and the attribute names of the features) |

**Before**

```ts
import {TexturedSprites} from '@spearwolf/twopoint5d';

const sprites = new TexturedSprites(1000, colorMap);
sprites.material!.renderAsBillboards = true;

const sprite = sprites.createSprite()!;
sprite.setSize(32, 32);
sprite.setFrame(atlas.frame('hero'));

// later
sprites.texture = otherColorMap;
sprites.material!.renderAsBillboards = false;
```

**After**

```ts
import {BillboardPlacement, FeatureSprites, FlatPlacement, TexturedSpriteKind} from '@spearwolf/twopoint5d';

const sprites = new FeatureSprites(TexturedSpriteKind, {
  capacity: 1000,
  textures: {colorMap},
  placement: BillboardPlacement,
});

const sprite = sprites.createSprite()!;
sprite.setSize(32, 32);
sprite.setFrame(atlas.frame('hero'));

// later
sprites.setTexture('colorMap', otherColorMap);
sprites.placement = FlatPlacement;
```

**Before**

```ts
import {AnimatedSprites} from '@spearwolf/twopoint5d';

const sprites = new AnimatedSprites(1000, {colorMap, animsMap, time: 0});

const sprite = sprites.createSprite()!;
sprite.animId = anims.animId('walk');

// once the animsMap has loaded
sprites.material!.touchAnimsMap();

// every frame
sprites.material!.time = now;
sprites.update();
```

**After**

```ts
import {AnimatedSpriteKind, FeatureSprites} from '@spearwolf/twopoint5d';

const sprites = new FeatureSprites(AnimatedSpriteKind, {
  capacity: 1000,
  textures: {colorMap, animsMap},
  uniforms: {time: 0},
});

const sprite = sprites.createSprite()!;
sprite.animId = anims.animId('walk');

// once the animsMap has loaded
sprites.touchTexture('animsMap');

// every frame
sprites.setUniform('time', now);
sprites.update();
```

`TexturedSprite` and `AnimatedSprite` are types now, not classes: an `instanceof TexturedSprite` or a class that implements the old interface has no counterpart — a sprite handle is whatever `createSprite()` answers.

## [0.22.0] - 2026-09-30

The changes of this release were held back on purpose, to go out together: many of them
break the API, and the Migration Guide at the end of this section walks a project
through the upgrade.

### Added

- add `VertexObjectPool#touchVO(vo, ...attrNames)`: it marks the slot of one vertex object for upload — in the buffers behind the named attributes, or in every buffer of the pool without a name — and the next `update()` of every geometry on the pool uploads that slot and no other. It is the narrow way for an attribute with `autoTouch: false`, where `touch()` of the geometry uploads every object in use. A vertex object of another pool, a freed one and a disposed pool mark nothing, and neither does an attribute name the descriptor does not know
- add `TexturePackerFrameData#trimmed`, `#spriteSourceSize` and `#sourceSize`: the entry of a frame in the json says whether the packer cut the transparent border off, where the area that is left lies in the untrimmed sprite, and how large that sprite is. Every frame `TexturePackerJson.parse()` registers carries its entry of the json as `data`, those fields included; the `coords` of a trimmed frame stay the trimmed area. A json that carries one of the three fields in another form than TexturePacker writes it is no atlas json: `TextureAtlasLoader` and `TextureResource` refuse it
- add the `pauseOutsideViewport` option of `Display`: the display pauses while its canvas is outside the viewport and runs again once the canvas is back in view, watched through an `IntersectionObserver` on the canvas. Leaving and coming back emit `OnDisplayPause`, then `OnDisplayRestart` and `OnDisplayStart`, as a hidden tab does. The observer reports asynchronously, so a display whose canvas is out of view at the start takes one of two ways: a first report that lands before the display starts — often while `start()` still waits for the renderer — sends it straight into the pause with `OnDisplayPause`, and `OnDisplayInit` and `OnDisplayStart` follow once the canvas comes into view; a first report that lands after the start lets the display start first and pauses it. The option is off by default, is read once by the constructor, stays with the display instead of reaching `createRenderer`, and does nothing where `IntersectionObserver` does not exist
- the generated `get…()` method of an attribute takes an optional target — a typed array or a plain array — writes the attribute's values into it and answers the target, without allocating anything; without a target it answers a new typed array as before. A target shorter than the attribute throws a `RangeError` and is left unchanged. `VOAttrGetter` carries both call signatures
- add `CameraBasedVisibility#pointsOnPlane`: the points where the probe rays of the view frustum met the map plane, in probe order. It is empty for a recomputation in which the camera looked past the plane, and its first entry is the point `pointOnPlane` carries. The `Vector3`s belong to the visibility and are written again on the next recomputation. `CameraBasedVisibilityHelpers` marks each of them, the first one as before and the further ones smaller and in blue
- add the `VOBufferPool#isAttachedToGeometry` getter: it is `true` while at least one geometry has built `THREE.BufferAttribute`s on top of the pool's buffers, and answers up front whether a `resize()` will go through. It is `false` on a disposed pool, which has no buffers left for a geometry to read, whether or not one still holds it — the bookkeeping underneath is left as it is, so a geometry that gives the pool up afterwards still counts down correctly
- add `AnimatedSpritesMaterial#touchAnimsMap()`: re-reads the `animsMap` texture. It builds the animation lookup anew once the texture has got its first image, or has changed its kind; an image the texture already had replaced by one of another size goes into the measures the lookup reads, and nothing is built
- export the `AnimatedSpritesMaterialParameters` interface: a consumer can name the option type of the `AnimatedSpritesMaterial` constructor, as with every sibling material
- add the `TAttributeNodeVertexPosition` type, `Node<'vec3'>`, for the vertex position of the unit quad a sprite is drawn from: `TexturedSpritesMaterial#vertexPositionNode`, and with it that of `AnimatedSpritesMaterial`, is typed by it, beside `TAttributeNodeInstancePosition` for the position of the sprite
- export 28 types that stood in public signatures without being nameable from outside — a consumer can now write the type of a value the library hands out, instead of inferring it. Among them `InputControlBase`, `FrameLoop`, `DisplayEventListener`, `TileBox`, `Quadrant`, `IChunkQuadTreeChildNodes`, `StringDataIdsChunk2DParams`, `Uint32DataIdsChunk2DParams`, `StageItem`, `AnimName`, `TextureAtlasArgs`, `TextureAtlasFrameName`, `NamedTextureAtlasArgs`, `TextureResourceSubTypeMap`, `MapTuple`, `MapSubTypes` and `TouchInstancedBuffersType`. The loader callback types keep their meaning under clearer names: `PowerOf2ImageLoadCallback`, `TextureAtlasLoadCallback`, `TextureImageLoadCallback`, `TileSetLoadCallback` and their `…ErrorCallback` siblings
- add `Display#isDisposed`: `true` once `dispose()` has run, so a caller holding a display it did not create has a question it can ask
- add the `evictMissing` option to `TextureStore#parse()` and `TextureStore#load()`, carried by the exported `TextureStoreParseOptions`: with `{evictMissing: true}` a parse disposes and removes every resource the new data no longer names and whose `refCount` is 0. `refCount` counts the live `TextureStore#on()` subscriptions of a resource — a value fetched through `TextureStore#get()` does not raise it, because that promise gives its subscription up as it settles, so a texture sitting in a material counts for nothing here; a caller who wants to keep such a value keeps a subscription as well. The option defaults to `false`, which keeps every resource until `TextureStore#clearUnused()` is called — `clearUnused()` still sweeps the whole store, `evictMissing` only the resources that fell out of the data
- add the static `FrameLoop.resetRAF()`: it drops the rAF drivers all `FrameLoop`s of the module share, so the next loop starts on a fresh frame counter and an unmeasured fps — for test files that build several loops in one worker
- add `StageRenderer#isDisposed`: `true` once `dispose()` has run, so a caller holding a renderer it did not create has a question it can ask
- add `Canvas2DStage#dispose()` and `Canvas2DStage#isDisposed`: the stage releases the sprite material, the blank texture the material starts out with, the texture it built last from the canvas, and the `StageRenderer` and the `Stage2D` it built in its constructor — everything it created itself. The `WebGPURenderer` and a canvas handed to the constructor belong to the caller and are left as they are, and the geometry every `THREE.Sprite` of the module shares is not this stage's to release. A `dispose` event goes out to every subscriber before the stage stops listening. A listener of the `dispose` event that throws does not hold up the teardown: every subscriber hears the event, the instance is torn down completely, and the error reaches the caller afterwards — one unchanged, several as an `AggregateError`. That holds for the `dispose` listeners of its `StageRenderer` and its `Stage2D` as well, for the `OnStageRemoved` listeners of its `StageRenderer`, and for the release of the pass node of its `Stage2D`. Three parts contribute one error each at most — the `dispose` listeners of the stage, `StageRenderer#dispose()` and `Stage2D#dispose()`; when more than one of them throws, the `AggregateError` carries their errors in this order, each as it was thrown — an `AggregateError` itself when more than one listener of its event threw, when more than one part of the teardown of the `StageRenderer` threw, or when both the listeners of the `Stage2D` and the release of its pass node threw. Afterwards `isDisposed` is `true`, `texture` answers `undefined`, and `render()`, `setCanvasSize()`, `setContainerSize()`, a write to `fit` and a second `dispose()` do nothing. The rules behind this are written down in [docs/resource-lifecycle.md](https://github.com/spearwolf/twopoint5d/blob/main/packages/twopoint5d/docs/resource-lifecycle.md)
- add the parameters `now`, `deltaTime` and `frameNo` of `Canvas2DStage#render()`: the stage hands them to `stageRenderer.updateFrame()` before it draws; without them it counts frames and measures time with a clock of its own. `OnStageFirstFrame` and `OnStageUpdateFrame` reach the listeners of `canvasStage.stage` this way, and a stage without a camera warns after 100 frames. Whoever called `stageRenderer.updateFrame()` next to `render()` leaves that call out
- add `InputControlBase#dispose()` and `InputControlBase#isDisposed`: `dispose()` takes every listener the control put on a host back off again — the hosts themselves are handed in and stay the caller's — and puts the control out of service. Afterwards `isDisposed` is `true`, `isActive` is `false`, and the control cannot be brought back: `subscribe()`, a write of `true` to `isActive` and every `addEventListener()` of a subclass do nothing. `destroyAllListeners()` is unaffected and stays what it is, a reset after which a control takes listeners again. The rules behind this are written down in [docs/resource-lifecycle.md](https://github.com/spearwolf/twopoint5d/blob/main/packages/twopoint5d/docs/resource-lifecycle.md)
- add the `error` event of `Display`, the `Display#onError()` shorthand and the exported `OnDisplayError` constant: a renderer that does not come up reports the reason through it. The event is retained, so a listener attached after the failure — the normal case, since the constructor returns before the renderer is ready — is told about it as well
- add `TextureFactory#loadAsync()` and the `TextureLoadOptions` object `TextureFactory#load()` takes in front of its texture classes. `loadAsync(url, textureClasses?)` gives back the promise of the three.js loader and applies the classes to the texture it resolves with, so a load that fails rejects. `load(url, {onError}, ...classNames)` reports the same failure through the callback it is given; without options it is the call it always was. The options carry that one callback: three.js reports no progress for a texture load, because `TextureLoader` passes the progress callback on to `ImageLoader`, which never calls it
- add `FrameBasedAnimations#hasAnimation()`: whether an animation is registered under a name. It is the question to ask before `animId()` when the name comes from outside
- add a `RegExp` form to the `frameNameQuery` of `FrameBasedAnimations#add()`: beside a string pattern it takes a regular expression — both forms `TextureAtlas#frameNames()` accepts, and both narrow the animation to the frames whose names match
- add a shared image cache to `TextureStore`: resources that name the same `imageUrl` are served by one fetch for as long as at least one of them wants it. What is shared is the image and not the texture — every resource applies its own texture classes and owns the `Texture` it built. The entry goes as the last resource lets go of it, so a resource created afterwards fetches the image again, and a load that failed is not kept either
- export `DependencyShape`, `DependencyValues` and `DependencyDeclaration`: the three types around the `Dependencies` type parameter. `DependencyShape` is the constraint a shape satisfies — any object type does, a named `interface` as much as a `type` alias. `DependencyValues<Shape>` is what `update()`, `equals()` and `changed()` take: every key of the shape optional, and each free to carry `null`. `DependencyDeclaration<Shape>` is one entry of the list the constructor takes, and the type to write a declaration list down with wherever it does not go into the constructor call inline
- add the `'texture'` value to the `source` field of `TextureResource`'s `error` event: a failure behind an image that already loaded — texture creation itself, or any value derived from it, such as an atlas or a tile set — reports `{source: 'texture', id, error}`, naming the resource instead of a url that never failed. A subscriber that throws while the resource publishes what it loaded is reported the same way, and the value stays published
- add the `keys` option and the `PanControl2D#keys` field: the `KeyboardEvent.code` of the keys for up, down, left and right, `['KeyW', 'KeyS', 'KeyA', 'KeyD']` by default — the keys at the WASD position, whatever the keyboard layout labels them
- add `Stylesheets.retainRule()` and `Stylesheets.releaseRule()`: a rule that several users share, counted per root. It installs like `installRule()` and leaves the stylesheet when the last user gives it back, unless `installRule()` put it there as well. A release without a retain, or in a root the module never wrote to, does nothing
- add `Stage2D#dispose()` and `Stage2D#isDisposed`: `dispose()` releases the pass node the stage built for itself and the render target behind it — the one thing it creates. The scene, the camera and the projection were handed in and stay the caller's: a `THREE.Scene` has nothing to release, and a camera has no `dispose()`, the one the projection created as little as one assigned to `camera`. A `dispose` event goes out to every subscriber before the stage stops listening. A listener of the `dispose` event that throws does not hold up the teardown: every subscriber hears the event, the instance is torn down completely, and the error reaches the caller afterwards — one unchanged, several as an `AggregateError`. An error from releasing the pass node reaches the caller as well: on its own unchanged, together with that of the listeners as an `AggregateError` of the error of the listeners and that of the release, in this order — the first an `AggregateError` itself when more than one listener threw. Afterwards `isDisposed` is `true` and `asPassNode()` throws an error naming the class and the state, while `renderTo()`, `updateFrame()`, `resize()`, `updateProjection()`, a write to `projection` or `camera` and a second `dispose()` do nothing. Nothing is reset: `scene`, `camera`, `projection`, `containerWidth`, `containerHeight`, `width`, `height`, `name`, `needsUpdate` and `isFirstFrame` answer with the values the stage was left with. Of these, `scene`, `name`, `needsUpdate` and `isFirstFrame` still take new ones — a write to `scene` goes through and has no effect, since the stage no longer builds a node from it. The rules behind this are written down in [docs/resource-lifecycle.md](https://github.com/spearwolf/twopoint5d/blob/main/packages/twopoint5d/docs/resource-lifecycle.md)
- add `dispose()` to `IMap2DVisibilitorHelpers`, and `dispose()` plus `isDisposed` to both implementations, `CameraBasedVisibilityHelpers` and `RectangularVisibilityAreaHelpers`: `dispose()` takes the helper set out of the scene graph and releases the geometry and the material of every node it built — the only things a helper set owns. The scene it was handed, the visibility and the visibility area it reads belong to the caller and are left as they are. Afterwards `isDisposed` is `true`, `show` answers `false`, and a write to `show`, `add()`, `remove()`, `update()` and a second `dispose()` do nothing. The rules behind this are written down in [docs/resource-lifecycle.md](https://github.com/spearwolf/twopoint5d/blob/main/packages/twopoint5d/docs/resource-lifecycle.md)
- add the two optional parameters of `VertexObjectBuffer#touch(fromIdx?, toIdx?)`: they mark the objects `fromIdx` … `toIdx` as written in every buffer, for a caller that knows which of them it wrote to. Without arguments every object of the buffer counts as written, which is what a caller that cannot say more has to state
- add `VertexObjectBuffer#touchBuffer(bufferName, fromIdx?, toIdx?)` and `VertexObjectBuffer#pickUpDirtyRange(bufferName, seenSerial, usedCount)`: `touchBuffer()` marks a range of objects as written in the one named buffer, where `touch()` marks it in all of them, and a name the buffer does not know marks nothing. `pickUpDirtyRange()` answers what a consumer that last saw `seenSerial` has left to upload of that buffer — the object range it recorded, capped at the slots in use, `null` when the buffer has not moved on, and every object in use for a consumer further behind than the range reaches
- add `cloneVertexObjectDescription()` and the `VertexAttributeUsageOverrides` type it takes to the public api of the `vertex-objects` module: it copies a vertex object description, optionally giving named attributes another usage type, and its `alias` option carries such an entry over to the further names the description knows those attributes by. The copy owns its structure — the description, every attribute description in it, their `components`, the `indices` array and the `methods` object are new objects — while `basePrototype` and each individual method are shared
- add `noTileCapacity` (map2d): what `IMapTileFactory#createTile()` answers when the factory has no room for another tile right now. It is a registered symbol, `Symbol.for('twopoint5d:IMapTileFactory.noTileCapacity')`, so two copies of the library in one page answer with the same one
- add the `{copy: true}` option to `VOBufferPool#toBuffersData()`: it hands out arrays the pool does not hold, `typedArray.slice()` of its own. That is the way to transfer buffers through `postMessage`, or to build a second pool that stays independent of this one — without it, every array is the pool's own, shared by reference with whatever takes the result in
- add `Stylesheets.getSheet()`: the stylesheet of the document or shadow root that `root` stands for — the sheet `getGlobalSheet()` answers, under the name of what it is
- add an optional `out` array to `Map2DSpatialHashGrid#findWithin()` and `#getTiles()`: it is emptied, filled with every renderable within once and handed back, empty rather than `undefined` when nothing lies within, and the query allocates nothing. The order of the renderables is not defined. Without it both answer as before, with a new set or `undefined`
- add the `baseUrl` option of `TextureStoreParseOptions`: the url the relative `imageUrl`, `atlasUrl` and `overrideImageUrl` of the catalog items are resolved against. `TextureStore#load()` sets it to the url it fetches; a caller who fetches the json itself and hands it to `parse()` passes it there
- add `isTextureOptionClass()`: whether a name is one of the `TextureOptionClasses` a `TextureFactory` applies — the question for names out of json
- `TexturePackerJson.parse()`, and with it `TextureAtlasLoader` and the atlas resources of `TextureStore`, reads the "JSON Array" format of TexturePacker as well as the "JSON Hash" format: a frame is named by its `filename`. The frame type of the array is the exported `TexturePackerArrayFrameData`, and `isAtlasJsonResponse()` lets both formats through and refuses a `rotated` that is no boolean
- a rotated frame (`rotated: true`) of a TexturePacker json becomes `TextureCoords` over the area it takes in the sheet, `frame.h` wide and `frame.w` high, with `FLIP_DIAGONAL | FLIP_VERTICAL`, which turns it back when it is drawn. `TexturePackerFrameData` carries the optional `rotated`. The class documentation of `TextureCoords` says how the three flip bits lay a rectangle down and how a lookup reads it
- add `TextureCoords#getTexCoords(target?)`: `s`, `t`, `u` and `v` in one walk up the parents, where each getter walks on its own. Without a `target` it answers a new tuple; with a typed array or a plain array it writes the four values to the indices 0 to 3 and answers the `target`, without allocating. A `target` shorter than four values throws a `RangeError` and stays unchanged
- add the option `flipDiagonal` of `colorFromTextureByTexCoords()`: a node above 0.5 swaps the two components of the lookup, the lookup `TextureCoords` describes for a frame with `FLIP_DIAGONAL`; without the option the lookup swaps nothing
- add the instance attribute `texFlipDiagonal` of `TexturedSprite` and `TileSprite`: `1` for a frame with `FLIP_DIAGONAL`, `0` otherwise, written by `TexturedSprite#setFrame()` and `TileSpritesFactory#createTile()` together with the tex coords, and taking the usage the `attributeUsage` of a `TexturedSpritesGeometry` names for `texCoords`. `TexturedSpritesMaterial#texFlipDiagonalNode` puts another node in its place; `TexturedSpritesMaterial.TexFlipDiagonalAttributeName`, `TileSpritesMaterial.TexFlipDiagonalAttributeName` and the type `TAttributeNodeTexFlipDiagonal` name it
- add the instance attribute `texTrim` of `TexturedSprite` (the fields `trimLeft`, `trimTop`, `trimRight` and `trimBottom` and `setTexTrim()`): the margins a packer cut off a trimmed frame, as fractions of the untrimmed sprite, written by `TexturedSprite#setFrame()` out of `spriteSourceSize` and `sourceSize` of the frame data and 0 at every side for an untrimmed frame. `TexturedSpritesMaterial` moves the corners of the quad by them, so a trimmed frame lies where its untrimmed sprite has it and the quad stands for the untrimmed sprite. The corners move by the measure of the unit quad both sprite geometries build by default; a base quad of another side length is moved by that measure all the same. `TexturedSpritesMaterial#texTrimNode` puts another node in place of the attribute; `TexturedSpritesMaterial.TexTrimAttributeName` and the type `TAttributeNodeTexTrim` name it. An animation that `FrameBasedAnimations#add()` builds from a `TextureAtlas` carries the margins of its frames into the `animsMap`, and `AnimatedSpritesMaterial` lays the quad by them
- add `TextureResource#activate()`: it registers the effects of the resource and fetches nothing by itself
- add `TextureStore#loadAsync()`, the static `TextureStore.loadAsync()` and `TextureStoreLoadOptions` with its `signal`. The instance method resolves with the store once the catalog has parsed. It rejects on a fetch that fails, a response that answers with a status, a body that is no JSON and a `parse()` that throws — each of them goes out as an `error` event as well —, with an `AbortError` once `signal` aborts, and with the error of a disposed store once `dispose()` cuts it short; an item that builds no resource and a texture class name no `TextureFactory` knows stay `error` events, and the promise resolves. Once the parse has begun the load is done: a listener inside `parse()` that aborts `signal` or disposes the store leaves the promise resolving with the store. An `error` listener that throws while it hears one of the four failures that reject does not change how the promise settles: every listener hears the event, and eventize reports the throw on the console. On a disposed store it rejects right away and fetches nothing. The static method builds a store for the attempt, counts every error the attempt reports as a failure — nobody can listen to that store before the method returns it —, names the url, the item or, for a texture class in `defaultTextureClasses`, the url of the catalog in its rejection, and disposes the store before it rejects
- add `TextureStore#getAsync()`: it answers as `get()` does, and its messages name `getAsync()`
- add `TextureOptions#anisotropy`, counted as three.js counts it — 1 is none, and a value below 1 counts as 1 —, and the texture classes `anisotropy`, `anisotropy-2`, `anisotropy-4` and `no-anisotropy`. `TextureFactory#getOptions()` answers the anisotropy under both keys, `anisotropy` counted from 1 and `anisotrophy` from 0
- add the construction and the ownership of `TexturedSprites` to `AnimatedSprites`: it takes a capacity, `AnimatedSpritesGeometryParameters` or an `AnimatedSpritesGeometry`, and `AnimatedSpritesMaterialParameters` or an `AnimatedSpritesMaterial`, and builds what it is not handed. `AnimatedSprites#createSprite()`, `#freeSprite()` and `#spritePool` take a sprite from its pool, give one back and name the pool; after `dispose()` the first and the last answer `undefined` and `freeSprite()` does nothing
- add `AnimatedSpritesGeometryParameters` with `capacity` and `attributeUsage`: the attributes of an `AnimatedSpritesGeometry` that take another usage type, by their names or by `size` for `quadSize` and `position` for `instancePosition`. Animated sprites that stand where they are take `{static: ['position']}` and upload a sprite through `VertexObjectPool#touchVO()` when it moves. A geometry without `attributeUsage` shares its descriptor and the prototype of its sprites with every such geometry
- add the types `AnimatedSpritesPool`, `AnimatedSpritesBasePool` and `AnimatedSpritesMakeBaseSpriteArgs`, and `AnimatedSpritesGeometry#isAnimatedSpritesGeometry`
- add `prepareSpriteFrame()`, `PreparedSpriteFrame` and `TexturedSprite#setPreparedFrame()`: `prepareSpriteFrame()` works out once what `setFrame()` writes for a frame — tex coords, diagonal flip and trim margins —, and `setPreparedFrame()` copies those nine numbers into a sprite. The prepared frame is a snapshot; a frame whose `coords` or `data` change afterwards is prepared again
- add `CameraBasedVisibility#maxVisibleTiles`: the most tiles one recomputation takes into the visible set, 10 000 unless set otherwise — the ones nearest to the camera. `Infinity` turns the limit off; anything but a whole number above 0 or `Infinity` throws a `RangeError` and leaves the value as it was. A new value recomputes on the next `computeVisibleTiles()`, as a new `frustumBoxScale` does
- add an optional `target` to `Map2DTileCoordsUtil#getTileCoords()` and `#computeTilesWithinCoords()`: the tuple or the object handed in gets every field of the answer and is returned, and the call allocates nothing. Without a `target` the answer is a new tuple or object
- add `IMap2DVisibleTiles#serial`: it names the recomputation a result comes from. A visibilitor that hands back the result of its last recomputation as it stands — the same tiles, the same `offset`, nothing to create or to remove — answers the `serial` it answered then, and every recomputation answers one it has not answered before. `CameraBasedVisibility` sets it to its `serial`, and `RectangularVisibilityArea` counts its recomputations for it. A result without it counts as a new one
- add `IMap2DTileRenderer#hasPendingTiles` and `Map2DTileRenderer#hasPendingTiles`: whether the renderer wants the next update cycle even if the tile set it was last handed has not changed, because it does not hold that tile set as its last cycle laid it out — tiles its factory answered `noTileCapacity` for, every tile after `clearTiles()`, and whatever `addTile()`, `reuseTile()` or `removeTile()` changed outside an update cycle. `Map2DTileRenderer` answers `true` from such a call up to the `endUpdatingTiles()` of the next cycle, `true` while an update cycle is open — also one a throw broke off, in `endUpdatingTiles()` as well — and `false` once `dispose()` has run; a renderer that leaves the member out goes through every update cycle
- add an optional `out` to `ChunkQuadTreeNode#findChunksAt()`: the chunks that hold data at the point are appended to it, from the node down to the leaf the point lies in, and it is returned. The query walks down the tree and allocates nothing with an `out`
- add `BakeTextureOptions#maxTextureSize` and `#renderer`: `FrameBasedAnimations#bakeDataTexture()` builds a data texture at most as wide as `maxTextureSize`, else as the limit of the device of `renderer` — `maxTextureDimension2D` of a WebGPU device, `MAX_TEXTURE_SIZE` of a WebGL2 context —, else as `FrameBasedAnimations.MaxTextureSize`. A renderer that has not been initialized names no limit, and a `maxTextureSize` that is no whole number of 1 or more throws a `RangeError`
- add `Chronometer#rawDeltaTime` and the field `rawDeltaTime` of `DisplayEventProps`: the delta between the previous and the current time with the pauses subtracted, before `maxDeltaTime` cuts it — equal to `deltaTime` as long as `maxDeltaTime` is `0` or not exceeded. `Display#getEventProps()` fills it from its chronometer
- add the event `OnStageAfterSceneChanged` of `Stage2D`, with the types `StageAfterSceneChangedArgs` and `IStageAfterSceneChanged`: every change of `Stage2D#scene` emits it with the scene it replaced
- add `IProjection#getScaleFactor(distanceToCamera)` and both implementations: how many times larger something at that distance from the camera appears than on the projection plane — `D / distanceToCamera` for `ParallaxProjection`, with `D` its `distanceToProjectionPlane`, and `1` for `OrthographicProjection`. Add `ParallaxProjection#getParallaxFactor(distanceToCamera)`: `1 - distanceToCamera / D`, `1` at the camera and `0` on the projection plane — the factor a plane at that distance is carried along with; it is not part of `IProjection`. See the Migration Guide
- export the `ProjectionViewRect` type, what `IProjection#getViewRect()` answers
- add `StageRenderTargetPool` and `StageRenderer#internalTargetPool`: renderers of the same size whose pipeline samples the internal target — a `pipeline` without `buildOutputNode` that is not a `RootRenderPipeline` — share that target through one pool. A renderer borrows it for one draw and gives it back once its pipeline has run, so renderers drawn one after another draw through the same target, and one that draws during the draw of another gets its own. The pool lends a target only for the exact width, height, `type` and `samples` it was built with and releases its free targets before it builds a new one — one pool per size. The pass-target a composing parent samples is not pooled. The pool belongs to the caller: `StageRenderer#dispose()` leaves it alone
- add `createBloomOutputNodeBuilder()` and the `OutputNodeBuilder` and `BloomOutputNodeBuilderOptions` types: a ready-made `StageRenderer#buildOutputNode` that composes the pass of every stage additively, as `RootRenderPipeline` does, and adds the bloom of three.js over that composition on top, with the `strength`, `radius` and `threshold` of `bloom()`. Neither the renderer nor `RenderPipeline` releases an `outputNode` a rebuild replaces; the builder releases the bloom node of its previous call once the next output node stands, and the last one on `dispose()`. The builder belongs to the caller: `StageRenderer#dispose()` leaves it alone, a `StageRenderer` refuses one that has been disposed, and a disposed builder throws when it is called. Give every renderer a builder of its own
- export the event names of `Stage2D`, `StageRenderer`, `Canvas2DStage` and `PanControl2D` as constants with an interface for their payload, as the other events of the library have them: `OnStageDispose` (`IStageDispose`) for the `dispose` event of `Stage2D` and `StageRenderer`, `OnCanvas2DStageResize`, `OnCanvas2DStageRender` and `OnCanvas2DStageDispose` (`ICanvas2DStageResize`, `ICanvas2DStageRender`, `ICanvas2DStageDispose`), `OnPanControl2DUpdate`, `OnPanControl2DHideCursor` and `OnPanControl2DRestoreCursor` (`IPanControl2DUpdate`, `IPanControl2DHideCursor`, `IPanControl2DRestoreCursor`) with `PanControl2DUpdateProps`. The values are the event names the classes emit, so a subscription by name keeps working. Add `PanControl2D#onUpdate()`, `#onHideCursor()` and `#onRestoreCursor()`: each subscribes a listener to its event and returns the function that takes it off again; on a disposed control they subscribe nothing
- add lookbook demo `stage-projections.astro` — one scene under `OrthographicProjection` and `ParallaxProjection` side by side, moving so the parallax shows, with the `fit` of both switched in one place
- add `@types/three` as an optional peer dependency (`~0.185.4`): a TypeScript consumer learns which types fit the library, a JavaScript consumer installs nothing. See the Migration Guide

### Changed

- the error `StageRenderer#renderTo()` throws for a stage without `asPassNode()` names the call and both setups that compose — a pipeline with `buildOutputNode` and a `RootRenderPipeline`
- perf the writes a pool collects between two `update()` calls go up in up to eight disjoint ranges per buffer: freeing an object in the middle of a pool and spawning one uploads those two slots and nothing between them. More than eight ranges join where the gap between two of them is smallest
- an `update()` whose writes all lie beyond the objects in use uploads nothing, and no attribute is handed an update range with a `count` of 0
- `touch()`, `touchAttributes()` and `touchBuffers()` of `VOBufferGeometry` and `InstancedVOBufferGeometry` mark for the next `update()`: the version of the attribute moves on there, and a pool without an object in use uploads nothing. Every argument of `touch()` counts on its own, so a later `{static: false}` leaves an earlier `{static: true}` standing. `touch()` resolves its names and plain usage types itself rather than through `touchAttributes()` and `touchBuffers()`, so an override of those two does not see them; a `{base, instanced}` argument of `InstancedVOBufferGeometry#touch()` goes through `touchBuffers()`
- perf `update()`, `touch()` and `VertexObjectPool#touchVO()` allocate nothing of their own once a frame loop has settled; three's `addUpdateRange()` builds one `{start, count}` per range it is handed, which after a render — three empties the ranges as it uploads them — is at least one per buffer with `autoTouch` and frame. A geometry keeps its attribute arrays in step with its pools by comparing the arrays buffer by buffer
- every attribute of a vertex object buffer takes a whole number of 4 bytes per vertex, which reaches `float16` and the 8- and 16-bit types alone: an attribute whose values do not end on a 4-byte boundary gets padding elements behind them, the `offset` of the attributes after it in the same buffer and the `itemSize` of the buffer grow by that padding, and a buffer of one attribute with padding reaches the geometry as an `InterleavedBuffer` (`InstancedInterleavedBuffer` on the instanced route). three's WebGPU backend then pads no buffer on an upload, and a render pipeline takes the offsets of interleaved 8-bit, 16-bit and `float16` attributes. The arrays `toBuffersData()` hands out for such layouts are longer by the padding. See the Migration Guide
- perf a vertex object from `VertexObjectPool#createVO()` or `VertexObjectPool#getVO()` is built by two plain assignments and carries `voBuffer` and `voIndex` as enumerable own properties, so a spread or `Object.assign()` copies both; the generated accessors reach the typed array of their buffer by its position in the buffer instead of by its name
- a `TextureResource` on its own — no `TextureStore` around it — builds its `TextureFactory` from its `renderer` with no texture class to start from, as the factory of a store does, and builds a new one whenever another renderer is written, with the anisotropy maximum of that renderer; a `textureFactory` written from outside stays
- the `error` a `TextureResource` reports for an animation entry that carries neither a `duration` nor a `frameRate` is the error `FrameBasedAnimations#add()` throws for it, which names the animation. `add()` refuses a name that another animation already carries and a third argument that is no `TextureAtlas`, no `TileSet` and no array of frames with an error that starts with `FrameBasedAnimations: add()` and names the animation, as every other refusal of `add()` does; the one for the third argument names the value it got
- a `Display` stands on its `FrameLoop` only while it runs: it subscribes when it starts and unsubscribes when it pauses — through `pause = true`, `stop()`, a hidden tab or, with `pauseOutsideViewport`, a canvas outside the viewport — and in `dispose()`. `display.frameLoop.subscriptionCount` is `0` before the first start and during a pause. A `FrameLoop` left without a subscriber lets go of the rAF driver of its renderer, and the driver takes its callback out of `renderer.setAnimationLoop()` once no `FrameLoop` of that renderer is left on it
- a paused `Display` lets the animation loop of its renderer rest. three runs that loop from `renderer.init()` on, on every animation frame of the page, and `setAnimationLoop(null)` only takes the callback out of it; the display stops the loop through `renderer._animation` as it goes into the pause and starts it again as it runs. A renderer without that field, and one whose loop still carries a callback when the display would stop it — that of another `FrameLoop` on the renderer, say — keep their loop running. Before the first start the loop follows `pause` as well: a `stop()` or `pause = true` stops it — one that comes while `renderer.init()` still runs stops it once the init has started it — also when that call keeps the first `start()` from starting the display, and `pause = false` or the next `start()` runs it again. A callback that is set on the renderer after the display has stopped the loop — through `renderer.setAnimationLoop()`, or through a `FrameLoop` that starts on the renderer — gets no frame while the loop stands still
- the generated `set…()` method of an attribute takes its values as declared parameters — four for up to four values (`vertexCount * size`), sixteen for up to sixteen values — so a call with separate values allocates nothing; an attribute of more values reads them through `arguments`, where an array-like allocates nothing. The call forms hold for every attribute — separate values or one array-like — and every generated setter leaves an element it is handed `undefined` for as it was
- `TexturedSprite`, `AnimatedSprite` and `TileSprite` declare their setters of at most four values with a separate-values overload as well as the tuple form; `setSize()`, `setPosition()`, `setFrame()`, `setColor()` and `TileSpritesFactory` hand their values on in a tuple they reuse, so a fractional value reaches the buffer unboxed and they allocate nothing per call
- `VertexObjectBuffer#copy()` judges the layout of both sides before the first buffer is written: the two descriptors have to state the same `vertexCount`, and every buffer pair has to share its name, its `itemSize` and its `dataType`. A mismatch throws a `RangeError` — a `TypeError` for the data type — naming the buffer and both values. A source buffer of a narrower layout used to pass the length check and land in the target at the stride of the wider one, every element of it beside the slot it belongs to. A copy that is refused leaves the target exactly as it was
- `VertexObjectBuffer#buffers` is a read-only view, `ReadonlyMap<string, Readonly<AttributeBuffer>>` — the door the geometries already closed, one floor down. Reading is unchanged and the typed arrays stay writable; what no longer compiles is a write to the map and a write to the bookkeeping of a buffer record, `serial` and the dirty fields, which is what a geometry measures its uploads against
- `VOBufferPool#fromBuffersData()` throws a `RangeError` reading `VOBufferPool#fromBuffersData(): buffersData.capacity must be the capacity of this pool, …, got …` for a snapshot sized for another pool, where it was a bare `Error` reading `Invalid buffersData capacity` that named neither the pool nor either of the two numbers. `RangeError` extends `Error`, so a `catch` that tests for `Error` is unaffected
- `VertexObjectPool#resize()` throws a `RangeError` reading `VertexObjectPool#resize(): capacity must be a non-negative integer, got …` for a capacity that is no integer of 0 or more, and the pool constructor one reading `VOBufferPool: capacity must be …` or `VOBufferPool: buffersData.capacity must be …`, depending on which way the capacity arrived. The constructor message names `VOBufferPool` for a `VertexObjectPool` as well — that is where the check lives. Both were a bare `Error` reading `Capacity must be a non-negative integer`, which said neither where it came from nor what it had been given; `RangeError` extends `Error`, so a `catch` that tests for `Error` is unaffected. The `VertexObjectBuffer` constructor answers the same kind of `RangeError`, naming itself, the value and which of the two ways it arrived
- the buffer maps of a geometry are read-only views: `VOBufferGeometry#buffers` and `#bufferSerials` answer `ReadonlyMap`, as do `InstancedVOBufferGeometry#baseBuffers`, `#baseBufferSerials`, `#instancedBuffers` and `#instancedBufferSerials`, and `#extraInstancedBuffers` and `#extraInstancedBufferSerials` hand out read-only maps of read-only maps. Writing into `bufferSerials` moved the very serial a geometry measures its uploads against and could silence them; the maps are written by the geometry alone
- `VertexObjectDescriptor#attributes` answers `ReadonlyMap` and `#bufferNames` `ReadonlySet`. Both are derived from the frozen description of the descriptor, and a write to either left the descriptor saying something its description does not
- `VertexObjectDescriptor#description` is typed `FrozenVertexObjectDescription`, the new type that says in the type system what the freeze already does at runtime: the description, its `indices`, its `attributes` record and the `components` of each attribute cannot be written to. `FrozenVertexAttributeDescription` names one attribute of it. Both are exported from the `vertex-objects` module; `VertexObjectDescription` is unchanged and keeps every consumer it has, and `cloneVertexObjectDescription()` takes the frozen form as well, so `cloneVertexObjectDescription(descriptor.description)` still compiles
- `VertexObjectDescriptor#description` is frozen, and so is everything it is made of: its `indices`, the `attributes` record, every attribute description in it and the `components` of each, and the `methods` object. A write through `descriptor.description` — an attribute's `usage` included — `descriptor.indices`, `descriptor.getAttribute(name).components` or `descriptor.methods` throws a `TypeError`, so nothing can change a descriptor behind the checks its constructor ran. `VertexObjectDescriptor#indices` answers `readonly number[]` and `VertexAttributeDescriptor#components` `readonly string[]`. `basePrototype` and the individual functions of `methods` are not frozen — they are behaviour the descriptor shares, not structure it owns
- an upload that comes out of a pool having written something carries only the objects that were written: `createVO()`, `freeVO()` over the swap path, `createFromAttributes()` and the `copy*` methods of `VertexObjectBuffer`. A spawn in a large, mostly static pool therefore costs the vertices of the one new object instead of every buffer of the pool over its whole area in use. An attribute that uploads through `touch()` or `autoTouch` still carries every object in use — the generated setters do not say what they wrote — and a geometry that sat out the frames in between gets the whole area as well, because what happened before the recorded range began is written down nowhere. An `update()` that no render follows leaves its range standing on the attribute, and the next one takes it along rather than replacing it
- `InstancedVOBufferGeometry#attachInstancedPool()` uploads the static buffers of the new route and leaves the routes that were already on the geometry alone. Each route owes its own first upload; one arriving late puts none of the others back in debt
- `AttributeBuffer` carries `dirtyFrom`, `dirtyTo`, `dirtySince` and `pickedUpSerial` next to `serial`: the object range written since the range began, the serial it began at, and the highest serial a consumer has taken a range for. Code that builds such a record itself has to fill them
- `TexturedSpritesGeometryParameters#attributeUsage` takes `Omit<VertexAttributeUsageOverrides, 'alias'>`. The shape is the same as before, so this is no breaking change, but the type now stands under a name a caller can write down. `alias` is left out because the geometry sets the aliases of the sprite layout itself
- `map2d` exports its interfaces as types, `export type *`, as every other module does
- `new FixedFrameLoop(display)` throws when the display handed to it has been disposed, with a message naming the class and the state. A loop over such a display subscribes to an emitter that never fires again: it reports `isDisposed === false`, emits neither `OnTick` nor `OnRender` and never disposes itself, because the `OnDisplayDispose` it waits for has already gone out. `Display#isDisposed` is the question to ask wherever a loop is built from a display that belongs to someone else
- change a `tileWidth` or `tileHeight` that is not a finite number above 0 into a `RangeError` naming class, property and value, thrown where the value is set: the constructors and setters of `Map2DTileCoordsUtil`, `Map2DTileStreamer` and `Map2DSpatialHashGrid`, and through the streamer also `Map2D#tileWidth` and `#tileHeight`. Every mapping from 2D coordinates to tile coordinates divides by these two, and a grid of 0 carried `±Infinity` and `NaN` tile indices into the visibilitors, where the map went on rendering nothing without a word. The default grid of `Map2DTileStreamer` and `Map2DSpatialHashGrid` is 1x1, the one `Map2DTileCoordsUtil` has always had. A value that is a string is quoted in the message — `got "16"` — as `TileSet` quotes it
- change a `width` or `height` of `RectangularVisibilityArea` that is neither 0 nor a finite number above 0 into a `RangeError` naming class, property and value, thrown by the constructor and the setters; 0 stays the switch that turns the area off. A value that is a string is quoted in the message
- `Map2DTileRenderer#addTile()` writes on the tile it already holds for a coordinate, through `IMapTileFactory#updateTile()`, instead of replacing it with a new one. The tile a renderer holds is a slot it owes the factory, and only `removeTile()`, `clearTiles()` and `dispose()` give one back
- `Stage2D#asPassNode()` hands the same node back for as long as `scene` and `camera` stay what they were, and releases the node built for the pair before it — and the render target behind that node — on the next `asPassNode()` after either of them has changed, or in `dispose()` if none comes. The node belongs to the stage and goes with its `dispose()`; a stage added to two `StageRenderer`s gives both the very same node, one that renders its scene once per frame and whose result both of them read
- a `resize()` whose width or height is not a finite number above 0 leaves the view, the camera and `needsUpdate` as they are — the rule the projections already judge a container by, now also in `Stage2D` and in the pass-node composition of `StageRenderer`. A `needsUpdate` that was set stays set, so the next `updateProjection()` for a container with an area still carries it out
- `StageRenderer#renderOrderArray` answers from the first access on with the split `renderOrder` — without a prior write to the `renderOrder` setter that means `['*']`. The order stages render in does not change
- `TextureAtlas#add()` refuses a frame name that is already taken and throws an error naming it; the atlas keeps the frame it registered under that name, and the refused frame is not added. A name belongs to exactly one frame, as it already did in `FrameBasedAnimations#add()`
- an animation built from a `TextureAtlas` takes the frames carrying a string name, in the order a numeric collation of those names puts them: `walk.2` runs before `walk.10`, so a sequence numbered without padding plays as it reads. Names that collation ranks equal — `walk.01` beside `walk.1` — keep the order the atlas registered them in. Frames registered under a symbol stay out — a symbol has no place in an ordered sequence, and an atlas that holds one can be turned into an animation as a whole
- `FrameBasedAnimations#animId()` throws an error naming the animation that is missing. The id goes straight into a typed vertex-object buffer, where an absent value would quietly become `NaN` and the sprite reading it would go invisible; `hasAnimation()` is the way to test a name first
- an animation entry of a `TextureResource` whose timing does not let the animation be built — neither `duration` nor `frameRate`, or a `frameRate` of 0 — or whose frames come out empty — a `frameNameQuery` that matches nothing, an empty tile range — is skipped and reported through the same `error` event as an entry of the wrong shape, with `{source: 'frameBasedAnimations', id, animation, error}`. Every other entry of the map is registered all the same
- `TextureAtlasLoader` checks the response of an atlas url against the shape of a texture packer json before it reads it, and it checks as deep as it reads: every frame entry carries a `frame` with four numbers, and `meta.size` carries `w` and `h` as numbers. A response that is none reaches the error callback — and `loadAsync()` rejects — with a message naming the url, and no image is fetched for it. The image url is a question of its own: a json that names none is refused the same way, unless an `overrideImageUrl` says where the image is. The `meta` handed to the caller names the image the texture was built from, so `meta.image` carries the `overrideImageUrl` wherever one was given
- `imageCoords`, `atlas`, `tileSet`, `texture` and `frameBasedAnimations` of `TextureResource` are read-only. They are what the effects of `TextureResource#load()` produce out of the values that were written to the resource; the class documentation says which properties are input and which are output
- `TextureResource#atlasUrl`, `#atlasJson`, `#overrideImageUrl` and `#tileSetOptions` belong to one kind of resource each and throw a `TypeError` naming resource, kind and property when they are written on another kind. On a disposed resource a write to any of them still does nothing
- `TextureResource#imageUrl` is input on an image and a tile set resource and output on an atlas resource, where it follows `overrideImageUrl ?? atlasJson.meta.image`. A write on an atlas resource throws a `TypeError` that names the resource and points at `overrideImageUrl` — the way to send such a resource to another image without leaving its atlas behind on the one before. On a disposed resource the write does nothing, as with every other setter
- an image or a tile set `TextureResource` whose `imageUrl` is cleared — directly, or by a `TextureStore#parse()` whose tile set item carries none — takes back its `imageCoords`, its `texture` and what was built from them: the `tileSet`, its `atlas` and the `frameBasedAnimations`. It releases the texture it built. The getters answer `undefined`, the retained events are cleared, and a later `TextureStore#on()` or `TextureStore#get()` waits for the next image. A `textureFactory` that is cleared takes nothing back. An atlas `TextureResource` whose `atlasJson` names no image, with no `overrideImageUrl` to fall back on, has no `imageUrl` either and takes back its `imageCoords`, its `texture`, its `atlas` and the `frameBasedAnimations` the same way
- change the return type of `TextureStore#load()` to `Promise<TextureStore>`. It resolves with the store once the attempt is over and never rejects: every failure along the way goes out as an `error` event. Resolving says the attempt is done, not that it worked — `whenReady()` is what answers that
- `TextureStore#on()` delivers only values that are there: a subtype that is cleared and announces it does not reach the callback, and for several subtypes the callback waits until each of them has a value again. `TextureStore#get()` inherits this and cannot resolve with an `undefined` where its type promises a value. For several subtypes the callback is called once per tuple: the values that belong together change in one go, and a tuple in which every value is the one the last call carried is not delivered again
- both fetch paths check the status of the response before they parse it: `TextureStore#load()` for the catalog and the atlas effect of `TextureResource` for the atlas json. A response that answers with a status becomes an `error` event carrying the new `status` field — `source: 'fetch'` at the store, `source: 'atlas'` at the resource
- `TextureStore#parse()` holds every item against what is already there before it writes the first one. Items whose type conflicts with an existing resource are collected and reported in one error that is thrown before anything is written or emitted, so a parse either runs whole or not at all. An item that names neither a `tileSet`, an `atlasUrl` nor an `imageUrl` builds no resource and says so through an `error` event with `source: 'parse'` and its `id`; the static `TextureStore.load()` rejects on it
- an animation entry of a `TextureResource` whose data does not fit the kind of resource — a frame name query on a tile set, a tile range or tile ids on an atlas, an entry that names no frames at all — is skipped and reported through an `error` event with `{source: 'frameBasedAnimations', id, animation, error}`
- an atlas and the texture beside it always describe the same image: the atlas effect of a `TextureResource` publishes only when the coordinates it builds on belong to the image its json names, the effects that derive from an image run at a higher priority than the bridges that carry the values out as events, and a subscriber of `TextureStore#on(id, ['atlas', 'texture'], …)` is called with values read off the resource rather than with the last value each event carried. While an atlas resource is on its way to another image the atlas of the one before stays published — it is never cleared, because the event promises a `TextureAtlas`
- `CameraBasedVisibility` looks for the map plane along nine rays through the view frustum instead of one: its center, the middle of its bottom, left, right and top edge, and its four corners, tested in that order. As long as the camera looks at the plane the center ray finds it first and the result is the one it produced alone; when the center of the view points past the plane — a camera tilted up at the horizon, one that has the ground in the lower half of its picture only — the tiles that are in the view are found instead of nothing at all. Only a view frustum that meets the plane with none of the nine rays reports no tiles. The `far` value of the camera still limits how far along a ray the plane is looked for; each ray now starts at the near plane
- perf `CameraBasedVisibility#computeVisibleTiles()`: when three or more rays meet the plane, every tile within the convex hull of the tiles they met goes into the visible set without being held against the view frustum, and the tile-by-tile search runs from the border of that area outwards. The area where a frustum meets a plane is convex, so each of those tiles reaches into the view — the tile set is the one the search alone arrives at, and the frustum tests it would have spent on the inside of the area are saved. Fewer than three rays span no area, and everything is searched as before
- `TileBox#primary` marks the tiles of every probe ray that met the plane instead of the tiles under the center of the view alone — per ray the tile its point fell into together with the ones a rectangle of one tile size around that point reaches, as before. A tile marked this way keeps the mark even when the search reaches it again as the neighbour of another tile, which it did not before: of the tiles under the center of the view usually only one kept it
- upgrade the `@spearwolf/eventize` peer dependency to `^6.2.0` (was `^5.0.0`) and `@spearwolf/signalize` to `^1.0.0` (was `^0.30.0`) — both are major releases, and `signalize@1.0.0` requires `eventize@^6.0.0`, so the two only move together
- `TexturedSpritesMaterial` and `TileSpritesMaterial` now pass the TSL node type to `attribute()` explicitly (`attribute<'vec3'>(…)` instead of `attribute(…)`); the stricter `createSignal()` overloads no longer accept the untyped `AttributeNode<unknown>` these calls returned. No runtime change — the shader attributes were already used at these types
- `TexturedSpritesMaterial#dispose()` and `TileSpritesMaterial#dispose()` call `SignalGroup.delete()` instead of the deprecated `SignalGroup.destroy()`, which now prints a deprecation notice once per process
- change the return type of `VertexObjectPool#createVO()` to `(VOType & VO) | undefined` — the method returns `undefined` once `usedCount` has reached `capacity`
- `VertexObjectPool#resize()` throws for every change of capacity while the pool backs a geometry — resizing to the capacity the pool already has stays a no-op and is allowed. The `THREE.BufferAttribute`s and their GPU buffers take their size from the pool capacity exactly once, so a live geometry cannot follow a capacity change
- `VOBufferGeometry#dispose()` and `InstancedVOBufferGeometry#dispose()` release exactly the pools the geometry created itself, and leave every pool that was handed to the constructor untouched. Both also take the attributes built on the pool buffers off the geometry and drop the index, so nothing keeps the typed arrays alive through the geometry; attributes copied from a `BufferGeometry` passed to `InstancedVOBufferGeometry` stay where they are, because no pool feeds them and nothing has to take them off — `copy()` cloned them, so they and their typed arrays belong to the geometry and fall with it, while the geometry they were cloned from stays untouched. A further `update()` on a disposed geometry finds no attributes left to write to — it still sets the draw range and, on `InstancedVOBufferGeometry`, `instanceCount`
- `InstancedVOBufferGeometry#detachInstancedPool()` takes the attributes that route built off the geometry, and disposes a pool that belongs to the geometry as its last route from that geometry goes away. The pool is still returned, so a caller who wants to look at it can. Attaching over a name that is already taken runs the same path — the attributes of the route it replaces come off with it — and the pool taking the name over needs attribute names of its own. Handing the same pool back under the name it already has keeps everything it has. A material whose shader still reads an attribute of the detached route cannot render the geometry any more; disposing the geometry goes through.
- the `autoDispose` option of `InstancedVOBufferGeometry#attachInstancedPool()` defaults to whether the geometry built the pool itself: a descriptor or description handed in becomes a pool the geometry releases with itself, an existing `VertexObjectPool` stays the caller's. An explicit `autoDispose` still decides
- `TexturedSprites#createSprite()` and `#freeSprite()` are methods on the mesh and operate on its geometry's sprite pool; `createSprite()` returns `TexturedSprite | undefined` and answers `undefined` once the pool has reached its capacity
- `float16` attributes are backed by a `Float16Array`; a value written through the generated accessors is stored and read back as a half float. The `TypedArray` union lists `Float16Array` and every other type exactly once. A runtime without `Float16Array` throws on the first `float16` attribute; every other data type is unaffected
- the generated multi-component setters, `VertexObjectBuffer#copyAttributes()` and `#toAttributeArrays()` copy element by element and allocate nothing per vertex
- `InstancedVOBufferGeometry#attachInstancedPool()` is generic over the vertex object type and returns `VertexObjectPool<VOType>`; without a type argument the returned pool is typed `VertexObjectPool<unknown>`
- a descriptor or description passed to `InstancedVOBufferGeometry#attachInstancedPool()` is wrapped in a pool that has the capacity of the geometry's `instancedPool`
- `TexturedSprites#spritePool` is typed `TexturedSpritesPool | undefined` and `#texture` is typed `Texture | undefined`: after `dispose()` the mesh holds neither geometry nor material, `spritePool` and `texture` answer `undefined`, `createSprite()` answers `undefined`, and `freeSprite()` and a write to `texture` do nothing
- `VO[voBuffer]` is typed `VertexObjectBuffer | undefined`: a vertex object whose pool has let it go, through `freeVO()` or `dispose()`, reaches no buffer any more — the type `VOUtils.getBuffer()` answers with
- change the return type of `getDescriptorOf()` to `VertexObjectDescriptor | undefined`: a vertex object without a buffer has no descriptor to answer with
- `VertexObjects<GeoType extends BufferGeometry = BufferGeometry>` is generic over the geometry it holds: `geometry` is typed `GeoType | undefined` and `material` `Material | Material[] | undefined`. Built without a geometry, the mesh holds the plain `BufferGeometry` `THREE.Mesh` puts in its place and is `VertexObjects<BufferGeometry>`; `undefined` only after a caller writes it or `AnimatedSprites#dispose()`/`TexturedSprites#dispose()` gives it up
- `TileSprites<GeoType extends TileSpritesGeometry | BufferGeometry = BufferGeometry>` is generic the same way: built with a `TileSpritesGeometry`, `geometry` is typed as exactly that; built without one, `BufferGeometry`. The constructor takes any `BufferGeometry`; with one that is not a `TileSpritesGeometry`, `TileSpritesFactory#createTile()` answers `noTileCapacity`. `material` is typed `TileSpritesMaterial | MeshBasicMaterial | undefined`
- `AnimatedSpritesGeometry#basePool` is typed `VertexObjectPool<BaseSprite>`, without `undefined`, as `TexturedSpritesGeometry#basePool` is: both geometries build their base pool in the constructor. `TexturedSpritesGeometry#basePool` and `#instancedPool` are read-only, as `InstancedVertexObjectGeometry` declares them
- `TileSpritesGeometry#basePool` and `#instancedPool` are read-only, as `InstancedVertexObjectGeometry` declares them; `basePool` stays typed `VertexObjectPool<TileBaseSprite>`, without `undefined`, since the geometry builds its base pool in the constructor
- `VertexObjects` extends `THREE.Mesh<any, any>`: neither type parameter of `THREE.Mesh` can carry the `undefined` that the `geometry` and `material` declarations of this class need. Both slots are re-declared in the class itself, and those declarations are the types it shows
- change the return types of `TextureAtlas#randomFrame()` and `#randomFrameName()` to `TextureAtlasFrame | undefined` and `TextureAtlasFrameName | undefined`, and those of `#randomFrames()` and `#randomFrameNames()` to arrays of the same: an atlas without frames, or without named frames, has nothing to draw
- a lookup whose result an invariant guarantees — an attribute descriptor, the claim on an attribute slot, the buffers of a pool attached under a name — throws an error naming what was missing when that invariant is broken, at the place that relies on it
- `OrthographicProjection#viewSpecs` is typed `Partial<OrthographicProjectionSpecs>`, the same type `ParallaxProjection#viewSpecs` carries, and `projectionPlane` on both classes and on the `IProjection` interface is typed `ProjectionPlane | undefined`. Both constructor arguments are optional, and a projection built without them holds exactly what these types name. The `specs` constructor parameter of both classes takes the same `Partial<…Specs>` type, so a caller building a projection from a partial spec needs no cast
- the `Map2D#visibilitor` getter is typed `IMap2DVisibilitor | undefined`: a map that has not been given a visibilitor answers with nothing. The setter still takes an `IMap2DVisibilitor`
- `Map2DTileRenderer#tileFactory` is typed `IMapTileFactory | null` and holds `null` once `dispose()` has run. The six update-cycle methods — `beginUpdatingTiles()`, `addTile()`, `reuseTile()`, `removeTile()`, `clearTiles()` and `endUpdatingTiles()` — do nothing on a disposed renderer and none of them throws; `beginUpdatingTiles()` leaves `node` where it stands. `dispose()` gives every tile the renderer still holds back to the factory through `destroyTile()` and takes the factory content out of `node`; it releases nothing of its own, because the factory is handed to the constructor and stays the caller's. A second `dispose()` does nothing. The rules behind this are written down in [docs/resource-lifecycle.md](https://github.com/spearwolf/twopoint5d/blob/main/packages/twopoint5d/docs/resource-lifecycle.md)
- `Map2D#dispose()` releases nothing — the tile renderers, the visibilitor and a `Map2DTileStreamer` handed to the constructor all belong to the caller, and a renderer that should go is disposed by whoever created it. The map takes every renderer off itself, empty — the tiles laid out in it go back to its factory, and it is not disposed — and leaves the scene graph; every one of its members answers afterwards as it did before, and when the `clearTiles()` of a renderer throws, the error goes on, that renderer and those not reached yet stay on the map, and a second call takes off what is left — otherwise a second call does nothing. The rules behind this are written down in [docs/resource-lifecycle.md](https://github.com/spearwolf/twopoint5d/blob/main/packages/twopoint5d/docs/resource-lifecycle.md)
- `TileSpritesMaterial#dispose()` gives up its `colorMap`, so it answers `undefined` afterwards; the texture itself is not released, it belongs to the caller. The node accessors typed as always present keep their last node
- `CameraBasedVisibility#pointOnPlane` is typed `Vector3 | null | undefined`: `null` marks a plane the camera looks past, `undefined` a point that was never computed
- change the return type of `DataIdsChunk2D#readDataIdAt()` and `#readDataIdAtLocal()` to `number | undefined` — coordinates outside the chunk have no data id
- `TextureResource.fromTileSet()` takes `imageUrl` as `string | undefined`, the type the resource stores it at. `TextureStore#parse()` hands the value of an item straight through, and that value is optional
- `FrameBasedAnimations#add()` throws when its third argument is neither a `TextureAtlas`, a `TileSet` nor an array of frames; the message names what that argument has to be, and no animation is registered
- the `typedArray` of a buffer in `VertexObjectBuffer#buffers` is typed `TypedArray | undefined`: `VOBufferPool#dispose()` takes every buffer its array and clears the same map in the same breath, so the field is empty only in a reference that was grabbed before that call
- change the return type of `VertexObjectBuffer#toAttributeArrays()` to `Record<string, TypedArray | undefined>` — an attribute name the descriptor does not know gets an entry without an array
- `FrameLoop#start()` answers every call with a function that takes `target` off the loop again — also for a `target` that is already on the loop, which stays there exactly once
- upgrade the `three` peer dependency to `~0.185.1` (was `~0.183.1`) and `@types/three` to `~0.185.4`. Under the new types `vec3()` no longer accepts an `AttributeNode<unknown>` in any overload: a bare `attribute('name')` passed into a TSL constructor needs its type argument, as in `attribute<'vec2'>('quadSize')`
- `DisplayRendererParameters` names the 17 options it carries instead of being the empty type `{}`. An object literal handed to the `Display` constructor is now checked against them; an unknown key is an error where it used to pass unnoticed
- `TexturedSprites#dispose()` releases exactly the geometry and the material the mesh built for itself, and leaves a `TexturedSpritesGeometry`, a `TexturedSpritesMaterial` or a `Texture` handed to the constructor untouched — those belong to the caller. The mesh also takes itself out of the scene graph before it gives both slots up. The rules behind this are written down in [docs/resource-lifecycle.md](https://github.com/spearwolf/twopoint5d/blob/main/packages/twopoint5d/docs/resource-lifecycle.md)
- `AnimatedSprites#dispose()` releases exactly the geometry and the material the mesh built for itself, and leaves an `AnimatedSpritesGeometry` or an `AnimatedSpritesMaterial` handed to the constructor untouched — those belong to the caller. The mesh also takes itself out of the scene graph before it gives both slots up. The rules behind this are written down in [docs/resource-lifecycle.md](https://github.com/spearwolf/twopoint5d/blob/main/packages/twopoint5d/docs/resource-lifecycle.md)
- `AnimatedSpritesMaterial#dispose()` leaves the `animsMap` texture alone — it is handed in through the constructor options or the setter and belongs to the caller. `animsMap` answers `undefined` afterwards
- `TexturedSpritesMaterial#dispose()` gives up its `colorMap` and its `texCoordsNode`, so both answer `undefined` afterwards; the `colorMap` texture itself is not released, it belongs to the caller. The node accessors typed as always present keep their last node
- a `Display` states what it is after `dispose()`: `renderer` answers `undefined` and `isDisposed` answers `true`; `canvas` and `getEventProps()` throw an error that names the class and the state, and `start()` rejects with one; `resize()`, `renderFrame()`, `stop()`, a write to `pause` and a further `dispose()` do nothing, and the `pause` getter answers `true`; `width`, `height`, `frameNo`, `now` and `deltaTime` keep their last value, `isRunning` is `false`, and `isWebGPUBackend` and `isWebGLBackend` throw because the renderer they ask about is gone. No further event is emitted, and a listener attached afterwards is never called. The rules behind this are written down in [docs/resource-lifecycle.md](https://github.com/spearwolf/twopoint5d/blob/main/packages/twopoint5d/docs/resource-lifecycle.md)
- `TextureStore#get()` rejects an id that is still missing once the first `parse()` has gone by, with the same error `TextureStore#whenResource()` throws, instead of waiting for a later `parse()`. A subscription through `TextureStore#on()` still waits
- `TextureResource#dispose()` releases the texture the resource built for itself. Afterwards every getter of the resource answers `undefined`, while `id` and `type` still say which resource this was, and a write to a setter, a `load()` and a second `dispose()` do nothing. The rules behind this are written down in [docs/resource-lifecycle.md](https://github.com/spearwolf/twopoint5d/blob/main/packages/twopoint5d/docs/resource-lifecycle.md)
- a second `TextureStore#dispose()` does nothing: the dispose event goes out once, and the renderer handed to the constructor is never disposed — it belongs to the caller. That dispose event is also the last event the store emits; afterwards `renderer` and `textureFactory` answer `undefined`, `parse()`, `load()`, `on()`, `onResource()` and a write to `renderer` do nothing, and `defaultTextureClasses` keeps its last value — a configuration array is no resource, and the answer stays right
- an attribute slot of an `InstancedVOBufferGeometry` belongs to one route for the whole life of the geometry: `attachInstancedPool()` throws when an attribute of the pool would take a slot this geometry has already had an attribute in, and the geometry is left exactly as it was. The message names the call and the slots it is about. The base route, the instanced route and the attributes copied from a `BufferGeometry` handed to the constructor may still share a name — until the constructor returns, no attribute of the geometry has reached the renderer. Handing the same pool back under the name it already has changes nothing: every attribute stays where it is, and an `autoDispose` passed along with it still takes effect
- `StageRenderer#dispose()` releases the `RenderTarget`s the renderer built for itself, and nothing else: a `pipeline`, an `outputRenderTarget` and every stage were handed in and stay the caller's. The renderer takes its stages off itself and lets go of the host that drives it, so no further frame reaches it, and a parent `StageRenderer` that holds it lets go of it as well. A `dispose` event goes out to every subscriber before the renderer stops listening, and no event follows it. A listener that throws does not hold up the teardown — one of the `dispose` event, or one of `OnStageRemoved` or `OnRemoveFromParent` while the renderer lets go of its stages and its holder: every subscriber hears its event, the instance is torn down completely, and the errors reach the caller afterwards — one unchanged, several as an `AggregateError` in the order they arose. Afterwards `isDisposed` is `true`, `parent`, `pipeline` and `buildOutputNode` answer `undefined`, `stages` is empty, and a write to `parent`, `attach()`, `add()` and a second `dispose()` do nothing. The rules behind this are written down in [docs/resource-lifecycle.md](https://github.com/spearwolf/twopoint5d/blob/main/packages/twopoint5d/docs/resource-lifecycle.md)
- `FixedFrameLoop#dispose()` leaves the `Display` it was handed exactly as it found it: the display is not disposed, and it keeps only the subscriptions it carried before the loop was built. `fixedDelta`, `tickTime`, `tickNo` and `alpha` keep the values the loop was left with, `fps` and `maxStepsPerFrame` stay writable and no tick reads either one again (a write to `fps` recomputes `fixedDelta` with it), `reset()` and a second `dispose()` do nothing, and a handler subscribed through `onTick()` or `onRender()` afterwards is never called
- `VOBufferPool#toBuffersData()` and `#fromBuffersData()` throw on a disposed pool, with a message naming the class, the method and the state. The return type of `toBuffersData()` promises the buffers of a live pool, and a disposed one has none to answer with; `fromBuffersData()` turns away a capacity it cannot serve, as it already does for a capacity that does not match its own. `VertexObjectPool` inherits both
- a disposed `VOBufferPool` hands out nothing and cannot be brought back into service: `createFromAttributes()` and `VertexObjectPool#resize()` throw with a message naming the class, the method and the state, `VertexObjectPool#createVO()` answers `undefined` without counting the refused slot, and `availableCount` is `0`. The object count of `createFromAttributes()` cannot tell a spent pool from a full one, and a `resize()` that allocated fresh buffers would put a disposed pool back to work — both refuse instead. `VertexObjectPool#getVO()` answers `undefined` for every index, whatever `usedCount` says at the time, `clear()` and `freeVO()` go on doing nothing, and `capacity`, `descriptor` and `usedCount` keep saying what this pool is. A write to `usedCount` or to `buffer` falls through, so `usedCount` goes on answering `0` and `buffer` goes on answering the buffer the pool was disposed with, and `VertexObjectPool#containsVO()` answers `false` whatever a vertex object points at, which keeps `freeVO()` the no-op it says it is. `buffer` is an accessor on the prototype, read-only in the published types; a subclass that declares `buffer` as a field does not compile (TS2610)
- the rAF driver every `FrameLoop` of the module shares runs exactly as long as at least one `FrameLoop` has subscribers, and it picks its work back up by itself when one comes back. A `FrameLoop` without subscribers asks for no frames, and the fps measurement anchors a fresh window on the tick that resumes it
- a disposed `StageRenderer` builds no further `RenderTarget`: `asPassNode()` throws an error naming the class and the state instead of handing out a node backed by a target nothing would release again, `renderTo()` does nothing — it neither draws nor clears the caller's target — and a write to `pipeline` falls through, so the getter keeps answering `undefined`. `pipeline` is an accessor pair on the prototype now; reading and writing it on a live renderer is unchanged. A subclass that declares `pipeline` as a field does not compile (TS2610) and overrides the accessor pair instead
- `StageRenderer#remove()` clears both sides of the relation: a removed child `StageRenderer` answers `undefined` as its `parent` afterwards and gets its `OnRemoveFromParent`, exactly as a `parent = undefined` on the child would do. A listener reading `renderer.parent` from that event sees `undefined` — the event says the child has been removed
- the `VertexObjectBuffer` behind a disposed pool says which state it is in: `copy()` from it, `copyArray()`, `copyAttributes()` and `toAttributeArrays()` throw an error naming the class, the method and the state instead of a `TypeError` from somewhere inside, and `clone()` and the constructor refuse it as a source rather than answering a second buffer without data. `copyWithin()` and `touch()` do nothing, and `descriptor`, `capacity`, `attributeNames`, `bufferAttributes` and `bufferNameAttributes` go on saying what this buffer was. `copyArray()` with a buffer name the buffer does not know says exactly that, so a typo is not read as a dispose
- a disposed pool is turned away at the door: the `VOBufferGeometry` and `InstancedVOBufferGeometry` constructors and `InstancedVOBufferGeometry#attachInstancedPool()` throw when they are handed one, with a message naming the call and the state. A pool without buffers gives a route no attributes, and a geometry built over one draws nothing while looking like any other
- `FrameLoop.OnFrame` is `Symbol.for('twopoint5d:FrameLoop.OnFrame')`: the key carries the library namespace, so no other code in the realm reaches the same channel by asking the symbol registry for a name as common as `onFrame`. Code that subscribes through `FrameLoop.OnFrame` needs no change; code that rebuilds the key from its string does. See the Migration Guide
- `Display#renderer`, `#frameLoop` and `#frameNo` are read-only accessors on the prototype: a write is a type error, and at runtime it throws a `TypeError` in strict-mode code — every ES module and class body — and is ignored elsewhere. The display owns the renderer and the frame loop and releases both in `dispose()`, and it counts `frameNo` itself. See the Migration Guide
- `FrameLoop#frameNo`, `#now`, `#deltaTime` and `#measuredFps` are read-only accessors on the prototype: a write is a type error, and at runtime it throws a `TypeError` in strict-mode code — every ES module and class body — and is ignored elsewhere. The loop counts and measures them itself; `now` and `deltaTime` are in milliseconds, the props of `FrameLoop.OnFrame` carry both in seconds. See the Migration Guide
- `FixedFrameLoop#onTick()` and `#onRender()` return the `UnsubscribeFunc` that takes the handler off again, as the `on…()` methods of `Display` do
- a `createRenderer` callback receives only renderer options in its `params`: `maxFps`, `pauseOutsideViewport`, `resizeTo`, `resizeToElement`, `resizeToAttributeEl`, `styleSheetRoot` and `createRenderer` stay with the display. `CreateRendererParameters` names none of them
- `PanControl2D` emits `restoreCursor` for a cursor it hid, and takes the cursor class off the target then. A pointer moving over the page with no button down passes through without an event
- a value written to `Map2DTileStreamer#tileWidth`, `#tileHeight`, `#xOffset` or `#yOffset`, and with it to the same four properties of `Map2D`, builds the tiles again: the next `update()` clears every renderer and lets the visibilitor lay out the whole set in the new grid. A tile is recognised by its `(x, y)` id and would otherwise come back as a reuse, where `IMapTileFactory#updateTile()` writes only its position — the sprite would go on showing the size and the texture coordinates of the grid it was built in. Writing the value a property already holds costs nothing
- `RectangularVisibilityArea#computeVisibleTiles()` removes the tiles of the previous call instead of reusing them when the `Map2DTileCoordsUtil` it is given describes another grid than the one before. It takes the grid as an argument and can be driven without a `Map2DTileStreamer`, so it guards the case on its own
- `CameraBasedVisibility#computeVisibleTiles()` removes the tiles of the previous call instead of reusing them when the `Map2DTileCoordsUtil` it is given describes another grid than the one before, and lays the new grid out on tile objects of its own. It takes the grid as an argument and can be driven without a `Map2DTileStreamer`, so it guards the case on its own
- `CameraBasedVisibility#frustumBoxScale` is part of the state a recomputation is held against: a value written to it at runtime reaches the next `computeVisibleTiles()`, which recomputes and raises `serial`, instead of waiting for the camera to move
- `CameraBasedVisibility#frustumBoxScale` takes a finite number of at least 1 and throws a `RangeError` for anything else, keeping the value it had: below 1 the frustum boxes of neighbouring tiles leave gaps, and the search, which goes from a visible tile to its neighbours, can miss the visible tiles behind such a gap. See the Migration Guide
- `CameraBasedVisibility#depth` takes a finite number of at least 0 and throws a `RangeError` for anything else, keeping the value it had: a negative depth turns the box of a tile inside out, which three.js takes for an empty box and leaves where it is when it transforms it, and a depth that is not finite lets every tile through the frustum test. `0` tests the flat tile. See the Migration Guide
- `Map2DSpatialHashGrid#getTile()` answers `ReadonlySet<Renderable> | undefined`: the set the grid keeps for the cell, which only `add()` and `remove()` change — a write into it goes past the placements the grid takes a renderable out of the cells by, and past the removal of an empty cell. See the Migration Guide
- `CameraBasedVisibility#visibles` is empty after a recomputation in which none of the probe rays met the plane. The visibility helpers read the list, and would otherwise draw tile boxes for a view that no longer exists
- `CameraBasedVisibilityHelpers#maxDebugHelpers` limits the frustum box helpers that were built, not the tiles the walk passed on the way: with the value at 9, nine such helpers are built wherever the visible tiles are sorted. The number covers the frustum boxes of the tiles that are not primary — all but the tiles around the points where a probe ray met the plane, the tile a point lies in and those a rectangle of one tile size around it reaches into; the frustum boxes of the primary tiles and the tile boxes follow the number of visible tiles, as they always did
- `RepeatingTilesProvider#tileIds` takes a rectangular pattern only: every row has the length of the first one, and a pattern without a row is none at all. A pattern that breaks either rule is refused with an error naming the row and its length, and the provider keeps the pattern it holds — the width of a pattern describes the whole of it, and a row shorter than that has no id to answer with where the signature promises a `number`
- `Map2D#tileStreamer` hands the view center over to the streamer that takes over — `centerX` and `centerY` read the same values afterwards as before — and has the tiles built again: the renderers come off the streamer that leaves empty, and the streamer taking over lays out the whole set in its own grid. The tile grid stays with the streamer that carries it, `tileWidth`, `tileHeight`, `xOffset` and `yOffset` among it. The visibilitor goes with the map: when the map has one, the streamer that leaves gives it up — its `visibilitor` answers `undefined` afterwards — and the streamer taking over holds it in place of one of its own; when the map has none, the streamer taking over keeps its own. A visibilitor instance serves exactly one streamer
- `DataIdsChunk2D#prepareData()` refuses data that names a compression — a field the type does not declare, but data from a map file can carry — at the first read, with an error that names the compression, and writes nothing to the console: the caller reads the reason off the error, in a message that cannot be silenced away
- perf `Map2DTileRenderer` asks the factory once for a tile it declined to build. The answer stands until that tile is removed or `clearTiles()` runs, so a map with holes no longer costs one tile-data lookup per hole and per frame
- perf `Map2DTileRenderer#clearTiles()` on a renderer that held no tile raises no data serial, so the following `endUpdatingTiles()` sends no attribute buffers to the GPU
- perf `Map2D#update()` leaves the world matrix to the tile streamer, which brings it up to date with `updateWorldMatrix(true, false)` — the parent chain first — on every update that has a visibilitor and a tile renderer to lay out tiles for. An update that is missing either of the two touches no matrix, and the three.js renderer brings the scene graph up to date before it draws
- `Dependencies` is generic over the shape it watches: `update()`, `equals()` and `changed()` take the keys of that shape, and `value()` answers in the type the shape gives a key instead of `any`. A declaration whose callbacks are not complete — a bare name, and a name paired with an `equals` or with callbacks missing `clone` or `copy` — has to name one of the shape, so a typo in the declaration list does not compile; the callbacks of every pair are held against the value type of their key, and a pair that brings all three callbacks, `Dependencies.cloneable()` among them, has to fit a value type of the shape — only its name goes unchecked. `EqualityCallback` and `DependencyCallbacks` default to `unknown`, and `DependencyCallbacks` declares its callbacks as methods, so that callbacks written without a type argument still fit. A key nobody declared is no longer written into the state — it was never compared and never reported as changed, so it only made the state look like it watched something it does not. See the Migration Guide
- `InstancedVOBufferGeometry#touch()` applies both argument forms when they are mixed in one call: usage types named without a route reach the buffers of every route, and a `{base, instanced}` argument reaches the routes it names
- `VOBufferPool#capacity` is a getter over a private field, and `VertexObjectDescriptor#voPrototype` an accessor — neither stands as an own property on the instance, and `capacity` is written only through the pool that owns it
- `TextureResource` checks the response of an `atlasUrl` fetch against the shape of a texture packer json, the same way `TextureAtlasLoader` already does, before it reads it: a 200 response that is none, or one that names no image and gives no `overrideImageUrl` to fall back on, is reported through the `error` event with `source: 'atlas'` instead of being read
- `TextureAtlasLoader#loadAsync()` rejects when `TexturePackerJson.parse()` throws, instead of leaving its promise pending forever — the throw happens inside the `load` event of the image, a path the promise otherwise never hears from
- `Stage2D` creates its camera on the first `resize()` whose width and height are both finite numbers above 0 and for which the projection's specs give a view with an area. Until then `camera` is `undefined`, `renderTo()` draws nothing and `asPassNode()` throws; a `resize()` whose width or height is not a finite number above 0 keeps the camera, `width` and `height` the stage has, so `OnStageResize` never carries `NaN`
- a `StageRenderer` composing pass nodes — with `buildOutputNode` or a `RootRenderPipeline` — draws nothing while its `width` or `height` is not a finite number above 0, or while a `Stage2D` it composes has no camera
- `fitIntoRectangle()` gives a 0×0 view for `contain` and `cover` when the rectangle has a width or a height of 0; `minPixelZoom` and `maxPixelZoom` do not apply to it
- `OrthographicProjection` and `ParallaxProjection` built without specs start from `{fit: 'fill'}`: the view is the container, one view unit per container pixel. Specs handed in stay the caller's object
- `StageRenderer#buildOutputNode` is an accessor pair on the prototype; reading and writing it on a live renderer is unchanged. A subclass that declares `buildOutputNode` as a field does not compile (TS2610) and overrides the accessor pair instead
- `StageRenderer` warns about stages sharing a name only while `renderOrder` lists that name, on `add()` and on every write to `renderOrder`. An order that lists no name — `'*'`, `'*,*'`, `' * '` — never warns
- `Stage2D` warns once, after 100 frames without a camera, that it renders nothing
- `Map2DTileStreamer#visibilitor` is an accessor pair on the prototype; reading and writing it is unchanged. A subclass that declares `visibilitor` as a field does not compile (TS2610) and overrides the accessor pair instead
- `new VertexObjectDescriptor()` refuses a malformed description, and with it every pool and geometry built from one. It throws a `RangeError` for a `vertexCount` that is no positive integer, for an attribute whose size is no positive integer (`components: []`, `size: 0`, `size: 1.5`), for an attribute that declares both `size` and more `components` than that size, and for an index that is no integer in `0` … `vertexCount - 1`; it throws an `Error` for two attributes, components or `methods` that give the vertex object the same property name. Fewer `components` than `size` pad the attribute and are taken
- `VertexObjectBuffer` and `VOBufferPool#fromBuffersData()` check every array of `buffersData` against the buffer it is meant for: a typed array of another element type throws a `TypeError`, a length that does not fit a `RangeError`, both naming the buffer. The constructor takes an array by reference and asks for exactly `capacity × vertexCount × itemSize` elements; `fromBuffersData()` takes at most that many and copies a shorter array. A typed array from a worker or another realm is taken. `fromBuffersData()` checks every array before it changes anything about the pool
- `VOBufferPool#usedCount` throws a `RangeError` for `NaN` and a fraction, on a disposed pool as well; `Infinity` and `-Infinity` are clamped to the capacity and to `0`
- `PanControl2D` recognises its keys by `event.code` against `keys`, so the default keys sit at the WASD position on every keyboard layout
- a `resize-to` value that selects an element is looked up in the root node of `Display#resizeToAttributeEl` — the document, or the shadow root the element sits in
- `FixedFrameLoop` ignores an `fps` or `maxStepsPerFrame` the loop cannot run with, in the constructor as well as in the setters: an `fps` that is not finite or not greater than `0` keeps `DefaultFps`, a `maxStepsPerFrame` that is not a whole number of `1` or more keeps its value. The constructor holds the writable statics `DefaultFps` and `DefaultMaxStepsPerFrame` to the same rule: a default the loop cannot run with is ignored, and the loop starts at 60 fps and 5 steps per frame. `maxStepsPerFrame` is an accessor pair on the prototype. A subclass that declares `maxStepsPerFrame` as a field does not compile (TS2610) and overrides the accessor pair instead
- `getContentAreaSize()` takes any `Element`
- every cursor style of `PanControl2D` has a style rule of its own, so controls with different `cursorPanStyle` in one root each show their own cursor, and a write to `cursorPanStyle` affects only the control written to — during a drag as well. A cursor rule is in the stylesheet only while a control shows it: a write to `cursorPanStyle` and `dispose()` give back the rule of the control
- the protected `InputControlBase#addEventListener()` and `#removeEventListener()` take a typed callback, `((event: E) => void) | EventListenerObject` with `E extends Event`
- `FrameBasedAnimations#add()` gives an animation added without a name, or with the empty string as its name, one of its own — `anim_0`, `anim_1`, and so on, stepping over every name already registered. It goes into the same lookup as a name the caller picked, so `hasAnimation()` and `animId()` reach such an animation like any other. A caller who hands out names of that shape themselves meets the usual "must be unique" error when they ask for one the counter has already spent
- the guard of `FrameBasedAnimations#bakeDataTexture()` against a data texture wider than `FrameBasedAnimations.MaxTextureSize` names the numbers behind the refusal: how many frames in how many animations are registered, how wide the texture they ask for would be, and what the maximum is
- `TileSetLoader`, `TextureImageLoader` and `TextureAtlasLoader` ask for `textureClasses` under one contract: `load()` reads `Array<TextureOptionClasses> | null | undefined`, `loadAsync()` an optional `Array<TextureOptionClasses> | null`. An absent value means an empty list at each of the three, so a caller with no classes to pass leaves the argument out or writes `null`, whichever of the loaders they hold
- `ParallaxProjection#updateCamera()` and `OrthographicProjection#updateCamera()` apply the whole camera setup `createCamera()` applies: the field of view and aspect or the frustum, `near`, `far`, the direction of the projection plane and the position at its `distanceToProjectionPlane`. A camera of the wrong type is refused with a `TypeError` that names the class, the call and the type it got. The parameter is a `Camera`, as `IProjection#updateCamera()` has it. A camera set on `Stage2D#camera` is put back at the projection plane by every resize, since the stage calls `updateCamera()` on it as it does on its own. A projection that has no projection plane refuses the call with an `Error` that names the class, the method and the field to set, as `createCamera()` does: the direction and the position `updateCamera()` writes are read off that plane.
- `FrameBasedAnimations#add()` refuses an animation that carries no frames — an atlas query that matches none, an empty tile range, an empty frame list — and one whose duration is not a finite number at or above zero. Either of them put a number into the data texture that no shader can play with: a frame count of 0, or a frame time that is negative, infinite or `NaN`. A duration of zero stays what it always was, a still image. Each error names the case and the animation it belongs to, and neither of them spends a name of the auto counter. A `frameRate` that is not a number above 0 — `NaN` and a string such as `"12"` among them — is refused with an error that names the `frameRate`, timing that carries neither a `duration` nor a `frameRate` with one that says so, and a `duration` or `frameRate` that is a string is quoted in the message
- `new VertexObjectDescriptor()` copies the description it is handed and answers from that copy, so a change to the original object no longer reaches the descriptor and cannot slip past the checks the constructor ran. `VertexObjectDescriptor#description` is that copy
- pools built from the same description object share one `VertexObjectDescriptor` and with it the prototype of their vertex objects, as long as the description still describes what it did when the first of them was built; a description changed since then gets a descriptor of its own, and the pools built before keep theirs. It holds for `new VOBufferPool()`, `new VertexObjectPool()`, every geometry that builds its pools from a description and `InstancedVOBufferGeometry#attachInstancedPool()`, and with them for `TexturedSpritesGeometry` — from a capacity number or from parameters without `attributeUsage` —, `AnimatedSpritesGeometry` and `TileSpritesGeometry`: one loop over the sprites of several geometries of one type sees one prototype. A property added to the prototype of a vertex object reaches the vertex objects of every pool built from the same description. `new VertexObjectDescriptor()` builds a descriptor of its own on every call
- `new VertexObjectDescriptor()` refuses a description whose generated accessor would take a name the `basePrototype` carries — an own property of it, or one inherited from a prototype below `Object.prototype` — and throws an `Error` naming the property and the attribute or `methods` it comes from. Such an accessor shadows the property of the prototype, which is the collision a name shared with `methods` already threw on. A name that only `Object.prototype` carries, `toString` or `valueOf`, is unaffected: a vertex object covers those whether it has a `basePrototype` or not
- `InstancedVOBufferGeometry#detachInstancedPool()` answers with `VertexObjectPool<unknown> | undefined` instead of `VOBufferPool | undefined`, and `extraInstancedPools` carries `VertexObjectPool<unknown>` — `attachInstancedPool()` stores nothing else. `createVO()` and the rest of the `VertexObjectPool` surface are reachable on the way back without a cast; a caller who wants the `VOType` they attached under still writes one, because the name a pool is filed under carries no type
- `extraInstancedPools`, `extraInstancedBuffers` and `extraInstancedBufferSerials` are `ReadonlyMap`s. They are three views of the routes the geometry holds, so a name that answers in one of them answers in all three; reading them is what it always was
- `IMapTileFactory#createTile()` answers `T | undefined | typeof noTileCapacity`. `undefined` says only that there is no tile at the coordinate; `noTileCapacity` says the factory is full right now, nothing was built and nothing has to be given back. `TileSpritesFactory#createTile()` answers `noTileCapacity` once the instanced pool of its geometry has no slot left, and when `tileSprites` has no `TileSpritesGeometry` and so no pool
- `VOBufferPool#buffer` is read-only in the published types. Its setter is internal and belongs to `VertexObjectPool#resize()`, which swaps in a buffer of the new capacity and moves every vertex object over to it; a buffer assigned from outside left the pool's `capacity`, its vertex objects and any geometry on it disagreeing about which buffer they read
- the `voInitialize` hook of a `basePrototype` runs only for the slot `VertexObjectPool#createVO()` hands out — once, with the new vertex object as `this`, before `onCreateVO`. `getVO()` no longer runs it for a slot filled through `createFromAttributes()`, `fromBuffersData()` or a snapshot handed to the constructor
- `ResizeDisplayToFn` returns `[width: number, height: number] | undefined`
- `Display` sizes its renderer with one call of `setDrawingBufferSize(width, height, pixelRatio)` and calls neither `setPixelRatio()` nor `setSize()`; a `createRenderer` that hands back a wrapper or a stub needs that method
- `Stylesheets` keeps its rules in a constructed stylesheet per document or shadow root and adopts it through `adoptedStyleSheets`; it puts no `<style>` element into the DOM. A shadow root carries its rules before its host is in the document and keeps them when the host moves. The sheet comes from the window of its document, so a document or shadow root inside an iframe carries rules as well. An element passed as root stands for the document or shadow root it sits in at each call, which a `releaseRule()` has to match. Adopted sheets come after the document's own sheets in the cascade. The selector of a rule carries the class name through `CSS.escape()`. A root in a document without a window — from `document.implementation.createHTMLDocument()`, a `DOMParser` or the content of a `<template>` — gets an error that says so, since such a document adopts no constructed stylesheet
- a write to `Display#styleSheetRoot` installs the rules of the display in the new root, under the same class names; a write after `dispose()` does nothing
- `TexturedSpritesMaterialParameters`, and with it `AnimatedSpritesMaterialParameters`, takes no `positionNode` and no `colorNode`: both materials build these nodes themselves
- `CameraBasedVisibility` no longer calls `camera.updateProjectionMatrix()`: the projection belongs to the caller, and a projection matrix set by hand — jitter, an off-axis projection — is used as it stands. `computeVisibleTiles()` still brings the world matrix of the camera up to date. See the Migration Guide
- `CameraBasedVisibility#map2dTileCoords` is a read-only getter answering a copy of the tile grid of the last `computeVisibleTiles()`; a value written on it reaches neither the tile streamer nor the tiles. The grid is set on `Map2D` or `Map2DTileStreamer`. See the Migration Guide
- `IMap2DVisibleTiles#changed`: `CameraBasedVisibility` and `RectangularVisibilityArea` answer `false` for a view that moves while the tile grid stands, `true` on their first result and on a new grid. A custom `IMap2DTileRenderer` gets `tilesChanged: false` in `beginUpdatingTiles()` on such frames and may leave the tiles it holds alone; tiles that come and go still arrive through `addTile()` and `removeTile()`
- perf `TileSpritesFactory` uploads the instance slots that were written and no others: `updateTile()` marks the slot of its tile, and `update()` no longer asks for a full upload of the instance attributes. Together with the line above, a view that scrolls without a tile coming or going sends no tile data to the gpu
- perf `CameraBasedVisibility` and `RectangularVisibilityArea` hand back the same result object and the same lists on every call, as `IMap2DVisibleTiles` allows; a caller that keeps a list beyond the next call copies it. `Map2DTileStreamer` hands the visibilitor a view-center tuple it reuses
- `ChunkQuadTreeNode#subdivide()` on a node that is already split passes the call on to its children: the leaves that `appendChunk()` has filled since are split too, with the `maxChunkNodes` of the call. After `appendChunk()`, call `subdivide()` on the root
- perf `ChunkQuadTreeNode#subdivide()` picks the axes of a node of n chunks in O(n log n) from its edges, sorted once per axis
- `DataIdsChunk2D` takes exactly `width × height` ids: a `uint32Arr` of another length throws a `RangeError` from the constructor, a base64 string of another length at the first read
- `RepeatingTilesProvider#getTileIdsWithin()` writes the first `width × height` cells of a `target` and leaves the cells behind them as they are; a `target` shorter than that throws a `RangeError`
- `TextureResource#refCount` is read-only: it counts the `TextureStore#on()` subscriptions that hold the resource, a pending `TextureStore#get()` among them, and only the store changes it
- `TextureStore#defaultTextureClasses` is a field that `parse()` reads: an assignment reaches a resource with the next `parse()` that names it, and a `parse()` whose data carries a `defaultTextureClasses` with a known name left in it replaces it first
- `TextureStore#load()` and the static `TextureStore.load()` resolve a relative `imageUrl`, `atlasUrl` or `overrideImageUrl` of a catalog item against the url of the catalog, so a catalog names the files next to it. An absolute url stays exactly as written, and a catalog behind a `blob:` or a `data:` url leaves relative urls as written, for the browser to resolve against the document
- an atlas resource of `TextureStore` and `TextureAtlasLoader` resolve a relative `meta.image` of the atlas json against the url of that json, so it names the image next to the json; an `overrideImageUrl` is taken as written. An `atlasJson` written to a resource from outside keeps its `meta.image` as written
- `TextureStore#parse()` checks the catalog before it writes anything. Data that is no object, an `items` that is no object and a `defaultTextureClasses` that is there and no array throw a `TypeError` naming what was found. An item that is no object or carries a field of the wrong type — a url that is no string, a `tileSet` or `frameBasedAnimations` that is no object, a `texture` that is no array, `null` among them — builds no resource and goes out as an `error` event with `source: 'parse'` and its id; a resource that already carries the id stays as it is. A texture class name no `TextureFactory` knows, in an item or in `defaultTextureClasses`, is left out and reported the same way, and a `defaultTextureClasses` of nothing but unknown names leaves the defaults standing. The static `TextureStore.load()` rejects on each of these reports
- `TextureStoreData#defaultTextureClasses` is optional: a catalog may leave it out
- `TextureFactory#getOptions()`, and with it `create()` and `update()`, skip a name that is no texture option class; the order of the other classes stays what it would be without it
- `TexturePackerJsonData#frames` is a union of the "JSON Hash" record and the "JSON Array" of `TexturePackerArrayFrameData`: whoever reads `frames` tells the two apart. See the Migration Guide
- `TextureCoords#root` is typed `TextureCoords`, never `undefined`
- `TileSet#options` is `{}` when the constructor gets no options
- the last field of the header texel of an animation in the `animsMap` of `FrameBasedAnimations#bakeDataTexture()` is the number of texels a frame takes. A bake with a frame under `FLIP_DIAGONAL` gives every frame a second texel, as `includeTextureSize` does, and that texel is `[width, height, flipDiagonal, 0]`. The TSDoc of `bakeDataTexture()` lays the whole layout out; `AnimatedSpritesMaterial` reads a `0` in that field as one texel per frame
- the instance buffers of `TexturedSprites` and `TileSprites` carry one value more, `texFlipDiagonal`: a `toBuffersData()` snapshot of a layout without it does not fit, and a class of one's own that implements `TexturedSprite` or `TileSprite` needs the field. See the Migration Guide
- a bake of `FrameBasedAnimations#bakeDataTexture()` with a trimmed frame gives every frame three texels, the third `[left, top, right, bottom]` — the trim margins, four zeros for an untrimmed frame of the same bake —, and its headers name 3 texels per frame. A bake without a trimmed frame keeps its layout. See the Migration Guide
- the instance buffers of `TexturedSprites` carry four values more, `texTrim`, and the `attributeUsage` a `TexturedSpritesGeometry` names for `texCoords` reaches them as it reaches `texFlipDiagonal`. See the Migration Guide
- `VertexObjectDescriptor` refuses, when it is built, an attribute layout without a WebGPU vertex format — type `float64` or `uint8clamped`, `normalized` on any type but `int8`, `uint8`, `int16` and `uint16` or on an attribute of one value, `float16` of one value, more than four values per vertex — and a buffer whose attributes disagree on `type`, `normalized` or `usage`; the error names the attribute and its buffer. Such a layout built a pool before and failed only once three built the render pipeline. See the Migration Guide
- `TexturedSprite#setPosition(x, y)` and `AnimatedSprite#setPosition(x, y)` leave `z` as it is, and `TexturedSprite#setColor(color)` leaves the alpha as it is: a value that is not handed in is not written. A sprite out of `createSprite()` starts at `z = 0` with an alpha of 1. See the Migration Guide
- the tuple overloads of `setInstancePosition()` of `TexturedSprite` and `AnimatedSprite` take `[x, y]` as well, and that of `TexturedSprite#setColorValues()` takes `[r, g, b]`; the value left out stays as it is
- the material argument of the `AnimatedSprites` constructor is an `AnimatedSpritesMaterial` or `AnimatedSpritesMaterialParameters`, no other three.js material and no `Texture`; `material` stays typed `AnimatedSpritesMaterial | undefined`. See the Migration Guide
- the material argument of the `TexturedSprites` constructor takes no three.js material but a `TexturedSpritesMaterial`, and the options of `TexturedSpritesMaterial`, `AnimatedSpritesMaterial` and `TileSpritesMaterial` take neither a three.js material nor a `Texture`: every field of those options is optional, so both passed for options and were read as such. `TexturedSprites` still takes a `Texture` and builds its material around it. See the Migration Guide
- perf a `colorMap` of the same kind as the one set takes its place in `TexturedSpritesMaterial`, `AnimatedSpritesMaterial` and `TileSpritesMaterial`, and through `TexturedSprites#texture`, without a rebuild of the color graph and without `needsUpdate`: the texture node gets it as its value. Of the same kind means alike in `colorSpace`, `type` and `format`, in the way three binds the texture — a cube, array, 3d, depth, storage, video or compressed texture each binds in a way of its own, a `DataTexture` as a `Texture` —, in whether both filters are `NearestFilter`, in whether a filter blends texels, and in `compareFunction`, and, for a depth texture, in the samples of its render target. An `animsMap` of the same kind with an image takes its place in `AnimatedSpritesMaterial` the same way, its measures going into a uniform. A texture of another kind, and a change between no texture and one, builds the graph anew; three takes program and pipeline out of its caches for a source it has built before and compiles one it has not
- the setters of `TexturedSprite` and `AnimatedSprite` that write a static attribute — `setSize()`, `setFrame()`, `setPreparedFrame()`, `setColor()`, `animId` and `animOffset` — name in their TSDoc how a later change reaches the gpu: `spritePool.touchVO(sprite, name)` for one sprite, `geometry.touch(name)` for all, or a geometry whose `attributeUsage` makes the attribute dynamic. The TSDoc of `VertexObjects#update()` says what it uploads
- `CameraBasedVisibility` takes at most `maxVisibleTiles` tiles into the visible set, those nearest to the camera, and warns once, the first time the limit cuts a view. The search runs by the distance of a tile to the camera, nearest first; at the limit it goes on as far as a visible tile nearer than the furthest kept one can still turn up — the diagonal of a frustum box on the plane beyond it — and such a tile takes the place of the furthest. The tiles within the hull of the probe rays go in without a frustum test, in their place in that order. A hull whose bounding box holds more tiles than the limit is not filled in, and its tiles are tested one by one. See the Migration Guide
- perf `CameraBasedVisibility` takes the box and the center of a tile into world space with one matrix, formed once per recomputation, and moves the box in the local space of the map node by a translation alone; the result is the same
- perf `computeVisibleTiles()` of `CameraBasedVisibility` and `RectangularVisibilityArea` allocates nothing once a frame loop has settled, neither per call nor per tile — for a tilted view of a few hundred tiles in `CameraBasedVisibility`, from some 14 000 recomputations with a moving camera on; before that, the three.js calls a recomputation makes once box their doubles until the optimizing compiler has taken them over; a tile that enters the view costs its `Map2DTileCoords`. `CameraBasedVisibility` finds the slot of a tile in a table of its own, hands the slot of a tile that leaves the view to a tile that enters it, and sorts `visibles` without a comparator. A `TileBox` in `CameraBasedVisibility#visibles` whose tile has left the view is written again for a tile that enters it: whoever holds one beyond the next recomputation copies what they need of it. A `Map2DTileCoords` handed out keeps its tile; a tile that comes back into the view gets a new one
- perf `Map2DTileStreamer#update()` leaves a tile renderer out of the update cycle while the visibilitor hands back the result that renderer last laid out — the same `serial` — and the renderer reports no `hasPendingTiles`: a standing view costs no pass over the tiles. A renderer left out keeps its node where its last cycle placed it. A renderer that has just come on, every renderer after the tiles were cleared — an update cycle that throws clears them —, and every renderer of a visibilitor whose results carry no `serial` go through the cycle
- perf `TileSpritesFactory#createTile()` asks the instanced pool for a free slot before it looks the tile up in the tile set, so a tile the full pool cannot take costs one tile id lookup per cycle. With the pool full, a tile id that is no whole number answers `noTileCapacity`; the `RangeError` of `TileSet#frameId()` comes once a slot is free
- perf `Map2DSpatialHashGrid` finds its cells by tile coordinate, without building a key string per cell or a tuple per query: `getTile()` allocates nothing
- perf `CameraBasedVisibilityHelpers#update()` allocates nothing once its helper nodes are built, neither on a pass that finds nothing to rebuild nor on a rebuild
- `TextureAtlas`, `TextureAtlasFrame`, `TextureAtlasArgs`, `NamedTextureAtlasArgs` and `TileSet` take the type of the frame data as a type parameter, the entry of a TexturePacker json by default: `TextureAtlasFrameData` is `TexturePackerFrameData`, and the `data` of a frame is typed instead of `any`. An atlas with data of another shape names its type, `new TextureAtlas<MyFrameData>()`, and a `TileSet` over such an atlas takes the type on. See the Migration Guide
- `TexturedSprite#setFrame()`, `prepareSpriteFrame()`, `FrameBasedAnimations#add()` and `TileSpritesFactory` take frames, atlases and tile sets of every data type; `frameTrimMargins()` takes `unknown` and reads the margins out of TexturePacker data alone, four zeros for every other
- `FrameBasedAnimations.MaxTextureSize` is 8192, the `maxTextureDimension2D` every WebGPU device offers, and with it the upper bound of a `tileCount` in `FrameBasedAnimations#add()`. See the Migration Guide
- `BakeTextureOptions#includeTextureSize` is optional
- `TileSet#options` is a frozen copy of the options the tile set was built with, typed `Readonly<TileSetOptions>`, and `TextureResource#tileSetOptions` stores a frozen copy of what is written: a change to the object handed in reaches neither, and writing the same object again after a change builds a new tile set. See the Migration Guide
- `TileSet#tileCount` and `TileSet#firstFrameId` are getters: the constructor lays the tiles out once, and a write to either does not compile and throws a `TypeError` in strict-mode code. See the Migration Guide
- the `error` events of `TextureStore` and `TextureResource` reach every listener: eventize reports a listener that throws on the console, and the store or the resource goes on as it would without it — a `TextureStore#getAsync()` that waits on the resource hears the failure, and the other entries of an animation map are registered
- a listener of `ready`, `resource:<id>` or `error` that throws inside `TextureStore#parse()` no longer reaches its caller: every listener hears its event, `parse()` runs to its end, and `loadAsync()` resolves with the store. See the Migration Guide
- perf `TextureAtlas#randomFrameName()` and `randomFrameNames()` draw a name by its index in the order the names were added instead of walking the names up to it; `frameNames()` without an argument answers a copy of that list
- perf `Display` measures its size when something reports a change — a `ResizeObserver` on the size source (on its `device-pixel-content-box` where the browser knows that box), a media query on the current `devicePixelRatio`, or the `resize` event of the window of the canvas — and in the first frame, after a change of `pixelZoom` and after a change of the size source; the frames in between read no layout. A display with a `resizeToCallback`, or in a window without `ResizeObserver` or `matchMedia`, measures in every frame, spaced out by `resizePollIntervalMs`. The display keeps the computed styles of the canvas and of the size source and the intermediate results of a measurement in fields
- a `Display#resize()` of your own always measures, also within `resizePollIntervalMs`, and does not move the next measurement of the frames; the interval applies to the frames alone
- `Display` takes the document and the window of its canvas instead of the global ones: for the `visibilitychange` that pauses it, `devicePixelRatio`, the size of the window under `resize-to="window"` or `"fullscreen"`, the default of `styleSheetRoot` — the `head` of that document — the container and canvas it builds inside a host element, and the size watch. A canvas or a host element in the document of a same-origin iframe is taken
- `FixedFrameLoop` accumulates the `rawDeltaTime` of every render frame, not the `deltaTime` that `Display#maxDeltaTime` has cut: on a display that stays below `1 / maxDeltaTime` fps — 30 with the default — the simulation keeps up with the wall clock, with up to `maxStepsPerFrame` ticks per frame. Props without a finite `rawDeltaTime` count their `deltaTime`
- `PanControl2D` pans by no key pressed with Ctrl, Meta or Alt and by no key that goes into an `input`, `textarea`, `select` or `contenteditable` element, in an open shadow root as well: such a key is meant for a shortcut or for the element. The `keyup` of a key held before still lets go of it, wherever it comes from. There is no option for it
- `StageRenderer` releases the GPU memory of its internal render targets when their mode ends: the internal target of the pipeline-only mode (a `pipeline` without `buildOutputNode` that is not a `RootRenderPipeline`) on a write to `pipeline` or `buildOutputNode` that leaves that mode, and the pass target of a nested `StageRenderer` on `remove()` from a parent — `detach()` of a child included. The target objects stay, so every `texture()` node on them stays valid, and three.js allocates the memory again on the next draw
- `StageRenderer` in the pipeline-only mode builds `pipeline.outputNode` for a new pipeline or after `invalidateOutputNode()` only; stages, `renderOrder`, stage names, scenes and cameras leave it standing
- a nested `StageRenderer` whose own clear covers color and depth, and reaches its target in that frame, clears its pass target alone: the composing parent clears it to transparent black first only for a child without such a clear
- `Stage2D#updateFrame()` applies a pending `needsUpdate` before it emits the frame events: a new value in the view specs of the projection together with `needsUpdate = true` takes effect from the next frame on, and a stage whose specs give a view only then gets its camera in that frame
- perf `Stage2D` hands every `OnStageUpdateFrame` the same props object per stage, rewritten before each emit — the values hold for the call they arrive in; `OnStageFirstFrame` carries an object of its own. `StageRenderer` checks the size of its internal render targets without allocating, and so does its check whether every `Stage2D` of a composition has a camera
- the error of `Stage2D#asPassNode()` without a camera says when the projection creates one
- `StageRenderer#add()` makes a `StageRenderer` it adds its child: `parent` of the child answers the renderer, and the child gets its `OnAddToParent` after `OnStageAdded` went out at the renderer. `root.add(child)`, `child.parent = root`, `child.attach(root)` and `new StageRenderer(root)` set up the same relation. A renderer has one holder: an `add()` to a second renderer or an `attach(host)` takes it out of the first. See the Migration Guide
- `StageRenderer#stages` is a getter of the type `ReadonlyArray<StageItem>`, a read-only view of the live list, and `orderedStages` answers a `ReadonlyArray<StageItem>` snapshot: `add()`, `remove()`, a write to `renderOrder` and — while `renderOrder` lists names — a renamed stage give the next read a new array, and an array handed out before stays as it was. `renderOrderArray` answers a copy. See the Migration Guide
- `StageRenderer#add()` refuses a stage whose `isDisposed` is `true` with an `Error` naming the call and the state
- a disposed `StageRenderer` answers `undefined` for `buildOutputNode` and takes no new one: the write is a silent no-op, as for `pipeline`
- `Canvas2DStage#texture` is a getter. See the Migration Guide
- `Canvas2DStage` uploads a change of its canvas into the texture it has and builds a new one only for a canvas of another size; the sprite material is rebuilt only then
- `Canvas2DStage#needsUpdate` starts out `true`: the first `render()` shows what the canvas already carries
- `IProjection#getViewRect()`, and with it `ParallaxProjection#getViewRect()` and `OrthographicProjection#getViewRect()`, answers a `ProjectionViewRect` `{width, height, pixelRatioX, pixelRatioY}`, a new object on every call. See the Migration Guide
- the `.d.ts` files of the package carry the TSDoc of the sources, so an editor shows it for every export; the `.js` files carry the comments of the sources as well
- `PanControl2D` takes the default for an option that is passed as `null`, as it does for one that is left out
- perf `PanControl2D` allocates nothing on a `pointermove` and in `update()` once a frame loop has settled: the pan of the pointers is summed in place, and a mouse that moves over the page with no button down looks at no pointer

### Deprecated

- deprecate `TexturedSpritePool`, `TexturedSpriteMakeBaseSpriteArgs` and `TexturedSpriteGeometryParameters` in favour of `TexturedSpritesPool`, `TexturedSpritesMakeBaseSpriteArgs` and `TexturedSpritesGeometryParameters`: the plural belongs to the `TexturedSprites` module, as it does in `TexturedSpritesBasePool` and `TexturedSpritesMaterialParameters`, not to a single sprite. The old names stay as aliases of the new types for one release
- deprecate the `keyCodes` option and the `PanControl2D#keyCodes` field in favour of `keys`: `KeyboardEvent.keyCode` depends on the keyboard layout. `keyCodes` still decides as long as it holds anything other than `[87, 83, 65, 68]` and `keys` holds its default — a `keyCodes` passed in or rebound in place keeps working, and `keys` wins wherever it differs from its default
- deprecate `Stylesheets.getGlobalSheet()` in favour of `getSheet()`: there is one sheet per document or shadow root, not one global sheet. The old name stays as an alias of `getSheet()` for one release
- deprecate `PowerOf2ImageLoader`, `TextureImageLoader`, `TextureAtlasLoader` and `TileSetLoader`, with `ImageWithTexCoords`, `TextureImage`, `TextureAtlasData`, `TextureAtlasLoadOptions`, `TileSetData` and their callback types, in favour of `TextureStore`. The same image comes out of the two differently: a loader pads an image whose sides are no powers of 2 onto a canvas whose sides are, hands out its coordinates as a child of that canvas, starts from the texture class `nearest` and leaves the texture to its caller; the store loads the image as it is, its `imageCoords` are the root of the image, it starts from no texture class, and it keeps the texture. The padding to powers of 2 has no counterpart in the store. The loaders stay until a breaking release removes them. See the Migration Guide
- deprecate `TextureResource#load()` in favour of `activate()`. The old name stays until a breaking release removes it
- deprecate the instance method `TextureStore#load()` and the static `TextureStore.load()` in favour of `loadAsync()`. The instance `load()` resolves with the store however the attempt ends. The old names stay until a breaking release removes them
- deprecate `TextureStore#get()` in favour of `getAsync()`; its messages name `get()`. The old name stays until a breaking release removes it
- deprecate `TextureOptions#anisotrophy` and the texture classes `anisotrophy`, `anisotrophy-2`, `anisotrophy-4` and `no-anisotrophy` in favour of `anisotropy` and its classes, which write the same values. `anisotrophy` counts from 0, where 0 is none; in the `defaultOptions` of a `TextureFactory` it counts while `anisotropy` is missing. The old names stay until a breaking release removes them
- deprecate `Map2DSpatialHashGrid.getKey()` and `Map2DSpatialHashGridKeyType`: the grid finds its cells by coordinate and takes no key. `tileKey()` answers the same string, typed `string`

### Removed

- remove `VertexObjectPool#onDestroyVO`: `freeVO()` and `dispose()` release a vertex object without firing a callback. `onCreateVO` is unchanged
- remove `TileSpritesFactory#freeTileSprite()`: `destroyTile()` gives a tile sprite back to the pool, and is the call `IMapTileFactory` names
- remove the `DependencyProp` type: `DependencyDeclaration<Shape>` is the type the `Dependencies` constructor takes, and it holds the name of an entry against the shape wherever it can read it
- remove the write of the plane coordinates into the first element with the class `map2dCoords` from `CameraBasedVisibilityHelpers`: the helpers read and write no DOM, so they run in a host without one — a worker, Node — as they do in a browser. `CameraBasedVisibility#planeCoords2D` carries those coordinates for a page that wants to show them
- remove the upload marking from `VertexObjectPool#getVO()`: materializing a vertex object in a slot reads that slot and changes none of its data, so it marks no buffer of the pool any more
- remove `meshCount` from `VertexObjectDescription`, and with it the `VertexObjectDescriptor#meshCount` getter and `VertexObjectDescriptor#getInstanceCount()`. Every instanced attribute of a geometry advances once per instance, and the `instanceCount` of an instanced geometry is the `usedCount` of its pool
- remove the declaration maps and the source maps from the published package: both pointed at the TypeScript sources under `src/`, which the package does not contain, so neither "Go to definition" nor a debugger found anything behind them. The `.d.ts` and `.js` files only lose their `sourceMappingURL` comment
- remove the exports `postFixID` and `globalStylesID`: the class name `Stylesheets` hands out comes whole from the return value of `installRule()`, `retainRule()` and `addRule()`, and `globalStylesID` named a `<style>` element the module does not create. See the Migration Guide
- remove `compression` from `StringDataIdsChunk2DParams`: the chunk decodes plain base64 only. See the Migration Guide
- remove `IProjection#getZoom()`, `ParallaxProjection#getZoom()` and `OrthographicProjection#getZoom()`: the name answered two different questions. `getScaleFactor()` answers how large something appears, `ParallaxProjection#getParallaxFactor()` what the parallax value of `ParallaxProjection#getZoom()` answered. See the Migration Guide
- remove `printSceneGraphToConsole()` from the public API: a debug helper that wrote every node of a subtree to the console through `console.dir`, without a limit, and that nothing in the library called. `findRootNode()` stays. See the Migration Guide

### Fixed

- fix `StageRenderer` for a listener of `OnStageAdded`, `OnStageRemoved`, `OnAddToParent` or `OnRemoveFromParent` that throws: every listener hears its event, and `add()`, `remove()`, a write to `parent`, `attach()` and `detach()` run to their end before the error reaches the caller — one unchanged, several as an `AggregateError`. A renderer that leaves a host lets go of its frame loop, a child that leaves a `StageRenderer` is out of its stages and, removed through `remove()`, has its pass-target released, and a child that `add()` moves leaves its previous holder and joins the new one. A listener that disposes either renderer, or gives the child another holder, while it leaves its previous one ends the move there: no disposed renderer is wired into a host or takes a stage
- fix `StageRenderer` leaving a host: the host lets go of the renderer before the first listener of `OnRemoveFromParent` hears of the move, so a listener that disposes the renderer there leaves no frame loop driving it, wherever it stands among the listeners. An unsubscribe of that host that throws does not keep the renderer from giving up its other subscription there, and its error reaches the caller with those of the listeners
- fix `StageRenderer` joining a host whose `onResize()` or `onRenderFrame()` throws: the renderer gives back the subscription the host had already handed out and joins no holder — `parent` answers `undefined`, and no `OnAddToParent` goes out —, and the error reaches the caller together with those of the move out of the previous holder, after them. `new StageRenderer(host)` throws it and leaves the host no subscription of a renderer nobody holds
- fix `StageRenderer` composing pass nodes — with `buildOutputNode` or a `RootRenderPipeline` — without a stage: it draws its own clear and calls neither `buildOutputNode` nor the pipeline until a stage joins it, so neither `RootRenderPipeline.buildOutputNode()` nor a callback that reads its first pass gets an empty list
- fix `TextureStore#onResource()`: it calls its callback once — right away if the resource is there, otherwise with the first `parse()` that brings it — and no longer with every later `parse()` that names the id again, nor with a resource that takes the place of an evicted one
- fix the error `TextureResource` reports for an atlas json that names no image: it names the url the json came from, whatever `atlasUrl` names by then
- fix the messages of `TextureAtlasLoader` about a response that is no atlas json and about a json that names no image: they name the `path` of the `fileLoader` and the `url`, the url the json came from
- fix `FrameBasedAnimations#add()` for an array of frames: it copies the array, so a change the caller makes to it after the call leaves the animation as it was registered
- fix `AnimatedSpritesMaterial` for an animation whose duration is 0: it shows the first frame of that still image at every time and divides nothing by the duration
- fix `TexturedSprites#createSprite()`: the sprite starts with its size, tex coords, `texFlipDiagonal`, trim margins, position and rotation at 0, as in a slot no sprite has stood in, whatever the sprite that stood in its slot before carried
- fix `AnimatedSprite`: a sprite that `VertexObjectPool#createVO()` of an `AnimatedSpritesGeometry` hands out starts with its size, `animId`, `animOffset`, position and rotation at 0, as in a slot no sprite has stood in, whatever the sprite that stood in its slot before carried
- fix the labels of `TexturedSpritesMakeBaseSpriteArgs`, of the `makeBaseSpriteArgs` of the `AnimatedSpritesGeometry` constructor and the parameters of `BaseSprite#make()`: they read `halfWidth` and `halfHeight`, the half width and the half height of the base quad they take
- fix `TextureImageLoader`: the texture it hands out is named by the url of its image, as the one of `TileSetLoader` is; the texture of a `TextureAtlasLoader` is named by the resolved url of the image
- fix the order of `OnDisplayInit` and `OnDisplayStart`: `Display#start()` emits `OnDisplayInit` before `OnDisplayStart`, both within the call, and a listener attached afterwards receives the two in the same order
- fix a `stop()` or a `pause = true` inside a listener of `OnDisplayRestart`, and likewise inside one of `OnDisplayInit`: it holds the display in the pause, `OnDisplayPause` follows instead of `OnDisplayStart`, and a later `pause = false` starts the display again; a `pause = false` after it inside the same listener lets the display start with a single `OnDisplayRestart`
- fix a listener of `OnDisplayInit` that throws: `Display#start()` rejects with its error and the display does not start, and the next `start()` emits `OnDisplayInit` again, to every listener, those that received it before the throw included; once a start goes through, a listener attached afterwards receives it as well
- fix a listener of `OnDisplayStart` that throws: every listener of `OnDisplayStart` still hears the event, then the display goes into the pause as a `stop()` would put it there — `OnDisplayPause` follows, the display is off its frame loop, `pause` answers `true`, and a tab that becomes visible again does not start it — and `Display#start()` rejects with the error, or with an `AggregateError` when more than one listener throws. Before, the display went on running while `start()` rejected, and the listeners behind the one that threw never heard the start. The next `start()` emits `OnDisplayRestart` and `OnDisplayStart`
- fix a listener of `OnDisplayPause` that throws: every listener of `OnDisplayPause` still hears the event, and `pause = true` or `Display#stop()` throws its error afterwards — an `AggregateError` when more than one listener throws. When that pause follows a listener of `OnDisplayStart` that throws, `Display#start()` rejects with an `AggregateError` whose `errors` carry the error of the start and the error of the pause
- fix a tick of the animation loop of three without a timestamp — the one three runs right away as it starts its loop, at the end of an XR session among others: it reaches no `FrameLoop` and goes into no fps measurement
- fix `Display#dispose()` with a listener that throws: a listener of `OnDisplayPause` — a running display pauses first — or of `OnDisplayDispose` that throws does not stop the teardown. Every listener of `OnDisplayDispose` hears the event, the display comes off its frame loop and drops every listener, a canvas handed in goes back as the display found it, the renderer is released and a container the display built leaves the DOM; only then does `dispose()` throw the error — an `AggregateError` when more than one listener of the event throws, and an `AggregateError` of the pause error and the dispose error when listeners of both events throw. A `Display` constructor that fails and meets such a listener as it takes itself down again throws an `AggregateError` of its own error and that of the listener
- fix `Display#dispose()` of a WebGPU renderer while the page is hidden: the release no longer gives up waiting for two animation frames after two seconds in a hidden tab, where the page draws none, and destroys the device before the page has presented the canvas. It waits until the page is visible again and has drawn two frames, also when the page is hidden only while the release waits; the two seconds count only while the page is visible. A display built meanwhile on a canvas handed in waits as well
- fix a `stop()` or a `pause = true` that lands while `Display#start()` waits for the renderer or for its `beforeStartCallback`: the display does not start, and the promise resolves with it. A `pause = false` after it lets the start through
- fix `Display#pause` before the first start: once `stop()` or `pause = true` has been called it answers `true` — also when that call keeps a pending `start()` from starting the display — until a `pause = false` or the next `start()` lets the display run
- fix `Chronometer#update()`, `#start()` and `#stop()` with a time before the latest one the chronometer has seen: `deltaTime` is `0` and `time` stays where it is, across a pause as well, so `FixedFrameLoop#alpha` stays in `[0, 1)` when a frame timestamp lies before the start of the display
- fix `Chronometer` with a `time` of `Infinity` or `-Infinity`: it counts as not given, as `NaN` does, the chronometer reads `performance.now() / 1000` in its place, and `time` stays finite
- fix `TexturedSpritesMaterial` (and `AnimatedSpritesMaterial`, which builds on it): a sprite is scaled to its `quadSize` before it is rotated, so a sprite that is not square turns as the rectangle it is. The unit quad used to be rotated first and stretched afterwards, which drew a rotated sprite of 4 × 1 at a quarter turn as 4 × 1 again and every other angle as a parallelogram; flat sprites and billboards alike. Sprites without rotation, and square ones, draw exactly as before
- fix `billboardVertexByInstancePosition()`, and with it `TexturedSpritesMaterial` and `AnimatedSpritesMaterial` with `renderAsBillboards`: a billboard faces the camera position also when its mesh or a parent of it is moved, turned or scaled evenly on all axes
- fix the color of a `TexturedSprite`: `TexturedSpritesMaterial` multiplies what it draws by it, alpha included, so `setColor()` and `setColorValues()` tint the sprite; white, the color every sprite starts with, leaves it as it is. `AnimatedSpritesMaterial` does the same for a geometry with a `color` attribute; `AnimatedSprite` has none, so its sprites draw untinted
- fix the options of `TexturedSpritesMaterial` and `AnimatedSpritesMaterial`: every three.js material parameter among them — `transparent`, `blending`, `depthWrite` and the rest — reaches the material, as it does through `TexturedSprites` for options handed in as its material argument; an `alphaTest` or `alphaTestNode` among them takes the place of the default alpha test at `0.001`
- fix `VertexObjectBuffer#copy()`: it judges every buffer before it writes the first of them — the source has a buffer of that name, and its elements fit their target at `targetObjectOffset` — so a copy that is refused leaves the target exactly as it was. Both throws used to come from inside the writing loop, with everything written before them left standing: the `Error` for a buffer name the source does not have, and the bare `RangeError` reading `offset is out of bounds` that the typed array raises. Two descriptions that agree on a `bufferName` while sizing it differently are what reaches the second of those — the object counts match, one buffer fits and the next overruns
- fix `VertexObjectBuffer#copyArray()`: it measures the source against the buffer before writing and throws a `RangeError` naming the class, the method, the buffer and the numbers, where the overrun used to surface as `offset is out of bounds` and named nothing. A source array shorter than the buffer is taken as it always was
- fix the `targetObjectOffset` of `VertexObjectBuffer#copy()` and `#copyArray()`: on a buffer that has something to write into, a value that is no integer of 0 or more throws a `RangeError` naming the method and the value. A buffer that has nothing — that of a disposed pool, or one over a description without attributes — is met earlier: `copy()` returns without looking at the offset, and `copyArray()` throws for the buffer it lacks. A fraction used to reach the typed array as an element offset, and the write landed inside an object instead of on its boundary, shifting every value of the copy against the layout without a word
- fix `TileSpritesFactory#createTile()`: it resolves the tile set and the atlas frame of a tile before it takes a slot out of the instanced pool. A factory without a tile set threw after the slot was gone, and nothing on that path books a slot back, so the pool ran empty frame by frame until it handed out nothing at all
- fix the errors of `TileSpritesFactory#createTile()` for a factory without a `tileDataProvider` or without a `tileSet`: they name `TileSpritesFactory#createTile()`, the field to set and the tile the factory was building
- fix the published type declaration of `texture/TextureResource`: it imported `./types.ts` with the suffix of the source instead of `./types.js`, an extension that does not exist in the package
- fix the tile coordinates `CameraBasedVisibility` computes for a map whose `xOffset` or `yOffset` lies outside the first tile: the view rectangle of a tile, the box it is tested with and the tiles the search walks on to are the ones of the tile coordinate they belong to. The query these are derived from was handed a coordinate without the map offset while it reads one with it, which shifted every tile of such a map by `floor(-offset / tileSize)` tiles against the tile coordinate it was found under. An offset within the first tile — the usual `-tileSize / 2` among them — was and is unaffected
- fix `VertexObjectPool#freeVO()`: the vacated slot is cleared on both the last-index and the swap path, so a freed index holds no vertex object — `getVO()` on it returns `undefined` and the internal index keeps nothing alive
- fix `VertexObjectPool#freeVO()`: the swap path tolerates an index slot that `createFromAttributes()` raised `usedCount` past without materializing a vertex object
- fix `VertexObjectPool#resize()`: shrinking unlinks every vertex object from the new capacity onwards, so a later read or write on one of them fails loudly
- fix the `VOBufferPool#usedCount` setter: the value is clamped to `[0, capacity]`, which keeps `availableCount` within `[0, capacity]` and every index handed out by `createVO()` inside the buffer. Every writing path — `clear()`, `createFromAttributes()` and `fromBuffersData()` — goes through the setter, so the clamp is an invariant of the class. `dispose()` sets the count straight on the field, because it is the write that makes the pool a disposed one, and the `0` it writes lies in `[0, capacity]` like any other
- fix the upload range of every geometry attribute: it spans `itemSize * vertexCount * usedCount` elements, so a pool with a `vertexCount` above `1` — quads built through `VertexObjectGeometry`, for instance — uploads every vertex of every object it has in use
- fix `VOBufferGeometry#update()` and `InstancedVOBufferGeometry#update()` for a pool that was disposed while the geometry still reads it: the buffers of such a pool are gone, and the geometry leaves the attributes built on them alone
- fix `InstancedVOBufferGeometry#update()` for the `[pool, capacity, BufferGeometry]` constructor variant: an attribute that none of the geometry's pools declares stays as it is. That is what the attributes copied from the given `BufferGeometry` need — no pool declares them, and this constructor path has no base pool to resolve them against
- fix `InstancedVOBufferGeometry#detachInstancedPool()` and both `dispose()` methods: giving up a route removes exactly the attributes that route put on the geometry, even when two pools share their typed arrays or declare the same attribute name. A pool is therefore safe to `resize()` once its last route to any geometry is gone
- fix the attribute slot a route took over: giving up that route hands the slot back to the route it took it from — the base route, or an attribute copied from a `BufferGeometry` passed to the `InstancedVOBufferGeometry` constructor
- fix the pool an attribute name resolves to in `InstancedVOBufferGeometry#update()`: it is the pool that feeds the attribute currently sitting in that slot. The base and the instanced route may therefore declare the same attribute name
- fix `TexturedSprites#createSprite()` and `TexturedSprites#freeSprite()` losing their bind to the sprite pool when called as `sprites.createSprite()` and `sprites.freeSprite(sprite)`; both run on the sprite pool of the mesh they are called on
- fix `AnimatedSpritesMaterial` crashing when constructed with, or assigned, an `animsMap` texture whose image has not loaded yet; it falls back to the neutral texture coordinates until an `AnimatedSpritesMaterial#touchAnimsMap()` call picks up the loaded image
- fix a generated setter to accept a typed array like it accepts a plain array: `b.setPos(a.getPos())` writes the values `a` carries
- fix a generated setter and `VertexObjectBuffer#copyAttributes()`: when the caller passes fewer values than `vertexCount * size`, unwritten components keep their previous value; single- and multi-component attributes behave the same way
- fix `OrthographicProjection#updateViewRect()` for a projection built without specs: `viewSpecs` holds `{fit: 'fill'}` from construction on, the default `ParallaxProjection` starts from as well
- fix `fitIntoRectangle()` for spec numbers that are not finite or not above 0: such a `pixelZoom` zooms by 1, so the view is the container, the same as a `Display#pixelZoom` of 0; such a `width` or `height` is a side `contain` and `cover` do not constrain, as `0` is; such a `minPixelZoom` or `maxPixelZoom` does not apply. None of them turns the container into a view that is infinite, negative or `NaN`
- fix `OrthographicProjection#updateViewRect()` and `ParallaxProjection#updateViewRect()` for a container or a view without area: a width or a height that is not a finite number above 0 leaves the view, the pixel ratio and the camera values of the projection as they are. Specs that give no view with an area keep the last view, while the pixel ratio follows the new container; a projection that has no view yet stays as it is. Until the first call that gives a view with an area, `getViewRect()` reports `{width: 0, height: 0, pixelRatioX: 0, pixelRatioY: 0}`
- fix `ParallaxProjection` and `OrthographicProjection` for camera values in their specs that no camera can be built from: a `distanceToProjectionPlane`, `near` or `far` that is not a finite number counts as not given, and so does a `distanceToProjectionPlane` or `near` of 0 or below on a `ParallaxProjection`, whose field of view follows from that distance. A `far` that is not above the `near` in effect sends both back to their defaults, `0.1` and `100000`
- fix `InstancedVertexObjectGeometry`: a base capacity of `0` passed to the constructor reaches the base pool instead of becoming `1` — the same value `InstancedVOBufferGeometry` takes at that place
- fix `Display#canvas` after `dispose()`: it answers with `Display#canvas is not available: this display has been disposed` instead of a `TypeError` about a property of `undefined`
- fix `Display#nextFrame()`: a promise still pending when `dispose()` runs is rejected, instead of waiting for a frame that is never rendered again
- fix `TextureStore#get()`, `#whenReady()` and `#whenResource()`: a promise still pending when `dispose()` runs is rejected with an error naming the class and the state, instead of waiting for an event that never comes again. A call on a store that is already disposed is rejected right away
- fix `TextureStore#get()` for a value that is already there when it is called: it resolves with that value, instead of leaving the promise pending for good and reporting a `ReferenceError` through `console.warn`
- fix the moment a `TextureResource` releases a texture it replaces: the successor is published on the `texture` signal first, and only then does the predecessor fall. No subscriber of the `texture` event, and no read of `TextureResource#texture`, ever reaches a texture that is already disposed
- fix the clean-up chain of `TextureResource#load()`: every effect it registers is attached to the resource and torn down with it, so `load()` adds no listener of its own to the resource
- fix the `TileBox` pool of `CameraBasedVisibility`: every recomputation that finds the map plane leaves it holding the tiles that run visited and no others, and a frame in which the camera looks past the plane leaves it as it stands. A camera travelling far no longer leaves a `Box3`, a `Vector3` and a `Map2DTileCoords` behind per tile it has passed, and a tile that stays visible keeps its pooled objects as before
- fix the gpu buffer of an attribute that a second route pushed out of an attribute slot of an `InstancedVOBufferGeometry`: it stayed with the renderer with nothing left to reach it. three.js frees one attribute per name through the dispose event of the geometry — the one sitting in the slot at that moment — so the second route is refused instead
- fix the listener `FixedFrameLoop` leaves on its `Display`: the loop takes its own `OnDisplayDispose` subscription off again, so a display that outlives a series of short-lived loops no longer collects one closure over a spent loop per loop
- fix `Stylesheets.installRule()`: a name carries exactly one rule in the stylesheet of its root, and a call with a different `css` rewrites that rule instead of appending another one. A name carries one rule per root, however many displays, containers and fullscreen toggles install it
- fix a `Display` that is disposed before its renderer is ready: a `start()` that waits for the renderer rejects once the renderer is ready, and the display never subscribes to its frame loop, which is left with no subscriber to carry
- fix `Display#dispose()` for a renderer that is still initializing or still has work on the GPU: the renderer is released once its init is through and the GPU has run the work submitted to it, or once the device reports itself lost, or after two seconds with a warning on the console, so a `dispose()` during the init takes the device, the context and the animation loop of three along, and an init that fails ends without an unhandled rejection. Under WebGPU the release then waits until the page has drawn two more animation frames, or for two more seconds while it draws none, so under Firefox with WebGPU the page keeps its `requestAnimationFrame` when the canvas stays in the document — a canvas handed to the constructor, or that of an adopted `WebGPURenderer`. `dispose()` itself stays synchronous — `renderer` is `undefined` and a container the display built is out of the DOM when it returns, and the renderer is released after that
- fix `Display#dispose()` for a canvas handed to the constructor: the canvas carries a new `Display` afterwards. Under the WebGL backend three loses the context of the canvas as it releases the renderer, and a canvas keeps its one WebGL context for good, so the release keeps that context restorable and leaves it lost until a `Display` is built on the canvas again; that display — built while the release is still running, as in a remount under React StrictMode, or any time later — restores the context and then initializes its renderer. Only a `Display` restores it: a `WebGPURenderer` or a `getContext('webgl2')` of your own on that canvas gets the lost context. A context that has not come back after two seconds ends the wait with a console warning and stays restorable, and the next `Display` built on the canvas tries again
- fix the point helpers `CameraBasedVisibilityHelpers` draws: each one frees the box geometry and the material it is built from as the helpers are taken down or rebuilt, so a scene with the helpers switched on no longer collects a geometry and a material per point helper and per update
- fix `Map2DTileRenderer#dispose()`: every tile the renderer holds goes back to the factory through `destroyTile()`, so a `TileSpritesFactory` handed on to a second renderer gets the sprite pool slots of the first one back instead of finding them taken
- fix `PanControl2D#dispose()`: the cursor class comes off the `cursorStylesTarget` element the caller handed in, and the pan collected from a drag that was still running is dropped instead of being delivered by the next `update()`. A control that was hiding the cursor emits one last `restoreCursor` event on the way out, while its subscribers can still hear it. A disposed control takes no more rules from a stylesheet that is not its own — a write to `cursorPanStyle` does nothing — and `dispose()` gives the cursor rule of the control back. `update()` of a disposed control does nothing: the view stays where it is, whatever the `speed…` fields hold, and no `update` event goes out. See the Migration Guide
- fix the helper nodes `CameraBasedVisibilityHelpers` and `RectangularVisibilityAreaHelpers` build before a scene has been handed to them: switching the helpers on, or updating them, builds nothing while there is no scene to put the nodes into, so a set of `Box3Helper`s, `PlaneHelper`s and point helpers that no scene shows and nothing releases again is never created. The first `update()` after `add(scene)` puts the whole set in
- fix the moment `Canvas2DStage` releases the texture it replaces: the successor sits on the sprite material before the predecessor falls, so neither the material nor a read of `Canvas2DStage#texture` ever reaches a texture that is already disposed
- fix `Display#dispose()`: a container the display created inside a host element comes out of the DOM with the canvas in it, so a host that carries one display after another collects no dead canvas per cycle. A canvas or a renderer handed to the constructor keeps its place — it belongs to the caller
- fix the `Display` constructor for a first argument that is neither an HTML element nor a `WebGPURenderer`: it throws a `TypeError` naming what it takes, the same one a `WebGLRenderer` gets, instead of failing inside the renderer initialization with a message about a property of `undefined`
- fix a renderer that fails to initialize: the display emits its `error` event with the reason instead of leaving an unhandled rejection behind. `Display#start()` still rejects with the same error
- fix the fps `FrameLoop` measures after a pause: the first sample of the new measurement window is reported on its own, without the samples from before the pause averaged into it
- fix the coordinates `PanControl2D` measures a drag with: the pan is the difference of two client positions of the pointer, and no element's rectangle enters it. Measuring against the element under the pointer moved the reference rectangle mid-drag as the pointer crossed other elements, and a shadow root retargeted it onto the host on top of that
- fix `PanControl2D#pointerDisabled`: switching the pointer off drops the pan collected up to that moment instead of holding it back and delivering it in one jump when the pointer is switched on again
- fix the `update` event of `PanControl2D`: it goes out whenever `update()` moved the `panView`, including a control with both input sources switched off whose `speed…` fields were set by hand, and on the first `update()` after a new state was assigned to `panView`, even when that same state is assigned once more before it
- fix `RepeatingTilesProvider#getTileIdAt()` on a pattern without cells — the default pattern among them: it answers with `0`, the value `getTileIdsWithin()` fills such a pattern with, instead of computing an index through a modulo by zero and returning an `undefined` under a signature that promises a `number`
- fix `DataIdsChunk2D#readDataIdAt()` and `#readDataIdAtLocal()` for a coordinate outside the chunk: both hold it against the width and the height of the chunk and answer with `undefined`. An `x` past either edge folded into the neighbouring row and answered with a foreign id that looked valid
- fix `PanControl2D#keyboardDisabled`, `#pointerDisabled` and `unsubscribe()`: each of these ways gives back what the input sources are holding — the keys currently pushing a `speed…` field, the pan collected in a drag and a hidden cursor. A `speed…` value a caller wrote by hand is left as it is and keeps moving `panView` on a control that is not disposed
- fix the `Display` constructor: a renderer that fails to build after the constructor has put its own container into the host element takes that container back out before the error reaches the caller. A canvas or a container handed to the constructor is left where it is
- fix `RepeatingTilesProvider#getTileIdsWithin()` for a rectangle whose left edge falls inside the pattern and that spans more than two pieces of it: the pattern is carried on by the length of the piece just written, so every repetition after the second picks up at the column that follows it. This is the `'horizontal'` and the `'none'` axis limit; `'vertical'` does not repeat along this axis
- fix `StageRenderer#pipeline` and `StageRenderer#buildOutputNode`: assigning a different pipeline, or assigning or clearing `buildOutputNode`, rebuilds `pipeline.outputNode` on the next render, so the new pipeline draws the stages and not its placeholder output
- fix `StageRenderer` with pass nodes: a stage that changes its camera — `Stage2D#projection` or `Stage2D#camera` assigned — gets a new pass node on the next render. The renderer listens for `OnStageAfterCameraChanged` on every eventized stage it holds and stops on `remove()`
- fix `StageRenderer#renderTo()`: `renderer.autoClear` is restored when a stage throws, in the plain mode and in the pipeline mode
- fix `StageRenderer#renderOrder`: every stage of a listed name renders at that position, in the order the stages were added; a name or `*` listed twice places its stages once; a stage renamed after `add()` is sorted under its new name from the next frame on
- fix `Stage2D#camera`: assigning `undefined` hands back to the projection's camera on the spot, created then if the container already has an area
- fix `Stage2D`: `OnStageAfterCameraChanged` goes out on every change of the camera with the camera it replaced, a change of `projection` included
- fix `Stage2D#width` and `#height` on a change of `projection`: the size goes to 0 together with the camera of the previous projection, `projection = undefined` included, and stays 0 until the projection in place gives a view with an area. `OnStageResize` announces the first view of the new projection, also when it has the size of the previous one, and sends nothing for the drop to 0
- fix `RepeatingTilesProvider#getTileIdsWithin()` with the `'vertical'` axis limit for a rectangle whose left edge falls inside the pattern: each row starts at the pattern column of that edge and holds `0` right of the pattern — the values `getTileIdAt()` answers for those cells. The call threw a `RangeError`
- fix `Map2D` away from the world origin or under a moved parent: the tiles are drawn and culled in the local space of the map, and its world transform applies once. The tile renderer nodes were shifted by the world position of the map a second time — a map at `(t, 0, 0)` drew its tiles at `2t` — and `CameraBasedVisibility` tested boxes shifted the same way against the frustum. `Map2DTileStreamer` hands the renderers the `offset` of the visibilitor as their position; `IMap2DVisibleTiles#translate` is still filled and names the world position of the map node, but goes into no position. `TileBox#box` is in the local space of the map, so the tile box helpers of `CameraBasedVisibilityHelpers` belong into the map node (`helpers.add(map2d)`)
- fix `Map2D#visibilitor` and `Map2DTileStreamer#visibilitor`: a visibilitor that replaces another one has the tiles built again — the next `update()` clears every renderer and the visibilitor in place lays out the whole set. After switching from A to B and back to A, the tiles B had added stayed drawn in the renderers. `Map2D#visibilitor` reads and writes the visibilitor of its streamer; the first visibilitor, and the one already held, cost nothing
- fix `TileSet`: it throws a `RangeError` naming the option and the value for a `tileWidth` or `tileHeight` that is no finite number above 0, for a negative or non-finite `margin`, `padding` or `spacing`, for a `tileCount` that is no whole number of 1 or more, and for a non-finite width or height of the `baseCoords` — a typo in a catalog ends as a `RangeError`, and a `TextureResource` reports it as an `error` with `source: 'texture'`
- fix `TextureResource` animation data: an entry that is no object (`null`, a number, a string) is skipped and reported with `source: 'frameBasedAnimations'`, and the other entries of the same map are registered
- fix an atlas `TextureResource` whose `overrideImageUrl` is cleared, directly or by a `parse()` without it: it loads the image its json names again; a json that names none is reported as an `error` with `source: 'atlas'`
- fix a tile set `TextureResource` whose `tileSetOptions` `TileSet` refuses or that are cleared: it offers no `tileSet`, no `atlas` and no `frameBasedAnimations` built from other options — the getters answer `undefined`, the retained events are cleared instead of carrying `undefined`, and a later `TextureStore#on()` or `TextureStore#get()` waits for the next tile set. A refusal is reported as an `error` with `source: 'texture'` whether the image arrives or the options change, so neither the `tileSetOptions` setter nor `TextureStore#parse()` throws
- fix `TileSet` with a fractional `padding`: each tile is laid out by twice the whole padding, so a `padding` of `1.5` steps tiles of `10` px by `13` px and fits as many as the image holds
- fix `TextureResource#frameBasedAnimations`: it is taken back once `frameBasedAnimationsData` is cleared, also by a `TextureStore#parse()` whose item carries no animation data — the getter answers `undefined` and the retained event is cleared
- fix an atlas `TextureResource` whose `atlasJson` is cleared or cannot be read: it offers no `atlas` and no `frameBasedAnimations` built from it, and the texture stays. A json that `TexturePackerJson` cannot read is reported as an `error` with `source: 'texture'` once the image it names is there; the `atlasJson` setter does not throw
- fix `TextureResource`: every subscriber of `imageCoords`, `atlas`, `tileSet`, `texture` and `frameBasedAnimations` is called and the retained value is written, also behind a subscriber that throws, and the throw reaches the code that wrote the value once every subscriber has heard it; a tile set and its atlas are published together, and a throw while the resource publishes what it loaded arrives as an `error` with `source: 'texture'`
- fix an atlas `TextureResource` whose `atlasJson` is written while the fetch of its `atlasUrl` is under way: the write aborts that fetch, and neither its json nor its failure arrives after the write
- fix `TextureResource#load()` on a tile set or atlas resource whose `tileSetOptions` or `atlasUrl` are empty at the call: the effects of its shape are registered all the same, and a value set later builds the tile set or the atlas
- fix `TextureResource`: it owns a texture before it publishes it, so a subscriber that throws or disposes the resource leaves no texture behind that is never released
- fix `new TextureResource(id, type)`: the resource carries the setters and the effects of its `type` — an `'atlas'` resource takes `atlasUrl`, `atlasJson` and `overrideImageUrl`, a `'tileset'` resource `tileSetOptions`, and `load()` registers the effects of that shape. The static factories write the first values and nothing more
- fix an atlas `TextureResource` whose `atlasJson` is written before `load()`: it builds its atlas once the image it names is there, and the fetch of the `atlasUrl` it was written after does not start and does not replace it. An `atlasUrl` written after the json is fetched
- fix `PowerOf2ImageLoader`, `TextureImageLoader` and `TileSetLoader`: a throw in the `load` event of the image goes to the error callback, so `loadAsync()` rejects; a missing 2d context is reported as an error, and a texture that was already built is disposed
- fix the index buffer of a `VertexObjectGeometry`: the indices of object `i` start at `i × vertexCount`, also for a description whose `indices` leave a vertex unused (`vertexCount: 4, indices: [0, 1, 2]`)
- fix `VertexObjectPool#clear()` and a lower `usedCount`, `fromBuffersData()` included: every vertex object in a slot the count gives up is let go of, as `freeVO()` does. A vertex object created afterwards shares its slot with none of them, and freeing one of them leaves the live objects where they are
- fix `VertexObjectPool#getVO()`: it answers `undefined` for an index that is no integer in `0` … `usedCount - 1` — a negative or fractional index builds no vertex object
- fix `getter: false` and `setter: false` on an attribute: the vertex object gets no accessor for it
- fix a component named like its attribute (`foo: {components: ['foo', 'bar']}` with one vertex): it gets its accessor
- fix the horizontal inner margin `getContentAreaSize()` and `Display#resize()` subtract: it is taken from the left and right border and padding, so a canvas or size element with a border on top or bottom only keeps its full width
- fix a `resize-to` value that is not a valid CSS selector: it is reported once via `console.warn` and falls back to `resizeToElement` or the canvas, like a selector that finds nothing
- fix the `Display.MaxResolution` warning: it names the canvas size that was requested, in device pixels, before the clamp, and goes out once when either side exceeds the limit
- fix the pointer handling of `PanControl2D`: a `pointercancel` ends a drag and drops what it collected, a `pointerdown` always anchors at its own position, a released pointer delivers the movement up to its release with the next `update()`, and a mouse drag ends where its pan button goes up, also while another button stays down, and the cursor comes back as the drag ends
- fix `Dependencies#update()`: it writes every key the `Dependencies` was declared with, and a declared key the argument leaves out as absent — the reading `equals()` gives a missing key. `changed()` with a key left out reports the change once, and the call after it answers `false`
- fix `findNextPowerOf2()` and `isPowerOf2()` for every number a double holds: `findNextPowerOf2()` answers the smallest power of two that is at least its argument, `1` for everything up to `1`, `Infinity` above `2 ** 1023` and `NaN` for `NaN`; `isPowerOf2()` answers `true` for the integer powers of two from `1` to `2 ** 1023` and `false` for every fraction, negative number, `Infinity` and `NaN`
- fix `unpick()`: it keeps every enumerable symbol key it is not asked to remove, as it keeps the string keys
- fix `AnimatedSpritesMaterial`: the `time` option of the constructor sets the animation time the material starts at
- fix `RepeatingTilesProvider#getTileIdsWithin()` for a `limitToAxis` other than `'horizontal'`, `'vertical'` and `'none'`, which JavaScript can assign: the value counts as `'none'`, as in `getTileIdAt()`, so the pattern repeats along both axes and every cell of the rectangle is written
- fix `Canvas2DStage#setContainerSize()`: the size goes through the public `stageRenderer`, whose `width` and `height` then hold the container size instead of staying `0`. A `pipeline` set on that renderer gets an internal render target of the container size rather than the 1×1 minimum. From there the renderer decides whether anything moves, and it weighs its own size against the size of every stage item: a call with the size it already answers with still reaches the stages that have not taken it yet, and leaves the render target and the stages that carry it alone.
- fix the name of an `InstancedVOBufferGeometry` built from a `BufferGeometry`: `name` answers `'InstancedVOBufferGeometry'`, as it does for the other constructor variant, and takes no name from the geometry it was built from
- fix `RectangularVisibilityAreaHelpers#update()`: it builds its node only while `show` is `true`, and it keeps the node it built. A caller that calls `update()` every frame allocates no line geometry per frame, and a helper that is switched off stays down
- fix `RectangularVisibilityAreaHelpers#remove(scene)` with a scene the helper was never handed: its node stays where it is
- fix the texture behind an atlas whose json cannot be read: `TextureAtlasLoader` releases it when `TexturePackerJson.parse()` refuses the json inside the load callback of the image. The texture is built for that atlas alone and reaches no caller on this path — the error callback carries the error, not the texture — so every atlas json that could not be read cost one texture
- fix `Stage2D#resize()` for a projection that refuses the camera: a `TypeError` out of `updateCamera()` leaves `width`, `height`, `containerWidth`, `containerHeight` and `needsUpdate` the way it found them. A `resize()` on the stage itself therefore goes through with the same numbers as soon as the camera fits — with the container size written along the way, a second `resize()` with those numbers fell out of the size guard and the stage was stuck reporting a view it had never announced. Through a `StageRenderer` the same recovery holds: while a stage refuses the size, the renderer keeps the one it had and the stage item of that stage keeps its own, so the second attempt with those numbers reaches the stage again
- fix `StageRenderer#resize()` for a stage that refuses the size: `width` and `height` of the renderer stay the way the call found them, and so does the size of the stage item of every stage that refused — a stage that took the size keeps it, item and all. Each of the other stages is asked for the size all the same. A call is carried out as long as one stage item still owes the size the renderer answers with, so the size the renderer fell back to reaches the stages that moved past it, and the very same call goes through again as soon as the refusing stage takes the size, reaching exactly the stages that still owe it. Several stages refusing at once come out as one `AggregateError` naming how many of them it was, and a render target that refuses the size joins that error without counting as a stage; a single error comes out unchanged, so a `TypeError` of a projection reaches the caller as a `TypeError`
- fix `HelpersManager#removeFromScene(scene)` with a scene this manager was never given: that scene is searched for the nodes of the manager and the root above the scene the manager holds is left standing. `remove()` and the `scene` setter take the held scene and the root above it down together
- fix `Map2DTileRenderer` with a full `TileSpritesGeometry`: a tile the instanced pool had no slot for is built once a tile leaves the view and gives its slot back. The factory used to answer such a tile with `undefined`, the renderer took that as "no tile here" and did not ask again while the tile stayed in view, so the map kept holes after panning freed slots. The renderer warns once per instance through `console.warn` that the factory ran out of room
- fix `VertexObjectPool#getVO()`: a slot filled through `createFromAttributes()`, `fromBuffersData()` or a snapshot keeps its data when its vertex object is materialized. The `voInitialize` hook ran there as well and wrote over it without marking anything for upload — a `TexturedSprite` restored from a snapshot turned white on the CPU side on its first read, while the GPU showed the imported colour until the next upload of that buffer carried the white along
- fix `VertexObjectBuffer#toAttributeArrays()` and `#copyWithin()`: both throw a `RangeError` naming the values for an object index outside `0` … `capacity` or one that is not an integer, as `copy()` and `copyArray()` already do. `toAttributeArrays()` used to pad the result with zeros for an end past the capacity and to read from the end of the buffer for a negative start; `copyWithin()` passed every value straight to `TypedArray#copyWithin`, which quietly clamps a target reaching past the capacity and counts a negative value from the end
- fix `VertexObjectDescriptor`: an attribute that declares neither a `size` nor `components` throws a `RangeError` naming the attribute, instead of being taken as a size of `1`
- fix `VertexObjects`: it accepts an `InstancedVOBufferGeometry` and not only the typed `InstancedVertexObjectGeometry` built on it, so the untyped layer can be rendered through the module's own `THREE.Mesh` as well
- fix `VOBufferGeometry#update()` and `InstancedVOBufferGeometry#update()` once the geometry itself has been disposed: both are a no-op from there on, so a pool handed in and still alive afterwards no longer pulls the draw range — and, on the instanced geometry, `instanceCount` — back up on a geometry that has no attribute left to draw
- fix `InstancedVOBufferGeometry#attachInstancedPool()` on a geometry that has been disposed: it throws instead of building a new route — attributes and a pool attachment included — that nothing ever releases again
- fix `Display.MaxResolution`: it bounds the drawing buffer in device pixels — the CSS size times the pixel ratio, the CSS size itself while `pixelZoom` is above 0 — so the drawing buffer stays within the limit at a device pixel ratio of 2 or 3 as well
- fix `Display#styleImageRendering`: it takes effect with the next `resize()`, whether or not the size changes, and a change emits no `OnDisplayResize`
- fix a `resizeTo` callback whose result is `undefined` or holds a value that is not a finite number: it counts as no size, and the display takes the window under `resize-to="window"` or `"fullscreen"`, and 300 × 150 otherwise; the renderer gets no `NaN`
- fix `Display#dispose()` for a canvas handed to the constructor: the display gives it back as it found it — its classes, the inline `width`, `height` and `image-rendering`, the `touch-action` attribute, the `width` and `height` attributes and the `data-engine` attribute of three go back to what they were; under the WebGL backend the context stays lost and restorable. The rules behind this are written down in [docs/resource-lifecycle.md](https://github.com/spearwolf/twopoint5d/blob/main/packages/twopoint5d/docs/resource-lifecycle.md)
- fix `PanControl2D#cursorPanStyle` and the `cursorPanStyle` option: they take only a value the browser accepts for the CSS property `cursor` (`CSS.supports()`); any other value is refused with a console warning, the control keeps its cursor style, and the option falls back to `'none'`
- fix a `Display` constructor that throws after it has built or taken over its renderer: it releases the renderer, gives a canvas handed in back as it found it and takes its own container out of the host
- fix the release of a renderer whose WebGL init failed: it takes the `webglcontextlost` listener of three off the canvas
- fix `Map2DTileStreamer#removeTileRenderer()`, and with it `Map2D#removeTileRenderer()`: the renderer goes off empty, through `clearTiles()`, and builds the tiles of the view anew once it is added again. A renderer taken off and added again held tiles that had left the view in the meantime and occupied pool slots with them, and it went on drawing the tiles of a grid that had changed since with their old size and texture coordinates. When `clearTiles()` throws, the renderer stays on the streamer and on the map, and the error goes on: a second call gives back the tiles that remain and takes it off, and an `update()` in between lays out the whole tile set in it again
- fix `Map2D#tileStreamer` when the `clearTiles()` of a tile renderer throws as it comes off the streamer that leaves: the map stays on that streamer with every one of its renderers — those taken off before the throw go back onto it empty, and the next `update()` lays out the whole tile set in them again — and the error goes on unchanged, so that every renderer stays on exactly one streamer. Assigning the streamer again takes the move up
- fix `Map2DTileRenderer#removeTile()` and `#reuseTile()` for a tile factory whose tiles can be falsy, such as the numeric handle `0`: `removeTile()` gives the tile back through `destroyTile()` instead of losing its slot, and `reuseTile()` keeps to the `tilesChanged` rule
- fix `CameraBasedVisibility#frustumBoxScale`: it scales the box a tile is tested with by the value in tile width and tile height as it already did in `depth` — each side moves out by `(scale - 1) / 2` of the tile size. A side used to move out by `(scale - 1)` of it, so the default 1.1 tested a box 1.2 times the tile; the tiles at the edge of the view are dropped a little earlier
- fix `Map2DSpatialHashGrid`: a renderable of width or height 0 on a cell border lies in the cell of its upper left corner, where `findWithin()` finds it; `remove()` takes a renderable out of every cell `add()` put it into, also after its `aabb` changed; `add()` of a renderable the grid holds moves it to the cells of its current `aabb`; `findWithin()` with an `aabb` of width or height 0 looks into the cell its corner lies in
- fix `CameraBasedVisibility`: the probe rays and the frustum test take the near and far plane from `camera.coordinateSystem` and `camera.reversedDepth`. This matters for a camera a WebGPU renderer has rendered with and for a renderer with `reversedDepthBuffer`; a perspective camera with reversed depth finds the map plane
- fix `ChunkQuadTreeNode#subdivide()` and `#appendChunk()`: a chunk of width or height 0 whose edge lies on an axis goes to the west or north side of it, and `subdivide()` comes to an end for such chunks
- fix the shared image cache of `TextureStore`: a resource whose texture classes or renderer change builds its new texture from the image it already has, and an image still loading stays in the cache. The cache gives an image up one microtask after the last resource lets go of it, and every resource gives back the entry it took, so a load that failed and was retried by another resource leaves the retry cached
- fix `TextureStore#get()` for a resource that cannot deliver: it rejects with an error naming the step and the url when the resource reports that its image does not load, that its atlas json cannot be fetched or read or names no image, or that its texture cannot be built — and for `tileSet`, `atlas` and `frameBasedAnimations` when `TileSet` refuses the tile set options or `TexturePackerJson` the atlas json. A failure reported before the call counts until the step that failed runs again, or until an `atlasJson` written to the resource takes the place of one that could not be fetched or is still being fetched. The error carries what the resource reported as its `cause`; a skipped animation entry and a subscriber that throws reject nothing
- fix `TextureStore#parse()` with a type conflict: the `defaultTextureClasses` of its data are not written either
- fix `TextureStore#on()` for a subscription made before the `parse()` that brings its resource: a later `parse()` that brings the same resource does not call it again with the values it already had
- fix `FrameBasedAnimations#add()` with tiles that cannot be picked: a tile id or a `firstTileId` that is no whole number, a `tileCount` that is no whole number from 1 to `FrameBasedAnimations.MaxTextureSize` and a `frameNameQuery` that is neither a string nor a `RegExp` throw an error naming the value and the animation. A `TextureResource` skips such an animation entry and reports it, and so it does with one whose `tileIds` are no array
- fix `TileSet` with a `firstId` that is no whole number: it is refused with a `RangeError`
- fix `TileSet` with a first tile that does not fit into the `baseCoords` with its `margin` and `padding`: the constructor throws a `RangeError`, because the tile would carry texture coordinates above 1. See the Migration Guide
- fix `TileSet#frameId()` and `TileSet#frame()` with a `tileId` that is no whole number: they throw a `RangeError`, so `frame()` always answers a `TextureAtlasFrame`
- fix `TexturePackerJson.parse()` with a frame name that appears twice in the json or that the `target` atlas already holds: it throws before it adds a frame, so the `target` stays as it was
- fix `TexturedSprites`, `AnimatedSprites` and `TileSprites` for a frame with `FLIP_DIAGONAL`: they draw it as `TextureCoords` describes it, so a rotated TexturePacker frame stands upright
- fix `AnimatedSpritesMaterial` with an `animsMap` baked with `includeTextureSize`: it reads every frame at the texel `bakeDataTexture()` writes it to, the second frame of an animation and those after it included
- fix `TextureStore#dispose()` while a catalog is being fetched: it aborts the fetch, and a `loadAsync()` still waiting for it rejects
- fix an attribute of type `int8`, `uint8`, `int16` or `uint16` without `normalized: true` under three's WebGPU backend: every write after the first render reaches the gpu. three builds the gpu buffer of such an attribute from a copy of its array widened to 32 bits and uploads from that copy alone; the geometry keeps the copy and writes every upload range of the pool into it
- the generated `set…()` methods of a vertex object leave a value as it was for `null`, as they do for `undefined`, whether it comes as a separate argument or as an element of an array-like
- `VertexObjectBuffer#copyAttributes()` throws a `RangeError` that names the value for a `targetObjectOffset` that is no integer of 0 or more, as `copy()` and `copyArray()` do, and writes nothing then
- a pool built on a `VertexObjectDescriptor` that exists already — handed in, or taken over from an earlier pool of the same description — checks its `basePrototype` again and refuses a property added there since that a generated accessor would shadow
- fix `CameraBasedVisibility#computeVisibleTiles()` for a camera under a parent: it brings the world matrix of the camera up to date together with those of its parents, the way `Map2DTileStreamer` brings the map node up to date. A camera on a rig that is moved in the frame before the render sees the tiles of that frame, not those of the frame before
- fix `CameraBasedVisibility` on a grid of tiles smaller than 1, and on a grid whose tile edges come out a rounding step off its offset in floating point — `new Map2DTileCoordsUtil(16, 16, 0.1, 0.3)` for one: `coords` of every visible tile is its own tile, one column and one row of `tileWidth` × `tileHeight`, and its `box`, `frustumBox`, `centerWorld` and the `view` of its `map2dTile` follow from it
- fix `Map2DTileStreamer#update()` when an update cycle throws — in a renderer or in its factory, `endUpdatingTiles()` included: the tiles are cleared as by `clearTiles()`, and the next `update()` empties every renderer and lays out the whole set again. No later result of the visibilitor carries the removes the broken cycle had yet to go through, nor the whole result for the renderers after the one that threw, so those renderers kept tiles that had left the view. The error goes on unchanged
- fix `Map2DTileRenderer` when the `update()` of its factory throws: the next `endUpdatingTiles()` asks for it again, and `hasPendingTiles` answers `true` up to then. `clearTiles()`, and with it `dispose()`, hands every tile to `destroyTile()` once, also when a `destroyTile()` throws and the call is repeated; the upload of the slots given back before the throw is not lost. `removeTile()` counts the slot a `destroyTile()` gave back before it threw, and `addTile()` and `reuseTile()` what an `updateTile()` wrote before it threw, so the next `endUpdatingTiles()` uploads it
- fix `Map2DSpatialHashGrid` with an `aabb` that is not finite: `add()` and `findWithin()` throw a `RangeError` for an `aabb` whose left, top, width or height is not a finite number, and `getTiles()` for a `width` or `height` that is not one. An infinite extent ran the loop over the cells without end, and `NaN` put a renderable into no cell at all. `add()` checks every renderable before it moves the first, so one that throws leaves the grid as it was. See the Migration Guide
- fix `TextureAtlas#frameNames()` with a `RegExp` that carries `g` or `y`: every name is tested from its start, and the `RegExp` handed in keeps its `lastIndex`. `FrameBasedAnimations#add()` with such a query takes every frame it matches, not every second one
- fix `TextureFactory` with `defaultOptions`: they lie over the seed `{anisotropy: 0, flipY: false}`, so `{colorSpace: SRGBColorSpace}` keeps `flipY` at `false` instead of leaving the `true` of three.js on the texture, and a key given as `undefined` keeps the value of the seed. See the Migration Guide
- fix `TextureResource#dispose()`, `TextureStore#dispose()` and `TextureStore#clearUnused()` behind a `dispose` listener that throws — of the store, of a resource or of the texture of a resource: every listener hears the event, the teardown runs to its end — the texture is released, effects and listeners are gone, every pending promise of the store is rejected, every resource is disposed and removed — and the throw goes on to the caller afterwards, several as an `AggregateError`. A second `dispose()` does nothing
- fix the `ready`, `resource:<id>` and `rendererChanged` events of `TextureStore` behind a listener that throws: every listener hears them and the retained value is written, so a `whenReady()`, an `on()` or a `getAsync()` that waits or comes later is answered. The throw of a `rendererChanged` listener goes on to whoever wrote `renderer`
- fix `evictMissing` of `TextureStore#parse()` behind a `dispose` listener of a resource that throws: the resource is removed, the other resources are evicted as well, and the throw goes out as an `error` event with `source: 'parse'` and the id of the resource
- fix the first frame of a `FrameLoop` after it has lost its last subscriber and got one again: `deltaTime` is `0` and `lastNow` equals `now`, instead of the whole span in which nobody asked for a frame, and the `maxFps` grid starts anew with that frame
- fix a renderer whose `setAnimationLoop()` rejects — three's rejects with the error of a failed `init()`: the `FrameLoop` reports it with `console.error`, once per error, instead of leaving an unhandled rejection behind
- fix a `StageRenderer` that a parent composes through `asPassNode()`: it shows the content of the current frame only. The parent clears its pass target to transparent black, color and depth, before every pre-render, and a child with `clear` clears it with its own color after that, or alone when its own clear covers color and depth
- fix `PanControl2D` for a key that is let go while the window has no focus: the control lets go of every key held down when the window loses focus or the page is hidden, so the view does not keep moving by a key nobody is pressing
- fix `ProjectionPlane#getForward()`: it answers the negated plane normal for every plane, so `getRight()` and `getPoint()` are right for a plane off the origin as well
- fix `StageRenderer` with a nested `StageRenderer` that has a pipeline of its own, under a composing parent (Mode E) or under a pipeline-only parent: tone mapping and the output encoding apply once, in the outermost pipeline. While a renderer draws into a target its own pipeline samples, `renderer.toneMapping` is `NoToneMapping` and `renderer.outputColorSpace` the working color space, both restored afterwards, also when a stage throws
- fix the internal target of the pipeline-only mode of `StageRenderer`: it is cleared in full to transparent black every frame, color and depth, before the renderer's own `clear` — no tint of the clear color of the renderer stays in it, and with `clear = true` and `clearColorBuffer` or `clearDepthBuffer` off no rest of the previous frame either
- fix the internal render targets of `StageRenderer`: they have the type `renderer.getOutputBufferType()` and the sample count `renderer.samples`, as the pass targets of the composed mode do, and a changed `renderer.samples` reaches them on the next frame
- fix `StageRenderer` that composes pass nodes — with `buildOutputNode` or a `RootRenderPipeline`: it builds its output node anew after a change of `Stage2D#scene` and shows the new scene from the next frame on
- fix `StageRenderer` holding a stage that is disposed: the renderer takes an eventized stage out through `remove()` as soon as it emits `dispose` — every `Stage2D` does — and a child `StageRenderer` leaves its parent in its own `dispose()`; either way the composed mode builds its output node without it on the next frame
- fix `StageRenderer#add()` for a stage that refuses the size: the error of its `resize()` comes out of the call, and the renderer, the stage and the previous holder of a child `StageRenderer` stay as they were — no stage sits in the list without its `OnStageAdded`
- fix `StageRenderer#updateFrame()`, `#renderTo()` and `#resize()`: each call goes through the stages as they stood when it began, so a `remove()` from a listener of a stage's frame or resize event does not keep the next stage from its call, whatever `renderOrder` says. A stage added during such a call is reached from the next call on

### Migration Guide

#### A generated getter takes a target, a sprite setter takes separate values

A function of your own that is typed as `VOAttrGetter` has to satisfy both call signatures now: called without an argument it answers a new typed array, called with a target — typed array or plain array — it writes into that target and answers it, throwing a `RangeError` for one that is too short.

A class of your own that implements `TexturedSprite`, `AnimatedSprite` or `TileSprite` instead of taking the generated methods needs the separate-values overload for every setter of at most four values, in addition to the existing tuple overload: `setQuadSize`, `setTexCoords`, `setInstancePosition` and `setColorValues` on `TexturedSprite`, `setQuadSize` and `setInstancePosition` on `AnimatedSprite`, and `setInstancePosition`, `setTexCoords` and `setQuadSize` on `TileSprite`.

#### The containers a geometry and a descriptor hand out are read-only

Ten fields that used to hand out a live `Map` or `Set` now answer a read-only view of it: `VOBufferGeometry#buffers` and `#bufferSerials`, `InstancedVOBufferGeometry#baseBuffers`, `#baseBufferSerials`, `#instancedBuffers` and `#instancedBufferSerials`, `VertexObjectDescriptor#attributes` (`ReadonlyMap`) and `#bufferNames` (`ReadonlySet`), plus `VertexObjectBuffer#bufferAttributes` and `#bufferNameAttributes` (both `ReadonlyMap`, with a `Readonly` value). `InstancedVOBufferGeometry#extraInstancedBuffers` and `#extraInstancedBufferSerials` were read-only maps already and are now read-only down to the maps inside them.

Nothing about reading changes — `get()`, `has()`, `size`, `keys()`, `values()`, `entries()`, `forEach()` and iteration answer exactly as before. What no longer compiles is a write, and handing one of them to a signature that asks for a `Map` or a `Set`. Name the read-only type where the value is only read, and copy it where it is written: the copy is yours, and writing into it changes nothing about the geometry.

Writing into `bufferSerials` was never a way to steer an upload. The serial a geometry holds per buffer is what it measures the pool against, and a value put there by hand made the geometry believe it had already uploaded what it had not.

**Before**

```ts
function inspect(buffers: Map<string, BufferLike>) {}

inspect(geometry.buffers);
geometry.bufferSerials.set('dynamic_float32', 0);
```

**After**

```ts
function inspect(buffers: ReadonlyMap<string, BufferLike>) {}

inspect(geometry.buffers);

// a copy of your own, if something really has to be written
const serials = new Map([...geometry.bufferSerials]);

// to have a buffer uploaded again, say so to the geometry
geometry.touch('position');
```

#### `VertexObjectDescriptor#description` is typed as the frozen object it is

`descriptor.description` answers `FrozenVertexObjectDescription`: the description, its `indices`, its `attributes` record and the `components` of every attribute are typed as unwritable, which is what the runtime has been answering with a `TypeError` all along. A write that used to type-check and then throw is now caught by the compiler.

`VertexObjectDescription` itself is unchanged — a description written by hand, handed to a constructor or kept in a variable keeps its type and stays as writable as it was. Only the value that comes out of a descriptor carries the new one, and `cloneVertexObjectDescription()` takes both, so the way out is the clone that _The description of a descriptor is frozen_ below spells out.

**Before**

```ts
const description: VertexObjectDescription = descriptor.description;
descriptor.description.vertexCount = 8;
```

**After**

```ts
const description: FrozenVertexObjectDescription = descriptor.description;

const wider = cloneVertexObjectDescription(descriptor);
wider.vertexCount = 8;
const widerDescriptor = new VertexObjectDescriptor(wider);
```

#### The description of a descriptor is frozen

`VertexObjectDescriptor#description` is frozen with everything it is made of: its `indices`, the `attributes` record, every attribute description in it and the `components` of each, and the `methods` object. `descriptor.description`, `#indices`, `#methods` and the `components` behind `getAttribute(name)` hand out those very objects, so a write to any of them — `descriptor.description.attributes['pos'].usage = 'dynamic'`, `descriptor.description.attributes.extra = {size: 1}` and `descriptor.methods.extra = fn` included — throws a `TypeError`. The constructor checks the description once — the indices lie inside the vertex count, an attribute names no more components than its size, every attribute has a WebGPU vertex format — and holds it as it is for the life of the descriptor. A write from outside would change it without the checks running again.

A description that is to change is a second description. `cloneVertexObjectDescription()` copies one, the copy is yours to change, and a new descriptor takes it in.

`VertexObjectDescriptor#indices` is typed `readonly number[]` and `VertexAttributeDescriptor#components` `readonly string[]`. Code that assigns either to a mutable array names the readonly type instead, or copies it with `[...descriptor.indices]`. `basePrototype` and the functions of `methods` are not frozen: they are behaviour the descriptor shares with the class or the object literal that declares them, and they stay in the hands of whoever wrote them.

**Before**

```ts
const descriptor = new VertexObjectDescriptor({
  vertexCount: 4,
  indices: [0, 1, 2],
  attributes: {pos: {components: ['x', 'y']}},
});

descriptor.description.vertexCount = 8;
descriptor.indices.push(4, 5, 6);
```

**After**

```ts
const description = cloneVertexObjectDescription(descriptor);
description.vertexCount = 8;
description.indices = [0, 1, 2, 4, 5, 6];

const wider = new VertexObjectDescriptor(description);
```

#### A write through a vertex object has to say so

An upload out of a pool carries the objects that were written, and `getVO()` marks nothing at all: reading a slot changes no data, while the marking it did made a single `getVO()` upload every buffer of the pool over its whole area in use.

This reaches every write through a generated setter, not only the ones behind a `getVO()`. A vertex object taken from `createVO()` in an earlier frame writes into a slot that no longer rides along with whatever the pool marks next — a spawn somewhere else in the pool names its own object and nothing more.

Say what was written: call `touch()` on the geometry after writing, or give the attribute `autoTouch`. An attribute with `usage: 'dynamic'` or `'stream'` already carries `autoTouch` and needs no change. Values written right after the `createVO()` that handed the slot out need none either — that spawn marks its own slot.

Setting `attribute.needsUpdate = true` by hand is not the way to say it. It asks for an upload but names no range, so an attribute still carrying the narrow range of an earlier `update()` whose upload has not gone out yet uploads that range alone and the values written beside it never reach the gpu. `touch()` clears the range along with marking the attribute, which is what makes it the full upload a caller who cannot say more needs.

#### `AttributeBuffer` carries four more fields

`AttributeBuffer` holds `dirtyFrom`, `dirtyTo`, `dirtySince` and `pickedUpSerial` besides `serial`. A `VertexObjectBuffer` fills them itself; only code that builds such a record by hand has to. A fresh buffer starts at `-1`, `-1`, `0`, `0`.

#### An attribute of 8 or 16 bits takes whole 4 bytes per vertex

The layouts of `float16`, `int16`, `uint16`, `int8` and `uint8` attributes change; a layout of 32-bit attributes stays as it is. Every attribute takes its size rounded up to a whole number of 4 bytes per vertex, and the padding sits behind it: a `uint8` attribute of `size: 3` takes 4 elements, a `float16` attribute of `size: 3` as well, a `uint16` attribute of `size: 1` takes 2. Two `uint8` attributes of `size: 3` in one buffer:

```ts check
import {VertexObjectPool} from '@spearwolf/twopoint5d';

const pool = new VertexObjectPool(
  {
    attributes: {
      base: {components: ['baseR', 'baseG', 'baseB'], type: 'uint8', normalized: true},
      tint: {components: ['tintR', 'tintG', 'tintB'], type: 'uint8', normalized: true},
    },
  },
  100,
);

// both share the buffer `static_uint8N`: 3 bytes of `base`, 1 of padding, 3 of `tint`, 1 of padding
console.log(pool.buffer.buffers.get('static_uint8N')?.itemSize); // 8
console.log(pool.buffer.bufferAttributes.get('base')?.offset); // 0
console.log(pool.buffer.bufferAttributes.get('tint')?.offset); // 4
```

Buffers data taken from a layout without the padding has to be taken anew. The constructors of `VOBufferPool` and `VertexObjectPool` refuse it with a `RangeError` that names the length the layout asks for. `VOBufferPool#fromBuffersData()` takes a shorter array and writes it from the first element on, without an error — every vertex then lands in the grid of the padded layout, beside its slot.

Code that builds arrays of a layout itself — for `VertexObjectBuffer#copyArray()` or as buffers data by hand — writes `itemSize` elements per vertex and puts each attribute at its `AttributeBufferLayout#offset`; the padding elements stay `0`. `VertexObjectBuffer#copyAttributes()` and `VOBufferPool#createFromAttributes()` take the values of each attribute without padding and need no change, and neither do the generated accessors.

An attribute with padding that is alone in its buffer reaches the geometry as an `InterleavedBufferAttribute` over an `InterleavedBuffer` (an `InstancedInterleavedBuffer` on the instanced route), where a buffer without padding gives a `BufferAttribute` or an `InstancedBufferAttribute`: a `uint8` attribute of `size: 3`, say, or a `float16` attribute of `size: 3`. `addUpdateRange()`, `clearUpdateRanges()` and `setUsage()` are no methods of an `InterleavedBufferAttribute`, and a call to one of them on such an attribute throws a `TypeError`; `updateRanges` and `version` read `undefined` — pushing a range onto `updateRanges` throws, while a comparison on `version` never sees a change and says nothing. A branch on `isBufferAttribute` takes the other way. Update ranges, the usage and the version sit on the buffer behind it: `attr.data.updateRanges`, `attr.data.addUpdateRange()`, `attr.data.setUsage()` and `attr.data.version`. The better way is to leave the ranges to the geometry and say what was written through `touch()` or `VertexObjectPool#touchVO()`:

```ts check
import {VertexObjectGeometry} from '@spearwolf/twopoint5d';
import type {InterleavedBufferAttribute} from 'three/webgpu';

const geometry = new VertexObjectGeometry({attributes: {glow: {size: 3, type: 'uint8', normalized: true}}}, 100);

// the buffer behind the attribute carries the ranges, the usage and the version
const glow = geometry.getAttribute('glow') as InterleavedBufferAttribute;
console.log(glow.isInterleavedBufferAttribute, glow.data.stride); // true 4

// the geometry picks the ranges on its next update()
geometry.touch('glow');
geometry.update();
```

#### An animation needs a frame and a duration

`FrameBasedAnimations#add()` refuses an animation that comes out with no frames and one whose duration is not a finite number at or above zero. A `frameNameQuery` that matches nothing, a tile range of zero tiles and an empty frame list used to register an animation of no frames; a negative, infinite or `NaN` duration used to be written as it arrived. Both reached the data texture as numbers a shader cannot play with, and a sprite reading one of them showed nothing without a word.

Where the query comes from data rather than from the source, ask the atlas first. An animation map on a `TextureResource` needs no change: an entry that is refused is skipped and reported as an `error` event with `{source: 'frameBasedAnimations', id, animation, error}`, the way an entry of the wrong shape already was.

**Before**

```ts
const animations = new FrameBasedAnimations();
animations.add('walk', 1.0, atlas, queryFromConfig); // → an animation of 0 frames, silently
animations.add('idle', -1, frames); // → a frame time no shader can play
```

**After**

```ts
const animations = new FrameBasedAnimations();

if (atlas.frameNames(queryFromConfig).length > 0) {
  animations.add('walk', 1.0, atlas, queryFromConfig);
}

animations.add('idle', 0, frames); // a duration of 0 is a still image, and always was
```

#### The rectangular visibility helpers follow their own show

`RectangularVisibilityAreaHelpers#update()` builds its node only while `show` is `true`. A helper that is handed a scene and then updated every frame shows nothing until `show` says so — the same switch `CameraBasedVisibilityHelpers` answers to.

**Before**

```ts
const helpers = new RectangularVisibilityAreaHelpers(rectVisiArea);
helpers.add(map2d);

onFrame(() => {
  map2d.update();
  helpers.update(); // → a node in the scene, and a fresh line geometry for every frame
});
```

**After**

```ts
const helpers = new RectangularVisibilityAreaHelpers(rectVisiArea);
helpers.add(map2d);
helpers.show = true;

onFrame(() => {
  map2d.update();
  helpers.update(); // → the node that stands follows the visibility area
});
```

#### A projection places the camera it updates

`updateCamera()` of `ParallaxProjection` and `OrthographicProjection` gives a camera the setup `createCamera()` gives a new one, position and direction included. A `Stage2D` with a projection calls it on its camera at every resize, whether the camera came from the projection or was set on `Stage2D#camera`: a camera of your own is moved back to the projection plane each time. A stage whose camera you steer yourself gets no projection. A camera of the wrong type is refused with a `TypeError` instead of being written to. A projection that was never given a projection plane refuses `updateCamera()` outright, where before it wrote the values it could compute without one.

**Before**

```ts
const stage = new Stage2D(new OrthographicProjection('xy|bottom-left', {fit: 'fill'}));
stage.camera = myCamera;
myCamera.position.set(400, 300, 100); // a resize leaves this where it is

new ParallaxProjection('xy|bottom-left').updateCamera(new OrthographicCamera()); // → writes fov and aspect to a camera that has neither

new ParallaxProjection().updateCamera(new PerspectiveCamera()); // → writes fov and aspect, and nothing else
```

**After**

```ts
const stage = new Stage2D(); // no projection: nothing puts myCamera back
stage.camera = myCamera;
myCamera.position.set(400, 300, 100);

new ParallaxProjection('xy|bottom-left').updateCamera(new OrthographicCamera());
// → TypeError: ParallaxProjection: updateCamera() needs a PerspectiveCamera, got OrthographicCamera

new ParallaxProjection().updateCamera(new PerspectiveCamera());
// → Error: ParallaxProjection#updateCamera() has no projectionPlane to aim the camera at: set ParallaxProjection#projectionPlane or hand one to the constructor
```

#### The `FixedFrameLoop` constructor refuses a disposed display

A `FixedFrameLoop` reads its frames from the `Display` it is handed. A display that has been disposed sends none and never will, so the constructor turns it away instead of building a loop that answers `isDisposed === false` and does nothing. Where the display comes from somewhere else, `Display#isDisposed` answers first.

**Before**

```ts
display.dispose();
const sim = new FixedFrameLoop(display); // → a loop that never ticks and never disposes itself
```

**After**

```ts
display.dispose();
new FixedFrameLoop(display); // → Error: FixedFrameLoop: the display handed to the constructor has been disposed …

if (!display.isDisposed) {
  const sim = new FixedFrameLoop(display);
}
```

#### `IMap2DVisibilitorHelpers` requires a `dispose()`

`dispose()` is a member of the interface, so an implementation of your own has to bring one. It is the call that takes the helper nodes out of the scene graph and releases what they hold; an implementation that owns nothing writes an empty body — whoever owns nothing has nothing to take down, and `show` stays what the caller writes. Both implementations this package ships bring it along, and a caller of theirs changes nothing.

**Before**

```ts
class MyHelpers implements IMap2DVisibilitorHelpers {
  show = false;
  add(scene: Object3D): void {}
  remove(scene: Object3D): void {}
  update(): void {}
}
```

**After**

```ts
class MyHelpers implements IMap2DVisibilitorHelpers {
  show = false;
  add(scene: Object3D): void {}
  remove(scene: Object3D): void {}
  update(): void {}
  dispose(): void {}
}
```

#### A tile grid of 0 is refused

A tile width or tile height has to be a finite number above 0 — the value every mapping from 2D coordinates to tile coordinates divides by. A map built without a tile size gets a grid of 1x1 instead of one of 0x0, and any attempt to set a size that cannot be divided by throws a `RangeError`.

**Before**

```ts
const map = new Map2D(); // → a 0x0 grid, and nothing ever appears in it
```

**After**

```ts
const map = new Map2D(); // → a 1x1 grid
map.tileWidth = 256; // the size the map is meant to have
map.tileHeight = 256;

map.tileWidth = 0; // → RangeError: [Map2DTileStreamer] tileWidth must be a finite number above 0, got 0
```

#### The size of a `RectangularVisibilityArea` is checked

The `width` and `height` of a `RectangularVisibilityArea` have to be 0 or a finite number above 0. 0 stays valid, the switch that turns the area off; a negative, `NaN` or infinite value throws a `RangeError` from the constructor and the setters, and the size stays what it was.

**Before**

```ts
area.width = viewportWidth - margin; // negative in a narrow viewport, and the area fails later on
```

**After**

```ts
area.width = Math.max(0, viewportWidth - margin); // 0 switches the area off

area.width = -1; // → RangeError: [RectangularVisibilityArea] width must be 0 or a finite number above 0, got -1
```

#### `Map2DTileStreamer#update()` places the renderer nodes in the local space of its node

The position handed to `IMap2DTileRenderer#beginUpdatingTiles()` is the `offset` of the visibilitor, in the local space of the node given to `update()`; nothing adds the world position of that node to it. `Map2D` adds the renderer nodes to itself and needs no change. A streamer driven directly needs its renderer nodes to be children of the node it is updated with.

**Before**

```ts
scene.add(renderer.node);
streamer.update(mapNode); // node placed at mapNode's world position + offset
```

**After**

```ts
mapNode.add(renderer.node);
streamer.update(mapNode); // node placed at offset, carried into the world by mapNode
```

#### A `DataIdsChunk2D` takes plain base64 ids of its own size

The field `compression` is gone from `StringDataIdsChunk2DParams`; the chunk decodes plain base64 only. It takes exactly `width × height` ids.

**Before**

```ts
new DataIdsChunk2D({x: layer.x, y: layer.y, width: layer.width, height: layer.height, data: layer.data, compression: layer.compression});
```

**After**

```ts
if (layer.compression) throw new Error(`cannot read a ${layer.compression} layer`);
new DataIdsChunk2D({x: layer.x, y: layer.y, width: layer.width, height: layer.height, data: layer.data});

new DataIdsChunk2D({x: 0, y: 0, width: 2, height: 2, uint32Arr: new Uint32Array(3)});
// → RangeError: DataIdsChunk2D: a chunk of 2x2 takes 4 ids, got 3
```

#### `DependencyProp` is gone

**Before**

```ts
const props: DependencyProp[] = ['centerX', ['matrixWorld', equalsMatrix4]];
```

**After**

```ts
const props: DependencyDeclaration<{centerX: number; matrixWorld: Matrix4}>[] = [
  'centerX',
  ['matrixWorld', equalsMatrix4],
];
```

`DependencyDeclaration<Shape>` takes the same three forms and holds the name of
an entry against the shape wherever it can read it, and the callbacks of an entry
against the value type of its key — see "Inline callbacks in a `Dependencies` with
several keys need parameter types".

#### Inline callbacks in a `Dependencies` with several keys need parameter types

**Before**

```ts
const deps = new Dependencies<{m: Matrix4; v: Vector2}>([['v', (a, b) => a.equals(b)]]);
```

**After**

```ts
const deps = new Dependencies<{m: Matrix4; v: Vector2}>([['v', (a: Vector2, b: Vector2) => a.equals(b)]]);
```

The callbacks of a pair are held against the value type of their key. With more than one key in the shape, TypeScript cannot infer the parameters of a callback written inline from the declaration list, and `noImplicitAny` reports them. A shape with a single key, and a `Dependencies` without a shape, still infer them.

#### `Dependencies#value()` answers in the type of its shape

**Before**

```ts
const deps = new Dependencies(['centerX', Dependencies.cloneable<Matrix4>('matrixWorld')]);
const matrix = deps.value('matrixWorld'); // any
```

**After**

```ts
const deps = new Dependencies<{centerX: number; matrixWorld: Matrix4}>([
  'centerX',
  Dependencies.cloneable<Matrix4>('matrixWorld'),
]);
const matrix = deps.value('matrixWorld'); // Matrix4 | undefined
```

Without a type argument the shape is `Record<string, unknown>` and `value()` answers `unknown`,
which no longer flows into a typed variable on its own. Name the shape to get the value typed;
the `| undefined` is the state of a key nothing has written yet.

#### `TileSpritesFactory#freeTileSprite()` is gone

**Before**

```ts
factory.freeTileSprite(sprite);
```

**After**

```ts
factory.destroyTile(sprite);
```

#### `printSceneGraphToConsole()` is gone

**Before**

```ts
printSceneGraphToConsole(scene);
```

**After**

```ts
scene.traverse((node) => console.log(node.type, node.name));
```

For the grouped output with every node passed to `console.dir`, keep a copy of the
function in your own project; it takes `findRootNode()` from the library.

#### A frame name in a `TextureAtlas` is taken only once

**Before**

```ts
atlas.add('hero', coordsA);
atlas.add('hero', coordsB); // the name moves to the second frame, the first one is orphaned
```

**After**

```ts
if (atlas.frameId('hero') == null) {
  atlas.add('hero', coordsB);
}
```

#### The frames of an atlas animation run in numeric order

**Before**

```ts
// the frames arrive as a lexicographic sort leaves them: walk.1, walk.10, walk.2
animations.add('walk', {frameRate: 10}, atlas, 'walk.');
```

**After**

```ts
// a number inside a name counts as a number: walk.1, walk.2, walk.10
animations.add('walk', {frameRate: 10}, atlas, 'walk.');
```

An atlas whose frame names were chosen to make a lexicographic sort come out right — padded to
`walk.01`, or numbered so that no sequence ever passes 9 — can drop that compensation: padded names
order the same way, and the unpadded ones now do too. Nothing throws over this: an animation built
around the other order simply plays in a different one.

#### `FrameBasedAnimations#animId()` throws on a name it does not know

**Before**

```ts
const id = animations.animId(nameFromUserData); // TypeError on undefined
```

**After**

```ts
const id = animations.hasAnimation(nameFromUserData) ? animations.animId(nameFromUserData) : fallbackId;
```

#### The `meta` of a loaded atlas names the image that was loaded

**Before**

```ts
const {meta} = await loader.loadAsync('atlas.json', undefined, {overrideImageUrl: 'sprites.png'});
meta.image; // the url the json names
```

**After**

```ts
const {meta} = await loader.loadAsync('atlas.json', undefined, {overrideImageUrl: 'sprites.png'});
meta.image; // 'sprites.png' — the image behind the texture
```

A caller that needs the url out of the json reads it from the json; what the atlas data reports is
the image its texture came from.

#### The derived values of `TextureResource` are read-only

`imageCoords`, `atlas`, `tileSet`, `texture` and `frameBasedAnimations` have no setters any
more; the effects of `load()` produce them. A texture built elsewhere is handed to a resource
through the `TextureFactory` that builds it.

**Before**

```ts
resource.texture = myTexture; // overwritten by the next effect run, and never released
```

**After**

```ts
resource.textureFactory = myFactory; // the resource builds — and owns — its texture
```

#### A TextureResource whose imageUrl is cleared releases its texture

An image or a tile set resource releases the texture it built once its `imageUrl` is cleared, an
atlas resource once its `atlasJson` names no image and no `overrideImageUrl` is set, and the
`texture` getter answers `undefined`. A caller that needs the texture past that point does not
hold it through the resource; it builds the texture with a `TextureFactory` of its own and owns it.

**Before**

```ts
const texture = resource.texture;
resource.imageUrl = undefined;
material.map = texture; // still alive, the resource kept it
```

**After**

```ts
const image = await new ImageLoader().loadAsync(resource.imageUrl!);
const texture = new TextureFactory(renderer).create(image);
resource.imageUrl = undefined;
material.map = texture; // built and owned by the caller, who disposes it
```

#### A setter that does not fit the kind of a resource throws

**Before**

```ts
const resource = TextureResource.fromImage('hero', 'hero.png');
resource.tileSetOptions = {tileWidth: 16}; // swallowed, getter keeps answering undefined
```

**After**

```ts
const resource = TextureResource.fromTileSet('hero', 'hero.png', {tileWidth: 16});
resource.tileSetOptions = {tileWidth: 32}; // a tileset resource takes it
```

#### An atlas resource takes its image from its json

`imageUrl` is what an atlas resource *reports*, not what it is told. `overrideImageUrl` is
the input that moves such a resource to another image, and it moves the atlas along with the
texture.

**Before**

```ts
const resource = await store.whenResource('hero');
resource.imageUrl = 'hero@2x.png'; // texture follows, atlas keeps describing the old file
```

**After**

```ts
const resource = await store.whenResource('hero');
resource.overrideImageUrl = 'hero@2x.png'; // atlas and texture move together
```

#### `TextureStore#load()` returns a promise

The store is no longer the return value, so a call that went on chaining needs the store
itself.

**Before**

```ts
store.load(url).parse(moreData);
```

**After**

```ts
store.loadAsync(url).catch(() => {
  // the failure goes out as an error event of the store as well
});
store.parse(moreData);
```

Both lines stand for themselves: the fetch is on its way, and `moreData` is parsed right
away. Put an `await` in front of the load where the second parse should wait for the first.

#### `TileBox#primary` marks the tiles of every probe ray that met the plane

`CameraBasedVisibility` tests nine rays through the view frustum against the map plane, and `primary` marks the tiles around each point where a ray met it — the tile the point lies in and those a rectangle of one tile size around it reaches into —, at up to nine places on the map rather than the one under the center of the view.

**Before**

```ts
// the tile under the center of the view, and its neighbours
const underTheCamera = visibility.visibles.filter((tile) => tile.primary);
```

**After**

```ts
// the tile under the center of the view: the first probe ray is the center one
const [centerPoint] = visibility.pointsOnPlane;
```

Whoever wants the tiles around the points of all probe rays keeps reading `primary`; every tile of the view is in `visibles`.

#### A disposed display refuses to be used

`Display#canvas` and `#getEventProps()` throw once `dispose()` has run, and `#nextFrame()` is
rejected — both a call made afterwards and a promise that was still open when `dispose()` ran.
`#start()` rejects as well: a call made afterwards at once, and one still waiting for the renderer
or its `beforeStartCallback` once that wait is over. It is `async`, so the rejection reaches an
`await` or a `.catch()`, not a `try` around a call that is not awaited. `#resize()`,
`#renderFrame()`, `#stop()`, a write to `#pause` and a further `#dispose()` do nothing. `#pause` is
the one of them with a getter, and it answers `true` once the display is disposed, however it is
written. Use `Display#isDisposed` where a display may already be gone.

The case that slips through without a compile error is an awaited `nextFrame()` next to a
`dispose()` from another path: that `await` needs a `catch` around it.

**Before**

```ts
async function renderLoop(display: Display) {
  while (true) {
    const {now} = await display.nextFrame(); // hangs once someone disposes the display
    drawSomething(now);
  }
}
```

**After**

```ts
async function renderLoop(display: Display) {
  try {
    while (true) {
      const {now} = await display.nextFrame();
      drawSomething(now);
    }
  } catch {
    // the display is gone — leave the loop
  }
}
```

#### `Display#isWebGPUBackend` and `#isWebGLBackend` answer only while the display is alive

Both getters throw once `dispose()` has run: `false` cannot tell "the backend was never WebGPU"
apart from "the display is gone". Ask `Display#isDisposed` first wherever a display may already
have been released.

**Before**

```ts
function backendName(display: Display) {
  return display.isWebGPUBackend ? 'webgpu' : 'webgl'; // says "webgl" for a disposed display
}
```

**After**

```ts
function backendName(display: Display) {
  if (display.isDisposed) return 'gone';
  return display.isWebGPUBackend ? 'webgpu' : 'webgl';
}
```

#### `Display#renderer`, `#frameLoop` and `#frameNo` are read-only

The three are accessors without a setter: a write is a type error, and at runtime it throws a
`TypeError` in strict-mode code — every ES module and class body — and is ignored elsewhere. The
display owns its renderer and its frame loop and releases both in `dispose()`, and it counts
`frameNo` itself. A renderer of your own goes to the constructor, a subscriber of your own goes onto
the frame loop the display runs on, and `frameNo` is only read.

**Before**

```ts
display.renderer = myRenderer;
display.frameLoop = new FrameLoop(30);
display.frameNo = 0;
```

**After**

```ts
const display = new Display(myRenderer, {maxFps: 30});

display.frameLoop.start(target); // or display.onRenderFrame(…) and the other on…() methods
```

#### `FrameLoop#frameNo`, `#now`, `#deltaTime` and `#measuredFps` are read-only

The four are accessors without a setter: a write is a type error, and at runtime it throws a
`TypeError` in strict-mode code — every ES module and class body — and is ignored elsewhere. The
loop counts its frames and measures their time and rate itself. To count frames from a point of
your own, remember the value at that point and subtract it later.

**Before**

```ts
display.frameLoop.frameNo = 0;
```

**After**

```ts
const firstFrame = display.frameLoop.frameNo;

// later
const frames = display.frameLoop.frameNo - firstFrame;
```

#### `postFixID` and `globalStylesID` are gone

The class name `Stylesheets` hands out comes whole from the return value of `installRule()`,
`retainRule()` and `addRule()`; there is no postfix to put together by hand. `globalStylesID`
named a `<style>` element the module does not create.

**Before**

```ts
const className = `${name}-${postFixID}`;
```

**After**

```ts
const className = Stylesheets.installRule(name, css);
```

#### A disposed texture store rejects what its callers are still awaiting

`TextureStore#get()`, `#whenReady()` and `#whenResource()` reject once `dispose()` has run —
both a call made afterwards and a promise that was still open when `dispose()` ran. The case
that slips through without a compile error is a `get()` whose result nobody guards.

**Before**

```ts
const store = new TextureStore(renderer);
store.parse(data);

store.get('hero', 'texture').then((texture) => {
  material.map = texture; // never runs once the store is gone, and nothing says why
});

store.dispose();
```

**After**

```ts
const store = new TextureStore(renderer);
store.parse(data);

store.getAsync('hero', 'texture')
  .then((texture) => {
    material.map = texture;
  })
  .catch(() => {
    // the store is gone — nothing left to wait for
  });

store.dispose();
```

#### `TextureStore#get()` gives up on an id the data does not name

An id that is still missing after the first `parse()` is rejected instead of waiting for a
second one. Code that relied on the wait has to subscribe rather than ask.

**Before**

```ts
const texture = store.get('hero', 'texture'); // waits for whichever parse() brings 'hero'

store.parse(baseData);
store.parse(extraData); // 'hero' arrives here
```

**After**

```ts
// a subscription still waits for a later parse()
const unsubscribe = store.on('hero', 'texture', (texture) => {
  material.map = texture;
});

store.parse(baseData);
store.parse(extraData);
```

#### A disposed texture store and its resources go quiet

Once `TextureStore#dispose()` has run, `renderer` and `textureFactory` answer `undefined`, and
`parse()`, `load()`, `on()`, `onResource()` and a write to `renderer` do nothing. The same holds
for the resources it handed out: every getter of a disposed `TextureResource` answers `undefined`
and its `load()` registers nothing, while `id` and `type` still say which resource it was.

Nothing here shows up as a compile error — the getters are typed `T | undefined` either way. Read
what you need while the store is alive, and keep the value rather than the store.

**Before**

```ts
const resource = await store.whenResource('hero');

store.dispose();

resource.load(); // registers effects that no dispose() can take down again
const tileSet = resource.tileSet; // a tile set out of a resource that is already gone
```

**After**

```ts
const resource = await store.whenResource('hero');
resource.activate();
const tileSet = resource.tileSet;

store.dispose(); // the value you took stays; the resource says nothing more
```

#### An attribute slot belongs to one route

`InstancedVOBufferGeometry#attachInstancedPool()` throws when an attribute of the pool would take
an attribute slot that the geometry has already had an attribute in — including a slot that a
detached route has left empty. Give each pool attribute names of its own, or build a geometry per
pool. The same pool under a second name, and the `instancedPool` attached as an extra pool, are
refused for the same reason.

**Before**

```ts
const geometry = new InstancedVertexObjectGeometry(instancedDesc, 1000, quadDesc, 1);

// both declare an attribute named 'offset'
geometry.attachInstancedPool('a', offsetDesc);
geometry.attachInstancedPool('b', otherOffsetDesc); // the attribute of 'a' is stuck on the gpu
```

**After**

```ts
const geometry = new InstancedVertexObjectGeometry(instancedDesc, 1000, quadDesc, 1);

geometry.attachInstancedPool('a', offsetDesc);
geometry.attachInstancedPool('b', velocityDesc); // 'velocity' is a slot of its own
```

Replacing a route under a name it already holds still works, as long as the pool taking over
brings attribute names the geometry has not had yet:

```ts
geometry.attachInstancedPool('a', offsetDesc);
geometry.attachInstancedPool('a', velocityDesc); // releases the route 'a' had, takes a free slot
```

#### Geometry, material and texture handed in stay the caller's to dispose

`TexturedSprites#dispose()`, `AnimatedSprites#dispose()` and `AnimatedSpritesMaterial#dispose()`
release only what the instance built itself. Whatever was handed to a constructor or a setter is
now disposed by whoever created it. The case that slips through without a compile error is
`new AnimatedSprites(geometry, material)`: that mesh built neither, so it releases nothing.

**Before**

```ts
const sprites = new AnimatedSprites(geometry, material);
material.animsMap = animsMap;

sprites.dispose();
// geometry, material and animsMap were all released along with the mesh
```

**After**

```ts
const sprites = new AnimatedSprites(geometry, material);
material.animsMap = animsMap;

sprites.dispose();

geometry.dispose(); // built by the caller, released by the caller
material.dispose();
animsMap.dispose();
```

A mesh that builds its own geometry and material still releases them, so
`new TexturedSprites(1000).dispose()` needs no change, and
`new AnimatedSprites(1000, {animsMap}).dispose()` releases the geometry and the material it built
itself — the `animsMap` stays the caller's.

#### The `three` peer dependency range

**Before**

```json
{
  "dependencies": {
    "three": "~0.183.1"
  }
}
```

**After**

```json
{
  "dependencies": {
    "three": "~0.185.1"
  }
}
```

Callers who write their own TSL materials need one change that the range alone does not show. `vec3()` and its siblings dropped the overload that took an `AttributeNode<unknown>`, which is what a bare `attribute('name')` returns:

```ts
// before
const size = vec3(attribute('quadSize'));

// after
const size = vec3(attribute<'vec2'>('quadSize'));
```

Nothing changes at runtime — the shader attribute was already read at that type. The type argument only says so where the compiler can see it.

#### `@spearwolf/eventize` and `@spearwolf/signalize` peer dependency ranges

Both peer dependencies moved to a new major. Consumers have to bump them together:

**Before**

```json
{
  "dependencies": {
    "@spearwolf/eventize": "^5.0.0",
    "@spearwolf/signalize": "^0.30.0"
  }
}
```

**After**

```json
{
  "dependencies": {
    "@spearwolf/eventize": "^6.2.0",
    "@spearwolf/signalize": "^1.0.0"
  }
}
```

Two things are worth checking after the bump, because neither is visible to the type checker:

- **Deduplicate `@spearwolf/eventize`.** Its marker is keyed by `Symbol.for('eventize')` and therefore realm-wide, so a `^5` and a `^6` resolved side by side share one slot per object. Where v5 dispatched across the boundary for a while and then failed obscurely, v6 versions the marker payload and throws a `TypeError` naming both protocols. Check with `npm ls @spearwolf/eventize` and pin `^6` via `overrides` / `resolutions` if a transitive dependent still asks for the old range. The same applies to `@spearwolf/signalize`, whose internal `Symbol.for` keys moved into a `@spearwolf/signalize/` namespace: a pre-`1.0` and a `1.0` copy share nothing at all.
- **Bulk `off()` now clears retained state.** `off(ε)`, `off(ε, '*')` and any name array containing `'*'` or a nullish element wipe the retained values and retain policies along with the listeners. Targeted forms — `off(ε, eventName)`, `off(ε, [names])` — are unchanged.

Code that only consumes this library's public API needs no further changes. Code that calls `eventize` or `signalize` directly should read the upstream migration notes; the breaking changes that bite without a compile error are the `off()` semantics above and, on the signalize side, `batch()` / `beQuiet()` / `hibernate()` refusing an `async` callback.

#### `@types/three` is an optional peer dependency

A TypeScript consumer keeps `@types/three` in its `devDependencies`, on the version the library is built against; npm reports any other installed version as a peer conflict. A JavaScript consumer installs nothing.

**Before**

```json
{
  "devDependencies": {
    "@types/three": "^0.184.0"
  }
}
```

**After**

```json
{
  "devDependencies": {
    "@types/three": "~0.185.4"
  }
}
```

#### `VertexObjectPool#onDestroyVO` is gone

Per-object cleanup belongs at the call site that releases the vertex object.

**Before**

```ts
pool.onDestroyVO = (vo) => {
  scene.remove(meshOf(vo));
};

pool.freeVO(vo);
pool.dispose();
```

**After**

```ts
scene.remove(meshOf(vo));
pool.freeVO(vo);

for (const vo of myLiveVOs) {
  scene.remove(meshOf(vo));
}
pool.dispose();
```

Note that `dispose()` does not walk the pool on your behalf: keep your own list of the vertex objects whose resources you have to release.

#### `VertexObjectPool#createVO()` can return `undefined`

Under `strictNullChecks` the honest return type turns an unguarded call into a compile error.

**Before**

```ts
const vo = pool.createVO();
vo.setFoo(1, 2);
```

**After**

```ts
const vo = pool.createVO();
if (vo == null) return; // the pool is full
vo.setFoo(1, 2);
```

Where the capacity is known to suffice, `pool.createVO()!` is the shorter way out.

#### `TexturedSprites#createSprite()` can return `undefined`

`createSprite` and `freeSprite` are methods now, called as `sprites.createSprite()` and
`sprites.freeSprite(sprite)`. Under `strictNullChecks`, the honest return type of `createSprite()`
turns an unguarded call into a compile error.

**Before**

```ts
const sprite: TexturedSprite = sprites.createSprite();
sprite.setPosition(1, 2, 3);
```

**After**

```ts
const sprite = sprites.createSprite();
if (sprite == null) return; // the sprite pool is full
sprite.setPosition(1, 2, 3);
```

#### A geometry releases only the pools it built itself

`VOBufferGeometry#dispose()`, `InstancedVOBufferGeometry#dispose()` and the `autoDispose` default of
`attachInstancedPool()` all follow one rule now: a pool the geometry created belongs to the geometry
and is disposed with it, a pool handed in belongs to the caller and is left alone. Three call
patterns change because of it.

**Before**

```ts
const shared = new VertexObjectPool(descriptor, 1000);

const geometry = new InstancedVertexObjectGeometry(shared, 1000, baseDescriptor, 1);
geometry.attachInstancedPool('extra', otherSharedPool);

geometry.dispose();
// shared.usedCount === 0     — the geometry cleared a pool it did not own
// otherSharedPool.usedCount === 0
// geometry.basePool was only cleared, its typed arrays stayed referenced
```

**After**

```ts
const shared = new VertexObjectPool(descriptor, 1000);

const geometry = new InstancedVertexObjectGeometry(shared, 1000, baseDescriptor, 1);
geometry.attachInstancedPool('extra', otherSharedPool);

geometry.dispose();
// shared and otherSharedPool are untouched — both were handed in
// basePool, built from baseDescriptor, is disposed with the geometry

shared.clear(); // opt back into the old behaviour, per pool
```

To have a pool that was handed in released with the geometry, say so:

```ts
geometry.attachInstancedPool('extra', otherSharedPool, {autoDispose: true});
```

`detachInstancedPool()` follows the same rule and therefore also changed: it releases a pool that
belongs to the geometry instead of only unhooking it. The pool it returns is dead in that case.

```ts
const pool = geometry.attachInstancedPool('extra', descriptor); // built here, so owned here
geometry.detachInstancedPool('extra');
// pool.isDisposed === true

const mine = geometry.attachInstancedPool('extra', new VertexObjectPool(descriptor, 100));
geometry.detachInstancedPool('extra');
// mine.isDisposed === false — it was handed in
```

Note that `dispose()` is more than `clear()`: it drops the typed arrays of the pool, and any
vertex object still held by the caller is unlinked from its buffer. Keep pools you want to reuse out
of a geometry's constructor, or hand them in as pools rather than as descriptors.

Sharing a pool between geometries is the caller's job for the same reason: the geometry that built a
pool releases it on `dispose()`, whoever else reads it by then. Passing on a pool a geometry built
for itself is therefore the one pattern to drop.

**Don't**

```ts
const one = new InstancedVertexObjectGeometry(instancedDescriptor, 1000, baseDescriptor, 1);
const two = new InstancedVertexObjectGeometry(instancedDescriptor, 1000, baseDescriptor, 1);

const shared = one.attachInstancedPool('extra', descriptor); // one built it, so one owns it
two.attachInstancedPool('borrowed', shared);

one.dispose();
// shared.isDisposed === true, and its typed arrays are gone
// two keeps the attributes it built on them: they read nothing, and two.update() leaves them be
```

**Do**

```ts
const shared = new VertexObjectPool(descriptor, 1000); // built by the caller, owned by the caller

const one = new InstancedVertexObjectGeometry(instancedDescriptor, 1000, baseDescriptor, 1);
const two = new InstancedVertexObjectGeometry(instancedDescriptor, 1000, baseDescriptor, 1);

one.attachInstancedPool('extra', shared);
two.attachInstancedPool('borrowed', shared);

one.dispose();  // shared is untouched — neither geometry built it
shared.dispose(); // when both geometries are gone
```

#### `float16` attributes are half floats

A `float16` attribute's buffer is a `Float16Array`. Values written through the generated accessors
round to half-float precision instead of being truncated to an integer.

**Before**

```ts
vo.v = 0.1;
vo.v; // 0
```

**After**

```ts
vo.v = 0.1;
vo.v; // 0.0999755859375
```

Two things follow from the switch:

- The runtime needs `Float16Array`. It shipped in Node 24 and has been available in every major
  browser engine since 2025; a runtime without it throws on the first `float16` attribute. The
  published package carries no `engines` field, so npm does not warn — this note is the only
  place the requirement is stated.
- A consumer that names the `TypedArray` type from this package directly needs a `tsconfig.json`
  `lib` that includes `ESNext.Float16` (TypeScript 5.9.3: the declaration lives in
  `lib.esnext.float16.d.ts`, in no year-numbered `lib`).

#### `InstancedVOBufferGeometry#attachInstancedPool()` returns a typed pool

The return type carries the vertex object type of the attached pool instead of `any`.

**Before**

```ts
const pool = geometry.attachInstancedPool('extra', descriptor);
pool.createVO().setFoo(1); // any, no compile-time check
```

**After**

```ts
const pool = geometry.attachInstancedPool<MyExtraVO>('extra', descriptor);
pool.createVO()?.setFoo(1); // typed as MyExtraVO
```

Without a type argument, `pool` is typed `VertexObjectPool<unknown>`.

#### A descriptor handed to `attachInstancedPool()` gets the instanced pool's capacity

`attachInstancedPool()` wraps a descriptor or description in a pool sized like the geometry's
`instancedPool`, so the extra pool holds one vertex object per instance.

**Before**

```ts
const geometry = new InstancedVertexObjectGeometry(instancedDescriptor, 1000, baseDescriptor, 1);
const extra = geometry.attachInstancedPool('extra', descriptor);
extra.capacity; // 1
```

**After**

```ts
const geometry = new InstancedVertexObjectGeometry(instancedDescriptor, 1000, baseDescriptor, 1);
const extra = geometry.attachInstancedPool('extra', descriptor);
extra.capacity; // 1000
```

Hand in a pool rather than a descriptor to pick the capacity yourself:

```ts
geometry.attachInstancedPool('extra', new VertexObjectPool(descriptor, 100));
```

A pool handed in that way belongs to the caller, and the geometry leaves it alone on `dispose()`.

#### Projection fields name the values their constructors write

`OrthographicProjection#projectionPlane`, `ParallaxProjection#projectionPlane` and the
`IProjection#projectionPlane` getter are typed `ProjectionPlane | undefined`, and
`OrthographicProjection#viewSpecs` is typed `Partial<OrthographicProjectionSpecs>`: both fields
hold exactly what a projection was built with, and a projection built without a plane or without
specs is not exempt. Under `strictNullChecks`, code that reads either field without a guard turns
into a compile error. A projection built with both a plane and specs — the normal case — needs no
change.

**Before**

```ts
const projection = new OrthographicProjection();
projection.projectionPlane.getPointByDistance(100);

const specs: OrthographicProjectionSpecs = projection.viewSpecs;
```

**After**

```ts
const projection = new OrthographicProjection();
projection.projectionPlane?.getPointByDistance(100);

const specs: Partial<OrthographicProjectionSpecs> = projection.viewSpecs;
```

#### `TextureAtlas#randomFrame()` and its siblings can answer `undefined`

An atlas without frames has none to draw, and one without named frames has no name to hand back.
Under `strictNullChecks` an unguarded call is a compile error.

**Before**

```ts
const frame: TextureAtlasFrame = atlas.randomFrame();
const names: TextureAtlasFrameName[] = atlas.randomFrameNames(4);
```

**After**

```ts
const frame = atlas.randomFrame();
if (frame == null) return; // the atlas carries no frames

const names = atlas.randomFrameNames(4).filter((name) => name != null);
```

For an atlas that is known to be loaded, `atlas.randomFrame()!` is the shorter way out.

#### `getDescriptorOf()` and `VO[voBuffer]` follow the lifetime of the vertex object

A vertex object that `freeVO()` or `dispose()` has released holds no buffer, so it has no
descriptor either. Both now say so.

**Before**

```ts
const {vertexCount} = getDescriptorOf(vo);
```

**After**

```ts
const descriptor = getDescriptorOf(vo);
if (descriptor == null) return; // the pool has released this vertex object
const {vertexCount} = descriptor;
```

Where the vertex object is known to be live — inside a getter it defines, for instance —
`getDescriptorOf(vo)!` says that in one character.

#### `VertexObjects#geometry` and `#material` can be `undefined`

`VertexObjects` takes both as optional constructor arguments, and the sprite meshes built on it
give both slots up in `dispose()`. Reading through either needs a guard.

**Before**

```ts
sprites.geometry.instancedPool.createVO();
sprites.material.colorMap = texture;
```

**After**

```ts
sprites.geometry?.instancedPool.createVO();
if (sprites.material != null) {
  sprites.material.colorMap = texture;
}
```

#### A mesh built without a geometry is typed with the `BufferGeometry` it holds

`VertexObjects<GeoType>` and `TileSprites<GeoType>` take their geometry type from the constructor
argument. Built without one, `geometry` is typed `BufferGeometry | undefined`, not
`VOBufferGeometry`/`TileSpritesGeometry` — reading a member of the more specific geometry needs an
`instanceof` check, or the mesh built with its geometry in the first place. The same holds for
`tileSprites.material`, typed `TileSpritesMaterial | MeshBasicMaterial | undefined`.

**Before**

```ts
const tileSprites = new TileSprites();
tileSprites.geometry!.instancedPool.createVO(); // compiled; threw a TypeError at runtime — geometry held a bare BufferGeometry
```

**After**

```ts
const tileSprites = new TileSprites();
tileSprites.geometry!.instancedPool.createVO(); // no longer compiles: instancedPool is not a member of BufferGeometry

if (tileSprites.geometry instanceof TileSpritesGeometry) {
  tileSprites.geometry.instancedPool.createVO();
}
```

Or build the mesh with its geometry in the first place, which keeps `geometry` typed as exactly that geometry:

```ts
const namedTileSprites = new TileSprites(new TileSpritesGeometry());
namedTileSprites.geometry!.instancedPool.createVO();
```

#### `AnimatedSprites` takes an `AnimatedSpritesMaterial` or its parameters

The material argument of the `AnimatedSprites` constructor is an `AnimatedSpritesMaterial` or
`AnimatedSpritesMaterialParameters`, from which the mesh builds its own material; another three.js
`Material` no longer compiles, and neither does a `Texture` — the mesh draws out of two textures, so
the `colorMap` and the `animsMap` go into the parameters by name. `sprites.material` is typed
`AnimatedSpritesMaterial | undefined`.

**Before**

```ts
const sprites = new AnimatedSprites(geometry, new MeshBasicMaterial());
```

**After**

```ts check
import {AnimatedSprites, AnimatedSpritesGeometry, AnimatedSpritesMaterial} from '@spearwolf/twopoint5d';

const geometry = new AnimatedSpritesGeometry(1000);
const material = new AnimatedSpritesMaterial({transparent: true});

// a material of your own stays yours
const sprites = new AnimatedSprites(geometry, material);

// or the mesh builds one from its parameters, and releases it in dispose()
const ownSprites = new AnimatedSprites(1000, {transparent: true, time: 0});
```

#### The sprite and tile materials take their parameters, no material and no texture

The options of `TexturedSpritesMaterial`, `AnimatedSpritesMaterial` and `TileSpritesMaterial`, and
the material argument of `TexturedSprites`, no longer compile with another three.js `Material`, and
the options of the three materials no longer compile with a `Texture`. A material handed in as
options was read as the options themselves — its `name`, `transparent`, `blending` and the like —
and never as a material: hand in the options you mean, or leave the argument out. A texture handed to one of the three materials goes into
the options as `colorMap`; `TexturedSprites` still takes a `Texture` itself.

**Before**

```ts
const material = new TileSpritesMaterial(texture);
const sprites = new TexturedSprites(1000, new MeshBasicMaterial());
```

**After**

```ts check
import {Texture} from 'three/webgpu';
import {TexturedSprites, TileSpritesMaterial} from '@spearwolf/twopoint5d';

const texture = new Texture();

const material = new TileSpritesMaterial({colorMap: texture});

// TexturedSprites builds its material around a texture
const sprites = new TexturedSprites(1000, texture);
```

#### `Map2DSpatialHashGrid` refuses an aabb that is not finite

`add()` and `findWithin()` throw a `RangeError` for an `aabb` whose left, top, width or height is
`NaN` or infinite, and `getTiles()` for such a `width` or `height`. An infinite `aabb` did not come
back before; one with `NaN` lay in no cell. A renderable whose box is not known yet stays out of the
grid until it is.

**Before**

```ts
grid.add(renderable); // aabb.width is NaN: the renderable lies in no cell and is never found
```

**After**

```ts
if (Number.isFinite(renderable.aabb.width) && Number.isFinite(renderable.aabb.height)) {
  grid.add(renderable);
}
```

#### `Map2DSpatialHashGrid#getTile()` hands out a read-only set

`getTile()` answers `ReadonlySet<Renderable> | undefined`: the set the grid keeps for the cell, without a copy. Reading is unchanged — `has()`, `size` and iteration answer as before. What no longer compiles is a write, and handing the answer to a signature that asks for a `Set`. Writing into the set went past the placements the grid takes a renderable out of its cells by, and past the removal of an empty cell. Only `add()` and `remove()` change a cell; whoever keeps the answer past the next `add()` or `remove()`, or wants to write into it, takes a copy.

**Before**

```ts
grid.getTile(0, 0)?.delete(renderable);
```

**After**

```ts
grid.remove(renderable);
```

#### `TexturedSpritesGeometry` keeps the pools it was built with

`TexturedSpritesGeometry#basePool` and `#instancedPool` are read-only. The geometry builds its
attributes on the pools it was constructed with; a pool written there afterwards was never drawn.
A geometry on other pools is a geometry of its own: build a new `TexturedSpritesGeometry` with
the `capacity` and the `attributeUsage` it needs.

#### `TexturedSprites#spritePool` and `#texture` can be `undefined`

`TexturedSprites#dispose()` gives up the geometry and the material and leaves the mesh
holding neither. `spritePool` and `texture` name that: both are typed `| undefined`,
`createSprite()` answers `undefined`, and `freeSprite()` and a write to `texture` do nothing
once the sprites are disposed. Under `strictNullChecks`, code that reads either field
without a guard turns into a compile error. Sprites that have not been disposed — the normal
case — need no change.

**Before**

```ts
const sprites = new TexturedSprites(1000);
const pool: TexturedSpritesPool = sprites.spritePool;
```

**After**

```ts
const sprites = new TexturedSprites(1000);
const pool = sprites.spritePool;
if (pool == null) return; // the sprites were disposed
```

#### `Map2D#visibilitor` can be `undefined`

A `Map2D` carries a visibilitor only once one has been assigned. The getter names that;
the setter is unchanged and still takes an `IMap2DVisibilitor`. Under `strictNullChecks`,
reading the getter into a non-optional binding turns into a compile error.

**Before**

```ts
const visibilitor: IMap2DVisibilitor = map2d.visibilitor;
```

**After**

```ts
const visibilitor = map2d.visibilitor;
if (visibilitor == null) return; // none assigned yet
```

#### `Map2DTileRenderer#tileFactory` is `null` after `dispose()`

`dispose()` drops the factory, and the field names that with `| null`. The six update-cycle
methods do nothing while it is `null`, so a renderer that is passed around after it was disposed
raises nothing and changes nothing — a `try`/`catch` placed around such a call has nothing left to
catch and can go. A renderer in use needs no guard; only code that reads `tileFactory` itself
does.

**Before**

```ts
const factory: IMapTileFactory = renderer.tileFactory;
```

**After**

```ts
const factory = renderer.tileFactory;
if (factory == null) return; // the renderer has been disposed
```

#### A disposed `Map2D` releases none of its tile renderers

`Map2D#dispose()` takes every tile renderer off the map and off the scene graph, and releases
none of them. A renderer is disposed by whoever created it. The case that slips through without a
compile error is a caller that handed a renderer in and relied on the map to take it down.

**Before**

```ts
const map2d = new Map2D();
map2d.addTileRenderer(new Map2DTileRenderer(tileSpritesFactory));

map2d.dispose(); // the renderer went down with the map
```

**After**

```ts
const map2d = new Map2D();
const renderer = new Map2DTileRenderer(tileSpritesFactory);
map2d.addTileRenderer(renderer);

map2d.dispose();
renderer.dispose(); // built by the caller, released by the caller
```

#### `CameraBasedVisibility#pointOnPlane` can be `null`

The field holds `null` while the camera looks past the map plane, and `undefined` before the
first frame has computed anything. Both states are reachable at runtime, and the type names
them. A `== null` check covers both.

**Before**

```ts
const point: Vector3 = visibility.pointOnPlane;
```

**After**

```ts
const point = visibility.pointOnPlane;
if (point == null) return; // the camera does not look at the plane
```

#### `DataIdsChunk2D#readDataIdAt()` can answer `undefined`

Coordinates outside the chunk read past its data array. The return type names that; use
`containsDataAt()` to ask first, or take the `undefined`.

**Before**

```ts
const id: number = chunk.readDataIdAt(x, y);
```

**After**

```ts
const id = chunk.readDataIdAt(x, y);
if (id === undefined) return; // (x, y) is outside this chunk
```

#### `VertexObjectBuffer` buffers can hold no typed array

`VOBufferPool#dispose()` drops the typed arrays so the underlying `ArrayBuffer`s can be
reclaimed. A buffer reached through a living pool always holds its array; a reference kept
across the `dispose()` does not.

**Before**

```ts
const buf = pool.buffer.buffers.get('static_float32');
const values = Array.from(buf.typedArray);
```

**After**

```ts
const buf = pool.buffer.buffers.get('static_float32');
if (buf?.typedArray === undefined) return; // the pool has been disposed
const values = Array.from(buf.typedArray);
```

#### `VertexObjectBuffer#toAttributeArrays()` can answer without an array

The method returns one entry per requested name. A name the descriptor does not know gets
an entry whose value is `undefined`, and the return type says so.

**Before**

```ts
const arrays = vob.toAttributeArrays(['foo', 'bar']);
const foo: TypedArray = arrays['foo'];
```

**After**

```ts
const arrays = vob.toAttributeArrays(['foo', 'bar']);
const foo = arrays['foo'];
if (foo === undefined) return; // 'foo' is not an attribute of this descriptor
```

#### A disposed `StageRenderer` leaves its pipeline alone

`StageRenderer#dispose()` releases the render targets the renderer built for itself. A
`pipeline` was assigned from outside and is disposed by whoever built it. The case that slips
through without a compile error is a renderer that was the only thing holding the pipeline.

**Before**

```ts
const sr = new StageRenderer(display);
sr.pipeline = new RootRenderPipeline(display.renderer!);

sr.dispose(); // the pipeline went with it
```

**After**

```ts
const sr = new StageRenderer(display);
const pipeline = new RootRenderPipeline(display.renderer!);
sr.pipeline = pipeline;

sr.dispose();

pipeline.dispose(); // built by the caller, released by the caller
```

A renderer without a pipeline needs no change.

#### A disposed child builds no pass node

`StageRenderer#asPassNode()` throws once `dispose()` has run: the node it returns promises a
pass-target, and a disposed renderer builds none. A parent with `buildOutputNode` or a
`RootRenderPipeline` never asks a disposed child for one — the child leaves the renderer that holds
it as it is disposed, whether it came in through `parent.add(child)`, `child.parent = parent` or
`new StageRenderer(parent)`. What needs a look is a call of your own.

**Before**

```ts
child.dispose();

const node = child.asPassNode(renderer);
```

**After**

```ts check
import {StageRenderer} from '@spearwolf/twopoint5d';
import type {WebGPURenderer} from 'three/webgpu';

declare const renderer: WebGPURenderer;
const child = new StageRenderer();

child.dispose();

const node = child.isDisposed ? undefined : child.asPassNode(renderer);
```

#### A geometry is built while its pool is alive

The `VOBufferGeometry` and `InstancedVOBufferGeometry` constructors and
`InstancedVOBufferGeometry#attachInstancedPool()` throw for a pool that has been disposed. Such a
geometry had no attributes and drew nothing, and nothing about it said so — now the error names the
call and the state at the place the geometry is built.

**Before**

```ts
const pool = new VertexObjectPool(descriptor, 1000);
pool.dispose();

const geometry = new VertexObjectGeometry(pool, 1000); // no attributes, draws nothing
scene.add(new THREE.Mesh(geometry, material));
```

**After**

```ts
const pool = new VertexObjectPool(descriptor, 1000);

const geometry = new VertexObjectGeometry(pool, 1000);
scene.add(new THREE.Mesh(geometry, material));

// the pool goes when nothing reads it any more
```

#### The event key of `FrameLoop` carries the library namespace

`FrameLoop.OnFrame` carries the key; take it from the class instead of building it from its name.

**Before**

```ts
const OnFrame = Symbol.for('onFrame');

display.frameLoop.start({
  [OnFrame]({now, deltaTime}) {
    // ...
  },
});
```

**After**

```ts
import {FrameLoop} from '@spearwolf/twopoint5d';

display.frameLoop.start({
  [FrameLoop.OnFrame]({now, deltaTime}) {
    // ...
  },
});
```

#### A tile id pattern is rectangular

**Before**

```ts
// the width came from the first row, the shorter row below answered with undefined
const provider = new RepeatingTilesProvider([
  [1, 2, 3],
  [4, 5],
]);
```

**After**

```ts
// every row carries the length of the first one
const provider = new RepeatingTilesProvider([
  [1, 2, 3],
  [4, 5, 0],
]);
```

A pattern without a row — `[]` through the `tileIds` setter — is refused as well. The empty
pattern of a provider built without arguments is `[[]]`: one row, no column.

#### A `Stage2D` has a camera after the first `resize()` with an area

`new Stage2D(projection)` creates no camera. The projection creates one on the first `resize()`
whose width and height are both finite numbers above 0 and for which its specs give a view with
an area; a `StageRenderer` with a host does that when the display reports its size. Code that reads
`stage.camera` right after construction, or calls `asPassNode()` before that `resize()`, finds
`undefined` and a throw.

**Before**

```ts
const stage = new Stage2D(new ParallaxProjection('xy|bottom-left', {fit: 'contain', width: 640}));
stage.camera!.position.z = 500;
```

**After**

```ts
const stage = new Stage2D(new ParallaxProjection('xy|bottom-left', {fit: 'contain', width: 640}));
stage.resize(800, 600); // or wait for OnStageAfterCameraChanged / OnStageResize
stage.camera!.position.z = 500;
```

A camera assigned to `stage.camera` is used from the moment it is assigned, with or without a
`resize()`.

#### A vertex object description is checked when its descriptor is built

`new VertexObjectDescriptor(description)` — and every `VertexObjectPool`, `VOBufferPool` and
geometry handed a description — throws for a description whose layout cannot hold it. A
description that collides two property names has to rename one of them.

**Before**

```ts
new VertexObjectPool(
  {
    attributes: {
      position: {components: ['x', 'y']},
      offset: {components: ['x', 'z']}, // `x` of position is unreachable
    },
  },
  100,
);
```

**After**

```ts
new VertexObjectPool(
  {
    attributes: {
      position: {components: ['x', 'y']},
      offset: {components: ['offsetX', 'offsetZ']},
    },
  },
  100,
);
```

The same goes for a `methods` key that matches a generated accessor (`setPosition`), and for
an attribute declared with `components: []` or `size: 0`. An index has to name a vertex of the
object: `indices` of a description with `vertexCount: 4` lie in `0` … `3`.

#### A lower `usedCount` lets go of the vertex objects above it

`VertexObjectPool#clear()`, an assignment to `usedCount` below its value and a
`fromBuffersData()` with a lower `usedCount` let go of every vertex object in the slots that
are given up; every read or write through one of them fails. The data in the buffer stays. Code
that keeps a slot across such a step holds its index and asks the pool for a vertex object once
the count covers the slot again.

**Before**

```ts
const sprite = pool.createVO()!;
pool.clear();
pool.usedCount = 1;
sprite.x = 10;
```

**After**

```ts
const index = VOUtils.getIndex(pool.createVO()!);
pool.clear();
pool.usedCount = 1;
pool.getVO(index)!.x = 10;
```

`usedCount` takes integers only; `NaN` and a fraction throw a `RangeError`.

#### Buffers data has to fit the layout it is handed to

`new VertexObjectBuffer(source, buffersData)`, `new VOBufferPool(descriptor, buffersData)` and
`VOBufferPool#fromBuffersData()` throw for an array of another element type (`TypeError`) or of
a length the layout cannot hold (`RangeError`). The constructors take an array by reference and
need exactly `capacity × vertexCount × itemSize` elements; `fromBuffersData()` takes at most
that many. `toBuffersData()` of a pool built from the same description produces arrays that fit.

**Before**

```ts
pool.fromBuffersData({capacity, usedCount, buffers: {static_uint32: new Float32Array(data)}});
```

**After**

```ts
pool.fromBuffersData({capacity, usedCount, buffers: {static_uint32: Uint32Array.from(data)}});
```

A capacity handed to `new VertexObjectBuffer()`, `new VOBufferPool()` or `new VertexObjectPool()`, given as a number or as `buffersData.capacity`, has to be an integer of 0 or more.

#### `PanControl2D` keys by `KeyboardEvent.code`

`keyCodes` is deprecated. It keeps working, but it follows the keyboard layout; `keys` names the
physical keys.

**Before**

```ts
new PanControl2D({keyCodes: [38, 40, 37, 39]});
```

**After**

```ts
new PanControl2D({keys: ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']});
```

#### A disposed `PanControl2D` moves its view no further

`update()` does nothing once `dispose()` has run: a `speed…` field written by hand
moves `panView` no more, and no `update` event goes out. `onUpdate()`,
`onHideCursor()` and `onRestoreCursor()` subscribe nothing on a disposed control.
Code that keeps moving a view after its control is gone moves the state itself.

**Before**

```ts
control.dispose();
control.speedEast = 100;
control.update(deltaTime); // moves panView.x by 100 * deltaTime
```

**After**

```ts
control.dispose();
state.x += 100 * deltaTime; // the object handed in as options.state
```

#### `Dependencies#update()` writes every declared key

`update()` writes a value for every key the `Dependencies` was declared with; a key the
argument leaves out is written as absent. Code that writes only some keys passes the others
along.

**Before**

```ts
deps.update({centerX: 1});
```

**After**

```ts
deps.update({centerX: 1, centerY: deps.value('centerY')});
```

#### The node from `Stage2D#asPassNode()` belongs to the stage

`Stage2D#asPassNode()` hands the same node back for as long as `scene` and `camera` stay what they
were, and the stage releases it — with the render target behind it — when it builds a new one, or in
`dispose()`. Code that released the node itself after use now releases a node the stage keeps and
hands out again on the next call.

**Before**

```ts
const node = stage.asPassNode(renderer) as PassNode;
// … compose the node into a pipeline, render …
node.dispose(); // the caller built it by asking, the caller released it
```

**After**

```ts
const node = stage.asPassNode(renderer);
// … compose the node into a pipeline, render …
stage.dispose(); // the stage built the node, the stage releases it
```

A stage that a `StageRenderer` holds is taken out of it with `remove()` before it is disposed.

#### `meshCount` leaves the vertex object description

Drop the field from every description; there is nothing to put in its place. A value above 1 never took effect all the way through: it was read as a factor when the instanced attributes were built, ignored when the instance count of the geometry was written, and divided out again by `getInstanceCount()`. The instance count of an instanced geometry is the `usedCount` of its pool, and that is the number to work with.

**Before**

```ts
const description = {
  meshCount: 1,

  attributes: {
    instancePosition: {components: ['x', 'y', 'z'], usage: 'dynamic'},
  },
};

const instanceCount = descriptor.getInstanceCount(pool.capacity);
```

**After**

```ts
const description = {
  attributes: {
    instancePosition: {components: ['x', 'y', 'z'], usage: 'dynamic'},
  },
};

const instanceCount = pool.usedCount;
```

#### A generated accessor may not shadow a `basePrototype` property

`new VertexObjectDescriptor()` throws when a name of the vertex object — a generated accessor, a component or an entry of `methods` — is already a property of the `basePrototype` or of a prototype it inherits from below `Object.prototype`. Such an accessor took the name for itself and the property of the prototype was never reached again, which is the collision a name shared with `methods` has always been refused for. Every pool and geometry built from such a description throws with it.

Rename whichever of the two is the easier one to move: the attribute, its component, the `methods` entry, or the member of the prototype. An attribute keeps its name in the geometry and gives its accessors another one through `getter` and `setter`, and `getter: false` / `setter: false` drop an accessor that is not needed at all.

**Before**

```ts
class Sprite {
  setPos(x: number, y: number) {
    this.setPosition([x, y]); // never called — the generated setPos won
  }
}

new VertexObjectDescriptor({
  attributes: {pos: {components: ['x', 'y']}},
  basePrototype: Sprite.prototype,
});
```

**After**

```ts
class Sprite {
  moveTo(x: number, y: number) {
    this.setPos([x, y]);
  }
}

new VertexObjectDescriptor({
  attributes: {pos: {components: ['x', 'y']}},
  basePrototype: Sprite.prototype,
});
```

#### A descriptor answers from its own copy of the description

`new VertexObjectDescriptor()` copies the description it is handed. Writing on that object afterwards changes nothing about the descriptor, the pools built on it or their geometries — a write that used to take effect now does nothing at all, and neither does one that used to reach around the checks of the constructor.

Build the description the way it is meant to be and hand it over then; a variant of it is a second description. `cloneVertexObjectDescription()` is the way to derive one, and `descriptor.description` is the descriptor's copy, for reading.

**Before**

```ts
const description = {attributes: {pos: {components: ['x', 'y']}}};
const descriptor = new VertexObjectDescriptor(description);

description.vertexCount = 4; // the descriptor followed along
```

**After**

```ts
const descriptor = new VertexObjectDescriptor({
  vertexCount: 4,
  attributes: {pos: {components: ['x', 'y']}},
});

const streaming = new VertexObjectDescriptor(
  cloneVertexObjectDescription(descriptor, {stream: ['pos']}),
);
```

#### The extra-instanced maps are read-only

`extraInstancedPools`, `extraInstancedBuffers` and `extraInstancedBufferSerials` are `ReadonlyMap`s over the routes of the geometry. `attachInstancedPool()` and `detachInstancedPool()` are the calls that change what a name reaches: they build and release the `THREE.BufferAttribute`s of the route, count the attachment on the pool and decide whether the pool is disposed — none of which a write into one of the maps ever did.

**Before**

```ts
geometry.extraInstancedPools.set('extra', extraPool);
geometry.extraInstancedPools.delete('extra');
```

**After**

```ts
geometry.attachInstancedPool('extra', extraPool);
geometry.detachInstancedPool('extra');
```

#### `detachInstancedPool()` gives back a `VertexObjectPool`

The return type is `VertexObjectPool<unknown> | undefined` rather than `VOBufferPool | undefined`, which is what `attachInstancedPool()` stores in the first place. `createVO()` and the rest of the typed surface are reachable without a cast.

The `VOType` is not carried along — a name says nothing about the type filed under it — so a caller who wants their own vertex object type back still writes it down, as they do at `attachInstancedPool<VOType>()`.

**Before**

```ts
const detached = geometry.detachInstancedPool('extra') as VertexObjectPool<unknown> | undefined;
detached?.createVO();
```

**After**

```ts
const detached = geometry.detachInstancedPool('extra');
detached?.createVO(); // the vertex object is typed `unknown`

const typed = geometry.detachInstancedPool('other') as VertexObjectPool<MyExtraVO> | undefined;
typed?.createVO()?.setFoo(1);
```

#### The buffer map of a `VertexObjectBuffer` is read-only

`VertexObjectBuffer#buffers` answers `ReadonlyMap<string, Readonly<AttributeBuffer>>`. Reading is unchanged, and so is writing into a `typedArray` — the data of a buffer is yours to fill. What no longer compiles is a write to the map itself and a write to a field of a buffer record: `serial`, `dirtyFrom`, `dirtyTo`, `dirtySince` and `pickedUpSerial` are the bookkeeping a geometry measures its uploads against, and a value put there by hand made a geometry believe it had already uploaded what it had not. `touch()` and `touchBuffer()` are the way to say that a buffer has been written.

**Before**

```ts
function inspect(buffers: Map<string, AttributeBuffer>) {}

inspect(pool.buffer.buffers);
pool.buffer.buffers.get('dynamic_float32')!.serial = 0;
```

**After**

```ts
function inspect(buffers: ReadonlyMap<string, Readonly<AttributeBuffer>>) {}

inspect(pool.buffer.buffers);

// the data of a buffer is still yours to write
pool.buffer.buffers.get('dynamic_float32')!.typedArray!.fill(0);

// and this is how the buffer is marked for upload
pool.buffer.touchBuffer('dynamic_float32');
```

#### `IMapTileFactory#createTile()` can answer `noTileCapacity`

A factory answers `noTileCapacity` when it has no room for another tile right now. It is no tile: nothing was built, and nothing goes back through `destroyTile()`. Code that calls `createTile()` itself handles the new case. A factory of your own answers `noTileCapacity` when its pool is full, so that `Map2DTileRenderer` asks for the tile again in its next update cycle; a factory that goes on answering `undefined` there gets the behaviour of "no tile at this coordinate", which the renderer does not ask about again until the coordinate leaves the view.

**Before**

```ts
const tile = factory.createTile(coords);
if (tile === undefined) return;
use(tile);
```

**After**

```ts
import {noTileCapacity} from '@spearwolf/twopoint5d';

const tile = factory.createTile(coords);
if (tile === undefined) return; // no tile at this coordinate
if (tile === noTileCapacity) return; // the factory is full; ask again later
use(tile);
```

#### `VOBufferPool#buffer` is read-only

The setter of `buffer` is internal; an assignment no longer compiles. Restore a pool from a snapshot through its constructor, or through `fromBuffersData()` of a pool of the same capacity, and change the capacity with `resize()`.

**Before**

```ts
pool.buffer = new VertexObjectBuffer(pool.buffer, snapshot);
pool.usedCount = snapshot.usedCount;
```

**After**

```ts
const restored = new VertexObjectPool(description, snapshot);
// or, into a pool of the same capacity
pool.fromBuffersData(snapshot);
// and for another capacity
pool.resize(capacity);
```

#### `voInitialize` runs only for `createVO()`

The hook fills the slot `createVO()` hands out and nothing else. A hook that was relied on to fill the slots of `createFromAttributes()`, `fromBuffersData()` or a snapshot handed to the constructor no longer reaches them: put the start values into the attributes or the snapshot you hand over.

**Before**

```ts
pool.createFromAttributes({instancePosition: positions});
// the hook wrote the colour when getVO() first read the slot
const sprite = pool.getVO(0);
```

**After**

```ts
pool.createFromAttributes({instancePosition: positions, color: colors});
const sprite = pool.getVO(0);
```

#### `VertexObjectDescriptor#voPrototype` has no setter, `#attributeNames` is frozen

The setter of `voPrototype` is internal; an assignment no longer compiles. It was never a caller's to write — the first `VertexObjectBuffer` built on a descriptor builds the prototype and assigns it once.

`attributeNames` answers `readonly string[]`: the same frozen array on every read. Code that sorts it or writes into it names the readonly type instead, or works on a copy of its own.

**Before**

```ts
descriptor.voPrototype = myPrototype;

const sorted = descriptor.attributeNames.sort();
```

**After**

```ts
// the prototype builds itself; there is nothing left to assign

const sorted = [...descriptor.attributeNames].sort();
```

#### New throws for indices, attribute sizes and a disposed geometry

`VertexObjectBuffer#toAttributeArrays()` and `#copyWithin()` throw a `RangeError` for an object index outside `0` … `capacity`, or one that is not an integer — callers that always passed valid ranges see no change. A `VertexObjectDescription` attribute that declares neither `size` nor `components` is refused by its `VertexObjectDescriptor`; give it a `size` of at least `1`. `InstancedVOBufferGeometry#attachInstancedPool()` throws once the geometry itself has been disposed, instead of building a route nothing ever releases again.

**Before**

```ts
buffer.toAttributeArrays(['pos'], 0, buffer.capacity + 10); // silently padded with zeros
descriptor.getAttribute('pos'); // built from {type: 'float32'}, size fell back to 1
geometry.dispose();
geometry.attachInstancedPool('extra', extraDescriptor); // built a route on a dead geometry
```

**After**

```ts
buffer.toAttributeArrays(['pos'], 0, buffer.capacity); // stay inside 0 … capacity
descriptor.getAttribute('pos'); // description names {type: 'float32', size: 1}
geometry.dispose();
// attachInstancedPool() throws here now — attach before dispose(), or build a new geometry
```

#### `ResizeDisplayToFn` may return `undefined`

A `resizeTo` callback may report no size by returning `undefined`, and its type says so. A callback that always returns a pair stays valid as it is. Code that calls a `resizeTo` callback itself handles the `undefined` now.

**Before**

```ts
const [width, height] = resizeTo(display);
```

**After**

```ts
const size = resizeTo(display);
if (size != null) {
  const [width, height] = size;
}
```

#### The sprite material options take no `positionNode` or `colorNode`

`TexturedSpritesMaterial` and `AnimatedSpritesMaterial` build their `positionNode` and `colorNode` in effects of their own, which replace a node handed in through the options before it is ever rendered. The two keys are gone from `TexturedSpritesMaterialParameters` and `AnimatedSpritesMaterialParameters`, so options that carry one no longer compile. Drop the key; to change what a sprite draws, set the input nodes the material builds from — `vertexPositionNode`, `instancePositionNode`, `quadSizeNode`, `rotationNode`, `texCoordsNode` — or the `colorMap`.

**Before**

```ts
const material = new TexturedSpritesMaterial({colorMap, colorNode: myColorNode});
```

**After**

```ts
const material = new TexturedSpritesMaterial({colorMap});
```

#### `Map2D#tileStreamer` takes the visibilitor off the streamer that leaves

A visibilitor instance serves exactly one `Map2DTileStreamer`. When a map hands its visibilitor on to the streamer taking over, the streamer that leaves gives it up and its `visibilitor` answers `undefined`. Whoever goes on to drive that streamer on its own assigns it a visibilitor again.

**Before**

```ts
const leaving = map.tileStreamer;
map.tileStreamer = new Map2DTileStreamer();
leaving.update(node); // still holds the visibilitor of the map, which the new streamer holds as well
```

**After**

```ts
const leaving = map.tileStreamer;
map.tileStreamer = new Map2DTileStreamer();
leaving.visibilitor = new RectangularVisibilityArea(640, 480); // an instance of its own
leaving.update(node);
```

#### `CameraBasedVisibility` leaves the projection to the caller

`computeVisibleTiles()` reads the projection of the camera as it finds it. Whoever changes `fov`, `aspect`, `near`, `far` or `zoom` of a perspective camera, or the frustum of an orthographic one, calls `camera.updateProjectionMatrix()` before the next `Map2D#update()`. The world matrix of the camera is still brought up to date from its transform.

**Before**

```ts
camera.far = 4000;
map2d.visibilitor = new CameraBasedVisibility(camera); // the visibility updated the projection
```

**After**

```ts
camera.far = 4000;
camera.updateProjectionMatrix();
map2d.visibilitor = new CameraBasedVisibility(camera);
```

#### `CameraBasedVisibility#map2dTileCoords` is read-only

The getter answers a copy of the tile grid of the last `computeVisibleTiles()`. The grid is set on the map or on its tile streamer.

**Before**

```ts
visibility.map2dTileCoords.tileWidth = 256;
```

**After**

```ts
map2d.tileWidth = 256; // or tileHeight, xOffset, yOffset — on Map2D or on Map2DTileStreamer
```

#### `TextureResource#refCount` is read-only

The store counts the subscriptions that hold a resource, and `clearUnused()` and
`parse(data, {evictMissing: true})` dispose a resource only while that count is 0. A caller who
wrote the count to keep a resource alive holds a subscription instead, and lets go by calling
the function `on()` returned.

**Before**

```ts
const resource = await store.whenResource('hero');
resource.refCount++; // keep 'hero' out of clearUnused()
// …
resource.refCount--;
```

**After**

```ts
const release = store.on('hero', 'texture', () => {}); // keeps 'hero' out of clearUnused()
// …
release();
```

#### `TextureStore#get()` rejects when its resource cannot deliver

A `get()` for a resource whose image does not load, whose atlas json cannot be fetched or read,
or whose texture cannot be built is rejected. A call awaited without a `catch` now throws where
a broken url is involved; `error.cause` carries what the resource reported.

**Before**

```ts
const texture = await store.get('hero', 'texture'); // waits for good on a broken url
material.map = texture;
```

**After**

```ts
try {
  material.map = await store.getAsync('hero', 'texture');
} catch (error) {
  console.warn((error as Error).message, (error as Error).cause); // names the step and the url
}
```

#### Relative urls of a catalog resolve against the catalog

A relative `imageUrl`, `atlasUrl` or `overrideImageUrl` of a catalog that `TextureStore#load()`
fetches names a file next to the catalog, and a relative `meta.image` of an atlas json names a
file next to that json. A catalog whose item urls were written relative to the document while the
catalog lies elsewhere writes them relative to the catalog, or absolute. An `overrideImageUrl`
that only pointed at the image next to the atlas json can go. A `TextureAtlasLoader` resolves
`meta.image` against the `path` of its `fileLoader` followed by the url it is given, so a directory
both files lie in goes on the `fileLoader`; its image loader stays without a `path`, which three.js
would put in front of the resolved url.

**Before**

```json
{
  "items": {
    "splotchs": {
      "atlasUrl": "/lookbook/assets/splotchs-256x.json",
      "overrideImageUrl": "/lookbook/assets/splotchs-256x.png"
    }
  }
}
```

**After**

```json
{
  "items": {
    "splotchs": {
      "atlasUrl": "/lookbook/assets/splotchs-256x.json"
    }
  }
}
```

#### `TextureStoreData#defaultTextureClasses` is optional

Code that reads the field of a `TextureStoreData` handles its absence.

**Before**

```ts
const classes = data.defaultTextureClasses.slice();
```

**After**

```ts
const classes = data.defaultTextureClasses?.slice() ?? [];
```

#### `TexturePackerJsonData#frames` is a hash or an array

**Before**

```ts
for (const [name, {frame}] of Object.entries(data.frames)) {
  // ...
}
```

**After**

```ts
const entries = Array.isArray(data.frames)
  ? data.frames.map((frameData) => [frameData.filename, frameData] as const)
  : Object.entries(data.frames);

for (const [name, {frame}] of entries) {
  // ...
}
```

#### `TileSet` refuses a first tile that does not fit

A `TileSet` whose first tile does not fit into the `baseCoords` together with `margin` and `padding` — a `tileWidth` of 256 and a `margin` of 1 on an image 256 pixels wide — throws a `RangeError` from its constructor. Shrink the tile or the `margin`, or leave the `margin` out.

#### `TexturedSprite` and `TileSprite` carry `texFlipDiagonal`

A class of one's own that implements `TexturedSprite` or `TileSprite` declares the field `texFlipDiagonal: number`, and buffers data taken with `toBuffersData()` from a pool without it has to be taken again. A material of one's own that draws these geometries through `colorFromTextureByTexCoords()` hands the attribute in, and code that writes the tex coords of a `TextureCoords` writes the flip with them:

**Before**

```ts
material.colorNode = colorFromTextureByTexCoords(colorMap);

sprite.setTexCoords(coords.getTexCoords());
```

**After**

```ts
material.colorNode = colorFromTextureByTexCoords(colorMap, {flipDiagonal: attribute<'float'>('texFlipDiagonal')});

sprite.setTexCoords(coords.getTexCoords());
sprite.texFlipDiagonal = coords.flipD ? 1 : 0;
```

#### `TexturedSprite` carries `texTrim`

`TexturedSprite#setFrame()` lays a trimmed frame into the part of the quad the packer cut it out of, so the quad stands for the untrimmed sprite: a sprite that shows trimmed frames is sized by the `sourceSize` of its frames, not by `coords.width` and `coords.height`.

**Before**

```ts
const frame = atlas.frame('walk.1')!;
sprite.setSize(frame.coords.width, frame.coords.height);
sprite.setFrame(frame);
```

**After**

```ts
const frame = atlas.frame('walk.1')!;
const {w, h} = frame.data?.['sourceSize'] ?? {w: frame.coords.width, h: frame.coords.height};
sprite.setSize(w, h);
sprite.setFrame(frame);
```

Code that reads the `animsMap` of `bakeDataTexture()` itself takes the number of texels a frame takes from the fourth field of the header of its animation, and finds the trim margins in the third texel of a frame when that number is 3. A class of one's own that implements `TexturedSprite` declares the fields `trimLeft`, `trimTop`, `trimRight` and `trimBottom: number` and both overloads of `setTexTrim()`, and buffers data taken with `toBuffersData()` from a pool without `texTrim` has to be taken again. A material of one's own that draws a `TexturedSpritesGeometry` with trimmed frames applies the margins itself: `TexturedSpritesMaterial` moves each corner of the unit quad by the difference between its `uv` on the untrimmed and on the trimmed sprite.

#### The texture module names what its methods do

`TextureResource#load()` is `activate()`, both `TextureStore.load()` methods are `loadAsync()`,
`TextureStore#get()` is `getAsync()`, and the anisotropy option and classes are spelled as in
three.js. The old names stay as deprecated aliases. `loadAsync()` rejects where `load()`
resolved: await it inside a `try`, or give it a `catch`.

**Before**

```ts
store.load(url);
const texture = await store.get('hero', 'texture');
resource.load();
const factory = new TextureFactory(renderer, ['anisotrophy-4']);
```

**After**

```ts
await store.loadAsync(url); // rejects when the catalog cannot be fetched or parsed
const texture = await store.getAsync('hero', 'texture');
resource.activate();
const factory = new TextureFactory(renderer, ['anisotropy-4']);
```

`TextureOptions#anisotropy` counts as three.js does, from 1, where the deprecated `anisotrophy`
counts from 0. A `defaultOptions` of your own that sets `anisotrophy` goes on working, and renamed
to `anisotropy` it gives the texture the same value: a 0 counts as 1 there, which is none. Code
that reads `getOptions().anisotrophy` reads `anisotropy` and gets the value three.js is given.

#### The callback loaders give way to `TextureStore`

A resource of the store takes the place of a loader call. The store starts from no texture
class, so `nearest` is named on the item where the loader applied it by default. It loads the
image without padding it to powers of 2, and the texture belongs to the store: it is released
with its resource, not by the caller.

**Before**

```ts
const {tileSet, texture} = await new TileSetLoader().loadAsync(url, {tileWidth: 16, tileHeight: 16}, ['nearest']);
// …
texture.dispose();
```

**After**

```ts
const store = new TextureStore(renderer);
store.parse({
  items: {
    tiles: {imageUrl: url, tileSet: {tileWidth: 16, tileHeight: 16}, texture: ['nearest']},
  },
});
const [tileSet, texture] = await store.getAsync('tiles', ['tileSet', 'texture']);
// …
store.dispose(); // releases the texture
```

#### A `TextureResource` on its own starts from no texture class

A `TextureResource` that gets a `renderer` and no `textureFactory` builds a `TextureFactory` for it that starts
from no texture class, as the factory of a `TextureStore` does, so its texture is filtered as three.js filters a
texture by default. Whoever wants `nearest` names it in `textureClasses`.

**Before**

```ts
const resource = TextureResource.fromImage('hero', 'hero.png');
resource.renderer = renderer; // the texture was filtered `nearest`
resource.activate();
```

**After**

```ts
const resource = TextureResource.fromImage('hero', 'hero.png', ['nearest']);
resource.renderer = renderer;
resource.activate();
```

#### A description without a WebGPU vertex format is refused

`VertexObjectDescriptor` refuses, when it is built, what WebGPU has no vertex format for: an attribute of type `float64` or `uint8clamped`, `normalized` on any type but `int8`, `uint8`, `int16` and `uint16`, `normalized` or `float16` on an attribute of one value, and more than four values per vertex. It refuses as well a buffer whose attributes disagree on `type`, `normalized` or `usage`. The way out, case by case:

- `float32` instead of `float64`
- `uint8` instead of `uint8clamped`, with `normalized: true` where the values are to mean 0 … 1
- a normalized or `float16` attribute of one value gets a second value, or becomes a plain attribute of a 32-bit type (`normalized` is dropped then, as it belongs to `int8`, `uint8`, `int16` and `uint16` alone)
- more than four values split into two attributes
- attributes that disagree in a named buffer get a `bufferName` each

**Before**

```ts
import {VertexObjectPool} from '@spearwolf/twopoint5d';

new VertexObjectPool(
  {
    attributes: {
      tint: {size: 4, type: 'uint8clamped'},
      mass: {size: 1, type: 'float16'},
      matrix: {size: 6},
      a: {size: 2, bufferName: 'mixed'},
      b: {size: 2, type: 'uint8', bufferName: 'mixed'},
    },
  },
  100,
); // throws a TypeError or a RangeError
```

**After**

```ts check
import {VertexObjectPool} from '@spearwolf/twopoint5d';

const pool = new VertexObjectPool(
  {
    attributes: {
      tint: {size: 4, type: 'uint8', normalized: true},
      mass: {size: 1},
      matrixRow0: {size: 3},
      matrixRow1: {size: 3},
      a: {size: 2, bufferName: 'floats'},
      b: {size: 2, type: 'uint8', bufferName: 'bytes'},
    },
  },
  100,
);
```

#### `setPosition(x, y)` keeps `z`, `setColor(color)` keeps the alpha

`TexturedSprite#setPosition()` and `AnimatedSprite#setPosition()` write `z` only when they are
handed one, and `TexturedSprite#setColor()` writes the alpha only when it is handed one. A sprite
out of `createSprite()` starts at `z = 0` with an alpha of 1, so a sprite that was never given
either draws as before. A call that relied on the reset to `z = 0` or to an alpha of 1 hands the
value in.

**Before**

```ts
sprite.setPosition(x, y); // z went back to 0
sprite.setColor(tint); // the alpha went back to 1
```

**After**

```ts check
import {TexturedSprites} from '@spearwolf/twopoint5d';
import {Color} from 'three/webgpu';

const sprites = new TexturedSprites(1);
const sprite = sprites.createSprite()!;
const tint = new Color(1, 0.5, 0.5);

sprite.setPosition(4, 2, 0); // hand in the 0 the sprite goes back to
sprite.setColor(tint, 1); // and the alpha of 1
```

#### `CameraBasedVisibility` keeps at most 10 000 tiles

`CameraBasedVisibility#maxVisibleTiles` bounds the tiles of one recomputation to 10 000, and the
tiles it keeps are the ones nearest to the camera. A view that reaches further — a camera tilted
towards the horizon with a large `far` over small tiles — keeps its nearest 10 000 tiles and warns
once. A view that is to keep every tile the view frustum reaches turns the limit off.

**Before**

```ts
map2d.visibilitor = new CameraBasedVisibility(camera);
```

**After**

```ts check
import {CameraBasedVisibility, Map2D} from '@spearwolf/twopoint5d';
import {PerspectiveCamera} from 'three/webgpu';

const map2d = new Map2D();
const camera = new PerspectiveCamera(75, 1.6, 0.1, 20000);

const visibility = new CameraBasedVisibility(camera);
visibility.maxVisibleTiles = Infinity; // every tile the view frustum reaches
map2d.visibilitor = visibility;
```

#### `CameraBasedVisibility#frustumBoxScale` takes nothing below 1

`frustumBoxScale` takes a finite number of at least 1 and throws a `RangeError` for anything else,
keeping the value it had. Below 1 the frustum boxes of neighbouring tiles leave gaps, and the search,
which goes from a visible tile to its neighbours, misses the visible tiles behind them.

`frustumBoxScale` is an accessor: a subclass sets the value in its constructor rather than
declaring the property, which TypeScript refuses with TS2610.

**Before**

```ts
visibility.frustumBoxScale = 0.9;
```

**After**

```ts
visibility.frustumBoxScale = 1; // the tile itself, the least it takes
```

#### `CameraBasedVisibility#depth` takes nothing below 0

`depth` takes a finite number of at least 0 and throws a `RangeError` for anything else, keeping the value it had. A negative depth turns the box of a tile inside out, which three.js takes for an empty box and leaves where it is when it transforms it, so the frustum test checks the box in tile space. A depth that is not finite lets every tile through the frustum test, and the search runs up to `maxVisibleTiles`. `0` stays valid: it tests the flat tile.

`depth` is an accessor: a subclass sets the value in its constructor rather than declaring the property, which TypeScript refuses with TS2610.

**Before**

```ts
visibility.depth = -100;
```

**After**

```ts
visibility.depth = 100; // 50 below the map plane and 50 above it
```

#### A `TextureAtlas` names the type of its frame data

`TextureAtlasFrameData` was `Record<string, any>`, and the `data` of a frame compiled whatever was read from it. It is the entry of a TexturePacker json now, `TexturePackerFrameData`, which is what `TexturePackerJson.parse()` registers and what a `TextureAtlas` without a type parameter carries. A read of it needs the checks its type asks for, and an atlas filled with data of another shape names that shape:

**Before**

```ts
const atlas = new TextureAtlas();
atlas.add('hero', coords, {hitBox: {x: 4, y: 4, w: 24, h: 28}});
const width = atlas.frame('hero')?.data?.sourceSize.w; // any
```

**After**

```ts check
import {TextureAtlas, TextureCoords, TexturePackerJson, type TexturePackerJsonData} from '@spearwolf/twopoint5d';

interface HitBoxData {
  hitBox: {x: number; y: number; w: number; h: number};
}

const atlas = new TextureAtlas<HitBoxData>();
atlas.add('hero', new TextureCoords(0, 0, 32, 32), {hitBox: {x: 4, y: 4, w: 24, h: 28}});
const hitBoxWidth = atlas.frame('hero')?.data?.hitBox.w ?? 0;

declare const json: TexturePackerJsonData;
const [packed] = TexturePackerJson.parse(json);
// a frame may carry no data, and a TexturePacker frame names its sourceSize only when it has one
const sourceWidth = packed.frame('hero')?.data?.sourceSize?.w ?? 0;

console.log(hitBoxWidth, sourceWidth);
```

A `TileSet` over such an atlas takes the type on, `new TileSet(atlas, coords, options)` is a `TileSet<HitBoxData>`. A signature of your own that takes an atlas, a frame or a tile set of any data type names `TextureAtlas<unknown>`, `TextureAtlasFrame<unknown>` or `TileSet<unknown>`, as `TexturedSprite#setFrame()` and `FrameBasedAnimations#add()` do.

#### `FrameBasedAnimations.MaxTextureSize` is 8192

`bakeDataTexture()` refuses a data texture wider than 8192 texels where it took up to 16384: a WebGPU device that three.js requests without limits of its own offers no more, and a wider texture failed on the gpu instead of with the error of the bake. `add()` refuses a `tileCount` above 8192 for the same reason. Hand the bake the renderer the texture is meant for, and it takes the limit of that device — 2048 on some WebGL2 devices; name a `maxTextureSize` where you know better:

**Before**

```ts
material.animsMap = animations.bakeDataTexture();
```

**After**

```ts
material.animsMap = animations.bakeDataTexture({renderer});
// a device requested with a higher maxTextureDimension2D
material.animsMap = animations.bakeDataTexture({maxTextureSize: 16384});
```

#### The options of a `TileSet` are a frozen copy

`TileSet#options` is a frozen copy of the object handed to the constructor. A change to that object afterwards changes nothing of the tile set, and a write to `tileSet.options` throws a `TypeError` in strict-mode code. Build a new `TileSet` with the options it should have. The same goes for `TextureResource#tileSetOptions`: write the options again after a change — the same object will do — and the resource builds a new tile set:

**Before**

```ts
resource.tileSetOptions!.tileWidth = 32; // the tile set was not rebuilt
```

**After**

```ts
resource.tileSetOptions = {...resource.tileSetOptions, tileWidth: 32};
```

#### `TileSet#tileCount` and `#firstFrameId` are read-only

`TileSet#tileCount` and `TileSet#firstFrameId` are getters. The constructor lays the tiles out once and the layout does not change afterwards, so a write to either does not compile and throws a `TypeError` in strict-mode code. Name the number of tiles in the options of a new `TileSet`:

**Before**

```ts
tileSet.tileCount = 8;
```

**After**

```ts
const tileSet = new TileSet(coords, {tileCount: 8});
```

#### The `defaultOptions` of a `TextureFactory` lie over its seed

A `TextureFactory` starts from `{anisotropy: 0, flipY: false}`, with or without `defaultOptions`: they are laid over that seed, and a key they leave out keeps its value. `defaultOptions` without a `flipY` used to replace the seed whole and left three.js's `flipY: true` on every texture. Code that relied on that names it:

**Before**

```ts
const factory = new TextureFactory(renderer, [], {colorSpace: SRGBColorSpace}); // textures flipped
```

**After**

```ts
const factory = new TextureFactory(renderer, [], {colorSpace: SRGBColorSpace, flipY: true});
```

#### A listener that throws inside `TextureStore#parse()` no longer reaches its caller

`parse()` throws only for data it refuses before it writes or emits anything. A listener of `ready`, `resource:<id>` or `error` that throws is reported on the console by eventize, and `parse()` goes on; `loadAsync()` resolves with the store instead of rejecting at the parse step. Code that caught such a throw around `parse()` or `loadAsync()` catches it in the listener:

**Before**

```ts
on(store, 'ready', () => setUpScene());
try {
  store.parse(data);
} catch (error) {
  report(error); // a throw of setUpScene()
}
```

**After**

```ts
on(store, 'ready', () => {
  try {
    setUpScene();
  } catch (error) {
    report(error);
  }
});
store.parse(data);
```

#### `DisplayEventProps` carries `rawDeltaTime`

The field is required. An object literal typed as `DisplayEventProps` — in a test, or in a `getEventProps()` override that builds its props without spreading the ones of `super` — needs it. An override that still lacks it at runtime keeps a `FixedFrameLoop` running on `deltaTime`.

**Before**

```ts
const props: DisplayEventProps = {display, renderer, width, height, pixelRatio, now, deltaTime, frameNo};
```

**After**

```ts
const props: DisplayEventProps = {display, renderer, width, height, pixelRatio, now, deltaTime, rawDeltaTime: deltaTime, frameNo};
```

#### `FixedFrameLoop` runs more ticks per frame at a low frame rate

Below `1 / Display#maxDeltaTime` render fps a `FixedFrameLoop` runs as many ticks as the wall clock asks for, up to `maxStepsPerFrame` per frame, where it ran only as many as the cut `deltaTime` allowed. A tick handler that relied on the slower simulation sees it keep pace with the wall clock now; `tickTime` can run ahead of `display.now` while `maxDeltaTime` cuts frames. Lower `maxStepsPerFrame` to bound the work per frame.

#### What no observer sees needs a `resize()` of your own

A `Display` without a `resizeToCallback` measures when its size watch reports a change, not in every frame. The padding, border or `box-sizing` of the canvas while another element is the size source, and a CSS transform on the size source, reach the canvas with the next measurement — call `resize()` after changing them.

A change the observer does see counts from the frame after its report: the observer reports in the rendering update, after the animation frame callbacks, so the frame in which the size source changes still carries the old `width` and `height`. Code that needs the new size in the next frame calls `resize()` itself.

**Before**

```ts
host.style.width = '500px';
canvas.style.padding = '8px';
await display.nextFrame(); // the frame carries the new size
```

**After**

```ts
host.style.width = '500px';
canvas.style.padding = '8px';
display.resize(); // measures now; the next frame carries the new size
await display.nextFrame();
```

#### `styleSheetRoot` follows the document of the canvas

Without `styleSheetRoot` the display installs its rules in the `head` of the document its canvas sits in, not in the global `document.head`. For a canvas in the page nothing changes; for a canvas in a same-origin iframe the rules land in the iframe's document, where they apply. Pass `styleSheetRoot` to pick another root.

#### The props of `OnStageUpdateFrame` hold for the call they arrive in

A `Stage2D` hands every `OnStageUpdateFrame` of a stage the same props object and rewrites it before each emit. A listener that keeps the object sees the values of the latest frame in it; copy what you need after the call.

**Before**

```ts
const frames: StageUpdateFrameProps[] = [];
on(stage, OnStageUpdateFrame, (props: StageUpdateFrameProps) => frames.push(props));
```

**After**

```ts
const frames: StageUpdateFrameProps[] = [];
on(stage, OnStageUpdateFrame, (props: StageUpdateFrameProps) => frames.push({...props}));
```

`OnStageFirstFrame` carries an object of its own, which the stage keeps for late subscribers.

#### A `StageRenderer` has one holder

`StageRenderer#add()` makes a renderer it adds the child of the renderer it joins, exactly as
`child.parent = root` does: `parent` answers that renderer, and the child gets its `OnAddToParent`.
A renderer has one holder. Adding it to a second renderer takes it out of the first, and attaching
it to a host takes it out of the renderer that held it — a renderer that loses the child hears of it
through `remove()`, with its `OnStageRemoved`. A child that was meant to be driven twice per frame,
by two renderers or by a renderer and the display, is driven once, by the holder it joined last.

**Before**

```ts
root.add(hud);
hud.attach(display); // drove hud a second time, next to root
```

**After**

```ts check
import {Display, StageRenderer} from '@spearwolf/twopoint5d';

const display = new Display(document.getElementById('canvas')!);
const root = new StageRenderer(display);
const hud = new StageRenderer();

root.add(hud); // root drives hud, and hud.parent is root
```

#### The stage lists of `StageRenderer` are read-only

`StageRenderer#stages` answers a `ReadonlyArray<StageItem>`, and so does `orderedStages`: a `push()`,
a `splice()` or a write to an index no longer compiles. Such a write went past the listeners the
renderer places on a stage, its cached order and its output node; `add()` and `remove()` take care
of all three. `orderedStages` is a snapshot — an array read before an `add()` or a `remove()` keeps
the stages it had. `renderOrderArray` answers a copy, and writing into it changes nothing: write
`renderOrder`.

**Before**

```ts
renderer.stages.push({stage, width: 0, height: 0});
renderer.stages.splice(renderer.stages.indexOf(item), 1);
renderer.renderOrderArray.push('ui');
```

**After**

```ts check
import {Stage2D, StageRenderer} from '@spearwolf/twopoint5d';

const renderer = new StageRenderer();
const stage = new Stage2D();

renderer.add(stage);
renderer.remove(stage);
renderer.renderOrder = `${renderer.renderOrder},ui`;
```

#### `Canvas2DStage#texture` is read-only

`texture` is a getter. An assignment does not compile and throws a `TypeError` in strict-mode code. The stage builds the texture from its canvas and owns it: draw other content into `canvas` and set `needsUpdate = true`. A texture of your own belongs on a material of your own.

**Before**

```ts
canvasStage.texture = myTexture;
```

**After**

```ts check
import {Canvas2DStage} from '@spearwolf/twopoint5d';
import type {WebGPURenderer} from 'three/webgpu';

declare const renderer: WebGPURenderer;

const canvasStage = new Canvas2DStage(renderer, 256, 256);
const ctx = canvasStage.canvas.getContext('2d')!;

ctx.fillStyle = '#ff0000';
ctx.fillRect(0, 0, 256, 256);
canvasStage.needsUpdate = true;
```

#### `IProjection#getViewRect()` answers an object

`getViewRect()` of `ParallaxProjection`, `OrthographicProjection` and every other `IProjection` answers a `ProjectionViewRect`: `width` and `height` of the view, and `pixelRatioX` and `pixelRatioY` for what stood at the third and the fourth position — container pixels per view unit. Every call hands out a new object, so a write to it leaves the projection as it is. A class of your own that implements `IProjection` answers the same object from its `getViewRect()`.

**Before**

```ts
const [width, height] = projection.getViewRect();
```

**After**

```ts check
import {ParallaxProjection} from '@spearwolf/twopoint5d';

const projection = new ParallaxProjection('xy|bottom-left', {fit: 'contain', width: 640});
projection.updateViewRect(800, 600);

const {width, height, pixelRatioX, pixelRatioY} = projection.getViewRect();
```

#### `getZoom()` gives way to `getScaleFactor()` and `getParallaxFactor()`

`getZoom()` answered two different questions under one name, and both have a name of their own. A call of `ParallaxProjection#getZoom(d)` gets the same value from `getParallaxFactor(d)`: `1 - d / D`, the factor a plane at that distance is carried along with. A call of `OrthographicProjection#getZoom(d)` gets the same `1` from `getScaleFactor(d)`. Code written against `IProjection` calls `getScaleFactor(d)` and gets the same question answered by both projections: how many times larger something at that distance appears than on the projection plane. A class of your own that implements `IProjection` needs a `getScaleFactor()` in place of `getZoom()`.

**Before**

```ts
const parallax = parallaxProjection.getZoom(150);
const scale = orthographicProjection.getZoom(150); // always 1
```

**After**

```ts check
import {OrthographicProjection, ParallaxProjection} from '@spearwolf/twopoint5d';

const parallaxProjection = new ParallaxProjection('xy|bottom-left', {fit: 'contain', width: 640});
const orthographicProjection = new OrthographicProjection('xy|bottom-left', {fit: 'contain', width: 640});
parallaxProjection.updateViewRect(800, 600);
orthographicProjection.updateViewRect(800, 600);

const parallax = parallaxProjection.getParallaxFactor(150);
const scale = orthographicProjection.getScaleFactor(150); // always 1
```

## [0.21.2] - 2026-06-19

- upgrade `@spearwolf/signalize` dependencies to latest versions

## [0.21.1] - 2026-05-13

- upgrade `@spearwolf/eventize` and `@spearwolf/signalize` dependencies to latest versions

## [0.21.0] - 2026-05-13

### Added

- add `TextureStore#whenResource(id)` — resolves once the resource is present (typically after `parse()`), rejects with a descriptive error after the first `OnReady` if the id is still missing. Replaces the previous "promise hangs forever on typo" failure mode of `get()` for missing ids
- add `options.signal` (`AbortSignal`) to `TextureStore#get(id, type, options?)` — allows callers to abort a pending `get()` (rejects with a `DOMException` named `AbortError`)
- add `TextureStore#clearUnused()` — disposes and removes every resource with `refCount === 0`; returns the number of resources cleared. Pairs with the existing refCount bookkeeping that subscriptions maintain via `store.on(id, type, ...)` / `store.get(...)`
- add `TextureStore#textureFactory` getter — exposes the single shared `TextureFactory` the store uses for all of its resources. Re-created automatically whenever `renderer` changes; the store now injects this factory into every managed resource so every `TextureStore` has exactly one factory per renderer (previously each resource spun up its own)
- add `TextureStoreEvents` constants — public string constants for the events emitted by `TextureStore` (`Ready`, `RendererChanged`, `Resource`, `Dispose`, `Error`). `Error` is new and carries `{source: 'fetch' | 'parse', url, error}`
- add `TextureResourceEvents` constants — public string constants for the events emitted by `TextureResource` (per-subtype events, plus `Dispose` and a new `Error` event carrying `{source: 'image' | 'atlas', url, error}`)
- add `TextureResourceSubtypes` constants — typed string constants for the five resource subtypes (`ImageCoords`, `Atlas`, `TileSet`, `Texture`, `FrameBasedAnimations`); fully interchangeable with the raw string literals (`'imageCoords'`, `'atlas'`, …) in `TextureStore#on(id, type, …)` and `TextureStore#get(id, type, …)` — both forms type-check identically. Pick whichever reads more clearly at the call site (the literals stay the recommended default in tests/demos for brevity; the constants are useful inside larger config objects or when grep-finding usage)
- add optional `frameBasedAnimations` argument to `TextureResource.fromAtlas(id, atlasUrl, overrideImageUrl?, textureClasses?, frameBasedAnimations?)` — parity with `fromTileSet`; atlas resources can now be constructed with their animation map up front. The `frameBasedAnimationsData` setter is now also honored for atlas resources (previously a silent no-op because the signal only existed on tile-set resources)

- add `FixedFrameLoop` — opt-in helper that wraps a `Display` and emits `OnTick` events at a fixed rate (default 60 fps) plus an `OnRender` event per render frame carrying an `alpha` interpolation factor in `[0, 1)`. Decouples simulation cadence from render cadence so per-frame JS-cost variance (physics, animation curves, IK) no longer produces visible micro-stutter even on high-refresh-rate displays. Spiral-of-death guard via `maxStepsPerFrame` (default 5). Auto-disposes when `Display` disposes
- add `Display#maxDeltaTime` getter/setter — proxy for the internal `Chronometer#maxDeltaTime`; default is `1 / 30` (~33ms) so individual frame outliers are capped instead of producing spikes. Set to `0` to disable
- add `Display#resizePollIntervalMs` — optional throttle (in milliseconds) for the per-frame DOM measurements inside `Display#resize()`. Default `0` keeps the legacy "measure every frame" behavior; on high-refresh-rate displays setting it to e.g. `1000 / 60` caps `getComputedStyle()` / `getBoundingClientRect()` calls and reclaims a significant slice of the frame budget
- add `Chronometer#reset(time?)` — return the chronometer to its initial state without allocating a new instance; `maxDeltaTime` is preserved
- add `Chronometer#maxDeltaTime` (also exposed as the second constructor argument) — optional upper bound for the per-`update()` delta; overflow is folded into `lostTime` so `time` stays continuous (covers rAF throttling in background tabs, long GC pauses, breakpoints). Default `0` means "disabled"
- add optional `time?` argument to `Chronometer#stop()` and `Chronometer#start()` — lets callers pin pause/resume to an explicit wall-clock so `lostTime` is tracked correctly even when no `update()` runs during the pause
- add `FixedFrameLoop.spec.ts` — 13 vitest cases covering tick cadence, accumulator drain, alpha monotonicity, multi-tick frames, spiral-of-death guard, prop forwarding, runtime `fps` updates, `reset()`, `dispose()` and `OnDisplayDispose` auto-cleanup
- add `FrameLoop.spec.ts` — vitest coverage for the first-frame `deltaTime`, `lastNow` emission, `measuredFps` warm-up, `maxFps` throttling (including grid-stability over many frames, jitter tolerance, long-pause snap-forward and `setFps()` reset), and `subscriptionCount` idempotency
- add `Chronometer.spec.ts` cases for: pause-without-update jump regression, hybrid pause (updates + idle wall-clock), `stop()`/`start()` idempotency, `maxDeltaTime` clamping, `reset()`
- add `IRenderable` interface (`renderTo(renderer: WebGPURenderer): void`) — implemented by `Stage2D` and `StageRenderer`
- add `IPassProvider` interface (`asPassNode(renderer): Node`) — TSL contribution of a stage; implemented by `Stage2D` (returns `pass(scene, camera)`) and `StageRenderer` (returns `texture(internalRT.texture)`)
- add `IStageRendererHost` interface (`onResize`, `onRenderFrame`) — the parent type a `StageRenderer` needs from a frame-loop host; `Display` satisfies it structurally
- add `ClearStage` — marker stage that emits `renderer.clear(...)` between siblings; depth-only by default, configurable via `{color, depth, stencil}` (use case: drop the depth buffer before drawing UI on top of the world)
- add `RootRenderPipeline` — `RenderPipeline` subclass with a built-in additive `buildOutputNode` (`p0.add(p1).add(p2)…`); assign as `StageRenderer.pipeline` to skip the `buildOutputNode` boilerplate for the common "compose every stage" case. User-set `buildOutputNode` still overrides the default
- add `StageRenderer#clear: boolean` flag — explicit opt-in for clearing the render target before drawing the stages (default `false`)
- add `StageRenderer#pipeline?: RenderPipeline` — optional `three.RenderPipeline` integration; without `buildOutputNode` (Mode C / §6.4) the stages render into an internal `RenderTarget` whose texture is sampled as `pipeline.outputNode`; with `buildOutputNode` (Mode D / §6.2) the user composes a TSL graph from per-stage pass nodes
- add `StageRenderer#outputRenderTarget?: RenderTarget` — redirect the renderer's final output into a `RenderTarget` instead of the canvas; useful for picking, screenshots or downstream passes; combines with `pipeline`
- add `StageRenderer#buildOutputNode?: (passes: Node[]) => Node` — TSL-composition hook used together with `pipeline`; called when the stage list changes; returns the node used as `pipeline.outputNode`
- add `StageRenderer#invalidateOutputNode()` — explicit "rebuild on next render" for the pipeline's `outputNode`
- add `StageRenderer#dispose()` — releases internal `RenderTarget`s and `this.pipeline`
- add `StageRenderer#asPassNode(renderer)` — returns a `texture()` node sampling this renderer's pass-target, for use inside a parent's `buildOutputNode`; the parent automatically pre-renders nested `StageRenderer` children into their pass-target before its own pipeline runs (§6.3)
- add `Stage2D#asPassNode(renderer)` — returns `pass(scene, camera)`; throws when camera is not ready (assign `projection` or call `resize()` first)
- add `OnAddToParent` event on `StageRenderer` (symmetric to `OnRemoveFromParent`)
- add `Stage2D#renderTo(renderer)` — renders `scene` with `camera`; no-op until both exist
- add fluent return (`this`) on `StageRenderer#add()`, `#remove()`, `#setClearColor()`, `#attach()`, `#detach()` — enables the three-line "Display + Stage2D + StageRenderer" idiom
- add JSDoc on `StageRenderer` covering the two frame-loop modes (auto via `parent`, manual via direct `updateFrame()` + `renderTo()`), the clear policy, and the `name` / `renderOrder` uniqueness requirement
- add `packages/twopoint5d/src/stage/README.md` cheat-sheet documenting roles, hello-world, manual vs. auto-driven mode, layering, `ClearStage`, nesting, clear policy table, custom stages, events, custom hosts and common pitfalls
- add `StageRenderer.spec.ts` (21 cases) covering clear policy, rendering order, fluent API, name-collision warning, host wiring, parent/child nesting and `OnAddToParent`/`OnRemoveFromParent` symmetry
- add `ClearStage.spec.ts` (5 cases) covering default flags, explicit options, naming, no-op lifecycle methods and runtime flag changes
- add Stage2D `renderTo()` unit tests and an assertion that the removed clear-properties are no longer exposed
- add browser test `stage-renderer.test.js` in `@spearwolf/twopoint5d-testing` covering Display-driven rendering, additive multi-stage rendering, nested renderers, and `detach()`-unhook
- add browser test `stage-pipeline.test.js` in `@spearwolf/twopoint5d-testing` covering Mode C internal-RT sampling, Mode D `buildOutputNode` invocation, and `dispose()` lifecycle
- add `RootRenderPipeline.spec.ts` (9 cases) covering the static additive composer (single / multi / empty), user-`buildOutputNode` precedence, `renderOrder` integration and outputNode rebuild on stage-list change — explicit verification that the composer receives ALL pass nodes
- add lookbook demo `stage-postprocessing.astro` — `Stage2D` with `bloom()` via `buildOutputNode`
- add lookbook demo `stage-nested-pipelines.astro` — outer `RootRenderPipeline` automatically composes a bloom-post-processed world layer (nested `StageRenderer` with its own pipeline) and a plain UI pass without an explicit `buildOutputNode`
- document the "one canvas writer per frame" constraint in `packages/twopoint5d/src/stage/README.md` (Mode E section + Common pitfalls): a `RenderPipeline.render()` and a plain `renderer.render(scene, camera)` cannot share the canvas within one frame — compose mixed stages via an outer pipeline instead

### Changed

- change `TextureStore#dispose()` no longer double-disposes its resources. The implicit `on(this, resource)` forwarding that ran `resource.dispose()` from the store's own `OnDispose` was removed; the explicit `for (resource of #resources) resource.dispose()` loop is now the single source of truth
- change `TextureStore#dispose()` and `TextureResource#dispose()` use `SignalGroup.delete(this)` instead of the deprecated `SignalGroup.get(this).destroy()` (also avoids the `TypeError` that happened if the group had already been removed)
- change `TextureResource#dispose()` is now idempotent (guards via an internal `#disposed` flag) — repeated `dispose()` calls are silent no-ops instead of throwing on the already-removed `SignalGroup`
- change `TextureStore#on(id, type, callback)` unsubscribe handler now removes its own `OnDispose` and `OnReady` listeners from the store. Previously each `on()` left a `once(OnDispose, …)` listener and a `once(OnReady, …)` listener that survived unsubscription as inert no-ops, leaking listener slots on stores with many short-lived subscriptions
- change `TextureStore` `defaultTextureClasses` is now backed by a signal with structural compare — mutating the field still works (setter assigns a new array), and identical re-assignments are deduplicated. Public reads/writes have the same shape as before, but the field is now observable internally and stays consistent with the rest of the reactive pipeline
- change `TextureStore#parse()` body is now wrapped in `batch()` so every signal write across all `items[*]` settles before `OnReady` and the per-resource `resource:<id>` events fire — subscribers see a consistent snapshot instead of partial updates
- change `TextureStore#parse()` propagates `item.frameBasedAnimations` into existing tile-set AND atlas resources (previously the existing-resource update path ignored animations; only the first `parse()` honored them via the constructor). Re-parsing with different `frameBasedAnimations` now actually rebuilds the animations
- change `TextureStore#load()` (instance) no longer mutates `data.defaultTextureClasses` (was `splice(0)`, now `slice()`). Re-passing the same `TextureStoreData` to a second `parse()` call now preserves the original defaults
- change `TextureResource.fromImage()` / `fromTileSet()` / `fromAtlas()` no longer mutate the supplied `textureClasses` array (was `splice(0)`, now `slice()`)
- change static `TextureStore.load(url)` now actually awaits `whenReady()` before resolving — previously it returned an already-resolved promise wrapping the un-parsed store, so `const store = await TextureStore.load(url)` did not actually have data when control returned
- change `TextureResource.load()` image-load effect is now an auto-tracking effect (no static deps) so it runs on registration and on every dep change. Previously it had static deps `[#textureFactory, #imageUrl]` which required the factory/URL to change *after* `load()` to ever fire — combined with the new "shared factory injected at parse() time" behavior, the static-dep variant would have left store-managed resources permanently un-loaded
- change `TextureResource.load()` image-load effect protects against stale results: if `imageUrl` (or `textureFactory`) changes while a previous `loadAsync` is still pending, the stale result is discarded and the texture is never assigned. Eliminates a race that would otherwise let an old image overwrite a fresh one and silently leak the new texture
- change `TextureResource.load()` atlas-fetch effect uses `AbortController` — cancelling the effect (dispose or `atlasUrl` change) aborts the in-flight `fetch()` instead of letting it land after teardown
- change `TextureResource.load()` passes `textureClasses` directly to `factory.create(image, ...classes)` so changes to `textureClasses` trigger a texture rebuild via the shared factory. Previously each resource owned its own factory whose constructor baked in the classes; now the store's factory is class-agnostic and resources hand their classes in at create-time
- change `TextureResource` central signal layout: `#frameBasedAnimationsData` and `#frameBasedAnimations` are now created in the field initializer instead of being conditionally instantiated inside `fromTileSet()` / `fromAtlas()`. The `frameBasedAnimationsData` setter is therefore active on every resource type (was a silent no-op for image / atlas resources)
- perf `TextureStore` creates one shared `TextureFactory` per renderer instead of one factory per resource — for `N` resources and a renderer swap, allocations drop from `N` factories to `1`. The store's factory is constructed without `defaultClassNames` (the per-resource `textureClasses` carry the merge already, via `joinTextureClasses(item.texture, store.defaultTextureClasses)`)
- change `TileSet#createTextureCoords()` drops the redundant `tileCountLimit === Infinity` branches in the while-loop guard — `tileCount < Infinity` is always true and the explicit early-out was unreachable when the limit was `Infinity`
- refactor `Display` `on*` event-helper properties (`onResize`, `onRenderFrame`, `onNextFrame`, `onInit`, `onStart`, `onRestart`, `onPause`, `onDispose`): replace the `bind`-with-`unknown`-cast pattern with typed arrow functions. Listener parameter is now `DisplayEventListener` (= `(props: DisplayEventProps) => unknown`), return type is the official `UnsubscribeFunc` from `@spearwolf/eventize`. No runtime change; purely a type-surface cleanup
- change `Display` `EventHandler` type alias removed in favor of a parameterized `DisplayEventListener<T = DisplayEventProps>` so `onDispose` can correctly type its argument as `Display`
- change `Chronometer#stop()` now captures the wall-clock timestamp; `Chronometer#start()` closes the pause-gap in `lostTime` and resets `#currentTime` + `deltaTime` to `0`, so the next `update()` produces a normal small delta even when no `update()` ran during the pause
- change `Chronometer#getCurrentTime` uses `Number.isNaN` instead of the global `isNaN`
- change `Display` constructs its internal `Chronometer` without the `0` seed (`new Chronometer()`), so `timeStart` is anchored to the wall-clock and the new `stop()`/`start()` gap-tracking takes effect
- change `DisplayStateMachine` Start/Pause handlers now pass an explicit `performance.now() / 1000` timestamp to `Chronometer#start()` / `stop()` / `update()` — guarantees a single coherent timestamp per transition
- change `Display[FrameLoop.OnFrame]` forwards the rAF timestamp from `FrameLoop` to `renderFrame()` instead of reading `performance.now()` again
- change `FrameLoop` `maxFps` throttle uses a rastered emit-schedule instead of the previous `now - lastNow >= 0.98 * interval` check — emissions stay on a fixed grid, vsync jitter is tolerated within 2% of the target interval, and long pauses (tab hidden, GC) snap the schedule forward instead of producing a catch-up burst on resume. Fixes the perceptible stutter on 120Hz/240Hz displays when a non-zero `maxFps` is configured
- change `StageRenderer.renderTo()` in pipeline mode always clears the internal pass-target each frame (transparent black, or the user's `clear`-color/alpha when `clear=true`) to avoid frame-content accumulation
- change `StageRenderer#renderFrame(renderer)` → `StageRenderer#renderTo(renderer)` (renamed for `IRenderable` consistency)
- change `StageRenderer#add(stage)` parameter type from `IStage` to `IStage & IRenderable`
- change `StageRenderer.parent` type from `Display | StageRenderer` to `IStageRendererHost | StageRenderer` — any frame-loop host is now accepted
- change `StageRenderer#setClearColor(color, alpha?)` signature: `color: Color | null` (was `Color | null | undefined`); now sets `clear = true` and returns `this`
- change `StageRenderer.renderTo()` clear-state restore: `setClearAlpha` is only called when a clear actually happened — previously the renderer's alpha was overwritten on every frame
- change `StageRenderer` warns via `console.warn` when a stage is added whose `name` is already in use **and** `renderOrder` is non-default (otherwise the sort is ambiguous)
- change `IStage`: drop optional `scene?` / `camera?` (they were unused by the renderer pipeline); `Stage2D` still exposes them as its own properties

### Removed

- remove `Stage2D#clearColor`, `Stage2D#clearAlpha`, `Stage2D#autoClear` — never honored by `StageRenderer`. Use `Scene#background` for per-scene backgrounds or `StageRenderer#setClearColor()` for the renderer-level clear

### Fixed

- fix `TextureStore#parse()` — passing the same `TextureStoreData` object to multiple `parse()` calls now keeps `data.defaultTextureClasses` and every `item.texture` array intact. The previous `.splice(0)` calls consumed the source arrays and the second `parse()` would behave as if `defaultTextureClasses` were empty
- fix `TextureStore.load()` (static) — the promise now resolves after the store has parsed the data, matching what `await TextureStore.load(url)` consumers expect
- fix `TextureStore#dispose()` race + double-dispose — resources are disposed exactly once, signal groups are cleared exactly once, and `dispose()` no longer throws `TypeError: Cannot read properties of undefined (reading 'destroy')` when called more than once on the store or its resources
- fix `TextureResource.load()` no longer leaves store-managed resources stuck without an image. The image-load effect is now an auto-tracking effect that runs on registration; under the previous static-dep + shared-factory combination, the effect's deps were already set at `load()` time so the effect would register but never fire. Symptom in user code: `await store.get(id, 'texture')` hung forever
- fix `TextureResource.load()` image race — a `loadAsync` resolve that lands after the resource was disposed or `imageUrl` changed no longer creates an orphan `Texture`. The created texture is disposed on cleanup; stale resolves are discarded before any signal write
- fix `TextureResource.fromAtlas()` — atlas resources can finally consume `frameBasedAnimations` data. Previously the `#frameBasedAnimationsData` signal was only created for tile-set resources, so the relevant effect in `load()` never had data to consume even though the code path existed
- fix `TextureStore#parse()` — the existing-resource update path for both `tileSet` and `atlasUrl` items now writes `item.frameBasedAnimations` into the resource (was ignored: a second `parse()` could not replace or add animations to an existing resource)
- replace silent `console.error` calls in `TextureStore#load()` and `TextureResource.load()` with structured `'error'` event emissions. Library users can now observe load failures programmatically (`on(store, 'error', listener)` / `on(resource, 'error', listener)`) instead of having a hardcoded `console.error` write into their app's log
- fix `Display#nextFrame` type signature: was incorrectly declared as `Promise<DisplayEventProps>` while the runtime value is a function returning the promise. All call sites already used `await display.nextFrame()` — the new type `() => Promise<DisplayEventProps>` matches that. TS code that wrote `await display.nextFrame` (without parens) was a latent runtime bug and is now flagged at compile time
- fix `Display#onDispose` listener type: was `(props: DisplayEventProps) => any`, but the `OnDisplayDispose` event is emitted with the `Display` instance (per `IOnDisplayDispose`). Handler is now typed as `(display: Display) => unknown`
- fix `Chronometer`: a `stop()` → (no `update()`s during the pause) → `start()` cycle no longer attributes the pause duration to the next `update()` as a giant frame delta — the wall-clock gap is folded into `lostTime` instead, so `time` and `deltaTime` stay continuous across pauses. This was the root cause of "subjective jumps" after `Display.pause = false` and after every `document.visibilitychange` resume
- fix `Display.now` starts at `0` and remains continuous after `start()` — previously it jumped to `performance.now() / 1000` (≈ seconds since page load) on the first `OnDisplayStart` because the internal `Chronometer` was seeded with `0` and the wall-clock gap between construction and start was not tracked
- fix `Display#deltaTime` on `OnDisplayStart` after a `visibilitychange` resume is now `0` (was: the entire hidden-tab duration as a single frame delta)
- fix `FrameLoop`: first emitted `OnFrame` has `deltaTime: 0` instead of `NaN` (the previous conditional `this.#lastNow != null && this.frameNo === 1` was inverted and always fell through to `now - undefined` on the first tick)
- fix `FrameLoop`: `lastNow` in the emitted `OnFrame` props now reflects the previous frame's timestamp instead of being identical to `now` (the `#lastNow = now` assignment used to happen before the `emit()`)
- fix `FrameLoop#measureFps`: the first measurement window is now anchored to the first rAF timestamp instead of using `0` as `measureTimeBegin`, eliminating the bogus ~6 FPS phantom sample that polluted `measuredFps` until the first real 30-frame window completed

### Migration Guide

#### `TextureStore` and `TextureResource` load failures no longer write to `console.error`

If you relied on `console.error` to surface `TextureStore` / `TextureResource` load failures (e.g. by watching the dev-tools console), subscribe to the new `'error'` event instead:

**Before**

```ts
const store = new TextureStore();
store.load('missing.json'); // failures appeared via console.error
```

**After**

```ts
import {on} from '@spearwolf/eventize';
import {TextureStore, TextureStoreEvents} from '@spearwolf/twopoint5d';

const store = new TextureStore();

on(store, 'error', ({source, url, error}) => {
  // source: 'fetch' | 'parse'
  myLogger.warn(`[TextureStore] ${source} failed for ${url}`, error);
});

store.load('missing.json');
```

`TextureResource` emits a similar `'error'` event with `source: 'image' | 'atlas'`.

#### `TextureStore.load(url)` (static) now waits for the data

The static factory used to return a synchronously-wrapped instance — `await TextureStore.load(url)` resolved before the JSON had been fetched and parsed. Now it returns only after the first `OnReady`:

**Before (latent bug)**

```ts
const store = await TextureStore.load('store.json');
// resources were NOT yet present here; you had to also `await store.whenReady()`
```

**After**

```ts
const store = await TextureStore.load('store.json');
// resources are present — equivalent to:
// const store = new TextureStore(); store.load('store.json'); await store.whenReady();
```

If your code did `await store.whenReady()` immediately after `await TextureStore.load(url)`, the second await is now a no-op (still safe, just redundant).

#### `TextureStore#get(id, type)` for unknown ids — opt into `AbortSignal` or `whenResource`

Previously `store.get('does-not-exist', 'texture')` returned a promise that never resolved or rejected. There are now two recommended options to avoid hanging promises:

```ts
// 1) Reject when ready but the id is missing:
const resource = await store.whenResource('hero'); // throws if 'hero' was not declared

// 2) Bound the wait with an AbortController:
const ac = new AbortController();
setTimeout(() => ac.abort(), 5000);
const tex = await store.get('hero', 'texture', {signal: ac.signal});
```

#### `TextureStore` shared `TextureFactory` (and the hard-coded `'nearest'` default is gone)

Each `TextureResource` no longer owns its own `TextureFactory`. The store now creates one `TextureFactory` per renderer and injects it into every managed resource. There is one knock-on behavior change: the per-resource factory used to be constructed as `new TextureFactory(renderer, resourceTextureClasses)` — when `resourceTextureClasses` was `undefined`, the `TextureFactory` constructor's hard-coded `defaultClassNames = ['nearest']` kicked in. The store's shared factory is now built as `new TextureFactory(renderer, [])` (no defaults), and per-resource classes are passed at `factory.create(image, ...classes)` time. Consequence: if a `TextureStore` `item` has no `texture: [...]` AND the store has no `defaultTextureClasses`, the texture is no longer implicitly `nearest`-filtered.

If you relied on the implicit `'nearest'` default, opt back in:

**Option A — set it at the store level once:**

```ts
const store = new TextureStore(renderer);
store.defaultTextureClasses = ['nearest'];
store.load('store.json');
```

**Option B — declare it in the JSON either per-store or per-item:**

```json
{
  "defaultTextureClasses": ["nearest"],
  "items": { "tex": { "imageUrl": "tex.png" } }
}
```

Demos that already specified `"texture": ["srgb"]` (etc.) on the item are unaffected — the explicit per-resource classes are honored exactly as before.

#### `TextureResource.load()` image-load effect now autoruns on registration

Internal change — no API surface affected. The image-load effect inside `TextureResource.load()` is now an auto-tracking effect (no static dep array) so it runs once on registration and re-runs on `textureFactory` / `imageUrl` / `textureClasses` changes. This is necessary because the `TextureStore` now injects the factory at `parse()` time (before `load()` is called), and a static-dep effect would never have fired in that flow. Standalone `TextureResource` usage (`resource.renderer = X`) keeps working because the renderer→factory fallback effect also runs on registration.

#### `Display#nextFrame` is a method, not a promise property

Pure type fix — runtime was always a function. If your code was relying on the (incorrect) `Promise<DisplayEventProps>` declaration and `await`ing the property without calling it, you had a latent runtime bug.

**Before (broken at runtime, allowed by TS)**

```ts
const props = await display.nextFrame; // resolves to the function itself, not a frame!
```

**After**

```ts
const props = await display.nextFrame(); // resolves on the next OnDisplayRenderFrame
```

#### `Display#onDispose` callback receives the `Display`, not `DisplayEventProps`

The `OnDisplayDispose` event has always been emitted with the `Display` instance as its payload (see `IOnDisplayDispose`), but the `onDispose` helper was mistyped to claim it would call your listener with `DisplayEventProps`. If TS let you destructure `{renderer, frameNo, …}` from the argument, that code was relying on runtime-`undefined`s.

**Before**

```ts
display.onDispose(({display, renderer}) => {
  // renderer is undefined at runtime — the emitter passes the Display itself.
});
```

**After**

```ts
display.onDispose((display) => {
  // do cleanup against `display` directly; renderer is on display.renderer
});
```

#### `Chronometer#stop()` / `start()` now track the wall-clock pause-gap

If you were calling `chronometer.stop()` and `chronometer.start()` without `update()` calls during the pause, your `time` and `deltaTime` used to jump on the next `update()` after `start()` (the entire pause was attributed to a single frame). After the fix, the pause-gap is folded into `lostTime` and the next `update()` produces a normal small delta.

For most callers this is purely a bugfix and no code change is needed. If you relied on the old jumping behavior (e.g. for an "elapsed-real-time" counter), use `performance.now()` directly instead.

If you want pause/resume to be anchored to a specific timestamp (for tests, replay, or to stay in lockstep with another clock), pass an explicit `time` argument:

**Before**

```ts
chronometer.stop();  // pausedAt was untracked
chronometer.start(); // pause duration was silently lost
```

**After**

```ts
chronometer.stop(t);   // pausedAt = t
chronometer.start(t2); // lostTime += (t2 - t)
```

#### `Chronometer#start()` resets `deltaTime` to `0`

Previously `start()` left `deltaTime` at its pre-pause value. Now it is `0` until the next `update()` — semantically there has been no active phase since the resume. If you query `chronometer.deltaTime` between `start()` and the next `update()`, you'll now see `0` (was: the last pre-pause delta).

#### `Display.now` no longer jumps on the first frame

`Display.now` (and the `now` field in `OnDisplayRenderFrame` / `OnDisplayStart` event props) now starts at `0` and stays small. Previously it jumped to `performance.now() / 1000` (≈ seconds since page load) on the first frame after `display.start()`. Code that was working around this — e.g. by subtracting the first `now` value to "rebase" the clock — can drop that workaround.

**Before (workaround)**

```ts
let t0: number | null = null;
display.onRenderFrame(({now}) => {
  if (t0 == null) t0 = now;
  const elapsed = now - t0; // rebase against first-frame jump
  // ...
});
```

**After**

```ts
display.onRenderFrame(({now}) => {
  const elapsed = now; // already starts at 0
  // ...
});
```

#### Optional `maxDeltaTime` to clamp frame-spike outliers

New in `Chronometer`. The bare class still defaults to `0` (disabled) so existing direct uses of `Chronometer` are preserved. Set it (in the same unit as your time source — seconds by default) to cap individual `deltaTime` values and fold the overflow into `lostTime`. Useful as a defensive guard against rAF throttling, GC pauses, or debugger breakpoints.

```ts
const c = new Chronometer(undefined, 1 / 30); // cap frame-delta at ~33ms
// or later:
c.maxDeltaTime = 1 / 30;
```

#### `Display` now caps `deltaTime` at `1 / 30` by default

`Display` seeds its internal `Chronometer` with `maxDeltaTime = 1 / 30` (~33ms). Subscribers will no longer see `deltaTime` values larger than that on a single frame — anything beyond is treated as lost time so `display.now` stays continuous. This is the right default for games / animations / physics and matches what most engines do, but it changes observable behavior for callers that consumed the raw "real wall-clock since last frame" value.

**Before**

```ts
display.onRenderFrame(({deltaTime}) => {
  // After a hidden-tab resume or a long GC pause, deltaTime could be
  // several seconds — and your integrator had to deal with it.
});
```

**After (default)**

```ts
display.onRenderFrame(({deltaTime}) => {
  // deltaTime ≤ 1/30; outliers are absorbed by the lost-time accumulator.
});
```

**Opt out (preserve old behavior)**

```ts
display.maxDeltaTime = 0;
```

#### `Display#resizePollIntervalMs` for high-refresh displays

`Display#resize()` runs every frame and forces a layout via `getComputedStyle()` + `getBoundingClientRect()`. On 240Hz monitors that is 240 forced reflows per second and can dominate the frame budget. Default remains `0` (legacy "every frame" behavior); opt in to throttle:

```ts
const display = new Display(canvas);
display.resizePollIntervalMs = 1000 / 60; // measure layout at most ~60Hz
```

The cheap hash-based no-op short-circuit inside `resize()` still applies on every poll, so this only affects the cost of the DOM reads — the renderer is still re-evaluated whenever the size actually changes.

#### Adopting `FixedFrameLoop` for smooth motion on high-refresh displays

Purely additive — existing `display.onRenderFrame(...)` code keeps working unchanged. The opt-in pattern decouples the simulation step (position/physics/animation update) from the render step (interpolation + draw), so the on-screen motion stays smooth even when frame timing varies.

**Before (delta-driven, susceptible to per-frame JS jitter)**

```ts
let x = 0;
display.onRenderFrame(({deltaTime, renderer}) => {
  x += velocity * deltaTime;            // integrated against variable dt
  mesh.position.x = x;
  renderer.render(scene, camera);
});
```

**After (fixed step + interpolation)**

```ts
import {FixedFrameLoop} from '@spearwolf/twopoint5d';

const sim = new FixedFrameLoop(display, {fps: 60});

let prevX = 0;
let currX = 0;

sim.onTick(({fixedDelta}) => {
  prevX = currX;
  currX += velocity * fixedDelta;       // deterministic, fixed step
});

sim.onRender(({alpha, renderer}) => {
  mesh.position.x = prevX + (currX - prevX) * alpha;
  renderer.render(scene, camera);
});
```

The loop subscribes to `Display`'s `OnDisplayRenderFrame` automatically and disposes itself when `Display` disposes. To tear it down earlier (e.g. switching scenes), call `sim.dispose()`.

#### `FrameLoop` `maxFps` cadence is now grid-stable

If you were using `new Display(canvas, {maxFps: N})` with `N` set (e.g. for power-saving on a 60Hz monitor) the emit cadence used to drift slightly with vsync jitter and could miss frames on 120Hz/240Hz monitors. The new rastered schedule keeps emissions on a fixed grid with a 2% jitter tolerance. No code change is required — but if you'd previously dialed `maxFps` to a non-divisor of your refresh rate to dodge the drift, you can now use the natural divisor (e.g. `maxFps: 60` on a 240Hz monitor).

#### `StageRenderer#renderFrame()` renamed to `renderTo()`

`StageRenderer` now implements `IRenderable` along with `IStage`. The render method follows the `IRenderable` contract.

**Before**

```ts
stageRenderer.renderFrame(renderer);
```

**After**

```ts
stageRenderer.renderTo(renderer);
```

#### `StageRenderer` no longer clears when only `clearAlpha = 0` is set

Previously, assigning `clearAlpha = 0` without a `clearColor` implicitly enabled clearing (with the renderer's current color, transparent). With the new explicit `clear` flag this no longer happens — you must opt in.

**Before**

```ts
stageRenderer.clearAlpha = 0; // implicitly cleared with alpha=0
```

**After**

```ts
stageRenderer.setClearColor(null, 0); // explicit transparent clear
// or:
stageRenderer.clear = true;
stageRenderer.clearAlpha = 0;
```

#### `Stage2D` clear properties removed

`Stage2D#clearColor`, `Stage2D#clearAlpha`, and `Stage2D#autoClear` were never read by the renderer pipeline.

**Before**

```ts
const stage = new Stage2D(projection);
stage.clearColor = new Color('#222');
stage.clearAlpha = 1;
stage.autoClear = true;
```

**After (per-stage background)**

```ts
import {Color} from 'three/webgpu';
const stage = new Stage2D(projection);
stage.scene.background = new Color('#222');
```

**After (renderer-level clear, e.g. for the root renderer of a stack)**

```ts
new StageRenderer(display).setClearColor(new Color('#222'), 1).add(stage);
```

#### `StageRenderer#add()` requires `IRenderable`

Any custom stage must now also implement `renderTo(renderer)`. Stages that previously relied on the implicit `scene && camera` path inside `renderStage()` need to expose a `renderTo()` instead:

**Before**

```ts
class MyStage implements IStage {
  name = 'my';
  scene = new Scene();
  camera = new PerspectiveCamera();
  resize() {/* … */}
  updateFrame() {/* … */}
}
```

**After**

```ts
class MyStage implements IStage, IRenderable {
  name = 'my';
  scene = new Scene();
  camera = new PerspectiveCamera();
  resize() {/* … */}
  updateFrame() {/* … */}
  renderTo(renderer: WebGPURenderer) {
    renderer.render(this.scene, this.camera);
  }
}
```

`Stage2D` users do not need to change anything — `Stage2D` ships with `renderTo()`.

#### Driving a `StageRenderer` from `Display`

If you constructed `StageRenderer(display)` **and** subscribed to `OnDisplayRenderFrame` yourself to call `stageRenderer.renderFrame(...)`, you were rendering every frame twice. Pick **one** of the two modes:

**Before (double-driving)**

```ts
const sr = new StageRenderer(display);
on(display, OnDisplayRenderFrame, ({renderer, now, deltaTime, frameNo}) => {
  sr.updateFrame(now, deltaTime, frameNo);
  sr.renderFrame(renderer);
});
```

**After (auto-driven — recommended)**

```ts
const sr = new StageRenderer(display); // updateFrame + renderTo run automatically
```

**After (manual — no `parent`)**

```ts
const sr = new StageRenderer();
on(display, OnDisplayRenderFrame, ({renderer, now, deltaTime, frameNo}) => {
  sr.updateFrame(now, deltaTime, frameNo);
  sr.renderTo(renderer);
});
```

#### Recommended idiom: fluent setup

Not a breaking change (the property-write style still works), but the fluent API documents intent more clearly and reads as one statement.

**Before**

```ts
const sr = new StageRenderer(display);
sr.clearColor = new Color('#90b0d0');
sr.add(stage);
```

**After**

```ts
new StageRenderer(display).setClearColor(new Color('#90b0d0')).add(stage);
```

#### Adopting the new `pipeline` integration

The new `pipeline` integration is purely additive; existing code paths continue to work unchanged. If you were running your own post-pass against the renderer manually, you can fold it into the `StageRenderer`:

**Before (manual pass + render)**

```ts
const sr = new StageRenderer(display).add(stage);
const renderTarget = new RenderTarget(width, height);
const scenePass = pass(stage.scene, stage.camera!);
const pipeline = new RenderPipeline(display.renderer);
pipeline.outputNode = bloom(scenePass);

on(display, OnDisplayRenderFrame, ({renderer}) => {
  renderer.setRenderTarget(renderTarget);
  sr.renderTo(renderer);
  renderer.setRenderTarget(null);
  pipeline.render();
});
```

**After (Mode D via `buildOutputNode`)**

```ts
const sr = new StageRenderer(display).add(stage);
sr.pipeline = new RenderPipeline(display.renderer);
sr.buildOutputNode = ([scenePass]) => bloom(scenePass); // pass is pulled from stage.asPassNode()
```

The renderer manages its own internal `RenderTarget`, sizes it on `resize()` and disposes it with `dispose()`.

#### Intermediate clears between layered stages

If you previously inserted custom rendering steps to clear the depth buffer between world and UI, use `ClearStage` instead.

**Before**

```ts
class _ClearDepth { name = 'cd'; resize(){} updateFrame(){} renderTo(r){ r.clear(false, true, false); } }
root.add(world).add(new _ClearDepth()).add(ui);
```

**After**

```ts
import {ClearStage} from '@spearwolf/twopoint5d';
root.add(world).add(new ClearStage({depth: true})).add(ui); // depth-only is the default
```

See `packages/twopoint5d/src/stage/README.md` for the full layering cheat-sheet.

#### `RootRenderPipeline` shortcut for additive composition

For the most common case — "compose every stage's pass additively as the pipeline output" — use `RootRenderPipeline` instead of `RenderPipeline` and skip `buildOutputNode` entirely.

**Before**

```ts
import {RenderPipeline} from 'three/webgpu';
root.pipeline = new RenderPipeline(display.renderer);
root.buildOutputNode = ([a, b, c]) => a.add(b).add(c); // boilerplate
```

**After**

```ts
import {RootRenderPipeline} from '@spearwolf/twopoint5d';
root.pipeline = new RootRenderPipeline(display.renderer); // additive composition built-in
```

Setting `stageRenderer.buildOutputNode` still overrides the default — use the explicit form when you need a non-additive composition (e.g. `bloom(scenePass)` wrapping a single pass).

#### Composing nested renderers with their own pipeline

Each `StageRenderer` can carry its own pipeline. The outer composition picks them up automatically.

**Before (separate, manually composed)**

```ts
const worldRT = new RenderTarget(w, h);
const worldPipeline = new RenderPipeline(renderer);
worldPipeline.outputNode = bloom(pass(worldScene, worldCamera));
on(display, OnDisplayRenderFrame, ({renderer}) => {
  renderer.setRenderTarget(worldRT);
  worldPipeline.render();
  renderer.setRenderTarget(null);
  // … now blit worldRT.texture as a quad, then render UI on top …
});
```

**After (nested renderers)**

```ts
const root = new StageRenderer(display).setClearColor(new Color('#000'));

const worldRenderer = new StageRenderer(root).add(worldStage);
worldRenderer.pipeline = new RenderPipeline(display.renderer);
worldRenderer.buildOutputNode = ([scene]) => bloom(scene);

root.add(uiStage); // plain on top
```

## [0.20.0] - 2026-05-10

### Added

- add `ChunkQuadTreeNode#clear()`: reset a node back to a fresh empty leaf, dropping every child reference so the subtree becomes GC-eligible — useful for re-builds in tile-streaming scenarios
- add `isDisposed` getter on `VOBufferPool`
- add `dispose()` method to `VOBufferPool` (and the `VertexObjectPool` subclass)
  - releases the underlying typed-array memory eagerly by dropping every reference held in `pool.buffer.buffers` so the `ArrayBuffer`s can be reclaimed by the garbage collector even if downstream `THREE.BufferAttribute`s still hold a transient copy of the array reference — useful for long-running sessions with dynamic pool creation/teardown (e.g. tile streaming)
  - `usedCount` is reset to `0` and `isDisposed` flips to `true`; subsequent `dispose()` calls are no-ops (idempotent)
  - the `VertexObjectPool` override additionally invokes `onDestroyVO` for every still-alive vertex object, unlinks the buffer reference from each tracked VO and drops the internal VO index — VOs that survived earlier `freeVO()` swaps are unlinked too
- add `options.autoDispose` parameter to `InstancedVOBufferGeometry#attachInstancedPool(name, pool, options?)`
  - defaults to `true` — the attached pool is cleared together with the geometry on `dispose()`
  - set to `false` for pools that are shared with other geometries or otherwise managed by the caller
- add JSDoc for the `Display` resize model and the resize-related public API
- add `Display` resize browser tests in `@spearwolf/twopoint5d-testing`
- add ~40 unit tests for `ChunkQuadTreeNode` covering `clear()`, `findChunksAt()` happy paths + missing-quadrant tolerance, the `findChunks(aabb, out)` signature, axis-straddler routing, idempotency of `subdivide()`, the no-axis-splittable bail-out, and a 1k-chunk subdivide stress smoke
- add `AABB2#isInsideAABB` regression tests for asymmetric containers (x/y-swap reproducer)
- add unit-test suite `CameraBasedVisibility.spec.ts` covering visibility classification (create / reuse / remove), dependency-based caching, parallel-camera edge cases, distance-sorted `visibles`, helper contract (`frustumBox` / `box` / `centerWorld` / `map2dTile`), `offset` / `translate` outputs, and a low-GC regression check that the pooled `TileBox` instances are reused across non-cached calls
- add unit tests covering `dispose()` for both `VOBufferPool` and `VertexObjectPool`: idempotency, typed-array release, used-count reset, `onDestroyVO` fan-out (incl. interaction with `freeVO()`), buffer-reference unlinking, and the no-VOs-alive case
- add unit tests for `AnimatedSpritesMaterial` covering construction and the full `dispose()` contract (texture release, no-op on missing `animsMap`, ordering vs. `NodeMaterial#dispose`, signal/effect leak check, idempotent double-dispose)

### Changed

- simplify `AABB2#isNorthWest()` / `isNorthEast()` / `isSouthEast()` / `isSouthWest()` — drop redundant OR clauses, semantics unchanged (all 52 existing quadrant assertions still pass)
- perf `ChunkQuadTreeNode#subdivide()`: O(n²) → O(n × unique-origins) per level — single-pass min instead of `map`/`filter`/`sort`, dedup adjacent origin candidates, eliminate the per-call `Function.prototype.bind`, partition straight into four bucket arrays + straddler list (one pass over chunks, no transient `appendChunk()` round-trip), child nodes take ownership of their bucket arrays without a copy
- perf `ChunkQuadTreeNode#findChunks(aabb, out?)`: optional caller-supplied output array — avoids the per-recursion `Array#concat` allocation chain in hot paths (per-frame visibility queries); chunks are pushed in place
- typecheck `ChunkQuadTreeNode`: `originX`/`originY` and `nodes.{north,south}{East,West}` now correctly typed as `number | null` / `ChunkQuadTreeNode | null` (previously `@ts-ignore`'d to `number` / non-null) — V8 hidden-class stays stable from construction
- perf `CameraBasedVisibility#computeVisibleTiles()`: reduce per-frame GC pressure
  - pool `TileBox` slots (and their `Box3` / `Vector3` / `Map2DTileCoords` shells) by tile id, mutate them in place across frames
  - replace the per-frame `previousTiles.slice(0)` + linear `findIndex` / `splice` (O(n²)) with an id-keyed `Map` lookup (O(n))
  - reuse the `visitedIds` `Set`, the BFS stack, and the `Vector3` / `Vector2` / `Line3` scratch instances instead of reallocating each frame
  - hoist the 8-neighbour offsets to a module constant and walk them with a `for` loop (no per-tile `forEach` callbacks)
  - sort `visibles` once with `Array.sort` instead of a quadratic sorted-insert loop
- upgrade dependencies
  - `@spearwolf/eventize@4.3.1`
  - `@spearwolf/signalize@0.28.0`

### Removed

- remove dummy `number-or-the-beast.test.js` from `@spearwolf/twopoint5d-testing`

### Fixed

- fix `AABB2#isInsideAABB()`: corner-coordinate test no longer swaps x/y — previously an inner aabb whose `top` exceeded the container's width (or whose `left` exceeded the container's height) was reported as outside even when fully contained
- fix `ChunkQuadTreeNode#findChunksAt()`: leaf-guard added — previously every call against a subdivided tree (or a non-subdivided leaf) crashed with a null deref as soon as the recursion descended into a child leaf
- fix `ChunkQuadTreeNode` axis heuristic (`scoreAxis`/`findAxis`): drop the bogus per-call `beforeChunks`/`intersectChunks`/`afterChunks` arrays (chunks were pushed but the entries were the outer chunk argument, not the iterated chunk — the lists were never read but were a latent bug); replace with three integer counters
- fix `Display`: `OnDisplayResize` now fires exactly once per frame (previously double-emitted on the first frame when the constructor measurement and the first-frame measurement differed)
- fix `InstancedVOBufferGeometry#dispose()`: extra instanced pools attached via `attachInstancedPool()` are now actually cleared, and the `extraInstancedBuffers` / `extraInstancedBufferSerials` bookkeeping maps are emptied
- fix `AnimatedSpritesMaterial#dispose()` order: the `animsMap` texture is now released, reset and its signal handle destroyed _before_ `super.dispose()` tears down the `SignalGroup` attached to the material — previously the cleanup relied on signalize's "destroyed signal still returns last value" lenience

### Migration Guide

#### `InstancedVOBufferGeometry#attachInstancedPool()` now disposes attached pools by default

Pools attached via `attachInstancedPool()` are now cleared together with the geometry when `dispose()` is called (previously they leaked — see the `### Fixed` entry above). If a pool is shared with other geometries or otherwise managed by the caller, opt out via `autoDispose: false`.

**Before**

```ts
geom.attachInstancedPool('foo', sharedPool);
geom.dispose(); // sharedPool was leaked
```

**After**

```ts
// shared pool — keep it alive past geom.dispose()
geom.attachInstancedPool('foo', sharedPool, {autoDispose: false});

// owned pool — dispose() will clear it (new default)
geom.attachInstancedPool('bar', ownedPool);
```

## [0.19.0] - 2026-02-27

- upgrade dependencies to `three@0.183.1`

## [0.18.5] - 2026-01-12

- delegate renderer to texture ressources in `TextureStore` on change

## [0.18.4] - 2026-01-08

- refactor TextureStore#dispose() to use SignalGroup#clear() and clear renderer reference

## [0.18.3] - 2026-01-08

- revert back to `three@0.181.2` due to _undefined_ `GPUShaderStage` issues with `three/webgpu` in `0.182.0`
  - see https://github.com/mrdoob/three.js/issues/32529

## [0.18.2] - 2026-01-06

- fix `TextureStore` type mappings for tuple destructuring in `.on()` and `.get()` methods
  - tuple types are now properly preserved instead of being flattened to union types
  - callbacks with destructured parameters now receive correctly typed values
  - added `MapTuple` helper type for recursive tuple mapping
  - applied `const` type parameter modifier to prevent array literal widening

## [0.18.1] - 2026-01-05

- fix import `Camera` as _type_ issue in `Stage2D`

## [0.18.0] - 2026-01-05

- improve type safety in `TextureStore`
  - replace `any` type with mapped types in `.on()` and `.get()` methods
  - add `TextureResourceSubTypeMap` type mapping each `TextureResourceSubType` to its corresponding TypeScript type
  - callbacks now receive properly typed values based on the requested resource type
- fix initial geometry update issue (`instanceCount` is _Infinity_ error) for `TileSprites` managed by a `TileSpritesFactory`
- upgrade dependencies
  - three@0.182.0
  - @spearwolf/signalize@0.25.0

## [0.17.0] - 2025-11-25

- add `frameRate` (fps) option as alternative to `duration` in `FrameBasedAnimations`
  - the `add()` method now accepts either a `duration` number or an `AnimationTimingOptions` object with `frameRate` or `duration`
  - when using `frameRate`, the duration is automatically calculated as `frameCount / frameRate`
  - added validation to ensure `frameRate` is greater than 0
  - updated `TextureResource` to support `frameRate` in declarative animation configuration
- add `anchorPosition` support to `fitIntoRectangle`
  - new types: `AnchorPosition`, `AnchorPositionX`, `AnchorPositionY`
  - new function: `parseAnchorPosition()` - parses anchor position strings into [y, x] components
  - new function: `calculateAnchorOffset()` - computes view offset based on container/view size difference and anchor position
  - updated `FitIntoRectangleSpecs` type to include optional `anchorPosition` property

## [0.16.0] - 2025-11-24

- add `resize(capacity: number): void` method to `VertexObjectPool`
  - enables dynamic capacity adjustment while preserving existing vertex objects
  - validates input: rejects negative or non-integer capacities
  - updates internal buffer references in existing vertex objects
  - adjusts `usedCount` to not exceed the new capacity
- improve `TextureSprites`and `AnimatedSprites`
  - enhance typscript definitions for better type safety and developer experience
  - add `.dispose()` method to free up resources when no longer needed
- enhance `TextureStore` error handling
  - improve error messages for better debugging and user feedback

## [0.15.0] - 2025-11-21

- improve `TextureStore`
  - load and create _frameBasedAnimations_ from _json_
  - The _textureStore_ now also supports the _atlas_ type when creating a _tileSet_.
  - The `textureStore.get()` method has been renamed to `.on()` and a new implementation of `.get()` (which replaces the old one) has been added. The new `.get()` method behaves exactly like `.on()` but returns a promise once.
  - add `.dispose()` method
  - fix an issue that prevented the _textureFactory_ from being created when the _renderer_ property was set very early on
- clean up _events.js_
  - remove obsolete `StageRenderFrameProps` interface

## [0.14.0] - 2025-11-19

- refactor all 'three' imports: use only 'three/webgpu'
- remove obsolete classes:
  - `CustomChunksShaderMaterial`
  - `ShaderLib`
  - `ShaderTool`

## [0.13.0] - 2025-11-18

> [!CAUTION]
> This version breaks with many things and clearly moves towards the use of WebGL2 and WebGPU!
>
> This follows the three.js library, which currently comes in two variants:
> `import THREE from 'three'` _vs._ `import THREE from 'three/webgpu'`
>
> Starting with version `0.13`, `twopoint5d` is freeing itself from legacy issues and moving completely to the `three/webgpu` side!
>
> The new _node materials_ and the _three shader language_ are exactly what was envisioned when `@spearwolf/twopoint5d` was created.
> Instead of getting lost in custom workarounds that use the old materials and shaders, we have now switched exclusively and consistently to _tsl_.

- only use the `three/webgpu` package as import
- upgrade to three.js r181
- refactor `Display` &rarr; `resize`, `renderFrame` events
  - add types, constants and interfaces for `OnDisplayResize` and `OnDisplayRenderFrame`
  - _MIGRATION NOTE:_ the `frame` event has been renamed to `renderFrame`
  - add new helpers:
    - `display.onResize(callback)`
    - `display.onRenderFrame(callback)`
    - `display.onInit(callback)`
    - `display.onStart(callback)`
    - `display.onPause(callback)`
    - `display.onRestart(callback)`
    - `display.onDispose(callback)`
- the types and constants from `/events.js` are now included in the main module
  - _MIGRATION NOTE:_ the import of `@spearwolf/twopoint5d/events.js` is no longer supported. just use `@spearwolf/twopoint5d` instead.
- _MIGRATION NOTE:_ renamed `DisplayEventArgs` to `DisplayEventProps`
- _MIGRATION NOTE:_ dropped `OnResizeProps` and `OnRenderFrameProps`. the only truth is `DisplayEventProps`
- add new constants and types: `OnDisplayInit`, `OnDisplayStart`, `OntDisplayRestart`, `OnDisplayPause` and `OnDisplayDispose`
- The `VertexObjects` mesh is calling `.update()` in the constructor now
  - To avoid disappointment if the vertex object geometry was not manually updated initially.


## [0.12.0] - 2025-05-10

- refactor `IStage`, `PostProcessingRenderer`, add `Stage2DRenderPass`

&mldr;

## [0.11.0] - 2025-04-26

- remove auto creation of `WebGPURenderer` in `Display` when using `webgpu: true`
  - to avoid confusion with `three`and `three/webgpu` imports when using resolve aliases
  - you can still pass `renderer: new WebGPURenderer()` to the `Display` constructor (no need to pass `webgpu: true` in this case)
- convert last `three/examples/jsm` import to `three/addons`
- deactivate some hook tests in twopoint5d-r3f
  - time to ditch react-three-fiber support
    - the maintainance cost is too high

## [0.9.3] - 2025-03-26

- upgrade to `@spearwolf/signalize@0.20.1`

## [0.9.2] - 2025-03-26

- fix `PostProcessingRenderer` resize issues

## [0.9.1] - 2025-03-25

- fix _renderOrder_ '*' behavior

## [0.9.0] - 2025-03-25

- add _renderOrder_ feature to `StageRenderer` and `PostProcessingRenderer`
- the `IStage` interface have a _name_ property now

## [0.7.0] - 2024-01-09

### Added

- The `Display` class now supports the _optional_ `webgpu: true` parameter
  - If enabled, the new `WebGPURenderer` from `three/gpu` is used
  - The default is still the good old `THREE.WebGLRenderer`


## [0.6.0] - 2024-01-08

### Changed

- Use default dependencies instead of peer dependencies


## [0.5.0] - 2024-01-08

### Changed

- Upgrade dependencies
  - three@0.172.0
  - @spearwolf/eventize@4.0.1
  - @spearwolf/signalize@0.18.1
