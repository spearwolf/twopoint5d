import {describe, expect, test, vi} from 'vitest';
import type {IMapTileFactory} from '../map2d/types.js';
import {ObjectSquares} from './ObjectSquares.js';
import {PlantingBudget} from './PlantingBudget.js';
import {SquareWindow} from './SquareWindow.js';

const stand = () => {
  const budget = new PlantingBudget(1000);
  const held = new Set<string>();
  const squares = new ObjectSquares(
    ({col, row, onFree}) => {
      held.add(`${col},${row}`);
      onFree(() => held.delete(`${col},${row}`));
    },
    {budget},
  );
  return {budget, held, squares};
};

describe('SquareWindow', () => {
  test('hands the squares around a point to every factory and takes back those that fall behind', () => {
    const {budget, held, squares} = stand();
    const other = stand();
    const window = new SquareWindow([squares, other.squares], {tileSize: 10, view: 18});
    window.follow(15, 25);
    budget.update(0);
    other.budget.update(0);
    expect([...held].sort()).toEqual(['0,1', '0,2', '0,3', '1,1', '1,2', '1,3', '2,1', '2,2', '2,3']);
    expect(other.held).toEqual(held);

    window.follow(1005, 25);
    expect(held.size).toBe(0);
    budget.update(0);
    expect(held.has('100,2')).toBe(true);
  });

  test('dispose() gives every square back and leaves the factories to the page', () => {
    const {budget, held, squares} = stand();
    const window = new SquareWindow(squares, {tileSize: 10, view: 30});
    window.follow(0, 0);
    budget.update(0);
    expect(held.size).toBeGreaterThan(0);
    expect(window.isDisposed).toBe(false);
    window.dispose();
    window.dispose();
    expect(window.isDisposed).toBe(true);
    expect(held.size).toBe(0);
    expect(squares.isDisposed).toBe(false);

    const take = vi.spyOn(squares, 'createTile');
    window.follow(50, 0);
    expect(take).not.toHaveBeenCalled();
    expect(() => window.follow(Number.NaN, 0)).toThrow('SquareWindow#follow(): x must be a finite number, got NaN');
  });

  test('dispose() gives back every square of every factory behind those that throw, and throws at the end', () => {
    const budget = new PlantingBudget(1000);
    const undone = vi.fn();
    const broken = new ObjectSquares(
      ({col, row, onFree}) => {
        onFree(() => {
          undone();
          if (row === 0 && (col === 0 || col === 1)) throw new Error(`square ${col}`);
        });
      },
      {budget},
    );
    const {budget: other, held, squares} = stand();
    const window = new SquareWindow([broken, squares], {tileSize: 10, view: 38});
    window.follow(5, 5);
    budget.update(0);
    other.update(0);
    const count = held.size;
    expect(count).toBeGreaterThan(4);

    let thrown: unknown;
    try {
      window.dispose();
    } catch (error) {
      thrown = error;
    }
    expect((thrown as AggregateError).errors.map((error: Error) => error.message).sort()).toEqual(['square 0', 'square 1']);
    expect(undone).toHaveBeenCalledTimes(count);
    expect(held.size).toBe(0);
    expect(() => window.dispose()).not.toThrow();
  });

  test('a factory disposed before its window does no harm', () => {
    const {budget, held, squares} = stand();
    const window = new SquareWindow(squares, {tileSize: 10, view: 30});
    window.follow(0, 0);
    budget.update(0);
    squares.dispose();
    expect(held.size).toBe(0);
    expect(() => window.dispose()).not.toThrow();
  });

  test.each<[string, unknown, unknown, string]>([
    ['no factory', [], {tileSize: 1, view: 1}, 'factories must hold one factory or more, got []'],
    [
      'what is no factory',
      [{}],
      {tileSize: 1, view: 1},
      'a factory must be an IMapTileFactory such as FieldSquares or ObjectSquares, got {} without addToNode(), removeFromNode(), createTile(), updateTile(), destroyTile(), update()',
    ],
    [
      'half a factory',
      {createTile: () => 1, destroyTile: () => {}},
      {tileSize: 1, view: 1},
      'a factory must be an IMapTileFactory such as FieldSquares or ObjectSquares, got {createTile: [Function: createTile], destroyTile: [Function: destroyTile]} without addToNode(), removeFromNode(), updateTile(), update()',
    ],
    ['no options', undefined, undefined, 'the options must be an object {tileSize, view}, got undefined'],
    ['a tileSize of 0', undefined, {tileSize: 0, view: 1}, 'tileSize must be a finite number above 0, got 0'],
    ['a view that is not finite', undefined, {tileSize: 1, view: Infinity}, 'view must be a finite number above 0, got Infinity'],
  ])('refuses %s', (_, factories, options, message) => {
    const given = (factories ?? stand().squares) as IMapTileFactory;
    expect(() => new SquareWindow(given, options as never)).toThrow(`new SquareWindow(): ${message}`);
  });
});
