---
id: impostors
title: Impostors — a 3D object as a sprite, seen from every side and from above
topic: sprites
since: unreleased
exports:
  - bakeImpostor
  - BakeImpostorOptions
  - ImpostorSheet
  - ImpostorSpriteOptions
  - ImpostorSpriteKind
  - ImpostorView
  - ImpostorScale
  - ImpostorScaleApi
  - ImpostorHull
  - ImpostorSurface
  - ImpostorPlacement
  - ImpostorColor
  - ImpostorLight
  - impostorLight
  - ImpostorLightOptions
  - ImpostorShade
  - ImpostorShadowPass
  - ImpostorLightView
assets: [gltf-model]
builds: [strategy-2-5d, website-visual, demo-effects]
demos: [palm-grove]
guide:
  - sprites.md#impostors-a-3d-object-as-a-sprite
  - sprites.md#a-grove-of-palms
  - sprites.md#an-impostor-or-directional-frames
  - sprites.md#baking-the-options-and-what-they-cost
  - sprites.md#the-features-of-an-impostor
  - sprites.md#the-light-on-an-impostor
  - sprites.md#the-shadow-of-an-impostor
  - sprites.md#a-forest-in-patches
  - sprites.md#the-limits-of-an-impostor
combinesWith:
  - id: impostor-field
    why: "An `ImpostorField` takes a sheet and the model it was baked from per species, and draws the impostors in chunks and the near objects as models, without a hand-over of your own."
  - id: sprite-field
    why: "A `SpriteField` draws `ImpostorSpriteKind` in chunks of the ground: a forest that is only ever seen from afar, without the models an `ImpostorField` keeps for the near trees."
  - id: uniform-bindings
    why: "`bindUniform('impostorSun', lightOf(sun))` lights the impostors by the sun that lights the meshes of the scene."
  - id: visibility
    why: "With `Visible` in a kind of one's own, the impostor of a tree the camera comes close to is hidden, and the mesh takes its place."
  - id: sprite-picking
    why: "A pick hits the trunk of a baked tree and not the empty corner beside it, from every side the camera sees it."
  - id: shadows-and-reflections
    why: "`passes: [ImpostorShadowPass]` throws the shadow of each object as the sun sees it, from its foot, whatever the camera sees."
  - id: feature-meshes
    why: "The near trees as `FeatureMeshes` and the far ones as impostors, with `InstancePosition`, `Yaw` and the `scale` of both under one attribute name: the hand-over writes the same values into the model and the sprite."
variants:
  - name: A forest that stands still
    description: "`attributeUsage: {static: ['position']}`: the trees go up to the GPU once, and a frame uploads nothing."
  - name: A forest in patches
    description: "A `SpriteField` of `ImpostorSpriteKind` cuts the forest into chunks of the ground, so that three.js leaves out what the camera does not see."
  - name: A shadow on the ground
    description: "`ImpostorShadowPass` with `shadowLight` bound to the sun that `impostorSun` follows: the outline of the object as the sun sees it, starting at its foot."
  - name: A light of one's own
    description: "`impostorLight({shade})` takes a TSL function of the colour, the normal and the direction to the sun: steps of light, a painted look, or the colour as it is."
handRolled:
  - pattern: '\b(?:[hH]emi)?[oO]ct(?:a|ahedral|ahedron)?_?(?:[eE]ncode|[dD]ecode)\w*'
    says: an octahedral map of your own
    hit: 'vec2 uv = hemiOctEncode(normalize(viewDir));'
    miss: 'const text = new TextDecoder().decode(bytes);'
---

`bakeImpostor()` draws a three.js object from many directions of the upper half of the sphere around it
into one sheet, at load time and with the renderer the page has anyway. `ImpostorSpriteKind` shows the
sheet as sprites: each blends the three pictures nearest to the direction of the camera, read at the
point of the object a pixel shows, and is lit per pixel by the normals of the object. Each sprite is cut
to what its pictures show, so that most of the empty pixels around a tree are never drawn.
Thousands of copies are one draw call, however many triangles the object has, and `ImpostorShadowPass`
throws their shadows on the ground in two more.

## Good for

- A forest, a field of rocks or a crowd of statues under a camera that circles, rises and flies over
  it.
- The trees and buildings of a strategy map under a camera the player tilts.
- The far copies of a mesh that is drawn as itself only close to the camera.

## Not for

- A camera that keeps its height, pixel art, and characters with animations: frames rendered from
  several sides, [Frames out of a table](../sprite-features/table-frame.md).
- An object the camera comes close to, or a few dozen of them: the mesh itself, or many copies as
  [Feature meshes](feature-meshes.md).
- Objects that fade or blend at their edges — smoke, glass: an impostor is cut out by its alpha test;
  [Axis billboards](axis-billboards.md) of a blended picture.
- A shadow on uneven ground: `ImpostorShadowPass` projects onto one plane.
- A reflection in a mirror or on water: no ready-made pass mirrors an impostor yet, and `ReflectionPass`
  and `BillboardReflectionPass` refuse one.

## Saves you from

A render of the object from every direction into an atlas, the octahedral map from a view direction to
the cells of that atlas, a blend of three pictures that corrects each by its depth, the normals turned
back into the space of the object, a mip level that no seam between the cells upsets, an outline
per direction that keeps the GPU off the empty part of every card, and a shadow drawn from the pictures
the sun sees rather than those the camera sees.
