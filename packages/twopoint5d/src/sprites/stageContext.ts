import {attribute, texture, textureSize as textureSizeOf, vec2} from 'three/tsl';
import type {Node} from 'three/webgpu';
import {describeValue} from '../utils/describeValue.js';
import type {SpriteResources} from './FeatureSprites/SpriteResources.js';
import type {SpriteFeature, SpriteFrameContext, SpriteFrameNodes, SpriteShaderContext} from './SpriteFeature.js';

type TextureNode = ReturnType<typeof texture>;

/** A texture node a graph keeps under the name of its texture, so the value effect can hand it a new texture. */
export interface KeptSample {
  readonly name: string;
  readonly node: TextureNode;
}

/**
 * Whether every texture `feature` declares is set — with `needsImage`, has an image —, so that its
 * stages take part in a graph. A tracked read: a graph built in an effect rebuilds when the shape of
 * such a texture changes.
 */
export function isStageActive(resources: SpriteResources, feature: SpriteFeature): boolean {
  for (const textureName of Object.keys(feature.textures ?? {})) {
    if (resources.shapeOf(textureName) === undefined) return false;
  }
  return true;
}

/**
 * Hands every kept sample the texture now set under its name — the body of the value effect of a
 * material. Three reads the value of a texture node at run time and binds a new texture on its own, so
 * a texture of the same kind takes no rebuild; on a change of the shape the graphs build new nodes from
 * the current texture as well, and whichever runs first, both end with the new texture in every node.
 */
export function handTexturesToSamples(
  resources: SpriteResources,
  samples: Readonly<Record<string, readonly KeptSample[]>>,
): void {
  for (const textureName of resources.textureNames) {
    const value = resources.getTexture(textureName);
    if (value == null) continue;
    for (const kept of Object.values(samples)) {
      for (const sample of kept) {
        if (sample.name === textureName) sample.node.value = value;
      }
    }
  }
}

/**
 * Marks the context of a stage on a model, whose `frame` and `uv` refuse to be read: a stage written for
 * both forms asks {@link spriteFrameOf} instead. @internal
 */
export const ON_A_MODEL = Symbol('onAModel');

/** The frame of the sprite a stage draws, `undefined` on a model, where reading `ctx.frame` throws. @internal */
export const spriteFrameOf = (ctx: SpriteShaderContext): SpriteFrameNodes | undefined =>
  (ctx as SpriteShaderContext & {readonly [ON_A_MODEL]?: true})[ON_A_MODEL] ? undefined : ctx.frame;

/** What a material hands the context of a stage: the kind it draws, its resources and where texture nodes are kept. */
export interface StageContextHost {
  /** The subject of the messages, e.g. `'FeatureSpritesMaterial'`. */
  readonly where: string;
  /** The kind as the messages name it: `'sprite kind'`, `'mesh kind'`. */
  readonly kindNoun: string;
  /** What the features belong to, as the messages name it: `'these sprites'`, `'these meshes'`. */
  readonly holders: string;
  readonly features: readonly SpriteFeature[];
  readonly resources: SpriteResources;
  /** The geometry name a stage's attribute name resolves to, or `undefined` for a name the kind does not hold. */
  resolveAttribute(name: string): string | undefined;
  /** Keeps a texture node so the value effect can hand it a new texture of the same kind. */
  keepSample(name: string, node: TextureNode): void;
}

/**
 * The context a stage of `feature` reads through: `attribute`, `uniform`, `sample`, `textureSize` and
 * `colorSpace`. Each refuses what the feature or the kind does not hold, in the words of `host.where`.
 */
export function frameContextFor(host: StageContextHost, feature: SpriteFeature): SpriteFrameContext {
  const where = `${host.where}: feature ${describeValue(feature.name)}`;
  const ownTexture = (textureName: string) => {
    // an own key only: a name such as "toString" is no texture of the feature
    if (!Object.hasOwn(feature.textures ?? {}, textureName)) {
      throw new Error(`${where} reads the texture ${describeValue(textureName)}, which it does not declare`);
    }
  };
  return {
    attribute: <T extends string>(attributeName: string) => {
      const resolved = host.resolveAttribute(attributeName);
      if (resolved === undefined) {
        throw new Error(`${where} reads the attribute ${describeValue(attributeName)}, which the ${host.kindNoun} does not hold`);
      }
      return attribute<T>(resolved);
    },
    // the resources hold the union `SpriteUniformNode`; the context promises the `Node<T>` the feature names
    uniform: <T extends string>(uniformName: string) =>
      host.resources.uniform(uniformName, where, host.holders) as unknown as Node<T>,
    sample: (textureName, uv) => {
      ownTexture(textureName);
      // the feature is active, so its texture is set: the node starts with it, and the value
      // effect hands it every later texture of the same kind
      const node = texture(host.resources.peekTexture(textureName)!, uv);
      host.keepSample(textureName, node);
      return node;
    },
    // the size of a texture of another feature as well: a stage that reads it does not wait for it
    textureSize: (textureName) => {
      const declaring = host.features.find(({textures}) => textures != null && Object.hasOwn(textures, textureName));
      if (declaring == null) {
        throw new Error(
          `${where} reads the size of the texture ${describeValue(textureName)}, which no feature of ${host.holders} declares`,
        );
      }
      // a texture that needs its image counts as set once the image has measures, which the uniform
      // holds; and the uniform is (0, 0) for a texture of another feature that is unset — a tracked
      // read of its shape, so that setting it builds the graph anew
      if (declaring.textures![textureName]!.needsImage === true || host.resources.shapeOf(textureName) === undefined) {
        return host.resources.textureSize(textureName);
      }
      // the size of the texture the shader binds, read on the gpu: it follows an image that arrives
      // or changes after the texture was set, and a texture of the same kind through the value effect
      const node = texture(host.resources.peekTexture(textureName)!);
      host.keepSample(textureName, node);
      // a uvec2 that @types/three types as a plain Node, which no vec2() overload takes; vec2() converts it
      return vec2(textureSizeOf(node) as unknown as Node<'vec2'>);
    },
    colorSpace: (textureName) => {
      const declaring = host.features.find(({textures}) => textures != null && Object.hasOwn(textures, textureName));
      if (declaring == null) {
        throw new Error(
          `${where} reads the color space of the texture ${describeValue(textureName)}, which no feature of ${host.holders} declares`,
        );
      }
      // shapeOf() is the tracked read: the shape key carries the colour space, so a texture in another
      // one builds the graph anew, and it is undefined while the texture is unset or waits for its image
      return host.resources.shapeOf(textureName) === undefined ? undefined : host.resources.peekTexture(textureName)!.colorSpace;
    },
  };
}
