import {on, type UnsubscribeFunc} from '@spearwolf/eventize';
import {Group, Matrix4, type Vector2, Vector3, type Vector4} from 'three/webgpu';
import {type ImpostorFieldChange, OnFieldChange} from '../events.js';
import {
  type ImpostorField,
  type ImpostorFieldHandle,
  ImpostorFieldInternals,
  liveObjectSpriteOf,
} from '../fields/ImpostorField.js';
import type {SpriteKind} from '../sprites/defineSprite.js';
import {FeatureSprites} from '../sprites/FeatureSprites/FeatureSprites.js';
import type {SpriteUniformNode} from '../sprites/FeatureSprites/SpriteResources.js';
import {ImpostorShadowPass} from '../sprites/impostor/ImpostorShadowPass.js';
import {definePass, type SpritePass} from '../sprites/passes/definePass.js';
import type {VO} from '../vertex-objects/types.js';
import {VOUtils} from '../vertex-objects/VOUtils.js';
import {windOf} from '../wind/bendByWind.js';
import {type Wind, WindInternals} from '../wind/Wind.js';
import {RUNS_WITH_TIME} from './runsWithTime.js';
import {BLEND_BY_MAX} from './ShadeMap.js';

/** The layer of the near pass, which the near map's camera sees. */
export const NEAR_LAYER = 1;
/** The layer of the rest pass, which the middle and the far map's cameras see. */
export const REST_LAYER = 2;

// the capacity a mirror of a species starts with; it grows from there
const CAPACITY = 64;
// an object whose visible lies below this is hidden, as the field reads it
const SHOWN_FROM = 0.5;
// left out of both passes: the frame the camera sees, the hand-over flag (a near object casts as its
// impostor, so nothing changes at the hand-over), a read of the map the pass draws into, the patches
// of light, which change no coverage and would turn a windDirection write into an every-map redraw, and
// the bend by the tracks, whose map changes with every step while this one stays
const LEFT_OUT = ['impostorView', 'fieldNear', 'groundShade', 'lightPatches', 'bendByTracks'] as const;
// left out of the rest pass as well: the middle and far maps show the trees at rest
const NEAR_ONLY: readonly string[] = ['wave', 'bendByWind'];

// what a change of a followed uniform draws: nothing by itself, the near map, every map
const TIME = 0;
const NEAR = 1;
const EVERY = 2;

interface Followed {
  readonly name: string;
  readonly scope: typeof TIME | typeof NEAR | typeof EVERY;
}

// what the mirror reads of a copied object
interface Placement {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly scale: number;
  readonly visible: number;
}

interface MirroredSpecies {
  readonly name: string;
  readonly sprites: FeatureSprites<object>;
  // |sheet.center| + sheet.radius: the reach of the object out of its foot at scale 1
  readonly size: number;
  // the buffers of a slot, by name, and the numbers of a slot in each: the field's pools lay out alike
  readonly bufferNames: readonly string[];
  readonly strides: readonly number[];
  // dense, side by side: a freed object's place takes the last one
  readonly handles: ImpostorFieldHandle[];
  readonly copies: VO[];
  readonly running: number[];
  readonly indexOf: Map<ImpostorFieldHandle, number>;
  runningCount: number;
  // the last value of each followed uniform, by its index in the followed list
  readonly values: readonly Float64Array[];
}

/** What a {@link FieldMirror} tells its map. @internal */
export interface FieldMirrorHost {
  changedAt(x: number, z: number, reach: number, throttled: boolean): void;
  changedEverywhere(nearOnly: boolean): void;
  /** hypot(sun.x, sun.z) / sun.y; NaN at or below the horizon, where changedAt is not called. */
  readonly sunSlope: number;
  /**
   * The map was given the height of its ground: a shadow lies on y = 0 of the world, wherever the field stands.
   * Without it, on y = 0 of the field.
   */
  readonly onHills: boolean;
  /** The shift along x and z of a point laid onto y = 0, per unit of its height; written in place. */
  readonly sunShift: Vector2;
  /** The field's three.js dispose event: the map removes it. */
  fieldDisposed(field: ImpostorField<never, object>): void;
}

/** What moved in the field since the last {@link FieldMirror.sync}. @internal */
export interface FieldMotion {
  /** A mirrored species' `time` is another. */
  readonly timeAdvanced: boolean;
  /** The kind holds `wave`, and a species' `waveAmplitude` is not 0. */
  readonly swaying: boolean;
  /** An object shown runs with time: see `RUNS_WITH_TIME`. */
  readonly running: boolean;
}

/**
 * The objects of an impostor field as the light sees them, in the scene of a ground shadow map: per
 * species one `FeatureSprites` of the field's sprite kind, its own material hidden, drawing two copies of
 * `ImpostorShadowPass` in white — `groundShadowNear` on layer 1 and `groundShadowRest`, without the wave,
 * on layer 2. It follows the field through `OnFieldChange`, copying an object's slot entry by entry, and
 * the field's uniforms through `sync()`. It owns its sprites; the field and its sheets stay the caller's.
 * @internal
 */
export class FieldMirror {
  /** In the map's scene: one `FeatureSprites` per species, its matrix the field's world matrix. */
  readonly group = new Group();
  readonly #field: ImpostorField<never, object>;
  readonly #host: FieldMirrorHost;
  readonly #kind: SpriteKind<object>;
  readonly #passes: readonly SpritePass[];
  readonly #followed: readonly Followed[];
  // the index of waveAmplitude in the followed list, -1 for a kind without wave
  readonly #amplitudeAt: number;
  // the index of windBend in the followed list, -1 for a kind without bendByWind
  readonly #bendAt: number;
  // the wind the kind bends by, and its revision at the last sync(): it keeps no uniform in the field
  readonly #wind: Wind | undefined;
  #windRevision = -1;
  // the entries of RUNS_WITH_TIME whose attribute the kind holds
  readonly #runs: readonly (readonly [string, (value: number) => boolean])[];
  readonly #species = new Map<string, MirroredSpecies>();
  // the same species in a dense array, for the loops of every frame
  readonly #speciesList: MirroredSpecies[] = [];
  // set by the map's setSun() right after the constructor
  readonly #towardsSun = new Vector3();
  readonly #light = new Vector3();
  readonly #toField = new Matrix4();
  readonly #motion = {timeAdvanced: false, swaying: false, running: false};
  readonly #unsubscribe: UnsubscribeFunc;
  // the largest scale of the field's world matrix: a shadow reaches as far scaled
  #worldScale = 1;

  /** Subscribes to the field and mirrors what `field.forEach()` reads. */
  constructor(field: ImpostorField<never, object>, host: FieldMirrorHost) {
    this.#field = field;
    this.#host = host;
    const {spriteKind, features} = ImpostorFieldInternals.kindOf(field);
    this.#kind = spriteKind;
    const held = new Set(spriteKind.features.map(({name}) => name));
    const leftOut: readonly string[] = LEFT_OUT.filter((name) => held.has(name));
    const restLeftOut = [...leftOut, ...NEAR_ONLY.filter((name) => held.has(name))];
    this.#passes = [groundShadowPass('groundShadowNear', leftOut), groundShadowPass('groundShadowRest', restLeftOut)];

    const drawn = features.filter(({name}) => !leftOut.includes(name));
    const atRest = drawn.filter(({name}) => !restLeftOut.includes(name));
    const followed: Followed[] = [];
    for (const {uniforms} of drawn) {
      for (const name of Object.keys(uniforms ?? {})) {
        if (followed.some((known) => known.name === name)) continue;
        const restReads = atRest.some((feature) => feature.uniforms != null && Object.hasOwn(feature.uniforms, name));
        followed.push({name, scope: name === 'time' ? TIME : restReads ? EVERY : NEAR});
      }
    }
    this.#followed = followed;
    this.#amplitudeAt = held.has('wave') ? followed.findIndex(({name}) => name === 'waveAmplitude') : -1;
    this.#bendAt = followed.findIndex(({name}) => name === 'windBend');
    this.#wind = drawn.map(windOf).find((wind) => wind !== undefined);
    const attributes = spriteKind.description.attributes;
    this.#runs = [...RUNS_WITH_TIME].filter(([name]) => Object.hasOwn(attributes, name));

    this.group.name = 'twopoint5d.GroundShadowMap.field';
    this.group.matrixAutoUpdate = false;
    field.updateWorldMatrix(true, false);
    this.group.matrix.copy(field.matrixWorld);
    this.#worldScale = field.matrixWorld.getMaxScaleOnAxis();
    this.#unsubscribe = on(field, OnFieldChange, this.#onChange);
    field.addEventListener('dispose', this.#onDispose);
    field.forEach((handle) => this.#mirror(this.#speciesOf(handle.species), handle));
  }

  /** Once per map update, before deciding: the field's matrix, the uniforms followed and what moves. */
  sync(): FieldMotion {
    const field = this.#field;
    const group = this.group;
    field.updateWorldMatrix(true, false);
    if (!group.matrix.equals(field.matrixWorld)) {
      group.matrix.copy(field.matrixWorld);
      group.matrixWorldNeedsUpdate = true;
      this.#worldScale = field.matrixWorld.getMaxScaleOnAxis();
      if (this.#host.onHills) this.setSun(this.#towardsSun);
      this.#host.changedEverywhere(false);
    }
    const motion = this.#motion;
    motion.timeAdvanced = false;
    motion.swaying = false;
    motion.running = false;
    const followed = this.#followed;
    const list = this.#speciesList;
    let bends = false;
    for (let i = 0; i < list.length; i++) {
      const species = list[i]!;
      const uniforms = ImpostorFieldInternals.spriteUniformsOf(field, species.name)!;
      for (let u = 0; u < followed.length; u++) {
        const {name, scope} = followed[u]!;
        if (!this.#followUniform(species, u, name, uniforms[name]!)) continue;
        if (scope === TIME) motion.timeAdvanced = true;
        else this.#host.changedEverywhere(scope === NEAR);
      }
      if (species.runningCount > 0) motion.running = true;
      if (this.#amplitudeAt >= 0 && species.values[this.#amplitudeAt]![0] !== 0) motion.swaying = true;
      if (this.#bendAt >= 0) {
        const bend = species.values[this.#bendAt]!;
        if (bend[0] !== 0 || bend[1] !== 0) bends = true;
      }
    }
    if (this.#wind !== undefined) {
      const revision = WindInternals.revision(this.#wind);
      if (bends && revision !== this.#windRevision) this.#host.changedEverywhere(true);
      this.#windRevision = revision;
    }
    return motion;
  }

  /** `FeatureSprites#update()` of every species: the uploads and the passes' visible hook; before any draw. */
  updateSprites(): void {
    const list = this.#speciesList;
    for (let i = 0; i < list.length; i++) list[i]!.sprites.update();
  }

  /** The `shadowLight` of every species, towards the sun. */
  setSun(towardsSun: Vector3): void {
    this.#towardsSun.copy(towardsSun);
    for (const {sprites} of this.#speciesList) this.#lightBy(sprites);
  }

  /** Unsubscribes and disposes its sprites; the field stays as it is. */
  dispose(): void {
    this.#unsubscribe();
    this.#field.removeEventListener('dispose', this.#onDispose);
    for (const {sprites} of this.#speciesList) sprites.dispose();
    this.group.removeFromParent();
    this.#species.clear();
    this.#speciesList.length = 0;
  }

  readonly #onDispose = (): void => this.#host.fieldDisposed(this.#field);

  // a free first: a handle freed is in freed alone. Then each object planted, moved or hidden, its whole
  // slot; then every object of a species written to, compared slot by slot
  readonly #onChange = (change: ImpostorFieldChange): void => {
    const field = this.#field;
    field.updateWorldMatrix(true, false);
    this.#worldScale = field.matrixWorld.getMaxScaleOnAxis();
    for (const handle of change.freed) this.#free(handle);
    for (const handle of change.planted) this.#followObject(handle);
    for (const handle of change.moved) this.#followObject(handle);
    for (const handle of change.hidden) this.#followObject(handle);
    for (const name of change.written) this.#compare(name);
  };

  // an object planted, moved or hidden: mirrored if it is not yet, cast where it stood and where it stands
  #followObject(handle: ImpostorFieldHandle): void {
    const species = this.#speciesOf(handle.species);
    const at = species.indexOf.get(handle);
    if (at === undefined) {
      this.#castAt(species, this.#mirror(species, handle), false);
      return;
    }
    const copy = species.copies[at]!;
    const {x, y, z, scale} = copy as unknown as Placement;
    if (!this.#refresh(species, at)) return;
    this.#cast(species, x, y, z, scale, false);
    this.#castAt(species, copy, false);
  }

  #free(handle: ImpostorFieldHandle): void {
    const species = this.#species.get(handle.species);
    const at = species?.indexOf.get(handle);
    if (species === undefined || at === undefined) return;
    const {handles, copies, running, indexOf} = species;
    const copy = copies[at]!;
    if ((copy as unknown as Placement).visible >= SHOWN_FROM) this.#castAt(species, copy, false);
    species.sprites.freeSprite(copy);
    species.runningCount -= running[at]!;
    const last = handles.length - 1;
    if (at !== last) {
      handles[at] = handles[last]!;
      copies[at] = copies[last]!;
      running[at] = running[last]!;
      indexOf.set(handles[at]!, at);
    }
    handles.pop();
    copies.pop();
    running.pop();
    indexOf.delete(handle);
  }

  // a written attribute — a dissolve — reaches the near map at once, the middle and far maps throttled
  #compare(name: string): void {
    const species = this.#species.get(name);
    if (species === undefined) return;
    const {copies} = species;
    for (let i = 0; i < copies.length; i++) {
      if (this.#refresh(species, i) && (copies[i] as unknown as Placement).visible >= SHOWN_FROM) {
        this.#castAt(species, copies[i]!, true);
      }
    }
  }

  // a sprite for an object, its slot copied
  #mirror(species: MirroredSpecies, handle: ImpostorFieldHandle): VO {
    // a growing pool answers a sprite up to 2^24 of them
    const copy = species.sprites.createSprite()!;
    species.indexOf.set(handle, species.handles.length);
    species.handles.push(handle);
    species.copies.push(copy);
    species.running.push(0);
    this.#refresh(species, species.copies.length - 1);
    return copy;
  }

  // copies the slot of the object at `at` entry by entry and counts it running or not; answers whether an entry differed
  // the field writes `fieldNear` at a hand-over outside its change notes, so the next write to a species may find its handed-over copies different once
  #refresh(species: MirroredSpecies, at: number): boolean {
    const copy = species.copies[at]!;
    const live = liveObjectSpriteOf(species.handles[at]!)!;
    const from = live.pool.buffer.buffers;
    const fromSlot = VOUtils.getIndex(live.sprite);
    const pool = species.sprites.spritePool!;
    const into = pool.buffer.buffers;
    const slot = VOUtils.getIndex(copy);
    const {bufferNames, strides} = species;
    let differed = false;
    for (let b = 0; b < bufferNames.length; b++) {
      const source = from.get(bufferNames[b]!)!.typedArray!;
      const target = into.get(bufferNames[b]!)!.typedArray!;
      const stride = strides[b]!;
      const f = fromSlot * stride;
      const t = slot * stride;
      for (let k = 0; k < stride; k++) {
        const value = source[f + k]!;
        if (target[t + k] === value) continue;
        target[t + k] = value;
        differed = true;
      }
    }
    if (differed) pool.touchVO(copy);
    const runs = this.#runsWithTime(copy) ? 1 : 0;
    species.runningCount += runs - species.running[at]!;
    species.running[at] = runs;
    return differed;
  }

  #runsWithTime(copy: VO): boolean {
    if ((copy as unknown as Placement).visible < SHOWN_FROM) return false;
    const runs = this.#runs;
    for (let i = 0; i < runs.length; i++) {
      const [name, test] = runs[i]!;
      if (test((copy as unknown as Record<string, number>)[name]!)) return true;
    }
    return false;
  }

  #castAt(species: MirroredSpecies, copy: VO, throttled: boolean): void {
    const {x, y, z, scale} = copy as unknown as Placement;
    this.#cast(species, x, y, z, scale, throttled);
  }

  // the foot in the world and the reach of the shadow out of it, along the sun; nothing casts below the horizon
  #cast(species: MirroredSpecies, x: number, y: number, z: number, scale: number, throttled: boolean): void {
    const slope = this.#host.sunSlope;
    if (Number.isNaN(slope)) return;
    const e = this.#field.matrixWorld.elements;
    // a foot off y = 0 shifts its shadow along the sun by its height times the slope
    const worldY = e[1]! * x + e[5]! * y + e[9]! * z + e[13]!;
    const worldX = e[0]! * x + e[4]! * y + e[8]! * z + e[12]!;
    const worldZ = e[2]! * x + e[6]! * y + e[10]! * z + e[14]!;
    const reach = species.size * scale * this.#worldScale * (1 + slope);
    if (this.#host.onHills) {
      // where the foot lands, not a reach that holds it: high up, that would draw every map for a far tree
      const {x: shiftX, y: shiftZ} = this.#host.sunShift;
      this.#host.changedAt(worldX - worldY * shiftX, worldZ - worldY * shiftZ, reach, throttled);
      return;
    }
    this.#host.changedAt(worldX, worldZ, reach + Math.abs(worldY) * slope, throttled);
  }

  // the mirror of a species, built with its first object
  #speciesOf(name: string): MirroredSpecies {
    const known = this.#species.get(name);
    if (known !== undefined) return known;
    const {sheet} = this.#field.species(name);
    const kind = this.#kind;
    const sprites = new FeatureSprites(kind, {
      ...sheet.options,
      capacity: CAPACITY,
      grow: true,
      attributeUsage: {static: Object.keys(kind.description.attributes)},
      passes: this.#passes,
    });
    // the mirror grows on purpose
    sprites.muteGrowthNote();
    sprites.frustumCulled = false;
    sprites.material!.visible = false;
    const {groundShadowNear, groundShadowRest} = sprites.passes;
    groundShadowNear!.layers.set(NEAR_LAYER);
    groundShadowRest!.layers.set(REST_LAYER);
    groundShadowNear!.frustumCulled = false;
    groundShadowRest!.frustumCulled = false;
    sprites.setUniform('shadowColor', 1, 1, 1, 1);
    this.#lightBy(sprites);
    const pool = sprites.spritePool!;
    const bufferNames = [...pool.buffer.buffers.keys()];
    const species: MirroredSpecies = {
      name,
      sprites,
      size: sheet.center.length() + sheet.radius,
      bufferNames,
      strides: bufferNames.map((buffer) => pool.descriptor.vertexCount * pool.buffer.buffers.get(buffer)!.itemSize),
      handles: [],
      copies: [],
      running: [],
      indexOf: new Map(),
      runningCount: 0,
      values: this.#followed.map(() => new Float64Array(4).fill(Number.NaN)),
    };
    const uniforms = ImpostorFieldInternals.spriteUniformsOf(this.#field, name)!;
    this.#followed.forEach(({name: uniform}, u) => this.#followUniform(species, u, uniform, uniforms[uniform]!));
    this.#species.set(name, species);
    this.#speciesList.push(species);
    this.group.add(sprites);
    return species;
  }

  #lightBy(sprites: FeatureSprites<object>): void {
    const light = this.#light.copy(this.#towardsSun);
    if (this.#host.onHills) {
      // the sun and y = 0 of the world in the space of the field, where the shadow is projected
      const {matrix} = this.group;
      const e = matrix.elements;
      sprites.setUniform('groundPlane', e[1]!, e[5]!, e[9]!, -e[13]!);
      light.transformDirection(this.#toField.copy(matrix).invert());
    }
    sprites.setUniform('shadowLight', light.x, light.y, light.z, 0);
  }

  // writes the mirror's uniform `name` where the field's value differs from the last one; answers whether it did
  #followUniform(species: MirroredSpecies, u: number, name: string, node: SpriteUniformNode): boolean {
    const value = node.value as number | Vector4;
    const last = species.values[u]!;
    if (typeof value === 'number') {
      if (last[0] === value) return false;
      last[0] = value;
      species.sprites.setUniform(name, value);
      return true;
    }
    const size = value.isVector4 ? 4 : (value as unknown as Vector3).isVector3 ? 3 : 2;
    const {x, y, z, w} = value;
    if (last[0] === x && last[1] === y && (size < 3 || last[2] === z) && (size < 4 || last[3] === w)) return false;
    last[0] = x;
    last[1] = y;
    last[2] = z;
    last[3] = w;
    species.sprites.setUniform(name, x, y, size > 2 ? z : undefined, size > 3 ? w : undefined);
    return true;
  }
}

// a copy of ImpostorShadowPass in white, blended by the larger value, without the features named
function groundShadowPass(name: string, without: readonly string[]): SpritePass {
  return definePass({
    ...ImpostorShadowPass,
    name,
    without,
    material: {...ImpostorShadowPass.material, ...BLEND_BY_MAX},
  });
}
