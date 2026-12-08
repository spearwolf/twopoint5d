# Proposal: see-also hints in the declarations agents read

Status: **design sketch**

## 1. Goal

Coding agents do not only read the catalog: in the briefing eval they read the type declarations
under `lib/` directly. The treatment of brief 9 read `TexturePackerJson.d.ts` and
`TextureAtlas.d.ts` and then wrote the uvs of an atlas frame into a plane by hand; the treatment of
brief 3 read `Display` and `DisplaySizer` and then sized the canvas by hand; baseline runs, which
have no catalog, worked from the declarations alone. The TSDoc of the sources reaches those files
(`lib/display/Display.d.ts` carries 42 doc blocks), so a hint placed there sits where the agent is
already reading, at the moment it decides.

## 2. The form

One `@see` tag per neighbouring feature, at the end of the doc block of a class or function, that
names the entry and when to reach for it instead:

```ts
/**
 * …
 * @see catalog/display/fullscreen.md — a fullscreen button, the orientation lock of a phone
 * @see catalog/display/fixed-timestep-loop.md — a simulation at a fixed step beside the frame loop
 */
export class Display { … }
```

The path is the one inside the installed package, so an agent opens it at once; it needs no entry
in the URL record of the site. At most three tags per declaration, and only features an agent
reading this declaration is about to rebuild — a hint list that names everything is skipped like
one that names nothing.

## 3. Where

The first set follows the eval's records:

| declaration | hints |
| --- | --- |
| `Display` | fullscreen, fixed-timestep loop, drawing on demand |
| `TextureAtlas`, `TexturePackerJson`, `AsepriteJson` | frames out of an atlas, flat sprites and billboards, frame-based animations |
| `TextureFactory` | texture classes |
| `OrthographicProjection`, `ParallaxProjection` | `getViewRect()` and the stage's size for a pointer, depth under a parallax projection, the fit of a rectangle |
| `Stage2D` | the projections, a clear between two stages |
| `SpritePicker` | the pointer helpers of [`shorter-library-paths.md`](shorter-library-paths.md) §3, once built |

A declaration that the eval did not see an agent read gets no hints until it does.

## 4. Check

The catalog check (`scripts/catalog/`) gains a test that reads every `@see catalog/…` in
`packages/twopoint5d/src/` and refuses a path that names no entry, so that a renamed or moved entry
cannot leave a dead hint in a published declaration.

## 5. Left out

- The text of an entry or a guide in TSDoc: the hint points, the entry explains.
- Links to `twopoint5d.dev`: they would join the URL record and its append-only rule for no gain
  over the path in the package; an editor that wants a link opens the entry's file.

## 6. Open questions

- Whether `@see` with a path renders usefully in editors, or a `{@link}` to an export of the entry
  serves a human reader better beside the path for the agent.
