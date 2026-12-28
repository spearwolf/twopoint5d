import {
  Map2D,
  Map2DTileRenderer,
  type ObjectSquare,
  ObjectSquares,
  type PlantingBudget,
  RectangularVisibilityArea,
  type Water,
} from '@spearwolf/twopoint5d';
import {mix, texture, uniform, vec3, vec4} from 'three/tsl';
import {type Material, Mesh, MeshBasicNodeMaterial, type Object3D, type Texture, Vector3} from 'three/webgpu';
import type {Disc} from './Arrows';
import type {Atmosphere} from './atmosphere';
import {dress} from './figures';
import {WATER_LEVEL} from './landscape';
import type {Obstacles} from './Obstacles';
import {DRAUGHT, FIND_SQUARE, findsOf, footOf} from './places';

/** the middle of the straw of a target, against its foot, and its radius, in metres (`props.glb`) */
const BOSS = {height: 1.08, ahead: 0.17, radius: 0.58};
/** half the length and half the breadth of a longship where the water carries it, in metres */
const [KEEL, BEAM] = [5, 1.6];
/** the side of the square around the rider the things stand in, in metres */
const FIND_VIEW = 1100;

/**
 * The stones, targets, fences, longhouses and ships: {@link findsOf} says what stands in a square, `ObjectSquares` sets
 * it down as the square comes near and takes it back, with all it was entered in, as the square falls behind.
 */
export class Finds {
  readonly #squares: ObjectSquares;
  readonly #map = new Map2D();
  /** the targets an arrow can hit now */
  readonly discs = new Set<Disc>();
  readonly #models: Object3D;
  readonly #obstacles: Obstacles;
  readonly #materials: Material[];
  readonly #ships = new Set<Object3D>();
  readonly #tiles: Map2DTileRenderer;
  /** the breath of the light in the runes, 0 to 1 */
  readonly #glow = uniform(0);

  constructor(models: Object3D, air: Atmosphere, obstacles: Obstacles, budget: PlantingBudget) {
    this.#models = models;
    this.#obstacles = obstacles;
    // the runes glow; dress() below takes every other material over
    const runes: Mesh[] = [];
    models.traverse((part) => {
      if (part instanceof Mesh && (part.material as Material).name === 'rune') runes.push(part);
    });
    const carved = runes[0]?.material as (Material & {map: Texture}) | undefined;
    this.#materials = dress(models, air, {ink: false, culled: true});
    if (carved) {
      const light = new MeshBasicNodeMaterial({alphaTest: 0.4, fog: false});
      const texel = texture(carved.map);
      light.colorNode = vec4(texel.rgb.mul(mix(vec3(0.2, 0.75, 1), vec3(0.75, 1.35, 1.6), this.#glow)), texel.a);
      for (const part of runes) part.material = light;
      this.#materials.push(light);
    }
    this.#squares = new ObjectSquares((square) => this.#setDown(square), {budget});
    this.#tiles = new Map2DTileRenderer(this.#squares);
    this.#map.tileWidth = this.#map.tileHeight = FIND_SQUARE;
    this.#map.visibilitor = new RectangularVisibilityArea(FIND_VIEW, FIND_VIEW);
    this.#map.addTileRenderer(this.#tiles);
  }

  /** holds everything that stands */
  get root(): Object3D {
    return this.#squares.root;
  }

  #setDown({col, row, group, onFree}: ObjectSquare): void {
    for (const find of findsOf(col, row)) {
      const {name, x, z, yaw, scale, radius} = find;
      const model = this.#models.getObjectByName(name);
      if (model === undefined) throw new Error(`props.glb has no node named ${name}`);
      const copy = model.clone(true);
      const y = name === 'longship' ? WATER_LEVEL - DRAUGHT : footOf(find);
      copy.position.set(x, y, z);
      copy.rotation.set(0, yaw, 0, 'YXZ');
      copy.scale.setScalar(scale);
      group.add(copy);
      if (radius > 0) {
        const circle = this.#obstacles.add(x, z, radius);
        onFree(() => this.#obstacles.remove(circle));
      }
      if (name === 'longship') {
        this.#ships.add(copy);
        onFree(() => this.#ships.delete(copy));
      }
      if (name === 'target') {
        const center = new Vector3(x + Math.sin(yaw) * BOSS.ahead, y + BOSS.height, z + Math.cos(yaw) * BOSS.ahead);
        const disc = {center, yaw, radius: BOSS.radius};
        this.discs.add(disc);
        onFree(() => this.discs.delete(disc));
      }
    }
  }

  /** Lays the squares out around the rider; before the update of the budget. */
  follow({x, z}: Readonly<Vector3>): void {
    this.#map.centerX = x;
    this.#map.centerY = z;
    this.#map.update();
  }

  /** Lays the ships on the waves of `water` and breathes in the runes; after the update of the water. */
  update(time: number, water: Water): void {
    this.#glow.value = 0.5 + 0.5 * Math.sin(time * 1.3);
    for (const {position, rotation} of this.#ships) {
      const {x, z} = position;
      const [sin, cos] = [Math.sin(rotation.y), Math.cos(rotation.y)];
      const [bow, stern] = [water.height(x + sin * KEEL, z + cos * KEEL), water.height(x - sin * KEEL, z - cos * KEEL)];
      const [port, starboard] = [water.height(x + cos * BEAM, z - sin * BEAM), water.height(x - cos * BEAM, z + sin * BEAM)];
      position.y = (bow + stern) / 2 - DRAUGHT;
      rotation.x = Math.atan2(stern - bow, KEEL * 2);
      rotation.z = Math.atan2(port - starboard, BEAM * 2);
    }
  }

  dispose(): void {
    this.#squares.dispose();
    this.#tiles.dispose();
    this.#map.dispose();
    for (const material of this.#materials) material.dispose();
  }
}
