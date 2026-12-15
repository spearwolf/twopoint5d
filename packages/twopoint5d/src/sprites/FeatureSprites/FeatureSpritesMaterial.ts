import {
  createEffect,
  createMemo,
  createSignal,
  destroySignal,
  type Effect,
  type Signal,
  SignalGroup,
  type SignalReader,
} from '@spearwolf/signalize';
import {
  add,
  attribute,
  float,
  materialOpacity,
  mrt,
  mul,
  sub,
  texture,
  textureSize as textureSizeOf,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import {type Node, type NodeBuilder, NodeMaterial, type NodeMaterialParameters, type Texture} from 'three/webgpu';
import {describeValue} from '../../utils/describeValue.js';
import {isRecord} from '../../utils/isRecord.js';
import {checkFeature} from '../checkFeature.js';
import {checkSpriteKind, type SpriteKind} from '../defineSprite.js';
import type {SpritePass} from '../passes/definePass.js';
import {passFeatures} from '../passes/passFeatures.js';
import {runCheckKind} from '../runCheckKind.js';
import {
  ColorOrder,
  type SpriteEmissionContext,
  type SpriteFeature,
  type SpriteFrameContext,
  type SpriteFrameNodes,
  type SpriteShaderContext,
  type SpriteUniformValue,
} from '../SpriteFeature.js';
import {buildSpritePipeline, type SpritePipeline} from '../spritePipeline.js';
import {SpriteResources, type SpriteUniformNode} from './SpriteResources.js';

/**
 * The options of a {@link FeatureSpritesMaterial}. Every three.js material parameter among them
 * reaches the material through `setValues()`; `positionNode` and `colorNode` are not among them.
 * Without an `alphaTest` or `alphaTestNode` the material drops every texel with an alpha of
 * `0.001` or less.
 */
export interface FeatureSpritesMaterialParameters extends Omit<NodeMaterialParameters, 'positionNode' | 'colorNode'> {
  name?: string;
  /** The textures to start with, by the names the features declare. They stay the caller's. */
  textures?: Readonly<Record<string, Texture | undefined>>;
  /**
   * Start values of uniforms, by the names the features declare, each of the type of its uniform —
   * see `SpriteResourcesOptions`.
   */
  uniforms?: Readonly<Record<string, SpriteUniformValue | undefined>>;
  /** Another placement to start with — see {@link FeatureSpritesMaterial.placement}. */
  placement?: SpriteFeature;
  /**
   * Uniforms and textures shared with other materials; they stay the caller's. Without them the
   * material builds its own from `textures` and `uniforms` and releases them in `dispose()`.
   * Resources that have been disposed are refused.
   */
  resources?: SpriteResources;
  /**
   * Builds the material for this pass over the kind: from the features of the kind without the
   * stages of those `without` names, plus the features of the pass. The material parameters of the
   * pass come first, so a parameter handed in here wins over one of the pass; one handed in as
   * `undefined` counts as not handed in.
   */
  pass?: SpritePass;
}

type TextureNode = ReturnType<typeof texture>;
type GraphScope = 'frame' | 'position' | 'color';
// the graphs whose stages read ctx.uv
type StageScope = 'position' | 'color';
const SCOPES: readonly GraphScope[] = ['frame', 'position', 'color'];

const WHERE = 'FeatureSpritesMaterial';

// the fields a placement may carry to stand in for another on a live material
const PLACEMENT_ONLY: ReadonlySet<string> = new Set(['name', 'requires', 'checkKind', 'placement']);

/**
 * Checks that `feature`, a feature that is well formed, can stand in for the placement of `kind`:
 * it contributes a placement stage and, unless it is `start`, nothing else, the kind holds every
 * feature it requires, and its `checkKind`, if any, takes the kind with it in place of the
 * placement of the kind. `start` is the placement the position graph begins with, which the rules
 * leave out; `current` is the one `feature` would replace, the one the messages name. The rules
 * hang on the kind alone, so the sprites run them after a `dispose()` as well.
 *
 * @internal
 *
 * @throws a `TypeError` naming both features for a placement that cannot stand in, an `Error` naming
 *   the feature for one whose `checkKind` refuses the kind
 */
export function checkPlacementStandIn(
  kind: SpriteKind,
  start: SpriteFeature,
  current: SpriteFeature,
  feature: SpriteFeature,
  where: string,
): void {
  if (feature.placement == null) {
    throw new TypeError(
      `${where}: feature ${describeValue(feature.name)} contributes no placement stage and cannot stand in for ${describeValue(current.name)}`,
    );
  }
  if (feature === start) return;
  const extra = Object.keys(feature).filter(
    (key) => !PLACEMENT_ONLY.has(key) && (feature as unknown as Record<string, unknown>)[key] != null,
  );
  if (extra.length > 0) {
    throw new TypeError(
      `${where}: feature ${describeValue(feature.name)} brings ${extra.join(', ')} besides its placement stage; the sprites were built without them, so it cannot stand in for ${describeValue(current.name)}`,
    );
  }
  // the sprites are built from the kind alone, so the kind's features are the yardstick, not the ones a material folds
  const held = new Set(kind.features.map(({name}) => name));
  for (const required of feature.requires ?? []) {
    if (!held.has(required)) {
      throw new TypeError(
        `${where}: feature ${describeValue(feature.name)} requires feature ${describeValue(required)}, which the sprite kind does not hold`,
      );
    }
  }
  const kindPlacement = kind.pipeline.placement;
  runCheckKind(
    feature,
    {base: kind.base, features: kind.features.map((held) => (held === kindPlacement ? feature : held))},
    `${where}: feature ${describeValue(feature.name)}`,
  );
}

const defaultFrame = (): SpriteFrameNodes => ({texCoords: vec4(0, 0, 1, 1)});

// uv is where the vertex lies on the untrimmed sprite, x to the right and y downwards. A trimmed
// frame covers the part between its margins, so every corner moves to its corner of that part; y
// is negated because the position counts upwards. The shift is measured in the unit quad and comes
// before every local stage, so that it scales, shears and turns with the sprite
const trimShift = (position: Node<'vec3'>, uv: Node<'vec2'>, trim: Node<'vec4'>): Node<'vec3'> => {
  const trimmedUv = add(trim.xy, mul(uv, sub(float(1), add(trim.xy, trim.zw))));
  const shift = sub(trimmedUv, uv);
  return add(position, vec3(shift.x, shift.y.negate(), 0));
};

/**
 * The material of a sprite kind: folds the pipeline of the kind — or, with a `pass`, the pipeline
 * of that pass over the kind — into `positionNode` and `colorNode`. A feature whose textures are
 * not all set — or, with `needsImage`, have no image — drops out of the graph until they are: the
 * frame falls back to its defaults, the color source to flat grey, an emission source to none.
 *
 * A kind with an active emission source writes its emission into the output `emissive` of an MRT
 * of the renderer — `vec4(emission, coverage)`, the coverage the alpha after every color stage times
 * the `opacity` of the material, or its `opacityNode`, as three weighs the alpha of the color —,
 * to be blended as the material blends its color: an MRT that gives `emissive` the blending of the
 * material (as `createEmissiveBloom()` does) weighs it by the coverage on a transparent material and
 * lets an opaque one overwrite. The material hands that MRT to a build only while the renderer has an MRT set: without one
 * three.js would draw the `mrtNode` of a material in place of its color. During such a build it
 * joins an `mrtNode` of the caller and wins on `emissive`; a build without an MRT gets the caller's
 * `mrtNode` alone, as for a kind that emits nothing. `mrtNode` itself stays as the caller set it.
 */
export class FeatureSpritesMaterial<Api extends object = object> extends NodeMaterial {
  /** Marks a `FeatureSpritesMaterial`, as the `is…` flags of three do. */
  readonly isFeatureSpritesMaterial = true;

  /** The sprite kind the material draws. */
  readonly kind: SpriteKind<Api>;

  /**
   * The uniforms and textures the material reads: the `resources` handed in, which stay the
   * caller's, or its own from `textures` and `uniforms`, which {@link dispose} releases.
   */
  readonly resources: SpriteResources;
  /** The pass this material draws, `undefined` for the material of the sprites themselves. */
  readonly pass: SpritePass | undefined;

  readonly #features: readonly SpriteFeature[];
  readonly #pipeline: SpritePipeline;
  readonly #attributeNames: ReadonlySet<string>;
  readonly #ownsResources: boolean;
  readonly #placement: Signal<SpriteFeature>;
  readonly #samples: Record<GraphScope, {name: string; node: TextureNode}[]> = {frame: [], position: [], color: []};
  // ctx.uv of the graph being built, built by the first stage that reads it
  readonly #uv: Record<StageScope, Node<'vec2'> | undefined> = {position: undefined, color: undefined};
  readonly #frame: SignalReader<SpriteFrameNodes>;
  // vec4(emission, alpha) of an active emission source, built with the color graph; setup() weighs
  // the alpha by the opacity of the material
  #emission: Node<'vec4'> | null = null;
  readonly #positionEffect: Effect;
  readonly #colorEffect: Effect;
  readonly #textureValueEffect: Effect;
  #disposed = false;

  /**
   * @param options every one of them is optional, so another three.js `Material` or a `Texture`
   *   would pass for them; the `isMaterial` and the `isTexture` they carry keep them out.
   * @throws a `TypeError` for a kind that did not come from `defineSprite()`, for options that are
   *   no object, for `resources` that are no `SpriteResources`, for `resources` next to `textures`
   *   or `uniforms`, for `resources` that have been disposed or lack what a feature declares, for
   *   a `placement` that is malformed or cannot stand in for the placement of the kind, and for a
   *   pass that is malformed — a `RangeError` for a `renderOrder` that is no finite number —; an
   *   `Error` for a pass the kind cannot draw and for a placement whose `checkKind` refuses the
   *   kind; and what `new SpriteResources()` refuses of `textures` and `uniforms`, in the name of
   *   this class. A constructor that throws leaves nothing behind it built.
   */
  constructor(kind: SpriteKind<Api>, options?: FeatureSpritesMaterialParameters & {isMaterial?: never; isTexture?: never}) {
    // the kind and the form of the options before anything is built; null is refused, only
    // undefined counts as no options
    checkSpriteKind(kind, WHERE);
    if (options !== undefined && !isRecord(options as unknown)) {
      throw new TypeError(`${WHERE}: the options must be an object, got ${describeValue(options)}`);
    }

    super();

    // the options of this material stay out of setValues(): Material.setValues() warns about every
    // key whose current value is undefined
    const {name, textures, uniforms, placement, resources, pass, ...ownParameters} = options ?? {};
    // the parameters of the pass first, so that a parameter handed in wins; one handed in as
    // undefined counts as not handed in, as FeatureSprites counts it, and setValues() never sees it
    const materialParameters = {
      ...pass?.material,
      // a filter that only takes entries out leaves the type of the others as it is
      ...(Object.fromEntries(Object.entries(ownParameters).filter(([, value]) => value !== undefined)) as typeof ownParameters),
    };

    this.kind = kind;
    this.name = name ?? 'twopoint5d.FeatureSpritesMaterial';
    this.pass = pass;
    // a pass is checked and folded before anything is built, so that its refusal leaves nothing behind
    this.#features = pass == null ? kind.features : passFeatures(kind, pass, WHERE);
    this.#pipeline =
      pass == null ? kind.pipeline : buildSpritePipeline(this.#features, `${WHERE}: pass ${describeValue(pass.name)}`);
    this.#attributeNames = new Set([
      ...Object.keys(kind.description.attributes),
      ...Object.keys(kind.base.description.attributes),
    ]);

    if (resources != null && !(resources instanceof SpriteResources)) {
      throw new TypeError(`${WHERE}: resources must be a SpriteResources, got ${describeValue(resources)}`);
    }
    if (resources != null && (textures != null || uniforms != null)) {
      throw new TypeError(`${WHERE}: textures and uniforms belong to the resources handed in`);
    }
    if (resources?.isDisposed) {
      throw new TypeError(`${WHERE}: the resources handed in have been disposed`);
    }
    this.#ownsResources = resources == null;
    this.resources = resources ?? new SpriteResources(this.#features, {textures, uniforms}, WHERE);
    // what the constructor builds from here on is released again on every throw — an effect or the
    // frame memo whose first run throws stays alive in the group it is attached to, and resources
    // the constructor built itself are released with it; resources handed in stay the caller's
    try {
      for (const feature of this.#features) {
        if (!this.resources.declares(feature)) {
          throw new TypeError(`${WHERE}: the resources handed in lack what feature ${describeValue(feature.name)} declares`);
        }
      }

      this.#placement = createSignal<SpriteFeature>(this.#pipeline.placement!, {attach: this});
      if (placement != null) this.placement = placement;

      // the default alpha test drops the fully transparent texels of a color map; an alphaTest or
      // alphaTestNode of the caller takes its place, since three no longer looks at alphaTest once
      // an alphaTestNode is set
      if (materialParameters.alphaTest == null && materialParameters.alphaTestNode == null) {
        this.alphaTestNode = float(0.001);
      }
      this.setValues(materialParameters);

      // the frame is built once per graph generation and read by both effects below: a change of the
      // shape of a texture of the frame feature or of a frame stage rebuilds each of them once
      this.#frame = createMemo(
        () => {
          this.#samples.frame.length = 0;
          const feature = this.#pipeline.frame;
          let frame =
            feature != null && this.#isActive(feature) ? feature.frame!(this.#frameContext(feature, 'frame')) : defaultFrame();
          for (const stage of this.#pipeline.frameStage) {
            if (this.#isActive(stage)) frame = stage.frameStage!.transform(frame, this.#frameContext(stage, 'frame'));
          }
          return frame;
        },
        {attach: this},
      );

      this.#positionEffect = createEffect(
        () => {
          const frame = this.#frame();
          const placementFeature = this.#placement.get();
          this.#samples.position.length = 0;
          this.#uv.position = undefined;

          let position: Node<'vec3'> = attribute<'vec3'>('position');
          if (frame.trim != null) position = trimShift(position, attribute<'vec2'>('uv'), frame.trim);
          for (const feature of this.#pipeline.local) {
            if (this.#isActive(feature))
              position = feature.local!.transform(position, this.#shaderContext(feature, 'position', frame));
          }
          position = placementFeature.placement!(position, this.#shaderContext(placementFeature, 'position', frame));
          for (const feature of this.#pipeline.mesh) {
            if (this.#isActive(feature))
              position = feature.mesh!.transform(position, this.#shaderContext(feature, 'position', frame));
          }

          this.positionNode = position;
          this.needsUpdate = true;
        },
        {attach: this},
      );

      this.#colorEffect = createEffect(
        () => {
          const frame = this.#frame();
          this.#samples.color.length = 0;
          this.#uv.color = undefined;

          const source = this.#pipeline.colorSource;
          let color =
            source != null && this.#isActive(source)
              ? source.colorSource!(frame, this.#shaderContext(source, 'color', frame))
              : vec4(0.5, 0.5, 0.5, 1);
          // the color of the sprite itself, before the stages a pass recolors it with as a whole
          let ownColor: Node<'vec4'> | undefined;
          for (const feature of this.#pipeline.color) {
            if (ownColor === undefined && feature.color!.order >= ColorOrder.Pass) ownColor = color;
            if (this.#isActive(feature)) color = feature.color!.transform(color, this.#shaderContext(feature, 'color', frame));
          }

          const emissionSource = this.#pipeline.emissionSource;
          if (emissionSource != null && this.#isActive(emissionSource)) {
            ownColor ??= color;
            let emission = emissionSource.emissionSource!(frame, this.#emissionContext(emissionSource, frame, ownColor));
            for (const feature of this.#pipeline.emission) {
              if (this.#isActive(feature))
                emission = feature.emission!.transform(emission, this.#emissionContext(feature, frame, ownColor));
            }
            // written straight, with the coverage beside it: the blending of the material weighs it
            // by the coverage as it weighs the color, so a faded sprite glows as much as it is drawn
            this.#emission = vec4(emission, color.a);
          } else {
            this.#emission = null;
          }

          this.colorNode = color;
          this.needsUpdate = true;
        },
        {attach: this},
      );

      // three reads the value of a texture node at run time and binds a new texture on its own, so
      // this takes no needsUpdate. On a change of the shape the graphs above build new nodes from the
      // current texture as well; whichever runs first, both end with the new texture in every node
      this.#textureValueEffect = createEffect(
        () => {
          for (const textureName of this.resources.textureNames) {
            const value = this.resources.getTexture(textureName);
            if (value == null) continue;
            for (const scope of SCOPES) {
              for (const sample of this.#samples[scope]) {
                if (sample.name === textureName) sample.node.value = value;
              }
            }
          }
        },
        {attach: this},
      );
    } catch (error) {
      // the group goes first, the opposite of dispose(): an effect whose first run threw never
      // reached its field and is reachable only through the group, and it has to be gone before
      // the release below writes the texture signals it reads
      SignalGroup.delete(this);
      if (this.#ownsResources) this.resources.dispose();
      throw error;
    }
  }

  // a tracked read: the graphs rebuild when the shape of a texture of the feature changes
  #isActive(feature: SpriteFeature): boolean {
    for (const textureName of Object.keys(feature.textures ?? {})) {
      if (this.resources.shapeOf(textureName) === undefined) return false;
    }
    return true;
  }

  #frameContext(feature: SpriteFeature, scope: GraphScope): SpriteFrameContext {
    const where = `${WHERE}: feature ${describeValue(feature.name)}`;
    const ownTexture = (textureName: string) => {
      // an own key only: a name such as "toString" is no texture of the feature
      if (!Object.hasOwn(feature.textures ?? {}, textureName)) {
        throw new Error(`${where} reads the texture ${describeValue(textureName)}, which it does not declare`);
      }
    };
    return {
      attribute: <T extends string>(attributeName: string) => {
        if (!this.#attributeNames.has(attributeName)) {
          throw new Error(`${where} reads the attribute ${describeValue(attributeName)}, which the sprite kind does not hold`);
        }
        return attribute<T>(attributeName);
      },
      // the resources hold the union `SpriteUniformNode`; the context promises the `Node<T>` the feature names
      uniform: <T extends string>(uniformName: string) => this.resources.uniform(uniformName, where) as unknown as Node<T>,
      sample: (textureName, uv) => {
        ownTexture(textureName);
        // the feature is active, so its texture is set: the node starts with it, and the value
        // effect hands it every later texture of the same kind
        const node = texture(this.resources.peekTexture(textureName)!, uv);
        this.#samples[scope].push({name: textureName, node});
        return node;
      },
      // the size of a texture of another feature as well: a stage that reads it does not wait for it
      textureSize: (textureName) => {
        const declaring = this.#features.find(({textures}) => textures != null && Object.hasOwn(textures, textureName));
        if (declaring == null) {
          throw new Error(
            `${where} reads the size of the texture ${describeValue(textureName)}, which no feature of these sprites declares`,
          );
        }
        // a texture that needs its image counts as set once the image has measures, which the uniform
        // holds; and the uniform is (0, 0) for a texture of another feature that is unset — a tracked
        // read of its shape, so that setting it builds the graph anew
        if (declaring.textures![textureName]!.needsImage === true || this.resources.shapeOf(textureName) === undefined) {
          return this.resources.textureSize(textureName);
        }
        // the size of the texture the shader binds, read on the gpu: it follows an image that arrives
        // or changes after the texture was set, and a texture of the same kind through the value effect
        const node = texture(this.resources.peekTexture(textureName)!);
        this.#samples[scope].push({name: textureName, node});
        // a uvec2 that @types/three types as a plain Node, which no vec2() overload takes; vec2() converts it
        return vec2(textureSizeOf(node) as unknown as Node<'vec2'>);
      },
      colorSpace: (textureName) => {
        const declaring = this.#features.find(({textures}) => textures != null && Object.hasOwn(textures, textureName));
        if (declaring == null) {
          throw new Error(
            `${where} reads the color space of the texture ${describeValue(textureName)}, which no feature of these sprites declares`,
          );
        }
        // shapeOf() is the tracked read: the shape key carries the colour space, so a texture in another
        // one builds the graph anew, and it is undefined while the texture is unset or waits for its image
        return this.resources.shapeOf(textureName) === undefined
          ? undefined
          : this.resources.peekTexture(textureName)!.colorSpace;
      },
    };
  }

  #shaderContext(feature: SpriteFeature, scope: StageScope, frame: SpriteFrameNodes): SpriteShaderContext {
    return Object.defineProperty({...this.#frameContext(feature, scope), frame}, 'uv', {
      enumerable: true,
      get: () => this.#uvOf(scope, frame),
    }) as SpriteShaderContext;
  }

  // the uv getter of the shader context stays a getter: Object.assign() writes onto it without reading it
  #emissionContext(feature: SpriteFeature, frame: SpriteFrameNodes, color: Node<'vec4'>): SpriteEmissionContext {
    return Object.assign(this.#shaderContext(feature, 'color', frame), {color});
  }

  // the base uv after every active uv stage, built once per graph: a tracked read of the textures of
  // the uv stages, in the effect of the graph that reads it first
  #uvOf(scope: StageScope, frame: SpriteFrameNodes): Node<'vec2'> {
    let uv = this.#uv[scope];
    if (uv == null) {
      uv = attribute<'vec2'>('uv');
      for (const feature of this.#pipeline.uv) {
        if (this.#isActive(feature)) uv = feature.uv!.transform(uv, {...this.#frameContext(feature, scope), frame, uv});
      }
      this.#uv[scope] = uv;
    }
    return uv;
  }

  /**
   * Builds the material, with the emissive output of its emission source merged into the `mrtNode`
   * while the renderer has an MRT set, and with the `mrtNode` as the caller set it while it has none;
   * three.js builds a material once per MRT state, so it draws under an MRT and without one alike.
   * Leaves `mrtNode` as it found it.
   */
  override setup(builder: NodeBuilder): void {
    const emission = this.#emission;
    if (emission === null) {
      super.setup(builder);
      return;
    }
    const own = this.mrtNode;
    if (builder.renderer.getMRT() !== null) {
      // the opacity as three applies it to the alpha of the color, read at this build: an opacityNode
      // set after the graphs counts as well. @types/three types opacityNode as a Node of no type, which
      // float() does not take; three converts it with float() all the same
      const opacity = this.opacityNode !== null ? float(this.opacityNode as Node<'float'>) : materialOpacity;
      const emissive = mrt({emissive: vec4(emission.xyz, emission.w.mul(opacity))});
      this.mrtNode = own !== null ? own.merge(emissive) : emissive;
    }
    try {
      super.setup(builder);
    } finally {
      this.mrtNode = own;
    }
  }

  /**
   * The key three.js tells the programs of its materials apart by, with the emission graph in it:
   * three hashes only the `…Node` properties of a material, and the emission lives beside them, so a
   * change of the emission alone — an `EmissiveMap` that gets its map — builds the program anew.
   */
  override customProgramCacheKey(): string {
    const key = super.customProgramCacheKey();
    return this.#emission === null ? key : `${key}|${this.#emission.getCacheKey(true)}`;
  }

  /** The uniforms of the material, by declared name. Readable and writable after `dispose()`. */
  get uniforms(): Readonly<Record<string, SpriteUniformNode>> {
    return this.resources.uniforms;
  }

  /**
   * Writes a uniform; see {@link SpriteResources.setUniform}. Keeps working once disposed: the
   * uniforms outlive `dispose()`, and with resources handed in the write reaches the other materials
   * that read them.
   */
  setUniform(name: string, x: number, y?: number, z?: number, w?: number): void {
    this.resources.setUniform(name, x, y, z, w);
  }

  /**
   * The texture `name`; `undefined` while it is unset, and once a material that built its resources
   * has been disposed. One handed its resources keeps answering their texture.
   */
  getTexture(name: string): Texture | undefined {
    return this.resources.getTexture(name);
  }

  /**
   * Sets the texture `name`. It stays the caller's. A texture of the same kind — alike in
   * `colorSpace`, `type`, `format`, the way three binds it, the two filter tests, `compareFunction`
   * and the samples of its render target (see `textureShapeKey()`) — takes the place of the one set
   * without a rebuild. Another kind, or a change between none and one, rebuilds the graphs that
   * read it and sets `needsUpdate`; three takes program and pipeline out of its caches for a source
   * it has built before. Do not alternate such textures every frame.
   *
   * With the texture that is set already it does nothing; see {@link SpriteResources.setTexture}.
   * Once disposed, a material that built its resources does nothing here. One handed its resources
   * writes through to them still, and the other materials that read them take the texture.
   *
   * @throws a `TypeError` for a value that is no three.js Texture, `undefined` or `null`, as
   *   {@link SpriteResources.setTexture} does — after `dispose()` as well.
   */
  setTexture(name: string, value: Texture | undefined): void {
    this.resources.setTexture(name, value);
  }

  /**
   * Re-reads the texture `name` once a loader filled in its image, or its filters, `colorSpace`,
   * `type` or `format` changed; see {@link SpriteResources.touchTexture}. Once disposed, a material
   * that built its resources does nothing here; one handed its resources passes the call on to them
   * still.
   */
  touchTexture(name: string): void {
    this.resources.touchTexture(name);
  }

  /**
   * The placement the position graph is built with; starts with the one of the kind. Another one
   * takes its place only when it contributes a placement stage and nothing else — no attributes,
   * methods, uniforms or textures, which the sprites and this material were built without — the
   * kind holds every feature it requires, and its `checkKind`, if any, takes the kind with it in
   * place of the kind's placement; the placement of the kind always comes back. A change
   * rebuilds the position graph; three serves a source it has built before from its caches.
   * Keeps its last value once disposed, and a write there reaches nothing that renders.
   *
   * @throws a `TypeError` naming both features for a placement that cannot stand in, a `TypeError`
   *   for a feature that is malformed — see `defineFeature()` —, an `Error` naming it for one whose
   *   `checkKind` refuses the kind
   */
  get placement(): SpriteFeature {
    return this.#placement.value;
  }

  set placement(feature: SpriteFeature) {
    checkFeature(feature, WHERE);
    checkPlacementStandIn(this.kind, this.#pipeline.placement!, this.#placement.value, feature, WHERE);
    this.#placement.set(feature);
  }

  /**
   * Tears down the effects and signals of the material and releases the resources it built. A
   * texture handed in stays the caller's, and so do resources handed in. `positionNode` and
   * `colorNode` keep their last node. A second call does nothing.
   */
  override dispose(): void {
    if (this.#disposed) return;
    this.#disposed = true;

    // the effects and the frame memo go first: the release of the resources below writes to the
    // texture signals, which would build nodes for a material on its way out
    this.#positionEffect.destroy();
    this.#colorEffect.destroy();
    this.#textureValueEffect.destroy();
    destroySignal(this.#frame);

    if (this.#ownsResources) this.resources.dispose();

    SignalGroup.delete(this);
    super.dispose();
  }
}
