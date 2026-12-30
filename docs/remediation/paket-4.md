# Paket 4 — Nachrunde: Inputs aus dem Build der Library

Gehört zu `./remediation-plan.md`. Dort stehen Marke, Hash und der Stand des
Laufs, hier die Einzelheiten dieses Pakets. Bei Widerspruch gilt der Plan.

- Findings: keine aus der `audit.json`; zwei Nebenbefunde aus Paket 3, dazu drei Stellen
  derselben Ursache aus Zug 0 (unten, »Findings im Volltext«)
- Ziel: Die Tests und Typprüfungen starten neu, wenn sich ändert, was sie aus dem Build der
  Library lesen, und nur dann; der Spec über die Inputs der Site verspricht genau das, was
  er prüft.
- Modell: mittlere Stufe
- Effort: low
- Dateien:
  - `nx.json`
  - `packages/twopoint5d-testing/project.json`
  - `apps/lookbook/project.json`
  - `apps/lookbook/vitest.config.ts`
  - `scripts/nxInputs/targetInputs.mjs`
  - `scripts/nxInputs/builtLibraryInputs.test.mjs` (neu)
  - `scripts/nxInputs/lookbookSiteInputs.test.mjs`
  - `docs/architecture.md` (§2, §6)
  - `AGENTS.md` (der Eintrag zu `pnpm test:scripts`)

## Vorgehen

Vor dem ersten Edit `AGENTS.md` lesen. Code und Texte unten sind fertig und in einem
Wegwerf-Klon auf d0662069 geprüft (Biome, `tsc -p scripts/tsconfig.json`, die Specs unter
`scripts/nxInputs/`): einsetzen, nichts dazuschreiben, die Absätze daneben nicht umbauen.
Zeilennummern gelten für d0662069. Englisch, ohne Finding-IDs, ohne Rückblick auf den
Vorzustand. Die Reihenfolge ist wichtig: erst der Spec (rot), dann der Fix (grün).

### 1. `scripts/nxInputs/targetInputs.mjs`

Der Helfer gibt bisher nur `files` heraus; der neue Spec braucht auch `depOutputs`. Alles ab
dem Doc-Kommentar (Zeile 14) bis zum Dateiende wird:

```js
/**
 * What `nx show target inputs` lists for a target: in `files` those of the workspace, in `depOutputs`
 * those other targets have built, a key that is missing as long as there is none. Nx ends its process
 * without waiting for a pipe to drain, and such a list can be longer than a pipe holds: it goes
 * through a file.
 * @param {string} target
 * @returns {{files: string[], depOutputs?: string[]}}
 */
export const resolvedInputs = (target) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nx-inputs-'));
  const file = path.join(dir, 'inputs.json');
  const out = fs.openSync(file, 'w');
  try {
    execFileSync(process.execPath, [nxBin, 'show', 'target', 'inputs', target, '--json'], {
      cwd: repoRoot,
      stdio: ['ignore', out, 'inherit'],
      // a spec starts no background daemon
      env: {...process.env, NX_DAEMON: 'false'},
    });
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } finally {
    fs.closeSync(out);
    fs.rmSync(dir, {recursive: true, force: true});
  }
};

/** @param {string} target @returns {string[]} the files of the workspace among the inputs of a target */
export const targetInputs = (target) => resolvedInputs(target).files;
```

`targetInputs(target)` behält Namen, Signatur und Ergebnis; die übrigen Specs bleiben, wie sie
sind.

### 2. `scripts/nxInputs/builtLibraryInputs.test.mjs` (neu)

```js
// The tests and type checks that run against the built library read no more of it than its compiled
// code, the manifest beside that code and the manifest of `packages/twopoint5d/`, whose `exports` lead
// a workspace package to that code. The rest of its dist/ is the agent package, which only the build
// of the site reads. This spec holds the inputs of these targets to exactly that: a file missing from
// them replays an old verdict from the Nx cache, one too many starts the browser suite for a changed
// guide.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {it} from 'node:test';
import {resolvedInputs} from './targetInputs.mjs';

const LIBRARY = 'packages/twopoint5d';
const DIST = `${LIBRARY}/dist`;
const distDir = path.resolve(import.meta.dirname, '../..', DIST);

// Nx lists the outputs of a build only once they are there
assert.ok(fs.existsSync(distDir), `${DIST}/ is missing, build the library before this spec (pnpm build:twopoint5d)`);

const built = fs
  .readdirSync(distDir, {recursive: true, withFileTypes: true})
  .filter((entry) => entry.isFile())
  .map((entry) => `${DIST}/${path.relative(distDir, path.join(entry.parentPath, entry.name)).split(path.sep).join('/')}`)
  .sort();
const code = built.filter((file) => file === `${DIST}/package.json` || file.startsWith(`${DIST}/lib/`));

for (const target of [
  'twopoint5d-testing:test',
  'twopoint5d-testing:quick',
  'twopoint5d-testing:typecheck',
  'lookbook:test',
  'lookbook:coverage',
  'lookbook:typecheck',
]) {
  it(`the code and the manifests of the library, and nothing else of its dist/, are inputs of ${target}`, () => {
    assert.ok(code.length > 1 && code.length < built.length, 'dist/ holds no code or no agent package, so the spec is broken');
    const {files, depOutputs = []} = resolvedInputs(target);
    const inputs = new Set([...files, ...depOutputs]);
    assert.deepEqual(
      [`${LIBRARY}/package.json`, ...code].filter((file) => !inputs.has(file)),
      [],
      `${target} runs against these files but they are no input of it, so a change to them replays an old verdict from the Nx cache; widen the named input builtLibrary in nx.json`,
    );
    assert.deepEqual(
      depOutputs.filter((file) => !code.includes(file)),
      [],
      `${target} reads none of these files, so a change to them runs it for nothing; take the library through the named input builtLibrary in nx.json`,
    );
  });
}

// The URL contract of the site reads the Markdown files of the agent package.
it('the whole dist/ of the library is an input of lookbook:build', () => {
  const inputs = new Set(resolvedInputs('lookbook:build').depOutputs);
  assert.deepEqual(
    built.filter((file) => !inputs.has(file)),
    [],
  );
});
```

Jetzt laufen lassen, vor Schritt 3 (die Library muss gebaut sein: `pnpm build:twopoint5d`):
`node --test scripts/nxInputs/builtLibraryInputs.test.mjs` → erwartet 6 rot, 1 grün
(`lookbook:build` nimmt schon das ganze `dist/`). Die Ausgabe gehört in den Report.

### 3. `nx.json`

In `namedInputs` direkt nach `sharedTsconfigs`:

```json
    "builtLibrary": [
      "{workspaceRoot}/packages/twopoint5d/package.json",
      {"dependentTasksOutputFiles": "**/dist/package.json", "transitive": true},
      {"dependentTasksOutputFiles": "**/dist/lib/**/*", "transitive": true}
    ],
```

Ein benannter Input statt drei Zeilen an sechs Stellen: so gibt es eine Stelle, an der steht,
was ein Konsument von der Library liest. `lib/**/*` und nicht `lib/**/*.js`, obwohl die Tests
die `.d.ts` nicht lesen: legt der Build einmal eine andere Datei neben den Code (ein
importiertes JSON), ist sie sofort Input. Ein zu enger Glob spielt ein altes Grün zurück.

### 4. `packages/twopoint5d-testing/project.json` und `apps/lookbook/project.json`

`{"dependentTasksOutputFiles": "**/*", "transitive": true}` wird `"builtLibrary"` in

- `packages/twopoint5d-testing/project.json`: `test` (:16), `quick` (:31), `typecheck` (:60)
- `apps/lookbook/project.json`: `typecheck` (:38), `test` (:75), `coverage` (:97)

`lookbook:build` (:55) behält den Eintrag `"**/*"`: der URL-Vertrag liest
`dist/CAPABILITIES.md`, das Skill und jede Markdown-Datei in `dist/`
(`apps/lookbook/src/site/urlContractIntegration.ts:21`, `:33`–`:40`). Der eigene Eintrag
`packages/twopoint5d/package.json` in `lookbook:typecheck` und `:build` bleibt ebenfalls:
`src/pages/llms.txt.ts` importiert die Datei, das ist ein eigener Grund.

Danach derselbe Spec-Lauf wie in Schritt 2 → 7 grün.

### 5. `apps/lookbook/vitest.config.ts`

In `test`, direkt nach `environment: 'node',` (:19):

```ts
    // the cache would keep the file `@spearwolf/twopoint5d` resolved to: a changed `exports` in the
    // manifest of the library leaves the text of a spec as it is, and with it the cached module
    fsModuleCache: false,
```

Vitest 5.1 schaltet diesen Cache von sich aus ein (`resolved.fsModuleCache ??= true`,
Ablage `node_modules/.vitest-cache`). Ohne diese Zeile startet Nx die Specs nach Schritt 3
zwar neu, Vitest nimmt aber die alte Auflösung. Kosten, einmal gemessen: `vitest --run`
5,5 s statt 4,6 s, mit Coverage 11,8 s statt 11,0 s.

Kein eigener Spec dafür: er müsste das Manifest der Library verfälschen oder die Zeile der
Konfiguration abschreiben. **Die Gegenprobe nicht im Arbeitsbaum fahren** — ein Lauf mit
verfälschtem Manifest vergiftet dort `node_modules/.vitest-cache`. Der Beleg aus dem Klon
steht unter »Belege«.

### 6. `scripts/nxInputs/lookbookSiteInputs.test.mjs`

Kopfkommentar, Zeilen 6–8, ab »builds the site again.«:

```js
// builds the site again. It holds the same for the files the modules and pages of the app import, and
// fails on an import of a text of the library from its dist/. The specs of the app read the data
// files of its assets from disk, so the inputs of `test` and `coverage` hold those too.
```

Kommentar und Name des Tests, Zeilen 93–96:

```js
// The dist/ of the library is as old as its last build, and the dev server builds it only once, as it
// starts: a text read from there is a second copy that lags behind its source. The manifest is the
// exception, because only its built form has the peer ranges resolved. A file read by its path goes
// unseen here, and one module reads the Markdown files of dist/ that way on purpose: the URL contract
// holds the links of the package as it ships.
it('no module or page of the site imports a text of the library from its dist/', () => {
```

Der Rumpf des Tests bleibt. Der Spec wird nicht auf Dateizugriffe erweitert: der einzige, den
es gibt, ist gewollt.

### 7. `docs/architecture.md` §2

**Zeile 62–63**, nach dem Satz »… as its specs import `@spearwolf/twopoint5d` from `dist/`.«
und vor »The CI workflow does not archive its output.« dieser Satz:

> Its config turns `fsModuleCache` off: Vitest's cache of transformed modules keeps the file
> an import resolved to, so after a change to the `exports` of the library the specs would run
> against the old one.

**Zeilen 78–89**, der ganze Absatz über die Konsumenten, wird zu zwei Absätzen:

> The consumers of the library — `test`, `quick` and `typecheck` of `twopoint5d-testing`,
> `build`, `typecheck`, `test` and `coverage` of `lookbook` — take its build output as input,
> not its sources. They import its code only as `@spearwolf/twopoint5d`, that is from `dist/`,
> so a change to a spec of the library leaves them in the cache, and a changed `dist/lib/`
> does not. `dist/` holds the agent package beside the code (§4), and only `lookbook:build`
> reads that, for the URL contract: it takes the whole of `dist/`
> (`{"dependentTasksOutputFiles": "**/*", "transitive": true}`). The others take the named input
> `builtLibrary`: `dist/lib/`, `dist/package.json` and the `package.json` of
> `packages/twopoint5d/`, whose `exports` lead a workspace package to `dist/lib/`. So a change
> to a guide, a catalog entry or the skill leaves the browser tests in the cache.
> `scripts/nxInputs/builtLibraryInputs.test.mjs` asks Nx for the inputs it resolves and holds
> the targets to exactly these files.
>
> What a consumer reads from the library's directory beside that, its inputs name:
> `twopoint5d-testing:test` and `:quick` the fixtures under `src/**/fixtures/`,
> `lookbook:build` and `lookbook:typecheck` the guides, the catalog, the changelog and the
> `package.json`, `lookbook:build` `README-pkg.md` as well, `lookbook:test` and `:coverage`
> the few files the modules and specs of the site import.

**Zeilen 133–137**, der Absatz »Named inputs worth knowing«: nach »`sharedTsconfigs` (root +
project tsconfig),« einfügen, der Rest bleibt (»the last two« stimmt weiter):

> `builtLibrary` (what a consumer reads of the built library, above),

### 8. `docs/architecture.md` §6

Nach dem Punkt zu `scripts/nxInputs/agentPackageInputs.test.mjs` (:837–839) ein neuer:

> - `scripts/nxInputs/builtLibraryInputs.test.mjs` runs Nx: it holds the inputs of the tests
>   and type checks that run against the built library to its code and its manifests, without
>   the rest of its `dist/`, and those of `lookbook:build` to the whole of it (§2). It is the
>   one spec of this run that needs the library built, and it says so when `dist/` is missing.

### 9. `AGENTS.md`

Im Eintrag zu `pnpm test:scripts`, nach »… one that asks Nx whether the library's build sees
every file the agent package is made of,« (:110–111):

> one that asks Nx whether the tests and type checks that run against the built library see
> its code and manifests and nothing else of its `dist/` — the one that needs
> `pnpm build:twopoint5d` first —,

Alle Texte an die Zeilenbreite der Nachbarn umbrechen (rund 90 Zeichen, ein Code-Span bleibt
möglichst auf einer Zeile). Kein CHANGELOG-Eintrag: ein Nutzer der Library sieht davon nichts.

- Verify: `pnpm lint && pnpm typecheck && pnpm test:scripts && pnpm nx run lookbook:coverage && pnpm nx test lookbook`
  (`pnpm typecheck` baut die Library vorher; die Browser-Suite läuft im Abschluss mit
  `pnpm run ci`, am Test-Runner selbst ändert sich nichts)
- Commit: `build: take only the code and manifests of the built library as input of the tests and type checks that run against it`
  (nach dem Review neu gefasst: deckt auch die Typprüfungen und behauptet nichts über Inputs, die
  die Targets aus den Quellen nehmen)

## Belege

Gemessen am 2026-12-30 in Wegwerf-Klonen auf d0662069, eigener Nx-Cache. Der Arbeitsbaum
wurde nicht angefasst.

**Was jedes Target aus `dist/` öffnet**, per inotify auf jedem Verzeichnis von `dist/`, die
Skripte direkt gestartet, ohne Nx, alle mit Exit 0:

| Target | geöffnet in `dist/` |
| --- | --- |
| `twopoint5d-testing:quick` | 410 `lib/**/*.js`, `package.json` |
| `twopoint5d-testing:test`, alle vier Launcher | 410 `lib/**/*.js`, `package.json` |
| `lookbook:test`, `lookbook:coverage` | 410 `lib/**/*.js` |
| `twopoint5d-testing:typecheck`, `lookbook:typecheck` | 245 `lib/**/*.d.ts`, `package.json` |

Keines öffnet `CAPABILITIES.md`, `catalog/`, `docs/` oder `skills/`. Von 985 Dateien in `dist/`
sind das 140, die Nx bisher umsonst als Input nimmt.

**Welche Targets neu starten**, die Skripte der Konsumenten durch Stubs ersetzt, damit nur die
Input-Logik von Nx zählt (✓ = läuft neu, – = aus dem Cache):

| Änderung | vorher | mit dem Fix |
| --- | --- | --- |
| Guide, Katalogeintrag | alle ✓ | Browser-Suite, `quick`, `lookbook:test`, `:coverage` –, beide `typecheck` ✓ |
| `SKILL.md` | alle ✓ | Browser-Suite, `quick`, `lookbook:typecheck` –, `lookbook:test`, `:coverage`, `twopoint5d-testing:typecheck` ✓ |
| Bild eines Guides | alle ✓ | nur `lookbook:typecheck` ✓ |
| Quelltext, Version im Manifest | alle ✓ | alle ✓ |
| `exports` im Quellmanifest verliert `dist/` | Browser-Suite, `quick`, `lookbook:test`, `:coverage`, `twopoint5d-testing:typecheck` – | alle ✓ |

`lookbook:build` läuft in jeder Zeile neu, vorher wie nachher. Was mit dem Fix noch ✓ zeigt,
nennt die Datei in den eigenen Inputs des Targets.

**Das falsche Grün in der letzten Zeile, Spalte »vorher«, ist echt:** `makePackageJson` nimmt das `dist/` aus
den Pfaden, also entsteht aus `./dist/lib/index.js` und aus `./lib/index.js` dasselbe
`dist/package.json`, und Nx sieht keine Änderung. Dass die Browser-Tests dem Quellmanifest
folgen, zeigt `exports` auf `./dist/lib/events.js`: `web-test-runner.quick.config.js` mit
`--files test/text-bitmap-font.test.js` meldet »does not provide an export named
'FeatureSprites'«, 0 passed.

**Der Cache von Vitest**, `src/landing/scrollerText.spec.ts` im Lookbook, `exports` auf
`./dist/lib/events.js`:

| Zustand | Cache an (Vorgabe) | `fsModuleCache: false` |
| --- | --- | --- |
| Manifest kaputt, Cache warm vom heilen | 10 passed, falsches Grün | 1 failed |
| Manifest wieder heil, Cache warm vom kaputten | 1 failed, falsches Rot, bleibt bis zum Löschen des Caches | 10 passed |

**Specs ohne Build:** `pnpm test:scripts` besteht heute auch ohne `dist/` (525 von 525). Der
neue Spec ist der erste, der es braucht, weil `nx show target inputs` den Schlüssel
`depOutputs` erst nennt, wenn die Dateien da sind. Er bricht dann mit einem Satz ab, der den
Build nennt, statt zu überspringen: ein übersprungener Spec fiele niemandem auf. Im Gate und
in der CI läuft der Build in `ci:checks` davor.

## Entscheidungen aus Zug 0

- Beide `typecheck`-Targets gehen mit, obwohl der Nebenbefund nur vier Targets nennt: derselbe
  Eintrag, dieselbe Ursache, derselbe benannte Input. Damit gilt der einfache Satz, dass nur
  `lookbook:build` das ganze `dist/` nimmt.
- Der in Paket 3 erprobte Fix (`dist/lib/` und `dist/package.json`) wird um das Manifest von
  `packages/twopoint5d/` ergänzt: über dessen `exports` löst ein Workspace-Paket die Library
  auf, nicht über das in `dist/`. Preis: auch eine Änderung an `scripts` oder
  `devDependencies` der Library startet die Konsumenten neu. Das ist selten, und ein zu weiter
  Input ist der harmlosere Fehler.
- Der Cache von Vitest gehört in dieses Paket, nicht in die Queue: ohne die Zeile ist das Ziel
  für `lookbook:test` und `:coverage` nicht erreicht.

## Verlauf

- 2026-12-30 Zug 0: Detailplan steht · beide Nebenbefunde unverändert an der Fundstelle ·
  drei Stellen derselben Ursache dazugekommen · »Folgen:« der Pakete 1 bis 3 leer, »Offene
  Befunde« leer · Arbeitsbaum unverändert, nur ungetrackte Plandateien
- 2026-12-30 Zug 1: Implementierer beauftragt, mittlere Stufe, Effort low
- 2026-12-30 Zug 2: Report FERTIG, neun Dateien wie geplant, neuer Spec vor dem Fix 6 rot/1 grün
  (`p4-impl-0-red.log`) · Arbeitsbaum schmutzig · eigener Verify exit=0, 532 von 532
  Script-Specs, Log `paket-4.verify.log` · gemeldete Folge: `docs/architecture.md` §2, »Its inputs
  are that build output« beim Typecheck des Testpakets ist ungenau geworden
- 2026-12-30 Zug 3: alle fünf Findings behoben, nichts kritisch oder wichtig, vier klein · Diff
  `paket-4.diff`, Report `paket-4.review-0.json`
- 2026-12-30 Zug 4, Runde 1: die Doku-Stellen in §2 sind Folgen der eigenen Änderung und gehen
  deshalb samt dem Umbruch in `AGENTS.md` an denselben Implementierer (Resume) · Report FERTIG ·
  Verify exit=0, 532 von 532, Log `paket-4.verify-1.log` · Re-Review `paket-4.review-1.json`:
  alle drei behoben, nichts Neues
- 2026-12-30 Zug 5: committet als 4e35076b, Betreff nach dem Re-Review eindeutiger gefasst, Body nennt
  den Vitest-Schalter

## Urteil des Reviewers

- `packages/twopoint5d-testing/project.json:16`, `:31`, `apps/lookbook/project.json:75`, `:97`,
  ganzes `dist/` als Input: behoben, `builtLibrary` in `nx.json:64`
- `scripts/nxInputs/lookbookSiteInputs.test.mjs:6`, `:96`, Kommentar und Name: behoben
- `packages/twopoint5d-testing/project.json:60`, `apps/lookbook/project.json:38`, beide
  `typecheck`: behoben
- Manifest `packages/twopoint5d/package.json` als Input: behoben, `nx.json:65`
- `apps/lookbook/vitest.config.ts`, Modul-Cache: behoben, `:22`; der Reviewer hat die Gegenprobe
  nicht wiederholt und stützt sich auf »Belege«
- Kleine Befunde: vier, alle erledigt (drei Textstellen in Runde 1, die Commit-Message in Zug 5)

## Findings im Volltext

**Nebenbefund · BUILD, low (geschätzt) · `packages/twopoint5d-testing/project.json:16`, `:31`,
`apps/lookbook/project.json:75`, `:97`** — vier Targets, die Browser-Suite darunter, nehmen das
ganze `dist/` der Library als Input, lesen daraus aber nur Code und Manifest; jede Änderung an
Guide, Katalog oder Skill startet sie deshalb neu.
Empfehlung: den Glob auf das verengen, was die Targets nachweislich lesen. → Schritte 1–4, 7–9

**Nebenbefund · TEST, low (geschätzt) · `scripts/nxInputs/lookbookSiteInputs.test.mjs:6`,
`:96`** — Kopfkommentar und Testname (»the site takes no text of the library from its dist/«)
versprechen, dass die Site keinen Text aus `dist/` liest; geprüft werden nur statische
Importe, und `apps/lookbook/src/site/urlContractIntegration.ts` liest dort per
`readFileSync()`.
Empfehlung: Kommentar und Namen auf das bringen, was der Test prüft. → Schritt 6

**In Zug 0 dazugekommen · BUILD, low (geschätzt) · `packages/twopoint5d-testing/project.json:60`,
`apps/lookbook/project.json:38`** — beide `typecheck`-Targets nehmen ebenfalls das ganze
`dist/`, lesen daraus aber nur die `.d.ts` und das Manifest. → Schritt 4

**In Zug 0 dazugekommen · BUILD, medium (geschätzt) · dieselben Targets** — das Manifest
`packages/twopoint5d/package.json`, über dessen `exports` sie die Library auflösen, ist kein
Input von `twopoint5d-testing:test`, `:quick`, `:typecheck`, `lookbook:test` und `:coverage`.
Ein `exports`, der sein `dist/` verliert, lässt alle fünf grün aus dem Cache. → Schritte 2–4

**In Zug 0 dazugekommen · TEST, low (geschätzt) · `apps/lookbook/vitest.config.ts:19`** — der
Modul-Cache von Vitest 5.1 ist ab Werk an und merkt sich die aufgelöste Datei der Library; nach
einer Änderung an deren `exports` urteilen die Specs lokal über die alte. Die CI trifft es
nicht, ihre Workflows heben kein `node_modules` auf. → Schritt 5
