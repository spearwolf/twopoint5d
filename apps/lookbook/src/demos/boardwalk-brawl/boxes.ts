import {type FrameBasedAnimationInfo, isAsepriteFrameData} from '@spearwolf/twopoint5d';

/** A box around a figure, in units, relative to the point it stands on; y up. */
export interface Box {
  left: number;
  right: number;
  bottom: number;
  top: number;
}

type AnimationFrame = FrameBasedAnimationInfo['frames'][number];

const asepriteData = (frame: AnimationFrame | undefined) => {
  const data = frame?.data;
  if (!isAsepriteFrameData(data)) throw new Error('boxes: the frame does not come from an Aseprite sheet');
  return data;
};

/** The pixel a figure stands on, on the untrimmed canvas of its sheet. */
const pivotOf = (frame: AnimationFrame | undefined): {x: number; y: number} => {
  const slice = asepriteData(frame).slices['pivot'];
  if (slice?.pivot == null) throw new Error('boxes: the frame has no slice "pivot" with a pivot');
  return {x: slice.bounds.x + slice.pivot.x, y: slice.bounds.y + slice.pivot.y + 1};
};

const boxOf = (
  frame: AnimationFrame | undefined,
  rect: {x: number; y: number; w: number; h: number},
  scale: number,
  mirrored: boolean,
): Box => {
  const pivot = pivotOf(frame);
  const left = (rect.x - pivot.x) * scale;
  const right = (rect.x + rect.w - pivot.x) * scale;
  return {
    left: mirrored ? -right : left,
    right: mirrored ? -left : right,
    bottom: (pivot.y - rect.y - rect.h) * scale,
    top: (pivot.y - rect.y) * scale,
  };
};

/** The body of the frame: its slice `body`. */
export function bodyBox(frame: AnimationFrame | undefined, scale: number, mirrored: boolean): Box {
  const slice = asepriteData(frame).slices['body'];
  if (slice == null) throw new Error('boxes: the frame has no slice "body"');
  return boxOf(frame, slice.bounds, scale, mirrored);
}

/**
 * What a strike reaches: from the point the figure stands on to the end of the trimmed key frame, on
 * the side it faces, and as high as the upper half of it. A longer arm in the art is a longer reach in the game.
 */
export function reachBox(frame: AnimationFrame | undefined, scale: number, mirrored: boolean): Box {
  const {spriteSourceSize} = asepriteData(frame);
  if (spriteSourceSize == null) throw new Error('boxes: the sheet is not trimmed, its frames say nothing about a reach');
  const box = boxOf(frame, spriteSourceSize, scale, mirrored);
  // the arm is in the upper half of her: the boots under a dive reach nobody
  box.bottom = (box.bottom + box.top) / 2;
  if (mirrored) box.right = 0;
  else box.left = 0;
  return box;
}

/** The index of the key frame: the one held longest. */
export function keyFrameOf({durations}: Pick<FrameBasedAnimationInfo, 'durations'>): number {
  return durations == null ? 0 : durations.indexOf(Math.max(...durations));
}

/** Whether two boxes meet, each standing at a point of the picture. */
export const boxesMeet = (a: Box, ax: number, ay: number, b: Box, bx: number, by: number): boolean =>
  ax + a.left < bx + b.right && bx + b.left < ax + a.right && ay + a.bottom < by + b.top && by + b.bottom < ay + a.top;
