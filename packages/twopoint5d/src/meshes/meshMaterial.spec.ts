import {getEffectsCount} from '@spearwolf/signalize';
import {float, mul, normalLocal, output, setCurrentStack, stack, tangentLocal, vec3, vec4} from 'three/tsl';
import {
  BufferGeometry,
  Float32BufferAttribute,
  Mesh,
  MeshStandardNodeMaterial,
  type Node,
  type NodeBuilder,
  type NodeMaterial,
  Texture,
} from 'three/webgpu';
import {describe, expect, test} from 'vitest';

import {attributeNamesOf, evaluateNode, nodesOf, operatorOf, samplesTexture} from '../testing/spriteGraph.js';
import {SpriteResources} from '../sprites/FeatureSprites/SpriteResources.js';
import {InstancePosition} from '../sprites/features/InstancePosition.js';
import {InstanceScale} from '../sprites/features/InstanceScale.js';
import {Tint} from '../sprites/features/Tint.js';
import {Visible} from '../sprites/features/Visible.js';
import {Yaw} from '../sprites/features/Yaw.js';
import {ColorOrder, defineFeature, MeshOrder, type SpriteFeature} from '../sprites/SpriteFeature.js';
import {defineMeshKind, type MeshKind} from './defineMeshKind.js';
import {deriveMeshMaterial, disposeMeshMaterial} from './meshMaterial.js';
import {placeModelVertex, turnModelNormal} from './meshPlacement.js';

const identity = (name: string): string => name;

const derive = (
  kind: MeshKind,
  source = new MeshStandardNodeMaterial(),
  resolve: (name: string) => string | undefined = identity,
) => {
  const resources = new SpriteResources(kind.features);
  return {source, resources, material: deriveMeshMaterial(kind, source, resources, resolve)};
};

const probeMesh = (read: 'frame' | 'uv') =>
  defineFeature({
    name: 'probe',
    mesh: {
      order: MeshOrder.Offset,
      transform: (position, ctx) => {
        void ctx[read];
        return position;
      },
    },
  });

// the colour graph as three meets it: setupOutput() handed the lit colour, with the stack of the
// fragment open and the fog of the scene, if any, on the builder
const setupOutputOf = (material: NodeMaterial, fogNode: Node | null = null) => {
  const lit = vec4(0.25, 0.5, 0.75, 1) as unknown as Node;
  const fragmentStack = stack();
  setCurrentStack(fragmentStack);
  try {
    const result = material.setupOutput({fogNode} as unknown as NodeBuilder, lit);
    // @types/three leaves out the two nodes of an AssignNode
    return {lit, result, statements: fragmentStack.nodes as unknown as {targetNode?: Node; sourceNode?: Node}[]};
  } finally {
    setCurrentStack(null);
  }
};

// the call of the discard function setupOutput() hands on, and the colour graph that goes into it
const colorCallOf = (material: NodeMaterial) => {
  const call = setupOutputOf(material).result as unknown as {
    shaderNode: {jsFunc(inputs: unknown): Node};
    rawInputs: Node[];
  };
  return {call, color: call.rawInputs[0]!};
};

// constants for the attributes of the placement, so the graph evaluates on the cpu
const constants =
  (values: Readonly<Record<string, number | readonly number[]>>) =>
  <T extends string>(name: string): Node<T> => {
    const value = values[name]!;
    return (typeof value === 'number' ? float(value) : vec3(...(value as [number, number, number]))) as never;
  };

describe('deriveMeshMaterial()', () => {
  const kind = defineMeshKind({features: [InstancePosition, Yaw, InstanceScale, Visible, Tint]});

  test('leaves the source material untouched', () => {
    const source = new MeshStandardNodeMaterial();
    const {positionNode, outputNode, version} = source;
    const {material} = derive(kind, source);

    expect(material).not.toBe(source);
    expect(source.positionNode).toBe(positionNode);
    expect(source.outputNode).toBe(outputNode);
    expect(source.version).toBe(version);
    disposeMeshMaterial(material);
  });

  test('builds a positionNode and a colour graph', () => {
    const {material} = derive(kind);

    expect(material.isFeatureMeshMaterial).toBe(true);
    expect(material).toBeInstanceOf(MeshStandardNodeMaterial);
    expect(attributeNamesOf(material.positionNode!)).toEqual(
      expect.arrayContaining(['instancePosition', 'yaw', 'scale', 'visible']),
    );
    expect(attributeNamesOf(colorCallOf(material).color)).toContain('color');
    disposeMeshMaterial(material);
  });

  const readFix = ' — read neither ctx.frame nor ctx.uv in a stage meant for models; destructuring them counts as a read';

  test('throws for a stage that reads the frame', () => {
    const probeKind = defineMeshKind({features: [InstancePosition, probeMesh('frame')]});
    expect(() => derive(probeKind)).toThrow(
      new Error(`FeatureMeshes: feature "probe" reads the frame of a sprite, which a model does not have${readFix}`),
    );
  });

  test('throws for a stage that reads the uv', () => {
    const probeKind = defineMeshKind({features: [InstancePosition, probeMesh('uv')]});
    expect(() => derive(probeKind)).toThrow(
      new Error(`FeatureMeshes: feature "probe" reads the uv of a sprite, which a model does not have${readFix}`),
    );
  });

  test('throws for a stage that destructures the frame out of its context', () => {
    const probe = defineFeature({
      name: 'probe',
      mesh: {
        order: MeshOrder.Offset,
        transform: (position, {attribute, frame}) => (frame == null ? position : attribute<'vec3'>('instancePosition')),
      },
    });
    expect(() => derive(defineMeshKind({features: [InstancePosition, probe]}))).toThrow(/reads the frame of a sprite/);
  });

  test('names the mesh kind and its meshes where a stage reads what the kind does not hold', () => {
    const reading = (read: 'attribute' | 'uniform') =>
      defineFeature({
        name: 'probe',
        color: {
          order: ColorOrder.Tint,
          transform: (color, ctx) =>
            mul(color, read === 'attribute' ? ctx.attribute<'vec4'>('nope') : ctx.uniform<'vec4'>('nope')),
        },
      });
    // the caller resolves the attributes of the kind alone
    const holding = (name: string) => (name === 'nope' ? undefined : name);
    expect(() => derive(defineMeshKind({features: [InstancePosition, reading('attribute')]}), undefined, holding)).toThrow(
      new Error('FeatureMeshes: feature "probe" reads the attribute "nope", which the mesh kind does not hold'),
    );
    expect(() => derive(defineMeshKind({features: [InstancePosition, reading('uniform')]}))).toThrow(
      new Error('FeatureMeshes: feature "probe" reads the uniform "nope", which no feature of these meshes declares'),
    );
  });

  const ownNodes: [property: 'positionNode' | 'vertexNode' | 'outputNode' | 'fragmentNode', reason: string][] = [
    ['positionNode', 'which the placement of the instances would overwrite'],
    ['vertexNode', 'which would bypass the placement of the instances'],
    ['outputNode', 'which would replace the colour the colour stages leave'],
    ['fragmentNode', 'which would replace the lit colour the colour stages run on'],
  ];
  test.each(ownNodes)('refuses a source that sets its own %s, naming the fix', (property, reason) => {
    const source = new MeshStandardNodeMaterial();
    source[property] = vec4(1, 0, 0, 1) as never;
    const before = getEffectsCount();

    expect(() => derive(kind, source)).toThrow(
      new TypeError(
        `FeatureMeshes: the material sets its own ${property}, ${reason} — write it as a mesh or colour stage of a feature`,
      ),
    );
    expect(getEffectsCount()).toBe(before);
  });

  test('a derive that throws leaves no effect behind', () => {
    const before = getEffectsCount();
    const probeKind = defineMeshKind({features: [InstancePosition, probeMesh('frame')]});
    expect(() => derive(probeKind)).toThrow();
    expect(getEffectsCount()).toBe(before);
  });

  test('reads a uniform of a feature through the shared resources', () => {
    const gain = defineFeature({
      name: 'gain',
      uniforms: {gain: 2},
      color: {order: ColorOrder.Tint, transform: (color, {uniform}) => mul(color, uniform<'float'>('gain'))},
    });
    const gainKind = defineMeshKind({features: [InstancePosition, gain]});
    const {resources, material} = derive(gainKind);

    expect(nodesOf(colorCallOf(material).color).has(resources.uniforms['gain'] as unknown as Node)).toBe(true);
    disposeMeshMaterial(material);
  });

  test('reads an instance attribute under its resolved geometry name', () => {
    const probe = defineFeature({
      name: 'probe',
      color: {order: ColorOrder.Tint, transform: (color, {attribute}) => mul(color, attribute<'vec4'>('color'))},
    });
    const probeKind = defineMeshKind({features: [InstancePosition, probe]});
    const {material} = derive(probeKind, undefined, (name) => (name === 'color' ? 'instance_color' : name));

    const {color} = colorCallOf(material);
    expect(attributeNamesOf(color)).toContain('instance_color');
    expect(attributeNamesOf(color)).not.toContain('color');
    disposeMeshMaterial(material);
  });

  test('skips a stage while its texture is unset and builds it in once the texture is set', () => {
    const mapped = defineFeature({
      name: 'mapped',
      textures: {probeMap: {}},
      color: {order: ColorOrder.Tint, transform: (color, {sample}) => mul(color, sample('probeMap', vec3(0, 0, 0).xy))},
    });
    const mappedKind = defineMeshKind({features: [InstancePosition, mapped]});
    const {resources, material} = derive(mappedKind);
    const texture = new Texture();
    const keyWithout = material.customProgramCacheKey();
    expect(samplesTexture(colorCallOf(material).color, texture)).toBe(false);

    resources.setTexture('probeMap', texture);
    const {color} = colorCallOf(material);
    expect(samplesTexture(color, texture)).toBe(true);
    // a new program: three tells programs apart by this key
    expect(material.customProgramCacheKey()).not.toBe(keyWithout);

    // a texture of the same kind takes its place in the node without a rebuild
    const next = new Texture();
    resources.setTexture('probeMap', next);
    expect(colorCallOf(material).color).toBe(color);
    expect(samplesTexture(color, next)).toBe(true);
    disposeMeshMaterial(material);
  });

  test('disposeMeshMaterial() tears down its effects and leaves the source and the resources alive', () => {
    const before = getEffectsCount();
    const source = new MeshStandardNodeMaterial();
    const disposed: string[] = [];
    source.addEventListener('dispose', () => disposed.push('source'));
    const {resources, material} = derive(kind, source);
    material.addEventListener('dispose', () => disposed.push('material'));
    expect(getEffectsCount()).toBeGreaterThan(before);

    disposeMeshMaterial(material);
    disposeMeshMaterial(material);
    expect(getEffectsCount()).toBe(before);
    expect(disposed).toEqual(['material']);
    expect(resources.isDisposed).toBe(false);
  });

  test('discards the fragments the colour stages leave at an alpha of 0.001 or less', () => {
    const {material} = derive(kind);
    // the call of a TSL function, whose body three runs at the build with the stack of the fragment open
    const {call} = colorCallOf(material);
    const fragmentStack = stack();
    setCurrentStack(fragmentStack);
    let result: Node;
    try {
      result = call.shaderNode.jsFunc(call.rawInputs);
    } finally {
      setCurrentStack(null);
    }
    const discard = (fragmentStack.nodes as unknown as {condNode?: Node; ifNode?: {snippet: string}}[]).find(
      ({ifNode}) => ifNode?.snippet === 'discard',
    );
    expect(discard).toBeDefined();
    const test = operatorOf(discard!.condNode);
    expect(test.op).toBe('<=');
    expect(evaluateNode(test.bNode)).toBe(0.001);
    // the colour after the stages goes on unchanged
    expect(result).toBe(call.rawInputs[0]);
    expect(attributeNamesOf(result)).toContain('color');
    disposeMeshMaterial(material);
  });

  test('runs the colour stages on the lit colour, before fog', () => {
    const {material} = derive(kind);
    expect(Object.hasOwn(material, 'setupOutput')).toBe(true);
    const fog = vec4(0.5, 0.5, 0.5, 1) as unknown as Node;
    const {lit, result, statements} = setupOutputOf(material, fog);

    // the lit colour lands in the variable the colour graph reads
    const litAssign = statements.find(({sourceNode}) => sourceNode === lit);
    expect(litAssign).toBeDefined();
    // three's fog takes the colour graph: it is assigned to output, and the fog is what goes on
    const fogged = statements.find(({targetNode}) => targetNode === output);
    expect(fogged).toBeDefined();
    const {color} = colorCallOf(material);
    expect((fogged!.sourceNode as unknown as {rawInputs: Node[]}).rawInputs[0]).toBe(color);
    expect(nodesOf(color).has(litAssign!.targetNode!)).toBe(true);
    expect(attributeNamesOf(color)).toContain('color');
    expect(nodesOf(result).has(fog)).toBe(true);
    disposeMeshMaterial(material);
  });

  test('turns the normal and the tangent by yaw in the vertex stack of setupPosition()', () => {
    const {material} = derive(kind);
    const geometry = new BufferGeometry();
    for (const name of ['position', 'normal']) geometry.setAttribute(name, new Float32BufferAttribute([0, 0, 1], 3));
    geometry.setAttribute('tangent', new Float32BufferAttribute([1, 0, 0, 1], 4));
    // the stack setupVertex() opens for setupPosition(), as three's own instancing assigns into it
    const vertexStack = stack();
    setCurrentStack(vertexStack);
    try {
      material.setupPosition({object: new Mesh(), geometry} as unknown as NodeBuilder);
    } finally {
      setCurrentStack(null);
    }
    // @types/three leaves out the two nodes of an AssignNode
    const assigns = vertexStack.nodes as unknown as {targetNode: Node; sourceNode: Node}[];
    for (const target of [normalLocal, tangentLocal]) {
      const assign = assigns.find(({targetNode}) => targetNode === target);
      expect(assign).toBeDefined();
      expect(attributeNamesOf(assign!.sourceNode)).toContain('yaw');
    }
    disposeMeshMaterial(material);
  });

  test('leaves the normal of a kind without Yaw to three', () => {
    const {material} = derive(defineMeshKind({features: [InstancePosition, InstanceScale]}));
    expect(Object.hasOwn(material, 'setupPosition')).toBe(false);
    disposeMeshMaterial(material);
  });

  test('refuses a kind that did not come from defineMeshKind()', () => {
    expect(() => derive({...kind} as MeshKind)).toThrow(/FeatureMeshes: the kind must be a mesh kind from defineMeshKind\(\)/);
  });
});

describe('placeModelVertex()', () => {
  const features: readonly SpriteFeature[] = [InstancePosition, Yaw, InstanceScale];

  test('scales, then turns by yaw in the sense of Object3D.rotation.y, then moves', () => {
    const attribute = constants({scale: 2, yaw: Math.PI / 2, instancePosition: [10, 0, 0]});
    const placed = evaluateNode(placeModelVertex(vec3(1, 0, 0) as unknown as Node<'vec3'>, features, attribute)) as number[];
    // +X turned a quarter about +Y lands on -Z, as Object3D.rotation.y = π/2 turns it
    expect(placed.map((x) => Math.round(x * 1e6) / 1e6)).toEqual([10, 0, -2]);
  });

  test('reads neither scale nor yaw that the kind does not list', () => {
    const read: string[] = [];
    const attribute = <T extends string>(name: string): Node<T> => {
      read.push(name);
      return vec3(1, 2, 3) as never;
    };
    placeModelVertex(vec3(0, 0, 0) as unknown as Node<'vec3'>, [InstancePosition], attribute);
    expect(read).toEqual(['instancePosition']);
    expect(turnModelNormal(vec3(0, 0, 1) as unknown as Node<'vec3'>, [InstancePosition], attribute)).toBeDefined();
    expect(read).toEqual(['instancePosition']);
  });

  test('turns the normal by the same yaw', () => {
    const attribute = constants({yaw: Math.PI / 2});
    const normal = evaluateNode(turnModelNormal(vec3(0, 0, 1) as unknown as Node<'vec3'>, features, attribute)) as number[];
    expect(normal.map((x) => Math.round(x * 1e6) / 1e6)).toEqual([1, 0, 0]);
  });
});
