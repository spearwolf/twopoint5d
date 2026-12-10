// A texture resource is one of three shapes on a common base: the base lives in
// `textureResourceBase.ts`, each shape in a module of its own. This module brings the four together,
// and the rest of the library imports them from here — besides this module, only the modules of the
// shapes import the base directly. It hands the base the classes of its shapes, which
// `TextureResource.fromImage()`, `fromTileSet()` and `fromAtlas()` build: they extend the base, so
// the base cannot import them.
//
// That handover happens as this module loads, so `sideEffects` of `package.json` names this module:
// a bundler may otherwise skip a module that only re-exports, and the call with it.

import {AtlasTextureResource} from './AtlasTextureResource.js';
import {ImageTextureResource} from './ImageTextureResource.js';
import {TileSetTextureResource} from './TileSetTextureResource.js';
import {setShapeClasses} from './textureResourceBase.js';

setShapeClasses({image: ImageTextureResource, tileset: TileSetTextureResource, atlas: AtlasTextureResource});

export {AtlasTextureResource, ImageTextureResource, TileSetTextureResource};
export {
  type AnyTextureResource,
  TextureResource,
  type TextureResourceErrorEvent,
  TextureResourceEvents,
  type TextureResourceSubType,
  TextureResourceSubtypes,
  type TextureResourceType,
} from './textureResourceBase.js';
