---
id: camera-flight
title: Flights across a transition — one camera through two worlds
topic: camera
since: unreleased
exports: [CameraFlight, CameraFlightOptions]
builds: [strategy-2-5d, website-visual]
demos: [camera-rig-into-the-map]
guide:
  - stages.md#a-flight-across-a-transition
  - stages.md#reference
  - stages.md#pitfalls
combinesWith:
  - id: camera-rig
    why: "Each stage of a flight needs a rig of its own; on arrival the rig of the second stage holds the target, and the rig of the first goes back to the state it had."
  - id: stage-transitions
    why: "The flight follows the transition it is handed: its duration and easing, its `reverse()`, and a `progress` written by hand while it is `manual`."
variants:
  - name: Through a marker
    description: "`anchors: [marker, origin]` — the same place in two worlds — carry the position, the orientation and the scale of the shot from one world into the other."
    demo: camera-rig-into-the-map
  - name: A lens change on both sides
    description: "From an orthographic map into a perspective diorama, a dolly zoom on both rigs; `focus` where a side has no plane."
    demo: camera-rig-into-the-map
  - name: Set by a scroll
    description: "A manual transition whose `progress` the page sets: scrolled back up, the flight flies back."
  - name: Back out
    description: "`reverse()` of the transition flies the camera back."
---

`CameraRig.across(transition)` flies the camera through a transition of a `StageDirector`, from one
stage into the next: as the pictures blend, one shared shot travels from the view of the first stage
to a target in the second, carried between their worlds by two anchors, where the worlds differ.
Each stage draws its own scene from that shot, and the director blends the two pictures.

## Good for

- A map that turns into the city it marks, the camera diving through the marker as the crossfade
  runs.
- A zoom from a survey sheet into a diorama of the place it marks, and back out.
- A section of a page that scrolls from one world into the other, the flight following the scroll.

## Not for

- A move inside one stage: `moveTo()` of [the camera rig](camera-rig.md).
- A change of stages without a camera move — a fade, a wipe, an iris: [Stage
  transitions](../director/stage-transitions.md) alone.

## Saves you from

A camera tween in each of two scenes kept in step with the blend of their pictures, the matrix that
carries a shot from one world into the other through two anchors, a dolly zoom on both sides at
once, and the hand-over to the rig of the second stage when the blend completes, reverses or is
cancelled.
