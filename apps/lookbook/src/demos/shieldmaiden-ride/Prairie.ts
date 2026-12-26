import {Map2D, Map2DTileRenderer, PlantingBudget, RectangularVisibilityArea} from '@spearwolf/twopoint5d';
import {
  Group,
  type Material,
  MathUtils,
  Mesh,
  type Object3D,
  type PerspectiveCamera,
  type Scene,
  type Texture,
  Vector3,
  type WebGPURenderer,
} from 'three/webgpu';
import {Arrows} from './Arrows';
import {loadPrairie, type PrairieAssets} from './assets';
import {Atmosphere, WIND} from './atmosphere';
import {Autopilot} from './Autopilot';
import {Clouds} from './Clouds';
import {Controls} from './Controls';
import {FigureShadow} from './FigureShadow';
import {Finds} from './Finds';
import {type ArrowStart, loftOf, speedOfDraw} from './flight';
import {Grass} from './Grass';
import {Ground} from './Ground';
import {Herd} from './Herd';
import {LAND_TILE, LAND_VIEW, Land} from './Land';
import {Meadow} from './Meadow';
import {Motes} from './Motes';
import {START, WATER_LEVEL} from './landscape';
import {fbm, smoothstep} from './noise';
import {Obstacles} from './Obstacles';
import {Ride} from './Ride';
import {RideCamera} from './RideCamera';
import {Sky} from './Sky';
import {Trail} from './Trail';
import {UNDER_WATER} from './Water';
import {Woods} from './Woods';

export interface PrairieOptions {
  renderer: WebGPURenderer;
  scene: Scene;
  canvas: HTMLCanvasElement;
  /** Shows what the start is about; answers `false` once the page has left. */
  say(line: string): Promise<boolean>;
}

/** the milliseconds of a frame new land is worked out in, new country and new plants each, while she rides */
const [LAND_MS, COUNTRY_MS, PLANT_MS] = [2.5, 1.5, 2.5];

const heart = new Vector3();
const start: ArrowStart = {x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0};

/** The whole prairie: the land and what grows, stands and rides on it, built once and moved on by {@link update}. */
export class Prairie {
  readonly air: Atmosphere;
  readonly grass: Grass;
  readonly ride: Ride;
  readonly camera: RideCamera;
  readonly controls: Controls;
  /** called as an arrow hits a target: 1 is its very middle */
  onHit: ((ring: number) => void) | undefined;

  readonly #parts: {dispose(): void}[];
  readonly #land: Land;
  readonly #scene: Scene;
  readonly #sky: Sky;
  readonly #ground: Ground;
  readonly #trail: Trail;
  readonly #woods: Woods;
  readonly #clouds: Clouds;
  readonly #motes: Motes;
  readonly #herd: Herd;
  readonly #arrows: Arrows;
  readonly #shadow: FigureShadow;
  readonly #meadow: Meadow;
  readonly #finds: Finds;
  readonly #budget: PlantingBudget;
  readonly #landMap = new Map2D();
  readonly #autopilot = new Autopilot();
  #resting = false;
  /** how strongly she stirs the water, 0 to 1 */
  #stir = 0;

  /** Builds the prairie step by step; answers `undefined` where the page left meanwhile. */
  static async settle(options: PrairieOptions): Promise<Prairie | undefined> {
    const {renderer, scene, say} = options;
    const parts: {dispose(): void}[] = [];
    const keep = <T extends {dispose(): void}>(part: T): T => {
      parts.push(part);
      return part;
    };
    const release = () => {
      while (parts.length > 0) parts.pop()!.dispose();
    };
    try {
      if (!(await say('saddling the unicorn …'))) return undefined;
      const assets = await loadPrairie(renderer);
      keep(freeOf(assets));
      if (!(await say('raising the hills …'))) {
        release();
        return undefined;
      }
      const land = keep(new Land());
      const air = new Atmosphere(land);
      const shadow = keep(new FigureShadow());
      air.riderShadeAt = shadow.at;
      let here = true;
      const budget = new PlantingBudget(PLANT_MS);
      const obstacles = new Obstacles();
      const woods = keep(
        await Woods.grow(renderer, scene, air, assets.trees.scene, {budget, obstacles}, async (tree) => {
          here = await say(`planting the trees: ${tree} …`);
        }),
      );
      air.treeShadeAt = woods.shadeAt;
      if (!here || !(await say('sowing the grass …'))) {
        release();
        return undefined;
      }
      const prairie = new Prairie(options, assets, {land, air, shadow, woods, budget, obstacles}, parts);
      // what the eye sees at the start stands before it opens: the land first, then what grows on it
      while (!prairie.#growAll(renderer)) {
        if (await say('sowing the grass …')) continue;
        release();
        return undefined;
      }
      return prairie;
    } catch (error) {
      release();
      throw error;
    }
  }

  private constructor(
    {scene, canvas}: PrairieOptions,
    assets: PrairieAssets,
    {
      land,
      air,
      shadow,
      woods,
      budget,
      obstacles,
    }: {
      land: Land;
      air: Atmosphere;
      shadow: FigureShadow;
      woods: Woods;
      budget: PlantingBudget;
      obstacles: Obstacles;
    },
    parts: {dispose(): void}[],
  ) {
    this.#parts = parts;
    const keep = <T extends {dispose(): void}>(part: T): T => {
      parts.push(part);
      return part;
    };
    this.#scene = scene;
    this.#land = land;
    this.air = air;
    this.#shadow = shadow;
    this.#woods = woods;
    this.#budget = budget;
    this.#trail = keep(new Trail(air));
    this.#sky = keep(new Sky(air));
    this.#ground = keep(new Ground(land, air, this.#trail));
    this.grass = keep(new Grass(land, air, this.#trail));
    this.#clouds = keep(new Clouds(assets.clouds.atlas, assets.clouds.texture));
    this.#meadow = keep(new Meadow(air, this.#trail, assets.flowers.atlas, assets.flowers.texture, budget));
    this.#motes = keep(new Motes(air));

    this.#finds = keep(new Finds(assets.props.scene, air, obstacles));

    // the map that hands the tiles of the land in and takes them back
    const tiles = new Map2DTileRenderer(land);
    this.#landMap.tileWidth = this.#landMap.tileHeight = LAND_TILE;
    this.#landMap.visibilitor = new RectangularVisibilityArea(LAND_VIEW, LAND_VIEW);
    this.#landMap.addTileRenderer(tiles);
    parts.push({
      dispose: () => {
        tiles.dispose();
        this.#landMap.dispose();
      },
    });

    const arrow = assets.maiden.scene.getObjectByName('arrow');
    if (arrow === undefined) throw new Error('maiden.glb has no node named arrow');
    this.ride = keep(new Ride(assets, {land, air, trail: this.#trail, obstacles}));
    this.ride.place(START.x, START.z, Math.PI);
    shadow.add(this.ride.root);
    this.#herd = keep(new Herd(assets.unicorn, assets.gaits, {scene, land, air, trail: this.#trail, obstacles}));

    this.#arrows = keep(new Arrows(land, air, loose(arrow), this.#finds.discs));
    scene.add(
      this.#sky,
      this.#clouds.sprites,
      this.#ground,
      this.grass,
      this.#meadow.field,
      this.#finds.root,
      this.#motes,
      this.ride.root,
      this.#arrows,
    );

    this.#ground.water.mirrored.push(this.#sky, this.#clouds.sprites, this.#woods.root, this.#finds.root, this.ride.root);

    this.controls = keep(new Controls(canvas));
    this.controls.onRear = () => this.ride.rear();
    this.camera = new RideCamera(land);

    this.ride.onLanding = (place, hard) => {
      if (place.y < WATER_LEVEL) {
        this.#motes.burst('splash', place.setY(WATER_LEVEL));
        return;
      }
      if (hard < 0.3) return;
      this.#motes.burst('turf', place);
      if (hard > 0.6) this.#motes.burst('dust', place);
    };
    this.ride.onRelease = (from, speed) => this.#arrows.shoot(this.#aim(from, speed));
    this.#arrows.onStrike = (place, disc, ring) => {
      if (disc === undefined && place.y < WATER_LEVEL) {
        this.#motes.burst('splash', heart.copy(place).setY(WATER_LEVEL));
        return;
      }
      this.#motes.burst(disc === undefined ? 'turf' : 'sparks', place);
      this.#trail.leave({x: place.x, z: place.z, yaw: 0, radius: 0.4, push: 0.6, crush: 0.25, soil: 0, life: 9});
      if (disc !== undefined) this.onHit?.(ring);
    };
  }

  /** The start of an arrow from `from`: the way the camera looks, lofted. */
  #aim(from: Vector3, speed: number): ArrowStart {
    const yaw = this.#resting ? this.ride.yaw : this.camera.yaw;
    const loft = loftOf(this.#resting ? 0.1 : this.camera.pitch);
    start.x = from.x;
    start.y = from.y;
    start.z = from.z;
    start.vx = Math.sin(yaw) * Math.cos(loft) * speed;
    start.vy = Math.sin(loft) * speed;
    start.vz = Math.cos(yaw) * Math.cos(loft) * speed;
    return start;
  }

  /** One frame: `resting` while nobody holds the reins, and the unicorn finds its own way before the film cameras. */
  update(camera: PerspectiveCamera, renderer: WebGPURenderer, time: number, delta: number, resting: boolean): void {
    this.air.time.value = time;
    if (resting && !this.#resting) this.#autopilot.resume();
    this.#resting = resting;
    const look = this.controls.takeLook();
    const reins = resting ? this.#autopilot.steer(this.ride, delta) : this.controls.read();
    const {position} = this.ride;
    // the gust at the rider, near enough to the one the shader blows
    const along = position.x * WIND.x + position.z * WIND.y;
    const gust = smoothstep(0.42, 0.7, fbm((along - time * 8.5) / 47, 3.7, 2, 301));
    this.ride.update(delta, time, reins, resting ? this.ride.yaw : this.camera.yaw, gust);
    this.camera.update(camera, this.ride, delta, look, resting);
    camera.updateMatrixWorld();

    this.#follow(renderer, LAND_MS, COUNTRY_MS);
    this.#finds.follow(position, time);
    this.#wade(camera, delta);
    this.#budget.update(delta);
    this.#herd.update(delta, time, position, this.ride.yaw, camera.position);
    const drawn = this.ride.drawn;
    if (drawn > 0 && !resting) {
      this.ride.heart(heart);
      this.#arrows.preview(camera, this.#aim(heart, speedOfDraw(drawn)), drawn);
    } else {
      this.#arrows.preview(camera, undefined, 0);
    }
    this.#arrows.update(delta, camera);
    this.#motes.update(delta, camera);
    this.#sky.follow(camera.position);
    this.#clouds.update(camera.position, time);
    this.grass.update(camera);
    this.#meadow.field.update();
    this.#woods.update(camera, renderer, time, this.air.wind.value);
    this.#trail.render(renderer, position.x, position.z);
    this.#shadow.render(renderer, this.#scene, this.ride.heart(heart).setY(position.y + 1.4));
  }

  /** Has the lakes know how deep she stands in them. The legs of a wader show through the water, everybody else stands before it. */
  #wade(camera: PerspectiveCamera, delta: number): void {
    const {position, root, speed} = this.ride;
    const deep = smoothstep(0, 0.4, WATER_LEVEL - position.y);
    this.#stir = MathUtils.damp(this.#stir, deep * (0.35 + 0.65 * Math.min(1, speed / 2)), 4, delta);
    root.traverse((part) => {
      part.renderOrder = deep > 0 ? UNDER_WATER : 0;
    });
    this.#ground.flood(camera, position, this.#stir);
  }

  /** Has every map lay out its squares around the rider, and works out what of the land and the far country is new. */
  #follow(renderer: WebGPURenderer, landMs: number, countryMs: number): void {
    const {position} = this.ride;
    this.#landMap.centerX = position.x;
    this.#landMap.centerY = position.z;
    this.#landMap.update();
    this.#land.work(renderer, position.x, position.z, landMs);
    this.#ground.update(position, countryMs);
    this.#woods.follow(position);
    this.#meadow.follow(position);
  }

  /** One step of the first planting, a tenth of a second long; answers whether everything stands. */
  #growAll(renderer: WebGPURenderer): boolean {
    this.#follow(renderer, 50, 30);
    this.#budget.ms = 40;
    this.#budget.update(0);
    this.#budget.ms = PLANT_MS;
    return this.#land.settled && this.#ground.settled && this.#budget.settled;
  }

  dispose(): void {
    while (this.#parts.length > 0) this.#parts.pop()!.dispose();
  }
}

/** The arrow of the quiver taken out of her hands: at the origin, unturned, along +z. */
function loose(arrow: Object3D): Object3D {
  const copy = arrow.clone(true);
  copy.position.set(0, 0, 0);
  copy.quaternion.identity();
  copy.scale.setScalar(1);
  const holder = new Group();
  holder.add(copy);
  return holder;
}

/** What the loaded files hold on the GPU, to be let go of in one. */
function freeOf({store, unicorn, maiden, trees, props}: PrairieAssets): {dispose(): void} {
  const held = new Set<{dispose(): void}>();
  for (const {scene} of [unicorn, maiden, trees, props]) {
    scene.traverse((object) => {
      if (!(object instanceof Mesh)) return;
      held.add(object.geometry);
      for (const material of [object.material].flat() as (Material & {map?: Texture | null})[]) {
        if (material.map) held.add(material.map);
        held.add(material);
      }
    });
  }
  return {
    dispose: () => {
      for (const part of held) part.dispose();
      store.dispose();
    },
  };
}
