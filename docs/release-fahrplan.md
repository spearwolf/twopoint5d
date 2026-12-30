# Release-Fahrplan

Der Weg von `main` bis zu einer Site, auf die man Leute schicken kann. Drei Etappen, in dieser
Reihenfolge, jede für sich abgenommen, bevor die nächste beginnt:

1. twopoint5d 0.29 auf npm
2. die Site über GitHub Pages
3. `twopoint5d.dev` auf GitHub Pages zeigen lassen

Das Warum und die Zeit nach dem Launch stehen in der
[Launch-Spec](superpowers/specs/2026-11-29-twopoint5d-dev-launch-design.md) (§5 und §7). Hier steht nur,
was als Nächstes zu tun ist. **M** heißt: macht der Maintainer selbst oder gibt es ausdrücklich frei.

## Stand am 2026-12-25

| was | Zustand | geprüft mit |
| --- | --- | --- |
| npm | `latest` ist 0.28.0, Peer `three ~0.187.0` | `npm view @spearwolf/twopoint5d` |
| `main` | 266 Commits nach dem Tag `v0.28.0`, Peer `three ~0.188.0`, 13 neue Features im Katalog | `git log v0.28.0..main` |
| three.js | 0.188.0 ist `latest`: Wer es schon installiert hat, bekommt mit 0.28.0 unter npm ein `ERESOLVE` | Testprojekt |
| `twopoint5d.dev` | Platzhalterseite von Januar 2025; `/llms.txt`, `/agents/`, `/docs/` und `/atlas/` antworten mit 404, obwohl das npm-Paket sie verlinkt | `curl` |
| GitHub Pages | nicht eingerichtet, das Repo ist öffentlich | `gh api repos/spearwolf/twopoint5d` |
| DNS | Nameserver bei Hetzner, ein A-Record auf `128.140.81.195` für Apex und `www`, kein AAAA, kein CAA | `dig` |

## Etappe 1: twopoint5d 0.29

Zuerst das Paket: Es bringt die passende three-Version mit, und die Site beschreibt danach nichts mehr, was
es auf npm nicht gibt.

- [x] Die offenen Änderungen auf `main` sind committet, `git status` ist leer
- [x] `[Unreleased]` in `packages/twopoint5d/CHANGELOG.md` durchlesen; der Migration Guide nennt jeden Bruch,
      three 0.188 eingeschlossen
- [x] Release-Commit `chore: release twopoint5d v0.29.0` nach »Cutting a release« im Skill `updating-changelog`:
      Changelog-Überschrift mit Datum und Absatz, `version` in `packages/twopoint5d/package.json`
- [x] Im selben Commit `since: unreleased` → `since: 0.29.0` in allen Katalogeinträgen
      (`git grep -l "since: unreleased" packages/twopoint5d/catalog`)
- [x] `pnpm run ci` ist grün
- [x] **M** Push auf `main`. Der Push ist die Veröffentlichung: `deploy.yml` baut nach der CI, publiziert nach
      npm und setzt den Tag `v0.29.0`

Veröffentlicht am 2026-12-25. Zwischen dem grünen Deploy und der Version auf npm lagen rund sieben Minuten: npm
verarbeitet das Paket erst.

**Abnahme**

- [x] `npm view @spearwolf/twopoint5d version peerDependencies` zeigt 0.29.0 und three `~0.188.0`
- [x] In einem leeren Projekt und in einem mit `three@latest` läuft der Installationsbefehl von `/agents/` durch
- [x] `npx skills sync` und die `ln -s`-Variante von `/agents/` verlinken den Skill aus 0.29.0

Eine veröffentlichte Version ist unveränderlich: Ein Fehler darin wird mit 0.29.1 behoben.

## Etappe 2: die Site auf GitHub Pages

Ein eigener Workflow, kein Job in `deploy.yml`: Die Site geht nach jeder grünen CI auf `main` online, auch wenn
keine neue Version erscheint.

- [x] `.github/workflows/pages.yml` anlegen
  - Auslöser und Schutz wie in `deploy.yml`: `workflow_run` der CI auf `main`, nur Erfolg, nur Push aus diesem Repo;
    ausgecheckt wird der neueste Commit auf `main` mit grüner CI; dazu `workflow_dispatch` für den ersten Lauf
  - Job `commit`, nur `actions: read`: ermittelt diesen Commit
  - Job `build`, nur Leserechte: `pnpm install --frozen-lockfile`, `pnpm nx run lookbook:build`,
    `actions/upload-pages-artifact` mit `apps/lookbook/dist`
  - Job `deploy`: Environment `github-pages`, Rechte `pages: write` und `id-token: write`, sonst nichts
  - Actions per Commit-SHA pinnen wie in den anderen Workflows; `concurrency`-Gruppe `pages`
- [x] Eine `404.html` im Look der Site (`apps/lookbook/src/pages/404.astro`)
- [x] `docs/architecture.md` §4 beschreibt den Workflow
- [ ] **M** Settings → Pages → Source: »GitHub Actions«, und zwar vor dem Push: Solange Pages aus ist, scheitert der
      Job `deploy`
- [ ] **M** Push; der erste Lauf ist grün

**Größe:** Das Artefakt hat rund 78 MB in 891 Dateien. Pages erlaubt 1 GB pro Site, empfiehlt höchstens 100 GB
Traffic im Monat und bricht ein Deployment nach 10 Minuten ab.

**Achtung:** `base` ist `/`. Unter `spearwolf.github.io/twopoint5d/` laufen Assets und Links deshalb ins Leere, die
Site stimmt erst unter der eigenen Domain. Geprüft wird vorher das Artefakt: lokal mit `astro preview`, nach
Etappe 3a mit `curl --resolve`.

**Abnahme**

- [ ] Der Workflow ist grün, das Artefakt enthält `llms.txt`, `agents/index.html` und `404.html`

## Etappe 3: DNS für `twopoint5d.dev`

Die Reihenfolge zählt: erst die Domain bei GitHub, dann das DNS. Andersherum könnte jemand anderes die Domain an
seine Pages-Site hängen.

**3a. Bei GitHub**

- [ ] **M** Profil → Settings → Pages → »Add a domain«: `twopoint5d.dev` verifizieren. GitHub nennt einen TXT-Record
      `_github-pages-challenge-spearwolf.twopoint5d.dev`; er bleibt für immer stehen
- [ ] **M** Repo → Settings → Pages → Custom domain: `twopoint5d.dev`. Eine `CNAME`-Datei braucht es mit einem
      eigenen Workflow nicht

**3b. Vor dem Umschalten testen**, solange der alte Record noch gilt:

```sh
curl -sI --resolve twopoint5d.dev:80:185.199.108.153 http://twopoint5d.dev/llms.txt
```

**3c. Bei Hetzner DNS**

- [ ] **M** Die TTL der alten Records einen Tag vorher auf 300 s senken
- [ ] **M** Den A-Record `128.140.81.195` für `@` und den für `www` ersetzen:

| Name | Typ | Wert |
| --- | --- | --- |
| `@` | A | `185.199.108.153` |
| `@` | A | `185.199.109.153` |
| `@` | A | `185.199.110.153` |
| `@` | A | `185.199.111.153` |
| `@` | AAAA | `2606:50c0:8000::153` |
| `@` | AAAA | `2606:50c0:8001::153` |
| `@` | AAAA | `2606:50c0:8002::153` |
| `@` | AAAA | `2606:50c0:8003::153` |
| `www` | CNAME | `spearwolf.github.io.` |

- [ ] **M** »Enforce HTTPS« einschalten, sobald GitHub es anbietet. `.dev` erzwingt HTTPS im Browser: Bis das
      Zertifikat da ist, meist innerhalb einer Stunde, höchstens 24, zeigt der Browser einen Fehler. Kommt es
      nicht, die Custom Domain entfernen und neu eintragen. Einen CAA-Record gibt es nicht; kommt je einer dazu, muss er
      `letsencrypt.org` erlauben

**Zurück:** die alten A-Records wieder eintragen. Der alte Server läuft deshalb weiter, bis die Abnahme durch ist.

**Abnahme**

- [ ] `dig +short twopoint5d.dev A` zeigt die vier GitHub-Adressen, `www` leitet auf den Apex um
- [ ] `/`, `/agents/`, `/llms.txt`, `/docs/sprites.md`, `/atlas/` und eine Demo antworten mit 200, eine erfundene
      URL mit der eigenen 404
- [ ] Jede URL aus `apps/lookbook/published-urls.txt` antwortet mit 200
- [ ] Der Prompt von `/agents/` funktioniert mit dem Starter-Kit in einem frischen Projekt, ohne Repo daneben

## Danach

- [ ] **M** `homepage` des Repos auf GitHub auf `https://twopoint5d.dev` setzen, ebenso `homepage` in
      `packages/twopoint5d/package.json` mit dem nächsten Release
- [ ] Soft Launch, dann Ankündigung: §7 der Launch-Spec
- [ ] Jeder neue 0.x-Minor von three.js braucht ein Release von twopoint5d; bis dahin scheitert der
      Installationsbefehl bei allen, die three schon aktualisiert haben
      ([Architektur §5](architecture.md#5-shared-dependency-versions))
