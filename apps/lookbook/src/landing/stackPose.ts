// The pose of the layer stack on the landing page (docs/superpowers/specs/2026-12-01-landing-page-design.md,
// §3.1): where the pointer, a swipe and the idle sway turn the four planes, with the values of board D.
// Angles in degrees: `ry` turns the stack about its vertical axis, `rx` tilts it about the horizontal
// one, as CSS `rotateX(rx) rotateY(ry)` turned the planes of the board.

/** A turn of the stack, in degrees. */
export interface StackPose {
  ry: number;
  rx: number;
}

/** One plane of the stack: the file its art comes from, and its depth in artwork pixels, back to front. */
export interface StackLayer {
  file: string;
  z: number;
}

/** The four planes, back to front, as their labels name them. */
export const LAYERS: readonly StackLayer[] = [
  {file: 'sky.png', z: -210},
  {file: 'city-far.png', z: -120},
  {file: 'city-near.png', z: -30},
  {file: 'critter.aseprite', z: 70},
];

/**
 * The pose the pointer asks for at `px`, `py`, each 0 … 1 across the box from its top left: the left
 * edge turns the stack 85° away, the right edge 10° towards the visitor; the top tilts it 28° back,
 * the bottom 12° forward.
 */
export function poseFromPointer(px: number, py: number): StackPose {
  return {ry: -85 + px * 95, rx: 28 - py * 40};
}

/** The pose of the idle sway `t` seconds in: ry 38° ± 24° away, rx 8° ± 6°, at two slow rates. */
export function swayAt(t: number): StackPose {
  return {ry: -38 + Math.sin(0.7 * t) * 24, rx: 8 + Math.sin(0.45 * t) * 6};
}

/**
 * Whether a touch that has moved `dx`, `dy` CSS pixels turns the stack: once it has run more than 8
 * pixels across, and more across than down. Anything else is left to the scroll of the page.
 */
export function swipeTurns(dx: number, dy: number): boolean {
  return Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy);
}

/**
 * Whether the idle sway drives the stack at `now`: not while a mouse hovers the canvas — it holds
 * the hover pose however long it rests — and otherwise once `idle` seconds have passed since
 * `lastInput`. A touch has no hover: it hovers nothing, and its last input counts as before.
 */
export function swayTakesOver(now: number, lastInput: number, hovering: boolean, idle: number): boolean {
  return !hovering && now - lastInput >= idle;
}
