import {clamp, float, luminance, uv} from 'three/tsl';
import type {Node, TextureNode} from 'three/webgpu';
import {readMaskOptions, type StageMask, type StageMaskCoverageSource, type StageMaskOptions} from './StageMask.js';
import {sourceOf, type StageMaskSource, type StageTransitionSourceNode, textureSource} from './transitionEffects.js';

/**
 * The coverage of a premultiplied picture, from 0 to 1: the channel `source` names, or the
 * luminance of its premultiplied rgb, taken from `1` when `invert`.
 * @internal
 */
export function maskCoverage(picture: Node<'vec4'>, source: StageMaskCoverageSource, invert: boolean): Node<'float'> {
  const raw: Node<'float'> =
    source === 'alpha'
      ? picture.a
      : source === 'luminance'
        ? luminance(picture.rgb)
        : source === 'red'
          ? picture.r
          : source === 'green'
            ? picture.g
            : picture.b;
  const coverage = clamp(raw, 0, 1);
  return invert ? float(1).sub(coverage) : coverage;
}

/**
 * The source of `mask` whose picture `node` holds: the premultiplied picture, transparent black
 * outside `[0, 1]`, and its coverage by the `source` and `invert` of the mask — outside `[0, 1]`
 * the coverage of that transparent black: 0, or 1 with `invert`.
 * @internal
 */
export function maskSource(node: TextureNode, mask: StageMask): StageMaskSource {
  const picture = textureSource(node);
  const {source, invert} = mask;
  return {
    sample: picture.sample,
    coverage: (at) => maskCoverage(picture.sample(at), source, invert),
  };
}

/** The coverage options of a `StageMask`; the `scale` of its target belongs to a director, not to a node. */
export interface MaskNodeOptions extends Omit<StageMaskOptions, 'scale'> {}

/**
 * Builds the node of `content` masked by `mask`, premultiplied, for a `buildOutputNode` of one's
 * own: all four channels of `content` times the coverage of `mask`. A source is a `TextureNode`
 * or the `PassNode` of a `Stage2D`, as for `createTransitionNode()`; both show transparent black
 * outside `[0, 1]`, so a mask that does not reach a pixel covers 0 of it, or 1 with `invert`.
 */
export function createMaskNode(
  content: StageTransitionSourceNode,
  mask: StageTransitionSourceNode,
  options?: MaskNodeOptions,
): Node<'vec4'> {
  const {source, invert} = readMaskOptions('createMaskNode', options);
  const contentSource = sourceOf(content, 'createMaskNode', 'content', 'refuse');
  const maskSource = sourceOf(mask, 'createMaskNode', 'mask', 'refuse');
  const at = uv();
  return contentSource.sample(at).mul(maskCoverage(maskSource.sample(at), source, invert)) as Node<'vec4'>;
}
