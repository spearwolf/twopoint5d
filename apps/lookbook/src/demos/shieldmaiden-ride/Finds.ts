import {
  type IMap2DTileCoords,
  type IMapTileFactory,
  Map2D,
  Map2DTileRenderer,
  RectangularVisibilityArea,
} from '@spearwolf/twopoint5d';
import {mix, texture, uniform, vec3, vec4} from 'three/tsl';
import {Group, type Material, Mesh, MeshBasicNodeMaterial, type Object3D, type Texture, Vector3} from 'three/webgpu';
import type {Disc} from './Arrows';
import type {Atmosphere} from './atmosphere';
import {dress} from './figures';
import {WATER_LEVEL} from './landscape';
import type {Obstacles} from './Obstacles';
import {DRAUGHT, FIND_SQUARE, findsOf, footOf} from './places';
import {UNDER_WATER} from './Water';

/** the middle of the straw of a target, against its foot, and its radius, in metres (`props.glb`) */
const BOSS = {height: 1.08, ahead: 0.17, radius: 0.58};
/** the side of the square around the rider the things stand in, in metres */
const FIND_VIEW = 1100;

/** What stands in a square: its models, the circles that block the way, the targets and the ship. */
interface Square {
  readonly group: Group;
  readonly circles: readonly [number, number, number][];
  readonly discs: readonly Disc[];
  readonly ships: readonly Object3D[];
}

/**
 * The stones, targets, fences, longhouses and ships as the tiles of a `Map2D`: {@link findsOf} says what stands in a
 * square, and the map which squares there are. A square is a few clones of models that share their geometry, so it is
 * set down at once, without a budget.
 */
export class Finds implements IMapTileFactory<Square> {
  /** holds the squares where they are; the node of the renderer moves with the center of the map */
  readonly root = new Group();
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

  constructor(models: Object3D, air: Atmosphere, obstacles: Obstacles) {
    this.#models = models;
    this.#obstacles = obstacles;
    // the runes glow; dress() below takes every other material over
    const runes: Mesh[] = [];
    models.traverse((part) => {
      if (part instanceof Mesh && (part.material as Material).name === 'rune') runes.push(part);
    });
    const carved = runes[0]?.material as (Material & {map: Texture}) | undefined;
    this.#materials = dress(models, air, {ink: false, culled: true});
    // the hull of a ship shows through the water
    models.traverse((part) => {
      part.renderOrder = UNDER_WATER;
    });
    if (carved) {
      const light = new MeshBasicNodeMaterial({alphaTest: 0.4, fog: false});
      const texel = texture(carved.map);
      light.colorNode = vec4(texel.rgb.mul(mix(vec3(0.2, 0.75, 1), vec3(0.75, 1.35, 1.6), this.#glow)), texel.a);
      for (const part of runes) part.material = light;
      this.#materials.push(light);
    }
    this.#tiles = new Map2DTileRenderer(this);
    this.#map.tileWidth = this.#map.tileHeight = FIND_SQUARE;
    this.#map.visibilitor = new RectangularVisibilityArea(FIND_VIEW, FIND_VIEW);
    this.#map.addTileRenderer(this.#tiles);
  }

  addToNode(_node: Object3D): void {}
  removeFromNode(_node: Object3D): void {}
  updateTile(): void {}
  update(): void {}

  createTile({view}: IMap2DTileCoords): Square | undefined {
    const finds = findsOf(Math.round(view.left / FIND_SQUARE), Math.round(view.top / FIND_SQUARE));
    if (finds.length === 0) return undefined;
    const group = new Group();
    const circles: [number, number, number][] = [];
    const discs: Disc[] = [];
    const ships: Object3D[] = [];
    for (const find of finds) {
      const {name, x, z, yaw, scale, radius} = find;
      const model = this.#models.getObjectByName(name);
      if (model === undefined) throw new Error(`props.glb has no node named ${name}`);
      const copy = model.clone(true);
      const y = name === 'longship' ? WATER_LEVEL - DRAUGHT : footOf(find);
      copy.position.set(x - view.left, y, z - view.top);
      copy.rotation.set(0, yaw, 0, 'YXZ');
      copy.scale.setScalar(scale);
      group.add(copy);
      if (radius > 0) circles.push([x, z, radius]);
      if (name === 'longship') ships.push(copy);
      if (name === 'target') {
        const center = new Vector3(x + Math.sin(yaw) * BOSS.ahead, y + BOSS.height, z + Math.cos(yaw) * BOSS.ahead);
        discs.push({center, yaw, radius: BOSS.radius});
      }
    }
    for (const circle of circles) this.#obstacles.add(...circle);
    for (const disc of discs) this.discs.add(disc);
    for (const ship of ships) this.#ships.add(ship);
    group.position.set(view.left, 0, view.top);
    this.root.add(group);
    return {group, circles, discs, ships};
  }

  destroyTile({group, circles, discs, ships}: Square): void {
    group.removeFromParent();
    for (const circle of circles) this.#obstacles.remove(...circle);
    for (const disc of discs) this.discs.delete(disc);
    for (const ship of ships) this.#ships.delete(ship);
  }

  /** Lays the squares out around the rider, rocks the ships on the swell and breathes in the runes. */
  follow({x, z}: Readonly<Vector3>, time: number): void {
    this.#map.centerX = x;
    this.#map.centerY = z;
    this.#map.update();
    this.#glow.value = 0.5 + 0.5 * Math.sin(time * 1.3);
    for (const ship of this.#ships) {
      ship.position.y = WATER_LEVEL - DRAUGHT + 0.12 * Math.sin(time * 0.8);
      ship.rotation.x = 0.035 * Math.sin(time * 0.62);
      ship.rotation.z = 0.02 * Math.sin(time * 0.91);
    }
  }

  dispose(): void {
    this.#tiles.dispose();
    this.#map.dispose();
    for (const material of this.#materials) material.dispose();
    this.root.removeFromParent();
  }
}
