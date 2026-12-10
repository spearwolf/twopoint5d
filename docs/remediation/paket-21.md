# Paket 21 — Abschluss: kleine Reviewer-Befunde, Teil Text (Doku, TSDoc, Kommentare, CHANGELOG, Testnamen)

Gehört zu `./remediation-plan.md`. Dort stehen Marke, Hash und der Stand des
Laufs, hier die Einzelheiten dieses Pakets. Bei Widerspruch gilt der Plan.

- Findings: — (Folgen: kleine Befunde der Reviewer aller committeten Pakete, die keine Runde
  ausgelöst haben; dazu der Nebenbefund aus Paket 20, §5.4 »by identity«)
- Folge von: Paketen 1d, 1e, 2, 3, 4, 6, 7, 8, 10d, 10e, 10f, 10g, 10h, 10i, 12, 15, 16, 17, 19, 20
  (Code- und Spec-Einträge derselben Sammlung: Paket 21b)
- Ziel: Kein kleiner Reviewer-Befund dieses Laufs, der nur Text betrifft, bleibt offen — Guides,
  Proposals, Architektur-Doku, AGENTS.md, CHANGELOG, TSDoc, Kommentare und Testnamen sagen, was der
  Code tut, und brechen ihre Zeilen wie ihre Nachbarn um.
- Modell: mittlere Stufe
- Effort: low
- Verify: `pnpm run ci`
- Commit: `docs: let guides, proposals, TSDoc and comments say what the code does, unwrap nested AggregateErrors in the migration example and note the sideEffects of the package`
- Verlauf:
  - 2026-12-10 Zug 0: Detailplan steht · 69 kleine Reviewer-Befunde aus 29 Paketdateien gegen HEAD
    `8a8812cf` gehalten (Tabelle »Abgleich«): 39 davon als 41 Text-Einträge T1–T41 in dieses Paket
    (alle bestehen, viele verschoben), 13 Code-/Spec-Einträge B1–B13 nach Paket 21b abgeteilt,
    17 entfallen mit Fundstelle ·
    Nebenbefund aus Paket 20 (§5.4 »by identity«) unverändert, hier als T27 · »Offene Befunde«
    leer, keine `Folgen:`-Zeile offen · Restplan: 21b hinter 21 neu, sonst nichts offen
  - 2026-12-10 Zug 1: Implementierer beauftragt, mittlere Stufe (sonnet), Effort low, Report `paket-21.impl-0.json`
  - 2026-12-10 Zug 2: Report FERTIG (Text in `paket-21.impl-0-versuch-2.json`, gleiche Session nachgefragt) · 25 Dateien · Arbeitsbaum schmutzig · Verify `pnpm run ci` exit=0 (`paket-21.verify.log`)
  - 2026-12-10 Zug 3: Reviewer (sonnet, low): 40/41 behoben, T24 nicht (Wortlaut sachlich falsch für ungleichmäßige Anker), 2 wichtig (T24 `camera-rig.md:388`, T18 `CHANGELOG.md:97` innerer AggregateError nur bei mehreren Resize-Fehlern), 1 klein (Comma Splice `docs/architecture.md:229`) · Diff `paket-21.diff`
  - 2026-12-10 Zug 4 Runde 1: beide wichtigen Befunde und der kleine an denselben Implementierer (Resume), Abweichung vom vorgegebenen Wortlaut zugunsten des Ziels »sagt, was der Code tut«
  - 2026-12-10 Zug 4 Runde 1 zurück: alle drei behoben (`paket-21.impl-1.json`; T13 in `stages.md` um ungleichmäßige Anker ergänzt) · Verify exit=0 (`paket-21.verify-r1.log`) · Reviewer gezielt (`paket-21.review-1.json`, Diff `paket-21.r1.diff`): alle drei behoben, keine neuen Befunde · selbst gesehen: Nachbesserung hinterließ »—;« in `docs/architecture.md:246`
  - 2026-12-10 Zug 4 Runde 2: Resume desselben Implementierers für das Satzzeichen (`paket-21.impl-2.json`) → »kind). All of them but …« · Verify exit=0 (`paket-21.verify.log`), Diff `paket-21.r2.diff`
  - 2026-12-10 Zug 5: Commit 707062d9, 25 Dateien

## Schnitt

Die Sammlung aus der Entscheidung vom 2026-12-10 (»Paket 21 sammelt die kleinen Reviewer-Befunde
aller committeten Pakete«) ist in Zug 0 auf 54 offene Einträge gewachsen (41 Text, 13 Code und Specs). Geteilt nach Art, nicht
nach Modul: **21** ist reine Textarbeit mit exakt vorgegebenem Wortlaut (Modell mittel, Effort
low, kein Regressionstest), **21b** ändert Code und schreibt Specs (Effort medium). So bekommt
jeder Implementierer einen Auftrag einer Art, und jeder Reviewer einen Diff einer Art. Die Kette
endet mit 21 und 21b gemeinsam: was beide selbst hinterlassen, geht ohne weitere Runde ins Audit
(Entscheidung vom 2026-12-10, gilt für beide Teile).

Generationsregel: 21 nimmt kleine Befunde aus 12, 19 und 20 auf, deren Pakete selbst Folgen sind.
Das deckt die Entscheidung vom 2026-12-10 zu Paket 21 ausdrücklich; die Einträge sind Wortlaut und
Umbruch, keine Kette eines falschen Wegs.

## Regeln für den Implementierer

1. Englisch, wie die Dateien. Wo unten ein Wortlaut steht, gilt er; wo »neu umbrechen« steht,
   bricht der ganze Absatz (bzw. der Listenpunkt, der TSDoc-Block) bei der Breite seiner
   Nachbarn um — Guides und Proposals bei höchstens 100 Zeichen, die Root-Doku (`AGENTS.md`,
   `docs/architecture.md`) bei höchstens 90, TSDoc und Kommentare bei der Breite des Blocks. Der
   Umbruch ändert kein Wort, außer wo es unten steht.
2. Tabellenzeilen und Codezeilen werden nicht umbrochen.
3. Keine Verhaltensänderung, kein neuer Test. Ein Testname, der sich ändert (T31), behält seine
   Fälle und Assertions.
4. Kein Satz über den Vorzustand (Konventionen im Plan). Keine Finding-ID.
5. CHANGELOG nur unter `## [Unreleased]`. Die zwei geänderten Bullets (T17, T18) schrieb dieser
   Lauf selbst (`git blame`: Zeile 73 `3e678096`, Zeile 114 `4bed7f56`); die Regel »ask first«
   des Skills `updating-changelog` für fremde `[Unreleased]`-Bullets greift deshalb nicht, und
   der Plan deckt die Änderung.
6. Die Zeilennummern sind die von HEAD `8a8812cf`; wer von oben nach unten arbeitet, findet sie
   verschoben — jeweils das Zitat suchen.

## Vorgehen (Text-Einträge T1–T41)

### Root: `docs/architecture.md`, `AGENTS.md`

- **T1** `docs/architecture.md:452` — »It exits 0 when `npm publish` succeeds« liest sich zuerst
  als `npm publish`. Ersetzen durch »`publishNpmPkg.mjs` exits 0 when `npm publish` succeeds«,
  Rest des Satzes gleich; Absatz neu umbrechen.
- **T2** `docs/architecture.md:631` — »…as it checks the library. There a fixture variable that a
  `beforeEach` assigns…« → »…as it checks the library. In a test, a fixture variable that a
  `beforeEach` assigns…«.
- **T3** `docs/architecture.md:634–635` — »The `afterEach` disposes it and leaves it standing until
  the next `beforeEach` replaces it — a second `dispose()` releases nothing.« → »The `afterEach`
  disposes what has a `dispose()` and sets no variable back: each stands until the next
  `beforeEach` replaces it — a second `dispose()` releases nothing.« Absatz 625–642 neu umbrechen
  (T2 und T3 zusammen).
- **T4** `docs/architecture.md:655` — »These are:« bezieht sich grammatisch auf »all of them«.
  Ersetzen durch »The specs that share the run are:«; Absatz 650–655 neu umbrechen.
- **T5** `docs/architecture.md:724` — »These specs start a script itself, as a child process:« →
  »Some specs of `pnpm test:scripts` start a script itself, as a child process:«; Absatz bis zu
  seinem Ende neu umbrechen.
- **T6** `AGENTS.md:87` — Zeile mit 104 Zeichen im Listenpunkt `pnpm test:scripts` (ab `:78`);
  den Listenpunkt neu umbrechen, höchstens 90 Zeichen.

### Library: `packages/twopoint5d/docs/architecture.md`

- **T7** `:162–167` — die Aufzählung, was `TextureStore.ts` an Module neben sich abgibt, lässt
  `SharedImageCache.ts` und `atlasAdapters.ts` aus, die der Store beide importiert
  (`src/texture/TextureStore.ts:4`, `:18`). Hinter »`loadCatalog.ts` fetches it,« einfügen:
  »`SharedImageCache.ts` fetches each image url once for the resources that want it,
  `atlasAdapters.ts` picks the adapter that reads the atlas json of an item,«; Absatz neu
  umbrechen. Die Rollen stehen im Kopf beider Module (`SharedImageCache.ts:4–6`,
  `atlasAdapters.ts:80–81`) — vor dem Schreiben dort gegenlesen.
- **T8** `:248–250` — Zeile `:250` mit 145 Zeichen, zwei »which« hintereinander. Das Satzende
  »…—, all of them but `cameraPrecompile.ts`, which runs outside the frame, free of allocations on
  the frame path, which `hot-path-allocations.camera-rig.spec.ts` holds them to.« wird zu »…—, all
  of them but `cameraPrecompile.ts`, which runs outside the frame, are free of allocations on the
  frame path; `hot-path-allocations.camera-rig.spec.ts` holds them to that.« Absatz neu umbrechen.
- **T9** `:362` — hinter »holds a stage only while a target or occluders of it are registered«
  einfügen: », and a camera only during a call that aims through it«, wie die Klassen-TSDoc
  `src/picking/PickRegistry.ts:165–166`; Absatz neu umbrechen.
- **T10** `:400` — Zeile mit 127 Zeichen (»`StageArt` keeps the pose of every layer …«); Absatz
  neu umbrechen.

### Guides der Library (`packages/twopoint5d/docs/`)

- **T11** `docs/stage-art.md:134` — Tabellenzeile endet auf »a `#` is |«. Ersetzen durch »a `#` is
  part of it |«.
- **T12** `docs/stage-art.md:140–146` — Absatz mit der einsamen Zeile `:143` »place of the layer.
  It«; neu umbrechen.
- **T13** `docs/stages.md:959–963` (Liste der Optionen von `CameraRig.across()`, Punkt `anchors`)
  nennt nur, was beim Start abgelehnt wird. Hinter »…and the anchors must not mirror each other.«
  anfügen: »Anchors that come to stand without a scale between them, or mirrored, during the
  flight carry the shot as they stood in the last frame with a usable one, and the rig warns
  once.« (Quelle: CHANGELOG `[Unreleased]` `:81`, TSDoc in `src/stage/CameraFlight.ts`.)
  Listenpunkt neu umbrechen.
- **T14** `docs/stages.md:1241–1245` — die Liste dessen, was `CameraRig.across()` ablehnt, nennt
  den werfenden Beitritt nicht. Hinter »…and a lens change without a `focus` where a side has no
  plane« einfügen: »; and it refuses the flight where the rig of `from` throws as it joins — the
  projection of its running move as the rig stops it —, and the rig of `to` goes back to its
  state« (Quelle: CHANGELOG `:82`). Den Listenpunkt neu umbrechen, auch die überlange Zeile
  `:1241` (123 Zeichen).
- **T15** `docs/stages.md:2006–2011` und `:2013–` (bis Absatzende) — Zeilen `:2009` (148),
  `:2010` (120), `:2014` (134); beide Absätze neu umbrechen.
- **T16** `docs/stages.md:3357` — wie T9: hinter »It holds a stage only while a target or
  occluders of it are registered« einfügen: », and a camera only during a call that aims through
  it«; Listenpunkt neu umbrechen.
- **T17** — siehe CHANGELOG unten.
- **T18** — siehe CHANGELOG unten.
- **T19** — siehe CHANGELOG unten.
- **T20** `docs/map2d.md:200–203` — Zeile `:201` mit 102 Zeichen; Absatz neu umbrechen.
- **T21** `docs/text.md:211–216` — Zeile `:215` mit 163 Zeichen; Absatz neu umbrechen.

### Proposals der Library (`packages/twopoint5d/docs/proposals/`)

- **T22** `stage-art-layers.md:85` — Listenpunkt mit 112 Zeichen; neu umbrechen.
- **T23** `stage-art-layers.md:696–703` (Punkt **Frames.**) — Zeile `:702` mit 130 Zeichen; neu
  umbrechen.
- **T24** `camera-rig.md:385–388` — wie T13: hinter »…or of a zero scale are refused.« anfügen:
  »Anchors that come to stand so during the flight carry the shot as they stood in the last frame
  with a usable one, with one warning per flight.« Listenpunkt neu umbrechen.
- **T25** `camera-rig.md:689–695` — Zeile `:691` mit 107 Zeichen; Listenpunkt neu umbrechen.
- **T26** `pixel-exact-projection-fit.md:10–12` und `:112–115` — »`Canvas2DStage` and `ClearStage`
  stay as they are« liest sich, als nähme der `Canvas2DStage` keine Ratio an. An beiden Stellen
  am Ende des Satzes (vor dem `;` bzw. dem `.`) anfügen: »; `Canvas2DStage#setContainerSize()`
  hands the pixel ratio of its container on to its `StageRenderer`, whose render targets take
  it«. Die Begründung davor (eigenes `fit` ohne `pixelSnap`) bleibt. Beide Stellen neu umbrechen.
- **T27** `dynamic-atlas-and-bitmap-text.md` §5.4, `:593–594` (Nebenbefund aus Paket 20) —
  »(checked by identity of the features)« stimmt nicht: `writeText.ts:28–31` prüft nach `name`.
  Ersetzen durch »(checked by the `name` of each feature, as `requires` does: a copy such as
  `defineFeature({...QuadSize})` counts)«. Dazu `:602–605` (Zeile `:604` mit 103 Zeichen, Paket
  19): Listenpunkt neu umbrechen.
- **T28** `pick-targets.md` §6 »Allocations«, `:280–284` — der gekürzte Pool von `project()`
  (`src/picking/PickRegistry.ts:689`, `cache.pool.length = result.length`) ist nicht erwähnt.
  Hinter »…it comes when something changed.« einfügen: »A miss keeps as many entries as it
  answers: where more targets come into view than at the last miss, it builds entries for them
  anew.« Absatz neu umbrechen.

### CHANGELOG (`packages/twopoint5d/CHANGELOG.md`, nur `[Unreleased]`)

- **T17** `:73` (`### Fixed`, Frame-Name `<layer>#<n>`) — den Halbsatz »and such a name throws in
  no constructor and freezes no page« streichen (beschreibt den alten Fehler über seine
  Verneinung); der Bullet endet dann »…as many as an Aseprite sprite (see "`loaded` and
  `problems`" in `docs/stage-art.md`)«.
- **T18** `### Migration Guide`, Abschnitt »Listeners of `OnDisplayRenderFrame` and
  `OnDisplayResize` that throw« (`:94–118`) — das **After**-Beispiel entpackt nur eine Ebene;
  werfen in einem Frame mehrere Resize- und ein Frame-Listener, kommt ein `AggregateError` mit
  einem `AggregateError` darin (`src/display/Display.ts:1264–1269`: `throwCollected([resizeError,
  frameError])`, `resizeError` ist selbst ein `AggregateError`, wenn mehrere Resize-Listener
  warfen). Den Satz `:96` vor seinem Doppelpunkt ergänzen um: », and where listeners of both events
  throw in one frame, the `AggregateError` of the resize listeners comes first inside it«. Das **After**-Beispiel
  ersetzen durch:

  ```ts
  const errorsOf = (error: unknown): unknown[] =>
    error instanceof AggregateError ? error.errors.flatMap(errorsOf) : [error];

  try {
    display.renderFrame();
  } catch (error) {
    for (const each of errorsOf(error)) report(each);
  }
  ```

  Der Block bleibt ohne `ts check`, wie das **Before** daneben (er nutzt `display` und
  `report` ohne Deklaration).
- **T19** `### Changed` — neuer Bullet am Ende der Liste (nach `:48`), ohne **BREAKING**, keine
  Migration: »- `sideEffects` in `package.json` names the four modules of the texture resources —
  `TextureResource.js`, `ImageTextureResource.js`, `TileSetTextureResource.js`,
  `AtlasTextureResource.js` —: they set up the classes of the shapes as they load, so a bundler
  keeps them wherever it bundles the package«. Grund: Paket 10d (`6ea56227`) und 13 (`f493e2e0`)
  stellten `sideEffects` von `false` auf diese Liste ohne Eintrag; für Konsumenten ändert sich,
  was ein Bundler mitnimmt (Reviewer 10d, klein). Vor dem Schreiben `packages/twopoint5d/package.json`
  `sideEffects` lesen und die Liste dort abschreiben.

### TSDoc und Kommentare in `packages/twopoint5d/src/`

- **T29** `src/stage-art/artOptions.ts:30` — TSDoc-Zeile von `StageArtSource` mit 181 Zeichen;
  den Block bei ~100 Zeichen umbrechen wie seine übrigen Zeilen. Andere lange Zeilen der Datei
  sind Code und bleiben.
- **T30** `src/stage-art/artOptions.ts:276–277` — der Kommentar im `catch` sagt »as every refusal
  of the options does«; ein zu langes `only` ist aber `RangeError`. Ersetzen durch: »// the kind
  is built here once, before anything else is: what defineSprite() refuses comes out in its words
  as a TypeError, as the refusal of a value of the wrong kind does, with its own error as the
  cause« (zwei Zeilen, Breite der Nachbarn).
- **T31** `src/texture/TextureResource.spec.ts:2415` — der Titel von `test.each` erzeugt »a image
  resource«/»a atlas resource«. Ersetzen durch `'a resource of the %s shape refuses a write to %s,
  an input of another shape, answers undefined for it, and stays silent once disposed'`; Fälle und
  Assertions unverändert.
- **T32** `src/texture/textureResourceBase.ts:246–249` — »…which is not in `public-api.ts`:
  nothing outside `src/texture/` reaches it.« ist zu stark (die Symbol-Property ist über
  `Object.getOwnPropertySymbols()` erreichbar). Ersetzen durch »…which is not in `public-api.ts`,
  so that nobody outside `src/texture/` can name it.« — wie der Kopf von `internals.ts:1–4`.
- **T33** `src/texture/writeCatalogItems.ts:21`, `:29`, `:121` — »TextureStore#checkItems()«
  liest sich in der Schreibweise des Repos wie eine öffentliche Methode. An allen drei Stellen
  ersetzen durch »the private `#checkItems()` of `TextureStore`« (Satzbau je Stelle anpassen,
  Kommentar neu umbrechen).
- **T34** `src/stage/StageRendererHostLink.ts:69` — TSDoc von `announceJoin()` sagt »once it has
  joined a parent renderer«; `joinHost()` ruft die Methode auch beim Beitritt zu einem Host
  (`:61`). Ersetzen durch einen mehrzeiligen Block: »Sends `OnAddToParent` from the renderer once
  it has joined its holder — a parent renderer or a host; what a listener throws goes into
  `errors`.«
- **T35** `src/map2d/VisibleTilesResult.ts:45` — »Hands the result of the last call back as it
  stands« → »Hands the last result back as it stands«: nach einem Aufruf ohne Kamera (Antwort
  `undefined`) bleibt das letzte Ergebnis stehen. Block neu umbrechen.
- **T36** `src/stage/cameraPlacement.ts:29` — »a projection of a class the rig does not know« →
  »a projection of a class `CameraPlacement` does not know«.
- **T37** `src/text/layoutText.ts:302–307` — die Konstruktion »— no `letterSpacing` after it —:«
  und die Zeile `:303` mit 136 Zeichen. Der Satz wird: »A line is as wide as the pen after its
  last char that is no breakable space, without the `letterSpacing` behind that char; the spaces
  at its end hang out of its width and its alignment.« Absatz 302–307 bei der Breite des Blocks
  (~105) neu umbrechen, Rest wörtlich.
- **T38** `src/stage/DirectorVerify.ts:1–6` — Kopfkommentar, Zeile `:4` mit 121 Zeichen; neu
  umbrechen bei ~100, kein Wort geändert.
- **T39** `src/picking/PickRegistry.ts:648–654` — TSDoc von `project()`: wie T28 ergänzen, hinter
  »…unchanged, the call answers the same array and allocates nothing.«: »A call that computes
  keeps as many entries as it answers, and builds entries anew where more targets come into view
  than at the last one that computed.« Block neu umbrechen.

### Kommentare in Browser-Tests (`packages/twopoint5d-testing/test/`)

- **T40** `map2d-visibility-helpers.test.js:29` — `const {isHelper} = child.userData;` ohne
  Grund. Darüber: »// destructured: `userData` is an index signature, and the direct
  `child.userData.isHelper` would trip `noPropertyAccessFromIndexSignature`«.
- **T41** `stage-masks.test.js:145–147` — »luminance is the one of the premultiplied rgb in the
  linear working space, with the Rec. 709 weights below« ist holprig. Ersetzen durch: »// the bands
  of the mask stage are red, green and blue, and each source reads its own coverage from them;
  luminance weighs the premultiplied rgb in the linear working space by the Rec. 709 weights
  below« (Breite der Nachbarn).

(T17–T19 stehen unter CHANGELOG; die Nummern sind Namen, keine Reihenfolge.)

## Dateien

`docs/architecture.md`, `AGENTS.md`; unter `packages/twopoint5d/`: `docs/architecture.md`,
`docs/stage-art.md`, `docs/stages.md`, `docs/map2d.md`, `docs/text.md`,
`docs/proposals/{stage-art-layers,camera-rig,pixel-exact-projection-fit,dynamic-atlas-and-bitmap-text,pick-targets}.md`,
`CHANGELOG.md`, `src/stage-art/artOptions.ts`, `src/texture/{TextureResource.spec,textureResourceBase,writeCatalogItems}.ts`,
`src/stage/{StageRendererHostLink,cameraPlacement,DirectorVerify}.ts`, `src/map2d/VisibleTilesResult.ts`,
`src/text/layoutText.ts`, `src/picking/PickRegistry.ts`; unter `packages/twopoint5d-testing/test/`:
`map2d-visibility-helpers.test.js`, `stage-masks.test.js`.

## Abgeteilt: Paket 21b (B1–B13), Abgleich und Weg aus diesem Zug 0

Paket 21b hat einen eigenen Zug 0 und schreibt `docs/remediation/paket-21b.md`; der Abgleich
unten ist gegen HEAD `8a8812cf` gemacht, die Wege sind entschieden. Wer 21b plant, hält die
Fundstellen gegen den Stand nach 21 (21 berührt keine der Dateien von B1–B13 außer `AGENTS.md`
und `docs/architecture.md` an anderen Absätzen) und übernimmt die Wege, ohne sie neu aufzuwerfen.

- **B1** (Paket 1b) `scripts/ci/auditInstalledDependencies/selectAdvisories.mjs:51–58` — ein
  `@typedef {object} Advisory` mit den gelesenen Feldern (`severity`, `module_name`,
  `vulnerable_versions`, `title`, `url`: `string`; `findings?: {paths?: string[]}[]`), die
  Schleife liest `/** @type {Advisory[]} */ (Object.values(advisories))`; die Annotationen an
  `finding` (`:53`) und `candidate` (`:55`) fallen weg, der Cast an `candidate.split('>')[0]`
  bleibt (`noUncheckedIndexedAccess`). Kein Verhalten ändert sich, kein Test.
- **B2** (Paket 1c) `scripts/ci/installGitHooks.mjs:17–24`, `:37` — Hooks nur, wo das
  Arbeitsverzeichnis die Wurzel seines Work Trees ist: `path.resolve(git('rev-parse',
  '--show-toplevel'))` gegen `fs.realpathSync(process.cwd())`; sonst eine Zeile auf stdout
  (»installGitHooks: <cwd> is not the top of its Git work tree, no hooks to set up«), nichts
  gesetzt, Exit 0. Regressionstest in `scripts/ci/installGitHooks/installGitHooks.test.mjs`: Repo
  in `dir`, Aufruf mit `cwd` in einem Unterverzeichnis → kein `core.hooksPath` im äußeren Repo,
  die Meldung; vor dem Fix rot. Doku: `AGENTS.md:33–37`, `docs/architecture.md:132–137` je ein
  Halbsatz (»at the top of a Git work tree«).
- **B3** (Paket 1c) `scripts/ci/installGitHooks.mjs:41–45` — setzt das Skript den lokalen
  `core.hooksPath`, nennt es auf stderr, was das abschaltet: (a) einen `core.hooksPath` aus der
  globalen oder System-Config (`git config --get core.hooksPath` vor dem Setzen; ist der lokale
  Wert leer, stammt ein gefundener aus einer anderen Ebene); (b) Hooks im Hook-Verzeichnis des
  Repos (`git rev-parse --git-path hooks`) außer `*.sample` und außer Dateien, die mit der
  gleichnamigen unter `.githooks/` byte-gleich sind (die LFS-Hooks). Exit bleibt 0. Tests
  (vor dem Fix rot): eigener `.git/hooks/pre-commit` → stderr nennt ihn; globaler `core.hooksPath`
  über `GIT_CONFIG_GLOBAL` auf eine Datei des Tests → stderr nennt ihn; nur `*.sample` und ein
  LFS-Hook gleich dem aus `.githooks/` → stderr leer. `beforeEach` setzt dazu
  `GIT_CONFIG_GLOBAL` auf eine leere Datei des Tests und `GIT_CONFIG_NOSYSTEM=1`, damit die
  Config des Entwicklers nicht hineinspricht. Doku wie B2: »… and names on stderr the hooks that
  switches off — hooks of one's own in `.git/hooks`, a global `core.hooksPath`«.
- **B4** (Paket 15) `scripts/catalog/handRolledGuides.test.mjs:18` — `block?.info.trim()`; die
  Info ist laut `scripts/shared/markdownFences.mjs:35` ungetrimmt, ein Fence mit Leerzeichen vor
  der Sprache fiele sonst still aus der Prüfung. Kein eigener Test (die Zeile steht in einem
  Spec); wird der Spec damit rot, ist das ein echter Treffer und gehört in den Report.
- **B5** (Paket 13) `scripts/sideEffects/librarySideEffects.test.mjs:33–55` — (a)
  `ts.SyntaxKind.ModuleDeclaration` in `DECLARATIONS`: `declare module`/`declare global` laufen
  nicht, ein `namespace` wird wie eine Klasse mit seinem Namen behalten oder weggelassen; (b) eine
  `ImportDeclaration` ohne `importClause` (`import './x.js'`) zählt als Anweisung, die beim Laden
  läuft — sie führt das genannte Modul aus. Die Einordnung wird eine kleine Funktion im Spec
  (`runsAsItLoads(statement)`), damit ein neues `describe` sie an Schnipseln prüft
  (`ts.createSourceFile`): `import './x.js';` zählt; `declare module 'x' {}`, `declare global
  {}`, `namespace N { export const a = 1; }`, `import {a} from './a.js';`, `import type {T} from
  './t.js';` zählen nicht — vor dem Fix rot für den bare Import und die Module-Deklarationen.
  Kopfkommentar `:6–10` nennt beide Regeln. Die Bibliothek bleibt grün: in Zug 0 kein bare
  Import und kein `namespace`/`declare module` in den Build-Modulen (`grep`; einzig
  `src/testing/threeWebGPUAttributeUtils.d.ts:4`, das der `.d.ts`-Filter `:48` auslässt).
- **B6** (Paket 8) `packages/twopoint5d/src/sprites/FeatureSprites/FeatureSprites.ts:512–526`
  `#warnFull()` — wo `larger > MAX_SPRITES_PER_MESH` (`:28`), nennt die Warnung hinter dem Rat
  den Picker: » (a SpritePicker tells at most ${MAX_SPRITES_PER_MESH} sprites of one mesh apart:
  where one picks these sprites, spread them over more meshes)«; sonst bleibt der Text. Kein
  Test: die Bedingung verlangt einen vollen Pool von mehr als 2^23 Sprites, den kein Spec in
  vertretbarem Speicher baut; der Reviewer prüft am Code. Kein CHANGELOG (Konsolentext).
- **B7** (Paket 1d) `packages/twopoint5d-testing/test/display-constructor.test.js:139–142` —
  `const withNull = () => Reflect.construct(Display, [null]);` und `const withPlainObject = ()
  => Reflect.construct(Display, [{}]);`, ein Kommentar darüber (»Reflect.construct hands the
  constructor what it refuses, past the checker«); Cast und `@ts-expect-error` fallen weg,
  Assertions bleiben. Typecheck des Testpakets prüft es.
- **B8** (Paket 1d) `packages/twopoint5d-testing/test/texture-dynamic-atlas.test.js:418` —
  der erste Ausdruck in `expect(…)` wird `Array.from(data.subarray(i * 4, i * 4 + 4))` statt der
  Liste aus vier Indexzugriffen, Message und Erwartung bleiben: kein Lesen per Index, und ein
  Lesen hinter dem Ende fällt als kürzere Liste mit Diff auf (Regel `docs/architecture.md:640`).
- **B9** (Paket 4) `packages/twopoint5d/src/particles/ParticleEmitter.spec.ts:536–555` — der
  Wall-Clock-Test (Median, Faktor 4 + 0,5 ms) widerspricht `docs/architecture.md:258` und kann
  auf ausgelasteter CI kippen; er wird ersetzt durch einen durchrufenden Modul-Mock von
  `../vertex-objects/sortSlots.js` (Muster `src/stage-art/StageArt.spec.ts:37`: `vi.mock` mit
  `importOriginal`, `sortSlots: vi.fn(original.sortSlots)`; `ParticleEmitter.ts:13`, `:81`
  binden den Import) und den Fall »sorts its order through sortSlots() once per step, also for a
  camera that turned around«: 3000 Partikel, Kamera abwechselnd `front`/`back`, je Schritt genau
  ein Aufruf mit `n` = lebende Partikel. Den schlimmsten Fall des Merge-Sorts hält
  `sortSlots.spec.ts:43` (umgekehrte Schlüssel); die Zeit hält die Bench
  `src/particles/hot-path.bench.ts`.
- **B10** (Paket 4) `packages/twopoint5d/src/picking/PickRegistry.spec.ts`, neben `:699` — neuer
  Fall »pickAsync() answers undefined where the stage was let go of while the GPU answered«: der
  Picker-Stub meldet jedes Target der Stage ab (die Registry lässt sie los) und antwortet einen
  Treffer auf die Sprites des Coins → `undefined`, kein Wurf (`PickRegistry.ts:467–468`).
  Charakterisierung, auf HEAD grün erwartet; rot ist ein Befund für den Report.
- **B11** (Paket 5) `packages/twopoint5d/src/texture/TextureStore.spec.ts`, neben `:2730` — neuer
  Fall für `docs/textures.md:564–569` auf Store-Ebene: `ImageLoader.prototype.loadAsync` nach Url
  gestubbt (`a.png`, `c.png` laden mit `stubImage()`, `b.png` lehnt mit `new Error('404')` ab);
  `on('a', 'texture', …)` bekommt die Textur von `a.png`; Bildwechsel auf `b.png` (über ein
  zweites `parse()` mit neuer `imageUrl`, wie der Store Items ändert, sonst über die Ressource)
  → kein weiterer Aufruf mit der alten Textur, `getAsync('a', 'texture')` lehnt mit der Meldung
  des Fehlschlags ab; Wechsel auf `c.png` → `on()` bekommt die neue Textur. Charakterisierung,
  auf HEAD grün erwartet; rot heißt, Guide und Store gehen auseinander — Befund für den Report.
- **B12** (Paket 10b) `packages/twopoint5d/src/stage/StageDirector.spec.ts`, neben `:1034` —
  neuer Fall: `push(stage, {mask})`, ein `once(director, OnStageAdded, …)` entsorgt den Director
  und wirft → `push()` wirft diesen Fehler (in der Form, die HEAD liefert: festhalten, nicht
  ändern), der Director ist entsorgt, keine Transition läuft. Charakterisierung des
  Disposed-Zweigs von `#show()` (`StageDirector#changeUnderMasks()`), auf HEAD grün erwartet.
- **B13** (Paket 17) `packages/twopoint5d/src/vertex-objects/vertex-buffers-geometry-updates.spec.ts`
  — Kommentar `:1494` »resolves the name while no route carries it« → »a name no route carries is
  refused, and leaves no selection behind«; Titel `:1490` bleibt. Neuer Fall daneben, der die
  Invalidierung beim Attach hält (den Detach hält `:1533`): »a usage selection made before a pool
  was attached takes in the buffers of that pool afterwards« — `touch({static: true})` und
  `update()` vor dem Attach (die statischen `color`, `foo`, `bar` von `instancedDesc` und
  `position` von `baseDesc` machen die Auswahl nicht leer, sie wird gecacht), dann
  `attachInstancedPool('extra', extraDesc)` (`quux`, statisch), `createVO()`, `update()`, Version
  des `quux`-Puffers merken, `touch({static: true})`, `update()` → Version gestiegen.
  Charakterisierung, auf HEAD grün erwartet.

Für 21b vorgeschlagen: Modell mittlere Stufe, Effort medium (Specs und kleine Fixes, Regressionstests
bei B2, B3, B5), Verify `pnpm run ci`.

## Abgleich (Zug 0, 2026-12-10, gegen HEAD `8a8812cf`)

Quelle je Zeile: Abschnitt »Urteil des Reviewers« der genannten Paketdatei, für 1c und 1e dazu
`paket-1c.review-0/1.json`, `paket-1e.review-0/1.json` im Arbeitsverzeichnis.

| Paket | Befund des Reviewers (kurz) | Stand an HEAD | Weg |
| --- | --- | --- | --- |
| 1b | `selectAdvisories.mjs:56–60` `advisory` implizit `any`, kein `@typedef` | unverändert, `:51–58` | → 21b (B1) |
| 1c | `installGitHooks.mjs:43` schaltet eigene Hooks in `.git/hooks` und ein globales `core.hooksPath` stumm ab | unverändert | → 21b (B3) |
| 1c | `installGitHooks.mjs:17` `--is-inside-work-tree` auch im entpackten Archiv in fremdem Repo | unverändert | → 21b (B2) |
| 1c | `compareBenchResults.mjs:121` Komma-Trennung; `CLAUDE.md:10`; `architecture.md:272–273` Klammer | in Paket 11 behoben (`c7e76b28`) | entfällt |
| 1c | Commit-Message ohne `biome.jsonc`, Betreff lang | vor dem Commit berichtigt (`paket-1c.review-1.json`) | entfällt |
| 1d | `display-constructor.test.js:137` Cast `null` gegen Regel »assert.exists statt Cast« | jetzt `:139–142`, Cast und `@ts-expect-error` | → 21b (B7) |
| 1d | `map2d-visibility-helpers.test.js:27` Destrukturierung ohne Kommentar | jetzt `:29` | T40 |
| 1d | root `docs/architecture.md:639–641` »The `afterEach` disposes it« gilt nicht für jede Variable | jetzt `:634–635` | T3 |
| 1d | `texture-dynamic-atlas.test.js:358–359`, `:412` direkte Indexzugriffe in Pixeldaten | jetzt einzig `:418` (`data[i * 4]` …), die Doku `docs/architecture.md:640` verlangt `valueAt()` für jedes Lesen von Pixeln | → 21b (B8) |
| 1e | root `docs/architecture.md:634` »There a fixture variable« | jetzt `:631` | T2 |
| 1e | Umbruch `:634`, `.to.exist` in `stage-pipeline.test.js:731` | in Runde 1 behoben (`paket-1e.review-1.json`) | entfällt |
| 2 | root `docs/architecture.md:468` »It exits 0 …« liest sich als `npm publish` | jetzt `:452` | T1 |
| 2 | Commit-Betreff ~250 Zeichen | committet, Messages werden nicht umgeschrieben (Plan, Paket 21) | entfällt |
| 3 | CHANGELOG-Migration entpackt nur eine Ebene `AggregateError` | `CHANGELOG.md:114`, Ursache `Display.ts:1264–1269` | T18 |
| 3 | Kopfkommentar `DirectorVerify.ts` nicht umbrochen | `:4` mit 121 Zeichen | T38 |
| 3 | `gpu-time`-Zweig des Browser-Tests nur unter Chromium WebGPU genommen, WebGL2 unbelegt | Beobachtung zur Abdeckung je Launcher, kein Fehler: der Test läuft auf allen vier Launchern grün, jeder Zweig wird auf mindestens einem genommen | entfällt |
| 4 | `PickRegistry.ts:292` `#takeBack` bleibt `: void` | vom Reviewer begründet (`throwCollected()` ist `void`, `never` gäbe TS2534) | entfällt |
| 4 | `PickRegistry.ts:669` gekürzter Pool, weder in Proposal §6 noch TSDoc von `project()` | jetzt `:689`; `pick-targets.md:280–284`, `PickRegistry.ts:648–654` | T28, T39 |
| 4 | `ParticleEmitter.spec.ts` › `sorts an order the camera turned around as fast as one it kept` misst Wall-Clock-Zeit | unverändert `:536–555`; widerspricht `docs/architecture.md:258` (»timings are not held to a limit«) | → 21b (B9) |
| 4 | kein Spec für den Zweig in `#pickStageAsync`, Stage während der GPU-Antwort abgeräumt | jetzt `PickRegistry.ts:467–468` | → 21b (B10) |
| 4 | CHANGELOG `### Fixed` meldet Fixes an `PickRegistry`, das im selben `[Unreleased]` erst kommt | `:61–63`, `:86`; die Zusammenlegung formulierte den Added-Bullet `:14` um, der vor dem Lauf stand (`7abcb591`) — `.claude/skills/updating-changelog/SKILL.md:173` verlangt dafür eine Rückfrage; der Reviewer führt den Stand auf genau diese Regel zurück, und die Bullets stimmen inhaltlich | entfällt |
| 5 | Guide-Satz `docs/textures.md:564–569` nur auf Ressourcen-Ebene getestet, nicht über `TextureStore#on()`/`getAsync()` | unverändert | → 21b (B11) |
| 6 | `artOptions.ts:30` TSDoc-Zeile ~170 Zeichen | 181 Zeichen | T29 |
| 6 | `docs/stage-art.md:143` Absatz nicht umbrochen | unverändert | T12 |
| 6 | `docs/proposals/stage-art-layers.md:696` Zeile ~150 | jetzt `:702` (130) | T23 |
| 6 | `docs/stage-art.md:134` endet auf »a `#` is« | unverändert | T11 |
| 6 | `CHANGELOG.md:53` Verneinung des alten Fehlers | jetzt `:73` | T17 |
| 7 | `CameraRig.ts:471`, `:544`, `:1757` — eine Kopie samt `WeakMap`-Eintrag je `jump(camera)`/`moveTo(camera)`/Flugziel | jetzt `CameraRig.ts:448`, `:521`, `:1503` und `cameraPlacement.ts:95–105`; je Aufruf, nicht je Frame, kein Leck (der Eintrag fällt mit der Projektion des Rigs); ein Fix bräuchte eine zweite Buchführung (`WeakSet` der eigenen Projektionen), die je Aufruf selbst einen Eintrag anlegt — die Ersparnis wäre ein Objekt gegen einen Set-Eintrag | entfällt |
| 7 | `docs/stages.md:956–960`, `camera-rig.md:384–387` ohne Verhalten im Flug | jetzt `stages.md:959–963`, `camera-rig.md:385–388` | T13, T24 |
| 7 | `docs/stages.md:1236–1240` ohne werfenden Beitritt bei `across()` | jetzt `:1241–1245` | T14 |
| 7 | `camera-rig.md:689` nicht umbrochen | jetzt `:691` | T25 |
| 8 | `docs/stages.md:2006` 148 Zeichen | jetzt `:2009`, dazu `:2010`, `:2014` | T15 |
| 8 | `docs/map2d.md:199–200` zu lang | jetzt `:201` (102) | T20 |
| 8 | `FeatureSprites.ts:514–515` rät an der Default-Grenze zu `maxCapacity` über das, was ein `SpritePicker` unterscheidet | jetzt `:514–522`; `freeSprite()` nennt die Meldung schon (`:525`), der Picker fehlt | → 21b (B6) |
| 9 | CHANGELOG »instead of …« | vom Reviewer ausdrücklich ohne Änderungsbedarf | entfällt |
| 10b | Disposed-Zweig von `#show()` beim Aufruf aus `push(…, {mask})` ungetestet | unverändert | → 21b (B12) |
| 10c | `MIN_SPRING_SMOOTH` exportiert, nur lokal genutzt | vom Reviewer als bleibend akzeptiert (`@internal`) | entfällt |
| 10d | `package.json:35` `sideEffects` ohne CHANGELOG | unverändert, Liste seit 13 mit vier Einträgen | T19 |
| 10d | `textureResourceBase.ts:36–41` zwei TSDoc-Blöcke | in Paket 13 behoben (`f493e2e0`) | entfällt |
| 10d | `textureResourceBase.ts:246–249` »nothing … reaches it« zu stark | jetzt `:249` | T32 |
| 10d | `TextureResource.spec.ts` »a image/a atlas resource« | `:2415` | T31 |
| 10e | `writeCatalogItems.ts:21`, `:29`, `:121` nennen `TextureStore#checkItems()` | unverändert | T33 |
| 10e | Library-`architecture.md:153–158` Aufzählung ohne `SharedImageCache.ts`, `atlasAdapters.ts` | jetzt `:162–167` | T7 |
| 10f | Library-`architecture.md:398` Zeile 127 | jetzt `:400` | T10 |
| 10f | `stage-art-layers.md:85` 112 Zeichen | unverändert | T22 |
| 10g | `StageRendererHostLink.ts:69` TSDoc `announceJoin()` | unverändert | T34 |
| 10h | `CameraBasedVisibility.ts:625` prüft `stands` doppelt | jetzt `:624`; vom Detailplan vorgegeben, vom Reviewer »harmlos«; `isTilesOfLast()` braucht die Prüfung selbst für `RectangularVisibilityArea.ts:240`, der Else-Zweig `previousTiles.length === 0` die äußere | entfällt |
| 10h | `VisibleTilesResult.ts:50` »last call« statt »last result« | jetzt `:45` | T35 |
| 10i | Library-`architecture.md:228` 145 Zeichen, zwei »which« | jetzt `:250` | T8 |
| 10i | `cameraPlacement.ts:29` »the rig« | unverändert | T36 |
| 11 | Commit-Message ohne `architecture.md` | im Body ergänzt | entfällt |
| 12 | `pixel-exact-projection-fit.md:10`, `:113–115` | unverändert | T26 |
| 13 | `ModuleDeclaration` fehlt in `DECLARATIONS`; bare `import './x.js'` zählt als Deklaration | `scripts/sideEffects/librarySideEffects.test.mjs:33–44`; heute weder `declare module`/`namespace` noch bare Import in den Build-Modulen | → 21b (B5) |
| 15 | root `docs/architecture.md:725` »These specs start a script itself« | jetzt `:724` | T5 |
| 15 | root `docs/architecture.md:660` »These are:« | jetzt `:655` | T4 |
| 15 | `AGENTS.md:87` 104 Zeichen | unverändert | T6 |
| 15 | `handRolledGuides.test.mjs:18` `block.info` ungetrimmt | unverändert | → 21b (B4) |
| 15 | Commit-Message zu eng | vor dem Commit berichtigt | entfällt |
| 16 | `sprites-rotated-frames.test.js:52`/`:106` Namenskollision | in Paket 18 behoben (`f7876509`) | entfällt |
| 16 | `stage-masks.test.js:145–147` »the one of« holprig | unverändert | T41 |
| 17 | `vertex-buffers-geometry-updates.spec.ts:1561` Kommentar passt nicht, Attach-Invalidierung ungesichert | jetzt `:1494`, Test `:1490–1510` | → 21b (B13) |
| 17 | `layoutText.ts` TSDoc »— no `letterSpacing` after it —:« | `:302–303` | T37 |
| 17 | `docs/stages.md:3357`, Library-`architecture.md:362` ohne Kamera | unverändert | T16, T9 |
| 18 | Commit-Body-Umbruch; »Dateien« der Paketdatei | vor dem Commit berichtigt bzw. Planartefakt, kein Projekttext | entfällt |
| 19 | Kommentar im `catch` von `artOptions.ts` verallgemeinert | jetzt `:276–277` | T30 |
| 19 | Umbruch Proposal §5.4 | `dynamic-atlas-and-bitmap-text.md:604` (103) | T27 |
| 19 | Commit-Message liest sich zu breit | committet | entfällt |
| 20 | `docs/text.md:215` nicht umbrochen | unverändert (163) | T21 |
| 20 (Nebenbefund) | §5.4 »checked by identity of the features«, Code prüft nach `name` | `:593–594`, `writeText.ts:28–31`, `:53` | T27 |

## Findings im Volltext

Keine Audit-Findings. Der einzige Nebenbefund, wörtlich aus dem Plan:

**`packages/twopoint5d/docs/proposals/dynamic-atlas-and-bitmap-text.md` §5.4, erster Punkt** — sagt,
Features würden »by identity« geprüft; `writeText.ts` prüft nach `name` (`REQUIRED`, `prepare()`)
· Paket 20 · low · → Scope (in Paket 21)

## Urteil des Reviewers

- T1–T41: behoben (`paket-21.review-0.json` mit Fundstellen je Eintrag); T18 und T24 erst nach Runde 1
  (`paket-21.review-1.json`): T24 `docs/proposals/camera-rig.md` ab :385 und T13 `docs/stages.md` ~:960
  entsprechen `CameraFlight.ts` `#readAnchors()` (:439–455); T18 `CHANGELOG.md:97` entspricht
  `Display#renderFrame()` und `throwCollected()` (einzelner Fehler unverändert).
- Abweichung vom Detailplan: Wortlaut von T18 und T24 berichtigt, weil der vorgegebene sachlich falsch war.
- Klein: keine offenen. Beobachtung des Implementierers, kein Fehler: TSDoc der Option `anchors`
  (`src/stage/CameraFlight.ts:30–34`) und der CHANGELOG-Bullet dazu nennen ungleichmäßig werdende Anker nicht.
