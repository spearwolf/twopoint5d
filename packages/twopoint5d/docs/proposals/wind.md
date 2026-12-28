# Proposal: wind — gusts that run over the land, one for everything that bends

Status: **implemented** — see the guide section
["Gusts that run over the land: `Wind`"](../open-world.md#gusts-that-run-over-the-land-wind) in `docs/open-world.md`;
held by the specs in `src/wind/` and `GroundShadowMap.fields.spec.ts` and by `wind.test.js` in `twopoint5d-testing`. The
agent package of §9 stands in the catalog entry `gusts`, a row of the skill's table and a step of its recipe "Open
world". The gusts of the lookbook demo `shieldmaiden-ride` were the working model; its blades, flowers, trees, hair and
capes feel one `Wind` now.

Where the build of phase A left the first draft, each with the section that now states it:

1. **A third weight, `'hang'`** (§3). The draft held what stands; a banner, laundry or a lamp hangs from its instance
   position and swings by its lower end. It takes `windHeight` as the length below that place.
2. **`size` is about how far the gusts lie apart, 45 units**, not the length of a turn of the noise, 190 (§3). The
   turn is eight times as long and nobody sees it; a page picks a number it can look at. Measured along the wind, a
   gust begins every 54 to 61 units and is 17 units long in a breeze, 24 at half strength and 35 in a storm.
3. **The bend is an even curl** (§4): the stem is an arc of its own length, so its length is kept exactly, and the
   curl ends at 1.5 radians. A large `bend` therefore saturates at 0.6 of the height and folds nothing to the ground.
4. **`windBend` is a uniform beside `windHeight`** (§3): one feature serves every species of an `ImpostorField`, and a
   shrub gives way by less than a pine.
5. **`'top'` needs `QuadSize`** (§5): to keep its length a sprite has to know it. It weighs the picture, so grass that
   `bendByTracks()` treads down would come down through the ground: the pair is refused, and that grass takes
   `'height'`, which weighs how high it still stands.
6. **The options type is `WindSettings`** (§3), because `WindOptions` is the published type of `windAt()`.
7. **The sway has a clock of its own in the wind** (§4), added up as the way of the gusts is; no `time` is written.
8. **Out of a turning wind there is no second `Wind` to fade to** (§10): a kind bends by one.
9. **The noise is read from its middle, across the wind** (§4). What stands still sees one line of the noise pass by, and
   the line through the origin of the world, where most stages stand, was its poorest: in a storm a gust blew there for
   8 % of the time, over the land for a third. Read half a turn aside it has as many gusts as the land.
10. **`drift` says how far the gusts have come** (§3), in units and not wrapped: the first page built on the wind added
    the same way up a second time, from the same speeds, to have its painted mist travel with the gusts.
11. **`isDisposed`** is public on every block of an open world, and an argument that is refused before `dispose()` is
    refused after it as well, as `resource-lifecycle.md` asks. `disposed-blocks.spec.ts` holds it for all of them.

## 1. Goal

In `shieldmaiden-ride` one sees the wind: a gust crosses the meadow as a wave of bent, bright grass, takes the
flowers along and runs on over the bare ground behind the last blade. It works because all of them read one
number at their place, and that number travels.

The library cannot do that yet. `wave()` moves every sprite by one endless sine, and its phase hangs on
`x + z`: the wave runs along that diagonal whatever `windDirection` says, which turns only the way things lean.
`windAt()` turns a strength into the uniforms of that sine, for the whole field at once. Both suit a breeze in a
wood; neither has a gust that is *here* and not yet *there*. A tree
that sways by `wave()` above such a meadow misses the gusts that pass under it.

`Wind` is that number: how hard it blows at a place, the same for the shader and the page.

What a reader should take away in one line, and what the catalog entry leads with: *`Wind` sends gusts over your
land, and grass, trees, flags and your own code all feel the same one at the same place.*

The measures of the goal:

- a gust is seen crossing a field in the direction of the wind, for any direction;
- grass, flowers, trees and a cape beside each other bend in the same gust;
- `gustAt(x, z)` on the CPU and `gustNode(xz)` in the shader differ by less than 0.02;
- a change of the strength never makes the field jump;
- `wave()` and `windAt()` stay as they are, to the last bit.

## 2. Concepts

### 2.1 A gust is a place in a noise that travels

Two octaves of a tiling noise lie over the ground and drift along the wind. The broad one makes the fronts,
wider across the wind than along it; the finer one runs a little faster and breaks them up. A smooth threshold
turns their sum into the gust, 0 calm to 1 its crest. A stronger wind lowers the threshold, so gusts come more
often and last longer.

The noise is a small texture made from the library's integer hash, and the page keeps the same bytes in an
array. So both sides read one thing, and hundreds of thousands of blades pay two texture reads instead of a
noise worked out per vertex.

### 2.2 The way it has come, not the time

The obvious way is to place the noise at `time · speed`, as `wave()` places its phase at `waveSpeed · time`. Change the
speed after ten minutes, and the whole field jumps by ten minutes of difference. `Wind` adds up the way instead:
each `update()` moves the drift on by the speed of that moment. The strength can follow a slider or a storm that
comes up.

### 2.3 Lean, gust and sway

What stands in the wind does three things at once: it **leans** a little all the time, more in a strong wind; the
**gust** presses it farther; and in between it **sways** by a small sine of its own, shifted from plant to plant.
`bendByWind()` is the feature that does all three, for sprites, impostors and models.

## 3. API

The names are those of the proposal; the build may sharpen them, and the guide states the final ones.

```ts
const wind = new Wind({direction: [0.86, 0.51], strength: 0.5});

const Flower = defineSprite({
  base: gridBase({columns: 1, rows: 4}),
  features: [...PLANT, bendByWind(wind, {weight: 'top'})],
});
const trees = new ImpostorField({
  features: [bendByWind(wind, {weight: 'height', bend: [0.2, 1.4]})],
  chunkSize: 80,
});

// a gust seen on the bare ground
ground.colorNode = mix(earth, bright, wind.gustNode(positionWorld.xz).mul(0.2));

// once per frame
wind.strength = storm.value;
wind.update(delta);
cape.push(wind.x, wind.z, 1.2 + 3.4 * wind.gustAt(rider.x, rider.z));
```

- **`new Wind(options)`**: `direction` as x and z, `[1, 0]` without it, any length above 0; `strength` 0 to 1,
  0.5 without it; `speed`, how fast the gusts travel at a breeze and at a storm, `[4, 13]` units a second;
  `size`, about how far the gusts lie apart along the wind, 45 units; a gust is about half as long and twice as wide
  as it is long.
- **`strength`** may be written at any time. **`direction`** is fixed; `x` and `z` answer it, of length 1.
- **`update(seconds)`** moves the gusts on.
- **`gustAt(x, z)`** answers the gust at a place, 0 to 1. **`gustNode(xz)`** is the same as a TSL node, in the
  vertex and the fragment stage.
- **`directionNode`**, **`strengthNode`**: for a shader of the page's own.
- **`drift`**: how far the gusts have come along the direction, in units, for what travels with them as a whole.
- **`bendByWind(wind, options)`**, a feature: `weight` `'top'` or `'height'` as `wave()` has them, or `'hang'` for
  what hangs from its instance position; `bend`, how far the moving end goes at the crest of a gust, at a breeze
  and at a storm, in units, `[0.08, 0.5]` without it, which is grass; `sway`, the share of the small sine, 0.15.
  Its uniforms are `windBend`, which starts at `bend`, and, with `'height'` and `'hang'`, `windHeight`, 1 at the
  start: the height a model reaches its full bend at, one per species, as `waveHeight` is.
- **`dispose()`** releases the noise texture.

`water.setWind(wind.x, wind.z, wind.strength)` ([`water.md`](water.md) §3) turns the swell with it, and
`setUniform('windDirection', wind.x, wind.z)` the drift of `LightPatches`.

## 4. How it works

- **The noise** is a `DataTexture` of 256 × 256 with two channels of a byte, repeating, filled in the
  constructor from the hashes of `src/scatter/`. `gustAt()` interpolates the array as the sampler does.
- **The stage** of `bendByWind()` runs at `MeshOrder.Offset`, where `wave()` runs. It reads the gust once, at the
  foot of the instance, so a plant bends as one: three tenths of the bend always, seven at the crest of a gust, and
  the sway about both. The stem is an arc of even curl: the chord to a point of it leans by half the curl up to there
  and is shorter by `sin(half) / half`, so the offset grows by about the square of the height, the vertex comes down,
  and a plant in a storm grows no longer. The curl ends at 1.5 radians. The direction of the world is turned into the
  space of the mesh.
- **Prints first.** `bendByTracks()` ([`ground-tracks.md`](ground-tracks.md) §4) runs before it, and under
  `'height'` trodden grass, lying low, catches little wind; `'top'` reads the picture, not where it lies, and is refused there (§5).
- **The wind belongs to nobody's kind.** Its nodes are shared by every feature and material that reads them, as
  those of a `GroundShadowMap` are, so there is no uniform to write per field.
- **Shadows sway along.** `GroundShadowMap` draws its near map in every frame in which a field sways, and its
  farther maps at rest; it tells by the name `wave` and by `waveAmplitude`. It leaves `bendByWind()` out of the
  farther maps by its name as well, and for the near one compares a count the wind raises with every `update()` above
  0 seconds and every change of its strength, unless `windBend` is zero in every species.

## 5. Module, refusals

A module of its own, `src/wind/`, re-exported through its `public-api.ts`; it uses `src/sprites/` for the
feature and the hashes of `src/scatter/`.

Refused, in the words of the library's rules (`AGENTS.md`, "Error and warning messages"):

- `new Wind()`: a `direction` that is no pair of finite numbers or has the length 0; a `strength` outside 0 to 1;
  a `speed` that is no pair of finite numbers of 0 or more; a `size` that is not positive and finite;
- a write of such a `strength`, which leaves the old one; `update()` with seconds that are not finite or below 0;
- `gustAt()` at a place that is not finite;
- `bendByWind()`: what is no `Wind`, or a disposed one; a `weight` it does not know; a `bend` or `sway` that is
  not finite; `'top'` on a mesh kind, as `wave()` refuses it, on a sprite kind without `QuadSize`, and beside a
  feature named `bendByTracks`, naming `'height'` and `windHeight`;
- `defineSprite()` and `defineMeshKind()`: `bendByWind()` beside `wave({weight: 'top'})` or
  `wave({weight: 'height'})`, naming the one to take out.

## 6. Approaches considered

- **`wave()` with a gust as an option.** Its uniforms belong to each kind and each species; a gust has to be one
  for all, and its `time · speed` is what §2.2 leaves behind. Changing its sine would change every page that uses
  it.
- **`wave()` that runs along `windDirection`.** It would mend the diagonal but is still one endless sine, and it
  would change the look of `gale-wood` and `hacker-wood`.
- **The gust worked out from the value noise in the shader**, as `LightPatches` does. Fine for a few thousand
  sprites; per vertex of a meadow it is too much, and the CPU has no such noise to read.

Chosen: a texture that travels, with its bytes on both sides (§2.1).

## 7. Phases

| phase | what | done when |
| --- | --- | --- |
| **A** — the wind | `Wind`, `bendByWind()`, `GroundShadowMap` beside it; guide section, catalog entry, skill, specs, browser tests | the measures of §1 hold in the specs and tests |
| **B** — the demo, built | `shieldmaiden-ride` onto it: blades, ground, flowers, trees, hair and manes read one `Wind`; flowers and trees bend by `bendByWind()` | the gust that bends the grass bends the trees above it, and the look of the meadow is unchanged |

It needs none of the other proposals.

## 8. Tests

- Specs: a gust at one place stands downwind a moment later, for eight directions; the strength changed after an
  hour moves no gust; more of the land lies in gusts at a storm than at a breeze; `gustAt()` across the seam of
  the noise; `update(0)`; every refusal of §5; no allocation of `gustAt()` and `update()`.
- Browser tests, under WebGPU and WebGL 2: `gustNode()` drawn into a target against `gustAt()`; a sprite and a
  model at one place bend alike; the foot stays; the length of a plant at the strongest bend; the near shadow
  follows the tree.

## 9. Agent package

- **Catalog**: an entry for `Wind` and `bendByWind()`, "Good for" a meadow, a wood in a storm, flags and capes in
  one weather; "Not for" a single swaying sprite or the glyphs of a scroller (`wave()`). The entries `waves` and
  `wind` name it for gusts that travel.
- **Skill**: a row "gusts that run over a field", and a step in the open-world recipe of
  [`terrain.md`](terrain.md) §9.

## 10. Not built, and why

- **A wind that turns.** The fronts are longer across the wind than along it, so turning them would sweep the
  whole pattern around the origin of the world. A wind from elsewhere is another `Wind`, for the next scene.
- **Wind behind hills and in the lee of trees.** Nobody misses it, and it would need the shape of the land.
- **Cloth, hair and ropes.** They take `gustAt()` as a force; how they hang is another feature. A flag and a cable
  held at both ends are a line of a page's own around `gustNode()`, which the guide shows.
- **The shadows of clouds.** They are light, and `LightPatches` has them.

## 11. What was left to the builder

- **`windAt()` does not help to choose `bend`**: the pair says it all, and `Wind` blends it by its strength. The type
  `WindRange` of `windAt()` serves both.
- **The catalog entry `wind` keeps its name and its `windAt()`**; the new class has the entry `gusts` in the topic
  `open-world`, and the two name each other.
- **Particles take no wind of their own.** A `ParticleDef` is plain data, frozen and checked; dust that drifts is
  pushed by the page with `gustAt()`, a few lines the guide shows.
