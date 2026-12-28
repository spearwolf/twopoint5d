# Proposal: a grass field — a meadow of single blades, as far as the eye reaches

Status: **implemented** — see [`docs/open-world.md`](../open-world.md), "A meadow of single blades:
`GrassField`"; `src/grass/` and `packages/twopoint5d-testing/test/grass-field.test.js`. **No
phone was measured**: the costs of §7 are those of a desktop card and of a graphics unit inside a CPU, which stands for the
laptop. The meadow of the lookbook demo `shieldmaiden-ride`, once built by hand and the working model, is a `GrassField`
(`grass.ts`), and its ground takes `turfNode()` (`Ground.ts`). Deviations of the build from the first draft of this spec, which the sections below now state as built:

- **All rings hold the same blades.** Shared patches with blades of their own per ring would exchange every blade of a
  patch as it changes its ring, some 30 blade heights from the eye: a pop. A patch of a coarser ring now holds the first
  ranks of nine cells of the finer one, at the same places (§2.1). What is left of the change is the number of pieces.
- **Places come from a scrambled Sobol sequence**, not from a jittered grid dealt at random: of that, the first tenth is
  as uneven as random dots.
- **Three pieces in the third ring** instead of two. Where the colour runs strongly from root to tip, two
  make a patch 2 to 3 % brighter as it changes its ring; three cost 9 % on the small GPU. The change from five pieces to
  three moves such a patch by 1 to 2 %, and one of a plain colour by nothing that can be measured. Blades with a seed head never have fewer than three.
- **`color` takes a second argument**, `up`, the height on the blade: ripe tips, withered feet and glowing tips are the
  difference between the worlds the field is for.
- **`bladeWidth`, `lean` and `bend`** shape a blade. Without them wheat, a rod of light and a withered lawn were the same
  plant in another colour.
- **`area`**, as `Water` has it, for a bed, a pitch or a roof garden: a `growth` of 0 costs its vertices. Patches of which
  less than a quarter lies in the area are split up.
- **`ground` may be a number**, the height of level ground, for a roof.
- **`growth`, not `height`**, says how high it grows: `height()` of a ground is how high the land lies, and the two meet in one
  call.
- **`sunAt` is handed the point of the ground**, whose height the blade has read by then, so a page on hills reads it no second time.
- **`setLook()`** with `sunColor`, `shade`, `earColor` and `shine`, since a dusk must not build a new shader. `shine` is how
  much a gust brightens.
- **A normal is worked out** from two more reads of `heightNode()` where the ground has none.
- **What is brighter than white is emission**, as with `Water`, for a bloom of what the materials emit.
- **A long lens thickens the grass.** The density goes by what the picture shows, not by the distance alone; below 50° of
  field of view far grass counts as near. A shorter lens changes nothing.
- **The thinnest blade is a pixel wide**, by the size of the picture and not by a number for 1080 lines.
- **Blades right before the eye** shrink by their distance to the lens, not to their root, so nobody who looks down stands
  in a bald ring, and maize closes around the camera.
- **Blade and ground become one before the rim.** Between a fifth and three fifths of the `reach` the colour of a blade turns into
  the very formula of `turfNode()`, seed heads, gusts and the light against the sun included. Two formulas tuned to each
  other held in the calm and jumped in a gust.
- **The colour is interpolated within the blade** (`centroid`). Under multisampling a pixel is shaded whose middle lies
  beside a blade thinner than it, and the colour ran on beyond root and tip into white sparks at the rim. three's
  `varyingProperty()` has no setter for it, so the module has a node of its own.
- **`turfNode()` takes a second colour, `bare`**, for where the `growth` is 0 and beside the `area`, and **`turfGlowNode()`**
  hands over what of the turf is brighter than white, or the halo of a glowing plain ended with its blades.
- **A seed head has joints of its own**, a thin stalk, a short wide head and two rows of grains drawn in the fragment
  stage: wheat out of pale blades was yellow grass. **`earLength`** came with the demo: thick ears stood in its meadow as
  white dots, where slender ones are strokes of light.
- **What is trodden lies**: the crush lays a blade over and presses it flat instead of shortening it to a stub.
- **`src/wind/` is read by two internals as well**: the angle of the sway, so that blades and trees swing at one pace, and
  the bytes of its noise, for the tufts.
- **`isDisposed`** is public on every block of an open world, and an argument that is refused before `dispose()` is refused
  after it as well, as `resource-lifecycle.md` asks. `disposed-blocks.spec.ts` holds it for all of them.

## 1. Goal

Grass out of sprites stands in tufts: painted, light on the GPU, and good from a camera at some distance. A
camera down in the meadow wants blades. `shieldmaiden-ride` draws up to 900 000 of them at a time, and they read as one
soft surface through which the wind runs. Three things make that hard to rebuild: the blades have to thin out
with the distance without anybody noticing; each must bend without growing longer; and the ground has to take
over the look where the last blade stands.

`GrassField` is that meadow around the camera.

What a reader should take away in one line, and what the catalog entry leads with: *`GrassField` grows a meadow
of single blades around the camera, that bends in the wind and never ends.*

The measures of the goal:

- a page has a meadow in under 15 lines, on flat ground and on hills alike;
- no blade pops up or vanishes at a walk, a gallop or a flight, at any `quality`;
- nothing is uploaded while the camera moves: the blades stay on the GPU;
- the rim of the grass is not to be found in a still;
- `shieldmaiden-ride` stands on it and looks as it did with a meadow of its own.

## 2. Concepts

### 2.1 Patches and rings

The ground is cut into **cells** of 8 by 8 blade heights, fixed to it. Every cell holds the same blades, mirrored and
turned by its place. **Rings** around the camera draw them in patches of their own size: 1 cell with blades of five
pieces near by, 9 and 81 cells with blades of three pieces farther out, 729 of two where the `reach` asks for it. A patch
holds the first ranks (§2.2) of all its cells, as many as can stand at the nearest place it may lie at. So a blade keeps
its place and its look whichever ring draws it. Three rings hold some 190 000 blades in 3 MB.

`update()` starts with the patches of the coarsest ring and splits one that lies too near into the nine of the next, so
rings meet without a gap and without an overlap.

### 2.2 Thinning out

At 300 m a blade is far thinner than a pixel, and dozens of them share one. The density falls with the
distance, and what is left grows wider, so the meadow stays as closed as it was.

Every blade has a **rank** in its cell, dealt along a sequence of which every beginning lies evenly: the first tenth of
the blades covers the cell as evenly as all of them. A patch at a distance draws only its first ranks. Before a blade's rank falls
out it has shrunk into the ground, so nothing pops.

`quality`, 0 to 1, lowers the density in the same way, widening included. It is the control for slower machines,
and it may be changed while the page runs. A number that only left
blades out would make the meadow bald.

### 2.3 A blade

A blade is a strip that bends along an arc of its own length: the farther it goes over, the lower its tip. It
turns half towards the camera, so none is seen on its edge. Its bend is the sum of its own lean, the wind and what
treads on it.

### 2.4 What the ground tells

What grows where is the page's: how high, in which colour, in which light. These are functions from the place of
the root to a TSL node, worked out per vertex. A blade takes the light and the shadow of the ground at its root and
the normal of the ground more than its own. That is why a hundred thousand blades look like one meadow and not like
a hundred thousand things.

### 2.5 The ground under it

Between near blades the soil is dark; beyond the last blade the ground itself has to look like grass, with the
gusts running on over it. `turfNode(position)` answers that colour for the material of the ground, out of the same
functions. Without it the meadow ends in a ring.

## 3. API

```ts
const meadow = (xz) => terrain.layerNode('meadow', xz);

const grass = new GrassField({
  ground: terrain, // flat at y = 0 without it
  growth: (xz) => meadow(xz).a, // 0 none … 1 full: no grass on the path and in the lake
  color: (xz, up) => mix(cool, warm, meadow(xz).r).mul(up.mul(0.4).add(0.6)),
  sunAt: (position) => shadows.shadeAtPoint(position).oneMinus(),
  wind,
  tracks,
});
grass.setSun(towardsSun);
scene.add(grass);

ground.colorNode = mix(grass.turfNode(positionWorld), sand, path);

// once per frame, before the draw
grass.update(camera);
grass.quality = slow ? 0.4 : 1;
```

- **`new GrassField(options)`**, all of them optional:
  - `bladeHeight`, 1: the height of a full blade in units. Every other length is measured in it, so a scene that
    counts in pixels sets one number;
  - `reach`, 300 blade heights; `density`, 420 blades to the square of one blade height, at the feet;
  - `bladeWidth`, 0.021 blade heights; `lean`, 0.33, how far a blade goes over by itself, and `bend`, `[0.85, 2]`, how far a
    gust takes it in a breeze and in a storm, both in radians from root to tip;
  - `area`: a rectangle `{x, z, width, depth}` in units that the grass keeps to;
  - `ground`: the height of level ground, 0 by default, or an object with `height(x, z)`, `heightNode(xz)` and, if it has one, `normalNode(xz)`. A `Terrain`
    ([`terrain.md`](terrain.md) §3) is one;
  - `growth(xz)`, `color(xz, up)`: the functions of §2.4, `up` 0 at the root of a blade to 1 at its tip; full height and a
    green without them;
  - `ears`: the share of blades that carry a seed head, a function of the place; none without it; `earLength`, 0.2, how
    much of the stalk the head takes, a longer one slimmer by the root of its length;
  - `wind`: a `Wind` ([`wind.md`](wind.md) §3); without one the blades stand still in their own lean;
  - `tracks`: a `GroundTracks` ([`ground-tracks.md`](ground-tracks.md) §3), out of whose way they bend;
  - `sunAt`, `light`, `finish`, `sunColor`, `shade`: as `Water` has them ([`water.md`](water.md) §3), so one set of
    functions lights both; `earColor` and `shine` beside them.
- **`update(camera)`** lays the patches out.
- **`quality`**, 0 (excluded) to 1.
- **`turfNode(position, bare?)`**: the lit colour of the ground under and behind the grass, `bare` where none grows;
  **`turfGlowNode(position)`**: the part of it brighter than white.
- **`bladeCount`**: the blades handed to the GPU in the last `update()`.
- **`setSun(towardsSun)`**, **`setLook(look)`** for `sunColor`, `shade`, `earColor` and `shine`, **`dispose()`**. The ground, the wind and the tracks stay the caller's.

## 4. How it works

- **A patch** is a mesh with a geometry of its own over the buffers of its ring, and draws the first `instanceCount` of
  them. The `count` of a mesh would do the same, but three then builds the shader anew for every mesh. One draw call a patch
  in sight; patches are kept for the next frame.
- **Out of sight.** `update()` asks `ground.height()` at nine places of a patch, takes the box around them, with half their
  range to spare, against the frustum, and counts the blades by the nearest place of that box. A patch where `growth` is 0 everywhere cannot be told on the CPU; its blades shrink to
  nothing in the vertex stage and cost their vertices.
- **Per vertex.** Place, bend and colour are worked out in the vertex stage; the fragment stage writes the colour
  it is handed, and draws the grains of a seed head. There is no alpha test, so the depth test takes its full use.
- **The gust twice.** One read of `wind.gustNode()` bends a blade and brightens it. That the two go together is what
  makes the wind visible.
- **Before the eye.** Blades right in front of the camera shrink away, or one blade would hide the picture.
- **Water.** The blades are opaque and drawn before a `Water`; `water.unmirrored(grass)` keeps them out of its
  mirror, where they would double the cost of the meadow.
- **Shadows.** The blades cast none. What falls on them comes through `sunAt`.

## 5. Module, refusals

A module of its own, `src/grass/`, re-exported through its `public-api.ts`. It takes `src/wind/` and
`src/ground-tracks/` by their public nodes alone, and a terrain by the shape of `ground`.

Refused, in the words of the library's rules (`AGENTS.md`, "Error and warning messages"):

- `new GrassField()`: `bladeHeight`, `reach` or `density` that is not positive and finite; a `density` whose rings
  would hold more than a million blades, naming the number; a `ground` without `height()` or `heightNode()`; a
  function option that is no function or answers no node; a `wind` or `tracks` that is none, or disposed; a `lean`, `bend` or `shine` below 0, an `area` without sides, a colour
  that is none;
- a `quality` outside 0 (excluded) to 1; the old one stays;
- `update()`: a camera that is no perspective camera.

## 6. Approaches considered

- **`SpriteField` with a kind of one blade.** It holds every blade as an object with a slot and plants it by place.
  That is right for a tuft one can count and move, and out of reach for 800 000 at a time around a moving camera.
- **`FieldSquares` over patches.** The squares of a `Map2D` are of one size and planted under a budget, so a fast
  ride would show bare ground. A patch here costs a matrix and needs no planting.
- **Culling and thinning in a compute shader.** Fewer vertices, but none of it under WebGL 2, which the library
  serves alike.
- **Cards of grass with alpha**, crossed or facing the camera. Cheaper per blade, but overdrawn many times, and it
  is what sprites do already.

Chosen: shared patches in rings, thinned by rank (§2.1, §2.2).

## 7. Phases

| phase | what | done when |
| --- | --- | --- |
| **A** — the blades | patches, rings, rank, `quality`, `growth`, `color`, light, `wind`; on flat ground; guide section, catalog entry, specs, browser tests | a flight over the field shows no pop in a sequence of stills; frame times at three values of `quality` are measured on a desktop, a laptop and a phone and stand in the guide |
| **B** — on the land | `ground`, `tracks`, `ears`, `turfNode()`; the guide's recipe of a meadow on hills | the rim is not to be found, and a walker leaves a lane |
| **C** — the demo, built | `shieldmaiden-ride` onto it, its ground with `turfNode()`; the agent package of §9 | the preview of the demo looks as before, and its frame time is no higher |

Phase A needs `wind.md`, phase B a `ground` of any kind and `ground-tracks.md`, phase C the demo on `Terrain`,
`Wind`, `GroundTracks` and the shadows of [`shadows-on-hills.md`](shadows-on-hills.md).

Measured in GPU milliseconds a frame, the default field with its ground at 1920 × 1080, the camera at eye level:

| | blades | GeForce RTX 4070 Ti, WebGPU | the same, WebGL 2 | Radeon 610M, WebGPU |
| --- | --- | --- | --- | --- |
| the ground alone | 0 | 0.4 | 0.1 | 2.1 |
| `quality` 1 | 930 000 | 1.2 to 1.8 | 1.1 | 31 |
| `quality` 0.5 | 470 000 | 0.7 to 1.1 | 0.7 | 18 |
| `quality` 0.25 | 230 000 | 0.5 to 0.8 | 0.5 | 11.5 |

Open: a phone, and the Radeon under WebGL 2, where its driver answers no times.

## 8. Tests

- Specs: the first k ranks of a patch cover it evenly, for every tenth; every place within `reach` lies in one
  patch of one ring, for cameras at many offsets; a blade has shrunk to nothing before its rank is left out, for any
  `quality`; `bladeCount` falls with `quality` and the height of the camera; every refusal of §5; no upload and no
  allocation of an `update()` once the patches stand.
- Browser tests, under WebGPU and WebGL 2: the length of a blade at its strongest bend; no blade where `growth`
  answers 0; feet on a sloping `ground`; the colour of the field against `turfNode()` at the rim; blades part around
  a press; the brightness of a gust travels with the wind.

## 9. Agent package

- **Catalog**: an entry for `GrassField`, "Good for" a meadow, a prairie, a field of corn with the camera in it;
  "Not for" painted tufts and flowers (`SpriteField`), a lawn seen from far above, a page made for phones first
  until its cost there is known.
- **Skill**: a row "a dense meadow of blades", and a step in the open-world recipe of `terrain.md` §9.

## 10. Not built, and why

- **Blades that can be picked, cut or counted.** A blade is a rank in a shared patch and no object. A mown lane is
  a layer the `growth` function reads.
- **Several kinds of blade in one field.** Flowers and reeds are sprites beside it; two fields over one ground work.
- **Shadows of blades.** The dark foot of a blade and `turfNode()` stand in for them.
- **Grass on walls and slopes beyond the upright.** The blades grow along y.

## 11. Decided by the build

- The sizes of the rings are no options: they follow from the `reach`, and `quality` is the control for the cost.
- `Water` and the grass take the ground under one word, `ground`, and a `Terrain` as it is.
- Patches without any grass are not found out on the CPU beyond the `area`.
- The falloff of the density was found by eye in the demo.
