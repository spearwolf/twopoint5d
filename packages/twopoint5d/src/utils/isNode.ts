import type {Node} from 'three/webgpu';

/** Whether `value` is a TSL node, by its `isNode` flag. @internal */
export const isNode = (value: unknown): value is Node => (value as {isNode?: unknown} | null | undefined)?.isNode === true;
