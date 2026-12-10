# Paket 16 — Drain: Browser-Tests aufräumen

Gehört zu `./remediation-plan.md`. Dort stehen Marke, Hash und der Stand des
Laufs, hier die Einzelheiten dieses Pakets. Bei Widerspruch gilt der Plan.

- Findings: — (neun Nebenbefunde aus der Befund-Queue, Drain-Runde 1, alle low, alle → Scope)
- Ziel: Die Browser-Tests sagen in Namen und Kommentaren, was sie tun, nutzen die Fixture-Helfer statt eigener Kopien und geben frei, was sie anlegen.
- Modell: mittlere Stufe
- Effort: low
- Dateien (alle unter `packages/twopoint5d-testing/test/`):
  `display-dispose.test.js`, `hello-twopoint5d-canvas.test.js`,
  `sprites-pipeline-stages.test.js`, `stage-masks.test.js`,
  `stage-renderer.test.js`, `sprites-composition.test.js`,
  `sprites-trimmed-frames.test.js`, `sprites-grow.test.js`.
  `helpers/fixtures.js` wird **nicht** geändert.
- Kein CHANGELOG, keine Guide-, Katalog- oder TSDoc-Änderung: nur Testcode,
  keine öffentliche Fläche.
- Vorgehen — Regeln für jeden Schritt: keine Testtitel ändern, keine Assertion
  abschwächen; die Regeln für Browser-Tests aus `AGENTS.md` (Abschnitt ab »The
  browser tests share their fixtures through …«, `AGENTS.md:333–344`) gelten;
  Kommentare sagen, was gilt, ohne Rückblick auf einen Vorzustand.
  1. **`display-dispose.test.js:882–883`** — im Fall `stays stopped after
     dispose(), whatever a caller does to it` den zweizeiligen Kommentar über
     `await display.start();` ersetzen. Er behauptet »the only case in this file
     that runs the loop«; die Datei ruft `start()` und `nextFrame()` aber in
     vielen Fällen (z. B. `:220–221`, `:268–269`, `:616–617`). Neuer Wortlaut:
     ```js
     // the loop has to run before dispose(): without a started display the state machine never
     // reaches RUNNING, and a display that never ran is no evidence that dispose() stops one
     ```
  2. **`hello-twopoint5d-canvas.test.js:15–16`** — der Cast
     `/** @type {HTMLCanvasElement} */ (document.querySelector('canvas#test-canvas'))`
     nimmt `null` weg, gegen die Regel »no cast that only takes `undefined`
     away«. Ersetzen durch:
     ```js
     const el = document.querySelector('canvas#test-canvas');
     assert.instanceOf(el, HTMLCanvasElement, 'canvas#test-canvas');
     ```
     `assert.instanceOf` ist in `@types/chai` als `asserts value is T`
     deklariert (verengt `Element | null` auf `HTMLCanvasElement`) und scheitert
     auch an `null`; die Zeile `expect(el, 'canvas#test-canvas').to.exist;`
     entfällt damit. Import auf `import {assert, expect} from 'chai';`. Die
     Fixture `display` mit `| undefined` und Reset bleibt, wie sie ist (die
     Regel gilt nur einer Fixture, die ein `beforeEach` zuweist; so entschieden
     in Paket 11).
  3. **`sprites-pipeline-stages.test.js:47–50`** — der letzte Satz des
     Kopfkommentars blickt zurück (»The proof for wave() went with the feature
     itself«). Die vier Kommentarzeilen ab `// The features below are no
     features …` werden zu:
     ```js
     // The features below are no features of the library: they prove that the frame stages, the uv
     // stages, gridBase() and the shared uniforms carry Flip and NineSlice as their spec sketches them
     // (docs/proposals/pipeline-stages-and-grid-base.md, §7). wave(), sketched there in §7.3 as well, is
     // a feature of the library; sprites-wave.test.js holds it to the bend and the shear of that sketch.
     ```
     Zeilen ≤ 120 Zeichen halten (Biome); bei Bedarf anders umbrechen, Wortlaut
     gleich.
  4. **`stage-masks.test.js:145–146`** — im `describe('invert and every source', …)`
     ist der Kommentar über `LUMA_RED` verstümmelt (der erste Satz endet ohne
     Prädikat, der zweite ist ein Fragment; vorbestehend seit `5ae68bb9`). Die
     zwei Zeilen werden zu:
     ```js
     // the bands of the mask stage are red, green and blue, and each source reads its own coverage
     // from them; luminance is the one of the premultiplied rgb in the linear working space, with the
     // Rec. 709 weights below
     ```
     (deckt sich mit der TSDoc von `StageMaskOptions.source`,
     `packages/twopoint5d/src/stage/StageMask.ts:21–22`).
  5. **`stage-renderer.test.js:97–125`**, Fall `nested StageRenderer: parent
     renders child stages through child.renderTo` — `parentResizeWidth` hält die
     Breite, die `inner` (die Stage unter dem Kind-Renderer) in `resize(w)`
     bekommt, nicht die des Parents. Umbenennen in `innerWidth`; aus demselben
     Grund `childRenders` (zählt `inner.renderTo()`) in `innerRenders`. Die zwei
     Expects bekommen Messages:
     `expect(innerWidth, 'the width the stage under the child renderer gets').to.be.greaterThan(0);`
     und
     `expect(innerRenders, 'the renders of the stage under the child renderer').to.be.greaterThan(0);`.
     Testtitel bleibt.
  6. **`stage-renderer.test.js`**, die vier Fälle mit `new StageRenderer(display)`
     (`:29`, `:64`, `:97`, `:127`) — Stage, Geometrie, Material und Renderer
     werden über `keep()` aus den Fixtures freigegeben (`disposeKept()` steht
     schon im `afterEach` vor `disposeDisplay()`, `:22–23`). Reihenfolge nach der
     Regel aus der JSDoc von `keep()` (`helpers/fixtures.js:160–163`): ein Teil
     wird vor dem behalten, was ihn hält, damit der Halter zuerst loslässt.
     `StageRenderer#dispose()` gibt seine Stages nicht frei
     (`packages/twopoint5d/src/stage/StageRenderer.ts:1022–1024`), `Stage2D`
     nicht seine Szene — jedes Teil braucht also sein eigenes `keep()`.
     - `:29` `auto-drives …`: die zwei Zeilen `const geom = new PlaneGeometry(50, 50);`
       und `const mat = new MeshBasicMaterial(…)` nach oben vor
       `const stage = …` ziehen und in `keep(…)` wickeln, dann
       `const stage = keep(new Stage2D(…));`, `const sr = keep(new StageRenderer(display));`.
       `stage.scene.add(new Mesh(geom, mat));` bleibt an seiner Stelle (ein
       `Mesh` hat kein `dispose()`).
     - `:64` `renders multiple stages …` und `:127` `detach() unhooks …`:
       `const sr = keep(new StageRenderer(display));` (die Stubs haben kein
       `dispose()`).
     - `:97` (nested): der Parent hält das Kind, also das Kind zuerst behalten:
       ```js
       // kept after the child it holds, so that the parent lets go first
       const parent = new StageRenderer(display);
       const child = keep(new StageRenderer(parent));
       keep(parent);
       ```
     - `:153` nutzt `keep()` schon, unverändert.
  7. **`sprites-composition.test.js:51–76`** — das lokale `makeTrimmedSheet()`
     ist eine Kopie der Fixture `makeTrimmedSheet()` (`helpers/fixtures.js:628`)
     ohne deren Frame `trimmed-turned` und mit einem Frame `pair` mehr. Lokale
     Funktion samt JSDoc ersetzen durch einen Wrapper um die Fixture:
     ```js
     /**
      * The sheet of makeTrimmedSheet() with one frame more: `pair` is the red and the green texel of
      * `trimmed` without its trim. Drawn on the whole quad, its colors reach out to the corners,
      * where the order of shear and rotation shows.
      */
     function makeSheetWithPair() {
       const {texture, json} = makeTrimmedSheet();
       return {texture, json: {...json, frames: {...json.frames, pair: {frame: {x: 5, y: 0, w: 2, h: 1}}}}};
     }
     ```
     In `render()` (`:154`) `makeSheetWithPair()` aufrufen. Import:
     `makeTrimmedSheet` dazu, `makeColorTexture` weg (danach in der Datei
     unbenutzt). `RED`, `GREEN`, `BLACK` bleiben (`FRAME_COLORS`).
     Die Fixture legt zusätzlich bei `(7, 0)` und `(7, 1)` Texel ab (Frame
     `trimmed-turned`); die Frames dieser Datei (`reference` x 0–4, `trimmed`
     und `pair` x 5–6) erreichen sie nicht, `makeColorTexture()` sampelt
     `NearestFilter` ohne Mipmaps (`helpers/fixtures.js:530–533`). Wird ein Fall
     dieser Datei trotzdem rot, ist das ein Abbruchgrund für Schritt 7: lokale
     Kopie lassen, Schritt 7 im Report unter »Abweichungen« mit dem roten Lauf
     — die Fixture nicht ändern.
  8. **`sprites-trimmed-frames.test.js:44–63` und `:98–117`** — die lokalen
     `cellColors(pixels, spriteX)` und `expectSameCells(pixels)` heißen wie die
     Fixture-Exporte `cellColors(pixels, size, pixelsPerUnit, topDown, x, y, columns, rows)`
     und `expectSameCells(actual, expected, what)` (`helpers/fixtures.js:918`,
     `:956`), tun aber anderes. **Umbenennen, nicht ersetzen**: lokal
     `cellColors` → `cellsOfSpriteAt`, `expectSameCells` →
     `expectCandidateLikeReference`, an allen Verwendungen (`:105–106`,
     `:197`, `:201`, `:205`, `:210`). Grund: die lokale Lesung vergleicht zwei
     Sprites derselben Zeile und ist damit ohne `readsTopDown()`-Probe von der
     Zeilenreihenfolge unabhängig, und ihre Lit-Prüfung ist strenger (genau die
     rote und die grüne Zelle, die Fixture verlangt nur »mehr als eine«); die
     Fixture-Helfer bräuchten je Fall einen Probe-Render und lockerten die
     Prüfung. Die JSDoc der beiden lokalen Funktionen bleibt inhaltlich.
  9. **`sprites-grow.test.js:67–68`, `:77–79`, `:84`** — `console.info` wird im
     `beforeEach` von Hand stummgeschaltet und im `afterEach` zurückgesetzt,
     obwohl es `withSilencedInfo()` der Fixtures gibt
     (`helpers/fixtures.js:250`). Die Notiz kommt nur aus der ersten
     Vergrößerung (`packages/twopoint5d/src/sprites/FeatureSprites/FeatureSprites.ts:505`),
     und nur der erste Fall (`grow: true`) wächst. Also: `let info` samt JSDoc,
     die drei Zeilen im `beforeEach` (Kommentar, `info = console.info;`,
     `console.info = () => {};`) und `console.info = info;` im `afterEach`
     streichen; im ersten Fall die Zeile `SPRITES.slice(2).map(create);` durch
     ```js
     // the note of the first growth is expected; it stays out of the log of the run
     await withSilencedInfo(() => SPRITES.slice(2).map(create));
     ```
     ersetzen; `withSilencedInfo` importieren. Der zweite Fall bleibt
     unverändert (ohne `grow`, keine Notiz).
- Verify: `pnpm run ci` (Gate; enthält `typecheck` des Testpakets mit
  `noImplicitAny`/`strictNullChecks`, Lint mit `--error-on-warnings` und
  `test:browser` auf allen Launchern). Zwischendurch reicht
  `pnpm --filter @spearwolf/twopoint5d-testing typecheck` bzw.
  `pnpm run test:browser`.
- Commit: `test: let the browser tests release what they build and take the fixture helpers, and say in names and comments what they check`
- Verlauf:
  - 2026-12-10 Zug 0: Detailplan steht · alle neun Nebenbefunde bestehen an
    ihren Fundstellen (`display-dispose.test.js:882`, `hello-twopoint5d-canvas.test.js:15`,
    `sprites-pipeline-stages.test.js:47–50`, `stage-masks.test.js:145–146`,
    `stage-renderer.test.js:104–110` und `:29`/`:64`/`:97`/`:127`,
    `sprites-composition.test.js:56`, `sprites-trimmed-frames.test.js:52`/`:104`,
    `sprites-grow.test.js:67–84`) · `stage-masks` vorbestehend seit `5ae68bb9` ·
    Schritt 8 weicht von »Fixture-Helfer nutzen« ab: umbenennen statt ersetzen ·
    keine offenen Folgen (Paket 15: keine), »Offene Befunde« leer · Restplan
    unverändert
  - 2026-12-10 Zug 1: Implementierer beauftragt (sonnet, effort low), Report `paket-16.impl-0.json`
  - 2026-12-10 Zug 2: FERTIG · 8 Testdateien geändert · Baum schmutzig · `pnpm run ci` exit=0 (`paket-16.verify.log`)
  - 2026-12-10 Zug 3: Reviewer (sonnet, low): alle neun erfüllt, 0 kritisch, 0 wichtig, 2 klein · Diff `paket-16.diff`
  - 2026-12-10 Zug 4: keine Runde nötig
  - 2026-12-10 Zug 5: Commit 85d0d4cc, Verify `paket-16.verify.log` exit=0

## Nebenbefunde im Volltext

Aus der Befund-Queue (Drain-Runde 1), Wortlaut des Plans:

1. **`packages/twopoint5d-testing/test/display-dispose.test.js:882`** — Kommentar
   »the only case in this file that runs the loop« stimmt nicht, mehrere Fälle
   der Datei rufen `start()` · Paket 1d · low · → Scope
2. **`packages/twopoint5d-testing/test/hello-twopoint5d-canvas.test.js:15`** —
   Cast auf `querySelector(…)` nimmt auch `null` weg, gegen die Regel
   »`assert.exists` statt Null-Cast« · Paket 1e · low · → Scope
3. **`packages/twopoint5d-testing/test/sprites-pipeline-stages.test.js:49–50`** —
   Kommentar blickt auf einen Vorzustand zurück (»The proof for wave() went with
   the feature itself«) · Paket 1e · low · → Scope
4. **`packages/twopoint5d-testing/test/stage-masks.test.js:145–146`** — Kommentar
   verstümmelt, der erste Satz hat kein Ende · Paket 1e · low · → Scope
5. **`packages/twopoint5d-testing/test/stage-renderer.test.js:104–110`** —
   `parentResizeWidth` hält die Breite fest, die die innere Stage unter dem
   Kind-Renderer bekommt; Name und Kommentar sagen anderes · Paket 1e · low ·
   → Scope
6. **`packages/twopoint5d-testing/test/stage-renderer.test.js`** (Tests mit
   `new StageRenderer(display)`) — Stage, Geometry, Material und Renderer werden
   nie freigegeben · Paket 1e · low · → Scope
7. **`packages/twopoint5d-testing/test/sprites-composition.test.js:56`** —
   lokales `makeTrimmedSheet()` ist weitgehend eine Kopie des Fixture-Helfers ·
   Paket 1e · low · → Scope
8. **`packages/twopoint5d-testing/test/sprites-trimmed-frames.test.js`** — lokale
   `cellColors()` und `expectSameCells()` heißen wie Fixture-Exporte, tun aber
   etwas anderes · Paket 1e · low · → Scope
9. **`packages/twopoint5d-testing/test/sprites-grow.test.js`**
   (`beforeEach`/`afterEach`) — schaltet `console.info` von Hand stumm, obwohl es
   `withSilencedInfo()` gibt · Paket 1e · low · → Scope

## Abgleich je Eintrag (Zug 0, 2026-12-10)

1. unverändert, `:882–883` im Fall `stays stopped after dispose(), whatever a
   caller does to it`; `start()` + `nextFrame()` stehen in vielen weiteren Fällen.
2. unverändert, `:15` Cast, `:16` `expect(el).to.exist`.
3. unverändert, Kopfkommentar `:47–50`; `sprites-wave.test.js` existiert und
   prüft Biegung und Scherung (`:146`, `:161`); die Spec nennt den Wechsel in §8
   (`pipeline-stages-and-grid-base.md:507–509`).
4. unverändert `:145–146`; vorbestehend (`git show 5ae68bb9:…/stage-masks.test.js`,
   Z. 136–137, gleicher Wortlaut).
5. verschoben auf `:104` (Deklaration), Zuweisung `:110`, Prüfung `:123`; einen
   Kommentar dazu gibt es nicht, irreführend sind Variablenname und fehlende
   Message. `childRenders` (`:105`) zählt ebenfalls `inner` — gleiche Ursache,
   mitgenommen.
6. unverändert: `:29` (Stage2D, StageRenderer, PlaneGeometry,
   MeshBasicMaterial), `:64`, `:97` (zwei Renderer), `:127` ohne Freigabe;
   `:153` nutzt `keep()` schon.
7. unverändert `:56`; Unterschied zur Fixture: lokal Frame `pair`, ohne
   `trimmed-turned`.
8. unverändert `:52` (`cellColors`), `:104` (`expectSameCells`).
9. unverändert `:67–68`, `:77–79`, `:84`.

## Urteil des Reviewers (Zug 3)

Alle unter `packages/twopoint5d-testing/test/`, alle behoben:
1. `display-dispose.test.js:882–883` · 2. `hello-twopoint5d-canvas.test.js:15–16` ·
3. `sprites-pipeline-stages.test.js:47–50` · 4. `stage-masks.test.js:145–147` ·
5. `stage-renderer.test.js` nested: `innerWidth`/`innerRenders` mit Messages ·
6. `stage-renderer.test.js` vier Fälle mit `keep()`, Reihenfolge korrekt ·
7. `sprites-composition.test.js` `makeSheetWithPair()` um die Fixture ·
8. `sprites-trimmed-frames.test.js` `cellsOfSpriteAt`/`expectCandidateLikeReference` ·
9. `sprites-grow.test.js` `withSilencedInfo()`.

Kleine Befunde: (a) `sprites-rotated-frames.test.js:52`/`:106` trägt dieselbe Namenskollision → Queue; (b) Wortlaut `stage-masks.test.js:145–147` »the one of« holprig, so vorgegeben.
Nebenbefunde des Implementierers → Queue: `stage-masks.test.js` JSDoc `transitionThrough()`; `display-dispose.test.js:698–699`. Urteil → Scope (Scope-Regel: alles).
