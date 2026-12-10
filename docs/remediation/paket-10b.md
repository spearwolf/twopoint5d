# Paket 10b — StageDirector und Transition-Knoten: ein `over()`, ein `sourceOf()`, ein Rückbau-Gerüst

Gehört zu `./remediation-plan.md`. Dort stehen Marke, Hash und der Stand des
Laufs, hier die Einzelheiten dieses Pakets. Bei Widerspruch gilt der Plan.

- Findings: CONS-008 (low), Teil Director und Transition-Knoten
- Ziel: `over()` und `sourceOf()` stehen in `src/stage/` je einmal, `sourceOf()` mit einem Parameter für das Verhalten bei `null`, und `#show()`, `#hide()`, `replace()` und `push()` des `StageDirector` nehmen ihre Effekt-Masken und bauen zurück — `catch`, Disposed-Zweig, `throwCollected` — über einen privaten Helfer, statt das Gerüst viermal auszuschreiben.
- Modell: stärkste Stufe
- Effort: medium
- Dateien:
  - `packages/twopoint5d/src/stage/transitionEffects.ts`
  - `packages/twopoint5d/src/stage/maskNodes.ts`
  - `packages/twopoint5d/src/stage/DirectorShapeCache.ts`
  - `packages/twopoint5d/src/stage/StageDirector.ts`
  - `packages/twopoint5d/src/stage/StageDirector.spec.ts` (drei neue Fälle)
  - `packages/twopoint5d/src/stage/StageDirector.masks.spec.ts` (zwei neue Fälle)
  - nichts sonst: kein CHANGELOG, keine Guide-, Katalog- oder Architektur-Doku (Begründung unter »Entscheidungen in Zug 0«)

## Regeln des Schnitts (aus Paket 10, gelten hier)

1. Verhalten bleibt. Das Paket nennt keinen Bugfix; jede bestehende Spec bleibt in ihren Erwartungen unverändert grün — kein Testtitel, keine Assertion, keine Meldung ändert sich.
2. Eine Verhaltenszusage, die heute nur im Code oder Kommentar steht, wird **vor** dem Umbau als Spec festgehalten (Schritt 1 unten). Diese Specs sind Charakterisierungstests: sie laufen auf dem unveränderten Code grün, und genau das gehört in den Report.
3. `pnpm test:allocations` und die Coverage-Schwellen halten. Keiner der vier Stack-Aufrufe liegt im Messfenster eines Allokationstests (`hot-path-allocations.director.spec.ts` ruft `replace()` nur vor `measureSettledBytes()`/`bytesPerFrame()`), Closures und ein kleines Objekt je Aufruf sind dort also kein Befund.
4. Keine neue Datei. `over()` und `sourceOf()` ziehen in das bestehende `transitionEffects.ts`, der Helfer ist privat im `StageDirector`. Nichts davon kommt in `src/stage/public-api.ts` (benannte Exportlisten seit Paket 10 — einfach nicht eintragen).

## Vorgehen

### Schritt 1 — Charakterisierungs-Specs zuerst, auf dem unveränderten Code grün

Sechs neue Fälle. Erst schreiben, dann `cd packages/twopoint5d && pnpm vitest --run src/stage/StageDirector` laufen lassen, **bevor** Schritt 2–4 etwas am Quellcode ändert; der grüne Lauf kommt mit den sechs Titeln in den Report. Fixture-Namen sind die der jeweiligen Datei (`director`, `a`, `b`, `c`, `frame()`, `once`, `OnStageTransitionEnd`, `crossfade`, `fakeStage` in `StageDirector.spec.ts`; `stars`, `level`, `nextLevel`, `inkIn`, `ordered()`, `snapshot()`, `fakeStage` in `StageDirector.masks.spec.ts`). Die Regeln für Testcode aus `AGENTS.md` gelten (kein `any`, kein `@ts-*`).

In `StageDirector.spec.ts`, im `describe('a listener that changes the stack')` (ab `:863`), hinter `replace() refuses a slot a listener of the end it causes took out, and lets nothing join` (`:879`):

1. `it('hide() refused by a listener that took its slot out and threw keeps the refusal first, the error of the listener behind it', …)`
   Aufbau wie `:868` (`director.setStack([a]); director.replace(a, b, {duration: 1}); frame();`), der `once(director, OnStageTransitionEnd, …)`-Listener ruft `director.remove(b)` und wirft danach `const listener = new Error('listener: OnStageTransitionEnd threw')`. `director.hide(b, {effect: crossfade(), duration: 0.2})` im `try`, Fehler fangen. Erwartet:
   - `toBeInstanceOf(AggregateError)`
   - `message` gleich `'StageDirector#hide(): more than one error on the way back from a stack a listener changed'`
   - `errors[0]` ist ein `Error` mit `message` `'StageDirector#hide() cannot hide the stage "b": a listener of OnStageTransitionEnd changed its slot'`
   - `errors[1]` ist `listener` (`toBe`), `errors` hat Länge 2
   - `director.transitions` gleich `[]`
2. `it('replace() refused by a listener that took its slot out and threw keeps the refusal first, the error of the listener behind it', …)`
   Derselbe Aufbau, Aufruf `director.replace(b, c, {effect: crossfade(), duration: 0.2})`. Erwartet:
   - `message` gleich `'StageDirector#replace(): more than one error on the way back from a change that was refused'`
   - `errors[0].message` gleich `'StageDirector#replace() cannot replace the stage "b": a listener of OnStageTransitionEnd changed its slot'`
   - `errors[1]` ist `listener`, Länge 2
   - `director.has(c)` ist `false`, `director.transitions` gleich `[]`
3. `it('push() refused by a listener that shrank the stack below its `at` and threw keeps the refusal first, the error of the listener behind it', …)`
   Aufbau nach dem Vorbild von `StageDirector.masks.spec.ts:838`: `const x = fakeStage('x'); director.setStack([a, b, x]); director.hide(x, {duration: 1});`, `once(director, OnStageTransitionEnd, …)` ruft `director.remove(a)` und wirft `listener`. Aufruf `director.push(x, {at: 2, duration: 1})` im `try`. Erwartet:
   - `message` gleich `'StageDirector#push(): more than one error on the way back from a stack a listener changed'`
   - `errors[0].message` gleich `'StageDirector#push(): at must be a whole number from 0 to 1, got 2'`
   - `errors[1]` ist `listener`, Länge 2

Im selben `describe`, hinter `hide() and replace() answer a cancelled transition when a listener of an end they cause disposes the director` (`:940`):

4. `it('hide(), replace() and push() throw the error of a listener of an end they cause that disposes the director, and start nothing', …)`
   Schleife wie in `:940` über drei Aufrufe — `() => director.hide(b, {effect: crossfade(), duration: 0.2})`, `() => director.replace(b, c, {effect: crossfade(), duration: 0.2})`, `() => director.push(c, {below: 'freeze', effect: crossfade(), duration: 0.2})` —, je mit `director = new StageDirector(); director.setStack([a]); director.replace(a, b, {duration: 1}); frame();` und `once(director, OnStageTransitionEnd, () => { director.dispose(); throw new Error('end'); })`. Erwartet je: `expect(change).toThrow('end')`, `director.isDisposed` ist `true`, `director.transitions` gleich `[]`.

In `StageDirector.masks.spec.ts`, im `describe`, das `push() gives the uses of its effect masks back when a listener shrinks the stack below its `at`` (`:838`) und `hide() refused by a listener that took its slot out gives the masks of its effect back` (`:853`) enthält — dort sind `inkIn`, `inkStage`, `nextLevel` in Reichweite —, hinter `:853`:

5. `it('replace() refused by a listener that took its slot out gives the masks of its effect back', …)`
   Spiegel von `:853`: `director.setStack([stars]); director.replace(stars, level, {duration: 1}); frame(); once(director, OnStageTransitionEnd, () => director.remove(level));` — dann `expect(() => director.replace(level, nextLevel, {effect: inkIn, duration: 0.2})).toThrow('StageDirector#replace() cannot replace the stage "level": a listener of OnStageTransitionEnd changed its slot')`, `expect(ordered()).not.toContain('ink')`, `expect(director.has(nextLevel)).toBe(false)`, und mit Kommentar `// the mask drives nothing` `expect(() => director.show(nextLevel, {effect: inkIn, duration: 1})).not.toThrow()`.
6. `it('show() whose layer refuses to join gives back the uses of the masks of its effect', …)`
   Hinter `push() whose slot mask refuses to join gives back the uses of the effect masks` (`:924`), nach deren Muster: `const broken = fakeStage('broken'); broken.resize.mockImplementation(() => { throw new Error('broken: no size'); }); director.setStack([stars, level]); const before = snapshot();` — dann `expect(() => director.show(broken, {effect: inkIn, duration: 1})).toThrow('broken: no size')`, `expect(snapshot()).toEqual(before)`, `expect(ordered()).not.toContain('ink')`, und mit Kommentar `// the mask drives nothing and its stage left the director` `expect(() => director.replace(level, nextLevel, {effect: inkIn, duration: 1})).not.toThrow()`.

(Fall 4 deckt drei Aufrufe in einer Schleife. Läuft einer davon auf dem unveränderten Code **rot**, ist die Annahme des Plans falsch: nicht umbauen, sondern als `BLOCKIERT` mit Ausgabe melden.)

### Schritt 2 — `over()` einmal, in `transitionEffects.ts`

- `transitionEffects.ts:154–157`: `function over(…)` wird `export function over(…)`, TSDoc darüber:
  ```ts
  /**
   * `top` over `bottom`, both premultiplied.
   * @internal
   */
  ```
- `DirectorShapeCache.ts:203–206`: die lokale `over()` samt ihrem TSDoc löschen. Import `:30` wird `import {over, type StageTransitionEffect, textureSource} from './transitionEffects.js';`. In `:6` fällt `float` aus dem `three/tsl`-Import (`import {texture, uniform, uv} from 'three/tsl';`) — `float` steht in der Datei nur in der gelöschten `over()` (`grep -n "float(" DirectorShapeCache.ts` vor dem Umbau: nur `:205`). Aufrufer `:609`, `:613` bleiben wörtlich.
- Kein Importzyklus: `DirectorShapeCache.ts` importiert schon aus `transitionEffects.ts` (`textureSource`), `transitionEffects.ts` importiert weder `DirectorShapeCache.ts` noch `maskNodes.ts`.

### Schritt 3 — `sourceOf()` einmal, in `transitionEffects.ts`, mit `whenNull`

- `transitionEffects.ts:458–465` ersetzen durch (an derselben Stelle, hinter `NOTHING`):
  ```ts
  /**
   * The source of `node` for the node of a transition or a mask: a `TextureNode`, or the texture
   * node of a node that has one — the `PassNode` of a `Stage2D`. `null` and `undefined` are
   * {@link NOTHING} where `whenNull` is `'nothing'`, and refused where it is `'refuse'`. A refusal
   * is a `TypeError` under `subject` that names `role`.
   * @internal
   */
  export function sourceOf(
    node: StageTransitionSourceNode,
    subject: string,
    role: string,
    whenNull: 'nothing' | 'refuse',
  ): StageTransitionSource {
    if (node == null && whenNull === 'nothing') return NOTHING;
    if (isTextureNode(node)) return textureSource(node);
    if (hasTextureNode(node)) return textureSource(node.getTextureNode());
    const kinds = whenNull === 'nothing' ? 'a TextureNode, a PassNode or null' : 'a TextureNode or a PassNode';
    throw new TypeError(
      `${subject}: ${role} must be ${kinds}, got ${node == null ? describeValue(node) : describeThreeValue(node, 'isNode')}`,
    );
  }
  ```
  `hasTextureNode(null)` und `hasTextureNode(undefined)` antworten `false` (`(node as …)?.getTextureNode`, `:438–439`), ein Null-Guard davor ist nicht nötig.
- `transitionEffects.ts:496–497`: `from: sourceOf(from, 'createTransitionNode', 'from', 'nothing'),` und `to: sourceOf(to, 'createTransitionNode', 'to', 'nothing'),`.
- `maskNodes.ts:53–59`: die lokale `sourceOf()` löschen. `:73–74`: `const contentSource = sourceOf(content, 'createMaskNode', 'content', 'refuse');` und `const maskSource = sourceOf(mask, 'createMaskNode', 'mask', 'refuse');`.
- `maskNodes.ts` Importe: aus `./transitionEffects.js` bleiben `type StageMaskSource`, `type StageTransitionSourceNode`, `textureSource`, dazu neu `sourceOf`; `hasTextureNode`, `isTextureNode` und `type StageTransitionSource` fallen weg. Die Importe von `describeThreeValue` (`:3`) und `describeValue` (`:4`) fallen weg — beide stehen nur in der gelöschten `sourceOf()`.
- Die Meldungen bleiben Zeichen für Zeichen; `maskNodes.spec.ts:17–25` und `transitionEffects.spec.ts:134–136` halten sie.

### Schritt 4 — ein Rückbau-Gerüst im `StageDirector`

**Neuer privater Helfer** in `StageDirector.ts`, direkt hinter `#finishRunsWith()` (`:1521–1526`):

```ts
/**
 * Runs `change` — the part of a call to the stack that ends runs, checks the stack again and lets
 * a stage join — under the uses of `effectMasks`, and gives back what the call holds where it does
 * not go on. The uses are taken first, unless `usesHeld` says the caller has taken them. A `change`
 * that throws refuses the call: `undo` runs, the uses go back, and its error is thrown first, the
 * errors of listeners in `errors` behind it, as `<subject>: more than one error on the way back
 * from <wayBack>`. A `change` that answers `undefined` has met a director a listener disposed:
 * `undo` runs and the uses go back as well, `errors` are thrown as the errors of listeners of the
 * change, and the answer is `undefined`, for the caller to answer a cancelled transition. Otherwise
 * the answer is the one of `change`, and the uses stay with the transition the caller begins.
 */
#changeUnderMasks<T>(
  subject: string,
  wayBack: string,
  effectMasks: readonly StageMask[],
  usesHeld: boolean,
  errors: unknown[],
  change: () => T | undefined,
  undo?: (errors: unknown[]) => void,
): T | undefined {
  let usesMasks = usesHeld;
  let result: T | undefined;
  try {
    if (!usesMasks) {
      this.#masks.use(subject, effectMasks, errors);
      usesMasks = true;
    }
    result = change();
  } catch (error) {
    // the original error stays the first of what is thrown: the listeners that threw on the way back are not lost
    const collected = [error, ...errors];
    undo?.(collected);
    if (usesMasks) this.#masks.unuse(effectMasks, collected);
    throwCollected(collected, `${subject}: more than one error on the way back from ${wayBack}`);
  }
  if (result === undefined) {
    // the call ends as one that met a disposed director: what it held goes back
    undo?.(errors);
    if (usesMasks) this.#masks.unuse(effectMasks, errors);
    throwCollected(errors, changeThrew(subject));
  }
  return result;
}
```

`change` antwortet `undefined` genau dort, wo der heutige Code in seinen Disposed-Zweig geht, und sonst einen Wert, der nie `undefined` ist. Die vier Aufrufer:

**`#show()` (`:572–629`)** — der erste `try`/`catch` um `this.#masks.maskSlot(…)` (`:584–593`, Meldung `a mask stage that refused to join`) bleibt **wörtlich** stehen: er läuft vor `use()`, damit die Maskenstage des Slots zuerst beitritt. Ab `let usesMasks = usesHeld;` (`:594`) bis zum `return this.#begin(…)` wird daraus:

```ts
let at = 0;
const layer = this.#changeUnderMasks(
  subject,
  'a change that was refused',
  effectMasks,
  usesHeld,
  errors,
  () => {
    this.#finishRunsWith(stage, errors);
    // a listener of an end that disposed the director leaves nothing to change: no layer joins
    if (this.#ignoresChanges()) return undefined;
    if (this.#slotWithEnd(stage)) {
      throw new Error(`${subject} cannot take the stage ${describeValue(stage.name)}: that stage is in the stack already`);
    }
    this.#masks.refuseDriven(subject, effectMasks);
    // only now: a run that ended with nothing has taken its slot out, and `at` counts the stack
    // as it stands after the runs this call ended
    at = this.#slotIndexAt(subject, opts?.at);
    return this.#join(subject, stage, errors);
  },
  (collected) => this.#masks.unmaskSlot(slot, collected),
);
if (!layer) return this.#cancelledHandle(undefined, stage);
this.#slots.splice(Math.min(at, this.#slots.length), 0, slot);
return this.#begin(slot, undefined, layer, options, effectMasks, errors);
```

TSDoc von `#show()` (`:565–571`, der Satz steht in `:569–570`): der Satz »The errors of listeners go into `errors`, for the caller to throw; a refusal is thrown here, with them behind it.« wird »The errors of listeners go into `errors`, for the caller to throw — on a director a listener disposed they are thrown here, as is a refusal, with them behind it.« Der Rest bleibt.

**`#hide()` (`:655–695`)** — ab `const errors: unknown[] = [];` (`:662`) bis einschließlich des `if (ignored) {…}`-Blocks:

```ts
const errors: unknown[] = [];
const kept = this.#changeUnderMasks(subject, 'a stack a listener changed', effectMasks, false, errors, () => {
  if (slot.run) this.#endRun(slot, 'to', 'finished', errors);
  // a listener of the end that disposed the director leaves nothing to change
  if (this.#ignoresChanges()) return undefined;
  if (!this.#slots.includes(slot) || slot.layer?.stage !== stage) {
    throw new Error(
      `${subject} cannot hide the stage ${describeValue(stage.name)}: a listener of OnStageTransitionEnd changed its slot`,
    );
  }
  this.#masks.refuseDriven(subject, effectMasks);
  return slot;
});
if (!kept) return this.#cancelledHandle(stage, undefined);
```
Was danach kommt (`runBelow`, `#begin`, `throwCollected(errors, changeThrew(subject))`), bleibt.

**`replace()` (`:704–755`)** — der Kommentar `// the mask stages join first, so a mask the ending run used stays and is not joined again` bleibt über dem Aufruf; ab `const errors: unknown[] = [];` (`:723`) bis einschließlich des `if (!toLayer) {…}`-Blocks:

```ts
const errors: unknown[] = [];
const toLayer = this.#changeUnderMasks(subject, 'a change that was refused', effectMasks, false, errors, () => {
  if (slot.run) this.#endRun(slot, 'to', 'finished', errors);
  this.#finishRunsWith(to, errors);
  // a listener of an end that disposed the director leaves nothing to change: `to` does not join
  if (this.#ignoresChanges()) return undefined;
  if (!this.#slots.includes(slot) || slot.layer?.stage !== from) {
    throw new Error(
      `${subject} cannot replace the stage ${describeValue(from.name)}: a listener of OnStageTransitionEnd changed its slot`,
    );
  }
  if (this.#slotWithEnd(to)) {
    throw new Error(`${subject} cannot take the stage ${describeValue(to.name)}: that stage is in the stack already`);
  }
  this.#masks.refuseDriven(subject, effectMasks);
  return this.#join(subject, to, errors);
});
if (!toLayer) return this.#cancelledHandle(from, to);
```
Danach bleibt `#begin(…)` samt `throwCollected` stehen.

**`push()` (`:766–827`)** — der lange Kommentar über `const errors` bleibt; ab `const errors: unknown[] = [];` (`:788`) bis einschließlich `const belowLayer = belowSlot?.layer;` (`:814`):

```ts
const errors: unknown[] = [];
const changed = this.#changeUnderMasks(subject, 'a stack a listener changed', effectMasks, false, errors, () => {
  this.#finishRunsWith(stage, errors);
  // a listener of an end that disposed the director leaves no stack to look `at` up in; one
  // that shrank the stack below `at` makes the look-up throw
  if (this.#ignoresChanges()) return undefined;
  let belowSlot = this.#slots[this.#slotIndexAt(subject, opts?.at) - 1];
  while (below === 'freeze' && belowSlot?.run) {
    this.#endRun(belowSlot, 'to', 'finished', errors);
    if (this.#ignoresChanges()) return undefined;
    belowSlot = this.#slots[this.#slotIndexAt(subject, opts?.at) - 1];
  }
  // an object, so that a stack with no slot below is no answer of a disposed director
  return {belowLayer: belowSlot?.layer};
});
if (!changed) return this.#cancelledHandle(undefined, stage);
const {belowLayer} = changed;
```
Der Rest (`#show(…, true, errors)`, Freeze-Block, `throwCollected`) bleibt.

**Nicht anfassen:** `show()`, `hide()`, `pop()` (rufen `#show()`/`#hide()` unverändert), `setStack()` mit seinem eigenen Rückbau, `DirectorMasks` (`use()`, `unuse()`, `maskSlot()`, `unmaskSlot()`), `changeThrew` (`:152`).

### Schritt 5 — Format und Prüfung

- Importlisten und Umbrüche nach Biome: `pnpm exec biome check --write` mit den sechs geänderten Pfaden (nicht `pnpm run format` über das ganze Repo).
- Iteration: `cd packages/twopoint5d && pnpm vitest --run src/stage`, dann `pnpm test:allocations` und `pnpm test:coverage` im Root.
- Verify (Gate, im Repo-Root): siehe unten.

## Warum der Umbau verhaltensgleich ist (für Implementierer und Reviewer)

- **`use()` im `try` des Helfers** statt davor (heute bei `#hide()`, `replace()`, `push()`): wirft `use()`, gibt es seine eigenen Uses selbst zurück und wirft `[error, ...errors.splice(before)]` (`DirectorMasks.ts:151–166`). Im Helfer landet das im `catch` mit `usesMasks === false`, also ohne `unuse()` und ohne `undo`; `errors` ist in diesen drei Aufrufern davor leer (frisch angelegt direkt vor `use()`), `collected` hat damit genau ein Element, und `throwCollected()` wirft es unverändert (`utils/throwCollected.ts`). Gleiches Ergebnis wie heute. Bei `#show()` steht `use()` schon heute im `try`.
- **Disposed-Signal**: `change` antwortet `undefined` genau dort, wo der heutige Code den Disposed-Zweig nimmt — `#show()` bei `!layer`, `replace()` bei `!toLayer` (`#join()` antwortet `undefined` nur, wenn der Director entsorgt ist, `:1536–1595`), `#hide()` bei `ignored`, `push()` bei `#ignoresChanges()` nach dem `try` (der heutige `break` in der Schleife wird `return undefined`).
- **`throwCollected(errors, changeThrew(subject))` im Disposed-Zweig auch für `#show()`**: heute wirft erst der Aufrufer. `show()` wirft unmittelbar nach `#show()` dieselben Fehler mit derselben Meldung (`:561–562`). `push()` läuft nach `#show()` noch durch den Freeze-Block; auf einem entsorgten Director ist der wirkungslos, weil `dispose()` `#slots` leert und jeden Layer per `#release()` aus `#layers` nimmt (`:1404–1418`, `#release()` ab `:1635`), sodass `#slotOfLayer(this.#layers.get(stage))` `undefined` ist. Das verworfene `#cancelledHandle()` hat keine Nebenwirkung am Director (`StageTransitionInternals.create(…, undefined)` und `settle`, `:1841–1848`).
- **Reihenfolge des Rückbaus** bleibt: erst `undo` (`unmaskSlot`), dann `unuse`, wie heute im `catch` und im Disposed-Zweig von `#show()`.

## Entscheidungen in Zug 0

- `over()` und `sourceOf()` ziehen nach `transitionEffects.ts`, nicht in eine neue Datei: `DirectorShapeCache.ts` und `maskNodes.ts` importieren schon aus ihr, ein Zyklus entsteht nicht, und Regel 4 des Schnitts spart damit den Eintrag in der Architektur-Doku.
- `sourceOf()` bekommt neben `whenNull` auch `subject` und `role`, weil die beiden heutigen Kopien unter verschiedenen Aufrufen melden (`createTransitionNode`, `createMaskNode`); `whenNull` als String-Literal statt `boolean`, damit der Aufruf ohne Blick in die Signatur lesbar bleibt. Folgt der Empfehlung des Audits (»mit einem Parameter für das Verhalten bei `null`«).
- Der Helfer nimmt `change` als Callback mit Rückgabewert statt einer Erfolgsmeldung mit Zuweisungen an äußere Variablen: so bleibt `layer`/`toLayer` nach der Prüfung auf `undefined` als `Layer` typisiert, und eine vergessene Disposed-Prüfung fällt nicht mehr still durch — die Lücke, die das Audit benennt. `push()` antwortet ein Objekt, weil »kein Slot darunter« ein gültiges Ergebnis ist; das eine Objekt je `push()` liegt außerhalb jedes Allokations-Messfensters.
- Der erste `try`/`catch` in `#show()` um `maskSlot()` bleibt eigenständig: er läuft vor dem Nehmen der Uses (die Maskenstage des Slots tritt zuerst bei, »a mask stage that refuses to join leaves every run as it was«), und ihn in den Helfer zu ziehen, änderte die Reihenfolge der Joins und damit `OnStageAdded`.
- Kein CHANGELOG, keine Guide- oder Katalog-Doku: veröffentlichte Fläche und Verhalten bleiben gleich (Konvention »Docs wachsen mit dem Feature« greift erst bei öffentlichem Verhalten). `packages/twopoint5d/docs/architecture.md` §2 `stage/` nennt weder `maskNodes.ts` noch `transitionEffects.ts` noch Director-Interna dieser Art (`:255–274`) — nichts nachzuziehen.
- Modell stärkste Stufe: der Umbau berührt die wiedereintretenden Listener-Pfade des Directors (Listener, die den Stack ändern oder den Director entsorgen) und muss verhaltensgleich sein; die Director-Pakete 3, 7 und 8 liefen ebenso. Effort medium: Code ist exakt vorgegeben, die sechs Spec-Szenarien sind zu bauen.

## Verify

`pnpm run ci` (im Repo-Root; das Gate samt `test:allocations`, `test:coverage`, `test:browser`)

## Commit

`refactor(stage): share over() and sourceOf() among the nodes of transitions, masks and the director's shapes, and let the director take and give back the masks of an effect in one place`

## Abgleich (Zug 0, 2026-12-10)

- `over()`: `DirectorShapeCache.ts:204–206` und `transitionEffects.ts:155–157` wortgleich — unverändert (`git diff 5ae68bb9 HEAD` berührt `DirectorShapeCache.ts` nur außerhalb, `transitionEffects.ts` gar nicht).
- `sourceOf()`: `maskNodes.ts:53–59` (wirft bei `null`/`undefined`, `createMaskNode: … must be a TextureNode or a PassNode`) und `transitionEffects.ts:458–465` (`NOTHING` für `null`/`undefined`, `createTransitionNode: … must be a TextureNode, a PassNode or null`) — unverändert, `maskNodes.ts` seit `5ae68bb9` unberührt.
- Rückbau-Gerüst: `StageDirector.ts` `#show()` `:572`, `#hide()` `:655`, `replace()` `:704`, `push()` `:766` — unverändert, dieselben Zeilen wie in `5ae68bb9` (die Hunks seither beginnen erst bei `:1098`); das Audit zeigte mit `:584` in den `maskSlot`-`try` von `#show()`.
- Abdeckung vorher: AggregateError-Meldung nur für `show()` (`StageDirector.masks.spec.ts:374`); Uses-Rückgabe bei Ablehnung für `hide()` (`:853`) und `push()` (`:838`, `:924`), nicht für `replace()` und nicht für `show()` ohne Slot-Maske; Disposed-Zweig mit Listener-Fehler nur für `show()` (`StageDirector.spec.ts:1080`) — daher die sechs Fälle in Schritt 1.

## Findings im Volltext

**CONS-008 · low · packages/twopoint5d/src/stage/DirectorShapeCache.ts:204** — Doppelte Helfer und wiederholte Gerüste zusammenführen
(weitere Fundstellen: `transitionEffects.ts:155`, `maskNodes.ts:53`, `StageDirector.ts:584`, `stage-art/StageArt.ts:141`, `stage-art/loadLayerFiles.ts:47`, `stage-art/artLayout.ts:29`, `stage/cameraTrack.ts:241`, `stage/cameraTarget.ts:197`, `map2d/RectangularVisibilityArea.ts:78` — dieses Paket nimmt nur die ersten vier; Feder → 10c, `stage-art/` → 10f, Visibilitoren → 10h)

Fünf Stellen führen denselben Code doppelt, und eine Korrektur muss an jeder Kopie einzeln nachgezogen werden:

- `over()` steht wortgleich in `DirectorShapeCache.ts` und `transitionEffects.ts`, `sourceOf()` mit leicht abweichender `null`-Semantik in `maskNodes.ts` und `transitionEffects.ts`.
- `#show()`, `#hide()`, `replace()` und `push()` des `StageDirector` wiederholen dasselbe Rückbau-Gerüst (Uses nehmen, Runs beenden, im `catch` zurückgeben, `throwCollected`) voll ausgeschrieben; eine vergessene Stelle fällt in keinem Typcheck auf.
- In `stage-art/` gibt es `messageOf` und `bit` je zweimal, die Paar-Prüfung als `pairOf` und `assertPair`.
- Die kritisch gedämpfte Feder steht für Track (1D, `cameraTrack.ts`) und Lock-on (2D, `cameraTarget.ts`) je einzeln da, mit derselben Settle-Schwelle; ein sehr kleines `smooth` macht `omega = 1 / smooth` an beiden Stellen zu `Infinity`.
- `CameraBasedVisibility` und `RectangularVisibilityArea` tragen dasselbe Ergebnis-Gerüst für `IMap2DVisibleTiles` getrennt; ein neues Feld des Vertrags muss an vier Stellen identisch geschrieben werden.

Empfehlung: `over()` einmal als `@internal` exportieren und `sourceOf()` mit einem Parameter für das Verhalten bei `null` anbieten; im Director einen privaten Helfer, der die Effekt-Masken nimmt, den variablen Teil als Callback ausführt und Rückbau samt Disposed-Zweig einheitlich erledigt; die Stage-Art-Helfer je einmal führen; für die Feder einen Schritt-Helfer über Typed-Array-Slots (der Hot-Path-Regel gegen Boxing folgend) und `smooth` nach unten klemmen; für die Visibilitoren ein kleines internes Ergebnisobjekt mit `serveFromCache()` und `emptyResult()`.

## Verlauf

- 2026-12-10 Zug 0: Detailplan steht · CONS-008 (Teil Director/Transition-Knoten) an allen vier Fundstellen unverändert, `StageDirector.ts:584` des Audits liegt im `maskSlot`-`try` von `#show()` · keine offenen Folgen unter erledigten Paketen · aus »Offene Befunde« nichts mit derselben Ursache · keine neuen Nebenbefunde · Restplan unverändert · Modell stärkste Stufe, Effort medium
- 2026-12-10 Zug 1: Implementierer beauftragt (stärkste Stufe, claude-opus-5-5, effort medium), Report nach `paket-10b.impl-0.json`
- 2026-12-10 Zug 2: Report `FERTIG`, Charakterisierungs-Specs auf unverändertem Code grün · geändert `transitionEffects.ts`, `maskNodes.ts`, `DirectorShapeCache.ts`, `StageDirector.ts`, `StageDirector.spec.ts`, `StageDirector.masks.spec.ts` · Arbeitsbaum schmutzig · Verify `pnpm run ci` exit=0 (`paket-10b.verify.log`)
- 2026-12-10 Zug 3: Reviewer (stärkste Stufe, effort medium) — CONS-008 behoben, verhaltensgleich, ein kleiner Befund · Diff `paket-10b.diff`, Report `paket-10b.review-0.json`
- 2026-12-10 Zug 4: keine Runde (nur ein kleiner Befund)
- 2026-12-10 Zug 5: committet 8d652a33, Verify `paket-10b.verify.log` exit=0 (kein Code seit dem Lauf geändert)

## Urteil des Reviewers

- **CONS-008 (Teil Director und Transition-Knoten): behoben.** `over()` nur noch in `transitionEffects.ts:154–161` (`@internal`), `DirectorShapeCache.ts:30` importiert es, `float` aus dem `three/tsl`-Import gefallen · `sourceOf()` nur noch in `transitionEffects.ts:461–477` mit `whenNull`, Aufrufer `maskNodes.ts:73–74` (`'refuse'`) und `transitionEffects.ts:512–513` (`'nothing'`) · Rückbau-Gerüst einmal in `StageDirector#changeUnderMasks()`, genutzt von `#show()`, `#hide()`, `replace()`, `push()`; der `maskSlot`-`try` in `#show()` eigenständig · `public-api.ts` unberührt · Konventionen eingehalten, Commit-Message ohne ID und ohne Rückblick.

## Kleine Befunde

- `StageDirector.ts` `#show()`, Disposed-Zweig beim Aufruf aus `push()`: entsorgt ein Listener in `#show()` den Director (etwa über `OnStageAdded` beim Join der Slot-Maske von `push(stage, {mask})`) und wirft, wirft jetzt `#show()` statt das Ende von `push()` — gleiche Fehler, gleiche Meldung (dasselbe `subject`), der übersprungene Freeze-Block ist auf einem entsorgten Director wirkungslos. Kein Test hält diesen Pfad mit Listener-Fehler fest; absichern ließe er sich mit einem `push(…, {mask})`-Fall und `once(director, OnStageAdded, () => { director.dispose(); throw … })`.
