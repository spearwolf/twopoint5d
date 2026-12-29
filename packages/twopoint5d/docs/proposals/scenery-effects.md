# Proposal: scenery effects — ground shadows, patches of light, wind, glitch

Status: **phases A, B, C and D implemented** — see the guide sections
["Shadows on the ground: `GroundShadowMap`"](../sprites.md#shadows-on-the-ground-groundshadowmap),
["Patches of light: `LightPatches`"](../sprites.md#patches-of-light-lightpatches) and
["Wind: `windAt()`"](../sprites.md#wind-windat) and ["Glitch"](../sprites.md#glitch) in `docs/sprites.md`;
held by the specs in [`src/ground-shadows/`](../../src/ground-shadows/), in
[`src/sprites/impostor/LightPatches.spec.ts`](../../src/sprites/impostor/LightPatches.spec.ts) and in
[`src/sprites/features/windAt.spec.ts`](../../src/sprites/features/windAt.spec.ts) and
[`src/sprites/features/Glitch.spec.ts`](../../src/sprites/features/Glitch.spec.ts) and by
[`ground-shadow-map.test.js`](../../../twopoint5d-testing/test/ground-shadow-map.test.js),
[`light-patches.test.js`](../../../twopoint5d-testing/test/light-patches.test.js) and
[`sprites-glitch.test.js`](../../../twopoint5d-testing/test/sprites-glitch.test.js) under WebGPU and WebGL 2.

Where the build of phase A left the first draft, each stated now in the section named:

1. **A module of its own, `src/ground-shadows/`**: the map reads `src/fields/`, which imports `src/sprites/impostor/`, so it cannot live there; its coverage threshold is that of `src/fields/**` (§6).
2. **The ground is the plane y = 0 of the world**: the maps look straight down, `groundPlane` stays `[0, 1, 0, 0]`, and a shadow is projected onto that plane along the sun (§2.1). Hills came later, with `heightAt` and `shadeAtPoint()`: [`shadows-on-hills.md`](shadows-on-hills.md).
3. **Options**: `nearHalf`, `middleHalf` and `farHalf` are required, as `chunkSize` and `extent` of a field are; `mapSize` is 2048 and `endless` `false` by default; a `middleHalf` larger than `farHalf` is refused as well, the far map being the outermost (§2.3, §6).
4. **The far map**: without `endless` the square of half `farHalf` about the origin, never moving; with `endless: true` it follows the camera; its read fades to the sun over its outer 5 % (§2.1).
5. **The near map's half** is `nearHalf · 2^k`, the least `k` that reaches the camera's height, at most `farHalf`; it shrinks a step once the camera is below 0.85 of it; the middle map is neither read nor drawn while the near half is `middleHalf` or more (§2.1).
6. **Follow and redraw**: each centre snaps to its texel grid and moves once the camera is the redraw distance from the centre drawn last — near `half / 8`, middle `middleHalf / 8`, endless far `farHalf / 8`; a move or resize draws that map (§2.1).
7. **The reader**: near and middle fade out over 0.7 → 0.95 of their half; `shadeAt(xz)` mixes far, middle and near; shadows blend by `MaxEquation` in white on a clear of 0 (§2.1, §2.2).
8. **The mirror** of a species is one `FeatureSprites` of the field's own kind, sprites hidden, drawing two copies of `ImpostorShadowPass` in white — `groundShadowNear` and `groundShadowRest` (without `wave`) — told apart by layers (§2.1).
9. **Keeping in step**: `add()` mirrors what `forEach()` reads; `OnFieldChange` copies planted, moved and hidden objects, frees the freed, compares the species written; the field's `dispose` event removes it (§2.1).
10. **The maps that see an object**: its shadow lies within a `reach` of its foot, and a map sees it when its square plus `reach` holds the foot, the reach including the foot's height times the sun's slope; a move asks for the old place and the new one (§2.1).
11. **At once or throttled**: plants, frees, moves, hides, `setSun()` and the uniforms the rest pass draws — every map that sees it, at once; a written attribute — the near map at once, the middle and far maps at most every 250 ms, the last step included (§2.1). A mesh that changes marks the maps point 16 names.
12. **Motion**: `time` alone draws nothing; the near map draws while a `waveAmplitude` other than 0 or an object that runs sways, and the other maps go pending when an object runs, field-wide (§2.1).
13. **The hook for `Glitch`**: `RUNS_WITH_TIME`, a table from attribute name to the test of a value that changes its shadow by itself, empty in phase A (§5.2).
14. **Uniforms followed**: the uniforms of the field's features, read per species from what `setUniform()` wrote; one only the near pass draws draws the near map, `time` nothing, any other every map; `bindUniform()` is not followed (§2.1).
15. **The sun** is `normalize(-0.4, 1, -0.3)` by default; `setSun()` normalizes and refuses what is no `Vector3`, not finite or of length 0; a sun at or below the horizon casts nothing (§2.3, §6).
16. **`addMesh()`** takes a plain `Mesh`, drawn as a flattened proxy over the caller's geometry with one white double-sided material, its matrix read in every `update()`; it casts while added, whatever its `visible` (§2.3). Each map draws only the meshes whose shadow can reach it, by the `boundingSphere` of the geometry, widened by √3 for the flattening; a mesh whose `frustumCulled` is off is drawn into every map. A mesh added, removed or moved draws the maps that see its shadow by that sphere, at the old place and at the new one; the near square lies within the middle one and that within the far one, so a map whose place the next map in answers alone — within 0.7 of its half — is only noted as stale and drawn once that map moves, resizes or goes in or out of use. A mesh whose `frustumCulled` is off draws every map.
17. **Idempotent, and after `dispose()`**: adding what is added and removing what is not do nothing; a disposed map's `update()` does nothing, and `add()`, `addMesh()`, `shadeAt()` and `groundShade()` throw (§2.3, §6). `isDisposed` is public, and what is refused before is refused after.
18. **`groundShade(map)`** is one feature per map, `requires: ['instancePosition']`, with the uniform `groundShadeDarkness` (0.4), a colour stage after the light that darkens by `shadeAt()` at the instance's foot, on a sprite kind and a mesh kind alike (§2.2, §11).
19. **`update(camera, renderer)`** takes a `GroundShadowRenderer`, draws far, middle, near and hands the renderer back with its target and clear colour and alpha; it follows the fields' `update()` (§2.3).
20. **No allocation spec** in phase A: a frame that draws nothing allocates nothing by construction (§9).
21. **What casts none**: the tilted copies of `plantFrom()`; a fading object casts a whole shadow, since blending by the larger value ignores the alpha (§2.1).
22. A map's redraw distance is measured from the camera to the centre placed last, not from the camera's snapped place (§2.1).
23. A camera at a position that is not finite moves no map and draws nothing for it — no refusal, a camera is a per-frame measure (§2.3).
24. A mesh given another geometry after `addMesh()` casts the new one, the maps drawn as for a moved mesh (point 16, §2.3); so does one whose geometry was written in place and given a new `boundingSphere`.
25. While the sun is at or below the horizon, adding, removing or moving a mesh draws nothing (§2.1).
26. An `InstancedMesh`, a `BatchedMesh` or a `SkinnedMesh` is refused by its flags, since three.js gives an `InstancedMesh` the `type` `Mesh` (§6).
27. A species sways when its `waveAmplitude` uniform is not 0 — read by that name (§2.1).
28. A hand-over writes `fieldNear` outside the field's change notes, so the next write to that species may cost one extra throttled draw, never a missed one (§2.1).

Where the build of phase B sharpened the first draft, each stated now in the section named:

1. **The world position of a fragment is three's `positionWorld`, on an impostor the point of the object it shows**: on a sprite kind and on a mesh kind the material's `positionNode` is the placed vertex — after the placement and every mesh stage, `wave()` included — carried to the fragment, so no attribute of the kind. On an impostor kind with `ImpostorSurface` the frame carries `surface`, where the ray of the fragment meets the object, in the space of the object; the stage adds the stretch of the ray from the quad to that point to `positionWorld`, turned by the yaw, scaled by the radius of the sprite and carried by the mesh's world matrix, so what the mesh stages did to the quad stays. A stage on a model asks the frame through the internal `spriteFrameOf()`, which answers none there instead of the refusal of `ctx.frame`. An impostor and its model darken alike up to the edges of the object, where the depth of the sheet is coarse (§11).
2. **The stage runs at `ColorOrder.Light + 10` (130)**: after `ImpostorLight` and the tint, before `Mask`, `Fade`, `Flash`, `Dissolve` and the passes, so a flash stays white and the ember edge of a dissolve stays bright in a patch; the public `ColorOrder` gets no new band (§3).
3. **Defaults**: `lightPatchesScale` 30 (units, the width of a cell of the noise), `lightPatchesShade` 0.65, `lightPatchesSpeed` 2 (units per second along the wind); `windDirection` is normalized with the floor `1e-6` of `wave()`, so a zero direction holds the patches still (§3).
4. **The light factor** is `1 − coverage · (1 − lightPatchesShade)`, the coverage a smooth step of two octaves of a 2D slice of the 3D value noise of `Dissolve`, scrolled towards `+wind`; the height of the position is not read (§3).
5. **`lightPatchesAt()` answers the light factor, not an amount of shadow**: the material multiplies, `lit · lightPatchesAt(…)`, unlike `shadeAt()`, which answers an amount to mix by (§3).
6. **`lightPatchesAt(position, uniforms)`** takes a record of nodes by name and reads the five uniforms from it at the call; it throws a `TypeError` for a `position` that is no node, for `uniforms` that are no object (`undefined` after `dispose()` included) and for the first name without a node (§6). A ground beside a field reads the nodes the field writes: `SpriteField#uniforms` and `ImpostorFieldSpecies#uniforms` answer the record of the sprites, `undefined` once disposed, so no `uniform()` nodes of one's own are mirrored by hand.
7. **`LightPatches` is a constant feature, as `Dissolve` is**: no attribute, no `requires`, no `checkKind`, the `color` slot alone, so every sprite kind and mesh kind and both forms of an `ImpostorField` take it; in `features` it runs on impostor and model, in `spriteFeatures` on the impostor alone; the emission slots stay untouched and a pass's colour stage has the last word (§3, §6).
8. **The uniform values are not checked**: a feature declares no refusals of its own — a `lightPatchesShade` above 1 brightens, a negative speed drifts against the wind, a scale of 0 or less is floored (§6).
9. **Module**: `src/sprites/impostor/LightPatches.ts`, re-exported through `src/sprites/public-api.ts` beside `ImpostorLight`; `LightPatchesUniforms` is `Readonly<Record<string, Node>>` (§6).
10. **The guide section** is "Patches of light: `LightPatches`" after "Dissolve" in `docs/sprites.md`, the catalog entry `catalog/sprite-features/light-patches.md` (§8).
11. **The browser test** draws the ground from straight above: the same 32 × 32 square as a sprite of `GroundPlacement`, as a model of a mesh kind and as a plain plane, all white, each in a render of its own, compared pixel by pixel under patches of `lightPatchesScale` 6 (§8).
12. **`LightPatches` stays out of the shadow map**: it is in the `LEFT_OUT` list of the mirror, as it changes no shadow and a `windDirection` write must not redraw every map (§2.1, §3).

Where the build of phase C sharpened the first draft, each stated now in the section named:

1. **`gale-wood` keeps its own `wind.ts` in this phase.** The demo is not changed; the roadmap step "`gale-wood` onto the fields" moves it onto `windAt()` together with the wind panel. Until then the library spec pins the numbers of `wind.ts` by hand (`matches the trees of gale-wood/wind.ts at 0, 0.5 and 1`), so `windAt()` cannot drift from the numbers `wind.ts` has today; a change of `wind.ts` is caught only once roadmap step 5 moves the demo onto `windAt()` — done in roadmap step 5, sprite-fields decision 76 (§8).
2. **The result is `{amplitude, frequency, speed, strength, eased}`**, a fresh plain object per call, not frozen, not shared; `amplitude`, `frequency`, `speed` go to `waveAmplitude`, `waveFrequency`, `waveSpeed` (§4).
3. **`strength` is the clamped input and `eased` its square.** `wind.ts` has two curves: amplitude, frequency, speed and the leaf speed are linear in the strength, the leaf rate rises with its square; `strength` makes the leaf speed (`0.5 + 4.5 · strength`) reachable on its linear curve (§4).
4. **The option names are `amplitude`, `frequency`, `speed`**, each a pair `[breeze, storm]` in the units of the uniform it feeds (metres, waves per metre, waves per second) (§4).
5. **Defaults are the trees of `wind.ts`**: `amplitude [0.2, 1.4]`, `frequency [0.05, 0.12]`, `speed [0.15, 0.6]`; a range left out takes its default on its own, so `{amplitude: [0.08, 0.5]}` gives grass the amplitude of grass and the wave of the wood (§4).
6. **Blend is `breeze · (1 − t) + storm · t`**, not `breeze + (storm − breeze) · t`: the ends are the given numbers to the last bit (§4, §9).
7. **A strength outside 0 … 1 is clamped**, as a slider's end is; `strength` of the result shows the clamped value. A strength that is no finite number is refused with a `RangeError` (§4, §9).
8. **A range is refused unless it is an array of exactly two finite numbers** (`TypeError` for the shape, `RangeError` for a non-finite end). Any finite pair is allowed: an equal pair is a constant (to rounding), a pair with the storm below the breeze falls with the strength, a negative speed runs the wave the other way (§4, §9).
9. **Options that are no object, and a key other than `amplitude`, `frequency` and `speed`, are refused with a `TypeError`** naming the known keys, so a typo does not leave the defaults in place unseen (§4, §9).
10. **The types are `WindValues` (the result), `WindOptions` and `WindRange`** (`readonly [breeze: number, storm: number]`), so no name of the demo's `Wind` is taken by accident (§6).

Where the build of phase D sharpened the first draft, each stated now in the section named:

1. **Colour order**: the colour stage runs at `ColorOrder.Dissolve + 50` (450), after `Dissolve` and before `ColorOrder.Pass`, with no new key on `ColorOrder`; it breaks up what the dissolve left, its glowing edge included, both only lower the alpha so the cut is the same in either order, and a pass's `ShadowMask` runs after both (§11).
2. **Mesh order**: the mesh stage runs at `MeshOrder.Offset + 50` (150), after `wave()` and before `MeshOrder.Project` (`PlanarShadow`), `Mirror` and `Hide`: a shadow and a reflection slip with their object, a hidden object still collapses (§5.2).
3. **The right of the camera on a mesh kind** is `cameraRightLocal()`, in the local space of the mesh after the built-in placement, flattened onto the ground with its length floored at `1e-6`, so a shift never changes the height of a vertex and with it its band (§5.2, §11).
4. **Height above the foot**: the mesh stage takes `position.y − instancePosition.y` of the placed vertex, the colour stage the height of three's `positionLocal` varying, the vertex as the mesh stages left it (§5.2).
5. **Band**: `B = max(floor(glitchBands), 1)`, the band `min(floor(u + 0.001), B − 1)` of `u = clamp(h / max(glitchHeight, 1e-6), 0, 1) · B`; the bias of a thousandth of a band puts a vertex on a border into the band above on both forms (§5.1).
6. **Hash**: the integer hash `pcg3d` of `Dissolve` through its internal `cellHash`, on the integer bits of the cell corner — the instance seed on the float bits of the position — with the step wrapped at 4096 to keep the corner small; the same `time` and instance give the same bands and blocks on every browser and device, and a sprite and a model agree (§5.2).
7. **Defaults**: `glitchBands` 8, `glitchHeight` 1, `glitchShift` 0.25 units, `glitchRate` 12; `glitchColors` became the two uniforms `glitchColorA` `[0, 1, 1]` and `glitchColorB` `[1, 0, 1]`, since a uniform of a feature is a float or a vec2 to vec4 and holds no pair of colours (§5.3).
8. **Shift and amount**: the stages read `clamp(glitch, 0, 1)`, so an easing that overshoots glitches as at its end; the shift is `glitchShift · glitch · (2 · draw − 1)` along the flat right (§5.1).
9. **The look**: every term is scaled by the glitch or by `step(1e-6, glitch)`, so glitch 0 leaves the colour bit for bit — flicker, four scanlines a band, a band tint of 0.35, a fringe line of the bottom 0.15 of a band, blocks a band high and as wide, all of them gone at 1 (§5.1).
10. **In a pass that projects** the shadow slips band by band with its object, and the colour stage runs before `ShadowMask`, so blocks drop the shadow's coverage and all of it goes at 1; the shadow reads the projected height, near the foot, so it breaks up with its object, not block for block (§5.2).
11. **`GroundShadowMap`**: a glitch counts as running through the hook of phase A, `RUNS_WITH_TIME`, with `glitch` between 0 and 1; the hook is state-based, so a held glitch keeps redrawing — the near map in every frame, the middle and far maps four times a second — while `time` runs and is written (§2.1, §5.2).
12. **`glitchHeight` on an `ImpostorField`** is set per species, as `waveHeight`, the same value on both forms (§5.3).
13. **Impostor bands** lie by the height of the quad vertex `ImpostorPlacement` placed; under a camera far above the horizon the quad leans and its bands lie a little closer to the centre than the model's, so the browser test compares under a level camera (§5.2, §8).
14. **The colour stage reads the absolute height above the foot**, so a reflection mirrored at the foot glitches as its object does and nothing below the foot turns solid fringe; the fringe line is gated off at the foot itself, where a sprite lying flat on the ground sits whole (§5.2).
15. **In a `GroundShadowMap`** the shadow of a glitching object slips its bands along world `+x`, the right of the map's camera, not the viewer's (§2.1, §5.2).

## 1. Goal

Four things a scene of standing scenery needs, written once each and reusable on their own — with or
without the fields of `sprite-fields.md`:

- **`GroundShadowMap`** — the shadows of impostors on the ground, drawn from above into maps the ground,
  the grass and the figures read. Today `palm-grove` writes it for itself (`GroundShade.ts`), and
  `gale-wood` has no shadow at all.
- **`LightPatches`** — slow patches of cloud and leaf shadow drifting over everything with the wind, on
  a sprite, a model and a plain material alike.
- **`windAt()`** — a wind from a breeze to a storm as the uniforms of `wave()`, today
  `gale-wood/wind.ts`.
- **`Glitch`** — an object that glitches as a broken render: bands slipping sideways, fringes of cyan and
  magenta, flicker, blocks dropping out; on a sprite and a model alike, as `Dissolve` is.

What a reader should take away in one line each, and what the catalog entries lead with:

- *`GroundShadowMap`: the shadows of your impostors on the ground and on everything standing low on it.*
- *`LightPatches`: light that moves over a still scene.*
- *`windAt()`: one number from breeze to storm, the sway of every plant to match.*
- *`Glitch`: an object that breaks up like a broken render and comes back — on sprites and models.*

The measures of the goal:

- `gale-wood` shows shadows under every tree on ground, grass, flowers and folk, patches of light
  drifting with the wind, and a wind panel through `windAt()` (`sprite-fields.md` §8);
- a tree of `hacker-wood` glitches away and in again through `Glitch` (`sprite-fields.md` §9);
- each effect looks the same on the sprite and on the model of an impostor field, so nothing jumps at
  the hand-over;
- each has its guide section and catalog entry and runs in a scene without any field.

## 2. `GroundShadowMap`

### 2.1 What it is

The shadows of standing objects on the ground, in three maps seen from straight above, each a square of
`mapSize` texels, 1 in shadow and 0 in the sun — the design of `palm-grove/GroundShade.ts`, moved into
the library:

- the **far** map over the whole extent, with mipmaps, drawn when the sun moves or the objects change;
- the **middle** map around the camera, drawn again each time the camera has moved a sixteenth of its
  side;
- the **near** map around the camera with four samples a pixel, as wide as the next power of two above
  the height of the camera, so a camera high up sees it sharp as well, drawn again each time the camera
  has moved an eighth of its half and when it changes its size.

The near and the middle map follow the camera on their texel grid, so they do not swim. A reader takes
the near map, fading into the middle one, fading into the far one. Shadows that overlap blend by the
larger value, so two shadows over each other are no darker than one.

What it draws: every object of an `ImpostorField` as the light sees it — near objects included, so a
shadow never changes at the hand-over —, and meshes of one's own flattened onto the ground along the sun
(`palm-grove` adds its dish so). As `GroundShade` does, the map keeps a mirror of each species in a scene
of its own — one `FeatureSprites` per species with an `ImpostorShadowPass` of white blended by the larger
value — and keeps it in step with the field through the field's change events and its species' sheets
(`sprite-fields.md` §3.2). The mirror costs memory and the writes of the changes; it lets the map draw
without touching the field's chunks, whatever `shadow` the field has.

**Shadows that move.** A shadow sways, dissolves and glitches with its tree where the eye would see the
difference:

- the **near** map draws the mirror with the mesh and colour stages of the field's features — `wave()`,
  `Dissolve`, `Glitch` —, and is drawn again **every frame** in which something in it moves: a sway of
  an amplitude above 0, a dissolve or a glitch running. A scene in a breeze draws its near map every
  frame; a still scene does not;
- the **middle** and **far** maps draw the objects at rest — the wave left out (`without`) —, but with
  their dissolve, glitch and `visible`, so no shadow lies under a tree that has not grown in. They are
  drawn again when objects are planted, freed, moved or hidden, and at most four times a second while
  a dissolve or a glitch runs in them.

What counts as a change is what the field reports (`sprite-fields.md` §3.2): a plant, a free, a move, a
write of `visible`, and a species that wrote a dynamic attribute in the frame.

In an endless field (`sprite-fields.md` §2.10) the far map has no whole extent: it follows the camera as
the middle one does, over `farHalf`, and is drawn again when squares come and go.

### 2.2 Who reads it

- a plain material through the node `shadeAt(xz)` — the ground: `mix(lit, inShadow, map.shadeAt(positionWorld.xz))`;
- a sprite or a model through the feature `groundShade(map)`, a colour stage that darkens by the map at
  the foot of the sprite or instance: grass, flowers, folk — what stands low, so a shadow on its foot is
  a shadow on all of it. A tree is not darkened by it: a shadow on its foot says nothing of its crown.

How dark the shadow is, is the reader's: `shadeAt()` answers the amount, the material mixes.

### 2.3 API

```ts
const shadows = new GroundShadowMap({mapSize: 2048, nearHalf: 32, middleHalf: 192, farHalf: 1200});
shadows.add(forest); // an ImpostorField: every object, through its sheets
shadows.addMesh(dish); // flattened onto the ground along the sun
shadows.setSun(towardsSun);

ground.colorNode = vec4(mix(lit, shade, shadows.shadeAt(positionWorld.xz)), 1);
const Grass = defineSprite({base, features: [...PLANT, groundShade(shadows)]});

// once per frame, before the draw
shadows.update(camera, renderer);
```

- **`add(field)`** and **`remove(field)`**: the objects of an impostor field cast; the map follows its
  planting, freeing, moving and hiding by the field's change events.
- **`addMesh(mesh)`** and **`removeMesh(mesh)`**: a mesh of one's own casts, flattened.
- **`update(camera, renderer)`** moves the near and middle maps along and draws what the sun, the camera
  or the objects changed; a frame without a change draws nothing.
- **`dispose()`** releases the maps and their scene; never a field or a mesh of the caller.

## 3. `LightPatches`

Slow patches of shadow — clouds, leaves far above — drifting over the ground with the wind. A noise over
the world XZ plane, scrolled along `windDirection` by `time`, multiplies the light between
`lightPatchesShade` and 1.

- the feature `LightPatches`, a colour stage at the world position of the fragment — on a sprite and on a
  model alike, so an impostor and its model darken the same where they stand;
- the node `lightPatchesAt(positionWorld)` for a plain material, with the same uniforms passed in, so the
  ground drifts in step with what stands on it.

Uniforms: `lightPatchesScale` (the size of a patch, in units), `lightPatchesShade` (how dark, 0.65 to
start), `lightPatchesSpeed`; `windDirection` and `time` are shared with `wave()`, so the patches drift
with the sway.

## 4. `windAt()`

```ts
const trees = windAt(0.7, {amplitude: [0.2, 1.4]}); // metres at a breeze and at a storm
const grass = windAt(0.7, {amplitude: [0.08, 0.5]});
forest.setUniform('waveAmplitude', trees.amplitude);
meadow.setUniform('waveAmplitude', grass.amplitude);
leaves.rate = 2 + 30 * trees.eased; // a value of the page's own, on the same curve
```

One strength from 0 (a breeze) to 1 (a storm) answers the uniforms of `wave()` for one layer —
`amplitude`, `frequency`, `speed` —, each between its breeze and its storm value on the curve of
`gale-wood/wind.ts`, and `eased`, the strength on that curve, for values of the page's own: the leaves
of `gale-wood` take their rate and speed from it. The ranges are the layer's: a tree sways by a small
share of its height in a storm, grass by most of its own, so one share for all would be wrong for
both. Without ranges the values of the trees of `wind.ts` are taken. A strength out of 0 to 1 is
clamped, as a slider's end is; a value that is not finite is refused.

## 5. `Glitch`

### 5.1 What it looks like

`glitch` 0 is the object whole, 1 the object gone, and in between it breaks up as a broken render:

- **bands slipping**: the object is cut into `glitchBands` horizontal bands over its height, and each band
  shifts sideways — along the right of the camera — by an amount drawn anew `glitchRate` times a second,
  larger with `glitch`. The shift moves vertices, so between two rows of vertices it is a shear; the
  hard edge of a band is drawn by the colour stage, a bright fringe line at each band border, so the
  band reads as cut on every form, however its geometry is divided;
- **fringes**: each band takes a fringe of `glitchColors` — cyan or magenta to start —, as a channel of a
  broken signal would. A true offset of the colour channels reads neighbouring pixels, which no stage of
  a feature can; the fringe imitates it;
- **flicker and scanlines**: the brightness jumps from step to step, and thin dark lines run across;
- **blocks dropping out**: blocks of the object vanish through a blocky noise, more of them with
  `glitch`, all of them at 1.

### 5.2 How it runs on both forms

A mesh stage after the placement shifts the bands — on a quad, the rows of a grid base move as the
rows of a `wave()` do: an impostor's eight rows (`ImpostorSpriteKind`, `gridBase({columns: 1, rows: 8})`)
carry the default of eight bands; on a model, every vertex by the band of its height —, and a colour
stage in the band of `Dissolve` makes the band edges, the fringes, the flicker, the scanlines and the
blocks, by the height of the fragment above the foot on both forms, so the bands lie alike. It fills the `mesh` and
`color` slots only and reads neither frame nor uv, so a sprite kind and a mesh kind both take it, and the
sprite and the model of an impostor field glitch alike. Passes draw its mesh stage and run after its
colour stage, so a shadow glitches with its object.

### 5.3 API

`Glitch` brings the dynamic attribute `glitch` (0 for a new sprite or instance) and the uniforms
`glitchBands` (bands over the height of the object, 8 to start), `glitchHeight` (that height, in units —
a field sets it per species, as `waveHeight`), `glitchShift` (the largest shift, in units),
`glitchRate` (steps a second, 12 to start) and `glitchColors`; `time` is shared with `wave()` and
`AnimatedFrames`.

```ts
const Tree = defineMeshKind({features: [InstancePosition, Yaw, InstanceScale, Glitch]});
// glitch away over half a second, move, glitch in
tree.glitch = Math.min(1, elapsed / 0.5);
```

## 6. Module, refusals

`GroundShadowMap` and `LightPatches` beside the impostors in `src/sprites/impostor/` or a module of their
own; `windAt()` beside `wave()`; `Glitch` beside `Dissolve` in `src/sprites/features/`; each re-exported
through its `public-api.ts`.

Refused, in the words of the library's rules (`AGENTS.md`, "Error and warning messages"):

- `new GroundShadowMap()`: a `mapSize` that is no power of two from 256 to 8192; a half that is not
  positive and finite, or a near half larger than the middle one;
- `add()`: an object that is no `ImpostorField`; `addMesh()`: an object that is no `Mesh`;
- `windAt()`: a strength that is not finite;
- `Glitch` and `LightPatches`: nothing of their own beyond the refusals of a feature.

## 7. Approaches considered

- **Three's shadow maps for the ground**: whether they take the `positionNode` of a mesh kind and the
  placement of an impostor is open (`feature-meshes.md` §12), and the grass would not read them; the map
  from above is what `palm-grove` proved.
- **A glitch as a post effect of the stage**: a true channel offset, but over the whole picture or behind
  a mask of its own; a feature glitches one object among many, on both forms, and its shadow with it.

## 8. Phases

| phase | what | done when |
| --- | --- | --- |
| **A** — `GroundShadowMap` | §2: the three maps, `add()` of an impostor field, `addMesh()`, `shadeAt()`, `groundShade()`, the endless far map; guide section, catalog entry, specs, browser test | a field of trees shadows the ground and grass sprites beside it, the shadow of a near tree as of a far one, under both renderers |
| **B** — `LightPatches` | §3; guide section, catalog entry, browser test | a sprite, a model and a plain plane under one patch darken alike |
| **C** — `windAt()` | §4; guide section, catalog entry, specs | the values of `gale-wood/wind.ts` for trees, grass and leaves at 0, 0.5 and 1 |
| **D** — `Glitch` | §5; guide section, catalog entry, specs, browser test | a sprite and a model of one object at `glitch` 0, 0.5 and 1 compared by pixels: whole, broken in the same bands with fringes, gone |

They are built after phases A to C of `sprite-fields.md`, whose impostor field `GroundShadowMap` reads,
and before its phases D to G, whose demos use them.

## 9. Tests

- Specs: the maps follow the camera on their texel grid; a still frame draws nothing; a swaying one
  draws the near map alone; an object planted, freed, moved or hidden redraws the maps that see it; a
  mesh moved beside the camera redraws the near map alone, and a map it left stale is drawn once the next one in
  moves; a running dissolve redraws the middle and far maps at most four times a second; `windAt()` at its ends and in between,
  clamped beyond; `Glitch` adds its attribute and stages to a sprite kind and to a mesh kind; every
  refusal of §6.
- Browser tests under WebGPU and WebGL 2: the shadows of §8 A, the ground after a mesh and then the camera have
  moved against that of a map built there, the patches of §8 B, the three states of
  §8 D.

## 10. Not built, and why

- **Shadows on a crown from another tree**: the map lies on the ground; a crown in the shadow of its
  neighbour would need a shadow of the trees in 3D, which the impostors cannot cast into each other.
- **A true channel offset in `Glitch`**: a stage cannot read neighbouring pixels (§5.1).

## 11. Left to the builder

- how the colour stage of `LightPatches` and of `groundShade()` reads the world position of a fragment or
  the foot of a sprite on each form;
- where in the order of colour stages `Glitch` lies against `Dissolve`;
- how the right of the camera reaches the mesh stage of `Glitch` on a mesh kind.
