import {pass} from 'three/tsl';
import BloomNode from 'three/examples/jsm/tsl/display/BloomNode.js';
import {MaterialBlending, type Node, OrthographicCamera, type PassNode, Scene} from 'three/webgpu';
import {describe, expect, it, vi} from 'vitest';
import {createEmissiveBloom, type EmissiveBloomOptions} from './emissiveBloom.js';
import type {Stage2D} from './Stage2D.js';

const stage = {} as Stage2D;

function makeInput() {
  const scenePass = pass(new Scene(), new OrthographicCamera());
  const setMRT = vi.spyOn(scenePass, 'setMRT');
  const releases: (() => void)[] = [];
  const input = {stage, pass: scenePass as PassNode, onDispose: (release: () => void) => releases.push(release)};
  return {input, setMRT, releases};
}

const reachable = (root: Node, seen = new Set<Node>()): Set<Node> => {
  if (seen.has(root)) return seen;
  seen.add(root);
  for (const child of root.getChildren()) reachable(child, seen);
  return seen;
};

const findBlooms = (root: Node) => [...reachable(root)].filter((n): n is BloomNode => n instanceof BloomNode);

describe('createEmissiveBloom()', () => {
  it('refuses options that are no object, and takes none', () => {
    expect(() => createEmissiveBloom(5 as unknown as EmissiveBloomOptions)).toThrow(
      new TypeError('createEmissiveBloom: the options must be an object, {strength?, radius?}, got 5'),
    );
    expect(() => createEmissiveBloom(null as unknown as EmissiveBloomOptions)).toThrow(
      new TypeError('createEmissiveBloom: the options must be an object, {strength?, radius?}, got null'),
    );
    expect(() => createEmissiveBloom([] as unknown as EmissiveBloomOptions)).toThrow(TypeError);
    expect(() => createEmissiveBloom(undefined)).not.toThrow();
  });

  it('checks strength as a finite number', () => {
    expect(() => createEmissiveBloom({strength: 'x' as unknown as number})).toThrow(
      new RangeError('createEmissiveBloom: strength must be a finite number, got "x"'),
    );
    expect(() => createEmissiveBloom({strength: NaN})).toThrow(RangeError);
  });

  it('checks radius within [0, 1]', () => {
    expect(() => createEmissiveBloom({radius: 2})).toThrow(
      new RangeError('createEmissiveBloom: radius must be a finite number from 0 to 1, got 2'),
    );
    expect(() => createEmissiveBloom({radius: -0.1})).toThrow(RangeError);
    expect(() => createEmissiveBloom({radius: Infinity})).toThrow(RangeError);
    expect(() => createEmissiveBloom({radius: 0})).not.toThrow();
    expect(() => createEmissiveBloom({radius: 1})).not.toThrow();
  });

  it('build() sets an MRT with output and emissive on the pass', () => {
    const {input, setMRT} = makeInput();
    createEmissiveBloom().build(input);

    expect(setMRT).toHaveBeenCalledTimes(1);
    const outputs = setMRT.mock.calls[0]![0] as unknown as {outputNodes: Record<string, unknown>};
    expect(Object.keys(outputs.outputNodes).sort()).toEqual(['emissive', 'output']);
  });

  it('build() blends the emissive output as each material blends its color', () => {
    const {input, setMRT} = makeInput();
    createEmissiveBloom().build(input);

    const mrtNode = setMRT.mock.calls[0]![0]!;
    expect(mrtNode.getBlendMode('emissive').blending).toBe(MaterialBlending);
    expect(mrtNode.getBlendMode('output').blending).toBe(MaterialBlending);
  });

  it('build() answers an alpha of the pass or of the brightest channel of the glow, up to 1', () => {
    const {input} = makeInput();
    const node = createEmissiveBloom().build(input);
    const [glow] = findBlooms(node);

    const math = [...reachable(node)].filter(
      (n): n is Node & {method: string} => (n as {isMathNode?: boolean}).isMathNode === true,
    );
    // max(pass.a, min(max(glow.r, max(glow.g, glow.b)), 1)): the brightest channel of the glow up to
    // 1, under a max with the alpha of the pass
    const clamp = math.find((n) => n.method === 'min' && reachable(n).has(glow!));
    expect(clamp, 'the brightest channel of the glow, up to 1').toBeDefined();
    const outer = math.find((n) => n.method === 'max' && n !== clamp && reachable(n).has(clamp!));
    expect(outer, 'a max over the alpha of the pass and the glow').toBeDefined();
    expect(
      outer!.getChildren().some((child) => child !== clamp && reachable(child).has(input.pass) && !reachable(child).has(glow!)),
      'the alpha of the pass beside the glow',
    ).toBe(true);
  });

  it('build() blooms the emissive texture with the options and a threshold of 0', () => {
    const {input} = makeInput();
    const node = createEmissiveBloom({strength: 1.2, radius: 0.5}).build(input);

    const [glow] = findBlooms(node);
    expect(glow!.strength.value).toBe(1.2);
    expect(glow!.radius.value).toBe(0.5);
    expect(glow!.threshold.value).toBe(0);

    const defaults = findBlooms(createEmissiveBloom().build(makeInput().input))[0]!;
    expect(defaults.strength.value).toBe(1);
    expect(defaults.radius.value).toBe(0);
  });

  it('build() registers a release of the bloom through onDispose', () => {
    const {input, releases} = makeInput();
    const [glow] = findBlooms(createEmissiveBloom().build(input));
    const dispose = vi.spyOn(glow!, 'dispose');

    expect(releases).toHaveLength(1);
    expect(dispose).not.toHaveBeenCalled();
    releases[0]!();
    expect(dispose).toHaveBeenCalledTimes(1);
  });

  it('one object builds new nodes for each stage', () => {
    const bloom = createEmissiveBloom();
    const a = makeInput();
    const b = makeInput();
    const nodeA = bloom.build(a.input);
    const nodeB = bloom.build(b.input);

    expect(nodeA).not.toBe(nodeB);
    expect(findBlooms(nodeA)[0]).not.toBe(findBlooms(nodeB)[0]);
    expect(a.releases).toHaveLength(1);
    expect(b.releases).toHaveLength(1);
  });
});
