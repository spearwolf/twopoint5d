# Paket 5 — Texturen: Bildwechsel, Store, Aseprite, Animationen und Atlas-Grenzen

Gehört zu `./remediation-plan.md`. Dort stehen Marke, Hash und der Stand des
Laufs, hier die Einzelheiten dieses Pakets. Bei Widerspruch gilt der Plan.

- Findings: BUG-003 (medium), BUG-005 (low), CONS-001 (low), API-001 (low), BUG-006 (low), API-002 (low), BUG-007 (low) · dazu Nebenbefund gleicher Ursache wie CONS-001, in Zug 0 aufgenommen: `packages/twopoint5d/src/texture/TextureResource.ts:227` (`wrongAnimationDataError` baut ein `Error`) und `:1324` (`tileIds`, die kein Array sind: `Error`) — Argumentprüfungen von Animations-Einträgen mit nacktem `Error` statt `TypeError` (low, vorbestehend: Datei seit `5ae68bb9` unverändert)
- Ziel: Ressourcen veröffentlichen nach einem fehlgeschlagenen Bildwechsel nichts Altes, der statische Store-Lader nimmt Platzhalter, Argumentfehler tragen die richtige Fehlerklasse, geparste Frames teilen keine Objekte mit dem Input, und Größenlimits fallen an der Ursache auf.
- Modell: stärkste Stufe
- Effort: medium
- Dateien (alle unter `packages/twopoint5d/`):
  - `src/texture/TextureResource.ts`, `src/texture/TextureResource.spec.ts`
  - `src/texture/TextureStore.ts`, `src/texture/TextureStore.spec.ts`
  - `src/texture/FrameBasedAnimations.ts`, `src/texture/FrameBasedAnimations.spec.ts`
  - `src/texture/FrameTable.ts`
  - `src/texture/AsepriteJson.ts`, `src/texture/AsepriteJson.spec.ts`
  - `src/texture/DynamicAtlas.ts`
  - `src/texture/public-api.ts`
  - `catalog/plumbing.yaml`, `catalog/textures/texture-store.md`
  - `skills/using-twopoint5d/references/pitfalls.md`
  - `docs/textures.md`, `docs/sprites.md`, `docs/proposals/animation-playback-and-aseprite.md`
  - `CHANGELOG.md`
- Vorgehen: siehe Abschnitt »Vorgehen« unten — acht Schritte, je Finding einer, mit exakten Stellen, Texten und Tests
- Verify: `pnpm run ci`
- Commit: `fix(texture)!: take back the values of an image that fails to load, let the static store loader take a placeholder, refuse the arguments of frame-based animations and of Aseprite frame tags with TypeError and RangeError, copy the frame rectangles of an Aseprite sheet, stop exporting FrameBasedAnimDef, and name the size limits of a dynamic atlas and of a bake`
- Verlauf:
  - 2026-12-10 Zug 0 (A): Detailplan steht · alle sieben Findings unverändert an den Fundstellen des Audits (Quellen unter `src/texture/` seit `5ae68bb9` unberührt; nur `DynamicAtlas.spec.ts` und `TextureResource.spec.ts` durch Paket 1 auf `vi` umgestellt) · BUG-003 weicht in der Bedingung ab (`#imageUrlOfCoords` statt `#ownTextureUrl`) · BUG-005 eng: nur der Platzhalter-Hinweis · API-002 und BUG-007 als Doku, ohne Prüfung im Code und ohne Lookbook-Änderung · Nebenbefund `TextureResource.ts:227`/`:1324` ins Paket genommen (gleiche Ursache wie CONS-001) · keine offenen Folgen im Plan, kein Eintrag aus »Offene Befunde« mit derselben Ursache · Restplan unverändert
  - 2026-12-10 Zug 1 (B): Implementierer beauftragt, opus, Effort medium, Report nach `paket-5.impl-0.json`
  - 2026-12-10 Zug 2 (B): Report FERTIG · 18 Dateien unter `packages/twopoint5d/` geändert (7 Quellen, 4 Specs, 7 Doku/Katalog/CHANGELOG), keine neue · Arbeitsbaum schmutzig · rote Läufe je Finding im Report · Verify `pnpm run ci` exit=0 (`paket-5.verify.log`) · Nebenbefund des Implementierers: `AsepriteJson.ts:154`, `:415`, `:420`, `:425`, `:433`, `:446` werfen nacktes `Error` für Argumentprüfungen
  - 2026-12-10 Zug 3 (B): Reviewer beauftragt, opus, Effort medium, Diff `paket-5.diff`
  - 2026-12-10 Zug 3 (B): Review `paket-5.review-0.json` — alle sieben Findings und der Nebenbefund behoben · wichtig: `CHANGELOG.md:28` nennt `AsepriteJson` als Vorbild der Fehlerklassen, das selbst noch `Error` wirft · klein: Umbruch `TextureStore.ts:356`, `docs/textures.md:342`; Doppelung `FrameBasedAnimations.ts:93–94`; kein Store-Test für `on()`/`getAsync()` nach fehlgeschlagenem Bildwechsel
  - 2026-12-10 Zug 4 Runde 1 (B): offen der wichtige Befund (Entscheidung: `AsepriteJson`-Würfe nach derselben Einteilungsregel umstellen, gleiche Ursache) plus drei kleine; derselbe Implementierer per `--resume`, opus, medium
  - 2026-12-10 Zug 4 Runde 1 zurück: FERTIG · `AsepriteJson.ts` `:154`, `:415`, `:420`, `:446`, `:476` → `RangeError`, `:425`, `:433` → `TypeError` (7 Regressionstests rot vor der Umstellung), Umbrüche und Doppelung behoben · Verify exit=0 (`paket-5.verify-1.log`) · Reviewer gezielt beauftragt, Diff `paket-5.r1.diff`
  - 2026-12-10 Zug 4 Runde 1 Review `paket-5.review-1.json`: alle vier offenen Befunde erledigt · neu nur klein: Commit-Message nannte `AsepriteJson` nicht → um »and of Aseprite frame tags« ergänzt
  - 2026-12-10 Zug 5 (B): Commit 29a9a1b7, 18 Dateien, Verify `pnpm run ci` exit=0 (`paket-5.verify-1.log`), Trailer `Remediation-Run: 2026-12-10`

## Urteil des Reviewers

- BUG-003 behoben — `TextureResource.ts:1110` (`#failImage`), Aufrufer `:968`, `:1002`, `:1055`, TSDoc `:377–380`, Atlas-Effect `:1727`, `docs/textures.md:564–569`, Tests `TextureResource.spec.ts:3223ff`
- BUG-005 behoben — `TextureStore.ts:135` (`PlaceholderNote`), `:924`, `:376`; Guide, Katalog `texture-store.md:67`, `pitfalls.md:46–48`; Tests `TextureStore.spec.ts:2311ff`
- CONS-001 behoben — `FrameBasedAnimations.ts` nach der Tabelle, TSDoc nachgezogen, Tests `FrameBasedAnimations.spec.ts:1596`; in Runde 1 `AsepriteJson.ts:154`, `:415`, `:420`, `:433`, `:476` `RangeError`, `:425`, `:446` `TypeError`, Tests in `AsepriteJson.spec.ts` (»the class of a refusal«), `CHANGELOG.md:28` stimmt
- API-001 behoben — Export aus `public-api.ts` entfernt, `FrameBasedAnimations.ts:29` intern, `catalog/plumbing.yaml` bereinigt, Removed-Eintrag samt Migration Guide
- BUG-006 behoben — `AsepriteJson.ts:517–519`, TSDoc von `parse()`, Tests `AsepriteJson.spec.ts:877ff`
- API-002 behoben (Doku) — `DynamicAtlas.ts:35–50`, `docs/sprites.md:581`
- BUG-007 behoben (Doku) — `FrameBasedAnimations.ts` (`MaxTextureSize`, `bakeDataTexture()`, `BakeTextureOptions.renderer`), `FrameTable.ts`, `docs/sprites.md:315` samt `ts check`-Block
- Nebenbefund `wrongAnimationDataError`/`tileIds` behoben — `TextureResource.ts:228`, `:1340`, zwei Tests

## Kleine Befunde

- `docs/textures.md:564–569`: der Satz, nach einem fehlgeschlagenen Bildwechsel warte jedes `on()` der Id und `getAsync()` lehne ab, ist nur auf Ressourcen-Ebene getestet, nicht über `TextureStore#on()`/`getAsync()` (laut Code korrekt: `#fail` hält alle Subtypen zurück)

## Abgleich (Zug 0, 2026-12-10)

Basis des Audits ist `5ae68bb9`; `git diff --quiet 5ae68bb9 HEAD -- TextureResource.ts FrameBasedAnimations.ts TextureStore.ts AsepriteJson.ts DynamicAtlas.ts FrameTable.ts public-api.ts` ist leer. Alle Zeilennummern unten gelten für HEAD `7d263bbb`.

- **BUG-003 — unverändert.** `TextureResource.ts:958–963`: der Reject-Zweig des Image-Effects ruft nur `this.#fail('image', {source: 'image', url, error})`. `:995–997` (`#publishImageWithTexture`, Build-Fehler) und `:1048–1050` (`#publishImageWithoutTexture`, `TextureCoords` wirft) ebenso nur `#fail`. `#takeBackImage()` steht bei `:1083–1097`. Der Atlas-Effect hält bei `:1706–1712` das alte Atlas, solange `#imageUrlOfCoords` nicht zur Json passt; der Tile-Set-Effect baut bei `:1275–1277` aus `imageCoords` ohne Blick auf die Url. TSDoc-Liste »What is taken back, and when« `:369–392` nennt den Fall nicht.
- **BUG-005 — unverändert.** Statischer `loadAsync()` `TextureStore.ts:358–389`, Listener `:368–375` zählt jedes `error`-Event. Platzhalter-Hinweis entsteht in `#checkItem()` bei `:911–920`, geht über `#reportItemProblems()` `:939–958` hinaus. Guide: `docs/textures.md:335` (Tabelle), `:340–343`, `:567–577` (Platzhalter), `:612–615` (»The static … rejects on them as well«). Katalog `catalog/textures/texture-store.md:66–67`, Skill `skills/using-twopoint5d/references/pitfalls.md:46–48`.
- **CONS-001 — unverändert.** `FrameBasedAnimations.ts:199`, `:208`, `:383`, `:475` und alle übrigen Würfe von `add()` sind nackte `Error` (Liste in Schritt 3). `AsepriteJson.ts:205` wirft `TypeError` wie gemeldet; `FrameTable.ts:126` wirft für dieselbe Grenzüberschreitung beim Bake `RangeError`, `FrameBasedAnimations.ts:306` `Error`.
- **API-001 — unverändert.** `public-api.ts:46` exportiert `type FrameBasedAnimDef`; Definition `FrameBasedAnimations.ts:28–45`; einzige interne Verwendung `:289` (`AnimEntry`). Außerhalb: `catalog/plumbing.yaml:9–10`, `docs/proposals/animation-playback-and-aseprite.md:150`, `CHANGELOG.md:786` (freigegebener Abschnitt, bleibt).
- **BUG-006 — unverändert.** `AsepriteJson.ts:504–518` (`framesWithSlices`), flache Kopie bei `:511–515`. TSDoc von `parse()` `:528–533` (»shares no slice with the atlas«).
- **API-002 — unverändert.** `DynamicAtlas.ts:287–293` prüft nur `assertWholeNumber(…, 1)`; Optionen-TSDoc `:35–43`.
- **BUG-007 — unverändert.** `FrameBasedAnimations.ts:824–827` und `FrameTable.ts:114–115`, Fallback `FrameBasedAnimations.MaxTextureSize` (`:568`). Kein Material der Library bakt selbst: alle Aufrufer von `bakeDataTexture()` sind Anwendungscode (Lookbook, Guides, Browser-Tests). Die Guides nennen `bakeDataTexture({renderer})` nirgends (`grep "{renderer}" docs/sprites.md docs/textures.md` leer).

## Entscheidungen in Zug 0

- **BUG-003 — Bedingung `url !== this.#imageUrlOfCoords.value` statt `url !== this.#ownTextureUrl`.** `#imageUrlOfCoords` ist die Url, aus der `imageCoords` *und* `texture` gebaut sind (`:481–487`); `#ownTextureUrl` ist ohne Factory `undefined`, während Koordinaten veröffentlicht stehen. Mit der Empfehlung des Audits nähme ein Build-Fehler derselben Url (Factory kommt an, `create()` wirft) gültige Koordinaten zurück. Beide Bedingungen sind sich in jedem anderen Fall einig. Entscheidung des Nutzers (»Werte zurücknehmen«) gilt dem *Bildwechsel*; ein Fehlschlag desselben Bildes lässt die Werte stehen.
- **BUG-005 — nur der Platzhalter-Hinweis zählt nicht.** Frage und Entscheidung nennen den Platzhalter (Tile-Set ohne `imageUrl`); die Hinweise zu ausgelassenen Feldern und unbekannten Texturklassen sind Tippfehler im Katalog, für die der strenge Weg da ist (Guide-Kommentar `docs/textures.md:350`: »a typo in the catalog fails here«), und die Specs `TextureStore.spec.ts:3144`, `:3155` halten genau das fest. Markiert wird über eine nicht exportierte Unterklasse `PlaceholderNote extends Error` statt eines Feldes im öffentlichen Payload: die Instanz-Events bleiben, wie sie sind (Wirkung der gewählten Option), und die öffentliche Oberfläche wächst nicht.
- **CONS-001 — Einteilungsregel.** `TypeError`: der Wert hat die falsche Art (kein Objekt, keine Zahl wo ein Objekt erwartet wird, kein String, kein Array, kein `TextureCoords`, ein Wort außerhalb einer Auswahl wie `playback` — Vorbild `DynamicAtlas.ts:100` für `filter`), oder die Form eines Timing-Objekts stimmt nicht (keins oder mehrere von `duration`/`frameRate`/`durations`). `RangeError`: eine Zahl oder Anzahl außerhalb ihres Bereichs — wie die Helfer in `src/utils/assert*.ts`, die auch für eine Nicht-Zahl `RangeError` werfen. `Error` bleibt für Zustandskonflikte: Name vergeben, Frame-Name fehlt im Atlas, Auswahl ergibt keine Frames, unbekannte Animation in `animId()`/`animation()` (Vorbild `DynamicAtlas` TSDoc `:484` und `TexturePackerJson.ts:71`). Der Bake-Überlauf `:306` wird `RangeError` wie `FrameTable.ts:126` — dieselbe Datei, dieselbe Ursache.
- **API-001 — entfernen** (»Entscheidungen« im Plan: Breaking Changes erlaubt, Ziel 0.27.0). `checkNameableTypes` bleibt grün: kein öffentlicher Typ referenziert `FrameBasedAnimDef`.
- **BUG-006 — Kopien, nicht eingefroren.** Die Typen `TexturePackerFrameData.frame`/`spriteSourceSize`/`sourceSize` sind veränderbar; Einfrieren wäre eine zweite Verhaltensänderung. Kopiert wird nur, was ein Objekt ist, damit ein `frame`, das kein Objekt ist, weiter von `TexturePackerJson.parse()` mit seinem `TypeError` abgelehnt wird.
- **API-002 — nur TSDoc und Guide, keine Obergrenze im Code.** Das Limit hängt am Gerät, das die Textur zeichnet, und `DynamicAtlas` kennt keinen Renderer; eine feste Grenze lehnte entweder 16384er-Atlanten ab, die Desktop-GPUs nehmen, oder ließe durch, was ein WebGL2-Gerät ablehnt. Die Empfehlung nennt die Prüfung ausdrücklich optional.
- **BUG-007 — TSDoc und Guide, keine Änderung im Lookbook.** Die Library hat keinen Material-Pfad, der bakt; die Probierstube bakt vor `display.start()` (`apps/lookbook/src/try/code-samples/aseprite-sprite.ts:33`), wo ein Renderer noch kein Gerät hat (`readMaxTextureSize.ts:7–11`) und `{renderer}` nichts änderte; ihre Bakes sind wenige Texel groß. Der Hinweis gehört dorthin, wo Anwender ihn lesen: TSDoc und Guide samt geprüftem Beispiel.
- **Nebenbefund `TextureResource.ts:227`/`:1324`** — gleiche Ursache wie CONS-001 (Argumentprüfung von Animationsdaten mit nacktem `Error`), daher in dieses Paket; nach dem Fix trüge der Fehler eines Katalog-Eintrags sonst je nach Stelle `TypeError` (aus `add()`) oder `Error` (aus der Vorprüfung).

## Vorgehen

Pfade relativ zu `packages/twopoint5d/`. Code, Kommentare, Doku und Testtitel auf Englisch. Bei jedem Korrektheitsfix zuerst die Regressionstests schreiben und rot laufen sehen (`pnpm nx test twopoint5d -- src/texture/<Datei>.spec.ts`), die rote Ausgabe gehört in den Report. Die CHANGELOG-Einträge entstehen nach dem Skill `updating-changelog` unter `## [Unreleased]`; Abschnittsfolge Added, Changed, Deprecated, Removed, Fixed, dann Migration Guide. Nichts in `apps/lookbook/` ändern.

### 1. BUG-003 — fehlgeschlagener Bildwechsel nimmt die Werte des alten Bildes zurück

1. `src/texture/TextureResource.ts`: direkt hinter `#takeBackImage()` (endet `:1097`) eine neue Methode:

   ```ts
   // A failed image step takes back what was built from another image than the one it failed for —
   // the coordinates, the texture, released, and with the coordinates the tile set, its atlas and the
   // animations —, so nothing on the resource describes a file `imageUrl` no longer names. A failure of
   // the image they were built from, in a run for other texture classes or another factory, leaves them
   // standing. Taken back before the event goes out: an error listener reads the resource as it stays
   #failImage(url: string, failure: TextureResourceLoadFailure): void {
     if (url !== this.#imageUrlOfCoords.value) this.#takeBackImage();
     this.#fail('image', failure);
   }
   ```

2. Die drei Aufrufe `this.#fail('image', …)` bei `:962`, `:996` und `:1049` werden `this.#failImage(url, …)` mit unverändertem Payload. Kein anderer `#fail`-Aufruf ändert sich.
3. Kommentar `:949–951` (»No closing .catch(): neither handler throws …«) um einen Satz ergänzen: the take-back of a failed image calls no subscriber — the bridges clear the retained events of the values it takes back — and its release of the texture catches a dispose listener that throws.
4. Kommentar im Atlas-Effect `:1706–1711` um einen Satz ergänzen: an image that fails to load takes the coordinates back, and this effect the atlas with them.
5. Klassen-TSDoc »What is taken back, and when« (`:369–392`): neuer Punkt direkt hinter `:376` (»An image that is still loading when the url is cleared builds nothing.«):

   ```
    * - An image that fails to load, or whose `imageCoords` or `texture` cannot be built, takes back
    *   what the image before it built — the `imageCoords`, the `texture`, released, and everything
    *   built from them — and goes out as an `error` event. A failure of the image those values were
    *   built from, in a run for other texture classes or another factory, leaves them standing.
   ```

6. `docs/textures.md`, Abschnitt »Reloading and swapping«: hinter dem ersten Absatz (`:558–561`, endet »… changes nothing.«) ein neuer Absatz:

   > A new image that does not load, or whose texture cannot be built, takes back what the image before it built — the coordinates, the texture, released as when `imageUrl` is cleared, the tile set, the atlas and the animations —: no subscriber goes on with a picture `imageUrl` no longer names, every `on()` of the id waits for the next image that loads, and a `getAsync()` rejects with the failure, as [Errors](#errors) sets out. A failure of the same image again, in a run for other texture classes or another renderer, leaves its values standing.

7. `CHANGELOG.md`, `### Fixed`, neuer Eintrag:

   > - a `TextureResource` whose image fails to load — a new `imageUrl`, or the image a new atlas json names — or whose texture cannot be built takes back what the image before it built: `imageCoords`, `texture`, released, and the `tileSet`, `atlas` and `frameBasedAnimations` built from them, so later `tileSetOptions` build no tile set out of the coordinates of the image before; a failure of the image those values were built from leaves them standing (see "Reloading and swapping" in `docs/textures.md`)

8. Regressionstests in `src/texture/TextureResource.spec.ts`: neuer `describe('an image that fails to load', …)` direkt hinter `describe('an imageUrl that is cleared', …)` (endet vor `:3191`). Loader-Mock nach dem Muster von `loadByUrl` (`:2988–2991`), der für eine Url, die mit `broken` beginnt, rejectet:
   `vi.spyOn(ImageLoader.prototype, 'loadAsync').mockImplementation(async (url: string) => { if (url.startsWith('broken')) throw new Error(\`no such file: ${url}\`); return {width: 16, height: 16, tag: url} as unknown as HTMLImageElement; })`; Factory aus `makeTextureFactory()` (`:93`), Fehler über `on(resource, 'error', …)`, Abwarten mit `flushMicrotasks()`. Fälle (rot vor dem Fix: 1–7):
   1. `an image resource whose new image does not load takes back the coordinates and the texture of the one before, and releases that texture` — `fromImage('hero', 'hero.png')`, Factory, `activate()`; dann `imageUrl = 'broken.png'` → `imageCoords` und `texture` `undefined`, die erste Stub-Textur `disposed === true`, genau ein Error-Event `{source: 'image', url: 'broken.png'}`.
   2. `an error listener of the failure reads the resource without the values of the image before` — der Listener liest `resource.texture` und `resource.imageCoords` im Event: beide `undefined`.
   3. `a texture subscriber that arrives after the failure hears nothing` — `on(resource, 'texture', spy)` nach dem Fehlschlag: `spy` nie gerufen.
   4. `a tile set resource whose new image does not load takes back its tile set, its atlas and its animations, and new tileSetOptions build no tile set out of the image before` — `fromTileSet(…)` mit `frameBasedAnimationsData`; nach `imageUrl = 'broken.png'` sind `tileSet`, `atlas`, `frameBasedAnimations` `undefined`; danach andere `tileSetOptions` → `tileSet` bleibt `undefined`.
   5. `an atlas resource whose json names an image that does not load takes back its atlas and its texture` — `atlasJson` von außen, erst auf `sheet.png`, dann eine Json auf `broken.png` (Json-Fixtures des Specs wiederverwenden) → `atlas` und `texture` `undefined`, alte Textur freigegeben.
   6. `an image whose texture cannot be built takes back the values of the image before` — Factory, deren `create()` für `image.tag === 'bad.png'` wirft; `imageUrl = 'bad.png'` → Werte von `hero.png` zurück und freigegeben, Error-Event `{source: 'texture', id: 'hero'}`.
   7. `a resource without a texture factory whose new image does not load takes back the coordinates of the one before` — ohne Factory: `imageCoords` von `hero.png` stehen, nach `imageUrl = 'broken.png'` `undefined`.
   8. `a failure of the image the values were built from leaves them standing` — Factory, deren `create()` ab dem zweiten Aufruf wirft; `textureClasses` ändern (gleiche Url) → erste Textur weiter veröffentlicht und nicht freigegeben, `imageCoords` stehen, ein Error-Event. Hält die Bedingung fest; vor und nach dem Fix grün.

### 2. BUG-005 — der Platzhalter lässt den statischen `TextureStore.loadAsync()` nicht scheitern

1. `src/texture/TextureStore.ts`, auf Modulebene direkt hinter `reportError` (`:127–130`):

   ```ts
   // The note on a tile set item without an imageUrl: the placeholder the guide offers, built all the
   // same and filled in later through the resource. The static loadAsync() knows it by its class and
   // does not count it as a failure of the load. Not exported: the event it goes out with is unchanged
   class PlaceholderNote extends Error {}
   ```

2. `#checkItem()` `:914–920`: `notes.push(new PlaceholderNote(…))` mit unverändertem Meldungstext; die beiden anderen Hinweise (`:905–911`, `:926–930`) bleiben `Error`.
3. Statischer `loadAsync()`, Listener `:368–375`: erste Zeile im Callback `if (event.error instanceof PlaceholderNote) return;` mit dem Kommentar `// a placeholder is built as the guide offers it: no failure of the load`.
4. TSDoc des statischen `loadAsync()` (`:341–358`): hinter dem Satz, der mit »… which the instance method {@link TextureStore.loadAsync} leaves to the `error` event.« endet, einfügen: »A tile set item without an `imageUrl` is no failure: it is the placeholder an `imageUrl` written to its resource fills in later, and it is built.«
5. `docs/textures.md`:
   - Tabelle `:335`, Spalte »rejects on«: `every reported failure, an item that builds nothing and an unknown texture class among them — a tile set item without an \`imageUrl\`, a placeholder, is none`
   - `:340–343`: »… so every problem of the catalog rejects the promise, and the store built for the attempt is disposed.« wird zu »… so every problem of the catalog rejects the promise — a tile set item without an `imageUrl`, the placeholder of [Reloading and swapping](#reloading-and-swapping), is none —, and the store built for the attempt is disposed.«
   - Platzhalter: hinter dem Codeblock `:570–580` (endet mit der Zeile ```` ``` ```` vor »An `AtlasTextureResource` takes …«) ein neuer Absatz aus einem Satz: »The static `TextureStore.loadAsync()` loads such a catalog as well.«
   - `:615`: »The static `TextureStore.loadAsync()` rejects on them as well.« wird »The static `TextureStore.loadAsync()` rejects on them as well, a tile set item without an `imageUrl` aside: that one is a placeholder.«
6. `catalog/textures/texture-store.md:67`, Variante »A strict load«: `"The static \`TextureStore.loadAsync()\` rejects on every problem of the catalog — a typo fails at the load, not at the first \`getAsync()\`; a tile set item without an \`imageUrl\`, a placeholder, loads."`
7. `skills/using-twopoint5d/references/pitfalls.md:46–48`: »`TextureStore.loadAsync(url)`, the static form, rejects on every one« wird »`TextureStore.loadAsync(url)`, the static form, rejects on every one but a tile set item without an `imageUrl`, the placeholder it builds all the same« (Link dahinter unverändert).
8. `CHANGELOG.md`, `### Fixed`:

   > - the static `TextureStore.loadAsync()` loads a catalog with a tile set item without an `imageUrl`, the placeholder an `imageUrl` written to its resource fills in later; every other problem of the catalog rejects it, and the instance `loadAsync()` reports the placeholder as an `error` event (see "Loading a catalog" in `docs/textures.md`)

9. Tests in `src/texture/TextureStore.spec.ts`, `describe('static loadAsync()')` (`:2285`), nach dem Muster von `:2286–2310` (`vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify(…)))`):
   - `resolves with a catalog whose tile set item names no imageUrl, a placeholder, and builds its resource` — Katalog `{items: {level: {tileSet: {tileWidth: 32, tileHeight: 32}}}}` → resolves, `(await store.whenResource('level')).type === 'tileset'`; `store.dispose()`. Vor dem Fix rot.
   - `rejects a catalog with a field the type of an item does not read, a placeholder beside it` — `{items: {level: {tileSet: {tileWidth: 32, tileHeight: 32}}, hero: {imageUrl: 'hero.png', atlasAdapter: 'aseprite'}}}` → rejects, die Meldung nennt `"hero"`. Hält fest, dass nur der Platzhalter ausgenommen ist; vor und nach dem Fix grün.

### 3. CONS-001 — `TypeError` und `RangeError` in `FrameBasedAnimations`, dazu der Nebenbefund in `TextureResource`

1. `src/texture/FrameBasedAnimations.ts` — Klasse je Wurf, Meldungstexte unverändert:

   | Zeile | Fall | neu |
   | --- | --- | --- |
   | `:162` | `frameRate` keine Zahl über 0 | `RangeError` |
   | `:199` | Timing weder Zahl noch Objekt | `TypeError` |
   | `:208` | `playback` keins der drei | `TypeError` |
   | `:222` | mehr als eins von `duration`/`frameRate`/`durations` | `TypeError` |
   | `:241` | weder `duration` noch `frameRate` | `TypeError` |
   | `:250` | `durations` kein Array | `TypeError` |
   | `:255` | Anzahl der `durations` ≠ Frames | `RangeError` |
   | `:260` | mehr als `MAX_FRAMES_WITH_DURATIONS` Frames mit Durations | `RangeError` |
   | `:266` | eine Duration keine endliche Zahl über 0 | `RangeError` |
   | `:306` | Bake breiter als das Limit (`getBufferSize`) | `RangeError` |
   | `:383` | Frame einer Liste kein `TextureCoords` | `TypeError` |
   | `:406` | Frame-Name kein String | `TypeError` |
   | `:431` | `frameNameQuery` weder String noch `RegExp` | `TypeError` |
   | `:475` | `tileId` keine ganze Zahl | `RangeError` |
   | `:480` | `tileId` jenseits ±`MAX_SAFE_INTEGER` | `RangeError` |
   | `:501` | `firstTileId` keine ganze Zahl | `RangeError` |
   | `:509` | `tileCount` außerhalb 1…`MaxTextureSize` | `RangeError` |
   | `:519` | Ids der Tile-Range jenseits ±`MAX_SAFE_INTEGER` | `RangeError` |
   | `:548` | drittes Argument keins der drei | `TypeError` |
   | `:679` | Duration negativ, `NaN`, unendlich | `RangeError` |

   Unverändert bleiben `:412` (Frame-Name fehlt im Atlas, `Error`), `:441` (`SyntaxError`), `:655` (Name vergeben, `Error`), `:668` (keine Frames, `Error`), `:725`, `:746` (unbekannte Animation, `Error`), `:820` (schon `RangeError`).
2. TSDoc nachziehen: `@throws` von `calculateDurationFromFrameRate` (`:154`) → `@throws {RangeError} …`; `@throws` von `resolveTiming` (`:181–184`) aufteilen in `@throws {TypeError}` (Timing weder Zahl noch Objekt, keins oder mehrere von `duration`/`frameRate`/`durations`, `durations` kein Array, `playback` keins der drei) und `@throws {RangeError}` (Durations, die nicht jedem Frame eine Dauer über 0 geben, ihre Anzahl, zu viele Frames mit Durations). TSDoc von `add()` (`:599–625`): neuer letzter Absatz vor dem Absatz über Namen (vor `:619`):

   ```
    * A refusal of the kind of a value is a `TypeError`: timing that is neither a number nor an object,
    * timing that gives none or more than one of `duration`, `frameRate` and `durations`, `durations`
    * that are no array, a playback that is none of the three, a frame of a list that is no
    * `TextureCoords`, a frame name that is no string, a `frameNameQuery` that is neither a string nor a
    * `RegExp`, and a third argument that is no `TextureAtlas`, `TileSet` or array. A refusal of a
    * number is a `RangeError`: a `frameRate`, a duration, the count of `durations` and the frames they
    * may hold, a tile id, a `firstTileId`, a `tileCount` and the ids of a tile range. A name another
    * animation carries, a frame name the atlas does not carry and a set of frames that comes out empty
    * are refused with an `Error`.
   ```

   TSDoc von `bakeDataTexture()` `:810–811`: »A bake that needs a wider texture is refused with an error that names …« → »… is refused with a `RangeError` that names …«.
3. Nebenbefund `src/texture/TextureResource.ts`: `wrongAnimationDataError` (`:227–231`) baut und typt `TypeError` statt `Error`; `:1324` `throw new TypeError(` statt `throw new Error(`. Meldungen unverändert.
4. `CHANGELOG.md`, `### Changed`:

   > - `FrameBasedAnimations#add()` refuses a value of the wrong kind with a `TypeError` and a number out of its range with a `RangeError`, and `bakeDataTexture()` a bake wider than its limit with a `RangeError`, as `FrameTable`, `TileSet`, `AsepriteJson` and `DynamicAtlas` do; a name another animation carries, a frame name the atlas does not carry and frames that come out empty are refused with an `Error`. The `error` a `TextureResource` reports for an animation entry of the wrong shape, or with `tileIds` that are no array, is a `TypeError`. Both are subclasses of `Error`: a `catch` and an `instanceof Error` take them as they are

5. Regressionstests:
   - `src/texture/FrameBasedAnimations.spec.ts`: neuer `describe('the class of a refusal', …)` mit drei `test.each`-Tabellen (Fall, Aufruf, erwartete Klasse) — `TypeError`: Timing `null`, `playback: 'bounce'`, `{duration: 1, frameRate: 2}`, `{}`, `{durations: 'x'}`, Liste mit `{}` statt `TextureCoords`, Frame-Name `5` in einer Namensliste, `frameNameQuery` `5`, drittes Argument `5`; `RangeError`: `frameRate: 0`, falsche Anzahl `durations`, eine Duration `0` in `durations`, Duration `-1`, `tileIds` `[1.5]`, `tileIds` `[2 ** 60]`, `firstTileId` `1.5`, `tileCount` `0`, eine Range jenseits ±`MAX_SAFE_INTEGER`, `MaxFramesWithDurations + 1` Frames mit Durations, ein Bake mit `maxTextureSize: 4`, der mehr Texel braucht; `Error` und weder `TypeError` noch `RangeError`: zweiter gleicher Name, Frame-Name, den der Atlas nicht trägt, leere Liste. Je `expect(() => …).toThrow(Klasse)`; für die `Error`-Fälle zusätzlich gefangen und `not.toBeInstanceOf(TypeError)`/`not.toBeInstanceOf(RangeError)`. Rot vor dem Fix: die `TypeError`- und `RangeError`-Tabelle.
   - `src/texture/TextureResource.spec.ts`: im `describe('a tile set animation entry whose tiles cannot be picked is skipped', …)` (`:3396`) ein Test, dessen Tile-Set-Ressource einen Eintrag `{tileIds: 'x', duration: 1}` trägt — das Error-Event `{source: 'frameBasedAnimations'}` hat `error instanceof TypeError`; im `describe('frame based animations', …)` (`:579`) ein Test mit einer Atlas-Ressource, deren Eintrag `{tileIds: [1], duration: 1}` trägt (falsche Form für einen Atlas) — ebenso `error instanceof TypeError`. Beide vor dem Fix rot.

### 4. API-001 — `FrameBasedAnimDef` nicht mehr exportieren

1. `src/texture/public-api.ts:46`: Zeile `type FrameBasedAnimDef,` entfernen.
2. `src/texture/FrameBasedAnimations.ts:28–45`: `export interface FrameBasedAnimDef` → `interface FrameBasedAnimDef`; der TSDoc-Block darüber wird zum Zeilenkommentar `// the record kept for each registered animation; animation() hands out a FrameBasedAnimationInfo built from it`. Feldkommentare bleiben. `AnimEntry` (`:289`) unverändert.
3. `catalog/plumbing.yaml:9–10`: Eintrag `FrameBasedAnimDef` samt `reason` entfernen.
4. `docs/proposals/animation-playback-and-aseprite.md:150`: »`FrameBasedAnimDef`, the exported shape of a registered animation,« → »`FrameBasedAnimDef`, the record `FrameBasedAnimations` keeps of a registered animation,«.
5. `CHANGELOG.md`: neuer Abschnitt `### Removed` zwischen `### Deprecated` und `### Fixed`:

   > - `FrameBasedAnimDef` is no longer exported: no call of the library takes or answers it. `FrameBasedAnimations#animation(nameOrId)` answers a `FrameBasedAnimationInfo` for a registered animation. See the Migration Guide

   und unter `### Migration Guide` ein Unterabschnitt `#### \`FrameBasedAnimDef\` is no longer exported` im Stil des vorhandenen (`**Before**`/`**After**`, Blöcke als schlichtes `ts`):

   ```ts
   import type {FrameBasedAnimDef} from '@spearwolf/twopoint5d';

   const describeAnimation = (anim: FrameBasedAnimDef) => `${String(anim.name)}: ${anim.frames.length} frames`;
   ```

   ```ts
   import type {FrameBasedAnimationInfo} from '@spearwolf/twopoint5d';

   const describeAnimation = (anim: FrameBasedAnimationInfo) => `${String(anim.name)}: ${anim.frameCount} frames`;
   ```

   mit einem Satz davor: read a registered animation through `animations.animation(nameOrId)`, whose `frameCount`, `frames`, `duration`, `durations` and `playback` describe it.
6. Kein Test; `pnpm run ci` hält `checkNameableTypes`, `checkPkgTypes` und die Katalogprüfung (`test:scripts`).

### 5. BUG-006 — die Rechtecke eines Aseprite-Frames sind Kopien

1. `src/texture/AsepriteJson.ts`, `framesWithSlices` (`:504–518`): den Eintrag erst als Kopie bauen, dann die drei Rechtecke ersetzen, wo sie Objekte sind:

   ```ts
   entries.forEach(([name, frameData], index) => {
     const data: AsepriteFrameData = {...frameData, index, slices: Object.freeze(slicesAt(slices, index, frozenSlices))};
     // the rectangles are copied as well: TexturePackerJson and frameTrimMargins() read them out of the
     // data of the frame later, and a change to the json handed in reaches no atlas. What is no object
     // stays as it is, for TexturePackerJson.parse() to refuse
     if (isObject(data.frame)) data.frame = {...data.frame};
     if (isObject(data.spriteSourceSize)) data.spriteSourceSize = {...data.spriteSourceSize};
     if (isObject(data.sourceSize)) data.sourceSize = {...data.sourceSize};
     setOwn(frames, name, data);
   });
   ```

   Den Kommentar über der Funktion (`:503`) und `:508` (»the json entries stay as they are …«) passend halten. `isObject` ist schon importiert (`:204` verwendet es).
2. TSDoc von `parse()` `:532–533`: »The json handed in is left as it is, and shares no slice with the atlas.« → »The json handed in is left as it is: the `frame`, `spriteSourceSize` and `sourceSize` of the data of a frame and its slices are copies, so a change to the json after the call reaches no atlas, and two atlases parsed from one json share none of them.«
3. `CHANGELOG.md`, `### Fixed`:

   > - `AsepriteJson.parse()` copies the `frame`, `spriteSourceSize` and `sourceSize` of each frame into its data: a change to the json after the call reaches no atlas, and two atlases parsed from one json share none of them

4. Regressionstests in `src/texture/AsepriteJson.spec.ts` (Json-Fixtures des Specs wiederverwenden, ein Frame mit `trimmed: true`):
   - `the data of a frame shares no rectangle with the json: a change to the json after parse() reaches no atlas` — nach `parse()` `frame.x`, `spriteSourceSize.x` und `sourceSize.w` im Json ändern → `atlas.frame(name).data` zeigt die alten Werte.
   - `two atlases parsed from one json share no rectangle` — zweimal `parse(json)` → `data.frame`, `data.spriteSourceSize`, `data.sourceSize` der beiden Atlanten je `not.toBe(…)`.
   Beide vor dem Fix rot. Die bestehenden Tests zu einem `frame`, das kein Objekt ist, bleiben grün.

### 6. API-002 — Größe eines `DynamicAtlas` dokumentieren

1. `src/texture/DynamicAtlas.ts`, TSDoc von `DynamicAtlasOptions`:
   - `width` (`:35`): »The width of the atlas in texels — a whole number of 1 or more. Required without a `canvas`. Its texture is as wide as its canvas, and the atlas checks it against no device: above the `maxTextureDimension2D` of the device that draws it — 8192 on every WebGPU device, at least 2048 on a WebGL2 device — the upload fails. The canvas takes 4 bytes per texel, frames or none.«
   - `height` (`:37`): dasselbe für die Höhe (»as high as its canvas«).
   - `canvas` (`:39–42`): anhängen »Its size is read once, here: a canvas resized afterwards — which also clears it — no longer matches the shelves the frames are packed onto; hand in a canvas of the size it keeps.«
2. `docs/sprites.md`, Abschnitt »Atlases built at run time: `DynamicAtlas`«: neuer Absatz direkt vor »**Packing.**« (`:564`):

   > **Its size.** The texture is as large as the canvas, and the atlas checks it against no device: a size above the `maxTextureDimension2D` of the device that draws it — 8192 on every WebGPU device, at least 2048 on a WebGL2 device — fails at the upload. The canvas takes 4 bytes per texel whether frames fill it or not, 4 MiB at 1024 × 1024. A canvas handed in lends its size once, to `new DynamicAtlas()`: resizing it afterwards clears it and leaves the shelves behind, so hand in a canvas of the size it keeps.

3. Kein CHANGELOG-Eintrag (Doku), kein Test.

### 7. BUG-007 — den Renderer beim Bake prominent machen

1. `src/texture/FrameBasedAnimations.ts`:
   - TSDoc von `MaxTextureSize` (`:558–562`): »A WebGL2 device offers only 2048« → »A WebGL2 device guarantees only 2048«.
   - TSDoc von `bakeDataTexture()` (`:777–816`): als zweiter Absatz, hinter »Bake every registered animation into a `DataTexture`, the `animsMap` a material reads the frames from.«:

     ```
      * Hand it the renderer the texture is drawn with, `bakeDataTexture({renderer})`, once that renderer
      * is initialized — after `await display.start()` or `await renderer.init()`. Without `renderer` and
      * `maxTextureSize` the bake takes {@link FrameBasedAnimations.MaxTextureSize}, 8192 texels, as its
      * limit: on a device that takes less — a WebGL2 device guarantees 2048 — a wider bake is built
      * without an error and fails only at the upload.
     ```

   - TSDoc von `BakeTextureOptions.renderer` (`:92–97`): anhängen »Without it, and without a `maxTextureSize`, the limit is {@link FrameBasedAnimations.MaxTextureSize}, which a WebGL2 device may not take.«
2. `src/texture/FrameTable.ts`: denselben Absatz wie oben als zweiten Absatz in die TSDoc von `bakeDataTexture()` (`:89ff`, hinter dem ersten Absatz »Bakes the frames into a `DataTexture` …«), mit »`frameTable`« statt Animationen im Wortlaut angepasst; TSDoc von `FrameTableBakeOptions.renderer` (`:20–21`) wie `BakeTextureOptions.renderer`.
3. `docs/sprites.md`, Abschnitt »Animated frames«: neuer Absatz samt Block hinter dem Absatz, der mit »… one texel later per animation before it.« endet (`:313`), vor »**Playback.**«:

   > **The width of the animsMap.** A bake is at most as wide as the device it is meant for takes. Hand it the renderer once that is initialized — after `await display.start()` —, and it reads the limit of that device; `maxTextureSize` names one outright. Without either it takes 8192 texels, `FrameBasedAnimations.MaxTextureSize`, what every WebGPU device takes: a WebGL2 device guarantees 2048, and a bake wider than its device is built without an error and fails at the upload. A bake wider than its limit is refused with a `RangeError`.

   ````md
   ```ts check
   import type {FrameBasedAnimations} from '@spearwolf/twopoint5d';
   import type {WebGPURenderer} from 'three/webgpu';

   declare const anims: FrameBasedAnimations;
   declare const renderer: WebGPURenderer; // initialized: after await display.start()

   export const animsMap = anims.bakeDataTexture({renderer});
   ```
   ````

4. `docs/sprites.md`, Abschnitt »Frames out of a table«, Aufzählungspunkt zur Tabelle (`:690–694`): ans Ende des Punktes »Its rows are as wide as the device it is meant for takes: `bakeDataTexture({renderer})` reads that limit, as for an animsMap ([Animated frames](#animated-frames)).«
5. Kein CHANGELOG-Eintrag (Doku; die neue Fehlerklasse des Bakes steht unter Schritt 3), kein Test, keine Änderung im Lookbook.

### 8. Abschluss

1. Alle geänderten Dateien ganz lesen, bevor du sie verlässt (bei `TextureResource.ts`, `TextureStore.ts` und den großen Specs die geänderten Funktionen samt Nachbarn), und melden, was darin falsch ist und nicht zum Paket gehört.
2. `pnpm format`, dann `pnpm run ci` (exit 0). Die Docs-Blöcke `ts check` und der CHANGELOG-Abschnitt `[Unreleased]` laufen dort durch den Typecheck; Katalog, Guide-Links und Anker durch `test:scripts`.

## Findings im Volltext

**BUG-003 · medium · packages/twopoint5d/src/texture/TextureResource.ts:958** (weitere: `:995`, `:1712`, `:1275`) — Nach fehlgeschlagenem Bildwechsel keine Werte des alten Bildes weiter veröffentlichen
Wechselt `imageUrl` (oder bei einem Atlas der Bildname im Json) auf eine Datei, die nicht lädt, meldet der Image-Effect nur `#fail('image', …)`. `imageCoords`, `texture` und `#imageUrlOfCoords` bleiben auf dem vorigen Bild stehen, `resource.imageUrl` nennt aber schon die neue Url. Ein `TextureStore#on(id, 'texture')`-Abonnent rendert so dauerhaft das alte Bild, ohne dass auf seinem Weg ein Signal kommt (das `error`-Event geht nur auf der Ressource aus). Beim Tile-Set baut eine spätere Änderung von `tileSetOptions` sogar ein neues `TileSet` aus den Koordinaten des alten Bildes. Dasselbe gilt für einen Build-Fehler in `#publishImageWithTexture()`. Die TSDoc-Liste »What is taken back, and when« nennt diesen Fall nicht; der Atlas-Effect hält das alte Atlas bewusst nur »while the image effect is still on its way«, beim Fehler bleibt es aber für immer.
Beleg: `(error) => { if (aborted) return; this.#fail('image', {source: 'image', url, error}); }` — kein `#takeBackImage()`.
Empfehlung: Bei einem Fehlschlag des Bild-Schritts für eine Url, die nicht `#ownTextureUrl` ist, `#takeBackImage()` aufrufen (Koordinaten, Textur und abgeleitete Werte zurücknehmen, retained Events leeren), oder — falls »letzter guter Stand bleibt« gewollt ist — das in der TSDoc von `TextureResource` und `TextureStore#on()` festhalten und mit einem Spec absichern.
Entscheidung (Nutzer, 2026-12-10): Werte zurücknehmen.

**BUG-005 · low · packages/twopoint5d/src/texture/TextureStore.ts:368** (weitere: `:904`, `:914`, `:948`) — Hinweis-Events der Parse-Prüfung in `TextureStore.loadAsync()` (static) nicht als Ladefehler werten
Der statische `loadAsync()` macht aus jedem `error`-Event des Stores den Ablehnungsgrund (`failure ??= …`) und disposed den Store. `#reportItemProblems()` emittiert aber auch Hinweise für Items, die trotzdem gebaut werden — darunter das Tile-Set-Item ohne `imageUrl`, das der Guide ausdrücklich als Platzhalter vorsieht (`docs/textures.md:563`). Dass der statische Weg auch an ausgelassenen Feldern scheitert, steht im Guide (`docs/textures.md:615`); der Platzhalter-Katalog aus demselben Guide lässt sich damit über `TextureStore.loadAsync(url)` aber gar nicht laden, und die TSDoc des statischen Wegs nennt als Ablehnungsgründe nur Items ohne Ressource und unbekannte Texturklassen.
Beleg: `failure ??= loadFailedError(event.source, …)` hört auf jedes Event; `notes.push(new Error(\`… builds a "tileset" resource without an imageUrl …\`))` geht über dasselbe `reportError()` hinaus.
Empfehlung: Den Platzhalter-Hinweis im statischen Weg nicht als Ladefehler zählen: die Hinweis-Events mit einem Merkmal versehen (eigene Fehlerklasse oder `kind: 'note'` im Payload) und im Listener überspringen, dazu ein Spec für den Platzhalter-Katalog. Bleibt die Strenge gewollt, die TSDoc des statischen `loadAsync()` um die Hinweise ergänzen und im Guide beim Platzhalter sagen, dass er die Instanzmethode braucht.
Entscheidung (Nutzer, 2026-12-10): Platzhalter-Hinweis lässt den statischen Lader nicht scheitern.

**CONS-001 · low · packages/twopoint5d/src/texture/FrameBasedAnimations.ts:199** (weitere: `:209`, `:383`, `:475`, `AsepriteJson.ts:205`) — Fehlerklassen der Argumentprüfung in FrameBasedAnimations an TypeError/RangeError angleichen
add() wirft für jede Argumentverletzung ein nacktes `Error` (Timing kein Objekt, Playback unbekannt, Frame kein TextureCoords, tileId keine ganze Zahl, Duration ungültig). Die Nachbarn im selben Slice unterscheiden: AsepriteJson, TexturePackerJson, TileSet und DynamicAtlas werfen `TypeError` bzw. `RangeError` für dieselbe Art Fehler (und dokumentieren das im TSDoc). Aufrufer können Fehlerarten bei add() nicht per `instanceof` trennen, bei den anderen schon.
Beleg: `throw new Error(\`FrameBasedAnimations: add() got a frame of ${describeValue(frame)} ...\`)` gegenüber `throw new TypeError(\`AsepriteJson: the frame tag ${index} is ...\`)`
Empfehlung: In FrameBasedAnimations Typverletzungen als `TypeError`, Wertebereichsverletzungen als `RangeError` werfen (beides Subklassen von Error, also abwärtskompatibel für `catch`/`instanceof Error`) und das TSDoc von add() entsprechend ergänzen.

**API-001 · low · packages/twopoint5d/src/texture/public-api.ts:46** (weitere: `FrameBasedAnimations.ts:32`) — Öffentlichen Typ FrameBasedAnimDef entfernen oder erreichbar machen
`FrameBasedAnimDef` wird öffentlich exportiert und im TSDoc als der Record beschrieben, den FrameBasedAnimations je Animation führt. Keine öffentliche Methode gibt ihn zurück: animation() liefert `FrameBasedAnimationInfo`, der Record selbst liegt in einer privaten Map. Der Typ ist mutabel (`frames: TextureCoords[]`) und erweckt den Eindruck, man könne ihn lesen oder übergeben.
Empfehlung: Im TSDoc klarstellen, dass der Typ nur die interne Form dokumentiert und über keine Methode erreichbar ist, und ihn mit `@deprecated` markieren; beim nächsten Release mit Migration Guide aus `public-api.ts` nehmen.
Entscheidung (Nutzer, 2026-12-10): aus der Public API nehmen (Breaking Changes erlaubt, Ziel 0.27.0).

**BUG-006 · low · packages/twopoint5d/src/texture/AsepriteJson.ts:512** — Frame-Data von AsepriteJson.parse teilt Unterobjekte mit dem übergebenen JSON
framesWithSlices() kopiert den Frame-Eintrag flach (`{...frameData, index, slices}`). `frame`, `spriteSourceSize` und `sourceSize` bleiben dieselben Objekte wie im übergebenen JSON, während das TSDoc von parse() zusichert, das JSON bleibe unberührt und teile nichts mit dem Atlas (die Zusicherung nennt ausdrücklich nur Slices, liest sich aber umfassend). Wird dasselbe geparste JSON (etwa aus einem Katalog-Cache) nachträglich verändert oder zweimal in verschiedene Atlanten geparst, schlägt eine Mutation in beide Atlanten durch; frameTrimMargins() und TexturePackerJson lesen diese Objekte später live.
Beleg: `setOwn(frames, name, {...frameData, index, slices: Object.freeze(slicesAt(slices, index, frozenSlices))});`
Empfehlung: Entweder die drei Rechteck-Objekte mit kopieren (wie frozenRect es für Slices tut) oder das TSDoc präzisieren: 'Slices werden kopiert, die übrigen Felder des Eintrags werden geteilt'.

**API-002 · low · packages/twopoint5d/src/texture/DynamicAtlas.ts:293** (weitere: `:287`) — Obergrenze für DynamicAtlas-Größe prüfen oder dokumentieren
width und height werden nur als ganze Zahl >= 1 geprüft. Eine Größe über dem Texturlimit des Geräts (WebGPU garantiert 8192, siehe FrameBasedAnimations.MaxTextureSize) oder über dem, was ein Canvas anlegen kann, fällt erst beim Anlegen des Canvas oder beim Upload mit einer Meldung auf, die den Atlas nicht nennt; ein Canvas-Buffer dieser Größe kann zudem viel Speicher binden. Bei einem übergebenen Canvas wird die Größe außerdem nur einmal im Konstruktor gelesen; ändert der Aufrufer sie später, passen Shelves und Canvas nicht mehr zusammen (im TSDoc steht nur, der Atlas ändere die Größe nicht).
Empfehlung: Im TSDoc der Optionen das praktische Limit (maxTextureDimension2D des Zielgeräts) nennen; optional eine großzügige Obergrenze mit klarer Fehlermeldung prüfen.

**BUG-007 · low · packages/twopoint5d/src/texture/FrameBasedAnimations.ts:824** (weitere: `FrameTable.ts:114`) — bakeDataTexture ohne renderer fällt auf 8192 zurück, das ein Gerät mit kleinerem Limit nicht aufnimmt
Ohne `maxTextureSize` und ohne `renderer` gilt FrameBasedAnimations.MaxTextureSize = 8192 als Grenze. Das TSDoc räumt ein, dass ein WebGL2-Gerät weniger anbieten kann (es nennt 2048). Eine Bake zwischen dem Gerätelimit und 8192 Texeln wird dann ohne Fehler gebaut und scheitert erst beim Upload oder rendert falsch. FrameTable teilt dasselbe Verhalten und den Fallback. Es ist dokumentiert, aber der Fehler tritt weit weg von der Ursache auf.
Empfehlung: Im Aufrufpfad der Materialien (außerhalb dieses Slices) den renderer immer durchreichen; im TSDoc von bakeDataTexture() den Hinweis auf `{renderer}` bei WebGL2-Zielen prominenter setzen.
