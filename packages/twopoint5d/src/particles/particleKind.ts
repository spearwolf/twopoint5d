import {add, mul} from 'three/tsl';
import {cameraRightLocal, cameraUpLocal} from '../sprites/cameraNodes.js';
import {defineSprite, type SpriteKind} from '../sprites/defineSprite.js';
import {AtlasFrame, type AtlasFrameApi} from '../sprites/features/AtlasFrame.js';
import {Emissive, type EmissiveApi} from '../sprites/features/Emissive.js';
import {Fade, type FadeApi} from '../sprites/features/Fade.js';
import {InstancePosition, type InstancePositionApi} from '../sprites/features/InstancePosition.js';
import {QuadSize, type QuadSizeApi} from '../sprites/features/QuadSize.js';
import {Rotation, type RotationApi} from '../sprites/features/Rotation.js';
import {TextureColor} from '../sprites/features/TextureColor.js';
import {Tint, type TintApi} from '../sprites/features/Tint.js';
import {QuadBase} from '../sprites/SpriteBase.js';
import {defineFeature} from '../sprites/SpriteFeature.js';

/**
 * The sprite of a particle: where it stands, its size, turn, frame, tint, fade and emission. The emitter writes
 * its buffers itself and hands out no sprite; the type names what its mesh holds.
 */
export type ParticleSpriteApi = InstancePositionApi & QuadSizeApi & RotationApi & AtlasFrameApi & TintApi & FadeApi & EmissiveApi;

/**
 * @internal Lays the sprite into the plane of the view at its instance position: the x and y of the
 * local vertex go onto the right and up axes of the camera, in the local space of the mesh. Unlike
 * `BillboardPlacement`, which turns each sprite towards the position of the camera, every particle
 * lies parallel to the picture — on a 2D stage flat in its plane, upright, wherever it stands; in 3D
 * none turns edge-on as the camera passes close by.
 */
export const ViewPlacement = defineFeature({
  name: 'viewPlacement',
  requires: ['instancePosition'],
  placement: (local, {attribute}) =>
    add(attribute<'vec3'>('instancePosition'), add(mul(cameraRightLocal(), local.x), mul(cameraUpLocal(), local.y))),
});

/** @internal The kind of the mesh of every emitter: sprites in the plane of the view, built once. */
export const ParticleKind = defineSprite({
  base: QuadBase,
  features: [InstancePosition, ViewPlacement, QuadSize, Rotation, AtlasFrame, TextureColor, Tint, Fade, Emissive],
}) as SpriteKind<ParticleSpriteApi>;
