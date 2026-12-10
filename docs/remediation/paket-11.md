# Paket 11 — Nachtrag zu 1c: Bench-Vergleich und Gate-Hinweise

Gehört zu `./remediation-plan.md`. Dort stehen Marke, Hash und der Stand des
Laufs, hier die Einzelheiten dieses Pakets. Bei Widerspruch gilt der Plan.

- Findings: — (Folgen aus Paket 1c, Symptome derselben Ursache: Paket 1c hat
  Ausgabe und Doku seiner eigenen Werkzeuge ungenau hinterlassen)
- Folge von: Paket 1c
- Ziel: Die Ausgabe des Bench-Vergleichs lässt jeden Benchmark-Namen eindeutig
  lesen, `docs/architecture.md` §3 ordnet den Fork-Ausschluss dem `jq`-Filter in
  `bench.yml` zu, und `CLAUDE.md` nennt `pnpm run ci` so, dass es niemand mit dem
  `pre-commit`-Hook verwechselt.
- Modell: mittlere Stufe
- Effort: low
- Dateien: `scripts/ci/compareBenchResults.mjs`,
  `scripts/ci/compareBenchResults/compareBenchResults.test.mjs`,
  `docs/architecture.md` (§3, Bench-Absatz), `CLAUDE.md`
- Vorgehen:
  1. **Regressionstest zuerst, rot sehen.** In
     `scripts/ci/compareBenchResults/compareBenchResults.test.mjs` den Fall
     `it('names the benchmarks only one of the reports has', …)` (Z. 96–101)
     ersetzen durch genau diesen Fall, an derselben Stelle:

     ```js
     it('lists the benchmarks only one of the reports has one to a line, a comma in a name included', () => {
       const {status, stdout, stderr} = compare(
         {move: 1, 'six pools, one descriptor': 1},
         {move: 1, 'six pools, six descriptors': 1, 'setPosition(x, y, z)': 1},
       );
       assert.equal(status, 0, stderr);
       assert.equal(
         stdout,
         [
           '### Benchmarks against the previous archive',
           '',
           'No benchmark takes more than 30 % longer (median); 1 compared.',
           '',
           '| Benchmark | Median before | Median now | Change |',
           '| --- | ---: | ---: | ---: |',
           `| ${key('move')} | 1.00 ms | 1.00 ms | +0.0 % |`,
           '',
           'Only in this run:',
           '',
           `- ${key('six pools, six descriptors')}`,
           `- ${key('setPosition(x, y, z)')}`,
           '',
           'Only in the previous archive:',
           '',
           `- ${key('six pools, one descriptor')}`,
           '',
         ].join('\n'),
       );
     });
     ```

     Die Namen stammen aus `packages/twopoint5d/src/vertex-objects/hot-path.bench.ts:108`,
     `:112`, `:147`. Die Reihenfolge der Listen ist die Einfügereihenfolge der
     Reports (`Object.entries` des Test-Objekts), das Skript sortiert sie nicht.
     Dann `node --test scripts/ci/compareBenchResults/compareBenchResults.test.mjs`
     laufen lassen: der neue Fall muss **rot** sein (die Ausgabe hat noch
     `Only in this run: <a>, <b>` auf einer Zeile). Kommando und Fehlermeldung
     des roten Laufs gehören in den Report.
  2. **Fix in `scripts/ci/compareBenchResults.mjs:121`.** Die Zeile

     ```js
       if (keys.length > 0) lines.push('', `${label}: ${keys.join(', ')}`);
     ```

     wird zu

     ```js
       // a Markdown list, one name to a line: a benchmark's name may hold a comma itself
       if (keys.length > 0) lines.push('', `${label}:`, '', ...keys.map((key) => `- ${key}`));
     ```

     Der Kommentar in Z. 116 (`// a renamed benchmark would otherwise drop out …`)
     bleibt stehen, der neue Kommentar steht direkt über der `if`-Zeile im
     Schleifenrumpf. Sonst ändert sich am Skript nichts — kein Escaping der
     Namen (die Tabellenzellen escapen nur `|`, das in einem Listenpunkt nichts
     bedeutet), keine Sortierung, Exit-Codes unverändert. Danach den Test aus
     Schritt 1 grün sehen; die übrigen acht Fälle der Datei bleiben unverändert
     grün.
  3. **`docs/architecture.md` §3, Bench-Absatz.** Die Zeilen 272–277, von
     `gate. Each run compares its medians …` bis zum Absatzende
     `… the allocation specs hold in the gate.`, werden ersetzt durch genau
     diesen Text (Zeile 271 `for 3. The timings are not held …` bleibt, ebenso
     die Leerzeile und der Browser-Absatz danach):

     ```text
     gate. Each run picks, through `gh api` and a `jq` filter in `bench.yml`, the newest kept
     `bench-<commit sha>` of the default branch other than its own commit, leaving out the
     artifacts of runs from forks; `scripts/ci/compareBenchResults.mjs` then compares the
     medians of the two reports and puts the table into the job summary, and below it, one to
     a line, the benchmarks that only one of the two reports has. A benchmark that takes more
     than 30 % longer raises a warning and leaves the job green, while a report that cannot be
     read turns it red. For the earlier archive the job `bench` reads `actions` beside
     `contents`. What can be counted — the heap bytes of a hot-path call — the allocation
     specs hold in the gate.
     ```

     Keine Zeile über 90 Zeichen (Prüfung:
     `awk 'NR>=265 && NR<=282 && length($0) > 90' docs/architecture.md` gibt nichts aus).
     Sachgrundlage: `.github/workflows/bench.yml:100–119` (Schritt »Fetch the last
     archive«, `gh api … | jq` mit `.workflow_run.head_repository_id ==
     .workflow_run.repository_id`) wählt das Archiv und schließt Forks aus,
     `:121–135` ruft das Skript nur mit den beiden Dateien auf.
  4. **`CLAUDE.md:10`.** Die Zeile

     ```markdown
     - `pnpm run ci` is the pre-commit gate.
     ```

     wird zu genau diesen zwei Zeilen:

     ```markdown
     - `pnpm run ci` is the gate every commit has to pass, run by hand before committing; the
       `pre-commit` hook checks only lint and format of the staged files.
     ```

     Sachgrundlage: `.githooks/pre-commit:2–3,10` (`biome check --staged`, »The
     full gate stays `pnpm run ci`, run by hand«), wortgleich mit `AGENTS.md:136–139`
     und `README.md:224–235`. Der Rest von `CLAUDE.md` bleibt unverändert.
  5. Kein CHANGELOG-Eintrag: `packages/twopoint5d/CHANGELOG.md` führt die Library,
     dieses Paket ändert nur ein Repo-Skript und Repo-Doku. `AGENTS.md:72–77`
     (`pnpm bench`) beschreibt die Ausgabe nicht im Einzelnen und bleibt.
- Verify: `pnpm run ci`
- Commit: `fix(scripts): list a benchmark only one bench report has on a line of its own, and tell the gate from the pre-commit hook`
- Verlauf:
  - 2026-12-10 Zug 0: Detailplan steht · `docs/architecture.md:272–273` nach
    `:272–274` verschoben (1d/1e haben §2 und §6 umgeschrieben), Inhalt
    unverändert, Z. 274 jetzt 134 Zeichen · `CLAUDE.md:10` unverändert ·
    `scripts/ci/compareBenchResults.mjs:121` unverändert, Test Z. 96–101 hält das
    Komma-Format fest · Folge aus 1e (22 Stellen `| undefined` mit Reset) →
    gegenstandslos, kein Paket · »Offene Befunde«: kein Eintrag mit derselben
    Ursache, nichts übernommen · Restplan unverändert
  - 2026-12-10 Zug 1: Implementierer beauftragt (sonnet, effort low), Report nach `paket-11.impl-0.json`
  - 2026-12-10 Zug 2: FERTIG · `scripts/ci/compareBenchResults.mjs`, `…/compareBenchResults.test.mjs`, `docs/architecture.md`, `CLAUDE.md` · roter Lauf belegt · Arbeitsbaum schmutzig · Verify `pnpm run ci` exit=0 (`paket-11.verify.log`)
  - 2026-12-10 Zug 3: Reviewer (sonnet, low): alle drei Fundstellen behoben, kein kritischer/wichtiger Befund · Diff `paket-11.diff`
  - 2026-12-10 Zug 4: keine Runde
  - 2026-12-10 Zug 5: Commit c7e76b28 (Body ergänzt um die Zuordnung des Fork-Ausschlusses, kleiner Befund des Reviewers)

## Reviewer-Urteil

- `scripts/ci/compareBenchResults.mjs:121–122` — behoben, Test `compareBenchResults.test.mjs:96–126`
- `docs/architecture.md:272–280` — behoben, keine Zeile über 90 Zeichen
- `CLAUDE.md:10–11` — behoben
- klein: Commit-Message nannte die architecture.md-Korrektur nicht → im Body ergänzt
- Nebenbefund (Implementierer): `CLAUDE.md:4` »short« bei ~390 Zeilen `AGENTS.md`, vorbestehend → Queue, → Scope

## Abgleich je Fundstelle

**`docs/architecture.md:272–274`** (Plan: `:272–273`) — verschoben, Inhalt
unverändert. Z. 273–274: »leaving out the artifacts of runs from forks
(scripts/ci/compareBenchResults.mjs), and puts the table into the job summary.
A benchmark that takes more than 30 % longer raises a« — die Klammer steht hinter
dem Fork-Ausschluss, als filtere das Skript die Forks; Z. 274 ist mit 134 Zeichen
nicht umbrochen. Das Skript bekommt zwei Dateien und filtert nichts
(`compareBenchResults.mjs:75–80`); das Archiv wählt der `jq`-Filter in
`.github/workflows/bench.yml:110–113`. Entstanden in Paket 1c (an der Basis
`5ae68bb9` steht `compareBench` nirgends in `docs/architecture.md`).

**`CLAUDE.md:10`** — unverändert: »- `pnpm run ci` is the pre-commit gate.«
Seit Paket 1c gibt es `.githooks/pre-commit`, der nur `biome check --staged` fährt
(`.githooks/pre-commit:10`); AGENTS.md:136–139 und README.md:224–235 trennen Gate
und Hook bereits sauber, nur `CLAUDE.md` nicht.

**`scripts/ci/compareBenchResults.mjs:121`** — unverändert (Wortlaut in Schritt 2
oben), gegengeprüft am 2026-12-10 mit den Testdaten aus Schritt 1: die Ausgabe
endet heute mit »Only in this run: src/… › six pools, six descriptors, src/… ›
setPosition(x, y, z)«; Kopf, Tabelle und Leerzeilen entsprechen dem erwarteten
Text aus Schritt 1 schon jetzt, rot wird der Fall nur an den Listen. Namen mit
Kommas gibt es real: `packages/twopoint5d/src/vertex-objects/hot-path.bench.ts:108`
(`six pools, one descriptor`), `:112`, `:119`, `:126`, `:139`, `:147`,
`src/sprites/FeatureSprites/sorting.bench.ts:102`. Der Pfad-Präfix jedes Schlüssels
(`src/… › group › name`) macht die Grenze nur für den lesbar, der das Format kennt.

## Triage der offenen Folgen und Befunde

**Folge unter Paket 1e** (Fixtures mit `| undefined` und Reset im `afterEach` in
`display-adaptive-resolution.test.js`, `display-adopt-renderer.test.js`,
`display-constructor.test.js`, `display-dispose.test.js`,
`display-drawing-on-demand.test.js`, `display-fullscreen.test.js`,
`display-lifecycle.test.js`, `display-resize.test.js`,
`display-stylesheets.test.js`, `hello-twopoint5d-canvas.test.js`,
`renderer-backend.test.js`) — **gegenstandslos**. Die Regel gilt an allen drei
Stellen, an denen sie steht, ausdrücklich nur einer Fixture-Variable, »that a
`beforeEach` assigns«: `AGENTS.md:307–310`, `docs/architecture.md:634–638`,
`packages/twopoint5d-testing/tsconfig.json:3`. Keine der 22 genannten Variablen
(`display`, `host`, `iframe`, `frames`, `previous`) weist ein `beforeEach` zu: 9 der
11 Dateien haben gar keins; in `display-adopt-renderer.test.js:12` und
`display-fullscreen.test.js:88` weist das `beforeEach` `renderer` bzw. `elements` zu,
beide ohne `undefined` deklariert und ohne Reset — regelkonform. Eine Variable, die
erst der Test zuweist, ist im `afterEach` nach einem Test, der keine Display
angelegt hat oder vorher geworfen hat, tatsächlich `undefined`; `| undefined` und
`disposeDisplay()` (`test/helpers/fixtures.js:127–128`, nimmt `undefined`) sind dort
richtig, der Reset verhindert, dass der nächste `afterEach` die Display des
Vortests noch einmal anfasst. Kein Nachtragspaket.

**»Offene Befunde«** — kein Eintrag teilt die Ursache dieses Pakets (Paket 1c hat
Ausgabe und Doku seiner eigenen Werkzeuge ungenau hinterlassen). Geprüft, weil sie
in denselben Abschnitten von `docs/architecture.md` stehen:
- §3 Browser-Absatz »Now an init script of each launcher …« und `:221` »the sprite
  module was rebuilt …« — vorbestehend (`git show 5ae68bb9:docs/architecture.md`,
  Z. 267 und Z. 207), bleiben in der Queue.
- §6 »more specs« und Zählung der Kindprozess-Specs — vorbestehend:
  `scripts/briefingEval/countHandRolled.test.mjs` lag schon an der Basis vor, und
  die Basis zählte »Six specs« ohne sie (Z. 660); 1c hat die Zählung um seine zwei
  Specs auf »Eight« fortgeschrieben, die Lücke aber nicht verursacht. Bleibt in der
  Queue.

## Restplan

Unverändert. Paket 11 hängt von nichts ab und berührt keine Datei eines offenen
Pakets bis auf `docs/architecture.md`, das erst Paket 10 umbaut (§3 Bench-Absatz
liegt außerhalb dessen Bereichs: `particles/`, `picking/`, three-Range). Paket 2
ändert Skripte unter `scripts/`, aber nicht `compareBenchResults.mjs` (folgt dem
Exit-Code-Vertrag 0/1/2 schon, Schnittstellen-Zeile von 1c). Die Folge aus 1e
erzeugt kein Paket.

## Findings im Volltext

Keine Audit-Findings. Die drei Fundstellen sind Folgen aus Paket 1c, im Plan
unter Paket 1c (`Folgen:`) und Paket 11 (`Fundstellen:`) beschrieben und oben
gegen den Code abgeglichen.
