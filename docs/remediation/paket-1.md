# Paket 1 — Project-Harness: Deployment, Typprüfung, Coverage und Test-Runner

Gehört zu `./remediation-plan.md`. Dort stehen Marke, Hash und der Stand des
Laufs, hier die Einzelheiten dieses Pakets. Bei Widerspruch gilt der Plan.

- Findings: BUILD-001 (medium), TEST-001 (low), BUILD-002 (low), TYPE-001 (low), TEST-002 (low), TEST-003 (low)
- Ziel: Das Gerüst veröffentlicht nur die Spitze von `main` und prüft, was es zu prüfen vorgibt: jede Konfiguration, jedes Modul mit Spec, jede Zusage eines Tests; Gate und `pnpm audit` sind sauber bis auf die begründeten Ausnahmen.
- Modell: mittlere Stufe
- Effort: medium
- Dateien:
  - `.github/workflows/pages.yml`
  - `pnpm-workspace.yaml`, `pnpm-lock.yaml`
  - `packages/twopoint5d-testing/`: `package.json`, `project.json`, `tsconfig.json` (nur Kommentar), neu `tsconfig.node.json`, `web-test-runner.config.js`, `web-test-runner.quick.config.js`
  - `packages/twopoint5d/`: `project.json`, `tsconfig.typecheck.json`, `vite.config.ts` (nur Schwellen), `src/water/Water.spec.ts`
  - `apps/lookbook/`: `project.json`, `vitest.config.ts`, `astro.config.mjs`, `src/demos/gale-wood/leaves.spec.ts` → `Leaves.spec.ts`
  - `scripts/nxInputs/`: neu `targetInputs.mjs`, `typecheckPrograms.test.mjs`, `browserTestAssets.test.mjs`; geändert `lookbookSiteInputs.test.mjs`, `libraryVitestInputs.test.mjs`, `agentPackageInputs.test.mjs`
  - `scripts/checkDocSnippets/typecheckInputs.test.mjs`, neu `scripts/coverage/lookbookCoverageModules.test.mjs`, neu `scripts/browserTests/firefoxDebugPages.test.mjs`
  - `docs/architecture.md`, `AGENTS.md`

## Vorgehen

Reihenfolge einhalten: erst die Specs, rot sehen, dann die Behebung. Alles
unten ist in einer Wegwerf-Kopie des Repos durchgespielt; die genannten Zahlen
und Fehlerlisten stammen daraus. Vor dem ersten Edit `AGENTS.md` lesen. Code,
Kommentare und Doku auf Englisch, ohne Finding-IDs, ohne Rückblick auf den
Vorzustand.

### 1. Rotes Gate: `audit.md` als Input

`packages/twopoint5d-testing/project.json`, Target `typecheck`, `inputs`: nach
`"{workspaceRoot}/README.md"` die Zeile `"{workspaceRoot}/audit.md"` einfügen.

Entschieden: Input, keine Ausnahme. `scripts/checkDocSnippets.mjs` liest jede
getrackte Markdown-Datei, `audit.md` also auch; eine Ausnahme bräuchte eine
zweite Liste in `trackedMarkdownFiles.mjs`. Die Remediation-Reports, ebenfalls
generiert, sind dort schon Input. Preis: der Typecheck der Doku-Blöcke läuft
nach `pnpm audit:md` neu.

Beleg: `node --test scripts/checkDocSnippets/typecheckInputs.test.mjs` vorher
rot (nennt `audit.md`), danach grün.

### 2. Advisories: `minimatch` und `ua-parser-js`

`pnpm audit` meldet genau zwei Advisories (vollständig gelesen, 2026-12-30):
GHSA-p9q2-3w37-w9wr (`minimatch` <11.0.25, über `nx` und über
`rimraf>glob`) und GHSA-xmcr-vgrj-vxj8 (`ua-parser-js` <1.0.42, über
`@web/dev-server-esbuild`). Die drei Einträge in `ignoreGhsas` haben weiter
kein Release mit Fix (`gh api /advisories/<id>`), die Overrides für `css-what`
und `svgo>css-select` werden weiter gebraucht (`svgo` 4.1.0 verlangt
`css-what ^7`, `css-select ^6`). Ihre Kommentare bleiben.

1. `pnpm-workspace.yaml`, Override `nx>minimatch`: von `11.0.11` auf den Range
   `^11.0.25`. Der exakte Pin ist die Ursache: er hält jeden nächsten Fix auf,
   daran scheitert vermutlich auch das Sicherheitsupdate von Dependabot. Der
   Kommentar darüber nennt beide Advisories (GHSA-3924-r96c-gp9w low,
   GHSA-p9q2-3w37-w9wr moderate), dass `nx` 24.2.1 `minimatch` 11.0.8 pinnt,
   dass 11.0.25 beide behebt, warum hier ein Range steht (ein Update des
   Lockfiles nimmt den nächsten Fix) und wann der Eintrag gehen kann: sobald
   das `nx` in `package.json` `minimatch >=11.0.25` verlangt.
2. `pnpm update -r --lockfile-only --depth Infinity minimatch ua-parser-js`,
   danach `pnpm install`. Erwartet im Lockfile: ein einziges `minimatch`
   11.0.30 (11.0.31 ist jünger als `minimumReleaseAge`; eine spätere 11.0.x ist
   auch recht), `ua-parser-js` 1.0.42, `@isaacs/nonrecursive-glob-match`
   1.1.14. Kein `package.json` ändert sich dabei.
3. Beleg: `pnpm audit` endet mit Exit 0, übrig nur »1 low (1 ignored)«.

### 3. Pages: der neueste grüne Commit, nicht der des Auslösers

`.github/workflows/pages.yml`. Die Empfehlung »überspringen, wenn `head_sha`
nicht die Spitze ist« wird **nicht** umgesetzt, sie hat zwei Löcher:

- Ist die CI der neuen Spitze rot, bliebe der grüne Commit davor liegen.
- Die Gruppe `pages` behält von den wartenden Läufen nur den zuletzt
  ausgelösten. Endet die CI eines älteren Commits nach der des neueren,
  verdrängt sein Pages-Lauf den wartenden des neueren; überspränge er sich
  dann selbst, würde keiner von beiden veröffentlicht.

Stattdessen baut jeder Lauf den neuesten Commit auf `main`, dessen CI grün ist
(die zweite Variante der Empfehlung). Gemessen wird an `run_number`: sie folgt
der Reihenfolge der Pushes und bleibt bei »Re-run failed jobs« gleich.

Neuer erster Job `commit`, nach dem Vorbild von `lookup` in `bench.yml`: eigene
Rechte, kein Checkout, kein Install. Die `if`-Bedingung samt Kommentar wandert
von `build` hierher.

```yaml
  commit:
    name: Find the commit of the site
    runs-on: ubuntu-24.04
    timeout-minutes: 5
    # <der vorhandene Kommentar zur Bedingung>
    if: <die vorhandene Bedingung von build, unverändert>
    # lists the runs of the CI workflow; checks nothing out and installs nothing
    permissions:
      actions: read
    outputs:
      sha: ${{ steps.newest.outputs.sha }}
    steps:
      - name: Look for a newer green commit on main
        id: newest
        env:
          GH_TOKEN: ${{ github.token }}
          SHA: ${{ github.event.workflow_run.head_sha || github.sha }}
          RUN_NUMBER: ${{ github.event.workflow_run.run_number }}
        run: |
          if [ "$GITHUB_EVENT_NAME" = workflow_run ]; then
            newer=$(gh api "repos/$GITHUB_REPOSITORY/actions/workflows/ci.yml/runs?branch=main&event=push&status=success&per_page=100" \
              --jq "[.workflow_runs[] | select(.run_number > $RUN_NUMBER)] | max_by(.run_number) | .head_sha // empty")
            SHA=${newer:-$SHA}
          fi
          echo "building $SHA"
          echo "sha=$SHA" >> "$GITHUB_OUTPUT"
```

Der Kommentar am Schritt sagt das Warum: CI-Läufe enden nicht in der
Reihenfolge der Commits, ein langsamer oder wiederholter Lauf eines älteren
Commits darf die Site nicht zurücksetzen; der Lauf baut den neueren selbst,
statt sich zu überspringen, weil die Gruppe `pages` dessen wartenden Lauf
verdrängt haben kann.

`build` bekommt `needs: commit`, verliert sein `if` und checkt
`ref: ${{ needs.commit.outputs.sha }}` aus; der Kommentar daran passt sich an.
`deploy` bleibt. Den Kopfkommentar der Datei nachziehen (die Site zeigt den
neuesten Commit auf `main` mit grüner CI; von Hand die Spitze).

Beleg, soweit er lokal geht:
- `mise x actionlint@1.7.12 -- actionlint .github/workflows/pages.yml`, Exit 0.
  (Über `deploy.yml` meldet actionlint `queue: max`; das ist ein Schlüssel, den
  es noch nicht kennt, kein Fehler.)
- Das `run`-Skript des Schritts lesend gegen die echte API ausführen, mit
  `GITHUB_REPOSITORY=spearwolf/twopoint5d GITHUB_EVENT_NAME=workflow_run
  SHA=trigger GITHUB_OUTPUT=<Datei im Arbeitsverzeichnis>`:
  `RUN_NUMBER=339` nennt den Commit eines neueren grünen Laufs (am 2026-12-30
  `ce913e9b`, Lauf 358), eine `RUN_NUMBER` über der höchsten nennt `trigger`.
- Den Workflow selbst kann niemand lokal ausführen, und GitHub Pages ist im
  Repo noch nicht eingeschaltet (Lauf 52499386151: `deploy` endet mit 404). Im
  Report steht das genau so, nicht als »getestet«.

### 4. Typprüfung der Konfigurationen

**Library.** `packages/twopoint5d/tsconfig.typecheck.json`: `"include":
["src", "vite.config.ts"]` und in `compilerOptions` `"rootDir": "."`; der
Kommentar sagt, dass die Vitest-Config hier mitgeprüft wird und warum nicht in
`tsconfig.json` (`tsconfig.build.json` erbt deren `include` und `rootDir`).
Heute ohne Fehler. `project.json`, Target `typecheck`: Input
`"{projectRoot}/vite.config.ts"`.

**Browser-Tests.** Neu `packages/twopoint5d-testing/tsconfig.node.json`:
extends `../../tsconfig.json`, `allowJs`, `checkJs`, `noEmit`, `"declaration":
false`, `"declarationMap": false`, `"types": ["node"]`, `"include":
["*.config.js"]`. Kommentar: die Configs laufen unter Node, die Tests im
Browser, deshalb zwei Programme; `declaration` ist aus, weil sonst der Typ
eines Default-Exports benennbar sein müsste (TS2883). Der Kommentar in
`tsconfig.json` verweist darauf.
- `package.json`: devDependency `"@types/node": "catalog:"`, Script
  `typecheck`: `pnpm tsc -p tsconfig.json && pnpm tsc -p tsconfig.node.json && node ../../scripts/checkDocSnippets.mjs`,
  dann `pnpm install`.
- `project.json`, Target `typecheck`: Inputs `"{projectRoot}/*.config.js"` und
  `"{projectRoot}/tsconfig.node.json"`.
- Die Prüfung findet 15 Fehler, 12 in `web-test-runner.config.js`, 3 in der
  Quick-Variante. Behebung, ohne Verhalten zu ändern:
  - `delete Navigator.prototype.gpu` → `Reflect.deleteProperty(Navigator.prototype, 'gpu')`
  - in `takeExpectedRejections()` der `value`-Funktion `@returns {Promise<void>}` geben
  - `process.env['TWOPOINT5D_WRITE_STILLS']`, `process.env['CI']`
  - `/** @type {string[]} */` an `const found = []` in `skippedTestsReporter()`
  - die Config als `/** @satisfies {import('@web/test-runner').TestRunnerConfig} */ const config = {…}; export default config;`
    — das typt `filterBrowserLogs` und `testRunnerHtml` und meldet einen
    falsch geschriebenen Schlüssel (geprobt mit `concurentBrowsers`: TS2561)
  - `export const chromiumWebGPU` und in der Quick-Config
    `import config, {chromiumWebGPU} from …` statt des ersten Elements von
    `config.browsers`; `(chromiumWebGPU.concurrency ?? 1) > 1`; auch deren
    Default-Export mit `@satisfies`

**Lookbook.** `vitest.config.ts` prüft `astro check` schon. `astro.config.mjs`
prüft niemand: `// @ts-check` in die erste Zeile (geprobt: `astro check` meldet
danach einen falschen Schlüssel), dazu `process.env['ASTRO_TELEMETRY_DISABLED']`.

Absichtlich ungeprüft bleiben `apps/lookbook/public/js/` (fremdes Skript) und
`apps/lookbook/made-by-agents/` (so belassen, wie Agenten es schrieben).

### 5. Nx-Inputs: alles, was ein Target liest

Fehlend, gegen `nx show target inputs` und die Programme von `tsc` gehalten:

| Target | Fehlt | Warum es zählt |
| --- | --- | --- |
| `lookbook:typecheck` | `{projectRoot}/vitest.config.ts` | wird mitgeprüft |
| `lookbook:typecheck` | `{workspaceRoot}/scripts/catalog/readCatalog.mjs` | `capabilityMap.mjs` nimmt seinen Typ daraus |
| `lookbook:test`, `lookbook:coverage` | `{projectRoot}/public/assets/**/*.json`, `{projectRoot}/public/assets/**/*.fnt` | fünf Specs lesen sie per `readFileSync` (`PierLevel`, `gale-wood/places`, `glyphs`, `creatureMood`, `scrollerText`) |
| `lookbook:test`, `lookbook:coverage` | `{"externalDependencies": ["marked", "yaml"]}` | `src/site/atlas.ts` und `catalogVocabulary.ts` importieren sie; `vitestDefaults` nennt sie nicht |
| `twopoint5d-testing:test`, `:quick` | `{workspaceRoot}/apps/lookbook/public/assets/`: `ball-patterns.*`, `fire-particles.*`, `nobinger-anim-sheet.png`, `skinball-256.png`, `platformer/bot*.png`, `sine-scroller/chrome-32*` | `texture-store-on.test.js` und `sprites-palette-swap.test.js` laden sie; nicht das ganze Verzeichnis, sonst startet jede Kunst-Änderung die Browser-Suite neu |

Ohne Lücke: `twopoint5d:build`, `:test`, `scripts:typecheck`, `lookbook:build`.

Specs, zuerst und rot:

1. `scripts/nxInputs/targetInputs.mjs`: die Funktion `targetInputs()` aus
   `lookbookSiteInputs.test.mjs` samt Kommentar zum Pipe-Problem hierher,
   exportiert. Alle Specs, die `nx show target inputs` aufrufen, benutzen sie:
   die vier vorhandenen und die zwei neuen unten. Drei lesen heute über eine Pipe, und die Liste von
   `twopoint5d-testing:typecheck` ist mit 85 kB schon länger, als eine fasst.
2. `scripts/nxInputs/typecheckPrograms.test.mjs`: je Target `typecheck` die
   tsconfigs, die sein Script nennt; mit `@typescript/typescript6`
   (`readConfigFile`, `parseJsonConfigFileContent`, `createProgram`) die
   Dateien des Programms, dazu die tsconfigs selbst; jede davon, die Git
   trackt, muss Input des Targets sein. Laufzeit in der Probe rund 1 s je
   Target. Zuordnung:
   - `twopoint5d:typecheck`: `packages/twopoint5d/tsconfig.typecheck.json`
   - `twopoint5d-testing:typecheck`: `packages/twopoint5d-testing/tsconfig.json`, `…/tsconfig.node.json`
   - `lookbook:typecheck`: `apps/lookbook/tsconfig.json`, `apps/lookbook/assets-src/tsconfig.json`
   - `scripts:typecheck`: `scripts/tsconfig.json`

   Heute rot für `lookbook:typecheck` mit `vitest.config.ts` und
   `readCatalog.mjs`; nach Schritt 4 ohne die neuen Inputs auch für die
   Library (`vite.config.ts`) und die Browser-Tests (drei Dateien).
3. `lookbookSiteInputs.test.mjs`: für `test` und `coverage` jede getrackte
   `.json` und `.fnt` unter `apps/lookbook/public/assets/`.
4. `scripts/nxInputs/browserTestAssets.test.mjs`: aus jedem `*.js` unter
   `packages/twopoint5d-testing/test/` die Strings, die nach dem Einsetzen der
   String-Konstanten der Datei (`${ASSETS}`, `${dir}`, mehrstufig) mit `/apps/`
   oder `/packages/` beginnen und eine Endung haben; jeder muss getrackt und
   Input von `test` und `quick` sein. Der Kommentar nennt die Grenze des
   Resolvers, wie in `lookbookSiteInputs.test.mjs`. Die Probe findet 16
   Dateien, 11 davon im Lookbook; `assert.ok(found.length > 0)` hält den
   Resolver selbst.

### 6. Coverage-Liste und Schwellen

1. Neu `scripts/coverage/lookbookCoverageModules.test.mjs`, gebaut wie
   `libraryCoverageThresholds.test.mjs` (importiert `vitest.config.ts`):
   - jedes getrackte `src/**/X.spec.ts` mit einem `X.ts` daneben steht in
     `coverage.include`;
   - jeder Eintrag von `coverage.include` ist eine getrackte Datei.

   Verglichen wird mit der Liste von `git ls-files`, nicht mit dem
   Dateisystem, damit Groß- und Kleinschreibung zählt. Heute rot.
2. `git mv` von `src/demos/gale-wood/leaves.spec.ts` nach `Leaves.spec.ts`: das
   Modul heißt `Leaves.ts`, unter dem kleinen Namen sähe die Regel es nicht.
   Ohne eigenes Modul bleiben `glyphs.spec.ts` (prüft ein Asset) und
   `endless.spec.ts` (prüft mehrere Module).
3. `apps/lookbook/vitest.config.ts`, `include` ergänzen, je bei den Nachbarn
   des Verzeichnisses: `src/demos/gale-wood/` `folkSchedule.ts`, `lane.ts`,
   `Leaves.ts`, `places.ts`, `trunks.ts`; `src/demos/shieldmaiden-ride/Finds.ts`;
   `src/demos/tall-grass/` `Controls.ts`, `Suburb.ts` (`endless.spec.ts` hält
   ihn, 98 %); `src/landing/creatureMood.ts`; `src/site/` `agentCommands.ts`,
   `llmsTxt.ts`. Der Kommentar über der Liste nennt den Spec.
4. Schwellen des Lookbooks neu nach der Regel im Kommentar (abgerundet, minus
   zwei). Gemessen mit der ergänzten Liste: Statements 94,31, Branches 88,51,
   Functions 93,53, Lines 95,11 → `{statements: 92, branches: 86, functions:
   91, lines: 93}`. Heute stehen dort 75/66/74/76, rund 20 Punkte unter dem
   Stand: ein Einbruch bliebe grün. Vor dem Eintragen selbst messen.
5. Dieselbe Ursache in `packages/twopoint5d/vite.config.ts`: die Schwellen
   sind seit dem Setzen nicht nachgezogen. Zeilen gemessen gegen Schwelle:
   `utils` 99,6/87, `display` 95,3/84, `texture` 99,0/94, `map2d` 99,0/94. In `packages/twopoint5d`
   `pnpm vitest --run --coverage --project specs --coverage.reporter=json-summary`,
   aus `coverage/coverage-summary.json` je Verzeichnis unter `src/` `covered`
   und `total` summieren (global: `total`), Regel anwenden. **Nur anheben, nie
   senken**; `src/sprites/**` bleibt bei 100. Kommentare und Ausnahmen bleiben.

### 7. `Water.spec.ts`: eine Assertion, die etwas hält

`packages/twopoint5d/src/water/Water.spec.ts`, Test »afterwards an update draws
nothing, causticsNode() throws and the rest does no harm«. Die Empfehlung (Höhe
vor `setWind()`/`setLook()` merken) reicht nicht: `Water#height()` liest die
Wellen des letzten `update()`, bewegt sich durch die beiden Setter allein also
auch **ohne** `dispose()` nicht. Es braucht ein `update()` danach:

- vor `dispose()`: `const height = water.height(5, 5);`
- `water.setWind(1, 1, 1); water.setLook({swell: 3});` (statt Stärke 0 und
  Swell 1), danach `water.update(lookOut(), 2);`
- `expect(water.height(5, 5)).toBe(height);`
- Gegenprobe im selben Test: ein zweites, nicht verworfenes `makeWater()` mit
  derselben Folge landet nicht bei `height` (`not.toBeCloseTo`). Gemessen:
  0,0175 bleibt verworfen 0,0175, lebend wird es −0,397.

Roter Beleg: `if (this.#disposed) return;` in `Water#update()` kurz
auskommentieren, Test rot sehen, zurücknehmen. Ausgabe in den Report.

Die Klasse ist abgesucht (AST über alle 551 Spec- und Testdateien): die übrigen
29 Selbstvergleiche rufen eine Funktion zweimal und halten Determinismus oder
Identität. Kein weiterer Fall.

### 8. Firefox im Debug-Modus

`web-test-runner.config.js`, `backendLauncher()`: die Seiten des sichtbaren
Browsers ohne Pool öffnen.

```js
  const pooled = product === 'firefox' ? onePagePerBrowser(firefox, launchOptions) : undefined;
  const launcher = playwrightLauncher({
    …
    createBrowserContext:
      pooled && ((args) => (args.browser === launcher['debugBrowser'] ? args.browser.newContext() : pooled(args))),
```

`debugBrowser` ist in den Typen des Launchers `private`, der Zugriff in
Klammern geht durch die Typprüfung; der Kommentar sagt, warum es ihn braucht
(der Launcher schließt den Context einer Debug-Seite nie, der Pool gäbe der
zweiten einen unsichtbaren Browser). Den Kommentar an `pools` in
`onePagePerBrowser()` auf den Browser des Laufs beschränken.

Spec zuerst: `scripts/browserTests/firefoxDebugPages.test.mjs` importiert die
Config, nimmt den Launcher `Firefox WebGL2`, setzt `debugBrowser` auf ein Fake
(`isConnected`, `once`, `newContext`) und `launchOptions.executablePath` auf
einen Pfad, den es nicht gibt, damit der rote Lauf keinen Browser startet.
Zweimal `createBrowserContextFn({config, browser: fake})`, beide Contexts
kommen vom Fake. Heute rot mit »Failed to launch firefox«.

### 9. Doku, im selben Commit

`docs/architecture.md`:
- §2: die Inputs von `twopoint5d-testing:typecheck` (Configs, `audit.md`: vier
  Dateien im Root beim Namen statt drei); die Inputs von `test` und `coverage`
  des Lookbooks (Assets, `marked`, `yaml`); die Assets der Browser-Tests;
  `typecheckPrograms.test.mjs`.
- §3: der Punkt `typecheck` nennt die Configs; der Punkt `test:coverage` den
  Spec über der Liste des Lookbooks; bei `onePagePerBrowser()` ein Halbsatz zum
  Debug-Modus.
- §4, Absatz zu `pages.yml`: der Job `commit`, was veröffentlicht wird und
  warum gebaut statt übersprungen wird; ist die CI der Spitze rot, zeigt die
  Site den neuesten grünen Commit davor.
- §5: ein Override ist ein Range ab der behobenen Version, kein exakter Pin.
- §6: die vier neuen Specs, die Erweiterung von `lookbookSiteInputs.test.mjs`.

`AGENTS.md`: die Punkte `pnpm typecheck` (Configs), `pnpm test:coverage` (der
Spec über der Liste) und die Aufzählung unter `pnpm test:scripts`.

Kein CHANGELOG-Eintrag: kein Nutzer der Library sieht etwas davon.

- Verify: `pnpm install --frozen-lockfile && pnpm audit && pnpm lint && pnpm build && pnpm typecheck && pnpm test:scripts && pnpm nx run-many -t coverage && pnpm test:browser`
  (nacheinander, nie neben einem anderen Lauf im selben Checkout; zusammen
  womöglich über zehn Minuten, also abgekoppelt starten und auf die
  Exit-Datei warten)
- Commit: `build: put the newest green commit on Pages, and check every config, spec module and asset the gate relies on`
  Body in Stichpunkten: der Job `commit` in `pages.yml`; `minimatch` und
  `ua-parser-js` ohne Advisory, der Override als Range; Typprüfung der Vitest-,
  Test-Runner- und Astro-Config; Nx-Inputs samt Specs; Coverage-Liste und
  Schwellen; die Assertion in `Water.spec.ts`; die Debug-Seiten von Firefox.
- Verlauf:
  - 2026-12-30 Zug 0: Detailplan steht · BUILD-001 unverändert
    (`pages.yml:41`) · TEST-001 unverändert, zehntes Modul `Leaves.ts` unter
    abweichender Schreibweise · BUILD-002 unverändert (`project.json:17`),
    dazu vier weitere Input-Lücken · TYPE-001 unverändert, dazu
    `web-test-runner.quick.config.js` und `astro.config.mjs` · TEST-002
    gewandert nach `Water.spec.ts:605` · TEST-003 unverändert
    (`web-test-runner.config.js`, `onePagePerBrowser()`) · offene Folgen: keine,
    »Offene Befunde« leer · Restplan: kein weiteres Paket, nichts umzusortieren
  - 2026-12-30 Zug 1: Implementierer beauftragt (Runde 0, sonnet, medium), Report
    nach `paket-1.impl-0.json` im Arbeitsverzeichnis
  - 2026-12-30 Zug 2: Report FERTIG_MIT_VORBEHALT (Vorbehalt: `pages.yml` lokal nicht
    ausführbar) · 28 Pfade geändert oder neu, Arbeitsbaum schmutzig · eigener Verify
    ohne Nx-Cache exit=0 (`paket-1.verify.log`)
  - 2026-12-30 Zug 3: Review (opus, medium): alle Findings behoben, nichts kritisch,
    6 kleine Befunde; `docs/release-fahrplan.md:59` vom Runner auf wichtig gehoben
    (Doku, die der Umbau falsch macht) · Diff in `paket-1.diff`
  - 2026-12-30 Zug 4, Runde 1: offen war der wichtige Befund, dazu die 5 kleinen ·
    derselbe Implementierer (Resume) · alle 6 erledigt laut Report, Diff in
    `paket-1.r1.diff`, Verify exit=0 in `paket-1.verify-1.log` · Reviewer: alle 6
    erledigt, 3 neue kleine Befunde
  - 2026-12-30 Zug 5: committet als 995c1319, inhaltsgleich mit `paket-1.r1.diff` ·
    der erste Anlauf (d5e33a52) enthielt nur das Rename, weil `git add` am alten Namen
    von `Leaves.spec.ts` abbrach; per `--amend` ergänzt, nie gepusht

## Urteil des Reviewers

| Finding | Urteil | Fundstelle |
| --- | --- | --- |
| BUILD-001 | behoben | `.github/workflows/pages.yml`, Job `commit`; `build` checkt dessen SHA aus. Als Workflow nie gelaufen |
| TEST-001 | behoben | `apps/lookbook/vitest.config.ts` (`include`, `thresholds`), `scripts/coverage/lookbookCoverageModules.test.mjs` |
| BUILD-002 | behoben | `apps/lookbook/project.json`, Target `typecheck`; `scripts/nxInputs/typecheckPrograms.test.mjs` |
| TYPE-001 | behoben | `packages/twopoint5d/tsconfig.typecheck.json`, `packages/twopoint5d-testing/tsconfig.node.json`, `apps/lookbook/astro.config.mjs:1` |
| TEST-002 | behoben | `packages/twopoint5d/src/water/Water.spec.ts`, »afterwards an update draws nothing, …« |
| TEST-003 | behoben | `packages/twopoint5d-testing/web-test-runner.config.js`, `backendLauncher()`; `scripts/browserTests/firefoxDebugPages.test.mjs`. Kein echter Watch-Lauf probiert |
| `audit.md` als Input | behoben | `packages/twopoint5d-testing/project.json`, Target `typecheck` |
| Advisories | behoben | `pnpm-workspace.yaml`, `pnpm-lock.yaml`; `pnpm audit`: »1 low (1 ignored)« |

Kleine Befunde, offen gelassen:
- `docs/architecture.md`, §3, Lookbook-Absatz: »set by the same rule« steht hinter der
  100-%-Ausnahme, der Bezug auf »abgerundet, minus zwei« ist weit weg.
- `docs/architecture.md`, §5: der Umbruch teilt den Code-Span `pnpm audit` auf zwei Zeilen.
- `packages/twopoint5d-testing/web-test-runner.config.js:83`: Kommentarzeile länger als
  ihre Nachbarn.

## Nebenbefunde in der Queue

Alle drei `→ Scope`: neue Funde, keiner steht in der audit.json, und die Scope-Regel nimmt
jeden Bereich und jede Severity. Alle drei bestanden vor diesem Paket.

## Nebenbefunde in diesem Paket

Alle vorbestehend, alle mit der Ursache eines Findings; keiner geht in die Queue.

- `audit.md` kein Input des Typechecks, zwei Advisories (aus der Baseline) — Schritte 1 und 2
- Nx-Inputs von `lookbook:test`/`:coverage`, `twopoint5d-testing:test`/`:quick` und `readCatalog.mjs` — Klasse von BUILD-002, Schritt 5
- `astro.config.mjs` und `web-test-runner.quick.config.js` ohne Typprüfung — Klasse von TYPE-001, Schritt 4
- Schwellen der Library weit unter dem Stand — Klasse von TEST-001, Schritt 6

## Findings im Volltext

**BUILD-001 · medium · .github/workflows/pages.yml:41** — Pages-Deployment eines überholten Commits verhindern
Weitere Stellen: `.github/workflows/pages.yml:19`, `.github/workflows/ci.yml:23`
Pages baut den head_sha des auslösenden CI-Laufs, ohne zu prüfen, ob er noch die Spitze von main ist. Auf main hat jeder Commit eine eigene Concurrency-Gruppe; endet der CI-Lauf eines älteren Commits nach dem eines neueren (langsamer Runner, »Re-run failed jobs«), löst er ein späteres Deployment aus und die Site fällt auf den alten Stand zurück, bis zum nächsten Push.
Beleg: `ref: ${{ github.event.workflow_run.head_sha || github.sha }}`; docs/architecture.md beschreibt nur, dass von den wartenden Läufen der neueste bleibt — »neu« meint dabei den Auslösezeitpunkt, nicht die Commit-Reihenfolge.
Empfehlung: Im build-Job vor dem Checkout die Spitze von main abfragen (gh api repos/$GITHUB_REPOSITORY/commits/main) und Build samt Deploy überspringen, wenn head_sha nicht mehr die Spitze ist; alternativ bei workflow_run immer die Spitze bauen, sofern deren CI grün ist.

**TEST-001 · low · apps/lookbook/vitest.config.ts:33** — Coverage-Liste des Lookbooks an die Specs binden
Die gemessenen Module sind von Hand aufgezählt, und nichts hält die Liste vollständig. Mehrere Module mit eigener Spec fehlen (creatureMood, llmsTxt, agentCommands, tall-grass/Controls, gale-wood/folkSchedule, lane, places, trunks, shieldmaiden-ride/Finds); ein Rückgang ihrer Abdeckung lässt das Gate grün.
Beleg: Abgleich `src/**/*.spec.ts` gegen `coverage.include`: 9 Module mit gleichnamiger Spec nicht gelistet.
Empfehlung: Die fehlenden Module eintragen, Schwellen neu messen und wie bei scripts/coverage/libraryCoverageThresholds.test.mjs einen Spec ergänzen, der für jede `X.spec.ts` mit `X.ts` den Eintrag (oder eine begründete Ausnahme) verlangt.

**BUILD-002 · low · apps/lookbook/project.json:17** — vitest.config.ts in die Nx-Inputs des Lookbook-Typechecks aufnehmen
astro check prüft apps/lookbook/vitest.config.ts mit (tsconfig.json schließt sie nicht aus), die Input-Liste des typecheck-Targets nennt sie aber nicht. Eine Änderung nur an dieser Datei spielt das gecachte grüne Ergebnis zurück.
Beleg: inputs: src/**, assets-src/**, astro.config.mjs, package.json, sharedTsconfigs, … — kein vitest.config.ts
Empfehlung: `{projectRoot}/vitest.config.ts` zu den Inputs von typecheck hinzufügen.

**TYPE-001 · low · packages/twopoint5d/tsconfig.json:2** — Test- und Build-Konfigurationen typprüfen
Weitere Stellen: `packages/twopoint5d-testing/tsconfig.json:15`, `packages/twopoint5d/vite.config.ts:1`, `packages/twopoint5d-testing/web-test-runner.config.js:1`
vite.config.ts der Library liegt außerhalb von `include: ["src"]`, web-test-runner.config.js außerhalb von `include: ["test"]`. Beide tragen Typen bzw. JSDoc, die kein Lauf prüft; ein falsch geschriebener Optionsschlüssel (etwa bei Coverage-Schwellen oder Launchern) bleibt still wirkungslos.
Empfehlung: Beide Dateien in die Typecheck-Konfigurationen (tsconfig.typecheck.json mit angepasstem rootDir bzw. tsconfig.json des Testpakets mit Node-Typen) und in die Nx-Inputs aufnehmen.

**TEST-002 · low · packages/twopoint5d/src/water/Water.spec.ts:578** — Tautologische Assertion nach dispose() in Water.spec ersetzen
Der Test vergleicht water.height(0, 0) mit sich selbst und prüft damit nur, dass der Wert endlich ist, nicht dass setWind()/setLook() nach dispose() wirkungslos bleiben.
Beleg: `expect(water.height(0, 0)).toBeCloseTo(water.height(0, 0));`
Empfehlung: Die Höhe vor setWind()/setLook() merken und danach damit vergleichen.

**TEST-003 · low · packages/twopoint5d-testing/web-test-runner.config.js:55** — Debug-Modus eines Watch-Laufs: die Firefox-Seite immer im sichtbaren Browser öffnen
Weitere Stellen: `packages/twopoint5d-testing/web-test-runner.config.js:33`
onePagePerBrowser() gibt jeder gleichzeitigen Firefox-Seite einen eigenen Prozess und nimmt einen Browser erst wieder, wenn sein Context geschlossen ist. Im Debug-Modus eines Watch-Laufs schließt der Launcher den Context nie. Ab dem zweiten Debuggen in derselben Sitzung landet die Seite deshalb in einem unsichtbaren Browser. Kein Script des Repos startet einen Watch-Lauf, das Gate ist nicht betroffen; der Kommentar über den Pools nennt den sichtbaren Browser ohne diese Einschränkung. Aufgefallen in Remediation-Lauf vom 2026-12-29.
Beleg: Urteil des Reviewers zum Umbau von `createBrowserContext` für Firefox (e6a59451), am Code gelesen.
Empfehlung: Im Debug-Browser jede Seite ohne Pool öffnen, also `browser.newContext()` direkt zurückgeben, und den Kommentar daran anpassen.
