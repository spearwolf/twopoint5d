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

<!-- toc: water -->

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

The lookbook demo *rooftop duel* is a fight in one wind: washing, masts and weeds bend by `bendByWind()`, the wet
roofs, the mist and the rain read `gustNode()`, and `gustAt()` drives a scarf, a coat and loose paper, carries a
jump over the street, makes a kick hit harder and tells upwind of the fighters which gust comes next.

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
  pattern around the origin of the world. A wind from elsewhere is another `Wind`, for the next scene, or beside it: two
  winds of the same settings, what bends once for each, and only the set of the wind that blows is drawn. With a
  breeze of 0 in every `bend` all of it stands straight at `strength` 0, and the change falls into that lull.
- **No lee.** Neither a hill nor a house shelters what stands behind it. A gust is flat over the ground,
  at every height the same.
- **Who disposes what.** The wind is yours: `wind.dispose()` once the fields and materials that read it
  are gone. It releases its texture; `gustNode()` and `bendByWind()` refuse it from then on, the numbers
  go on answering.

<!-- section: water -->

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
