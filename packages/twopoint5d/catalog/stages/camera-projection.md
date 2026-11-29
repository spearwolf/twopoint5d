---
id: camera-projection
title: Looking through a camera — the cameras of a .glb
topic: stages
since: unreleased
exports: [CameraProjection, CameraProjectionFit, CameraProjectionSpecs]
assets: [gltf-model]
builds: [adventure-escape-room, website-visual]
demos: [camera-rig-two-rooms, camera-rig-into-the-map]
guide:
  - stages.md#looking-through-a-camera-cameraprojection
  - stages.md#a-3d-scene-through-the-cameras-of-a-glb
  - stages.md#who-disposes-what
  - stages.md#pitfalls
combinesWith:
  - id: camera-rig
    why: "A move to the `CameraProjection` of the next camera carries the stage through the scene to it and makes it the projection of the stage on arrival."
variants:
  - name: The frame as authored, whole
    description: "`fit: 'contain'`, the default: a narrow screen shows all of the frame, with more above and below."
    demo: camera-rig-two-rooms
  - name: The container covered
    description: "`fit: 'cover'` fills the container and cuts the frame where it sticks out."
  - name: A camera that moves
    description: "A source moved by an animation, a script or a parent moves the camera of the stage in the next frame; a source that stands costs nothing."
  - name: Another viewpoint
    description: "`projection.source = otherCamera` takes effect in the next frame."
---

A `CameraProjection` lets a stage look through a camera of your own — one of the cameras a `.glb`
brings from Blender, or one a script or an animation moves. The stage builds a camera of the same
kind, places it at the world pose of the source with its lens, and fits the frame the source was
authored for into the container. The source is read, never written.

## Good for

- A 3D scene from Blender seen as its cameras frame it, on a phone held upright as on a wide
  monitor.
- An escape room or a point-and-click scene with one authored camera per room.
- A fly-through animated in Blender and played by an `AnimationMixer`: the picture follows the
  camera frame by frame.
- Several stages that look through one camera, each with a projection of its own.

## Not for

- A 2D or 2.5D scene on a plane, with a view in world units: [Orthographic and parallax
  projections](projections.md).
- Walks between the cameras, a look around, a picture lifted over a dialog: [The camera
  rig](../camera/camera-rig.md) on the stage.

## Saves you from

Copying the world pose, the field of view or the zoom, near and far of a camera of the asset into the
camera of the stage in every frame it changed, a fit of the authored aspect into a container of
another shape, and a new camera when the source changes its kind.
