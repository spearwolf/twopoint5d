import {createEffect, type Effect, SignalGroup} from '@spearwolf/signalize';
import {attribute, Fn, normalLocal, positionLocal, property, tangentLocal} from 'three/tsl';
import type {Material, Node, NodeBuilder, NodeMaterial} from 'three/webgpu';
import type {SpriteResources} from '../sprites/FeatureSprites/SpriteResources.js';
import type {SpriteFeature, SpriteShaderContext} from '../sprites/SpriteFeature.js';
import {frameContextFor, handTexturesToSamples, isStageActive, type KeptSample, ON_A_MODEL} from '../sprites/stageContext.js';
import {describeValue} from '../utils/describeValue.js';
import {expectDefined} from '../utils/expectDefined.js';
import {checkMeshKind, type MeshKind} from './defineMeshKind.js';
import {placeModelVertex, turnModelNormal} from './meshPlacement.js';
import {toNodeMaterial} from './toNodeMaterial.js';

type Scope = 'position' | 'color';

/** A node material {@link deriveMeshMaterial} made. @internal */
export type FeatureMeshMaterial = NodeMaterial & {readonly isFeatureMeshMaterial: true};

const WHERE = 'FeatureMeshes';

// the default alpha test of the sprites, here after the colour stages, so that a faded model draws nothing
const ALPHA_CUT = 0.001;

// the nodes of a source the derived material would draw wrong without a word, with the reason: three
// takes vertexNode in place of the placed vertex, outputNode in place of what setupOutput() answers, and a
// fragmentNode in place of the lit colour — an OutputStructNode of one even reaches the colour graph as a struct
const OWN_NODES: readonly (readonly [property: 'positionNode' | 'vertexNode' | 'outputNode' | 'fragmentNode', reason: string])[] =
  [
    ['positionNode', 'which the placement of the instances would overwrite'],
    ['vertexNode', 'which would bypass the placement of the instances'],
    ['outputNode', 'which would replace the colour the colour stages leave'],
    ['fragmentNode', 'which would replace the lit colour the colour stages run on'],
  ];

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
 * (see `toNodeMaterial()`): `positionNode` the mesh stages over the built-in placement of
 * `positionLocal`; the colour stages on the lit colour, before fog and premultiplied alpha, fragments
 * of an alpha of 0.001 or less discarded; the normal — and a tangent — turned by the yaw of the
 * placement. A feature whose textures are not all set drops out of the graphs until they are, as on
 * `FeatureSpritesMaterial`. `resources` and `resolveAttribute` — the geometry name of an attribute of
 * the kind — are the caller's; {@link disposeMeshMaterial} tears it down. The hooks of the normal and
 * of the colour are properties of the material itself, which `clone()` does not copy: a clone keeps the
 * placed vertex and drops the turned normal and the colour stages, so the caller never clones one.
 * @internal
 *
 * @throws a `TypeError` for a kind that did not come from `defineMeshKind()`, for a source that sets
 *   its own `positionNode`, `vertexNode`, `outputNode` or `fragmentNode` and for a source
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
  // read off the source before the copy: a converted material copies these keys as well
  for (const [property, reason] of OWN_NODES) {
    if ((source as Partial<NodeMaterial>)[property] != null) {
      throw new TypeError(
        `${WHERE}: the material sets its own ${property}, ${reason} — write it as a mesh or colour stage of a feature`,
      );
    }
  }
  const material = toNodeMaterial(source, WHERE);
  Object.defineProperty(material, 'isFeatureMeshMaterial', {value: true, enumerable: true});

  const {features, pipeline} = kind;
  const samples: Record<Scope, KeptSample[]> = {position: [], color: []};
  // the lit colour as setupOutput() is handed it, a variable the colour graph is built over before
  // there is a colour to read
  const litColor = property('vec4', 'featureMeshLitColor') as unknown as Node<'vec4'>;
  // the colour stages over litColor, with the discard; built by the colour effect
  let colorNode: Node<'vec4'> | undefined;

  // an attribute of the built-in placement: the kind lists its feature, so the caller resolves it
  const placementAttribute = <T extends string>(name: string): Node<T> =>
    attribute<T>(expectDefined(resolveAttribute(name), `the geometry name of the attribute ${describeValue(name)}`));

  const refuse = (feature: SpriteFeature, what: string) => () => {
    throw new Error(
      `${WHERE}: feature ${describeValue(feature.name)} reads the ${what} of a sprite, which a model does not have — read neither ctx.frame nor ctx.uv in a stage meant for models; destructuring them counts as a read`,
    );
  };

  const stageContext = (feature: SpriteFeature, scope: Scope): SpriteShaderContext =>
    Object.defineProperties(
      frameContextFor(
        {
          where: WHERE,
          kindNoun: 'mesh kind',
          holders: 'these meshes',
          features,
          resources,
          resolveAttribute,
          keepSample: (name, node) => samples[scope].push({name, node}),
        },
        feature,
      ),
      {
        frame: {enumerable: true, get: refuse(feature, 'frame')},
        uv: {enumerable: true, get: refuse(feature, 'uv')},
        [ON_A_MODEL]: {value: true},
      },
    ) as SpriteShaderContext;

  if (features.some(({name}) => name === 'yaw')) {
    // where three's own instancing turns them: in the vertex stack of setupPosition(), after a
    // displacement map has moved the vertex along the normal of the model
    const setupPosition = material.setupPosition;
    material.setupPosition = (builder: NodeBuilder): Node => {
      const position = setupPosition.call(material, builder);
      // null for a build without an object, a compute; a material is built for one
      const geometry = builder.geometry!;
      if (geometry.hasAttribute('normal')) normalLocal.assign(turnModelNormal(normalLocal, features, placementAttribute));
      if (geometry.hasAttribute('tangent')) tangentLocal.assign(turnModelNormal(tangentLocal, features, placementAttribute));
      return position;
    };
  }

  // the lit colour is three's to make: the stages take it where setupOutput() is handed it, ahead of
  // fog and premultiplied alpha. The colour graph lives beside the …Node properties three hashes into the
  // key of a program, so the key carries it as well
  const {setupOutput, customProgramCacheKey} = material;
  material.setupOutput = (builder: NodeBuilder, outputNode: Node): Node => {
    litColor.assign(outputNode);
    return setupOutput.call(material, builder, expectDefined(colorNode, 'the colour graph'));
  };
  material.customProgramCacheKey = (): string =>
    `${customProgramCacheKey.call(material)}|${expectDefined(colorNode, 'the colour graph').getCacheKey(true)}`;

  // an effect whose first run throws stays alive in the group it is attached to, so a throw releases the group
  try {
    const positionEffect = createEffect(
      () => {
        samples.position.length = 0;
        let position = placeModelVertex(positionLocal, features, placementAttribute);
        for (const feature of pipeline.mesh) {
          if (isStageActive(resources, feature)) position = feature.mesh!.transform(position, stageContext(feature, 'position'));
        }
        material.positionNode = position;
        material.needsUpdate = true;
      },
      {attach: material},
    );

    const colorEffect = createEffect(
      () => {
        samples.color.length = 0;
        let color = litColor;
        for (const feature of pipeline.color) {
          if (isStageActive(resources, feature)) color = feature.color!.transform(color, stageContext(feature, 'color'));
        }
        colorNode = discardClear(color) as unknown as Node<'vec4'>;
        material.needsUpdate = true;
      },
      {attach: material},
    );

    const textureValueEffect = createEffect(() => handTexturesToSamples(resources, samples), {attach: material});

    effectsOf.set(material, [positionEffect, colorEffect, textureValueEffect]);
  } catch (error) {
    SignalGroup.delete(material);
    throw error;
  }

  return material as FeatureMeshMaterial;
}

/**
 * Tears down the effects of a material {@link deriveMeshMaterial} made, then disposes it; the source
 * and the resources stay the caller's. `positionNode` and the colour graph keep their last node. A
 * second call does nothing. @internal
 */
export function disposeMeshMaterial(material: NodeMaterial): void {
  const effects = effectsOf.get(material);
  if (effects === undefined) return;
  effectsOf.delete(material);
  for (const effect of effects) effect.destroy();
  SignalGroup.delete(material);
  material.dispose();
}
