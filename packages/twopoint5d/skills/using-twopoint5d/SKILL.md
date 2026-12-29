---
name: using-twopoint5d
description: Write, review or plan code that uses `@spearwolf/twopoint5d`, the 2.5D feature set for three.js. In a project that depends on it, use this skill before the first line of any canvas, WebGL, game, sprite, animation or visual-effect code — even when the request names neither three.js nor the library. Also when a file imports `@spearwolf/twopoint5d`; when the user wants sprites, billboards, a tile map, bitmap-font text, pixel art, a painted parallax scene, a forest, a city, a meadow, an open world with hills, water, wind or tracks, stage transitions or masks, or anything 2.5D in a three.js project; and when the user says "I have this asset pack" — a sprite sheet, an Aseprite or TexturePacker export, layered art, a BMFont, eight-direction renders, a .glb. Before hand-rolling a resize loop, an instanced sprite shader, a sheet or font parser, a fixed timestep, picking, fades, masks or bloom, check what the library already ships. Recipes per kind of game, the asset formats and the pitfalls load on demand.
---

# Using @spearwolf/twopoint5d

A feature set for an existing three.js project, not a wrapper around it. It adds sprites
(instanced quads, one draw call per mesh, assembled from features), stages with projections, texture
catalogs and atlas readers, tile maps, bitmap text and painted layers; three.js stays in view, and
meshes of your own sit in the same `Scene`. It renders through the `WebGPURenderer` of
`three/webgpu`, with WebGL 2 as the fallback; a `WebGLRenderer` is not supported. ESM only.

```sh
npm install @spearwolf/twopoint5d three@0.188 @spearwolf/eventize @spearwolf/signalize
```

Peers: `three` on a tilde range (one 0.x minor at a time), `@spearwolf/eventize`,
`@spearwolf/signalize`; `@types/three` is the optional peer of a TypeScript project.
`npm view @spearwolf/twopoint5d peerDependencies` prints the ranges.

## Where the depth lives

Read in this order and stop once the question is answered:

1. `node_modules/@spearwolf/twopoint5d/CAPABILITIES.md` — **read it first.** Every feature in one
   line by topic, with its catalog file and exports; below that by "I have …" (art) and "I build …".
2. `node_modules/@spearwolf/twopoint5d/catalog/<topic>/<id>.md` — one entry per feature: Good for,
   Not for (with the entry to use instead), Saves you from, and what it combines with.
3. `node_modules/@spearwolf/twopoint5d/docs/<guide>.md` — the guides: `display`, `stages`,
   `sprites`, `textures`, `text`, `map2d`, `stage-art`, `open-world`, `resource-lifecycle`. They are long:
   `grep -n '^#'` the file, then read the one section.
4. Online, the same texts: `https://twopoint5d.dev/atlas/<topic>/<id>/` and
   `https://twopoint5d.dev/docs/<guide>/`. The site may show features newer than the installed
   version — see "A feature in the atlas may not be in the installed version" in
   [references/pitfalls.md](references/pitfalls.md).

## Before you write this yourself, check …

| you are about to write … | check |
| --- | --- |
| a `ResizeObserver` on the device-pixel box, a bound on `devicePixelRatio`, a `requestAnimationFrame` loop with a frame cap and a pause on `visibilitychange` | [The display — canvas, size and frame loop](https://twopoint5d.dev/atlas/display/display/) |
| a fullscreen button: `requestFullscreen()` and `exitFullscreen()`, its label kept in step on `fullscreenchange`, an orientation lock on a phone | [Fullscreen](https://twopoint5d.dev/atlas/display/fullscreen/) |
| a pixel-perfect zoom: a frustum worked out from the canvas for a `contain`/`cover` fit, the zoom clamped and rounded to whole buffer pixels | [Orthographic and parallax projections](https://twopoint5d.dev/atlas/stages/projections/); the bare arithmetic: [The fit of a rectangle](https://twopoint5d.dev/atlas/stages/fit-into-rectangle/) |
| a fixed art size centred in the window: the largest whole zoom of a 320 × 180 scene, a canvas sized and placed by hand to that multiple | [Orthographic and parallax projections](https://twopoint5d.dev/atlas/stages/projections/) — `fit: 'contain'` with the art's `width` and `height` and `pixelSnap: true` on a canvas that fills the window: a whole zoom, the art centred, the scene beyond it or the clear colour around it; bars or a frame of HTML over the rest: [The fit of a rectangle](https://twopoint5d.dev/atlas/stages/fit-into-rectangle/) |
| the size of a `contain` or `cover` view worked out again by hand — to lay HTML over it, or to turn a pointer position into scene units | the stage's `width` and `height`, or `projection.getViewRect()`: [From the pointer to the plane](https://twopoint5d.dev/docs/stages/#from-the-pointer-to-the-plane) |
| an instanced quad shader: an `InstancedBufferGeometry`, a pool of sprite handles, a vertex layout merged by hand, a setter per value | [FeatureSprites](https://twopoint5d.dev/atlas/sprites/feature-sprites/), [Sprite kinds](https://twopoint5d.dev/atlas/sprites/sprite-kinds/) |
| a sprite-sheet cutter: rows, columns, margin, spacing, padding, tile ids | [Tile sets](https://twopoint5d.dev/atlas/textures/tile-sets/) |
| an Aseprite json parser: tags into animations with direction, ping-pong, Repeat and per-frame durations, slices | [Aseprite sheets](https://twopoint5d.dev/atlas/textures/aseprite-sheets/) |
| a TexturePacker or free-tex-packer json parser: rotated frames, trim margins | [TexturePacker and free-tex-packer atlases](https://twopoint5d.dev/atlas/textures/texturepacker-atlas/) |
| a plane of your own that shows one frame of an atlas: the frame's `s`, `t`, `u`, `v` written into the uvs of a `PlaneGeometry` — signs, posters, decals | a flat sprite with `AtlasFrame`: [Flat sprites and billboards](https://twopoint5d.dev/atlas/sprites/flat-sprites-and-billboards/), [Frames out of an atlas](https://twopoint5d.dev/atlas/sprite-features/atlas-frame/); a frame repeated across a mesh of your own: [Atlas frames on meshes](https://twopoint5d.dev/atlas/textures/atlas-frames-on-meshes/) |
| `wrapS`, `wrapT`, filters or the colour space set by hand on a texture — a loaded image, a canvas drawn at run time, or the `colorMap` of a `StageArt` out of layer files | [Texture classes](https://twopoint5d.dev/atlas/textures/texture-classes/) — `repeat`, `nearest`, `srgb` named at the `TextureFactory`, whose `create()` takes a canvas as well as an image, or in the store's catalog; the layer files of a [`StageArt`](https://twopoint5d.dev/atlas/stage-art/stage-art/), packed into an atlas of the art's own, take no texture class: `filter: 'nearest'` beside `files` |
| a canvas and a `CanvasTexture` per label or button, redrawn with `needsUpdate` | one [atlas built at run time](https://twopoint5d.dev/atlas/textures/dynamic-atlas/) for every label, redrawn in place — the recipe "Menus and screens" in [references/recipes.md](references/recipes.md) |
| a frame-animation shader: a data texture of frames, the frame picked per playback on the GPU | [Frame-based animations played on the GPU](https://twopoint5d.dev/atlas/animation/frame-based-animations/) |
| a BMFont parser, and pen, kerning, line breaks and alignment glyph by glyph | [Bitmap fonts](https://twopoint5d.dev/atlas/text/bitmap-fonts/), [Bitmap text](https://twopoint5d.dev/atlas/text/bitmap-text/) |
| a chunked endless map: the cells the camera frustum reaches, tile sprites handed from leaving cells to entering ones; or a level of fixed size laid out as one sprite per tile | [Tile maps](https://twopoint5d.dev/atlas/tile-maps/tile-map/) — of any size; a side view turns the `Map2D` by `rotation.x = Math.PI / 2` |
| backdrop layers each scrolled by a factor of the camera's position — `0.2` behind, `0.5` nearer — with an overscan so their edges stay out of sight | layers at depths under a `ParallaxProjection`, which scrolls them by their depth alone: [projections](https://twopoint5d.dev/atlas/stages/projections/); a painted scene as such layers: [Stage art](https://twopoint5d.dev/atlas/stage-art/stage-art/). Not for pixel art: `pixelSnap` holds only the projection plane to whole pixels, so there the factor per layer, moved by whole pixels on the plane, is the way |
| parallax layers: a field of view derived from the distance so the plane keeps its size; a painted scene's layers placed by pixel and scaled per depth so the camera sees them as painted | [Stage art](https://twopoint5d.dev/atlas/stage-art/stage-art/), [projections](https://twopoint5d.dev/atlas/stages/projections/) |
| scene fades: a shader that blends two render targets, a progress eased per frame, a promise for the end | [Stage transitions](https://twopoint5d.dev/atlas/director/stage-transitions/) |
| a delta time of your own: `performance.now()` minus the last frame's, a cap of your own on it | `deltaTime` and `now` of the frame event — `on(stage, OnStageUpdateFrame, ({deltaTime}) => …)`, seconds, the pauses of the display left out, cut at `display.maxDeltaTime`: [The display](https://twopoint5d.dev/atlas/display/display/) |
| a character by hand: a frame picked by a timer and `setFrame()` every frame, a y offset to stand it on its feet, a negative width to face left, a size of `0` to hide it | a kind of your own with [Animated frames](https://twopoint5d.dev/atlas/sprite-features/animated-frames/), [Anchor](https://twopoint5d.dev/atlas/sprite-features/anchor/), [Flip](https://twopoint5d.dev/atlas/sprite-features/flip/) and [Visible](https://twopoint5d.dev/atlas/sprite-features/visibility/) — the recipe "Platformer or top-down game" in [references/recipes.md](references/recipes.md) |
| a fixed timestep: the accumulator, an `alpha` to interpolate, a cap against the spiral of death | [Fixed-timestep simulation loop](https://twopoint5d.dev/atlas/display/fixed-timestep-loop/) |
| a pausable clock: pauses subtracted from `performance.now()`, a delta capped after a breakpoint | [A pausable clock](https://twopoint5d.dev/atlas/display/clock/) |
| draw-only-on-change: a dirty flag, per-animation "did it move", one more frame for the end pose | [Drawing on demand](https://twopoint5d.dev/atlas/display/drawing-on-demand/) |
| picking: a pick pass writing an id per sprite into a 1 × 1 target and reading it back — a raycaster cannot hit shader-placed sprites | [Picking](https://twopoint5d.dev/atlas/sprites/sprite-picking/) |
| hotspots: a raycaster against hit boxes, a distance check of your own so a tap beside a small thing hits, a raycast per candidate against the walls, screen positions for DOM markers | [Pick targets](https://twopoint5d.dev/atlas/stages/pick-targets/) — a `PickRegistry`: ray, then a 44 px tolerance to the nearest visible anchor, `project()` for markers, `focusOrder()` for the keys, `pick(director, …)` on the top layer |
| a particle list: objects pushed and spliced per frame, a rate by a timer, a fade and a growth over the life, a sort back to front | [Particles](https://twopoint5d.dev/atlas/sprites/particles/) — a `ParticleEmitter` from a plain-data def: puffs, bursts on a click or a change of state, drops that splash, `share` for reduced motion |
| a forest, a field of rocks, a crowd of statues out of one 3D object: crossed planes with a picture of it, a card per copy that looks wrong from above, an octahedral impostor with an atlas and a blend shader of your own | [Impostors](https://twopoint5d.dev/atlas/sprites/impostors/) — `bakeImpostor()` draws the object from every side and from above at load time, and an `ImpostorSpriteKind` draws thousands of it in one call, lit per pixel, each cut to its outline; `passes: [ImpostorShadowPass]` throws their shadows as the sun sees them; no ready-made pass mirrors them yet, and `ReflectionPass` refuses them; the copies near the camera as the model itself: [Feature meshes](https://twopoint5d.dev/atlas/sprites/feature-meshes/); both at once, the hand-over between them done by the field: [ImpostorField](https://twopoint5d.dev/atlas/sprites/impostor-field/) |
| an `InstancedMesh` of your own model with an `InstancedBufferAttribute` per effect, a `positionNode` that turns and moves every vertex and its normal by hand, a sway, fade, flash or dissolve written a second time on the model's material | [Feature meshes](https://twopoint5d.dev/atlas/sprites/feature-meshes/) — `defineMeshKind({features})` and `FeatureMeshes` draw the parts of a `.glb` many times, one draw call per part, every copy a handle with the sprite features: `setPosition()`, `yaw`, `scale`, `wave({weight: 'height'})`, `Fade`, `Flash`, `Tint`, `Dissolve`, `Visible` — the recipe "Your own 3D models with the sprite features" in [references/recipes.md](references/recipes.md) |
| near models and far pictures of the same objects — trees, houses, statues, rocks — swapped by hand: an `LOD` per object, `visible` toggled on both forms by a distance; the instance matrices of a `.glb` taken apart; a raycast over thousands of instances | [Impostor fields](https://twopoint5d.dev/atlas/sprites/impostor-field/) — an `ImpostorField` plants each object once as one handle and draws the near ones as the model, the rest as impostors, with the same features; `plantFrom()` takes the GPU instances of a `.glb`, `pick(raycaster.ray)` answers the object under the pointer — the recipe "Standing scenery over a wide ground" in [references/recipes.md](references/recipes.md) |
| a meadow of grass, flowers or bushes: a `Map` of patches keyed by `floor(x / size)` and `floor(z / size)`, a mesh and a bounding sphere per patch so that it is culled | [Sprite fields](https://twopoint5d.dev/atlas/sprites/sprite-field/) — a `SpriteField` cuts the standing sprites of one kind into chunks of the ground, draws those in view and uploads only what was written; `plant(places, init)`, every sprite a handle |
| trees, rocks or grass thrown out by `Math.random()`: `Math.sqrt(Math.random())` over a disc, a least distance tested by hand, a die per tree for its species | [Natural scattering](https://twopoint5d.dev/atlas/sprites/scatter/) — a `Scatter` answers places in groves, thickets and clearings from a seed, an undergrowth that follows its trees by `under`, `avoid` and `around`; a place goes to `plant()` as it is, and a `SpriteField` takes its `scale` and `yaw` in the `init` of that call |
| a mesh per sprite cut to its outline, or an outline traced per frame, to keep the GPU off the empty corners of large sprites — a meadow, a hedge | [Cut to the content](https://twopoint5d.dev/atlas/sprite-features/frame-hull/) — `bakeFrameHulls()` cuts every frame of a frame table to its alpha at load, and `FrameHull` on `gridBase({columns: 1, rows: 8})` beside `TableFrame` draws each sprite as a strip of eight bands around its content, the same picture |
| a ground with hills: a `PlaneGeometry` bent by noise, chunks of terrain recycled around the player, a displacement map plus a second copy of the heights for the feet, a ray cast down to find the ground | [Terrain](https://twopoint5d.dev/atlas/open-world/terrain/) — a `Terrain` takes your `(x, z) => height` and works an endless land out around the viewer within the frame's milliseconds; `terrain.height(x, z)` stands feet, wheels and cameras on the ground that is drawn, `heightNode(xz)` tells the shader the same; `TerrainMesh` draws it with a material of yours, without cracks, and takes a raycast |
| chunks of a world spawned and despawned around the player: a map of the loaded chunks, a queue, a list per chunk of what to remove, colliders that stay behind, a seeded random per chunk so that it comes back as it was — houses, wrecks, street lamps, triggers, spawn points | [Things in an endless world](https://twopoint5d.dev/atlas/open-world/object-squares/) — `new ObjectSquares(({x, z, group, random, onFree}) => …, {budget, seed})` under a `new SquareWindow(squares, {tileSize, view})`, whose `follow(x, z)` moves with the player: one function sets down what stands in a square, `group.add(model)` and `onFree(() => colliders.remove(collider))` beside it, and both are undone behind the player; `random()` answers the same numbers on every visit, `randomOf(col, row)` those of the square next door, for a wire or a fence between the two; positions are those of the world |
| an endless forest or meadow around a moving camera: squares planted and freed by hand, a queue of scatter jobs, a deadline of your own | [Endless fields](https://twopoint5d.dev/atlas/sprites/field-squares/) — a `FieldSquares` under a `SquareWindow` plants the squares around the camera into a `SpriteField` or an `ImpostorField` and frees those behind; a `PlantingBudget` shared by the factories keeps each frame within its milliseconds, work of your own included through `budget.join()`, `growIn` and `replant()` dissolve squares in and out |
| shadows of trees and impostors on the ground: a shadow map of your own, a blob under each tree, a render target of the sun's view read back by hand; on a slope, shadows that lie beside the foot, a flat copy of the forest that only casts, a decal under each pylon and wreck | [Ground shadows](https://twopoint5d.dev/atlas/sprites/ground-shadow-map/) — a `GroundShadowMap` draws the shadows of the `ImpostorField`s you `add()` and the meshes you `addMesh()`. A moving mesh redraws only the maps its old or new shadow can reach, all of them with `frustumCulled` off. A plain ground reads them with `shadeAt()`, a sprite or a model with `groundShade()`. On hills or a roof give the map `heightAt` and read the ground with `shadeAtPoint(positionWorld)` so each shadow starts at its foot. |
| a meadow of single blades: an `InstancedMesh` of blades with a wind shader, patches moved along with the camera, a ring where the grass ends | [Grass field](https://twopoint5d.dev/atlas/open-world/grass-field/) — a `GrassField` grows blades around the camera, thinned out with the distance without a pop, on flat ground or `ground: terrain`; `update(camera)` in every frame after the camera has moved, or nothing is drawn; `growth` and `color` are functions of the place, `wind` and `tracks` go in as they are, `turfNode()` colours the ground so that no rim shows; lengths count in blade heights, `area` alone in units; `quality` serves slower machines; dead lawns, wheat, reeds and glowing plains alike |
| footprints, tyre marks, grass that gives way to a figure: a pool of decals with a timer each, the places of the figures as uniforms read by every blade, a trail render target of your own | [Ground tracks](https://twopoint5d.dev/atlas/open-world/ground-tracks/) — a `GroundTracks` keeps the prints in one map around the viewer: `leave()` as a foot lands, `length` for one unbroken line behind a wheel, `press()` for what stands there now; the ground reads `at(xz)`, grass and models take `bendByTracks(tracks)` |
| water, puddles, a wet street in the rain: a copy of the framebuffer bent in the shader, `reflector()` or a second camera under the ground, `WaterMesh` with normal maps, a `renderOrder` on everything that lies in it, sines of your own under a boat | [Water](https://twopoint5d.dev/atlas/open-world/water/) — `new Water({level, ground: terrain})`: a lake, a sea, a harbour, a flooded street, sludge; clear over its bed, tinted by the depth, foam on the shore, the scene mirrored in it; `update(camera, seconds)` once per frame, `height(x, z)` for what floats, `stir()` for who wades and where a drop falls |
| light or cloud shadow drifting over a scene: a noise texture scrolled by hand, multiplied over the ground and again over the trees | [Light patches](https://twopoint5d.dev/atlas/sprite-features/light-patches/) — `LightPatches` darkens sprites, models and impostors by one drifting pattern, `lightPatchesAt()` the ground by the same, and an impostor reads its patch at the surface it shows, so the hand-over of an `ImpostorField` keeps the patch; the arrangement is the same on every browser and device |
| a wind strength hand-tuned into `waveAmplitude`, `waveSpeed` and the rest per layer, a gust as a sine of your own | [Wind from a breeze to a storm](https://twopoint5d.dev/atlas/sprite-features/wind/) — `windAt()` turns one strength from 0 to 1 into the three uniforms of `wave()`, one `setUniform()` each |
| gusts that run over a field: a noise scrolled along the wind in a shader, the bend of grass, trees and banners written per material, the same noise a second time in JavaScript for a cape, dust or a glider | [Gusts that run over the land](https://twopoint5d.dev/atlas/open-world/gusts/) — one `Wind` for the page: `bendByWind(wind)` bends sprites, models and impostors, `gustNode()` feeds a shader of yours and `gustAt(x, z)` your own code with the same gust, `wind.drift` moves mist and clouds along with them; `strength` changes at any time without a jump |
| a broken-render or hologram glitch: an RGB-split shader, rows slipped sideways, blocks dropped by hand | [Glitch](https://twopoint5d.dev/atlas/sprite-features/glitch/) — a `Glitch` feature breaks a sprite, a model or an impostor up in bands with colour fringes, `glitch` 1 gone, 0 whole |
| a palette swap: a sheet per colour variant, or a palette-lookup shader with colour cycling | [Palette swap and colour cycling](https://twopoint5d.dev/atlas/sprite-features/palette-swap/) |
| nine-slice UI: nine sprites per panel kept in step, borders that keep their size | [Nine-slice panels](https://twopoint5d.dev/atlas/sprite-features/nine-slice/) |
| camera moves: tweens of position, quaternion and field of view, a damped follow, a dolly zoom | [The camera rig](https://twopoint5d.dev/atlas/camera/camera-rig/) |
| masks: a render target per mask and a graph multiplying a layer by its coverage — fog of war, portals | [Stage masks](https://twopoint5d.dev/atlas/masks-and-post-process/stage-masks/) |
| bloom: the pass nodes added up, `bloom()` over them, the old bloom node released on every rebuild | [Bloom](https://twopoint5d.dev/atlas/masks-and-post-process/bloom/) |

Not in the table: look it up in `CAPABILITIES.md` before writing it.

## The combinations every game meets

- `Display` drives the canvas, owns the `WebGPURenderer` it creates (or takes over the one handed in) and runs the frame loop — pixel ratio, pixel-art zoom, fullscreen.
- `new StageRenderer(display)` hooks into that loop: every resize reaches its stages, every frame updates and draws them.
- `Stage2D` is a `Scene` plus the camera its projection builds: `OrthographicProjection` (flat, UI, tile maps, pixel art) or `ParallaxProjection` (depth, layers, billboards), fitted `fill`, `contain`, `cover` or by `pixelZoom`.
- `TextureStore` reads one json catalog of images, tile sets and atlases and hands out textures, atlases, tile sets and animations by id through `getAsync()`.
- `FeatureSprites` of a preset kind — `TexturedSpriteKind`, `AnimatedSpriteKind` — or of a kind of your own from `defineSprite({base, features})`. Features add palette swap, nine-slice, billboards, tint, animation; `passes` on the mesh draw shadows and reflections; a `SpritePicker` finds the sprite under the pointer.
- `FeatureMeshes` of a kind from `defineMeshKind({features})` draws your models as `FeatureSprites` draws your pictures — with the same features.
- `ImpostorField` and `SpriteField` hold the standing scenery of a wide ground — your models near and their impostors far, your pictures in chunks —, a `Scatter` answers where it stands, and `FieldSquares` under a `SquareWindow` plants it around a camera that travels without an end; `ObjectSquares` sets down the houses, colliders and triggers between them.
- `Terrain` is the ground of an open world with hills: one height function for the land, for what a `Scatter` plants on it and for whoever walks over it.
- `Water`, `GroundShadowMap`, `Wind`, `GroundTracks` and `GrassField` go on top of it, or on a street, or on a roof: each alone or all together, one call per frame each, in the order of the recipe "Open world" — a block called before what it reads lags a frame behind.
- Over several stages: `StageDirector` for transitions and masks — with `drawing: 'on-demand'` it draws only the frames that change —, `CameraRig` for camera moves.

The order of set-up per kind of game, with code: [references/recipes.md](references/recipes.md).

## Five pitfalls

1. three.js comes from `three/webgpu` (shader nodes from `three/tsl`); `forceWebGL` on the display gives WebGL 2 through the same renderer.
2. A `FeatureSprites` draws nothing before its first `update()` — call it once per frame; a static value changed later needs `spritePool.touchVO(sprite, name)`.
3. What you hand in stays yours: `dispose()` releases only what an object built; textures from `TextureFactory` and `bakeDataTexture()` are yours to dispose.
4. Invalid input throws, its message starting with the class or call; only the layout measures of `Display` and of the fit fall back.
5. Pixel art takes `nearest` textures and a display `pixelZoom` or `pixelSnap: true`; `pixelSnap` does not go with `adaptiveResolution`.

The rules behind them, and more: [references/pitfalls.md](references/pitfalls.md).

## A first sprite on a stage

```ts check
import {on} from '@spearwolf/eventize';
import {
  Display,
  FeatureSprites,
  OnStageUpdateFrame,
  OrthographicProjection,
  Stage2D,
  StageRenderer,
  TextureFactory,
  TexturedSpriteKind,
} from '@spearwolf/twopoint5d';
import {Color} from 'three/webgpu';

// the display owns the renderer and drives the frame loop; <canvas id="canvas" resize-to="window">
// fills the window and follows it
const display = new Display(document.getElementById('canvas')!);

// at least 800 × 600 units around the origin of the xy plane, y up
const stage = new Stage2D(new OrthographicProjection('xy|bottom-left', {fit: 'contain', width: 800, height: 600}));
// it clears nothing unless told: without the colour every frame piles up on the last one
new StageRenderer(display).setClearColor(new Color('#101018')).add(stage);

display.onInit(async ({renderer}) => {
  // a colour map names srgb; without it the colours come out too bright
  const colorMap = await new TextureFactory(renderer, ['nearest', 'srgb']).loadAsync('sprite.png');
  const sprites = new FeatureSprites(TexturedSpriteKind, {capacity: 100, textures: {colorMap}, transparent: true});
  stage.scene.add(sprites);

  const sprite = sprites.createSprite(); // undefined once the pool is full
  sprite?.setSize(256, 256);
  sprite?.setTexCoords(0, 0, 1, 1); // s, t, u, v: the whole image

  // once per frame, before the draw: deltaTime in seconds, the display's pauses left out
  on(stage, OnStageUpdateFrame, ({deltaTime}) => {
    if (sprite) sprite.rotation += deltaTime; // one turn in 2π seconds, at any frame rate
    sprites.update(); // uploads what the sprites wrote
  });
});

await display.start();
```

## Reference files

| file | read it when |
| --- | --- |
| [references/recipes.md](references/recipes.md) | the user builds a map, an open world to walk, drive or fly over, a scroller, a platformer or top-down game, menus and screens, a strategy game, a shooter, an adventure, a demo effect or a website visual, or fills a wide ground with standing scenery — a forest, a city, ruins, a meadow —, or draws many copies of 3D models of their own — the entries to combine, in order, with code |
| [references/assets.md](references/assets.md) | the user has art — which loader reads it, which features take it, what to ask about it |
| [references/pitfalls.md](references/pitfalls.md) | something renders nothing, throws, leaks or blurs, or before reviewing code |

## Judgement

Prefer the user's conventions. The library leaves three.js visible: a mesh of your own next to the
sprites is fine, a `WebGLRenderer` app is not a fit. Where an entry's "Not for" names another entry,
follow it. Where the catalog has nothing, say so and write the code — but look first.
