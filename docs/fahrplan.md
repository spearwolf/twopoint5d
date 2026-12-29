# Fahrplan: Open World

Die Reihenfolge, in der die Bausteine einer offenen Landschaft in die Library kommen: Boden, Wind, Wasser,
Schatten, Objekte, Spuren, Gras. Vorbild ist die Lookbook-Demo `shieldmaiden-ride`, die heute alles davon selbst
baut und am Ende auf der Library steht.

Hier steht, was als Nächstes zu tun ist und was erledigt ist. Wie ein Baustein aussieht, steht in seinem Proposal
unter [`packages/twopoint5d/docs/proposals/`](../packages/twopoint5d/docs/proposals/README.md); bei Widerspruch
gilt das Proposal. **M** heißt: macht der Maintainer selbst oder gibt es ausdrücklich frei.

## So arbeitet ein Agent diese Liste ab

1. Den ersten offenen Schritt nehmen, dessen Voraussetzungen abgehakt sind. Ein Schritt ist eine Phase eines
   Proposals und ein eigener Umsetzungsplan.
2. Das Proposal ganz lesen, dann [`AGENTS.md`](../AGENTS.md). Gebaut wird erst, wenn das Proposal `specified` ist;
   steht dort `proposed`, fehlt die Freigabe: fragen.
3. Fertig ist ein Schritt, wenn die Spalte »done when« der Phase erfüllt ist, Guide, Katalog, Skill und Changelog
   mitgezogen sind und `pnpm run ci` grün ist.
4. Im selben Commit: den Schritt hier abhaken und die Statuszeile des Proposals nachziehen, samt der Stellen, an
   denen der Bau vom Entwurf abweicht.
5. Fällt unterwegs etwas auf, das nicht zum Schritt gehört: unten unter »Funde« eintragen.

## Die Schritte

### 1. Boden mit Hügeln: `Terrain`

[`terrain.md`](../packages/twopoint5d/docs/proposals/terrain.md) · braucht nichts

- [x] **M** Freigabe: Der Boden darf Hügel haben (2026-12-28)
- [x] 1a. `PlantingBudget#join()`: eigene Arbeit im Zeitbudget
      ([`object-squares.md`](../packages/twopoint5d/docs/proposals/object-squares.md) §7, Phase A)
- [x] 1b. `Terrain`: Höhen für Shader und CPU, nah und fern (Phase A)
- [x] 1c. `TerrainMesh`: der sichtbare Boden, auch für Klicks (Phase B, nach 1b)
- [x] 1d. Die Demo auf `Terrain` (Phase C, nach 1c)
- [x] Neue Lookbook-Demo `terrace-glider`: im Gleiter über Terrassenfelder, eine Kraterwüste und eine gestufte Stadt, drei
      Höhenfunktionen über derselben Schlucht, dazu die Kacheln offengelegt und der Pilot zu Fuß (2026-12-28)

### 2. Wind: `Wind`

[`wind.md`](../packages/twopoint5d/docs/proposals/wind.md) · braucht nichts

- [x] **M** Freigabe (2026-12-28)
- [x] 2a. `Wind` und `bendByWind()` (Phase A)
- [x] 2b. Die Demo auf `Wind`; die Bäume folgen den Böen (Phase B)
- [x] Neue Lookbook-Demo `rooftop-duel`: ein Duell auf dem Dach, alles in einem Wind (2026-12-28)

### 3. Wasser: `Water`

[`water.md`](../packages/twopoint5d/docs/proposals/water.md) · 3a und 3b brauchen nichts

- [x] **M** Freigabe, samt Umfang: keine Flüsse mit Gefälle, keine Wasserfälle, keine Sicht unter Wasser (2026-12-28)
- [x] 3a. Klares Wasser: Wellen, Durchsicht, Tiefe, Gischt (Phase A)
- [x] 3b. Spiegelung (Phase B)
- [x] 3c. Die Demo auf `Water` (Phase C, nach 1d)
- [x] Neue Lookbook-Demo `drowned-district`: eine geflutete Straße in drei Zeitaltern, ein `Water`, das per
      `setLook()` und `level` von der Neonflut über das tote Wasser zur Solarlagune wechselt, und ein zweites im Bootslift

### 4. Schatten auf Hügeln: `GroundShadowMap`

[`shadows-on-hills.md`](../packages/twopoint5d/docs/proposals/shadows-on-hills.md) · braucht nichts

- [x] **M** Freigabe (2026-12-28)
- [x] 4a. `heightAt` und `shadeAtPoint()` (Phase A)
- [x] Neue Demo `long-shadows`: Endzeit-Ebene in Tusche, die Sonne zieht der Besucher, im Schatten verlieren die Toten
      seine Spur
- [x] 4b. Die Demo ohne den flachen Zwillingswald (Phase B)

### 5. Objekte pro Kachel: `ObjectSquares`

[`object-squares.md`](../packages/twopoint5d/docs/proposals/object-squares.md) · braucht 1a

- [x] **M** Freigabe (2026-12-28)
- [x] 5a. `ObjectSquares` (Phase B)
- [x] Neue Lookbook-Demo `dead-mile`: ein Highway ohne Ende, dessen Welt aus zwei `ObjectSquares` kommt
- [x] 5b. `Finds.ts` der Demo darauf (Phase C)

### 6. Spuren im Boden: `GroundTracks`

[`ground-tracks.md`](../packages/twopoint5d/docs/proposals/ground-tracks.md) · braucht nichts

- [x] **M** Freigabe (2026-12-28)
- [x] 6a. `GroundTracks`: Abdrücke und was gerade dort steht (Phase A)
- [x] 6b. `bendByTracks()`: Pflanzen weichen aus (Phase B)
- [x] 6c. Die Demo auf `GroundTracks` (Phase C)
- [x] Neue Lookbook-Demo `ash-drift`: ein Motorrad zeichnet in Asche, Matsch und Schnee

### 7. Gras aus einzelnen Halmen: `GrassField`

[`grass-field.md`](../packages/twopoint5d/docs/proposals/grass-field.md) · nutzt fast alles davor, darum zuletzt

- [x] **M** Freigabe (2026-12-28)
- [x] 7a. Halme im Wind auf flachem Boden, Kosten gemessen auf einer Desktop-Grafikkarte und einer in den Prozessor
      eingebauten Einheit, die für den Laptop steht; auf einem Handy nicht gemessen (Phase A, nach 2a)
- [x] 7b. Auf Hügeln, mit Spuren und dem Boden darunter (Phase B, nach 6a)
- [x] 7c. Die Demo auf `GrassField` (Phase C, nach 1d, 2b, 4b und 6c)
- [x] Neue Lookbook-Demo `tall-grass`: eine zugewachsene Vorstadt, in deren Rasen etwas jagt; seit dem 2026-12-29 ohne Ende
      in jede Richtung, vorher hielt eine unsichtbare Grenze die Figur auf

## Abnahme

- [x] `shieldmaiden-ride` sieht aus wie heute und ist nicht langsamer; von Hand gebaut sind nur noch Figuren, Himmel,
      Berge und der Inhalt der Welt (2026-12-28: auf einer RTX 4070 Ti bei 1080p unter WebGPU in jeder Szene schneller,
      ein Ritt im Mittel 10,9 statt 12,4 ms, unter WebGL 2 gleichauf)
- [x] Das Skill-Rezept »An open world with hills« führt von der Höhenfunktion bis zu Wasser, Schatten, Spuren und Gras:
      »Open world« in `recipes.md`, mit einer ganzen Seite, die auch im Guide steht
- [ ] **M** Release

## Funde

- [x] Ein Mesh, das sich in einer `GroundShadowMap` bewegt, lässt alle drei Karten mit allem darin neu zeichnen, auch die,
      die sein Schatten nicht erreicht (`#decide()` in `packages/twopoint5d/src/ground-shadows/GroundShadowMap.ts`): Eine
      gehende Figur kostete in `tall-grass` über tausend Draw Calls je Bild. Das Demo rechnet ihren Schatten jetzt im
      Shader; besser zeichnete die Karte nur, was der alte oder neue Schatten berührt.
      Issue: [#80](https://github.com/spearwolf/twopoint5d/issues/80). Behoben am 2026-12-29, gehalten von Specs und
      einem Browser-Test.
- [x] `tall-grass`: Wer übernahm, während die Figur geduckt war, blieb geduckt, und Umschalt ließ sie nicht rennen,
      sondern schleichen. Behoben am 2026-12-29: Umschalt richtet sie auf, gehalten von `Controls.spec.ts`.
- [x] Unter `RectangularVisibilityArea` wandert der Node des `Map2DTileRenderer` mit der Kartenmitte; was eine eigene
      Factory dort in Weltkoordinaten hinstellt, schwebt davon. Das fehlt im TSDoc von `IMapTileFactory#addToNode`
      (`packages/twopoint5d/src/map2d/types.ts`), in `map2d.md` und im Katalogeintrag `tile-map-parts-of-your-own`.
- [ ] `hash2()` in `packages/twopoint5d/src/scatter/hash.ts` gibt den Zellen (a, b) und (−a, −b) denselben Wert, wenn
      a und b durch dieselbe Zweierpotenz teilbar sind, bei jedem Seed und Salt: In einem Gebiet um den Ursprung
      betrifft das ein Drittel der Zellen (33,2 % von 200 × 200), von 0 bis 199 auf beiden Achsen keine. Ein
      `Scatter` ist dort zum Teil punktsymmetrisch; gemessen (Dichte gegenüberliegender Punkte korreliert mit 0,35),
      im Bild nicht aufgefallen. Der Fix ändert jede bestehende Welt und gehört in ein Release, das es ansagt;
      `foldHash()` daneben mischt Wert für Wert und hat das nicht. Issue: [#81](https://github.com/spearwolf/twopoint5d/issues/81).
- [x] `Water.ts` der Demo gibt beim `dispose()` eine unbenutzte Textur frei und nicht die Kopien, die
      `viewportTexture()` anlegt. Mit 3c erledigt: `Water.ts` ist weg.
- [x] Die Schichtentabelle in `packages/twopoint5d/docs/architecture.md` §2 kennt `meshes/`, `fields/`, `scatter/` und
      `ground-shadows/` nicht; die neuen Module der offenen Welt gehören mit hinein, am besten in einem Zug am Ende.
      Erledigt am 2026-12-28, die Reihenfolge nach den Importen der Quellen.
- [ ] Das Sichern von Target und Clear-State des Renderers steht in `GroundShadowMap` und `GroundTracks` je einmal.
      `SpritePicker`, `bakeImpostor` und `DirectorShapeCache` tun es ebenfalls, jeder in anderem Umfang: Ein Helfer in
      `src/utils/` lohnt; die Prüfung der Aufrufe hat ihn schon (`isTargetRenderer()`).
      Issue: [#82](https://github.com/spearwolf/twopoint5d/issues/82).
- [x] Ein als Ganzes gedrehtes `ImpostorField` wirft in einer `GroundShadowMap` ohne `heightAt` seinen Schatten entlang
      einer mitgedrehten Sonne: `FieldMirror#lightBy()` (`packages/twopoint5d/src/ground-shadows/FieldMirror.ts`) gibt
      `shadowLight` in Weltkoordinaten weiter, `PlanarShadow` liest es im Raum des Felds. Mit `heightAt` stimmt es.
      Behoben am 2026-12-28, gehalten von einem Spec und einem Browser-Test.
- [x] `Grass.ts` der Demo enthält in `#belongs()` ein wirkungsloses `from * 0`, und sein `mesh.count` wirkt nicht: An
      einer `InstancedBufferGeometry` liest three die Anzahl aus `instanceCount`, also zeichnet jeder Patch alle seine
      Halme, und `density` lässt keinen weg. Mit 7c erledigt: `Grass.ts` ist weg.
- [ ] **M** Was ein `GrassField` auf einem Handy kostet, ist ungemessen; Guide und Katalog sagen das. Nach der Messung
      gehören die Zahlen in die Tabelle unter »What a grass field costs, and who disposes what« in
      `packages/twopoint5d/docs/open-world.md`.
- [x] `heightAt` eines `Terrain` erfährt nicht, wie weit die Samples der Ebene auseinanderliegen, für die es gefragt wird.
      Steile Terrassen, deren Stufen feiner sind als eine grobe Zelle, werden fern zu einem Zickzack, und die Seite kann nur
      `fineWithin` und `texels` hochdrehen (`terrace-glider`: 480 und 128, 2,5 Millionen Dreiecke statt 1). Ein drittes
      Argument, der Abstand der Samples, ließe die Funktion fern weglassen, was dort nicht hineinpasst. Gebaut am 2026-12-28
      als `spacing`. In `terrace-glider` probiert und nicht übernommen: Der Unterschied war im Bild kaum zu sehen, vermutlich
      weil dort das Material die Terrassen aus einem Layer malt.
- [x] three gibt die Uniform-Puffer eines Meshes erst frei, wenn das Mesh oder sein Material `dispose` meldet; aus der Szene
      genommene Klone behielten sie. In `dead-mile` wuchsen sie auf einer Fahrt hin und zurück um rund 2000 je Runde. Behoben
      am 2026-12-28 in `ObjectSquares`, gehalten von `open-world-memory.test.js`. Alle anderen Bausteine waren dicht.
- [ ] `FieldSquares` gibt ein Quadrat nur dann in einem Stück frei, wenn es seinen Chunk allein füllt; sonst Sprite für
      Sprite (zehn Quadrate zu 1500: 10,3 statt 2,2 ms). Changelog und Guide nennen die Bedingung.
      Issue: [#83](https://github.com/spearwolf/twopoint5d/issues/83).
- [ ] **M** Beim Release: `since: unreleased` im Katalog und »unreleased« in `CAPABILITIES.md` müssen die Version nennen, sonst
      hält ein Agent die Bausteine der offenen Welt für nicht vorhanden.
