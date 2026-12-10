# Paket 8 — Vertex Objects, Sprites und Eingabeprüfung

Gehört zu `./remediation-plan.md`. Dort stehen Marke, Hash und der Stand des
Laufs, hier die Einzelheiten dieses Pakets. Bei Widerspruch gilt der Plan.

- Findings: BUG-022 (low), BUG-008 (low), READ-001 (low), RES-002 (low), BUILD-001 (low), BUG-018 (low) · dazu Nebenbefund gleicher Ursache wie BUG-022, in Zug 0 aufgenommen: `packages/twopoint5d/src/stage/CameraRig.ts:914–919` — `CameraRig#precompile()` prüft den Renderer nur auf `isWebGLRenderer`; mit `undefined` endet der Aufruf in `precompiling.set(undefined, …)` mit »Invalid value used as weak map key« statt einer Ablehnung, die den Aufruf nennt (low, vorbestehend: `git show 5ae68bb9:packages/twopoint5d/src/stage/CameraRig.ts`, Z. 903–908)
- Ziel: Deskriptoren, Posen, Precompile und Chunk-Maße werden vor dem ersten Zugriff geprüft, autoTouch wirkt je Route, Route-Freigabe läuft über einen Durchlauf, `grow` hat eine Obergrenze, `Float16Array` ist als `lib`-Anforderung dokumentiert und `unwrap()` hält seine Signatur.
- Modell: stärkste Stufe — vier Module, ein allokationsfreier Hot Path (`readPose()`), eine neue Option der öffentlichen API
- Effort: medium — Werte, Meldungen und Schritte stehen unten; `high` triebe zu Verbesserungen außerhalb des Plans
- Dateien (alle Pfade unter `packages/twopoint5d/`, außer wo anders angegeben):
  - `src/vertex-objects/createTypedArray.ts`, `VertexAttributeDescriptor.ts`, `VertexObjectDescriptor.ts`, `GeometryRoutes.ts`, `GeometryAttributeSlots.ts`, `types.ts`, `README.md`; Specs `VertexObjectDescriptor.spec.ts`, `VertexAttributeDescriptor.spec.ts`, `InstancedVertexObjectGeometry.spec.ts`
  - `src/stage/cameraPose.ts`, `StageDirector.ts`, `CameraRig.ts`, neu `checkPrecompileRenderer.ts`; Specs `cameraPose.spec.ts`, `StageDirector.spec.ts`, `CameraRig.spec.ts`, `hot-path-allocations.camera-rig.spec.ts`
  - `src/map2d/chunk-quad-tree/DataIdsChunk2D.ts` samt `DataIdsChunk2D.spec.ts`
  - `src/sprites/FeatureSprites/FeatureSprites.ts`, `FeatureSpritesGeometry.ts`, `src/sprites/SpritePicker.ts`; Spec `src/sprites/FeatureSprites/FeatureSprites.grow.spec.ts`
  - `src/testing/spriteGraph.ts` samt `spriteGraph.spec.ts`
  - `docs/sprites.md`, `docs/stages.md`, `docs/map2d.md`, `docs/proposals/growing-capacity.md`, `docs/proposals/camera-rig.md`, `catalog/sprites/feature-sprites.md`, `README-pkg.md`, `CHANGELOG.md`; im Repo-Root `README.md`
- Vorgehen: neun Schritte, siehe »Vorgehen im Einzelnen« unten. Bei jedem Korrektheitsfehler zuerst der Regressionstest, rot sehen, dann der Fix; der rote Lauf gehört in den Report.
- Verify: `pnpm run ci`
- Commit (Betreff und Rumpf):

  ```
  fix!: check vertex attribute, pose, precompile and chunk input where it is taken, upload autoTouch buffers per route, and bound a growing sprite pool

  A vertex attribute refuses a type or a usage it does not know, a camera pose refuses an array
  and an object that names none of position, look and zoom, both precompile() calls refuse a
  renderer that is no WebGPURenderer, and a DataIdsChunk2D refuses a width or a height that is
  no whole number of 0 or more. Each route of a geometry uploads on every update() only the
  buffers of its own attributes with autoTouch. A FeatureSprites under grow stops at
  maxCapacity, 2^24 by default. The two ways a geometry gives up a route share one walk over
  its slots, the package readme names the lib Float16Array needs, and the unwrap() of the
  sprite graph specs refuses no node with a message of its own.
  ```

- Verlauf:
  - 2026-12-10 Zug 0: Detailplan steht · BUG-022 unverändert, `StageDirector#precompile()` nach `StageDirector.ts:1317–1325` verschoben (Paket 3 und 7), dazu `CameraRig#precompile()` als Nebenbefund gleicher Ursache aufgenommen · BUG-008 unverändert, `#getAutoTouchBuffers()` jetzt `GeometryRoutes.ts:415–440` · READ-001 unverändert (`GeometryAttributeSlots.ts:94`, `:128`) · RES-002 unverändert (`FeatureSprites.ts:450`) · BUILD-001 unverändert (`types.ts:12`, Root-`tsconfig.json:24`) · BUG-018 unverändert (`spriteGraph.ts:8`, `:17`) · Folge aus Paket 7 (`Canvas2DStage.ts:291`) als Symptom in Nachtragspaket 12 · neuer Nebenbefund `selectBuffers.ts:6–8` nach »Offene Befunde« · Modell stärkste Stufe, Effort medium
  - 2026-12-10 Zug 1: Implementierer beauftragt (opus, effort medium), Brief `paket-8.impl-0.brief.txt`, Report nach `paket-8.impl-0.json`
  - 2026-12-10 Zug 2: Report FERTIG, 35 Dateien geändert, neu `src/stage/checkPrecompileRenderer.ts`, Arbeitsbaum schmutzig, rote Läufe je Teil belegt, Folge gemeldet: `docs/proposals/growing-capacity.md:37–47`, `:130–137` ohne `maxCapacity` · Verify `pnpm run ci` exit=0 (`paket-8.verify.log`)
  - 2026-12-10 Zug 3: Reviewer (opus, medium) nicht freigegeben — alle Findings behoben, 3 wichtig (`growing-capacity.md` §2.1 und §2.5 ohne `maxCapacity`, `defineSprite.ts:216` »rule 9«), 4 klein · Diff `paket-8.diff`
  - 2026-12-10 Zug 4 Runde 1: offen 3 wichtig + klein 1–3 (Umbruch, Spec-Kommentar) → derselbe Implementierer per Resume, Report nach `paket-8.impl-1.json`
  - 2026-12-10 Zug 4 Runde 1 zurück: FERTIG, alle 6 erledigt (`growing-capacity.md`, `defineSprite.ts:215`, `cameraPose.ts`, `stages.md`, `sprites.md`, `FeatureSprites.grow.spec.ts:270`), gemeldet klein: `docs/map2d.md:199–200` Überlänge · Verify `pnpm run ci` exit=0 (`paket-8.verify-1.log`) · Reviewer Runde 1 (opus, medium): freigegeben, 5 von 6 erledigt, Befund 5 halb (`docs/stages.md:2006` neue Überlänge, klein) · Diff `paket-8.diff-1`
  - 2026-12-10 Zug 5: Commit 7d97e866, 37 Dateien, Verify `paket-8.verify-1.log` exit=0

## Abgleich (Zug 0, 2026-12-10)

Die Quellen unter `src/vertex-objects/`, `src/sprites/`, `src/map2d/` und `src/testing/spriteGraph.ts` sind seit `5ae68bb9` unberührt (nur Specs in `0d49ebd7`, `src/testing/adaptiveResolutionRound.ts` in `4bed7f56`). `src/stage/cameraPose.ts` und `cameraTarget.ts` ebenso; `StageDirector.ts` und `CameraRig.ts` haben Paket 3 und 7 bewegt.

| Finding | Fundstelle jetzt | Urteil |
| --- | --- | --- |
| BUG-022 | `src/vertex-objects/VertexObjectDescriptor.ts:155–205` (`#validate()`, kein Check auf `type`/`usage`), `toDrawUsage.ts:10–11` (`default: return StaticDrawUsage`), `VertexAttributeDescriptor.ts:15–20`, `:59` (`LAYOUT_OF_ONE_VALUE[declared]` liest über `Object.prototype`); `src/stage/cameraPose.ts:100–108` (Array und Objekt ohne bekannten Schlüssel gehen als leere Pose durch), `cameraTarget.ts:25` (`kindOfTarget()` schickt alles Übrige an `readPose()`); `src/stage/StageDirector.ts:1323–1325` (nur `isWebGLRenderer`, Audit nannte `:1296`); `src/map2d/chunk-quad-tree/DataIdsChunk2D.ts:43–65` (nur `ids.length !== width * height`) | unverändert, eine Stelle verschoben |
| BUG-008 | `src/vertex-objects/GeometryRoutes.ts:415–440` — die Namensliste wird über alle Routen gesammelt (`:419–425`) und dann von jeder Route aufgelöst (`:432`); `selectAttributes.ts:9–15` | unverändert |
| READ-001 | `src/vertex-objects/GeometryAttributeSlots.ts:94–120` (`releaseRoute()`) und `:128–150` (`withdrawRoute()`), dieselbe Schleife | unverändert |
| RES-002 | `src/sprites/FeatureSprites/FeatureSprites.ts:432` (`createSprite()` wächst ohne Grenze), `:450` (`const larger = Math.max(2 * capacity, 1)`); `SpritePicker.ts:79` (`MAX_SPRITES_PER_MESH = 2 ** 24`) | unverändert |
| BUILD-001 | `src/vertex-objects/types.ts:9–19` (`TypedArray` nennt `Float16Array`), Root-`tsconfig.json:24` (`lib` mit `ESNext.Float16`), `src/vertex-objects/public-api.ts:15`; `README-pkg.md:11–13` und Root-`README.md:100–105` nennen die Anforderung nicht | unverändert |
| BUG-018 | `src/testing/spriteGraph.ts:8–11` (`unwrap()` liest `isVarNode` ohne Null-Check), `:17` (`operatorOf()` erbt es) | unverändert |

**Triage der offenen Folgen** — einzige offene `Folgen:`-Zeile ist die von Paket 7: `src/stage/Canvas2DStage.ts:291` ruft `stageRenderer.resize(width, height)` ohne Pixel Ratio; seit `StageRendererTargets` die Ratio des `StageRenderer` liest (Paket 7) statt `renderer.getPixelRatio()` (`git show 5ae68bb9:…/StageRendererTargets.ts`, Z. 112, 225), bekommt eine Pipeline auf dem `stageRenderer` eines `Canvas2DStage` unter HiDPI Targets mit Ratio 1. Einordnung **Symptom**: Hätte Paket 7 jeden Host, der `StageRenderer#resize()` ruft, die Ratio übergeben lassen, gäbe es den Eintrag nicht. Paket 7 ist committet, also ein Nachtragspaket (12) mit `Folge von: Paket 7`. Alle übrigen Aufrufer von `StageRenderer#resize()` in Library, Lookbook und Guides geben die Ratio schon mit (grep über `src/`, `apps/lookbook/src/`, `docs/`, `catalog/`, `skills/`); ohne Ratio rufen nur `Canvas2DStage#setContainerSize()` und dessen zwei Aufrufer `apps/lookbook/src/pages/lookbook/demos/quadtree-playground.astro:40` und `docs/stages.md:3104`.

**Offene Befunde mit derselben Ursache** — keiner. `FeatureSprites.spec.ts:729`, `:738` (irreführender Spy-Name) liegt in einer Datei dieses Bereichs, hat aber eine andere Ursache und bleibt in der Queue.

**Neu in Zug 0:**
- `CameraRig.ts:914–919` — dieselbe Lücke wie `StageDirector#precompile()`, gleiche Ursache, gleicher Fix: ins Paket.
- `src/vertex-objects/selectBuffers.ts:6–8` — `touch()`/`touchBuffers()` der Geometrien nehmen jeden Schlüssel eines Usage-Objekts: `selectBuffers()` läuft über die Schlüssel des Aufrufers und `toDrawUsage()` macht einen unbekannten zu `StaticDrawUsage`; `GeometryRoutes#usageSelectionOf()` (`:382–408`) cacht das Ergebnis unter dem Schlüssel der drei bekannten Flags. Nicht ins Paket: `touch()` prüft seine Argumente überhaupt nicht (ein unbekannter Attributname wählt ebenso still nichts, `GeometryRoutes.ts:357–375`), und ob und wie ein Aufruf auf diesem Pfad ablehnt, ist eine eigene Entscheidung, keine Fortsetzung der vier Prüfungen hier. → »Offene Befunde«, `→ Scope`.

## Entscheidungen in Zug 0

- **BUG-022, Descriptor:** Die Meldung nennt das Attribut und den abgelehnten Wert, nicht den Puffer — Abweichung von der Empfehlung (»mit Attribut- und Puffername«): Der Default-`bufferName` wird aus `usage` und `type` gebildet (`VertexAttributeDescriptor.ts:96`) und wiederholte für einen unbekannten Wert nur diesen. `LAYOUT_OF_ONE_VALUE` wird eine `Map` statt eines Objekts mit `Object.hasOwn`-Lookup: Eine `Map` hat keinen Prototyp, über den ein Name wie `'constructor'` etwas findet, und braucht keine Prüfung an der Leseseite.
- **BUG-022, `toDrawUsage()`:** bleibt unverändert. Nach der Descriptor-Prüfung erreicht sein `default`-Zweig vom Descriptor aus nur noch `'static'`; den zweiten Weg (`touch()` mit unbekanntem Schlüssel) führt »Offene Befunde«.
- **BUG-022, Pose:** Geprüft wird, wie empfohlen, nur ein Array und ein Objekt, das keinen der drei Schlüssel trägt, aber andere eigene; ein Objekt mit `position`, `look` oder `zoom` und weiteren Schlüsseln bleibt erlaubt (JSON-Inhalte eines Tracks dürfen mehr tragen). Die Schlüsselschleife läuft nur, wenn alle drei Felder `undefined` sind: eine Pose mit einem davon, der Fall jedes Frames, bleibt so schnell wie jetzt.
- **BUG-022, precompile:** Ein gemeinsamer, nicht exportierter Helfer für beide `precompile()`, der auch die bestehende `WebGLRenderer`-Ablehnung übernimmt — zwei gleiche Prüfungen mit derselben Meldung an zwei Stellen sind genau das, was AGENTS.md mit »in the same words« meint.
- **BUG-022, `DataIdsChunk2D`:** Prüfung im Konstruktor direkt nach `super(data)` (TypeScript verlangt `super()` zuerst, die Klasse hat private Felder); die Basisklasse `DataChunk2D` bleibt ohne Prüfung — sie ist ein allgemeines AABB, für das gebrochene Maße zulässig sind.
- **READ-001:** Statt eines Callbacks gibt die gemeinsame private Methode die Liste zurück, die `releaseRoute()` ohnehin liefert; `withdrawRoute()` liest daraus, welche Slots leer wurden. Sie trägt je Slot genau das, was beide brauchen — ein Callback wäre eine zweite Form derselben Information.
- **RES-002:** nach der Entscheidung im Plan (`maxCapacity`, Default 2^24, darüber Warnung und `undefined`). Dazu entschieden: `Infinity` hebt die Grenze auf (`assertWholeNumberOrInfinity`, wie jede Grenze der Library, die `Infinity` abschaltet) — das ist der Ausweg für die offene Frage des Audits nach legitimen Pools über 16,7 Mio. Sprites. `maxCapacity` ohne `grow: true` wird abgelehnt (eine Option ohne Wirkung wäre still übergangen, AGENTS.md »Invalid input is refused«), ebenso eine Startkapazität über der Grenze. Die Konstante zieht aus `SpritePicker.ts` nach `FeatureSprites.ts`, weil `SpritePicker` dieses Modul schon importiert und der umgekehrte Import einen Zyklus bildete. Kein BREAKING-Vermerk: Die neue Grenze liegt dort, wo der Picker ohnehin aufhört.
- **BUILD-001:** nur Dokumentation (README des Pakets, Root-README, TSDoc von `TypedArray`). Der optionale zweite Teil der Empfehlung — Typecheck gegen `dist/` ohne `ESNext.Float16` und ohne `skipLibCheck` — entfällt: Ohne `skipLibCheck` prüfte er auch die Deklarationen von `@types/three`, die die Library nicht in der Hand hat, und er würde genau am dokumentierten Fehler scheitern. Belegt in Zug 0: TypeScript 6.0.3 (`apps/lookbook/node_modules/typescript`) bildet `esnext.float16` und `es2025.float16` auf `lib.es2025.float16.d.ts` ab, und `lib.es2025.d.ts` referenziert `es2025.float16`; die Root-Config nutzt `ESNext.Float16` mit TypeScript 7.0.2.
- **BUG-018:** Die Signatur bleibt `Node | null | undefined`, `unwrap()` wirft für `null`/`undefined` einen `TypeError` mit eigener Meldung — die zweite Option der Empfehlung. Die erste (`null | undefined` aus der Signatur nehmen) zwänge 27 Aufrufer, die einen möglicherweise fehlenden Knoten weiterreichen, zu Casts, und genau dort soll die lesbare Meldung entstehen.
- **Browser-Tests:** keine. BUG-008 ändert, welche Puffer `update()` als geändert markiert — sichtbar an `version` auf der CPU, nicht an Pixeln, denn derselbe unveränderte Inhalt wird hochgeladen. RES-002 ist Logik vor jedem Upload. Beides prüfen Vitest-Specs.

## Vorgehen im Einzelnen

Vor dem ersten Edit `AGENTS.md` im Repo-Root lesen (Fehlermeldungen: Subjekt, `describeValue()`, die `assert*`-Helfer; »Invalid input is refused«; Hot Paths und `pnpm test:allocations`). Alle Kommentare, TSDoc, Doku und Meldungen auf Englisch, ohne Rückblick auf den Vorzustand, ohne Finding-IDs.

### Schritt 1 — Descriptor prüft `type` und `usage` (BUG-022, Teil 1)

1. `src/vertex-objects/createTypedArray.ts`: exportiere (nicht über `public-api.ts`)
   ```ts
   /** The data types, in the order of the table above — the keys of {@link typedArrayOf}. */
   export const VERTEX_ATTRIBUTE_DATA_TYPES: readonly VertexAttributeDataType[] = Object.freeze(
     Object.keys(TYPED_ARRAY_OF) as VertexAttributeDataType[],
   );
   ```
   `typedArrayOf()` bleibt, wie es ist.
2. `src/vertex-objects/VertexAttributeDescriptor.ts:15–20`: `LAYOUT_OF_ONE_VALUE` wird `const LAYOUT_OF_ONE_VALUE: ReadonlyMap<VertexAttributeDataType, VertexAttributeDataType> = new Map([['int8', 'int32'], ['int16', 'int32'], ['uint8', 'uint32'], ['uint16', 'uint32']]);`, der Kommentar darüber bleibt. `dataType` (`:59`) liest `return LAYOUT_OF_ONE_VALUE.get(declared) ?? declared;`.
3. `src/vertex-objects/VertexObjectDescriptor.ts` `#validate()`: direkt nach dem `vertexCount`-Check (`:157`) eine Schleife über `this.attributes.values()`, die die rohe Beschreibung liest (`this.description.attributes[attr.name]`, gecastet auf `{type?: unknown; usage?: unknown}`), und je Attribut:

   ```ts
   if (raw.type !== undefined && !(VERTEX_ATTRIBUTE_DATA_TYPES as readonly unknown[]).includes(raw.type)) {
     throw new TypeError(
       `VertexObjectDescriptor: attribute ${describeValue(attr.name)} has the type ${describeValue(raw.type)}, which is none of ${VERTEX_ATTRIBUTE_DATA_TYPES.join(', ')}`,
     );
   }
   if (raw.usage !== undefined && raw.usage !== 'static' && raw.usage !== 'dynamic' && raw.usage !== 'stream') {
     throw new TypeError(
       `VertexObjectDescriptor: attribute ${describeValue(attr.name)} has the usage ${describeValue(raw.usage)}, which is none of static, dynamic and stream`,
     );
   }
   ```

   `null` ist weder `undefined` noch ein erlaubter Wert und wird damit abgelehnt.
4. TSDoc des Konstruktors (`:111–136`): neue Regel 2 »every attribute that declares a `type` declares one of the `VertexAttributeDataType`s, and one that declares a `usage` declares `'static'`, `'dynamic'` or `'stream'` (`TypeError`)«; die bisherigen Regeln 2–9 werden 3–10, und im `@throws`-Satz wird aus »For the rules 4 to 6« »For the rules 5 to 7«.
5. `src/vertex-objects/README.md`: in der Liste der Optionen eines Attributs (`:47–51`) hinter dem `usage`-Punkt ein Satz auf Höhe der Liste: »Any other `type` or `usage` is refused with a `TypeError` that names the attribute.«
6. Regressionstests, rot vor dem Fix:
   - `VertexObjectDescriptor.spec.ts`: `{attributes: {a: {size: 2, type: 'float128'}}}`, `{attributes: {a: {size: 1, type: 'constructor'}}}`, `{attributes: {a: {size: 2, usage: 'often'}}}`, `{attributes: {a: {size: 2, usage: 'constructor'}}}` — je `TypeError` mit der Meldung oben (Werte per Cast auf `never` übergeben, kein `any`).
   - `VertexAttributeDescriptor.spec.ts`: `new VertexAttributeDescriptor('a', {type: 'constructor' as never, size: 1}).dataType` ist `'constructor'` (vor dem Fix die Funktion `Object`).

### Schritt 2 — Pose ohne bekannten Schlüssel (BUG-022, Teil 2)

1. `src/stage/cameraPose.ts` `readPose()` (`:100–108`):
   - Die bestehende Prüfung `typeof pose !== 'object' || pose === null` lehnt zusätzlich `Array.isArray(pose)` ab, mit derselben Meldung (`${subject}: ${path ?? 'target'} must be a CameraPose, a camera, a projection or an Object3D, got ${describeValue(pose)}`).
   - Nach `const {position, look, zoom} = pose as CameraPose;`: nur wenn `position === undefined && look === undefined && zoom === undefined`, eine `for (const key in pose)`-Schleife; der erste Schlüssel mit `Object.hasOwn(pose, key)`, der weder `'position'` noch `'look'` noch `'zoom'` ist, ruft einen neuen Helfer neben den anderen `refuse*`-Funktionen:
     ```ts
     function refuseShape(subject: string, pose: unknown, path: string | undefined): never {
       throw new TypeError(
         `${subject}: ${path ?? 'target'} names none of position, look and zoom, the keys of a CameraPose, and is no camera, projection or Object3D, got ${describeValue(pose)}`,
       );
     }
     ```
   - `{}` und `{position: undefined}` bleiben die Ruhepose. Kein `Object.keys()` (allokiert).
2. TSDoc: `readPose()` nennt in seiner Aufzählung zusätzlich »an array, an object that has keys but none of `position`, `look` and `zoom`«; `CameraPose` (`:3–16`) bekommt hinter »so `{}` is that placement, pixel-exact.« den Satz »An object with keys of which none is `position`, `look` or `zoom` — a typo such as `postion`, a `Vector3` — is refused, as an array is.«
3. Doku: `docs/stages.md:1226` — in der Ablehnungsliste des `CameraRig` hinter »a pose with a number that is not finite,« einfügen: »a pose that is an array or whose keys name none of `position`, `look` and `zoom`,«. `docs/proposals/camera-rig.md` §3.9 (`:548–549`) — hinter »a pose or an `offset` with a non-finite number;« einfügen: »a pose that is an array or names none of `position`, `look` and `zoom` but other keys;«.
4. Regressionstests, rot vor dem Fix, in `cameraPose.spec.ts`: `[10, 5]`, `{postion: [10, 5]}` und `new Vector3(1, 2, 3)` werfen `TypeError` mit der jeweiligen Meldung; mit `path` `'keys[1].shot'` nennt die Meldung `keys[1].shot`; `{}` und `{position: undefined}` lesen die Ruhepose (`hasPosition: false`, `zoom: 1`).
5. Allokation: in `src/stage/hot-path-allocations.camera-rig.spec.ts` hinter den beiden `jump()`-Fällen (`:139`, `:165`) ein Fall `jump() with a pose without position, look and zoom the caller keeps allocates nothing` — ein `const pose = {}`, im Round jedes Mal an `rig.jump(pose)` übergeben, gebaut wie die beiden Fälle davor. Er muss grün laufen (`pnpm test:allocations`, ganze Datei, nie mit `-t`). Allokiert V8 in der `for…in`-Schleife, ist das `BLOCKIERT` mit der Messung im Report — kein Ausweichen auf `Object.keys()`.

### Schritt 3 — Renderer von `precompile()` (BUG-022, Teil 3, und `CameraRig#precompile()`)

1. Neu `src/stage/checkPrecompileRenderer.ts` (nicht in `public-api.ts`):
   ```ts
   /**
    * Throws what `subject` refuses as the renderer of a precompile: a `WebGLRenderer`, and anything
    * else that is no `WebGPURenderer` — `undefined` among them —, each with a `TypeError`.
    * @internal
    */
   export function checkPrecompileRenderer(subject: string, renderer: unknown): asserts renderer is WebGPURenderer
   ```
   - zuerst `isWebGLRenderer(renderer)` (aus `../display/isWebGLRenderer.js`; dessen Parametertyp `object | null | undefined` per Cast bedienen) → `TypeError` mit dem bestehenden Text `${subject}: a WebGLRenderer is not supported — compile with a WebGPURenderer`
   - dann: kein Objekt, `null`, oder `compileAsync` bzw. `init` keine Funktion → `TypeError` `${subject}: renderer must be a WebGPURenderer, got ${describeValue(renderer)}`
2. `src/stage/StageDirector.ts:1323–1325` und `src/stage/CameraRig.ts:917–919`: den `isWebGLRenderer`-Block durch `checkPrecompileRenderer(subject, renderer);` ersetzen, an derselben Stelle (Director: vor `parseShapes()`, Rig: nach `#assertAlive(subject)`). Den dann ungenutzten Import `isWebGLRenderer` in beiden Dateien entfernen (`StageDirector.ts:4`, `CameraRig.ts:12`; beide Dateien nutzen ihn sonst nicht).
3. TSDoc: `StageDirector#precompile()` (`:1280–1316`) bekommt den Satz »A `renderer` that is no `WebGPURenderer` — a `WebGLRenderer`, `undefined` — is refused with a `TypeError` before the shapes are read.«; in `CameraRig#precompile()` (`:910`) wird die `@throws`-Zeile zu

   ```ts
    * @throws {TypeError} for a `WebGLRenderer` and for anything else that is no `WebGPURenderer`, as a rejection.
   ```
4. Doku `docs/stages.md:687` — »rejects a `WebGLRenderer`« → »rejects a `WebGLRenderer`, and anything else that is no `WebGPURenderer`, with a `TypeError`«; `docs/stages.md:2001` — denselben Zusatz an »a `WebGLRenderer` rejects the …« anfügen, im Satzbau der Stelle.
5. Regressionstests, rot vor dem Fix (die Meldung fehlt vorher): `StageDirector.spec.ts` im `describe('precompile()')` (`:575`) — `precompile(undefined as never, [])` und `precompile({} as never, [])` rejecten mit `TypeError` `StageDirector#precompile(): renderer must be a WebGPURenderer, got …`; `CameraRig.spec.ts` im `describe('precompile()')` (`:2627`) — `rig.precompile(undefined as never)` rejectet mit `TypeError` `CameraRig#precompile(): renderer must be a WebGPURenderer, got undefined`. Die bestehenden WebGL-Fälle bleiben grün.

### Schritt 4 — Maße eines `DataIdsChunk2D` (BUG-022, Teil 4)

1. `src/map2d/chunk-quad-tree/DataIdsChunk2D.ts:44–46`: `this.#width = assertWholeNumber(data.width, 'DataIdsChunk2D', 'width', 0);` und `this.#height = assertWholeNumber(data.height, 'DataIdsChunk2D', 'height', 0);` (Helfer aus `../../utils/assertWholeNumber.js`), direkt nach `super(data)` und vor der Verzweigung nach `uint32Arr`.
2. Klassen-TSDoc (`:15–29`): hinter »Either way it holds exactly `width × height` ids, row by row.« den Satz »`width` and `height` are whole numbers of 0 or more; another value is refused with a `RangeError` as the chunk is built.«
3. `docs/map2d.md:199`: vor »A base64 string is decoded on the first read …« den Satz »A `width` or a `height` that is no whole number of 0 or more is refused with a `RangeError` as the chunk is built.«
4. Regressionstests, rot vor dem Fix, in `DataIdsChunk2D.spec.ts`: `{x: 0, y: 0, width: 2.5, height: 2, uint32Arr: new Uint32Array(5)}`, `{x: 0, y: 0, width: -1, height: 0, uint32Arr: new Uint32Array(0)}`, `{x: 0, y: 0, width: Number.NaN, height: 2, data: ''}` — je `RangeError` `DataIdsChunk2D: width must be a whole number of 0 or more, got …`.

### Schritt 5 — autoTouch je Route (BUG-008)

1. `src/vertex-objects/GeometryRoutes.ts:411–440` `#getAutoTouchBuffers()`: je Route die Namen aus `route.pool.descriptor.attributes.values()` mit `autoTouch` sammeln und `selectAttributes(route.pool, route.buffers, names)` nur für diese Route auflösen; die Gesamtliste über alle Routen entfällt. TSDoc: »The buffers behind the attributes that carry `autoTouch`, each route resolving the attributes of its own pool alone — a name another route marks for `autoTouch` does not reach the buffer of this one. The selection changes only when a route is added or given up.« Der Kommentar `:427–428` geht in diesem Satz auf.
2. Regressionstest, rot vor dem Fix, in `InstancedVertexObjectGeometry.spec.ts`: eine Geometrie, deren Base-Beschreibung ein Attribut `tint: {size: 4}` (static, ohne `autoTouch`) und deren Instanced-Beschreibung ein Attribut `tint: {size: 4, usage: 'dynamic'}` trägt; je ein Objekt im Base- und im Instanced-Pool anlegen (sonst überspringt der erste Upload die Base-Route, `GeometryRoutes.ts:270–273`), `update()` (lädt die statischen Puffer einmal), `version` des Base-Puffers `geometry.baseBuffers.get('static_float32')` merken, `update()` erneut — die `version` des Base-Puffers ist unverändert, die des Instanced-Puffers `dynamic_float32` gestiegen. Testname: `an attribute without autoTouch uploads on no update() where the other route carries an attribute of its name with autoTouch`.
3. CHANGELOG `### Fixed`: »An instanced geometry whose base and instanced pool both carry an attribute of one name uploads the buffer of the one without `autoTouch` only when it is touched, no longer on every `update()`.« — Formulierung nach dem Skill; »no longer« ist im CHANGELOG zulässig, im Code und Guide nicht.

### Schritt 6 — ein Durchlauf für Freigabe und Rückzug (READ-001)

1. `src/vertex-objects/GeometryAttributeSlots.ts`: neue private Methode `#giveUp(geometry: BufferGeometry, route: AttributeRoute): ReleasedSlot[]` mit dem Rumpf von `releaseRoute()` (`:95–119`), unverändert. `releaseRoute()` wird `return this.#giveUp(geometry, route);` (TSDoc bleibt). `withdrawRoute()` (TSDoc bleibt) wird:
   ```ts
   for (const {attrName, vacated} of this.#giveUp(geometry, route)) {
     // a slot no claim is left on is forgotten as if it had never been held; the claim underneath
     // a slot that fell back keeps its name held: it was there before the attempt
     if (vacated !== undefined) this.#everHeld.delete(attrName);
   }
   ```
2. Kein neuer Test (Verhalten unverändert): `GeometryAttributeSlots.spec.ts` hält `withdrawRoute()`, die Geometrie-Specs halten `releaseRoute()`. Kein CHANGELOG-Eintrag.

### Schritt 7 — Obergrenze für `grow` (RES-002)

1. `src/sprites/FeatureSprites/FeatureSpritesGeometry.ts:123`: `export const DEFAULT_SPRITE_CAPACITY = 100;` auf Modulebene (nicht in `public-api.ts`), die Destrukturierung liest `const {capacity = DEFAULT_SPRITE_CAPACITY, attributeUsage} = options;`.
2. `src/sprites/FeatureSprites/FeatureSprites.ts`: auf Modulebene
   ```ts
   // the bound a growing pool stops at by default, and the most sprites a SpritePicker tells apart
   // in one mesh: its float target names every whole number up to 2^24 exactly, and holds the slot + 1
   export const MAX_SPRITES_PER_MESH = 2 ** 24;
   ```
   (nicht in `public-api.ts`). `src/sprites/SpritePicker.ts:78–79` verliert Konstante und Kommentar und importiert `MAX_SPRITES_PER_MESH` aus `./FeatureSprites/FeatureSprites.js` (die Datei importiert dort schon `FeatureSprites`).
3. `FeatureSpritesOptions` (`:22–47`): neues Feld hinter `grow`:
   ```ts
   /**
    * The capacity a growth stops at, under `grow: true`: a full pool grows to at most this many
    * sprites, and a full pool of this capacity answers `undefined` from
    * {@link FeatureSprites.createSprite} and warns once, as a pool without `grow` does. A whole
    * number of 1 or more, or `Infinity` for no bound; the `capacity` to start with is at most this.
    * Default `2 ** 24` (16 777 216), the most sprites a `SpritePicker` tells apart in one mesh. Only
    * with `grow: true`.
    */
   maxCapacity?: number;
   ```
   Im TSDoc von `grow` wird aus »builds a geometry of twice the capacity« »builds a geometry of twice the capacity — at most `maxCapacity` —«; die Interface-TSDoc (`:23–24`) nennt »`geometry`, `material`, `grow`, `maxCapacity` and `passes`«.
4. `resolveParts()` (`:171–270`): `maxCapacity` in die Destrukturierung neben `grow` (`:178`), damit es nie in `materialParameters` landet. Direkt hinter der `grow`-Prüfung (`:184–186`), in dieser Reihenfolge (`assertWholeNumberOrInfinity` aus `../../utils/assertWholeNumberOrInfinity.js`, `DEFAULT_SPRITE_CAPACITY` aus `./FeatureSpritesGeometry.js`):

   ```ts
   if (maxCapacity !== undefined && grow !== true) {
     throw new TypeError(`${WHERE}: maxCapacity bounds a growth, and grow is not true — set grow: true, or leave out maxCapacity`);
   }
   if (maxCapacity !== undefined) assertWholeNumberOrInfinity(maxCapacity, WHERE, 'maxCapacity', 1);
   const bound = maxCapacity ?? MAX_SPRITES_PER_MESH;
   if (grow === true) {
     // a capacity that is no number is left to the geometry, which refuses it in its own name
     const start = capacity ?? DEFAULT_SPRITE_CAPACITY;
     if (typeof start === 'number' && start > bound) {
       throw new RangeError(`${WHERE}: capacity must be ${bound} or less — the maxCapacity of the growth —, got ${describeValue(start)}`);
     }
   }
   ```

   `ResolvedParts` bekommt `maxCapacity: number` (`bound`), der Konstruktor (`:347–357`) speichert es in `readonly #maxCapacity: number`.
5. `createSprite()` (`:432`): `if (this.#grows && pool.capacity < this.#maxCapacity) return this.#grow(pool.capacity).instancedPool.createVO();` — sonst der bestehende Weg über `#warnFull()`.
6. `#grow()` (`:450`): `const larger = Math.min(Math.max(2 * capacity, 1), this.#maxCapacity);` — der Rest unverändert, die `console.info`-Meldung nennt `larger`.
7. `#warnFull()` (`:469–481`): der `fix`-Text bekommt einen ersten Zweig `this.#grows && this.geometry === this.#builtGeometry` → `` `Give the sprites a larger maxCapacity — new FeatureSprites(kind, {grow: true, maxCapacity: ${larger}})` ``; die beiden bestehenden Zweige folgen unverändert, der Rest der Meldung (»— or free the sprites no longer drawn with freeSprite(). This warning is shown once per FeatureSprites.«) bleibt.
8. TSDoc von `createSprite()` (`:418–425`): »a geometry of twice the capacity« → »a geometry of twice the capacity, at most `maxCapacity`,«, dazu der Satz »A pool at its `maxCapacity` answers `undefined` and warns once, as a pool without `grow` does.«
9. Tests in `FeatureSprites.grow.spec.ts` (Spies per `vi.spyOn(console, 'warn')`/`'info'`, `restoreMocks: true` nimmt sie zurück), rot vor dem Fix:
   - `{capacity: 2, grow: true, maxCapacity: 5}`: fünf `createSprite()` lassen `spritePool.capacity` 2 → 4 → 5 wachsen; der sechste antwortet `undefined` und warnt einmal mit `maxCapacity: 10` im Text; der siebte antwortet `undefined` ohne zweite Warnung.
   - abgelehnt: `{maxCapacity: 5}` ohne `grow` (`TypeError`), `maxCapacity` `0`, `1.5`, `NaN` (`RangeError`), `{capacity: 10, grow: true, maxCapacity: 5}` (`RangeError`), `{capacity: 2 ** 24 + 1, grow: true}` (`RangeError`, die Default-Grenze, geprüft bevor eine Geometrie entsteht); angenommen: `{capacity: 2, grow: true, maxCapacity: Infinity}`.
10. Doku:
    - `docs/sprites.md` »Growing capacity« (`:1908–1945`): Kommentar im `ts check`-Block `// the 65th createSprite() doubles the pool to 128, and never answers undefined for want of room` → `// the 65th createSprite() doubles the pool to 128`. Neuer Punkt hinter »What a growth does«: »**A bound.** A growth stops at `maxCapacity`, 2^24 by default — the most sprites a `SpritePicker` tells apart in one mesh: the pool grows to at most that many, and a full pool of that capacity answers `undefined` and warns once, naming the option, as a pool without `grow` does. `maxCapacity: Infinity` lifts the bound.« Im Punkt »The price«: »the warning of a full pool never comes under `grow`« → »under `grow` the warning of a full pool comes only at `maxCapacity`«. Im Punkt »Refused«: »a `maxCapacity` without `grow: true` (a `TypeError`), one that is no whole number of 1 or more or `Infinity`, and a `capacity` above it (a `RangeError`)« ergänzen. Im Absatz »Refusals« (`:1962–1964`) »a `maxCapacity` without `grow: true`;« in die `TypeError`-Liste.
    - `catalog/sprites/feature-sprites.md:25`: »`grow: true` doubles a full pool in the `createSprite()` that finds it full, up to `maxCapacity` (2^24 by default); every handle keeps its slot and its values.«
    - `docs/proposals/growing-capacity.md:49–52` (»No growth factor and no limit …«): auf »no growth factor, and a bound« umschreiben — `maxCapacity`, Default 2^24 wie der Picker, an der Grenze verhält sich der Pool wie einer ohne `grow`, `Infinity` hebt sie auf; `:124` (»… is not shown: the pool is never full.«) → »… is shown only once the pool stands at `maxCapacity`.«
11. CHANGELOG `### Added`: »`maxCapacity` of `FeatureSprites`: the capacity a pool under `grow: true` stops at — `2 ** 24` by default, the most sprites a `SpritePicker` tells apart in one mesh, `Infinity` for none; a full pool at that capacity answers `undefined` from `createSprite()` and warns once (see "Growing capacity" in `docs/sprites.md`)«. Kein BREAKING-Vermerk.

### Schritt 8 — `lib` für `Float16Array` (BUILD-001)

1. `src/vertex-objects/types.ts:5–8`, TSDoc von `TypedArray`, neuer Absatz: »It names `Float16Array`: a TypeScript project that checks the declarations of this package — without `skipLibCheck` — needs it in its `lib`, through `ES2025` or later or through `ESNext.Float16` beside an older one; otherwise the check fails with `Cannot find name 'Float16Array'`.«
2. `README-pkg.md:11–13`, hinter »a TypeScript project adds `@types/three` as well.«, und Root-`README.md:104–105`, hinter »it is the one optional peer.«: »Its `lib` has to know `Float16Array` — `ES2025` or later, or `ESNext.Float16` beside an older one —, or the declarations of the package fail the type check with `Cannot find name 'Float16Array'`, unless `skipLibCheck` is set.« Keine Links (URL-Vertrag unberührt).
3. Kein CHANGELOG-Eintrag (kein Code geändert).

### Schritt 9 — `unwrap()` ohne Knoten (BUG-018)

1. `src/testing/spriteGraph.ts:8–11`: vor dem Lesen von `isVarNode` (Import aus `../utils/describeValue.js`):

   ```ts
   if (node == null) throw new TypeError(`unwrap: no node, got ${describeValue(node)}`);
   ```

   Signatur bleibt `Node | null | undefined`. TSDoc von `unwrap`: »…; throws a `TypeError` for `null` or `undefined`, so that a spec whose feature gives no node fails with that message.« TSDoc von `operatorOf` (`:13–16`): »Throws as `unwrap()` does for no node.«
2. Regressionstest, rot vor dem Fix, in `src/testing/spriteGraph.spec.ts`: `describe('unwrap()')` — `unwrap(undefined)`, `unwrap(null)` und `operatorOf(undefined)` werfen `TypeError` `unwrap: no node, got undefined` bzw. `got null`.
3. Kein CHANGELOG-Eintrag (`src/testing/` erreicht `dist/` nie).

### CHANGELOG und Migration

Nach dem Skill `updating-changelog`, unter `## [Unreleased]` in `packages/twopoint5d/CHANGELOG.md`, in die bestehenden Abschnitte:
- `### Changed`, je ein Eintrag mit (**BREAKING**) und »See the Migration Guide«: die Ablehnung eines unbekannten `type`/`usage` eines Vertex-Attributs; die Ablehnung einer Pose, die ein Array ist oder keinen ihrer drei Schlüssel trägt (`CameraRig#jump()`, `#moveTo()`, Keys von `track()`); die Ablehnung gebrochener oder negativer Maße eines `DataIdsChunk2D`. Ohne BREAKING: beide `precompile()` lehnen einen Renderer, der kein `WebGPURenderer` ist, mit einem `TypeError` ab, der den Aufruf nennt.
- `### Fixed`: Schritt 5.
- `### Added`: Schritt 7.
- `### Migration Guide`: ein Abschnitt `#### Input refused where it is taken` mit je einem Absatz zu den drei BREAKING-Einträgen — was jetzt wirft und wie der Aufrufer es behebt (den Typ bzw. die Usage aus `VertexAttributeDataType` bzw. `'static'`/`'dynamic'`/`'stream'` nehmen; eine Pose als `{position: [x, y]}` übergeben, einen `Vector3` als `{position: v}`; Breite und Höhe eines Chunks als ganze Zahlen). Codeblöcke dort nur als `ts check`, wenn sie für sich stehen.

## Findings im Volltext

**BUG-022 · low · correctness · packages/twopoint5d/src/vertex-objects/VertexObjectDescriptor.ts:207** — Eingaben an vier Stellen vor dem ersten Zugriff prüfen
Weitere Fundstellen: `toDrawUsage.ts:4`, `stage/cameraPose.ts:108`, `stage/cameraTarget.ts:25`, `stage/StageDirector.ts:1296`, `map2d/chunk-quad-tree/DataIdsChunk2D.ts:61`
Die Library prüft ihre Eingaben sonst durchgängig früh und mit benannten Meldungen; vier Stellen fallen heraus und scheitern still oder weit weg von der Ursache:
- `VertexObjectDescriptor` prüft weder, ob `type` ein bekannter Datentyp ist, noch ob `usage` einer von `static`/`dynamic`/`stream` ist. Ein unbekanntes `usage` wird still zu `StaticDrawUsage`, ein unbekannter `type` fällt erst beim Bau des Buffers ohne Attributnamen auf; bei `size: 1` liefert `LAYOUT_OF_ONE_VALUE[declared]` für Namen wie `constructor` ein Member von `Object.prototype`.
- `readPose()` behandelt jedes Objekt ohne `position`/`look`/`zoom` als leere Pose: ein Tippfehler (`{postion: [10, 5]}`), ein Array oder ein `Vector3` schickt die Kamera ohne Meldung auf die Ruheposition, obwohl die Doku für »a pose of another shape« einen `TypeError` verspricht.
- `StageDirector#precompile()` prüft `renderer` nur auf `isWebGLRenderer`; `undefined` läuft bis `renderer.initialized` und endet in `Cannot read properties of undefined`.
- `DataIdsChunk2D` vergleicht nur `ids.length` mit `width * height`: Breite 2.5 bei Höhe 2 besteht mit fünf IDs, danach liefert `readDataIdAt()` für gebrochene Indizes `undefined` — eine Karte aus fremden Daten bekommt Löcher statt eines Fehlers.
Evidenz: `default: return StaticDrawUsage;` · `const {position, look, zoom} = pose as CameraPose;` · `if (ids.length !== width * height) throw …`
Empfehlung: Je Stelle die fehlende Prüfung im Stil der Nachbarn ergänzen: `type` gegen die Schlüssel von `TYPED_ARRAY_OF` und `usage` gegen die drei Werte (`TypeError` mit Attribut- und Puffername, Lookup per `Object.hasOwn`); in `readPose()` ein Array und ein nicht leeres Objekt ohne bekannten Schlüssel mit `TypeError` ablehnen; in `precompile()` vor `parseShapes()` prüfen, dass `renderer` `compileAsync`/`init` trägt; in `DataIdsChunk2D` Breite und Höhe als ganze Zahlen ≥ 0 verlangen (`RangeError`). Je ein Spec dazu.

**BUG-008 · low · correctness · packages/twopoint5d/src/vertex-objects/GeometryRoutes.ts:418** — autoTouch-Attributnamen je Route statt über alle Routen auswerten
Weitere Fundstellen: `GeometryRoutes.ts:430`, `selectAttributes.ts:9`
`getAutoTouchBuffers()` sammelt die Namen aller Attribute mit `autoTouch` über alle Routen und lässt danach jede Route diese Namensliste gegen ihre eigenen Attribute auflösen. Trägt eine zweite Route ein Attribut desselben Namens ohne `autoTouch` (möglich nur, wo der Konstruktor Base- und Instanced-Route oder ein kopiertes BufferGeometry-Attribut auf einen Slot legt), wird dessen Buffer trotzdem bei jedem `update()` voll hochgeladen. Der Fehler kostet Bandbreite, keine Korrektheit, und tritt nur bei Namensgleichheit zwischen Routen auf.
Evidenz: `for (const attr of all[i]!.pool.descriptor.attributes.values()) { if (attr.autoTouch) attrNames.push(attr.name) }` gefolgt von `selectAttributes(route.pool, route.buffers, attrNames)` für jede Route
Empfehlung: Die Namen pro Route aus deren eigenem Descriptor bilden und nur dort auflösen; die Gesamtliste entfällt.

**READ-001 · low · readability · packages/twopoint5d/src/vertex-objects/GeometryAttributeSlots.ts:94** — releaseRoute und withdrawRoute auf einen gemeinsamen Durchlauf zurückführen
Weitere Fundstelle: `GeometryAttributeSlots.ts:128`
`releaseRoute()` und `withdrawRoute()` laufen dieselbe Schleife (Claim suchen, entfernen, bei oberstem Claim Attribut löschen oder zurücksetzen) und unterscheiden sich nur in dem, was sie für leere Slots festhalten (`vacated`-Eintrag gegen `everHeld.delete`). Wer die Regel für Rückfall-Claims ändert, muss zwei Kopien nachziehen.
Empfehlung: Eine private Methode, die die Slots eines Routes räumt und je Slot ein Ergebnis an einen Callback liefert; beide öffentliche Methoden bleiben dünne Hüllen darum.

**RES-002 · low · resources · packages/twopoint5d/src/sprites/FeatureSprites/FeatureSprites.ts:450** — Obergrenze oder Warnstufe für `grow: true` erwägen
`#grow()` verdoppelt die Kapazität bei jedem vollen Pool ohne Obergrenze; die einmalige `console.info` nennt nur die erste Verdopplung. Ein Spiel, das Sprites nie freigibt (Leak im Aufrufer), wächst still weiter, jede Stufe mit neuer Geometrie, Kopie und GPU-Upload, bis der Speicher ausgeht. `SpritePicker` verweigert ab 2^24 Sprites, Wachstum darüber bleibt aber möglich.
Evidenz: `const larger = Math.max(2 * capacity, 1);`
Empfehlung: Optionales `maxCapacity` (Default z. B. 2^24, passend zum Picker) einführen, bei Überschreitung wie ohne `grow` warnen und `undefined` liefern.
Entscheidung (Plan, »Entscheidungen«, 2026-12-10, Nutzer): `maxCapacity` für `grow: true`, Default 2^24, darüber Warnung und `undefined`.

**BUILD-001 · low · build · packages/twopoint5d/src/vertex-objects/types.ts:12** — `Float16Array` in den veröffentlichten Typen als Anforderung an `lib` dokumentieren
Weitere Fundstellen: `tsconfig.json:24`, `packages/twopoint5d/src/vertex-objects/public-api.ts:15`
Der öffentliche Typ `TypedArray` nennt `Float16Array` (`dist/lib/vertex-objects/types.d.ts:8`), den das Repo über `lib: ["ES2022", "ESNext.Float16", …]` kennt. Ein Konsument, dessen `tsconfig` weder `ESNext.Float16` noch eine `lib` ab ES2025 führt und der `skipLibCheck` nicht setzt, bekommt beim Typecheck `Cannot find name 'Float16Array'` aus den Deklarationen des Pakets. `attw` und `publint` prüfen das nicht, und weder `README.md` noch `README-pkg.md` nennen die Anforderung.
Evidenz: `export type TypedArray = Float64Array | Float32Array | Float16Array | Uint32Array | …`
Empfehlung: Im README des Pakets bei den Voraussetzungen die nötige `lib` nennen (`ESNext.Float16` bzw. ES2025). Wer es absichern will: den Typecheck der Doku-Codeblöcke einmal mit einer `tsconfig` ohne `ESNext.Float16` und ohne `skipLibCheck` gegen `dist/` laufen lassen.

**BUG-018 · low · correctness · packages/twopoint5d/src/testing/spriteGraph.ts:8** — `unwrap()` für `null`/`undefined` absichern, wie die Signatur es verspricht
Weitere Fundstelle: `spriteGraph.ts:17`
`unwrap(node: Node | null | undefined)` liest `varNode.isVarNode` ohne Null-Check. Ein `null` oder `undefined` (etwa ein `operatorOf(undefined)` aus einem Spec, dessen Feature keinen Knoten liefert) bricht mit einem `TypeError: Cannot read properties of null` statt mit einer lesbaren Spec-Meldung. `operatorOf` erbt das.
Evidenz: `return varNode.isVarNode ? varNode.node : (node as Node);`
Empfehlung: Entweder `null | undefined` aus der Signatur nehmen oder mit `node == null` einen Fehler mit Klartext werfen (`unwrap: no node`).

## Urteil des Reviewers (Zug 3, Runde 0 und 1)

| Finding | Urteil | Fundstelle |
| --- | --- | --- |
| BUG-022 Descriptor | behoben | `VertexObjectDescriptor.ts:162–176`, `createTypedArray.ts:31–34`, `VertexAttributeDescriptor.ts:15–20`, `:59` |
| BUG-022 Pose | behoben | `cameraPose.ts:107–118`; Allokationsfall `hot-path-allocations.camera-rig.spec.ts:191–207` |
| BUG-022 `StageDirector#precompile()` | behoben | `checkPrecompileRenderer.ts:10–23`, `StageDirector.ts:1323` |
| Nebenbefund `CameraRig#precompile()` | behoben | `CameraRig.ts:917` |
| BUG-022 `DataIdsChunk2D` | behoben | `DataIdsChunk2D.ts:46–47` |
| BUG-008 | behoben | `GeometryRoutes.ts:415–436` |
| READ-001 | behoben | `GeometryAttributeSlots.ts:95–147` (`#giveUp()`) |
| RES-002 | behoben | `FeatureSprites.ts:51`, `:199–212`, `:480`, `:499`, `:514–518` |
| BUILD-001 | behoben | `types.ts:8–12`, `README-pkg.md:12–15`, Root-`README.md:105–108` |
| BUG-018 | behoben | `spriteGraph.ts:14` |

Runde 1 erledigte die drei wichtigen Befunde (`growing-capacity.md` §2.1 und §2.5, `defineSprite.ts:215` »rule 10«) und drei kleine.

**Kleine Befunde, offen:**
- `docs/stages.md:2006` — Zeile mit 148 Zeichen, beim Neuumbruch in Runde 1 entstanden.
- `docs/map2d.md:199–200` — die in diesem Paket geänderte Zeile ist zu lang (vom Implementierer gemeldet).
- `src/sprites/FeatureSprites/FeatureSprites.ts:514–515` — steht ein wachsender Pool an der Default-Grenze 2^24, rät `#warnFull` zu `maxCapacity: 33554432`, also über das hinaus, was ein `SpritePicker` in einem Mesh unterscheidet; ein Hinweis auf den Picker oder `freeSprite()` wäre ehrlicher.

**Abweichungen des Implementierers (angenommen):** Regelnummern überall mitgezogen (`checkBasePrototype()`-TSDoc, Spec-Kommentare, `docs/proposals/sprite-features.md:87–88`, `:598`, `defineSprite.ts:215`) · Root-README »The `lib` of that project …« statt »Its `lib`« · Renderer-Double in `CameraRig.spec.ts` mit `init` · `unwrap()`-Test im bestehenden `describe('unwrap() and operatorOf()')` · `DEFAULT_SPRITE_CAPACITY` auch als Default-Parameter des Geometrie-Konstruktors · `@throws` des `FeatureSprites`-Konstruktors und CHANGELOG-`Added` nennen die Ablehnungen von `maxCapacity`/`capacity`.
