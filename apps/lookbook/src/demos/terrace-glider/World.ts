import {type PlantingBudget, type Terrain, Water} from '@spearwolf/twopoint5d';
import {max} from 'three/tsl';
import {type Object3D, type PerspectiveCamera, type Raycaster, type Scene, Vector3, type WebGPURenderer} from 'three/webgpu';
import type {GliderAssets} from './assets';
import {badlandBrush, cityBrush, terracesBrush} from './brushes';
import type {Craft} from './Craft';
import {type Air, type Daylight, type N, SUN} from './daylight';
import type {GroundUnderfoot} from './Walk';
import {type Brush, Ground} from './Ground';
import {Growth, type Sheets} from './Growth';
import {Landmarks} from './Landmarks';
import {type Land, type LandName, LANDS} from './lands';
import {PLANTINGS} from './plantings';
import type {TileChart} from './TileChart';

const AIRS: Record<LandName, Air> = {
  terraces: {
    haze: '#8fd0cb',
    glow: '#ffe7b5',
    sunlight: [1.16, 1.08, 0.92],
    shade: [0.24, 0.4, 0.5],
    depth: 2000,
  },
  badland: {
    haze: '#dcae66',
    glow: '#ffe08a',
    sunlight: [1.2, 1.02, 0.8],
    shade: [0.34, 0.24, 0.44],
    depth: 1700,
    sky: '#cf7c34',
  },
  city: {
    haze: '#b9d6d2',
    glow: '#fff0cf',
    sunlight: [1.1, 1.05, 0.95],
    shade: [0.32, 0.43, 0.55],
    depth: 2200,
  },
};

const WATERS: Record<LandName, {shallow: string; deep: string; absorption: [number, number, number]}> = {
  terraces: {shallow: '#2fb5a8', deep: '#0d5f73', absorption: [0.5, 0.13, 0.1]},
  badland: {shallow: '#c8c32a', deep: '#5d6412', absorption: [2, 2, 4]},
  city: {shallow: '#2f9fae', deep: '#0c4a63', absorption: [0.6, 0.18, 0.12]},
};

/** One of the lands with everything that stands on it. */
export class World implements GroundUnderfoot {
  readonly name: LandName;
  readonly land: Land;
  readonly #budget: PlantingBudget;
  readonly #ground: Ground;
  readonly #growth: Growth;
  readonly #landmarks: Landmarks;
  readonly #water: Water;
  readonly #chart: TileChart;
  readonly #normal = new Vector3();

  constructor(
    scene: Scene,
    name: LandName,
    {paintings, things}: GliderAssets,
    sheets: Sheets,
    {day, budget, craft, chart}: {day: Daylight; budget: PlantingBudget; craft: Craft; chart: TileChart},
  ) {
    this.name = name;
    this.land = LANDS[name];
    this.#budget = budget;
    this.#chart = chart;
    day.set(AIRS[name]);

    // the ground first: what stands on it asks its layers how much sun there is
    const ground = new Ground(this.land, budget);
    this.#ground = ground;
    const models: Object3D = things.scene;
    this.#growth = new Growth(models, sheets, PLANTINGS[name], this.land, day, budget, ground.sunAt);
    this.#landmarks = new Landmarks(models, name, this.land, day, budget, this.#growth.shadows, ground.sunAt);
    const shadeAt = (position: N): N => max(this.#growth.shadeAt(position), craft.shadeAt(position));

    const paint = {terraces: terracesBrush, badland: badlandBrush, city: cityBrush}[name](paintings);
    const brush: Brush = (spot) => chart.over(paint(spot), spot.position);
    const mesh = ground.dress(brush, day, shadeAt);
    chart.read(ground.terrain);

    this.#water = new Water({
      level: 0,
      groundHeight: (xz) => ground.terrain.heightNode(xz),
      mirror: false,
      sky: name === 'badland' ? '#e0b060' : '#bfe3dc',
      swell: 0.6,
      foam: 1.4,
      ...WATERS[name],
      finish: (color, position) => day.haze(color, position),
    });
    this.#water.setSun(SUN);
    this.#water.setWind(0.8, 0.6, 0.5);
    scene.add(mesh, this.#growth.field, this.#landmarks.squares.root, this.#water);
  }

  get terrain(): Terrain {
    return this.#ground.terrain;
  }

  /** `true` once the land in sight is worked out and planted. */
  get settled(): boolean {
    return this.terrain.settled && this.#budget.settled;
  }

  height(x: number, z: number): number {
    return this.terrain.height(x, z);
  }

  level(x: number, z: number): number {
    return this.terrain.normal(x, z, this.#normal).y;
  }

  /** Whether a post stands at a place in the air. */
  strikes(x: number, y: number, z: number): boolean {
    for (const post of this.#landmarks.posts) {
      if (y < post.top && Math.hypot(x - post.x, z - post.z) < post.radius) return true;
    }
    return false;
  }

  /** Whether the crown of a tree does. */
  brushes(x: number, y: number, z: number, radius: number): boolean {
    let touched = false;
    this.#growth.field.forEachWithin(x, z, radius, (tree) => {
      touched ||= y < tree.y + 13 * tree.scale;
    });
    return touched;
  }

  /** What stands ahead, as a push to its side: below 0 to the left, above to the right, 0 where the way is free. */
  swerve(x: number, y: number, z: number, yaw: number, reach: number): number {
    const [dx, dz] = [Math.sin(yaw), Math.cos(yaw)];
    let push = 0;
    const meet = (px: number, pz: number, radius: number, top: number) => {
      const [toX, toZ] = [px - x, pz - z];
      const ahead = toX * dx + toZ * dz;
      const right = toZ * dx - toX * dz;
      const room = radius + 6.5;
      if (y > top + 3 || ahead < 0 || ahead > reach || Math.abs(right) > room) return;
      push += (right > 0 ? -1 : 1) * (1 - ahead / reach) * (1.3 - Math.abs(right) / room);
    };
    for (const {x: px, z: pz, radius, top} of this.#landmarks.posts) meet(px, pz, radius, top);
    this.#growth.field.forEachWithin(x + (dx * reach) / 2, z + (dz * reach) / 2, reach / 2 + 7, (tree) => {
      meet(tree.x, tree.z, 1.6 * tree.scale, tree.y + 14 * tree.scale);
    });
    return Math.min(1, Math.max(-1, push * 1.6));
  }

  hit(raycaster: Raycaster): Vector3 | undefined {
    return this.#ground.hit(raycaster);
  }

  /** The land around a place: what comes into view is worked out within the budget of the frame. */
  follow(renderer: WebGPURenderer, x: number, z: number): void {
    this.#ground.follow(x, z);
    this.#chart.follow(x, z);
    this.#growth.follow(x, z);
    this.#landmarks.follow(x, z);
    this.#budget.update(0);
    this.#ground.update(renderer);
  }

  /** Once the camera stands where the frame is drawn from. */
  update(camera: PerspectiveCamera, renderer: WebGPURenderer, seconds: number, time: number): void {
    this.#landmarks.update(seconds, time);
    this.#ground.look(camera);
    this.#growth.update(camera, renderer);
    this.#water.update(camera, seconds);
  }

  dispose(): void {
    this.terrain.onTile = undefined;
    this.#water.dispose();
    this.#landmarks.dispose();
    this.#growth.dispose();
    this.#ground.dispose();
  }
}
