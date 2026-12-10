# Paket 10 — Öffentliche Exporte und Architektur-Doku

Gehört zu `./remediation-plan.md`. Dort stehen Marke, Hash und der Stand des
Laufs, hier die Einzelheiten dieses Pakets. Bei Widerspruch gilt der Plan.

- Findings: API-007 (info), IMPL-002 (low), DEP-002 (low)
- Ziel: Jedes Modul der Library benennt seine Exporte einzeln, `docs/architecture.md` der Library beschreibt diese eine Regel, die Schichten samt `particles/` und `picking/` und zwei veraltete Kommentare stimmen, und das veröffentlichte README nennt die unterstützte three-Minor, deren enge Range `docs/architecture.md` §5 begründet.
- Modell: mittlere Stufe
- Effort: low
- Dateien (alle Pfade ab Repo-Root):
  - `packages/twopoint5d/src/controls/public-api.ts`
  - `packages/twopoint5d/src/text/public-api.ts`
  - `packages/twopoint5d/src/utils/public-api.ts`
  - `packages/twopoint5d/src/stage/public-api.ts`
  - `packages/twopoint5d/src/vertex-objects/public-api.ts`
  - `packages/twopoint5d/src/stage/StageRenderer.ts` (nur die Kommentare Z. 71–72 und Z. 643)
  - `packages/twopoint5d/src/texture/animationPlayback.ts` (nur der Kommentar Z. 3–4)
  - `packages/twopoint5d/docs/architecture.md` (§1 Z. 12–35, §2 Z. 37–57, zwei neue Abschnitte)
  - `docs/architecture.md` (§5, Z. 556–571)
  - `packages/twopoint5d/README-pkg.md` (Z. 11–12)
- Nicht anfassen: `src/index.ts` (bleibt bei `export *` der `public-api.ts`-Dateien und von `events.ts`), `src/map2d/public-api.ts` (bleibt bei `export * from './chunk-quad-tree/public-api.js'`, die Liste dort ist schon benannt), `pnpm-workspace.yaml` (die Range bleibt laut »Entscheidungen« `~0.187.0`), Root-`README.md`, `AGENTS.md`, Katalog, CHANGELOG (siehe Schritt 8).
- Vorgehen:
  1. **Benannte Listen statt `export *` (API-007).** Jede der fünf `public-api.ts` bekommt als erste
     zwei Zeilen den Kopfkommentar wörtlich aus `packages/twopoint5d/src/display/public-api.ts:1–2`:

     ```ts
     // Named one by one: a file of this module exports for its neighbours as well, and only what is
     // listed here is published
     ```

     Die Listen unten sind mit der TypeScript-API aus dem Code von `b6eb7904` gelesen und vollständig:
     genau diese Namen, kein weiterer, keiner weniger. Ein Name ohne `type` ist ein Wert (Klasse,
     Funktion, Konstante), einer mit `type` nur ein Typ. Reihenfolge der Zeilen wie heute in der Datei.

     `src/controls/public-api.ts` (ersetzt beide Zeilen):

     ```ts
     export {InputControlBase} from './InputControlBase.js';
     export {PanControl2D, type PanControl2DOptions, type PanViewState} from './PanControl2D.js';
     ```

     `src/text/public-api.ts` (Z. 1 und Z. 3 ersetzen, Z. 2 `layoutText` bleibt):

     ```ts
     export {
       BitmapFont,
       type BitmapFontChar,
       type BitmapFontCommon,
       type BitmapFontData,
       type BitmapFontGlyph,
       type BitmapFontInfo,
       type BitmapFontKerning,
       type BitmapFontOptions,
     } from './BitmapFont.js';
     export {layoutText, type TextLayout, type TextLayoutGlyph, type TextLayoutOptions} from './layoutText.js';
     export {rewriteText, type TextSpriteApi, writeText, type WriteTextOptions} from './writeText.js';
     ```

     `src/utils/public-api.ts` (Z. 2 `export type {Easing}` bleibt):

     ```ts
     export {
       type CloneCallback,
       type CopyCallback,
       Dependencies,
       type DependencyCallbacks,
       type DependencyDeclaration,
       type DependencyKey,
       type DependencyShape,
       type DependencyValues,
       type EqualityCallback,
     } from './Dependencies.js';
     export type {Easing} from './easing.js';
     export {findNextPowerOf2} from './findNextPowerOf2.js';
     export {findRootNode} from './findRootNode.js';
     export {isPowerOf2} from './isPowerOf2.js';
     export {unpick} from './unpick.js';
     ```

     `src/stage/public-api.ts` folgt der Schreibweise, die die Datei schon hat: je Quelldatei eine
     Zeile `export type {…}` für die Typen, darunter eine Zeile `export {…}` für die Werte
     (wie `CameraProjection.js` in Z. 3–4). Ersetzt wird jede `export *`- und `export type *`-Zeile an
     ihrer Stelle; alle übrigen Zeilen bleiben unverändert:

     | Zeile heute | wird |
     | --- | --- |
     | `export * from './Canvas2DStage.js';` | `export type {Canvas2DStageFitType} from './Canvas2DStage.js';` + `export {Canvas2DStage} from './Canvas2DStage.js';` |
     | `export * from './ClearStage.js';` | `export type {ClearStageOptions} from './ClearStage.js';` + `export {ClearStage} from './ClearStage.js';` |
     | `export * from './fitIntoRectangle.js';` | `export type {AnchorPosition, AnchorPositionX, AnchorPositionY, FitIntoRectangleSpecs, ProjectionFitSpecs} from './fitIntoRectangle.js';` + `export {calculateAnchorOffset, fitIntoRectangle, parseAnchorPosition} from './fitIntoRectangle.js';` |
     | `export type * from './IPassProvider.js';` | `export type {IPassProvider} from './IPassProvider.js';` |
     | `export type * from './IProjection.js';` | `export type {IProjection, ProjectionViewRect} from './IProjection.js';` |
     | `export type * from './IRenderable.js';` | `export type {IRenderable} from './IRenderable.js';` |
     | `export type * from './IStage.js';` | `export type {IStage} from './IStage.js';` |
     | `export type * from './IStageRendererHost.js';` | `export type {IStageRendererHost, StageRendererHostEventHandler, StageRendererHostUnsubscribe} from './IStageRendererHost.js';` |
     | `export * from './OrthographicProjection.js';` | `export type {OrthographicProjectionSpecs} from './OrthographicProjection.js';` + `export {OrthographicProjection} from './OrthographicProjection.js';` |
     | `export * from './outputNodeBuilders.js';` | `export type {BloomOutputNodeBuilderOptions, OutputNodeBuilder} from './outputNodeBuilders.js';` + `export {createBloomOutputNodeBuilder} from './outputNodeBuilders.js';` |
     | `export * from './ParallaxProjection.js';` | `export type {ParallaxProjectionSpecs} from './ParallaxProjection.js';` + `export {ParallaxProjection} from './ParallaxProjection.js';` |
     | `export * from './ProjectionPlane.js';` | `export type {ProjectionPlaneDescription} from './ProjectionPlane.js';` + `export {ProjectionPlane} from './ProjectionPlane.js';` |
     | `export * from './RootRenderPipeline.js';` | `export {RootRenderPipeline} from './RootRenderPipeline.js';` |
     | `export * from './StageRenderer.js';` | `export type {StageItem, StageRendererBuildOutputNode, StageRendererParentType} from './StageRenderer.js';` + `export {StageRenderer} from './StageRenderer.js';` |
     | `export * from './StageRenderTargetPool.js';` | `export {StageRenderTargetPool} from './StageRenderTargetPool.js';` |

     `src/vertex-objects/public-api.ts` (ersetzt alle 15 Zeilen; die Datei steht in der Aufzählung des
     Audits nicht, hat aber nur `export *` — die Regel gilt für jedes Modul):

     ```ts
     export {InstancedVOBufferGeometry} from './InstancedVOBufferGeometry.js';
     export {InstancedVertexObjectGeometry} from './InstancedVertexObjectGeometry.js';
     export {VOBufferGeometry} from './VOBufferGeometry.js';
     export {VOBufferPool} from './VOBufferPool.js';
     export {VOUtils} from './VOUtils.js';
     export {VertexAttributeDescriptor} from './VertexAttributeDescriptor.js';
     export {type AttributeBuffer, type AttributeBufferLayout, VertexObjectBuffer} from './VertexObjectBuffer.js';
     export {VertexObjectDescriptor} from './VertexObjectDescriptor.js';
     export {VertexObjectGeometry} from './VertexObjectGeometry.js';
     export {VertexObjectPool} from './VertexObjectPool.js';
     export {VertexObjects} from './VertexObjects.js';
     export {cloneVertexObjectDescription, type VertexAttributeUsageOverrides} from './cloneVertexObjectDescription.js';
     export {voBuffer, voIndex, voInitialize} from './constants.js';
     export {getDescriptorOf} from './getDescriptorOf.js';
     export type {
       BufferLike,
       DrawUsageType,
       FrozenVertexAttributeDescription,
       FrozenVertexObjectDescription,
       TouchBuffersType,
       TouchInstancedBuffersType,
       TypedArray,
       VAComponentsDescription,
       VAComponentsType,
       VADescription,
       VASizeDescription,
       VASizeType,
       VertexAttributeDataType,
       VertexAttributeDescription,
       VertexAttributeMethods,
       VertexAttributesType,
       VertexAttributeUsageType,
       VertexObjectBuffersData,
       VertexObjectDescription,
       VO,
       VOAttrGetter,
       VOAttrSetter,
       VOSortKey,
       VOSortKeyName,
       VOSortOptions,
     } from './types.js';
     ```

     Danach `pnpm exec biome check --write` auf genau diese fünf Dateien; was Biome an Umbruch und
     Sortierung innerhalb der geschweiften Klammern schreibt, gilt. Kein anderes Modul ändert seine
     `public-api.ts`.

  2. **Kommentare, die die Regel falsch beschreibt.** In `packages/twopoint5d/src/stage/StageRenderer.ts`
     Z. 71–72

     ```ts
     // the item as the renderer keeps it, writable; derived, so that it keeps step with StageItem. Not
     // exported: public-api.ts re-exports this module whole
     ```

     wird zu (der Typ bleibt unexportiert, nur der Grund entfällt mit Schritt 1)

     ```ts
     // the item as the renderer keeps it, writable; derived, so that it keeps step with StageItem
     ```

     Z. 643 `// Pipeline / RenderTarget integration — see "Post-processing" in ./README.md` wird
     `// Pipeline / RenderTarget integration — see "Post-processing" in docs/stages.md` (die Datei
     `src/stage/README.md` gibt es nicht, der Abschnitt ist `docs/stages.md:1418`).

     In `packages/twopoint5d/src/texture/animationPlayback.ts` Z. 3–4

     ```ts
     // the playbacks FrameBasedAnimations#add() and AsepriteJson.parse() take; a module of its own,
     // because FrameBasedAnimations.ts is public through `export *`
     ```

     wird zu

     ```ts
     // the playbacks FrameBasedAnimations#add() and AsepriteJson.parse() take; a module of its own, so
     // that the checks of a catalog (checkTextureStoreData.ts) and of an art track
     // (stage-art/artTrack.ts) read them without loading FrameBasedAnimations.ts and the atlas code
     // behind it. Not in public-api.ts
     ```

  3. **§1 der Library-Architektur** (`packages/twopoint5d/docs/architecture.md`). Den zweiten
     Spiegelstrich (Z. 19–28, beginnt »`display/`, `texture/`, `map2d/` (with `chunk-quad-tree/`)…«,
     endet »…carries `@deprecated`.«) ganz ersetzen durch:

     ```markdown
     - Every module names its exports one by one, in `export {…}` and `export type {…}` lists,
       because its files export for their neighbours as well: a new export of a file stays internal
       until it is listed. `export *` is left to `src/index.ts`, which gathers the lists of the
       modules and `events.ts`, and to `map2d/public-api.ts`, which takes in the list of
       `chunk-quad-tree/`. A helper listed only because an earlier release published it carries
       `@deprecated`.
     ```

     Den vierten Spiegelstrich (Z. 33–35, »Type-only exports go through `export type` — …«) ersetzen
     durch:

     ```markdown
     - Type-only exports are marked `type` — an `export type {…}` list, or `type` before a name in a
       list of values —, matching Biome's `useImportType` on the import side.
     ```

     Der erste und der dritte Spiegelstrich bleiben unverändert.

  4. **Schichten-Stapel in §2** (Z. 41–52). Zwei Zeilen zwischen `text/` und `sprites/` einfügen, in
     derselben Spaltenbreite (Name auf 18 Zeichen aufgefüllt):

     ```
     text/             bitmap fonts, text laid out into sprites
     picking/          what lies under a point of the screen: pick targets of the stages
     particles/        CPU particles drawn in one mesh of sprites
     sprites/          sprite kinds built from features
     ```

     Begründung der Stelle (nachgesehen in den Quelldateien ohne Specs): `particles/` importiert
     `sprites/`, `texture/`, `vertex-objects/`, `utils/` und aus `display/` nur den Typ `Motion`;
     `picking/` importiert `sprites/`, `stage/`, `utils/` und `src/events.ts`; kein Modul der Library
     importiert eines der beiden (nur `events.ts` nennt `PickRegistry` per `import type`).

     Den Satz Z. 55–57 »…it names the events of `display/`, `stage/` and `controls/` and types their
     payloads against those modules through `import type` alone.« ändern in »…it names the events of
     `display/`, `stage/`, `controls/` and `picking/` and types their payloads against those modules
     through `import type` alone.« (Umbruch der Zeilen neu, höchstens 100 Zeichen wie der Rest der
     Datei).

  5. **Zwei Abschnitte in §2**, nach dem Abschnitt »### `sprites/`« (beginnt Z. 279) und vor
     »### `text/`« (Z. 312), in dieser Reihenfolge (sie folgen dem Stapel von unten nach oben);
     Umbruch höchstens 100 Zeichen:

     ```markdown
     ### `particles/`

     Small effects that live on their own — a breath, drips, sparks, snow — on top of the sprite layer.
     A `ParticleEmitter` is a `Group` around one `FeatureSprites` mesh it owns, of an internal kind
     (`particleKind.ts`): `InstancePosition`, a placement that lays every particle into the plane of the
     view, `QuadSize`, `Rotation`, `AtlasFrame`, `TextureColor`, `Tint` and `Fade`. It simulates the
     particles of one `ParticleDef` on the CPU — plain data, which `particleDef.ts` checks and
     deep-freezes —, and a step with a camera draws them in the order of their view depth, sorted
     through `sortSlots()` of `vertex-objects/`. `capacityOf()` counts the most particles a def can have
     alive at once, one burst at a time. `step()` answers in the words of a frame step, the `Motion` of
     `display/`. The module imports `sprites/`, `texture/`, `vertex-objects/` and `utils/`, and from
     `display/` only the type `Motion`; nothing else in the library imports it.
     `src/particles/hot-path-allocations.particles.spec.ts` holds its steps free of allocations. The
     guide is the section [Particles](./sprites.md#particles) of `docs/sprites.md`.

     ### `picking/`

     What lies under a point of the screen, for a mouse, a finger and a keyboard focus alike.
     `PickRegistry` keeps the pick targets of the stages of a page — an anchor, hit objects, a label, a
     place in the focus order — and the occluders of each stage. `pick()` casts a ray from the camera of
     a stage, or of the top layer of a `StageDirector` that takes the pick, against the hit objects and
     the occluders, and then looks for the nearest anchor within a square of `tolerancePx`;
     `pickAsync()` picks sprite targets on the GPU through a `SpritePicker` of `sprites/`; `project()`,
     `screenBounds()` and `focusOrder()` give DOM markers, a focus cycle and screen readers what they
     need. The registry owns nothing it is handed and holds a stage only while a target or occluders of
     it are registered; after every change it emits `OnPickTargetsChanged` of `src/events.ts`. The
     module imports `sprites/`, `stage/`, `utils/` and `src/events.ts`; nothing else in the library
     imports it, and `events.ts` names `PickRegistry` through `import type` alone.
     `src/picking/hot-path-allocations.picking.spec.ts` holds `project()` of an unchanged scene free of
     allocations. The guide is the section [Pointing at things](./stages.md#pointing-at-things) of
     `docs/stages.md`.
     ```

     Die Fakten darin sind nachgesehen: `particleKind.ts:25` (Feature-Liste, `ViewPlacement` ist die
     Platzierung in der Ebene der Ansicht), `ParticleEmitter.ts:149–151` (Tiefen-Sortierung über
     `sortSlots()`), `capacityOf.ts` (TSDoc), `ParticleEmitter.ts:2` (`import type {Motion}`),
     `PickRegistry.ts:154–169` (TSDoc der Klasse), `:368–373` (`pick()`), `:392` (`pickAsync()`),
     `hot-path-allocations.picking.spec.ts:29`, `:40`; Überschriften `docs/sprites.md:2167`
     `## Particles`, `docs/stages.md:3136` `## Pointing at things`. Weicht beim Schreiben etwas vom Code
     ab, gilt der Code, und die Abweichung kommt in den Report.

  6. **§5 der Monorepo-Architektur** (`docs/architecture.md`, DEP-002). Im Absatz Z. 556–561 nach dem
     Satz »…— a range across two minors would vouch for one no gate has ever run against.« einfügen:

     ```markdown
     The library also reaches past the typed API of `three` in places — the animation loop of a
     renderer (`renderer._animation`, `packages/twopoint5d/src/display/AnimationLoopHold.ts`) and the
     context-loss listener of the WebGL backend (`backend._onContextLost`,
     `packages/twopoint5d/src/display/canvasHandover.ts`) —, which a minor may move without notice.
     ```

     Schritt 3 der Liste (Z. 565–568) wird:

     ```markdown
     3. check `packages/twopoint5d/src/testing/threeInternals.ts` and every place that names a version
        of `three`
        (`git grep -nE "three 0\.[0-9]+|r1[0-9]{2}|@types/three@" -- packages`) against the
        sources of the new release, and raise the minor that `packages/twopoint5d/README-pkg.md`
        names;
     ```

     Den Absatz danach mit Umbruch bei höchstens ~90 Zeichen wie die Umgebung setzen. Sonst ändert
     sich §5 nicht.

  7. **README des Pakets** (`packages/twopoint5d/README-pkg.md`, das `scripts/publishNpmPkg/releaseFiles.mjs:18`
     als README veröffentlicht). Nach dem Satz Z. 11–12 »three.js, `@spearwolf/eventize` and
     `@spearwolf/signalize` are peer dependencies; a TypeScript project adds `@types/three` as well.«
     einfügen:

     ```markdown
     This release supports three 0.187 — `three` and `@types/three` `~0.187.0` —: the library follows
     the 0.x minors of three.js one at a time, and a newer `three` is a peer conflict until the release
     that supports it.
     ```

     Die Schreibweise `three 0.187` ist Absicht: das `git grep` aus Schritt 3 von §5
     (`three 0\.[0-9]+`) findet sie beim nächsten Bump. Der Rest des Absatzes bleibt, auch
     `npm view @spearwolf/twopoint5d peerDependencies`.

  8. **Kein CHANGELOG-Eintrag.** Die veröffentlichte Fläche bleibt Name für Name dieselbe (Prüfung im
     Verify), kein Verhalten ändert sich; der README-Satz ist Doku. Kein Katalog-, Skill- oder
     Guide-Text ändert sich.

- Verify (vom Repo-Root; `W=/tmp/claude-1000/s/414776442876/scratchpad/remediation`):

  ```bash
  pnpm run ci && (cd packages/twopoint5d && node --input-type=module - -- . src/index.ts < "$W/paket-10.listExports.mjs" | sed 's/^src\/index.ts: //' | tr ',' '\n' | sed 's/^ //' | diff "$W/paket-10.exports-before.txt" -)
  ```

  Der zweite Teil listet alle 590 veröffentlichten Namen von `src/index.ts` samt Art (Wert oder
  `type`) und vergleicht sie mit der Liste vor dem Paket (`paket-10.exports-before.txt`, erzeugt in
  Zug 0 auf `b6eb7904`); jede Zeile Diff ist ein Fehler. Das Skript `paket-10.listExports.mjs` liegt im
  Arbeitsverzeichnis, nicht im Repo, und importiert `@typescript/typescript6` aus dem Workspace. Der
  Katalog-Check in `pnpm run ci` hält zusätzlich jeden Namen gegen seinen Eintrag.
- Commit: `refactor(twopoint5d): name every module's exports one by one, place particles and picking in the architecture doc, and name the supported three minor in the package readme`
- Verlauf:
  - 2026-12-10 Zug 0: Detailplan steht · API-007 unverändert (`stage/public-api.ts:7`, `text/…:1`, `controls/…:1`, `utils/…:1`), dazu `vertex-objects/public-api.ts:1–15` (nur `export *`, im Audit nicht genannt) · IMPL-002 unverändert, `StageRenderer.ts:586` nach `:643` gewandert, `architecture.md` Stapel nach Z. 41–52, Satz zu `events.ts` nach Z. 55–57 · DEP-002 umgeformt: §5 trägt die Begründung seit vor dem Audit (`git show 5ae68bb9:docs/architecture.md`, Z. 528–532; heute Z. 556–561), offen sind README-Version und Interna-Satz · CONS-008 und READ-003 nach 10b–10h abgeteilt (Plan) · Nebenbefund `CameraFlight.ts:189–190` aus »Offene Befunde« nach 10c · keine offenen Folgen im Plan · Baseline `paket-10.exports-before.txt` (590 Namen) und `paket-10.listExports.mjs` im Arbeitsverzeichnis
  - 2026-12-10 Zug 1: Implementierer beauftragt (sonnet, effort low, `paket-10.impl-0.json`)
  - 2026-12-10 Zug 2: Report FERTIG · 10 Dateien geändert (5× public-api.ts, StageRenderer.ts, animationPlayback.ts, 2× architecture.md, README-pkg.md) · Arbeitsbaum schmutzig · Verify exit=0 (`paket-10.verify.log`), Export-Diff leer
  - 2026-12-10 Zug 3: Review (sonnet, low): API-007, IMPL-002, DEP-002 behoben · wichtig: `StageRenderer.spec.ts:1980` verweist auf `./README.md`, `docs/proposals/pool-sorting.md:65` nennt `export type *` · Diff `paket-10.diff`
  - 2026-12-10 Zug 4 Runde 1: beide wichtig-Befunde an denselben Implementierer (Resume e4ed8086)
  - 2026-12-10 Zug 4 Runde 1: Report FERTIG, beide Stellen geändert · Verify exit=0 (`paket-10.verify-1.log`) · Nachreview (`paket-10.review-1.json`): beide erledigt, keine neuen Befunde · Diff `paket-10.diff-1`
  - 2026-12-10 Zug 5: Commit 269ae20a

## Abgleich

| Finding | Fundstelle Audit | heute (`b6eb7904`) | Urteil |
| --- | --- | --- | --- |
| API-007 | `stage/public-api.ts:7`, `text/public-api.ts:1`, `controls/public-api.ts:1`, `utils/public-api.ts:1` | unverändert; `stage/` mit 15 `export *`/`export type *`-Zeilen (Z. 7–22, 40–41), `text/` Z. 1, 3, `controls/` Z. 1–2, `utils/` Z. 1, 3–6; dazu `vertex-objects/public-api.ts:1–15` | unverändert, um `vertex-objects/` ergänzt |
| IMPL-002 | `architecture.md:19`, `:39`, `:56`, `StageRenderer.ts:586`, `animationPlayback.ts:3` | §1-Aufzählung Z. 19–28 ohne `particles/`, `picking/`; Stapel Z. 41–52 ohne beide; `events.ts`-Satz Z. 55–57 ohne `picking/`, obwohl `events.ts:357` `OnPickTargetsChanged` definiert; `StageRenderer.ts:643` verweist auf `./README.md`, die es in `src/stage/` nicht gibt; `animationPlayback.ts:3–4` begründet mit `export *`, das `texture/public-api.ts` nicht hat | unverändert, Kommentar verschoben |
| DEP-002 | `pnpm-workspace.yaml:18`, `packages/twopoint5d/package.json:77`, `:78` | Catalog `three: ~0.187.0` Z. 18, `@types/three` Z. 14; Peers `package.json:75–76`; Begründung der Enge steht in `docs/architecture.md` §5 Z. 556–561 (in `5ae68bb9` schon Z. 528–532), Schritte eines Bumps Z. 563–571; `README-pkg.md:11–20` nennt keine three-Version | umgeformt: nur README-Version und Interna-Satz offen |

## Abweichungen von der Empfehlung, mit Grund

- **API-007** wird jetzt umgesetzt, nicht »beim nächsten Anfassen« — »Entscheidungen«: info-Findings
  voll umsetzen. `vertex-objects/public-api.ts` kommt dazu, weil die Empfehlung eine Regel für alle
  Module will und die Datei nur `export *` trägt. `export *` bleibt in `src/index.ts` und in
  `map2d/public-api.ts` für `chunk-quad-tree/public-api.ts`: beide sammeln nur Listen, die selbst
  benannt sind.
- **IMPL-002**: Die Empfehlung, `particles/` und `picking/` in die Aufzählung von §1 aufzunehmen,
  entfällt, weil Schritt 3 die Aufzählung durch die eine Regel ersetzt. Für `animationPlayback.ts`
  schlägt das Audit »kein Zyklus mit `AsepriteJson`« als Grund vor; einen solchen Zyklus gibt es
  nicht (`AsepriteJson.ts:9` importiert `FrameBasedAnimations.ts`, umgekehrt nichts,
  `FrameBasedAnimations.ts:1–13`). Der Grund, der heute trägt: `checkTextureStoreData.ts:8` und
  `stage-art/artTrack.ts:2` lesen die Playbacks, ohne `FrameBasedAnimations.ts` zur Laufzeit zu laden
  (`artTrack.ts:1` importiert von dort nur einen Typ).
- **DEP-002**: §5 begründet die Enge schon; ergänzt wird die Kopplung an three-Interna, die das Audit
  als zweiten Grund nennt, und die Version im veröffentlichten README (nicht im Root-README, das auf
  `npm view` verweist und außerhalb des `git grep` von Schritt 3 liegt).
- **Kein CHANGELOG**: siehe Schritt 8.

## Schnitt in Zug 0

»Entscheidungen« (Folgerung zu READ-003, CONS-008 …): Zug 0 von Paket 10 teilt den Struktur-Umbau.
Geschnitten nach Modul, nicht nach Finding, weil CONS-008 und READ-003 dieselben Dateien treffen
(Director, Kamera-Rig, Stage-Art, Visibilitoren) und ein Umbau je Datei nur einmal gelesen und
reviewt werden soll. Die Blöcke 10b–10h im Plan tragen Fundstellen und Regeln; ihre Paketdateien
legt ihr eigener Zug 0 an.

## Findings im Volltext

**API-007 · info · packages/twopoint5d/src/stage/public-api.ts:7** — Öffentliche Exporte aller Module einzeln benennen statt per `export *`
`display/`, `texture/`, `map2d/`, `sprites/`, `stage-art/`, `particles/` und `picking/` zählen ihre Exporte einzeln auf; `text/`, `controls/` und `utils/` nutzen `export *`, `stage/` mischt beides. Das ist dokumentierte Absicht (`docs/architecture.md` §1: Module, deren Dateien auch für Nachbarn exportieren, benennen einzeln, die anderen re-exportieren ganz), und der Katalog-Check hält jeden öffentlichen Export zu einem Eintrag oder zur `plumbing.yaml`, sodass ein versehentlicher Export das Gate rot macht. Was bleibt: bei `export *` steht die API-Fläche nicht im Diff der `public-api.ts`, und die Regel, welche Datei wie exportiert, muss man nachschlagen (`StageRenderer.ts:71–74` lässt dafür eigens einen Typ unexportiert).
Weitere Fundstellen: `packages/twopoint5d/src/text/public-api.ts:1`, `packages/twopoint5d/src/controls/public-api.ts:1`, `packages/twopoint5d/src/utils/public-api.ts:1`
Empfehlung: Ohne Druck: die verbleibenden `export *` beim nächsten Anfassen der jeweiligen `public-api.ts` auf benannte Listen umstellen, dann gilt eine Regel für alle Module und §1 der Architektur-Doku schrumpft auf einen Satz.

**IMPL-002 · low · packages/twopoint5d/docs/architecture.md:39** — Architektur-Doku und Kommentare an den Stand des Codes angleichen
`docs/architecture.md` kennt die beiden neuen Module nicht: der Schichten-Stapel in §2 und die Abschnitte darunter führen `particles/` und `picking/` nicht, §1 nennt sie nicht unter den Modulen, die ihre Exporte einzeln aufzählen (beide tun es, `particles/public-api.ts:1`, `picking/public-api.ts:1`), und §2 schreibt `events.ts` nur die Events von `display/`, `stage/` und `controls/` zu, obwohl dort jetzt auch `OnPickTargetsChanged` steht. Das Dokument ist laut `AGENTS.md` die Quelle für die Schichtung — wo `picking/` (importiert `stage/` und `sprites/`) und `particles/` (importiert `display/`, `sprites/`, `texture/`) im Stapel stehen, muss man heute aus den Imports lesen. Dazu zwei veraltete Kommentare: `StageRenderer.ts:586` verweist auf eine `./README.md`, die es in `src/stage/` nicht gibt, und `animationPlayback.ts:3` begründet das Modul mit einem `export *`, das `texture/public-api.ts` nicht mehr hat.
Weitere Fundstellen: `packages/twopoint5d/docs/architecture.md:19`, `:56`, `packages/twopoint5d/src/stage/StageRenderer.ts:586`, `packages/twopoint5d/src/texture/animationPlayback.ts:3`
Beleg: Schichten-Stapel `architecture.md:39–50`: `controls/ map2d/ stage-art/ text/ sprites/ stage/ display/ texture/ vertex-objects/ utils/` — ohne `particles/` und `picking/`
Empfehlung: `particles/` und `picking/` in den Stapel und in die Aufzählung von §1 aufnehmen, je einen kurzen Abschnitt nach dem Muster von `stage-art/` schreiben und den Satz zu `events.ts` um `picking/` ergänzen; den Kommentar in `StageRenderer.ts` auf den Abschnitt in `docs/stages.md` zeigen lassen und den in `animationPlayback.ts` auf den tatsächlichen Grund umschreiben (kein Zyklus mit `AsepriteJson`, nicht öffentlich).

**DEP-002 · low · pnpm-workspace.yaml:18** — Peer-Range von three bewusst gegen Nutzerseite abwägen
`three` und `@types/three` stehen im Catalog als `~0.187.0`, und das veröffentlichte Manifest übernimmt die Range unverändert (`packages/twopoint5d/dist/package.json` von 0.26.0: `"three": "~0.187.0"`). Die Library akzeptiert damit nur 0.187.x; jede three-Minor erzeugt bei Nutzern eine Peer-Warnung oder einen Peer-Fehler, bis ein neuer Library-Release erscheint. three bricht in WebGPU und TSL häufig, und die Library koppelt sich an Interna (`renderer._animation`, `backend._onContextLost`) — die Enge ist vertretbar, steht als Entscheidung aber nirgends.
Weitere Fundstellen: `packages/twopoint5d/package.json:78`, `packages/twopoint5d/package.json:77`
Beleg: `three: ~0.187.0` im Catalog; `peerDependencies: {"three": "catalog:"}`; `dist/package.json`: `"three":"~0.187.0"`
Empfehlung: Die enge Range behalten, solange nur 0.187 getestet ist, und den Grund in `docs/architecture.md` §5 neben die Schritte eines Bumps schreiben; im README des Pakets die unterstützte three-Version nennen.
Entscheidung (2026-12-10, Nutzer, siehe Plan): eng lassen und begründen.

## Urteil des Reviewers

- API-007: behoben — `public-api.ts` von `controls/`, `text/`, `utils/`, `stage/`, `vertex-objects/` mit benannten Listen; `export *` nur noch in `src/index.ts` und `src/map2d/public-api.ts:6`; Export-Diff leer
- IMPL-002: behoben — `packages/twopoint5d/docs/architecture.md` §1 ab Z. 18, Stapel Z. 41–42, `events.ts`-Satz Z. 53, Abschnitte `particles/` ab Z. 309 und `picking/` ab Z. 324; `StageRenderer.ts:642`, `animationPlayback.ts:3–6`; Zwilling `StageRenderer.spec.ts:1980` in Runde 1 mitgezogen
- DEP-002: behoben — `docs/architecture.md` §5 nennt die three-Interna und den README-Schritt beim Bump; `README-pkg.md:12–14` nennt three 0.187
- Kleine Befunde: keine
