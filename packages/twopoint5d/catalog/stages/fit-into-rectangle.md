---
id: fit-into-rectangle
title: The fit of a rectangle — the arithmetic of the projections, on its own
topic: stages
since: 0.17.0
exports:
  - fitIntoRectangle
  - FitIntoRectangleSpecs
  - calculateAnchorOffset
  - parseAnchorPosition
  - AnchorPosition
  - AnchorPositionX
  - AnchorPositionY
guide:
  - stages.md#fitting-the-view
variants:
  - name: The size of the view
    description: "`fitIntoRectangle(container, specs)` answers the view a container of that size shows, by the fits of the projections."
  - name: Anchored to a side
    description: "`calculateAnchorOffset(container, view, 'top center')` answers where that view lies in the container."
---

`fitIntoRectangle()` answers how large a view is that fits into a container by the rules of the
projections — `fill`, a `pixelZoom`, `contain` or `cover`, bounded by `minPixelZoom` and
`maxPixelZoom`, rounded by `pixelSnap` —, and `calculateAnchorOffset()` places that view in the
container by an anchor such as `'top center'`. Neither builds nor touches a camera.

## Good for

- An HTML frame, a letterbox or a click area laid over the view a projection with the same specs
  shows.
- A layout of your own — a panel, a 2D canvas, a video — fitted into a container with the zoom
  bounds of the projections and anchored to a side or a corner.

## Not for

- A camera fitted to the canvas: [Orthographic and parallax projections](projections.md) do the fit
  and place the camera.

## Saves you from

The case split of `contain` and `cover` by the two aspect ratios, a side left open that follows the
container, the clamp of the zoom, its rounding to whole pixels of the buffer, and the offset of a
view anchored to a corner.
