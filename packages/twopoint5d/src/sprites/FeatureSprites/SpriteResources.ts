import {
  createEffect,
  createMemo,
  createSignal,
  type Effect,
  type Signal,
  SignalGroup,
  type SignalReader,
} from '@spearwolf/signalize';
import {uniform} from 'three/tsl';
import {
  LinearFilter,
  LinearMipmapLinearFilter,
  LinearMipmapNearestFilter,
  NearestFilter,
  NearestMipmapLinearFilter,
  NearestMipmapNearestFilter,
  type Texture,
  type UniformNode,
  Vector2,
  Vector3,
  Vector4,
} from 'three/webgpu';
import {describeThreeValue} from '../../utils/describeThreeValue.js';
import {describeValue} from '../../utils/describeValue.js';
import {isRecord} from '../../utils/isRecord.js';
import {checkFeature} from '../checkFeature.js';
import {textureShapeKey} from '../textureShapeKey.js';
import {collectSpriteDeclarations, isUniformValue, sizeOfUniformValue, VECTOR_TYPES} from '../spriteDeclarations.js';
import type {SpriteFeature, SpriteUniformValue} from '../SpriteFeature.js';

export type SpriteUniformNode =
  | UniformNode<'float', number>
  | UniformNode<'vec2', Vector2>
  | UniformNode<'vec3', Vector3>
  | UniformNode<'vec4', Vector4>;

export interface SpriteResourcesOptions {
  /** The textures to start with, by declared name. They stay the caller's. */
  textures?: Readonly<Record<string, Texture | undefined>>;
  /**
   * Start values that replace the declared ones, by declared name, each of the type of its uniform:
   * a finite number for a `float`, a list of 2 to 4 finite numbers for a `vec2` to `vec4`.
   * `undefined` or `null` keeps the declared one.
   */
  uniforms?: Readonly<Record<string, SpriteUniformValue | undefined>>;
}

// three tells a texture by its flag: a texture of another copy of three passes as well
const isTextureOrNone = (value: unknown): value is Texture | null | undefined =>
  value == null || (value as Partial<Texture>).isTexture === true;

type ImageLike = {width?: number; height?: number} | null | undefined;

// the measures of the image of a texture, while it has one: a texture whose image has not loaded yet carries none
const loadedImageOf = (texture: Texture | undefined): {width: number; height: number} | undefined => {
  const image = texture?.image as ImageLike;
  const width = image?.width;
  const height = image?.height;
  return width != null && width > 0 && height != null && height > 0 ? {width, height} : undefined;
};

// the names of three's filters, for the warning about a texture read texel for texel
const FILTER_NAMES: Readonly<Record<number, string>> = {
  [NearestFilter]: 'NearestFilter',
  [NearestMipmapNearestFilter]: 'NearestMipmapNearestFilter',
  [NearestMipmapLinearFilter]: 'NearestMipmapLinearFilter',
  [LinearFilter]: 'LinearFilter',
  [LinearMipmapNearestFilter]: 'LinearMipmapNearestFilter',
  [LinearMipmapLinearFilter]: 'LinearMipmapLinearFilter',
};
const filterName = (filter: number): string => FILTER_NAMES[filter] ?? describeValue(filter);

const makeUniform = (value: SpriteUniformValue): SpriteUniformNode => {
  if (typeof value === 'number') return uniform(value) as SpriteUniformNode;
  switch (value.length) {
    case 2:
      return uniform(new Vector2(...value)) as SpriteUniformNode;
    case 3:
      return uniform(new Vector3(...value)) as SpriteUniformNode;
    default:
      return uniform(new Vector4(...(value as readonly [number, number, number, number]))) as SpriteUniformNode;
  }
};

interface TextureSlot {
  readonly signal: Signal<Texture | undefined>;
  readonly shape: SignalReader<string | undefined>;
  readonly size: UniformNode<'vec2', Vector2>;
  readonly sizeEffect: Effect;
}

/**
 * The uniforms and textures a set of features declares, held once. The material of a
 * `FeatureSprites` and the materials of its passes read the same `SpriteResources`, so one
 * `time` drives the sprites and their shadow, and one `colorMap` is set for all of them.
 *
 * A texture is followed by its shape (`textureShapeKey()`): a texture of the same kind takes the
 * place of the one set without a rebuild of any graph. For a texture declared with `needsImage`,
 * the shape stays `undefined` until the image has measures.
 */
export class SpriteResources {
  /** The uniforms by declared name. Readable and writable after `dispose()`: they are values, not resources. */
  readonly uniforms: Readonly<Record<string, SpriteUniformNode>>;

  /** The names of the textures the features declare, in the order they are first declared. */
  readonly textureNames: readonly string[];

  readonly #where: string;
  readonly #textures = new Map<string, TextureSlot>();
  readonly #uniformSizes = new Map<string, number>();
  #disposed = false;

  /** `true` once {@link dispose} has run. */
  get isDisposed(): boolean {
    return this.#disposed;
  }

  /**
   * Builds the uniforms and textures `features` declare: every uniform at its start value or the
   * one in `options.uniforms`, every texture set to the one in `options.textures`. `where` names
   * the caller in the messages, `SpriteResources` without one.
   *
   * @throws a `TypeError` for `features` that are no list, for a feature that is malformed — see
   *   `defineFeature()` —, for options that are no object and for `textures` or `uniforms` that
   *   are no object by name, and for a start value in `options.uniforms` that is not of the type of
   *   its uniform — a finite number for a `float`, 2 to 4 finite numbers for a `vec2` to `vec4` —;
   *   a `TypeError` for a texture in `options.textures` that is no three.js Texture, `undefined` or
   *   `null`; an `Error` for a uniform or a texture no feature declares, and for declarations of one
   *   name that collide — each before any signal is built.
   */
  constructor(features: Iterable<SpriteFeature>, options: SpriteResourcesOptions = {}, where = 'SpriteResources') {
    this.#where = where;
    // the form of the arguments first: what the declarations and the signals read of them would
    // otherwise throw without a subject, or pass over a part left out unseen
    if (features == null || typeof (features as Partial<Iterable<unknown>>)[Symbol.iterator] !== 'function') {
      throw new TypeError(`${where}: features is a list of features, got ${describeValue(features)}`);
    }
    if (!isRecord(options as unknown)) {
      throw new TypeError(`${where}: the options must be an object, got ${describeValue(options)}`);
    }
    if (options.textures != null && !isRecord(options.textures as unknown)) {
      throw new TypeError(`${where}: textures must be an object of textures by name, got ${describeValue(options.textures)}`);
    }
    if (options.uniforms != null && !isRecord(options.uniforms as unknown)) {
      throw new TypeError(`${where}: uniforms must be an object of values by name, got ${describeValue(options.uniforms)}`);
    }
    // read twice below: once for the declarations, once for the textures read texel for texel
    features = [...features];
    for (const feature of features) checkFeature(feature, where);
    const declarations = collectSpriteDeclarations(features, where);

    const uniforms: [string, SpriteUniformNode][] = [];
    for (const [name, {value}] of declarations.uniforms) {
      uniforms.push([name, makeUniform(value)]);
      this.#uniformSizes.set(name, sizeOfUniformValue(value));
    }
    // Object.fromEntries() writes every name, __proto__ included, as a property of its own
    this.uniforms = Object.freeze(Object.fromEntries(uniforms));

    for (const [name, value] of Object.entries(options.uniforms ?? {})) {
      // undefined and null keep the start value the feature declares
      if (value == null) continue;
      const size = this.#assertUniform(name);
      // the rule of a declared start value: a string or a list of anything but finite numbers has a
      // length as well, and would reach the vector as it is
      if (!isUniformValue(value) || sizeOfUniformValue(value) !== size) {
        throw new TypeError(
          `${where}: the uniform ${describeValue(name)} is a ${VECTOR_TYPES[size - 1]} and takes ${size === 1 ? 'a finite number' : `${size} finite numbers`} as its start value, got ${describeValue(value)}`,
        );
      }
      this.setUniform(name, ...((typeof value === 'number' ? [value] : value) as [number, number?, number?, number?]));
    }

    // refused before any signal exists: a constructor that throws leaves nothing behind
    for (const name of Object.keys(options.textures ?? {})) {
      if (!declarations.textures.has(name)) {
        throw new Error(
          `${where}: no feature declares the texture ${describeValue(name)}; declared: ${[...declarations.textures.keys()].map(describeValue).join(', ')}`,
        );
      }
      this.#checkTexture(name, options.textures![name]);
    }

    for (const [name, {needsImage}] of declarations.textures) {
      const signal = createSignal<Texture | undefined>(undefined, {attach: this});
      // what a graph depends on of the texture: its kind, and for needsImage whether it has an image yet
      const shape = createMemo(
        () => {
          const texture = signal.get();
          return needsImage && loadedImageOf(texture) == null ? undefined : textureShapeKey(texture);
        },
        {attach: this},
      );
      const size = uniform(new Vector2(0, 0)) as UniformNode<'vec2', Vector2>;
      // three reads a uniform at run time, so the measures of a new image need no rebuild
      const sizeEffect = createEffect(
        () => {
          const image = loadedImageOf(signal.get());
          size.value.set(image?.width ?? 0, image?.height ?? 0);
        },
        {attach: this},
      );
      this.#textures.set(name, {signal, shape, size, sizeEffect});
    }
    this.textureNames = Object.freeze([...this.#textures.keys()]);

    // one watch per texture a feature reads texel for texel, named by the first feature that names it;
    // a name no feature declares is passed over
    const exact = new Map<string, SpriteFeature>();
    for (const feature of features) {
      for (const name of feature.nearestTextures ?? []) {
        if (this.#textures.has(name) && !exact.has(name)) exact.set(name, feature);
      }
    }
    for (const [name, feature] of exact) this.#watchFilters(name, feature);

    for (const [name, texture] of Object.entries(options.textures ?? {})) {
      this.setTexture(name, texture);
    }
  }

  // says once on the console when the texture `name`, with an image, is filtered with anything but
  // NearestFilter: judged when it is set and when touchTexture() re-reads it, so a texture whose loader
  // applies the filters along with the image is judged once the image is there
  #watchFilters(name: string, feature: SpriteFeature): void {
    const {signal} = this.#textures.get(name)!;
    let warned = false;
    createEffect(
      () => {
        const texture = signal.get();
        if (warned || loadedImageOf(texture) == null) return;
        const {magFilter, minFilter} = texture!;
        if (magFilter === NearestFilter && minFilter === NearestFilter) return;
        warned = true;
        // biome-ignore lint/suspicious/noConsole: the warning to the developer is the point
        console.warn(
          `${this.#where}: the texture ${describeValue(name)} is filtered with magFilter ${filterName(magFilter)} and minFilter ${filterName(minFilter)} — feature ${describeValue(feature.name)} reads it texel for texel and needs NearestFilter for both; load it with the texture class 'nearest'`,
        );
      },
      {attach: this},
    );
  }

  #assertUniform(name: string): number {
    const size = this.#uniformSizes.get(name);
    if (size == null) {
      throw new Error(
        `${this.#where}: no feature declares the uniform ${describeValue(name)}; declared: ${[...this.#uniformSizes.keys()].map(describeValue).join(', ')}`,
      );
    }
    return size;
  }

  #checkTexture(name: string, value: unknown): void {
    if (!isTextureOrNone(value)) {
      throw new TypeError(
        `${this.#where}: the texture ${describeValue(name)} must be a three.js Texture or undefined, got ${describeThreeValue(value, 'isTexture')}`,
      );
    }
  }

  #shapeError(name: string, size: number, given: number, x: unknown, y: unknown, z: unknown, w: unknown): TypeError {
    const got = given === 1 ? describeValue(x) : describeValue([x, y, z, w].slice(0, given));
    return new TypeError(
      `${this.#where}: the uniform ${describeValue(name)} is a ${VECTOR_TYPES[size - 1]} and takes ${size} value${size === 1 ? '' : 's'}, got ${got}`,
    );
  }

  #componentError(name: string, size: number, x: unknown, y: unknown, z: unknown, w: unknown): TypeError {
    const got = size === 1 ? describeValue(x) : describeValue([x, y, z, w].slice(0, size));
    return new TypeError(
      `${this.#where}: the uniform ${describeValue(name)} is a ${VECTOR_TYPES[size - 1]} and takes ${size === 1 ? 'a finite number' : `${size} finite numbers`}, got ${got}`,
    );
  }

  #slot(name: string): TextureSlot {
    const slot = this.#textures.get(name);
    if (slot == null) {
      throw new Error(
        `${this.#where}: no feature declares the texture ${describeValue(name)}; declared: ${this.textureNames.map(describeValue).join(', ')}`,
      );
    }
    return slot;
  }

  /**
   * The uniform `name`, for a stage; throws in the words of `where` for a name no feature declares,
   * naming the `holders` of the features. Keeps answering it once disposed: the uniforms outlive
   * `dispose()`.
   */
  uniform(name: string, where: string, holders = 'these sprites'): SpriteUniformNode {
    // an own entry only: a name such as "constructor" is no uniform
    const node = Object.hasOwn(this.uniforms, name) ? this.uniforms[name] : undefined;
    if (node == null)
      throw new Error(`${where} reads the uniform ${describeValue(name)}, which no feature of ${holders} declares`);
    return node;
  }

  /**
   * Writes a uniform: one number for a `float`, two to four for a `vec2` to `vec4`. Allocates
   * nothing — call it every frame. Keeps working after `dispose()`; it reaches nothing that still renders.
   *
   * @throws an `Error` for a name no feature declares, and a `TypeError` for another count of values
   *   than the uniform takes and for a value that is no finite number — the uniform keeps the value
   *   it holds.
   */
  setUniform(name: string, x: number, y?: number, z?: number, w?: number): void {
    const size = this.#assertUniform(name);
    const given = w !== undefined ? 4 : z !== undefined ? 3 : y !== undefined ? 2 : 1;
    if (given !== size) throw this.#shapeError(name, size, given, x, y, z, w);
    // inline and without a helper: this runs every frame and allocates nothing — the list of the
    // components for the message is built in the error case alone
    if (
      !Number.isFinite(x) ||
      (size > 1 && !Number.isFinite(y)) ||
      (size > 2 && !Number.isFinite(z)) ||
      (size > 3 && !Number.isFinite(w))
    ) {
      throw this.#componentError(name, size, x, y, z, w);
    }
    const node = this.uniforms[name]!;
    if (size === 1) {
      (node as UniformNode<'float', number>).value = x;
    } else {
      (node.value as Vector4).set(x, y!, z!, w!);
    }
  }

  /** The texture `name`; a tracked read inside an effect. `undefined` once disposed. */
  getTexture(name: string): Texture | undefined {
    return this.#slot(name).signal.get();
  }

  /** The texture `name`, read without tracking; `undefined` once disposed. @internal */
  peekTexture(name: string): Texture | undefined {
    return this.#slot(name).signal.value;
  }

  /**
   * Sets the texture `name`. It stays the caller's; {@link dispose} does not release it. A texture
   * of the same kind as the one set costs no rebuild; another kind, or a change between none and
   * one, rebuilds the graphs that read it. With the texture that is set already it does nothing:
   * the kind of a texture whose filters or format changed is read by {@link touchTexture}. Does
   * nothing once disposed. A `null` from JavaScript unsets it as `undefined` does.
   *
   * @throws a `TypeError` for a value that is no three.js Texture, `undefined` or `null`, and an
   *   `Error` for a name no feature declares — after `dispose()` as well.
   */
  setTexture(name: string, texture: Texture | undefined): void {
    const slot = this.#slot(name);
    this.#checkTexture(name, texture);
    if (this.#disposed) return;
    slot.signal.set(texture ?? undefined);
  }

  /**
   * Re-reads the image and the kind of the texture `name`. `TextureLoader` writes a loaded image
   * into the same texture without an event, and a change of its filters, `colorSpace`, `type` or
   * `format` can make it a texture of another kind (see `textureShapeKey()`), which the graphs
   * learn here and then rebuild for. Call it after the load and after such a change. Does nothing
   * once disposed.
   */
  touchTexture(name: string): void {
    const slot = this.#slot(name);
    if (this.#disposed) return;
    slot.signal.touch();
  }

  /**
   * The shape key of the texture `name`; `undefined` while it is unset or, for `needsImage`, has no
   * image, and once disposed. Tracked.
   */
  shapeOf(name: string): string | undefined {
    return this.#slot(name).shape();
  }

  /**
   * The measures of the image of the texture `name`, in texels: a uniform kept current here. Once
   * disposed it keeps answering the same uniform, which keeps the last measures it held.
   */
  textureSize(name: string): UniformNode<'vec2', Vector2> {
    return this.#slot(name).size;
  }

  /** Whether every uniform and texture `feature` declares is held here; answers alike once disposed. */
  declares(feature: SpriteFeature): boolean {
    return (
      Object.keys(feature.uniforms ?? {}).every((name) => this.#uniformSizes.has(name)) &&
      Object.keys(feature.textures ?? {}).every((name) => this.#textures.has(name))
    );
  }

  /**
   * Gives up the textures — they belong to the caller and are not released — and tears down the
   * signals. Afterwards `getTexture()` answers `undefined`, `setTexture()` and `touchTexture()` do
   * nothing but refuse what they refuse before; the uniforms stay readable and writable. A second
   * call does nothing.
   */
  dispose(): void {
    if (this.#disposed) return;
    this.#disposed = true;
    // the effects go first: a write below would run them on the spot
    for (const slot of this.#textures.values()) slot.sizeEffect.destroy();
    // given up while the signals are live — a write after SignalGroup.delete() notifies nobody
    for (const slot of this.#textures.values()) slot.signal.set(undefined);
    SignalGroup.delete(this);
  }
}
