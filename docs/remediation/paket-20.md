# Paket 20 — Nachtrag zu 17 und 19: Kamera-Freigabe in `stagePoint()`, `null` in `layoutText`

Gehört zu `./remediation-plan.md`. Dort stehen Marke, Hash und der Stand des
Laufs, hier die Einzelheiten dieses Pakets. Bei Widerspruch gilt der Plan.

- Findings: — (Folge aus Paket 17, Nebenbefund aus Paket 19; dazu in Zug 0 drei Stellen gleicher Ursache in `writeText.ts`/`layoutText.ts`)
- Folge von: Paket 17
- Ziel: `stagePoint()` gibt die Kamera auch dann frei, wenn nach dem Zielen etwas wirft, und `layoutText` lehnt `null` in seinen Optionen ab, statt es still durch den Default zu ersetzen.
- Modell: mittlere Stufe
- Effort: low
- Dateien:
  - `packages/twopoint5d/src/picking/PickRegistry.ts`, `PickRegistry.spec.ts`
  - `packages/twopoint5d/src/text/layoutText.ts`, `layoutText.spec.ts`, `writeText.ts`, `writeText.spec.ts`
  - `packages/twopoint5d/docs/text.md`, `packages/twopoint5d/docs/proposals/dynamic-atlas-and-bitmap-text.md` §5.4
  - `packages/twopoint5d/CHANGELOG.md` (`[Unreleased]`)
- Vorgehen: siehe unten, Teil A und Teil B; beide Teile sind Bugfixes, also je zuerst der Regressionstest, rot sehen, dann der Fix.
- Verify: `pnpm run ci`
- Commit: `fix!: let stagePoint() of a pick registry let go of the camera where the anchor throws after the aim, and refuse null for an option of a text layout and options that are no object`
- Verlauf:
  - 2026-12-10 Zug 0: Detailplan steht · Folge aus 17 unverändert, `PickRegistry.ts:839` (`#letGoOfCamera()` ohne `finally`), einzige Zielstelle ohne `finally` — Symptom von Paket 17, dieses Paket ist sein Nachtrag · Nebenbefund aus 19 unverändert, `layoutText.ts:102`, `:118`, `:119`, `:121`, `:122`, `:123` · gleicher Ursache aufgenommen: `layoutText.ts:304` und `writeText.ts:62` (`options ?? {}`), `writeText.ts:61` (`options?.z ?? 0`), alle vorbestehend (`git show 5ae68bb9:…` Z. 280, 61, 62) · »Offene Befunde« leer, keine weiteren offenen `Folgen:` · Restplan unverändert (letztes Paket)
  - 2026-12-10 Zug 1: Implementierer beauftragt, mittlere Stufe (sonnet), Effort low, Report `paket-20.impl-0.json`
  - 2026-12-10 Zug 2: Report FERTIG · 9 Dateien (PickRegistry.ts/.spec, layoutText.ts/.spec, writeText.ts/.spec, docs/text.md, Proposal §5.4, CHANGELOG) · Arbeitsbaum schmutzig · Verify `pnpm run ci` exit=0 (`paket-20.verify.log`)
  - 2026-12-10 Zug 3: Reviewer (sonnet, low): Teil A und B behoben, kein kritischer/wichtiger Befund, 1 klein · Diff `paket-20.diff`
  - 2026-12-10 Zug 4: keine Runde nötig
  - 2026-12-10 Zug 5: committet 8a8812cf · Nebenbefund Proposal §5.4 (»by identity« vs. `name`) → Queue, → Audit

## Abgleich

**Folge aus Paket 17 — `stagePoint()` hält die Kamera, wenn nach dem Zielen etwas wirft.**
Unverändert. `PickRegistry.ts:827–841`: `#aimAtNdc(camera)` (:834) setzt über
`setFromCamera()` (:511) die Kamera an `this.#raycaster`; danach rufen
`pickTarget.anchor.updateWorldMatrix(true, false)` (:835) und
`camera.getWorldDirection(this.#w)` (:837) Code des Aufrufers, und erst :839
`this.#letGoOfCamera()` — ohne `finally`. Wirft :835 oder :837, bleibt die Kamera
am Raycaster, gegen die Klassen-TSDoc (`PickRegistry.ts:164–165`: »a camera only
during a call that aims through it«) und den `### Fixed`-Eintrag von Paket 17
(`CHANGELOG.md:85`, nennt `stagePoint()` ausdrücklich).

Alle übrigen Stellen, die zielen, sind geprüft und lassen in einem `finally` los:
`#pickStage()` (:430–442), `#pickStageAsync()` (:444–492), `project()`
(:664–687; deckt `#seen()` :585 und damit das Zielen in :588). `#tolerancePass()`
ruft `#seen()` nur aus den beiden Pick-Pfaden. `screenBounds()` und `focusOrder()`
zielen nicht (`#aimAtNdc` steht nur in :500, :588, :834). Die einzige offene Stelle
ist `stagePoint()`.

Einordnung: Symptom von Paket 17 — dieselbe Ursache (die Registry lässt die Kamera
am Ende jedes zielenden Aufrufs los), an der einen Stelle nicht zu Ende gebracht.
Paket 17 ist committet (`23cbc096`), also ist dieses Paket der Nachtrag. Kette:
17 trägt kein `Folge von:`, dieses Paket ist die zweite Generation.

Nicht im Paket: `#occluded()` (:597–602) lässt bei einem werfenden `raycast()` eines
Occluders `this.#raycaster.far` auf der verkürzten Tiefe stehen. Das ist keine
Kamera und kein gehaltenes Objekt, und jedes Zielen setzt `far` neu (:510).

**Nebenbefund aus Paket 19 — `null` in den Optionen von `layoutText` wird still zum Default.**
Unverändert. `layoutText.ts:101–126` `resolveOptions()`: `options.align ?? 'left'`
(:102), `options.x ?? 0` (:118), `options.y ?? 0` (:119), `options.scale ?? 1`
(:121), `options.letterSpacing ?? 0` (:122), `options.lineHeight ?? font.lineHeight`
(:123). `null` für eines davon ergibt den Default, ohne Wort. `maxWidth` (:124,
`=== undefined`) und `fallback` (:106, `!== undefined`) lehnen `null` schon ab.
Vorbestehend: `git show 5ae68bb9:packages/twopoint5d/src/text/layoutText.ts` Z. 98,
114–119.

**Gleicher Ursache, in Zug 0 aufgenommen** (dieselbe Optionsfläche, dasselbe `??`,
dieselbe Regel; ohne sie bliebe die Ursache halb behoben):

- `layoutText.ts:304` — `layoutTextFor('layoutText', font, text, options ?? {})`:
  `layoutText(font, text, null)` legt mit den Defaults aus; Optionen, die kein
  Objekt sind (`5`, `'x'`, `[]`), werden gar nicht gelesen und so übergangen.
- `writeText.ts:62` — dasselbe `options ?? {}` für `writeText()`/`rewriteText()`.
- `writeText.ts:61` — `assertFinite(options?.z ?? 0, where, 'z')`: `z: null` wird 0.

Alle drei vorbestehend (`git show 5ae68bb9:…/layoutText.ts` Z. 280,
`…/writeText.ts` Z. 61–62).

Regel dazu: `AGENTS.md:206–208` »A value a public call or setter cannot use throws
… nothing is passed over or replaced without a word.« Die Ausnahmeliste dort
(:208–221) nennt keine Text-Option.

## Entscheidungen in Zug 0

- **`null` ablehnen, nicht als Default dokumentieren.** Die Library kennt beides
  (`new Display()` `maxFps` und `AdaptiveResolution` nehmen `null` dokumentiert als
  Default, `CHANGELOG.md:349–350`). Hier gilt Ablehnung: das Ziel im Plan sagt es,
  und im selben Optionsobjekt lehnen `maxWidth` und `fallback` `null` schon ab —
  so gilt für das ganze Objekt eine Regel. Ein Default entsteht nur für eine
  ausgelassene Option oder `undefined`.
- **Fehlerklasse wie für jeden anderen unbrauchbaren Wert der Option**, keine
  eigene Meldung für `null`: die Zahlen gehen durch `assertFinite()`/
  `assertPositiveFinite()` (`RangeError`, »… must be a finite number, got null«),
  `align` durch seine bestehende Prüfung (`TypeError`, »the align null is none of
  …«). Das deckt die TSDoc von `layoutText()` (`layoutText.ts:298–302`) schon ab,
  die `x`, `y` usw. »that is no finite number« ablehnt.
- **Optionen, die kein Objekt sind, mit `TypeError`** in der Form der Library:
  `${where}: the options must be an object, got ${describeValue(options)}`
  (Muster `StageDirector.ts:64`, `SpriteResources.ts:140`), geprüft mit `isRecord()`
  aus `src/utils/isRecord.ts` (lehnt auch Arrays und Funktionen ab). `undefined`
  bleibt »keine Optionen«.
- **Bruch.** Was bisher durchging, wirft jetzt. Nach »Entscheidungen« im Plan
  (Breaking Changes erlaubt, CHANGELOG samt Migrationshinweis) als `(**BREAKING**)`
  unter `### Changed` mit einem Absatz im Migration Guide; Commit `fix!:` wie Paket 17.
  Eigene Aufrufer, die `null` übergeben, gibt es nicht (geprüft: 275 Aufrufe von
  `layoutText(`/`writeText(`/`rewriteText(` in `apps/` und `packages/`, keiner mit
  `null`).
- **Kein neuer CHANGELOG-Eintrag für `stagePoint()`**: der `### Fixed`-Eintrag von
  Paket 17 (`CHANGELOG.md:85`, unter `[Unreleased]`, also änderbar) sagt das
  Verhalten schon zu; er wird um den Fall des Anchors ergänzt.

## Vorgehen

Vor dem ersten Edit `AGENTS.md` im Repo-Root lesen. Den Abschnitt »Konventionen«
in `./remediation-plan.md` einhalten: keine Finding-IDs, kein Rückblick auf den
Vorzustand in Code, Kommentaren, Doku und CHANGELOG (der »Before«-Block des
Migration Guides ist dessen festes Format und davon ausgenommen).

### Teil A — `stagePoint()` lässt die Kamera in einem `finally` los

A1. **Regressionstest zuerst**, in `packages/twopoint5d/src/picking/PickRegistry.spec.ts`,
`describe('letting go', …)` (beginnt :523), direkt hinter dem Test
`a camera a stage gave up is let go of after project() computed through it, while the stage stays registered`
(:575–589). Name:

`a camera a stage gave up is let go of after stagePoint() threw past its aim, while the stage stays registered`

Aufbau nach dem Muster der Nachbartests (`collect()` :525–530, `stageWith()`,
`anchorAt()`, `orthoCamera()`, `thrownBy()` :59, `at()`, `view` sind vorhanden;
`vi` ist schon importiert, :13):

```ts
test('a camera a stage gave up is let go of after stagePoint() threw past its aim, while the stage stays registered', async () => {
  const own = stageWith();
  const anchor = anchorAt(0, 0);
  picks.register({id: 'a', stage: own, anchor});
  const boom = new Error('boom');
  const ref = ((): WeakRef<OrthographicCamera> => {
    const camera = orthoCamera();
    own.camera = camera;
    // the anchor throws after stagePoint() aimed through the camera
    vi.spyOn(anchor, 'updateWorldMatrix').mockImplementationOnce(() => {
      throw boom;
    });
    expect(thrownBy(() => picks.stagePoint('a', at(5, 5), view))).toBe(boom);
    own.camera = orthoCamera();
    return new WeakRef(camera);
  })();
  await collect();
  expect(ref.deref(), 'the camera the stage gave up').toBeUndefined();
  expect(picks.targets(own)).toHaveLength(1);
});
```

Rot sehen (vor dem Fix hält der Raycaster die Kamera):
`cd packages/twopoint5d && pnpm vitest --run --project specs src/picking/PickRegistry.spec.ts -t 'stagePoint\(\) threw'`
— die Ausgabe des roten Laufs gehört in den Report.

A2. **Fix** in `packages/twopoint5d/src/picking/PickRegistry.ts` `stagePoint()`
(:827–841), in der Form von `#pickStage()` (:430–442): alles ab dem Zielen in
`try { … } finally { this.#letGoOfCamera(); }`, der lose Aufruf in :839 entfällt.
Prüfung, Lookup und `#ndc.set(…)` bleiben davor:

```ts
    // a drag goes on beyond the edge of the view: no bounds check of the point
    this.#ndc.set((point.x / view.width) * 2 - 1, 1 - (point.y / view.height) * 2);
    try {
      if (!this.#aimAtNdc(camera)) return undefined;
      pickTarget.anchor.updateWorldMatrix(true, false);
      const anchor = this.#v.setFromMatrixPosition(pickTarget.anchor.matrixWorld);
      this.#plane.setFromNormalAndCoplanarPoint(camera.getWorldDirection(this.#w), anchor);
      return this.#raycaster.ray.intersectPlane(this.#plane, target ?? new Vector3()) ?? undefined;
    } finally {
      this.#letGoOfCamera();
    }
```

Die TSDoc von `stagePoint()` und der Klasse bleibt, wie sie ist — sie sagt das
Verhalten schon zu.

A3. **CHANGELOG** `packages/twopoint5d/CHANGELOG.md`, `[Unreleased]` → `### Fixed`,
der bestehende Eintrag in :85 (»a `PickRegistry` holds a camera only during a call
that aims through it — … —, also where a `raycast()` of an object throws: …«):
»also where a `raycast()` of an object throws« wird zu »also where a `raycast()` of
an object or the `updateWorldMatrix()` of an anchor throws«. Sonst nichts an der Zeile.

### Teil B — die Optionen von `layoutText()`, `writeText()` und `rewriteText()` lehnen `null` ab

B1. **Regressionstests zuerst.**

`packages/twopoint5d/src/text/layoutText.spec.ts`, `describe('refusals', …)` (:412):

- in die `test.each`-Tabelle der `RangeError`s (:413–425) diese Zeilen anhängen:
  - `[{x: null}, 'layoutText: x must be a finite number, got null']`
  - `[{y: null}, 'layoutText: y must be a finite number, got null']`
  - `[{scale: null}, 'layoutText: scale must be a finite number above 0, got null']`
  - `[{letterSpacing: null}, 'layoutText: letterSpacing must be a finite number, got null']`
  - `[{lineHeight: null}, 'layoutText: lineHeight must be a finite number above 0, got null']`
  - `[{maxWidth: null}, 'layoutText: maxWidth must be a finite number above 0, got null']` (heute schon grün, hält die Regel fest)
- im Test `an align it does not know, with a TypeError` (:427–432) zusätzlich
  `{align: null as never}` → `TypeError` mit
  `"layoutText: the align null is none of 'left', 'center', 'right'"`.
- im Test `a fallback that is no single char, or no glyph of the font, with a TypeError`
  (:434–439) zusätzlich `{fallback: null as never}` → `TypeError` mit
  `'layoutText: the fallback null is no single char'` (heute schon grün, hält die Regel fest).
- neuer Test hinter dem `fallback`-Test:
  `options that are no object, with a TypeError — left out or undefined, they are the defaults`:
  `layoutText(font, 'A', null as never)` → `new TypeError('layoutText: the options must be an object, got null')`,
  ebenso `5` (`got 5`) und `[]` (`got []`); dazu
  `expect(layoutText(font, 'A', undefined)).toEqual(layoutText(font, 'A'))`.

`packages/twopoint5d/src/text/writeText.spec.ts`:

- Test `options it refuses are named as options of writeText` (:208–215): vor der
  Zeile mit `sprites.spritePool?.usedCount` zusätzlich
  `{z: null as never}` → `'writeText: z must be a finite number, got null'` und
  `writeText(sprites, font, 'A', null as never)` → `'writeText: the options must be an object, got null'`.
- Test `options it refuses are named as options of rewriteText` (:396ff): dieselben
  zwei Fälle mit `rewriteText(sprites, [], font, 'A', …)` und dem Präfix `rewriteText:`.

Rot sehen:
`cd packages/twopoint5d && pnpm vitest --run --project specs src/text/layoutText.spec.ts src/text/writeText.spec.ts`
— rot sind die `null`-Zeilen von `x`, `y`, `scale`, `letterSpacing`, `lineHeight`,
`align`, `z` und die Optionen `null`, `5`, `[]`. Die Ausgabe gehört in den Report.

B2. **Fix** in `packages/twopoint5d/src/text/layoutText.ts`:

- `import {isRecord} from '../utils/isRecord.js';` zu den Imports.
- `layoutText()` (:303–305): `return layoutTextFor('layoutText', font, text, options);`
- `layoutTextFor()` (:308): Parameter `options: TextLayoutOptions | undefined`; die
  Prüfung des Texts (:309–311) bleibt die erste.
- `resolveOptions()` (:101): Parameter `given: TextLayoutOptions | undefined`, als
  erste Anweisungen:

  ```ts
  // left out, the options are the defaults; null, an array or a number is refused, not read as none
  if (given !== undefined && !isRecord(given)) {
    throw new TypeError(`${where}: the options must be an object, got ${describeValue(given)}`);
  }
  const options: TextLayoutOptions = given === undefined ? {} : given;
  ```

  und jedes `??` auf einer Option durch `=== undefined ? <default> : options.<name>`
  ersetzen, wie `maxWidth` in :124 es schon tut:
  `align` (:102, Default `'left'`), `x` (:118, `0`), `y` (:119, `0`), `scale` (:121,
  `1`), `letterSpacing` (:122, `0`), `lineHeight` (:123, `font.lineHeight`). Die
  Prüfungen dahinter (`ALIGNS.includes`, `assertFinite`, `assertPositiveFinite`)
  bleiben und lehnen `null` dann von selbst ab. Die `??` in `entriesOf()`
  (:142, :154, :165) betreffen Glyphen, keine Optionen — nicht anfassen.
- TSDoc `TextLayoutOptions` (:6): hinter den ersten Satz »An option left out, or
  `undefined`, takes its default; `null` is no value of any option and is refused
  like any other value the option cannot use.«
- TSDoc `layoutText()` (:301–302): in `@throws {TypeError}` vorn »options that are no
  object — `null`, an array —,« ergänzen.

`packages/twopoint5d/src/text/writeText.ts` `prepare()` (:61–62):

```ts
  const z = assertFinite(options?.z === undefined ? 0 : options.z, where, 'z');
  return {layout: layoutTextFor(where, font, text, options), z};
```

`null` und Nicht-Objekte als Optionen lehnt dann `layoutTextFor()` mit dem `where`
von `writeText`/`rewriteText` ab, bevor ein Sprite entsteht (der Aufbau der Sprites
kommt erst hinter `prepare()`). Die TSDoc von `writeText()`/`rewriteText()`
(:143, :188: »every refusal of {@link layoutText}, and a `z` that is no finite
number«) deckt das ab und bleibt.

B3. **Doku**:

- `packages/twopoint5d/docs/text.md`, unter der Optionstabelle (:105–114), als eigener
  Satz vor »**Coordinates.**«: »An option left out — or `undefined` — takes the
  default of the table; `null` is refused like any value the option cannot use.«
- `docs/text.md`, Absatz **Refusals.** (:198–213): hinter »… each naming the option.«
  einfügen: »Options that are no object — `null`, an array, a number — are refused
  with a `TypeError`.«
- `packages/twopoint5d/docs/proposals/dynamic-atlas-and-bitmap-text.md` §5.4,
  Aufzählung der Ablehnungen (:600–608): ein neuer Punkt zwischen dem Punkt zu
  `scale` … `fallback` (:602–606) und »a text that is no string« (:607):
  »- `null` for any of these options, refused as the value it is — an option left
  out or `undefined` takes its default —, and options that are no object — `null`,
  an array — a `TypeError`: `layoutText: the options must be an object, got null`;«
  Die Zeilen auf die Umbruchbreite der Nachbarzeilen bringen.

B4. **CHANGELOG** `packages/twopoint5d/CHANGELOG.md`, nach dem Skill `updating-changelog`:

- `[Unreleased]` → `### Changed`, neuer Eintrag direkt hinter dem Eintrag zu
  `align`/`fallback` (:46):
  »- `layoutText()`, `writeText()` and `rewriteText()` refuse `null` for an option
  with the error of any value that option cannot use — a `RangeError` for `x`, `y`,
  `z`, `scale`, `letterSpacing` and `lineHeight`, a `TypeError` for `align` —, and
  options that are no object — `null`, an array, a number — with a `TypeError`; an
  option left out or `undefined` takes its default (see "Writing text into sprites"
  in `docs/text.md`) (**BREAKING**). See the Migration Guide«
- `### Migration Guide`, Abschnitt `#### Input refused where it is taken` (:173–203):
  am Ende ein Absatz mit **Before**/**After** im Format der Absätze davor:
  »An option of `layoutText()`, `writeText()` and `rewriteText()` takes its default
  when it is left out or `undefined`; `null` throws, as do options that are no
  object. A value that comes as `null` out of JSON or a settings store is handed in
  as `undefined`.«

  **Before**

  ```ts
  writeText(sprites, font, label, {x: 0, y: 0, lineHeight: settings.lineHeight});
  ```

  **After**

  ```ts
  writeText(sprites, font, label, {x: 0, y: 0, lineHeight: settings.lineHeight ?? undefined});
  ```

### Abschluss

- `pnpm run ci` muss grün sein (Baseline grün).
- Die geänderten Dateien vor dem Verlassen ganz lesen (`PickRegistry.ts` um
  `stagePoint()` samt Nachbarn) und melden, was darin falsch ist und nicht zum
  Paket gehört — nicht beheben.
- Nicht committen.

## Findings im Volltext

**Folge aus Paket 17 · low · `packages/twopoint5d/src/picking/PickRegistry.ts` `stagePoint()` (Aufruf von `#letGoOfCamera()` um :685, jetzt :839)**
— `#letGoOfCamera()` aus Paket 17 steht in `stagePoint()` nicht in einem `finally`;
wirft nach dem Zielen etwa ein überschriebenes `updateWorldMatrix()` des Anchors,
bleibt die Kamera am Raycaster, gegen die Klassen-TSDoc (vom Implementierer gelesen,
nicht durch Test belegt; Folge von Paket 17).
Empfehlung (aus dem Plan): `stagePoint()` gibt die Kamera auch dann frei, wenn nach
dem Zielen etwas wirft.

**Nebenbefund aus Paket 19 · low · `packages/twopoint5d/src/text/layoutText.ts` `resolveOptions()`**
— `null` für `align`, `x`, `y`, `scale`, `letterSpacing`, `lineHeight` wird per `??`
still zum Default, gegen »nothing is passed over or replaced without a word« in
AGENTS.md. Urteil: → Scope (mit der Folge aus Paket 17 in Paket 20).
Empfehlung (aus dem Plan): `layoutText` lehnt `null` in seinen Optionen ab, statt es
still durch den Default zu ersetzen.

**Gleicher Ursache, Zug 0 · low · `packages/twopoint5d/src/text/layoutText.ts:304`, `writeText.ts:61`, `:62`**
— `options ?? {}` übergeht `null` und jeden Nicht-Objekt-Wert als Optionen von
`layoutText()`, `writeText()`, `rewriteText()`; `options?.z ?? 0` macht `z: null` zu 0.
Vorbestehend seit `5ae68bb9`. → Scope, gleiche Ursache, in dieses Paket.

## Urteil des Reviewers

- Teil A (Folge aus 17): behoben — `src/picking/PickRegistry.ts` `stagePoint()`, ab `#aimAtNdc()` in `try`, `#letGoOfCamera()` im `finally`; Regressionstest in `PickRegistry.spec.ts` (`letting go`); CHANGELOG `Fixed` ergänzt
- Teil B (Nebenbefund aus 19 samt `writeText.ts`-Stellen): behoben — `src/text/layoutText.ts` `resolveOptions()` (`=== undefined`, `isRecord()`), `src/text/writeText.ts` `prepare()` (`z`); TSDoc `@throws`; `docs/text.md`, Proposal §5.4; CHANGELOG `Changed` **BREAKING** samt Migration Guide
- Klein: `docs/text.md:215` nach dem Einfügen nicht neu umbrochen (163 Zeichen)
- Nebenbefund des Implementierers: Proposal §5.4 erster Punkt nennt Prüfung »by identity«, Code prüft nach `name` — vorbestehend, Urteil → Audit nach der Entscheidung zu Paket 20
