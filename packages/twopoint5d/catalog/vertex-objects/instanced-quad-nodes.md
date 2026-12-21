---
id: instanced-quad-nodes
title: Shader nodes for instanced quads of one's own
topic: vertex-objects
since: 0.22.0
exports: [vertexByInstancePosition, billboardVertexByInstancePosition, colorFromTextureByTexCoords, texCoordsFromIndex]
demos: [instanced-quads, textured-quads, textured-quads-from-texture-atlas, textured-quads-from-tileset]
combinesWith:
  - id: vertex-object-meshes
    why: "The nodes make the material of an `InstancedVertexObjectGeometry` of one's own in a `VertexObjects` mesh: `positionNode` and `colorNode` over its instance attributes."
  - id: texture-atlas
    why: "The `getTexCoords()` of a frame and its diagonal flip, written per instance, are what `colorFromTextureByTexCoords()` samples in a material of one's own — turned TexturePacker frames included."
  - id: vertex-object-descriptions
    why: "A base description of the quad, drawn once, and an instance description with `vertexCount: 1` make the instanced geometry the nodes read: the `position` of the base, moved and sized by each instance."
variants:
  - name: Quads at their positions
    description: "`material.positionNode = vertexByInstancePosition({scale})`: the base quad scaled and moved per instance."
    demo: instanced-quads
  - name: A frame per quad
    description: "`colorFromTextureByTexCoords()` with `flipDiagonal` samples the `texCoords` of each instance."
    demo: textured-quads-from-texture-atlas
  - name: Quads that face the camera
    description: "`billboardVertexByInstancePosition()` turns each quad about its position towards the camera."
---

Four TSL functions for a node material over instanced vertex objects of one's own: a vertex placed
at its instance position — scaled, or turned to face the camera —, a texture sampled at the
`texCoords` of a frame, and the uv of the n-th texel of a data texture. By default they read the
attributes under the names the sprites use — `position`, `instancePosition`, `quadSize`,
`texCoords`.

## Good for

- Instanced quads out of vertex object descriptions of one's own, under a material written by hand.
- A frame of an atlas per instance in such a material, turned frames included.
- A table of values in a data texture, read by index in a node graph.

## Not for

- Sprites: [FeatureSprites](../sprites/feature-sprites.md) builds the material out of the features
  of a kind.
- A frame that repeats, or keeps its trim, on a mesh of one's own: [Atlas frames on
  meshes](../textures/atlas-frames-on-meshes.md).

## Saves you from

The add and multiply of an instanced vertex, a billboard's right and up built from the look to the
camera position and the camera's up in the local space of the mesh, the lookup of a frame with its
diagonal flip, and an integer column and row per texel index, where a float modulo picks the
neighbouring texel at a width that is no power of two.
