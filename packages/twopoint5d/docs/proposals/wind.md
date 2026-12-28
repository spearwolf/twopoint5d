# Proposal: wind — gusts that run over the land, one for everything that bends

Status: **specified** — nothing is built. The working model is `gustAt` in `atmosphere.ts` of the lookbook demo
`shieldmaiden-ride`, which this proposal generalizes.

## 1. Goal

In `shieldmaiden-ride` one sees the wind: a gust crosses the meadow as a wave of bent, bright grass, takes the
flowers along and runs on over the bare ground behind the last blade. It works because all of them read one
number at their place, and that number travels.

The library cannot do that yet. `wave()` moves every sprite by one endless sine, and its phase hangs on
`x + z`: the wave runs along that diagonal whatever `windDirection` says, which turns only the way things lean.
`windAt()` turns a strength into the uniforms of that sine, for the whole field at once. Both suit a breeze in a
wood; neither has a gust that is *here* and not yet *there*. In the demo itself the trees sway by `wave()` and
miss the gusts that pass under them.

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

The demo places the noise at `time · speed`, as `wave()` places its phase at `waveSpeed · time`. Change the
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
  `size`, the length of a front along the wind, 190 units.
- **`strength`** may be written at any time. **`direction`** is fixed; `x` and `z` answer it, of length 1.
- **`update(seconds)`** moves the gusts on.
- **`gustAt(x, z)`** answers the gust at a place, 0 to 1. **`gustNode(xz)`** is the same as a TSL node, in the
  vertex and the fragment stage.
- **`directionNode`**, **`strengthNode`**: for a shader of the page's own.
- **`bendByWind(wind, options)`**, a feature: `weight` `'top'` or `'height'` as `wave()` has them; `bend`, how
  far the top goes at a breeze and at a storm, in units, `[0.08, 0.5]` without it, which is grass; `sway`, the
  share of the small sine, 0.15. Its uniform `windHeight`, 1 at the start, is the height a model reaches its full
  bend at, one per species, as `waveHeight` is.
- **`dispose()`** releases the noise texture.

`water.setWind(wind.x, wind.z, wind.strength)` ([`water.md`](water.md) §3) turns the swell with it, and
`setUniform('windDirection', wind.x, wind.z)` the drift of `LightPatches`.

## 4. How it works

- **The noise** is a `DataTexture` of 256 × 256 with two channels of a byte, repeating, filled in the
  constructor from the hashes of `src/scatter/`. `gustAt()` interpolates the array as the sampler does.
- **The stage** of `bendByWind()` runs at `MeshOrder.Offset`, where `wave()` runs. It reads the gust once, at the
  foot of the instance, so a plant bends as one. The offset is weighted by the square of the height and lowers the
  vertex by what the bend takes, so a plant in a storm grows no longer.
- **Prints first.** `bendByTracks()` ([`ground-tracks.md`](ground-tracks.md) §4) runs before it, and trodden
  grass, lying low, catches little wind.
- **The wind belongs to nobody's kind.** Its nodes are shared by every feature and material that reads them, as
  those of a `GroundShadowMap` are, so there is no uniform to write per field.
- **Shadows sway along.** `GroundShadowMap` draws its near map in every frame in which a field sways, and its
  farther maps at rest; it tells by the name `wave` and by `waveAmplitude`. It treats `bendByWind()` alike and
  asks the wind whether it has moved on.

## 5. Module, refusals

A module of its own, `src/wind/`, re-exported through its `public-api.ts`; it uses `src/sprites/` for the
feature and the hashes of `src/scatter/`.

Refused, in the words of the library's rules (`AGENTS.md`, "Error and warning messages"):

- `new Wind()`: a `direction` that is no pair of finite numbers or has the length 0; a `strength` outside 0 to 1;
  a `speed` that is no pair of finite numbers of 0 or more; a `size` that is not positive and finite;
- a write of such a `strength`, which leaves the old one; `update()` with seconds that are not finite or below 0;
- `gustAt()` at a place that is not finite;
- `bendByWind()`: what is no `Wind`, or a disposed one; a `weight` it does not know; a `bend` or `sway` that is
  not finite; `'top'` on a mesh kind, as `wave()` refuses it;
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
| **B** — the demo | `shieldmaiden-ride` onto it: `gustAt` goes from `atmosphere.ts` and its copy for the CPU from `Prairie.ts`; the trees bend by `bendByWind()` | the gust that bends the grass bends the trees above it, and the look of the meadow is unchanged |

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
  whole pattern around the origin of the world. A page fades to another `Wind`.
- **Wind behind hills and in the lee of trees.** Nobody misses it, and it would need the shape of the land.
- **Cloth, hair and ropes.** They take `gustAt()` as a force; how they hang is another feature.
- **The shadows of clouds.** They are light, and `LightPatches` has them.

## 11. Left to the builder

- whether `windAt()` helps to choose `bend`, or the pair is enough;
- how the name of the catalog entry `wind`, which holds `windAt()` today, goes with the new class;
- whether particles take the wind as a velocity of their own.
