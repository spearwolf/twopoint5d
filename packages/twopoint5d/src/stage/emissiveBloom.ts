import {bloom} from 'three/examples/jsm/tsl/display/BloomNode.js';
import {max, mrt, min, output, vec4} from 'three/tsl';
import {BlendMode, CustomBlending, type Node, OneFactor, OneMinusSrcAlphaFactor} from 'three/webgpu';
import {assertFinite} from '../utils/assertFinite.js';
import {describeValue} from '../utils/describeValue.js';
import {isFiniteNumber} from '../utils/isFiniteNumber.js';
import type {StagePostProcess, StagePostProcessInput} from './StagePostProcess.js';

/** The options of {@link createEmissiveBloom}. Both are checked when the function is called. */
export interface EmissiveBloomOptions {
  /** How strong the glow is added to the picture. A finite number. Default `1`. */
  strength?: number;

  /** How far the glow spreads, in the range `[0, 1]`. Default `0`. */
  radius?: number;
}

// three.js draws an output of an MRT other than `output` without blending unless the MRT names a
// blend mode for it. The emission a material writes is premultiplied by its coverage, as the
// default of the pass is: it blends as one, and a fragment in front dims the glow behind it by its
// coverage instead of erasing it. Spelled out as custom factors: a premultiplied NormalBlending
// would hang on a flag the backends of three 0.187 read under another name than BlendMode declares
function premultipliedBlending(): BlendMode {
  const blending = new BlendMode(CustomBlending);
  blending.blendSrc = OneFactor;
  blending.blendDst = OneMinusSrcAlphaFactor;
  return blending;
}

/**
 * A `StagePostProcess` that blooms what the sprites of a stage emit and nothing else: a stage
 * glows only where it says so, by `Emissive` and `EmissiveMap`, and not wherever its color is
 * bright.
 *
 * `build()` sets on its pass an MRT of `output` and `emissive`. The `emissive` output defaults,
 * for every material that writes no emission of its own, to no emission with the coverage of the
 * fragment, so that what is drawn in front of a glowing sprite hides its glow as it hides its
 * color; the `emissive` output blends premultiplied, so a fragment drawn in front at half its
 * coverage halves the glow behind it. It runs `bloom()` of three.js over the `emissive` texture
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
 */
export function createEmissiveBloom(options?: EmissiveBloomOptions): StagePostProcess {
  const subject = 'createEmissiveBloom';
  const strength = assertFinite(options?.strength ?? 1, subject, 'strength');
  const radius = options?.radius ?? 0;
  if (!isFiniteNumber(radius) || radius < 0 || radius > 1) {
    throw new RangeError(`${subject}: radius must be a finite number from 0 to 1, got ${describeValue(radius)}`);
  }

  return {
    build({pass, onDispose}: StagePostProcessInput): Node {
      pass.setMRT(mrt({output, emissive: vec4(0, 0, 0, output.a)}).setBlendMode('emissive', premultipliedBlending()));
      const glow = bloom(pass.getTextureNode('emissive'), strength, radius, 0);
      onDispose(() => glow.dispose());
      // the output of three.js unpremultiplies, and turns a color of alpha 0 into black: where the
      // stage is transparent, the glow brings a coverage of its own
      const coverage = max(pass.a, min(max(glow.r, max(glow.g, glow.b)), 1));
      return vec4(pass.rgb.add(glow.rgb), coverage);
    },
  };
}
