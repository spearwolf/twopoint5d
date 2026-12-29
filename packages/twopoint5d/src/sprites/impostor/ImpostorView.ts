import {defineFeature} from '../SpriteFeature.js';
import {cameraEyeLocal} from '../cameraNodes.js';
import {IMPOSTOR_UNIFORMS, impostorFrame} from './impostorNodes.js';

/**
 * The frame of an impostor as the camera sees it: the three pictures of the sheet around the
 * direction to the camera with their weights, and the quad across that direction. A camera below the
 * horizon sees the pictures of the horizon, on a quad that stands upright.
 */
export const ImpostorView = defineFeature({
  name: 'impostorView',
  requires: ['instancePosition', 'yaw', 'impostorScale'],
  uniforms: IMPOSTOR_UNIFORMS,
  frame: (ctx) => impostorFrame(ctx, cameraEyeLocal()),
});
