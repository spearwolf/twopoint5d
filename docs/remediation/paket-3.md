# Paket 3 — Display, Texturen und Vertex-Buffer

Gehört zu `./remediation-plan.md`. Dort stehen Marke, Hash und der Stand des
Laufs, hier die Einzelheiten dieses Pakets. Bei Widerspruch gilt der Plan.

- Findings: BUG-012 (medium), BUG-013 (medium), PERF-001 (medium), BUG-014 (medium), BUG-015 (medium), BUG-016 (medium), BUG-017 (medium)
- Ziel: Frame-Loops, Renderer-Übernahme, Atlanten und Vertex-Buffer liefern nach Fehlern, Rückrufen und Größenwechseln genau das, was ihre Doku zusagt.
- Modell: mittlere Stufe (sieben lokale Fixes ohne Berührung untereinander, jeder unten bis zur Zeile beschrieben und in einer Wegwerfkopie erprobt)
- Effort: medium
- Dateien (alle Pfade ab `packages/twopoint5d/`, wo nichts anderes steht):
  - Code: `src/display/FrameLoop.ts`, `src/display/FixedFrameLoop.ts`, `src/display/Display.ts`, `src/display/canvasHandover.ts`, `src/display/types.ts` (nur TSDoc), `src/texture/AtlasTextureResource.ts`, `src/texture/textureResourceBase.ts` (nur TSDoc), `src/texture/DynamicAtlas.ts`, `src/vertex-objects/VOBufferPool.ts`, `src/vertex-objects/VertexObjectPool.ts`
  - Specs: `src/display/FrameLoop.spec.ts`, `src/display/FixedFrameLoop.spec.ts`, `src/display/Display.spec.ts`, `src/texture/TextureResource.spec.ts`, `src/texture/TextureStore.spec.ts`, `src/texture/DynamicAtlas.spec.ts`, `src/vertex-objects/VertexObjectPool.spec.ts`, `src/vertex-objects/vertex-buffers-geometry-updates.spec.ts`
  - Browser-Tests (Repo-Wurzel): `packages/twopoint5d-testing/test/display-adopt-renderer.test.js`, `packages/twopoint5d-testing/test/texture-dynamic-atlas.test.js`, `packages/twopoint5d-testing/test/vertex-objects-gpu-upload.test.js`
  - Doku: `docs/display.md`, `docs/textures.md`, `docs/resource-lifecycle.md`, `docs/proposals/dynamic-atlas-and-bitmap-text.md`, `src/vertex-objects/README.md`, `catalog/display/display.md`, `skills/using-twopoint5d/references/pitfalls.md`, `CHANGELOG.md`

## Vorgehen

Die Schritte hängen nicht voneinander ab. In jedem zuerst der Regressionstest, rot
sehen, dann der Fix; der rote Lauf gehört in den Report. Vorher `AGENTS.md` lesen
(»Rules you cannot read off the code«) und für den CHANGELOG
`.claude/skills/updating-changelog/SKILL.md`. Während der Arbeit nur die Specs der
berührten Module, nie zwei Testläufe nebeneinander.

Zeilennummern gelten für den Stand fe57c265. Die Code-Ausschnitte sind in einer Kopie
des Pakets gelaufen: alle Probe-Tests grün, dazu die 5969 bestehenden Specs von `display`,
`texture`, `vertex-objects`, `sprites`, `particles`, `text`, `map2d`, `fields`, `stage-art` und alle
174 Allokations-Fälle, ohne dass ein bestehender Spec angepasst werden musste. Kommentare
fehlen darin; sie gehören dazu, wo unten »Kommentar« steht. Nicht so gelaufen ist zweierlei: in Schritt 3 lag
der Stand der Renderer in der Probe in `Display.ts` statt in `canvasHandover.ts`, und kein Browser-Test lief.

### 1. Gerundete rAF-Zeitstempel im `maxFps`-Raster (BUG-014)

1. Test in `src/display/FrameLoop.spec.ts` nach »maxFps tolerates rAF ticks arriving slightly early«:
   `it.each([60, 120])('a maxFps of %i on a screen of that rate emits every frame, also with timestamps in whole milliseconds')`.
   Darin für `Math.floor` und `Math.round` und für 40 Startphasen (`p / 40` ms): 600 Ticks bei `round(1000 + phase + i * 1000 / hz)` → 600 Events.
   Heute fallen je nach Phase bis zu 9 % (60 Hz) und 14 % (120 Hz) aus. Dazu ein Fall, dass die Obergrenze hält: `maxFps` 60 auf 144 Hz,
   gerundet, 1440 Ticks (10 s) → 600 Events, höchstens eines Abweichung.
2. Fix in `setFps()` (Zeile 338):

   ```ts
   const interval = this.#maxFps > 0 ? 1000 / this.#maxFps : 0;
   this.#emitTolerance = Math.min(Math.max(interval * 0.02, EMIT_TOLERANCE_MS), interval / 2);
   ```

   `const EMIT_TOLERANCE_MS = 1.1;` auf Modulebene. Kommentar: WebKit gibt die Zeitstempel in ganzen Millisekunden, ein Frame kann also bis zu 1 ms vor
   seinem Rasterplatz liegen; das halbe Intervall begrenzt die Toleranz, wo `maxFps` über 450 liegt. Die mittlere Rate bleibt durch das Raster begrenzt, nicht durch die Toleranz.
3. Zwei Kommentare in den bestehenden Specs nennen die alte Toleranz (»tolerance ≈ 0.667ms«, »tolerance ≈ 0.333« samt den Schwellen daneben): nachrechnen (1,1 ms).
   TSDoc und Guide sagen nur zu, was jetzt stimmt; dort ändert sich nichts.

### 2. `reset()`, `fps` und `dispose()` aus einem `OnTick`-Listener (BUG-015)

1. Tests in `src/display/FixedFrameLoop.spec.ts`, `describe('a listener of OnTick that changes the loop')`, Loop mit 60 fps (in Klammern der heutige Wert):
   - `reset()` im zweiten Tick eines Frames von 3,5 Schritten: zwei Ticks, `OnRender` mit `alpha` 0, `tickNo` 0, `tickTime` 0 (−1, 1, 0,0167); der nächste Frame von einem Schritt sendet den Tick 0;
   - `fps = 20` im Tick eines Frames von einem Schritt: `alpha` 0 (−0,67), `tickTime` 1/60;
   - Loop auf 20 fps, `fps = 100` im Tick eines Frames von 0,065 s: zwei Ticks, `tickTime` 0,06, `alpha` 0,5 (0);
   - `dispose()` im zweiten Tick eines Frames von 3,5 Schritten: `tickNo` 1 (3), `tickTime` 1/60, kein weiterer `OnTick`, kein `OnRender`;
   - ein Listener, der `dispose()` ruft und dann wirft: der Fehler kommt unverändert aus dem Frame.
2. Fix in `[OnDisplayRenderFrame]()` (Zeile 279 ff.) mit einem Feld `#resets = 0`, das `reset()` nach seiner Prüfung auf `#disposed` um 1 erhöht:
   - vor dem Dispatch `const fixedDelta = this.#fixedDelta;` und `const resets = this.#resets;`, das Event trägt `fixedDelta`;
   - nach dem `try`/`catch` des Dispatchs `if (this.#disposed || this.#resets !== resets) break;`, danach mit der lokalen `fixedDelta` abziehen und zählen.
     Kommentar: ein Listener darf die Loop im Tick ändern; nach `reset()` und `dispose()` gehört der Tick nicht mehr zu den Zahlen der Loop, und nach einem neuen `fps` zählt er mit dem Schritt, mit dem er hinausging;
   - nach der Schleife: ist die Loop disposed, die gesammelten Fehler über `throwCollected()` werfen, falls es welche gibt, und zurückkehren — kein `alpha`, kein `OnRender`.
     Den Text der bestehenden Meldung nicht verdoppeln (eine Konstante oder ein gemeinsamer Ausgang).
3. TSDoc: `reset()` — aus einem Listener von `OnTick` endet der Frame mit diesem Tick, der nicht zählt, und `OnRender` geht mit `alpha`, `tickTime` und `tickNo` 0 hinaus;
   `fps` — ein Wechsel im Tick gilt ab dem nächsten, der laufende zählt mit seinem `fixedDelta`; `dispose()` — aus einem Listener von `OnTick` zählt der laufende Tick nicht und der Frame sendet nichts mehr.
   Der Katalogeintrag `catalog/display/fixed-timestep-loop.md` sagt nichts davon und bleibt.

### 3. Ein Renderer gehört genau einem Display (BUG-016)

Entschieden vom Nutzer (Plan, »Entscheidungen«): abgelehnt wird beides, ein freigegebener und ein gehaltener Renderer.

1. Specs in `src/display/Display.spec.ts`, `describe('constructor')`, mit `makeRenderer()` und `makeDisplayOn()`:
   - ein zweites Display auf dem Renderer eines lebenden → `Error`, das erste läuft weiter, `renderer.init` einmal gerufen;
   - nach dessen `dispose()` → `Error` mit dem anderen Text, `renderer.dispose` genau einmal;
   - ein Konstruktor, der nach der Übernahme scheitert (`resizeTo` wirft), hat den Renderer freigegeben: der nächste Versuch wird abgelehnt;
   - ein Konstruktor, der seine Optionen ablehnt (`maxFps: -1`), hat ihn nicht übernommen: der nächste Versuch gelingt.

   Browser-Tests in `packages/twopoint5d-testing/test/display-adopt-renderer.test.js`:
   - »refuses a renderer another display holds, and that display goes on drawing« (`isRunning`, `nextFrame()` löst auf);
   - »refuses a renderer a display has released« — nach `await whenReleased(renderer)` und schon direkt nach `dispose()`;
   - »refuses a renderer createRenderer answers a second time, and takes its container back out of the host«: `createRenderer` antwortet beide Male denselben Renderer, das erste Display disposed; danach hat der Host keine Kinder.
2. Fix. Der Stand liegt in `src/display/canvasHandover.ts` neben `canvasReleases` und `lostContexts`: `const rendererStates = new WeakMap<WebGPURenderer, 'held' | 'released'>();` mit Kommentar
   (kein Weg zurück: ein Display nimmt den Renderer, und sein `dispose()` gibt ihn frei; schwach, damit der Eintrag keinen Renderer hält). Dazu zwei Exporte mit TSDoc und eine Zeile:
   - `assertRendererIsFree(renderer, subject, advice)` wirft einen `Error` in den Worten unten;
   - `holdRenderer(renderer)` setzt `'held'`;
   - `releaseRenderer()` setzt als erste Anweisung `'released'` — noch bevor die Freigabe wartet.
3. In `Display.ts`:
   - im Zweig `if (isWebGPURenderer(domElementOrRenderer))` (Zeile 778) als erste Zeile die Prüfung, vor `this.#renderer = …`;
   - im `try` um `makeRenderer()` (Zeile 811) die Prüfung nach dem Bau, damit der bestehende `catch` den Container wieder herausnimmt;
   - `holdRenderer(renderer)` direkt nach `new FrameLoop(…)` (Zeile 853) und vor dem `try`, dessen `catch` `dispose()` ruft: ab da gibt ein Fehler den Renderer frei, vorher hat das Display ihn nicht genommen.

   Meldungen, Zeichen für Zeichen:
   - `new Display(): the renderer handed in belongs to another display, which releases it in its dispose() — build one for each display: new WebGPURenderer({canvas})`
   - `new Display(): the renderer handed in has been released by the dispose() of its display — build a new one: new WebGPURenderer({canvas})`
   - für `createRenderer`: `the renderer createRenderer answered` statt `the renderer handed in` und am Ende `new WebGPURenderer(params)`.
4. TSDoc: Konstruktor von `Display` (Absatz »A renderer handed in here is adopted …« und ein `@throws {Error}`), `DisplayParameters.createRenderer` in `types.ts` (ein neuer Renderer bei jedem Aufruf).
5. Doku:
   - `docs/display.md:1511-1512`: »… reports it on the console, and the other displays of the page draw their frame«;
   - `docs/display.md`, »The canvas after `dispose()`«: ein Absatz — der Renderer geht mit seinem Display, die Canvas nicht; `new Display()` lehnt einen ab, den ein Display hält oder freigegeben hat, also auch
     einen gemerkten unter React StrictMode (mount, unmount, mount): je Mount ein neuer `WebGPURenderer({canvas})`, oder die Canvas selbst hineingeben;
   - `docs/resource-lifecycle.md` §3, letzter Absatz (Zeile 240): `Display` als zweites Beispiel, mit dem Halbsatz, dass es auch einen gehaltenen ablehnt, weil es ihn übernimmt;
   - `catalog/display/display.md`, »Not for«, der Punkt »A `WebGPURenderer` that other code still needs«: auch kein zweites Display darauf;
   - `skills/using-twopoint5d/references/pitfalls.md`, »GPU contexts are limited per page«: ein Satz (ein Renderer je Display, einen gehaltenen oder freigegebenen lehnt der Konstruktor ab).
   Überschriften bleiben, wie sie sind: ihre Anker sind veröffentlicht.

### 4. Ein gescheiterter Wechsel der `atlasUrl` nimmt die alten Werte zurück (BUG-012)

Entschieden im Plan: zurücknehmen. Dieselbe Regel wie beim Bild (`#failImage()`, `textureResourceBase.ts:1066`): zurück geht, was von einer *anderen* URL kam.

1. Tests in `src/texture/TextureResource.spec.ts` neben »a cleared atlasUrl takes back …« (Helper `loadedAtlasResource()`):
   - geladen, dann eine `atlasUrl`, die 404 antwortet: `atlasJson`, `imageUrl`, `imageCoords`, `texture`, `atlas`, `frameBasedAnimations` sind `undefined`, die Textur ist disposed, genau ein `error` mit `source: 'atlas'`,
     der neuen `url` und `status: 404`; der Listener des Fehlers liest die Werte schon als zurückgenommen;
   - dasselbe mit einer Antwort, die kein Atlas-Json ist;
   - danach eine `atlasUrl`, die lädt: Atlas und Textur der dritten;
   - A geladen, B gesetzt und sofort wieder A, das nun scheitert: die Werte von A bleiben (dieselbe URL);
   - ein `atlasJson` von außen (`resource.atlasJson = resource.atlasJson`), dann eine `atlasUrl`, die scheitert: alles bleibt.

   In `src/texture/TextureStore.spec.ts`: `parse()` mit einer `atlasUrl`, die scheitert → `getAsync(id, 'atlas')` und `getAsync(id, 'imageCoords')` lehnen ab (heute lösen sie mit dem alten Atlas auf), ein neues `on()` hört nichts, bis eine URL lädt.
2. Fix in `src/texture/AtlasTextureResource.ts`: das `batch()` im Zweig der leeren URL (Zeile 315) wird zu einer lokalen Funktion `takeBackFetched()` in `registerShapeEffects()`, vor dem Effekt; im Zweig `'failure' in result` (Zeile 343):

   ```ts
   const fetched = fetchedAtlasJsonSignal.value;
   if (fetched !== undefined && fetched.url !== atlasUrl) takeBackFetched();
   context.fail('atlasFetch', result.failure);
   ```

   Kommentar: zurück geht das Json einer anderen URL, bevor der Fehler hinausgeht; ein Fehlschlag derselben URL lässt stehen, was sie geliefert hat, und ein Json von außen hat keine. Während der Fetch läuft, bleiben die alten Werte wie beim Bild.
3. TSDoc: `AtlasTextureResource#atlasUrl`, dazu in `textureResourceBase.ts` die Liste »What is taken back, and when« (ein Punkt nach dem der geleerten `atlasUrl`, Zeile 345).
4. Doku: `docs/textures.md`, »Reloading and swapping« — im Absatz »A new image that does not load …« oder direkt dahinter: dasselbe gilt für eine neue `atlasUrl`, deren Json nicht geholt oder gelesen werden kann; wer den alten Atlas behalten will, schreibt
   vorher `resource.atlasJson = resource.atlasJson`.

Nicht Teil des Pakets: `getAsync()` direkt nach dem Setzen einer neuen `atlasUrl` und der Fehler des alten Jsons — das ist ASYNC-001, vom Scope ausgenommen.

### 5. Offene `save()` einer Draw-Callback (BUG-013)

1. Specs in `src/texture/DynamicAtlas.spec.ts`, `describe('add()')`, mit `atlasOn()`; Tiefe = `callsOf('save').length − callsOf('restore').length`:
   - die Callback ruft zweimal `save()` und wirft → der Fehler kommt durch, Tiefe 0 (2);
   - sie ruft `save()` und kehrt zurück → Tiefe 0; dasselbe über `redraw()`;
   - sie ruft zweimal `restore()` ohne `save()` und zeichnet dann → ihr `fillRect` liegt weiter an der Zelle (Translation der Zelle, nicht `[0, 0]`), Tiefe 0;
   - danach trägt der Kontext kein eigenes `save` und `restore` (`Object.hasOwn()` ist `false`);
   - eine Callback, die selbst `atlas.add()` mit einer Callback ruft: Tiefe 0, der Kontext bleibt ohne eigene Methoden.

   Browser-Test in `packages/twopoint5d-testing/test/texture-dynamic-atlas.test.js`: `add('boom', …)` mit offenem `save()` wirft; danach zwei Frames `first` und `second` von 4 × 4, beide mit ihrer Farbe gerendert.
   Zwei, weil der erste genau die zurückgegebene Zelle bekommt, auf die der liegengebliebene Clip passt.
2. Fix in `src/texture/DynamicAtlas.ts`: `#draw()` ruft statt `source(context, w, h)` (Zeile 850) eine neue Methode

   ```ts
   #runDraw(draw: DynamicAtlasDraw, w: number, h: number): void {
     const context = this.#context;
     const {save, restore} = context;
     const ownSave = Object.getOwnPropertyDescriptor(context, 'save');
     const ownRestore = Object.getOwnPropertyDescriptor(context, 'restore');
     let open = 0;
     context.save = () => {
       save.call(context);
       open++;
     };
     context.restore = () => {
       if (open === 0) return;
       open--;
       restore.call(context);
     };
     try {
       draw(context, w, h);
     } finally {
       // die beiden Methoden zurückgeben: den eigenen Descriptor, falls es einen gab, sonst Reflect.deleteProperty()
       for (; open > 0; open--) restore.call(context);
     }
   }
   ```

   Kommentar: der Clip auf die Zelle liegt unter den `save()` der Callback; bliebe eines offen, holte das `restore()` der Klasse nur deren Zustand zurück, und alles Spätere zeichnete in diese eine Zelle. Den eigenen Descriptor gibt es, wenn eine Callback
   selbst einen Frame hinzufügt. `biome` meldet die Zuweisungen womöglich; dann über `Object.defineProperty()`.
3. TSDoc von `add()`: ein `save()`, das die Callback offen lässt, wird zurückgenommen, ein `restore()` ohne eigenes `save()` tut nichts. Dasselbe als Halbsatz in `docs/proposals/dynamic-atlas-and-bitmap-text.md:233-234`.

### 6. Staging-Canvas am Bedarf (PERF-001)

1. Specs in `src/texture/DynamicAtlas.spec.ts`, `describe('upload()')`; `size` ist die Canvas der Staging-Textur im letzten Aufruf von `copyTextureToTexture`:
   - Atlas 2048 × 2048, vier Frames 64 × 16: ein `redraw()` kopiert aus 64 × 16; nach einem Frame von 1024 × 512 (kopiert aus 1024 × 512) kopieren vier `redraw()` in einem `upload()` wieder aus 64 × 16, und `texture.version` bleibt (heute: ganzer Upload);
   - 64 × 16 und 16 × 64 im Wechsel: ab dem zweiten `upload()` dieselbe Staging-Textur (64 × 64, genau das Vierfache);
   - Atlas 64 × 64: ein Frame 32 × 16, dann fünf Frames 16 × 16 in einem `upload()` → kopiert aus 16 × 16, kein ganzer Upload (aus 32 × 16 wäre die Schwelle überschritten);
   - die bestehenden Fälle »grows the staging canvas …« und »marks the whole texture instead …« bleiben unverändert grün.
2. Fix in `upload()` (Zeile 586 ff.), dazu `const STAGING_SLACK = 4;` neben `WHOLE_UPLOAD_SHARE`:

   ```ts
   const wholeUpload = WHOLE_UPLOAD_SHARE * this.width * this.height;
   if (dirty.size * needW * needH >= wholeUpload) { /* wie heute */ }

   let stageW = Math.max(needW, this.#staging?.canvas.width ?? 0);
   let stageH = Math.max(needH, this.#staging?.canvas.height ?? 0);
   const stageArea = stageW * stageH;
   if (stageArea > STAGING_SLACK * needW * needH || dirty.size * stageArea >= wholeUpload) {
     stageW = needW;
     stageH = needH;
   }
   ```

   `#ensureStaging()` behält das Staging nur bei genau dieser Größe (`===` statt `>=`), sein Kommentar zieht nach. Kommentar an der Rechnung: three lädt die ganze Staging-Canvas für jede Zelle hoch, also zählt ihre Fläche;
   bis zum Vierfachen bleibt sie stehen, damit wechselnde Größen nicht bei jedem Aufruf eine neue bauen.
   Die zweite Bedingung ergänzt die Empfehlung des Audits: ohne sie kostete ein Staging knapp unter dem Vierfachen mehr als der ganze Upload, den die Schwelle verhindern soll.
3. Doku: `docs/proposals/dynamic-atlas-and-bitmap-text.md:184-187` (»the canvas grows to the largest cell that changed and keeps its size«, »cells × staging area«). TSDoc von `upload()` und `docs/sprites.md:684` stimmen weiter.

### 7. `usedCount` anheben markiert die neuen Slots (BUG-017)

1. Specs:
   - `src/vertex-objects/vertex-buffers-geometry-updates.spec.ts`: `VertexObjectGeometry` auf einem Pool mit 8 Slots und zwei statischen Attributen, `usedCount = 2`, `update()`; `copyArray()` über alle 8, `update()`; Update-Ranges leeren;
     `usedCount = 8`, `update()` → die Version des Attributs steigt, seine Range deckt genau die Slots 2 … 7 (heute: keine Range, Version gleich). Die Attribute sind interleaved: Version und Ranges hängen an `attribute.data`.
     Dasselbe mit `fromBuffersData()` und kleinerem `usedCount`, danach angehoben;
   - `src/vertex-objects/VertexObjectPool.spec.ts`: `createVO()` erhöht den `serial` jedes Buffers genau um 1; ein gleicher und ein niedrigerer `usedCount` markieren nichts.

   Browser-Test in `packages/twopoint5d-testing/test/vertex-objects-gpu-upload.test.js` nach »a spawn in a large, mostly static pool …«: `staticQuadDescription`, erst wie dort in den stetigen Zustand bringen, dann ein Quad per `pool.buffer.copyArray()` in einen Slot
   hinter `usedCount`, `update()`, rendern, `usedCount` darüber heben, `update()`, rendern; `readBack()` zeigt das Quad auf der GPU.
2. Fix im Setter in `src/vertex-objects/VOBufferPool.ts` (Zeile 147): `else if (this.#usedCount > previous) this.#buffer.touch(previous, this.#usedCount - 1);`. Kommentar: was in diese Slots geschrieben wurde, solange sie nicht in Gebrauch waren,
   hat `pickUpDirtyRanges()` auf `usedCount` gekappt, und der Serial gilt trotzdem als gesehen.
3. In `VertexObjectPool.ts` fällt `this.buffer.touch(idx, idx)` in `#createVO()` (Zeile 767) weg: `createVO()` hebt `usedCount` über den Setter, der den Slot schon markiert, und was die Hooks schreiben, wird erst beim nächsten Upload gelesen.
   Der Kommentar darüber geht mit, sein Argument steht am Setter. So bleibt es bei einer Markierung je `createVO()`.
4. TSDoc des Setters `usedCount`: ein höherer Wert nimmt die Slots mit den Daten in Gebrauch, die im Buffer stehen, und markiert sie in jedem Buffer für den Upload, auch in statischen. `src/vertex-objects/README.md` nach »A generated setter marks nothing for upload …« (Zeile 89): ein Satz dazu.

### 8. CHANGELOG

`CHANGELOG.md`, `[Unreleased]`:

- `### Changed`: ein `perf:`-Bullet für `DynamicAtlas#upload()` (Schritt 6);
- `### Fixed`: je ein Bullet für `maxFps`, `FixedFrameLoop`, `new Display()` (BREAKING), `AtlasTextureResource#atlasUrl` (BREAKING), `DynamicAtlas#add()`/`redraw()`, `VOBufferPool#usedCount`. Sie sagen, wie es ist, ohne den Vorzustand;
- `### Migration Guide`, je ein `####`-Block hinter den bestehenden:
  - »A `WebGPURenderer` for each `Display`« — Before: ein gemerkter Renderer für ein zweites `new Display(renderer)`; After: `new Display(new WebGPURenderer({canvas: renderer.domElement}))`;
  - »A new `atlasUrl` that fails« — Before: `resource.atlasUrl = next; // the atlas of before stayed when it failed`; After: vorher `resource.atlasJson = resource.atlasJson;`, mit dem Satz, dass ein Json von außen keine URL hat und bleibt, bis das neue da ist.
    BREAKING, weil das Leeren der `atlasUrl` seinerzeit ebenso geführt wurde.

## Verify und Commit

- Verify:

  ```bash
  pnpm lint && pnpm typecheck && pnpm test:scripts \
    && pnpm nx test twopoint5d --output-style=stream -- src/display src/texture src/vertex-objects src/sprites src/particles src/map2d src/text src/stage-art src/fields \
    && pnpm test:allocations \
    && pnpm test:browser --files test/display-adopt-renderer.test.js --files test/display-constructor.test.js --files test/display-dispose.test.js --files test/display-lifecycle.test.js --files test/texture-dynamic-atlas.test.js --files test/texture-store-on.test.js --files test/texture-aseprite-sheet.test.js --files test/vertex-objects-gpu-upload.test.js --files test/vertex-objects-buffers-data.test.js --files test/map2d-tile-upload.test.js --files test/particles.test.js --files test/sprites-grow.test.js
  ```

  Mehrere Browser-Testdateien gehen nur mit je einem eigenen `--files`; die Dateien ohne Rendering laufen
  immer mit. Alles nacheinander: `AGENTS.md` verbietet zwei Suiten nebeneinander.
- Commit:

  ```
  fix!: give each display a renderer of its own, and keep loops, atlases and vertex buffers true after errors and callbacks

  - new Display() refuses a renderer another display holds or has released, one out of createRenderer included
  - maxFps at the rate of the screen shows every frame where the timestamps come in whole milliseconds
  - reset(), fps and dispose() from a listener of FixedFrameLoop.OnTick leave alpha, tickNo and tickTime right
  - a new atlasUrl that fails takes back what the json of the url before it built
  - a dispose listener that writes new values while the old ones are taken back is not followed by the stale error
  - a save() a draw callback of DynamicAtlas leaves open no longer clips every later frame to its cell
  - the staging canvas of DynamicAtlas#upload() shrinks again after a large frame
  - raising usedCount uploads the slots it takes in, static buffers included

  BREAKING CHANGE: a WebGPURenderer belongs to one Display for good; build a new one for the next display, on the same canvas if you like.
  A failed change of atlasUrl leaves no atlas and no texture; write resource.atlasJson = resource.atlasJson before it to keep them.
  ```

- Verlauf:
  - 2026-12-29 Zug 0: Detailplan steht · alle sieben Findings unverändert an ihrer Fundstelle · sechs in einer Kopie des Pakets nachgestellt: BUG-013 (Tiefe 2 nach
    dem Wurf), BUG-014 (54,9 statt 60 fps auf 60 Hz, 103,3 statt 120 auf 120 Hz, mit gerundeten Zeitstempeln über 40 Phasen), BUG-015 (`reset()`, `fps` in beide Richtungen, `dispose()`), BUG-017 (Version unverändert),
    PERF-001 (vier Zähler lösen den ganzen Upload aus); BUG-012 am Code gelesen und nur mit Fix gelaufen · BUG-016 am Code gelesen, die Ablehnung mit Stubs erprobt, nicht im Browser · Folgen: Paket 1 und 2 haben keine · »Offene Befunde«: der Eintrag `copiesOf.ts:35`
    hat eine andere Ursache und bleibt in der Queue · Restplan unverändert: Paket 3 ist das letzte, kein Schnitt
  - 2026-12-29 Zug 1: Implementierer beauftragt (Runde 0), mittlere Stufe (sonnet), Effort medium
  - 2026-12-29 Zug 2: Report FERTIG, 29 Dateien geändert (10 Code, 8 Specs, 3 Browser-Tests, 8 Doku mit CHANGELOG), Arbeitsbaum schmutzig · eigener Verify-Lauf 0 (`paket-3.verify-0.log`)
    exit 1: nur ein Test in `display-fullscreen.test.js` unter Firefox, vorbestehend (in einer Kopie von fe57c265 dreimal rot, `p3-fsbase-*.log`; mit einer Seite je Browser viermal grün, `p3-fsone-*.log`)
    · Lauf 1 mit einer Seite je Browser exit 0 (`paket-3.verify-1.log`) · die neuen Browser-Tests vom Runner gegen fe57c265 gehalten: alle fünf rot (`p3-browser-red.log`)
  - 2026-12-29 Zug 3: Reviewer beauftragt (Runde 0, opus, medium), Diff `paket-3.diff`
    · Urteil: alle sieben Findings behoben, 0 kritisch, 0 wichtig, 2 klein, 1 Nebenbefund
  - 2026-12-29 Zug 4, Runde 1: vom Runner auf wichtig gehoben, weil die Änderung den Fall selbst eröffnet und eine TSDoc-Zusage bricht: ein `dispose`-Listener der Textur, der während der Rücknahme eine neue
    `atlasUrl` oder ein `atlasJson` schreibt, bekommt den überholten Fehler doch · dazu dieselbe Ursache in `#failImage()` (`textureResourceBase.ts:1070`), ein falscher Testname, `@throws` am Konstruktor von `Display`,
    ein Umbruch im README · an denselben Implementierer (Resume, sonnet, medium)
    · zurück: FERTIG, alles behoben, 9 Specs vorher rot · Verify exit 0 (`paket-3.verify-2.log`) · Review 1: alles erledigt, alle sieben Findings behoben, 0 kritisch, 0 wichtig, 1 klein (Commit-Message, vom Runner
    nachgezogen), Diff `paket-3.r1.diff` · dazu zwei letzte Stellen derselben Ursache in `src/texture/`
  - 2026-12-29 Zug 4, Runde 2: offen der überholte Fehler in den Effekten »atlasImage« und »atlasJson« (`AtlasTextureResource.ts:390`, `:426`) · an einen frischen Implementierer (opus, medium)
    · zurück: FERTIG, 12 Specs vorher rot · Verify exit 0 (`paket-3.verify-3.log`) · Review 2: beide Stellen erledigt, alle sieben Findings behoben, 0 kritisch, 0 wichtig, 1 klein, Diff `paket-3.r2.diff`
  - 2026-12-29 Zug 4, Runde 3: der kleine Befund vom Runner gehoben, weil Runde 2 ihn verursacht hat: `isOvertaken()` verschluckt im Effekt »atlasJson« den Fehler eines unlesbaren Jsons von außen,
    wenn der Listener eine neue `atlasUrl` schreibt · an einen frischen Implementierer (opus, low: exakter Auftrag)
    · zurück: FERTIG, 2 Specs vorher rot · Verify exit 0 ohne Nx-Cache (`paket-3.verify.log`: 513 Scripts, 6126 Specs, Allokationen, alle vier Launcher) · Review 3: freigegeben, nichts offen, Diff `paket-3.r3.diff`
  - 2026-12-29 Zug 5: Commit a6c7c7e7, 29 Dateien, Arbeitsbaum sauber

## Urteil des Reviewers

Runde 3, Stand a6c7c7e7, Pfade ab `packages/twopoint5d/`:

| Finding | Urteil | Fundstelle |
| --- | --- | --- |
| BUG-012 | behoben | `src/texture/AtlasTextureResource.ts:352-356` |
| BUG-013 | behoben | `src/texture/DynamicAtlas.ts:873`, `:886` |
| PERF-001 | behoben | `src/texture/DynamicAtlas.ts:612`, `:829` |
| BUG-014 | behoben | `src/display/FrameLoop.ts:345` |
| BUG-015 | behoben | `src/display/FixedFrameLoop.ts:303`, `:318` |
| BUG-016 | behoben | `src/display/Display.ts:795`, `:842`, `:876`; `src/display/canvasHandover.ts:173`, `:413` |
| BUG-017 | behoben | `src/vertex-objects/VOBufferPool.ts:155` |

Kleine Befunde: alle in der Kette behoben, keiner offen.

Abweichung beim Verify: der Browser-Schritt lief mit `NX_DAEMON=false taskset -c 0-7`, also einer Seite je Browser. Mit zwei Seiten je Browser fällt `test/display-fullscreen.test.js`
unter Firefox auch ohne dieses Paket (Plan, »Vorbestehende Fehler«).

Urteile der Nebenbefunde: beide sind neue Funde, die im Audit nicht stehen, und die Scope-Regel nimmt solche mit jeder Kategorie und Severity auf. Sie teilen keine Ursache mit einem Finding dieses Pakets.

## Geprüfte Nachbarstellen

Nach derselben Ursache gesucht, nichts gefunden, was mitmuss:

- `save()`/`restore()` um fremden Code gibt es in `src/` nur in `DynamicAtlas#draw()`; die Klammer in `upload()` ruft keinen.
- Ein Raster gegen rAF-Zeitstempel hat nur `FrameLoop`; `FramePacer` mittelt die Abstände, und `AdaptiveResolution` nennt einen Frame erst ab einem halben Intervall Verzug spät (`AdaptiveResolution.ts:637-644`).
- `usedCount` heben außerhalb der Pools nur `ParticleEmitter.ts:859`, der seine Slots selbst markiert; die zweite Markierung fällt mit der ersten zusammen.
- Zwei Displays auf einem Renderer oder ein wiederverwendeter Renderer: kein Aufrufer in Lookbook, Browser-Tests, Guides und Skill (grep am 2026-12-29).

Bewusst nicht angefasst, schon als Findings der `audit.html` geführt und außerhalb der Scope-Regel: ASYNC-001, ASYNC-002, API-004, CONS-009, CONS-010, RES-010, BUG-028.

## Findings im Volltext

**BUG-012 · medium · packages/twopoint5d/src/texture/AtlasTextureResource.ts:343 (auch texture/TextureStoreSubscriptions.ts:192)** — Nach gescheitertem Fetch einer neuen atlasUrl nicht den alten Atlas als aktuellen ausliefern
Scheitert der Fetch einer neuen atlasUrl, bleiben atlasJson, imageUrl, Textur, Atlas und Animationen der vorigen URL veröffentlicht. Ein späteres getAsync() löst mit dem alten Atlas auf, obwohl die Ressource die neue URL nennt und einen Fehler vermerkt hat, der laut SUBTYPES_HELD_BACK_BY_STEP alle Werte zurückhält: der gemerkte Event gewinnt, weil zuerst abonniert wird. Beim Bild ist es umgekehrt geregelt und dokumentiert: ein neues Bild, das nicht lädt, nimmt die Werte des alten zurück. Der Aufrufer erfährt vom Fehlschlag nur über den error-Event der Ressource.
Beleg: Probe gegen src: a.json geladen, dann parse() mit atlasUrl missing.json (404) → resource.atlasUrl = missing.json, atlasJson.meta.image = http://x/a.png, getAsync('h','atlas') → resolved. Vergleich: #failImage() ruft #takeBackImage() (textureResourceBase.ts:1066-1069).
Empfehlung: Bei einer Fetch-Failure das von einer anderen URL geholte JSON zurücknehmen wie beim Leeren der atlasUrl (fetchedAtlasJson, atlasJson und imageUrl in einem batch), bevor der error-Event hinausgeht; TSDoc von TextureResource und docs/textures.md um den Fall ergänzen.

**BUG-013 · medium · packages/twopoint5d/src/texture/DynamicAtlas.ts:779 (auch texture/DynamicAtlas.ts:844)** — Offene save()-Aufrufe einer Draw-Callback in DynamicAtlas auffangen
#inCanvasPixels() klammert die Callback mit genau einem save()/restore(). Ruft die Callback selbst save() auf und wirft vor ihrem restore() (oder vergisst es), holt das restore() der Klasse nur den Zustand der Callback zurück. Der Clip auf die Zelle dieses Frames bleibt dauerhaft auf dem Kontext, denn setTransform() hebt ihn nicht auf. Alle folgenden add(), redraw(), remove() und clear() zeichnen und löschen dann nur noch innerhalb dieser Zelle: neue Frames bleiben ohne Fehlermeldung leer. Das TSDoc von add() verspricht, eine werfende Callback lasse den Atlas, wie er war; das Proposal sagt, der Kontext werde wiederhergestellt, »whatever the callback left in it«.
Beleg: Probe mit einem Kontext, der den Save-Stack mitführt: nach add('boom', c => { c.save(); throw … }) ist der Clip noch aktiv und ein Eintrag liegt auf dem Stack. Die Specs prüfen nur Callbacks ohne eigenes save().
Empfehlung: Während der Callback die Stack-Tiefe mitzählen (save/restore am Kontextobjekt für die Dauer des Aufrufs überlagern) und danach überzählige save() per restore() abräumen, sowie ein restore() unter die eigene Klammer hinaus abfangen. Spec mit offenem save(), mit und ohne Wurf, und einem danach gezeichneten Frame.

**PERF-001 · medium · packages/twopoint5d/src/texture/DynamicAtlas.ts:586 (auch texture/DynamicAtlas.ts:588)** — Staging-Canvas von DynamicAtlas.upload() nach einem großen Frame wieder verkleinern
Das Staging-Canvas wächst auf die größte je geänderte Zelle und schrumpft nie. three lädt es für jede kopierte Zelle vollständig hoch, und die Schwelle für den Voll-Upload rechnet mit seiner Fläche statt mit der Fläche der geänderten Zellen. Ein einziger großer Frame verteuert damit alle späteren kleinen Änderungen auf Dauer: Zähler und Labels, für die upload() laut TSDoc da ist, laden dann wieder den ganzen Atlas hoch.
Beleg: Probe, Atlas 2048 × 2048: vor dem Porträt kopiert ein Zähler von 64 × 16 aus einem Staging von 64 × 16; nach einem Frame von 1024 × 512 aus einem von 1024 × 512 (2 MiB statt 4 KiB). Vier Zähler in einem Frame lösen den Voll-Upload von 16 MiB aus (4 · 1024 · 512 ≥ 0,5 · 2048²), obwohl nur 4096 Texel geändert sind.
Empfehlung: Schwelle und Größe am Bedarf dieses Aufrufs (needW × needH) bemessen und das Staging neu bauen, wenn es deutlich größer ist als nötig, etwa ab dem Vierfachen der Fläche, damit wechselnde Größen nicht bei jedem Aufruf neu allokieren. Den Absatz im Proposal (»cells × staging area«) mitziehen.
Abweichung: gebaut wird auch neu, wenn die Kopien aus dem stehenden Staging die Schwelle des ganzen Uploads erreichten; Grund in Schritt 6.

**BUG-014 · medium · packages/twopoint5d/src/display/FrameLoop.ts:338 (auch display/FrameLoop.ts:404)** — maxFps-Raster gegen auf ganze Millisekunden gerundete rAF-Zeitstempel (WebKit) absichern
Der Throttle lässt einen Frame durch, wenn `now` höchstens 2 % des Intervalls vor dem Rasterplatz liegt – bei 60 fps sind das 0,33 ms. WebKit liefert rAF-Zeitstempel in ganzen Millisekunden, sie liegen also bis zu 1 ms vor dem Raster. Ist `maxFps` so hoch wie die Bildwiederholrate (60 auf 60 Hz, rechnerisch ebenso 120 auf 120 Hz), hält die Loop deshalb regelmäßig Frames zurück, die sie zeigen müsste. Gemessen mit rAF-Zeitstempeln aus Playwright-WebKit (60,00 Hz), abgespielt gegen die echte `FrameLoop`: 27 von 40 Startzeitpunkten landen bei rund 50 statt 60 fps, abhängig von der Phase des ersten Frames; Firefox kommt auf 58,6–60, Chromium auf 59,9. Das widerspricht dem TSDoc von `DisplayParameters.maxFps` (»only as many frames as the display supports will be rendered«). Ohne `maxFps` und bei 30 auf 60 Hz tritt es nicht auf.
Beleg: `this.#emitTolerance = this.#maxFps > 0 ? (1000 / this.#maxFps) * 0.02 : 0;` – gemessene WebKit-Zeitstempel: 841, 857, 874, 891, 907, 924
Empfehlung: Der Toleranz eine absolute Untergrenze knapp über 1 ms geben, etwa `Math.max(interval * 0.02, 1.1)`, bei sehr hohem `maxFps` auf einen Bruchteil des Intervalls begrenzt. Mit 1,1 ms liefen dieselben Messreihen in allen drei Engines durchgehend mit rund 60 fps. Dazu ein Spec mit gerundeten 60-Hz-Zeitstempeln über mehrere Startphasen.
Abweichung: keine, die Begrenzung bei hohem `maxFps` ist das halbe Intervall.

**BUG-015 · medium · packages/twopoint5d/src/display/FixedFrameLoop.ts:295 (auch display/FixedFrameLoop.ts:335, display/FixedFrameLoop.ts:183, display/FixedFrameLoop.ts:357)** — FixedFrameLoop: reset(), fps und dispose() aus einem OnTick-Listener korrekt behandeln
Nach dem Dispatch eines Ticks zieht die Schleife `#fixedDelta` ab und zählt `#tickTime` und `#tickNo` hoch, ohne zu prüfen, was der Listener an der Loop geändert hat. Ruft ein Tick-Listener `reset()` auf – der naheliegende Ort für einen Szenenwechsel, den das TSDoc als Zweck nennt –, geht der Akkumulator auf minus einen Schritt: `OnRender` bekommt `alpha: -1` statt eines Werts in `[0, 1)`, `tickNo` steht auf 1 statt 0, und die Simulation hängt einen Tick zurück. Eine Interpolation mit `alpha` springt in diesem Frame. Ein `fps`-Wechsel im Tick zieht das neue statt des alten Deltas ab (gemessen: `alpha` −0,67 beim Wechsel von 60 auf 20). Nach `dispose()` im Tick zählt die Schleife weiter (gemessen: `tickNo` 3), obwohl das TSDoc die Werte des Dispose-Zeitpunkts zusagt.
Beleg: `this.#accumulator -= this.#fixedDelta; this.#tickTime += this.#fixedDelta; this.#tickNo += 1;` nach `emitStrict(this, OnTick, …)`; Skriptausgabe: `render { alpha: -1, tickNo: 1, tickTime: 0.0166… }`
Empfehlung: Das Delta des Ticks vor dem Dispatch festhalten und nach dem Dispatch erkennen, ob `reset()` oder `dispose()` gelaufen ist (etwa über einen Epochenzähler): dann weder abziehen noch zählen und die Schleife verlassen, nach `dispose()` auch kein `OnRender` senden. Specs für alle drei Aufrufe aus einem Tick-Listener ergänzen.

**BUG-016 · medium · packages/twopoint5d/src/display/Display.ts:778** — Display: einen Renderer ablehnen, den ein anderes Display hält oder schon freigegeben hat
Der Konstruktor übernimmt jeden `WebGPURenderer`, auch einen, den ein früheres Display mit seinem `dispose()` freigegeben hat. `renderer.init()` löst dort trotzdem auf, `start()` gelingt, `isRunning` ist `true` und die Frames laufen – die Canvas bleibt aber leer, ohne Fehlermeldung der Library. In Chromium unter WebGL nachgestellt: ein frischer Renderer auf derselben Canvas liefert den Testpixel [255,0,0,255], der wiederverwendete [0,0,0,0]. Realistisch ist das bei einem memoisierten Renderer unter React StrictMode (mount, unmount, mount). Verwandt: zwei lebende Displays auf einem Renderer werden angenommen, und das `dispose()` des ersten nimmt dem zweiten den WebGL-Kontext, während dessen `isRunning` `true` bleibt. `resource-lifecycle.md` §3 verlangt, dass ein Konstruktor eine bereits disposte Instanz mit einem Fehler ablehnt, damit nichts entsteht, das lebendig aussieht und nichts tut.
Beleg: `if (isWebGPURenderer(domElementOrRenderer)) { this.#renderer = domElementOrRenderer; …` ohne Prüfung; Skriptausgabe: `sameRenderer: [0,0,0,0], running: true`, `sharedRunning: true, sharedLost: true`
Empfehlung: Übernommene Renderer in einem modulweiten `WeakSet` führen und im Konstruktor vor jeder Übernahme mit einem Fehler ablehnen, der Aufruf und Zustand nennt und auf einen neuen `WebGPURenderer({canvas})` verweist. Den Satz in `docs/display.md` über »the other displays on the same renderer« daran anpassen.
Abweichung: der Stand liegt in einer `WeakMap` mit zwei Werten statt in einem `WeakSet`, weil die Meldung sagt, ob ein Display den Renderer hält oder freigegeben hat. Geprüft wird auch, was `createRenderer` antwortet.

**BUG-017 · medium · packages/twopoint5d/src/vertex-objects/VOBufferPool.ts:146 (auch vertex-objects/GeometryRoutes.ts:210, vertex-objects/VertexObjectBuffer.ts:366)** — Beim Anheben von usedCount die neu sichtbaren Slots zum Upload markieren
Daten, die nach dem ersten Upload in Slots oberhalb von usedCount geschrieben werden (etwa per pool.buffer.copyArray() als Vorbefüllung), werden beim nächsten update() auf usedCount gekappt, der Buffer-Serial gilt trotzdem als gesehen. Hebt der Aufrufer usedCount später an, um die Objekte einzublenden, markiert der Setter nichts: Attribute ohne autoTouch (statische Buffer) zeigen auf der GPU den alten Inhalt, ohne Fehler. Dasselbe gilt für fromBuffersData() mit kleinerem usedCount und anschließendem Anheben.
Beleg: Belegskript gegen dist: Pool mit 8 Slots, usedCount=2, update(); copyArray() aller 8 Werte, update() → updateRanges [{start:0,count:2}]; dann usedCount=8, update() → updateRanges [] und attribute.version unverändert.
Empfehlung: Im usedCount-Setter beim Anstieg die Slots previous … usedCount-1 mit buffer.touch() als geschrieben buchen (Gegenstück zu onUsedCountShrunk), und einen Spec für »vorbefüllen, update, anheben, update« ergänzen. touch() allokiert nichts, der Hot Path bleibt frei.
Abweichung: die eigene Markierung in `#createVO()` entfällt, sonst markierte jedes `createVO()` doppelt.
