import {Group, type Light, type Line, type Mesh, type Object3D, type Points, type Sprite} from 'three/webgpu';
import type {IMap2DTileCoords, IMapTileFactory} from '../map2d/types.js';
import {randomOfSquare} from '../scatter/hash.js';
import {assertFinite} from '../utils/assertFinite.js';
import {assertWholeNumber} from '../utils/assertWholeNumber.js';
import {describeValue} from '../utils/describeValue.js';
import {isRecord} from '../utils/isRecord.js';
import {throwCollected} from '../utils/throwCollected.js';
import {type BudgetWork, PlantingBudget} from './PlantingBudget.js';

const NEW = 'new ObjectSquares()';
const MAKE = 'ObjectSquares';
const ON_FREE = 'ObjectSquare#onFree()';
const DESTROY = 'ObjectSquares#destroyTile()';
const DISPOSE = 'ObjectSquares#dispose()';
const FOCUS = 'ObjectSquares#setFocus()';
const RANDOM_OF = 'ObjectSquares#randomOf()';

/**
 * A square of the ground, as {@link ObjectSquares} hands it to the function that sets down what stands
 * there. Its members may be taken apart: `({x, z, group, random, onFree}) => …`.
 */
export interface ObjectSquare {
  /** The column of the square in the grid of the map. With {@link row} it names the square on every visit. */
  readonly col: number;
  /** The row of the square in the grid of the map. */
  readonly row: number;
  /** Where the square starts on X, its smaller edge: `col · tileWidth` of the map. */
  readonly x: number;
  /** Where the square starts on Z, its smaller edge: `row · tileHeight` of the map. */
  readonly z: number;
  /** The extent of the square on X, the `tileWidth` of the map. */
  readonly width: number;
  /** The extent of the square on Z, the `tileHeight` of the map. */
  readonly depth: number;
  /**
   * Takes the objects of the square, and leaves the scene with it. It stands at the origin of
   * {@link ObjectSquares#root}, so positions are those of the world, not of the square.
   */
  readonly group: Group;
  /**
   * Keeps `undo` for the moment the square goes: the way back for whatever is no object in
   * {@link group} — a collider in an index, a sound that plays, a geometry built for this square alone.
   * Called once, the last one registered first. On a square that is gone already, as after a model
   * that loaded too late, `undo` is called at once.
   *
   * @throws a `TypeError` for what is no function
   */
  readonly onFree: (undo: () => void) => void;
  /**
   * The next random number of the square, from 0 up to but not including 1, in the place of
   * `Math.random()`: the same numbers in the same order each time the square is made, on every machine,
   * worked out from the {@link ObjectSquaresOptions.seed} and the place of the square. So the wreck stands
   * where it stood when the player comes back.
   *
   * The order counts: a draw left out moves all that follow. Draw first, and only then ask what the player
   * changed; and draw before an `await`, not after it. What the square next door draws answers
   * {@link ObjectSquares.randomOf}.
   */
  readonly random: () => number;
}

/** The options of {@link ObjectSquares}. */
export interface ObjectSquaresOptions {
  /** The milliseconds a frame shares with everything else handed the same budget; one of its own, of 3 ms, without it. */
  readonly budget?: PlantingBudget;
  /**
   * A whole number, 0 by default: the {@link ObjectSquare.random} numbers of every square follow from it.
   * Another seed is another world. Two `ObjectSquares` over the same grid take a seed each, or they draw
   * the same numbers and set their things down in the same places. Seeds equal modulo 2^32 are the same.
   */
  readonly seed?: number;
}

// a square the map handed in, with what to undo; undefined once it is freed
interface Square extends ObjectSquare {
  undos: (() => void)[] | undefined;
}

const squareOf = ({x: col, y: row, view}: IMap2DTileCoords, seed: number): Square => {
  const square: Square = {
    col,
    row,
    x: view.left,
    z: view.top,
    width: view.width,
    depth: view.height,
    group: new Group(),
    onFree: (undo) => {
      if (typeof undo !== 'function') throw new TypeError(`${ON_FREE}: undo must be a function, got ${describeValue(undo)}`);
      if (square.undos === undefined) undo();
      else square.undos.push(undo);
    },
    random: randomOfSquare(seed, col, row),
    undos: [],
  };
  return square;
};

// three keeps what it built to draw a mesh until its material or the mesh itself says it is gone, and the clones of a model
// share their material. The event alone, not dispose(), which would release what an InstancedMesh or a BatchedMesh holds.
// Only to what three draws or lights with: a field of the page that hangs in the group would tell its shadow map that it is gone
const letGo = (object: Object3D): void => {
  const {isMesh, isLine, isPoints, isSprite, isLight} = object as Partial<Mesh & Line & Points & Sprite & Light>;
  if (isMesh || isLine || isPoints || isSprite || isLight) object.dispatchEvent({type: 'dispose'} as never);
};

// undoes what was registered, the last one first, and takes the group out; a second call finds nothing to undo
const free = (square: Square, errors: unknown[] | undefined): unknown[] | undefined => {
  const undos = square.undos ?? [];
  square.undos = undefined;
  for (let i = undos.length - 1; i >= 0; i--) {
    try {
      undos[i]!();
    } catch (error) {
      (errors ??= []).push(error);
    }
  }
  square.group.removeFromParent();
  square.group.traverse(letGo);
  return errors;
};

/**
 * Sets down the houses, lamps, colliders and triggers of an endless world square by square, and takes
 * them away again behind the camera: the factory of a `SquareWindow`, or of any `Map2D`, for things that come in ones and twos.
 * (Hundreds of one kind to a square are planted by `FieldSquares`.)
 *
 * The map says which squares of the ground there are; `make` is called once with each, and adds what
 * stands there to its `group`. What is no object goes back through `onFree()`, registered beside the line
 * that made it. When the map takes the square back, both are undone.
 *
 * ```ts
 * const props = new ObjectSquares(
 *   ({x, z, width, depth, group, random, onFree}) => {
 *     for (let i = 0; i < 3; i++) {
 *       const wreck = model.clone();
 *       wreck.position.set(x + width * random(), 0, z + depth * random());
 *       wreck.rotation.y = 2 * Math.PI * random();
 *       group.add(wreck);
 *
 *       const collider = {wreck, aabb: new AABB2(wreck.position.x - 2, wreck.position.z - 2, 4, 4)};
 *       colliders.add(collider);
 *       onFree(() => colliders.remove(collider));
 *     }
 *   },
 *   {budget, seed: 7},
 * );
 * scene.add(props.root);
 *
 * const squares = new SquareWindow(props, {tileSize: 120, view: 900});
 *
 * // once per frame
 * squares.follow(car.x, car.z);
 * budget.update(deltaTime);
 * ```
 *
 * - **Things stay where they are put.** They hang under {@link root}, which only the page moves, and not
 *   under the node of the renderer, which a `RectangularVisibilityArea` moves with the center of the map.
 *   The map itself draws nothing and need not be in the scene.
 * - **The same world on every visit.** `random()` of a square answers the same numbers each time it is made.
 *   What the player changed is the page's to remember, under a name made of `col` and `row`. {@link randomOf}
 *   answers the numbers of any other square, for what crosses the border.
 * - **A frame stays short.** `createTile()` only takes note of a square; the {@link budget} makes them,
 *   one a step, nearest first. Nearest is nearest to the point of {@link setFocus} while one is set, else
 *   to the middle of the squares held: under a `RectangularVisibilityArea` the center of the map. A
 *   square taken back before its turn is never made. Freeing happens in `map.update()`.
 * - **A `make` that throws leaves nothing behind.** What it had set down is undone, the square stays empty
 *   until the map hands it in anew, and the error comes out of the budget's `update()`.
 *   An `onFree()` function that throws in `map.update()` costs more: the map takes it for a broken update,
 *   and its next one gives every square back and has all of them made again.
 * - **Made again**: `map.clearTiles()` has the next `map.update()` give every square back and hand them all
 *   in anew.
 *
 * It owns `root` and the groups, and disposes no geometry, material or texture: clones of a model share
 * them. What the renderer built to draw the objects still in the group goes with the square, but not the textures and buffers
 * an object holds for itself: `onFree(() => mesh.skeleton.dispose())` for a `SkinnedMesh` with a skeleton of its own,
 * `onFree(() => mesh.dispose())` for an `InstancedMesh`. A clone kept for the next
 * square is taken out of the group in `onFree()` and keeps it; one taken out for good, a crate that was collected, has it
 * let go by the page: `crate.traverse((part) => part.dispose())`. After {@link dispose}, `createTile()` answers `undefined`, and every other call does nothing.
 */
export class ObjectSquares implements IMapTileFactory<object> {
  /**
   * Holds the groups of the squares made. Add it to the scene, and move or turn it to move the world: the
   * positions of `make` and the center of the map are in its space. A `Map2D` that is itself moved or
   * turned takes it as a child.
   */
  readonly root = new Group();
  /** The budget the squares are made under: the one handed in, or one of the factory's own of 3 ms. */
  readonly budget: PlantingBudget;

  readonly #make: (square: ObjectSquare) => void;
  readonly #seed: number;
  readonly #work: BudgetWork;
  // the squares the map holds, and those of them that wait to be made
  readonly #squares = new Set<Square>();
  readonly #pending = new Set<Square>();
  #focused = false;
  #focusX = 0;
  #focusZ = 0;
  #disposed = false;

  /**
   * @param make sets down what stands in a square; called once for each, by the budget's `update()`
   * @throws a `TypeError` for a `make` that is no function, for options that are no object and a `budget`
   *   that is no `PlantingBudget`; a `RangeError` for a `seed` that is no whole number
   */
  constructor(make: (square: ObjectSquare) => void, options: ObjectSquaresOptions = {}) {
    if (typeof make !== 'function') {
      throw new TypeError(`${NEW}: make must be a function (square) => void, got ${describeValue(make)}`);
    }
    if (!isRecord(options as unknown)) {
      throw new TypeError(`${NEW}: options must be an object, got ${describeValue(options)}`);
    }
    const {budget, seed = 0} = options;
    if (budget !== undefined && !(budget instanceof PlantingBudget)) {
      throw new TypeError(`${NEW}: options.budget must be a PlantingBudget, got ${describeValue(budget)}`);
    }
    this.#seed = assertWholeNumber(seed, NEW, 'options.seed');
    this.#make = make;
    this.budget = budget ?? new PlantingBudget();
    this.root.name = 'twopoint5d.ObjectSquares';
    const pending = this.#pending;
    this.#work = {
      step: () => this.#makeNext(),
      get settled() {
        return pending.size === 0;
      },
    };
    this.budget.join(this.#work);
  }

  /** Whether {@link dispose} has been called. */
  get isDisposed(): boolean {
    return this.#disposed;
  }

  /** Takes note of the square and answers it at once; the budget's `update()` has it made. `undefined` once disposed. */
  createTile(tileCoords: IMap2DTileCoords): object | undefined {
    if (this.#disposed) return undefined;
    const square = squareOf(tileCoords, this.#seed);
    this.#squares.add(square);
    this.#pending.add(square);
    return square;
  }

  /** Does nothing: a square keeps its place on the grid. */
  updateTile(_tile: object, _tileCoords: IMap2DTileCoords): void {}

  /**
   * Undoes the square: what `make` registered with `onFree()`, the last one first, then its group leaves
   * {@link root}. A square not made yet is never made. Does nothing for an object that is no square of
   * this factory.
   *
   * @throws what the functions of `onFree()` throw, once all of them have run, several as an
   *   `AggregateError`. Out of a `map.update()` it has the next one give back every square and make all of
   *   them again
   */
  destroyTile(tile: object): void {
    const square = tile as Square;
    if (!this.#squares.delete(square)) return;
    this.#pending.delete(square);
    const errors = free(square, undefined);
    if (errors !== undefined) throwCollected(errors, `${DESTROY}: more than one onFree() function threw`);
  }

  /**
   * Sets the point the squares are made from, `x` and `z` in the space of {@link root}: while it is set,
   * the waiting square nearest to it is made first. A rectangle around the camera needs none. Under
   * `CameraBasedVisibility`, whose squares reach to the horizon, call it every frame with the camera's `x`
   * and `z`.
   *
   * @throws a `RangeError` for an `x` or a `z` that is not finite; the focus stays as it was
   */
  setFocus(x: number, z: number): void {
    assertFinite(x, FOCUS, 'x');
    assertFinite(z, FOCUS, 'z');
    if (this.#disposed) return;
    this.#focusX = x;
    this.#focusZ = z;
    this.#focused = true;
  }

  /**
   * The random numbers of any square of the grid, held or not, from the first one on: a function that answers
   * what {@link ObjectSquare.random} answers there, call by call. For what two squares share — a wire from pole
   * to pole, a fence, a pipe, a river —, since the square next door may be made later or not at all:
   *
   * ```ts
   * const poleOf = (row: number, random: () => number) => new Vector3(9 + random(), 8, (row + random()) * 80);
   *
   * const line = new ObjectSquares(({col, row, group, random}) => {
   *   if (col !== 0) return;
   *   const here = poleOf(row, random); // the first thing drawn, in every square
   *   const next = poleOf(row + 1, line.randomOf(col, row + 1));
   *   group.add(wireBetween(here, next));
   * });
   * ```
   *
   * It draws from numbers alone, so it goes on answering after {@link dispose}.
   *
   * @throws a `RangeError` for a `col` or a `row` that is no whole number
   */
  randomOf(col: number, row: number): () => number {
    return randomOfSquare(this.#seed, assertWholeNumber(col, RANDOM_OF, 'col'), assertWholeNumber(row, RANDOM_OF, 'row'));
  }

  /** Clears the point of {@link setFocus}: the squares are made from the middle of those held again. */
  clearFocus(): void {
    this.#focused = false;
  }

  /** Does nothing: the squares are made by the budget's `update()`. */
  update(): void {}

  /** Does nothing: the node travels with the center of the map, and what stands in the world hangs under {@link root}. */
  addToNode(_node: Object3D): void {}

  /** Does nothing, as {@link addToNode}. */
  removeFromNode(_node: Object3D): void {}

  /**
   * Undoes every square, takes {@link root} out of its parent and leaves the budget. The budget, the map
   * and its renderer stay the caller's. A second call does nothing.
   *
   * @throws what the functions of `onFree()` throw, once all of them have run. Several as an `AggregateError`
   */
  dispose(): void {
    if (this.#disposed) return;
    this.#disposed = true;
    this.budget.leave(this.#work);
    let errors: unknown[] | undefined;
    for (const square of this.#squares) errors = free(square, errors);
    this.#squares.clear();
    this.#pending.clear();
    this.root.removeFromParent();
    if (errors !== undefined) throwCollected(errors, `${DISPOSE}: more than one onFree() function threw`);
  }

  // one step of the budget
  #makeNext(): void {
    const square = this.#nearestPending();
    if (square === undefined) return;
    this.#pending.delete(square);
    // in the scene graph before make() fills it: make() may dispose the factory or have the map take the square back
    this.root.add(square.group);
    try {
      this.#make(square);
    } catch (error) {
      throwCollected(free(square, [error])!, `${MAKE}: make(${square.col}, ${square.row}) and what undoes it threw`);
    }
  }

  // the waiting square whose middle lies nearest to the focus, or to the middle of the box of all squares held
  #nearestPending(): Square | undefined {
    let fromX = this.#focusX;
    let fromZ = this.#focusZ;
    if (!this.#focused) {
      let left = Number.POSITIVE_INFINITY;
      let right = Number.NEGATIVE_INFINITY;
      let top = Number.POSITIVE_INFINITY;
      let bottom = Number.NEGATIVE_INFINITY;
      for (const {x, z, width, depth} of this.#squares) {
        left = Math.min(left, x);
        right = Math.max(right, x + width);
        top = Math.min(top, z);
        bottom = Math.max(bottom, z + depth);
      }
      fromX = (left + right) / 2;
      fromZ = (top + bottom) / 2;
    }
    let nearest: Square | undefined;
    let nearestDistance = Number.POSITIVE_INFINITY;
    for (const square of this.#pending) {
      const dx = square.x + square.width / 2 - fromX;
      const dz = square.z + square.depth / 2 - fromZ;
      const distance = dx * dx + dz * dz;
      if (distance < nearestDistance) {
        nearest = square;
        nearestDistance = distance;
      }
    }
    return nearest;
  }
}
