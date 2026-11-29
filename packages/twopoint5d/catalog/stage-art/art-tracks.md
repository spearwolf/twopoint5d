---
id: art-tracks
title: Tracks — timelines of poses, and a ramp
topic: stage-art
since: unreleased
exports: [artTrack, ArtTrack, ArtTrackOptions, ArtKey, rampAt, Easing]
demos: [stage-art-machine, stage-art-aseprite, stage-art-depth, stage-art-layer-files]
guide:
  - stage-art.md#a-timeline-with-a-scrubber
  - stage-art.md#tracks
  - stage-art.md#a-pestle-in-a-circle
combinesWith:
  - id: stage-art
    why: "`art.apply(name, track, seconds)` samples the track into a layer through a pose of the art's own, allocating nothing, and a `set()` after it writes the fields it names over the track."
variants:
  - name: A scrubber
    description: "`track.sample(seconds, pose)` depends on the time alone: a slider runs the machine forward and back."
    demo: stage-art-machine
  - name: A track from a click
    description: "The time since the click handed to `apply()`; a second click overtakes the first by starting anew from the pose the layer has now."
    demo: stage-art-aseprite
  - name: Two tracks on one layer
    description: "A field the first key leaves out is no part of the track and stays alone: one track moves a layer, another fades it."
  - name: Loop and ping-pong
    description: "`{playback: 'loop'}` or `{playback: 'pingpong'}` runs a track on past its last key: a flywheel, a swinging needle."
    demo: stage-art-machine
  - name: A ramp
    description: "`rampAt()` answers the eased share of one ramp, from 0 to 1: a lamp that warms up after the pull."
    demo: stage-art-machine
---

`artTrack()` builds a timeline of poses: keys at a time in seconds with any fields of a pose, which
blend between two keys at the eased share of the stretch — `x`, `y`, `depth`, `deg`, the scales and
`opacity` — or change at their key — `frame`, `visible` and `order`. `sample()` writes the pose the
track shows at a time, so a slider, a replay and a test show the same picture for the same time, and
`rampAt()` answers the share of a single ramp that needs no track. An `Easing` is a name or a
function of the progress — the type the easing of a move of the camera rig, of a flight, of a
transition and of the stage director takes as well.

## Good for

- A lever pulled by a click, with a lift, the throw and a bounce in its notch.
- A machine whose parts run on one timeline, scrubbed forward and back by a slider.
- A wobble started on the layer that was clicked, overtaken by the next click without a jump.
- A light dollied through the depth of a painted tunnel towards the camera.
- A panel that fades in over a fraction of a second after a click.

## Not for

- A camera that moves along a timeline: [Camera tracks](../camera/camera-track.md).
- The frames of an Aseprite tag on a layer: the layer's own `frameAt(tag, seconds)` ([Stage
  art](stage-art.md)), or [the frame of an animation at a time](../animation/animation-frame-at.md)
  for a strip without a tag.

## Saves you from

Keyframes interpolated field by field with an easing per key, a cut for two keys at one time, a loop
and a ping-pong over the duration, fields merged so two tracks share a layer, and the state of a
running tween — a track holds none, the time is the state.
