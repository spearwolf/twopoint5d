---
id: texture-classes
title: Texture classes — how a texture is read
topic: textures
since: 0.22.0
exports: [TextureOptionClasses, isTextureOptionClass]
builds: [boomer-shooter]
demos: [platformer, display-minimal]
guide:
  - textures.md#texture-classes
  - textures.md#texture-classes-in-a-catalog
  - display.md#what-keeps-pixel-art-crisp
  - sprites.md#atlas-frames-on-meshes-of-ones-own
combinesWith:
  - id: display
    why: "With a `pixelZoom` on the display and `nearest` on every texture of the art, pixel art stays crisp: whole device pixels per pixel of the art, and no texel blurred into its neighbour."
  - id: texture-store
    why: "A catalog names the classes per item behind its `defaultTextureClasses`, so the json that names an image also says how it is read."
  - id: atlas-frames-on-meshes
    why: "In an atlas whose packer pads or extrudes its frames, `mag-nearest` with mipmaps keeps a frame pixel-sharp up close and calm far away."
  - id: feature-sprites
    why: "A `colorMap` of the sprites takes `nearest` and `srgb` and leaves `flipy` out: every atlas of the library is read with `flipY = false`, and with `flipy` every frame is read from the wrong place."
  - id: palette-swap
    why: "A palette swap matches exact colours: `nearest` on the art and on the palette, a texture of data, keeps every texel at its colour."
  - id: texture-factory
    why: "`getOptions()` of a factory answers the `TextureOptions` a set of classes adds up to without building anything; the default of a factory is `nearest`, and a class of the call, `linear` for example, overrules it."
variants:
  - name: Pixel art
    description: "`nearest` and `srgb` for every image of the art."
    demo: platformer
  - name: A texture for a mesh of three.js
    description: "`flipy` beside the defaults; a texture for sprites leaves it out, as every atlas of the library is read with `flipY = false`."
    demo: display-minimal
  - name: A floor at a grazing angle
    description: "`repeat` and `anisotropy` beside the filter."
  - name: A texture of data
    description: "`nearest` and `no-mipmaps` for ids, a palette or a lookup table."
handRolled:
  - pattern: '=\s*RepeatWrapping\b|\.(colorSpace|magFilter|minFilter)\s*=[^=]'
    says: texture options set by hand — a canvas texture takes the classes too
    hit: 'map.wrapS = map.wrapT = RepeatWrapping;'
    miss: 'import {RepeatWrapping, SRGBColorSpace} from ''three'';'
---

A texture class is the name of a setting of a three.js texture — `nearest`, `linear`, `srgb`,
`flipy`, `repeat`, `anisotropy`, `no-mipmaps` and their narrower forms. A `TextureFactory` applies
the classes it is given, and a `TextureStore` catalog names them per item; where two classes write
the same option, the narrower one has the last word.

## Good for

- Pixel art that stays crisp: `nearest` on every texture of the art.
- Colours that come out as painted: `srgb` on every colour map, which three.js leaves without a
  colour space otherwise.
- A floor or a road tiled along both axes and sharp at a grazing angle.
- A palette or a lookup table read texel for texel, without mip levels that only take memory.
- A canvas drawn at run time — a font page, a HUD, a gradient —: `TextureFactory#create()` takes an
  image, a canvas or a video, and the classes of the call apply to each alike.

## Not for

- One frame of an atlas repeated on a surface: a wrap class reads beyond the whole image, the
  frame repeats within its bounds through [Atlas frames on meshes](atlas-frames-on-meshes.md).
- An option no class names: the `defaultOptions` of [the texture factory](texture-factory.md).

## Saves you from

`magFilter`, `minFilter`, `colorSpace`, `wrapS`, `wrapT`, `flipY` and `generateMipmaps` set by hand
on every texture, an anisotropy capped at the maximum of the renderer, and a rule for which setting
wins when the defaults of a catalog meet the classes of an item.
