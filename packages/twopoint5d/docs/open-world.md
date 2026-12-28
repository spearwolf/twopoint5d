# Open worlds

An open world is a ground without an edge and everything that makes it one: hills, wind, water, shadows
that follow the slope, houses and walls that come and go with the squares of a map, tracks, grass. Each
of these is a block of its own. None asks for another, each fits the others through a plain function or
a node, and all of them work on a flat ground as well — for a racer, a brawler on a roof, a strategy
map or a walk through a valley alike.

This guide starts with what you want to do, one block at a time, each with a recipe that runs, goes on
to a cheat sheet of the options, and ends with the reference.

The plants and models that stand in the world have their chapters in the guide of the sprites:
[fields of sprites](sprites.md#fields-standing-sprites-in-chunks-spritefield) and
[of models](sprites.md#fields-of-your-own-models-impostorfield), [natural
scattering](sprites.md#natural-scattering-scatter) and [endless
fields](sprites.md#endless-fields-fieldsquares).

<!-- toc: terrain -->

- [Gusts that run over the land: `Wind`](#gusts-that-run-over-the-land-wind) — grass, trees, washing, flags and
  dust in one wind

- **[Water](#water-water)** — a lake, a sea, a flooded street: clear over its bed, tinted by its depth, with foam on
  the shore and the world mirrored in it. [A lake in a landscape](#a-lake-in-a-landscape), [a flooded
  street](#a-flooded-street-that-mirrors-its-neon), [sludge](#sludge-in-a-ruined-basin), [a harbour and a second
  water](#a-harbour-and-a-tarn-above-a-sea), [all options](#the-options-of-the-water), [the
  cost](#what-the-water-costs)

- [Shadows that follow the slope](#shadows-that-follow-the-slope) — trees, pylons and wrecks on hills, under a high or a low sun

<!-- toc: object-squares -->

<!-- toc: ground-tracks -->

<!-- toc: grass-field -->

<!-- section: terrain -->

## Gusts that run over the land: `Wind`

A gust crosses the field, bends the grass, takes the washing on the line along, lifts the dust off the
road and is gone. That reads as wind because everything feels the *same* gust, at the same place and at
the same time. `Wind` is that gust: a number from 0, calm, to 1, its crest, at every place of the ground,
the same for the shader and for the page.

- **What stands or hangs in it** — grass, trees, masts, banners, laundry — takes the feature
  `bendByWind(wind)`, on sprites, impostors and models alike.
- **A material of your own** — the ground that brightens under a gust, a flag, a cable — reads
  `wind.gustNode(xz)`.
- **What the page moves** — smoke, dust, a cape, a glider, the volume of a howl — asks `wind.gustAt(x, z)`.

You write no noise, no phase and no second copy of it for the CPU, and a strength that follows a slider
or a storm coming up never makes the field jump.

![Three fields seen from above, the wind blowing to the right: at strength 0 a few gusts stand on the
land, at 0.5 more of them, at 1 a third of it lies in gusts](images/open-world/wind-gusts.svg)

A single plant that sways, a row of coins that bob or the glyphs of a scroller need no gusts: that is
[`wave()`](sprites.md#waves-sway-and-scroller).

### Grass and washing in one wind

A meadow of sprites, a line of laundry and the bare ground, all in the same gusts:

```ts check
import {
  Anchor,
  AxisBillboardPlacement,
  bendByWind,
  defineMeshKind,
  defineSprite,
  FeatureMeshes,
  gridBase,
  InstancePosition,
  QuadSize,
  SpriteField,
  TextureColor,
  TextureFactory,
  Wind,
} from '@spearwolf/twopoint5d';
import {color, mix, positionWorld} from 'three/tsl';
import {
  Color,
  DoubleSide,
  Mesh,
  MeshBasicMaterial,
  MeshBasicNodeMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  Timer,
  WebGPURenderer,
} from 'three/webgpu';

const renderer = new WebGPURenderer({canvas: document.querySelector('canvas')!, antialias: true});
await renderer.init();
const scene = new Scene();
scene.background = new Color('#cfd8d2');
const camera = new PerspectiveCamera(50, 16 / 9, 0.1, 600);
camera.position.set(0, 5, 18);
camera.lookAt(0, 2, 0);

// one wind for the whole page: where it blows to over the ground as [x, z], and how hard
const wind = new Wind({direction: [0.4, -1], strength: 0.4});

// grass: the grid lets a blade bend, the default bend is that of grass one unit high
const Grass = defineSprite({
  base: gridBase({columns: 1, rows: 4}),
  features: [InstancePosition, AxisBillboardPlacement, QuadSize, Anchor, TextureColor, bendByWind(wind)],
});
const colorMap = await new TextureFactory(renderer, ['linear', 'mipmaps', 'srgb']).loadAsync('/assets/tuft.png');
const meadow = new SpriteField(Grass, {chunkSize: 40, extent: 2, textures: {colorMap}, alphaTest: 0.5});
meadow.plant(
  Array.from({length: 20_000}, () => ({x: (Math.random() - 0.5) * 160, y: 0, z: (Math.random() - 0.5) * 160})),
  (tuft) => {
    tuft.setSize(0.8, 0.7 + Math.random() * 0.6);
    tuft.setAnchor(0.5, 1); // it stands on its foot
  },
);
scene.add(meadow);

// laundry: a sheet hangs down from its origin, so 'hang' holds its upper edge and swings the lower one
const Laundry = defineMeshKind({features: [InstancePosition, bendByWind(wind, {weight: 'hang', bend: [0.15, 1.1]})]});
const washing = new FeatureMeshes(Laundry, {
  parts: [
    {
      geometry: new PlaneGeometry(1, 1.6, 1, 8).translate(0, -0.8, 0),
      material: new MeshBasicMaterial({color: '#d8452e', side: DoubleSide}),
    },
  ],
  capacity: 12,
  uniforms: {windHeight: 1.6}, // its length: how far below the line the bend is full
});
for (let i = 0; i < 12; i++) washing.createInstance()?.setPosition(i * 1.2 - 6.6, 3.4, 0);
scene.add(washing);

// the ground brightens where a gust passes, beyond the last blade too
const ground = new MeshBasicNodeMaterial();
ground.colorNode = mix(color('#4b5a35'), color('#8e9a5a'), wind.gustNode(positionWorld.xz).mul(0.6));
scene.add(new Mesh(new PlaneGeometry(600, 600).rotateX(-Math.PI / 2), ground));

const timer = new Timer();
timer.connect(document); // a tab left for a minute is no minute of wind
renderer.setAnimationLoop((now) => {
  timer.update();
  wind.strength = 0.5 + 0.5 * Math.sin(now / 20_000); // a storm that comes and goes
  wind.update(timer.getDelta()); // once per frame, before what reads the wind
  meadow.update();
  washing.update();
  renderer.render(scene, camera);
});
```

- **One `Wind` for the page.** Everything built with it shares its gusts and its strength; there is no
  uniform to write per field.
- **`wind.update(seconds)`** moves the gusts on. Without it the wind stands still, which is also how a
  paused game holds its breath. The seconds are never below 0: a difference of your own between a timestamp
  of the loop and `performance.now()` can be, in the first frame.
- **`extent` of a `SpriteField`** has to cover how far a plant bends, as for any sway.

### A flag and a cable: a shader of your own

A flag flutters across the wind, and a cable is held at both ends: neither is a bend from one end, so
each gets a line of its own around `gustNode()`. Read the gust at one place per object, not per vertex,
and the object moves as one:

```ts check
import {Wind} from '@spearwolf/twopoint5d';
import {positionLocal, sin, uniform, uv, vec2, vec3} from 'three/tsl';
import {BoxGeometry, DoubleSide, Mesh, MeshBasicNodeMaterial, PlaneGeometry, Scene} from 'three/webgpu';

const scene = new Scene();
const wind = new Wind({direction: [1, 0.3], strength: 0.6, size: 12, speed: [3, 9]});

// the flag of a rooftop: its pole at x = 0, its cloth along +x, turned to where the wind blows
const flag = new Mesh(new PlaneGeometry(3, 1.8, 24, 4).translate(1.5, 0, 0), new MeshBasicNodeMaterial({side: DoubleSide}));
flag.position.set(-4, 9, 2);
flag.rotation.y = -Math.atan2(wind.z, wind.x);
const flap = uniform(0);
const gustAtPole = wind.gustNode(vec2(flag.position.x, flag.position.z));
const ripple = sin(uv().x.mul(9).sub(flap)).mul(uv().x).mul(gustAtPole.mul(0.25).add(0.1));
const droop = uv().x.mul(uv().x).mul(gustAtPole.oneMinus()).mul(-0.7);
flag.material.positionNode = positionLocal.add(vec3(0, droop, ripple));

// a cable between two towers along x, 20 units long: the gust in its middle swings it out along the wind
const cable = new Mesh(new BoxGeometry(20, 0.08, 0.08, 40, 1, 1), new MeshBasicNodeMaterial({color: '#1c1f26'}));
cable.position.set(10, 14, 0);
const held = sin(uv().x.mul(Math.PI)); // 0 at both ends, 1 in the middle
const out = held.mul(wind.gustNode(vec2(10, 0)).mul(1.4).add(0.2)).mul(wind.strengthNode);
cable.material.positionNode = positionLocal.add(vec3(wind.directionNode.x.mul(out), held.mul(-1.5), wind.directionNode.y.mul(out)));

scene.add(flag, cable);

export function onFrame(deltaTime: number) {
  wind.update(deltaTime);
  // it flaps faster in a gust: added up, so a gust that passes makes it jump nowhere
  flap.value += deltaTime * (4 + 10 * wind.gustAt(flag.position.x, flag.position.z));
}
```

### Dust, smoke and a cape: the gust on the page

`gustAt(x, z)` answers on the CPU what the shader draws, so whatever a loop of yours moves can be pushed
by the gust that bends the grass around it:

```ts check
import {type FeatureSprites, type InstancePositionApi, Wind} from '@spearwolf/twopoint5d';

interface Puff {
  sprite: InstancePositionApi;
  age: number;
}

/** Dust over a road, smoke out of a chimney: it drifts with the wind and is torn along by a gust. */
export function driftPuffs(puffs: Puff[], sprites: FeatureSprites, wind: Wind, deltaTime: number) {
  for (const puff of puffs) {
    const {x, y, z} = puff.sprite;
    const speed = 0.5 + 2 * wind.strength + 7 * wind.gustAt(x, z);
    const rise = 0.6 * deltaTime;
    puff.sprite.setPosition(x + wind.x * speed * deltaTime, y + rise, z + wind.z * speed * deltaTime);
    puff.age += deltaTime;
  }
  sprites.update();
}

/** The push on a cape, a kite or a glider, as a force along x and z for the page's own cloth or flight. */
export function pushOf(wind: Wind, x: number, z: number): [x: number, z: number] {
  const force = 1.2 + 3.4 * wind.gustAt(x, z);
  return [wind.x * force, wind.z * force];
}
```

A car that is shoved on a bridge, a howl whose volume follows the gust at the listener, embers that a
gust drives over a street: the same line. A `ParticleEmitter` flies by the plain data of its def and is
not blown about.

### Strength, speed and size for your scene

`size` is about how far the gusts follow each other along the wind — a gust itself is some half as long,
shorter in a breeze and longer in a storm —, `speed` how fast they travel, in a breeze and in a storm. Both
are in units of the scene, and their ratio is how often a gust comes by: with the defaults, at a strength of
0.5, one reaches a figure every five seconds or so and blows over it for one to two and a half.

| scene | `size` | `speed` | why |
| --- | --- | --- | --- |
| a survivor on foot between dead fields, in metres | 45, the default | `[4, 13]`, the default | gusts are seen coming over the field |
| a brawl on a roof, a street canyon | 8 to 12 | `[3, 9]` | the stage is 20 units wide: one or two gusts are on it at a time |
| a racer, a flight over solar farms | 100 to 150 | `[12, 35]` | from afar and at speed small gusts turn to noise |
| a side view in pixels, 48 to the metre | 400 | `[200, 600]` | the wind of the roof in another unit; the bend as well: `bend: [4, 24]` for grass |

`bend` and `windHeight` count in units too. In a world of pixels the defaults move a tuft by half a pixel:
`bend: [4, 24]` is grass at 48 pixels to the metre, and under `'height'` and `'hang'` `windHeight` is the height
or the length in pixels.

A side view whose art stands in the plane of x and y works as it is, with the wind along x:
`direction: [1, 0]` or `[-1, 0]`.

### Trees, masts and what stands near them

A field of models and impostors lists `bendByWind()` once in `features`, and both forms bend alike. How
tall a species is, and how far it gives way, are uniforms of the species:

```ts check
import {bendByWind, ImpostorField, type ImpostorSheet, Wind} from '@spearwolf/twopoint5d';
import type {Object3D} from 'three/webgpu';

export function plantWood(wind: Wind, pine: {sheet: ImpostorSheet; parts: Object3D}, shrub: {sheet: ImpostorSheet; parts: Object3D}) {
  const wood = new ImpostorField({
    features: [bendByWind(wind, {weight: 'height', bend: [0.2, 1.4]})],
    chunkSize: 80,
    nearLimit: 60,
  });
  wood.addSpecies('pine', pine).setUniform('windHeight', 12); // full bend at 12 units
  const shrubs = wood.addSpecies('shrub', shrub);
  shrubs.setUniform('windHeight', 1.5);
  shrubs.setUniform('windBend', 0.05, 0.4); // a breeze, a storm
  return wood;
}
```

- **Shadows bend along.** A [`GroundShadowMap`](sprites.md#shadows-on-the-ground-groundshadowmap) with
  this field added draws its near map in every frame in which the wind has moved on, and its farther maps
  at rest; the shadow and reflection passes of sprites draw the bend as well. The map knows `bendByWind()`; a mesh stage
  of your own that reads `gustNode()` moves the object, but its near shadow stands until something else
  redraws the map.
- **Light that drifts with it.** `LightPatches` has a uniform of its own:
  `wood.setUniform('windDirection', wind.x, wind.z)`.

### What stays and what gives way

![Three stems in the wind: under 'top' and 'height' the foot stays and the top gives way, under 'hang' the
upper end stays and the lower one swings; the stem keeps its length](images/open-world/wind-weights.svg)

What bends curls evenly from the end that stays, comes down as it goes sideways, and so keeps its length
in the strongest storm. However large `bend` is, it gives way by 0.6 of its height at most and never
folds to the ground. It leans by three tenths of the bend all the time, the gust presses it the rest of
the way, and a small sway of its own, out of step with its neighbours, keeps the calm between two gusts
alive.

| `new Wind({…})` | default | what it does, and when to touch it |
| --- | --- | --- |
| `direction` | `[1, 0]` | where the wind blows to, x and z of the world, any length above 0. Fixed for the life of the wind |
| `strength` | `0.5` | 0 a breeze, 1 a storm: more gusts, faster, a farther bend. Written at any time through `wind.strength` |
| `speed` | `[4, 13]` | units a second the gusts travel in a breeze and in a storm |
| `size` | `45` | about how many units the gusts lie apart along the wind; a gust is some half as long, and twice as wide as it is long |

| on a `Wind` | what it answers |
| --- | --- |
| `update(seconds)` | moves the gusts on; once per frame |
| `gustAt(x, z)` | the gust at a place, 0 to 1, on the CPU |
| `gustNode(xz)` | the same as a TSL node, in the vertex and the fragment stage |
| `x`, `z`, `strength` | the direction, of length 1, and the strength |
| `directionNode`, `strengthNode` | the same as nodes |
| `dispose()` | releases the texture of the noise |

| `bendByWind(wind, {…})` | default | what it does, and when to touch it |
| --- | --- | --- |
| `weight` | `'top'` | `'top'` for sprites that stand on their foot; `'height'` for models and impostors, and for any sprite that stands on its instance position; `'hang'` for what hangs from its instance position |
| `bend` | `[0.08, 0.5]` | how far the moving end goes at the crest of a gust, in a breeze and in a storm, in units of the mesh. The default is grass; a tree of 12 units takes `[0.2, 1.4]`. A breeze of 0 stands still at strength 0 |
| `sway` | `0.15` | the share of the bend that swings all the time; 0 for a stiff mast, and for what travels |

| uniform of the kind | starts at | what it is |
| --- | --- | --- |
| `windBend` | the option `bend` | breeze and storm as a `vec2`, per field or per species |
| `windHeight` | `1` | with `'height'` and `'hang'`: how far from the fixed end the bend is full — the height of the model, the length of the banner. Leave it at 1 and a tree bends in its lowest metre |

- **A shorter plant of a species** bends less under `'height'`, as it reaches less far up; `'top'` bends
  every sprite by the full amount, whatever its size.
- **Grass that gives way to feet** takes `'height'`, with `windHeight` at the height of the plant: what has
  been trodden down lies low and catches little wind. `'top'` reads the picture and not where it lies, and is
  refused beside `bendByTracks()`.
- **What travels** — a banner on a car, a walking figure's cape as a sprite — takes `sway: 0`: the step of
  the sway hangs on the place, and at speed it turns into a shake.
- **On the quad a sprite shears**, on `gridBase({columns: 1, rows: 4})` it bends; a model needs rows of
  vertices along its height in the same way.
- **The wind blows in the world.** A mesh that is moved or turned bends the same way as its neighbour;
  up is the +y of the mesh, and `bend` and `windHeight` count in its units.
- **Beside `wave()`.** A kind sways by one or the other: `wave({weight: 'top'})` and
  `wave({weight: 'height'})` are refused beside `bendByWind()`, `wave({weight: 'uniform'})` is welcome.

### What a wind refuses

- `new Wind()`: options that are no object, a `direction` or a `speed` that is no pair, with a
  `TypeError`; a `direction` that is not finite or of length 0, a `strength` outside 0 to 1, a `speed`
  below 0, a `size` that is not above 0, with a `RangeError`.
- `wind.strength = …` outside 0 to 1: a `RangeError`, and the old strength stays.
- `update()` with seconds below 0, and `gustAt()` at a place that is not finite: a `RangeError`.
- `gustNode()` with what is no node: a `TypeError`.
- `bendByWind()`: what is no `Wind`, a weight it does not know, a `bend` that is no pair, with a
  `TypeError`; a `bend` or a `sway` that is not finite, with a `RangeError`.
- `defineSprite()` and `defineMeshKind()`: a second `bendByWind()`, a `wave()` that sways the kind as
  well, `'top'` on a model, on a sprite without `QuadSize` and beside `bendByTracks()`.

### What a wind costs, and what it does not do

- **On the CPU** the first `Wind` of a page works out its noise in about 17 ms — build it while the page
  loads —, every further one shares it. `gustAt()` takes about 30 ns, `update()` next to nothing, and
  neither builds an object. (Node on a desktop.)
- **On the GPU** the gust is two reads of a texture of 256 × 256 texels, 128 KB. 200 000 sprites of ten
  vertices with `bendByWind()` took 0.38 ms a frame on a GeForce RTX 4070 Ti, with `wave()` 0.37 ms.
  Phones are not measured.
- **Drawing on demand.** The wind reports no motion by itself: the frame step that calls `wind.update()`
  answers `'steady'`, see [an animation that never ends](display.md#an-animation-that-never-ends).
- **The direction does not turn**, since the fronts lie across it: turning them would sweep the whole
  pattern around the origin of the world. A wind from elsewhere is another `Wind`, for the next scene.
- **No lee.** Neither a hill nor a house shelters what stands behind it. A gust is flat over the ground,
  at every height the same.
- **Who disposes what.** The wind is yours: `wind.dispose()` once the fields and materials that read it
  are gone. It releases its texture; `gustNode()` and `bendByWind()` refuse it from then on, the numbers
  go on answering.

## Water: `Water`

A lake, a sea to the horizon, a harbour, a flooded street, a basin full of something worse: `Water` lays
a level sheet into your scene that shows its bed bent and tinted by the depth, mirrors what stands
around it, moves in waves and lays foam along its shore. It asks for a level and, if there is one, the
height of the ground. It brings its own textures, and nothing in your scene needs a `renderOrder` or a
layer for it.

### A lake in a landscape

Hills written by hand, a lake where they dip below 0, a boat that rides the waves:

```ts check
import {Water} from '@spearwolf/twopoint5d';
import {mix, positionWorld, sin, vec3} from 'three/tsl';
import {
  BoxGeometry,
  Color,
  DirectionalLight,
  Fog,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  MeshStandardNodeMaterial,
  type Node,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  Vector3,
  WebGPURenderer,
} from 'three/webgpu';

const renderer = new WebGPURenderer({canvas: document.querySelector('canvas')!, antialias: true});
await renderer.init();
const scene = new Scene();
scene.background = new Color('#a9cfe4');
scene.fog = new Fog('#a9cfe4', 200, 1200);
const camera = new PerspectiveCamera(50, 16 / 9, 0.1, 2000);

const towardsSun = new Vector3(-0.5, 0.6, -0.6);
const sunlight = new DirectionalLight('#fff0d0', 3);
sunlight.position.copy(towardsSun);
scene.add(sunlight, new HemisphereLight('#bfe0ff', '#5a6b4a', 1.5));

// the ground twice: for the page, and as nodes for the water
const heightAt = (x: number, z: number) => 9 * Math.sin(x * 0.021) + 8 * Math.sin(z * 0.027) + 1.5;
const heightNode = (xz: Node<'vec2'>) =>
  sin(xz.x.mul(0.021)).mul(9).add(sin(xz.y.mul(0.027)).mul(8)).add(1.5);

const water = new Water({level: 0, groundHeight: heightNode});
water.setSun(towardsSun);
water.setWind(0.86, 0.51, 0.5); // x and z of any length, and a strength from 0 to 1
scene.add(water);

const hills = new PlaneGeometry(800, 800, 400, 400).rotateX(-Math.PI / 2);
const corners = hills.getAttribute('position');
for (let i = 0; i < corners.count; i++) corners.setY(i, heightAt(corners.getX(i), corners.getZ(i)));
hills.computeVertexNormals();
const earth = new MeshStandardNodeMaterial({roughness: 1});
// sand below, grass above, and the net of light the waves gather on the bed
earth.colorNode = mix(vec3(0.62, 0.5, 0.3), vec3(0.16, 0.27, 0.07), positionWorld.y.smoothstep(0.3, 1.5)).add(
  water.causticsNode(positionWorld).mul(0.5),
);
scene.add(new Mesh(hills, earth));

const boat = new Mesh(new BoxGeometry(1.6, 0.7, 4), new MeshStandardMaterial({color: '#c8442e'}));
boat.position.set(-60, 0, -70);
scene.add(boat);

renderer.setAnimationLoop((now) => {
  const seconds = now / 1000;
  camera.position.set(-60 + Math.sin(seconds * 0.1) * 24, 4, -70 + Math.cos(seconds * 0.1) * 24);
  camera.lookAt(boat.position);
  water.update(camera, seconds); // after the camera has moved, before the draw
  boat.position.y = water.height(boat.position.x, boat.position.z);
  renderer.render(scene, camera);
});
```

![A section through a lake. From the eye a line of sight meets the surface: one part goes on, bent, to
the bed and turns to the colour of the water on its way, the other is thrown back to a tree on the
shore. At the right the ground rises through the sheet: that line is the shore, and foam lies along
it](images/open-world/water-section.svg)

- **The ground cuts the water.** The sheet is larger than the lake, and the ground rises through it: that
  line is the shore. `groundHeight` tells the water how deep it is at every place, and from the depth and
  the slope of the bed come its colour, the foam and the way the waves die down at the beach. It is a
  function from the `xz` of a place to a height, in TSL nodes: `heightNode` of a terrain, a texture you
  read, or arithmetic as above.
- **`update()` once per frame**, after the camera has moved. It moves the waves to the time you hand it,
  lays the sheet around the eye and finds out whether any water is in sight. A split screen calls it for each
  view, with the camera of that view, right before that view is drawn; what `stir()`s the water is told again.
- **`height(x, z)`** answers the surface that is drawn, in open water: what floats takes its `y` from there.
- **`causticsNode(position)`** belongs into the material of the ground, a rock or a hull, since that is
  yours: 0 above the level, up to 1 on a thread of light, fading with the depth.
- **The fog of the scene** lies on the water as on anything else. The lights of the scene do not reach it:
  `sunColor` and `shade` light it, and `setSun()` says where its sparks come from.

### A flooded street that mirrors its neon

Black water a hand deep, no sun, no waves, and every sign stands in it upside down:

```ts check
import {Water} from '@spearwolf/twopoint5d';
import {positionGeometry, vec3} from 'three/tsl';
import {
  BoxGeometry,
  Mesh,
  MeshStandardMaterial,
  MeshStandardNodeMaterial,
  type Node,
  type PerspectiveCamera,
  PlaneGeometry,
  type Scene,
  Vector3,
} from 'three/webgpu';

declare const scene: Scene;
declare const camera: PerspectiveCamera;
declare const car: Mesh;

// a street 10 wide that sags in the middle, between two kerbs
const streetHeight = (xz: Node<'vec2'>) => xz.x.abs().smoothstep(4.9, 5).mul(0.2).add(xz.x.mul(xz.x).mul(0.006)).sub(0.08);
const asphalt = new MeshStandardNodeMaterial({color: '#1d1e24', roughness: 0.9});
asphalt.positionNode = vec3(positionGeometry.x, streetHeight(positionGeometry.xz), positionGeometry.z);
scene.add(new Mesh(new PlaneGeometry(40, 400, 400, 100).rotateX(-Math.PI / 2), asphalt));

const sign = new Mesh(
  new BoxGeometry(0.2, 3, 1),
  // brighter than white, so that its image glows as well
  new MeshStandardMaterial({color: 'black', emissive: '#ff2fa0', emissiveIntensity: 4}),
);
sign.position.set(5.5, 4, -12);
scene.add(sign);

const flood = new Water({
  level: 0,
  groundHeight: streetHeight,
  shallow: '#0b0d10',
  deep: '#030406',
  absorption: [7, 6, 5], // per metre: the asphalt shows through where the water is a finger deep
  reflectivity: 0.2, // an oily film: it mirrors from above as well
  swell: 0,
  ripples: 0.35,
  foam: 0,
  sunColor: '#000000',
  shade: '#55607a',
});
flood.setSun(new Vector3(0, -1, 0)); // below the horizon: no sparks
scene.add(flood);

export function onFrame(seconds: number, speed: number) {
  flood.stir(car.position.x, car.position.z, Math.min(1, speed / 20)); // the wake, told anew in every frame
  flood.update(camera, seconds);
}
```

What the water shows brighter than white is handed on as emission too, so a sign glows twice under
[`createEmissiveBloom()`](sprites.md#glow-that-is-its-own-output-emissive-and-createemissivebloom): on its
wall and in the street. A sign no brighter than white is mirrored as a plain colour and does not glow there.
The same holds for a lamp that lies in the water.

Rain is the same water with more `ripples` and a `stir()` of a small strength where a drop falls.

### Sludge in a ruined basin

Water that hides its bed within a hand's breadth, a scum on it, and a sun that is too warm for it:

```ts check
import {Water} from '@spearwolf/twopoint5d';
import {float} from 'three/tsl';
import {Color, type Scene, Vector3} from 'three/webgpu';

declare const scene: Scene;

const sludge = new Water({
  level: 0,
  area: {x: 0, z: 0, width: 30, depth: 46}, // the middle and the sides of the basin
  groundHeight: () => float(-1.2), // its floor
  shallow: '#86ff1f',
  deep: '#3a8f0a',
  absorption: [5, 2.2, 7],
  swell: 0.25,
  ripples: 0.45,
  foam: 3, // far from any shore: a scum that drifts in patches
  foamColor: '#6f7f35',
  sunColor: new Color(1.9, 1.8, 1.2), // a `Color` may be brighter than white: the sludge glows under a bloom
  shade: new Color(0.7, 0.8, 0.5),
});
sludge.setSun(new Vector3(-0.6, 0.8, 0.4));
scene.add(sludge);

/** The valve is open: the basin fills, and the sludge turns to clear water. */
export function rinse(done: number) {
  sludge.level = done * 2;
  sludge.setLook({absorption: [5 - 4.6 * done, 2.2 - 2.1 * done, 7 - 6.9 * done], foam: 3 * (1 - done)});
}
```

`level` and everything about the look may change while the water lies in the scene, without a new shader:
a tide, a cellar that fills, a storm that rises with `setLook({swell: 3})`, a dusk.

### A harbour, and a tarn above a sea

Between straight walls the water needs no ground: without a `groundHeight` it has the same `depth`
everywhere, no foam and no shore, and the walls cut it. An `area` holds a water inside a rectangle, so a
scene may have several at different levels:

```ts check
import {Water} from '@spearwolf/twopoint5d';
import type {PerspectiveCamera, Scene} from 'three/webgpu';

declare const scene: Scene;
declare const camera: PerspectiveCamera;

// a sea without an edge: it goes along with the camera, to the horizon
const harbour = new Water({
  level: 0,
  depth: 6,
  shallow: '#2f7f73',
  deep: '#143f4c',
  absorption: [0.9, 0.45, 0.5],
  swell: 1.3,
});
// a tarn in the rocks above it, too far off to be worth a mirror
const tarn = new Water({
  level: 41,
  area: {x: 300, z: -80, width: 60, depth: 40},
  depth: 4,
  mirror: false,
  sky: '#c4d8e2',
  swell: 0.3,
});
scene.add(harbour, tarn);

export function onFrame(seconds: number) {
  harbour.update(camera, seconds);
  tarn.update(camera, seconds);
}
```

Each water has a copy of the picture and a mirror of its own, and the higher one is drawn after the lower.

**Units.** The waves, the ripples, the foam and `absorption` are laid out in metres. A scene that counts
otherwise says how many of its units make one: `new Water({level: 0, unitsPerMetre: 100})` for centimetres,
or a number of your choice for a toy pond with waves to its size.

### What stands before the water, and what the mirror leaves out

The water is drawn after every other opaque object, so whatever lies in it shows through it by itself. What
stands *before* it as you see it — a figure on the shore, a railing, the edge of a quay — may be bent into
it as a faint ghost beside its own outline. `inFront()` draws such an object after the water, and the ghost
is gone. The part of it that lies under water then no longer shows, so do not name what wades.

The mirror draws the scene a second time. `unmirrored()` leaves an object out of it: a field of grass
nobody would miss in the lake, dust, the far side of a town.

```ts check
import type {Water} from '@spearwolf/twopoint5d';
import type {Group, Object3D} from 'three/webgpu';

declare const water: Water;
declare const quay: Group;
declare const meadow: Object3D;

water.inFront(quay); // with all that is hung into it, now and later
water.unmirrored(meadow);

water.forget(quay); // takes both back
```

### Water that is out of sight

A water nobody sees costs neither a copy nor a mirror. `update()` finds out by the `area`, by the horizon
and, for a water without an edge, by `wet`: a set of boxes around the parts of your ground. The water is
drawn only while a box that reaches below its level is in sight, so a camera in the hills draws none.
Tell it about all your ground — boxes that stay above the level are passed over, and come in by themselves
when the water rises. An empty set is dry land.

```ts check
import type {Water} from '@spearwolf/twopoint5d';
import {Box3, Vector3} from 'three/webgpu';

declare const water: Water;
/** The lowest and the highest ground of a square of your land. */
declare function heightsOf(col: number, row: number): {low: number; high: number};

const SIDE = 80;
water.wet = new Set();
for (let col = -4; col < 4; col++) {
  for (let row = -4; row < 4; row++) {
    const {low, high} = heightsOf(col, row);
    water.wet.add(new Box3(new Vector3(col * SIDE, low, row * SIDE), new Vector3((col + 1) * SIDE, high, (row + 1) * SIDE)));
  }
}

console.log(water.inSight); // what the last update() found
```

A land that comes and goes in tiles adds a box with each tile and deletes it with the tile.

### The options of the water

`new Water(options)`:

| option | what it says | default | when to touch it |
| --- | --- | --- | --- |
| `level` | the height of the still surface; `water.level` changes it later | required | — |
| `groundHeight` | the height of the ground at a place, as nodes | none | whenever the ground slopes into the water |
| `depth` | how deep the water is without a `groundHeight` | 3 m | a tank, a harbour |
| `area` | `{x, z, width, depth}`: a rectangle around a middle the water keeps to | to the horizon | a pond, a pool, a second water |
| `mirror` | `{scale}`, the pixels of the mirror along a side against those of the picture, above 0 to 1, or `false` | `{scale: 0.5}` | `false` for a puddle and a slow GPU, `{scale: 1}` for glass |
| `stirrers` | how many `stir()` of a frame are drawn, nearest to the camera first | 8 | a herd that wades |
| `unitsPerMetre` | the units of your scene to a metre | 1 | a scene that does not count in metres |
| `sunAt` | how much sun reaches a place, 1 to 0, as a node | 1 | shadows that lie on the water |
| `light` | `(color, sunlit, position)`: how a colour is lit | `shade` to `sunColor` | a cel shader, a painted palette |
| `finish` | `(color, position)`: the last word on the colour; the fog of the scene is left out then | none | a haze of your own |

The look, in the options and through `setLook()` at any time:

| option | what it says | default | when to touch it |
| --- | --- | --- | --- |
| `shallow`, `deep` | the colour the water puts in place of the light it takes, near the surface and far down | `'#2fa79a'`, `'#125a86'` | always: they are the character of the water |
| `absorption` | how fast the light goes, per metre and as red, green, blue | `[0.4, 0.09, 0.07]` | 0.1 and less is glass, 5 and more hides the bed at once |
| `reflectivity` | how much it mirrors seen from straight above, 0 to 1; at a flat glance it mirrors nearly all | 0.03 | oil, a wet street, quicksilver |
| `sky` | what lies on the water with `mirror: false` | `'#a4cfe6'` | the colour of your sky |
| `swell` | a factor on the height of the waves, up to 17 cm at 1 | 1 | 0 a pond, 3 and more a rough sea |
| `ripples` | a factor on the ripples that turn the light | 1 | 0 glass, 0.3 a sheltered street |
| `foam` | a factor on the foam along the shore; from 2 on it drifts in patches as well | 1 with a `groundHeight`, else 0 | surf, scum |
| `foamColor` | its colour | `'#e4edfd'` | scum, blossom, oil |
| `sunColor`, `shade` | the light in the sun and in the shade | a warm white, a cool blue | the time of day |

And what is called:

| call | what it does |
| --- | --- |
| `update(camera, seconds)` | once per frame, after the camera has moved |
| `height(x, z)` | the drawn surface at a place, in open water; far from the camera, where no wave is drawn any more, it is the level |
| `stir(x, z, strength)` | rings and foam around a place, for the next `update()` alone; a splash is a `stir()` whose strength you let fade |
| `setSun(towardsSun)` | the direction the sparks come from; by default `normalize(-0.4, 1, -0.3)`, as for a `GroundShadowMap`; below the horizon there are none |
| `setWind(x, z, strength)` | the way the waves run and how high; 0.5 leaves them as the look has them. The strength may change in every frame; a turn of the wind is seen, so set the direction while nobody looks |
| `causticsNode(position)` | the net of light on the bed, for your materials |
| `inFront(object)`, `unmirrored(object)`, `forget(object)` | see above |
| `raycast()` | three's `Raycaster` finds the still surface, so a click on a lake answers its place |

The shadows of a [`GroundShadowMap`](sprites.md#shadows-on-the-ground-groundshadowmap) lie on the water
through `sunAt`; at y = 0 they fall where `shadeAt()` says, at another level where `shadeAtPoint()` does:

```ts check
import {type GroundShadowMap, Water} from '@spearwolf/twopoint5d';
import {vec3} from 'three/tsl';

declare const shadows: GroundShadowMap;

export const lake = new Water({level: 0, sunAt: (xz) => shadows.shadeAt(xz).oneMinus()});
export const tarn = new Water({
  level: 41,
  sunAt: (xz) => shadows.shadeAtPoint(vec3(xz.x, 41, xz.y)).oneMinus(),
});
```

One [`Wind`](#gusts-that-run-over-the-land-wind) moves the grass and the lake. Its direction is fixed, and its
strength may rise in any frame:

```ts check
import type {Water, Wind} from '@spearwolf/twopoint5d';
import type {PerspectiveCamera} from 'three/webgpu';

declare const wind: Wind;
declare const lake: Water;
declare const camera: PerspectiveCamera;

export function frame(delta: number, seconds: number) {
  wind.update(delta);
  lake.setWind(wind.x, wind.z, wind.strength);
  lake.update(camera, seconds);
}
```

### What the water refuses

- `new Water()` and `setLook()`: a colour that is none and options that are no object, with a `TypeError`;
  a `swell`, `ripples` or `foam` below 0, a `foam` above 0 without a `groundHeight`, a `reflectivity` outside
  0 to 1 and an `absorption` without three finite rates of 0 or more, with a `RangeError`. The look stays as
  it was.
- `new Water()`: a `groundHeight`, `sunAt`, `light` or `finish` that is no function or answers no node, a
  `mirror` that is neither an object nor `false`, with a `TypeError`; a `level` or a middle of the `area` that
  is not finite, sides, a `depth` or `unitsPerMetre` that are not above 0, a `mirror.scale` outside 0 to 1,
  `stirrers` that is no whole number of 0 or more, with a `RangeError`.
- `level`, `height()`, `stir()`, `update()`: numbers that are not finite, a strength below 0; `setWind()`: a
  direction of length 0 as well, and a strength outside 0 to 1. A `RangeError`, and what was set stays.
- `setSun()`: what is no three.js `Vector3`, with a `TypeError`; one without a length, with a `RangeError`.
- `update()`: a camera that is no `PerspectiveCamera`, with a `TypeError`.
- `inFront()` and `unmirrored()`: what is no `Object3D`, with a `TypeError`; the water itself or an object
  that holds it, with an `Error`.

`dispose()` releases the sheet, its material, the copies of the picture and the mirror, and with the last
water the textures they share. It gives the objects of `inFront()` their drawing order back and takes the
water out of its scene; the objects, the ground and the sun stay yours. A second call does nothing.
Afterwards `update()` draws nothing, and `causticsNode()` throws. A node it answered before is 0 from then on, so
the light on the bed goes out, but the material still reads the textures of the water: take the node out of it.

### What the water costs

A water in sight copies the picture once and draws the scene once more, from below. Measured in Chromium
under WebGPU at 1920 × 1080, in a scene of a lake among some 440 trees of two meshes each, the milliseconds of
the GPU per frame as the median of 100 frames of each case, taken in turns:

| | GeForce RTX 4070 Ti | Radeon 610M, a graphics unit inside a CPU |
| --- | --- | --- |
| the scene without water | 0.65 | 22.2 |
| with `mirror: false` | 0.79 | 26.6 |
| … of which the copy | 0.04 | 0.4 |
| with the mirror at 0.5 | 0.91 | 28.5 |
| with the mirror at 1 | 1.01 | 31.9 |

- **The copy is cheap, the mirror is as dear as your scene.** Every mesh in it is a second draw call: here the
  CPU went from 1.3 to 2.4 ms a frame.
- **Take the heavy things out of the mirror.** With 400 000 blades of grass on the shore, the frame took
  3.5 ms on the GeForce with `mirror: false`, 5.4 ms with the grass in the mirror and 3.7 ms with
  `unmirrored(grass)`.
- **`mirror: false`** and a good `sky` colour are close for a rough sea and seen from high above, where the
  mirror shows little.
- **`groundHeight` runs up to five times a pixel**, so read a texture there rather than ten octaves of noise.
- **The first water makes the two textures all waters share**, which took 0.2 s on the machine of the
  GeForce. Build it while the scene loads.

### What the water does not do

- It is level: no river with a slope, no waterfall.
- It is seen from above. A camera below the surface sees none of it, and there is no picture of the depths.
- It takes a `PerspectiveCamera`; a scene under an orthographic one mirrors its sprites with
  [the passes of the sprites](sprites.md#passes-shadows-and-reflections).
- A renderer with `reversedDepthBuffer: true` draws the mirror wrong: the shore is missing from it. The clip
  plane of three.js's mirror is not made for that depth. Use `logarithmicDepthBuffer: true` for a large world,
  or `mirror: false`, which both work.
- The waves do not break, and nothing pushes the water aside. A boat gets its height from `height()`; how it
  tips and drifts is yours.
- `inFront()` and the drawing order work within a `Group`: a `Group` with a `renderOrder` of its own above 0 is
  drawn after the water as a whole, and what lies in it does not show through.

## Shadows that follow the slope

A `GroundShadowMap` draws the shadows of trees, houses, pylons and wrecks from above into three maps around
the camera, and any material reads them. On hills it takes two things more: the height of the ground,
`heightAt`, and a reader that hands over the whole position, `shadeAtPoint(positionWorld)`. Then every
shadow starts at the foot of what throws it and runs up or down the slope it falls on.

![A pole on a slope under a sun from the right: read by x and z alone, the ground is dark some way beside
the pole; read with its height, from the foot of the pole down the
slope](images/open-world/shadows-on-a-slope.svg)

A wasteland under a low sun: a line of pylons and a few wrecks over rolling ground, their shadows several
times as long as they are high.

```ts check
import {GroundShadowMap} from '@spearwolf/twopoint5d';
import {mix, mul, positionWorld} from 'three/tsl';
import {
  BoxGeometry,
  Color,
  DirectionalLight,
  Fog,
  HemisphereLight,
  Mesh,
  MeshStandardNodeMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  Vector3,
  WebGPURenderer,
} from 'three/webgpu';

const renderer = new WebGPURenderer({canvas: document.querySelector('canvas')!, antialias: true});
await renderer.init();
const scene = new Scene();
scene.background = new Color('#d9b48c');
scene.fog = new Fog('#d9b48c', 100, 600);
const camera = new PerspectiveCamera(55, 16 / 9, 0.3, 900);

// the land: any function of x and z that answers a height
const heightAt = (x: number, z: number) => 9 * Math.sin(x / 60) + 6 * Math.sin(z / 45 + 1);

// towards the sun, 14° above the horizon
const towardsSun = new Vector3(-0.9, 0.25, -0.35);
const sun = new DirectionalLight('#ffd2a0', 3);
sun.position.copy(towardsSun);
scene.add(sun, new HemisphereLight('#c8d4e8', '#5a4632', 1.2));

// 1. the map knows the height of the ground
const shadows = new GroundShadowMap({nearHalf: 24, middleHalf: 160, farHalf: 720, endless: true, heightAt});
shadows.setSun(towardsSun);

// 2. what stands there casts from where it stands: planted fields through add(), single meshes through addMesh()
const steel = new MeshStandardNodeMaterial({color: '#54483f', roughness: 0.8});
const pylon = new BoxGeometry(0.9, 18, 0.9).translate(0, 9, 0); // the foot at the origin
const wreck = new BoxGeometry(1.9, 1.5, 4.4).translate(0, 0.75, 0);
const stand = (geometry: BoxGeometry, x: number, z: number) => {
  const mesh = new Mesh(geometry, steel);
  mesh.position.set(x, heightAt(x, z), z);
  scene.add(mesh);
  shadows.addMesh(mesh);
  return mesh;
};
for (let i = -8; i <= 8; i++) stand(pylon, i * 40, 14 * Math.sin(i));
for (let i = -12; i <= 12; i++) {
  const [x, z] = [i * 23, -8 + 5 * Math.sin(i * 7)];
  const [aheadX, aheadZ] = [x + Math.sin(i), z + Math.cos(i)];
  stand(wreck, x, z).lookAt(aheadX, heightAt(aheadX, aheadZ), aheadZ); // pitched as the slope is
}

// 3. the ground reads the map with its whole position, not with x and z alone
const earth = new MeshStandardNodeMaterial({color: '#a98a62', roughness: 1});
earth.colorNode = mix(earth.color, new Color('#3b3340'), mul(shadows.shadeAtPoint(positionWorld), 0.7));
const land = new PlaneGeometry(1400, 1400, 350, 350).rotateX(-Math.PI / 2);
const points = land.getAttribute('position');
for (let i = 0; i < points.count; i++) points.setY(i, heightAt(points.getX(i), points.getZ(i)));
land.computeVertexNormals();
scene.add(new Mesh(land, earth));

renderer.setAnimationLoop((now) => {
  const x = -200 + ((now / 1000) * 4) % 400;
  camera.position.set(x, heightAt(x, -20) + 3, -20);
  camera.lookAt(x + 30, heightAt(x + 30, 0) + 2, 0);
  shadows.update(camera, renderer); // before the scene is drawn, after the update() of the fields
  renderer.render(scene, camera);
});
```

Trees and houses of an [`ImpostorField`](sprites.md#fields-of-your-own-models-impostorfield) go in through
`shadows.add(field)`, planted at the heights of the ground. Grass, folk and whatever else stands low takes the
feature `groundShade(shadows)`, which reads with the height of its foot by itself. A roof, a deck or any other
level ground above y = 0 works the same way, with a function that answers one height.

How low the sun may stand and how steep the land may be, how to size the maps for it, and every option:
[Shadows on hills and roofs](sprites.md#shadows-on-hills-and-roofs) in the guide of the sprites.

<!-- section: object-squares -->

<!-- section: ground-tracks -->

<!-- section: grass-field -->
