# Proposal: CPU particles — `ParticleEmitter` and `ParticleDef`

Status: **built** — see the section "Particles" of [`docs/sprites.md`](../sprites.md) and
"Particles" in "Drawing on demand" of [`docs/display.md`](../display.md); `src/particles/`, its Vitest
specs and `hot-path-allocations.particles.spec.ts`; the browser test
`packages/twopoint5d-testing/test/particles.test.js`; the catalog entry `catalog/sprites/particles.md`;
and the lookbook demo *particles: a cold night*, its art made by `apps/lookbook/assets-src/particles/`.
From [issue #56](https://github.com/spearwolf/twopoint5d/issues/56), which brings a reference
implementation out of a private point-and-click game (`particles.ts`, `particles-view.so.ts`): breath
in the cold, rime, dripping water with splashes, glints. This proposal takes over its idea and its
data vocabulary and builds it on what the library has: one `FeatureSprites` of sprites in the plane of the view, written
straight into its buffers, a frame step of a `FramePacer`, and atlas frames.

Where the build left the first draft:

- the count of the particles alive is `alive`, not `count`: three's WebGPU backend reads a `count` off
  an `Object3D` as its count of instances (§3.1);
- `clear()` is `clearParticles()`: `Object3D#clear()` takes the children, the mesh among them; it
  keeps the time of the next puff — a puff has no pending state apart from its timer (§3.1, §7);
- the option `random` is `seed`, a whole number, and the draws come from a xorshift32 on a
  `Uint32Array`: `Math.random()` and a function of the caller each answered a heap number per draw
  where V8 left the call un-inlined, 16 B a draw (§5.5, §5.6);
- the living particles are kept in the order they were born by one compacting pass per step, not by
  moving the last into the slot of a dead one, which would break the order without a camera (§5.2);
- births older than the longest life inside one long step are not born at all — they would be dead
  at once —, so a step after a pause neither loops over them nor fills the capacity with them (§5.2);
- the landing check of a splash is a pass of its own after the births, so a particle that falls its
  drop in the step it is born in splashes in that step (§2.3);
- the motion is integrated exactly for a constant gravity, `p += v·dt + ½·g·dt²`, so the result does
  not depend on the size of the steps (§2.3);
- an atlas without `frame` or `frames` shows its frame of id 0; an atlas without a frame is refused
  (§3.2, §8);
- a particle lies in the plane of the view through an internal `ViewPlacement`, not through
  `BillboardPlacement`, which turns a sprite towards the position of the camera and so turned the
  particles of the demo far from the middle edge-on under its orthographic camera (§2.5, §5.1);
- the droplets of a splash leave in a random direction of the half space against the gravity, depth
  included: on a 2D stage some fly towards the camera or away from it, which an orthographic camera
  shows as a slower spray — the demo stands its emitters 60 units in front of its backdrop, so that
  none passes behind it (§2.3, §9);
- the demo shows the start of the generator as a switch: the page opens with it running, a first
  report of the hold, and no burst comes; the frames of the particles are painted by the generator
  of the art, the yard rendered in Blender (§9).

A 2.5D scene lives on small atmospheric effects — a breath that puffs every few seconds, a pipe that
drips and splashes, a handful of sparks when a lever is pulled. Each of them is an emitter, a pool,
a spawn rule, a fade, and a draw order; without the library every user writes them by hand on top
of `FeatureSprites`, and gets the edges wrong — a rate that drops the fraction of a frame, a burst
that fires again when a saved game is restored, a pool that allocates per particle. `ParticleEmitter`
does it once: a `ParticleDef` — plain data, a designer's file — says what the particles look like and
how they move; the emitter simulates them on the CPU and draws them in one draw call.

## 1. Goal

- An effect is **data**: a `ParticleDef` is a plain JSON object; nothing in it is code.
- The emitter **draws itself**: `scene.add(emitter)`, then `emitter.step(deltaTime)` once per frame.
- **Conditions**, which a closed formula on the GPU cannot express: emit while a condition holds,
  puffs at random intervals, a burst on the rising edge of a condition — and none on the first
  report of a condition that already held (a restored state) —, drops that splash when they land.
- **Drawing on demand** for free: `step()` answers a `Motion`, `busy` says whether anything is alive
  or about to come.
- **Reduced motion** as a setting: `share` thins the emission, never to nothing.
- The hot path allocates nothing; `pnpm test:allocations` holds it.

Non-goals: GPU particles (`Ballistic`, §2.6), physics beyond gravity, collisions with the scene,
particles that interact with each other, a particle editor.

## 2. Concepts

### 2.1 A def and an emitter

A `ParticleDef` describes one kind of particle and how it is emitted (§3.2). A `ParticleEmitter`
takes one def, a texture and optionally an atlas, and owns one `FeatureSprites` it draws the living
particles with (§5.1). Two effects are two emitters; an effect of several parts — a burst of sparks
and its smoke — is two emitters held by the same condition.

### 2.2 Emission: hold, fire, puffs and bursts

A def names exactly one way to emit:

| field | emits |
| --- | --- |
| `rate` | `rate` particles a second, evenly, while the emitter is held; the fraction of a frame carries over to the next |
| `puffs: {count, every}` | `count` particles at once, the first the moment the emitter is held, then one puff after each interval drawn from `every`; the interval runs on while the emitter is let go, so two puffs are never closer than it and `capacityOf()` holds |
| `burst: {count, seconds, delay?}` | `count` particles spread evenly over `seconds`, starting `delay` seconds after a rising edge of the hold or a `fire()` |

`hold(on)` says whether the condition of the emitter holds. The emitter starts with the condition
**unknown**, which emits nothing. The first `hold()` makes it known without an edge: `hold(true)` as
the first report starts `rate` and `puffs`, but fires no burst — the state was restored, the burst
happened before. A later change from `false` to `true` is a rising edge and fires the burst.
`fire()` starts a burst at once, whatever the hold — a click, an explosion. `rate` and `puffs`
ignore `fire()`; `burst` ignores a hold that stays `true`.

### 2.3 A particle's life

At its birth a particle draws, each from its range: a place in `area` around the origin, a velocity
— `velocity` plus a value of `±spread` per axis —, a life, a size, a spin and a start angle. Then,
each step, its velocity takes `gravity · dt`, its position the velocity · `dt`, its age `dt`, and
its angle its spin · `dt`. Its look follows its age `t / life`:

- the **size** runs linearly from the drawn size to the drawn size · `grow`;
- the **alpha** is `opacity`, faded in over the first `fade[0]` of the life and out over the last
  `fade[1]`;
- the **frame** is one of `frames`: at `fps` frames a second in a loop, or, without `fps`, spread
  once over the life.

A particle whose age reaches its life is gone. One with a `splash` that has fallen `splash.drop`
units along the direction of `gravity` from where it was born is gone as well, and in its place
`splash.count` droplets are born where it landed (§3.2).

### 2.4 Space

The emitter is an `Object3D`; its particles live in its local space, the mesh is its only child. A
particle stays where it was born in that space: moving the emitter moves every living particle with
it, as a group.

`origin` is where particles are born: an `Object3D` — a node of the scene, the camera — whose world
position, at the time of each birth, is taken into the local space of the emitter. A particle born
there stays behind when the origin moves on: a breath at the camera hangs in the air as the camera
walks. Without an `origin`, particles are born at the origin of the emitter. `area` and `velocity`
are in the axes of the emitter, not of the origin.

`gravity` is a number — an acceleration along `+y`, negative to fall on a stage whose y points up —
or a triple. On a `top-left` stage, where y points down, a positive number falls.

### 2.5 In the plane of the view, on every stage

A particle lies in the plane of the view: an internal placement, `ViewPlacement`
(`particleKind.ts`), lays the x and y of its quad onto the right and up axes of the camera in the
local space of the mesh. On a 2D stage, where the camera looks straight at the plane, a particle lies
in the plane, upright, as a flat sprite would, on every plane the library knows and wherever it
stands — so there is no placement option. In 3D it faces the picture. A particle turns by its angle
about the line of sight. `BillboardPlacement` does not do this: it turns a sprite towards the
*position* of the camera, so under an orthographic camera close to the plane a particle far from the
middle turns nearly edge-on — a spark 450 units off the middle, 40 in front of the camera, is a
line.

### 2.6 Settled in the discussion, and why

- **The emitter owns its mesh** rather than writing into a kind the caller brings: one line to use,
  and the library chooses the kind, the attribute usage and the order of the writes, which is what
  makes the hot path free of allocations (§5.3).
- **No sprite handle per particle.** A handle is a vertex object — `createVO()` builds one, 56 B —,
  so a particle that lives and dies with a handle allocates. The living particles fill the slots
  `0 … n − 1` of the pool, and the emitter writes them straight into its buffers, as `StageArt`
  writes rotation and fade (`stage-art-layers.md` §5.2).
- **No `features` option.** `StageArt` takes further features and hands their api out through the
  sprite of a layer; a particle has no sprite to write through. An animated particle is the
  `frames` of the def (§2.3), not `AnimatedFrames`. A feature whose value comes from a uniform
  would work, but no effect of the reference needs one (§13).
- **A capacity worked out from the def** (§5.2), not `grow: true`: the bound is known before the
  first particle, and a growth would be a frame hitch in the middle of an effect.
- **CPU, not GPU.** A `Ballistic` feature (`sprite-and-texture-roadmap.md` §4.17) would draw a
  thousand fire-and-forget sparks for one upload at birth. It cannot hold a condition, splash, or
  carry a puff interval; it stays on the roadmap, waiting for a scene that needs it. The def is
  shaped so that a GPU path could read the same fields — `rate`, `burst`, `life`, `size`, `grow`,
  `area`, `velocity`, `spread`, `gravity`, `spin`, `opacity`, `fade`, `tint` — and refuse the rest.

## 3. API

### 3.1 `ParticleEmitter`

```ts
class ParticleEmitter extends Group {
  constructor(def: ParticleDef, options: ParticleEmitterOptions);

  readonly def: Readonly<ParticleDef>; // a checked copy; the object handed in stays the caller's
  readonly mesh: FeatureSprites<ParticleSpriteApi>; // the emitter owns it
  readonly capacity: number; // capacityOf(def) or the option
  readonly alive: number; // the particles alive
  readonly busy: boolean; // whether step() has anything to do, see §3.3
  readonly isDisposed: boolean;

  origin: Object3D | undefined; // where particles are born (§2.4)
  share: number; // 0 < share ≤ 1, default 1 (§3.4)

  hold(on: boolean): void; // the condition (§2.2)
  fire(): void; // a burst now
  step(deltaSeconds: number, camera?: Camera): Motion; // simulate, write, sort (§3.3)
  clearParticles(): void; // every particle gone, a pending burst dropped; the hold and the next puff stay
  dispose(): void;
}

interface ParticleEmitterOptions {
  texture: Texture; // the colorMap of the mesh
  atlas?: TextureAtlas; // the frames named by `frame`, `frames` and `splash.frame`
  name?: string; // in messages: ParticleEmitter "breath": …
  capacity?: number; // a whole number of 1 or more; default capacityOf(def)
  origin?: Object3D;
  seed?: number; // a whole number; default one drawn from Math.random() — for tests and replays
  material?: Omit<FeatureSpritesMaterialParameters, 'textures' | 'placement' | 'resources' | 'pass'>;
}

function capacityOf(def: ParticleDef): number; // §5.2
```

`step()` runs once per frame, before the render: it moves the hold forward, spawns, moves and ages,
writes the living particles into the mesh and calls its `update()`. With a `camera`, the particles
are written back to front as that camera sees them (§5.4); without one, in the order they were born,
the newest on top.

### 3.2 `ParticleDef`

```ts
interface ParticleDef {
  // emission — exactly one of the three
  rate?: number; // particles a second, > 0
  puffs?: {count: number; every: Range}; // count a whole number ≥ 1; every > 0
  burst?: {count: number; seconds?: number; delay?: number}; // seconds ≥ 0, default 0; delay ≥ 0, default 0

  life: Range; // seconds, > 0
  size: Range; // the height in units, > 0; the width follows the aspect of the frame
  grow?: number; // the size at the end of the life, as a factor; ≥ 0, default 1

  area?: Vec3; // half extents of the box particles are born in; default [0, 0, 0]
  velocity?: Vec3; // units a second; default [0, 0, 0]
  spread?: Vec3; // ± per axis on the velocity; default [0, 0, 0]
  gravity?: number | Vec3; // units a second²; a number is along +y (§2.4); default 0
  spin?: number; // radians a second, drawn in ±spin, and a start angle in a full turn; default 0: upright

  opacity?: number; // 0 … 1, default 1
  fade?: [fadeIn: number, fadeOut: number]; // shares of the life, each 0 … 1, together ≤ 1; default [0, 0]
  tint?: string; // '#rgb' or '#rrggbb'; default white
  // the glow over the life: stops [t, color, intensity], t 0 … 1 and never below the one before, color '#rgb' or
  // '#rrggbb', intensity ≥ 0; linear between stops, the first held before and the last after; default none: no glow
  emission?: readonly (readonly [t: number, color: string, intensity: number])[];

  frame?: string; // a frame of the atlas
  frames?: readonly string[]; // or frames of it, stepped by age (§2.3); not beside `frame`
  fps?: number; // > 0, only beside `frames`

  splash?: {
    drop: number; // units fallen along gravity before it lands, > 0; needs a gravity
    count: number; // droplets, a whole number ≥ 1
    size: Range;
    life: Range;
    speed: number; // units a second, ≥ 0, in a random direction of the half space against gravity
    frame?: string; // default: the frame of the particle
  };
}

type Range = number | readonly [min: number, max: number]; // a number is a range of one value
type Vec3 = readonly [x: number, y: number, z: number];
```

Every field is checked by `new ParticleEmitter()` (§8). Without an `atlas` a particle shows the whole
texture, and `frame`, `frames` and `splash.frame` are refused; with one, a frame it does not have
is refused, and without `frame` or `frames` a particle shows the first frame of the atlas. A
droplet takes the `grow`, `spin`, `opacity`, `fade`, `tint`, `emission` and `gravity` of its def; it does not
splash again.

### 3.3 `step()` and drawing on demand

`step()` answers a `Motion` (`drawing-on-demand.md` §3.1):

| the emitter | answers |
| --- | --- |
| particles are alive after the step | `'steady'` — it animates on and on |
| the last particle went in this step, or `clearParticles()` removed any since the last step | `true` — draw once more, without them |
| nothing alive, nothing gone | `false` |

So a frame step is one line: `pacer.onFrame((frame) => emitter.step(frame.deltaTime, camera),
stage)`. An idle emitter costs nothing: its mesh has no particles and draws nothing, and its step
answers `false`.

`busy` answers whether the emitter is doing anything or is about to: particles alive, a `rate` or
`puffs` emitter held, a burst whose particles are still to come, the interval after the last puff of an
emitter let go, which counts on in `step()` alone, or particles taken by `clearParticles()` that the
next `step()` takes off the mesh. A host that pauses while nothing happens reads it.

### 3.4 `share`

`share` thins the emission for `prefers-reduced-motion`, without changing the looks or the
capacity: a `rate` is multiplied by it, and the `count` of a puff, a burst and a splash becomes
`max(1, round(count · share))` — fewer particles, never none. A value that is not a number above 0
and at most 1 is refused, and the emitter keeps what it had. The emitter does not read the media
query itself; the guide shows the two lines that do.

### 3.5 `capacityOf()`

`capacityOf(def)` answers the most particles the def can have alive at once, under every draw of
its ranges, `share` 1, one burst at a time (§5.2). It is exported, so a caller can size something
else — a budget, a panel — by it.

## 4. Authoring

A def is written by hand or kept in a content file; it is plain JSON, so `JSON.parse()` of a file
gives one. The fields have one unit each — units of the emitter's space, seconds, radians — and the
ranges are `[min, max]` or one number. The guide carries a table of the fields and four defs to
start from: breath, a dripping pipe with a splash, sparks on a click, snow.

```ts
const breath: ParticleDef = {
  puffs: {count: 6, every: [3.5, 4.5]},
  life: [1.2, 1.8], size: [0.05, 0.09], grow: 3,
  area: [0.04, 0.02, 0.02], velocity: [0, 0.05, -0.25], spread: [0.03, 0.02, 0.05],
  gravity: -0.05, spin: 0.6, opacity: 0.5, fade: [0.15, 0.4], tint: '#dfe8ff',
  frame: 'puff',
};
```

## 5. How it works

### 5.1 The mesh

One `FeatureSprites` per emitter, the only child of its `Group`, of an internal kind shared by every
emitter: `InstancePosition`, `ViewPlacement`, `QuadSize`, `Rotation`, `AtlasFrame`,
`TextureColor`, `Tint`, `Fade`. Its capacity is the capacity of the emitter; the pool never grows.
`transparent: true` and `depthWrite: false` by default, so particles blend over each other and over
the scene; a caller can hand other material parameters — `blending: AdditiveBlending` for sparks
and glints —, and those that are the emitter's own — the textures, the placement, the passes — are
refused. `frustumCulled` is `false`: the particles move every frame and the bounding sphere of the
geometry is never theirs.

### 5.2 The particles and the capacity

The emitter keeps its particles in struct-of-arrays — `Float64Array`s for position, velocity, age,
life, size, angle, spin and birth point, and a byte that marks a droplet, one slot per particle, in
the order they were born. Each step keeps the living in that order by one compacting pass; nothing
is built.

`capacityOf(def)` is `births(maxLife)`, plus `splash.count · births(maxLife + splash.maxLife)` where
there is a `splash`, where `births(L)` bounds the particles born within any span of `L` seconds:

- `rate`: `ceil(rate · L) + 1`;
- `puffs`: `count · (floor(L / minEvery) + 1)`;
- `burst`: `count`.

A droplet alive at a time `t` comes from a particle that landed after `t − splash.maxLife`, so born
after `t − splash.maxLife − maxLife`; each particle splashes once at most.

A birth that finds no room is dropped, and the first drop says so on the console, once per emitter,
naming the capacity and the option `capacity`. Only bursts fired over one another and a `capacity`
below the estimate meet it.

### 5.3 Writing the mesh

Every `step()` writes every living particle into the slots `0 … n − 1` of the pool — position, size,
angle, frame, tint, alpha, emission — straight into the arrays of their buffers, sets `usedCount` to `n`,
marks the slots for upload and calls `mesh.update()`. The pool holds no vertex object: `usedCount`
shrinking frees nothing that a caller holds. Writing all of them each frame is right for particles,
which change every frame anyway, and it makes the order of the slots a free choice of each step
(§5.4). The frames are prepared once at construction (`prepareSpriteFrame()`), so a frame change is
nine numbers copied; the size of a frame is its height in units times the aspect of its picture.

### 5.4 Draw order

With a `camera`, `step()` works out the view depth of each living particle — through the world
matrices of the emitter and the camera — into a `Float64Array` and sorts an index array of its own
by it, back to front, through `sortSlots()`, the stable merge sort of the vertex-object pools,
starting from the order of the last frame: that order is nearly the one of this frame, and the sort
costs about one pass for it — n log n after `clearParticles()` or under a camera that turned around.
The particles are written into the slots in that order. Without a camera they are written in the
order of their slots, the newest last, on top. An additive blend needs no order; the camera can then
be left out.

### 5.5 The hot path

`step()`, `hold()`, `fire()` and the `share` setter allocate nothing; the sort keeps its scratch for
the life of the emitter, sized by the capacity. Fractions travel through the `Float64Array`s and
the arrays of the buffers, never as arguments of calls V8 may leave un-inlined (`AGENTS.md`, "Two
test surfaces"). `src/particles/hot-path-allocations.particles.spec.ts` holds it, for every way of
emitting, with and without a camera, with splashes.

### 5.6 Randomness

Every draw comes from a xorshift32 whose state is one `Uint32Array` of the emitter, seeded by the
option `seed` or, without one, by `Math.random()` once. A birth draws ten values and a droplet seven,
in one go into a `Float64Array`, in an order fixed by the code: two emitters with the same def, the
same seed and the same steps write the same buffers. Integer arithmetic on a typed array answers no
heap number; a call of `Math.random()` or of a function of the caller does, per draw, where V8 leaves
it un-inlined.

## 6. Module

A module of its own, `src/particles/`, beside `stage-art/`: a facade that writes into sprites of a
kind. It imports `sprites`, `texture`, `utils`, `vertex-objects` and from `display` the type
`Motion`; nothing outside `particles` imports it. `src/index.ts` re-exports it through
`public-api.ts`, which names its exports one by one: `ParticleEmitter`, `capacityOf`, and the types
`ParticleDef`, `ParticleEmitterOptions`, `ParticleSpriteApi`.

```text
src/particles/
  ParticleEmitter.ts      the class: hold, emission, step, writing and sorting the mesh
  particleDef.ts          the types of a def, its checks and the checked copy
  capacityOf.ts           §5.2
  particleKind.ts         the internal kind
  public-api.ts
```

## 7. Ownership and dispose

Following [the resource lifecycle rules](../resource-lifecycle.md): the emitter owns its mesh — the
geometry and material the mesh builds. The texture, the atlas, the origin and the def handed in stay
the caller's. After `dispose()` the emitter has left its parent; `hold()`, `fire()` and
`clearParticles()` do nothing, `step()` answers `false`, `alive` is 0 and `busy` is `false`; the `share` setter still
refuses what it cannot use and then keeps nothing. A second `dispose()` does nothing.

## 8. Refusals

All under the subject `new ParticleEmitter()`, `ParticleEmitter` (or `ParticleEmitter "<name>"`) or
`capacityOf`, through `describeValue()` and the number helpers of `src/utils/`:

- a def that is no object, has a key no field has, or names none or more than one of `rate`,
  `puffs`, `burst`;
- a field of the def of the wrong shape or out of its range, as §3.2 gives them — a range whose
  `min` lies above its `max` included —, `fps` without `frames`, `frame` beside `frames`, a `splash`
  without a `gravity` other than 0, a `tint` that is not `#rgb` or `#rrggbb`, an `emission` that is no list of stops `[t, color, intensity]` with `t` in `[0, 1]` and never below the one before, a color that is not hex, or an intensity below 0 or not finite;
- `frame`, `frames` or `splash.frame` without an `atlas`, and a frame name the atlas does not have
  — the message lists up to ten of its names;
- options that are no object or have a key no option has, a `texture` that is no `Texture`, an
  `atlas` that is no `TextureAtlas`, an atlas without a frame, an `origin` that is no `Object3D` —
  also through the setter, which keeps what it held —, a `capacity` that is no whole number of 1 or
  more, a `seed` that is no whole number, a `name` that is no string, a `material` that sets what is the emitter's own;
- `hold()` with a value that is no boolean; `step()` with a `deltaSeconds` that is no finite number
  of 0 or more, or a `camera` that is no `Camera`; `share` as in §3.4.

`capacityOf()` refuses a def as the constructor does.

## 9. Lookbook demo

*particles: a cold night* (`particles.astro`): a night yard in winter, at most `maxPixelZoom` 2, away
from classic fantasy — a figure at a door breathing in puffs, a drainpipe dripping into a puddle
with splashes, a generator that throws sparks on a click (`fire()`, additive), and a slow snowfall
behind. Panels: a reduced-motion toggle (`share` 0.35, and the page's own `matchMedia()` sets it
on load), the count of particles per emitter, and the frames the `FramePacer` asked about against
the frames it drew — so that a still night with the generator idle and the snow off shows the
pacer drawing only for the puffs and the drops. The frames of the particles are made reproducibly
under `apps/lookbook/assets-src/particles/` and documented in its `README.md`; the page has its
`_particles.json` with the tags `ParticleEmitter`, `capacityOf`, `FramePacer`, `TextureStore`, and
its preview image.

## 10. Phases

| phase | builds | demo |
| --- | --- | --- |
| A | `ParticleEmitter`, `ParticleDef`, `capacityOf()`; the Vitest specs and the allocation spec; the guide section, the catalog entry, the row of the skill, the CHANGELOG | — |
| B | the browser test; the lookbook demo, its assets and its preview | *particles: a cold night* |

## 11. Tests

### 11.1 Vitest

`src/particles/ParticleEmitter.spec.ts`, `particleDef.spec.ts`, `capacityOf.spec.ts`, with a `seed`:

- `rate`: the fraction carries over — 2.5 a second over steps of 0.1 s spawns 1 particle by 0.4 s
  and 5 by 2 s, whatever the step size;
- `puffs`: the first puff on the hold, the next after an interval of `every`, none while not held;
  held again within the interval, the next at its end, after it at once;
- `burst`: on a rising edge only; none on a first `hold(true)`; one on `fire()` whatever the hold;
  `seconds` and `delay` spread and defer the births;
- motion: gravity as a number and as a triple, `velocity` and `spread`, `area`, `spin`; size over
  the life with `grow`; alpha with `fade`; the frame by `fps` and spread over the life;
- `splash`: a particle that falls `drop` is gone and its droplets are born where it landed, moving
  against gravity; droplets do not splash; none without a fall;
- `origin`: births at the world position of the origin in the local space of the emitter, and a
  born particle staying behind when the origin moves;
- `share`: thinning of a rate, of counts, never to 0; the refusal of 0 and of 1.5;
- `capacityOf()` for every way of emitting and with a splash; a drop beyond the capacity, warned
  once;
- `step()` answers `'steady'`, `true` and `false` as §3.3 says; `busy`, and a host that steps only while it is `true`;
- the draw order with a camera, back to front, and without, by birth;
- determinism: two emitters with one seed write the same buffers;
- every refusal of §8; dispose.

`src/particles/hot-path-allocations.particles.spec.ts`: §5.5.

### 11.2 Browser (`packages/twopoint5d-testing/test/particles.test.js`)

Under WebGPU and WebGL 2: a burst of a known count, stepped n frames with a `seed` and a camera,
draws that many particles at the pixels their positions give; an emitter that has gone idle draws
nothing; a particle far from the middle under an orthographic camera close to the plane is a whole
square.

## 12. Docs and CHANGELOG

- `docs/sprites.md`, a section "Particles": a scenario first (breath at a door), the four defs of §4,
  the table of the fields, hold and fire, drawing on demand, reduced motion, the draw order and
  additive blends, the capacity; then the reference.
- `docs/display.md`, "Drawing on demand": a line and an example for an emitter as a frame step.
- The catalog entry `catalog/particles/` and the row of the skill's table.
- `CHANGELOG.md`, `[Unreleased]`: the exports and what they do.

## 13. Left out

- `features` — further features of the kind, as `StageArt` takes them (§2.6). Wanted once an effect
  needs a feature of its own per particle; it would need a write hook per particle.
- GPU particles (`Ballistic`), see §2.6.
- Emission along a shape other than a box — a ring, a line, a mesh surface.
- Colour over the life, size curves other than linear, drag, wind as a field.
- Collision with anything but the fall of a splash.
- Following the texture of a `TextureStore` item when it reloads: the caller hands the texture and
  the atlas, and makes a new emitter for a new sheet.
