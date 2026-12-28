import {AABB2, PlantingBudget} from '@spearwolf/twopoint5d';
import {color, texture, uniform, uv} from 'three/tsl';
import {
  Group,
  type Material,
  Mesh,
  type MeshStandardMaterial,
  type MeshToonNodeMaterial,
  type Object3D,
  type PerspectiveCamera,
  type Scene,
  SkinnedMesh,
  Vector3,
  type WebGPURenderer,
} from 'three/webgpu';
import {Autopilot} from './Autopilot';
import type {DeadMileAssets} from './assets';
import {Car} from './Car';
import {ChaseCamera} from './ChaseCamera';
import {type Contact, touches} from './crash';
import {Drive, type Pedals} from './Drive';
import {Dust} from './Dust';
import {Ground} from './Ground';
import {Horde} from './Horde';
import {Horizon} from './Horizon';
import {ASPHALT, highwayAt, offRoad} from './highways';
import {flickerAt, Lamps} from './Lamps';
import {Look, type N, poisonOf} from './look';
import {Scrub} from './Scrub';
import {type Solid, Wasteland} from './Wasteland';

/** the circles the car is made of for what it runs into: metres ahead of its middle, and their radius */
const HULL = [1.55, 0, -1.5] as const;
const HULL_RADIUS = 1.02;
/** how near it has to come to a crate or a can */
const GRASP = 1.5;
/** metres from a siren at which it starts to howl */
const TRIPWIRE = 24;
/** seconds a full bottle lasts, and what a can puts into it */
const [BOTTLE, CAN] = [6, 2.5];
/** the milliseconds of a frame the squares may take */
const BUDGET = 3;

export interface DeadMileOptions {
  scene: Scene;
  assets: DeadMileAssets;
  seed: number;
}

const contact: Contact = {nx: 0, nz: 0, depth: 0};
const reach = new AABB2();
const place = new Vector3();

/** The whole game: a car, the world its squares set down, and what happens where the two meet. */
export class DeadMile {
  readonly budget = new PlantingBudget(BUDGET);
  readonly drive = new Drive();
  readonly camera = new ChaseCamera();
  readonly look = new Look();
  readonly horde: Horde;
  /** what was taken or broken in this world, by the `id` of the thing */
  readonly gone = new Set<string>();
  world: Wasteland;
  seed: number;
  scrap = 0;
  boost = BOTTLE / 2;
  /** the milliseconds the squares took in the last frame */
  spent = 0;
  /** called with the number of the dead a siren woke */
  onSiren: ((woken: number) => void) | undefined;

  readonly #scene: Scene;
  readonly #assets: DeadMileAssets;
  readonly #models: Record<string, Object3D>;
  readonly #materials: Material[] = [];
  readonly #neon = uniform(1);
  readonly #car: Car;
  readonly #ground: Ground;
  readonly #horizon: Horizon;
  readonly #lamps = new Lamps();
  readonly #dust: Dust;
  readonly #autopilot = new Autopilot();
  readonly #howled = new Set<string>();
  readonly #near: Solid[] = [];
  #scrub: Scrub;
  #filming = false;
  #rehearsal: {parade: Group; frames: number} | undefined;

  constructor({scene, assets, seed}: DeadMileOptions) {
    this.#scene = scene;
    this.#assets = assets;
    this.seed = seed;
    const {look} = this;
    scene.fogNode = look.fog;
    this.#models = this.#dress(assets);
    this.horde = new Horde(assets.dead.scene, assets.dead.clips, look);
    this.horde.onHit = (x, z) => {
      this.#dust.burst('cloud', place.set(x, 1, z));
      this.camera.shake(0.12);
    };
    this.horde.onBurst = (at) => this.#dust.burst('cloud', at);
    this.#car = new Car(assets.car, look);
    this.#ground = new Ground(look, assets.dirt, assets.asphalt);
    this.#horizon = new Horizon(look, assets.horizon);
    this.#dust = new Dust(assets.dust, this.#car.tail);
    scene.add(look.sun, look.sun.target, look.sky, look.fill, look.fill.target, ...this.#lamps.lights);
    scene.add(this.#horizon.root, this.#ground.mesh, this.#car.root, this.horde.root, this.#dust.root);
    [this.world, this.#scrub] = this.#settle();
    this.#start();
  }

  /** The materials of the models, one for each picture, and the shine of what shines. */
  #dress({props, wrecks}: DeadMileAssets): Record<string, Object3D> {
    const {look} = this;
    const made = new Map<Material, MeshToonNodeMaterial>();
    const materialOf = (painted: MeshStandardMaterial): MeshToonNodeMaterial => {
      let material = made.get(painted);
      if (material === undefined) {
        const {map, name} = painted;
        const texel: N = map ? texture(map, uv()) : null;
        if (name === 'neon')
          material = look.toon({map, alphaTest: 0.5, glow: texel.rgb.mul(poisonOf(texel)).mul(2).mul(this.#neon)});
        else if (name === 'glow')
          material = look.toon({tint: '#000000', glow: color('#b4ff0a').mul(this.#neon.mul(0.3).add(0.75))});
        else if (name === 'prints') material = look.toon({map, shaded: true, alphaTest: 0.5});
        else if (name === 'walls') material = look.toon({map, shaded: true});
        else material = look.toon({map, glow: texel.rgb.mul(poisonOf(texel)).mul(0.5)});
        made.set(painted, material);
        this.#materials.push(material);
      }
      return material;
    };
    const models = {...props, ...wrecks};
    for (const model of Object.values(models)) {
      model.traverse((part) => {
        if (!(part instanceof Mesh)) return;
        part.material = materialOf(part.material as MeshStandardMaterial);
        part.castShadow = part.receiveShadow = true;
      });
    }
    return models;
  }

  #settle(): [Wasteland, Scrub] {
    const {seed, budget, gone, horde, look} = this;
    const world = new Wasteland({models: this.#models, budget, seed, gone, horde});
    const scrub = new Scrub(look, this.#assets.scrub, budget, seed);
    this.#scene.add(world.things.root, scrub.field);
    return [world, scrub];
  }

  /** Another seed, another world: the squares of the old one are undone, down to the last collider. */
  resettle(seed: number): void {
    this.world.dispose();
    this.#scrub.dispose();
    this.seed = seed;
    this.gone.clear();
    this.horde.fallen.clear();
    this.#howled.clear();
    this.#ground.tracks.clear();
    this.scrap = 0;
    this.boost = BOTTLE / 2;
    [this.world, this.#scrub] = this.#settle();
    this.#start();
  }

  #start(): void {
    this.drive.place(highwayAt(0) + 2.6, 34, Math.PI, 16);
    this.camera.settle(this.drive);
  }

  /**
   * One of everything, below the ground and never culled: drawn while the page still loads, it has the shaders of the
   * whole world built before the drive begins, and none of them on the road. It leaves the scene and is not let go of: with
   * the last thing drawn by a shader three.js throws the shader away, and a wreck miles ahead would have it built again.
   */
  #parade(): Group {
    const parade = new Group();
    parade.position.y = -40;
    for (const model of Object.values(this.#models)) parade.add(model.clone());
    parade.add(...this.horde.sample());
    parade.traverse((part) => {
      part.frustumCulled = false;
    });
    this.#scene.add(parade);
    for (const kind of ['cloud', 'sparks', 'scrap'] as const) this.#dust.burst(kind, place.set(0, -40, 0));
    return parade;
  }

  /** Works on what the first picture shows, `ms` milliseconds of a frame at a time; answers whether all of it stands. */
  prepare(camera: PerspectiveCamera, ms: number): boolean {
    this.world.follow(this.drive.x, this.drive.z);
    this.#scrub.follow(this.drive.x, this.drive.z);
    this.budget.ms = ms;
    this.budget.update(0);
    this.budget.ms = BUDGET;
    this.#scrub.field.update();
    if (this.#rehearsal === undefined) this.#rehearsal = {parade: this.#parade(), frames: 4};
    this.#dust.update(0.01, camera, 1);
    if (this.#rehearsal.frames-- > 0 || !this.budget.settled) return false;
    this.#rehearsal.parade.traverse((part) => {
      if (part instanceof SkinnedMesh) part.skeleton.dispose();
    });
    this.#rehearsal.parade.removeFromParent();
    return true;
  }

  /** One frame. Without `pedals` nobody drives: the car finds its own way, and the camera makes a film of it. */
  update(camera: PerspectiveCamera, renderer: WebGPURenderer, time: number, delta: number, pedals: Pedals | undefined): void {
    const {drive, world} = this;
    this.look.time.value = time;
    const filming = pedals === undefined;
    if (filming && !this.#filming) this.#autopilot.resume(drive);
    this.#filming = filming;
    const feet = pedals ?? this.#autopilot.steer(drive, world.solids, delta);
    const boosting = feet.boost && this.boost > 0 && feet.throttle > 0;
    if (boosting) this.boost = Math.max(0, this.boost - delta);
    const onAsphalt = offRoad(drive.x, drive.z) < ASPHALT + 0.5;
    drive.update(delta, {...feet, boost: boosting}, onAsphalt);
    this.#meet();
    this.#listen();

    // the squares: the windows say which, the budget has them made
    const before = performance.now();
    world.follow(drive.x, drive.z);
    this.#scrub.follow(drive.x, drive.z);
    this.budget.update(delta);
    this.spent = performance.now() - before;
    this.#scrub.field.update();

    this.horde.update(delta, drive, world.solids);
    this.#car.update(drive, delta, time, feet.throttle < 0 || feet.handbrake, onAsphalt ? 0.25 : 1);
    this.camera.update(camera, drive, delta, time, filming, boosting);
    if (filming && this.#isHidden(camera)) this.camera.cut();
    this.look.follow(drive.x + Math.sin(drive.yaw) * 45, drive.z + Math.cos(drive.yaw) * 45);
    this.#horizon.follow(camera.position);
    this.#neon.value = flickerAt(time, 0.4, 0.8 * this.#lamps.unrest);
    this.#lamps.update(world.lamps, drive.x, drive.z, time);
    const speed = Math.abs(drive.speed);
    this.#dust.update(
      delta,
      camera,
      Math.min(1, (speed / 30) * (onAsphalt ? 0.22 + drive.slip * 1.3 : 0.9) + (boosting ? 0.3 : 0)),
    );
    this.#ground.update(renderer, drive, delta, Math.min(1, drive.slip * 1.6 + (feet.handbrake && speed > 4 ? 0.7 : 0)));
  }

  /** Whether something as large as a bus stands between the camera of the film and the car. */
  #isHidden({position}: PerspectiveCamera): boolean {
    if (position.y > 4) return false;
    const [dx, dz] = [this.drive.x - position.x, this.drive.z - position.z];
    // from the camera most of the way to the car: what stands right beside the car hides nothing
    for (const t of [0, 0.25, 0.5, 0.7]) {
      const [x, z] = [position.x + dx * t, position.z + dz * t];
      for (const solid of this.world.solids.findWithin(reach.set(x - 1, z - 1, 2, 2), this.#near)) {
        if (Math.max(solid.halfX, solid.halfZ) > 1.8 && touches(solid, x, z, 0.8, contact)) return true;
      }
    }
    return false;
  }

  /** What the car runs into: `solids` answers a handful of things near it, however large the world is. */
  #meet(): void {
    const {drive, world} = this;
    world.solids.findWithin(reach.set(drive.x - 5, drive.z - 5, 10, 10), this.#near);
    for (const solid of this.#near) {
      const {kind} = solid.thing;
      if (kind === 'crate' || kind === 'fuel') {
        const [sin, cos] = [Math.sin(drive.yaw), Math.cos(drive.yaw)];
        const along = Math.max(-1.6, Math.min(1.8, (solid.x - drive.x) * sin + (solid.z - drive.z) * cos));
        if (Math.hypot(solid.x - drive.x - sin * along, solid.z - drive.z - cos * along) < GRASP) this.#take(solid);
        continue;
      }
      for (const along of HULL) {
        const x = drive.x + Math.sin(drive.yaw) * along;
        const z = drive.z + Math.cos(drive.yaw) * along;
        if (!touches(solid, x, z, HULL_RADIUS, contact)) continue;
        const hit = drive.bounce(contact, along);
        if (hit < 3) continue;
        this.camera.shake(hit * 0.032);
        this.#car.jolt(hit);
        place.set(x - contact.nx * HULL_RADIUS, 0.7, z - contact.nz * HULL_RADIUS);
        this.#dust.burst('sparks', place);
        if (hit > 9) this.#dust.burst('cloud', place);
      }
    }
  }

  /** Written down by its `id`, so the square comes back without it; and gone from the square that stands. */
  #take(solid: Solid): void {
    const {id, kind, x, z} = solid.thing;
    this.gone.add(id);
    this.world.remove(solid);
    if (kind === 'crate') this.scrap += 5 + (Math.abs(Math.round(x + z)) % 11);
    else this.boost = Math.min(BOTTLE, this.boost + CAN);
    this.#dust.burst('scrap', place.set(x, 0.7, z));
    if (kind === 'crate') this.camera.shake(0.07);
  }

  /** The sirens near the road, each howls once. */
  #listen(): void {
    for (const {id, x, z} of this.world.sirens) {
      if (this.#howled.has(id) || Math.hypot(x - this.drive.x, z - this.drive.z) > TRIPWIRE) continue;
      this.#howled.add(id);
      this.onSiren?.(this.horde.wake(x, z));
    }
  }

  horn(): void {
    this.horde.wake(this.drive.x, this.drive.z, 70);
  }

  /** Calms the picture for whom flashes and shaking make ill. */
  set calm(calm: boolean) {
    this.camera.unrest = this.#lamps.unrest = calm ? 0 : 1;
  }

  dispose(): void {
    this.world.dispose();
    this.#scrub.dispose();
    this.horde.dispose();
    this.#car.dispose();
    this.#ground.dispose();
    this.#horizon.dispose();
    this.#dust.dispose();
    this.#lamps.dispose();
    this.look.dispose();
    for (const material of this.#materials) material.dispose();
    this.#scene.fogNode = null;
  }
}
