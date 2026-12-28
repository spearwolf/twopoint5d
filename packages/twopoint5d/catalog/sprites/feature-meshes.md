---
id: feature-meshes
title: Feature meshes — the sprite features on your own models
topic: sprites
since: 0.29.0
exports:
  - FeatureMeshes
  - FeatureMeshesOptions
  - FeatureMeshesPart
  - defineMeshKind
  - MeshKind
  - MeshInstanceOf
  - MeshKindApiOf
  - InstanceScale
  - InstanceScaleApi
assets: [gltf-model]
builds: [strategy-2-5d, website-visual]
demos: [palm-grove]
guide:
  - sprites.md#a-forest-of-your-own-models
  - sprites.md#what-runs-on-a-mesh-kind
  - sprites.md#the-instances-their-uniforms-and-materials
combinesWith:
  - id: impostor-field
    why: "An `ImpostorField` draws the near objects of each species as a `FeatureMeshes`, picks them as the camera moves and fills each instance from the impostor it takes over from."
  - id: impostors
    why: "The near trees as `FeatureMeshes` and the far ones as impostors, with `InstancePosition`, `Yaw` and the `scale` of both under one attribute name: the hand-over writes the same values into the model and the sprite."
  - id: visibility
    why: "`instance.visible = 0` hides one model and keeps its place in the pool — the moment its impostor or another form takes over."
  - id: fade-and-flash
    why: "A flash acts on the lit colour of the model, so a hit turns a crate white even on its side away from the sun; a fade blends a model in or out where its source material is `transparent`."
  - id: dissolve
    why: "The noise of `Dissolve` lies in the model space of each part, so the parts of a tree or a crate dissolve as one pattern."
  - id: waves
    why: "A reed, a tree or a banner of your own model sways by `wave({weight: 'height'})`, weighed by the height above its foot — `'top'` is the top of an image and a mesh kind refuses it."
  - id: tint
    why: "A tint colours a model on top of its vertex colours: the `color` of `Tint` and the vertex colours of a `.glb` both stay on the geometry."
  - id: light-patches
    why: "One `LightPatches` feature darkens a model of one's own and its sprite stand-in by the same patch where they stand."
  - id: glitch
    why: "One `Glitch` feature drives a mesh kind and a sprite kind alike: a model of one's own and its sprite stand-in slip in the same bands by the same attribute."
  - id: ground-tracks
    why: "`bendByTracks()` serves a mesh kind as well: bushes, reeds and litter of your own models lean out of the way like the grass around them."
  - id: gusts
    why: "A model of your own bends from its foot by `'height'` or swings from where it hangs by `'hang'` in the gusts of a `Wind`: masts and lamp posts, banners and laundry."
handRolled:
  - pattern: '\bnew\s+(?:THREE\.)?InstancedMesh\b'
    says: instanced models of your own
    hit: 'const trees = new THREE.InstancedMesh(geometry, material, 2000);'
    miss: 'const tree = new Mesh(geometry, material);'
---

`FeatureSprites` draws your pictures, `FeatureMeshes` draws your models — with the same features. A
model of one's own — the parts of a `.glb`, or geometries built in code — is drawn many times, one draw
call per part however many copies, and every copy is a handle with the methods a sprite of the same
features has: `setPosition()`, `yaw`, `scale`, `visible`, `setColor()`. The materials of the model stay
as they are and light it; the colour features act on the lit result.

## Good for

- Many instances of one's own `.glb` models that sway, fade, flash or dissolve: a forest, a field of
  rocks, a row of lanterns.
- The near models of an impostor forest, written with the same features as the impostors far off.
- The props of a 2.5D scene — crates, barrels, fences — placed and coloured per copy.

## Not for

- A single model: a plain `Mesh` of three.js.
- Skinned characters: all copies would follow one skeleton; frames rendered from several sides,
  [Frames out of a table](../sprite-features/table-frame.md).
- Picking or raycasting an instance: the instances are placed in the shader, and the parts answer no
  ray at all.

## Saves you from

An `InstancedMesh` with an `InstancedBufferAttribute` per effect, a `positionNode` that turns and moves
every vertex by hand with its normal turned alike, and a second copy of every sprite effect — sway,
fade, flash — written on the material of the model.
