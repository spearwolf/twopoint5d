import {bloom} from 'three/examples/jsm/tsl/display/BloomNode.js';
import {emissive, max, mrt, min, output, vec4} from 'three/tsl';
import {BlendMode, MaterialBlending, type Node} from 'three/webgpu';
import {assertFinite} from '../utils/assertFinite.js';
import {describeValue} from '../utils/describeValue.js';
import {isFiniteNumber} from '../utils/isFiniteNumber.js';
import {isRecord} from '../utils/isRecord.js';
import type {StagePostProcess, StagePostProcessInput} from './StagePostProcess.js';

/** The options of {@link createEmissiveBloom}. Both are checked when the function is called. */
export interface EmissiveBloomOptions {
  /** How strong the glow is added to the picture. A finite number. Default `1`. */
  strength?: number;

  /** How far the glow spreads, in the range `[0, 1]`. Default `0`. */
  radius?: number;
}

/**
 * A `StagePostProcess` that blooms what the materials of a stage emit and nothing else: a stage
 * glows only where it says so — by `Emissive` and `EmissiveMap` on a sprite, by the `emissive` of a
 * mesh's material — and not wherever its color is bright.
 *
 * `build()` sets on its pass an MRT of `output` and `emissive`. The `emissive` output defaults to
 * `vec4(emissive, output.a)`: the `emissive` property of three's TSL, with the coverage of the
 * fragment. A node material fills that property from its `emissiveNode`, a lit material such as
 * `MeshStandardMaterial` from `emissive × emissiveIntensity` and its `emissiveMap`, so a mesh of
 * one's own glows by its material; a material that sets neither writes no emission, with its
 * coverage, so that what is drawn in front of a glowing object hides its glow as it hides its
 * color. A sprite kind with an emission source writes its own `emissive` in place of the default.
 * The `emissive` output blends as each material blends its color: an opaque material
 * overwrites the glow behind it, a transparent one at half its coverage halves it, an additive one
 * leaves it. It runs `bloom()` of three.js over the `emissive` texture
 * with a threshold of 0, registers the release of the bloom through `onDispose`, and answers the
 * color of the pass with the glow added. Its alpha is the alpha of the pass or, where the glow is
 * brighter, the brightest channel of the glow, up to 1: the glow shows where the stage draws
 * nothing, and over the layers below it in a director it lies as a light of that coverage.
 *
 * The name of the output, `emissive`, is part of the API: a post-process of one's own that wants
 * glow and something else sets the same MRT and reads `pass.getTextureNode('emissive')` — see
 * "More than the color: MRT" in `docs/stages.md`.
 *
 * It is a description like every `StagePostProcess`: one object serves every stage, and each
 * build makes nodes of its own.
 *
 * ```ts
 * level.postProcess = createEmissiveBloom({strength: 1.2, radius: 0.5});
 * ```
 *
 * @throws a `TypeError` for options that are no object (`undefined` is none), a `RangeError` for a
 *   `strength` that is no finite number and for a `radius` outside `[0, 1]`
 */
export function createEmissiveBloom(options?: EmissiveBloomOptions): StagePostProcess {
  const subject = 'createEmissiveBloom';
  if (options !== undefined && !isRecord(options as unknown)) {
    throw new TypeError(`${subject}: the options must be an object, {strength?, radius?}, got ${describeValue(options)}`);
  }
  const strength = assertFinite(options?.strength ?? 1, subject, 'strength');
  const radius = options?.radius ?? 0;
  if (!isFiniteNumber(radius) || radius < 0 || radius > 1) {
    throw new RangeError(`${subject}: radius must be a finite number from 0 to 1, got ${describeValue(radius)}`);
  }

  return {
    build({pass, onDispose}: StagePostProcessInput): Node {
      // three.js draws an output of an MRT other than `output` without blending unless the MRT names
      // a blend mode for it: `emissive` takes the blending of each material, as `output` does
      const outputs = mrt({output, emissive: vec4(emissive, output.a)});
      outputs.setBlendMode('emissive', new BlendMode(MaterialBlending));
      pass.setMRT(outputs);
      const glow = bloom(pass.getTextureNode('emissive'), strength, radius, 0);
      onDispose(() => glow.dispose());
      // the output of three.js unpremultiplies, and turns a color of alpha 0 into black: where the
      // stage is transparent, the glow brings a coverage of its own
      const coverage = max(pass.a, min(max(glow.r, max(glow.g, glow.b)), 1));
      return vec4(pass.rgb.add(glow.rgb), coverage);
    },
  };
}
