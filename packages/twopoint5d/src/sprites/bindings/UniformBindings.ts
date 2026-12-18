import {type Matrix4, Vector2, Vector3, Vector4} from 'three/webgpu';
import {describeValue} from '../../utils/describeValue.js';
import type {SpriteUniformNode} from '../FeatureSprites/SpriteResources.js';
import {thrownMessage} from '../runCheckKind.js';
import type {SpriteUniformSource} from './SpriteUniformSource.js';

/**
 * What code of the caller threw, as an Error in the words of `where`; a refusal that names `where`
 * already — `uniform()` of a pass hook asked for a name no feature declares — goes on as it is. @internal
 */
export const callerError = (where: string, error: unknown): unknown =>
  error instanceof Error && error.message.startsWith(`${where} `)
    ? error
    : new Error(`${where} threw: ${thrownMessage(error)}`, {cause: error});

const typeOfUniform = (node: SpriteUniformNode): string =>
  node.value instanceof Vector4
    ? 'vec4'
    : node.value instanceof Vector3
      ? 'vec3'
      : node.value instanceof Vector2
        ? 'vec2'
        : 'float';

// one binding: the source and the vector of the uniform it writes, of one type, so that write()
// hands each source its vector without a cast, walking the list by index
type UniformBinding =
  | {
      readonly type: 'vec3';
      readonly name: string;
      readonly source: Extract<SpriteUniformSource, {type: 'vec3'}>;
      readonly vector: Vector3;
    }
  | {
      readonly type: 'vec4';
      readonly name: string;
      readonly source: Extract<SpriteUniformSource, {type: 'vec4'}>;
      readonly vector: Vector4;
    };

/**
 * The uniforms of a `FeatureSprites` or a `FeatureMeshes` bound to sources of the scene graph, in the
 * order they were bound: {@link bind} checks a binding, {@link write} runs them all once per frame.
 * @internal
 */
export class UniformBindings {
  // walked by index, so that write() needs no iterator
  readonly #bindings: UniformBinding[] = [];
  readonly #where: string;
  readonly #holders: string;

  /**
   * @param where the subject of the messages, `FeatureSprites`
   * @param holders what the uniforms belong to, as a refusal names it: `these sprites or their passes`
   */
  constructor(where: string, holders: string) {
    this.#where = where;
    this.#holders = holders;
  }

  /** How many uniforms are bound. */
  get size(): number {
    return this.#bindings.length;
  }

  /**
   * Binds the uniform `name` of `uniforms` to `source`; a binding of the same name is replaced and
   * keeps its place. Without `uniforms` — the resources went with a `dispose()` — it turns away
   * something that is no source and binds nothing.
   *
   * @throws a `TypeError` for something that is no source, for a name `uniforms` does not hold and for
   *   a source of another type than the uniform; nothing is bound then
   */
  bind(name: string, source: SpriteUniformSource, uniforms: Readonly<Record<string, SpriteUniformNode>> | undefined): void {
    const where = this.#where;
    if (source == null || typeof source.write !== 'function' || (source.type !== 'vec3' && source.type !== 'vec4')) {
      throw new TypeError(
        `${where}: bindUniform(${describeValue(name)}) takes a source with a type of vec3 or vec4 and a write(), got ${describeValue(source)}`,
      );
    }
    // name and type of the uniform are not judged once disposed: the uniforms went with the resources
    if (uniforms == null) return;
    // an own entry only: a name such as "constructor" is no uniform
    const node = Object.hasOwn(uniforms, name) ? uniforms[name] : undefined;
    if (node == null) {
      throw new TypeError(`${where}: no feature of ${this.#holders} declares the uniform ${describeValue(name)}`);
    }
    const {value} = node;
    let binding: UniformBinding;
    if (source.type === 'vec3' && value instanceof Vector3) binding = {type: 'vec3', name, source, vector: value};
    else if (source.type === 'vec4' && value instanceof Vector4) binding = {type: 'vec4', name, source, vector: value};
    else
      throw new TypeError(
        `${where}: the uniform ${describeValue(name)} is a ${typeOfUniform(node)}, and the source bound to it writes a ${source.type}`,
      );
    const at = this.#bindings.findIndex((bound) => bound.name === name);
    if (at === -1) this.#bindings.push(binding);
    else this.#bindings[at] = binding;
  }

  /** Ends the binding of `name`; the uniform keeps the value written last. Does nothing without one. */
  unbind(name: string): void {
    const at = this.#bindings.findIndex((bound) => bound.name === name);
    if (at !== -1) this.#bindings.splice(at, 1);
  }

  /** Drops every binding. */
  clear(): void {
    this.#bindings.length = 0;
  }

  /**
   * Lets every source write its uniform, in the space `worldToLocal` maps the world into. A source
   * that throws stops none of the others: what it threw is pushed to `errors` — built on the first
   * one — as an `Error` naming the uniform. Allocates nothing while no source throws.
   *
   * @returns `errors`, with what was thrown here
   */
  write(worldToLocal: Matrix4, errors: unknown[] | undefined): unknown[] | undefined {
    const bindings = this.#bindings;
    for (let i = 0; i < bindings.length; i++) {
      const binding = bindings[i]!;
      try {
        if (binding.type === 'vec3') binding.source.write(binding.vector, worldToLocal);
        else binding.source.write(binding.vector, worldToLocal);
      } catch (error) {
        (errors ??= []).push(
          callerError(`${this.#where}: the source bound to the uniform ${describeValue(binding.name)}`, error),
        );
      }
    }
    return errors;
  }
}
