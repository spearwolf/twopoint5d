# Paket 3 — Nachrunde: Architektur-Doku gegen die Manifeste

Gehört zu `./remediation-plan.md`. Dort stehen Marke, Hash und der Stand des
Laufs, hier die Einzelheiten dieses Pakets. Bei Widerspruch gilt der Plan.

- Findings: keine aus der `audit.json`; zwei Nebenbefunde aus Paket 2, dazu die Stellen
  derselben Ursache aus Zug 0 (unten)
- Ziel: Was `docs/architecture.md` und `AGENTS.md` über Targets, Inputs, Katalog, Workflows
  und Prüfungen aufzählen, steht so auch in `project.json`, den Manifesten und `.github/`.
- Modell: mittlere Stufe
- Effort: low
- Dateien:
  - `docs/architecture.md` (§2, §3, §4, §5, §6)
  - `AGENTS.md`

## Vorgehen

Nur diese zwei Dateien, kein Code, keine Konfiguration. Die Texte unten sind fertig und
gegen den Code geprüft: einsetzen, an die Zeilenbreite der Nachbarn umbrechen (rund 90
Zeichen; ein Code-Span bleibt möglichst auf einer Zeile), nichts dazuschreiben und die
Absätze daneben nicht umbauen. Zeilennummern gelten für 8cf0623a; von unten nach oben
gearbeitet bleiben sie gültig. Überschriften bleiben, wie sie sind, `AGENTS.md` verlinkt
`#5-shared-dependency-versions`. Englisch, ohne Finding-IDs, ohne Rückblick auf den
Vorzustand. Vor dem ersten Edit `AGENTS.md` lesen.

### 1. `docs/architecture.md` §2

**Zeilen 36–38**, der Satz »A spec that imports a package outside that list adds it there;
otherwise a bump of that package leaves an old result standing in the cache.« wird:

> A spec that loads a package outside that list adds it there, or to the inputs of its own
> targets, as the lookbook does with `marked` and `yaml`; otherwise a bump of that package
> leaves an old result standing in the cache.

**Zeilen 46–51**, der ganze Absatz (beide Vitest-Projekte haben `testTimeout: 30_000`,
`packages/twopoint5d/vite.config.ts`):

> The library's Vitest config splits its specs into two projects, each with 30 seconds per
> test: `allocations`, the allocation specs (`src/**/hot-path-allocations*.spec.ts`), and
> `specs`, everything else. `test` runs both. The allocation specs measure heap bytes over
> tens of thousands of hot-path calls; under V8 coverage those calls run some five times
> slower, and on a shared CI runner a single test takes anywhere from 3.5 to 6 seconds, so
> under Vitest's default timeout of 5 seconds the clock would decide the verdict instead of
> the bytes.

**Zeilen 63–64**, »It adds the target `allocations`, … cached with the same inputs.« (das
»It« zeigt nach dem Absatz davor auf das Lookbook) wird:

> The library also adds the target `allocations`, the project `allocations` without
> coverage, cached with the inputs of `test`.

Zeile 66, »It also adds the target `bench`«, bleibt.

**Zeilen 76–80**, der ganze Absatz über die Konsumenten:

> The consumers of the library — `test`, `quick` and `typecheck` of `twopoint5d-testing`,
> `build`, `typecheck`, `test` and `coverage` of `lookbook` — take its build output as input
> (`{"dependentTasksOutputFiles": "**/*", "transitive": true}`), not its sources. They
> import its code only as `@spearwolf/twopoint5d`, that is from `dist/`, so a change to a
> spec of the library leaves them in the cache, and a changed `dist/` does not. `dist/`
> holds the agent package beside the code (§4), so a change to a guide, a catalog entry or
> the skill runs every one of them again, the browser tests included. What a consumer reads
> from the library's directory outside `dist/`, its inputs name: `twopoint5d-testing:test`
> and `:quick` the fixtures under `src/**/fixtures/`, `lookbook:build` and
> `lookbook:typecheck` the guides, the catalog and the changelog, `lookbook:build`
> `README-pkg.md` as well, `lookbook:test` and `:coverage` the few files the modules and
> specs of the site import.

Gemessen in einem Wegwerf-Klon, je Änderung ein Lauf aller sieben Targets: Spec der Library
→ alle aus dem Cache; Guide, Katalogeintrag, `SKILL.md`, Quelltext → keins aus dem Cache;
`CHANGELOG.md` → `lookbook:build` und beide `typecheck` laufen neu; `README-pkg.md` →
`lookbook:build`, `:test`, `:coverage` und `twopoint5d-testing:typecheck` laufen neu; Fixture →
`twopoint5d-testing:test` und `:quick` laufen neu.

**Zeilen 82–91**, zwei Stellen im Absatz über `twopoint5d-testing:typecheck`:
- »`twopoint5d-testing:typecheck` is the one consumer that also reads Markdown, so for it a
  Markdown file is an input.« wird »`twopoint5d-testing:typecheck` reads every Markdown file
  git tracks, so each of them is an input.« (Auch `lookbook:build` und `:typecheck` haben
  Markdown als Input.)
- »Its inputs are that build output, the tests, the package's tsconfigs and test runner
  configs, `package.json`, the modules of the check, the tsconfig reader it shares with
  `checkNameableTypes` and every Markdown file git tracks:« wird

> Its inputs are that build output, the tests, the tsconfigs of the package and of the root,
> the test runner configs, `package.json`, the modules of the check, those under
> `scripts/shared/` — the tsconfig reader it shares with `checkNameableTypes` and the fence
> reader it shares with the checks of the guides among them — and every Markdown file git
> tracks:

  Der Rest des Absatzes bleibt.

**Zeile 102**: »The inputs of `test`, `coverage` and `allocations` are« wird »The inputs of
the library's `test`, `coverage` and `allocations` are«.

**Zeilen 109–115**, der ganze Absatz:

> Specs read files at runtime that no import names, and an import alone makes no file an
> input. The lookbook's `test` and `coverage` therefore name the `.json` and `.fnt` files
> under `public/assets/`, one by one the files outside the app that the modules and specs
> under `src/site/` import, and, as external dependencies, `marked` and `yaml`, which
> modules under `src/site/` import and `vitestDefaults` does not list. The browser tests
> load fixtures of the library and images and atlases of the lookbook by URL:
> `twopoint5d-testing:test` and `:quick` name the fixtures as a whole and the files of the
> lookbook one pattern at a time, not the whole directory, so that a change to other art
> does not start the suite anew. `scripts/nxInputs/browserTestAssets.test.mjs` holds them to
> the files the tests name.

**Zeilen 121–123**, der ganze Absatz:

> Named inputs worth knowing: `sharedTsconfigs` (root + project tsconfig),
> `makePackageJson` (everything that feeds the publish manifest, the root `package.json`
> included) and `agentPackage` (the catalog, the Markdown files right under `docs/` and
> their images, the skill, and the scripts that write them into `dist/`) — change anything
> in the last two and the library rebuilds.

### 2. `docs/architecture.md` §3

**Zeilen 271–272**: »Every checkout, here and in `deploy.yml`, sets
`persist-credentials: false`:« wird »Every checkout, in every workflow, sets
`persist-credentials: false`:« (auch `bench.yml` und `pages.yml`). Der Rest des Satzes bleibt.

**Zeilen 392–394**, »The Node line stands in the key because the Nx hash of a task leaves it
out: the Node 26 job would otherwise replay the results of the Node 24 job and check
nothing.« widerspricht §2 (`vitestDefaults` hasht `node --version`) und wird:

> The Node line stands in the key because the Nx hash of the build and of the type checks
> leaves it out — the Vitest targets alone count it (§2) —: the Node 26 job would otherwise
> replay the results of the Node 24 job and check nothing.

### 3. `docs/architecture.md` §4

§4 steht nicht im Bereich des Grobplans. Aufgenommen, weil §2 jetzt auf ihn verweist, der
dritte Schritt des Builds dort fehlt und die Ausnahmen unter `scripts/` wortgleich in
`AGENTS.md` wiederkehren; dieselbe Ursache, dieselbe Datei.

**Zeilen 417–418**, der erste Satz wird:

> `packages/twopoint5d`'s `build` is `tsc -p tsconfig.build.json` into `dist/lib/`, followed
> by `scripts/makePackageJson.mjs` and `scripts/makeAgentPackage.mjs`. The last one writes
> the agent package beside `lib/`: `CAPABILITIES.md` from the catalog, `catalog/`, `docs/`
> with the guides and their images, and `skills/using-twopoint5d/`.

**Zeilen 451–453**, »The logic of both scripts lives in `scripts/makePackageJson/` and
`scripts/publishNpmPkg/`, next to its `node --test` specs; the scripts themselves only wire
it up.« wird:

> The logic of these scripts and of `publishNpmPkg.mjs` lives in `scripts/makePackageJson/`,
> `scripts/agentPackage/` and `scripts/publishNpmPkg/`, next to its `node --test` specs; the
> scripts themselves only wire it up.

**Zeile 491**: »one of those three files that is missing« wird »one of those three files or
a file of the agent package that is missing« (`scripts/publishNpmPkg/releaseFiles.mjs`).

**Zeilen 564–567**, der ganze Absatz:

> Changes to what builds, checks or publishes the package are changes to the publish
> pipeline: `scripts/makePackageJson*`, `scripts/makeAgentPackage.mjs` with
> `scripts/agentPackage/`, `scripts/checkNameableTypes*`,
> `scripts/checkPeerDependenciesOnly*`, `scripts/publishNpmPkg*` and what these import from
> `scripts/catalog/` and `scripts/shared/`. Treat them accordingly. Nothing else under
> `scripts/` publishes anything: `scripts/ci/` holds the cache server of the CI workflow, the
> lock of the local gate and the setup of the Git hooks (§3), the audit filter of the
> deploy's `build` job and the comparison of the benchmark reports; the rest is the check of
> the docs' code blocks, the specs that hold the repo to itself with their checkers, the
> briefing eval and the image generators of the lookbook.

### 4. `docs/architecture.md` §5

**Zeilen 573–574**, die Aufzählung wird: »`typescript` (7), `rimraf`, `@types/node`,
`playwright`, `vitest`, `@vitest/coverage-v8` and `yaml`.« (`package.json:58`,
`apps/lookbook/package.json:35`. Vollständig: alle vier Manifeste des Workspace gegen den
Katalog gehalten.)

**Zeilen 594–598**, zwei Stellen:
- »So each of them, and every major update but those of `@types/node`, which it ignores (see
  below), comes as a pull request by itself« wird »So each of them, and every major update
  from npm but those of `@types/node`, which it ignores (see below), comes as a pull request
  by itself«.
- nach »so it comes as a pull request of its own.« ein neuer Satz (`.github/dependabot.yml`,
  Gruppe `actions`: ohne `update-types`, `cooldown` drei Tage, drei Ausnahmen):

> The actions of the workflows arrive as the group `actions`, majors included, and their
> version updates wait three days (`cooldown`); the three the publish job runs, named below,
> stay out of the group and come one by one.

**Zeilen 681–683**: »`pnpm/action-setup` in both workflows reads it from there and names no
version of its own.« wird »`pnpm/action-setup` reads it from there in every workflow that
installs and names no version of its own.« (vier: `bench.yml`, `ci.yml`, `deploy.yml`,
`pages.yml`.)

**Zeilen 693–696**, die letzten zwei Sätze des Absatzes:

> The catalog holds it for the root (the scripts), the library (its specs), the browser
> tests (their runner configs) and the lookbook, where it keeps the peers of astro, vite and
> sharp from resolving `@types/node` to the newest line. All four move together when the
> Node line changes.

### 5. `docs/architecture.md` §6

**Zeilen 704–706**, der Punkt zu Vitest im Lookbook (Specs liegen in `src/demos/`,
`src/landing/`, `src/site/` und `src/components/`):

> - Vitest in `apps/lookbook` (tag `ci`) — the logic of the demos, the landing page, the
>   site modules and the components as `*.spec.ts` next to its module, under Node without a
>   DOM. The demo pages themselves are left to the preview generator.

**Zeilen 813–817**, der Punkt zu `lookbookSiteInputs.test.mjs`:

> - `scripts/nxInputs/lookbookSiteInputs.test.mjs` runs git and Nx as well: it holds the
>   inputs of `lookbook:build` and `lookbook:typecheck` to the tracked guides and catalog
>   files, the changelog and every source file the site imports from outside the app, those
>   of `build` to the README the URL contract reads as well, and those of `test` and
>   `coverage` to the files the modules under `src/site/` import from outside the app and to
>   the tracked `.json` and `.fnt` files under `public/assets/`. It also keeps the site from
>   reading a text of the library from its `dist/`, which is as old as its last build; only
>   the manifest may come from there.

### 6. `AGENTS.md`

**Zeilen 219–221**, die Helfer der Zahlenprüfungen: nach `` `assertFiniteAtLeast()`, ``
einfügen `` `assertShare()`, `assertPositiveShare()`, `` (`src/utils/assertShare.ts`; die
Liste ist damit vollständig, `assertAnswersNode()` prüft keine Zahl).

**Zeilen 262–263**: `` `typescript` (7), `rimraf`, `@types/node`, `playwright`, `vitest`,
`@vitest/coverage-v8` `` bekommt am Ende `` , `yaml` ``; der Gedankenstrich danach bleibt.

**Zeilen 322–327**, von »`scripts/` is the publish pipeline« bis »none of which publishes
anything.« (der Satz davor und der danach bleiben):

> `scripts/makePackageJson*`, `scripts/makeAgentPackage.mjs` with `scripts/agentPackage/`,
> `scripts/checkNameableTypes*`, `scripts/checkPeerDependenciesOnly*`,
> `scripts/publishNpmPkg*` and what these import from `scripts/catalog/` and
> `scripts/shared/` are the publish pipeline — changes there can break the published
> package. Nothing else under `scripts/` publishes anything.

**Zeilen 345–347**, »in the library and under `apps/lookbook/src/demos/`, where they hold the
logic helpers of the lookbook (the demo pages are left to the preview generator)« wird »in
the library and under `apps/lookbook/src/`, where they hold the logic of the demos, the
landing page and the site (the demo pages are left to the preview generator)«.

**Zeilen 421–427**, die Größen der Module (gezählt mit `wc -l` über `*.ts`, in der ersten und
dritten Gruppe ohne `*.spec.ts` und `*.bench.ts`, in der zweiten mit ihnen; `fields`,
`particles` und `picking` fehlten, `stage`, `sprites` und `stage-art` sind gewachsen). Der
Text von »`controls`, `text` and `utils` hold« bis »buries the part you need.« wird:

> `controls`, `text` and `utils` hold about 1k lines each or less without their specs,
> `grass`, `ground-shadows`, `ground-tracks`, `meshes`, `particles`, `picking`, `scatter`,
> `terrain`, `water` and `wind` 1k to 3k with their specs, and `cat src/<module>/*.ts` is one
> cheap call. The others are far larger, their specs not counted — `stage` about 16k lines,
> `sprites` about 10k, `texture` about 9k, `display` and `map2d` about 7k each with their
> subdirectories, `vertex-objects` about 6k, `fields` about 5k, `stage-art` about 4k — and a
> `cat` over one of them buries the part you need.

### Was geprüft ist und bleibt

Gegen `nx.json`, die vier `project.json`, die Manifeste, `pnpm-workspace.yaml`,
`biome.jsonc`, die Configs von Vitest und Test-Runner, alle fünf Workflows, `dependabot.yml` und die Specs
gehalten, ohne Abweichung: §1 (Tags), die `targetDefaults` in §2, die Kette des Gates samt
Reihenfolge, die fünf Jobs, Timeouts, Fristen und Aufbewahrungen in §3, die vier Launcher und
die 13 Dateien in `RENDERER_FREE_FILES`, die Grenzen des Cache-Servers, die Jobs von
`deploy.yml` und `pages.yml` in §4, die Required Checks von `main` (über die GitHub-API
gelesen, fünf), die Peer-Bereiche von `@astrojs/check` und `nx` in §5, die 24 Punkte der
Spec-Liste und die neun als Kindprozess gestarteten Skripte in §6, die sechs Skripte mit
eigenen Exit-Codes und die Liste der Specs in `AGENTS.md`, §7.

Bewusst nicht angefasst:
- `docs/architecture.md:162`: das Kommando des Hooks steht dort ohne
  `--no-errors-on-unmatched`; der Satz beschreibt die Prüfung, nicht die Kommandozeile.
- `mise.toml:3` nennt pnpm `10.27`, `packageManager` 10.34.10. Beide liegen in `engines`,
  und pnpm 10 wechselt selbst auf die Version aus `packageManager`; falsch ist nichts, und
  §5 behauptet dazu nichts.
- Die Liste der Maße mit Fallback in `AGENTS.md` (`Display#pixelZoom` und so weiter) ist eine
  Regel der öffentlichen API, keine Aufzählung des Gerüsts.
- Mess-Angaben mit Versionsnummer (Playwright 1.63.0/1.65.0, Chromium 158) nennen, womit
  gemessen wurde, nicht was installiert ist.

Kein Regressionstest: reine Doku, kein Korrektheitsfehler im Code. Kein CHANGELOG-Eintrag:
kein Nutzer der Library sieht etwas davon.

- Verify: `pnpm lint && pnpm build && pnpm typecheck && pnpm test:scripts`
  (Beide Dateien sind Inputs von `twopoint5d-testing:typecheck`. Kein `lookbook:coverage`
  und kein `test:browser`: keins der beiden liest sie; `pnpm run ci` läuft im Abschluss.)
  Dazu `git diff --stat`: genau `AGENTS.md` und `docs/architecture.md`.
- Commit: `docs: name every consumer of the library, every catalog tool and the whole publish pipeline in the monorepo docs`
  Body in Stichpunkten: welche Änderung welche Konsumenten der Library aus dem Nx-Cache
  wirft; `yaml` im Katalog, `@types/node` in vier Projekten, die Gruppe `actions` von
  Dependabot; der dritte Schritt des Builds und welche Skripte zur Publish-Pipeline gehören;
  Orte der Lookbook-Specs und Größen der Module.
- Verlauf:
  - 2026-12-30 Zug 0: Detailplan steht · beide Nebenbefunde unverändert
    (`docs/architecture.md:573`, `AGENTS.md:262`; `docs/architecture.md:76`, dort fehlen auch
    `lookbook:test` und `:coverage`) · 23 weitere Stellen derselben Ursache dazugenommen ·
    Folge aus Paket 1 (`@types/node` im Testpaket, §5) hier eingeplant · ein Nebenbefund mit
    anderer Ursache in »Offene Befunde« · Restplan: kein weiteres Paket, nichts umzusortieren
  - 2026-12-30 Zug 1: Implementierer beauftragt, mittlere Stufe (sonnet), Effort low, Report `paket-3.impl-0.json`
  - 2026-12-30 Zug 2: FERTIG · `AGENTS.md`, `docs/architecture.md` geändert, Arbeitsbaum schmutzig · eigener Verify exit=0 (`paket-3.verify.log`, 525/525 Script-Specs)
  - 2026-12-30 Zug 3: Reviewer (sonnet, medium): Schritte 1–6 erfüllt, 1 wichtig, 5 klein, 2 Nebenbefunde · Diff `paket-3.diff`, Report `paket-3.review-0.json`
  - 2026-12-30 Zug 4, Runde 1: offen war der Satz zu `lookbookSiteInputs.test.mjs` in `docs/architecture.md` §6 (der Text dieser Datei war dort falsch: der Spec prüft Importe, nicht jedes Lesen) · an denselben Implementierer (Resume), die kleinen Befunde und `AGENTS.md:59`, `apps/lookbook/vitest.config.ts:16` (Kommentar) als Stellen derselben Ursache mit · zurück: FERTIG, eigener Verify exit=0 (`paket-3.verify-1.log`, dazu `lookbook:coverage`) · Reviewer (sonnet, low): alle acht Aufträge behoben, nichts Neues (`paket-3.r1.diff`, `paket-3.review-1.json`)
  - 2026-12-30 Zug 5: committet als d0662069, drei Dateien

## Urteil des Reviewers

Finding-IDs hat das Paket keine. Je Schritt, Stand d0662069:

- Schritt 1 (§2): behoben, `docs/architecture.md:36-39`, `:47-53`, `:65-66`, `:78-89`, `:91-136`; `package.json` als Input von `lookbook:build`/`:typecheck` und `docs/guides.json` in `agentPackage` in Runde 1 ergänzt
- Schritt 2 (§3): behoben, `docs/architecture.md:285-286`, `:406-408`
- Schritt 3 (§4): behoben, `docs/architecture.md:432-436`, `:468-470`, `:508-509`, `:581-591`; die drei Skripte in Runde 1 beim Namen genannt
- Schritt 4 (§5): behoben, `docs/architecture.md:595-597`, `:619-624`, `:708-709`, `:719-722`; damit auch die Folge aus Paket 1
- Schritt 5 (§6): behoben, `docs/architecture.md:730-732`, `:839-847`; in Runde 1 auf Importe eingegrenzt
- Schritt 6 (`AGENTS.md`): behoben, `:219-224`, `:263-264`, `:324-328`, `:346-348`, `:423-433`

Kleine Befunde: alle in Runde 1 behoben; `@types/node` in der Commit-Message steht in Backticks.
Der Wortlaut in `docs/architecture.md` §2, §4, §6 und `AGENTS.md` weicht an diesen Stellen vom »Vorgehen« oben ab, es gilt der Commit.
`sprites` misst ohne `*.spec.ts` und `*.bench.ts` 10.418 Zeilen, »about 10k« bleibt.
Nebenbefund `scripts/nxInputs/lookbookSiteInputs.test.mjs:6`, `:96`: `→ Scope`, neuer Fund, die Scope-Regel nimmt jede Severity. Nicht hier behoben: Code eines Specs, das Paket ist auf Doku begrenzt.

## Herkunft der Stellen

Vorbestehend, bis auf eine: `docs/architecture.md:693–696`, »All three move together«, ist
seit 995c1319 falsch, weil Paket 1 `@types/node` ins Testpaket aufgenommen und den Satz nicht
nachgezogen hat. Eine Folge von Paket 1, kein eigenes Paket: dieselbe Ursache wie der Rest.

Die Severity aller Stellen: DOC, low (geschätzt).

## Nebenbefund für die Queue

- `packages/twopoint5d-testing/project.json:16`, `:31`, `apps/lookbook/project.json:75`,
  `:97` — `test`, `quick` und die Vitest-Targets des Lookbooks nehmen über
  `"dependentTasksOutputFiles": "**/*"` das ganze `dist/` der Library als Input, lesen daraus
  aber nur Code und Manifest. Seit der Build das Agent-Paket nach `dist/` schreibt
  (727021cb), startet jede Änderung an Guide, Katalog oder Skill die Browser-Suite neu. Kein
  falsches Ergebnis, nur verschenkte Läufe. `→ Scope`: neuer Fund, die Scope-Regel nimmt jede
  Severity. Nicht hier behoben, weil der Grobplan dieses Paket auf Doku begrenzt und die
  Ursache in der Konfiguration liegt.
- Im Klon erprobt: statt des einen Eintrags zwei, `"**/dist/lib/**/*"` und
  `"**/dist/package.json"`, je mit `"transitive": true`. Danach lässt eine Guide-Änderung
  `twopoint5d-testing:test`, `:quick`, `lookbook:test` und `:coverage` im Cache, eine Änderung
  am Quelltext der Library startet alle neu. `lookbook:build` behält `"**/*"`: der
  URL-Vertrag liest `dist/CAPABILITIES.md`, das Skill und jede Markdown-Datei in `dist/`
  (`apps/lookbook/src/site/urlContractIntegration.ts:21`). Mit dem Fix ändert sich in
  `docs/architecture.md` §2 der Satz »`dist/` holds the agent package beside the code …«.
