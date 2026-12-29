# 🩺 twopoint5d · Audit 29.12.2026

<sub>Generiert aus `audit.json`, nicht von Hand ändern.</sub>

| Health-Score | Code &amp; Laufzeit | Projekt-Harness | Prüfumfang |
| --- | --- | --- | --- |
| **94** | 96 | 93 | 58 %, 57,5 von 98,9 kLOC gelesen |
| █████████░ | █████████░ | █████████░ | ██████░░░░ |

Die TypeScript-Bibliothek `@spearwolf/twopoint5d` rendert 2.5D-Echtzeitgrafik auf three.js mit `WebGPURenderer` und TSL: sehr viele Sprites, Billboards, Bitmap-Text und Tile-Karten, die per Instanced Rendering in wenigen Draw Calls auf die GPU gehen. Kern ist das Vertex-Object-Modell, dessen generierte Accessoren direkt in gepoolte Typed Arrays schreiben; darauf setzen Sprite-Kinds aus kombinierbaren Features, ein referenzgezählter `TextureStore`, ein `Display` mit Frame-Loop und ein `StageRenderer`, den der `StageDirector` zu einem Stapel von Layern mit Transitions erweitert. Seit dem letzten Audit kamen die Bausteine einer offenen Landschaft dazu: Felder aus Sprites, Impostors und Modellen, `Terrain`, `Scatter`, `Wind`, `Water`, `GrassField`, Bodenschatten und Spuren. Das Nx/pnpm-Monorepo enthält außerdem eine Browsersuite unter WebGPU und WebGL 2, die Skripte der Publish-Pipeline und die Astro-Site twopoint5d.dev.

🔁 Seit dem Audit vom 10.12.2026: 21 behoben · 43 neu  
🔁 Nachgeführt durch den Remediation-Lauf vom 29.12.2026

## Tech-Stack

|  |  |
| --- | --- |
| 🔤 Sprache | **TypeScript 7** (strict, noUncheckedIndexedAccess) · **TS 6 für astro check und scripts** |
| 🟢 Runtime | **Node 24/26, ESM only** |
| 🧱 Framework | **three.js 0.188** (WebGPURenderer, TSL/NodeMaterial) · **Astro** (Lookbook, twopoint5d.dev) |
| 📚 Libraries | **@spearwolf/eventize 6** · **@spearwolf/signalize 1** |
| 🏗️ Build & Monorepo | **Nx 24 + pnpm 10 Workspaces** |
| 🧪 Tests | **Vitest 5** · **Web Test Runner/Playwright 1.66** |
| 🧹 Lint & Format | **Biome 2.6** |

## Überblick

| Bereich | 🔴 Kritisch | 🟠 Hoch | 🟡 Mittel | 🔵 Niedrig | ⚪ Info |
| --- | --- | --- | --- | --- | --- |
| Code &amp; Laufzeit | · | · | 2 | 35 | · |
| Projekt-Harness | · | · | 1 | 5 | · |

### Code &amp; Laufzeit: 96

Drei Befunde treffen realistische Pfade hart: Ein Raycast auf ein `TerrainMesh` ohne gezeigte Kachel friert den Tab ein, `FeatureMeshes` zerstört quantisierte Modelle (gltfpack) ohne Meldung, und ein verschachtelter `StageDirector` springt durch seine Transition, wenn der äußere auf Anforderung zeichnet. Darunter liegen vor allem Randbedingungen: Listener, die mitten in einem Aufruf entsorgen, zurücksetzen oder umhängen, ein Wechsel der `atlasUrl`, der scheitert, und `maxFps` unter WebKit, das nach Messung bis auf rund 50 statt 60 fps fällt. In den neuen Landschafts-Bausteinen fehlen an einigen Stellen die Zusagen, die der ältere Code schon hält — nach `dispose()` nichts mehr sammeln, `isDisposed`, Listener loslassen. Die Struktur trägt: keine Import-Zyklen, keine Abhängigkeit gegen die dokumentierte Schichtung.

### Projekt-Harness: 93

Das Gerüst ist dicht: alle fünf CI-Jobs sind auf `main` Pflicht, Actions sind per SHA gepinnt, `pnpm audit` meldet nichts außer den begründeten Ausnahmen. Der einzige mittlere Befund betrifft das neue Pages-Deployment, das nach einem langsamen oder wiederholten CI-Lauf einen überholten Stand von `main` veröffentlichen kann. Der Rest sind kleine Lücken in dem, was die Prüfungen sehen: eine handgepflegte Coverage-Liste im Lookbook, Konfigurationsdateien ohne Typprüfung und eine Assertion, die sich selbst vergleicht.

```mermaid
pie showData title Kategorien
  "Bugs & Korrektheitsrisiken" : 13
  "Konsistenz" : 10
  "Memory Leaks & Ressourcen" : 8
  "Öffentliche API" : 4
  "Testabdeckung & Teststrategie" : 3
  "Weiteres" : 5
```

### 📦 Packages

| Package | Health-Score | Findings |
| --- | --- | --- |
| **@spearwolf/twopoint5d** `packages/twopoint5d` | █████████░ 97 | 39 |
| **workspace** `.` | █████████░ 98 | 1 |
| **twopoint5d-testing** `packages/twopoint5d-testing` | █████████░ 99,5 | 1 |
| **lookbook** `apps/lookbook` | █████████░ 99 | 2 |

## Architektur & Belastung

```mermaid
flowchart TB
  subgraph layer0["Offene Welt"]
    direction LR
    n_landscape["water · grass · ground-shadows<br/>Wasser, Halme, Schattenkarten<br/>7 Findings"]
    n_ground["terrain · scatter · wind<br/>Boden, Streuung, Spuren<br/>1 Finding"]
    n_fields["fields<br/>Felder, Quadrate, Zeitbudget<br/>6 Findings"]
  end
  subgraph layer1["Anwendung"]
    direction LR
    n_map2d["map2d<br/>Tile-Karten<br/>1 Finding"]
    n_stage_art["stage-art · particles<br/>gemalte Szenen, Partikel"]
  end
  subgraph layer2["Darstellung"]
    direction LR
    n_sprites["sprites · meshes<br/>Features, Impostors, Picker<br/>3 Findings"]
    n_stage["stage<br/>StageRenderer, Director<br/>3 Findings"]
  end
  subgraph layer3["Laufzeit und Kern"]
    direction LR
    n_texture["texture<br/>Atlanten, TextureStore<br/>4 Findings"]
    n_display["display<br/>Renderer, Loop, FramePacer<br/>2 Findings"]
    n_vertex_objects["vertex-objects<br/>Pools, Geometries<br/>1 Finding"]
  end
  n_landscape -->|"spiegelt ImpostorFields"| n_fields
  n_ground -->|"PlantingBudget"| n_fields
  n_fields -->|"Kacheln um die Kamera"| n_map2d
  n_fields --> n_sprites
  n_map2d --> n_sprites
  n_stage_art --> n_sprites
  n_stage_art --> n_stage
  n_sprites --> n_vertex_objects
  n_sprites --> n_texture
  n_stage --> n_display
  classDef hot fill:#ff5555,stroke:#ff5555,color:#282a36
  classDef warm fill:#ffb86c,stroke:#ffb86c,color:#282a36
  classDef mild fill:#50fa7b,stroke:#50fa7b,color:#282a36
  classDef clean fill:#6272a4,stroke:#6272a4,color:#f8f8f2
  classDef unread fill:#44475a,stroke:#f8f8f2,color:#f8f8f2,stroke-dasharray:5 4
  class n_landscape warm
  class n_ground mild
  class n_fields warm
  class n_map2d mild
  class n_stage_art unread
  class n_sprites warm
  class n_stage mild
  class n_texture warm
  class n_display mild
  class n_vertex_objects mild
```

Module der Library von oben nach unten in Importrichtung, ermittelt aus den relativen Imports; keine Zyklen, keine Kante gegen die Schichtung aus docs/architecture.md §2. `utils/` liegt unter allem; `text`, `picking`, `controls` und `camera-rig` sind der Übersicht wegen weggelassen. Ein Klick auf einen Knoten filtert das Backlog. Farbe nach Belastung: rot stark, orange mittel, grün gering, grau ohne Befund, gestrichelt nicht gelesen.

| Feature | Belastung | Findings |  |
| --- | --- | --- | --- |
| 🌡️ **Wasser, Gras &amp; Bodenschatten** | ███████░░░░░ | 🔵 7 | Neu: Water mit Wellen, Durchsicht und Spiegelung, GrassField aus einzelnen Halmen und GroundShadowMap für die Schatten von Feldern und Meshes auf dem Boden. |
| 🌡️ **Texturen &amp; Atlanten** | ███████░░░░░ | 🟡 1 🔵 3 | TextureAtlas, TileSet, Loader für TexturePacker, free-tex-packer und Aseprite, FrameTable, DynamicAtlas, der referenzgezählte TextureStore mit seinen Ressourcen und FrameBasedAnimations. |
| 🌡️ **Fields** | ██████░░░░░░ | 🔵 6 | Neu: SpriteField und ImpostorField halten tausende stehende Objekte in Bodenkacheln; FieldSquares und ObjectSquares bepflanzen eine endlose Landschaft Quadrat für Quadrat, PlantingBudget begrenzt die Arbeit je Frame. |
| 🌡️ **Sprites, Impostors &amp; Meshes** | ██████░░░░░░ | 🟡 1 🔵 2 | Sprite-Kinds aus kombinierbaren Features, Passes für Schatten und Spiegelung, gebackene Oktaeder-Impostors, GPU-Picking — und FeatureMeshes, die 3D-Modelle mit denselben Features tausendfach zeichnen. |
| 🌡️ **Pick-Targets** | ████░░░░░░░░ | 🔵 4 | PickRegistry — die Pick-Targets der Stages einer Seite samt Occludern und die Antwort darauf, was unter einem Bildschirmpunkt liegt, für Maus und Touch. |
| 🌱 **Stages &amp; Render-Pipeline** | ███░░░░░░░░░ | 🔵 3 | Stage2D mit Orthographic- und ParallaxProjection, Stage2D#postProcess, Canvas2DStage, der RenderTarget-Pool und der StageRenderer, der Stages direkt, über interne RenderTargets oder als Pass-Nodes einer RenderPipeline komponiert. |
| 🌱 **Display &amp; Frame-Loop** | ██░░░░░░░░░░ | 🔵 2 | Canvas, WebGPURenderer, Resize-Modell mit Pixel-Ratio-Schranke, Pixel-Zoom, AdaptiveResolution, Stylesheets, Frame-Loops samt Chronometer, DisplayFullscreen und der FramePacer für das Zeichnen auf Anforderung. |
| 🌱 **Boden, Streuung &amp; Wind** | █░░░░░░░░░░░ | 🔵 1 | Neu: Terrain und TerrainMesh aus einer Höhenfunktion für Shader und CPU, Scatter für natürliche Verteilung, GroundTracks für Abdrücke im Boden und Wind. |
| 🌱 **Map2D** | █░░░░░░░░░░░ | 🔵 1 | Streaming von Tile-Karten: Sichtbarkeit per Kamera-Frustum oder Rechteck, Tile-Streamer und -Renderer, TileSprites und räumliche Indizes. |
| 🌱 **Partikel** | █░░░░░░░░░░░ | 🔵 1 | ParticleEmitter — CPU-Partikel eines ParticleDef in einem eigenen FeatureSprites, tiefensortiert, mit Bursts und capacityOf(). |
| 🌱 **Stage-Director &amp; Masken** | █░░░░░░░░░░░ | 🔵 1 | StageDirector als Stapel von Stage-Layern mit Transitions (push/pop/replace/show, freeze, precompile), neu mit Zeichnen auf Anforderung und Verify-Modus, die Effekte von crossfade() bis matte(), StageMask samt inWorldOf() und der Shape-Cache. |
| 🌱 **Vertex Objects** | █░░░░░░░░░░░ | 🔵 1 | Deskriptoren, gepoolte Typed Arrays mit generierten Accessoren, Sortierung und Adoption von Pools und die (instanzierten) BufferGeometries, die den Pool in einem Draw Call an three.js geben. |
| 🌫️ **Bitmap-Text** | ░░░░░░░░░░░░ | nicht gelesen | BitmapFont liest AngelCode BMFont als Text, XML und JSON; layoutText() setzt Kerning, Ausrichtung und Umbruch, writeText() legt je Glyphe ein Sprite an. |
| 🌫️ **Camera-Rig** | ░░░░░░░░░░░░ | nicht gelesen | CameraRig bewegt die Kamera einer Stage2D über ihre Projektion — Shots, Tracks mit lerp() und Clips, Flights mit Dolly-Zoom beim Linsenwechsel, Lock-on auf Object3Ds —, dazu CameraProjection, framing() und der Camera-Driver-Hook von Stage2D. |
| 🌫️ **Input-Controls** | ░░░░░░░░░░░░ | nicht gelesen | PanControl2D für Maus-, Touch- und Tastatur-Panning auf Basis von InputControlBase. |
| 🌫️ **Lookbook: Stage-Demos** | ░░░░░░░░░░░░ | nicht gelesen | Die Astro-Demos der Stage-Masken und Transitions — Szenen-Klassen und Demo-Seiten, die als lebende Doku des StageDirector dienen; in diesem Lauf nicht gelesen. |
| 🌫️ **Stage Art** | ░░░░░░░░░░░░ | nicht gelesen | Gemalte Szenen aus Aseprite-Dateien, Layer-PNGs oder gepackten Atlanten — jeder Layer ein Quad in der Ebene einer Stage, bewegt über Posen und artTrack(), alle Layer einer Art als ein FeatureSprites in einem Draw Call. |
| 🔥 **projektweit** | ████████████ | 🟡 1 🔵 8 | Findings, die mehrere Features oder keines betreffen. |

## 🔥 Hotspot-Dateien

| Fundstelle | Belastung | Findings |
| --- | --- | --- |
| `packages/twopoint5d/src/picking/PickRegistry.ts` | ████████████ | 4 |
| `.github/workflows/pages.yml` | ████████████ | 1 |
| `packages/twopoint5d/src/sprites/FeatureSprites/FeatureSpritesMaterial.ts` | ████████████ | 1 |
| `packages/twopoint5d/src/texture/AtlasTextureResource.ts` | ████████████ | 1 |
| `packages/twopoint5d/src/fields/FieldSquares.ts` | █████████░░░ | 3 |
| `packages/twopoint5d/src/water/Water.ts` | █████████░░░ | 3 |
| `packages/twopoint5d/src/fields/ImpostorField.ts` | ██████░░░░░░ | 2 |
| `packages/twopoint5d/src/fields/SpriteField.ts` | ██████░░░░░░ | 2 |

## Verlauf

78 → 69 → 70 → 72 → 78 → 100 → 79 → 88 → 100 → 85 → 100 → 100 → 87 → 100 → 94 → 100 → 94 → 100 → 90 → 94

```mermaid
xychart-beta
  title "Health-Score"
  x-axis ["26.09.", "26.09. (2)", "27.09.", "28.09.", "29.09.", "30.09.", "21.10.", "21.10. (2)", "22.10.", "23.10.", "24.10.", "25.10.", "31.10.", "01.11.", "17.11.", "18.11.", "10.12.", "10.12. (2)", "29.12.", "29.12. (2)"]
  y-axis "Health-Score" 0 --> 100
  line [78, 69, 70, 72, 78, 100, 79, 88, 100, 85, 100, 100, 87, 100, 94, 100, 94, 100, 90, 94]
```

## Issues

### 🟡 Mittel (3)

<details id="api-001">
<summary><b>API-001</b> <code>material.alphaTest</code> nach dem Bau wirken lassen</summary>

🔌 Öffentliche API · Sprites, Impostors &amp; Meshes · Aufwand S · 📦 @spearwolf/twopoint5d · neu

**Fundstellen:** `packages/twopoint5d/src/sprites/FeatureSprites/FeatureSpritesMaterial.ts:258`, `packages/twopoint5d/docs/sprites.md:1942`

Ohne `alphaTest`/`alphaTestNode` im Konstruktor setzt das Material den Default als `alphaTestNode = float(0.001)`. three zieht den Node jedem `alphaTest` vor; ein späteres `sprites.material.alphaTest = 0.5` (gängiges three-Idiom, im Lookbook an anderen Materialien so benutzt) bleibt ohne Meldung wirkungslos. Guide und TSDoc beschreiben nur die Konstruktorparameter.

**Beleg:** `NodeMaterial.js:902-904`: `alphaTestNode !== null ? float(this.alphaTestNode) : materialAlphaTest`. Skript: nach `material.alphaTest = 0.5` steht `alphaTestNode` weiter auf 0.001.

**Empfehlung:** Den Default als Node bauen, der hinter `alphaTest` zurücktritt (z. B. `max(materialAlphaTest, float(0.001))` bzw. `materialReference`), oder den Default-Node in `setup()` nur anwenden, solange `alphaTest` 0 ist; Test für das nachträgliche Setzen ergänzen.

</details>

<details id="async-001">
<summary><b>ASYNC-001</b> Fehler des alten Atlas-JSON nicht auf ein getAsync() nach neuer atlasUrl anwenden</summary>

⏱️ Async &amp; Concurrency · Texturen &amp; Atlanten · Aufwand M · 📦 @spearwolf/twopoint5d · neu

**Fundstellen:** `packages/twopoint5d/src/texture/AtlasTextureResource.ts:307`, `packages/twopoint5d/src/texture/textureResourceBase.ts:738`, `packages/twopoint5d/src/texture/TextureStoreSubscriptions.ts:344`

Eine neue atlasUrl löscht nur den Fehlervermerk 'atlasFetch'. Die Vermerke der nachgelagerten Schritte ('atlasImage', 'image', 'atlasJson', 'atlasParse') gehören noch zum JSON der alten URL und bleiben stehen, bis das neue JSON eintrifft. Wer einen korrigierten Katalog parst und sofort getAsync() oder acquireAsync() aufruft, bekommt deshalb eine Ablehnung mit dem alten Fehler, obwohl der neue Ladevorgang läuft und kurz darauf gelingt. Nach einem fehlgeschlagenen JSON-Fetch (404) klappt derselbe Ablauf, weil dort der Vermerk rechtzeitig fällt. Das TSDoc von getAsync() und docs/textures.md sagen zu, dass ein früherer Fehler nur zählt, bis sich die URL des Schritts ändert.

**Beleg:** Probe gegen src: parse({h:{atlasUrl:'b.json'}}) mit kaputtem b.png, danach parse({h:{atlasUrl:'a.json'}}) und sofort getAsync('h','atlas') → rejected »failed at the image step: "http://x/b.png"«; 80 ms später derselbe Aufruf → resolved. Ebenso bei einem JSON ohne meta.image.

**Empfehlung:** Solange ein Fetch der atlasUrl läuft, die Vermerke der nachgelagerten Schritte in loadFailureFor() nicht melden. Trifft das neue JSON ein und nennt dasselbe, zuvor gescheiterte Bild, den Bildschritt neu anstoßen (imageUrl ändert sich dann nicht, der Effekt liefe sonst nie wieder); die Vermerke nur zu löschen würde das getAsync() in diesem Fall hängen lassen. Spec für beide Fälle ergänzen.

</details>

<details id="build-001">
<summary><b>BUILD-001</b> Pages-Deployment eines überholten Commits verhindern</summary>

🏗️ Projektaufbau &amp; Build · projektweit · Aufwand S · 📦 workspace · neu

**Fundstellen:** `.github/workflows/pages.yml:41`, `.github/workflows/pages.yml:19`, `.github/workflows/ci.yml:23`

Pages baut den head_sha des auslösenden CI-Laufs, ohne zu prüfen, ob er noch die Spitze von main ist. Auf main hat jeder Commit eine eigene Concurrency-Gruppe; endet der CI-Lauf eines älteren Commits nach dem eines neueren (langsamer Runner, »Re-run failed jobs«), löst er ein späteres Deployment aus und die Site fällt auf den alten Stand zurück, bis zum nächsten Push.

**Beleg:** `ref: ${{ github.event.workflow_run.head_sha || github.sha }}`; docs/architecture.md beschreibt nur, dass von den wartenden Läufen der neueste bleibt — »neu« meint dabei den Auslösezeitpunkt, nicht die Commit-Reihenfolge.

**Empfehlung:** Im build-Job vor dem Checkout die Spitze von main abfragen (gh api repos/$GITHUB_REPOSITORY/commits/main) und Build samt Deploy überspringen, wenn head_sha nicht mehr die Spitze ist; alternativ bei workflow_run immer die Spitze bauen, sofern deren CI grün ist.

</details>

### 🔵 Niedrig (40)

<details id="api-002">
<summary><b>API-002</b> places.species gegen die Species des Scatter prüfen</summary>

🔌 Öffentliche API · Fields · Aufwand S · 📦 @spearwolf/twopoint5d · neu

**Fundstellen:** `packages/twopoint5d/src/fields/FieldSquares.ts:152`, `packages/twopoint5d/src/fields/FieldSquares.ts:621`

Die Namensliste in {scatter, species} wird nur auf Strings geprüft. Ein Tippfehler filtert in #workOut() alle Plätze weg: Das Quadrat gilt als gepflanzt, budget.settled ist true, und das Feld bleibt leer, ohne Fehler oder Warnung (nachgestellt mit 'gras' statt 'grass'). Die Hausregel verlangt, dass ein unbrauchbarer Wert abgelehnt wird; für die Species eines ImpostorField nennt #checkSpecies() die bekannten Namen bereits.

**Beleg:** `places = species === undefined ? job.places : job.places.filter((place) => species.has(place.species));`

**Empfehlung:** placesSourceOf() die Namen mit denen des Scatter vergleichen lassen und einen unbekannten mit der Liste der bekannten ablehnen; der Scatter braucht dafür einen internen Lesezugriff auf seine Namen.

</details>

<details id="api-003">
<summary><b>API-003</b> Verhalten nach dispose() im TSDoc jedes öffentlichen Members nennen</summary>

🔌 Öffentliche API · Wasser, Gras &amp; Bodenschatten · Aufwand S · 📦 @spearwolf/twopoint5d · neu

**Fundstellen:** `packages/twopoint5d/src/water/Water.ts:265`, `packages/twopoint5d/src/water/Water.ts:288`, `packages/twopoint5d/src/water/Water.ts:302`, `packages/twopoint5d/src/water/Water.ts:314`, `packages/twopoint5d/src/water/Water.ts:370`, `packages/twopoint5d/src/water/Water.ts:420`, `packages/twopoint5d/src/grass/GrassField.ts:310`, `packages/twopoint5d/src/grass/GrassField.ts:320`, `packages/twopoint5d/src/grass/GrassField.ts:330`, `packages/twopoint5d/src/grass/GrassField.ts:345`

resource-lifecycle.md §3 und Punkt 6 der Checkliste verlangen, dass das TSDoc jedes öffentlichen Members sagt, was nach dispose() geschieht. Bei Water fehlt das für level, setLook(), setSun(), setWind(), stir() und height(), bei GrassField für quality, bladeCount, setLook() und setSun(). GroundShadowMap#setSun() zeigt, wie es gemeint ist.

**Beleg:** Water.ts:314 setWind() und GrassField.ts:330 setLook() nennen im TSDoc nur die Ausnahmen, kein Wort zu dispose().

**Empfehlung:** Je Member einen Satz ergänzen; die meisten arbeiten auf reinen Werten und bleiben nutzbar, stir() soll nichts mehr tun.

</details>

<details id="api-004">
<summary><b>API-004</b> Leere Subtype-Liste in getAsync(), acquireAsync() und on() ablehnen</summary>

🔌 Öffentliche API · Texturen &amp; Atlanten · Aufwand S · 📦 @spearwolf/twopoint5d · neu

**Fundstellen:** `packages/twopoint5d/src/texture/TextureStoreSubscriptions.ts:217`, `packages/twopoint5d/src/texture/TextureStoreSubscriptions.ts:263`

Eine leere Liste ist vom Typ her erlaubt. #subscribeToResource() abonniert dann nichts, und kein Prüfpfad lehnt ab: das Promise bleibt für immer offen und hält refCount auf 1, sodass clearUnused() und evictMissing die Ressource nie freigeben. on() mit leerer Liste ruft seine Callback nie auf. Die Hausregel verlangt, dass ein unbrauchbarer Wert abgelehnt wird.

**Beleg:** Probe gegen src: getAsync('h', []) ist nach 200 ms noch offen, refCount 1.

**Empfehlung:** In subscribe() und getOnce() eine leere Liste mit einem TypeError ablehnen, der den Aufruf nennt.

</details>

<details id="async-002">
<summary><b>ASYNC-002</b> parse() abbrechen, wenn ein error-Listener den Store entsorgt</summary>

⏱️ Async &amp; Concurrency · Texturen &amp; Atlanten · Aufwand S · 📦 @spearwolf/twopoint5d · neu

**Fundstelle:** `packages/twopoint5d/src/texture/TextureStore.ts:694`

parse() prüft #disposed nur am Anfang. #reportItemProblems() ruft danach Listener des error-Events auf, bevor geschrieben wird. Entsorgt einer davon den Store, baut writeCatalogItems() trotzdem alle übrigen Ressourcen und trägt sie in die Map des entsorgten Stores ein. Niemand gibt sie mehr mit dispose() frei, und whenResource() liefert sie, statt abzulehnen. Geladen wird nichts, weil sie inaktiv sind, und signalize räumt ihre Signale erst mit der Garbage Collection ab. Das TSDoc sagt: »On a disposed store this does nothing: no resource is built«.

**Beleg:** Probe gegen src: on(store, 'error', () => store.dispose()) und ein Katalog mit einem fehlerhaften und zwei gültigen Items → getSignalsCount() liegt nach parse() um 30 über dem Ausgangswert.

**Empfehlung:** Nach #reportItemProblems() erneut `if (this.#disposed) return;` prüfen; Spec mit einem error-Listener, der den Store entsorgt.

</details>

<details id="bug-018">
<summary><b>BUG-018</b> SpriteField.uniforms nach bindUniform()/unbindUniform() mit passes nachführen</summary>

🐞 Bugs &amp; Korrektheitsrisiken · Fields · Aufwand S · 📦 @spearwolf/twopoint5d · neu

**Fundstellen:** `packages/twopoint5d/src/fields/SpriteField.ts:620`, `packages/twopoint5d/src/fields/SpriteField.ts:304`, `packages/twopoint5d/src/fields/SpriteField.ts:607`

Mit passes hat jeder Chunk ein eigenes Material, field.uniforms liest aber das des Referenz-Chunks. update() schreibt Bindungen nur in die Chunks, und unbindUniform() übernimmt den letzten Wert in #uniformValues, nicht in die Referenz. Nachgemessen: Chunk [1,2,3], field.uniforms weiter [1,0.6,0.2], auch nach unbindUniform(), obwohl die Uniform laut TSDoc den zuletzt geschriebenen Wert behält. Ohne passes stimmen beide überein. Betroffen ist jedes Bodenmaterial, das field.uniforms oder species().uniforms eines Felds mit shadow: true liest; der Guide nennt die Lücke nur für die GroundShadowMap.

**Beleg:** `this.#reference?.unbindUniform(name); … this.#recordUniform(name, value.x, value.y, value.z, value.w);`

**Empfehlung:** In update() mit passes die Bindungen auch in die Referenz schreiben, mindestens aber in unbindUniform() den übernommenen Wert per reference.setUniform() setzen; die Grenze sonst am TSDoc von uniforms nennen.

</details>

<details id="bug-019">
<summary><b>BUG-019</b> Schrittweite des Near-Picks an der kleinsten Objektgröße messen</summary>

🐞 Bugs &amp; Korrektheitsrisiken · Fields · Aufwand S · 📦 @spearwolf/twopoint5d · neu

**Fundstellen:** `packages/twopoint5d/src/fields/ImpostorField.ts:1380`, `packages/twopoint5d/src/fields/ImpostorField.ts:81`

Der Schritt, nach dem neu gewählt wird, ist ein Zwanzigstel von reach · species.radius, also der Near-Distanz bei scale 1. Die echte Near-Distanz eines Objekts wächst mit seinem scale. Ein verkleinertes Objekt wird deshalb später zum Modell als die zugesagten 5 % der kürzesten Near-Distanz: nachgemessen 5 % bei scale 1, 25 % bei 0,2 und 50 % bei 0,1. Der Impostor steht so lange unschärfer da, als texelZoom oder reach erlauben. Solange kein Objekt unter 1 skaliert ist, stimmt die Zusage.

**Beleg:** `step = Math.min(step, (reach * species.radius) / REPICK_SHARE);`

**Empfehlung:** Je Species die kleinste gepflanzte oder geschriebene Skala über 0 mitführen, wie maxScale, mit einer Untergrenze gegen winzige Schritte, oder TSDoc und Kommentar auf »bei scale 1« einschränken.

</details>

<details id="bug-021">
<summary><b>BUG-021</b> GrassField: eine nicht endliche Bodenhöhe ablehnen statt das Gras wegzulassen</summary>

🐞 Bugs &amp; Korrektheitsrisiken · Wasser, Gras &amp; Bodenschatten · Aufwand S · 📦 @spearwolf/twopoint5d · neu

**Fundstelle:** `packages/twopoint5d/src/grass/GrassField.ts:530`

Antwortet ground.height() NaN, fällt der Wert durch beide Vergleiche. Sind alle neun Proben eines Patches NaN, wird seine Höhe unendlich, der Patch gilt als außer Reichweite und verschwindet ohne Meldung; einzelne NaN werden übergangen. AGENTS.md verlangt, dass unbrauchbare Eingaben werfen, und GroundShadowMap#update() wirft in derselben Lage bei heightAt einen RangeError.

**Beleg:** `if (y < low) low = y; if (y > high) high = y;` — nachgestellt mit `height: () => NaN`: bladeCount 0 und keine Meldung, mit `height: () => 0` 2748 Halme.

**Empfehlung:** In #measureGround() jede Antwort prüfen und mit einem RangeError unter `GrassField#update()` ablehnen, inline wie in GroundShadowMap#follow(), damit nichts geboxt wird; TSDoc von update() und die Liste im Guide ergänzen.

</details>

<details id="bug-022">
<summary><b>BUG-022</b> Water: Drift und Sekunden der Kräuselung umlaufen lassen</summary>

🐞 Bugs &amp; Korrektheitsrisiken · Wasser, Gras &amp; Bodenschatten · Aufwand M · 📦 @spearwolf/twopoint5d · neu

**Fundstellen:** `packages/twopoint5d/src/water/Water.ts:402`, `packages/twopoint5d/src/water/Water.ts:404`

setWaves() wickelt die Phase der Wellen in doppelter Genauigkeit, »however long a page runs«; drift und seconds wachsen dagegen unbegrenzt und gehen als 32-Bit-Floats in den Shader. Nach rund einem Tag bei voller Windstärke ist die Drift 172 800 m, der feinste Lesevorgang (Drift · 0,7 / 2,3) liegt bei etwa 53 000 Kacheln, wo ein Float in Schritten von 1/256 Kachel springt, also zwei Texeln der 512er-Textur. Die Kräuselung ruckelt dann. Betroffen sind nur sehr lange laufende Seiten, etwa Installationen. Wind wickelt seine Zähler bereits.

**Beleg:** `u.drift.value.x += this.#windX * passed;` und `u.seconds.value = this.#seconds;`; gerechnet, nicht im Browser gemessen. Vergleich: Wind.ts:231 `run.x = (run.x + way / this.#frontAlong) % 1`.

**Empfehlung:** Die Versätze je Lesevorgang auf der CPU in doppelter Genauigkeit rechnen, modulo 1 wickeln und als eigene Uniforms übergeben, wie Wind es tut.

</details>

<details id="bug-023">
<summary><b>BUG-023</b> smoothstep() nicht mit fallenden Kanten aufrufen</summary>

🐞 Bugs &amp; Korrektheitsrisiken · Wasser, Gras &amp; Bodenschatten · Aufwand S · 📦 @spearwolf/twopoint5d · neu

**Fundstellen:** `packages/twopoint5d/src/water/waterNodes.ts:155`, `packages/twopoint5d/src/water/waterNodes.ts:165`, `packages/twopoint5d/src/water/waterNodes.ts:204`, `packages/twopoint5d/src/water/waterNodes.ts:216`, `packages/twopoint5d/src/water/waterNodes.ts:312`, `packages/twopoint5d/src/water/waterNodes.ts:313`, `packages/twopoint5d/src/water/waterNodes.ts:314`, `packages/twopoint5d/src/water/waterNodes.ts:320`, `packages/twopoint5d/src/grass/grassNodes.ts:151`, `packages/twopoint5d/src/grass/grassNodes.ts:183`, `packages/twopoint5d/src/grass/grassNodes.ts:250`, `packages/twopoint5d/src/grass/grassNodes.ts:393`

Wasser und Gras blenden an vielen Stellen mit smoothstep(größer, kleiner, x) aus. GLSL ES nennt das Ergebnis für edge0 >= edge1 undefiniert, und der WebGL-2-Weg reicht den Aufruf so weiter. Verbreitete Treiber rechnen die Formel und liefern das Erwartete, verlassen kann man sich darauf nicht. ShadeMap.weight() im selben Slice schreibt dieselbe Ausblendung mit steigenden Kanten, und transitionEffects.ts:146 warnt vor dem verwandten Fall gleicher Kanten.

**Beleg:** `smoothstep(130, 30, metres)`, `smoothstep(graph.reach, graph.reach * 0.7, away)`; dagegen ShadeMap.ts:105 `sub(1, smoothstep(…))`. Ein Gerät mit falschem Bild ist nicht belegt.

**Empfehlung:** Die Kanten steigend schreiben und das Ergebnis mit .oneMinus() umkehren, am besten über einen kleinen gemeinsamen Helfer für beide Graphen.

</details>

<details id="bug-024">
<summary><b>BUG-024</b> Projektions-Cache bei Abbruch von project() ungültig lassen</summary>

🐞 Bugs &amp; Korrektheitsrisiken · Pick-Targets · Aufwand S · 📦 @spearwolf/twopoint5d · neu

**Fundstellen:** `packages/twopoint5d/src/picking/PickRegistry.ts:750`, `packages/twopoint5d/src/picking/PickRegistry.ts:664`

#cacheHolds() setzt cache.valid = true, bevor project() das Ergebnis berechnet hat. Wirft ein raycast() eines Occluders während #seen(), bleibt das halb gefüllte result als gültiger Cache stehen; der nächste Aufruf mit unveränderter Kamera liefert es ohne Fehler.

**Beleg:** `cache.valid = true;` steht in #cacheHolds(); project() hat um die Berechnung nur try/finally für die Kamera.

**Empfehlung:** cache.valid erst nach erfolgreicher Berechnung in project() setzen (bzw. im Fehlerfall zurücksetzen).

</details>

<details id="bug-025">
<summary><b>BUG-025</b> Strahltreffer jenseits der Far-Plane verwerfen</summary>

🐞 Bugs &amp; Korrektheitsrisiken · Pick-Targets · Aufwand S · 📦 @spearwolf/twopoint5d · neu

**Fundstellen:** `packages/twopoint5d/src/picking/PickRegistry.ts:510`, `packages/twopoint5d/src/picking/PickRegistry.ts:898`

#aimAtNdc() setzt raycaster.far auf Infinity. pick() meldet deshalb Hit-Objekte, die hinter der Far-Plane liegen und nicht gezeichnet werden, während Toleranzsuche und project() über inDepth() die Far-Plane beachten.

**Beleg:** `this.#raycaster.far = Number.POSITIVE_INFINITY;`

**Empfehlung:** Treffer in #rayPass() gegen die Far-Plane prüfen (inDepth auf den Trefferpunkt im Kameraraum).

</details>

<details id="bug-026">
<summary><b>BUG-026</b> Freeze eines Layers über mehrere push() mit <code>at</code> hinweg zählen</summary>

🐞 Bugs &amp; Korrektheitsrisiken · Stage-Director &amp; Masken · Aufwand S · 📦 @spearwolf/twopoint5d · neu

**Fundstellen:** `packages/twopoint5d/src/stage/StageDirector.ts:777`, `packages/twopoint5d/src/stage/StageDirector.ts:1700`

Ein Freeze gehört genau einem Slot. Schiebt push(dialog, {below: 'freeze', at: 1}) einen Layer zwischen das schon eingefrorene Spiel und das Menü darüber, merkt sich der neue Slot nichts, weil der Layer darunter bereits steht. Das pop() des Menüs taut das Spiel auf, obwohl der Dialog mit `below: 'freeze'` noch darüber liegt. Nachgestellt: Stack [game, dlg], isFrozen(game) ist false.

**Beleg:** `if (below === 'freeze' && belowLayer && !belowLayer.frozen)`

**Empfehlung:** Beim Auftauen prüfen, ob ein anderer Slot denselben Layer noch einfriert: frozeBelow auch dann eintragen, wenn der Layer durch einen anderen push() steht, und erst mit dem letzten Halter auftauen. Ein Freeze von Hand bleibt davon unberührt.

</details>

<details id="bug-027">
<summary><b>BUG-027</b> Fremden <code>outputNode</code> auch im komponierten Modus erkennen</summary>

🐞 Bugs &amp; Korrektheitsrisiken · Stages &amp; Render-Pipeline · Aufwand S · 📦 @spearwolf/twopoint5d · neu

**Fundstelle:** `packages/twopoint5d/src/stage/StageRendererComposition.ts:90`

Der Whole-Picture-Modus vergleicht in jedem Frame `pipeline.outputNode` mit dem eigenen Node und setzt ihn bei Abweichung neu. Der komponierte Modus schreibt nur, wenn `#outputDirty` gesetzt ist. Teilen sich zwei komponierende Renderer eine Pipeline, oder schreibt jemand von außen in `pipeline.outputNode`, zeichnet der Renderer ab dem nächsten Frame ohne Meldung den fremden Graphen. Mit zwei Renderern nachgestellt.

**Beleg:** Skriptausgabe über zwei Frames, A und B im Wechsel: `graph-A, graph-B, graph-B, graph-B`

**Empfehlung:** Den zuletzt komponierten Output-Node merken und vor `pipeline.render()` mit `pipeline.outputNode` vergleichen; bei Abweichung zurückschreiben und `needsUpdate` setzen, wie `#wireInternalOutputNode()` es tut. Alternativ in TSDoc und Guide festhalten, dass eine Pipeline genau einem Renderer gehört.

</details>

<details id="bug-028">
<summary><b>BUG-028</b> DisplaySizer: dispose() innerhalb des resizeTo-Callbacks abfangen</summary>

🐞 Bugs &amp; Korrektheitsrisiken · Display &amp; Frame-Loop · Aufwand S · 📦 @spearwolf/twopoint5d · neu

**Fundstellen:** `packages/twopoint5d/src/display/DisplaySizer.ts:679`, `packages/twopoint5d/src/display/DisplaySizer.ts:536`

Der `resizeTo`-Callback bekommt das Display und ist fremder Code. Disposed er es, weil etwa sein Panel verschwunden ist, läuft die Messung weiter und greift auf den schon freigegebenen Renderer zu: `TypeError: Cannot read properties of undefined (reading 'setDrawingBufferSize')`, sobald die gemeldete Größe von der letzten abweicht. `resource-lifecycle.md` §3 schließt genau solche TypeErrors aus dem Inneren aus. Das Display ist danach sauber abgebaut, der Fehler landet beim Aufrufer von `resize()` oder in der Konsole.

**Beleg:** `this.#display.renderer!.setDrawingBufferSize(this.#width, this.#height, pixelRatio);` – mit einem Skript in Chromium nachgestellt

**Empfehlung:** In `resize()` nach `#measureSizeSource(canvas)` abbrechen, wenn `this.#display.isDisposed` gilt.

</details>

<details id="bug-029">
<summary><b>BUG-029</b> Plane-Koordinaten in CameraBasedVisibility ohne Umweg über planeOrigin transformieren</summary>

🐞 Bugs &amp; Korrektheitsrisiken · Map2D · Aufwand S · 📦 @spearwolf/twopoint5d · neu

**Fundstelle:** `packages/twopoint5d/src/map2d/CameraBasedVisibility.ts:1112`

#convertToPlaneCoords2D() zieht planeOrigin (die Projektion des Welt-Ursprungs auf die Ebene) ab und wendet dann die inverse matrixWorld samt Translation an. Heraus kommt M⁻¹·P − A⁻¹·planeOrigin. Bei Rotation, Translation und eigener Skalierung des Map-Knotens liegt der Fehler allein auf der y-Achse; hängt aber ein gekippter Map-Knoten abseits des Ursprungs unter einem ungleichmäßig skalierten Elternknoten (Scherung), verschieben sich x/z und damit die Start-Tiles und die ungetestet übernommene Hülle.

**Beleg:** Belegskript: Eltern scale(3,1,1), Knoten rotation.z=0.5, position (0,100,0) → planeCoords2D.x = -41.2, erwartet 0 (vier Tiles bei Kantenlänge 10).

**Empfehlung:** Den Punkt direkt mit #matrixWorldInverse transformieren (_v.copy(point).applyMatrix4(inverse)) und planeOrigin hier weglassen; Spec mit gescherter matrixWorld ergänzen.

</details>

<details id="bug-030">
<summary><b>BUG-030</b> hash2(): gespiegelte Zellen um den Ursprung auseinanderhalten</summary>

🐞 Bugs &amp; Korrektheitsrisiken · Boden, Streuung &amp; Wind · Aufwand S · 📦 @spearwolf/twopoint5d · neu

**Fundstelle:** `packages/twopoint5d/src/scatter/hash.ts:12`

`hash2()` mischt erst nach dem XOR der Faktoren, deshalb bekommen die Zellen (a, b) und (−a, −b) denselben Wert, wenn beide durch dieselbe Zweierpotenz teilbar sind. Ein Drittel der Zellen um den Ursprung ist betroffen, ein `Scatter` dort zum Teil punktsymmetrisch; im Bild ist es laut `docs/fahrplan.md` bisher nicht aufgefallen. Bereits als [Issue #81](https://github.com/spearwolf/twopoint5d/issues/81) festgehalten.

**Beleg:** Der Kommentar an `foldHash()` (`hash.ts:32`) beschreibt den Fehler und warum er steht.

**Empfehlung:** Wert für Wert mischen wie `foldHash()`. Das ändert jede bestehende Welt und gehört in ein Release, das es im Changelog ansagt.

</details>

<details id="bug-032">
<summary><b>BUG-032</b> FieldSquares über einem disposed Feld als settled melden</summary>

🐞 Bugs &amp; Korrektheitsrisiken · Fields · Aufwand S · 📦 @spearwolf/twopoint5d · neu

**Fundstellen:** `packages/twopoint5d/src/fields/FieldSquares.ts:286`, `packages/twopoint5d/src/fields/FieldSquares.ts:541`

#plant() überspringt die Arbeit, sobald das Feld disposed ist, lässt #pending aber stehen. settled() der Factory bleibt dann false, und PlantingBudget#settled wird für alle Teilhaber nie mehr true. Die Ladeschleife aus dem Guide (docs/open-world.md, do … while (!terrain.settled || !budget.settled)) endet nicht mehr, wenn ein Feld ersetzt und seine FieldSquares vergessen wurden. Mit einem Skript bestätigt. Ein FieldSquares vor seinem Feld zu disposen vermeidet es.

**Beleg:** `settled: () => this.#pending === 0 && this.#runs.length === 0`

**Empfehlung:** In settled() auch #fieldDisposed() gelten lassen und einen Test dafür ergänzen.

</details>

<details id="build-002">
<summary><b>BUILD-002</b> vitest.config.ts in die Nx-Inputs des Lookbook-Typechecks aufnehmen</summary>

🏗️ Projektaufbau &amp; Build · projektweit · Aufwand S · 📦 lookbook · neu

**Fundstelle:** `apps/lookbook/project.json:17`

astro check prüft apps/lookbook/vitest.config.ts mit (tsconfig.json schließt sie nicht aus), die Input-Liste des typecheck-Targets nennt sie aber nicht. Eine Änderung nur an dieser Datei spielt das gecachte grüne Ergebnis zurück.

**Beleg:** inputs: src/**, assets-src/**, astro.config.mjs, package.json, sharedTsconfigs, … — kein vitest.config.ts

**Empfehlung:** `{projectRoot}/vitest.config.ts` zu den Inputs von typecheck hinzufügen.

</details>

<details id="cons-001">
<summary><b>CONS-001</b> isDisposed an FieldSquares, SpriteField und ImpostorField ergänzen</summary>

🧭 Konsistenz · Fields · Aufwand S · 📦 @spearwolf/twopoint5d · neu

**Fundstellen:** `packages/twopoint5d/src/fields/FieldSquares.ts:219`, `packages/twopoint5d/src/fields/SpriteField.ts:207`, `packages/twopoint5d/src/fields/ImpostorField.ts:412`

ObjectSquares und SquareWindow im selben Modul haben den Getter isDisposed, FieldSquares, SpriteField und ImpostorField nicht. FieldSquares#replant(), createInstance() und addSpecies() werfen nach dispose(), ein Aufrufer kann den Zustand aber nicht abfragen; intern gibt es dafür eigens SpriteFieldInternals.isDisposed und ImpostorFieldInternals.isDisposed. resource-lifecycle.md §6 Punkt 8 verlangt den Getter, wo Aufrufer nach dem Zustand verzweigen müssen.

**Beleg:** `get isDisposed(): boolean` in ObjectSquares.ts:234 und SquareWindow.ts:85, kein Gegenstück in den drei Klassen

**Empfehlung:** Den Getter an den drei Klassen ergänzen, die beiden isDisposed-Einträge der Internals dadurch ersetzen und die Klassen in disposed-blocks.spec.ts oder ihren eigenen Specs prüfen.

</details>

<details id="cons-002">
<summary><b>CONS-002</b> Ungültige Eingaben an den verbliebenen Stellen nach der Hausregel ablehnen</summary>

🧭 Konsistenz · projektweit · Aufwand M · 📦 @spearwolf/twopoint5d · neu

**Fundstellen:** `packages/twopoint5d/src/stage/StageRenderer.ts:225`, `packages/twopoint5d/src/stage/StageRenderer.ts:294`, `packages/twopoint5d/src/stage/StageRenderer.ts:332`, `packages/twopoint5d/src/stage/StageRenderer.ts:404`, `packages/twopoint5d/src/stage/StageRenderer.ts:729`, `packages/twopoint5d/src/stage/Stage2D.ts:112`, `packages/twopoint5d/src/stage/Canvas2DStage.ts:210`, `packages/twopoint5d/src/stage/outputNodeBuilders.ts:70`, `packages/twopoint5d/src/stage/StageDirector.ts:238`, `packages/twopoint5d/src/stage/transitionEffects.ts:344`, `packages/twopoint5d/src/display/Display.ts:353`, `packages/twopoint5d/src/display/Display.ts:454`, `packages/twopoint5d/src/display/Display.ts:275`, `packages/twopoint5d/src/display/DisplayFullscreen.ts:253`, `packages/twopoint5d/src/display/DisplayFullscreen.ts:370`, `packages/twopoint5d/src/display/DisplayFullscreen.ts:451`, `packages/twopoint5d/src/display/FrameLoop.ts:349`, `packages/twopoint5d/src/scatter/Scatter.ts:330`, `packages/twopoint5d/src/scatter/Scatter.ts:340`, `packages/twopoint5d/src/scatter/Scatter.ts:351`, `packages/twopoint5d/src/scatter/Scatter.ts:268`, `packages/twopoint5d/src/ground-tracks/GroundTracks.ts:548`, `packages/twopoint5d/src/ground-tracks/markMaterial.ts:107`

`AGENTS.md` verlangt, dass jeder öffentliche Aufruf und Setter unbrauchbare Werte mit einem Fehler ablehnt, und zählt die Ausnahmen abschließend auf. An diesen Stellen gilt das nicht:

- **Stage**: `clearAlpha = NaN` und `buildOutputNode = 5` fallen erst beim Zeichnen auf; `renderOrder = 5` wirft einen internen Fehler und ist da schon übernommen; `parent = {}` löst den Renderer erst vom alten Halter und wirft dann. `createBloomOutputNodeBuilder()` reicht `NaN` in den Shader durch, `createEmissiveBloom()` daneben prüft.
- **Director**: `manual: 1` und `lumaMask({invert: 1})` werden stumm zu `false`.
- **Display**: `resizePollIntervalMs`, `Display.MaxResolution`, `styleImageRendering`, `DisplayFullscreen.fallback` und `.element`, `FrameLoop#start(null)`.
- **Scatter und GroundTracks**: `densityAt(NaN, 0)` antwortet `NaN`; `density.clearings` und `octaves` ohne `scale` werden verworfen; eine `shape`, die nichts antwortet, scheitert erst beim Shader-Bau.

TypeScript fängt das meiste ab, `NaN` und JavaScript-Aufrufer nicht.

**Beleg:** `parent = {}` → `{ stillHeld: false, holder: undefined }`; `renderOrder = 5` → `split is not a function`, danach `renderOrder === 5`

**Empfehlung:** Zahlen über die Helfer in `src/utils/` prüfen, Aufzählungen gegen ihre Konstante, Host, `renderOrder`, `scene` und Canvas vor jeder Zustandsänderung, Booleans wie `invert` in `readMaskOptions()`, die Antwort von `shape` mit `isNode()`. Wo stilles Hinnehmen gewollt ist, das Mitglied in die Ausnahmeliste von `AGENTS.md` und in sein TSDoc aufnehmen.

</details>

<details id="cons-003">
<summary><b>CONS-003</b> ParticleEmitter#step(): die Eltern der Kamera vor dem Sortieren mitführen</summary>

🧭 Konsistenz · Partikel · Aufwand S · 📦 @spearwolf/twopoint5d · neu

**Fundstelle:** `packages/twopoint5d/src/particles/ParticleEmitter.ts:692`

#sort() ruft camera.updateMatrixWorld(), das die Matrizen der Eltern nicht auffrischt. Hängt die Kamera an einem Rig, das im selben Frame bewegt wurde, sortiert der Emitter nach der Sicht des vorigen Frames; nach einem Schnitt steht die Reihenfolge einen Frame lang falsch. GrassField, Water und GroundShadowMap führen die Eltern mit.

**Beleg:** Nachgestellt mit einem um 180° gedrehten Rig: Reihenfolge z = 2.56, 4.10 vor rig.updateMatrixWorld(), danach 4.10, 2.56. GrassField.ts:363 und Water.ts:406 rufen `camera.updateWorldMatrix(true, false)`.

**Empfehlung:** `camera.updateWorldMatrix(true, false)` rufen; three schreibt dabei auch matrixWorldInverse neu.

</details>

<details id="cons-004">
<summary><b>CONS-004</b> Abgelehnte Werte in Fehlermeldungen über <code>describeThreeValue()</code> und <code>describeValue()</code> benennen</summary>

🧭 Konsistenz · projektweit · Aufwand S · 📦 @spearwolf/twopoint5d · neu

**Fundstellen:** `packages/twopoint5d/src/particles/ParticleEmitter.ts:347`, `packages/twopoint5d/src/particles/ParticleEmitter.ts:265`, `packages/twopoint5d/src/particles/ParticleEmitter.ts:951`, `packages/twopoint5d/src/particles/ParticleEmitter.ts:941`, `packages/twopoint5d/src/water/Water.ts:506`, `packages/twopoint5d/src/texture/FrameBasedAnimations.ts:757`, `packages/twopoint5d/src/texture/DynamicAtlas.ts:760`

Bekommt der `ParticleEmitter` oder `Water#inFront()` ein three-Objekt der falschen Klasse, lautet die Meldung »got [object Object]« und sagt nicht, was angekommen ist. `FrameBasedAnimations` und `DynamicAtlas` setzen den abgelehnten Wert per Interpolation ein. `AGENTS.md` schreibt für beides die Helfer aus `src/utils/` vor, der übrige Code hält sich daran.

**Beleg:** `ParticleEmitter: camera must be a Camera, got [object Object]`

**Empfehlung:** `describeThreeValue()` mit dem passenden Flag (`'isObject3D'`, `'isMaterial'`, `'isBufferGeometry'`) bzw. `describeValue()` an den genannten Stellen verwenden.

</details>

<details id="cons-006">
<summary><b>CONS-006</b> PickRegistry vor off(this) ein Dispose-Event senden lassen</summary>

🧭 Konsistenz · Pick-Targets · Aufwand S · 📦 @spearwolf/twopoint5d · neu

**Fundstelle:** `packages/twopoint5d/src/picking/PickRegistry.ts:851`

Die Registry ist abonnierbar (OnPickTargetsChanged), sendet beim dispose() aber nichts, bevor sie alle Listener abhängt. DOM-Marker oder Fokus-Logik eines Abonnenten erfahren vom Ende nicht; resource-lifecycle.md §4 verlangt das Dispose-Event vor off(this).

**Beleg:** `this.#stages.clear();\n    off(this);`

**Empfehlung:** Ein Dispose-Event (z. B. OnPickRegistryDispose) in events.ts ergänzen und vor off(this) senden.

</details>

<details id="cons-008">
<summary><b>CONS-008</b> Auch im Whole-Picture-Modus vor einem Kind mit eigener Pipeline warnen</summary>

🧭 Konsistenz · Stages &amp; Render-Pipeline · Aufwand S · 📦 @spearwolf/twopoint5d · neu

**Fundstelle:** `packages/twopoint5d/src/stage/StageRendererWholePicture.ts:42`

Ein verschachtelter Renderer mit Pipeline zeichnet unter einem Whole-Picture-Parent über denselben Weg (`drawStages()`) in das gemeinsame interne Target; sein Quad überdeckt jeden Pixel, und was die Stages davor gezeichnet haben, ist weg. Im Plain-Modus warnt der Renderer davor, hier schaltet `nestedRenderers = false` die Warnung ab, obwohl der Modus vor dem gleichwertigen Fall einer Stage mit `postProcess` warnt. Der Guide nennt die Kombination nur als unterstützt (lineare Ausgabe) und erwähnt den Verlust nicht. Ein Spec hält das Ausbleiben der Warnung fest, eine Begründung fand sich nicht.

**Beleg:** `this.#draw.checkPipelineChildren(stages, false);`

**Empfehlung:** `nestedRenderers` auch hier auf `true` setzen (der Parameter entfällt dann), den Warntext für einen Parent mit Pipeline anpassen, Spec und »One writer per canvas« nachziehen.

</details>

<details id="cons-009">
<summary><b>CONS-009</b> Unbrauchbare Werte an der TextureFactory ablehnen statt übergehen 🤔</summary>

🧭 Konsistenz · Texturen &amp; Atlanten · Aufwand S · 📦 @spearwolf/twopoint5d · neu

**Fundstellen:** `packages/twopoint5d/src/texture/TextureFactory.ts:206`, `packages/twopoint5d/src/texture/TextureFactory.ts:266`, `packages/twopoint5d/src/texture/TextureFactory.ts:300`

AGENTS.md verlangt, dass ein unbrauchbarer Wert eines öffentlichen Aufrufs wirft, und zählt die Ausnahmen abschließend auf; die TextureFactory steht nicht darin. Der Konstruktor macht aus maxAnisotropy NaN, Infinity oder -4 ohne Meldung 0. Eine defaultOptions.anisotropy von NaN läuft durch Math.min/Math.max hindurch und landet als NaN auf der Textur. Unbekannte Klassennamen in defaultClassNames, getOptions(), create() und update() fallen ohne Meldung weg; aus JavaScript wirkt ein Tippfehler damit wie eine nicht gesetzte Klasse. Das Überspringen der Namen steht im TSDoc und in der Spec, die Behandlung der Zahlen nicht.

**Beleg:** Probe gegen src: new TextureFactory(NaN).getOptions(['anisotropy']).anisotropy → 1; new TextureFactory(16, [], {anisotropy: NaN}).getOptions([]).anisotropy → NaN; new TextureFactory(16, ['nearst']) wirft nicht.

**Empfehlung:** Zahlen im Konstruktor über assertFiniteAtLeast() prüfen (die Antwort eines Renderers bleibt tolerant), unbekannte Klassennamen mit einem TypeError ablehnen und TSDoc samt Spec anpassen; der Store filtert seine Namen schon vorher.

**🤔 Entscheidung offen:** Unbekannte Texturklassen ablehnen oder die Ausnahme in AGENTS.md aufnehmen?

1. **Ablehnen** (empfohlen): Entspricht der Hausregel; ein Tippfehler fällt sofort auf, Aufrufer mit ungeprüften Namen bekommen einen Fehler (Breaking Change).
2. **Ausnahme eintragen**: Verhalten bleibt, AGENTS.md nennt das Überspringen als erlaubt; Tippfehler bleiben unbemerkt.

**Kippt, wenn:** Ob Anwendungen der Factory bewusst fremde oder künftige Klassennamen übergeben.

</details>

<details id="cons-010">
<summary><b>CONS-010</b> Unbekannte Attribut- und Buffer-Namen in Pool-Methoden nicht stumm übergehen 🤔</summary>

🧭 Konsistenz · Vertex Objects · Aufwand S · 📦 @spearwolf/twopoint5d · neu

**Fundstellen:** `packages/twopoint5d/src/vertex-objects/VertexObjectBuffer.ts:593`, `packages/twopoint5d/src/vertex-objects/VertexObjectPool.ts:345`, `packages/twopoint5d/src/vertex-objects/VOBufferPool.ts:331`, `packages/twopoint5d/src/vertex-objects/VertexObjectBuffer.ts:724`

createFromAttributes()/copyAttributes(), touchVO(), touchBuffer() und fromBuffersData() übergehen unbekannte Namen wortlos, während Geometry#touch() und copyArray() werfen. Ein Tippfehler in createFromAttributes() lässt den Slot mit den Daten seines Vorgängers stehen (bei ausschließlich falschen Namen kommt [0, n] zurück wie bei vollem Pool). Die Hausregel in AGENTS.md (»Invalid input is refused … nothing is passed over«) sagt das Gegenteil; die TSDoc dokumentiert das Überspringen.

**Empfehlung:** Für createFromAttributes() und touchVO() unbekannte Namen mit TypeError ablehnen (vor dem ersten Schreiben), bei fromBuffersData() das dokumentierte Überspringen als Ausnahme in AGENTS.md festhalten.

**🤔 Entscheidung offen:** Unbekannte Namen ablehnen oder das Überspringen als Ausnahme festschreiben?

1. **Ablehnen** (empfohlen): Tippfehler fallen sofort auf; Breaking Change für Aufrufer, die absichtlich Obermengen übergeben.
2. **Ausnahme dokumentieren**: Verhalten bleibt, Hausregel und Code widersprechen sich nicht mehr; Tippfehler bleiben unsichtbar.

**Kippt, wenn:** Ob Konsumenten bewusst Datensätze mit überzähligen Attributen oder Buffern hineinreichen.

</details>

<details id="cons-011">
<summary><b>CONS-011</b> Offene pickAsync()-Aufrufe beim dispose() der PickRegistry sofort erledigen</summary>

🧭 Konsistenz · Pick-Targets · Aufwand S · 📦 @spearwolf/twopoint5d · neu

**Fundstellen:** `packages/twopoint5d/src/picking/PickRegistry.ts:851`, `packages/twopoint5d/src/picking/PickRegistry.ts:461`

Die Registry merkt sich offene pickAsync()-Aufrufe nicht: nach dispose() lösen sie erst auf, wenn die GPU geantwortet hat (bzw. renderer.init() fertig ist). Wird zuerst der SpritePicker disposed, lehnt der Aufruf dagegen ab, obwohl die TSDoc für die disposte Registry undefined zusagt. resource-lifecycle.md §3 verlangt, dass offene Promises Teil von dispose() enden.

**Beleg:** dispose(): nur clear() der Maps und off(this); `const found = await picker!.pick(...)`.

**Empfehlung:** Offene Aufrufe wie im SpritePicker in einem Set führen und in dispose() mit undefined auflösen.

</details>

<details id="cons-012">
<summary><b>CONS-012</b> Bereichsfehler der Feature-Optionen einheitlich als RangeError werfen</summary>

🧭 Konsistenz · Sprites, Impostors &amp; Meshes · Aufwand S · 📦 @spearwolf/twopoint5d · neu

**Fundstellen:** `packages/twopoint5d/src/sprites/features/TableFrame.ts:94`, `packages/twopoint5d/src/sprites/features/PaletteSwap.ts:62`

tableFrame({views}) und paletteSwap({colors}) werfen für eine Zahl außerhalb des Bereichs einen TypeError, bakeImpostor() und die Zahlenprüfungen in utils/ werfen dafür RangeError. Aufrufer können die beiden Fehlerarten nicht gleich behandeln.

**Beleg:** `throw new TypeError(`paletteSwap: colors must be a whole number from 1 to 64, ...`)` gegen `throw new RangeError(`${WHERE}: views must be a whole number from 4 to 24, ...`)`

**Empfehlung:** Für Zahlen außerhalb des Bereichs RangeError werfen und die @throws-Zeilen nachziehen.

</details>

<details id="res-004">
<summary><b>RES-004</b> Teardown gegen werfende <code>dispose</code>-Listener absichern</summary>

💧 Memory Leaks &amp; Ressourcen · projektweit · Aufwand S · 📦 @spearwolf/twopoint5d · neu

**Fundstellen:** `packages/twopoint5d/src/fields/SpriteField.ts:569`, `packages/twopoint5d/src/fields/ImpostorField.ts:1053`, `packages/twopoint5d/src/meshes/FeatureMeshes.ts:324`, `packages/twopoint5d/src/sprites/FeatureSprites/FeatureSprites.ts:741`

`SpriteField`, `ImpostorField`, `FeatureSprites` und `FeatureMeshes` setzen `#disposed` und feuern dann über `super.dispose()` das `dispose`-Event von three, bevor sie etwas freigeben. Wirft ein Listener, bricht der Abbau dort ab, und ein zweites `dispose()` kehrt am Flag um: Chunks, Pools, Materialien und gebackene Sheets bleiben liegen. Für die beiden Felder nachgestellt. `resource-lifecycle.md` §5 zeigt an `VOBufferGeometry` das `try/finally`, das genau das verhindert.

**Beleg:** `this.#disposed = true; this.removeFromParent(); super.dispose(); this.clear();`

**Empfehlung:** `super.dispose()` in allen vier Klassen in `try/finally` setzen und den Abbau im `finally` laufen lassen, wie in `VOBufferGeometry#dispose()`; je Klasse ein Spec mit werfendem Listener.

</details>

<details id="res-005">
<summary><b>RES-005</b> GroundShadowMap: sagen, dass ein Leser nach dispose() aus dem Material muss</summary>

💧 Memory Leaks &amp; Ressourcen · Wasser, Gras &amp; Bodenschatten · Aufwand S · 📦 @spearwolf/twopoint5d · neu

**Fundstellen:** `packages/twopoint5d/src/ground-shadows/GroundShadowMap.ts:406`, `packages/twopoint5d/src/ground-shadows/GroundShadowMap.ts:344`, `packages/twopoint5d/src/ground-shadows/groundShade.ts:27`

dispose() gibt die drei Targets frei. Zeichnet die Seite danach weiter ein Material, das shadeAt(), shadeAtPoint() oder groundShade() liest, legt three.js die Targets beim nächsten Binden neu an: updateTexture() ruft für die Textur eines nicht mehr initialisierten RenderTargets updateRenderTarget(). Der GPU-Speicher der drei Karten ist dann wieder belegt, und ein zweites dispose() der Karte kehrt am Flag zurück. Water#causticsNode() und GrassField#turfNode() weisen auf genau diese Pflicht hin, TSDoc und Guide der Schattenkarte nicht.

**Beleg:** three 0.188 `Textures.js` updateTexture(): `if ( renderTarget !== null && this.get( renderTarget ).initialized !== true ) { this.updateRenderTarget( renderTarget ); … }`; _destroyRenderTarget() löscht genau diesen Eintrag. Am three-Quelltext gelesen, nicht im Browser gemessen.

**Empfehlung:** In TSDoc von shadeAt(), shadeAtPoint(), groundShade() und dispose() sowie im Guide festhalten, dass die Knoten vor dem dispose() aus den Materialien zu nehmen sind, wortgleich zu Water und GrassField.

</details>

<details id="res-006">
<summary><b>RES-006</b> Water: Spiegel-Target einer nicht mehr benutzten Kamera freigeben</summary>

💧 Memory Leaks &amp; Ressourcen · Wasser, Gras &amp; Bodenschatten · Aufwand S · 📦 @spearwolf/twopoint5d · neu

**Fundstelle:** `packages/twopoint5d/src/water/Water.ts:599`

three's ReflectorBaseNode hält je Kamera, durch die das Wasser gezeichnet wurde, ein eigenes RenderTarget in einer Map mit starkem Schlüssel (der virtuellen Kamera) und gibt sie erst bei dispose() frei. Eine Seite, die über einem bleibenden Wasser immer wieder neue PerspectiveCameras einsetzt, etwa je Zwischensequenz, sammelt so je Kamera ein HalfFloat-Target samt Tiefenpuffer an, bei 1920 × 1080 und scale 0.5 rund 4 MB allein für die Farbe. Weder TSDoc noch Guide nennen das.

**Beleg:** three 0.188 `ReflectorNode.js`: `this.renderTargets = new Map();`, getRenderTarget(): `this.renderTargets.set( camera, renderTarget )`; ein delete gibt es nicht. Water greift nur über #mirror.dispose() ein.

**Empfehlung:** Im Guide-Abschnitt zu den Kosten des Wassers festhalten, dass jede Kamera ein Spiegelbild behält und Kameras wiederzuverwenden sind. Reicht das nicht, im Wrapper von updateBefore() Targets lange nicht benutzter Kameras freigeben.

</details>

<details id="res-007">
<summary><b>RES-007</b> GroundShadowMap#addMesh(): auf das dispose-Ereignis des Mesh hören</summary>

💧 Memory Leaks &amp; Ressourcen · Wasser, Gras &amp; Bodenschatten · Aufwand S · 📦 @spearwolf/twopoint5d · neu

**Fundstelle:** `packages/twopoint5d/src/ground-shadows/GroundShadowMap.ts:288`

Die Karte baut auf jedem übergebenen Mesh einen Proxy, hört aber nicht auf dessen dispose-Ereignis. Nach mesh.dispose() bleibt der Schatten liegen, und die Karte hält Mesh und Geometrie, bis jemand removeMesh() ruft; eine freigegebene Geometrie wird beim nächsten Zeichnen erneut hochgeladen. resource-lifecycle.md §1 verlangt, dass das auf einer geliehenen Ressource Gebaute mit ihr geht, SpritePicker und add(field) halten sich daran.

**Beleg:** Nachgestellt: nach m.dispose(), m.geometry.dispose() und removeFromParent() zeichnet das nächste update() den Proxy weiter (1 Kind in der Szene der Karte).

**Empfehlung:** In addMesh() einen dispose-Listener am Mesh anmelden, der removeMesh() ruft, ihn in removeMesh() und dispose() wieder abmelden und das im TSDoc zusagen wie bei add().

</details>

<details id="res-008">
<summary><b>RES-008</b> Bereits disposed Geometrie und Material im <code>FeatureSprites</code>-Konstruktor abweisen</summary>

💧 Memory Leaks &amp; Ressourcen · Sprites, Impostors &amp; Meshes · Aufwand S · 📦 @spearwolf/twopoint5d · neu

**Fundstellen:** `packages/twopoint5d/src/sprites/FeatureSprites/FeatureSprites.ts:190`, `packages/twopoint5d/src/sprites/FeatureSprites/FeatureSprites.ts:206`

`resolveParts()` prüft Klasse und Kind, aber nicht, ob eine übergebene `geometry`/`material` schon disposed ist. Das widerspricht der bindenden Regel in `resource-lifecycle.md` §3. Es entsteht ein Mesh, das nichts zeichnet; `createSprite()` meldet dazu irreführend »the pool is full — all N sprites are in use«.

**Beleg:** Skript gegen `dist/lib`: Geometrie disposed, dann `new FeatureSprites(kind, {geometry})` wird angenommen, `createSprite()` → `undefined` mit der Pool-voll-Warnung.

**Empfehlung:** In `resolveParts()` eine disposed Geometrie (`instancedPool.isDisposed`) und ein disposed Material (dafür ein internes Flag am Material) mit einem `TypeError` abweisen.

</details>

<details id="res-009">
<summary><b>RES-009</b> Komponierte Pass-Nodes beim Verlassen des komponierten Modus loslassen</summary>

💧 Memory Leaks &amp; Ressourcen · Stages &amp; Render-Pipeline · Aufwand S · 📦 @spearwolf/twopoint5d · neu

**Fundstellen:** `packages/twopoint5d/src/stage/StageRenderer.ts:795`, `packages/twopoint5d/src/stage/StageRendererComposition.ts:78`

`StageRendererComposition#composedPasses` wird nur beim nächsten Rebuild ersetzt oder in `dispose()` geleert. Verlässt ein langlebiger Renderer den komponierten Modus, oder geht seine letzte Stage, kommt kein Rebuild mehr: das Array hält die alten `PassNode`s und über sie Szene und Kamera auch bereits entsorgter Stages, bis wieder komponiert oder der Renderer entsorgt wird. Die Menge ist auf die letzte Komposition begrenzt und wächst nicht.

**Beleg:** `forgetPasses()` hat genau einen Aufrufer: StageRenderer.ts:1077 in `dispose()`

**Empfehlung:** `forgetPasses()` in `#modeInputChanged()` aufrufen, wenn der komponierte Modus verlassen wird, und im Zweig `stages.length === 0` von `draw()`; `#outputDirty` ist in beiden Fällen schon gesetzt.

</details>

<details id="res-010">
<summary><b>RES-010</b> Display: eigenen Container auch bei unbrauchbarem createRenderer-Ergebnis aus dem Host nehmen</summary>

💧 Memory Leaks &amp; Ressourcen · Display &amp; Frame-Loop · Aufwand S · 📦 @spearwolf/twopoint5d · neu

**Fundstellen:** `packages/twopoint5d/src/display/Display.ts:851`, `packages/twopoint5d/src/display/Display.ts:811`

Das erste `try` deckt nur den Aufruf von `makeRenderer()` ab, das zweite beginnt erst nach `renderer.init()` und dem Bau der `FrameLoop`. Gibt `createRenderer` etwas anderes als einen Renderer zurück – naheliegend eine `async`-Funktion, also ein Promise –, wirft der Konstruktor `TypeError: renderer.init is not a function`, und der eingefügte Container samt Canvas bleibt im Host stehen. Bei jedem weiteren Versuch kommt einer hinzu. Die Meldung nennt weder den Konstruktor noch die Option, und `resource-lifecycle.md` §1 sagt zu, dass ein werfender Konstruktor nichts zurücklässt. TypeScript-Aufrufer schützt der Typ, JavaScript-Aufrufer nichts.

**Beleg:** `const canvasTaken = waitForCanvas(renderer.domElement); this.#waitForRenderer = … renderer.init();` außerhalb beider `try`; Skriptausgabe: Host enthält danach `<div class="twopoint5d-container-…"><canvas …>`

**Empfehlung:** Das Ergebnis von `makeRenderer()` noch im ersten `try` mit `isWebGPURenderer()` prüfen und sonst einen `TypeError` der Form `new Display(): createRenderer must return a WebGPURenderer, got …` werfen; das vorhandene `catch` räumt den Container dann ab.

</details>

<details id="res-011">
<summary><b>RES-011</b> ImpostorField#dispose(): Listener und Änderungslisten loslassen</summary>

💧 Memory Leaks &amp; Ressourcen · Fields · Aufwand S · 📦 @spearwolf/twopoint5d · neu

**Fundstellen:** `packages/twopoint5d/src/fields/ImpostorField.ts:1049`, `packages/twopoint5d/src/fields/ImpostorField.ts:947`

ImpostorField ist eventized, dispose() ruft aber kein off(this); nachgemessen bleibt die Zahl der Subscriptions vor und nach dispose() gleich. Die Checkliste in resource-lifecycle.md (§4 und §6 Punkt 3) verlangt es, die übrigen eventized Klassen mit dispose() halten sich daran. Außerdem schreibt clear() innerhalb von dispose() jeden Handle in #freed, das nur #report() leert, und update() kehrt nach dispose() sofort zurück: Ein festgehaltenes Feld oder ein einzelner Handle, der das Feld über seine Klasse hält, hält damit alle Handles samt ihren letzten Werten und die Listener.

**Beleg:** `super.dispose(); this.clear(); for (const species of this.#speciesList) {…}` — kein off(this), #planted/#freed/#moved/#hidden bleiben gefüllt

**Empfehlung:** Am Ende von dispose() off(this) rufen und die vier Änderungslisten, #uniformValues und #bindings leeren; einen Test auf getSubscriptionCount() ergänzen.

</details>

<details id="test-001">
<summary><b>TEST-001</b> Coverage-Liste des Lookbooks an die Specs binden</summary>

🧪 Testabdeckung &amp; Teststrategie · projektweit · Aufwand S · 📦 lookbook · neu

**Fundstelle:** `apps/lookbook/vitest.config.ts:33`

Die gemessenen Module sind von Hand aufgezählt, und nichts hält die Liste vollständig. Mehrere Module mit eigener Spec fehlen (creatureMood, llmsTxt, agentCommands, tall-grass/Controls, gale-wood/folkSchedule, lane, places, trunks, shieldmaiden-ride/Finds); ein Rückgang ihrer Abdeckung lässt das Gate grün.

**Beleg:** Abgleich `src/**/*.spec.ts` gegen `coverage.include`: 9 Module mit gleichnamiger Spec nicht gelistet.

**Empfehlung:** Die fehlenden Module eintragen, Schwellen neu messen und wie bei scripts/coverage/libraryCoverageThresholds.test.mjs einen Spec ergänzen, der für jede `X.spec.ts` mit `X.ts` den Eintrag (oder eine begründete Ausnahme) verlangt.

</details>

<details id="test-002">
<summary><b>TEST-002</b> Tautologische Assertion nach dispose() in Water.spec ersetzen</summary>

🧪 Testabdeckung &amp; Teststrategie · projektweit · Aufwand S · 📦 @spearwolf/twopoint5d · neu

**Fundstelle:** `packages/twopoint5d/src/water/Water.spec.ts:578`

Der Test vergleicht water.height(0, 0) mit sich selbst und prüft damit nur, dass der Wert endlich ist, nicht dass setWind()/setLook() nach dispose() wirkungslos bleiben.

**Beleg:** `expect(water.height(0, 0)).toBeCloseTo(water.height(0, 0));`

**Empfehlung:** Die Höhe vor setWind()/setLook() merken und danach damit vergleichen.

</details>

<details id="test-003">
<summary><b>TEST-003</b> Debug-Modus eines Watch-Laufs: die Firefox-Seite immer im sichtbaren Browser öffnen</summary>

🧪 Testabdeckung &amp; Teststrategie · projektweit · Aufwand S · 📦 twopoint5d-testing · neu

**Fundstellen:** `packages/twopoint5d-testing/web-test-runner.config.js:55`, `packages/twopoint5d-testing/web-test-runner.config.js:33`

onePagePerBrowser() gibt jeder gleichzeitigen Firefox-Seite einen eigenen Prozess und nimmt einen Browser erst wieder, wenn sein Context geschlossen ist. Im Debug-Modus eines Watch-Laufs schließt der Launcher den Context nie. Ab dem zweiten Debuggen in derselben Sitzung landet die Seite deshalb in einem unsichtbaren Browser. Kein Script des Repos startet einen Watch-Lauf, das Gate ist nicht betroffen; der Kommentar über den Pools nennt den sichtbaren Browser ohne diese Einschränkung. Aufgefallen in Remediation-Lauf vom 2026-12-29.

**Beleg:** Urteil des Reviewers zum Umbau von `createBrowserContext` für Firefox (e6a59451), am Code gelesen.

**Empfehlung:** Im Debug-Browser jede Seite ohne Pool öffnen, also `browser.newContext()` direkt zurückgeben, und den Kommentar daran anpassen.

</details>

<details id="type-001">
<summary><b>TYPE-001</b> Test- und Build-Konfigurationen typprüfen</summary>

🏷️ Typsicherheit (TS) · projektweit · Aufwand S · 📦 @spearwolf/twopoint5d · neu

**Fundstellen:** `packages/twopoint5d/tsconfig.json:2`, `packages/twopoint5d-testing/tsconfig.json:15`, `packages/twopoint5d/vite.config.ts:1`, `packages/twopoint5d-testing/web-test-runner.config.js:1`

vite.config.ts der Library liegt außerhalb von `include: ["src"]`, web-test-runner.config.js außerhalb von `include: ["test"]`. Beide tragen Typen bzw. JSDoc, die kein Lauf prüft; ein falsch geschriebener Optionsschlüssel (etwa bei Coverage-Schwellen oder Launchern) bleibt still wirkungslos.

**Empfehlung:** Beide Dateien in die Typecheck-Konfigurationen (tsconfig.typecheck.json mit angepasstem rootDir bzw. tsconfig.json des Testpakets mit Node-Typen) und in die Nx-Inputs aufnehmen.

</details>

### ❓ Offene Frage (4)

<details id="q-001">
<summary><b>Q-001</b> Sollen <code>Display.CssRulesPrefixFullscreen</code> und <code>resize-to="fullscreen"</code> jetzt weg?</summary>

Der Anhang begründet ihr Bleiben mit »fällt mit dem nächsten Breaking Release«; seither ist 0.29.0 mit einem **BREAKING** im Changelog erschienen (`packages/twopoint5d/CHANGELOG.md:91`), und beide stehen noch (`Display.ts:290`, `DisplaySizer.ts:26`). Zurück ins Backlog oder eine neue Frist?

</details>

<details id="q-002">
<summary><b>Q-002</b> Soll ein verschachtelter Renderer mit eigener Pipeline unter einem Whole-Picture-Parent absichtlich ohne Warnung bleiben?</summary>

`StageRenderer.spec.ts` hält das Ausbleiben fest (»does not warn in the whole-picture mode«), eine Begründung steht weder im Code noch im Guide. Davon hängt ab, ob der Befund zur fehlenden Warnung ein Fix oder eine Zeile im Guide ist.

</details>

<details id="q-003">
<summary><b>Q-003</b> Stimmt die Beleuchtung gespiegelter Modellteile mit Tangenten?</summary>

`bakedCopy()` (`packages/twopoint5d/src/meshes/resolveParts.ts:117`) dreht bei negativer Determinante die Wicklung, lässt `tangent.w` aber stehen. Ob das gegenüber dem ungebackenen three-Mesh sichtbar abweicht, zeigt nur ein Browservergleich mit Normal-Map.

</details>

<details id="q-004">
<summary><b>Q-004</b> Soll der Code der Site künftig zum Prüfumfang zählen?</summary>

Die Demos und Seiten unter `apps/lookbook/src` sind auf rund 82 kLOC gewachsen und seit dem Vorlauf ausgenommen, bis auf die Stage-Demos. Mit twopoint5d.dev werden sie öffentlich, und Agenten lesen sie als Vorlage; ein eigener Lauf darüber wäre möglich, der Score wäre dann nicht mehr mit diesem vergleichbar.

</details>

### ✨ Optimierung (9)

<details id="bug-031">
<summary><b>BUG-031</b> ParticleEmitter: kleine Seeds vor dem ersten Zug streuen</summary>

🐞 Bugs &amp; Korrektheitsrisiken · Partikel · Aufwand S · 📦 @spearwolf/twopoint5d · neu

**Fundstelle:** `packages/twopoint5d/src/particles/ParticleEmitter.ts:190`

Der Seed wird unverändert zum Zustand von xorshift32. Bei kleinen Seeds, wie man sie für Tests und Replays wählt, sind die ersten beiden Züge fast 0: das erste Partikel von Seed 1 bis 4 wird immer in derselben Ecke der area geboren.

**Beleg:** Mit area [1, 1, 1]: Seed 1 → (−1.000, −0.969, …), Seed 2 → (−1.000, −0.937, …), Seed 3 → (−1.000, −0.906, …), Seed 4 → (−0.999, −0.875, …).

**Empfehlung:** Den Seed einmal durch eine Mischfunktion schicken, etwa die aus scatter/hash.ts, und den Zustand 0 weiter abfangen. Das ändert die Bilder bestehender Seeds und gehört deshalb in den Changelog.

</details>

<details id="perf-003">
<summary><b>PERF-003</b> Gebundene Uniform bei geteiltem Material nur einmal je Frame schreiben</summary>

⚡ Performance · Fields · Aufwand M · 📦 @spearwolf/twopoint5d · neu

**Fundstellen:** `packages/twopoint5d/src/fields/SpriteField.ts:613`, `packages/twopoint5d/src/fields/SpriteField.ts:685`

Ohne passes teilen sich alle Chunks ein Material, bindUniform() bindet die Quelle trotzdem an jeden Chunk. Jedes update() invertiert je Chunk eine Matrix und ruft die Quelle auf, um denselben Uniform-Knoten zu überschreiben. Gemessen in Node mit 900 Chunks: 900 Aufrufe einer Quelle je update(), 0,51 statt 0,28 ms. setUniform() vermeidet genau das schon über this.#material.

**Beleg:** `for (let i = 0; i < chunks.length; i++) chunks[i]!.sprites.bindUniform(name, source);`

**Empfehlung:** Mit geteiltem Material die Bindungen einmal je update() im Raum des Felds schreiben und die Chunks auslassen; das schließt zugleich die Lücke zwischen Referenz und Chunks, wenn derselbe Weg mit passes in die Referenz schreibt.

</details>

<details id="perf-004">
<summary><b>PERF-004</b> Innere ScatterJobs nur x und z der Nachbarplätze berechnen lassen</summary>

⚡ Performance · Boden, Streuung &amp; Wind · Aufwand S · 📦 @spearwolf/twopoint5d · neu

**Fundstellen:** `packages/twopoint5d/src/scatter/ScatterJob.ts:430`, `packages/twopoint5d/src/scatter/ScatterJob.ts:344`, `packages/twopoint5d/src/scatter/Scatter.ts:403`

Für avoid/around baut der innere Job je Platz ein volles ScatterPlace (Art, groveCell, heightAt, Skalierung), nearPlaces() liest davon nur x und z. heightAt ist Seitencode, oft mehroktaviges Rauschen, und läuft so je Quadrat zusätzlich für jeden Nachbarplatz; findPlace() tut über placesWithin() dasselbe.

**Empfehlung:** Inneren Jobs ein Flag mitgeben, mit dem thinRow() nur {x, z} sammelt und placeOf() überspringt.

</details>

<details id="perf-005">
<summary><b>PERF-005</b> Während <code>delay</code> einer Transition on-demand nicht zeichnen</summary>

⚡ Performance · Stage-Director &amp; Masken · Aufwand S · 📦 @spearwolf/twopoint5d · neu

**Fundstelle:** `packages/twopoint5d/src/stage/StageDirector.ts:1130`

#isRunning() zählt auch Transitions im Zustand 'pending'. Eine Transition mit delay zeichnet deshalb im on-demand-Modus jeden Frame der Wartezeit, obwohl progress auf 0 steht und sich an der Komposition nichts ändert. Nachgestellt: 40 von 40 Frames innerhalb eines delay von 5 s gezeichnet. Die Doku sagt Draws nur für eine laufende Transition zu.

**Beleg:** `if (slots[i]!.run) return true;`

**Empfehlung:** Nur Runs zählen, deren Transition nicht mehr 'pending' ist; den Frame des Starts und die Stack-Änderung selbst weiter zeichnen. Der Frame, in dem die Transition von 'pending' nach 'running' wechselt, muss mitgezählt werden, da busy vor updateFrame() gelesen wird.

</details>

<details id="perf-006">
<summary><b>PERF-006</b> FieldSquares: ein Quadrat auch aus einem geteilten Chunk in einem Stück freigeben</summary>

⚡ Performance · Fields · Aufwand M · 📦 @spearwolf/twopoint5d · neu

**Fundstellen:** `packages/twopoint5d/src/fields/SpriteField.ts:861`, `packages/twopoint5d/src/fields/FieldSquares.ts:729`

Teilt ein Quadrat seinen Chunk mit anderen Sprites, gibt `#freeAll()` es Sprite für Sprite frei, außerhalb des `PlantingBudget`. Laut Issue gemessen: zehn Quadrate zu 1500 Sprites kosten so 10,3 statt 2,2 ms. Bereits als [Issue #83](https://github.com/spearwolf/twopoint5d/issues/83) festgehalten.

**Empfehlung:** Die letzten Werte der freigegebenen Sprites je Chunk einmal lesen und teilen wie in `#retireChunk()`, die Lücken in einem Durchgang schließen und vorher wie nachher messen.

</details>

<details id="read-001">
<summary><b>READ-001</b> Fokus und Suche nach dem nächsten Quadrat von FieldSquares und ObjectSquares teilen</summary>

📖 Lesbarkeit &amp; Clean Code · Fields · Aufwand M · 📦 @spearwolf/twopoint5d · neu

**Fundstellen:** `packages/twopoint5d/src/fields/FieldSquares.ts:570`, `packages/twopoint5d/src/fields/FieldSquares.ts:445`, `packages/twopoint5d/src/fields/ObjectSquares.ts:355`, `packages/twopoint5d/src/fields/ObjectSquares.ts:275`

Beide Factories halten #focused, #focusX und #focusZ, prüfen setFocus() gleich, legen die Box um alle gehaltenen Quadrate und suchen linear das nächste wartende, einmal in verdoppelten Rasterkoordinaten und einmal in Welteinheiten. Eine Änderung an der Reihenfolge muss an zwei Stellen gleich ausfallen.

**Empfehlung:** Fokus, Mitte und Nächstensuche in einen internen Helfer des Moduls ziehen, den beide Klassen halten; die Allokationsfreiheit des Pfads dabei über hot-path-allocations.spec.ts absichern.

</details>

<details id="read-002">
<summary><b>READ-002</b> ImpostorField in Uniform-Verteilung, plantFrom() und Near-Hand-over aufteilen</summary>

📖 Lesbarkeit &amp; Clean Code · Fields · Aufwand M · 📦 @spearwolf/twopoint5d · neu

**Fundstelle:** `packages/twopoint5d/src/fields/ImpostorField.ts:346`

Die Datei hat 1629 Zeilen, die Klasse allein rund 1280. Sie trägt Species-Verwaltung, Uniforms und Bindungen je Form samt Aufzeichnung für spätere Species, plantFrom() mit Bake und gekippten Kopien, Picking, Near-Hand-over mit Attributkopie und Change-Events. NearPick, ObjectCache, copiesOf und pickParts sind bereits ausgelagert, die Uniform-Aufzeichnung (Zeilen 1063–1175) und die plantFrom()-Prüfungen (1177–1263) hängen kaum am übrigen Zustand.

**Empfehlung:** Zuerst die Uniform-Aufzeichnung mit #formsOf, #assertValue, #assertSource und #replay in eine interne Klasse ziehen, danach die Prüfungen von plantFrom() neben copiesOf.ts; ohne Änderung der öffentlichen API.

</details>

<details id="read-003">
<summary><b>READ-003</b> Sichern und Zurückgeben des Renderer-Zustands in einen Helfer ziehen</summary>

📖 Lesbarkeit &amp; Clean Code · projektweit · Aufwand M · 📦 @spearwolf/twopoint5d · neu

**Fundstellen:** `packages/twopoint5d/src/ground-shadows/GroundShadowMap.ts:521`, `packages/twopoint5d/src/ground-tracks/GroundTracks.ts:518`, `packages/twopoint5d/src/sprites/SpritePicker.ts:548`, `packages/twopoint5d/src/sprites/impostor/bakeImpostor.ts:200`, `packages/twopoint5d/src/stage/DirectorShapeCache.ts:477`

Fünf Klassen sichern Target und Clear-State des Renderers um ihr Zeichnen herum, jede in anderem Umfang. Der Befund zu den Pass-Nodes im komponierten Modus zeigt, was passiert, wenn eine Stelle es vergisst. Bereits als [Issue #82](https://github.com/spearwolf/twopoint5d/issues/82) festgehalten.

**Empfehlung:** Einen allokationsfreien Helfer in `src/utils/` bauen, der Target, Clear-Color, Alpha und `autoClear` sichert und in `finally` zurückgibt, und die Stellen darauf umstellen.

</details>

<details id="read-004">
<summary><b>READ-004</b> <code>StageRendererInternals</code> aus dem Target-Modul lösen</summary>

📖 Lesbarkeit &amp; Clean Code · Stages &amp; Render-Pipeline · Aufwand S · 📦 @spearwolf/twopoint5d · neu

**Fundstelle:** `packages/twopoint5d/src/stage/StageRendererTargets.ts:21`

Vier der fünf Funktionen von `StageRendererInternals` (`frameFromHost`, `restartFromHost`, `watchHost`, `guardParent`) betreffen den Host-Link, nicht die Render-Targets. `StageRendererHostLink.ts` importiert deshalb das Target-Modul, und der Kopfkommentar des Moduls beschreibt nur einen Teil dessen, was darin steht.

**Empfehlung:** `StageRendererInternals` in ein eigenes internes Modul legen; Verhalten und Signaturen bleiben.

</details>

<details>
<summary><b>🔬 Methodik</b></summary>

Zehn Code-Slices und ein Harness-Slice, je von einem eigenen Prüfer gelesen. **Vollständig gelesen** ist aller seit dem 2026-12-11 neue Code der Library (`fields`, `terrain`, `scatter`, `ground-tracks`, `wind`, `water`, `grass`, `ground-shadows`, `meshes`, Impostors, Sprite-Features) sowie `sprites`, `particles`, `picking` und `utils`. **In Auswahl gelesen**, nach Größe und Dichte von Lebenszyklus- und Async-Code: `stage` samt Director, `texture`, `display`, `vertex-objects` und `map2d`. **Nicht gelesen** sind `stage-art`, `text`, `controls`, der `CameraRig`, Teile von `map2d` und `vertex-objects` sowie der Großteil von `scripts/`; dieser Code ist seit dem Vorlauf, der ihn vollständig las, fast unverändert.

Der Harness-Slice umfasste Workflows, Manifeste, Configs, elf Skripte und zehn Testdateien.

Ausgeführt: `pnpm audit` (0 offene Meldungen, 1 begründet ignoriert), `pnpm outdated -r` (nur `@fontsource/*` 5 → 6 im Lookbook und `@types/node` 24 → 26), Importgraph der Library (keine Zyklen), Branch Protection von `main` per `gh`. Build, Tests und `pnpm run ci` liefen nicht. Viele Befunde sind mit kleinen Skripten gegen das vorhandene `dist/` oder in Chromium und WebKit nachgestellt; wo nur am Quelltext gelesen oder gerechnet wurde, steht es am Finding.

```text
Abzüge: critical 10 · high 5 · medium 2 · low 0.5 · info 0
Code & Laufzeit:  100 / (1 + ρ / 8)   mit ρ = Abzüge je gelesener kLOC
Projekt-Harness:  100 / (1 + Abzüge / 60)
Offenes critical: Domain höchstens 49
Gesamt:           √(Code · Harness)
```

- Neue Findings nach Herkunft: 35 in schon zuvor gelesenen Dateien (Code), 28 in erstmals gelesenen Dateien (Prüftiefe).
- Anhang geprüft: 21 Punkte, 20 bleiben, einer davon mit neuer Stelle. Abgeräumt ist DOC-004 (»Die Lookbook wird nirgends deployt«), weil `.github/workflows/pages.yml` die Site inzwischen deployen soll. Der erste Lauf des Workflows am 2026-12-29 ist gescheitert: GitHub Pages ist im Repo noch nicht eingeschaltet, ein offener Schritt des Maintainers in `docs/release-fahrplan.md`.
- Folgelauf zum Audit vom 2026-12-10, dessen Backlog der Remediation-Lauf vom selben Tag geschlossen hat. Seit dessen Abschluss 439 Commits bis `ce913e9b`: die Bausteine der offenen Landschaft, Feature-Meshes, die Site und ihre Demos.
- Neue Features `fields`, `ground` und `landscape`; `sprites` umfasst jetzt auch `meshes/`. Alle übrigen IDs bleiben, auch die der nicht gelesenen Bereiche.
- Gleiche Ausschlüsse wie im Vorlauf. Der Nenner wuchs von 77 759 auf 98 926 Zeilen; weil das über 60 kLOC liegt, wurde ausgewählt statt alles gelesen.
- Über Slices hinweg zusammengeführt: der Teardown gegen werfende `dispose`-Listener (Felder, Sprites, Meshes), sieben Notizen zu ungeprüften Eingaben aus vier Slices und zwei zu unlesbaren Fehlermeldungen. Eine von mittel auf niedrig gesetzt: die entsorgte Geometrie im Konstruktor von `FeatureSprites`, weil sie Fehlbedienung voraussetzt.
- Die drei hohen Befunde sind am Quelltext gegengelesen. Vier Punkte standen schon als GitHub-Issues #80 bis #83 offen; sie sind hier aufgenommen, damit das Backlog vollständig ist, und verweisen auf ihr Issue.
- Die Fix-Bilanz ist heuristisch über `git blame` der Hauptfundstelle: Kein Befund geht auf einen Fix des Laufs vom 2026-12-10 zurück; die fünf Treffer auf seine Commits sind verschobener oder umgebauter Code, dessen Verhalten schon vorher so war.
- Nachgeführt nach dem Remediation-Lauf vom 2026-12-29: 4 Commits (379e7b37 bis e6a59451) schließen alle 21 Befunde mit Schweregrad hoch oder mittel aus Korrektheit, Performance und Ressourcen, jeder mit Reviewer-Urteil und Fundstelle belegt. Mangels Beleg blieb keiner offen. API-001, ASYNC-001 und BUILD-001 sowie alles mit niedrigem Schweregrad lagen außerhalb des Scopes. Der Code wurde seit dem Audit nicht neu geprüft; Zeilenangaben offener Befunde können sich verschoben haben.

</details>

<details>
<summary><b>💤 Akzeptierte und zurückgestellte Punkte (20)</b></summary>

Diese Punkte ruhen auf ausdrücklichen Wunsch. Sie zählen nicht im Score und lassen sich jederzeit wieder ins Backlog holen. Jeder Audit-Lauf prüft sie neu; was nicht mehr zutrifft, fällt heraus.

- **defaultTextureClasses lässt sich beim Re-Parse nicht leeren** (Bugs & Korrektheitsrisiken, `packages/twopoint5d/src/texture/TextureStore.ts`, 14.05.2026): Bewusst so belassen — seit dem Signal-Umbau (API-022) per store.defaultTextureClasses = [] direkt leerbar.
- **renderOrder akzeptiert nur einen String, kein String-Array** (Öffentliche API, `packages/twopoint5d/src/stage/StageRenderer.ts`, 14.05.2026): Bewusst nicht umgesetzt — der kommaseparierte String bleibt das dokumentierte Format.
- **isWebGLRenderer-Import lebt weiter, obwohl der Pfad wirft** (Öffentliche API, `packages/twopoint5d/src/stage/StageRenderer.ts`, 14.05.2026): Zurückgestellt: der Import fällt nach dem nächsten Major, sobald keine WebGL-Konsumenten mehr existieren.
- **TileSet.firstId beginnt bei 1, TextureAtlas-frameId bei 0** (Developer Experience, `packages/twopoint5d/src/texture/TileSet.ts, TextureAtlas.ts`, 14.05.2026): Bewusst so belassen — beides dokumentiert; geplant sind nur wechselseitige TSDoc-Verweise.
- **parse() emittiert OnReady auch bei leerer items-Liste** (Konsistenz, `packages/twopoint5d/src/texture/TextureStore.ts`, 14.05.2026): Bewusst so belassen, vom Autor bestätigt — whenResource(id) ist der Weg für konkrete Einträge.
- **TextureStore akzeptiert nur einen WebGPURenderer** (Konsistenz, `packages/twopoint5d/src/texture/TextureStore.ts`, 14.05.2026): Bewusst so belassen — die Bibliothek baut auf three/webgpu, die restriktive Typisierung ist Absicht.
- **Der Lookbook-Dev-Server lauscht auf allen Interfaces und akzeptiert jeden Host-Header** (Sicherheit, `apps/lookbook/astro.config.mjs:28-31`, 19.09.2026): Vom Autor als bekannt akzeptiert — wont fix, wird nicht weiter verfolgt und nicht mehr gemeldet.
- **Magic Numbers in den Lookbook-Beispielen** (Developer Experience, `apps/lookbook/src/demos/`, 19.09.2026): Vom Autor als bekannt akzeptiert — wont fix, wird nicht weiter verfolgt und nicht mehr gemeldet.
- **ChunkQuadTreeNode ist exportiert, hat aber keinen Produktions-Konsumenten** (Implementierungsstand, `packages/twopoint5d/src/map2d/chunk-quad-tree/`, 19.09.2026): Vom Autor als bekannt akzeptiert — wont fix, wird nicht weiter verfolgt und nicht mehr gemeldet.
- **`renderFrame()` bei pausiertem `Display` liefert `deltaTime` 0** (Öffentliche API, `packages/twopoint5d/src/display/Display.ts:1221`, 25.10.2026): Vom Autor bestätigt: Render-on-Demand bei Pause ist gewollt und in der TSDoc von `renderFrame()` und in `docs/display.md` beschrieben. Ein künstliches Delta würde `FixedFrameLoop` und `frame-pacing` verfälschen.
- **`getContentAreaSize()` wird von der Library selbst nicht genutzt** (Öffentliche API, `packages/twopoint5d/src/display/styleUtils.ts:58`, 25.10.2026): Vom Autor bestätigt: bleibt öffentliche API — exportiert, mit TSDoc, getestet und im CHANGELOG zugesagt; kein `@deprecated`.
- **`anchorPosition` gilt nicht in den Projektions-Specs** (Öffentliche API, `packages/twopoint5d/src/stage/fitIntoRectangle.ts:44`, 25.10.2026): Vom Autor bestätigt: `anchorPosition` gehört zu `fitIntoRectangle()` und `calculateAnchorOffset()`; die Projektionen nehmen `ProjectionFitSpecs` ohne das Feld. Ein Anker in den Projektionen ist nicht geplant.
- **`canvas.width`/`canvas.height` eines an `Canvas2DStage` übergebenen Canvas direkt ändern** (Öffentliche API, `packages/twopoint5d/src/stage/Canvas2DStage.ts:98`, 25.10.2026): Vom Autor bestätigt: unterstützter Weg neben `setCanvasSize()` — das nächste `render()` zieht Sprite, Projektion und Textur nach; dokumentiert und getestet.
- **`OnStageUpdateFrame` von `Stage2D` geht über `emit()` statt `emitStrict()`** (Konsistenz, `packages/twopoint5d/src/stage/Stage2D.ts:602, :614`, 25.10.2026): Vom Autor bestätigt: bewusste Hot-Path-Entscheidung für das Event jedes Frames; Kamera-, Szenen-, Resize-, First-Frame- und Dispose-Events gehen über `emitStrict()`. Begründet in der TSDoc und in `packages/twopoint5d/docs/stages.md`.
- **Atlas ohne `meta.image`, dessen `overrideImageUrl` wieder geleert wird** (Bugs & Korrektheitsrisiken, `packages/twopoint5d/src/texture/AtlasTextureResource.ts:394`, 25.10.2026): Vom Autor bestätigt: Textur, Koordinaten und das veröffentlichte `atlasJson` werden zurückgenommen, ein `error`-Event geht raus. Das gefetchte Json bleibt bewusst in `#fetchedAtlasJson` stehen, damit ein später geleerter Override wieder das Bild des Jsons zeigt; TSDoc, Spec, Code und CHANGELOG sagen dasselbe.
- **`CameraBasedVisibility` mit gekippter oder senkrechter Matrix des Map-Nodes** (Bugs & Korrektheitsrisiken, `packages/twopoint5d/src/map2d/NearestFirstTileSearch.ts:356`, 25.10.2026): Vom Autor bestätigt: gekippte, senkrechte und umgedrehte Kartenebenen sind unterstützt und getestet. Drehungen, die keine Vierteldrehung um eine Weltachse sind, und Scherung bleiben die in der TSDoc von `#searchCanStop` beschriebenen Grenzen; sie wirken nur bei erreichtem `maxVisibleTiles`.
- **Gpu-Speicher abgehängter Routen bleibt bis dispose() der Geometrie gebunden** (Memory Leaks & Ressourcen, `packages/twopoint5d/src/vertex-objects/InstancedVOBufferGeometry.ts:372`, 18.11.2026): Vom Autor bestätigt: bewusste, im JSDoc beschriebene Grenze — three gibt die Gpu-Buffer eines Attributs nur über das Dispose-Event der Geometrie frei; wer Pools unter immer neuen Attributnamen an- und abhängt, baut eine neue Geometrie.
- **Ungültige Layout-Maße von `Display` und `fitIntoRectangle()` fallen auf ihren Default zurück, statt zu werfen** (Konsistenz, `packages/twopoint5d/src/display/Display.ts (pixelZoom, maxPixelRatio, maxPixels, resolutionScale, maxDeltaTime), packages/twopoint5d/src/stage/fitIntoRectangle.ts, AGENTS.md:154`, 18.11.2026): Vom Autor bestätigt: Maße, die je Frame aus dem Layout gerechnet werden können (resizeTo-Callback), sollen einen Frame nicht abreißen; die Ausnahme von der Eingabeprüfung steht als Regel in AGENTS.md und in der TSDoc.
- **`Display.CssRulesPrefixFullscreen` und `resize-to="fullscreen"` bleiben als veraltet bestehen** (Implementierungsstand, `packages/twopoint5d/src/display/Display.ts:294, packages/twopoint5d/src/display/DisplaySizer.ts:26`, 18.11.2026): Vom Autor bestätigt: erst seit 0.25.0 veraltet; 0.26.0 entfernt nur, was vor 0.25.0 veraltet war. Beides fällt mit dem nächsten Breaking Release.
- **`InstancedVOBufferGeometry#attachInstancedPool()` nimmt einen Pool mit abweichender Capacity an** (Öffentliche API, `packages/twopoint5d/src/vertex-objects/InstancedVOBufferGeometry.ts (attachInstancedPool)`, 18.11.2026): Vom Autor bestätigt: gewollt — ein angehängter Pool trägt seine Capacity selbst; die TSDoc nennt den Unterschied zu den Konstruktoren, die eine widersprüchliche Capacity ablehnen.

</details>
