# Paket 21b — Abschluss: kleine Reviewer-Befunde, Teil Code und Specs

Gehört zu `./remediation-plan.md`. Dort stehen Marke, Hash und der Stand des Laufs, hier die
Einzelheiten dieses Pakets. Bei Widerspruch gilt der Plan.

- Findings: — (Folgen: kleine Befunde der Reviewer, die Code oder Specs betreffen, B1–B13)
- Folge von: Paketen 1b, 1c, 1d, 4, 5, 8, 10b, 13, 15, 17
- Ziel: Der Hook-Installer setzt Hooks nur an der Wurzel eines Work Trees und nennt, was er
  abschaltet; der `sideEffects`-Wächter ordnet bare Imports und Module-Deklarationen richtig ein;
  die Warnung eines vollen Pools nennt die Grenze des `SpritePicker`; Specs halten die ungesicherten
  Pfade von Picking, Texturen, Director und Vertex-Geometrien und messen keine Zeit; Skripte und
  Browser-Tests kommen ohne implizites `any`, Null-Cast und Pixel-Indexzugriff aus.
- Modell: mittlere Stufe
- Effort: medium
- Dateien: `scripts/ci/installGitHooks.mjs`, `scripts/ci/installGitHooks/installGitHooks.test.mjs`,
  `scripts/ci/auditInstalledDependencies/selectAdvisories.mjs`, `scripts/catalog/handRolledGuides.test.mjs`,
  `scripts/sideEffects/librarySideEffects.test.mjs`, `AGENTS.md` (`:33–37`), `docs/architecture.md`
  (`:132–137`); unter `packages/twopoint5d/src/`: `sprites/FeatureSprites/FeatureSprites.ts`,
  `particles/ParticleEmitter.spec.ts`, `picking/PickRegistry.spec.ts`, `texture/TextureStore.spec.ts`,
  `stage/StageDirector.spec.ts`, `vertex-objects/vertex-buffers-geometry-updates.spec.ts`; unter
  `packages/twopoint5d-testing/test/`: `display-constructor.test.js`, `texture-dynamic-atlas.test.js`
- Verify: `pnpm run ci`
- Commit: `fix: let the hook installer work only at the top of a work tree and name the hooks it switches off, let the sideEffects guard count a bare import and no namespace, name the bound of a SpritePicker in the warning of a full pool, count the sort calls of a ParticleEmitter instead of timing them, and hold unguarded paths of picking, textures, the director and vertex geometries in specs`
- Verlauf:
  - 2026-12-10 Zug 0: Detailplan steht · B1–B13 gegen HEAD `707062d9` gehalten, alle bestehen, keine
    Fundstelle verschoben (Paket 21 hat keine Datei von B1–B13 berührt außer `AGENTS.md` und
    `docs/architecture.md` an anderen Absätzen; `AGENTS.md:33–37`, `docs/architecture.md:132–137`
    stehen wie in `8a8812cf`) · B3 im Detail berichtigt: `git rev-parse --git-path hooks` antwortet
    einen globalen `core.hooksPath` statt `.git/hooks` (geprüft mit Git 2.56.1), also
    `--git-common-dir` + `hooks`, und die eigenen Hooks werden nur genannt, wo kein `core.hooksPath`
    einer anderen Ebene sie schon abschaltet · B12 hinter den Fall `:1177` statt neben `:1034`
    (derselbe Gegenstand, `OnStageAdded`) · `Folgen:` des Plans: keine offen (Paket 21 `—`) ·
    »Offene Befunde« war leer; neu eingetragen die Beobachtung aus Paket 21 (TSDoc `anchors` in
    `CameraFlight.ts`, vorbestehend, andere Ursache) mit `→ Audit` nach der Entscheidung zu Paket 21 ·
    Restplan: 21b ist das letzte offene Paket, nichts umzusortieren
  - 2026-12-10 Zug 1: Implementierer beauftragt (sonnet, Effort medium), Brief `paket-21b.brief-impl.txt`, Report nach `paket-21b.impl-0.json`
  - 2026-12-10 Zug 2: Report FERTIG · 16 Dateien geändert (dazu `FeatureSprites.spec.ts` für die Coverage von B6) · rote Läufe B2, B3, B5 im Report · Abweichungen: B6-Test, `ownHooks()` folgt Symlinks, Regeltext `sideEffects` in `AGENTS.md`/`docs/architecture.md` §6 · Arbeitsbaum schmutzig · Verify `pnpm run ci` exit=0 (`paket-21b.verify.log`)
  - 2026-12-10 Zug 3: Reviewer beauftragt (sonnet, Effort medium), Diff `paket-21b.diff`, Report nach `paket-21b.review-0.json`
  - 2026-12-10 Zug 3 Ergebnis: freigegeben, B1–B13 behoben, kritisch 0, wichtig 0, klein 4 · Diff `paket-21b.diff`
  - 2026-12-10 Zug 4: keine Runde (nur kleine Befunde)
  - 2026-12-10 Zug 5: Commit `071f487a` auf Verify `paket-21b.verify.log` (exit=0, Baum seither unverändert), Trailer `Remediation-Run: 2026-12-10`

## Regeln für den Implementierer

1. Englisch, wie die Dateien. Wo unten ein Wortlaut, ein Name oder eine Meldung steht, gilt er.
2. Keine Finding-ID (auch nicht `B1` … `B13`) in Code, Kommentar, Testname oder Commit-Message.
   Kein Satz über den Vorzustand in Code, Kommentar oder Doku (Konventionen im Plan).
3. Bugfix mit Regressionstest (B2, B3, B5): erst der Test, rot sehen, den roten Lauf mit Kommando
   und Ausgabe in den Report, dann der Fix. Die übrigen neuen Fälle (B10–B13) sind
   Charakterisierungen und auf dem unveränderten Code grün erwartet; ist einer rot, ist das ein
   Befund für den Report, nicht ein Anlass, den Code zu ändern.
4. Kein CHANGELOG: nichts davon ändert die öffentliche Fläche der Library (B6 ist Konsolentext,
   alles andere Skripte und Specs).
5. Neue Skript-Tests laufen unter `node --test` und der strikten Root-Config mit `noImplicitAny`
   (`scripts/tsconfig.json`): Parameter und nicht ableitbare Variablen tragen JSDoc-Typen, kein
   `any`, kein `@ts-*`. Browser-Tests folgen den Regeln aus `docs/architecture.md:631–642`
   (`assert.exists` statt Cast, kein Pixel-Lesen per Index).
6. Die Zeilennummern sind die von HEAD `707062d9`; wer von oben nach unten arbeitet, findet sie
   verschoben — jeweils das Zitat suchen.

## Vorgehen

### Skripte

**B1** — `scripts/ci/auditInstalledDependencies/selectAdvisories.mjs:51–58`

1. Unter dem `@typedef … BlockingAdvisory` (`:15–24`) einen zweiten Typ:

   ```js
   /**
    * @typedef {object} Advisory an advisory of the report, with the fields this filter reads
    * @property {string} severity
    * @property {string} module_name
    * @property {string} vulnerable_versions
    * @property {string} title
    * @property {string} url
    * @property {{paths?: string[]}[]} [findings]
    */
   ```

2. Die Schleife `:51` liest `for (const advisory of /** @type {Advisory[]} */ (Object.values(advisories))) {`.
3. Die Annotationen an `finding` (`:53`, `/** @type {{paths?: string[]}} */`) und `candidate`
   (`:55`, `/** @type {string} */`) fallen weg; der Cast `/** @type {string} */
   (candidate.split('>')[0])` bleibt (`noUncheckedIndexedAccess`). Kein Verhalten ändert sich, kein
   Test.

**B2** — `scripts/ci/installGitHooks.mjs:17–24`, `:37–39` — Hooks nur an der Wurzel des Work Trees

Ein Archiv, das innerhalb eines fremden Repos entpackt wird, liegt »inside a work tree«; dort
setzte das Skript `core.hooksPath` im fremden Repo.

1. Regressionstest zuerst, in `scripts/ci/installGitHooks/installGitHooks.test.mjs` unter
   `describe('installGitHooks.mjs')`, Name `sets nothing where the current directory is below the top of its work tree, and says so`:
   `git('init', '-q')`, `fs.mkdirSync(path.join(dir, 'sub'))`, das Skript mit `cwd:
   path.join(dir, 'sub')` aufrufen (die Hilfsfunktion `install` bekommt dafür einen optionalen
   Parameter `cwd = dir`). Erwartet: `status` 0, `stdout` passt auf
   `/is not the top of its Git work tree, no hooks to set up/`, und `spawnSync('git', ['config',
   '--local', '--get', 'core.hooksPath'], {cwd: dir, env, encoding: 'utf8'}).status` ist `1` (der
   Schlüssel ist nicht gesetzt). Rot sehen.
2. Fix: `isInsideWorkTree()` wird `topOfWorkTree()`:

   ```js
   /** the top of the Git work tree around the current directory, `undefined` outside of any */
   function topOfWorkTree() {
     try {
       return path.resolve(git('rev-parse', '--show-toplevel'));
     } catch {
       // no Git installed, or no repository, as in an install from an archive
       return undefined;
     }
   }
   ```

   und der Kopf der Verzweigung `:37`:

   ```js
   const top = topOfWorkTree();
   if (top === undefined) {
     console.log('installGitHooks: not inside a Git work tree, no hooks to set up');
   } else if (top !== fs.realpathSync(process.cwd())) {
     // an archive unpacked inside another repository: that repository's hooks are not ours to set
     console.log(`installGitHooks: ${process.cwd()} is not the top of its Git work tree, no hooks to set up`);
   } else {
   ```

   (`fs` und `path` aus `node:fs`, `node:path` importieren). `--show-toplevel` antwortet den
   aufgelösten Pfad, deshalb `realpathSync` auf der anderen Seite (ein `/tmp`, das ein Symlink ist).
   Der Exit bleibt 0.

**B3** — `scripts/ci/installGitHooks.mjs:41–45` — nennen, was der lokale `core.hooksPath` abschaltet

Git sucht Hooks im `core.hooksPath` der wirksamen Config, sonst in `<common dir>/hooks`. Setzt
das Skript den lokalen Wert, laufen also nicht mehr: die Hooks eines `core.hooksPath` aus der
globalen oder System-Config, oder — gibt es keinen — die eigenen Hooks in `.git/hooks`.
Abweichung vom Weg aus Zug 0 von 21, mit Grund: `git rev-parse --git-path hooks` antwortet bei
gesetztem globalem `core.hooksPath` dessen Pfad, nicht `.git/hooks` (geprüft: Repo ohne lokalen
Wert, `GIT_CONFIG_GLOBAL` mit `hooksPath = /tmp/elsewhere` → `--git-path hooks` = `/tmp/elsewhere`);
und wo ein globaler `core.hooksPath` gilt, liefen die Hooks in `.git/hooks` schon vorher nicht —
sie zu nennen, wäre falsch. Deshalb `--git-common-dir` und entweder (a) oder (b).

1. `beforeEach` des Specs bekommt eine leere Datei als globale Config und schließt die System-Config
   aus, damit die Config des Entwicklers nicht hineinspricht:
   `const globalConfig = path.join(dir, 'global.gitconfig'); fs.writeFileSync(globalConfig, '');`
   und `env = {...rest, GIT_CEILING_DIRECTORIES: path.dirname(dir), GIT_CONFIG_GLOBAL: globalConfig, GIT_CONFIG_NOSYSTEM: '1'};`.
   Die vier bestehenden Fälle bleiben unverändert grün.
2. Regressionstests zuerst (alle drei unter `describe('installGitHooks.mjs')`), rot sehen:
   - `names on stderr a hook of the repository's own in .git/hooks that core.hooksPath switches off`:
     `git('init', '-q')`, `.git/hooks/pre-commit` mit `'#!/bin/sh\nexit 0\n'` und Modus `0o755`
     schreiben; `install()` → `status` 0, `hooksPath()` ist `'.githooks'`, `stderr` passt auf
     `/pre-commit/` und auf `/\.git[/\\]hooks/`.
   - `names on stderr a core.hooksPath of the global config that the local one takes the place of`:
     `fs.writeFileSync(globalConfig, `[core]\n\thooksPath = ${path.join(dir, 'global-hooks')}\n`)`
     (die Variable `globalConfig` dafür auf Dateiebene neben `dir` und `env` deklarieren),
     `git('init', '-q')`; `install()` → `status` 0, `hooksPath()` ist `'.githooks'`, `stderr`
     enthält `JSON.stringify(path.join(dir, 'global-hooks'))`.
   - `says nothing on stderr of the samples, or of a hook .githooks/ holds the same`:
     `git('init', '-q')` (die Vorlage legt `*.sample` an), `.githooks/post-checkout` und
     `.git/hooks/post-checkout` mit demselben Inhalt `'#!/bin/sh\ngit lfs post-checkout "$@"\n'`
     schreiben; `install()` → `status` 0, `hooksPath()` ist `'.githooks'`, `stderr` ist `''`.
3. Fix im Skript:
   - `localHooksPath()` wird `hooksPath(...scope)`, dieselbe Behandlung von Status 1:

     ```js
     /**
      * The core.hooksPath of the given scope of the Git config, or the one in effect without a
      * scope; `undefined` when none is set.
      * @param {...string} scope
      */
     function hooksPath(...scope) {
       try {
         return git('config', ...scope, '--get', 'core.hooksPath');
       } catch (error) {
         // `git config --get` exits with 1 for a key that is not set
         if (/** @type {{status?: number}} */ (error).status === 1) return undefined;
         throw error;
       }
     }
     ```

     Aufrufe: `hooksPath('--local')` an der Stelle von `localHooksPath()` (`:41`), `hooksPath()`
     für den wirksamen Wert.
   - Im Zweig `current === undefined`, **vor** dem Setzen: `const other = hooksPath();` — der lokale
     Wert fehlt, ein gefundener stammt aus einer anderen Ebene. Ist `other` gesetzt, sind die
     abgeschalteten Hooks die dort; sonst die eigenen:

     ```js
     /**
      * The hooks in the repository's own hooks directory that a core.hooksPath switches off: no
      * sample, which runs never, and no copy of a hook of .githooks/, which runs on from there.
      */
     function ownHooks() {
       const hooksDir = path.resolve(git('rev-parse', '--git-common-dir'), 'hooks');
       if (!fs.existsSync(hooksDir)) return {hooksDir, names: []};
       const names = fs
         .readdirSync(hooksDir, {withFileTypes: true})
         .filter((entry) => entry.isFile() && !entry.name.endsWith('.sample'))
         .map((entry) => entry.name)
         .filter((name) => {
           const ours = path.join(HOOKS_PATH, name);
           return !(fs.existsSync(ours) && fs.readFileSync(ours).equals(fs.readFileSync(path.join(hooksDir, name))));
         });
       return {hooksDir, names};
     }
     ```

     `ownHooks()` wird nur gerufen, wenn `other` `undefined` ist.

     (`--git-common-dir` antwortet relativ zum Arbeitsverzeichnis oder absolut; nach B2 ist das
     Arbeitsverzeichnis die Wurzel, `HOOKS_PATH` relativ dazu.)
   - Nach `git('config', '--local', 'core.hooksPath', HOOKS_PATH)` und der bestehenden Zeile auf
     stdout, je nach Fall eine Zeile auf stderr:
     - `other !== undefined`: `` `installGitHooks: the local core.hooksPath takes the place of ${JSON.stringify(other)} from the global or system Git config, so the hooks there stay off in this repository` ``
     - sonst, wenn `names.length > 0`: `` `installGitHooks: core.hooksPath switches off the hooks in ${hooksDir}: ${names.join(', ')} — move them to ${HOOKS_PATH}/ to keep them` ``
   - Ein Fehler beim Lesen geht wie jeder andere in den bestehenden `catch` (`:51–53`), Exit 0.
4. Kopfkommentar `:1–8`: die Zeilen 2–3 (»// Git LFS, which … in the current directory.«) werden
   diese sechs (Breite wie der Block, ≤ 100):

   ```js
   // Git LFS, which a core.hooksPath would switch off otherwise. Runs as the `prepare` of the
   // workspace root, with every `pnpm install`, in the current directory, and sets nothing unless
   // that directory is the top of its Git work tree — an archive unpacked inside another repository
   // is not. Where it sets core.hooksPath, it names on stderr the hooks this switches off: those of a
   // core.hooksPath of the global or system config, or else the repository's own in .git/hooks,
   // the samples and copies of the hooks of .githooks/ left out.
   ```

   Die Zeilen »node scripts/ci/installGitHooks.mjs« und »Exit: always 0 …« bleiben.

**Doku zu B2 und B3** — je ein Absatz, Wortlaut vollständig (Root-Doku umbrochen bei ≤ 90):

- `AGENTS.md:33–37`, der Listenpunkt wird:

  ```markdown
  - `pnpm install` — its `prepare` script (`scripts/ci/installGitHooks.mjs`) points Git's
    `core.hooksPath` at `.githooks/` when it runs at the top of a Git work tree, unless the
    checkout sets another hooks path, and names on stderr the hooks this switches off: hooks
    of one's own in `.git/hooks`, or a global `core.hooksPath`. In `.githooks/`,
    `pre-commit` runs `biome check` on the staged files, and the four hooks of Git LFS lie
    beside it, because `core.hooksPath` switches off those in `.git/hooks` — so on a branch
    or commit without `.githooks/` no hook runs, LFS's `pre-push` included
  ```

- `docs/architecture.md:132–137`, ab »`pnpm install` sets …« bis zum Absatzende:

  ```markdown
  every commit; the gate stays a run by hand. `pnpm install` sets `core.hooksPath` to
  `.githooks` through the root's `prepare` (`scripts/ci/installGitHooks.mjs`) at the top of
  a Git work tree, leaves another local value as it is, and names on stderr the hooks this
  switches off — hooks of one's own in `.git/hooks`, or a global `core.hooksPath`.
  `.githooks/` also holds the four hooks of Git LFS, because `.gitattributes` sends `*.xcf`
  through LFS and `core.hooksPath` switches `.git/hooks` off. The relative path holds for
  every worktree and every checkout: on a branch or commit without `.githooks/` no hook
  runs at all, the `pre-push` of LFS included.
  ```

  (Die erste Zeile »every commit; …« steht schon so da und bleibt.) `docs/architecture.md:682–684`
  (der Spec »holds, beside the script that sets `core.hooksPath`, …«) bleibt.

**B4** — `scripts/catalog/handRolledGuides.test.mjs:18`

`CODE_LANGUAGE.test(block?.info ?? '')` wird `CODE_LANGUAGE.test(block?.info.trim() ?? '')`. Die Info
ist laut `scripts/shared/markdownFences.mjs:35` ungetrimmt; ein Fence mit Leerzeichen vor der
Sprache fiele sonst still aus der Prüfung. Kein eigener Test (die Zeile steht in einem Spec); wird
der Spec damit rot, ist das ein echter Treffer eines `handRolled`-Musters in einem Guide und gehört
mit Datei und Zeile in den Report, ohne Muster oder Guide zu ändern.

**B5** — `scripts/sideEffects/librarySideEffects.test.mjs:33–55`

1. Die Einordnung wird eine Funktion im Spec, direkt unter `DECLARATIONS`, zunächst mit dem
   heutigen Verhalten:

   ```js
   /**
    * Whether `statement`, at the top level of its module, runs as the module loads.
    * @param {ts.Statement} statement
    * @returns {boolean}
    */
   const runsAsItLoads = (statement) => !DECLARATIONS.has(statement.kind);
   ```

   und `:52` liest `.filter(runsAsItLoads)`. (Lässt der Checker `ts.Statement` am Default-Import
   nicht zu, `import('@typescript/typescript6').Statement`.)
2. Regressionstest: neues `describe('which statement runs as its module loads', …)` am Dateiende.
   Eine Hilfe `const firstStatement = (/** @type {string} */ code) => ts.createSourceFile('snippet.ts', code, ts.ScriptTarget.Latest, true).statements[0];`
   (mit `assert.ok(statement)` vor der Verwendung, `noUncheckedIndexedAccess`). Fälle:
   - `an import of a module alone runs that module`: `import './x.js';` → `true`
   - `a statement outside any declaration runs`: `setUp({});` → `true`
   - `an ambient module, a global augmentation and a namespace are declarations`: je
     `declare module 'x' {}`, `declare global {}`, `namespace N { export const a = 1; }` → `false`
   - `an import that names something, and an import of types, run nothing of their own`: je
     `import {a} from './a.js';`, `import type {T} from './t.js';` → `false`

   Rot sehen: der bare Import und die drei Module-Deklarationen.
3. Fix: `ts.SyntaxKind.ModuleDeclaration` in `DECLARATIONS`, und

   ```js
   const runsAsItLoads = (statement) =>
     ts.isImportDeclaration(statement) ? statement.importClause === undefined : !DECLARATIONS.has(statement.kind);
   ```

   JSDoc darüber:

   ```js
   /**
    * Whether `statement`, at the top level of its module, runs as the module loads: an import of a
    * module alone (`import './x.js'`) runs that module; a declaration — a namespace and an ambient
    * module among them — is kept and left out with the name it declares.
    * @param {ts.Statement} statement
    * @returns {boolean}
    */
   ```

4. Kopfkommentar `:6–10`: hinter »… and does not count.« (`:10`) zwei Zeilen, Breite des Blocks:

   ```js
   // A namespace is such a declaration, and an ambient module (`declare module`, `declare global`)
   // runs nothing; an import of a module alone (`import './x.js'`) runs that module, and counts.
   ```
5. Die Bibliothek bleibt grün: in Zug 0 kein bare Import und kein `namespace`/`declare module` in
   den Build-Modulen (`grep -rnE "^import ['\"]|^(export )?(declare )?(namespace|module) |^declare (global|module)" packages/twopoint5d/src --include=*.ts`,
   ohne Specs und Benches: einzig `src/testing/threeWebGPUAttributeUtils.d.ts:4`, das der
   `.d.ts`-Filter `:48` auslässt und das `tsconfig.build.json` nicht baut).

### Library

**B6** — `packages/twopoint5d/src/sprites/FeatureSprites/FeatureSprites.ts:512–526` `#warnFull()`

Wo `larger > MAX_SPRITES_PER_MESH` (`:28`), nennt die Warnung hinter dem Rat den Picker. Nach der
Konstante `fix`:

```ts
// a SpritePicker tells no more sprites of one mesh apart, whatever capacity the advice names
const picker =
  larger > MAX_SPRITES_PER_MESH
    ? ` (a SpritePicker tells at most ${MAX_SPRITES_PER_MESH} sprites of one mesh apart: where one picks these sprites, spread them over more meshes)`
    : '';
```

und in der Meldung `${fix}${picker} — or free the sprites …` statt `${fix} — or free the sprites …`;
sonst bleibt der Text. Kein Test: die Bedingung verlangt einen vollen Pool von mehr als 2^23
Sprites, den kein Spec in vertretbarem Speicher baut; der Reviewer prüft am Code. Kein CHANGELOG
(Konsolentext).

### Specs der Library

**B9** — `packages/twopoint5d/src/particles/ParticleEmitter.spec.ts:536–555`

Der Fall `sorts an order the camera turned around as fast as one it kept` misst Wall-Clock-Zeit
(Median, Faktor 4 + 0,5 ms) und widerspricht `docs/architecture.md:258` (»The timings are not held
to a limit«). Er wird ersetzt:

1. Imports: `import {sortSlots} from '../vertex-objects/sortSlots.js';` und
   `import type * as SortSlotsModule from '../vertex-objects/sortSlots.js';`
2. Unter den Imports, Muster `src/stage-art/StageArt.spec.ts:28–46`:

   ```ts
   // sortSlots() called through as it is; a test counts its calls
   vi.mock('../vertex-objects/sortSlots.js', async (importOriginal) => {
     const original = await importOriginal<typeof SortSlotsModule>();
     return {...original, sortSlots: vi.fn(original.sortSlots)};
   });
   ```

   (`ParticleEmitter.ts:81` bindet den Import beim Laden in `sortParticleOrder`; der gehobene Mock
   steht davor. `restoreMocks: true` und das `afterEach` mit `vi.restoreAllMocks()` lassen die
   Implementierung stehen — dasselbe Muster läuft in `StageArt.spec.ts` mit beidem.)
3. Der Fall `:536–555` weicht diesem:

   ```ts
   // the merge sort of sortSlots() is n log n for any order: its spec holds an order turned around,
   // and the bench src/particles/hot-path.bench.ts its time
   test('sorts its order through sortSlots() once per step, also for a camera that turned around', () => {
     const emitter = make({burst: {count: 3000, seconds: 1}, life: 100, size: 1, velocity: [0, 0, 1]}, {capacity: 3000});
     emitter.fire();
     emitter.step(1, front);
     expect(emitter.alive).toBeGreaterThan(0);
     const sort = vi.mocked(sortSlots);
     for (let round = 0; round < 6; round++) {
       sort.mockClear();
       emitter.step(1 / 60, round % 2 === 0 ? back : front);
       expect(sort).toHaveBeenCalledTimes(1);
       expect(sort.mock.lastCall?.[3]).toBe(emitter.alive);
     }
   });
   ```

   `front` und `back` (`:527–534`) bleiben; der Fall danach nutzt sie weiter.

**B10** — `packages/twopoint5d/src/picking/PickRegistry.spec.ts`, hinter dem Fall `:699`

Charakterisierung von `PickRegistry.ts:468` (`if (current === undefined) return undefined;` in
`#pickStageAsync()`), auf HEAD grün erwartet:

```ts
test('pickAsync() answers undefined where the stage was let go of while the GPU answered', async () => {
  const picker = Object.create(SpritePicker.prototype) as SpritePicker;
  const withPicker = new PickRegistry({picker});
  const sprites = new FeatureSprites(TexturedSpriteKind, {capacity: 1, textures: {colorMap: new Texture()}});
  const sprite = sprites.createSprite()!;
  withPicker.register({id: 'coin', stage, anchor: anchorAt(300, 200), sprites});
  Object.defineProperty(picker, 'pick', {
    value: async () => {
      // the last target of the stage goes: the registry lets go of the stage
      withPicker.unregister('coin');
      return {sprites, sprite, index: 0};
    },
  });
  expect(await withPicker.pickAsync(stage, at(0, 0), view)).toBeUndefined();
});
```

**B11** — `packages/twopoint5d/src/texture/TextureStore.spec.ts`, hinter dem Fall `:2730`

Charakterisierung von `docs/textures.md:564–569` auf Store-Ebene, im selben `describe` (dort sind
`stubImage` `:2563`, `messageOf` `:2567` und `flushMicrotasks` `:22` erreichbar). Name:
`an image that fails to load takes its texture from on() and getAsync(), until an image loads again`.

1. `vi.spyOn(ImageLoader.prototype, 'loadAsync').mockImplementation(async (url) => { if (String(url).endsWith('b.png')) throw new Error('404'); return stubImage(); });`
2. `store = new TextureStore(makeRendererStub())`, `store.parse({defaultTextureClasses: [], items: {a: {imageUrl: 'a.png'}}})`,
   `const heard: unknown[] = []; store.on('a', 'texture', (texture) => { heard.push(texture); });`,
   dann `const first = await settleWithin(store.getAsync('a', 'texture'));` → `first` ist definiert,
   `heard` enthält `first`; `const heardBefore = heard.length;`.
3. Bildwechsel wie der Store Items ändert: `store.parse({defaultTextureClasses: [], items: {a: {imageUrl: 'b.png'}}})`,
   `await flushMicrotasks()`. Erwartet: `heard.slice(heardBefore)` enthält `first` nicht (kein
   weiterer Aufruf mit der alten Textur), und
   `messageOf(await settleWithin(store.getAsync('a', 'texture')))` ist
   `'TextureStore: getAsync("a", "texture") failed at the image step: "b.png"'` (Muster `imageFailed`,
   `:2569`).
4. `store.parse({defaultTextureClasses: [], items: {a: {imageUrl: 'c.png'}}})`,
   `const next = await settleWithin(store.getAsync('a', 'texture'));` → `next` ist definiert, nicht
   `first`, und `heard.at(-1)` ist `next`.
5. `store.dispose()`.

Rot heißt: Guide und Store gehen auseinander — Befund für den Report, nicht den Store ändern. Lädt
der Store `b.png` erst nach mehr als einer Makrotask, ein zweites `await flushMicrotasks()` vor den
Erwartungen in Schritt 3.

**B12** — `packages/twopoint5d/src/stage/StageDirector.spec.ts`, hinter dem Fall `:1177`

Charakterisierung des Disposed-Zweigs von `#show()` (`#changeUnderMasks()`, `StageDirector.ts:1499`)
beim Aufruf aus `push(…, {mask})` (`StageDirector.ts:776`), auf HEAD grün erwartet:

```ts
it('push() with a mask throws the error of a listener of OnStageAdded that disposes the director, and starts nothing', () => {
  director.setStack([a]);
  once(director, OnStageAdded, () => {
    director.dispose();
    throw new Error('added');
  });
  expect(() => director.push(b, {mask: new StageMask(c), effect: crossfade(), duration: 0.2})).toThrow('added');
  expect(director.isDisposed).toBe(true);
  expect(director.stack).toEqual([]);
  expect(director.transitions).toEqual([]);
  // the mask stage went back: another director takes it
  const other = new StageDirector();
  other.setStack([a]);
  expect(() => other.setMask(a, new StageMask(c))).not.toThrow();
  other.dispose();
});
```

Wirft `push()` auf HEAD eine andere Form (etwa einen `AggregateError` mit anderer Meldung), hält der
Test diese Form fest, und der Report nennt sie — der Code bleibt.

**B13** — `packages/twopoint5d/src/vertex-objects/vertex-buffers-geometry-updates.spec.ts:1490–1510`

1. Kommentar `:1494` `// resolves the name while no route carries it` wird
   `// a name no route carries is refused, and leaves no selection behind`; Titel `:1490` bleibt.
2. Neuer Fall hinter `:1510` (vor dem Fall `:1533`, der den Detach hält), auf HEAD grün erwartet:

   ```ts
   test('a usage selection made before a pool was attached takes in the buffers of that pool afterwards', () => {
     const geometry = new InstancedVertexObjectGeometry<MyInstancedVO, MyBaseVO>(instancedDesc, 10, baseDesc, 1);
     geometry.instancedPool.createVO();
     // the static color, foo and bar of the instanced pool and position of the base make the
     // selection no empty one, so it is cached
     geometry.touch({static: true});
     geometry.update();

     const pool = geometry.attachInstancedPool('extra', extraDesc);
     pool.createVO();
     geometry.update();
     uploaded(geometry, 'quux');
     const buffer = bufferInSlot(geometry, 'quux')!;
     const version = buffer.version;

     geometry.touch({static: true});
     geometry.update();

     expect(buffer.version).toBeGreaterThan(version);
   });
   ```

### Browser-Tests

**B7** — `packages/twopoint5d-testing/test/display-constructor.test.js:139–142`

```js
// Reflect.construct hands the constructor what it refuses, past the checker
const withNull = () => Reflect.construct(Display, [null]);
const withPlainObject = () => Reflect.construct(Display, [{}]);
```

statt der zwei Zeilen mit Cast und `@ts-expect-error` samt ihren Kommentaren; die Assertions
`:144–148` bleiben. Der Typecheck des Testpakets prüft es (die nicht generische Überladung von
`Reflect.construct` nimmt `ArrayLike<any>`).

**B8** — `packages/twopoint5d-testing/test/texture-dynamic-atlas.test.js:418`

```js
expect(Array.from(data.subarray(i * 4, i * 4 + 4)), `pixel ${i}`).to.deep.equal([...color, 255]);
```

statt der Liste aus vier Indexzugriffen; Message und Erwartung bleiben. Kein Lesen per Index, und
ein Lesen hinter dem Ende fällt als kürzere Liste mit Diff auf (Regel `docs/architecture.md:640–641`).

## Abgleich (Zug 0, 2026-12-10, gegen HEAD `707062d9`)

| Eintrag | Quelle (Reviewer von) | Stand an HEAD |
| --- | --- | --- |
| B1 | 1b | `selectAdvisories.mjs:51–58` unverändert (`advisory` aus `Object.values()`, Annotationen `:53`, `:55`) |
| B2 | 1c | `installGitHooks.mjs:17–24` `--is-inside-work-tree`, `:37` unverändert; Spec ohne Fall für ein Unterverzeichnis |
| B3 | 1c | `installGitHooks.mjs:41–45` setzt ohne Meldung; `--git-path hooks` folgt einem globalen `core.hooksPath` (Probe mit Git 2.56.1) → Weg im Detail berichtigt |
| B4 | 15 | `handRolledGuides.test.mjs:18` `block?.info ?? ''` unverändert; `markdownFences.mjs:35` »untrimmed« |
| B5 | 13 | `librarySideEffects.test.mjs:33–44` ohne `ModuleDeclaration`, `:52` zählt `ImportDeclaration` immer als Deklaration; Build-Module ohne bare Import und Namespace (grep) |
| B6 | 8 | `FeatureSprites.ts:512–526` `#warnFull()` ohne Picker, `MAX_SPRITES_PER_MESH` `:28` |
| B7 | 1d | `display-constructor.test.js:139–142` Cast und `@ts-expect-error` |
| B8 | 1d | `texture-dynamic-atlas.test.js:418` vier Indexzugriffe in `data` |
| B9 | 4 | `ParticleEmitter.spec.ts:536–555` Wall-Clock-Test; `ParticleEmitter.ts:13`, `:81`, Aufruf `:715` einmal je `#sort()` (`:767`) |
| B10 | 4 | `PickRegistry.ts:467–468` (`current === undefined`) ungetestet; Nachbarfall `PickRegistry.spec.ts:699` |
| B11 | 5 | `docs/textures.md:564–569` unverändert; Store-Fälle zum Bildfehler `TextureStore.spec.ts:2571`, `:2730`, keiner mit Wechsel und `on()` |
| B12 | 10b | `StageDirector.ts:572–619` `#show()`, `push()` `:736–788`; kein Fall `push(…, {mask})` mit entsorgendem Listener (Nachbarn `:1034`, `:1177`) |
| B13 | 17 | Test `:1490–1510`, Kommentar `:1494`, Detach-Fall `:1533` unverändert |

Offene `Folgen:` im Plan: keine (Paket 21 `—`, alle früheren verteilt). »Offene Befunde« leer
angetroffen. Beobachtung aus Paket 21 (»TSDoc der Option `anchors` … nennen ungleichmäßig werdende
Anker nicht«, `paket-21.md` »Urteil des Reviewers«) geprüft: `CameraFlight.ts:27–35` sagt nicht,
dass ein im Flug ungleichmäßig skalierter Anker mit dem Mittel seiner drei Achsen zählt
(`#readAnchors()` `:428`, Kommentar dort; `docs/stages.md:959–966` sagt es). Vorbestehend:
`git show 5ae68bb9:packages/twopoint5d/src/stage/CameraFlight.ts` Z. 408–409 rechnet schon so, Z.
27–29 nennt es nicht; der CHANGELOG braucht nichts (keine Änderung). Andere Ursache als dieses Paket
(Text, nicht Code oder Spec) → nicht ins Paket; in »Offene Befunde« mit `→ Audit` nach der
Entscheidung zu Paket 21 (»was es selbst hinterlässt, geht ohne weitere Runde ins Audit«).

## Findings im Volltext

Keine Audit-Findings. Die Einträge sind kleine Befunde der Reviewer aus den Paketdateien der
genannten Pakete, gesammelt und abgeglichen in `docs/remediation/paket-21.md`, Abschnitt
»Abgeteilt: Paket 21b (B1–B13)« (gegen `8a8812cf`); ihr Wortlaut und Weg steht oben unter
»Vorgehen«.

## Urteil des Reviewers (Zug 3, `paket-21b.review-0.json`)

Freigegeben. Erfüllung:

| Eintrag | Urteil | Fundstelle (nach `071f487a`) |
| --- | --- | --- |
| B1 | behoben | `scripts/ci/auditInstalledDependencies/selectAdvisories.mjs:25`, `:61` |
| B2 | behoben | `scripts/ci/installGitHooks.mjs:25`, `:69`; Test `installGitHooks.test.mjs:79` |
| B3 | behoben | `scripts/ci/installGitHooks.mjs:52`, `:76–89`; vier Tests im Spec |
| B4 | behoben | `scripts/catalog/handRolledGuides.test.mjs:18` |
| B5 | behoben | `scripts/sideEffects/librarySideEffects.test.mjs:46`, `:56`, `describe` am Dateiende |
| B6 | behoben | `packages/twopoint5d/src/sprites/FeatureSprites/FeatureSprites.ts:523–531`, Test `FeatureSprites.spec.ts:135` |
| B7 | behoben | `packages/twopoint5d-testing/test/display-constructor.test.js:139–141` |
| B8 | behoben | `packages/twopoint5d-testing/test/texture-dynamic-atlas.test.js:418` |
| B9 | behoben | `packages/twopoint5d/src/particles/ParticleEmitter.spec.ts:12`, `:546` |
| B10 | behoben | `packages/twopoint5d/src/picking/PickRegistry.spec.ts:714` |
| B11 | behoben | `packages/twopoint5d/src/texture/TextureStore.spec.ts:2745` |
| B12 | behoben | `packages/twopoint5d/src/stage/StageDirector.spec.ts:1192` |
| B13 | behoben | `packages/twopoint5d/src/vertex-objects/vertex-buffers-geometry-updates.spec.ts:1494`, `:1512` |

Abweichungen des Implementierers, vom Reviewer in der Sache bestätigt: Test der Picker-Warnung mit
gemocktem `createVO`/`capacity` (beide Seiten von 2^23); `ownHooks()` per `statSync` (verlinkte
Hooks, toter Link fällt mit `throwIfNoEntry: false` heraus); Regeltext `sideEffects` in
`AGENTS.md` und `docs/architecture.md` §6.

Kleine Befunde (keine Runde; nach der Entscheidung zu Paket 21 ins Audit, als `Folgen:` im Plan):

1. `AGENTS.md:163–165` — »outside any declaration — an import of a module alone (…) counts as one —«: »one« lässt sich auf »declaration« beziehen.
2. `scripts/ci/installGitHooks.mjs:76–84` — ein wirksamer Wert aus der Worktree-Config wird als »from the global or system Git config« gemeldet und gilt weiter; ebenso meldet ein globaler `core.hooksPath = .githooks` »stay off« (Folge, vom Implementierer gemeldet).
3. `scripts/ci/installGitHooks.mjs:59` — `ownHooks()` nennt auch nicht ausführbare Dateien.
4. Commit-Message »instead of timing them« nennt den Vorzustand — in der Commit-Message nach den Konventionen erlaubt, bleibt.

Nebenbefunde des Implementierers (vorbestehend, `707062d9`): `texture-dynamic-atlas.test.js:364–365`
(Pixel per Index), `:439–440`/`:451–452` (doppelte `instanceOf`-Prüfung) → »Offene Befunde«, `→ Audit`.
