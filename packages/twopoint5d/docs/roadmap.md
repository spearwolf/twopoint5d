# Roadmap

What is scheduled, in the order it is built. Each step is one phase of a proposal: the proposal is the
spec, this file only says what comes when and what is done. A step is ticked off in the commit that
finishes it, and every step gets an implementation plan of its own before its build starts.

The order holds the dependencies: no demo waits on a part that is not built
([`sprite-fields.md`](proposals/sprite-fields.md) §7, "Order with its neighbours").

## Scheduled: fields, natural scattering, scenery effects

**1 — The fields**

- [x] **`SpriteField`** — standing sprites of one kind in chunks of the ground: sized, grown, culled,
  uploaded by the field ([`sprite-fields.md`](proposals/sprite-fields.md) §7, phase A)
- [x] **`ImpostorField`** — models near the camera, impostors far off, one handle per object, the
  impostor shadow; reading the objects, change events (`sprite-fields.md` §7, phase B)
- [x] **`plantFrom()` and `pick()`** — an impostor field out of an instanced `.glb`, the tilt rule; the
  object under the pointer (`sprite-fields.md` §7, phase C)

**2 — Natural scattering**

- [x] **`Scatter`** — thickets and clearings, groves, spacing and size by place, seamless across
  squares, `squareJob()`, `findPlace()` ([`natural-scatter.md`](proposals/natural-scatter.md) §7, phase A)
- [x] **Layers** — undergrowth that follows the trees: `under`, `avoid`, `around` (`natural-scatter.md`
  §7, phase B)

**3 — Scenery effects**

- [x] **`GroundShadowMap`** — the shadows of impostors on the ground and what stands low on it
  ([`scenery-effects.md`](proposals/scenery-effects.md) §8, phase A)
- [x] **`LightPatches`** — light that drifts over a still scene (`scenery-effects.md` §8, phase B)
- [x] **`windAt()`** — breeze to storm as the uniforms of `wave()` (`scenery-effects.md` §8, phase C)
- [x] **`Glitch`** — an object that breaks up like a broken render, on sprites and models
  (`scenery-effects.md` §8, phase D)

**4 — The endless field**

- [x] **`FieldSquares`** — an endless field through `Map2D`, a rectangle around the camera, a shared
  time budget, `replant()` (`sprite-fields.md` §7, phase D)

**5 — The demos**

- [x] **`gale-wood` onto the fields** — endless, scattered as a forest grows, lit and shadowed, its
  cameras free (`sprite-fields.md` §7, phase E; §8)
- [x] **`hacker-wood`** — the painted horror wood out of a `.glb`, the hacker and the serpents of characters,
  trees that glitch away on a click (`sprite-fields.md` §7, phase F; §9)

**6 — The agent package**

- [x] **Skill, catalog, capability map** for all of the above (`sprite-fields.md` §7, phase G;
  `natural-scatter.md` §9)

## Scheduled: an open world with hills

`Terrain`, `Wind`, `Water`, shadows on hills, `ObjectSquares`, `GroundTracks` and `GrassField`, in that order. Their
steps, what each waits for and what is done stand in [`docs/fahrplan.md`](../../../docs/fahrplan.md) of the
repository, and only there.

## Optional, the maintainer's call

- [ ] **Briefing eval of feature meshes** — a brief "a forest of my `.glb` trees, swaying, growing in"
  counts whether an agent reaches for `FeatureMeshes` or hand-rolls an `InstancedMesh`
  ([`feature-meshes.md`](proposals/feature-meshes.md) §10); it costs runs.

- [ ] **The guide examples that never clear** — 21 complete examples start a display without
  `setClearColor()`, so whatever moves in them leaves a trail. The examples, the background and three
  ways out: [#73](https://github.com/spearwolf/twopoint5d/issues/73).

- [ ] **A backdrop layer that repeats sideways** — people place copies of the image by hand, though a
  `Map2D` with one large tile already does it to the pixel. The recipe, the catalog entries that lead in a
  circle, and whether a helper class is worth it: [#74](https://github.com/spearwolf/twopoint5d/issues/74).

## Done

- [x] **Feature meshes**, phases A to E — `FeatureMeshes`, `defineMeshKind()`, `wave({weight: 'height'})`,
  `Dissolve`, `palm-grove` onto it, the demo `gale-wood`, the skill recipe
  ([`feature-meshes.md`](proposals/feature-meshes.md) §7)
