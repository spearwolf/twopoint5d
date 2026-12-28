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

<!-- toc: wind -->

<!-- toc: water -->

<!-- toc: shadows -->

<!-- toc: object-squares -->

<!-- toc: ground-tracks -->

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
- **The land arrives.** In the first second it grows out of nothing, near first. A page that would rather show
  it whole raises the budget behind its loading screen until `settled`:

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

- **Coarse first, then fine.** The far level is worked out before the near one, within a fifth of a second for
  this land; what is not finished yet shows as the coarse land, never as a hole.
- **A layer lies on every level**, so one material paints the ground at your feet and the hills on the horizon.
  Its values run from 0 to 1 and are mixed between its cells: store a distance and draw the edge in the shader
  with `smoothstep()`, as the road does, and the edge stays sharp. What is narrower than a cell of the far level
  breaks up into beads there; give the layer more `texels`, or work a road out in the shader.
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
  a cell rounds off: sink a tree in by a few centimetres. Beyond `fineWithin` the mesh leaves samples out, and
  what stands there may hover or sink a little more, too far off to tell.
- **Water** takes the ground as a node, `(xz) => terrain.heightNode(xz)`. `terrain.onTile` tells which tiles lie
  low enough to be flooded: it is called with a `Box3` around the ground of each tile as it arrives, and with the
  same box as it goes.
- **A flight** follows the camera or a point ahead of it. High above, the mesh drops to every fourth sample by
  itself, since distance is measured through the air.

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
| `fineWithin` | how far, in cells of its level, a tile is drawn with every sample; beyond it every fourth | 160, which is 200 units at cells of 1.25 | more for jagged silhouettes, less for a phone |

| member | answers |
| --- | --- |
| `terrain.follow(x, z)`, `terrain.update(renderer)` | nothing: once per frame, `budget.update()` between the two |
| `terrain.height(x, z)`, `terrain.normal(x, z, target)` | the ground as it is drawn; from `heightAt` where no level holds the place |
| `terrain.heightNode(xz)`, `terrain.normalNode(xz)`, `terrain.layerNode(name, xz)` | the same in the shader, vertex and fragment stage; beyond the ground it goes on as high as it ends |
| `terrain.heldNode(xz)` | 1 on the ground, falling to 0 over the outer half tile of the coarsest level |
| `terrain.settled` | `true` once everything asked for is worked out and uploaded |
| `terrain.onTile` | set it before the first `update()`: `(box, arrived) => …` for every tile that comes and goes |
| `ground.update(camera)` | nothing: once per frame, after `terrain.update()` |

Several levels fit into each other: from one to the next the tiles are a whole multiple, the view grows and so
does the distance between two samples. For a world in other units, scale `tileSize` and `view` alike.

| call | refused | error |
| --- | --- | --- |
| `new Terrain()` | a `heightAt` or a `fill` that is no function, `levels` that are no list of one or more, a `budget` that is no `PlantingBudget` | `TypeError` |
| `new Terrain()` | a `tileSize` or `view` that is no finite number above 0, `texels` that are no multiple of 4, levels that do not fit into each other, a level or a layer whose texture would be wider than 8192 texels, with the numbers that make it so | `RangeError` |
| `budget.update()` | a `heightAt` that answers no finite number or one beyond ±32 768, a `fill` that writes `NaN`; the tile stays out, the others go on | `RangeError` |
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

- **The start**, 1.1 million heights at 3 ms a frame: the coarse land after 0.2 seconds, all of it after one.
- **A ride** of 12 seconds at 30 and at 120 units a second: `budget.update()` never above 3.1 ms, `follow()`,
  `terrain.update()` and `ground.update()` each below 1.5 ms in their worst frame and below 0.1 ms in most, no
  frame dropped. A frame runs over its budget by one row of a tile at most. A still frame uploads and allocates
  nothing.
- **The draw**: about 100 draw calls and 170 000 triangles from eye level, 0.6 ms of the GPU at 1280 × 720 with
  a `MeshStandardNodeMaterial`.
- **Memory**: 8 bytes a texel for the heights and 4 for a layer, `(view / tileSize + 1) · (texels + 3)` texels a
  side: 8 MB for the fine level, 0.5 MB for the coarse one, half as much again on the CPU.
- **Accuracy**: `height()` and `heightNode()` agree to 2 cm for heights up to ±2000 where the finest level holds
  the place.

`terrain.dispose()` releases the textures and leaves the budget; `ground.dispose()` takes the mesh out of the
scene, releases its geometries and gives the material its nodes back. Dispose the ground first. The material,
the budget and your functions stay yours.

<!-- section: wind -->

<!-- section: water -->

<!-- section: shadows -->

<!-- section: object-squares -->

<!-- section: ground-tracks -->

<!-- section: grass-field -->
