# Proposal: shadows on hills — `GroundShadowMap` on a ground that is not flat

Status: **phase A implemented** — see the guide sections
["Shadows on hills and roofs"](../sprites.md#shadows-on-hills-and-roofs) in `docs/sprites.md` and
["Shadows that follow the slope"](../open-world.md#shadows-that-follow-the-slope) in `docs/open-world.md`; held by the
specs in [`src/ground-shadows/`](../../src/ground-shadows/) and by
[`ground-shadow-map.test.js`](../../../twopoint5d-testing/test/ground-shadow-map.test.js), "on hills". Phase B, the
demo, is specified and not built. It extends `GroundShadowMap` ([`scenery-effects.md`](scenery-effects.md) §2).

Where the build of phase A departs from the draft:

1. **`heightAt` is asked twice an `update()` without `endless`**: once for the place under the camera and once for
   the origin. The finite far map lies about the origin as the sun lays the ground there onto y = 0; on land 100
   units up under a sun 10° high it would otherwise lie 567 units beside its readers. It is held within a texel of
   that place, not within the redraw distance of a map that follows the camera, since a page sizes it to its
   ground (§2.3).
2. **On hills the mirror of a field projects onto y = 0 of the world.** The draft took for granted that it does
   (§2.1), but `PlanarShadow` works in the space of the field, so a field lifted as a whole cast onto a plane at its
   own height, and one turned cast by a sun turned with it. The mirror writes `shadowLight` in the space of the
   field, on flat ground too, and with `heightAt` the `groundPlane` as well; without it a field lifted as a whole casts
   onto the y = 0 of its own space.
3. **On hills a change is looked up at the place the foot lands on**, `(x, z) − y · k`, where §4 found the reach
   of the caster enough. That reach grows with the height above y = 0 and not above the ground, so on a plateau every
   far tree planted would have drawn every map.
4. **No warning when the relief leaves the far map**: the map knows the height under the camera alone, where its
   middle lies by construction. The guide says how `farHalf` is sized.
5. **What a mesh has below the ground casts onto its sunny side**, as on flat ground before. The map knows the height
   under the camera and not under every vertex, so it cannot cut a caster off; the guide says to end the mesh at the
   ground or to add one that does.
6. **The readers turn in `update()`, not in `setSun()`** (§4): the uniform of `k` is written where the maps are drawn, so
   a page that turns the sun after `update()`, or updates the map every few frames, never reads an old map by a new sun.
7. **`update()` stops at the centres when nothing they hang on changed**: the camera, the two heights and `k`. That keeps
   a still frame free of allocations at fractional places as well; a `heightAt` that V8 does not inline still costs the
   numbers handed over in the call.

## 1. Goal

`GroundShadowMap` holds the shadows of trees and other standing things as they lie on the plane y = 0. On hills
they lie wrong: a tree 20 m up throws its shadow 30 m beside its foot under a sun 34° high. `shieldmaiden-ride`
gets around it with a second `ImpostorField`, planted at y = 0 and never drawn, that only casts
(`Woods.ts`), and with a cache of its squares, so that the two fields do not scatter every tree twice.

The map already holds all it takes to do without them. Only the reader has to say how high its ground lies.

What a reader should take away in one line, and what the catalog entry adds: *on hills, hand the map your
height function and read it with the whole position — the shadows start at the foot of every tree.*

The measures of the goal:

- a shadow starts at the foot of its tree and follows the slope it falls on;
- a map without a height function draws and reads as it does today, to the last bit;
- `shieldmaiden-ride` loses the twin field and the cache, and draws no more than before.

## 2. Concepts

### 2.1 One flattening for both sides

The map lays every caster along the sun onto y = 0: a point `(x, y, z)` lands at `(x, z) − y · k`, with
`k = (sun.x, sun.z) / sun.y`. That holds at any height, for the meshes of `addMesh()` and for the impostors of
an added field, whose `PlanarShadow` projects the same way once its plane and its sun are given in the space of the
field.

A point on the ground and the crown that shades it lie on one ray of the sun, so they land on the same spot. A
ground at height y therefore reads the map at its own `(x, z) − y · k`, and nothing about the casters changes.
Today's reader leaves out the shift, which is right at y = 0 and nowhere else.

### 2.2 Where the reading is wrong

The map knows which ray a caster lies on, not whether it stands before or behind the ground on that ray. It
never misses a shadow. It shows one too many where the ray, followed *away* from the sun and below the ground,
meets a tree farther down: where the land falls away from the sun more steeply than the sun stands.

A count over the land of `shieldmaiden-ride` — 42 000 places in 60 regions, crowns as spheres — says how much
that is:

| sun above the horizon | in shadow | shadow too many | missed | wrong when read by `xz` alone |
| --- | --- | --- | --- | --- |
| 34°, the sun of the demo | 17.5 % | 0.00 % | 0 % | 19 % |
| 20° | 26.9 % | 0.18 % | 0 % | 27 % |
| 10° | 42.5 % | 0.53 % | 0 % | 36 % |

On waves of 40 m with slopes up to 50°, under the sun of the demo, it is 10.5 %. So the method suits rolling
land and not a canyon, and the guide says so.

### 2.3 Where the maps lie

The near, the middle and the endless far map are centred on the camera. Their readers now arrive shifted by the
height of their ground, so the centre is shifted alike: to the flattened point of the ground under the camera.
The near map grows with the camera's height above that ground, where it takes its height above y = 0 today.

A place higher or lower than the ground under the camera still reads beside the centre, by the difference in
height times the length of `k`: 30 m for 20 m under the sun of the demo. It then falls into the next map out,
which is coarser and not wrong. Only beyond the far map is a shadow lost, so `farHalf` needs room for the
relief: at a low sun more than at a high one.

## 3. API

```ts
const shadows = new GroundShadowMap({
  nearHalf: 48,
  middleHalf: 210,
  farHalf: 720,
  endless: true,
  heightAt: (x, z) => terrain.height(x, z),
});
shadows.setSun(sun);
shadows.add(trees); // planted on the hills, no twin

ground.colorNode = mix(lit, shade, shadows.shadeAtPoint(positionWorld));
const Grass = defineSprite({base, features: [...PLANT, groundShade(shadows)]});
```

- **`heightAt`**, optional: the height of the ground at a place, as `Scatter` takes it. The map asks it once per
  `update()`, for the place under the camera, and without `endless` once more for the origin. `terrain.height()` ([`terrain.md`](terrain.md) §3) fits, and so
  does any function of the page: the map does not need a `Terrain`.
- **`shadeAtPoint(point)`** answers the shadow at a position in the world, a `vec3` node. With `y` 0 it is
  `shadeAt(point.xz)`.
- **`shadeAt(xz)`** stays as it is, for a ground at y = 0.
- **`groundShade(map)`** reads at the foot with its height when the map has a `heightAt`, and by `xz` when it has
  none, so the shaders of a flat scene do not change.

A second method instead of a `shadeAt()` that takes both: whether a TSL node is a `vec2` or a `vec3` is known
only once its shader is built, so one method could neither tell them apart nor refuse the wrong one.

## 4. How it works

- `k` is worked out in `setSun()` and written to the uniform of the readers in `update()`, `(0, 0)` while the sun
  is at or below the horizon, where nothing casts. The nodes of `shadeAtPoint()` subtract `y · k` and go on as `shadeAt()` does, fades included.
- `update()` works out the centre from `heightAt` and hands it to `follow()` of the three maps; the snapping to
  the texel grid and the redraw distances stay. Uphill the centre moves a little faster than the camera, so the
  maps are drawn a little more often.
- Which maps see a change of an object is asked at the place its foot lands on. Without `heightAt` the reach of a
  caster holds its height times the slope of the sun (`scenery-effects.md`, decision 10 of phase A).

## 5. Module, refusals

`src/ground-shadows/`, no new export. Refused, in the words of the library's rules (`AGENTS.md`, "Error and
warning messages"):

- `new GroundShadowMap()`: a `heightAt` that is no function;
- `update()`: a `heightAt` that answers no finite number,
  `GroundShadowMap#update(): heightAt must answer a finite number, got …`;
- `shadeAtPoint()`: what is no TSL node, and a call once the map is disposed, as `shadeAt()`.

## 6. Approaches considered

- **A flat twin of the field**, as the demo has it. It costs a second set of objects and a second `update()` a
  frame, and its shadows have the shape they would have on flat ground: too long uphill, too short downhill.
- **A shadow map with depth**, seen from the sun. It would know before from behind, let hills cast and shade the
  crowns too. But it needs the depth of every impostor in the shadow pass, a bias, and a filter over depths, and
  gives up the merging of overlapping shadows by the larger value. That is another feature, not a change of this
  one.
- **Casters flattened onto the ground at their own foot**, `y = foot`: right at the foot and wrong on the slope,
  and two trees at different heights would no longer share one map.

Chosen: the shifted reader (§2.1).

## 7. Phases

| phase | what | done when |
| --- | --- | --- |
| **A** — the map | `heightAt`, `shadeAtPoint()`, the centres, `groundShade()`; guide section, catalog entry, the skill's recipe of standing scenery | the tests of §8 pass, and the existing ones unchanged |
| **B** — the demo | `Woods.ts` of `shieldmaiden-ride` without the twin and the cache; ground, grass, flowers and lake read with their height | shadows start at the feet in the preview, and the frame time is no higher |

Phase A does not wait for `terrain.md`, and phase B works on the demo's own `Land` as well.

## 8. Tests

- Specs: the centre and the near half for a camera over a hill; `k` after `setSun()` and with the sun down;
  without `heightAt` the graph of `groundShade()` is the one of today; every refusal of §5; a still frame
  allocates nothing.
- Browser tests, under WebGPU and WebGL 2: a box on a slope, its shadow compared with the one worked out by hand,
  at heights of 0, 20 and −20 m, uphill and downhill; the same for an impostor; `shadeAtPoint()` at y = 0 against
  `shadeAt()`.

## 9. Agent package

- **Guide**: `sprites.md`, "Shadows on the ground: `GroundShadowMap`", has the part "Shadows on hills and roofs";
  `open-world.md` has the scenario with a whole page of code.
- **Catalog**: the entry `ground-shadow-map` names hills, and "Not for" a canyon or a cliff.
- **Skill**: the recipe "An open world with hills" (`terrain.md` §9) reads its ground with `shadeAtPoint()`.

## 10. Not built, and why

- **Shadows of the hills themselves.** The map draws what stands on the ground, never the ground. A slope turned
  away from the sun is dark by its normal; a valley behind a mountain stays lit. In the count of §2.2 that
  concerns 0.3 % of the places under the sun of the demo and 10 % under one at 10°.
- **Shadows on crowns, roofs and walls.** `shadeAtPoint()` takes any point, but the map cannot tell a tree
  before a wall from one behind it, and a crown would shade itself.
- **`ImpostorField({shadow: true})` and `PlanarShadow` on hills.** They draw the shadow as a sprite on one plane
  and stay there. On hills the field leaves `shadow` off and a `GroundShadowMap` casts.
