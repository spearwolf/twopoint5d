# Paket 6 — Stage-Art: Quellen, Laden und Reload

Gehört zu `./remediation-plan.md`. Dort stehen Marke, Hash und der Stand des
Laufs, hier die Einzelheiten dieses Pakets. Bei Widerspruch gilt der Plan.

- Findings: BUG-004 (medium), RES-004 (low), PERF-003 (low), BUG-015 (low), PERF-004 (low), TYPE-002 (low), RES-005 (low)
- Ziel: Frame-Nummern haben eine Obergrenze, Layer-Namen ignorieren Query und Fragment, Laden ist parallel begrenzt und gibt bei Fehlern Atlanten frei, Reload-Fehler werden als Problem gemeldet, und die Quellform läuft als Union statt per Cast.
- Modell: stärkste Stufe — vier Quelldateien eines Moduls, eine asynchrone Drosselung, ein Reload, der atomar werden muss, und ein Modul-Mock in der Spec; ein Fehlgriff in der Reihenfolge von Lesen und Schreiben fällt erst im Review auf
- Effort: medium — die Drosselung ist eine vorgeschriebene Schleife in einem Thread, die öffentliche API ändert sich nicht, alle Namen und Werte stehen unten
- Dateien:
  - `packages/twopoint5d/src/stage-art/artSources.ts`
  - `packages/twopoint5d/src/stage-art/artOptions.ts`
  - `packages/twopoint5d/src/stage-art/StageArt.ts`
  - `packages/twopoint5d/src/stage-art/loadLayerFiles.ts`
  - `packages/twopoint5d/src/stage-art/artSources.spec.ts`
  - `packages/twopoint5d/src/stage-art/StageArt.spec.ts`
  - `packages/twopoint5d/docs/stage-art.md`
  - `packages/twopoint5d/docs/proposals/stage-art-layers.md`
  - `packages/twopoint5d/CHANGELOG.md`
- Verify: `pnpm run ci` (das volle Gate; es misst `src/stage-art/**` gegen die Coverage-Schwellen 93/90/96/94 und fährt `hot-path-allocations.stage-art.spec.ts` und `packages/twopoint5d-testing/test/stage-art.test.js`). Während der Arbeit genügt `pnpm nx test twopoint5d -- src/stage-art`.
- Commit: `fix(stage-art): bound the frame numbers of layer names, leave a url's query out of them, decode layer files four at a time, and keep an art whole when reading its files or a reload fails`
  - Body (je eine Zeile): `A name <layer>#<n> with an n of 65535 or more is a problem of its layer, and its frame is left out.` · `The atlas of a files source belongs to the art before the files are read, so dispose() releases it when reading them fails.` · `A reloaded sheet the art cannot read leaves its layers, frames and texture as they were, with one problem of the source.` · `The source of an art is narrowed through one type guard per shape, and the groups of an Aseprite sheet are found in one pass.`
- Verlauf:
  - 2026-12-10 Zug 0: Detailplan steht · alle sieben Findings unverändert an den Fundstellen des Audits (`git diff 5ae68bb9 HEAD -- packages/twopoint5d/src/stage-art/` leer) · keine offenen Folgen (Pakete 3, 4, 5: keine) · kein Eintrag aus »Offene Befunde« mit derselben Ursache · zwei neue vorbestehende Nebenbefunde nach »Offene Befunde« (`StageArt.ts:285` Options per Referenz, `artSources.ts:668` Summe Layer × Frames) · Restplan unverändert
  - 2026-12-10 Zug 1: Implementierer beauftragt (opus, effort medium), Report nach `paket-6.impl-0.json`
  - 2026-12-10 Zug 2: Report FERTIG · 9 Dateien geändert (6 unter `src/stage-art/`, Guide, Proposal, CHANGELOG) · 11 Regressionstests vor dem Fix rot · Arbeitsbaum schmutzig · eigener Verify `pnpm run ci` exit=0 (`paket-6.verify.log`)
  - 2026-12-10 Zug 3: Reviewer beauftragt (opus, effort medium), Diff `paket-6.diff`, Report nach `paket-6.review-0.json`
  - 2026-12-10 Zug 3: Urteil — alle sieben Findings behoben, kein kritischer, kein wichtiger Befund, vier kleine · Diff `paket-6.diff`
  - 2026-12-10 Zug 4: keine Runde (nur kleine Befunde)
  - 2026-12-10 Zug 5: committet 3e678096, getragen von `paket-6.verify.log` (exit=0, keine Änderung seit Zug 2)

## Urteil des Reviewers (`paket-6.review-0.json`)

| Finding | Urteil | Fundstelle |
| --- | --- | --- |
| BUG-004 | behoben | `artSources.ts:326–333` (`MAX_FRAMES`, `beyondFramesReason`), `:628–631` in `readAseprite()`, `:920–923` in `readNamedFrames()` vor `layerOf()` |
| RES-004 | behoben | `StageArt.ts:773` — `#filesAtlas` vor `readLayerFiles()` |
| PERF-003 | behoben | `loadLayerFiles.ts:94–106` — Requests sofort, vier Läufer, `#fetch`/`#decode` lehnen nie ab, nach `drop()` kein weiterer Decode |
| BUG-015 | behoben | `artSources.ts:793` — `layerFileName()` schneidet String-Einträge am ersten `?` |
| PERF-004 | behoben | `artSources.ts:646–650` — `lastMemberOf` in einem Durchgang |
| TYPE-002 | behoben | `artOptions.ts:170–193` vier Guards, `shapeOf()` als Kette, kein Quell-Cast mehr in `StageArt.ts`/`artOptions.ts` |
| RES-005 | behoben | `StageArt.ts:671–684` `#reload()` mit `try`, `:696–731` `#reread()` erst lesen, dann schreiben |

Kleine Befunde (keine Runde):
- `src/stage-art/artOptions.ts:30` — TSDoc-Zeile von `StageArtSource` mit dem Query-Einschub rund 170 Zeichen lang, Block bricht sonst bei ~100 um.
- `docs/stage-art.md:143`, `docs/proposals/stage-art-layers.md:696` — Absätze nicht neu umbrochen (einsames »place of the layer. It«, eine Zeile ~150 Zeichen).
- `docs/stage-art.md:134` — Tabellenzeile endet elliptisch auf »a `#` is«; besser »a `#` is part of it«.
- `CHANGELOG.md:53` — »such a name throws in no constructor and freezes no page« beschreibt den alten Fehler über seine Verneinung, grenzt an einen Rückblick.

## Abgleich (Zug 0, 2026-12-10)

Seit dem Audit-Commit `5ae68bb9` hat kein Paket `packages/twopoint5d/src/stage-art/`, `docs/stage-art.md` oder `docs/proposals/stage-art-layers.md` angefasst. Jede Fundstelle steht, wo das Audit sie sah:

| Finding | Fundstelle jetzt | Urteil |
| --- | --- | --- |
| BUG-004 | `artSources.ts:319–324` `frameNumberOf()` nimmt jede Ziffernfolge; `:924–929` `Array.from({length: count})` in `readNamedFrames()`; `:651` `frameCount` und `:668` `Array.from({length: frameCount})` in `readAseprite()`; `artOptions.ts:285` liest die Dateiliste synchron im Konstruktor | unverändert |
| RES-004 | `StageArt.ts:757` `readLayerFiles(…)` vor `:763` `this.#filesAtlas = outcome.atlas` | unverändert |
| PERF-003 | `loadLayerFiles.ts:88` `Promise.all(files.map(… this.#decode(…)))` | unverändert |
| BUG-015 | `artSources.ts:770` `layerFileName()` gibt den String ganz zurück; `:763–767` `frameNameOfFile()` schneidet am letzten `/` und `.` | unverändert |
| PERF-004 | `artSources.ts:631` `entries.slice(index + 1).some(…)` je Eintrag | unverändert |
| TYPE-002 | `StageArt.ts:302`, `:322`, `:326`, `:608`, `:616`, `:622`, `:641` und `artOptions.ts:273`, `:284` casten die Quelle nach `shapeOf()` | unverändert |
| RES-005 | `StageArt.ts:660` `store.on(…, … => this.#reload(…))`, `:667–679` `#reload()` ohne `try`; `:684–714` `#reread()` schreibt `#problems`, `#canvas`, `#frame` vor den Layern | unverändert |

Was der Abgleich darüber hinaus festgestellt hat und wofür es im Vorgehen steht:

- `framesOfTag()` in `asepriteTags()` (`artSources.ts:521`) kann nicht über die Frames wachsen: `AsepriteJson.parse()` lehnt einen Tag außerhalb der Frames des Sheets schon ab (`texture/AsepriteJson.ts:400–440`, `checkFrameTags`). Kein Schritt dafür.
- Nach der Obergrenze aus Schritt 1 gibt es für `#read()` beim Reload und für `readLayerFiles()` in `#loadFiles()` keinen Auslöser mehr in einer Quelle: beide werfen dann nur noch, wenn der Aufrufer sein Options-Objekt (oder die Liste loser Layer) nach `new StageArt()` ändert — der Nebenbefund `StageArt.ts:285` in »Offene Befunde«. Die Regressionstests von Schritt 6 und 7 lösen den Wurf deshalb über einen Modul-Mock aus (Schritt 8), nicht über diese Änderung: sonst brächen sie, sobald die Drain-Runde den Nebenbefund behebt.
- `artFrameOf()` (`artLayout.ts:44–62`) wirft nur für `pxPerUnit`, `origin`, `focus`, die der Konstruktor schon geprüft hat — beim Reload also nur unter derselben Bedingung.
- Der Listener aus `#follow()` hängt über `on(resource, subType, …)` an den Events der Ressource (`texture/TextureStore.ts:1259–1283`); ein Wurf aus `#reload()` geht in deren Emit-Kette.
- Der Browser-Test `packages/twopoint5d-testing/test/stage-art.test.js:445` lädt vier Dateien und bleibt von der Drosselung auf vier unberührt; die Specs `StageArt.spec.ts:1770` und `:1905` halten das Dekodieren einer Datei an und bleiben grün (die gehaltene Datei blockiert nur ihren Platz, die übrigen drei arbeiten die Liste weiter ab).

## Abweichungen von den Empfehlungen des Audits

- **BUG-004**: Die Grenze sitzt in den beiden Lesern (`readAseprite()`, `readNamedFrames()`), nicht in `frameNumberOf()`/`parseLayerFileName()`. Ein `undefined` aus `frameNumberOf()` machte `steam#99999999` zu einem einfachen Namen — einem Layer dieses Namens — statt zu einem ausgelassenen Frame von `steam`, und nur die Leser kennen Layer und Problemliste. Die Grenze für `frameCount` in `readAseprite()` folgt daraus von selbst: dort zählen nur noch Nummern unter der Grenze.
- **PERF-003**: Limit 4, das untere Ende der Empfehlung — eine Vollbild-Datei hält beim Trimmen Bitmap und Pixel zugleich (2 × 8 MiB bei 1920 × 1080). Dekodiert wird in der Reihenfolge der Liste.
- **BUG-015**: Nur String-Einträge verlieren ihre Query; der `name` eines `File` ist kein URL, ein `?` darin bleibt Teil des Namens.
- **RES-005**: Über die Empfehlung hinaus (a) wird `#reread()` in Lesen und Schreiben geteilt, damit auch ein Wurf mitten in den Layern die Art auf dem alten Stand lässt — die Beschreibung des Findings nennt genau diesen Halbzustand; (b) tauscht ein gescheiterter Reload die Textur nicht und rückt weder `#followedAtlas` noch `#followedTexture` vor — eine neue Textur unter den Frames des alten Atlas zeigte falsche Bilder, und ein späterer Wert mit demselben Atlas wird erneut gelesen.

## Vorgehen

Vor dem ersten Edit `AGENTS.md` lesen (Regeln für Fehlermeldungen, `describeValue()`, `#`-Private, Tests). Keine Finding-IDs, kein Rückblick auf den Vorzustand — in Code, Kommentaren, Tests, Doku, CHANGELOG und Commit-Message (Abschnitt »Konventionen« im Plan-Kopf). Bei jedem Korrektheitsfix zuerst den Regressionstest schreiben und rot laufen sehen; der rote Lauf gehört in den Report.

### Schritt 1 — Obergrenze für Frame-Nummern (BUG-004)

In `artSources.ts`:

1. Neben `frameNumberOf()` (Z. 318–324) eine exportierte Konstante und einen Helfer:

   ```ts
   /**
    * A layer of an art holds at most this many frames — as many as an Aseprite sprite: a name
    * `<layer>#<n>` numbers one of them with an n from 0 to 65534.
    */
   export const MAX_FRAMES = 65535;

   // a name `<layer>#<n>` with an n past the frames a layer holds: its frame is left out, a problem of its layer
   const beyondFramesReason = (name: string): string =>
     `the frame ${describeValue(name)} numbers a frame beyond the ${MAX_FRAMES} frames a layer holds — the art leaves it out`;
   ```

   `MAX_FRAMES` kommt nicht in `public-api.ts` (wie `MAX_LAYERS`). `frameNumberOf()` und `parseLayerFileName()` bleiben, wie sie sind.

2. `readAseprite()`, Schleife Z. 599–610: direkt nach `if (layer === '') continue;`

   ```ts
   if (n >= MAX_FRAMES) {
     problems.push({layer, reason: beyondFramesReason(name)});
     continue;
   }
   ```

   Damit sehen `framesByLayer`, `durations` und `frameCount` (Z. 649–652) nur Nummern unter `MAX_FRAMES`.

3. `readNamedFrames()`, Schleife Z. 838–852, im Zweig `if (parsed.frameOf !== undefined)` **vor** `layerOf(…)`:

   ```ts
   if (parsed.frame! >= MAX_FRAMES) {
     problems.push({layer: parsed.frameOf, reason: beyondFramesReason(frameName)});
     continue;
   }
   ```

   Der Frame legt keinen Layer an und tritt keinem bei; den Layer gibt es nur, wenn andere Namen ihn bilden. `loadLayerFiles.ts` bleibt dafür unverändert: eine solche Datei wird geladen und gepackt, aber nicht gezeichnet (eine Prüfung dort wäre dieselbe Regel ein zweites Mal).

4. Tests in `artSources.spec.ts`, alle vor dem Fix rot:
   - `readLayerFiles()` mit `['steam#0.png', 'steam#4294967295.png', 'steam#1.png']` und Results wie im Test `a numbered strip steam#0 … steam#3 …` (Z. 549): Layer `['steam']`, zwei Frames, `problems` gleich `[{layer: 'steam', reason: 'the frame "steam#4294967295" numbers a frame beyond the 65535 frames a layer holds — the art leaves it out'}]`. **Genau 4294967295 oder mehr nehmen**: vor dem Fix wirft `Array.from` bei einer Länge von 2^32 sofort `RangeError`; eine Nummer zwischen 65535 und 4294967294 ließe den roten Lauf hängen statt scheitern.
   - Die Grenze selbst: `readLayerFiles()` ohne Results mit `['steam#0.png', 'steam#65534.png', 'steam#65535.png']` — `steam` hat 65535 Frames (`frames.length === 65535`), `steam#65535` ist das eine Problem.
   - `readAtlasSource()` eines Aseprite-Sheets: das Kitchen-Fixture (`asepriteJson()`) mit einem zusätzlichen Frame-Eintrag `steam#4294967295` (Kopie eines `steam`-Eintrags, Layout wie im Fixture) — `steam` behält seine vier Frames, das Problem wie oben mit `layer: 'steam'`.
5. Test in `StageArt.spec.ts`, `describe('a files source')`: `new StageArt({files: ['steam#0.png', 'steam#4294967295.png'], baseUrl: BASE})` wirft nicht, `names` ist `['steam']`; nach `loaded` steht das Problem in `art.problems`, `art.layer('steam').frameCount` ist 1. Beide Dateien über `serve()` ausliefern. Vor dem Fix wirft der Konstruktor `RangeError`.

### Schritt 2 — Query nicht Teil des Layer-Namens (BUG-015)

1. `layerFileName()` in `artSources.ts` (Z. 769–770):

   ```ts
   /**
    * The name of an entry of a files source: a url up to its query — `wall@600.png` of
    * `wall@600.png?v=3` —, a `File` by its whole `name`. The name carries the layer's name, depth,
    * frame and pivot; a `#` in it is part of the name, never a fragment.
    */
   export const layerFileName = (entry: string | File): string => {
     if (typeof entry !== 'string') return entry.name;
     const query = entry.indexOf('?');
     return query < 0 ? entry : entry.slice(0, query);
   };
   ```

   `urlOfLayerFile()` (`loadLayerFiles.ts:22–23`) bleibt: der Request trägt die Query. Meldungen, die eine Datei nennen (`the file "…" did not load …`), nennen sie damit ohne Query; das `url` des Problems trägt sie ganz.
2. Tests, vor dem Fix rot:
   - `artSources.spec.ts`, neues `describe('layerFileName()')` neben `describe('frameNameOfFile()')` (Z. 438): `'wall@600.png?v=1.2'` → `'wall@600.png'`; `'art/steam#3.png?v=2/3'` → `'art/steam#3.png'`, und `frameNameOfFile()` davon → `'steam#3'`; `new File([], 'odd?name.png')` → `'odd?name.png'`.
   - `StageArt.spec.ts`, `describe('a files source')`: Dateien `['wall@600.png?v=1.2', 'steam#0.png?v=2']`, in `serve()` unter genau diesen Schlüsseln (der Stub dekodiert die URL, `%23` wird `#`). `names` ist `['wall', 'steam']`, `art.layer('wall').rest?.depth` ist 600, die Requests gehen an `${BASE}wall@600.png?v=1.2` und `${BASE}steam%230.png?v=2`.

### Schritt 3 — Dekodieren auf vier Dateien zugleich begrenzen (PERF-003)

In `loadLayerFiles.ts`:

1. Neue Konstante neben `FILES_ATLAS_MAX_SIZE`:

   ```ts
   /**
    * How many files of a files source are decoded and trimmed at a time: a full-canvas file holds its
    * decoded bitmap and, while it is trimmed, its pixels once more.
    */
   export const FILES_DECODED_AT_ONCE = 4;
   ```

2. `#decode(entry, url)` (Z. 98–149) teilen:
   - `#fetch(entry: string | File, url: string): Promise<Blob | string>` — ein String: `fetch(url, {signal})`, `response.ok`, `blob()`, jeder Fehler der Problem-String wie jetzt (Z. 103–110); ein `File`: es selbst. **`#fetch` lehnt nie ab**: ein Request, der scheitert, während seine Datei auf einen Platz wartet, hinterlässt sonst eine Unhandled Rejection.
   - `#decode(blob: Blob, file: string): Promise<Decoded | string>` — alles ab `createImageBitmap(blob)` (Z. 114–148), unverändert samt Meldungen.
3. `run()` (Z. 81–96): alle Requests sofort, das Dekodieren durch eine Schleife mit `FILES_DECODED_AT_ONCE` Läufern in der Reihenfolge der Liste:

   ```ts
   // every request goes out at once; the decoding — a bitmap of the whole canvas, and its pixels while
   // it is trimmed — takes FILES_DECODED_AT_ONCE files at a time, in the order of the list
   const blobs = files.map((file, index) => this.#fetch(file, urls[index]!));
   const decoded: (Decoded | string)[] = [];
   let next = 0;
   const decodeNext = async (): Promise<void> => {
     while (!this.#dropped && next < files.length) {
       const index = next++;
       const blob = await blobs[index]!;
       decoded[index] = typeof blob === 'string' ? blob : await this.#decode(blob, layerFileName(files[index]!));
     }
   };
   await Promise.all(Array.from({length: Math.min(FILES_DECODED_AT_ONCE, files.length)}, decodeNext));
   if (this.#dropped) return undefined;
   ```

   Der Rest von `run()` bleibt. Nach `drop()` startet kein Läufer ein weiteres Dekodieren.
4. TSDoc der Klasse `LayerFilesLoad` (Z. 49–56) nachziehen: jeder Request sofort, einer je Datei, ein `File` ohne Request; dekodiert und getrimmt werden vier Dateien zugleich, in der Reihenfolge der Liste; Rest wie jetzt.
5. Tests in `StageArt.spec.ts`, `describe('a files source')`:
   - `serve()` gibt zusätzlich `decodes: string[]` zurück: die Namen, deren Dekodieren der ganzen Datei begann — im Blob-Zweig des `createImageBitmap`-Stubs nach `await source.text()` und vor `await file.decodeGate` gepusht.
   - `decodes at most four files at a time, in the order of the list, while every request goes out at once`: zehn Dateien `f0.png` … `f9.png` (100 × 100, je eine Box `{x: i, y: 0, w: 2, h: 2}`), jede mit eigenem `held()`-`decodeGate`. Nach `for (let i = 0; i < 5; i++) await flush();`: zehn Requests, `decodes` gleich `['f0.png', 'f1.png', 'f2.png', 'f3.png']`. Gate von `f0` öffnen, flushen: `decodes` hat fünf Einträge, der letzte `f4.png`. Alle öffnen, `await art.loaded`: `problems` leer, zehn Layer, jeder `loaded`. Vor dem Fix rot (zehn Decodes zugleich).
   - `dispose() while files wait for their turn decodes none of them`: dieselben zehn Dateien, flushen, `art.dispose()`, alle Gates öffnen, flushen: `decodes` hat weiter vier Einträge, jede Bitmap ist genau einmal geschlossen, `canvases` ist leer.
   - Die bestehenden Tests `:1725` (»one request per file, side by side …«), `:1770` und `:1905` bleiben unverändert grün. Bricht einer, steht der Grund im Report — Assertions nicht ohne Begründung anpassen.

### Schritt 4 — Gruppen-Erkennung in einem Durchgang (PERF-004)

`readAseprite()`, Z. 616–634: vor `entries.forEach(…)` einmal den Index des letzten Eintrags je Gruppe sammeln, dann Z. 631 ersetzen:

```ts
// the index of the last entry that names each group: an entry is a group where a later entry names it
const lastMemberOf = new Map<string, number>();
entries.forEach((entry, index) => {
  if (isRecord(entry) && typeof entry['group'] === 'string') lastMemberOf.set(entry['group'], index);
});
…
const isGroup = (lastMemberOf.get(layer.name) ?? -1) > index;
```

Gleiches Ergebnis wie `entries.slice(index + 1).some(…)`, auch bei zwei Einträgen eines Namens. Kein neuer Test: die Gruppen-Tests `artSources.spec.ts:46`, `:126`, `:139`, `:158` tragen das Verhalten.

### Schritt 5 — Quellform über Type Guards (TYPE-002)

In `artOptions.ts`:

1. Drei Typen, exportiert für die Nachbarn, **nicht** in `public-api.ts`:

   ```ts
   /** A source of an atlas item of a store, with loose layers or without. */
   export type StoreSource = Extract<StageArtSource, {readonly store: TextureStore}>;
   /** A source of an atlas and its texture, already loaded, with loose layers or without. */
   export type AtlasSource = Extract<StageArtSource, {readonly atlas: TextureAtlas<unknown>}>;
   /** A source of full-canvas layer files. */
   export type FilesSource = Extract<StageArtSource, {readonly files: readonly (string | File)[]}>;
   ```

2. Vier Guards, jeder mit genau den Bedingungen seines Zweigs aus `shapeOf()` (Z. 164–189); die Inhalte von `layers` prüft weiter `checkLayerDefs()`:
   - `isPromiseSource(source: unknown): source is PromiseLike<unknown>` — `isObject(source) && typeof source['then'] === 'function'`
   - `isStoreSource(source: unknown): source is StoreSource`
   - `isAtlasSource(source: unknown): source is AtlasSource`
   - `isFilesSource(source: unknown): source is FilesSource`

   `shapeOf()` wird die Kette der vier Guards, Reihenfolge wie jetzt (Promise zuerst), Antwort unverändert.
3. `checkStageArt()`: Z. 273 → `const loose = isStoreSource(source) || isAtlasSource(source) ? source.layers : undefined;` · Z. 282–284 → `if (isFilesSource(source)) { … readLayerFiles(where, source.files.map(layerFileName), …` · `shape` fällt aus Rückgabetyp und Rückgabewert (nur der Konstruktor las es); Z. 271–272 bleiben.
4. In `StageArt.ts`:
   - Konstruktor Z. 281: `const {options: opts, subject, listed} = checkStageArt(source, options);`
   - Z. 298–303: `const first = isAtlasSource(source) ? {read: this.#read(source), texture: source.texture} : undefined;` und `const names = first?.read.layers.map((layer) => layer.name) ?? listed ?? opts.only ?? [];` (Kommentar Z. 298–300 bleibt sinngemäß).
   - Z. 321–329: `if (first !== undefined) this.#adopt(first.read, first.texture); else { this.#createLayers(names); void this.#load(source).catch(…); }`
   - `#load(source: StageArtSource | Promise<StageArtSource>)` — nimmt die ganze Union; eine Atlas-Quelle aus einem Promise behandelt der Körper schon heute (Z. 641–643):
     1. `let resolved: unknown = source;` · `if (isPromiseSource(source)) { try { resolved = await source; } catch … ; if (this.#disposed) return; }` (Fehlerzweig wie Z. 598–601)
     2. `if (isFilesSource(resolved)) { await this.#loadFiles(resolved); return; }`
     3. `if (!isStoreSource(resolved) && !isAtlasSource(resolved))` → `#fail(…none of the shapes…)` mit der Meldung von Z. 605, `return`
     4. lose Layer neben `only`/`layers` → `#fail(…)` mit der Meldung von Z. 610, `return` — für eine direkt übergebene Quelle unerreichbar, weil der Konstruktor schon abgelehnt hat
     5. `if (isStoreSource(resolved)) { const {store, id, layers} = resolved; … }` wie Z. 622–639 · sonst `const {atlas, texture, layers} = resolved;` und `this.#adopt(this.#read({atlas, layers}), texture);`
   - `#loadFiles(source: FilesSource)` statt `Extract<StageArtSource, {files: unknown}>`.
   - Danach castet weder `StageArt.ts` noch `artOptions.ts` eine Quelle: `grep -nE " as (\{|Extract|Exclude|Promise<StageArtSource>)" packages/twopoint5d/src/stage-art/StageArt.ts packages/twopoint5d/src/stage-art/artOptions.ts` findet nichts. Die übrigen `as` in `StageArt.ts` (`opts as StageArtOptions`, `this.#core as unknown as typeof this.mesh`, `this as StageArt<never>`, `as ArtLayer<…>`) gehören zum Generic `Features`, nicht zur Quelle, und bleiben.
5. Kein neuer Test: Verhalten unverändert, die `refuses`-Tests und die Promise-Quellen in `StageArt.spec.ts` tragen es; `typecheck` prüft die Verengung.

### Schritt 6 — Atlas der Files-Quelle gehört der Art vor dem Lesen (RES-004)

`#loadFiles()` (`StageArt.ts:745–765`): `this.#filesAtlas = outcome.atlas;` direkt hinter den Dispose-Check (Z. 752–755) ziehen, vor `readLayerFiles(…)`, mit dem Kommentar `// the art owns the atlas from here on: dispose() releases it, whatever reading the files below does`. Auf dem Weg der `refusal` ist `outcome.atlas` `undefined` (nichts gepackt).

Test in `StageArt.spec.ts`, `describe('a files source')`, vor dem Fix rot — `dispose() releases the DynamicAtlas of the files also where reading them failed`: `const {canvases} = serve(sceneFiles());`, `new StageArt({files: SCENE_FILES, baseUrl: BASE})`, **danach** `vi.mocked(readLayerFiles).mockImplementationOnce(() => { throw new Error('unreadable'); });` (der Aufruf des Konstruktors über `checkStageArt()` ist dann vorbei, der nächste ist der des Ladens), Warnungen stummschalten, `await art.loaded`: `art.problems` gleich `[{layer: undefined, reason: 'the art could not read its source: unreadable'}]`, `canvases` hat einen Eintrag (den Atlas). `art.dispose()`: dessen `width`/`height` sind `[0, 0]`.

### Schritt 7 — Reload, der nicht lesbar ist: Problem statt Halbzustand (RES-005)

In `StageArt.ts`:

1. Modul-Helfer neben `problemLine`:

   ```ts
   // what the sprite of a layer writes for each of its frames; undefined for a frame without a picture
   const preparedFramesOf = (spec: ArtLayerSpec): (PreparedSpriteFrame | undefined)[] =>
     spec.frames.map((frame) => (frame === undefined ? undefined : prepareLayerFrame(frame, spec.box)));
   ```

2. `#settleLayer(index, spec, prepared, reload)` nimmt die vorbereiteten Frames als Parameter; Z. 881 entfällt dort. `#adopt()` ruft `this.#settleLayer(i, layers[i]!, preparedFramesOf(layers[i]!), false)`.
3. `#reread(read)` (Z. 684–714) in zwei Hälften — erst alles, was an der Eingabe scheitern kann, dann die Schreibzugriffe:
   1. `const frame = artFrameOf(this.#subject, pxPerUnit, origin, focus, read.canvas);` · die `specs`-Map wie jetzt · je Layer `i`: `spec = specs.get(name)`, `lacking = spec === undefined`, bei `lacking` `this.#lackingSpec(i)`, und `preparedFramesOf(spec)` — gesammelt in einer lokalen Liste.
   2. Dann `this.#problems = read.problems;`, `#canvas`, `this.#frame = frame;` und je Layer in Reihenfolge: bei `lacking` das Problem »the reloaded source has no layer …« pushen, dann `#settleLayer(i, spec, prepared, true)`; danach die Probleme neuer Layer, `#stackDirty`, `#warnProblems(…)` wie jetzt. Die Reihenfolge der Probleme bleibt exakt die heutige (Specs vergleichen Listen mit `toEqual`).
   3. Kommentar über der ersten Hälfte: `// read and laid out in full before the art takes any of it: a reload that throws leaves the art as it was`.
4. `#reload(atlas, texture)` (Z. 667–679):

   ```ts
   if (this.#disposed) return;
   if (atlas !== this.#followedAtlas) {
     try {
       this.#reread(this.#read({atlas, layers: this.#followedLoose}));
     } catch (error) {
       // the art keeps what it showed — its layers, their frames and the texture — until a value it can read
       // comes; a texture of the new image under the frames of the old atlas would draw the wrong pictures
       this.#problems = [
         {layer: undefined, reason: `the art could not read its reloaded source, and keeps what it showed: ${messageOf(error)}`},
       ];
       this.#warnProblems('its source reloaded with');
       return;
     }
     this.#followedAtlas = atlas;
   }
   if (texture !== this.#followedTexture) { … wie jetzt … }
   ```

   Bei einem Fehlschlag rücken weder `#followedAtlas` noch `#followedTexture` vor, die Textur wird nicht getauscht, `takeChanged()` bleibt `false`.
5. Klassen-TSDoc (Z. 154–158) ergänzen: ein Sheet, das die Art nicht lesen kann, lässt sie, wie sie war — Layer, Frames, Textur —, und {@link problems} sagt warum.
6. Tests in `StageArt.spec.ts`, `describe('following a store item')`, beide vor dem Fix rot. Jeder Test stellt die Implementierung des Mocks in einem `try … finally` wieder her (`getMockImplementation()` vorher sichern, im `finally` per `mockImplementation(original)` zurücksetzen) — verlass dich nicht darauf, dass `restoreMocks` oder `vi.restoreAllMocks()` eine `vi.fn()` aus einer Modul-Fabrik zurücknimmt. Während des fehlschlagenden Reexports wirft der Mock bei **jedem** Aufruf: ob der Store den Listener einmal oder zweimal ruft, ist seine Sache.
   - `a reloaded sheet the art cannot read leaves its layers, frames and texture as they were, with one problem of the source, until one it can read comes`: `loadedArt()`; `art.set('box', {x: 60})`; vorher sichern: `box.box`, `box.frameCount` (2), `box.sprite.x`, `art.mesh.getTexture('colorMap')`, `art.canvas`; `art.takeChanged()` einmal leeren. `readAtlasSource` wirft (`new Error('unreadable')`), `reexport(store, reexportedJson())`, auf den neuen `resource.atlas` warten, `flush()`, Mock zurück. Dann: alle gesicherten Werte unverändert (`toBe` für Objekte), `art.problems` gleich `[{layer: undefined, reason: 'the art could not read its reloaded source, and keeps what it showed: unreadable'}]`, die Warnung nennt diesen Grund, `art.takeChanged()` ist `false`. Danach ein lesbarer `reexport(store, reexportedJson())`: `box.frameCount` ist 1.
   - `a reload that fails partway through its layers leaves every layer as it was`: `prepareLayerFrame` wirft ab seinem zweiten Aufruf nach Beginn des Tests (`let calls = 0; … if (++calls >= 2) throw new Error('unpreparable'); return original(frame, box);`) — beim Reload von `reexportedJson()` ist das der Frame von `box` nach dem von `back`. Vorher sichern: `art.layer('back').box`, `art.layer('box').box`, `art.canvas`. Nach dem Reexport: alle drei unverändert (`toBe`), `box.frameCount` 2, `art.problems` gleich `[{layer: undefined, reason: 'the art could not read its reloaded source, and keeps what it showed: unpreparable'}]`.
   - Die bestehenden Reload-Tests ab Z. 859 bleiben unverändert grün.

### Schritt 8 — Modul-Mock der Leser in `StageArt.spec.ts`

Oben in `StageArt.spec.ts`, nach dem Muster von `src/vertex-objects/createIndicesArray.spec.ts:7–10`:

```ts
import type * as ArtSourcesModule from './artSources.js';
import {prepareLayerFrame, readAtlasSource, readLayerFiles} from './artSources.js';

// the readers of the sources, called through as they are; a test makes one of them throw where nothing a
// source holds can: a reload, a read of the files, a layer partway through a reload
vi.mock('./artSources.js', async (importOriginal) => {
  const original = await importOriginal<typeof ArtSourcesModule>();
  return {
    ...original,
    readAtlasSource: vi.fn(original.readAtlasSource),
    readLayerFiles: vi.fn(original.readLayerFiles),
    prepareLayerFrame: vi.fn(original.prepareLayerFrame),
  };
});
```

Die Wrapper rufen durch; alle übrigen Tests der Datei laufen gegen das echte Verhalten. Der Import von `ArtLayerDef` (Z. 28) bleibt.

### Schritt 9 — Doku

Überschriften des Guides **nicht** umbenennen: ihre Anker stehen in `apps/lookbook/published-urls.txt`, und `astro build` scheitert an einem umbenannten.

`packages/twopoint5d/docs/stage-art.md`:
- »A scene out of layer PNGs«, Tabelle (Z. 127–133): die Zeile `steam#0.png` … nennt die Nummern 0 bis 65534 — ein Layer hält höchstens 65535 Frames, so viele wie ein Aseprite-Sprite —; eine neue Zeile oder ein Satz danach: die Query einer URL (`wall@600.png?v=3`, ein Cache-Buster) geht mit dem Request hinaus und ist nicht Teil des Namens, ein `#` schon.
- Der Absatz Z. 139–144 (»The art fetches every file at once, one request each, decodes it and trims it …«): jeder Request sofort, einer je Datei; dekodiert und getrimmt werden vier Dateien zugleich, in der Reihenfolge der Liste — eine Vollbild-Datei hält dabei Bitmap und Pixel —; Rest wie jetzt.
- Referenz »Sources«, Zeile `{files, baseUrl?}` (Z. 865): die Query nicht Teil des Namens; der Satz »An art holds at most 8192 layers.« (Z. 879–880) um »and a layer at most 65535 frames« ergänzen.
- »Reloading a sheet while the page runs« nach der Aufzählung, vor dem Absatz Z. 726: ein Sheet, das die Art nicht lesen kann, lässt sie, wie sie war — Layer, Frames, Textur —, mit einem Problem der Quelle; das nächste lesbare Export nimmt sie.
- »`loaded` and `problems`«, Tabelle (Z. 1050–1074): Zeile »a frame name `<layer>#<n>` with an n of 65535 or more | the frame left out, a problem of its layer« und Zeile »a reloaded sheet the art cannot read | the art as it was before the reload, one problem of the source«.

`packages/twopoint5d/docs/proposals/stage-art-layers.md`:
- §4.2 »Trimmed at load.« (Z. 683–689) und »One request per file …« (Z. 702–703): Requests sofort, Dekodieren und Trimmen vier zugleich in der Reihenfolge der Liste.
- §4.2 »Frames.« (Z. 690–695): nummeriert von 0 bis 65534.
- §5.5 im Absatz ab Z. 868: der Satz zum gescheiterten Reload.
- §14, Punkt »File names with `%` or `?`.« (Z. 1131–1132): die Query ist entschieden — vom ersten `?` an nicht Teil des Namens, der Request trägt sie —; offen bleibt nur das `%`. Punkt umformulieren auf »File names with `%`.«

TSDoc: `LayerFilesLoad` (Schritt 3.4), `layerFileName` (Schritt 2.1), Klasse `StageArt` (Schritt 7.5), `StageArtSource` (`artOptions.ts:24–32`: hinter »under `baseUrl`« ein Einschub — die Query einer URL geht mit dem Request hinaus und ist nicht Teil des Namens).

`packages/twopoint5d/CHANGELOG.md`, `[Unreleased]`, nach dem Skill `updating-changelog` (laden; freigegebene Abschnitte bleiben unverändert):
- `### Changed`: ein Files-Quelle einer `StageArt` schickt jeden Request sofort und dekodiert und trimmt vier Dateien zugleich, in der Reihenfolge der Liste (Verweis »A scene out of layer PNGs« in `docs/stage-art.md`).
- `### Fixed`: (1) ein Name `<layer>#<n>` mit n ab 65535 ist ein Problem seines Layers, sein Frame bleibt draußen — ein Layer hält höchstens 65535 Frames; (2) die Query einer URL einer Files-Quelle ist nicht Teil des Layer-Namens, der Request trägt sie; (3) `dispose()` gibt den Atlas einer Files-Quelle auch frei, wo das Lesen der Dateien scheiterte; (4) ein Reload, den die Art nicht lesen kann, lässt Layer, Frames und Textur, wie sie waren, mit einem Problem der Quelle, und kein Fehler verlässt die Art.
- Kein Migration Guide: keine Signatur und kein Export ändert sich.
- Schritt 6 des Skills (Katalog, Skill): in Zug 0 geprüft — `catalog/stage-art/stage-art.md` und `skills/using-twopoint5d/` sagen nichts über Ladereihenfolge, Query oder Frame-Grenze; beim Schreiben noch einmal gegenlesen.

`docs/architecture.md` (Repo-Root) und `packages/twopoint5d/docs/architecture.md` §`stage-art/` beschreiben das Laden nicht und bleiben.

## Findings im Volltext

**BUG-004 · medium · packages/twopoint5d/src/stage-art/artSources.ts:924** (weitere: `artSources.ts:668`, `:651`, `artOptions.ts:285`) — Obergrenze für Frame-Nummern in Namen der Form `<layer>#<n>` setzen
`frameNumberOf()` akzeptiert jede Ziffernfolge; `readNamedFrames()` legt daraus `Array.from({length: max + 1})` an, `readAseprite()` ebenso über `frameCount`. Ein Dateiname wie `steam#999999999.png` (etwa eine auf die Seite gezogene `File`) lässt die Schleife Hunderte Millionen Einträge anlegen und den Tab einfrieren oder den Speicher sprengen; ab 2^32 wirft `Array.from` einen RangeError. Bei einer `files`-Quelle läuft das schon synchron im Konstruktor (`checkStageArt` ruft `readLayerFiles` auf), bei Atlanten im Konstruktor oder beim Reload. Die Obergrenze MAX_LAYERS gilt nur für Layer, nicht für Frames.
Beleg: `const count = Math.max(...layer.numbered.keys()) + 1; ... frames = Array.from({length: count}, ...)`
Empfehlung: In `frameNumberOf()`/`parseLayerFileName()` eine Obergrenze (z. B. die Frame-Zahl einer Aseprite-Datei, 65535) erzwingen; größere Nummern als Problem des Layers melden und das Frame überspringen. Dieselbe Grenze für `frameCount` in `readAseprite()` nutzen.

**RES-004 · low · packages/twopoint5d/src/stage-art/StageArt.ts:757** (weitere: `StageArt.ts:763`) — Atlas der files-Quelle freigeben, wenn `readLayerFiles()` wirft
`#loadFiles()` nimmt `outcome.atlas` in Besitz, ruft aber `readLayerFiles()` auf, bevor `this.#filesAtlas` gesetzt wird. Wirft `readLayerFiles()` (etwa durch das Frame-Nummern-Muster), fängt der `.catch` im Konstruktor den Fehler und ruft `#fail()`; der gepackte DynamicAtlas samt Canvas/Texture wird nie disposed, weil weder `#filesAtlas` noch ein finally ihn kennt.
Beleg: `const read = readLayerFiles(...);` steht vor `this.#filesAtlas = outcome.atlas;`
Empfehlung: `this.#filesAtlas = outcome.atlas` direkt nach dem Dispose-Check setzen (dispose() räumt ihn dann ab) oder `readLayerFiles` in try/catch mit `outcome.atlas?.dispose()` fassen.

**PERF-003 · low · packages/twopoint5d/src/stage-art/loadLayerFiles.ts:88** — Parallelität beim Laden der Layer-Dateien begrenzen
`run()` startet `#decode` für alle Dateien gleichzeitig (`Promise.all`); bis zu 8192 Layer sind erlaubt. Jede Datei hält gleichzeitig Blob, Voll-Canvas-ImageBitmap und beim Trimmen ein `getImageData` (laut Kommentar 8 MiB bei 1920 × 1080). Bei einer Szene mit 50 bis 100 Vollbild-Layern entstehen kurzzeitig mehrere hundert MiB und ebenso viele parallele Requests; der Trim-Scan läuft zudem synchron auf dem Main Thread.
Beleg: `const decoded = await Promise.all(files.map((file, index) => this.#decode(file, urls[index]!)));`
Empfehlung: Dekodieren mit kleinem Limit (z. B. 4 bis 8 Dateien gleichzeitig) in einem Worker-Pool-Schleifenmuster; die Requests dürfen weiter früh starten, nur Decode und Trim werden gedrosselt.

**BUG-015 · low · packages/twopoint5d/src/stage-art/artSources.ts:763** (weitere: `artSources.ts:770`) — Query und Fragment der URL beim Ableiten des Layer-Namens abschneiden
`layerFileName()` gibt für URL-Strings den ganzen String zurück, `frameNameOfFile()` schneidet nur am letzten `/` und letzten `.`. Eine URL wie `wall@600.png?v=1.2` ergibt den Namen `wall@600.png?v=1` (die Tiefe wird nicht erkannt, der Layer heißt anders), und ein `/` in der Query verschiebt die Schnittstelle. Cache-Busting-Parameter sind bei Asset-URLs verbreitet.
Beleg: `const base = file.slice(file.lastIndexOf('/') + 1); const dot = base.lastIndexOf('.');`
Empfehlung: Bei String-Einträgen vor dem Ableiten alles ab dem ersten `?` abtrennen (das `#` bleibt Teil des Namens, wie dokumentiert) und den Fall in der Doku nennen.

**PERF-004 · low · improvement · packages/twopoint5d/src/stage-art/artSources.ts:631** — Gruppen-Erkennung in `readAseprite()` ohne quadratischen Slice
Für jeden Eintrag von `meta.layers` wird `entries.slice(index + 1).some(...)` gebaut: O(n²) Zeit und je Eintrag eine Kopie des Rests. Bei vielen Layern (bis 8192 erlaubt) kostet das beim Laden und bei jedem Reload spürbar.
Empfehlung: Einmal ein `Set` der vorkommenden `group`-Namen bilden; ein Eintrag ist Gruppe, wenn sein Name im Set steht und ein späterer Eintrag ihn nennt (Index des letzten Vorkommens je Gruppe speichern).

**TYPE-002 · low · improvement · packages/twopoint5d/src/stage-art/StageArt.ts:322** (weitere: `StageArt.ts:302`, `:326`, `:608`, `:616`, `:622`, `:641`) — Quellform als Union statt Casts durch den Konstruktor führen
`checkStageArt()` liefert die Form als String `shape`, nicht als Type Guard; Konstruktor und `#load()` casten die Quelle danach mehrfach (`source as {texture: Texture}`, `resolved as {store, id}`, `Extract<...>`). Stimmen Prüfung und Cast einmal nicht überein, meldet der Compiler nichts.
Empfehlung: `shapeOf()` als diskriminierende Guards je Form (`isAtlasSource(x): x is ...`) schreiben und im Konstruktor/`#load()` damit verengen.

**RES-005 · low · packages/twopoint5d/src/stage-art/StageArt.ts:667** (weitere: `StageArt.ts:660`) — Fehler im Reload eines Store-Items abfangen und als Problem melden
Der erste Load ist per `.catch` in `#fail()` abgesichert; `#reload()` läuft als Handler von `store.on(...)` ohne try/catch. Wirft `#read()`/`#reread()` mittendrin (z. B. durch das Frame-Nummern-Muster aus dem anderen Finding), bleibt die Art halb aktualisiert (`#problems` und `#frame` neu, Layer teils alt) und der Fehler geht an den Emitter des Stores.
Empfehlung: `#reload` in try/catch fassen und den Fehler als `StageArtProblem` des Reloads melden; die Art bleibt auf dem alten Stand, bis ein gültiger Wert kommt (vor dem Schreiben erst lesen, dann umschalten).

## Nebenbefunde aus Zug 0 — Begründung der Urteile

Beide vorbestehend (`stage-art/` seit `5ae68bb9` unverändert, `git diff 5ae68bb9 HEAD` leer), beide `→ Scope`, beide nicht in diesem Paket:

- `StageArt.ts:285` — die Art behält das Options-Objekt des Aufrufers und unter `:658` dessen Liste loser Layer, und liest `only`, `layers`, `pxPerUnit`, `origin`, `focus`, `renderer` beim Laden und bei jedem Reload neu (`:589`, `:609`, `:687`, `:748`, `:756`, `:790`). Andere Ursache als RES-004/RES-005 — dort fehlt der Schutz um ein fehlbares Lesen, hier wird einmal geprüft und später ungeprüft gelesen. Nach diesem Paket ist die Folge eine gemeldete Panne statt eines Lecks oder Halbzustands; der Fix (Optionen beim Bau kopieren und einfrieren, tief genug für `layers`) gehört in die Drain-Runde. Die Tests dieses Pakets hängen bewusst nicht daran (Schritt 8).
- `artSources.ts:668`, `:926`, `StageArt.ts:881` — die Frame-Liste jedes Layers ist so lang wie die höchste Nummer (im Aseprite-Sheet die des ganzen Sprites, auch für Layer ohne eigenes Frame). Mit der Grenze aus Schritt 1 ist jeder Layer begrenzt, die Summe nicht: 8192 Layer nahe 65535 Frames sind rund 537 Mio. Einträge, doppelt mit den vorbereiteten Frames. Die Ursache ist eine andere als BUG-004 — die Länge folgt dem gemeinsamen Frame-Index des Sprites, den die Tags brauchen —, und eine Grenze für die Summe wäre eine neue Ablehnung, die das Finding nicht verlangt. Severity low: es braucht eine eigens gebaute Quelle mit Tausenden Layern; die Probierstube nimmt fremde Dateien an.
