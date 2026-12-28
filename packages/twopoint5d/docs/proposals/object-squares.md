# Proposal: object squares — things that stand on an endless ground, a few to a square

Status: **implemented** — `PlantingBudget#join()` and `leave()` with `BudgetWork`, documented in the
guide `sprites.md`, "The time budget and the order of the squares", and held by `PlantingBudget.spec.ts`.
`ObjectSquares` with `ObjectSquare` and `ObjectSquaresOptions`, documented in the
guide `open-world.md`, "Things in an endless world: `ObjectSquares`", and held by `ObjectSquares.spec.ts`.
The lookbook demo `shieldmaiden-ride` sets its stones, targets, fences, longhouses and ships down with it
(`Finds.ts`).

Where the build differs from the draft, and what it settled:

- **The square may be taken apart**: `({col, row, group, onFree}) => …` works, `onFree` being a function of
  the square and not a method that needs it as `this`. Every factory function a page writes does so.
- **The square brings its dice**: `random()`, bound like `onFree`, and the option `seed`, a whole number, 0 by
  default and never drawn, since the world would change with a reload. The draft left what stands where to the
  page; every recipe then needed a hash of its own, and the first one written for the guide gave two seeds the
  same world with its columns in another order. The hash mixes seed, column, row and draw one after the other
  (`randomOfSquare()` in `src/scatter/hash.ts`). `hash2()` of the scatter is not used: it answers the same for
  the cells (1, 1) and (−1, −1), where most worlds start. The numbers are part of a page's save game, so a spec
  pins some of them. A sequence brings a rule along, which the guide states: draw first, then ask what changed.
- **`randomOf(col, row)` answers the dice of any square.** What two squares share, a wire, a fence, a river, has to
  come out alike on both sides, while the other square may not be made yet. The first page with a line of poles
  wrote a hash of its own for it. It stands on the factory and not on the square: a page also asks from outside.
- **An `onFree()` that throws in `map.update()` costs every square**, since `Map2DTileStreamer` clears its tiles
  after an update that threw; the guide says so. `FieldSquares` goes the same way.
- **`x` and `z` of a square are its smaller edges**, as `left` and `top` of its tile, not its middle.
- **`xOffset` and `yOffset` of the map stay 0**, as for `FieldSquares`: a visibilitor leaves them out of the
  `view` of a tile, so the square cannot know them. The guide says so; nothing can check it.
- **A step that throws ends the steps of its frame**, whichever square failed, since `PlantingBudget` gives a
  failing work no further step; the other squares go on in the next frame.
- **`map.clearTiles()`** is the call the guide names to have the world made again, not that of the renderer:
  it is the page's own object, and the next `map.update()` does both halves.
- **The search for the nearest square is not shared with `FieldSquares`.** The two measure in different units —
  whole squares there, the units of the world here, where a square may be wider than deep — and skip by
  different rules (the states of a dissolve there, a set of the waiting ones here). What is left in common
  is a loop that keeps the smallest distance.
- **A lamp per square is warned against, with numbers.** three.js 0.188 hashes the id of every light of the
  scene into the lit materials, so a light that comes, goes, is hidden or is swapped has all of them built
  anew: 80 to 850 ms for the frame, against 4 to 5 ms for a light that moves. The guide shows a fixed set of
  lights that travel to the nearest lamps, and names the `DynamicLighting` of three.js as the other way.

- **The renderer lets go of what stood in a square.** three.js 0.188 keeps the render object of a mesh, with its uniform
  buffers, until the material or the mesh fires `dispose`; removed from the scene and with a disposed geometry it stays. A
  drive to and fro over the same land grew by some 2 000 buffers a lap in `dead-mile`. So the event is sent to every object
  still in the group that three draws or lights with, once the `onFree()` functions have run: not to a field of the page,
  which would tell its `GroundShadowMap` that it is gone, and the event alone, since `dispose()` of an `InstancedMesh` would
  release what the page may use again. A clone kept for the next square is taken out of the group in `onFree()` and keeps
  its buffers. `open-world-memory.test.js` walks to and fro over every block and holds the counts.
- **`SquareWindow`** takes the scaffold every page wrote around it and around `FieldSquares`: a `Map2D`, a square
  `RectangularVisibilityArea`, a `Map2DTileRenderer` for each factory. It is named by the words of a level of a `Terrain`,
  `tileSize`, `view` and `follow(x, z)`, owns the map and not the factories, and hands the map out.
- **`isDisposed`** is public on every block of an open world, and an argument that is refused before `dispose()` is refused
  after it as well, as `resource-lifecycle.md` asks. `disposed-blocks.spec.ts` holds it for all of them.

## 1. Goal

`FieldSquares` plants an endless field: hundreds of sprites or impostors of one kind to a square. What else
stands on such a ground comes in ones and twos — a longhouse, a lamp, a trigger, a wall nobody rides through —
and has no factory of the library. A page writes an `IMapTileFactory` of its own for it: four of its members
stay empty, the work of a square lands in one frame, and there is a trap. The content of a factory is meant for
the node of its renderer, and under a `RectangularVisibilityArea` that node travels with the center of the map:
things set down in world coordinates float off as the rider rides on. `shieldmaiden-ride` had flying stones and
targets that way until each of its factories got a group of its own.

`ObjectSquares` is that factory: a function that sets down what stands in a square, and the square's own list
of what to undo when the map takes it back.

What a reader should take away in one line, and what the catalog entry leads with: *`ObjectSquares` sets down
the houses, lamps and colliders of an endless world square by square, and takes them away again behind you.*

The measures of the goal:

- a page sets models down on an endless ground with one function and no class of its own;
- a thing stands where it was put, wherever the center of the map goes;
- whatever a square registered is gone with it, also when setting it down failed halfway;
- squares, fields and the page's own work share the milliseconds of one `PlantingBudget`.

## 2. Concepts

### 2.1 A square and its things

The map hands in a square; the budget has it made, nearest first; the map takes it back. The page's `make` gets
the square with an empty group and adds what stands there. **Positions are those of the world the page thinks
in**, not relative to the square: the groups stand at the origin of `root`, and `root` is moved by nobody but
the page. So the place a function answers for a tree and the place it answers for a house are the same numbers.

### 2.2 What is no `Object3D`

A collider, a target an arrow can hit, an entry in a list of ships that rock on the swell: the page adds it
where it keeps such things and tells the square how to take it away, `square.onFree(undo)`. Making and undoing
stand side by side in the code, and what was registered before an error is undone like the rest. One function
for the making and another for the freeing would need a value to carry between them, and a `make` that threw
would have answered none.

### 2.3 Work of the page's own in the budget

A `PlantingBudget` that shares its milliseconds among the `FieldSquares` handed to it, and among nothing else, is not enough. A page that works out a land and a far country beside its plants would keep a clock for each,
and a frame that brings all three would pay all three. The budget
takes any work that comes in steps: the squares of this proposal, the tiles of a `Terrain`
([`terrain.md`](terrain.md) §4), a path-finding of the page.

## 3. API

```ts
const finds = new ObjectSquares(
  (square) => {
    for (const {name, x, z, yaw, radius} of findsOf(square.col, square.row)) {
      const model = models.getObjectByName(name)!.clone();
      model.position.set(x, heightAt(x, z), z);
      model.rotation.y = yaw;
      square.group.add(model);

      const collider = obstacles.add(x, z, radius);
      square.onFree(() => obstacles.remove(collider));
    }
  },
  {budget},
);
scene.add(finds.root);

const squares = new SquareWindow(finds, {tileSize: 160, view: 1100});

// once per frame
squares.follow(rider.x, rider.z);
budget.update(delta);
```

- **`new ObjectSquares(make, {budget, seed})`**, an `IMapTileFactory` of `Map2D`. Without a `budget` it has one of
  its own, of 3 ms, as `FieldSquares` has.
- **The square** handed to `make`: `col` and `row` in the grid of the map; `x`, `z`, `width` and `depth`, the
  ground it covers, `x` and `z` its smaller edges; `group`, empty; `random()`; `onFree(undo)`. The sizes are the map's, so
  there is no size to keep in step with it.
- **`root`**, a `Group` with the groups of the squares made. The page adds it to its scene, or to the map where
  the map itself is moved or turned: the node that travels belongs to the renderer, not to the map.
- **`setFocus(x, z)`**, **`clearFocus()`**: the point nearest is measured from, with the meaning and the default
  of `FieldSquares#setFocus()`.
- **`dispose()`** frees every square, takes `root` out of its parent and leaves the budget.

```ts
interface BudgetWork {
  /** One step; it may look at `deadline`, a time of `performance.now()`, to cut a longer one short. */
  step(deadline: number): void;
  /** Whether nothing waits. */
  readonly settled: boolean;
}

budget.join(work);
budget.leave(work);
```

- **`PlantingBudget#join(work)`**: `update()` calls `step()` while the work is not settled and the milliseconds
  last. The clock is the budget's, so a page writes none. `settled` of the budget counts the work in.
- The name `PlantingBudget` stays: it is published, and planting is still what most of it goes into.

## 4. How it works

- **Handed in and taken back.** `createTile()` notes the square and answers it at once, never
  `noTileCapacity`; the budget makes one square a step. A square taken back before its turn is never made, and
  `make` never hears of it. A square freed calls its `onFree` functions, the last one registered first, and then
  its group leaves `root`.
- **Late to its own square.** A `make` may start something that ends later, the loading of a model. An
  `onFree()` called on a square already freed calls its function at once, so what arrives too late is undone;
  what is added to its group by then is seen by nobody.
- **When something throws.** An error of `make` frees what the square holds so far, group and `onFree`, leaves
  the square empty until the map hands it in anew, and comes out of `budget.update()` once the frame's other
  work is done, as an error of `FieldSquares` does. An `onFree` that throws keeps no other from running;
  `destroyTile()` and `dispose()` throw what was collected, several as an `AggregateError`.
- **The budget and its works.** Each public work is wrapped in the internal form the fields use, which also
  advances their dissolves. The works take turns going first, as they do now. One whose step throws gets no
  further step in that frame, since a step that keeps failing would fill it with errors.
- **Who uses which form.** `ObjectSquares` and `Terrain` join by the public `join()`, as a page would;
  `FieldSquares` keeps the internal one for its dissolves. A second square of `ObjectSquares` therefore waits a
  frame when the one before it fails.
- **Made again.** There is no `replant()`: nothing here dissolves, and `Map2D#clearTiles()` already
  gives every square back and has the next `map.update()` hand them all in again.

### 4.1 Who owns what

`ObjectSquares` owns `root` and the groups. It disposes no geometry, no material and no texture: clones of a
model share them, and the first square left behind would take them from all others. What a `make` builds for one
square alone it disposes itself: `square.onFree(() => geometry.dispose())`. The budget and the map stay the
caller's.

## 5. Module, refusals

`src/fields/`, beside `FieldSquares` and `PlantingBudget`, whose rules it shares, re-exported through its
`public-api.ts`.

Refused, in the words of the library's rules (`AGENTS.md`, "Error and warning messages"):

- `new ObjectSquares()`: a `make` that is no function; options that are no object; a `budget` that is no
  `PlantingBudget`;
- `new ObjectSquares()`: a `seed` that is no whole number;
- `onFree()`: what is no function;
- `setFocus()`: coordinates that are not finite; the focus stays as it was;
- `PlantingBudget#join()`: what has no `step()` or no `settled` that is `true` or `false`. A work that joined
  already does nothing, and so does `leave()` for one that did not.

After `dispose()`, `createTile()` answers `undefined`, and every other call does nothing.

## 6. Approaches considered

- **A recipe for an `IMapTileFactory` of one's own.** It exists as the catalog's "Tiles that are no sprites",
  and it leads into the trap of §1. The empty members, the budget and the freeing after an error
  are the same in every such factory.
- **Another mode of `FieldSquares`.** Its handles, places, species and dissolves mean nothing to a house.
- **A `make` that answers its things as a list**, for the factory to add and remove. It leaves the collider and
  the entry in the page's list without a way to go.

Chosen: a function per square with `onFree()` beside each thing it sets down (§2.2).

## 7. Phases

| phase | what | done when |
| --- | --- | --- |
| **A** — the budget | `join()`, `leave()`, `BudgetWork`; guide, specs | a work of the page and a `FieldSquares` take turns within one budget |
| **B** — `ObjectSquares` | the factory, `root`, the focus; guide section with the recipe of §9, catalog entry, skill, specs | the measures of §1 hold in the specs |
| **C** — the demo, built | `Finds.ts` onto it, under the budget of the plants | its spec, which rides to four places and checks that everything stands on the ground, passes with the factory's code gone |

Phase A serves `Terrain` as well: whichever of the two proposals is built first brings it. The far country of
the demo is a level of its `Terrain` (`terrain.md` §2.3) and needs no `ObjectSquares`.

## 8. Tests

- Specs, all without a renderer: a thing keeps its world position while the center of the map moves; one square
  a step, nearest to the middle, then to a focus; a square taken back before its turn is never made; a `make`
  that throws after its second thing leaves neither; `onFree` in reverse order, all of them although one throws,
  and at once on a square already freed; the numbers of `random()`, a few of them pinned, the same on a
  return, apart for opposite squares and for two seeds; a `make` or an `onFree` that disposes the factory; `clearTiles()` makes
  every square again; a work whose step throws lets the others go on, and one that joins or leaves during
  `update()`; `settled`; every refusal of §5; no allocation of a frame in which nothing waits.
- No browser test: it draws nothing.

## 9. Agent package

- **Catalog**: an entry for `ObjectSquares`, "Good for" houses, props, lamps, triggers and colliders of an endless
  world; "Not for" hundreds of one kind to a square (`FieldSquares`), a level loaded in one piece. The entry on
  tile map parts of one's own names it first for objects.
- **Guide and skill**: the recipe sets down houses that block the way. The circles lie in a
  `Map2DSpatialHashGrid`, each with the `aabb` around it; `findWithin(aabb, out)` answers those near the
  walker, and a dozen lines push it out of them. The demo's `Obstacles.ts` does the same with its trunks and
  stones.

## 10. Not built, and why

- **A collider or an obstacle class.** The index is there (§9), and how a body is pushed out is the game's.
- **A `make` that answers a promise.** The budget measures work on this thread, and waiting is none; §4 covers a
  model that comes late. Models are better loaded before the first square asks for them.
- **Growing in and out.** Set the view wide enough, or in the haze.
- **Instancing equal models.** Beyond a few dozen of a kind, a field is the answer.

## 11. Left to the builder

Nothing is open; how the two questions of the draft were settled stands under the status line: the warning
about a lamp per square, and the search for the nearest square.
