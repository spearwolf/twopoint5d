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

- [A ground with hills: `Terrain` and `TerrainMesh`](#a-ground-with-hills-terrain-and-terrainmesh) — an endless
  land from a height function, one height for the shader and for your code

- [Gusts that run over the land: `Wind`](#gusts-that-run-over-the-land-wind) — grass, trees, washing, flags and
  dust in one wind

<!-- toc: water -->

- [Shadows that follow the slope](#shadows-that-follow-the-slope) — trees, pylons and wrecks on hills, under a high or a low sun

<!-- toc: object-squares -->

- [Tracks in the ground: `GroundTracks`](#tracks-in-the-ground-groundtracks) — footsteps, tyre marks and landings
  that stay and fade, and grass that bends out of the way

<!-- toc: grass-field -->

## A ground with hills: `Terrain` and `TerrainMesh`

You write a function that answers the height of a place, `(x, z) => height`. `Terrain` makes an endless
ground of it, square by square around whoever moves, and answers that height everywhere it is needed: to
your code with `height(x, z)`, for feet, wheels, cameras and clicks, and to the shader with
`heightNode(xz)`, for the ground, the water, the grass. `TerrainMesh` draws it with a material of yours.

![Left, two levels from above: a window of small tiles around the viewer, inside a wider one of large tiles;
over its rim the fine level runs into the coarse one. Right, one function goes into the terrain, and both
height() in the code and heightNode() in the shader answer from it](images/open-world/terrain-levels.svg)

What it takes off your hands: the grid that is moved with the viewer, the coarse land behind the fine one
and the cracks between them, the frame that stutters when new land comes into view, and the foot that floats
over a slope because the shader bent the ground and the code never heard of it.

### A land to travel over

The whole page — a rolling land without an end, and a camera that glides over it as high above every hill as
above every valley:

```ts check
import {Terrain, TerrainMesh} from '@spearwolf/twopoint5d';
import {
  Color,
  DirectionalLight,
  Fog,
  MeshStandardNodeMaterial,
  PerspectiveCamera,
  Scene,
  WebGPURenderer,
} from 'three/webgpu';

const renderer = new WebGPURenderer({canvas: document.querySelector('canvas')!, antialias: true});
renderer.setSize(innerWidth, innerHeight);
await renderer.init();
const scene = new Scene();
scene.background = new Color('#b9c4cc');
scene.fog = new Fog('#b9c4cc', 100, 540); // the land reaches 560 units
const sun = new DirectionalLight('#ffe0b0', 4);
sun.position.set(-2, 1.5, 1);
scene.add(sun);
const camera = new PerspectiveCamera(60, innerWidth / innerHeight, 0.1, 1000);

const heightAt = (x: number, z: number) => 14 * Math.sin(x / 90) * Math.cos(z / 70) + 3 * Math.sin(x / 23 + z / 31);

const terrain = new Terrain({heightAt});
const ground = new TerrainMesh(terrain, new MeshStandardNodeMaterial({color: '#7a7f58', roughness: 1}));
scene.add(ground);

renderer.setAnimationLoop((now) => {
  const [x, z] = [now / 50, 0]; // 20 units a second

  terrain.follow(x, z); // which land is wanted
  terrain.budget.update(0); // works it out, 3 ms at most
  terrain.update(renderer); // hands it to the shader and to height()

  camera.position.set(x, terrain.height(x, z) + 12, z); // 1.7 for the eyes of a walker
  camera.lookAt(x + 80, terrain.height(x + 80, z + 50), z + 50);
  ground.update(camera);
  renderer.render(scene, camera);
});
```

- **The order counts**: `follow()`, `budget.update()`, `terrain.update()`, then whatever reads the ground, then
  `ground.update()` and the draw. `height()` and the picture change in `terrain.update()`, both at once.
- **The function is pure.** The same place answers the same height every time, so land left behind is let go
  and comes back as it was. It is asked a million times for the first view: keep it to arithmetic.
- **The ground stands at the origin.** `heightAt` is asked in the coordinates of the world; leave the
  `TerrainMesh` unmoved and unturned.
- **The land arrives.** At the start it builds up in about a second, near first, and later every tile that
  comes into view grows out of the coarser land beneath it over half a second, for `height()` as for the
  picture. A page that would rather show the land whole raises the budget behind its loading screen until
  `settled`, which a jump to another place asks for as well:

```ts
terrain.budget.ms = 12;
while (!terrain.settled) {
  terrain.follow(start.x, start.z);
  terrain.budget.update(0);
  terrain.update(renderer);
  await new Promise(requestAnimationFrame);
}
terrain.budget.ms = 3;
```

### Out to the horizon, painted by place

One level of fine tiles reaches 560 units. A second, coarser one carries the land to the horizon for a tenth
of the cost, and a **layer** keeps what else hangs on the place — here where an old road runs and how dry the
ground is —, for the material to read:

```ts check
import {type PlantingBudget, Terrain, TerrainMesh} from '@spearwolf/twopoint5d';
import {color, mix, positionWorld, smoothstep} from 'three/tsl';
import {MeshStandardNodeMaterial, type Scene} from 'three/webgpu';

declare const scene: Scene;
declare const budget: PlantingBudget; // the one the FieldSquares of the scene share

// value noise, 0 to 1, a cell a unit: small enough to copy
const hash = (x: number, z: number) => {
  let h = Math.imul(x, 374761393) ^ Math.imul(z, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
};
const noise = (x: number, z: number) => {
  const [i, j] = [Math.floor(x), Math.floor(z)];
  const ease = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
  const [u, v] = [ease(x - i), ease(z - j)];
  const near = hash(i, j) * (1 - u) + hash(i + 1, j) * u;
  return near * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v;
};

const hills = (x: number, z: number) => 90 * noise(x / 340, z / 340) + 22 * noise(x / 90, z / 90) + 2 * noise(x / 14, z / 14);
const roadX = (z: number) => 60 * Math.sin(z / 160);

// the road is cut into the hills: across its width the ground is as high as its middle
export const heightAt = (x: number, z: number) => {
  const off = Math.abs(x - roadX(z));
  if (off > 30) return hills(x, z);
  const t = Math.max(0, (off - 6) / 24);
  const bank = t * t * (3 - 2 * t);
  return hills(roadX(z), z) * (1 - bank) + hills(x, z) * bank;
};

export const terrain = new Terrain({
  heightAt,
  budget,
  levels: [
    {tileSize: 80, view: 1120, texels: 64}, // a height every 1.25 units
    {tileSize: 320, view: 3200, texels: 20}, // one every 16, out to 1600 units
  ],
  layers: {
    land: {
      texels: 64, // a value every 5 units on the far level too, so that a road 12 wide stays one
      fill: (x, z, _height, out) => {
        out[0] = 1 - Math.abs(x - roadX(z)) / 12; // the road: 1 in its middle, 0.5 at its edge
        out[1] = noise(x / 120 + 7, z / 120); // from fresh to parched
      },
    },
  },
});

const material = new MeshStandardNodeMaterial({roughness: 1});
const land = terrain.layerNode('land', positionWorld.xz);
const steep = terrain.normalNode(positionWorld.xz).y.oneMinus();
const soil = mix(color('#5c6238'), color('#a08a5c'), land.g);
const rock = mix(soil, color('#6b625c'), smoothstep(0.12, 0.25, steep));
material.colorNode = mix(rock, color('#34343a'), smoothstep(0.47, 0.53, land.r));

export const ground = new TerrainMesh(terrain, material);
ground.receiveShadow = true;
scene.add(ground);
```

- **Coarse first, then fine.** The far level is worked out before the near one, within half a second for
  this land; what is not finished yet shows as the coarse land, never as a hole.
- **A layer lies on every level**, so one material paints the ground at your feet and the hills on the horizon.
  Its values run from 0 to 1 and are mixed between its cells: store a distance and draw the edge in the shader
  with `smoothstep()`, as the road does, and the edge stays sharp. The `texels` of a layer hold on every level:
  a narrow band needs a value at every half of its width, on the large tiles far off as well, or it breaks up into
  blots there.
- **From the air, three levels.** High up the ground around the rim of the fine level is in full view, rough on
  one side and smooth on the other. A level between the two takes the edge away:
  `{tileSize: 160, view: 1920, texels: 32}`.
- **Fade what is beyond.** `terrain.heldNode(xz)` is 1 on the ground and falls to 0 at the rim of the coarsest
  level. Fog that closes before `view / 2` hides the rim altogether.

### A painted height map, or a real mountain

A height function may read a picture: a map painted in grey, or the tile of an elevation service. Between its
pixels it has to be round, since a straight line shows every pixel as a facet: a cubic B-spline over 4 × 4
pixels does that. And 256 greys over 200 units are steps of 0.8, which slanting light shows as ripples: a few
rounds of averaging, in numbers finer than the picture's, take them out.

```ts check
import {Terrain} from '@spearwolf/twopoint5d';

const file = await (await fetch('/assets/valley.png')).blob();
const image = await createImageBitmap(file, {colorSpaceConversion: 'none', premultiplyAlpha: 'none'});
const context = new OffscreenCanvas(image.width, image.height).getContext('2d')!;
context.drawImage(image, 0, 0);
const {data, width, height} = context.getImageData(0, 0, image.width, image.height);

const CELL = 4; // units a pixel
const HIGHEST = 200; // white; black is 0
let heights = Float32Array.from({length: width * height}, (_, i) => (data[i * 4]! / 255) * HIGHEST);
for (let round = 0; round < 12; round++) {
  const last = heights;
  heights = last.map(
    (h, i) => h / 2 + ((last[i - 1] ?? h) + (last[i + 1] ?? h) + (last[i - width] ?? h) + (last[i + width] ?? h)) / 8,
  );
}
// a tile of an elevation service needs no averaging, its heights span three channels. In the "terrarium"
// encoding: r * 256 + g + b / 256 - 32768, in metres

// beyond its border the picture goes on as it ends
const pixel = (i: number, j: number) =>
  heights[Math.min(height - 1, Math.max(0, j)) * width + Math.min(width - 1, Math.max(0, i))]!;
const spline = (a: number, b: number, c: number, d: number, t: number) =>
  (a * (1 - t) ** 3 + b * (3 * t ** 3 - 6 * t * t + 4) + c * (-3 * t ** 3 + 3 * t * t + 3 * t + 1) + d * t ** 3) / 6;

const heightAt = (x: number, z: number) => {
  const [u, v] = [x / CELL + width / 2, z / CELL + height / 2]; // its middle at the origin
  const [i, j] = [Math.floor(u), Math.floor(v)];
  const row = (r: number) => spline(pixel(i - 1, r), pixel(i, r), pixel(i + 1, r), pixel(i + 2, r), u - i);
  return spline(row(j - 1), row(j), row(j + 1), row(j + 2), v - j);
};

export const terrain = new Terrain({heightAt});
```

Add a little noise finer than a pixel on top, or the ground looks polished from close by.

### Terraces, blocks and ledges

Steps are heights like any other: round the hills down to storeys and leave a short ramp between them. For a
hillside of gardens, the plinths of a city, a quarry:

```ts check
import {Terrain} from '@spearwolf/twopoint5d';

declare const hills: (x: number, z: number) => number;

const STOREY = 6;
const WALL = 0.12; // the share of a storey over which the ground climbs to the next one

const terraces = (x: number, z: number) => {
  const storeys = hills(x, z) / STOREY;
  const floor = Math.floor(storeys);
  return STOREY * (floor + Math.max(0, (storeys - floor - 1 + WALL) / WALL));
};

// the plinths of a city: blocks of 60 with streets of 14 between them, 2 units higher than the streets
const inStreet = (at: number) => at - Math.floor(at / 74) * 74 < 14;
export const city = (x: number, z: number) => (inStreet(x) || inStreet(z) ? 0 : 2);

export const terrain = new Terrain({
  heightAt: terraces,
  levels: [
    {tileSize: 40, view: 560, texels: 64}, // a wall is one cell wide at least: 0.625 units
    {tileSize: 160, view: 2240, texels: 32},
  ],
});
```

- **A wall leans by one cell.** There is one height for a place, so a step climbs over the distance between two
  samples. Halve `tileSize` for a steeper one. A wall that has to stand upright, a house, a kerb, is a mesh of
  its own on the terrace.
- **Lay steps onto the samples.** A straight edge that runs along x or z at a multiple of `tileSize / texels`
  is drawn straight; one across the grid shows the teeth of its cells.

### What stands on it, drives over it and clicks on it

```ts check
import {Scatter, type Terrain, type TerrainMesh} from '@spearwolf/twopoint5d';
import {type Camera, type Intersection, type Object3D, Quaternion, Raycaster, type Vector2, Vector3} from 'three/webgpu';

declare const terrain: Terrain;
declare const ground: TerrainMesh;
declare const heightAt: (x: number, z: number) => number;
declare const car: Object3D;
declare const heading: Quaternion; // where the car points, about the up axis
declare const pointer: Vector2;
declare const camera: Camera;

// planted once, wherever it is asked from: the function itself
export const pines = new Scatter({seed: 7, spacing: [4, 11], heightAt});

// moves every frame: the ground as it is drawn
const up = new Vector3(0, 1, 0);
const normal = new Vector3();
const tilt = new Quaternion();
export function drive() {
  car.position.y = terrain.height(car.position.x, car.position.z);
  tilt.setFromUnitVectors(up, terrain.normal(car.position.x, car.position.z, normal));
  car.quaternion.multiplyQuaternions(tilt, heading);
}

// a click on the hillside
const raycaster = new Raycaster();
export function groundUnderPointer(): Vector3 | undefined {
  raycaster.setFromCamera(pointer, camera);
  const hits: Intersection[] = [];
  ground.raycast(raycaster, hits);
  return hits[0]?.point;
}
```

- **`heightAt` for what is planted, `terrain.height()` for what moves.** The first answers everywhere and always
  the same, the second answers the ground that is drawn, a triangle between three samples. The two differ by what
  a cell rounds off: sink a tree in by a few centimetres.
- **Rules that must come out the same everywhere ask `heightAt`**: a server, a replay, a walker out of view. Under
  a place far off, `terrain.height()` changes when the fine tile arrives there.
- **Far off the mesh is simpler than `height()`.** Up to 96 cells from the camera, 120 units at cells of 1.25, it
  is drawn as `height()`, `heightNode()` and a click answer it. Beyond, three samples in four sink onto the
  triangles of the rest, until at `fineWithin` they are gone: what stands there is off by 3 cm in the middle and
  35 at most on the hills above, by up to 3 units on sharp ridges and 4 on terraces of 6.
- **Many walkers and steep slopes.** `height()` and `normal()` for 200 walkers take 0.04 ms a frame. Too steep to
  climb is one comparison before a step is taken:

  ```ts
  const STEEPEST = Math.cos((40 * Math.PI) / 180);
  if (terrain.normal(x + dx, z + dz, normal).y < STEEPEST && heightAt(x + dx, z + dz) > heightAt(x, z)) return; // no way up
  ```

- **Water** takes the ground as a node, `(xz) => terrain.heightNode(xz)`. Where the coarsest level is not worked
  out yet, at the start and for a moment after a jump, that node answers what lay there before: whatever reads it
  fades by `terrain.heldNode(xz)`, which is 0 there. `terrain.onTile` tells which tiles lie low enough to be
  flooded: it is called with a `Box3` around the ground of each tile as it arrives, for the tiles held already as
  it is set, and with the same box as a tile goes.
- **A flight** follows the camera or a point ahead of it. High above, the mesh drops to every fourth sample by
  itself, since distance is measured through the air.
- **Several cameras and players.** One mesh drawn by two cameras takes `ground.update(camera)` before each draw.
  Two scenes over one land take a `TerrainMesh` each, with a material each. Two players far apart take a `Terrain`
  each, both on one budget. A terrain lives on the one renderer that is handed to its `update()`.

### The options of a terrain and what is refused

| `new Terrain({…})` | what it is | default | when to touch it |
| --- | --- | --- | --- |
| `heightAt` | `(x, z) => height`, from −32 768 to 32 768 | — | always |
| `levels` | windows of ground, from fine to coarse | one: `{tileSize: 80, view: 1120, texels: 64}` | a horizon farther than 560 units, a world of another scale |
| `levels[i].tileSize` | the side of a tile; a whole multiple of the finer level's | — | smaller for less work in one piece |
| `levels[i].view` | the side of the square of ground around the viewer | — | twice as far as the level should reach |
| `levels[i].texels` | cells along a tile, a multiple of 4; the samples lie `tileSize / texels` apart | — | finer for terraces and craters, coarser for dunes |
| `layers` | by name, `{fill(x, z, height, out), texels?}`: up to four values from 0 to 1 in `out`, on every level | none | paths, moisture, snow, zones |
| `layers[name].texels` | cells of the layer along a tile | those of the level | fewer for broad patches, more for narrow bands |
| `budget` | the `PlantingBudget` shared with the fields | one of its own, 3 ms, as `terrain.budget` | as soon as the scene plants as well |

| `new TerrainMesh(terrain, material, {…})` | what it is | default | when to touch it |
| --- | --- | --- | --- |
| `material` | any node material without a `positionNode`; its `normalNode` is set where it has none | — | — |
| `fineWithin` | how far, in cells of its level, a tile is drawn with every sample; beyond it every fourth, and over the last two fifths of the way the others sink onto what is left | 160, which is 200 units at cells of 1.25 | more for jagged silhouettes, less for a phone |

| member | answers |
| --- | --- |
| `terrain.follow(x, z)`, `terrain.update(renderer)` | nothing: once per frame, `budget.update()` between the two |
| `terrain.height(x, z)`, `terrain.normal(x, z, target)` | the ground as it is drawn; from `heightAt` where no level holds the place |
| `terrain.heightNode(xz)`, `terrain.normalNode(xz)`, `terrain.layerNode(name, xz)` | the same in the shader, vertex and fragment stage; beyond the ground it goes on as high as it ends, and on land not worked out yet it is not to be used, see `heldNode()` |
| `terrain.heldNode(xz)` | 1 on the ground, falling to 0 over the outer half tile of the coarsest level |
| `terrain.settled` | `true` once everything asked for is worked out, uploaded and grown |
| `terrain.onTile` | set it at any time: `(box, arrived) => …` for every tile held, and from then on for every tile that comes and goes |
| `ground.update(camera)` | nothing: once per frame, after `terrain.update()` |

Several levels fit into each other: from one to the next the tiles are a whole multiple, the view grows and so
does the distance between two samples. For a world in other units, scale `tileSize` and `view` alike.

| call | refused | error |
| --- | --- | --- |
| `new Terrain()` | a `heightAt` or a `fill` that is no function, `levels` that are no list of one or more, a `budget` that is no `PlantingBudget` | `TypeError` |
| `new Terrain()` | a `tileSize` or `view` that is no finite number above 0, `texels` that are no multiple of 4, levels that do not fit into each other, a level or a layer whose texture would be wider than 8192 texels, with the numbers that make it so | `RangeError` |
| `budget.update()` | a `heightAt` that answers no finite number or one beyond ±32 768, a `fill` that writes `NaN`; the tile stays out, the others go on | `RangeError` |
| `terrain.onTile = …` | what is no function and not `undefined` | `TypeError` |
| `follow()`, `height()`, `normal()` | an `x` or a `z` that is not finite | `RangeError` |
| `terrain.update()`, `ground.update()` | what is no renderer, what is no camera | `TypeError` |
| the calls that answer a node | an `xz` that is no TSL node, a layer there is not, with the names that are | `TypeError`, `Error` |
| `new TerrainMesh()` | a material that is no node material, options that are no object | `TypeError` |
| `new TerrainMesh()` | a disposed terrain, a material with a `positionNode` | `Error` |

Not to be had from a function with one height for a place: caves, overhangs, bridges. They are meshes that
stand on the ground. Digging a hole while the game runs is not either; a land that changes is a new `Terrain`.

### What a terrain costs, and who releases what

Measured with the two levels and the layer above, on noise of eleven octaves, on a desktop with a GeForce RTX
4070 Ti, WebGPU and WebGL 2 alike:

- **The start**, 1.1 million heights and 1.6 million values of the layer at 3 ms a frame: the coarse land within
  half a second, all of it after 1.3, the last tile grown after 2.3.
- **A ride** of 12 seconds at 30 and at 120 units a second: `budget.update()` never above 3.2 ms, `follow()`,
  `terrain.update()` and `ground.update()` each below 1 ms in their worst frame and at 0.1 ms or less in most, no
  frame dropped. A frame runs over its budget by one row of a tile at most. Once the last tile has grown, a still
  frame uploads and allocates nothing.
- **Pacing to and fro** costs nothing: the windows move once the point of `follow()` is a quarter of a finest tile
  away from their middle.
- **The draw**: about 100 draw calls and 170 000 triangles from eye level, below 0.1 ms of the GPU at 1280 × 720
  with a `MeshStandardNodeMaterial`, a tenth of that for the vertices that sink towards `fineWithin`.
- **Memory**: 8 bytes a texel for the heights and 4 for a layer, `(view / tileSize + 1) · (texels + 3)` texels a
  side: 8 MB for the heights of the fine level and 4 for the layer, 0.5 and 2 MB for the coarse one, and half as
  much as the heights again on the CPU.
- **Accuracy**: `height()` and `heightNode()` agree to 2 cm for heights up to ±2000 where the finest level holds
  the place.

`terrain.dispose()` releases the textures and leaves the budget; `ground.dispose()` takes the mesh out of the
scene, releases its geometries and gives the material its nodes back. Dispose the ground first. The material,
the budget and your functions stay yours.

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

## Tracks in the ground: `GroundTracks`

Footsteps, wheels and landings mark the ground: grass bends out of the way and lies down where something
trod, prints stay in snow, ash or wet sand and fade. `GroundTracks` draws all of it from straight above into
one map around the viewer. The ground reads it with `at(xz)`, sprites and models take `bendByTracks(tracks)`,
and thousands of prints cost one draw call per kind. Nothing is drawn in a frame in which nothing changes.

![Left, a print of a boot and the three things it does: the depth inside its radius, the crush a little beyond
it, the push up to three radii away. Middle, a press, which stands there now and lasts until it is freed. Right,
a tyre: each print drawn out behind its place by the way travelled, so that they join into one
line](images/open-world/ground-tracks.svg)

Two words carry the whole of it. A **print** is left behind and fades: a boot, a tyre, an impact. A **press**
is what stands there now: a leg, a wheel, the wave of a blast. Both do up to three things to the ground, and
you choose which:

- **push** — what grows around leans away from it, up to three radii out;
- **crush** — what grows under it lies flat;
- **depth** — it leaves a print in the ground itself. Prints only.

### A walker who leaves prints and parts the grass

Snow with grass in it, and somebody walking in a circle. The boots leave prints, the legs part the grass
where they are now, and the lane behind stays for a while:

```ts check
import {
  AxisBillboardPlacement,
  bendByTracks,
  defineSprite,
  gridBase,
  GroundTracks,
  InstancePosition,
  QuadSize,
  SpriteField,
  TextureColor,
  TextureFactory,
  wave,
} from '@spearwolf/twopoint5d';
import {color, max, mix, positionWorld, smoothstep, vec2} from 'three/tsl';
import {
  Color,
  Mesh,
  MeshBasicNodeMaterial,
  type Node,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  WebGPURenderer,
} from 'three/webgpu';

const renderer = new WebGPURenderer({canvas: document.querySelector('canvas')!, antialias: true});
await renderer.init();
const scene = new Scene();
scene.background = new Color('#b9c6d4');
const camera = new PerspectiveCamera(50, 16 / 9, 0.1, 500);

// the outline of a boot, from −1 to 1 across and ahead: a sole and a heel behind it
const boot = (p: Node<'vec2'>) => {
  const sole = p.sub(vec2(0, 0.35)).mul(vec2(1.1, 0.72)).length();
  const heel = p.sub(vec2(0, -0.6)).mul(vec2(1.1, 1)).length();
  return max(smoothstep(0.36, 0.42, sole).oneMinus(), smoothstep(0.27, 0.32, heel).oneMinus());
};

const tracks = new GroundTracks({
  size: 60, // the tracks within 30 units of the walker are seen
  prints: {
    boot: {life: 90, radius: 0.2, depth: 1, shape: boot},
    lane: {life: 40, radius: 0.4, push: 0.5, crush: 0.9}, // no depth: it lays down the grass alone
  },
});

// the ground reads the depth of the prints
const snow = new MeshBasicNodeMaterial();
snow.colorNode = mix(color('#dfe6ee'), color('#7f93ac'), tracks.at(positionWorld.xz).w);
scene.add(new Mesh(new PlaneGeometry(400, 400).rotateX(-Math.PI / 2), snow));

// the grass gives way: one feature in its kind. Rows in the base let a tuft bend in the wave
const Grass = defineSprite({
  base: gridBase({columns: 1, rows: 4}),
  features: [
    InstancePosition,
    AxisBillboardPlacement,
    QuadSize,
    TextureColor,
    bendByTracks(tracks),
    wave({weight: 'height'}),
  ],
});
const factory = new TextureFactory(renderer, ['linear', 'mipmaps', 'srgb']);
const grass = new SpriteField(Grass, {
  chunkSize: 20,
  extent: 1.5,
  baseArgs: [0.5, 0.5, 0, 0.5],
  textures: {colorMap: await factory.loadAsync('/assets/tuft.png')},
  alphaTest: 0.5,
});
grass.setUniform('waveAmplitude', 0.12);
grass.setUniform('waveFrequency', 0.1);
grass.plant(
  Array.from({length: 12_000}, () => ({x: Math.random() * 24, y: 0, z: (Math.random() - 0.5) * 24})),
  (tuft) => tuft.setSize(0.5, 0.6 + Math.random() * 0.4),
);
scene.add(grass);

const legs = tracks.press({radius: 0.3, push: 0.8, crush: 0.4});
const RING = 8; // the radius of the round the walker makes
const STRIDE = 0.7; // from one foot to the next
let way = 0;
let steps = 0;
let then = performance.now();

renderer.setAnimationLoop((now) => {
  const seconds = Math.min((now - then) / 1000, 0.1);
  then = now;
  way += 1.6 * seconds;

  const angle = way / RING;
  const [x, z] = [Math.cos(angle) * RING, Math.sin(angle) * RING];
  // the way the walker faces: atan2(dx, dz) of the step, as rotation.y of a figure that looks along +z
  const yaw = Math.atan2(-Math.sin(angle), Math.cos(angle));
  legs.x = x;
  legs.z = z;

  if (way >= (steps + 1) * STRIDE) {
    steps++;
    const left = steps % 2 === 0;
    const side = left ? 0.14 : -0.14;
    // to the left of a figure of this yaw lies (cos yaw, −sin yaw)
    tracks.leave('boot', {x: x + Math.cos(yaw) * side, z: z - Math.sin(yaw) * side, yaw, mirrored: left});
    tracks.leave('lane', {x, z, yaw, length: STRIDE}); // drawn out over the step just made: a lane, not a row of dots
  }

  camera.position.set(x - 4, 7, z + 4);
  camera.lookAt(x, 0, z);
  grass.setUniform('time', now / 1000);
  grass.update();
  tracks.follow(x, z); // the map travels with the walker, the tracks lie still
  tracks.update(seconds, renderer); // before the scene is drawn
  renderer.render(scene, camera);
});
```

- **When a foot lands, only you know.** The animation of the figure says it; the tracks take the place.
- **A kind per job.** All prints of a kind live equally long and share one ring: the boots of a crowd in a kind
  of their own never push the hero's out. What should fade sooner than something else is a kind of its own as
  well, as the lane is here.
- **A foot in the air** takes `push` and `crush` of 0 for as long, or is freed with `freePress()`.
- **On hills** nothing changes: the tracks work on world x and z alone.

### Tyre marks: one line at any speed

A wheel leaves a line and not dots. Print by print, that takes one every half radius: a tyre of 0.12 at 40 units
a second would leave 670 a second. `length` draws a print out behind its place instead, by the way travelled
since the last one. Prints left like that join into one even track — no gap, no bead at the joints, neither in the
depth nor in the grass beside it — and one every half unit is enough, or one a frame where a frame goes farther:

```ts check
import {GroundTracks} from '@spearwolf/twopoint5d';

const tracks = new GroundTracks({
  size: 80,
  prints: {
    // 40 seconds · 40 units a second / 0.5 units a print · 2 wheels
    tyre: {life: 40, capacity: 6400, radius: 0.12, depth: 0.9, crush: 1, push: 0.3},
  },
});

/** The place of a wheel at its last print. */
interface Wheel {
  x: number;
  z: number;
}

/** Call it per wheel and frame; `slip` from 0, rolling, to 1, sliding. */
export function roll(last: Wheel, x: number, z: number, slip: number, onGround: boolean): void {
  const dx = x - last.x;
  const dz = z - last.z;
  const way = Math.hypot(dx, dz);
  // a slow wheel waits until it has a way to draw: at a standstill it leaves nothing
  if (onGround && way < 0.5) return;
  if (onGround) {
    // the way it moved, not the way it points: in a drift the two differ
    tracks.leave('tyre', {x, z, yaw: Math.atan2(dx, dz), length: way, strength: 0.35 + 0.65 * slip});
  }
  last.x = x;
  last.z = z;
}
```

- **In the air** the wheel leaves nothing, and `last` goes along, so no line is drawn over the jump. Do the same
  after a respawn.
- **`length` is the way since the last print**, no more and no less. The two halves over a joint add up to one, so
  a chain is even, and a drawn-out print by itself is softer than a round one at both ends.
- **How much room.** The least way of a print bounds their number at any frame rate: `capacity` is `life` times the top
  speed, over that way, times the wheels. When it runs out, the tail of the track is cut off before it has faded.
- **A skid on asphalt** is a kind with `depth` alone, read as dark rubber: `mix(asphalt, rubber, tracks.at(xz).w)`.

### A landing, a horde and what the ground is made of

**The shock ring of a landing.** A press that grows and lets go within half a second blows everything outwards; a
print stays:

```ts check
import type {GroundTracks} from '@spearwolf/twopoint5d';

declare const tracks: GroundTracks<'crater'>;

export function land(x: number, z: number): (seconds: number) => boolean {
  tracks.leave('crater', {x, z});
  const wave = tracks.press({x, z, radius: 0.5, push: 1.5, crush: 0});
  let t = 0;
  // call it every frame until it answers false
  return (seconds) => {
    t += seconds / 0.5;
    if (t >= 1) {
      tracks.freePress(wave);
      return false;
    }
    wave.radius = 0.5 + 2.5 * t;
    wave.push = 1.5 * (1 - t);
    return true;
  };
}
```

**A horde.** Two hundred walkers at two steps a second for 40 seconds are 16 000 prints, which is one draw call. Leave
prints only for the walkers near the viewer, and give each its own look with `scale`, `strength` and `yaw`:

```ts check
import {GroundTracks} from '@spearwolf/twopoint5d';

declare const horde: readonly {x: number; z: number; yaw: number; limp: number; footLanded: boolean}[];
declare const viewer: {x: number; z: number};

const tracks = new GroundTracks({
  size: 80,
  prints: {shuffle: {life: 40, capacity: 16_384, radius: 0.18, depth: 0.8}},
});

for (const {x, z, yaw, limp, footLanded} of horde) {
  if (!footLanded || Math.hypot(x - viewer.x, z - viewer.z) > 50) continue;
  // a foot dragged along leaves a stroke
  tracks.leave('shuffle', {x, z, yaw, length: limp * 0.4, strength: 0.6 + 0.4 * Math.random()});
}
```

**Snow, ash, wet sand.** The depth is a number from 0 to 1, and what it looks like is up to the material of the
ground. Two more reads give a print a lit rim, which makes it look sunk in:

```ts check
import type {GroundTracks} from '@spearwolf/twopoint5d';
import {color, mix, positionWorld, vec2} from 'three/tsl';
import {MeshBasicNodeMaterial} from 'three/webgpu';

declare const tracks: GroundTracks;

const xz = positionWorld.xz;
const toSun = vec2(0.03, 0.03); // a texel or two, towards the light
const slope = tracks.at(xz.add(toSun)).w.sub(tracks.at(xz.sub(toSun)).w);

const ash = new MeshBasicNodeMaterial();
ash.colorNode = mix(color('#8c8680'), color('#3a3532'), tracks.at(xz).w).add(slope.mul(0.25));
```

Snow takes a pale blue for the depth and a `life` of minutes; wet sand a darker, shinier colour and a `life` of
eight seconds, in which the water fills the print; ash something between the two. The same `at()` feeds a
`roughnessNode` as well as a colour.

### What gives way: `bendByTracks()`

`bendByTracks(tracks)` is a feature for a sprite kind and a mesh kind: grass, reeds, bushes, litter, cables. It
reads the tracks at the foot of each instance and lays every vertex over by its height above that foot: aside by the
push, down by the crush, and never farther from the foot than it was, so nothing is stretched.

- **Before the wind.** The stage runs before `wave()` and `bendByWind()`, wherever you list it. Give either the weight
  `'height'`: it finds trodden grass low and hardly sways it. The weight `'top'` goes by the picture; `wave()` then sways
  trodden grass all the same, and `bendByWind()` refuses it. In the gusts of a [`Wind`](#gusts-that-run-over-the-land-wind)
  the kind takes `bendByTracks(tracks), bendByWind(wind, {weight: 'height'})`, and `windHeight` the height of the grass.
- **How stiff.** The uniform `tracksStrength` starts at 1. A bush takes 0.3, and 0 lets everything pass:
  `bushes.setUniform('tracksStrength', 0.3)`.
- **The mesh** may be moved, turned about its up axis and scaled evenly; the push stays one of the world.
- **One bend per kind.** A second `bendByTracks()` in the same kind is refused. With two `GroundTracks`, one for boots and
  one for lanes, the grass takes the one with the lanes; the ground may read both.
- **A shader of your own** reads the same map: `tracks.at(xz)` works in the vertex and the fragment stage. A node read
  more than once goes into a `toVar()`.

### The options of ground tracks and what is refused

`new GroundTracks({size, mapSize, prints})`:

| option | | default | when to touch it |
| --- | --- | --- | --- |
| `size` | the side of the square around the viewer whose tracks are seen, in units; required | — | as far as a print is still seen; beyond, the outer 3 % fade out |
| `mapSize` | the texels along each side, a power of two from 256 to 8192 | 2048 | a print wants six texels across: `size / mapSize` at most a third of its radius |
| `prints` | the kinds of prints by name | none | leave it out for presses alone |

A kind of `prints`:

| option | | default | when to touch it |
| --- | --- | --- | --- |
| `life` | the seconds a print lasts: whole for 35 % of them, fading over the rest; required | — | 8 for wet sand, minutes for snow |
| `capacity` | the prints there are at a time; the oldest makes room | 512 | `life` times the prints a second |
| `radius` | half the width, in units | 0.25 | the size of the thing |
| `push` | how far what grows around leans away, 0 or more; seen up to 1 | 0 | for a lane through grass |
| `crush` | how flat it treads what grows there, 0 to 1 | 1 | 0 for a gust that only parts it |
| `depth` | how deep it goes into the ground, 0 to 1 | 0 | for anything the ground is to show |
| `shape` | the outline of the depth, in TSL: `(p) => node`, `p` from −1 to 1, `p.y` ahead and `p.x` to the left; may read a texture | a soft disc | for a boot, a hoof, a tread |

`leave(kind, {x, z, …})`:

| option | | default |
| --- | --- | --- |
| `x`, `z` | the place, in units of the world; required | — |
| `yaw` | the way it points, as `rotation.y` of a figure that looks along +z: `Math.atan2(dx, dz)` | 0 |
| `length` | how far it is drawn out behind its place: the way since the last print | 0 |
| `scale` | times the radius of the kind | 1 |
| `strength` | times its push, crush and depth, 0 to 1 | 1 |
| `mirrored` | the shape flipped left to right, for the other foot | `false` |

`press({x, z, radius, push, crush})` answers a handle with these five values, by default 0, 0, 0.25, 0 and 1, to be
written at any time, and `alive`, `false` once `freePress(press)` took it off the ground. There is no limit to the
number of presses.

| call | |
| --- | --- |
| `follow(x, z)` | moves the map, in steps of a texel |
| `update(seconds, renderer)` | ages the prints and draws the map if something changed; once per frame, before the scene |
| `at(xz)` | the node of the four channels: `xy` the push, at most 1 long, `z` the crush and `w` the depth, 0 to 1 |
| `clear()` | takes every print away; presses stay |
| `dispose()`, `isDisposed` | see below |

What is refused, with a message that names the call:

- `new GroundTracks()`: options, `prints` or a kind that are no object and a `shape` that is no function, with a
  `TypeError`; every number outside what the tables say, with a `RangeError`. Nothing is built then.
- `leave()`: a kind the tracks were not built with, with an `Error` that lists those there are; a place that is not
  finite and every other number outside the table, with a `RangeError`.
- `press()` and a write to its handle: a value it cannot use, with a `RangeError`; a write once the press is freed, with
  an `Error`. The press keeps what it held.
- `follow()`, `update()` and `at()`: a place or seconds that are no such number, a renderer that is no
  `WebGPURenderer`, an `xz` that is no TSL node.

Two things that are no error: a full ring, which gives up its oldest print, and a print outside the map, which is seen
once the map gets there.

### What the tracks cost, and who releases what

- **When it draws.** On a print left, a press put down, freed or written to another value, a step of `follow()` onto
  another texel, and in 64 steps over the fade of a print: every 0.4 seconds for a `life` of 40. A print at full
  strength asks for nothing, and a still frame draws nothing.
- **What a draw costs.** One draw call per kind with a print that shows, and one for the presses. On a GeForce RTX 4070
  Ti under WebGPU, processor and GPU together: 0.07 ms for an empty map of 2048 × 2048, 0.11 ms with 5000 prints that
  push in it, 0.35 ms for the same prints at 4096 × 4096. The size of the map counts, the number of prints hardly
  does.
- **A print is written once.** Its age is worked out on the GPU, so leaving one uploads 32 bytes, and nothing is read back.
- **Memory.** 8 bytes a texel: 8 MB at 1024, 32 MB at 2048, 128 MB at 4096. For sharp prints right at the viewer *and*
  a lane seen far off, two `GroundTracks` of 1024 — one with `size: 20` for the boots, one with `size: 160` for the
  lanes — take half the memory of one at 2048. The ground reads both, the grass bends by the second.
- **Split screen** takes one `GroundTracks`: before the scene of each view call `follow()` with its viewer and
  `update(0, renderer)`, and hand the seconds of the frame to one of the two updates only.
- **`dispose()`** releases the map, its geometries and materials and frees every press; the renderer stays yours. Dispose
  the materials that read `at()` and the kinds with `bendByTracks()` along with it. Afterwards `leave()`,
  `follow()`, `update()`, `clear()` and `freePress()` do nothing, and `at()`, `press()` and `bendByTracks()` throw.

### What ground tracks do not do

- **They do not move the ground.** A print darkens and lights it; a trench would want a mesh far finer than a terrain is.
- **They do not last.** What has to stay belongs into the texture of the ground, or is a decal.
- **They know one floor.** A bridge and the path under it share their tracks; two `GroundTracks` keep them apart.
- **They do not find the feet.** You say when one lands, and where.

<!-- section: grass-field -->
