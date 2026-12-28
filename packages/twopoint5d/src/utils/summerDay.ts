import {Color, Vector3} from 'three/webgpu';

/** The light every block of a scene starts out with, so that they match before a page says anything. */

/** Towards the sun, of length 1. */
export const SUMMER_SUN: Readonly<Vector3> = /* @__PURE__ */ new Vector3(-0.4, 1, -0.3).normalize();
/** The light of the sun, brighter than white. */
export const SUMMER_SUNLIGHT: Color = /* @__PURE__ */ new Color(1.16, 1.08, 0.86);
/** The light that is left in the shade. */
export const SUMMER_SHADE: Color = /* @__PURE__ */ new Color(0.38, 0.56, 0.72);
