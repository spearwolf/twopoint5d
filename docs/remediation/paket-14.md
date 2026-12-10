# Paket 14 — Nachtrag zu 10d: wer die Basis der Texturressourcen importiert

Gehört zu `./remediation-plan.md`. Dort stehen Marke, Hash und der Stand des
Laufs, hier die Einzelheiten dieses Pakets. Bei Widerspruch gilt der Plan.

- Findings: — (Folge aus Paket 13, entstanden in Paket 10d `6ea56227`, Symptom
  derselben Ursache: der Schnitt von 10d beschreibt die Importeure von
  `textureResourceBase.ts` falsch)
- Folge von: Paket 10d (zweite Generation, wie Paket 13)
- Ziel: Die Kopfkommentare von `textureResourceBase.ts` und `TextureResource.ts`
  nennen `TextureResource.ts` neben den drei Shape-Modulen unter den Modulen,
  die die Basis direkt importieren.
- Modell: günstigste Stufe (Transkription: zwei Kommentarblöcke, der neue
  Wortlaut steht unten vollständig)
- Effort: low
- Dateien:
  - `packages/twopoint5d/src/texture/textureResourceBase.ts` (nur Z. 1–3)
  - `packages/twopoint5d/src/texture/TextureResource.ts` (nur Z. 1–5)
- Nicht anfassen: Code, Importe, `docs/architecture.md:153–158` (stimmt),
  `TextureResource.ts:7–8` (stimmt: `sideEffects` nennt das Modul, neben den
  drei Shape-Modulen), `textureResourceBase.ts:246–249` (stimmt, siehe Abgleich),
  CHANGELOG, Guides, Katalog — der Kommentar ist intern, die veröffentlichte
  Fläche bleibt Name für Name gleich.
- Vorgehen:
  1. `packages/twopoint5d/src/texture/textureResourceBase.ts`, Z. 1–3. Heute:

     ```ts
     // The base of the three shapes of texture resource. Only the modules of the shapes import this one;
     // everything else imports from `TextureResource.ts`, which brings the base and its shapes together
     // and hands the base the classes of its shapes.
     ```

     ersetzen durch genau diese drei Zeilen (Z. 4, die Leerzeile vor den
     Importen, bleibt):

     ```ts
     // The base of the three shapes of texture resource. The modules of the shapes import this one, and so
     // does `TextureResource.ts`, which brings the base and its shapes together and hands the base the
     // classes of its shapes; everything else imports from `TextureResource.ts`.
     ```

  2. `packages/twopoint5d/src/texture/TextureResource.ts`, Z. 1–5. Heute:

     ```ts
     // A texture resource is one of three shapes on a common base: the base lives in
     // `textureResourceBase.ts`, each shape in a module of its own. This module brings the four together,
     // and the rest of the library imports them from here — only the modules of the shapes import the base
     // directly. It hands the base the classes of its shapes, which `TextureResource.fromImage()`,
     // `fromTileSet()` and `fromAtlas()` build: they extend the base, so the base cannot import them.
     ```

     ersetzen durch genau diese sechs Zeilen; Z. 6 (`//`) und Z. 7–8 (der
     Absatz zu `sideEffects`) bleiben unverändert darunter:

     ```ts
     // A texture resource is one of three shapes on a common base: the base lives in
     // `textureResourceBase.ts`, each shape in a module of its own. This module brings the four together,
     // and the rest of the library imports them from here — besides this module, only the modules of the
     // shapes import the base directly. It hands the base the classes of its shapes, which
     // `TextureResource.fromImage()`, `fromTileSet()` and `fromAtlas()` build: they extend the base, so
     // the base cannot import them.
     ```

  3. Probe gegen den Code, beide Aussagen müssen danach stimmen:
     `grep -rln "from './textureResourceBase.js'" packages/twopoint5d/src`
     nennt genau `AtlasTextureResource.ts`, `ImageTextureResource.ts`,
     `TileSetTextureResource.ts` und `TextureResource.ts` (Stand Zug 0, geprüft).
     Nennt er ein weiteres Modul, nicht den Kommentar erweitern, sondern als
     Folge melden.
  4. Kein Regressionstest: kein Verhalten ändert sich, ein Kommentar lässt sich
     nicht rot testen. Die Zeilen bleiben unter der `lineWidth` 130 aus
     `biome.json:38` und im Umbruch der Nachbarzeilen (≤ 103 Zeichen).
- Verify: `pnpm run ci`
- Commit: `docs(texture): count TextureResource.ts among the modules that import the base of the texture resources, in the head comments of both`
- Verlauf:
  - 2026-12-10 Zug 0 (A): Detailplan steht · Folge unverändert — `textureResourceBase.ts:1–3`
    und `TextureResource.ts:1–5` seit `6ea56227` unberührt (`git diff 6ea56227 HEAD`: in
    `TextureResource.ts` nichts, in `textureResourceBase.ts` nur der Import von `articleOf` (10e) und `@internal` an `animationDataShape` (13)),
    Importeure der Basis per grep: die drei Shape-Module und `TextureResource.ts:13`, `:26` ·
    weitere Aussagen von 10d über die Reichweite geprüft: `textureResourceBase.ts:246–249` stimmt,
    `docs/architecture.md:153–158` stimmt, sonst keine gleichlautende Aussage im Repo (grep nach
    »shapes import«, »import the base«, »the base directly«) · alle `Folgen:`-Zeilen im Plan
    schon verteilt, keine offen · aus »Offene Befunde« nichts mit derselben Ursache · keine neuen
    Nebenbefunde · Restplan unverändert (10g, 10h berühren `src/texture/` nicht) · Modell
    günstigste Stufe, Effort low
  - 2026-12-10 Zug 1 (B): Implementierer beauftragt, haiku (günstigste Stufe), Effort low, Report `paket-14.impl-0.json`
  - 2026-12-10 Zug 2 (B): Report FERTIG · geändert `textureResourceBase.ts`, `TextureResource.ts` · Arbeitsbaum schmutzig · eigenes Verify `pnpm run ci` exit=0 (`paket-14.verify.log`)
  - 2026-12-10 Zug 3 (B): Reviewer sonnet/low · Folge behoben · Qualität ohne Befund · Diff `paket-14.diff`, Report `paket-14.review-0.json`
  - 2026-12-10 Zug 4 (B): entfällt, nichts offen
  - 2026-12-10 Zug 5 (B): committet `fb0d261a`, 0 Runden, Verify exit=0

## Urteil des Reviewers

- Folge aus Paket 13 (Importeure der Basis): behoben — `textureResourceBase.ts:1–3` und `TextureResource.ts:3–4` nennen `TextureResource.ts` neben den drei Shape-Modulen; grep findet genau diese vier Importeure.
- Qualität: kein kritischer, wichtiger oder kleiner Befund; Commit-Message passt.

## Abgleich im Einzelnen

- **Folge aus Paket 13** (`textureResourceBase.ts:1–3`): unverändert. Z. 1 sagt »Only the
  modules of the shapes import this one«; `TextureResource.ts:13` importiert `setShapeClasses`,
  `:18–26` reicht `TextureResource`, `TextureResourceEvents`, `TextureResourceSubtypes` und
  vier Typen aus `./textureResourceBase.js` weiter.
- **Dieselbe Aussage in `TextureResource.ts:3–4`** (im Plan unter Paket 14 schon als Fundstelle
  genannt): unverändert, »only the modules of the shapes import the base directly«, gesagt von
  dem Modul, das es selbst tut.
- **`textureResourceBase.ts:246–249`** (»keeps it under the key `shapeContext` of
  `internals.ts`, which is not in `public-api.ts`: nothing outside `src/texture/` reaches it«):
  geprüft und **nicht** ins Paket genommen — die Aussage hält. `packages/twopoint5d/package.json:41–46`
  exportiert nur `"."`, `shapeContext` steht in keinem `public-api.ts`, und kein Modul außerhalb
  von `src/texture/` importiert `texture/internals` oder nennt `shapeContext` (grep über
  `packages/twopoint5d/src` und `packages/twopoint5d-testing`). Andere Aussage (Reichweite eines
  Schlüssels, nicht Importeure der Basis), keine gemeinsame Ursache mit diesem Paket.
- **`docs/architecture.md:153–158`** (»`TextureResource.ts` brings the four together and is the
  one module the rest of the library imports them from«): stimmt, bleibt.

## Folge im Volltext

**Folge aus Paket 13 · low · `packages/twopoint5d/src/texture/textureResourceBase.ts:1–3`** —
Kopfkommentar »Only the modules of the shapes import this one« stimmt nicht,
`TextureResource.ts:13`, `:26` importieren es auch; entstanden in 10d (`6ea56227`). In Zug 0
von 10f als Symptom von 10d eingeordnet: Nachtragspaket 14, dazu `TextureResource.ts:3–4` mit
derselben Aussage.
