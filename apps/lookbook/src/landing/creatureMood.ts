// What the faces of the creatures share, as plain data and numbers: the beats a layer of a face is shown by, and
// where an eye looks when no pointer leads it. The beats of each are in beastMood.ts and gulperMood.ts.

/** A cell of the `face.json` of a creature, and how many seconds it is shown. */
export type Beat = readonly [cell: string, seconds: number];

/** How long the clip `boo` of a creature runs, in seconds. */
export const BOO_SECONDS = 2.4;

export const secondsOf = (beats: readonly Beat[]): number => beats.reduce((sum, [, seconds]) => sum + seconds, 0);

/** Where the eye looks, from -1 to 1 to the right and up, within a circle. */
export type Gaze = {x: number; y: number};

/** Seconds the eye rests on a place before it jumps to the next. */
const REST = 1.3;

/** A number from 0 to 1 that belongs to `n`, the same on every visit. */
const chance = (n: number): number => {
  const x = Math.sin(n * 127.1 + 11.7) * 43758.5453;
  return x - Math.floor(x);
};

/** The gaze without a pointer, `seconds` into the scene: it jumps from place to place, every third time at the viewer. */
export function wanderingGaze(seconds: number, out: Gaze): Gaze {
  const jump = Math.floor(seconds / REST);
  const angle = chance(jump) * Math.PI * 2;
  const far = jump % 3 === 0 ? 0 : 0.45 + 0.55 * chance(jump + 0.5);
  out.x = Math.cos(angle) * far;
  out.y = Math.sin(angle) * far * 0.6;
  return out;
}

/** The gaze at a place `dx` to the right of the eye and `dy` above it; from `reach` on it looks as far aside as it can. */
export function gazeAt(dx: number, dy: number, reach: number, out: Gaze): Gaze {
  const scale = 1 / Math.max(reach, Math.hypot(dx, dy));
  out.x = dx * scale;
  out.y = dy * scale;
  return out;
}
