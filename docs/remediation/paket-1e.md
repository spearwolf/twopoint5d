# Paket 1e — Strictness der Browser-Tests, Teil 2: `sprites-*` und `stage-*`, Flags im Haupt-tsconfig

Gehört zu `./remediation-plan.md`. Dort stehen Marke, Hash und der Stand des
Laufs, hier die Einzelheiten dieses Pakets. Bei Widerspruch gilt der Plan.

- Findings: TYPE-005 (low), Abschluss · dazu Nebenbefunde gleicher Ursache, in Zug 0 ins Paket
  genommen (Liste unter »Findings im Volltext«): die drei Einträge aus »Offene Befunde« zu
  Paket 1d (Casts, die nur `null` wegnehmen; `makeFilledStage().material`; `/** @type {any} */`)
  und die vorbestehenden Casts in `test/display-fullscreen.test.js:259–260`, `:293–294`
- Ziel: `test/sprites-*.test.js` und `test/stage-*.test.js` bestehen beide Flags;
  `packages/twopoint5d-testing/tsconfig.json` schaltet `noImplicitAny` und `strictNullChecks`
  ein, `tsconfig.strict.json` entfällt, und `docs/architecture.md` §6, AGENTS.md und die
  tsconfig-Kommentare beschreiben den neuen Stand.
- Modell: mittlere Stufe
- Effort: medium
- Dateien (alle unter `packages/twopoint5d-testing/`, sofern nicht anders genannt):
  - die 38 Dateien `test/sprites-*.test.js` und `test/stage-*.test.js`
  - `test/helpers/fixtures.js` (neuer Export `spawnSprite`, Zeilen 109 und 509)
  - `test/display-constructor.test.js` (Z. 50, 66, 93), `test/display-fullscreen.test.js`
    (Z. 259–260, 293–294), `test/display-drawing-on-demand.test.js` (Z. 62),
    `test/texture-store-on.test.js` (Z. 25), `test/texture-aseprite-sheet.test.js` (Z. 37,
    87–88), `test/picking.test.js` (Z. 66–67)
  - `tsconfig.json`, `tsconfig.strict.json` (wird gelöscht), `package.json` (`typecheck`),
    `project.json` (Z. 14)
  - Repo-Root: `AGENTS.md` (Z. 108–112 und 302–312), `docs/architecture.md` §2 (Z. 82–88) und
    §6 (Z. 633–645)
  - nicht: `packages/twopoint5d/src/` — die Library bleibt unangetastet; kein CHANGELOG-Eintrag,
    das Paket `twopoint5d-testing` ist `private` und nichts an der Library ändert sich

## Ausgangslage (gemessen in Zug 0, 2026-12-10)

`cd packages/twopoint5d-testing && pnpm tsc -p tsconfig.json --noImplicitAny --strictNullChecks --pretty false`
meldet 1310 Fehler, ausschließlich in den 38 Dateien dieses Pakets; `test/helpers/` und alle
übrigen Testdateien sind unter beiden Flags fehlerfrei (Paket 1d). Verteilung:

- nach Code: 430 TS18048 (possibly undefined), 312 TS7006 (Parameter implizit `any`),
  206 TS2345, 191 TS7005 + 50 TS7034 (Variable implizit `any`), 34 TS7031, 29 TS2532,
  23 TS2322, 11 TS2339, 10 TS7053, 8 TS18047, Rest einzeln
- nach Ursache: `sprite` 160× (`sprites.createSprite()` gibt `(Api & VO) | undefined` zurück,
  81 Aufrufe in 28 Dateien), `display`/`target`/`host`/`picker` als Fixture-Variablen ohne Typ
  oder mit `| undefined` (≈ 300), `display.renderer` als Argument (106× `WebGPURenderer | undefined`),
  `sprites.spritePool` (26×) und `sprites.material` (10×) als optionale Getter, Indexzugriffe
  unter `noUncheckedIndexedAccess`, untypisierte Callback- und Helfer-Parameter
- die meisten Fehler je Datei: `sprites-pipeline-stages` 104, `stage-pipeline` 82,
  `sprites-table-frame` 76, `sprites-picking` 68, `sprites-palette-swap` 67,
  `sprites-shadow-pass` 64, `sprites-nine-slice` 61, `sprites-segments` 59

## Regeln (dieselben wie Paket 1d, hier verbindlich für jede Zeile)

Vorlage im Code: `test/particles.test.js:28–50` (Fixtures mit Typ an der Deklaration,
`renderer`-Fixture) und `test/vertex-objects-heap.test.js:105–106` (`spawnVO`).

1. Eine Fixture-Variable, die ein `beforeEach` zuweist, trägt ihren Typ an der Deklaration,
   **ohne** `| undefined`: `/** @type {Display} */ let display;`. Das `afterEach` setzt sie
   nicht zurück (`display = undefined;`, `host = undefined;`, `target = undefined;` entfallen);
   es räumt mit `disposeDisplay(display)`, `target?.dispose()`,
   `host?.parentNode?.removeChild(host)` ab — die optionale Verkettung bleibt, weil ein
   `beforeEach`, das mittendrin wirft, die Variable leer lässt.
2. Wo eine Datei `display.renderer` nach `await display.start()` liest, bekommt sie eine
   Fixture `/** @type {WebGPURenderer} */ let renderer;`, im `beforeEach` direkt nach `start()`:
   `assert.exists(display.renderer, 'the renderer of the display after start()'); renderer = display.renderer;`
   — und jede Lesestelle `display.renderer` im Test wird `renderer`. Ausnahme: ein Test, dessen
   Gegenstand der Renderer-Wechsel oder der Zustand vor `start()` ist, liest `display.renderer`
   weiter direkt und verengt dort mit `assert.exists`.
3. Ein Wert, der fehlen kann — Rückgabe von `getContext('2d')`, `contentDocument`,
   `defaultView`, `atlas.frame()`, `font.glyph()`, `sprites.spritePool`, `sprites.material`,
   ein Map- oder Record-Eintrag, ein Element einer Query — wird mit chais `assert.exists(value, '<was es ist>')`
   verengt. Kein Cast, der nur `undefined` oder `null` wegnimmt (auch nicht
   `/** @type {X} */ (/** @type {unknown} */ (…))` dafür).
4. Ein `expect(x, msg).to.not.equal(undefined)` (oder `.to.exist`), nach dem die nächsten
   Zeilen `x` lesen, wird `assert.exists(x, msg)` mit derselben Message — gleiche Aussage,
   und der Checker verengt.
5. Indexzugriffe in Pixel-, Texel- und Zahlen-Arrays gehen über `valueAt(values, index)` aus
   den Fixtures (wirft `RangeError` außerhalb). Destrukturierung eines Tupels mit festem Typ
   (`[number, number, number]` aus `rgbAt()`) braucht das nicht.
6. Neue Sprites holt der Test über den neuen Helfer `spawnSprite(sprites)` (Schritt 1), neue
   Vertex Objects eines Pools über `spawnVO(pool)` — beide scheitern mit Message, wenn der
   Pool voll ist. **Ausnahme:** ein Test, der die Rückgabe von `createSprite()`/`createVO()`
   selbst prüft (voller Pool, `grow`, `undefined` erwartet), ruft weiter direkt auf.
7. Kein `any` (weder `{any}` noch `{any[]}` noch `@returns {any}`), kein `@ts-ignore`,
   `@ts-nocheck` oder neues `@ts-expect-error`. Der eine vorhandene `@ts-expect-error` in
   `test/display-constructor.test.js:138` bleibt: der Test prüft dort, dass der Typ den
   Aufruf ablehnt, und Paket 1d hat ihn so committet.
8. Ein Cast auf einen **konkreteren** Typ bleibt erlaubt, wo der Typ der Library allgemeiner
   ist als das, was der Test in der Hand hat — so wie die vorhandenen
   `/** @type {PassNode[]} */ (passes)` (`stage-pipeline.test.js:99`) oder
   `/** @type {TextureNode} */ (sr.asPassNode(…))` (`stage-renderer.test.js:165`). Ein Stub,
   der nur einen Teil eines Typs nachbaut, geht über `unknown`
   (`/** @type {WebGPURenderer} */ (/** @type {unknown} */ (stub))`, wie
   `stage-pipeline.test.js:822`) und trägt einen Kommentar, was der Code am Stub liest.
9. Untypisierte Parameter (Callbacks, lokale Helfer) bekommen JSDoc-Typen aus der Library
   (`@import` oder `import('@spearwolf/twopoint5d').X`) bzw. aus `three/webgpu`/`three/tsl`.
   Ein Objekt, das per String-Schlüssel gefüllt wird (`const rest = {}`), bekommt
   `/** @type {Record<string, …>} */`; eine Schleife über Schlüsselnamen ein `/** @type {const} */`.
10. Keine Assertion entfernt, kein Testtitel geändert, keine Testlogik umgebaut. Zusätzliche
    `assert.exists` sind erlaubt und erwünscht. Ändert ein Typfehler die Lesart eines Tests
    (ein Test prüft etwas anderes, als sein Titel sagt; ein Wert ist wirklich `undefined`),
    wird das nicht still repariert, sondern im Report unter »Nebenbefunde« gemeldet — mit
    Datei, Zeile und dem, was der Test tatsächlich prüft.
11. Eine Library-Signatur, die unter den Flags lügt (ein Rückgabetyp ohne `| undefined`, der
    `undefined` liefert, oder umgekehrt), wird nicht in `packages/twopoint5d/src/` geändert,
    sondern als Nebenbefund gemeldet; der Test verengt mit `assert.exists`.

## Vorgehen

1. **Helfer `spawnSprite`.** In `test/helpers/fixtures.js` direkt unter `spawnVO` (Z. 430–441):

   ```js
   /**
    * A new sprite of `sprites`. Fails the test where the mesh is full and hands out none.
    *
    * @template T
    * @param {{createSprite(): T | undefined}} sprites
    * @returns {T}
    */
   export function spawnSprite(sprites) {
     const sprite = sprites.createSprite();
     assert.exists(sprite, 'a sprite of a mesh with room left');
     return sprite;
   }
   ```

   Die beiden Stellen aus Paket 1d, die das von Hand tun, ziehen mit:
   `test/picking.test.js:66–67` und `test/texture-aseprite-sheet.test.js:87–88` werden
   `const sprite = spawnSprite(sprites);` (Import ergänzen, `assert`-Import nur entfernen, wenn
   die Datei ihn sonst nicht mehr braucht).

2. **Nebenbefunde aus Paket 1d** (Dateien schon unter beiden Flags):
   - `test/helpers/fixtures.js:109` (`makeIframeDocument`): statt
     `/** @type {Document} */ (iframe.contentDocument)` →
     `const doc = iframe.contentDocument; assert.exists(doc, 'the document of the iframe'); return {iframe, doc};`
   - `test/helpers/fixtures.js:492–509` (`makeFilledStage`): `meshes` als
     `/** @type {Mesh<PlaneGeometry, MeshBasicMaterial>[]} */` deklarieren und
     `material: meshes[0]?.material` ohne Cast zurückgeben — der Typ ist dann
     `MeshBasicMaterial | undefined` und sagt, was ohne `color` herauskommt. Den JSDoc-Text des
     Helfers um einen Satz ergänzen: ohne `color` ist `material` `undefined`. Der einzige
     Leser, `test/display-drawing-on-demand.test.js:62`, verengt danach mit
     `assert.exists(material, 'the material of the filled square');`.
   - `test/display-constructor.test.js:50` und `:66`: `(/** @type {any} */ params)` →
     `(/** @type {CreateRendererParameters} */ params)` mit
     `/** @import {CreateRendererParameters} from '@spearwolf/twopoint5d' */` (exportiert über
     `packages/twopoint5d/src/display/public-api.ts:16`; trägt `canvas`, `antialias`,
     `trackTimestamp` über `DisplayRendererParameters`).
   - `test/display-constructor.test.js:93`: `defaultView` über `assert.exists`, nicht per Cast.
   - `test/display-fullscreen.test.js:259–260` und `:293–294`: `contentDocument` und
     `defaultView` je über `assert.exists` (`'the document of the iframe'`,
     `'the window of the iframe'`).
   - `test/texture-aseprite-sheet.test.js:37`: `const ctx = canvas.getContext('2d'); assert.exists(ctx, 'the 2d context of the canvas');`
   - `test/texture-store-on.test.js:25`: `stubRenderer` als
     `/** @type {WebGPURenderer} */ (/** @type {unknown} */ ({getMaxAnisotropy: () => 16}))`
     mit `/** @import {WebGPURenderer} from 'three/webgpu' */`; der Kommentar darüber
     (»TextureFactory only consults `getMaxAnisotropy()`«) bleibt und trägt den Grund.

3. **Die 38 Dateien**, eine nach der anderen, jede bis null Fehler, bevor die nächste drankommt.
   Prüfen je Datei mit
   `cd packages/twopoint5d-testing && pnpm tsc -p tsconfig.json --noImplicitAny --strictNullChecks --pretty false | grep '^test/<datei>'`.
   Die Regeln oben gelten; Sonderstellen, die in Zug 0 aufgefallen sind:
   - `test/sprites-pipeline-stages.test.js`: der Helfer `vectorAttribute` (Z. 58–65,
     `@returns {any}`) entfällt. Jede Lesestelle wird eine Deklaration mit Typ, aus dem
     TypeScript das Typargument von `ctx.attribute<T>()` per Rückgabetyp ableitet:
     `/** @type {Node<'vec2'>} */ const flip = ctx.attribute('flip');` — Typen nach den
     Komponenten des Attributs: `flip` `vec2`, `uv` `vec2`, `quadSize` `vec2`,
     `sliceInsets` `vec4`. Steht ein Aufruf mitten in einem Ausdruck
     (`max(vectorAttribute(ctx, 'quadSize'), …)`, `round(mul(vectorAttribute(ctx, 'uv'), 3))`),
     wird er vorher in eine solche Konstante gezogen. Die übrigen `/** @type {any} */`
     (Z. 85, 87, 135, 137, 162, 165, 166, 168, 197, 207) werden konkrete Knotentypen:
     `frame.texCoords` und `frame.trim` sind in der Library schon `Node<'vec4'>`
     (`packages/twopoint5d/src/sprites/SpriteFeature.ts:10`, `:14`), `textureSize()` gibt
     `Node<'vec2'>` (`:49`), `uniform('time')` wird `/** @type {Node<'float'>} */ const time = uniform('time');`.
     Wo eine TSL-Funktion (`max`, `round`, `div`, `mix`) einen Rückgabetyp liefert, den die
     Annotation nicht annimmt, ist ein Cast auf den konkreten Knotentyp erlaubt (Regel 8),
     `any` nicht. `Node` kommt per `/** @import {Node} from 'three/webgpu' */`; der
     Kommentar über dem entfallenen Helfer entfällt mit ihm.
   - `test/sprites-segments.test.js:57`: `/** @type {any} */ (fract(…))` → ohne Cast, oder,
     falls `fract` hier nicht `Node<'vec2'>` liefert, `/** @type {Node<'vec2'>} */`.
     `:373`: `/** @type {TextureAtlasFrame} */ (atlas.frame('rope'))` nimmt nur `undefined`
     weg → `assert.exists` (Regel 3).
   - `test/sprites-animation-playback.test.js:86`: `/** @type {any} */ (timing)` entfällt;
     dafür im JSDoc von `framesShown` (Z. 68–73) `timing: number | AnimationTimingOptions`
     statt `number | object` (`AnimationTimingOptions` exportiert über
     `packages/twopoint5d/src/texture/public-api.ts:41`).
   - `test/stage-pipeline.test.js:827`: `/** @type {any} */ (sr.asPassNode(renderer)).value.renderTarget`
     → `/** @type {TextureNode} */ (sr.asPassNode(renderer)).value.renderTarget` (`asPassNode`
     gibt `texture(rt.texture)` zurück, `packages/twopoint5d/src/stage/StageRenderer.ts:976–978`);
     `Texture#renderTarget` ist `RenderTarget | null` → `assert.exists(passRT, 'the target of the pass texture')`
     vor den beiden `expect`. Die `buildOutputNode`-Callbacks (Z. 97, 133, 233, 273, 309, 613),
     die `passes[0]` zurückgeben, lesen über `valueAt(passes, 0)`; `built.passes` (Z. 135)
     bekommt an der Deklaration `/** @type {PassNode[]} */`.
   - `test/sprites-glow.test.js:76`: `passAlone` gibt `valueAt(passes, 0)` zurück.
   - `test/stage-art.test.js`: `render(art, camera = undefined)` (Z. 102) bekommt
     `@param {StageArt} art` und `@param {Camera} [camera]`; `rest`/`shift` (Z. 200–226) als
     `Record<string, {minX: number, maxX: number, minY: number, maxY: number}>` bzw.
     `Record<string, number>`, die Kantenliste als `/** @type {const} */`, Record-Lesestellen
     über `assert.exists`; `want`/`have`/`box` nach Regel 4. `:379`:
     `/** @type {OffscreenCanvasRenderingContext2D} */ (canvas.getContext('2d'))` → `assert.exists`.
     `:291` (`arrive` möglicherweise `undefined`) über `assert.exists(arrive, …)` vor dem Aufruf.
     `:407–411` (`fetch(urls[name], init)` im Fetch-Stub): `const file = urls[name];` und
     `file !== undefined ? realFetch(file, init) : …` statt `name in urls ? realFetch(urls[name], init) : …`
     — dieselbe Unterscheidung, der 404-Zweig bleibt.
   - `test/sprites-palette-swap.test.js:57–58`, `test/stage-canvas2d.test.js:57–58`,
     `test/stage-transitions.test.js:188–191`: `getContext('2d')` über `assert.exists`.
   - `test/stage-director-drawing-on-demand.test.js:88`: `host` wird Fixture nach Regel 1.
   - `test/sprites-textured-material.test.js:116`, `test/sprites-free-tex-packer.test.js:72`,
     `:89–90`, `test/sprites-table-frame.test.js:153–157`, `:236`, `:256–259`,
     `test/stage-camera-rig.test.js:78`, `:302`, `test/sprites-pipeline-stages.test.js:300–301`:
     Indexzugriffe nach Regel 5, optionale Werte nach Regel 3.
   - `test/sprites-composition.test.js:192`, `test/sprites-grid-base.test.js:147`,
     `test/sprites-free-tex-packer.test.js:90`: Lookup-Objekte, die per `string` indiziert
     werden — der Schlüssel bekommt den Typ `keyof typeof <objekt>` (die Schleife darüber
     läuft über `/** @type {const} */`-Arrays oder `Object.keys` mit Cast auf die Schlüssel-Union).

4. **Konfiguration**, erst wenn Schritt 1–3 bei null Fehlern stehen:
   - `tsconfig.json`: `"noImplicitAny": false` und `"strictNullChecks": false` entfallen, sodass
     die Strictness der Root-Config gilt (`strict`, `noImplicitAny`, `noUncheckedIndexedAccess`,
     `/tsconfig.json:30–48`). Kommentar Z. 1–5 ersetzen durch:

     ```
     // The tests are JavaScript, checked with `checkJs` against the types of the built library
     // and under the strictness of the root config — `noImplicitAny`, `strictNullChecks` and
     // `noUncheckedIndexedAccess` included. A fixture variable that a `beforeEach` assigns
     // carries its type at the declaration; a value that may be missing is narrowed through
     // chai's `assert.exists()`, an index into pixels or texels goes through `valueAt()` of the
     // fixtures. `types: ["mocha"]` keeps Node globals out of code that runs in the browser.
     ```

   - `tsconfig.strict.json` löschen (`git rm`).
   - `package.json` `typecheck`: `pnpm tsc -p tsconfig.json && node ../../scripts/checkDocSnippets.mjs`.
   - `project.json:14`: den Input `"{projectRoot}/tsconfig.strict.json"` streichen;
     `{projectRoot}/tsconfig.json` bleibt über `sharedTsconfigs` (`nx.json:58`) Input.

5. **Doku** (kein Satz über den Vorzustand, Konvention »Kein Rückblick«):
   - `AGENTS.md:302–312`: »because `tsconfig.strict.json` checks the directory with
     `noImplicitAny` and `strictNullChecks`« → »because `tsconfig.json` of the package checks
     every test with `noImplicitAny` and `strictNullChecks`«; »Every browser test file but
     `test/sprites-*.test.js` and `test/stage-*.test.js` passes both flags (`tsconfig.strict.json`),
     and a new file falls under them by itself:« → »Every browser test file passes both flags,
     and a new file falls under them by itself:«. In die Aufzählung dahinter nach
     »narrowed through chai's `assert.exists()`;« einfügen: »a new sprite or vertex object
     comes from `spawnSprite()` or `spawnVO()` of the fixtures, which fail where the pool is
     full;«.
   - `AGENTS.md:108–112` (`pnpm typecheck`): »the browser tests, the scripts under `scripts/`
     as JavaScript (`checkJs` under the strict root config: …)« → »the browser tests and the
     scripts under `scripts/`, both as JavaScript (`checkJs` under the strict root config: …)«;
     der Rest des Satzes bleibt.
   - `docs/architecture.md` §2, Z. 82–88: »It checks the browser tests through the package's
     own `tsconfig.json` (`checkJs` under the strict root config, `noImplicitAny` and
     `strictNullChecks` included), and every code block …«; »the two tsconfigs« → »the
     package's tsconfig«.
   - `docs/architecture.md` §6, Z. 633–637: »`tsconfig.json` checks every file under `test/`
     with `noImplicitAny` and `strictNullChecks` off; `tsconfig.strict.json` checks all of them
     but … once more with both on, as the root config checks the library, and a new test file
     falls under it by its name. There …« → »`tsconfig.json` checks every file under `test/`
     under the strictness of the root config, `noImplicitAny` and `strictNullChecks` included,
     as it checks the library. There …«; im selben Absatz hinter dem Satz zu `assert.exists()`
     einen Satz zu `spawnSprite()`/`spawnVO()` wie in AGENTS.md. Der Rest des Absatzes
     (Fixture-Typ an der Deklaration, `afterEach`, `valueAt()`) bleibt.
   - Danach `git grep -nE 'tsconfig\.strict|sprites-\*\.test|stage-\*\.test'` im Repo: außer
     `docs/remediation/` kein Treffer.

6. **Schlussprüfung** vor dem Report:
   - `git grep -nE '\{any(\[\])?\}|@ts-(ignore|nocheck)' -- packages/twopoint5d-testing/test` → leer;
     `git grep -n '@ts-expect-error' -- packages/twopoint5d-testing/test` → genau
     `display-constructor.test.js:138`.
   - `git grep -nE '\b(display|host|target|picker|renderer) = undefined;' -- packages/twopoint5d-testing/test`
     → leer, außer in Tests, deren Gegenstand eine geleerte Variable ist (im Report nennen).
   - Verify-Kommando unten, Browser-Tests auf allen vier Launchern ohne Fehlschlag.

- Verify: `pnpm run ci`
- Commit: `test: hold every browser test to strictNullChecks and noImplicitAny`
- Verlauf:
  - 2026-12-10 Zug 0: Detailplan steht · TYPE-005 unverändert: `tsconfig.json:12–13` beide
    Flags `false`, mit beiden Flags 1310 Fehler, alle in den 38 `sprites-*`/`stage-*`-Dateien ·
    aus »Offene Befunde« übernommen: `fixtures.js:109`/`display-constructor.test.js:93`/
    `texture-aseprite-sheet.test.js:37` (unverändert), `fixtures.js:509` (unverändert),
    `display-constructor.test.js:50`, `:66`/`texture-store-on.test.js:25` (unverändert) ·
    neu, vorbestehend (`git show 5ae68bb9:…/display-fullscreen.test.js` Z. 259–260, 293–294):
    zwei Cast-Paare auf `contentDocument`/`defaultView` · keine offenen Folgen zu verteilen
    (1, 1b, 1d: keine; 1c: in Paket 11) · Restplan geprüft: Reihenfolge und Schnitt
    unverändert (11 bleibt hinter 1e; Pakete 3–9 schreiben neue Browser-Tests unter den
    Flags, das trägt die `Schnittstellen:`-Zeile von 1e) · Modell mittlere Stufe, Effort
    medium: Typen schärfen in Tests, Regeln und Sonderstellen stehen im Detailplan
  - 2026-12-10 Zug 1: Implementierer beauftragt (sonnet, effort medium), Brief `paket-1e.impl-0.brief.txt`, Report nach `paket-1e.impl-0.json`
  - 2026-12-10 Zug 2: Report FERTIG_MIT_VORBEHALT (`= undefined;`-Grep trifft 11 Dateien aus 1d, nicht die 38), 50 Dateien geändert, `tsconfig.strict.json` gelöscht, Arbeitsbaum schmutzig · Verify exit=0 (`paket-1e.verify.log`, Browser-Tests 0 Fehlschläge, Nx-Cache-Hit derselben Eingaben)
  - 2026-12-10 Zug 3: Reviewer beauftragt (sonnet, effort medium), Diff `paket-1e.diff`
  - 2026-12-10 Zug 3: Urteil — TYPE-005 und die vier Nebenbefunde behoben; 1 wichtig (`spawnSprite` von Hand in `texture-dynamic-atlas.test.js:107–108`, `:271–272`, `helpers/fixtures.js:882–883`), 3 klein (`paket-1e.review-0.json`)
  - 2026-12-10 Zug 4 Runde 1: offen 1 wichtig + klein 2 und 4 → Implementierer Runde 0 per Resume (sonnet, effort medium), Report nach `paket-1e.impl-1.json`
  - 2026-12-10 Zug 4 Runde 1: Report FERTIG — `texture-dynamic-atlas.test.js`, `helpers/fixtures.js`, `stage-pipeline.test.js`, `docs/architecture.md` nachgebessert, 52 Dateien · Verify exit=0 (`paket-1e.verify-1.log`) · Reviewer gezielt (sonnet, effort medium), Diff `paket-1e.diff-1`
  - 2026-12-10 Zug 4 Runde 1: Urteil — alle drei Befunde behoben, keine neuen (`paket-1e.review-1.json`) · Fortschritt ja, Kette endet
  - 2026-12-10 Zug 5: committet 83838a07 (52 Dateien, `tsconfig.strict.json` gelöscht), Trailer `Remediation-Run: 2026-12-10`, Verify `paket-1e.verify-1.log` exit=0

## Für Zug 5 (B)

`Schnittstellen:` im Plan nennt nach dem Commit mindestens: `tsconfig.strict.json` entfällt,
`packages/twopoint5d-testing/tsconfig.json` prüft jede Testdatei mit beiden Flags — neue
Browser-Tests der Pakete 3–9 entstehen unter diesen Regeln · neuer Export
`spawnSprite(sprites)` in `test/helpers/fixtures.js` · `makeFilledStage().material` ist
`MeshBasicMaterial | undefined`.

## Findings im Volltext

**TYPE-005 · low · packages/twopoint5d-testing/tsconfig.json:14** (weitere Fundstellen:
`packages/twopoint5d-testing/tsconfig.json:15`, `scripts/tsconfig.json:14`) — Strictness der
Browser-Tests und Skripte schrittweise anheben

Die Browser-Tests laufen mit noImplicitAny und strictNullChecks aus, die Skripte mit
noImplicitAny aus. Das ist begründet und dokumentiert (docs/architecture.md §6), test/helpers
wird zusätzlich mit noImplicitAny geprüft. Fehler wie ein undefined an einer Fixture-Grenze
bleiben in den Tests aber unentdeckt, obwohl sie die Library gegen echte Renderer prüfen.

Beleg: `"noImplicitAny": false, "strictNullChecks": false`

Empfehlung: Verzeichnisweise mit strictNullChecks für neue Testdateien beginnen (z. B. zweite
tsconfig für Neuzugänge) statt alles auf einmal.

Stand im Lauf: der Teil Skripte ist mit Paket 1b erledigt (2c6ad67a), die Browser-Tests außer
`sprites-*`/`stage-*` mit Paket 1d (778c4634) über die Zwischen-tsconfig, wie die Empfehlung
sie vorschlägt. Dieses Paket schließt das Finding: die letzten 38 Dateien und die Flags im
Haupt-tsconfig, die Zwischen-tsconfig entfällt.

**Nebenbefund (Paket 1d, aus »Offene Befunde«) · low** —
`packages/twopoint5d-testing/test/helpers/fixtures.js:109`, `display-constructor.test.js:93`,
`texture-aseprite-sheet.test.js:37`: Casts, die nur `null` wegnehmen (`contentDocument`,
`defaultView`, `getContext('2d')`), gegen die Regel »`assert.exists` statt Cast«.

**Nebenbefund (Paket 1d, aus »Offene Befunde«) · low** —
`packages/twopoint5d-testing/test/helpers/fixtures.js:509`: `makeFilledStage()` castet
`meshes[0]?.material` auf `MeshBasicMaterial`, ohne `color` ist der Wert `undefined`.

**Nebenbefund (Paket 1d, aus »Offene Befunde«) · low** —
`packages/twopoint5d-testing/test/display-constructor.test.js:50`, `:66`,
`texture-store-on.test.js:25`: `/** @type {any} */` in Dateien unter `tsconfig.strict.json`.

**Nebenbefund (Zug 0 von 1e, vorbestehend) · low** —
`packages/twopoint5d-testing/test/display-fullscreen.test.js:259–260`, `:293–294`:
`/** @type {Document} */ (iframe.contentDocument)` und `/** @type {Window} */ (iframeDocument.defaultView)`
nehmen nur `null` weg — dieselbe Regel wie oben; stand schon vor dem Lauf so
(`git show 5ae68bb9:packages/twopoint5d-testing/test/display-fullscreen.test.js`).

## Urteil des Reviewers (Zug 3 und Runde 1, 2026-12-10)

- TYPE-005 (Abschluss): behoben — `packages/twopoint5d-testing/tsconfig.json` ohne die beiden `false`-Flags, `tsconfig.strict.json` gelöscht, `package.json` `typecheck` und `project.json` nachgezogen.
- Null-Casts (`fixtures.js:109`, `display-constructor.test.js:93`, `texture-aseprite-sheet.test.js:37`): behoben — `fixtures.js:109–111`, `display-constructor.test.js:95–96`, `texture-aseprite-sheet.test.js:38–39` über `assert.exists`.
- `makeFilledStage().material`: behoben — `fixtures.js:525` ohne Cast, JSDoc nennt den `undefined`-Fall, `display-drawing-on-demand.test.js` verengt.
- `/** @type {any} */`: behoben — `display-constructor.test.js:52`, `:68` (`CreateRendererParameters`), `texture-store-on.test.js:26` (Stub über `unknown`, Kommentar).
- Null-Casts `display-fullscreen.test.js`: behoben — `:259–262`, `:295–298`.
- Runde 1: `spawnSprite` in `texture-dynamic-atlas.test.js:115`, `:278`, `fixtures.js:882`; `docs/architecture.md` §6 umbrochen; `stage-pipeline.test.js:731` `assert.exists` — alle behoben.

Klein, offen gelassen: `docs/architecture.md:634` »…as it checks the library. There a fixture variable…« — »There« lässt sich auf die Library beziehen; Wortlaut folgt der Vorgabe des Detailplans.

Abweichungen des Implementierers (akzeptiert): `stage-pipeline`/`stage-renderer` ohne `beforeEach` → lokale `renderer`-Konstante je Test mit `assert.exists`; `sprites-picking.test.js` letzter Test ohne `picker = undefined;`, `afterEach` ruft `dispose()` ein zweites Mal (früher Return, Kommentar Z. 560 angepasst); Tupel-Casts an Literal-Listen (`sprites-nine-slice:161`, `:209`, `sprites-pipeline-stages:471`, `sprites-segments:432`, `sprites-picking:249`); `stage-pipeline:829` `/** @type {RenderTarget | null} */ (null)`; `createSprite()` direkt in `sprites-grow.test.js:105`, `:174`, `sprites-visible.test.js:160` (Regel 6, Pool-Wachstum).

Nebenbefunde: acht Einträge in »Offene Befunde« (Paket 1e), Urteil `→ Scope` nach der Scope-Regel »alles«. Folge: die `= undefined;`-Resets in elf 1d-Dateien widersprechen der Doku aus 1d/1e — als `Folgen:` im Plan, weil die Regel in diesem Lauf entstand.
