---
id: segments
title: Segments — ropes, chains, lasers
topic: sprites
since: 0.24.0
exports: [SegmentEnd, SegmentEndApi, SegmentPlacement, segmentPlacement, SegmentPlacementOptions, RepeatingTextureColor]
builds: [demo-effects, boomer-shooter]
demos: [rope-bridge]
guide:
  - sprites.md#segments-ropes-chains-lasers
  - sprites.md#passes-shadows-and-reflections
  - sprites.md#atlas-frames-on-meshes-of-ones-own
combinesWith:
  - id: shadows-and-reflections
    why: "`SegmentShadowPass` projects every segment onto the ground as it lies, and `ReflectionPass` mirrors it in the plane; the other two passes refuse a kind of segments."
  - id: grid-base
    why: "On `gridBase({columns: n, rows: 1})` every column line lies at its own point of the segment: a strip that a mesh stage of one's own bends into a lightning bolt."
  - id: anchor
    why: "`setAnchor(0.5, 1)` lays the foot of the image onto the segment: the planks of a rope bridge lie on their rope."
variants:
  - name: In the plane
    description: "`SegmentPlacement`, or `segmentPlacement({facing: 'plane'})`, lays each segment into XY, its thickness to the left of its direction: the ropes of a 2D scene."
    demo: rope-bridge
  - name: On the ground
    description: "`segmentPlacement({plane: 'xz'})` lays it onto the XZ ground, as `GroundPlacement` lays a sprite."
  - name: Facing the camera
    description: "`segmentPlacement({facing: 'camera'})` turns the quad about the segment towards the camera: a laser in a 3D scene."
  - name: A frame that repeats
    description: "`RepeatingTextureColor` in place of `TextureColor` repeats the frame along the segment with square texels, however far it stretches."
    demo: rope-bridge
  - name: A plank on its rope
    description: "`Anchor` with `setAnchor(0.5, 1)` lays the foot of the image onto the segment."
    demo: rope-bridge
---

`SegmentEnd` gives each sprite a second point, and a segment placement lays the quad from its
position to that end: the size gives the thickness and the caps beyond both ends, and the frame
stretches or repeats along the segment. A simulation of one's own writes the points; every rope,
chain and beam of a mesh is one draw call, with no length, angle or midpoint worked out per segment
on the CPU.

## Good for

- A rope bridge, chains and vines driven by a physics simulation of one's own, written point by
  point every frame.
- Lasers, lightning, tracers and light sabers, in a 2D or a 3D scene.
- The edges of a graph between its nodes.
- Ropes and chains whose frame repeats along them out of a packed atlas, seamless however far they
  stretch.

## Not for

- A bar with ends of a fixed size: `NineSlice` is refused next to a segment placement — a [nine-slice
  panel](../sprite-features/nine-slice.md) with `FlatPlacement`, turned by
  [Rotation](../sprite-features/rotation-and-shear.md), or the ends drawn as sprites of their own.
- A ribbon without a gap at its bends: two segments meet in a gap or an overlap on the outside of a
  bend — a mitred ribbon is a mesh of its own.
- A frame repeated across a surface that is no segment — a road, a facade: [Atlas frames on
  meshes](../textures/atlas-frames-on-meshes.md).

## Saves you from

The midpoint, length and angle of every segment written as position, size and rotation each frame,
the turn about the segment towards the camera, a repeat count from the length and the aspect of the
frame, a wrap kept half a texel inside its atlas frame, and a fallback for a segment of length zero.
