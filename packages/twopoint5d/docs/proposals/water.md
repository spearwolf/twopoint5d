# Proposal: water — a lake that shows its bed, mirrors its shore and runs up the beach

Status: **implemented** — see the guide section
["Water: `Water`"](../open-world.md#water-water) in `docs/open-world.md`; held by the specs in `src/water/` and by
`water.test.js` in `twopoint5d-testing`. The agent package of §9 stands in the catalog entry `water`, a row of the
skill's table and a step of its recipe "Open world". The lakes of the lookbook demo `shieldmaiden-ride`,
once a sheet of its own and the working model, are a `Water` (`Ground.ts`). What it says of three.js was read
in the sources of 0.188.

Where the build left the first draft, each with the section that now states it:

1. **`setLook()` and a writable `level`** (§3): everything about the look is a uniform, so a storm, a spill, a dusk and a
   cellar that fills need no second water and no new shader.
2. **`ripples`, `reflectivity` and `foamColor`** join the look (§3). Still water needed glass and not only no waves; an
   oily street mirrors from straight above; a scum is not white.
3. **`unitsPerMetre`** (§3): the waves, the foam and the `absorption` are laid out in metres, and a scene that counts
   otherwise would have had ripples of the wrong size and no way out.
4. **`wet` takes all the ground, not the wet part of it** (§3): a box that stays above the level is passed over, so the
   page filters nothing and a rising water finds the boxes it reaches.
5. **`raycast()`** (§3): the sheet is flat and cut in the shader, so a plain `Raycaster` would have hit it beside its area.
6. **The mirror is drawn once per draw of the scene, not once per tick** (§4). Phase B left open whether a picture drawn
   in a pause may show the last mirror; it may not, since the page draws it because something changed.
7. **The mirror has the size of the picture drawn, times its scale** (§4), not that of the canvas.
8. **No water is drawn into the mirror of another** (§4): a higher one shows it its underside, a lower one is cut off by
   the clip plane. Leaving them out saves the copy each would have made.
9. **A higher water is drawn after a lower one** (§4), by its `renderOrder`: seen from above it always lies before it.
10. **What is brighter than white glows, wherever it comes from** (§4): sparks, a mirrored sign, a lamp seen through the
    water. The draft had the sparks alone, and a neon sign that glowed on its wall and not in the street.
11. **The mirror is read four times, each a little farther along the glance** (§4): the image of a lamp is drawn out
    towards the eye as in a wet street, and the half resolution of the mirror does not show.
12. **The ripples are sums of 56 sines, not a value noise** (§4): their slopes have no grid in them.
13. **`foam` above 1 drifts away from the shore as well** (§3): a scum in a basin whose floor is flat.
14. **The far water has a pattern of its own** (§4): from a height the small tiles stood in rows, the crests of four sines
    crossed in a lattice, and the sun was one white disc. Between 30 and 130 metres two broad reads of each texture, turned
    against each other, take over, and the facets of the sparks keep the slopes they have near by. The foam of a
    shore keeps its own pattern at any distance, since no shore is straight enough to show the rows; where a pixel is wider
    than its threads, it turns into the share of the water they cover.
15. **Each wave dies down by its own length** (§2.5), and `height()` with it. One fade for all left the coarse sheet up to
    0.7 metres off what `height()` said, in a storm at 80 metres; now it keeps within 0.1.
16. **Copy and mirror are read by the viewport** (§4), so a split screen drawn onto one canvas is right.
17. **`causticsNode()` answers 0 once the water is disposed** (§3), since the material that reads it is the page's.
18. **The ground is `ground`, as for a `GrassField`** (§2.2): a `Terrain` as it is, an object with `heightNode(xz)`, or a
    number for a level bed. The draft had a function of nodes under a name of its own, so a scene with both told them the
    same land in two ways. A level bed has no foam unless it is asked for, since it has no shore. `depth` stays beside it: a
    trough that is lifted takes its bed along.
19. **`sunAt` is handed the point of the surface**, not its x and z, so that `shadeAtPoint()` of a `GroundShadowMap` fits
    as it is; `sunAt` of a `GrassField` alike.

What the draft left to the builder: the numbers of the `renderOrder` are fixed; the waters share the two textures, made by the
first and released with the last; the swell fades out between 40 and 131 metres from the eye, `height()` with it;
`unmirrored()` works in the `updateBefore()` of the reflector; the swell has four sines, which a page does not set.

- **`isDisposed`** is public on every block of an open world, and an argument that is refused before `dispose()` is refused
  after it as well, as `resource-lifecycle.md` asks. `disposed-blocks.spec.ts` holds it for all of them.

## 1. Goal

A lake that looks like one is a dozen effects that have to agree: the bed shows through bent and turns blue
with the depth, the shore stands on its head in it, foam runs up the sand, light dances on the ground below.
Each is a known trick. Putting them together means copying the picture while it is drawn, a second camera, a
drawing order that must not slip, and a shader of 100 lines. The library has none of it: `ReflectionPass` and
`BillboardReflectionPass` mirror sprites, not a scene.

three.js ships two waters, `WaterMesh` and `Water2Mesh` (`three/addons/objects/`). Both ask for normal maps
the page has to bring, and neither knows how deep the water is: no blue in the depth, no foam, no shore.

`Water` is that lake as one object. It asks for a level and, if there is one, the height of the ground.

What a reader should take away in one line, and what the catalog entry leads with: *`Water` lays a lake into
your scene: clear over its bed, blue in its depth, with foam on the shore and the world mirrored in it.*

The measures of the goal:

- a page with a scene and a sun has water in under 10 lines, without a texture of its own;
- it works over any ground: a `Terrain`, a height written by hand, a mesh whose heights nobody knows;
- no object of the page needs a `renderOrder` or a layer for it;
- two waters at different levels stand in one scene;
- a frame with no water in sight copies nothing and mirrors nothing;
- a boat that asks for the height of the water rides the waves that are drawn;
- the lakes of `shieldmaiden-ride` are made of it and look as they did with a sheet of their own.

## 2. Concepts

### 2.1 A sheet, cut by the ground

Water is a level sheet, fine around the eye and coarser towards its rim. It is larger than the lake: the
ground rises through it, and that line is the shore. A sheet without an `area` travels with the eye to the
horizon, for an endless land with lakes at one level. With an `area`, a rectangle on the ground, its vertices
are held inside that rectangle: a mountain lake above the sea, a pond in a garden.

### 2.2 What the ground tells

`ground` answers the height of the ground at a place, as TSL nodes: a `Terrain` ([`terrain.md`](terrain.md) §3), or
an object of the page with a `heightNode(xz)`. A number is a level bed. From it come:

- the **depth** straight down, which stays the same from wherever one looks;
- the **shore**: the depth over the slope of the bed is the distance to dry land, and foam runs along it. The
  slope comes out of two more reads of the height beside the place, so a page hands in one function, not two;
- the calming of the swell in the shallows, and the check that keeps dry land out of the bent picture.

Without a `ground` the water has the constant `depth` of its options everywhere. It bends, mirrors and
swells, but has no foam line, and its edge is the hard line where the ground cuts it. That suits a harbour
basin or a tank with straight walls.

### 2.3 Seeing through

The picture drawn so far is copied, and the water reads the copy a little beside each pixel, as far as the bent
ray strikes the bed aside. On the way through, the light loses its red first, then green (`absorption`, a rate
per metre and channel), and a `shallow` and a `deep` colour take its place.

So the water has to come after everything that lies in it. Were whatever is under water given a low
`renderOrder` by hand, what was forgotten would be missing from the lake. The library makes the opposite the rule: **the water is drawn after every other opaque object**. Forgetting something costs at most a
faint ghost of a tree on the shore, bent into the water beside its outline. `inFront(object)` has such an
object drawn after the water, and the ghost is gone.

Transparent objects come after all opaque ones in three.js. They stand before the water correctly, are hidden
by it where they are lower, and never show through it.

### 2.4 The mirror

The scene is drawn a second time from below, into a target of its own size (`mirror: {scale: 0.5}`), and lies on
the water the more the flatter one looks. It is the expensive half: everything mirrored is drawn twice.
`mirror: false` leaves it out, and the water takes the `sky` colour instead.

Everything is mirrored unless it is taken out: `unmirrored(object)` hides an object while the mirror is drawn.
The meadow of the demo is one, 800 000 blades nobody would miss in the lake.

### 2.5 The swell

Four sine waves move the sheet, their direction spread around the wind. They are plain arithmetic, so the same
function runs on the CPU: `height(x, z)` answers the surface as it is drawn. A ship lies on the
waves that are drawn under it, bow, stern and both sides asked for by themselves.

Finer ripples only turn the light. They come out of one of two small tiling textures the module makes; the other is a
noise that carries foam and silt about.

### 2.6 What stirs it

Whoever wades sends rings out. There may be several, told anew in every frame: `stir(x, z, strength)`. The shader sums up `stirrers` of them, 8 by default. Beyond that, those
nearest to the eye are kept, which the guide says. A splash is a stir whose strength the page lets fade.
Without an `update()` the last 1024 places are kept, or four times `stirrers` where that is more: the oldest go, where nobody wades any more.

## 3. API

The names are those of the proposal; the build may sharpen them, and the guide states the final ones.

```ts
const water = new Water({
  level: -7,
  ground: terrain,
  // 1 in the sun, for the shadows that lie on it; at y = 0 shadeAt(position.xz) does (shadows-on-hills.md §3)
  sunAt: (position) => shadows.shadeAtPoint(position).oneMinus(),
  finish: (color, position) => haze(color, position), // the page's own haze
});
water.setSun(towardsSun);
water.setWind(0.86, 0.51, 0.5); // x, z, strength
water.unmirrored(meadow);
water.inFront(reeds);
scene.add(water);

// the net of light on the bed belongs to the ground, which is the page's
ground.colorNode = lit.add(water.causticsNode(positionWorld).mul(0.6));

const tarn = new Water({level: 41, area: {x: 300, z: -80, width: 60, depth: 40}, mirror: false});

// once per frame, before the draw
water.stir(horse.x, horse.z, speed / 10);
water.update(camera, seconds);
boat.position.y = water.height(boat.position.x, boat.position.z);
```

- **`new Water(options)`**: `level` required. `area`, `ground`, `depth` (3 without a ground), `mirror`
  (`{scale: 0.5}` or `false`), `stirrers`, `unitsPerMetre`, and the look: `shallow`, `deep`, `absorption`, `sky`,
  `reflectivity`, `swell` (a factor on the height of the waves, 0 for a still pond), `ripples`, `foam`, `foamColor`,
  `sunColor`, `shade`.
- **`setLook(look)`** changes any part of the look later, and `level` may be written.
- **The light of the page.** By default the water is lit by its own `sunColor` and `shade` and takes the fog of
  the scene. `sunAt(position)` says where the sun reaches it. `light(color, sunlit, position)` replaces how a colour is
  lit, for a page with a cel shader or a painted palette, and `finish(color, position)` has the last word, for a
  haze of one's own; with it the scene's fog is left out. The lights of three.js are not read.
- **`update(camera, seconds)`** moves the sheet, moves the waves on by the seconds since the last frame, as `Wind`,
  `GroundTracks` and `PlantingBudget` take them, and decides whether the water is drawn at all. A second view of the
  same moment passes 0 and shows the same waves and rings.
- **`height(x, z)`** answers the surface in open water after the last `update()`. It knows nothing of the shore,
  where the shader calms the waves.
- **`causticsNode(position)`** is the light the waves gather at a point of the world, 0 above the level and
  fading with the depth. It takes the whole point rather than its x and z, so that a hull or a rock is lit as the
  ground is, with no height function needed.
- **`inFront(object)`**, **`unmirrored(object)`** and **`forget(object)`**, which takes both back.
- **`wet`**: a `Set<Box3>` around the parts of the ground, `undefined` by default. Once the page has set one, the
  water is drawn only while a box of it that reaches below the level is in sight, so an empty set draws none: that is
  dry land all around. The tiles of a terrain fill it (`terrain.md` §3, `onTile`). `inSight` answers what the last
  `update()` found.
- **`raycast()`** meets the still surface inside the area, so a click on a lake answers its place.
- **`dispose()`** releases the sheet, its material, its textures, the copies and the mirror's targets, and gives
  every object named in `inFront()` its drawing order back.

## 4. How it works

- **The copy** is three's `viewportTexture()`: at the moment the water is drawn it copies the target drawn into.
  It works on the canvas, in the pass of a `Stage2D` with a `postProcess` and in a layer of a `StageDirector`
  alike, takes the type of the target, so bright values survive, and reads the resolved picture where the target
  is multisampled. The node keeps a clone of its texture for each target and frees them only in its own
  `dispose()`; the texture handed in is not the one filled. `Water` therefore keeps the node and disposes it.
  Every water has a node of its own: three's `viewportSharedTexture` copies once per draw, and the second lake
  would not see the first.
- **The order.** The mesh is opaque with a high `renderOrder`. `inFront()` sets a higher one on the meshes of
  the object. A `renderOrder` on the object alone does not do it: three.js takes the order of the nearest
  `Group`, so a group inside starts again at 0. The higher order is added to that of each mesh, so parts keep
  their order among each other and two waters may lift the same object. Transparent meshes are left alone.
  Fields add meshes as they grow; those are followed through `childadded`.
- **The mirror** is three's `reflector()` with `bounces: false`. It takes its size from the drawing buffer of
  the renderer, not from the stage, so the water sets its `resolutionScale` before each draw by the size of
  the target. It switches the MRT off and keeps the clear colour. `unmirrored()` sets `visible` to `false`
  around its draw; three has read the flag for the outer picture by then. The sheets of all other waters are
  hidden the same way.
- **Once per draw.** Without bounces three draws a mirror once per tick of its own animation loop and camera. A
  `Display` holds that loop in its pause, so a picture drawn then would show the last mirror. The water sets the
  `updateBeforeType` of the reflector to `RENDER`; `bounces: false` still keeps a mirror out of a mirror.
- **Nothing in sight.** `Water` is an `Object3D` that holds the mesh as a child. `update()` sets the child's
  `visible` from the `area` and `wet` against the frustum; `water.visible` stays the page's. Copy and mirror hang
  on the mesh being drawn, so a hidden mesh costs neither.
- **Glow.** Under the MRT of `createEmissiveBloom()` the copy takes the first texture, `output`, which is the
  colour. The water covers the emission of what lies in it, and the mirror carries none. So the colour of the water is
  split at white: `colorNode` takes what is up to 1, `emissiveNode` the rest, and three adds the two up again. A spark,
  the image of a bright sign and a lamp seen through the water glow, each by what it has above white.

## 5. Module, refusals

A module of its own, `src/water/`, re-exported through its `public-api.ts`. It depends on no other module of the
library but `src/utils/` and the hashes of `src/scatter/`; `Terrain` meets it through a function.

Refused, in the words of the library's rules (`AGENTS.md`, "Error and warning messages"):

- `new Water()`: a `level` that is not finite; an `area` whose sides are not positive and finite; `depth` that
  is not positive; `mirror.scale` outside 0 (excluded) to 1; `swell` or `foam` below 0; `stirrers` that is no
  whole number of 0 or more; a `reflectivity` outside 0 to 1; a `unitsPerMetre` that is not positive; an
  `absorption` without three finite rates of 0 or more; a `ground` that is no number and has no
  `heightNode()`; a `sunAt`, `light` or `finish` that is no function, or answers no node; `foam` above 0 without a
  `ground`;
- `setSun()`: as `GroundShadowMap#setSun()`; `setWind()`: numbers that are not finite, a direction of length 0,
  a strength outside 0 to 1;
- `setLook()`: as the constructor for the same options; `level`: a number that is not finite;
- `stir()`, `height()`, `update()`: numbers that are not finite, a strength or seconds below 0, and a camera that is no
  perspective camera;
- `inFront()` and `unmirrored()`: what is no `Object3D`, and the water itself or an object that holds it.

## 6. Approaches considered

- **three's `WaterMesh` or `Water2Mesh` as they are.** They lack the depth, and everything that makes this lake
  hangs on it. Their mirror is the same `reflector()`.
- **The depth out of the depth buffer** instead of a `ground`. It needs no ground function, but measures along
  the eye, so a shore moves its foam as the camera tilts, and it costs a second copy. Left for a page without a
  ground function as an idea, not built.
- **What is under water named by the page**. What is forgotten vanishes from the lake; under the
  rule of §2.3 it leaves a faint ghost at worst.
- **A layer for the mirror.** The layer is a number the page may use already, and all mirrored objects would have to
  be walked in every frame, because fields add meshes. A hidden object hides its children by itself.
- **Water as a feature of `TerrainMesh`.** One mesh less, but no water without a terrain and one level for all.

## 7. Phases

| phase | what | done when |
| --- | --- | --- |
| **A** — the clear water | sheet, `area`, swell, `height()`, ripple textures, refraction, absorption, foam, `causticsNode()`, `stir()`, `inFront()`, `wet`; guide section, catalog entry, specs, browser tests | the measures of §1 hold but for mirror and demo; WebGPU and WebGL 2 show the same lake |
| **B** — the mirror | `mirror`, `unmirrored()`, the sky colour without one, the mirror in a pause, two waters that see each other | the shore stands on its head at the right place in both renderers; the cost of copy and mirror is measured and stands in the guide |
| **C** — the demo, built | `shieldmaiden-ride` on `Water`, its ships on `height()`; the agent package of §9 | the preview of the demo looks as before, and its frame time is no higher |

Phase A needs nothing of `terrain.md`; the demo hands in its `Terrain`. The defaults of the look are
calmer than the demo's: it hands in its own `shallow` `'#1fc3b6'`, `deep` `'#1668ad'`, `absorption`
`[0.5, 0.115, 0.085]` and a `foam` of 1.25, its light through `light` and its haze through `finish`.

Settled: every effect runs under WebGL 2 as under WebGPU, in Chromium, Firefox and WebKit. The mirror over a field of
400 000 blades cost 1.9 ms at 1080p on a GeForce RTX 4070 Ti, and 0.2 with the field `unmirrored()`. Unverified:
what the copy costs on a GPU that draws in tiles, where it ends a pass and begins another.

## 8. Tests

- Specs: `height()` against the sines worked out by hand, and `level` with `swell: 0`; the sheet holds its rim
  inside `area`; `wet` and `area` against frustums that see and miss them, an empty `wet` and none; `stir()` beyond `stirrers` keeps the
  nearest and forgets all with the next frame; `inFront()` reaches a mesh in a nested group and one added later,
  and `forget()` and `dispose()` give the old order back; every refusal of §5; no allocation in a still frame.
- Browser tests, under WebGPU and WebGL 2: a striped bed shows through and is shifted by a tilted surface; it
  turns from its own colour to `deep` with the depth; foam lies on the shore and nowhere without a
  `ground`; an object beside the water leaves no ghost once it is `inFront()`; a red post stands on its
  head in the mirror, and an unmirrored one does not; the same picture through a plain stage, a stage with
  `createEmissiveBloom()` and a layer of a `StageDirector`, multisampled and not; no copy and no mirror pass
  while nothing is in sight; two waters.

## 9. Agent package

- **Catalog**: an entry for `Water`, "Good for" a lake, a sea to the horizon, a pond, a harbour, a flooded
  cellar; "Not for" a river with a slope, a waterfall, the view from under water, water in a flat 2D scene. The
  entry `shadows-and-reflections` names it for mirroring a whole scene.
- **`handRolled`**: `reflector(` and `new WaterMesh(`.
- **Skill**: a recipe "A lake in a landscape"; the recipe of `terrain.md` §9 links it.

## 10. Not built, and why

- **Rivers with a slope and waterfalls.** The mirror and the sheet are one plane. A river needs a mesh along its
  course and a flow, which is a feature of its own.
- **The view from under water.** The surface from below, the fog and the light shafts share nothing with the
  sheet but its waves.
- **A reversed depth buffer.** three's reflector writes its oblique clip plane for the usual depth; a cure would mean
  working the projection out anew inside its draw.
- **An orthographic camera.** The bending divides by the distance to the eye, and the clip plane of three's
  mirror is worked out for a perspective.
- **Waves that break, and water that things push aside.** The swell is a function of place and time, which is
  why the CPU can answer it.
- **Lakes that find their own shore.** Where water stands is decided by the ground and the level.
- **Floating.** `height()` gives a boat its place; how it tips and drifts is the page's.
