---
id: texture-resource
title: A texture resource on its own
topic: textures
since: 0.17.0
exports:
  - TextureResource
  - ImageTextureResource
  - TileSetTextureResource
  - AtlasTextureResource
  - TextureResourceType
  - TextureResourceEvents
  - TextureResourceErrorEvent
assets: [single-image]
guide:
  - textures.md#a-resource-on-its-own
  - textures.md#reloading-and-swapping
  - textures.md#the-catalog
  - textures.md#errors
combinesWith:
  - id: texture-store
    why: "The store builds one resource per item and hands it out by `whenResource(id)`: a setter of the resource sends a live item to another image, and every subscriber of the store follows."
variants:
  - name: A resource without a store
    description: "`TextureResource.fromImage()`, `fromTileSet()` or `fromAtlas()`, a renderer, `activate()`, and the values arrive as retained events."
  - name: A placeholder filled later
    description: A tile set item without an `imageUrl` is built all the same, and the `imageUrl` written to its resource starts the load.
  - name: Another image for the same atlas
    description: "`overrideImageUrl` on an atlas resource loads a recoloured copy of the same layout."
---

A `TextureResource` turns one image, tile set or atlas into a texture and whatever its shape brings
— the `TileSet`, the `TextureAtlas`, the animations — and keeps them in step with its inputs: a new
url, other texture classes or a new renderer build the values anew and release the texture before.
A store builds one per item; on its own it serves the one texture that is no catalog's business.

## Good for

- A portrait or a backdrop outside the catalog that still follows a new renderer and releases its
  texture by itself.
- An item of a store sent to another image while the game runs: a level's tile set whose image is
  written once the level is picked.
- A recoloured copy of an atlas, drawn from the same json through `overrideImageUrl`.

## Not for

- Many images shared, counted and released together: [The texture store](texture-store.md).
- A texture you build and dispose yourself, with nothing to follow: [The texture
  factory](texture-factory.md).

## Saves you from

An effect that loads the image again and rebuilds the texture whenever its url, its texture classes
or the renderer change, the release of the texture it replaces, retained events that a late listener
still hears, and a load cancelled when the resource is disposed before the image arrives.
