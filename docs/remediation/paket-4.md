# Paket 4 — Nachrunde: Funde des Laufs

Gehört zu `./remediation-plan.md`. Dort stehen Marke, Hash und der Stand des
Laufs, hier die Einzelheiten dieses Pakets. Bei Widerspruch gilt der Plan.

- Findings: keine aus dem Audit; vier Nebenbefunde aus den Paketen 1 bis 3, unten N1 bis N4 (die Kürzel gelten nur in dieser Datei)
- Ziel: Was der Lauf nebenbei gefunden hat, ist behoben: `plantFrom()` lehnt ab, was es nicht pflanzen kann, der Browser-Schritt des Gates ist auf jeder Maschine verlässlich, und zwei TSDoc-Stellen sagen, was der Code tut.
- Modell: mittlere Stufe (vier Änderungen ohne Berührung untereinander, die beiden mit Code in einer Wegwerfkopie erprobt)
- Effort: medium
- Dateien (alle Pfade ab `packages/twopoint5d/`, wo nichts anderes steht):
  - Code: `src/fields/copiesOf.ts`, `src/fields/ImpostorField.ts` (nur TSDoc), `src/texture/textureResourceBase.ts` (nur TSDoc), `src/stage/StageRenderer.ts` (nur TSDoc)
  - Specs: `src/fields/copiesOf.spec.ts`, `src/fields/ImpostorField.plantFrom.spec.ts`
  - Harness (Repo-Wurzel): `packages/twopoint5d-testing/web-test-runner.config.js`
  - Doku: `docs/sprites.md`, `docs/proposals/sprite-fields.md`, `skills/using-twopoint5d/references/assets.md`, `CHANGELOG.md`; ab Repo-Wurzel `docs/architecture.md`

## Vorgehen

Die Schritte hängen nicht voneinander ab. Vorher `AGENTS.md` lesen (»Rules you cannot
read off the code«) und für den CHANGELOG `.claude/skills/updating-changelog/SKILL.md`.
Zeilennummern gelten für den Stand a6c7c7e7. Nie zwei Testläufe nebeneinander.

### 1. `plantFrom()` und Meshes mit Knochen oder Batches (N1)

1. Zuerst die Specs, rot sehen; der rote Lauf gehört in den Report.
   - `src/fields/copiesOf.spec.ts`, `describe('refusals')`: ein `test.each`, »a mesh whose geometry is not what it draws is refused: %s«, mit der ganzen Meldung als `new TypeError(…)`.
     Die Eltern heißen `statues`, die Meshes teilen `box` und `material`:

     | Fall | Meldung nach `ImpostorField#plantFrom(): ` |
     | --- | --- |
     | zwei `SkinnedMesh`es | `child 0 of "statues" is a SkinnedMesh, whose copies would all stand in its bind pose — bake its pose into a geometry first` |
     | ein `SkinnedMesh` mit seinem `Bone` als Kind | dieselbe |
     | ein `Bone`, daneben ein `SkinnedMesh` | dieselbe mit `child 1` |
     | ein `InstancedMesh`, daneben ein `SkinnedMesh` | dieselbe mit `child 1` |
     | ein `BatchedMesh` (`new BatchedMesh(2, 100, 100, material)`) | `child 0 of "statues" is a BatchedMesh, whose geometries cannot be planted as one part — make an InstancedMesh of each of them` |

     Heute gehen der erste und der letzte Fall durch, die drei mittleren enden mit der allgemeinen Meldung.
   - In der bestehenden Liste »%s is refused with a TypeError« ein Fall mehr: »a SkinnedMesh with Mesh children«, `new SkinnedMesh(box, material).add(new Mesh(box, material), new Mesh(box, material))`.
     Er ist heute grün und muss es bleiben: er hält fest, dass die Wurzel selbst kein Träger von Kopien ist, wenn sie zeichnet.
   - `src/fields/ImpostorField.plantFrom.spec.ts`, »ImpostorField#plantFrom() refusals«: ein Fall über `refused({species: 'oak'}, …, TypeError, …)` mit einer Gruppe von zwei `SkinnedMesh`es auf `treeGeometry()`;
     `refused()` prüft schon, dass nichts gepflanzt ist und die Gruppe in ihrem Elternteil bleibt.
2. Fix in `src/fields/copiesOf.ts`. `isPlainMesh` heißt danach `isUninstancedMesh` — ein `SkinnedMesh` ist kein »plain mesh«, an der Wurzel (Zeile 76) muss die Prüfung ihn aber weiter treffen; deshalb die Bedingung **nicht** verengen.
   Dazu neben `refuseChildrenOf()`:

   ```ts
   const refuseKindOf = (child: Object3D, i: number, name: string, where: string): void => {
     const {isSkinnedMesh, isBatchedMesh} = child as Partial<SkinnedMesh & BatchedMesh>;
     const the = `${where}: child ${i} of ${describeValue(name)} is a`;
     if (isSkinnedMesh === true) {
       throw new TypeError(`${the} SkinnedMesh, whose copies would all stand in its bind pose — bake its pose into a geometry first`);
     }
     if (isBatchedMesh === true) {
       throw new TypeError(
         `${the} BatchedMesh, whose geometries cannot be planted as one part — make an InstancedMesh of each of them`,
       );
     }
   };
   ```

   Kommentar darüber: ein `SkinnedMesh` und ein `BatchedMesh` sind auch `Mesh`es, zeichnen aber nicht ihre Geometrie, wie sie dasteht; gepflanzt wären sie falsch, ohne ein Wort.
   (Ergibt `Partial<SkinnedMesh & BatchedMesh>` unter `tsc` `never`, dann die beiden Flags wie in `src/meshes/resolveParts.ts:102` einzeln casten.)

   Der letzte Teil der Kette (Zeile 93–100) wird ein `else`:

   ```ts
   } else {
     children.forEach((child, i) => refuseKindOf(child, i, object.name, where));
     if (!children.every((child) => isUninstancedMesh(child) && child.children.length === 0)) return refuse();
     const meshes = children as Mesh[];
     // … der Rest wie heute
   }
   ```

   So nennt die Meldung den Grund auch für einen `SkinnedMesh` neben seinen Knochen, wie ihn ein `.glb` liefert. In einer Kopie gelaufen: die fünf neuen Fälle, die Wurzel-Fälle und die
   bestehenden Formen verhalten sich wie beschrieben. Das `@throws` an `copiesOf()` (Zeile 57) nennt die beiden Klassen mit.
3. Doku, im selben Zug:
   - TSDoc von `ImpostorField#plantFrom()` (`ImpostorField.ts:822-825`): »… or that holds an `InstancedMesh` with children of its own, a `SkinnedMesh` or a `BatchedMesh`«;
   - `docs/sprites.md`, »A wood out of Blender: `plantFrom()`«, Punkt »What it takes« (Zeile 3964): nach dem Satz zu `scene.attach(child)` ein Satz — ein `SkinnedMesh` und ein `BatchedMesh` unter den Kindern werden abgelehnt: jede Kopie des
     einen stünde in seiner Bind-Pose, der andere hält mehrere Geometrien; die Pose vorher in eine Geometrie backen;
   - `docs/sprites.md`, »What is refused, and when«, Punkt `plantFrom()` (Zeile 4226): »… an object that is none of the three forms, an `InstancedMesh` with children of its own, naming the first of them, and a `SkinnedMesh` or a `BatchedMesh` among the children, naming its place, with a `TypeError`«;
   - `docs/proposals/sprite-fields.md` §3.3 »What it takes« (Zeile 839 ff.) und §5, Punkt `plantFrom()` (Zeile 1013): je ein Halbsatz;
   - `skills/using-twopoint5d/references/assets.md:195`, der Satz »For a forest: …«: dazu, ob die Bäume Knochen haben — `plantFrom()` lehnt einen `SkinnedMesh` ab;
   - Katalog `catalog/sprites/impostor-field.md`: bleibt, er sagt nichts, was dadurch falsch würde.
   Überschriften bleiben, wie sie sind: ihre Anker sind veröffentlicht.
4. `CHANGELOG.md` unter `[Unreleased]`:
   - `### Fixed`, direkt hinter dem Eintrag zu `plantFrom()` und den Kindern eines `InstancedMesh`: `ImpostorField#plantFrom()` lehnt einen `SkinnedMesh` und einen `BatchedMesh` unter den Kindern des Objekts mit einem `TypeError` ab, der sein Kind nennt;
     sie waren in der Bind-Pose und als eine einzige Geometrie gepflanzt worden. Mit Verweis auf den Guide-Abschnitt, am Ende `(**BREAKING**). See the Migration Guide`.
     BREAKING, weil der Aufruf in 0.29.0 angenommen wurde und jetzt wirft — so führt der Eintrag daneben es auch;
   - `### Migration Guide`, ein Block »#### `ImpostorField#plantFrom()` and a `SkinnedMesh`« hinter dem ersten:

     Before: `await forest.plantFrom(renderer, statues); // a Group of SkinnedMeshes`

     After:

     ```ts
     scene.updateMatrixWorld(true);
     const first = statues.children[0] as SkinnedMesh;
     const posed = first.geometry.clone();
     const position = posed.getAttribute('position');
     const vertex = new Vector3();
     for (let i = 0; i < position.count; i++) {
       first.getVertexAttribute('position', i, vertex);
       position.setXYZ(i, vertex.x, vertex.y, vertex.z);
     }
     posed.computeVertexNormals();

     const copies = new Group();
     copies.name = statues.name;
     for (const statue of statues.children) {
       const copy = new Mesh(posed, first.material);
       copy.applyMatrix4(statue.matrixWorld);
       copies.add(copy);
     }
     statues.removeFromParent();
     await forest.plantFrom(renderer, copies);
     ```

     Mit einem Satz: alle Kopien stehen in der Pose der ersten; aus jeder Geometrie eines `BatchedMesh` wird ein `InstancedMesh`. Der Schnipsel ist gegen three 0.188.0 gelaufen.
     `scene.updateMatrixWorld(true)` ist nötig und nicht durch `updateWorldMatrix()` ersetzbar: nur `updateMatrixWorld()` zieht die `bindMatrixInverse` eines `SkinnedMesh` nach (`SkinnedMesh.js:304`).

### 2. Fullscreen unter Firefox mit zwei Seiten (N2)

**Die Ursache, belegt.** Firefox hat je Prozess *ein* aktives Fenster und gewährt `requestFullscreen()` nur einer Seite darin; seine Konsole sagt es: »Request for fullscreen was denied because requesting element is
not in the currently focused tab.« Bloß offen darf eine zweite Seite sein. Abgelehnt wird, wenn sie zwischen dem Klick und der Zusage aktiv wird. Gemessen mit Playwright 1.66.1 außerhalb des Projekts, je 25 Requests:

| Was die zweite Seite derweil tut | Firefox, abgelehnt | Chromium, WebKit |
| --- | --- | --- |
| nichts, navigieren, Viewport setzen | 0 | 0 |
| kommen und gehen | 2 | 0 |
| klicken | 10 | 0 |
| `bringToFront()` | 12 | 0 |
| kommen und gehen in einem **zweiten Firefox-Prozess** | 0 | — |

Geklickt wird im Lauf wirklich: die `pan-control-*`-Dateien liegen in derselben Gruppe. `document.hasFocus()` und `visibilityState` verraten nichts, Playwright täuscht beide vor.

**Der Weg:** zwei Seiten zugleich, aber jede allein in ihrem Firefox-Prozess. Erprobt mit einem Prototyp neben dem Projekt, 24 Kerne, `--files test/display-fullscreen.test.js`, nur Firefox:
heute 3 von 3 Läufen rot (4, 4, 5 Tests; 8,3 s), mit dem Prototyp 6 von 6 grün (5,9 s). Ganze Suite, alle vier Launcher: 137,8 s, alles grün, gegen 135,4 s der Baseline.

Verworfen:
- Eine eigene Gruppe mit eigenem Firefox-Launcher: `--files` ersetzt die Dateien der Standardgruppe, die Datei liefe über den dokumentierten Weg (`AGENTS.md`, »one browser test file«) weiter im geteilten Browser.
- `concurrency: 1` für Firefox: verdoppelt seine Zeit, und er liegt nur knapp vor dem letzten Launcher.
- `__experimentalWindowFocus__` des Launchers: lässt Firefox erst laufen, wenn kein anderer Browser mehr läuft.
- `bringToFront()` vor dem Klick oder ein Retry: verkleinert das Fenster für die Störung, schließt es nicht.

1. Der Regressionstest ist `test/display-fullscreen.test.js` selbst, unverändert. Vor dem Fix einmal rot sehen (ab 12 Kernen, hier 24):
   `NX_SKIP_NX_CACHE=true pnpm test:browser --files test/display-fullscreen.test.js`. Ohne die Variable spielt Nx einen früheren Lauf ab.
2. Fix in `packages/twopoint5d-testing/web-test-runner.config.js`: `import {firefox} from 'playwright';` (steht in den `devDependencies`) und vor `backendLauncher()`:

   ```js
   function onePagePerBrowser(browserType, launchOptions) {
     /** @type {WeakSet<import('playwright').Browser>} */
     const known = new WeakSet();
     /** @type {import('playwright').Browser[]} */
     const idle = [];
     /** @type {import('playwright').Browser[]} */
     const started = [];
     /** @param {{browser: import('playwright').Browser}} args */
     return async ({browser}) => {
       if (!known.has(browser)) {
         known.add(browser);
         idle.push(browser);
         // the launcher closes its own browser once its last file is done; the ones started here go with it
         browser.once('disconnected', () => {
           for (const own of started.splice(0)) own.close();
         });
       }
       let own = idle.pop();
       if (own === undefined) {
         own = await browserType.launch(launchOptions);
         started.push(own);
       }
       const free = own;
       const context = await free.newContext();
       context.once('close', () => idle.push(free));
       return context;
     };
   }
   ```

   Wichtig: `idle.pop()` steht vor dem ersten `await`, denn der Runner startet zwei Sessions im selben Atemzug, und `browser.contexts()` wäre für beide noch leer.
   Der Launcher schließt den Context am Ende jeder Datei und startet die nächste erst danach (`PlaywrightLauncherPage#stopSession()`), der Browser ist dann also wieder frei.

   JSDoc: was es tut und warum — ein aktives Fenster je Prozess, Fullscreen nur darin, eine Seite daneben nimmt es mit einem Klick oder mit ihrem Öffnen; die erste Seite kommt in den Browser des Launchers, eine zweite gleichzeitige in einen weiteren, den spätere Seiten wieder benutzen.
3. In `backendLauncher()`: `createBrowserContext: product === 'firefox' ? onePagePerBrowser(firefox, launchOptions) : undefined` (`undefined` nimmt den Default des Launchers). Mit einer Seite je Browser startet nie ein zweiter Prozess; `ROOMY`, `concurrency` und
   `concurrentBrowsers` bleiben, ebenso die Gruppen und `EXPECTED_SKIPS`. Der Kommentar über `ROOMY` sagt dazu, dass Firefox seine zwei Seiten in zwei Prozessen hat.
   `web-test-runner.quick.config.js` braucht nichts: Chromium ist nicht betroffen.
4. `docs/architecture.md`: im Absatz »The suites leave room …« (Zeile 121-129) ein Halbsatz — Firefox in zwei Prozessen mit je einer Seite —, und bei den Native-Tests von `display-fullscreen.test.js` (Zeile 328-331) der Grund in ein bis zwei Sätzen.
   Kein CHANGELOG-Eintrag: das Test-Harness liegt nicht im Paket.

### 3. TSDoc von `TextureResourceEvents` (N3)

`src/texture/textureResourceBase.ts:107-109`. Der eine Punkt nennt zwei Fälle mit verschiedenen Zeitpunkten; er wird zu zweien, an der Wirklichkeit von `AtlasTextureResource.ts:432-451` und `:493-505` und am TSDoc von `AtlasTextureResource#atlasJson` ausgerichtet:

```
 *     - an `atlasJson` that its atlas adapter cannot read, as soon as the image it names is there;
 *     - an `atlasJson` whose `meta` is no object, beside an `overrideImageUrl` as well, or whose
 *       `meta.image` is set but is no string while no `overrideImageUrl` takes its place, once it is
 *       written: it names no image to wait for. The write of neither throws.
```

`docs/textures.md:667-673` sagt es schon richtig und bleibt. Kein CHANGELOG-Eintrag.

### 4. TSDoc von `StageRenderer#resize()` (N4)

`src/stage/StageRenderer.ts:480-483`, an den Absatz anhängen, was der Code tut (`:552`, `:562`) und der Spec »goes on with its own size when the later call is refused, …« (`StageRenderer.spec.ts:858`) festhält:

```
 * A later size that a stage refuses does not stay: that call throws and gives this renderer the
 * size of this one back, and this one goes on with the stages behind. A stage that took the later
 * size keeps it until the next call.
```

`docs/stages.md:1368-1371` und der CHANGELOG sagen es schon richtig und bleiben.

## Verify und Commit

- Verify:

  ```bash
  export NX_SKIP_NX_CACHE=true
  pnpm lint && pnpm typecheck && pnpm test:scripts \
    && pnpm nx test twopoint5d --output-style=stream -- src/fields src/texture src/stage \
    && pnpm test:allocations \
    && for i in 1 2 3 4 5; do pnpm test:browser --files test/display-fullscreen.test.js || exit 1; done \
    && pnpm test:browser
  ```

  In einer Subshell oder einem Skript laufen lassen, wegen `exit 1`. **Ohne `taskset`**: mit acht Kernen öffnet die Config eine Seite je Browser und prüft den Fix nicht.
  Der eine Volllauf der Browser-Suite gehört hierher, obwohl das Gate im Abschluss noch kommt: die Config trifft alle 95 Dateien. Seine Zeit gegen die 135,4 s der Baseline halten (`Finished running tests in …`); bis etwa 150 s ist es Streuung.
  Alles nacheinander: `AGENTS.md` verbietet zwei Suiten nebeneinander.
- Nach dem Commit: der Eintrag unter »Vorbestehende Fehler« im Plan ist damit behoben; dort mit dem Hash vermerken, damit der Abschluss `pnpm run ci` ohne Umweg über `taskset` läuft.
- Commit:

  ```
  fix!: refuse skinned and batched meshes in plantFrom(), and give each Firefox test page a browser of its own

  - ImpostorField#plantFrom() refuses a SkinnedMesh and a BatchedMesh among the children of the object, naming the child
  - the browser tests open the two pages of Firefox in two processes: it grants fullscreen only in the active window of
    a process, and a click in the other page took that away between a request and its grant
  - the TSDoc of TextureResourceEvents says when an atlasJson without a usable meta is reported, and that of
    StageRenderer#resize() what holds when the size a listener gives is refused

  BREAKING CHANGE: plantFrom() throws for a group of SkinnedMeshes, which it planted in their bind pose; bake the pose
  into a geometry and hand in plain Meshes.
  ```

- Verlauf:
  - 2026-12-29 Zug 0: Detailplan steht · N1 unverändert an `copiesOf.ts:35` und `:93`, nachgestellt gegen `dist/`: zwei `SkinnedMesh`es und ein `BatchedMesh` werden angenommen · N2 nachgestellt (3 von 3 rot), Vermutung berichtigt: nicht die offene zweite Seite, sondern ihr
    Aktivwerden zwischen Klick und Zusage · N3 unverändert an `textureResourceBase.ts:107` · N4 unverändert an `StageRenderer.ts:480` · alle vier vorbestehend, N1 schon in 215d33cc · keine offenen Folgen in den Paketen 1 bis 3, »Offene Befunde« leer · Restplan: kein weiteres Paket offen
  - 2026-12-29 Zug 1: Implementierer beauftragt (Runde 0), mittlere Stufe (sonnet), effort medium
  - 2026-12-29 Zug 2: Report FERTIG, zwölf geänderte Dateien, Arbeitsbaum schmutzig · eigener Verify-Lauf exit 0 (`paket-4.verify.log`): 3734 Specs, `display-fullscreen.test.js` 5 von 5 grün, ganze Browser-Suite 136,5 s
  - 2026-12-29 Zug 3: Reviewer beauftragt, Diff in `paket-4.diff` · Urteil: N1 bis N4 behoben, ein »wichtig« (der letzte neue Satz an `StageRenderer.ts:484`, wörtlich aus Schritt 4, gilt nur bis zur Stage des rufenden Listeners), fünf »klein«
  - 2026-12-29 Berichtigung zu Schritt 4: am Code bestätigt, der Wortlaut dort ist falsch, und `docs/stages.md:1370` und `CHANGELOG.md:53` sagen es ebenso falsch (beide aus Paket 2, dieselbe Ursache) · Ziel des Schritts bleibt, dass die TSDoc sagt, was der Code tut
  - 2026-12-29 Zug 4, Runde 1: derselbe Implementierer (Resume, sonnet) bekommt das »wichtig« samt beiden Stellen, dazu die kleinen Befunde zu Pool, Migrations-Schnipsel und Zeilenumbruch sowie den Tippfehler »set set« in der geänderten Config
    · zurück: FERTIG, dazu `StageRenderer.spec.ts` und `docs/stages.md` geändert · Verify exit 0 (`paket-4.verify.log`): 3735 Specs, Fullscreen 5 von 5 grün, ganze Browser-Suite 136 s · Reviewer (`paket-4.review-1.json`, Diff `paket-4.r1.diff`): alles erledigt, ein »klein« offen
  - 2026-12-29 Zug 5: committet als e6a59451, 14 Dateien · Fußzeile der Message um den `BatchedMesh` ergänzt

## Urteil des Reviewers

- N1: behoben, `src/fields/copiesOf.ts:59-72` und `:111`
- N2: behoben, `packages/twopoint5d-testing/web-test-runner.config.js:30-65`; mit echtem Firefox nachgestellt: zwei gleichzeitige Seiten in getrennten Prozessen, zehn weitere Wechsel ohne weiteren Start
- N3: behoben, `src/texture/textureResourceBase.ts:108-111`
- N4: behoben, `src/stage/StageRenderer.ts:483-486`, dazu `docs/stages.md:1370-1372` und `CHANGELOG.md:53`
- klein, offen: `packages/twopoint5d-testing/web-test-runner.config.js:55-60` — im Debug-Modus eines Watch-Laufs von Hand (kein Script des Repos startet einen) landet ab dem zweiten Debuggen in derselben Sitzung die Firefox-Seite in einem
  unsichtbaren Browser, weil der Launcher dort den Context nie schließt; der Kommentar bei `:33-34` nennt den sichtbaren Browser ohne diese Einschränkung. Abhilfe: im Debug-Browser jede Seite ohne Pool öffnen. Das Gate berührt es nicht.

## Nebenbefunde im Volltext

**N1 · medium (geschätzt) · src/fields/copiesOf.ts:35** — `isPlainMesh()` lässt auch `SkinnedMesh` und `BatchedMesh` durch: eine Gruppe von `SkinnedMesh`es mit gleicher Geometrie und gleichem Material nimmt `plantFrom()` als verlinkte Duplikate an, obwohl `FeatureMeshes`
und `bakeImpostor()` beide Klassen ablehnen. `plantFrom()` baut aus Geometrie und Material neue, einfache `Mesh`es (`ImpostorField.ts:880`), deshalb greift auch die Ablehnung in `bakeImpostor()` nicht. Aus Paket 1.

**N2 · medium (geschätzt) · packages/twopoint5d-testing/web-test-runner.config.js:16** — mit zwei Seiten je Browser (`ROOMY`, `concurrency: 2`) lehnt Firefox in `test/display-fullscreen.test.js` Fullscreen-Requests ab; der Browser-Schritt von `pnpm run ci` ist damit auf Maschinen ab
12 Kernen zufällig rot. Aus Paket 3. Bedingungen aus dem Plan: erst belegen, dann beheben; kein Test fällt weg, keiner wird nur per Retry grün; die halbierte Laufzeit aus ce913e9b bleibt, soweit es geht; keine künstliche Last.

**N3 · low (geschätzt) · src/texture/textureResourceBase.ts:108** — das TSDoc von `TextureResourceEvents` sagt, ein `atlasJson`, dessen `meta` kein Objekt ist, werde gemeldet, sobald das Bild da ist, das es nennt; es nennt keines und wird schon beim Schreiben gemeldet, wie das TSDoc
von `AtlasTextureResource#atlasJson` richtig sagt. Aus Paket 3.

**N4 · low (geschätzt) · src/stage/StageRenderer.ts:481** — im TSDoc von `StageRenderer#resize()` fehlt die Ausnahme der abgelehnten späteren Größe: was gilt, wenn die Größe, die ein Listener während des Aufrufs gibt, selbst abgelehnt wird. Aus Paket 2.
