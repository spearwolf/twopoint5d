---
id: vertex-object-pools
title: Vertex object pools — create, free, sort and grow
topic: vertex-objects
since: 0.16.0
exports:
  - VertexObjectPool
  - VOBufferPool
  - VertexObjectBuffer
  - VertexObjectBuffersData
  - AttributeBuffer
  - AttributeBufferLayout
  - TypedArray
  - DrawUsageType
  - VOSortKey
  - VOSortKeyName
  - VOSortOptions
  - VOUtils
  - voBuffer
  - voIndex
demos: [crosses, instanced-quads]
guide:
  - sprites.md#uploads-static-and-dynamic-attributes
  - sprites.md#draw-order-sorting-the-sprites
  - resource-lifecycle.md#1-ownership
  - resource-lifecycle.md#3-after-dispose
combinesWith:
  - id: vertex-object-meshes
    why: "A geometry hands the buffers of its pool to three.js, and every `update()` uploads what the pool marked."
  - id: draw-order
    why: "`sortBy()` and `sortByViewDepth()` of a sprite mesh sort the pool behind it, and so the draw order of its sprites."
  - id: vertex-object-descriptions
    why: "The description a pool is built on decides how its buffers go up: the `usage` of an attribute is the draw usage of its buffer, and `autoTouch` whether every `update()` uploads it or only a `touchVO()` does."
variants:
  - name: Sorted by a key
    description: "`pool.sortBy('y')` by a value property read straight from the buffer, a key function, or `sortByKeys(keys)`: a stable order, the slots that moved marked for upload."
  - name: Grown into a new geometry
    description: "A pool of twice the capacity on the same descriptor and `adoptVOs(old)`: every object keeps its identity, its values and its slot."
  - name: Filled in bulk
    description: "`createFromAttributes({position, …})` writes the next free slots from arrays, without an object per slot."
  - name: Across a worker
    description: "`toBuffersData({copy: true})` hands out the typed arrays for a transfer, and a pool of the same capacity takes them in."
  - name: Without objects
    description: "A `VOBufferPool` allocates and owns the buffers and hands out slot indices, the layer below the typed objects."
---

A `VertexObjectPool` allocates the typed arrays of a whole pool once and hands out vertex objects
whose accessors write into their slot of them: `createVO()` answers the next free one, `freeVO()`
moves the last object into the slot it frees, so the objects in use always fill the front of the
buffers. A generated setter marks nothing — a static attribute changed after the first upload goes
up after `touchVO()`, a dynamic one with every `update()`. A pool sorts its objects by a key, and one
that runs full hands its objects over to a larger pool.

## Good for

- Thousands of objects of one shape created and freed while the game runs, without an allocation
  per object.
- Objects drawn back to front, or sorted by `y` for a top-down view.
- A pool that has to grow behind a geometry, its objects kept as the same handles.
- The data of a pool built in a worker and handed to the page.

## Not for

- Sprites: [FeatureSprites](../sprites/feature-sprites.md) holds the pool of a kind, its uploads,
  its sort and its growth with `grow: true`.

## Saves you from

A free list over typed arrays that keeps the objects in use at the front, upload marks that send only
the slots written, a stable sort that moves whole objects through every buffer, and an object handle
that follows its slot through a free or a sort.
