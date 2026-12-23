# twopoint5d.dev, the redesign — design

Status: commissioned by the maintainer on 2026-12-23 with a free hand ("think freely, break the grid, be wild");
built the same day, the look open to their verdict.

## Intent

The site should show at the first glance that this library is something else: loud, fresh, wild, and made for agents as
much as for humans. The old one did not — the landing page was a phone layout stretched to a desktop, the docs and the
atlas a dark template, the lookbook a grid of cards.

## Decided by the maintainer

- A new layout and design for the whole site: website, docs and lookbook as one.
- The Probierstube (`/try/`) goes, code and all.
- Agents are first-class citizens.
- The mood comes from seventeen reference images: key art with two or three flat colours at full volume, cel shading
  and ink, black metal zines, die-cut stickers, notes scribbled onto the art, a word larger than the page.
- The dialog of a demo with its burning rainbow frame stays as it is.

## Calls made while building

- **A wall of posters.** Every section floods the window with one colour and is torn off the next in pixels. No cards,
  no centred column, no top bar.
- **The register.** The navigation is the edge of the window itself: four tabs from top to bottom, one colour a section,
  on every page but the demos. On a phone it lies along the bottom.
- **Two voices.** Archivo from its widest to its narrowest cut, and Jacquard 24, a blackletter made of pixels: black
  metal and pixel art in one face. Scribbles in Permanent Marker, code in IBM Plex Mono.
- **The hero is the thesis.** A human and a robot — you and your agent — painted flat, hung at five depths and shown by a
  `StageArt` under a real camera. The headline runs behind and before them.
- **The docs are paper.** Black on paper, because the guides are long and their figures are drawn on white. The wildness
  stays in the posters, the bars and the edges; the text column keeps still.
- **Agents get a section, not a badge**: `/agents/`, a stamp on every page, and a Markdown twin of every guide and every
  atlas page at the same URL with `.md`.

## Anti-goals

- Loud where someone reads. Body text keeps its contrast, its measure and its size.
- Content that needs a GPU, a script or a pointer. The scenes sit over stills, the headline is HTML; what a hover shows on
  the wall of the lookbook is on the page of the demo too.
- Motion for those who asked for none: `prefers-reduced-motion` stops the sway, the dive, the horde and the steps.
- Third-party requests: the faces are self-hosted.

## Approaches

| | trade-off |
| --- | --- |
| **One skin, a poster per section** (chosen) | the pages belong together and none looks like another; every page needs a composition of its own |
| Recolour the old layouts | a day less work, and still a template underneath |
| One WebGL scene for the whole site | the loudest, and no page for a reader, a crawler or an agent |
