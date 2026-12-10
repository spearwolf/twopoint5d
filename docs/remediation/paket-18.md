# Paket 18 — Drain: TSDoc, Guides und Probierstube

Gehört zu `./remediation-plan.md`. Dort stehen Marke, Hash und der Stand des
Laufs, hier die Einzelheiten dieses Pakets. Bei Widerspruch gilt der Plan.

- Findings: — (Nebenbefunde aus der Befund-Queue, Drain-Runde 1, dazu in Zug 0 die drei
  Einträge zu Paket 16 aus »Offene Befunde«)
- Ziel: TSDoc, Guides, Kommentare und Namen in Specs und Browser-Tests und die Code-Samples der
  Probierstube stimmen mit dem Code überein, und `display.start()` wird überall mit
  Fehlerbehandlung gezeigt, sodass der Lint-Override für die Samples entfällt.
- Modell: mittlere Stufe
- Effort: low
- Dateien:
  - `packages/twopoint5d/docs/resource-lifecycle.md`
  - `packages/twopoint5d/src/sprites/FeatureSprites/FeatureSprites.spec.ts`
  - `apps/lookbook/src/try/tryCode.ts`, die elf Dateien unter `apps/lookbook/src/try/code-samples/`
  - `biome.jsonc`, `docs/architecture.md` (§3)
  - `packages/twopoint5d/docs/stages.md`, `display.md`, `stage-art.md`,
    `packages/twopoint5d/docs/proposals/stage-transitions.md`,
    `packages/twopoint5d/skills/using-twopoint5d/references/recipes.md`
  - `apps/lookbook/src/pages/lookbook/demos/stage-postprocessing.astro`,
    `stage-nested-pipelines.astro`, `quadtree-playground.astro`, `display-minimal.astro`,
    `stage-projections.astro`
  - `packages/twopoint5d/src/stage/CameraFlight.ts`
  - `packages/twopoint5d/src/texture/TextureStore.ts`
  - `packages/twopoint5d/src/stage/StageRenderer.ts`, `StageRendererHostLink.ts`,
    `IStageRendererHost.ts`
  - `packages/twopoint5d-testing/test/sprites-rotated-frames.test.js`, `stage-masks.test.js`,
    `display-dispose.test.js`
- Kein CHANGELOG: keine Verhaltensänderung der Library, keine Änderung der öffentlichen Fläche
  (nur TSDoc-Wortlaut, Guides, Specs, Lookbook, Lint-Konfiguration). Kein Regressionstest: kein
  Korrektheitsfehler im Code; Beleg sind `pnpm lint` ohne den Override, `tryCode.spec.ts` gegen
  die Samples und der Snippet-Check der Guides im Gate.
- Vorgehen (Wortlaut der neuen Texte ist vorgegeben; Absätze, deren Länge sich ändert, werden
  neu umbrochen wie ihre Nachbarn, Code-Kommentare und TSDoc bei rund 100 Zeichen):
  1. **Testvorlage, Assertion (f)** — `packages/twopoint5d/docs/resource-lifecycle.md:560–563`.
     Den Spiegelstrich `- **(f)** is the one spy on something the instance does not own. …` bis
     `… has no subject here.` ersetzen durch:

     ```
     - **(f)** spies on something the instance does not own, as (b) does, and asserts the
       opposite: (b) that `dispose()` leaves a resource handed in alone, (f) that it hands every
       slot back to the pool or factory it came from. Take the instance through the calls that
       hand slots out, then dispose it, and assert on the releasing call — not on a `dispose()`
       of the pool. A class that passes every slot straight to its caller has no subject here.
     ```

  2. **Spec-Namen in `FeatureSprites.spec.ts:728–747`** — die beiden Tests nach dem Muster der
     Geschwister unter `describe('a constructor that throws')` (`:475–490`, `:500–510`): Spy
     heißt `geometryDispose`, dazu die Signal-/Effect-Baseline, Name endet auf `and leaves nothing
     built`. Die Eingaben (`definePass(…)`, `defineFeature(…)`) entstehen **vor** der Baseline.
     Erwartete Meldungen bleiben wortgleich. Ergebnis:

     ```ts
     test('refuses a pass the kind cannot draw and leaves nothing built', () => {
       const pass = definePass({name: 'p', features: [], without: ['tnt']});
       const signals = getSignalsCount();
       const effects = getEffectsCount();
       const geometryDispose = vi.spyOn(FeatureSpritesGeometry.prototype, 'dispose');

       expect(() => new FeatureSprites(kind, {passes: [pass]})).toThrow(
         'FeatureSprites: pass "p" leaves out feature "tnt", which the sprite kind does not hold',
       );

       expect(geometryDispose).not.toHaveBeenCalled();
       expect([getSignalsCount(), getEffectsCount()]).toEqual([signals, effects]);
     });

     test('refuses a pass built without definePass() whose feature brings data, and leaves nothing built', () => {
       const lifting = defineFeature({name: 'lifting', methods: {lift() {}}});
       const signals = getSignalsCount();
       const effects = getEffectsCount();
       const geometryDispose = vi.spyOn(FeatureSpritesGeometry.prototype, 'dispose');

       expect(() => new FeatureSprites(kind, {passes: [{name: 'plain', features: [lifting]}]})).toThrow(
         new TypeError(
           'FeatureSprites: feature "lifting" of pass "plain" brings methods; a pass draws the data of the sprites and brings stages, uniforms and textures alone',
         ),
       );

       expect(geometryDispose).not.toHaveBeenCalled();
       expect([getSignalsCount(), getEffectsCount()]).toEqual([signals, effects]);
     });
     ```

     `getSignalsCount`/`getEffectsCount` sind in der Datei schon importiert (`:1`).
  3. **`display.start()` mit `await`** — überall, wo gezeigter Code einen Display startet:
     - Generator `apps/lookbook/src/try/tryCode.ts:858`: `'display.start();'` →
       `'await display.start();'`.
     - Die letzte Code-Zeile jeder der elf Dateien unter `apps/lookbook/src/try/code-samples/`
       (`display.start();` → `await display.start();`); `tryCode.spec.ts:179` vergleicht sie
       zeichengenau mit dem Generator. Die Samples haben schon Top-Level-`await`
       (`textures.loadAsync`).
     - `biome.jsonc:169–175`: den Override-Block samt seinem dreizeiligen Kommentar entfernen
       (`includes: ["apps/lookbook/src/try/code-samples/**"]`, `noFloatingPromises: "off"`).
     - `docs/architecture.md:155–158` (§3): den Satz »The one exception are the code samples of
       the Probierstube (`apps/lookbook/src/try/code-samples/`), the code its panel writes for a
       visitor: they start the display with a bare `display.start();`, as the guides do, and an
       override takes `noFloatingPromises` off for them.« ersatzlos streichen, den Absatz neu
       umbrechen. Der Satz davor (»… hold every file Biome lints …«) gilt dann ohne Ausnahme.
     - Guides, Skill, Proposal: jede Zeile, die genau `display.start();` lautet (Spalte 0, alle in
       Code-Fences auf oberster Ebene), wird `await display.start();` — 45 Zeilen:
       `packages/twopoint5d/docs/stages.md` (28: `:72`, `:257`, `:293`, `:361`, `:401`, `:463`,
       `:536`, `:596`, `:738`, `:785`, `:860`, `:940`, `:1018`, `:1073`, `:1130`, `:1186`,
       `:1841`, `:2299`, `:2407`, `:2458`, `:2563`, `:2619`, `:2702`, `:2768`, `:3113`, `:3195`,
       `:3481`, `:3576`), `packages/twopoint5d/docs/display.md` (10: `:63`, `:126`, `:311`,
       `:708`, `:780`, `:835`, `:898`, `:993`, `:1036`, `:1061`),
       `packages/twopoint5d/docs/stage-art.md` (3: `:459`, `:526`, `:590`),
       `packages/twopoint5d/skills/using-twopoint5d/references/recipes.md` (3: `:146`, `:482`,
       `:581`), `packages/twopoint5d/docs/proposals/stage-transitions.md` (1: `:105`). Mechanisch:
       `sed -i 's/^display\.start();$/await display.start();/'` auf genau diese fünf Dateien,
       danach `grep -rn '^display\.start();$'` über sie: kein Treffer. Der Snippet-Check
       (`scripts/checkDocSnippets/compileSnippets.mjs:44`, `moduleDetection: Force`) nimmt jedes
       Snippet als Modul; `stages.md:649` zeigt `await display.start();` schon so.
     - Lookbook-Demos, Top-Level des `<script>`: `stage-postprocessing.astro:81`,
       `stage-nested-pipelines.astro:116`, `quadtree-playground.astro:48`,
       `display-minimal.astro:48` — `display.start();` → `await display.start();` (das Muster der
       rund 30 übrigen Demos, z. B. `first-sprite.astro:96`).
     - `stage-projections.astro`: `display.start();` (`:127`) samt Leerzeile davor aus
       `setupPane()` nehmen (die Funktion bleibt synchron und gibt `{display, stage}` zurück) und
       am Ende des `<script>`, nach der `for`-Schleife über `panes` (`:147–152`), mit einer
       Leerzeile davor einsetzen: `await Promise.all(panes.map(({display}) => display.start()));`
     - Nicht anfassen: `packages/twopoint5d/catalog/display/display.md:76` (`miss:` ist ein
       Beispielstring, den das `handRolled`-Muster nicht treffen darf, kein Code zum Ausführen),
       `packages/twopoint5d/src/display/Display.spec.ts` (Specs, die `start()` selbst prüfen),
       `apps/lookbook/src/try/tryPage.ts:116` und `apps/lookbook/src/landing/*.ts` (behandeln das
       Promise schon), `README.md:153` und `packages/twopoint5d/skills/using-twopoint5d/SKILL.md:136`
       (zeigen schon `await`).
  4. **TSDoc von `FlightEnd`** — `packages/twopoint5d/src/stage/CameraFlight.ts:65`:
     `/** What a lens and a focus plane a side of a flight shows. @internal */` ersetzen durch

     ```ts
     /**
      * One end of a flight: the kind of lens it shows, whether its frame has a projection plane to
      * take the focus from, and whether it is a camera.
      * @internal
      */
     ```

     (Felder `kind`, `hasPlane`, `camera`; gebaut in `CameraRig.ts:1472` `#readFlightEnd()`.)
  5. **TSDoc von `TextureStore#dispose()`** — `packages/twopoint5d/src/texture/TextureStore.ts:1055–1057`:
     `{@link TextureStore.acquireAsync}` in die Liste der abgelehnten Promises aufnehmen, hinter
     `getAsync`: »Every promise handed out by {@link TextureStore.getAsync},
     {@link TextureStore.acquireAsync}, {@link TextureStore.whenReady} and
     {@link TextureStore.whenResource} that is still pending is rejected.« (Beleg:
     `TextureStore.spec.ts:1178–1181`, `acquireAsync("a", "texture") was cancelled: this store has
     been disposed`.) Absatz neu umbrechen.
  6. **Verrutschter Kommentar in `StageRenderer#add()`** —
     `packages/twopoint5d/src/stage/StageRenderer.ts:1277`: die Zeile `// a disposed stage has no
     pass node left to give: the renderer lets go of it on the spot` steht über dem Kommentar zu
     `OnStageCameraPlaced` (`:1278–1279`); sie wandert unverändert direkt über
     `const unsubscribeDispose = on(stage, OnStageDispose, …)` (`:1281`).
  7. **Drei Host-Abos statt zwei** — `#addToHost()` (`StageRendererHostLink.ts:136–176`) nimmt
     `onResize`, `onRenderFrame` und, wo der Host es hat, `onRestart` im selben `try`; ein Wurf
     dort oder in einem Unsubscribe geht für alle drei denselben Weg (`#unsubscribeFromHost()`
     `:120–130` läuft über alle). Wortlaute:
     - `StageRenderer.ts:82`: »wires itself into the host's `onResize` / `onRenderFrame` and
       calls« → »wires itself into the host's `onResize` / `onRenderFrame` (and `onRestart`,
       where the host has one) and calls«.
     - `StageRenderer.ts:380–381` (TSDoc `parent`): »the renderer gives up its other subscription
       there all the same« → »the renderer gives up its other subscriptions there all the same«.
     - `StageRenderer.ts:394–396` (TSDoc `parent`): »A host whose `onResize()` or
       `onRenderFrame()` throws as this renderer joins it holds nothing of it: the renderer gives
       back the subscription the host had handed out and joins no holder« → »A host whose
       `onResize()`, `onRenderFrame()` or `onRestart()` throws as this renderer joins it holds
       nothing of it: the renderer gives back every subscription the host had handed out and
       joins no holder«.
     - `StageRenderer.ts:1042–1043` (TSDoc `dispose()`): »the renderer gives up its other
       subscription there all the same.« → »… its other subscriptions there all the same.«
     - `StageRendererHostLink.ts:132–133`: »A host that throws on either subscription gets back
       what it handed out« → »A host that throws on any of its subscriptions gets back what it
       handed out«.
     - `StageRendererHostLink.ts:146`: »Held until both subscriptions are booked« → »Held until
       every subscription is booked«.
     - `IStageRendererHost.ts:14–24` (Interface-TSDoc), die beiden Absätze werden:

       ```
        * `onResize()`, `onRenderFrame()` and, where the host has it, `onRestart()` each hand back
        * the unsubscribe of the subscription they take, and the renderer calls it once: when it
        * leaves the host, or right away when the host throws on another of these subscriptions as
        * the renderer joins it. A host that throws there holds nothing of the renderer, which joins
        * no holder then, and an unsubscribe that throws does not keep the renderer from giving up
        * its other subscriptions. Neither error is swallowed: both reach the caller of the call
        * that moved the renderer, see `StageRenderer#parent`.
        *
        * A host may hand its current size to the listener while `onResize()` subscribes, as a
        * `Display` does: the renderer holds that size until every subscription stands and hands it
        * to its `resize()` afterwards, so a stage that refuses it reaches the caller as well.
       ```

     - Nicht anfassen: der TSDoc an `onRestart` (`IStageRendererHost.ts:33–36`, »like to the other
       two«, stimmt), `docs/stages.md:3494` und `catalog/stages/stage-renderer-host.md:26`, `:31–32`
       (beschreiben die zwei Pflicht-Member eines Hosts), die Spec-Namen
       `StageRenderer.spec.ts:1672`, `:4419` (»gives up the other subscription« — ihr `makeHost()`
       `:152` hat kein `onRestart`, der Name stimmt).
  8. **`sprites-rotated-frames.test.js`** — lokale Helfer heißen wie die Fixture-Exporte
     `cellColors` (`helpers/fixtures.js:918`) und `expectSameCells` (`:956`), tun aber anderes.
     Umbenennen wie in Paket 16 bei `sprites-trimmed-frames.test.js`: `cellColors` →
     `cellsOfSpriteAt` (`:52`, Aufrufe `:107`, `:108`), `expectSameCells` →
     `expectTurnedLikeUpright` (`:106`, Aufrufe `:147`, `:193`). Sonst nichts.
  9. **`stage-masks.test.js:310`** (JSDoc von `transitionThrough()`): »red `from` replaced by
     green `to` through `effect`, driven by hand; the stack is red alone below nothing.« →
     »Red `from` replaced by green `to` through `effect`, driven by hand; the stack holds the red
     stage alone when the replace begins.« (`director.setStack([red.stage])`, `:317`.)
  10. **`display-dispose.test.js:698–699`** (Kommentar zu `describe` (c)): die Aufzählung nennt
      `nextFrame()` nicht (Fall `:958`) und sagt von `start()` »throw«, während es rejectet
      (`:717`, `:828`). Neu:

      ```js
      // canvas, getEventProps(), isWebGPUBackend and isWebGLBackend throw; start() and nextFrame()
      // reject, a call still open when dispose() comes as well; resize(), renderFrame() and stop()
      // are silent; the disposed state with the last values it kept stays readable
      ```

- Verify: `pnpm run ci`
- Commit: `docs: await display.start() wherever a guide, the Probierstube or a demo starts a display, and let TSDoc, comments and test names say what the code does`

  Body:

  ```
  - The guides, the agent skill, a proposal, the code the Probierstube writes and ten lookbook
    demos await the start of their displays, so a start that rejects reaches the module, and the
    quadtree demo registers its cleanup before it starts;
    Biome's noFloatingPromises holds the Probierstube's code samples like every other file.
  - IStageRendererHost, StageRenderer and its host link count the onRestart subscription of a host
    with the other two.
  - The TSDoc of FlightEnd says what it holds, the one of TextureStore#dispose() names
    acquireAsync() among the promises it rejects, and a comment in StageRenderer#add() stands above
    the subscription it describes.
  - Assertion (f) of the dispose test pattern says how it differs from (b); two FeatureSprites
    specs check what their names say; three browser tests name their local helpers and describe
    their cases as they are.
  ```

- Verlauf:
  - 2026-12-10 Zug 0: Detailplan steht · alle sieben Einträge bestehen, alle vorbestehend
    (`git show 5ae68bb9:…`): `resource-lifecycle.md:560` unverändert · `FeatureSprites.spec.ts:728`,
    `:737` unverändert · `display.start();` bare: 11 Samples, Generator `tryCode.ts:858`,
    45 Guide-Zeilen in 5 Dateien, dazu 5 Lookbook-Demos gleicher Ursache · `CameraFlight.ts:65`
    unverändert · `TextureStore.ts` jetzt `:1055–1057` · `StageRenderer.ts:1277` unverändert ·
    Zwei-Abo-Prosa an `StageRenderer.ts:380–381`, `:394–396`, `:1042–1043`,
    `StageRendererHostLink.ts:132–133`, dazu gleicher Ursache `StageRendererHostLink.ts:146`,
    `IStageRendererHost.ts:14–24`, `StageRenderer.ts:82` · die drei Einträge zu Paket 16 aus
    »Offene Befunde« (gleiche Ursache: Namen und Kommentare, die etwas anderes sagen als der Code)
    ins Paket genommen, alle vorbestehend · die drei Einträge zu Paket 17 (Library: Kamera im
    `project()`-Cache, `Error` statt `TypeError` in `layoutText.ts` und `artOptions.ts`) andere
    Ursache, vorbestehend, bleiben in der Queue für die Drain-Runde 2 · keine offenen `Folgen:` ·
    Restplan unverändert (letztes Paket)
  - 2026-12-10 Zug 1: Implementierer beauftragt (sonnet, effort low)
  - 2026-12-10 Zug 2: Report FERTIG · 34 Dateien geändert, keine neu · Arbeitsbaum schmutzig · Verify `pnpm run ci` exit=0 (`paket-18.verify.log`) · gemeldete Folge `quadtree-playground.astro:48–61`
  - 2026-12-10 Zug 3: Review (sonnet, low): alle 10 Schritte erfüllt · wichtig: W1 `biome.jsonc:135–136` verweist auf gelöschten Override, W2 fünf Demos `demo.start();`/`display.start(…)` ohne await (`crosses`, `animated-sprites`, `sprite-reflection`, `textured-sprites`, `display-multi`), W3 `quadtree-playground.astro:48–61` registriert `onDispose` erst nach dem Start · Diff `paket-18.diff`
  - 2026-12-10 Zug 4 Runde 1: W1–W3 per Resume an Implementierer (sonnet, low)
  - 2026-12-10 Zug 4 Runde 1: Report FERTIG · W1–W3 laut Report behoben, 5 weitere Demos, 39 Dateien · Verify exit=0 (`paket-18.verify.log`) · Diff `paket-18.r1.diff` · gezielter Review beauftragt
  - 2026-12-10 Zug 4 Runde 1: Nachprüfung (sonnet, low) W1–W3 behoben, keine neuen wichtigen Befunde
  - 2026-12-10 Zug 5: Commit f7876509, 39 Dateien, Verify `pnpm run ci` exit=0 (`paket-18.verify.log`)

## Urteil des Reviewers

- Schritte 1–10 behoben (Review 0): `resource-lifecycle.md` (f) · `FeatureSprites.spec.ts:728–756` ·
  `await display.start()` in Generator, 11 Samples, Guides, Skill, Proposal, zehn Demos, Override
  in `biome.jsonc` und Satz in `docs/architecture.md` §3 entfallen · `CameraFlight.ts:65` ·
  `TextureStore#dispose()` nennt `acquireAsync()` · `StageRenderer#add()` Kommentar über
  `unsubscribeDispose` · drei Host-Abos in `StageRenderer.ts`, `StageRendererHostLink.ts`,
  `IStageRendererHost.ts` · `sprites-rotated-frames.test.js`, `stage-masks.test.js`,
  `display-dispose.test.js`
- Runde 1 (Review 1): W1 `biome.jsonc:132–135`, W2 `crosses`, `animated-sprites`,
  `sprite-reflection`, `textured-sprites` (`await demo.start()`), `display-multi`
  (`await Promise.all(starts)`), W3 `quadtree-playground.astro` (`onDispose` direkt nach dem Bau,
  Start am Skriptende) — behoben
- Klein: Commit-Body-Umbruch (vor dem Commit korrigiert) · »Dateien« und Schritt 3 oben nennen nur
  die ersten fünf Demos, die übrigen fünf stehen im Verlauf
- Anmerkung Implementierer: `noFloatingPromises` meldete die fünf Starts in `.astro`-Demos nicht;
  `docs/architecture.md` §3 beschreibt bereits, dass Biomes Inferenz weniger sieht als tsc

## Entscheidungen in Zug 0

- **Lookbook-Demos mitgenommen.** Die fünf Demos mit bare `display.start();` haben dieselbe
  Ursache wie die Samples (ein Start ohne Fehlerbehandlung) und sind vorbestehend; nach der Regel
  für vorbestehende Befunde gleicher Ursache gehören sie in dieses Paket. `await` folgt dem Muster
  der übrigen Demos; in `stage-projections.astro` startet die Funktion `setupPane()` synchron
  zweimal, daher ein gemeinsames `await Promise.all(…)` am Ende des Skripts.
- **`await` statt `.catch()`.** `README.md:153`, `SKILL.md:136`, `stages.md:649` und die Demos
  zeigen schon `await display.start();`; jedes betroffene Snippet ist ein Modul (Imports oder
  Snippet-Check mit `moduleDetection: Force`), die Samples nutzen Top-Level-`await` schon.
  `.catch(console.error)` liefe in `noConsole` und zeigte eine zweite Form.
- **Code nach dem Start.** In `stages.md:785`, `:940`, `:1018`, `:1073` und `display.md:1061`
  folgt Code auf den Start (Click-Handler, `director.replace()`, `rig.moveTo()`,
  `frames.hold()`); mit `await` läuft er, sobald der Display gestartet ist — für jeden dieser
  Fälle gleichbedeutend, keine Umstellung nötig.
- **`FeatureSprites.spec.ts`: Hausmuster statt neuer Probe.** Die Spec prüft »baut nichts«
  mehrfach (`:249`, `:475–561`) über den Spy auf `FeatureSpritesGeometry.prototype.dispose`
  und die Signal-/Effect-Baseline, mit Namen auf `leaves nothing built`; der erste Fall des
  `describe` (`:464`) belegt, dass ein Wurf nach dem Bau die Geometrie freigibt. Die beiden Tests
  übernehmen genau dieses Muster; eine neue Probe (Id-Zähler von three, Modul-Mock) wäre ein
  zweites Muster für dieselbe Aussage.
- **Spec-Namen `StageRenderer.spec.ts:1672`, `:4419` bleiben** — ihr Test-Host hat zwei Abos.

## Findings im Volltext

Keine Audit-Findings. Die Nebenbefunde aus dem Plan, im Wortlaut:

**`packages/twopoint5d/docs/resource-lifecycle.md:560`** · Paket 1 · low — »(f) is the one spy on
something the instance does not own« stimmt nicht, der Spy in (b) sitzt ebenfalls auf einer
hineingereichten Ressource.

**`packages/twopoint5d/src/sprites/FeatureSprites/FeatureSprites.spec.ts:729`, `:738`** · Paket 1 ·
low — Tests behaupten »before it builds anything«, prüfen aber nur, dass
`FeatureSpritesGeometry.prototype.dispose` nicht lief; der Spy heißt irreführend `geometryBuilt`.

**`apps/lookbook/src/try/code-samples/*.ts` (z. B. `aseprite-billboard.ts:62`), der Code-Generator
der Probierstube und die Guides (z. B. `packages/twopoint5d/docs/display.md:63`)** · Paket 2 · low —
`display.start();` ohne `await`/`.catch`, obwohl `start()` rejecten kann
(`packages/twopoint5d/src/display/Display.ts:105–112`); Paket 2 nimmt die Samples deshalb per
Override aus `noFloatingPromises`.

**`packages/twopoint5d/src/stage/CameraFlight.ts:65`** · Paket 10c · low — TSDoc von `FlightEnd`
verstümmelt (»What a lens and a focus plane a side of a flight shows.«), vorbestehend seit
`5ae68bb9`.

**`packages/twopoint5d/src/texture/TextureStore.ts:1052–1056`** (jetzt `:1055–1057`) · Paket 10e ·
low — TSDoc von `dispose()` nennt als abgelehnte Promises `getAsync()`, `whenReady()`,
`whenResource()`, aber nicht `acquireAsync()`, das ebenso abgelehnt wird (vorbestehend,
`5ae68bb9` Z. 1487–1488).

**`packages/twopoint5d/src/stage/StageRenderer.ts:1277`** · Paket 10g · low — in `add()` steht »a
disposed stage has no pass node left to give: the renderer lets go of it on the spot« über dem
Abo von `OnStageCameraPlaced`, mit dessen Kommentar verschmolzen, statt über dem Abo von
`OnStageDispose`, das er beschreibt (vorbestehend, `5ae68bb9` Z. 1262–1268).

**`packages/twopoint5d/src/stage/StageRenderer.ts:394–398` (TSDoc von `parent`), `:381–382` und
`:1043` (»gives up its other subscription«), `StageRendererHostLink.ts:133` (»either
subscription«)** · Paket 10g · low — die Prosa rechnet mit zwei Host-Abos (`onResize`,
`onRenderFrame`), `#addToHost()` nimmt mit `onRestart` ein drittes, dessen Wurf denselben Weg geht
(vorbestehend, `0d49ebd7~1` `StageRenderer.ts:342`, `StageRendererHostLink.ts:92`). In Zug 0
gleicher Ursache dazu: `StageRendererHostLink.ts:146` (»both subscriptions«),
`IStageRendererHost.ts:14–24` (»the other subscription«, »both subscriptions stand«),
`StageRenderer.ts:82` (nennt nur `onResize` / `onRenderFrame`).

In Zug 0 aus »Offene Befunde« übernommen (alle vorbestehend, `git show 5ae68bb9:…`):

**`packages/twopoint5d-testing/test/sprites-rotated-frames.test.js:52`/`:106`** · Paket 16 · low —
lokale `cellColors()` und `expectSameCells()` heißen wie Fixture-Exporte, tun aber anderes (wie
`sprites-trimmed-frames` in Paket 16).

**`packages/twopoint5d-testing/test/stage-masks.test.js` (JSDoc von `transitionThrough()`,
`:310`)** · Paket 16 · low — »the stack is red alone below nothing« ist verdreht.

**`packages/twopoint5d-testing/test/display-dispose.test.js:698–699`** · Paket 16 · low — Kommentar
zu `describe` (c) zählt `nextFrame()` nicht auf, obwohl der Block den Fall enthält.

In Zug 0 gleicher Ursache dazu (vorbestehend: `git show 5ae68bb9:…` zeigt das bare
`display.start();` in allen fünf; im Lauf hat nur Paket 12 `quadtree-playground.astro:40` geändert):
`apps/lookbook/src/pages/lookbook/demos/stage-postprocessing.astro:81`,
`stage-nested-pipelines.astro:116`, `quadtree-playground.astro:48`, `display-minimal.astro:48`,
`stage-projections.astro:127` — `display.start();` ohne `await`/`.catch`.
