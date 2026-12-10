# Paket 2 — Skripte: Gate-Lock, Paketauflösung, Katalog- und Markdown-Prüfungen, Lookbook-Generatoren

Gehört zu `./remediation-plan.md`. Dort stehen Marke, Hash und der Stand des
Laufs, hier die Einzelheiten dieses Pakets. Bei Widerspruch gilt der Plan.

- Findings: ASYNC-001 (low), BUG-023 (low), DX-001 (low), TYPE-004 (low), CONS-006 (low), CONS-010 (low), READ-002 (low), TEST-004 (low) · dazu Nebenbefund gleicher Ursache wie CONS-010, in Zug 0 der Fortsetzung aus »Offene Befunde« ins Paket genommen: `docs/architecture.md:452–464` — der Abschnitt zu `publishNpmPkg.mjs` nennt nur Exit 1, nicht die Exit 0 für eine `-dev`-Version und eine schon veröffentlichte (low)
- Ziel: Die Node-Skripte des Repos übernehmen Locks atomar, prüfen ihre Eingaben, teilen einen Fence-Leser und ein Generator-Gerüst, folgen einem Exit-Code-Vertrag und stehen unter `noFloatingPromises`.
- Modell: mittlere Stufe — gilt für die Fortsetzung (Abschnitt »Fortsetzung ab Runde 1«): drei Kommentarzeilen, ein Doku-Satz und ein `try` samt Regressionstest, alles mit Wortlaut vorgegeben; ein frischer Implementierer bekommt diesen Abschnitt als Auftrag. Zug 1 bis Runde 2 liefen auf der stärksten Stufe (Race im Lock, Fence-Umbau über drei Module) — beides liegt erledigt und bestätigt im Stash
- Effort: low — exakter Auftrag; Zug 1 bis Runde 2 liefen mit medium bzw. low
- Dateien:
  - geändert: `scripts/ci/runExclusive.mjs`, `scripts/makePackageJson/resolveDependencies.mjs`, `scripts/makePackageJson/resolveDependencies.test.mjs`, `scripts/catalog/checkCatalog.mjs`, `scripts/catalog/markdown.mjs`, `scripts/catalog/markdown.test.mjs`, `scripts/agentPackage/packageLinks.mjs`, `scripts/agentPackage/packageLinks.test.mjs`, `scripts/checkDocSnippets/extractSnippets.mjs`, `scripts/checkPeerDependenciesOnly.mjs`, `scripts/checkPeerDependenciesOnly/checkPeerDependenciesOnly.test.mjs`, `scripts/ci/nxCacheServer.mjs`, `scripts/ci/nxCacheServer/nxCacheServer.test.mjs`, `scripts/lookbook/generateLandingStills.mjs`, `scripts/lookbook/generateDemoPreviews.mjs`, `scripts/lookbook/landingStills.mjs`, `scripts/lookbook/demoPreviewConfig.mjs`, `scripts/lookbook/demoPreviewConfig.test.mjs`, `biome.jsonc`, `nx.json` (named input `agentPackage`), `AGENTS.md`, `docs/architecture.md` (§3 Lint-Absatz, §6)
  - neu: `scripts/ci/runExclusive/lockFile.mjs`, `scripts/ci/runExclusive/lockFile.test.mjs`, `scripts/shared/markdownFences.mjs`, `scripts/lookbook/captureFlags.mjs`, `scripts/lookbook/previewBrowser.mjs`
  - Fortsetzung: dazu `scripts/makePackageJson.mjs`, `scripts/makeAgentPackage.mjs`, `scripts/publishNpmPkg.mjs` (je eine Kopfzeile, kein Code); erneut `scripts/ci/nxCacheServer.mjs`, `scripts/ci/nxCacheServer/nxCacheServer.test.mjs`, `docs/architecture.md`
- Kein CHANGELOG-Eintrag: nichts davon erreicht das veröffentlichte Paket (`packages/twopoint5d/CHANGELOG.md` beschreibt die Library). Der Link-Rewrite des Agent-Pakets (`packageLinks.mjs`) läuft im Build, ändert für die heutigen Guides aber kein Byte — Schritt 0 und der Abschluss von Teil 4 belegen das.
- Verify: `pnpm run ci`
- Commit: `fix(scripts): take over an orphaned gate lock atomically, resolve a workspace package by its own name, read Markdown fences in one place, share the lookbook generators' scaffold, and hold the scripts to one exit-code contract and the promise lint rules`
- Verlauf:
  - 2026-12-10 Zug 0: Detailplan steht · alle acht Findings unverändert, nur verschoben (Einzelheiten unter »Abgleich«) · keine offenen Folgen im Plan · aus »Offene Befunde« nichts übernommen (keine gemeinsame Ursache) · Restplan unverändert
  - 2026-12-10 Zug 1: Implementierer beauftragt (opus, effort medium), Report nach `paket-2.impl-0.json`
  - 2026-12-10 Zug 2: Report FERTIG_MIT_VORBEHALT (Teil 8: Override `noFloatingPromises: off` nur für `apps/lookbook/src/try/code-samples/**`, 11 Befunde `display.start();`) · 22 Dateien geändert, 5 neu · Arbeitsbaum schmutzig · Verify `pnpm run ci` exit=0 (`paket-2.verify.log`)
  - 2026-12-10 Zug 3: Reviewer beauftragt (opus, effort medium), Diff `paket-2.diff`
  - 2026-12-10 Zug 3: Urteil — alle acht Findings behoben · wichtig: `AGENTS.md` »Exit codes of the scripts« verweist auf Kopfkommentare, die `makePackageJson.mjs`, `makeAgentPackage.mjs`, `publishNpmPkg.mjs` nicht haben · klein: Manifest `null` in `checkPeerDependenciesOnly.mjs:61` endet mit Stacktrace/Exit 1, Umbruch `AGENTS.md:17`, `docs/architecture.md:197`, Teil-8-Abweichung berechtigt
  - 2026-12-10 Zug 4 Runde 1: offen 1 wichtig + 2 klein (Manifest `null` als Folge des neuen Vertrags mitgenommen) → derselbe Implementierer per Resume (opus, medium), Report `paket-2.impl-1.json` · zurück: FERTIG, alle drei erledigt (AGENTS-Absatz neu, `publishNpmPkg.mjs` exit 0 bei Zeile 48 und 83 genannt; Regressionstest `stops with a message when package.json is not an object: exit code 2, no stack trace` vor dem Fix rot; Umbruch an `AGENTS.md:79`, `docs/architecture.md:660`, `:695`) · Verify exit=0 (`paket-2.verify-1.log`) · Reviewer gezielt (sonnet, medium), Diff `paket-2.r1.diff` · Urteil: alle drei behoben · neu wichtig: `AGENTS.md` »Exit codes« sagt »each on a line of stderr«, `generateDemoPreviews.mjs`, `generateLandingStills.mjs`, `compareBenchResults.mjs` melden auf stdout (Satz stammt aus Runde 0) · klein: `countHandRolled.mjs` fehlt bei den Ausnahmen, Stummelzeilen `AGENTS.md:84`, `docs/architecture.md:663`, `readdirSync` ohne `try` in `checkPeerDependenciesOnly.mjs` (ungeprüft)
  - 2026-12-10 Zug 4 Runde 2: offen 1 wichtig + 3 klein → frischer Implementierer (opus, effort low, stärkste Stufe schon erreicht), Report `paket-2.impl-2.json` · zurück: FERTIG, alle vier erledigt (»and names it in its output«, »Six scripts« mit `countHandRolled.mjs`, Umbruch `test:scripts`-Punkt und Publish-Absatz, `readdirSync` in `try` mit Regressionstest `stops with a message when a directory below the package cannot be read: exit code 2, no stack trace`, vor dem Fix rot) · Verify exit=0 (`paket-2.verify-2.log`) · Reviewer gezielt (sonnet, medium), Diff `paket-2.r2.diff` · Urteil: Befunde 2–4 behoben, 1 teilweise · zurückgekehrt (wichtig): `AGENTS.md:277–278` »Six scripts keep codes of their own, and their header comments say so« — `makePackageJson.mjs`, `makeAgentPackage.mjs`, `publishNpmPkg.mjs` haben keinen Kopfkommentar (beginnen in Z. 1 mit `import`); derselbe Befund war in Runde 1 erledigt und kam mit Runde 2 zurück · klein: `scripts/ci/nxCacheServer.mjs:37` `fs.mkdirSync` ohne `try`, `--dir <vorhandene Datei>` endet mit Stacktrace (`EEXIST`) und Exit 1 statt Exit 2
  - 2026-12-10 Zug 4: Kette dreht sich im Kreis (erledigter Befund aus Runde 1 kam in Runde 2 zurück) → Schluss nach runner.md, Paket geparkt `[!]` · Verify im gesicherten Stand grün (`paket-2.verify-2.log`, exit=0) · offene Befunde sind Folgen des eigenen Diffs
  - 2026-12-10 Stash: `paket-2-abgebrochen` (Arbeitsbaum danach sauber)
  - 2026-12-10 Zug 0 (Fortsetzung): Detailplan ergänzt, Abschnitt »Fortsetzung ab Runde 1« · Stash `paket-2-abgebrochen` (27 Dateien, Basis `c7e76b28` = HEAD) gelesen, nicht angewendet · alle acht Findings an HEAD unverändert (kein Commit seit dem ersten Zug 0), im Stash behoben · offen für die neue Kette: Kopfzeilen `makePackageJson.mjs`, `makeAgentPackage.mjs`, `publishNpmPkg.mjs`; Publish-Codes in `docs/architecture.md`; `nxCacheServer.mjs:37` · aus »Offene Befunde« übernommen: `docs/architecture.md:452–464` · keine offenen Folgen · Restplan unverändert · Modell mittlere Stufe, Effort low
  - 2026-12-10 B (Fortsetzung): `git stash apply` von `paket-2-abgebrochen` ohne Konflikt · Kette neu ab Runde 1 · Implementierer frisch beauftragt (sonnet, effort low), Report `paket-2.impl-f1.json`
  - 2026-12-10 Runde 1 (Fortsetzung): Report FERTIG, alle drei Punkte umgesetzt (Kopfzeilen, Publish-Satz in `docs/architecture.md`, `nxCacheServer.mjs` `mkdirSync` im `try` mit Exit 2; Regressionstest `stops with a message when --dir cannot be created, a file stands there: exit code 2, no stack trace` vor dem Fix rot: Status 1, `EEXIST`-Stacktrace) · Verify `pnpm run ci` exit=0 (`paket-2.verify-f1.log`) · Reviewer beauftragt (sonnet, medium), Diff `paket-2.f1.diff`
  - 2026-12-10 Zug 3 (Fortsetzung): Urteil — alle acht Findings und alle drei Fortsetzungspunkte behoben, `AGENTS.md` »Exit codes« stimmt für alle sechs Skripte (`paket-2.review-f1.json`) · keine kritischen oder wichtigen Befunde · klein: `docs/architecture.md:468` »It exits 0 …« liest sich zuerst als `npm publish` (Wortlaut war vorgegeben); Commit-Betreff ~250 Zeichen · Nebenbefund: `apps/lookbook/src/site/llmsTxt.ts:19–20` eigener Fence-Umschalter → Queue
  - 2026-12-10 Zug 5: Commit `1086a489` auf Verify `paket-2.verify-f1.log` (exit=0) · Stash `paket-2-abgebrochen` gedroppt

## Urteil des Reviewers je Finding

ASYNC-001 behoben `scripts/ci/runExclusive/lockFile.mjs:59`, `:96` · BUG-023 behoben `scripts/makePackageJson/resolveDependencies.mjs:123` · DX-001 behoben `scripts/lookbook/generateLandingStills.mjs:217` · TYPE-004 behoben `scripts/catalog/checkCatalog.mjs:21`, `:31`, `:204` · CONS-006 behoben `scripts/shared/markdownFences.mjs:75` · CONS-010 behoben `AGENTS.md:274–284`, `checkPeerDependenciesOnly.mjs`, `ci/nxCacheServer.mjs` · READ-002 behoben `scripts/lookbook/captureFlags.mjs`, `previewBrowser.mjs:19`, `:55` · TEST-004 behoben `biome.jsonc:138`, Ausnahme `:173–174` · Nebenbefund `docs/architecture.md:452–464` behoben `docs/architecture.md:468–470`

## Offen beim Parken (2026-12-10)

- wichtig: `AGENTS.md` Punkt »Exit codes of the scripts« (im Stash Z. 274–284) — der Satz »Six scripts keep codes of their own, and their header comments say so« stimmt für `makePackageJson.mjs`, `makeAgentPackage.mjs`, `publishNpmPkg.mjs` nicht; Runde 1 hatte ihn erledigt (Verweis nur für `runExclusive.mjs`, `installGitHooks.mjs`), Runde 2 hat ihn beim Aufnehmen von `briefingEval/countHandRolled.mjs` wieder auf alle sechs ausgedehnt. Zwei Wege: Verweis auf die drei Skripte beschränken, die einen Kopfkommentar haben (`runExclusive.mjs:14`, `installGitHooks.mjs:7`, `countHandRolled.mjs:7`), oder den drei anderen je eine Kopfzeile mit ihren Exit-Codes geben.
- klein, Folge des neuen Vertrags: `scripts/ci/nxCacheServer.mjs:37` — `fs.mkdirSync(dir, {recursive: true})` ohne `try`; `--dir <vorhandene Datei>` endet mit `EEXIST`-Stacktrace und Exit 1, der Kopfkommentar (Z. 5) sagt für ein falsches Argument Exit 2 zu.
- Text dieser Datei, Teil 5 (Z. 312) und Doku-Vorgabe (Z. 464): »jedes auf einer Zeile von stderr« / »each on a line of stderr« ist falsch (die Lookbook-Generatoren und `compareBenchResults.mjs` melden auf stdout); im Stash steht in `AGENTS.md` »and names it in its output«. Ein neuer Zug 0 berichtigt das hier. → Berichtigt in Zug 0 der Fortsetzung (Teil 5 und »Doku«).
- Erledigt im Stash und vom Reviewer bestätigt: alle acht Findings (Urteil `paket-2.review-0.json`), Manifest `null` und nicht lesbares Verzeichnis in `checkPeerDependenciesOnly.mjs` (je Regressionstest, vor dem Fix rot), Umbruch in `AGENTS.md` und `docs/architecture.md`. Abweichung Teil 8: Override `noFloatingPromises: off` nur für `apps/lookbook/src/try/code-samples/**` (11 Befunde `display.start();`, Golden Files der Probierstube), vom Reviewer als berechtigt eingestuft.

## Fortsetzung ab Runde 1 (Zug 0, 2026-12-10)

Grundlage: »Entscheidungen« im Plan, Eintrag »Paket 2: gesicherten Stand (Stash
`paket-2-abgebrochen`) weiterführen …« (2026-12-10). Geschrieben gegen `c7e76b28` (HEAD und
Basis des Stashs) und gegen den Stash selbst, gelesen mit
`git stash show -p --include-untracked`, nicht angewendet. Zeilennummern unten meinen den
Stand **nach** `git stash apply`.

**Stand im Stash** — 27 Dateien, davon neu `scripts/ci/runExclusive/lockFile.mjs`,
`lockFile.test.mjs`, `scripts/shared/markdownFences.mjs`, `scripts/lookbook/captureFlags.mjs`,
`scripts/lookbook/previewBrowser.mjs`. Teile 1–8 und die Doku sind umgesetzt, alle acht
Findings vom Reviewer als behoben bestätigt (`paket-2.review-0.json`). Aus der alten Kette
dazu: `checkPeerDependenciesOnly.mjs` endet bei Manifest `null` und bei einem nicht lesbaren
Verzeichnis mit Meldung und Exit 2 (je Regressionstest, vor dem Fix rot); `AGENTS.md`
»Exit codes of the scripts« (Z. 274–284) sagt »and names it in its output« und »Six scripts
keep codes of their own, and their header comments say so«, mit
`briefingEval/countHandRolled.mjs` unter den Ausnahmen; Umbrüche in `AGENTS.md` und
`docs/architecture.md`. Teil 8 steht mit dem Override allein für die Code-Samples der
Probierstube (siehe Teil 8). Verify im Stash grün (`paket-2.verify-2.log`, exit=0). Nichts
davon wird angefasst außer den drei Punkten hier.

**Was die neue Kette erledigt:**

1. **Kopfzeilen der Build- und Publish-Skripte** — damit der Satz in `AGENTS.md:277–278`
   stimmt, wie er dasteht. Jede der drei Dateien bekommt in Zeile 1 einen Kommentar mit
   ihren Codes, dann eine Leerzeile, dann das erste `import`. Am Code ändert sich nichts.
   Aus dem Code gelesen: `makePackageJson.mjs:27`, `:72`, `:82`, `:91` und
   `makeAgentPackage.mjs:22` brechen nur mit `process.exit(1)` ab; `publishNpmPkg.mjs`
   endet mit 0 bei einer `-dev`-Version (`:48`), bei einer schon veröffentlichten (`:83`)
   und nach `npm publish`, auch mit `--dry-run` (`:111`), sonst mit 1. Wortlaut:
   - `scripts/makePackageJson.mjs`:
     `// Exit: 0 when it has written dist/package.json; 1 whenever it fails, whatever the cause.`
   - `scripts/makeAgentPackage.mjs`:
     `// Exit: 0 when the agent package is in dist/; 1 whenever it fails, whatever the cause.`
   - `scripts/publishNpmPkg.mjs`:
     ```js
     // Exit: 0 when `npm publish` succeeds, a --dry-run included, and when it publishes
     // nothing because the version is a development one (-dev) or the registry lists it
     // already; 1 whenever it fails, whatever the cause.
     ```

   `AGENTS.md` bleibt, wie es im Stash steht. In Zug 0 geprüft: die Import-Leser in
   `scripts/publishNpmPkg/builtinImportsOnly.test.mjs` und
   `scripts/nxInputs/agentPackageInputs.test.mjs:56` stören sich an keinem Kommentar vor dem
   ersten `import`; jedes andere Einstiegsskript unter `scripts/` mit `process.exit` hat
   schon eine Exit-Zeile im Kopf (`scripts/lookbook/previewServer.mjs` ist ein Modul, kein
   Einstieg).
2. **Exit-Codes des Publish-Skripts in `docs/architecture.md`.** Im Absatz zu
   `publishNpmPkg.mjs` (Z. 465–469) hinter »… and what `npm publish` itself prints goes
   straight to the console.« diesen Satz einfügen:
   »It exits 0 when `npm publish` succeeds, a `--dry-run` included, and when it publishes
   nothing: for a `-dev` version and for one the registry lists already.«
   Danach den Rest des Absatzes neu umbrechen wie die Nachbarzeilen (rund 90 Zeichen), ohne
   Stummelzeile; »Never publish from …« folgt unverändert.
3. **`scripts/ci/nxCacheServer.mjs`: ein `--dir`, das sich nicht anlegen lässt, endet mit
   Exit 2.** Z. 37 `fs.mkdirSync(dir, {recursive: true});` steht ohne `try`; mit
   `--dir <vorhandene Datei>` endet der Lauf mit `EEXIST`-Stacktrace und Exit 1, während der
   Kopfkommentar (Z. 5) für ein falsches Argument 2 zusagt.
   1. **Regressionstest zuerst, rot.** In `scripts/ci/nxCacheServer/nxCacheServer.test.mjs`
      hinter dem Fall zum Port (Z. 34–47), vor »stops when it cannot listen …«:
      ```js
      it('stops with a message when --dir cannot be created, a file stands there: exit code 2, no stack trace', () => {
        const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'nx-cache-server-'));
        const file = path.join(parent, 'cache');
        try {
          fs.writeFileSync(file, '');
          const {status, stderr} = run(['--dir', file, '--port', '0']);
          assert.equal(status, 2, stderr);
          assert.match(stderr, /^nx cache server: cannot create [^\n]*: EEXIST/);
          assert.doesNotMatch(stderr, /^\s+at /m);
        } finally {
          fs.rmSync(parent, {recursive: true, force: true});
        }
      });
      ```
      Gegen den Stash rot (Status 1, Stacktrace). Kommando
      `node --test scripts/ci/nxCacheServer/nxCacheServer.test.mjs` und die rote Ausgabe in
      den Report. In Zug 0 geprüft: unter Node 24.21.0 wirft
      `fs.mkdirSync(<Datei>, {recursive: true})` `EEXIST: file already exists, mkdir '…'`.
   2. **Fix** an Z. 36–37, in der Form von `readInput()` in `scripts/makePackageJson.mjs:22–29`:
      ```js
      const dir = path.resolve(values.dir);
      try {
        fs.mkdirSync(dir, {recursive: true});
      } catch (error) {
        console.error(`nx cache server: cannot create ${dir}: ${error instanceof Error ? error.message : String(error)}`);
        process.exit(2);
      }
      ```
   3. **Kopfkommentar** Z. 5 wird zu:
      ```js
      // Exit: runs until stopped; 2 when an argument is missing or wrong, when --dir cannot be
      // created, or when the server cannot listen.
      ```
   4. **`docs/architecture.md` §6** (Z. 696–697): »`scripts/ci/nxCacheServer.mjs` with a
      command line it refuses and a port it cannot listen on« → »… with a command line it
      refuses, a `--dir` it cannot create and a port it cannot listen on«. Neu umbrechen:
      jedes Skript der Aufzählung beginnt weiter eine Zeile, keine Stummelzeile mitten im
      Absatz.

Danach: `node --test scripts/ci/nxCacheServer/nxCacheServer.test.mjs` grün (5 Fälle),
`pnpm exec tsc -p scripts/tsconfig.json` sauber, dann das volle Gate. Der `diff -r` aus
Teil 4, Schritt 7 gilt weiter: keiner der drei Punkte ändert ein Byte des Agent-Pakets.
Kein CHANGELOG-Eintrag (nichts davon erreicht das veröffentlichte Paket).

## Vorgehen

Acht voneinander unabhängige Teile, dazu die Doku. Für alle gilt:

- Code, Kommentare und Doku auf Englisch, im Ton der Nachbarzeilen. Keine Finding-IDs,
  nirgends. Kein Satz über den Vorzustand (»früher«, »no longer«, »now«, »removed«,
  »instead of …«) in Code, Kommentaren oder Doku — nur in der Commit-Message.
- Jede Datei unter `scripts/` steht unter `noImplicitAny` und der strikten Root-Config
  (`pnpm exec tsc -p scripts/tsconfig.json`, unter anderem `noUncheckedIndexedAccess` und
  `noPropertyAccessFromIndexSignature`): jeder Parameter und jede nicht ableitbare Variable
  trägt einen JSDoc-Typ, ohne `any` und ohne `@ts-*`. Ein Cast nur mit einem Kommentar, der
  sagt, warum er stimmt.
- Meldungen beginnen mit ihrem Subjekt (`runExclusive: …`, `makePackageJson: …`).
- Bei jedem Teil mit Korrektheitsfehler (1, 2, 4, 5): **zuerst den Regressionstest, rot
  sehen, dann beheben.** Kommando und rote Ausgabe gehören in den Report.
- Empfohlene Reihenfolge: 0, 2, 3, 5, 8, 1, 4, 6/7, Doku. Nach jedem Teil
  `pnpm exec tsc -p scripts/tsconfig.json` und die betroffenen Specs
  (`node --test <datei>`), am Ende das volle Gate.

### 0. Schnappschuss des Agent-Pakets (vor jeder Änderung)

Auf dem sauberen Baum: `pnpm build:twopoint5d`, dann
`cp -r packages/twopoint5d/dist/docs packages/twopoint5d/dist/skills packages/twopoint5d/dist/CAPABILITIES.md /tmp/claude-1000/s/414776442876/scratchpad/remediation/paket-2.agentpkg-before/`
(Verzeichnis vorher anlegen). Das Arbeitsverzeichnis liegt außerhalb des Repos; nichts
davon ins Projekt.

### 1. Gate-Lock: einen verwaisten Lock atomar übernehmen (ASYNC-001)

Stand: `scripts/ci/runExclusive.mjs:86–110` (`acquire()`): nach `EEXIST` liest Z. 101
den Owner, und ist er tot, löscht Z. 104 per `fs.rmSync(lockPath)` — was immer in diesem
Moment unter `lockPath` liegt. Lesen zwei Läufe denselben toten Owner, löscht der zweite
den frischen Lock des ersten, und beide laufen. Der Kommentar Z. 83–84 nennt die Lücke.

1. **Herausziehen, Verhalten unverändert.** Neue Datei `scripts/ci/runExclusive/lockFile.mjs`
   (Kopfkommentar ein Satz: der Lock von `runExclusive.mjs`, apart from its command line so
   a spec can drive it). Hinein, Logik wörtlich wie heute:
   - `/** @typedef {{pid: number, startedAt: string, command: string}} Owner */`
   - `export function isProcessAlive(pid)` — `isAlive()` aus Z. 46–54, unverändert.
   - `readOwner()` aus Z. 62–77, mit `lockPath` als Parameter (nicht exportiert).
   - `export function acquireLock(lockPath, owner, isAlive = isProcessAlive)` — Z. 86–110,
     mit `owner` als Parameter statt der Konstante in Z. 87; der Entwurf heißt weiter
     `` `${lockPath}.${owner.pid}` ``. Rückgabe `Owner | null` wie heute. Die Meldung in
     Z. 106 bleibt wörtlich (`runExclusive: cannot take …`).
   - `export function releaseLock(lockPath, pid)` — Z. 112–114, mit `pid` statt
     `process.pid`.

   `runExclusive.mjs` importiert `acquireLock` und `releaseLock`, baut
   `const owner = {pid: process.pid, startedAt: new Date().toISOString(), command: positionals.join(' ')}`
   und ruft `acquireLock(lockPath, owner)`; `process.on('exit', …)` und der `exit`-Handler
   des Kindes rufen `releaseLock(lockPath, process.pid)`. Die unbenutzten Importe (`fs`,
   `path`) fallen weg. Danach `node --test scripts/ci/runExclusive/runExclusive.test.mjs`:
   grün, alle 12 Fälle.
2. **Regressionstest, rot.** Neue Datei `scripts/ci/runExclusive/lockFile.test.mjs`
   (`node:test`, `node:assert/strict`; `beforeEach`/`afterEach` mit `fs.mkdtempSync` wie in
   `runExclusive.test.mjs:16–23`, `deadPid()` wie dort Z. 33–37). Ein Fall:
   `it('leaves alone a lock another run took over between reading its dead owner and dropping it, and answers that run', …)`:
   - `dead = {pid: deadPid(), startedAt: '2026-10-24T07:02:46.000Z', command: 'pnpm run ci:gate'}`
     in den Lock schreiben (`` `${JSON.stringify(dead)}\n` ``).
   - `other = {pid: process.ppid, startedAt: '2026-10-24T07:02:47.000Z', command: 'pnpm run ci:gate'}`
     — `process.ppid` lebt.
   - `isAlive`-Stub: für `dead.pid` ersetzt er den Lock durch den von `other` (erst
     `fs.rmSync(lock)`, dann `fs.writeFileSync(lock, …)`) und gibt `false` zurück; das ist der
     Moment, in dem ein zweiter Lauf den Lock übernimmt. Für jede andere pid
     `pid === other.pid`.
   - `acquireLock(lock, {pid: process.pid, startedAt: '2026-10-24T07:02:48.000Z', command: 'test'}, isAlive)`
   - erwartet: Rückgabe `deepEqual` `other`; der Lock enthält `other`; `fs.readdirSync(dir)`
     ist genau `['gate.lock']` (kein Entwurf, keine beiseite gelegte Datei).

   Gegen den Stand aus Schritt 1 läuft der Fall rot (Rückgabe `null`, der Lock gehört dem
   Test). Ausgabe in den Report.
3. **Fix.** In `lockFile.mjs`:
   - `readOwner` aufteilen: `readLockText(file)` gibt den Text oder `undefined` bei
     `ENOENT`; `parseOwner(text)` gibt `Owner | null` (Logik von Z. 70–76).
   - Neue Funktion `dropOrphan(lockPath, text, pid)`: verschiebt den Lock per
     `fs.renameSync(lockPath, aside)` mit `` aside = `${lockPath}.${pid}.stale` `` (`.gitignore`
     deckt `.nx/ci-gate.lock*`). `ENOENT` beim Rename: ein anderer Lauf war schneller —
     `return`. Dann `fs.readFileSync(aside, 'utf8') === text`: das ist der gelesene verwaiste
     Lock, er bleibt weg. Sonst hat ein anderer Lauf ihn zwischen Lesen und Rename
     übernommen: `fs.linkSync(aside, lockPath)` legt ihn zurück; `EEXIST` dabei wird
     geschluckt (ein dritter Lauf hat in dieser Lücke seinen eigenen verlinkt — der bleibt),
     jeder andere Fehler fliegt. `aside` wird in einem `finally` mit
     `fs.rmSync(aside, {force: true})` entfernt.
   - In `acquireLock` nach `EEXIST`: `const text = readLockText(lockPath)`;
     `undefined` → `continue`; `holder = parseOwner(text)`; lebt er → `return holder`;
     sonst `dropOrphan(lockPath, text, owner.pid)`. Fünf Versuche wie heute.
   - `releaseLock`: `readLockText` + `parseOwner`, Verhalten wie heute.
   - Der JSDoc von `acquireLock` ersetzt den Satz aus Z. 83–84 durch das, was jetzt gilt:
     the lock of a dead owner is moved aside, which only one run can do, and dropped only
     if it is still the one read; a lock another run took over in between goes back. The
     one gap left is the moment it is away: a third run that links its own lock then keeps
     it, beside the run whose lock went back. Der Rest des Kommentars (Entwurf, `link()`)
     bleibt.
   - Danach: `lockFile.test.mjs` grün, `runExclusive.test.mjs` grün.

### 2. Workspace-Paket am `name` seines Manifests prüfen (BUG-023)

Stand: `scripts/makePackageJson/resolveDependencies.mjs:105–133` liest für `*`,
`workspace:*`, `workspace:^`, `workspace:~` die Version aus
`packages/<Name ohne Scope>/package.json`, ohne zu prüfen, ob das Manifest dieses Paket
ist.

1. **Regressionstest, rot.** In `resolveDependencies.test.mjs`: im `before` (Z. 12–20)
   `writeManifest('clash', {name: '@scope/clash', version: '5.6.7'});`. Neuer Fall nach
   Z. 100:
   `it('a dependency whose unscoped name matches a directory under packages/ that holds another package stays as it is', …)`:
   - `resolve({'@other/clash': 'workspace:*'}, {})` → `{'@other/clash': 'workspace:*'}`
   - `resolve({'@other/clash': 'workspace:~'}, {})` → unverändert
   - `resolve({'@other/clash': '*'}, {}, {'@other/clash': '^1.0.0'})` → `{'@other/clash': '*'}`
     (auch die Root-Version springt nicht ein — der Ordner unter `packages/` ist eine
     Fehlkonfiguration, und die Ablehnung hält sie auf, bevor eine npm-Version entsteht,
     die sich nicht mehr ändern lässt)

   Vor dem Fix rot (`^5.6.7` bzw. `~5.6.7`).
2. **Fix** nach dem Parse (Z. 113–120), vor der Versionsprüfung (Z. 122):
   ```js
   if (pkgJson?.name !== pkgName) {
     console.warn(
       `makePackageJson: ${pkgJsonPath} is the package ${JSON.stringify(pkgJson?.name)}, not ${pkgName}, which ${referencedFrom} names as ${specifier}`,
     );
     return undefined;
   }
   ```
   Der Kommentar Z. 109–111 bekommt den Halbsatz, dass ein Manifest unter `packages/`, das
   einen anderen Namen trägt, wie ein unlesbares zählt. Der Doc-Kommentar von
   `resolveDependencies` (Z. 17–21) bleibt, er stimmt weiter.

Abweichung von der Empfehlung: keine.

### 3. Typen in `checkCatalog.mjs` statt `any` (TYPE-004)

In Zug 0 an einer Kopie von `scripts/` gemessen: mit genau diesen Änderungen ist
`tsc -p scripts/tsconfig.json` sauber und `checkCatalog.test.mjs` + `markdown.test.mjs`
77/77 grün. Kein Verhaltenswechsel, kein Regressionstest; Beleg ist der Typecheck.

1. Z. 21: `/** @param {unknown} value @returns {value is Record<string, unknown>} */`.
2. Nach Z. 26 ein Guard:
   ```js
   /**
    * @template {string} F
    * @param {unknown} value
    * @param {readonly F[]} fields
    * @returns {value is Record<F, string>}
    */
   const hasStringFields = (value, fields) => isRecord(value) && fields.every((field) => isString(value[field]));
   ```
3. `noPropertyAccessFromIndexSignature` verlangt Klammern: Z. 50 `item['id']`,
   `item['why']`; Z. 60 `item['name']`, `item['description']`, zweimal `item['demo']`;
   Z. 213 zweimal `item['id']`.
4. `vocabularyItems` (Z. 80–106): JSDoc `@template {string} F`,
   `@param {[F, ...F[]]} fields`, `@returns {{valid: Record<F, string>[], named: string[]}}`;
   `/** @type {Record<F, string>[]} */ const valid = [];`; im `forEach`:
   ```js
   const name = isRecord(item) ? item[fields[0]] : undefined;
   if (isString(name)) named.push(name);
   if (hasStringFields(item, fields)) valid.push(item);
   else offences.push(`${label} item ${index + 1} must be ${shape}`);
   ```
   (`fields[0]` ist mit dem Tupeltyp definiert, das `?? ''` fällt weg).
5. Z. 181: `/** @type {Set<string>} */` über `const entryIds = new Set();` (`new Set()`
   ohne Argument ist `Set<any>`).
6. Z. 188: `else valid.push({...entry, data: /** @type {EntryData} */ (entry.data)});` mit
   dem Kommentar darüber: `shapeOffences()` found nothing, so the frontmatter has the shape
   of `EntryData`.
7. Z. 212: `combinedWith.get(data['id']) ?? /** @type {Set<string>} */ (new Set())`.
8. Z. 316: der Cast fällt weg — `for (const {name, reason} of plumbingItems.valid)`.

Danach steht in der Datei kein `any` mehr (`grep -n "any" scripts/catalog/checkCatalog.mjs`
findet nur Wörter in Kommentaren).

### 4. Ein Fence-Leser für alle Markdown-Prüfungen (CONS-006)

Stand: drei Fence-Erkennungen. `extractSnippets.mjs` folgt CommonMark (Einrückung relativ
zum Listenpunkt, Tabs als Spalten, Listenende schließt den Block, Thematic Break,
Backtick-Info-Regel); `forEachLineOutsideFences()` (`scripts/catalog/markdown.mjs:24–37`)
und seine Kopie `splitLines()` (`scripts/agentPackage/packageLinks.mjs:14–33`) kennen nur
`/^ {0,3}(`{3,}|~{3,})/`. Nutzer von `forEachLineOutsideFences`: `markdown.mjs` selbst
(Anker, Changelog-Erwähnungen, Link-Ziele, Referenzdefinitionen), `scripts/docs/guideTables.mjs`,
`scripts/agentPackage/skill.test.mjs`. In Zug 0 per grep geprüft: kein Markdown-File, das
diese Prüfungen lesen (CHANGELOG, Guides, Katalog, Skill, READMEs), hat einen Fence mit vier
oder mehr Spalten Einrückung oder eine Backtick-Fence-Zeile mit Backtick in der Info — für
die heutigen Dateien ändert sich nichts.

1. **Regressionstests, rot.**
   - `scripts/catalog/markdown.test.mjs`, im `describe` von `markdownLinkTargets` zwei Fälle:
     - `it('reads a fence in a nested list item as CommonMark does: a link inside it is code', …)`:
       `['- a', '  - b', '', '    ```md', '    [inside](../src/a.ts)', '    ```', '', '[after](b.md)'].join('\n')`
       → `['b.md']` (heute `['../src/a.ts', 'b.md']`).
     - `it('ends a fenced block with its list item, so a link after the item counts', …)`:
       `['- item', '', '  ```sh', '  code', '[after](c.md)'].join('\n')` → `['c.md']`
       (heute `[]`: der Block bleibt bis zum Dateiende offen).
   - `scripts/agentPackage/packageLinks.test.mjs`, neuer Fall nach Z. 34:
     `test('a link in a fenced block of a nested list item stays', …)` mit
     `'- a\n  - b\n\n    ```md\n    [x](../src/a.ts)\n    ```\n'` → unverändert zurück
     (heute nach GitHub umgeschrieben).

   Alle drei vor dem Umbau rot.
2. **Neues Modul `scripts/shared/markdownFences.mjs`.** Es trägt die Fence-Regeln aus
   `extractSnippets.mjs`, wörtlich übernommen: die Konstanten `OPENING_FENCE`,
   `CLOSING_FENCE`, `LIST_ITEM`, `THEMATIC_BREAK`, `LEADING_WHITESPACE`, `MAX_FENCE_INDENT`,
   `columnsOf()`, `readListMarkers()` (Z. 268–303) und die Erkennung aus `readLine()`,
   `continueOpenBlock()` und `openFence()` — ohne Marker-, Changelog- und Blockquote-Logik.
   Der Kopfkommentar übernimmt die Regelbeschreibung aus `extractSnippets.mjs:6–16`
   (Backtick/Tilde, Einrückung relativ zur Zeile oder zum Listenpunkt, Tabs, indented code,
   Thematic Break, Listenende) und sagt, dass `extractSnippets.test.mjs` diese Regeln
   festhält. Export:
   ```js
   /**
    * @typedef {object} FencedBlock
    * @property {'`' | '~'} fence
    * @property {number} size the length of the opening run
    * @property {string} info what follows the run on the fence line, untrimmed
    * @property {number} indent the column the fence starts at
    * @property {number} base the content column of the list item the fence sits in, 0 outside a list
    * @property {number} line the number of the fence line, from 1
    */
   /**
    * @typedef {object} MarkdownLine
    * @property {string} text
    * @property {number} line from 1
    * @property {'text' | 'open' | 'code' | 'close'} kind
    * @property {FencedBlock | undefined} block the block the line opens, is code of or closes
    * @property {FencedBlock | undefined} ended a block left open that the end of its list item
    *   ended right before this line; the line itself is read outside it
    * @property {string | undefined} rest of a `text` line: the line behind its indentation and
    *   the list markers that start on it; `undefined` for a blank line and for a line that
    *   opens nothing (code of an indented block, a thematic break, an item with an empty or
    *   indented first line)
    */
   /** @param {readonly string[]} lines without their line endings @returns {MarkdownLine[]} */
   export function markdownLines(lines) { … }
   ```
   Regeln, die exakt so bleiben müssen wie heute in `extractSnippets.mjs`:
   - Eine leere Zeile außerhalb eines Blocks ist `text` (rest `undefined`) und ändert die
     Listenspalten nicht (heute: früher `return` in `readLine()` Z. 168).
   - Eine Zeile in einem offenen Block, die nicht leer und weniger eingerückt ist als
     `block.base`, beendet den Block (`ended`) und wird im selben Schritt draußen gelesen —
     sie kann `text` oder `open` sein.
   - Schließt nur ein Lauf desselben Zeichens, mindestens so lang, höchstens drei Spalten
     über `base` (`continueOpenBlock()` Z. 214–228).
   - Eine Backtick-Fence, deren Info einen Backtick enthält, öffnet nichts und ist `text`
     (`openFence()` Z. 347).
   - Ein Block, der bis zum Ende offen bleibt, wird nicht gemeldet — das erkennt der Nutzer
     am letzten `open` ohne `close`/`ended`.
3. **`extractSnippets.mjs` setzt darauf auf.** Es behält `stripIndent()`, `QUOTED_FENCE`,
   `reportQuotedFence()`, `MARKER`, die Changelog-Konstanten und seine öffentliche Signatur
   `extractSnippets(markdown, file)`. Statt `readLine()`/`continueOpenBlock()`/
   `readListMarkers()`/`openFence()` eine Schleife über
   `markdownLines(markdown.split(/\r?\n/))` mit einem lokalen offenen Block
   `{block, marked, code: string[], offsets: number[]} | undefined`:
   - `ended` gesetzt: war der offene Block markiert, Problem
     `` code block marked `ts check` is never closed — its list item ends at line ${line} ``
     mit der Zeile des Fence; offener Block weg. Erst danach `kind` auswerten.
   - `open`: Marker aus `block.info` wie heute Z. 349–359 (`marked` nur `inScope`, Problem
     `` unknown marker `…` `` bei `check` ohne exakten Marker); neuer offener Block.
   - `code`: ist er markiert, `stripIndent(text, block.indent)` und `code`/`offsets` anhängen.
   - `close`: ist er markiert, Snippet `{file, line: block.line + 1, code: code.join('\n'), offsets}`; offener Block weg.
   - `text`: im Changelog und auf `/^## \[/` die Logik von `readChangelogHeading()` (ohne
     `listContent` — das hält jetzt der Leser); sonst bei `rest !== undefined`
     `reportQuotedFence(…, rest, line)`.
   - Am Ende: offener markierter Block → `` code block marked `ts check` is never closed ``.

   Die Kommentare der Datei beschreiben danach nur noch, was sie selbst tut (Marker,
   Changelog, Blockquotes, Code ohne Einrückung, Spalten-Offsets) und verweisen für die
   Fence-Regeln auf `scripts/shared/markdownFences.mjs`. Alle 36 Fälle in
   `extractSnippets.test.mjs` bleiben unverändert und grün — keiner wird angepasst; fällt
   einer, ist der Umbau falsch, nicht der Test.
4. **`markdown.mjs`:** `forEachLineOutsideFences(markdown, visit)` ruft `visit(text)` für
   jede Zeile von `markdownLines(markdown.split(/\r?\n/))` mit `kind === 'text'`; Signatur
   und Export bleiben (Nutzer siehe oben). Doc-Kommentar: every line outside a fenced code
   block, as CommonMark reads it (`scripts/shared/markdownFences.mjs`).
5. **`packageLinks.mjs`:** `splitLines()` teilt weiter mit `/(?<=\n)/` und behält die
   Zeilenenden, liest die Zeilen ohne Ende (`text.replace(/\r?\n$/, '')`) durch
   `markdownLines()` und setzt `fenced` = `kind !== 'text'`. Doc-Kommentar verweist auf
   `markdownLines()` statt auf `forEachLineOutsideFences()`.
6. **`nx.json`**, named input `agentPackage` (Z. 69–81): `"{workspaceRoot}/scripts/shared/markdownFences.mjs"`
   neben `guideFiles.mjs` — sonst fällt `scripts/nxInputs/agentPackageInputs.test.mjs`, das
   die Import-Hülle von `makeAgentPackage.mjs` gegen die Inputs von `twopoint5d:build` hält.
   Das Testpaket (`packages/twopoint5d-testing/project.json:28`) nimmt `scripts/shared/*.mjs`
   schon.
7. **Abschluss:** die drei Fälle aus Schritt 1 grün; nach dem Verify-Lauf
   `diff -r /tmp/claude-1000/s/414776442876/scratchpad/remediation/paket-2.agentpkg-before/docs packages/twopoint5d/dist/docs`,
   dasselbe für `skills` und `CAPABILITIES.md` — erwartet: keine Ausgabe. Ergebnis in den
   Report.

### 5. Exit-Code-Vertrag der Skripte (CONS-010)

Vertrag: 0 — fertig, nichts zu melden; 1 — gelaufen, und es hat etwas gefunden (eine
Verletzung, ein Element, das scheiterte), und es nennt das in seiner Ausgabe (berichtigt in
Zug 0 der Fortsetzung: die Lookbook-Generatoren und `compareBenchResults.mjs` melden auf
stdout); 2 — konnte
nicht laufen: falscher oder fehlender Aufruf, eine Eingabe, die sich nicht lesen lässt, ein
Werkzeug, das versagt. Ihm folgen heute schon `checkDocSnippets.mjs`,
`checkNameableTypes.mjs`, `ci/auditInstalledDependencies.mjs`,
`ci/compareBenchResults.mjs`, `briefingEval/countHandRolled.mjs` (meldet nie 1) und die
beiden Lookbook-Generatoren.

1. **Tests zuerst, rot.**
   - `checkPeerDependenciesOnly.test.mjs:96–107`: die Fälle zu »package.json is not JSON«
     und »argument is missing« erwarten `2`, die Titel sagen `exit code 2`.
   - `nxCacheServer.test.mjs:21–45`: die drei Fälle erwarten `2`, Titel `exit code 2`.
     Neuer Fall `it('stops when it cannot listen, a port another server holds: exit code 2', …)`:
     ein `net.createServer()` auf `listen(0, '127.0.0.1')` (Port aus `address()`), dann das
     Skript mit `--dir <tmp>/cache --port <dieser Port>` per `spawnSync` wie die Nachbarn;
     erwartet Status 2 und stderr passend zu `/^nx cache server: listen EADDRINUSE/`;
     Server und tmp im `finally` schließen bzw. löschen.

   Alle vor dem Fix rot (Exit 1).
2. **`scripts/checkPeerDependenciesOnly.mjs`:** `process.exit(1)` in Z. 23, 34 und 56 → `2`;
   Z. 67 bleibt `1`. Kopfkommentar Z. 13 →
   `// 1: it declares some, or it imports one.` und
   `// 2: the argument is missing, or a file cannot be read.`
3. **`scripts/ci/nxCacheServer.mjs`:** `process.exit(1)` in Z. 15, 27 und 37 → `2` (ein Server
   findet nichts; jeder Abbruch heißt »konnte nicht laufen«). Die Datei bekommt einen
   Kopfkommentar wie ihre Nachbarn: ein Satz, was sie ist (the self-hosted Nx remote cache
   of the CI workflow, serving `--dir` on 127.0.0.1), die Usage-Zeile, und
   `// Exit: runs until stopped; 2 when an argument is missing or wrong, or the server cannot listen.`
   (So im Stash; die Fortsetzung, Punkt 3, nimmt `mkdirSync` ins `try` und nennt `--dir` in
   dieser Zeile.)
4. **Nicht anfassen:** `ci/runExclusive.mjs` (gibt den Exit-Code seines Kommandos weiter,
   eigene Abbrüche 1 — ein eigener Code 2 wäre neben dem des Kommandos nicht
   unterscheidbar), `ci/installGitHooks.mjs` (immer 0, Schnittstelle aus Paket 1c),
   `makePackageJson.mjs`, `makeAgentPackage.mjs`, `publishNpmPkg.mjs` (Build- und
   Publish-Schritte: 0 oder 1, `docs/architecture.md:452–464` beschreibt das für den
   Publish). Die Doku nennt diese Ausnahmen (Teil »Doku«).
   Fortsetzung: Die Codes der drei Build- und Publish-Skripte bleiben, jedes bekommt aber
   eine Kopfzeile, die sie nennt, und `docs/architecture.md` nennt die 0 des
   Publish-Skripts (Abschnitt »Fortsetzung ab Runde 1«, Punkte 1 und 2).

### 6. Gemeinsames Gerüst der Lookbook-Generatoren (READ-002)

Stand: `generateLandingStills.mjs:278–329` und `generateDemoPreviews.mjs:125–190`
wiederholen Signal-Handler, Server-Start oder `--url`, Browser-Start, Abbau im `finally`;
`takeStill()` Z. 250–272 und `captureDemo()` Z. 65–106 das `.tmp`-Schreiben und das
Kürzen der Playwright-Meldung; `landingStills.mjs:17–57` und `demoPreviewConfig.mjs:15–69`
`DEFAULT_TIMEOUT_MS` und das Lesen von `--only`, `--url`, `--headed`, `--timeout`.
In Zug 0 an einer Kopie gemessen: `captureFlags.mjs` wie unten plus die neuen Parser
typchecken sauber, die Parser-Specs bleiben grün. Kein Verhaltenswechsel, kein
Regressionstest; die Generatoren selbst laufen nicht (sie brauchen Chromium und schreiben
eingecheckte Bilder), Beleg sind Typecheck und die Parser-Specs.

1. **`scripts/lookbook/captureFlags.mjs`** (kein Browser, damit die Specs es importieren
   können; Kopfkommentar entsprechend):
   ```js
   export const DEFAULT_TIMEOUT_MS = 30_000;
   /** The `parseArgs()` options of --only, --url, --headed and --timeout; a generator adds its own beside them. */
   export const CAPTURE_FLAGS = /** @type {const} */ ({
     only: {type: 'string'},
     url: {type: 'string'},
     headed: {type: 'boolean', default: false},
     timeout: {type: 'string'},
   });
   /**
    * @param {{only?: string, url?: string, headed?: boolean, timeout?: string}} values what `parseArgs()` read for CAPTURE_FLAGS
    * @returns {{only: string[] | undefined, url: string | undefined, headed: boolean, timeoutMs: number}}
    */
   export function readCaptureFlags(values) { … }
   ```
   `readCaptureFlags` trägt die Prüfung von `--timeout` (Meldung wörtlich wie heute), das
   Aufteilen von `--only` an Kommas samt `trim`/`filter(Boolean)`, das Abschneiden der
   Schrägstriche am Ende von `--url` und `headed ?? false`.
2. **`landingStills.mjs`:** `DEFAULT_TIMEOUT_MS` fällt weg; `parseStillsArgs(argv)` ruft
   `parseArgs({args: argv, options: CAPTURE_FLAGS, strict: true, allowPositionals: false})`,
   dann `readCaptureFlags(values)`, prüft danach `only` gegen `STILLS` (Meldung wörtlich wie
   Z. 46–48) und gibt das Ergebnis von `readCaptureFlags` zurück. Reihenfolge der Fehler
   wie heute: erst `--timeout`, dann `--only`.
3. **`demoPreviewConfig.mjs`:** `DEFAULT_TIMEOUT_MS` fällt weg; `parsePreviewArgs(argv)`:
   `options: {...CAPTURE_FLAGS, strict: {type: 'boolean', default: false}, 'allow-webgl2': {type: 'boolean', default: false}}`,
   Rückgabe `{...readCaptureFlags(values), strict: values.strict ?? false, allowWebgl2: values['allow-webgl2'] ?? false}`.
   `demoPreviewConfig.test.mjs` importiert `DEFAULT_TIMEOUT_MS` aus `./captureFlags.mjs`
   (kein Re-Export).
4. **`scripts/lookbook/previewBrowser.mjs`** (importiert `playwright` und
   `./previewServer.mjs`; Kopfkommentar: what both generators do around their captures):
   - `export async function withPreviewBrowser({url, headed, args, root = false}, run)` —
     JSDoc `@template T`, `@param {{url: string | undefined, headed: boolean, args?: string[], root?: boolean}}`,
     `@param {(browser: import('playwright').Browser, url: string) => Promise<T>} run`,
     `@returns {Promise<T>}`. Ablauf wie heute in beiden `main()`: die drei
     `process.once(…)` für SIGINT, SIGTERM, SIGHUP mit `process.exit(128 + os.constants.signals[signal])`
     samt dem Kommentar aus `generateDemoPreviews.mjs:136–137`; dann im `try`:
     ```js
     let pageUrl = url;
     if (!pageUrl) {
       server = await startPreviewServer();
       // the server answers the lookbook's URL; with `root` the run wants the root of the site
       pageUrl = root ? server.baseUrl.replace(/\/lookbook$/, '') : server.baseUrl;
     }
     browser = await chromium.launch({headless: !headed, args});
     return await run(browser, pageUrl);
     ```
     und im `finally` `await browser?.close(); server?.stop();`. `!pageUrl` statt
     `=== undefined`, damit ein leeres `--url` wie heute den Server startet.
   - `export function writeAtomically(target, bytes)` (`@param {string} target`,
     `@param {Uint8Array} bytes`): schreibt `` `${target}.tmp` `` und benennt um; bei einem
     Fehler `fs.rmSync(temporary, {force: true})` und weiterwerfen. Doc-Satz: a run that
     fails or is stopped leaves the old file whole.
   - `export const firstLine = (error) => …` (`@param {unknown} error`) mit dem Kommentar
     »the first line: Playwright appends its call log to a timeout«.
5. **Generatoren:**
   - `generateLandingStills.mjs`: `main()` liest die Flags und Namen wie heute und gibt
     `withPreviewBrowser({url: options.url, headed: options.headed, root: true}, async (browser, rootUrl) => { … })`
     zurück; im Rumpf die Ausgaben und die Schleife aus Z. 301–314. Der Kommentar zur
     »plain launch« (Z. 298–299) steht an diesem Aufruf. `takeStill()` schreibt mit
     `writeAtomically(target, bytes)`, die Variable `temporary` und das `fs.rmSync` im
     `catch` fallen weg, die Meldung kommt aus `firstLine(error)`. Unbenutzte Importe
     (`fs`, `os`, `chromium`, `startPreviewServer`) fallen weg.
   - `generateDemoPreviews.mjs`: genauso, mit
     `withPreviewBrowser({url: options.url, headed: options.headed, args: chromiumGpuArgs()}, async (browser, baseUrl) => { … })`;
     im Rumpf Kontext, Adapter-Prüfung (`return 2` bleibt), Ausgaben, Schleife,
     `summarizeRun`. `captureDemo()` mit `writeAtomically` und `firstLine`.
   - Das `main().then(…)` am Ende beider Dateien bleibt, wie es ist.

### 7. Leerer Comic-Still mit eigener Meldung (DX-001)

`generateLandingStills.mjs:218–222` (`comic()`): vor die Randprüfung
`if (!bounds) throw new Error('the comic critter drew nothing');` — wie `layerStack()`
Z. 163 —, und die Randprüfung verliert ihr `!bounds ||`. Kein Regressionstest: `comic()`
läuft nur gegen Chromium und die gebaute Seite, die Specs unter `scripts/` starten keinen
Browser; die Zeile spiegelt die bestehende in `layerStack()`.

### 8. Promise-Regeln für jede Datei (TEST-004)

In Zug 0 gemessen (Biome 2.6.8, Kopie der getrackten `.ts/.mjs/.js/.astro/.json/.jsonc`
außerhalb `packages/*/src` und `packages/twopoint5d-testing/test` mit entferntem Override,
`--only=nursery/noFloatingPromises --only=nursery/noMisusedPromises`): 586 Dateien, **kein**
Befund; Gegenprobe mit einem gepflanzten `work();` in `scripts/` und in
`apps/lookbook/src/demos/` meldet beide. Die Regel läuft also überall ohne Fehlalarm.

Abweichung von der Empfehlung, mit Grund: die Empfehlung beschränkt den Override auf die
Lookbook-Demos und nimmt `scripts/` heraus. Gemessen gibt es auch in den Demos keinen
Fehlalarm, ein Override ohne Grund wäre eine Ausnahme ohne Begründung. Deshalb:

1. `biome.jsonc:169–172`: das Override-Objekt mit
   `"nursery": {"noFloatingPromises": "off", "noMisusedPromises": "off"}` entfällt ganz.
2. Kommentar `biome.jsonc:131–136` neu: a promise nobody awaits or catches loses its
   rejection — in the library, a spec, a browser test, a script or the lookbook alike; both
   rules read the types Biome infers for the expressions, in the browser tests from the
   declarations of the built library they import. Biome runs that inference only for a rule
   switched on up here, not for one an override switches on — so they stay here, for every
   file.
3. `pnpm lint` grün.

Im Stash umgesetzt mit einer Abweichung, vom Reviewer als berechtigt eingestuft und so
beschlossen (»Entscheidungen«: gesicherten Stand weiterführen): ein Override schaltet
`noFloatingPromises` allein für `apps/lookbook/src/try/code-samples/**` ab — 11 Befunde
`display.start();` in dem Code, den die Probierstube einem Besucher zum Kopieren schreibt
(`tryCode.spec.ts` hält ihn fest); der Kommentar in `biome.jsonc` und der Lint-Absatz in
`docs/architecture.md` §3 nennen die Ausnahme. Die Messung oben hat diese Dateien nicht
erfasst. Nicht zurückbauen; die Samples selbst stehen in »Offene Befunde«.

### Doku

- **`AGENTS.md`**, »Rules you cannot read off the code«, neuer Punkt direkt nach
  »**Publishing**« (Z. 262–270), sinngemäß:
  (berichtigt in Zug 0 der Fortsetzung — so steht der Punkt im Stash, `AGENTS.md:274–284`,
  und so bleibt er)
  **Exit codes of the scripts.** A check or generator under `scripts/` exits 0 when it is
  done with nothing to report, 1 when it ran and found something — an offence, an item
  that failed — and names it in its output, and 2 when it could not run: an argument
  missing or wrong, an input it cannot read, a tool that fails. Its header comment lists
  its codes. Six scripts keep codes of their own, and their header comments say so.
  `runExclusive.mjs` passes on the exit code of its command, `installGitHooks.mjs`
  always exits 0 and `briefingEval/countHandRolled.mjs` exits 0 with or without hits. The
  steps of the build and the publish — `makePackageJson.mjs`, `makeAgentPackage.mjs`,
  `publishNpmPkg.mjs` — exit 1 whenever they fail, whatever the cause;
  `publishNpmPkg.mjs` exits 0 as well when it publishes nothing, because the version is
  a development one (`-dev`) or the registry has it already.
- **`AGENTS.md:78–80`** (`pnpm test:scripts`): in die Aufzählung der Helfer »the lock of the
  local gate« aufnehmen.
- **`AGENTS.md:328–330`** (»Code blocks in Markdown«): an den Satz »A fence counts where
  CommonMark sees one …« anschließen, dass die Prüfungen der Guides (Anker, Links, Tabellen,
  Changelog) und der Link-Rewrite des Agent-Pakets Fences genauso lesen
  (`scripts/shared/markdownFences.mjs`).
- **`docs/architecture.md:149–155`** (Lint-Absatz in §3): `noFloatingPromises` und
  `noMisusedPromises` hold every file Biome lints; der Rest des Satzes ohne Rückblick —
  »so they see less than a type-aware ESLint rule did« wird zu »so they see less than a
  rule that read the TypeScript checker's types would«, und der Halbsatz »which is why they
  are on globally and an override takes them off outside `packages/*/src`« zu »which is why
  they are switched on there, for every file«.
- **`docs/architecture.md:656`** (§6): »the lock of the local gate« in die Aufzählung der
  Helfer unter `node --test`.
- **`docs/architecture.md:692`** (§6): »`scripts/ci/nxCacheServer.mjs` with a command line
  it refuses« → »… with a command line it refuses and a port it cannot listen on«. Die
  Fortsetzung, Punkt 3.4, ergänzt »a `--dir` it cannot create«.
- Weitere Unvollständigkeiten von §6 (fehlende Specs in der Liste, Zählung) sind ein
  eigener Eintrag in »Offene Befunde« (Paket 1c) und gehören **nicht** in dieses Paket.

## Verify

`pnpm run ci` aus dem Repo-Root (clean, lint, build, typecheck, checkPkgTypes,
checkNameableTypes, lintPkg, test:scripts, test:coverage, test:allocations, test:browser).
Baseline grün; jeder rote Teil ist neu. Danach der `diff -r` aus Teil 4, Schritt 7.

## Commit

```
fix(scripts): take over an orphaned gate lock atomically, resolve a workspace package by its own name, read Markdown fences in one place, share the lookbook generators' scaffold, and hold the scripts to one exit-code contract and the promise lint rules
```

Mit dem Trailer aus runner.md. Keine Finding-ID, kein Rückblick im Text darunter
(falls B einen Body schreibt: was die Änderung tut, nicht was vorher war — der Vorzustand
darf in der Commit-Message stehen, wenn er erklärt, warum).

## Abgleich (Zug 0, 2026-12-10)

Gegen `c7e76b28`. Alle Fundstellen gelesen.

Fortsetzung (2026-12-10): HEAD ist weiter `c7e76b28`, zugleich die Basis des Stashs — die
Tabelle gilt für HEAD unverändert. Im Stash sind alle acht behoben (`paket-2.review-0.json`,
in `paket-2.review-1.json` und `paket-2.review-2.json` nicht wieder geöffnet). In `./audit.html`
stehen alle acht weiter auf `new`.

| Finding | Audit-Fundstelle | Jetzt | Urteil |
| --- | --- | --- | --- |
| ASYNC-001 | `scripts/ci/runExclusive.mjs:99`, `:102` | `:101–104` (Lesen, Liveness, `rmSync`), Kommentar `:83–84` | unverändert, um 2 Zeilen verschoben (Paket 1b hat die Lock-Prüfung vor `lockPath` gezogen) |
| BUG-023 | `scripts/makePackageJson/resolveDependencies.mjs:85`, `:110` | `:105–106` (Pfad), `:113–114` (Parse), kein Vergleich mit `name` bis `:133` | unverändert, verschoben |
| DX-001 | `scripts/lookbook/generateLandingStills.mjs:220` | `:218–222` | unverändert |
| TYPE-004 | `scripts/catalog/checkCatalog.mjs:21`, `:88`, `:188` | `:21`, `:88`/`:96`, `:188`; dazu `:181` (`new Set()` = `Set<any>`), `:212`, `:316` (Cast als Folge von `any[]`) | unverändert; die drei Nebenstellen haben dieselbe Ursache und gehören zum Fix |
| CONS-006 | `scripts/catalog/markdown.mjs:24`, `scripts/agentPackage/packageLinks.mjs:14`, `scripts/checkDocSnippets/extractSnippets.mjs:165` | `markdown.mjs:24–37`, `packageLinks.mjs:14–33`, Regeln in `extractSnippets.mjs:33–47`, `:165–303` | unverändert; zusätzlich kennen die beiden einfachen Leser weder die Backtick-Info-Regel noch das Ende des Listenpunkts — dieselbe Ursache |
| CONS-010 | `scripts/checkPeerDependenciesOnly.mjs:23`, `scripts/ci/nxCacheServer.mjs:15` (+ Referenzen) | `checkPeerDependenciesOnly.mjs:23`, `:34`, `:56`; `nxCacheServer.mjs:15`, `:27`, `:37`; Referenzen `auditInstalledDependencies.mjs:27`, `checkDocSnippets.mjs:52`, `countHandRolled.mjs:29` melden 2 | unverändert |
| READ-002 | `generateLandingStills.mjs:278`, `generateDemoPreviews.mjs:125`, `landingStills.mjs:17`, `demoPreviewConfig.mjs:15` | dieselben Zeilen | unverändert |
| TEST-004 | `biome.jsonc:167`, `:134` | Override `:169–172`, Kommentar `:131–140` | unverändert, um 2–3 Zeilen verschoben |

Zusätzlich gemessen: TYPE-004- und READ-002-Skizze an einer Kopie von `scripts/` im
Scratchpad (`tsc` sauber, Parser- und Katalog-Specs grün); Biome-Promise-Regeln ohne
Override auf 586 Dateien ohne Befund (Teil 8); keine Markdown-Datei der Prüfungen mit Fence
≥ 4 Spalten oder Backtick-Info (Teil 4).

Bezug zu erledigten Paketen: Paket 1b (`Schnittstellen:`) — neue Skripte typisieren per
JSDoc ohne `any`/`@ts-*`; Paket 1c — `installGitHooks.mjs` bleibt bewusst außerhalb des
Exit-Code-Vertrags, `compareBenchResults.mjs` folgt ihm schon.

## Triage der offenen Folgen und Befunde

- **Folgen:** keine offen. Paket 1, 1b, 1d, 11: `Folgen: keine`/`—`; Paket 1c: in Paket 11
  erledigt (`c7e76b28`); Paket 1e: in Zug 0 von Paket 11 als gegenstandslos geprüft.
- **Offene Befunde** (16 Einträge): keiner teilt eine Ursache mit Paket 2. Geprüft
  insbesondere: `docs/architecture.md` §6, unvollständige Spec-Liste (Paket 1c) — Paket 2
  ergänzt nur die eigenen neuen Stellen, die vorhandene Lücke hat eine andere Ursache;
  `docs/architecture.md:221` und §3-Browserabsatz, Rückblick-Sätze (Paket 1c) — Paket 2
  schreibt nur den Rückblick im Lint-Absatz `:149–155` um, weil es genau diesen Satz ändert;
  `AGENTS.md:98–102` (Asset-Generatoren im typecheck) und `CLAUDE.md:4` — unberührt. Alle
  bleiben mit ihrem Urteil `→ Scope` in der Queue.
- **Neue Nebenbefunde aus Zug 0:** keine. `docs/architecture.md:150–151` (»hold
  `packages/*/src`, specs included«, obwohl die Regeln auch die Browser-Tests halten) ist
  Teil des Absatzes, den Teil 8 ohnehin neu schreibt.

**Triage der Fortsetzung (2026-12-10):**

- **Folgen:** keine offen — seit `c7e76b28` gibt es keinen Commit, also keine neue
  `Folgen:`-Zeile.
- **Übernommen:** `docs/architecture.md:452–464` (Publish-Abschnitt nennt nur Exit 1) —
  dieselbe Ursache wie CONS-010, die Doku des Exit-Code-Vertrags, und von der Entscheidung
  ausdrücklich verlangt; im Plan aus »Offene Befunde« genommen und unter Paket 2 eingetragen.
- **Bleibt in der Queue:** `apps/lookbook/src/try/code-samples/*.ts`, Code-Generator der
  Probierstube und Guides (`display.start();` ohne `await`/`.catch`) — eigene Ursache
  (vorbestehende Beispiele, die eine Rejection von `start()` verlieren), berührt die
  Library-Doku; der Override im Stash ist der beschlossene Stand. Die übrigen Einträge
  teilen weiter keine Ursache mit Paket 2.

## Restplan

Geprüft gegen Pakete 3–10: keine Änderung an Reihenfolge oder Schnitt. Paket 2 berührt nur
`scripts/`, `biome.jsonc`, `nx.json`, `AGENTS.md` und die Monorepo-Doku
`docs/architecture.md`; die offenen Pakete arbeiten in `packages/twopoint5d/src/` (schon
unter den Promise-Regeln) und in `packages/twopoint5d/docs/`. Einzige Fernwirkung: Lookbook-Code,
den spätere Pakete mitziehen (etwa Paket 4 beim Event-Schema), steht danach ebenfalls unter
`noFloatingPromises`/`noMisusedPromises` — gewollt, kein Umbau nötig.

Fortsetzung (2026-12-10): unverändert — die drei Punkte berühren nur `scripts/` und
`docs/architecture.md`, kein offenes Paket arbeitet dort.

## Findings im Volltext

**ASYNC-001 · low · scripts/ci/runExclusive.mjs:99** (auch `:102`) — Übernahme eines verwaisten Gate-Locks atomar machen
Liegt ein Lock mit toter Owner-PID, lesen zwei gleichzeitig startende Läufe A und B beide den toten Owner. A löscht den Lock und verlinkt seinen eigenen; B löscht danach per `rmSync(lockPath)` den frischen Lock von A und verlinkt seinen. Beide Läufe halten sich dann für exklusiv, und genau das Gegeneinander (clean löscht dist/ des anderen), das der Lock verhindern soll, tritt ein. Der Kommentar in Zeile 81–82 nennt die Lücke, schließt sie aber nicht.
Beleg: `const holder = readOwner(); if (holder != null && isAlive(holder.pid)) return holder; if (holder !== undefined) fs.rmSync(lockPath, {force: true});`
Empfehlung: Den verwaisten Lock nicht blind löschen, sondern erst per `renameSync` auf einen eindeutigen Namen ziehen und dort prüfen, ob er noch den gelesenen toten Owner enthält; nur dann verwerfen, sonst zurück in die Schleife. Alternativ ein Verzeichnis-Lock (`mkdirSync`) mit demselben Rename-Schritt.

**BUG-023 · low · scripts/makePackageJson/resolveDependencies.mjs:85** (auch `:110`) — Workspace-Paket beim Auflösen am `name` seines Manifests prüfen
Für `*`, `workspace:*`, `workspace:^` und `workspace:~` wird die Version aus `packages/<Name ohne Scope>/package.json` gelesen, ohne zu prüfen, ob dieses Manifest das Paket überhaupt ist. Ein fremdes Paket mit `*`-Specifier, dessen unscoped Name zufällig einem Workspace-Verzeichnis gleicht (`@other/foo` gegen `packages/foo`), bekommt die Version des Workspace-Pakets ins veröffentlichte Manifest — und eine npm-Version ist unveränderlich.
Beleg: `const pkgNameWithoutScope = pkgName.replace(/^@[^/]+\//, ''); const pkgJsonPath = path.resolve(workspaceRoot, `packages/${pkgNameWithoutScope}/package.json`);`
Empfehlung: Nach dem Lesen `pkgJson.name === pkgName` verlangen; sonst wie bei einem unlesbaren Manifest warnen und `undefined` zurückgeben, damit `findUnpublishableSpecifiers` den Specifier ablehnt.

**DX-001 · low · scripts/lookbook/generateLandingStills.mjs:220** — Leeren Comic-Still mit eigener Meldung abweisen
Zeichnet die Comic-Szene nichts, ist `bounds` undefined, und der Lauf meldet »something beside the comic critter shows in its box: a critter of the horde?« — die Diagnose zeigt in die falsche Richtung. `layerStack()` trennt denselben Fall sauber (»the stack drew nothing«, Zeile 163).
Beleg: `if (!bounds || bounds.left < side || bounds.right > width - side) { throw new Error('something beside the comic critter shows in its box: a critter of the horde?'); }`
Empfehlung: `if (!bounds) throw new Error('the comic critter drew nothing');` vor die Randprüfung ziehen, wie in `layerStack()`.

**TYPE-004 · low · scripts/catalog/checkCatalog.mjs:21** (auch `:88`, `:188`) — Type Guard `isRecord` auf `Record<string, unknown>` statt `any` verengen
`isRecord` erklärt jeden Wert per `value is any` zu `any`; damit schaltet `checkJs` im regelreichsten Skript genau dort ab, wo Frontmatter unbekannter Form gelesen wird — jeder Zugriff wie `data[field]`, `item.id`, `kinds[key]` ist danach ungeprüft. `vocabularyItems` gibt zudem `valid: any[]` zurück, und Zeile 188 castet geprüfte Einträge pauschal auf `any`.
Beleg: `/** @param {unknown} value @returns {value is any} */ const isRecord = ...`
Empfehlung: `@returns {value is Record<string, unknown>}` setzen und die nachgelagerten Zugriffe über `isString`/`isStringList` verengen; `vocabularyItems` generisch über die Feldnamen typisieren oder `Record<string, string>[]` zurückgeben; den Cast in Zeile 188 auf `EntryData` statt `any`.

**CONS-006 · low · scripts/catalog/markdown.mjs:24** (auch `scripts/agentPackage/packageLinks.mjs:14`, `scripts/checkDocSnippets/extractSnippets.mjs:165`) — Einen Fence-Leser für alle Markdown-Prüfungen verwenden
Drei Stellen erkennen Code-Fences, mit zwei Regelwerken: `extractSnippets` folgt CommonMark samt Listen-Einrückung und Tabs, `forEachLineOutsideFences` und die Kopie in `packageLinks.splitLines` erkennen nur Fences mit höchstens drei Leerzeichen. Ein Fence in einem Listenpunkt mit vier oder mehr Spaces Einrückung ist für Anker-, Link-, Tabellen- und Changelog-Prüfung Fließtext: ein `# kommentar` im Shell-Block wird zum Anker, ein Link im Code wird im npm-Paket umgeschrieben. Die Guides enthalten heute keinen solchen Fence (geprüft per grep), die Abweichung ist also latent.
Beleg: ``const marker = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1];``
Empfehlung: Die Fence-Erkennung von `extractSnippets` (inkl. Listen-Kontext) als gemeinsame Funktion herausziehen, die pro Zeile `fenced` liefert, und `forEachLineOutsideFences` sowie `splitLines` darauf aufsetzen.

**CONS-010 · low · scripts/checkPeerDependenciesOnly.mjs:23** (auch `scripts/ci/nxCacheServer.mjs:15`, `scripts/ci/auditInstalledDependencies.mjs:27`, `scripts/checkDocSnippets.mjs:52`, `scripts/briefingEval/countHandRolled.mjs:29`) — Exit-Code-Vertrag der Check-Skripte vereinheitlichen
Die meisten Checks trennen »Befund« (1) von »konnte nicht laufen / falscher Aufruf« (2) — `checkDocSnippets`, `checkNameableTypes`, `auditInstalledDependencies`, `countHandRolled`, die Lookbook-Generatoren. `checkPeerDependenciesOnly` meldet fehlendes Argument und unlesbares Manifest dagegen mit 1, also wie einen echten Verstoß; `nxCacheServer` ebenso bei falschem Aufruf. Ein Aufrufer, der auf die Codes reagiert, kann die Fälle dort nicht unterscheiden.
Beleg: `console.error('usage: node scripts/checkPeerDependenciesOnly.mjs <package-dir>'); process.exit(1);`
Empfehlung: Usage- und Lesefehler in `checkPeerDependenciesOnly` auf Exit 2 umstellen und den Header-Kommentar anpassen; den Vertrag (0/1/2) einmal in einer README oder AGENTS.md für `scripts/` festhalten.

**READ-002 · low · scripts/lookbook/generateLandingStills.mjs:278** (auch `scripts/lookbook/generateDemoPreviews.mjs:125`, `scripts/lookbook/landingStills.mjs:17`, `scripts/lookbook/demoPreviewConfig.mjs:15`) — Gemeinsames Gerüst der Lookbook-Generatoren herausziehen
Beide Generatoren wiederholen dasselbe Gerüst: `DEFAULT_TIMEOUT_MS`, das Parsen und Validieren von `--timeout`, `--url`, `--headed`, `--only`, die Signal-Handler mit `process.exit(128 + …)`, Server-Start oder `--url`, Browser-Start, try/finally-Abbau, `.tmp`-Write-and-rename und das Kürzen der Playwright-Fehlermeldung auf die erste Zeile. Eine Korrektur an einer Stelle (etwa am Signal-Verhalten) muss an der zweiten nachgezogen werden.
Empfehlung: Gemeinsame Teile (Flag-Parsing der geteilten Optionen, `withPreviewBrowser(options, run)` mit Signal-Handling und Abbau, `writeAtomically(target, bytes)`) in ein Modul unter `scripts/lookbook/` legen.
Umsetzung weicht in einem Punkt ab: zwei Module statt einem — `captureFlags.mjs` ohne Browser, damit die Parser-Specs weiter ohne Playwright importieren (wie `landingStills.mjs` und `demoPreviewConfig.mjs` es heute halten), `previewBrowser.mjs` mit Browser.

**TEST-004 · low · biome.jsonc:167** (auch `:134`) — noFloatingPromises auch für Skripte aktivieren
Das Rule-Paar noFloatingPromises/noMisusedPromises gilt nur für packages/*/src und die Browser-Tests; für alles andere schaltet ein Override es ab (Begründung: Biomes Typinferenz läuft nur für global aktivierte Regeln). Skripte wie das Publish- und das CI-Cache-Skript sind asynchron und laufen mit Publish-Rechten bzw. im Gate; ein vergessenes await dort würde nicht gemeldet. Nur für nursery-Regeln gilt: Biome behandelt sie als noch unstabil.
Beleg: `"includes": ["**", "!packages/*/src/**", "!packages/twopoint5d-testing/test/**"] … "noFloatingPromises": "off"`
Empfehlung: Prüfen, ob die Regel auf scripts/**/*.mjs ohne Fehlalarme läuft; wenn ja, den Override auf Lookbook-Demos beschränken und scripts ausnehmen.
Umsetzung weicht ab (Teil 8): Override entfällt ganz, weil auch die Lookbook-Demos gemessen ohne Fehlalarm sind. Im Stash bleibt einer allein für die Code-Samples der Probierstube (Teil 8).
