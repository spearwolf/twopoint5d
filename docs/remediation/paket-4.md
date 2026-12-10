# Paket 4 — Picking, Partikel und Events

Gehört zu `./remediation-plan.md`. Dort stehen Marke, Hash und der Stand des
Laufs, hier die Einzelheiten dieses Pakets. Bei Widerspruch gilt der Plan.

- Findings: RES-001 (medium), PERF-001 (medium), BUG-016 (low), CONS-004 (low), TYPE-003 (low), CONS-009 (low), PERF-005 (low), API-003 (low)
- Ziel: `PickRegistry` räumt leere Stage-Einträge ab, aktualisiert Occluder-Matrizen einmal je `project()`, gibt Handles auch bei werfenden Listenern zurück und kommt ohne Casts aus; Event-Interfaces folgen einem Schema; der Partikel-Sort hat keinen quadratischen Worst Case und die Burst-Kapazität ist dokumentiert oder großzügiger gerechnet.
- Modell: stärkste Stufe — acht Findings in drei Modulen; der Rückbau in der Registry muss Re-Entrancy aus Listenern (Abmelden, `dispose()` mitten im Emit) richtig behandeln, der Partikel-Sort liegt auf einem Hot Path, dessen Allokationsfreiheit eine V8-empfindliche Spec hält, und die GC-Specs (`WeakRef`) verzeihen keine übersehene Referenz
- Effort: medium
- Dateien:
  - `packages/twopoint5d/src/picking/PickRegistry.ts`, `PickRegistry.spec.ts`, neu `hot-path.bench.ts`
  - `packages/twopoint5d/src/particles/ParticleEmitter.ts`, `ParticleEmitter.spec.ts`, `hot-path-allocations.particles.spec.ts`, neu `hot-path.bench.ts`
  - `packages/twopoint5d/src/events.ts`
  - `packages/twopoint5d/catalog/display/display.md`, `catalog/display/fullscreen.md`, `catalog/stages/pick-targets.md`, `catalog/sprites/particles.md`, `catalog/plumbing.yaml`
  - `packages/twopoint5d/docs/stages.md` (»Pointing at things«, »Events«), `docs/sprites.md` (»Particles«)
  - `packages/twopoint5d/docs/proposals/pick-targets.md`, `proposals/particles.md`, `proposals/display-fullscreen.md`
  - `packages/twopoint5d/CHANGELOG.md` (`[Unreleased]`)
- Verify: `pnpm run ci` (Repo-Root; das Gate aus »Konventionen«)
- Commit:

  ```
  fix: take a pick registration back when a listener throws, release empty pick stages, sort particles in n log n

  - PickRegistry brings the world matrices of the occluders up to date once per project(), pick()
    and pickAsync(), takes anchors, hit objects and occluders of another copy of three by their
    isObject3D, and walks the layers of a StageDirector without casts
  - every listener interface of an event is named I and its constant without On: IDisplayResize
    and the other display interfaces, with the IOnDisplay names as deprecated aliases, and the new
    IPickTargetsChanged
  - ParticleEmitter sorts through sortSlots(), the stable merge sort of the vertex-object pools;
    fire(), hold() and the option capacity say how to size bursts fired over one another
  ```

- Verlauf:
  - 2026-12-10 Zug 0: Detailplan steht · alle acht Findings unverändert an den Fundstellen des Audits (`picking/`, `particles/`, `events.ts` seit `5ae68bb9` unberührt) · TYPE-003 weicht ab: `IStage` hat kein `camera` · PERF-005 nimmt `sortSlots()` statt eines neuen Sorts · API-003 wird dokumentiert, nicht anders gerechnet · keine offenen Folgen zu verteilen, kein Eintrag aus »Offene Befunde« mit derselben Ursache · zwei neue Nebenbefunde nach »Offene Befunde« (`stage/CameraFlight.ts:170`, `picking/PickRegistry.ts:427`)
  - 2026-12-10 Zug 1: Implementierer beauftragt (opus, Effort medium), Report nach `paket-4.impl-0.json`
  - 2026-12-10 Zug 2: Report FERTIG_MIT_VORBEHALT (Test 14 misst 20 statt 1000 Steps je Round, Timeout) · 17 Dateien geändert, 2 neu (`picking/hot-path.bench.ts`, `particles/hot-path.bench.ts`) · Arbeitsbaum schmutzig · Verify `pnpm run ci` exit=0 (`paket-4.verify.log`)
  - 2026-12-10 Zug 3: Reviewer beauftragt (opus, Effort medium) auf `paket-4.diff`, Report nach `paket-4.review-0.json`
  - 2026-12-10 Zug 3: Urteil — alle acht Findings behoben · 1 wichtig (`proposals/pick-targets.md:260–262` behauptet, die Kamera werde mit der Stage losgelassen), 7 klein · Abweichung Test 14 tragbar
  - 2026-12-10 Zug 4 Runde 1: offen 1 wichtig + 3 klein (Kamera-Kommentar `PickRegistry.ts:282`, `#takeBack: never`, Umbrüche) → derselbe Implementierer per `--resume` (opus, medium), Report nach `paket-4.impl-1.json`
  - 2026-12-10 Zug 4 Runde 1 zurück: FERTIG_MIT_VORBEHALT · Kamera-Aussage aus Proposal und Kommentar, Umbrüche (auch `docs/sprites.md`) · `#takeBack` bleibt `void` (`throwCollected()` kehrt bei leerer Liste zurück, TS2534) · Verify exit=0 (`paket-4.verify-1.log`) · Nachprüfung (sonnet, low) auf `paket-4.r1.diff`, Report `paket-4.review-1.json`
  - 2026-12-10 Zug 4 Nachprüfung: alle offenen Befunde erledigt, `#takeBack: void` mit tragender Begründung belassen, keine neuen Befunde
  - 2026-12-10 Zug 5: Commit `7d263bbb` (19 Dateien), Verify `paket-4.verify-1.log` exit=0, 1 Runde

## Urteil des Reviewers (Zug 3, `paket-4.review-0.json`; bestätigt in `paket-4.review-1.json`)

| Finding | Urteil | Fundstelle |
| --- | --- | --- |
| RES-001 | behoben | `PickRegistry.ts:270–287` (`#remove`, `#dropIfEmpty`), `:345`, `:353` (Occluder-Rückbau und Closure), `:669` (Pool auf `result.length`); Specs in `describe('letting go')` |
| PERF-001 | behoben | `PickRegistry.ts:604–609` (`#updateOccluders`), aufgerufen `:432` (`pick`), `:463` (`pickAsync` nach `await`), `:646` (rechnender Zweig von `project()`); `#castOccluders` ohne eigenes Update |
| BUG-016 | behoben | `PickRegistry.ts:247–255`, `:338–348`, `:292–302` (`#takeBack`); Re-Entrancy (Listener meldet ab oder entsorgt) geht unverändert durch |
| CONS-004 | behoben | `PickRegistry.ts:892`, `:904` (`isObject3D`); `Object3D` nur als Typ importiert |
| TYPE-003 | behoben | `PickRegistry.ts:407–420` (`#layersOf` ohne Cast), `:424–426` (`#isStage`), `:379`, `:398` (`maskOf(layer)`) |
| CONS-009 | behoben | `events.ts:36–97` (neun `IDisplay…` mit `@deprecated`-Alias), `:359–361` (`IPickTargetsChanged`), `:20–21` (Schema im Kopfkommentar); Katalog, `plumbing.yaml`, `docs/stages.md`, `proposals/display-fullscreen.md:234` |
| PERF-005 | behoben | `ParticleEmitter.ts:81` (`sortParticleOrder`), `:715–719` (`sortSlots()` mit Tausch `#order`/`#orderScratch`) |
| API-003 | behoben (dokumentiert) | `ParticleEmitter.ts:27–32`, `:289–291`, `:306–310`; `docs/sprites.md:2228–2240`, `:2296–2298`; `catalog/sprites/particles.md:27` |

Abweichung Test 14 (`hot-path-allocations.particles.spec.ts`, Rounds von 20 Steps statt 1000): tragbar laut Reviewer — `measureSettledBytes` misst 50 Rounds, also 1000 Steps, Grenze 1 B je Step bleibt; gegen festes Messrauschen etwa 50× empfindlicher als die Nachbarn.

### Kleine Befunde (offen gelassen)

- `PickRegistry.ts:292` — `#takeBack` bleibt `: void`: `throwCollected()` (`utils/throwCollected.ts`) ist `void` und kehrt bei leerer Liste zurück, `never` gäbe TS2534; zur Laufzeit hat die Liste immer ein Element.
- `PickRegistry.ts:669` — der gekürzte Pool legt auf dem rechnenden Zweig neue Slots an, wenn die Zahl sichtbarer Targets wieder steigt; bewusst so entschieden (Zug 0), weder in `proposals/pick-targets.md` §6 »Allocations« noch im TSDoc von `project()` erwähnt.
- `ParticleEmitter.spec.ts` › `sorts an order the camera turned around as fast as one it kept` — misst Wall-Clock-Zeit (Median, Faktor 4 + 0,5 ms), auf ausgelasteter CI möglicherweise flaky; die Bench deckt dieselbe Aussage.
- `PickRegistry.spec.ts` — kein Spec für den Zweig in `#pickStageAsync`, in dem die Stage während der GPU-Antwort abgeräumt wird (`PickRegistry.ts:459–460`); Schwellen halten.
- `CHANGELOG.md` `### Fixed` — drei `PickRegistry`-Bullets melden Fixes an einem Feature, das im selben `[Unreleased]` unter `### Added` erst eingeführt wird; folgt aus der Regel, bestehende `[Unreleased]`-Bullets nicht umzuformulieren.

## Abgleich (Zug 0, 2026-12-10)

`git diff --stat 5ae68bb9 HEAD -- packages/twopoint5d/src/picking packages/twopoint5d/src/particles packages/twopoint5d/src/events.ts` ist leer: kein Commit dieses Laufs hat die Dateien berührt.

| Finding | Urteil | Fundstelle jetzt |
| --- | --- | --- |
| RES-001 | unverändert | `PickRegistry.ts:246–257` (`unregister()` löscht nie aus `#stages`), `:750–773` (`#entryOf`, einziger `set`), `:575–583` (Pool-Slots behalten `target`), `:288–293` (Occluder-Closure) |
| PERF-001 | unverändert | `PickRegistry.ts:529–538` (`root.updateWorldMatrix(true, true)` in `#castOccluders`), aufgerufen je Target über `:574` → `#seen` `:495` → `#occluded` `:507–511`; im Tolerance-Pass je Kandidat `:474` |
| BUG-016 | unverändert | `PickRegistry.ts:238` und `:287` (`#changed()` vor dem `return`), `:775–778` (`emitStrict`) |
| CONS-004 | unverändert | `PickRegistry.ts:807` (`checkObjects`), `:819` (`checkTarget`, Anker); Vorbild `ParticleEmitter.ts:249` mit `utils/isObject3D.ts` |
| TYPE-003 | unverändert, Empfehlung geht fehl | `PickRegistry.ts:317`, `:336` (`maskOf(layer as never)`), `:351`, `:355` (`as unknown as PickStage`). `IStage` (`stage/IStage.ts:7–26`) hat **kein** `camera`; die Layer des Directors sind `StageDirectorLayer = IStage & IRenderable` (`stage/StageDirector.ts:79`). Weg siehe Schritt 3 |
| CONS-009 | unverändert | `events.ts:32–66` (neun `IOnDisplay…`), `:324` (`OnPickTargetsChanged` ohne Interface); alle anderen 31 Konstanten haben `I` + Name ohne `On`. Außerhalb von `events.ts` nutzt niemand im Repo die `IOnDisplay…`-Namen außer `catalog/display/display.md:16–30`, `catalog/display/fullscreen.md:13`, `docs/proposals/display-fullscreen.md:234` und freigegebenen CHANGELOG-Abschnitten (unantastbar) |
| PERF-005 | unverändert | `ParticleEmitter.ts:695–705` (Insertion Sort über die ganze Order) |
| API-003 | unverändert | `capacityOf.ts:10–11` (`burst` → `def.count`), `:24–26` (»one burst at a time« nur hier); `ParticleEmitter.ts:288` (`hold()` feuert), `:291–297` (`fire()`), `:26` (Option `capacity`), `:567–576` (`#claim()` verwirft und warnt einmal) |

Triage: Die erledigten Pakete tragen keine offene `Folgen:`-Zeile (1c und 1e sind verteilt bzw. als gegenstandslos geprüft). Kein Eintrag in »Offene Befunde« teilt die Ursache dieses Pakets — alle betreffen Doku, Testdateien, Skripte oder die Lookbook-Samples.

## Entscheidungen dieses Zugs

- **BUG-016, Rückbau mit zweitem Emit.** Die Empfehlung des Audits (Eintrag wieder herausnehmen, Fehler danach werfen) wird umgesetzt, und der Rückbau emittiert `OnPickTargetsChanged` ein zweites Mal: alle Listener haben die Registrierung gehört, ein Listener, der daran DOM-Marker hängt, muss auch hören, dass sie zurückgenommen ist — der Vertrag des Events lautet »after every change of its targets or occluders«. Fehler des Rückbau-Emits kommen hinter den ersten, wie im `StageDirector` (`StageDirector.ts:614–619`: »the original error stays the first of what is thrown«). Nur `register()` und `registerOccluders()` bauen zurück — dort verliert der Aufrufer sonst das Handle; `unregister()` und die zurückgegebenen Funktionen bleiben, wie sie sind (die Änderung ist gemacht, der Fehler kommt danach). Das kehrt den Satz »the change is made by then« in `events.ts:318–323` und `docs/proposals/pick-targets.md` §5 für die beiden Registrierungen um; gedeckt durch den freigegebenen Grobplan (BUG-016 nach Empfehlung des Audits), `PickRegistry` ist unveröffentlicht (CHANGELOG `[Unreleased]`, »add `PickRegistry`«).
- **RES-001, Pool kürzen statt Slots leeren.** Ein Slot hat ein Pflichtfeld `target: PickTarget`; ihn zu leeren ginge nur mit einem Cast oder einem optionalen Feld, das wiederum beim Rückgabetyp einen Cast verlangte. Der rechnende Zweig von `project()` kürzt deshalb am Ende `cache.pool` auf `result.length`. Ein wachsender Bestand sichtbarer Targets legt dann wieder Slots an — nur auf dem rechnenden Zweig, der ohnehin allokiert, was three's Raycaster allokiert (`docs/proposals/pick-targets.md` §6); der Cache-Treffer, den `hot-path-allocations.picking.spec.ts` hält, rechnet nicht. `result` selbst wird beim Abmelden **nicht** angefasst: ein Aufrufer, der über `project()` iteriert und dabei abmeldet, verlöre sonst den Rest seiner Schleife; die Einträge gehören laut TSDoc (`PickRegistry.ts:554–555`) bis zum nächsten rechnenden Aufruf ihm.
- **TYPE-003, Typ-Guard statt `IStage#camera`.** `#stages` wird `Map<object, StageEntry>`; ein privater Guard `#isStage(layer): layer is T & PickStage` fragt `this.#stages.has(layer)` — jeder Schlüssel kam über `#entryOf(stage: PickStage)` herein, das Prädikat ist also wahr. Damit prüft der Compiler `maskOf()`, `isFrozen()` und `stack` wieder gegen die echten Typen. Eine Laufzeitprüfung auf `'camera' in layer` wäre die Alternative und ändert das Verhalten für eine aus JavaScript ohne `camera`-Feld registrierte Stage (der Walk ginge an ihr vorbei statt zu enden); der Guard über `#stages` ändert nichts.
- **CONS-004, nur `Object3D`.** `sprites instanceof FeatureSprites` (`:821`, `:541`) und `picker instanceof SpritePicker` (`:198`) bleiben: beides sind Klassen dieser Library, eine zweite Kopie von three macht aus ihnen keine zweite Klasse. Die Empfehlung des Audits nennt ebenfalls nur `checkObjects` und `checkTarget`.
- **PERF-005, `sortSlots()` wiederverwenden.** `src/vertex-objects/sortSlots.ts` ist genau der verlangte Sort: stabil, allokationsfrei, `Float64Array`-Keys und `Uint32Array`-Order wie im Emitter, Läufe von 32 per Insertion, Merges übersprungen, wo zwei Läufe schon in Ordnung sind — der schnelle Pfad für fast sortierte Eingabe steckt darin, der Worst Case ist n log n. Abweichung von der Empfehlung (Insertion Sort mit Schwelle behalten, `Uint32Array#sort` mit Comparator): `TypedArray#sort` mit Comparator legt in V8 Arbeitsarrays an — gemessen in Zug 0 unter Node v24.21.0 mit `--expose-gc`: rund 165 KB Young Generation je `Uint32Array#sort(cmp)` bei n = 2000, gegen rund 2 KB für die leere Gegenprobe — und bräche »`step()` allocates nothing«; eine eigene Schwellenlogik neben `sortSlots()` wäre doppelter Code (Ponytail-Leiter Stufe 2). Was bleibt, sind die Kopien der Merge-Ebenen auf fast sortierter Eingabe — die Bench misst es, eine Grenze wird daraus nicht abgeleitet.
- **API-003, dokumentieren statt anders rechnen.** Ein Faktor für überlappende Bursts wäre geraten und verdoppelte jeden Burst-Emitter; wie oft ein Burst feuert, weiß nur der Aufrufer. `capacityOf()` bleibt bei »one burst at a time«, und TSDoc (`fire()`, `hold()`, Option `capacity`), Guide und Katalog sagen, wie man für überlappende Bursts dimensioniert: ein Vielfaches von `capacityOf(def)` — nicht von `count`, wie die Empfehlung schreibt, weil `capacityOf()` die Tröpfchen eines `splash` mitzählt.
- **CONS-009, alte Namen in `plumbing.yaml`.** Die neun `IOnDisplay…` bleiben als `@deprecated`-Typalias exportiert (Beschluss in »Entscheidungen« des Plans) und müssen deshalb von einem Katalogeintrag oder `plumbing.yaml` beansprucht sein (`scripts/catalog/checkCatalog.mjs:341–344`). Sie gehen nach `plumbing.yaml`, die Einträge `display.md` und `fullscreen.md` nennen die neuen Namen — der Katalog ist, was Agenten lesen (`CAPABILITIES.md`), und soll den Namen zeigen, den man wählt. Das `since` beider Einträge hängt nicht an den alten Namen (`Display` zuerst in 0.7.0, `DisplayFullscreen` in 0.25.0).
- **CHANGELOG nur für sichtbares Verhalten**, als neue Bullets (bestehende `[Unreleased]`-Bullets werden nicht umformuliert, Skill `updating-changelog`, »Red flags«), wie Paket 3 es für den unveröffentlichten Verify-Modus getan hat: `### Added` (die neuen Interface-Namen), `### Deprecated` (neu, zwischen `### Changed` und `### Fixed`), `### Fixed` (BUG-016, RES-001, CONS-004). PERF-001, PERF-005, TYPE-003 und API-003 ändern kein Verhalten einer veröffentlichten oder beschriebenen API und bekommen keinen Eintrag. Kein Migration Guide: die Aliase halten jeden bestehenden Aufrufer lauffähig.

## Vorgehen

Reihenfolge ist Pflicht: erst die Benches gegen den alten Code laufen lassen, dann die Regressionstests rot sehen, dann beheben. Alle Kommandos vom Repo-Root, wenn nicht anders gesagt. Neuer Code, Kommentare und Doku auf Englisch, im Ton der Datei; keine Finding-IDs, kein Satz über den Vorzustand (»Konventionen« im Plan).

### 1. Benches zuerst, gegen den alten Code

Beide im Muster von `src/vertex-objects/hot-path.bench.ts` (`const options = {time: 500, warmupTime: 200};`, `test('…', async ({bench}) => { await bench('…', fn).run(options); })`).

- `packages/twopoint5d/src/picking/hot-path.bench.ts`, ein `test('project() of 50 targets in front of a scene of 1000 meshes that occludes', …)`: eine Stage `{camera}` mit `OrthographicCamera(-400, 400, 300, -300, 0.1, 1000)` bei `z = 100`; eine `Group` mit 1000 `Mesh`-Kindern (eine geteilte `BoxGeometry(4, 4, 1)`, ein geteiltes `MeshBasicNodeMaterial`) in einem Raster 40 × 25 bei `z = -20`, hinter den Ankern, als Occluder registriert; 50 Targets mit Anker bei `z = 0` im Bild. Ein Bench `'project() under a camera that moves every call'`: je Aufruf `camera.position.x` zwischen `0` und `1` umschalten, `camera.updateMatrixWorld()`, `picks.project(stage, view)` — die Bewegung schlägt den Cache aus.
- `packages/twopoint5d/src/particles/hot-path.bench.ts`, ein `test('a step of 5000 particles with a camera', …)`: ein Emitter `{burst: {count: 5000, seconds: 1}, life: 100, size: 1, velocity: [0, 0, 1], spread: [1, 1, 1]}` mit `capacity: 5000`, `fire()`, dann `step(1, front)`, sodass alle leben. Zwei Benches: `'the camera keeps its side'` (`step(1 / 64, front)`) und `'the camera turns around every step'` (abwechselnd `front` und `back`). `front`: `PerspectiveCamera` bei `(0, 0, 100)`; `back`: bei `(0, 0, -100)`, `back.lookAt(0, 0, 0)`. Kameras als Konstanten, kein im Bench errechneter Bruch an `step()` außer der Konstante `1 / 64`.
- Laufen lassen: `cd packages/twopoint5d && pnpm vitest bench --run src/picking/hot-path.bench.ts src/particles/hot-path.bench.ts` (ohne die JSON-Ausgabe des `bench`-Scripts). Die Mediane gehören in den Report, vor und nach den Schritten 3 und 5.

### 2. Regressionstests, rot vor dem Fix

Erst schreiben, mit `cd packages/twopoint5d && pnpm vitest --run src/picking/PickRegistry.spec.ts src/particles/ParticleEmitter.spec.ts` rot sehen, die rote Ausgabe in den Report. Fixtures und Helfer der Datei nutzen (`stageWith()`, `anchorAt()`, `box()`, `wall()`, `at()`, `view`; im Emitter-Spec `make()`, `read()`).

`PickRegistry.spec.ts`, im `describe('targets')`:

1. `'a registration a listener throws at is taken back: the target is gone, its id is free, and the listeners hear it go'` — ein Listener per `on(picks, OnPickTargetsChanged, …)`, der beim ersten Aufruf `new Error('boom')` wirft, danach nicht mehr, und bei jedem Aufruf `picks.get('a') !== undefined` in ein Array schreibt. `expect(() => picks.register({id: 'a', stage, anchor: anchorAt(0, 0)})).toThrow('boom')`; danach `picks.get('a')` `undefined`, `picks.targets(stage)` leer, das Array `[true, false]`, und `picks.register({id: 'a', …})` gelingt.
2. `'occluders a listener throws at are taken back and hide nothing'` — Target `'door'` mit `hitObjects: [box(20)]` bei `(0, 0)`, danach ein einmal werfender Listener; `expect(() => picks.registerOccluders(stage, [wall(-50, 50)])).toThrow('boom')`; danach `picks.pick(stage, at(0, 0), view)?.target.id` ist `'door'`.
3. `'a listener that throws at every change: the error of the registration first, the one of the way back after it'` — Listener wirft je Aufruf einen neuen Fehler mit laufender Nummer; `register()` wirft ein `AggregateError`, `errors` sind `[first, second]` (Muster `Display.spec.ts:452–470`), und `picks.get('a')` ist `undefined`.
4. `'a listener that disposes the registry and throws: its error reaches the caller as it is'` — Listener ruft `picks.dispose()` und wirft `boom`; `register()` wirft genau `boom` (kein `AggregateError`), `picks.isDisposed` ist `true`.
5. `'takes an anchor, hit objects and occluders of another copy of three, known by isObject3D'` — `const foreign = {isObject3D: true} as never;` (ein Objekt einer zweiten three-Kopie, nur an seinem Flag erkannt — die Spec registriert, sie pickt nicht damit); `register({id: 'a', stage, anchor: foreign, hitObjects: [foreign]})` und `registerOccluders(stage, [foreign])` werfen nicht, `picks.get('a')?.anchor` ist `foreign`.

Neues `describe('letting go')` mit dem GC-Muster aus `src/map2d/Map2DTileStreamer.spec.ts:828–851` (`const gc = (globalThis as {gc?: () => void}).gc; expect(gc, 'the workers run with --expose-gc').toBeTypeOf('function');`, das Objekt in einer eigenen Funktion bauen und nur als `WeakRef` herausgeben, `await new Promise((resolve) => setTimeout(resolve, 0)); gc!();`):

6. `'a stage whose last target goes is let go of'` — in der inneren Funktion: Stage aus `stageWith()`, Target registrieren, `picks.project(stage, view)` (füllt den Cache), `picks.unregister('a')`; `WeakRef` auf die **Stage** (nicht auf die Kamera — die Kamera hält three's Raycaster, siehe Nebenbefund `PickRegistry.ts:427`).
7. `'a stage whose occluders are taken out, and that has no target, is let go of'` — `registerOccluders(stage, [wall(0, 1)])`, dann die zurückgegebene Funktion; `WeakRef` auf die Stage.
8. `'a target project() placed is let go of once it is unregistered and project() has computed anew'` — Stage aus dem `beforeEach`, Target `'a'` bei `(-100, 0)` bleibt; in der inneren Funktion Target `'b'` mit eigenem Anker bei `(100, 0)` registrieren, `project()` (beide sichtbar), `unregister('b')`, `WeakRef` auf den Anker von `'b'`; außerhalb noch einmal `project()`, dann GC.

Im `describe('project()')`:

9. `'brings the world matrices of the occluders up to date once per call, whatever the number of targets'` — drei sichtbare Targets mit Ankern außerhalb der Occluder-Wurzel, eine Occluder-`Group` hinter ihnen (`z = -10`, mit einem `box(10)`-Kind), `const spy = vi.spyOn(group, 'updateWorldMatrix')` nach der Registrierung, ein `project()` mit frisch bewegter Kamera (`camera.position.x = 1; camera.updateMatrixWorld();`, damit der Cache nicht trifft); `expect(spy).toHaveBeenCalledTimes(1)`.

Im `describe('the tolerance')`:

10. `'pick() brings the world matrices of the occluders up to date once, whatever the number of candidates'` — drei Anker ohne Hit-Objekte innerhalb von 44 px um den Punkt, dieselbe Occluder-`Group` wie in 9 mit Spy; ein `pick()`; `toHaveBeenCalledTimes(1)`.

`ParticleEmitter.spec.ts`, im `describe('the draw order')`:

11. `'sorts an order the camera turned around as fast as one it kept'` — im Muster des Tests `'sorts particles that fly at the camera …'` (`ParticleEmitter.spec.ts:590–611`): `{burst: {count: 3000, seconds: 1}, life: 100, size: 1, velocity: [0, 0, 1]}` mit `capacity: 3000`, `fire()`, `step(1, front)`; Median von 15 gemessenen Steps `step(1 / 60, …)` einmal nur mit `front` (`kept`), einmal abwechselnd `back`/`front` (`turned`), ein Aufwärmdurchgang vorher; `expect(turned).toBeLessThan(kept * 4 + 0.5)`. `front` bei `(0, 0, 100)`, `back` bei `(0, 0, -100)` mit `lookAt(0, 0, 0)`, beide `updateMatrixWorld()`. Vor dem Fix kostet jede Umkehr ~n²/2 Verschiebungen und fällt rot aus.

Wächter (laufen schon vor dem Fix grün, halten den Merge-Pfad von `sortSlots()`, den unter 33 Partikeln nichts erreicht):

12. `'with a camera that turns around every step, back to front as it sees them, for more particles than one run of the sort'` — 100 Partikel entlang z (`burst: {count: 100, seconds: 1}`, `life: 100`, `size: 1`, `velocity: [0, 0, 1]`), `fire()`, `step(1, front)` gebiert alle mit verschiedenen Altern, dann zehn Steps `step(0.01, …)` abwechselnd `back`/`front`; nach jedem Step ist z unter `front` aufsteigend, unter `back` absteigend (Muster `zs()` aus `:503–504`).
13. `'particles at one depth keep the order they were born, the newest last'` — `{burst: {count: 100, seconds: 1}, life: 100, size: 1, velocity: [1, 0, 0]}` ohne `spread`/`area`, alle bei `z = 0`; Kamera bei `(0, 0, 10)` ohne Drehung, so ist jeder Key exakt `-10`; `fire()`, `step(1, camera)`, dann drei Steps `step(0.01, camera)`; danach ist `x` je Slot absteigend (der Älteste ist am weitesten geflogen und liegt vorn).

`hot-path-allocations.particles.spec.ts`:

14. `'a thousand particles under a camera that turns around every step allocate nothing per step'` — `{rate: 1000, life: 1, size: 0.05, velocity: [0, 0, 1], spread: [0.5, 0.5, 0.5]}` über `emitter()`, `hold(true)`, im Round `e.step(DT, i % 2 === 0 ? camera : back)` — `camera` ist die vorhandene Modulkonstante bei `z = 10`, `back` eine neue daneben bei `z = -10` mit `lookAt(0, 0, 0)` —; Grenze `BYTES_PER_CALL_LIMIT` wie die anderen. Einzeln laufen nur mit der ganzen Datei: `cd packages/twopoint5d && pnpm vitest --run --project allocations src/particles/hot-path-allocations.particles.spec.ts`.

### 3. `PickRegistry.ts`

1. **Import:** `Object3D` nur noch als Typ (`type Object3D` im three-Import, Zeile 2; Biome verlangt `import type`), `import {isObject3D} from '../utils/isObject3D.js';`, `import {throwCollected} from '../utils/throwCollected.js';`, `StageDirector`-Import um `type StageDirectorLayer` erweitern.
2. **`#stages`** (`:176`) wird `readonly #stages = new Map<object, StageEntry>();` mit Kommentar: die Schlüssel sind die Stages, die `register()` und `registerOccluders()` bekamen, jede ein `PickStage`; als `object` getypt, damit ein Layer eines Directors, als `IStage` getypt, so nachgeschlagen wird, wie er ist.
3. **Guard**, private Methode:

   ```ts
   // whether `layer` is a stage of this registry, which took every one of them as a PickStage
   #isStage<T extends object>(layer: T): layer is T & PickStage {
     return this.#stages.has(layer);
   }
   ```

   `#layersOf(director)` gibt `(StageDirectorLayer & PickStage)[]` zurück: `const layer = stack[i]!; if (!this.#isStage(layer)) continue; const entry = this.#stages.get(layer)!;` dann wie bisher (`targets.some(enabled)`, `isFrozen`, Transitions), `layers.push(layer)`. In `pick()` und `pickAsync()` fällt `as never` weg: `stage.maskOf(layer)`. Kein `as` mehr im Director-Pfad.
4. **Entfernen und Abräumen**, zwei private Methoden, `unregister()` ruft die erste:

   ```ts
   // takes the target out of the registry and its stage, and lets go of a stage left with nothing
   #remove(target: PickTarget): void {
     this.#targets.delete(target.id);
     this.#seq.delete(target);
     const entry = this.#stages.get(target.stage)!;
     entry.targets.splice(entry.targets.indexOf(target), 1);
     entry.hitObjects.clear();
     for (const other of entry.targets) for (const object of other.hitObjects) entry.hitObjects.add(object);
     this.#dropIfEmpty(target.stage, entry);
   }

   // a stage without targets and occluders is let go of, with its camera, its cache and its pool
   #dropIfEmpty(stage: object, entry: StageEntry): void {
     if (entry.targets.length === 0 && entry.occluders.length === 0 && this.#stages.get(stage) === entry) {
       this.#stages.delete(stage);
     }
   }
   ```

   `unregister(id)`: `get`, `undefined` → `false`, sonst `this.#remove(target); this.#changed(); return true;`. Die Closure von `registerOccluders()` ruft nach dem `splice` `this.#dropIfEmpty(stage, entry)` und dann `this.#changed()`.
5. **Rückbau**, eine private Methode, die immer wirft:

   ```ts
   // takes back a change a listener of OnPickTargetsChanged threw at — `undo` answers whether there
   // was still something to take back — and lets the listeners hear that, too; throws the error of
   // the change first, those of the way back after it
   #takeBack(subject: string, error: unknown, undo: () => boolean): void {
     const errors: unknown[] = [error];
     if (undo()) {
       try {
         this.#changed();
       } catch (again) {
         errors.push(again);
       }
     }
     throwCollected(errors, `${subject}: more than one error on the way back from a change a listener threw at`);
   }
   ```

   `register()`: `try { this.#changed(); } catch (error) { this.#takeBack(subject, error, () => { if (this.#disposed || this.#targets.get(target.id) !== target) return false; this.#remove(target); return true; }); }` vor dem `return () => …`. `registerOccluders()`: ebenso, `undo` prüft `this.#disposed` und `entry.occluders.indexOf(list) < 0` (dann `false`), sonst `splice`, `this.#dropIfEmpty(stage, entry)`, `true`. Ein Listener, der selbst abgemeldet oder die Registry entsorgt hat, lässt nichts zurückzunehmen: der Fehler geht unverändert hinaus, kein zweiter Emit.
6. **Occluder-Matrizen einmal je Aufruf**, private Methode:

   ```ts
   // brings the world matrices of the visible occluders up to date, once per call that tests them:
   // they do not change between the targets of one call
   #updateOccluders(entry: StageEntry): void {
     for (const list of entry.occluders) {
       for (const root of list) if (visibleUp(root)) root.updateWorldMatrix(true, true);
     }
   }
   ```

   `#castOccluders()` verliert sein `root.updateWorldMatrix(true, true);` und behält `if (!visibleUp(root)) continue;`. Aufrufe: in `project()` im rechnenden Zweig direkt nach `if (this.#cacheHolds(…)) return cache.result;`; in `#pickStage()` nach dem erfolgreichen `#aim()` vor `#rayPass()`; in `#pickStageAsync()` nach dem `await` und dem erneuten `#aim()` vor `#rayPass()`. Allokationsfrei (`for…of` über Arrays wie in `#castOccluders`).
7. **`#pickStageAsync()` nach dem `await`**: den Eintrag neu holen — `const current = this.#stages.get(stage); if (current === undefined) return undefined;` — und `current` statt `entry!` für `#updateOccluders`, `#rayPass`, `#occluded`, die Target-Suche und `#tolerancePass` nehmen: während der GPU-Antwort kann der Eintrag abgeräumt oder neu angelegt worden sein.
8. **Pool kürzen**: im rechnenden Zweig von `project()` nach der Schleife `cache.pool.length = result.length;` mit Kommentar: die Slots hinter dem Ergebnis hielten Targets, die niemand liest, vielleicht abgemeldete; ein rechnender Aufruf, der mehr Targets findet, legt neue an, wie er anlegt, was der Raycaster anlegt.
9. **`isObject3D`**: `checkObjects` (`:807`) `objects.every(isObject3D)`, `checkTarget` (`:819`) `!isObject3D(anchor)`. Meldungen unverändert.
10. **TSDoc**: Klasse (`:152–166`) — »It holds a stage only while a target or occluders of it are registered.« und der Satz zum Emit um die Rücknahme ergänzt; `register()` (`:214–220`) und `registerOccluders()` (`:274–279`) — wirft ein Listener von `OnPickTargetsChanged` bei der Registrierung, ist sie zurückgenommen (die Listener hören das als eigene Änderung) und der Aufruf wirft den Fehler statt eine Funktion zu liefern, mehrere als `AggregateError`, der der Registrierung zuerst; `@throws` um diesen Fall ergänzen.

### 4. `events.ts`

1. Die neun Display-Interfaces heißen `IDisplayResize`, `IDisplayRenderFrame`, `IDisplayInit`, `IDisplayStart`, `IDisplayRestart`, `IDisplayPause`, `IDisplayDispose`, `IDisplayError`, `IDisplayFullscreenChange`, Rümpfe unverändert. Direkt darunter je ein Alias:

   ```ts
   /** @deprecated The listener interface of `OnDisplayResize` is {@link IDisplayResize}. */
   export type IOnDisplayResize = IDisplayResize;
   ```

2. Neu am Ende, mit `import type {PickRegistry} from './picking/PickRegistry.js';` oben:

   ```ts
   export interface IPickTargetsChanged {
     [OnPickTargetsChanged](registry: PickRegistry): void;
   }
   ```

3. Kopfkommentar (`:13–17`) um einen Satz: jedes Event hat ein Interface für ein Listener-Objekt, `I` und der Name der Konstante ohne `On` — `IDisplayResize` für `OnDisplayResize`.
4. TSDoc von `OnPickTargetsChanged` (`:318–323`): jeder Listener hört es, Fehler von Listenern erreichen den Aufrufer danach; eine Registrierung — `register()`, `registerOccluders()` —, bei der ein Listener wirft, wird zurückgenommen, was die Listener als eigene Änderung hören, und der Aufrufer bekommt den Fehler statt einer Funktion; `unregister()` und die zurückgegebenen Funktionen bleiben ausgeführt.

### 5. `ParticleEmitter.ts`

1. Modulkonstante wie `VertexObjectPool.ts:23–26`, mit derselben Begründung im Kommentar:

   ```ts
   // read once into a constant of this module, so the sort of a step never touches an imported binding:
   // a module runner that rewrites imports, as the one Vitest runs specs and benches in does, turns
   // every read of one into a property read on a module object
   const sortParticleOrder: typeof sortSlots = sortSlots;
   ```

   mit `import {sortSlots} from '../vertex-objects/sortSlots.js';`.
2. `readonly #order: Uint32Array` wird `#order: Uint32Array`; neu `#orderScratch: Uint32Array`, im Konstruktor `new Uint32Array(n)` neben `#order`. Kommentar `:140–146` nachziehen: die Reihenfolge des letzten Steps ist der Start des Sorts, `sortSlots()` mit seinem Scratch.
3. In `#sort()` ersetzt den Insertion Sort (`:695–705`):

   ```ts
   // stable, and about one pass for the order of the step before; n log n for any other
   const sorted = sortParticleOrder(keys, order, this.#orderScratch, n);
   if (sorted !== order) {
     this.#orderScratch = order;
     this.#order = sorted;
   }
   ```

   `#write()` liest `this.#order` nach `#sort()` (`:755`) und bleibt so. Kein `subarray()`, kein `set()` — beides legt an bzw. kopiert unnötig.
4. **TSDoc zur Kapazität**: Option `capacity` (`:26`) — Default `capacityOf(def)`, das einen Burst zur Zeit zählt; ein Emitter, der wieder feuert, solange die Partikel des letzten Bursts leben, braucht ein Vielfaches davon, eins je Burst, der zugleich lebt. `hold()` (`:273–277`) und `fire()` (`:291`) je einen Satz mit Verweis auf die Option `capacity`. Nicht in `capacityOf.ts` — dort steht es schon (`:24–26`).

### 6. Doku, Katalog, CHANGELOG

- `docs/stages.md`, »Pointing at things«, »Reference« (`:3321–3324`): der Rückbau von `register()`/`registerOccluders()` bei werfendem Listener; »Refused« (`:3326–3333`): ein Objekt einer anderen three-Kopie zählt über `isObject3D` als `Object3D`; »Ownership« (`:3334–3338`): die Registry hält eine Stage nur, solange ein Target oder Occluder darauf registriert ist, und bringt die Weltmatrizen der Occluder einmal je Aufruf auf Stand. »Events« (nach dem Absatz `:3496–3499`): ein Satz zum Namensschema der Listener-Interfaces mit `IStageResize`, `IDisplayRenderFrame`, `IPickTargetsChanged` als Beispiel.
- `docs/sprites.md`, »The capacity« (`:2284–2289`): `capacityOf(def)` zählt einen Burst zur Zeit; wer wieder feuert, solange die Partikel des letzten leben, setzt `capacity` auf `capacityOf(def)` mal die Bursts, die zugleich leben. »Sparks on a click« (`:2210–2238`): im `ts check`-Block `capacity: 4 * capacityOf(sparks)` (Import `capacityOf`) und ein Satz, dass Klicks schneller kommen können, als die Funken verglühen.
- `catalog/display/display.md` (`:16–30`) und `catalog/display/fullscreen.md` (`:13`): jedes `IOnDisplay…` an derselben Stelle durch den neuen Namen ersetzen. `catalog/plumbing.yaml`: neun Einträge, je `name: IOnDisplayResize` usw. und `reason: A deprecated alias of \`IDisplayResize\`, the listener interface of \`OnDisplayResize\`.` (Name je Eintrag angepasst). `catalog/stages/pick-targets.md` (`:6`): `IPickTargetsChanged` hinter `OnPickTargetsChanged`. `catalog/sprites/particles.md`, Variante »A burst on a click« (`:26–27`): Halbsatz, dass Klicks, die schneller kommen als die Funken verglühen, eine `capacity` von einem Vielfachen von `capacityOf(def)` brauchen.
- Proposals (gebaut, beschreiben den Stand): `proposals/pick-targets.md` §3.1 (`:148–149`, Occluder-Matrizen einmal je Aufruf), §5 Refusals (`:243`, `isObject3D`), §5 Ownership (`:252–258`, Stage wird losgelassen), letzter Absatz §5 (`:260–262`, Rücknahme der Registrierung statt »the change is made by then«); `proposals/particles.md` §5.4 (`:344–346`, `sortSlots()` statt Insertion Sort: etwa ein Durchgang für die Reihenfolge des letzten Frames, n log n nach `clearParticles()` oder einer Kamera, die sich umdreht); `proposals/display-fullscreen.md` (`:234`) `IDisplayFullscreenChange`.
- `CHANGELOG.md` unter `[Unreleased]`, neue Bullets, nichts Bestehendes umformuliert:
  - `### Added`: `add IDisplayResize, IDisplayRenderFrame, IDisplayInit, IDisplayStart, IDisplayRestart, IDisplayPause, IDisplayDispose, IDisplayError and IDisplayFullscreenChange` (Namen in Backticks), die Listener-Interfaces der Events eines `Display`, benannt wie jedes Listener-Interface der Library: `I` und die Konstante ohne `On`; `add IPickTargetsChanged, the listener interface of OnPickTargetsChanged`.
  - `### Deprecated` (neu, zwischen `### Changed` und `### Fixed`): `deprecate` die neun `IOnDisplay…`, jedes ein Alias des Interfaces seines Namens ohne `On` — `IOnDisplayResize` von `IDisplayResize` —, mit dem ein Listener-Objekt getypt wird.
  - `### Fixed`: (a) `PickRegistry#register()` und `#registerOccluders()` nehmen die Registrierung zurück, wenn ein Listener von `OnPickTargetsChanged` dabei wirft — Target bzw. Occluder sind wieder draußen, die Listener hören das als eigene Änderung, der Aufrufer bekommt den Fehler (den der Registrierung zuerst, die des Rückwegs danach als `AggregateError`) statt einer Funktion, die id ist wieder frei (see "Pointing at things" in `docs/stages.md`); (b) eine `PickRegistry` lässt eine Stage los, sobald ihr letztes Target und ihre letzten Occluder fort sind, und ein Target, das `project()` platziert hat, sobald es abgemeldet ist und `project()` neu gerechnet hat; (c) `PickRegistry` nimmt Anker, Hit-Objects und Occluder einer anderen three-Kopie, an `isObject3D` erkannt, wie `ParticleEmitter#origin`.
- Agentenpaket: `git grep -n -E "IOnDisplay|capacityOf|registerOccluders" packages/twopoint5d/skills` war in Zug 0 leer; nach den Änderungen noch einmal prüfen.

### 7. Verify

`pnpm run ci` grün; dazu die Bench-Mediane vor/nach (Schritt 1) und die rote Ausgabe von Schritt 2 im Report. Coverage-Schwellen `src/picking/**` 90/85/96/93 und `src/particles/**` 95/88/98/96 (`packages/twopoint5d/vite.config.ts:79–80`) halten; die Tests 3, 4 und 7 decken die Zweige von `#takeBack()` und der Occluder-Closure.

## Nebenbefunde aus Zug 0

Beide vorbestehend (geprüft mit `git show 5ae68bb9:<pfad>`), keine gemeinsame Ursache mit diesem Paket, deshalb in »Offene Befunde« des Plans, Urteil `→ Scope` nach der Scope-Regel »alles, jede Severity«:

- `packages/twopoint5d/src/stage/CameraFlight.ts:170–172` — eine lokale Kopie von `isObject3D` statt des Helfers `utils/isObject3D.ts`. Das Verhalten stimmt schon (Prüfung per Flag); es ist ein doppelter Helfer, also die Ursache von CONS-008 (Paket 10, »doppelte Helfer«), nicht die von CONS-004 hier (`instanceof` statt Flag).
- `packages/twopoint5d/src/picking/PickRegistry.ts:427` — three's `Raycaster#setFromCamera()` schreibt die Kamera nach `raycaster.camera`; die Registry hält so die zuletzt gezielte Kamera fest, auch nachdem ihre Stage abgeräumt ist, bis sie mit einer anderen zielt. Eigener Mechanismus (three's Raycaster-API, nicht die Buchhaltung der Stages, die RES-001 meint). Beim Beheben beachten: `@types/three` 0.187 deklariert `camera: Camera` ohne `null`, three setzt im Konstruktor `null`.

## Findings im Volltext

**RES-001 · medium · packages/twopoint5d/src/picking/PickRegistry.ts:247** (auch `:750`, `:576`) — Leere Stage-Einträge in `PickRegistry` beim Abmelden des letzten Targets entfernen
`unregister()` löscht nur das Target aus `#targets` und `entry.targets`; der `StageEntry` bleibt in `#stages`, solange die Registry lebt. Ebenso der `ProjectionCache`: `cache.camera` hält die Kamera, `cache.pool` hält über `slot.target` die zuletzt projizierten Targets samt Anchor, Hit-Objects und `FeatureSprites`, auch wenn sie längst abgemeldet sind. Wer pro Level oder Szene Stages anlegt, Targets registriert und wieder abmeldet, hält jede alte Stage (mit Kamera, Szene) im Registry-Map fest, bis `dispose()` läuft.
Beleg: `#stages` wird nur in `#entryOf` gesetzt und in `dispose()` geleert, nirgends `delete`
Empfehlung: In `unregister()` und im Unregister-Closure von `registerOccluders()` den Eintrag aus `#stages` löschen, sobald `targets` und `occluders` leer sind; zusätzlich beim Neuberechnen im `ProjectionCache` die ungenutzten Pool-Slots auf `target` leeren oder den Pool auf `result.length` kürzen.

**PERF-001 · medium · packages/twopoint5d/src/picking/PickRegistry.ts:529** (auch `:574`, `:495`, `:533`) — Weltmatrizen der Occluder einmal je `project()`-Aufruf aktualisieren, nicht je Target
`project()` ruft für jedes sichtbare Target `#seen()` auf, das über `#occluded()` `#castOccluders()` startet. Dort läuft für jede Occluder-Wurzel `root.updateWorldMatrix(true, true)` über den ganzen Teilbaum, dazu ein rekursives `raycast` jedes Meshes. Bei einer als Occluder angemeldeten ganzen Szene (die Doku nennt das ausdrücklich) kostet jede Kamerabewegung damit Targets × Knoten Matrixupdates, obwohl sich die Matrizen zwischen den Targets nicht ändern. `project()` ist laut Doku für den Aufruf pro Frame gedacht.
Beleg: `root.updateWorldMatrix(true, true); this.#castOccluder(root, into);`
Empfehlung: Die Matrizen der Occluder einmal am Anfang von `project()`, `pick()` und `pickAsync()` aktualisieren und `#castOccluders` ohne eigenes `updateWorldMatrix` laufen lassen. Mit 50 Targets und einer Szene von etwa 1000 Knoten vorher/nachher messen.

**BUG-016 · low · packages/twopoint5d/src/picking/PickRegistry.ts:238** (auch `:287`, `:777`) — Rückgabe-Handle von `register()` und `registerOccluders()` gegen werfende Listener absichern
Beide Methoden ändern den Zustand und rufen dann `#changed()`, das per `emitStrict` die Fehler der Listener von `OnPickTargetsChanged` wirft. Wirft ein Listener, kommt der Aufrufer nie zur `return () => …`-Zeile: er bekommt eine Exception, obwohl das Target registriert ist. Ein Retry scheitert dann mit »registered already«. Bei `registerOccluders()` gibt es gar keinen anderen Weg zurück (keine ID), der Occluder bleibt bis `dispose()` in der Liste und verdeckt weiter.
Empfehlung: Die Registrierung aus Sicht des Aufrufers atomar machen: wirft ein Listener in `#changed()`, den Eintrag wieder herausnehmen und den Fehler danach werfen — das Rückbau-Muster, das der `StageDirector` für seine Stack-Methoden nutzt. Dann bleibt weder ein Target ohne Handle noch ein Occluder ohne Weg zurück. Das Verhalten in der TSDoc von `register()` und `registerOccluders()` festhalten und je einen Spec mit werfendem `OnPickTargetsChanged`-Listener ergänzen. `PickRegistry` ist noch unveröffentlicht (`CHANGELOG.md`, Unreleased); im Repo verlässt sich kein Aufrufer und kein Spec auf das heutige Verhalten.

**CONS-004 · low · packages/twopoint5d/src/picking/PickRegistry.ts:807** (auch `:819`, `packages/twopoint5d/src/particles/ParticleEmitter.ts:249`) — Typprüfung per `instanceof Object3D` an die `isObject3D`-Helfer der Partikel angleichen
`ParticleEmitter` prüft `Object3D` per Eigenschaft über `isObject3D` (damit auch Instanzen einer zweiten three-Kopie durchgehen, wie `PanControl2D` es für DOM-Elemente begründet), `PickRegistry` prüft mit `instanceof Object3D`. Bei doppelt installiertem three (Monorepo, Peer-Konflikt) lehnt die Registry Anker und Hit-Objects ab, die der Emitter noch akzeptiert. Dasselbe Muster bei `sprites instanceof FeatureSprites` und `picker instanceof SpritePicker`.
Empfehlung: `isObject3D` aus `utils` auch in `checkObjects` und `checkTarget` verwenden.

**TYPE-003 · low · packages/twopoint5d/src/picking/PickRegistry.ts:317** (auch `:336`, `:351`, `:355`) — Casts `as never` und `as unknown as PickStage` im Director-Pfad der Registry ersetzen
`stage.maskOf(layer as never)` und `layer as unknown as PickStage` umgehen die Typprüfung, weil die Layer des Directors als `IStage` geführt werden, `PickStage` aber nur `camera` verlangt. Ändert sich die Signatur von `maskOf` oder `stack`, merkt der Compiler es nicht.
Empfehlung: `#layersOf` mit dem Layer-Typ des Directors (`IStage`) typisieren und `PickStage` als strukturell passenden Typ nutzen (`IStage` hat `camera`), dann entfallen beide Casts.

**CONS-009 · low · packages/twopoint5d/src/events.ts:33** (auch `:84`, `:324`) — Interface-Namen der Events vereinheitlichen und `OnPickTargetsChanged` ein Interface geben
Display-Events heißen `IOnDisplayResize` (Präfix `IOn`), Stage-Events `IStageAdded`/`IStageResize`/`IStageDispose` (Präfix `I`), Canvas2D `ICanvas2DStageResize`, Pan `IPanControl2DUpdate`. `OnPickTargetsChanged` ist die einzige Konstante ohne Listener-Interface. Wer ein Listener-Objekt typisieren will, muss die Schreibweise je Feature raten; die Namen sind öffentliche API.
Empfehlung: Ein Schema wählen (empfohlen: `I` + Konstantenname ohne `On`, also `IDisplayResize`) und die abweichenden Display-Interfaces als Alias mit `@deprecated` behalten; `IPickTargetsChanged` ergänzen.

**PERF-005 · low · packages/twopoint5d/src/particles/ParticleEmitter.ts:696** — Insertion Sort in `#sort` gegen Worst-Case O(n²) absichern
Die Tiefensortierung der Partikel ist ein Insertion Sort, der vom Reihenfolge-Ergebnis des letzten Steps ausgeht. Das ist schnell, solange sich die Tiefenordnung kaum ändert. Nach `clearParticles()` (`#ordered = 0`), nach einem Schritt ohne Kamera, bei schnellem Kameraschwenk oder bewegtem Emitter ist die Eingabe beliebig durchmischt, und die Schleife kostet bis zu n²/2 Vergleiche je Frame. Bei einer Kapazität von einigen tausend Partikeln (rate × lifeMax) sind das zweistellige Millionen Operationen im Frame-Budget.
Beleg: `while (m >= 0 && keys[order[m]!]! > key) { order[m + 1] = order[m]!; m-- }`
Empfehlung: Ab einer Schwelle der Verschiebeweite (oder bei `#ordered === 0`) auf einen typed-array-tauglichen Sort mit n log n wechseln, etwa `Uint32Array.prototype.sort` über einen Index-Key-Vergleich; den Insertion Sort als schnellen Pfad behalten. Vorher mit einem Benchmark bei capacity ≈ 5000 messen.

**API-003 · low · packages/twopoint5d/src/particles/capacityOf.ts:11** (auch `ParticleEmitter.ts:288`, `:568`) — Standardkapazität für wiederholt gefeuerte Bursts dokumentieren oder erweitern
`capacityOf` rechnet für `burst` nur `def.count`, also einen Burst zugleich. `hold(false)` gefolgt von `hold(true)` oder wiederholtes `fire()` startet aber einen neuen Burst, solange Partikel des vorigen noch leben (lifeMax > Abstand der Auslösungen). Dann ist die Standardkapazität zu klein: `#claim()` verwirft die Partikel und warnt einmalig auf der Konsole. Die Annahme »one burst at a time« steht nur im JSDoc von `capacityOf`, nicht an `fire()`/`hold()` oder in `ParticleEmitterOptions.capacity`.
Empfehlung: Den Hinweis an `fire()`, `hold()` und `capacity` ergänzen (bei mehrfach auslösbaren Bursts `capacity` ein Vielfaches von `count` setzen), oder den Burst-Fall mit einem Faktor für überlappende Auslösungen großzügiger rechnen.
