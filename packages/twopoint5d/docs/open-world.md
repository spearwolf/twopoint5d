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

<!-- toc: water -->

<!-- toc: shadows -->

- [Things in an endless world: `ObjectSquares`](#things-in-an-endless-world-objectsquares) — houses, wrecks,
  colliders, triggers and sounds that come with the squares ahead and go with those behind

<!-- toc: ground-tracks -->

<!-- toc: grass-field -->

<!-- section: terrain -->

<!-- section: wind -->

<!-- section: water -->

<!-- section: shadows -->

## Things in an endless world: `ObjectSquares`

How do I spawn and despawn things in a world without an end, and leak none of them? With one function
that says what stands in a square of the ground. `ObjectSquares` calls it for the squares around the
player, a few milliseconds a frame, nearest first, and when a square falls behind it takes back
everything the function set down there: the models, and whatever else you registered beside them — a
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
  Map2D,
  Map2DSpatialHashGrid,
  Map2DTileRenderer,
  ObjectSquares,
  PlantingBudget,
  RectangularVisibilityArea,
} from '@spearwolf/twopoint5d';
import type {Object3D, PerspectiveCamera, Scene} from 'three/webgpu';

declare const display: Display;
declare const scene: Scene;
declare const camera: PerspectiveCamera;
declare const player: {x: number; z: number};
declare const heightAt: (x: number, z: number) => number; // () => 0 on a flat ground
// the parts of a .glb, loaded before the first frame
declare const models: Record<'wreck' | 'crate' | 'station', Object3D>;

const SIZE = 80; // the side of a square, in units of the world

// ── 1. what stands where: worked out from the square alone, so it is the same on every visit ──

/** A number from 0 up to 1, always the same for the same three whole numbers. */
function roll(col: number, row: number, n: number): number {
  let hash = 1; // the seed of the world
  for (const value of [col, row, n]) {
    hash = Math.imul(hash ^ value, 0x85ebca6b);
    hash = Math.imul(hash ^ (hash >>> 13), 0xc2b2ae35);
    hash ^= hash >>> 16;
  }
  return (hash >>> 0) / 2 ** 32;
}

interface Thing {
  id: string;
  kind: keyof typeof models;
  x: number;
  z: number;
  yaw: number;
  radius: number;
}

function thingsOf(col: number, row: number): Thing[] {
  const things: Thing[] = [];
  const x = col * SIZE;
  const z = row * SIZE;
  if (col === 0) {
    // the squares of the road: one thing at most in each quarter, so none stands in another
    for (let i = 0; i < 4; i++) {
      if (roll(col, row, i) < 0.4) continue;
      const crate = roll(col, row, 10 + i) < 0.3;
      things.push({
        id: `${col},${row},${i}`,
        kind: crate ? 'crate' : 'wreck',
        x: x + SIZE * (0.25 + 0.5 * (i & 1)) + 8 * roll(col, row, 20 + i),
        z: z + SIZE * (0.25 + 0.5 * (i >> 1)) + 8 * roll(col, row, 30 + i),
        yaw: 2 * Math.PI * roll(col, row, 40 + i),
        radius: crate ? 0.8 : 2.5,
      });
    }
  } else if (col === 1 && row % 8 === 0) {
    things.push({id: `${col},${row}`, kind: 'station', x: x + SIZE / 2, z: z + SIZE / 2, yaw: 0, radius: 9});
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
  ({col, row, group, onFree}) => {
    for (const thing of thingsOf(col, row)) {
      if (broken.has(thing.id)) continue;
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
  {budget},
);
scene.add(things.root);

const map = new Map2D(); // says which squares there are; it draws nothing and need not be in the scene
map.tileWidth = map.tileHeight = SIZE;
map.visibilitor = new RectangularVisibilityArea(800, 800); // out to 400 units on every side
map.addTileRenderer(new Map2DTileRenderer(things));

// ── 3. the game: pushed out of what blocks the way, and a crate that breaks ──

const near: Collider[] = [];
const reach = new AABB2();

/** The things whose cells of the grid lie within `radius` of the player. */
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
    broken.add(thing.id); // the square comes back without it
    thing.model.removeFromParent(); // and it is gone now
    colliders.remove(thing);
  }
}

display.onRenderFrame(({renderer, deltaTime}) => {
  // … the player moves
  pushOut(0.5);
  map.centerX = player.x;
  map.centerY = player.z;
  map.update(); // hands in the squares ahead, takes back those behind
  budget.update(deltaTime); // sets things down, nearest square first
  renderer.render(scene, camera);
});
```

- **What stands where follows from `col` and `row`.** The function is called again each time a square
  comes back, so everything random in it is worked out from the square — `roll()` above, or the places
  of a [`Scatter`](sprites.md#natural-scattering-scatter), which answers them from a seed. With
  `Math.random()` the wreck is another one after every turn around the block.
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
declare function buildTower(col: number, row: number, width: number, depth: number): BufferGeometry;

const STREET = 14;
const lamps = new Set<Vector3>(); // where a lamp hangs, in the blocks that stand

const city = new ObjectSquares(
  ({col, row, x, z, width, depth, group, onFree}) => {
    const geometry = buildTower(col, row, width - STREET, depth - STREET);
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
scene.add(city.root); // and a Map2D over it, as in the first recipe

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
declare function roll(col: number, row: number, n: number): number; // as in the first recipe
declare function spawnGang(x: number, z: number, onBeaten: () => void): {leave(): void};
declare function openShop(col: number, row: number): void;

const beaten = new Set<string>(); // the gangs that are not coming back

const encounters = new ObjectSquares(
  ({col, row, x, z, width, depth, group, onFree}) => {
    const middleX = x + width / 2;
    const middleZ = z + depth / 2;

    const place = `${col},${row}`;
    if (roll(col, row, 0) < 0.2 && !beaten.has(place)) {
      const gang = spawnGang(middleX, middleZ, () => beaten.add(place));
      onFree(() => gang.leave());
    }

    if (roll(col, row, 1) < 0.1) {
      const shop = {aabb: new AABB2(middleX - 2, middleZ - 2, 4, 4), enter: () => openShop(col, row)};
      triggers.add(shop);
      onFree(() => triggers.remove(shop));
    }

    if (roll(col, row, 2) < 0.3) {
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
  {budget},
);
scene.add(encounters.root); // under a Map2D of its own: gangs within 200 units, houses out to 800
```

A second `ObjectSquares` under a map of its own, with a smaller rectangle and the same budget, keeps what
costs time every frame close to the player while the houses reach to the horizon. An enemy that left its
square on the hunt still belongs to it: have `leave()` hand it over to the chase instead of removing it,
where the chase should go on.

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

### The options of the object squares

`new ObjectSquares(make, {budget})` is a factory for a `Map2DTileRenderer`:

| option | what | default | when to touch it |
| --- | --- | --- | --- |
| `make` | `(square) => void`, called once for every square the map hands in, by the budget's `update()` | — | |
| `budget` | the [`PlantingBudget`](sprites.md#the-time-budget-and-the-order-of-the-squares) that has the squares made | one of its own of 3 ms, `squares.budget` | as soon as fields or a second `ObjectSquares` stand in the scene: hand all of them the same one |

The square handed to `make`; its members may be taken apart, as the recipes do:

| member | |
| --- | --- |
| `col`, `row` | the place of the square in the grid of the map |
| `x`, `z` | where it starts, its smaller edges: `col · tileWidth` and `row · tileHeight` |
| `width`, `depth` | its extent on X and on Z, the `tileWidth` and `tileHeight` of the map |
| `group` | an empty `Group` at the origin of `root`, for the objects of the square |
| `onFree(undo)` | keeps `undo` for the moment the square goes; called once, the last one registered first |

The members of `ObjectSquares`:

| member | |
| --- | --- |
| `root` | the `Group` with the squares made; add it to the scene. Moved or turned, it moves the world, and the center of the map is in its space. A `Map2D` that is itself moved or turned takes it as a child |
| `budget` | the budget the squares are made under; one of its own wants its `update()` called by you |
| `setFocus(x, z)` | the point nearest is measured from, in the space of `root`. A rectangle around the player needs none. Under `CameraBasedVisibility` call it every frame with the camera's `x` and `z`; its squares reach to the horizon, and without a focus those in the middle of the view come first |
| `clearFocus()` | back to the middle of the squares held |
| `dispose()` | undoes every square, takes `root` out of the scene and leaves the budget |

What belongs to the map:

- **The size of a square** is `tileWidth` × `tileHeight`; the two may differ. Large enough that a frame
  sets down a handful of things at once and not a hundred, small enough that the rectangle holds tens of
  squares and not thousands: 50 to 200 units for a walk or a drive.
- **`xOffset` and `yOffset` stay 0.** They do not show in the tiles of a map, so a square cannot know them.
- **The world made anew** — another seed, another day: `map.clearTiles()`, and the next `map.update()` takes
  every square back and hands them all in again.

### What the object squares refuse, and when something throws

| call | refused | error |
| --- | --- | --- |
| `new ObjectSquares()` | a `make` that is no function, options that are no object, a `budget` that is no `PlantingBudget` | `TypeError` |
| `onFree()` | what is no function | `TypeError` |
| `setFocus()` | an `x` or a `z` that is not finite; the focus stays as it was | `RangeError` |

- **A `make` that throws leaves nothing behind.** What it had set down up to there is undone, objects and
  `onFree()` alike. The error comes out of `budget.update()` once the frame's other work is done, the
  other squares go on in the next frame, and the square stays empty until the map hands it in anew.
- **An `onFree()` function that throws keeps none of the others from running.** The error comes out of the
  `map.update()` that took the square back, or of `dispose()`; several come as an `AggregateError`.

### What object squares cost, and who disposes what

Measured in Node 24 on a desktop CPU, a square with five clones of a model of six meshes and their five
colliders:

| | |
| --- | --- |
| a square made | 0.14 ms, nearly all of it `clone()`: about 20 squares fit into the 3 ms of a frame |
| a frame in which no square comes or goes | under 0.001 ms, and nothing allocated |
| every square of 121 taken back and 121 new ones noted, in one `map.update()` | 0.6 ms |
| the search for the nearest square, per square made, among 3 700 held | 0.02 ms |

What stands costs what three.js takes for it: it walks every object of the scene in every frame, 0.3 ms for
the 4 200 of those 121 squares and 9 ms for the 33 000 of 961, and draws each mesh in a call of its own.
Where the same model stands in the hundreds, an
[`ImpostorField`](sprites.md#fields-of-your-own-models-impostorfield) under `FieldSquares` draws it in a few
calls.

`ObjectSquares` owns `root` and the groups. It disposes no geometry, no material and no texture, since the
clones of a model share them: the first square left behind would take them from all the others. What was
built for one square alone goes through its `onFree()`. The budget, the map and its renderer stay yours:

```ts check
import type {Map2D, Map2DTileRenderer, ObjectSquares} from '@spearwolf/twopoint5d';

declare const map: Map2D;
declare const renderer: Map2DTileRenderer;
declare const things: ObjectSquares;

things.dispose(); // undoes every square; afterwards every call does nothing
renderer.dispose();
map.dispose();
// then the models the clones were made of: their geometries, materials and textures
```

<!-- section: ground-tracks -->

<!-- section: grass-field -->
