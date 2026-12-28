import {ParticleEmitter, type ParticleDef, PlantingBudget} from '@spearwolf/twopoint5d';
import {
  MathUtils,
  Object3D,
  type PerspectiveCamera,
  Raycaster,
  type Scene,
  Vector2,
  Vector3,
  type WebGPURenderer,
} from 'three/webgpu';
import type {GliderAssets} from './assets';
import {Autopilot} from './Autopilot';
import type {Controls, Order} from './Controls';
import {Craft} from './Craft';
import {Daylight} from './daylight';
import {Deliveries} from './Deliveries';
import {Film} from './Film';
import type {Finish} from './finish';
import {Flight} from './Flight';
import {FlightCamera} from './FlightCamera';
import {at, gorge} from './gorge';
import {Sheets} from './Growth';
import {type LandName, LANDS} from './lands';
import {Sky} from './Sky';
import {TileChart} from './TileChart';
import {Trails} from './Trails';
import {Walk} from './Walk';
import {World} from './World';

/** the milliseconds of a frame new land may take, in flight and behind the loading line */
const FRAME_BUDGET = 3;
const LOAD_BUDGET = 28;

const wake = (frame: string): ParticleDef => ({
  rate: 22,
  life: [0.35, 0.75],
  size: [2.4, 4.6],
  grow: 1.7,
  area: [1.6, 0.1, 1.6],
  velocity: [0, 2.2, 0],
  spread: [2.6, 1.2, 2.6],
  gravity: 3,
  opacity: 0.95,
  fade: [0.05, 0.45],
  frame,
});
const blast = (frame: string): ParticleDef => ({
  burst: {count: 13, seconds: 0.06},
  life: [0.5, 1],
  size: [3, 6.5],
  grow: 1.6,
  area: [1.4, 0.3, 1.4],
  velocity: [0, 4, 0],
  spread: [9, 3, 9],
  gravity: 6,
  fade: [0, 0.5],
  frame,
});

/** What the page shows of the ride. */
export interface Readings {
  land: LandName;
  onFoot: boolean;
  /** 0 the painted land, 1 its tiles from the glider, 2 from high above */
  open: number;
  speed: number;
  clearance: number;
  charge: number;
  count: number;
  film: boolean;
}

/** The demo: a courier over one of three lands, in the air or on foot, flown by the visitor or by itself. */
export class Courier {
  readonly flight = new Flight();
  readonly walk = new Walk();
  readonly film = new Film();
  readonly budget = new PlantingBudget(LOAD_BUDGET);
  readonly #assets: GliderAssets;
  readonly #scene: Scene;
  readonly #renderer: WebGPURenderer;
  readonly #controls: Controls;
  readonly #finish: Finish;
  readonly #day = new Daylight();
  readonly #autopilot = new Autopilot();
  readonly #eye = new FlightCamera();
  readonly #sky: Sky;
  readonly #craft: Craft;
  readonly #trails = new Trails();
  readonly #chart: TileChart;
  readonly #deliveries: Deliveries;
  readonly #sheets: Sheets;
  readonly #wake: ParticleEmitter[];
  readonly #blast: ParticleEmitter[];
  readonly #below = new Object3D();
  readonly #raycaster = new Raycaster();
  readonly #look = new Vector3();
  #world: World;
  #onFoot = false;
  #open = 0;
  #orbit = 0;
  #filming = false;
  /** where the picture was clicked, until the next frame casts the ray */
  #pointer: Vector2 | undefined;
  /** the way the camera of the walker looks, and the seconds the pilot still kneels after a landing */
  #heading = 0;
  #kneeling = 0;
  /** the frames the picture of an impact still stands */
  #flash = 0;
  #time = 0;
  /** no shake, no flash and no streaks for whom motion makes ill */
  calm = false;
  onDelivery: ((count: number) => void) | undefined;

  static async start(options: {
    scene: Scene;
    renderer: WebGPURenderer;
    assets: GliderAssets;
    controls: Controls;
    finish: Finish;
    land: LandName;
  }): Promise<Courier> {
    return new Courier(options, await Sheets.bake(options.renderer, options.assets.things.scene));
  }

  private constructor({scene, renderer, assets, controls, finish, land}: Parameters<typeof Courier.start>[0], sheets: Sheets) {
    this.#assets = assets;
    this.#scene = scene;
    this.#renderer = renderer;
    this.#controls = controls;
    this.#finish = finish;
    this.#sheets = sheets;
    this.#sky = new Sky(assets.paintings.sky, this.#day);
    this.#craft = new Craft(scene, this.#day, assets.glider, assets.pilot);
    this.#chart = new TileChart(this.#day.time);
    this.#deliveries = new Deliveries(this.#day.time);
    const {atlas, texture} = assets.dust;
    this.#wake = ['dust-1', 'dust-3'].map((frame) => new ParticleEmitter(wake(frame), {texture, atlas, origin: this.#below}));
    this.#blast = ['dust-2', 'dust-4'].map(
      (frame) => new ParticleEmitter(blast(frame), {texture, atlas, origin: this.#below, capacity: 60}),
    );
    scene.add(this.#sky, this.#trails, this.#deliveries.root, ...this.#wake, ...this.#blast);
    this.#world = this.#build(land);

    controls.onOrder = (order) => this.order(order);
    controls.onPoint = (x, y) => this.#point(x, y);
    this.flight.onEvent = (event) => {
      if (event === 'crash') {
        this.#blow(1);
        for (const emitter of this.#blast) emitter.fire();
      } else if (event === 'touch') this.#eye.hit(0.18);
      else if (event === 'brush') {
        this.#eye.hit(0.3);
        this.#blast[0]!.fire();
      } else if (event === 'relaunch') {
        this.#eye.cut(this.flight);
        this.#trails.begin(this.#craft.tips);
      }
    };
    this.walk.onLand = (speed) => {
      if (speed < 14) return;
      this.#blow(Math.min(0.8, speed / 50));
      for (const emitter of this.#blast) emitter.fire();
    };
  }

  #build(name: LandName): World {
    const {low, wide} = LANDS[name];
    Object.assign(this.#autopilot, {close: low, wide});
    const {assets, sheets} = {assets: this.#assets, sheets: this.#sheets};
    return new World(this.#scene, name, assets, sheets, {
      day: this.#day,
      budget: this.budget,
      craft: this.#craft,
      chart: this.#chart,
    });
  }

  get settled(): boolean {
    return this.#world.settled;
  }

  get readings(): Readings {
    const {flight, walk} = this;
    return {
      land: this.#world.name,
      onFoot: this.#onFoot,
      open: this.#open,
      speed: this.#onFoot ? walk.speed : flight.speed,
      clearance: this.#onFoot ? 0 : flight.clearance,
      charge: flight.charge,
      count: this.#deliveries.count,
      film: this.#filming,
    };
  }

  /** Puts the glider over the gorge near a place, and flies `seconds` of its line before anybody looks. */
  begin(x: number, z: number, seconds = 0, part = 0): void {
    for (let i = 0; i < 6; i++) {
      const off = gorge(x, z);
      x -= off * at.z;
      z += off * at.x;
    }
    gorge(x, z);
    const {land} = this.#world;
    const ground = {height: land.heightAt};
    this.flight.launch(x, land.heightAt(x, z) + 70, z, Math.atan2(at.x, at.z));
    this.#autopilot.start(part);
    for (let t = 0; t < seconds; t += 1 / 60)
      this.flight.step(1 / 60, this.#autopilot.steer(1 / 60, this.flight, ground), ground);
    this.#eye.cut(this.flight);
    this.#craft.fly(1, this.flight);
    this.#trails.begin(this.#craft.tips);
    this.#deliveries.next(this.flight.x, this.flight.z, this.flight.yaw, ground, land.wide);
  }

  order(order: Order): void {
    if (order === 'open') this.#open = (this.#open + 1) % 3;
    else if (order === 'foot') this.#changeFeet();
    else if (order !== this.#world.name) this.#travel(order);
  }

  /** Another function, another land: the glider stays where it is, over the same gorge. */
  #travel(name: LandName): void {
    this.#world.dispose();
    this.#world = this.#build(name);
    this.budget.ms = LOAD_BUDGET;
    this.#blow(0.4, 5);
    const {flight, walk} = this;
    const {heightAt} = LANDS[name];
    flight.y = Math.max(flight.y, heightAt(flight.x, flight.z) + 45);
    if (this.#onFoot) walk.drop(walk.x, heightAt(walk.x, walk.z) + 3, walk.z, walk.yaw, 0, 0);
    const {target, chosen} = this.#deliveries;
    this.#deliveries.place(target.x, target.z, this.#world, chosen);
  }

  /** Out of the wing onto the ground, or off again. */
  #changeFeet(): void {
    const {flight, walk} = this;
    if (this.#onFoot) {
      this.#onFoot = false;
      flight.launch(walk.x, walk.y + 3, walk.z, walk.yaw, 38, 0.75);
      flight.charge = Math.max(flight.charge, 0.5);
      this.#below.position.set(walk.x, walk.y, walk.z);
      for (const emitter of this.#blast) emitter.fire();
      this.#craft.fly(0, flight);
      this.#trails.begin(this.#craft.tips);
      this.#eye.hit(0.25);
    } else if (flight.crashed < 0) {
      this.#onFoot = true;
      walk.drop(flight.x, flight.y - 1.4, flight.z, flight.yaw, Math.min(16, flight.speed * 0.35), 2);
      this.#orbit = 0;
      this.#heading = flight.yaw;
    }
  }

  #blow(strength: number, frames = 3): void {
    this.#eye.hit(strength);
    if (!this.calm) this.#flash = frames;
  }

  /** A click on a hillside: the next delivery goes there. */
  #point(x: number, y: number): void {
    this.#pointer = new Vector2(x, y);
  }

  /** One frame. `resting` is whether nobody steers. */
  update(camera: PerspectiveCamera, seconds: number, resting: boolean): void {
    const {flight, walk} = this;
    const world = this.#world;
    this.#time += seconds;
    this.#day.time.value = this.#finish.time.value = this.#time;
    this.#eye.calm = this.calm;

    // 1. the ground under the place where the flight begins this frame
    const [x, z] = this.#onFoot ? [walk.x, walk.z] : [flight.x, flight.z];
    world.follow(this.#renderer, x, z);
    if (this.budget.ms !== FRAME_BUDGET && world.settled) this.budget.ms = FRAME_BUDGET;

    // 2. whoever moves, moves over that ground
    const stick = this.#controls.read();
    if (resting && this.#onFoot) this.#changeFeet();
    if (this.#onFoot) this.#stroll(seconds, stick.roll, -stick.pitch, stick.boost);
    else {
      const goal = this.#deliveries.target;
      const swerve = resting ? world.swerve(flight.x, flight.y, flight.z, flight.yaw, 85) : 0;
      flight.step(seconds, resting ? this.#autopilot.steer(seconds, flight, world, goal, swerve) : stick, world);
      if (world.strikes(flight.x, flight.y, flight.z)) flight.strike();
      else if (world.brushes(flight.x, flight.y, flight.z, 2.4)) flight.brush(seconds);
      this.#craft.fly(seconds, flight);
      if (this.#deliveries.update(seconds, flight.x, flight.y, flight.z, world)) this.#deliver();
    }
    if (this.#onFoot) this.#deliveries.update(seconds, Number.MAX_VALUE, 0, 0, world);

    // 3. the camera, and what depends on where it stands
    if (resting && !this.#filming && this.#time > 1) this.film.start();
    this.#filming = resting;
    if (this.#open === 2) this.#hawk(camera);
    else if (this.#onFoot) this.#shoulder(camera, seconds);
    else if (!resting || this.calm || !this.film.take(camera, seconds, flight, world))
      this.#eye.chase(camera, seconds, flight, world);
    else this.#eye.cut(flight);

    const chart = this.#chart.open;
    chart.value += ((this.#open > 0 ? 1 : 0) - chart.value) * (1 - Math.exp(-seconds * 7));
    const high = this.#open === 2 ? 1 : 0;
    this.#day.clear.value += (high - this.#day.clear.value) * (1 - Math.exp(-seconds * 7));
    // from up there the wing would be a dot
    this.#craft.root.scale.setScalar(high ? 14 : 1);
    world.update(camera, this.#renderer, seconds, this.#time);
    this.#sky.update(camera.position);
    this.#trails.visible = !this.#onFoot && flight.crashed < 0 && !high;
    this.#trails.update(seconds, this.#craft.tips, camera.position);
    this.#dust(seconds, camera);
    if (this.#pointer) this.#aim(camera, this.#pointer);

    const fast = MathUtils.clamp((flight.speed - 52) / 40, 0, 1);
    const rush = this.calm || this.#onFoot || this.#open === 2 ? 0 : Math.max(fast, flight.boosting ? 0.7 : 0);
    this.#finish.rush.value += (rush - this.#finish.rush.value) * (1 - Math.exp(-seconds * 6));
    this.#finish.impact.value = this.#flash > 0 ? 1 : 0;
    this.#flash--;
  }

  #deliver(): void {
    const {flight} = this;
    this.#blow(0.25, 2);
    flight.charge = 1;
    this.onDelivery?.(this.#deliveries.count);
    this.#deliveries.next(flight.x, flight.z, flight.yaw, this.#world, this.#world.land.wide);
  }

  #aim(camera: PerspectiveCamera, pointer: Vector2): void {
    this.#pointer = undefined;
    this.#raycaster.setFromCamera(pointer, camera);
    const place = this.#world.hit(this.#raycaster);
    if (place) this.#deliveries.place(place.x, place.z, this.#world, true);
  }

  #stroll(seconds: number, aside: number, ahead: number, jump: boolean): void {
    const {walk} = this;
    this.#orbit -= this.#controls.takeLook() * 0.005;
    const going = aside !== 0 || ahead !== 0;
    // against the way the camera looks; along +Z the right hand is at -X
    const towards = going ? this.#orbit + this.#heading + Math.atan2(-aside, ahead) : undefined;
    if (jump) walk.jump();
    const hit = walk.standing;
    walk.step(seconds, towards, this.#world);
    if (!hit && walk.standing && walk.impact > 14) this.#kneeling = 0.55;
    this.#kneeling -= seconds;
    if (!walk.standing) this.#craft.pose('fall', 0.12);
    else if (this.#kneeling > 0) {
      this.#craft.pose('land', 0.05);
      walk.speed *= Math.exp(-seconds * 14);
    } else this.#craft.pose(walk.speed > 0.8 ? 'run' : 'idle', 0.22);
    this.#craft.walk(seconds, walk);
  }

  /** Over the shoulder of the walker, who turns the camera along by walking. */
  #shoulder(camera: PerspectiveCamera, seconds: number): void {
    const {walk} = this;
    if (walk.speed > 1 && walk.standing) {
      const turn = Math.atan2(Math.sin(walk.yaw - this.#heading - this.#orbit), Math.cos(walk.yaw - this.#heading - this.#orbit));
      if (Math.abs(turn) < 2.4) this.#heading += turn * (1 - Math.exp(-seconds * 1.1));
    }
    const way = this.#heading + this.#orbit;
    const {eye} = this.#eye;
    this.#look.set(
      walk.x - Math.sin(way) * 5.4 - Math.cos(way) * 0.9,
      walk.y + 2.5,
      walk.z - Math.cos(way) * 5.4 + Math.sin(way) * 0.9,
    );
    eye.lerp(this.#look, 1 - Math.exp(-seconds * 9));
    eye.y = Math.max(eye.y, this.#world.height(eye.x, eye.z) + 0.8);
    camera.position.copy(eye);
    camera.up.set(0, 1, 0);
    this.#look.set(walk.x + Math.sin(way) * 7, walk.y + 1.5, walk.z + Math.cos(way) * 7);
    camera.lookAt(this.#look);
    camera.fov = 58;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }

  /** From high above, where the windows of the three levels are seen travelling along. */
  #hawk(camera: PerspectiveCamera): void {
    const {x, y, z} = this.#onFoot ? this.walk : this.flight;
    camera.position.set(x - 700, y + 1150, z - 900);
    camera.up.set(0, 1, 0);
    camera.fov = 50;
    camera.lookAt(x, y, z);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }

  #dust(seconds: number, camera: PerspectiveCamera): void {
    const {flight} = this;
    const low = !this.#onFoot && flight.crashed < 0 && flight.clearance < 6.5;
    if (!this.#onFoot) {
      this.#below.position.set(flight.x, flight.y - flight.clearance + 0.6, flight.z);
      this.#below.position.addScaledVector(this.#look.set(...flight.ahead), -3);
    } else this.#below.position.set(this.walk.x, this.walk.y + 0.3, this.walk.z);
    this.#below.updateMatrixWorld();
    for (const emitter of this.#wake) {
      emitter.hold(low);
      emitter.step(seconds, camera);
    }
    for (const emitter of this.#blast) emitter.step(seconds, camera);
  }

  dispose(): void {
    this.#world.dispose();
    for (const emitter of [...this.#wake, ...this.#blast]) emitter.dispose();
    this.#deliveries.dispose();
    this.#trails.dispose();
    this.#craft.dispose();
    this.#sky.dispose();
    this.#chart.dispose();
    this.#sheets.dispose();
  }
}
