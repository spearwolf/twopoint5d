import {float} from 'three/tsl';
import {definePass} from '../passes/definePass.js';
import {ShadowPass} from '../passes/passPresets.js';
import {PlanarShadow} from '../passes/PlanarShadow.js';
import {ShadowMask} from '../passes/ShadowMask.js';
import {defineFeature, FrameOrder} from '../SpriteFeature.js';
import {IMPOSTOR_UNIFORMS, impostorFrame, impostorIn} from './impostorNodes.js';
import {IMPOSTOR_ALPHA_TEST} from './ImpostorSheet.js';

// the normal is worked out in FrameOrder.Surface, and taken out after it
const AFTER_SURFACE = FrameOrder.Surface + 50;

// what a pass drops without an alpha test of its own, as FeatureSpritesMaterial does: the shadow is drawn
// with the alpha of shadowColor, which the alpha test of the sheet would throw away
const SHADOW_ALPHA_TEST = 0.001;

/**
 * The frame of an impostor as the light `shadowLight` of `PlanarShadow` sees it: the pictures of the
 * direction towards the light, on a quad across it, so that the shadow `PlanarShadow` projects is the
 * outline of the object as the light sees it, turned by the `yaw` of the sprite as the object is. The
 * size on the screen and with it the mip level and the cut far away stay those the camera sees, whose
 * pixels are drawn. A frame stage after `FrameOrder.Surface` takes the normal out of the frame, so that a
 * light of the kind leaves the colour as it is.
 */
export const ImpostorLightView = defineFeature({
  name: 'impostorLightView',
  requires: ['instancePosition', 'yaw', 'impostorScale', 'planarShadow'],
  uniforms: IMPOSTOR_UNIFORMS,
  frame: (ctx) => impostorFrame(ctx, ctx.uniform<'vec4'>('shadowLight')),
  frameStage: {
    order: AFTER_SURFACE,
    transform: (frame) => {
      const {normal: _normal, ...impostor} = impostorIn(frame, 'ImpostorLightView');
      return {...frame, impostor};
    },
  },
});

/**
 * The planar shadow of an impostor: {@link ShadowPass} with the frame of {@link ImpostorLightView} in the
 * place of that of `ImpostorView`, and the placement of the sprites, so the object throws the shadow the
 * light sees, from its foot, whatever the camera sees. Named `shadow`, with the uniforms and the hook of
 * `ShadowPass`. Its material tests the coverage of `ImpostorColor` against the alpha test of the sheet.
 */
export const ImpostorShadowPass = definePass({
  ...ShadowPass,
  features: [ImpostorLightView, PlanarShadow, ShadowMask],
  without: ['impostorView'],
  material: {...ShadowPass.material, alphaTest: IMPOSTOR_ALPHA_TEST, alphaTestNode: float(SHADOW_ALPHA_TEST)},
});
