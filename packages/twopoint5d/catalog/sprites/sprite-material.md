---
id: sprite-material
title: The sprite material — textures, uniforms and rebuilds
topic: sprites
since: 0.23.0
exports: [FeatureSpritesMaterial, FeatureSpritesMaterialParameters, SpriteResources, SpriteResourcesOptions, SpriteUniformNode]
demos: [animated-sprites]
guide:
  - sprites.md#the-material-textures-uniforms-and-rebuilds
  - sprites.md#featuresprites
  - sprites.md#presets
combinesWith:
  - id: feature-sprites
    why: "The mesh builds the material from its `textures`, `uniforms` and `placement`, or takes one handed in as `material`, which then stays the page's."
  - id: frame-based-animations
    why: "The `animsMap` a `FrameBasedAnimations` bakes is a texture of the material, and one `setUniform('time', now)` a frame plays every animation of the mesh — a write that builds nothing."
  - id: texture-color
    why: "The `colorMap` that `TextureColor` samples is a texture of the material: another image of the same kind takes its place without a rebuild."
variants:
  - name: Built by the mesh
    description: "`textures` and `uniforms` on `new FeatureSprites()`; the mesh passes `setTexture()` and `setUniform()` on."
  - name: A material handed in
    description: "`new FeatureSpritesMaterial(kind, {textures, …})` handed to the mesh as `material`, its `time` written by the page."
    demo: animated-sprites
  - name: Resources shared
    description: "`resources` builds a material on the uniforms and textures of another, as the picker builds its pick material."
---

`FeatureSpritesMaterial` folds the pipeline of a kind into one node material and holds the textures
and uniforms its features declare, by name. A uniform is read at run time, so a write builds
nothing; a texture of the same kind as the one set — alike in colour space, type, format and
filters — takes its place without a rebuild, and only a texture of another kind builds the shaders
anew.

## Good for

- A time, a wind or a colour shift written every frame with `setUniform()`.
- Art swapped while the game runs — another sheet, a recoloured atlas — without a shader rebuild.
- Two meshes of one kind with textures of the same kind: one shader source, the second out of the
  renderer's caches.
- A material of one's own in the `material` slot of a mesh, drawn with the uniforms and textures of
  its sprites.

## Not for

- Textures of different kinds alternated every frame — a nearest one, then a linear one: each
  change builds the graphs anew; two meshes, one per kind of texture.
- A value per sprite: a uniform holds for every sprite of the material — an attribute, as
  [Tint](../sprite-features/tint.md) or [Fade](../sprite-features/fade-and-flash.md) bring one.

## Saves you from

A node material with a `positionNode` and a `colorNode` assembled from every feature, uniform nodes
kept by name, a rule for when a new texture needs a new shader and when not, and a feature left out
of the graph until its texture has an image with measures.
