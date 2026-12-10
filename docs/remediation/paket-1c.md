# Paket 1c — Harness-Werkzeuge: Coverage-Schwellen, Pre-Commit-Hook, postinstall, Bench-Vergleich, browserübergreifende Leak-Probe

Gehört zu `./remediation-plan.md`. Dort stehen Marke, Hash und der Stand des
Laufs, hier die Einzelheiten dieses Pakets. Bei Widerspruch gilt der Plan.

- Findings: TEST-001 (low), DX-002 (low), DX-003 (low), TEST-003 (low), TEST-005 (info)
- Ziel: Coverage-Schwellen auch für `stage-art`, `particles` und `picking` samt einem Spec, der jedes Modul unter `src/` gegen die Schwellen-Liste hält; ein leichter Pre-Commit-Hook nach der Entscheidung zu DX-002; kein `postinstall` im Lookbook; der nächtliche Bench-Lauf vergleicht mit dem letzten Archiv und warnt in der Job-Summary; ein Geometrie-Leck fällt auch unter Firefox und WebKit auf.
- Modell: mittlere Stufe
- Effort: medium
- Dateien:
  - geändert: `packages/twopoint5d/vite.config.ts`, `package.json` (Root), `apps/lookbook/package.json`, `.github/workflows/bench.yml`, `packages/twopoint5d-testing/test/vertex-objects-heap.test.js`, `packages/twopoint5d-testing/test/sprites-picking.test.js` (nur der Kommentar Z. 319), `packages/twopoint5d-testing/web-test-runner.config.js` (nur `EXPECTED_SKIPS`), `AGENTS.md`, `docs/architecture.md` (§2, §3, §6)
  - neu: `scripts/coverage/libraryCoverageThresholds.test.mjs`, `scripts/ci/installGitHooks.mjs`, `scripts/ci/installGitHooks/installGitHooks.test.mjs`, `scripts/ci/compareBenchResults.mjs`, `scripts/ci/compareBenchResults/compareBenchResults.test.mjs`, `.githooks/pre-commit`, `.githooks/post-checkout`, `.githooks/post-commit`, `.githooks/post-merge`, `.githooks/pre-push` (alle fünf Hooks ausführbar, Modus 755)
- Kein CHANGELOG-Eintrag: keine der Änderungen erreicht das veröffentlichte Paket (`packages/twopoint5d/CHANGELOG.md` beschreibt die Library; Katalog, Guides und Skill sind nicht betroffen).

## Vorgehen

Fünf voneinander unabhängige Teile. Für alle gilt: Code, Kommentare und Doku auf
Englisch, im Ton der Nachbarzeilen; keine Finding-IDs; kein Satz über den Vorzustand
(»früher«, »jetzt nicht mehr«, »removed«) in Code, Kommentaren oder Doku — nur in der
Commit-Message. Neue Skripte unter `scripts/` stehen unter `noImplicitAny` der strikten
Root-Config (`pnpm exec tsc -p scripts/tsconfig.json`): jeder Parameter und jede nicht
ableitbare Variable trägt einen JSDoc-Typ, ohne `any` und ohne `@ts-*`. Sie importieren
nur Node-Built-ins (`node:`). Vorbild für Kopfkommentar, `Exit:`-Zeile und Meldungen ist
`scripts/ci/runExclusive.mjs:1–42`; Vorbild für einen Spec, der ein Skript als
Kindprozess startet, ist `scripts/ci/runExclusive/runExclusive.test.mjs`.

### 1. Coverage-Schwellen für jedes Modul (TEST-001)

1. **Zuerst den Spec, rot sehen.** Neue Datei
   `scripts/coverage/libraryCoverageThresholds.test.mjs` (`node:test`, `node:assert/strict`):
   - Kopfkommentar: Der Coverage-Lauf hält jedes Modul der Library an eigene Schwellen
     (`packages/twopoint5d/vite.config.ts`), damit ein Modul, das Tests verliert, sich nicht
     hinter den anderen im globalen Prozentwert versteckt; die Liste wird von Hand gepflegt,
     und dieser Spec hält sie an die Verzeichnisse unter `packages/twopoint5d/src/`.
   - Lädt die Config per `await import(pathToFileURL(path.join(libraryRoot, 'vite.config.ts')).href)`
     mit `libraryRoot = path.resolve(import.meta.dirname, '../../packages/twopoint5d')`.
     Node ≥ 24.16 entfernt die Typen der `.ts`-Datei selbst (geprüft 2026-12-10 mit Node
     24.21.0: der Import liefert `default.test.coverage.thresholds` und `.exclude` ohne
     Warnung); ein Kommentarsatz sagt das. Das Ergebnis bekommt einen JSDoc-Typ an der
     Deklaration, etwa
     `/** @type {{test: {coverage: {thresholds: Record<string, unknown>, exclude: string[]}}}} */`.
   - Module = die Verzeichnisse direkt unter `packages/twopoint5d/src/`
     (`fs.readdirSync(…, {withFileTypes: true})`, nur `isDirectory()`); heute `controls`,
     `display`, `map2d`, `particles`, `picking`, `sprites`, `stage`, `stage-art`, `testing`,
     `text`, `texture`, `utils`, `vertex-objects`.
   - `it` 1: jedes Modul `<m>` hat den Schlüssel `src/<m>/**` in `thresholds` **oder** steht
     als `src/<m>/**` in `coverage.exclude` (heute nur `testing`; exakter String-Vergleich).
     Die Fehlermeldung nennt die fehlenden Module und sagt, was zu tun ist: eine Schwelle auf
     dem gemessenen Niveau, abgerundet, minus zwei, wie der Kommentar über der Liste es
     beschreibt — oder das Verzeichnis aus der Messung nehmen.
   - `it` 2: jeder Schlüssel der Form `src/<name>/**` in `thresholds` nennt ein vorhandenes
     Verzeichnis unter `src/` (die vier globalen Schlüssel `statements`, `branches`,
     `functions`, `lines` und Schlüssel anderer Form bleiben außen vor). Meldung nennt die
     verwaisten Schlüssel.
   - Lauf vor Schritt 2: `node --test scripts/coverage/libraryCoverageThresholds.test.mjs`
     muss rot sein und genau `particles`, `picking`, `stage-art` nennen. Ausgabe in den Report.
2. `packages/twopoint5d/vite.config.ts`, `thresholds` (Z. 69–83): drei Einträge,
   alphabetisch einsortiert, die Werte sind gemessen am 2026-12-10 (Vitest 5.1.0, Projekt
   `specs` mit Coverage, 209 Dateien grün; abgerundet minus zwei):
   - nach `'src/map2d/**'`:
     `'src/particles/**': {statements: 95, branches: 88, functions: 98, lines: 96},`
     (gemessen 97,78 / 90,55 / 100 / 98,91)
   - danach:
     `'src/picking/**': {statements: 90, branches: 85, functions: 96, lines: 93},`
     (gemessen 92,45 / 87,22 / 98,18 / 95,95)
   - nach `'src/stage/**'`:
     `'src/stage-art/**': {statements: 93, branches: 90, functions: 96, lines: 94},`
     (gemessen 95,50 / 92,06 / 98,62 / 96,51)
   - Den Kommentar über der Liste (Z. 64–68) um einen Satz ergänzen: jedes Verzeichnis unter
     `src/` hat hier einen Eintrag oder steht in `exclude`, und
     `scripts/coverage/libraryCoverageThresholds.test.mjs` hält die Liste daran.
   - Die übrigen Schwellen bleiben, wie sie sind.
3. Danach den Spec grün sehen und `pnpm nx run twopoint5d:coverage --skip-nx-cache`
   laufen lassen (muss grün sein).

### 2. Pre-Commit-Hook über `core.hooksPath` (DX-002)

Festgelegt in »Entscheidungen« des Plans: kleines Skript über `core.hooksPath`,
eingerichtet per `prepare`, ohne neue Dependency, nur `biome check` auf den gestagten
Dateien, das volle Gate bleibt manuell.

1. **`.githooks/pre-commit`** (neu, Modus 755), genau dieser Inhalt:

   ```sh
   #!/bin/sh
   # The lint and format check of `pnpm lint`, on the staged files only: cheap enough for every
   # commit. The full gate stays `pnpm run ci`, run by hand. Biome reads the files from the
   # working tree, so a file staged in part is checked as it stands on disk.
   biome=node_modules/.bin/biome
   if [ ! -x "$biome" ]; then
     echo "pre-commit: $biome is missing; run pnpm install, or commit with --no-verify" >&2
     exit 1
   fi
   exec "$biome" check --staged --no-errors-on-unmatched --error-on-warnings
   ```

   Git startet Hooks im Wurzelverzeichnis des Arbeitsbaums, daher der relative Pfad.
   Geprüft 2026-12-10: `biome check --staged --no-errors-on-unmatched --error-on-warnings`
   (Biome 2.6.8) endet bei leerem Index mit exit 0; ohne `--no-errors-on-unmatched` bräche
   ein Commit ab, der nur Dateien außerhalb von Biomes `files.includes` staged.
2. **Die vier LFS-Hooks** `.githooks/post-checkout`, `post-commit`, `post-merge`,
   `pre-push` (neu, Modus 755): Byte für Byte Kopien von `.git/hooks/<name>` dieses
   Checkouts (`cp .git/hooks/<name> .githooks/<name>`), so wie `git lfs install`
   (git-lfs 3.8.1) sie schreibt. Grund: `.gitattributes` leitet `*.xcf` über LFS, und ein
   gesetztes `core.hooksPath` schaltet `.git/hooks` ab — ohne diese Kopien lädt `pre-push`
   keine LFS-Objekte mehr hoch. Nicht verändern, nicht kommentieren.
3. **`scripts/ci/installGitHooks.mjs`** (neu):
   - Kopfkommentar: zeigt Git auf `.githooks/`; dort der `pre-commit` mit `biome check` und
     die vier LFS-Hooks, die ein `core.hooksPath` sonst abschaltet; läuft als `prepare` des
     Roots bei jedem `pnpm install`; Aufruf `node scripts/ci/installGitHooks.mjs`; die
     `Exit:`-Zeile: immer 0, weil ein Hook eine Bequemlichkeit ist und kein Install daran
     scheitern darf — was schiefging, steht auf stderr.
   - Arbeitet im aktuellen Verzeichnis (`process.cwd()`), nicht relativ zur eigenen Lage:
     pnpm startet `prepare` im Root, und der Spec startet das Skript in Wegwerf-Repos.
   - Ablauf, alles über `execFileSync('git', […], {encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe']})`:
     1. `git rev-parse --is-inside-work-tree` wirft (kein Git installiert, oder kein Repo,
        etwa ein Install aus einem Archiv) oder antwortet nicht `true` → eine Zeile auf
        stdout `installGitHooks: not inside a Git work tree, no hooks to set up`, exit 0.
     2. `git config --local --get core.hooksPath`: Exit-Status 1 heißt »nicht gesetzt«
        (der Fehler von `execFileSync` trägt `status === 1`).
     3. Nicht gesetzt → `git config --local core.hooksPath .githooks`, eine Zeile auf stdout
        `installGitHooks: core.hooksPath set to .githooks`.
     4. Schon `.githooks` → nichts schreiben, nichts ausgeben.
     5. Anderer Wert → nicht überschreiben; eine Zeile auf stderr, die den Wert über
        `JSON.stringify` zitiert und sagt, dass die Hooks unter `.githooks/` damit aus
        bleiben (sinngemäß:
        `installGitHooks: core.hooksPath is "<wert>", so the hooks under .githooks stay off; run git config core.hooksPath .githooks to use them`).
     6. Wirft einer der `git config`-Aufrufe aus 2. oder 3. anders als mit Status 1 → eine
        Zeile auf stderr mit der Meldung des Fehlers, exit 0.
   - Nur der lokale Wert zählt (`--local`); ein globales `core.hooksPath` des Entwicklers
     liest das Skript nicht.
4. **Root-`package.json`**, `scripts`: `"prepare": "node scripts/ci/installGitHooks.mjs"`
   einfügen (Position: direkt vor `"lint"`, Z. 26). Geprüft 2026-12-10: pnpm 10.27.0 führt
   das `prepare` des Root-Projekts bei `pnpm install` aus, auch mit
   `--frozen-lockfile --filter <root>` — also auch in `ci.yml:84`, `deploy.yml:100` und
   `bench.yml:76`; dort ist es harmlos (ein lokaler Config-Eintrag im Runner-Checkout).
5. **Nicht** im echten Checkout ausführen: weder `node scripts/ci/installGitHooks.mjs` noch
   `pnpm install` im Repo, kein `git config core.hooksPath` hier. Grund: wird das Paket
   geparkt, verschwindet `.githooks/` per Stash aus dem Arbeitsbaum, während
   `core.hooksPath` darauf zeigt — dann liefen auch die LFS-Hooks nicht mehr. Der Nutzer
   bekommt den Hook mit seinem nächsten `pnpm install` nach dem Commit.
6. **`scripts/ci/installGitHooks/installGitHooks.test.mjs`** (neu), startet das Skript per
   `spawnSync(process.execPath, [script], {cwd, env, encoding: 'utf8'})` in Wegwerf-Repos
   unter `fs.mkdtempSync(path.join(os.tmpdir(), …))`, je Test aufgeräumt:
   - Kind-Umgebung: `process.env` ohne `GIT_DIR`, `GIT_WORK_TREE`, `GIT_INDEX_FILE`, dazu
     `GIT_CEILING_DIRECTORIES` = das Elternverzeichnis des Wegwerf-Verzeichnisses, damit Git
     kein umgebendes Repo findet. Repos per `git init -q`.
   - Fälle: (a) frisches Repo → exit 0, `git config --local --get core.hooksPath` liefert
     `.githooks`, stdout nennt es; (b) schon `.githooks` → exit 0, Wert unverändert, stdout
     und stderr leer; (c) lokal `custom-hooks` gesetzt → exit 0, Wert bleibt
     `custom-hooks`, stderr enthält `"custom-hooks"`; (d) Verzeichnis ohne Repo → exit 0,
     stdout sagt »not inside a Git work tree«, kein `.git` angelegt.
   - Dazu ein Test über die Hook-Dateien des Repos (`<repoRoot>/.githooks/`): `pre-commit`
     und die vier LFS-Hooks existieren und sind ausführbar (`fs.statSync(f).mode & 0o111`
     ungleich 0); `pre-commit` enthält `biome check --staged`; jeder LFS-Hook `<name>`
     enthält die Zeile `git lfs <name> "$@"`. Die Meldung sagt, warum: ohne sie lädt ein
     Push über `core.hooksPath` keine LFS-Objekte hoch.

### 3. `postinstall` im Lookbook streichen (DX-003)

1. `apps/lookbook/package.json:11`: die Zeile
   `"postinstall": "pnpm exec astro telemetry disable",` löschen. Sonst nichts:
   `apps/lookbook/astro.config.mjs:8` setzt `process.env.ASTRO_TELEMETRY_DISABLED = '1'` für
   jeden Astro-Lauf, der die Config lädt, und bleibt unverändert.
2. Geprüft 2026-12-10: keine Datei im Repo außer `apps/lookbook/package.json` erwähnt
   `postinstall` oder `telemetry` (`pnpm-lock.yaml` führt nur das Paket
   `@astrojs/telemetry`) — keine Doku nachzuziehen.

### 4. Bench-Vergleich mit dem letzten Archiv (TEST-003)

Format geprüft 2026-12-10 mit Vitest 5.1.0 (`vitest bench --run --reporter=json`):
`testResults[].name` ist der **absolute** Pfad der Bench-Datei,
`testResults[].assertionResults[].benchmarks[].name` die Gruppe,
`….benchmarks[].tasks[].name` der Benchmark, `….tasks[].latency.p50` der Median in ms
(zwischen 0,0002 und 3 ms). 24 Benchmarks in 4 Dateien
(`src/sprites/hot-path.bench.ts`, `src/vertex-objects/hot-path.bench.ts`,
`src/map2d/TileSprites/hot-path.bench.ts`, `src/sprites/FeatureSprites/sorting.bench.ts`).

1. **`scripts/ci/compareBenchResults.mjs`** (neu):
   - Aufruf `node scripts/ci/compareBenchResults.mjs <previous results.json> <current results.json>`.
   - Kopfkommentar: vergleicht die Mediane zweier JSON-Reports von `vitest bench` und
     schreibt eine Markdown-Tabelle auf stdout, die `bench.yml` in die Job-Summary hängt; ein
     Benchmark, dessen Median um mehr als 30 % gewachsen ist, gilt als langsamer — eine
     Warnung, kein Gate, weil ein einzelner Vergleich auf einem geteilten Runner Rauschen
     sein kann. `Exit:` 0, wenn keiner langsamer ist; 1, wenn mindestens einer; 2 bei
     falscher Argumentzahl, einer unlesbaren Datei, kaputtem JSON oder einem Report ohne
     verwertbaren Benchmark — jeweils eine Zeile auf stderr (Exit-Code-Vertrag, den Paket 2
     für alle Skripte festschreibt).
   - Schwelle als Konstante `SLOWER_BY = 0.3` mit Kommentar; »langsamer« heißt
     `current / previous - 1 > SLOWER_BY` (genau +30 % ist noch kein Befund).
   - Schlüssel eines Benchmarks: `<datei> › <gruppe> › <name>`, wobei `<datei>` der Pfad ab
     dem letzten `/src/` ist (`src/sprites/hot-path.bench.ts`) — Kommentar: der absolute
     Pfad unterscheidet sich zwischen Rechnern und Runnern.
   - Ein Report gilt als unlesbar (exit 2), wenn er keinen einzigen Benchmark enthält oder
     ein Task keinen endlichen, positiven `latency.p50` hat; die Meldung nennt die Datei und
     bei einem Task dessen Schlüssel. Fehlt der Benchmark-Teil ganz, sagt die Meldung, dass
     das Format des JSON-Reports von `vitest bench` sich geändert haben könnte.
   - Ausgabe auf stdout, in dieser Reihenfolge:
     1. `### Benchmarks against the previous archive`
     2. eine Zeile: `<n> of <m> benchmarks take more than 30 % longer (median).` bzw.
        `No benchmark takes more than 30 % longer (median); <m> compared.`
     3. Tabelle `| Benchmark | Median before | Median now | Change |` mit Ausrichtung
        `| --- | ---: | ---: | ---: |`; eine Zeile je Benchmark, der in beiden Reports
        steht, absteigend nach Änderung sortiert; Zeiten als `<wert.toPrecision(3)> ms`,
        Änderung mit Vorzeichen und einer Nachkommastelle (`+35.7 %`, `-4.2 %`), bei einem
        langsameren fett (`**+35.7 %**`); ein `|` im Namen wird als `\|` geschrieben.
     4. falls vorhanden, je eine Zeile `Only in this run: <schlüssel>, …` und
        `Only in the previous archive: <schlüssel>, …` — ein umbenannter Benchmark fällt
        sonst still aus dem Vergleich.
2. **`scripts/ci/compareBenchResults/compareBenchResults.test.mjs`** (neu), startet das
   Skript als Kindprozess gegen Wegwerf-Reports (kleine Objekte in der Form oben, absolute
   Pfade unterschiedlicher Präfixe für denselben `src/…`-Pfad, damit der Schlüssel geprüft
   ist). Fälle: (a) nichts langsamer → exit 0, Tabelle nennt jeden Benchmark; (b) einer
   +31 % → exit 1, seine Zeile fett, die Kopfzeile sagt `1 of …`; (c) genau +30 % → exit 0;
   (d) ein Benchmark nur im neuen, einer nur im alten Report → beide Zeilen »Only in …«,
   exit 0; (e) exit 2 bei fehlender Datei, bei kaputtem JSON, bei einem Report ohne
   Benchmark, bei `p50` gleich 0 und bei nur einem Argument.
3. **`.github/workflows/bench.yml`**:
   - Job `bench` bekommt eigene Rechte (Job-Rechte ersetzen die des Workflows), mit
     Kommentar, dass er die Artefakte früherer Läufe für den Vergleich liest:
     ```yaml
     permissions:
       contents: read
       actions: read
     ```
   - **Nach** dem Schritt `Archive benchmark results` (Z. 84–92) zwei Schritte, damit ein
     scheiternder Vergleich nie das Archiv kostet:

     ```yaml
       - name: Fetch the last archive of the default branch
         # the newest kept bench-<sha> of the default branch other than this commit; none on a
         # first run or after 90 days without a measurement, which the next step reports
         env:
           GH_TOKEN: ${{ github.token }}
           DEFAULT_BRANCH: ${{ github.event.repository.default_branch }}
         timeout-minutes: 2
         run: |
           set -o pipefail
           latest=$(gh api --paginate "repos/$GITHUB_REPOSITORY/actions/artifacts?per_page=100" \
             | jq -r --arg own "bench-$GITHUB_SHA" --arg branch "$DEFAULT_BRANCH" \
               '.artifacts[] | select((.name | startswith("bench-")) and .name != $own and (.expired | not) and .workflow_run.head_branch == $branch) | [.created_at, (.workflow_run.id | tostring), .name] | @tsv' \
             | sort | tail -n 1)
           if [ -z "$latest" ]; then
             echo "no earlier archive of $DEFAULT_BRANCH"
             exit 0
           fi
           IFS=$'\t' read -r _ run_id name <<< "$latest"
           gh run download "$run_id" --repo "$GITHUB_REPOSITORY" --name "$name" --dir "$RUNNER_TEMP/bench-previous"

       - name: Compare with the last archive of the default branch
         # a warning, not a failure: one comparison on a shared runner can be noise. Exit 2 — a
         # report that cannot be read — fails the step
         run: |
           previous="$RUNNER_TEMP/bench-previous/results.json"
           if [ ! -f "$previous" ]; then
             echo "No earlier archive of the default branch to compare with." >> "$GITHUB_STEP_SUMMARY"
             exit 0
           fi
           status=0
           node scripts/ci/compareBenchResults.mjs "$previous" packages/twopoint5d/bench-results/results.json >> "$GITHUB_STEP_SUMMARY" || status=$?
           if [ "$status" -eq 1 ]; then
             echo "::warning title=Benchmarks::A benchmark takes more than 30 % longer than in the last archive of the default branch; the job summary lists it"
           fi
           [ "$status" -le 1 ]
     ```

     Einrückung wie die übrigen Schritte des Jobs (6 Leerzeichen vor `- name:`, `permissions:`
     auf 4 wie `needs:`); der Block oben zeigt nur die relative Struktur.
     `jq` und `gh` liegen auf `ubuntu-24.04` bereit; `jq --arg` statt Interpolation, damit ein
     Branch-Name das Programm nicht bricht. Die Standard-Shell eines `run` ist `bash -e`
     ohne `pipefail`, daher das `set -o pipefail`: ein scheiternder API-Aufruf soll den
     Schritt rot machen, nicht als »kein Archiv« durchgehen.
   - Kopfkommentar Z. 3–9 neu fassen, Inhalt: die Zeiten werden archiviert und verglichen,
     nicht an ein Limit gehalten (geteilte Runner streuen zu stark für ein Gate); jeder
     Lauf vergleicht seine Mediane mit dem letzten Archiv des Default-Branchs und warnt in
     der Job-Summary über einen Benchmark, der mehr als 30 % länger braucht — ein einzelner
     Vergleich kann Rauschen sein, eine Regression, die hält, zeigt sich in der nächsten
     Nacht wieder; der Rest (nächtlich auf main, von Hand für einen Branch, ein Commit
     einmal, die Allocation-Specs im Gate) bleibt sinngemäß stehen.
4. **Nicht committete Probe** (Ausgabe in den Report): das `jq`-Programm des
   Fetch-Schritts gegen eine handgeschriebene Datei mit zwei aneinandergehängten Seiten im
   Format der Artifacts-API laufen lassen (Artefakte `bench-aaa` von main älter,
   `bench-bbb` von main neuer, `bench-ccc` von einem anderen Branch neuer, ein abgelaufenes,
   eines mit dem eigenen Namen, eines ohne `bench-`-Präfix) — erwartet ist genau die Zeile
   von `bench-bbb`. Und die YAML-Datei parsen:
   `node --input-type=module -e "import {parse} from 'yaml'; import {readFileSync} from 'node:fs'; parse(readFileSync('.github/workflows/bench.yml', 'utf8'))"`.

### 5. Geometrie-Leck in jedem Browser (TEST-005)

1. **`packages/twopoint5d-testing/test/vertex-objects-heap.test.js`** in zwei Tests teilen,
   `describe('vertex-objects — heap', …)` und Dateiname bleiben:
   - Das `before()` mit dem `this.skip()` (Z. 54–61) fällt weg; die Prüfung wandert in den
     Heap-Test.
   - `round()` (Z. 102–116) auf `describe`-Ebene heben, unverändert; beide Tests nutzen es.
   - Test 1, läuft unter allen vier Launchern:
     `it('does not leak geometries across many create/render/dispose rounds', …)` — 20
     Runden, `geometriesBefore = display.renderer.info.memory.geometries`, 100 Runden, dann
     die Assertion aus Z. 132–134 unverändert. Keine Heap-Messung, kein `gc()`.
   - Test 2, nur wo messbar:
     `it('does not grow the heap across many create/render/dispose rounds', async function () {…})`
     — erste Anweisung `if (typeof chromePerformance.memory === 'undefined' || typeof globalThis.gc !== 'function') this.skip();`
     mit Kommentar: Firefox und WebKit haben weder `performance.memory` noch
     `globalThis.gc` und können keine einzige Probe nehmen. Danach der heutige Ablauf (20
     Runden, erste Probe, 100 Runden mit einer Probe je 20, `console.debug`, Assertion gegen
     `MAX_HEAP_GROWTH`) ohne die Geometrie-Assertion, die Test 1 trägt.
   - Kommentar Z. 35 anpassen: Firefox und WebKit haben keinen Heap-Zähler, der Heap-Test
     prüft darauf.
   - `MAX_HEAP_GROWTH` und sein Kommentar (Z. 11–33) bleiben, solange die gemessene
     Zunahme unter Chromium WebGL2 und WebGPU (die `console.debug`-Zeile) innerhalb von
     ±0,5 Punkten um 7,9 % bzw. 8,0 % liegt. Weicht sie weiter ab, weil Test 1 jetzt vorher
     in derselben Seite läuft, die neuen Werte samt Chromium-Version in den Kommentar und
     die Abweichung in den Report.
   - Laufzeit: Mocha gibt jedem Test 20 s (`web-test-runner.config.js:313`). Braucht Test 1
     unter Firefox oder WebKit mehr als 10 s, ein `this.timeout(…)` mit Begründung daneben,
     wie Z. 312 der Config es verlangt; die gemessenen Zeiten je Launcher in den Report.
2. **`packages/twopoint5d-testing/web-test-runner.config.js`**, `EXPECTED_SKIPS`: in
   `[firefoxWebGL2.name]` (Z. 201) und `[webkitWebGL2.name]` (Z. 206) den Eintrag
   `'test/vertex-objects-heap.test.js › vertex-objects — heap › does not leak geometries or heap across many create/render/dispose rounds'`
   ersetzen durch
   `'test/vertex-objects-heap.test.js › vertex-objects — heap › does not grow the heap across many create/render/dispose rounds'`.
   Die Chromium-Listen bleiben unverändert.
3. **`packages/twopoint5d-testing/test/sprites-picking.test.js:319`**: der Picking-Test
   bleibt Chromium-only — er prüft per `WeakRef`, dass keine Referenz die ersetzte Geometrie
   hält, und das sieht nur der Garbage Collector, kein Zähler. Nur den Kommentar
   `// Firefox has no gc() to call` ersetzen, sinngemäß:
   `// Firefox and WebKit have no gc() to call, and only the collector sees a geometry that stays reachable`.
   Sonst nichts an der Datei.
4. `packages/twopoint5d/docs/resource-lifecycle.md:426` (»`vertex-objects-heap.test.js` …
   measures it«) stimmt weiterhin — der Heap-Test misst es. Nicht anfassen.

### 6. Doku nachziehen

Kein Satz über den Vorzustand; Stil und Satzlänge der Nachbarzeilen.

- **`AGENTS.md`**:
  - Z. 33 `- \`pnpm install\``: ergänzen, dass das `prepare`-Script
    (`scripts/ci/installGitHooks.mjs`) Gits `core.hooksPath` auf `.githooks/` stellt, sofern
    der Checkout keinen anderen Hooks-Pfad setzt; dort führt `pre-commit` `biome check` auf
    den gestagten Dateien aus, und die vier Hooks von Git LFS liegen daneben, weil
    `core.hooksPath` die in `.git/hooks` abschaltet.
  - Z. 50–54 `pnpm test:coverage`: ergänzen, dass jedes Verzeichnis unter `src/` der Library
    eine eigene Schwelle hat oder aus der Messung genommen ist, gehalten von
    `scripts/coverage/libraryCoverageThresholds.test.mjs`.
  - Z. 66–69 `pnpm bench`: `bench.yml` archiviert die Zeiten **und** vergleicht die Mediane
    mit dem letzten Archiv des Default-Branchs; mehr als 30 % langsamer gibt eine Warnung in
    der Job-Summary; weiterhin nicht Teil von `pnpm run ci` und an kein Limit gehalten.
  - Z. 70–95 `pnpm test:scripts`: in die Liste der Kindprozess-Specs (Z. 73–75)
    `installGitHooks.mjs` und `compareBenchResults.mjs` aufnehmen; dazu »one that holds the
    coverage thresholds of the library to the directories under its `src/`« und »one that
    holds the hooks under `.githooks/`« an passender Stelle der Aufzählung.
  - Z. 126–130 `pnpm run ci`: nach »Run it before committing.« ergänzen, dass der
    Pre-Commit-Hook nur Lint und Format der gestagten Dateien prüft.
- **`docs/architecture.md`**:
  - §2, Z. 66–68 (Target `bench`): »which the nightly workflow `bench.yml` archives and
    compares with the last archive of the default branch (§3)«.
  - §3, nach dem Absatz über den Lock (Z. 115–125) ein eigener Absatz zum Pre-Commit-Hook:
    `.githooks/pre-commit` prüft die gestagten Dateien mit `biome check --staged
    --error-on-warnings`, den Teil von `lint`, der für jeden Commit billig genug ist; das
    Gate bleibt manuell; `pnpm install` setzt `core.hooksPath` über `prepare`
    (`scripts/ci/installGitHooks.mjs`), lässt einen anderen lokalen Wert stehen, und
    `.githooks/` trägt die vier LFS-Hooks, weil `.gitattributes` `*.xcf` über LFS leitet und
    `core.hooksPath` `.git/hooks` abschaltet.
  - §3, Bullet `test:scripts` (Z. 183–198): die drei neuen Specs aufnehmen (Coverage-Schwellen
    gegen die Modulverzeichnisse, das Einrichten der Hooks samt Hook-Dateien, der
    Bench-Vergleich).
  - §3, Bullet `test:coverage` (Z. 199–211): ein Satz, dass jedes Verzeichnis unter
    `packages/twopoint5d/src/` eine eigene Schwelle hat oder in `coverage.exclude` steht
    (`src/testing/`), gehalten von `scripts/coverage/libraryCoverageThresholds.test.mjs`.
  - §3, Bench-Absatz (Z. 249–257): der Vergleich — Mediane gegen das neueste behaltene
    `bench-<sha>` des Default-Branchs außer dem eigenen Commit
    (`scripts/ci/compareBenchResults.mjs`), Tabelle in die Job-Summary, mehr als 30 %
    langsamer setzt eine Warnung und lässt den Job grün; ein unlesbarer Report macht ihn
    rot; der Job `bench` liest dafür `actions` neben `contents`. Der Satz »a regression shows
    only in the series over weeks« geht in dieser Beschreibung auf.
  - §6, Z. 641–643: »seven more specs« → »eight more specs«, »The seven are:« → »The eight
    are:«, und ein Bullet für `scripts/coverage/libraryCoverageThresholds.test.mjs` (liest
    `packages/twopoint5d/vite.config.ts` per Import, Node entfernt die Typen, und hält die
    Schwellen an die Verzeichnisse unter `src/`).
  - §6, Z. 662–668: »Six specs start a script itself« → »Eight specs …«, ergänzt um
    `scripts/ci/installGitHooks.mjs` in Wegwerf-Repositories und
    `scripts/ci/compareBenchResults.mjs` gegen Wegwerf-Reports.

## Verify

Gezielt, während der Arbeit:

```bash
node --test scripts/coverage/libraryCoverageThresholds.test.mjs scripts/ci/installGitHooks/installGitHooks.test.mjs scripts/ci/compareBenchResults/compareBenchResults.test.mjs
pnpm exec tsc -p scripts/tsconfig.json
pnpm nx run twopoint5d:coverage --skip-nx-cache
pnpm build:twopoint5d && (cd packages/twopoint5d-testing && pnpm web-test-runner --files test/vertex-objects-heap.test.js)
```

Bindend für das Paket: `pnpm run ci` (Baseline grün, exit 0). Der Block `Skipped tests:` am
Ende von `test:browser` nennt unter Firefox WebGL2 und WebKit WebGL2 den neuen Namen des
Heap-Tests und nicht mehr den alten; der Geometrie-Test läuft unter allen vier Launchern.

## Commit

```
chore: per-module coverage thresholds, a pre-commit lint hook, a nightly benchmark comparison and a geometry leak check in every browser

- The coverage run holds src/particles, src/picking and src/stage-art to
  thresholds of their own, two points under the level measured, and a spec
  under scripts/ fails when a directory under src/ has neither a threshold
  nor an exclude.
- pnpm install points core.hooksPath at .githooks/, whose pre-commit hook
  runs biome check on the staged files. The four Git LFS hooks move there
  too, so a push still uploads LFS objects. The full gate stays manual.
- Biome excludes only the coverage reports where .gitignore has them, so
  the spec under scripts/coverage/ is linted and formatted.
- The lookbook drops its postinstall, which switched off Astro's telemetry
  in the developer's global config; astro.config.mjs already sets
  ASTRO_TELEMETRY_DISABLED for every run.
- The nightly benchmark job compares its medians with the last archive of
  the default branch and warns in the job summary about a benchmark more
  than 30 % slower.
- The geometry leak check of vertex-objects-heap.test.js runs in Firefox
  and WebKit as well; only the heap measurement needs Chromium's gc().
```

## Für Zug 5 vorformuliert

`Schnittstellen:` im Plan, sinngemäß: `src/particles/**`, `src/picking/**`,
`src/stage-art/**` haben eigene Coverage-Schwellen (95/88/98/96, 90/85/96/93, 93/90/96/94) —
Paket 4 und 6 halten sie; ein neues Verzeichnis unter `src/` braucht einen Eintrag, sonst
fällt `scripts/coverage/libraryCoverageThresholds.test.mjs` · Root-Script `prepare` neu
(`scripts/ci/installGitHooks.mjs`, exit immer 0 — bewusst außerhalb des Exit-Code-Vertrags,
weil ein Install nicht an einem Hook scheitern darf; Paket 2 lässt das so) ·
`scripts/ci/compareBenchResults.mjs` folgt dem Vertrag 0/1/2 · `.githooks/` trägt die
LFS-Hooks — wer `core.hooksPath` ändert, nimmt sie mit · Testname
`vertex-objects-heap.test.js › … › does not grow the heap across many create/render/dispose rounds`
(Chromium-only) und `… › does not leak geometries across many create/render/dispose rounds`
(alle Launcher) — Paket 1d stellt beide auf die strikten Flags um.

## Abgleich (Zug 0, 2026-12-10)

- **TEST-001** unverändert: `packages/twopoint5d/vite.config.ts:69–83`, die Liste endet mit
  `'src/vertex-objects/**'` (Z. 82); `src/particles/`, `src/picking/`, `src/stage-art/`
  existieren und fehlen. Gemessen mit `vitest --run --project specs --coverage`
  (json-summary ins Scratchpad), Werte oben.
- **DX-002** unverändert: `package.json:13–42` ohne `prepare`, kein Hook-Werkzeug in den
  devDependencies, `git config --get core.hooksPath` nicht gesetzt. `.git/hooks/` trägt die
  vier LFS-Hooks (git-lfs 3.8.1), `.gitattributes`: `*.xcf filter=lfs`. `biome.jsonc:4`
  `vcs.enabled`, `clientKind: git`.
- **DX-003** unverändert: `apps/lookbook/package.json:11` `postinstall`,
  `apps/lookbook/astro.config.mjs:8` setzt `ASTRO_TELEMETRY_DISABLED`.
- **TEST-003** unverändert: `.github/workflows/bench.yml:84–92` archiviert nur, Kommentar
  Z. 3–9; kein Vergleichsschritt. Job `bench` erbt `contents: read` (Z. 15–16), der Job
  `lookup` hat `actions: read`.
- **TEST-005** unverändert: `web-test-runner.config.js:197–207` (`EXPECTED_SKIPS`, Heap-Test
  und Picking-Test unter Firefox und WebKit); `vertex-objects-heap.test.js:54–61` überspringt
  die ganze `describe`, die Geometrie-Assertion steht in Z. 132–134 im selben Test wie die
  Heap-Messung; `sprites-picking.test.js:318–347` misst per `WeakRef` und `gc()`.
- Abweichung von der Audit-Empfehlung, mit Grund: TEST-003 vergleicht mit dem neuesten
  Archiv des Default-Branchs statt mit »dem des Vortags« — ein nächtlicher Lauf misst
  einen Commit nur einmal, eine Nacht ohne Push hinterlässt kein Archiv. TEST-005: der
  Picking-Test bekommt keine Zähler-Variante, weil kein Zähler eine erreichbare Referenz
  sieht; browserübergreifend wird das Geometrie-Leck geprüft, wie die Empfehlung es nennt.
- Folgen aus erledigten Paketen: keine (Paket 1 und 1b: `Folgen: keine`).
- Offene Befunde: keiner teilt eine Ursache mit diesem Paket — die beiden Kommentar-/Doku-
  Befunde aus Paket 1, `house.mjs:379` und die `typecheck`-Aufzählung in
  `AGENTS.md:98–102`/`docs/architecture.md:153–158` bleiben in der Queue (dieses Paket
  ändert andere Abschnitte derselben Dateien; das ist keine gemeinsame Ursache).
- Restplan geprüft: keine Änderung an Reihenfolge oder Schnitt. 1d bleibt hinter 1c (stellt
  die geteilte `vertex-objects-heap.test.js` mit um); Paket 2 trifft auf drei neue Skripte,
  die dem Exit-Code-Vertrag schon folgen bzw. begründet davon abweichen; Paket 4 und 6
  treffen auf die neuen Schwellen ihrer Module.

## Findings im Volltext

**TEST-001 · low · packages/twopoint5d/vite.config.ts:73** — Coverage-Schwellen um `stage-art`, `particles` und `picking` ergänzen
Die Modul-Schwellen sind eine handgepflegte Liste: `controls`, `display`, `map2d`, `sprites`, `stage`, `text`, `texture`, `utils`, `vertex-objects`. Die drei Module, die seit dem letzten Setzen dazukamen — `src/stage-art/`, `src/particles/`, `src/picking/` —, fehlen. Sie fallen nur unter die globalen Schwellen (83/78/82/83) und können dort absacken, solange die übrigen Module es ausgleichen; `src/sprites/` hält daneben 100 %.
Beleg: `'src/vertex-objects/**': {statements: 94, branches: 90, functions: 90, lines: 95}` ist der letzte Eintrag der Liste
Empfehlung: Für die drei Verzeichnisse je eine Schwelle auf gemessenes Niveau minus zwei Punkte eintragen, wie der Kommentar über der Liste es für die anderen beschreibt. Damit das nächste neue Modul nicht wieder herausfällt: ein Spec unter `scripts/`, der die Unterverzeichnisse von `src/` gegen die Schlüssel der Liste hält.

**DX-002 · low · package.json:13** — Pre-Commit-Hook für Lint und Format einführen
Das Gate `pnpm run ci` ist manuell; es gibt keine Git-Hook-Einrichtung (kein prepare-Script, kein husky/lefthook in den devDependencies). Format- und Lint-Fehler fallen erst in der CI auf, nicht beim Commit. Der Gate-Lauf (clean, Build, Coverage, Allocations, vier Browser-Launcher) ist für einen Hook zu schwer, `biome ci` allein aber nicht.
Beleg: scripts: lint, format, ci, ci:gate — kein Hook-Installer; devDependencies ohne Hook-Tool
Empfehlung: Einen leichten Hook (nur `biome check` auf gestagten Dateien) per lefthook oder einfachem `core.hooksPath`-Skript anbieten; das volle Gate bleibt manuell.

**DX-003 · low · apps/lookbook/package.json:11** (auch `apps/lookbook/astro.config.mjs:8`) — postinstall der Lookbook-App entfernen, das Astro-Telemetrie umschaltet
`postinstall` ruft `astro telemetry disable` und schreibt damit bei jedem Install die Nutzer-Konfiguration des Entwicklers (außerhalb des Repos). astro.config.mjs setzt dieselbe Absicht schon über ASTRO_TELEMETRY_DISABLED=1 für jeden Astro-Lauf. Lifecycle-Skripte laufen zudem als Teil der Supply-Chain-Fläche, die der Rest des Harness (minimumReleaseAge, onlyBuiltDependencies, Filter-Install im Deploy) bewusst klein hält.
Beleg: `"postinstall": "pnpm exec astro telemetry disable"` neben `process.env.ASTRO_TELEMETRY_DISABLED = '1';`
Empfehlung: postinstall streichen; ASTRO_TELEMETRY_DISABLED reicht für die Projekt-Läufe, die globale Einstellung bleibt Sache des Entwicklers.

**TEST-003 · low · .github/workflows/bench.yml:84** (auch `.github/workflows/bench.yml:3`) — Benchmark-Archiv um Regressionsvergleich ergänzen
Der nächtliche Lauf archiviert results.json je Commit (90 Tage), vergleicht sie aber nicht und schlägt nie fehl; der Kommentar sagt, eine Regression zeige sich 'nur in der Serie über Wochen'. Im Slice liest nichts diese Serie. Ohne Auswertung bleibt das Archiv ein Datengrab, und Artefakte laufen nach 90 Tagen ab.
Beleg: `retention-days: 90`; kein Schritt, der gegen einen früheren Lauf vergleicht
Empfehlung: Ein kleines Skript, das results.json mit dem Archiv des Vortags vergleicht und ab einer Schwelle (z. B. +30 % Median) eine Warnung in die Job-Summary schreibt; Fehlschlag nicht nötig.

**TEST-005 · info · packages/twopoint5d-testing/web-test-runner.config.js:200** (auch `:205`) — Leak- und Picking-Tests laufen nur unter Chromium
EXPECTED_SKIPS führt für Firefox und WebKit den Heap-Leak-Test (vertex-objects-heap) und einen Picking-Test als bewusst übersprungen; der Reporter hält Abweichungen fest, das Muster ist sauber gelöst. Leak-Erkennung für Firefox und WebKit existiert damit nicht.
Beleg: `'test/vertex-objects-heap.test.js › … does not leak geometries or heap across many create/render/dispose rounds'` in firefoxWebGL2 und webkitWebGL2
Empfehlung: Kein Handlungsdruck; bei Bedarf einen Geometrie-Zähler statt Heap-Messung als browserübergreifende Variante ergänzen.

## Verlauf

- 2026-12-10 Zug 0: Detailplan steht · TEST-001, DX-002, DX-003, TEST-003, TEST-005 unverändert (Fundstellen oben) · Schwellen gemessen (particles 95/88/98/96, picking 90/85/96/93, stage-art 93/90/96/94) · Bench-JSON-Format unter Vitest 5.1.0 und Root-`prepare` unter pnpm 10.27.0 geprüft · keine Folgen zu verteilen, kein Nebenbefund übernommen · Restplan unverändert
- 2026-12-10 Zug 1: Implementierer beauftragt, mittlere Stufe (sonnet), Effort medium · Brief `paket-1c.impl-0.brief.txt`, Report `paket-1c.impl-0.json`
- 2026-12-10 Zug 2: Report FERTIG (session 2aacf2b9) · 10 Dateien geändert (dazu `biome.jsonc`), 10 neu (`scripts/coverage/`, `scripts/ci/installGitHooks*`, `scripts/ci/compareBenchResults*`, `.githooks/` ×5) · Arbeitsbaum schmutzig · Verify `pnpm run ci` läuft, Log `paket-1c.verify.log`
- 2026-12-10 Zug 2: Verify `pnpm run ci` exit=0 (`paket-1c.verify.log`; Browser-Tests aus dem Nx-Cache des Implementierer-Laufs, gleiche Inputs) · Skipped-Block nennt unter Firefox/WebKit den neuen Heap-Testnamen
- 2026-12-10 Zug 3: Reviewer beauftragt, mittlere Stufe (sonnet), Effort medium · Diff `paket-1c.diff` (20 Dateien, +633/−71)
- 2026-12-10 Zug 3: Reviewer (session 8fb3807d) · alle fünf Findings behoben · kritisch 0 · wichtig 1 (`README.md:234–236` argumentiert gegen den Hook) · klein 7 · Report `paket-1c.review-0.json`
- 2026-12-10 Zug 4 Runde 1: offen README-Absatz (wichtig), dazu die kleinen zu Worktrees ohne `.githooks/` (Doku) und Fork-Artefakten im `jq`-Filter · per `--resume 2aacf2b9` an denselben Implementierer (sonnet, medium) · Brief `paket-1c.impl-1.brief.txt`
- 2026-12-10 Zug 4 Runde 1: zurück FERTIG · `README.md`, `docs/architecture.md` §3, `AGENTS.md`, `bench.yml` (Fork-Ausschluss) · jq-Probe nur `bench-bbb` · Verify `pnpm run ci` exit=0 (`paket-1c.verify-1.log`) · Diff `paket-1c.diff-1` · Reviewer gezielt per `--resume 8fb3807d`
- 2026-12-10 Zug 4 Runde 1: Re-Review (`paket-1c.review-1.json`) · README, Worktree-Doku, Fork-Ausschluss erledigt · Commit-Message passt · neu klein: `docs/architecture.md:272–273` (Klammer verrutscht) → als Folge in den Plan
- 2026-12-10 Zug 5: Commit fc0b9e9e (21 Dateien) · Verify `paket-1c.verify-1.log` exit=0 · Plan auf `[x]`

## Urteil des Reviewers

- TEST-001 behoben — `packages/twopoint5d/vite.config.ts:79`, `:80`, `:83`; Spec `scripts/coverage/libraryCoverageThresholds.test.mjs` prüft beide Richtungen
- DX-002 behoben — `.githooks/pre-commit:10`, `scripts/ci/installGitHooks.mjs:37–52`, `package.json:26`; LFS-Hooks per `cmp` identisch, Modus 755, `core.hooksPath` im Checkout nicht gesetzt
- DX-003 behoben — `postinstall` fehlt in `apps/lookbook/package.json`; `apps/lookbook/astro.config.mjs:8` unverändert
- TEST-003 behoben — `.github/workflows/bench.yml:100` (Fetch), `:120` (Vergleich), `scripts/ci/compareBenchResults.mjs`; Workflow-Schritte nur lokal mit `gh`-Stub geprobt, nie auf einem Runner
- TEST-005 behoben — `packages/twopoint5d-testing/test/vertex-objects-heap.test.js:109` (alle Launcher), `:125` (Chromium-only); `EXPECTED_SKIPS` passt zum Skipped-Block

## Kleine Befunde

- `scripts/ci/installGitHooks.mjs:43` — eigene Hooks in `.git/hooks` oder ein globales `core.hooksPath` (etwa ein Secret-Scanner) werden ohne Hinweis abgeschaltet; das Ignorieren des globalen Werts ist so geplant
- `scripts/ci/installGitHooks.mjs:17` — `--is-inside-work-tree` ist auch wahr, wenn ein entpacktes Archiv in einem fremden Repo liegt; dann bekommt das äußere Repo den Hooks-Pfad
- `scripts/ci/compareBenchResults.mjs:121` — Komma-Trennung in »Only in …« bei Namen mit Kommas (auch in »Offene Befunde«)
- Abweichungen des Implementierers, vom Reviewer als begründet bestätigt: `biome.jsonc` (Coverage-Ausschluss), Epsilon `SLOWER_BY + 1e-9` für genau +30 %, Regex `/biome"? check --staged/` im Hook-Spec, Heap-Kommentar neu gemessen (WebGL2 außerhalb ±0,5)
- Nebenbefund-Urteile: alle drei vorbestehend (nicht durch dieses Paket entstanden), low, Scope-Regel greift → Scope; keine gemeinsame Ursache mit einem offenen Paket
