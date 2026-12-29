# Remediation-Report — twopoint5d, 2026-12-29

Quelle: ./audit.html vom 2026-12-29 · Branch: main · Commits: 379e7b37..e6a59451
Scope-Regel: kritisch, hoch oder mittel aus Korrektheit, Performance und Ressourcen; neue Funde, die erst im Lauf auffallen, kommen gleich mit, jede Kategorie und jede Severity. Was schon als Finding in der audit.html steht, ist kein neuer Fund.

## Lauf
- Ziel: ein Stand ohne offenen Befund mit Schweregrad kritisch, hoch oder mittel in Korrektheit, Performance und Ressourcen
- 3 Pakete geplant, 4 gefahren — davon 0 Folgepakete, 1 aus der Befund-Queue
- 21 Findings geschlossen (3 hoch, 18 mittel), keines entfiel als gegenstandslos, 4 Commits; dazu 16 vorbestehende Fälle behoben, die das Audit nicht kannte, und 10 wichtige Reviewer-Befunde, die der Lauf selbst verursacht und wieder behoben hat
- Blockiert: keines
- Ins Audit zurück: kein Nebenbefund; ein kleiner offener Reviewer-Befund ist dort neu mit niedrigem Schweregrad, der Firefox-Browser im Debug-Modus eines von Hand gestarteten Watch-Laufs der Browser-Tests
- Außerhalb des Scopes und offen: drei mittlere Befunde anderer Kategorien (API, Async, Build) und alles mit niedrigem Schweregrad
- Entscheidung des Nutzers: ein `WebGPURenderer` gehört genau einem `Display`, ein gehaltener und ein freigegebener werden abgelehnt. Die drei übrigen offenen Entscheidungen fielen nach der Empfehlung des Audits
- Verify am Ende: `pnpm run ci` exit 0 (clean, lint, build, typecheck, checkPkgTypes, checkNameableTypes, lintPkg, test:scripts, coverage, allocations, test:browser) — wie die Baseline
- audit.html: Score 90 → 94 (Code 86 → 96, Harness 94 → 93), 21 geschlossen, 1 neu

## Tokenverbrauch

Stand 2026-12-29 16:06, gezählt aus den Reportdateien in `/tmp/claude-1000/s/415305104643/scratchpad/remediation`.
Die Schleife schreibt diesen Abschnitt bei jedem Ausgang neu; er zählt, was
bis dahin verbraucht wurde. Was der Abschluss selbst noch kostet, steht nicht
darin — er läuft danach.

```
  Paket  Prozesse    Eingabe    Ausgabe
  1             8      29.6M     262.0k  Landschaft, Felder, Sprites und Partikel
  2             9      45.3M     447.1k  StageDirector und StageRenderer
  3            10      52.9M     329.5k  Display, Texturen und Vertex-Buffer
  4             6      16.2M     142.6k  Nachrunde: Funde des Laufs
  Steuer        1       4.6M      22.6k  Plan, Start, Abschluss — die Session daneben
  ------ -------- ---------- ----------
  gesamt       34     148.6M       1.2M

  Ausgabe je Modell: claude-opus-5-6 1.0M · claude-sonnet-5-6 155.5k
```

## Semver-Empfehlung
minor (unter 1.0.0, breaking): 0.29.0 → 0.30.0. `new Display(renderer)` wirft für einen Renderer, den ein anderes Display hält oder freigegeben hat; der Migration Guide unter `[Unreleased]` beschreibt diesen und die übrigen fünf Brüche.
Keine Anhebung vorgenommen.
