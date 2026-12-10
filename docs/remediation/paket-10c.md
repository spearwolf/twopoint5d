# Paket 10c — Kamera: eine Feder für Track und Lock-on, ein `isObject3D`

Gehört zu `./remediation-plan.md`. Dort stehen Marke, Hash und der Stand des
Laufs, hier die Einzelheiten dieses Pakets. Bei Widerspruch gilt der Plan.

- Findings: CONS-008 (low), Teil Feder · dazu Nebenbefunde gleicher Ursache wie
  der Teil `isObject3D` von CONS-008: `src/stage/CameraFlight.ts:189–191` (aus
  »Offene Befunde« in Zug 0 von 10 übernommen, gemeldet von Paket 4),
  `src/stage/cameraTrack.ts:154`, `src/stage/cameraTarget.ts:37`,
  `src/stage/StageMask.ts:219` (in Zug 0 von 10c gefunden, alle vorbestehend
  seit `5ae68bb9`, low). READ-003, Teil `CameraRig`, ging in Zug 0 an das neue
  Paket 10i.
- Ziel: Track (1D) und Lock-on (2D) gehen über einen Schritt der kritisch
  gedämpften Feder mit einer Settle-Schwelle, und ein `smooth`, dessen
  Kehrwert überläuft, schreibt kein `NaN` in die Kamera; die Library prüft
  überall über `isObject3D` aus `src/utils/`.
- Modell: mittlere Stufe
- Effort: medium
- Dateien (alle unter `packages/twopoint5d/`):
  `src/stage/cameraSpring.ts` (neu), `src/stage/cameraTrack.ts`,
  `src/stage/cameraTarget.ts`, `src/stage/CameraFlight.ts`,
  `src/stage/StageMask.ts`, `src/stage/CameraRig.ts` (nur TSDoc von zwei
  `smooth`-Feldern), `src/stage/CameraRig.spec.ts`, `docs/stages.md`,
  `docs/proposals/camera-rig.md`, `docs/architecture.md`, `CHANGELOG.md`
- Verify: `pnpm run ci` im Repo-Root (Gate: lint, build, typecheck,
  test:coverage, test:allocations, test:browser). Zwischendurch schneller:
  `pnpm --dir packages/twopoint5d exec vitest --run --project specs src/stage/CameraRig.spec.ts`
  und `pnpm --dir packages/twopoint5d run allocations` (die ganze Datei, nie
  mit `-t`: die Fälle laufen mit dem Feedback der Fälle davor)
- Commit: `fix(stage): share one spring between camera tracks and lock-ons, count a smooth above 0 and below 1e-6 as 1e-6, and take isObject3D from utils`

## Vorgehen

Vor dem ersten Edit `AGENTS.md` im Repo-Root lesen und den Abschnitt
»Konventionen« im Kopf von `./remediation-plan.md`: keine Finding-IDs, kein
Satz über einen Vorzustand, auch nicht im CHANGELOG. Bugfix-Paket: erst der
Spec, der festhält, dann der rote Lauf, dann der Fix — der rote Lauf gehört mit
Ausgabe in den Report.

1. **Charakterisierungs-Spec, auf dem unveränderten Code grün.** Er hält eine
   Verhaltenszusage fest, die heute nur der Kommentar an `trailObject()`
   trägt: die Settle-Schwelle gilt dem Abstand über beide Achsen, nicht jeder
   Achse für sich. In `src/stage/CameraRig.spec.ts` direkt hinter
   `it('trails the object by smooth once locked on, critically damped, and settles', …)`
   (heute ab Zeile 1570), in demselben `describe`, mit denselben Helfern
   (`makeRig()`, `frame(stage)`):

   ```ts
   it('trails an object that moved on both axes and settles on both in the same step: the gap counts across both axes', () => {
     // makeRig(), player = new Object3D(), rig.moveTo(player, 0, {smooth: 0.2}), rig.step(1 / 60) als Ankunft
     // player.position.set(100, 50, 0)
     // Schleife bis !rig.busy, höchstens 600 Schritte: rig.step(1 / 60); frame(stage);
     //   den ersten Schritt merken, in dem rig.camera.position.x === 100 ist, und den ersten mit .y === 50;
     //   keine Überschreitung: x <= 100 und y <= 50 in jedem Schritt
     // erwartet: rig.busy false, beide Schritt-Indizes gesetzt und gleich, x 100 und y 50 exakt
   });
   ```

   Warum das trennt: beide Achsen starten in Ruhe mit derselben Zeitkonstante,
   die Lücke in y bleibt die halbe in x; eine Schwelle je Achse ließe y früher
   einrasten. Läuft dieser Spec vor dem Umbau nicht grün, ist das ein
   `BLOCKIERT` mit der Ausgabe, kein Anpassen des Specs.

2. **Regressionstests, rot vor dem Fix.** Beide in `src/stage/CameraRig.spec.ts`.
   Vor dem Fix laufen, Ausgabe (die `NaN`-Positionen) in den Report.

   a) Im `describe('smooth')` der Tracks (heute ab Zeile 2304):

   ```ts
   it.each([[1e-320], [Number.MIN_VALUE]])(
     'a smooth of %s, too small for its reciprocal, glides as a smooth of 1e-6: no NaN reaches the camera',
     (smooth) => {
       // makeRig(); rig.track({position: [0, 0]}, {position: [100, 0]});
       // rig.lerp(0); rig.step(1 / 60);                       — der erste lerp() springt
       // rig.lerp(1, {smooth}); expect(rig.step(1 / 60)).toBe(true); frame(stage);
       // expect(rig.camera.position.x).toBe(100); expect(rig.busy).toBe(false);
       // ein zweiter lerp(1, {smooth}) bei Lücke 0: rig.step(1 / 60); frame(stage);
       // expect(rig.camera.position.x).toBe(100);
       // expect(rig.camera.position.toArray().every(Number.isFinite)).toBe(true);
     },
   );
   ```

   b) Hinter dem Spec aus Schritt 1, für das Nachziehen eines Objekts:

   ```ts
   it.each([
     [1e-320, 100],
     [1e-300, 1e9],
   ])('a smooth of %s trails an object %s away as a smooth of 1e-6: no NaN reaches the camera', (smooth, distance) => {
     // makeRig(); player = new Object3D(); void rig.moveTo(player, 0, {smooth}); rig.step(1 / 60);
     // player.position.x = distance; expect(rig.step(1 / 60)).toBe(true); frame(stage);
     // expect(rig.camera.position.x).toBeCloseTo(distance, 3);
     // expect(rig.camera.position.toArray().every(Number.isFinite)).toBe(true);
     // expect(rig.step(1 / 60), 'settled: an object that stands').toBe(false);
     // expect(rig.busy).toBe(false);
   });
   ```

   `busy` erst nach dem zweiten Schritt: ein Lock-on bleibt `busy`, solange
   der letzte `step()` die Kamera bewegt hat (`#followMoved`,
   `CameraRig.ts:886`), auch wenn die Feder schon eingerastet ist — so wie im
   Test »trails the object by smooth …« darüber.

   Der zweite Fall ist der, der eine echte Untergrenze verlangt: `1 / 1e-300`
   ist endlich, aber `ω · 1e9` läuft über, `(gap + t) · decay` wird
   `Infinity · 0 = NaN`. Ein Schutz nur gegen `ω = Infinity` hielte ihn nicht.
   Nachgerechnet in Zug 0 mit der Formel aus `cameraTrack.ts:252–257`:
   `smooth` 1e-320 → `[NaN, NaN]` bei Lücke 0,5 und bei Lücke 0;
   `smooth` 1e-300, Lücke 1e9 → `[NaN, NaN]`; `smooth` 1e-6, Lücke 1e9,
   `dt` 1/60 und `dt` 1e-3 → `[0, -0]`.

3. **Neue Datei `src/stage/cameraSpring.ts`** (intern, nicht in
   `public-api.ts`). Inhalt, Kommentare in diesem Sinn:

   ```ts
   /**
    * The slots of {@link advanceSpring}: the time constant `smooth` of the spring in seconds and the
    * time of the step in seconds, then the gap of each axis — position minus goal — and its velocity:
    * `[smooth, delta, gapX, velocityX, gapY, velocityY]`. A typed array rather than arguments: V8 boxes
    * a fraction handed to a call it does not inline, and one such a call answers.
    * @internal
    */
   export const springSlots = new Float64Array(6);

   /**
    * The least time constant the spring takes, in seconds; a smaller `smooth` above 0 counts as this
    * one. Below it `ω = 1 / smooth`, or `ω` times a gap, may overflow, and `Infinity · 0` would write
    * `NaN`; at it a step of any frame rate closes the gap at once. @internal
    */
   export const MIN_SPRING_SMOOTH = 1e-6;

   // the spring has reached its goal where the gap falls below 1e-4 across its axes: |e|² < 1e-8
   const SETTLED_SQUARED = 1e-8;

   /**
    * Advances the critically damped spring in `slots` by the time of its step, on the first `axes`
    * axes, worked out exactly for a goal that stands through the step, so that it closes the gap
    * without overshooting it from rest. A step of no time moves nothing. Where the gap across the axes
    * falls below `1e-4` the spring settles: gap and velocity of each axis become 0, and it answers
    * `true`. Allocates nothing.
    * @internal
    */
   export function advanceSpring(slots: Float64Array, axes: 1 | 2): boolean {
     const smooth = slots[0]!;
     const dt = slots[1]!;
     const end = 2 + 2 * axes;
     if (dt > 0) {
       // e(t) = (e + (v + ωe)·t)·exp(−ωt), v(t) = (v − ω(v + ωe)·t)·exp(−ωt), with e the gap p − q
       const omega = 1 / (smooth > MIN_SPRING_SMOOTH ? smooth : MIN_SPRING_SMOOTH);
       const decay = Math.exp(-omega * dt);
       for (let i = 2; i < end; i += 2) {
         const gap = slots[i]!;
         const velocity = slots[i + 1]!;
         const t = (velocity + omega * gap) * dt;
         slots[i] = (gap + t) * decay;
         slots[i + 1] = (velocity - omega * t) * decay;
       }
     }
     let squared = 0;
     for (let i = 2; i < end; i += 2) squared += slots[i]! * slots[i]!;
     if (squared >= SETTLED_SQUARED) return false;
     for (let i = 2; i < end; i++) slots[i] = 0;
     return true;
   }
   ```

   Die Rechenschritte sind dieselben wie heute in `advanceTrack()` und
   `trailObject()`, in derselben Reihenfolge: über `1e-6` liefert die Feder
   bitgleiche Positionen und Geschwindigkeiten, die bestehenden Specs mit
   ihren `toBeCloseTo(…, 9)` und Schrittzahlen (`CameraRig.spec.ts`, Tests
   »critically damped«) bleiben unverändert. Die Settle-Prüfung misst die
   Lücke im Slot statt `asked − shown` nachzurechnen — ein Unterschied höchstens
   im letzten Bit an der Schwelle.

4. **`src/stage/cameraTrack.ts`**: `SETTLED` (`:230–231`) entfällt.
   `advanceTrack()` (`:241–264`) behält die Frühausfahrt
   `if (!(smooth > 0)) { track.shown = asked; track.velocity = 0; return; }`
   und geht danach über die Slots:

   ```ts
   const slots = springSlots;
   slots[0] = smooth;
   slots[1] = track.delta;
   slots[2] = track.shown - asked;
   slots[3] = track.velocity;
   advanceSpring(slots, 1);
   track.shown = asked + slots[2]!;
   track.velocity = slots[3]!;
   ```

   (eingerastet sind beide Slots 0, `asked + 0` ist `asked`). Der TSDoc von
   `advanceTrack()` sagt zusätzlich, dass die Feder `advanceSpring()` ist und
   ein `smooth` unter `1e-6` als `1e-6` zählt. Dazu `:154`: die Bedingung
   `typeof shot === 'object' && shot !== null && (shot as {isObject3D?: unknown}).isObject3D === true`
   wird `isObject3D(shot)` (Import aus `../utils/isObject3D.js`); `follow.object = shot` braucht danach
   keinen Cast mehr, wo der Guard den Typ schon schmälert.

5. **`src/stage/cameraTarget.ts`**: `SETTLED_SQUARED` (`:186–187`) entfällt.
   `trailObject()` (`:197–237`) behält `readObjectGoal()` und den Start-Zweig
   `if (!follow.started) {…}` unverändert und rechnet danach:

   ```ts
   const slots = springSlots;
   slots[0] = follow.smooth;
   slots[1] = follow.delta;
   slots[2] = follow.x - goalX;
   slots[3] = follow.vx;
   slots[4] = follow.y - goalY;
   slots[5] = follow.vy;
   const settled = advanceSpring(slots, 2);
   follow.x = goalX + slots[2]!;
   follow.vx = slots[3]!;
   follow.y = goalY + slots[4]!;
   follow.vy = slots[5]!;
   follow.trailing = !settled;
   ```

   TSDoc wie bei `advanceTrack()` ergänzen. Dazu `:37`:
   `if ((target as Partial<Object3D>).isObject3D === true) return 'object';`
   wird `if (isObject3D(target)) return 'object';`; der Typimport `Object3D`
   bleibt, solange `ObjectFollow` ihn braucht.

6. **`src/stage/CameraFlight.ts:189–191`**: die lokale Arrow-Funktion
   `isObject3D` in `readAnchors()` entfällt, Import aus
   `../utils/isObject3D.js`, die Prüfung liest sich gleich.
   **`src/stage/StageMask.ts:219`**:
   `if ((scene as Partial<Object3D> | null | undefined)?.isObject3D !== true)`
   wird `if (!isObject3D(scene))`; einen dann ungenutzten Typimport entfernen.
   Kein beobachtbarer Unterschied an allen vier Stellen — anders fiele nur
   eine Funktion mit eigenem `isObject3D: true` aus, die `utils/isObject3D.ts`
   wie in `PickRegistry` und `ParticleEmitter` schon nimmt. Danach findet
   `grep -rn "isObject3D ===\|isObject3D !==" packages/twopoint5d/src --include=*.ts`
   außer `src/utils/isObject3D.ts` nichts mehr.

7. **TSDoc in `src/stage/CameraRig.ts`**: an `CameraMoveOptions.smooth`
   (`:111–116`) und `CameraLerpOptions.smooth` (`:167–174`) je den Satz
   »A `smooth` above 0 and below `1e-6` counts as `1e-6`.« hinter die
   Settle-Angabe. Sonst nichts an dieser Datei — sie gehört Paket 10i.

8. **Doku**, jeweils derselbe Satz, kein Wort über den Defekt:
   - `docs/stages.md:871–874` (Bullet `lerp(t)` mit `{smooth}`) und
     `:1099–1102` (Bullet »Once locked on …«): »A `smooth` above 0 and below
     `1e-6` counts as `1e-6`.«
   - `docs/proposals/camera-rig.md` §4.5 (`:859–864`): »(`trailObject()`, with
     `ω = 1 / smooth`)« wird »(`trailObject()` through `advanceSpring()` in
     `src/stage/cameraSpring.ts`, with `ω = 1 / smooth` and a `smooth` below
     `1e-6` taken as `1e-6`)«, Rest des Satzes bleibt. §4.6 (`:900–902`): »The
     spring is the exact solution `trailObject()` uses.« wird »The spring is the
     step `trailObject()` takes as well, `advanceSpring()` on one axis, with the
     same threshold.« §8 (Build order) bleibt: er erzählt, wie gebaut wurde,
     und sein Schlussabsatz gehört Paket 10i.
   - `docs/architecture.md:218–222` (Library, `packages/twopoint5d/`): in die
     Aufzählung der Teile neben `CameraRig.ts` hinter `cameraTrack.ts`
     (tracks): »`cameraSpring.ts` (the critically damped spring of a track and
     a lock-on)«.
   - `CHANGELOG.md` unter `## [Unreleased]` → `### Fixed` (heute ab Zeile 54),
     nach dem Skill `updating-changelog`, im Stil der Einträge dort (Gegenwart,
     was gilt): »a `smooth` of `CameraRig#moveTo()` or `CameraRig#lerp()` above
     0 and below `1e-6` counts as `1e-6`: the trailing of an object and the
     glide of a track stay finite for every `smooth` they take, `1e-320`
     included, and `1e-300` behind an object far away«. Kein Migrationshinweis:
     nichts bricht, über `1e-6` gleitet die Feder bitgleich.

9. **Prüfen vor dem Report**: die ganze Datei
   `src/stage/hot-path-allocations.camera-rig.spec.ts` grün (Fälle »damped
   lerp() on a track with a clip« und »a lock-on onto a moving object with
   smooth« laufen über die neue Feder), Coverage-Schwelle `src/stage/**`
   (94/88/95/95, `vite.config.ts:82`) hält, `pnpm run ci` grün.

Was nicht in dieses Paket gehört: Lift, Precompile, Platzierung und
Flight-Seite des `CameraRig` (Paket 10i), andere Stellen in `CameraRig.ts`
außer den zwei TSDoc-Sätzen, der Schlussabsatz von §8 in
`docs/proposals/camera-rig.md`.

## Abgleich (Zug 0, 2026-12-10)

- **CONS-008, Teil Feder — unverändert.** `src/stage/cameraTrack.ts:230–231`
  `SETTLED = 1e-4`, `:241–264` `advanceTrack()`; `src/stage/cameraTarget.ts:186–187`
  `SETTLED_SQUARED = 1e-8`, `:197–237` `trailObject()` — dieselbe Formel,
  `omega = 1 / smooth` an beiden Stellen (`cameraTrack.ts:252`,
  `cameraTarget.ts:214`). Seit `5ae68bb9` haben nur `0d3d5a97` und `7d97e866`
  diese Dateien berührt, die Federn nicht.
- **Defekt `smooth` → `NaN` — bestätigt.** Geprüft wird `smooth` nur auf
  »endlich, ≥ 0«: `CameraRig.ts:1623` (`assertFiniteAtLeast(smooth, …, 0)` in
  `#readMoveOptions()`), `:797` in `lerp()` (`value >= 0 && value < Infinity`,
  Ablehnung über `refuseLerp()` `:192–200`). `smooth` 0 erreicht keine Feder
  (`cameraTrack.ts:244` `!(smooth > 0)`, `CameraRig.ts:875` `follow.smooth > 0`).
  Nachgerechnet, siehe Schritt 2. Die Empfehlung »`smooth` nach unten klemmen«
  wird mit `MIN_SPRING_SMOOTH = 1e-6` umgesetzt, in der Feder selbst statt an
  den Eingängen: dort wirkt sie für beide Federn, und eine Ablehnung kleiner
  positiver Werte wäre ein Bruch der Eingabeprüfung ohne Gewinn. Warum `1e-6`:
  `ω ≤ 1e6`, `ω · gap` läuft erst bei einer Lücke über `1e302` über; schon
  unter `smooth ≈ dt / 745` ist `exp(−ω·dt)` in Double exakt 0 — bei 60 fps ab
  `smooth < 2,2e-5` —, die Untergrenze ändert also nichts, was ein Bild bei
  einer Bildrate unter rund 1300 Hz zeigt.
- **`isObject3D` — unverändert, eine Stelle mehr als gemeldet.**
  `CameraFlight.ts:189–191` lokale Kopie in `readAnchors()`; dazu dieselbe
  Prüfung von Hand an `cameraTrack.ts:154`, `cameraTarget.ts:37` und
  `StageMask.ts:219`, alle schon in `5ae68bb9` (`git show 5ae68bb9:<pfad>`).
  Gleiche Ursache — ein Helfer existiert in `src/utils/isObject3D.ts`, die
  Stellen tippen ihn nach —, also ins Paket genommen; je eine Zeile. Sonst
  nutzt die Library den Helfer schon (`PickRegistry.ts:892`, `:904`,
  `ParticleEmitter.ts:262`, `:918`, `sprites/bindings/lightOf.ts:22`,
  `planeOf.ts:57`).
- **READ-003, Teil `CameraRig` — unverändert, abgeteilt.** `CameraRig.ts`
  1804 Zeilen, seit `7d97e866` unberührt. Abgeteilt nach Regel (5) des Schnitts
  in das neue Paket 10i: Bugfix und Umbau bekommen je ihren Commit (`fix`
  gegen `refactor`), und ein Allokationsproblem des Umbaus — der Rig sitzt auf
  dem V8-empfindlichsten Pfad der Library, siehe Kommentar an `#followTarget()`
  `:1478–1484` — hält den Fix nicht auf. Die Abweichung von der Empfehlung für
  10i (Platzierung der Projektionen statt Flight-Seite) und ihr Grund stehen
  im Block von 10i im Plan.
- **Offene Folgen:** keine (alle `Folgen:`-Zeilen erledigter Pakete sind
  verteilt oder »keine«). **»Offene Befunde«:** kein Eintrag mit derselben
  Ursache. **Neue Nebenbefunde:** keine außer den drei `isObject3D`-Stellen,
  die ins Paket gingen.
- **Restplan:** 10i direkt hinter 10c, hängt von 10c ab (beide ändern
  `CameraRig.ts`); 10d–10h unverändert — keines berührt die Dateien von 10c
  oder 10i.

## Findings im Volltext

**CONS-008 · low · packages/twopoint5d/src/stage/DirectorShapeCache.ts:204** (Teil dieses Pakets: `src/stage/cameraTrack.ts:241`, `src/stage/cameraTarget.ts:197`) — Doppelte Helfer und wiederholte Gerüste zusammenführen

Fünf Stellen führen denselben Code doppelt, und eine Korrektur muss an jeder
Kopie einzeln nachgezogen werden:

- `over()` steht wortgleich in `DirectorShapeCache.ts` und `transitionEffects.ts`, `sourceOf()` mit leicht abweichender `null`-Semantik in `maskNodes.ts` und `transitionEffects.ts`.
- `#show()`, `#hide()`, `replace()` und `push()` des `StageDirector` wiederholen dasselbe Rückbau-Gerüst (Uses nehmen, Runs beenden, im `catch` zurückgeben, `throwCollected`) voll ausgeschrieben; eine vergessene Stelle fällt in keinem Typcheck auf.
- In `stage-art/` gibt es `messageOf` und `bit` je zweimal, die Paar-Prüfung als `pairOf` und `assertPair`.
- Die kritisch gedämpfte Feder steht für Track (1D, `cameraTrack.ts`) und Lock-on (2D, `cameraTarget.ts`) je einzeln da, mit derselben Settle-Schwelle; ein sehr kleines `smooth` macht `omega = 1 / smooth` an beiden Stellen zu `Infinity`.
- `CameraBasedVisibility` und `RectangularVisibilityArea` tragen dasselbe Ergebnis-Gerüst für `IMap2DVisibleTiles` getrennt; ein neues Feld des Vertrags muss an vier Stellen identisch geschrieben werden.

Empfehlung: `over()` einmal als `@internal` exportieren und `sourceOf()` mit
einem Parameter für das Verhalten bei `null` anbieten; im Director einen
privaten Helfer, der die Effekt-Masken nimmt, den variablen Teil als Callback
ausführt und Rückbau samt Disposed-Zweig einheitlich erledigt; die
Stage-Art-Helfer je einmal führen; für die Feder einen Schritt-Helfer über
Typed-Array-Slots (der Hot-Path-Regel gegen Boxing folgend) und `smooth` nach
unten klemmen; für die Visibilitoren ein kleines internes Ergebnisobjekt mit
`serveFromCache()` und `emptyResult()`.

**Nebenbefund · low · packages/twopoint5d/src/stage/CameraFlight.ts:189–191** — lokale Kopie von `isObject3D` in `readAnchors()` statt `src/utils/isObject3D.ts` (vorbestehend, gemeldet von Paket 4); dazu in Zug 0 gefunden, gleiche Ursache: `cameraTrack.ts:154`, `cameraTarget.ts:37`, `StageMask.ts:219` prüfen `isObject3D` von Hand.

## Verlauf

- 2026-12-10 Zug 0: Detailplan steht · CONS-008 (Feder) unverändert an
  `cameraTrack.ts:241–264`, `cameraTarget.ts:197–237` · `NaN` nachgerechnet
  (`smooth` 1e-320; 1e-300 bei Lücke 1e9) · `isObject3D`: `CameraFlight.ts:189–191`
  unverändert, dazu `cameraTrack.ts:154`, `cameraTarget.ts:37`,
  `StageMask.ts:219` aufgenommen · READ-003 (`CameraRig`) nach neuem Paket 10i
  abgeteilt · keine offenen Folgen, nichts aus »Offene Befunde« · Modell
  mittlere Stufe, Effort medium
- 2026-12-10 Zug 1: Implementierer beauftragt (sonnet, effort medium), Report nach
  `paket-10c.impl-0.json`
- 2026-12-10 Zug 2: Report FERTIG · neu `src/stage/cameraSpring.ts`, geändert `cameraTrack.ts`, `cameraTarget.ts`, `CameraFlight.ts`, `StageMask.ts`, `CameraRig.ts`, `CameraRig.spec.ts`, `docs/stages.md`, `docs/proposals/camera-rig.md`, `docs/architecture.md`, `CHANGELOG.md` · Charakterisierungs-Spec grün auf altem Code, 4 Regressionsfälle rot vor dem Fix (Lock-on `NaN`; Track bleibt am ersten Key stehen, `step()` false) · Arbeitsbaum schmutzig · Verify `pnpm run ci` exit=0 (`paket-10c.verify.log`)
- 2026-12-10 Zug 3: Review (sonnet, medium) · CONS-008 Feder behoben, `isObject3D` an allen vier Stellen behoben · wichtig: `docs/proposals/camera-rig.md:872–873` §4.6 nennt die Feder noch in `cameraTrack.ts` · klein: Kommentar `cameraSpring.ts:12–13` »any frame rate« zu weit; `MIN_SPRING_SMOOTH` exportiert, nur lokal genutzt (bleibt, Detailplan); Commit-Message »below 1e-6« schloss 0 ein (in dieser Datei berichtigt) · Diff `paket-10c.diff`
- 2026-12-10 Zug 4 Runde 1: §4.6 und Kommentar `cameraSpring.ts` per Resume an denselben Implementierer (sonnet, medium)
  Runde 1 zurück: FERTIG, §4.6 nennt `cameraSpring.ts`, Kommentar auf »Bildrate unter rund 1300 Hz« · Verify `pnpm run ci` exit=0 (`paket-10c.verify-1.log`) · Nach-Review auf `paket-10c.diff-1` beauftragt (sonnet, medium)
- 2026-12-10 Zug 5: committet 6ae6e9d5 (Verify `paket-10c.verify-1.log` exit=0, Nach-Review `paket-10c.review-1.json`: beide Befunde behoben, keine neuen)

## Urteil des Reviewers

- CONS-008, Teil Feder: behoben — `cameraTrack.ts` (`advanceTrack()`) und `cameraTarget.ts` (`trailObject()`) rufen `advanceSpring()` aus `src/stage/cameraSpring.ts`, eine Settle-Schwelle, `smooth` geklemmt in `cameraSpring.ts` (`Math.max(smooth, MIN_SPRING_SMOOTH)`)
- Nebenbefund `isObject3D`: behoben — `CameraFlight.ts:190`, `cameraTrack.ts:156`, `cameraTarget.ts:39`, `StageMask.ts:220` über `src/utils/isObject3D.ts`
- Kleine Befunde: `MIN_SPRING_SMOOTH` exportiert, nur lokal genutzt (bleibt, `@internal`); Kommentar und Commit-Message in Runde 1 bzw. Zug 3 berichtigt
- Abweichung des Implementierers: `Math.max` statt Ternär (Biome `useMathMinMax` mit `--error-on-warnings`), gleichwertig für `smooth > 0`
- Nebenbefund an die Queue: `CameraFlight.ts:65` TSDoc von `FlightEnd` verstümmelt (→ Scope)
