# Credits and licenses of every asset

## Why

The site goes public. Whoever looks at a demo shall see at once where its art comes from: made by the
maintainer, by an image model, by code, or by somebody else, and what they may do with it. Later art of
other artists joins, with its credit and its links.

## Goals

- Every file the site ships has a credit: origin, maker, tools, license, links.
- The dialog of every demo has a second tab, "Credits", with the credits of what the demo loads. A demo
  without art says so.
- A page `/credits/` with the license of the library, all art by origin, the fonts, icons and libraries.
  The footer of every page leads there.
- A check that fails on a shipped file without a credit and on a demo whose credits are not what it loads.

Not a goal: credits in `alt` texts, which describe a picture to those who cannot see it; metadata inside
the files, which the build steps drop.

## Decisions of the maintainer (2026-12-27)

- The maintainer's own art is "all rights reserved". Art of image models and of code is CC0 1.0.
- The origin of the files from before October 2026 is as assigned: all the maintainer's own but `spaceships`,
  `skulls-n-robots` (Midjourney) and `tiles-made-with-sd` (Stable Diffusion). `night-city` was drawn by code.

## Approaches

- **One catalog, `src/data/credits.json` (chosen).** An asset three demos share is credited once.
- **Credits in the JSON of each demo.** Quicker to build, but the copies drift apart, and what the site
  uses outside a demo has no place.
- **Metadata in the files (XMP).** Travels with the file, but not through the generators, and a `.glb` has none.

## The catalog

An entry covers a group of files that share origin, maker and license: `id`, `title`, `origin` (`own`,
`ai`, `code`, `other`), `license`, `files` (globs, relative to `apps/lookbook/`), and where they apply
`by` (required for `other`), `tools`, `demos`, `note`, `links`, `image`, `packages`. Art that a model
painted and code cut or modelled counts as `ai`: the label must never claim less machine than there was.
A `software` list names the libraries the site is made with.

## Calls of the builder

- Both tabs share one height, so the dialog does not jump when the other one is chosen.
- Figures and stills of the guides ship in the npm package and stay under its Apache-2.0.
- Screenshots of demos carry the license of what they show.
- The street fight kit said "Apache-2.0" and now says CC0, as the decision above has it.
- The root README says that the Apache license covers the code, and points to the catalog for the art.
