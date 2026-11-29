---
id: vertex-object-meshes
title: Geometries and meshes of vertex objects
topic: vertex-objects
since: 0.13.0
exports:
  - VertexObjects
  - VertexObjectGeometry
  - InstancedVertexObjectGeometry
  - VOBufferGeometry
  - InstancedVOBufferGeometry
  - TouchBuffersType
  - TouchInstancedBuffersType
  - BufferLike
builds: [demo-effects]
demos: [crosses, instanced-quads, textured-quads, textured-quads-from-texture-atlas, textured-quads-from-tileset]
guide:
  - resource-lifecycle.md#1-ownership
  - resource-lifecycle.md#5-threejs-interop
combinesWith:
  - id: vertex-object-pools
    why: "The geometry builds its pool from a description, or takes one of the same capacity, and uploads what the pool marked with every `update()`."
  - id: instanced-quad-nodes
    why: "`material.positionNode = vertexByInstancePosition()` and `colorFromTextureByTexCoords()` make the node material of an instanced geometry of one's own."
variants:
  - name: Many vertices per object
    description: "`new VertexObjectGeometry(description, capacity)` draws every object of its pool with the indices of the description: three hundred crosses of twelve vertices, one draw call."
    demo: crosses
  - name: Instanced
    description: "`new InstancedVertexObjectGeometry(instanceDescription, capacity, baseDescription)`: one base quad, made once through `basePool`, drawn per object of `instancedPool`."
    demo: instanced-quads
  - name: A frame per quad
    description: "An instance attribute `texCoords` written from the frames of an atlas or a tile set, sampled by the material."
    demo: textured-quads-from-texture-atlas
  - name: Attributes out of several pools
    description: "`attachInstancedPool(name, pool)` adds the attributes of another pool to an instanced geometry; `{autoDispose: false}` leaves a pool shared with other geometries to its owner."
  - name: Buffer indices without objects
    description: "`VOBufferGeometry` and `InstancedVOBufferGeometry` over a `VOBufferPool`: the same geometry for code that writes the typed arrays itself."
---

A `VertexObjectGeometry` hands the buffers of a vertex object pool to three.js as one
`BufferGeometry`, its indices repeated per object; an `InstancedVertexObjectGeometry` pairs a base
pool, drawn once, with an instanced pool, drawn per object. `VertexObjects` is the `Mesh` that puts
either into a scene: its `update()` sets how many objects the geometry draws and uploads what the
pools marked, so a pool of ten thousand objects is one set of buffers and one draw call. An instanced
geometry draws nothing before its first `update()`.

## Good for

- A demo effect of twenty thousand quads, or of crosses no sprite kind draws, under a material
  written by hand.
- Instanced quads that read their frame out of an atlas or a tile set.
- Attributes grouped across several descriptions, or a pool shared between geometries.

## Not for

- Sprites: [FeatureSprites](../sprites/feature-sprites.md) builds this pair — geometry, pool and
  material — out of the features of a kind.

## Saves you from

A `BufferGeometry` laid out by hand from typed arrays, an index buffer repeated per object and widened
to 32 bits for a large pool, the `instanceCount` and the draw range set from the objects in use, and
the order of the disposal of a geometry, its pools and three's buffers.
