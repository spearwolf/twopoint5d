---
id: camera-rig
title: The camera rig — viewpoints, moves and lock-ons
topic: camera
since: unreleased
exports: [CameraRig, CameraRigOptions, CameraMoveOptions, CameraTarget, CameraPose]
assets: [gltf-model]
builds: [adventure-escape-room, strategy-2-5d, parallax-scroller, website-visual]
demos: [camera-rig-two-rooms, camera-rig-into-the-map, stage-art-depth]
guide:
  - stages.md#moving-the-camera
  - stages.md#viewpoints
  - stages.md#looking-around
  - stages.md#lifting-the-picture-over-a-dialog
  - stages.md#switching-projections
  - stages.md#perspective-into-orthographic
  - stages.md#a-3d-scene-through-the-cameras-of-a-glb
  - stages.md#a-camera-animated-in-blender
  - stages.md#a-camera-that-follows-with-a-rig
  - stages.md#before-and-after-the-rig
  - stages.md#drawing-on-demand
  - stages.md#reference
  - stages.md#pitfalls
  - display.md#a-camera-that-moves
combinesWith:
  - id: stage-2d
    why: "`OnStageCameraPlaced` gives the rig a tilted rest to compose over, and `OnStageUpdateFrame` a shake for the draw of one frame; the rig never reads its camera back."
  - id: projections
    why: "A viewpoint of the rig is given in the frame of the projection — `x` and `y` on the plane, then the distance —, so a resize or a new fit re-frames every pose by itself."
  - id: camera-projection
    why: "A move to the `CameraProjection` of the next camera carries the stage through the scene to it and makes it the projection of the stage on arrival."
  - id: drawing-on-demand
    why: "`rig.step()` is a frame step as it stands: it answers `true` in the frames the camera moved, the end pose of a move included, so a camera that stands costs no draw."
  - id: camera-track
    why: "A track is a mode of the rig: a `look()` lies on top of the whole track, and a `moveTo()` starts from the shot the track shows."
  - id: camera-flight
    why: "Each stage of a flight needs a rig of its own; on arrival the rig of the second stage holds the target, and the rig of the first goes back to the state it had."
  - id: stage-art
    why: "On a `ParallaxProjection` under a rig a `StageArt` is a multiplane camera: at the rest the painting, and once the rig moves the camera the planes part — the drowned platform."
  - id: stage-director
    why: "`StageDirector#precompile()` with the stage in `layers` compiles for the kind of camera the stage draws with now, `rig.precompile()` the other kind: await one, then the other, and neither the first transition nor a lens change hitches."
variants:
  - name: Viewpoints
    description: "`rig.moveTo(pose, seconds)` eases to a pose in the frame of the projection — a place on the plane, a distance, a zoom, a look —; `rig.jump(pose)` goes there at once."
    demo: stage-art-depth
  - name: Looking around
    description: "`rig.look({yaw, pitch})` turns the camera on top of the current viewpoint: a drag-look."
    demo: camera-rig-two-rooms
  - name: A picture lifted over a dialog
    description: "`rig.reframe({lift}, seconds)` moves the picture up through the view offset of the camera, without turning it, and holds through every move."
    demo: camera-rig-two-rooms
  - name: A walk to another camera
    description: "`rig.moveTo(camera, seconds)` carries position, orientation and lens to a camera of the scene and locks on: an animated camera is followed frame by frame."
    demo: camera-rig-two-rooms
  - name: Following a player
    description: "`rig.moveTo(player, seconds, {smooth})` locks on to any `Object3D` and trails it, critically damped."
    demo: camera-rig-into-the-map
  - name: Perspective into orthographic
    description: "`rig.moveTo(projection, seconds)` to a projection of the other kind runs as a dolly zoom: the plane keeps its size while the depth of the scene flattens out."
  - name: A camera shake
    description: "A listener of `OnStageUpdateFrame` moves `rig.camera` for the draw of that frame alone."
---

A `CameraRig` moves the camera of a `Stage2D`: to a viewpoint at once or in an eased move, to
another projection, to a camera of a `.glb` or to any `Object3D`, which it locks on to and follows.
The projection keeps fitting the view into the container and placing the rest; the rig composes its
pose over that rest, so a resize or a turned phone re-frames every viewpoint and every move by
itself. A move between a perspective and an orthographic projection runs as a dolly zoom.

## Good for

- A point-and-click scene from Blender whose click walks the camera from one authored camera to the
  next.
- A camera that follows the player with a little lag, and pans to a chest and back with two calls.
- A diorama that flattens into its map and back, without a jump at the swap of the lens.
- A multiplane camera over a painted scene: a small move along the plane and a look back at its
  middle — the flooded station of the stage-art demo.
- A drag-look on top of any shot, and a picture lifted clear of a dialog over the lower half of a
  phone.

## Not for

- A camera the game places entirely itself in every frame — a first-person walker: `stage.camera`
  on [a stage](../stages/stage-2d.md) without a projection; the rig needs a projection.
- A camera of a `.glb` shown as it is authored, without moves: [Looking through a
  camera](../stages/camera-projection.md) alone.
- A camera set by a progress — a page that scrolls, a slider: [Camera tracks](camera-track.md).
- A move from one stage into another while their pictures blend: [Flights across a
  transition](camera-flight.md).

## Saves you from

Tweens of position, quaternion and field of view that a resize throws off, a dolly zoom that keeps
the plane at its size while the lens turns orthographic, a critically damped follow, a pose read
from an animated camera after the mixer each frame, and the promise of a move that resolves however
the move ends.
