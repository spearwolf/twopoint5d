import type {SpriteKindShape} from '../SpriteFeature.js';

// by name: an import would carry the impostor into every bundle that draws a pass. The frame of ImpostorView
// is the one the camera sees, which ImpostorShadowPass leaves out
const CAMERA_VIEW = 'impostorView';

/**
 * A `checkKind` for a feature of a pass that would draw an impostor with the frame the camera sees, where
 * that frame does not fit. `does` says what the feature does, `would` what it would draw of an impostor,
 * `instead` what to do. @internal
 */
export const refuseImpostors =
  (does: string, would: string, instead: string) =>
  ({features}: SpriteKindShape): void => {
    if (!features.some(({name}) => name === CAMERA_VIEW)) return;
    throw new Error(`it ${does}, and of an impostor it would ${would} — ${instead}`);
  };
