# Proposal: scenery effects — ground shadows, patches of light, wind, glitch

Status: **specified**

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
  running dissolve redraws the middle and far maps at most four times a second; `windAt()` at its ends and in between,
  clamped beyond; `Glitch` adds its attribute and stages to a sprite kind and to a mesh kind; every
  refusal of §6.
- Browser tests under WebGPU and WebGL 2: the shadows of §8 A, the patches of §8 B, the three states of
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
