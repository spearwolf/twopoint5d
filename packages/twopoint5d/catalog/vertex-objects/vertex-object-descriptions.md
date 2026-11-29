---
id: vertex-object-descriptions
title: Vertex object descriptions — objects of one's own over shared buffers
topic: vertex-objects
since: 0.22.0
exports:
  - VertexObjectDescription
  - VertexAttributeDescription
  - VertexAttributesType
  - VADescription
  - VAComponentsDescription
  - VASizeDescription
  - VAComponentsType
  - VASizeType
  - VertexAttributeMethods
  - VertexAttributeDataType
  - VertexAttributeUsageType
  - VertexObjectDescriptor
  - VertexAttributeDescriptor
  - FrozenVertexObjectDescription
  - FrozenVertexAttributeDescription
  - VO
  - VOAttrSetter
  - VOAttrGetter
  - voInitialize
  - cloneVertexObjectDescription
  - VertexAttributeUsageOverrides
  - getDescriptorOf
demos: [crosses, instanced-quads]
combinesWith:
  - id: vertex-object-pools
    why: "A pool built on a description hands out objects with the accessors it generates, all of them writing into the buffers of that one pool."
  - id: sprite-kinds
    why: "A base of one's own carries a vertex object description with `position` and `uv` and a `make()` on its `basePrototype`, in place of `QuadBase`."
  - id: instanced-quad-nodes
    why: "Instance attributes named `instancePosition`, `quadSize` and `texCoords` are what the nodes read without a word of configuration."
variants:
  - name: An object of many vertices
    description: "`vertexCount`, `indices` and a `position` with `components: ['x', 'y', 'z']`: every vertex gets its `x0` … `z11`, a cross of twelve vertices."
    demo: crosses
  - name: One instance, one vertex
    description: "`vertexCount` 1: the components carry no index — `width`, `height`, `x`, `y`, `z` —, the instance half of an instanced pair."
    demo: instanced-quads
  - name: Methods of one's own
    description: "`basePrototype` carries them, as `make()` on a base quad."
    demo: instanced-quads
  - name: A slot filled on creation
    description: "A method under the symbol `voInitialize` on the `basePrototype` fills every slot `createVO()` hands out."
  - name: A description of the library at another rate
    description: "`cloneVertexObjectDescription(source, {dynamic: [...]})` copies a description with other usage types for some of its attributes."
---

A vertex object description declares the shape of a plain JavaScript object whose properties read and
write a slice of typed arrays shared with every other object of its pool: how many vertices one
object has, in which order they are drawn, and which attributes each vertex carries — their element
type, their size by named components or by a count, and how often they change. A
`VertexObjectDescriptor` checks a description once and generates the accessors: a property per
component, a setter and a getter per attribute, so `quad.y2 = 2` writes straight into the buffer the
GPU draws from.

## Good for

- A geometry no sprite kind draws — a cross of twelve vertices, a ribbon, a star — drawn by the
  thousand in one draw call.
- Instanced quads of one's own: a base description drawn once, an instance description per object.
- An interface that lists what the description generates, so TypeScript knows every accessor.

## Not for

- A sprite with the attributes a feature brings: [Sprite kinds](../sprites/sprite-kinds.md), which
  merge the descriptions of the features of a kind for you.
- A value per sprite of a kind: [Writing a feature](../sprite-features/writing-a-feature.md), whose
  attributes join the one vertex layout of the kind.

## Saves you from

The offsets of every attribute in an interleaved or a separate buffer, a getter and a setter per value
that index into it, an index list repeated per object, and a typed array per element type checked
against the vertex formats of WebGPU.
