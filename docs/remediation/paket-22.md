# Paket 22 — Abschluss: Git-Hook-Meldungen und letzte Reste aus 21/21b

Gehört zu `./remediation-plan.md`. Dort stehen Marke, Hash und der Stand des Laufs, hier die
Einzelheiten dieses Pakets. Bei Widerspruch gilt der Plan.

- Findings: — (Folgen aus Paket 21b und Paket 1d, Nebenbefund aus Paket 21; keine Audit-ID)
- Folge von: Paket 21b (Hook-Installer, `AGENTS.md`), Paket 1d (Browser-Tests, in Zug 0 berichtigt:
  die Einträge zu `texture-dynamic-atlas.test.js` stammen aus `778c4634`)
- Ziel: `installGitHooks.mjs` ordnet jeden `core.hooksPath` nach der Ebene der Git-Config ein, aus
  der er stammt, und nennt nur Hooks, die Git ausführt; `AGENTS.md` und `docs/architecture.md`
  sagen eindeutig, dass ein Import eines Moduls allein als Anweisung zählt, die beim Laden läuft;
  die TSDoc von `anchors` nennt das Mittel der drei Achsen; die Browser-Tests lesen Pixel über
  `valueAt()` und prüfen jede Ablehnung einmal.
- Modell: mittlere Stufe
- Effort: low
- Dateien: `scripts/ci/installGitHooks.mjs`, `scripts/ci/installGitHooks/installGitHooks.test.mjs`,
  `AGENTS.md` (`:163–167`), `docs/architecture.md` (`:132–139`, `:690–694`),
  `packages/twopoint5d/src/stage/CameraFlight.ts` (`:33–34`, nur TSDoc),
  `packages/twopoint5d-testing/test/texture-dynamic-atlas.test.js` (`:4–12`, `:364–365`, `:440`,
  `:452`), `packages/twopoint5d-testing/test/harness-pixels.test.js` (`:72`, `:85`)
- Verify: `pnpm run ci`
- Commit: `fix: let the hook installer weigh a core.hooksPath by the scope it comes from and name only hooks Git runs, state plainly that an import of a module alone runs as its module loads, name the mean scale of uneven anchors in the TSDoc of a flight, and read pixels through valueAt() and check each refusal once in the browser tests`
- Abschlussregel (Plan, Entscheidung zu Paket 22): kleine Befunde des Reviewers zu diesem Paket werden
  im Paket selbst erledigt — eine Runde der Fehlerkette —, nicht als `Folgen:` weitergereicht; ein
  Nebenbefund, der hier noch auffällt, geht ins Audit.
- Verlauf:
  - 2026-12-10 Zug 0: Detailplan steht · gegen HEAD `071f487a` · Folge `installGitHooks.mjs:76–84`
    unverändert (jetzt `:73–98`), Worktree-, Kommandozeilen- und globaler `.githooks`-Fall mit Git
    2.56.1 nachgestellt · Folge `:59` unverändert (jetzt `:58`), Git überspringt nicht ausführbare
    Hooks (nachgestellt) · `AGENTS.md:163–165` unverändert, dazu Symptom gleicher Herkunft
    `docs/architecture.md:692–694` · TSDoc `CameraFlight.ts:27–35` unverändert ·
    `texture-dynamic-atlas.test.js:364–365`, `:439–440`, `:451–452` unverändert, Herkunft berichtigt
    (`778c4634`, Paket 1d), dazu Symptom `harness-pixels.test.js:71–72`, `:84–85` (derselbe Commit) ·
    keine weiteren offenen `Folgen:`, »Offene Befunde« leer · Restplan: letztes Paket
  - 2026-12-10 Zug 1: Implementierer beauftragt, Modell sonnet (mittlere Stufe), Effort low, Report `paket-22.impl-0.json`
  - 2026-12-10 Zug 2: FERTIG · 7 Dateien geändert (`installGitHooks.mjs` samt Spec, `AGENTS.md`, `docs/architecture.md`, `CameraFlight.ts`, `texture-dynamic-atlas.test.js`, `harness-pixels.test.js`) · Regressionstests vor dem Fix rot (14/10/4) · Arbeitsbaum schmutzig · Verify `pnpm run ci` exit=0 (`paket-22.verify.log`)
  - 2026-12-10 Zug 3: Reviewer sonnet/medium · alle Einträge erfüllt · wichtig: `installGitHooks.mjs:46–49` leerer `core.hooksPath` (getrimmte Ausgabe ohne Tab → Scope/Wert falsch, kein lokales Setzen bei leerem globalem/Kommandozeilenwert) · klein: Kopfkommentar `:7–10` »or else« · Diff `paket-22.diff`
  - 2026-12-10 Zug 4 Runde 1: wichtig + klein (Abschlussregel) per Resume an Implementierer (session 7cb56572), Report `paket-22.impl-1.json`
  - 2026-12-10 Zug 4 Runde 1 zurück: FERTIG · `installGitHooks.mjs` liest mit `-z`, leer global/system → lokal setzen still, leer Kommandozeile → zählt nicht, leer local/worktree → bleibt, gemeldet · 3 neue Tests vor dem Fix rot (17/14/3) · Verify exit=0 (`paket-22.verify-1.log`) · Nachreview (`paket-22.review-1.json`, Diff `paket-22-1.diff`): beide Befunde behoben, nichts Neues
  - 2026-12-10 Zug 5: committet `60a3a82e`, Verify `paket-22.verify-1.log` exit=0

## Urteil des Reviewers

- Vorgehen 1 (Worktree-Wert, Kommandozeilenwert, globales `.githooks`, nur ausführbare Hooks): behoben — `scripts/ci/installGitHooks.mjs` `lastingHooksPath()`, `isOurs`, `runsAsHook`, `ownHooks()`; Spec `installGitHooks.test.mjs` ab dem Fall zur Worktree-Config
- leerer `core.hooksPath` (wichtig, Runde 1): behoben — Lesen mit `-z`, drei Specs zu leeren Werten
- Vorgehen 2 Doku Installer: behoben — `docs/architecture.md:134–139`
- Vorgehen 3 »counts as one«: behoben — `AGENTS.md:163–167`, `docs/architecture.md:692–695`
- Vorgehen 4 TSDoc `anchors`: behoben — `CameraFlight.ts:33–34`, deckt sich mit `#readAnchors()`
- Vorgehen 5 Pixel über `valueAt()` und doppelte `instanceOf`: behoben — `texture-dynamic-atlas.test.js` (Import, `alphaAt`/`redAt`, um `:440`/`:450`), `harness-pixels.test.js` (um `:71`/`:84`)
- klein Kopfkommentar »or else«: behoben in Runde 1
- offene kleine Befunde: keine

## Regeln für den Implementierer

1. Englisch, wie die Dateien. Wo unten ein Wortlaut, ein Name oder eine Meldung steht, gilt er
   wörtlich.
2. Keine Finding- oder Paketkennung in Code, Kommentar, Testname oder Commit-Message. Kein Satz über
   den Vorzustand in Code, Kommentar oder Doku (Abschnitt »Konventionen« im Plan).
3. Bugfix mit Regressionstest (nur der Hook-Installer): erst die vier neuen Tests, rot sehen, den roten
   Lauf mit Kommando und Ausgabe in den Report, dann der Fix. Kommando:
   `node --test scripts/ci/installGitHooks/installGitHooks.test.mjs`.
4. Kein CHANGELOG: nichts davon ändert die öffentliche Fläche der Library (ein Repo-Skript, Doku,
   TSDoc ohne Verhaltensänderung, Tests).
5. Skript und Spec laufen unter der strikten Root-Config mit `noImplicitAny`
   (`scripts/tsconfig.json`): Parameter und nicht ableitbare Variablen tragen JSDoc-Typen, kein
   `any`, kein `@ts-*`. Browser-Tests folgen `docs/architecture.md:631–643` (`assert.exists`/
   `assert.instanceOf` statt Cast, Pixel über `valueAt()`).
6. Zeilennummern sind die von HEAD `071f487a`. Nach den Änderungen `pnpm exec biome check --write`
   auf die geänderten `.mjs`/`.ts`/`.js`-Dateien; Markdown formatiert Biome nicht.

## Vorgehen

### 1. Hook-Installer — `core.hooksPath` nach seiner Ebene einordnen

Hintergrund, in Zug 0 mit Git 2.56.1 nachgestellt (Scratchpad, leere globale Config,
`GIT_CONFIG_NOSYSTEM=1`):

- Git liest die Ebenen in der Reihenfolge `system`, `global`, `local`, `worktree`, `command`; der
  letzte Wert gilt. Ein Wert aus `config.worktree` (`extensions.worktreeConfig`, `git config
  --worktree`) schlägt also einen lokalen: setzt das Skript dort `--local core.hooksPath .githooks`,
  bleibt der Worktree-Wert wirksam (`git config --show-scope --get core.hooksPath` → `worktree\twt-hooks`
  auch nach dem Setzen). Heute setzt das Skript den lokalen Wert trotzdem und meldet »takes the place
  of … from the global or system Git config« — beides falsch.
- Ein Wert der Kommandozeile (`git -c`, `GIT_CONFIG_COUNT`/`GIT_CONFIG_KEY_0`/`GIT_CONFIG_VALUE_0`),
  den der Prozess erbt, der `pnpm install` fährt, sieht `git config --get` ebenso; heute wird er
  gleichfalls als globaler oder System-Wert gemeldet. Er gilt nur für diesen einen Prozess.
- Ein globaler `core.hooksPath = .githooks` ist relativ und gilt von der Wurzel des Work Trees aus,
  also dieselben Hooks; heute meldet das Skript ihn als abgeschaltet.
- `git config --show-scope --type=path --get-all core.hooksPath` gibt je Wert eine Zeile
  `<scope>\t<value>` in Lesereihenfolge (Exit 1, wenn keiner gesetzt ist); `--type=path` erweitert
  `~/` wie Git selbst (`~/g` → `/home/…/g`), ein absoluter oder relativer Pfad bleibt, wie er ist.
- Git führt einen Hook nur aus, wenn `access(X_OK)` gelingt; eine Datei ohne x-Bit in `.git/hooks`
  überspringt es mit dem Hinweis »hook was ignored because it's not set as executable«. `ownHooks()`
  nennt heute auch solche Dateien.

**1a. Regressionstests zuerst**, in `scripts/ci/installGitHooks/installGitHooks.test.mjs`.

Die Hilfsfunktion `install` (`:40`) bekommt einen zweiten optionalen Parameter für Variablen, die nur
der Lauf des Skripts sieht:

```js
const install = (cwd = dir, /** @type {NodeJS.ProcessEnv} */ extra = {}) =>
  spawnSync(process.execPath, [script], {cwd, env: {...env, ...extra}, encoding: 'utf8', timeout: 10_000});
```

Vier neue Fälle unter `describe('installGitHooks.mjs')`, hinter dem letzten bestehenden
(`says nothing on stderr of the samples, …`, `:117–128`), in dieser Reihenfolge und mit genau diesen
Namen:

```js
  it("leaves a core.hooksPath of the worktree's config as it is, sets no local one, and names it", () => {
    git('init', '-q');
    git('config', 'extensions.worktreeConfig', 'true');
    git('config', '--worktree', 'core.hooksPath', 'worktree-hooks');
    const {status, stdout, stderr} = install();
    assert.equal(status, 0, stderr);
    assert.equal(stdout, '');
    assert.match(stderr, /"worktree-hooks" in the worktree Git config/);
    assert.match(stderr, /git config --worktree core\.hooksPath \.githooks/);
    // status 1: the key is not set, and a local value would not win over the worktree's anyway
    assert.equal(spawnSync('git', ['config', '--local', '--get', 'core.hooksPath'], {cwd: dir, env, encoding: 'utf8'}).status, 1);
  });

  it('says nothing on stderr of a global core.hooksPath that is .githooks as well', () => {
    fs.writeFileSync(globalConfig, '[core]\n\thooksPath = .githooks\n');
    git('init', '-q');
    const {status, stderr} = install();
    assert.equal(status, 0, stderr);
    assert.equal(hooksPath(), '.githooks');
    assert.equal(stderr, '');
  });

  it('counts no core.hooksPath of the command line that runs the install, which holds for that run alone', () => {
    git('init', '-q');
    const {status, stderr} = install(dir, {
      GIT_CONFIG_COUNT: '1',
      GIT_CONFIG_KEY_0: 'core.hooksPath',
      GIT_CONFIG_VALUE_0: path.join(dir, 'run-hooks'),
    });
    assert.equal(status, 0, stderr);
    assert.equal(hooksPath(), '.githooks');
    assert.equal(stderr, '');
  });

  it('says nothing on stderr of a file in .git/hooks that is not executable, which Git passes over', () => {
    git('init', '-q');
    fs.writeFileSync(path.join(dir, '.git', 'hooks', 'pre-commit'), '#!/bin/sh\nexit 0\n', {mode: 0o644});
    const {status, stderr} = install();
    assert.equal(status, 0, stderr);
    assert.equal(hooksPath(), '.githooks');
    assert.equal(stderr, '');
  });
```

Erwartet rot gegen `071f487a`, alle vier: (1) `stdout` ist »core.hooksPath set to .githooks«, der
lokale Wert gesetzt; (2) `stderr` meldet »takes the place of ".githooks"«; (3) `stderr` meldet »takes
the place of "…/run-hooks"«; (4) `stderr` nennt `pre-commit`. Ist einer grün, ist das ein Befund für
den Report, kein Anlass, den Test zu ändern. Die neun bestehenden Fälle bleiben unverändert und grün.

**1b. Fix** in `scripts/ci/installGitHooks.mjs`. Die Funktionen `topOfWorkTree()` (`:23–31`) und
`git` (`:20–21`) bleiben. Es ändern sich:

1. Kopfkommentar `:5–7` (»// is not. Where it sets core.hooksPath, … left out.«) wird ersetzt durch
   diese sechs Zeilen; `:1–4` und `:8–12` bleiben:

   ```js
   // is not. A core.hooksPath of the repository's or the worktree's own config stays as it is, named
   // on stderr where it is not .githooks; one of the command line that runs the install holds for
   // that run alone and counts for nothing. Where it sets core.hooksPath, it names on stderr the
   // hooks this switches off: those of a core.hooksPath of the global or system config that is not
   // .githooks, or else those Git runs in the repository's own .git/hooks — executable, no sample,
   // no copy of a hook of .githooks/.
   ```

2. `hooksPath(...scope)` (`:33–46`, samt JSDoc) wird ersetzt durch `lastingHooksPath()` und `isOurs`:

   ```js
   /**
    * The core.hooksPath that lasts beyond this run, read as Git reads a path (`~/` expanded), with
    * the scope of the Git config it comes from — `system`, `global`, `local` or `worktree`, as
    * `git config --show-scope` names them; `undefined` where none is set. A value of the command
    * line (`git -c`, GIT_CONFIG_COUNT) comes from the process that runs the install, holds for that
    * process alone, and is left out.
    */
   function lastingHooksPath() {
     try {
       // every value with its scope, in the order Git reads them: the last one wins
       const lines = git('config', '--show-scope', '--type=path', '--get-all', 'core.hooksPath').split('\n');
       const last = lines.filter((line) => !line.startsWith('command\t')).at(-1);
       if (last === undefined) return undefined;
       const tab = last.indexOf('\t');
       return {scope: last.slice(0, tab), value: last.slice(tab + 1)};
     } catch (error) {
       // `git config --get-all` exits with 1 for a key that is not set
       if (/** @type {{status?: number}} */ (error).status === 1) return undefined;
       throw error;
     }
   }

   /**
    * Whether `value`, a core.hooksPath, is the .githooks/ of this work tree: Git takes a relative
    * path from the top of the work tree, which is the current directory here.
    * @param {string} value
    */
   const isOurs = (value) => path.resolve(value) === path.resolve(HOOKS_PATH);
   ```

3. Neu vor `ownHooks()`:

   ```js
   /**
    * Whether Git runs `file` as a hook: an executable file, or a link to one. Git asks access() for
    * X_OK and passes over a hook that is not executable.
    * @param {string} file
    */
   function runsAsHook(file) {
     try {
       fs.accessSync(file, fs.constants.X_OK);
       return fs.statSync(file).isFile();
     } catch {
       // no such file, a link to nothing, or a file that is not executable
       return false;
     }
   }
   ```

4. `ownHooks()` (`:48–64`): JSDoc und erster Filter werden

   ```js
   /**
    * The hooks in the repository's own hooks directory that a core.hooksPath switches off: those Git
    * runs there — no sample, which runs never, nothing that is not executable — and no copy of a hook
    * of .githooks/, which runs on from there.
    */
   ```

   und `.filter((name) => !name.endsWith('.sample') && runsAsHook(path.join(hooksDir, name)))` an der
   Stelle von `:57–58` (der Kommentar »statSync follows a link …« fällt weg, `runsAsHook` folgt Links
   über `accessSync`/`statSync` ebenso). Der zweite Filter (Kopie eines Hooks aus `.githooks/`) bleibt.

5. Der `try`-Block des letzten `else` (`:73–95`) wird, der `catch` `:96–98` bleibt:

   ```js
     try {
       const lasting = lastingHooksPath();
       if (lasting === undefined || lasting.scope === 'global' || lasting.scope === 'system') {
         // none of the checkout's own: the local value takes the place of the one set, or of .git/hooks
         const own = lasting === undefined ? ownHooks() : undefined;
         git('config', '--local', 'core.hooksPath', HOOKS_PATH);
         console.log(`installGitHooks: core.hooksPath set to ${HOOKS_PATH}`);
         if (lasting !== undefined && !isOurs(lasting.value)) {
           console.error(
             `installGitHooks: the local core.hooksPath takes the place of ${JSON.stringify(lasting.value)} from the ${lasting.scope} Git config, so the hooks there stay off in this repository`,
           );
         } else if (own !== undefined && own.names.length > 0) {
           console.error(
             `installGitHooks: core.hooksPath switches off the hooks in ${own.hooksDir}: ${own.names.join(', ')} — move them to ${HOOKS_PATH}/ to keep them`,
           );
         }
       } else if (!isOurs(lasting.value)) {
         // the checkout's own value stays, and a local one would not win over one of the worktree
         console.error(
           `installGitHooks: core.hooksPath is ${JSON.stringify(lasting.value)} in the ${lasting.scope} Git config, so the hooks under ${HOOKS_PATH} stay off; ` +
             `run git config --${lasting.scope} core.hooksPath ${HOOKS_PATH} to use them`,
         );
       }
     } catch (error) {
   ```

   Damit gilt: kein Wert oder einer aus `global`/`system` → lokal setzen, melden wie bisher, aber ein
   globaler oder System-Wert, der `.githooks` ist, wird nicht gemeldet; ein Wert aus `local` oder
   `worktree` → nichts setzen, melden, wenn er nicht `.githooks` ist (der bestehende Test `leaves
   another hooks path alone and names it` passt weiter auf `/"custom-hooks"/`; ein lokales
   `.githooks/` mit Schrägstrich zählt jetzt ebenfalls als `.githooks`). Exit bleibt 0.

### 2. Doku zum Hook-Installer — `docs/architecture.md:132–139`

Der Absatz sagt »leaves another local value as it is«; das Skript lässt jetzt auch einen Wert der
Worktree-Config stehen. Ab »a Git work tree, leaves another local value …« (`:134`) bis zum
Absatzende (`:139`) wird es (Breite ≤ 90 wie der Absatz, gemessen in Zug 0):

```markdown
a Git work tree, leaves a value of the repository's or the worktree's own config as it
is, and names on stderr the hooks this switches off — hooks of one's own in `.git/hooks`,
or a global `core.hooksPath`. `.githooks/` also holds the four hooks of Git LFS, because
`.gitattributes` sends `*.xcf` through LFS and `core.hooksPath` switches `.git/hooks` off.
The relative path holds for every worktree and every checkout: on a branch or commit
without `.githooks/` no hook runs at all, the `pre-push` of LFS included.
```

`:130–133` bleiben. `AGENTS.md:33–39` bleibt: »unless the checkout sets another hooks path« deckt
lokale und Worktree-Config, und die Liste dessen, was gemeldet wird, stimmt weiter.

### 3. Regel »Code that runs as a module loads« — `AGENTS.md:163–167`, `docs/architecture.md:692–694`

Der Einschub »— an import of a module alone (`import './x.js'`) counts as one —« lässt »one« auf
»declaration« beziehen; `docs/architecture.md` hat denselben Einschub als »…, an import of a module
alone (`import './x.js'`) included:«. Beide bekommen den Satz ohne Einschub und einen eigenen Satz
dahinter.

- `AGENTS.md:163–167` (bis »… and the statement with it.«) wird; ab `:168`
  (»`scripts/sideEffects/librarySideEffects.test.mjs` fails on …«) bleibt alles:

  ```markdown
  - **Code that runs as a module loads.** A statement at the top level of a module under
    `packages/twopoint5d/src`, outside any declaration, needs the module in `sideEffects` of
    `packages/twopoint5d/package.json` as `**/<dir>/<Module>.js`: a bundler leaves out a module
    none of whose exports a bundle uses, and the statement with it. An import of a module alone
    (`import './x.js'`) is such a statement, since it runs that module.
  ```

- `docs/architecture.md:692–694` (von »`sideEffects` of `packages/twopoint5d/package.json` to those
  …« bis »… no entry beside them. An entry«) wird; `:695` (»names a module where it matches …«) und
  alles danach bleibt:

  ```markdown
    `sideEffects` of `packages/twopoint5d/package.json` to those that run a statement at their
    top level, outside any declaration: each of them named, no entry beside them. An import of
    a module alone (`import './x.js'`) is such a statement, since it runs that module. An entry
  ```

### 4. TSDoc der Option `anchors` — `packages/twopoint5d/src/stage/CameraFlight.ts:33–34`

`#readAnchors()` (`:452–455`) rechnet eine Skala, die im Flug ungleichmäßig wird, mit dem Mittel ihrer
drei Achsen; `docs/stages.md:965–966` sagt das, die TSDoc nicht. Zeile `:34`
(»   * flight warns once. Default: the two worlds share their coordinates.«) wird zu diesen zwei Zeilen
(`:27–33` bleiben):

```ts
   * flight warns once. Where the scale between them becomes uneven in the flight, the mean of its
   * three axes counts. Default: the two worlds share their coordinates.
```

Kein CHANGELOG, kein Guide (der sagt es schon), keine Verhaltensänderung.

### 5. Browser-Tests — Pixel über `valueAt()`, jede Ablehnung einmal geprüft

`packages/twopoint5d-testing/test/texture-dynamic-atlas.test.js`:

1. Import `:4–12`: `valueAt,` als letzter Name hinter `spawnSprite,`.
2. `:364–365`:

   ```js
       const alphaAt = (/** @type {number} */ x, /** @type {number} */ y) => valueAt(data, (y * 16 + x) * 4 + 3);
       const redAt = (/** @type {number} */ x, /** @type {number} */ y) => valueAt(data, (y * 16 + x) * 4);
   ```

   (Muster wie `text-bitmap-font.test.js:29`.)
3. `:440` (`expect(refused, 'add() of a broken image without a size throws').to.be.an.instanceOf(Error);`)
   und `:452` (`expect(error, 'add() of a broken image throws').to.be.an.instanceOf(Error);`) fallen
   weg; das `assert.instanceOf` darüber prüft dasselbe mit derselben Message und verengt den Typ für
   `refused.name`/`error.name`.

`packages/twopoint5d-testing/test/harness-pixels.test.js`:

4. `:72` und `:85` (`expect(thrown, 'the rejection').to.be.instanceOf(Error);`) fallen weg; das
   `assert.instanceOf(thrown, Error, 'the rejection')` in `:71` bzw. `:84` bleibt. `expect` bleibt
   importiert (`:73` und folgende).

Kein Testtitel ändert sich, keine Assertion fällt außer den doppelten.

## Abgleich (Zug 0, 2026-12-10, gegen HEAD `071f487a`)

| Eintrag | Quelle | Stand an HEAD | Einordnung |
| --- | --- | --- | --- |
| Worktree-/globaler Wert falsch gemeldet | Folge, Reviewer 21b (klein 2) | `installGitHooks.mjs:73–98`: `hooksPath('--local')`, sonst `hooksPath()` ohne Ebene, Meldung »from the global or system Git config«; Worktree- und Kommandozeilenwert mit Git 2.56.1 nachgestellt | Folge von 21b, im Paket; Kommandozeilenwert = dieselbe Ursache (jeder nicht lokale Wert gilt als global/System), mitgenommen |
| nicht ausführbare Hooks genannt | Folge, Reviewer 21b (klein 3) | `installGitHooks.mjs:58` `statSync(…).isFile()` ohne x-Bit; Git überspringt sie (nachgestellt, Hinweis »nicht als ausführbar eingestellt«) | Folge von 21b, im Paket |
| »counts as one« mehrdeutig | Folge, Reviewer 21b (klein 1) | `AGENTS.md:163–165` unverändert; derselbe Einschub als »… included« in `docs/architecture.md:692–694` (Paket 21b, `git show 707062d9:docs/architecture.md` hat ihn nicht) | Folge von 21b, beide Stellen im Paket |
| TSDoc `anchors` ohne Mittel der Achsen | Nebenbefund aus 21 | `CameraFlight.ts:27–35` unverändert, `#readAnchors()` `:452–455`, `docs/stages.md:965–966` | vorbestehend (`5ae68bb9`), im Paket nach der Entscheidung zu Paket 22 |
| Pixel per Index | Nebenbefund aus 21b | `texture-dynamic-atlas.test.js:364–365` unverändert | berichtigt: `git blame` → `778c4634` (Paket 1d) hat die Zeilen typisiert und beim Index belassen, während es die Regel »Pixel über `valueAt()`« einführte (`git show 778c4634:AGENTS.md:312`); Symptom von 1d statt vorbestehend, im Paket |
| doppelte `instanceOf`-Prüfung | Nebenbefund aus 21b | `texture-dynamic-atlas.test.js:439–440`, `:451–452` unverändert | berichtigt: das `assert.instanceOf` kam mit `778c4634` (Paket 1d) über das bestehende `expect` (`5ae68bb9`: nur `expect`); Folge von 1d statt vorbestehend, im Paket |
| dasselbe in `harness-pixels.test.js` | neu in Zug 0 gefunden | `:71–72`, `:84–85`: `assert.instanceOf` aus `778c4634`, `expect(…).to.be.instanceOf` aus `d3ac1326` (vor dem Lauf) | Symptom derselben Ursache (Paket 1d), im Paket; eine Suche nach `assert.instanceOf(x, …)` mit `expect(x…)…instanceOf` in den drei Folgezeilen über `test/*.js` und `test/helpers/*.js` findet nur diese vier Paare |

Weitere Pixel-Indexzugriffe in den Browser-Tests: keine (`grep -nE '(data|pixels|texels|bytes)\[[^]]'`
über `test/`; einzig `helpers/fixtures.js:634` schreibt einen Texel, liest keinen Pixel).

Generationsregel: Paket 22 ist Folge von 21b, das Folge von 1c ist (Hook-Installer) — dritte
Generation. Die Entscheidung zu Paket 22 im Plan nimmt genau diese Folgen in den Lauf und schließt die
Kette mit diesem Paket ab; das ist ihre Anwendung, keine neue Frage. Der Weg von 1c (lokaler
`core.hooksPath` über `prepare`) steht nicht in Frage: die Folgen betreffen, welcher Wert gemeldet
wird, nicht, ob gesetzt wird.

Offene `Folgen:` im Plan außer denen aus 21b: keine (alle früheren Pakete `—`/`keine` oder verteilt).
»Offene Befunde« leer angetroffen. Restplan: Paket 22 ist das letzte offene Paket, nichts umzusortieren.

## Findings im Volltext

Keine Audit-Findings. Die Einträge im Wortlaut ihrer Quellen:

- Reviewer 21b, klein 1 (`paket-21b.md` »Urteil des Reviewers«): »`AGENTS.md:163–165` — »outside any
  declaration — an import of a module alone (…) counts as one —«: »one« lässt sich auf »declaration«
  beziehen.«
- Reviewer 21b, klein 2: »`scripts/ci/installGitHooks.mjs:76–84` — ein wirksamer Wert aus der
  Worktree-Config wird als »from the global or system Git config« gemeldet und gilt weiter; ebenso
  meldet ein globaler `core.hooksPath = .githooks` »stay off« (Folge, vom Implementierer gemeldet).«
- Reviewer 21b, klein 3: »`scripts/ci/installGitHooks.mjs:59` — `ownHooks()` nennt auch nicht
  ausführbare Dateien.«
- Nebenbefund aus 21 (Plan, Paket 22): »`packages/twopoint5d/src/stage/CameraFlight.ts:27–35` — TSDoc
  der Option `anchors` sagt nicht, dass ein Anker, der im Flug ungleichmäßig skaliert wird, mit dem
  Mittel seiner drei Achsen zählt (`#readAnchors()` `:428` rechnet so, `docs/stages.md:959–966` sagt
  es).«
- Nebenbefund aus 21b: »`packages/twopoint5d-testing/test/texture-dynamic-atlas.test.js:364–365` —
  `alphaAt` und `redAt` lesen Pixel per Index statt über `valueAt()`, gegen die Regel »Two test
  surfaces« in `AGENTS.md`.«
- Nebenbefund aus 21b (info): »`packages/twopoint5d-testing/test/texture-dynamic-atlas.test.js:439–440`,
  `:451–452` — die `instanceOf`-Prüfung steht doppelt (`assert.instanceOf`, dann
  `expect(…).to.be.an.instanceOf`).«
