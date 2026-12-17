import {defineSprite} from '../defineSprite.js';
import {InstancePosition} from '../features/InstancePosition.js';
import {Yaw} from '../features/Yaw.js';
import {gridBase} from '../GridBase.js';
import {ImpostorColor} from './ImpostorColor.js';
import {ImpostorLight} from './ImpostorLight.js';
import {ImpostorPlacement} from './ImpostorPlacement.js';
import {ImpostorScale} from './ImpostorScale.js';
import {ImpostorSurface} from './ImpostorSurface.js';
import {ImpostorView} from './ImpostorView.js';

/**
 * Sprites that show a 3D object from every side of the upper hemisphere, each blended from three
 * pictures of one sheet. The strip of eight bands is the base a cut to the content moves.
 *
 * @internal
 */
export const ImpostorSpriteKind = defineSprite({
  base: gridBase({columns: 1, rows: 8}),
  features: [
    InstancePosition,
    Yaw,
    ImpostorScale,
    ImpostorView,
    ImpostorSurface,
    ImpostorPlacement,
    ImpostorColor,
    ImpostorLight,
  ],
});
