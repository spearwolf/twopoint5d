# Paket 10f — `StageArt`: Laden und Reload herauslösen, Stage-Art-Helfer je einmal

Gehört zu `./remediation-plan.md`. Dort stehen Marke, Hash und der Stand des Laufs, hier die
Einzelheiten dieses Pakets. Bei Widerspruch gilt der Plan.

- Findings: READ-003 (low), Teil `StageArt` · CONS-008 (low), Teil `stage-art/`
- Ziel: Das Laden einer Quelle, die die Art nicht sofort hält — ein Promise, ein Store-Item, eine
  Liste von Dateien —, und das Folgen eines Store-Items samt Reload stehen im internen Modul
  `loadArtSource.ts` neben `StageArt.ts`; `StageArt` behält, was eine Ladung und ein Reload in die
  Layer schreiben; `messageOf`, `bit` und die Paar-Prüfung gibt es in `stage-art/` je einmal.
- Modell: mittlere Stufe
- Effort: medium
- Dateien (alle unter `packages/twopoint5d/`):
  - `src/stage-art/loadArtSource.ts` — neu: `ArtSourceLoad`, `ArtSourceHost`, `readArtAtlas()`
  - `src/stage-art/StageArt.ts` — Laden, Folgen und Reload hinaus, Host-Objekt hinein
  - `src/stage-art/StageArt.spec.ts` — drei Charakterisierungs-Specs, sonst unverändert
  - `src/stage-art/artSources.ts` — Typ `ArtRead`, `assertPair()` entfällt
  - `src/stage-art/artLayout.ts` — `pairOf()` exportiert
  - `src/stage-art/artPose.ts` — `bit()` exportiert
  - `src/stage-art/artTrack.ts` — eigene Kopie von `bit()` entfällt
  - `src/stage-art/loadLayerFiles.ts` — `messageOf()` exportiert
  - `docs/architecture.md` §2 `stage-art/` (ein Satz)
  - `docs/proposals/stage-art-layers.md` — Statusliste (Z. 84–85) und Modulliste in §6 (Z. 920–933)
- Vorgehen: Schritte 0–6 unter »Vorgehen im Einzelnen«
- Verify (vom Repo-Root, wie in 10d/10e: Gate plus Export-Probe aus Paket 10, die leer bleiben muss):
  `pnpm run ci && node --input-type=module - -- packages/twopoint5d src/index.ts < /tmp/claude-1000/s/414776442876/scratchpad/remediation/paket-10.listExports.mjs | sed 's/^[^:]*: //' | tr ',' '\n' | sed 's/^ *//' | grep -v '^$' | diff /tmp/claude-1000/s/414776442876/scratchpad/remediation/paket-10.exports-before.txt -`
- Commit: `refactor(stage-art): give the load of a source and the following of a store item a module of their own beside StageArt, and keep messageOf, bit and the pair check once`
- Verlauf:
  - 2026-12-10 Zug 0 (A): Detailplan steht · READ-003 (Teil `StageArt`) unverändert, nur
    verschoben — `stage-art/` seit `3e678096` (Paket 6) unberührt, `StageArt.ts` 1313 Zeilen,
    Klasse `:174` (Audit `:165`) · CONS-008 (Teil `stage-art/`) unverändert, verschoben:
    `messageOf` `StageArt.ts:145` (Audit `:141`) = `loadLayerFiles.ts:52` (Audit `:47`), `bit`
    `StageArt.ts:85` = `artTrack.ts:57`, `pairOf()` `artLayout.ts:29` und `assertPair()`
    `artSources.ts:114` mit derselben Meldung · offene Folge aus Paket 13
    (`textureResourceBase.ts:1–3`, dazu `TextureResource.ts:3–4`) als Symptom von 10d →
    Nachtragspaket 14 hinter 10f · Nebenbefund `StageArt.ts:285` (Optionen per Referenz) andere
    Ursache, bleibt in »Offene Befunde« · Restplan: 14 zwischen 10f und 10g, sonst unverändert
  - 2026-12-10 Zug 1 (B): Implementierer beauftragt — sonnet, effort medium, Brief `paket-10f.impl-0.brief.md`, Report `paket-10f.impl-0.json`
  - 2026-12-10 Zug 2: Report FERTIG · neu `src/stage-art/loadArtSource.ts` (217 Z.), geändert `StageArt.ts` (1313→1166), `StageArt.spec.ts`, `artSources.ts`, `artLayout.ts`, `artPose.ts`, `artTrack.ts`, `loadLayerFiles.ts`, `docs/architecture.md`, `docs/proposals/stage-art-layers.md` · drei Charakterisierungs-Specs auf altem Code grün · Arbeitsbaum schmutzig · Verify exit=0 (`paket-10f.verify.log`), Export-Probe leer
  - 2026-12-10 Zug 3: Reviewer (opus, medium) — beide Findings behoben, kritisch 0, wichtig 0, klein 2 · Diff `paket-10f.diff`, Report `paket-10f.review-0.json`
  - 2026-12-10 Zug 4: keine Runde (nur kleine Befunde)
  - 2026-12-10 Zug 5: committet `d178882a`, Verify aus Zug 2 (`paket-10f.verify.log`, exit=0) trägt den Commit

## Urteil des Reviewers (Zug 3, 2026-12-10)

- READ-003 (Teil `StageArt`): behoben — `#read`, `#load`, `#follow`, `#reload`, `#loadFiles` und
  die Felder `#lease` … `#filesAtlas` stehen in `src/stage-art/loadArtSource.ts` (`readArtAtlas()`
  `:45–53`, `ArtSourceLoad` `:64–217`); `StageArt` hält `#sourceLoad` (`StageArt.ts:196–198`), den
  Host im Konstruktor (`:309–327`) und gibt ihn in `dispose()` frei (`:525`); was eine Ladung
  schreibt, steht unter `// --- what a load writes` (`:573`). Charakterisierungs-Specs
  `StageArt.spec.ts:780`, `:1082`, `:1280`.
- CONS-008 (Teil `stage-art/`): behoben — `bit` `artPose.ts:63` (importiert in `StageArt.ts` und
  `artTrack.ts:8`), `messageOf` `loadLayerFiles.ts:53` (genutzt dort und in `loadArtSource.ts`),
  Paar-Prüfung `pairOf()` `artLayout.ts:30`, gerufen in `artSources.ts:151`, `:158`; `assertPair`
  entfallen.
- Klein (keine Runde):
  - `packages/twopoint5d/docs/architecture.md:398` — Absatz nach dem eingefügten Satz nicht neu
    umbrochen, Zeile 127 Zeichen (sonst 100).
  - `packages/twopoint5d/docs/proposals/stage-art-layers.md:85` — Listenpunkt nach dem Einfügen von
    `loadArtSource.ts` nicht neu umbrochen, 112 Zeichen.

## Abgleich (Zug 0, 2026-12-10)

`git log --oneline 3e678096..HEAD -- packages/twopoint5d/src/stage-art/` ist leer: seit Paket 6
hat kein Commit das Modul berührt, Paket 10 nicht (dessen `public-api.ts` von `stage-art/` war
schon benannt).

| Fundstelle Audit | jetzt | Urteil |
| --- | --- | --- |
| READ-003 `StageArt.ts:165` (»rund 1300: Laden dreier Quellformen, Store-Following, Pose-Schreiben«) | `StageArt.ts` 1313 Zeilen, Klasse `:174`; Laden `#read()` `:589–597`, `#load()` `:599–645`, `#follow()` `:651–664`, `#reload()` `:668–690`, `#loadFiles()` `:762–783`; Felder `#lease` … `#filesAtlas` `:215–224`; Aufräumen in `dispose()` `:532–539`; Start im Konstruktor `:333–334` | unverändert, verschoben |
| CONS-008 `StageArt.ts:141` / `loadLayerFiles.ts:47` (`messageOf`) | `StageArt.ts:145`, `loadLayerFiles.ts:52`, wortgleich | unverändert, verschoben |
| CONS-008 `bit` | `StageArt.ts:85`, `artTrack.ts:57`, wortgleich | unverändert |
| CONS-008 `artLayout.ts:29` (`pairOf`/`assertPair`) | `pairOf()` `artLayout.ts:29–34` (gibt eine Kopie des Paars zurück), `assertPair()` `artSources.ts:114–118` (dieselbe Prüfung, dieselbe Meldung, ohne Rückgabe), gerufen `:150`, `:157` | unverändert |

`sprites/runCheckKind.ts:9` hat ein ähnliches Muster mit anderer Semantik (ein String bleibt, wie
er ist) und gehört nicht zum Finding.

## Weg und Begründung

**Was »Laden und Reload« hier heißt.** Das Audit zählt drei Verantwortlichkeiten der Datei:
»Laden dreier Quellformen, Store-Following, Pose-Schreiben«. Hinaus gehen die ersten beiden —
alles, was eine Quelle *beschafft*: das Promise abwarten, die Form prüfen, den Lease eines
Store-Items nehmen und an das Abo übergeben, das Abo selbst, die Unterscheidung »neuer Atlas / neue
Textur« eines Reloads samt dem Festhalten bei einem unlesbaren Reload, die Dateiladung mit ihrem
`DynamicAtlas`. Im Rig bleibt, was eine Ladung in die Layer *schreibt*: `#adopt()`, `#reread()`,
`#lackingSpec()`, `#settleLayer()`, `#createLayers()`, `#fail()`, `#finish()`,
`#warnProblems()`. Diese Methoden lesen und schreiben die Pose-Puffer (`#poses`, `#rests`,
`#flags`, `#preset`, `#frameCounts`, `#prepared`, `#boxes`, `#sprites`), die `#write()` im Hot Path
liest; sie hinauszuziehen hieße, den ganzen Layer-Zustand in ein geteiltes Objekt zu legen — ein
Umbau des Hot Paths, den Regel (3) des Schnitts nicht deckt und das Finding nicht verlangt.

**Wie das Modul die Art erreicht.** Über ein Host-Objekt aus Pfeilfunktionen, das der Konstruktor
der Art baut — das Muster von `TextureStoreSubscriptions` (Paket 10e,
`src/texture/TextureStore.ts:370–380`). Kein neuer Friend-Zugriff über den `static {}`-Block
(`StageArt.ts:265–269` bleibt, wie er ist: er gehört `ArtLayer`).

**Wo `readArtAtlas()` steht.** In `loadArtSource.ts`, nicht in `artSources.ts`:
`StageArt.spec.ts:37–45` mockt `./artSources.js` und macht `readAtlasSource`, `readLayerFiles`,
`prepareLayerFrame` zu durchrufenden `vi.fn` (Schnittstelle von Paket 6). Ein Aufruf innerhalb von
`artSources.ts` ginge am Mock vorbei, und die Reload-Specs, die `readAtlasSource` werfen lassen
(`:1061–1101`, `:1103–1134`), liefen ins Leere. Aus `loadArtSource.ts` importiert, greift der Mock.

**Wo die Helfer je einmal stehen.**
- `bit()` in `artPose.ts`: beide Nutzer (`StageArt.ts`, `artTrack.ts`) importieren dort schon die
  Slots `POSE_*`, deren Bit er bildet. Er gibt eine Smi zurück; über die Modulgrenze geboxt wird
  nichts, `pnpm test:allocations` hält es.
- `messageOf()` in `loadLayerFiles.ts`: nach dem Umbau nutzen ihn nur noch `loadLayerFiles.ts` und
  `loadArtSource.ts`, und `loadArtSource.ts` importiert `LayerFilesLoad` von dort ohnehin; die
  umgekehrte Richtung wäre ein Zyklus. Kein Umzug nach `utils/`: das Ziel ist »in `stage-art/` je
  einmal«, und die Variante in `sprites/runCheckKind.ts` hat andere Semantik.
- `pairOf()` in `artLayout.ts`: `artLayout.ts` ist das Blatt (importiert nur `artPose.ts` und
  `utils/`), `artSources.ts` importiert von dort schon `LayerBox`. Eine Funktion, die prüft und das
  Paar zurückgibt, deckt beide Aufrufer; als Anweisung gerufen wie `assertFinite()` und
  `assertPositiveFinite()` in `checkLayerOptions()` (`artSources.ts:151`, `:158`).

**`ArtRead`.** Die Form `{canvas, layers, problems}` steht heute dreimal in `StageArt.ts` (`:590`,
`:695`, `:795`) und zweimal als Rückgabetyp in `artSources.ts` (`:1016`, `:1058`); über die neue
Modulgrenze braucht sie einen Namen. Er steht bei den Lesern in `artSources.ts`.

**Nebenbefund `StageArt.ts:285` (»Offene Befunde«, Paket 6) bleibt draußen.** Seine Ursache ist,
dass die Art das Options-Objekt des Aufrufers behält und bei jedem Laden neu liest — eine Frage der
Eingabe-Eigentümerschaft, nicht der Größe der Klasse oder doppelter Helfer. Er blockiert kein
späteres Paket. Das Modul übernimmt das Verhalten unverändert (Regel (1) des Schnitts: Verhalten
bleibt): es hält dieselbe Referenz und liest `only`, `layers`, `renderer` beim Laden und bei jedem
Reload. Die Drain-Runde behebt ihn dann in beiden Dateien; Zug 5 schreibt seine Fundstellen um
(siehe »Nach dem Commit«).

## Vorgehen im Einzelnen

Pfade relativ zu `packages/twopoint5d/src/stage-art/`. Meldungstexte bleiben Zeichen für Zeichen
gleich — die Specs vergleichen sie. Kommentare, die mitwandern, behalten ihren Wortlaut, wo er
weiter stimmt; wo ein Kommentar die Art als Handelnde nennt und jetzt die Ladung handelt, wird das
Subjekt angepasst (»its art«), nie mit einem Satz über den Vorzustand.

### 0. Charakterisierungs-Specs vor dem Umbau (Regel (2) des Schnitts)

Drei Zusagen stehen heute nur in Kommentar oder TSDoc. In `StageArt.spec.ts` festhalten, **auf dem
unveränderten Code laufen lassen und grün sehen**, Lauf samt Ausgabe in den Report; erst dann
Schritt 1. Helfer der Datei: `heldBack()` `:84`, `flush()` `:94`, `fakeRenderer()` `:96`,
`silenceWarnings()` `:147`, `sceneAtlas()` `:75`, `loadedArt()` `:875`.

a) In `describe('loading')`, hinter `'a promise that resolves with none of the shapes is a problem
   of the source'` (`:771–778`) — die Zusage aus `StageArt.ts:619–623` (»a source handed in
   directly was refused this by the constructor already«), für ein Promise bisher ohne Spec:

   ```ts
   test.each([
     ['only', {only: ['lamp']}],
     ['layers', {layers: {}}],
   ] as const)(
     'a promise that resolves with loose layers while the options name %s is a problem of the source',
     async (_, options) => {
       const warn = silenceWarnings();
       const source = {atlas: sceneAtlas(), texture: new Texture(), layers: [{name: 'lamp'}]};
       const art = new StageArt(Promise.resolve(source), options);
       await art.loaded;
       expect(art.problems).toEqual([
         {layer: undefined, reason: 'the source the promise resolved with names loose layers, and the options name only or layers'},
       ]);
       expect(warn).toHaveBeenCalledOnce();
       expect(art.mesh.getTexture('colorMap')).toBeUndefined();
     },
   );
   ```

b) In `describe('dispose()')`, hinter `'a load that lands after it is dropped, and loaded resolves'`
   (`:1233–1243`) — die TSDoc von `dispose()` (»A load still on its way is dropped when it lands«)
   für eine Quelle, die scheitert:

   ```ts
   test('a load that fails after it is dropped is no problem, and says nothing', async () => {
     const warn = silenceWarnings();
     const {promise, reject} = heldBack();
     const art = new StageArt(promise);
     art.dispose();
     reject(new Error('gone'));
     await flush();
     expect(art.problems).toEqual([]);
     expect(warn).not.toHaveBeenCalled();
   });
   ```

c) In `describe('following a store item')`, hinter `'a new texture of the same sheet — a new
   renderer — swaps the texture alone, and reads the sheet no more'` (`:1044–1059`) — die TSDoc
   von `takeChanged()` (»… brought a new atlas or texture while a layer is shown«), deren
   Gegenfall keinen Spec hat; der Texturtausch geht künftig über den Host:

   ```ts
   test('a new texture while no layer is shown swaps the texture, and is no change', async () => {
     const {store, art, resource} = await loadedArt();
     for (const name of art.names) art.set(name, {visible: false});
     art.takeChanged();
     const textureBefore = resource.texture;

     store.renderer = fakeRenderer();
     await vi.waitFor(() => expect(art.mesh.getTexture('colorMap')).not.toBe(textureBefore));

     expect(art.mesh.getTexture('colorMap')).toBe(resource.texture);
     expect(art.takeChanged()).toBe(false);
     store.dispose();
   });
   ```

Specs nach den Regeln aus Paket 1: `vi.spyOn`/`vi.fn`, `restoreMocks: true` nimmt Spies zurück.
Fällt einer davon auf dem alten Code rot aus, ist die Zusage falsch verstanden: nicht den Code
anpassen, sondern im Report melden (`FERTIG_MIT_VORBEHALT` oder `BLOCKIERT`).

### 1. Die Helfer je einmal

a) `artPose.ts`: neben `poseSlotOf` exportieren

   ```ts
   /** The bit of the pose slot `slot` in a mask of fields: `1 << slot`. */
   export const bit = (slot: number): number => 1 << slot;
   ```

   `StageArt.ts:85` und `artTrack.ts:57` löschen, beide importieren `bit` aus `./artPose.js` (in
   die bestehende Importliste). `ALL_FIELDS`, `MOVE`, `SCALE` … in `StageArt.ts:86–95` und
   `DISCRETE_BITS` in `artTrack.ts:70` bleiben, wo sie stehen.
b) `loadLayerFiles.ts:52`: `messageOf` exportieren, mit Doc-Kommentar
   `/** The message of a thrown value: its message for an Error, else the value as describeValue() writes it. */`.
   `StageArt.ts:145` löschen (nach Schritt 3 liest `StageArt.ts` es nicht mehr).
c) `artLayout.ts:29`: `export function pairOf(…)` — Signatur und Körper bleiben, dazu ein
   Doc-Kommentar (`/** Checks that \`value\` is a pair of finite numbers and answers a copy of it. @throws {TypeError} … */`).
   In `artSources.ts` `assertPair()` (`:114–118`) löschen; `:150` wird
   `if (pivot !== undefined) pairOf(subject, \`the pivot ${of}\`, pivot);`, `:157` wird
   `if (at !== undefined) pairOf(subject, \`the at ${of}\`, at);`; der Import `:13` wird
   `import {type LayerBox, pairOf} from './artLayout.js';`. `isFiniteNumber` bleibt importiert
   (weiter genutzt, z. B. `:229`).

### 2. `ArtRead` in `artSources.ts`

Hinter `ArtLayerSpec` (`:81–98`):

```ts
/** What reading a source gives an art: the canvas its layers were painted on — none for loose layers —, its layers and the problems. */
export interface ArtRead {
  canvas: {width: number; height: number} | undefined;
  layers: ArtLayerSpec[];
  problems: StageArtProblem[];
}
```

`readAtlasSource()` (`:1016`) und `readLayerFiles()` (`:1058`) erklären `ArtRead` als
Rückgabetyp; `readLooseLayers()` behält seinen (ohne `canvas`). Nicht in `public-api.ts`.

### 3. Neues Modul `loadArtSource.ts`

Nur Importe, ein Interface, eine Funktion und eine Klasse — keine Anweisung auf oberster Ebene
außerhalb einer Deklaration, also kein Eintrag in `sideEffects` (der Wächter
`scripts/sideEffects/librarySideEffects.test.mjs` aus Paket 13 prüft das im Gate). Nicht in
`public-api.ts`.

```ts
import type {Texture} from 'three/webgpu';

import type {DynamicAtlas} from '../texture/DynamicAtlas.js';
import type {TextureAtlas} from '../texture/TextureAtlas.js';
import type {TextureStore, TextureStoreLease} from '../texture/TextureStore.js';
import {describeValue} from '../utils/describeValue.js';
import {type FilesSource, isAtlasSource, isFilesSource, isPromiseSource, isStoreSource, SHAPES, type StageArtOptions, type StageArtSource} from './artOptions.js';
import {type ArtLayerDef, type ArtRead, layerFileName, readAtlasSource, readLayerFiles, readLooseLayers, type StageArtProblem} from './artSources.js';
import {LayerFilesLoad, messageOf} from './loadLayerFiles.js';

/** What an {@link ArtSourceLoad} hands its art, and asks of it. */
export interface ArtSourceHost {
  /** Whether the art is disposed: a load or a value of the store item that lands afterwards is dropped. */
  isDisposed(): boolean;
  /** The first load: what the source holds, and its texture — `undefined` for files of which none is drawn. */
  adopt(read: ArtRead, texture: Texture | undefined): void;
  /** The source failed as a whole: `problems` — what the read found before — go first, then one problem says why. */
  fail(reason: string, problems?: readonly StageArtProblem[]): void;
  /** A new atlas of the store item, read; throws where the art cannot take it, and keeps what it showed. */
  reread(read: ArtRead): void;
  /** A new atlas the art could not read: one problem of the source takes the place of the list. */
  reloadFailed(reason: string): void;
  /** A new texture of the store item. */
  takeTexture(texture: Texture): void;
}

/** Reads an atlas source with the options of an art: loose layers by their definitions, else by `only` and `layers`. */
export function readArtAtlas(
  subject: string,
  options: StageArtOptions,
  source: {atlas: TextureAtlas<unknown>; layers?: readonly ArtLayerDef[]},
): ArtRead { /* Körper von StageArt#read() :594–596 */ }

/** (TSDoc nach dem Absatz unter diesem Block) */
export class ArtSourceLoad {
  readonly #subject: string;
  readonly #options: StageArtOptions;
  readonly #host: ArtSourceHost;
  // die sieben Felder aus StageArt.ts:215–224 samt ihren Kommentaren:
  // #lease, #unfollow, #followedAtlas, #followedLoose, #followedTexture, #filesLoad, #filesAtlas

  constructor(subject: string, options: StageArtOptions, host: ArtSourceHost) {
    this.#subject = subject;
    this.#options = options;
    this.#host = host;
  }

  /** Runs the load of `source`; it never rejects — what goes wrong past its checks is a failure of the source. */
  start(source: StageArtSource | Promise<StageArtSource>): void {
    // loaded never rejects: what goes wrong past the checks of #load() is a problem of the source as well
    void this.#load(source).catch((error: unknown) => this.#host.fail(`the art could not read its source: ${messageOf(error)}`));
  }

  /** Ends the following of a store item, releases a lease still held, drops a load of files on its way and disposes the atlas it packed them into. A second call does nothing. */
  dispose(): void { /* StageArt.ts:532–539, dieselben acht Zeilen in derselben Reihenfolge */ }

  async #load(source: StageArtSource | Promise<StageArtSource>): Promise<void> { /* StageArt.ts:600–644 */ }
  #follow(store: TextureStore, id: string, atlas: TextureAtlas<unknown>, loose: readonly ArtLayerDef[] | undefined, texture: Texture): void { /* :658–663 */ }
  #reload(atlas: TextureAtlas<unknown>, texture: Texture): void { /* :669–689 */ }
  async #loadFiles({files, baseUrl}: FilesSource): Promise<void> { /* :763–782 */ }
}
```

TSDoc der Klasse (Wortlaut frei, Inhalt fest): die Ladung einer Quelle, die eine Art nicht sofort
hält — ein Promise einer Quelle, ein Store-Item, eine Liste von Layer-Dateien —, und das Folgen
eines Store-Items, sobald es geladen ist (stage-art-layers.md §5.5); sie reicht ihrer Art, was sie
liest, über einen `ArtSourceHost`, Layer, Posen und Mesh bleiben der Art; sie hält den Lease eines
Store-Items, bis das Abo das Item hält, das Abo, eine Dateiladung unterwegs und den `DynamicAtlas`,
in den diese gepackt hat, und gibt alles in `dispose()` frei.

Die Körper wandern zeilengleich, mit genau diesen Ersetzungen:

| in `StageArt.ts` | in `ArtSourceLoad` |
| --- | --- |
| `this.#disposed` (`:605`, `:608`, `:630`, `:633`, `:670`, `:769`) | `this.#host.isDisposed()` |
| `this.#fail(…)` (`:605`, `:616`, `:621`, `:630`) | `this.#host.fail(…)` |
| `this.#problems.push(...read.problems); this.#fail(outcome.refusal);` (`:778–779`) | `this.#host.fail(outcome.refusal, read.problems);` |
| `this.#adopt(…)` (`:639`, `:644`, `:782`) | `this.#host.adopt(…)` |
| `this.#read(x)` (`:639`, `:644`, `:673`) | `readArtAtlas(this.#subject, this.#options, x)` |
| `this.#reread(…)` (`:673`) | `this.#host.reread(…)` |
| `catch`-Block in `#reload()` (`:677–681`): `this.#problems = [{…}]; this.#warnProblems(…);` | `this.#host.reloadFailed(\`the art could not read its reloaded source, and keeps what it showed: ${messageOf(error)}\`);` — der Kommentar `:675–676` bleibt über dieser Zeile |
| `this.#core.setTexture('colorMap', texture); if (this.#anyShown()) this.#changed = true;` (`:687–688`) | `this.#host.takeTexture(texture);` |
| `this.#options`, `this.#subject` | die eigenen Felder der Ladung |

Der `store.on()`-Callback in `#follow()` ruft `this.#reload(nextAtlas, nextTexture)` der Ladung.

### 4. `StageArt.ts` umbauen

- Entfallen: `#read()` (`:589–597`), `#load()` (`:599–645`), `#follow()` samt Kommentar
  (`:647–664`), `#reload()` samt Kommentar (`:666–690`), `#loadFiles()` samt Kommentar
  (`:758–783`), die Felder `#lease` … `#filesAtlas` samt Kommentaren (`:215–224`), `messageOf`
  (`:145`), `bit` (`:85`), dazu die dann unbenutzten Importe (u. a. `DynamicAtlas`,
  `TextureAtlas`, `TextureStore`, `TextureStoreLease`, `FilesSource`, `isFilesSource`,
  `isPromiseSource`, `isStoreSource`, `SHAPES`, `readAtlasSource`, `layerFileName`,
  `readLayerFiles`, `readLooseLayers`, `LayerFilesLoad`; Biome meldet den Rest).
- Neu, bei den anderen privaten Feldern, wo `#lease` stand:

  ```ts
  // the load of a source the art does not hold at once — a promise, a store item, files — and the
  // following of a store item; undefined for an atlas handed in
  readonly #sourceLoad: ArtSourceLoad | undefined;
  ```

- Konstruktor `:310`: `this.#read(source)` wird `readArtAtlas(subject, this.#options, source)`.
- Konstruktor `:331–335`, der `else`-Zweig, wird:

  ```ts
  } else {
    this.#createLayers(names);
    this.#sourceLoad = new ArtSourceLoad(subject, this.#options, {
      isDisposed: () => this.#disposed,
      adopt: (read, texture) => this.#adopt(read, texture),
      fail: (reason, problems) => {
        if (problems !== undefined) this.#problems.push(...problems);
        this.#fail(reason);
      },
      reread: (read) => this.#reread(read),
      reloadFailed: (reason) => {
        this.#problems = [{layer: undefined, reason}];
        this.#warnProblems('its source reloaded with');
      },
      takeTexture: (texture) => {
        this.#core.setTexture('colorMap', texture);
        if (this.#anyShown()) this.#changed = true;
      },
    });
    this.#sourceLoad.start(source);
  }
  ```

  Ein Kommentar über dem Host sagt in einem Satz, dass die Ladung die Art nur über diese Funktionen
  erreicht (wie `TextureStore.ts:368–369`).
- `dispose()` `:532–539`: die acht Zeilen werden `this.#sourceLoad?.dispose();` an derselben
  Stelle (nach `#geometry`, vor `#bySprite.clear()`). Der Kommentar über `dispose()` bleibt — die
  Art gibt weiter alles frei, was er nennt, nur über ihre Ladung.
- `#adopt()` (`:794–797`) und `#reread()` (`:695`) nehmen `read: ArtRead` statt des Typ-Literals;
  `StageArt['canvas']` in Signaturen entfällt damit. Ihre Körper bleiben unverändert, ebenso
  `#lackingSpec()`, `#anyShown()`, `#fail()`, `#finish()`, `#warnProblems()`, `#settleLayer()`,
  `#createLayers()` und alles unter »poses« und »the stack«.
- Die Abschnittsmarke `// --- loading ---…` (`:587`) bleibt über `#reread()`/`#adopt()` stehen,
  wenn sie dort noch passt; sonst durch eine treffende ersetzen (z. B. »what a load writes«).

### 5. Doku

- `docs/architecture.md` §2 `stage-art/`, hinter dem Satz über `artSources.ts`
  (»… with the box, pivot, depth, frames and tags of each.«) einfügen, auf die Zeilenbreite des
  Absatzes umbrochen:

  > `loadArtSource.ts` loads a source the art does not hold at once: it awaits a promise, takes the
  > first value of a store item through a lease and then follows the item for its reloads, and has
  > `loadLayerFiles.ts` fetch, decode, trim and pack a list of files; what it reads it hands to
  > `StageArt`, which writes it into the layers.

- `docs/proposals/stage-art-layers.md`:
  - Statusliste `:84–85`: »`ArtLayer.ts`, `artPose.ts`, `artOptions.ts`, `loadLayerFiles.ts` and
    the fixtures« wird »`ArtLayer.ts`, `artPose.ts`, `artOptions.ts`, `loadArtSource.ts`,
    `loadLayerFiles.ts` and the fixtures«.
  - Modulliste in §6 (`:920–933`): Zeile `StageArt.ts` endet auf »… the stack, update(), what a
    load and a reload write into the layers« statt »… loading and following a store item«; neue
    Zeile vor `loadLayerFiles.ts`, in der Spaltenbreite der Liste:
    `loadArtSource.ts       loading a promise, a store item or files, and following a store item (§5.5)`.
- Kein CHANGELOG (keine öffentliche Fläche bewegt, Export-Probe leer), kein Guide, kein Katalog,
  keine Änderung an `AGENTS.md`.

### 6. Prüfen

- Einzellauf der Stage-Art-Specs nach `AGENTS.md`, dann das Verify-Kommando oben.
- Abnahme-Greps (Ausgabe in den Report):
  - `grep -n "const messageOf\|const bit = \|function assertPair\|function pairOf" packages/twopoint5d/src/stage-art/*.ts`
    → genau drei Treffer: `loadLayerFiles.ts` (`messageOf`), `artPose.ts` (`bit`),
    `artLayout.ts` (`pairOf`).
  - `grep -n "#lease\|#unfollow\|#followed\|#filesLoad\|#filesAtlas\|acquireAsync\|store.on(\|LayerFilesLoad\|readAtlasSource\|readLayerFiles\|readLooseLayers\|messageOf" packages/twopoint5d/src/stage-art/StageArt.ts`
    → leer.
  - `grep -n "loadArtSource" packages/twopoint5d/src/stage-art/public-api.ts` → leer.
  - `wc -l packages/twopoint5d/src/stage-art/StageArt.ts packages/twopoint5d/src/stage-art/loadArtSource.ts`.

## Was nicht passiert

- Kein Snapshot der Optionen (Nebenbefund `StageArt.ts:285` bleibt, wie er ist).
- Keine Änderung an `#adopt()`, `#reread()`, `#settleLayer()`, `#write()`, an den Flags oder den
  Pose-Puffern; `hot-path-allocations.stage-art.spec.ts` bleibt unverändert grün.
- Keine Änderung an `ArtLayerInternals` und am `static {}`-Block.
- Kein Umzug von `messageOf` nach `utils/`, keine Änderung an `sprites/runCheckKind.ts`.
- Bestehende Specs bleiben in ihren Erwartungen unverändert (Regel (1) des Schnitts); geändert wird
  `StageArt.spec.ts` nur um die drei Specs aus Schritt 0. Ein bestehender Spec, der rot wird,
  ist ein Fehler des Umbaus, nicht des Specs.

## Schnittstellen aus erledigten Paketen, die hier gelten

- Paket 6: `StageArt.spec.ts` mockt `./artSources.js` (`readAtlasSource`, `readLayerFiles`,
  `prepareLayerFrame` als durchrufende `vi.fn`) — siehe »Wo `readArtAtlas()` steht«;
  `loadLayerFiles.ts` exportiert `FILES_DECODED_AT_ONCE = 4`; `artOptions.ts` exportiert
  `StoreSource`, `AtlasSource`, `FilesSource` und die Guards `isPromiseSource`, `isStoreSource`,
  `isAtlasSource`, `isFilesSource`; die Reload-Meldung `the art could not read its reloaded
  source, and keeps what it showed: …`.
- Paket 1c: `src/stage-art/**` hat eigene Coverage-Schwellen (93/90/96/94,
  `packages/twopoint5d/vite.config.ts:83`); das neue Modul fällt unter dieselbe Glob.
- Paket 13: jedes Modul aus `tsconfig.build.json` mit einer Anweisung auf oberster Ebene außerhalb
  einer Deklaration steht in `sideEffects` (`packages/twopoint5d/package.json:35–40`) — das neue
  Modul hat keine.
- Paket 10: `stage-art/public-api.ts` benennt seine Exporte einzeln; nichts Neues dort.
- Paket 1/1e: Specs mit `vi.spyOn`/`vi.fn`, kein sinon; `restoreMocks: true`.

## Triage (Zug 0)

- **Folge aus Paket 13** (`packages/twopoint5d/src/texture/textureResourceBase.ts:1–3`,
  Kopfkommentar »Only the modules of the shapes import this one«): am Code bestätigt —
  `TextureResource.ts:13`, `:26` importieren die Basis, `grep -rln "from './textureResourceBase.js'"
  packages/twopoint5d/src` nennt die drei Shape-Module und `TextureResource.ts`; der Kommentar steht
  so seit `6ea56227` (Paket 10d), das die Datei angelegt hat. Dieselbe Aussage, mehrdeutig, in
  `TextureResource.ts:3–4` (»only the modules of the shapes import the base directly« — gesagt von
  dem Modul, das es selbst tut). `packages/twopoint5d/docs/architecture.md:153–158` stimmt.
  Einordnung: **Symptom von 10d** (wäre nie entstanden, hätte 10d seinen Schnitt richtig
  beschrieben); 10d ist committet → **Nachtragspaket 14**, `Folge von: Paket 10d` (zweite
  Generation, wie 13), mit beiden Fundstellen. Nicht in 10f: anderes Modul, andere Ursache.
- **»Offene Befunde«, gleiche Ursache wie 10f:** keiner. Geprüft gegen alle 28 Einträge; in
  `stage-art/` liegen nur zwei:
  - `StageArt.ts:285` (Optionen per Referenz, Paket 6) — andere Ursache, siehe »Weg und
    Begründung«; bleibt `→ Scope` in der Queue.
  - `artSources.ts:668`, `:926`, `StageArt.ts:881` (Länge der Frame-Listen, Paket 6) — Ursache ist
    eine fehlende Summengrenze, nicht Klassengröße oder Doppelung; bleibt `→ Scope`.
- **Neue Nebenbefunde aus Zug 0:** keine.
- **Restplan:** 10g (`stage/StageRenderer.ts`, `controls/PanControl2D.ts`) und 10h (`map2d/`)
  berühren `stage-art/` nicht; 14 berührt nur `texture/`. Reihenfolge 10f, 14, 10g, 10h; keine
  Abhängigkeit verschiebt sich.

## Nach dem Commit (für Zug 5)

- Schnittstellen für den Plan: neu, intern (nicht in `public-api.ts`)
  `src/stage-art/loadArtSource.ts` — Klasse `ArtSourceLoad(subject, options, host)` mit
  `start(source)` und `dispose()`, Interface `ArtSourceHost` (`isDisposed`, `adopt`, `fail`,
  `reread`, `reloadFailed`, `takeTexture`), Funktion `readArtAtlas(subject, options, source)` ·
  `artSources.ts` exportiert `ArtRead`, `readAtlasSource()`/`readLayerFiles()` antworten
  `ArtRead`, `assertPair()` entfällt · `artLayout.ts` exportiert `pairOf()` · `artPose.ts`
  exportiert `bit()` · `loadLayerFiles.ts` exportiert `messageOf()` · `StageArt` ohne `#read`,
  `#load`, `#follow`, `#reload`, `#loadFiles` und die Felder `#lease`, `#unfollow`,
  `#followedAtlas`, `#followedLoose`, `#followedTexture`, `#filesLoad`, `#filesAtlas`; neu
  `#sourceLoad`.
- In »Offene Befunde« die Fundstellen der zwei `stage-art/`-Einträge auf den neuen Stand
  umschreiben: beim Eintrag zu `StageArt.ts:285` lesen `only`, `layers` und `renderer` jetzt in
  `loadArtSource.ts` (`readArtAtlas()`, `#load()`, `#loadFiles()`), `pxPerUnit`, `origin`,
  `focus` weiter in `StageArt.ts` (`#adopt()`, `#reread()`), die Referenz halten
  `StageArt#options` und `ArtSourceLoad#options`; beim Eintrag zu `artSources.ts:668` die Zeile in
  `StageArt.ts` nachziehen. Urteil beider bleibt `→ Scope`.

## Findings im Volltext

**READ-003 · low · packages/twopoint5d/src/texture/TextureResource.ts:403** (weitere Fundstellen:
`TextureStore.ts:340`, `stage/CameraRig.ts:243`, `stage-art/StageArt.ts:165`,
`stage/StageRenderer.ts:352`, `controls/PanControl2D.ts:375`, `map2d/CameraBasedVisibility.ts:595`
— dieses Paket nimmt nur `StageArt.ts`) — Große Klassen in Verantwortlichkeiten zerlegen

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
`#emptyResult()`/`#writeResult()` aus `CameraBasedVisibility`. Verhaltenszusagen, die heute nur im
Kommentar stehen, vorher als Specs festhalten.

**CONS-008 · low · packages/twopoint5d/src/stage/DirectorShapeCache.ts:204** (weitere
Fundstellen: `stage/transitionEffects.ts:155`, `stage/maskNodes.ts:53`, `stage/StageDirector.ts:584`,
`stage-art/StageArt.ts:141`, `stage-art/loadLayerFiles.ts:47`, `stage-art/artLayout.ts:29`,
`stage/cameraTrack.ts:241`, `stage/cameraTarget.ts:197`, `map2d/RectangularVisibilityArea.ts:78` —
dieses Paket nimmt die drei unter `stage-art/`) — Doppelte Helfer und wiederholte Gerüste
zusammenführen

Fünf Stellen führen denselben Code doppelt, und eine Korrektur muss an jeder Kopie einzeln
nachgezogen werden:

- `over()` steht wortgleich in `DirectorShapeCache.ts` und `transitionEffects.ts`, `sourceOf()` mit
  leicht abweichender `null`-Semantik in `maskNodes.ts` und `transitionEffects.ts`.
- `#show()`, `#hide()`, `replace()` und `push()` des `StageDirector` wiederholen dasselbe
  Rückbau-Gerüst (Uses nehmen, Runs beenden, im `catch` zurückgeben, `throwCollected`) voll
  ausgeschrieben; eine vergessene Stelle fällt in keinem Typcheck auf.
- In `stage-art/` gibt es `messageOf` und `bit` je zweimal, die Paar-Prüfung als `pairOf` und
  `assertPair`.
- Die kritisch gedämpfte Feder steht für Track (1D, `cameraTrack.ts`) und Lock-on (2D,
  `cameraTarget.ts`) je einzeln da, mit derselben Settle-Schwelle; ein sehr kleines `smooth` macht
  `omega = 1 / smooth` an beiden Stellen zu `Infinity`.
- `CameraBasedVisibility` und `RectangularVisibilityArea` tragen dasselbe Ergebnis-Gerüst für
  `IMap2DVisibleTiles` getrennt; ein neues Feld des Vertrags muss an vier Stellen identisch
  geschrieben werden.

Empfehlung: `over()` einmal als `@internal` exportieren und `sourceOf()` mit einem Parameter für das
Verhalten bei `null` anbieten; im Director einen privaten Helfer, der die Effekt-Masken nimmt, den
variablen Teil als Callback ausführt und Rückbau samt Disposed-Zweig einheitlich erledigt; die
Stage-Art-Helfer je einmal führen; für die Feder einen Schritt-Helfer über Typed-Array-Slots (der
Hot-Path-Regel gegen Boxing folgend) und `smooth` nach unten klemmen; für die Visibilitoren ein
kleines internes Ergebnisobjekt mit `serveFromCache()` und `emptyResult()`.
