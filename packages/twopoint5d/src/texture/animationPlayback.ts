import type {AnimationPlayback} from './FrameBasedAnimations.js';

// the playbacks FrameBasedAnimations#add() and AsepriteJson.parse() take; a module of its own, so
// that the checks of a catalog (checkTextureStoreData.ts) and of an art track
// (stage-art/artTrack.ts) read them without loading FrameBasedAnimations.ts and the atlas code
// behind it. Not in public-api.ts
export const ANIMATION_PLAYBACKS: readonly AnimationPlayback[] = ['loop', 'once', 'pingpong'];

export const isAnimationPlayback = (value: unknown): value is AnimationPlayback =>
  ANIMATION_PLAYBACKS.includes(value as AnimationPlayback);
