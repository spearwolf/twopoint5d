# Paket 2 — StageDirector und StageRenderer

Gehört zu `./remediation-plan.md`. Dort stehen Marke, Hash und der Stand des
Laufs, hier die Einzelheiten dieses Pakets. Bei Widerspruch gilt der Plan.

- Findings: BUG-003 (high), BUG-007 (medium), BUG-008 (medium), BUG-009 (medium), BUG-010 (medium), BUG-011 (medium), RES-002 (medium)
- Ziel: Der Stapel von Stages bleibt auch dann richtig, wenn Listener ihn umbauen, Transitions umkehren oder Directors verschachtelt sind, und zeichnet und hält nur, was er zusagt.
- Modell: stärkste Stufe (Re-entrancy über synchrone Events in einer Klasse von 1900 Zeilen; die Fehler sieht man nur, wenn man den Ablauf mitten im Aufruf verfolgt)
- Effort: high
- Dateien (alle Pfade ab `packages/twopoint5d/`, wo nichts anderes steht):
  - Code: `src/stage/StageDirector.ts`, `src/stage/DirectorMasks.ts`, `src/stage/directorSlots.ts`, `src/stage/DirectorShapeCache.ts`, `src/stage/transitionEffects.ts`, `src/stage/StageRenderer.ts`, `src/stage/StageRendererComposition.ts`, `src/stage/StageRendererDraw.ts`, `src/stage/StageRendererHostLink.ts`
  - Specs: `src/stage/StageDirector.spec.ts`, `src/stage/StageDirector.masks.spec.ts`, `src/stage/StageDirector.onDemand.spec.ts`, `src/stage/StageDirector.shapes.spec.ts`, `src/stage/StageRenderer.spec.ts`
  - Browser-Tests: `packages/twopoint5d-testing/test/stage-transitions.test.js`, `packages/twopoint5d-testing/test/stage-pipeline.test.js` (Repo-Wurzel)
  - Doku: `docs/stages.md`, `docs/proposals/stage-transitions.md`, `docs/proposals/stage-masks.md`, `docs/proposals/stage-post-process.md`, `docs/architecture.md`, `CHANGELOG.md`

## Vorgehen

Die Reihenfolge ist frei, jeder Schritt steht für sich; Schritt 2 ist der große und
baut auf Schritt 1 (dem Fix in der Basisklasse) auf. In jedem Schritt zuerst der
Regressionstest, rot sehen, dann der Fix; der rote Lauf gehört in den Report.
Vorher `AGENTS.md` lesen (»Rules you cannot read off the code«) und für den
CHANGELOG `.claude/skills/updating-changelog/SKILL.md`. Während der Arbeit nur die
Specs unter `src/stage` laufen lassen, nie zwei Testläufe nebeneinander.

Zeilennummern gelten für den Stand 379e7b37.

### 1. `StageRenderer#add()` und `#remove()` prüfen nach ihren Events neu (BUG-011)

Tests in `src/stage/StageRenderer.spec.ts`, `describe('add / remove')`, mit
`sr.resize(64, 64)` vorab und einem `Stage2D(new OrthographicProjection('xy|bottom-left'))`,
dessen `OnStageResize`-Listener (`once`) jeweils eingreift. Alle Fälle sind am gebauten
Paket nachgestellt, der Wert in Klammern ist der heutige:

- er disposed die Stage → `sr.stages` leer (1), kein `OnStageAdded`;
- er disposed `sr` → `sr.stages` leer (1);
- er ruft `sr.add(stage)` → genau ein Eintrag (2), genau ein `OnStageAdded`, und ein `remove()` leert die Liste;
- dasselbe mit einem Kind-`StageRenderer`, der einen anderen Halter `p` hat und die Stage trägt:
  disposed der Listener `sr`, bleibt `child.parent === p` (heute verwaist: `undefined`);
- er ruft `sr.resize(32, 32)` → Stage und Item tragen 32×32 (64, bis zum nächsten `resize()`);
- `remove(child)`, dessen `OnStageRemoved`-Listener (`on`, nicht `once`) `sr.add(child)` ruft: das Kind
  steht einmal in `stages`, `child.parent === sr` (heute »Maximum call stack size exceeded«).

Fix in `add()` (Zeile 1201 ff.):

1. Private Methode `#canTakeIn(stage: IStage): boolean` — `!this.#disposed && !this.hasStage(stage)
   && (stage as {isDisposed?: unknown}).isDisposed !== true`, mit einem Satz TSDoc, warum: der
   `resize()` einer Stage und der Auszug eines Kindes laufen durch Listener.
2. Breite, Höhe und `pixelRatio` vor `this.resizeStage(item, …)` in lokale Konstanten; danach:
   gilt `#canTakeIn(stage)` noch und hat dieser Renderer inzwischen eine andere Größe, bekommt die
   Stage sie mit einem zweiten `resizeStage()` — einmal, keine Schleife (ein Listener, der immer
   wieder die Größe ändert, darf nicht hängen; und verglichen werden die lokalen Konstanten,
   nicht das Item, das eine Überschreibung ohne `super.resizeStage()` nie beschreibt).
3. Danach, für jede Stage und **vor** `child.#hostLink.leave(errors)`:
   `if (!this.#canTakeIn(stage)) return this;` — ein Kind behält so seinen Halter.
4. Nach `leave()`: `if (!child.#hostLink.leave(errors) || !this.#canTakeIn(stage)) { throwCollected(errors, ADD_THREW); return this; }`.
5. TSDoc von `add()`: zwei Sätze — ein Listener des `resize()`, der diesen Renderer oder die Stage
   disposed oder die Stage selbst hinzufügt, beendet den Aufruf, ohne sie ein zweites Mal
   aufzunehmen; gibt er diesem Renderer eine andere Größe, bekommt die Stage sie vor dem Beitritt.

Fix in `remove()` (Zeile 1347): `if (stage instanceof StageRenderer && stage.parent === this && !this.hasStage(stage))`,
Kommentar: ein Listener von `OnStageRemoved` darf das Kind wieder aufnehmen. Die Reihenfolge der
Events bleibt (Spec »remove() of a child sends OnStageRemoved at the renderer while the child still names it«).

### 2. Listener bauen den Stapel während eines Joins oder Auszugs um (BUG-007)

Leitregel, an der sich jeder Fall entscheidet: **Das Ergebnis ist dasselbe, als hätte der
Listener direkt nach dem Beitritt gehandelt.** Eine Stage, die er herausnimmt, ist
draußen und ihre Transition `'cancelled'`; eine Maskenstage, die er herausnimmt, verlässt
ihren Slot, und ein `matte()` darüber endet als `'cancelled'`. Die eine Ausnahme steht schon in
`docs/stages.md` (»Events« unter »The transition«): nimmt er die Stage aus dem Slot, den der
Aufruf ändert, oder stellt er die neue schon in den Stapel, wird der Aufruf mit einem Fehler abgelehnt.

**Tests** in `src/stage/StageDirector.spec.ts`, `describe('a listener that changes the stack')`, mit
echten `Stage2D`s, wo eine Stage disposed wird (die `fakeStage()` sendet kein Event). Die
Zustandsprüfung jedes Falls als kleiner Helper: `names(director.stack)`,
`director.stages.length` (die Renderer der Basis) und `director.orderedStages.length` passen
zusammen — ein Geister-Layer ist genau eine Abweichung zwischen den dreien. In eckigen
Klammern steht, was das gebaute Paket heute tut, wo es nachgestellt ist:

| Listener (`once`) | Aufruf | erwartet |
| --- | --- | --- |
| `OnStageAdded`: `x.dispose()` | `show(y)` über `[x]` | Stapel `[y]`, 1 Renderer [x bleibt] |
| `OnStageRemoved`: `x.dispose()` | `hide(y)` aus `[x, y]` | Stapel leer |
| `OnStageAdded`: `add(z)` | `show(y)` über `[x]` | `[x, y, z]`, drei Renderer, drei geordnet; so antwortet heute schon `show(z)` im selben Listener [z in `stages`, nicht im Stapel] |
| `OnStageRemoved`: `add(z)` | `hide(y)` aus `[x, y]` | `[x, z]` [z in `stages`, nicht im Stapel] |
| `OnStageAdded`: `remove(x)` | `show(y)` über `[x]` | `[y]` |
| `OnStageAdded`: `y.dispose()`, die Stage selbst | `show(y)` | `'cancelled'`, Stapel und `stages` leer [Geister-Layer, `'finished'`] |
| `OnStageAdded`: `remove(y)`, y einmal ein `Stage2D`, einmal ein `StageRenderer` | `show(y)` | `'cancelled'`, leer [`StageRenderer`: Geister-Layer] |
| `OnStageResize` an y: `y.dispose()` | `show(y)` | `'cancelled'`, leer [Geister-Layer] |
| `OnStageAdded`: `add(y)` | `show(y)` | y einmal, keine Ausnahme |
| `OnStageAdded` (`on`): `show(y)` | `show(y)` | y einmal im Stapel; der innere Aufruf wird abgelehnt, sein Fehler kommt aus dem äußeren [Endlosrekursion] |
| `OnStageRemoved` (`on`): `add(y)`, y ein `StageRenderer` | `hide(y)` | y wieder im Stapel, `y.parent === director` [Endlosrekursion] |
| `OnStageAdded`: `hide(x)` | `replace(x, y)`, einmal sofort und einmal mit `{duration: 1}` | Fehler »cannot replace the stage "x": a listener of the join changed its slot«, Stapel und `stages` leer [y bleibt als Renderer ohne Slot] |
| `OnStageAdded`: `y.dispose()` | `setStack([y, z])`; y tritt zuerst bei | `[z]` |

In `src/stage/StageDirector.masks.spec.ts`, `describe('a disposed StageMask')` oder daneben:

- `setMask(x, m)`, der Listener des Joins der Maskenstage ruft `hide(x)`: Stapel und `stages` leer [Maskenstage bleibt];
- `show(x, {mask: m})`, der Listener des Joins von x ruft `remove(maskStage)`: x steht unmaskiert, `maskOf(x)` ist `undefined`;
- `replace(level, nextLevel, {effect: matte({mask: fog}), duration: 1})`, der Listener des Joins von
  `nextLevel` ruft `remove(fogStage)`: `'cancelled'`, Stapel `[…, level]`, `nextLevel` nicht in `stages`;
- dasselbe, wenn der Listener die Maskenstage in ihrem eigenen Join herausnimmt.

**Fix** in `StageDirector.ts`:

1. Das Feld `#internalCall` und jede Benutzung fallen weg. An seine Stelle tritt
   `readonly #joining = new Map<IStage, StageRenderer>()`: die Stages, deren Renderer die Basis gerade
   aufnimmt, je mit diesem Renderer. Kommentar: ein Listener dieses Beitritts ruft in den Director
   zurück, der von der Stage noch keinen Layer kennt.
2. `add(stage)`: nach dem Weg eines disposed Directors (`return super.add(stage)`, bleibt)
   `if (this.#joining.has(stage)) return this;` — sie ist schon unterwegs —, sonst wie heute über `show()`.
3. `remove(stage)`: ohne Layer `return super.remove(this.#joining.get(stage) ?? stage);` — der Renderer einer
   Stage, die gerade beitritt, verlässt die Basis, und `#join()` findet ihn dort nicht mehr.
   Nicht aus `#joining` löschen: die Basis ruft `remove()` selbst, wenn ein Kind seinen Halter verlässt
   (`StageRendererHostLink#leave()`), auch mitten in seinem Wiederbeitritt.
4. `#join()`:
   - nach der Prüfung auf `known`: steht `stage` in `#joining`, `throw new Error(…)` mit
     `${subject} cannot take the stage ${describeValue(stage.name)}: that stage is joining this director right now`;
   - `this.#joining.set(stage, renderer)` vor `super.add(renderer)`, `this.#joining.delete(stage)` im `finally`;
     der `catch` bleibt, wie er ist;
   - nach dem Block für `isDisposed`: hat ein Listener die Stage wieder herausgenommen —
     `!this.hasStage(renderer) || (wrapped && !renderer.hasStage(stage))` —, den Renderer über die neue
     Methode aus Punkt 5 gehen lassen und `undefined` antworten;
   - TSDoc: `undefined` heißt »kein Layer«, wegen eines disposed Directors oder weil ein Listener die Stage herausnahm.
5. `#leaveBase(renderer, wrapped, errors)`: `super.remove(renderer)`, dann bei `wrapped` `renderer.dispose()`, jeder
   Fehler nach `errors`. Das ist das heutige Ende von `#release()`, das sie ebenfalls benutzt; die Rückgabe der
   Pass-Target-Skala auf 1 bleibt in `#release()`. `#release()` verliert sein `#internalCall++`.
6. `#releaseUnused(layer: Layer | undefined, errors)`: lässt den Layer gehen, wenn ihn kein Slot mehr zeigt
   (`!this.#isReferenced(layer)`), Fehler nach `errors`. Ersetzt die drei gleichen `try`-Blöcke in
   `#begin()`, `#endRun()` und `#dropLayer()` — in `#dropLayer()` neu mit der Prüfung: ein Listener, der die
   Stage während des Auszugs wieder zeigt, verlöre sonst ihren Layer unter dem Slot.
7. `#changeUnderMasks()`:
   - `if (!usesMasks) usesMasks = this.#masks.use(subject, effectMasks, errors);`, `change()` nur mit `usesMasks`;
   - antwortet `change()` etwas, stehen aber nicht mehr alle Maskenstages (`this.#masks.holds(effectMasks)`), ist das
     Ergebnis `undefined`: der bestehende Zweig ruft `undo`, gibt die Uses zurück und wirft die
     gesammelten Fehler, der Aufrufer antwortet eine abgebrochene Transition;
   - TSDoc nachziehen: `undefined` heißt »der Aufruf endet als abgebrochen«.
8. `#show()`: in `change` nach `#join()` und nur mit einem Layer: `this.#masks.refuseDriven(subject, effectMasks)`, und
   `slot.mask = undefined`, wenn `!this.#masks.holds([slot.mask])`. `undo` ruft zusätzlich
   `this.#releaseUnused(this.#layers.get(stage), collected)`.
9. `replace()`: die Prüfungen des Slots, von `to` und von `refuseDriven` in eine lokale Funktion
   `refuseChanged(by: string)`, gerufen vor dem Join mit `'OnStageTransitionEnd'` — der Text dieser Meldung
   bleibt Zeichen für Zeichen — und nach ihm, falls ein Layer entstand, mit `'the join'`. Dazu ein `undo`, das
   `#releaseUnused()` für `to` ruft.
10. `setStack()`: in der Join-Schleife `if (this.isDisposed) break; if (!layer) continue;` statt `if (!layer) break;`.
11. `setMask()`: steht `slot` nach `maskSlot()` nicht mehr in `#slots`, `this.#masks.unmaskSlot(slot, errors)`: die Maske geht mit dem Slot.
12. TSDoc: `show()`, `replace()`, `push()` — ein Listener, der die neue Stage in ihrem Beitritt wieder herausnimmt, macht
    die Antwort zu einer abgebrochenen Transition; `setStack()` — sie bleibt aus dem neuen Stapel; `setMask()` — der
    Slot bleibt, wie er war; `add()` und `remove()` — sie gelten auch aus einem Listener von `OnStageAdded`,
    `OnStageRemoved`, `OnAddToParent` und `OnRemoveFromParent`.

**Fix** in `DirectorMasks.ts`:

1. `use()` antwortet `boolean`: `true`, wenn jede Stage beigetreten ist; tritt eine nicht bei, gibt sie die schon
   genommenen Uses zurück (`this.unuse(masks.slice(0, i), errors)`) und antwortet `false`. TSDoc nachziehen.
2. Neu `holds(masks: readonly StageMask[]): boolean` — jede Stage der Liste ist eine Maskenstage dieses
   Directors. Indexschleife, keine Closure.
3. `maskSlot()`: `old` erst **nach** dem Join lesen; ein Listener des Joins kann die Maske des Slots gewechselt
   haben, und ihr Use bliebe sonst stehen. Der frühe Ausstieg `slot.mask === mask` bleibt vorn.

Nicht Teil dieses Schritts: `at` in `show()` und `push()` zählt den Stapel weiter so, wie er vor dem Join steht.

### 3. Laufende Transition eines inneren Directors melden (BUG-003)

1. Test in `src/stage/StageDirector.onDemand.spec.ts` neben »a running transition draws every frame, the frame
   it ends in included«: ein kontinuierlicher `StageDirector` als Layer des on-demand zeichnenden, `inner.replace(a, b, {duration: 0.04, easing: 'linear'})`
   → jeder Frame zeichnet bis zum Ende, danach `drawsIn(3)` = 0 (nachgestellt: 2 Zeichnungen in 12 Frames einer
   Transition von 1 s). Zweiter Fall: `{manual: true}` zeichnet jeden Frame, solange sie läuft. Dritter Fall: der
   innere Director in einem `StageRenderer`, der der Layer ist. Vierter Fall: `director.freeze(inner)` während der Transition
   → nach dem Frame des Freeze `drawsIn(3)` = 0.
2. Fix in `updateFrame()`, vor der Schleife in Zeile 1158 und gleich nach der Schleife, die `count` ermittelt:
   `if (count > 0) super.pictureChanged();` mit dem Kommentar, warum `super`: der eigene Pacer kennt die Transition über
   `#isRunning()`; gemeint ist der Renderer, der diesen Director hält. Die Methode reicht bis zum obersten Director durch
   und allokiert nichts.
3. `src/stage/hot-path-allocations.director.spec.ts` bleibt unverändert und muss grün bleiben (»updateFrame() with a running transition allocates nothing per call«).

### 4. Zurückgenommenes `pop()` friert wieder ein (BUG-008)

1. Tests in `src/stage/StageDirector.spec.ts`, `describe('run and freeze')`; `[game, menu]` über
   `push(menu, {below: 'freeze'})`:
   - `pop({duration: 1})`, ein paar Frames, `reverse()`, bis sie endet → `isFrozen(game)` `true`, `game.updateFrame` läuft
     nicht weiter; ein zweites `pop()` ohne Transition lässt `game` wieder laufen;
   - `pop({duration: 1}).cancel()` ebenso; `cancel('end')` und `complete()` lassen `game` laufen;
   - `run(game)` bzw. `freeze(game)` von Hand während des `pop()` bleibt über `cancel()` hinaus stehen;
   - `game` verlässt den Stapel während des `pop()` (`remove(game)`), dann `cancel()` → kein Fehler, Stapel `[menu]`;
   - `setStack([game, menu])` während des `pop()` → `game` läuft;
   - `hide(game, {duration: 1})` unter dem Menü, `pop()`, dann `cancel()` des `hide()` → `game` läuft (heute für immer
     eingefroren, nachgestellt); und umgekehrt `pop({duration: 1})`, `hide(game, {duration: 1})`, `cancel()` des `pop()`,
     dann `cancel()` des `hide()` → `game` steht.
2. Fix, einfacher als im Audit empfohlen — ohne neues Feld am Run: `slot.frozeBelow` bleibt während des `pop()`
   stehen. `#setFrozen()` und `#dropLayer()` löschen es schon heute, wenn die App den Layer von Hand setzt oder er geht;
   damit sind beide Bedingungen des Audits erfüllt.
   - Neue Methode `#setBelowFrozen(slot: Slot, frozen: boolean)`: ohne `slot.frozeBelow` nichts; sonst `frozeBelow.frozen = frozen`,
     und ist dieser Layer das `from` eines Runs (`this.#slotOfLayer(…)?.run`), dort auch `fromWasFrozen = frozen`, damit das Ende dieses
     Runs ihn in dem Zustand zurückgibt. `Run#fromWasFrozen` in `directorSlots.ts` verliert dafür `readonly`, sein TSDoc sagt es.
   - `#hide()`: statt der beiden Zeilen unter `if (runBelow && slot.frozeBelow)` nur `if (runBelow) this.#setBelowFrozen(slot, false)`.
   - `#endRun()`: bleibt der Slot mit `keep === 'from'` und einem `kept` stehen, `this.#setBelowFrozen(slot, true)`.
     Bei `hide()` und `replace()` ist der Layer darunter ohnehin noch eingefroren, dort ändert der Aufruf nichts.
   - `#removeSlot()` und die Schleife in `setStack()` tauen über dieselbe Methode auf; `#removeSlot()` löscht das Feld wie heute.
   - `Slot#frozeBelow` in `directorSlots.ts`: TSDoc »… runs again when this slot goes, and as a `pop()` begins; a `pop()` taken back freezes it again«.
3. TSDoc von `pop()` und `push()` (`opts.below`), dazu die Doku unten.

### 5. Randblöcke von `pixelate()` (BUG-009)

1. Test in `packages/twopoint5d-testing/test/stage-transitions.test.js` neben »dissolve() switches about half …«: rot nach grün,
   `pixelate({maxBlockSize: 48})`, `manual`, `progress = 0.5` auf 64 Pixeln: der zweite Block liegt mit seiner Mitte bei uv 1,125.
   Erwartet: die Pixel `(32, 32)`, `(60, 32)`, `(32, 60)`, `(32, 3)` und `(60, 60)` haben alle `[srgb(0.5), srgb(0.5), 0]` (Toleranz 3);
   heute ist der Randstreifen schwarz. Beide Zeilen 3 und 60, weil die Zeilenfolge des Read-backs vom Backend abhängt.
2. Fix in `src/stage/transitionEffects.ts`, `pixelate()`: das Raster mit `min()` auf die Mitte des letzten Pixels begrenzen,
   `min(…, vec2(1, 1).sub(vec2(0.5, 0.5).div(resolution)))`; `min` aus `three/tsl` importieren. Kommentar: ein Randblock, der über das Bild ragt,
   hat seine Mitte außerhalb, wo eine Quelle nichts zeigt.

### 6. Passes im komponierten Modus clearen auf transparentes Schwarz (BUG-010)

1. Spec in `src/stage/StageRenderer.spec.ts`, `describe('the composed mode: …')`: Renderer-Mock mit `setClearColor(new Color(0x336699), 1)`, ein `Stage2D`
   unter `RootRenderPipeline`; während `pipeline.render()` ist die Clear-Color schwarz mit Alpha 0, danach wieder `0x336699` und 1 —
   auch, wenn `pipeline.render()` wirft.
2. Browser-Tests in `packages/twopoint5d-testing/test/stage-pipeline.test.js` neben »whole-picture mode without clear leaves no tint …«, jeweils mit
   `renderer.setClearColor(new Color('#f00'), 1)`, einmal mit `new Display(host)` und einmal mit `{alpha: false}`; `pipeline.outputColorTransform = false`,
   ein grünes Quadrat links, gelesen wird rechts, wo keine Stage zeichnet:
   - zwei Stages unter `RootRenderPipeline` → RGB schwarz;
   - eine Stage mit `postProcess` (`build: ({pass}) => pass`) unter `RootRenderPipeline` → RGB schwarz, und ohne `{alpha: false}` Alpha 0;
     dieselbe Stage unter einem Renderer ohne Pipeline zeigt dasselbe.
   `rgbAt()` liest kein Alpha; dafür über `valueAt()` der Fixtures in die Pixel greifen.
3. Fix in `src/stage/StageRendererDraw.ts`: ein Paar `beginTransparentClear(renderer)` / `endTransparentClear(renderer)` nach dem Muster von
   `beginLinearOutput()` / `endLinearOutput()` — die Werte des Aufrufers warten in eigenen Feldern (`#callerClearColor`, `#callerClearAlpha`), kein Frame
   allokiert, keine Closure. `clearToTransparentBlack()` benutzt es ebenfalls; sein TSDoc-Grund (der Farbton bei `alpha: false`) wandert mit.
   Kein allgemeiner Helper für den Renderer-Zustand anderer Module: das ist ein eigenes, nicht beauftragtes Finding.
4. Fix in `src/stage/StageRendererComposition.ts`, `draw()`: nach `clearBeforePipeline(renderer)` — das eigene Clear braucht die Farbe des
   Aufrufers — `beginTransparentClear()`, `pipeline.render()` im `try`, `endTransparentClear()` im `finally`. Der Kommentar nennt den Grund:
   jeder Pass-Node cleart sein Target mit der Clear-Color des Renderers. Der Whole-Picture-Modus hat keinen Pass und bleibt.
5. Die Lookbook-Demos setzen auf keinem `WebGPURenderer` unter einer komponierenden Pipeline eine deckende Clear-Color (geprüft per grep am 2026-12-29); dort ist nichts nachzuziehen.

### 7. Shapes mit entsorgter Maske freigeben (RES-002)

1. Tests in `src/stage/StageDirector.shapes.spec.ts`, mit einem Effekt aus `matte({mask})` oder `spiedEffect()` plus `masks: [mask]`:
   - 40 Runden `await precompile(renderer, [[matte({mask})]])` und `mask.dispose()` → `RootRenderPipeline.prototype.dispose` 40-mal, bevor der Director
     disposed wird (heute 0);
   - die Maske eines nicht genannten Effekts lässt seine Shape stehen; eine Shape mit `{mask}` am Slot bleibt nach `mask.dispose()`
     (sie gilt für jede Maske mit denselben Optionen) und wird nicht neu gebaut;
   - `mask.dispose()`, während die Transition läuft und ihre Shape zuletzt gezeichnet wurde: die Pipeline bleibt bis zum nächsten Zeichnen
     und geht mit ihm;
   - `mask.dispose()`, während `compileAsync()` offen ist: nichts bis zum Ende des Compiles, dann ist sie frei, `precompile()` löst auf;
   - eine Maske, die vor dem Aufruf entsorgt wurde: `precompile()` löst weiter auf (so entschieden in `docs/proposals/stage-masks.md` §4.4),
     und die Shape bleibt nicht stehen;
   - wirft `effect.dispose()`, kommt der Fehler aus `mask.dispose()`;
   - nach `director.dispose()` bewirkt `mask.dispose()` nichts mehr.
2. Fix in `src/stage/DirectorShapeCache.ts`:
   - `CachedShape` bekommt `readonly effectMasks: readonly StageMask[]` (die Masken aller Effekte der Shape) und die Abmeldungen
     ihrer Listener. Eine private Methode baut, cacht und abonniert den Eintrag, `current()` und `#buildAndCompile()` benutzen sie; je Maske eine
     eigene Closure über `StageMaskInternals.onDispose()` — die Listener liegen in einem `Set`, eine geteilte Funktion meldete zwei Shapes zugleich ab.
   - `#disposeShape()` nimmt den Eintrag statt der Shape und meldet zuerst ab: jeder der heutigen Aufrufer (`bindTo()`, `dispose()`,
     `#evictShapes()`, `#forgetFailedShape()`) hält so keine Maske mehr.
   - `#releaseUnreachable(errors)`: jeder Eintrag, dessen `effectMasks` eine entsorgte Maske enthält, verlässt den Cache und wird freigegeben —
     außer dem, dessen `compiling` läuft, und dem mit `shape === this.#shape`, dessen Pipeline der Director noch hält. TSDoc sagt, warum er unerreichbar ist:
     der Director weist den Effekt überall ab.
   - Gerufen an drei Stellen: aus dem Listener (eigene `errors`, danach `throwCollected()` mit einem Text nach dem Muster der übrigen des
     Directors); in `current()` am Ende des Zweigs, der die Shape wechselt, mit `(this.#lettingGoErrors ??= [])`; in `#buildAndCompile()` nach dem erfolgreichen Compile.
3. TSDoc von `StageDirector#precompile()`: »What `precompile()` compiles stays until `dispose()`, until the director draws or precompiles with
   another renderer, or until a mask its effect names is disposed.« Ebenso der Kommentar an `CachedShape#pinned` und der Klassenkopf von `StageDirector`, soweit sie das Gegenteil sagen.

### 8. Doku und CHANGELOG

`docs/stages.md` (Überschriften bleiben, wie sie sind: ihre Anker sind veröffentlicht):

- »Run and freeze«: der Satz »The layer runs again as `pop()` begins« bekommt die Fortsetzung: nimmt `reverse()` oder `cancel()` das `pop()` zurück, steht er wieder,
  sobald die Transition zu Ende ist — außer die App hat ihn inzwischen von Hand gesetzt;
- »The transition«, Absatz »A listener may change the stack«: gilt auch für `OnStageAdded`, `OnStageRemoved`, `OnAddToParent` und `OnRemoveFromParent`, für `add()`, `remove()` und den
  `dispose()` einer Stage; die Stage, die in ihrem eigenen Beitritt wieder geht, ergibt eine abgebrochene Transition;
- »A director that draws on demand«, Tabelle: die Zeile »any of the above inside a `StageRenderer` that is a layer« nennt die laufende Transition eines Directors darunter — jeder Frame;
- »Composed: one pass per stage« bei »What the passes are«: jeder Pass cleart auf transparentes Schwarz, gleich welche Clear-Color der Renderer des Displays hat; für eine
  Hintergrundfarbe `scene.background` der untersten Stage oder ein `StageDirector` mit `setClearColor()`; »Adding up layers« verweist mit einem Halbsatz darauf;
- »No hitch on the first transition«, »What a transition costs« und »No hitch: `precompile()` with masks«: die kompilierte Shape eines Effekts geht mit dem `dispose()` seiner Maske.

`docs/proposals/stage-transitions.md` §4.3 (`pop()` zurückgenommen) und §7.1 (Zeile 499), `docs/proposals/stage-masks.md` §4.4 (die Shape geht mit der Maske des Effekts; angenommen wird die
entsorgte Maske weiter), `docs/architecture.md` Zeile 297 (»the 16 drawn last beside those `precompile()` pinned«): je ein Satz.
Skill `using-twopoint5d` und Katalog zeigen keine der geänderten Stellen (grep am 2026-12-29 nach `pixelate`, `precompile`, `RootRenderPipeline`, `on-demand`, `clear color`); die
Katalogeinträge `catalog/director/stage-transitions.md`, `catalog/masks-and-post-process/post-processing.md` und `catalog/display/drawing-on-demand.md` trotzdem einmal gegenlesen.

`CHANGELOG.md`, `[Unreleased]` / `### Fixed`, je Schritt ein Bullet (Schritt 1 und 2 getrennt). Schritt 6 ist ein sichtbarer Bruch: `(**BREAKING**). See the Migration Guide` und ein Block

- `####` »The clear color of the renderer under a composing pipeline«: Before `display.renderer!.setClearColor(new Color('#203040'), 1);` mit `root.pipeline = new RootRenderPipeline(display.renderer!)`,
  After `backdrop.scene.background = new Color('#203040');` auf der untersten Stage; ein Satz: ein `StageDirector` komponiert über sein eigenes `setClearColor()`.

Die übrigen Schritte stellen her, was die Doku schon zusagt, und brauchen keinen Block.

## Verify und Commit

- Verify:

  ```bash
  pnpm lint && pnpm typecheck && pnpm test:scripts \
    && pnpm nx test twopoint5d --output-style=stream -- src/stage src/display src/stage-art src/picking \
    && pnpm test:allocations \
    && pnpm test:browser --files test/stage-transitions.test.js --files test/stage-pipeline.test.js --files test/stage-post-process.test.js --files test/stage-masks.test.js --files test/stage-director-drawing-on-demand.test.js --files test/stage-renderer.test.js --files test/sprites-glow.test.js --files test/emissive-mrt-ground.test.js
  ```

  Mehrere Browser-Testdateien gehen nur mit je einem eigenen `--files`; die Dateien ohne Rendering laufen
  immer mit. Alles nacheinander: `AGENTS.md` verbietet zwei Suiten nebeneinander.
- Commit:

  ```
  fix!: keep the stack of a StageDirector whole under its listeners, and clear composed passes to transparent black

  - a listener that adds, removes or disposes a stage while another one joins or leaves changes the stack, not the base beside it
  - StageRenderer#add() looks again after every event of a join, and a listener of OnStageRemoved may put a child back
  - a resize() called from a listener of StageRenderer#resize() reaches every stage, and the older size none after it
  - a transition of a director inside one that draws on demand draws every frame
  - a pop() taken back freezes the layer below again
  - pixelate() samples inside the picture where a block reaches past its edge
  - the passes of a composing StageRenderer clear to transparent black, whatever the clear color of the renderer
  - a shape whose effect names a disposed mask goes with the mask

  BREAKING CHANGE: the clear color of the WebGPURenderer no longer shows behind the stages of a composing StageRenderer;
  set scene.background on the lowest stage, or show the stages through a StageDirector with setClearColor().
  ```

- Verlauf:
  - 2026-12-29 Zug 0: Detailplan steht · alle sieben Findings unverändert an ihrer Fundstelle · nachgestellt am gebauten
    Paket: BUG-003 (2 von 12 Frames), BUG-007 (vier Fälle), BUG-008 (`reverse()` und `cancel()`), BUG-010 (Clear-Color während `pipeline.render()`
    unverändert `336699`, 1; dazu `PassNode#updateBefore()` und `Background#update()` in three 0.188.0 gelesen), BUG-011 (alle drei Fälle),
    RES-002 (0 von 40 Pipelines) · BUG-009 nachgerechnet (Mitte des Randblocks bei uv 1,125), nicht im Browser · Folgen: Paket 1 hat keine ·
    »Offene Befunde«: der Eintrag `copiesOf.ts:35` hat eine andere Ursache und bleibt in der Queue · Restplan unverändert: Paket 3
    berührt keine dieser Dateien, kein Schnitt, keine Umsortierung
  - 2026-12-29 Zug 1: Implementierer beauftragt (Runde 0), stärkste Stufe (opus), Effort high
  - 2026-12-29 Zug 2: Report FERTIG, 20 Dateien geändert (8 Code, 5 Specs, 2 Browser-Tests, 4 Doku, CHANGELOG), Arbeitsbaum schmutzig ·
    eigener Verify-Lauf ohne Nx-Cache exit 0, Log `paket-2.verify-0.log`
  - 2026-12-29 Zug 3: Reviewer beauftragt (Runde 0, opus, high), Diff `paket-2.diff`
    · Urteil: alle sieben Findings behoben, 0 kritisch, 3 wichtig, 4 klein, 3 Nebenbefunde
  - 2026-12-29 Zug 4, Runde 1: offen W1 (ein endendes `pop()` taut einen Layer auf, den `outgoing: 'freeze'` einer anderen Transition hält),
    W2 (`remove()` der beitretenden Stage aus `OnRemoveFromParent` und `OnStageResize` geht verloren), W3 (fünf CHANGELOG-Bullets mit Vorzustand), K1–K4,
    dazu vier Nachbarfälle in `StageRenderer` mit der Ursache von BUG-011 · an denselben Implementierer (Resume, opus, high)
    · zurück: FERTIG, alles behoben, 24 Tests vorher rot · Verify exit 0 (`paket-2.verify-1.log`) · Review 1: alle Befunde der ersten Runde erledigt,
    alle sieben Findings behoben, 1 wichtig (N1), 5 klein (N2–N6), Diff `paket-2.r1.diff`
  - 2026-12-29 Zug 4, Runde 2: offen N1 (ein Satz in `docs/stages.md` zum abgelehnten Kreis stimmt nicht), dazu klein N2–N4 (TSDoc, ein Test) ·
    an einen frischen Implementierer (opus, medium: reine Doku) · N5 und N6 (Commit-Message, Dateiliste) hat der Runner nachgezogen
    · zurück: FERTIG, kein Verhalten geändert · Nachtrag derselben Runde: ein Halbsatz im CHANGELOG (`paket-2.impl-2-versuch-2.json`) ·
    Verify exit 0 ohne Nx-Cache (`paket-2.verify.log`: 513 Scripts, 2873 Specs, Allokationen, alle vier Launcher) · Review 2: freigegeben, N1–N6 erledigt,
    1 klein offen, Diff `paket-2.r2.diff`
  - 2026-12-29 Zug 5: Commit fe57c265, 22 Dateien, Arbeitsbaum sauber

## Urteil des Reviewers

Drei Runden desselben Reviewers, Stand nach Runde 2 (Pfade ab `packages/twopoint5d/`, Zeilen für fe57c265):

- BUG-003: behoben — `src/stage/StageDirector.ts:1231`
- BUG-007: behoben — `src/stage/StageDirector.ts:1685`
- BUG-008: behoben — `src/stage/StageDirector.ts:1928`
- BUG-009: behoben — `src/stage/transitionEffects.ts:427`
- BUG-010: behoben — `src/stage/StageRendererComposition.ts:96`
- BUG-011: behoben — `src/stage/StageRenderer.ts:1318`
- RES-002: behoben — `src/stage/DirectorShapeCache.ts:485`

Klein, offen:

- `src/stage/StageRenderer.ts:481-484` — dem TSDoc von `resize()` fehlt die Ausnahme, die Guide und CHANGELOG nennen: lehnt eine Stage die Größe
  des späteren Aufrufs ab und fängt der Listener den Fehler, läuft der äußere Aufruf mit seiner eigenen Größe weiter.

Bewusst so gelassen: `StageDirector#add()` nimmt nur ein `remove()` desselben Beitritts zurück. Ein Kind, das ein Listener per `detach()` oder an einen
anderen Halter herausnahm, bleibt für diesen Beitritt draußen (TSDoc und Test halten es fest).

## Aufgenommene Nachbarfälle

Vorbestehend, dieselbe Ursache wie BUG-007 und BUG-011 (der Zustand wird nach synchronen Events
nicht neu geprüft) oder BUG-008; sie stehen oben in den Schritten und deshalb nicht in »Offene Befunde«.
Jeder ist am gebauten Paket nachgestellt:

- `StageDirector.ts:719` — `replace()`: nimmt ein Listener des Joins von `to` das `from` aus dem Stapel, bleibt `to` als Renderer ohne Slot (Schritt 2)
- `StageDirector.ts:940` — `setMask()`: nimmt ein Listener des Joins der Maskenstage die Stage heraus, bleibt die Maskenstage im Director (Schritt 2)
- `StageRenderer.ts:1347` — `remove()`: ein Listener von `OnStageRemoved`, der das Kind wieder aufnimmt, läuft in eine Endlosrekursion (Schritt 1)
- `StageRenderer.ts:1240` — `add()`: ein Listener des Resize, der den Renderer umskaliert, lässt die Stage auf der alten Größe (Schritt 1)
- `StageRenderer.ts:1255` — `add()`: die Größe, die ein Listener des Auszugs dem Renderer gibt, erreicht das Kind nicht (Runde 1)
- `StageRenderer.ts:1240` — `add()`: ein Resize-Listener, der `child.add(sr)` ruft, macht beide zum Halter des anderen (Runde 1)
- `StageRenderer.ts:1300` — `add()`: `OnAddToParent` geht hinaus, obwohl ein Listener von `OnStageAdded` das Kind schon herausnahm (Runde 1)
- `StageRenderer.ts:536` — `resize()`: ruft ein Listener erneut `resize()`, bekommen die übrigen Stages die alte Größe (Runde 1)
- `StageDirector.ts:1807` — ein abgebrochenes `hide()` friert einen Layer dauerhaft ein, den ein `pop()` inzwischen aufgetaut hat (Schritt 4)

Bewusst nicht angefasst, schon als Findings der `audit.html` geführt und unter der Scope-Regel (low, info):
BUG-026, BUG-027, PERF-005, RES-009, CONS-002, CONS-008, READ-003, READ-004.

## Findings im Volltext

**BUG-003 · high · packages/twopoint5d/src/stage/StageDirector.ts:1127** (auch :1068, :1158) — Laufende Transition eines verschachtelten Directors an den on-demand zeichnenden äußeren melden
Ein Director mit `drawing: 'on-demand'` hält einen Frame nur dann für »busy«, wenn in seinen eigenen Slots ein Run steht. Ein Layer, der selbst ein StageDirector ist, bringt seine Transition in updateFrame() voran, ruft dabei aber kein pictureChanged(); nur Beginn und Ende melden sich über #slotsChanged(). Der äußere Director zeichnet deshalb das erste und das letzte Bild, alles dazwischen fällt aus: Die Blende springt. docs/stages.md empfiehlt genau diese Verschachtelung (»One scene into another, as a whole«) und sagt in der Tabelle »A director that draws on demand« zu, dass eine laufende Transition jeden Frame zeichnet und alles Genannte auch innerhalb eines StageRenderer-Layers gilt. Mit dem gebauten Paket nachgestellt: ohne Verschachtelung 12 Draws für eine Transition von 1 s bei deltaTime 0,1, verschachtelt 2.
Empfehlung: In updateFrame() super.pictureChanged() rufen, solange ein Run läuft (allokationsfrei, wandert bis zum obersten Director hoch), auch bei manuellem progress. Dazu ein Test in StageDirector.onDemand.spec.ts: kontinuierlicher innerer Director unter einem on-demand zeichnenden äußeren.

**BUG-007 · medium · packages/twopoint5d/src/stage/StageDirector.ts:1020** (auch :1009, :1580, :1655, :1608) — remove() und add() eines Listeners während eines internen Joins über den Stack führen
#internalCall steht auch dann über 0, während super.add() und super.remove() ihre Events ausliefern. Ruft ein Listener von OnStageAdded, OnStageRemoved, OnAddToParent oder OnRemoveFromParent in diesem Moment remove() oder add(), landet der Aufruf ungefiltert in der Basisklasse und am Stack vorbei. Dasselbe passiert, wenn der Listener eine andere Stage2D des Stacks disposed: Der Dispose-Listener des Directors ruft remove(), die Basis kennt nur den Wrapper, nichts geschieht, und das Ereignis kommt nie wieder. Übrig bleibt ein Geister-Layer: director.stack und has() führen eine entsorgte Stage, ihr Wrapper ist leer. Umgekehrt landet eine per add() gegebene Stage in stages, aber nie im Stack und wird nie gezeichnet; show() im selben Listener funktioniert dagegen. Mit dem gebauten Paket für alle drei Fälle nachgestellt.
Empfehlung: Statt des Zählers den konkreten Renderer merken, den der Director gerade selbst hinzufügt oder entfernt, und nur für diesen an die Basis durchreichen; jeder andere Aufruf geht den normalen Weg über show() und #dropLayer(). Tests: dispose() einer zweiten Stage2D und add() einer weiteren Stage aus OnStageAdded und OnStageRemoved.
Abweichung: gemerkt wird die Stage samt Renderer und nur beim Beitritt. Beim Auszug hat `#release()` den Layer schon vergessen, der normale Weg endet dort von selbst in der Basis. Dazu prüft `#join()` nach den Events neu, sonst entsteht der Geister-Layer der eigenen Stage weiter.

**BUG-008 · medium · packages/twopoint5d/src/stage/StageDirector.ts:666** (auch :1787) — Freeze unter einem push() wiederherstellen, wenn das pop() zurückgenommen wird
pop() taut den per `below: 'freeze'` eingefrorenen Layer sofort auf und verwirft slot.frozeBelow. Wird die Transition danach mit reverse() oder cancel() zurückgenommen, bleibt der gepushte Layer im Stack, der Layer darunter läuft aber weiter: Das Pausenmenü steht wieder voll im Bild, das Spiel darunter spielt. Die Option verspricht, dass der untere Layer steht, solange der neue oben liegt, und docs/proposals/stage-transitions.md nennt reverse() ausdrücklich als Weg zurück aus der Mitte einer Transition. Für `from` stellt #endRun() den Zustand von vorher her, für frozeBelow nicht. Nachgestellt: Nach pop() + reverse() ist der Stack [game, menu], isFrozen(game) false, und game bekommt weiter updateFrame().
Empfehlung: Den aufgetauten Layer am Run festhalten und in #endRun() bei keep === 'from' wieder einfrieren und als frozeBelow eintragen, sofern er noch im Stack steht und nicht zwischendurch von Hand mit freeze() oder run() gesetzt wurde. Verhalten bei reverse() und cancel() in docs/stages.md unter »Run and freeze« festhalten.
Abweichung: kein Feld am Run, `slot.frozeBelow` bleibt einfach stehen; Grund in Schritt 4.

**BUG-009 · medium · packages/twopoint5d/src/stage/transitionEffects.ts:423** — Blockmitte in pixelate() auf das Bild begrenzen
pixelate() tastet beide Quellen in der Mitte jedes Blocks ab. Passt die Blockgröße nicht glatt in die Auflösung und ragt der letzte Block um mehr als die Hälfte über das Bild, liegt seine Mitte bei uv > 1; textureSource() liefert dort transparentes Schwarz. Am rechten und unteren Rand erscheint dann ein leerer Streifen, durch den die Clear-Farbe oder der Slot darunter scheint. Weil die Blockgröße mit dem Fortschritt stetig wächst und schrumpft, flackert der Streifen. Die Formel nachgerechnet mit maxBlockSize 32: bei 1080 Pixeln Kantenlänge 54 von 119 Zwischenschritten betroffen, bis 14 Pixel breit; bei 1920 ebenfalls 54, bis 13 Pixel.
Empfehlung: Das Ergebnis per min() auf die Mitte des letzten Pixels begrenzen (1 − 0,5 / resolution). Browser-Test unter WebGPU und WebGL 2: zwei deckende Layer, ein progress mit angeschnittenem Randblock, Randpixel ohne Clear-Farbe.

**BUG-010 · medium · packages/twopoint5d/src/stage/StageRendererComposition.ts:92** (auch StagePostProcess.ts:156) — Pass-Nodes im komponierten Modus auf transparentes Schwarz clearen
Im komponierten Modus zeichnet jeder `Stage2D`-Pass innerhalb von `pipeline.render()` mit der Clear-Color, die gerade am `WebGPURenderer` steht (three: `PassNode#updateBefore()` setzt `autoClear = true`, `Background#update()` nimmt `renderer._clearColor`). Ist sie nicht transparent-schwarz — nach `display.renderer.setClearColor(farbe)` oder bei `alpha: false`, wo three mit Alpha 1 startet —, ist jeder Pass flächig deckend: `RootRenderPipeline` addiert den Farbton einmal pro Stage, und eine Stage mit `postProcess` wird unter einem komponierenden Renderer opak, während dieselbe Stage über `renderTo()` transparent bleibt. `docs/stages.md` sagt für Post-Process-Stages ohne Einschränkung zu, dass der Pass auf transparentes Schwarz cleart. Verschachtelte Renderer, das interne Target und `StagePostProcessRun#render()` schützen sich ausdrücklich gegen genau diese Tönung, der Weg über `asPassNode()` nicht. Belegt am three-Quelltext (0.188.0), nicht durch einen Browserlauf.
Empfehlung: In `StageRendererComposition#draw()` nach `clearBeforePipeline()` die Clear-Color des Aufrufers sichern, für `pipeline.render()` auf transparentes Schwarz setzen und in `finally` zurückgeben, am besten über einen gemeinsamen Helper in `StageRendererDraw`. Dazu ein Browsertest mit zwei Stages unter `RootRenderPipeline` und einer Stage mit `postProcess`, jeweils mit deckender Renderer-Clear-Color und mit `alpha: false`.

**BUG-011 · medium · packages/twopoint5d/src/stage/StageRenderer.ts:1240** (auch :1255) — In `StageRenderer#add()` nach dem Resize der Stage den Zustand erneut prüfen
`add()` prüft `isDisposed` und `hasStage()` vor `resizeStage()`, danach nur noch für Kind-Renderer, ob dieser Renderer inzwischen disposed ist. `resize()` einer `Stage2D` feuert aber `OnStageAfterCameraChanged`, `OnStageCameraPlaced` und `OnStageResize` synchron. Entsorgt ein Listener dabei die Stage, landet sie trotzdem in der Liste; ihr `OnStageDispose` ist schon vorbei, also bleibt sie für immer drin, und im komponierten Modus wirft jeder Frame. Entsorgt er den Renderer, hält der disposed Renderer entgegen seinem TSDoc wieder eine Stage samt Subscriptions. Ruft er `add()` für dieselbe Stage auf, steht sie doppelt in der Liste und ein `remove()` lässt eine Kopie zurück. Alle drei Fälle mit einem Skript gegen `dist/` nachgestellt.
Empfehlung: Direkt vor `this.#stages.push(item)` für jede Stage erneut prüfen: Renderer disposed, Stage disposed oder Stage schon enthalten beendet den Aufruf, bereits gesammelte Fehler gehen vorher über `throwCollected()` hinaus. Je Fall ein Spec, TSDoc von `add()` ergänzen.
Abweichung: geprüft wird schon direkt nach dem Resize und für ein Kind nach seinem Auszug noch einmal, damit ein Kind seinen Halter nicht für einen Beitritt verlässt, der nicht mehr stattfindet.

**RES-002 · medium · packages/twopoint5d/src/stage/DirectorShapeCache.ts:500** (auch DirectorMasks.ts:305) — Shapes freigeben, deren Effekt eine entsorgte Maske nennt
Von precompile() gebaute Shapes sind gepinnt und werden nie verdrängt. Eine Shape hält ihren Effekt, ein matte() hält seine StageMask, und die hält ihre Stage samt Szene. Nach StageMask#dispose() weist der Director diesen Effekt überall ab, die Shape ist also unerreichbar und bleibt trotzdem mit Pipeline und Szenengraph bis zum dispose() des Directors stehen. Wer je Level ein matte() mit eigener Maske vorkompiliert, sammelt pro Level eine Pipeline und eine Szene an. Nachgestellt: 40 Runden aus precompile() und mask.dispose() geben 0 Pipelines frei, erst director.dispose() alle 40. Dass Vorkompiliertes bis dispose() bleibt, ist dokumentiert; für nachweislich tote Shapes nützt es niemandem.
Empfehlung: Shapes, deren effectMasks eine entsorgte Maske enthalten, aus dem Cache nehmen und über #disposeShape() freigeben: über StageMaskInternals.onDispose() für die Masken gecachter Effekte oder mindestens per Durchgang beim nächsten precompile() und Shape-Wechsel. Eine Shape, die gerade gezeichnet oder kompiliert wird, erst danach.
