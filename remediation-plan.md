# Remediation-Plan — twopoint5d

Quelle: ./audit.html vom 2026-12-29 · Branch: main · erstellt: 2026-12-29
Baseline: `pnpm run ci` ✓ exit 0 (clean, lint, build, typecheck, checkPkgTypes, checkNameableTypes, lintPkg, test:scripts, coverage, allocations, test:browser)
Arbeitsverzeichnis: /tmp/claude-1000/s/415305104643/scratchpad/remediation (Diffs und Verify-Logs, außerhalb der Versionierung)
Paketdetails: docs/remediation/paket-<N>.md — je Paket eine Datei, angelegt von dessen Zug 0
Scope: 21 Findings (0 critical, 3 high, 18 medium) aus BUG-*, PERF-*, RES-* · ausgenommen: alle anderen Kategorien (darunter API-001, ASYNC-001, BUILD-001 mit medium), alles mit low und info, acknowledged
Scope-Regel: kritisch, hoch oder mittel aus BUG-*, PERF-* und RES-*; neue Funde, die erst im Lauf auffallen, kommen gleich mit, jede Kategorie und jede Severity. Was schon als Finding in der audit.html steht, ist kein neuer Fund
Kaltstarts: 3 Pakete × mindestens 3 Agenten ≈ 9, je Nachrunde zwei mehr · 7,0 Findings je Paket
Stand (2026-12-29): Lauf abgeschlossen, alle vier Pakete committet (379e7b37, fe57c265, a6c7c7e7, e6a59451), nichts blockiert, keine offenen Befunde · `pnpm run ci` am Ende exit 0

Diese Datei führt einen Lauf des Skills `js-ts-audit-remediation` und hält
seinen Stand. Wer hier weiterarbeitet: diesen Skill laden, die eingetragenen
Hashes gegen `git log --oneline` halten, beim obersten Paket ohne `[x]`
einsteigen. Der Lauf ist erst fertig, wenn auch »Offene Befunde« leer ist.
Statusmarken: `[ ]` offen · `[~]` Detailplan steht, Umsetzung läuft · `[x]`
erledigt · `[r]` committet, Review wird nachgezogen · `[!]` geparkt, Stand im Stash.

## Entscheidungen
- Behoben werden alle Findings mit Severity kritisch, hoch oder mittel aus BUG-*, PERF-* und RES-*; neue Funde kommen gleich mit, Ziel ist ein in diesem Scope issue-freier Stand (2026-12-29, Nutzer)
- BUG-005: nach der Empfehlung des Audits, ein `puffs`-Emitter hält das Intervall `every` auch über ein Aus und An von `hold()` ein (2026-12-29, Orchestrator, Nutzer nicht gefragt) · Folgerung: der erste Puff beim ersten `hold(true)` kommt weiter sofort; `docs/proposals/particles.md:83` und die TSDoc von `ParticleDef.puffs` sagen nur das zu; im Repo schaltet nur `apps/lookbook/src/pages/lookbook/demos/particles.astro:276` einen puffs-Emitter um
- BUG-006: nach der Empfehlung des Audits, die Bildwahl von `tableFrame({views})` folgt unter orthografischer Kamera der Blickrichtung wie beim Impostor (2026-12-29, Orchestrator, Nutzer nicht gefragt) · Folgerung: `docs/sprites.md:758` verspricht die Ansicht, aus der die Kamera das Sprite sieht; die Regel »nach der Kameraposition« steht dort nur für Billboards
- BUG-012: nach der Empfehlung des Audits, ein gescheiterter Wechsel der `atlasUrl` nimmt die Werte des alten Atlas zurück (2026-12-29, Orchestrator, Nutzer nicht gefragt) · Folgerung: dieselbe Regel gilt beim Bild schon, `textureResourceBase.ts:1066`
- BUG-016: `new Display(renderer)` lehnt beides ab, einen schon freigegebenen Renderer und einen, den ein anderes lebendes Display hält; der Breaking Change ist gewollt (2026-12-29, Nutzer) · Folgerung: im Repo teilt kein Aufrufer einen Renderer, der Satz in `docs/display.md:1509` zieht nach
- Grobplan still freigegeben, alle Prüfzeilen ✓ (2026-12-29, Orchestrator nach Schritt 5)

## Konventionen
Gelten für jede Zeile, die in diesem Lauf entsteht — Code, Kommentare,
Dokumentation, CHANGELOG, Migrations-Hinweise, Commit-Messages:
- Inline-Kommentare sind erwünscht, wo sie erklären, *warum* etwas so ist.
- Keine Finding-IDs, auch nicht in der Commit-Message. Sie gehören diesem einen
  Audit, sind danach tot, und die Commit-Message überdauert den Lauf. Sie leben
  in diesem Plan und sonst nirgends; die Verbindung zwischen Finding und Commit
  trägt das Feld `Hash:` unter dem Paket — in genau der Richtung, in der jemand
  sie später sucht. Eine Commit-Message sagt in eigenen Worten, was sie ändert.
- Kein Rückblick auf den Vorzustand: kein »früher«, kein »statt bisher«, kein
  »im Zuge des Audits umgestellt«. Der Test: Ergibt der Satz für jemanden Sinn,
  der den Vorzustand nie gesehen hat? Dann bleibt er. Braucht er ihn, gehört er
  in die Commit-Message — die Historie ist bereits konserviert.
- Code, Kommentare, Doku und Commits auf Englisch, Commits nach Conventional
  Commits; davor `AGENTS.md` lesen, seine Regeln binden (Fehlermeldungen,
  `#private`, `public-api.ts`, `resource-lifecycle.md`).
- Was ein Nutzer der Library neu sieht, ändert im selben Commit den Guide-Abschnitt,
  den Katalog-Eintrag, die betroffenen Zeilen des Skills `using-twopoint5d` und
  `packages/twopoint5d/CHANGELOG.md` unter `[Unreleased]` (Skill `updating-changelog`).
- Verify je Paket: `pnpm lint`, `pnpm typecheck`, die Specs der berührten Module
  und `pnpm test:allocations`; bei Shader-, Renderer- oder GPU-Buffer-Code dazu
  `pnpm test:browser --files …` für die berührten Browser-Tests. `pnpm run ci`
  läuft einmal im Abschluss, nie neben einem anderen Lauf im selben Checkout.
- Keine künstliche Last auf der Maschine, um Timing nachzustellen: Fake Timers,
  Test-Hooks oder Throttling einer einzelnen Seite.

## Vorbestehende Fehler
- `packages/twopoint5d-testing/test/display-fullscreen.test.js` wackelt unter Firefox WebGL2, sobald der Browser zwei Seiten zugleich offen hat (ab 12 Kernen,
  `ROOMY` in `web-test-runner.config.js`): bis zu sechs rote Tests, auch auf fe57c265 ohne Paket 3 (3 von 3 Läufen) · mit einer Seite je Browser grün
  (4 von 4): `NX_DAEMON=false taskset -c 0-7 pnpm test:browser …` · trifft auch `pnpm run ci` im Abschluss, behoben in e6a59451 (Paket 4): `pnpm run ci` läuft ohne `taskset`

## Offene Befunde
Nebenbefunde aus den Paketen: was auch ohne diesen Lauf falsch war. Jeder
Eintrag wird beschlossen, bevor der Lauf endet — Paket oder Rückgabe ins Audit.
Ein leerer Abschnitt ist Abschlussbedingung, kein Zufall. Das Urteil am Ende
der Zeile misst den Eintrag an der Scope-Regel oben: `→ Scope`, `→ Audit`,
`→ Rückfrage`.

## Pakete

### [x] 1. Landschaft, Felder, Sprites und Partikel
- Findings: BUG-001 (high), BUG-002 (high), BUG-004 (medium), BUG-005 (medium), BUG-006 (medium), RES-001 (medium), PERF-002 (medium)
- Ziel: Was in einer offenen Welt steht, wächst und raucht, bricht weder den Tab noch Modelle, verliert nichts wortlos und kostet nur, was sich bewegt.
- Detail: docs/remediation/paket-1.md
- Bereich: `packages/twopoint5d/src/` — `terrain/`, `meshes/`, `fields/`, `water/`, `particles/`, `sprites/features/`, `ground-shadows/`; Browser-Tests in `packages/twopoint5d-testing/test/`
- Hängt ab von: —
- Hash: 379e7b37
- Ergebnis: 2 Runden · alle sieben Findings behoben · Regressionstests, vor dem Fix rot:
  `hits nothing while no tile is shown, nor once disposed` (raycast), `bakes the matrix of a part with
  quantized geometry into floats`, `an InstancedMesh with a child of its own is refused`, `keeps the last
  1024 places without an update` samt zwei Allokations-Fällen von `stir()`, `held again within the interval,
  it puffs at its end, within the capacity`, `a sprite off to the side is seen by an orthographic camera by
  its direction` (Browser), `a mesh draws the maps that show its shadow` · dazu aus der Kette: `busy` meldet
  ein laufendes Puff-Intervall und geleerte Partikel · klein: nichts offen
- Nebenbefunde: → Queue (1)
- Folgen: keine
- Schnittstellen: `ImpostorField#plantFrom()` wirft einen `TypeError` für ein `InstancedMesh` mit Kindern ·
  `ParticleEmitter#busy` ist auch `true`, solange das Intervall eines losgelassenen `puffs`-Emitters läuft und nach
  `clearParticles()` bis zum nächsten `step()` · intern: `cameraEyeLocal()` liegt in `src/sprites/cameraNodes.ts` ·
  `CHANGELOG.md` hat unter `[Unreleased]` jetzt einen `### Migration Guide`, weitere Brüche hängen dort je
  einen `####`-Block an

### [x] 2. StageDirector und StageRenderer
- Findings: BUG-003 (high), BUG-007 (medium), BUG-008 (medium), BUG-009 (medium), BUG-010 (medium), BUG-011 (medium), RES-002 (medium)
- Ziel: Der Stapel von Stages bleibt auch dann richtig, wenn Listener ihn umbauen, Transitions umkehren oder Directors verschachtelt sind, und zeichnet und hält nur, was er zusagt.
- Detail: docs/remediation/paket-2.md
- Bereich: `packages/twopoint5d/src/stage/`, `packages/twopoint5d/docs/stages.md`, Browser-Tests in `packages/twopoint5d-testing/test/`
- Hängt ab von: —
- Hash: fe57c265
- Ergebnis: 2 Runden · alle sieben Findings behoben · Regressionstests, vor dem Fix rot: `while a stage joins or leaves`
  und `a listener that takes a stage out while a mask joins` (Listener bauen den Stapel um), `a running transition of a director inside`,
  `a pop() that is taken back`, `pixelate() fills the blocks that reach past the edge of the picture` und `an opaque clear color of the
  renderer` (Browser), `a listener that steps in while a stage joins or leaves` (`StageRenderer`), `the shape of an effect whose mask is
  disposed` · dazu neun vorbestehende Nachbarfälle mit derselben Ursache, aufgezählt in der Paketdatei · klein: im TSDoc von
  `StageRenderer#resize()` (`StageRenderer.ts:481`) fehlt die Ausnahme der abgelehnten späteren Größe
- Nebenbefunde: keine offen, die gefundenen sind im Paket behoben
- Folgen: keine
- Schnittstellen: keine Signatur geändert, aber Verhalten · die Passes eines komponierenden `StageRenderer` clearen auf transparentes Schwarz,
  die Clear-Color des `WebGPURenderer` scheint nicht mehr durch (BREAKING, Block im Migration Guide) · `StageRenderer#add()` lehnt einen Kreis auch
  ab, wenn ihn erst ein Listener des Beitritts herstellt · `StageRenderer#resize()` aus einem Listener desselben `resize()`: der spätere Aufruf gilt ·
  `StageDirector#replace()` wirft, wenn ein Listener des Beitritts den Slot ändert · intern: `beginTransparentClear()` und
  `endTransparentClear()` in `src/stage/StageRendererDraw.ts`

### [x] 3. Display, Texturen und Vertex-Buffer
- Findings: BUG-012 (medium), BUG-013 (medium), PERF-001 (medium), BUG-014 (medium), BUG-015 (medium), BUG-016 (medium), BUG-017 (medium)
- Ziel: Frame-Loops, Renderer-Übernahme, Atlanten und Vertex-Buffer liefern nach Fehlern, Rückrufen und Größenwechseln genau das, was ihre Doku zusagt.
- Detail: docs/remediation/paket-3.md
- Bereich: `packages/twopoint5d/src/` — `display/`, `texture/`, `vertex-objects/`; Browser-Tests in `packages/twopoint5d-testing/test/`
- Hängt ab von: —
- Hash: a6c7c7e7
- Ergebnis: 3 Runden · alle sieben Findings behoben · Regressionstests, vor dem Fix rot: `a maxFps of 60/120 on a screen of that rate emits every frame` (`FrameLoop`), `a listener of OnTick that changes the loop`
  (`FixedFrameLoop`), `refuses a renderer another display holds`, `refuses a renderer a display has released` und `refuses a renderer createRenderer answers a second time` (Browser), die Fälle einer gescheiterten `atlasUrl`
  in `TextureResource.spec.ts` und `TextureStore.spec.ts`, `draws the frames after a callback that threw with a save() still open` (Browser), `shrinks the staging canvas again after a large frame`,
  `a quad written beyond usedCount is on the gpu once usedCount is raised over it` (Browser) · dazu aus der Kette: ein `dispose`-Listener der Textur, der während einer Rücknahme neue Werte schreibt, bekommt
  den überholten Fehler nicht mehr (vier Stellen in `src/texture/`) · klein: nichts offen
- Nebenbefunde: → Queue (2)
- Folgen: keine
- Schnittstellen: `new Display(renderer)` wirft einen `Error` für einen gehaltenen oder freigegebenen `WebGPURenderer`, auch aus `createRenderer` (BREAKING) · eine gescheiterte neue `atlasUrl` nimmt die Werte der alten zurück
  (BREAKING), `resource.atlasJson = resource.atlasJson` davor behält sie · `VOBufferPool#usedCount` anheben markiert die neuen Slots in jedem Buffer · beide Brüche haben einen Block im Migration Guide · intern:
  `assertRendererIsFree()` und `holdRenderer()` in `src/display/canvasHandover.ts`

### [x] 4. Nachrunde: Funde des Laufs
- Nebenbefund:
  - `packages/twopoint5d/src/fields/copiesOf.ts:35` — `isPlainMesh()` lässt auch `SkinnedMesh` und `BatchedMesh` durch: eine Gruppe von `SkinnedMesh`es mit gleicher Geometrie und gleichem Material nimmt `plantFrom()` als verlinkte Duplikate an, obwohl `FeatureMeshes` und `bakeImpostor()` beide Klassen ablehnen · Paket 1 · BUG, medium (geschätzt)
  - `packages/twopoint5d-testing/web-test-runner.config.js:16` — mit zwei Seiten je Browser (`ROOMY`, `concurrency: 2`) lehnt Firefox in `test/display-fullscreen.test.js` Fullscreen-Requests ab,
  vermutlich weil die zweite Seite den Fokus nimmt; der Browser-Schritt von `pnpm run ci` ist damit auf Maschinen ab 12 Kernen zufällig rot · Paket 3 · TEST, medium (geschätzt)
  - `packages/twopoint5d/src/texture/textureResourceBase.ts:108` — das TSDoc von `TextureResourceEvents` sagt, ein `atlasJson`, dessen `meta` kein Objekt ist, werde gemeldet, sobald das Bild da ist, das es nennt; es nennt keines
  und wird schon beim Schreiben gemeldet, wie das TSDoc von `AtlasTextureResource#atlasJson` richtig sagt · Paket 3 · DOC, low (geschätzt)
  - `packages/twopoint5d/src/stage/StageRenderer.ts:481` — im TSDoc von `StageRenderer#resize()` fehlt die Ausnahme der abgelehnten späteren Größe: was gilt, wenn die Größe, die ein Listener während des Aufrufs gibt, selbst abgelehnt wird · Paket 2 · DOC, low (geschätzt)
- Ziel: Was der Lauf nebenbei gefunden hat, ist behoben: `plantFrom()` lehnt ab, was es nicht pflanzen kann, der Browser-Schritt des Gates ist auf jeder Maschine verlässlich, und zwei TSDoc-Stellen sagen, was der Code tut.
- Detail: docs/remediation/paket-4.md
- Bereich: `packages/twopoint5d/src/fields/`, `packages/twopoint5d-testing/`, `packages/twopoint5d/src/texture/textureResourceBase.ts`, `packages/twopoint5d/src/stage/StageRenderer.ts`
- Hinweis: die Ursache der abgelehnten Fullscreen-Requests ist in Zug 0 belegt (Paketdatei, Schritt 2): Firefox gewährt sie nur im aktiven Fenster seines Prozesses, und ein Klick der zweiten Seite nimmt es weg. Kein Test fällt weg und keiner wird nur per Retry grün. Die halbierte Laufzeit des Browser-Schritts aus ce913e9b bleibt, soweit es geht, erhalten. Keine künstliche Last auf der Maschine.
- Hängt ab von: —
- Hash: e6a59451
- Ergebnis: 1 Runde · alle vier Funde behoben · Regressionstests, vor dem Fix rot: `a mesh whose geometry is not what it draws is refused` (fünf Fälle, `copiesOf`), `a group of SkinnedMeshes`
  (`ImpostorField#plantFrom() refusals`), `test/display-fullscreen.test.js` unter Firefox (3 rote Tests; danach 5 von 5 Läufen grün, ganze Browser-Suite 136 s gegen 135,4 s) · dazu aus der Kette: TSDoc, `docs/stages.md` und CHANGELOG sagen
  richtig, welche Stages eine abgelehnte spätere Größe behalten, mit neuem Spec; Tippfehler in der Config des Test-Runners · klein: Debug-Modus eines Watch-Laufs unter Firefox, Paketdatei
- Nebenbefunde: keine offen
- Folgen: keine
- Schnittstellen: `ImpostorField#plantFrom()` wirft einen `TypeError` für einen `SkinnedMesh` oder `BatchedMesh` unter den Kindern (BREAKING, Block im Migration Guide)
