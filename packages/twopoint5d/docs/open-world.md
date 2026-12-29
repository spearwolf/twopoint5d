# Open worlds: land, water, shadows, wind, tracks and grass

An open world is a ground without an edge and everything that makes it one: hills, houses and walls that come
and go, water, shadows that follow the slope, wind, tracks, grass. Each of these is a block of its own. None asks
for another, each meets the others through a plain function or a node, and all of them work on level ground as
well — for a racer, a brawler on a roof, a strategy map or a walk through a valley alike.

This guide starts with the choice of blocks, shows how they meet in one frame and on one page, and then takes them
one at a time: what a block takes off your hands, a recipe that runs, variations for other scenes, its options, what it
refuses and what it costs.

## Which block for what

| you need | block | read |
| --- | --- | --- |
| a ground with hills and no end, one height for the shader and for your code | `Terrain`, `TerrainMesh` | [A ground with hills](#a-ground-with-hills-terrain-and-terrainmesh) |
| trees, rocks, bushes, lanterns by the hundred of a kind, square by square around the camera | `Scatter`, `FieldSquares` with an `ImpostorField` or a `SpriteField` | [Endless fields](sprites.md#endless-fields-fieldsquares), [natural scattering](sprites.md#natural-scattering-scatter), [your own models](sprites.md#fields-of-your-own-models-impostorfield), [your own pictures](sprites.md#fields-standing-sprites-in-chunks-spritefield) |
| houses, city blocks, wrecks, colliders, triggers and sounds in ones and twos, gone again behind you | `ObjectSquares` | [Things in an endless world](#things-in-an-endless-world-objectsquares) |
| the squares of all these around whoever moves | `SquareWindow` | [The squares around whoever moves](#the-squares-around-whoever-moves-squarewindow) |
| a lake, a sea, a harbour, a wet or a flooded street that mirrors its lights | `Water` | [Water](#water-water) |
| the shadows of all that on the ground, on hills and on roofs, under a high or a low sun | `GroundShadowMap` | [Shadows that follow the slope](#shadows-that-follow-the-slope) |
| gusts that bend grass, trees and washing, and push dust, a cape or a glider | `Wind`, `bendByWind()` | [Gusts that run over the land](#gusts-that-run-over-the-land-wind) |
| footprints, tyre marks, the shock ring of a landing, plants that give way | `GroundTracks`, `bendByTracks()` | [Tracks in the ground](#tracks-in-the-ground-groundtracks) |
| a meadow, a dead lawn, wheat or glowing blades around the camera | `GrassField` | [A meadow of single blades](#a-meadow-of-single-blades-grassfield) |

Four games that share nothing, and what each of them takes:

| scene | blocks |
| --- | --- |
| a street racer in a city at night, in the rain | `ObjectSquares` for [the blocks and their lamps](#the-blocks-of-a-neon-city-and-their-lamps); `Water` for [the wet street](#a-flooded-street-that-mirrors-its-neon) with a `stir()` where a drop falls; `GroundTracks` for [the skids](#tyre-marks-one-line-at-any-speed); a `ParticleEmitter` for the [rain and the spray](sprites.md#particles) |
| a walk through ruins | `Terrain`; `ObjectSquares` for [wrecks and what blocks the way](#a-road-of-wrecks-without-an-end); `FieldSquares` for dead trees; `GrassField` for [lawns nobody mows](#withered-ripe-glowing-grass-for-other-worlds); `GroundShadowMap` under [a low sun](#a-wasteland-under-a-low-sun); `GroundTracks` for [the prints of a horde](#a-landing-a-horde-and-what-the-ground-is-made-of) |
| a glider over farmed hills | `Terrain` with [terraces](#terraces-blocks-and-ledges) and [two or three levels](#out-to-the-horizon-painted-by-place); `Wind`, whose [`gustAt()` pushes the wing](#dust-smoke-and-a-cape-the-gust-on-the-page); `Water` in the valleys; `FieldSquares` for trees and solar masts |
| a brawl on a windy roof | `Wind` with [a `size` for a small stage](#strength-speed-and-size-for-your-scene), washing and banners by `bendByWind()`; `GroundShadowMap` with `heightAt: () => 30`; `Water` for the puddles; `GrassField` with an `area` for [the roof garden](#a-roof-garden-and-a-plain-that-glows). No `Terrain`, no squares |

## What all blocks have in common

- **The ground is x and z, up is y**, in units of your scene; most defaults suit one unit to the metre, and each chapter
  says which options carry another scale. `xz` is a place of the world, two numbers in your code and a TSL node, such as
  `positionWorld.xz`, in a shader.
- **One height function**, `(x, z) => height`, goes to everything that has to know the land: `Terrain`, `Scatter`,
  `GroundShadowMap`, your own code. What stands is planted by it; what moves asks `terrain.height()`, the ground as it is
  drawn.
- **One word for the ground**: `ground` of the water and the grass takes the `Terrain` as it is, a number for level ground,
  or an object of yours with `heightNode(xz)` — and `height(x, z)`, for the grass. What reads the land in your code alone
  takes the function itself, as `heightAt`.
- **One sun**: a `Vector3` towards it, handed to the `setSun()` of the shadows, the water and the grass, and to the light
  of the scene.
- **One `PlantingBudget`**, 3 ms of a frame by default, for everything worked out around a moving viewer: land, plants,
  things, work of your own.
- **The renderer** is the `WebGPURenderer` of three.js after its `init()`, on WebGPU or on WebGL 2.
- **What a block cannot use, it refuses** with an error that names the call; what it was handed stays yours.
- **`isDisposed`** tells whether `dispose()` has run. Afterwards a call with nothing left to do does nothing, one that would
  build a node throws, and what a block cannot use it still refuses.
- **`dispose()`** goes from the readers to what they read: ground and grass, then water, fields and things, then tracks,
  shadows and wind, the terrain last.

## One frame, in order

Every block has one call per frame, and some read what another has just written. In this order each of them draws the
frame it is called in; a block called before what it reads lags one frame behind it. Leave out the lines of the blocks
you do not have.

| | call | why there |
| --- | --- | --- |
| 1 | your own moves: x and z of whoever moves; `wind.strength`, `wind.update(seconds)` | everything below asks where the player is and how it blows |
| 2 | `terrain.follow(x, z)`; `follow(x, z)` of each `SquareWindow` | they say which land, plants and things are wanted |
| 3 | `budget.update(seconds)` | works on them, for its milliseconds |
| 4 | `terrain.update(renderer)` | hands the new land to the shader and to `terrain.height()` |
| 5 | heights by `terrain.height()`, then the camera | both stand on the land as it is drawn |
| 6 | `water.setWind()`, `water.stir()`, `water.update(camera, seconds)`, then `water.height()` for what floats | after the camera, which tells what of the water is in sight |
| 7 | prints and presses, `tracks.follow(x, z)`, `tracks.update(seconds, renderer)` | after whoever treads has moved |
| 8 | `update()` of the fields and meshes: `ImpostorField`, `SpriteField`, `FeatureMeshes` | after the camera, which picks the near models |
| 9 | `shadows.update(camera, renderer)` | after the wind and the fields: it draws what has moved |
| 10 | `ground.update(camera)`, `grass.update(camera)` | lay tiles and blades out for this camera |
| 11 | `renderer.render(scene, camera)` | |

A second view repeats steps 6 to 10 with its own camera and no seconds, right before it is drawn.

## A whole page

A walker in rolling country with a lake, trees, a few buildings, shadows, wind, tracks and grass, all of it without an
end. Cones, boxes and a capsule stand in for your models; exchange `heightAt`, the colours and the models, and it is
another world:

```ts check
import {on} from '@spearwolf/eventize';
import {
  bakeImpostor, bendByWind, Display, FieldSquares, GrassField, GroundShadowMap, GroundTracks, ImpostorField, lightOf,
  ObjectSquares, OnStageUpdateFrame, PlantingBudget, Scatter, SquareWindow, Stage2D, StageRenderer, Terrain, TerrainMesh, Water, Wind,
} from '@spearwolf/twopoint5d';
import {color, mix, positionWorld, smoothstep, vec3} from 'three/tsl';
import {
  BoxGeometry, CapsuleGeometry, Color, ConeGeometry, DirectionalLight, Fog, HemisphereLight, Mesh, MeshBasicNodeMaterial,
  MeshStandardMaterial, type Node, PerspectiveCamera, Scene, Vector3,
} from 'three/webgpu';

const scene = new Scene();
scene.background = new Color('#b8c8d0');
scene.fog = new Fog('#b8c8d0', 150, 1400);
const camera = new PerspectiveCamera(55, 1, 0.1, 2000);

// <canvas resize-to="window">: the display sees to its size and its frames
const display = new Display(document.querySelector('canvas')!, {antialias: true});
// the stage draws with this very camera, the one every block is handed below: no projection, which would draw with a copy
const stage = new Stage2D(undefined, scene);
stage.camera = camera;
display.onResize(({width, height}) => {
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
});
new StageRenderer(display).add(stage);
await display.start();
const renderer = display.renderer!;

// ── what the blocks share: one land, one sun, one wind, one budget ──
const heightAt = (x: number, z: number) => 14 * Math.sin(x / 90) * Math.cos(z / 70) + 3 * Math.sin(x / 31 + z / 23);
const LEVEL = -6; // of the water
const towardsSun = new Vector3(0.6, 0.5, 0.7);
const wind = new Wind({direction: [0.8, 0.6], strength: 0.4});
const budget = new PlantingBudget(3); // the milliseconds a frame spends on new land, plants and things
const sun = new DirectionalLight('#fff0d0', 3);
sun.position.copy(towardsSun);
const sky = new HemisphereLight('#cfe0f0', '#5b5a48', 1.2);
scene.add(sun, sky);

// ── the land, what is drawn onto it from above, and what covers it ──
const terrain = new Terrain({
  heightAt,
  budget,
  levels: [
    {tileSize: 80, view: 1120, texels: 64}, // fine around the walker
    {tileSize: 320, view: 3200, texels: 20}, // coarse, out to the haze
  ],
});
const shadows = new GroundShadowMap({nearHalf: 24, middleHalf: 160, farHalf: 720, endless: true, heightAt});
shadows.setSun(towardsSun);
const sunlit = (at: Node<'vec3'>) => shadows.shadeAtPoint(at).oneMinus();
const tracks = new GroundTracks({size: 80, prints: {lane: {life: 40, radius: 0.5, push: 0.4, crush: 1, depth: 0.6}}});

const grass = new GrassField({
  ground: terrain,
  wind,
  tracks,
  bladeHeight: 0.8,
  growth: (xz) => smoothstep(LEVEL + 0.5, LEVEL + 2, terrain.heightNode(xz)), // none on the shore
  color: (_xz, up) => mix(color('#5f6b36'), color('#a9a85c'), up),
  sunAt: sunlit,
});
grass.setSun(towardsSun);

const lake = new Water({
  level: LEVEL,
  ground: terrain,
  sunAt: sunlit,
});
lake.setSun(towardsSun);
lake.unmirrored(grass); // nobody would miss it there
const wet = (lake.wet = new Set()); // the tiles of the land: no water in sight, no water drawn
terrain.onTile = (box, arrived) => (arrived ? wet.add(box) : wet.delete(box));

const light = mix(vec3(0.4, 0.45, 0.55), vec3(1.1, 1, 0.85), sunlit(positionWorld)).add(lake.causticsNode(positionWorld).mul(0.5));
const bare = mix(vec3(0.42, 0.36, 0.26), vec3(0.2, 0.16, 0.12), tracks.at(positionWorld.xz).w).mul(light);
const soil = new MeshBasicNodeMaterial();
soil.colorNode = grass.turfNode(positionWorld, bare); // the turf is lit already, and so is what shows without it
const ground = new TerrainMesh(terrain, soil);
scene.add(ground, grass, lake);

// ── what stands on it: trees by the hundred, blocks in ones and twos; stand-ins for the models of a .glb ──
const above = (x: number, z: number) => heightAt(x, z) > LEVEL + 2;
const tree = new Mesh(new ConeGeometry(2.2, 9, 7).translate(0, 4.5, 0), new MeshStandardMaterial({color: '#4c5a34'}));
const trees = new ImpostorField({features: [bendByWind(wind, {weight: 'height', bend: [0.1, 0.8]})], chunkSize: 80, nearLimit: 60});
trees.addSpecies('tree', {sheet: await bakeImpostor(renderer, tree), parts: tree}).setUniform('windHeight', 9);
trees.bindUniform('impostorSun', lightOf(sun));
const lit = (name: string, {r, g, b}: Color, share: number) => trees.setUniform(name, r * share, g * share, b * share);
lit('impostorSunColor', sun.color, sun.intensity / Math.PI); // the light of the scene, for the trees far off as well
lit('impostorSkyColor', sky.color, sky.intensity / Math.PI);
lit('impostorGroundColor', sky.groundColor, sky.intensity / Math.PI);
const woods = new Scatter({
  seed: 7,
  spacing: [7, 22],
  species: {tree: 1},
  heightAt,
  density: {scale: 150, clearings: 0.4, fn: (x, z, density) => (above(x, z) ? density : 0)},
});
shadows.add(trees);

const wall = new BoxGeometry(6, 5, 9).translate(0, 2, 0);
const concrete = new MeshStandardMaterial({color: '#8d8a84'});
const blocks = new ObjectSquares(
  ({x, z, width, depth, group, random, onFree}) => {
    const block = new Mesh(wall, concrete);
    const [blockX, blockZ, yaw] = [x + width * random(), z + depth * random(), 2 * Math.PI * random()];
    if (random() < 0.4 || !above(blockX, blockZ)) return;
    block.position.set(blockX, heightAt(blockX, blockZ), blockZ);
    block.rotation.y = yaw;
    group.add(block);
    shadows.addMesh(block);
    onFree(() => shadows.removeMesh(block));
  },
  {budget, seed: 7},
);
scene.add(trees, blocks.root);

// the squares of both that stand: 450 units on every side of the walker, as large as the chunkSize of the field
const squares = new SquareWindow([new FieldSquares(trees, {scatter: woods}, {budget}), blocks], {tileSize: 80, view: 900});

const walker = new Mesh(new CapsuleGeometry(0.4, 1).translate(0, 0.9, 0), new MeshStandardMaterial({color: '#c8502e'}));
walker.position.set(-200, 0, 95);
scene.add(walker);
shadows.addMesh(walker);
const legs = tracks.press({radius: 0.6, push: 1, crush: 0.5});

// ── one frame ──
function frame(seconds: number) {
  // 1. who moves, and the wind
  const at = walker.position;
  const way = 3 * seconds;
  at.x += way;
  wind.update(seconds);
  // 2. what is wanted around the walker
  terrain.follow(at.x, at.z);
  squares.follow(at.x, at.z);
  // 3. the work on it
  budget.update(seconds);
  // 4. the land it made
  terrain.update(renderer);
  // 5. who stands on it, and the camera
  at.y = terrain.height(at.x, at.z);
  camera.position.set(at.x - 9, Math.max(LEVEL + 1, terrain.height(at.x - 9, at.z + 6)) + 4, at.z + 6);
  camera.lookAt(at.x + 6, at.y + 1, at.z - 6);
  // 6. the water
  lake.setWind(wind.x, wind.z, wind.strength);
  lake.update(camera, seconds);
  // 7. the tracks
  if (way > 0) tracks.leave('lane', {x: at.x, z: at.z, yaw: Math.PI / 2, length: way});
  legs.x = at.x;
  legs.z = at.z;
  tracks.follow(at.x, at.z);
  tracks.update(seconds, renderer);
  // 8. the fields
  trees.update(camera, renderer);
  // 9. the shadows they throw
  shadows.update(camera, renderer);
  // 10. what is laid out for this camera
  ground.update(camera);
  grass.update(camera);
}

// behind the loading screen: the land and all that stands on it, before anybody moves
budget.ms = 12;
do {
  frame(0);
  await new Promise(requestAnimationFrame);
} while (!terrain.settled || !budget.settled);
budget.ms = 3;

// in every frame, right before the stage is drawn
on(stage, OnStageUpdateFrame, ({deltaTime}) => frame(Math.min(deltaTime, 0.1)));
```

- **`Display` and the blocks.** The blocks ask for a renderer after its `init()` and for a camera, and `display.renderer` is
  one. The `Display` keeps the canvas at the size of the window, or of the element it was built in, and stops while the tab
  is hidden. A sign, a crate or grass that glows takes one line more,
  `stage.postProcess = createEmissiveBloom()` ([stages](stages.md#glow-only-where-it-says-so)). A page with a
  `WebGPURenderer` and a loop of its own calls `frame()` and then `renderer.render(scene, camera)`.
- **One camera for the blocks and the picture.** Water, grass, shadows and the ground lay out what the camera they are handed
  sees, so it has to be the one the stage draws with. A stage with a projection draws with a camera of its own: hand the
  blocks `stage.camera` there. A `CameraProjection` copies yours before `OnStageUpdateFrame`, so one that `frame()` moves is
  drawn a frame late, and in a window of another shape with another `fov`; move that one
  before the stages take their turn, in `on(display, OnDisplayRenderFrame, Priority.High, …)`.

On a desktop with a GeForce RTX 4070 Ti at 1920 × 1080 the land stands after about a second, and a frame then takes
2.6 ms under WebGPU and 3.5 under WebGL 2, processor and GPU together, at 5.7 million triangles, most of them grass. For a
graphics unit inside a CPU begin with `grass.quality = 0.25` and a `Water` with `mirror: false`.

## The squares around whoever moves: `SquareWindow`

An endless world is cut into squares, and only those around the player stand. `FieldSquares` plants the trees of a square,
`ObjectSquares` sets down its houses; a `SquareWindow` tells them which squares there are. Hand it the factories, the side
of a square and how far they reach, and call `follow()` once a frame:

```ts check
import {type FieldSquares, type ImpostorField, type ObjectSquares, type PlantingBudget, SquareWindow} from '@spearwolf/twopoint5d';

declare const forest: FieldSquares<ImpostorField>; // over a field with a chunkSize of 80
declare const houses: ObjectSquares;
declare const enemies: ObjectSquares; // they cost time in every frame, so they come close by
declare const budget: PlantingBudget;

const land = new SquareWindow([forest, houses], {tileSize: 80, view: 900}); // 450 units on every side
const danger = new SquareWindow(enemies, {tileSize: 80, view: 240});

export function frame(player: {x: number; z: number}, seconds: number) {
  land.follow(player.x, player.z); // takes back what fell behind, hands in what lies ahead
  danger.follow(player.x, player.z);
  budget.update(seconds); // plants it and sets it down, nearest first
}

export function leave() {
  land.dispose(); // every square goes back; the factories stay yours
  danger.dispose();
}
```

- **One window for all that share a grid and a reach**, another for each that does not. Plants want the `chunkSize` of
  their field as `tileSize`.
- **Keep the rim out of sight**: a `view` a square or two larger than what the camera sees, or one that ends in the haze.
- **`land.map`** is the `Map2D` behind it. `land.map.clearTiles()` has every square made again with the next `follow()`. A
  window that should follow what a camera sees on the ground instead of a square around a point is a
  [`Map2D` with a `CameraBasedVisibility`](map2d.md) of your own.
- **It refuses** what is no factory with a `TypeError`, a `tileSize` or a `view` that is not above 0 and a place that is not
  finite with a `RangeError`. A `view` of more than 10 000 squares throws in `follow()`.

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

- **The order counts**: `height()` and the picture change in `terrain.update()`, both at once, so whatever stands on
  the ground comes after it (see [One frame, in order](#one-frame-in-order)). The seconds of `budget.update()` drive the
  dissolves of `FieldSquares`; a terrain alone hands it 0.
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
- **Paint the edge finer than the mesh.** Where terraces follow a slope, keep the place within the storey in a layer
  and draw wall, kerb and furrows from it: they run smooth, whatever the cells below them do. The value jumps from 1
  to 0 at every step, and a jump cannot be mixed between two cells, so store it as an angle:

  ```ts
  fill: (x, z, _height, out) => {
    const turn = (2 * Math.PI * hills(x, z)) / STOREY;
    out[0] = 0.5 + 0.5 * Math.cos(turn);
    out[1] = 0.5 + 0.5 * Math.sin(turn);
  },
  // in the material: 0 at the outer edge of a terrace, 1 at the top of the next wall
  const place = fract(atan(layer.g.sub(0.5), layer.r.sub(0.5)).div(2 * Math.PI).add(1));
  ```

### Steps and terraces far off

A step finer than the distance between two samples cannot be drawn: on a coarse level the walls of the terraces above
come out as rows of teeth. So `heightAt` is told that distance, `spacing`, as its third argument, and leaves out what
does not fit. Here the steps give way to the slope they were cut from, as high as they are on average, so that nothing
rises or sinks where one level runs into the next:

```ts check
import {Terrain, TerrainMesh} from '@spearwolf/twopoint5d';
import type {NodeMaterial} from 'three/webgpu';

declare const material: NodeMaterial;
declare const slope: (x: number, z: number) => number;
declare const noise: (x: number, z: number) => number; // 0 to 1, a cell a unit

const STOREY = 6;
const WALL = 0.12;

const heightAt = (x: number, z: number, spacing = 0) => {
  let height = slope(x, z);
  // rough ground: octaves of noise down to a cell of 2 units, on a coarse level only those of two samples and more
  for (let size = 128; size >= Math.max(2, 2 * spacing); size /= 2) height += (size / 40) * (noise(x / size, z / size) - 0.5);

  const storeys = height / STOREY;
  const floor = Math.floor(storeys);
  const steps = STOREY * (floor + Math.max(0, (storeys - floor - 1 + WALL) / WALL));
  const mean = height - (STOREY * (1 - WALL)) / 2; // a floor lies below its slope
  const away = Math.min(1, Math.max(0, (spacing - 1) / 3)); // whole steps up to a sample every unit, none from 4 on
  return steps + (mean - steps) * away;
};

export const terrain = new Terrain({
  heightAt,
  levels: [
    {tileSize: 40, view: 560, texels: 64}, // asks with a spacing of 0.625
    {tileSize: 160, view: 2240, texels: 32}, // and with one of 5
  ],
});
// every sample out to the rim of the level with the steps: 280 units are 450 of its cells, and the last two fifths sink
export const ground = new TerrainMesh(terrain, material, {fineWithin: 750});
```

- **`spacing` is the distance of the samples, not of those that are drawn.** Beyond `fineWithin`, 160 cells by default, a
  `TerrainMesh` draws every fourth: at 0.625 units a cell the steps above would be drawn every 2.5 units from a hundred
  units on, and have their teeth back. So `fineWithin` covers the half of the `view` of every level that keeps its steps,
  with the two fifths on top over which samples sink. Here that draws 650 000 triangles in place of 200 000; on a
  GeForce RTX 4070 Ti the ground still took less than 3 ms at 1280 × 720. On a small GPU soften the steps from a smaller
  `spacing` on instead.

- **Give it a default.** Only a level says its `spacing`. `terrain.height()` at a place no level holds, a `Scatter` and a
  `GroundShadowMap` ask with x and z alone, and are to hear of the land in full.
- **A function that ignores it** answers as ever. One of yours whose third parameter is something else, the octaves of a
  noise, goes in wrapped: `heightAt: (x, z) => noise(x, z)`.
- **What stands far off** is planted by the function in full, on ground that is drawn without its steps: it hovers or
  sinks by what you left out, half a storey here. Keep that below what one sees at the distance.
- **The terraces stay in sight** where the material paints their edges out of a layer, as above.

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

- **Grass** takes the terrain as it is: `ground: terrain` of a [`GrassField`](#a-meadow-of-single-blades-grassfield).
- **Water** takes the ground as a node, `(xz) => terrain.heightNode(xz)`. Where the coarsest level is not worked
  out yet, at the start and for a moment after a jump, that node answers what lay there before: whatever reads it
  fades by `terrain.heldNode(xz)`, which is 0 there. `terrain.onTile` hands out a `Box3` around the ground of each
  tile, for [water that is out of sight](#water-that-is-out-of-sight): as it arrives, for the tiles held already as
  it is set, and the same box as a tile goes.
- **A flight** follows the camera or a point ahead of it. High above, the mesh drops to every fourth sample by
  itself, since distance is measured through the air.
- **Several cameras and players.** One mesh drawn by two cameras takes `ground.update(camera)` before each draw.
  Two scenes over one land take a `TerrainMesh` each, with a material each. Two players far apart take a `Terrain`
  each, both on one budget. A terrain lives on the one renderer that is handed to its `update()`.

The lookbook demo *terrace glider* flies over three lands that are nothing but height functions, farmed terraces, a badland of
craters and a city whose houses are steps of the ground, and shows the tiles of the terrain with **X**.

### The options of a terrain

| `new Terrain({…})` | what it is | default | when to touch it |
| --- | --- | --- | --- |
| `heightAt` | `(x, z, spacing) => height`, from −32 768 to 32 768; `spacing` is the distance between two samples of the level that asks, `undefined` where none does | — | always |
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

### What a terrain refuses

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

### What a terrain costs, and who disposes what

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
  with a `MeshStandardNodeMaterial`, a tenth of that for the vertices that sink towards `fineWithin`. With a material that
  reads a dozen textures the calls count on WebGL 2: *the shieldmaiden's ride* draws 90 fewer with a `tileSize` of 160
  and 128 `texels` in place of 80 and 64, the same land, and a frame took 1.5 ms less there; on WebGPU the difference
  was lost in the noise.
- **Memory**: 8 bytes a texel for the heights and 4 for a layer, `(view / tileSize + 1) · (texels + 3)` texels a
  side: 8 MB for the heights of the fine level and 4 for the layer, 0.5 and 2 MB for the coarse one, and half as
  much as the heights again on the CPU.
- **Textures**: a level takes two of the 16 a fragment shader may read on every device, and one more for each layer:
  three levels with one layer are 9, with two layers 12. The other blocks add to it: a `GroundShadowMap` three,
  `causticsNode()` of a `Water` two, a `GroundTracks`, a `Wind` and the turf of a `GrassField` one each. A material that
  reads them all, or paintings of its own, is soon at the limit, so pack what hangs on the place into the four values of
  one layer. **One too many, and the mesh is missing**, with no error thrown: on WebGPU the ground is simply not
  there, and the console says `The number of sampled textures (17) in the Fragment stage exceeds the maximum per-stage limit
  (16)`, followed by `Render pipeline creation failed`. If a material worked until you added a layer, look there first.
- **Accuracy**: `height()` and `heightNode()` agree to 2 cm for heights up to ±2000 where the finest level holds
  the place.

`terrain.dispose()` releases the textures and leaves the budget; `ground.dispose()` takes the mesh out of the
scene, releases its geometries and gives the material its nodes back. Dispose the ground first. The material,
the budget and your functions stay yours.

### What a terrain does not do

- **One height for a place.** Caves, overhangs and bridges are meshes that stand on the ground.
- **It does not change.** Digging a hole while the game runs is not to be had; a land that changes is a new
  `Terrain`.

## Things in an endless world: `ObjectSquares`

You write one function that says what stands in a square of the ground. `ObjectSquares` calls it
for the squares around the player, a few milliseconds a frame, nearest first, and when a square falls behind it
takes back everything the function set down there: the models, and whatever else you registered beside them — a
collider, a trigger, a sound, an entry in a list of yours.

It is for what comes in ones and twos: houses, wrecks, petrol stations, street lamps, spawn points.
Grass, trees and rocks by the hundred of a kind are planted by
[`FieldSquares`](sprites.md#endless-fields-fieldsquares), which shares its budget with these squares.

### A road of wrecks without an end

A road along Z, wrecks and crates on it, a petrol station every eighth square. The player cannot walk
through any of them, and a crate that was broken open stays broken, however far the player goes before
coming back:

```ts check
import {
  AABB2,
  type Display,
  type IMap2DRenderableArea,
  Map2DSpatialHashGrid,
  type ObjectSquare,
  ObjectSquares,
  PlantingBudget,
  SquareWindow,
} from '@spearwolf/twopoint5d';
import type {Object3D, PerspectiveCamera, Scene} from 'three/webgpu';

declare const display: Display;
declare const scene: Scene;
declare const camera: PerspectiveCamera;
declare const player: {x: number; z: number};
declare const heightAt: (x: number, z: number) => number; // () => 0 on a flat ground
// the parts of a .glb, loaded before the first frame
declare const models: Record<'wreck' | 'crate' | 'station', Object3D>;

// ── 1. what stands where: drawn from the square's own dice, so it is the same on every visit ──

interface Thing {
  id: string;
  kind: keyof typeof models;
  x: number;
  z: number;
  yaw: number;
  radius: number;
}

function thingsOf({col, row, x, z, width, depth, random}: ObjectSquare): Thing[] {
  const things: Thing[] = [];
  if (col === 0) {
    // the squares of the road: one thing at most in each quarter, so none stands in another
    for (let i = 0; i < 4; i++) {
      const id = `${col},${row},${i}`;
      const crate = random() < 0.3;
      const thingX = x + width * (0.25 + 0.5 * (i & 1)) + 8 * random();
      const thingZ = z + depth * (0.25 + 0.5 * (i >> 1)) + 8 * random();
      const yaw = 2 * Math.PI * random();
      if (random() < 0.4) continue; // this quarter is free
      things.push({id, kind: crate ? 'crate' : 'wreck', x: thingX, z: thingZ, yaw, radius: crate ? 0.8 : 2.5});
    }
  } else if (col === 1 && row % 8 === 0) {
    things.push({id: `${col},${row}`, kind: 'station', x: x + width / 2, z: z + depth / 2, yaw: 0, radius: 9});
  }
  return things;
}

// ── 2. setting it down, and beside each line the way back ──

interface Collider extends IMap2DRenderableArea, Thing {
  model: Object3D;
}
const colliders = new Map2DSpatialHashGrid<Collider>(16, 16);
const broken = new Set<string>(); // what the player changed; goes into the save game

const budget = new PlantingBudget(3); // 3 ms of a frame, shared with the fields of the scene
const things = new ObjectSquares(
  (square) => {
    const {group, onFree} = square;
    for (const thing of thingsOf(square)) {
      if (broken.has(thing.id)) continue; // asked last: every number is drawn by now
      const {kind, x, z, yaw, radius} = thing;
      const model = models[kind].clone(); // shares geometry and materials with every other clone
      model.position.set(x, heightAt(x, z), z); // where it stands in the world, not in the square
      model.rotation.y = yaw;
      group.add(model); // leaves with the square

      const collider = {...thing, model, aabb: new AABB2(x - radius, z - radius, 2 * radius, 2 * radius)};
      colliders.add(collider);
      onFree(() => colliders.remove(collider)); // and so does this
    }
  },
  {budget, seed: 7}, // another seed, another road
);
scene.add(things.root);

// which squares there are: 80 units a side, out to 400 units on every side of the player
const squares = new SquareWindow(things, {tileSize: 80, view: 800});

// ── 3. the game: pushed out of what blocks the way, and a crate that breaks ──

const near: Collider[] = [];
const reach = new AABB2();

/** The things in the cells of the grid `radius` around the player reaches: a few more than are that near. */
function thingsNear(radius: number): Collider[] {
  return colliders.findWithin(reach.set(player.x - radius, player.z - radius, 2 * radius, 2 * radius), near);
}

function pushOut(radius: number): void {
  for (const thing of thingsNear(radius)) {
    const dx = player.x - thing.x;
    const dz = player.z - thing.z;
    const away = Math.hypot(dx, dz);
    const least = thing.radius + radius;
    if (away >= least) continue;
    // from the very middle there is no nearest way out, so it goes along X
    player.x = thing.x + (away > 0 ? dx / away : 1) * least;
    player.z = thing.z + (away > 0 ? dz / away : 0) * least;
  }
}

export function breakCrates(): void {
  for (const thing of thingsNear(2)) {
    if (thing.kind !== 'crate') continue;
    if (Math.hypot(player.x - thing.x, player.z - thing.z) > thing.radius + 2) continue; // out of arm's reach
    broken.add(thing.id); // the square comes back without it
    thing.model.removeFromParent(); // and it is gone now
    thing.model.traverse((part) => part.dispose()); // the renderer lets go of it; its square no longer can
    colliders.remove(thing);
  }
}

display.onRenderFrame(({renderer, deltaTime}) => {
  // … the player moves
  pushOut(0.5);
  squares.follow(player.x, player.z); // hands in the squares ahead, takes back those behind
  budget.update(deltaTime); // sets things down, nearest square first
  renderer.render(scene, camera);
});
```

- **`random()` in the place of `Math.random()`.** The function is called again each time a square comes back.
  `Math.random()` would set another wreck down after every turn around the block; the square's own `random()`
  answers the same numbers in the same order on every visit and on every machine. They follow from the
  square and the option `seed`. Places that keep their distance from each other come from a
  [`Scatter`](sprites.md#natural-scattering-scatter), which has a seed as well.
- **Draw first, then ask what changed.** The numbers are a sequence, so one draw left out moves all that
  follow. With `if (broken.has(id)) continue` ahead of the draws, every thing behind a broken crate would
  stand somewhere else on the next visit; so would `!beaten.has(id) && random() < 0.2`. The recipe draws
  everything in `thingsOf()` and asks `broken` afterwards. Draw before an `await`, too, not after it.
- **What the player changed is yours to keep.** A square that goes is forgotten: `ObjectSquares` keeps
  nothing of it. So a change goes into a `Set` or a `Map` of your own under a name that follows from the
  square, as `broken` above; the function asks it before it sets anything down. A door that stands open
  is `model.rotation.y = opened.has(id) ? 1.5 : 0`. It holds only what was touched, whatever the size
  of the world, and it is what a save game stores. What changed now, in a square that stands, you change
  on the model as well; an `onFree()` that finds its collider removed already does no harm.
- **Positions are those of the world.** The `group` stands at the origin of `things.root`, and nothing
  but you moves `root`. That is what sets it apart from a tile factory of your own that puts its things
  into the node of its `Map2DTileRenderer`: a `RectangularVisibilityArea` moves that node with every step
  of the center, and things set down in world coordinates float off with it.
- **A thing blocks the way once its square is made.** The budget makes the player's own square first,
  then the ring around it, so walking or driving never overtakes it. After a jump — the start of the
  game, a teleport — let the world stand before the player moves: run the frames behind a loading screen,
  with a larger `budget.ms`, until `budget.settled` is `true`.
- **What hangs over the edge of its square** goes with the square it was set down in. Keep the rectangle
  a square or two larger than what the camera sees, or end it in the haze, and nobody sees one come or go.

![The squares around the player: those within the rectangle are made nearest first and those behind are undone; things under root stay where they are put, while the node of the tile renderer travels with the center of the map](images/open-world/object-squares.svg)

### Walls one cannot walk through

A circle is enough for a wreck; a house has walls, and they stand at an angle. The same grid finds them by the box around
them, and the way out is worked out in the wall's own axes, where it is a plain rectangle:

```ts check
import {AABB2, type IMap2DRenderableArea, Map2DSpatialHashGrid} from '@spearwolf/twopoint5d';

/** A wall as a box on the ground: its middle, half its sides, and the `rotation.y` of its mesh. */
interface Wall extends IMap2DRenderableArea {
  x: number;
  z: number;
  halfX: number;
  halfZ: number;
  yaw: number;
}

export const walls = new Map2DSpatialHashGrid<Wall>(16, 16);

/** In the function of an `ObjectSquares`: `onFree(addWall(x, z, 4, 0.2, yaw))`. */
export function addWall(x: number, z: number, halfX: number, halfZ: number, yaw: number): () => void {
  const reach = Math.hypot(halfX, halfZ); // whichever way it is turned
  const wall: Wall = {x, z, halfX, halfZ, yaw, aabb: new AABB2(x - reach, z - reach, 2 * reach, 2 * reach)};
  walls.add(wall);
  return () => walls.remove(wall);
}

const around = new AABB2();
const near: Wall[] = [];

/** Pushes whoever stands at `who`, `radius` wide, out of every wall, the shortest way. */
export function pushOutOfWalls(who: {x: number; z: number}, radius: number): void {
  for (const wall of walls.findWithin(around.set(who.x - radius, who.z - radius, 2 * radius, 2 * radius), near)) {
    const [cos, sin] = [Math.cos(wall.yaw), Math.sin(wall.yaw)];
    const [dx, dz] = [who.x - wall.x, who.z - wall.z];
    let [x, z] = [dx * cos - dz * sin, dx * sin + dz * cos]; // as the wall sees it
    // the nearest place of the wall
    const [px, pz] = [Math.max(-wall.halfX, Math.min(wall.halfX, x)), Math.max(-wall.halfZ, Math.min(wall.halfZ, z))];
    const away = Math.hypot(x - px, z - pz);
    if (away >= radius) continue;
    if (away > 0) {
      [x, z] = [px + ((x - px) / away) * radius, pz + ((z - pz) / away) * radius];
    } else if (wall.halfX - Math.abs(x) < wall.halfZ - Math.abs(z)) {
      x = Math.sign(x || 1) * (wall.halfX + radius); // inside already: out through the nearer side
    } else {
      z = Math.sign(z || 1) * (wall.halfZ + radius);
    }
    who.x = wall.x + x * cos + z * sin;
    who.z = wall.z - x * sin + z * cos;
  }
}
```

Call it after every move. One who moves farther in a frame than a wall is thick is through before anybody asks: move in
steps no longer than that. A door is a gap between two walls.

### The blocks of a neon city, and their lamps

A square may be a whole city block. Here the function builds a tower for each, a geometry of its own that
the square disposes, and says where the block's lamps hang; eight lights serve them all:

```ts check
import {type Display, ObjectSquares, type PlantingBudget} from '@spearwolf/twopoint5d';
import {type BufferGeometry, type Material, Mesh, type PerspectiveCamera, PointLight, type Scene, Vector3} from 'three/webgpu';

declare const display: Display;
declare const scene: Scene;
declare const camera: PerspectiveCamera;
declare const budget: PlantingBudget;
declare const facade: Material; // shared by every tower
declare function buildTower(width: number, depth: number, random: () => number): BufferGeometry;

const STREET = 14;
const lamps = new Set<Vector3>(); // where a lamp hangs, in the blocks that stand

const city = new ObjectSquares(
  ({x, z, width, depth, group, random, onFree}) => {
    // as many floors, setbacks and masts as the dice of the block say
    const geometry = buildTower(width - STREET, depth - STREET, random);
    onFree(() => geometry.dispose()); // built for this block alone, so it goes with it
    const tower = new Mesh(geometry, facade);
    tower.position.set(x + width / 2, 0, z + depth / 2);
    group.add(tower);

    const lamp = new Vector3(x + STREET / 2, 6, z + STREET / 2);
    lamps.add(lamp);
    onFree(() => lamps.delete(lamp));
  },
  {budget},
);
scene.add(city.root); // and a SquareWindow over it, as in the first recipe

// eight lights from the first frame to the last: they move to the nearest lamps, and none comes or goes
const lights = Array.from({length: 8}, () => new PointLight('#ff3ea5', 0, 40));
scene.add(...lights);

display.onRenderFrame(({deltaTime}) => {
  budget.update(deltaTime);
  const {x, z} = camera.position;
  const nearest = [...lamps].sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z));
  lights.forEach((light, i) => {
    const lamp = nearest[i];
    light.intensity = lamp ? 200 : 0; // off by its intensity: `visible` would count as a light less
    if (lamp) light.position.copy(lamp);
  });
});
```

**Do not put a light into the `group` of a square.** three.js builds the lights of a scene into every
lit material, so a light that comes or goes — or is swapped for another one, or hidden by `visible` — has
three.js build every lit material anew in that frame. Measured with three.js 0.188 in Chromium on a
GeForce RTX 4070 Ti, 240 meshes under a sun and eight lamps, the frame that carries the change, from the
start of `render()` until the GPU is done:

| the change | 12 materials, WebGPU | 40 materials, WebGPU | 12 materials, WebGL 2 |
| --- | --- | --- | --- |
| a light moved, its `intensity` written | 4 ms | 4 ms | 5 ms |
| one more light than ever before | 817 ms | 628 ms | 845 ms |
| one light less | 132 ms | 350 ms | 92 ms |
| the same light out and in again | 79 ms | 109 ms | 85 ms |

Two ways around it, and both leave the frame at its 4 to 5 ms:

- a fixed number of lights that travel to the nearest lamps, as above. Every pixel pays for eight lights
  and no more, however many lamps the city has;
- the lighting three.js ships for scenes whose lights change:
  `renderer.lighting = new DynamicLighting({maxPointLights: 32})`, from
  `three/addons/lighting/DynamicLighting.js`, set before the first frame. Then a light may stand in the
  `group` of a square. It takes lights without a shadow; one with `castShadow` is built into the
  materials as before.

A lamp that only has to glow needs no light at all: an emissive material with
[bloom](sprites.md#glow-emissive-sprites-with-bloom).

### Triggers, spawn points and sounds

Nothing has to be visible to stand in a square. What registers itself somewhere — with a list, an index,
the audio graph — gets its way back through `onFree()`:

```ts check
import {AABB2, type IMap2DRenderableArea, type Map2DSpatialHashGrid, ObjectSquares, type PlantingBudget} from '@spearwolf/twopoint5d';
import {type AudioListener, PositionalAudio, type Scene} from 'three/webgpu';

declare const scene: Scene;
declare const budget: PlantingBudget;
declare const listener: AudioListener;
declare const hum: AudioBuffer; // a transformer, loaded before the first frame
declare const triggers: Map2DSpatialHashGrid<IMap2DRenderableArea & {enter(): void}>;
declare function spawnGang(x: number, z: number, onBeaten: () => void): {leave(): void};
declare function openShop(col: number, row: number): void;

const beaten = new Set<string>(); // the gangs that are not coming back

const encounters = new ObjectSquares(
  ({col, row, x, z, width, depth, group, random, onFree}) => {
    const middleX = x + width / 2;
    const middleZ = z + depth / 2;
    const isTurf = random() < 0.2;
    const hasShop = random() < 0.1;
    const hums = random() < 0.3;

    const place = `${col},${row}`;
    if (isTurf && !beaten.has(place)) {
      const gang = spawnGang(middleX, middleZ, () => beaten.add(place));
      onFree(() => gang.leave());
    }

    if (hasShop) {
      const shop = {aabb: new AABB2(middleX - 2, middleZ - 2, 4, 4), enter: () => openShop(col, row)};
      triggers.add(shop);
      onFree(() => triggers.remove(shop));
    }

    if (hums) {
      const sound = new PositionalAudio(listener);
      sound.setBuffer(hum);
      sound.setLoop(true);
      sound.setRefDistance(4);
      sound.position.set(middleX, 3, middleZ);
      group.add(sound);
      sound.play();
      onFree(() => {
        sound.stop();
        sound.disconnect();
      });
    }
  },
  {budget, seed: 8}, // not the seed of the houses
);
scene.add(encounters.root); // under a SquareWindow of its own: gangs within 200 units, houses out to 800
```

A second `ObjectSquares` under a window of its own, with a smaller `view` and the same budget, keeps what
costs time every frame close to the player while the houses reach to the horizon. Give it a `seed` of its
own: two with the same seed over the same grid draw the same numbers, and the gang stands on the wreck. An
enemy that left its
square on the hunt still belongs to it: have `leave()` hand it over to the chase instead of removing it,
where the chase should go on.

### Poles whose wires run from square to square

A wire hangs between two poles, and the second one stands in the next square: made later, perhaps never. So nobody
is asked for it, it is worked out: `randomOf(col, row)` answers the numbers another square draws, from the first
one on. Draw what the neighbour has to know first, in every square alike:

```ts check
import {ObjectSquares, type PlantingBudget} from '@spearwolf/twopoint5d';
import {type BufferGeometry, CatmullRomCurve3, type Material, Mesh, type Object3D, type Scene, TubeGeometry, Vector3} from 'three/webgpu';

declare const scene: Scene;
declare const budget: PlantingBudget;
declare const pole: Object3D; // its foot at the origin, 8 units high
declare const wire: Material;
declare const heightAt: (x: number, z: number) => number;

const SIDE = 80; // the side of a square

/** The foot of the one pole of a square, out of the first two numbers the square draws. */
const footOf = (row: number, random: () => number) => {
  const x = 9 + 2 * random();
  const z = (row + 0.3 + 0.4 * random()) * SIDE;
  return new Vector3(x, heightAt(x, z), z);
};

const wireBetween = (from: Vector3, to: Vector3): BufferGeometry => {
  const middle = from.clone().lerp(to, 0.5);
  middle.y -= 1.5; // it sags
  const ends = [from, middle, to].map(({x, y, z}) => new Vector3(x, y + 7.8, z));
  return new TubeGeometry(new CatmullRomCurve3(ends), 12, 0.03, 4);
};

const line = new ObjectSquares(
  ({col, row, group, random, onFree}) => {
    if (col !== 0) return; // one line along z
    const here = footOf(row, random);
    const next = footOf(row + 1, line.randomOf(col, row + 1));

    const model = pole.clone();
    model.position.copy(here);
    model.rotation.y = 0.2 * random(); // what is no business of the neighbour comes after
    group.add(model);

    const geometry = wireBetween(here, next);
    group.add(new Mesh(geometry, wire));
    onFree(() => geometry.dispose());
  },
  {budget, seed: 3},
);
scene.add(line.root); // and a SquareWindow over it, as in the first recipe
```

Each square hangs the wire to the pole after it, so every wire is there once. A fence, a pipeline, a row of
lanterns go the same way, and a river or a road that crosses a border at a place both squares know: that is the
first number of the square on the other side.

### A model that is loaded on demand

Best load what the first squares need before they are made. A landmark the player may never reach can
load once its square is made. The promise may end after the square is gone; what `onFree()` is given then
runs at once, so there is nothing to check:

```ts check
import {ObjectSquares, type PlantingBudget} from '@spearwolf/twopoint5d';
import type {Object3D} from 'three/webgpu';

declare const budget: PlantingBudget;
declare function loadTower(): Promise<Object3D>; // the radio tower, a .glb of its own
declare function disposeModel(model: Object3D): void; // its geometries, materials and textures

export const landmarks = new ObjectSquares(
  ({col, row, x, z, group, onFree}) => {
    if (col % 40 !== 0 || row % 40 !== 0) return;
    loadTower().then(
      (tower) => {
        tower.position.set(x, 0, z);
        group.add(tower);
        onFree(() => disposeModel(tower)); // at once, where the square has gone in the meantime
      },
      (error) => console.warn('the radio tower did not load', error),
    );
  },
  {budget},
);
```

The budget counts a square as made when the function returns, so `budget.settled` does not wait for the
model.

The lookbook demo *dead mile* is a highway without an end built this way: wrecks, road blocks and lamps with their
colliders, the dead under a map and a seed of their own, power lines from square to square, and crates that stay taken.

### The options of object squares

`new ObjectSquares(make, {budget, seed})` is a factory for a [`SquareWindow`](#the-squares-around-whoever-moves-squarewindow),
or for the `Map2DTileRenderer` of a `Map2D` of your own:

| option | what it is | default | when to touch it |
| --- | --- | --- | --- |
| `make` | `(square) => void`, called once for every square the map hands in, by the budget's `update()` | — | always |
| `budget` | the [`PlantingBudget`](sprites.md#the-time-budget-and-the-order-of-the-squares) that has the squares made | one of its own of 3 ms, `squares.budget` | as soon as fields or a second `ObjectSquares` stand in the scene: hand all of them the same one |
| `seed` | a whole number the `random()` of every square follows from | 0 | for another world, and for a second `ObjectSquares` over the same grid. It goes into the save game with what the player changed |

The square handed to `make`; its members may be taken apart, as the recipes do:

| member | what it is |
| --- | --- |
| `col`, `row` | the place of the square in the grid of the map |
| `x`, `z` | where it starts, its smaller edges: `col · tileWidth` and `row · tileHeight` |
| `width`, `depth` | its extent on X and on Z, the `tileSize` of the window, or `tileWidth` and `tileHeight` of the map |
| `group` | an empty `Group` at the origin of `root`, for the objects of the square |
| `random()` | the next random number of the square, from 0 up to but not including 1: the same ones in the same order each time the square is made |
| `onFree(undo)` | keeps `undo` for the moment the square goes; called once, the last one registered first |

The members of `ObjectSquares`:

| member | what it is |
| --- | --- |
| `root` | the `Group` with the squares made; add it to the scene. Moved or turned, it moves the world, and the center of the map is in its space. A `Map2D` that is itself moved or turned takes it as a child |
| `budget` | the budget the squares are made under; one of its own wants its `update()` called by you |
| `randomOf(col, row)` | the random numbers of any square, held or not: a function that answers what `random()` answers there, from the first one on. For what two squares share |
| `setFocus(x, z)` | the point nearest is measured from, in the space of `root`. A rectangle around the player needs none. Under `CameraBasedVisibility` call it every frame with the camera's `x` and `z`; its squares reach to the horizon, and without a focus those in the middle of the view come first |
| `clearFocus()` | back to the middle of the squares held |
| `dispose()` | undoes every square, takes `root` out of the scene and leaves the budget |

What belongs to the map:

- **The size of a square** is the `tileSize` of the window; in a `Map2D` of your own `tileWidth` and `tileHeight` may differ. Large enough that a frame
  sets down a handful of things at once and not a hundred, small enough that the rectangle holds tens of
  squares and not thousands: 50 to 200 units for a walk or a drive.
- **`xOffset` and `yOffset` stay 0.** They do not show in the tiles of a map, so a square cannot know them.
- **Every square made again** — it is night now, and your function reads that: `squares.map.clearTiles()`, and the
  next `follow()` takes every square back and hands them all in again. The numbers of `random()` stay the same.
  Another seed is another `ObjectSquares` in another window: dispose the old two.

### What object squares refuse, and when something throws

| call | refused | error |
| --- | --- | --- |
| `new ObjectSquares()` | a `make` that is no function, options that are no object, a `budget` that is no `PlantingBudget` | `TypeError` |
| `new ObjectSquares()` | a `seed` that is no whole number | `RangeError` |
| `onFree()` | what is no function | `TypeError` |
| `setFocus()` | an `x` or a `z` that is not finite; the focus stays as it was | `RangeError` |
| `randomOf()` | a `col` or a `row` that is no whole number | `RangeError` |

- **A `make` that throws leaves nothing behind.** What it had set down up to there is undone, objects and
  `onFree()` alike. The error comes out of `budget.update()` once the frame's other work is done, the
  other squares go on in the next frame, and the square stays empty until the map hands it in anew.
- **An `onFree()` function that throws keeps none of the others from running.** The error comes out of the
  `follow()` that took the square back, or of `dispose()`; several come as an `AggregateError`. Thrown in
  `follow()` it has a price: the map takes the update for a broken one, so the next takes every square
  back and has all of them made again.

### What object squares cost, and who disposes what

Measured in Node 24 on a desktop CPU, a square with five clones of a model of six meshes and their five
colliders:

| | |
| --- | --- |
| a square made | 0.14 ms, nearly all of it `clone()`: about 20 squares fit into the 3 ms of a frame |
| a frame in which no square comes or goes | under 0.001 ms, and nothing allocated |
| every square of 121 taken back and 121 new ones noted, in one `follow()` | 0.6 ms |
| the search for the nearest square, per square made, among 3 700 held | 0.02 ms |

**A new clone costs most when it is first drawn**, not when it is made: for a mesh three.js has not seen, it sets up its
bindings in `render()`, in the frame the square comes into view, and no budget spreads that. Fifty clones of six
meshes each that came into view at once, in Chromium on a desktop with a GeForce RTX 4070 Ti, the milliseconds of
`render()` on the CPU, medians of twelve rows:

| the frame | WebGPU | WebGL 2 |
| --- | --- | --- |
| nothing new | 2.9 | 3.1 |
| 50 new clones, made in 0.9 ms | 10.5 | 10.3 |
| 50 clones that stood somewhere else before | 5.4 | 6.0 |
| the first 50 ever, until the GPU is done | 134 | 81 |
| the first 50 ever after a `compileAsync()` of the model | 17 | 5 |

So: draw every model once behind the loading screen, keep the clones a square gives back, and let a model have few
meshes, since each counts — `mergeGeometries()` of three.js makes one out of the parts that share a material.

```ts check
import type {ObjectSquare} from '@spearwolf/twopoint5d';
import type {Object3D, PerspectiveCamera, Scene, WebGPURenderer} from 'three/webgpu';

declare const renderer: WebGPURenderer;
declare const scene: Scene; // with all its lights: they are built into the materials
declare const camera: PerspectiveCamera;
declare const wreck: Object3D;

// once, before the first square: the shaders of the model are there when it comes into view
export async function warmUp() {
  scene.add(wreck);
  await renderer.compileAsync(wreck, camera, scene);
  wreck.removeFromParent();
}

const spare: Object3D[] = [];

/** A wreck for the square, out of those behind the player if there is one. */
export function wreckFor({group, onFree}: ObjectSquare): Object3D {
  const model = spare.pop() ?? wreck.clone();
  group.add(model);
  onFree(() => {
    group.remove(model); // out of the group, so that what the renderer built for it is kept as well
    spare.push(model);
  });
  return model; // the caller writes its whole placement: it still has the last one
}
```

What stands costs what three.js takes for it: it walks every object of the scene in every frame, 0.3 ms for
the 4 200 of those 121 squares and 9 ms for the 33 000 of 961, and draws each mesh in a call of its own.
Where the same model stands in the hundreds, an
[`ImpostorField`](sprites.md#fields-of-your-own-models-impostorfield) under `FieldSquares` draws it in a few
calls.

`ObjectSquares` owns `root` and the groups. It disposes no geometry, no material and no texture, since the
clones of a model share them: the first square left behind would take them from all the others. What was
built for one square alone goes through its `onFree()`.

**What the renderer keeps of what is gone.** three.js keeps the uniform buffers of a mesh it once drew until the mesh
or its material says it is gone. Leaving the scene is not enough, and neither is a disposed geometry: a world of clones
would grow by some hundred buffers a minute, which `renderer.info.memory.uniformBuffers` shows. `ObjectSquares` says it for
every object that is still in the group as its square goes. For one that you take out of the scene yourself, a crate the
player has opened, you say it: `crate.traverse((part) => part.dispose())` — `dispose()` of a mesh leaves its geometry and
its material alone. With that, a long drive among clones holds no more than a short one.

- **Two kinds hold more, and hold it for themselves**, a texture or a buffer that piles up square by square until you let go
  of it: `onFree(() => walker.skeleton.dispose())` for a `SkinnedMesh` whose skeleton is its own, as
  `SkeletonUtils.clone()` of three.js makes it, and `onFree(() => stones.dispose())` for an `InstancedMesh`.
- **The last of a kind takes its shaders along.** Where nothing is left that is drawn with a shader, three.js throws it away,
  and the next of its kind has it built again, on the road: 2 to 3 ms for a simple material, and frames of more than 50 in *dead mile* until it kept what it had drawn. So warm up
  the model itself, as `warmUp()` does above, and neither dispose it nor what you drew behind the loading screen while the
  world stands.

The budget and the window stay yours:

```ts check
import type {ObjectSquares, SquareWindow} from '@spearwolf/twopoint5d';

declare const squares: SquareWindow;
declare const things: ObjectSquares;

things.dispose(); // undoes every square; afterwards every call does nothing
squares.dispose();
// then the models the clones were made of: their geometries, materials and textures
```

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
  Timer,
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

const water = new Water({level: 0, ground: {heightNode}});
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

const timer = new Timer();
renderer.setAnimationLoop(() => {
  timer.update();
  const around = timer.getElapsed() * 0.1;
  camera.position.set(-60 + Math.sin(around) * 24, 4, -70 + Math.cos(around) * 24);
  camera.lookAt(boat.position);
  water.update(camera, timer.getDelta()); // after the camera has moved, before the draw
  boat.position.y = water.height(boat.position.x, boat.position.z);
  renderer.render(scene, camera);
});
```

![A section through a lake. From the eye a line of sight meets the surface: one part goes on, bent, to
the bed and turns to the colour of the water on its way, the other is thrown back to a tree on the
shore. At the right the ground rises through the sheet: that line is the shore, and foam lies along
it](images/open-world/water-section.svg)

- **The ground cuts the water.** The sheet is larger than the lake, and the ground rises through it: that
  line is the shore. `ground` tells the water how deep it is at every place, and from the depth and
  the slope of the bed come its colour, the foam and the way the waves die down at the beach. It is a
  `Terrain` as it is, a number for a level bed, or an object whose `heightNode` goes from the `xz` of a place to a
  height, in TSL nodes: a texture you read, or arithmetic as above. A shore that falls away along x is one line,
  `ground: {heightNode: (xz) => xz.x.mul(-0.2)}`.
- **`update()` once per frame**, after the camera has moved, with the seconds since the last frame, as the wind
  and the tracks take them. It moves the waves on, lays the sheet around the eye and finds out whether any water is
  in sight. A second view calls it again with its own camera and 0 seconds, right before that view is drawn.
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
  ground: {heightNode: streetHeight},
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
import {Color, type Scene, Vector3} from 'three/webgpu';

declare const scene: Scene;

const sludge = new Water({
  level: 0,
  area: {x: 0, z: 0, width: 30, depth: 46}, // the middle and the sides of the basin
  ground: -1.2, // its floor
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

Between straight walls the water needs no ground: without one it has the same `depth` everywhere, whatever its
`level`, no foam and no shore, and the walls cut it. An `area` holds a water inside a rectangle, so a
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

**One look for both.** A look is a plain object, so two waters take the same one, at the start and through
`setLook()`. All of it fits every water but the `foam`: a water without a `ground` knows no shore to lay it
along and refuses a `foam` above 0. Keep it out of what they share, or put a 0 behind it:

```ts check
import {type Terrain, Water, type WaterLook} from '@spearwolf/twopoint5d';

declare const terrain: Terrain;

const clear: Partial<WaterLook> = {shallow: '#2f8f86', deep: '#0f4a5c', absorption: [0.5, 0.15, 0.12], foam: 1};
const spill: Partial<WaterLook> = {shallow: '#9fd62a', deep: '#3f7f12', absorption: [4, 2, 6], foam: 2.4};

const canal = new Water({level: 0, ground: terrain, ...clear});
const lock = new Water({level: 5, area: {x: 0, z: -60, width: 12, depth: 30}, depth: 4, ...clear, foam: 0});

export function poison() {
  canal.setLook(spill);
  lock.setLook({...spill, foam: 0});
}
```

**Units.** The waves, the ripples, the foam and `absorption` are laid out in metres. A scene that counts
otherwise says how many of its units make one: `new Water({level: 0, unitsPerMetre: 100})` for centimetres,
or a number of your choice for a toy pond with waves to its size.

### Shadows, sun and wind on the water

The shadows of a [`GroundShadowMap`](sprites.md#shadows-on-the-ground-groundshadowmap) lie on the water
through `sunAt`. It is handed the point of the surface, so `shadeAtPoint()` finds the shadow at any level — for a water at y = 0 `shadeAt(position.xz)` is
enough —, and the sun that is left is the rest of the shade:

```ts check
import {type GroundShadowMap, Water} from '@spearwolf/twopoint5d';

declare const shadows: GroundShadowMap;

export const tarn = new Water({level: 41, sunAt: (position) => shadows.shadeAtPoint(position).oneMinus()});
```

**Shadows on the water, the water's light on the bed.** The two seem to need each other: `sunAt` is called while the
water is built, and the light of the ground under it wants `causticsNode()` of the finished water. They do not, once
the sun is a function of its own that knows nothing of the water. The water reads it, and the light on the ground
is written after the water, out of both:

```ts check
import {type GroundShadowMap, type Terrain, Water} from '@spearwolf/twopoint5d';
import {mix, positionWorld, vec3} from 'three/tsl';
import {MeshBasicNodeMaterial, type Node} from 'three/webgpu';

declare const shadows: GroundShadowMap;
declare const terrain: Terrain;

// 1. the sun: what the shadows leave of it at a point
const sunlit = (at: Node<'vec3'>) => shadows.shadeAtPoint(at).oneMinus();
// 2. the water reads it at its surface
export const lagoon = new Water({level: 2, ground: terrain, sunAt: sunlit});
// 3. the light of the page's own materials: the sun, and the net of light the finished water throws
const lightAt = (at: Node<'vec3'>) => {
  const sun = sunlit(at);
  return mix(vec3(0.1, 0.16, 0.24), vec3(1, 0.88, 0.67), sun).add(lagoon.causticsNode(at).mul(sun).mul(0.6));
};

export const bed = new MeshBasicNodeMaterial();
bed.colorNode = vec3(0.38, 0.27, 0.13).mul(lightAt(positionWorld));
```

A material that has to exist earlier gets its `colorNode` later: three.js reads it with the first draw.

One [`Wind`](#gusts-that-run-over-the-land-wind) moves the grass and the lake. Its direction is fixed, and its
strength may rise in any frame:

```ts check
import type {Water, Wind} from '@spearwolf/twopoint5d';
import type {PerspectiveCamera} from 'three/webgpu';

declare const wind: Wind;
declare const lake: Water;
declare const camera: PerspectiveCamera;

export function frame(seconds: number) {
  wind.update(seconds);
  lake.setWind(wind.x, wind.z, wind.strength);
  lake.update(camera, seconds);
}
```

### What stands before the water, and what the mirror leaves out

The water is drawn after every other opaque object, so whatever lies in it shows through it by itself. What
stands *before* it as you see it — a figure on the shore, a railing, the edge of a quay — may be bent into
it as a faint ghost beside its own outline. `inFront()` draws such an object after the water, and the ghost
is gone. The part of it that lies under water then no longer shows, so do not name what wades.

The mirror draws the scene a second time. `unmirrored()` leaves an object out of it: a
[`GrassField`](#a-meadow-of-single-blades-grassfield) nobody would miss in the lake, dust, the far side of a town.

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

A land that comes and goes in tiles adds a box with each tile and deletes it with the tile. A
[`Terrain`](#a-ground-with-hills-terrain-and-terrainmesh) says both by itself, and tells of the tiles it holds
already:

```ts check
import type {Terrain, Water} from '@spearwolf/twopoint5d';

declare const water: Water;
declare const terrain: Terrain;

const wet = (water.wet = new Set());
terrain.onTile = (box, arrived) => {
  if (arrived) wet.add(box);
  else wet.delete(box);
};
```

The lookbook demo *drowned district* takes one `Water` through three ages, from a neon flood over sludge to a clear
lagoon, by `setLook()` and `level` alone, and has a second one rise in a boat lift.

### The options of the water

`new Water(options)`:

| option | what it is | default | when to touch it |
| --- | --- | --- | --- |
| `level` | the height of the still surface; `water.level` changes it later | required | — |
| `ground` | what lies under the water: a height for a level bed, or an object with `heightNode(xz)`, such as a `Terrain` | none | whenever the ground slopes into the water, and for a bed that stays where it is while the water rises |
| `depth` | how deep the water is without a `ground`, whatever its `level` | 3 m | a harbour, a tank that is lifted |
| `area` | `{x, z, width, depth}`: a rectangle around a middle the water keeps to | to the horizon | a pond, a pool, a second water |
| `mirror` | `{scale}`, the pixels of the mirror along a side against those of the picture, above 0 to 1, or `false` | `{scale: 0.5}` | `false` for a puddle and a slow GPU, `{scale: 1}` for glass |
| `stirrers` | how many `stir()` of a frame are drawn, nearest to the camera first | 8 | a herd that wades |
| `unitsPerMetre` | the units of your scene to a metre | 1 | a scene that does not count in metres |
| `sunAt` | `(position) => node`: how much of the sun reaches a point of the surface, 0 to 1 | 1 | shadows that lie on the water |
| `light` | `(color, sunlit, position)`: how a colour is lit | `shade` to `sunColor` | a cel shader, a painted palette |
| `finish` | `(color, position)`: the last word on the colour; the fog of the scene is left out then | none | a haze of your own |

The look, in the options and through `setLook()` at any time:

| option | what it is | default | when to touch it |
| --- | --- | --- | --- |
| `shallow`, `deep` | the colour the water puts in place of the light it takes, near the surface and far down | `'#2fa79a'`, `'#125a86'` | always: they are the character of the water |
| `absorption` | how fast the light goes, per metre and as red, green, blue | `[0.4, 0.09, 0.07]` | 0.1 and less is glass, 5 and more hides the bed at once |
| `reflectivity` | how much it mirrors seen from straight above, 0 to 1; at a flat glance it mirrors nearly all | 0.03 | oil, a wet street, quicksilver |
| `sky` | what lies on the water with `mirror: false` | `'#a4cfe6'` | the colour of your sky |
| `swell` | a factor on the height of the waves, up to 17 cm at 1 | 1 | 0 a pond, 3 and more a rough sea |
| `ripples` | a factor on the ripples that turn the light | 1 | 0 glass, 0.3 a sheltered street |
| `foam` | a factor on the foam along the shore; from 2 on it drifts in patches as well | 1 over a ground with a shore, else 0 | surf, scum |
| `foamColor` | its colour | `'#e4edfd'` | scum, blossom, oil |
| `sunColor`, `shade` | the light in the sun and in the shade | a warm white, a cool blue | the time of day |

| call | what it does |
| --- | --- |
| `update(camera, seconds)` | once per frame, after the camera has moved, with the seconds since the last one; for a second view once more, with its camera and 0 |
| `height(x, z)` | the drawn surface at a place, in open water; far from the camera, where no wave is drawn any more, it is the level |
| `stir(x, z, strength)` | rings and foam around a place, for the next `update()` alone; a splash is a `stir()` whose strength you let fade. Without an `update()` the last 1024 places are kept, or four times `stirrers` where that is more |
| `setSun(towardsSun)` | the direction the sparks come from; by default `normalize(-0.4, 1, -0.3)`, as for a `GroundShadowMap`; below the horizon there are none |
| `setWind(x, z, strength)` | the way the waves run and how high; 0.5 leaves them as the look has them. The strength may change in every frame; a turn of the wind is seen, so set the direction while nobody looks |
| `causticsNode(position)` | the net of light on the bed, for your materials |
| `inFront(object)`, `unmirrored(object)`, `forget(object)` | see above |
| `raycast()` | three's `Raycaster` finds the still surface, so a click on a lake answers its place |

### What the water refuses

- `new Water()` and `setLook()`: a colour that is none and options that are no object, with a `TypeError`;
  a `swell`, `ripples` or `foam` below 0, a `foam` above 0 without a `ground`, a `reflectivity` outside
  0 to 1 and an `absorption` without three finite rates of 0 or more, with a `RangeError`. The look stays as
  it was.
- `new Water()`: a `ground` that is no number and has no `heightNode()`, a `sunAt`, `light` or `finish` that is no
  function or answers no node, a `mirror` that is neither an object nor `false`, with a `TypeError`; a `level`, a
  `ground` or a middle of the `area` that is not finite, sides, a `depth` or `unitsPerMetre` that are not above 0, a `mirror.scale` outside 0 to 1,
  `stirrers` that is no whole number of 0 or more, with a `RangeError`.
- `level`, `height()`, `stir()`, `update()`: numbers that are not finite, a strength or seconds below 0; `setWind()`: a
  direction of length 0 as well, and a strength outside 0 to 1. A `RangeError`, and what was set stays.
- `setSun()`: what is no three.js `Vector3`, with a `TypeError`; one without a length, with a `RangeError`.
- `update()`: a camera that is no `PerspectiveCamera`, with a `TypeError`.
- `inFront()` and `unmirrored()`: what is no `Object3D`, with a `TypeError`; the water itself or an object
  that holds it, with an `Error`.

### What the water costs, and who disposes what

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
- **The `heightNode()` of the `ground` runs up to five times a pixel**, so read a texture there rather than ten octaves of noise.
- **The first water makes the two textures all waters share**, which took 0.2 s on the machine of the
  GeForce. Build it while the scene loads.

`dispose()` releases the sheet, its material, the copies of the picture and the mirror, and with the last
water the textures they share. It gives the objects of `inFront()` their drawing order back and takes the
water out of its scene; the objects, the ground and the sun stay yours. A second call does nothing.
Afterwards `update()` draws nothing, and `causticsNode()` throws. A node it answered before is 0 from then on, so
the light on the bed goes out, but the material still reads the textures of the water: take the node out of it.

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

### A wasteland under a low sun

A line of pylons and a few wrecks over rolling ground, their shadows several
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
  shadows.update(camera, renderer); // after the update() of the fields, before the draw
  renderer.render(scene, camera);
});
```

### What else casts and what else reads

Trees and houses of an [`ImpostorField`](sprites.md#fields-of-your-own-models-impostorfield) go in through
`shadows.add(field)`, planted at the heights of the ground. Grass, folk and whatever else stands low takes the
feature `groundShade(shadows)`, which reads with the height of its foot by itself. A roof, a deck or any other
level ground above y = 0 works the same way, with a function that answers one height.

The lookbook demo *long shadows* is this chapter as a place to walk through: pull the sun down to 5° above the
horizon, let the shadows slip off their feet with **F**, as a map without `heightAt` has them, and look at what else
casts there — a crowd of walkers as an `ImpostorField`, and a figure with bones, whose every pose is [a geometry of its
own](sprites.md#an-endless-field-and-meshes-of-your-own).

A cel shader or an ink look cuts the shadow hard and then shows the texels of the map as steps: [Crisp
edges](sprites.md#crisp-edges-shadows-for-a-cel-shader-or-in-ink) has the few lines that keep them smooth.

**The options, the refusals and the cost** stand with the block in the guide of the sprites: how low the sun may stand and
how steep the land may be, and how to size the maps for it, under [Shadows on hills and
roofs](sprites.md#shadows-on-hills-and-roofs), the rest under [Shadows on the
ground](sprites.md#shadows-on-the-ground-groundshadowmap).

## Gusts that run over the land: `Wind`

A gust crosses the field, bends the grass, takes the washing on the line along, lifts the dust off the
road and is gone. That reads as wind because everything feels the *same* gust, at the same place and at
the same time. `Wind` is that gust: a number from 0, calm, to 1, its crest, at every place of the ground,
the same for the shader and for the page.

- **What stands or hangs in it** — grass, trees, masts, banners, laundry — takes the feature
  `bendByWind(wind)`, on sprites, impostors and models alike. A
  [`GrassField`](#a-meadow-of-single-blades-grassfield) takes the wind as an option.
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

What is no thing with a place but a picture that travels as a whole — a bank of mist, the shadows of clouds, dust
painted on a street — takes `wind.drift`, how far the gusts have come so far, in units. A front in the mist then
stays under the gust that carries it:

```ts check
import type {Wind} from '@spearwolf/twopoint5d';
import {positionWorld, texture, uniform} from 'three/tsl';
import {Color, MeshBasicNodeMaterial, type Texture, Vector2} from 'three/webgpu';

const TILE = 60; // the picture repeats after 60 units, its texture with `wrapS` and `wrapT` on `RepeatWrapping`

/** A sheet of mist over the ground that runs along with the gusts, thicker where one passes. */
export function mistIn(wind: Wind, picture: Texture) {
  const come = uniform(new Vector2()); // how far it has come, in pictures
  const mist = new MeshBasicNodeMaterial({transparent: true, depthWrite: false, color: new Color('#c9d3d6')});
  const xz = positionWorld.xz;
  mist.opacityNode = texture(picture, xz.div(TILE).sub(come)).r.mul(wind.gustNode(xz).mul(0.7).add(0.1));

  const wrapped = (way: number) => (way / TILE) % 1; // a small number stays exact on the GPU, however long it blows
  const onFrame = () => {
    come.value.set(wrapped(wind.x * wind.drift), wrapped(wind.z * wind.drift)); // after wind.update()
  };
  return {mist, onFrame};
}
```

Clouds high above lag behind with a share of it, `0.3 * wind.drift`. A picture that stands upright along x, a wall of
dust in a side view, is crossed by the fronts at `wind.drift / wind.x` where the wind blows at a slant.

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

What must not bend, a rock or a crate among the trees of the same field, takes a bend of nothing:
`field.addSpecies('rock', rock).setUniform('windBend', 0, 0)`.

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

### The options of a wind

| `new Wind({…})` | what it is | default | when to touch it |
| --- | --- | --- | --- |
| `direction` | where the wind blows to, x and z of the world, any length above 0. Fixed for the life of the wind | `[1, 0]` | always: it is what one sees first |
| `strength` | 0 a breeze, 1 a storm: more gusts, faster, a farther bend. Written at any time through `wind.strength` | `0.5` | the weather, a storm that comes up |
| `speed` | units a second the gusts travel in a breeze and in a storm | `[4, 13]` | with `size`: their ratio is how often a gust comes by |
| `size` | about how many units the gusts lie apart along the wind; a gust is some half as long, and twice as wide as it is long | `45` | a small stage, a world of another scale |

| member | what it is |
| --- | --- |
| `update(seconds)` | moves the gusts on; once per frame |
| `gustAt(x, z)` | the gust at a place, 0 to 1, on the CPU |
| `gustNode(xz)` | the same as a TSL node, in the vertex and the fragment stage |
| `x`, `z`, `strength` | the direction, of length 1, and the strength |
| `drift` | how far the gusts have come along the direction since the wind was built, in units; it keeps growing |
| `directionNode`, `strengthNode` | the same as nodes |
| `dispose()` | releases the texture of the noise |

| `bendByWind(wind, {…})` | what it is | default | when to touch it |
| --- | --- | --- | --- |
| `weight` | which end stays: `'top'` for sprites that stand on their foot; `'height'` for models and impostors, and for any sprite that stands on its instance position; `'hang'` for what hangs from its instance position | `'top'` | for models, impostors and whatever hangs |
| `bend` | how far the moving end goes at the crest of a gust, in a breeze and in a storm, in units of the mesh. A breeze of 0 stands still at strength 0 | `[0.08, 0.5]`, which is grass | a tree of 12 units takes `[0.2, 1.4]` |
| `sway` | the share of the bend that swings all the time | `0.15` | 0 for a stiff mast, and for what travels |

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

### What a wind costs, and who disposes what

- **On the CPU** the first `Wind` of a page works out its noise in about 17 ms — build it while the page
  loads —, every further one shares it. `gustAt()` takes about 30 ns, `update()` next to nothing, and
  neither builds an object. (Node on a desktop.)
- **On the GPU** the gust is two reads of a texture of 256 × 256 texels, 128 KB. 200 000 sprites of ten
  vertices with `bendByWind()` took 0.38 ms a frame on a GeForce RTX 4070 Ti, with `wave()` 0.37 ms.
  Phones are not measured.
- **Drawing on demand.** The wind reports no motion by itself: the frame step that calls `wind.update()`
  answers `'steady'`, see [an animation that never ends](display.md#an-animation-that-never-ends).
- **Who disposes what.** The wind is yours: `wind.dispose()` once the fields and materials that read it
  are gone. It releases its texture; `gustNode()` and `bendByWind()` refuse it from then on, the numbers
  go on answering.

### What a wind does not do

- **The direction does not turn**, since the fronts lie across it: turning them would sweep the whole
  pattern around the origin of the world. A wind from elsewhere is another `Wind`, for the next scene, or beside it: two
  winds of the same settings, what bends once for each, and only the set of the wind that blows is drawn. With a
  breeze of 0 in every `bend` all of it stands straight at `strength` 0, and the change falls into that lull.
- **It comes round again.** The fronts repeat after eight times the `size` along the wind: with the defaults a place
  sees the same row of them every 42 seconds at a strength of 0.5 and every 28 in a storm, on a roof with a `size` of
  10 and `[3, 9]` every 13. The ripples over them run at another speed, so no round looks like the last; a
  larger `size` or a slower `speed` makes it longer.
- **No lee.** Neither a hill nor a house shelters what stands behind it. A gust is flat over the ground,
  at every height the same.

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
  Timer,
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
const timer = new Timer();

renderer.setAnimationLoop((now) => {
  timer.update();
  const seconds = Math.min(timer.getDelta(), 0.1);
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

The lookbook demo *ash drift* draws with a motorcycle: a kind for the rolling wheel and a broader one for the sliding, a crater
with a shock ring under every landing, and the claws of its hunters, in ash, mud and snow, each ground with kinds of its own in
one `GroundTracks`.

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
`roughnessNode` as well as a colour. The lookbook demo *ash drift* goes further with the same map: a normal out of four reads,
a wall that throws its shadow into the rut, a rim out of the crush, which reaches a little beyond the depth, and a mirror in
whatever is pressed into the mud.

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

### The options of ground tracks

`new GroundTracks({size, mapSize, prints})`:

| option | what it is | default | when to touch it |
| --- | --- | --- | --- |
| `size` | the side of the square around the viewer whose tracks are seen, in units; required | — | as far as a print is still seen; beyond, the outer 3 % fade out |
| `mapSize` | the texels along each side, a power of two from 256 to 8192 | 2048 | a print wants six texels across: `size / mapSize` at most a third of its radius |
| `prints` | the kinds of prints by name | none | leave it out for presses alone |

A kind of `prints`:

| option | what it is | default | when to touch it |
| --- | --- | --- | --- |
| `life` | the seconds a print lasts: whole for 35 % of them, fading over the rest; required | — | 8 for wet sand, minutes for snow |
| `capacity` | the prints there are at a time; the oldest makes room | 512 | `life` times the prints a second |
| `radius` | half the width, in units | 0.25 | the size of the thing |
| `push` | how far what grows around leans away, 0 or more; seen up to 1 | 0 | for a lane through grass |
| `crush` | how flat it treads what grows there, 0 to 1 | 1 | 0 for a gust that only parts it |
| `depth` | how deep it goes into the ground, 0 to 1 | 0 | for anything the ground is to show |
| `shape` | the outline of the depth, in TSL: `(p) => node`, `p` from −1 to 1, `p.y` ahead and `p.x` to the left; may read a texture | a soft disc | for a boot, a hoof, a tread |

`leave(kind, {x, z, …})`:

| option | what it is | default |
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

| call | what it does |
| --- | --- |
| `follow(x, z)` | moves the map, in steps of a texel |
| `update(seconds, renderer)` | ages the prints and draws the map if something changed; once per frame, before the scene |
| `at(xz)` | the node of the four channels: `xy` the push, at most 1 long, `z` the crush and `w` the depth, 0 to 1 |
| `clear()` | takes every print away; presses stay |
| `dispose()`, `isDisposed` | see below |

### What ground tracks refuse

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

### What ground tracks cost, and who disposes what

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
- **A second view** takes one `GroundTracks`: before the scene of each view call `follow()` with its viewer and
  `update(0, renderer)`, and hand the seconds of the frame to one of the two updates only.
- **`dispose()`** releases the map, its geometries and materials and frees every press; the renderer stays yours. Dispose
  the materials that read `at()` and the kinds with `bendByTracks()` along with it. Afterwards `leave()`,
  `follow()`, `update()`, `clear()` and `freePress()` do nothing, and `at()`, `press()` and `bendByTracks()` throw.

### What ground tracks do not do

- **They do not move the ground.** A print darkens and lights it; a trench would want a mesh far finer than a terrain is.
- **They do not last.** What has to stay belongs into the texture of the ground, or is a decal.
- **They know one floor.** A bridge and the path under it share their tracks; two `GroundTracks` keep them apart.
- **They do not find the feet.** You say when one lands, and where.

## A meadow of single blades: `GrassField`

Grass out of painted tufts looks good from a camera some way off. Down in the meadow one wants blades: a few
hundred thousand of them, each bent by the wind, thinning out with the distance without anybody noticing, on
a ground that looks like grass where the last of them stands. `GrassField` is that meadow around the camera.
It never ends, it needs no model and no texture, and it is as much a withered front garden, a field of wheat
or a plain of glowing blades as a green pasture.

![Three rings of patches around the camera: small patches with blades of five pieces near by, large ones with
blades of three pieces farther out. Below, the same patch at three distances: fewer blades, each wider, and
the ground takes over their colour](images/open-world/grass-field.svg)

You say in functions of the place what grows where: how high, in which colour, in which light. The field does
the rest.

### A meadow in the wind

Level ground, a wind, and a camera that flies over it for good:

```ts check
import {GrassField, Wind} from '@spearwolf/twopoint5d';
import {color, mix, positionWorld} from 'three/tsl';
import {Color, Fog, Mesh, MeshBasicNodeMaterial, PerspectiveCamera, PlaneGeometry, Scene, Timer, Vector3, WebGPURenderer} from 'three/webgpu';

const renderer = new WebGPURenderer({canvas: document.querySelector('canvas')!, antialias: true});
await renderer.init();
const scene = new Scene();
scene.background = new Color('#a9d3dc');
scene.fog = new Fog('#a9d3dc', 100, 1400);
const camera = new PerspectiveCamera(50, 16 / 9, 0.1, 2000);

const wind = new Wind({direction: [0.86, 0.51], strength: 0.5});
const grass = new GrassField({
  wind,
  // `up` runs from 0 at the root of a blade to 1 at its tip
  color: (_xz, up) => mix(color('#3d8a4f'), color('#86a840'), up),
});
grass.setSun(new Vector3(-0.56, 0.56, -0.62));
scene.add(grass);

// the ground carries the colour of the meadow on where the blades end
const ground = new Mesh(new PlaneGeometry(6000, 6000).rotateX(-Math.PI / 2), new MeshBasicNodeMaterial());
ground.material.colorNode = grass.turfNode(positionWorld);
scene.add(ground);

const timer = new Timer();
renderer.setAnimationLoop((now) => {
  timer.update();
  const seconds = Math.min(timer.getDelta(), 0.1);
  camera.position.set(0, 2.2 + Math.sin(now / 4000), (-now / 1000) * 5);
  camera.lookAt(0, 1.4, camera.position.z - 20);
  ground.position.z = camera.position.z; // the plane travels along, the colour on it stands still
  wind.update(seconds);
  grass.update(camera); // after the camera has moved, before the draw
  renderer.render(scene, camera);
});
```

- **`turfNode()` belongs to it.** Between near blades it is dark soil, farther out the meadow itself, with the
  gusts running on over it. Without it the meadow ends in a ring. It is a colour that is lit already, so the
  ground is a `MeshBasicNodeMaterial`.
- **Every length counts in blade heights.** `bladeHeight: 1` is a meadow in metres; a lawn takes 0.12, maize 2.6, a
  scene of 48 pixels to the metre 48, and `reach`, `density` and `bladeWidth` need no other number for it.
- **One `Wind`** bends the blades, runs over them as waves of light and moves [the trees](#trees-masts-and-what-stands-near-them)
  and [the lake](#water-water) beside them.

### On hills, with a lane behind the walker

A [`Terrain`](#a-ground-with-hills-terrain-and-terrainmesh) goes in as it is, `ground: terrain`. A path without grass, the
shadows of the trees and a [`GroundTracks`](#tracks-in-the-ground-groundtracks) that parts the blades come in as nodes:

```ts check
import {GrassField, GroundShadowMap, GroundTracks, Terrain, TerrainMesh, Wind} from '@spearwolf/twopoint5d';
import {color, float, mix, positionWorld, sin, smoothstep, vec3} from 'three/tsl';
import {
  Color,
  ConeGeometry,
  Fog,
  Mesh,
  MeshBasicMaterial,
  MeshBasicNodeMaterial,
  type Node,
  PerspectiveCamera,
  Scene,
  Timer,
  Vector3,
  WebGPURenderer,
} from 'three/webgpu';

const renderer = new WebGPURenderer({canvas: document.querySelector('canvas')!, antialias: true});
await renderer.init();
const scene = new Scene();
scene.background = new Color('#d8c9a4');
scene.fog = new Fog('#d8c9a4', 60, 540);
const camera = new PerspectiveCamera(50, 16 / 9, 0.1, 1500);
const towardsSun = new Vector3(0.7, 0.5, 0.5);

const heightAt = (x: number, z: number) => 7 * Math.sin(x / 41) * Math.cos(z / 33);
const terrain = new Terrain({heightAt});
// a path that winds along z: 0 on it, 1 beside it
const beside = (xz: Node<'vec2'>) => smoothstep(1.2, 2.4, xz.x.sub(sin(xz.y.div(19)).mul(6)).abs());

const shadows = new GroundShadowMap({nearHalf: 24, middleHalf: 120, farHalf: 500, endless: true, heightAt});
shadows.setSun(towardsSun);
const tracks = new GroundTracks({size: 80, prints: {lane: {life: 60, radius: 0.35, push: 0.5, crush: 1}}});
const legs = tracks.press({radius: 0.5, push: 1, crush: 0.5});

const wind = new Wind({strength: 0.35});
const grass = new GrassField({
  ground: terrain,
  wind,
  tracks,
  bladeHeight: 0.8,
  growth: beside, // none on the path
  color: (_xz, up) => mix(color('#7a6a35'), color('#c9ad62'), up),
  ears: () => float(0.02),
  earColor: '#d9c489',
  shade: '#7d7a6c',
  // the shadows on the land lie on the blades as well
  sunAt: (position) => shadows.shadeAtPoint(position).oneMinus(),
});
grass.setSun(towardsSun);
scene.add(grass);

const soil = new MeshBasicNodeMaterial();
soil.colorNode = grass.turfNode(positionWorld, color('#8d7350')); // the second colour shows where no grass grows
const ground = new TerrainMesh(terrain, soil);
scene.add(ground);

const pine = new ConeGeometry(2, 9, 8).translate(0, 4.5, 0);
const bark = new MeshBasicMaterial({color: '#4a4632'});
for (let i = 0; i < 40; i++) {
  const [x, z] = [(i % 2 ? 1 : -1) * (12 + ((i * 7) % 30)), i * 13 - 260];
  const tree = new Mesh(pine, bark);
  tree.position.set(x, heightAt(x, z), z);
  scene.add(tree);
  shadows.addMesh(tree);
}

const timer = new Timer();
let z = 40;
renderer.setAnimationLoop(() => {
  timer.update();
  const seconds = Math.min(timer.getDelta(), 0.1);
  const way = 1.6 * seconds;
  z = z < -200 ? 40 : z - way;
  const x = 6 * Math.sin(z / 19) + 5; // a walker beside the path
  tracks.leave('lane', {x, z, yaw: Math.PI, length: way});
  legs.x = x;
  legs.z = z;

  terrain.follow(x, z);
  terrain.budget.update(0);
  terrain.update(renderer); // first the land, then what stands on it
  camera.position.set(x + 2, terrain.height(x + 2, z + 7) + 3, z + 7);
  camera.lookAt(x, terrain.height(x, z) + 1, z);
  wind.update(seconds);
  tracks.follow(x, z);
  tracks.update(seconds, renderer);
  shadows.update(camera, renderer);
  ground.update(camera);
  grass.update(camera);
  renderer.render(scene, camera);
});
```

- **Without a `Terrain`** the ground is any object with `height(x, z)` and `heightNode(xz)`, and `normalNode(xz)` if it
  has one: the field works the normal out by itself without it. Both have to answer the same height, or patches are
  taken for out of sight that are not. Level ground at another height is a number: `ground: 30` for a roof.
- **`growth`** is how high the grass grows at a place, from 0 to 1. `turfNode(position, bare)` goes by it as well and shows
  `bare` where it answers 0, so blades and ground never part. `bare` is a lit colour, like the turf. In a large world it is a layer: `terrain.layerNode('land', xz).r`.
- **A mown lane, a burnt patch** is a picture of the land from above that the page writes into: a `DataTexture` that `growth`
  reads, its texels set low where the mower goes, then `needsUpdate`. The same bytes tell your code where nobody can hide. The
  lookbook demo *tall grass* mows so, in a suburb whose lawns have closed over fences and cars; what hunts there is seen by its
  `GroundTracks` alone, and never leaves the high grass. That suburb has no end, and its picture has 256 metres: with
  `RepeatWrapping` every place has its texel for good, an `ObjectSquares` in a `SquareWindow` of less than the picture writes
  the squares that come near over those that fell behind, and the page keeps the bytes of a square somebody has mown in.
- **Tracks** lay the blades down and push them aside. The field takes them as they are; it needs no
  `bendByTracks()`.

### A house in the meadow

A floor laid into a meadow has the grass growing through it. Where the houses stand follows from the numbers of their
squares, so the land can work it out as well: a layer of the `Terrain` says where something is built, and `growth` reads it:

```ts check
import {GrassField, ObjectSquares, type PlantingBudget, Terrain} from '@spearwolf/twopoint5d';
import {color, positionWorld} from 'three/tsl';
import {type Mesh, MeshBasicNodeMaterial} from 'three/webgpu';

declare const budget: PlantingBudget;
declare const house: Mesh; // 8 by 6 units, its middle at the origin
declare const heightAt: (x: number, z: number) => number;

const SIDE = 80;
const squareOf = (at: number) => Math.floor(at / SIDE);
/** The house of a square, out of the first numbers the square draws. */
const houseOf = (col: number, row: number, random: () => number) => ({
  x: (col + 0.2 + 0.6 * random()) * SIDE,
  z: (row + 0.2 + 0.6 * random()) * SIDE,
  yaw: Math.PI * random(),
});

export const houses = new ObjectSquares(
  ({col, row, group, random}) => {
    const {x, z, yaw} = houseOf(col, row, random);
    const model = house.clone();
    model.position.set(x, heightAt(x, z), z);
    model.rotation.y = yaw;
    group.add(model);
  },
  {budget, seed: 4},
);

let last = {col: Number.NaN, row: Number.NaN, x: 0, z: 0, yaw: 0}; // the terrain asks for one square many times over
const terrain = new Terrain({
  heightAt,
  budget,
  layers: {
    built: {
      texels: 128, // on tiles of 80 units a value every 0.6, which draws the edge of a floor
      fill(x, z, _height, out) {
        const [col, row] = [squareOf(x), squareOf(z)];
        if (col !== last.col || row !== last.row) last = {col, row, ...houseOf(col, row, houses.randomOf(col, row))};
        const [dx, dz, cos, sin] = [x - last.x, z - last.z, Math.cos(last.yaw), Math.sin(last.yaw)];
        out[0] = Math.abs(dx * cos - dz * sin) < 4 && Math.abs(dx * sin + dz * cos) < 3 ? 1 : 0;
      },
    },
  },
});

export const grass = new GrassField({
  ground: terrain,
  growth: (xz) => terrain.layerNode('built', xz).r.smoothstep(0.5, 0.1), // none on a floor, all of it beside
});
export const soil = new MeshBasicNodeMaterial();
soil.colorNode = grass.turfNode(positionWorld, color('#6a5a40')); // trodden earth where no grass grows
```

It holds as far as the grass is seen. A house that reaches into the next square is asked for in that one too. A `press` of
the `GroundTracks` is not made for this: it is round, leaves stubble standing and ends with the map of the tracks. The layer
has room for three more values: a road, a yard, how dry it is.

### Withered, ripe, glowing: grass for other worlds

The shape and the colour are a handful of options. Four that share nothing but the class:

```ts check
import {GrassField, Wind} from '@spearwolf/twopoint5d';
import {color, float, mix, mx_noise_float, smoothstep, vec3} from 'three/tsl';
import {Color, type Node} from 'three/webgpu';

const wind = new Wind({strength: 0.5});
/** A noise by place, 0 to 1, whose spots are about `size` units wide. */
const noise = (xz: Node<'vec2'>, size: number) => mx_noise_float(vec3(xz.x.div(size), 0, xz.y.div(size))).mul(0.5).add(0.5);

// front gardens nobody has mown for years: droopy, patchy, stiff in the wind
export const suburb = () =>
  new GrassField({
    wind,
    bladeHeight: 0.7,
    density: 260,
    lean: 0.8,
    bend: [0.4, 1.2],
    growth: (xz) => smoothstep(0.25, 0.6, noise(xz, 7)),
    color: (xz, up) => mix(color('#6d5527'), color('#c9a55c'), up.mul(0.7).add(noise(xz, 9).mul(0.4))),
    sunColor: new Color(1.15, 0.95, 0.7),
    shade: '#8a7a70',
  });

// ripe wheat: thin stalks that stand upright, most of them with a head
export const wheat = () =>
  new GrassField({
    wind,
    bladeHeight: 1.1,
    bladeWidth: 0.012,
    density: 500,
    lean: 0.12,
    bend: [0.4, 1.1],
    color: (_xz, up) => mix(color('#7f6a2a'), color('#d9ab45'), up),
    ears: () => float(0.7),
    earColor: '#e9c46a',
  });

// reeds and maize, taller than whoever walks in them: few, broad leaves
export const maize = () =>
  new GrassField({
    wind,
    bladeHeight: 2.6,
    bladeWidth: 0.034,
    density: 90,
    bend: [0.3, 0.9],
    color: (_xz, up) => mix(color('#2f6b2c'), color('#7fa63c'), up),
  });

// a plain of light: no sun falls on it, the tips glow, and a gust runs over it as a brighter wave
export const neon = () =>
  new GrassField({
    wind,
    lean: 0.1,
    density: 260,
    light: (tone) => tone,
    color: (xz, up) => {
      const hue = mix(color('#ff2bd6'), color('#19f0ff'), smoothstep(0.35, 0.65, noise(xz, 40)));
      return mix(color('#0b0630'), hue.mul(1.4), up.mul(up));
    },
  });
```

- **Wheat, rye, reeds** are `ears`: a thin stalk with a head of grains on top. The share of the blades that carry one is
  seen from afar as well, in the colour of the ground. A summer meadow takes a few hundredths with an `earLength` of 0.6:
  pale strokes between the green.
- **From one world to the next while the page runs**: the two colours and the share of ears as uniforms that `color` and `ears`
  read, and `setLook()` for the light. Mixed by the distance to a point, the new land runs over the old one as a wave, as in
  *tall grass*, where a dead lawn turns into wheat, a wet spring and a simulation. One field does it: no shader is built anew.
- **Tufts on a dune, a verge, moss between slabs** are a `growth` that is 0 for most places. A blade that does not grow
  shows nothing but costs its vertices: for a bed or a roof garden take the `area`.
- **The functions run for every vertex** of every blade, and `color`, `growth`, `ears`, `sunAt` once more for every
  pixel of the ground. Two reads of a texture are nothing, four octaves of noise are felt on a small GPU: bake
  them into a texture.
- **Several kinds.** Two fields over one ground work; reeds and flowers between the blades are
  [sprites](sprites.md#fields-standing-sprites-in-chunks-spritefield).

### A roof garden and a plain that glows

`area` keeps the blades to a rectangle, in units and not in blade heights, and draws nothing beside it. The ground is told
with `bare` what it shows there; without it `turfNode()` answers grass everywhere, and the mask is yours to write:

```ts check
import {GrassField, type Wind} from '@spearwolf/twopoint5d';
import {color, positionWorld} from 'three/tsl';
import {Mesh, MeshBasicNodeMaterial, PlaneGeometry, type Scene} from 'three/webgpu';

declare const scene: Scene;
declare const wind: Wind;

const ROOF = 30; // the roof lies 30 units up
export const garden = new GrassField({wind, bladeHeight: 0.4, ground: ROOF, area: {x: 4, z: -2, width: 12, depth: 5}});
scene.add(garden);

const slabs = new MeshBasicNodeMaterial();
slabs.colorNode = garden.turfNode(positionWorld, color('#8d8f94')); // grass in the bed, concrete around it
const roof = new Mesh(new PlaneGeometry(40, 24).rotateX(-Math.PI / 2), slabs);
roof.position.y = ROOF;
scene.add(roof);
```

A colour brighter than white is emission, which
[`createEmissiveBloom()`](sprites.md#glow-that-is-its-own-output-emissive-and-createemissivebloom) picks up from the
blades as from any sign. For the ground to glow on beyond the last blade it hands its share over apart, in
`turfGlowNode()`; without that the halo ends with the grass:

```ts check
import type {GrassField} from '@spearwolf/twopoint5d';
import {positionWorld} from 'three/tsl';
import {MeshBasicNodeMaterial, type Node} from 'three/webgpu';

declare const neon: GrassField; // the plain of light above

// three reads the emissiveNode of every node material; @types/three declares it on the lit ones only
export const soil = new MeshBasicNodeMaterial() as MeshBasicNodeMaterial & {emissiveNode: Node | null};
const glow = neon.turfGlowNode(positionWorld);
soil.colorNode = neon.turfNode(positionWorld).sub(glow); // taken off here, or it would count twice
soil.emissiveNode = glow;
```

### Light, dusk and haze

`sunAt`, `light`, `finish`, `sunColor` and `shade` mean what they mean for [`Water`](#the-options-of-the-water), so
one set of functions lights the meadow and the lake in it. The lights of the scene do not reach the grass.

- **`setSun(towardsSun)`** turns the light with the day. Below the horizon the grass lies in the `shade`.
- **A low sun leaves level grass mostly in the `shade`.** It is lit by how squarely the sun meets the ground: in full
  from 38° above the horizon on, by four fifths at 27°, by half at 19° and by an eighth at 9°. For an evening that still
  glows, hand `setSun()` a sun of about 27° and paint the one in the sky lower, or keep the true sun and give the
  `shade` a brighter, warmer colour through `setLook()`.
- **`setLook({sunColor, shade, earColor, shine})`** changes the colours of the light while the field stands: a
  dusk, a storm, a flash of lightning. Every frame if you like, it writes uniforms.
- **`light(color, sunlit, position)`** replaces the formula of the light, for a palette or a cel shader. A lamp or
  headlights go in here, by the distance of `position` to them.
- **`finish(color, position)`** has the last word on the blades, for a haze of your own, and takes the place of the
  fog of the scene. `turfNode()` comes without it: put the same function around the colour of the whole ground.
- **`shine`** is how much a gust brightens what it bends. That the two go together is what makes a wind
  visible from afar; 0 turns it off, 2 suits a night.

### The options of a grass field

`new GrassField(options)`, all of them optional:

| option | what it is | default | when to touch it |
| --- | --- | --- | --- |
| `bladeHeight` | the height of a full-grown blade in units | 1 | first of all: the one number that fits the field to the scale of the scene |
| `bladeWidth` | the width of a blade near the camera, in blade heights | 0.021 | 0.012 for stalks, 0.034 for leaves |
| `density` | the blades on a square of one blade height, at the feet of the camera | 420 | 100 to 300 for dry or tall growth |
| `reach` | how far blades grow, in blade heights | 300 | hardly: see what it costs |
| `lean` | how far a blade goes over by itself, in radians from root to tip | 0.33 | 0 a rod, 0.8 withered |
| `bend` | how far a gust bends it, in a breeze and in a storm, in the same radians. No blade goes over farther than 1.75 | `[0.85, 2]` | less for stiff stalks |
| `area` | a rectangle `{x, z, width, depth}` that the grass keeps to, in units, the one length here that is not in blade heights; the turf keeps to it with `bare` | none | a bed, a roof garden |
| `ground` | a height for level ground, or an object with `height(x, z)`, `heightNode(xz)` and, if it has one, `normalNode(xz)` | 0 | hills: the `Terrain` itself |
| `growth` | `(xz) => node`: how high the grass grows, 0 to 1 | 1 | paths, clearings, a shore |
| `color` | `(xz, up) => node`: the colour before any light, `up` 0 at the root to 1 at the tip | a green | always |
| `ears` | `(xz) => node`: the share of the blades with a seed head, 0 to 1 | none | wheat, reeds |
| `earLength` | how much of its stalk a seed head takes, above 0 to 1; the longer, the slimmer | 0.2 | 0.2 a thick ear of wheat, 0.5 a slender panicle of meadow grass, 0.8 a dry blade among green ones |
| `wind` | a `Wind`; without one the blades stand still | none | as soon as the scene has one |
| `tracks` | a `GroundTracks` whose presses and prints lay the blades down | none | whoever walks or drives through it |
| `sunAt` | `(position) => node`: how much of the sun reaches a point of the ground, 0 to 1 | 1 | shadows that lie on the meadow |
| `light` | `(color, sunlit, position) => node`: how a colour is lit | the colour times a mix of `shade` and `sunColor` | a palette, a cel shader, a lamp |
| `finish` | `(color, position) => node`: the last word on the blades, in place of the fog | none | a haze of your own |
| `sunColor` | the light of the sun; a `Color` may be brighter than white | `Color(1.16, 1.08, 0.86)` | the time of day |
| `shade` | the light that is left in the shade | `Color(0.38, 0.56, 0.72)` | the time of day |
| `earColor` | the colour of the seed heads | `'#fbf3cf'` | with `ears` |
| `shine` | how much a gust brightens what it bends | 1 | 0 turns it off, 2 suits a night |

`xz` is the x and z of the world; a node of it is read in the vertex stage of the blades and in the fragment stage of
the ground.

| call | what it does |
| --- | --- |
| `update(camera)` | lays the patches out; once per frame after the camera has moved, and once more before the draw of a second view |
| `turfNode(position, bare)` | the lit colour of the ground, `positionWorld` as a rule; `bare`, a lit colour, shows where the `growth` is 0 and beside the `area` |
| `turfGlowNode(position)` | the part of it brighter than white, for the `emissiveNode` of the ground |
| `quality` | above 0 to 1, written at any time |
| `bladeCount` | the blades of the last `update()` |
| `setSun(towardsSun)` | a `Vector3` of any length; `(−0.4, 1, −0.3)` at first, as for shadows and water |
| `setLook(look)` | `sunColor`, `shade`, `earColor` and `shine` anew; what is left out stays |
| `dispose()` | releases the geometries, the material and a texture |

The field stands in the world, wherever in the scene graph it hangs: a transform on it or on its parents moves
nothing. `visible` and `layers` work as on any object.

### What a grass field refuses

With a message that names the call, and nothing built or changed then:

- `new GrassField()`: a `bladeHeight`, `bladeWidth`, `density` or `reach` that is not above 0 or not finite, a `lean`,
  `bend` or `shine` below 0, an `earLength` that is not above 0 or beyond 1, a side of the `area` that is not above 0, with a `RangeError`; so a
  `density` and `reach` that would take more than a million blades to be kept, with their number.
- A `ground` that is no number and has no `height()` and `heightNode()`, a function that is none or answers no node, a
  `wind` or `tracks` that is none, a colour that is none, with a `TypeError`; a disposed `wind` or `tracks` with an
  `Error`. The functions are called once for it, so a mistake throws here and not as a black material later.
- `quality`: what is not above 0 up to 1, with a `RangeError`.
- `update()`: a camera that is no `PerspectiveCamera`. `turfNode()` and `turfGlowNode()`:
  what is no TSL node, and a disposed field.

### What a grass field costs, and who disposes what

`quality`, above 0 to 1, is the number of blades. The fewer they are, the wider each is, so the meadow stays
closed: at 0.25 the blades near the camera are visibly broader, farther off the difference is hard to find. Set it once for the
machine, or let it follow the frame time in small steps, which the blades follow by growing and shrinking:

```ts check
import type {GrassField} from '@spearwolf/twopoint5d';

/** Call it once per frame with the milliseconds the last frames took on average. */
export function adapt(grass: GrassField, milliseconds: number) {
  if (milliseconds > 18) grass.quality = Math.max(0.15, grass.quality * 0.99);
  else if (milliseconds < 13) grass.quality = Math.min(1, grass.quality * 1.003);
}
```

GPU milliseconds a frame for the meadow of the first recipe with its ground, at 1920 × 1080 under WebGPU, the camera at
eye level; from 20 units up they differ by less than a tenth on the small one:

| | blades drawn | GeForce RTX 4070 Ti | Radeon 610M, a graphics unit inside a CPU |
| --- | --- | --- | --- |
| the ground alone | 0 | 0.4 | 2.1 |
| `quality` 1 | 930 000 | 1.2 to 1.8 | 31 |
| `quality` 0.5 | 470 000 | 0.7 to 1.1 | 18 |
| `quality` 0.25 | 230 000 | 0.5 to 0.8 | 11.5 |

The processor takes 0.2 to 0.5 ms for all of it. Under WebGL 2 the GeForce needs as long. The Radeon stands for a laptop
without a graphics card: start there at 0.25. No phone was measured; take a lower `quality` and a look at the
frame time on the device itself.

- **Vertices are what it costs**, not pixels: the blades are opaque, without an alpha test, and hide what lies behind
  them. At 1280 × 720 the Radeon still takes 22 ms at a `quality` of 1. The `quality` is the control, it counts
  nearly in proportion.
- **`reach`** cuts the far patches off, which are thin already: half of it saves a quarter of the blades and a tenth of
  the time. The blades take on the colour of the ground between a fifth and three fifths of the `reach`, so below about
  150 blade heights those not far from the camera already look flat.
- **A long lens** brings far grass near, so the field thickens there and costs more: a scope of 8° draws a third
  more blades.
- **`bladeCount`** says how many blades the last `update()` handed over.
- **Memory**: 16 bytes for each of some 190 000 blades that all patches share, 3 MB, laid out in about 10 ms as the
  field is built. Nothing is uploaded while the camera moves.
- **In the mirror** of a `Water` the field is drawn once more: `water.unmirrored(grass)` leaves it out.

`dispose()` leaves the ground, the wind and the tracks to you. Take the turf out of the material of the ground, or
dispose that along with it. Afterwards `update()` does nothing.

### What a grass field does not do

- **It holds no single blade.** None can be picked, cut or counted. A mown lane is a texture the `growth` reads, a
  trodden one a `GroundTracks`.
- **It casts no shadow.** The dark feet of the blades and `turfNode()` stand in for it.
- **Blades grow along y.** On a steep slope they stand upright, and walls and ceilings stay bare.
- **A `quality` that jumps** exchanges the blades at once; one that follows in steps does not show.
- **From straight above and far off** it is a green ground: there `turfNode()` does nearly all of it, and a texture would do
  as well.
