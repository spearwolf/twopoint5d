# Proposal: terrain — a ground with hills, endless, read alike by the shader and the page

Status: **implemented** — `Terrain` and `TerrainMesh` in `src/terrain/`, documented in the
guide `open-world.md`, "A ground with hills: `Terrain` and `TerrainMesh`", and held by the specs beside the
sources and by `terrain.test.js` of `packages/twopoint5d-testing`. The lookbook demo `shieldmaiden-ride`, whose
hand-built ground was the working model, stands on it: `land.ts` holds its levels and layers, `Ground.ts` its material.

Where the build left the first draft:

- **`heightAt` hears the distance between two samples** of the level that asks, as a third argument (§3). Terraces finer
  than a coarse cell came out as teeth, and a page could only raise the number of samples and triangles against it. Only a
  level says it: the readers that take the page's function by itself ask for the land in full.
- **A tile lies on the tape with the samples of both its ends and a gutter** (§2.2), not half a texel off its
  border. A tile is read without its neighbours, so land from the other end of the window never bleeds in, and a
  vertex of the mesh lies on a sample.
- **The shader reads the heights texel by texel and mixes them itself** (§2.2, §4), along the two triangles of a
  cell. The sampler of some browsers filters half floats in half precision, which left a height of 2000 half a
  unit off; and now `height()`, `heightNode()`, the mesh and the raycast follow one surface. Normals and layers
  go through the sampler.
- **The mask holds the corners of the tiles** and not the tiles (§2.3): 1 where all four tiles around a corner
  are held. Read between the corners it falls to 0 exactly at the border of every tile that is not, so one
  lookup blends the rim of a level and the surroundings of an unfinished tile alike.
- **The coarse levels are worked out first** (§4), not the fine ones: they cost a tenth, and no fine tile ever
  lies over a coarse one that is missing.
- **A layer lies on every level** (§2.4, §3) and has no `level`: one material paints near and far.
- **Tile sizes nest** (§5): a level's `tileSize` is a whole multiple of the finer one's, and `texels` are a
  multiple of 4. A coarse tile leaves out the cells a finer level holds by an index of its own, without a discard
  in the material (§2.5).
- **A skirt hangs down to the lowest ground of its tile** (§2.5), so no height function is too steep for it.
- **The meshes of the tiles are used again** (§4): a material that lives on keeps the state of each mesh it drew.
- **Heights end at ±32 768** (§5), beyond which the two half floats of a height lose whole units.
- **A tile that comes grows** (§2.3): the corners of the mask rise over a second, so the land around them stands
  after half of it, in the shader and in `height()`, which read the same bytes. A tile that goes, goes at once.
- **`spacing` is told by the samples of a level, not by what is drawn of them.** Beyond `fineWithin` every fourth is drawn, so
  a function that keeps its steps up to a sample every unit needs a `fineWithin` over the whole window of that level (§3).
- **The two grids of a level morph** (§2.5): from 0.6 of `fineWithin` on, the vertices a far tile leaves out sink onto
  the triangles of the others, by their distance to the eye handed to `TerrainMesh#update()` — a uniform, since the
  camera of a shadow pass is the sun. Only the vertices in that ring read the four samples it takes. On ridged land
  the worst frame of a flight changes 41 pixels instead of 1 386.
- **`onTile` may be set late** (§3): it is told of every tile held.
- **The windows lag** (§4) by up to a quarter of a finest tile behind the point of `follow()`, so that pacing over a
  border works nothing out anew.
- **`terrain.budget`** is public, as that of `FieldSquares`: the page calls the `update()` of one it did not make.
- **`isDisposed`** is public on every block of an open world, and an argument that is refused before `dispose()` is refused
  after it as well, as `resource-lifecycle.md` asks. `disposed-blocks.spec.ts` holds it for all of them.

## 1. Goal

The library keeps standing things on an endless ground — `Map2D`, `FieldSquares`, `Scatter` —, but the
ground itself is the plane y = 0. A page that wants hills builds everything between its height function and
the picture by hand: `shieldmaiden-ride` spent some 500 lines on it, and the hard part is not the drawing.
It is that hooves, camera, grass, water and ground have to agree on one height, in the shader and on the CPU,
while the land is worked out piece by piece around the rider.

`Terrain` takes a function `(x, z) => height` and answers that height everywhere it is needed; `TerrainMesh`
draws the ground from it.

What a reader should take away in one line, and what the catalog entry leads with: *`Terrain` turns a height
function into an endless ground of hills and valleys, and tells the shader and your code the same height at
every place.*

The measures of the goal:

- a page with a height function and a material shows an endless hilly ground in under 30 lines;
- `height(x, z)` on the CPU and `heightNode(xz)` in the shader differ by less than 2 cm wherever the finest level
  holds the place, heights up to ±2000 m included;
- a ride across the land never works past the milliseconds of its budget by more than one row of a tile;
- the way back shows the same land;
- `shieldmaiden-ride` stands on it and looks as it did on its own ground.

This lifts a limit the library states today: "the ground of the library is flat" (`natural-scatter.md` §10) and
"the ground is the plane y = 0" (`scenery-effects.md` §2). `Scatter` needs no change: its `heightAt` option
takes the same function. The shadows of `GroundShadowMap` do, in
[`shadows-on-hills.md`](shadows-on-hills.md).

## 2. Concepts

### 2.1 Who knows a height

No height is stored as a map of the world. The page's **height function** is the only source: a pure function
of the place, so the land has no end and a place looks the same on every visit. Noise is one way to write it; a
function that samples a painted picture is another.

`Map2D` knows nothing of heights. It says which squares lie around the viewer; the terrain works each one out
from the function when the map hands it in.

### 2.2 The tape

The heights around the viewer lie in one texture that is written round and round, as a tape: the place
`(x, z)` lies at its coordinates modulo the side of the texture. A square that comes into view is written over
the one that lay there a window ago. Nothing is ever moved, and `RepeatWrapping` makes the lookup a division.

The CPU keeps the same heights in a `Float32Array` laid out alike, so `height()` interpolates between the
same texels the shader does, on the same triangle of a cell.

A tile of `texels` cells takes `texels + 3` texels a side: a sample at both its ends, which its neighbour holds
as well, and a gutter around them. It is read without its neighbours, since what lies beside it on the tape may
be land from the other end of the window.

Four channels, half float: the whole part of the height as a multiple of 16, the remainder, and the x and z of
the normal. One half float holds a height of 30 m to 1.6 cm, but one of 600 m only to 50 cm; two of them hold
both, the remainder within ±8 and so to 4 mm. The shader loads the texels and mixes them in full precision: a
sampler may filter half floats in half precision.

A tape needs room for every square in view, those its rim cuts included. The terrain works the
window out of its view, so that no page has to keep the two apart by hand, and therefore owns its `Map2D` (§3).

### 2.3 Levels

One tape as fine as the ground at one's feet does not reach the horizon. A terrain has one or more **levels**,
each a tape with a tile size, a view and a resolution of its own, from fine to coarse: 80 m tiles over 1120 m
with a texel every 1.25 m, then 320 m tiles over 3300 m with one every 16 m. Every level reads the same height
function.

Which tiles of a level are worked out is held in a small mask texture, one texel for each corner of the tiles: 1
where the four tiles around it are held. Read between the corners it falls to 0 exactly at the border of every
tile that is not, and a reader blends by it into the next coarser level, over half a tile. So a tile that is
still being worked out shows the coarse land and never the land that lay on the tape before. The coarsest level
has none beneath it: there `heightNode()` answers what lay on the tape, `heldNode()` is 0, and `height()` asks the
function.

Were the far country geometry of its own, no shader could read its heights, and the water would have to guess the
depth of every lake out there. With levels the far heights are read as the near ones are.

### 2.4 Layers

A page keeps more than heights by place: where the path runs, how dry the grass is. A **layer** is a tape of
four bytes beside the heights, filled by a function of the page, read by name. It lies on every level and
blends as the heights do.

### 2.5 The mesh

`TerrainMesh` draws each tile as a flat grid that takes its heights from the tape in the vertex stage; all
tiles of a level share two grids, a fine and a coarse one. The rim of a grid hangs down as a **skirt**, which
closes the cracks between a fine and a coarse neighbour without stitching their edges. It reaches down to the
lowest ground of the tile.

A coarser level leaves out the places a finer one holds: a tile partly covered draws an index of its own
without those cells, with a skirt around the hole. A cell that reaches into a tile not held stays, and lies
where the fine land blends into it.

## 3. API

The guide states the API in full.

```ts
const heightAt = (x: number, z: number) => 30 * noise(x / 300, z / 300);

const budget = new PlantingBudget(3);
const terrain = new Terrain({
  heightAt,
  budget, // shared with the FieldSquares of the scene; one of its own, of 3 ms, without it
  levels: [
    {tileSize: 80, view: 1120, texels: 64},
    {tileSize: 320, view: 3300, texels: 20},
  ],
  layers: {
    meadow: {texels: 32, fill: (x, z, height, out) => { out[0] = warmthAt(x, z); out[1] = pathAt(x, z); }},
  },
});

const ground = new MeshStandardNodeMaterial();
const meadow = terrain.layerNode('meadow', positionWorld.xz);
ground.colorNode = mix(green, sand, meadow.g);

const mesh = new TerrainMesh(terrain, ground);
scene.add(mesh);

const trees = new Scatter({seed: 7, spacing: [4, 11], heightAt}); // the page's function, see below

// once per frame
terrain.follow(rider.x, rider.z);
budget.update(delta);
terrain.update(renderer);
mesh.update(camera);

rider.y = terrain.height(rider.x, rider.z);
```

- **`new Terrain(options)`**: `heightAt` required, `(x, z, spacing?) => height`, `spacing` the distance between two
  samples of the level that asks. `levels` from fine to coarse, one of 80 m tiles over
  1120 m without it; `view` is the side of the square around the viewer, `texels` those along a tile.
  `layers` lie on every level, with the `texels` of the level or their own.
- **`follow(x, z)`** lays the squares of every level out around a point.
- **`update(renderer)`** uploads the tiles worked out since the last call.
- **`height(x, z)`** answers the height as the shader reads it, from the finest level that holds the place, and
  asks `heightAt` where none does. **`normal(x, z, target)`** likewise.
- **`heightNode(xz)`**, **`normalNode(xz)`**, **`layerNode(name, xz)`** answer TSL nodes, usable in the vertex
  and the fragment stage. **`heldNode(xz)`** is 1 where a level holds the place, falling to 0 over the rim.
- **`settled`**: whether every tile handed in is worked out, for a loading screen.
- **`onTile(box, arrived)`**, a function the page sets, is called with a `Box3` around each tile of every level as
  it arrives and again, with the same box, before it goes. Its `min.y` and `max.y` are the lowest and the highest
  ground of the tile, so the tiles with ground below a lake's level fill the `wet` of a `Water`
  ([`water.md`](water.md) §3).
- **`new TerrainMesh(terrain, material, {fineWithin})`**: a group. It sets `positionNode` and the normal of the
  page's material and leaves the rest to it. `update(camera)` picks the fine and coarse grids.
- **`dispose()`** on both. The mesh frees its grids; the material, the terrain and the budget stay the
  caller's (`resource-lifecycle.md`).

**What takes the function and what takes the terrain.** What is planted once and must answer the same at any
time — `Scatter`, a list of things that stand — takes the page's `heightAt`. What moves over the ground every
frame — a rider, a camera — takes `terrain.height()`, which costs four array reads. The two differ by what the
grid smooths away between its texels; a thing set a few centimetres into the ground hides it.

## 4. How it works

- **Working a tile out.** A tile is a job in steps, as `ScatterJob` is: one step works one row of texels, with
  a rim of one texel for the normals at its border. The terrain joins the budget by its public
  `join()` ([`object-squares.md`](object-squares.md) §3; whichever of the two is built first brings it) and works
  the tile nearest to the point of `follow()` first, coarse levels before fine ones. A
  whole tile of 4 356 heights in one step would be more than a budget of 2.5 ms on a slow machine.
- **Upload.** A finished tile waits as a patch of its own until `update(renderer)` copies it onto the tape with
  `copyTextureToTexture()`, and only then its texel of the mask is set. The budget knows no renderer, so the
  two are apart. The CPU copy is written at the same moment, so the page and the shader change together.
- **The vertex stage.** `positionNode` reads the height at the world position of the vertex, relative to the
  tile, whose object stands at its lowest ground, so that its bounding sphere fits the culling. The
  sphere takes the lowest and highest height of the tile, not a guess.
- **Rays.** The heights of the mesh exist on the GPU alone, so three's `Raycaster` would hit a flat grid.
  `TerrainMesh#raycast()` walks along the ray over `terrain.height()`, in steps of a texel, and halves the last
  step. A click on a hillside answers the place that was seen.

## 5. Module, refusals

A module of its own, `src/terrain/`, re-exported through its `public-api.ts`. It uses `src/map2d/` and the
`PlantingBudget` of `src/fields/`.

Refused, in the words of the library's rules (`AGENTS.md`, "Error and warning messages"):

- `new Terrain()`: a `heightAt` that is no function; no level; a `tileSize` or `view` that is not positive and
  finite; `texels` that are no multiple of 4; levels whose `view` or texel size does not grow or whose
  `tileSize` is no whole multiple of the finer one's; a
  window whose texture would be larger than 8192 texels a side, naming the values that make it so; a layer
  without `fill`;
- a `heightAt` that answers no finite number, or one beyond ±32 768: `Terrain: heightAt must answer a finite number
  from -32768 to 32768, got …`;
- `follow()`, `height()`, `normal()`: coordinates that are not finite;
- `layerNode()`: a name that is no layer, with the names that are;
- `new TerrainMesh()`: a material that is no `NodeMaterial`, or one with a `positionNode` of its own.

## 6. Approaches considered

- **The height as an option of `Map2D`.** The map would then carry a concern none of its other users has, and
  its tile size would tie the ground to the trees. The demo runs three maps beside its terrain, each with a tile size of its own, and
  that is right.
- **`Terrain` as the factory of a `Map2D` the page builds**, as `FieldSquares` is. The tape holds only so many
  tiles, so the view of the page's map would have to fit the terrain's window, a rule nobody sees until the land
  tears. Rejected: the terrain owns its maps.
- **Geometry per tile, worked out on the CPU.** The shader of the grass, of the water and of the
  tracks cannot read it, and those are the reason for the whole thing.
- **A clipmap of rings that travel with the camera.** Fewer draw calls, but every ring reworks a border in
  every frame, and the tiles of a `Map2D` are what the rest of the library is laid out in.

Chosen: tapes in levels, filled by the squares of a `Map2D` (§2.2, §2.3).

## 7. Phases

| phase | what | done when |
| --- | --- | --- |
| **A** — `Terrain`, built | tapes, levels, layers, the budgeted job, `height()`, `normal()`, the nodes; guide section, catalog entry, specs, browser tests | the measures of §1 hold in the specs and tests |
| **B** — `TerrainMesh`, built | the grids, skirts, levels that leave out, `raycast()`; the guide's recipe of a hilly meadow with trees and a walker | a still shows no crack at any border of tiles and levels, seen from 1 m and from 200 m |
| **C** — the demo, built | `shieldmaiden-ride` on `Terrain` and `TerrainMesh`; `Ground.ts` holds its material and its mountains; the agent package of §9 | the preview of the demo looks as before, and its frame time is no higher |

[`water.md`](water.md), [`shadows-on-hills.md`](shadows-on-hills.md), [`object-squares.md`](object-squares.md),
[`ground-tracks.md`](ground-tracks.md), [`wind.md`](wind.md) and [`grass-field.md`](grass-field.md) stand beside it: none needs a `Terrain`, each fits one, and each says how.

## 8. Tests

- Specs: `height()` answers the function at the middle of a texel; it falls back to the function outside the
  view; a place left and visited again answers the same bits; after a jump farther than the window nothing of
  the old land is answered; the window holds every tile for views at every offset; a step works one row;
  `settled`; every refusal of §5; no allocation of `height()` and of a still frame.
- Browser tests, under WebGPU and WebGL 2: `heightNode()` drawn into a target against `height()`, at places on
  both sides of the seam of the tape, on the rim of two levels and at heights of ±2000 m; a tile that is not
  worked out shows the coarser level; the skirts; `raycast()` against the depth of the picture.

## 9. Agent package

- **Catalog**: an entry for `Terrain` and `TerrainMesh`, "Good for" an open world, a hilly meadow, a landscape
  to walk or fly over; "Not for" a flat board, caves and overhangs, a level modelled by hand. The entries of
  `Scatter`, `FieldSquares` and `Map2D` name it.
- **Skill**: a recipe "An open world with hills", from the height function to a walker among trees; water,
  shadows, wind, tracks and grass add their steps to it as they are built.
- **Guides**: the sentences in `sprites.md` that call the ground flat are rewritten.

## 10. Not built, and why

- **Noise functions as public API.** A landscape is the page's own, and noise is a matter of a few lines or of
  a package. The guide's recipe carries one small enough to copy.
- **Paths, rivers and lakes as shapes.** They are part of the height function and of a layer, as `Scatter`
  leaves them to `density.fn` (`natural-scatter.md` §10).
- **Digging and building at run time.** The height is a function of the place; a page that changes it makes a
  new terrain.
- **Caves, overhangs, cliffs with a back.** One height per place is what makes the rest work.
- **A moving origin.** Beyond some 100 km from the origin the 32-bit positions of the GPU are off by about a
  centimetre. No demo rides that far.
- **Mountains on the horizon that travel along**, as the demo's: scenery of a page, not a ground.

## 11. Settled by the build

- The terrain takes its turn in the budget with the fields: the coarse level covers what is late.
- Two levels blend over half a tile of the finer one, and the coarser one does not lie lower: it leaves out what
  the finer one holds.
- One mesh per tile, used again. A view from eye level draws about a hundred.
- A layer is 8 bits deep: a distance stored in it gives a sharp edge in the shader.
