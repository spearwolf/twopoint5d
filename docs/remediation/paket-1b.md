# Paket 1b — Strictness der Skripte: `noImplicitAny` für `scripts/`

Gehört zu `./remediation-plan.md`. Dort stehen Marke, Hash und der Stand des
Laufs, hier die Einzelheiten dieses Pakets. Bei Widerspruch gilt der Plan.

- Findings: TYPE-005 (low), Teil Skripte · dazu als Nebenbefund gleicher Ursache
  `apps/lookbook/assets-src/tsconfig.json:12` (`noImplicitAny: false` der
  Asset-Generatoren, low)
- Ziel: `scripts/tsconfig.json` prüft mit `noImplicitAny`, und jeder Parameter und
  jede Variable der Skripte und ihrer Specs, für die der Checker keinen Typ ableitet,
  trägt einen JSDoc-Typ; dasselbe gilt für die Asset-Generatoren des Lookbooks unter
  `apps/lookbook/assets-src/`.
- Modell: mittlere Stufe
- Effort: medium
- Dateien:
  - Konfiguration: `scripts/tsconfig.json`, `apps/lookbook/assets-src/tsconfig.json`,
    `scripts/project.json`, `package.json` (root), `pnpm-lock.yaml`
  - Doku: `docs/architecture.md:157`, `AGENTS.md:100`
  - Skripte (Fehler unter `tsc -p scripts/tsconfig.json --noImplicitAny`, gemessen
    2026-12-10, 283 in 36 Dateien):
    `publishNpmPkg/releaseFiles.test.mjs` 66 ·
    `ci/nxCacheServer/createCacheServer.test.mjs` 43 ·
    `ci/runExclusive/runExclusive.test.mjs` 33 ·
    `ci/nxCacheServer/createCacheServer.mjs` 21 ·
    `checkDocSnippets/trackedMarkdownFiles.test.mjs` 11 ·
    `makePackageJson/resolveDependencies.test.mjs` 9 ·
    `makePackageJson/resolveDependencies.mjs` 9 ·
    `checkNameableTypes/findUnnameableTypes.mjs` 9 ·
    `lookbook/webpSize.test.mjs` 8 · `ci/runExclusive.mjs` 8 ·
    `ci/auditInstalledDependencies/auditInstalledDependencies.test.mjs` 7 ·
    `catalog/markdown.mjs` 6 · `publishNpmPkg.mjs` 5 ·
    `makePackageJson/removeDistPathPrefix.mjs` 5 ·
    `publishNpmPkg/releaseFiles.mjs` 4 ·
    `publishNpmPkg/findUnpublishableSpecifiers.mjs` 4 ·
    `ci/auditInstalledDependencies/selectAdvisories.test.mjs` 4 ·
    `lookbook/demoPreviewConfig.test.mjs` 3 ·
    `ci/auditInstalledDependencies/selectAdvisories.mjs` 3 ·
    `checkPeerDependenciesOnly/findUndeclaredImports.mjs` 3 ·
    `checkPeerDependenciesOnly/checkPeerDependenciesOnly.test.mjs` 3 ·
    `makePackageJson.mjs` 2 · `makePackageJson/makePackageJson.test.mjs` 2 ·
    `lookbook/demoMetadata.test.mjs` 2 ·
    `checkNameableTypes/checkNameableTypes.test.mjs` 2 ·
    je 1: `publishNpmPkg/publishedVersions.mjs`, `publishNpmPkg/parseArguments.mjs`,
    `publishNpmPkg/checkManifest.mjs`, `docs/guideTables.mjs`,
    `ci/nxCacheServer/nxCacheServer.test.mjs`,
    `checkPeerDependenciesOnly/findRuntimeDependencies.mjs`, `checkDocSnippets.mjs`,
    `checkDocSnippets/extractSnippets.test.mjs`,
    `checkDocSnippets/compileSnippets.test.mjs`, `catalog/checkCatalog.mjs`,
    `agentPackage/skill.test.mjs` (alle Pfade relativ zu `scripts/`)
  - Asset-Generatoren (Fehler unter `tsc -p apps/lookbook/assets-src/tsconfig.json
    --noImplicitAny`, 24 in 5 Dateien): `stage-masks/frozen/sprites.mjs` 8 ·
    `stage-masks/matte-ink/house.mjs` 7 · `stage-art-aseprite/paint.mjs` 6 ·
    `stage-masks/found-footage/ground.mjs` 2 · `stage-art-depth/generate.mjs` 1 (relativ
    zu `apps/lookbook/assets-src/`)
- Vorgehen:
  1. **Typpaket für `semver`.** `semver` (root-devDependency `^7.8.6`, importiert in
     `scripts/makePackageJson/resolveDependencies.mjs:3` und
     `scripts/catalog/checkCatalog.mjs:5`) bringt keine Typen mit; unter `noImplicitAny`
     ist sein Import TS7016. Im Repo-Root `pnpm add -Dw @types/semver` (Caret-Range wie
     die übrigen Root-Einträge; `minimumReleaseAge` in `pnpm-workspace.yaml` wählt eine
     Version, die älter als ein Tag ist). Dann in `scripts/project.json`, Target
     `typecheck`, `"@types/semver"` in die Liste `externalDependencies` hinter
     `"@types/node"` setzen, damit der Nx-Cache nach einem Bump der Typen keinen alten
     Typecheck abspielt. `.github/dependabot.yml` bleibt unverändert: die Gruppe
     `toolchain` (`patterns: ['*']`) nimmt das Paket mit.
  2. **`scripts/tsconfig.json`.** Die Zeile `"noImplicitAny": false,` (Z. 14) entfällt;
     das Root-`tsconfig.json` (`strict`, `noImplicitAny: true`) gilt dann. Der Kommentar
     Z. 2–6 wird zu genau diesem Text:
     ```
       // Type-checks the Node scripts as what they are: JavaScript that Node runs without a
       // build step. Checked are their JSDoc types and their use of the Node API and of the
       // packages they import, under the strict root config: a parameter or variable whose
       // type the checker cannot infer carries a JSDoc type.
     ```
  3. **`apps/lookbook/assets-src/tsconfig.json`.** Die Zeile `"noImplicitAny": false,`
     (Z. 12) entfällt. Der Kopfkommentar (Z. 2–4, »like the scripts under scripts/ (see
     scripts/tsconfig.json)«) stimmt danach wieder und bleibt; `noUncheckedIndexedAccess:
     false` bleibt samt seiner Begründung.
  4. **`scripts/ci/runExclusive.mjs` Z. 25–41.** Zwei Änderungen, sonst nichts:
     - `let values;` bekommt `/** @type {{lock?: string}} */`, `let positionals;` bekommt
       `/** @type {string[]} */` (je in der Zeile darüber).
     - Die Prüfung des Lock-Pfads wandert vor die Deklaration von `lockPath`, damit die
       Funktionsdeklarationen `readOwner()`, `acquire()` und `release()` — gehoben, also
       ohne die Verengung der Top-Level-Prüfung — einen `string` sehen:
       ```js
       const [command, ...args] = positionals;
       if (!values.lock || command === undefined) {
         console.error(USAGE);
         process.exit(1);
       }
       const lockPath = values.lock;
       ```
     Verhalten unverändert; geprüft 2026-12-10 an einer Kopie im Scratchpad: 0 Fehler unter
     `--noImplicitAny`. Abgedeckt durch `runExclusive.test.mjs:188` (Usage ohne `--lock`
     oder ohne Kommando).
  5. **`scripts/publishNpmPkg/parseArguments.mjs` Z. 38–44.** `positionals` ist unter
     `noImplicitAny` ein `string[]`, `positionals[0]` unter `noUncheckedIndexedAccess`
     `string | undefined` (TS2322 in Z. 44). Ersetzen durch:
     ```js
       const [packageDir, ...rest] = positionals;
       if (packageDir === undefined) {
         throw new Error('missing <package-dir>');
       }
       if (rest.length > 0) {
         throw new Error(`expected one <package-dir>, got ${positionals.length}: ${positionals.join(' ')}`);
       }
       return {packageDir, dryRun};
     ```
     Meldungen und Verhalten unverändert (ein Positional ist nie `undefined`); geprüft wie
     Schritt 4. Abgedeckt durch `parseArguments.test.mjs:19` und `:34`.
  6. **Alle übrigen Fehler: nur JSDoc, kein Statement ändert sich.**
     - `@param`, `@returns`, `@type`, `@typedef` im Stil, den die Skripte schon haben
       (`/** @param {number} pid */`, `/** @type {NodeJS.ErrnoException} */ (error)`).
       Teilen sich mehrere Funktionen einer Datei eine Form, steht ein `@typedef` einmal
       oben in der Datei; kein gemeinsames Typmodul über Dateigrenzen.
     - Destrukturierte Parameter bekommen ein `@param` mit dem Objekttyp, etwa
       `createCacheServer`: `@param {{dir: string, token: string, maxEntryBytes?: number}} options`.
     - Fixture-Variablen der Specs, die ein `before`/`beforeEach` setzt und die Tests
       lesen (`let dir;`, `let server;`, `const dirs = [];`), tragen ihren Typ an der
       Deklaration, ohne `| undefined`: `/** @type {string} */ let dir;`,
       `/** @type {import('node:http').Server} */ let server;`,
       `/** @type {string[]} */ const dirs = [];` — kein Cast an den Verwendungen.
     - Wachsende Arrays (`const next = [];` in `findUnnameableTypes.mjs:93`) bekommen
       ihren Elementtyp per `/** @type {…[]} */`.
     - Rekursive Funktionen ohne ableitbaren Rückgabetyp (`removeDistPrefixFromTargets` in
       `removeDistPathPrefix.mjs:43`): `@param {unknown} target` und `@returns {unknown}`.
     - Geparstes JSON, das eine Funktion zur Laufzeit selbst prüft, ist `unknown` bzw. ein
       Objekttyp mit benannten optionalen `unknown`-Feldern und Index-Signatur. Benannte
       Felder braucht es, weil `noPropertyAccessFromIndexSignature` (Root-Config) ein
       `.publishConfig` auf einem bloßen `Record` ablehnt. Geprüft 2026-12-10, alle ohne
       Codeänderung grün:
       - `checkManifest(pkgJson)`: `@param {{publishConfig?: unknown, [field: string]: unknown}} pkgJson`
       - `removeDistPathPrefix(manifest)`: `@param {{browser?: unknown, [field: string]: unknown}} manifest`, `removeDistPrefix`: `@param {string} filePath`
       - `findUnpublishableSpecifiers(packageJson)`: `@param {Record<string, unknown>} packageJson`
       - `describeUnpublishable`: `@param {{section: string, name: string, specifier: unknown}} entry`
       - `publishNpmPkg.mjs:29`: `/** @type {{name: string, version: string, publishConfig?: {registry?: string}}} */ let pkgJson;` — das ist, was `checkManifest()` garantiert und `registryEnvironment()` (`registryEnvironment.mjs:6`) erwartet
     - Typen von Bibliotheken nimmt man aus deren Deklarationen: `node:http`
       (`IncomingMessage`, `ServerResponse`), `node:test`, `@typescript/typescript6`
       (`import('@typescript/typescript6').Node`, `.Symbol`, `.Declaration` in
       `findUnnameableTypes.mjs`), `playwright`.
     - In `scripts/publishNpmPkg.mjs` und `scripts/publishNpmPkg/` nennen JSDoc-`import()`-
       Typen nur `node:`-Module und Dateien dieser Gruppe: der Publish-Job installiert
       nichts, und `builtinImportsOnly.test.mjs` hält diese Dateien bei Nodes Built-ins.
     - Verboten: `any`, `*`, `Object`, `Function` als Typ; `@ts-ignore`,
       `@ts-expect-error`, `@ts-nocheck`; ein Cast an einer Verwendung, wo ein Typ an der
       Deklaration genügt. Lässt sich eine Stelle nur so oder nur mit einer Codeänderung
       typisieren, kommt sie mit Datei, Zeile und Grund unter »Abweichungen« in den Report.
     - Umfang ist, was `--noImplicitAny` meldet, samt dem, was erst nach Schritt 1 sichtbar
       wird (die `semver`-Aufrufe in `checkCatalog.mjs:143–147` und
       `resolveDependencies.mjs` werden dann gegen echte Typen geprüft). Keine Jagd auf
       explizite `any` (etwa das Ergebnis von `JSON.parse`), keine weiteren Flags.
  7. **Doku.**
     - `docs/architecture.md:157`: »(`checkJs`, `noImplicitAny` off, `strictNullChecks`
       on)« wird zu »(`checkJs` under the strict root config, `noImplicitAny` and
       `strictNullChecks` included)«.
     - `AGENTS.md:100`: »the scripts under `scripts/` as JavaScript (`checkJs`)« wird zu
       »the scripts under `scripts/` as JavaScript (`checkJs` under the strict root config:
       a parameter or variable whose type the checker cannot infer carries a JSDoc
       type)«. Zeilenumbruch bei rund 90 Zeichen wie der umgebende Absatz.
     - Unberührt bleiben `docs/architecture.md:83` und `:613`, `AGENTS.md:291` und die
       tsconfigs unter `packages/twopoint5d-testing/` — das sind die Browser-Tests der
       Pakete 1d und 1e.
     - Kein CHANGELOG-Eintrag: die veröffentlichte Library ändert sich nicht (Paket 1
       hielt es für seine Harness-Änderung ebenso).
- Verify: `pnpm run ci`
- Schnellprüfung während der Arbeit (ersetzt das Verify nicht):
  `pnpm exec tsc -p scripts/tsconfig.json && pnpm --filter lookbook run assets:check && pnpm test:scripts && pnpm lint`
- Commit: `chore: check the Node scripts and the lookbook's asset generators with noImplicitAny`
- Schnittstellen für den Plan nach dem Commit: devDependency `@types/semver` neu im Root;
  `scripts/` und `apps/lookbook/assets-src/` prüfen mit `noImplicitAny` — neue Skripte
  (Paket 1c, 2) typisieren ihre Parameter per JSDoc
- Verlauf:
  - 2026-12-10 Zug 0: Detailplan steht · TYPE-005 (Teil Skripte) unverändert:
    `scripts/tsconfig.json:14` `"noImplicitAny": false`, 283 Fehler in 36 Dateien wie im
    Plan · Nebenbefund `apps/lookbook/assets-src/tsconfig.json:12` gleicher Ursache ins
    Paket genommen (24 Fehler, 5 Dateien) · `@types/semver` neu (TS7016) · Umbau
    `runExclusive.mjs:25–41` und `parseArguments.mjs:38–44` an Kopien im Scratchpad
    geprüft · Offene Befunde: beide Einträge aus Paket 1 ohne gemeinsame Ursache, liegen
    gelassen · Folgen aus Paket 1: keine · Restplan unverändert
  - 2026-12-10 Zug 1: Implementierer beauftragt (sonnet, effort medium), Report nach `paket-1b.impl-0.json`
  - 2026-12-10 Zug 2: Report FERTIG · 46 Dateien geändert (5 Konfig, 2 Doku, 5 Asset-Generatoren, 34 Skripte) · 7 JSDoc-Casts als Abweichung gemeldet, Kommentar `catalog/markdown.mjs:19` geändert · Arbeitsbaum schmutzig · `pnpm run ci` exit=0 (`paket-1b.verify.log`)
  - 2026-12-10 Zug 3: Reviewer (sonnet, medium) · TYPE-005 Teil Skripte behoben, Nebenbefund assets-src behoben · 0 kritisch, 0 wichtig, 1 klein · Diff `paket-1b.diff`, Report `paket-1b.review-0.json`
  - 2026-12-10 Zug 4: keine Runde nötig
  - 2026-12-10 Zug 5: Commit 2c6ad67a (46 Dateien), Verify aus Zug 2 (`paket-1b.verify.log`, exit=0, keine Änderung seither) · Nebenbefunde 2 in »Offene Befunde«

## Abgleich und Entscheidungen aus Zug 0

- **TYPE-005, Teil Skripte — unverändert.** `scripts/tsconfig.json:14` setzt
  `"noImplicitAny": false`, der Kommentar Z. 2–6 begründet es. Gemessen 2026-12-10 mit
  `pnpm exec tsc -p scripts/tsconfig.json --noImplicitAny`: 283 Fehler (139 TS7005, 96
  TS7006, 19 TS7034, 12 TS7031, 6 TS7019, 2 TS7016, 1 TS7023, 1 TS7024, dazu 7
  Folgefehler TS2345/TS2769/TS2322 in `runExclusive.mjs` und `parseArguments.mjs`). Die
  139 TS7005 hängen fast alle an den 19 TS7034-Deklarationen.
- **Nebenbefund gleicher Ursache, ins Paket genommen:**
  `apps/lookbook/assets-src/tsconfig.json:12` schaltet `noImplicitAny` für die
  Asset-Generatoren ab, ohne eigene Begründung — der Kommentar verweist auf
  `scripts/tsconfig.json`, dessen Begründung dieses Paket streicht. Es ist dieselbe
  Ausnahme für denselben Dateityp (JavaScript, das Node ohne Build-Schritt ausführt);
  ohne sie stünde der Verweis nach dem Paket gegen das Vorbild. 24 Fehler in 5 Dateien,
  alle TS7005/7006/7034/7053, reine JSDoc-Arbeit. Weitere Bäume mit dieser Ausnahme gibt es
  nicht (`git grep noImplicitAny`); die unter `packages/twopoint5d-testing/` gehören 1d/1e.
  Die Generatoren erzeugen danach dieselben Assets (nur Kommentare ändern sich), also
  kein `pnpm lookbook:assets`.
- **`@types/semver` statt eigener Deklaration.** TS7016 lässt sich in einer `.mjs` nicht
  per JSDoc beheben. Eine handgeschriebene `semver.d.ts` müsste `include` und die
  Nx-Inputs erweitern und liefe bei jedem `semver`-Bump unbemerkt auseinander; das
  Typpaket pflegt DefinitelyTyped, Dependabot hebt es mit der Gruppe `toolchain`, und
  AGENTS.md (»Each package declares what it uses … type packages included«) sieht genau
  diesen Eintrag vor.
- **`unknown` statt `any` für geparstes JSON** — sonst gewänne das Flag nichts. Dass es
  ohne Codeänderung trägt, ist an `checkManifest.mjs`, `findUnpublishableSpecifiers.mjs`,
  `removeDistPathPrefix.mjs` und dem Aufrufer in `publishNpmPkg.mjs` im Scratchpad
  geprüft (Root-Config, `--noImplicitAny`, exit 0).
- **AGENTS.md bekommt einen Halbsatz**, obwohl es die Ausnahme nie nannte: Paket 1c und 2
  schreiben neue Skripte, und ihr Implementierer liest AGENTS.md vor dem ersten Edit —
  wie `AGENTS.md:291` es für die Browser-Test-Helfer schon tut.
- **Offene Befunde:** `resource-lifecycle.md:560` und `FeatureSprites.spec.ts:729/738`
  (beide aus Paket 1) betreffen Spy-Texte der Library-Specs, nicht die Typprüfung der
  Skripte — liegen gelassen.
- **Restplan:** keine Änderung. 1b steht weiter vor 1c (dessen neue Skripte entstehen unter
  `noImplicitAny`) und vor Paket 2, dessen Zug 0 `runExclusive.mjs` nach Schritt 4 neu
  abgleicht; 1d/1e berührt dieses Paket nicht.

## Urteil des Reviewers

- **TYPE-005, Teil Skripte — behoben.** `scripts/tsconfig.json` ohne `noImplicitAny: false`,
  Kommentar Z. 2–5 wie vorgegeben; `tsc -p scripts/tsconfig.json` exit 0; `@types/semver` in
  `package.json`, `pnpm-lock.yaml`, `scripts/project.json`; Doku `docs/architecture.md:156–157`,
  `AGENTS.md:100–101`.
- **Nebenbefund `apps/lookbook/assets-src/tsconfig.json:12` — behoben.** Zeile entfernt,
  `noUncheckedIndexedAccess: false` samt Begründung bleibt; `tsc -p apps/lookbook/assets-src/tsconfig.json` exit 0.
- Kleine Befunde:
  - `scripts/ci/auditInstalledDependencies/selectAdvisories.mjs:56–60`: `advisory` bleibt implizit
    `any` aus `Object.values()`; ein `@typedef` an der Schleife spräche die Annotationen an `finding`
    und `candidate` samt Cast ein und prüfte `advisory.*` mit.
- Vom Implementierer gemeldete JSDoc-Casts an Verwendungen (Reviewer ohne Beanstandung):
  `catalog/markdown.mjs:86` (`span[1]`), `checkNameableTypes/findUnnameableTypes.mjs:109`
  (`decls[0]`), `checkPeerDependenciesOnly/findUndeclaredImports.mjs:13` (`segments[0]`),
  `ci/auditInstalledDependencies/selectAdvisories.mjs:56` (`split('>')[0]`),
  `ci/nxCacheServer/createCacheServer.mjs:51` (`req.url`), `:163` (`err` in `clientWentAway`),
  `publishNpmPkg/checkManifest.test.mjs:21` (`[{}, null, []]`) — je unter
  `noUncheckedIndexedAccess` oder wegen optionaler Node-Typen; dazu Kommentartext
  `catalog/markdown.mjs:19`, dessen drei Backticks die `@param`-Tags darunter verschluckten.
- Nebenbefunde (beide vorbestehend, low, → Scope nach der Scope-Regel »alles«): Kommentar
  `matte-ink/house.mjs:379` nennt den Mond, `glow()` rechnet nur das Fenster;
  `AGENTS.md:98–102`/`docs/architecture.md:153–158` nennen die Asset-Generatoren nicht unter
  `typecheck`, obwohl `assets:check` sie prüft — keiner hat dieselbe Ursache wie ein offenes Paket.

## Findings im Volltext

**TYPE-005 · low · packages/twopoint5d-testing/tsconfig.json:14** (weitere Fundstellen:
`packages/twopoint5d-testing/tsconfig.json:15`, `scripts/tsconfig.json:14`) — Strictness
der Browser-Tests und Skripte schrittweise anheben
Die Browser-Tests laufen mit noImplicitAny und strictNullChecks aus, die Skripte mit
noImplicitAny aus. Das ist begründet und dokumentiert (docs/architecture.md §6),
test/helpers wird zusätzlich mit noImplicitAny geprüft. Fehler wie ein undefined an einer
Fixture-Grenze bleiben in den Tests aber unentdeckt, obwohl sie die Library gegen echte
Renderer prüfen.
Beleg: `"noImplicitAny": false, "strictNullChecks": false`
Empfehlung: Verzeichnisweise mit strictNullChecks für neue Testdateien beginnen (z. B.
zweite tsconfig für Neuzugänge) statt alles auf einmal.
Dieses Paket deckt den Teil `scripts/tsconfig.json:14`; die Browser-Tests folgen in 1d und
1e. Für die Skripte weicht es von der Empfehlung ab: kein schrittweiser Übergang über eine
zweite tsconfig, sondern das Flag auf einmal — 283 Fehler, fast alle eine JSDoc-Zeile, und
eine Zwischen-tsconfig für 36 Dateien hielte die Ausnahme nur länger am Leben.
