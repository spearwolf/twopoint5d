# Paket 2 — Nachrunde: Funde des Laufs

Gehört zu `./remediation-plan.md`. Dort stehen Marke, Hash und der Stand des
Laufs, hier die Einzelheiten dieses Pakets. Bei Widerspruch gilt der Plan.

- Findings: keine aus der `audit.json`; drei Nebenbefunde aus Paket 1, drei kleine
  Befunde seines Reviewers, dazu drei Stellen derselben Ursachen aus Zug 0 (unten)
- Ziel: Was der Lauf nebenbei gefunden hat, ist behoben: das Gate bleibt auch mit
  versioniertem Remediation-Plan grün, `pnpm install` meldet keinen Peer-Konflikt ohne
  Begründung, und die Liste der Specs ist vollständig.
- Modell: mittlere Stufe
- Effort: low
- Dateien:
  - `packages/twopoint5d-testing/project.json`
  - `packages/twopoint5d-testing/web-test-runner.config.js` (nur ein Kommentar)
  - `pnpm-workspace.yaml` (`pnpm-lock.yaml` und `package.json` bleiben, wie sie sind)
  - `docs/architecture.md` (§2, §3, §5, §6)
  - `AGENTS.md`

## Vorgehen

Vor dem ersten Edit `AGENTS.md` lesen. Code, Kommentare und Doku auf Englisch, ohne
Finding-IDs, ohne Rückblick auf den Vorzustand. Die Texte unten sind fertig: einsetzen,
an die Zeilenbreite der Nachbarn umbrechen (in den beiden Dokus rund 90 Zeichen),
nichts dazuschreiben. Zeilennummern gelten für 995c1319. Die Schritte 1 und 2 sind in
einem Wegwerf-Klon durchgespielt, die genannten Ausgaben stammen daraus.

`remediation-plan.md` und `docs/remediation/paket-*.md` bleiben im echten Git-Index
ungetrackt, auch für den roten Beleg in Schritt 1.

### 1. Das Gate bleibt grün, wenn die Dateien eines Laufs versioniert sind

**Zuerst rot sehen**, über einen zweiten Index im Arbeitsverzeichnis, damit der echte
unberührt bleibt. Der vorhandene Spec ist der Regressionstest, ein neuer entsteht nicht:

```bash
A=/tmp/claude-1000/s/965556042965/scratchpad/remediation
cp .git/index "$A/paket-2.index"
GIT_INDEX_FILE="$A/paket-2.index" git add -N -- remediation-plan.md docs/remediation/paket-1.md docs/remediation/paket-2.md
GIT_INDEX_FILE="$A/paket-2.index" node --test scripts/checkDocSnippets/typecheckInputs.test.mjs
```

Erwartet: rot, die Meldung nennt genau diese drei Dateien.

`packages/twopoint5d-testing/project.json`, Target `typecheck`, `inputs`:
- nach `"{workspaceRoot}/audit.md",` die Zeile `"{workspaceRoot}/remediation-plan.md",`
- `"{workspaceRoot}/docs/remediation/*-remediation-report.md"` wird
  `"{workspaceRoot}/docs/remediation/*.md"`

Danach denselben letzten Befehl noch einmal: grün. `git status --short` zeigt die
Dateien des Laufs weiter mit `??`.

Entschieden: Input, keine Ausnahme in `trackedMarkdownFiles.mjs`, wie in Paket 1 bei
`audit.md`; das Skript liest jede getrackte Markdown-Datei, und eine Ausnahme bräuchte
eine zweite Liste samt Spec. Preis: Nx zählt auch ungetrackte Dateien als Input, während
eines Laufs macht also jede Änderung am Plan den Cache dieses einen Targets ungültig.
Gemessen: 4 s für Build der Library und Typecheck zusammen.

`docs/architecture.md` §2, Zeilen 92–94 (»`project.json` names those files … does not
invalidate the cache.«) werden:

> `project.json` names those files by the directories that hold tracked docs, and the five
> at the root by name: `AGENTS.md`, `CLAUDE.md`, `README.md`, `audit.md`, which
> `pnpm audit:md` writes, and `remediation-plan.md`. So an untracked note in any other
> place — which the check never reads — does not invalidate the cache. The plan of a
> remediation run and its files under `docs/remediation/` are inputs although they are
> untracked while the run lasts: its last step commits them, and the gate has to hold on
> that commit.

### 2. Der Peer-Konflikt von `nx`: eine Ausnahme mit Begründung

Vorher sehen: `pnpm install --resolution-only` meldet genau einen Konflikt,
`nx 24.2.1 … unmet peer typescript@"^5.9.0 || ^6.0.0": found 7.1.2`. (Die zweite Warnung,
`marked-terminal@7.3.0` deprecated, kommt aus `@arethetypeswrong/cli` 0.18.6, der
neuesten Version. Sie ist kein Peer-Konflikt und bleibt.)

Entschieden: eine Regel für pnpm, kein Bump und kein Zurückstufen. Der Peer ist
`optional`, auch `nx@next` (24.3.0-beta.0) nennt denselben Bereich, und nx 24.2.1 kann
TypeScript 7.1 schon: `getTypescriptBackend()` in
`nx/dist/src/plugins/js/utils/typescript-backend.js` nimmt ab 7.1 `typescript/sync` (hier
geprüft: `kind: 'api'`, Version 7.1.2) und weist nur 7.0 ab. Daher beginnt der Bereich
bei 7.1 und endet vor 8.

`pnpm-workspace.yaml`, zwischen dem Block `overrides:` und dem Kommentar über
`auditConfig:`:

```yaml
# Peer ranges that lag behind what the package runs with. Each entry says why it holds and when it
# can go; pnpm install reports every other conflict.
peerDependencyRules:
  allowedVersions:
    # nx 24.2.1 asks for typescript ^5.9.0 || ^6.0.0, but drives the API of 7.1 where it finds one
    # (dist/src/plugins/js/utils/typescript-backend.js in nx). It refuses 7.0, so the range starts at
    # 7.1. Drop this entry once the nx in package.json names typescript 7 in its peer range.
    'nx>typescript': ^7.1.0
```

Danach `pnpm install`. Erwartet: `pnpm-lock.yaml` ändert sich nicht.
`pnpm install --resolution-only` meldet keinen Peer-Konflikt mehr. (Gegenprobe im Klon:
mit `~7.0.0` an derselben Stelle steht die Meldung wieder da, die Regel greift also und
schaltet nicht alles stumm.)

### 3. `docs/architecture.md` §5 und `AGENTS.md`: was über TypeScript 7 dort steht

Vier Aussagen stimmen mit dem Stand nicht überein. Ursache ist dieselbe wie in Schritt 2:
der Sprung des Katalogs auf 7.1 ist nicht überall nachgezogen.

- §5, Zeile 590: `.github/dependabot.yml` ignoriert Majors nur von `@types/node`; die
  Regel für `typescript` gibt es seit 3014463a nicht mehr, und Zeile 667 sagt das auch.
  Der Satz wird: »So each of them, and every major update but those of `@types/node`,
  which it ignores (see below), comes as a pull request by itself, to be reviewed on its
  own.«
- §5, Zeilen 652–660: 7.1.2 exportiert `typescript/sync`, `typescript/async` und
  `typescript/ast`, kein `typescript/unstable/*`; und die Aufzählung nennt vier Skripte
  und drei Specs, es sind fünf (`scripts/shared/libraryExports.mjs` fehlt) und vier
  (`scripts/nxInputs/typecheckPrograms.test.mjs` kam mit Paket 1 dazu). Statt einer
  Liste, die wieder veraltet, der Befehl, der sie nennt. »TypeScript 7 exports no compiler
  API … for exactly that.« wird:

> Its compiler API — `typescript/sync`, `typescript/async`, `typescript/ast` — is another
> one than the classic API of 6.x, and `typescript` itself exports no more than its
> version. The scripts and specs that drive the classic API (`createProgram()`,
> `createSourceFile()`) import it from `@typescript/typescript6`, the package Microsoft
> publishes for exactly that; `git grep -l typescript6 -- 'scripts/*.mjs'` lists them.

  Der Rest des Absatzes (»The code block check therefore …« bis »… runs on TypeScript 7.«)
  bleibt. Danach, als eigener Absatz:

> `nx` names `typescript ^5.9.0 || ^6.0.0` as an optional peer, but drives the API of 7.1
> where it finds one. `peerDependencyRules.allowedVersions` in `pnpm-workspace.yaml` lets
> it take `^7.1.0`, so `pnpm install` stays quiet about this one and reports every other
> peer conflict. An entry there carries a comment that says why it holds and when it can
> go, as an override does.

- `AGENTS.md`, Zeilen 277–279, »TypeScript 7 exports no compiler API under `typescript`, so
  a script that needs one imports the classic API from `@typescript/typescript6`, never
  from `typescript`.« wird: »Its compiler API (`typescript/sync`, `typescript/ast`) is not
  the classic one, so a script that needs `createProgram()` and its kin imports the
  classic API from `@typescript/typescript6`, never from `typescript`.«

### 4. Liste der Specs vollständig

Alle 64 `*.test.mjs` gegen §6 gehalten: es fehlen zwei Specs, die das Repo selbst prüfen.
Die übrigen nicht genannten testen einen Helfer oder starten ein Skript, beides deckt der
Text um die Liste ab.

`docs/architecture.md` §6, nach dem Punkt zu `guideLinks.test.mjs`/`guideTables.test.mjs`:

> - `scripts/docs/wholePage.test.mjs` holds the whole page of an open world in
>   `packages/twopoint5d/docs/open-world.md` to its copy in the recipes of the skill
>   `using-twopoint5d`: the skill is installed as a folder of its own, so the page stands
>   in both.

nach dem Punkt zu `siteBase.test.mjs`:

> - `scripts/lookbook/assetCredits.test.mjs` holds the credits of the site
>   (`apps/lookbook/src/data/credits.json`) to the files the site ships, each covered by
>   exactly one entry, to the art each demo loads and to the licenses in the manifests of
>   the packages the app depends on.

`AGENTS.md`, Punkt `pnpm test:scripts`: nach »one that holds the links and tables of the
guides,« einfügen: »one that holds the whole page of an open world in its guide to the copy
in the skill,«. Die Credits stehen dort schon (Zeile 113).

### 5. Drei Stilstellen aus dem Review von Paket 1

- `docs/architecture.md` §3, Zeilen 244–245: »against the thresholds in
  `apps/lookbook/vitest.config.ts`, set by the same rule.« wird »against the thresholds in
  `apps/lookbook/vitest.config.ts`, which sit two points under the measured percentage,
  rounded down, as well.«
- `docs/architecture.md` §5, Zeilen 606–607: so umbrechen, dass `pnpm audit` auf einer
  Zeile steht. Nur diese Stelle: sieben weitere Code-Spans in beiden Dokus laufen über
  einen Umbruch, Markdown rendert ihn als Leerzeichen, daran ist nichts falsch.
- `packages/twopoint5d-testing/web-test-runner.config.js`, Zeilen 81–86, gleicher
  Wortlaut, neu umbrochen:

```js
    // `undefined` takes the launcher's own: all pages as contexts of one browser.
    //
    // For the pool of Firefox: the launcher never closes the context of a page of the debug mode,
    // so the pool would not take the visible browser back and would give the next such page an
    // invisible one: a debug page opens in the visible browser itself. `debugBrowser` is private
    // in the types of the launcher, hence the brackets.
```

Kein CHANGELOG-Eintrag: kein Nutzer der Library sieht etwas davon.

- Verify: `pnpm install --frozen-lockfile && ! pnpm install --resolution-only 2>&1 | grep "unmet peer" && pnpm audit && pnpm lint && pnpm build && pnpm typecheck && pnpm lintPkg && pnpm test:scripts && pnpm nx run lookbook:coverage`
  Dazu der Befehl mit `GIT_INDEX_FILE` aus Schritt 1, grün. Kein `pnpm test:browser`: am
  Browser-Harness ändert sich ein Kommentar, `typecheck` und
  `firefoxDebugPages.test.mjs` laden die Datei, und `pnpm run ci` läuft im Abschluss.
- Commit: `build: hold the gate on a commit that carries a remediation plan, and let nx take TypeScript 7.1`
  Body in Stichpunkten: `remediation-plan.md` und `docs/remediation/*.md` als Inputs des
  Typechecks der Doku-Blöcke; `peerDependencyRules` für `nx>typescript` samt Grund; die
  Doku nennt die API von TypeScript 7.1, die eine Major-Regel von Dependabot und jeden
  Spec, der das Repo prüft.
- Verlauf:
  - 2026-12-30 Zug 0: Detailplan steht · Input-Glob unverändert
    (`packages/twopoint5d-testing/project.json:51`), rot nachgestellt · Peer-Konflikt
    unverändert, einziger des Workspace · `assetCredits.test.mjs` fehlt weiter in §6, dazu
    `wholePage.test.mjs` · drei Stilstellen unverändert · Folgen aus Paket 1: keine offen,
    der vierte Spec mit klassischer API (§5) hier eingeplant · »Offene Befunde« leer ·
    Restplan: kein weiteres Paket, nichts umzusortieren
  - 2026-12-30 Zug 1: Implementierer beauftragt, mittlere Stufe (sonnet), effort low
  - 2026-12-30 Zug 2: FERTIG · `AGENTS.md`, `docs/architecture.md`,
    `packages/twopoint5d-testing/project.json`,
    `packages/twopoint5d-testing/web-test-runner.config.js`, `pnpm-workspace.yaml` ·
    `typecheckInputs.test.mjs` über den zweiten Index rot vor, grün nach der Änderung ·
    Arbeitsbaum schmutzig · Verify exit 0, `/tmp/claude-1000/s/965556042965/scratchpad/remediation/paket-2.verify.log`
  - 2026-12-30 Zug 3: alle fünf Schritte erfüllt, keine Befunde · Diff `/tmp/claude-1000/s/965556042965/scratchpad/remediation/paket-2.diff`,
    Report `/tmp/claude-1000/s/965556042965/scratchpad/remediation/paket-2.review-0.json`
  - 2026-12-30 Zug 4: entfällt, 0 Runden
  - 2026-12-30 Zug 5: committet als 8cf0623a, kein Codeeingriff seit dem Verify-Lauf

## Urteil des Reviewers

Finding-IDs hat das Paket keine; geurteilt ist je Schritt.

- Schritt 1, Inputs: behoben, `packages/twopoint5d-testing/project.json:46` und `:52`,
  `docs/architecture.md` §2
- Schritt 2, Peer-Regel: behoben, `pnpm-workspace.yaml:67`, Begründung gegen
  `typescript-backend.js` von nx gehalten
- Schritt 3, TypeScript 7 in der Doku: behoben, `docs/architecture.md` §5, `AGENTS.md:277`
- Schritt 4, Liste der Specs: behoben, `docs/architecture.md` §6, `AGENTS.md:98`
- Schritt 5, Stilstellen: behoben, `docs/architecture.md` §3 und §5,
  `packages/twopoint5d-testing/web-test-runner.config.js:83`
- Kleine Befunde: keine

## Nebenbefunde für die Queue

Beide vom Implementierer gemeldet, vom Runner nachgesehen, vor dem ersten Commit des Laufs
schon falsch. Die Scope-Regel nimmt neue Funde jeder Severity: `→ Scope`. Ihre Ursache ist
eine andere als die dieses Pakets, deshalb hier nicht behoben.

- `docs/architecture.md:573`, `AGENTS.md:262` — `yaml` fehlt unter den Katalog-Werkzeugen
- `docs/architecture.md:76` — `twopoint5d-testing:quick` fehlt unter den Konsumenten

## Nebenbefunde in diesem Paket

Keiner geht in die Queue. Aus der Queue von Paket 1, alle vorbestehend:

- `packages/twopoint5d-testing/project.json:51`, Input-Glob — Schritt 1
- `package.json:53`, Peer-Konflikt von `nx` — Schritt 2
- `docs/architecture.md` §6, `assetCredits.test.mjs` — Schritt 4

In Zug 0 dazugekommen, jeweils mit derselben Ursache wie ein Eintrag oben:

- `docs/architecture.md:590`, Dependabot ignoriere Majors von `typescript` — vorbestehend
  seit 3014463a, DOC, low; Ursache wie Schritt 2, Schritt 3
- `docs/architecture.md:652` und `AGENTS.md:277`, API von TypeScript 7 und die Zahl ihrer
  Nutzer — vorbestehend, der vierte Spec eine Folge von Paket 1, DOC, low; Schritt 3
- `docs/architecture.md` §6 und `AGENTS.md`, `wholePage.test.mjs` — vorbestehend, DOC, low;
  Ursache wie `assetCredits.test.mjs`, Schritt 4
