# Paket 10e — `TextureStore`: Abo-Pfad und Item-Schreiben herauslösen

Gehört zu `./remediation-plan.md`. Dort stehen Marke, Hash und der Stand des
Laufs, hier die Einzelheiten dieses Pakets. Bei Widerspruch gilt der Plan.

- Findings: READ-003 (low), Teil `TextureStore` · dazu Nebenbefund gleicher Ursache, in Zug 0
  aufgenommen: `packages/twopoint5d/src/texture/textureResourceBase.ts:239–240` — `wrongShapeError()`
  schreibt den Artikel eines Ressourcentyps mit eigener Kopie von `/^[aeiou]/.test(…) ? 'an' : 'a'`
  statt über `articleOf` (low, vorbestehend seit `5ae68bb9`, dort `TextureResource.ts:239`)
- Ziel: Die Abo-Maschinerie und das Schreiben der Items stehen in eigenen internen Modulen;
  `TextureStore` behält Katalog, Lebenszyklus und die öffentliche Fläche.
- Modell: mittlere Stufe
- Effort: medium
- Dateien (alle unter `packages/twopoint5d/`):
  - neu `src/texture/TextureStoreSubscriptions.ts`
  - neu `src/texture/writeCatalogItems.ts`
  - `src/texture/TextureStore.ts`
  - `src/texture/TextureStore.spec.ts` (drei Charakterisierungs-Specs, sonst unverändert)
  - `src/texture/textureResourceBase.ts` (nur `wrongShapeError()`, Z. 239–244)
  - `src/utils/describeValue.ts` (neuer Export `articleOf`) samt `src/utils/describeValue.spec.ts`
  - `docs/architecture.md` §2 `texture/` (ein Satz)
  - **nicht**: `src/texture/internals.ts` (bleibt unverändert, siehe Abgleich), `public-api.ts`,
    `package.json` (`sideEffects` — die neuen Module verdrahten beim Laden nichts), CHANGELOG
    (veröffentlichte Fläche Name für Name gleich, Export-Probe im Verify)
- Verify (aus dem Repo-Root):
  `pnpm run ci && node --input-type=module - -- packages/twopoint5d src/index.ts < /tmp/claude-1000/s/414776442876/scratchpad/remediation/paket-10.listExports.mjs | sed 's/^[^:]*: //' | tr ',' '\n' | sed 's/^ *//' | grep -v '^$' | diff /tmp/claude-1000/s/414776442876/scratchpad/remediation/paket-10.exports-before.txt -`
- Commit: `refactor(texture): give the subscriptions of on(), getAsync() and acquireAsync() and the writing of the catalog items modules of their own beside TextureStore, and write the article of a resource type in one place`
- Verlauf:
  - 2026-12-10 Zug 0: Detailplan steht · READ-003 (Teil `TextureStore`) unverändert —
    `TextureStore.ts` seit `29a9a1b7` unberührt (1552 Zeilen; `PlaceholderNote` `:135`,
    `Settlement` `:265`, Klasse `:345`, wie Zug 0 von 10 sie fand) · Nebenbefund
    `textureResourceBase.ts:239–240` ins Paket genommen · offene Folge aus 10d
    (`package.json:35`, `sideEffects` ohne Wächter) als Symptom von 10d eingeordnet →
    Nachtragspaket 13 hinter 10e · aus »Offene Befunde« nichts mit derselben Ursache · Restplan:
    13 eingefügt, sonst unverändert
  - 2026-12-10 Zug 1: Implementierer beauftragt (sonnet, effort medium), Brief `paket-10e.impl-0.brief.md`, Report `paket-10e.impl-0.json`
  - 2026-12-10 Zug 2: Report FERTIG · geändert `TextureStore.ts` (1552→1112), `TextureStore.spec.ts`, `textureResourceBase.ts`, `describeValue.ts` samt Spec, `docs/architecture.md`; neu `TextureStoreSubscriptions.ts` (363), `writeCatalogItems.ts` (178) · drei Specs vor dem Umbau grün · Arbeitsbaum schmutzig · Verify exit=0 (`paket-10e.verify.log`)
  - 2026-12-10 Zug 3: Reviewer (sonnet, medium) — beide Punkte behoben, kein kritischer, kein wichtiger Befund, zwei kleine · Diff `paket-10e.diff`, Report `paket-10e.review-0.json`
  - 2026-12-10 Zug 4: keine Runde (nur kleine Befunde)
  - 2026-12-10 Zug 5: committet `4226bc38`, Verify `paket-10e.verify.log` exit=0 · Nebenbefund `TextureStore.ts:1052–1056` → »Offene Befunde« · Folge `textureResourceBase.ts:36–41` (aus 10d) → `Folgen:` im Plan

## Abgleich (Zug 0, 2026-12-10, HEAD `6ea56227`)

`git log 5ae68bb9..HEAD -- src/texture/TextureStore.ts` nennt nur `29a9a1b7` (Paket 5);
`TextureStore.spec.ts` ebenso. 10d hat `TextureStore.ts` nicht angefasst, also stehen alle
Zeilennummern unten auf HEAD.

**READ-003, Teil `TextureStore` — unverändert.** Die vier Verantwortlichkeiten, die das Audit
nennt, liegen so:

| Teil | Wo in `TextureStore.ts` | Was dieses Paket damit tut |
| --- | --- | --- |
| Katalogprüfung | `#checkItems()` `:857–881`, `#checkItem()` `:886–942`, `#reportItemProblems()` `:947–965`, `refusalOf` `:156–159`, `FIELDS_READ_BY_TYPE` `:176–180`, `TYPE_SPECIFIC_FIELDS` `:183–191`, `PlaceholderNote` `:135` | bleibt (Ziel: »behält Katalog«) |
| Schreiblogik | `joinTextureClasses` `:137–147`, `#writeItems()` `:967–1018`, `#writeItem()` `:1020–1078`, `#namedAtlasAdapter()` `:576–579`; Typen `ItemRefusal` `:149–154`, `CheckedItem` `:161–166`, `CheckedCatalog` `:168–172` | → `writeCatalogItems.ts` |
| Abo-Maschinerie | `#subscribe()` `:1160–1191`, `#subscribeToResource()` `:1193–1281`, `#getOnce()` `:1349–1429`, `#watchResource()` `:1431–1460`, `#warnedAboutRenderer` `:475–476` | → `TextureStoreSubscriptions.ts` |
| Promise-Settlement | `Settlement` `:261–286`, `leaseOn` `:247–259`, `resourceDisposedError` `:204–206`, `resourceFailedError` `:208–216`, `outOfReachError` `:220–237` | → `TextureStoreSubscriptions.ts` |

Im Store bleiben außerdem: `#followerOf()` `:581–588`, `#onReadyOnce()` `:631–640` samt
`#readyLate` `:454–459`, `#whenReady()` `:642–658` und der `ready`-Block von `parse()`
`:810–836` — sie gehören zur Reihenfolge von `parse()` und zu `whenReady()`/`whenResource()`;
die Abo-Maschinerie erreicht sie über den Host (unten). `#adopt()` `:1080–1097` bleibt ebenfalls:
es bucht die Mitgliedschaft einer Ressource im Store (Listener auf ihr `dispose` mit
`#disposed`/`#resources`), der Schreiber ruft es über seinen Port.

**`internals.ts` — keine Änderung nötig.** Der Grobplan ließ 10e auf 10d warten, weil beide
`internals.ts` ändern würden. Gegen den Code: die neuen Module importieren die Schlüssel
`changeRefCount`, `loadFailureFor`, `subTypesOutOfReach` und den Typ
`TextureResourceLoadFailure` nur; die Kopfzeilen und TSDoc dort nennen `TextureStore` und seine
öffentlichen Methoden (`TextureStore#getAsync()`, `TextureStore#on()`), die nach dem Umbau weiter
stimmen. Kein Kommentar nennt eine private Methode, die wandert.

**Zwei Zwänge, die den Schnitt festlegen** (beide am Code geprüft):

1. `MapSubTypes` muss in `TextureStore.ts` bleiben: `scripts/checkNameableTypes.mjs` führt es in
   `ACCEPTED` unter dem Schlüssel `'texture/TextureStore.d.ts:MapSubTypes'`; wanderte der Typ,
   passte der Eintrag auf nichts mehr und der Check endete mit Exit 1. Die Abo-Maschinerie ist
   deshalb über einen Werttyp `V` generisch; die öffentlichen Methoden setzen
   `V = MapSubTypes<T>` beim Aufruf ein. Die Casts im Körper bleiben so viele wie heute
   (`as MapSubTypes<T>` wird `as V`).
2. Kein Laufzeit-Importzyklus: die neuen Module importieren aus `./TextureStore.js` nur Typen
   (`import type`). `TextureStoreEvents` ist ein Laufzeitwert in `TextureStore.ts` — die
   Abo-Maschinerie braucht `ready`, `dispose` und `resource:<id>` deshalb nicht als Namen, sondern
   bekommt die drei Handgriffe vom Store (`onReadyOnce`, `onDispose`, `followerOf`). Das ist
   dasselbe Muster wie `CatalogLoad` in `loadCatalog.ts` (`:14–35`), das der Store für
   `loadAsync()` schon füllt. Das Repo meidet solche Zyklen auch sonst (Paket 10d hat
   `setShapeClasses()` genau dafür eingeführt).

**`articleOf` braucht einen gemeinsamen Ort.** Heute `TextureStore.ts:218`, gelesen von
`#checkItems()` `:868`, `#checkItem()` `:915`, `outOfReachError` `:228` und
`#subscribeToResource()` `:1234`. Nach dem Schnitt lesen ihn Store und Abo-Modul, und
`textureResourceBase.ts:239–240` (`wrongShapeError()`) schreibt denselben Ausdruck ein drittes
Mal von Hand (vorbestehend, `git show 5ae68bb9:packages/twopoint5d/src/texture/TextureResource.ts`
Z. 239). Ort: `src/utils/describeValue.ts` — das Modul, aus dem alle drei schon `describeValue`
für ihre Meldungen holen; `utils/` liegt unter jeder Schicht. Nicht `textureResourceBase.ts`
(der Rest der Library importiert die Basis nie direkt, Schnittstelle von 10d) und nicht das
Abo-Modul (eine Meldungshilfe der Katalogprüfung hätte dort keinen Grund zu wohnen).

**Verhaltenszusagen, die nur im Kommentar stehen (Regel 2 des Schnitts)** — gegen die Specs
abgeglichen:

| Zusage (Kommentar) | Spec heute |
| --- | --- |
| `Settlement` `:261–264`: ein Abo, das in ein schon erfülltes Versprechen gebucht wird, wird sofort zurückgegeben | **fehlt** für den synchron beantworteten Fall (`:1455` »a getAsync() that resolved leaves no listener behind« wartet auf ein Bild, ist also nicht synchron) → Spec 1 |
| `#subscribeToResource()` `:1215–1217`: eine Ressource mit eigener `textureFactory` wartet nicht auf den Renderer des Stores, es gibt keine Warnung | **fehlt** (`:2931` prüft nur »Subtype ohne Renderer« und »Store mit Renderer«) → Spec 2 |
| `#subscribeToResource()` `:1226–1228`: jede Instanz wird einmal genannt, eine Ressource anderen Typs an ihrer Stelle wird erneut gefragt | **fehlt** (`:2876` prüft nur eine Instanz über zwei `parse()`) → Spec 3 |
| `#watchResource()` `:1458`: das `dispose` des Stores geht vor dem der Ressourcen hinaus, seine Meldung kommt zuerst | da: `:170` »rejects a getAsync() promise that is still pending« (Ressource `a` vorhanden, Meldung `/this store has been disposed/`) |
| `#getOnce()` `:1390–1391`: der Lease hält, bevor `settle()` die Zählung des Abos zurückgibt | nicht beobachtbar: `[changeRefCount]` zählt nur (`textureResourceBase.ts:478–480`), nichts reagiert auf eine kurze 0; bleibt Zeilenreihenfolge in `getOnce()` |
| `#getOnce()` `:1401–1404`: ein synchron gelieferter Wert gewinnt gegen einen vorher gemeldeten Fehler, weil `subscribe` vor dem Follower läuft | keine Spec; bleibt Zeilenreihenfolge im Körper von `getOnce()`, der wortgleich wandert — siehe Schritt 4, Reihenfolge ist Prüfpunkt des Reviews |
| `#getOnce()` `:1421–1423`: synchron erfüllt, kein Abort-Listener am Signal | da: `:1479` |
| `#adopt()` `:1088–1093`: bei `Priority.Max` ist die Map sauber, bevor Follower das `dispose` hören | da: `:2997` |
| `#writeItems()` `:1005–1007`: ein Wurf der Schleife ist kein Wurf eines Subscribers — kein `ready`, kein `evictMissing` | da: `:1086`, `:3895` |
| `#writeItems()` `:986–988`: ein abgelehntes Item mit vorhandener Ressource wird angekündigt und bleibt aus `evictMissing` | da: `:3119` |
| Tupel aus der Ressource gelesen, nicht aus den Events (`:1262–1270`), gleiches Tupel nicht zweimal (`:1273–1275`) | da: `:1956`, `:2472` |

**Hot Path und Coverage.** `src/texture/hot-path-allocations.spec.ts` prüft nur
`AtlasFrameTable#update()` und `animationFrameAt()`; der Store läuft nicht im Frame. Die
Coverage-Schwelle `src/texture/**` (92/85/93/94, `vite.config.ts:85`) hält, weil die Körper
wortgleich wandern und dieselben Specs sie fahren.

## Vorgehen

Vorher lesen: `AGENTS.md` (Repo-Root) und den Abschnitt »Konventionen« im Kopf von
`./remediation-plan.md`. Die Körper wandern **wortgleich** samt ihrer Kommentare; geändert wird
nur, was unten als Ersetzung steht. Jeder Kommentar, der mitwandert, wird gelesen: sagt er
»this store« / »the store« dort, wo jetzt der Host gemeint ist, bleibt er stehen — er beschreibt
weiter den Store, für den das Modul arbeitet.

### 1. Charakterisierungs-Specs, vor dem Umbau, auf dem unveränderten Code grün

In `src/texture/TextureStore.spec.ts`, Stil der Nachbarn (Namen als Satz, `vi.spyOn`,
`store.dispose()` am Ende). Danach
`cd packages/twopoint5d && pnpm vitest --run src/texture/TextureStore.spec.ts` — alle drei grün,
**bevor** eine Zeile in `src/` sich ändert. Ist eine davon auf dem unveränderten Code rot: nicht
die Erwartung anpassen, sondern abbrechen und mit Status `BLOCKIERT` und der Ausgabe berichten
(dann verspricht der Kommentar etwas, das der Code nicht tut — das ist kein Teil dieses Umbaus).

1. Im `describe('on()/getAsync() listener bookkeeping', …)` (ab `:1413`), hinter dem Test
   `'a getAsync() answered synchronously installs no abort listener on the caller signal'`:
   `test('a getAsync() and an acquireAsync() answered synchronously give back the subscription they booked: the resource keeps only the holds that stay, and the store no listener of theirs', …)`.
   Aufbau wie `:1479–1506` (ImageLoader-Spy mit `{width: 2, height: 2}`, `warm = store.on('a', 'texture', () => {})`,
   `onResource` setzt eine `textureFactory` `{create: () => ({name: '', dispose() {}})}`,
   `await flushMicrotasks()`). Dann `const resource = await store.whenResource('a')`,
   `const base = getSubscriptionCount(store)`; erwartet:
   - `await store.getAsync('a', 'texture')` → danach `resource.refCount` `1` (nur `warm`) und
     `getSubscriptionCount(store)` gleich `base`;
   - `const lease = await store.acquireAsync('a', 'texture')` → danach `resource.refCount` `2`
     und `getSubscriptionCount(store)` gleich `base`; `lease.release()` → `resource.refCount` `1`.
   - Aufräumen: `warm()`, `store.dispose()`, Spy im `finally` zurück wie im Nachbartest.
2. Im `describe('a subscription that waits for a renderer to build a texture', …)` (ab `:2908`),
   hinter `'does not warn for a subtype that needs no renderer, nor on a store with a renderer'`:
   `test('does not warn for a resource with a texture factory of its own: it waits for no renderer of the store', …)`.
   `holdImages()`, `console.warn` gespiet; Store ohne Renderer,
   `store.parse({defaultTextureClasses: [], items: {a: {imageUrl: 'a.png'}}})`,
   `store.onResource('a', (resource) => { resource.textureFactory = {create: () => ({name: '', dispose() {}})} as never; })`,
   dann `store.on('a', 'texture', () => {})` und ein `getAsync('a', 'texture')` mit
   `.catch(() => {})`, `await flushMicrotasks()`; erwartet `warn` nicht gerufen.
3. Im `describe('getAsync() turns down a subtype its resource never builds', …)` (ab `:2812`),
   hinter `'on() for a subtype its resource never builds warns once'`:
   `test('on() names each resource once: one of another type that takes the place of one disposed directly is named again', …)`.
   `holdLoads()`, `console.warn` gespiet; `store.on('hero', 'tileSet', callback)`;
   `store.parse({items: {hero: {imageUrl: 'hero.png'}}})`; `(await store.whenResource('hero')).dispose()`;
   `store.parse({items: {hero: {atlasUrl: 'hero.json'}}})`. Erwartet genau zwei Warnungen, in
   dieser Reihenfolge:
   `'TextureStore: on("hero", "tileSet") is never called for "hero": it is an "image" resource, which never builds tileSet'`
   und
   `'TextureStore: on("hero", "tileSet") is never called for "hero": it is an "atlas" resource, which never builds tileSet'`;
   `callback` nie gerufen; `store.dispose()`. (`tileset` baut `atlas`, `atlas` baut kein
   `tileSet`: `textureResourceBase.ts:218–222`.)

### 2. `articleOf` nach `src/utils/describeValue.ts`

- Neuer Export am Ende von `src/utils/describeValue.ts`:

  ```ts
  /**
   * The indefinite article a message writes before `word`: `an` before a vowel, `a` before anything
   * else — enough for the words the library writes it before, the types of a texture resource
   * (`an "image"`, `an "atlas"`, `a "tileset"`).
   */
  export const articleOf = (word: string): string => (/^[aeiou]/.test(word) ? 'an' : 'a');
  ```

  Ohne `@internal`, wie `describeValue` daneben; `src/utils/public-api.ts` bleibt unberührt.
- `src/utils/describeValue.spec.ts`: ein Test
  `test('articleOf() writes an before a vowel and a before anything else', …)` mit
  `articleOf('image')` → `'an'`, `articleOf('atlas')` → `'an'`, `articleOf('tileset')` → `'a'`.
- `src/texture/textureResourceBase.ts`, `wrongShapeError()` (`:239–244`): die Zeile
  `const article = /^[aeiou]/.test(resource.type) ? 'an' : 'a';` entfällt, die Meldung schreibt
  `${articleOf(resource.type)}`; Import `articleOf` neben `describeValue` aus
  `'../utils/describeValue.js'`. Meldungstext bleibt Zeichen für Zeichen gleich.
- `src/texture/TextureStore.ts`: `articleOf` `:218` entfällt, Import aus
  `'../utils/describeValue.js'` neben `describeValue`.

### 3. Neues Modul `src/texture/writeCatalogItems.ts`

Kopfkommentar (zwei, drei Zeilen, im Ton von `checkTextureStoreData.ts:1–3`): was `parse()` mit
einem geprüften Katalog tut — jedes Item in die Ressource seiner Id schreiben oder sie bauen, in
einem `batch()`. Inhalt, in dieser Reihenfolge:

1. Die Typen `ItemRefusal` (`TextureStore.ts:149–154`), `CheckedItem` (`:161–166`),
   `CheckedCatalog` (`:168–172`) samt ihrer Kommentare, jetzt `export`iert und je mit `@internal`
   im Kommentar. `refusalOf` (`:156–159`) bleibt im Store.
2. `joinTextureClasses` (`:137–147`) wortgleich, nicht exportiert.
3. `namedAtlasAdapter`, nicht exportiert, aus `#namedAtlasAdapter()` (`:576–579`), Kommentar
   wortgleich:

   ```ts
   const namedAtlasAdapter = (entries: readonly AtlasAdapterEntry[], name: string | undefined): AtlasAdapter | undefined =>
     name === undefined ? undefined : entries.find((entry) => entry.name === name)?.adapter;
   ```

4. Der Port, im Stil von `CatalogLoad` (`loadCatalog.ts:14–35`), exportiert, `@internal`:

   ```ts
   /** What writing the items of one `parse()` takes from the store it writes into. @internal */
   export interface CatalogWrite {
     /** The resources of the store by id: a resource built here is adopted and set into it. */
     readonly resources: Map<string, AnyTextureResource>;
     /** The texture classes of the store, which come ahead of the classes of each item. */
     readonly defaultTextureClasses: TextureOptionClasses[];
     /** The atlas adapters of the store, for an item that names one. */
     readonly atlasAdapters: readonly AtlasAdapterEntry[];
     /** The url the relative urls of the items are resolved against, `undefined` for none. */
     readonly baseUrl: string | URL | undefined;
     /** Takes a resource this parse built into the store, before it is set into `resources`. */
     adopt(id: string, resource: AnyTextureResource): void;
   }
   ```

5. `export function writeCatalogItems(data: TextureStoreData, {items}: CheckedCatalog, write: CatalogWrite): {updatedResources: AnyTextureResource[]; publishError: {error: unknown} | undefined}`
   — Körper und Kommentar von `#writeItems()` (`:967–1018`) wortgleich, mit diesen Ersetzungen:
   `this.#resources` → `write.resources` (drei Stellen), `this.defaultTextureClasses` →
   `write.defaultTextureClasses`, `this.#writeItem(id, item, existing, textureClasses, baseUrl)` →
   `writeItem(id, item, existing, textureClasses, write)`, `this.#adopt(id, resource)` →
   `write.adopt(id, resource)`. `@internal` im Kommentar.
6. `writeItem(id: string, item: TextureResourceData, existing: AnyTextureResource | undefined, textureClasses: TextureOptionClasses[] | undefined, write: CatalogWrite): AnyTextureResource | undefined`,
   nicht exportiert — Körper und Kommentar von `#writeItem()` (`:1020–1078`) wortgleich, mit
   `baseUrl` → `write.baseUrl` (in `resolve` und den zwei direkten `resolveRelativeUrl(…, baseUrl)`)
   und `this.#namedAtlasAdapter(item.atlasAdapter)` → `namedAtlasAdapter(write.atlasAdapters, item.atlasAdapter)`
   (zwei Stellen).

Importe: `batch` aus `@spearwolf/signalize`; `type AtlasAdapter, type AtlasAdapterEntry` aus
`./atlasAdapters.js`; `resolveRelativeUrl` aus `./resolveRelativeUrl.js`; `type TextureOptionClasses`
aus `./TextureFactory.js`; `type AnyTextureResource, TextureResource, type TextureResourceType`
aus `./TextureResource.js` (das Sammelmodul, nie `textureResourceBase.js`);
`type TextureResourceData, type TextureStoreData` aus `./types.js`; `describeValue` und
`expectDefined` aus `../utils/…`. Nichts aus `./TextureStore.js`.

Warum `defaultTextureClasses` und `atlasAdapters` als Werte im Port statt als Getter: der Store
baut den Port in `parse()` nach `#reportItemProblems()` — dort laufen die letzten fremden
Listener vor dem Schreiben (`emitSafe` der `error`-Events). Innerhalb von `writeCatalogItems()`
läuft kein fremder Code: die Setter der Ressourcen schreiben Signale im äußeren `batch()`, dessen
Effekte erst nach der Schleife fließen (Kommentar `:1008–1010`). Ein Wert, der beim Bau des Ports
gelesen wird, ist also derselbe, den `#writeItems()` heute je Item liest.

### 4. Neues Modul `src/texture/TextureStoreSubscriptions.ts`

Klassendatei in PascalCase wie `ResourceFollower.ts`, `SharedImageCache.ts`. Inhalt, in dieser
Reihenfolge:

1. Modulprivat, wortgleich samt Kommentaren: `resourceDisposedError` (`:204–206`),
   `resourceFailedError` (`:208–216`), `outOfReachError` (`:220–237`, liest `articleOf` aus
   `../utils/describeValue.js`), `leaseOn` (`:247–259`), `Settlement` (`:261–286`).
   `disposedError` und `noResourceError` bleiben im Store (der Store braucht sie selbst; das Modul
   bekommt sie über den Host).
2. Der Host, exportiert, `@internal`, im Stil von `CatalogLoad`:

   ```ts
   /** What the subscriptions of a `TextureStore` take from the store they subscribe for. @internal */
   export interface SubscriptionHost {
     /** Whether `dispose()` of the store has run. */
     isDisposed(): boolean;
     /** Whether the store carries a resource under `id`. */
     has(id: string): boolean;
     /** A follower of the resource the store carries under `id`, see `ResourceFollower`. */
     followerOf(id: string): ResourceFollower;
     /** Hears the next `ready` of the store once, the one going out right now included; answers the way to take it back. */
     onReadyOnce(hear: () => void): () => void;
     /** Hears the `dispose` event of the store once; answers the way to take it back. */
     onDispose(hear: () => void): () => void;
     /** Gives a resource the image source and the atlas adapter pick of the store, where it has none of its own. */
     equip(resource: AnyTextureResource): void;
     /** The texture factory of the store, `undefined` while it has no renderer. */
     textureFactory(): TextureFactory | undefined;
     /** The error a promise of `what` rejects with on a disposed store. */
     disposedError(what: string): Error;
     /** The error a promise rejects with for an id the store carries no resource under, with the reason of a refused item. */
     noResourceError(id: string): Error;
   }
   ```

3. Die Klasse, exportiert, TSDoc mit `@internal`: »The subscriptions of a `TextureStore`:
   `on()`, `getAsync()` and `acquireAsync()` subscribe through it, one per store.« Felder:
   `readonly #host: SubscriptionHost` (Konstruktor `constructor(host: SubscriptionHost)`) und
   `#warnedAboutRenderer = false` mit dem Kommentar von `TextureStore.ts:475`. Methoden:

   ```ts
   subscribe<V>(
     id: string,
     type: TextureResourceSubType | readonly TextureResourceSubType[],
     callback: (value: V, resource: TextureResource) => void,
     warnOutOfReach: boolean,
     what: string,
   ): () => void

   getOnce<V, H extends boolean>(
     method: 'getAsync' | 'acquireAsync',
     id: string,
     type: TextureResourceSubType | readonly TextureResourceSubType[],
     options: {signal?: AbortSignal} | undefined,
     asLease: H,
   ): Promise<H extends true ? TextureStoreLease<V> : V>

   #subscribeToResource<V>(
     id: string,
     type: TextureResourceSubType | readonly TextureResourceSubType[],
     callback: (value: V, resource: TextureResource) => void,
     warnOutOfReach: boolean,
     what: string,
     resource: AnyTextureResource,
     hold: (release: () => void) => void,
   ): void

   #watchResource(
     what: string,
     id: string,
     subTypes: readonly TextureResourceSubType[],
     resource: AnyTextureResource,
     hold: (release: () => void) => void,
     giveUp: (error: Error) => void,
   ): void
   ```

   Körper und Kommentare wortgleich aus `#subscribe()` (`:1160–1191`), `#getOnce()`
   (`:1349–1429`), `#subscribeToResource()` (`:1193–1281`), `#watchResource()` (`:1431–1460`),
   mit genau diesen Ersetzungen:
   - `MapSubTypes<T>` → `V` (in den Casts `val as …`, `valuesArg as …`); der Typparameter `T`
     entfällt, die Casts `type as TextureResourceSubType` und
     `(Array.isArray(type) ? type : [type]) as readonly TextureResourceSubType[]` bleiben.
   - `this.#disposed` → `this.#host.isDisposed()` (in `subscribe` und `getOnce`).
   - `this.#followerOf(id)` → `this.#host.followerOf(id)` (in `subscribe` und `getOnce`).
   - `this.#onReadyOnce(…)` → `this.#host.onReadyOnce(…)` (in `subscribe` und `getOnce`).
   - `once(this, OnDispose, unsubscribe)` → `this.#host.onDispose(unsubscribe)` (in `subscribe`);
     `once(this, OnDispose, () => giveUp(disposedError(what)))` →
     `this.#host.onDispose(() => giveUp(this.#host.disposedError(what)))` (in `getOnce`).
   - `disposedError(what)` beim Start von `getOnce` → `this.#host.disposedError(what)`.
   - `this.#resources.has(id)` → `this.#host.has(id)`;
     `noResourceError(id, this.#refusedItems.get(id))` → `this.#host.noResourceError(id)`.
   - `this.#subscribe(…)` in `getOnce` → `this.subscribe<V>(…)`;
     `this.#subscribeToResource(…)` → `this.#subscribeToResource<V>(…)`.
   - In `#subscribeToResource` die zwei ersten Zeilen (`resource[imageSource] ??= …`,
     `if (resource.type === 'atlas') resource[atlasAdapterPicker] ??= …`) →
     `this.#host.equip(resource);` direkt vor `resource.activate();`; und
     `if (this.#textureFactory.value && !resource.textureFactory) { resource.textureFactory = this.#textureFactory.value; }`
     → `const factory = this.#host.textureFactory();` gefolgt von
     `if (factory && !resource.textureFactory) { resource.textureFactory = factory; }`.
   - `this.#warnedAboutRenderer` bleibt so geschrieben (jetzt Feld der Klasse; eine Instanz je
     Store, also weiter »once per store«).
   - Die `// biome-ignore lint/suspicious/noConsole: …`-Zeilen wandern mit ihren `console.warn`.

   Die Reihenfolge im Körper von `getOnce()` bleibt Zeile für Zeile: Disposed-Prüfung,
   Abort-Prüfung, `Settlement`, `giveUp`, `onAbort`, `subscribe`, Follower samt
   `#watchResource`, `onDispose`, `onReadyOnce`, Signal — der Kommentar `:1401–1404` hängt
   daran.

Importe: `on`, `once` aus `@spearwolf/eventize` (`once` für `TextureResourceEvents.Dispose` in
`#watchResource`); `changeRefCount`, `loadFailureFor`, `subTypesOutOfReach`,
`type TextureResourceLoadFailure` aus `./internals.js`; `type ResourceFollower` aus
`./ResourceFollower.js`; `type TextureFactory` aus `./TextureFactory.js`;
`type AnyTextureResource, type TextureResource, TextureResourceEvents, type TextureResourceSubType`
aus `./TextureResource.js`; `type TextureStoreLease` aus `./TextureStore.js` (nur als Typ);
`describeValue`, `articleOf` aus `../utils/describeValue.js`. `imageSource` und
`atlasAdapterPicker` braucht das Modul nicht mehr (über `equip`).

### 5. `src/texture/TextureStore.ts`

- Modulebene: es entfallen `joinTextureClasses`, `ItemRefusal`, `CheckedItem`, `CheckedCatalog`,
  `articleOf`, `resourceDisposedError`, `resourceFailedError`, `outOfReachError`, `leaseOn`,
  `Settlement`. Es bleiben `TextureResourceSubTypeMap`, `MapTuple`, `MapSubTypes`,
  `TextureStoreErrorEvent`, `TextureStoreEvents` mit den `On…`-Aliasen, `reportError`,
  `PlaceholderNote`, `refusalOf`, `FIELDS_READ_BY_TYPE`, `TYPE_SPECIFIC_FIELDS`,
  `noResourceError`, `disposedError`, `TextureStoreLease`, `TextureStoreParseOptions`,
  `TextureStoreLoadOptions`.
- Importe: `type CheckedCatalog, type CheckedItem, type ItemRefusal, writeCatalogItems` aus
  `./writeCatalogItems.js`; `TextureStoreSubscriptions` aus `./TextureStoreSubscriptions.js`;
  `articleOf` aus `../utils/describeValue.js`. Es entfallen (im Store danach nirgends mehr
  gelesen, gezählt in Zug 0): `batch`, `changeRefCount`, `loadFailureFor`, `subTypesOutOfReach`,
  `type TextureResourceLoadFailure`, `resolveRelativeUrl`, `expectDefined`. Es bleiben
  `imageSource` und `atlasAdapterPicker` (`#equip`), `TextureResourceEvents` und `Priority`
  (`#adopt`). `TextureResource` liest der Store danach nur noch in den TSDoc-Links
  `{@link TextureResource.activate}` (`:558`, `:613`): als `type`-Import behalten; meldet
  `biome check` ihn als ungenutzt, entfällt er.
- Feld `#warnedAboutRenderer` (`:475–476`) entfällt. Neues Feld direkt hinter `#loadUnderWay`
  (`:484`), vor dem Konstruktor:

  ```ts
  // the subscriptions of on(), getAsync() and acquireAsync(): they reach this store only through
  // what it hands them here
  readonly #subscriptions = new TextureStoreSubscriptions({
    isDisposed: () => this.#disposed,
    has: (id) => this.#resources.has(id),
    followerOf: (id) => this.#followerOf(id),
    onReadyOnce: (hear) => this.#onReadyOnce(hear),
    onDispose: (hear) => once(this, OnDispose, hear),
    equip: (resource) => this.#equip(resource),
    textureFactory: () => this.#textureFactory.value,
    disposedError,
    noResourceError: (id) => noResourceError(id, this.#refusedItems.get(id)),
  });
  ```

- Neue private Methode direkt vor `#adopt()`:

  ```ts
  // the image source and the atlas adapter pick of this store, for a resource that has none of its
  // own: a resource built by a parse() gets them as it joins, one handed to a subscription as well
  #equip(resource: AnyTextureResource): void {
    resource[imageSource] ??= this.#imageSource;
    if (resource.type === 'atlas') resource[atlasAdapterPicker] ??= this.#pickAtlasAdapter;
  }
  ```

  In `#adopt()` werden die zwei Zeilen `:1085–1086` zu `this.#equip(resource);`; der Kommentar
  `:1082–1084` (»the image source goes in before …«) bleibt darüber stehen.
- `parse()` `:805`: `this.#writeItems(data, checked, options?.baseUrl)` →

  ```ts
  writeCatalogItems(data, checked, {
    resources: this.#resources,
    defaultTextureClasses: this.defaultTextureClasses,
    atlasAdapters: this.#atlasAdapters,
    baseUrl: options?.baseUrl,
    adopt: (id, resource) => this.#adopt(id, resource),
  });
  ```

  (Destrukturierung `const {updatedResources, publishError} = …` bleibt.)
- Es entfallen die privaten Methoden `#namedAtlasAdapter()`, `#writeItems()`, `#writeItem()`,
  `#subscribe()`, `#subscribeToResource()`, `#getOnce()`, `#watchResource()`.
- `on()` `:1157` →
  `return this.#subscriptions.subscribe<MapSubTypes<T>>(id, type, (value) => callback(value), true, \`on(${describeValue(id)}, ${describeValue(type)})\`);`
- `getAsync()` `:1321` → `return this.#subscriptions.getOnce<MapSubTypes<T>, false>('getAsync', id, type, options, false);`
- `acquireAsync()` `:1346` → `return this.#subscriptions.getOnce<MapSubTypes<T>, true>('acquireAsync', id, type, options, true);`
- Öffentliche Signaturen und TSDoc der öffentlichen Methoden bleiben Zeichen für Zeichen gleich.
- Kein Kommentar im Store nennt danach eine Methode oder ein Feld, das gewandert ist (heute nennt
  keiner eins; `#readyLate` `:454` nennt `#onReadyOnce()`, das bleibt). Prüfung, aus dem
  Repo-Root, Ergebnis leer:
  `grep -n -E "#(subscribe|subscribeToResource|getOnce|watchResource|writeItems|writeItem|namedAtlasAdapter|warnedAboutRenderer)\b" packages/twopoint5d/src/texture/TextureStore.ts`

### 6. `docs/architecture.md` §2 `texture/` (Library)

In `packages/twopoint5d/docs/architecture.md`, Abschnitt `### \`texture/\``, hinter dem Satz
»That call runs as the module loads, which is why the `sideEffects` of the package name it.« und
vor »`TexturePackerJson` reads …« einfügen, umbrochen wie der Absatz (Zeilen bis 100 Zeichen):

> `TextureStore.ts` keeps the catalog, the lifecycle of the store and its public methods, and
> hands the rest to modules beside it: `checkTextureStoreData.ts` checks the json of a catalog,
> `loadCatalog.ts` fetches it, `writeCatalogItems.ts` writes the items of a `parse()` into their
> resources, and `TextureStoreSubscriptions.ts` runs the subscriptions of `on()`, `getAsync()` and
> `acquireAsync()`, which follow the resource of an id from instance to instance through
> `ResourceFollower.ts`. Each of them reaches the store only through what the store hands it.

### 7. Prüfen und berichten

- Das Verify-Kommando oben, aus dem Repo-Root; die Export-Probe muss leer sein.
- `wc -l packages/twopoint5d/src/texture/TextureStore.ts` in den Report (vorher 1552).
- Die drei Specs aus Schritt 1 im Report mit Name und dem grünen Lauf **vor** dem Umbau.
- Die geänderten Dateien vor dem Verlassen ganz lesen (bei `TextureStore.ts` und
  `TextureStore.spec.ts` die geänderten Stellen samt Nachbarn) und melden, was darin falsch ist und
  nicht zum Paket gehört.

## Findings im Volltext

**READ-003 · low · packages/twopoint5d/src/texture/TextureResource.ts:403** (weitere:
`TextureStore.ts:340`, `CameraRig.ts:243`, `StageArt.ts:165`, `StageRenderer.ts:352`,
`PanControl2D.ts:375`, `CameraBasedVisibility.ts:595`) — Große Klassen in Verantwortlichkeiten
zerlegen

Sechs Dateien tragen mehrere Verantwortlichkeiten, die nur gemeinsam zu verstehen sind:
`TextureResource.ts` (1818 Zeilen: Basisklasse, drei Shape-Klassen, Friend-Zugriff über einen
`static {}`-Block), `TextureStore.ts` (1544: Katalogprüfung, Schreiblogik, Abo-Maschinerie,
Promise-Settlement), `CameraRig.ts` (1754: Moves, Tracks, Lift, Look, Lock-on, Flight-Seite,
Precompile in über 40 privaten Feldern), `StageArt.ts` (rund 1300: Laden dreier Quellformen,
Store-Following, Pose-Schreiben), die Hierarchiepflege in `StageRenderer.ts` (parent-Setter,
`add()`, `remove()` über vier Stellen) und `PanControl2D.ts` (892: Tastatur, Pointer,
Cursor-Stylesheet). In `CameraBasedVisibility` sind `computeVisibleTiles()` und
`#findVisibleTiles()` je über 120 Zeilen lang. Ein großer Teil der Zeilen ist Prosa, die
Reihenfolgen und Reentrancy trägt, die der Code nicht zeigt; die Hot-Path-Teile sind bewusst
ausgerollt und durch Allocation-Specs gehalten — die stehen nicht zur Debatte.

Empfehlung: Nicht als eigener Umbau, sondern wenn eine der Dateien ohnehin angefasst wird: die
Shape-Klassen der `TextureResource` in eigene Module (den `ShapeContext` über ein Symbol aus
`internals.ts`), Abo-Pfad und Item-Schreiben aus dem Store, Lift/Precompile/Flight-Seite aus dem
`CameraRig`, Laden und Reload aus `StageArt`, die Cursor-Regel aus `PanControl2D`,
`#emptyResult()`/`#writeResult()` aus `CameraBasedVisibility`. Verhaltenszusagen, die heute nur
im Kommentar stehen, vorher als Specs festhalten.

Dieses Paket: der Teil `TextureStore` — Abo-Pfad samt Promise-Settlement und Item-Schreiben.
Die Teile `TextureResource` (10d), `CameraRig` (10i), `StageArt` (10f), `StageRenderer` und
`PanControl2D` (10g) und `CameraBasedVisibility` (10h) gehören anderen Paketen.

**Nebenbefund · low · packages/twopoint5d/src/texture/textureResourceBase.ts:239–240** —
`wrongShapeError()` bildet den unbestimmten Artikel des Ressourcentyps mit einer eigenen Kopie
des Ausdrucks, den `TextureStore.ts:218` als `articleOf` führt. Vorbestehend seit `5ae68bb9`
(`TextureResource.ts:239`). Ins Paket genommen, weil dieses Paket `articleOf` ohnehin einen
gemeinsamen Ort geben muss (Store und Abo-Modul lesen ihn) und die dritte Kopie daneben dieselbe
Doppelung wäre, die der Ort beseitigt.

## Begründungen aus Zug 0

- **Schnitt nach dem Ziel des Grobplans.** Die Katalogprüfung bleibt im Store, obwohl sie mit dem
  Schreiben eng zusammenhängt (`CheckedCatalog` ist der Vertrag zwischen beiden): das Ziel sagt
  »behält Katalog«, die Empfehlung des Audits nennt »Abo-Pfad und Item-Schreiben«. Die Typen des
  Vertrags wohnen beim Schreiber, der sie liest; der Store importiert sie als Typ — so entsteht
  kein Zyklus und `TextureStore.ts` exportiert nichts Neues.
- **Host statt Ereignisnamen.** Die Abo-Maschinerie bekommt `onReadyOnce`, `onDispose` und
  `followerOf` als Funktionen, weil `TextureStoreEvents` ein Laufzeitwert in `TextureStore.ts`
  ist und ein Import daraus einen Laufzeitzyklus schlösse. `#onReadyOnce()`, `#readyLate`,
  `#whenReady()` und `#followerOf()` bleiben im Store: sie hängen an der Reihenfolge von
  `parse()` und an `whenReady()`/`whenResource()`.
- **Eine Klasse für die Abos, Funktionen für das Schreiben.** Die Abos tragen Zustand je Store
  (`#warnedAboutRenderer`, »once per store«), das Schreiben keinen; das folgt 10i
  (`CameraPlacement` als Klasse, `cameraPrecompile.ts` als Funktionen).
- **`#equip()`** fasst die zwei Zeilen zusammen, die heute in `#adopt()` und
  `#subscribeToResource()` stehen, weil der Host sonst zwei Interna (`#imageSource`,
  `#pickAtlasAdapter`) einzeln herausreichen müsste; Verhalten gleich (`??=` an beiden Stellen).
- **`@internal`** an den Exporten der neuen Module wie in 10d und 10i (`stripInternal: true` in
  `tsconfig.json:49`); `TextureStore.d.ts` verweist auf keinen davon (`#subscriptions` ist privat).
- **Modell mittlere Stufe, Effort medium:** ein Modul umbauen, Körper wortgleich, Signaturen und
  Ersetzungen stehen hier; drei Specs schreiben ist mehr als eine Transkription.

## Urteil des Reviewers (Zug 3, `paket-10e.review-0.json`)

- **READ-003, Teil `TextureStore` — behoben.** Abo-Maschinerie samt Promise-Settlement in
  `src/texture/TextureStoreSubscriptions.ts` (`Settlement` ab Z. 64, `subscribe`/`getOnce` ab
  Z. 164, `#subscribeToResource` Z. 247, `#watchResource` Z. 336); Item-Schreiben in
  `src/texture/writeCatalogItems.ts` (`writeCatalogItems`, `writeItem`); der Store verdrahtet beide
  über `#subscriptions` und den `CatalogWrite`-Port in `parse()`. Reihenfolge in `getOnce()` und
  `#subscribeToResource()` gelesen und wie geplant.
- **Nebenbefund `wrongShapeError()` — behoben.** `articleOf` in `src/utils/describeValue.ts:133`,
  `wrongShapeError()` liest ihn, Meldungstext gleich; `[aeiou]` steht nur noch dort.

Kleine Befunde (keine Runde):

- `src/texture/writeCatalogItems.ts:21`, `:29`, `:121` — Kommentare nennen `TextureStore#checkItems()`;
  in der Schreibweise des Repos liest sich das wie eine aufrufbare Methode, es ist aber das private
  `#checkItems()` des Stores.
- `packages/twopoint5d/docs/architecture.md:153–158` — der neue Satz klingt nach vollständiger
  Aufzählung dessen, was der Store abgibt, lässt aber `SharedImageCache.ts` und `atlasAdapters.ts`
  aus (wortgleich mit der Vorgabe aus Zug 0).

Abweichungen des Implementierers (nur Kommentare, die nach dem Umzug ins Leere gezeigt hätten):
`#checkItems()` → `TextureStore#checkItems()` (drei Stellen in `writeCatalogItems.ts`), »promise of
`#getOnce()`« → `getOnce()`, `off(this, OnReady, …)` → `off(store, OnReady, …)` in
`TextureStoreSubscriptions.ts`. `@internal` steht an den neuen Exporten teils als `// @internal`;
die gebauten `.d.ts` beider Module sind `export {};`.
