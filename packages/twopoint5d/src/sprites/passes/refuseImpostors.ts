import type {SpriteKindShape} from '../SpriteFeature.js';

// by name: an import would carry the impostor into every bundle that draws a pass
const IMPOSTOR_PLACEMENT = 'impostorPlacement';

/**
 * A `checkKind` for the placement of a pass that places the local quad about the instance position: of an
 * impostor it would show the pictures in the wrong place. `does` says what the placement does, `would`
 * what it would draw of an impostor, `instead` names the pass to take. @internal
 */
export const refuseImpostors =
  (does: string, would: string, instead: string) =>
  ({features}: SpriteKindShape): void => {
    if (!features.some(({name}) => name === IMPOSTOR_PLACEMENT)) return;
    throw new Error(`it ${does}, and of an impostor it would ${would} — take ${instead}`);
  };
