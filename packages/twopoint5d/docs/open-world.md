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

<!-- toc: wind -->

- **[Water](#water-water)** — a lake, a sea, a flooded street: clear over its bed, tinted by its depth, with foam on
  the shore and the world mirrored in it. [A lake in a landscape](#a-lake-in-a-landscape), [a flooded
  street](#a-flooded-street-that-mirrors-its-neon), [sludge](#sludge-in-a-ruined-basin), [a harbour and a second
  water](#a-harbour-and-a-tarn-above-a-sea), [all options](#the-options-of-the-water), [the
  cost](#what-the-water-costs)

<!-- toc: shadows -->

<!-- toc: object-squares -->

<!-- toc: ground-tracks -->

<!-- toc: grass-field -->

<!-- section: terrain -->

<!-- section: wind -->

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
| `height(x, z)` | the drawn surface at a place, in open water |
| `stir(x, z, strength)` | rings and foam around a place, for the next `update()` alone; a splash is a `stir()` whose strength you let fade |
| `setSun(towardsSun)` | the direction the sparks come from; by default `normalize(-0.4, 1, -0.3)`, as for a `GroundShadowMap`; below the horizon there are none |
| `setWind(x, z, strength)` | the way the waves run and how high; 0.5 leaves them as the look has them. The strength may change in every frame; a turn of the wind is seen, so set the direction while nobody looks |
| `causticsNode(position)` | the net of light on the bed, for your materials |
| `inFront(object)`, `unmirrored(object)`, `forget(object)` | see above |
| `raycast()` | three's `Raycaster` finds the still surface, so a click on a lake answers its place |

The shadows of a [`GroundShadowMap`](sprites.md#shadows-on-the-ground-groundshadowmap) lie on the water
through `sunAt`; at y = 0 they fall where `shadeAt()` says, at another level where `shadeAtPoint()` does:

```ts
new Water({level: 0, sunAt: (xz) => shadows.shadeAt(xz).oneMinus()});
new Water({level: -7, sunAt: (xz) => shadows.shadeAtPoint(vec3(xz.x, -7, xz.y)).oneMinus()});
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
Afterwards `update()` draws nothing, and `causticsNode()` throws.

### What the water costs

A water in sight copies the picture once and draws the scene once more, from below. Measured in Chromium
under WebGPU at 1920 × 1080, in a scene of a lake among some 440 trees of two meshes each, the milliseconds of
the GPU per frame as the median of 100 frames of each case, taken in turns:

| | GeForce RTX 4070 Ti | Radeon 610M, a graphics unit inside a CPU |
| --- | --- | --- |
| the scene without water | 0.92 | 22.3 |
| with `mirror: false` | 1.09 | 26.2 |
| … of which the copy | 0.07 | 0.4 |
| with the mirror at 0.5 | 1.27 | 28.4 |
| with the mirror at 1 | 1.39 | 31.8 |

- **The copy is cheap, the mirror is as dear as your scene.** Every mesh in it is a second draw call: here the
  CPU went from 1.3 to 2.6 ms a frame.
- **Take the heavy things out of the mirror.** With 400 000 blades of grass on the shore, the frame took
  2.5 ms on the GeForce with `mirror: false` and 3.8 ms with the grass in the mirror; with
  `unmirrored(grass)` it took no longer than without a mirror.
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
- The waves do not break, and nothing pushes the water aside. A boat gets its height from `height()`; how it
  tips and drifts is yours.
- `inFront()` and the drawing order work within a `Group`: a `Group` with a `renderOrder` of its own above 0 is
  drawn after the water as a whole, and what lies in it does not show through.

<!-- section: shadows -->

<!-- section: object-squares -->

<!-- section: ground-tracks -->

<!-- section: grass-field -->
