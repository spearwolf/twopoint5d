# Pitfalls: the rules a user meets

Each rule with the guide section that holds it. Read the section before arguing with the rule.

## Ownership and `dispose()`

[Resource lifecycle](https://twopoint5d.dev/docs/resource-lifecycle/#1-ownership) — binding, not
advisory:

- `dispose()` releases what the instance built itself, and nothing else. What you hand in — through
  a constructor, a setter, an attach method — stays yours: not disposed, not cleared.
- A take-over counts only where the receiving side says so. The one you meet: a `Display` takes over
  the `WebGPURenderer` its constructor receives, and disposes it. A canvas handed in is not taken
  over and is given back as the display found it.
- What a call builds for you and keeps no reference to is yours: the textures of
  `TextureFactory#create()`, `#load()`, `#loadAsync()`, and of `FrameBasedAnimations#bakeDataTexture()`
  and `FrameTable#bakeDataTexture()`. Dispose them when nothing draws them any more.
- A `TextureStore` owns its textures; a subscriber only borrows them, and `store.dispose()` releases
  them all ([who owns the texture](https://twopoint5d.dev/docs/textures/#who-owns-the-texture)).
- What was borrowed goes back: `createSprite()` ↔ `freeSprite()`.
- `FeatureSprites#dispose()` releases the geometry and the material it built; every texture stays
  yours ([FeatureSprites](https://twopoint5d.dev/docs/sprites/#featuresprites)). After a growth
  (`grow: true`) `geometry` and `spritePool` are new objects — read them from the mesh afresh.
- Tear down the renderer first, then what it used: `stageRenderer.dispose()`, then the stages, a
  bloom builder, the pipeline ([who disposes what](https://twopoint5d.dev/docs/stages/#who-disposes-what)).
- `dispose()` may be called any number of times; the second call does nothing
  ([idempotence](https://twopoint5d.dev/docs/resource-lifecycle/#2-idempotence)).

## Invalid input throws

A value a public call or setter cannot use throws, and the object keeps what it held. The message
starts with its subject — the class (`BitmapFont: …`) or the call (`new Display(): …`) — and says
what is wrong: read it, it names the fix more often than not. Examples in the guides:
[the refusals of `FeatureSprites`](https://twopoint5d.dev/docs/sprites/#featuresprites),
[a `TileSet` refused with a `RangeError`](https://twopoint5d.dev/docs/textures/#the-catalog).

The exception are the measures a layout may hand in anew with every frame — the `NaN` of a container
0 pixels wide while the page lays it out. They fall back to the value that leaves them without
effect instead of throwing: `Display#pixelZoom`, `#maxPixelRatio`, `#maxPixels`,
`#resolutionScale`, `#maxDeltaTime`, `Chronometer#maxDeltaTime`, the options `maxPixelRatio` and
`maxPixels` of `new Display()`, `pixelZoom`, `minPixelZoom` and `maxPixelZoom` of
`fitIntoRectangle()` and of the fit of a projection, and the `pixelRatio` that comes with a size — of
`fitIntoRectangle()`, of `updateViewRect()` of a projection, of `resize()` of a `Stage2D`, a
`StageRenderer` and a `StageDirector`, and of `Canvas2DStage#setContainerSize()` —, which falls back
to `1`
([picking the zoom](https://twopoint5d.dev/docs/display/#how-large-picking-the-zoom),
[fitting the view](https://twopoint5d.dev/docs/stages/#fitting-the-view)).

A `TextureStore` reports the problems of single items as an `error` event and builds the rest;
`TextureStore.loadAsync(url)`, the static form, rejects on every one but a tile set item without an
`imageUrl`, the placeholder it builds all the same
([loading a catalog](https://twopoint5d.dev/docs/textures/#loading-a-catalog)).

## `three` is a peer on a tilde range

`three`, `@spearwolf/eventize` and `@spearwolf/signalize` are peer dependencies; the application
installs them. The library follows the 0.x minors of three.js one at a time, so `three` has to lie in
the peer range of the installed release — `npm view @spearwolf/twopoint5d peerDependencies` prints
it; a `three` outside it is a peer conflict, so bump `three` only within the range the installed
release names. A TypeScript project adds `@types/three` from the same range
([usage](https://github.com/spearwolf/twopoint5d#usage)).

## The renderer comes from `three/webgpu`

Import three.js from `three/webgpu` and its shader nodes from `three/tsl`, as every code block of
the guides does ([a first stage](https://twopoint5d.dev/docs/stages/#a-first-stage)). The library
draws through the `WebGPURenderer`, which falls back to WebGL 2 where the browser has no WebGPU;
nothing in it draws through the classic `WebGLRenderer`. `forceWebGL` on the display gives WebGL 2
through the `WebGPURenderer` ([the display](https://twopoint5d.dev/atlas/display/display/)). WebGPU
needs a secure context: a page over plain `http://` from a host other than `localhost` runs under
WebGL 2
([trying it on a phone](https://twopoint5d.dev/docs/display/#trying-it-on-a-phone)).

## GPU contexts are limited per page

A browser grants a page only so many live GPU contexts, and a page with many live canvases loses
some of them. Each `Display` holds one renderer and its context: build one per canvas you really
draw, and `dispose()` a display whose canvas leaves the page. Each display takes a renderer of its
own: the constructor refuses one a display holds or has released. Under WebGL a canvas has one context
for good — the release leaves it lost but restorable, and only a new `Display` on that canvas brings
it back; a `WebGPURenderer` or `getContext('webgl2')` of your own on it, without a display around it,
gets the lost context
([the canvas after `dispose()`](https://twopoint5d.dev/docs/display/#the-canvas-after-dispose)).

## Pixel art: `maxPixelZoom` and pixel snapping

[What keeps pixel art crisp](https://twopoint5d.dev/docs/display/#what-keeps-pixel-art-crisp):

- A whole number of pixels per pixel of the art: a display `pixelZoom` rounds to whole device pixels
  by itself; a projection zoom needs `pixelSnap: true`.
- Sprites and the camera on whole units, or on multiples of `1 / zoom` units under `pixelSnap`.
- `nearest` filtering for every texture of the art — the texture class `nearest`, and
  `filter: 'nearest'` beside the `files` of a `StageArt` —; `antialias` stays off.
- Under `pixelSnap`, a buffer that reaches the screen one to one: no `maxPixelRatio` below the
  `devicePixelRatio` (`maxPixelRatio: 0` on a screen above a ratio of 2), no `resolutionScale`
  below `1`, no `adaptiveResolution` — every step of its scale would change the zoom mid-game.
- `minPixelZoom` and `maxPixelZoom` bound the zoom of `contain` and `cover` in CSS pixels per unit:
  `{fit: 'contain', width: 800, height: 600, maxPixelZoom: 1}` never draws a unit larger than a CSS
  pixel and shows more of the world on a large canvas instead. Under `pixelSnap` they hold the zoom
  before it is rounded, so the rounded zoom may lie beyond one of them by less than a buffer pixel.

Which setup: [a display zoom or `pixelSnap`?](https://twopoint5d.dev/docs/display/#a-display-zoom-or-pixelsnap)

## A feature in the atlas may not be in the installed version

`CAPABILITIES.md` marks a feature *unreleased* when it is in `main` but in no published version yet,
and the catalog entry says `since: unreleased`. The site — `twopoint5d.dev/atlas` and `/docs` — may
describe such features. Before using an API from the site, check the installed package: the version
at the top of `node_modules/@spearwolf/twopoint5d/CAPABILITIES.md`, and the entry under
`node_modules/@spearwolf/twopoint5d/catalog/`. What neither the installed catalog nor the installed
guides name, assume the installed version lacks — check its exports before calling it.

## Rendering pitfalls

- **Nothing on screen.** A `FeatureSprites` draws none of its sprites before its first `update()`;
  call it once per frame. A value that is static — anything but position, rotation, shear, `fade`,
  `flash` and `segmentEnd` — changed after its first upload goes up only once marked:
  `spritePool.touchVO(sprite, 'quadSize')` for one sprite, `geometry.touch('quadSize')` for all
  ([uploads](https://twopoint5d.dev/docs/sprites/#uploads-static-and-dynamic-attributes)).
- **The ground of an open world is missing, and the console names a failed render pipeline.** Its material
  reads more than the 16 textures WebGPU takes in a stage: levels and layers of the `Terrain`, three of a
  `GroundShadowMap`, tracks, wind, turf, caustics and textures of its own. Put four values into one layer
  instead of two layers ([what a terrain costs](https://twopoint5d.dev/docs/open-world/#what-a-terrain-costs-and-who-disposes-what)).
- **Trails behind everything that moves.** A `StageRenderer` clears nothing by default: name a colour
  with `setClearColor()`, or `setClearColor(null, 0)` for a canvas over the page
  ([clearing](https://twopoint5d.dev/docs/stages/#clearing)).
- **The canvas keeps its size when the window changes.** `resize-to="window"` on the canvas makes the
  window the size source ([the display](https://twopoint5d.dev/atlas/display/display/)).
- **A full pool.** `createSprite()` answers `undefined` once the pool is full and says so once on the
  console; give it the capacity it needs, or `grow: true`
  ([FeatureSprites](https://twopoint5d.dev/docs/sprites/#featuresprites)).
- **A stage without a camera.** A `Stage2D` draws nothing before its first `resize()` with an area; a
  `StageRenderer` hosted by a running `Display` takes care of that
  ([when the stage draws nothing](https://twopoint5d.dev/docs/stages/#when-the-stage-draws-nothing)).
- **The camera jumps back.** The projection places the camera on every resize: move it in
  `OnStageUpdateFrame`, or through a `CameraRig` where the stage has one
  ([a camera that follows](https://twopoint5d.dev/docs/stages/#a-camera-that-follows)).
- **Specs written, nothing happens.** A write to the specs of a projection needs
  `stage.needsUpdate = true` ([changing the fit](https://twopoint5d.dev/docs/stages/#changing-the-fit-while-it-runs)).
- **Two frame loops.** A renderer with a host that you also call `renderTo()` on draws every frame
  twice ([stage pitfalls](https://twopoint5d.dev/docs/stages/#pitfalls)).
- **A HUD lost behind the world.** The stages of a renderer share one depth buffer; a `ClearStage`
  between them clears it ([clearing](https://twopoint5d.dev/docs/stages/#layers)).
- **Colours too bright, frames read from the wrong place.** A colour map needs `srgb`; a texture
  for sprites or an atlas leaves `flipy` out — with `flipY = true` every frame of an atlas is read
  from the wrong place, and nothing reports it
  ([texture classes](https://twopoint5d.dev/docs/textures/#texture-classes)).
- **Impostors that vanish or shrink.** `uniforms` beside `...sheet.options` takes the place of the ones
  that describe the sheet, and nothing reports it: set the sun with `setUniform()` or `bindUniform()`
  once the sprites are built
  ([impostors](https://twopoint5d.dev/docs/sprites/#impostors-a-3d-object-as-a-sprite)).
- **A field with holes at the edge of the view.** The `extent` of a `SpriteField` is smaller than its
  sprites reach out of their foot, so three.js culls a chunk that still shows. It has to cover the largest
  sprite, its sway and what a pass draws of it, the length of a shadow
  ([sprite fields](https://twopoint5d.dev/docs/sprites/#fields-standing-sprites-in-chunks-spritefield)).
- **A relief turned inside out on GPU instances.** The `GLTFLoader` of three r188 flips `normalScale.y`
  twice on the meshes of `EXT_mesh_gpu_instancing` that carry no tangents: write
  `material.normalScale.y *= -1` once per material after the load, before `plantFrom()` bakes it
  ([a wood out of Blender](https://twopoint5d.dev/docs/sprites/#a-wood-out-of-blender-plantfrom)).
- **A new effect object per transition.** Each builds a shader on its first use; make the effects
  once and reuse them ([stage pitfalls](https://twopoint5d.dev/docs/stages/#pitfalls)).
