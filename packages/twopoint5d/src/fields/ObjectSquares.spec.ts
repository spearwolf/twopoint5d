import {BoxGeometry, Mesh, MeshBasicNodeMaterial, Object3D, PerspectiveCamera, Scene, Vector3, InstancedMesh} from 'three/webgpu';
import {afterEach, beforeEach, describe, expect, expectTypeOf, test, vi} from 'vitest';

import {AABB2} from '../map2d/AABB2.js';
import {CameraBasedVisibility} from '../map2d/CameraBasedVisibility.js';
import {noTileCapacity} from '../map2d/constants.js';
import {Map2D} from '../map2d/Map2D.js';
import {Map2DTileCoords} from '../map2d/Map2DTileCoords.js';
import {Map2DTileRenderer} from '../map2d/Map2DTileRenderer.js';
import {RectangularVisibilityArea} from '../map2d/RectangularVisibilityArea.js';
import {defineSprite} from '../sprites/defineSprite.js';
import {BillboardPlacement} from '../sprites/features/BillboardPlacement.js';
import {InstancePosition} from '../sprites/features/InstancePosition.js';
import {QuadSize} from '../sprites/features/QuadSize.js';
import {QuadBase} from '../sprites/SpriteBase.js';
import {FieldSquares} from './FieldSquares.js';
import {type ObjectSquare, ObjectSquares} from './ObjectSquares.js';
import {PlantingBudget} from './PlantingBudget.js';
import {SpriteField} from './SpriteField.js';

// the clock of performance.now(), advanced only by the work under test
let clock = 0;

beforeEach(() => {
  clock = 0;
  vi.spyOn(performance, 'now').mockImplementation(() => clock);
});

afterEach(() => {
  vi.restoreAllMocks();
});

const tile = (col: number, row: number, width = 10, depth = 10) =>
  new Map2DTileCoords(col, row, new AABB2(width * col, depth * row, width, depth));

const errorOf = (fn: () => unknown): Error => {
  try {
    fn();
  } catch (error) {
    return error as Error;
  }
  throw new Error('errorOf: nothing was thrown');
};

const expectRefusal = (fn: () => unknown, type: new (...args: never[]) => Error, message: string) => {
  const error = errorOf(fn);
  expect(error).toBeInstanceOf(type);
  expect(error.message).toBe(message);
};

const key = ({col, row}: ObjectSquare) => `${col},${row}`;

/** A map of squares of 10 around its center, 3 × 3 of them while the center lies in the middle of a square. */
const mapOf = (squares: ObjectSquares) => {
  const map = new Map2D();
  map.tileWidth = map.tileHeight = 10;
  map.visibilitor = new RectangularVisibilityArea(20, 20);
  const renderer = new Map2DTileRenderer(squares);
  map.addTileRenderer(renderer);
  const moveTo = (x: number, z: number) => {
    map.centerX = x;
    map.centerY = z;
    map.update();
    squares.budget.update(0);
  };
  return {map, renderer, moveTo};
};

/** Squares that note each make() in `made`; a step takes `cost` ms. */
const noting = (budget: PlantingBudget, cost = 0) => {
  const made: string[] = [];
  const squares = new ObjectSquares(
    (square) => {
      clock += cost;
      made.push(key(square));
    },
    {budget},
  );
  return {squares, made};
};

describe('ObjectSquares', () => {
  test('hands make() the square: its place in the grid, the ground it covers and an empty group', () => {
    const seen: ObjectSquare[] = [];
    const squares = new ObjectSquares((square) => {
      expect(square.group.children).toHaveLength(0);
      expect(square.group.parent).toBe(squares.root);
      seen.push(square);
    });
    squares.createTile(tile(-2, 3, 40, 25));
    squares.budget.update(0);
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({col: -2, row: 3, x: -80, z: 75, width: 40, depth: 25});
    expectTypeOf(squares.createTile).returns.toEqualTypeOf<object | undefined>();
  });

  test('a thing keeps its world position while the center of the map moves', () => {
    const scene = new Scene();
    const lamp = new Object3D();
    const squares = new ObjectSquares(({col, row, group}) => {
      if (col !== 0 || row !== 0) return;
      lamp.position.set(7, 1, 3);
      group.add(lamp);
    });
    const {map, renderer, moveTo} = mapOf(squares);
    scene.add(squares.root, map);

    const at = new Vector3();
    for (const [x, z] of [
      [5, 5],
      [9, 2],
      [14, 14],
    ] as const) {
      moveTo(x, z);
      scene.updateMatrixWorld(true);
      expect(lamp.getWorldPosition(at).toArray()).toEqual([7, 1, 3]);
      // what hangs under the node of the renderer would have moved by this
      expect(renderer.node.position.x).toBe(-x);
    }
    expect(renderer.node.children).toHaveLength(0);
  });

  test('a square left behind goes with its group and what it registered, and is made anew on the return', () => {
    const colliders = new Set<string>();
    const squares = new ObjectSquares((square) => {
      square.group.add(new Object3D());
      colliders.add(key(square));
      square.onFree(() => colliders.delete(key(square)));
    });
    const {moveTo} = mapOf(squares);
    moveTo(5, 5);
    expect(colliders.size).toBe(9);
    expect(colliders.has('-1,0')).toBe(true);
    expect(squares.root.children).toHaveLength(9);

    moveTo(1005, 5);
    expect(colliders.size).toBe(9);
    expect(colliders.has('-1,0')).toBe(false);
    expect(squares.root.children).toHaveLength(9);

    moveTo(5, 5);
    expect(colliders.has('-1,0')).toBe(true);
    expect(colliders.size).toBe(9);
  });

  test('one square a step, nearest to the middle of the squares held first', () => {
    const {squares, made} = noting(new PlantingBudget(1), 1);
    for (let row = 0; row < 5; row++) for (let col = 0; col < 5; col++) squares.createTile(tile(col, row));
    expect(made).toEqual([]);
    squares.budget.update(0);
    expect(made).toEqual(['2,2']);
    for (let i = 0; i < 4; i++) squares.budget.update(0);
    expect(made.slice(1).sort()).toEqual(['1,2', '2,1', '2,3', '3,2']);
    expect(squares.budget.settled).toBe(false);
    for (let i = 0; i < 20; i++) squares.budget.update(0);
    expect(made).toHaveLength(25);
    expect(squares.budget.settled).toBe(true);
  });

  test('nearest is measured in the units of the world, whatever the sides of a square', () => {
    const {squares, made} = noting(new PlantingBudget(1), 1);
    for (const [col, row] of [
      [0, 0],
      [1, 0],
      [0, 2],
    ] as const) {
      squares.createTile(tile(col, row, 100, 10));
    }
    squares.setFocus(50, 5);
    for (let i = 0; i < 3; i++) squares.budget.update(0);
    expect(made).toEqual(['0,0', '0,2', '1,0']);
  });

  test('nearest to the focus while one is set, to the middle again once it is cleared', () => {
    const {squares, made} = noting(new PlantingBudget(1), 1);
    for (let row = 0; row < 5; row++) for (let col = 0; col < 5; col++) squares.createTile(tile(col, row));
    squares.setFocus(44, 46);
    squares.budget.update(0);
    squares.clearFocus();
    squares.budget.update(0);
    expect(made).toEqual(['4,4', '2,2']);
  });

  test('under a CameraBasedVisibility with the focus on the camera its own square comes first, and a thing stays where it is put', () => {
    const made: string[] = [];
    const lamp = new Object3D();
    const squares = new ObjectSquares(
      (square) => {
        clock += 1;
        made.push(key(square));
        if (key(square) !== '4,-1') return;
        lamp.position.set(207, 6, -10);
        square.group.add(lamp);
      },
      {budget: new PlantingBudget(1)},
    );
    // looks straight ahead and down, so the ground at its foot is in view
    const camera = new PerspectiveCamera(120, 1, 0.1, 400);
    const map = new Map2D();
    map.tileWidth = map.tileHeight = 50;
    map.visibilitor = new CameraBasedVisibility(camera);
    map.addTileRenderer(new Map2DTileRenderer(squares));
    const scene = new Scene();
    scene.add(map, squares.root);

    const at = new Vector3();
    for (const z of [-5, -8, -30]) {
      camera.position.set(205, 20, z);
      camera.lookAt(205, 0, z - 20);
      camera.updateMatrixWorld();
      map.update();
      squares.setFocus(camera.position.x, camera.position.z);
      squares.budget.update(0);
      if (z === -5) expect(made).toEqual(['4,-1']);
      scene.updateMatrixWorld(true);
      expect(lamp.getWorldPosition(at).toArray()).toEqual([207, 6, -10]);
    }
  });

  test('a square taken back before its turn is never made', () => {
    const {squares, made} = noting(new PlantingBudget(1));
    const square = squares.createTile(tile(0, 0));
    expect(square).toBeTypeOf('object');
    expect(square).not.toBe(noTileCapacity);
    squares.destroyTile(square!);
    expect(squares.budget.settled).toBe(true);
    squares.budget.update(0);
    expect(made).toEqual([]);
    expect(squares.root.children).toHaveLength(0);
  });

  test('destroyTile() passes over what is no square of its own', () => {
    const {squares, made} = noting(new PlantingBudget(1));
    const other = noting(new PlantingBudget(1)).squares.createTile(tile(0, 0))!;
    squares.createTile(tile(1, 0));
    squares.destroyTile({});
    squares.destroyTile(other);
    squares.budget.update(0);
    expect(made).toEqual(['1,0']);
  });

  describe('onFree()', () => {
    const undone = (count: number, throwing: number[] = []) => {
      const log: number[] = [];
      const squares = new ObjectSquares(({onFree}) => {
        for (let i = 0; i < count; i++) {
          onFree(() => {
            log.push(i);
            if (throwing.includes(i)) throw new Error(`undo ${i}`);
          });
        }
      });
      const square = squares.createTile(tile(0, 0))!;
      squares.budget.update(0);
      return {squares, square, log};
    };

    test('runs the functions once, the last one registered first, and only when the square goes', () => {
      const {squares, square, log} = undone(3);
      expect(log).toEqual([]);
      squares.destroyTile(square);
      squares.destroyTile(square);
      squares.dispose();
      expect(log).toEqual([2, 1, 0]);
    });

    test('one that throws keeps no other from running, and the group is gone all the same', () => {
      const {squares, square, log} = undone(3, [1]);
      expect(() => squares.destroyTile(square)).toThrow('undo 1');
      expect(log).toEqual([2, 1, 0]);
      expect(squares.root.children).toHaveLength(0);
    });

    test('several that throw come out as one AggregateError, of destroyTile() and of dispose()', () => {
      const first = undone(3, [0, 2]);
      const error = errorOf(() => first.squares.destroyTile(first.square)) as AggregateError;
      expect(error).toBeInstanceOf(AggregateError);
      expect(error.message).toBe('ObjectSquares#destroyTile(): more than one onFree() function threw');
      expect(error.errors.map(({message}: Error) => message)).toEqual(['undo 2', 'undo 0']);

      const second = undone(2, [0, 1]);
      const disposed = errorOf(() => second.squares.dispose());
      expect(disposed).toBeInstanceOf(AggregateError);
      expect(disposed.message).toBe('ObjectSquares#dispose(): more than one onFree() function threw');
      expect(second.log).toEqual([1, 0]);
    });

    test('on a square that is gone already, the function runs at once', () => {
      let late: ObjectSquare | undefined;
      const squares = new ObjectSquares((square) => {
        late = square;
      });
      const square = squares.createTile(tile(0, 0))!;
      squares.budget.update(0);
      squares.destroyTile(square);
      const undo = vi.fn();
      late!.onFree(undo);
      expect(undo).toHaveBeenCalledTimes(1);
    });

    test('refuses what is no function', () => {
      const squares = new ObjectSquares(({onFree}) => onFree('gone' as unknown as () => void));
      squares.createTile(tile(0, 0));
      expectRefusal(() => squares.budget.update(0), TypeError, 'ObjectSquare#onFree(): undo must be a function, got "gone"');
    });
  });

  test('an onFree() that throws in map.update() has the next one make every square again', () => {
    let broken = true;
    const made: string[] = [];
    const squares = new ObjectSquares((square) => {
      made.push(key(square));
      square.onFree(() => {
        if (broken) throw new Error('undo');
      });
    });
    const {map, moveTo} = mapOf(squares);
    moveTo(5, 5);
    map.centerX = 15;
    expect(() => map.update()).toThrow();
    broken = false;
    made.length = 0;
    map.update();
    expect(squares.root.children).toHaveLength(0);
    squares.budget.update(0);
    expect(made).toHaveLength(9);
  });

  describe('random()', () => {
    /** The first `count` numbers of the square (col, row), drawn as a page does that takes the square apart. */
    const draws = (col: number, row: number, options: {seed?: number} = {}, count = 3) => {
      const numbers: number[] = [];
      const squares = new ObjectSquares(({random}) => {
        for (let i = 0; i < count; i++) numbers.push(random());
      }, options);
      squares.createTile(tile(col, row));
      squares.budget.update(0);
      return numbers;
    };

    test('answers these very numbers: a saved game counts on them', () => {
      expect(draws(0, 0)).toEqual([0.5313053897116333, 0.7088603836018592, 0.8005346998106688]);
      expect(draws(-3, 7)).toEqual([0.9116903860121965, 0.4853404168970883, 0.5898890614043921]);
      expect(draws(1, 1, {seed: 42})).toEqual([0.12266128696501255, 0.7805941819678992, 0.4525310138706118]);
    });

    test('answers the same numbers when the square comes back', () => {
      const drawn = new Map<string, number[]>();
      let visits = 0;
      const squares = new ObjectSquares(({col, row, random}) => {
        const numbers = [random(), random(), random()];
        const before = drawn.get(`${col},${row}`);
        if (before !== undefined) {
          visits++;
          expect(numbers).toEqual(before);
        }
        drawn.set(`${col},${row}`, numbers);
      });
      const {moveTo} = mapOf(squares);
      moveTo(5, 5);
      moveTo(1005, 5);
      moveTo(5, 5);
      expect(drawn.size).toBe(18);
      expect(visits).toBe(9);
    });

    test('tells opposite squares, neighbours and seeds apart, and stays from 0 up to 1', () => {
      const first = new Set<number>();
      for (let col = -20; col < 20; col++) for (let row = -20; row < 20; row++) first.add(draws(col, row, {}, 1)[0]!);
      expect(first.size).toBe(1600);
      for (const number of first) expect(number >= 0 && number < 1).toBe(true);
      const mean = [...first].reduce((sum, number) => sum + number, 0) / first.size;
      expect(Math.abs(mean - 0.5)).toBeLessThan(0.03);

      expect(draws(1, 1)).not.toEqual(draws(-1, -1));
      // a seed XORed with the column would give seed 1 the columns of seed 2 in another order
      expect(draws(5, 1, {seed: 1})).not.toEqual(draws(5 ^ 3, 1, {seed: 2}));
      expect(draws(5, 1, {seed: 2 ** 32 + 1})).toEqual(draws(5, 1, {seed: 1}));
      expect(draws(5, 1, {seed: -1})).not.toEqual(draws(5, 1, {seed: 1}));
    });

    test('a seed that is no whole number is refused', () => {
      for (const [seed, shown] of [
        [0.5, '0.5'],
        [Number.NaN, 'NaN'],
        [Number.POSITIVE_INFINITY, 'Infinity'],
        ['7', '"7"'],
        [null, 'null'],
      ] as const) {
        expectRefusal(
          () => new ObjectSquares(() => {}, {seed: seed as number}),
          RangeError,
          `new ObjectSquares(): options.seed must be a whole number, got ${shown}`,
        );
      }
    });
  });

  describe('randomOf()', () => {
    test('answers what random() answers in that square, from its first number on, on every call', () => {
      const drawn = new Map<string, number[]>();
      const squares = new ObjectSquares(
        ({col, row, random}) => {
          drawn.set(`${col},${row}`, [random(), random(), random()]);
        },
        {seed: 7},
      );
      const ahead = squares.randomOf(1, -1);
      const first = ahead(); // before the square is made
      mapOf(squares).moveTo(5, 5);
      expect(drawn.size).toBe(9);
      for (const [name, numbers] of drawn) {
        const [col, row] = name.split(',').map(Number) as [number, number];
        const random = squares.randomOf(col, row);
        expect([random(), random(), random()]).toEqual(numbers);
      }
      expect([first, ahead()]).toEqual(drawn.get('1,-1')!.slice(0, 2));
    });

    test('has two squares agree on what stands at their border, whichever is made', () => {
      const ends = new Map<number, [here: number, next: number]>();
      const line = new ObjectSquares(({col, row, random}) => {
        if (col === 0) ends.set(row, [random(), line.randomOf(col, row + 1)()]);
      });
      mapOf(line).moveTo(5, 5);
      expect([...ends.keys()].sort()).toEqual([-1, 0, 1].sort());
      expect(ends.get(-1)![1]).toBe(ends.get(0)![0]);
      expect(ends.get(0)![1]).toBe(ends.get(1)![0]);
    });

    test('goes on answering once disposed, and refuses what is no whole number', () => {
      const squares = new ObjectSquares(() => {});
      const before = squares.randomOf(3, 4)();
      squares.dispose();
      expect(squares.randomOf(3, 4)()).toBe(before);
      expectRefusal(() => squares.randomOf(0.5, 0), RangeError, 'ObjectSquares#randomOf(): col must be a whole number, got 0.5');
      expectRefusal(
        () => squares.randomOf(0, Number.NaN),
        RangeError,
        'ObjectSquares#randomOf(): row must be a whole number, got NaN',
      );
    });
  });

  describe('a make() that throws', () => {
    test('leaves neither of the two things it had set down, and the square stays empty', () => {
      const colliders = new Set<number>();
      const make = vi.fn(({group, onFree}: ObjectSquare) => {
        for (let i = 0; i < 2; i++) {
          group.add(new Object3D());
          colliders.add(i);
          onFree(() => colliders.delete(i));
        }
        throw new Error('no third model');
      });
      const squares = new ObjectSquares(make);
      const {map, moveTo} = mapOf(squares);
      map.visibilitor = new RectangularVisibilityArea(1, 1);
      expect(() => moveTo(5, 5)).toThrow('no third model');
      expect(squares.root.children).toHaveLength(0);
      expect(colliders.size).toBe(0);
      expect(squares.budget.settled).toBe(true);

      moveTo(5, 5);
      expect(make).toHaveBeenCalledTimes(1);
    });

    test('is asked again once the map hands the square in anew, and the other squares are made', () => {
      let broken = true;
      const made: string[] = [];
      const squares = new ObjectSquares((square) => {
        if (broken && square.col === 0 && square.row === 0) throw new Error('boom');
        made.push(key(square));
      });
      const {map, moveTo} = mapOf(squares);
      expect(() => moveTo(5, 5)).toThrow('boom');
      // the error ended the steps of that frame, the next one goes on
      expect(made).toEqual([]);
      moveTo(5, 5);
      expect(made).toHaveLength(8);

      broken = false;
      map.clearTiles();
      moveTo(5, 5);
      expect(made).toHaveLength(8 + 9);
    });

    test('and an undo that throws too come out together', () => {
      const squares = new ObjectSquares(({onFree}) => {
        onFree(() => {
          throw new Error('undo');
        });
        throw new Error('make');
      });
      squares.createTile(tile(4, -7));
      const error = errorOf(() => squares.budget.update(0)) as AggregateError;
      expect(error).toBeInstanceOf(AggregateError);
      expect(error.message).toBe('ObjectSquares: make(4, -7) and what undoes it threw');
      expect(error.errors.map(({message}: Error) => message)).toEqual(['make', 'undo']);
    });
  });

  test('a make() that has its own square taken back leaves nothing behind', () => {
    const undo = vi.fn();
    const squares: ObjectSquares = new ObjectSquares(({group, onFree}) => {
      onFree(undo);
      squares.destroyTile(square);
      group.add(new Object3D());
      onFree(undo);
    });
    const square = squares.createTile(tile(0, 0))!;
    squares.budget.update(0);
    expect(undo).toHaveBeenCalledTimes(2);
    expect(squares.root.children).toHaveLength(0);
  });

  test('a make() or an onFree() that disposes the factory ends its work', () => {
    const undo = vi.fn();
    const make = vi.fn(({group, onFree}: ObjectSquare) => {
      onFree(undo);
      group.add(new Object3D());
      squares.dispose();
    });
    const squares: ObjectSquares = new ObjectSquares(make);
    for (let col = 0; col < 3; col++) squares.createTile(tile(col, 0));
    squares.budget.update(0);
    expect(make).toHaveBeenCalledTimes(1);
    expect(undo).toHaveBeenCalledTimes(1);
    expect(squares.root.children).toHaveLength(0);
    expect(squares.budget.settled).toBe(true);

    const freed: string[] = [];
    const others: ObjectSquares = new ObjectSquares((square) =>
      square.onFree(() => {
        freed.push(key(square));
        others.dispose();
      }),
    );
    const tiles = [0, 1, 2].map((col) => others.createTile(tile(col, 0))!);
    others.budget.update(0);
    others.destroyTile(tiles[1]!);
    expect(freed.sort()).toEqual(['0,0', '1,0', '2,0']);
    expect(others.root.children).toHaveLength(0);
  });

  test('clearTiles() of the map makes every square again', () => {
    const {squares, made} = noting(new PlantingBudget());
    const {map, moveTo} = mapOf(squares);
    moveTo(5, 5);
    expect(made).toHaveLength(9);
    map.clearTiles();
    moveTo(5, 5);
    expect(made).toHaveLength(18);
    expect(squares.root.children).toHaveLength(9);
  });

  test('shares the milliseconds of a budget with a FieldSquares, in turns', () => {
    const Kind = defineSprite({base: QuadBase, features: [InstancePosition, BillboardPlacement, QuadSize]});
    const field = new SpriteField(Kind, {chunkSize: 10, extent: 1});
    const budget = new PlantingBudget(3);
    const log: string[] = [];
    const objects = new ObjectSquares(
      () => {
        clock += 3;
        log.push('object');
      },
      {budget},
    );
    const plants = new FieldSquares(
      field,
      (col) => {
        clock += 3;
        log.push('plant');
        return [{x: 10 * col + 5, y: 0, z: 5}];
      },
      {budget},
    );
    for (let col = 0; col < 3; col++) {
      objects.createTile(tile(col, 0));
      plants.createTile(tile(col, 0));
    }
    const frames: string[] = [];
    for (let i = 0; i < 4; i++) {
      log.length = 0;
      budget.update(0);
      frames.push(log.join());
    }
    expect(frames).toEqual(['object', 'plant', 'object', 'plant']);
    field.dispose();
  });

  test('works under a budget of its own of 3 ms without one', () => {
    const squares = new ObjectSquares(() => {});
    expect(squares.budget).toBeInstanceOf(PlantingBudget);
    expect(squares.budget.ms).toBe(3);
  });

  test('has the renderer let go of every object of a square given back, and disposes nothing of it', () => {
    const budget = new PlantingBudget();
    const gone: string[] = [];
    const released = vi.fn();
    const squares = new ObjectSquares(
      ({group}) => {
        const cart = new Object3D();
        const [box, wheels] = [
          new Mesh(new BoxGeometry(), new MeshBasicNodeMaterial()),
          new InstancedMesh(new BoxGeometry(), new MeshBasicNodeMaterial(), 4),
        ];
        cart.add(box);
        box.add(wheels);
        group.add(cart);
        for (const [name, mesh] of Object.entries({box, wheels})) {
          (mesh as {addEventListener(type: string, listener: () => void): void}).addEventListener('dispose', () =>
            gone.push(name),
          );
          mesh.geometry.addEventListener('dispose', released);
          (mesh.material as MeshBasicNodeMaterial).addEventListener('dispose', released);
        }
        vi.spyOn(wheels, 'dispose').mockImplementation(released);
      },
      {budget},
    );
    const made = squares.createTile(tile(0, 0))!;
    budget.update(0);
    expect(gone).toEqual([]);
    squares.destroyTile(made);
    expect(gone).toEqual(['box', 'wheels']);
    expect(released).not.toHaveBeenCalled();
    squares.dispose();
  });

  test('says nothing to a field of the page that hangs in the group: its shadow map would take it for gone', () => {
    const budget = new PlantingBudget();
    const field = new SpriteField(defineSprite({base: QuadBase, features: [InstancePosition, BillboardPlacement, QuadSize]}), {
      chunkSize: 10,
      extent: 1,
    });
    const gone = vi.fn();
    (field as unknown as {addEventListener(type: string, listener: () => void): void}).addEventListener('dispose', gone);
    const squares = new ObjectSquares(({group}) => group.add(field), {budget});
    const made = squares.createTile(tile(0, 0))!;
    budget.update(0);
    expect(field.parent).not.toBe(null);
    squares.destroyTile(made);
    expect(gone).not.toHaveBeenCalled();
    squares.dispose();
    field.dispose();
  });

  test('leaves what the renderer holds of an object that onFree() takes out of the group, for the next square', () => {
    const budget = new PlantingBudget();
    const clone = new Mesh(new BoxGeometry(), new MeshBasicNodeMaterial());
    const gone = vi.fn();
    (clone as {addEventListener(type: string, listener: () => void): void}).addEventListener('dispose', gone);
    const squares = new ObjectSquares(
      ({group, onFree}) => {
        group.add(clone);
        onFree(() => clone.removeFromParent());
      },
      {budget},
    );
    const made = squares.createTile(tile(0, 0))!;
    budget.update(0);
    squares.destroyTile(made);
    expect(clone.parent).toBe(null);
    expect(gone).not.toHaveBeenCalled();
    squares.dispose();
  });

  test('dispose() undoes every square, takes root out and leaves the budget and what the clones share', () => {
    const scene = new Scene();
    const model = new Mesh(new BoxGeometry(1, 1, 1), new MeshBasicNodeMaterial());
    const released = vi.fn();
    model.geometry.addEventListener('dispose', released);
    model.material.addEventListener('dispose', released);
    const undo = vi.fn();
    const budget = new PlantingBudget();
    const make = vi.fn(({group, onFree}: ObjectSquare) => {
      group.add(model.clone());
      onFree(undo);
    });
    const squares = new ObjectSquares(make, {budget});
    scene.add(squares.root);
    const made = squares.createTile(tile(0, 0))!;
    budget.update(0);
    squares.createTile(tile(1, 0));

    squares.dispose();
    squares.dispose();
    expect(undo).toHaveBeenCalledTimes(1);
    expect(scene.children).toHaveLength(0);
    expect(squares.root.children).toHaveLength(0);
    expect(budget.settled).toBe(true);
    expect(released).not.toHaveBeenCalled();

    // afterwards every call does nothing
    expect(squares.createTile(tile(2, 0))).toBeUndefined();
    squares.destroyTile(made);
    squares.setFocus(1, 0);
    squares.clearFocus();
    squares.update();
    budget.update(0);
    expect(make).toHaveBeenCalledTimes(1);
  });

  test('refuses a make that is no function, options that are no object and a budget that is none', () => {
    const Loose = ObjectSquares as unknown as new (...args: unknown[]) => ObjectSquares;
    expectRefusal(() => new Loose({}), TypeError, 'new ObjectSquares(): make must be a function (square) => void, got {}');
    for (const options of [null, 3, []]) {
      const error = errorOf(() => new Loose(() => {}, options));
      expect(error).toBeInstanceOf(TypeError);
      expect(error.message).toMatch(/^new ObjectSquares\(\): options must be an object, got /);
    }
    expectRefusal(
      () => new Loose(() => {}, {budget: 3}),
      TypeError,
      'new ObjectSquares(): options.budget must be a PlantingBudget, got 3',
    );
  });

  test('setFocus() refuses what is not finite and keeps the focus it has', () => {
    const {squares, made} = noting(new PlantingBudget(1), 1);
    for (let col = 0; col < 5; col++) squares.createTile(tile(col, 0));
    squares.setFocus(5, 5);
    expectRefusal(
      () => squares.setFocus(Number.NaN, 0),
      RangeError,
      'ObjectSquares#setFocus(): x must be a finite number, got NaN',
    );
    expectRefusal(
      () => squares.setFocus(45, Number.POSITIVE_INFINITY),
      RangeError,
      'ObjectSquares#setFocus(): z must be a finite number, got Infinity',
    );
    squares.budget.update(0);
    expect(made).toEqual(['0,0']);
  });
});
