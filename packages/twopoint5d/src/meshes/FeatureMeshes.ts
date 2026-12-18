import {type BufferGeometry, Group, type Material, Matrix4, Mesh, type Object3D, type Texture} from 'three/webgpu';
import {checkAttributeUsage, descriptionWithUsage} from '../sprites/attributeUsage.js';
import type {SpriteUniformSource} from '../sprites/bindings/SpriteUniformSource.js';
import {UniformBindings} from '../sprites/bindings/UniformBindings.js';
import {SpriteResources, type SpriteUniformNode} from '../sprites/FeatureSprites/SpriteResources.js';
import type {SpriteUniformValue} from '../sprites/SpriteFeature.js';
import {assertWholeNumber} from '../utils/assertWholeNumber.js';
import {describeValue} from '../utils/describeValue.js';
import {isRecord} from '../utils/isRecord.js';
import {throwCollected} from '../utils/throwCollected.js';
import {InstancedVOBufferGeometry} from '../vertex-objects/InstancedVOBufferGeometry.js';
import type {VO} from '../vertex-objects/types.js';
import type {VertexObjectPool} from '../vertex-objects/VertexObjectPool.js';
import {checkMeshKind, type MeshKind} from './defineMeshKind.js';
import {FeatureMeshesPool} from './FeatureMeshesPool.js';
import {instanceAttributeNames} from './instanceAttributeNames.js';
import {deriveMeshMaterial, disposeMeshMaterial, type FeatureMeshMaterial} from './meshMaterial.js';
import {checkMaterial, resolveParts} from './resolveParts.js';

/** One part of a model: a geometry and the material it is drawn with. Both stay the caller's. */
export interface FeatureMeshesPart {
  readonly geometry: BufferGeometry;
  readonly material: Material;
}

/** The options of {@link FeatureMeshes}. */
export interface FeatureMeshesOptions {
  /**
   * The model: an `Object3D` — every visible `Mesh` under it, itself included, is a part, its matrix
   * relative to the root baked into its copy of the geometry; an invisible object, and what lies under
   * it, is no part — or the parts as a list. The geometries and the materials stay the caller's.
   */
  readonly parts: Object3D | readonly FeatureMeshesPart[];
  /** How many instances the meshes hold: a whole number of 1 or more. Fixed. */
  readonly capacity: number;
  /**
   * The attributes that take another usage than the kind declares, by the attribute name of the
   * feature or by its usage word — `color` of `Tint`, also where the geometry stores it as
   * `instance_color`.
   */
  readonly attributeUsage?: {
    readonly static?: readonly string[];
    readonly dynamic?: readonly string[];
    readonly stream?: readonly string[];
  };
  /** Start values that replace the declared ones, by declared name — see `SpriteResources`. */
  readonly uniforms?: Readonly<Record<string, SpriteUniformValue>>;
  /** The textures to start with, by declared name. They stay the caller's. */
  readonly textures?: Readonly<Record<string, Texture>>;
}

const WHERE = 'FeatureMeshes';
const SET_MATERIALS = `${WHERE}#setMaterials()`;

/**
 * A mesh kind drawn over models of one's own: a `Group` with one `Mesh` per part of the model, every
 * part over one pool of instances, so an instance — a handle with the methods and properties of the
 * features of the kind — is written once and every part draws it. One draw call per part, however
 * many instances. Each part draws with a node material derived from the material handed in, which
 * stays the caller's and is never changed; so does every geometry handed in. Call {@link update} once
 * per frame before rendering.
 *
 * The instances are placed in the shader: three's frustum culling would see only the model at the
 * origin, so culling is off on every part, and no part is a raycast target — a ray hits no instance.
 */
export class FeatureMeshes<Api extends object = object> extends Group {
  /** Marks a `FeatureMeshes`, as the `is…` flags of three do. */
  readonly isFeatureMeshes = true as const;

  /** The mesh kind the meshes draw, handed to the constructor. */
  readonly kind: MeshKind<Api>;

  #meshes: readonly Mesh[];
  // the geometry of each part, walked by index in update()
  #geometries: readonly InstancedVOBufferGeometry[];
  #pool: VertexObjectPool<Api & VO> | undefined;
  #resources: SpriteResources | undefined;
  readonly #resolve: (name: string) => string | undefined;
  // per part, the material derived from each source it was given: a source given again is not derived anew
  readonly #derived: Map<Material, FeatureMeshMaterial>[];
  readonly #bindings = new UniformBindings(WHERE, 'these meshes');
  readonly #worldToLocal = new Matrix4();
  #warnedFull = false;
  #disposed = false;

  /**
   * @throws a `TypeError` for a kind that did not come from `defineMeshKind()`, for options that are no
   *   object, for `parts` that are neither an `Object3D` nor a list, a `SkinnedMesh`, an `InstancedMesh`
   *   or a `BatchedMesh` under it, a part whose geometry is no `BufferGeometry`, one with morph targets
   *   or one whose material is no single three.js material, for an `attributeUsage` that is no object of
   *   lists of names, for a material a mesh kind cannot draw and for one that sets its own
   *   `positionNode`, `vertexNode`, `outputNode` or `fragmentNode`; a `RangeError` for a `capacity` that
   *   is no whole number of 1 or more, and for one too large for a typed array; an `Error` for parts
   *   without a single mesh — naming an invisible root —, a part without a `position` attribute, a name
   *   in `attributeUsage` the kind does not know, an instance attribute named like a base attribute
   *   whose rename would change the properties of the instance or whose new name is taken, and a stage
   *   that reads the frame or the uv of a sprite; and what `SpriteResources` refuses of `uniforms` and
   *   `textures`. A constructor that throws leaves nothing behind it built.
   */
  constructor(kind: MeshKind<Api>, options: FeatureMeshesOptions) {
    checkMeshKind(kind, WHERE);
    if (!isRecord(options as unknown)) {
      throw new TypeError(`${WHERE}: the options must be an object, got ${describeValue(options)}`);
    }
    const capacity = assertWholeNumber(options.capacity, WHERE, 'capacity', 1);
    checkAttributeUsage(options.attributeUsage, WHERE);
    const parts = resolveParts(options.parts, WHERE);
    const baseNames = new Set(parts.flatMap(({geometry}) => Object.keys(geometry.attributes)));
    const {description, resolve, renamed} = instanceAttributeNames(
      descriptionWithUsage(kind, options.attributeUsage, WHERE, 'mesh kind'),
      kind.features,
      baseNames,
      WHERE,
    );

    const resources = new SpriteResources(kind.features, {uniforms: options.uniforms, textures: options.textures}, WHERE);
    const materials: FeatureMeshMaterial[] = [];
    try {
      for (const {material} of parts) materials.push(deriveMeshMaterial(kind, material, resources, resolve));
    } catch (error) {
      // the derive that threw released what it built itself
      for (const material of materials) disposeMeshMaterial(material);
      resources.dispose();
      throw error;
    }

    super();

    this.kind = kind;
    this.name = 'twopoint5d.FeatureMeshes';
    this.#resources = resources;
    this.#resolve = resolve;
    this.#derived = parts.map(({material}, i) => new Map([[material, materials[i]!]]));
    let pool: FeatureMeshesPool<Api & VO> | undefined;
    const geometries: InstancedVOBufferGeometry[] = [];
    try {
      // the pool is handed to every geometry, so none of them disposes it: it is this group's
      pool = new FeatureMeshesPool<Api & VO>(description, capacity, renamed);
      // copied: the copy of a geometry clones its attributes, so the geometry of the caller is left as it is
      for (const {geometry} of parts) geometries.push(new InstancedVOBufferGeometry(pool, capacity, geometry));
    } catch (error) {
      // a pool or a copy too large for a typed array: what is built so far goes, as before super()
      for (const geometry of geometries) geometry.dispose();
      pool?.dispose();
      for (const material of materials) disposeMeshMaterial(material);
      resources.dispose();
      throw error;
    }
    this.#pool = pool;
    this.#geometries = geometries;
    this.#meshes = Object.freeze(
      geometries.map((geometry, i) => {
        const mesh = new Mesh(geometry, materials[i]);
        mesh.frustumCulled = false;
        // three would hit the model at the origin, where no instance need stand: a part answers no ray
        mesh.raycast = () => {};
        return mesh;
      }),
    );
    this.add(...this.#meshes);
  }

  /** The mesh of each part, children of this group, in the order of the parts — empty once disposed. */
  get meshes(): readonly Mesh[] {
    return this.#meshes;
  }

  /** The pool of the instances every part draws — `undefined` once disposed. */
  get instancePool(): VertexObjectPool<Api & VO> | undefined {
    return this.#pool;
  }

  /**
   * Takes an instance from the pool, at the start values of its features — `Tint` white, `InstanceScale`
   * 1. Answers `undefined` once the pool is full or the meshes are disposed. The first time the pool is
   * full it says so on the console, once per `FeatureMeshes`; a disposed one answers without a word.
   */
  createInstance(): (Api & VO) | undefined {
    const pool = this.#pool;
    if (pool == null) return undefined;
    const instance = pool.createVO();
    if (instance === undefined && !this.#warnedFull) {
      this.#warnedFull = true;
      // biome-ignore lint/suspicious/noConsole: the warning to the developer is the point
      console.warn(`${WHERE}: all ${pool.capacity} instances are in use — raise capacity`);
    }
    return instance;
  }

  /** Gives an instance back; the last instance moves into its slot. Does nothing once disposed. */
  freeInstance(instance: VO): void {
    this.#pool?.freeVO(instance);
  }

  /** The uniforms every part reads — `undefined` once disposed. */
  get uniforms(): Readonly<Record<string, SpriteUniformNode>> | undefined {
    return this.#resources?.uniforms;
  }

  /** Writes a uniform every part reads; see `SpriteResources#setUniform()`. Does nothing once disposed. */
  setUniform(name: string, x: number, y?: number, z?: number, w?: number): void {
    this.#resources?.setUniform(name, x, y, z, w);
  }

  /**
   * Binds the uniform `name` to `source`: every {@link update} writes it, in the local space of this
   * group. A binding of the same name is replaced and keeps its place; bindings run in the order they
   * were made. Once disposed it turns away something that is no source and binds nothing.
   *
   * @throws a `TypeError` for a name no feature of the kind declares, for a source of another type
   *   than the uniform, and for something that is no source; nothing is bound then
   */
  bindUniform(name: string, source: SpriteUniformSource): void {
    this.#bindings.bind(name, source, this.#resources?.uniforms);
  }

  /** Ends the binding of `name`; the uniform keeps the value written last. Does nothing without one. */
  unbindUniform(name: string): void {
    this.#bindings.unbind(name);
  }

  /** The texture `name` — `undefined` while it is unset, and once disposed. */
  getTexture(name: string): Texture | undefined {
    return this.#resources?.getTexture(name);
  }

  /** Sets the texture `name` for every part; it stays the caller's. See `SpriteResources#setTexture()`. Does nothing once disposed. */
  setTexture(name: string, texture: Texture | undefined): void {
    this.#resources?.setTexture(name, texture);
  }

  /** Re-reads the texture `name`; see `SpriteResources#touchTexture()`. Does nothing once disposed. */
  touchTexture(name: string): void {
    this.#resources?.touchTexture(name);
  }

  /**
   * Draws the same instances with other source materials: one for every part, or a list of one per
   * part. Each part derives a material from a source once and keeps it, so a view switched back and
   * forth derives nothing anew; every derived material goes with {@link dispose}, the sources stay the
   * caller's. Once disposed it turns away what it turns away otherwise and changes nothing.
   *
   * @throws a `TypeError` for a list of another length than the parts, for an entry that is no three.js
   *   material, for a material a mesh kind cannot draw and for one that sets its own `positionNode`,
   *   `vertexNode`, `outputNode` or `fragmentNode`, and an `Error` for a stage that reads the frame or
   *   the uv of a sprite; every part keeps its material then
   */
  setMaterials(source: Material | readonly Material[]): void {
    const count = this.#derived.length;
    if (Array.isArray(source) && source.length !== count) {
      throw new TypeError(
        `${SET_MATERIALS}: takes one material, or a list of ${count} — one per part —, got a list of ${source.length}`,
      );
    }
    const sources: readonly Material[] = Array.isArray(source) ? source : Array.from({length: count}, () => source as Material);
    sources.forEach((material, i) => checkMaterial(material, `${SET_MATERIALS}: material ${i} must be`));
    const resources = this.#resources;
    if (resources == null) return;

    // every part derives before any changes, so that a throw leaves each with the material it had
    const fresh: [part: number, source: Material, derived: FeatureMeshMaterial][] = [];
    let next: FeatureMeshMaterial[];
    try {
      next = sources.map((material, i) => {
        const kept = this.#derived[i]!.get(material);
        if (kept != null) return kept;
        const derived = deriveMeshMaterial(this.kind, material, resources, this.#resolve);
        fresh.push([i, material, derived]);
        return derived;
      });
    } catch (error) {
      for (const [, , derived] of fresh) disposeMeshMaterial(derived);
      throw error;
    }
    for (const [part, material, derived] of fresh) this.#derived[part]!.set(material, derived);
    next.forEach((material, i) => {
      this.#meshes[i]!.material = material;
    });
  }

  /**
   * Writes the bound uniforms (see {@link bindUniform}), then uploads what the pool has marked, for
   * every part, and sets their instance count. Call it once per frame, after the changes and before
   * rendering: it refreshes the world matrices it reads. Allocates nothing. Does nothing to the parts
   * once disposed.
   *
   * A source that throws stops neither the others nor the upload: once the upload is done, `update()`
   * throws what it threw as an `Error` that names the uniform — `FeatureMeshes: the source bound to
   * the uniform "sun" threw: …` —, and several as an `AggregateError`.
   */
  update(): void {
    let errors: unknown[] | undefined;
    if (this.#bindings.size > 0) {
      // the renderer refreshes the world matrices only inside render(), after this call
      this.updateWorldMatrix(true, false);
      errors = this.#bindings.write(this.#worldToLocal.copy(this.matrixWorld).invert(), errors);
    }
    // every part reads the pool through three.js buffers of its own, so each uploads what was written
    const geometries = this.#geometries;
    for (let i = 0; i < geometries.length; i++) geometries[i]!.update();
    if (errors !== undefined) throwCollected(errors, `${WHERE}#update(): more than one bound source threw`);
  }

  /**
   * Releases what this group built: the mesh of every part with its geometry — a copy, the geometry
   * of the caller stays alive —, every material derived from a source — the sources stay the caller's
   * —, the pool and the uniforms and textures, and drops every binding. The group leaves the scene
   * graph first and fires three's `dispose` event, once; every mesh leaves the group and fires the
   * event as well, so the renderer drops what it built for it. Afterwards `meshes` is empty, `instancePool`, `uniforms`,
   * `createInstance()` and `getTexture()` answer `undefined`, and `freeInstance()`, `update()`,
   * `setUniform()`, `setTexture()`, `touchTexture()` and `unbindUniform()` do nothing; `bindUniform()`
   * and `setMaterials()` change nothing and still turn away what they turn away. A second call does
   * nothing.
   */
  override dispose(): void {
    if (this.#disposed) return;
    this.#disposed = true;

    // a mesh without geometry and material cannot be rendered, so the group leaves the scene graph
    // before it gives them up
    this.removeFromParent();
    // three's dispose event of the group, first: a listener sees it with its parts still in place, and
    // the release below cannot keep it from firing
    super.dispose();
    for (const mesh of this.#meshes) {
      mesh.removeFromParent();
      // three's dispose event: the renderer drops the render objects of the mesh
      mesh.dispose();
    }
    for (const geometry of this.#geometries) geometry.dispose();
    for (const materials of this.#derived) {
      for (const material of materials.values()) disposeMeshMaterial(material);
      materials.clear();
    }
    this.#meshes = Object.freeze([]);
    this.#geometries = [];
    this.#bindings.clear();

    // handed to the geometries, which left it alone
    this.#pool?.dispose();
    this.#pool = undefined;
    // the materials borrowed the resources; they go after every material that read them
    this.#resources?.dispose();
    this.#resources = undefined;
  }
}
