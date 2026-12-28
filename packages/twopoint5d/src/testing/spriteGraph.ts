import {attribute, float, texture, uniform, vec2, vec3, vec4} from 'three/tsl';
import type {Node, NodeBuilder, OperatorNode, TextureNode, VarNode} from 'three/webgpu';
import {AttributeNode, type DataTexture, RepeatWrapping, Texture} from 'three/webgpu';

import type {SpriteFrameNodes, SpriteShaderContext} from '../sprites/SpriteFeature.js';
import {describeValue} from '../utils/describeValue.js';

/**
 * The node behind a VarNode — that of `toVar()`, say — which gives the one it holds as `node`; any
 * other node itself; throws a `TypeError` for `null` or `undefined`, so that a spec whose feature
 * gives no node fails with that message.
 */
export const unwrap = (node: Node | null | undefined): Node => {
  if (node == null) throw new TypeError(`unwrap: no node, got ${describeValue(node)}`);
  const varNode = node as unknown as VarNode<unknown, Node>;
  return varNode.isVarNode ? varNode.node : (node as Node);
};

/**
 * The OperatorNode behind a TSL operator: three 0.188.0 answers the OperatorNode itself, and a
 * VarNode — that of `toVar()`, say — gives the one it holds as `node`. Throws as `unwrap()` does for
 * no node.
 */
export const operatorOf = (node: Node | null | undefined): OperatorNode => unwrap(node) as unknown as OperatorNode;

/** The name of an `AttributeNode`, which it answers without looking at the builder it is typed to take. */
export const attributeNameOf = (node: Node): string =>
  (node as AttributeNode).getAttributeName(undefined as unknown as NodeBuilder);

/**
 * Every node the graph below `root` is built from, `root` included. Each node is visited once:
 * `Node#traverse()` follows every path, and a graph that reuses a node on every step of a chain —
 * the unrolled search of `AnimatedFrames` — has exponentially many of them.
 */
export const nodesOf = (root: Node): Set<Node> => {
  const nodes = new Set<Node>();
  const pending: Node[] = [root];
  while (pending.length > 0) {
    const node = pending.pop()!;
    if (nodes.has(node)) continue;
    nodes.add(node);
    for (const child of node.getChildren()) pending.push(child);
  }
  return nodes;
};

interface SignedNode {
  readonly type: string;
  readonly nodeType?: string | null;
  readonly isConstNode?: boolean;
  readonly value?: unknown;
  readonly op?: string;
  readonly method?: string;
  readonly components?: string;
  readonly convertTo?: string;
}

const constantOf = (value: unknown): string =>
  typeof value === 'object' && value != null && 'toArray' in value
    ? JSON.stringify((value as {toArray(): number[]}).toArray())
    : String(value);

// what tells two nodes of one type apart, besides their children
const propsOf = (node: Node): string => {
  const signed = node as unknown as SignedNode;
  const props: string[] = [];
  if (signed.op != null) props.push(`op=${signed.op}`);
  if (signed.method != null) props.push(`method=${signed.method}`);
  if (typeof signed.components === 'string') props.push(`components=${signed.components}`);
  if (typeof signed.convertTo === 'string') props.push(`convertTo=${signed.convertTo}`);
  if (node instanceof AttributeNode) props.push(`attribute=${attributeNameOf(node)}`);
  if (signed.isConstNode) props.push(`value=${constantOf(signed.value)}`);
  return props.join(' ');
};

/**
 * A canonical text of the graph below `root`: every node once, numbered in the order of a walk
 * from `root`, with its type, its operator, method, swizzle, conversion, attribute name or constant
 * value, and the numbers of its children. Two graphs built alike answer the same text, whatever
 * objects they are built from — the values of uniforms and the images of textures are left out.
 */
export const graphSignature = (root: Node): string => {
  const ids = new Map<Node, number>();
  const lines: string[] = [];
  const visit = (node: Node): number => {
    const known = ids.get(node);
    if (known != null) return known;
    const id = ids.size;
    ids.set(node, id);
    lines.push('');
    const children = [...node.getChildren()].map(visit);
    const signed = node as unknown as SignedNode;
    lines[id] = `${id}: ${signed.type}<${signed.nodeType ?? ''}> ${propsOf(node)} (${children.join(',')})`;
    return id;
  };
  visit(root);
  return lines.join('\n');
};

/** The names of the attributes the graph below `root` reads, sorted. */
export const attributeNamesOf = (root: Node): string[] =>
  [...nodesOf(root)]
    .filter((node): node is AttributeNode => node instanceof AttributeNode)
    .map(attributeNameOf)
    .sort();

/** The texture nodes of the graph below `root`. */
export const textureNodesOf = (root: Node): TextureNode[] =>
  [...nodesOf(root)].filter((node): node is TextureNode => (node as TextureNode).isTextureNode === true);

/** The base (`getBase()`) of every texture node of the graph below `root`, each once. */
export const textureBasesOf = (root: Node): Set<TextureNode> => new Set(textureNodesOf(root).map((node) => node.getBase()));

/** Whether the graph below `root` samples `value`. */
export const samplesTexture = (root: Node, value: Texture): boolean => textureNodesOf(root).some((node) => node.value === value);

const constantNode = (value: number | readonly number[]): Node => {
  if (typeof value === 'number') return float(value) as unknown as Node;
  const [x, y, z, w] = value as [number, number, number, number];
  return (value.length === 2 ? vec2(x, y) : value.length === 3 ? vec3(x, y, z) : vec4(x, y, z, w)) as unknown as Node;
};

/**
 * A shader context for calling a stage outside a material: attributes and uniforms are plain
 * nodes, every sample reads a fresh texture and is recorded by name. An attribute or a uniform named
 * in `values` is a constant of that value — a number, or 2 to 4 of them —, for `evaluateNode()`, and
 * a sample of a texture named in `textures` reads that one, which also gives its size; any other
 * texture is 4 × 4.
 */
export function stubShaderContext(
  frame: SpriteFrameNodes = {texCoords: vec4(0, 0, 1, 1) as unknown as Node<'vec4'>},
  values: Readonly<Record<string, number | readonly number[]>> = {},
  textures: Readonly<Record<string, Texture>> = {},
): SpriteShaderContext & {readonly sampled: {name: string}[]} {
  const sampled: {name: string}[] = [];
  const uniforms = new Map<string, Node>();
  const constants = new Map(Object.entries(values).map(([name, value]) => [name, constantNode(value)]));
  return {
    frame,
    uv: attribute('uv') as unknown as Node<'vec2'>,
    sampled,
    attribute: <T extends string>(name: string) => (constants.get(name) ?? attribute(name)) as unknown as Node<T>,
    uniform: <T extends string>(name: string) => {
      if (constants.has(name)) return constants.get(name) as unknown as Node<T>;
      if (!uniforms.has(name)) uniforms.set(name, uniform(0) as unknown as Node);
      return uniforms.get(name) as unknown as Node<T>;
    },
    sample: (name, uv) => {
      sampled.push({name});
      return texture(textures[name] ?? new Texture(), uv) as unknown as Node<'vec4'>;
    },
    textureSize: (name) => {
      const {width, height} = (textures[name]?.image as {width: number; height: number} | undefined) ?? {width: 4, height: 4};
      return vec2(width, height) as unknown as Node<'vec2'>;
    },
    colorSpace: () => undefined,
  };
}

/** A value of {@link evaluateNode}: a number, or the components of a vector. */
export type EvaluatedValue = number | number[];

interface EvaluableNode {
  readonly type: string;
  readonly isVarNode?: boolean;
  readonly isVaryingNode?: boolean;
  readonly isSubBuildNode?: boolean;
  readonly isConstNode?: boolean;
  readonly isUniformNode?: boolean;
  readonly isSplitNode?: boolean;
  readonly isOperatorNode?: boolean;
  readonly isMathNode?: boolean;
  readonly isArrayElementNode?: boolean;
  readonly isTextureNode?: boolean;
  readonly node?: Node;
  readonly value?: number | {toArray(): number[]};
  readonly components?: string;
  readonly op?: string;
  /** The type a BitcastNode reads its node's bits as. */
  readonly conversionType?: string;
  /** The node a BitcastNode reads the bits of. */
  readonly valueNode?: Node;
  /** The type of a constant or a join, as three names it: `uint`, `vec3`. */
  readonly nodeType?: string | null;
  readonly method?: string;
  readonly aNode?: Node;
  readonly bNode?: Node;
  readonly cNode?: Node;
  readonly condNode?: Node;
  readonly ifNode?: Node;
  readonly elseNode?: Node;
  readonly indexNode?: Node;
  readonly uvNode?: Node;
  /** The parts of a JoinNode — `vec3(x, y, z)` built from nodes. */
  readonly nodes?: readonly Node[];
  /** The type a ConvertNode — `toInt()`, `toFloat()` — converts its node to. */
  readonly convertTo?: string;
  /** What a MaterialNode — `materialOpacity` — reads of the material it is built for. */
  readonly scope?: string;
}

// applies f component by component; a number meets every component of a vector
const zip = (a: EvaluatedValue, b: EvaluatedValue, f: (x: number, y: number) => number): EvaluatedValue => {
  if (typeof a === 'number' && typeof b === 'number') return f(a, b);
  const size = typeof a === 'number' ? (b as number[]).length : a.length;
  return Array.from({length: size}, (_, i) => f(typeof a === 'number' ? a : a[i]!, typeof b === 'number' ? b : b[i]!));
};

const dotOf = (a: EvaluatedValue, b: EvaluatedValue): number => {
  const product = zip(a, b, (x, y) => x * y);
  return typeof product === 'number' ? product : product.reduce((sum, x) => sum + x, 0);
};

// three keeps a matrix column by column, as a mat4 uniform answers it
const columnOf = (matrix: EvaluatedValue, column: number): number[] => (matrix as number[]).slice(column * 4, column * 4 + 4);

// the texel whose square holds the uv, row 0 at v = 0, the uv held to the edge — or wrapped, under
// RepeatWrapping; bytes as the shares of 255 a normalized texture answers
const texelOf = ({image: {data, width, height}, wrapS}: DataTexture, [u, v]: number[]): number[] => {
  const place = (at: number, size: number) => {
    const texel = Math.floor(at * size);
    return wrapS === RepeatWrapping ? ((texel % size) + size) % size : Math.min(Math.max(texel, 0), size - 1);
  };
  const channels = data!.length / (width * height);
  const at = (place(v!, height) * width + place(u!, width)) * channels;
  const texel = Array.from(data!.slice(at, at + channels));
  return data instanceof Uint8Array ? texel.map((byte) => byte / 255) : texel;
};

const isMatrixTimesVector = (a: EvaluatedValue, b: EvaluatedValue): boolean =>
  typeof a !== 'number' && typeof b !== 'number' && a.length === 16 && b.length === 4;

// a uint adds and multiplies modulo 2³²; the doubles of the evaluation would round a product of two of them
const UNSIGNED_OPERATORS: Readonly<Record<string, (x: number, y: number) => number>> = {
  '+': (x, y) => (x + y) >>> 0,
  '*': (x, y) => Math.imul(x, y) >>> 0,
};

// whether the node holds uints: a constant, a join or a conversion of that type, or a part or an operation of one;
// remembered per node, since a hash reuses its parts many times over
const unsignedNodes = new WeakMap<object, boolean>();
const isUnsigned = (node: EvaluableNode): boolean => {
  let unsigned = unsignedNodes.get(node);
  if (unsigned === undefined) {
    const of = (child: Node | undefined) => isUnsigned(child as unknown as EvaluableNode);
    unsigned =
      /^u(int|vec)/.test(node.convertTo ?? node.conversionType ?? node.nodeType ?? '') ||
      (node.isSplitNode === true && of(node.node)) ||
      (node.isOperatorNode === true && (of(node.aNode) || of(node.bNode)));
    unsignedNodes.set(node, unsigned);
  }
  return unsigned;
};

const OPERATORS: Readonly<Record<string, (x: number, y: number) => number>> = {
  '+': (x, y) => x + y,
  '-': (x, y) => x - y,
  '*': (x, y) => x * y,
  '/': (x, y) => x / y,
  // a comparison answers 1 for true and 0 for false, which select() reads
  '<': (x, y) => (x < y ? 1 : 0),
  '==': (x, y) => (x === y ? 1 : 0),
  '&&': (x, y) => (x !== 0 && y !== 0 ? 1 : 0),
  // on a uint: the bit operators work on 32 bits
  '^': (x, y) => (x ^ y) >>> 0,
  '>>': (x, y) => x >>> y,
  // floored, x − y · floor(x / y): the formula of three's tsl_mod_float on WGSL and of GLSL's mod()
  '%': (x, y) => x - y * Math.floor(x / y),
};

// WGSL's i32(f32) cuts towards zero, u32(f32) as well and takes a negative value to 0; a conversion
// to float hands the value on. Modelled limit: the uint conversion is decided by its target type alone
// (`uint` cuts like a float source, only `uvec3` keeps the bits of an int), and `>>` is always logical
const CONVERSIONS: Readonly<Record<string, (x: number) => number>> = {
  int: Math.trunc,
  ivec3: Math.trunc,
  uint: (x) => Math.max(0, Math.trunc(x)),
  // the bits of an int kept, as WGSL's u32(i32) and GLSL's uint(int) do
  uvec3: (x) => Math.trunc(x) >>> 0,
  float: (x) => x,
};

// WGSL's round() takes a half to the even neighbour; GLSL ES leaves the direction of a half to
// the implementation, so WebGPU is the backend the cpu follows
const roundHalfToEven = (x: number): number => {
  const r = Math.round(x);
  return Math.abs(x % 1) === 0.5 && r % 2 !== 0 ? r - 1 : r;
};

/**
 * Works out the value of a graph of constants and uniforms on the cpu: the arithmetic operators,
 * a mat4 uniform times a vec4 and a column of one, `%`, `<`, `==`, `&&`, `select()`, swizzles,
 * vectors joined from parts, varyings, the conversions to int, uint and float, `floatBitsToUint()`,
 * `dot`, `cross`, `length`, `normalize`, `max`, `min`, `clamp`, `step`, `abs`, `round`, `floor`,
 * `fract`, `log2`, `sqrt`, `mix`, `negate`, `sin` and `cos`, and on a uint the bit operators `^` and
 * `>>` and `+` and `*` modulo 2³² — what the frame, local, mesh, uv and color stages and the
 * placements are built from. `round` takes a half to the even neighbour, as WGSL
 * does; `%` is floored, as three's WGSL and GLSL's `mod()` are; a conversion to int or uint cuts
 * towards zero, and one to uint takes a negative value to 0. `materialOpacity` reads the `opacity`
 * of `material`, which three hands the node at its build. A sample reads the nearest texel of a
 * `DataTexture` of floats or bytes, whatever its filter and its level. Throws for any other node.
 */
export function evaluateNode(root: Node, material?: {readonly opacity: number}): EvaluatedValue {
  return evaluateCached(root, new Map(), material);
}

// Each node is worked out once per call, like `nodesOf()` visits it once: a graph that reuses a node
// on every step of a chain has exponentially many paths. The cache lives as long as one call of
// `evaluateNode()`, because the value of a uniform can change between two calls. A cached array goes
// to every user of its node, so no branch below changes an `EvaluatedValue` — `zip`, `flatMap` and
// `toArray()` all make new arrays, and it stays that way.
function evaluateCached(
  root: Node,
  cache: Map<Node, EvaluatedValue>,
  material: {readonly opacity: number} | undefined,
): EvaluatedValue {
  const cached = cache.get(root);
  if (cached !== undefined) return cached;
  const value = evaluateUncached(root, cache, material);
  cache.set(root, value);
  return value;
}

function evaluateUncached(
  root: Node,
  cache: Map<Node, EvaluatedValue>,
  material: {readonly opacity: number} | undefined,
): EvaluatedValue {
  const evaluate = (child: Node) => evaluateCached(child, cache, material);
  const node = root as unknown as EvaluableNode;
  if (node.type === 'MaterialNode' && node.scope === 'opacity' && material != null) return material.opacity;
  // a varying hands its node on to the fragment stage, a sub-build marks it for another one: on the
  // cpu each is that node
  if (node.isVarNode || node.isVaryingNode || node.isSubBuildNode) return evaluate(node.node!);
  // before the uniforms: a TextureNode is one
  if (node.isTextureNode) return texelOf(node.value as unknown as DataTexture, evaluate(node.uvNode!) as number[]);
  if (node.isConstNode || node.isUniformNode) {
    const {value} = node;
    return typeof value === 'number' ? value : value!.toArray();
  }
  if (node.isSplitNode) {
    const vector = evaluate(node.node!) as number[];
    // `rgba` names the components `xyzw` names
    const picked = [...node.components!].map(
      (component) => vector[Math.max('xyzw'.indexOf(component), 'rgba'.indexOf(component))]!,
    );
    return picked.length === 1 ? picked[0]! : picked;
  }
  if (node.type === 'JoinNode' && node.nodes != null) {
    return node.nodes.flatMap((part) => evaluate(part));
  }
  if (node.isOperatorNode && OPERATORS[node.op!] != null) {
    const a = evaluate(node.aNode!);
    const b = evaluate(node.bNode!);
    if (node.op === '*' && isMatrixTimesVector(a, b)) {
      return [0, 1, 2, 3].map((row) =>
        dotOf(
          [0, 1, 2, 3].map((column) => columnOf(a, column)[row]!),
          b,
        ),
      );
    }
    return zip(a, b, (isUnsigned(node) && UNSIGNED_OPERATORS[node.op!]) || OPERATORS[node.op!]!);
  }
  if (node.isArrayElementNode) return columnOf(evaluate(node.node!), evaluate(node.indexNode!) as number);
  // three marks a ConvertNode by its type alone, as it does a JoinNode
  if (node.type === 'ConvertNode' && CONVERSIONS[node.convertTo!] != null) {
    return zip(evaluate(node.node!), 0, CONVERSIONS[node.convertTo!]!);
  }
  // floatBitsToUint(): the bits of a float32, read as a uint
  if (node.type === 'BitcastNode' && node.conversionType === 'uint') {
    return zip(evaluate(node.valueNode!), 0, (x) => new Uint32Array(new Float32Array([x]).buffer)[0]!);
  }
  if (node.type === 'ConditionalNode') {
    const condition = evaluate(node.condNode!);
    return evaluate(condition !== 0 ? node.ifNode! : node.elseNode!);
  }
  if (node.isMathNode) {
    const a = evaluate(node.aNode!);
    switch (node.method) {
      case 'dot':
        return dotOf(a, evaluate(node.bNode!));
      case 'cross': {
        const [ax, ay, az] = a as number[];
        const [bx, by, bz] = evaluate(node.bNode!) as number[];
        return [ay! * bz! - az! * by!, az! * bx! - ax! * bz!, ax! * by! - ay! * bx!];
      }
      case 'max':
        return zip(a, evaluate(node.bNode!), Math.max);
      case 'min':
        return zip(a, evaluate(node.bNode!), Math.min);
      case 'clamp':
        return zip(zip(a, evaluate(node.bNode!), Math.max), evaluate(node.cNode!), Math.min);
      // step(edge, x): 1 for x ≥ edge
      case 'step':
        return zip(a, evaluate(node.bNode!), (edge, x) => (x >= edge ? 1 : 0));
      case 'abs':
        return zip(a, 0, Math.abs);
      case 'round':
        return zip(a, 0, roundHalfToEven);
      case 'floor':
        return zip(a, 0, Math.floor);
      case 'log2':
        return zip(a, 0, Math.log2);
      case 'sqrt':
        return zip(a, 0, Math.sqrt);
      case 'fract':
        return zip(a, 0, (x) => x - Math.floor(x));
      case 'length':
        return Math.sqrt(dotOf(a, a));
      case 'negate':
        return zip(a, -1, (x, y) => x * y);
      case 'sin':
        return zip(a, 0, Math.sin);
      case 'cos':
        return zip(a, 0, Math.cos);
      case 'mix': {
        const b = evaluate(node.bNode!);
        const t = evaluate(node.cNode!);
        // a + (b − a) · t, a weight of one number meeting every component
        return zip(
          a,
          zip(
            zip(a, b, (x, y) => y - x),
            t,
            (d, w) => d * w,
          ),
          (x, d) => x + d,
        );
      }
      case 'normalize': {
        const size = Math.sqrt(dotOf(a, a));
        return zip(a, size, (x, y) => x / y);
      }
    }
  }
  throw new Error(
    `evaluateNode: cannot work out a ${node.type}${(node.op ?? node.method) ? ` (${node.op ?? node.method})` : ''}`,
  );
}
