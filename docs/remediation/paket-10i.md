# Paket 10i — `CameraRig` zerlegen: Lift, Precompile und die Platzierung der Projektionen in eigene Module

Gehört zu `./remediation-plan.md`. Dort stehen Marke, Hash und der Stand des
Laufs, hier die Einzelheiten dieses Pakets. Bei Widerspruch gilt der Plan.

- Findings: READ-003 (low), Teil `CameraRig`
- Ziel: Der Lift von `reframe()`, die Precompile-Maschinerie (Warteschlange je Renderer, die Kamera der anderen Art, das Kompilieren von Szene und Scene-Passes) und die Platzierung der Projektionen (Kopien der Library-Projektionen, Basiskamera, Art einer fremden Projektion) stehen in eigenen internen Modulen neben `CameraRig.ts`; die Flight-Seite bleibt im Rig.
- Modell: stärkste Stufe
- Effort: medium
- Dateien:
  - neu `packages/twopoint5d/src/stage/cameraLift.ts`
  - neu `packages/twopoint5d/src/stage/cameraPrecompile.ts`
  - neu `packages/twopoint5d/src/stage/cameraPlacement.ts`
  - `packages/twopoint5d/src/stage/CameraRig.ts`
  - `packages/twopoint5d/src/stage/CameraRig.spec.ts`, `CameraRig.across.spec.ts` (Charakterisierungs-Specs, vor dem Umbau)
  - `packages/twopoint5d/src/stage/hot-path-allocations.camera-rig.spec.ts` (nur der Kommentar `:344–347`)
  - `packages/twopoint5d/docs/architecture.md` §2 `stage/` (Absatz `CameraRig`, `:218–224`)
  - `packages/twopoint5d/docs/proposals/camera-rig.md` `:600`, `:691`, `:696`, `:873–875`, `:1085–1087`
  - **nicht**: `public-api.ts`, `src/index.ts`, CHANGELOG, Guides (`docs/stages.md`), Katalog — veröffentlichte Fläche und Verhalten bleiben gleich
- Verify: `pnpm run ci && git diff --quiet HEAD -- packages/twopoint5d/src/stage/public-api.ts packages/twopoint5d/src/index.ts`
- Commit: `refactor(stage): give the lift of reframe(), the queue and the compile of precompile() and the placement of projections modules of their own beside CameraRig`
- Verlauf:
  - 2026-12-10 Zug 0: Detailplan steht · READ-003 (Teil `CameraRig`) unverändert, alle Fundstellen ab `:113` um +1, ab `:171` um +2 verschoben (Paket 10c: je eine TSDoc-Zeile an `CameraMoveOptions.smooth` und `CameraLerpOptions.smooth`), `CameraRig.ts` jetzt 1806 Zeilen · Abweichung von der Empfehlung (Platzierung statt Flight-Seite) aus Zug 0 von 10c übernommen · keine offenen Folgen im Plan · aus »Offene Befunde« nichts mit derselben Ursache (`CameraFlight.ts:65`, TSDoc von `FlightEnd`, ist ein anderer Defekt in einer Datei, die dieses Paket nicht anfasst) · Restplan unverändert
  - 2026-12-10 Zug 1: Implementierer beauftragt (Modell opus, Effort medium), Brief `paket-10i.impl-0.brief.md`, Report `paket-10i.impl-0.json`
  - 2026-12-10 Zug 2: Report FERTIG (session 4737f4ad), neu `cameraLift.ts`, `cameraPrecompile.ts`, `cameraPlacement.ts`, geändert `CameraRig.ts` (1552 Zeilen), `CameraRig.spec.ts`, `CameraRig.across.spec.ts`, `hot-path-allocations.camera-rig.spec.ts`, `docs/architecture.md`, `docs/proposals/camera-rig.md` · sieben Charakterisierungs-Specs grün auf altem Code · keine Ausweichung · Arbeitsbaum schmutzig · eigener Verify exit=0 (`paket-10i.verify.log`)
  - 2026-12-10 Zug 3: Reviewer beauftragt (opus, medium), Diff `paket-10i.diff`, Report `paket-10i.review-0.json`
  - 2026-12-10 Zug 3: Urteil »sauber«, READ-003 (Teil `CameraRig`) behoben, kein kritischer, kein wichtiger Befund, zwei kleine · Diff `paket-10i.diff`
  - 2026-12-10 Zug 4: keine Runde (nichts offen)
  - 2026-12-10 Zug 5: Commit f3b078da, Verify `paket-10i.verify.log` exit=0 (vor dem Commit keine weitere Änderung)

## Abgleich (Zug 0, 2026-12-10)

`CameraRig.ts` hat seit dem Schnitt (Zug 0 von 10c, Zeilen vor 10c) nur die zwei
TSDoc-Zeilen von 10c bekommen (`git diff 7d97e866 HEAD -- CameraRig.ts`: +6/−4 in
`:110–118` und `:167–176`). Gegen den Stand `6ae6e9d5` nachgesehen:

| Teil | Fundstelle jetzt | Befund |
| --- | --- | --- |
| Lift | `liftProgress` `:184` (Kommentar `:180–183`), Felder `:308–315`, `reframe()` `:657–677`, Uhr in `step()` `:847–853`, `#updateLift()` `:1383–1393`, Leser in `#resolve()` `:1125–1126`, `:1161–1162`, in `#resolveFlight()` `:1168–1169`, `dispose()` `:987` | unverändert |
| Precompile | `precompiling`/`noop` `:206–208`, `precompile()` `:916–931`, `#precompile()` `:933–959`, `#writeOtherKind()` `:1072–1103` | unverändert |
| Platzierung | `refuseKind` `:185–189`, `#probedKinds`/`#probe` `:266–269`, `#placements` `:271–275`, `#placeBase()` `:1002–1029` (bleibt, ruft die Platzierung), `#placeKey()` `:1321–1344`, `#placementOf()` `:1346–1381`, `#followTarget()` `:1480–1494`, `#placeRest()` `:1496–1509`, `#placeTarget()` `:1511–1524`, `#kindOfProjection()` `:1526–1540`, `#createBase()` `:1542–1556`, `#isOrthographic()` `:1570–1577` | unverändert |
| Flight-Seite | `across()` `:1686`, `#flightSide()` bis `#leaveFlight()` `:1694–1805` | bleibt im Rig (Abweichung unten) |

**Abweichung von der Empfehlung des Audits** (»Lift/Precompile/Flight-Seite aus dem
`CameraRig`«, entschieden in Zug 0 von 10c, hier bestätigt): Platzierung statt
Flight-Seite. Die Flight-Seite ist eine Folge von Zieloperationen des Rigs
(`#readTarget`, `#placeTarget`, `#hold`, `#release`, `#takeLookOfPose`,
`#takeTarget`, `#arrive`, `#clampPitch`, `#resolveOwn`); herausgelöst bräuchte sie
einen Port von gut 15 gebundenen privaten Methoden und verteilte einen
Zustandsautomaten auf zwei Dateien, während ihr Protokoll schon in `CameraFlight.ts`
steht (`startFlight`, `Flight`, `FlightSide`). Die Platzierung braucht nur die Stage
und eigene Felder, und sie ist seit dem Audit gewachsen (Paket 7: `#placements`,
`#placementOf()`).

**Folgen und Nebenbefunde:** Unter den erledigten Paketen steht keine offene
`Folgen:`-Zeile (1c → Paket 11, 1e → gegenstandslos, 7 → Paket 12, alle erledigt; 10c:
keine). In »Offene Befunde« hat kein Eintrag die Ursache dieses Pakets; der einzige
im selben Umfeld, `CameraFlight.ts:65` (TSDoc von `FlightEnd` verstümmelt), ist ein
Textfehler in einer Datei, die 10i nicht ändert, und bleibt in der Queue.

**Restplan:** unverändert. 10d–10h ändern andere Dateien; 10g schreibt später in
denselben Abschnitt `stage/` von `packages/twopoint5d/docs/architecture.md`, aber
nacheinander, nicht gegeneinander.

## Regeln für dieses Paket

Die Regeln des Schnitts aus dem Plan (unter Paket 10) gelten, hier ausbuchstabiert:

1. **Verhalten bleibt.** Kein Bugfix, keine neue Prüfung, keine neue Meldung. Jede
   bestehende Spec bleibt in ihren Erwartungen unverändert grün. Fällt dir beim
   Verschieben ein Fehler auf, meldest du ihn als Nebenbefund und verschiebst den
   Code so, wie er ist.
2. **Charakterisierung zuerst.** Die sieben Specs aus Schritt 1 entstehen auf dem
   **unveränderten** Code und müssen dort grün sein, bevor eine Zeile verschoben wird.
   Ist eine davon auf dem alten Code rot, ist sie keine Charakterisierung: nicht
   »reparieren«, sondern Spec so lassen, wie das Verhalten ist, und den Befund im
   Report nennen.
3. **Hot Path.** `#resolve()` läuft in jedem Frame und ruft den Lift, `followTarget()`
   und `placeKey()`. Es gelten die Regeln, die `CameraRig.ts` schon trägt: ein Bruch
   (Fortschritt, Zeit, Lift) geht über ein Feld oder ein `Float64Array`, nie als
   Argument oder Rückgabewert eines Aufrufs, den V8 nicht inlinen muss. Keine Closure,
   kein Objekt, kein Array auf dem Frame-Pfad. `pnpm test:allocations` (Teil von
   `pnpm run ci`) und die Coverage-Schwellen von `src/stage/**` (`vite.config.ts:82`)
   halten. Ein Fehlschlag der Allokations-Spec wird **nur mit der ganzen Datei**
   reproduziert (`pnpm test:allocations`), nie mit `-t` oder einem Einzelfall — die
   Reihenfolge der Fälle ist Teil der Messung (Kommentar `:44–52` der Spec).
   `BYTES_PER_CALL_LIMIT`, `CALLS` und die Reihenfolge der Fälle bleiben unangetastet.
4. **Neue Dateien sind intern**: jedes Export trägt `@internal` im TSDoc wie in
   `cameraTrack.ts`, nichts davon in `public-api.ts`.
5. **Konventionen des Plans**: Kommentare erklären, *warum*; kein Satz über einen
   Vorzustand (»moved out of the rig«, »formerly«, »now lives«) — weder im Code noch
   in der Doku. Die Kommentare, die heute an den verschobenen Stellen stehen, wandern
   mit und werden nur dort angepasst, wo sie `this.#…` oder »the rig« sagen und das im
   neuen Modul nicht mehr stimmt.

## Vorgehen

### 1. Charakterisierungs-Specs auf dem unveränderten Code

Jede Spec mit genau diesem Titel, im genannten `describe`. Helfer der Datei
(`makeRig`, `makeStage`, `makeProjection`, `frame`, `expectShowsAs`, `hasSettled`,
`otherStage`, `restFor800x600`, `snapshot`, der `makeRenderer` des
`precompile()`-Blocks) nach Bedarf benutzen; ein Helfer, den zwei neue Specs teilen,
darf im `describe` entstehen. Eine Stage-Höhe von 600 heißt: ein Lift von `0.25` legt
den Punkt, auf den die Kamera schaut, in NDC auf `y = 0.5` (siehe `reframe()`-Specs
`:684–702`).

In `CameraRig.spec.ts`, `describe('reframe()')` (`:683`):

1. `a reframe() with seconds while a lift blends starts from the lift it shows` —
   `rig.reframe({lift: 0.5}, 1)`, `rig.step(0.5)` (gezeigt `0.25`), dann
   `rig.reframe({lift: 0}, 1)`, `frame(stage)`: der Ursprung liegt bei `y ≈ 0.5`
   (`toBeCloseTo(…, 12)`); `rig.step(0.5)`, `frame` → `y ≈ 0.25` (`'ease-in-out'` bei ½
   ist ½, Lift `0.125`); `rig.step(0.5)`, `frame` → `y ≈ 0`.
2. `lies on the shot of a track` — `rig.track([{at: 0, shot: {}}])`, `rig.lerp(0)`,
   `rig.reframe({lift: 0.25})`, `frame(stage)`: der Ursprung liegt bei `y ≈ 0.5`.

In `CameraRig.spec.ts`, `describe('precompile()')` (`:2699`):

3. `a pass whose compileAsync() throws as it is called draws with the camera of the stage again, and the call rejects with that error`
   — Stage mit `postProcess = {build: ({pass}) => pass}`; das `compileAsync()` des
   Scene-Pass wirft **synchron** (`mockImplementation(() => { throw failure; })`, kein
   `async`). Baut `stage.asPassNode(renderer)` bei einem zweiten Aufruf denselben Pass
   nicht wieder, den Pass vorher bauen und an ihm spionieren; sonst an
   `PassNode.prototype.compileAsync` mit `mockImplementationOnce`. Erwartet:
   `await expect(rig.precompile(renderer)).rejects.toBe(failure)` und danach
   `pass.camera` ist `rig.camera` (der `finally`-Zweig in `#precompile()` `:952–956`).
4. `resolves without a compile on a stage without a view, and for a rig disposed while its call waits on the renderer`
   — (a) `new CameraRig(new Stage2D(makeProjection('parallax')))` ohne `resize()`:
   `precompile()` löst auf, `compileAsync` nicht gerufen; (b) zwei Rigs, das erste
   `compileAsync` hängt an einem eigenen Promise (wie `:2794–2795`), das zweite Rig
   ruft `precompile()` und wird danach `dispose()`d; nach `release()` löst der zweite
   Aufruf mit `undefined` auf und `compileAsync` lief genau einmal (Zusage in
   `docs/proposals/camera-rig.md:816`: »A rig disposed while its call waits resolves
   quietly«).

In `CameraRig.spec.ts`, `describe('a projection of another stage as a key or a target')` (`:1155`):

5. `a copy takes over the specs of its original at the next placement` — Key auf der
   `OrthographicProjection` `p` einer anderen Stage (`otherStage(p)`), `lerp(0)`, Frame;
   dann `p.viewSpecs = {fit: 'contain', width: 320}` (ein öffentliches Feld,
   `OrthographicProjection.ts:57`), `stage.resize(640, 480)`, `step`, `frame(stage)`:
   `expectShowsAs(rig.camera, ref)` mit `ref` = `createCamera()` von
   `makeProjection('orthographic', 'xy|bottom-left', {width: 320})` nach
   `updateViewRect(640, 480)` (Zusage im Kommentar von `#placementOf()` `:1349–1350`: »The copy shares
   the specs … taken over before every placement«). Ohne Resize platziert der Rig eine
   Projektion ohne `needsPlacement()` nicht neu — deshalb der Resize.
6. `a subclass of a projection of the library is placed as it is, not on a copy` —
   `class Sub extends OrthographicProjection {}`, eine Instanz als erster Key wie in
   `:1235–1247`, `vi.spyOn(sub, 'updateViewRect')`; nach `lerp(0)`, `step`, `frame`
   ist `updateViewRect` mit `(800, 600, 1)` gerufen (Zusage im Kommentar `:1348–1349`:
   »a subclass included, whose overrides a copy of the base class would lose«).

In `CameraRig.across.spec.ts`, `describe('the blend')` (`:107`):

7. `a lift lies on the shot of a flight: at its progress 0 the camera of from shows the picture it showed, lifted alike`
   — Rig von `from` mit `reframe({lift: 0.25})`, Frame, `projectionMatrix.elements`
   seiner Kamera merken; Flug mit manueller Transition bei Progress 0 starten, Frame:
   dieselbe `projectionMatrix` (`toBeCloseTo` je Element) — der Lift steckt im View
   Offset, also in der Projektionsmatrix (Kommentar an `#resolveFlight()` `:1165`:
   »with the lift of the rig«).

Alle sieben grün auf dem unveränderten Code, Lauf in den Report
(`pnpm --filter @spearwolf/twopoint5d exec vitest run src/stage/CameraRig.spec.ts src/stage/CameraRig.across.spec.ts`).

### 2. `src/stage/cameraLift.ts`

```ts
/**
 * The lift of `CameraRig#reframe()`, on a clock of its own: the lift asked for, the blend towards a
 * new one, and the lift shown in the frame.
 * @internal
 */
export interface CameraLift {
  /** The lift where no blend runs; the end of a blend once it is over. */
  lift: number;
  lifting: boolean;
  from: number;
  to: number;
  elapsed: number;
  duration: number;
  /** The lift of the frame, written by `updateLift()`. */
  shown: number;
  /** The time of the step, handed in through a field: a fraction handed to a call that V8 does not inline is boxed. */
  delta: number;
  /** The easing of the blend: the one of the rig. */
  readonly easing: EasingSpec;
}

/** @internal */
export const createLift = (easing: EasingSpec): CameraLift => ({
  lift: 0, lifting: false, from: 0, to: 0, elapsed: 0, duration: 0, shown: 0, delta: 0, easing,
});

/** Sets the lift at once (`seconds` undefined or 0), or as a blend from the lift shown now. @internal */
export function setLift(lift: CameraLift, value: number, seconds: number | undefined): void;

/** Advances the clock of a blend by `lift.delta`; ends it once its time is over. @internal */
export function advanceLift(lift: CameraLift): void;

/** The lift the clock has reached, into `lift.shown`. @internal */
export function updateLift(lift: CameraLift): void;
```

- `liftProgress` (`CameraRig.ts:184`) wandert als nicht exportierte Modulkonstante
  `new Float64Array(1)` hierher; `updateLift()` ist der Körper von `#updateLift()`
  (`:1384–1393`) auf den Feldern von `lift`, mit `applyEasingInPlace(lift.easing, liftProgress)`.
- `setLift()` ist der Körper von `reframe()` nach den Prüfungen (`:666–676`):
  `seconds === undefined || seconds === 0` → `lifting = false`, `lift = value`, fertig;
  sonst `updateLift(lift)`, `from = shown`, `to = value`, `elapsed = 0`,
  `duration = seconds`, `lifting = true`.
- `advanceLift()` ist die Uhr aus `step()` (`:847–853`): nur wenn `lifting`,
  `elapsed += delta`; bei `elapsed >= duration` `lifting = false`, `lift = to`.

In `CameraRig.ts`:

- Die sieben Felder `#lift` … `#liftShown` (`:308–315`) werden ein Feld
  `readonly #lift: CameraLift;`, im Konstruktor direkt nach `this.#easing = …`
  (`:366`) angelegt: `this.#lift = createLift(this.#easing);`. Kommentar darüber
  bleibt (»the lift of reframe(), on a clock of its own«).
- `reframe()`: Prüfungen unverändert, danach nur `setLift(this.#lift, lift, seconds);`.
- `step()` an derselben Stelle (nach `this.#flight?.check()`, vor der Uhr des Moves):
  `const lift = this.#lift; lift.delta = deltaSeconds; advanceLift(lift);`.
- Die drei Leser (`:1125–1126`, `:1161–1162`, `:1168–1169`):
  `updateLift(this.#lift); out.lift = this.#lift.shown;`.
- `dispose()` `:987`: `this.#lift.lifting = false;`.
- Den Kommentar `:180–183` so anpassen, dass er `liftProgress` in `cameraLift.ts`
  nennt; `liftProgress` und `#updateLift()` verschwinden aus `CameraRig.ts`.

### 3. `src/stage/cameraPrecompile.ts`

```ts
/**
 * Runs `compile` behind the calls that run on `renderer` already, and answers its result: two
 * compiles of three.js at once on one renderer trip over each other. The queue holds the settling of
 * each call, not its result, so that a rejection stays the caller's and the next call still runs.
 * @internal
 */
export function queuePrecompile(renderer: WebGPURenderer, compile: () => Promise<void>): Promise<void>;

/**
 * Writes into `camera` — of the other kind than `shot` — the shot that shows the view of `shot` as a
 * lens change meets it: the same height at the focus plane (the plane of `rest`, `focus` where it
 * has none and `focus` is a number, otherwise the middle of what three.js culls in `scene`).
 * @internal
 */
export function writeOtherKind(shot: CameraShot, rest: Rest, focus: number, scene: Scene, camera: PerspectiveCamera | OrthographicCamera): void;

/**
 * Compiles the scene of `stage` with `camera` for the current target of `renderer`, and each scene
 * pass the stage has built — the pass of its `postProcess` built first, as its first draw would.
 * Stops before the next pass where `gone()` answers true.
 * @internal
 */
export async function compileOtherKind(renderer: WebGPURenderer, stage: Stage2D, camera: PerspectiveCamera | OrthographicCamera, gone: () => boolean): Promise<void>;
```

- `precompiling` (`WeakMap<WebGPURenderer, Promise<void>>`) und `noop` samt Kommentar
  (`:206–208`) werden nicht exportierte Modulkonstanten hier.
- `queuePrecompile()` ist `:920–931`: `previous === undefined ? compile() : previous.then(compile)`
  — ohne Vorgänger startet `compile()` synchron im Aufruf, wie heute —, `settled`,
  `precompiling.set`, das Abräumen per `void settled.then(…)`, `return run`.
- `writeOtherKind()` ist `#writeOtherKind()` (`:1074–1103`) ab `const rest = …`, mit
  `shot`, `rest`, `focus` (statt `this.#state.focus`) und `scene` (statt
  `this.#stage.scene`) als Parameter; Kommentare wandern mit. `Vector3`, `Sphere`,
  `cullingSphereOf`, `writeAspect`, `writeShotAtAspect` importiert dieses Modul.
- `compileOtherKind()` ist `:941–958` (von `// the post-process as its first draw …`
  bis zum Ende der Schleife), `this.#disposed || stage.isDisposed` in der Schleife
  wird `gone()`; der Kommentar zum `finally` bleibt am Platz.

In `CameraRig.ts`:

- `precompile()` behält TSDoc, `#assertAlive`, `checkPrecompileRenderer` und wird
  danach zu `return queuePrecompile(renderer, () => this.#precompile(renderer));` —
  die Methode bleibt `async`, damit eine Ablehnung der Prüfungen als Rejection
  ankommt.
- `#precompile()` behält die Prüfungen `:935–937` (`#disposed`, `isDisposed`,
  `#hasRest`, `init()`), wählt `other` wie `:939` und schließt mit
  `const shot = createShot(); this.#resolve(shot); writeOtherKind(shot, this.#rest, this.#state.focus, stage.scene, other); await compileOtherKind(renderer, stage, other, () => this.#disposed || stage.isDisposed);`
  — dieselbe Reihenfolge der Seiteneffekte wie heute (Auflösen, Schreiben,
  `asPassNode()`, Kompilieren).
- `#writeOtherKind()`, `precompiling`, `noop` verschwinden aus `CameraRig.ts`.

### 4. `src/stage/cameraPlacement.ts`

```ts
/**
 * The placement of the projections a `CameraRig` shows besides the one of its stage — a key of a
 * track, the target of a move, the `CameraProjection` of a camera target — for the container of the
 * stage, and the kind of camera a projection builds.
 * @internal
 */
export class CameraPlacement {
  constructor(stage: Stage2D);
  kindOfProjection(projection: IProjection): CameraShotKind;
  isOrthographic(projection: IProjection | undefined, stageRest: Rest | undefined): boolean;
  placementOf(projection: IProjection): IProjection;
  placeRest(projection: IProjection, rest: Rest): void;
  placeTarget(projection: IProjection, rest: Rest, state: CameraRigState): void;
  placeKey(key: TrackKey, projection: IProjection, stageRest: Rest): Rest;
  followTarget(state: CameraRigState): void;
}
```

Private Felder der Klasse, mit ihren Kommentaren aus `CameraRig.ts`:
`readonly #stage: Stage2D`, `readonly #probedKinds` (`:266–268`), `#probe?` (`:269`),
`readonly #copies = new WeakMap<IProjection, IProjection>()` (heute `#placements`,
`:271–275`; der Name `#copies`, weil die Klasse selbst »Placement« heißt). Dazu die
private Methode `#createBase()` (`:1542–1556`) und die Modulkonstante `refuseKind`
(`:185–189`).

Die Methoden sind die Körper von heute, `this.#stage` statt des Rigs:

| Methode | heute | Änderung |
| --- | --- | --- |
| `kindOfProjection()` | `#kindOfProjection()` `:1529–1540` | keine |
| `isOrthographic()` | `#isOrthographic()` `:1570–1577` | letzte Zeile: `return stageRest !== undefined && stageRest.kind === 'orthographic';` |
| `placementOf()` | `#placementOf()` `:1352–1381` | `#copies` statt `#placements` |
| `placeRest()` | `#placeRest()` `:1497–1509` | keine |
| `placeTarget()` | `#placeTarget()` `:1512–1524` | schreibt `width`, `height`, `pixelRatio` in `state` statt in `this.#state` |
| `placeKey()` | `#placeKey()` `:1324–1344` | `return stageRest;` statt `return this.#rest;` (`:1326`) |
| `followTarget()` | `#followTarget()` `:1487–1494` | liest `state.projection`, `state.placed`, `state.rest`; der Kommentar `:1480–1486` wandert mit und bleibt wörtlich (er belegt, warum dort platziert statt gefragt wird) |

In `CameraRig.ts`:

- Feld `readonly #placement: CameraPlacement;`, im Konstruktor direkt nach
  `this.#stage = stage;` (`:369`) angelegt, **vor** der Wahl von `this.#camera`
  (`:370`), die schon `kindOfProjection()` braucht.
- Aufrufer umstellen:
  - `#kindOfProjection(x)` → `this.#placement.kindOfProjection(x)`: Konstruktor `:370`,
    `moveTo()` `:552`, `:555`, `track()` `:752–753` (der Callback an `readTrack` wird
    `(p) => this.#placement.kindOfProjection(p)`), `#readFlightEnd()` `:1731`, `:1742`, `:1744`.
  - `#placeTarget(p, r)` → `this.#placement.placeTarget(p, r, this.#state)`: `jump()`
    `:477`, `moveTo()` `:576`, `#placeBase()` `:1025`, `#takeFlightTarget()` `:1762`,
    `#leaveFlight()` `:1802`.
  - `#placeRest(projection, rest)` in `#placeBase()` `:1008` → `this.#placement.placeRest(projection, rest)`.
  - `#placeKey(key, key.projection)` in `#resolveKey()` `:1299` →
    `this.#placement.placeKey(key, key.projection, this.#rest)`.
  - `this.#followTarget()` in `#resolveTarget()` `:1213` → `this.#placement.followTarget(this.#state)`.
  - `#isOrthographic()` bleibt als private Einzeiler-Methode des Rigs, weil vier
    Aufrufer (`track()` `:755`, `#refusesLook()` `:1567`, `#readTarget()` `:1590`,
    `#leaveFlight()` `:1789`) dieselbe Rest-Bedingung bräuchten:
    `return this.#placement.isOrthographic(projection, this.#hasRest ? this.#rest : undefined);`
- `#probedKinds`, `#probe`, `#placements`, `refuseKind`, `#placeKey()`,
  `#placementOf()`, `#followTarget()`, `#placeRest()`, `#placeTarget()`,
  `#kindOfProjection()`, `#createBase()` verschwinden aus `CameraRig.ts`.
- Importe, die danach ungenutzt sind, entfernen (der Linter nennt sie; erwartet:
  `Sphere`, `Vector3`, `cullingSphereOf`, `OrthographicProjection`,
  `ParallaxProjection`, `readFrame`).

**Wenn die Allokations-Spec fällt:** zuerst die ganze Datei zweimal laufen lassen
(Rauschen ausschließen). Fällt ein Fall, der über `followTarget()` oder `placeKey()`
läuft, dauerhaft, dann bleiben genau diese beiden als private Methoden des Rigs
(Körper wie heute, aber mit `this.#placement.placementOf()` und
`this.#placement.placeRest()`), und `CameraPlacement` verliert `followTarget()`
und `placeKey()`. Fällt ein Fall des Lifts, ruft `step()` `advanceLift()` nur unter
`if (lift.lifting)`. Weiter wird nicht ausgewichen: kein Lockern der Grenze, kein
Umordnen der Fälle. Jede solche Ausweichung steht mit dem Messwert (Bytes je Aufruf,
Fallname) unter »Abweichungen« im Report.

### 5. Kommentar der Allokations-Spec

`hot-path-allocations.camera-rig.spec.ts:344–347`: »(#followTarget() of
CameraRig.ts)« nennt die Stelle, an der sie dann steht — `followTarget()` of
`CameraPlacement` in `cameraPlacement.ts`, oder unverändert, falls die Ausweichung
aus Schritt 4 greift. Sonst nichts an dieser Datei.

### 6. Doku

- `packages/twopoint5d/docs/architecture.md` §2 `stage/`, Aufzählung der Teile
  (`:218–224`): ergänzen um `cameraLift.ts` (the lift of `reframe()` on its clock),
  `cameraPlacement.ts` (the placement of the projections a key or a target names —
  copies of the projections of the library, the base camera, the kind of a projection
  of a class of its own) und `cameraPrecompile.ts` (the queue of `precompile()` per
  renderer and its compile with the camera of the other kind). Der Satz »all of them
  free of allocations on the frame path« muss danach stimmen: `cameraPrecompile.ts`
  läuft nicht im Frame — ausnehmen oder den Satz auf die Frame-Teile beziehen.
- `packages/twopoint5d/docs/proposals/camera-rig.md`:
  - `:600` `(#kindOfProjection())` → `kindOfProjection()` in `src/stage/cameraPlacement.ts`;
  - `:691` `(#followTarget())` und `:696` `(#placementOf(), …)` → `followTarget()` und
    `placementOf()` of `CameraPlacement` in `src/stage/cameraPlacement.ts`;
  - `:873–875` »the rig resolves the keys (`#resolveKey()`, `#placeKey()`) since that
    needs its rests« → der Rig löst die Keys auf (`#resolveKey()`), `placeKey()` in
    `src/stage/cameraPlacement.ts` platziert ihre Projektionen;
  - §8, Schlussabsatz `:1085–1087`: beschreibt, was `CameraRig.ts` hält (Zeilenzahl
    nach dem Umbau, gemessen mit `wc -l`, auf Zehner gerundet) — die Auflösung, die
    Ziele, der gesicherte Zustand eines Flugs, die Flight-Seite — und wo der Rest
    liegt: die Dateien der Liste darüber, `src/stage/cameraSpring.ts` (die Feder von
    Track und Lock-on), `src/stage/cameraLift.ts`, `src/stage/cameraPlacement.ts`,
    `src/stage/cameraPrecompile.ts`. Gegenwart, kein »moved«, kein »still«.
  - §4.4 (`:812–816`) bleibt: »a module-level `WeakMap`« stimmt weiter.
- Kein CHANGELOG-Eintrag, kein Guide, kein Katalog: veröffentlichte Fläche und
  Verhalten sind gleich.

### 7. Prüfen vor dem Report

- `pnpm run ci` grün (die Baseline im Plan-Kopf ist grün; jedes Rot ist neu).
- `public-api.ts` und `src/index.ts` unberührt (zweiter Teil des Verify-Kommandos).
- `wc -l packages/twopoint5d/src/stage/CameraRig.ts` in den Report (erwartet grob
  1500).
- In den Report: die sieben Charakterisierungs-Specs samt Lauf auf dem unveränderten
  Code, und ob eine Ausweichung aus Schritt 4 nötig war.

## Findings im Volltext

**READ-003 · low · packages/twopoint5d/src/texture/TextureResource.ts:403** (weitere
Fundstellen: `TextureStore.ts:340`, `stage/CameraRig.ts:243`, `stage-art/StageArt.ts:165`,
`stage/StageRenderer.ts:352`, `controls/PanControl2D.ts:375`,
`map2d/CameraBasedVisibility.ts:595`) — Große Klassen in Verantwortlichkeiten zerlegen

Sechs Dateien tragen mehrere Verantwortlichkeiten, die nur gemeinsam zu verstehen
sind: `TextureResource.ts` (1818 Zeilen: Basisklasse, drei Shape-Klassen,
Friend-Zugriff über einen `static {}`-Block), `TextureStore.ts` (1544:
Katalogprüfung, Schreiblogik, Abo-Maschinerie, Promise-Settlement), `CameraRig.ts`
(1754: Moves, Tracks, Lift, Look, Lock-on, Flight-Seite, Precompile in über 40
privaten Feldern), `StageArt.ts` (rund 1300: Laden dreier Quellformen,
Store-Following, Pose-Schreiben), die Hierarchiepflege in `StageRenderer.ts`
(parent-Setter, `add()`, `remove()` über vier Stellen) und `PanControl2D.ts` (892:
Tastatur, Pointer, Cursor-Stylesheet). In `CameraBasedVisibility` sind
`computeVisibleTiles()` und `#findVisibleTiles()` je über 120 Zeilen lang. Ein großer
Teil der Zeilen ist Prosa, die Reihenfolgen und Reentrancy trägt, die der Code nicht
zeigt; die Hot-Path-Teile sind bewusst ausgerollt und durch Allocation-Specs gehalten
— die stehen nicht zur Debatte.

Empfehlung: Nicht als eigener Umbau, sondern wenn eine der Dateien ohnehin angefasst
wird: die Shape-Klassen der `TextureResource` in eigene Module (den `ShapeContext`
über ein Symbol aus `internals.ts`), Abo-Pfad und Item-Schreiben aus dem Store,
Lift/Precompile/Flight-Seite aus dem `CameraRig`, Laden und Reload aus `StageArt`,
die Cursor-Regel aus `PanControl2D`, `#emptyResult()`/`#writeResult()` aus
`CameraBasedVisibility`. Verhaltenszusagen, die heute nur im Kommentar stehen, vorher
als Specs festhalten.

Dieses Paket trägt den Teil `CameraRig`: Lift und Precompile wie empfohlen, statt der
Flight-Seite die Platzierung der Projektionen (Begründung unter »Abgleich«). Die
übrigen Teile gehören 10d–10h.

## Urteil des Reviewers (Zug 3, 2026-12-10)

- READ-003, Teil `CameraRig`: **behoben** — Lift `cameraLift.ts:8–76`, Precompile `cameraPrecompile.ts:17`, `:35`, `:75`, Platzierung `cameraPlacement.ts:26–196`; im Rig `precompile()` `CameraRig.ts:877–882`, `#precompile()` `:884–895`, `#isOrthographic()` `:1321–1323`. Verschobene Körper zeilenweise gegen `HEAD` verglichen, Abweichungen nur die geplanten. Ein Microtask-Tick mehr bis zum Ende von `#precompile()` durch `await compileOtherKind()`, nicht beobachtbar.
- Charakterisierungs-Specs: `CameraRig.spec.ts:744`, `:761`, `:1275`, `:1294`, `:2896`, `:2912`, `CameraRig.across.spec.ts:181`.
- Doku: `architecture.md:218–228`, `camera-rig.md:600`, `:692`, `:698`, `:876–879`, `:1089–1094`.

Kleine Befunde (lösen keine Runde aus):

- `packages/twopoint5d/docs/architecture.md:228` — Zeile 145 Zeichen (einzige über 110 in der Datei), zwei »which« hintereinander; neu umbrechen, Einschub umstellen.
- `packages/twopoint5d/src/stage/cameraPlacement.ts:29` — mitgewanderter Kommentar sagt »a class the rig does not know«; das Wissen liegt jetzt in `CameraPlacement` (Regel 5).

Hinweis des Implementierers (keine Folge im Projekt): `docs/remediation/paket-10c.md:310` und `paket-7.md:18`, `:23`, `:107`, `:108`, `:114` nennen die alten privaten Methoden mit alten Zeilennummern — Planartefakte, ungetrackt.
