# Paket 10g — `StageRenderer`-Hierarchie und `PanControl2D`-Cursorregel

Gehört zu `./remediation-plan.md`. Dort stehen Marke, Hash und der Stand des
Laufs, hier die Einzelheiten dieses Pakets. Bei Widerspruch gilt der Plan.

- Findings: READ-003 (low), Teile `StageRenderer` und `PanControl2D`
- Ziel: Die Hierarchiepflege des `StageRenderer` läuft über eine Stelle statt über vier — der interne `StageRendererHostLink` verlässt den alten Halter, tritt dem neuen bei und sendet die Move-Events, `parent`-Setter, `add()`, `remove()` und `dispose()` rufen ihn —, und die Cursor-Regel des `PanControl2D` (Stylesheet-Regel, Klasse, Wurzel) steht im eigenen internen Modul `src/controls/PanCursorRule.ts`.
- Modell: mittlere Stufe
- Effort: medium
- Dateien (alle unter `packages/twopoint5d/`):
  - `src/stage/StageRendererHostLink.ts`, `src/stage/StageRenderer.ts`, `src/stage/StageRenderer.spec.ts`
  - neu `src/controls/PanCursorRule.ts`; `src/controls/PanControl2D.ts`, `src/controls/PanControl2D.spec.ts`
  - `docs/architecture.md` §2 `stage/` (ein Satz)
- Kein CHANGELOG, kein Guide, kein Katalog, kein Lookbook: die veröffentlichte Fläche und das Verhalten bleiben gleich (Export-Probe im Verify).
- Verify (vom Repo-Root, wie in 10d–10f: Gate plus Export-Probe aus Paket 10, die leer bleiben muss):
  `pnpm run ci && node --input-type=module - -- packages/twopoint5d src/index.ts < /tmp/claude-1000/s/414776442876/scratchpad/remediation/paket-10.listExports.mjs | sed 's/^[^:]*: //' | tr ',' '\n' | sed 's/^ *//' | grep -v '^$' | diff /tmp/claude-1000/s/414776442876/scratchpad/remediation/paket-10.exports-before.txt -`
- Commit: `refactor: let the host link of a stage renderer carry every move between holders, and give the cursor rule of the pan control a module of its own`
- Verlauf:
  - 2026-12-10 Zug 0: Detailplan steht · READ-003 (`StageRenderer`) unverändert seit `269ae20a`, Fundstellen gegenüber Zug 0 von 10 um −1 (Paket 10 kürzte einen Kommentar in der Datei), `StageRenderer.ts` 1403 Zeilen · READ-003 (`PanControl2D`) unverändert, Fundstellen wie in Zug 0 von 10, 916 Zeilen · keine offenen Folgen, aus »Offene Befunde« nichts mit derselben Ursache · ein neuer vorbestehender Nebenbefund (`StageRenderer.ts:1318`, verrutschter Kommentar in `add()`) nach »Offene Befunde« · Restplan unverändert
  - 2026-12-10 Zug 1: Implementierer beauftragt, mittlere Stufe (sonnet), Effort medium · Brief `paket-10g.impl-0.brief.md`, Report `paket-10g.impl-0.json` im Arbeitsverzeichnis
  - 2026-12-10 Zug 2: Report FERTIG · geändert `StageRendererHostLink.ts` (149→190), `StageRenderer.ts` (1403→1352), `StageRenderer.spec.ts`, `PanControl2D.ts` (916→862), `PanControl2D.spec.ts`, `docs/architecture.md`, neu `PanCursorRule.ts` (100) · vier Charakterisierungs-Specs auf altem Code grün · Arbeitsbaum schmutzig · Verify exit=0 (`paket-10g.verify.log`), Export-Probe leer
  - 2026-12-10 Zug 3: Reviewer opus, Effort medium · READ-003 beide Teile behoben, kein kritischer, kein wichtiger Befund, ein kleiner · Diff `paket-10g.diff`, Report `paket-10g.review-0.json`
  - 2026-12-10 Zug 4: keine Runde
  - 2026-12-10 Zug 5: committet `2f3c1085` (7 Dateien), Verify aus Zug 2 (`paket-10g.verify.log`, exit=0) trägt den Commit · ein neuer vorbestehender Nebenbefund nach »Offene Befunde«

## Urteil des Reviewers (Zug 3)

- READ-003, Teil `StageRenderer`: behoben — `StageRendererHostLink.ts:84–116` (`leave()`), `:51–62` (`joinHost()`), `:70–76` (`announceJoin()`), `:33` (`parentGuard`); `StageRenderer.ts` ruft nur noch den Link: Setter `:427`, `dispose()` `:1082`, `add()` `:1227`, `:1249`, `:1298`, `remove()` `:1347`.
- READ-003, Teil `PanControl2D`: behoben — `src/controls/PanCursorRule.ts` (100 Zeilen, `@internal`), `PanControl2D.ts` hält `#cursorRule` `:181` und ruft `retain` `:373`, `putOnTarget` `:622`, `takeOffTarget` `:689`, `release` `:822`.
- Kleine Befunde: `StageRendererHostLink.ts:69` — TSDoc von `announceJoin()` sagt »once it has joined a parent renderer«, `joinHost()` ruft die Methode auch beim Beitritt zu einem Host (`:61`); Wortlaut stammte aus dem Detailplan.
- Abweichungen des Implementierers (vom Reviewer als verhaltensgleich geprüft): `joinHost()` prüft vor `announceJoin()` selbst `!isDisposed && holder === host` statt im `watcher`-Block; die zwei gleichlautenden Kommentare in `leave()` zu einem zusammengelegt; Spec 4 in neuem `describe('the cursor rule')`.
- Nebenbefund (Begründung des Urteils `→ Scope`): die Prosa am Host-Weg rechnet mit zwei Abos, `#addToHost()` nimmt mit `onRestart` drei — stand so schon vor dem Lauf (`0d49ebd7~1`), betrifft Doku, nicht den Halterwechsel.

## Abgleich (Zug 0, 2026-12-10)

`git log 269ae20a..HEAD -- src/stage/StageRenderer.ts src/stage/StageRendererHostLink.ts src/controls/` ist leer: beide Dateien stehen so, wie Zug 0 von 10 sie gesehen hat; seit dem Audit (`5ae68bb9`) haben nur Paket 7 (Clear-Accessors, Pixel Ratio), Paket 9 (`destroyAllListeners()`) und Paket 10 (ein Kommentar) sie berührt.

**`StageRenderer` — unverändert, Zeilen um −1.** `StageRenderer.ts` 1403 Zeilen. Die vier Stellen, an denen ein Renderer seinen Halter wechselt, und was jede davon selbst ausschreibt:

| Stelle | Zeilen | was sie selbst tut |
| --- | --- | --- |
| Setter `parent` | `:408–449` | Host-Weg: `#removeFromParent(errors)`, Prüfung »frei zum Beitritt« (`!this.#disposed && holder === undefined`), `#hostLink.joinHost()`, dann `emitStrict(this, OnAddToParent)` nach eigener Prüfung `:432–443` |
| `#removeFromParent()` | `:451–472` | `#hostLink.leave()`, `emitStrict(this, OnRemoveFromParent)`, `parent.remove(this)` |
| `add()` | `:1241–1348` | `stage.#parentGuard?.(this)` `:1267`, `child.#removeFromParent(errors)` und dieselbe Prüfung mit anderem Wortlaut `:1286–1293`, `child.#hostLink.joinRenderer(this)` `:1332`, `emitStrict(child, OnAddToParent)` `:1339–1345` |
| `remove()` | `:1372–1402` | `stage.#removeFromParent(errors)`, wenn das Kind noch diesen Renderer nennt `:1392–1398` |

Dazu `dispose()` `:1119–1122` (`this.#removeFromParent(errors)`), das Feld `#parentGuard` `:139–140` und im `static {}` `:871–890` die Hooks `watchHost` `:877–879` (schreibt `#hostLink.watcher`) und `guardParent` `:880–882` (schreibt `#parentGuard`).

`StageRendererHostLink.ts` (149 Zeilen, vor dem Audit in `41937df9` entstanden) hält heute schon den Halter, die Host-Abos und den `watcher`, sendet aber laut Kopfkommentar `:1–5` die Move-Events ausdrücklich nicht: »The events of a move … are the renderer's own to send«. Genau diese Trennung verteilt einen Wechsel auf vier Stellen.

**`PanControl2D` — unverändert.** 916 Zeilen. `cursorRuleName` `:57–61`, `pinnedRootOf()` `:63–72`, ein Kommentar, der auf `pinnedRootOf()` verweist `:74–75`, Felder `#cursorPanClass`, `#cursorPanRuleName`, `#cursorPanRuleRoot`, `#cursorStylesTarget`, `#styleSheetRoot` `:197–203`, Konstruktor `:339–346`, Setter `cursorPanStyle` `:375–421` (Regel ab `:394`), `#hideCursor()` `:666–672` (Klasse `:668–670`), `#restoreCursorStyle()` `:725–745` (Klasse `:737–739`), `dispose()` `:857–882` (Rückgabe der Regel `:872–876`). Der Kommentar in `PanControl2D.spec.ts:99` nennt `pinnedRootOf()`.

## Entscheidungen dieses Zugs

1. **Die eine Stelle ist der vorhandene `StageRendererHostLink`, kein neues Modul.** Das Audit nennt für den `StageRenderer` keinen Zielort. Der Link hält den Halter schon; ein neues Modul neben ihm trennte den Halter von seinen Wechseln. Der Link übernimmt die Kindseite jedes Wechsels: Verlassen samt `OnRemoveFromParent` und dem `remove()` eines Eltern-Renderers, Beitritt zu einem Host samt `OnAddToParent`, die Ankündigung eines Beitritts zu einem Renderer, dazu den Hook `parentGuard` neben dem `watcher`. Die Elternseite — die Liste der Stages, ihre Abos, `OnStageAdded`/`OnStageRemoved`, die Zyklusprüfung — bleibt in `add()` und `remove()`.
2. **`OnAddToParent` beim Beitritt zu einem Renderer bleibt zweistufig.** `joinRenderer()` setzt den Halter vor `OnStageAdded` (ein Listener von `OnStageAdded` liest `child.parent` schon als den neuen Halter), `OnAddToParent` geht erst danach hinaus (TSDoc von `add()`: »it gets its `OnAddToParent` after `OnStageAdded` went out here«). Deshalb ein eigener Aufruf `announceJoin()`; die Ungleichheit, dass `add()` `OnAddToParent` ohne Prüfung sendet, der Host-Weg nur bei unverändertem Halter, bleibt wie sie ist (Regel 1 des Schnitts).
3. **Der Link liest `this.#owner.isDisposed`, nicht `#disposed`.** Er erreicht das private Feld nicht. Der Getter (`StageRenderer.ts:1049–1051`) gibt `#disposed` zurück, keine Unterklasse der Library überschreibt ihn (`grep "get isDisposed" src/stage/` trifft für `StageRenderer` nur `:1049`), und der Setter liest am Eltern-Renderer schon heute den Getter (`parent?.isDisposed`).
4. **Kein Laufzeit-Import von `StageRenderer` im Link.** Ob der Halter ein Renderer ist, fragt der Link über `StageRendererDrawInternals.isStageRenderer()` aus `./StageRendererDraw.js` — dafür existiert der Hook (TSDoc: »asked where a runtime import of the class would close a circle«); `StageRendererDraw.ts` importiert den Link nicht.
5. **Cursor-Regel in `PanCursorRule.ts`, Klasse `PanCursorRule`.** Datei nach dem Muster der Klassenmodule in `src/stage/` (`StageRendererHostLink.ts`, `StageRendererTargets.ts`). Die Prüfung des Werts (`CSS.supports` samt Warnung, die `PanControl2D: cursorPanStyle` nennt) und der Versteck-Zustand (`HideCursorState`, die Events) bleiben im Control: das eine ist die öffentliche Ablehnung des Setters, das andere Zeigerlogik. Das Modul hält Regel, Klasse, Wurzel und das Ziel-Element der Klasse.
6. **`packages/twopoint5d/docs/architecture.md`: nur der Satz zu `StageRendererHostLink` in §2 `stage/`.** Für `controls/` gibt es keinen Abschnitt, nur die Zeile im Stapel `:44`, und die nennt keine Dateien — nach Regel 4 des Schnitts kommt `PanCursorRule.ts` dort nicht hinein.

## Vorgehen

Reihenfolge verbindlich: erst die vier Charakterisierungs-Specs auf dem unveränderten Code grün sehen (Einzellauf, Ausgabe in den Report), dann umbauen, dann dieselben Specs und das Verify.

### Schritt 1 — Charakterisierungs-Specs vor dem Umbau

Sie halten Zusagen fest, die heute nur in Kommentaren stehen (Regel 2 des Schnitts), und müssen auf dem alten Code grün sein. Einzellauf: `pnpm nx test twopoint5d -- src/stage/StageRenderer.spec.ts` bzw. `-- src/controls/PanControl2D.spec.ts`.

In `src/stage/StageRenderer.spec.ts`, `describe('parent / host wiring')`, hinter `it('add() moves a StageRenderer off the host that drove it')` (`:1362`). Jeder Listener schreibt einen String in ein `log: string[]`, die Erwartung ist `expect(log).toEqual([...])` mit genau diesen Einträgen:

1. `it('a move of a child from one renderer to another sends OnRemoveFromParent at the child, OnStageRemoved at the renderer it leaves, OnStageAdded at the one it joins and OnAddToParent at the child, each with the holder of that moment')` — `a`, `b`, `child = new StageRenderer(a)`; Listener `OnRemoveFromParent` an `child`, `OnStageRemoved` an `a`, `OnStageAdded` an `b`, `OnAddToParent` an `child`, jeder schreibt seinen Namen und was `child.parent` gerade ist (`'a'`, `'b'` oder `'none'`); dann `b.add(child)`. Erwartet: `['OnRemoveFromParent at the child, parent none', 'OnStageRemoved at a, parent none', 'OnStageAdded at b, parent b', 'OnAddToParent at the child, parent b']`.
2. `it('remove() of a child sends OnStageRemoved at the renderer while the child still names it, then OnRemoveFromParent at the child, which names none, each once')` — `a`, `child = new StageRenderer(a)`; Listener `OnStageRemoved` an `a` und `OnRemoveFromParent` an `child` wie oben; dann `a.remove(child)`. Erwartet: `['OnStageRemoved at a, parent a', 'OnRemoveFromParent at the child, parent none']`.
3. `it('a renderer that moves from one host to another has given the first its subscriptions back before OnRemoveFromParent, and names the second before OnAddToParent')` — `first = makeHost()`, `second = makeHost()`, `sr = new StageRenderer(first)`; der Listener von `OnRemoveFromParent` schreibt `` `OnRemoveFromParent: ${first._unsubs} unsubscribes at the first host, parent ${sr.parent === undefined ? 'none' : 'set'}` ``, der von `OnAddToParent` `` `OnAddToParent: parent ${sr.parent === second ? 'the second host' : 'another'}` ``; dann `sr.attach(second)`. Erwartet: `['OnRemoveFromParent: 2 unsubscribes at the first host, parent none', 'OnAddToParent: parent the second host']` (`makeHost()` hat kein `onRestart`, also zwei Abos).

In `src/controls/PanControl2D.spec.ts` neben die Fälle um `:640`/`:697`, die `Stylesheets` schon abfragen:

4. `it("a write from '' to 'auto' retains the rule both share before it gives it back")` — `control = makeControl({cursorPanStyle: ''})`, dann `mockClear()` auf `Stylesheets.retainRule` und `Stylesheets.releaseRule`, dann `control.cursorPanStyle = 'auto'`. Erwartet: `retainRule` genau einmal mit `('PanControl2D-auto', 'cursor: auto', doc.head)`, `releaseRule` genau einmal mit `('PanControl2D-auto', doc.head)`, der Aufruf von `retainRule` liegt vor dem von `releaseRule` (`mock.invocationCallOrder`), `control.cursorPanStyle` ist `'auto'`. Hält den Kommentar `PanControl2D.ts:416–417` fest: »'' and 'auto' share a rule, and the other way round it would leave the sheet only to be put there again at once«.

### Schritt 2 — `StageRendererHostLink.ts`

Neue Importe: `emitStrict` aus `@spearwolf/eventize`, `OnAddToParent`, `OnRemoveFromParent` aus `../events.js`, `StageRendererDrawInternals` aus `./StageRendererDraw.js`. `StageRenderer` bleibt ein reiner Typ-Import (`interface StageRenderer extends EventizedObject`, `StageRenderer.ts:74`, deckt `emitStrict(this.#owner, …)`).

- Kopfkommentar `:1–5` ersetzen durch:
  ```ts
  // The holder of a `StageRenderer` — a host whose frame and resize it subscribes to, or a parent
  // renderer that drives it — and every move between holders: the subscriptions at a host, together
  // with the size a host hands in as the renderer subscribes, the events of a move
  // (`OnRemoveFromParent`, `OnAddToParent`), the `remove()` through which a parent renderer lets go,
  // and the two hooks a subclass hangs on a move (`watcher`, `parentGuard`). The parent's side of a
  // nested renderer — the list of its stages — stays with `StageRenderer#add()` and `#remove()`. This
  // module is not in `public-api.ts`: only `StageRenderer.ts` reaches it.
  ```
- Kommentar an `#hostSubscriptions` `:17–21`: »otherwise leave(), called by StageRenderer#removeFromParent(), gives them up« wird »otherwise leave() gives them up«; der Rest bleibt.
- Neues Feld unter `watcher`:
  ```ts
  /** Asked by `add()` of a parent before the renderer moves; see `StageRendererInternals.guardParent()`. */
  parentGuard?: (parent: StageRenderer) => void;
  ```
- `joinHost(host: IStageRendererHost, errors: unknown[]): void` — Rückgabe entfällt (einziger Aufrufer ist der Setter). Ablauf: `this.#holder = host`; nimmt `#addToHost()` die Abos nicht, `this.#holder = undefined` und zurück (Kommentar »a host that refused a subscription does not hold this renderer« bleibt); sonst, wenn `this.#holder === host`: `this.watcher?.(host)` und, wenn außerdem `!this.#owner.isDisposed`, `this.announceJoin(errors)`. Kommentar dazu: »a listener of the size the host handed in can have disposed the renderer or given it another holder: the join ends there, and OnAddToParent is that holder's to send«. TSDoc: »Makes `host` the holder, subscribes to its resize, frame and restart, and sends `OnAddToParent` once the host holds the renderer. A host that refuses a subscription holds nothing of it and is no holder; a listener of the size the host handed in that disposes the renderer or gives it another holder ends the join before `OnAddToParent`. What the host, a stage that refuses the size or a listener throws goes into `errors`.«
- `joinRenderer(parent)` bleibt wörtlich.
- Neu, direkt danach:
  ```ts
  /** Sends `OnAddToParent` from the renderer, once it has joined a parent renderer; what a listener throws goes into `errors`. */
  announceJoin(errors: unknown[]): void
  ```
  Körper: `try { emitStrict(this.#owner, OnAddToParent); } catch (error) { errors.push(error); }`.
- `leave(errors: unknown[]): boolean` — übernimmt den Rest von `StageRenderer#removeFromParent()`. Ablauf mit `const holder = this.#holder`: gibt es einen Halter, dann wie heute `this.#holder = undefined`, `this.#unsubscribeFromHost(errors)`, `this.watcher?.(undefined)`, danach `emitStrict(this.#owner, OnRemoveFromParent)` in `try`/`catch` nach `errors`, danach, wenn `StageRendererDrawInternals.isStageRenderer(holder)`, `holder.remove(this.#owner)` in `try`/`catch` nach `errors`. Am Ende in jedem Fall `return !this.#owner.isDisposed && this.#holder === undefined;`. Die Kommentare aus `StageRenderer.ts:452–453` (»leave() clears the holder first, so the recursion … stops after one pass«, umformuliert auf »clearing the holder first stops the recursion between the two halves — this one and the `remove()` of a renderer that held this one — after one pass«) und `:457–458` (»every listener hears it, even behind one that throws …«) ziehen mit. TSDoc: »Lets go of the holder: gives up every subscription at a host, tells the watcher, sends `OnRemoveFromParent` and has a parent renderer let go through its `remove()`. What an unsubscribe, a listener or that `remove()` throws goes into `errors`. Answers whether the renderer is free to join a holder now — neither disposed nor given another holder by a listener of the move out; with no holder to leave, whether it is not disposed.«

### Schritt 3 — `StageRenderer.ts`

- Import `OnAddToParent`, `OnRemoveFromParent` (`:8–9`) entfernen — die Datei sendet beide nicht mehr; die Erwähnungen in TSDoc und Fehlermeldungen bleiben.
- `:137`: TSDoc von `#hostLink` wird »The holder of this renderer, every move between holders and the subscriptions at a host that holds it.«
- Feld `#parentGuard` samt TSDoc `:139–140` entfällt.
- `static {}`: `StageRendererInternals.guardParent = (renderer, guard) => { renderer.#hostLink.parentGuard = guard; };`
- Setter `parent`: bis einschließlich des Zweigs `if (parent instanceof StageRenderer) { parent.add(this); return; }` unverändert. Danach genau:
  ```ts
  const errors: unknown[] = [];
  // leave() answers whether a listener of the move out left this renderer free to join — neither
  // disposed nor given another holder; joinHost() sends OnAddToParent once the host holds it
  if (this.#hostLink.leave(errors) && parent) this.#hostLink.joinHost(parent, errors);
  throwCollected(errors, /* die Meldung von :447, wörtlich */);
  ```
- `#removeFromParent()` `:451–472` entfällt ganz.
- `dispose()` `:1119–1122`: `this.#hostLink.leave(errors);` mit dem Kommentar »the parent setter refuses a disposed renderer, so the detach runs on the link itself: leave() gives up the host subscriptions, sends OnRemoveFromParent and has a parent renderer let go of this one«. Reihenfolge in `dispose()` sonst unverändert.
- `add()`:
  - `:1266–1267`: `stage.#hostLink.parentGuard?.(this);`, Kommentar bleibt.
  - `:1286–1293` wird:
    ```ts
    // a renderer has one holder: a child leaves its host or the renderer that held it. A listener
    // of the move out can have disposed either renderer or given the child another holder: this
    // renderer does not take the child in then
    if (!child.#hostLink.leave(errors) || this.#disposed) {
      throwCollected(errors, ADD_THREW);
      return this;
    }
    ```
    (`leave()` läuft zuerst, dann die Prüfung von `this.#disposed` — dieselbe Auswertung wie heute.)
  - `:1332` `child.#hostLink.joinRenderer(this)` bleibt vor `OnStageAdded`.
  - `:1339–1345` wird `if (child) child.#hostLink.announceJoin(errors);`.
- `remove()` `:1392–1398` wird:
  ```ts
  // the child still names this renderer as its holder; letting go is a move both sides make,
  // whichever of them started it
  if (stage instanceof StageRenderer && stage.parent === this) stage.#hostLink.leave(errors);
  ```
- Öffentliche TSDoc von `parent`, `add()`, `remove()`, `dispose()` bleibt Wort für Wort (das Verhalten ist dasselbe).

### Schritt 4 — `src/controls/PanCursorRule.ts` (neu)

```ts
// The stylesheet rule behind the cursor a `PanControl2D` shows while it pans: the rule of one
// cursor value, retained at `Stylesheets` in the root the control names and given back there, the
// class that rule answers to, and the element that carries the class while the cursor is hidden.
// When the cursor hides and comes back is the control's to decide. This module is not in
// `public-api.ts`: only `PanControl2D.ts` reaches it.

import {Stylesheets} from '../display/Stylesheets.js';
```

- `cursorRuleName` und `pinnedRootOf()` aus `PanControl2D.ts:57–72` wörtlich hierher, samt ihren Kommentaren, nicht exportiert.
- `/** @internal */ export class PanCursorRule` mit:
  - `readonly #styleSheetRoot: HTMLElement | ShadowRoot;`
  - `#className?: string;`
  - `#ruleName?: string;` mit dem Kommentar von `PanControl2D.ts:198` (»the rule this control currently holds at Stylesheets, given back when it moves on or is disposed«)
  - `#ruleRoot?: HTMLElement | ShadowRoot;` mit dem Kommentar von `:200`
  - `target?: HTMLElement;` — TSDoc »The element that carries the class while the cursor is hidden; the control names it after its first rule stands.«
  - `constructor(styleSheetRoot: HTMLElement | ShadowRoot)` — schreibt nur das Feld.
  - `get className(): string | undefined` — TSDoc »The class of the rule held now; `undefined` until a `retain()` has gone through.«
  - `retain(cursor: string, hidden: boolean): void` — der Körper von `PanControl2D.ts:394–420` ohne die Zeile `this.#cursorPanStyle = value`, auf die neuen Feldnamen umgeschrieben (`#cursorPanClass` → `#className`, `#cursorPanRuleName` → `#ruleName`, `#cursorPanRuleRoot` → `#ruleRoot`, `#styleSheetRoot`, `this.#cursorStylesTarget` → `this.target`), die Bedingung des Tauschs `hidden && target && prevClass !== className`; alle Kommentare ziehen mit (»the fields change only after retainRule() …«, »the target carries the old class while the cursor is hidden …«, »the new rule is taken before the old one is given back …«). TSDoc: »Moves onto the rule of `cursor`, a value the control checked: retains it in the root the `styleSheetRoot` stands for now, puts its class on `target` in place of the previous one when `hidden` — the target carries the class while the cursor is hidden —, then gives the previous rule back. A `retainRule()` that throws leaves everything as it was.«
  - `putOnTarget(): void` — `if (this.#className && this.target) this.target.classList.add(this.#className);`, TSDoc »Puts the class on `target`, as the cursor hides.«
  - `takeOffTarget(): void` — dasselbe mit `classList.remove`, TSDoc »Takes the class off `target`, as the cursor comes back.«
  - `release(): void` — der Körper von `PanControl2D.ts:872–876` auf die neuen Felder; `#className` bleibt stehen wie heute `#cursorPanClass`. TSDoc »Gives the rule back to the root it was retained for and holds none afterwards; a second call does nothing.«
- Nur Deklarationen auf oberster Ebene — der `sideEffects`-Wächter aus Paket 13 verlangt keinen Eintrag.

### Schritt 5 — `PanControl2D.ts`

- Import von `Stylesheets` `:3` entfällt, neu `import {PanCursorRule} from './PanCursorRule.js';`.
- `:57–72` (`cursorRuleName`, `pinnedRootOf()`) entfallen.
- Kommentar `:74–75` wird »// by property, not by instanceof, as pinnedRootOf() in PanCursorRule.ts does: an element of another realm passes as well« (umbrochen auf die übliche Breite).
- Felder `:197–203` (`#cursorPanClass`, `#cursorPanRuleName` samt Kommentar, `#cursorPanRuleRoot` samt Kommentar, `#cursorStylesTarget`, `#styleSheetRoot`) entfallen; an ihrer Stelle:
  ```ts
  // the rule behind the cursor while panning, its class and the element that carries the class
  readonly #cursorRule: PanCursorRule;
  ```
  `#cursorPanStyle` `:194` und `#hideCursorState` `:204` bleiben.
- Konstruktor `:339–346`, Reihenfolge unverändert:
  ```ts
  // before the cursorPanStyle below: the setter retains the rule, and it has to know by
  // then which root the rule belongs in
  this.#cursorRule = new PanCursorRule(readOption(options, 'styleSheetRoot', document.head));

  this.cursorPanStyle = readOption(options, 'cursorPanStyle', 'none');
  // an option the setter refuses leaves the default standing
  if (this.#cursorRule.className == null) this.cursorPanStyle = 'none';
  this.#cursorRule.target = readOption(options, 'cursorStylesTarget', document.body);
  ```
- Setter `cursorPanStyle`: alles bis einschließlich der `CSS.supports`-Ablehnung bleibt; `:394–420` werden:
  ```ts
  // a retainRule() that throws leaves the control on the rule it holds, the getter included
  this.#cursorRule.retain(cursor, this.#hideCursorState === HideCursorState.YES);
  this.#cursorPanStyle = value;
  ```
  Dass `#cursorPanStyle` jetzt nach Klassentausch und Rückgabe der alten Regel geschrieben wird statt davor, ist unbeobachtbar: zwischen beiden kann nur `classList` oder `releaseRule()` werfen, und keins von beiden tut es für diese Namen (`cursorRuleName` kodiert alles außer `[a-zA-Z0-9-]`, `Stylesheets.releaseRule()` `src/display/Stylesheets.ts:178–200` wirft nicht).
- TSDoc des Setters `:360–374` bleibt.
- `#hideCursor()` `:668–670` wird `this.#cursorRule.putOnTarget();`; `#restoreCursorStyle()` `:737–739` wird `this.#cursorRule.takeOffTarget();`.
- `dispose()` `:872–876` wird `this.#cursorRule.release();`, der Kommentar `:869–871` darüber bleibt.
- `PanControl2D.spec.ts:99`: »pinnedRootOf() asks the root …« wird »pinnedRootOf() in PanCursorRule.ts asks the root …«. Der `vi.mock('../display/Stylesheets.js')` des Specs greift auch für `PanCursorRule.ts` (derselbe aufgelöste Modulpfad); nichts sonst ändert sich am Spec außer Fall 4.

### Schritt 6 — `packages/twopoint5d/docs/architecture.md` §2 `stage/`

`:265–267`, der Satz »`StageRendererHostLink` holds it to its holder — a host whose frame and resize it subscribes to, or a parent `StageRenderer` that drives it.« wird »`StageRendererHostLink` holds it to its holder — a host whose frame and resize it subscribes to, or a parent `StageRenderer` that drives it — and carries every move between holders: it leaves the previous one, has a parent renderer let go of it, joins the next and sends `OnRemoveFromParent` and `OnAddToParent`, while `add()` and `remove()` of the parent keep its list of stages.« Den Absatz neu umbrechen (Breite wie die Nachbarzeilen, rund 100 Zeichen).

### Schritt 7 — prüfen

- Die vier Charakterisierungs-Specs grün auf dem umgebauten Code, dazu `StageRenderer.spec.ts`, `StageDirector.spec.ts` (nutzt `watchHost`/`guardParent`, `StageDirector.ts:399–401`) und `PanControl2D.spec.ts` als Einzellauf.
- `grep -rn "#removeFromParent\|#parentGuard\|#cursorPanRule\|#cursorPanClass\|#cursorStylesTarget" packages/twopoint5d/src` trifft nichts mehr (vor dem Umbau: `StageRenderer.ts`, `StageRendererHostLink.ts:19`, `PanControl2D.ts`; das bloße `removeFromParent` ist auch three's `Object3D#removeFromParent()` und taugt nicht als Probe).
- `grep -rn "pinnedRootOf\|cursorRuleName" packages/twopoint5d/src` trifft nur `src/controls/PanCursorRule.ts`, den Kommentar in `PanControl2D.ts` und `PanControl2D.spec.ts:99`.
- Dann das Verify-Kommando oben. `pnpm test:allocations` und die Coverage-Schwellen von `src/stage/**` und `src/controls/**` laufen im Gate mit (Regel 3): der Frame-Pfad (`pictureChanged()`, die Abos in `#addToHost()`) bleibt unberührt.

## Regeln des Schnitts (aus Paket 10, für dieses Paket)

1. Verhalten bleibt — bestehende Specs bleiben in ihren Erwartungen unverändert grün.
2. Zusagen, die nur im Kommentar stehen, vorher als Spec (Schritt 1).
3. Hot-Path-Teile bleiben, `pnpm test:allocations` und die Coverage-Schwellen halten.
4. Neue Dateien intern, nicht in `public-api.ts`; die Architektur-Doku nennt sie nur, wo ihr Abschnitt die Dateien daneben schon nennt (Entscheidung 6).

## Triage (Zug 0)

- Offene Folgen: keine — alle `Folgen:`-Zeilen erledigter Pakete sind verteilt (1c → 11, 7 → 12, 10d → 13 und 14, 10e → 13, 13 → 14, 1e geprüft gegenstandslos), 14 und 10f haben keine.
- »Offene Befunde«: keiner liegt in `StageRenderer.ts`, `StageRendererHostLink.ts` oder `src/controls/`; nichts mit derselben Ursache.
- Neuer Nebenbefund, vorbestehend (`git show 5ae68bb9:packages/twopoint5d/src/stage/StageRenderer.ts`, dort `:1262–1268`): `StageRenderer.ts:1318–1320` — in `add()` steht der Kommentar »a disposed stage has no pass node left to give: the renderer lets go of it on the spot« über dem Abo von `OnStageCameraPlaced`, mit dessen Kommentar verschmolzen, statt über dem Abo von `OnStageDispose` `:1322`, das er beschreibt. Andere Ursache (Kommentar der Stage-Abos, nicht der Halterwechsel), blockiert nichts → »Offene Befunde«, low, `→ Scope`. Nicht in dieses Paket: der Implementierer meldet ihn beim Lesen von `add()` ohnehin, behebt ihn aber nicht.

## Restplan (Zug 0)

Unverändert. 10h ändert `src/map2d/` und §2 `map2d/` der Architektur-Doku; mit 10g teilt es keine Quelldatei, und die beiden Absätze der Doku liegen getrennt.

## Findings im Volltext

**READ-003 · low · `packages/twopoint5d/src/texture/TextureResource.ts:403`** (weitere Fundstellen: `TextureStore.ts:340`, `CameraRig.ts:243`, `StageArt.ts:165`, `StageRenderer.ts:352`, `PanControl2D.ts:375`, `CameraBasedVisibility.ts:595`) — Große Klassen in Verantwortlichkeiten zerlegen

Sechs Dateien tragen mehrere Verantwortlichkeiten, die nur gemeinsam zu verstehen sind: `TextureResource.ts` (1818 Zeilen: Basisklasse, drei Shape-Klassen, Friend-Zugriff über einen `static {}`-Block), `TextureStore.ts` (1544: Katalogprüfung, Schreiblogik, Abo-Maschinerie, Promise-Settlement), `CameraRig.ts` (1754: Moves, Tracks, Lift, Look, Lock-on, Flight-Seite, Precompile in über 40 privaten Feldern), `StageArt.ts` (rund 1300: Laden dreier Quellformen, Store-Following, Pose-Schreiben), die Hierarchiepflege in `StageRenderer.ts` (parent-Setter, `add()`, `remove()` über vier Stellen) und `PanControl2D.ts` (892: Tastatur, Pointer, Cursor-Stylesheet). In `CameraBasedVisibility` sind `computeVisibleTiles()` und `#findVisibleTiles()` je über 120 Zeilen lang. Ein großer Teil der Zeilen ist Prosa, die Reihenfolgen und Reentrancy trägt, die der Code nicht zeigt; die Hot-Path-Teile sind bewusst ausgerollt und durch Allocation-Specs gehalten — die stehen nicht zur Debatte.

Empfehlung: Nicht als eigener Umbau, sondern wenn eine der Dateien ohnehin angefasst wird: die Shape-Klassen der `TextureResource` in eigene Module (den `ShapeContext` über ein Symbol aus `internals.ts`), Abo-Pfad und Item-Schreiben aus dem Store, Lift/Precompile/Flight-Seite aus dem `CameraRig`, Laden und Reload aus `StageArt`, die Cursor-Regel aus `PanControl2D`, `#emptyResult()`/`#writeResult()` aus `CameraBasedVisibility`. Verhaltenszusagen, die heute nur im Kommentar stehen, vorher als Specs festhalten.

Dieses Paket deckt die Teile `StageRenderer` und `PanControl2D`; die übrigen sind mit 10d, 10e, 10f, 10i erledigt, `CameraBasedVisibility` folgt in 10h.
