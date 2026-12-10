# Paket 19 — Drain 2: Kamera im Projektions-Cache, Fehlerklassen in Text und Stage-Art

Gehört zu `./remediation-plan.md`. Dort stehen Marke, Hash und der Stand des
Laufs, hier die Einzelheiten dieses Pakets. Bei Widerspruch gilt der Plan.

- Findings: — (drei Nebenbefunde aus Paket 17, Drain-Runde 2) · dazu ein Nebenbefund gleicher
  Ursache, in Zug 0 aufgenommen: `packages/twopoint5d/src/stage-art/artOptions.ts:275–280` reicht
  eine Ablehnung von `defineSprite()` in deren Klasse weiter (`Error` für eine zweite Platzierung),
  während die TSDoc von `new StageArt()` (`StageArt.ts:250–261`) für jede Ablehnung `TypeError`
  oder `RangeError` zusagt (low, vorbestehend seit `6c2ca4c6`, vor der Basis `5ae68bb9`)
- Ziel: Der Projektions-Cache der `PickRegistry` hält keine abgegebene Kamera fest, und
  `layoutText` sowie `checkStageArt()` lehnen ungültige Eingaben mit `TypeError`/`RangeError` ab.
- Modell: mittlere Stufe
- Effort: low
- Dateien:
  - `packages/twopoint5d/src/picking/PickRegistry.ts`, `PickRegistry.spec.ts`
  - `packages/twopoint5d/src/text/layoutText.ts`, `layoutText.spec.ts`
  - `packages/twopoint5d/src/stage-art/artOptions.ts`, `StageArt.ts` (nur TSDoc), `StageArt.spec.ts`
  - `packages/twopoint5d/docs/text.md`, `packages/twopoint5d/docs/proposals/dynamic-atlas-and-bitmap-text.md`
  - `packages/twopoint5d/CHANGELOG.md`
- Verify: `pnpm run ci`
- Commit: `fix: let the projection cache of a pick registry name its camera without holding it, and refuse the align and fallback of a text layout and the features of a stage art with a TypeError`

## Vorgehen

Reihenfolge je Teil: erst den Regressionstest schreiben und rot sehen, dann den Code ändern.
Für den roten Lauf genügt eine Einzeldatei, z. B. in `packages/twopoint5d/`:
`pnpm vitest --run src/picking/PickRegistry.spec.ts src/text/layoutText.spec.ts src/stage-art/StageArt.spec.ts`.
Die Ausgabe des roten Laufs gehört in den Report.

### Teil A — `PickRegistry`: der Cache von `project()` nennt seine Kamera über eine `WeakRef`

Stand: `ProjectionCache.camera` (`PickRegistry.ts:123`) ist `Camera | undefined` und wird in
`#cacheHolds()` (`:693–755`) als Teil des Schlüssels verglichen (`:701` `cache.camera === camera`)
und am Ende gesetzt (`:750` `cache.camera = camera`). Damit hält der Cache die zuletzt projizierte
Kamera stark, bis `project()` für diese Stage neu rechnet — auch eine Kamera, die die Stage per
Setter abgegeben hat. Die Klassen-TSDoc (`:164–165`, »a camera only during a call that aims through
it«) und die CHANGELOG-Zeile `packages/twopoint5d/CHANGELOG.md:83` (»holds a camera only during a
call that aims through it — `pick()`, `pickAsync()`, `project()`, `stagePoint()` —, … one a stage
gave up, are free to be collected«) sagen das schon zu; mit diesem Teil stimmen beide. Sie bleiben
unverändert.

1. Regressionstest in `PickRegistry.spec.ts`, im `describe('letting go')` (`:523`) direkt hinter
   dem Test `a camera a stage gave up is let go of after the call that aimed through it, while the
   stage stays registered` (`:560–573`), nach dessen Muster:

   ```ts
   test('a camera a stage gave up is let go of after project() computed through it, while the stage stays registered', async () => {
     const own = stageWith();
     picks.register({id: 'a', stage: own, anchor: anchorAt(0, 0)});
     const ref = ((): WeakRef<OrthographicCamera> => {
       const camera = orthoCamera();
       own.camera = camera;
       expect(picks.project(own, view)).toHaveLength(1);
       own.camera = orthoCamera();
       return new WeakRef(camera);
     })();
     await collect();
     expect(ref.deref(), 'the camera the stage gave up').toBeUndefined();
     // the key of the cache names no camera any more: the call computes under the one the stage has now
     expect(picks.project(own, view)).toHaveLength(1);
   });
   ```

   Zwischen dem Tausch und `collect()` darf kein `project()` für `own` laufen — es ersetzte den
   Schlüssel und machte den Test grün, ohne den Fehler zu treffen. Vor dem Fix rot
   (`ref.deref()` ist die Kamera).
2. `ProjectionCache` (`:121–132`): das Feld wird
   ```ts
   /** the camera of the key, held weakly: a camera the stage gave up is free to be collected while the stage stays registered */
   camera: WeakRef<Camera> | undefined;
   ```
3. `#cacheHolds()`: vor `let holds =` (`:699`) `const known = cache.camera?.deref();`; in der
   Bedingung `cache.camera === camera` (`:701`) durch `known === camera` ersetzen. Am Ende
   `cache.camera = camera;` (`:750`) ersetzen durch
   ```ts
   // a WeakRef of its own only for another camera: a call under the same camera allocates nothing
   if (known !== camera) cache.camera = new WeakRef(camera);
   ```
   Eine eingesammelte Kamera antwortet `undefined` aus `deref()`, das ist nie die übergebene: der
   Aufruf rechnet neu. `#entryOf()` (`:866` `camera: undefined`) bleibt.
4. Keine weitere Stelle: `#letGoOfCamera()` aus Paket 17 deckt den Raycaster, `cache.result`/
   `cache.pool` halten nur Targets, `SpritePicker` hält die übergebene Kamera nicht (eigene
   `PickCamera`, `SpritePicker.ts:214`).
5. Allokationen: `hot-path-allocations.picking.spec.ts` ruft `project()` vor der Messung einmal
   auf, die `WeakRef` entsteht dort; während der Messung bleibt die Kamera dieselbe. Beide Fälle
   müssen unverändert grün bleiben (`pnpm test:allocations`, Teil von `pnpm run ci`). `WeakRef`
   ist im `lib` `ES2022` der Root-tsconfig und wird in `src/sprites/SpritePicker.ts:104` schon so
   benutzt.

### Teil B — `layoutText`: `TypeError` für `align` und `fallback`

Stand: `resolveOptions()` (`layoutText.ts:101–125`) wirft `Error` für ein unbekanntes `align`
(`:104`), einen `fallback`, der kein einzelnes Zeichen ist (`:110`), und einen, den der Font nicht
hat (`:114`); die Zahlen derselben Funktion lehnen über `assertFinite()`/`assertPositiveFinite()`
mit `RangeError` ab, der Text in `layoutTextFor()` mit `TypeError`. `writeText()` und
`rewriteText()` laufen über `layoutTextFor()` (`writeText.ts:62`) und erben die Änderung.

1. Regressionstests in `layoutText.spec.ts`, `describe('refusals')` (`:412`):
   - Test `an align it does not know` (`:427–431`) umbenennen in
     `an align it does not know, with a TypeError` und vor der bestehenden Message-Prüfung
     `expect(() => layoutText(font, 'A', {align: 'middle' as never})).toThrow(TypeError);` ergänzen.
   - Test `a fallback that is no single char, or no glyph of the font` (`:433–436`) umbenennen in
     `a fallback that is no single char, or no glyph of the font, with a TypeError` und je Fall
     `.toThrow(TypeError)` vor der Message-Prüfung ergänzen (`{fallback: '--'}`, `{fallback: '?'}`).
   - Muster wie die Tabelle der `RangeError`-Fälle darüber (`:423–424`): Klasse und Message je in
     einem eigenen `expect`. `toThrow(new TypeError(…))` prüft in Vitest nur die Message, nicht die
     Klasse — deshalb `toThrow(TypeError)`.
   Vor dem Fix rot.
2. `layoutText.ts:104`, `:110`, `:114`: `new Error(` → `new TypeError(`; Messages unverändert.
3. TSDoc von `layoutText()` (`:298–301`): die Zeile `@throws {Error} …` entfällt, die
   `TypeError`-Zeile wird
   ```
    * @throws {TypeError} for a text that is no string, an `align` it does not know, and a `fallback` that is
    *   no single char or no glyph of the font.
   ```
   (Umbruch an der Zeilenbreite der Datei ausrichten.)
4. `packages/twopoint5d/docs/text.md:208–209` (Abschnitt »Writing text into sprites«): in
   »… a `fallback` that is no single char or no glyph of the font with an `Error` — each naming the
   option« `an`/`` `Error` `` durch `a`/`` `TypeError` `` ersetzen; der Satz danach (Text, der kein
   String ist) bleibt. Absatz neu umbrechen, wo die Zeile kippt.
5. `packages/twopoint5d/docs/proposals/dynamic-atlas-and-bitmap-text.md:603–604` (§5.4): »— an
   `Error` —« → »— a `TypeError` —«.

### Teil C — `checkStageArt()`: `TypeError` für `features`, die die Art nicht nehmen kann

Stand: `artOptions.ts:270` wirft `Error` für ein Feature, das die Art selbst mitbringt
(`features holds …, which the art brings itself`); der `catch` darunter (`:275–280`) reicht eine
Ablehnung von `defineSprite()` in deren eigener Klasse weiter — für eine zweite Platzierung
(`BillboardPlacement`) ein `Error`, weil `defineSprite()` Konflikte zweier Features mit `Error`
ablehnt (`src/sprites/defineSprite.ts`, z. B. »both declare the attribute«). Jede andere Ablehnung
von `checkStageArt()` ist `TypeError` oder `RangeError`, die Geschwisterprüfung »`material.<key>`
is the art's own« (`:288`) ebenso, und die TSDoc von `new StageArt()` (`StageArt.ts:250`) sagt für
alle — die weitergereichte eingeschlossen — `TypeError` oder `RangeError` zu. Der Guide fasst beide
Fälle als eine Ablehnung (`docs/stage-art.md:1048–1050`: »A feature that takes a slot the art
already fills — a second frame source such as `AtlasFrame`, another placement — is refused«).

1. Regressionstests in `StageArt.spec.ts`:
   - Test `refuses a second frame source and a second placement, naming the feature`
     (`:562–569`) umbenennen in
     `refuses a second frame source and a second placement with a TypeError naming the feature, the refusal of defineSprite() as its cause`;
     für beide Aufrufe zusätzlich `.toThrow(TypeError)` in einem eigenen `expect`; für den
     Placement-Fall den Fehler fangen und prüfen, dass `cause` ein `Error` ist, dessen `message`
     mit `defineSprite: ` beginnt (das Original von `defineSprite()`).
   - Test `refuses features that are no list, and an entry that is no feature` (`:571–577`): für
     beide Aufrufe `.toThrow(TypeError)` ergänzen (bleibt grün; hält die Klasse fest).
   Vor dem Fix rot (beide Fälle des ersten Tests werfen `Error`).
2. `artOptions.ts:270`: `throw new Error(` → `throw new TypeError(`; Message unverändert.
3. `artOptions.ts:275–280`: der `catch` wirft immer einen `TypeError`, Message und `cause`
   unverändert:
   ```ts
   } catch (error) {
     // the kind is built here once, before anything else is: what defineSprite() refuses comes out in
     // its words as a TypeError, as every refusal of the options does, with its own error as the cause
     throw new TypeError(`${where}: features cannot join the features of the art — ${(error as Error).message}`, {
       cause: error,
     });
   }
   ```
   (Formatierung macht Biome.)
4. TSDoc von `new StageArt()` (`StageArt.ts:258–259`): »`features` that is no list or holds a
   feature `defineSprite()` refuses — in its words —« wird »`features` that is no list or holds a
   feature the art brings itself or one `defineSprite()` refuses — in its words, its error the
   `cause` —«. Rest unverändert, Umbruch an der Datei ausrichten.
5. Guide und Proposal von Stage-Art nennen keine Klasse (`docs/stage-art.md:842–849`, `:1048–1050`,
   `docs/proposals/stage-art-layers.md:553`, `:973`) und bleiben.

### Teil D — CHANGELOG

In `packages/twopoint5d/CHANGELOG.md`, `## [Unreleased]` → `### Changed`, hinter der Zeile zu
`touch()` (`:45`), zwei Zeilen, ohne **BREAKING** und ohne Migration Guide (`TypeError` ist ein
`Error`; so auch die Zeile zu `new ProjectionPlane()`, `:44`):

```markdown
- `layoutText()`, `writeText()` and `rewriteText()` refuse an `align` they do not know and a `fallback` that is no single char or no glyph of the font with a `TypeError` (see "Writing text into sprites" in `docs/text.md`)
- `new StageArt()` refuses `features` that hold a feature the art brings itself, or one `defineSprite()` refuses, with a `TypeError` — the refusal of `defineSprite()` in its words and as its `cause` (see "Picking and more features" in `docs/stage-art.md`)
```

Für Teil A keine neue Zeile: `:83` sagt das Verhalten schon zu und wird mit diesem Paket wahr.

## Abgrenzung

- Andere `new Error(` in `src/text/` und `src/stage-art/` bleiben, sie sind eine andere Sache:
  `BitmapFont.ts:204–276` und `readBitmapFontSource.ts:128–142` lehnen den *Inhalt einer
  Font-Datei* ab und dokumentieren `@throws {Error}` dafür Fall für Fall (`BitmapFont.ts:155`,
  `:197`, `readBitmapFontSource.ts:121`, `docs/text.md`); `artSources.ts:176`, `:204` (ein Name
  zweimal), `StageArt.ts:1166`, `ArtLayer.ts:164` (ein Name/Tag, den die Art nicht kennt),
  `StageArt.ts:405` (nach `dispose()`) folgen der Linie, die Paket 5 für Texturen festgeschrieben
  hat: `Error` für Konflikte, Nachschlagen ohne Treffer und Zustand. Der `fallback` von
  `layoutText` ist dagegen ein Optionswert des Aufrufs, den der Font tragen muss — wie ein Name an
  `touch()` (Paket 17, `TypeError`) —, kein Nachschlagen, das der Aufruf selbst ist. Nicht anfassen.
- `defineSprite()` selbst behält seine Klassen; nur die Art reicht dessen Ablehnung als
  `TypeError` weiter.
- Keine Änderung an `docs/proposals/pick-targets.md`: §3 nennt »the camera object« als Teil des
  Schlüssels, das bleibt wahr.

## Verlauf

- 2026-12-10 Zug 0: Detailplan steht · `PickRegistry.ts:693–701`, `:750` unverändert
  (`cache.camera === camera`, `cache.camera = camera`; vorbestehend, `5ae68bb9` `:597`, `:646`) ·
  `layoutText.ts:104`, `:110`, `:114` unverändert (vorbestehend, `5ae68bb9` `:100`, `:106`, `:110`) ·
  `artOptions.ts:270` unverändert (vorbestehend, `5ae68bb9` `:241`) · Nebenbefund gleicher Ursache
  aufgenommen: Weiterwurf `artOptions.ts:275–280` in Klasse von `defineSprite()` gegen TSDoc
  `StageArt.ts:250–261` (vorbestehend, `5ae68bb9` `artOptions.ts:248`, TSDoc seit `6c2ca4c6`) ·
  keine offenen `Folgen:` im Plan, »Offene Befunde« leer · Restplan unverändert (letztes Paket)
- 2026-12-10 Zug 1: Implementierer beauftragt, sonnet (mittlere Stufe), effort low, Report `paket-19.impl-0.json`
- 2026-12-10 Zug 2: FERTIG · 10 Dateien geändert (PickRegistry.ts/.spec, layoutText.ts/.spec, artOptions.ts, StageArt.ts/.spec, docs/text.md, Proposal §5.4, CHANGELOG) · Baum schmutzig · roter Lauf 4 Tests belegt · Verify `pnpm run ci` exit=0 (`paket-19.verify.log`)
- 2026-12-10 Zug 3: Reviewer sonnet/low, alle Teile behoben, 0 kritisch, 0 wichtig, 3 klein · Diff `paket-19.diff`
- 2026-12-10 Zug 4: keine Runde (nur kleine Befunde)
- 2026-12-10 Zug 5: committet 6373440d, Verify aus Zug 2 (exit=0)

## Urteil des Reviewers

- Teil A (Kamera-Cache): behoben — `PickRegistry.ts` `ProjectionCache.camera` als `WeakRef`, `#cacheHolds()` über `known`
- Teil B (`layoutText`): behoben — `layoutText.ts:104`, `:110`, `:114` `TypeError`, TSDoc, `docs/text.md`, Proposal §5.4
- Teil C (`checkStageArt` samt Weiterwurf): behoben — `artOptions.ts` `TypeError` mit `cause`, TSDoc `StageArt.ts`
- Teil D (CHANGELOG): behoben — zwei Zeilen unter `[Unreleased]` → `Changed`
- klein: Kommentar im `catch` von `artOptions.ts` verallgemeinert (»every refusal of the options«, ein zu langes `only` ist `RangeError`) · Umbruch der Zeile in Proposal §5.4 länger als Nachbarn · Commit-Message liest sich, als werde jedes `align`/Feature abgelehnt
- Nebenbefund-Urteil: `null` per `??` in `resolveOptions()` vorbestehend → Audit, weil die Entscheidung zur Drain-Runde 2 alles Spätere ins Audit schickt; `stagePoint()` ohne `finally` ist Folge von Paket 17 (der Aufruf entstand dort) und steht als `Folgen:` im Plan

## Findings im Volltext

**Nebenbefund · low · `packages/twopoint5d/src/picking/PickRegistry.ts:693–701`, `:750`** (aus
Paket 17) — der Cache von `project()` (`StageEntry.cache.camera`) hält die zuletzt projizierte
Kamera, bis `project()` neu rechnet; eine Kamera, die die Stage per Setter abgegeben hat, bleibt so
erreichbar, solange die Stage registriert ist (gleiche Ursache wie die Raycaster-Kamera aus Paket
17, anderer Halter).
Weg: siehe Teil A — der Schlüssel nennt die Kamera über eine `WeakRef`, eine neue nur bei einem
Kamerawechsel.

**Nebenbefund · low · `packages/twopoint5d/src/text/layoutText.ts:104`, `:110`, `:114`** (aus
Paket 17) — `resolveOptions()` wirft für ein unbekanntes `align` und einen ungültigen `fallback`
`Error`, wo AGENTS.md »Invalid input is refused« `TypeError`/`RangeError` verlangt.
Berichtigung zur Begründung: `AGENTS.md:206–221` verlangt nur, dass eine ungültige Eingabe wirft,
und nennt keine Klasse. Die Klasse folgt der Linie der Library — `TypeError` für Art und Auswahl,
`RangeError` für Zahlen (CHANGELOG `[Unreleased]` `:31`, `:44`, `:45` und die Zahlenhelfer in
`src/utils/`) — und der Funktion selbst, deren übrige Ablehnungen `RangeError`/`TypeError` sind.
Weg: siehe Teil B.

**Nebenbefund · low · `packages/twopoint5d/src/stage-art/artOptions.ts:270`** (aus Paket 17) —
`checkStageArt()` wirft für `features holds …, which the art brings itself` `Error` statt
`TypeError` (dieselbe Regel).
Weg: siehe Teil C.

**Nebenbefund · low · `packages/twopoint5d/src/stage-art/artOptions.ts:275–280`, `StageArt.ts:250–261`**
(in Zug 0 aufgenommen) — der `catch` um `stageArtKind()` wirft die Ablehnung von `defineSprite()`
in deren Klasse weiter (`new (error.constructor)(…)`), für eine zweite Platzierung ein `Error`;
die TSDoc von `new StageArt()` sagt für »`features` that is no list or holds a feature
`defineSprite()` refuses« `TypeError` oder `RangeError` zu. Gleiche Ursache wie `:270`: die
Ablehnung von `features` hält die Klasse nicht, die der Konstruktor für jede Ablehnung zusagt;
zwei Klassen für die eine Ablehnung »takes a slot the art fills« (Guide `docs/stage-art.md:1048`)
wären eine neue Ungleichheit.
Weg: siehe Teil C, Schritte 3 und 4.
