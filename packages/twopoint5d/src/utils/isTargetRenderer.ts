import type {WebGPURenderer} from 'three/webgpu';
import {isRecord} from './isRecord.js';

/** What it takes to draw into a target of one's own and to hand the renderer back as it was. */
const CALLS = [
  'getRenderTarget',
  'setRenderTarget',
  'getClearColor',
  'getClearAlpha',
  'setClearColor',
  'clear',
  'render',
] as const;

/** Whether `renderer` has every call that drawing into a target of one's own takes. @internal */
export function isTargetRenderer(renderer: unknown): renderer is Pick<WebGPURenderer, (typeof CALLS)[number]> {
  if (!isRecord(renderer)) return false;
  // a loop, not every(): it is asked in every frame, and a closure would be allocated each time
  for (let i = 0; i < CALLS.length; i++) if (typeof renderer[CALLS[i]!] !== 'function') return false;
  return true;
}
