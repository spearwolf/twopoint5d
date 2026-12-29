# Proposal: sprite fields and impostor fields — standing scenery in chunks, models near, impostors far, endless

Status: **phases A to G implemented** — see the guide parts
["Fields: standing sprites in chunks: `SpriteField`"](../sprites.md#fields-standing-sprites-in-chunks-spritefield),
["Fields of your own models: `ImpostorField`"](../sprites.md#fields-of-your-own-models-impostorfield) with its subsections
["A wood out of Blender: `plantFrom()`"](../sprites.md#a-wood-out-of-blender-plantfrom) and
["The object under the pointer: `pick()`"](../sprites.md#the-object-under-the-pointer-pick), and
["Endless fields: `FieldSquares`"](../sprites.md#endless-fields-fieldsquares) with its subsections
["An endless forest around the camera"](../sprites.md#an-endless-forest-around-the-camera),
["The time budget and the order of the squares"](../sprites.md#the-time-budget-and-the-order-of-the-squares),
["Growing in and replanting"](../sprites.md#growing-in-and-replanting) and
["The options of the squares and what is refused"](../sprites.md#the-options-of-the-squares-and-what-is-refused)
in `docs/sprites.md`; held by the specs in `src/fields/` (`FieldSquares*.spec.ts`, `PlantingBudget.spec.ts`) and by the browser tests
[`sprite-field.test.js`](../../../twopoint5d-testing/test/sprite-field.test.js),
[`impostor-field.test.js`](../../../twopoint5d-testing/test/impostor-field.test.js),
[`impostor-field-plant-from.test.js`](../../../twopoint5d-testing/test/impostor-field-plant-from.test.js) and
[`field-squares.test.js`](../../../twopoint5d-testing/test/field-squares.test.js); phase E is the lookbook demo
`gale-wood` ([`gale-wood.astro`](../../../../apps/lookbook/src/pages/lookbook/demos/gale-wood.astro), its parts in
[`src/demos/gale-wood/`](../../../../apps/lookbook/src/demos/gale-wood/)); phase F is the lookbook demo `hacker-wood`
([`hacker-wood.astro`](../../../../apps/lookbook/src/pages/lookbook/demos/hacker-wood.astro), its parts in
[`src/demos/hacker-wood/`](../../../../apps/lookbook/src/demos/hacker-wood/), its assets generated under
`apps/lookbook/assets-src/hacker-wood/`); phase G is the recipe "Standing scenery over a wide ground" of the skill
`using-twopoint5d`, three rows of its table and the `handRolled` patterns of the catalog.

Where the build of phases A to G left the first draft, each stated now in the section named:

1. **With `passes` every chunk has a material of its own**: `FeatureSprites` refuses a material beside passes,
   so the field records the values of `setUniform()` and the textures of `setTexture()` and starts every chunk
   built later with them; `bindUniform()` binds on every chunk in both cases, since a binding lives on the
   sprites. Without `passes` the chunks share one material as drafted (§2.2, §3.1).
2. **A freed handle reads, and refuses every call**: `alive` is `false`, its accessors answer the last values
   of its sprite, and every write and every method call — one that only reads included — throws
   `SpriteField: the handle was freed — check handle.alive before writing` (§3.1).
3. **`clear()` overrides three's `Object3D#clear()`** and leaves a child the caller added (§3.1).
4. **Moves are made in `update()`**: a write across the border of a square marks the handle, and `update()`
   moves its sprite. A move that cannot be made leaves the sprite in its chunk, and `update()` throws a
   `RangeError` — several as an `AggregateError` — once the bounds and uploads of the frame are done; the
   next write moves it. What a chunk's `update()` throws keeps no other chunk from its upload and comes out
   with them (§2.4, §4.1).
5. **`forEachWithin()` counts a handle written into the circle before `update()` moves it**, and allocates one
   list per call (§3.1).
6. **More refusals than §5 drafted**: a place whose square lies outside the range the packed square key tells
   apart, `floor(x / chunkSize)` and `floor(z / chunkSize)` within [-2^25, 2^25 − 1]; a square that would hold
   more than 2^24 sprites, the bound a chunk grows to; `createInstance()` on a disposed field; options that
   hold `geometry`, `material`, `capacity`, `grow` or `maxCapacity` (§5).
7. **The field keeps a chunk of one sprite out of the scene**, built in the constructor: it refuses the options
   and checks every uniform and texture call in the words of `FeatureSprites` before any chunk exists, and
   answers `getTexture()` (§4.1).
8. **`update()` updates every chunk**, and each uploads only what was marked: the written handles stand in a
   dense list with a flag per handle rather than a set of chunks, so a frame allocates nothing (§4.1).
9. **Every attribute is static, not `position` alone**: a feature that is dynamic by default — `Fade`, `Flash`,
   `Rotation`, `Emissive` — would upload in every chunk every frame, and a frame without a write would not be
   free (§4.4). An attribute the caller names in `attributeUsage.dynamic` or `stream` keeps that usage; a raw
   write into a sprite of a chunk, past its handle, reaches the GPU only for such an attribute (§2.4).
10. **`chunks` answers a fresh frozen array per read**, and **`plant()` on a disposed field answers `[]`** once
    its arguments are checked (§3.1).
11. **Writes while near are a copy**: a handle writes the sprite, and while the object is near the field copies
    every instance attribute of the mesh kind from the sprite into its model instance, by name — the hand-over
    and every later write take the same path (§2.6, §4.1).
12. **The handle forwards the sprite's own accessors, limited to the names of the mesh kind's API**: `fieldNear`
    and the impostor's own attributes are not on it (§3.2).
13. **Moves and hides are found in `update()`**, by comparing the placement and `visible` of each object
    written to since the last call with the field's cache (§2.8).
14. **A hidden object (`visible` below 0.5) is never near** (§2.8).
15. **`texelZoom` defaults to 1**; `reach` beside `texelZoom` is refused; with `texelZoom`, `update()` refuses a
    camera that is no `PerspectiveCamera` and a call without a renderer; the field of view is
    `camera.getEffectiveFOV()`, so a zoom changes the reach (§2.8).
16. **The repick step is 5 % of the shortest near distance over the species at scale 1**,
    `min(reach · sheet.radius) / 20` (§2.8).
17. **A species' sprite field takes `extent = maxScale · (|sheet.center| + sheet.radius)`, times 3 with
    `shadow`** — a shadow up to two heights long, a sun above about 27°, stays inside the culled sphere;
    `maxScale` is the largest scale planted or written, at least 1, and `SpriteField#extent` can be set for
    it (§2.5, §4.3).
18. **`OnFieldChange` carries `{field, planted, freed, moved, hidden, written}`**: `hidden` every handle whose
    `visible` changed either way; `written` the species with a written handle whose placement and `visible`
    did not change in that frame — a handle that moved and wrote another value counts as moved only; a
    handle planted and freed between two updates is reported freed only. The event, its payload type
    `ImpostorFieldChange` and its listener interface `IFieldChange` live in `src/events.ts` (§3.2).
19. **Uniforms**: without `shadow`, the uniforms of the shadow pass are declared by no form and refused;
    values and bindings set on the whole field replay on a species added later; on a field without species
    a value or a source a form would refuse is refused at the call (§3.2).
20. **The pick runs over every object of the field**, from dense arrays of its sphere centres and radii, on
    the frames it picks again (§2.8, §12).
21. **A species without a near object hides its parts**: three's frustum lets an empty bounding sphere through
    where the origin of the field lies inside the view, so the parts are culled around the near objects and
    `visible` is off while there are none (§2.5, §4.2).
22. **The type parameter of `ImpostorField` is the list of `features`**, inferred as a tuple: a union of the
    features would collapse into `SpriteFeature` beside `wave()`, whose API is `object`, and the handle would
    lose the API of the others (§3.2).
23. **The shadow of a chunk costs two draw calls**: three draws the transparent, double-sided material of a
    shadow pass in two passes (§4.4).
24. **`update()` refuses a scale written through a handle** that is no finite number of 0 or more — the
    handle writes its sprite unchecked —, with a `RangeError` once the frame's work is done, as a refused move
    of a `SpriteField`: the object is kept out of the pick and its chunks keep their extent until a later write
    gives it a scale of 0 or more. `update()` also refuses a camera that is no three.js `Camera`, before a
    write is read (§5).
25. **Writes compare with `Object.is`**: `update()` finds a move or a hide by `!Object.is(sprite.value, cache[value])`,
    so a `NaN` written once is reported — and a `NaN` scale refused — once, not again at every later write to the
    object (§2.8, §5).
26. **The tilt rule** works on a copy's matrix in the local space of the field, taken apart by `Matrix4#decompose()`: a
    copy is tilted when its determinant is below 0 (a mirror), when its turned up axis leans from +Y by more than 0.5°
    or when its largest axis scale exceeds its smallest by more than 0.5 %. Its yaw is the twist of the quaternion
    about +Y, brought into (−π, π]; its one scale is the mean of the absolute axis scales, for a straight copy and for
    one `straighten: true` stands upright alike. A copy scaled to 0 on every axis is straight, scale 0, yaw 0 (§3.3).
27. **Three forms of object** are read (`copiesOf()`): an `InstancedMesh` — one part —; a `Group` of
    `InstancedMesh`es of one `count`, each at the group's origin unturned and unscaled as `GLTFLoader` builds them — a
    part each, the copies read off the first —; an `Object3D` of plain `Mesh`es without children sharing one geometry
    and one material — one part, each child a copy. Anything else is refused. The world matrices are refreshed first,
    and a matrix with a number that is not finite is refused (§3.3).
28. **A species `plantFrom()` adds is named after the object**: an empty name is refused, a name taken is refused with
    the hint to name the species in `species`; its parts are the geometries and materials of the copy's meshes and
    its sheet `bakeImpostor(renderer, model, options.bake)` of a `Group` of plain `Mesh`es of those parts, built for the
    bake and dropped after it. The field owns that sheet and disposes it in `dispose()`; `bake` beside `species` is
    refused; `renderer` is read only where a bake runs (§3.3, §3.4).
29. **Parts differ from a named species** when their count differs from the count of its model meshes, or part by part
    the vertex count or the index count does (§3.3).
30. **The tilted copies are one `InstancedMesh` per part**, named `twopoint5d.ImpostorField.tilted`, children of the
    field in its local space, with the geometry of the part and the source material of the species for that part where
    `addSpecies()` had `materials`, the part's material otherwise. `clear()` and `dispose()` take them out of the field
    and dispose them — which frees only their own `instanceMatrix` —, so a field planted anew keeps no half of the old
    planting (§4.3, §3.2).
31. **The warning is written once per field** through `console.warn`, only where `straighten` is left out and a call
    brought tilted copies. Its list names `sway` for a `wave` feature and the `name` of every other feature, then
    `shadow` with `shadow: true`, then always `handle`; one copy is singular (§3.3, §5).
32. **`plantFrom()` is `async`, so every refusal rejects**: it checks the options, reads the copies, checks the species
    and works out every place before anything changes. A bake follows; a field disposed meanwhile, or a species of that
    name added meanwhile, disposes the baked sheet and resolves `[]` or rejects; a refusal of `addSpecies()` disposes
    it and rejects. Then it plants the straight copies, builds the tilted meshes, warns and takes the object out of
    its parent (never disposing it) — also where every copy was tilted. A refusal of `plant()` itself leaves a species
    `plantFrom()` added in place. The answer is the handles in the order of the copies, tilted ones left out unless
    stood upright (§3.3, §5).
33. **`pick()` runs over every object**, from the dense sphere arrays of the object cache, not over the chunk spheres
    first as drafted: a chunk's sphere is set only in `update()`, the object spheres at every plant, and the loop is
    that of the near pick (deviation 20). It sees each object where the last `update()` read it, or where it was
    planted since (§2.9, §12).
34. **The exact test of a pick is three's `Mesh#raycast()`** on a scratch `Mesh` per part: a geometry that shares the
    `position`, the `index` and the `drawRange` of the part's model geometry with bounds of its own, the material the
    part is drawn with — so its `side` counts —, placed as the built-in mesh placement places it. The ray stays in world
    space; `point` and `distance` are world space, `distance` from the ray's origin. Near and far objects are tested
    alike, the model at rest at the object's place (§2.9).
35. **Not hit**: an object whose `visible` lies below 0.5, one of a refused scale and one of scale 0. `pick()`
    refreshes the field's world matrix, allocates — it is for a click, not every frame — and answers `undefined` once
    disposed. A ray is an object whose `origin` and `direction` are three.js `Vector3`s; a coordinate that is not
    finite and a direction of length 0 are refused (§2.9, §5).
36. **The browser test builds its `.glb` at test time**: `GLTFExporter` registers its `EXT_mesh_gpu_instancing` writer
    by default and writes an `InstancedMesh` as a node with the extension, and `GLTFLoader` reads it back; no binary
    file, no generator, no LFS, and the test asserts the extension is in the file (§10).
37. **A copy scaled to 0 on one or two axes** — not all three — is tilted; its scale is the mean of the column
    lengths, its yaw read off its X column, else its Z column (§3.3).
38. **On a disposed field `plantFrom()` resolves `[]`** once the options, the copies and the species are checked, before
    the parts are compared, and leaves the object in its parent: a disposed field holds no model meshes to compare
    with (§3.3, deviation 32).
39. **Refusal messages count** copies, meshes and parts from 0 (§5).
40. **`createTile()` answers the square at once, never `noTileCapacity`; planting happens in `PlantingBudget#update()`.**
    `Map2DTileRenderer` warns once on `noTileCapacity` in words meant for a full `TileSpritesGeometry`;
    `RectangularVisibilityArea` hands new tiles row by row from a corner, so the camera's own square would come
    last; a `replant()` plants squares the renderer already holds, outside any `createTile()`; and the dissolves
    need a call per frame anyway. Map2D still decides which squares exist (§2.10, §3.5).
41. **`PlantingBudget#update(seconds)` is the one frame call**, after `map.update()` and before the fields'
    `update()`: it opens `ms` for the frame, advances every grow-in and replant dissolve of the factories that
    share it by `seconds`, then plants. A factory without `budget` builds its own of 3 ms. The dissolves and
    `destroyTile()`'s free are outside the budget (§3.5).
42. **Nearest first:** a factory plants the pending square whose middle lies nearest to a point, found by a linear
    scan: the focus of `setFocus(x, z)` — a point in the field's local space, two private numbers and a flag, so a
    call per frame allocates nothing — while one is set, else the middle of the bounding box of all squares it
    holds, planted and pending; `clearFocus()` goes back to that middle. The point is worked out once per frame, at
    the first square the frame looks for, so a change a callback makes mid-frame — a `createTile()`, `destroyTile()`
    or `setFocus()` from inside `init`, `onFree` or the places function — applies from the next frame. Under a
    `RectangularVisibilityArea` around the camera the middle is the camera's square and needs no focus; under
    `CameraBasedVisibility` the squares held reach towards the horizon and the middle lies out in the view, so the
    page sets the focus to the camera's `x` and `z` every frame, which also gives a replant its `from` (decision
    51). `setFocus()` refuses an `x` or a `z` that is not finite with a `RangeError` and keeps the old focus; after
    `dispose()` both calls do nothing. A started `Scatter` job keeps its turn until its square is planted, so a
    factory holds at most one job grid. A factory with nothing pending ends its share of the frame at once, without
    a scan over the squares held (§3.5).
43. **A step** is one call of the places function, one `ScatterJob#step(deadline)` or one plant of a square;
    `performance.now() < deadline` is checked before each, so no frame passes its budget by more than one step —
    one grid row for a `Scatter`. Places worked out when the deadline has passed wait for the next frame's plant
    (§3.5).
44. **Factories of one budget take turns going first**, one further each frame in the order they joined, so a
    forest's squares do not starve its grass. `update()` loops over a copy of the factories taken at its start
    and skips one that left meanwhile (§3.5).
45. **The grid check reads the size only:** `createTile()` compares `tileCoords.view.width` and `.height` with
    `field.chunkSize`; `xOffset` and `yOffset` do not show in the tile coordinates, so TSDoc and guide require 0
    and nothing checks it — narrower than §3.5's "refuses another grid".
46. **`addToNode()` and `removeFromNode()` do nothing:** the field stays where the page put it, its places in its
    local space. Under a `RectangularVisibilityArea` the renderer node moves with the view center, so a field put
    in it would scroll; the page sets `map.centerX` and `centerY` to the camera's x and z in the field's local
    space (§3.5).
47. **Square records are internal:** the factory signatures type a tile as `object`; `destroyTile()` and
    `updateTile()` of an object that is not one of this factory's squares do nothing (§3.5).
48. **Places of an `ImpostorField` carry `species`**, every place of a square checked before any is planted; they
    are planted species by species in the order the species first appear, `init` called in the order of the
    places. The refusal lists the species through the internal `ImpostorFieldInternals.speciesNames()` (§3.5).
49. **`{scatter, species?}`:** `species`, a list of names, keeps the places of those species, so one
    undergrowth's grass and lanterns go to two fields (§8 plants three: trees, grass and lanterns). Each factory
    works its own job, so two fields of one scatter work its squares twice. The constructor takes places through
    three overloads — a function, `{scatter, species?}` and the union `FieldSquaresPlaces` — and `replant()`
    takes the union. A factory built from `{scatter}` is replanted from a `{scatter}` only: the `{scatter}`
    overload types `init`'s place as `ScatterPlace`, which a function's places are not, so `replant()` refuses a
    function there with a `TypeError` before anything changes. A factory built from a function may be replanted
    from either, since a `ScatterPlace` is a place (§3.5, §2.10).
50. **`growIn` is self-contained:** with `growIn`, the factory writes `dissolve = 1` on each new handle before
    `init` and runs it linearly to 0 over `growIn` seconds, overwriting what `init` wrote to `dissolve`; the
    frame that plants leaves 1. A page that sets `growIn` and forgets the 1 would see nothing grow in, one that
    sets the 1 without `growIn` nothing at all, so §2.10's "init may set `dissolve = 1`" is replaced. `growIn` on
    a kind without `Dissolve` is refused; `growIn: 0` dissolves nothing in and writes no `dissolve = 1` (§2.10).
51. **`replant(places, {seconds, from?})`:** `from = {x, z}` in the field's local space, by default the focus of
    `setFocus()` while one is set, else the middle of the squares held (decision 42); a `from` that is no object is
    refused with a `TypeError`. Each object dissolves from the `dissolve` it holds to 1 over `seconds / 2`, starting
    after `seconds / 2 · d / dMax` (`d` its foot's distance from `from` on the ground, `dMax` the farthest; delay 0
    when `dMax` is 0). A square whose last object is gone is freed, `onFree` first, and planted anew from the new
    places through the budget, dissolving in over `growIn` where given, else over `seconds / 2` — a fade-in that
    comes out 0 plants without a dissolve-in. Without `Dissolve`, and with `seconds` 0, every square is freed at
    once. Pending squares and a started job are dropped and planted from the new places, and squares whose places
    failed are re-pended, so every square ends with the newest places; objects already dissolving out keep their run
    (§2.10).
52. **Errors in a frame's work** — a places function or a `Scatter` step that throws, an answer that is no list, a
    refused place, what `plant()` refuses, an `init` or `onFree` that throws — leave the frame's other work going
    and come out of `PlantingBudget#update()` once it is done, several as an `AggregateError` ("more than one
    step of the frame failed"), as `SpriteField#update()` does (deviation 4). A square whose places failed stays
    empty and is not tried again until the map hands it in anew; one whose `init` threw stays planted.
    `destroyTile()` frees every handle of its square even when `onFree` throws, then throws. The `onFree` errors
    of a replant that frees at once (`seconds` 0, or a kind without `Dissolve`) come out of `replant()`; those of a
    square freed after dissolving out, out of `PlantingBudget#update()` (§5).
53. **An `init` that disposes the factory or the field, or frees its square**, leaves the remaining handles of
    that square without `init`: dead handles are skipped (§3.5).
54. **Lifecycle:** `new FieldSquares()` refuses a disposed field (`docs/resource-lifecycle.md` §3) through the new
    internals `SpriteFieldInternals.isDisposed()` and `ImpostorFieldInternals.isDisposed()`. `dispose()` frees
    every object it planted (`onFree` first), drops its pending squares, job and dissolves and leaves its
    budget; afterwards `createTile()` answers `undefined`, `destroyTile()`, `updateTile()`, `update()` and a
    second `dispose()` do nothing and `replant()` throws. A field disposed under its squares plants nothing and
    its handles are dead, which the free and the dissolves pass over; so does a handle the page freed. A handle
    the page moved into another square goes with the square it was planted for. `PlantingBudget` holds no
    resource and has no `dispose()` (§3.5).
55. **`PlantingBudget#update(seconds)` refuses** seconds that are negative or not finite with a `RangeError`: a
    frame loop's delta is not one of the layout measures of `AGENTS.md` that fall back silently (§3.5).
56. **A place outside its square** is planted where it says and freed with the square it was planted for;
    nothing checks it (§3.5).
57. **The skill gets one row now**, as step 3's features did, and the roadmap's step 6 says the rows of steps 3
    and 4 are in (§7 row G).
58. **Trees in squares of 120 m (`TREE_SQUARE`), the undergrowth in squares of 60 m (`UNDERGROWTH_SQUARE`)**, not
    in the same squares as §8 drafted: a budget step is one square's `plant()` with its `init`s and cannot be cut
    (decision 43), so a square of 120 m with some 10 000 tufts would be one step of several milliseconds — the
    hitch §8 forbids; 60 m quarters it (§8).
59. **The undergrowth is three `Scatter`s — grass, flowers, lanterns —**, each field fed `{scatter}` whole, its
    species the frame names of the atlas. No square is worked twice, so the shared cache of the places of a square
    is not built: the case it was for does not arise when each layer has its scatter, and flowers in clumps want a
    density of their own anyway. The inner jobs of `avoid` and `around` repeat the squares of the trees,
    cheap at their spacing (§12, §8).
60. **The trees** are `new Scatter({seed, density: {scale: 180, octaves: 3, clearings: 0.25, fn: (x, z, d) =>
    d * clearance(x, z)}, groves: {size: 60, mix: 8, species: {tree_corkscrew: 0.3, tree_lantern: 0.2, tree_knot:
    0.25, fir_spire: 0.25}}, spacing: [4.5, 12], scale: {range: [0.8, 1.2], byAge: true}})` — the shares, the
    least distance and the scale range of the wood before the fields (`treeScatter()` in `gale-wood/places.ts`)
    (§8).
61. **The undergrowth**, all three `avoid: {scatter: trees, radius: 0.8}`, seeded `UNDERGROWTH_SEED` 20261219, +1
    and +2, the same across replants, so a replant moves a plant only where the trees moved: grass
    `density: {scale: 40, octaves: 2}`, `under: {scatter: trees, shade: 0.6}`, `spacing: [1.1, 2.4]`; flowers in
    clumps, `density: {scale: 14, octaves: 2, clearings: 0.55}`, `under: {scatter: trees, shade: 0.8}`,
    `spacing: [0.7, 1.6]`; lanterns `density: {fn: () => LANTERN_BACKGROUND}`, `around: {scatter: trees, from: 1.2,
    to: 3, weight: 0.5}`, `spacing: [2, 4]`. The background of the lanterns is 0.002, not the 0.04 the plan first
    named: §8 gathers the lanterns at the trunks, and at 0.04 the even background swamped the ring in a sparse
    wood — 32 % of the lanterns stood within 3 m of a trunk, at 0.002 81 to 89 % over two seeds. Every kind takes
    `scale: {range: UNDERGROWTH_SCALE}` (`[0.75, 1.25]`, exported from `places.ts`), and a plant's height is
    `low + (high − low) · (scale − 0.75) / 0.5` with the `low` and `high` of its kind, both derived from that
    constant (§8).
62. **The lane** is a circle of 450 m radius about (450, 0) — through the clearing at the origin, out to 900 m and
    back —; `clearance(x, z)` is 0 within 12 m of it and rises smoothly to 1 over 8 m, the clearing a disc of 14 m
    with an edge of 6 m, the smaller of the two counting. Written with `+ − × /` and `Math.sqrt` alone, as
    `src/scatter/` is (`natural-scatter.md` decision 14), so every engine answers the same places (§8).
63. **The flight** is `flightRoute()`: 48 poses round the lane, `ease: 'linear'`, a loop of 150 s (about 19 m/s);
    the eye at 5 m in the lane, climbing to 38 m over the far half of the loop and down again, the look running
    ahead along the route. The chord between two poses strays under 1 m from the circle, inside the lane (§8).
64. **The holds go:** `REACH`, `clampToReach()`, `MAP_REACH`, the clamp of the map and its `maxTargetRadius`.
    The floor, the ceiling and the nearest, farthest and flattest map stay: they keep the camera off the ground
    and under the sky, not in the clearing. A join of the flight from far away glides straight to the nearest pose
    (§8).
65. **One `PlantingBudget` for the four factories**, 12 ms a frame (`LOAD_MS`) until the wood first stands, then
    3 ms (`RUN_MS`): the status line stays up until the wood first stands, so the first fill happens behind it,
    and settles within the 30 s of the preview generator. A replant runs at `LOAD_MS` from the click until the
    budget settles, then back at `RUN_MS`: at 3 ms the refill took about 6.5 s, at 12 ms about 3.7 s (headless
    Chromium). `PlantingBudget#ms` is settable for it (§3.5, §8).
66. **`PlantingBudget#settled`** tells when the wood stands: no square handed in waits for its plant, no job runs,
    no dissolve runs. The page switches to `RUN_MS` and lets the preview be taken from it (§3.5).
67. **`replant(…, {reach})`:** an object's wait is `seconds / 2 · min(1, d / reach)`, `reach` by default the
    farthest object. Layers of different extent — trees out to 750 m, grass to 210 m — stagger alike only with one
    `reach`; with `d / dMax` a flower would leave long after the tree beside it. `gale-wood` passes
    `{seconds: 0.8, reach: 160}` and `growIn` 1.5 s on all four factories (§2.10, §3.5).
68. **The grass lists `Dissolve`** and grows in like the rest: a square of grass popping in at the camera is the
    hitch §8 forbids, and the replant swaps every layer. With `Dissolve` the grass and the flowers are the same
    kind, so they share one sprite kind (§2.10, §8).
69. **The replant button replants all four layers** from the camera (`from` the x and z of the view): the
    undergrowth follows the density and the places of the trees, which a new seed of the trees changes everywhere
    (§2.10, §8).
70. **The trunks for the folk:** `gale-wood/trunks.ts` holds the outlines of the trunks and `NearTrunks`, which
    gathers the trunks within 30 m of the camera through `forEachWithin()` — again once the eye moved 2 m or the page
    noted an `OnFieldChange` with planted or freed objects; a dissolve's `written` alone does not regather. A folk
    dissolves with the handle of its tree, whole once the tree is freed, and follows the tree the latest gather
    holds at its place, so a tree planted anew where the old one stood is the one it dissolves with (§8).
71. **The line of numbers** counts trees and plants through `init` and `onFree` counters and the models through
    `forEachNear()`; nothing else reads every object (§8).
72. **Shadows:** `new GroundShadowMap({mapSize: 2048, nearHalf: 32, middleHalf: 192, farHalf: 1024, endless:
    true})` with the forest added, the field's `shadow` off; `groundShade()` on grass, flowers, lanterns and folk
    with `groundShadeDarkness` 0.45 (`SHADOW_DARKNESS`); the ground multiplies its lit colour by
    `1 − SHADOW_DARKNESS · shadeAt(positionWorld.xz)`, so ground and grass darken alike (§8).
73. **Patches of light** on the trees (`features`, both forms), grass, flowers, lanterns and folk — the folk beyond
    §8's list, since a folk in a patch would stand bright on darkened grass —, and on the ground through
    `lightPatchesAt(positionWorld, field.species(…).uniforms)`. `lightPatchesSpeed` stays at its default and is not
    tied to the wind slider: the drift is speed times time, so a changing speed would jump every patch; under
    reduced motion it is 0, one jump when the preference changes. At the default `lightPatchesShade` 0.65 the
    patches hardly read, so the visual check set every field to `lightPatchesShade` 0.55 (`PATCHES_SHADE`,
    `1 − SHADOW_DARKNESS`: a patch as deep as the shadow of a tree) and `lightPatchesScale` 40 (`PATCHES_SCALE`, a
    patch spanning a few crowns) (§8).
74. **The ground follows the camera**: the plane's x and z are the view's every frame, its texture reads
    `positionWorld`, so nothing swims; the sky follows as before (§8).
75. **Ambient occlusion is cast by rays in Blender's Python** (`mathutils.bvhtree.BVHTree` over the tree's own
    triangles), not baked by Cycles: deterministic on any machine, no GPU, `trees.glb` the same byte for byte over
    two runs. Per vertex 32 fixed directions on the hemisphere about its normal (a Fibonacci spiral), rays out to
    3 m from the vertex lifted 1 cm along its normal, the ground plane counting as a hit; the vertex colour times
    `1 − 0.6 · hits / 32`. The generator's check that the foot of a trunk is darker than its band at 1.8 to 2.5 m
    leaves out `fir_spire`, whose boughs shade the whole trunk alike (0.327 against 0.327); the fir is occluded
    as the others are (§8).
76. **The wind:** `windAt(strength)` for the trees, `windAt(strength, {amplitude: [0.08, 0.5]})` for grass, flowers
    and lanterns; the leaves take `rate = 0.15 + (70 − 0.15) · eased` and `speed = 0.5 + 4.5 · strength` — the
    numbers of `wind.ts`, which goes. The direction `[0.8, 0.6]` is a constant of the page, handed to the forest,
    the undergrowth, the folk and the leaves (§8).
77. **The impostor field:** `features: [wave({weight: 'height', axis: 'wind'}), Dissolve, LightPatches]`,
    `spriteFeatures: [impostorLight({shade: woodShade})]`, `chunkSize` 120, `nearLimit` 120, `texelZoom` 1.5; the
    models lit by the page's `woodShade` materials through `addSpecies(…, {materials})`, `waveHeight` per species,
    `dissolveScale` per form (§8).
78. **`Cameras#view` is a `PerspectiveCamera`**: the rig's camera is the perspective camera of a
    `CameraProjection`, and `ImpostorField#update()` with `texelZoom` refuses any other (§8).
79. **The metadata** names what the page constructs or calls: the tags gain `ImpostorField`, `SpriteField`,
    `FieldSquares`, `PlantingBudget`, `Map2D`, `Map2DTileRenderer`, `RectangularVisibilityArea`, `Scatter`,
    `GroundShadowMap`, `groundShade`, `LightPatches`, `lightPatchesAt`, `windAt` and `defineFeature`, the
    `AxisBillboardPlacement` the kinds list in place of the factory `axisBillboardPlacement`, and lose
    `ImpostorSpriteKind`, `Visible`, `FeatureSpritesMaterial`, `FeatureMeshes`, `defineMeshKind` and
    `InstanceScale`; the new tags join the "Sprites" category of `tag-categories.json`, and the catalog's
    `demos` follow (§8).
80. **The visual check tuned numbers only** — the patches of decision 73; the constants of `places.ts` and
    `lane.ts`, `SHADOW_DARKNESS`, `LOAD_MS` and `RUN_MS` stayed. Two finds outside the numbers were fixed on their
    own: the haze read only the row of the hills' foot under it, a dark band with pale streaks along the horizon
    seen from 38 m, and now fades into the even blue of the haze under the foot of the painted hills; and a folk
    follows the newest handle of its tree (decision 70). Measured against §8's measures: 30 s of flight at 60 Hz
    with the largest frame interval 1.01 times the median; the draws over one loop between 198 and 254, the
    largest 1.08 times the median and each far under the chunks plus the near model parts; the chunks of all fields
    at the origin (809), some 3 km out on foot (811), back at the origin (809) and on the map 3.6 km out (833) (§8).
81. **The grid of the floor glows under the bloom through its material's own `emissive`**:
    `createEmissiveBloom()` gives its `emissive` output the default `vec4(emissive, output.a)`, `emissive` being
    three's TSL property that a `NodeMaterial` fills from its `emissiveNode`, or a lit material from `emissive ×
    emissiveIntensity` and its `emissiveMap`, zero where a material sets none — three's own selective bloom reads
    it, and a mesh of one's own glows without a page `mrtNode`. The demo's floor is
    a `MeshBasicNodeMaterial` with an `emissiveNode`, cast as `MeshBasicNodeMaterial & {emissiveNode: Node | null}`:
    `@types/three` declares no such member though three reads it on every node material, and a
    `MeshStandardNodeMaterial` would be lit by the scene's lights, which the demo's `colorNode` does itself (§12, §9.2).
82. **`plantFrom(renderer, object, {materials})`** takes the source materials of the species it adds, one per part
    in the order of the object's meshes or one for all, as `addSpecies()` takes them; refused beside `species`, as
    `bake` is, and checked against the parts before the bake — so a field lit by `impostorLight({shade})` has models
    lit by the same function in one call per species (§3.3, §9).
83. **One `.glb`, `hacker-wood.glb`**: the top-level nodes `mawtree`, `clawtree`, `hollowtree`, `skullstalks` — each an
    empty of Blender whose children share one mesh, exported with GPU Instances, so `GLTFLoader` builds one
    `InstancedMesh` of that name, or a group of two where the mesh has two materials. Painted: the materials `bark` and
    `bone` carry a picture and a normal map each, the vertex colour tint and occlusion. The file, the pictures beside it
    and their checks are documented in `apps/lookbook/assets-src/README.md`, "hacker-wood" (§9.2).
84. **Four species, designed anew**, torn black bark and old bone: `mawtree` (120 copies, two of them tilted; a skull
    between its roots, eyes and a maw in its trunk), `clawtree` (2 300, the mass of the wood), `hollowtree` (420, one
    tilted) and `skullstalks` (400, two tilted), seeded 20261222 on a disc of 95 m, none in the clearing of 7 m, a wall
    out to 30 m and thinner behind it. Each has a least gap and a lane clearance of its own; **two neighbours of
    different species stand at least the mean of their two gaps apart**, a rule the plan left open, and the generator
    checks it (§9.1, §9.2).
85. **Five tilted copies, `straighten: false`**: two mawtrees, a hollowtree and two skullstalks leaning 10° to 16°, 4
    to 10 m off the lane, drawn with the species' `materials`, without handle, glitch or shadow; a click on one
    finds the tree behind it. A console warning in a showcase reads as a fault, so the demo keeps them as they lean
    (§3.3, §9.3).
86. **One light for everything, `NightLight` of the page**: a violet shade, a hard moon in two steps at elevation 30°,
    azimuth 135°, a cold edge against the moon, and four lamps — the hacker's screens and up to three serpents — that
    fall off with the distance. The impostors take it through a colour stage of the page at `ColorOrder.Light`, which
    reads `frame.impostor.normal` and the place of the fragment: `impostorLight({shade})` hands a shade no place, and a
    lamp needs one. The models take the same function in the `colorNode` of a `MeshBasicNodeMaterial`, the floor, the
    thicket and the hacker as well. That material reads the vertex colour itself and leaves the `vertexColors` flag off:
    three r188 multiplies by the vertex colour once more for the flag. The page turns `normalScale.y` of the loaded
    materials over: `GLTFLoader` does so for a mesh without tangents, but twice for one with GPU instances, which leaves
    the relief inverted (§9.2).
87. **What glows in a painting is found by its colour**: the feature `screenGlow()` of the page takes the hot pink of a
    painted screen out of the light, scrolls rows of code over it and writes it as emission, on the hacker's monitors
    and on the old ones in the thicket alike, so no mask picture is needed (§9.2).
88. **The field:** `features: [Glitch]`, `spriteFeatures` the light, `chunkSize` 48, `nearLimit` 260, `texelZoom` 1.2;
    one `plantFrom(…, {straighten: false, materials, bake: {views: 12, cellSize: 128}})` per species behind the
    status line; `glitchHeight` per species the top of its geometry's box (§3.2, §9.3).
89. **A `GroundShadowMap`, 2048² with the halves 16, 44 and 110 m, no planar shadow**: a thicket stands on the floor and
    takes the shadow of the trees at its foot, and the painted floor multiplies it into its moonlight, which a planar
    shadow over the floor could not. Trees throw no shadow on each other: an impostor cannot; the occlusion in the vertex
    colour and the mist stand in for it (§9.3).
90. **The floor is painted**: a plane of 400 m, leaves over cracked mud, each tile laid twice, the second turned and
    wider, mixed by noises so that no repeat shows; relief from the normal maps under the low moon; stains; pools that
    mirror the sky; and the grid of neon lines, which shows only where the mud lies bare. The light of the screens runs
    along the floor and is **cut into rays by the 24 trunks nearest to it**, worked out per fragment from their feet and
    radii, set again while a tree glitches (§9.2).
91. **The mist begins behind the hacker**, 15 m from the camera, a bank of it lies on the ground, it takes the colour of
    the sky it hides — so a tree against the moon stands before a bright one — and holds the pink of the screens around
    them. From 5 m on, as first built, it washed the shadows out of the clearing (§9.2).
92. **The camera lane**: `r(θ) = 13 + 3 sin 3θ` (10 to 16 m), height `1.7 + 0.4 sin(2θ + 0.7)`, one round in 96 s,
    looking 2.3 m up over the hacker, so the trees behind loom; `laneDistance()` is the distance to the closed polyline of
    720 points that the generator and the page share. The polyline cuts the curve by a fraction of a millimetre, so the
    spec holds a point of the lane within 0.01 m of it, not 10⁻⁶ (§9.1).
93. **A drag pulls the picture**: a press and drag turns the view by a yaw (±π) and a pitch (±1 rad) the way a
    panorama is grabbed — dragged right, the view turns left —, not the pointer-lock mouse-look of `gale-wood`, a
    different gesture; 4 s after the last drag it eases back over 2 s. A press that moved more than 6 px is no
    click (§9.1).
94. **The hacker is one painted sprite**, 6.4 m wide with the monitors, that turns to the camera about its upright axis:
    it breathes, its screens run, and a call opens two green eyes in the dark of the hood and lets the serpents out.
    Under reduced motion it holds still (§9.1, §9.2).
95. **The characters** are printable ASCII out of *Share Tech Mono* (SIL OFL 1.1), rasterized anti-aliased into
    `glyphs.png` and `glyphs.json` under the face name `hacker-wood-glyphs`, its `OFL.txt` beside them;
    `BitmapFont.parse()` reads them into glyphs and an atlas, and a lookbook spec checks the parse, so the generator
    needs no built library. Drawn by one `FeatureSprites` of billboards with `Emissive`, under
    `createEmissiveBloom({strength: 1.1, radius: 0.45})`. **Their emission falls near the camera**, to 0.12 of it within
    1.6 m, smoothly from 8 m, or the bloom of a body right before the eye washes the frame green (§9.2, §9.3).
96. **The characters fly as serpents, their motion the demo's own, on the CPU**: three to a call, each a head — skull,
    jaws, eyes, fangs, a tongue — and a body of 84 points 0.12 m apart, three glyphs about each. The body follows the way
    its head took: it weaves towards the visitor, rears up, and strikes past the shoulder from 3 s on. Each carries a
    light, so trees, floor and thicket turn green as it passes. A glyph is gone within 0.45 m of the camera, so none meets
    the near plane while it shows (§9.3).
97. **Calls come** 2.5 s after the wood stands, then every 9 to 14 s; the panel's `fire` calls at once; a call
    already running is not doubled, a long frame fires at most one. Under reduced motion
    none comes, and switching it on clears the serpents in flight and their light (§9.1).
98. **A click glitches a tree away**: `pick()` of the ray under the pointer through the camera the stage draws
    with — fitted to the canvas, so the pixel under the pointer is its own —; a hit already glitching is ignored.
    `glitch` runs 0 → 1 over 0.5 s, the tree stays gone 0.15 s, moves by `setPosition()` with the place's `yaw`,
    and runs back over 0.5 s; its handle stays the same (§9.1).
99. **The free spot in view** comes from `findPlace()` of a `Scatter` of the wood's ground (none on the hacker's side of
    the lane, on the lane or at the rim). The search aims 19 m past the hacker along the flattened view, the first rows
    behind the lane, at most 34 m ahead, and 9 m ahead when the camera looks away from the hacker;
    the aim is moved sideways and along by a draw from the tree's own spot, so trees glitched one after another
    spread over the view. Every spot keeps the moved tree's lane clearance and 2.5 m off the camera's line to the
    hacker. The stages, each tried before the next: within 12 m of the aim a spot in the frustum, at least 4 m from
    the camera, that keeps **the mean of the two species' gaps** to every neighbour, the tilted copies included —
    the planting rule of decision 84 — and that no nearer tree hides; the same with the scatter's spacing of 1.6 m
    as the only gap, since the wood as planted seldom leaves a mawtree its 6 m in view; within 20 m of the tree's
    own spot with the gaps of the first stage, without the view test; failing all, it glitches back where it stood.
    The occlusion test casts `pick()` from the camera to the spot 1.5 m up and refuses a hit more than 1.5 m before
    the spot; the moved tree still stands at its old spot, so the ray looks on past it. It runs last, over a spot
    that passed every other test, since `pick()` walks the whole field (§9.1).
100. **The preview** holds the camera 52 s into its round and is taken in the first frame in which the serpents of the
    first call have reared up. A visitor arrives 19 s into the round: in both places nothing stands between the camera and
    the hacker (§9).
101. **The line of numbers**: trees, models, plants, draws and triangles every 0.25 s; the panel holds `fire` and `circle`;
    the status line stays up while the sheets bake, and a failed load names the file (§9).
102. **The metadata** names what the page and its modules construct or call, and the catalog entries
    `impostor-field`, `sprite-field`, `ground-shadow-map`, `glitch`, `bitmap-fonts`, `emissive`, `bloom`, `scatter` and
    `writing-a-feature` list the demo; no new tag category (§9.4).
103. **The measures, taken on 2026-12-22** in Chromium under WebGPU at 1600 × 900, the painted wood: over 30 s of flight
     the median frame interval 16.7 ms, the largest 19.9 ms, the draws between 109 and 127; at a held pose 121 draws, and
     still 121 with 1 000 more `clawtree`s planted. The same poses under WebGL 2 show the same picture. Switched on while
     serpents flew, `prefers-reduced-motion` had taken them and their light within 0.3 s, the camera stood, and a click
     still glitched a tree; a click on the hacker reached the tree behind (§9.4).
104. **The look was replaced on 2026-12-22**: the first build — smooth vertex colours, a modelled figure, a ball of
     characters, a floor made in the shader — read as plastic and gave its shadows nothing to fall on. Decisions 83 to 101
     state the painted wood that stands; its design is
     [`2026-12-22-hacker-wood-horror-design.md`](../../../../docs/superpowers/specs/2026-12-22-hacker-wood-horror-design.md)
     (§9).
105. **The skill gets a recipe of its own, "Standing scenery over a wide ground"**, named for what the fields need — many
     standing objects of a few models — and not for the forest its code grows; a town plants places of its own:
     `Scatter`, `ImpostorField`, `SpriteField`, `GroundShadowMap`, the wind and the endless field in the order they are set
     up. "Your own 3D models with the sprite features" stays the recipe of `FeatureMeshes` (§7).
106. **A raycaster is hand-rolled where it tests objects**: `pick(raycaster.ray)` needs a `Raycaster`, so the patterns of
     `sprite-picking` and `pick-targets` look for `.intersectObject(s)(`, not for `new Raycaster` (§3.4).
107. **"A forest in patches" of the guide plants a `SpriteField`** of `ImpostorSpriteKind`: a guide that keys patches by
     `floor(x / size)` by hand recommends what the field takes off one's hands, and a pattern cannot hit recommended code.
108. **`FieldSquares`, `GroundShadowMap`, `LightPatches`, `windAt()` and `Glitch` have no `handRolled` pattern**: the line
     that tells a hand-rolled endless field, `performance.now() < deadline`, stands in the guide for a page without a map,
     and the others have no line that tells them from ordinary code.
109. **The patterns see `new THREE.X` as well as `new X`**, and the check that keeps them off recommended code reads the
     skill beside the guides (`scripts/catalog/handRolledGuides.test.mjs`).

## 1. Goal

A forest, a meadow, a field of rocks, the scenery of a level: thousands of standing things, cut into
squares of the ground so that only the squares in view are drawn and only the squares written to are
uploaded. The trees among them are drawn as the model itself near the camera and as an impostor sprite
far off. Today a page builds all of it by hand, and both lookbook demos that need it write it again:
`palm-grove` (`Grove.ts`, `nearPalms.ts`) and `gale-wood` (`Forest.ts`, which imports `NearPalms` from
the folder of `palm-grove`, and `Undergrowth.ts`). Each cuts its sprites into chunks of 120 m and sizes,
bounds and uploads them; each picks the near trees, hands them over between a sprite in its chunk and an
instance of a `FeatureMeshes`, writes the place into both forms, copies what else a tree carries
(`gale-wood` copies `dissolve` by hand), and keeps the bounding spheres of the parts in step.

Two layers take that over, each built once with its edge cases:

- **`SpriteField`** — standing sprites of one kind in chunks: grass, flowers, lanterns, rocks as
  billboards, impostors. **The chunks are the field's, never the page's.**
- **`ImpostorField`** — standing objects of one's own models, each drawn as a model near the camera and
  as an impostor far off, its impostors a `SpriteField` per species. **The hand-over is the field's,
  never the page's.**

What a reader should take away in one line, and what the catalog entries and the skill recipe lead with:
*`FeatureSprites` draws your pictures, `FeatureMeshes` your models; `SpriteField` lays your pictures out
over the ground in chunks, `ImpostorField` your models — near as models, far as impostors, with the same
features.*

The measures of the goal:

- a page writes no chunk: no square, no capacity, no bounding sphere, no list of chunks to upload;
- a page writes no hand-over: no near set, no `visible` toggled, no `touchVO()`, no copy of a value
  between the forms;
- a value written through a handle of an `ImpostorField` — a feature's own as well as the placement —
  shows in the form the object has now and in the form it takes later, without the page naming the
  attribute;
- a feature listed once runs on both forms; one that cannot is refused when the field is built,
  naming the feature and the form;
- the near trees keep the shadow their impostor throws, so nothing jumps where the forms meet;
- a scene authored in Blender with instanced trees becomes a field with one call (`plantFrom()`);
- a click finds the object under the pointer, model or impostor alike (`pick()`);
- a field without an end grows around the camera and frees what lies behind, every layer in step,
  through the streaming `Map2D` already has (§2.10);
- `gale-wood` draws its trees through an `ImpostorField` and its grass, flowers and lanterns through
  `SpriteField`s, `hacker-wood` its trees through an `ImpostorField`, and neither writes any of the
  above (§8, §9).

`palm-grove` keeps its own chunks and hand-over. It is the demo of how an impostor works inside: its
views — the overdraw, the cut, the weights, the cut by strip, rectangle or square — swap the materials
and textures of its chunks and the materials of its near palms (`Grove.ts`, `#applyLook()`). On a field
those belong to the field, and opening them to a page would add public surface for diagnostics alone.
The way a user builds scenery is shown by the two other demos.

## 2. Concepts

### 2.1 What the library already has

- **The two forms.** `ImpostorSpriteKind` and its features (`octahedral-impostors.md` §3.2) draw an
  object out of an `ImpostorSheet` from every side; `defineMeshKind()` and `FeatureMeshes`
  (`feature-meshes.md` §3.1) draw the model, one draw call per part.
- **Shared names.** `InstancePosition`, `Yaw` and the `scale` of `ImpostorScale` and `InstanceScale`
  are one attribute name in both kinds (`feature-meshes.md` §2.3, deviation 1), and a feature that
  fills only the `mesh` and `color` slots runs on both kinds (`feature-meshes.md` §2.2).
- **Pools that grow.** `FeatureSprites` with `grow: true` builds a larger geometry when its pool is full
  (`growing-capacity.md`).
- **The shadow.** `ImpostorShadowPass` (`octahedral-impostors.md` §3.4) projects the outline the light
  sees onto a plane, one draw call per mesh; a pass leaves features of the kind out by name
  (`without`, `src/sprites/passes/definePass.ts`).
- **Hiding.** `Visible` collapses a sprite in every pass, its shadow included
  (`src/sprites/features/Visible.ts`).
- **Streaming over a grid.** `Map2D` asks a visibilitor each frame which cells of a grid on its XZ
  plane are needed — `RectangularVisibilityArea` a rectangle around the view center,
  `CameraBasedVisibility` what the frustum reaches —, nearest first, and hands each cell that enters
  to a factory (`IMapTileFactory#createTile()`) and each that leaves back (`destroyTile()`); a factory
  without room answers `noTileCapacity` and is asked again in the next frame (`src/map2d/types.ts`,
  `docs/map2d.md`). A view that stands still costs no pass.

### 2.2 A sprite field and its chunks

A `SpriteField` is a `Group` that draws standing sprites of **one** sprite kind. It cuts the ground into
squares of `chunkSize` and draws the sprites of each square as one `FeatureSprites`, a **chunk**, with a
bounding sphere around the feet of its sprites widened by `extent` — how far a sprite reaches out of its
foot, leaning and swaying, and what a pass draws of it, the length of a shadow — and `frustumCulled` on, as
both demos do; the pass meshes of a chunk are culled with the same sphere. Without `passes` the chunks share
one material, so the shader is built once and a uniform is set once for all; with `passes`, which
`FeatureSprites` takes only beside a material of its own, each chunk builds its own and the field writes a
uniform into every chunk (§3.1).

The ground is the XZ plane of the field: a sprite belongs to the square its `InstancePosition` lies in,
whatever its height. A kind without `InstancePosition` is refused.

Every sprite of a field is reached through a **handle**, an object of the field, not the sprite itself:
the handle forwards every accessor and method of the kind's API to the sprite where it lives now, so a
sprite moved into another square — another chunk, another slot — keeps its handle.

### 2.3 Chunks that grow and go

How large a chunk is follows how sprites come:

- **Planted in bulk, sized at once.** `plant()` (§3.1) and `plantFrom()` (§3.3) see every place before
  they build, and give each chunk the capacity of its square, as both demos do today (`#build()` in
  `Grove.ts` and `Forest.ts`).
- **Added one by one, grown.** `createInstance()` puts the sprite into the chunk of its square; a full
  chunk grows (`grow: true`), a square without a chunk gets one. So `createInstance()` never answers
  `undefined` for want of room. A growth rebuilds that one chunk, cheap at a few hundred sprites, and
  the field writes nothing on the console about it: the growth message of `FeatureSprites` is for a
  page that sized its pool itself.
- **An empty chunk goes.** When the last sprite of a square is freed, its chunk is disposed and costs
  neither memory nor a draw call. `clear()` frees every sprite and chunk at once, for a field planted
  anew, as `gale-wood` replants its forest.
- **A chunk does not shrink.** A partly empty chunk keeps its size and hands its free slots to the next
  sprite of its square; shrinking it would move its sprites, which standing scenery seldom needs.

### 2.4 Standing sprites only

A sprite of a field stands still: every attribute of its kind is static on every chunk — `position`, as both
demos set it (`attributeUsage: {static: ['position']}`), and also one a feature makes dynamic by default,
`Fade`, `Flash`, `Rotation` —, unless `attributeUsage` names it `dynamic` or `stream`. A write through a
handle marks its sprite (§4.1); a raw write into a sprite of a chunk, past its handle, reaches the GPU only
for an attribute named so. `setPosition()` after it is planted is allowed; a sprite
moved into another square moves into that square's chunk in the next `update()`, and its handle stays the
same. A move that cannot be made — a place outside the squares the field tells apart, a full square —
leaves the sprite in its chunk, and `update()` throws once the rest of the frame is done; the next write
moves it. It is not meant for every frame. Moving sprites are not built (§11).

### 2.5 An impostor field: species, objects, two forms

An `ImpostorField` is a `Group` that holds **species** — one object of one's own each, a palm, an oak —
and **objects**, each one standing copy of a species with its own place, turn, size and feature values.
A species is a sheet baked from the object and the parts of the model (`feature-meshes.md` §3.1,
`parts`). For each species the field draws:

- the impostors as a `SpriteField` of the field's impostor kind (§3.2), its `extent` worked out from the
  sheet — the reach of `sheet.center` and `sheet.radius` at the largest scale planted;
- the models as one `FeatureMeshes` of capacity `nearLimit`, the bounding sphere of each part set around
  the near objects of the species.

The chunks, their growth and their culling are the sprite fields'; the impostor field adds the pick of
the near objects and the hand-over.

### 2.6 The sprite is the truth

Every object has its sprite, all the time. A handle writes every value into the sprite; while the object
is near, it writes the same value into its model instance too. When an object comes near, the field
copies every instance attribute of the mesh kind from the sprite into the new model instance, by name:
the shared names of §2.1 make that a copy, nothing converted, and a feature of one's own goes with it
without the page naming its attributes. When the object goes off, nothing is copied back: the sprite
never stopped being current.

A write while near is copied: the handle writes the sprite, and the field copies every instance attribute
of the mesh kind from the sprite into the model instance, by name — the same path as the hand-over. It
concerns at most `nearLimit` objects, a few hundred of thousands.

### 2.7 The hand-over hides through a flag of its own

The field does not hide the sprite of a near object through `visible`: it lists a feature of its own,
`FieldNear` (a name for the build), whose static attribute is set while the model stands in for the
sprite and whose mesh stage collapses the sprite as `Visible` does. The shadow pass of the field leaves
`FieldNear` out (`without`), so a near object keeps throwing the shadow of its impostor while its model
is drawn. `visible` stays the page's: `visible = 0` on a handle hides the object in both forms, its
shadow included.

### 2.8 Which objects are near

The field picks the near objects as `NearPalms` does (`palm-grove/nearPalms.ts`), and takes its
edge cases with it:

- an object is near when the middle of its bounding sphere lies nearer to the camera than `reach`
  times its radius; of those, the nearest `nearLimit` are models;
- a model goes back to its sprite only beyond 1.1 times the reach, so nothing flickers at the line;
- the pick runs again once the camera has moved **5 % of the shortest near distance** — the reach times
  the radius of the smallest species: a near distance of 40 m picks again every 2 m, so an object
  becomes a model at most 5 % late, whatever the scale of the scene. Both demos take a fixed 1 m,
  which holds only for objects a few metres high;
- the pick runs again at once when the reach changes (a resize, a zoom) and when objects are planted,
  freed, moved or hidden — `update()` finds a move or a hide by comparing the placement and `visible` of
  each object written to with the field's cache —, so an object planted in front of the camera is a model in the
  next frame; turning the camera changes nothing, since only the distance counts;
- freed instances are handed out first, so `createInstance()` of a `FeatureMeshes` never answers
  `undefined`; the models never grow, since no more than `nearLimit` are ever near;
- `reach` is worked out by default as `meshDistance()` does it (`palm-grove/nearPalms.ts`): the
  distance at which a texel of the sheet covers more than `texelZoom` device pixels — 1 by default —,
  from the radius, the `cellSize` of the sheet, the field of view the camera draws with
  (`getEffectiveFOV()`) and the height of the drawing buffer — never nearer than 6 radii, where an
  impostor blurs whatever its cell. `reach` sets a fixed one instead, refused beside `texelZoom`; with
  `texelZoom`, `update()` refuses a camera that is no `PerspectiveCamera` and a call without a renderer;
- an object whose `visible` lies below 0.5 is never near;
- the pick runs over every object of the field, from dense arrays of its sphere centres and radii.

### 2.9 The object under the pointer

`ImpostorField#pick()` finds the object a ray hits, whichever form it has, since the field knows the
place, turn and size of every object and the geometry of every species. The ray is tested against the
bounding spheres of the chunks, then of their objects, then, for the objects it passes, exactly: brought
into the model space of the object and tested against the geometry of its parts, as three tests a
`Mesh`. The nearest hit wins. The model is tested at rest — the sway of a wave and the cut of a dissolve
are left out —, which a click on a tree does not notice. A hidden object (`visible = 0`) is not hit.

A `SpriteField` has no pick of its own: `SpritePicker` finds a sprite on the GPU, and the field hands it
its chunks (`chunks`, a read-only list).

### 2.10 An endless field

An endless field is a field planted square by square as the camera nears and freed behind it. It is
built of what the library has: a `Map2D` whose grid is the chunk grid of the field, and a factory of the
library, `FieldSquares`, that plants a square into the field when `Map2D` hands it in and frees it when
`Map2D` takes it back:

- the places of a square come from a function of the page, `(col, row) => places`; a function that
  answers the same places for the same square every time — the natural scattering of
  `natural-scatter.md` does — gives back the same field wherever the camera returns;
- the visibilitor is the page's, as on every `Map2D`; the recipe takes a `RectangularVisibilityArea`
  around the camera, so the field stands all around it and turning the camera plants nothing — the
  chunks out of view are culled as always. `CameraBasedVisibility` reaches to the horizon but frees
  what lies behind the camera;
- `frustumBoxScale` and the margin of the rectangle keep a square at the rim from flickering in and
  out; nearest first, the squares at the camera come before those at the rim;
- planting a square costs time — the places of dense grass alone take tens of milliseconds
  (`natural-scatter.md` §4) —, so every `FieldSquares` works under a **time budget** of milliseconds a
  frame, shared by all the factories handed the same `PlantingBudget` (3 ms to start): a square whose
  places come from a `Scatter` is worked out in steps (`squareJob()`), resumed in the next frame, and
  planted once its places are whole; a factory out of budget answers `noTileCapacity`, which `Map2D`
  asks for again in the next frame. No frame works past the budget by more than one step;
- layers that share a reach share a `Map2D`, and grow and free in the same frames. A layer that reaches
  less far takes a `Map2D` of its own with a smaller rectangle: the trees of `gale-wood` stand out to
  the haze, about 700 m, its grass only some 200 m around the camera, where the haze has not taken it;
- a square that grows in can dissolve in: `FieldSquares` hands each new handle to an optional `init`,
  which may set `dissolve = 1`, and runs it down over `growIn` seconds where the kind lists `Dissolve`;
- **a replant** — another function of places, a new seed — goes through `replant(places, {seconds})`:
  the objects of every square dissolve out, staggered by their distance to the camera, where the kind
  lists `Dissolve` (at once where not), then the squares are planted anew from the new function and
  dissolve in. `gale-wood`'s replant is this call.

**Handles of a freed square.** Values a page wrote to an object of a square are gone once the square is
freed: the square comes back as its function plants it. A freed handle says so — `handle.alive` is
`false` — and `FieldSquares` calls an optional `onFree(handle)` before it frees, so a page that keeps
handles — of a dissolve it runs, of the trunks its figures hide behind — lets go of them.

## 3. API

The names are those of the proposal; the build may sharpen them, and the guide states the final ones.

### 3.1 `SpriteField`

```ts
const grass = new SpriteField(GrassSprite, {
  chunkSize: 120, // the side of a square, in units of the scene
  extent: 1.6, // how far a sprite reaches out of its foot, leaning and swaying
  textures: {colorMap: atlas},
  uniforms: {waveAmplitude: 0.2},
});
scene.add(grass);

// the places first, so every chunk is built at its size; then each sprite written once
grass.plant(places, (plant, {x, z}, i) => {
  plant.setFrame(frameOf(i));
  plant.setSize(1, 1.4);
});

grass.update(); // once per frame: uploads the chunks written to
```

- **The options** are those of `FeatureSprites` that all chunks share — `textures`, `uniforms`,
  `transparent`, `alphaTest`, `attributeUsage`, `passes` — beside `chunkSize` and `extent`, both
  required: they hang on the scale of the scene, and no default fits a meadow and a city alike.
  Every attribute is static unless named `dynamic` or `stream` (§2.4).
  `geometry`, `material`, `capacity`, `grow` and `maxCapacity` are the field's (§2.3) and refused. Without
  `passes` the chunks share one material the field builds; with `passes` each chunk builds its own.
- **`plant(places, init?)`** plants a sprite at each place — `places` a list of `{x, y, z}` —, sizing
  every chunk to its square, then calls `init` with each handle; it answers the handles in the order of
  `places`. On a disposed field it checks its arguments and answers `[]`.
- **`createInstance(x, y, z)`** plants one sprite and answers its handle, its chunk grown where needed —
  a square without a chunk gets one of 64; `freeInstance(handle)` takes it away; `clear()` takes every
  sprite away. `clear()` overrides three's `Object3D#clear()` and leaves a child the caller added.
- **The handle** (`SpriteFieldHandle`) has the API of the kind, `setPosition()` included (§2.4), and `alive`.
  A freed handle answers its accessors with the last values of its sprite; every write and every method
  call throws.
- **`forEachWithin(x, z, radius, callback)`** calls back with every handle whose foot lies within the
  circle, reading only the chunks the circle touches — a free spot is found without a list of one's own.
  A handle written to a place in another square counts there before `update()` moves it. One list is
  allocated per call.
- **`chunks`**, read only: the `FeatureSprites` of the field now, for a `SpritePicker`; a fresh frozen
  array per read.
- **`update()`** uploads the chunks written to since the last call. A field draws nothing before its
  first `update()`, as a `FeatureSprites` does.
- **Uniforms and textures** — `setUniform()`, `bindUniform()`, `unbindUniform()`, `setTexture()`,
  `getTexture()`, `touchTexture()` — reach every chunk at once: the shared material without `passes`; with
  `passes` every chunk, and a chunk built later starts with the values and textures set last. A binding is
  set on every chunk in both cases.
- **`dispose()`** releases the chunks and the material; never a texture of the caller.

### 3.2 `ImpostorField`

```ts
const forest = new ImpostorField({
  // listed once, run on the sprite and on the model; refused if one cannot run on both
  features: [wave({weight: 'height', axis: 'wind'}), Dissolve, Flash, Tint],
  // on the sprite only: the light of the impostor, matched by hand to the model's materials
  spriteFeatures: [impostorLight({shade: woodShade})],
  chunkSize: 120,
  nearLimit: 150, // models at a time, over all species
  texelZoom: 2, // or reach: 9, a fixed multiple of the radius
  shadow: true, // the impostor shadow, of every object, near ones included
});
scene.add(forest);

forest.addSpecies('oak', {sheet: oakSheet, parts: gltf.scene.getObjectByName('oak')!, materials});

const oaks = forest.plant('oak', places); // places: {x, y, z, yaw, scale}[]
const tree = forest.createInstance('oak', {x: 12, y: 0, z: -40, yaw: 1.2, scale: 0.9});
tree.dissolve = 1;

forest.update(camera, renderer); // once per frame: the pick, the hand-over, the uploads
```

- **The kinds are the field's.** The sprite kind lists the impostor features of `ImpostorSpriteKind`,
  `spriteFeatures` in the place of `ImpostorLight`, then `features`, `Visible` and `FieldNear`; the mesh
  kind lists `InstancePosition`, `Yaw`, `InstanceScale`, `features` and `Visible`. A handle therefore
  always has `setPosition()`, `yaw`, `scale` and `visible`, and the methods of `features`.
- **`spriteFeatures` are the sprite's alone**: the light of the impostor. Its look and the look of the
  model's materials are the page's to match, as both demos do with one light function for both
  (`palmShade`, `woodShade`).
- **`materials`** of a species: one source material per part, or one for all, handed to `setMaterials()`
  of its `FeatureMeshes`; without it the materials of the parts.
- **`addSpecies()`** takes a name, a sheet and the parts; the sheet and the parts stay the caller's
  (`docs/resource-lifecycle.md`). Baking stays outside, through `bakeImpostor()`, which needs the
  renderer and is async — except in `plantFrom()` (§3.3).
- **`plant(species, places)`** plants many objects at once, as `SpriteField#plant()` does, and answers
  their handles in the order of `places`. A procedural forest such as `gale-wood`'s plants through it.
- **`createInstance(species, place)`** answers the handle of one new object; `freeInstance(handle)` takes
  the object away, in both forms; `clear()` takes every object away.
- **`update(camera, renderer)`**, once per frame before the draw: picks the near objects, hands over,
  sets the bounding spheres, uploads the chunks that changed and the meshes. The renderer gives the
  height of the drawing buffer for the reach.
- **Uniforms** have three reaches. `forest.setUniform()` and `bindUniform()` reach every material of
  the field, sprite and model: one `setUniform('waveAmplitude', …)` sways both forms.
  `forest.species('oak').setUniform()` reaches the materials of one species — `waveHeight` is the height
  of its model, as `gale-wood` sets it per species today (`Forest.ts`, `TREE_HEIGHTS`). An optional
  form narrows either to the sprites or the models, `setUniform('dissolveScale', v, {form: 'sprite'})`,
  for a uniform a feature reads in another space per form: `Dissolve` samples quad space on a sprite and
  model space on a model (`src/sprites/features/Dissolve.ts`), so `gale-wood` gives the sprite
  `NOISE_PER_METRE · 2 · radius` and the model `NOISE_PER_METRE`. The field converts nothing itself; it
  knows no feature. The guide names the uniforms of the library's features that differ per form.
- **Reading the objects**: `forEach(callback)` over every object, `forEachWithin(x, z, radius, callback)`
  over those whose foot lies in a circle — reading only the chunks it touches —, `forEachNear(callback)`
  over the near ones: `gale-wood` places proxies of the trunks near its folk, `hacker-wood` asks whether a
  spot is free. A handle names its `species` and says whether it is `alive`.
- **The species** — `forest.species('oak')` — answers its `sheet` and its `parts`, read only, beside its
  `setUniform()`.
- **Change events**, through `@spearwolf/eventize` as the library's other events: `OnFieldChange` with
  `{field, planted, freed, moved, hidden, written}` — the handles planted, freed, moved or changed in
  `visible` since the last `update()`, and the names of the species with a handle written to whose
  placement and `visible` stayed as they were —, emitted once per `update()` that had any.
  The ground shadow map of `scenery-effects.md` keeps its mirror of the field in step through them.
- **`dispose()`** releases its sprite fields, the meshes, the materials the field derived and the
  `InstancedMesh` of §3.3 it built; never a sheet, a part, a material or an object of the caller.

### 3.3 `plantFrom()` — an impostor field out of a loaded scene

```ts
const gltf = await new GLTFLoader().loadAsync('/assets/hacker-wood.glb');
await forest.plantFrom(renderer, gltf.scene.getObjectByName('oaks')!, {species: 'oak', straighten: false});
```

`ImpostorField#plantFrom(renderer, object, options)` turns the copies of one object in a scene into
objects of the field:

- **What it takes.** An `InstancedMesh`, as `GLTFLoader` makes one per primitive of a node with
  `EXT_mesh_gpu_instancing` (`three/examples/jsm/loaders/GLTFLoader.js`, the extension's
  `createNodeMesh()`); a `Group` of such meshes of one count, which `GLTFLoader` makes for a node of
  several materials — each mesh a part; or an `Object3D` whose children are `Mesh`es sharing one
  geometry and material, as linked duplicates arrive without the extension — each child a copy. An
  `InstancedMesh` with children of its own is refused: `GLTFLoader` hangs the child nodes of an instanced
  node there, no copy holds them, and they would leave the scene with the object. So are a `SkinnedMesh`
  and a `BatchedMesh` among the children: neither draws its geometry as it stands.
- **The species.** `options.species` names a species added before; without it `plantFrom()` adds one
  under the name of the object, its parts the geometry and material of the meshes, its sheet baked
  with `bakeImpostor(renderer, …)` and `options.bake`. That makes it async.
- **The places.** Each copy's matrix — the instance matrix after the world matrix of the object,
  brought into the local space of the field — is taken apart into position, yaw and one scale, and the
  straight copies are planted through `plant()`.
- **Taken out of the scene.** The object is removed from its parent, not disposed: it stays the
  caller's. Otherwise the straight copies would stand twice.
- **The answer** is the list of handles planted, in the order of the copies.

**A copy that is tilted** — a turn about any axis but +Y, or a scale that differs between the axes,
beyond a tolerance of about 0.5° and 0.5 % for Blender's rounding — cannot be drawn by a field: its
impostor holds no pictures from below, and the model would jump at the hand-over. `straighten`
decides what happens to it:

| `straighten` | a tilted copy | console |
| --- | --- | --- |
| not given | stays tilted, in an `InstancedMesh` the field builds of the tilted copies | one warning per field |
| `false` | stays tilted, as above | none |
| `true` | stands upright in the field, its tilt dropped, its scale the mean of its axes | none |

The `InstancedMesh` of the tilted copies shares the geometry of the object and draws with the source
materials of the species where it has `materials` — so a tilted tree looks as its straight neighbours
do — and with the material of the object otherwise; it lies in the group of the field and is disposed
with it. A tilted copy is no object of the field: no handle, and none of the features — it does not
sway, dissolve, flash or throw the field's shadow. The warning says so, names the object and the
count, and both ways to silence it, and lists only the features the field has:

```text
ImpostorField: 3 copies of "oaks" are tilted and stay as they are — no sway, no dissolve, no handle;
plantFrom(…, {straighten: true}) stands them upright in the field, {straighten: false} keeps them
tilted without this warning
```

It is written once per field, however many `plantFrom()` calls bring tilted copies.

Authoring in Blender (the manual of the glTF exporter, "GPU Instances"): the option **GPU Instances**
under "Data – Scene Graph" writes `EXT_mesh_gpu_instancing` for objects that share one mesh data, are
children of one object and have no children themselves; the instances of Geometry Nodes export too,
marked experimental. The guide carries this as a recipe.

### 3.4 `pick()`

```ts
const raycaster = new Raycaster();
raycaster.setFromCamera(pointer, camera);
const hit = forest.pick(raycaster.ray); // {handle, point, distance} or undefined
```

`ImpostorField#pick(ray)` answers the nearest object the ray hits, by §2.9, with the point and its
distance along the ray; `undefined` where it hits none. The ray is in world space.

### 3.5 `FieldSquares` — an endless field through `Map2D`

```ts
const map = new Map2D();
map.tileWidth = map.tileHeight = forest.chunkSize; // one cell of the map is one square of the field
map.visibilitor = new RectangularVisibilityArea(); // a square around the view center…
// …which follows the camera: the TSDoc of Map2D#centerX names what the center means per visibilitor

map.addTileRenderer(new Map2DTileRenderer(new FieldSquares(forest, (col, row) => treesOf(col, row))));
map.addTileRenderer(new Map2DTileRenderer(new FieldSquares(grass, (col, row) => grassOf(col, row))));
scene.add(map);

// once per frame, the map before the fields
map.update();
forest.update(camera, renderer);
grass.update();
```

- **`new FieldSquares(field, places, options)`** is an `IMapTileFactory` of `Map2D`: a `SpriteField` or
  an `ImpostorField`, and the function that answers the places of a square — for an impostor field each
  place names its species. `options.budget`, a `PlantingBudget`, is the time budget it shares with the
  other factories handed the same one (a budget of its own, 3 ms a frame, without it);
  `options.init(handle, place)` is called for each object planted, `options.onFree(handle)` before one is
  freed, `options.growIn` the seconds of a dissolve in.
- **`replant(places, {seconds})`** swaps the function of places: the objects dissolve out over
  `seconds`, staggered by their distance to the camera, and the squares are planted anew (§2.10).
- **Places from a `Scatter`.** Handed `scatter` instead of a function — `new FieldSquares(forest,
  {scatter: trees})` —, the factory works the places of a square out in steps by `squareJob()` under its
  budget.
- **The grid must match.** `map.tileWidth` and `tileHeight` are the field's `chunkSize`, `xOffset` and
  `yOffset` 0, so a cell of the map is a square of the field; `FieldSquares` refuses another grid on the
  first square it is handed, naming the two sizes.
- **Freed with the square.** `destroyTile()` frees the objects of the square, and its empty chunk goes
  (§2.3).
- The field may hold objects planted outside the map as well; `FieldSquares` frees only what it planted.
- Things that are no field — houses, lamps, colliders — and work of the page's own in the budget are proposed in
  [`object-squares.md`](object-squares.md).

## 4. How it works

### 4.1 The handles

A handle of a `SpriteField` holds the chunk and the slot of its sprite and forwards the kind's API to
it; a move into another square frees the slot, takes one in the new chunk, copies the sprite's values
and points the handle anew, in `update()`. Static attributes written through a handle are marked
(`touchVO()`) and the handle joins the list of handles written since the last `update()` — a dense array
and a flag per handle, since a `Set` lets go of its table on `clear()` and the next frame's writes would
allocate it anew. `update()` moves the handles of that list whose square changed, sets the bounds of the
chunks that changed or grew, and updates every chunk, each uploading only what was marked.

A freed handle keeps the values of its sprite, copied out as it is freed; a read through it copies them
into a pool of one slot that the field holds, so every accessor answers them. Every setter and method goes
to the live sprite only, and throws for a freed handle.

The field builds a chunk of one sprite in its constructor that never joins the scene: it refuses the
options as every chunk would, holds the material of the field, and checks every `setUniform()`,
`bindUniform()` and `setTexture()` in the words of `FeatureSprites` before any chunk exists.

A handle of an `ImpostorField` holds the handle of its sprite in the species' sprite field and, while
near, its model instance; its accessors and methods are those of the mesh kind's API, each writing into
the sprite and, while near, into the instance.

### 4.2 The hand-over

On `update()`, when the pick changed:

1. for each object that went off: free its model instance, clear `FieldNear` on its sprite, mark it;
2. for each object that came near: take a model instance, copy every instance attribute of the mesh
   kind from the sprite, set `FieldNear`, mark it;
3. set the bounding sphere of each part of each species around its near objects;
4. upload the marked chunks and the meshes.

Going off comes first, so a full set of models never runs out of instances.

### 4.3 The shadow

With `shadow`, every chunk of an impostor field draws a pass of `ImpostorShadowPass` that also leaves
`FieldNear` out (`definePass({...ImpostorShadowPass, without: ['impostorView', 'fieldNear']})`). The
light and the ground plane are uniforms of the field. A near object throws the shadow of its impostor,
swaying and dissolving with it, since passes draw the mesh stages of the kind; nothing changes at the
hand-over. The shadow falls on the plane alone — not on another object, not on grass sprites — and the
tilted copies of §3.3 throw none.

### 4.4 Draw calls and uploads

A sprite field draws one call per chunk in view, and those of each pass — two for a shadow pass, whose
transparent, double-sided material three draws in two passes. An impostor field draws, per species, the
calls of its sprite field, two more per chunk in view for the shadow, and one per part for the models
while one of its objects is near. A frame without a write and without a change of the pick uploads nothing: a sprite field keeps
every attribute static unless the caller names it `dynamic` or `stream` (§2.4), and uploads only the sprites
written through their handles.

## 5. Module, ownership, refusals

A module of its own beside `src/meshes/`, re-exported through its `public-api.ts`.

Refused, in the words of the library's rules (`AGENTS.md`, "Error and warning messages"):

- `new SpriteField()`: a kind without `InstancePosition`; a `chunkSize` or `extent` that is not positive
  and finite; options that hold `geometry`, `material`, `capacity`, `grow` or `maxCapacity`; options
  `FeatureSprites` refuses, with its message;
- `SpriteField#plant()`, `#createInstance()`: a place whose square lies outside what the packed square key
  tells apart, `floor(x / chunkSize)` and `floor(z / chunkSize)` within [-2^25, 2^25 − 1]; a square that
  would hold more than 2^24 sprites; `createInstance()` on a disposed field;
- `SpriteField#update()`: a handle written to a place it cannot move to, after the frame's work, as §2.4
  says;
- a freed handle of a `SpriteField`: every write and every method call;
- `new ImpostorField()`: a feature of `features` that cannot run on a mesh kind or on the sprite kind,
  naming the feature and the form; a feature in `spriteFeatures` that is no light of an impostor slot
  the field leaves open; a `nearLimit` that is no whole number of 1 or more; a `chunkSize`, `texelZoom`
  or `reach` that is not positive and finite;
- `addSpecies()`: a name taken; parts `FeatureMeshes` refuses, with its message;
- `plant()`, `createInstance()`: a place whose coordinates are not finite; a species not added, naming
  the species and listing those that are;
- `plantFrom()`: an object that holds no copies in any of the three forms of §3.3; an `InstancedMesh`
  with children of its own; a `SkinnedMesh` or a `BatchedMesh` among the children; a `species` not added; copies whose parts differ from the parts of the named species;
- `pick()`: a ray that is no `Ray` or holds a coordinate that is not finite;
- `FieldSquares`: a grid of the map other than the chunk grid of the field; a place of an impostor field
  that names no species added; a budget that is not positive and finite; `replant()` seconds that are
  negative or not finite.

## 6. Approaches considered

- **The chunks inside `ImpostorField` alone**: the grass, flowers and lanterns of `gale-wood` would keep
  their hand-written chunks, and an endless field (§11) would have to be built twice or would change the
  public surface of `ImpostorField` later. Rejected for one `SpriteField` under both.
- **A coordinator over the page's own chunks and meshes**: the page keeps building them and registers
  each object; the coordinator picks and hands over. Rejected: half the code stays the page's, and the
  edge cases of chunks, uploads and culling with it.
- **A store of the field's own, both forms views of it**: a third vertex object pool beside the two
  the forms have, more memory, more code, nothing gained over the sprite as the truth.
- **Only the shown form holds the values, copied both ways at each hand-over**: fewer uploads while
  near, but two copy paths, and the way back can lose an attribute the copy forgot.
- **Model shadows through three's shadow maps**: whether they take the `positionNode` of a mesh kind
  is open (`feature-meshes.md` §12), and the shadow would jump at the hand-over.

Chosen: a sprite field for the chunks of any kind, an impostor field on top of it, the sprite as the
truth (§2.6), the impostor shadow for every object (§4.3).

## 7. Phases

| phase | what | done when |
| --- | --- | --- |
| **A** — `SpriteField` | chunks, handles, sizing, growth, empty chunks, moves, `forEachWithin()`, uploads; guide section, catalog entry, specs, browser test | 100 000 billboards over a square kilometre draw only the chunks in view, a frame without a write uploads nothing, and the specs of §10 hold, under both renderers |
| **B** — `ImpostorField` | species, the impostor sprite fields, the pick of the near objects, the hand-over, `FieldNear`, `shadow`; guide section, catalog entry, specs, browser test | a field of two species of 5 000 objects hands over under a moving camera without a page line of hand-over, and a near object looks and shadows as its impostor did, under both renderers |
| **C** — `plantFrom()` and `pick()` | the three forms of §3.3, the tilt rule and its warning, the bake of a species; the pick of §2.9 | a `.glb` with `EXT_mesh_gpu_instancing`, a tilted copy among the straight ones, plants as §3.3 says in each of the three `straighten` cases; a click hits the object under it, near and far |
| **D** — the endless field | `FieldSquares`, its guide section — the recipe of an endless forest with a rectangle around the camera — catalog entry, specs, browser test | a camera flying 10 km in a straight line meets a field that stands all around it and frees what lies behind, no frame working past the time budget by more than one step, and a square it returns to stands as before; a replant dissolves out and in |
| **E** — `gale-wood` onto the fields | §8 | the measures of §8 |
| **F** — `hacker-wood` | the demo of §9, its assets and their generators | the measures of §9 |
| **G** — the agent package | the skill recipe, the catalog entries' `handRolled`, `CAPABILITIES.md` through the catalog | as `feature-meshes.md` §10 |

**Order with its neighbours.** Phases A to C come first. Then [`natural-scatter.md`](natural-scatter.md)
and [`scenery-effects.md`](scenery-effects.md) are built, each whole. Phases D to G follow: the endless
field of `gale-wood` plants through the natural scattering, its light comes from the scenery effects,
and the trees of `hacker-wood` glitch through `Glitch`. No demo waits on a part that is not built.

## 8. `gale-wood`: onto the fields — endless, scattered, lit

Its trees become an `ImpostorField`; its grass, flowers and lanterns, cut into the same squares
(`CHUNK_SIZE` in `plant.ts`), become one `SpriteField` per kind. The folk stay the page's: a few figures
that move are no field.

**Endless.** The forest no longer ends at the rim of a disc. A `Map2D` with a `RectangularVisibilityArea`
around the camera grows the trees out to the haze; a second, smaller one grows the grass, flowers and
lanterns some 200 m around it; both share one `PlantingBudget`, and both free what lies behind. A
square grows in through `Dissolve`.

**Cameras that leave the clearing.** Today the cameras are held to the clearing: walk and fly within
110 m (`REACH`, `clampToReach()` in `gale-wood/cameras.ts`), the map within 70 m (`MAP_REACH`), the
flight along fixed poses around it. Those holds go: the walk, the WASD flight and the map go as far as
the visitor wants, and the flight takes a long route out into the forest and back, so that the forest
is seen to have no end. The route runs along a lane the scattering keeps clear — a band of zero density
through `density.fn` (`natural-scatter.md` §11), as the clearing at the origin is kept — so no trunk
stands in the path of the camera. Walking does not collide with trunks, as today.

**Scattered as a forest grows.** The places of each square come from the natural scattering of
`natural-scatter.md`: thickets and clearings out of a noise, groves of one species out of Voronoi cells,
mixed at their borders, closer where it is dense, the old trees in the middle of a grove; the grass and
flowers dense in the clearings and at the rims, sparse under the crowns, never in a trunk, the lanterns
gathered at the trunks (`natural-scatter.md` §2.4). The replant of today becomes a new seed through
`replant()`: the forest dissolves out and the new one grows in where the camera is. The folk find their
trunks through `forEachWithin()`.

**Lit.** The preview reads flat: the crowns are lit alike inside and out, nothing darkens the foot of a
tree, the grass is as bright between the trunks as in the open, and the light lies evenly over the
ground; `woodShade` knows three steps of how far a surface faces the sun and no more. The move brings:

1. **Shadows on the ground, the grass and the folk**: the ground shadow map of `scenery-effects.md`,
   drawn from the impostor pictures of every tree, near ones included, and read by the ground, the
   grass, the flowers and the folk. It takes the place of the planar pass (`shadow` stays off), since
   the grass would otherwise stand bright in a dark shadow.
2. **Ambient occlusion baked in Blender** into the vertex colours of the trees: the inside of a crown and
   the foot of a trunk darken. The impostor bakes it along, so model and sprite agree; it costs nothing
   at run time.
3. **Wandering patches of light**: the light patches of `scenery-effects.md` drift over the ground, the
   grass and the trees with the wind.
4. **The wind** of the panel through `windAt()` of `scenery-effects.md`, in the place of `wind.ts`.

Measures: under each camera mode the field stands all around the camera and a square never shows its
planting as a hitch; the draws stay those of the chunks in view plus the shadow map's own; no chunk,
hand-over or scatter code is left in `Forest.ts`, `Undergrowth.ts` or `plant.ts`; the pictures show
groves and clearings, shadows under every tree, near and far, on ground and grass alike, and no jump of
light or shadow at the hand-over.

## 9. Lookbook demo: `hacker-wood`

Working title. The demo of `plantFrom()`: a scene authored in Blender, its trees instanced, loaded as one
`.glb` and turned into a field with one call per species.

### 9.1 The scene

A **painted horror wood at night**. A hooded hacker sits cross-legged in a clearing between stacks of old monitors and
types on a laptop; the screens throw a magenta light. Now and then two green eyes open in the dark of the hood, and three
serpents of glowing green ASCII characters come out of it: they weave towards the visitor, rear up and strike past the
shoulder, fading before the near plane cuts them.

The camera circles the clearing slowly, nearer and farther, brushing past single trees, so the
hand-over shows; the visitor can drag to look around at any time. The hacker always faces it, and the serpents fly at
where the visitor is now.

The trees are not real, and a click shows it: the tree under the pointer — found by `pick()`, model or
impostor — **glitches away**, its `glitch` running from 0 to 1 in about half a second (`Glitch` of
`scenery-effects.md`: bands slipping sideways, fringes of cyan and magenta, flicker, blocks dropping
out), and **reappears elsewhere, rendered anew**: moved with `setPosition()` to a free spot in view —
found by `findPlace()` of a `Scatter` of the wood's ground (`natural-scatter.md` §3), asking the field's
`forEachWithin()` whether the spot is free of neighbours —, its `glitch` running back from 1 to 0. Its
handle stays the same.

### 9.2 The look

One style for every part, painted and hard-lit (the user's concept images under
`docs/hacker-wood/` are the mood, not the models):

- **Trees**: torn silhouettes of black bark — thorns, claws for twigs, hollow eyes, a maw — and old, dripping bone,
  modelled in Blender with painted textures, normal maps and occlusion. They do not glow themselves — a mesh kind has no
  emission (`feature-meshes.md` §11) and a sheet bakes none, so a glow on a tree would change at the hand-over. Designed
  anew: no character or creature of an existing game.
- **Density**: a wall of trees right behind the lane, and between them a thicket of thousands of flat painted plants,
  with old monitors, hands, eyes and bones in it.
- **Ground**: painted leaves, cracked mud, bones and pools; neon lines show where the mud lies bare.
- **The hacker**: one anime picture that faces the camera: a hood over a hidden face, blue strands of hair, a laptop with
  a magenta screen.
- **Light**: a low, cold, hard moon the camera circles into and out of, long shadows on ground and thicket, a mist that
  takes the colour of the sky, the screens' magenta cut into rays by the trunks, the serpents' green on all they pass.
  What glows is outside the trees: the serpents, the screens and the lines of the grid, under `createEmissiveBloom()`.

### 9.3 What it draws

- the trees: the instanced objects of the `.glb`, planted with `plantFrom()`, a few tilted ones among
  them to show the rule of §3.3, with `Glitch` among their features and a `GroundShadowMap` for their shadows; a click
  through `pick()`;
- the thicket: two `SpriteField`s of axis billboards out of one atlas, cut at half their alpha, swaying;
- the characters: sprites of a bitmap font with `Emissive` and bloom; their motion is the demo's own, a body that
  follows the way of its head, which `ParticleDef` does not do (`src/particles/particleDef.ts`);
- the hacker as a `FeatureSprites` of one sprite; the floor and the sky as meshes with materials of their own.

### 9.4 The measures

The draws stay flat as trees are added and grow only with the chunks in view; the hand-over shows no
jump of shape or shadow; a serpent passes the camera without a cut at the near plane; a click on
any tree, near or far, glitches it away and in again at a free spot in view, its shadow with it. The demo's
metadata names the exports it constructs, as the check over demos and exports requires; its assets are
generated under `apps/lookbook/assets-src/hacker-wood/` and documented in that directory's `README.md`.

## 10. Tests

- Specs of `SpriteField`: a sprite in the chunk of its square, the XZ plane whatever the height; chunks
  sized by `plant()`, grown by `createInstance()`, disposed when empty, `clear()`; a sprite moved into
  another chunk keeps its handle and its values; the bounding spheres with `extent`; `update()` uploads
  only the chunks written to; `dispose()` and ownership; every refusal of §5.
- Specs of `ImpostorField`: the pick and its hysteresis, the step of the camera relative to the shortest
  near distance, the pick at once after a plant, a free or a move, the limit; the hand-over copies every
  attribute of the mesh kind, a feature of one's own included; writes while near reach both forms;
  `visible` hides both and `FieldNear` only the sprite; the three reaches of a uniform; freeing;
  `dispose()` and ownership; every refusal of §5.
- Specs for `plantFrom()`: the three input forms, the matrix taken apart, the tolerance, each
  `straighten` case and the one warning per field.
- Specs for `pick()`: the nearest of two objects in a row, a ray past the crown through a gap, a hidden
  object, near and far forms alike.
- Specs for `FieldSquares`: a square planted on `createTile()` and freed on `destroyTile()`, the shared
  time budget and `noTileCapacity`, a `Scatter` job resumed across frames, the grid refused, objects
  planted outside the map left alone, a square returned to planted as before, `onFree` and `alive`,
  `replant()` dissolving out and in.
- Specs for the reading and the events of `ImpostorField`: `forEach()`, `forEachWithin()`, `species()`,
  `OnFieldChange` once per `update()` with what changed.
- The allocation specs cover `update()` of both fields in a frame without a write and without a change
  of the pick.
- Browser tests under WebGPU and WebGL 2: the chunks of a sprite field culled against the view; a near
  object and the same object as an impostor compared by pixels, its shadow present in both forms; the
  draw count of each field.

## 11. Not built

Later, by decision — each a step of its own once the fields have proved themselves:

- **Moving objects** — units, animals, rolling barrels. They would need sprites without chunks, with
  a dynamic `position`, and a pick of the near objects every frame; the sprite as the truth carries
  over unchanged.
- **Markers in the `.glb`** — `plantAll(scene)`: custom properties in Blender, exported as glTF
  `extras` and read by `GLTFLoader` into `userData` (`GLTFLoader.js`, `assignExtrasToUserData()`),
  name the objects that become a field. Their schema would be a contract the library keeps.

Not built, and why:

- **Shrinking a chunk** that has grown and emptied in part: its sprites would move into a smaller one.
  Standing scenery seldom frees in part, and an empty chunk goes (§2.3).
- **A cross-fade or dither at the hand-over**: the switch is a cut, hidden by the reach of §2.8.
- **Tilted objects in an impostor field**: an impostor holds no pictures from below.
- **A pick of the swaying or dissolving model**: `pick()` tests the model at rest (§2.9); a click on a
  tree does not notice the difference.
- **Instance attributes out of the `.glb`** (`instanceColor`, `_TINT`): a feature names its own
  attributes, and no demo needs a mapping from the names of a file.

## 12. Left to the builder

Settled by the build: the pick runs over every object, from dense arrays (deviations 20 and 33), so the chunk-sphere pre-test §2.9 drafts is not built — a pick over
the chunks within the largest reach waits for a field where the loop shows in a profile; with `passes` every chunk has a material of its own (deviation 1); the shadow
pass of an impostor field leaves out what `ImpostorShadowPass` leaves out, and `fieldNear`
(`src/fields/impostorFieldKinds.ts`); and no shared cache of the places of a square is built: `gale-wood` gives each layer of
its undergrowth a `Scatter` of its own, so no square is worked twice, and the fill stands within the time budget (decision 59); and the
grid of `hacker-wood`, a plain material outside the field, glows under the bloom: `createEmissiveBloom()` reads three's
`emissive` of every material, which a node material fills from its `emissiveNode` (`src/stage/emissiveBloom.ts`, decision 81). Nothing
is left open.
