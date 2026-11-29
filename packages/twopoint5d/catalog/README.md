# The feature catalog

The catalog is written for **deciders** — a developer or a coding agent choosing what to use: what
a feature is for, when to reach for it and when not. It is no guide: how a feature is used, its
options, defaults and limits stay in the guide section an entry links. Like a guide it describes
the library as it is, and nothing else.

## Layout

- `<topic>/<id>.md` — one file per feature, the unit a decider thinks in ("palette swap", "the
  texture store"), not one per export. The directory is the topic, an id of `topics.yaml`.
- `topics.yaml` — the topics, in the order a reader meets them.
- `kinds.yaml` — the closed lists of `assets` ("I have …") and `builds` ("I build …"). An entry
  names only kinds listed there; a new kind is a change to this file.
- `plumbing.yaml` — exports that need no entry, each with its reason.

`node --test scripts/catalog/catalog.test.mjs` (part of `pnpm test:scripts`) holds every entry to
the library's exports, the lookbook demos, the guide headings and the changelog. When it fails, fix
the entry.

## An entry

```md
---
id: palette-swap
title: Palette swap and colour cycling
topic: sprite-features
since: 0.24.0
exports: [PaletteSwap, paletteSwap, PaletteSwapApi, PaletteSwapOptions]
assets: [sprite-sheet-grid, aseprite-export, bitmap-font]
builds: [demo-effects]
demos: [platformer, sine-scroller]
guide: [sprites.md#palette-swap-and-colour-cycling]
combinesWith:
  - id: fade-and-flash
    why: A fade and a flash act on the swapped colours, so a hit flashes alike in every team colour.
variants:
  - name: Palette rows
    description: Every sprite draws its art in a set of colours of its own.
    demo: platformer
  - name: Colour cycling
    description: A range of palette entries rotates through the art, as in Deluxe Paint waterfalls.
    demo: sine-scroller
---

Draws a sprite in other colours than its art: a small palette image holds the source colours in
its first row and a replacement set in every row below, and each sprite picks a row. A range of
entries can also cycle, so the colours run through the art while it stands still.

## Good for

- Team colours and enemy variants — the red and the blue goblin from one sheet.
- Pixel art and bitmap fonts whose water, fire or chrome shimmers by colour cycling.

## Not for

- One colour over a whole sprite: [Tint](tint.md).

## Saves you from

A sheet per colour variant, or a shader of your own that looks each texel up in a palette texture.
```

| field | holds |
| --- | --- |
| `id` | the file name without `.md`; unique in the catalog |
| `title` | the feature in the words a decider uses |
| `topic` | the directory of the file |
| `since` | the first published version with the feature, or `unreleased` — see below |
| `exports` | required, at least one: the exports of `src/index.ts` that make up the feature |
| `assets` | the art a decider has that the feature takes: ids of `assets` in `kinds.yaml` |
| `builds` | what a decider builds that the feature serves: ids of `builds` in `kinds.yaml` |
| `demos` | lookbook demos that show the feature: the `<id>` of `apps/lookbook/src/pages/demos/_<id>.json` |
| `guide` | the guide sections that document the feature, as `file.md#anchor` — a heading's GitHub slug in `sprites.md`, `text.md`, `map2d.md`, `display.md`, `textures.md`, `stages.md`, `stage-art.md` or `resource-lifecycle.md` |
| `combinesWith` | `id` of another entry and `why`, one line on what the two give together |
| `variants` | `name`, a one-line `description`, and the `demo` that shows it where one does |

`id`, `title`, `topic`, `since` and `exports` are required; leave out every other field that
would be empty.

## The body

- **The lead**, before the first heading: two or three sentences on what the feature is.
- **Good for**: concrete situations — a game, a scene, a problem — not qualities.
- **Not for**: what looks like a fit and is not, each with the entry to use instead as a relative
  link (`tint.md`, `../textures/texture-store.md`) — or, where the library has none, name what to
  use instead, without a link.
- **Saves you from**: what a developer would otherwise write by hand.

These three `##` sections, in this order, and no others. No internals, tests, proposals or history:
the code as it is. No option tables, signatures or defaults — the `guide` section owns them.

## Which entry owns an export

- An event and its listener interface belong to the entry of the object that emits it.
- An options type and a result type belong to the entry of the call that takes or returns them.
- `plumbing.yaml` is only for exports no decider ever picks, each with its reason:

  ```yaml
  - name: <export>
    reason: <why no decider ever picks it>
  ```

Every export belongs to exactly one entry or to `plumbing.yaml`.

## Finding `since`

The oldest section of `packages/twopoint5d/CHANGELOG.md` that names one of the entry's exports in
a code span; if that is `[Unreleased]`, the entry is `unreleased`. For a feature the changelog
never names, the oldest released version in it.
