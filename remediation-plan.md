# Remediation-Plan — twopoint5d

Quelle: ./audit.json vom 2026-12-29 · Branch: main · erstellt: 2026-12-30
Baseline: `pnpm run ci` ✗ exit 1, bricht in `test:scripts` ab (1 Fehler, vorbestehend, siehe unten); davor grün: clean, lint, build, typecheck, checkPkgTypes, checkNameableTypes, lintPkg · danach einzeln gemessen: `pnpm nx run-many -t coverage allocations` ✓ · `pnpm run test:browser` ✓
Arbeitsverzeichnis: /tmp/claude-1000/s/965556042965/scratchpad/remediation (Diffs und Verify-Logs, außerhalb der Versionierung)
Paketdetails: docs/remediation/paket-<N>.md — je Paket eine Datei, angelegt von dessen Zug 0
Scope: 6 Findings (1 medium, 5 low) aus dem Bereich Project-Harness (`domain: harness` in der audit.json) · ausgenommen: alle Findings aus `domain: code`, acknowledged, die vier offenen Fragen (alle zum Code oder zum Prüfumfang)
Scope-Regel: der ganze Bereich Project-Harness, jede Kategorie und jede Severity; neue Funde, die erst im Lauf auffallen, kommen gleich mit, jeder Bereich, jede Kategorie und jede Severity. Was schon als Finding in der audit.json steht, ist kein neuer Fund
Kaltstarts: 1 Paket × mindestens 3 Agenten ≈ 3, je Nachrunde zwei mehr · 6,0 Findings je Paket, dazu 3 neue Funde aus der Baseline
Stand (2026-12-30): Lauf abgeschlossen, alle vier Pakete committet (995c1319, 8cf0623a, d0662069, 4e35076b), nichts blockiert, keine offenen Befunde · `pnpm run ci` am Ende exit 0

Diese Datei führt einen Lauf des Skills `js-ts-audit-remediation` und hält
seinen Stand. Wer hier weiterarbeitet: diesen Skill laden, die eingetragenen
Hashes gegen `git log --oneline` halten, beim obersten Paket ohne `[x]`
einsteigen. Der Lauf ist erst fertig, wenn auch »Offene Befunde« leer ist.
Statusmarken: `[ ]` offen · `[~]` Detailplan steht, Umsetzung läuft · `[x]`
erledigt · `[r]` committet, Review wird nachgezogen · `[!]` geparkt, Stand im Stash.

## Entscheidungen
- Behoben werden alle Findings aus dem Bereich Project-Harness; neue Funde kommen gleich mit, Ziel ist ein in diesem Bereich issue-freier Stand (2026-12-30, Nutzer)
- Grobplan still freigegeben, alle Prüfzeilen ✓ (2026-12-30, Orchestrator nach Schritt 5)
- Dritte Drain-Runde wird gefahren statt den Rest ins Audit zu geben: das Ziel des Nutzers ist ein issue-freier Bereich, beide Reste liegen darin und sind klein (2026-12-30, Orchestrator, Nutzer nicht gefragt)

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
  Commits; davor `AGENTS.md` lesen, seine Regeln binden.
- Was das Gerüst neu prüft oder anders tut, zieht im selben Commit `docs/architecture.md`
  und, wo es dort steht, `AGENTS.md` nach. Ein CHANGELOG-Eintrag nur, wenn ein Nutzer
  der Library etwas davon sieht (Skill `updating-changelog`).
- Verify je Paket: `pnpm lint`, `pnpm typecheck`, `pnpm test:scripts`, die Specs der
  berührten Module, `pnpm nx run lookbook:coverage`, bei Änderungen am Browser-Harness
  `pnpm test:browser`. `pnpm run ci` läuft einmal im Abschluss, nie neben einem
  anderen Lauf im selben Checkout.
- Keine künstliche Last auf der Maschine, um Timing nachzustellen: Fake Timers,
  Test-Hooks oder Throttling einer einzelnen Seite.

## Vorbestehende Fehler
- `pnpm test:scripts` (und damit `pnpm run ci:checks`, `pnpm run ci` und die CI auf `main`) — 1 Fehler, vor Lauf-Beginn vorhanden: `scripts/checkDocSnippets/typecheckInputs.test.mjs` meldet `audit.md`, das seit ebc8ea52 im Repo liegt und kein Input von `twopoint5d-testing:typecheck` ist · behoben in Paket 1 (995c1319), blockiert seither wie jeder andere Fehler

## Offene Befunde
Nebenbefunde aus den Paketen: was auch ohne diesen Lauf falsch war. Jeder
Eintrag wird beschlossen, bevor der Lauf endet — Paket oder Rückgabe ins Audit.
Ein leerer Abschnitt ist Abschlussbedingung, kein Zufall. Das Urteil am Ende
der Zeile misst den Eintrag an der Scope-Regel oben: `→ Scope`, `→ Audit`,
`→ Rückfrage`.

## Pakete

### [x] 1. Project-Harness: Deployment, Typprüfung, Coverage und Test-Runner
- Detail: docs/remediation/paket-1.md
- Findings: BUILD-001 (medium), TEST-001 (low), BUILD-002 (low), TYPE-001 (low), TEST-002 (low), TEST-003 (low)
- Nebenbefund, schon bei der Baseline aufgefallen:
  - `packages/twopoint5d-testing/project.json:28` — `audit.md` ist versioniert, aber kein Input des Typechecks der Doku-Codeblöcke; das Gate ist deshalb rot (siehe »Vorbestehende Fehler«) · BUILD, high (geschätzt)
  - `pnpm-workspace.yaml:49` — der Override `nx>minimatch: 11.0.11` hält eine Version mit neuem Advisory fest (GHSA-p9q2-3w37-w9wr, moderate, Fix 11.0.25), auch `rimraf>glob>minimatch` ist betroffen; das Sicherheitsupdate von Dependabot scheitert daran (`security_update_not_possible`) · SEC, medium (geschätzt)
  - `pnpm-lock.yaml` — `ua-parser-js` unter `@web/dev-server-esbuild` steht in einer Version mit Advisory (GHSA-xmcr-vgrj-vxj8, moderate, Fix 1.0.42) · SEC, medium (geschätzt)
- Ziel: Das Gerüst veröffentlicht nur die Spitze von `main` und prüft, was es zu prüfen vorgibt: jede Konfiguration, jedes Modul mit Spec, jede Zusage eines Tests; Gate und `pnpm audit` sind sauber bis auf die begründeten Ausnahmen.
- Bereich: `.github/workflows/pages.yml`, `apps/lookbook/` (`vitest.config.ts`, `project.json`), `packages/twopoint5d/` (tsconfigs, `project.json`, `src/water/Water.spec.ts`), `packages/twopoint5d-testing/` (tsconfig, `web-test-runner*.config.js`, `project.json`), `scripts/`, `pnpm-workspace.yaml`, `pnpm-lock.yaml`, `docs/architecture.md`
- Hinweis: zuerst das rote Gate. `audit.md` erzeugt `pnpm audit:md` bei jedem Lauf neu; Ausnahme oder Input, das entscheidet Zug 0 an `trackedMarkdownFiles.mjs`. `pnpm audit` vollständig lesen, nicht nur die beiden genannten Pakete, und die Kommentare der Overrides nachziehen. Je Finding die ganze Klasse ansehen, nicht nur die Fundstelle: weitere Konfigurationen außerhalb jeder Typprüfung (`web-test-runner.quick.config.js`), weitere Nx-Inputs, die etwas Geprüftes nicht nennen, weitere Assertions, die einen Wert mit sich selbst vergleichen. Zum Pages-Workflow in Zug 0 klären: ist die CI der neuen Spitze rot, überspringt eine reine Spitzen-Prüfung den grünen Commit davor, und die Site bleibt bis zum nächsten grünen Lauf stehen; das gehört entweder vermieden oder in `docs/architecture.md` gesagt. Der Workflow lässt sich lokal nicht ausführen, der Beleg dafür ist entsprechend zu benennen
- Hängt ab von: —
- Hash: 995c1319
- Ergebnis: 1 Runde · alle sechs Findings, das rote Gate und beide Advisories behoben, vom Reviewer bestätigt · Regressionstests, vor dem Fix rot: `every debug page of Firefox opens in the visible browser`, `every tracked Markdown file is an input of twopoint5d-testing:typecheck`, `names every module that has a spec of its own name beside it`, `every tracked file of the programs of lookbook:typecheck is an input of it`, `every data file of the assets is an input of lookbook:test`/`:coverage`, `every file a browser test names is an input of twopoint5d-testing:test`/`:quick`; die Assertion in `Water.spec.ts` rot bei auskommentiertem Disposed-Guard · `pages.yml` ist als Workflow nicht gelaufen: geprüft sind actionlint und der Shell-Schritt gegen die echte API · klein: 3 Stilfragen, siehe Paketdatei
- Nebenbefunde: → Queue (3)
- Folgen: keine
- Schnittstellen: `targetInputs(target)` in `scripts/nxInputs/targetInputs.mjs` ist neu, jeder Spec über `nx show target inputs` benutzt es · `web-test-runner.config.js` exportiert zusätzlich `chromiumWebGPU` · `packages/twopoint5d-testing/tsconfig.node.json` prüft `*.config.js` · ein neues Lookbook-Modul mit gleichnamiger Spec muss in `coverage.include`

### [x] 2. Nachrunde: Funde des Laufs
- Detail: docs/remediation/paket-2.md
- Nebenbefund:
  - `docs/architecture.md`, §6, Liste der Specs — `scripts/lookbook/assetCredits.test.mjs` fehlt dort, `AGENTS.md` nennt ihn · Paket 1 · DOC, low (geschätzt)
  - `package.json:53` — `nx` 24.2.1 verlangt als Peer `typescript ^5.9.0 || ^6.0.0`, im Root liegt 7.1.2; `pnpm` warnt bei jedem Auflösen des Lockfiles · Paket 1 · BUILD, low (geschätzt)
  - `packages/twopoint5d-testing/project.json:51` — der Input-Glob `docs/remediation/*-remediation-report.md` deckt weder `docs/remediation/paket-<N>.md` noch `remediation-plan.md`; werden diese Dateien committet, wird `typecheckInputs.test.mjs` und damit das Gate rot · Paket 1 · BUILD, medium (geschätzt)
- In Zug 0 dazugekommen, je dieselbe Ursache wie ein Eintrag oben:
  - `docs/architecture.md:590` — nennt eine Dependabot-Regel für Majors von `typescript`, die es seit 3014463a nicht gibt · DOC, low (geschätzt)
  - `docs/architecture.md:652`, `AGENTS.md:277` — beschreiben die API von TypeScript 7.0, installiert ist 7.1.2 mit `typescript/sync`; die Aufzählung der Skripte mit klassischer API ist unvollständig · DOC, low (geschätzt)
  - `docs/architecture.md`, §6, und `AGENTS.md` — `scripts/docs/wholePage.test.mjs` fehlt · DOC, low (geschätzt)
- Folge von: Paket 1, drei kleine Befunde des Reviewers — `docs/architecture.md` §3, Lookbook-Absatz: »set by the same rule« steht weit weg von der Regel, auf die es sich bezieht · `docs/architecture.md` §5: der Umbruch teilt den Code-Span `pnpm audit` · `packages/twopoint5d-testing/web-test-runner.config.js:83`: Kommentarzeile länger als ihre Nachbarn
- Ziel: Was der Lauf nebenbei gefunden hat, ist behoben: das Gate bleibt auch mit versioniertem Remediation-Plan grün, `pnpm install` meldet keinen Peer-Konflikt ohne Begründung, und die Liste der Specs ist vollständig.
- Bereich: `packages/twopoint5d-testing/`, `pnpm-workspace.yaml`, `docs/architecture.md`, `AGENTS.md` (`package.json` und `pnpm-lock.yaml` bleiben: den Peer-Konflikt löst eine Regel für pnpm, kein Versionswechsel)
- Hinweis: der Abschluss dieses Laufs committet `remediation-plan.md` und `docs/remediation/paket-*.md` und löscht beide im nächsten Commit; dazwischen muss das Gate grün sein. nx 24.2.1 ist die neueste Version auf npm (geprüft 2026-12-30), ein Bump löst den Peer-Konflikt also nicht; TypeScript wird nicht zurückgestuft. Weitere Peer-Warnungen von `pnpm install` gleich mit ansehen, ebenso weitere Lücken in der Liste der Specs
- Hängt ab von: 1
- Hash: 8cf0623a
- Ergebnis: 0 Runden · die drei Nebenbefunde, die drei dazugekommenen Stellen und die drei Stilstellen behoben, vom Reviewer bestätigt, keine Befunde · Regressionstest `every tracked Markdown file is an input of twopoint5d-testing:typecheck`, über einen zweiten Git-Index mit den Dateien des Laufs vor dem Fix rot
- Nebenbefunde: → Queue (2)
- Folgen: keine
- Schnittstellen: `peerDependencyRules.allowedVersions` in `pnpm-workspace.yaml` ist neu, jeder Eintrag mit Grund und Ablaufbedingung

### [x] 3. Nachrunde: Architektur-Doku gegen die Manifeste
- Detail: docs/remediation/paket-3.md
- Nebenbefund:
  - `docs/architecture.md:573`, `AGENTS.md:262` — die Aufzählung der Katalog-Werkzeuge, die mehr als ein Manifest nennt, lässt `yaml` aus (`package.json:58`, `apps/lookbook/package.json:35`) · Paket 2 · DOC, low (geschätzt)
  - `docs/architecture.md:76` — unter den Konsumenten, die den Build-Output der Library als Input nehmen, fehlt `twopoint5d-testing:quick` (`packages/twopoint5d-testing/project.json:19`) · Paket 2 · DOC, low (geschätzt)
- In Zug 0 dazugekommen, dieselbe Ursache: 23 weitere Aufzählungen und Zahlen in beiden
  Dokus, die den Manifesten hinterherhinken, je mit fertigem Text in der Paketdatei · DOC,
  low (geschätzt)
- Folge von: Paket 1 — `docs/architecture.md:693`: `@types/node` steht seit 995c1319 auch im
  Testpaket, der Satz nennt drei Projekte
- Ziel: Was `docs/architecture.md` und `AGENTS.md` über Targets, Inputs, Katalog, Workflows und Prüfungen aufzählen, steht so auch in `project.json`, den Manifesten und `.github/`.
- Bereich: `docs/architecture.md` (§2, §3, §4, §5, §6), `AGENTS.md` (§4 in Zug 0 dazugenommen: der dritte Schritt des Builds fehlt dort, und die Ausnahmen unter `scripts/` stehen in beiden Dokus)
- Hinweis: letzte Nachrunde zur Doku. Deshalb nicht nur die zwei Sätze: jede Aufzählung und jede Zahl in den genannten Abschnitten einmal gegen `project.json`, `package.json`, `pnpm-workspace.yaml` und `.github/` halten und Abweichungen gleich hier beheben, sie haben dieselbe Ursache. Nur Doku, kein Code; kein Umbau des Textes
- Hängt ab von: 2
- Hash: d0662069
- Ergebnis: 1 Runde · beide Nebenbefunde, die 23 dazugekommenen Stellen und die Folge aus Paket 1 behoben, vom Reviewer bestätigt; aus dem Review dazu `AGENTS.md:59` und der Kommentar in `apps/lookbook/vitest.config.ts:16`, dieselbe Ursache · reine Doku, kein Regressionstest · klein: keine offen
- Nebenbefunde: → Queue (2, einer davon aus Zug 0)
- Folgen: keine

### [x] 4. Nachrunde: Inputs aus dem Build der Library
- Detail: docs/remediation/paket-4.md
- Nebenbefund:
  - `packages/twopoint5d-testing/project.json:16`, `:31`, `apps/lookbook/project.json:75`, `:97` — vier Targets, die Browser-Suite darunter, nehmen das ganze `dist/` der Library als Input, lesen daraus aber nur Code und Manifest; jede Änderung an Guide, Katalog oder Skill startet sie deshalb neu · Paket 3 · BUILD, low (geschätzt)
  - `scripts/nxInputs/lookbookSiteInputs.test.mjs:6`, `:96` — Kopfkommentar und Testname (»the site takes no text of the library from its dist/«) versprechen, dass die Site keinen Text aus `dist/` liest; geprüft werden nur statische Importe, und `apps/lookbook/src/site/urlContractIntegration.ts` liest dort per `readFileSync()` · Paket 3 · TEST, low (geschätzt)
- In Zug 0 dazugekommen, dieselbe Ursache, je mit Beleg in der Paketdatei:
  - `packages/twopoint5d-testing/project.json:60`, `apps/lookbook/project.json:38` — auch beide `typecheck`-Targets nehmen das ganze `dist/` · BUILD, low (geschätzt)
  - dieselben Targets — das Quellmanifest `packages/twopoint5d/package.json`, über dessen `exports` sie die Library auflösen, ist bei fünf von ihnen kein Input; ein kaputtes `exports` bleibt grün aus dem Cache · BUILD, medium (geschätzt)
  - `apps/lookbook/vitest.config.ts:19` — der Modul-Cache von Vitest merkt sich die aufgelöste Datei der Library, die Specs urteilen lokal nach einer Änderung an `exports` über die alte · TEST, low (geschätzt)
- Ziel: Die Tests und Typprüfungen starten neu, wenn sich ändert, was sie aus dem Build der Library lesen, und nur dann; der Spec über die Inputs der Site verspricht genau das, was er prüft.
- Bereich: `nx.json`, `packages/twopoint5d-testing/project.json`, `apps/lookbook/` (`project.json`, `vitest.config.ts`), `scripts/nxInputs/`, `docs/architecture.md` §2 und §6, `AGENTS.md` (in Zug 0 erweitert: der engere Input steht als benannter Input in `nx.json`, der neue Spec in beiden Dokus)
- Hinweis: erprobter Fix und Messung zum ersten Punkt stehen in docs/remediation/paket-3.md, »Nebenbefund für die Queue«. Ein zu enger Input ist schlimmer als ein zu weiter: er spielt ein altes grünes Ergebnis zurück. Deshalb belegen, was jedes der vier Targets aus `dist/` liest, auch zur Laufzeit per Dateizugriff, bevor der Glob enger wird
- Hängt ab von: 3
- Hash: 4e35076b
- Ergebnis: 1 Runde · beide Nebenbefunde und die drei in Zug 0 dazugekommenen Stellen behoben, vom Reviewer bestätigt; aus dem Review dazu drei Textstellen in `docs/architecture.md` §2 und `AGENTS.md` · Regressionstest `the code and the manifests of the library, and nothing else of its dist/, are inputs of <target>` in `scripts/nxInputs/builtLibraryInputs.test.mjs`, vor dem Fix für alle sechs Targets rot · `fsModuleCache: false` hat keinen eigenen Spec, Beleg aus dem Wegwerf-Klon in der Paketdatei · klein: keine offen · die Browser-Suite lief im Paket nicht, sie läuft im Abschluss mit `pnpm run ci`
- Nebenbefunde: keine
- Folgen: keine
- Schnittstellen: benannter Input `builtLibrary` in `nx.json`, jedes neue Target gegen die gebaute Library nimmt ihn und kommt in die Liste des Specs · `resolvedInputs(target)` in `scripts/nxInputs/targetInputs.mjs` ist neu, `targetInputs(target)` unverändert · `pnpm test:scripts` braucht jetzt eine gebaute Library (`pnpm build:twopoint5d`)
