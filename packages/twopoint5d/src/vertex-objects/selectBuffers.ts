import {DynamicDrawUsage, StaticDrawUsage, StreamDrawUsage} from 'three/webgpu';
import type {BufferLike, DrawUsageType, TouchBuffersType} from './types.js';

/**
 * The buffers of the usage types `bufferTypes` sets to `true`, static ones first, then dynamic, then
 * stream. A key other than the three selects nothing; the public calls refuse one before they get here.
 */
export function selectBuffers(buffers: ReadonlyMap<string, BufferLike>, bufferTypes: TouchBuffersType): BufferLike[] {
  const results: BufferLike[] = [];
  if (bufferTypes.static === true) pushOfUsage(buffers, StaticDrawUsage, results);
  if (bufferTypes.dynamic === true) pushOfUsage(buffers, DynamicDrawUsage, results);
  if (bufferTypes.stream === true) pushOfUsage(buffers, StreamDrawUsage, results);
  return results;
}

function pushOfUsage(buffers: ReadonlyMap<string, BufferLike>, drawUsage: DrawUsageType, into: BufferLike[]): void {
  for (const buffer of buffers.values()) {
    if (buffer.usage === drawUsage) into.push(buffer);
  }
}
