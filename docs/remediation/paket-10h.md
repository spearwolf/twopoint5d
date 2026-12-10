# Paket 10h — Visibilitoren: ein Ergebnis-Gerüst, `CameraBasedVisibility` entflochten

Gehört zu `./remediation-plan.md`. Dort stehen Marke, Hash und der Stand des
Laufs, hier die Einzelheiten dieses Pakets. Bei Widerspruch gilt der Plan.

- Findings: CONS-008 (low), Teil `map2d/` · READ-003 (low), Teil `CameraBasedVisibility`
- Ziel: `CameraBasedVisibility` und `RectangularVisibilityArea` schreiben ihr `IMap2DVisibleTiles` über ein kleines internes Ergebnisobjekt (Cache-Weg, leeres Ergebnis, Schreiben einer Neuberechnung), und `computeVisibleTiles()` und `#findVisibleTiles()` der `CameraBasedVisibility` sind in benannte Schritte zerlegt.
- Modell: stärkste Stufe
- Effort: medium
- Dateien (alle unter `packages/twopoint5d/`):
  - neu `src/map2d/VisibleTilesResult.ts`
  - `src/map2d/RectangularVisibilityArea.ts`, `src/map2d/RectangularVisibilityArea.spec.ts`
  - `src/map2d/CameraBasedVisibility.ts`, `src/map2d/CameraBasedVisibility.spec.ts`
  - `docs/architecture.md` §2 `map2d/` (ein Satz, Absatz neu umbrochen)
  - unverändert grün, nicht anfassen: `src/map2d/hot-path-allocations.spec.ts`, `src/map2d/hot-path-allocations.tilted-view.spec.ts`
- Kein CHANGELOG, kein Guide, kein Katalog, kein Lookbook, kein Proposal: die veröffentlichte Fläche und das Verhalten bleiben gleich (Export-Probe im Verify); kein Proposal nennt die Dateien von `map2d/` (grep nach `TileSlotPool`/`NearestFirstTileSearch` unter `docs/` trifft nur `docs/architecture.md`).
- Verify (vom Repo-Root, wie in 10d–10g: Gate plus Export-Probe aus Paket 10, die leer bleiben muss):
  `pnpm run ci && node --input-type=module - -- packages/twopoint5d src/index.ts < /tmp/claude-1000/s/414776442876/scratchpad/remediation/paket-10.listExports.mjs | sed 's/^[^:]*: //' | tr ',' '\n' | sed 's/^ *//' | grep -v '^$' | diff /tmp/claude-1000/s/414776442876/scratchpad/remediation/paket-10.exports-before.txt -`
- Commit: `refactor(map2d): write the result of both visibilitors through one internal object, and split the recomputation of CameraBasedVisibility into named steps`
- Verlauf:
  - 2026-12-10 Zug 0: Detailplan steht · CONS-008 (`map2d/`) unverändert, `RectangularVisibilityArea.ts` 425 Zeilen, Fundstellen wie in Zug 0 von 10 · READ-003 (`CameraBasedVisibility`) unverändert, 1092 Zeilen, Fundstellen wie in Zug 0 von 10 · beide Dateien seit `5ae68bb9` unberührt · keine offenen Folgen, aus »Offene Befunde« nichts in `src/map2d/`, keine neuen Nebenbefunde · Restplan unverändert (10h ist das letzte offene Paket, danach der Abschluss)
  - 2026-12-10 Zug 1: Implementierer beauftragt, stärkste Stufe (opus), Effort medium, Report `paket-10h.impl-0.json`
  - 2026-12-10 Zug 2: Report FERTIG · geändert `src/map2d/CameraBasedVisibility.ts` (1116 Zeilen), `RectangularVisibilityArea.ts` (385), beide Specs, `docs/architecture.md`, neu `VisibleTilesResult.ts` (104) · `computeVisibleTiles()` 50 Zeilen, `#findVisibleTiles()` 32 · sechs Charakterisierungs-Specs auf altem Code grün · Arbeitsbaum schmutzig · Verify exit=0, Export-Probe leer, `paket-10h.verify.log`
  - 2026-12-10 Zug 3: Reviewer (opus, medium): CONS-008 und READ-003 behoben · 1 wichtig (`VisibleTilesResult.ts:24/:27`, `#stands`-Kommentar und `stands`-TSDoc widersprechen Entscheidung 5) · 4 klein · Diff `paket-10h.diff`, Report `paket-10h.review-0.json`
  - 2026-12-10 Zug 4 Runde 1: offen 1 wichtig (`#stands`-Kommentar/`stands`-TSDoc) + mitgegeben klein `below`-Kommentar in `#beginSearch()`, Umbruch `architecture.md:416` · an denselben Implementierer per Resume, Report `paket-10h.impl-1.json`
    zurück: FERTIG, alle drei behoben (`VisibleTilesResult.ts:26–35`, `CameraBasedVisibility.ts:897–899`, `architecture.md:412–432`) · Verify erneut exit=0 (`paket-10h.verify.log`, Vorlauf `paket-10h.verify-0.log`) · Nachprüfung Reviewer (sonnet, medium, `paket-10h.review-1.json`, Diff `paket-10h.diff-1`): alle drei behoben, keine neuen Befunde, ein kleiner Rest
  - 2026-12-10 Zug 5: committet `882079ea`, 1 Runde, 6 Dateien

## Abgleich (Zug 0, 2026-12-10)

`git log 5ae68bb9..HEAD -- packages/twopoint5d/src/map2d/` nennt nur `b6eb7904` (Paket 9), `7d97e866` (Paket 8) und `0d49ebd7` (Paket 1); keiner davon berührt `CameraBasedVisibility.ts` oder `RectangularVisibilityArea.ts` (`git diff --stat 5ae68bb9 HEAD -- packages/twopoint5d/src/map2d/` führt beide nicht). Alle Fundstellen stehen auf denselben Zeilen wie in Zug 0 von 10.

**CONS-008, Teil `map2d/` — unverändert.** Beide Klassen tragen dasselbe Gerüst getrennt:

| Teil | `RectangularVisibilityArea.ts` | `CameraBasedVisibility.ts` |
| --- | --- | --- |
| vier Listen und `#result` samt Kommentar | `:78–85` | `:477–484` |
| `#visibleTiles` (das zuletzt ausgegebene Ergebnis oder `undefined`) | `:59` | `:438` |
| Cache-Weg (`createTiles`/`removeTiles` `undefined`, `reuseTiles = tiles`, `changed = false`) | `:245–253` | `:625–638` |
| Ergebnis ohne Kachel (`createTiles`, `reuseTiles`, `offset`, `translate` `undefined`) | `#switchedOff()` `:391–424`, Felder `:410–420` | `:666–704`, Felder `:691–700` |
| Ergebnis einer Neuberechnung (alle Felder) | `:366–379` | `#findVisibleTiles()` `:944–958`, `this.#visibleTiles = …` `:722` |
| Antwort `undefined`, danach steht kein Ergebnis | `:394–397` | `:672–675` |

Ein neues Feld des Vertrags (`src/map2d/types.ts:179–237`) muss heute an den vier Schreibstellen und den zwei Cache-Wegen nachgezogen werden.

**READ-003, Teil `CameraBasedVisibility` — unverändert.** `computeVisibleTiles()` `:594–725` (132 Zeilen; TSDoc `:571–593`), `#findVisibleTiles()` `:842–959` (118 Zeilen). Die Schritte, die beide heute am Stück ausschreiben:

- `computeVisibleTiles()`: Prüfung des Mittelpunkts `:600–613`, Übernahme von Raster, Mittelpunkt und Kamera `:615–623`, Cache-Weg `:625–638`, Beginn der Neuberechnung (Serial, Rasterwechsel, Weltmatrix) `:640–650`, Probestrahlen und `pointOnPlane`/`planeOrigin` `:652–664`, Weg ohne Treffer `:666–704`, Ebenenkoordinaten der Treffer `:706–720`, Suche `:722`.
- `#findVisibleTiles()`: Beginn der Suche (Frontier, `visibles`, Stempel der vorigen Kacheln, Listen) `:847–864`, Frustum und Kachelbox-Transform `:866–886`, Hülle `:888`, Saat der Probestrahlen `:890–910`, Lauf `:913`, die behaltenen Kacheln platzieren `:915–932`, `removeTiles` `:936`, `tiles` `:938–940`, Räumung `:942`, Ergebnis `:944–958`.

## Entscheidungen dieses Zugs

1. **Ein internes Klassenmodul `src/map2d/VisibleTilesResult.ts`, Klasse `VisibleTilesResult`.** Name und Schreibweise nach den Klassenmodulen daneben (`TileSlotPool.ts`, `NearestFirstTileSearch.ts`). Es besitzt die vier Listen, das Ergebnisobjekt und den Zustand »ein Ergebnis steht« und schreibt die Felder des Vertrags für jeden der drei Ausgänge eines Aufrufs: `serveFromCache()` (die Empfehlung des Audits), `writeEmpty()` (die Empfehlung `emptyResult()`), `writeComputed()`, dazu `answerNone()` für die Antwort `undefined`. Welche Kachel in welche Liste geht, bleibt bei der jeweiligen Klasse.
2. **`#serial` bleibt in den Klassen**, die Schreibmethoden nehmen ihn als Parameter. `CameraBasedVisibility` braucht ihn vor dem Schreiben als Stempel der Slots (`:844`) und veröffentlicht ihn als `serial` mit eigener TSDoc (`:441–454`). Er ist eine ganze Zahl — er kreuzt den Aufruf als Smi, ohne Boxing (Notiz zu Doubles `CameraBasedVisibility.ts:70–75`).
3. **»Ein Ergebnis steht« als Boolean, Vergleich gegen `tiles` des Ergebnisobjekts.** `isTilesOfLast(previousTiles)` antwortet `this.#stands && previousTiles === this.#result.tiles` — genau der heutige Vergleich `previousTiles === this.#visibleTiles.tiles`, der das Feld des ausgegebenen Objekts liest (nicht die Liste), denn `#visibleTiles` ist immer `#result` oder `undefined`.
4. **`writeEmpty()` leert `tiles`, `createTiles` und `reuseTiles` für beide Klassen.** `RectangularVisibilityArea` tut das heute (`:406–408`), `CameraBasedVisibility` leert nur `tiles` (`:689`). Die zwei zusätzlichen Leerungen sind durch den Vertrag nicht sichtbar — das Ergebnis dieses Wegs gibt beide Listen nicht aus (`undefined`), und ein Ergebnis gilt nur bis zum nächsten Aufruf (`types.ts:175–177`); die nächste Neuberechnung leert beide ohnehin (`:863–864`). Dafür hält die Liste eines Ergebnisses ohne Kachel keine Kachel mehr fest, die hinausging. Ein Gerüst statt zwei Varianten ist der Zweck des Findings.
5. **Ohne Kamera bleibt das letzte Ergebnis stehen.** `if (!this.camera) return undefined;` (`:611–613`) ruft *nicht* `answerNone()`: heute setzt dieser Weg `#visibleTiles` nicht zurück, und eine zurückkehrende Kamera bekommt für die Liste des letzten Ergebnisses den Cache-Weg. Charakterisierungs-Spec 6 hält das fest.
6. **`translate` der `CameraBasedVisibility` wird am Ende von `#findVisibleTiles()` gesetzt statt vor der Suche** (`:875`). Gleichwertig: `this.matrixWorld` ändert sich während der Suche nicht, und `#scratchTranslate` liest sonst niemand (`:501`, `:875` sind seine einzigen Stellen).
7. **Nur `CameraBasedVisibility` wird in Schritte zerlegt.** READ-003 nennt nur diese Klasse; `RectangularVisibilityArea` ändert sich nur am Ergebnis-Gerüst (CONS-008).
8. **Modell stärkste Stufe.** Die zerlegten Methoden liegen auf dem Frame-Pfad, den `hot-path-allocations.spec.ts` und `hot-path-allocations.tilted-view.spec.ts` messen; ob eine neue Aufrufgrenze unter V8 Bytes kostet, zeigt erst die Messung, und ihre Diagnose braucht das Verständnis der Notiz zu Doubles (wie bei 10i, das den Frame-Pfad des `CameraRig` zerlegte).

## Vorgehen

Reihenfolge verbindlich: erst die sechs Charakterisierungs-Specs auf dem unveränderten Code grün sehen (Einzellauf, Ausgabe in den Report), dann umbauen, dann dieselben Specs, die ganzen Spec-Dateien und das Verify.

### Schritt 1 — Charakterisierungs-Specs vor dem Umbau

Sie halten Zusagen fest, die heute nur in Kommentaren stehen (Regel 2 des Schnitts), und müssen auf dem alten Code grün sein. Einzellauf: `pnpm nx test twopoint5d -- src/map2d/RectangularVisibilityArea.spec.ts` bzw. `-- src/map2d/CameraBasedVisibility.spec.ts`. Die Fixtures `tileCoords`, `matrixWorld`, `visibility` und die Helfer `makeTopDownCamera()`, `makeOrthoCameraLookingHorizontally()` gibt es in beiden Dateien schon.

In `src/map2d/RectangularVisibilityArea.spec.ts`, `describe('switched off')`, hinter der `for`-Schleife (`:603–624`), vor `test('a size after 0 lays out the whole set again')`:

1. `test('a switched-off call writes the result object of the recomputation before again, with no offset, no translate and changed false')` — `area = new RectangularVisibilityArea(320, 240)`; `first = area.computeVisibleTiles([], [0, 0], tileCoords, matrixWorld)!`; `firstTiles = first.tiles`; erwartet `first.offset` und `first.translate` `toBeDefined()`, `first.changed` `true` (Message `'the first result'`); dann `area.width = 0`, `off = area.computeVisibleTiles(first.tiles, [0, 0], tileCoords, matrixWorld)!`. Erwartet: `off` `toBe(first)`, `off.tiles` `toBe(firstTiles)`, `off.offset` und `off.translate` `toBeUndefined()`, `off.changed` `toBe(false)`. Hält `RectangularVisibilityArea.ts:413` (»nothing of the result before may stand«) und `:418` (»no tile is reused, so there is no view to write again«) fest.

In `src/map2d/CameraBasedVisibility.spec.ts`, `describe('computeVisibleTiles()')`:

2. Hinter `test('caches the previous result when dependencies have not changed')` (`:381–394`): `test('the result handed back as it stands says changed false, after a first result that said true')` — `visibility = new CameraBasedVisibility(makeTopDownCamera())`; `first = …computeVisibleTiles([], [0, 0], tileCoords, matrixWorld)!`; erwartet `first.changed` `true` (Message `'the first result'`); `second = …computeVisibleTiles(first.tiles, [0, 0], tileCoords, matrixWorld)!`; erwartet `second` `toBe(first)`, `second.changed` `toBe(false)`.
3. Hinter `test('a camera that turns away from the plane hands every tile of its own last result back for removal')` (`:259–271`): `test('a camera that turns away from the plane writes the result object of the recomputation before again, with nothing to create or to reuse, no offset and no translate, and changed false while the grid stands')` — `first` wie oben, `firstTiles = first.tiles`; `visibility.camera = makeOrthoCameraLookingHorizontally()`; `away = …computeVisibleTiles(first.tiles, [0, 0], tileCoords, matrixWorld)!`. Erwartet: `away` `toBe(first)`, `away.tiles` `toBe(firstTiles)`, `away.createTiles`, `away.reuseTiles`, `away.offset`, `away.translate` je `toBeUndefined()`, `away.changed` `toBe(false)`, `away.serial` `toBe(visibility.serial)`. Hält `CameraBasedVisibility.ts:694` fest.
4. Hinter `test('returns tiles=[] and removeTiles with the tiles of previousTiles when the camera direction is parallel to the plane and previousTiles is populated')` (`:355–367`): `test('a first recomputation in which the camera looks past the plane says changed, with the tiles it was handed in removeTiles')` — Seed wie im Test davor (`seeder` mit `makeTopDownCamera()` auf `new Map2DTileCoordsUtil(100, 100)`, `previous = seed.tiles`), dann `visibility = new CameraBasedVisibility(makeOrthoCameraLookingHorizontally())`, `result = …computeVisibleTiles(previous, [0, 0], tileCoords, new Matrix4())!`. Erwartet: `result.changed` `toBe(true)`, `result.removeTiles` `toEqual(previous)`. Hält `:642–644` fest (»a first recomputation … counts as a change of the grid«) — auch auf dem Weg ohne Treffer.
5. In `describe('hands its last result back only for the tiles list of that result')`, hinter `test('a list after an undefined answer goes out in removeTiles')` (`:436–444`): `test('after an undefined answer an empty list gets undefined again, and the serial stands')` — `visibility = new CameraBasedVisibility(makeOrthoCameraLookingHorizontally())`; erwartet `computeVisibleTiles([], [0, 0], tileCoords, matrixWorld)` `toBeUndefined()`; `serial = visibility.serial`; erneut `computeVisibleTiles([], [0, 0], tileCoords, matrixWorld)` `toBeUndefined()`; `visibility.serial` `toBe(serial)`. Hält die TSDoc `:586–587` fest (»After an `undefined` answer only an empty `previousTiles` gets `undefined` again«) samt Cache-Weg.
6. Direkt hinter `test('returns undefined when no camera is assigned')` (`:206–209`): `test('a call without a camera leaves the last result standing: with the camera back, the tiles of that result get it handed back as it stands')` — `camera = makeTopDownCamera()`, `visibility = new CameraBasedVisibility(camera)`; `first = …computeVisibleTiles([], [0, 0], tileCoords, matrixWorld)!`; `serial = visibility.serial`; `visibility.camera = undefined`; erwartet `computeVisibleTiles(first.tiles, [0, 0], tileCoords, matrixWorld)` `toBeUndefined()`; `visibility.camera = camera`; `back = …computeVisibleTiles(first.tiles, [0, 0], tileCoords, matrixWorld)!`. Erwartet: `back` `toBe(first)`, `back.createTiles` `toBeUndefined()`, `visibility.serial` `toBe(serial)`. Hält Entscheidung 5 fest.

### Schritt 2 — `src/map2d/VisibleTilesResult.ts` (neu)

Nur Deklarationen auf oberster Ebene — der `sideEffects`-Wächter aus Paket 13 verlangt keinen Eintrag.

```ts
// The result a visibilitor hands out — the `IMap2DVisibleTiles` of `CameraBasedVisibility` and of
// `RectangularVisibilityArea` — and the lists it carries, written again by every call. Which tile
// goes into which list is the visibilitor's to decide; this module writes the fields of the
// contract for each way a call ends: the last result handed back as it stands, a result with no
// tile to place, and a recomputation. This module is not in `public-api.ts`: only the two
// visibilitors reach it.

import type {Vector2, Vector3} from 'three/webgpu';
import {truncateArray} from '../utils/truncateArray.js';
import type {IMap2DTileCoords, IMap2DVisibleTiles} from './types.js';
```

`/** @internal */ export class VisibleTilesResult` mit, in dieser Reihenfolge:

- Kommentar über den Listen (aus `CameraBasedVisibility.ts:477–479`, auf die Felder dieser Klasse umgeschrieben):
  ```ts
  // The lists the result hands out, written again by the next call, as `IMap2DVisibleTiles` allows.
  // A visibilitor writes the lists here and never through the result: the cache path puts `tiles`
  // into the `reuseTiles` of the result.
  ```
- `readonly tiles: IMap2DTileCoords[] = [];`, `readonly reuseTiles: IMap2DTileCoords[] = [];`, `readonly createTiles: IMap2DTileCoords[] = [];`, `readonly removeTiles: IMap2DTileCoords[] = [];`
- `readonly #result: IMap2DVisibleTiles = {tiles: this.tiles};`
- `#stands = false;` mit Kommentar `// whether the last call handed out a result; false before the first call and after one that answered undefined`
- `get stands(): boolean` — TSDoc »Whether a result stands: the last call handed one out, not `undefined`.«
- `isTilesOfLast(previousTiles: IMap2DTileCoords[]): boolean` — Körper `return this.#stands && previousTiles === this.#result.tiles;`. TSDoc »Whether `previousTiles` is the `tiles` list of the result handed out last — the one list that result stands for. `false` while no result stands.«
- `serveFromCache(): IMap2DVisibleTiles | undefined` — Körper: `if (!this.#stands) return undefined;`, dann auf `const result = this.#result;` `result.createTiles = undefined; result.reuseTiles = result.tiles; result.removeTiles = undefined; result.changed = false; return result;`. TSDoc »Hands the result of the last call back as it stands, `serial` included: every tile reused, none to create or to remove, no view to write again. `undefined` while no result stands.«
- `answerNone(): undefined` — `this.#stands = false; return undefined;`. TSDoc »A call without an answer: no result stands afterwards. Answers `undefined`, for the visibilitor to hand on.«
- `writeEmpty(changed: boolean, serial: number): IMap2DVisibleTiles` — Körper: `truncateArray(this.tiles); truncateArray(this.createTiles); truncateArray(this.reuseTiles);` dann auf `const result = this.#result;` `result.tiles = this.tiles; result.removeTiles = this.removeTiles;`, Kommentar `// nothing of the result before may stand: this way out has no tiles to place` (aus `RectangularVisibilityArea.ts:413`), `result.createTiles = undefined; result.reuseTiles = undefined; result.offset = undefined; result.translate = undefined; result.changed = changed; result.serial = serial; this.#stands = true; return result;`. TSDoc »The result of a call with no tile to place, written after the visibilitor has put every tile of `previousTiles` that goes out into `removeTiles` — `previousTiles` can be the `tiles` list, which this empties together with `createTiles` and `reuseTiles`. The result lists no tile, has none to create or to reuse and places no grid.«
- `writeComputed(offset: Vector2, translate: Vector3, changed: boolean, serial: number): IMap2DVisibleTiles` — Körper auf `const result = this.#result;`: `result.tiles = this.tiles; result.createTiles = this.createTiles; result.reuseTiles = this.reuseTiles; result.removeTiles = this.removeTiles; result.offset = offset; result.translate = translate; result.changed = changed; result.serial = serial; this.#stands = true; return result;`. TSDoc »The result of a recomputation, written after the visibilitor has filled the four lists; `offset` and `translate` are the instances the visibilitor reuses.«

### Schritt 3 — `RectangularVisibilityArea.ts`

- Import `import {VisibleTilesResult} from './VisibleTilesResult.js';` (alphabetisch nach `./types.js`, wie Biome sortiert).
- `#visibleTiles?: IMap2DVisibleTiles;` `:59` entfällt; `#serial` `:61–62` bleibt.
- `:78–85` (Kommentar, vier Listen, `#result`) werden:
  ```ts
  // the lists and the object a call hands out, written again by the next one
  readonly #result = new VisibleTilesResult();
  ```
- Cache-Weg `:245–253`: Kommentar `:245–246` bleibt, die Bedingung wird `!depsChanged && !this.needsUpdate && this.#result.isTilesOfLast(previousTiles)`, der Körper `return this.#result.serveFromCache();`.
- `:303–305`: `const reuseTiles = this.#result.reuseTiles;` usw.; `:361`: `const tiles = this.#result.tiles;`.
- `:366–379` werden — der Kommentar `:373–374` bleibt über dem Aufruf:
  ```ts
  // the view of a tile hangs on the grid alone, so a reused tile carries the view it was handed
  // out with unless the grid changed; a first call has no grid before it to say so
  return this.#result.writeComputed(offset, translate, storedTileCoords == null || tileGridChanged, this.#serial);
  ```
- `#switchedOff()` `:391–424` wird (Kommentar über der Methode `:391–392` bleibt):
  ```ts
  #switchedOff(previousTiles: IMap2DTileCoords[]): IMap2DVisibleTiles | undefined {
    if (previousTiles.length === 0) return this.#result.answerNone();

    this.#serial += 1;

    // `previousTiles` can be the `tiles` list of the last result — the tile streamer hands it
    // back — so every entry is out of it before that list is emptied
    const removeTiles = this.#result.removeTiles;
    truncateArray(removeTiles);
    for (let i = 0; i < previousTiles.length; ++i) removeTiles.push(previousTiles[i]!);

    // no tile is reused, so there is no view to write again
    return this.#result.writeEmpty(false, this.#serial);
  }
  ```
- Öffentliche TSDoc bleibt Wort für Wort.

### Schritt 4 — `CameraBasedVisibility.ts`

Import `import {VisibleTilesResult} from './VisibleTilesResult.js';` (nach `./types.js`). Öffentliche TSDoc (Klasse, `computeVisibleTiles()`, Getter) bleibt Wort für Wort; die Notiz zu Doubles `:70–75` bleibt oben im Modul, drei Module verweisen auf sie.

Felder:

- `#visibleTiles?: IMap2DVisibleTiles;` `:438` entfällt.
- `:456–461`, Kommentar an `#viewScalars`: »`#findVisibleTiles()` writes the first three before the search« wird »`#prepareFrustumTest()` writes the first three before the search«; der Rest bleibt.
- `:477–484` werden wie in Schritt 3: Kommentar `// the lists and the object a call hands out, written again by the next one` und `readonly #result = new VisibleTilesResult();`.

`computeVisibleTiles()` — bis einschließlich `this.camera.updateWorldMatrix(true, false);` samt Kommentaren unverändert, danach genau (Kommentar `:625–626` bleibt über der Bedingung; die Reihenfolge der Auswertung bleibt: `#dependenciesChanged()` zuerst, dann die Liste):

```ts
const result = this.#result;
if (
  !this.#dependenciesChanged(matrixWorld) &&
  (result.stands ? result.isTilesOfLast(previousTiles) : previousTiles.length === 0)
) {
  return result.serveFromCache();
}

this.#serial += 1;
const changed = this.#beginRecomputation(matrixWorld);
const hitCount = this.#findPointsOnPlaneThatAreInViewFrustum();
this.#writePointOnPlane(hitCount);
if (hitCount === 0) return this.#emptyResult(previousTiles, changed);

this.#placeProbesOnMap(hitCount);
return this.#findVisibleTiles(previousTiles, hitCount, changed);
```

`if (!this.camera) return undefined;` `:611–613` bleibt, ohne `answerNone()` (Entscheidung 5).

Neue private Methoden, in dieser Reihenfolge direkt hinter `computeVisibleTiles()`, je mit dem Code der genannten Zeilen und deren Kommentaren:

- `#beginRecomputation(matrixWorld: Matrix4): boolean` — `:642–650` (Kommentar `:642–644`, `firstRecomputation`, `this.#tileGridChanged = this.#takeOverTileCoords()`, `changed`, `this.matrixWorld.copy(…)`, `this.#matrixWorldInverse.copy(…).invert()`), am Ende `return changed;`. TSDoc »Takes over the grid and the world matrix of the map node for a recomputation, and answers whether it counts as a change of the grid: the first recomputation, or one on a grid other than the one before.«
- `#writePointOnPlane(hitCount: number): void` — `:654–664` wörtlich (`#pointOnPlane` aus dem ersten Treffer oder `null`, `planeWorld.coplanarPoint(this.planeOrigin)`). TSDoc »Writes {@link pointOnPlane} from the first point the probe rays found, `null` when none met the plane, and {@link planeOrigin} from the plane they were cast at.«
- `#emptyResult(previousTiles: IMap2DTileCoords[], changed: boolean): IMap2DVisibleTiles | undefined` — `:666–704`: Kommentar `:667–669` mit »`#beginSearch()`, which is where the list is otherwise emptied, is not reached on this way out« statt »`#findVisibleTiles()`, …«, `truncateArray(this.#visibles)`; `if (previousTiles.length === 0) return this.#result.answerNone();`; Kommentar `:677–680` und die Stempel-Schleife `:681–687` wörtlich; `this.#removePreviousTiles(previousTiles, stamp);`; `return this.#result.writeEmpty(changed, this.#serial);`. Die Zeile `truncateArray(this.#tiles)` `:689` und die Feldschreibungen `:691–703` entfallen (stehen in `writeEmpty()`). TSDoc »The way out of a recomputation in which no probe ray met the plane: every tile of `previousTiles` goes out, and the result has no tile to place — or, with no tile to take down, the answer is `undefined`.«
- `#placeProbesOnMap(hitCount: number): void` — `:706–720` wörtlich (Umrechnung in Ebenenkoordinaten, `lookAtCenter`, Mittelpunkt addieren, `planeCoords2D`). TSDoc »Takes the points the probe rays found into map coordinates around the view center, the first of them into {@link planeCoords2D}; under {@link lookAtCenter} the view center moves first to where the camera looks.«

`#findVisibleTiles(previousTiles, hitCount, changed): IMap2DVisibleTiles` — TSDoc neu: »Finds the visible tiles from the tiles the probe rays met, nearest to the camera first, sorts them into reuse and create against `previousTiles`, and writes the result of the recomputation.« Körper genau:

```ts
// what a slot took part in during this recomputation carries this stamp
const stamp = this.#serial;

this.#beginSearch(previousTiles, stamp);
this.#prepareFrustumTest();
this.#collectTilesWithinProbeHull(hitCount);
this.#seedProbeTiles(hitCount, stamp);

// Nearest first, and at most `maxVisibleTiles` tiles kept — see `NearestFirstTileSearch`.
if (this.#search.run()) this.#warnCapped();

this.#placeKeptTiles(stamp);

// Before `tiles` is written: `previousTiles` can be that list. Every tile of it got its slot
// at the start, and no slot leaves the table before the eviction below.
this.#removePreviousTiles(previousTiles, stamp);

const tiles = this.#result.tiles;
truncateArray(tiles);
// The loop bound is `this.#visibles.length`, and `#placeTile()` gave each of them its shell.
for (let i = 0; i < this.#visibles.length; ++i) tiles.push(this.#visibles[i]!.map2dTile!);

this.#pool.evict(stamp);

const offset = this.#scratchOffset;
offset.x = this.#gridOffset.x - this.#centerPoint2D.x;
offset.y = this.#gridOffset.y - this.#centerPoint2D.y;
const translate = this.#scratchTranslate.setFromMatrixPosition(this.matrixWorld);

return this.#result.writeComputed(offset, translate, changed, this.#serial);
```

Neue private Methoden direkt hinter `#findVisibleTiles()`:

- `#beginSearch(previousTiles: IMap2DTileCoords[], stamp: number): void` — `:847–864`: `this.#search.begin(stamp)`, `truncateArray(this.#visibles)`, die Stempel-Schleife `:854–858`, `truncateArray(this.#result.reuseTiles)`, `truncateArray(this.#result.createTiles)`, alle Kommentare. TSDoc »Empties what the search and the visible set kept from the recomputation before, and stamps the slot of every tile of `previousTiles`.«
- `#prepareFrustumTest(): void` — `:866–886` ohne die `translate`-Zeile `:875` (Entscheidung 6): `makeCameraFrustum(this.camera!, this.#cameraFrustum)` samt Kommentar `:866`, `#viewScalars` `:869–873`, `#tileBoxOffset`/`#tileBoxMatrix`/`#tileWorldMatrix` `:877–886`. TSDoc »Builds the view frustum of the camera, writes the scalars the search and `writeTileBox()` read, and the transform that takes a tile box from the local space of the map node into world space, where the frustum is tested.«
- `#seedProbeTiles(hitCount: number, stamp: number): void` — `:890–910` wörtlich (Kommentar `:890–892`, `grid`, `area`, Schleife). TSDoc »Puts the tiles the probe rays met into the frontier, marked as primary: per ray the tile its point falls into and those a rectangle of one tile size around it reaches into.«
- `#placeKeptTiles(stamp: number): void` — `:915–932`: `const kept = this.#search.kept; kept.sortNearestFirst();`, Kommentar `:918–924`, vor der Schleife `const {reuseTiles, createTiles} = this.#result;`, in der Schleife `this.#placeTile(tile, reuseTiles, createTiles)`, `kept.clear()`. TSDoc »Takes the tiles the search kept to the end into the visible set, nearest first: marks the primary ones, places each and sorts it into reuse or create.«

Unverändert: `#dependenciesChanged()`, `#takeOverTileCoords()`, `#findPointsOnPlaneThatAreInViewFrustum()`, `#placePlaneWorld()`, `#widenFrustumHeight()`, `#removePreviousTiles()` (liest `this.#result.removeTiles` statt `this.#removeTiles`), `#collectTilesWithinProbeHull()`, `#placeTile()`, `#warnCapped()`, `#convertToPlaneCoords2D()`.

Doubles: kein neuer Parameter und keine neue Rückgabe ist ein Bruch — die Schritte reichen Objekte, ganze Zahlen (`hitCount` ≤ 9, `stamp`) und Booleans; Brüche bleiben lokal und gehen in Felder von Objekten, wie die Notiz `:70–75` es verlangt.

**Rückfallweg, falls eine Allokations-Spec fällt** (`pnpm test:allocations`, Fall immer mit der ganzen Datei reproduzieren, nie mit `-t`): zuerst `#placeKeptTiles()`, dann `#seedProbeTiles()` zurück in den Körper von `#findVisibleTiles()` holen (ihre Schleifen laufen je Kachel bzw. je Treffer), je mit einem Kommentar, der sagt, warum der Schritt im Körper steht: als eigene Methode kostete er in der Allokations-Spec Bytes je Aufruf. Fällt die Spec danach noch, nicht weiter raten: Status `FERTIG_MIT_VORBEHALT` mit der Spec, ihrer Ausgabe und den Bytes je Aufruf.

### Schritt 5 — `packages/twopoint5d/docs/architecture.md` §2 `map2d/`

Hinter dem Satz, der `:420` mit »which hands the slot of a tile that leaves the view to one that enters it.« endet, einfügen: »Both visibilities write their result through a `VisibleTilesResult`, which holds the lists a result hands out and writes the fields of `IMap2DVisibleTiles` for each way a call ends: the last result handed back as it stands, a result with no tile to place, and a recomputation.« Den Absatz `:412–430` neu umbrechen, Breite wie seine Nachbarzeilen (rund 90 Zeichen), sonst kein Wort ändern.

### Schritt 6 — prüfen

- Die sechs Charakterisierungs-Specs grün auf dem umgebauten Code, dazu `RectangularVisibilityArea.spec.ts`, `CameraBasedVisibility.spec.ts`, `Map2DTileStreamer.spec.ts`, `Map2D.spec.ts`, `CameraBasedVisibilityHelpers.spec.ts`, `RectangularVisibilityAreaHelpers.spec.ts` als Einzellauf.
- `grep -n "#visibleTiles\|#reuseTiles\|#createTiles\|#removeTiles\|#tiles\b" packages/twopoint5d/src/map2d/CameraBasedVisibility.ts packages/twopoint5d/src/map2d/RectangularVisibilityArea.ts` trifft nichts mehr.
- `grep -n "result\.\(tiles\|createTiles\|reuseTiles\|removeTiles\|offset\|translate\|changed\|serial\) =" packages/twopoint5d/src/map2d/*.ts` trifft nur `VisibleTilesResult.ts`.
- `wc -l` beider Klassen und die Zeilenzahl von `computeVisibleTiles()` und `#findVisibleTiles()` in den Report (vorher 1092 bzw. 425 Zeilen, 132 und 118).
- Dann das Verify-Kommando oben. `pnpm test:allocations` und die Coverage-Schwellen von `src/map2d/**` (93/91/91/94, `packages/twopoint5d/vite.config.ts:78`) laufen im Gate mit (Regel 3).

## Regeln des Schnitts (aus Paket 10, für dieses Paket)

1. Verhalten bleibt — bestehende Specs bleiben in ihren Erwartungen unverändert grün.
2. Zusagen, die nur im Kommentar stehen, vorher als Spec (Schritt 1).
3. Hot-Path-Teile bleiben, `pnpm test:allocations` und die Coverage-Schwellen halten (Rückfallweg in Schritt 4).
4. Neue Dateien intern, nicht in `public-api.ts`; die Architektur-Doku nennt sie, weil §2 `map2d/` die Dateien daneben schon nennt (`NearestFirstTileSearch`, `tileDistanceHeaps.ts`, `TileSlotPool`).

## Triage (Zug 0)

- Offene Folgen: keine — alle `Folgen:`-Zeilen erledigter Pakete sind verteilt (1c → 11, 7 → 12, 10d → 13 und 14, 10e → 13, 13 → 14, 1e geprüft gegenstandslos); 10g, 14 und 10f haben keine.
- »Offene Befunde«: keiner liegt in `src/map2d/`; nichts mit derselben Ursache.
- Neue Nebenbefunde beim Lesen beider Dateien: keine.

## Restplan (Zug 0)

Unverändert. 10h ist das letzte offene Paket; danach folgt der Abschluss mit der Drain-Runde über »Offene Befunde«. Mit 10h sind CONS-008 (10b, 10c, 10f, 10h) und READ-003 (10d–10i) vollständig verteilt.

## Findings im Volltext

**CONS-008 · low · `packages/twopoint5d/src/stage/DirectorShapeCache.ts:204`** (weitere Fundstellen: `transitionEffects.ts:155`, `maskNodes.ts:53`, `StageDirector.ts:584`, `stage-art/StageArt.ts:141`, `stage-art/loadLayerFiles.ts:47`, `stage-art/artLayout.ts:29`, `stage/cameraTrack.ts:241`, `stage/cameraTarget.ts:197`, `map2d/RectangularVisibilityArea.ts:78`) — Doppelte Helfer und wiederholte Gerüste zusammenführen

Fünf Stellen führen denselben Code doppelt, und eine Korrektur muss an jeder Kopie einzeln nachgezogen werden:

- `over()` steht wortgleich in `DirectorShapeCache.ts` und `transitionEffects.ts`, `sourceOf()` mit leicht abweichender `null`-Semantik in `maskNodes.ts` und `transitionEffects.ts`.
- `#show()`, `#hide()`, `replace()` und `push()` des `StageDirector` wiederholen dasselbe Rückbau-Gerüst (Uses nehmen, Runs beenden, im `catch` zurückgeben, `throwCollected`) voll ausgeschrieben; eine vergessene Stelle fällt in keinem Typcheck auf.
- In `stage-art/` gibt es `messageOf` und `bit` je zweimal, die Paar-Prüfung als `pairOf` und `assertPair`.
- Die kritisch gedämpfte Feder steht für Track (1D, `cameraTrack.ts`) und Lock-on (2D, `cameraTarget.ts`) je einzeln da, mit derselben Settle-Schwelle; ein sehr kleines `smooth` macht `omega = 1 / smooth` an beiden Stellen zu `Infinity`.
- `CameraBasedVisibility` und `RectangularVisibilityArea` tragen dasselbe Ergebnis-Gerüst für `IMap2DVisibleTiles` getrennt; ein neues Feld des Vertrags muss an vier Stellen identisch geschrieben werden.

Empfehlung: `over()` einmal als `@internal` exportieren und `sourceOf()` mit einem Parameter für das Verhalten bei `null` anbieten; im Director einen privaten Helfer, der die Effekt-Masken nimmt, den variablen Teil als Callback ausführt und Rückbau samt Disposed-Zweig einheitlich erledigt; die Stage-Art-Helfer je einmal führen; für die Feder einen Schritt-Helfer über Typed-Array-Slots (der Hot-Path-Regel gegen Boxing folgend) und `smooth` nach unten klemmen; für die Visibilitoren ein kleines internes Ergebnisobjekt mit `serveFromCache()` und `emptyResult()`.

Dieses Paket deckt den letzten Punkt (Visibilitoren); die übrigen sind mit 10b, 10c und 10f erledigt.

**READ-003 · low · `packages/twopoint5d/src/texture/TextureResource.ts:403`** (weitere Fundstellen: `TextureStore.ts:340`, `CameraRig.ts:243`, `StageArt.ts:165`, `StageRenderer.ts:352`, `PanControl2D.ts:375`, `CameraBasedVisibility.ts:595`) — Große Klassen in Verantwortlichkeiten zerlegen

Sechs Dateien tragen mehrere Verantwortlichkeiten, die nur gemeinsam zu verstehen sind: `TextureResource.ts` (1818 Zeilen: Basisklasse, drei Shape-Klassen, Friend-Zugriff über einen `static {}`-Block), `TextureStore.ts` (1544: Katalogprüfung, Schreiblogik, Abo-Maschinerie, Promise-Settlement), `CameraRig.ts` (1754: Moves, Tracks, Lift, Look, Lock-on, Flight-Seite, Precompile in über 40 privaten Feldern), `StageArt.ts` (rund 1300: Laden dreier Quellformen, Store-Following, Pose-Schreiben), die Hierarchiepflege in `StageRenderer.ts` (parent-Setter, `add()`, `remove()` über vier Stellen) und `PanControl2D.ts` (892: Tastatur, Pointer, Cursor-Stylesheet). In `CameraBasedVisibility` sind `computeVisibleTiles()` und `#findVisibleTiles()` je über 120 Zeilen lang. Ein großer Teil der Zeilen ist Prosa, die Reihenfolgen und Reentrancy trägt, die der Code nicht zeigt; die Hot-Path-Teile sind bewusst ausgerollt und durch Allocation-Specs gehalten — die stehen nicht zur Debatte.

Empfehlung: Nicht als eigener Umbau, sondern wenn eine der Dateien ohnehin angefasst wird: die Shape-Klassen der `TextureResource` in eigene Module (den `ShapeContext` über ein Symbol aus `internals.ts`), Abo-Pfad und Item-Schreiben aus dem Store, Lift/Precompile/Flight-Seite aus dem `CameraRig`, Laden und Reload aus `StageArt`, die Cursor-Regel aus `PanControl2D`, `#emptyResult()`/`#writeResult()` aus `CameraBasedVisibility`. Verhaltenszusagen, die heute nur im Kommentar stehen, vorher als Specs festhalten.

Dieses Paket deckt den Teil `CameraBasedVisibility`; die übrigen sind mit 10d, 10e, 10f, 10g und 10i erledigt. `#writeResult()` der Empfehlung ist hier `VisibleTilesResult#writeComputed()`, das beide Visibilitoren teilen (CONS-008).

## Urteil des Reviewers (2026-12-10)

- CONS-008, Teil `map2d/`: behoben — Gerüst in `src/map2d/VisibleTilesResult.ts` (`serveFromCache()`, `answerNone()`, `writeEmpty()`, `writeComputed()`); `RectangularVisibilityArea.ts` Cache-Weg `:241`, Neuberechnung `:357`, `#switchedOff()` `:372`/`:383`; `CameraBasedVisibility.ts` Cache-Weg `:626`, `#emptyResult()` `:687`/`:701`, `#findVisibleTiles()` `:876`. Beide Grep-Proben aus Schritt 6 sauber (grep 2 trifft außerdem nur das Test-Double `makeCachingVisibilitor()` in `Map2DTileStreamer.spec.ts:73–76`, `:105–108`).
- READ-003, Teil `CameraBasedVisibility`: behoben — `computeVisibleTiles()` 50 Zeilen (`:588–637`), `#findVisibleTiles()` 32 Zeilen (`:846–877`), Schritte `#beginRecomputation`, `#writePointOnPlane`, `#emptyResult`, `#placeProbesOnMap`, `#beginSearch`, `#prepareFrustumTest`, `#seedProbeTiles`, `#placeKeptTiles`; `test:allocations` grün, Rückfallweg nicht nötig.
- Abweichung des Implementierers: `search.begin`/`search.enqueue`/`search.kept` lesen in den neuen Methoden `this.#search` (die lokale Variable gibt es dort nicht).

## Kleine Befunde

- `CameraBasedVisibility.ts:625`: `result.stands ? result.isTilesOfLast(previousTiles) : …` prüft `#stands` doppelt (`isTilesOfLast()` fragt es selbst ab) — so vom Detailplan vorgegeben, harmlos.
- `VisibleTilesResult.ts:50`: TSDoc von `serveFromCache()` sagt »the result of the last call«; nach einem Aufruf ohne Kamera (Antwort `undefined`, Ergebnis bleibt stehen) ist »the last result« gemeint.
