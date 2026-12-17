import {defineSprite} from '../defineSprite.js';
import {InstancePosition} from '../features/InstancePosition.js';
import {Yaw} from '../features/Yaw.js';
import {gridBase} from '../GridBase.js';
import {ImpostorColor} from './ImpostorColor.js';
import {ImpostorHull} from './ImpostorHull.js';
import {ImpostorLight} from './ImpostorLight.js';
import {ImpostorPlacement} from './ImpostorPlacement.js';
import {ImpostorScale} from './ImpostorScale.js';
import {ImpostorSurface} from './ImpostorSurface.js';
import {ImpostorView} from './ImpostorView.js';

/**
 * Sprites that show a 3D object from every side of the upper hemisphere, each blended from three
 * pictures of one sheet of `bakeImpostor()`: `new FeatureSprites(ImpostorSpriteKind, {...sheet.options})`.
 * A sprite has a `position`, where the origin of the object stands, a `yaw` and a `scale`. Drawn as a strip
 * cut to the content of its pictures, opaque, cut out by the alpha test, and lit by the uniforms of
 * `impostorLight()`.
 *
 * Set a uniform with `setUniform()` or `bindUniform()` once the sprites are built: `uniforms` beside
 * `...sheet.options` takes the place of the ones that describe the sheet.
 */
export const ImpostorSpriteKind = defineSprite({
  base: gridBase({columns: 1, rows: 8}),
  features: [
    InstancePosition,
    Yaw,
    ImpostorScale,
    ImpostorView,
    ImpostorHull,
    ImpostorSurface,
    ImpostorPlacement,
    ImpostorColor,
    ImpostorLight,
  ],
});
