---
id: camera-track
title: Camera tracks — a camera set by a progress from 0 to 1
topic: camera
since: unreleased
exports: [CameraTrackKey, CameraLerpOptions]
assets: [gltf-model]
builds: [website-visual]
demos: [camera-rig-two-rooms]
guide:
  - stages.md#a-page-that-scrolls-through-a-scene
  - stages.md#drawing-on-demand
  - stages.md#reference
combinesWith:
  - id: camera-rig
    why: "A track is a mode of the rig: a `look()` lies on top of the whole track, and a `moveTo()` starts from the shot the track shows."
variants:
  - name: A glide over the ticks of a wheel
    description: "`rig.lerp()` with `smooth` approaches the new progress, critically damped, and `step()` answers `false` once it has settled."
    demo: camera-rig-two-rooms
  - name: An animated camera, scrubbed
    description: "A key with a `clip` maps its stretch onto the clip of a camera animated in Blender, forward and back."
    demo: camera-rig-two-rooms
  - name: From one shot to another
    description: "`rig.track()` with two shots builds a track of two keys, at 0 and at 1."
---

`rig.track()` lays shots of a `CameraRig` along a progress from 0 to 1 — poses, cameras,
objects, projections —, and `rig.lerp()` sets where the camera stands on it: inside a key the
camera holds its shot, between two keys it blends from one to the next. A key on an animated camera
scrubs the clip of that camera with the progress.

## Good for

- A page that scrolls through a scene: the scroll position is the progress, forward and back.
- A slider or a mouse wheel that runs the camera through a door along a flight animated in Blender.
- A guided tour through fixed viewpoints at the pace of the reader.

## Not for

- A move that runs on a clock of its own: `moveTo()` of [the camera rig](camera-rig.md).
- A progress set by a transition between two stages: [Flights across a
  transition](camera-flight.md).

## Saves you from

A piecewise blend of camera shots by a scroll position with an easing per stretch, a critically
damped glide over the ticks of a mouse wheel, and an `AnimationAction` whose `time` follows the
scroll instead of the clock.
