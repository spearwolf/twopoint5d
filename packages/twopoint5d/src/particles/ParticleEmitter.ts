import {type Camera, Group, type Object3D, type Texture, Vector3} from 'three/webgpu';
import type {Motion} from '../display/FramePacer.js';
import {FeatureSprites} from '../sprites/FeatureSprites/FeatureSprites.js';
import type {FeatureSpritesMaterialParameters} from '../sprites/FeatureSprites/FeatureSpritesMaterial.js';
import {TextureAtlas} from '../texture/TextureAtlas.js';
import {assertWholeNumber} from '../utils/assertWholeNumber.js';
import {describeValue} from '../utils/describeValue.js';
import {isObject3D} from '../utils/isObject3D.js';
import {isRecord} from '../utils/isRecord.js';
import type {AttributeBuffer} from '../vertex-objects/VertexObjectBuffer.js';
import {capacityOfChecked} from './capacityOf.js';
import {type CheckedParticleDef, checkParticleDef, type ParticleDef} from './particleDef.js';
import {ParticleKind, type ParticleSpriteApi} from './particleKind.js';

/** The options of a {@link ParticleEmitter}. */
export interface ParticleEmitterOptions {
  /** The texture the particles are drawn from: the `colorMap` of the mesh. It stays the caller's. */
  texture: Texture;
  /** The frames `frame`, `frames` and `splash.frame` of the def name. It stays the caller's. */
  atlas?: TextureAtlas;
  /** Names the emitter in messages: `ParticleEmitter "breath": …`. */
  name?: string;
  /** The most particles alive at once, a whole number of 1 or more; default `capacityOf(def)`. */
  capacity?: number;
  /** Where particles are born; default the origin of the emitter. */
  origin?: Object3D;
  /** A number in `[0, 1)` per call; default `Math.random`. Seed it for tests and replays. */
  random?: () => number;
  /**
   * The parameters of the material of the mesh — `transparent` (default `true`), `depthWrite`
   * (default `false`), `blending` and the rest. The textures, the placement, the capacity, the
   * geometry and the passes are the emitter's own.
   */
  material?: Omit<FeatureSpritesMaterialParameters, 'textures' | 'placement' | 'resources' | 'pass'>;
}

const OPTION_KEYS: readonly string[] = ['texture', 'atlas', 'name', 'capacity', 'origin', 'random', 'material'];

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

const HOLD_UNKNOWN = -1;
const HOLD_OFF = 0;
const HOLD_ON = 1;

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
  readonly #random: () => number;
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

  // the point particles of a step are born at, in the local space of the emitter
  readonly #at = new Vector3();

  readonly #position: Attribute;
  readonly #quadSize: Attribute;
  readonly #rotation: Attribute;
  readonly #texCoords: Attribute;
  readonly #texFlip: Attribute;
  readonly #texTrim: Attribute;
  readonly #color: Attribute;
  readonly #fade: Attribute;

  readonly #texture: Texture;

  constructor(def: ParticleDef, options: ParticleEmitterOptions) {
    super();
    const where = 'new ParticleEmitter()';
    const checked = checkParticleDef(def, where);
    const opts = checkOptions(options, where);

    this.#def = checked;
    this.def = checked.def;
    this.#name = opts.name;
    this.#random = opts.random ?? Math.random;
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
  }

  /** The particles alive. (`count` is a field three's renderer reads off an object, so it is not taken.) */
  get alive(): number {
    return this.#count;
  }

  /** Whether anything is alive, a held `rate` or `puffs` emitter emits, or a burst is still to come. */
  get busy(): boolean {
    if (this.#disposed) return false;
    if (this.#count > 0 || this.#burstLeft > 0) return true;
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
   * without a change, so it fires no burst — the state was restored, the burst happened before.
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
    this.#nextPuff = 0;
    if (before === HOLD_OFF && this.#def.mode === 'burst') this.fire();
  }

  /** Starts a burst now, whatever the hold; a pending burst is replaced. Nothing for `rate` and `puffs`. */
  fire(): void {
    if (this.#disposed || this.#def.mode !== 'burst') return;
    this.#burstTotal = this.#thinned(this.#def.count);
    this.#burstLeft = this.#burstTotal;
    this.#burstClock = -this.#def.burstDelay;
  }

  /**
   * Takes every particle and drops a pending burst; the hold and the time of the next puff stay. The
   * next step draws once more. (`clear()` is three's, and takes the children of the emitter — its mesh.)
   */
  clearParticles(): void {
    if (this.#disposed) return;
    if (this.#count > 0) this.#cleared = true;
    this.#count = 0;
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

    this.#ageAndMove(deltaSeconds);
    this.#emit(deltaSeconds);
    this.#write();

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
  #ageAndMove(dt: number): void {
    const def = this.#def;
    const gx = def.gravity[0];
    const gy = def.gravity[1];
    const gz = def.gravity[2];
    const age = this.#age;
    const life = this.#life;
    const angle = this.#angle;
    const spin = this.#spin;
    let kept = 0;
    for (let i = 0; i < this.#count; i++) {
      const a = age[i]! + dt;
      if (a >= life[i]!) continue;
      if (kept !== i) this.#move(i, kept);
      age[kept] = a;
      this.#advance(kept, dt, gx, gy, gz);
      angle[kept] = angle[kept]! + spin[kept]! * dt;
      kept++;
    }
    this.#count = kept;
  }

  // moves position and velocity of particle i on by dt under the gravity, exactly for a constant gravity
  #advance(i: number, dt: number, gx: number, gy: number, gz: number): void {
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
  }

  // births what the hold, the puffs and a burst ask for in this step, each aged by the rest of the step
  #emit(dt: number): void {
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
      for (let k = first; k <= births; k++) this.#birth(dt - (k - carry) / rate);
      this.#rateCarry = total - births;
    } else if (def.mode === 'puffs') {
      if (this.#hold !== HOLD_ON) return;
      this.#nextPuff -= dt;
      while (this.#nextPuff <= 0) {
        const age = -this.#nextPuff;
        if (age < lifeMax) {
          const count = this.#thinned(def.count);
          for (let k = 0; k < count; k++) this.#birth(age);
        }
        this.#nextPuff += this.#between(def.everyMin, def.everyMax);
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
        if (age < lifeMax) this.#birth(age);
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

  #between(min: number, max: number): number {
    return min + (max - min) * this.#random();
  }

  // births a particle at the origin of the step, aged `age` already
  #birth(age: number): void {
    if (this.#count >= this.capacity) {
      if (!this.#warnedFull) {
        this.#warnedFull = true;
        // biome-ignore lint/suspicious/noConsole: the warning to the developer is the point
        console.warn(
          `${this.#subject()}: a particle found no room in the capacity of ${this.capacity} and was dropped — give the option capacity a larger number`,
        );
      }
      return;
    }
    const def = this.#def;
    const i = this.#count++;
    const j = i * 3;
    const random = this.#random;
    const pos = this.#pos;
    const vel = this.#vel;
    const born = this.#born;
    const at = this.#at;
    pos[j] = at.x + def.area[0] * (2 * random() - 1);
    pos[j + 1] = at.y + def.area[1] * (2 * random() - 1);
    pos[j + 2] = at.z + def.area[2] * (2 * random() - 1);
    vel[j] = def.velocity[0] + def.spread[0] * (2 * random() - 1);
    vel[j + 1] = def.velocity[1] + def.spread[1] * (2 * random() - 1);
    vel[j + 2] = def.velocity[2] + def.spread[2] * (2 * random() - 1);
    born[j] = pos[j]!;
    born[j + 1] = pos[j + 1]!;
    born[j + 2] = pos[j + 2]!;
    this.#life[i] = this.#between(def.lifeMin, def.lifeMax);
    this.#size[i] = this.#between(def.sizeMin, def.sizeMax);
    const spin = def.spin * (2 * random() - 1);
    this.#spin[i] = spin;
    this.#angle[i] = def.spin > 0 ? random() * 2 * Math.PI + spin * age : 0;
    this.#age[i] = age;
    this.#advance(i, age, def.gravity[0], def.gravity[1], def.gravity[2]);
  }

  // writes the living particles into the slots 0 … n − 1 of the mesh and updates it
  #write(): void {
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

    const image = this.#texture.image as {width?: number; height?: number} | null | undefined;
    const aspect = image != null && (image.height ?? 0) > 0 ? (image.width ?? 0) / image.height! : 1;
    const grow = def.grow - 1;
    const fadeIn = def.fadeIn;
    const fadeOut = def.fadeOut;
    const opacity = def.opacity;
    const r = def.tint[0];
    const g = def.tint[1];
    const b = def.tint[2];

    for (let slot = 0; slot < n; slot++) {
      const i = slot;
      const t = Math.min(1, this.#age[i]! / this.#life[i]!);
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
      tex[tc] = 0;
      tex[tc + 1] = 0;
      tex[tc + 2] = 1;
      tex[tc + 3] = 1;
      flip[slot * fStride + fOff] = 0;
      const tr = slot * trStride + trOff;
      trim[tr] = 0;
      trim[tr + 1] = 0;
      trim[tr + 2] = 0;
      trim[tr + 3] = 0;
      const c = slot * cStride + cOff;
      color[c] = r;
      color[c + 1] = g;
      color[c + 2] = b;
      color[c + 3] = 1;
      fade[slot * faStride + faOff] = alpha;
    }

    pool.usedCount = n;
    if (n > 0) pool.buffer.touch(0, n - 1);
    this.mesh.update();
  }
}

interface CheckedOptions {
  readonly texture: Texture;
  readonly atlas: TextureAtlas | undefined;
  readonly name: string | undefined;
  readonly capacity: number | undefined;
  readonly origin: Object3D | undefined;
  readonly random: (() => number) | undefined;
  readonly material: ParticleEmitterOptions['material'];
}

function checkOptions(options: unknown, where: string): CheckedOptions {
  if (!isRecord(options)) throw new TypeError(`${where}: options must be an object, got ${describeValue(options)}`);
  for (const key of Object.keys(options)) {
    if (!OPTION_KEYS.includes(key)) throw new TypeError(`${where}: options have no field ${describeValue(key)}`);
  }
  const {texture, atlas, name, capacity, origin, random, material} = options as Partial<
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
  if (random !== undefined && typeof random !== 'function') {
    throw new TypeError(`${where}: random must be a function, got ${describeValue(random)}`);
  }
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
    atlas: atlas as TextureAtlas | undefined,
    name: name as string | undefined,
    capacity: capacity as number | undefined,
    origin: origin as Object3D | undefined,
    random: random as (() => number) | undefined,
    material: material as ParticleEmitterOptions['material'],
  };
}
