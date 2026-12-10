# Paket 12 — Nachtrag zu 7: Pixel Ratio des `Canvas2DStage`

Gehört zu `./remediation-plan.md`. Dort stehen Marke, Hash und der Stand des
Laufs, hier die Einzelheiten dieses Pakets. Bei Widerspruch gilt der Plan.

- Findings: — (Folge aus Paket 7, Symptom derselben Ursache wie CONS-003) · dazu
  Nebenbefund gleicher Ursache, in Zug 0 aufgenommen: die Ausnahmeliste »Invalid
  input is refused« in `AGENTS.md:193–206` und im Skill
  `packages/twopoint5d/skills/using-twopoint5d/references/pitfalls.md:37–44` nennt
  die `pixelRatio` der Größenkette nicht (low, vorbestehend)
- Folge von: Paket 7
- Ziel: Ein `Canvas2DStage` reicht die Pixel Ratio seines Containers an seinen
  `StageRenderer` weiter, sodass eine Pipeline auf dessen `stageRenderer` unter HiDPI
  Render-Targets in der Auflösung des Zeichenpuffers bekommt; Lookbook und Guide geben
  die Ratio mit.
- Modell: mittlere Stufe
- Effort: low
- Dateien:
  - `packages/twopoint5d/src/stage/Canvas2DStage.ts`
  - `packages/twopoint5d/src/stage/Canvas2DStage.spec.ts`
  - `packages/twopoint5d/src/stage/OrthographicProjection.ts` (nur TSDoc, Z. 119–120)
  - `packages/twopoint5d/src/stage/ParallaxProjection.ts` (nur TSDoc, Z. 126–127)
  - `packages/twopoint5d/docs/stages.md` (Abschnitt »A 2D canvas as a stage:
    `Canvas2DStage`«, Z. 3082–3128)
  - `packages/twopoint5d/CHANGELOG.md` (`[Unreleased]`: `### Added`, `### Migration Guide`)
  - `packages/twopoint5d/skills/using-twopoint5d/references/pitfalls.md` (Z. 37–44)
  - `AGENTS.md` (Z. 193–206)
  - `apps/lookbook/src/pages/lookbook/demos/quadtree-playground.astro` (Z. 38–44)

## Entscheidungen dieses Pakets (Zug 0)

**Weg der Ratio: dritter Parameter `pixelRatio`, nicht `renderer.getPixelRatio()`.**
Paket 7 hat CONS-003 so gelöst, dass die Render-Targets eines `StageRenderer` die
Ratio aus seinem `resize()` lesen und `renderer.getPixelRatio()` nicht mehr
(`StageRenderer.ts:163–171`, `StageRendererTargets.ts:47–53`). Läse der
`Canvas2DStage` die Ratio wieder vom Renderer, gäbe es die zwei Quellen zurück, die
CONS-003 beseitigt hat. Dazu kommt: die Ratio ist »Pixel des Zeichenpuffers je Einheit
von `width` und `height`« (`IStage.ts:19–20`, `StageRenderer.ts:524–527`), also eine
Eigenschaft des Paares aus Größe und Einheit, die nur der Aufrufer kennt; unter
`Display#pixelZoom` zählt die Größe schon Pufferpixel und die Ratio ist `1`
(`Display.ts:1106–1111`). `DisplayEventProps` tragen sie (`Display.ts:1536`,
`display/types.ts:11`), `OnDisplayResize` liefert also alle drei Werte. Die Signatur
folgt `StageRenderer#resize(width, height, pixelRatio = 1)` und
`Stage2D#resize(…, pixelRatio = 1)`.

**Was eine Ratio ≠ 1 am `Stage2D` des `Canvas2DStage` ändert: nichts an View und
Kamera.** Die View-Specs des `Canvas2DStage` sind `{fit, width, height}` ohne
`pixelSnap` (`Canvas2DStage.ts:28`, `:217`); `fitIntoRectangle()` liest die Ratio nur
unter `pixelSnap` (`fitIntoRectangle.ts:263–272`, `:363–368`), und die `pixelRatioX/Y`
der Projektion sind Container durch View, nicht die übergebene Ratio
(`planeProjection.ts:174`). Die Ratio wirkt allein auf die Render-Targets des
`stageRenderer`: das interne Target des Whole-Picture-Modus und das Pass-Target unter
einem komponierenden Parent haben `max(1, floor(width · pixelRatio · scale))`
(`StageRendererTargets.ts:208–216`). Ohne Ratio bekommt eine Pipeline auf dem
`stageRenderer` unter HiDPI Targets in Containergröße bei Ratio 1 — gröber als der
Zeichenpuffer.

**Ungültige Ratio: weiterreichen, nicht ablehnen.** `setContainerSize()` prüft Breite
und Höhe genau so, wie `StageRenderer#resize()` sie prüft, nur im eigenen Namen
(`Canvas2DStage.ts:281–284`: »checked here although StageRenderer#resize() checks the
same«), und reicht 0 und negative Werte unverändert weiter (`:278`). Für die Ratio
prüft `StageRenderer#resize()` nichts, sondern nimmt eine ausgelassene oder keine
endliche Zahl über 0 als `1` (`StageRenderer.ts:524–537`), ebenso `Stage2D#resize()`
(`Stage2D.ts:343–349`) und `fitIntoRectangle()` (`fitIntoRectangle.ts:279`, `:364`).
`setContainerSize()` folgt dem: die Ratio geht unverändert an
`StageRenderer#resize()`, und die TSDoc sagt, dass dort eine ungültige als `1` zählt.
Eine Ablehnung nur hier machte den `Canvas2DStage` zum einzigen Empfänger der Kette,
der wirft, wo sein eigener `StageRenderer` annimmt.

**Nebenbefund ins Paket: die Ausnahmeliste.** AGENTS.md sagt: »The one exception are
the measures a layout may hand in anew with every frame … A new measure of that kind
joins this list; every other input throws.« Die Ratio kommt mit jedem
`OnDisplayResize` neu (unter `AdaptiveResolution` auch während des Laufs) und fällt auf
`1` zurück — sie ist ein solches Maß, aber die Liste in `AGENTS.md:193–206` und ihre
Kopie für Konsumenten in `pitfalls.md:37–44` nennen sie nicht. Das war schon im
Basis-Commit so (`git show 5ae68bb9:…/StageRenderer.ts` Z. 470/480,
`…/Stage2D.ts` Z. 349, `…/fitIntoRectangle.ts` Z. 279/364, `…/pitfalls.md` Z. 41).
Der neue Parameter dieses Pakets gehört in diese Liste; ihn allein dort zu nennen,
während `StageRenderer#resize()`, an das er weiterreicht, fehlt, machte die Liste auf
neue Art falsch. Deshalb nennt das Paket die ganze Kette — dieselbe Ursache, zwei
Absätze Doku und zwei `@param`-Zeilen.

**Kein Browser-Test.** Das Paket ändert keinen Render- und keinen GPU-Puffer-Code, nur
die Weitergabe einer Zahl. Die Bemessung der Targets nach der Ratio hält
`StageRenderer.spec.ts:3967` (»sizes its render targets by the pixel ratio of its
resize(), not by the one of the renderer«), und der neue Regressionstest liest die
Größe des Pass-Targets über `asPassNode()` direkt aus. `stage-canvas2d.test.js:46`
ruft `setContainerSize(64, 64)` gegen ein 64×64-Target und bleibt mit Ratio 1 gültig.

**Katalog unverändert.** `packages/twopoint5d/catalog/stages/canvas-2d-stage.md` nennt
`setContainerSize()` nicht (Lead, »Good for«, »Not for«, »Saves you from« gelesen); die
Skill-Dateien unter `packages/twopoint5d/skills/using-twopoint5d/` nennen den
`Canvas2DStage` nicht (`git grep Canvas2DStage packages/twopoint5d/skills` leer) — nur
`pitfalls.md` wegen der Ausnahmeliste.

**Migrationshinweis.** Gegenüber 0.26.0 hat eine Pipeline auf dem `stageRenderer` eines
`Canvas2DStage` unter HiDPI gröbere Targets, solange die Ratio nicht übergeben wird
(Folge der Änderung aus Paket 7). »Entscheidungen« im Plan verlangt zu jeder
Verhaltensänderung einen Migrationshinweis: eigener Unterabschnitt im Migration Guide.
Kein **BREAKING**: der Aufruf ohne Ratio kompiliert und zeichnet dasselbe Bild, nur die
Targets einer Pipeline sind gröber — wie Paket 7 die gleiche Änderung für eigene Hosts
eingetragen hat (`CHANGELOG.md:32`).

## Vorgehen

1. **Regressionstest zuerst, rot sehen.** In `Canvas2DStage.spec.ts`, im
   `describe('sizes', …)` (ab Z. 416), hinter dem Test »setContainerSize() hands a size
   of 0 and a negative one on to the stage renderer as they are« (Z. 525–537), einen
   Test anlegen:

   ```ts
   test('setContainerSize() hands the pixel ratio on: the stage renderer and its stage carry it, and a pass target of the stage renderer has the size of the drawing buffer', () => {
     // asPassNode() builds its target with the output buffer type and the samples of the renderer
     const renderer = Object.assign(makeRenderer(), {getOutputBufferType: () => FloatType, samples: 0});
     const stage = new Canvas2DStage(renderer, makeCanvas());

     stage.setContainerSize(320, 240, 2);

     expect(stage.stageRenderer.pixelRatio).toBe(2);
     expect(stage.stage.containerPixelRatio).toBe(2);
     const node = stage.stageRenderer.asPassNode(renderer) as unknown as {value: {image: {width: number; height: number}}};
     expect([node.value.image.width, node.value.image.height]).toEqual([640, 480]);
   });
   ```

   `FloatType` aus `three/webgpu` importieren (der Import in Z. 2 holt schon
   `PassNode`, `SpriteMaterial`, `WebGPURenderer` von dort). Lauf:
   `pnpm nx test twopoint5d -- src/stage/Canvas2DStage.spec.ts` — vor dem Fix rot
   (`pixelRatio` bleibt `1`, Target `[320, 240]`; Vitest prüft keine Typen, der dritte
   Parameter läuft also schon). Den roten Lauf in den Report.
2. **Fix in `Canvas2DStage.ts`.**
   - Signatur Z. 280: `setContainerSize(width: number, height: number, pixelRatio = 1): void`.
   - Z. 291: `this.stageRenderer.resize(width, height, pixelRatio);` — die Ratio ungeprüft
     weiter, siehe »Ungültige Ratio« oben.
   - Kommentar Z. 288–290 ersetzen durch: `// the renderer hands size and ratio on to every
     stage it holds, this one included: its own width and height then answer the
     container, and a render target built behind a pipeline set on it gets the size of
     the drawing buffer instead of the 1×1 minimum` (umbrechen wie die Umgebung, ~100
     Spalten).
   - TSDoc Z. 271–279 so fassen (Wortlaut, umbrochen auf die Breite der Datei):

     ```
     Hands the size of the area the stage is drawn into and the pixels of the drawing
     buffer per unit of it — the `width`, `height` and `pixelRatio` a `Display` reports
     with `OnDisplayResize`, for one — to {@link stageRenderer}, which hands them on to
     {@link stage}: the stage takes its camera from the size, and before the first call
     nothing is drawn. The ratio leaves the view of the canvas as it is; it sizes the
     render targets of a pipeline set on {@link stageRenderer}, which have the size of
     the container without it. A `pixelRatio` that is left out, or that is not a finite
     number above 0, goes on to `StageRenderer#resize()` as it is and counts as `1`
     there.

     Width and height must be finite numbers: `NaN` and an infinite value are refused
     with a `RangeError` that names this call, before the size reaches the renderer — on
     a disposed stage as well. A width or a height of 0 or below goes on to
     `StageRenderer#resize()` as it is.
     ```

   - TSDoc des Felds `stageRenderer` Z. 55–59: »{@link setContainerSize} hands it the
     size of the container« → »{@link setContainerSize} hands it the size of the
     container and its pixel ratio«.
3. **Bestehende Tests mitziehen** in `Canvas2DStage.spec.ts`:
   - »setContainerSize() hands a size of 0 and a negative one on to the stage renderer
     as they are« (Z. 525–537): Titel → »setContainerSize() hands a size of 0, a negative
     one and a pixel ratio that is no finite number above 0 on to the stage renderer as
     they are«; einen dritten Aufruf `stage.setContainerSize(320, 240, NaN)` dazu;
     erwartet `resize.mock.calls` `[[0, 0, 1], [-320, 240, 1], [320, 240, NaN]]`.
4. **Zwei weitere Tests** im selben `describe('sizes', …)`:
   - »a pixel ratio left out, or one that is no finite number above 0, counts as 1 at the
     stage renderer«: `setContainerSize(320, 240, 2)`, dann `setContainerSize(320, 240)`
     → `stageRenderer.pixelRatio` `1`; `setContainerSize(320, 240, 2)`, dann
     `setContainerSize(320, 240, NaN)` → `1`; `stage.stage.containerPixelRatio` jeweils
     ebenso `1`.
   - »the pixel ratio leaves the view of the canvas as it is, contain and cover«: für
     `fit` `'contain'` und `'cover'` (`test.each` oder Schleife) mit `makeCanvas()`
     (32×16): `setContainerSize(320, 240, 1)`, `stage.stage.width`/`height` und
     `stage.projection.getViewRect().width`/`height` merken, dann
     `setContainerSize(320, 240, 2)` → alle vier Werte gleich. Für `'contain'` sind es
     `[32, 24]` wie im Test Z. 193–195.
5. **TSDoc der Projektionen**, je die `@param pixelRatio`-Zeile:
   - `OrthographicProjection.ts:119–120` und `ParallaxProjection.ts:126–127`: »… read by
     `pixelSnap` alone; `1` where it is left out.« → »… read by `pixelSnap` alone; `1`
     where it is left out or is not a finite number above 0.« (das tut
     `fitIntoRectangle()` mit ihr, `fitIntoRectangle.ts:364`).
6. **Ausnahmeliste in `AGENTS.md:193–206`.** Den Satz ab »The one exception are the
   measures …« so fassen (Rest des Absatzes bleibt, auf ~90 Spalten umbrechen wie die
   Datei):

   ```
   The one exception are the measures a layout may hand in anew
   with every frame: `Display#pixelZoom`, `#maxPixelRatio`, `#maxPixels`,
   `#resolutionScale` and `#maxDeltaTime`, `Chronometer#maxDeltaTime`, the options
   `maxPixelRatio` and `maxPixels` of `new Display()`, `pixelZoom`, `minPixelZoom` and
   `maxPixelZoom` of `fitIntoRectangle()`, and the `pixelRatio` that comes with a size —
   of `fitIntoRectangle()`, of `updateViewRect()` of `OrthographicProjection` and
   `ParallaxProjection`, of `Stage2D#resize()`, of `StageRenderer#resize()` (a
   `StageDirector`'s included) and of `Canvas2DStage#setContainerSize()`. They count an
   invalid value — the `NaN` of a container 0 pixels wide while the page lays it out, a
   negative one — as the value that leaves them without effect (`0`; `1` for
   `resolutionScale`, the `pixelZoom` of `fitIntoRectangle()` and every `pixelRatio`;
   `minPixelZoom` and `maxPixelZoom` do not apply), and their TSDoc says so: …
   ```

7. **Ausnahmeliste im Skill**, `pitfalls.md:37–44`: hinter »`pixelZoom`, `minPixelZoom`
   and `maxPixelZoom` of `fitIntoRectangle()` and of the fit of a projection« einfügen:
   », and the `pixelRatio` that comes with a size — of `fitIntoRectangle()`, of
   `updateViewRect()` of a projection, of `resize()` of a `Stage2D`, a `StageRenderer`
   and a `StageDirector`, and of `Canvas2DStage#setContainerSize()` —, which falls back
   to `1`«; die Klammer mit den beiden Links bleibt am Satzende. Keine neuen Links
   (`skill.test.mjs` hält die Links des Skills).
8. **Guide `docs/stages.md`**:
   - Z. 3106 (im `ts check`-Block): `display.onResize(({width, height, pixelRatio}) =>
     overlay.setContainerSize(width, height, pixelRatio));` — der Kommentar darüber
     (»the stage drives its own StageRenderer: hand it the size and call render() once
     per frame«) → »… hand it the size and the pixel ratio and call render() once per
     frame«.
   - Neuer Spiegelstrich direkt vor dem `render()`-Spiegelstrich (Z. 3120):

     ```
     - `setContainerSize(width, height, pixelRatio)` hands the stage the size of the
       container and the pixels of the drawing buffer per unit of it, both from
       `OnDisplayResize`. The ratio leaves the view of the canvas as it is; it sizes the
       render targets of a pipeline on `overlay.stageRenderer` in pixels of the drawing
       buffer. Left out, it counts as `1`, and those targets have the size of the
       container.
     ```

   - Die Überschrift des Abschnitts bleibt (URL-Vertrag, Anker
     `#a-2d-canvas-as-a-stage-canvas2dstage` im Katalog).
9. **Lookbook** `quadtree-playground.astro:39–41`:
   `[OnDisplayResize]: ({width, height, pixelRatio}: DisplayEventProps) => {
   visual.canvasStage.setContainerSize(width, height, pixelRatio); },`
10. **CHANGELOG** `packages/twopoint5d/CHANGELOG.md`, `[Unreleased]`, nach dem Skill
    `updating-changelog`:
    - Unter `### Added`, als letzter Eintrag (vor `### Changed`, Z. 25):
      »- add the `pixelRatio` of `Canvas2DStage#setContainerSize(width, height,
      pixelRatio)`, the pixels of the drawing buffer per unit of the container — the
      `pixelRatio` of `OnDisplayResize`: it reaches `stageRenderer` and its stage as
      `StageRenderer#resize()` hands it on, and sizes the render targets of a pipeline on
      `stageRenderer` in pixels of the drawing buffer; the view of the canvas stays as it
      is. Left out, or not a finite number above 0, it counts as `1` (see "A 2D canvas as
      a stage: `Canvas2DStage`" in `docs/stages.md`). See the Migration Guide«
    - Unter `### Migration Guide` ein Unterabschnitt direkt hinter »#### A camera of a
      planar projection before its first view« (Z. 121–137), vor »#### Input refused
      where it is taken«:

      ````
      #### A pipeline on the `stageRenderer` of a `Canvas2DStage`

      The render targets of a pipeline set on the `stageRenderer` of a `Canvas2DStage` have their size by the pixel ratio `setContainerSize()` hands in. Pass the `pixelRatio` of `OnDisplayResize` along; without it they have the size of the container at a ratio of 1, coarser than the drawing buffer on a HiDPI screen. A `Canvas2DStage` without a pipeline draws the same picture either way.

      **Before**

      ```ts
      display.onResize(({width, height}) => overlay.setContainerSize(width, height));
      ```

      **After**

      ```ts
      display.onResize(({width, height, pixelRatio}) => overlay.setContainerSize(width, height, pixelRatio));
      ```
      ````

      (schlichte `ts`-Blöcke wie die Nachbarabschnitte, kein `ts check`.)
11. Gate: `pnpm run ci`.

- Verify: `pnpm run ci` (schneller Vorlauf:
  `pnpm nx test twopoint5d -- src/stage/Canvas2DStage.spec.ts`)
- Commit: `fix(stage): hand the pixel ratio of a Canvas2DStage's container on to its stage renderer, and list the pixel ratio among the measures that fall back to 1`
- Verlauf:
  - 2026-12-10 Zug 0: Detailplan steht · Folge aus Paket 7 unverändert
    (`Canvas2DStage.ts:291` `this.stageRenderer.resize(width, height)` ohne Ratio,
    Methode `:280–292`) · Aufrufer ohne Ratio: `quadtree-playground.astro:40`
    unverändert, `docs/stages.md` von `:3104` nach `:3106` gewandert;
    `stage-canvas2d.test.js:46` (Ratio 1 gegen 64×64-Target, bleibt) · Weg: dritter
    Parameter `pixelRatio = 1`, ungeprüft an `StageRenderer#resize()` · Nebenbefund
    gleicher Ursache (Ausnahmeliste ohne `pixelRatio`, `AGENTS.md:193–206`,
    `pitfalls.md:37–44`, vorbestehend seit `5ae68bb9`) ins Paket genommen · offene
    Folgen im Plan: keine weiteren (Paket 8: keine) · »Offene Befunde«: kein Eintrag
    mit derselben Ursache · Restplan unverändert
  - 2026-12-10 Zug 1: Implementierer beauftragt (sonnet, effort low), Report nach `paket-12.impl-0.json`
  - 2026-12-10 Zug 2: Report FERTIG · 9 Dateien (Canvas2DStage.ts/.spec.ts, Orthographic-/ParallaxProjection.ts, docs/stages.md, CHANGELOG.md, pitfalls.md, AGENTS.md, quadtree-playground.astro) · roter Lauf belegt (2 failed) · Arbeitsbaum schmutzig · Verify `pnpm run ci` exit=0 (`paket-12.verify.log`)
  - 2026-12-10 Zug 3: Reviewer (sonnet, effort low) — Folge aus Paket 7 behoben (`Canvas2DStage.ts:285–296`), Ausnahmeliste behoben (`AGENTS.md:193–208`, `pitfalls.md:37–47`) · kritisch 0, wichtig 0, klein 1 · Diff `paket-12.diff`, Report `paket-12.review-0.json`
  - 2026-12-10 Zug 4: keine Runde nötig
  - 2026-12-10 Zug 5: Commit a79a1bbc, Verify `paket-12.verify.log` exit=0 (Code seit Zug 2 unverändert)

## Urteil des Reviewers

- Folge aus Paket 7: behoben — `Canvas2DStage.ts:285–296` reicht die Ratio an `stageRenderer.resize()`; Spec deckt Weitergabe, Pass-Target 640×480, Fallback und unveränderte View (contain, cover); Lookbook `quadtree-playground.astro:39–40` und Guide `docs/stages.md:3105–3125` geben sie mit.
- Nebenbefund Ausnahmeliste: behoben — `AGENTS.md:193–208`, `pitfalls.md:37–47`.
- Klein: `packages/twopoint5d/docs/proposals/pixel-exact-projection-fit.md:10` und `:113–115` — »`Canvas2DStage` and `ClearStage` stay as they are« liest sich, als nähme der `Canvas2DStage` keine Ratio an; die Begründung (eigenes `fit` ohne `pixelSnap`) stimmt weiter, ein Halbsatz zur durchgereichten Ratio würde reichen.

## Findings im Volltext

**Folge aus Paket 7** (Plan, Paket 7, `Folgen:`) —
`packages/twopoint5d/src/stage/Canvas2DStage.ts:291` — `setContainerSize()` ruft
`stageRenderer.resize(width, height)` ohne Pixel Ratio; seit die Render-Targets das
Ratio des `StageRenderer` nehmen statt `renderer.getPixelRatio()`, bekommt eine Pipeline
auf dem `stageRenderer` eines `Canvas2DStage` unter HiDPI Targets mit Ratio 1 (passend
zu seinen Stages, die immer Ratio 1 trugen, aber gröber als vor diesem Paket).

**Wurzel: CONS-003 · low · packages/twopoint5d/src/stage/StageRendererTargets.ts:112**
(in Paket 7 behoben, `0d3d5a97`) — Pixel Ratio der Render-Targets aus derselben Quelle
lesen wie die Stages.
`StageRenderer#resize()` trägt das Pixel Ratio des Hosts und reicht es an die Stages
weiter, an `StageRendererTargets#resize()` aber nur Breite und Höhe. Die Targets
dimensionieren sich mit `renderer.getPixelRatio()` und halten es nur zwischen zwei
`ensure()`-Aufrufen als Cache. Unter einem `Display` stimmen beide Quellen überein —
`DisplaySizer` schreibt sein Ratio per `setDrawingBufferSize(width, height,
pixelRatio)` in den Renderer (`display/DisplaySizer.ts:679`) —, unter einem eigenen
Host (`IStageRendererHost`) rechnen Stages und Targets dagegen mit verschiedenen
Faktoren, sobald er ein anderes Ratio meldet als der Renderer.
Empfehlung: Das Ratio, das der `StageRenderer` trägt, an die Targets durchreichen, oder
in der Doku von `IStageRendererHost` festhalten, dass die Targets dem Ratio des
`WebGPURenderer` folgen und der Host dasselbe melden muss.

**Nebenbefund (Zug 0, vorbestehend) · low · AGENTS.md:193–206,
packages/twopoint5d/skills/using-twopoint5d/references/pitfalls.md:37–44** — Die Liste
der Maße, die einen ungültigen Wert als wirkungslosen nehmen statt zu werfen, nennt die
`pixelRatio` nicht, die `fitIntoRectangle()` (`fitIntoRectangle.ts:279`, `:364`),
`Stage2D#resize()` (`Stage2D.ts:343–349`), `StageRenderer#resize()`
(`StageRenderer.ts:524–537`, auch über `StageDirector#resize()`, `StageDirector.ts:1077`)
und über `fitIntoRectangle()` die `updateViewRect()` von `OrthographicProjection` und
`ParallaxProjection` als `1` nehmen, wenn sie ausgelassen oder keine endliche Zahl über
0 ist. AGENTS.md verlangt für ein solches Maß einen Platz in der Liste (»A new measure of
that kind joins this list; every other input throws«). Im Basis-Commit `5ae68bb9` schon
so.
