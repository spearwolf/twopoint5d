# Proposal: ground tracks — prints in the soil and grass that gives way

Status: **phases A and B implemented** — see [`docs/open-world.md`](../open-world.md), "Tracks in the ground:
`GroundTracks`"; `src/ground-tracks/` and `packages/twopoint5d-testing/test/ground-tracks.test.js`. Phase C, the
demo, is open. The working model is `Trail.ts` of the lookbook demo `shieldmaiden-ride`, which this proposal
generalizes. Deviations of the build from the first draft of this spec, which the sections below now state as
built:

- **`soil` is `depth`.** The fourth channel is how deep a print goes, into snow, ash and wet sand as into soil, or
  how dark the rubber on asphalt is.
- **`leave()` takes a `length`** (§2.5). A wheel leaves a line. Round prints every half radius do read as one, but a
  tyre of 0.12 units at 40 units a second would leave 670 of them a second, and where the crush of a kind is below 1
  they add up to more than one of them does. Drawn out by the way travelled, one print a frame covers any speed, and a
  chain keeps exactly the crush and the push of its kind.
- **A press has no `yaw`**: it is a disc, which looks the same whichever way it is turned. It has `alive` instead, as
  the handles of the fields have.
- **`prints` may be left out**, for tracks of presses alone, and `isDisposed` is public: whoever takes a
  `GroundTracks`, as `bendByTracks()` does, has to refuse a disposed one.
- **A push is drawn only where a kind has one.** Without it a print covers 1.35 radii instead of three.
- **The strength of the bend is a uniform**, `tracksStrength`, 1 at the start: a bush gives way less than grass.
- **The bend is a lean about the foot, not an arc.** An arc needs the height of the whole plant, which a stage does not
  know; a lean by the height of each vertex keeps the length without it (§4).
- **Push and depth fade alike.** What is to fade sooner is a kind of its own, as the wake of the demo is.
- **Prints that no longer show cost nothing**: they collapse in the vertex stage, and a kind without one that shows is no
  draw call.

## 1. Goal

A figure that walks through grass and leaves it untouched seems to float. In `shieldmaiden-ride` the blades
part around the legs of the unicorn, lie flat where it went and rise again, and the hooves leave their shape in
the path. All of it comes out of one small map around the rider; blades, flowers and ground read it.

`GroundTracks` is that map. It knows nothing of grass: it says at each place which way things are pushed, how
far they are trodden down and how deep a print lies.

What a reader should take away in one line, and what the catalog entry leads with: *`GroundTracks` lets
footsteps, wheels and landings mark the ground: grass bends away, prints stay and fade.*

The measures of the goal:

- a `SpriteField` of grass gives way to a walker with one feature in its kind and three calls a frame;
- 5000 prints cost one draw call per kind of print, and nothing is read back from the GPU;
- a frame in which nobody moves and nothing fades draws nothing;
- `shieldmaiden-ride` drops `Trail.ts` and looks as it does today.

It works on world x and z alone: on the plane y = 0 as on the hills of [`terrain.md`](terrain.md), which it
does not need.

## 2. Concepts

### 2.1 The map

A square of `size` units around a viewer, seen from straight above, in half floats:

| channel | what |
| --- | --- |
| red, green | the push along world x and z |
| blue | crush, 0 upright to 1 flat |
| alpha | depth, how far a print goes into the ground, 0 to 1 |

It follows the viewer on its texel grid, so tracks do not swim, and fades to nothing over its outer 3 %.

### 2.2 Prints and presses

A **print** is left behind and fades: a hoof, a wheel, an arrow that struck. A **press** is what stands there
now: a leg, a barrel. It lasts until it is freed.

Every one is a quad on the ground, drawn anew into the cleared map. The age of a print is worked out in the
shader from its time of birth, so a print is written once and never touched again.

### 2.3 Kinds of prints

What the prints of one sort share is their **kind**, named when the tracks are built: a shape, a life and a
capacity. The demo gives each print its own life in one ring of 1600, so a herd's short prints push out the long
ones of the rider. With a ring per kind that cannot happen, and since all prints of a ring live equally long,
the oldest is always the one that ends first. When the ring is full, that one makes room.

### 2.4 Prints that overlap

Push and crush add up: two pushes from opposite sides cancel, and grass trodden twice lies flatter. The reader
gets them bounded, the push to a length of 1 and the crush to 1. Depth takes the larger value, so two hoof prints
over each other stay two prints; the demo adds them, and a trodden spot runs together into a blot.

### 2.5 Prints that join

A print with a `length` is drawn out behind its place, against its yaw. Its depth is that of its outline pulled
along the way, and the larger value joins it to the next. Push and crush add up, so their halves over a joint have to
add up to one: the profile across is weighed by `S(y + length) − S(y)`, with `y` the way ahead of the front end and `S`
a smoothstep from one reach behind to one reach ahead. Over a chain that sum telescopes, whatever the lengths. The push
of a drawn-out print goes straight aside.

## 3. API

```ts
const tracks = new GroundTracks({
  size: 110,
  mapSize: 2048,
  prints: {
    hoof: {life: 70, capacity: 1600, radius: 0.17, push: 0.4, crush: 1, depth: 1, shape: horseshoe},
    wake: {life: 40, capacity: 1600, radius: 0.52, push: 0.34, crush: 0.6}, // no depth: grass alone
    tyre: {life: 40, capacity: 3200, radius: 0.12, depth: 0.9},
  },
});

const Grass = defineSprite({base, features: [...PLANT, bendByTracks(tracks), wave({weight: 'height'})]});
ground.colorNode = mix(earth, soil, tracks.at(positionWorld.xz).w);

tracks.leave('hoof', {x, z, yaw}); // as a hoof lands
tracks.leave('tyre', {x, z, yaw: Math.atan2(dx, dz), length: way}); // the way since its last print, 0.5 at least
const leg = tracks.press({radius: 0.2, push: 0.75, crush: 0.6});

// once per frame
leg.x = foot.x;
leg.z = foot.z;
tracks.follow(rider.x, rider.z);
tracks.update(delta, renderer);

tracks.freePress(leg);
```

- **`new GroundTracks(options)`**: `prints` names the kinds; `life` in seconds is required, `capacity` 512,
  `radius` 0.25, `push` 0, `crush` 1, `depth` 0 without them. `radius` is half the width of a print; its push
  reaches three times as far.
- **`leave(kind, {x, z, yaw, length, scale, strength, mirrored})`**: `length` for the way since the last print (§2.5),
  `scale` for the size, `strength` for all three effects, `mirrored` for the left foot of a pair. All but `x` and `z` are optional.
- **`press({x, z, radius, push, crush})`** answers a handle with the same five values, to be written at any time, and
  `alive`. The demo hands out slots 0 to 23 by hand between rider and herd. A leg in the air
  writes `push` and `crush` 0. A press leaves no depth and is a disc.
- **`shape`**: a function `(p) => node` in TSL, `p` from −1 to 1 across the print and ahead along its yaw,
  that answers the depth from 0 to 1. Without it, a soft disc. A function may read a texture, so a
  painted sole needs no option of its own.
- **`at(xz)`**: the TSL node of the four channels at a world position, in the vertex and the fragment stage.
- **`follow(x, z)`** moves the map with the next draw, **`update(seconds, renderer)`** draws it if anything changed.
  Between the two nothing moves, neither the map nor what `at()` reads.
- **`clear()`** takes every print away; presses stay.
- **`bendByTracks(tracks)`**: a feature for a sprite kind and a mesh kind, one per tracks, as `groundShade()`
  is one per map.
- **`dispose()`** releases the map, the geometries and the materials (`resource-lifecycle.md`).

## 4. How it works

- **Drawing.** One `InstancedVertexObjectGeometry` per kind and one for the presses, in a scene of the tracks'
  own. The pool brings the slots, the growth of the presses and the narrow uploads: a print is a static object
  whose slot alone goes up (`touchVO()`), where the demo sends all 1600 again with each write.
- **Not `FeatureSprites`.** It would save little more than the pool does and cannot write the map: three's
  `NodeMaterial` clamps the colour it puts out at 0, and a push to the west is negative. The material here is a
  `NodeMaterial` with a `fragmentNode`, which is written as it stands.
- **Blending.** The colour channels add, the alpha takes the maximum, both with factors of one, the only ones
  WebGPU allows with a maximum.
- **When it draws.** On a print left, a press that changed, a step of the viewer onto another texel. A print
  that fades over `s` seconds asks for a draw every `s / 64`, one step of its fade that no eye tells from the
  next. A print still at full strength asks for none.
- **The renderer** gets its target, clear colour and clear alpha back, as `GroundShadowMap` leaves it.
- **Out of the map.** A print outside the square is clipped and stays in its ring: who comes back in time finds
  it. A page with walkers far off leaves none for them.
- **The bend.** A mesh stage that reads the map at the foot of the instance and moves each vertex by its height
  above that foot, `h · (lean, √(1 − |lean|²) · (1 − 0.9 · crush))` with a lean of at most 0.95: sideways along the push,
  down by the crush, and never farther from the foot than it was. It runs at `MeshOrder.Offset − 10`, before `wave()`: `wave({weight: 'height'})` then weighs the lowered height,
  so trodden grass hardly sways; `bendByWind()` ([`wind.md`](wind.md) §4) with the weight `'height'` weighs it alike,
  and refuses the weight `'top'` beside this feature. The push is a direction of the world and is turned into the space of the mesh.
- **Beside `GroundShadowMap`.** The shadow map mirrors the features of an `ImpostorField` and draws only on the
  field's changes. It leaves `bendByTracks()` out by name, as it leaves out `groundShade`.

## 5. Module, refusals

A module of its own, `src/ground-tracks/`, re-exported through its `public-api.ts`. It shares no code with
`src/ground-shadows/` but the pattern; a map of shadows changes with sun and objects, a map of tracks with time.

Refused, in the words of the library's rules (`AGENTS.md`, "Error and warning messages"):

- `new GroundTracks()`: a `size`, `life` or `radius` that is not positive and finite; a `mapSize` that is no
  power of two from 256 to 8192; a `capacity` that is no whole number of 1 or more; `crush` or `depth` outside
  0 to 1; a `push` that is not finite or below 0; a `shape` that is no function;
- `leave()`: a kind that is not there, with the names that are; a place that is not finite;
- a write of such a value to a press, and any write to one that was freed;
- `at()` and `bendByTracks()` once disposed.

A full ring is no error and warns of nothing: that the oldest print goes is what it is for.

## 6. Approaches considered

- **A map that keeps its content and darkens a little each frame.** Prints without a limit, but one fade for
  all, a second target to copy when the viewer moves, and a rate that hangs on the frame rate.
- **A tape written round and round, as the heights of `terrain.md` §2.2.** It saves the draw on a move, but
  what fades has to be drawn again all the same.
- **The shape as a frame of an atlas.** One draw for all kinds, but a texture to paint before the first
  footprint. A function covers both.
- **A list of figures as uniforms, read by every blade.** Fine for one walker without a trail, and what most
  pages write by hand; its cost grows with figures times blades.

Chosen: quads drawn anew, a ring per kind (§2.2, §2.3).

## 7. Phases

| phase | what | done when |
| --- | --- | --- |
| **A** — `GroundTracks` | the map, kinds, presses, `at()`; guide section, catalog entry, specs, browser tests | the measures of §1 on draws and uploads hold |
| **B** — `bendByTracks()` | the feature on sprites and models; the guide's recipe of a walker through a meadow | a still shows a lane through grass that sways beside it |
| **C** — the demo | `shieldmaiden-ride` onto it: `Trail.ts` goes, `Meadow.ts` and `Grass.ts` read `at()`; the agent package | the preview looks as before |

Neither phase waits for `terrain.md`.

## 8. Tests

- Specs: a full ring gives up its oldest print and no other kind's; `leave()` uploads one slot; a still frame
  draws and allocates nothing; a frame with a fading print draws at the steps of §4; a press freed is gone
  with the next draw, and the handles of the others stay valid; every refusal of §5.
- Browser tests, under WebGPU and WebGL 2, on a target read back: the push of a press points away from it on
  all four sides; two presses side by side cancel between them; the depth of two prints over each other is the
  larger; prints every half radius and prints drawn out at 40 units a second read as one even track; `yaw` and `mirrored`; the map after a step of the viewer shows the same prints at the same places; the
  renderer's target and clear state are as before.
- A browser test of `bendByTracks()` beside `wave()`, on a sprite kind and a mesh kind, in a mesh that is turned.

## 9. Agent package

- **Catalog**: an entry, "Good for" footprints, tyre marks, snow, grass that parts, the ring of a landing; "Not
  for" marks that stay for good, tracks on walls, and shadows (`GroundShadowMap`).
- **Skill**: a row "grass that gives way to a figure", and a step in the open-world recipe of `terrain.md` §9.

## 10. Not built, and why

- **Prints that displace the ground.** A deep print in snow wants a grid far finer than the 1.25 m of a terrain;
  the depth darkens and lights a print, and at these sizes that is enough.
- **Two floors.** A bridge and the path under it share their tracks. Two `GroundTracks` keep them apart.
- **Tracks for good.** What has to stay belongs into a layer of the terrain or a decal.
- **`GroundTracks` that finds the feet.** When a foot lands, only the animation of the page knows.

## 11. Measured

On a GeForce RTX 4070 Ti under WebGPU, processor and GPU together, per draw of the map:

| map | prints | ms |
| --- | --- | --- |
| 1024² | 5000 with a push of 0.4 | 0.07 |
| 2048² | none | 0.07 |
| 2048² | 5000 without a push | 0.09 |
| 2048² | 5000 with a push of 0.4 | 0.11 |
| 4096² | 5000 with a push of 0.4 | 0.35 |

The texels count, not the prints. 2048 texels over 110 units give a hoof of 0.34 units six of them, for 32 MB; a second,
smaller map right at the viewer is a second `GroundTracks`, which the guide names, and no option.
