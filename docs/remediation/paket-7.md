# Paket 7 — Stage, Projektionen und CameraRig

Gehört zu `./remediation-plan.md`. Dort stehen Marke, Hash und der Stand des
Laufs, hier die Einzelheiten dieses Pakets. Bei Widerspruch gilt der Plan.

- Findings: BUG-013 (low), BUG-014 (low), CONS-003 (low), TYPE-001 (low), PERF-002 (low), BUG-021 (low), BUG-009 (low), BUG-010 (low), dazu die offene Frage des Audits (fremde Projektion im `CameraRig`, entschieden in »Entscheidungen« des Plans) · dazu Nebenbefund gleicher Ursache wie PERF-002, in Zug 0 aufgenommen: `packages/twopoint5d/src/stage/ProjectionPlane.ts:131–136` — `getPoint()` legt auch mit `target` zwei Vektoren an (`getRight()` ohne Ziel, `up.clone()`) (low, vorbestehend: `git show 5ae68bb9:…/ProjectionPlane.ts` zeigt dieselben Zeilen)
- Ziel: `StageRenderer` meldet Clear-Änderungen und gibt geliehene Clear-Farben sicher zurück, `Canvas2DStage` setzt `needsUpdate` erst nach erfolgreichem Upload, Render-Targets lesen die Pixel Ratio wie die Stages, Projektionen werfen vor der ersten Fläche und allokieren nicht beim Drehen, und der `CameraRig` übersteht Null-Skalierung, einen werfenden `join` und fremde Projektionen, ohne sie umzustellen.
- Modell: stärkste Stufe — der `CameraRig`-Teil läuft über Modulgrenzen (Rig, Projektionen, Flight) und auf einem allokationsgeprüften Hot Path, TYPE-001 bricht öffentliches Verhalten
- Effort: medium — Signaturen, Werte und Schritte stehen unten; `high` verleitet zu Verbesserungen außerhalb des Plans
- Dateien (alle unter `packages/twopoint5d/`, außer wo anders genannt):
  - `src/stage/StageRenderer.ts`, `src/stage/StageRendererDraw.ts`, `src/stage/StageRendererTargets.ts`, `src/stage/StageRendererWholePicture.ts`, `src/stage/IStageRendererHost.ts`, `src/stage/DirectorVerify.ts`
  - `src/stage/Canvas2DStage.ts`
  - `src/stage/ProjectionPlane.ts`, `src/stage/planeProjection.ts`, `src/stage/OrthographicProjection.ts`, `src/stage/ParallaxProjection.ts`, `src/stage/IProjection.ts`
  - `src/stage/CameraRig.ts`, `src/stage/CameraFlight.ts`
  - Specs: `src/stage/StageRenderer.spec.ts`, `src/stage/StageRendererTargets.spec.ts`, `src/stage/StageDirector.onDemand.spec.ts`, `src/stage/StageDirector.verify.spec.ts`, `src/stage/Canvas2DStage.spec.ts`, `src/stage/OrthographicProjection.spec.ts`, `src/stage/ParallaxProjection.spec.ts`, `src/stage/ProjectionPlane.spec.ts`, `src/stage/CameraRig.spec.ts`, `src/stage/CameraRig.across.spec.ts`, neu `src/stage/hot-path-allocations.projections.spec.ts`; dazu jeder Spec, der eine Projektion vor ihrer ersten Fläche nach einer Kamera fragt (der Testlauf zeigt sie)
  - Doku: `docs/stages.md`, `docs/proposals/camera-rig.md`, `CHANGELOG.md`
  - außerhalb des Pakets: `apps/lookbook/src/demos/platformer/Platformer.ts:113–121` (ein Guard, Schritt 6)
- Abgleich (Zug 0, 2026-12-10): Quellen unter `src/stage/` seit `5ae68bb9` nur in `DirectorShapeCache.ts`, `DirectorVerify.ts`, `StageDirector.ts` (Paket 3) geändert. Alle acht Findings unverändert an den Fundstellen des Audits, BUG-021 in `DirectorVerify.ts` nur verschoben (`:180` → `#clear()` `:184–190`, Inhalt gleich). Die Folgerung der Entscheidung trifft: `CameraRig.ts:1321` (`#placeKey`) und `:1468` (`#placeTarget`) rufen `updateViewRect()` auf dem übergebenen Objekt.
- Vorgehen: siehe unten, Schritte 1–10. Jede Korrektur zuerst als Regressionstest, rot sehen, dann beheben; der rote Lauf gehört in den Report.
- Verify: `pnpm run ci` (aus dem Repo-Root; schließt `test:allocations` und die Browser-Tests ein)
- Commit: `fix(stage)!: draw on demand after a write to a clear field of a stage renderer, give the renderer its clear color back when a clear throws, size render targets by the stage renderer's pixel ratio, upload a canvas again after an upload that failed, refuse the camera of a planar projection before its first view, place planar cameras without allocating, let a camera rig place the projection of another stage on a copy of its own, and keep a flight whole on anchors without scale and on a start that throws`
- Verlauf:
  - 2026-12-10 Zug 0: Detailplan steht · BUG-013, BUG-014, CONS-003, TYPE-001, PERF-002, BUG-009, BUG-010 unverändert · BUG-021 in `DirectorVerify.ts` nach `:184–190` verschoben · offene Frage: Fundstellen `CameraRig.ts:1321`, `:1468` unverändert, dazu `#followTarget()` `:1438–1445` als dritte Stelle derselben Ursache · Nebenbefund `ProjectionPlane.ts:131–136` (gleiche Ursache wie PERF-002) ins Paket genommen · keine offenen Folgen im Plan · aus »Offene Befunde« nichts mit derselben Ursache; `CameraFlight.ts:170–172` (lokales `isObject3D`) liegt in einer Datei dieses Pakets, gehört aber zu CONS-008 (Paket 10) und bleibt liegen · Restplan unverändert
  - 2026-12-10 Zug 1: Implementierer beauftragt (opus, effort medium), Brief `paket-7.impl-0.brief.txt`, Report nach `paket-7.impl-0.json`
  - 2026-12-10 Zug 2: Report FERTIG_MIT_VORBEHALT · 14 Quellen, 9 Specs, neu `hot-path-allocations.projections.spec.ts`, Doku 3, dazu `apps/lookbook/src/demos/platformer/Platformer.ts`, `packages/twopoint5d-testing/test/stage-renderer.test.js` · Arbeitsbaum schmutzig · Verify `pnpm run ci` exit=0 (`paket-7.verify.log`)
  - 2026-12-10 Zug 3: Reviewer beauftragt (opus, effort medium), Diff `paket-7.diff`, Report nach `paket-7.review-0.json`
  - 2026-12-10 Zug 3: Reviewer (`paket-7.review-0.json`): alle Findings behoben, 0 kritisch, 0 wichtig, 4 klein · Diff `paket-7.diff` · Reviewer lief `test:allocations` zusätzlich ohne NX-Cache: grün
  - 2026-12-10 Zug 4: keine Runde (nur kleine Befunde)
  - 2026-12-10 Zug 5: Commit 0d3d5a97, Verify `paket-7.verify.log` exit=0 (keine Änderung nach dem Lauf) · Folge `Canvas2DStage.ts:291` in den Plan · 2 Nebenbefunde in »Offene Befunde«

## Entscheidungen dieses Zug 0

- **Fremde Projektion im `CameraRig`** (offene Frage des Audits, als Defekt entschieden): Der Rig platziert eine Projektion der Library, die nicht die seiner Stage ist, auf einer **Kopie eigener Art**, gecacht je Rig und Original. Die Kopie teilt `viewSpecs` und `projectionPlane` (bzw. `source`) mit dem Original — sie werden vor jeder Platzierung übernommen —, aber nicht dessen Ansicht und nicht das Gedächtnis von `CameraProjection#needsPlacement()`. Kopiert werden genau die drei Klassen der Library, erkannt am Prototyp (`Object.getPrototypeOf(p) === OrthographicProjection.prototype` usw.), nicht per `instanceof`: eine Unterklasse kann Overrides tragen, die eine Kopie der Basisklasse verlöre. Eine Projektion einer eigenen Klasse (oder Unterklasse) platziert der Rig weiter selbst; `IProjection` bietet keinen Weg, eine Ansicht zu berechnen, ohne den Zustand zu setzen, und ein neues `clone()` im öffentlichen Interface für einen Fall, den das Repo nicht hat (keine eigene `IProjection`-Klasse außer den dreien), wäre Fläche auf Vorrat. Die Doku sagt das in einem Satz (Schritt 10). Die Ankunft von `moveTo()`/`jump()` weist wie dokumentiert das **Original** `stage.projection` zu (der Guide prüft `stage.projection` auf Identität) — ab dort ist es Projektion beider Stages, und dafür gelten die Regeln von `Stage2D` (für `CameraProjection` die Pitfall-Zeile »One `CameraProjection` on two stages«).
- **TYPE-001**: Werfen in `createCamera()`/`updateCamera()` der beiden planaren Projektionen (Entscheidung im Plan). Die Felder werden ehrlich: Startwert `Number.NaN` statt `!:` — dieselbe Form wie `CameraProjection.ts:121–123`. `getScaleFactor()`, `getParallaxFactor()` und der Getter `distanceToProjectionPlane` werfen nicht; sie antworten vor der ersten Ansicht `NaN`, wie dokumentiert (`docs/stages.md:317`, `:324`). `CameraProjection` bleibt unberührt: ohne Ansicht baut sie aus dem Seitenverhältnis ihrer Quelle eine gültige Kamera (`CameraProjection.ts:249–253`), keine NaN-Kamera.
- **CONS-003**: Durchreichen statt Doku-Satz — der Plan-Ziel-Satz sagt »Render-Targets lesen die Pixel Ratio wie die Stages«, und `StageDirector` dimensioniert seine eigenen Targets schon mit `this.width * this.pixelRatio` (`StageDirector.ts:1082`, `:1339`). Das Ratio geht als Parameter in jede Target-Methode, nicht nur in `resize()`: bei einer abgelehnten Größe nimmt `StageRenderer#resize()` sein Ratio zurück (`StageRenderer.ts:532–534`), die Targets hätten sonst das neue behalten.
- **PERF-002**: umgesetzt, obwohl die Empfehlung »erst anfassen, wenn ein needsPlacement-Nutzer auftaucht« sagt — der Lauf zielt auf null offene Findings (Entscheidung im Plan). Ein Allokationstest hält es fest.
- **BUG-009**: Unbrauchbar ist eine Lage der Anker, wenn die Determinante von `M` keine endliche Zahl über 0 ist (Skalierung 0, entartet, gespiegelt, NaN). Dann behält der Flug `M` des letzten brauchbaren Frames und warnt einmal je Flug. Damit es immer einen letzten brauchbaren Frame gibt, liest der Konstruktor von `Flight` die Anker einmal — `readAnchors()` in `startFlight()` hat sie unmittelbar davor geprüft. Ungleichmäßige Skalierung im Flug zählt weiter über das Mittel (Kommentar `CameraFlight.ts:408–409`).
- **BUG-010**: Reihenfolge `to` vor `from` bleibt (Kommentar `CameraFlight.ts:158–159` begründet sie); `from.join()` kommt in `try/catch`, im Fehlerfall `flight.drop(from)` — das führt `to` zurück und beendet den Flug samt Promise.

## Vorgehen

Pfade relativ zu `packages/twopoint5d/`, wo nicht anders genannt.

### Schritt 1 — Clear-Felder melden an `pictureChanged()` (BUG-013)

1. In `src/stage/StageRenderer.ts` die fünf Plain-Felder `clear` (`:178`), `clearAlpha` (`:210`), `clearColorBuffer` (`:219`), `clearDepthBuffer` (`:226`), `clearStencilBuffer` (`:233`) durch Accessor-Paare mit privaten Feldern ersetzen: `#clear = false`, `#clearAlpha = 1`, `#clearColorBuffer = true`, `#clearDepthBuffer = true`, `#clearStencilBuffer = true`. Typen wie bisher (`boolean`, `number`). Der Setter schreibt und ruft `this.pictureChanged()` nur bei echter Änderung (`if (this.#x === value) return;`). Die TSDoc der Felder wandert unverändert an den Getter, ergänzt um einen Satz: eine Änderung zeichnet unter einem `StageDirector` mit `drawing: 'on-demand'` den nächsten Frame.
2. Die privaten Felder werden per Initialisierer gesetzt, **nicht** über den Setter: `StageDirector` überschreibt `pictureChanged()` (`StageDirector.ts:1147`) und darf während des Basiskonstruktors nicht gerufen werden.
3. `set clearColor` (`:193–204`) schreibt `this.#clear = true` statt `this.clear = true`, damit es bei einem `pictureChanged()` je Schreibung bleibt; die Bedingung `previous !== color || !wasClearing` bleibt. `setClearColor()` (`:241–247`) schreibt `this.#clearAlpha = alpha; this.#clear = true;` und ruft wie bisher einmal `pictureChanged()`.
4. Lesende Stellen (`StageRendererDraw.ts`, `StageRendererComposition.ts`, `StageRendererWholePicture.ts` u. a.) bleiben, wie sie sind — sie lesen über die Getter.
5. Regressionstest in `src/stage/StageDirector.onDemand.spec.ts`: `a write to clear, clearAlpha, clearColorBuffer, clearDepthBuffer or clearStencilBuffer draws the next frame, of the director and of a StageRenderer among its layers; a write of the value it has draws none` (als `it.each` über die fünf Felder zulässig). Vor dem Fix rot für alle fünf.

### Schritt 2 — geliehene Clear-Farbe per `try/finally` zurückgeben (BUG-021)

1. `src/stage/StageRendererDraw.ts` `clearToTransparentBlack()` (`:219–225`): `renderer.clear(true, true, false)` in `try { … } finally { renderer.setClearColor(this.#oldClearColor, oldClearAlpha); }`.
2. `applyClear()` (`:227–243`): `renderer.clear(…)` in `try`, die Rückgabe (`setClearColor(this.#oldClearColor, oldClearAlpha)` bzw. `setClearAlpha(oldClearAlpha)` nach `colorWasOverridden`) in `finally`.
3. `src/stage/DirectorVerify.ts` `#clear()` (`:184–190`): dasselbe, `finally { renderer.setClearColor(this.#clearColor, clearAlpha); }`. Vorbild: `DirectorShapeCache.ts:486–491`.
4. Regressionstests (Renderer-Double, dessen `clear()` wirft; danach `getClearColor()`/`getClearAlpha()` wie vor dem Aufruf, der Fehler kommt durch):
   - `src/stage/StageRenderer.spec.ts`: `a clear that throws gives the renderer its clear color and alpha back, and its error comes out` — einmal über den eigenen Clear (`clear = true`, mit und ohne `clearColor`), einmal über das Löschen auf transparentes Schwarz (Ganzbild-Modus oder Pass-Target eines verschachtelten Renderers, je nachdem, welcher Weg im Spec erreichbar ist).
   - `src/stage/StageDirector.verify.spec.ts`: `a clear of the verify mode that throws gives the renderer its clear color and alpha back` (der Fehler geht dort wie bisher an `#fail()`).

### Schritt 3 — Render-Targets nehmen das Pixel Ratio des `StageRenderer` (CONS-003)

1. `src/stage/StageRendererTargets.ts` — neue Signaturen:
   - `resize(width: number, height: number, pixelRatio: number): void`
   - `acquireInternalTarget(renderer: WebGPURenderer, width: number, height: number, pixelRatio: number): RenderTarget`
   - `passTarget(renderer: WebGPURenderer, width: number, height: number, pixelRatio: number): RenderTarget`

   Jede setzt `this.#pixelRatio = pixelRatio` als Erstes. `renderer.getPixelRatio?.()` wird nirgends mehr gelesen (`:112`, `:225` entfallen). Der `scale`-Setter (`:87–91`) nutzt weiter das gespeicherte `#pixelRatio`. Doku des Felds `#pixelRatio` (`:48–53`) neu: das Ratio, das der letzte dieser drei Aufrufe mitbrachte — das des `StageRenderer`, das auch seine Stages tragen; eine Änderung von `scale` dimensioniert das Pass-Target daraus neu.
2. Aufrufer: `src/stage/StageRenderer.ts:506` → `this.#targets.resize(width, height, ratio)`; `:987` → `this.#targets.passTarget(renderer, this.width, this.height, this.pixelRatio)`; `src/stage/StageRendererWholePicture.ts:44` → `this.#targets.acquireInternalTarget(renderer, this.#owner.width, this.#owner.height, this.#owner.pixelRatio)`.
3. TSDoc: `StageRenderer#pixelRatio` (`:163–169`) bekommt den Satz, dass auch die Render-Targets des Renderers — das interne Target des Ganzbild-Modus und das Pass-Target, in das ein komponierender Parent ihn zeichnet — danach dimensioniert werden, nicht nach `renderer.getPixelRatio()`. `IStageRendererHost` (`src/stage/IStageRendererHost.ts:7–25`) bekommt einen Absatz: das `pixelRatio`, das der Host mit seinem Resize übergibt, dimensioniert Stages und Render-Targets des Renderers gleichermaßen; ein `Display` übergibt das Ratio, das er seinem `WebGPURenderer` gibt.
4. `src/stage/StageRendererTargets.spec.ts` auf die neuen Signaturen umstellen.
5. Regressionstest in `src/stage/StageRenderer.spec.ts`: `sizes its render targets by the pixel ratio of its resize(), not by the one of the renderer` — Renderer-Double mit `getPixelRatio()` = 1, `resize(400, 300, 2)`, Pass-Target (über `asPassNode()`) und internes Target (Ganzbild-Modus) sind 800 × 600. Vor dem Fix rot (400 × 300).

### Schritt 4 — `Canvas2DStage` setzt `needsUpdate` erst nach dem Upload (BUG-014)

1. `src/stage/Canvas2DStage.ts` `#updateTexture()` (`:233–265`): `this.needsUpdate = false` (`:241`) entfällt dort. Stattdessen:
   - Gleichgröße-Pfad (`:246–249`): nach `this.#texture.needsUpdate = true;` dann `this.needsUpdate = false;`, dann `return`.
   - Neuer-Textur-Pfad: nach `this.#material.needsUpdate = true;` (`:260`) und vor `previous?.dispose();` (`:264`) `this.needsUpdate = false;` — wirft `create()` (`:255`), bleibt das Flag stehen; wirft `previous.dispose()`, ist die neue Textur schon eingesetzt und das Flag zu Recht zurück.
2. Kommentar an der neuen Stelle: warum erst hier (ein Upload, der wirft, wird im nächsten `render()` wiederholt).
3. Regressionstest in `src/stage/Canvas2DStage.spec.ts`: `a texture that cannot be built leaves needsUpdate set, and the next render() uploads the canvas` — `vi.spyOn(TextureFactory.prototype, 'create').mockImplementationOnce(() => { throw … })`, erster `render()` wirft, `needsUpdate` ist `true`, zweiter `render()` setzt die Textur des Canvas ein. Vor dem Fix rot.

### Schritt 5 — `ProjectionPlane` und planare Projektionen allokieren nicht (PERF-002, Nebenbefund `getPoint()`)

1. `src/stage/ProjectionPlane.ts`: modul-lokale Scratch-Objekte (Vorbild `src/stage/cullingSphere.ts`), z. B. `const eye = new Vector3(); const center = new Vector3(); const right = new Vector3(); const up = new Vector3(); const lookAtMatrix = new Matrix4(); const facing = new Quaternion();` — Namen frei, je ein Kommentar, wofür.
2. `applyRotation(obj3d)` (`:86–92`): `obj3d.applyQuaternion(facing.setFromRotationMatrix(lookAtMatrix.lookAt(this.getPointByDistance(1, eye), this.getPointByDistance(0, center), this.up)))`. Verhalten gleich.
3. `getPointByDistance(distanceToPlane, target?)` (`:99–101`): `return this.getOrigin(target).addScaledVector(this.plane.normal, distanceToPlane);` — ohne `clone()`. `getOrigin()` bleibt der Weg zum Ursprung: `FacePlane` in `src/stage/framing.ts:60` überschreibt ihn.
4. `getPoint(x, y, target?)` (`:131–136`): `target.add(this.getRight(right).setLength(x)); target.add(up.copy(this.up).setLength(y));` — `setLength` bleibt (Semantik bei nicht normiertem `up`). Ohne `target` legt die Methode weiter genau den Ergebnisvektor an (dokumentiert).
5. TSDoc von `applyRotation()` ergänzt: allokiert nichts; von `getPointByDistance()`/`getPoint()`: mit `target` allokiert nichts.
6. `src/stage/OrthographicProjection.ts:192` und `src/stage/ParallaxProjection.ts:204`: `projectionPlane.getPointByDistance(this.#distanceToProjectionPlane, camera.position);` statt `camera.position.copy(projectionPlane.getPointByDistance(…))`.
7. Regressionstest neu `src/stage/hot-path-allocations.projections.spec.ts` (Glob `src/**/hot-path-allocations*.spec.ts` in `vite.config.ts:8` nimmt ihn auf), Muster von `hot-path-allocations.camera-rig.spec.ts:24–27`, `:245–268` (`measureSettledBytes` aus `src/testing/measureSettledBytes.js`, `CALLS = 1000`, `BYTES_PER_CALL_LIMIT = 1`): `updateCamera() of an OrthographicProjection allocates nothing`, `updateCamera() of a ParallaxProjection allocates nothing` (je mit und ohne `pixelSnap`, Kamera einmal vor der Messung mit `updateCamera()` platziert, damit `setViewOffset()` sein `view`-Objekt schon hat), dazu `getPoint() and getPointByDistance() with a target allocate nothing`. Vor dem Fix rot. Läuft unter `pnpm test:allocations` (Teil von `pnpm run ci`).

### Schritt 6 — planare Projektionen werfen vor der ersten Fläche (TYPE-001)

1. `src/stage/planeProjection.ts`:
   - `#near!: number; #far!: number;` (`:87–90`) → `#near = Number.NaN; #far = Number.NaN;`, Kommentar: `NaN` bis zum ersten `fit()` mit Fläche; keine Kamera liest sie vorher, weil `requireView()` das verhindert.
   - neu `get hasView(): boolean` — `this.#viewRect.width > 0`, TSDoc: ob ein `fit()` schon eine Ansicht mit Fläche gab.
   - neu, neben `requireProjectionPlane()`: `export function requireView(subject: PlaneProjectionSubject, method: 'createCamera()' | 'updateCamera()', view: PlaneProjectionView): void` (`@internal`), wirft `Error` mit `` `${subject}#${method} has no view to build the camera from: call ${subject}#updateViewRect() with a width and a height above 0, and specs that give a view with an area, first` ``.
2. `src/stage/OrthographicProjection.ts`: `#left`, `#right`, `#top`, `#bottom`, `#distanceToProjectionPlane` (`:71–76`) mit Startwert `Number.NaN` statt `!:`; Kommentar `:69–70` neu: `NaN` bis zum ersten `updateViewRect()` mit Fläche, `createCamera()` und `updateCamera()` bauen vorher keine Kamera. `createCamera()`: erst `requireProjectionPlane(…)`, dann `requireView('OrthographicProjection', 'createCamera()', this.#view)`. `updateCamera()`: Kamera-Art, Ebene, dann `requireView(…, 'updateCamera()', …)` — die Reihenfolge der bestehenden Prüfungen bleibt, damit bestehende Tests ihre Meldung behalten. TSDoc beider Methoden: `@throws {Error} before the first updateViewRect() that gives a view with an area.`; TSDoc von `updateViewRect()` (`:108–120`): der Satz »Until the first call that gives a view with an area, `getViewRect()` reports …« wird um »and `createCamera()` and `updateCamera()` throw« ergänzt.
3. `src/stage/ParallaxProjection.ts`: `#halfHeight`, `#distanceToProjectionPlane`, `#aspect`, `#fovy` (`:76–83`) ebenso mit `Number.NaN`; Getter `distanceToProjectionPlane` (`:160–162`) → `return this.#distanceToProjectionPlane;` (ohne `?? NaN`). `createCamera()`/`updateCamera()` wie in 2. `getScaleFactor()`/`getParallaxFactor()` unverändert (antworten `NaN`).
4. `src/stage/IProjection.ts` `createCamera()` (`:65–74`) und `updateCamera()` (`:76–86`): je ein `@throws {Error}` dazu — wo die Projektion noch keine Ansicht hat; `OrthographicProjection` und `ParallaxProjection` vor dem ersten `updateViewRect()`, das eine Ansicht mit Fläche gab.
5. Aufrufer mitziehen: `apps/lookbook/src/demos/platformer/Platformer.ts:113–121` ruft `updateCamera()` direkt nach `updateViewRect()`; bei einer Breite oder Höhe 0 würde das jetzt werfen. Vor `updateCamera()` zurückkehren, solange `this.#projection.getViewRect().width === 0` (Kommentar: die Kamera bleibt bis zum ersten Resize mit Fläche, wie sie ist). Specs, die vor der ersten Fläche eine Kamera holen, auf ein vorheriges `updateViewRect(…)` mit Fläche umstellen — Assertions nicht abschwächen.
6. Regressionstests in `src/stage/OrthographicProjection.spec.ts` und `src/stage/ParallaxProjection.spec.ts`: `refuses createCamera() and updateCamera() before the first view, naming the class, the method and updateViewRect()` (frisch gebaut; und nach `updateViewRect(0, 600)`), `builds a camera once a view with an area came`. Vor dem Fix rot (NaN-Kamera, kein Wurf).
7. Der `CameraRig` braucht keine eigene Änderung dafür: er platziert ein Ziel nur mit Ansicht seiner Stage (`#hasRest`), und Schritt 7 gibt ihm für fremde Projektionen frische Kopien, die vor `createCamera()` ein `updateViewRect()` mit der Containergröße bekommen. Specs mit Projektionen, deren Specs keine Fläche ergeben, werfen jetzt aus der platzierenden Methode — `moveTo()` dokumentiert das schon (»what the projection of the target throws as the rig places its rest«).

### Schritt 7 — der `CameraRig` platziert fremde Projektionen auf einer eigenen Kopie (offene Frage)

1. `src/stage/CameraRig.ts`, neues Feld neben `#probedKinds` (`:266`): `readonly #placements = new WeakMap<IProjection, IProjection>();` mit Kommentar: die Projektionen der Library, die ein Key oder ein Ziel dieses Rigs nennt, je auf einer Kopie platziert; der Rig passt die Kopie an den Container seiner Stage an und lässt die Ansicht des Originals — etwa als Projektion einer anderen Stage — und das Gedächtnis einer `CameraProjection`, was sie zuletzt platziert hat, wie sie sind.
2. Neue private Methode `#placementOf(projection: IProjection): IProjection`:
   - `projection === this.#stage.projection` → `projection` selbst (die Stage passt sie ohnehin an denselben Container an).
   - Prototyp `OrthographicProjection.prototype` → Kopie aus dem Cache, beim ersten Mal `new OrthographicProjection(own.projectionPlane, own.viewSpecs)`; vor jeder Rückgabe `copy.projectionPlane = own.projectionPlane; copy.viewSpecs = own.viewSpecs;`.
   - Prototyp `ParallaxProjection.prototype` → ebenso mit `ParallaxProjection`.
   - Prototyp `CameraProjection.prototype` → Kopie `new CameraProjection(own.source, own.viewSpecs)`; vor jeder Rückgabe `copy.source = own.source; copy.viewSpecs = own.viewSpecs;`.
   - sonst (eigene Klasse, Unterklasse) → `projection` selbst.
   - Allokiert nach dem ersten Aufruf je Projektion nichts (`WeakMap#get`, Feldzuweisungen): sie läuft je Frame über `#followTarget()` und `#placeKey()` bei Projektionen mit `needsPlacement`.
3. Einsetzen an den drei Stellen, die heute in den Zustand des Originals schreiben — jeweils `const placing = this.#placementOf(projection)` und `placing` für `updateViewRect()` **und** `#placeRest()`:
   - `#placeKey()` (`:1313–1331`): `updateViewRect` `:1321`, `#placeRest(projection, rest)` `:1329`. Die Abfrage `projection === stage.projection` (`:1315`) und `projection.needsPlacement === undefined` (`:1326`) bleiben auf dem Original (gleiches Ergebnis).
   - `#followTarget()` (`:1438–1445`): `#placeRest(target, rest)` `:1443` — `updateCamera()` einer fremden `CameraProjection` stellt deren Platzierungsgedächtnis um; dritte Stelle derselben Ursache.
   - `#placeTarget()` (`:1463–1474`): `updateViewRect` `:1468`, `#placeRest` `:1469`.
   Identitätsvergleiche, `#state.projection`, die Zuweisung `stage.projection` bei Ankunft und `#kindOfProjection()` für die Lens-Change-Prüfung in `moveTo()` arbeiten weiter mit dem Original.
4. Regressionstests in `src/stage/CameraRig.spec.ts` (je vor dem Fix rot), neue `describe('a projection of another stage as a key or a target')`:
   - `a track key on the projection of another stage leaves its view and the camera of that stage as they were` — Stage A 800 × 600 mit Rig, Stage B 400 × 400 mit `OrthographicProjection` P; `rig.track([{at: 0, shot: P}, {at: 1, shot: {}}])`, `rig.lerp(0)`, `rig.step(…)`; danach `P.getViewRect()` gleich dem Wert vor dem Track, die Kamera von B unverändert, die Kamera des Rigs zeigt die Ruhelage von P für 800 × 600.
   - `a move to the projection of another stage leaves its view as it was until it arrives` — dasselbe mit `ParallaxProjection` und `rig.moveTo(P, 1)`, Schritte vor der Ankunft.
   - `a CameraProjection of another stage as a key: both the stage and the rig follow its moving source` — B mit `CameraProjection` C auf Quelle S, C als Key des Rigs; S bewegt sich je Frame; B platziert seine Kamera in jedem Frame neu (`needsPlacement()` von C antwortet für B `true`), und der Rig zeigt die neue Lage.
   - `a projection of a class of its own is placed as it is` — Objekt-Projektion (Literal oder eigene Klasse), `updateViewRect` als Spy, wird mit der Containergröße von A gerufen (dokumentiertes Verhalten).
5. Allokation: `hot-path-allocations.camera-rig.spec.ts` (Fälle `a move to a CameraProjection of a moving camera`, `:287–306`) muss grün bleiben — dort läuft jetzt der Kopie-Pfad.

### Schritt 8 — ein Flug, dessen `from.join()` wirft, wird zurückgenommen (BUG-010)

1. `src/stage/CameraFlight.ts` `startFlight()` (`:160–162`):
   ```ts
   to.join(flight, 'to', target);
   try {
     from.join(flight, 'from', undefined);
   } catch (error) {
     // the rig of `to` stands in the flight already: it goes back to its state, and the flight is over
     const errors: unknown[] = [error];
     try {
       flight.drop(from);
     } catch (dropError) {
       errors.push(dropError);
     }
     throwCollected(errors, 'CameraRig.across(): the rig of from threw as it joined the flight, and the rig of to as it went back');
   }
   flight.check();
   ```
   `throwCollected` aus `src/utils/throwCollected.ts` (wirft einen Fehler unverändert, mehrere als `AggregateError`). Der Kommentar `:158–159` bekommt einen Halbsatz: was `from` beim Beitreten wirft, nimmt `to` wieder heraus.
2. TSDoc von `CameraRig.across()` (Abschnitt `@throws`): was der Rig von `from` beim Anhalten seiner laufenden Bewegung wirft, lehnt den Flug ab; beide Rigs stehen danach wie vorher.
3. Regressionstest in `src/stage/CameraRig.across.spec.ts`, `describe('the state of the rigs')`: `a rig of from whose running move throws as it stops refuses the flight: the rig of to goes back, and neither is in a flight` — Rig `from` in `moveTo()` zu einer Projektion eigener Klasse mit `needsPlacement`, deren `updateCamera()` ab einem Schalter wirft; Schalter an, `CameraRig.across(transition, {to: …})` wirft genau diesen Fehler; `to` nimmt danach `jump()` an, sein Zustand ist der vor dem Aufruf, `flight.finished` ist erledigt bzw. es gibt kein Flight-Objekt; ein zweiter `across()` nach dem Abschalten gelingt. Vor dem Fix rot (`to` verweigert `jump()` bis zum Ende der Transition).

### Schritt 9 — Anker ohne Skalierung oder gespiegelt halten den letzten Frame (BUG-009)

1. `src/stage/CameraFlight.ts`, Klasse `Flight`: neues Feld `readonly #anchorMatrix = new Matrix4();` (Scratch für die Messung) und `#anchorsWarned = false;` (eigenes Flag, nicht `#warned` der gefrorenen Layer, `:245`).
2. `#readAnchors()` (`:399–415`): `M` erst in `#anchorMatrix` rechnen (`copy(a.matrixWorld).invert().premultiply(b.matrixWorld)`), dann `const det = read.determinant();`. Ist `!(det > 0) || !Number.isFinite(det)`: einmal je Flug warnen und `return` — `#matrix`, `#inverse`, `#rotation`, `#inverseRotation`, `#scales` bleiben die des letzten Frames. Sonst `this.#matrix.copy(read)` und weiter wie bisher (`decompose`, Mittel der Beträge, `1 / s`, Inverse). Kommentar: warum die Determinante (Skalierung 0, entartet und gespiegelt in einer Prüfung; three's `invert()` gibt für eine singuläre Matrix die Nullmatrix).
3. Warnung (`console.warn` mit `biome-ignore lint/suspicious/noConsole` wie `:299`): `` `CameraRig.across(): the anchors have no scale between them, or are mirrored against each other: the flight carries its shot as the anchors stood last with one` ``.
4. Konstruktor (`:247–268`): am Ende `this.#readAnchors();` mit Kommentar — `startFlight()` hat die Anker eben geprüft, so gibt es immer einen letzten brauchbaren Frame.
5. TSDoc von `CameraFlightOptions.anchors` bzw. `CameraRig.across()` (wo die Anker beschrieben sind) um den Satz ergänzen: eine Lage ohne Skalierung oder gespiegelt hält der Flug auf der letzten brauchbaren und warnt einmal.
6. Regressionstests in `src/stage/CameraRig.across.spec.ts`, `describe('anchors')`: `an anchor scaled to 0 during the flight keeps the shot of the last frame, finite, and warns once` und `an anchor mirrored during the flight keeps the shot of the last frame, and warns once` (Position, `near`, `far` beider Rig-Kameras endlich und gleich dem Frame davor; `console.warn` per `vi.spyOn` genau einmal). Vor dem Fix rot (NaN bzw. gespiegelt übernommen, keine Warnung). Der Allokationsfall `hot-path-allocations.camera-rig.spec.ts:467–508` bleibt grün.

### Schritt 10 — Doku und CHANGELOG

1. `docs/stages.md`:
   - `:161–162`: nach »… throw an error that says which field to set.« der Satz: vor dem ersten `updateViewRect()`, das eine Ansicht mit Fläche gibt, werfen beide ebenfalls; ein `Stage2D` ruft sie erst danach.
   - Tabelle »drawing on demand« `:2299–2300`: in der Director-Zeile und in der `StageRenderer`-Zeile `clear`, `clearAlpha`, `clearColorBuffer`, `clearDepthBuffer`, `clearStencilBuffer` nennen.
   - »Switching projections« (`:612–616`): ein Satz — eine Projektion, die zugleich die einer anderen Stage ist, behält deren Ansicht: der Rig platziert die Projektionen der Library auf einer Kopie für den Container seiner Stage; bei Ankunft weist er die Projektion selbst zu. Eine Projektion einer eigenen Klasse passt er selbst an seinen Container an — eine, die keine andere Stage benutzt.
   - Track-Abschnitt, Punkt »A key is any target …« (`:860–862`): derselbe Satz für Keys, knapp.
   - Abschnitt zu den Clear-Feldern (`:1355–1366`) nur, falls dort steht, welche Schreibungen neu zeichnen — sonst nicht anfassen.
2. `docs/proposals/camera-rig.md` (Status *implemented*, muss dem Code folgen): §4.2 Punkt »**A projection:**« (`:687–697`) — der Rig lässt eine Kopie eigener Art die Ansicht berechnen (für die drei Klassen der Library), eine eigene Klasse sich selbst; der Absatz `:666–668` (»The base placement of the planar projections allocates (`ProjectionPlane#applyRotation()`) …«) → sie allokiert nicht mehr.
3. TSDoc `CameraRig#track()`, `#moveTo()` und `CameraRig.across()` (Option `to`): der Satz aus 1. zur Kopie und zur eigenen Klasse.
4. `CHANGELOG.md` unter `## [Unreleased]`, nach dem Skill `updating-changelog`, ohne Finding-IDs und ohne Rückblick auf den Vorzustand:
   - `### Changed`: `OrthographicProjection` und `ParallaxProjection` werfen in `createCamera()` und `updateCamera()` ein `Error`, solange kein `updateViewRect()` eine Ansicht mit Fläche gab (**BREAKING**), siehe Migration Guide · die Render-Targets eines `StageRenderer` — das interne Target des Ganzbild-Modus und das Pass-Target unter einem komponierenden Parent — haben die Größe in Gerätepixeln nach `StageRenderer#pixelRatio`, dem Ratio seines `resize()`, wie seine Stages; unter einem `Display` dieselbe Größe, ein eigener Host, der ein anderes Ratio meldet als sein Renderer, bekommt Targets nach dem gemeldeten · `ProjectionPlane#applyRotation()` allokiert nichts, `getPointByDistance()` und `getPoint()` mit `target` ebenso, und `updateCamera()` der beiden planaren Projektionen allokiert nichts.
   - `### Fixed`: eine Schreibung an `clear`, `clearAlpha`, `clearColorBuffer`, `clearDepthBuffer` oder `clearStencilBuffer` eines `StageRenderer` oder `StageDirector` zeichnet unter `drawing: 'on-demand'` den nächsten Frame · ein Clear, der wirft, gibt dem Renderer Clear-Farbe und -Alpha zurück — der eigene Clear eines `StageRenderer`, das Löschen auf transparentes Schwarz und der Verify-Modus des `StageDirector` · ein `Canvas2DStage`, dessen Textur sich nicht bauen lässt, behält `needsUpdate` und lädt den Canvas im nächsten `render()` hoch · ein `CameraRig` lässt die Ansicht einer Projektion der Library, die er als Key oder Ziel nimmt, wie sie ist — etwa als Projektion einer anderen Stage — und ebenso, was eine `CameraProjection` zuletzt platziert hat · ein Flug über eine Transition hält auf Ankern ohne Skalierung oder gespiegelt die Lage des letzten Frames und warnt einmal · `CameraRig.across()`, dessen Rig von `from` beim Beitreten wirft, nimmt den Rig von `to` wieder heraus.
   - `### Migration Guide`: neuer Abschnitt `#### A camera of a planar projection before its first view` — wer `createCamera()`/`updateCamera()` einer `OrthographicProjection` oder `ParallaxProjection` selbst ruft, ruft vorher `updateViewRect(width, height, pixelRatio)` mit Fläche oder prüft `getViewRect().width > 0`; ein `Stage2D` tut das selbst. Kurzes Vorher/Nachher-Beispiel.
5. Katalog: geprüft, keine Änderung — `catalog/stages/projections.md`, `catalog/stages/stage-renderer-host.md`, `catalog/camera/camera-track.md` nennen keine der geänderten Einzelheiten.

## Urteil des Reviewers (Zug 3, `paket-7.review-0.json`)

- BUG-013 behoben — `src/stage/StageRenderer.ts:187–295` (Accessors), `:214`, `:302`; Test `StageDirector.onDemand.spec.ts` (`it.each`); Guide `docs/stages.md:2306–2307`
- BUG-014 behoben — `src/stage/Canvas2DStage.ts:247`, `:264`
- CONS-003 behoben — `src/stage/StageRendererTargets.ts:108`, `:150`, `:178`; Aufrufer `StageRenderer.ts:563`, `:1044`, `StageRendererWholePicture.ts:44`; Browser-Test `twopoint5d-testing/test/stage-renderer.test.js` mitgezogen
- TYPE-001 behoben — `src/stage/planeProjection.ts:81`, `:112`; `OrthographicProjection.ts:162`, `:180`; `ParallaxProjection.ts:174`, `:194`; Guard `apps/lookbook/src/demos/platformer/Platformer.ts:116`; Migration Guide im CHANGELOG
- PERF-002 behoben — `src/stage/ProjectionPlane.ts:6–13`, `:111`; dazu `ParallaxProjection.ts` `0 - offsetY` (Abweichung des Implementierers: `-0` würde je Aufruf geboxt), Allokationstest
- Nebenbefund `getPoint()` behoben — `src/stage/ProjectionPlane.ts:144–145`
- BUG-021 behoben — `src/stage/StageRendererDraw.ts:225`, `:243`; `DirectorVerify.ts:190`
- BUG-009 behoben — `src/stage/CameraFlight.ts:436` (Determinante), Konstruktor `:292`
- BUG-010 behoben — `src/stage/CameraFlight.ts:166–182`; `CameraRig.ts:1714–1719`
- Offene Frage (fremde Projektion) behoben — `src/stage/CameraRig.ts:1352ff` (`#placementOf()`), eingesetzt in `#placeKey()`, `#followTarget()`, `#placeTarget()`; Guide, Proposal §4.2 und `camera-rig.md:666` nachgezogen

Kleine Befunde (keine Runde):
- `src/stage/CameraRig.ts:471`, `:544`, `:1757` mit `#placementOf()` — für ein Kamera-Ziel baut der Rig selbst eine `CameraProjection` und legt in `#placeTarget()` zusätzlich eine Kopie samt `WeakMap`-Eintrag an; ein Objekt mehr je `jump(camera)`/`moveTo(camera)`/Flugziel, nicht je Frame
- `docs/stages.md:956–960`, `docs/proposals/camera-rig.md:384–387` — nennen nur die Ablehnung beim Start, nicht das Verhalten bei Spiegelung/Skalierung 0 im Flug (steht in TSDoc und CHANGELOG)
- `docs/stages.md:1236–1240` — die Liste dessen, was `CameraRig.across()` ablehnt, nennt den werfenden Beitritt des Rigs von `from` nicht
- `docs/proposals/camera-rig.md:689` — Zeile nach dem Einfügen nicht neu umbrochen

Nebenbefunde des Implementierers (Urteil → Scope, beide low, vorbestehend und ohne gemeinsame Ursache mit dem Paket): `ProjectionPlane.ts:54` (`Error` statt `TypeError`), `planeProjection.ts:162` (`fit()` allokiert je Resize).

## Rückgabevertrag-Hinweise für B

- Regressionstests je Schritt beim Namen in den Report, mit Ausgabe des roten Laufs.
- Abweichungen von Signaturen oder Meldungstexten oben mit Grund.
- Was beim Lesen der geänderten Dateien auffällt und nicht zu diesem Paket gehört: Nebenbefund mit Datei und Zeile (bekannt und **nicht** anzufassen: `CameraFlight.ts:170–172`, lokales `isObject3D` — gehört zu Paket 10).

## Findings im Volltext

**BUG-013 · low · packages/twopoint5d/src/stage/StageRenderer.ts:178** — Clear-Felder des `StageRenderer` an `pictureChanged()` melden lassen
Weitere Fundstellen: `StageRenderer.ts:210`, `:219`, `:226`, `:233`, `:189`.
`pictureChanged()` ist der Hook für jede Schreibung an einer Eigenschaft, die das Bild formt; er speist das Zeichnen auf Anforderung des `StageDirector`. `setClearColor()`, die Setter `clearColor`/`renderOrder`/`pipeline` und `outputRenderTarget` rufen ihn auf, die öffentlichen Plain-Felder `clear`, `clearAlpha`, `clearColorBuffer`, `clearDepthBuffer` und `clearStencilBuffer` nicht. Wer `renderer.clearAlpha = 0` schreibt, bekommt unter einem Director mit `drawing: 'on-demand'` kein neues Bild, während `setClearColor(color, 0)` eines auslöst. Der Guide deckt das nur indirekt: seine Tabelle nennt `clearColor`, und »what no row names is yours« (`docs/stages.md:2296–2307`) — die fünf Felder stehen dort nicht.
Beleg: `clear: boolean = false;` / `clearAlpha: number = 1;` / `clearColorBuffer = true;` als nackte Felder; `setClearColor()` ruft dagegen `this.pictureChanged()` (Z. 246).
Empfehlung: Die fünf Felder als Accessor mit `pictureChanged()` bei echter Wertänderung führen (Muster wie `clearColor`/`outputRenderTarget`) und die Zeile der Guide-Tabelle um sie ergänzen. Der in-place geänderte `clearColor` bleibt Sache des Aufrufers, wie dokumentiert.

**BUG-014 · low · packages/twopoint5d/src/stage/Canvas2DStage.ts:241** — needsUpdate erst nach erfolgreichem Texture-Upload zurücksetzen
#updateTexture() setzt needsUpdate auf false (Z. 241), bevor TextureFactory#create() (Z. 255) und previous.dispose() (Z. 264) laufen. Wirft create(), geht der Upload dieses Canvas-Inhalts verloren: render() bricht ab, das Flag steht auf false, und der nächste Frame zeigt weiter Platzhalter bzw. die alte Textur, bis der Aufrufer von sich aus wieder needsUpdate setzt.
Beleg: `this.needsUpdate = false;` … `this.#texture = this.#textureFactory.create(this.canvas);`
Empfehlung: Das Flag erst nach dem erfolgreichen Anlegen der neuen Textur zurücksetzen (auf dem Gleichgröße-Pfad nach `needsUpdate = true`), oder im Fehlerfall wiederherstellen.

**CONS-003 · low · packages/twopoint5d/src/stage/StageRendererTargets.ts:112** — Pixel Ratio der Render-Targets aus derselben Quelle lesen wie die Stages
Weitere Fundstellen: `StageRendererTargets.ts:225`, `StageRenderer.ts:506`.
`StageRenderer#resize()` trägt das Pixel Ratio des Hosts und reicht es an die Stages weiter, an `StageRendererTargets#resize()` aber nur Breite und Höhe. Die Targets dimensionieren sich mit `renderer.getPixelRatio()` und halten es nur zwischen zwei `ensure()`-Aufrufen als Cache. Unter einem `Display` stimmen beide Quellen überein — `DisplaySizer` schreibt sein Ratio per `setDrawingBufferSize(width, height, pixelRatio)` in den Renderer (`display/DisplaySizer.ts:679`) —, unter einem eigenen Host (`IStageRendererHost`) rechnen Stages und Targets dagegen mit verschiedenen Faktoren, sobald er ein anderes Ratio meldet als der Renderer.
Beleg: `this.#targets.resize(width, height);` ohne `ratio`; `this.#pixelRatio = renderer.getPixelRatio?.() ?? 1;`
Empfehlung: Das Ratio, das der `StageRenderer` trägt, an die Targets durchreichen, oder in der Doku von `IStageRendererHost` festhalten, dass die Targets dem Ratio des `WebGPURenderer` folgen und der Host dasselbe melden muss.

**TYPE-001 · low · packages/twopoint5d/src/stage/OrthographicProjection.ts:71** — Definite-Assignment-Felder der Projektionen ehrlich als optional typisieren
Weitere Fundstellen: `OrthographicProjection.ts:76`, `ParallaxProjection.ts:78`, `:80`, `:83`, `planeProjection.ts:89`.
#left/#right/#top/#bottom, #halfHeight, #aspect, #fovy, #near und #far sind mit `!: number` deklariert, obwohl sie bis zum ersten updateViewRect() mit Fläche undefined sind. createCamera()/updateCamera() davor liefern daher stillschweigend eine Kamera mit NaN-Frustum bzw. -FOV (die Doku nennt das), und ParallaxProjection braucht für getScaleFactor() und das distanceToProjectionPlane-Getter schon `?? NaN`. Stage2D verhindert den Fall, ein direkter Aufrufer der öffentlichen Projektion nicht; eine NaN-Kamera landet unbemerkt in Culling und Matrizen.
Beleg: `#left!: number;` … `camera.left = this.#left;`
Empfehlung: createCamera()/updateCamera() werfen lassen, solange noch kein Fläche-Ansicht bestimmt wurde (wie bei fehlendem projectionPlane), oder die Felder als `number | undefined` führen und die Abfrage an einer Stelle bündeln.

**PERF-002 · low · packages/twopoint5d/src/stage/ProjectionPlane.ts:86** — ProjectionPlane#applyRotation allokaliert pro Aufruf
Weitere Fundstelle: `ProjectionPlane.ts:99`.
applyRotation() baut je Aufruf eine Quaternion, eine Matrix4 und über getPointByDistance() je zwei weitere Vector3 samt normal.clone(); getPointByDistance() klont die Normale jedes Mal. Beide laufen bei jedem updateCamera() der planaren Projektionen. IProjection#needsPlacement dokumentiert für den Per-Frame-Pfad, dass updateCamera() nichts allokieren soll; Ortho- und ParallaxProjection implementieren needsPlacement nicht, der Pfad ist heute also nur bei Resize/needsUpdate heiß. Wird eine planare Projektion künftig bewegt platziert, fällt die Allokation pro Frame an.
Beleg: `obj3d.applyQuaternion(new Quaternion().setFromRotationMatrix(new Matrix4().lookAt(this.getPointByDistance(1), this.getPointByDistance(0), this.up)))`
Empfehlung: Modul-lokale Scratch-Objekte verwenden (wie cullingSphere.ts) und die Normale ohne clone() skalieren; erst anfassen, wenn ein needsPlacement-Nutzer auftaucht.

**BUG-021 · low · packages/twopoint5d/src/stage/StageRendererDraw.ts:219** — Geliehene Clear-Farbe des Renderers per `try/finally` zurückgeben
Weitere Fundstellen: `StageRendererDraw.ts:227`, `DirectorVerify.ts:180` (jetzt `:184–190`).
Drei Stellen setzen Clear-Farbe und -Alpha des geteilten `WebGPURenderer` um, rufen `renderer.clear()` und stellen danach zurück — ohne `try/finally`: `clearToTransparentBlack()` und `applyClear()` im `StageRenderer`, `#clear()` im Verify-Modus des Directors. Wirft `clear()` (verlorenes Device, disposed Target), behält der Renderer der App transparentes Schwarz bzw. das Clear-Alpha des StageRenderers, und jeder fremde Draw danach erbt es. Die übrigen Zustandswechsel daneben schützen sich: `drawStages()`, `StagePostProcessRun#render()` und `DirectorShapeCache#placeholder()` (`DirectorShapeCache.ts:486–491`).
Beleg: `renderer.setClearColor(TRANSPARENT_BLACK, 0); renderer.clear(true, true, false); renderer.setClearColor(this.#oldClearColor, oldClearAlpha);`
Empfehlung: Den `clear()`-Aufruf an allen drei Stellen in `try { … } finally { renderer.setClearColor(…) }` legen, wie in `DirectorShapeCache#placeholder()`.

**BUG-009 · low · packages/twopoint5d/src/stage/CameraFlight.ts:410** — Anker-Skalierung in `Flight.#readAnchors` gegen 0 und Spiegelung absichern
Weitere Fundstelle: `CameraFlight.ts:414`.
`readAnchors` (Zeile 169) lehnt ungleichmäßige, entartete und gespiegelte Anker nur beim Start des Flugs ab. Pro Frame liest `#readAnchors` die Matrizen neu und rechnet `s` als Mittel der Beträge der Skalierung, dann `scales[1] = 1 / s`. Wird ein Anker während des Flugs auf Skalierung 0 animiert (oder entartet), wird `1/s` zu Infinity und `#carry` schreibt NaN in Position, near, far — die Kamera zeigt nichts mehr, ohne Fehlermeldung. Ein später gespiegelter Anker wird über `Math.abs` still als gültig behandelt, obwohl der Start ihn ablehnt.
Beleg: `const s = (Math.abs(scale.x) + Math.abs(scale.y) + Math.abs(scale.z)) / 3; scales[1] = 1 / s;`
Empfehlung: In `#readAnchors` bei `!(s > 0)` die Werte des letzten Frames behalten (oder `s` auf einen kleinen Mindestwert klemmen) und einmalig warnen, wie es bei `#warned` für gefrorene Layer schon geschieht.

**BUG-010 · low · packages/twopoint5d/src/stage/CameraFlight.ts:160** — Halbfertigen Flug in `startFlight` zurücknehmen, wenn `from.join` wirft
Weitere Fundstelle: `CameraRig.ts:1662`.
`startFlight` ruft erst `to.join(...)`, dann `from.join(...)`. Der Kommentar sagt, nur `to` dürfe wegen der Projektion des Ziels ablehnen. `from.join` ruft bei laufender Bewegung `#hold()`, und das löst Schuss und Rest auf (`#resolveRelative` → `#followTarget` → `projection.updateCamera`), kann also bei einer Projektion, die wirft, selbst werfen. Dann steht die Rig von `to` bereits im Flug (`#flight` gesetzt, Ziel übernommen, `#saved` gesichert), der Aufrufer bekommt aber nur eine Exception und kein `CameraFlight`; `from` bleibt außen vor und `to` verweigert `jump`/`moveTo`/`track`/`lerp`, bis die Transition endet.
Beleg: `to.join(flight, 'to', target);\n  from.join(flight, 'from', undefined);\n  flight.check();`
Empfehlung: `from.join` in `try/catch` fassen und bei einem Fehler `to.leave(false, look)` aufrufen (oder `flight.drop(from)`), bevor der Fehler weitergeworfen wird; oder `#hold()` der `from`-Seite vor `to.join` ausführen.

**Offene Frage des Audits** — Darf ein Projektionsobjekt, das einem `CameraRig` als Track-Schlüssel oder Move-Ziel dient, zugleich die Projektion einer zweiten Stage sein? — Der Rig ruft `updateViewRect(width, height, pixelRatio)` mit den Maßen seiner eigenen Stage auf dem übergebenen Objekt auf (`packages/twopoint5d/src/stage/CameraRig.ts:1321`, `:1468`). Davon hängt ab, ob das ein Defekt ist oder ein Satz in der Doku von `track()` und `moveTo()`.
Entschieden (Plan, »Entscheidungen«, 2026-12-10, Nutzer): Defekt, Behebung in Paket 7; der Rig braucht für fremde Projektionen eine eigene Platzierung, ohne deren Zustand umzustellen.

**Nebenbefund (Zug 0) · low · packages/twopoint5d/src/stage/ProjectionPlane.ts:131–136** — `getPoint(x, y, target)` legt auch mit `target` zwei Vektoren an: `this.getRight()` ohne Ziel und `this.up.clone()`. Gleiche Ursache wie PERF-002 (Temporärvektoren statt Scratch bzw. `addScaledVector`), vorbestehend seit vor `5ae68bb9`.
