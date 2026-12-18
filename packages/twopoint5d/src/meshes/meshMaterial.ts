import {createEffect, type Effect, SignalGroup} from '@spearwolf/signalize';
import {attribute, Fn, normalLocal, output, positionLocal, tangentLocal, type texture} from 'three/tsl';
import type {Material, Node, NodeBuilder, NodeMaterial} from 'three/webgpu';
import type {SpriteResources} from '../sprites/FeatureSprites/SpriteResources.js';
import type {SpriteFeature, SpriteShaderContext} from '../sprites/SpriteFeature.js';
import {frameContextFor} from '../sprites/stageContext.js';
import {describeValue} from '../utils/describeValue.js';
import {expectDefined} from '../utils/expectDefined.js';
import {checkMeshKind, type MeshKind} from './defineMeshKind.js';
import {placeModelVertex, turnModelNormal} from './meshPlacement.js';
import {toNodeMaterial} from './toNodeMaterial.js';

type TextureNode = ReturnType<typeof texture>;
type Scope = 'position' | 'color';
const SCOPES: readonly Scope[] = ['position', 'color'];

/** A node material {@link deriveMeshMaterial} made. @internal */
export type FeatureMeshMaterial = NodeMaterial & {readonly isFeatureMeshMaterial: true};

const WHERE = 'FeatureMeshes';

// the default alpha test of the sprites, here after the colour stages, so that a faded model draws nothing
const ALPHA_CUT = 0.001;

// the effects of every derived material that is not disposed, in the order they are torn down
const effectsOf = new WeakMap<NodeMaterial, readonly Effect[]>();

// a discard is a statement, so it needs the stack of a function to land in; the colour goes in as an
// argument, which keeps the graph below the call reachable from it
const discardClear = /*@__PURE__*/ Fn(([color]: [Node<'vec4'>]) => {
  color.a.lessThanEqual(ALPHA_CUT).discard();
  return color;
});

/**
 * The node material a part of a mesh kind is drawn with, derived from `source`, which stays as it is
 * (see `toNodeMaterial()`): `positionNode` the mesh stages over the built-in placement of the source's
 * `positionNode`, or of `positionLocal`; `outputNode` the colour stages over the source's `outputNode`,
 * or the lit `output`, fragments of an alpha of 0.001 or less discarded; the normal — and a tangent —
 * turned by the yaw of the placement. A feature whose textures are not all set drops out of the graphs
 * until they are, as on `FeatureSpritesMaterial`. `resources` and `resolveAttribute` — the geometry
 * name of an attribute of the kind — are the caller's; {@link disposeMeshMaterial} tears it down.
 * @internal
 *
 * @throws a `TypeError` for a kind that did not come from `defineMeshKind()` and for a source
 *   `toNodeMaterial()` refuses, an `Error` naming the feature for a stage that reads `ctx.frame` or
 *   `ctx.uv`, which a model does not have, and what the context of a stage refuses. A derive that
 *   throws leaves no effect behind.
 */
export function deriveMeshMaterial(
  kind: MeshKind,
  source: Material,
  resources: SpriteResources,
  resolveAttribute: (name: string) => string | undefined,
): FeatureMeshMaterial {
  checkMeshKind(kind, WHERE);
  const material = toNodeMaterial(source, WHERE);
  Object.defineProperty(material, 'isFeatureMeshMaterial', {value: true, enumerable: true});

  const {features, pipeline} = kind;
  const samples: Record<Scope, {name: string; node: TextureNode}[]> = {position: [], color: []};
  // a node of the caller's own is what the features build on
  const basePosition = (material.positionNode as Node<'vec3'> | null) ?? positionLocal;
  const baseOutput = (material.outputNode as Node<'vec4'> | null) ?? output;

  // an attribute of the built-in placement: the kind lists its feature, so the caller resolves it
  const placementAttribute = <T extends string>(name: string): Node<T> =>
    attribute<T>(expectDefined(resolveAttribute(name), `the geometry name of the attribute ${describeValue(name)}`));

  // a tracked read: the graphs rebuild when the shape of a texture of the feature changes
  const isActive = (feature: SpriteFeature): boolean => {
    for (const textureName of Object.keys(feature.textures ?? {})) {
      if (resources.shapeOf(textureName) === undefined) return false;
    }
    return true;
  };

  const refuse = (feature: SpriteFeature, what: string) => () => {
    throw new Error(
      `${WHERE}: feature ${describeValue(feature.name)} reads the ${what} of a sprite, which a model does not have`,
    );
  };

  const stageContext = (feature: SpriteFeature, scope: Scope): SpriteShaderContext =>
    Object.defineProperties(
      frameContextFor(
        {where: WHERE, features, resources, resolveAttribute, keepSample: (name, node) => samples[scope].push({name, node})},
        feature,
      ),
      {frame: {enumerable: true, get: refuse(feature, 'frame')}, uv: {enumerable: true, get: refuse(feature, 'uv')}},
    ) as SpriteShaderContext;

  if (features.some(({name}) => name === 'yaw')) {
    // where three's own instancing turns them: in the vertex stack of setupPosition(), after a
    // displacement map has moved the vertex along the normal of the model
    const setupPosition = material.setupPosition;
    material.setupPosition = (builder: NodeBuilder): Node => {
      const position = setupPosition.call(material, builder);
      const {geometry} = builder;
      if (geometry.hasAttribute('normal')) normalLocal.assign(turnModelNormal(normalLocal, features, placementAttribute));
      if (geometry.hasAttribute('tangent')) tangentLocal.assign(turnModelNormal(tangentLocal, features, placementAttribute));
      return position;
    };
  }

  // an effect whose first run throws stays alive in the group it is attached to, so a throw releases the group
  try {
    const positionEffect = createEffect(
      () => {
        samples.position.length = 0;
        let position = placeModelVertex(basePosition, features, placementAttribute);
        for (const feature of pipeline.mesh) {
          if (isActive(feature)) position = feature.mesh!.transform(position, stageContext(feature, 'position'));
        }
        material.positionNode = position;
        material.needsUpdate = true;
      },
      {attach: material},
    );

    const colorEffect = createEffect(
      () => {
        samples.color.length = 0;
        let color = baseOutput;
        for (const feature of pipeline.color) {
          if (isActive(feature)) color = feature.color!.transform(color, stageContext(feature, 'color'));
        }
        material.outputNode = discardClear(color) as unknown as Node<'vec4'>;
        material.needsUpdate = true;
      },
      {attach: material},
    );

    // three reads the value of a texture node at run time, so a texture of the same kind takes no
    // rebuild; a change of the shape rebuilds the graphs above from the current texture as well
    const textureValueEffect = createEffect(
      () => {
        for (const textureName of resources.textureNames) {
          const value = resources.getTexture(textureName);
          if (value == null) continue;
          for (const scope of SCOPES) {
            for (const sample of samples[scope]) {
              if (sample.name === textureName) sample.node.value = value;
            }
          }
        }
      },
      {attach: material},
    );

    effectsOf.set(material, [positionEffect, colorEffect, textureValueEffect]);
  } catch (error) {
    SignalGroup.delete(material);
    throw error;
  }

  return material as FeatureMeshMaterial;
}

/**
 * Tears down the effects of a material {@link deriveMeshMaterial} made, then disposes it; the source
 * and the resources stay the caller's. `positionNode` and `outputNode` keep their last node. A second
 * call does nothing. @internal
 */
export function disposeMeshMaterial(material: NodeMaterial): void {
  const effects = effectsOf.get(material);
  if (effects === undefined) return;
  effectsOf.delete(material);
  for (const effect of effects) effect.destroy();
  SignalGroup.delete(material);
  material.dispose();
}
