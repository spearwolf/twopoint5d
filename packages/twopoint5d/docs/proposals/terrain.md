# Proposal: terrain — a ground with hills, endless, read alike by the shader and the page

Status: **specified** — nothing is built. The working model is the lookbook demo `shieldmaiden-ride`
(`Land.ts`, `Ground.ts`), whose parts this proposal generalizes.

## 1. Goal

The library keeps standing things on an endless ground — `Map2D`, `FieldSquares`, `Scatter` —, but the
ground itself is the plane y = 0. A page that wants hills builds everything between its height function and
the picture by hand: `shieldmaiden-ride` spends some 500 lines on it, and the hard part is not the drawing.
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
  holds the place, heights up to ±2000 m included (a sampler that filters in 256 steps between two texels is off
  by up to 5 mm on a slope of 45° at 1.25 m a texel, and by more on a coarser level);
- a ride across the land never works past the milliseconds of its budget by more than one row of a tile;
- the way back shows the same land;
- `shieldmaiden-ride` stands on it and looks as it does today.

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
same four texels the sampler does.

Four channels, half float: the whole part of the height as a multiple of 16, the remainder, and the x and z of
the normal. One half float holds a height of 30 m to 1.6 cm, but one of 600 m only to 50 cm; two of them hold
both, and since linear filtering is linear, the sum of the two filtered channels is the filtered height.

A tape needs room for every square in view, those its rim cuts included. The demo has the page keep
`LAND_VIEW` two tiles smaller than `LAND_WINDOW`, by hand. The terrain works the window out of its view
instead, and therefore owns its `Map2D` (§3).

### 2.3 Levels

One tape as fine as the ground at one's feet does not reach the horizon. A terrain has one or more **levels**,
each a tape with a tile size, a view and a resolution of its own, from fine to coarse: 80 m tiles over 1120 m
with a texel every 1.25 m, then 320 m tiles over 3300 m with one every 16 m. Every level reads the same height
function.

Which tiles of a level are worked out is held in a small mask texture, one texel a tile. A reader takes the
finest level whose mask holds the place, and blends into the next over the rim. So a tile that is still being
worked out shows the coarse land and never the land that lay on the tape before.

In the demo the far country is geometry of its own, whose heights no shader can read; the water has to treat
every lake out there as 9 m deep. With levels the far heights are read as the near ones are.

### 2.4 Layers

A page keeps more than heights by place: where the path runs, how dry the grass is. A **layer** is a tape of
four bytes beside the heights, filled by a function of the page, read by name. It follows the tiles of its
level.

### 2.5 The mesh

`TerrainMesh` draws each tile as a flat grid that takes its heights from the tape in the vertex stage; all
tiles of a level share two grids, a fine and a coarse one. The rim of a grid hangs down as a **skirt**, which
closes the cracks between a fine and a coarse neighbour without stitching their edges.

A coarser level leaves out the places a finer one holds.

## 3. API

The names are those of the proposal; the build may sharpen them, and the guide states the final ones.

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

- **`new Terrain(options)`**: `heightAt` required. `levels` from fine to coarse, one of 80 m tiles over
  1120 m without it; `view` is the side of the square around the viewer, `texels` those along a tile.
  `layers` belong to the finest level unless a layer names a `level`.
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
  the tile nearest to the point of `follow()` first, fine levels before coarse ones. The demo's step is a
  whole tile of 4 356 heights, which is more than its 2.5 ms on a slow machine.
- **Upload.** A finished tile waits as a patch of its own until `update(renderer)` copies it onto the tape with
  `copyTextureToTexture()`, and only then its texel of the mask is set. The budget knows no renderer, so the
  two are apart. The CPU copy is written at the same moment, so the page and the shader change together.
- **The vertex stage.** `positionNode` reads the height at the world position of the vertex, relative to the
  tile, whose object stands at the height of its middle, so that its bounding sphere fits the culling. The
  sphere takes the lowest and highest height of the tile, not a guess.
- **Rays.** The heights of the mesh exist on the GPU alone, so three's `Raycaster` would hit a flat grid.
  `TerrainMesh#raycast()` walks along the ray over `terrain.height()`, in steps of a texel, and halves the last
  one. A click on a hillside answers the place that was seen.

## 5. Module, refusals

A module of its own, `src/terrain/`, re-exported through its `public-api.ts`. It uses `src/map2d/` and the
`PlantingBudget` of `src/fields/`.

Refused, in the words of the library's rules (`AGENTS.md`, "Error and warning messages"):

- `new Terrain()`: a `heightAt` that is no function; no level; a `tileSize` or `view` that is not positive and
  finite; `texels` that is no whole number of 4 or more; levels whose `view` or texel size does not grow; a
  window whose texture would be larger than 8192 texels a side, naming the values that make it so; a layer
  without `fill`, or one that names a level that is not there;
- a `heightAt` that answers no finite number: `Terrain: heightAt must answer a finite number, got …`;
- `follow()`, `height()`, `normal()`: coordinates that are not finite;
- `layerNode()`: a name that is no layer, with the names that are;
- `new TerrainMesh()`: a material that is no `NodeMaterial`, or one with a `positionNode` of its own.

## 6. Approaches considered

- **The height as an option of `Map2D`.** The map would then carry a concern none of its other users has, and
  its tile size would tie the ground to the trees. The demo runs five maps with five tile sizes, and that is
  right.
- **`Terrain` as the factory of a `Map2D` the page builds**, as `FieldSquares` is. The tape holds only so many
  tiles, so the view of the page's map would have to fit the terrain's window, a rule nobody sees until the land
  tears. Rejected: the terrain owns its maps.
- **Geometry per tile, worked out on the CPU.** It is what the demo does far out. The shader of the grass, of
  the water and of the tracks cannot read it, and those are the reason for the whole thing.
- **A clipmap of rings that travel with the camera.** Fewer draw calls, but every ring reworks a border in
  every frame, and the tiles of a `Map2D` are what the rest of the library is laid out in.

Chosen: tapes in levels, filled by the squares of a `Map2D` (§2.2, §2.3).

## 7. Phases

| phase | what | done when |
| --- | --- | --- |
| **A** — `Terrain` | tapes, levels, layers, the budgeted job, `height()`, `normal()`, the nodes; guide section, catalog entry, specs, browser tests | the measures of §1 hold in the specs and tests, but for the demo |
| **B** — `TerrainMesh` | the grids, skirts, levels that leave out, `raycast()`; the guide's recipe of a hilly meadow with trees and a walker | a still shows no crack at any border of tiles and levels, seen from 1 m and from 200 m |
| **C** — the demo | `shieldmaiden-ride` on `Terrain` and `TerrainMesh`; `Land.ts` goes, `Ground.ts` keeps its materials and its mountains; the agent package of §9 | the preview of the demo looks as before, and its frame time is no higher |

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

## 11. Left to the builder

- whether the terrain takes its turn in the budget with the fields or goes first: a hole in the ground is
  worse than a tree that comes late;
- the width over which two levels blend, and how far the coarser one lies under the finer;
- one mesh per tile, as in the demo, or one instanced draw per grid;
- whether a layer may be 16 bits deep.
