# Paket 9 — Map2D, PanControl2D und Text-Layout

Gehört zu `./remediation-plan.md`. Dort stehen Marke, Hash und der Stand des
Laufs, hier die Einzelheiten dieses Pakets. Bei Widerspruch gilt der Plan.

- Findings: API-004 (low), API-005 (low), API-006 (low), PERF-006 (low), BUG-017 (low), IMPL-001 (low)
- Ziel: Tile-Renderer und Quadranten-Tests sind keine offene Fläche mehr, Provider-Änderungen bauen Tiles automatisch neu, der Debug-Helfer legt nicht je Kachel an, Pan-Flags folgen dem Listener-Bestand, und `layoutText` behandelt Variation Selectors und kombinierende Zeichen wie Format-Zeichen.
- Modell: stärkste Stufe
- Effort: medium
- Dateien (alle unter `packages/twopoint5d/`, wo nicht anders genannt):
  - `src/map2d/Map2DTileStreamer.ts` samt Spec, `src/map2d/Map2D.ts` (nur Kommentar)
  - `src/map2d/types.ts`, `src/map2d/RepeatingTilesProvider.ts` samt Spec, `src/map2d/TileSprites/TileSpritesFactory.ts` samt Spec
  - `src/map2d/chunk-quad-tree/ChunkQuadTreeNode.ts`, `ChunkQuadTreeNode.extended.spec.ts`
  - `src/map2d/CameraBasedVisibilityHelpers.ts` samt Spec, `src/map2d/hot-path-allocations.spec.ts` (nur falls der Allokationsfall angepasst werden muss), `packages/twopoint5d-testing/test/map2d-visibility-helpers.test.js`
  - `src/controls/PanControl2D.ts` samt Spec
  - `src/text/layoutText.ts` samt Spec
  - Doku: `docs/map2d.md` (Abschnitt »Changing a map while it runs«), `docs/text.md` (Abschnitt **Chars.**), `docs/proposals/stage-masks.md` §8.5 und der Punkt »Single tiles in `map2d`« in §13, `catalog/tile-maps/tile-map-parts-of-your-own.md` (Variante »Tile data of one's own«), `CHANGELOG.md` unter `[Unreleased]` samt Migration Guide

## Abgleich (Zug 0, 2026-12-10)

Die Quellen unter `src/map2d/`, `src/controls/` und `src/text/` sind seit dem Audit-Commit `5ae68bb9` unberührt
(`git diff --stat 5ae68bb9 HEAD` zeigt dort nur Specs und `DataIdsChunk2D.ts`). Je Finding:

- **API-004** unverändert: `Map2DTileStreamer.ts:205` `renderers: Set<IMap2DTileRenderer> = new Set();`, TSDoc `:199–204`
  (»Prefer addTileRenderer …: the set is public«), Kommentar `:100–105` (»Weak, because `renderers` is a public set«);
  `Map2D.ts:16` eigenes `#renderers`, `Map2D.ts:52–54` Kommentar »`renderers` of a streamer is a public set«.
  Aufrufer, die das Set direkt ändern: nur `Map2DTileStreamer.spec.ts:678` (`renderers.add`) und `:842`
  (`renderers.delete`); alle übrigen Zugriffe (`Map2D.spec.ts`, `Map2DTileStreamer.spec.ts:200`, `:212`, `:295`,
  `:299`) lesen nur `has()`/`size`. Lookbook, Browser-Tests, Guides und Katalog greifen nicht darauf zu.
- **API-005** unverändert: `RepeatingTilesProvider.ts:29` `limitToAxis` ist ein nacktes Feld (TSDoc `:23–28`:
  »Any other value, which JavaScript can assign, counts as `'none'`«), `tileIds`-Setter `:61–102`;
  `TileSpritesFactory.ts:42–47` (TSDoc »A change made within the provider … is not seen«), `#contentSerial` `:24`,
  Getter `:62–64`; `types.ts:17–30` `IMap2DTileDataProvider` ohne `contentSerial`, `IMapTileFactory.contentSerial`
  `:69–76`. `Map2DTileRenderer` liest `tileFactory.contentSerial` in `hasPendingTiles` (`:77–87`) und in
  `beginUpdatingTiles()` (`:106–110`).
- **API-006** unverändert: `ChunkQuadTreeNode.ts:397–411` die vier öffentlichen Methoden ohne TSDoc, einziger Aufrufer
  `#collectChunks()` `:391–394`; außerhalb nur `ChunkQuadTreeNode.extended.spec.ts:674–705`. Exportiert über
  `chunk-quad-tree/public-api.ts` mit der Klasse. `AABB2#isNorthWest()` usw. sind andere Methoden und bleiben.
  Der Doku-Teil der Empfehlung (»die Abfragenamen der beiden Indizes nebeneinanderstellen«) ist schon erfüllt:
  `docs/map2d.md:22` und `:24` nennen `findChunks()`/`findChunksAt()` und `findWithin()` in einer Tabelle.
- **PERF-006** unverändert: `CameraBasedVisibilityHelpers.ts:267` je sichtbarer Kachel ein `#placeTileBoxHelper()`,
  `:297–319` `#placeBoxHelper()` legt je Pool-Platz einen eigenen `Box3Helper` an, `:322–326` `#hideSurplus()` versteckt
  nur. Betroffen sind auch `CameraBasedVisibilityHelpers.spec.ts` (`boxHelpers()` `:44`, die Knotenzahlen in `:285–313`
  u. a.) und `twopoint5d-testing/test/map2d-visibility-helpers.test.js` (`boxSignature()` liest nur Knoten mit `.box`).
- **BUG-017** unverändert: `PanControl2D.ts:453` (`keyboardDisabled`-Getter, ohne TSDoc), `:481`
  (`pointerDisabled`), Felder `:232–233`; `InputControlBase.ts:151–159` `destroyAllListeners()` leert die Liste,
  `PanControl2D` überschreibt nur `unsubscribe()` (`:521–529`) und `dispose()` (`:833–858`).
- **IMPL-001** unverändert: `layoutText.ts:71` `CONTROL_OR_FORMAT = /^[\p{Cc}\p{Cf}]$/u`, `:150–153` der Zweig
  `font.glyph(char) ?? fallback`; Doku der Zeichenklassen in der TSDoc `:256–263`, an `TextLayoutOptions.fallback`
  `:25–29` und in `docs/text.md:151–166`.

Triage: Unter den erledigten Paketen steht keine offene `Folgen:`-Zeile (Paket 7 ist an 12 verteilt, 8 und 12
»keine«). In »Offene Befunde« hat kein Eintrag dieselbe Ursache wie ein Finding dieses Pakets — keiner liegt unter
`src/map2d/`, `src/controls/` oder `src/text/`. Aufgenommen ist nur, was der Weg von API-005 selbst umwirft
(`limitToAxis` als Setter, siehe unten).

## Vorgehen

Allgemein: AGENTS.md vor dem ersten Edit lesen. Jede Meldung folgt »Error and warning messages«
(Subjekt, `describeValue()` für den abgelehnten Wert, Auswahl aus einer Konstante als Text). Keine Finding-IDs,
kein Rückblick auf den Vorzustand in Code, Kommentar, Doku, CHANGELOG oder Testnamen. Jeder Bruch steht im
CHANGELOG mit **BREAKING** und einem Eintrag im Migration Guide (Skill `updating-changelog`). Überschriften in
`docs/map2d.md` und `docs/text.md` bleiben unverändert (Anker sind im URL-Vertrag festgehalten).

### 1. API-004 — `Map2DTileStreamer#renderers` nur lesbar

1. `Map2DTileStreamer.ts`: das Feld `renderers` wird `readonly #renderers = new Set<IMap2DTileRenderer>()`, dazu
   `get renderers(): ReadonlySet<IMap2DTileRenderer> { return this.#renderers; }` — dasselbe Set, nur als
   `ReadonlySet` getypt, wie `tiles` sein internes Array als `readonly` herausgibt. Kein Setter: eine Zuweisung wirft
   zur Laufzeit den `TypeError` eines Getter-only-Accessors.
2. Jede Verwendung in der Klasse (`addTileRenderer()`, `removeTileRenderer()`, `update()`) geht über `#renderers`.
3. TSDoc des Getters neu: die Renderer, in die das nächste `update()` Tiles legt; nur lesbar, geändert über
   `addTileRenderer()` und `removeTileRenderer()`; sie bleiben die des Aufrufers; ein `update()` mit leerer Menge tut
   gar nichts, ein ausstehendes Leeren eingeschlossen. Der Satz »the set is public, and a renderer taken out of it
   directly …« entfällt.
4. Kommentar an `#laidOutSerials` (`:100–105`): der Grund »because `renderers` is a public set« entfällt. `WeakMap`
   bleibt; neuer Grund: sie hält keinen Renderer am Leben, den der Streamer abgegeben hat.
5. `Map2D.ts:52–54`: Kommentar umschreiben — der `has()`-Guard bleibt, weil ein Renderer über
   `map.tileStreamer.removeTileRenderer()` vom Streamer genommen werden kann, ohne die Map zu verlassen. `Map2D`
   behält sein eigenes `#renderers`: es braucht die Liste, um Renderer beim Streamer-Wechsel umzuhängen, und ein
   Renderer, den jemand direkt an den Streamer hängt, gehört nicht der Map. Die Empfehlung, das Feld privat zu
   machen, ist damit erfüllt; eine Zusammenlegung der beiden Mengen ist nicht Teil des Pakets.
6. Specs: `Map2DTileStreamer.spec.ts:670–682` (»a renderer put into renderers directly gets its tiles«) entfällt —
   den Weg gibt es nicht mehr; dass ein neuer Renderer seinen ersten Zyklus durchläuft, decken die Tests von
   `addTileRenderer()`. `:830–850` (GC-Test) nimmt den Renderer über `streamer.removeTileRenderer(renderer)` statt
   `renderers.delete()` heraus und prüft weiter, dass der Streamer ihn nicht hält.
7. Regressionstest (vor dem Fix rot) in `Map2DTileStreamer.spec.ts`: `renderers takes no assignment, and its set is
   the one addTileRenderer() and removeTileRenderer() change` — Zuweisung über
   `(streamer as unknown as {renderers: unknown}).renderers = new Set()` wirft `TypeError`, danach hält `renderers`
   weiter den zuvor hinzugefügten Renderer.
8. CHANGELOG **BREAKING** unter »Changed«; Migration: `addTileRenderer()`/`removeTileRenderer()` statt `add()`/`delete()`
   oder Zuweisung.

### 2. API-005 — `contentSerial` am Tile-Data-Provider (Entscheidung vom 2026-12-10: optionales Feld)

1. `types.ts`, `IMap2DTileDataProvider`: neues Member `readonly contentSerial?: number` mit TSDoc: eine Zahl, die sich
   ändert, sobald `getTileIdAt()`/`getTileIdsWithin()` für eine Koordinate etwas anderes antworten;
   `RepeatingTilesProvider` bewegt sie mit jedem Muster, das `tileIds` annimmt, und mit jedem anderen `limitToAxis`;
   `TileSpritesFactory` lässt ihre Renderer im nächsten Zyklus jedes Tile neu bauen, die Löcher eingeschlossen, sobald
   sie hier einen anderen Wert liest; ein Provider ohne dieses Member wird nicht beobachtet — nach einer Änderung in
   ihm `Map2D#clearTiles()`. In der TSDoc von `IMapTileFactory.contentSerial` (`:69–76`) den Satz über
   `TileSpritesFactory` ergänzen: »… or its provider answers another `contentSerial`«.
2. `RepeatingTilesProvider.ts`:
   - `#contentSerial = 0`, `get contentSerial(): number` mit TSDoc. Jedes Muster, das der `tileIds`-Setter annimmt,
     zählt um 1 hoch (nach den Prüfungen, mit den drei Feldern; ein abgelehntes zählt nicht); auch ein Muster gleichen
     Inhalts — ein Vergleich lohnt nicht. Die Zuweisungen im Konstruktor zählen mit; der Wert selbst bedeutet nichts,
     nur seine Änderung.
   - `limitToAxis` wird Accessor über `#limitToAxis: LimitToAxisType`. Der Setter lehnt jeden Wert außer `'horizontal'`,
     `'vertical'`, `'none'` ab:
     ``throw new TypeError(`RepeatingTilesProvider: limitToAxis ${describeValue(value)} is none of 'horizontal', 'vertical', 'none'`)``
     und behält den alten Wert. Derselbe Wert: nichts, kein Hochzählen. Ein anderer: übernehmen, um 1 hochzählen.
     Der Konstruktor weist über den Setter zu (Default `'none'` bleibt). Grund: als Setter fällt `limitToAxis` unter
     die Regel »Invalid input is refused« aus AGENTS.md; ein Setter, der einen ungültigen Wert still als `'none'`
     nimmt, wäre neuer Code gegen die Regel.
   - `getTileIdAt()` und `getTileIdsWithin()` lesen `#limitToAxis`. Die TSDoc `:23–28` verliert »Any other value …
     counts as `'none'`« und sagt stattdessen, dass ein anderer Wert einen `TypeError` wirft. Der Kommentar `:241`
     (»a value outside LimitToAxisType, which JavaScript can assign …«) entfällt; `case 'none': default:` darf
     bleiben.
3. `TileSpritesFactory.ts`:
   - neues Feld `#providerContentSerial: number | undefined` — der `contentSerial` des Providers, den
     `#contentSerial` zuletzt aufgenommen hat.
   - `tileDataProvider`-Setter: bei einem anderen Provider wie bisher `#contentSerial += 1`, dazu
     `#providerContentSerial = tileDataProvider?.contentSerial`.
   - `contentSerial`-Getter: liest `this.#tileDataProvider?.contentSerial`; weicht er von `#providerContentSerial` ab,
     übernimmt er ihn und zählt `#contentSerial` um 1 hoch; gibt `#contentSerial` zurück. Allokationsfrei (der
     Getter läuft je Renderer und Frame in `hasPendingTiles`). Kommentar mit dem Grund am Getter.
   - **Abweichung von der Empfehlung** (»die Factory addiert es in ihr eigenes `contentSerial`«): eine Summe kann
     nach einem Provider-Wechsel denselben Wert ergeben wie vorher — Provider A mit Serial 1, Factory-Zähler 1
     (Summe 2), Wechsel auf einen frischen Provider B mit Serial 0 hebt den Zähler auf 2 (Summe 2): der Renderer sähe
     keine Änderung. Das Mitführen des zuletzt gesehenen Provider-Werts bewegt den eigenen Zähler bei jeder
     Änderung und kollidiert nie.
   - TSDoc `tileDataProvider` (`:42–47`): eine Änderung in einem Provider mit `contentSerial` — ein neues Muster an
     `RepeatingTilesProvider#tileIds`, ein anderes `limitToAxis` — baut jedes Tile im nächsten Zyklus neu; nur ein
     Provider ohne `contentSerial` braucht danach `Map2D#clearTiles()`. TSDoc `contentSerial` (`:58–61`) nennt den
     Provider mit.
4. Specs:
   - `RepeatingTilesProvider.spec.ts`: `describe('a limitToAxis outside the type')` (`:470–509`) wird zu Ablehnungstests:
     `test.each(['diagonal', '', undefined, null])` — der Setter wirft `TypeError` mit der Meldung oben und
     `limitToAxis` behält seinen Wert; der Konstruktor mit `'diagonal'` wirft ebenso. Neu:
     `contentSerial moves with every pattern tileIds takes and with every other limitToAxis, and with neither the limitToAxis it holds nor a refused pattern`.
   - `TileSpritesFactory.spec.ts` (im `describe` um `:570–600`), Regressionstests (die ersten beiden vor dem Fix rot):
     `a new pattern assigned to the tileIds of its RepeatingTilesProvider has every tile built again on the next update`,
     `another limitToAxis of its RepeatingTilesProvider has every tile built again on the next update`,
     `a provider swapped for one whose contentSerial is lower has every tile built again` (sichert die Abweichung; vor
     dem Fix schon grün, das ist so),
     `a change within a provider without contentSerial waits for Map2D#clearTiles()`.
     Muster wie der bestehende Test zu `tileSet` (`makeMap(factory)`, `vi.spyOn(factory, 'createTile')`).
5. Doku:
   - `docs/map2d.md` »Changing a map while it runs«, Punkt **What is inside them.** (`:319–336`): ein neues Muster an
     `tileIds` und ein anderes `limitToAxis` eines `RepeatingTilesProvider` baut die nächste `update()` neu, ohne
     Aufruf; ein eigener Provider meldet eine Änderung über `contentSerial`, einer ohne braucht `map2d.clearTiles()`;
     eine Änderung in einem `TileSet` sieht die Factory weiter nicht (dann `clearTiles()`). Der `ts check`-Block zeigt
     die Zuweisung an `tileIds` ohne `clearTiles()` und einen eigenen Provider mit `contentSerial`, der kompiliert.
   - `catalog/tile-maps/tile-map-parts-of-your-own.md`, Variante »Tile data of one's own«, `description` neu:
     "An object with `getTileIdAt()` and `getTileIdsWithin()`, handed to a `TileSpritesFactory` as its data, and a `contentSerial` that moves when its ids change."
   - `docs/proposals/stage-masks.md` §8.5 (»`map2d` sees a change within a provider only through `clearTiles()`«) und
     §13 »Single tiles in `map2d`«: `map2d` sieht eine Änderung in einem Provider nur als Ganzes — über dessen
     `contentSerial` oder `clearTiles()` —, und das baut jedes Tile neu. Die Aussage des Proposals (keine Naht für
     einzelne Tiles) bleibt.
6. CHANGELOG: »Added« (`IMap2DTileDataProvider#contentSerial`, `RepeatingTilesProvider#contentSerial`,
   `TileSpritesFactory` beobachtet ihn); »Changed« **BREAKING**: `RepeatingTilesProvider#limitToAxis` und der zweite
   Konstruktorparameter werfen `TypeError` für einen Wert außerhalb der drei. Migration: einen der drei Werte
   übergeben; das `clearTiles()` nach einer Zuweisung an `tileIds` kann entfallen.

### 3. API-006 — Quadranten-Tests `#`-privat (Entscheidung vom 2026-12-10)

1. `ChunkQuadTreeNode.ts:397–411`: `isNorthWest`, `isNorthEast`, `isSouthEast`, `isSouthWest` werden
   `#isNorthWest()` usw., Rumpf unverändert; `#collectChunks()` ruft sie als `this.#isNorthWest(aabb)` usw. Ein
   Kommentar über den vier sagt, wofür sie da sind: ob ein Kind in dieser Richtung existiert und die Box dorthin
   reicht — nicht, ob die Box im Quadranten liegt.
2. `ChunkQuadTreeNode.extended.spec.ts:674–705` (`describe('isNorthWest / NE / SE / SW')`): auf `findChunks()`
   umschreiben, gleiche Abdeckung — ein Baum mit Kindern nur im Nordwesten und Südosten (der Aufbau aus `:683–688`)
   findet über eine Box, die in alle vier Quadranten reicht, genau `a` und `b` und wirft nicht (ein leerer Quadrant
   wird nicht betreten); im `grid4x4()`-Baum findet eine Box tief in jedem Quadranten die Chunks dieses Quadranten.
   Neuer `describe`-Name: `'findChunks() and the quadrants'`.
3. Kein Bugfix, kein roter Lauf nötig. Die Abfragenamen werden nicht umbenannt.
4. CHANGELOG **BREAKING** unter »Removed«: die vier Methoden von `ChunkQuadTreeNode`; Migration: kein Ersatz, die
   Abfrage ist `findChunks()`/`findChunksAt()`; `AABB2#isNorthWest()` usw. bleiben.

### 4. PERF-006 — die Tile-Boxen des Debug-Helfers in einem Knoten

Weg: die erste Option der Empfehlung — alle Tile-Boxen in **einem** `LineSegments`-Knoten; die Frustum-Boxen
(gedeckelt über `maxDebugHelpers`), Punkte und Ebene bleiben, wie sie sind. Deckeln schiede aus, weil der Helfer laut
Katalog (`catalog/tile-maps/tile-map.md:67`) »the box of every visible tile« zeichnet; ein schrumpfender Pool ließe es
bei einem Helfer samt GPU-Ressourcen je Kachel.

1. In `CameraBasedVisibilityHelpers.ts`, modulprivat neben `PointHelper`: `class TileBoxesHelper extends
   LineSegments<BufferGeometry, LineBasicMaterial>`.
   - Konstruktor: `super(new BufferGeometry(), new LineBasicMaterial({vertexColors: true, toneMapped: false}))`
     (`toneMapped: false` wie three's `Box3Helper`), `this.frustumCulled = false` mit Kommentar: die Positionen werden
     bei jedem Aufbau neu geschrieben, eine einmal berechnete Bounding Sphere würde Boxen wegschneiden.
   - Je Box 8 Ecken (Positionen und Farben, je 3 Floats) und 24 Indizes, in Eckreihenfolge und Indexmuster von
     three's `Box3Helper`. Index als `Uint32Array`, einmal je Kapazität geschrieben (Muster je Box um `8 · i`
     verschoben).
   - `reserve(count: number)`: reicht die Kapazität, nichts; sonst Kapazität = nächste Zweierpotenz ≥ `count`,
     mindestens 16; neue `BufferGeometry` mit `position`, `color` und Index in dieser Größe, die alte per
     `dispose()` freigeben, `this.geometry` ersetzen. Die Kapazität schrumpft nicht; freigegeben wird mit dem Knoten.
   - `setBox(index: number, box: Box3, color: Color)`: schreibt die 8 Ecken von `box.min`/`box.max` und 8-mal
     `color.r/g/b` an Box `index`.
   - `setCount(count: number)`: `geometry.setDrawRange(0, count * 24)`, `needsUpdate = true` an `position` und
     `color` (einmal je Aufbau, nicht je Box), `visible = count > 0`.
   - `dispose()`: wie `PointHelper#dispose()` — `removeFromParent()`, `super.dispose()`, Geometrie und Material frei.
2. `CameraBasedVisibilityHelpers`:
   - `#tileBoxHelpers: Box3Helper[]` entfällt, an seine Stelle `#tileBoxes: TileBoxesHelper | undefined`; beim ersten
     Aufbau mit einer sichtbaren Kachel angelegt und per `this.#helpers.add(node, false)` in die Scene gehängt (wie
     bisher die Tile-Boxen: lokaler Raum des Map-Knotens). `#releasePools()` setzt es auf `undefined` (der Manager
     gibt den Knoten frei).
   - `#updateTileHelpers()`: vor der Schleife `reserve(visibles.length)`; `#placeTileBoxHelper(box, color)` rechnet die
     Erweiterung in eine Scratch-`Box3` (`#tileBoxScratch`, Feld): kopieren, `getSize(_size)`, mit
     `this.#tileBoxHelperExpand` in place multiplizieren, `expandByVector()` — der Faktor wird **nicht** als Argument
     weitergereicht (Kommentar `:308–309` gilt weiter) — und ruft `setBox(this.#tileBoxCount, scratch, color)`.
   - `#placeBoxHelper()` dient nur noch den Frustum-Boxen; der Parameter `frustumBox` und die Weiche auf den
     Tile-Faktor entfallen.
   - `#hideSurplus()`: für die Tile-Boxen `setCount(this.#tileBoxCount)` statt der Schleife.
3. Specs `CameraBasedVisibilityHelpers.spec.ts`: jede Erwartung, die Tile-Boxen als `Box3Helper` zählt oder liest
   (`boxHelpers()`, `boxHelperColors()`, die Knotenzahlen wie »plane, four points, two frustum boxes, two tile boxes«
   in `:294`, der Test `:285–313`), liest den einen Tile-Box-Knoten (`type === 'LineSegments'`): Boxen über
   `geometry.drawRange.count / 24`, Ecken aus `position`, Farben aus `color`. Neu (vor dem Fix rot):
   `draws every tile box in one node, whatever the number of tiles`,
   `a tile set that grows past the room of the node builds a larger geometry and releases the one before`,
   `a shrinking tile set keeps its tile box node and draws only the boxes it has` (ersetzt den Tile-Teil von `:285`).
   Der Allokationsfall `a rebuild allocates nothing once its nodes are built` (`hot-path-allocations.spec.ts:487`)
   bleibt grün, ohne angepasst zu werden — wenn nicht, ist das ein Befund, kein Grund für eine höhere Grenze.
4. Browser-Test `twopoint5d-testing/test/map2d-visibility-helpers.test.js` (AGENTS: Render-Code braucht beide
   Testflächen): `boxSignature()` nimmt auch den Tile-Box-Knoten auf (die Positionen der Boxen, die der Draw Range
   umfasst), sonst bewiese »the boxes moved with the map« nur noch die Frustum-Boxen. Neu ein Fall, der eine
   Draufsicht mit Tile-Boxen in ein Target rendert und über `readTargetPixels()` der Fixtures Pixel in
   `tileBoxHelperColor` bzw. `tileBoxPrimaryHelperColor` findet — unter WebGPU und WebGL 2 wie die Datei. Regeln der
   Browser-Tests aus AGENTS.md (Fixture mit Typ an der Deklaration, `assert.exists`, `valueAt()`, kein `any`/`@ts-*`).
5. CHANGELOG »Changed«: `CameraBasedVisibilityHelpers` zeichnet die Box jeder sichtbaren Kachel in einem
   `LineSegments`-Knoten statt in einem `Box3Helper` je Kachel; wer die Szene nach diesen Knoten durchsucht, findet
   einen. Kein Migrationseintrag nötig, kein **BREAKING** (kein öffentliches Member ändert sich).

### 5. BUG-017 — Pan-Flags folgen dem Listener-Bestand

Weg: die erste Option der Empfehlung (Flags auf `true`), weil das Ziel im Plan »Pan-Flags folgen dem
Listener-Bestand« lautet.

1. `PanControl2D.ts`, neben dem `unsubscribe()`-Override: `override destroyAllListeners(): void` — `try {
   super.destroyAllListeners(); } finally { this.#pointerDisabled = true; this.#keyboardDisabled = true; }`. Das
   `finally`, weil die Basis die Liste auch dann leert, wenn ein Listener von `OnPanControl2DRestoreCursor` in
   `unsubscribe()` wirft; die Flags folgen der Liste. TSDoc: wie `InputControlBase#destroyAllListeners()`, dazu werden
   `pointerDisabled` und `keyboardDisabled` `true`, weil kein Listener übrig ist; `false` an eines davon hängt dessen
   Listener wieder an.
2. `dispose()` ruft über die Basis dieses Override; danach lesen beide Flags `true`. Die Dispose-TSDoc (»still take
   values; they drive nothing«, `:821–822`) bleibt richtig und bleibt stehen.
3. TSDoc: `keyboardDisabled` bekommt eine (parallel zu `pointerDisabled`, `:475–480`); beide sagen, dass das Flag nach
   `destroyAllListeners()` und `dispose()` `true` liest. `isActive` bleibt die Auskunft, ob Listener angehängt sind;
   nach `unsubscribe()` bleiben die Flags, wie sie sind (die Liste bleibt ja).
4. Regressionstests in `PanControl2D.spec.ts` (je vor dem Fix rot):
   `destroyAllListeners() leaves pointerDisabled and keyboardDisabled true, and writing false hooks their listeners up again`,
   `destroyAllListeners() with an onRestoreCursor() listener that throws leaves both flags true, then throws`.
5. CHANGELOG »Fixed«: `PanControl2D#pointerDisabled` und `#keyboardDisabled` lesen nach `destroyAllListeners()` und
   `dispose()` `true`.

### 6. IMPL-001 — Marken, die der Font nicht hat, fallen weg

Weg: abweichend vom Wortlaut der Empfehlung (»`\p{Mn}` und Variation Selectors … verwerfen«) wird eine Marke nur dann
verworfen, wenn der Font **keine** Glyphe für sie hat. Eine Marke, für die der Font eine Glyphe mitbringt (ein BMFont
mit U+0301 als Glyphe der Breite 0), wird weiter gezeichnet; sie immer zu verwerfen, nähme solchen Fonts ihre
Akzente. Der beschriebene Fehler — ein zusätzliches `fallback`-Glyph samt Vorschub für U+FE0F und U+0301 — ist
damit behoben. Kein NFC im Layouter: `normalize('NFC')` bildet auch Singletons um (U+2126 → U+03A9), ein Font mit
Ohm-, aber ohne Omega-Glyphe verlöre es; die Normalisierung bleibt beim Aufrufer und wird dokumentiert.

1. `layoutText.ts`: neue Konstante neben `CONTROL_OR_FORMAT`: `const COMBINING_MARK = /^[\p{Mn}\p{Me}]$/u;` mit
   Kommentar (Variation Selectors U+FE00–U+FE0F und U+E0100–U+E01EF gehören zu Mn, U+20E3 zu Me). Der Klassen-Kommentar
   `:61–65` nennt die neue Klasse.
2. `entriesOf()`, letzter Zweig (`:152–157`): `glyph = font.glyph(char);` — ist er `undefined` und `COMBINING_MARK`
   trifft `char`, `continue` (keine Glyphe, kein Platz, nie `fallback`; `pendingBreak` bleibt für das nächste
   Zeichen wie bei einem Format-Zeichen); sonst `glyph ??= fallback`, danach der `BREAK_BEFORE`-Test wie bisher.
3. TSDoc von `layoutText` (`:256–263`): ein Satz zur neuen Klasse (eine kombinierende Marke oder ein Variation
   Selector — Mn, Me: U+0301, U+20E3, U+FE0F … — wird als ihre Glyphe gezeichnet, wo der Font eine hat, sonst
   verworfen wie ein Format-Zeichen, nie als `fallback`), dazu: Text wird nach Code Point gelesen, nicht nach
   Graphem-Cluster; ein Text in NFD trifft einen Font mit vorkomponierten Buchstaben nach `text.normalize('NFC')`.
   `TextLayoutOptions.fallback` (`:25–29`): »never for a space, a line end, a control or format char, or a mark the
   font lacks«.
4. `docs/text.md` **Chars.**: neue Tabellenzeile vor »any other« — Klasse »combining mark«, Zeichen »every char of Mn
   and Me — U+0301, U+20E3, a variation selector such as U+FE0F«, gesetzt »its glyph, else dropped: no room, no
   sprite, never `fallback`«, Umbruch »none«. Der Absatz darunter (`:162–166`) nennt die Marke unter den Klassen ohne
   `fallback` und bekommt den Satz zu Graphem-Clustern und NFC.
5. Regressionstests in `layoutText.spec.ts` (die ersten beiden vor dem Fix rot):
   `a combining mark the font lacks is dropped, never drawn as the fallback` (»Café« mit `fallback` ergibt die
   Glyphen von C, a, f, e und keine fünfte, Breite wie »Cafe«),
   `a variation selector the font lacks is dropped: ❤️ with a fallback is one glyph`,
   `a combining mark the font has is drawn as its glyph` (Test-Font mit Glyphe für U+0301).
   Der Test-Font ist `tinyFontData()` aus `src/testing/bitmapFonts.ts` (`layoutText.spec.ts:3`, `:7`); für den
   dritten Fall eine Kopie davon mit einem zusätzlichen Eintrag in `chars` für U+0301, im Spec gebaut — kein neuer
   Export in `src/testing/`, solange nur dieser Spec ihn braucht.
6. CHANGELOG »Changed«: `layoutText()` und `writeText()` verwerfen eine kombinierende Marke oder einen Variation
   Selector, den der Font nicht hat, statt ihn als `fallback` zu zeichnen.

### 7. Katalog, Skill, Lookbook

Geprüft in Zug 0: `catalog/controls/pan-control.md`, `catalog/text/bitmap-text.md`, `catalog/tile-maps/tile-map.md`,
`catalog/tile-maps/chunk-quad-tree.md` und `skills/using-twopoint5d/` sagen nichts, was eine der Änderungen falsch
macht; einzig `tile-map-parts-of-your-own.md` bekommt den Satz aus 2.5. Lookbook, Browser-Tests außer
`map2d-visibility-helpers.test.js` und die Code-Samples der Probierstube nutzen weder `renderers`, noch die
Quadranten-Tests, noch `limitToAxis` mit einem Wert außerhalb der drei, noch `destroyAllListeners()` (grep über
`apps/lookbook/src` und `packages/twopoint5d-testing/test`). Der Implementer liest die Katalogeinträge der berührten
Exporte trotzdem einmal gegen (AGENTS »A change reaches the agent package in the same commit«).

- Verify: `pnpm run ci`
- Commit: `fix!: watch tile data providers for changes, seal a streamer's renderer set and a quad tree's quadrant tests, draw debug tile boxes in one node, keep pan flags in step with their listeners, and drop marks a font lacks`
- Verlauf:
  - 2026-12-10 Zug 0: Detailplan steht · API-004, API-005, API-006, PERF-006, BUG-017, IMPL-001 unverändert an den
    Fundstellen des Audits (Quellen unter `src/map2d/`, `src/controls/`, `src/text/` seit `5ae68bb9` unberührt) ·
    API-005 weicht ab (zuletzt gesehener Provider-Serial statt Summe), `limitToAxis` wird Setter mit Ablehnung ·
    IMPL-001 weicht ab (Marke nur verworfen, wo der Font sie nicht hat) · PERF-006 ein `LineSegments`-Knoten ·
    BUG-017 Override von `destroyAllListeners()` · keine offenen Folgen, kein Eintrag aus »Offene Befunde« mit
    derselben Ursache, keine neuen Nebenbefunde · Restplan unverändert
  - 2026-12-10 Zug 1: Implementierer beauftragt (opus, Effort medium), Brief `paket-9.brief-impl-0.txt`, Report nach `paket-9.impl-0.json`
  - 2026-12-10 Zug 2: Report FERTIG_MIT_VORBEHALT (Abweichungen: Café-Test als `A\u0301V`, Swap-Test vor dem Fix rot, feste Farben im Browser-Fall, `subscribe()` nach `false`, Konstruktor-Default; Nebenbefund `layoutText.ts:325`) · 22 Dateien geändert · Arbeitsbaum schmutzig · Verify `pnpm run ci` exit=0 (`paket-9.verify.log`)
  - 2026-12-10 Zug 3: Reviewer (opus, medium) — alle sechs Findings behoben · 1 wichtig (Migration Guide `limitToAxis` ohne Beispiel des Bruchs) · 5 klein · Diff `paket-9.diff`, Report `paket-9.review-0.json`
  - 2026-12-10 Zug 4 Runde 1: offen 1 wichtig, dazu die kleinen (NaN-`contentSerial`, Testname mit `subscribe()`, doppelte Leerzeile im CHANGELOG, Target-Test für `'none'`) → Resume des Implementierers `a5c480fd`, Report `paket-9.impl-1.json`
    → zurück FERTIG: Migration mit Beispiel des Bruchs, `Object.is` samt Test (`a provider whose contentSerial is NaN has its tiles built once, not in every update`, gegen `!==` rot), Testname mit `subscribe()`, Leerzeile weg; `'none'` mit Target schon durch `RepeatingTilesProvider.spec.ts:376ff` abgedeckt · Verify exit=0 (`paket-9.verify-1.log`)
  - 2026-12-10 Zug 4 Runde 1 Nachreview (opus, medium, `paket-9.review-1.json`, Diff `paket-9.diff-1`): alle fünf offenen Befunde erledigt, keine neuen
  - 2026-12-10 Zug 5: Commit b6eb7904 (`fix!: …`, Trailer `Remediation-Run: 2026-12-10`), Verify `pnpm run ci` exit=0 (`paket-9.verify-1.log`), 22 Dateien · Plan auf `[x]`

## Urteil des Reviewers

- API-004 behoben — `Map2DTileStreamer.ts` `readonly #renderers`, `get renderers(): ReadonlySet`, Kommentar an `#laidOutSerials`, `Map2D.ts:52–53`; Specs und Regressionstest
- API-005 behoben — `types.ts:31–39` `contentSerial?`, `RepeatingTilesProvider.ts:29–58` Accessor mit `TypeError`, Hochzählen `:132`, `TileSpritesFactory.ts:25–76` `#providerContentSerial` (zuletzt gesehener Wert statt Summe, Vergleich per `Object.is`); Guide, Katalog, Proposal §8.5/§13, CHANGELOG samt Migration
- API-006 behoben — `ChunkQuadTreeNode.ts:397–413` `#`-privat mit Zweckkommentar; Spec `'findChunks() and the quadrants'`; CHANGELOG »Removed« **BREAKING**
- PERF-006 behoben — `CameraBasedVisibilityHelpers.ts:64–143` `TileBoxesHelper` (ein `LineSegments`, Ecken/Kanten wie `Box3Helper`, Kapazität Zweierpotenz ≥ 16); drei Unit-Tests, Browser-Test mit `boxSignature()` und Pixeltest; Allokationsfall unverändert grün
- BUG-017 behoben — `PanControl2D.ts:544–553` Override mit `try/finally`, TSDoc, zwei Regressionstests, CHANGELOG »Fixed«
- IMPL-001 behoben — `layoutText.ts:74` `COMBINING_MARK`, `:156–160` Marke ohne Glyphe fällt weg; TSDoc, `docs/text.md:160–169`, drei Specs

Kleine Befunde: CHANGELOG-Einträge zu Tile-Box-Knoten und `layoutText()` formulieren »instead of …« (vom Plan so vorgegeben, CHANGELOG-üblich, kein Änderungsbedarf) · die übrigen kleinen aus dem ersten Review in Runde 1 erledigt.

Abweichungen des Implementierers (begründet, vom Reviewer gedeckt): Café-Test als `'A\u0301V'`, weil `tinyFontData()` nur A, V, `-`, Leerzeichen und 😀 kennt · Swap-Test vor dem Fix rot (seine Vorbedingung liest `contentSerial`) · Browser-Fall mit festen Farben Cyan/Magenta und ausgeblendeten Sprites · `false` an ein Pan-Flag nimmt die Listener nur in die Liste, `subscribe()` hängt sie an · `new RepeatingTilesProvider(x, undefined)` wirft nicht (Default `'none'`).

Nebenbefund `layoutText.ts:326`: vorbestehend — `git show 5ae68bb9:…/layoutText.ts:175`, `:192` rechnet `letterSpacing` hinter jedem Glyph gleich; nicht dieselbe Ursache wie IMPL-001 (dort: Marke ohne Glyphe), daher Queue, Urteil → Scope (Scope-Regel: alles).

## Findings im Volltext

**API-004 · low · packages/twopoint5d/src/map2d/Map2DTileStreamer.ts:205** (dazu `Map2D.ts:16`, `Map2D.ts:54`) — `renderers` des Tile-Streamers nicht öffentlich beschreibbar machen
`Map2DTileStreamer.renderers` ist ein öffentliches, zuweisbares `Set`. Wer Renderer direkt hineinsteckt, herausnimmt oder das Set ersetzt, umgeht `clearTiles()` und die `#laidOutSerials`-Buchführung: die Tiles des Renderers werden nie zurückgegeben. `Map2D` führt zusätzlich ein eigenes `#renderers`-Set und gleicht es beim Streamer-Wechsel mit `previous.renderers.has()` ab — der Zustand liegt an zwei Stellen und kann auseinanderlaufen. Beide Klassen dokumentieren das Risiko selbst (`Prefer addTileRenderer`).
Beleg: `renderers: Set<IMap2DTileRenderer> = new Set();` (Map2DTileStreamer.ts:205); Kommentar `renderers of a streamer is a public set` (Map2D.ts:52)
Empfehlung: Das Feld als `readonly renderers: ReadonlySet<IMap2DTileRenderer>` freigeben (intern ein privates Set) und nur über `addTileRenderer()`/`removeTileRenderer()` ändern lassen.

**API-005 · low · packages/twopoint5d/src/map2d/RepeatingTilesProvider.ts:61** (dazu `RepeatingTilesProvider.ts:29`, `TileSprites/TileSpritesFactory.ts:44`, `types.ts:17`) — Änderungen am Tile-Data-Provider für die Factory beobachtbar machen
Ein neues `tileIds`-Pattern oder ein anderes `limitToAxis` auf dem `RepeatingTilesProvider` ändert die gelieferten IDs, aber nichts meldet das der `TileSpritesFactory`: Die Karte zeigt weiter die alten Tiles, bis jemand `Map2D#clearTiles()` aufruft. Das steht in der Doku der Factory, ist aber eine stille Falle (kein Fehler, kein Hinweis). `IMapTileFactory` kennt mit `contentSerial` schon einen passenden Mechanismus, `IMap2DTileDataProvider` nicht.
Beleg: `A change made within the provider — a new pattern assigned to RepeatingTilesProvider#tileIds — is not seen by the factory; after one, call Map2D#clearTiles().` (TileSpritesFactory.ts:45-47)
Empfehlung: `IMap2DTileDataProvider` um ein optionales `readonly contentSerial?: number` erweitern, das `RepeatingTilesProvider` bei `tileIds`/`limitToAxis` hochzählt; die Factory addiert es in ihr eigenes `contentSerial`.
Entscheidung (Audit-Frage, 2026-12-10 vom Nutzer nach der Empfehlung beschlossen): optionales `contentSerial` am `IMap2DTileDataProvider`.

**API-006 · low · packages/twopoint5d/src/map2d/chunk-quad-tree/ChunkQuadTreeNode.ts:397** (dazu `:401`, `:405`, `:409`) — Öffentliche Quadranten-Tests von `ChunkQuadTreeNode` dokumentieren oder privat machen
`isNorthWest/isNorthEast/isSouthEast/isSouthWest(aabb)` sind öffentlich und über `public-api.ts` exportiert, haben aber kein TSDoc. Sie sind Hilfen für `#collectChunks()` und geben nur Auskunft, ob ein Kind existiert und die Box in dessen Richtung reicht; für einen Aufrufer ist der Name irreführend (klingt nach `aabb` liegt im Quadranten). Der Rest der Klasse ist dicht dokumentiert, hier fällt der Bruch auf. Zudem benennt die Abfrage-API an anderer Stelle anders (`findChunks`/`findChunksAt` hier, `findWithin`/`getTiles`/`getTile` im `Map2DSpatialHashGrid`).
Beleg: `isNorthWest(aabb: AABB2): boolean { return this.#nodes.northWest != null && aabb.isNorthWest(...) }`
Empfehlung: Die vier Methoden als `#`-private Methoden führen (kein Außenaufrufer in diesem Slice) oder mit TSDoc versehen, die den Nutzen sagt; bei der Gelegenheit die Abfragenamen der beiden Indizes in der Doku nebeneinanderstellen.

**PERF-006 · low · packages/twopoint5d/src/map2d/CameraBasedVisibilityHelpers.ts:267** (dazu `:297`, `:321`) — Debug-Helfer: Tile-Box-Helfer nicht pro sichtbarer Kachel anlegen
`#updateTileHelpers()` legt für jede sichtbare Kachel einen eigenen `Box3Helper` an (eigene Geometrie und eigenes Material); nur die Frustum-Boxen sind über `maxDebugHelpers` gedeckelt. Bei `maxVisibleTiles` 10 000 sind das bis zu 10 000 Helper samt GPU-Ressourcen. Der Pool schrumpft nie — überzählige Helfer werden nur unsichtbar (`#hideSurplus`) und bleiben bis `dispose()`/`add()` im Speicher. Betrifft nur den Debug-Modus (`show = true`).
Beleg: `this.#placeTileBoxHelper(tile.box, tile.primary ? ... : ...)` ohne Zähler (Zeile 267)
Empfehlung: Tile-Boxen über ein einziges `LineSegments`/`InstancedMesh` zeichnen oder ebenfalls deckeln und in der Doku erwähnen; alternativ den Pool nach einem Frame mit weniger Tiles auf die benutzte Größe kürzen und die überzähligen Helper freigeben.

**BUG-017 · low · packages/twopoint5d/src/controls/PanControl2D.ts:453** (dazu `PanControl2D.ts:481`, `InputControlBase.ts:151`) — Flags `pointerDisabled`/`keyboardDisabled` nach `destroyAllListeners()` mit dem Listener-Bestand abgleichen
`destroyAllListeners()` leert die Listener-Liste, lässt aber `#pointerDisabled` und `#keyboardDisabled` auf `false`. Danach meldet die Control, Pointer und Tastatur seien aktiv, hängt aber an keinem Host. `subscribe()` stellt nichts wieder her, und ein erneutes `pointerDisabled = false` bleibt wirkungslos wirkend, weil das Setter-Muster zwar neu hinzufügt, der Zustand aber nie als Widerspruch sichtbar wird. Die Doku nennt es einen Reset, der Aufrufer hat aber keinen Weg, den Zustand abzulesen.
Empfehlung: Entweder `destroyAllListeners()` in PanControl2D überschreiben und beide Flags auf `true` setzen, oder in der Doku von `pointerDisabled`/`keyboardDisabled` ausdrücklich festhalten, dass die Flags den Wunsch und nicht den Hook-Zustand abbilden (dafür gibt es `isActive`).

**IMPL-001 · low · packages/twopoint5d/src/text/layoutText.ts:71** (dazu `:150`, `:153`) — Variation Selectors und kombinierende Zeichen in `layoutText` wie Format-Zeichen behandeln
Verworfen werden nur Zeichen der Kategorien `Cc` und `Cf`. U+FE0F (Variation Selector-16, folgt fast jedem Emoji mit Textdarstellung wie ❤️) und kombinierende Zeichen wie U+0301 haben die Kategorie `Mn` und laufen in den normalen Zweig: Ist ein `fallback` gesetzt, zeichnet der Layouter dafür ein zusätzliches Fallback-Glyph samt Vorschub, ohne `fallback` entfällt es lautlos. Ein Text wie »Café« in NFD-Schreibweise oder »❤️« bekommt so ein unerwartetes zweites Zeichen. Die Doku legt »read by code point« offen, nennt diese Fälle aber nicht.
Beleg: `const CONTROL_OR_FORMAT = /^[\p{Cc}\p{Cf}]$/u;`
Empfehlung: `\p{Mn}` und die Variation Selectors (`\p{Variation_Selector}`) wie Format-Zeichen verwerfen, oder in der JSDoc von `layoutText` ausdrücklich festhalten, dass Graphem-Cluster nicht unterstützt sind und der Text vorher NFC-normalisiert werden soll.
