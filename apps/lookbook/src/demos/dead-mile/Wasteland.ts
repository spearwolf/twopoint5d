import {
  AABB2,
  type IMap2DRenderableArea,
  Map2D,
  Map2DSpatialHashGrid,
  Map2DTileRenderer,
  type ObjectSquare,
  ObjectSquares,
  type PlantingBudget,
  RectangularVisibilityArea,
} from '@spearwolf/twopoint5d';
import {Mesh, type MeshBasicNodeMaterial, type Object3D} from 'three/webgpu';
import {type Block, reachOf} from './crash';
import type {Horde} from './Horde';
import {isHighway, polesOf, SQUARE} from './highways';
import type {Lamp} from './Lamps';
import {deadOf, FOOTPRINTS, type Kind, type Thing, thingsOf} from './places';
import {wireGeometry, wireMaterial} from './wires';

/** metres from end to end of what stands around the car: things out to 440 on every side, where the haze has them */
const VIEW = 880;
/** the dead cost time in every frame, so they stand closer */
const DEAD_VIEW = 320;

/** Something solid, or something to take: an entry of the grid the car looks up what it runs into. */
export interface Solid extends IMap2DRenderableArea, Block {
  readonly thing: Thing;
  readonly model: Object3D;
}

/** A square that stands, for whoever draws a map of them. */
export interface Standing {
  col: number;
  row: number;
  count: number;
}

export interface WastelandOptions {
  /** the models by the kind of the thing; every one that is set down is a clone and shares their geometry and materials */
  models: Record<string, Object3D>;
  budget: PlantingBudget;
  /** which world it is */
  seed: number;
  /** what the player took or broke, by its `id`: it outlives the squares, and would go into a save game */
  gone: ReadonlySet<string>;
  horde: Horde;
}

/**
 * The world, square by square: two `ObjectSquares`, one for the things and a closer one for the dead, each the factory
 * of a `Map2D` around the car. What a square sets down it says once, and beside each line stands the way back.
 */
export class Wasteland {
  /** what blocks the way, what can be taken */
  readonly solids = new Map2DSpatialHashGrid<Solid>(16, 16);
  /** the lamps, signs and fires that burn */
  readonly lamps = new Set<Lamp>();
  readonly sirens = new Set<Thing>();
  readonly standing = new Set<Standing>();
  readonly things: ObjectSquares;
  readonly dead: ObjectSquares;

  readonly #options: WastelandOptions;
  readonly #wire: MeshBasicNodeMaterial = wireMaterial();
  readonly #maps: {map: Map2D; tiles: Map2DTileRenderer}[];

  constructor(options: WastelandOptions) {
    this.#options = options;
    const {budget, seed} = options;

    // 1. two functions that say what stands in a square, under one budget. A seed each: over the same grid the same
    //    seed would draw the same numbers, and the dead would stand in the wrecks
    this.things = new ObjectSquares((square) => this.#setDown(square), {budget, seed});
    this.dead = new ObjectSquares((square) => this.#raise(square), {budget, seed: seed + 1});

    // 2. two maps that say which squares there are. They draw nothing and are in no scene
    this.#maps = [mapOf(this.things, VIEW), mapOf(this.dead, DEAD_VIEW)];
  }

  /** The squares around the car, once a frame; the `update()` of the budget makes them. */
  follow(x: number, z: number): void {
    for (const {map} of this.#maps) {
      map.centerX = x;
      map.centerY = z;
      map.update();
    }
  }

  /** What stands in a square. Called once for each, nearest first, and again when the car comes back. */
  #setDown(square: ObjectSquare): void {
    const {col, row, group, onFree} = square;
    const {models, gone} = this.#options;

    for (const thing of thingsOf(square)) {
      if (gone.has(thing.id)) continue; // asked last: thingsOf() has thrown its dice by now, whatever is gone
      const model = stand(models[thing.kind]!, thing);
      group.add(model); // leaves with the square
      this.#block(thing, model, onFree);

      if (thing.kind === 'billboard') group.add(stand(models[`poster_${thing.poster}`]!, thing));

      const lamp = lampOf(thing);
      if (lamp) {
        this.lamps.add(lamp);
        onFree(() => this.lamps.delete(lamp)); // whatever is no object in the group says itself how it goes
      }
      if (thing.kind === 'siren') this.#gather(thing, square);
    }
    if (isHighway(col)) this.#hangWires(square);

    const standing = {col, row, count: group.children.length};
    this.standing.add(standing);
    onFree(() => this.standing.delete(standing));
  }

  /** Has a thing block the way as long as its square stands. */
  #block(thing: Thing, model: Object3D, onFree: ObjectSquare['onFree']): void {
    for (const solid of solidsOf(thing, model)) {
      this.solids.add(solid);
      onFree(() => this.solids.remove(solid));
    }
  }

  /** A siren, and those who stand below it and wait. */
  #gather(siren: Thing, {random, onFree}: ObjectSquare): void {
    this.sirens.add(siren);
    onFree(() => this.sirens.delete(siren));
    for (let i = 0; i < 9; i++) {
      const [angle, away] = [2 * Math.PI * random(), 7 + 15 * random()];
      const place = {x: siren.x + Math.sin(angle) * away, z: siren.z + Math.cos(angle) * away, yaw: 2 * Math.PI * random()};
      onFree(this.#options.horde.spawn(`${siren.id},${i}`, place));
    }
  }

  /** The poles of a square and the wires from each to the next: the last one ends on a pole of the next square, whether it stands yet or not. */
  #hangWires({col, row, x, group, onFree}: ObjectSquare): void {
    const {models} = this.#options;
    const highway = x + SQUARE / 2;
    // from the first number of each square on, which its wrecks have drawn as well: nobody sees that a pole leans by the
    // number of a wreck
    const poles = polesOf(highway, row, this.things.randomOf(col, row));
    const [next] = polesOf(highway, row + 1, this.things.randomOf(col, row + 1));
    for (const {leanX, leanZ, x: poleX, z: poleZ} of poles) {
      const thing: Thing = {id: `pole ${highway},${poleZ}`, kind: 'pole', x: poleX, z: poleZ, yaw: 0, roll: 0, poster: 0};
      const pole = stand(models[thing.kind]!, thing);
      pole.rotation.set(leanZ, 0, leanX);
      pole.updateMatrix();
      group.add(pole);
      this.#block(thing, pole, onFree);
    }
    const geometry = wireGeometry([...poles, next!]);
    onFree(() => geometry.dispose()); // built for this square alone, so it goes with it
    group.add(new Mesh(geometry, this.#wire));
  }

  /** The dead of a square; `spawn()` answers the function that takes one back, which is all `onFree()` wants. */
  #raise(square: ObjectSquare): void {
    deadOf(square).forEach((place, i) => {
      square.onFree(this.#options.horde.spawn(`${square.col},${square.row},${i}`, place));
    });
  }

  /** Takes a thing out of the world that stands now; whoever calls it writes its `id` down, so that it stays away. */
  remove({thing, model}: Solid): void {
    model.removeFromParent();
    const near = this.solids.findWithin(new AABB2(thing.x - 1, thing.z - 1, 2, 2), []);
    for (const solid of near) if (solid.thing === thing) this.solids.remove(solid); // the square finds it gone, and that is fine
  }

  dispose(): void {
    this.things.dispose(); // runs every onFree(): nothing is left in the grid, among the lamps or in the horde
    this.dead.dispose();
    for (const {map, tiles} of this.#maps) {
      tiles.dispose();
      map.dispose();
    }
    this.#wire.dispose();
  }
}

function mapOf(squares: ObjectSquares, view: number): {map: Map2D; tiles: Map2DTileRenderer} {
  const map = new Map2D();
  const tiles = new Map2DTileRenderer(squares);
  map.tileWidth = map.tileHeight = SQUARE;
  map.visibilitor = new RectangularVisibilityArea(view, view);
  map.addTileRenderer(tiles);
  return {map, tiles};
}

/** A clone of `model` where the thing stands. It never moves again, so its matrix is worked out once. */
function stand(model: Object3D, {x, z, yaw, roll}: Thing): Object3D {
  const clone = model.clone();
  clone.position.set(x, roll === 0 ? 0 : 1.42, z);
  clone.rotation.set(0, yaw, roll);
  clone.updateMatrix();
  clone.matrixAutoUpdate = false;
  return clone;
}

function solidsOf(thing: Thing, model: Object3D): Solid[] {
  const [sin, cos] = [Math.sin(thing.yaw), Math.cos(thing.yaw)];
  return FOOTPRINTS[thing.kind].map(([dx, dz, halfX, halfZ]) => {
    const [x, z] = [thing.x + dx * cos + dz * sin, thing.z + dz * cos - dx * sin];
    const reach = reachOf({halfX, halfZ});
    return {thing, model, x, z, yaw: thing.yaw, halfX, halfZ, aabb: new AABB2(x - reach, z - reach, 2 * reach, 2 * reach)};
  });
}

/** where the light of a thing comes from, above its foot, and what it is like */
const LAMPS: Partial<Record<Kind, {at: readonly [x: number, y: number, z: number]; light: Omit<Lamp, 'x' | 'y' | 'z'>}>> = {
  station: {at: [0, 3.9, 1], light: {color: '#b8ff2a', power: 85, reach: 30, flicker: 0.75}},
  motel_sign: {at: [0, 4.6, 2.2], light: {color: '#b8ff2a', power: 26, reach: 26, flicker: 0.4}},
  lamp: {at: [0, 7.3, 2.6], light: {color: '#ffd9a0', power: 42, reach: 24, flicker: 0.15}},
  drum: {at: [0, 1.7, 0], light: {color: '#ff8a2a', power: 15, reach: 15, flicker: 0.5}},
};

function lampOf({kind, x, z, yaw}: Thing): Lamp | undefined {
  const known = LAMPS[kind];
  if (known === undefined) return undefined;
  const [dx, y, dz] = known.at;
  return {...known.light, x: x + dx * Math.cos(yaw) + dz * Math.sin(yaw), y, z: z + dz * Math.cos(yaw) - dx * Math.sin(yaw)};
}
