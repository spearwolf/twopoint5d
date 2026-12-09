import {defineSprite, type SpriteKind} from '../sprites/defineSprite.js';
import {AtlasFrame, type AtlasFrameApi} from '../sprites/features/AtlasFrame.js';
import {BillboardPlacement} from '../sprites/features/BillboardPlacement.js';
import {Fade, type FadeApi} from '../sprites/features/Fade.js';
import {InstancePosition, type InstancePositionApi} from '../sprites/features/InstancePosition.js';
import {QuadSize, type QuadSizeApi} from '../sprites/features/QuadSize.js';
import {Rotation, type RotationApi} from '../sprites/features/Rotation.js';
import {TextureColor} from '../sprites/features/TextureColor.js';
import {Tint, type TintApi} from '../sprites/features/Tint.js';
import {QuadBase} from '../sprites/SpriteBase.js';

/**
 * The sprite of a particle: where it stands, its size, turn, frame, tint and fade. The emitter writes
 * its buffers itself and hands out no sprite; the type names what its mesh holds.
 */
export type ParticleSpriteApi = InstancePositionApi & QuadSizeApi & RotationApi & AtlasFrameApi & TintApi & FadeApi;

/** @internal The kind of the mesh of every emitter: billboards, built once. */
export const ParticleKind = defineSprite({
  base: QuadBase,
  features: [InstancePosition, BillboardPlacement, QuadSize, Rotation, AtlasFrame, TextureColor, Tint, Fade],
}) as SpriteKind<ParticleSpriteApi>;
