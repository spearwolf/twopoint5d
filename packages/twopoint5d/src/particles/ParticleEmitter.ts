import {type Camera, Group, Matrix4, type Object3D, type Texture, Vector3} from 'three/webgpu';
import type {Motion} from '../display/FramePacer.js';
import {FeatureSprites} from '../sprites/FeatureSprites/FeatureSprites.js';
import {prepareSpriteFrame} from '../sprites/features/AtlasFrame.js';
import type {FeatureSpritesMaterialParameters} from '../sprites/FeatureSprites/FeatureSpritesMaterial.js';
import {TextureAtlas, type TextureAtlasFrame} from '../texture/TextureAtlas.js';
import {assertWholeNumber} from '../utils/assertWholeNumber.js';
import {describeValue} from '../utils/describeValue.js';
import {isFiniteNumber} from '../utils/isFiniteNumber.js';
import {isObject} from '../utils/isObject.js';
import {isObject3D} from '../utils/isObject3D.js';
import {isRecord} from '../utils/isRecord.js';
import {sortSlots} from '../vertex-objects/sortSlots.js';
import type {AttributeBuffer} from '../vertex-objects/VertexObjectBuffer.js';
import {capacityOfChecked} from './capacityOf.js';
import {type CheckedParticleDef, checkParticleDef, type ParticleDef} from './particleDef.js';
import {ParticleKind, type ParticleSpriteApi} from './particleKind.js';

/** The options of a {@link ParticleEmitter}. */
export interface ParticleEmitterOptions {
  /** The texture the particles are drawn from: the `colorMap` of the mesh. It stays the caller's. */
  texture: Texture;
  /** The frames `frame`, `frames` and `splash.frame` of the def name. It stays the caller's. */
  atlas?: TextureAtlas<unknown>;
  /** Names the emitter in messages: `ParticleEmitter "breath": …`. */
  name?: string;
  /**
   * The most particles alive at once, a whole number of 1 or more; default `capacityOf(def)`, which
   * counts one burst at a time. An emitter that fires again while the particles of its last burst
   * still live needs a multiple of it, one for each burst alive at once.
   */
  capacity?: number;
  /** Where particles are born; default the origin of the emitter. */
  origin?: Object3D;
  /**
   * The seed of the random draws, a whole number: two emitters of one def and one seed, stepped alike,
   * draw the same particles — for tests and replays. Default: a seed drawn from `Math.random()`.
   */
  seed?: number;
  /**
   * The parameters of the material of the mesh — `transparent` (default `true`), `depthWrite`
   * (default `false`), `blending` and the rest. The textures, the placement, the capacity, the
   * geometry and the passes are the emitter's own.
   */
  material?: Omit<FeatureSpritesMaterialParameters, 'textures' | 'placement' | 'resources' | 'pass'>;
}

const OPTION_KEYS: readonly string[] = ['texture', 'atlas', 'name', 'capacity', 'origin', 'seed', 'material'];

// the keys of FeatureSprites that are no material parameter, and the material parameters the emitter sets itself
const OWN_MATERIAL_KEYS: readonly string[] = [
  'capacity',
  'geometry',
  'material',
  'grow',
  'passes',
  'attributeUsage',
  'baseArgs',
  'textures',
  'placement',
  'resources',
  'pass',
];

// the slots of the scratch of an emitter: fractions handed from one method to the next travel through
// it, never as arguments or answers — V8 boxes a fraction handed to a call it leaves un-inlined
const S_DT = 0; // the seconds of the step
const S_ADVANCE = 1; // the seconds #advance() moves a particle on
const S_AGE = 2; // the age #birth() gives a particle
const S_UX = 3; // the unit vector of the gravity, which a splash needs
const S_UY = 4;
const S_UZ = 5;

const HOLD_UNKNOWN = -1;
const HOLD_OFF = 0;
const HOLD_ON = 1;

// read once into a constant of this module, so the sort of a step never touches an imported binding:
// a module runner that rewrites imports, as the one Vitest runs specs and benches in does, turns
// every read of one into a property read on a module object
const sortParticleOrder: typeof sortSlots = sortSlots;

// An attribute of the mesh, written straight into its buffer at a slot: the record of the buffer
// stays for the life of the pool, its array is read at each step. An accessor of a sprite would take
// each value as an argument, which V8 boxes where it leaves the accessor un-inlined, and a sprite is a
// vertex object, which a particle that lives and dies with it would allocate
interface Attribute {
  readonly record: AttributeBuffer;
  readonly offset: number;
}

/**
 * CPU particles of one {@link ParticleDef}, drawn as billboards in one mesh the emitter owns — its
 * only child. Hold it with {@link hold} or {@link fire} a burst, call {@link step} once per frame
 * before the render, and add it to the scene; its particles live in its local space.
 */
export class ParticleEmitter extends Group {
  /** A checked, deep-frozen copy of the def; the def handed in stays the caller's. */
  readonly def: Readonly<ParticleDef>;
  /** The mesh of the particles; the emitter owns it and writes its buffers. */
  readonly mesh: FeatureSprites<ParticleSpriteApi>;
  /** The most particles alive at once. */
  readonly capacity: number;

  readonly #def: CheckedParticleDef;
  readonly #name: string | undefined;
  // the state of the xorshift32 generator of the draws: integer arithmetic on a typed array, where a call
  // of Math.random() or of a function of the caller answers a heap number with each draw
  readonly #rng = new Uint32Array(1);
  // the draws of one birth, made in one go by #draw()
  readonly #d = new Float64Array(10);
  #origin: Object3D | undefined;
  #share = 1;
  #disposed = false;

  #hold = HOLD_UNKNOWN;
  #rateCarry = 0;
  #nextPuff = 0;
  #burstLeft = 0;
  #burstTotal = 0;
  #burstClock = 0;

  #count = 0;
  #drawn = 0;
  #cleared = false;
  #warnedFull = false;

  // the particles, in the order they were born: three numbers a particle for the vectors
  readonly #pos: Float64Array;
  readonly #vel: Float64Array;
  readonly #born: Float64Array;
  readonly #age: Float64Array;
  readonly #life: Float64Array;
  readonly #size: Float64Array;
  readonly #angle: Float64Array;
  readonly #spin: Float64Array;
  readonly #droplet: Uint8Array;

  // where the particles of a step landed, to be turned into droplets once the living are kept
  readonly #landed: Float64Array;

  // the frames, prepared once: tex coords, diagonal flip and trim, nine numbers a frame; the aspect of
  // each untrimmed picture, NaN for the whole texture, whose picture may arrive later
  readonly #frames: Float64Array;
  readonly #aspects: Float64Array;
  // the frames of a particle are 0 … #particleFrames − 1; a droplet shows #dropletFrame
  readonly #particleFrames: number;
  readonly #dropletFrame: number;

  // the draw order of a step with a camera: the view z of each particle, and the particles by it;
  // sortSlots() answers its result in #order or in its scratch, and the two swap where it is the scratch
  readonly #keys: Float64Array;
  #order: Uint32Array;
  #orderScratch: Uint32Array;
  // the order of the last step is the start of the sort of this one: #ordered entries of #order, carried
  // through the passes that keep the living — the index of each particle after #ageAndMove() in #remap,
  // after #land() in #landMap, -1 for one that went; 0 where the last step was not sorted
  #ordered = 0;
  readonly #remap: Int32Array;
  readonly #landMap: Int32Array;
  readonly #seen: Uint8Array;
  readonly #view = new Matrix4();

  // the point particles of a step are born at, in the local space of the emitter
  readonly #at = new Vector3();
  readonly #s = new Float64Array(6);

  readonly #position: Attribute;
  readonly #quadSize: Attribute;
  readonly #rotation: Attribute;
  readonly #texCoords: Attribute;
  readonly #texFlip: Attribute;
  readonly #texTrim: Attribute;
  readonly #color: Attribute;
  readonly #fade: Attribute;
  readonly #emission: Attribute;

  readonly #texture: Texture;

  constructor(def: ParticleDef, options: ParticleEmitterOptions) {
    super();
    const where = 'new ParticleEmitter()';
    const checked = checkParticleDef(def, where);
    const opts = checkOptions(options, where);

    this.#def = checked;
    this.def = checked.def;
    this.#name = opts.name;
    // xorshift32 never leaves a state of 0, nor reaches one
    this.#rng[0] = (opts.seed ?? Math.floor(Math.random() * 2 ** 32)) >>> 0 || 0x9e3779b9;
    this.#origin = opts.origin;
    this.#texture = opts.texture;
    this.capacity = opts.capacity ?? capacityOfChecked(checked);

    const n = this.capacity;
    this.#pos = new Float64Array(n * 3);
    this.#vel = new Float64Array(n * 3);
    this.#born = new Float64Array(n * 3);
    this.#age = new Float64Array(n);
    this.#life = new Float64Array(n);
    this.#size = new Float64Array(n);
    this.#angle = new Float64Array(n);
    this.#spin = new Float64Array(n);
    this.#droplet = new Uint8Array(n);
    this.#landed = new Float64Array(n * 3);
    this.#keys = new Float64Array(n);
    this.#order = new Uint32Array(n);
    this.#orderScratch = new Uint32Array(n);
    this.#remap = new Int32Array(n);
    this.#landMap = new Int32Array(n);
    this.#seen = new Uint8Array(n);

    const frames = framesOf(checked, opts.atlas, where);
    this.#particleFrames = frames.particleFrames;
    this.#dropletFrame = frames.dropletFrame;
    this.#frames = frames.prepared;
    this.#aspects = frames.aspects;

    const material = opts.material;
    this.mesh = new FeatureSprites(ParticleKind, {
      capacity: n,
      ...material,
      textures: {colorMap: opts.texture},
      transparent: material?.transparent ?? true,
      depthWrite: material?.depthWrite ?? false,
    });
    this.mesh.name = 'twopoint5d.ParticleEmitter.mesh';
    this.mesh.frustumCulled = false;
    this.add(this.mesh);

    this.#position = this.#attribute('instancePosition');
    this.#quadSize = this.#attribute('quadSize');
    this.#rotation = this.#attribute('rotation');
    this.#texCoords = this.#attribute('texCoords');
    this.#texFlip = this.#attribute('texFlipDiagonal');
    this.#texTrim = this.#attribute('texTrim');
    this.#color = this.#attribute('color');
    this.#fade = this.#attribute('fade');
    this.#emission = this.#attribute('emission');
  }

  /** The particles alive. (`count` is a field three's renderer reads off an object, so it is not taken.) */
  get alive(): number {
    return this.#count;
  }

  /**
   * Whether {@link step} has anything to do: something is alive, a held `rate` or `puffs` emitter emits, a burst is
   * still to come, the interval after the last puff of an emitter let go still runs, or particles taken by
   * {@link clearParticles} still stand in the mesh. A host may leave `step()` out while it is `false`.
   */
  get busy(): boolean {
    if (this.#disposed) return false;
    if (this.#count > 0 || this.#cleared || this.#burstLeft > 0 || this.#nextPuff > 0) return true;
    return this.#hold === HOLD_ON && this.#def.mode !== 'burst';
  }

  get isDisposed(): boolean {
    return this.#disposed;
  }

  /** Where particles are born: the world position of this node, at each birth, in the space of the emitter. */
  get origin(): Object3D | undefined {
    return this.#origin;
  }

  set origin(origin: Object3D | undefined) {
    if (origin !== undefined && !isObject3D(origin)) {
      throw new TypeError(`${this.#subject()}: origin must be an Object3D, got ${describeValue(origin)}`);
    }
    this.#origin = origin;
  }

  /**
   * Thins the emission, for reduced motion: a rate is multiplied by it, and the count of a puff, a
   * burst and a splash becomes `max(1, round(count · share))`. Above 0 and at most 1; default 1.
   */
  get share(): number {
    return this.#share;
  }

  set share(share: number) {
    if (typeof share !== 'number' || !(share > 0 && share <= 1)) {
      throw new RangeError(
        `${this.#subject()}: share must be a finite number above 0 and at most 1, got ${describeValue(share)}`,
      );
    }
    if (this.#disposed) return;
    this.#share = share;
  }

  /**
   * Says whether the condition of the emitter holds. A `rate` and `puffs` emit while it holds; a
   * `burst` fires on a change from `false` to `true`. The first report makes the condition known
   * without a change, so it fires no burst — the state was restored, the burst happened before. A
   * burst that fires while the particles of the last one still live needs the room of both: see the
   * option `capacity`. The interval between two puffs runs on in `step()` while the emitter is let go:
   * held again within it, it puffs at its end, and after it at once.
   */
  hold(on: boolean): void {
    if (typeof on !== 'boolean') {
      throw new TypeError(`${this.#subject()}: hold() takes a boolean, got ${describeValue(on)}`);
    }
    if (this.#disposed) return;
    const before = this.#hold;
    this.#hold = on ? HOLD_ON : HOLD_OFF;
    if (!on || before === HOLD_ON) return;
    this.#rateCarry = 0;
    if (before === HOLD_OFF && this.#def.mode === 'burst') this.fire();
  }

  /**
   * Starts a burst now, whatever the hold; a pending burst is replaced. Nothing for `rate` and `puffs`.
   * The particles of a burst still alive stay, so bursts fired over one another need a larger option
   * `capacity`.
   */
  fire(): void {
    if (this.#disposed || this.#def.mode !== 'burst') return;
    this.#burstTotal = this.#thinned(this.#def.count);
    this.#burstLeft = this.#burstTotal;
    this.#burstClock = -this.#def.burstDelay;
  }

  /**
   * Takes every particle and drops a pending burst; the hold and the time of the next puff stay. The
   * next step takes them off the mesh and draws once more; `busy` is `true` until then. (`clear()` is three's, and
   * takes the children of the emitter — its mesh.)
   */
  clearParticles(): void {
    if (this.#disposed) return;
    if (this.#count > 0) this.#cleared = true;
    this.#count = 0;
    this.#ordered = 0;
    this.#burstLeft = 0;
  }

  /**
   * Runs the emitter `deltaSeconds` on: ages and moves the particles, takes the dead, births the new,
   * writes the living into the mesh and updates it. With a `camera` they are drawn back to front as it
   * sees them; without one, the newest on top.
   *
   * @returns `'steady'` while particles are alive, `true` in the step the last of them went, `false`
   *   while nothing is alive or gone
   */
  step(deltaSeconds: number, camera?: Camera): Motion {
    if (typeof deltaSeconds !== 'number' || !(deltaSeconds >= 0) || deltaSeconds === Number.POSITIVE_INFINITY) {
      throw new RangeError(
        `${this.#subject()}: deltaSeconds must be a finite number of 0 or more, got ${describeValue(deltaSeconds)}`,
      );
    }
    if (camera !== undefined && (camera as {isCamera?: unknown}).isCamera !== true) {
      throw new TypeError(`${this.#subject()}: camera must be a Camera, got ${describeValue(camera)}`);
    }
    if (this.#disposed) return false;

    this.#s[S_DT] = deltaSeconds;
    this.#ageAndMove();
    this.#emit();
    this.#land();
    this.#write(camera);

    const drawnBefore = this.#drawn;
    const cleared = this.#cleared;
    this.#drawn = this.#count;
    this.#cleared = false;
    if (this.#count > 0) return 'steady';
    return drawnBefore > 0 || cleared;
  }

  /**
   * Leaves the parent and releases the mesh — the geometry and material it built. The texture and the
   * atlas stay the caller's. After it `step()` answers `false`, `alive` is 0, `busy` is `false`, and
   * `hold()`, `fire()` and `clearParticles()` do nothing. A second call does nothing.
   */
  override dispose(): void {
    if (this.#disposed) return;
    this.#disposed = true;
    this.#count = 0;
    this.#burstLeft = 0;
    this.#hold = HOLD_OFF;
    this.removeFromParent();
    // three's dispose event first, while the mesh is still there; the group itself holds nothing on the gpu
    super.dispose();
    this.mesh.dispose();
  }

  #subject(): string {
    return this.#name === undefined ? 'ParticleEmitter' : `ParticleEmitter ${describeValue(this.#name)}`;
  }

  #attribute(name: string): Attribute {
    const buffer = this.mesh.spritePool!.buffer;
    const layout = buffer.bufferAttributes.get(name)!;
    return {record: buffer.buffers.get(layout.bufferName)!, offset: layout.offset};
  }

  #thinned(count: number): number {
    return Math.max(1, Math.round(count * this.#share));
  }

  // ages and moves every particle, and keeps the living in the order they were born
  #ageAndMove(): void {
    const dt = this.#s[S_DT]!;
    this.#s[S_ADVANCE] = dt;
    const age = this.#age;
    const life = this.#life;
    const angle = this.#angle;
    const spin = this.#spin;
    const remap = this.#remap;
    let kept = 0;
    for (let i = 0; i < this.#count; i++) {
      const a = age[i]! + dt;
      if (a >= life[i]!) {
        remap[i] = -1;
        continue;
      }
      remap[i] = kept;
      if (kept !== i) this.#move(i, kept);
      age[kept] = a;
      this.#advance(kept);
      angle[kept] = angle[kept]! + spin[kept]! * dt;
      kept++;
    }
    this.#count = kept;
  }

  // takes every particle that has fallen its drop — the newborn of this step among them — and births
  // the droplets where it landed, after the living, so the order of birth holds
  #land(): void {
    const splash = this.#def.splash;
    if (splash === undefined) return;
    const gravity = this.#def.gravity;
    const gx = gravity[0];
    const gy = gravity[1];
    const gz = gravity[2];
    // the unit vector of the gravity, along which a particle falls its drop; a splash has a gravity
    const gl = Math.sqrt(gx * gx + gy * gy + gz * gz);
    const ux = gx / gl;
    const uy = gy / gl;
    const uz = gz / gl;
    this.#s[S_UX] = ux;
    this.#s[S_UY] = uy;
    this.#s[S_UZ] = uz;
    const pos = this.#pos;
    const born = this.#born;
    const landed = this.#landed;
    const landMap = this.#landMap;
    let landings = 0;
    let kept = 0;
    for (let i = 0; i < this.#count; i++) {
      const j = i * 3;
      if (this.#droplet[i] === 0) {
        const fallen = (pos[j]! - born[j]!) * ux + (pos[j + 1]! - born[j + 1]!) * uy + (pos[j + 2]! - born[j + 2]!) * uz;
        if (fallen >= splash.drop) {
          // where it crossed its drop: back along the gravity by what the step carried it past
          const over = fallen - splash.drop;
          const l = landings++ * 3;
          landed[l] = pos[j]! - ux * over;
          landed[l + 1] = pos[j + 1]! - uy * over;
          landed[l + 2] = pos[j + 2]! - uz * over;
          landMap[i] = -1;
          continue;
        }
      }
      landMap[i] = kept;
      if (kept !== i) this.#move(i, kept);
      kept++;
    }
    this.#count = kept;
    const count = this.#thinned(splash.count);
    for (let k = 0; k < landings; k++) {
      const l = k * 3;
      for (let d = 0; d < count; d++) this.#birthDroplet(l);
    }
  }

  // moves position and velocity of particle i on by the seconds in S_ADVANCE under the gravity, exactly
  // for a constant gravity
  #advance(i: number): void {
    const dt = this.#s[S_ADVANCE]!;
    const gravity = this.#def.gravity;
    const gx = gravity[0];
    const gy = gravity[1];
    const gz = gravity[2];
    const pos = this.#pos;
    const vel = this.#vel;
    const j = i * 3;
    const h = 0.5 * dt * dt;
    pos[j] = pos[j]! + vel[j]! * dt + gx * h;
    pos[j + 1] = pos[j + 1]! + vel[j + 1]! * dt + gy * h;
    pos[j + 2] = pos[j + 2]! + vel[j + 2]! * dt + gz * h;
    vel[j] = vel[j]! + gx * dt;
    vel[j + 1] = vel[j + 1]! + gy * dt;
    vel[j + 2] = vel[j + 2]! + gz * dt;
  }

  #move(from: number, to: number): void {
    const f = from * 3;
    const t = to * 3;
    for (let k = 0; k < 3; k++) {
      this.#pos[t + k] = this.#pos[f + k]!;
      this.#vel[t + k] = this.#vel[f + k]!;
      this.#born[t + k] = this.#born[f + k]!;
    }
    this.#age[to] = this.#age[from]!;
    this.#life[to] = this.#life[from]!;
    this.#size[to] = this.#size[from]!;
    this.#angle[to] = this.#angle[from]!;
    this.#spin[to] = this.#spin[from]!;
    this.#droplet[to] = this.#droplet[from]!;
  }

  // births what the hold, the puffs and a burst ask for in this step, each aged by the rest of the step
  #emit(): void {
    const dt = this.#s[S_DT]!;
    const s = this.#s;
    const def = this.#def;
    const lifeMax = def.lifeMax;
    this.#bornAt();

    if (def.mode === 'rate') {
      if (this.#hold !== HOLD_ON) return;
      const rate = def.rate * this.#share;
      const carry = this.#rateCarry;
      const total = carry + rate * dt;
      const births = Math.floor(total);
      // the k-th birth falls at (k − carry) / rate into the step; one older than the longest life is dead already
      const first = Math.max(1, Math.floor(carry + rate * (dt - lifeMax)) + 1);
      for (let k = first; k <= births; k++) {
        s[S_AGE] = dt - (k - carry) / rate;
        this.#birth();
      }
      this.#rateCarry = total - births;
    } else if (def.mode === 'puffs') {
      if (this.#hold !== HOLD_ON) {
        // two puffs are never closer than everyMin, whatever the hold does between them: capacityOf() counts on it
        this.#nextPuff = Math.max(0, this.#nextPuff - dt);
        return;
      }
      this.#nextPuff -= dt;
      while (this.#nextPuff <= 0) {
        const age = -this.#nextPuff;
        if (age < lifeMax) {
          const count = this.#thinned(def.count);
          s[S_AGE] = age;
          for (let k = 0; k < count; k++) this.#birth();
        }
        this.#draw(1);
        this.#nextPuff += def.everyMin + (def.everyMax - def.everyMin) * this.#d[0]!;
      }
    } else if (this.#burstLeft > 0) {
      const from = this.#burstClock;
      const to = from + dt;
      this.#burstClock = to;
      const total = this.#burstTotal;
      const seconds = def.burstSeconds;
      while (this.#burstLeft > 0) {
        const at = (seconds * (total - this.#burstLeft)) / total;
        if (!(at < to)) break;
        this.#burstLeft--;
        const age = to - at;
        if (age < lifeMax) {
          s[S_AGE] = age;
          this.#birth();
        }
      }
    }
  }

  // the point the births of this step start from, in the local space of the emitter
  #bornAt(): void {
    const at = this.#at;
    if (this.#origin === undefined) {
      at.set(0, 0, 0);
      return;
    }
    this.#origin.getWorldPosition(at);
    this.updateWorldMatrix(true, false);
    this.worldToLocal(at);
  }

  // draws `count` numbers in [0, 1) into #d
  #draw(count: number): void {
    const d = this.#d;
    const rng = this.#rng;
    for (let k = 0; k < count; k++) {
      let x = rng[0]!;
      x ^= x << 13;
      x ^= x >>> 17;
      x ^= x << 5;
      rng[0] = x;
      d[k] = rng[0]! / 4294967296;
    }
  }

  // the slot of a new particle, or -1 where the capacity is full — said once
  #claim(): number {
    if (this.#count < this.capacity) return this.#count++;
    if (!this.#warnedFull) {
      this.#warnedFull = true;
      // biome-ignore lint/suspicious/noConsole: the warning to the developer is the point
      console.warn(
        `${this.#subject()}: a particle found no room in the capacity of ${this.capacity} and was dropped — give the option capacity a larger number`,
      );
    }
    return -1;
  }

  // births a droplet where the particle of the landing `l` (an index into #landed) came down, leaving in a
  // random direction against the gravity
  #birthDroplet(l: number): void {
    const i = this.#claim();
    if (i < 0) return;
    const landed = this.#landed;
    const x = landed[l]!;
    const y = landed[l + 1]!;
    const z = landed[l + 2]!;
    const ux = this.#s[S_UX]!;
    const uy = this.#s[S_UY]!;
    const uz = this.#s[S_UZ]!;
    const def = this.#def;
    const splash = def.splash!;
    this.#draw(7);
    const d = this.#d;
    let dx = 2 * d[0]! - 1;
    let dy = 2 * d[1]! - 1;
    let dz = 2 * d[2]! - 1;
    let length = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (length === 0) {
      dx = -ux;
      dy = -uy;
      dz = -uz;
      length = 1;
    }
    // into the half space against the gravity
    const side = dx * ux + dy * uy + dz * uz > 0 ? -1 : 1;
    const speed = (splash.speed * side) / length;
    const j = i * 3;
    this.#pos[j] = x;
    this.#pos[j + 1] = y;
    this.#pos[j + 2] = z;
    this.#born[j] = x;
    this.#born[j + 1] = y;
    this.#born[j + 2] = z;
    this.#vel[j] = dx * speed;
    this.#vel[j + 1] = dy * speed;
    this.#vel[j + 2] = dz * speed;
    this.#life[i] = splash.lifeMin + (splash.lifeMax - splash.lifeMin) * d[3]!;
    this.#size[i] = splash.sizeMin + (splash.sizeMax - splash.sizeMin) * d[4]!;
    const spin = def.spin * (2 * d[5]! - 1);
    this.#spin[i] = spin;
    this.#angle[i] = def.spin > 0 ? d[6]! * 2 * Math.PI : 0;
    this.#age[i] = 0;
    this.#droplet[i] = 1;
  }

  // births a particle at the origin of the step, aged the seconds in S_AGE already
  #birth(): void {
    const i = this.#claim();
    if (i < 0) return;
    const age = this.#s[S_AGE]!;
    const def = this.#def;
    const j = i * 3;
    this.#draw(10);
    const d = this.#d;
    const pos = this.#pos;
    const vel = this.#vel;
    const born = this.#born;
    const at = this.#at;
    pos[j] = at.x + def.area[0] * (2 * d[0]! - 1);
    pos[j + 1] = at.y + def.area[1] * (2 * d[1]! - 1);
    pos[j + 2] = at.z + def.area[2] * (2 * d[2]! - 1);
    vel[j] = def.velocity[0] + def.spread[0] * (2 * d[3]! - 1);
    vel[j + 1] = def.velocity[1] + def.spread[1] * (2 * d[4]! - 1);
    vel[j + 2] = def.velocity[2] + def.spread[2] * (2 * d[5]! - 1);
    born[j] = pos[j]!;
    born[j + 1] = pos[j + 1]!;
    born[j + 2] = pos[j + 2]!;
    this.#life[i] = def.lifeMin + (def.lifeMax - def.lifeMin) * d[6]!;
    if (age >= this.#life[i]!) {
      // born so early in a long step that its own life is over: the slot goes back, the draws stay drawn
      this.#count--;
      return;
    }
    this.#size[i] = def.sizeMin + (def.sizeMax - def.sizeMin) * d[7]!;
    const spin = def.spin * (2 * d[8]! - 1);
    this.#spin[i] = spin;
    this.#angle[i] = def.spin > 0 ? d[9]! * 2 * Math.PI + spin * age : 0;
    this.#age[i] = age;
    this.#droplet[i] = 0;
    this.#s[S_ADVANCE] = age;
    this.#advance(i);
  }

  // the particles in the order to draw them, back to front as `camera` sees them, into #order
  #sort(camera: Camera): void {
    const n = this.#count;
    const keys = this.#keys;
    const order = this.#order;
    const pos = this.#pos;
    camera.updateMatrixWorld();
    this.mesh.updateWorldMatrix(true, false);
    const e = this.#view.multiplyMatrices(camera.matrixWorldInverse, this.mesh.matrixWorld).elements;
    for (let i = 0; i < n; i++) {
      const j = i * 3;
      // the view z: the farther from the camera, the lower
      keys[i] = e[2]! * pos[j]! + e[6]! * pos[j + 1]! + e[10]! * pos[j + 2]! + e[14]!;
    }
    // the order of the last step, carried through the passes of this one, then the newborn
    const remap = this.#remap;
    const landMap = this.#landMap;
    const seen = this.#seen;
    const splash = this.#def.splash !== undefined;
    seen.fill(0, 0, n);
    let k = 0;
    for (let o = 0; o < this.#ordered; o++) {
      let at = remap[order[o]!]!;
      if (at >= 0 && splash) at = landMap[at]!;
      if (at < 0) continue;
      order[k++] = at;
      seen[at] = 1;
    }
    for (let i = 0; i < n; i++) if (seen[i] === 0) order[k++] = i;
    this.#ordered = n;
    // stable, and about one pass for the order of the step before; n log n for any other
    const sorted = sortParticleOrder(keys, order, this.#orderScratch, n);
    if (sorted !== order) {
      this.#orderScratch = order;
      this.#order = sorted;
    }
  }

  // the frame particle i shows at its age
  #frameOf(i: number): number {
    if (this.#droplet[i] === 1) return this.#dropletFrame;
    const frames = this.#particleFrames;
    if (frames <= 1) return 0;
    const fps = this.#def.fps;
    if (fps > 0) return Math.floor(this.#age[i]! * fps) % frames;
    return Math.min(frames - 1, Math.floor((this.#age[i]! / this.#life[i]!) * frames));
  }

  // writes the living particles into the slots 0 … n − 1 of the mesh and updates it
  #write(camera: Camera | undefined): void {
    const def = this.#def;
    const pool = this.mesh.spritePool!;
    const n = this.#count;
    const pos = this.#position.record.typedArray!;
    const pStride = this.#position.record.itemSize;
    const pOff = this.#position.offset;
    const size = this.#quadSize.record.typedArray!;
    const sStride = this.#quadSize.record.itemSize;
    const sOff = this.#quadSize.offset;
    const rot = this.#rotation.record.typedArray!;
    const rStride = this.#rotation.record.itemSize;
    const rOff = this.#rotation.offset;
    const tex = this.#texCoords.record.typedArray!;
    const tStride = this.#texCoords.record.itemSize;
    const tOff = this.#texCoords.offset;
    const flip = this.#texFlip.record.typedArray!;
    const fStride = this.#texFlip.record.itemSize;
    const fOff = this.#texFlip.offset;
    const trim = this.#texTrim.record.typedArray!;
    const trStride = this.#texTrim.record.itemSize;
    const trOff = this.#texTrim.offset;
    const color = this.#color.record.typedArray!;
    const cStride = this.#color.record.itemSize;
    const cOff = this.#color.offset;
    const fade = this.#fade.record.typedArray!;
    const faStride = this.#fade.record.itemSize;
    const faOff = this.#fade.offset;
    const emission = this.#emission.record.typedArray!;
    const eStride = this.#emission.record.itemSize;
    const eOff = this.#emission.offset;
    const ramp = def.emission;
    const stops = ramp.length / 5;

    const image = this.#texture.image as {width?: number; height?: number} | null | undefined;
    const imageAspect = image != null && (image.height ?? 0) > 0 ? (image.width ?? 0) / image.height! : 1;
    const frames = this.#frames;
    const aspects = this.#aspects;
    const sorted = camera !== undefined;
    if (sorted) this.#sort(camera);
    else this.#ordered = 0;
    const order = this.#order;
    const grow = def.grow - 1;
    const fadeIn = def.fadeIn;
    const fadeOut = def.fadeOut;
    const opacity = def.opacity;
    const r = def.tint[0];
    const g = def.tint[1];
    const b = def.tint[2];

    for (let slot = 0; slot < n; slot++) {
      const i = sorted ? order[slot]! : slot;
      const t = Math.min(1, this.#age[i]! / this.#life[i]!);
      const frame = this.#frameOf(i);
      const frameAspect = aspects[frame]!;
      const aspect = Number.isNaN(frameAspect) ? imageAspect : frameAspect;
      const f = frame * 9;
      const h = this.#size[i]! * (1 + grow * t);
      let alpha = opacity;
      if (fadeIn > 0 && t < fadeIn) alpha *= t / fadeIn;
      if (fadeOut > 0 && 1 - t < fadeOut) alpha *= (1 - t) / fadeOut;

      const j = i * 3;
      const p = slot * pStride + pOff;
      pos[p] = this.#pos[j]!;
      pos[p + 1] = this.#pos[j + 1]!;
      pos[p + 2] = this.#pos[j + 2]!;
      const s = slot * sStride + sOff;
      size[s] = h * aspect;
      size[s + 1] = h;
      rot[slot * rStride + rOff] = this.#angle[i]!;
      const tc = slot * tStride + tOff;
      tex[tc] = frames[f]!;
      tex[tc + 1] = frames[f + 1]!;
      tex[tc + 2] = frames[f + 2]!;
      tex[tc + 3] = frames[f + 3]!;
      flip[slot * fStride + fOff] = frames[f + 4]!;
      const tr = slot * trStride + trOff;
      trim[tr] = frames[f + 5]!;
      trim[tr + 1] = frames[f + 6]!;
      trim[tr + 2] = frames[f + 7]!;
      trim[tr + 3] = frames[f + 8]!;
      const c = slot * cStride + cOff;
      color[c] = r;
      color[c + 1] = g;
      color[c + 2] = b;
      color[c + 3] = 1;
      fade[slot * faStride + faOff] = alpha;

      // the emission ramp: the first stop after t found from the start, then a lerp with the stop before it
      const e = slot * eStride + eOff;
      let k = 0;
      while (k < stops && ramp[k * 5]! <= t) k++;
      if (stops === 0) {
        emission[e] = 0;
        emission[e + 1] = 0;
        emission[e + 2] = 0;
        emission[e + 3] = 0;
      } else if (k === 0 || k === stops) {
        const o = (k === 0 ? 0 : k - 1) * 5;
        emission[e] = ramp[o + 1]!;
        emission[e + 1] = ramp[o + 2]!;
        emission[e + 2] = ramp[o + 3]!;
        emission[e + 3] = ramp[o + 4]!;
      } else {
        const o = k * 5;
        const q = o - 5;
        const w = (t - ramp[q]!) / (ramp[o]! - ramp[q]!);
        emission[e] = ramp[q + 1]! + (ramp[o + 1]! - ramp[q + 1]!) * w;
        emission[e + 1] = ramp[q + 2]! + (ramp[o + 2]! - ramp[q + 2]!) * w;
        emission[e + 2] = ramp[q + 3]! + (ramp[o + 3]! - ramp[q + 3]!) * w;
        emission[e + 3] = ramp[q + 4]! + (ramp[o + 4]! - ramp[q + 4]!) * w;
      }
    }

    pool.usedCount = n;
    if (n > 0) pool.buffer.touch(0, n - 1);
    this.mesh.update();
  }
}

interface Frames {
  readonly prepared: Float64Array;
  readonly aspects: Float64Array;
  readonly particleFrames: number;
  readonly dropletFrame: number;
}

// the aspect of the untrimmed picture of a frame: its source size where a packer trimmed it, else its area
function aspectOf(frame: TextureAtlasFrame<unknown>): number {
  const data = frame.data;
  const source = isObject(data) ? data['sourceSize'] : undefined;
  const w = isObject(source) ? source['w'] : undefined;
  const h = isObject(source) ? source['h'] : undefined;
  if (isFiniteNumber(w) && isFiniteNumber(h) && w > 0 && h > 0) return w / h;
  const {width, height} = frame.coords;
  if (!(width > 0 && height > 0)) return 1;
  return frame.coords.flipD ? height / width : width / height;
}

// the frames the particles and the droplets show, each looked up in the atlas and prepared once
function framesOf(def: CheckedParticleDef, atlas: TextureAtlas<unknown> | undefined, where: string): Frames {
  const splashFrame = def.splash?.frame;
  if (atlas === undefined) {
    const named =
      def.def.frame !== undefined ? 'frame names a frame' : def.def.frames !== undefined ? 'frames name frames' : undefined;
    if (named !== undefined || splashFrame !== undefined) {
      throw new TypeError(`${where}: ${named ?? 'splash.frame names a frame'} of an atlas, and the options have no atlas`);
    }
    // the whole texture, at the aspect of its picture
    return {
      prepared: Float64Array.of(0, 0, 1, 1, 0, 0, 0, 0, 0),
      aspects: Float64Array.of(Number.NaN),
      particleFrames: 1,
      dropletFrame: 0,
    };
  }

  const lookUp = (name: string, field: string): TextureAtlasFrame<unknown> => {
    const frame = atlas.frame(name);
    if (frame !== undefined) return frame;
    const known = atlas.frameNames().slice(0, 10).map(describeValue).join(', ');
    throw new RangeError(`${where}: ${field} ${describeValue(name)} is no frame of the atlas, its frames are: ${known}`);
  };
  const list: TextureAtlasFrame<unknown>[] = [];
  if (def.def.frame !== undefined) list.push(lookUp(def.def.frame, 'frame'));
  else if (def.def.frames !== undefined) def.def.frames.forEach((name, i) => list.push(lookUp(name, `frames[${i}]`)));
  else {
    const first = atlas.get(0);
    if (first === undefined) throw new RangeError(`${where}: the atlas has no frame to show`);
    list.push(first);
  }
  const particleFrames = list.length;
  if (splashFrame !== undefined) list.push(lookUp(splashFrame, 'splash.frame'));

  const prepared = new Float64Array(list.length * 9);
  const aspects = new Float64Array(list.length);
  list.forEach((frame, k) => {
    const {texCoords, texFlipDiagonal, texTrim} = prepareSpriteFrame(frame);
    prepared.set(texCoords, k * 9);
    prepared[k * 9 + 4] = texFlipDiagonal;
    prepared.set(texTrim, k * 9 + 5);
    aspects[k] = aspectOf(frame);
  });
  return {prepared, aspects, particleFrames, dropletFrame: splashFrame === undefined ? 0 : particleFrames};
}

interface CheckedOptions {
  readonly texture: Texture;
  readonly atlas: TextureAtlas<unknown> | undefined;
  readonly name: string | undefined;
  readonly capacity: number | undefined;
  readonly origin: Object3D | undefined;
  readonly seed: number | undefined;
  readonly material: ParticleEmitterOptions['material'];
}

function checkOptions(options: unknown, where: string): CheckedOptions {
  if (!isRecord(options)) throw new TypeError(`${where}: options must be an object, got ${describeValue(options)}`);
  for (const key of Object.keys(options)) {
    if (!OPTION_KEYS.includes(key)) throw new TypeError(`${where}: options have no field ${describeValue(key)}`);
  }
  const {texture, atlas, name, capacity, origin, seed, material} = options as Partial<
    Record<keyof ParticleEmitterOptions, unknown>
  >;
  if ((texture as {isTexture?: unknown} | undefined)?.isTexture !== true) {
    throw new TypeError(`${where}: texture must be a Texture, got ${describeValue(texture)}`);
  }
  if (atlas !== undefined && !(atlas instanceof TextureAtlas)) {
    throw new TypeError(`${where}: atlas must be a TextureAtlas, got ${describeValue(atlas)}`);
  }
  if (name !== undefined && typeof name !== 'string') {
    throw new TypeError(`${where}: name must be a string, got ${describeValue(name)}`);
  }
  if (capacity !== undefined) assertWholeNumber(capacity, where, 'capacity', 1);
  if (origin !== undefined && !isObject3D(origin)) {
    throw new TypeError(`${where}: origin must be an Object3D, got ${describeValue(origin)}`);
  }
  if (seed !== undefined) assertWholeNumber(seed, where, 'seed');
  if (material !== undefined) {
    if (!isRecord(material)) throw new TypeError(`${where}: material must be an object, got ${describeValue(material)}`);
    for (const key of OWN_MATERIAL_KEYS) {
      if (material[key] !== undefined) {
        throw new TypeError(
          `${where}: material.${key} is the emitter's own — the emitter builds its mesh for its particles and draws its texture with it; material takes the parameters of the material alone`,
        );
      }
    }
  }
  return {
    texture: texture as Texture,
    atlas: atlas as TextureAtlas<unknown> | undefined,
    name: name as string | undefined,
    capacity: capacity as number | undefined,
    origin: origin as Object3D | undefined,
    seed: seed as number | undefined,
    material: material as ParticleEmitterOptions['material'],
  };
}
