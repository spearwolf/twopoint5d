import {pass} from 'three/tsl';
import BloomNode from 'three/examples/jsm/tsl/display/BloomNode.js';
import {type Node, OrthographicCamera, type PassNode, Scene} from 'three/webgpu';
import {describe, expect, it, vi} from 'vitest';
import {createEmissiveBloom} from './emissiveBloom.js';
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
