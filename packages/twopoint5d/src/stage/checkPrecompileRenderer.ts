import type {WebGPURenderer} from 'three/webgpu';
import {isWebGLRenderer} from '../display/isWebGLRenderer.js';
import {describeValue} from '../utils/describeValue.js';

/**
 * Throws what `subject` refuses as the renderer of a precompile: a `WebGLRenderer`, and anything
 * else that is no `WebGPURenderer` — `undefined` among them —, each with a `TypeError`.
 * @internal
 */
export function checkPrecompileRenderer(subject: string, renderer: unknown): asserts renderer is WebGPURenderer {
  if (isWebGLRenderer(renderer as object | null | undefined)) {
    throw new TypeError(`${subject}: a WebGLRenderer is not supported — compile with a WebGPURenderer`);
  }
  // what a precompile calls on the renderer before anything else
  const candidate = renderer as {compileAsync?: unknown; init?: unknown} | null;
  if (
    typeof candidate !== 'object' ||
    candidate === null ||
    typeof candidate.compileAsync !== 'function' ||
    typeof candidate.init !== 'function'
  ) {
    throw new TypeError(`${subject}: renderer must be a WebGPURenderer, got ${describeValue(renderer)}`);
  }
}
