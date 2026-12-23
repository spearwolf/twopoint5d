# The info dialog of a lookbook demo

## Why

The dialog was a narrow column at any width, its links lay below the description — off the screen
for a long one —, the links inside the description looked like plain text, and its frame was a
yellow line.

## Design

- **Layout.** From 56rem on two columns: the description, which scrolls by itself, and the actions
  beside it. Below that one column, with the actions as a bar at the bottom. Order of the actions:
  back to the lookbook (primary), the source of the demo, the project repository.
- **Frame.** A web component `<rainbow-frame>` with a WebGL 2 canvas of its own burns rainbow
  flames around its content. The shader comes from a Ghostty terminal, without the parts made for
  it (dimmed top edge, focus, square upper corners), and with brighter, denser flames, since the
  backdrop of the dialog is brighter than a terminal.
- **Glitch.** Where the browser has HTML-in-Canvas the component draws its content through a second
  effect that tears red and blue apart in a few drifting patches. The content stays interactive.
- **Markdown.** Rendered at build time by `Markdown.astro`, in the prose of the guides. The texts
  themselves are unchanged.
- **Fallbacks.** Reduced motion gets a still and no glitch, a browser without WebGL 2 a yellow line.

## Approaches

- **One component with plain WebGL 2 (chosen).** Frame and glitch share one canvas and one pass.
- **CSS only.** Cannot draw the noise-driven flames.
- **three.js.** A renderer of its own is far too much for one triangle.
