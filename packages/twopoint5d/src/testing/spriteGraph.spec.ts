import {add, attribute, float, floor, log2, mod, mul, round, sqrt, sub, texture, uniform, vec2, vec4} from 'three/tsl';
import {DataTexture, FloatType, Matrix4, type Node, RGBAFormat, Texture, Vector4} from 'three/webgpu';
import {describe, expect, test} from 'vitest';

import {matrixColumn} from '../sprites/matrixColumn.js';
import {
  attributeNameOf,
  evaluateNode,
  graphSignature,
  operatorOf,
  samplesTexture,
  stubShaderContext,
  textureBasesOf,
  unwrap,
} from './spriteGraph.js';

const graph = (op: typeof add, name = 'uv', constant = 1) =>
  op(attribute(name), vec2(float(constant), float(2))) as unknown as Node;

describe('graphSignature()', () => {
  test('is the same for two graphs built alike from other objects', () => {
    expect(graphSignature(graph(add))).toBe(graphSignature(graph(add)));
  });

  test('tells an operator, an attribute name and a constant apart', () => {
    const base = graphSignature(graph(add));

    expect(graphSignature(graph(sub))).not.toBe(base);
    expect(graphSignature(graph(add, 'position'))).not.toBe(base);
    expect(graphSignature(graph(add, 'uv', 3))).not.toBe(base);
  });

  test('numbers a node read twice once, so that sharing shows', () => {
    const uv = attribute<'vec2'>('uv') as unknown as Node<'vec2'>;
    const shared = add(uv, uv) as unknown as Node;
    const separate = add(
      attribute<'vec2'>('uv') as unknown as Node<'vec2'>,
      attribute<'vec2'>('uv') as unknown as Node<'vec2'>,
    ) as unknown as Node;

    expect(graphSignature(shared)).not.toBe(graphSignature(separate));
  });
});

describe('evaluateNode()', () => {
  test('works out a node read twice once', () => {
    const leaf = uniform(1);
    let reads = 0;
    // on the node itself: a count behind a proxy would miss the reads that go around it
    Object.defineProperty(leaf, 'value', {
      configurable: true,
      get: () => {
        reads++;
        return 1;
      },
    });

    let chain = leaf as unknown as Node<'float'>;
    for (let i = 0; i < 16; i++) chain = add(chain, chain) as unknown as Node<'float'>;

    expect(evaluateNode(chain as unknown as Node)).toBe(2 ** 16);
    expect(reads).toBe(1);
  });

  test("rounds halves to the even neighbour, as WGSL's round does", () => {
    const cases: [number, number][] = [
      [2.5, 2],
      [-2.5, -2],
      [3.5, 4],
      [-3.5, -4],
      [0.5, 0],
      [1.4, 1],
      [1.6, 2],
    ];
    for (const [input, expected] of cases) {
      expect(evaluateNode(round(float(input)) as unknown as Node)).toBe(expected);
    }
    expect(evaluateNode(round(vec2(0.5, 1.5)) as unknown as Node)).toEqual([0, 2]);
  });

  test("'%' floors as WGSL's tsl_mod_float does: mod(-1, 4) is 3", () => {
    expect(evaluateNode(mod(float(-1), float(4)) as unknown as Node)).toBe(3);
    expect(evaluateNode(mod(float(5.5), float(4)) as unknown as Node)).toBe(1.5);
    // x − y · floor(x / y): x / y underflows to −0, and the remainder stays the tiny negative x
    expect(evaluateNode(mod(uniform(-Number.MIN_VALUE), float(4)) as unknown as Node)).toBe(-Number.MIN_VALUE);
  });

  test('floor takes a value down to the whole number below it', () => {
    expect(evaluateNode(floor(float(-1.5)) as unknown as Node)).toBe(-2);
    expect(evaluateNode(floor(vec2(2.7, -0.2)) as unknown as Node)).toEqual([2, -1]);
  });

  test('toUint() takes a negative value to 0, as WGSL u32() does', () => {
    expect(evaluateNode(uniform(-1.5).toUint() as unknown as Node)).toBe(0);
  });

  test('toInt() cuts towards zero as WGSL i32() does, and toFloat() hands the value on', () => {
    expect(evaluateNode(uniform(-1.5).toInt() as unknown as Node)).toBe(-1);
    expect(evaluateNode(uniform(2.7).toInt() as unknown as Node)).toBe(2);
    expect(evaluateNode(uniform(2.7).toUint() as unknown as Node)).toBe(2);
    expect(evaluateNode(uniform(2.7).toFloat() as unknown as Node)).toBe(2.7);
  });

  test('log2 answers each component, 0 as -Infinity', () => {
    expect(evaluateNode(log2(vec2(8, 0)) as unknown as Node)).toEqual([3, -Infinity]);
  });

  test('sqrt answers each component', () => {
    expect(evaluateNode(sqrt(vec2(9, 0.25)) as unknown as Node)).toEqual([3, 0.5]);
  });

  test('a sample answers the texel its uv lies in, at any level, and one beyond the edge that of the edge', () => {
    const texels = new DataTexture(new Float32Array([1, 2, 3, 4, 5, 6, 7, 8]), 2, 1, RGBAFormat, FloatType);

    expect(evaluateNode(texture(texels, vec2(0.49, 0.5)) as unknown as Node)).toEqual([1, 2, 3, 4]);
    expect(evaluateNode(texture(texels, vec2(0.51, 0.5)).level(float(1)) as unknown as Node)).toEqual([5, 6, 7, 8]);
    expect(evaluateNode(texture(texels, vec2(-1, 2)) as unknown as Node)).toEqual([1, 2, 3, 4]);
  });

  test('a mat4 times a vec4 is what Vector4#applyMatrix4() answers, and an index picks a column', () => {
    const matrix = new Matrix4().set(1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16);
    const node = uniform(matrix) as unknown as Node<'mat4'>;

    expect(evaluateNode(mul(node, vec4(1, 2, 3, 4)) as unknown as Node)).toEqual(
      new Vector4(1, 2, 3, 4).applyMatrix4(matrix).toArray(),
    );
    expect(evaluateNode(matrixColumn(node, 1))).toEqual([2, 6, 10, 14]);
    expect(evaluateNode(matrixColumn(node, 3).w)).toBe(16);
  });
});

describe('stubShaderContext()', () => {
  test('answers the attributes and uniforms named in its values as constants, and any other as a node', () => {
    const {attribute: attributeOf, uniform: uniformOf} = stubShaderContext(undefined, {
      yaw: 0.5,
      uv: [1, 2],
      instancePosition: [1, 2, 3],
      impostorSheet: [1, 2, 3, 4],
    });

    expect(evaluateNode(attributeOf('yaw'))).toBe(0.5);
    expect(evaluateNode(attributeOf('uv'))).toEqual([1, 2]);
    expect(evaluateNode(attributeOf('instancePosition'))).toEqual([1, 2, 3]);
    expect(evaluateNode(uniformOf('impostorSheet'))).toEqual([1, 2, 3, 4]);
    expect(attributeNameOf(attributeOf('quadSize'))).toBe('quadSize');
    expect(evaluateNode(uniformOf('time'))).toBe(0);
  });

  test('a sample reads the texture named in its textures', () => {
    const named = new Texture();
    const {sample} = stubShaderContext(undefined, {}, {colorMap: named});

    expect(samplesTexture(sample('colorMap', vec2(0, 0) as unknown as Node<'vec2'>), named)).toBe(true);
    expect(samplesTexture(sample('other', vec2(0, 0) as unknown as Node<'vec2'>), named)).toBe(false);
  });
});

describe('unwrap() and operatorOf()', () => {
  test('give the node a VarNode holds, and any other node itself', () => {
    const sum = add(float(1), float(2)) as unknown as Node;
    const held = add(float(1), float(2)).toVar() as unknown as Node;

    expect(unwrap(sum)).toBe(sum);
    expect(unwrap(held)).not.toBe(held);
    expect(unwrap(held).type).toBe('OperatorNode');
    expect(operatorOf(held).op).toBe('+');
    expect(operatorOf(sum)).toBe(sum);
  });

  test('refuse no node with a message of their own', () => {
    expect(() => unwrap(undefined)).toThrow(new TypeError('unwrap: no node, got undefined'));
    expect(() => unwrap(null)).toThrow(new TypeError('unwrap: no node, got null'));
    expect(() => operatorOf(undefined)).toThrow(new TypeError('unwrap: no node, got undefined'));
  });
});

describe('attributeNameOf()', () => {
  test('answers the name of an attribute node without a builder', () => {
    expect(attributeNameOf(attribute('uv') as unknown as Node)).toBe('uv');
  });
});

describe('textureBasesOf()', () => {
  test('answers the base of every texture node once, a sample of one counted as its base', () => {
    const base = texture(new Texture());
    const other = texture(new Texture());
    const graph = add(add(base.sample(vec2(0.5, 0.5)), base), other) as unknown as Node;
    const bases = textureBasesOf(graph);

    expect([bases.size, bases.has(base), bases.has(other)]).toEqual([2, true, true]);
    expect(textureBasesOf(float(1) as unknown as Node).size).toBe(0);
  });
});
