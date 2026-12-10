# Paket 13 — Nachtrag zu 10d: ein Wächter für die `sideEffects` des Pakets, ein Doc-Kommentar an `animationDataShape`

Gehört zu `./remediation-plan.md`. Dort stehen Marke, Hash und der Stand des
Laufs, hier die Einzelheiten dieses Pakets. Bei Widerspruch gilt der Plan.

- Findings: — (zwei Folgen aus Paket 10d, beide Symptome derselben Ursache: der Schnitt von
  `TextureResource.ts` in Basis, Sammelmodul und drei Shape-Module ist nicht zu Ende gebracht)
- Folge von: Paket 10d
- Ziel: `pnpm run ci` schlägt fehl, wenn ein Modul der Library, das beim Laden eine Anweisung
  ausführt, in den `sideEffects` von `packages/twopoint5d/package.json` fehlt oder ein Eintrag
  dort auf kein solches Modul zeigt — statt dass erst eine gebündelte App beim ersten
  `TextureResource.fromImage()` mit `TypeError` scheitert; `animationDataShape` trägt einen
  Doc-Kommentar statt zwei.
- Modell: mittlere Stufe
- Effort: low
- Dateien:
  - neu `scripts/sideEffects/librarySideEffects.test.mjs`
  - `packages/twopoint5d/package.json` (`sideEffects`, Z. 35–37)
  - `packages/twopoint5d/src/texture/textureResourceBase.ts` (Z. 36–41)
  - `packages/twopoint5d/docs/architecture.md` (§1 neuer Punkt, §2 `texture/` Z. 152)
  - `AGENTS.md` (»Rules you cannot read off the code«, neuer Punkt nach **Imports.**)
  - `docs/architecture.md` (§3 Z. 212, §6 Z. 668–670 und Liste darunter)
- Verify: `pnpm run ci`
- Commit: `chore: hold the library's sideEffects to the modules that run a statement as they load, name the modules of the texture resource shapes there, and give animationDataShape one doc comment`
- Verlauf:
  - 2026-12-10 Zug 0: Detailplan steht · Folge 10d (`package.json:35–37`) unverändert, kein
    Skript und kein Test liest `sideEffects` (grep über `scripts/`, `packages/`) · Folge aus 10e
    (`textureResourceBase.ts:36–41`, zwei JSDoc-Blöcke) unverändert, als Symptom von 10d in dieses
    Paket genommen · Scan der 317 Build-Module: Top-Level-Anweisungen nur in
    `texture/TextureResource.ts:15`, `ImageTextureResource.ts:53`, `TileSetTextureResource.ts:161`,
    `AtlasTextureResource.ts:520`, `:524` · aus »Offene Befunde« nichts mit derselben Ursache ·
    Restplan unverändert
  - 2026-12-10 Zug 1: Implementierer beauftragt (sonnet, effort low), Report nach `paket-13.impl-0.json`
  - 2026-12-10 Zug 2: FERTIG · 5 Dateien geändert + `scripts/sideEffects/librarySideEffects.test.mjs` neu (dazu `AGENTS.md`-Liste der test:scripts) · roter Lauf belegt · Baum schmutzig · `pnpm run ci` exit=0 (`paket-13.verify.log`)
  - 2026-12-10 Zug 3: Reviewer (sonnet, low): 10d- und 10e-Folge erfüllt · wichtig: breite Globs (`**/texture/*.js`) gelten nicht als veraltet · klein: `ModuleDeclaration` fehlt in `DECLARATIONS`, bare `import './x.js'` zählt als Deklaration · Diff `paket-13.diff`
  - 2026-12-10 Zug 4 Runde 1: Glob-Befund per Resume an denselben Implementierer (`paket-13.impl-1.json`) · FERTIG, zweiter Test schärfer, Doku in `docs/architecture.md` §6 und `AGENTS.md` nachgezogen · `pnpm run ci` exit=0 (`paket-13.verify-1.log`) · Reviewer Runde 1 (`paket-13.review-1.json`, Diff `paket-13-1.diff`): behoben, keine neuen Befunde
  - 2026-12-10 Zug 5: committet `f493e2e0` (6 Dateien)

## Urteil des Reviewers

- Folge aus 10d: erfüllt — `scripts/sideEffects/librarySideEffects.test.mjs` (beide Tests), `packages/twopoint5d/package.json` vier Einträge
- Folge aus 10e: erfüllt — `packages/twopoint5d/src/texture/textureResourceBase.ts:36–42`, ein Block, `@internal` zuletzt
- klein: `ModuleDeclaration` fehlt in `DECLARATIONS` (Typ-Augmentation würde als ladend gemeldet; heute keine) · bare `import './x.js'` zählt als Deklaration (nicht mit Bundler geprüft)
- Nebenbefund `AGENTS.md:81–84` → Queue, `→ Scope`: Doku-Lücke, vorbestehend, Scope-Regel nimmt alles

## Abgleich (Zug 0, 2026-12-10)

- **Folge aus 10d** (`remediation-plan.md`, Paket 10d, `Folgen:`) — unverändert.
  `packages/twopoint5d/package.json:35–37` trägt `"sideEffects": ["**/texture/TextureResource.js"]`,
  `src/texture/TextureResource.ts:15` ruft `setShapeClasses({…})` beim Laden. Kein Skript, kein
  Spec unter `scripts/`, `packages/twopoint5d/src/`, `packages/twopoint5d-testing/` liest
  `sideEffects`. `dist/package.json` übernimmt das Feld unverändert (`makePackageJson.mjs`
  kopiert das Manifest, `removeDistPathPrefix()` fasst `sideEffects` nicht an, `package.override.json`
  nennt es nicht) — ein Eintrag muss also unter `dist/lib/…` (Workspace, das Lookbook löst
  `workspace:*` dorthin auf) und unter `lib/…` (veröffentlichtes Paket, Wurzel `dist/`) treffen.
- **Folge aus 10e** (`remediation-plan.md`, Paket 10e, `Folgen:`) — unverändert.
  `packages/twopoint5d/src/texture/textureResourceBase.ts:36–40` Beschreibung als JSDoc-Block,
  `:41` `/** @internal */` als zweiter Block, `:42` `export const animationDataShape`. Entstanden
  in `6ea56227` (10d). Einordnung: Symptom von 10d — wäre nicht entstanden, hätte 10d den Schnitt
  zu Ende gebracht; 10d ist committet, und für 10d gibt es genau ein Nachtragspaket, dieses.
- **Scan der Module** (TypeScript-Parser über die 317 Dateien, die `tsconfig.build.json`
  kompiliert; Top-Level-Anweisungen außerhalb von Deklarationen):
  - `texture/TextureResource.ts:15` — `setShapeClasses(…)`, verdrahtet die Basis (fremdes Modul)
  - `texture/ImageTextureResource.ts:53` — `refuseInputsOfOtherShapes(ImageTextureResource, […])`
  - `texture/TileSetTextureResource.ts:161` — `refuseInputsOfOtherShapes(TileSetTextureResource, […])`
  - `texture/AtlasTextureResource.ts:520` — `refuseInputsOfOtherShapes(AtlasTextureResource, […])`,
    `:524` — `Object.defineProperty(AtlasTextureResource.prototype, 'imageUrl', …)`
  - sonst keine: keine `namespace`, kein `declare global`, kein `export default <Ausdruck>`;
    `static {}`-Blöcke (u. a. `CameraRig.ts:233`, `StageRenderer.ts:871`, `StageArt.ts:265`,
    `FramePacer.ts:433`) und Initialisierer von Konstanten (`defineFeature(…)`, `Symbol(…)`,
    `Object.freeze(…)`) liegen in Deklarationen.
- Die drei Shape-Module importiert nur `TextureResource.ts` als Wert (`textureResourceBase.ts`
  nur als Typ; grep).

## Entscheidungen in Zug 0

1. **Quelle lesen statt Bundle bauen.** Der Wächter liest die Quellen mit dem TypeScript-Parser.
   Ein Bundle gegen `dist/`, das `fromImage()` ausführt, prüfte nur das eine bekannte Modul; das
   Ziel verlangt »ein Modul der Library, das beim Laden etwas verdrahtet« — auch eines, das 10f–10h
   noch anlegen. Der Quellscan braucht keinen Build und keinen Bundler (esbuild steht zwar im
   Root, wird aber von keinem Skript benutzt) und hängt nicht am Verhalten eines bestimmten
   Bundlers.
2. **Was zählt.** Eine Anweisung auf oberster Ebene eines Moduls, die keine Deklaration ist:
   alles außer Import, Import-Equals, Export-Deklaration (`export {…}`, `export … from`),
   Funktion, Klasse, Variablen-Statement, Interface, Typalias, Enum, leere Anweisung. Code in
   einer Deklaration (`static {}`, Funktionsrumpf, Initialisierer einer Konstante) wird mit dem
   deklarierten Namen behalten oder verworfen und zählt nicht — die `static {}`-Blöcke, die
   `…Internals`-Zugriffe übergeben, sind sicher, weil nur ruft, wer eine Instanz der Klasse hält.
   Die Lücke »Verdrahtung im Initialisierer einer Konstante« schließt eine Regel in AGENTS.md
   (Verdrahtung steht als eigene Anweisung), nicht der Scan: Initialisierer mit Aufruf gibt es
   Dutzende (`defineFeature`, `Symbol.for`, …), sie mitzuzählen machte den Wächter unbrauchbar.
3. **Eine Regel ohne Ausnahmeliste: die drei Shape-Module kommen in `sideEffects`.** Ihre
   Anweisungen richten nur die eigene Klasse ein, bräuchten also keinen Eintrag. Statt einer
   Ausnahmeliste mit Gründen (Muster `ACCEPTED` in `checkNameableTypes.mjs`) bekommen sie je einen
   Eintrag: kein Bundle ändert sich dadurch, weil `TextureResource.ts`, das schon gelistet ist,
   alle drei Klassen importiert und an die Basis übergibt — wo es läuft, laufen sie; und es ist der
   einzige Importeur. Die Regel bleibt damit ein Satz (»ein Modul mit Top-Level-Anweisung steht in
   `sideEffects`«), der Wächter eine Bijektion, und die Meldung zeigt für den künftigen Fall einer
   Selbst-Einrichtung den Weg in den `static {}`-Block.
4. **Beide Pfade.** Ein Eintrag zählt für ein Modul nur, wenn er `dist/lib/<pfad>.js` *und*
   `lib/<pfad>.js` trifft (Begründung im Abgleich). Ein Eintrag ohne `/` trifft den Dateinamen in
   jedem Verzeichnis (so lesen webpack, Vite und esbuild das Feld) und wird dafür mit `**/`
   ergänzt. Abgeglichen wird mit `path.posix.matchesGlob` (Node 24, ohne Warnung; Engines
   `^24.16.0 || >=26.3.0`).
5. **Ort.** Ein `node --test`-Spec `scripts/sideEffects/librarySideEffects.test.mjs`, nach dem
   Vorbild von `scripts/coverage/libraryCoverageThresholds.test.mjs` (hält eine Liste der Library
   gegen `src/`). `pnpm test:scripts` (Teil von `ci:checks`) findet ihn über
   `scripts/**/*.test.mjs` ohne weitere Verdrahtung; kein Nx-Target, keine Inputs.
   Die Modulliste kommt aus `packages/twopoint5d/tsconfig.build.json`
   (`ts.getParsedCommandLineOfConfigFile`, nachgemessen: 317 Dateien, 0 Fehler, keine Specs,
   Benches, `src/testing/`) — dieselbe Quelle wie der Build, keine zweite Ausschlussliste.
6. **Kein CHANGELOG.** Der Wächter ist Entwicklungswerkzeug; die drei neuen `sideEffects`-Einträge
   ändern kein Bundle (Punkt 3). 10d hat den Wechsel von `false` auf die Liste ebenfalls ohne
   CHANGELOG eingetragen.
7. **Regressionsbeleg.** Der Spec läuft auf dem unveränderten Manifest rot (die drei Shape-Module
   fehlen) — das ist der rote Lauf vor dem Fix. Dazu drei Gegenproben am Manifest (Vorgehen 3).

## Vorgehen

1. **Spec anlegen**: `scripts/sideEffects/librarySideEffects.test.mjs` mit genau diesem Inhalt
   (Formatierung nach `pnpm format`; Wortlaut der Kommentare und Meldungen beibehalten):

   ```js
   // A bundler leaves a module of the library out of a bundle that uses none of its exports, unless
   // `sideEffects` in packages/twopoint5d/package.json names the module, and every statement the
   // module runs as it loads goes with it. `TextureResource.ts` hands the base of the texture
   // resources the classes of its shapes that way: left out, it leaves `TextureResource.fromImage()`
   // throwing in a bundled app, while the specs, which load the sources unbundled, stay green.
   // This spec holds `sideEffects` to the modules that run such a statement — one at the top level
   // of the module, outside any declaration — both ways. Code inside a declaration (a class with its
   // `static {}` blocks, a function, the initializer of a constant) is kept and left out together
   // with the name it declares, and does not count.

   import assert from 'node:assert/strict';
   import fs from 'node:fs';
   import path from 'node:path';
   import {describe, it} from 'node:test';
   import ts from '@typescript/typescript6';

   const libraryRoot = path.resolve(import.meta.dirname, '../../packages/twopoint5d');
   const srcDir = path.join(libraryRoot, 'src');

   // the modules `pnpm build` compiles, read from its config: specs, benches and src/testing/ stay out
   const buildConfig = ts.getParsedCommandLineOfConfigFile(path.join(libraryRoot, 'tsconfig.build.json'), undefined, {
     ...ts.sys,
     onUnRecoverableConfigFileDiagnostic: (diagnostic) => {
       throw new Error(ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n'));
     },
   });
   if (buildConfig === undefined || buildConfig.errors.length > 0) {
     const reasons = buildConfig?.errors.map((error) => ts.flattenDiagnosticMessageText(error.messageText, '\n'));
     throw new Error(`cannot read packages/twopoint5d/tsconfig.build.json: ${reasons?.join('; ')}`);
   }

   const DECLARATIONS = new Set([
     ts.SyntaxKind.ImportDeclaration,
     ts.SyntaxKind.ImportEqualsDeclaration,
     ts.SyntaxKind.ExportDeclaration,
     ts.SyntaxKind.FunctionDeclaration,
     ts.SyntaxKind.ClassDeclaration,
     ts.SyntaxKind.VariableStatement,
     ts.SyntaxKind.InterfaceDeclaration,
     ts.SyntaxKind.TypeAliasDeclaration,
     ts.SyntaxKind.EnumDeclaration,
     ts.SyntaxKind.EmptyStatement,
   ]);

   // each module below src/ that runs a statement as it loads, with the lines of those statements
   const loadingModules = buildConfig.fileNames
     .filter((file) => !file.endsWith('.d.ts'))
     .flatMap((file) => {
       const source = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
       const lines = source.statements
         .filter((statement) => !DECLARATIONS.has(statement.kind))
         .map((statement) => source.getLineAndCharacterOfPosition(statement.getStart(source)).line + 1);
       return lines.length > 0 ? [{module: path.relative(srcDir, file), lines}] : [];
     });

   /**
    * @param {unknown} value
    * @returns {value is string[]}
    */
   const isPatternList = (value) => Array.isArray(value) && value.every((entry) => typeof entry === 'string');

   /** @type {{sideEffects?: unknown}} */
   const manifest = JSON.parse(fs.readFileSync(path.join(libraryRoot, 'package.json'), 'utf8'));
   // false says that no module runs anything as it loads; true or a missing field would keep every
   // module of the library in every bundle that reaches it
   if (manifest.sideEffects !== false && !isPatternList(manifest.sideEffects)) {
     throw new Error(
       'sideEffects of packages/twopoint5d/package.json must be false or a list of glob patterns, ' +
         `got ${JSON.stringify(manifest.sideEffects)}`,
     );
   }
   const entries = isPatternList(manifest.sideEffects) ? manifest.sideEffects : [];

   // `pnpm build` writes src/<path>.ts to dist/lib/<path>.js, and the package goes to npm from within
   // dist/: a bundler matches an entry against dist/lib/<path>.js in the workspace and against
   // lib/<path>.js in an installed copy, so an entry counts only where it matches both. An entry
   // without a slash matches the file name in any directory, as bundlers read it.
   /**
    * @param {string} entry
    * @param {string} module path below src/
    */
   const matches = (entry, module) => {
     const pattern = entry.includes('/') ? entry : `**/${entry}`;
     const compiled = module.replace(/\.ts$/, '.js');
     return [`dist/lib/${compiled}`, `lib/${compiled}`].every((file) => path.posix.matchesGlob(file, pattern));
   };

   describe('sideEffects of the library', () => {
     it('names every module that runs a statement as it loads', () => {
       const missing = loadingModules
         .filter(({module}) => !entries.some((entry) => matches(entry, module)))
         .map(({module, lines}) => `${module}:${lines.join(',')}`);
       assert.deepEqual(
         missing,
         [],
         'modules that run a statement at their top level, outside any declaration, and that sideEffects of ' +
           `packages/twopoint5d/package.json does not name: ${missing.join(' ')}. A bundler leaves such a module ` +
           'out where a bundle uses none of its exports, and the statement with it. Add "**/<directory>/<module>.js" ' +
           "for each — or, where the statement only sets up a class of its module, move it into the class's static {} block",
       );
     });

     it('names nothing but modules that run a statement as they load', () => {
       const stale = entries.filter((entry) => !loadingModules.some(({module}) => matches(entry, module)));
       assert.deepEqual(
         stale,
         [],
         'entries of sideEffects in packages/twopoint5d/package.json that match no module running a statement ' +
           `as it loads, under dist/lib/ (the workspace) and lib/ (the published package) alike: ${stale.join(' ')}`,
       );
     });
   });
   ```

   Meldet `pnpm exec tsc -p scripts/tsconfig.json` einen Typfehler (etwa an `matchesGlob` oder am
   Host von `getParsedCommandLineOfConfigFile`), wird er ohne `any`, `@ts-*` und Cast behoben; geht
   das nicht, mit Grund in den Report.

2. **Roter Lauf** vor jeder anderen Änderung: `node --test scripts/sideEffects/librarySideEffects.test.mjs`.
   Erwartet: `names every module …` rot mit genau
   `texture/AtlasTextureResource.ts:520,524`, `texture/ImageTextureResource.ts:53`,
   `texture/TileSetTextureResource.ts:161`; `names nothing but …` grün. Ausgabe in den Report.
   Kommt etwas anderes heraus, nicht weiter, sondern `BLOCKIERT` mit der Ausgabe.

3. **Manifest**: `packages/twopoint5d/package.json`, `sideEffects` wird, alphabetisch:

   ```json
   "sideEffects": [
     "**/texture/AtlasTextureResource.js",
     "**/texture/ImageTextureResource.js",
     "**/texture/TextureResource.js",
     "**/texture/TileSetTextureResource.js"
   ],
   ```

   Spec erneut: grün. Danach drei **Gegenproben**, jede sofort zurückgenommen, Ausgabe je in den
   Report: (a) `"**/texture/TextureResource.js"` entfernt → `names every module …` rot mit
   `texture/TextureResource.ts:15`; (b) derselbe Eintrag als `"lib/texture/TextureResource.js"` →
   beide Tests rot; (c) zusätzlicher Eintrag `"**/texture/TextureResources.js"` → `names nothing but …`
   rot mit genau diesem Eintrag. Am Ende zeigt `git diff packages/twopoint5d/package.json` nur die
   drei neuen Zeilen.

4. **Doc-Kommentar** `packages/twopoint5d/src/texture/textureResourceBase.ts:36–41`: die zwei
   Blöcke werden einer, `@internal` als letzte Zeile nach einer Leerzeile im Block (so tragen es
   116 Blöcke unter `src/`):

   ```ts
   /**
    * Which of the three forms of animation data this entry carries, or `undefined` for an
    * entry that carries none of them. An entry that is no object — `null`, a number, a string
    * out of the catalog json — carries none of them either.
    *
    * @internal
    */
   export const animationDataShape = …
   ```

5. **Library-Doku** `packages/twopoint5d/docs/architecture.md`:
   - §1 »The public surface«, neuer Punkt ans Ende der Liste (nach »Type-only exports are marked
     `type` …«):

     > - A module that runs a statement as it loads — a call or an assignment at its top level,
     >   outside any declaration — is named in `sideEffects` of `package.json`, as
     >   `**/<directory>/<module>.js`. A bundler leaves a module out of a bundle that uses none of
     >   its exports, and the statement with it, unless `sideEffects` names the module; code inside
     >   a class, a function or the initializer of a constant goes and stays with the name it
     >   declares. `scripts/sideEffects/librarySideEffects.test.mjs` holds the list to those modules,
     >   both ways.

   - §2 `texture/`, Z. 152: der Satz »That call runs as the module loads, which is why the
     `sideEffects` of the package name it.« wird zu:

     > That call runs as the module loads, and so do the statements with which the module of each
     > shape refuses the inputs of the other shapes on its class; `sideEffects` of the package
     > names all four modules (§1).

     Zeilen danach nach dem Umbruch des Absatzes neu umbrechen, Inhalt sonst unverändert.

6. **AGENTS.md**, »Rules you cannot read off the code«, neuer Punkt direkt nach **Imports.**:

   > - **Code that runs as a module loads.** A statement at the top level of a module under
   >   `packages/twopoint5d/src`, outside any declaration, needs the module in `sideEffects` of
   >   `packages/twopoint5d/package.json` as `**/<dir>/<Module>.js`: a bundler leaves out a module
   >   none of whose exports a bundle uses, and the statement with it.
   >   `scripts/sideEffects/librarySideEffects.test.mjs` fails on such a module missing from the
   >   list and on an entry that names none. Wiring that other modules rely on stands as a
   >   statement of its own, never inside the initializer of a constant, which the spec does not
   >   see.

7. **Root-Doku** `docs/architecture.md`:
   - §3, Aufzählung unter `test:scripts` (Z. 212): nach »the check of the library's coverage
     thresholds against the directories of its modules,« einfügen »the check of the library's
     `sideEffects` against the modules that run a statement as they load,« und den Absatz neu
     umbrechen.
   - §6, Z. 668–670: »eight more specs share that run« → »nine more specs share that run«,
     »The eight are:« → »The nine are:«; neuer Punkt ans Ende der Liste (nach
     `scripts/coverage/libraryCoverageThresholds.test.mjs`):

     > - `scripts/sideEffects/librarySideEffects.test.mjs` reads the modules
     >   `packages/twopoint5d/tsconfig.build.json` compiles with the TypeScript parser and holds
     >   `sideEffects` of `packages/twopoint5d/package.json` to those that run a statement at their
     >   top level, outside any declaration: each of them named, no entry beside them. An entry
     >   counts where it matches the compiled module under `dist/lib/`, as the workspace resolves
     >   it, and under `lib/`, as an installed copy does — the package is published from within
     >   `dist/`, and `sideEffects` is not rewritten (§4).

   - Die übrigen Lücken der Liste in §6 (eigener Eintrag in »Offene Befunde«, Paket 1c) bleiben
     unberührt.

8. Kein CHANGELOG, kein Katalog, kein Guide, keine Änderung an `TextureResource.ts` oder den
   Shape-Modulen außer Schritt 4.

## Für Zug 5 (Schnittstellen-Zeile im Plan)

`packages/twopoint5d/package.json` `sideEffects` nennt `**/texture/AtlasTextureResource.js`,
`**/texture/ImageTextureResource.js`, `**/texture/TextureResource.js`,
`**/texture/TileSetTextureResource.js` · neu `scripts/sideEffects/librarySideEffects.test.mjs`: jedes Modul unter `src/` mit
einer Anweisung auf oberster Ebene außerhalb einer Deklaration steht in `sideEffects`
(`**/<dir>/<Modul>.js`, trifft `dist/lib/…` und `lib/…`), jeder Eintrag trifft ein solches Modul —
gilt für 10f–10h.

## Folgen im Volltext

**Aus Paket 10d** (`remediation-plan.md`, 10d `Folgen:`): `packages/twopoint5d/package.json:35` — kein
Wächter für den `sideEffects`-Eintrag: entfernt ihn jemand oder benennt `src/texture/TextureResource.ts`
um, bleibt `pnpm run ci` grün, während gebündelte Apps beim ersten
`TextureResource.fromImage()`/`TextureStore`-Laden mit `TypeError` scheitern; schließen ließe es ein
Test, der ein Bundle gegen `dist/` baut und `fromImage()` ausführt. → in Zug 0 von 10e als Symptom
eingeordnet: Nachtragspaket 13.

**Aus Paket 10e** (`remediation-plan.md`, 10e `Folgen:`): `packages/twopoint5d/src/texture/textureResourceBase.ts:36–41` —
vor `animationDataShape` zwei JSDoc-Blöcke hintereinander (Beschreibung, dann `/** @internal */`),
die einer sein müssten; entstanden in 10d (`6ea56227`), Symptom von 10d, für den nächsten Zug 0.
→ in Zug 0 von 13 in dieses Paket genommen.
