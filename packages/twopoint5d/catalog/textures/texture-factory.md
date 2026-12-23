---
id: texture-factory
title: The texture factory — one texture at a time
topic: textures
since: 0.21.0
exports: [TextureFactory, TextureOptions, TextureLoadOptions, TextureSource]
assets: [single-image]
demos: [display-minimal, stage-projections]
guide:
  - textures.md#texturefactory-one-texture-at-a-time
  - textures.md#texture-classes
combinesWith:
  - id: texture-classes
    why: "The default classes of the factory line up ahead of the classes of each call: `new TextureFactory(renderer, ['nearest', 'srgb'])` and one `'linear'` for the canvas that is to read smoothly."
  - id: bitmap-fonts
    why: "A bitmap font is plain data and leaves its page to the caller: one `loadAsync()` with `nearest` and `srgb` and without `flipy`, as every atlas of the library is read upright, is the texture to own and dispose."
variants:
  - name: An image from a url
    description: "`load()` of a url hands back an empty texture at once, which fills itself in; `loadAsync()` resolves with the texture or rejects."
    demo: display-minimal
  - name: A canvas, an image or a video at hand
    description: "`create()` builds the texture of it, with the classes it is given."
  - name: Classes on a texture there is
    description: "`update()` applies the classes and answers the texture."
handRolled:
  - pattern: '\bnew\s+(?:THREE\.)?TextureLoader\b'
    says: textures loaded by hand
    hit: 'const loader = new THREE.TextureLoader();'
    miss: 'const factory = new TextureFactory(renderer, [''nearest'']);'
---

A `TextureFactory` builds three.js textures one at a time — of an image, a canvas or a video, or
loaded from a url — and applies the texture classes it is given and its own defaults to each. What
it builds is yours: it keeps no reference, and whoever called it disposes the texture.

## Good for

- A single image for a mesh or a `Sprite` of three.js: `flipy` beside the defaults, and the
  texture is ready to hand over.
- A canvas drawn by hand, turned into a texture read with the right filter and colour space.
- A scene with a few textures whose lifetime the scene decides anyway.

## Not for

- A set of images shared between scenes and released together: [The texture
  store](texture-store.md).
- An atlas, a tile set or an animation out of a json: [The texture store](texture-store.md) builds
  them with the texture; by hand, [TexturePacker atlases](texturepacker-atlas.md) and [Tile
  sets](tile-sets.md).

## Saves you from

A `TextureLoader` whose texture is configured once the image is there, filters, colour space, wrap
and `flipY` written per texture, and an anisotropy capped at what the renderer offers at that
moment.
