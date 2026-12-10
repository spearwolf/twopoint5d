# Paket 10d — `TextureResource`: Shape-Klassen in eigene Module

Gehört zu `./remediation-plan.md`. Dort stehen Marke, Hash und der Stand des
Laufs, hier die Einzelheiten dieses Pakets. Bei Widerspruch gilt der Plan.

- Findings: READ-003 (low), Teil `TextureResource`
- Ziel: `ImageTextureResource`, `TileSetTextureResource` und `AtlasTextureResource` stehen in eigenen Modulen, und der Zugriff auf den `ShapeContext` läuft über ein Symbol aus `src/texture/internals.ts` statt über den `static {}`-Block der Basisklasse.
- Modell: mittlere Stufe
- Effort: medium
- Dateien (alle unter `packages/twopoint5d/`):
  - `src/texture/TextureResource.ts` — wird das Sammelmodul (neu geschrieben, Inhalt unten)
  - `src/texture/textureResourceBase.ts` — neu: die Basisklasse samt gemeinsamer Helfer
  - `src/texture/ImageTextureResource.ts`, `src/texture/TileSetTextureResource.ts`, `src/texture/AtlasTextureResource.ts` — neu, je eine Shape-Klasse
  - `src/texture/internals.ts` — neues Symbol `shapeContext`, Kopfsatz
  - `src/texture/TextureResource.spec.ts` — zwei Charakterisierungs-Specs, sonst unverändert
  - `docs/architecture.md` §2 `texture/` — ein Satz
  - `docs/resource-lifecycle.md:28` — Link-Ziel
  - nicht: `public-api.ts`, `TextureStore.ts`, `ResourceFollower.ts`, die anderen Specs, CHANGELOG (veröffentlichte Fläche Name für Name gleich, Signaturen gleich)
- Vorgehen: Abschnitte »Regeln für dieses Paket«, »Der Zyklus und wie er sich löst« und »Vorgehen« unten
- Verify (vom Repo-Root, mit `set -o pipefail`):
  `pnpm run ci && W=/tmp/claude-1000/s/414776442876/scratchpad/remediation && node --input-type=module - -- packages/twopoint5d src/index.ts < $W/paket-10.listExports.mjs | sed 's/^[^:]*: //' | tr ',' '\n' | sed 's/^ *//' | grep -v '^$' | diff $W/paket-10.exports-before.txt -`
  — der zweite Teil hält die Exporte von `src/index.ts` Name für Name (Wert oder Typ) gegen die
  Baseline aus Paket 10 (590 Namen); in Zug 0 gegen HEAD `f3b078da` mit `exit=0` geprüft. Die
  Signaturen hält `expectTypeOf` in `TextureResource.spec.ts` (`:2402–2452`), `checkPkgTypes` und
  `checkNameableTypes` im Gate.
- Commit: `refactor(texture): give the image, tile set and atlas resources a module each beside their base, which they reach through a key of internals.ts, and name the module that hands the base its shapes in the package's sideEffects, since it does so as it loads`
- Verlauf:
  - 2026-12-10 Zug 0 (A): Detailplan steht · READ-003 (Teil `TextureResource`) unverändert — `TextureResource.ts` seit `29a9a1b7` unberührt, 1835 Zeilen, alle Fundstellen aus Zug 0 von 10 auf denselben Zeilen (`ShapeContext` `:304`, `shapeContextOf` `:325`, Klasse `:407`, `static {}` `:457–459`, Shapes `:1165`/`:1215`/`:1373`, Fabriken `:408`/`:419`/`:438`) · Zyklus gelöst über `setShapeClasses()` aus dem Sammelmodul, Basis importiert die Shapes nur als Typ · Sammelmodul behält den Namen `TextureResource.ts`, Basis neu `textureResourceBase.ts` · zwei Charakterisierungs-Specs vor dem Umbau · keine offenen Folgen im Plan, aus »Offene Befunde« nichts mit derselben Ursache, keine neuen Nebenbefunde · Export-Probe aus Paket 10 gegen HEAD grün (590 Namen) · Restplan unverändert
  - 2026-12-10 Zug 1: Implementierer beauftragt (Modell sonnet, Effort medium), Brief `paket-10d.impl-0.brief.md`, Report `paket-10d.impl-0.json`
  - 2026-12-10 Zug 2: Report FERTIG_MIT_VORBEHALT (session b1cd0030), neu `textureResourceBase.ts` (1137 Zeilen), `ImageTextureResource.ts` (61), `TileSetTextureResource.ts` (161), `AtlasTextureResource.ts` (531), geändert `TextureResource.ts` (26), `internals.ts`, `TextureResource.spec.ts`, `docs/architecture.md`, `docs/resource-lifecycle.md`, `package.json` (`"sideEffects": ["**/texture/TextureResource.js"]`, ungeplant: mit `false` überspringt rolldown das Sammelmodul samt `setShapeClasses()`, `fromImage()` wirft) · zwei Charakterisierungs-Specs grün auf altem Code · Arbeitsbaum schmutzig · eigener Verify exit=0 (`paket-10d.verify.log`)
  - 2026-12-10 Zug 3: Reviewer beauftragt (opus, medium), Diff `paket-10d.diff`, Report `paket-10d.review-0.json`
  - 2026-12-10 Zug 3: Urteil »committbar«, READ-003 (Teil `TextureResource`) behoben, kein kritischer Befund, ein wichtiger (Commit-Message nennt `sideEffects` nicht — in der Paketdatei nachgezogen, kein Projektcode), drei kleine · Diff `paket-10d.diff`
  - 2026-12-10 Zug 4: keine Runde (der eine wichtige Befund betraf nur die Commit-Message dieser Datei)
  - 2026-12-10 Zug 5: Commit 6ea56227, Verify `paket-10d.verify.log` exit=0 (nach dem Verify keine Codeänderung)

## Regeln für dieses Paket

Aus dem Schnitt von Paket 10, für 10d ausgelegt:

1. **Verhalten bleibt.** Kein Bugfix in diesem Paket. Jede bestehende Spec bleibt in ihren
   Erwartungen unverändert grün; `TextureResource.spec.ts`, `TextureStore.spec.ts` und
   `ResourceFollower.spec.ts` werden nicht aufgeteilt und ändern ihre Importe nicht.
2. **Erst festhalten, dann umbauen.** Die zwei Charakterisierungs-Specs aus Schritt 1 entstehen
   auf dem unveränderten Code und laufen dort grün, bevor eine Zeile verschoben wird. Der grüne
   Lauf auf dem alten Stand gehört in den Report (Kommando und Ausgabe).
3. **Körper zeilengleich.** Verschoben wird per Zeilenbereich aus `git show HEAD:…` (`sed -n`,
   `awk`), nicht abgetippt. Erlaubt sind nur die Ersetzungen, die unten stehen, die Importe jedes
   Moduls und die genannten Kommentare. Prüfe jede neue Datei mit `diff` gegen ihren Bereich aus
   `git show HEAD:packages/twopoint5d/src/texture/TextureResource.ts` und nenne im Report jede
   Abweichung außer den geplanten.
4. **Kein Hot Path betroffen.** `src/texture/` hat keine Allokations-Specs; die
   Coverage-Schwellen halten, weil nur Code wandert.
5. **Öffentliche Fläche gleich.** `public-api.ts` bleibt unberührt und importiert weiter aus
   `./TextureResource.js`; die drei Shape-Klassen bleiben öffentlich, `textureResourceBase.ts`
   und alle neu exportierten Helfer sind intern (`@internal`, nicht in `public-api.ts`). Der
   Verify prüft die Exporte von `src/index.ts` Name für Name gegen die Baseline aus Paket 10.

## Der Zyklus und wie er sich löst

Die statischen Fabriken der Basis (`fromImage()` `:408`, `fromTileSet()` `:419`, `fromAtlas()`
`:438`) bauen die drei Shapes, und jede Shape erweitert die Basis. Importieren sich Basis- und
Shape-Modul gegenseitig, wirft beim Laden ein `class … extends TextureResource` einen
`ReferenceError`, sobald die Basis zuerst betreten wird: ihr Import lässt das Shape-Modul vor dem
Rumpf der Basis laufen. Das gilt in jeder Importreihenfolge des Sammelmoduls, weil die Basis
mehrere Shapes importieren müsste.

Weg (entschieden in Zug 0): **die Basis importiert ihre Shapes zur Laufzeit gar nicht**, nur als
Typ. Die Graphen laufen in eine Richtung: `textureResourceBase.ts` ← drei Shape-Module ←
`TextureResource.ts`. Das Sammelmodul übergibt der Basis beim Laden die drei Klassen mit
`setShapeClasses()`; die Fabriken lesen sie aus einer modul-lokalen Variablen. Das ist dasselbe
Muster wie heute `let shapeContextOf` (`TextureResource.ts:325`): ohne Initialwert deklariert,
beim Laden zugewiesen. Weil `public-api.ts`, `TextureStore.ts`, `ResourceFollower.ts` und alle
Specs aus `./TextureResource.js` importieren, ist die Zuweisung vor jedem Fabrikaufruf gelaufen.

Verworfen: (a) die Fabriken im Sammelmodul als statische Properties zuweisen — machte aus den
drei Methoden im veröffentlichten `.d.ts` Properties; (b) ein Hub, über den Basis und Shapes sich
gegenseitig importieren — hinge an der Reihenfolge der `export … from`-Zeilen und bräche, sobald
jemand die Basis direkt importiert. Das Sammelmodul heißt `TextureResource.ts`, damit der Import,
den jeder zuerst rät, der richtige ist; die Basis bekommt den Namen, der »nicht direkt
importieren« sagt.

## Vorgehen

Zeilennummern gelten für HEAD `f3b078da`, `src/texture/TextureResource.ts` mit 1835 Zeilen (seit
`29a9a1b7` unberührt).

### 1. Charakterisierungs-Specs, auf dem alten Code

In `src/texture/TextureResource.spec.ts`, in `describe('setters on the wrong shape', …)` (ab
`:2304`), hinter dem letzten Test dort (`'a disposed resource swallows the write instead of
throwing'`, endet `:2398`; das `describe` schließt `:2399`):

```ts
    test.each([
      ['image', 'tileSetOptions'],
      ['image', 'atlasUrl'],
      ['image', 'atlasJson'],
      ['image', 'overrideImageUrl'],
      ['image', 'atlasAdapter'],
      ['image', 'playback'],
      ['image', 'frameBasedAnimationsData'],
      ['tileset', 'atlasUrl'],
      ['tileset', 'atlasJson'],
      ['tileset', 'overrideImageUrl'],
      ['tileset', 'atlasAdapter'],
      ['tileset', 'playback'],
      ['atlas', 'tileSetOptions'],
    ] as const)(
      'a %s resource refuses a write to %s, an input of another shape, answers undefined for it, and stays silent once disposed',
      (type, input) => {
        const resource =
          type === 'image'
            ? new ImageTextureResource('shape')
            : type === 'tileset'
              ? new TileSetTextureResource('shape')
              : new AtlasTextureResource('shape');
        const article = type === 'tileset' ? 'a' : 'an';

        expect(() => Reflect.set(resource, input, undefined)).toThrow(
          new TypeError(`TextureResource "shape" is ${article} "${type}" resource and has no "${input}"`),
        );
        expect(Reflect.get(resource, input)).toBeUndefined();
        expect(Object.hasOwn(resource, input)).toBe(false);

        resource.dispose();

        expect(() => Reflect.set(resource, input, undefined)).not.toThrow();
      },
    );
```

In `describe('the types of the shapes', …)` (ab `:2401`), hinter dem ersten Test (endet `:2415`):

```ts
    test('the static factories build an instance of the class of their shape', () => {
      const image = TextureResource.fromImage('hero', 'hero.png');
      const tiles = TextureResource.fromTileSet('tiles', 'tiles.png', {tileWidth: 16, tileHeight: 16});
      const atlas = TextureResource.fromAtlas('deco', 'deco.json');

      expect(image).toBeInstanceOf(ImageTextureResource);
      expect(tiles).toBeInstanceOf(TileSetTextureResource);
      expect(atlas).toBeInstanceOf(AtlasTextureResource);

      for (const resource of [image, tiles, atlas]) resource.dispose();
    });
```

Beide halten fest, was heute nur in den TSDocs der drei Klassen steht (»It has no input of another
shape: … in JavaScript the write throws a `TypeError`, while reading one answers `undefined`«)
bzw. was `expectTypeOf` in `:2402` nur für die Typen prüft — und genau die Verdrahtung, die dieses
Paket über vier Module verteilt (`refuseInputsOfOtherShapes()`-Aufrufe, Klassen der Fabriken).
Lauf: `pnpm --filter @spearwolf/twopoint5d exec vitest --run src/texture/TextureResource.spec.ts`
auf dem unveränderten Code, grün. Passt die Formatierung nicht zu Biome, formatiert
`pnpm exec biome format --write` sie; der Inhalt bleibt.

### 2. `src/texture/internals.ts`

Hinter `atlasAdapterPicker` (endet `:58`) ein neuer Export:

```ts
/**
 * The field of a `TextureResource` that holds what the class of its shape reaches of the base: the
 * signals its inputs and effects read and write, and its part of the load bookkeeping. The base
 * builds it in its constructor.
 */
export const shapeContext: unique symbol = Symbol('TextureResource.shapeContext');
```

Der Kopfkommentar `:1–3` nennt heute nur `TextureStore`, obwohl das Modul auch die Schlüssel von
`TextureAtlas` trägt; er wird ersetzt durch:

```ts
// The keys and types through which modules of `src/texture/` reach the parts of a `TextureResource`
// or a `TextureAtlas` that belong to them and not to their callers: the store, the classes of the
// three shapes of resource, and the atlases. This module is not in `public-api.ts`, so that nobody
// outside `src/texture/` can name them.
```

Der Import `import type {TextureResourceErrorEvent} from './TextureResource.js';` bleibt
(nur Typ, läuft über das Sammelmodul).

### 3. `src/texture/textureResourceBase.ts` (neu)

Kopfkommentar als erste Zeilen:

```ts
// The base of the three shapes of texture resource. Only the modules of the shapes import this one;
// everything else imports from `TextureResource.ts`, which brings the base and its shapes together
// and hands the base the classes of its shapes.
```

Inhalt aus HEAD, in dieser Reihenfolge:

- `:1–30` Importe — nur, was die Basis noch braucht (Biome `noUnusedImports` und `useImportType`
  entscheiden; `TextureAtlas`, `TileSet`, `TileSetOptions`, `TexturePackerJsonData` sind hier nur
  noch Typen, `touch`, `fetchAtlasJson`, die Adapter-Funktionen, `isObject`, `AtlasJsonResponse`
  fallen weg). Neu: `import {shapeContext} from './internals.js'` (zu den übrigen Importen von dort)
  und `import type` von `AtlasTextureResource`, `ImageTextureResource`, `TileSetTextureResource`
  aus ihren neuen Modulen — nur Typen, also kein Laufzeitzyklus.
- `:32` `FrameBasedAnimationsDataShape` und `:40–51` `animationDataShape` — `animationDataShape`
  wird mit `/** @internal */` exportiert (TileSet- und Atlas-Shape lesen sie). `:34–38`
  `AtlasAdapterResultShape` gehört **nicht** hierher (Atlas).
- `:53–138` unverändert (öffentliche Typen und Konstanten).
- `:140–148` `cmpTexClasses`, `:150–162` `cmpShallow` — `cmpShallow` mit `/** @internal */`
  exportiert.
- `:164–165` `OnDispose`/`OnError`.
- `:167–171` `reportError`, mit `/** @internal */` exportiert. Der Kommentar `:167–168` sagt
  »because the three shapes of resource below need it as well« — »below« stimmt nicht mehr;
  ersetzen durch:

  ```ts
  // every error event of a resource goes out here, so that its payload is held to the type; at module
  // level, because the classes of the three shapes need it as well and reach no # method of the base
  ```

- `:173–183` `disposeCaught`.
- `:185–196` `DERIVED_FROM_IMAGE_PRIORITY`, mit `/** @internal */` exportiert, Kommentar unverändert.
- `:198–222` `LoadStep`, `ALL_SUBTYPES`, `SUBTYPES_HELD_BACK_BY_STEP`, `SUBTYPES_BUILT_BY_TYPE`.
- `:224–231` `wrongAnimationDataError`, mit `/** @internal */` exportiert.
- `:233–243` `wrongShapeError` (bleibt modulintern, `refuseInputsOfOtherShapes()` liest es).
- `:300–321` `ShapeContext` (nicht exportiert). Der Kommentar `:300–303` wird ersetzt durch:

  ```ts
  // What the class of a shape reaches of the base: the signals of the base its inputs and effects
  // read and write, and the parts of the load bookkeeping a shape takes part in. The base builds it
  // once in its constructor and keeps it under the key `shapeContext` of `internals.ts`, which is
  // not in `public-api.ts`: nothing outside `src/texture/` reaches it.
  ```

- `:323–325` (`shapeContextOf` samt Kommentar) **entfällt** und wird ersetzt durch:

  ```ts
  // The classes of the three shapes, for the factories below. Each extends the base, so this module
  // cannot import them back: entered here, the import would run a shape module first, whose
  // `extends` meets a base that is not defined yet. `TextureResource.ts`, the module the rest of the
  // library imports all four from, hands them over with `setShapeClasses()` as it loads.
  interface ShapeClasses {
    readonly image: new (id: string) => ImageTextureResource;
    readonly tileset: new (id: string) => TileSetTextureResource;
    readonly atlas: new (id: string) => AtlasTextureResource;
  }

  let shapeClasses: ShapeClasses;

  /** @internal */
  export const setShapeClasses = (classes: ShapeClasses): void => {
    shapeClasses = classes;
  };
  ```

- `:327` `export interface TextureResource extends EventizedObject {}`.
- `:329–1156` TSDoc und Klasse `TextureResource` mit genau diesen Ersetzungen:
  - `:409` `new ImageTextureResource(id)` → `new shapeClasses.image(id)`
  - `:426` `new TileSetTextureResource(id)` → `new shapeClasses.tileset(id)`
  - `:445` `new AtlasTextureResource(id)` → `new shapeClasses.atlas(id)`
  - `:457–459` der `static {}`-Block entfällt samt Leerzeile davor oder danach
  - `:497` `readonly #context: ShapeContext;` →
    `/** @internal */` + `readonly [shapeContext]: ShapeContext;`
  - `:690` `this.#context = {` → `this[shapeContext] = {`
- `:1790–1794` `AnyTextureResource` mit seinem TSDoc — bleibt in der Basis, direkt hinter der Klasse
  (die Basis kennt die drei Typen ohnehin, und `{@link AnyTextureResource}` im TSDoc der Klasse
  `:338` bleibt auflösbar).
- `:1796–1812` `refuseInputsOfOtherShapes` samt Kommentar, mit `/** @internal */` exportiert;
  `:1807` `if (shapeContextOf(this).isDisposed()) return;` →
  `if (this[shapeContext].isDisposed()) return;`

### 4. Die drei Shape-Module (neu)

Jedes importiert `TextureResource` und seine Helfer aus `./textureResourceBase.js` — **nie** aus
`./TextureResource.js` (sonst Laufzeitzyklus mit dem Sammelmodul) — und `shapeContext` aus
`./internals.js`. In jeder Klasse wird `readonly #context = shapeContextOf(this);` zu
`readonly #context = this[shapeContext];`; sonst bleiben die Körper zeilengleich.

- `src/texture/ImageTextureResource.ts`: `:1158–1205` (TSDoc und Klasse), darunter der Aufruf
  `:1814–1822` `refuseInputsOfOtherShapes(ImageTextureResource, […])`.
- `src/texture/TileSetTextureResource.ts`: `:1207–1351`, darunter `:1823`
  `refuseInputsOfOtherShapes(TileSetTextureResource, […])`. Braucht aus der Basis `cmpShallow`,
  `DERIVED_FROM_IMAGE_PRIORITY`, `animationDataShape`, `wrongAnimationDataError`,
  `refuseInputsOfOtherShapes`; dazu `TileSet` als Wert, `describeValue`, `batch`/`createEffect`/
  `createSignal`.
- `src/texture/AtlasTextureResource.ts`: zuerst die Helfer, die nur die Atlas-Shape liest, in der
  Reihenfolge von HEAD: `:34–38` `AtlasAdapterResultShape`, `:245–255` `derivedImageUrlError`,
  `:257–264` `imageNamedBy`, `:266–288` `unreadableAtlasJsonError`, `:290–292`
  `BUILT_IN_ATLAS_ADAPTERS`/`pickBuiltInAtlasAdapter`, `:294–298` `FetchedAtlasJson` (alle
  modulintern); dann `:1353–1788` (TSDoc und Klasse); darunter `:1824`
  `refuseInputsOfOtherShapes(AtlasTextureResource, ['tileSetOptions'])` und `:1826–1835` das
  `Object.defineProperty(AtlasTextureResource.prototype, 'imageUrl', …)` samt Kommentar, mit
  `:1832` `if (shapeContextOf(this).isDisposed()) return;` →
  `if (this[shapeContext].isDisposed()) return;`. Braucht aus der Basis `TextureResource`,
  `cmpShallow`, `reportError`, `DERIVED_FROM_IMAGE_PRIORITY`, `animationDataShape`,
  `wrongAnimationDataError`, `refuseInputsOfOtherShapes`.

Die Aufrufe von `refuseInputsOfOtherShapes()` laufen heute hinter allen drei Klassen; jeder setzt
nur Accessoren auf den Prototyp seiner eigenen Klasse, darum ändert der Umzug unter die jeweilige
Klasse nichts.

### 5. `src/texture/TextureResource.ts` — das Sammelmodul

Die Datei wird ganz ersetzt, durch genau dies (Biome darf formatieren; ruft Biome nach einer
anderen Form der Re-Exporte, folge ihm und nenne es im Report):

```ts
// A texture resource is one of three shapes on a common base: the base lives in
// `textureResourceBase.ts`, each shape in a module of its own. This module brings the four together,
// and the rest of the library imports them from here — only the modules of the shapes import the base
// directly. It hands the base the classes of its shapes, which `TextureResource.fromImage()`,
// `fromTileSet()` and `fromAtlas()` build: they extend the base, so the base cannot import them.

import {AtlasTextureResource} from './AtlasTextureResource.js';
import {ImageTextureResource} from './ImageTextureResource.js';
import {TileSetTextureResource} from './TileSetTextureResource.js';
import {setShapeClasses} from './textureResourceBase.js';

setShapeClasses({image: ImageTextureResource, tileset: TileSetTextureResource, atlas: AtlasTextureResource});

export {AtlasTextureResource, ImageTextureResource, TileSetTextureResource};
export {
  type AnyTextureResource,
  TextureResource,
  type TextureResourceErrorEvent,
  TextureResourceEvents,
  type TextureResourceSubType,
  TextureResourceSubtypes,
  type TextureResourceType,
} from './textureResourceBase.js';
```

Das sind genau die Namen, die `public-api.ts:73–84`, `TextureStore.ts:27–33`,
`ResourceFollower.ts:2` und die drei Specs aus `./TextureResource.js` holen.

### 6. Doku

- `packages/twopoint5d/docs/architecture.md` §2 `texture/`: hinter dem Satz, der auf »… which
  `type` narrows.« endet (`:145`), einfügen:

  > The base lives in `textureResourceBase.ts` and each shape in a module of its own,
  > `ImageTextureResource.ts`, `TileSetTextureResource.ts` and `AtlasTextureResource.ts`; a shape
  > reaches the signals and the load bookkeeping of the base through the key `shapeContext` of
  > `internals.ts`. `TextureResource.ts` brings the four together and is the one module the rest
  > of the library imports them from: it hands the base the classes of its shapes, which
  > `fromImage()`, `fromTileSet()` and `fromAtlas()` build, since the base cannot import the
  > classes that extend it.

  Absatz danach neu umbrechen wie der Rest des Abschnitts (rund 100 Zeichen).
- `packages/twopoint5d/docs/resource-lifecycle.md:28`: Link-Ziel
  `../src/texture/TextureResource.ts` → `../src/texture/textureResourceBase.ts` (der Satz spricht
  vom Dispose der Basis, und der steht dort); Linktext bleibt `` `TextureResource` ``.
- Kein CHANGELOG: veröffentlichte Namen und Signaturen bleiben gleich.

### 7. Selbstkontrolle vor dem Report

- `grep -rn "shapeContextOf\|static {" packages/twopoint5d/src/texture/` findet nichts.
- `grep -rn "from './textureResourceBase.js'" packages/twopoint5d/src` nennt nur die drei
  Shape-Module und `TextureResource.ts`.
- `grep -n "from './TextureResource.js'" packages/twopoint5d/src/texture/{Image,TileSet,Atlas}TextureResource.ts packages/twopoint5d/src/texture/textureResourceBase.ts`
  findet nichts.
- Kommentare in den verschobenen Bereichen, die auf die Lage in einer Datei zeigen (»below«,
  »above«, »this module«), stimmen am neuen Ort; die bekannten stehen oben, weitere im Report
  nennen.
- Verify laufen lassen (Kommando im Kopf dieser Datei).

## Abgleich (Zug 0, 2026-12-10)

**READ-003, Teil `TextureResource` — unverändert.** Das Audit zählte `TextureResource.ts:403` bei
1818 Zeilen; Paket 5 (`29a9a1b7`) hat die Datei auf 1835 Zeilen gebracht, seitdem ist sie
unberührt (`git log -- packages/twopoint5d/src/texture/TextureResource.ts`). Am Code: Basisklasse
`:407`, drei Shape-Klassen `:1165`, `:1215`, `:1373`, Friend-Zugriff über
`let shapeContextOf` (`:325`) und den `static {}`-Block (`:457–459`), den jede Shape in
`readonly #context = shapeContextOf(this)` (`:1168`, `:1218`, `:1376`) und
`refuseInputsOfOtherShapes()`/das Atlas-`imageUrl` (`:1807`, `:1832`) lesen. `internals.ts`
trägt schon dieselbe Art Schlüssel für den Store (`changeRefCount`, `imageSource`,
`loadFailureFor`, `subTypesOutOfReach`, `atlasAdapterPicker`) — die Empfehlung des Audits setzt
das Muster fort.

Importeure von `./TextureResource.js` (grep über `packages/`, `apps/`, `scripts/`): nur in
`src/texture/` — `public-api.ts`, `TextureStore.ts`, `ResourceFollower.ts`, `internals.ts` (Typ),
`TextureResource.spec.ts`, `TextureStore.spec.ts`, `ResourceFollower.spec.ts`. Kein `vi.mock` auf
das Modul. Die Browser-Tests importieren das gebaute Paket. Katalog, Skill und Skripte nennen die
Datei nicht; die einzige Doku mit Pfad ist `docs/resource-lifecycle.md:28`.

Build-Rahmen: Root-`tsconfig.json` mit `stripInternal: true` (`:49`), `useDefineForClassFields:
false` (`:54`), `verbatimModuleSyntax: true` (`:56`) — `@internal`-Member und -Exporte fallen aus
dem `.d.ts`, `import type` verschwindet aus dem JS. Biome: `organizeImports` aus (`biome.jsonc:71`),
keine Zyklen-Regel; `checkNameableTypes` hat keine Ausnahme für `TextureResource` (nur
`TextureFactory`, `TextureStore`), also kein Schlüssel, der mit dem Umzug veraltet.

**Triage.** Unter den erledigten Paketen steht keine offene `Folgen:`-Zeile (1c → Paket 11, 7 →
Paket 12, 1e gegenstandslos; alle übrigen »keine«/»—«). In »Offene Befunde« betrifft kein Eintrag
`src/texture/TextureResource.ts` oder die Shape-Struktur; nichts teilt die Ursache. Der Kopfsatz
von `internals.ts` nennt nur `TextureStore`, obwohl das Modul auch die Schlüssel von `TextureAtlas`
trägt — derselbe Satz wird für die Shapes ohnehin neu geschrieben (Schritt 2) und nennt dann alle
Nutzer; kein eigener Nebenbefund.

**Restplan.** Unverändert. 10e hängt weiter an 10d (beide ändern `internals.ts`) und findet
`TextureStore.ts`' Import aus `./TextureResource.js` unverändert vor. Kein anderes offenes Paket
berührt `src/texture/`.

## Findings im Volltext

**READ-003 · low · packages/twopoint5d/src/texture/TextureResource.ts:403** (weitere:
`TextureStore.ts:340`, `CameraRig.ts:243`, `StageArt.ts:165`, `StageRenderer.ts:352`,
`PanControl2D.ts:375`, `CameraBasedVisibility.ts:595`) — Große Klassen in Verantwortlichkeiten
zerlegen

Sechs Dateien tragen mehrere Verantwortlichkeiten, die nur gemeinsam zu verstehen sind:
`TextureResource.ts` (1818 Zeilen: Basisklasse, drei Shape-Klassen, Friend-Zugriff über einen
`static {}`-Block), `TextureStore.ts` (1544: Katalogprüfung, Schreiblogik, Abo-Maschinerie,
Promise-Settlement), `CameraRig.ts` (1754: Moves, Tracks, Lift, Look, Lock-on, Flight-Seite,
Precompile in über 40 privaten Feldern), `StageArt.ts` (rund 1300: Laden dreier Quellformen,
Store-Following, Pose-Schreiben), die Hierarchiepflege in `StageRenderer.ts` (parent-Setter,
`add()`, `remove()` über vier Stellen) und `PanControl2D.ts` (892: Tastatur, Pointer,
Cursor-Stylesheet). In `CameraBasedVisibility` sind `computeVisibleTiles()` und
`#findVisibleTiles()` je über 120 Zeilen lang. Ein großer Teil der Zeilen ist Prosa, die
Reihenfolgen und Reentrancy trägt, die der Code nicht zeigt; die Hot-Path-Teile sind bewusst
ausgerollt und durch Allocation-Specs gehalten — die stehen nicht zur Debatte.

Empfehlung: Nicht als eigener Umbau, sondern wenn eine der Dateien ohnehin angefasst wird: die
Shape-Klassen der `TextureResource` in eigene Module (den `ShapeContext` über ein Symbol aus
`internals.ts`), Abo-Pfad und Item-Schreiben aus dem Store, Lift/Precompile/Flight-Seite aus dem
`CameraRig`, Laden und Reload aus `StageArt`, die Cursor-Regel aus `PanControl2D`,
`#emptyResult()`/`#writeResult()` aus `CameraBasedVisibility`. Verhaltenszusagen, die heute nur im
Kommentar stehen, vorher als Specs festhalten.

Dieses Paket trägt den Teil `TextureResource`; die übrigen Teile liegen in 10e–10i (`CameraRig`
erledigt in 10i).

## Urteil des Reviewers (Zug 3, 2026-12-10)

**READ-003, Teil `TextureResource` — behoben.** Shapes in `src/texture/ImageTextureResource.ts`,
`TileSetTextureResource.ts`, `AtlasTextureResource.ts`; Basis in `textureResourceBase.ts`, Sammelmodul
`TextureResource.ts` (26 Zeilen); `shapeContext` in `internals.ts:59ff`, gesetzt in
`textureResourceBase.ts:453`/`:646`, gelesen als `readonly #context = this[shapeContext]`; `static {}`
und `shapeContextOf` weg; Körper zeilengleich (vom Reviewer per `diff` gegen HEAD geprüft); keine
internen Namen in `dist/lib/texture/*.d.ts` außer `shapeContext` in `internals.d.ts`.

Ungeplant, vom Reviewer als begründet bestätigt: `packages/twopoint5d/package.json:35`
`"sideEffects": ["**/texture/TextureResource.js"]` — mit `false` überspringt rolldown das reine
Re-Export-Modul samt `setShapeClasses()`, und `TextureResource.fromImage()` wirft `TypeError` (vom
Implementierer am gebauten `dist/` mit rolldown 1.3.3 belegt; esbuild behielt den Aufruf auch ohne;
webpack/rollup nicht geprüft).

Wichtig, erledigt: Commit-Message um den `sideEffects`-Halbsatz ergänzt.

Klein (offen, keine Runde):
- `package.json:35` — der Verzicht auf einen CHANGELOG-Eintrag stützt sich auf »veröffentlichte Fläche
  gleich«; `sideEffects` ist Paket-Metadatum, für Konsumenten ändert sich vermutlich nichts.
- `src/texture/textureResourceBase.ts:36–41` — vor `animationDataShape` zwei getrennte TSDoc-Blöcke,
  `@internal` gehört in den bestehenden.
- `src/texture/textureResourceBase.ts:246–249` — »nothing outside `src/texture/` reaches it« ist zu
  stark: die Symbol-Property ist aufzählbar und über `Object.getOwnPropertySymbols()` erreichbar;
  treffender »can name it« wie im Kopf von `internals.ts`.
- `src/texture/TextureResource.spec.ts` — `test.each` erzeugt »a image resource«/»a atlas resource«
  im Titel (Titel wörtlich nach Plan).

