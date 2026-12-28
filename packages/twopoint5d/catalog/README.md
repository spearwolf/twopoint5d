# The feature catalog

The catalog is written for **deciders** — a developer or a coding agent choosing what to use: what
a feature is for, when to reach for it and when not. It is no guide: how a feature is used, its
options, limits and tuning stay in the guide section an entry links. Like a guide it describes
the library as it is, and nothing else.

## Layout

- `<topic>/<id>.md` — one file per feature, the unit a decider thinks in ("palette swap", "the
  texture store"), not one per export. The directory is the topic, an id of `topics.yaml`.
- `topics.yaml` — the topics, in the order a reader meets them. A topic id is kebab-case.
- `kinds.yaml` — the closed lists of `assets` ("I have …") and `builds` ("I build …"). An entry
  names only kinds listed there; a new kind is a change to this file. A kind id is kebab-case.
- `plumbing.yaml` — exports that need no entry, each with its reason.

`node --test scripts/catalog/catalog.test.mjs` (part of `pnpm test:scripts`) holds every entry to
the library's exports, the lookbook demos, the guide headings and the changelog. When it fails, fix
the entry.

The site renders each entry at `/atlas/<topic>/<id>/`, and a body link to another entry becomes a
link to that page.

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

- Team colours and enemy variants — the acid and the cyan bot from one sheet.
- Pixel art and bitmap fonts whose water, fire or chrome shimmers by colour cycling.

## Not for

- One colour over a whole sprite: [Tint](tint.md).

## Saves you from

A sheet per colour variant, or a shader of your own that looks each texel up in a palette texture.
```

| field | holds |
| --- | --- |
| `id` | the file name without `.md`, kebab-case; unique in the catalog |
| `title` | the feature in the words a decider uses |
| `topic` | the directory of the file |
| `since` | the first published version with the feature, or `unreleased` — see below |
| `sinceIgnore` | names among `exports` that the changelog uses for something else in an older release, so `since` skips them — only for such a name, never to move a date one does not like |
| `exports` | required, at least one: the exports of `src/index.ts` that make up the feature |
| `assets` | the art a decider has that the feature takes: ids of `assets` in `kinds.yaml` |
| `builds` | what a decider builds that the feature serves: ids of `builds` in `kinds.yaml` |
| `demos` | lookbook demos that show the feature: the `<id>` of `apps/lookbook/src/pages/lookbook/demos/_<id>.json` |
| `guide` | the guide sections that document the feature, as `file.md#anchor` — a heading's GitHub slug in `sprites.md`, `text.md`, `map2d.md`, `display.md`, `textures.md`, `stages.md`, `stage-art.md`, `open-world.md` or `resource-lifecycle.md` |
| `combinesWith` | `id` of another entry and `why`, one line on what the two give together |
| `variants` | `name`, a one-line `description`, and the `demo` that shows it where one does |
| `handRolled` | what an agent writes instead of the feature, counted by the briefing eval (`scripts/briefingEval/countHandRolled.mjs`): `pattern`, a JavaScript regular expression over one line of source, without flags; `says`, the hint, from the reader's side; `hit` and `miss`, a line the pattern must match and one it must not |

`id`, `title`, `topic`, `since` and `exports` are required; leave out every other field that
would be empty.

- **`builds` and `assets`.** List a build only where the feature is a reason to pick it for that
  build, not where the build merely uses it. A foundational entry — one every scene runs through —
  lists the builds where one of its settings is the answer, and says in its first "Good for" bullet
  that every scene runs through it. A feature that takes no art has no `assets`.
- **`demos`.** Cite a demo whose source visibly uses the feature, not one that only carries its
  export in the tags of its json. Check the wording of a variant against the source of its demo,
  and never name a call the demo does not make.
- **`guide`.** Every variant, and every precondition a "Not for" bullet states, has its anchor in
  `guide` where the guide has a section for it. An entry whose feature has no guide section leaves
  the field out.
- **`combinesWith`.** It goes both ways: when one entry names another, the other names it back,
  each with a `why` — what the pair gives. One sentence that reads true from both entries may
  stand on both sides. What may not is a mirror: the same point reworded only so that the two
  sides differ. Write either the one shared sentence or two that each say what the pair gives
  seen from their own entry.

## The body

- **The lead**, before the first heading: two or three sentences on what the feature is.
- **Good for**: concrete situations — a game, a scene, a problem — not qualities.
- **Not for**: what looks like a fit and is not, each with the entry to use instead as a relative
  link (`tint.md`, `../textures/texture-store.md`) — or, where the library has none, name what to
  use instead, without a link. That escape is only for alternatives outside the library: one the
  library has is always linked to its entry. An alternative that is one option on the same feature's
  mesh — a placement swap, a flag — is no "Not for" but a variant. The same holds for a precondition
  or a piece of tuning of the feature itself — a flag such as `transparent: true`, a brightness kept
  below white: such a remedy is a variant, or it is left to the guide, never a "Not for" bullet.
- **Saves you from**: what a developer would otherwise write by hand — one or two sentences, at most
  about five pieces of work, each named as the code a developer would write (a `ResizeObserver`
  with a bound on the pixel ratio, not "resize handling").

These three `##` sections, in this order, and no others. No internals, tests, proposals or history:
the code as it is. No option tables and no signatures — the `guide` section owns them, and the links
to the guides go only there: a body links to other entries alone, and the check refuses every inline
link whose target is not an entry — an absolute path, a bare `#anchor`, a guide, an image, a URL. Links are written inline,
`[text](target)`; a reference-style definition (`[label]: target`) is refused, because the site maps
inline links only.

**Defaults and values.** An entry may state a default that defines what the feature does — the
frame rate it holds, the bound it applies — and the single option or call that turns a variant on,
with its value where the value is the switch (`maxPixelRatio: 0`). It states no ranges, limits,
tuning numbers or lists of options.

A call is written with empty parentheses, `setFrame()`. It carries arguments only where their
values are the point: the switch of a variant (`wave({weight: 'uniform'})`), the value a sentence is
about (`setAnchor(0.5, 1)`), or a literal the reader copies (`getAsync(id, ['atlas', 'texture'])`).
Arguments that only name the parameters of a signature are dropped.

**Claims about a set.** A `why` or a lead that says "every …" of a set of methods names the methods,
or holds for every one of them.

## Which entry owns an export

- An event and its listener interface belong to the entry of the feature that raises it, even where
  it goes out on another object. An event several classes raise goes to the entry where a decider
  has to act on it — the contract a class of one's own must emit, or the one class that raises it in
  practice; the other entries name it without claiming it. An entry that claims an event names it
  once in its body, in the lead or in the variant that acts on it.
- An options type and a result type belong to the entry of the call that takes or returns them. A
  type that the calls of several features take goes to one of their entries, whose lead names the
  other features as well, so a search for the type does not read as specific to one feature.
- An entry lives in the topic that fits the decider, whatever module its exports come from.
- `plumbing.yaml` is only for exports no decider ever picks — none with a use outside the
  library's own classes. A public class one can construct, with TSDoc of its own, gets at least a
  thin entry. A generic helper with no job specific to the library — power-of-two math, an object
  copied without some of its keys, the root of a scene graph — goes to `plumbing.yaml` as well, even
  where a caller could use it: no one picks the library for it. Each plumbing export carries its
  reason:

  ```yaml
  - name: <export>
    reason: <why no decider ever picks it>
  ```

Every export belongs to exactly one entry or to `plumbing.yaml`.

## Finding `since`

The oldest section of `packages/twopoint5d/CHANGELOG.md` that names one of the entry's exports in
a code span; if that is `[Unreleased]`, the entry is `unreleased`. For a feature the changelog
never names, the oldest released version in it.

## What is generated from the catalog

`pnpm build` writes `CAPABILITIES.md` into the package, and the site serves `/llms.txt`; both are
generated from the entries, so a change to an entry is a change to them. The site build holds every
`twopoint5d.dev` URL a package file links to the record `apps/lookbook/published-urls.txt`: when a
new entry's atlas URL is missing there, the build says so, and the URL is appended — the record is
never pruned.
