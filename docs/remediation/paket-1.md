# Paket 1 — Landschaft, Felder, Sprites und Partikel

Gehört zu `./remediation-plan.md`. Dort stehen Marke, Hash und der Stand des
Laufs, hier die Einzelheiten dieses Pakets. Bei Widerspruch gilt der Plan.

- Findings: BUG-001 (high), BUG-002 (high), BUG-004 (medium), BUG-005 (medium), BUG-006 (medium), RES-001 (medium), PERF-002 (medium)
- Ziel: Was in einer offenen Welt steht, wächst und raucht, bricht weder den Tab noch Modelle, verliert nichts wortlos und kostet nur, was sich bewegt.
- Modell: stärkste Stufe (sieben Befunde in sechs Modulen, dazu zieht jeder Guide, Katalog, Skill und CHANGELOG nach; Schritt 7 ist eine Invalidierungsregel, deren Fehler man nur im Bild sieht)
- Effort: medium
- Dateien (alle Pfade ab `packages/twopoint5d/`, wo nichts anderes steht):
  - Code: `src/terrain/TerrainMesh.ts`, `src/meshes/resolveParts.ts`, `src/fields/copiesOf.ts`, `src/fields/ImpostorField.ts` (nur TSDoc), `src/water/Water.ts`, `src/particles/ParticleEmitter.ts`, `src/particles/particleDef.ts` (nur TSDoc), `src/sprites/cameraNodes.ts`, `src/sprites/impostor/impostorNodes.ts`, `src/sprites/impostor/ImpostorView.ts`, `src/sprites/features/TableFrame.ts`, `src/ground-shadows/ShadeMap.ts`, `src/ground-shadows/GroundShadowMap.ts`, `apps/lookbook/src/demos/tall-grass/light.ts` (Repo-Wurzel, nur Kommentar)
  - Specs: `src/terrain/TerrainMesh.spec.ts`, `src/meshes/FeatureMeshes.spec.ts`, `src/fields/copiesOf.spec.ts`, `src/water/Water.spec.ts`, `src/water/hot-path-allocations.water.spec.ts`, `src/particles/ParticleEmitter.spec.ts`, `src/sprites/impostor/impostorNodes.spec.ts` (nur Import), `src/ground-shadows/ShadeMap.spec.ts`, `src/ground-shadows/GroundShadowMap.spec.ts`
  - Browser-Tests: `packages/twopoint5d-testing/test/sprites-table-frame.test.js`, `packages/twopoint5d-testing/test/ground-shadow-map.test.js` (Repo-Wurzel)
  - Doku: `docs/sprites.md`, `docs/open-world.md`, `docs/proposals/particles.md`, `docs/proposals/sprite-fields.md`, `docs/proposals/table-frames-and-palette-swap.md`, `docs/proposals/scenery-effects.md`, `docs/proposals/water.md`, `skills/using-twopoint5d/references/assets.md`, `CHANGELOG.md`, dazu `docs/fahrplan.md` in der Repo-Wurzel

## Vorgehen

Die Reihenfolge ist frei, jeder Schritt steht für sich. In jedem Schritt zuerst
der Regressionstest, rot sehen, dann der Fix; der rote Lauf gehört in den Report.
Vorher `AGENTS.md` lesen (»Rules you cannot read off the code«) und für den
CHANGELOG `.claude/skills/updating-changelog/SKILL.md`. Während der Arbeit nur die
Specs der angefassten Module laufen lassen, nie zwei Testläufe nebeneinander.

### 1. `TerrainMesh#raycast()` ohne gezeigte Kachel (BUG-001)

1. Test in `src/terrain/TerrainMesh.spec.ts`, `describe('raycast()')`: den Test
   »hits nothing before the first tile is shown« auf drei Strahlen erweitern —
   senkrecht nach unten wie jetzt, schräg nach oben von `(0, 10, 0)` nach
   `(10, 20, 10)`, schräg nach unten von `(0, 10, 0)` nach `(10, 0, 10)` — und jeden in
   drei Zuständen prüfen: vor dem ersten `update()`, nach einem `ground.update()` ohne
   gehaltene Kachel, nach `ground.dispose()` eines Meshs, das vorher Kacheln zeigte.
   **Der rote Lauf darf nicht hängen:** `vi.spyOn(terrain, 'height')` mit einer
   Implementierung, die nach 10 000 Aufrufen einen `Error` wirft (raycast ruft
   `terrain.height()` über die Instanz, der Spy greift). Nach dem Fix gilt
   zusätzlich `expect(height).not.toHaveBeenCalled()`.
2. Fix in `raycast()` als erste Anweisung:
   `if (this.#bounds.isEmpty()) return;` mit einem Kommentar, warum: eine leere Box
   lässt den Slab-Test alles durch und der Weg des Strahls hat kein Ende. Das deckt
   `dispose()` mit ab, das `#bounds.makeEmpty()` ruft; auch das `±texel` am Ende von
   `#sync()` lässt eine leere Box leer.
3. TSDoc von `raycast()`: ein Satz »While no tile is shown, and once disposed, it hits nothing.«
4. Kein CHANGELOG-Eintrag: `TerrainMesh` ist noch nicht veröffentlicht, der Eintrag
   unter `[Unreleased] / Added` stimmt weiterhin.

### 2. Quantisierte Geometrien in `bakedCopy()` (BUG-002)

1. Tests in `src/meshes/FeatureMeshes.spec.ts` neben »bakes the offset of a nested
   part into its copy«, alle über `new FeatureMeshes(Tree, {parts, capacity: 1})` und
   `partGeometry(fm).getAttribute(…)`:
   - normalisiertes `Int16Array`-`position` (32767 = 1), `mesh.scale` 10 → 10 statt −0,0003;
   - nicht normalisiertes `Int16Array`, `mesh.scale` 0.001 → 100 wird 0,1;
   - `position` und `normal` interleaved in einem `InterleavedBuffer` über einem
     `Int16Array` mit Stride 8, dieselben Erwartungen;
   - normalisiertes `Int8Array`-`normal` und `tangent` (vier Komponenten) unter einer
     Drehung um 90° um y: Richtung auf 1e-6 genau, `w` der Tangente unverändert;
   - die Geometrie des Aufrufers behält Array-Typ, Werte und `normalized`;
   - ein Attribut, das die Matrix nicht anfasst (`uv` als normalisiertes
     `Uint16Array`), bleibt, wie es ist.
2. Fix in `src/meshes/resolveParts.ts`, `bakedCopy()`: nach `mesh.geometry.clone()`
   und **vor** `applyMatrix4(matrix)` für `'position'`, `'normal'`, `'tangent'`: ist das
   Attribut da und `attribute.array` kein `Float32Array`, es durch
   `new BufferAttribute(new Float32Array(count * itemSize), itemSize)` ersetzen, gefüllt
   mit `setComponent(i, c, attribute.getComponent(i, c))`. `getComponent()` dekodiert
   `normalized` und liest interleaved wie einfach (an three 0.188 nachgeprüft); das neue
   Attribut ist nicht normalisiert. Ein kleiner Helfer in derselben Datei, kein Export.
   Kommentar: three schreibt das Ergebnis der Matrix in das Array zurück, und in einem
   ganzzahligen, wie `KHR_mesh_quantization` es bringt, läuft es über oder wird
   abgeschnitten. `flipWinding()` bleibt, wie es ist.
3. Die Listenform (`parts: [{geometry, material}]`) backt keine Matrix ein und bleibt unberührt.
4. Doku: `docs/sprites.md`, Bullet »**`parts` takes an `Object3D` as well**« (bei Zeile 3451),
   ein Satz: a `.glb` with quantized positions (`KHR_mesh_quantization`, as `gltfpack` writes
   it) goes in as it is, its copy holds them as floats. TSDoc von `resolveParts()` ebenso.
5. CHANGELOG `### Fixed`: »`FeatureMeshes` draws a model with quantized geometry
   (`KHR_mesh_quantization`, as `gltfpack` writes it) where and as large as it stands: `position`,
   `normal` and `tangent` of its copy are floats before the matrix of the mesh is baked in; the
   species of an `ImpostorField` built from such an `Object3D` too«.

### 3. `plantFrom()` und die Kinder eines `InstancedMesh` (BUG-004)

1. Tests in `src/fields/copiesOf.spec.ts`, `describe('refusals')`: ein `InstancedMesh`
   mit einem Kind `Mesh` namens `lantern`; ein `Group` zweier `InstancedMesh`es gleicher
   Zahl, deren zweites ein Kind trägt. Beide werfen `TypeError` mit dem vollen Wortlaut aus 2.
2. Fix in `src/fields/copiesOf.ts`: ein Helfer, gerufen in **beiden** `InstancedMesh`-Zweigen
   nach der Prüfung von `count`, im Gruppen-Zweig für jedes Mesh. Er wirft für
   `mesh.children[0] !== undefined` einen `TypeError`:
   `` `${where}: the InstancedMesh ${describeValue(mesh.name)} has a child, ${describeThreeValue(child, 'isObject3D')} ${describeValue(child.name)}, which would leave the scene with it — move it to another parent first` ``.
   `TypeError`, weil dieselbe Datei ein Kind mit Kindern bei verlinkten Duplikaten ebenso ablehnt.
   Kommentar: der `GLTFLoader` hängt die Kindknoten eines instanzierten Knotens in dessen `InstancedMesh`.
3. TSDoc von `copiesOf()` und von `ImpostorField#plantFrom()` (`@throws`): »an `InstancedMesh`
   with children of its own« bei den `TypeError`s.
4. Doku: `docs/sprites.md`, »What it takes« (bei 3955) mit einem Satz, warum (die Kinder verließen
   mit dem Objekt die Szene) und was zu tun ist (`scene.attach(child)` vor `plantFrom()` lässt es an
   seinem Platz); die Ablehnungsliste `plantFrom()` (bei 4215);
   `docs/proposals/sprite-fields.md` §3.3 »What it takes« und die Liste bei Zeile 1011;
   `skills/using-twopoint5d/references/assets.md` bei Zeile 178 (»goes whole into
   `ImpostorField#plantFrom()`«): a child node of it moves to another parent first.
5. CHANGELOG `### Fixed`, mit `(**BREAKING**). See the Migration Guide`, und ein
   `### Migration Guide` am Ende von `[Unreleased]` (den Abschnitt gibt es dort noch nicht)
   mit einem `####`-Block: vorher `await forest.plantFrom(renderer, lamps)`, nachher
   `for (const child of [...lamps.children]) scene.attach(child);` davor.

### 4. `Water#stir()` ohne Abnehmer (RES-001)

Entschieden: ein fester Deckel, das Älteste weicht. Ein Deckel, der das Entfernteste
fallen ließe, hielte bei ausgesetztem `update()` alte Stellen fest, an denen niemand
mehr watet; im laufenden Bild ist 1024 so weit über jeder echten Szene, dass die Zusage
»those nearest to the camera are drawn« hält.

1. Tests:
   - `src/water/Water.spec.ts`, `describe('stir()')`, Wasser mit `{stirrers: 1}`:
     `stir(0, 0, 1)`, danach 1023 Stellen bei `x = 50 + i`, dann `update()` → gezeichnet wird `x = 0`;
     dasselbe mit 1024 weiteren Stellen → gezeichnet wird `x = 50`. Die Kamera kommt aus `lookOut()` wie nebenan.
   - ebenda: nach `dispose()` wirft `stir(1, 2, 1)` nicht, `stir(Number.NaN, 0, 1)` weiterhin einen `RangeError`.
   - `src/water/hot-path-allocations.water.spec.ts`, zwei Fälle nach dem Muster des vorhandenen:
     `stir()` nach `dispose()` und `stir()` ohne `update()` (in der Runde ganze Zahlen übergeben)
     allozieren unter 1 Byte je Aufruf. Beide sind vor dem Fix rot.
2. Fix in `src/water/Water.ts`:
   - Modulkonstante `KEPT_STIRS = 1024` mit Kommentar; Feld `readonly #keptStirs: number`,
     im Konstruktor `Math.max(KEPT_STIRS, 4 * stirrers)`;
   - `stir()`: nach den drei Prüfungen
     `if (this.#disposed || strength === 0 || this.#uniforms.stirs === undefined) return;`, dann
     `const at = this.#stirred++ % this.#keptStirs;`, der Rest bleibt;
   - `#takeStirs()`: `this.#stirring = Math.min(this.#stirred, this.#keptStirs)`;
   - `dispose()`: `this.#stirs.length = 0`.
3. TSDoc von `stir()`: »Without an `update()` in between, the last 1024 places are kept, or four times
   `stirrers` where that is more. Once disposed it still refuses such input and does nothing.«
   `docs/open-world.md`, Tabellenzeile `stir(x, z, strength)` (bei 1850): der Deckel in einem Halbsatz.
   `docs/proposals/water.md` §2.6: ein Satz.
4. Kein `Fixed`-Eintrag: `Water` ist noch nicht veröffentlicht. Im `Added`-Eintrag zu
   `Water#update()` bei `Water#stir(x, z, strength)` den Deckel in einem Halbsatz ergänzen.

### 5. Das Intervall eines `puffs`-Emitters (BUG-005)

Beschlossen in »Entscheidungen« des Plans: das Intervall gilt auch über ein Aus und An.

1. Tests in `src/particles/ParticleEmitter.spec.ts`, `describe('puffs')`:
   - Def `{puffs: {count: 5, every: 2}, life: 1, size: 1}`, `console.warn` gespäht:
     `hold(true)`, `step(0.1)`, `hold(false)`, `step(0.1)`, `hold(true)`, `step(0.1)` →
     `alive` 5, keine Warnung; weiter in 0,1er-Schritten → der zweite Puff kommt 2 s nach dem
     ersten, nicht früher (eine Stufe davor und danach prüfen, mit Abstand zur Float-Grenze);
   - länger als `every` losgelassen (30 × 0,1 s) → das nächste `hold(true)` pufft im nächsten `step()`;
   - der erste Puff nach dem ersten `hold(true)` kommt sofort, auch wenn vorher schon Schritte
     ohne Hold liefen;
   - `every: [0.5, 1]`, `life: 1.2`, `seed: 7`, 400 Schritte zu 0,05 s, in jedem dritten der Hold
     umgeschaltet → keine Warnung.
2. Fix in `src/particles/ParticleEmitter.ts`:
   - `hold()`: die Zeile `this.#nextPuff = 0;` entfällt (das Feld beginnt bei 0);
   - `#emit()`, Zweig `'puffs'`: ohne Hold
     `this.#nextPuff = Math.max(0, this.#nextPuff - dt); return;`, Kommentar: der Abstand zweier
     Puffs unterschreitet `everyMin` nie, und damit rechnet `capacityOf()`.
   - `capacityOf.ts` bleibt, wie es ist.
3. TSDoc: `hold()` (»The interval between two puffs runs on in `step()` while the emitter is let go:
   held again within it, it puffs at its end, and after it at once.«); `ParticleDef.puffs` in
   `particleDef.ts` sinngemäß kurz.
4. Doku: `docs/sprites.md`, Bullet »`hold(true)` says that …« (bei 2729) und die Tabellenzeile
   `puffs` (bei 2853); `docs/proposals/particles.md` Tabelle §2.2 (Zeile 83) und die Testliste §11.1
   (Zeile 446). Der Abschnitt »The capacity« stimmt danach wieder und bleibt.
5. CHANGELOG `### Fixed`, mit `(**BREAKING**). See the Migration Guide`, und ein `####`-Block im
   Migration Guide: wer bei jedem Anschalten sofort einen Puff will, nimmt eine Def mit `burst`, die
   mit jedem Wechsel des Holds von `false` auf `true` und mit `fire()` feuert, und eine `capacity` für
   die Bursts, die zugleich leben.

### 6. `tableFrame({views})` unter orthografischer Kamera (BUG-006)

Beschlossen in »Entscheidungen« des Plans: die Bildwahl folgt der Blickrichtung.

1. Browser-Test in `sprites-table-frame.test.js` mit `ViewKind` und `colourTable()`, ein Sprite von
   4 × 4 bei `x = 8`, `z = 0`, `yaw` 0, Kamera bei `(0, 10, 10)`, `lookAt(0, 0, 0)`:
   - `OrthographicCamera(-12, 12, 12, -12, 0.1, 100)`: gelesen an der Projektion des Sprites
     (`position.project(camera)`), erwartet Ansicht 0 (vor dem Fix Ansicht 7);
   - dieselbe Szene unter einer `PerspectiveCamera(90, 1, 0.1, 100)` vom selben Ort: Ansicht 7, denn dort zählt der
     Ort; der Fall ist vorher und nachher grün und hält die Unterscheidung fest.
   Rot sehen mit `pnpm test:browser:quick --files test/sprites-table-frame.test.js`.
2. Fix:
   - `cameraEyeLocal()` aus `src/sprites/impostor/impostorNodes.ts` samt TSDoc nach
     `src/sprites/cameraNodes.ts` verschieben, neben `cameraPositionLocal()` und
     `cameraBackLocal()`, aus denen es besteht: ein Feature unter `features/` soll nicht aus
     `impostor/` importieren. Importe nachziehen in `impostorNodes.ts` (dort werden
     `cameraBackLocal`, `cameraPositionLocal` und womöglich `cameraEyeLocal` selbst unbenutzt),
     `ImpostorView.ts`, `impostorNodes.spec.ts`. Kein Re-Export; es ist `@internal`.
   - `viewOf()` in `TableFrame.ts` nimmt statt `cameraPosition: Node<'vec3'>` ein `eye: Node<'vec4'>`:
     `const toCamera = sub(eye.xyz, mul(instancePosition, eye.w));`, gerufen mit `cameraEyeLocal()`.
     Der Rest der Rechnung bleibt; der Sonderfall »straight above« trägt auch für eine Richtung.
3. TSDoc von `viewOf()` und `tableFrame()`; `docs/sprites.md`, Bullet »**View `k`**« (bei 808): »Under an
   orthographic camera `toCamera` is the direction towards the camera, one for every sprite: sprites
   of one yaw show one view, wherever they stand.«; `docs/proposals/table-frames-and-palette-swap.md`
   §4.2 (die Formelzeile `toCamera`).
4. CHANGELOG `### Fixed`. Kein Migration-Block: der Guide sagt dieses Verhalten schon zu.

### 7. `GroundShadowMap`: nur die Karten zeichnen, die den Schatten zeigen (PERF-002)

**Abweichung von der Empfehlung, mit Grund.** Die Empfehlung zeichnet die Karten neu, deren
Quadrat der alte oder neue Umriss berührt. Das Quadrat der nahen Karte liegt aber in dem der
mittleren und (mit `endless` immer) in dem der fernen: für die Figur neben der Kamera, den Fall aus der
Beschreibung, berührt der Schatten immer alle drei, und es bliebe bei drei Karten je Bild.
Deshalb kommt eine zweite Regel dazu: Eine äußere Karte, deren betroffene Stelle niemand liest, weil
die nächstinnere sie dort allein beantwortet (`weight()` ist bis 0,7 ihrer Hälfte genau 1), wird nur als
veraltet gemerkt und erst gezeichnet, wenn die innere Karte weiterrückt. So hält es die Klasse schon mit der
mittleren Karte, die nahe verdeckt. Das Bild bleibt gleich, eine API ändert sich nicht. Nur für
Meshes; der Weg der Felder (`#changedAt()`, `FieldMirror`) bleibt unangetastet, seine Specs in
`GroundShadowMap.fields.spec.ts` bleiben unverändert grün.

1. `src/ground-shadows/ShadeMap.ts`:
   - `export const READ_ALONE = 0.7` — der Anteil der Hälfte, bis zu dem eine Karte allein gelesen
     wird; `#read()` in `GroundShadowMap.ts` nimmt sie für die nahe und die mittlere Karte statt der Zahl;
   - Feld `stale = false`: »Something changed where the next map in is read alone: draw once that one moves.«;
   - `covers(x, z, reach): boolean`, neben `sees()`:
     `Math.max(Math.abs(x − centerX), Math.abs(z − centerZ)) + reach <= READ_ALONE * half`;
   - `follow()` antwortet `boolean`: ob die Karte sich bewegt oder ihre Größe geändert hat.
2. `src/ground-shadows/GroundShadowMap.ts`:
   - `#follow()`: `nearMoved` und `middleMoved` aus den beiden `follow()`-Aufrufen; `toggled`, wenn
     `inUse` vom Wert in `#middleInUse` abweicht (vor dem Schreiben lesen). Dann:
     `if (nearMoved && this.#middle.stale) this.#middle.dirty = true;` und
     `if (this.#far.stale && (toggled || (inUse === 1 ? middleMoved : nearMoved))) this.#far.dirty = true;`
   - den Rumpf der Schleife in `#boundProxies()` als `#bound(mesh, proxy)` herausziehen und an beiden Stellen nutzen;
   - neu `#redrawAround(proxy)`: ohne `frustumCulled` → `#redrawAll()`; bei leerer `boundingSphere`
     (`isEmpty()`, ein Proxy, der noch nie platziert wurde) nichts; sonst die Kugel über einen
     Scratch-`Sphere` mit `applyMatrix4(proxy.matrix)` in die Ebene bringen — genau die, nach der three
     den Proxy aussortiert — und je Karte: `sees()` nicht → weiter; innere Karte `covers()` →
     `stale = true`; sonst `dirty = true`. Innere Karte der mittleren ist die nahe; der fernen die mittlere,
     solange `#middleInUse` 1 ist, sonst die nahe; die nahe hat keine;
   - `#decide()`: Geometrietausch und Bewegung in einen Ablauf: Matrix rechnen; sind Geometrie **und**
     Matrix gleich, weiter; sonst `#redrawAround(proxy)` für die alte Stelle, dann bei
     Geometrietausch `dispose`-Event und neue Geometrie wie jetzt, Matrix kopieren,
     `matrixWorldNeedsUpdate`, `#bound(mesh, proxy)`, `#redrawAround(proxy)` für die neue Stelle.
     Das stille Bild nimmt weiter den frühen `continue` und alloziert nichts;
   - `addMesh()`: kein `#meshChanged()` mehr; das nächste `#decide()` findet den neuen Proxy
     (Matrix noch die Einheitsmatrix, die geflachte nie) und markiert, was ihn zeigt;
   - `removeMesh()`: `if (this.#sunUp()) this.#redrawAround(proxy);`, bevor der Proxy geht. `#meshChanged()` entfällt;
   - `#draw()`: mit `dirty` und `pending` auch `stale` zurücksetzen.
3. Specs in `GroundShadowMap.spec.ts` (Werte in Zug 0 mit der Regel nachgerechnet; Kamera `(0, 5, 0)`, Hälften 16/64/512; der Würfel `box()` hat
   Reichweite 1,5, die nahe Karte deckt bis 11,2, die mittlere bis 44,8). Erwartet in `halvesDrawn()`:

   | Fall | gezeichnet |
   | --- | --- |
   | Mesh von x 0 nach 1, bei 0 hinzugefügt, bei 0 entfernt, bei 0 mit neuer Geometrie | `[16]` |
   | von 13 nach 13,5 (Rand der nahen Karte) | `[64, 16]` |
   | von 30 nach 31 | `[64]` |
   | von 50 nach 51 | `[512, 64]` |
   | von 100 nach 101 | `[512]` |
   | von 100 nach 0 | `[512, 16]` |
   | nach 0 → 1: Kamera auf x 2,1, danach auf 8,1 | `[64, 16]`, danach `[512, 64, 16]` |
   | dieselbe Kamerafahrt ohne bewegtes Mesh | `[16]`, danach `[64, 16]` |
   | Kamera auf y 40 (nahe Karte 64, mittlere außer Gebrauch), Mesh von 20 nach 21, Kamera zurück auf y 5 | `[64]`, danach `[512, 64, 16]` |
   | `frustumCulled = false`, bewegt | `[512, 64, 16]` |

   Anzupassen, weil sie drei Karten erwarten: »addMesh casts, a moved mesh and removeMesh redraw every
   map« (umbenennen), »a mesh given another geometry casts the new one«, »drawn where its shadow
   reaches, near, middle and far«, »dispose releases the targets …«. Wo ein Test alle drei Karten
   *braucht*, um sie anzusehen, das Mesh vor dem ersten `update()` hinzufügen (`make()` statt
   `drawn()`) oder `setSun()` rufen; keine Erwartung abschwächen. In `ShadeMap.spec.ts` je ein Test für `covers()` und die Antwort von `follow()`.
4. Browser-Test in `ground-shadow-map.test.js`: ein Mesh neben der Kamera in zehn Schritten bewegen, je
   Schritt `map.update()`, dann `viewer` so weit versetzen, dass die nahe Karte rückt (Hälfte 8: mehr
   als 1), noch einmal `update()`; das Bild des Bodens gleicht dem einer frisch gebauten Karte an
   derselben Stelle (`diffPixels()`, `differing` 0 oder begründet nahe 0 wegen des Texelrasters), einmal
   über der alten und einmal über der neuen Stelle des Meshs. `viewer` gehört der ganzen Suite: am Ende zurückstellen.
5. Doku, je am Wortlaut der Stelle:
   - TSDoc von `addMesh()`, `removeMesh()`, `update()`;
   - `docs/sprites.md`: Kommentar im Codeblock bei 5152 (»draws every map again«); »A figure with bones«
     (bei 5168); »Still yours« (bei 5179); »When it draws« (bei 5402): `setSun()` und die Felder zeichnen jede
     Karte, ein Mesh die, die seinen Schatten zeigen, wo er lag und wo er liegt, eine weitere Karte erst,
     wenn die nächstinnere, die sie dort verdeckt, weiterrückt, mit `frustumCulled` aus jede. Neuer
     Bullet hinter »Only where it reaches«: was eine Figur neben der Kamera kostet (die nahe Karte in jedem
     Bild, die mittlere mit jedem Schritt der nahen, die ferne mit jedem der mittleren);
   - `docs/proposals/scenery-effects.md`: Punkte 11, 16 und 24 der Liste und §9;
   - `apps/lookbook/src/demos/tall-grass/light.ts:128`: »Whatever moves in a `GroundShadowMap` has every map
     drawn anew …« wird zu: a figure that walks has the near map of a `GroundShadowMap` drawn in every
     frame, with all that stands around it; one figure costs this. Die Demo selbst bleibt;
   - `docs/fahrplan.md` (Repo-Wurzel, deutsch), erster Eintrag unter »Funde«: `[x]`, am Ende »Behoben am
     <Datum>, gehalten von Specs und einem Browser-Test.« nach dem Muster der Nachbarn.
6. CHANGELOG `### Changed`: `perf: GroundShadowMap draws …`.

### Nicht anfassen, nicht melden

Diese Befunde stehen schon im Audit und liegen außerhalb des Laufs, auch wenn sie in den geänderten
Dateien auffallen: das `dispose`-Ereignis eines Meshs in `GroundShadowMap#addMesh()`, der Leser einer
disposed Karte, das Spiegel-Target einer unbenutzten Kamera und das endlose Wachsen von Drift und Sekunden in
`Water`, die Eltern der Kamera in `ParticleEmitter#step()`, die ersten Züge kleiner Seeds, fehlende
Sätze zum Verhalten nach `dispose()` im TSDoc anderer Members.

- Verify:

  ```bash
  pnpm lint && pnpm typecheck && pnpm test:scripts \
    && pnpm nx test twopoint5d --output-style=stream -- src/terrain src/meshes src/fields src/water src/particles src/sprites src/ground-shadows \
    && pnpm nx test lookbook --output-style=stream -- src/demos/tall-grass \
    && pnpm test:allocations \
    && pnpm test:browser --files test/sprites-table-frame.test.js --files test/ground-shadow-map.test.js --files test/sprites-impostor.test.js --files test/impostor-field-plant-from.test.js --files test/meshes-features.test.js --files test/particles.test.js --files test/water.test.js --files test/open-world-memory.test.js
  ```

  Mehrere Browser-Testdateien gehen nur mit je einem eigenen `--files` (ausprobiert am 2026-12-29);
  die Dateien ohne Rendering laufen immer mit. Alles nacheinander: `AGENTS.md` verbietet zwei Suiten nebeneinander.
- Commit:

  ```
  fix!: keep landscapes, fields and particles whole, and redraw only the shadow maps that show a moved mesh

  - TerrainMesh#raycast() hits nothing while no tile is shown instead of walking a ray without an end
  - FeatureMeshes turns quantized positions, normals and tangents into floats before it bakes a matrix in
  - ImpostorField#plantFrom() refuses an InstancedMesh with children instead of taking them out of the scene
  - Water#stir() keeps a bounded number of places and none once disposed
  - a puffs emitter keeps its interval across hold(false) and hold(true), so its capacity holds
  - ParticleEmitter#busy counts a running puff interval and cleared particles still on the mesh
  - tableFrame({views}) picks the view by the direction of an orthographic camera
  - GroundShadowMap redraws the maps that show the shadow of a moved mesh, not all three

  BREAKING CHANGE: ImpostorField#plantFrom() throws a TypeError for an InstancedMesh with children;
  attach them to another parent first. A puffs emitter held again within its interval puffs at the end
  of it, not at once; use a burst for a puff with every hold(true).
  ```

- Verlauf:
  - 2026-12-29 Zug 0: Detailplan steht · alle sieben Findings unverändert an ihrer Fundstelle
    (`TerrainMesh.ts:230`, `resolveParts.ts:119`, `copiesOf.ts:61` und `:67`, `Water.ts:370`,
    `ParticleEmitter.ts:304`, `TableFrame.ts:125`, `GroundShadowMap.ts:492` und `:499`) · PERF-002 mit
    erweiterter Lösung, Grund in Schritt 7 · »Offene Befunde« und Folgen leer, nichts zu verteilen ·
    Restplan unverändert: Paket 2 und 3 berühren keine dieser Dateien · Issue #80 auf GitHub
    beschreibt PERF-002; schließen kann es der Nutzer nach dem Push
  - 2026-12-29 Zug 1: Implementierer beauftragt (opus, medium), Report `paket-1.impl-0.json`
  - 2026-12-29 Zug 2: Report FERTIG, 37 Dateien geändert (dazu die Katalogeinträge `particles` und
    `ground-shadow-map`), Arbeitsbaum schmutzig · Verify ohne Nx-Cache exit 0, `paket-1.verify.log`
  - 2026-12-29 Zug 3: Reviewer beauftragt (opus, medium), Diff `paket-1.diff`, Report `paket-1.review-0.json`
    · Urteil: alle sieben behoben, 0 kritisch, 2 wichtig (`busy` kennt das Restintervall eines
    puffs-Emitters nicht; Commit-Message ohne Kennzeichnung des Bruchs), 5 klein
  - 2026-12-29 Zug 4, Runde 1: `busy` und die fünf kleinen Befunde an denselben Implementierer (Resume),
    `paket-1.impl-1.json`; die Commit-Message korrigiert der Runner
    · Report FERTIG, drei neue Regressionstests vorher rot · Verify ohne Nx-Cache exit 0,
    `paket-1.verify.log` · Diff `paket-1.r1.diff`, Nachprüfung `paket-1.review-1.json`
    · Nachprüfung: `busy`, Commit-Message und vier kleine erledigt, sieben Findings bleiben behoben; neu 1 wichtig
    (`busy` ist nach `clearParticles()` `false`, obwohl erst `step()` das Mesh leert), 1 klein (Umbruch)
  - 2026-12-29 Zug 4, Runde 2: beide Befunde an einen frischen Implementierer (opus, medium; schon die
    stärkste Stufe), `paket-1.impl-2.json`
    · Report FERTIG, Spec `a host that steps it only while it is busy takes cleared particles off the mesh`
    vorher rot · Verify ohne Nx-Cache exit 0, `paket-1.verify.log` · Diff `paket-1.r2.diff`, Nachprüfung
    `paket-1.review-2.json`: beide erledigt, nichts Neues
  - 2026-12-29 Zug 5: Commit 379e7b37, 38 Dateien, Arbeitsbaum sauber

## Urteil des Reviewers (Runde 2, `paket-1.review-2.json`)

Pfade ab `packages/twopoint5d/`.

- BUG-001: behoben, `src/terrain/TerrainMesh.ts:228`
- BUG-002: behoben, `src/meshes/resolveParts.ts:122` und `:132`
- BUG-004: behoben, `src/fields/copiesOf.ts:49`, `:73`, `:83`
- BUG-005: behoben, `src/particles/ParticleEmitter.ts:537`, dazu `busy` in `:254`
- BUG-006: behoben, `src/sprites/features/TableFrame.ts:122`
- RES-001: behoben, `src/water/Water.ts:386` und `:485`
- PERF-002: behoben, `src/ground-shadows/GroundShadowMap.ts:503` und `:584`

Kleine Befunde: keine offen, alle in Runde 1 und 2 erledigt.

## Nebenbefunde und ihre Urteile

- `src/fields/copiesOf.ts:35`, `SkinnedMesh` und `BatchedMesh` als verlinkte Duplikate: → Scope. Vom
  Implementierer für `SkinnedMesh` am Build nachgestellt, für `BatchedMesh` nur am Code gelesen. Eigene
  Ursache (Klassenprüfung), nicht die Kinder eines `InstancedMesh`, deshalb Queue statt dieses Pakets.
- `src/fields/copiesOf.ts`, `instanceColor` wird nicht gelesen: gegenstandslos, `docs/sprites.md` sagt es
  unter »Instance attributes out of the `.glb`« ausdrücklich.
- `src/meshes/resolveParts.ts`, `tangent.w` unter gespiegelter Matrix (Vermutung des Implementierers):
  gegenstandslos. three bildet die Bitangente im Shader als `cross(normal, tangent) * w` aus schon
  transformierten Vektoren (`Bitangent.js:18`, `:60`), ein direkt gezeichnetes Mesh rechnet also dasselbe.

## Findings im Volltext

**BUG-001 · high · packages/twopoint5d/src/terrain/TerrainMesh.ts:230** — TerrainMesh#raycast() ohne gezeigte Kachel abbrechen (Endlosschleife)
Weitere Stellen: `packages/twopoint5d/src/terrain/TerrainMesh.ts:246`, `packages/twopoint5d/src/terrain/TerrainMesh.ts:317`, `packages/twopoint5d/src/terrain/TerrainMesh.spec.ts:210`

Solange keine Kachel gezeigt wird (vor dem ersten update(), bevor terrain.update() die erste Kachel übernommen hat, nachdem alle Kacheln gefallen sind und nach dispose()), ist #bounds eine leere Box3 (min=+Inf, max=-Inf). Der Slab-Test verwirft damit nicht, sondern liefert from=near und to=far (beim Raycaster Infinity). Für einen Strahl mit x- und z-Anteil, der nicht auf den Boden herunterkommt (z. B. Maus über dem Himmel), läuft die t-Schleife endlos und friert den Tab ein; ein abwärts gerichteter Strahl liefert einen Treffer auf einem Mesh, das nichts zeigt. Der vorhandene Test »hits nothing before the first tile is shown« schießt nur senkrecht und nimmt den frühen Ausstieg bei direction.x === 0.

Beleg: Node-Probe gegen dist (10:51, neuer als der letzte Commit an src/terrain): Raycaster von (0,10,0) Richtung normalize(0.5,0.5,0.5) → in allen drei Zuständen (vor update, update ohne Kachel, nach dispose) mehr als 2.000.000 terrain.height()-Aufrufe, Abbruch nur durch die eingebaute Zählsperre. TSDoc Zeile 221 verspricht Treffer nur auf dem Boden, den das Mesh zeigt.

Empfehlung: Am Anfang von raycast() `if (this.#bounds.isEmpty()) return;` (deckt disposed mit ab) und den Test um einen schrägen, aufwärts gerichteten Strahl vor der ersten Kachel und nach dispose() ergänzen.

**BUG-002 · high · packages/twopoint5d/src/meshes/resolveParts.ts:119** — Quantisierte Modellgeometrien vor dem Einbacken der Matrix nach Float32 wandeln
Weitere Stellen: `packages/twopoint5d/src/meshes/resolveParts.ts:122`

`bakedCopy()` klont die Geometrie und ruft `applyMatrix4()` darauf. Bei ganzzahligen `position`-Attributen (KHR_mesh_quantization, etwa nach gltfpack; dort steckt die Dekodierung gerade in der Node-Transformation) schreibt three das Ergebnis in das Int-Array zurück: Werte außerhalb des Bereichs laufen über, kleine werden auf 0 abgeschnitten. `FeatureMeshes` zeichnet dann ohne jede Meldung ein zerstörtes Modell.

Beleg: Belegskript gegen `dist/lib`: normalisiertes Int16-`position`, `mesh.scale = 10` → Vertex `-0.000305` statt `10`; `Int16Array` mit Maßstab 0.001 → alle Werte 0.

Empfehlung: In `bakedCopy()` vor `applyMatrix4()` jedes Attribut, das die Matrix verändert (`position`, `normal`, `tangent`), in ein nicht normalisiertes `Float32`-`BufferAttribute` umkopieren, sofern sein Array kein `Float32Array` ist (auch interleaved); Spec mit quantisierter Geometrie ergänzen.

**BUG-004 · medium · packages/twopoint5d/src/fields/copiesOf.ts:61** — plantFrom(): Kinder eines InstancedMesh ablehnen statt still aus der Szene zu nehmen
Weitere Stellen: `packages/twopoint5d/src/fields/copiesOf.ts:67`, `packages/twopoint5d/src/fields/ImpostorField.ts:902`

copiesOf() prüft nur bei verlinkten Duplikaten, dass ein Kind selbst keine Kinder hat. Trägt ein InstancedMesh eigene Kinder, werden sie weder gepflanzt noch abgelehnt; object.removeFromParent() nimmt sie danach samt dem Objekt aus der Szene. Der GLTFLoader von three hängt Kindknoten eines EXT_mesh_gpu_instancing-Knotens genau dort ein (node.add(children[i])), der Fall entsteht also beim Laden. Mit einem Skript gegen dist nachgestellt: zwei Kopien gepflanzt, das Kind »lantern« ist aus der Szene verschwunden, ohne Meldung. Das widerspricht der Hausregel »nothing is passed over without a word«. Der Blender-Exporter schreibt solche Knoten nicht, andere Exporteure und Handarbeit können es.

Beleg: `if (isInstanced(object)) { if (object.count < 1) return refuse(); …` gegenüber `children.every((child) => isPlainMesh(child) && child.children.length === 0)`

Empfehlung: In beiden InstancedMesh-Zweigen Kinder an den InstancedMeshes mit einer Meldung ablehnen, die das Kind nennt, und TSDoc, Guide und copiesOf.spec.ts um den Fall ergänzen.

**RES-001 · medium · packages/twopoint5d/src/water/Water.ts:370** — Water#stir(): nach dispose() nichts mehr sammeln und die Liste ohne update() begrenzen
Weitere Stellen: `packages/twopoint5d/src/water/Water.ts:528`

stir() prüft #disposed nicht und legt bei jedem Aufruf einen weiteren Vector3 in #stirs ab; geleert wird #stirred nur in #takeStirs(), also in update(). Nach dispose() kehrt update() vorher zurück, die Liste wächst dann mit jedem Frame weiter, in dem die Seite noch umrührt. Dasselbe geschieht an einem lebenden Wasser, dessen update() ausgesetzt ist. Kommt update() danach wieder, wählt #takeStirs() die nächsten Stellen in O(n·(n−stirrers)) aus. Das widerspricht resource-lifecycle.md §3: eine ändernde Methode ohne Gegenstand ist ein stilles No-op.

Beleg: `const at = this.#stirred++; if (at === this.#stirs.length) this.#stirs.push(new Vector3());` — nachgemessen mit dist/lib: 500 000 stir() nach dispose() halten 52,7 MB, ohne update() ebenso 52,6 MB; ein update() nach 20 000 gesammelten stir() dauert 260 ms.

Empfehlung: In stir() nach der Prüfung der Argumente bei `this.#disposed` zurückkehren und das Verhalten im TSDoc nennen. Für das lebende Wasser die gesammelten Stellen deckeln, etwa auf ein festes Vielfaches von `stirrers`, und dafür einen Spec ergänzen.

**BUG-005 · medium · packages/twopoint5d/src/particles/ParticleEmitter.ts:304** — capacityOf(): erneutes hold(true) eines puffs-Emitters in die Kapazität einrechnen
Weitere Stellen: `packages/twopoint5d/src/particles/capacityOf.ts:9`

hold(true) nach hold(false) setzt #nextPuff auf 0, der nächste step() stößt also sofort wieder einen vollen Puff aus. births() rechnet dagegen damit, dass zwischen zwei Puffs mindestens everyMin Sekunden liegen. Geht die Bedingung innerhalb der Lebensdauer aus und wieder an, passt der neue Puff nicht in den Pool: Partikel fallen weg, und die Konsole rät zu einer größeren capacity. TSDoc und docs/sprites.md (»The capacity«) sagen zu, dass die Vorgabe reicht und Verluste nur bei überlagerten Bursts oder einer zu kleinen capacity vorkommen; das Überlappungsproblem ist dort nur für Bursts beschrieben.

Beleg: Nachgestellt mit `{puffs: {count: 5, every: 2}, life: 1}`: capacityOf = 5; hold(true), step(0.1), hold(false), step(0.1), hold(true), step(0.1) → »a particle found no room in the capacity of 5 and was dropped«, alive bleibt 5 statt 10.

Empfehlung: Beim Wiederanschalten den Rest des laufenden Intervalls weiterführen: die Zeit bis zum nächsten Puff läuft auch ohne Hold ab, und ein neuer Puff kommt frühestens nach everyMin. Damit stimmt die Rechnung von capacityOf() wieder. Einen Spec für das schnelle Aus- und Anschalten ergänzen, dazu TSDoc von hold() und den Guide-Abschnitt.

**BUG-006 · medium · packages/twopoint5d/src/sprites/features/TableFrame.ts:125** — Blickrichtung von tableFrame({views}) unter orthografischer Kamera aus der Kamerarichtung bestimmen
Weitere Stellen: `packages/twopoint5d/src/sprites/features/TableFrame.ts:49`, `packages/twopoint5d/src/sprites/impostor/impostorNodes.ts:126`

viewOf() bildet den Winkel aus cameraPositionLocal() − instancePosition, auch unter einer orthografischen Kamera. Dort sieht man alle Sprites aus derselben Richtung; seitlich versetzte Sprites wählen trotzdem eine andere Ansicht. Beispiel: Kamera bei (0,10,10), Sprite bei x = 8 ergibt −38,7° statt 0° und damit bei 8 Ansichten das Nachbarbild. ImpostorView unterscheidet den Fall über cameraEyeLocal() und nimmt die Richtung. Die Doku beschreibt die Ausrichtung zur Kameraposition nur für Billboards, für die Bildwahl der Tabelle nicht.

Beleg: `const view = viewOf(views, attribute<'vec3'>('instancePosition'), attribute<'float'>('yaw'), cameraPositionLocal());`

Empfehlung: viewOf() wie den Impostor mit cameraEyeLocal() speisen: toCamera = eye.xyz − instancePosition · eye.w; dazu ein Browser-Test mit orthografischer Kamera und versetztem Sprite.

**PERF-002 · medium · packages/twopoint5d/src/ground-shadows/GroundShadowMap.ts:499** — GroundShadowMap: bei einem bewegten Mesh nur die betroffenen Karten neu zeichnen
Weitere Stellen: `packages/twopoint5d/src/ground-shadows/GroundShadowMap.ts:492`

Ändert sich die Matrix eines einzigen Mesh, ruft `#decide()` für alle drei Karten `#redrawAll()`, auch für die, die sein Schatten nicht erreicht. Eine gehende Figur kostete laut `docs/fahrplan.md` in der Demo `tall-grass` über tausend Draw Calls je Bild; die Demo umgeht die Karte seither. Bereits als [Issue #80](https://github.com/spearwolf/twopoint5d/issues/80) festgehalten.

Beleg: `if (this.#matrix.equals(proxy.matrix)) continue; … this.#redrawAll();`

Empfehlung: Den alten und den neuen Schattenumriss des Mesh gegen den Ausschnitt jeder Karte prüfen und nur die berührten als `dirty` markieren.
