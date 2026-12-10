# Paket 15 — Drain: Repo-Doku, Agenten-Kontext und Skript-Nachträge

Gehört zu `./remediation-plan.md`. Dort stehen Marke, Hash und der Stand des
Laufs, hier die Einzelheiten dieses Pakets. Bei Widerspruch gilt der Plan.

- Findings: — (sieben Nebenbefunde aus der Befund-Queue, Drain-Runde 1; kein Finding des Audits, daher kein Abschnitt aus `audit.html`)
- Ziel: `AGENTS.md`, `CLAUDE.md` und `docs/architecture.md` beschreiben, was Typecheck und Specs heute abdecken, ohne Rückblick auf einen Vorzustand, und die Lookbook-Seite liest Markdown-Fences mit dem gemeinsamen Fence-Leser.
- Modell: mittlere Stufe
- Effort: medium
- Dateien:
  - `apps/lookbook/src/site/llmsTxt.ts`, `apps/lookbook/src/site/llmsTxt.spec.ts`
  - `apps/lookbook/tsconfig.json`, `apps/lookbook/project.json`
  - `scripts/shared/markdownFences.mjs` (nur Kopfkommentar Z. 2)
  - `scripts/nxInputs/lookbookSiteInputs.test.mjs` (nur Kommentar Z. 63–65)
  - `AGENTS.md`, `CLAUDE.md`, `docs/architecture.md`
  - `packages/twopoint5d/vite.config.ts` (nur Kommentar Z. 64–70)
  - `apps/lookbook/assets-src/stage-masks/matte-ink/house.mjs` (nur Kommentar Z. 379)
- Verify: `pnpm run ci`
- Commit:
  ```
  fix(lookbook): let llms.txt read the fences of the capability map with the shared Markdown reader, and name the asset generators and every script spec in AGENTS.md and the architecture doc

  The capability map copies the description of a kind verbatim from catalog/kinds.yaml,
  so a fenced block can reach it; the site now reads fences with
  scripts/shared/markdownFences.mjs, which takes allowJs in the lookbook's tsconfig and
  the file as an input of the lookbook's build, typecheck, test and coverage. The
  hand-rolled-guides spec reads the code of the guides with the same reader, so a tilde
  fence counts as code there too.

  AGENTS.md and docs/architecture.md name the asset generators under
  apps/lookbook/assets-src/ among what typecheck covers. Every spec under scripts/ falls
  under a kind in AGENTS.md and under a kind or an entry of section 6 of the architecture doc, the
  briefing eval's count among the ones that start a script as a child process; the
  test:scripts bullet of section 3 points to section 6 instead of keeping a second list.
  Sentences about an earlier state of the sprite module and of the browser launchers
  describe the present only; CLAUDE.md no longer calls AGENTS.md short; a comment in the
  matte-ink house generator names only the light its glow computes.
  ```
- Verlauf:
  - 2026-12-10 Zug 0: Detailplan steht · Queue-Eintrag 1 (Typecheck-Liste) verschoben: `AGENTS.md:112–117`, `docs/architecture.md:166–171` · 2 (§6-Spec-Liste) unverändert, `docs/architecture.md:667–723`, Lücken gezählt (unten) · 3 (Rückblicke) verschoben: `vite.config.ts:66–68`, `docs/architecture.md:226–228`, `:294` · 4 (`CLAUDE.md:4`) unverändert, AGENTS.md hat 419 Zeilen · 5 (Kindprozess-Liste) verschoben: `AGENTS.md:80–84` · 6 (`llmsTxt.ts:19–20`) unverändert · 7 (`house.mjs:379`) unverändert · keine offenen Folgen im Plan, »Offene Befunde« leer, nichts verteilt · Restplan: Bereich von 18 um `docs/architecture.md` §3 ergänzt
  - 2026-12-10 Zug 1: Implementierer beauftragt (sonnet, effort medium), Report nach `paket-15.impl-0.json`
  - 2026-12-10 Zug 2: FERTIG · 11 Dateien geändert (keine neuen) · Regressionstest rot vor dem Fix (`### not a heading either`) · Arbeitsbaum schmutzig · Verify `pnpm run ci` exit=0 (`paket-15.verify.log`) · zwei Nebenbefunde gemeldet: `docs/architecture.md:199–219` (§3 `test:scripts` zählt Specs unvollständig), `scripts/catalog/handRolledGuides.test.mjs:12–24` (eigener Fence-Umschalter, macht den neuen Kopfkommentar von `markdownFences.mjs` falsch)
  - 2026-12-10 Zug 3: Reviewer (sonnet, medium) — alle sieben Punkte und Schritte 1–16 erfüllt; wichtig: §3 `test:scripts` lückenhaft (`docs/architecture.md:199–219`), Commit-Message »every script spec« zu weit (AGENTS.md ohne Katalog-/Agent-Paket-Specs); klein: `handRolledGuides.test.mjs:12–24` eigener Fence-Umschalter · Diff `paket-15.diff`, Report `paket-15.review-0.json`
  - 2026-12-10 Zug 4 Runde 1: offen 2× wichtig, 1× klein (mitgenommen, gleiche Ursache wie Punkt 6) → Implementierer per Resume (`paket-15.impl-1.json`) · zurück: FERTIG, §3-Bullet auf Verweis nach §6 gekürzt, AGENTS.md um Katalog/Agent-Paket ergänzt, `codeOnly()` liest mit `markdownLines` (Ausgabe über die 8 Guides identisch), §6 neu mit `installGitHooks.test.mjs` · Verify exit=0 (`paket-15.verify-1.log`) · Commit-Message in der Paketdatei an den Umfang angepasst · Diff `paket-15.diff-1`
  - 2026-12-10 Zug 4 Runde 1 Review (sonnet, medium, `paket-15.review-1.json`): alle drei offenen Befunde behoben, Freigabe, fünf kleine
  - 2026-12-10 Zug 5: Commit `cb0db6d2` (12 Dateien) auf Verify `paket-15.verify-1.log` exit=0 · Commit-Message »under a kind or an entry of section 6« nach kleinem Befund des Reviewers

## Abgleich je Nebenbefund (Zug 0, 2026-12-10, gegen `882079ea`)

1. **Typecheck-Liste ohne Asset-Generatoren** — besteht. `AGENTS.md:112–117` (Bullet `pnpm typecheck`) zählt Library, Lookbook-`.ts`/`.astro`, Browser-Tests und `scripts/` auf; `docs/architecture.md:166–171` (Bullet `typecheck` in §3) ebenso. Geprüft werden die Generatoren trotzdem: `apps/lookbook/package.json:11` `typecheck` = `astro:check && assets:check`, `:13` `assets:check` = `tsc -p assets-src/tsconfig.json`; `apps/lookbook/assets-src/tsconfig.json` erweitert die Root-Config, `checkJs`, `noUncheckedIndexedAccess: false` mit Begründung im Kommentar.
2. **§6 »more specs« unvollständig** — besteht. Zuordnung aller 58 `scripts/**/*.test.mjs` (`git ls-files`) gegen `docs/architecture.md` §6: weder unter den Helfer-Kategorien des ersten Satzes (`:667–671`) noch in der Liste der »nine« (`:672–708`) noch unter den »Eight specs« mit Kindprozess (`:710–723`) stehen: `scripts/agentPackage/{capabilityMap,packageLinks,skill,writeAgentPackage}.test.mjs`, `scripts/briefingEval/{countHandRolled,findHandRolled}.test.mjs`, `scripts/catalog/{catalog,checkCatalog,handRolledGuides,markdown,readCatalog}.test.mjs`, `scripts/checkPeerDependenciesOnly/{findRuntimeDependencies,findUndeclaredImports}.test.mjs`, `scripts/ci/auditInstalledDependencies/selectAdvisories.test.mjs`, `scripts/docs/{guideLinks,guideTables}.test.mjs`, `scripts/lookbook/{landingStills,siteBase}.test.mjs`, `scripts/nxInputs/{agentPackageInputs,lookbookSiteInputs}.test.mjs`, `scripts/shared/{libraryExports,readCompilerOptions}.test.mjs`. `countHandRolled.test.mjs:15` startet `countHandRolled.mjs` per `spawnSync` — ein neunter Kindprozess-Spec. Die übrigen `child_process`-Specs starten kein Skript des Repos als Kindprozess (`lockFile.test.mjs:25` nur `node -e ''` für eine tote PID, `previewServer.test.mjs:57` einen Wrapper um `startPreviewServer`, `trackedMarkdownFiles.test.mjs` git, `typecheckInputs`/`nxInputs/*` git und Nx).
3. **Rückblicke** — bestehen, verschoben. `packages/twopoint5d/vite.config.ts:67` »the sprite module was rebuilt with complete coverage as a requirement«; `docs/architecture.md:227` derselbe Satz (Audit-Stand `:221`); `docs/architecture.md:294` »Now an init script of each launcher sets the backend«. Ein Grep nach `now|no longer|used to|previously|formerly|rebuilt|anymore` in `AGENTS.md`, `CLAUDE.md`, `docs/architecture.md`, `vite.config.ts` findet sonst nur Gegenwartsbeschreibungen (`docs/architecture.md:185`, `:301`, `:534`).
4. **`CLAUDE.md:4` »short«** — besteht; `wc -l AGENTS.md` = 419.
5. **Kindprozess-Liste in AGENTS.md** — besteht, verschoben: `AGENTS.md:80–84` nennt acht Skripte, `countHandRolled.mjs` fehlt. Die Helfer-Aufzählung desselben Bullets (`:78–80`) nennt weder den Scanner der Briefing-Eval (`findHandRolled.test.mjs`) noch die Helfer des Peer-Dependency-Checks; die Briefing-Eval steht in `AGENTS.md` nur bei den Exit-Codes (`:293`).
6. **`llmsTxt.ts` mit eigenem Fence-Umschalter** — besteht: `apps/lookbook/src/site/llmsTxt.ts:16–29` (`embedCapabilities`), Umschalter `:17`, `:20` (`line.startsWith('```')`, nur Backticks ohne Einrückung). Die Eingabe kann Fences tragen: `scripts/agentPackage/capabilityMap.mjs:88` kopiert die `description` einer Kind wörtlich aus `catalog/kinds.yaml`/`topics.yaml` in die Map. Fehlverhalten heute: in einer Tilde-Fence wird eine Zeile `# …` als H1 gelesen und **gelöscht**, eine `## …`-Zeile um eine Ebene versetzt.
7. **`house.mjs:379`** — besteht: Kommentar »the glow of the lit window and of the moon spills over what is in front«, `glow()` `:380–384` rechnet nur `LIT_WINDOW`. Mond-Scheibe (`:359–362`) und Glanz auf dem Wasser (`:411–413`) entstehen anderswo.

## Entscheidungen in Zug 0 (mit Grund)

- **Fence-Leser teilen statt Umschalter streichen.** Der Umschalter ist nicht tot: die Kind-Beschreibungen kommen wörtlich aus YAML (Punkt 6). `scripts/shared/markdownFences.mjs` ist laut Kopfkommentar der Ort, an dem das Repo Code von Text in Markdown trennt, und `AGENTS.md:357–359` sagt das für die Prüfungen; so bleibt es eine Regel.
- **`allowJs: true` im Lookbook-tsconfig, mit `exclude`.** Ein `.ts`-Modul kann das `.mjs` unter `allowJs: false` (Root) nicht typisiert importieren: gemessen mit `tsc` im Scratchpad, `TS7016` + `TS7006`; mit `allowJs: true` keine Fehler, die Typen kommen aus dem JSDoc. `astro check` mit `allowJs` ohne `exclude` zieht `apps/lookbook/dist/**/*.js` ins Programm: 501 Dateien, **967 Fehler** (`ts(4094)` aus der Declaration-Emission). Mit `"exclude": ["dist", "public", "coverage", "assets-src"]`: 263 Dateien (heute 262, dazu `astro.config.mjs`), 0 Fehler, dieselben 5 Hints, 5 s wie heute. `coverage` steht drin, weil `test:coverage` dort Lcov-Report-Skripte ablegt; `assets-src` hat eine eigene tsconfig und eigene Prüfung (`assets:check`).
- **Zählwörter in §6 fallen weg** (»nine more specs«, »The nine are«, »Eight specs«): genau sie sind veraltet; AGENTS.md zählt auch nicht.
- **Kein CHANGELOG-Eintrag**: keine öffentliche Fläche der Library ändert sich; `/llms.txt` ist eine Seite des Lookbooks.
- **`house.mjs`**: nur der Kommentar wird berichtigt, nicht das Bild — eine Änderung an `glow()` änderte das gerenderte Asset.

## Vorgehen

### A. `/llms.txt` liest Fences mit dem gemeinsamen Leser (Korrektheitsfehler: Regressionstest zuerst)

1. **Regressionstest, rot sehen.** In `apps/lookbook/src/site/llmsTxt.spec.ts` einen Fall ergänzen, in eigenem `llmsTxt({...})`-Aufruf (die geteilte Konstante `output` bleibt unverändert), Titel:
   `keeps the lines of a fenced block in a description as they are, a tilde fence included`.
   Eingabe `capabilities` (Template-String wie oben in der Datei, Backticks escapen):
   ```
   # Capabilities of @spearwolf/twopoint5d

   ## I have …

   ### Single image

   A description with a block:

   ~~~sh
   # a comment in the block
   ## not a heading either
   ~~~

   - [A thing](https://twopoint5d.dev/atlas/a/b/) · `catalog/a/b.md` · `B`
   ```
   Erwartung: die Ausgabe enthält `\n~~~sh\n# a comment in the block\n## not a heading either\n~~~\n` unverändert und weiterhin `\n#### Single image\n`. Lauf `pnpm nx test lookbook -- src/site/llmsTxt.spec.ts` vor dem Fix: rot (die `# `-Zeile fehlt, die `## `-Zeile steht als `### `). Ausgabe des roten Laufs in den Report.
2. **Fix in `apps/lookbook/src/site/llmsTxt.ts`.** Import oben:
   `import {markdownLines} from '../../../../scripts/shared/markdownFences.mjs';`
   `embedCapabilities` iteriert `markdownLines(capabilities.split('\n'))` statt der rohen Zeilen und ohne eigenes `fence`-Flag: nur eine Zeile mit `kind === 'text'`, deren `text` auf `/^#{1,5} /` passt, wird behandelt (`# `-Zeile fällt weg, sonst `#` davor); jede andere Zeile geht mit ihrem `text` unverändert durch. Rückgabe (`join`, `replace(/^\n+/, '')`, `trimEnd()`) bleibt. TSDoc von `embedCapabilities` um einen Halbsatz ergänzen: Code in einem Fence bleibt stehen, gelesen wie jede Markdown-Prüfung des Repos (`scripts/shared/markdownFences.mjs`).
3. **`apps/lookbook/tsconfig.json`**: in `compilerOptions` `"allowJs": true` (kein `checkJs`), mit Kommentar: die Module unter `src/site/` importieren den gemeinsamen Fence-Leser aus `scripts/shared/`, JavaScript mit JSDoc-Typen, die der Checker nur mit `allowJs` liest. Auf oberster Ebene `"exclude": ["dist", "public", "coverage", "assets-src"]`, mit Kommentar: Build-Ausgabe, Vendor-Skripte und Coverage-Report sind kein Quelltext des Programms; die Asset-Generatoren prüft `assets-src/tsconfig.json`. Kein `include` setzen.
4. **`apps/lookbook/project.json`**: `"{workspaceRoot}/scripts/shared/markdownFences.mjs"` in die `inputs` von `typecheck`, `build`, `test` und `coverage` (je neben den anderen `{workspaceRoot}/…`-Einträgen, vor dem `dependentTasksOutputFiles`-Objekt). `test`/`coverage` hält `scripts/nxInputs/lookbookSiteInputs.test.mjs` (Resolver liest die Imports von `src/site/*.ts`); `build`/`typecheck` hält keine Spec, deshalb von Hand.
5. **Kommentare nachziehen**:
   - `scripts/nxInputs/lookbookSiteInputs.test.mjs:63–65` »The modules in `src/site/` import the guide list and the catalog vocabulary from outside the app … a changed guides.json or vocabulary file has to be an input …« → den Fence-Leser mitnennen (die Liste ist sonst unvollständig). Testcode unverändert.
   - `scripts/shared/markdownFences.mjs:2` »Every check of the repo that has to tell code from text in Markdown reads it here.« → »Every module of the repo that has to tell code from text in Markdown reads it here — the checks and the site's /llms.txt alike.«
   - `AGENTS.md:357–359` »The checks of the guides — anchors, links, tables, the changelog — and the link rewrite of the agent package read fences the same way (`scripts/shared/markdownFences.mjs`).« → die `/llms.txt` der Site ergänzen.

### B. Typecheck-Liste (Queue-Eintrag 1)

6. `AGENTS.md:112–117` (Bullet `pnpm typecheck`): die Asset-Generatoren des Lookbooks unter `apps/lookbook/assets-src/` in die Aufzählung, als JavaScript geprüft wie die Browser-Tests und `scripts/` (»both as JavaScript« wird zu einer Formulierung für alle drei), mit dem Zusatz, dass sie ohne `noUncheckedIndexedAccess` geprüft werden (Grund im Kommentar ihrer `tsconfig.json`).
7. `docs/architecture.md:166–171` (Bullet `typecheck` in §3): ein Satz dazu — die Asset-Generatoren unter `apps/lookbook/assets-src/` prüft der `typecheck` des Lookbooks (`assets:check`, `tsc -p assets-src/tsconfig.json`) als JavaScript unter der strikten Root-Config, ohne `noUncheckedIndexedAccess`; der Grund steht in `apps/lookbook/assets-src/tsconfig.json`.

### C. Spec-Listen (Queue-Einträge 2 und 5)

8. `docs/architecture.md:667–671`, erster Satz: die Helfer-Kategorien vervollständigen, Zählwort weg. Soll-Inhalt: die Helfer der Publish-Pipeline, des CI-Cache-Servers, des Locks des lokalen Gates, des Audit-Filters des Deploys (`selectAdvisories`), des Peer-Dependency-Checks (`findRuntimeDependencies`, `findUndeclaredImports`), der Code-Block-Prüfung, des Nameable-Types-Checks, des Feature-Katalogs und des Agent-Pakets (`readCatalog`, `checkCatalog`, `markdown`, `capabilityMap`, `packageLinks`, `writeAgentPackage`, `libraryExports`, `readCompilerOptions`), des Scanners der Briefing-Eval (`findHandRolled`) und des Preview-Generators laufen unter `node --test`, »and more specs share that run«; »The nine are:« → »These are:«. Die Dateinamen in Klammern sind Orientierung für dich, nicht Pflichttext.
9. Liste darunter um je einen Eintrag ergänzen, im Stil der vorhandenen (was der Spec festhält, warum nur ein Spec es sieht). Jede Beschreibung vor dem Schreiben gegen die `it`-Titel der Datei prüfen:
   - `scripts/catalog/catalog.test.mjs` — hält den Feature-Katalog unter `packages/twopoint5d/catalog/` an die Exporte der Library, die Lookbook-Demos, die Guides und das Changelog.
   - `scripts/catalog/handRolledGuides.test.mjs` — hält die `handRolled`-Muster des Katalogs vom Code fern, den die Guides empfehlen.
   - `scripts/agentPackage/skill.test.mjs` — hält die Links des Skills `using-twopoint5d` an seinen Ordner, die absoluten URLs der Site und den Katalog.
   - `scripts/docs/guideLinks.test.mjs` und `scripts/docs/guideTables.test.mjs` (ein Eintrag) — neben den Prüfern selbst halten sie die Guides unter `packages/twopoint5d/docs/` an ihre Links und an die Zellen ihrer Tabellen.
   - `scripts/lookbook/siteBase.test.mjs` — hält Seiten und URLs des Lookbooks an eine Site, die von der Wurzel ausgeliefert wird, und den Origin der Site-Config an den, den das Paket verlinkt.
   - `scripts/lookbook/landingStills.test.mjs` — hält die Stills der Landing Page an die CSS-Größe ihres `<img>` (`STILL_SCALE`).
   - `scripts/nxInputs/agentPackageInputs.test.mjs` — fährt git und Nx: hält die Inputs von `twopoint5d:build` an jede Datei, aus der das Agent-Paket entsteht.
   - `scripts/nxInputs/lookbookSiteInputs.test.mjs` — fährt git und Nx: hält die Inputs von `lookbook:build` und `lookbook:typecheck` an die getrackten Guides und Katalogdateien, die von `build` an README und Changelog, die der URL-Vertrag liest, und die von `test`/`coverage` an die Dateien, die die Module unter `src/site/` von außerhalb der App importieren (nach Schritt 2 auch den Fence-Leser).
10. `docs/architecture.md:710–723`: »Eight specs start a script itself« → »These specs start a script itself, as a child process: …« (ohne Zahl), und `scripts/briefingEval/countHandRolled.mjs` über ein Wegwerf-Verzeichnis eines Konsumenten in die Aufzählung (vor dem abschließenden »because their exit codes …«; das »and« der Aufzählung wandert mit).
11. `AGENTS.md:78–84` (Bullet `pnpm test:scripts`): in die Helfer-Aufzählung den Peer-Dependency-Check und den Scanner der Briefing-Eval; in die Kindprozess-Liste `countHandRolled.mjs` (»…, `installGitHooks.mjs`, `compareBenchResults.mjs` and `countHandRolled.mjs` as child processes«).

### D. Rückblicke und Kleinkram (Queue-Einträge 3, 4, 7)

12. `packages/twopoint5d/vite.config.ts:66–68`: »the sprite module was rebuilt with complete coverage as a requirement, and a line without a test there is a regression, not noise« → »complete coverage is a requirement of the sprite module, so a line without a test there is a regression, not noise«. Nur der Kommentar, keine Schwelle.
13. `docs/architecture.md:226–228`: derselbe Satz, gleich umformuliert.
14. `docs/architecture.md:294`: »Now an init script of each launcher sets the backend before the page loads« → »An init script of each launcher therefore sets the backend before the page loads« (der Satz davor beginnt schon mit »So«).
15. `CLAUDE.md:3–4`: »is the agent context for this repository, and it is short.« → »is the agent context for this repository.« Rest des Satzes und der Datei unverändert.
16. `apps/lookbook/assets-src/stage-masks/matte-ink/house.mjs:379`: »the glow of the lit window and of the moon spills over what is in front« → »the glow of the lit window spills over what is in front«. `glow()` und das Bild bleiben, kein Asset neu erzeugen.

### Prüfen vor dem Report

- `pnpm nx test lookbook -- src/site/llmsTxt.spec.ts` grün (nach rot vor Schritt 2)
- `node --test scripts/nxInputs/lookbookSiteInputs.test.mjs` grün
- `pnpm nx typecheck lookbook --skip-nx-cache`: `astro check` mit 0 Fehlern und denselben 5 Hints wie vorher; meldet er Fehler in einer `.js`/`.mjs`-Datei, gehört deren Verzeichnis in das `exclude` aus Schritt 3 — mit Grund im Report
- `pnpm run ci` grün

## Nicht in diesem Paket

- Der Lint-Override der Probierstube (`biome.jsonc:170–173`) und sein Satz in `docs/architecture.md:155–158` — Paket 18.
- Weitere Aufzählungen in `AGENTS.md`/`docs/architecture.md`, die nicht Typecheck oder `scripts/`-Specs betreffen: melden, nicht ändern.

## Urteil des Reviewers (Zug 3 und Runde 1)

1. Typecheck-Liste ohne Asset-Generatoren — behoben: `AGENTS.md:112–122`, `docs/architecture.md:166–176`
2. §6-Spec-Liste — behoben: `docs/architecture.md` §6 ab `:655`, §3 `test:scripts` `:199–201` verweist auf §6; alle 58 `scripts/**/*.test.mjs` zugeordnet
3. Rückblicke — behoben: `packages/twopoint5d/vite.config.ts:60–64`, `docs/architecture.md:227–229`, `:294–295`
4. `CLAUDE.md` »short« — behoben: `CLAUDE.md:3–4`
5. Kindprozess-Liste in AGENTS.md — behoben: `AGENTS.md:78–86`
6. Eigener Fence-Umschalter in `llmsTxt.ts` — behoben: `apps/lookbook/src/site/llmsTxt.ts` (`embedCapabilities` über `markdownLines`), Spec-Fall in `llmsTxt.spec.ts`; dazu `scripts/catalog/handRolledGuides.test.mjs:9,15–20`
7. `house.mjs` Kommentar — behoben: `apps/lookbook/assets-src/stage-masks/matte-ink/house.mjs:379`

## Kleine Befunde (ohne Runde)

- `docs/architecture.md:725` — »These specs start a script itself« folgt direkt auf die Liste und liest sich, als seien deren Specs gemeint; »Further specs …« wäre eindeutig.
- `docs/architecture.md:660` — »These are:« bezieht sich grammatisch auf »all of them«, gemeint sind die »more specs«.
- `AGENTS.md:87` — Zeile mit 104 Zeichen, Nachbarn brechen bei rund 90 um.
- `scripts/catalog/handRolledGuides.test.mjs:18` — `block.info` ungetrimmt, ein Fence mit Leerzeichen vor der Sprache fällt still aus der Prüfung (wie vorher; `.trim()` behebt es).
- Commit-Message »under an entry of section 6« zu eng — vor dem Commit berichtigt.
