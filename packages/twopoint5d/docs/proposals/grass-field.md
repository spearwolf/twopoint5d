# Proposal: a grass field — a meadow of single blades, as far as the eye reaches

Status: **specified** — nothing is built. The working model is `Grass.ts` of the lookbook demo
`shieldmaiden-ride`, with what `Ground.ts` paints under and behind it.

## 1. Goal

Grass out of sprites stands in tufts: painted, light on the GPU, and good from a camera at some distance. A
camera down in the meadow wants blades. The demo draws up to 800 000 of them at a time, and they read as one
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
- `shieldmaiden-ride` stands on it and looks as it does today.

## 2. Concepts

### 2.1 Patches and rings

The blades lie in square patches, laid out on a grid that is fixed to the ground. Three **rings** around the
camera have patches of their own size: small ones with full blades of five pieces near by, large ones with blades
of two pieces far out. All patches of a ring draw the same blades, mirrored and turned by their place, so three
sets of blades cover the world: some 160 000 blades and 5 MB for the numbers of the demo.

A patch belongs to a ring by the coarser cell it lies in, so rings meet without a gap and without an overlap.

### 2.2 Thinning out

At 300 m a blade is far thinner than a pixel, and dozens of them share one. The density falls with the
distance, and what is left grows wider, so the meadow stays as closed as it was.

Every blade has a **rank** in its patch, dealt at random over an even grid: the first tenth of the blades covers
the patch as evenly as all of them. A patch at a distance draws only its first ranks. Before a blade's rank falls
out it has shrunk into the ground, so nothing pops.

`quality`, 0 to 1, lowers the density in the same way, widening included. It is the control for slower machines,
and it may be changed while the page runs. In the demo the matching number only leaves blades out, which makes the
meadow bald.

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

The names are those of the proposal; the build may sharpen them, and the guide states the final ones.

```ts
const meadow = (xz) => terrain.layerNode('meadow', xz);

const grass = new GrassField({
  ground: terrain, // flat at y = 0 without it
  height: (xz) => meadow(xz).a, // 0 none … 1 full: no grass on the path and in the lake
  color: (xz) => mix(cool, warm, meadow(xz).r),
  sunAt: (xz) => shadows.shadeAtPoint(vec3(xz.x, terrain.heightNode(xz), xz.y)).oneMinus(),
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
  - `ground`: an object with `height(x, z)`, `heightNode(xz)` and, if it has one, `normalNode(xz)`. A `Terrain`
    ([`terrain.md`](terrain.md) §3) is one;
  - `height`, `color`: the functions of §2.4; full height and a green without them;
  - `ears`: the share of blades that carry a seed head, a function of the place; none without it;
  - `wind`: a `Wind` ([`wind.md`](wind.md) §3); without one the blades stand still in their own lean;
  - `tracks`: a `GroundTracks` ([`ground-tracks.md`](ground-tracks.md) §3), out of whose way they bend;
  - `sunAt`, `light`, `finish`, `sunColor`, `shade`: as `Water` has them ([`water.md`](water.md) §3), so one set of
    functions lights both.
- **`update(camera)`** lays the patches out.
- **`quality`**, 0 (excluded) to 1.
- **`turfNode(position)`**: the lit colour of the ground under and behind the grass.
- **`bladeCount`**: the blades handed to the GPU in the last `update()`.
- **`setSun(towardsSun)`**, **`dispose()`**. The ground, the wind and the tracks stay the caller's.

## 4. How it works

- **A patch** is a mesh over the geometry of its ring, with a `count` of its own: three draws the first `count`
  instances of the shared buffers. One draw call a patch in sight; patches are kept for the next frame.
- **Out of sight.** `update()` tests a sphere around each patch against the frustum, at the height `ground.height()`
  answers for its middle. A patch where `height` is 0 everywhere cannot be told on the CPU; its blades shrink to
  nothing in the vertex stage and cost their vertices.
- **Per vertex.** Place, bend and colour are worked out in the vertex stage; the fragment stage writes the colour
  it is handed. There is no alpha test, so the depth test takes its full use.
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
  function option that is no function or answers no node; a `wind` or `tracks` that is none, or disposed;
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
| **A** — the blades | patches, rings, rank, `quality`, `height`, `color`, light, `wind`; on flat ground; guide section, catalog entry, specs, browser tests | a flight over the field shows no pop in a sequence of stills; frame times at three values of `quality` are measured on a desktop, a laptop and a phone and stand in the guide |
| **B** — on the land | `ground`, `tracks`, `ears`, `turfNode()`; the guide's recipe of a meadow on hills | the rim is not to be found, and a walker leaves a lane |
| **C** — the demo | `shieldmaiden-ride` onto it: `Grass.ts` goes, `Ground.ts` takes `turfNode()`; the agent package of §9 | the preview of the demo looks as before, and its frame time is no higher |

Phase A needs `wind.md`, phase B a `ground` of any kind and `ground-tracks.md`, phase C the demo on `Terrain`,
`Wind`, `GroundTracks` and the shadows of [`shadows-on-hills.md`](shadows-on-hills.md).

Unverified until phase A settles it: what the field costs on a phone and under WebGL 2. The demo was made for a
desktop GPU.

## 8. Tests

- Specs: the first k ranks of a patch cover it evenly, for every tenth; every place within `reach` lies in one
  patch of one ring, for cameras at many offsets; a blade has shrunk to nothing before its rank is left out, for any
  `quality`; `bladeCount` falls with `quality` and the height of the camera; every refusal of §5; no upload and no
  allocation of an `update()` once the patches stand.
- Browser tests, under WebGPU and WebGL 2: the length of a blade at its strongest bend; no blade where `height`
  answers 0; feet on a sloping `ground`; the colour of the field against `turfNode()` at the rim; blades part around
  a press; the brightness of a gust travels with the wind.

## 9. Agent package

- **Catalog**: an entry for `GrassField`, "Good for" a meadow, a prairie, a field of corn with the camera in it;
  "Not for" painted tufts and flowers (`SpriteField`), a lawn seen from far above, a page made for phones first
  until its cost there is known.
- **Skill**: a row "a dense meadow of blades", and a step in the open-world recipe of `terrain.md` §9.

## 10. Not built, and why

- **Blades that can be picked, cut or counted.** A blade is a rank in a shared patch and no object. A mown lane is
  a layer the `height` function reads.
- **Several kinds of blade in one field.** Flowers and reeds are sprites beside it; two fields over one ground work.
- **Shadows of blades.** The dark foot of a blade and `turfNode()` stand in for them.
- **Grass on walls and slopes beyond the upright.** The blades grow along y.

## 11. Left to the builder

- whether the sizes of the rings are options;
- whether `Water` takes the same `ground` object in place of its `groundHeight`;
- whether patches without any grass are found out through the bounds of a terrain's tiles;
- the falloff of the density, taken from the demo as it stands.
