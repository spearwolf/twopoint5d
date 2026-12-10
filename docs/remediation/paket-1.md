# Paket 1 — Test-Doubles: sinon durch Vitest-Spies ersetzen

Gehört zu `./remediation-plan.md`. Dort stehen Marke, Hash und der Stand des
Laufs, hier die Einzelheiten dieses Pakets. Bei Widerspruch gilt der Plan.

- Findings: TEST-002 (low), DEP-001 (low), BUILD-002 (info)
- Ziel: Die Specs der Library kennen genau ein Test-Double-Werkzeug, `vi` aus Vitest, dessen Spies `restoreMocks: true` vor jedem Test zurücknimmt; sinon, `@types/sinon` und die Dependabot-Ausnahme für `@types/sinon` sind weg, und die Ausnahme für die zwei TypeScripts ist geprüft und dokumentiert.
- Modell: mittlere Stufe
- Effort: medium
- Dateien:
  - die 17 Specs, die `sinon` importieren (alle unter `packages/twopoint5d/`):
    `src/controls/InputControlBase.spec.ts`,
    `src/sprites/FeatureSprites/FeatureSprites.spec.ts`,
    `src/sprites/FeatureSprites/FeatureSpritesMaterial.spec.ts`,
    `src/sprites/FeatureSprites/SpriteResources.spec.ts`,
    `src/stage/outputNodeBuilders.spec.ts`,
    `src/stage/Canvas2DStage.spec.ts`,
    `src/stage/StageRenderTargetPool.spec.ts`,
    `src/stage/Stage2D.spec.ts`,
    `src/stage/StageRenderer.spec.ts`,
    `src/texture/TextureResource.spec.ts`,
    `src/texture/DynamicAtlas.spec.ts`,
    `src/vertex-objects/VertexObjects.spec.ts`,
    `src/vertex-objects/VertexObjectGeometry.spec.ts`,
    `src/vertex-objects/InstancedVertexObjectGeometry.spec.ts`,
    `src/map2d/Map2D.spec.ts`,
    `src/map2d/Map2DTileRenderer.spec.ts`,
    `src/map2d/TileSprites/TileSpritesMaterial.spec.ts`
  - `packages/twopoint5d/vite.config.ts` (nur der Kommentar Z. 15–17)
  - `packages/twopoint5d/package.json` (devDependencies Z. 65 und 70), `pnpm-lock.yaml`
  - `.github/dependabot.yml` (Z. 39–44)
  - `nx.json` (Z. 89)
  - `docs/architecture.md` (Z. 34)
  - `packages/twopoint5d/docs/resource-lifecycle.md` (§7, Z. 454–556)
  - `packages/twopoint5d-testing/tsconfig.json` (nur der Kommentar Z. 4–5)
- Vorgehen:
  1. **Specs umstellen.** In jeder der 17 Specs: `import {createSandbox} from 'sinon';`,
     `const sandbox = createSandbox();` und das `afterEach`, das nur `sandbox.restore()` ruft,
     entfernen; `vi` in den vorhandenen Import aus `'vitest'` aufnehmen. Jede sinon-Stelle nach
     der Tabelle unten übersetzen. Eine Assertion-Meldung (`expect(spy.called, 'meldung')`) bleibt
     erhalten (`expect(spy, 'meldung').toHaveBeenCalled()`). Zugriffe auf `spy.mock.calls[i]`
     unterliegen `noUncheckedIndexedAccess`; die Specs verwenden dafür schon `!`
     (`sprites.geometry!`), dieselbe Schreibweise nehmen.
  2. **Zeitpunkt des Zurücknehmens wahren.** `restoreMocks: true` (`vite.config.ts:18`) ruft
     `vi.restoreAllMocks()` in `onBeforeTryTask`, also zu Beginn des *nächsten* Tests, vor dessen
     `beforeEach`-Hooks (Vitest 5.1.0, `dist/chunks/index.CZzC1gGg.js:8462` und
     `dist/chunks/run.CjdgFZiW.js:3912`). Ein Spy bleibt damit durch die `afterEach`-Hooks seines
     eigenen Tests installiert; Spies aus einem `beforeEach` überleben bis in den Test. Regel:
     - Der Aufruf `sandbox.restore()` entfällt — und mit ihm ein `afterEach`, das sonst nichts tut —,
       wenn kein `afterEach`/`after` der Datei (auch nicht eines äußeren `describe`) und kein
       Aufräumcode im Test danach einen Member aufruft, den ein Test dieser Datei stubbt oder
       ersetzt. Ein `afterEach`, das außer dem Restore noch aufräumt (etwa
       `TextureResource.spec.ts:79`), behält seinen übrigen Inhalt.
     - Ruft ein solcher Hook einen gestubbten Member auf, bleibt an der Stelle von
       `sandbox.restore()` ein `afterEach(() => { vi.restoreAllMocks(); });` mit einem Kommentar,
       welcher Aufräumschritt die Originale braucht. Kandidaten, an denen das zu prüfen ist:
       `dispose` mit `throws` in `Stage2D.spec.ts:879`, `:934`, `:964` und
       `Canvas2DStage.spec.ts:161`, `:805`; `renderTo`/`resize` in `Canvas2DStage.spec.ts:364`,
       `:515`, `:531`, `:619`; `setAttribute` in `VertexObjectGeometry.spec.ts:218` und
       `InstancedVertexObjectGeometry.spec.ts:676`, `:702`.
     - Im Zweifel bleibt das `afterEach` mit `vi.restoreAllMocks()` stehen: ein überflüssiges
       Restore kostet eine Zeile, ein fehlendes lässt einen Aufräumschritt still ins Leere laufen.
     - Ein `sandbox.restore()` mitten in einem Test wird `vi.restoreAllMocks()` an derselben Stelle
       (oder `spy.mockRestore()`, wenn genau ein Spy gemeint ist).
  3. **Typen in den Specs.** Die Parameter-Typen `{thisValues: unknown[]}` in
     `VertexObjectGeometry.spec.ts:213` und `InstancedVertexObjectGeometry.spec.ts:642` werden
     `{mock: {contexts: unknown[]}}`, die Zugriffe `dispose.thisValues` werden
     `dispose.mock.contexts`.
  4. **Kommentar zu `restoreMocks` richtigstellen** (`packages/twopoint5d/vite.config.ts:15–17`):
     er sagt, ein Spy werde zurückgenommen, »when its test ends«. Er wird zu Beginn des nächsten
     Tests zurückgenommen, nach den `afterEach`-Hooks seines eigenen Tests — so schreiben, samt der
     Folgerung, dass ein Aufräum-Hook, der ein Original braucht, `vi.restoreAllMocks()` selbst ruft.
     Der Satz über den Spy, der über die folgenden Tests lügt, bleibt.
  5. **Abhängigkeiten.** `"@types/sinon": "^22.0.2"` (Z. 65) und `"sinon": "^22.1.0"` (Z. 70) aus
     den devDependencies von `packages/twopoint5d/package.json` streichen; im Repo-Root
     `pnpm install` (ohne `--frozen-lockfile`) laufen lassen, damit `pnpm-lock.yaml` beide Pakete
     verliert. Sonst keine Änderung am Lockfile.
  6. **Dependabot.** In `.github/dependabot.yml` den Eintrag `- dependency-name: '@types/sinon'`
     mit `versions: ['22.0.1']` (Z. 43–44) samt seinem vierzeiligen Kommentar (Z. 39–42) löschen.
     Die beiden übrigen `ignore`-Einträge bleiben unverändert.
  7. **Nx-Eingaben.** In `nx.json:89` `"sinon"` aus `externalDependencies` von `vitestDefaults`
     streichen; in `docs/architecture.md:34` `sinon` aus der Aufzählung der Pakete, die Specs zur
     Laufzeit laden — es bleiben `three`, `@spearwolf/eventize`, `@spearwolf/signalize`.
  8. **Dispose-Testmuster** (`packages/twopoint5d/docs/resource-lifecycle.md` §7). Der Abschnitt ist
     verbindlich (AGENTS.md, »`dispose()` and ownership«) und wird mit dem Agent-Paket
     ausgeliefert (`dist/docs/resource-lifecycle.md`). Prosa Z. 456–458: Spies auf das Objekt unter
     Test entstehen mit `vi.spyOn`, und `restoreMocks: true` in der Vitest-Config der Library nimmt
     jeden zurück, bevor der nächste Test beginnt; der Satz »`vi.spyOn` is for globals such as
     `fetch` or `console`« entfällt. Den Codeblock (Z. 466–556) ganz durchgehen: `vi` aus `'vitest'`
     importieren, kein `createSandbox`, kein Restore-`afterEach`, `vi.spyOn(…)` statt
     `sandbox.spy(…)`, die Assertions nach der Tabelle (`expect(resourceDispose).toHaveBeenCalledOnce()`,
     `expect(resourceDispose).not.toHaveBeenCalled()` usw.). Keine Überschrift ändern — ihre Anker
     stehen im URL-Vertrag (`apps/lookbook/published-urls.txt`). Der Block ist ein einfacher
     `ts`-Block (kein `ts check`) und bleibt es.
  9. **Kommentar in `packages/twopoint5d-testing/tsconfig.json:4–5`:** »keeps Node and Sinon globals
     out« wird »keeps Node globals out« — `@types/sinon` ist nicht mehr installiert.
  10. **Restsuche.** `git grep -n -i sinon` darf danach nur noch Treffer in `audit.html` und in
      freigegebenen Abschnitten eines `CHANGELOG.md` zeigen; alles andere ist ein übersehener Rest.
  11. **Kein CHANGELOG-Eintrag:** weder API noch Verhalten der Library ändern sich, nur ihre
      devDependencies und das Testmuster der Doku.
- Verify: `pnpm run ci`
- Commit: `test: replace sinon with Vitest spies in the library specs`
- Verlauf:
  - 2026-12-10 Zug 0: Detailplan steht · TEST-002 breiter als im Audit: sinon in 17 Specs (`outputNodeBuilders.spec.ts:3` unverändert, dazu 16 weitere), `restoreMocks: true` unverändert `vite.config.ts:18` · DEP-001 unverändert (`.github/dependabot.yml:43–44` sperrt `22.0.1`, `packages/twopoint5d/package.json:65` verlangt `^22.0.2`, installiert 22.0.2), fällt mit Schritt 5/6 · BUILD-002 weiter gültig (`npm view @astrojs/check`: 0.9.12, Peer `typescript ^5.0.0 || ^6.0.0`), kein Code · Paket geteilt: TYPE-005 → 1b, 1d, 1e; TEST-001, DX-002, DX-003, TEST-003, TEST-005 → 1c · keine Folgen, »Offene Befunde« leer
  - 2026-12-10 Zug 1: Implementierer beauftragt (sonnet, effort medium), Report nach `paket-1.impl-0.json`
  - 2026-12-10 Zug 2: Report FERTIG · 17 Specs, `vite.config.ts`, `package.json`, `pnpm-lock.yaml`, `dependabot.yml`, `nx.json`, `docs/architecture.md`, `resource-lifecycle.md`, `twopoint5d-testing/tsconfig.json`, zusätzlich `scripts/checkDocSnippets/compileSnippets.mjs` (Kommentar) · Arbeitsbaum schmutzig · Verify `pnpm run ci` exit=0 (`paket-1.verify.log`, Nx-Cache-Treffer aus dem Lauf des Implementierers auf demselben Stand) · Restsuche `git grep -i sinon` ohne `audit.html` leer
  - 2026-12-10 Zug 3: Reviewer beauftragt (sonnet, effort medium), Diff `paket-1.diff` (26 Dateien, +489/−672)
  - 2026-12-10 Zug 3: Reviewer (`paket-1.review-0.json`): TEST-002 behoben, DEP-001 behoben, BUILD-002 erfüllt · Befunde: keine · 17 Specs ohne Nx-Cache 1078/1078 grün
  - 2026-12-10 Zug 4: entfällt, keine Runde
  - 2026-12-10 Zug 5: Commit 0d49ebd7 `test: replace sinon with Vitest spies in the library specs`, Trailer `Remediation-Run: 2026-12-10` · Verify `paket-1.verify.log` exit=0 · 2 Nebenbefunde → »Offene Befunde«

## Übersetzungstabelle sinon → Vitest 5.1

Geprüft gegen die installierte Vitest 5.1.0: `toHaveBeenCalledOnce`,
`toHaveBeenCalledExactlyOnceWith`, `toHaveBeenCalledBefore`, `mock.contexts` und
`mock.invocationCallOrder` existieren.

| sinon | Vitest |
| --- | --- |
| `sandbox.spy(obj, 'm')` | `vi.spyOn(obj, 'm')` — ruft durch wie der sinon-Spy |
| `sandbox.stub(obj, 'm')` ohne Verhalten | `vi.spyOn(obj, 'm').mockImplementation(() => {})` — wie der sinon-Stub ruft er das Original nicht auf und liefert `undefined` |
| `sandbox.stub(console, 'warn')` | `vi.spyOn(console, 'warn').mockImplementation(() => {})` |
| `sandbox.stub(obj, 'm').throws(e)` | `vi.spyOn(obj, 'm').mockImplementation(() => { throw e; })` |
| `sandbox.stub(obj, 'm').callsFake(fn)` | `vi.spyOn(obj, 'm').mockImplementation(fn)` |
| `stub(obj, 'm').callThrough()` mit `.onSecondCall().throws(e)` (`InstancedVertexObjectGeometry.spec.ts:676–677`, `:702–703`) | erster Aufruf ruft durch, der zweite wirft, jeder weitere ruft durch: vor `vi.spyOn` das Original binden (`const original = obj.m.bind(obj)`), dann `spy.mockImplementationOnce((...args) => original(...args)).mockImplementationOnce(() => { throw e; })` — nach den beiden Einmal-Implementierungen fällt der Spy auf das Original zurück |
| `expect(spy.called).toBe(true)` / `.toBe(false)` | `expect(spy).toHaveBeenCalled()` / `expect(spy).not.toHaveBeenCalled()` |
| `expect(spy.calledOnce).toBe(true)` | `expect(spy).toHaveBeenCalledOnce()` |
| `expect(spy.callCount).toBe(n)` | `expect(spy).toHaveBeenCalledTimes(n)`; als Zahl in einer Rechnung `spy.mock.calls.length` |
| `spy.calledOnceWithExactly(a, b)` | `expect(spy).toHaveBeenCalledExactlyOnceWith(a, b)` |
| `spy.calledOnceWith(a, b)` (`FeatureSpritesMaterial.spec.ts:802`, `Map2DTileRenderer.spec.ts:211`) | sinon prüft: genau ein Aufruf, dessen Argumente mit `a, b` *beginnen* (deep equal). Trägt der echte Aufruf genau diese Argumente: `toHaveBeenCalledExactlyOnceWith(a, b)`; trägt er mehr: `toHaveBeenCalledOnce()` und `expect(spy.mock.calls[0]!.slice(0, 2)).toEqual([a, b])` |
| `spy.firstCall.args` / `secondCall` / `thirdCall` | `spy.mock.calls[0]!` / `[1]!` / `[2]!` |
| `spy.getCalls().map((call) => call.args[0])` | `spy.mock.calls.map(([first]) => first)` |
| `spy.getCalls().map((call) => call.thisValue)`, `spy.thisValues` | `spy.mock.contexts` |
| `a.calledBefore(b)` (`Canvas2DStage.spec.ts:537`) | `expect(a).toHaveBeenCalledBefore(b)` |
| `spy.resetHistory()` (`Stage2D.spec.ts:760`) | `spy.mockClear()` |
| `sandbox.restore()` mitten im Test | `vi.restoreAllMocks()` an derselben Stelle, oder `spy.mockRestore()` für genau einen Spy |

Die Zähler stammen aus Zug 0 und sind Orientierung, keine Vorgabe: rund 190 `sandbox.spy`,
13 `sandbox.stub`, 23 `sandbox.restore`, 65 `.called`, 59 `.calledOnce`, 58 `.callCount`,
18 `.firstCall`, 6 `.calledOnceWithExactly`; die meisten in `StageRenderer.spec.ts` (223 Stellen),
`Map2DTileRenderer.spec.ts` (67), `FeatureSprites.spec.ts` (52) und `Canvas2DStage.spec.ts` (48).

## Schnitt in Zug 0

Paket 1 trug im Grobplan neun Findings. Gegen den Code gemessen sind zwei davon allein so groß wie
ein Paket: TEST-002 betrifft 17 Specs statt einer, und TYPE-005 meldet beim Einschalten der Flags
2252 Fehler in den Browser-Tests (`tsc -p packages/twopoint5d-testing/tsconfig.json
--strictNullChecks --noImplicitAny`) und 283 in den Skripten (`tsc -p scripts/tsconfig.json
--noImplicitAny`). Ein Implementierer, der das samt fünf Werkzeug-Findings in einem Zug liest und
ändert, sprengt seinen Kontext. Geteilt nach Ursache:

- Paket 1 (diese Datei): das eine Test-Double-Werkzeug — TEST-002, DEP-001 (fällt mit
  `@types/sinon`), BUILD-002 (die Entscheidung vom 2026-12-10 weist die Prüfung Paket 1 zu).
- 1b: TYPE-005, Teil Skripte — vor 1c, damit dessen neue Skripte schon unter `noImplicitAny`
  entstehen, und vor Paket 2, das dieselben Skripte ändert.
- 1c: Harness-Werkzeuge — TEST-001, DX-002, DX-003, TEST-003, TEST-005.
- 1d und 1e: TYPE-005, Teil Browser-Tests, in zwei Hälften mit einer Zwischen-tsconfig, wie die
  Empfehlung des Audits sie vorschlägt; 1e schaltet die Flags im Haupt-tsconfig ein.

Die Paketnummer 1 bleibt die ID dieses Pakets: die Schleife fragt nach `### [.] 1.`, ein
Umbenennen in `1a` ließe sie nach Zug 0 anhalten. Die abgeteilten Pakete heißen deshalb `1b` bis
`1e`.

## BUILD-002 — Prüfung in Zug 0, kein Code

Die Entscheidung vom 2026-12-10 (Plan, »Entscheidungen«) verlangt, dass Paket 1 die Ausnahme
erneut prüft und dokumentiert hält. Geprüft am 2026-12-10 mit `npm view @astrojs/check version
peerDependencies`: neueste Version 0.9.12, Peer `typescript: '^5.0.0 || ^6.0.0'` — TypeScript 7
wird weiterhin nicht akzeptiert, das Lookbook bleibt auf `typescript ^6.0.3`
(`apps/lookbook/package.json:46`). Die Ausnahme ist vollständig dokumentiert:
`.github/dependabot.yml:26–32`, `docs/architecture.md:558–576` (§5, »The repo runs two
TypeScripts«) und AGENTS.md:207 (»Two TypeScripts«). Für dieses Paket ist nichts umzusetzen;
Erfüllung heißt: die Prüfung steht hier. Der Abschluss bucht BUILD-002 mit dieser Begründung nach
`acknowledged`.

## Findings im Volltext

**TEST-002 · low · packages/twopoint5d/src/stage/outputNodeBuilders.spec.ts:3** — Zwei
Test-Double-Bibliotheken vereinheitlichen (sinon und vi)
Weitere Fundstellen: `packages/twopoint5d/src/text/writeText.spec.ts:189`,
`packages/twopoint5d/vite.config.ts:18`, `packages/twopoint5d/package.json:70`.
outputNodeBuilders.spec.ts nutzt sinon (createSandbox, manuelles sandbox.restore() im afterEach),
die übrigen Specs der Stichprobe nutzen vi.spyOn/vi.fn. `restoreMocks: true` in der Vitest-Config
greift nur für vi; ein Spec ohne afterEach-Restore würde sinon-Spies durchreichen. sinon samt
@types/sinon ist zusätzlich ein Dependabot-Sonderfall.
Beleg: `import {createSandbox} from 'sinon';` vs. `vi.spyOn(console, 'warn')`
Empfehlung: Die sinon-Specs auf vi.spyOn/vi.fn umstellen und sinon samt @types/sinon aus den
devDependencies und der Dependabot-Ausnahme entfernen.

**DEP-001 · low · .github/dependabot.yml:43** — Dependabot-Ausnahme für @types/sinon 22.0.1 auf
Gültigkeit prüfen
Weitere Fundstelle: `packages/twopoint5d/package.json:65`.
Die Ausnahme sperrt genau 22.0.1 mit der Begründung, diese Version typisiere die Named Exports
nicht. Das Manifest verlangt inzwischen ^22.0.2 und installiert eine höhere Version; die Ausnahme
sperrt damit nichts mehr und ist toter Ballast, falls 22.0.2+ den Fehler behebt. Ob es so ist, ist
nicht geprüft.
Beleg: `versions: ['22.0.1']` gegenüber `"@types/sinon": "^22.0.2"`
Empfehlung: Prüfen, ob die benannten Imports mit der installierten Version kompilieren (der
Typecheck läuft ohnehin); wenn ja, Ausnahme samt Kommentar entfernen.
Abweichung: Mit TEST-002 verschwindet `@types/sinon` ganz; die Ausnahme fällt dann ohne Prüfung
der Typisierung (Schritt 6).

**BUILD-002 · info · package.json:46** — Zwei TypeScript-Hauptversionen im Werkzeugpfad
Weitere Fundstellen: `pnpm-workspace.yaml:19`, `apps/lookbook/package.json:46`.
Catalog und Library nutzen typescript ^7, Root zusätzlich @typescript/typescript6 ^6.0.2 (für
scripts), das Lookbook hält typescript ^6.0.3 wegen der @astrojs/check-Peer-Range. Die Ausnahme
ist in dependabot.yml und in project.json dokumentiert; `pnpm outdated -r` zeigt als einzigen
Major-Rückstand genau dieses typescript im Lookbook. Hinweis ohne Handlungsdruck: zwei Compiler
können Diagnosen unterschiedlich melden, der Lookbook-Typecheck gilt für 6, nicht für 7.
Beleg: `pnpm outdated -r`: typescript 6.0.3 → 7.0.2 (lookbook)
Empfehlung: Ausnahme beim nächsten @astrojs/check-Release prüfen und das Lookbook auf den
Catalog-Eintrag heben.

## Urteil des Reviewers (2026-12-10, `paket-1.review-0.json`)

- TEST-002 — behoben: alle 17 Specs unter `packages/twopoint5d/src/` nutzen `vi.spyOn`; `sinon` und `@types/sinon` fehlen in `packages/twopoint5d/package.json` und `pnpm-lock.yaml`; die 13 Stubs rufen weiterhin nicht durch.
- DEP-001 — behoben: der `@types/sinon`-Eintrag samt Kommentar ist aus `.github/dependabot.yml` entfernt.
- BUILD-002 — erfüllt: Prüfung im Abschnitt »BUILD-002 — Prüfung in Zug 0, kein Code« dieser Datei; Abschluss bucht nach `acknowledged`.
- Kleine Befunde: keine.

## Abweichungen laut Implementierer

- `calledOn(x)` (2× `StageRenderer.spec.ts`) → `expect(spy.mock.contexts).toContain(x)`; `returnValue` → `mock.results[i]!.value`; Arrays aus `called`/`callCount` vergleichen `mock.calls.length`.
- `TextureResource.spec.ts:79`: der Hook rief nur `sandbox.restore()` und ist ganz entfallen.
- `scripts/checkDocSnippets/compileSnippets.mjs:40`: Kommentar nannte Sinon-Globals, für die Restsuche aus Schritt 10 mitgezogen.

## Urteil an den Nebenbefunden

Beide waren schon vor dem Lauf falsch (Doku-Satz bzw. Testnamen auf `HEAD` vor 0d49ebd7, nur die Spy-Technik hat sich geändert); die Scope-Regel nimmt jede Severity, daher `→ Scope`. Keiner teilt die Ursache eines offenen Pakets.
