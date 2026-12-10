# Paket 1d — Strictness der Browser-Tests, Teil 1: alles außer `sprites-*` und `stage-*`

Gehört zu `./remediation-plan.md`. Dort stehen Marke, Hash und der Stand des
Laufs, hier die Einzelheiten dieses Pakets. Bei Widerspruch gilt der Plan.

- Findings: TYPE-005 (low), Teil Browser-Tests
- Ziel: `test/helpers/` und alle Testdateien außer `test/sprites-*.test.js` und `test/stage-*.test.js` bestehen `strictNullChecks` und `noImplicitAny`; eine Zwischen-tsconfig `tsconfig.strict.json` (ersetzt `tsconfig.helpers.json`) prüft genau diese Dateien mit beiden Flags, wie die Empfehlung des Audits sie vorschlägt.
- Modell: mittlere Stufe
- Effort: medium
- Dateien (alle Pfade relativ zu `packages/twopoint5d-testing/`, wo nicht anders genannt):
  - neu: `tsconfig.strict.json`
  - gelöscht: `tsconfig.helpers.json`
  - geändert: `tsconfig.json` (nur der Kommentar Z. 1–7), `package.json` (Script `typecheck`, Z. 16), `project.json` (Z. 14), `test/helpers/fixtures.js`, die 30 Testdateien der Fehlertabelle unten, `AGENTS.md` (Z. 304–306, Bullet »Two test surfaces«), `docs/architecture.md` (§2 Z. 82–90 und §6 Z. 631–639)
  - nicht anfassen: `test/sprites-*.test.js`, `test/stage-*.test.js` (Paket 1e), die sieben Testdateien dieses Teils, an denen der Checker nichts meldet, `web-test-runner.config.js`
- Kein CHANGELOG-Eintrag: `@spearwolf/twopoint5d-testing` ist `"private": true` und wird nie veröffentlicht; die Library ändert sich nicht.
- Verify: `pnpm run ci && cd packages/twopoint5d-testing && test "$(pnpm exec tsc -p tsconfig.strict.json --listFilesOnly | grep -c '/twopoint5d-testing/test/')" = 38 && test "$(pnpm exec tsc -p tsconfig.strict.json --listFilesOnly | grep -c -E '/twopoint5d-testing/test/(sprites|stage)-')" = 0`
- Commit: `test: hold the browser tests outside the sprite and stage files to strictNullChecks and noImplicitAny`
- Verlauf:
  - 2026-12-10 Zug 0: Detailplan steht · TYPE-005 (Teil Browser-Tests) unverändert: `tsconfig.json:14–15` beide Flags aus, gemessen mit `pnpm exec tsc -p tsconfig.json --strictNullChecks --noImplicitAny` 2252 Fehler in 69 Dateien, davon 941 in 31 Dateien dieses Teils (32 in `helpers/fixtures.js`), 49 der 941 aus `noUncheckedIndexedAccess` · Probe im Scratchpad: Typ an der Deklaration trägt in `it`-Callbacks, `assert.exists()`/`assert.instanceOf()` verengen in JS unter TS 7.0.2 · Folgen aus 1c (`docs/architecture.md:272–273`, `CLAUDE.md:10`) als Symptome von 1c ins neue Nachtragspaket 11, dazu `scripts/ci/compareBenchResults.mjs:121` aus »Offene Befunde« (Datei entstand in 1c, also Folge) · kein Nebenbefund übernommen · Restplan: Paket 11 hinter 1e, 1e übernimmt die Regeln dieses Pakets
  - 2026-12-10 Zug 1: Implementierer beauftragt (sonnet, effort medium), Brief `paket-1d.impl-0.brief.txt`, Report nach `paket-1d.impl-0.json`
  - 2026-12-10 Zug 2: Report FERTIG_MIT_VORBEHALT (Cast `new Display(null)` in `display-constructor.test.js:137`, neuer Export `spawnVO(pool)`), 35 Dateien geändert/neu/gelöscht, Arbeitsbaum schmutzig · Verify exit=0 (`paket-1d.verify.log`, Browser-Tests 0 Fehlschläge, Nx-Cache-Hit derselben Eingaben)
  - 2026-12-10 Zug 3: Reviewer beauftragt (sonnet, effort medium), Diff `paket-1d.diff`
  - 2026-12-10 Zug 3: Urteil — TYPE-005 (Teil Browser-Tests) behoben, keine kritischen oder wichtigen Befunde, 4 kleine (`paket-1d.review-0.json`)
  - 2026-12-10 Zug 4: keine Runde nötig
  - 2026-12-10 Zug 5: Commit 778c4634, 38 Dateien (36 geändert, `tsconfig.strict.json` neu, `tsconfig.helpers.json` gelöscht), Verify `paket-1d.verify.log` exit=0, Nebenbefunde 4 → Queue

## Vorgehen

Zuerst AGENTS.md im Repo-Root lesen (Pflicht vor dem ersten Edit), dazu den Abschnitt
»Konventionen« in `./remediation-plan.md`. Die Fehlerliste, gegen die gearbeitet wird:

```bash
cd packages/twopoint5d-testing
pnpm exec tsc -p tsconfig.strict.json            # sobald Schritt 1 steht; Ziel: exit 0
pnpm exec tsc -p tsconfig.json                   # muss weiter exit 0 bleiben
```

Vor Schritt 1 liefert `pnpm exec tsc -p tsconfig.json --strictNullChecks --noImplicitAny | grep -v -E '^test/(sprites|stage)-'`
dieselben 941 Fehler.

### 1. Konfiguration

1. **`tsconfig.strict.json` anlegen**, mit genau diesem Inhalt (Kommentartext darf umbrochen werden,
   der Inhalt nicht):

   ```jsonc
   // The browser tests under the strictness of the root config: `noImplicitAny` and
   // `strictNullChecks` on, `noUncheckedIndexedAccess` with them. A fixture variable that a
   // `beforeEach` assigns carries its type at the declaration; a value that may be missing is
   // narrowed through chai's `assert.exists()`, an index into pixels or texels goes through
   // `valueAt()` of the fixtures. test/sprites-*.test.js and test/stage-*.test.js stay at the
   // strictness of tsconfig.json.
   {
     "extends": "./tsconfig.json",
     "compilerOptions": {"noImplicitAny": true, "strictNullChecks": true},
     "include": ["test"],
     "exclude": ["test/sprites-*.test.js", "test/stage-*.test.js"]
   }
   ```

   `noUncheckedIndexedAccess` kommt aus dem Root-`tsconfig.json` und greift, sobald
   `strictNullChecks` an ist; es bleibt an — die 49 Fehler daraus gehören zum Paket (Regel R6).
   Eine neue Testdatei fällt über `include` von selbst unter die strikte Prüfung; das ist die
   Empfehlung des Audits (»für neue Testdateien beginnen«).
2. **`tsconfig.helpers.json` löschen.** `test/helpers/` liegt in `tsconfig.strict.json`.
3. **`package.json:16`:** `"typecheck": "pnpm tsc -p tsconfig.json && pnpm tsc -p tsconfig.strict.json && node ../../scripts/checkDocSnippets.mjs"`.
4. **`project.json:14`:** `"{projectRoot}/tsconfig.helpers.json"` wird `"{projectRoot}/tsconfig.strict.json"`.
5. **`tsconfig.json`, Kommentar Z. 1–7** ersetzen; die Optionen darunter bleiben unverändert (beide
   Flags weiter `false`, das schaltet erst Paket 1e um). Neuer Kommentar:

   ```jsonc
   // The tests are JavaScript, checked with `checkJs` against the types of the built library.
   // This config checks every file under test/ with `noImplicitAny` and `strictNullChecks` off;
   // tsconfig.strict.json checks all of them but test/sprites-*.test.js and test/stage-*.test.js
   // once more with both on. `types: ["mocha"]` keeps Node globals out of code that runs in the
   // browser.
   ```

### 2. Regeln für Fixtures und Tests

Geändert wird, was der Checker unter `tsconfig.strict.json` meldet, nach diesen Regeln. Eine Datei
ohne Fehler bleibt, wie sie ist.

**R1 — Fixture-Variable, die ein `beforeEach` belegt.** Belegt ein `beforeEach` derselben oder einer
äußeren `describe` eine Variable für jeden Test, der sie liest, trägt die Deklaration ihren Typ ohne
`undefined`:

```js
/** @type {Display} */
let display;
/** @type {HTMLElement} */
let host;
/** @type {Scene} */
let scene;
/** @type {PerspectiveCamera} */
let camera;
```

Das betrifft auch die untypisierten `let scene;`, `let camera;`, `let stage;`, `let target;` usw.
(TS7005/TS7034, 285 Fehler) — der Typ ist der der Zuweisung im `beforeEach`, importiert per
`/** @import {…} from '…' */`, wo er nicht schon als Wert importiert ist. Das `afterEach` räumt
weiter auf, aber die Zeile `display = undefined;` (bzw. `host = undefined;` usw.) für eine solche
Variable entfällt. Grund: der Checker verfolgt keine Zuweisung über Funktionsgrenzen, eine Variable
mit Typ ohne `undefined` gilt in jedem `it` als belegt (Probe im Scratchpad: kein Fehler), und ein
Reset auf `undefined` wäre mit diesem Typ der einzige Fehler. Ohne Reset bleibt das letzte Objekt
stehen, bis das nächste `beforeEach` es ersetzt; wirft ein `beforeEach` vor der Zuweisung, räumt das
`afterEach` das Objekt des Vortests ein zweites Mal ab, und das ist erlaubt: »`dispose()` may be
called any number of times« (`packages/twopoint5d/docs/resource-lifecycle.md:146`),
`Display#dispose()` kehrt beim zweiten Aufruf sofort zurück (`packages/twopoint5d/src/display/Display.ts:1392`),
`host.parentNode` ist nach dem Entfernen `null`. Innerhalb einer `describe` gilt R1 für alle
Variablen, die ihr `beforeEach` belegt, auch für eine ohne Fehler — sonst setzt dasselbe `afterEach`
die eine zurück und die andere nicht. `disposeDisplay()` nimmt weiter `Display | undefined`.

**R2 — Variable, die ein Test unbelegt lassen kann.** Belegt erst der Test sie, nur ein Teil der
Tests oder ein `beforeEach` einer inneren `describe`, während das `afterEach` außen aufräumt
(Beispiel: `test/display-dispose.test.js:36–54`, »the teardown only has to catch the ones that did
not get that far«), bleibt `| undefined` samt Reset. Der Test verengt sie durch die eigene
Zuweisung; wo die Verwendung in einem Callback oder einer verschachtelten Funktion steht, durch
`assert.exists(x, '<was fehlt>')` am Anfang dieser Funktion. Eine Variable, die ein Callback belegt,
dessen Aufruf der Checker nicht sieht (TS2454 »used before being assigned«:
`display-dispose.test.js:162` `failInit`, `:802` `releaseInit`, `:887` `releaseCallback`), bekommt
`| undefined` in ihren Typ und wird vor dem Aufruf mit `assert.exists` verengt — die Meldung nennt,
welcher Callback gelaufen sein muss.

**R3 — `display.renderer`.** `Display#renderer` ist `WebGPURenderer | undefined`
(`packages/twopoint5d/src/display/Display.ts:620`), bis `start()` aufgelöst ist (56 Fehler
»'display.renderer' is possibly 'undefined'« plus TS2339 auf `info`). In einer `describe`, deren
`beforeEach` `await display.start()` ruft, wird der Renderer eine Fixture-Variable nach R1:

```js
/** @type {WebGPURenderer} */
let renderer;
// im beforeEach, direkt nach await display.start():
assert.exists(display.renderer, 'the renderer of the display after start()');
renderer = display.renderer;
```

und die Tests sowie die Hilfsfunktionen der `describe` lesen `renderer` statt `display.renderer`.
Ausnahme: Ein Test, in dem der Renderer zwischen zwei Lesungen wechseln oder freigegeben werden kann
— `dispose()`, ein zweiter `start()`, ein übernommener Renderer, ein zweites Display —, liest weiter
`display.renderer` und verengt an der Stelle mit `assert.exists(display.renderer, …)`. Dasselbe gilt
für eine `describe`, deren Display erst im Test startet.

**R4 — Wert, der fehlen kann.** `Map#get()`, `querySelector()`, `getContext('2d')`, optionale
Member von Library- und three-Typen, `iframeDocument.defaultView`, `frame.data` und Ähnliches:
`assert.exists(value, '<was fehlt>')` vor der ersten Verwendung in der Funktion. `assert` kommt aus
`'chai'` in den vorhandenen Import (`import {assert, expect} from 'chai';`). Nur `assert.exists`,
`assert.isDefined`, `assert.isNotNull` und `assert.instanceOf` verengen (`asserts value is …`,
`@types/chai` 5.2.3); `expect(x).to.exist` verengt nicht. Ein Tupel, das `undefined` sein kann
(TS2488 in `texture-store-on.test.js:148`, `:289`, `:363`), wird vor dem Destrukturieren verengt.

**R5 — `unknown` aus `catch` oder Callback** (TS18046, `harness-pixels.test.js:72–84`,
`texture-dynamic-atlas.test.js:385–396`): `assert.instanceOf(thrown, Error)` vor dem Zugriff auf
`.message`/`.name`. Wo der Test schon prüft, dass es ein Fehler einer bestimmten Klasse ist, ersetzt
`assert.instanceOf(thrown, ThatClass)` die bisherige Klassenprüfung nicht, sondern steht davor —
die vorhandenen Assertions bleiben unverändert.

**R6 — Indexzugriff (`noUncheckedIndexedAccess`, 49 Fehler, 27 davon in `fixtures.js`).** Neuer
Export in `test/helpers/fixtures.js`, im Abschnitt der Pixel-Helfer vor `rgbAt()`:

```js
/**
 * The entry at `index` of `values`. Throws a `RangeError` that names the index and the length
 * where there is none: a helper handed measures that do not fit the pixels or texels it reads
 * fails there, instead of computing on `undefined`.
 *
 * @template T
 * @param {ArrayLike<T>} values
 * @param {number} index
 * @returns {T}
 */
export function valueAt(values, index) {
  const value = values[index];
  if (value === undefined) throw new RangeError(`valueAt: index ${index} lies outside the ${values.length} entries`);
  return value;
}
```

Alle Indexzugriffe, die der Checker in `fixtures.js` meldet, gehen darüber: `countMixed()` (Z. 544),
`makeSheetWithTurnedCopy()` (Z. 574–575), `rgbAt()` (Z. 691), `isNearColor()` (Z. 732, `expected[i]`),
`countColor()` (Z. 745), `isLitAt()` (Z. 758), `diffPixels()` (Z. 793–795), `expectSameCells()`
(Z. 918–919), `compareWithModel()` (Z. 961, `ring` wird `/** @type {[number, number][]} */`
deklariert, dann ist `[dx, dy]` definiert — kein `valueAt` nötig), `coveredBox()` (Z. 990).
`rgbAt()` bekommt `@returns {[number, number, number]}` und gibt
`[valueAt(pixels, i), valueAt(pixels, i + 1), valueAt(pixels, i + 2)]` zurück. In den Testdateien
dasselbe Werkzeug: `valueAt(heapSamples, 0)` und `valueAt(heapSamples, heapSamples.length - 1)` in
`vertex-objects-heap.test.js:142–143`; eine lokale Hilfsfunktion mit fester Länge (`colorAt` in
`texture-dynamic-atlas.test.js`, `shown()` in `display-drawing-on-demand.test.js`) bekommt ein
Tupel als `@returns`. Die übrigen Fehler in `fixtures.js`: `ctx` aus `getContext('2d')` (Z. 716–717)
nach R4; `item` in `disposeKept()` (Z. 194–202) — `kept.pop()` liefert `T | undefined` — wird
die Schleife `for (let item = kept.pop(); item !== undefined; item = kept.pop()) { try … catch … }`
mit unverändertem Rumpf (im Scratchpad geprüft, kein Fehler), ohne Cast; `sprite` in
`readsTopDown()` (Z. 838–839) nach R4.

**R7 — Parameter** (TS7006, TS7031, TS7019; 128 Fehler): JSDoc-Typ in einer der Formen, die die
Dateien schon nutzen — `/** @param {number} i */` über einer `const f = (i) => …`, ein `@param`-Block
über einer `function`, `(/** @type {number[]} */ c) => …` inline bei einem Callback. Destrukturierte
Parameter (`makeSizeRef(root, {id, width, height})` in `display-resize.test.js:34`,
`texture-atlas-frame-sampling.test.js:101`) bekommen den Objekttyp im `@param`; Rest-Parameter
(`map2d-visibility-helpers.test.js:13`, `texture-atlas-frame-sampling.test.js:46`) `{...T}`. Ein
Objekt-Literal, in das der Test Schlüssel schreibt (`resourceById` in
`texture-store-on.test.js:379`), bekommt den Typ an der Deklaration
(`/** @type {Record<string, …>} */`).

**R8 — `delete` auf einem Pflicht-Member** (TS2790): beim eigenen Objekt des Tests den Member an der
Deklaration optional typisieren (`extension` in `display-dispose.test.js:438`); bei einem DOM-Global
(`delete window.devicePixelRatio`, `display-resize.test.js:30`)
`Reflect.deleteProperty(window, 'devicePixelRatio')` — die Eigenschaft wurde dort `configurable: true`
definiert, das Verhalten ist dasselbe.

**R9 — Verboten.** Kein `any` (auch nicht `{*}`, `{?}`, `{Function}`), kein `@ts-ignore`,
`@ts-expect-error`, `@ts-nocheck`. Kein Cast, der nur `undefined` oder `null` wegnimmt
(`/** @type {Display} */ (display)`) — dafür gibt es R1, R4 und R6; ein Cast, der einen Typ verengt,
den die Typisierung von three nicht kennt (wie `backendOf()` in `display-dispose.test.js:14–18`),
bleibt erlaubt und wird nicht angefasst. Kein geänderter Titel eines `describe` oder `it`:
`EXPECTED_SKIPS` und `RENDERER_FREE_FILES` in `web-test-runner.config.js` und die
`Schnittstellen:`-Zeile von Paket 1c nennen Testnamen (`vertex-objects-heap.test.js › vertex-objects — heap › does not leak geometries across many create/render/dispose rounds`
und `… › does not grow the heap across many create/render/dispose rounds`). Keine geänderte oder
gestrichene Assertion. Laufzeitänderungen sind nur diese: entfallene Resets (R1), hinzugekommene
`assert.*`-Verengungen (R2–R5), `valueAt()` (R6), `Reflect.deleteProperty` (R8), `renderer` statt
`display.renderer` (R3).

**Sonderfälle zum Nachsehen**, damit sie nicht mit Gewalt gelöst werden:
`vertex-objects-heap.test.js:48` (`globalThis.gc` kann fehlen; die Skip-Prüfung im Test verengt
nicht in `sampleHeap()` hinein) und `chromePerformance.memory` in `sampleHeap()` nach R4 mit
`assert.exists` in `sampleHeap()`; `display-constructor.test.js:152` (TS2769, `on(display, …)` mit
einem `Display | undefined`) nach R1/R2; `display-drawing-on-demand.test.js:91` (`host.clientWidth`
auf `HTMLElement | undefined`) nach R1.

Nach jeder Datei `pnpm exec tsc -p tsconfig.strict.json` und `pnpm exec tsc -p tsconfig.json`; vor
dem Report `pnpm format` im Repo-Root (Biome bricht Zeilen um) und dann das Verify-Kommando.

### 3. Doku

Keine Zahl aus diesem Lauf (941, 2252) in Doku oder Kommentaren; kein Satz über den Vorzustand
(Konventionen).

1. **`AGENTS.md:304–306`**, Bullet »Two test surfaces«: der Satz »A helper there carries JSDoc types
   for its parameters, because `tsconfig.helpers.json` checks the directory with `noImplicitAny`,«
   nennt `tsconfig.strict.json` und beide Flags. Dazu, im selben Bullet, die Regel für einen
   Agenten, der einen Browser-Test schreibt: jede Testdatei außer `test/sprites-*.test.js` und
   `test/stage-*.test.js` besteht `noImplicitAny` und `strictNullChecks` (`tsconfig.strict.json`),
   eine neue fällt von selbst darunter; eine Fixture-Variable, die ein `beforeEach` belegt, trägt
   ihren Typ an der Deklaration, ohne `undefined`, und das `afterEach` setzt sie nicht zurück; ein
   Wert, der fehlen kann, wird mit chais `assert.exists()` verengt, ein Index in Pixel oder Texel
   über `valueAt()` der Fixtures gelesen; kein Cast, der nur `undefined` wegnimmt.
2. **`docs/architecture.md` §2, Z. 82–90:** »It checks the browser tests through the package's own
   `tsconfig.json` (`checkJs`, with `noImplicitAny` and `strictNullChecks` off)« ergänzen um die
   zweite Prüfung: alle außer `test/sprites-*.test.js` und `test/stage-*.test.js` noch einmal über
   `tsconfig.strict.json` mit beiden Flags an; »Its inputs are that build output, the tests, the
   tsconfig,« wird »… the two tsconfigs,«.
3. **`docs/architecture.md` §6, Z. 631–639:** von »The fixtures in `test/helpers/` are checked a
   second time …« bis »… which the root config checks strictly.« ersetzen. Inhalt: `tsconfig.json`
   prüft jede Datei unter `test/` mit beiden Flags aus; `tsconfig.strict.json` prüft alle außer
   `test/sprites-*.test.js` und `test/stage-*.test.js` noch einmal mit beiden an, wie die Root-Config
   die Library prüft, und eine neue Testdatei fällt über ihren Namen darunter. Dort trägt eine
   Fixture-Variable, die ein `beforeEach` belegt, ihren Typ an der Deklaration ohne `undefined`: der
   Checker folgt der Reihenfolge der Hooks nicht, und der Typ an einer Stelle gilt für jeden Test,
   der sie liest; das `afterEach` räumt sie ab und lässt sie stehen, bis das nächste `beforeEach` sie
   ersetzt — ein zweites `dispose()` gibt nichts frei. Ein Wert, der fehlen kann — der Renderer
   eines Displays vor dem Ende von `start()`, ein Eintrag einer Map, ein Element einer Abfrage —,
   wird mit chais `assert.exists()` verengt, das den Test mit einer Meldung scheitern lässt, wo ein
   Cast ihn weiterlaufen ließe; ein Index in Pixel oder Texel geht über `valueAt()` der Fixtures, das
   wirft, wo der Index über das Ende reicht. Der Satz über `"private": true` am Ende des Absatzes
   bleibt.
4. **Restsuche:** `git grep -n 'tsconfig.helpers' -- ':!audit.html' ':!docs/remediation'` ist danach
   leer.

## Fehlertabelle (gemessen 2026-12-10, Zug 0)

`pnpm exec tsc -p tsconfig.json --strictNullChecks --noImplicitAny`, Teil dieses Pakets, 941 Fehler:

| Datei unter `test/` | Fehler |
| --- | --- |
| `vertex-objects-gpu-upload.test.js` | 177 |
| `texture-store-on.test.js` | 106 |
| `map2d-tile-upload.test.js` | 73 |
| `texture-dynamic-atlas.test.js` | 67 |
| `display-dispose.test.js` | 67 |
| `vertex-objects-dispose.test.js` | 62 |
| `picking.test.js` | 50 |
| `map2d-visibility-helpers.test.js` | 36 |
| `texture-atlas-frame-sampling.test.js` | 34 |
| `helpers/fixtures.js` | 32 |
| `text-bitmap-font.test.js` | 31 |
| `vertex-objects-heap.test.js` | 24 |
| `particles.test.js` | 20 |
| `display-resize.test.js` | 20 |
| `display-adaptive-resolution.test.js` | 20 |
| `map2d-rotated-tiles.test.js` | 17 |
| `display-drawing-on-demand.test.js` | 13 |
| `display-lifecycle.test.js` | 12 |
| `vertex-objects-buffers-data.test.js` | 11 |
| `texture-aseprite-sheet.test.js` | 9 |
| `stylesheets.test.js` | 9 |
| `pan-control-keys.test.js` | 9 |
| `display-adopt-renderer.test.js` | 9 |
| `map2d-placement.test.js` | 8 |
| `display-constructor.test.js` | 6 |
| `pan-control-dispose.test.js` | 5 |
| `pan-control-cursor.test.js` | 5 |
| `harness-pixels.test.js` | 3 |
| `texture-factory-anisotropy.test.js` | 2 |
| `pan-control-stylesheet-root.test.js` | 2 |
| `display-stylesheets.test.js` | 2 |

Ohne Fehler und unangetastet: `display-fullscreen.test.js`, `harness-rejections.test.js`,
`hello-twopoint5d-canvas.test.js`, `pan-control-input.test.js`, `pan-control-pointer-target.test.js`,
`pan-control-switch-off.test.js`, `renderer-backend.test.js`.

Nach Code: TS18048 346, TS7005 231, TS7006 121, TS2345 78, TS7034 54, TS2532 49, TS18047 15,
TS2339 11, TS2322 11, TS18046 6, TS7031 5, TS2488 3, TS2454 3, TS7019 2, TS2790 2, je einmal
TS7053, TS2769, TS2722, TS2531. Nach Variable (TS18048/18047): `display` 126, `display.renderer` 56,
`store` 45, `renderer` 19, `quad` 18, `adaptive` 17, `tileSprites.geometry` 10.

## Für Paket 1e

1e schaltet die Flags im Haupt-tsconfig ein und stellt `sprites-*` und `stage-*` nach denselben
Regeln R1–R9 um. Die `Schnittstellen:`-Zeile dieses Pakets im Plan nennt deshalb nach dem Commit:
`tsconfig.strict.json` (Include/Exclude), den Export `valueAt(values, index)` aus
`test/helpers/fixtures.js`, den neuen Rückgabetyp von `rgbAt()` und die Regel »Fixture-Variable mit
Typ an der Deklaration, kein Reset im `afterEach`; `assert.exists` statt Cast«.

## Findings im Volltext

**TYPE-005 · low · packages/twopoint5d-testing/tsconfig.json:14** — Strictness der Browser-Tests und
Skripte schrittweise anheben
Weitere Fundstellen: `packages/twopoint5d-testing/tsconfig.json:15`, `scripts/tsconfig.json:14`.
Die Browser-Tests laufen mit noImplicitAny und strictNullChecks aus, die Skripte mit noImplicitAny
aus. Das ist begründet und dokumentiert (docs/architecture.md §6), test/helpers wird zusätzlich mit
noImplicitAny geprüft. Fehler wie ein undefined an einer Fixture-Grenze bleiben in den Tests aber
unentdeckt, obwohl sie die Library gegen echte Renderer prüfen.
Beleg: `"noImplicitAny": false, "strictNullChecks": false`
Empfehlung: Verzeichnisweise mit strictNullChecks für neue Testdateien beginnen (z. B. zweite
tsconfig für Neuzugänge) statt alles auf einmal.

Aufteilung im Lauf: Teil Skripte in Paket 1b (2c6ad67a), Teil Browser-Tests in 1d (dieses Paket)
und 1e (schließt TYPE-005). Abweichung von der Empfehlung, mit Grund: die zweite tsconfig gilt nicht
nur Neuzugängen, sondern allen Dateien außer `sprites-*` und `stage-*` — die Entscheidung vom
2026-12-10 verlangt die volle Umsetzung, und die Hälfte, die 1d umstellt, ist so geschnitten, dass
ein Implementierer sie in einem Zug liest; eine neue Testdatei fällt trotzdem von selbst darunter.

## Abgleich in Zug 0

- **TYPE-005** (Teil Browser-Tests) unverändert: `packages/twopoint5d-testing/tsconfig.json:14–15`
  (`"noImplicitAny": false`, `"strictNullChecks": false`), `tsconfig.helpers.json:6` prüft nur
  `test/helpers` mit `noImplicitAny`. Die Zahl der Fehler ist dieselbe wie in Zug 0 von Paket 1
  (2252/941); Paket 1c hat `vertex-objects-heap.test.js` geteilt, die 24 Fehler dort sind im Teil
  dieses Pakets gezählt. Zeilen gegenüber dem Grobplan gewandert: AGENTS.md 291 → 305, §6 der
  Architektur 613 → 632; dazu §2 Z. 84–86, die der Grobplan nicht nannte.
- Probe im Scratchpad (`tsc` 7.0.2, `checkJs`, `strict`, `noUncheckedIndexedAccess`): eine Variable
  `/** @type {Foo} */ let a;`, die ein `beforeEach`-Callback belegt, gilt im `it`-Callback als
  belegt; `a = undefined` ist TS2322; `assert.exists()` und `assert.instanceOf()` aus `@types/chai`
  5.2.3 verengen in JS, die Verengung reicht nicht in eine später erzeugte Closure; ohne Assert
  meldet derselbe Zugriff TS18048. Das R3-Muster (`assert.exists(display.renderer, …)` auf einem
  Getter, dann `renderer = display.renderer` in ein `/** @type {WebGPURenderer} */ let renderer`)
  und die Tupel-Deklaration von `ring` samt der `for`-Schleife für `disposeKept()` laufen ebenfalls
  fehlerfrei.
- Folgen aus erledigten Paketen: Paket 1 und 1b keine; Paket 1c zwei — `docs/architecture.md:272–273`
  und `CLAUDE.md:10`. Beide Symptome von 1c (ohne die halbe Doku zu Bench-Vergleich und Hook gäbe es
  sie nicht; die Fork-Klausel fehlt in `git show 5ae68bb9:docs/architecture.md`), 1c ist committet →
  ein Nachtragspaket 11 mit `Folge von: Paket 1c`.
- »Offene Befunde«: `scripts/ci/compareBenchResults.mjs:121` war als vorbestehend eingeordnet, die
  Datei gibt es aber erst seit 1c (`git show 5ae68bb9:scripts/ci/compareBenchResults.mjs` schlägt
  fehl) — Folge, Symptom derselben Ursache, ebenfalls nach Paket 11, aus der Queue entfernt. Die
  übrigen sechs Einträge teilen keine Ursache mit diesem Paket (Doku-Sätze, Testnamen in Library-
  Specs, Generator-Kommentar, Vorzustand-Sätze — `docs/architecture.md:207` und `:267` stehen schon
  in `5ae68bb9`, also vorbestehend); sie bleiben mit ihrem Urteil `→ Scope` in der Queue.
- Restplan geprüft: 1e bleibt direkt hinter 1d (hängt ab, übernimmt R1–R9); Paket 11 hinter 1e, vor
  Paket 2 — es schließt die Harness-Phase ab, und Paket 2 trifft danach auf einen Bench-Vergleich mit
  eindeutiger Ausgabe. Sonst keine Änderung.

## Urteil des Reviewers (Zug 3, 2026-12-10)

- **TYPE-005** (Teil Browser-Tests): behoben — `packages/twopoint5d-testing/tsconfig.strict.json:9–11` schaltet beide Flags für `test/` außer `sprites-*`/`stage-*` ein; `package.json` (`typecheck`) und `project.json` binden sie ein; `tsconfig.helpers.json` gelöscht; Restsuche `tsconfig.helpers` leer. Teil `sprites-*`/`stage-*` bleibt für 1e.
- Qualität: keine Befunde `kritisch` oder `wichtig`; kein geänderter Testtitel, keine gestrichene Assertion, kein neues `any`/`@ts-*`, keine Finding-ID, kein Vorzustand-Satz, Commit-Message in Ordnung.

### Kleine Befunde

1. `test/display-constructor.test.js:137` — Cast `/** @type {HTMLElement} */ (/** @type {unknown} */ (null))` widerspricht dem Wortlaut von R9; Zweck (absichtliches `null` an `new Display`) legitim und kommentiert. Ohne Cast ginge vermutlich `Reflect.construct(Display, [null])` (ungeprüft).
2. `test/map2d-visibility-helpers.test.js:27` — `const {isHelper} = child.userData;` ohne Kommentar; der direkte Zugriff wäre TS4111 (`noPropertyAccessFromIndexSignature`).
3. `docs/architecture.md:639–641` — »The `afterEach` disposes it …« gilt nicht für jede Fixture-Variable (`host`, `scene`, `camera`, `renderer`, `catalogUrl` haben teils kein `dispose()`); genauer: das `afterEach` räumt ab, was abzuräumen ist, und setzt nicht zurück.
4. `test/texture-dynamic-atlas.test.js:358–359`, `:412` — direkte Indexzugriffe in Pixeldaten neben der dokumentierten `valueAt()`-Regel (R6 verlangt es nur, wo der Checker meldet).

### Abweichungen des Implementierers

- Neuer Export `spawnVO(pool)` in `test/helpers/fixtures.js:436` (kapselt `createVO()` + `assert.exists`, vier Dateien nutzen ihn).
- `resourceById` in `texture-store-on.test.js` als `Partial<Record<Id, …>>` statt `Record<string, …>` (`noPropertyAccessFromIndexSignature`); `/** @type {const} */` auf dem Id-Array.
- `valueAt()` auch für Glyphen, Warnungen, Events, CSS-Regeln, Helper-Nodes; lokale Konstanten für verengte Werte.
- `picking.test.js` ohne `renderer`-Fixture (kein Test liest ihn), `assert.exists` im `beforeEach`.

### Nebenbefunde (Urteil → Scope, alle in `git show fc0b9e9e` vorhanden)

Die Casts und `any` teilen die Ursache mit TYPE-005 (Strictness der Browser-Tests) und gegen die Regel, die dieses Paket in AGENTS.md dokumentiert; Paket 1e ist offen und kann sie in Zug 0 übernehmen. Der Kommentar in `display-dispose.test.js:882` hat eine eigene Ursache.
