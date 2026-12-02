// The camera of the layer stack on the landing page and the framing of a narrow box
// (docs/superpowers/specs/2026-12-01-landing-page-design.md, §3.1): where the camera stands for a
// pose, where a point of the stack shows on the canvas, and how far the picture pans on a box too
// narrow for the whole turned stack. The still of the stack (landing.css, `.stack-box > img`) pans by
// the same rule, so the measures of its middle pose are exported for the stylesheet.
//
// The world is in artwork pixels, `y` up. The plane of the projection is the critter's plane, z 70
// of the labels, so the critter's plane seen face-on shows at pixel zoom 2 exactly and every plane
// behind it smaller. The camera orbits the point z 0 of the labels, as the planes of board D turned
// about the plane of their CSS box.
import {Euler, Quaternion, Vector3} from 'three/webgpu';
import {LAYERS, type StackPose, swayAt} from './stackPose.js';

// every layer is 160 × 108 artwork pixels (apps/lookbook/assets-src/README.md, landing)
export const PLANE = {width: 160, height: 108};
// the critter's plane, the front one: the plane of the projection
export const FRONT_Z = LAYERS[LAYERS.length - 1]!.z;
// art pixel per CSS pixel on the front plane seen face-on; everything behind it shows smaller
export const ZOOM = 2;
// from the camera to the point it turns about, z 0 of the labels, in artwork pixels. 1000 keeps the
// size of the sky against the front plane, face-on, at 0.77 — board D's 900 px on 250-px planes made
// 0.75 —, and keeps the camera in front of the critter's plane at the far turn of 85° tilted by 28°
export const CAMERA_DISTANCE = 1000;
const DEG = Math.PI / 180;

// the critter on the front plane: where its feet stand, in pixels of the plane, y down, on the top
// of the pink ground along the bottom of the plane (board D: a quarter of the plane's height)
export const GROUND = {height: 16, color: '#ff3d8b'};
export const CRITTER_FEET = [72, PLANE.height - GROUND.height] as const;

const turn = new Euler(0, 0, 0, 'XYZ');

/**
 * Places a camera for `pose`: it orbits the point z 0 of the labels at CAMERA_DISTANCE, by the inverse
 * of the turn the pose gives the stack, as CSS `rotateX(rx) rotateY(ry)` turned the planes of the board.
 */
export function orbitCamera(pose: StackPose, position: Vector3, quaternion: Quaternion): void {
  turn.set(-pose.rx * DEG, pose.ry * DEG, 0);
  quaternion.setFromEuler(turn).invert();
  position.set(0, 0, CAMERA_DISTANCE).applyQuaternion(quaternion);
  position.z -= FRONT_Z;
}

const seenAt = new Vector3();
const seenFrom = new Quaternion();

/**
 * How far right of the middle of the canvas, in CSS pixels, `point` shows under `pose`: the same at
 * every size of the box, as the projection draws the front plane at a fixed zoom. Allocates nothing.
 */
export function cssOffsetX(point: Vector3, pose: StackPose): number {
  orbitCamera(pose, seenAt, seenFrom);
  seenAt.subVectors(point, seenAt).applyQuaternion(seenFrom.invert());
  return (ZOOM * (CAMERA_DISTANCE - FRONT_Z) * seenAt.x) / -seenAt.z;
}

// The framing of a narrow box. The turned stack is wider than a phone: in the middle pose of the
// sway it spans about 530 CSS pixels, and with the picture centred on the point the camera turns
// about, the back planes bleed off the right edge, the moon with them. On a box too narrow for the
// middle pose to show the moon, the picture pans left by as much as brings the right edge of the
// moon's disc (column 129 of sky.png, its centre on row 31) into the box, as far as the critter's left
// edge stays in it — the critter leans furthest left in its first wobble frame, opaque from column 1
// of its canvas. A box narrower than the span from the one edge to the other — a 390-px phone's, by
// a few pixels — cannot hold both: the picture centres that span, and each edge loses the same few
// pixels. The pan follows the pose, so the moon stays in view as far as the critter allows over the
// whole sway. A box that shows the moon in the middle pose, the desktop's, is not panned.
const MOON_EDGE = new Vector3(130 - PLANE.width / 2, PLANE.height / 2 - 31.5, LAYERS[0]!.z - FRONT_Z);
const CRITTER_EDGE = new Vector3(CRITTER_FEET[0] - 16 + 1 - PLANE.width / 2, PLANE.height / 2 - (CRITTER_FEET[1] - 16), 0);
const MOON_EDGE_MIDDLE = cssOffsetX(MOON_EDGE, swayAt(0));
// CSS pixels kept between either edge and the edge of the canvas
const FRAMING_MARGIN = 4;

/** How far the picture pans left under `pose` on a box `width` CSS pixels wide, in whole CSS pixels. */
export function framingShift(width: number, pose: StackPose): number {
  if (MOON_EDGE_MIDDLE <= width / 2 - FRAMING_MARGIN) return 0;
  const moon = cssOffsetX(MOON_EDGE, pose);
  // the pan that brings the moon in, and the one that centres the span from the critter to the moon:
  // the first while the box holds the span, the second once it does not
  const need = moon - (width / 2 - FRAMING_MARGIN);
  const centred = (moon + cssOffsetX(CRITTER_EDGE, pose)) / 2;
  return Math.round(Math.max(0, Math.min(need, centred)));
}

/**
 * The pan of the still, the middle pose of the sway, in the terms of landing.css: on a box `w` CSS
 * pixels wide it pans by `clamp(0px, moonReach - w / 2, narrowShift)`. Whole CSS pixels.
 */
export const STILL_FRAMING = {
  moonReach: Math.round(MOON_EDGE_MIDDLE + FRAMING_MARGIN),
  narrowShift: Math.round((MOON_EDGE_MIDDLE + cssOffsetX(CRITTER_EDGE, swayAt(0))) / 2),
} as const;
