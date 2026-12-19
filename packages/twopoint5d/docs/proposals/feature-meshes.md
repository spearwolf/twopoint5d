# Proposal: feature meshes — the sprite features on models of one's own

Status: **phase A, B, C, D, E implemented** — see the guide parts
["Features on models of your own: `FeatureMeshes`"](../sprites.md#features-on-models-of-your-own-featuremeshes),
["Waves: sway and scroller"](../sprites.md#waves-sway-and-scroller) and
["Dissolve"](../sprites.md#dissolve) in `docs/sprites.md`; held by the specs in `src/meshes/`,
`src/sprites/features/InstanceScale.spec.ts`, `Wave.spec.ts` and `Dissolve.spec.ts` and by the browser test
[`meshes-features.test.js`](../../../twopoint5d-testing/test/meshes-features.test.js). Phase C: the `Grove.ts` of `palm-grove` draws its near palms as one `FeatureMeshes` per growth.
Phase D: the lookbook demo `gale-wood` (§8), its assets and their generators, measured in §8.5.
Phase E: the recipe "Your own 3D models with the sprite features" of the skill `using-twopoint5d` (§10).
Open: the briefing eval of §10, the maintainer's call.

Where the build left the first draft, each stated now in the section named:

1. **`InstanceScale` and `ImpostorScale` stay two features sharing the attribute name `scale`**: a hand-over writes
   one value into both (§3.3).
2. **The parts share the pool's typed array, not three.js buffer objects**: each part builds its own buffer over
   it, so one `update()` uploads the written ranges once per part, N times for N parts; a single upload would
   need a change to the vertex objects. Accepted: the near models are few (§4.1).
3. **A material that is no node material is converted as three's `NodeLibrary#fromMaterial` does it**: a node
   class by `material.type` for MeshBasic, Lambert, Phong, Standard, Physical and Toon, every enumerable key
   copied except the renderer's `_listeners`, a fresh uuid — it shares `color`, `userData` and the like with the
   source; a node material is cloned. The yaw turns the normal in a `setupPosition` override, where three turns
   the normals of its own instancing (§4.2).
4. **The colour stages run on the lit colour inside a `setupOutput` override**, before fog and premultiplied
   alpha, and the program cache key carries the colour graph (§4.3).
5. **A colliding instance attribute is stored as `instance_<name>`**: the pool resolves feature names in
   `touchVO()`, so `touchVO(instance, 'color')` holds; a rename that would change the properties of the instance,
   or whose target name is taken, is refused (§2.5).
6. **Parts from an `Object3D` are its visible meshes (`traverseVisible`)**: a `SkinnedMesh`, an `InstancedMesh` and
   a `BatchedMesh` are refused, and a mirrored part (negative determinant) keeps its winding (§3.1, §5).
7. **`wave({weight: 'top'})` is refused on a mesh kind by its `checkKind`**, which names `'height'` (§3.4).
8. **The noise of `Dissolve` is a value noise over a sin-based hash**: deterministic on a device, not bit-identical
   across GPUs (§3.5).
9. **The context of a mesh stage throws on reading `ctx.frame` and `ctx.uv`**: destructuring them counts as a
   read (§2.2).
10. **Every item of §12 answered moves into its section**; what stays open stays listed there.

## 1. Goal

`FeatureMeshes` stands on its own: a model of one's own, many times, with sprite features — props
of a 2.5D game, crates, lanterns, rocks, a forest without any impostor. It knows nothing of
impostors. An impostor is one partner it pairs well with, through shared data rather than shared
code (§2.3), and the case that showed the need:

A scene of twopoint5d draws its far things as sprites and impostors and its near things as models:
the palms of `palm-grove` are impostors far off and models near the camera. Everything a
palm *does* — sway in the wind, hide where the other form takes over, fade in, flash when hit — has
to look the same in both forms, or the hand-over shows. Without `FeatureMeshes` such an effect is
written twice: once as a feature, once by hand on the material of the model, with its own attribute
for the per-instance data and its own uniform. `palm-grove` lists its `PalmSway` in the sprite kind
and in the mesh kind of its palms, so the sway is written once.

`FeatureMeshes` closes the gap: **a feature is written once and runs on sprites and on models.**
A model of one's own — a `BufferGeometry` from a `.glb` with its material — is drawn instanced, one
draw call per part however many instances, and every instance is a handle with the same methods a
sprite of the same features has: `setPosition()`, `yaw`, `visible`, `setFlash()`, `dissolve`.

What a reader should take away in one line, and what the catalog entry and the skill recipe lead
with (§10): *`FeatureSprites` draws your pictures, `FeatureMeshes` draws your models — with the
same features.*

The measures of the goal:

- one draw call per part of a model per `FeatureMeshes`, independent of the number of instances;
- a feature that runs on both forms is one `defineFeature()`, listed in a sprite kind and in a mesh
  kind, with no code of the page between them;
- a feature that cannot run on a model is refused when the kind is defined or its material built,
  with a message that names the feature and the fix — never drawn wrong;
- the hand-over of `palm-grove` writes the same attribute values into the sprite and into the mesh
  instance, nothing converted (§7, phase C).

## 2. Concepts

### 2.1 What the library already has

- **Instancing a geometry of one's own.** `InstancedVOBufferGeometry` takes a `BufferGeometry` as
  its base and a vertex object pool for the instances (`src/vertex-objects/InstancedVOBufferGeometry.ts`,
  the constructor form `[pool | descriptor | description, capacity, BufferGeometry]`). The base
  attributes — `position`, `normal`, `uv`, `color` — are copied as they are; the instance data lives
  in the pool. Nothing in the library uses this form with features yet.
- **Several geometries over one pool.** `InstancedVertexObjectGeometry` takes an existing
  `VertexObjectPool` for its instances, so a second geometry over the same pool draws the same
  instances, the data written once ([`pool-groups.md`](pool-groups.md) §1, "Not for"). A model of
  three parts — trunk, crown, fruit — is three geometries over one pool: one handle per tree.
- **The feature contract** ([`sprite-features.md`](sprite-features.md),
  `src/sprites/SpriteFeature.ts`): attributes, methods, uniforms, textures, and stages in slots. Of
  the slots, `mesh` (after the placement, in the local space of the mesh), `color` and the data-only
  features (`InstancePosition`, `Yaw`) mean the same on a model as on a quad.

### 2.2 A mesh kind

`defineMeshKind({features})` merges features as `defineSprite()` does — names, requires, uniforms,
the one instanced description — but has no base: the base is the geometry handed to `FeatureMeshes`.
The slots a mesh kind takes and refuses:

| slot | on a mesh kind | why |
| --- | --- | --- |
| `attributes`, `methods`, `initialize`, `uniforms`, `textures`, `requires`, `checkKind` | taken | data and handle work the same |
| `mesh` | taken, after the placement | the slot of sway, hide, mirror; reads the vertex in the local space of the mesh |
| `color` | taken, on the lit colour of the material (§4.3) | tint, fade, flash, dissolve act on what the material made |
| `frame`, `frameStage`, `local`, `uv`, `colorSource`, `placement` | refused | a model has no frame, no quad space and no colour source; its colour is its material's, its placement is built in (§2.3) |
| `emissionSource`, `emission` | refused in this proposal | §11 |

A feature that reads `ctx.frame` or `ctx.uv` from a stage is refused when the graph of a mesh
material is built, naming the feature — the stage context throws on the read, and destructuring the
property counts as one: `wave({weight: 'top'})` reads the uv of the quad and the
mirror of the frame, and on a model it says to take `wave({weight: 'height'})` (§3.4). No feature
carries a marker of where it runs: the slots it fills and the context it reads decide.

`checkKind` is shown a `SpriteKindShape` whose `base` is `undefined` for a mesh kind, so a feature
that only makes sense on a quad can say so in its own words.

### 2.3 The placement is built in

A sprite kind picks one placement — billboard, flat, axis, impostor — that maps the quad into the
mesh. A model needs one placement only: turn, scale, move. `FeatureMeshes` builds it in and reads
the data features the kind lists:

- `InstancePosition` — required in every mesh kind; `defineMeshKind()` refuses a kind without it;
- `Yaw` — optional, a turn about +Y;
- `InstanceScale` — new, optional, one uniform scale per instance (§3.3).

The placement turns the **normal** with the same yaw, so a lit material stays lit right. The data
features are the ones an impostor of the same object lists, by the same attribute names, so the
hand-over copies values 1:1. A full rotation per instance is left out (§11).

### 2.4 Who owns what

- The **geometry** handed in stays the caller's; its attributes are copied into the instanced
  geometry, as `InstancedVOBufferGeometry` does today.
- The **material** handed in stays the caller's and is never changed: `FeatureMeshes` derives its own
  from it (§4.2) and disposes that one with itself. The same instances can be drawn with another
  source material later — `setMaterials()` (§3.1) — as the overdraw view of `palm-grove` swaps the
  material of its near palms (`Grove.ts`, `#applyLook()`).
- Textures declared by features stay the caller's, as on sprites.

### 2.5 Names of base and instance attributes

A geometry of one's own brings attributes the quad of a sprite does not: a `.glb` names its vertex
colours `color`, and `Tint` names its instance colour `color` too. `InstancedVOBufferGeometry` lets
the later route cover the other without a word. `FeatureMeshes` resolves the clash instead of
refusing it, since a tinted tree with vertex colours is an ordinary case:

- a stage that asks `ctx.attribute(name)` gets the **instance** attribute of a feature where one of
  that name exists, the base attribute otherwise — the feature's view of its own data wins;
- the base attribute stays where the material reads it — `vertexColor()` reads the vertex colours of
  the model, untouched;
- on the geometry a clashing instance attribute is stored as `instance_<name>`; the pool of
  `FeatureMeshes` resolves feature names in `touchVO()`, so the sprite idiom `touchVO(instance, 'color')`
  marks it. A rename that would change the properties of the instance handle (an attribute of one
  value, or one whose `get…()` and `set…()` take their names from it) or whose target name a base
  or instance attribute holds already is refused, naming the feature.

The handle API and `attributeUsage` keep the feature's names (`color`, `visible`, `scale`), so a
sprite and a model instance of the same features are written alike.

## 3. API

### 3.1 `defineMeshKind()` and `FeatureMeshes`

```ts
const Tree = defineMeshKind({
  features: [InstancePosition, Yaw, InstanceScale, wave({weight: 'height'}), Dissolve, Visible, Flash],
});

const oaks = new FeatureMeshes(Tree, {
  parts: gltf.scene.getObjectByName('oak_curl'), // an Object3D: every Mesh under it is a part
  capacity: 400,
});
scene.add(oaks); // a Group with one mesh per part

const oak = oaks.createInstance()!;
oak.setPosition(12, 0, -40);
oak.yaw = 1.2;
oak.scale = 1.1;
oak.dissolve = 1; // invisible, then eased to 0 by the page: it grows in
oaks.update(); // uploads what changed, as FeatureSprites#update() does

oaks.setUniform('waveAmplitude', 0.4);
oaks.setUniform('time', t);
```

- `parts` takes an `Object3D` (every visible `Mesh` under it, found by `traverseVisible()`, each with
  its world matrix relative to the root baked into its copy of the geometry; a mirrored part, whose
  matrix has a negative determinant, keeps its winding) or a list `{geometry, material}[]`. A
  `SkinnedMesh`, an `InstancedMesh` and a `BatchedMesh` are refused.
- `FeatureMeshes extends Group`; its children are one `Mesh` per part, all over one pool.
- The handle API mirrors `FeatureSprites` by name where the meaning is the same: `createInstance()` /
  `freeInstance()` beside `createSprite()` / `freeSprite()`, `instancePool` beside `spritePool`,
  `update()`, `setUniform()`, `bindUniform()`, `unbindUniform()`, `getTexture()`, `setTexture()`,
  `touchTexture()`, `attributeUsage`, `dispose()`.
- `setMaterials(source)` — a material or one per part — draws the same instances with other source
  materials, derived as in §4.2; the derived materials are kept per source and disposed with the
  `FeatureMeshes`, so a view switched back and forth derives each once.
- `capacity` is fixed; a full pool warns once, as `FeatureSprites` does before it grows. Growth is
  left out (§11).
- Types: `MeshKind<Api>`, `MeshKindApiOf<K>`, `MeshInstanceOf<K>`, `FeatureMeshesOptions`, beside the
  sprite types of the same pattern.

### 3.2 Features that run on both

These existing features are made to run on a mesh kind, each checked by a spec and a browser test
on both forms (§9): `InstancePosition`, `Yaw`, `Visible`, `Tint`, `Fade`, `Flash`, and `wave()` with
the weight of §3.4. A feature of one's own runs on both if it keeps to the slots of §2.2 —
[`sprites.md`](../sprites.md), "Writing a feature", gains the rule.

### 3.3 `InstanceScale`

A data feature: one float `scale` per instance, 1 for a new one, read by the built-in placement of
a mesh kind. On a sprite kind no placement reads it; the impostor keeps `ImpostorScale`. The two
stay two features that share the attribute name `scale`, so a hand-over writes the one value into
`sprite.scale` and `instance.scale` alike.

### 3.4 `wave({weight: 'height'})`

A third weight beside `'top'` and `'uniform'`: the offset grows with the square of the height of
the vertex above the instance position, over a uniform `waveHeight` (the height at which the full
amplitude is reached, in units of the mesh):

```text
weight = clamp((vertex.y − instancePosition.y) / waveHeight, 0, 1)²
```

Beside the axes `'x'`, `'y'` and `'z'`, `axis: 'wind'` moves the vertex along a direction in the
XZ plane held by the shared uniform `windDirection` (a vec2, normalized by the stage, start `[1, 0]`;
the stage divides by `max(length, ε)`, so a zero direction is calm, not NaN):
the wind of `palm-grove` blows diagonally, and a forest whose wind turns needs no rebuild. Gusts stay
the page's: it swells `waveAmplitude` over time, as `swaying-grass` does — the guide's recipe shows
it, from a breeze to a storm.

`waveHeight` is floored at ε as well: at 0 the foot stays and everything above it sways by the full
amount, never 0/0.

`weight: 'top'` on a mesh kind is refused by the `checkKind` of the feature, which names
`'height'`.

It reads no frame and no uv, so it runs on a mesh kind and on an impostor sprite alike — the sway of
a tree is one feature for its model and its impostor. The phase stays `waveFrequency · (x + z) −
waveSpeed · time`, so one gust front runs through grass on `'top'`, impostors and models on
`'height'`, as long as they share the uniforms.

### 3.5 `Dissolve`

A new feature, the first written for both forms from the start:

- attribute `dissolve`, dynamic: 0 whole, 1 gone;
- uniforms `dissolveScale` (noise cells per unit), `dissolveEdge` (width of the glowing edge, in the
  units of the threshold), `dissolveEdgeColor` (vec3, may exceed 1 for a bloom);
- a colour stage in a new band `ColorOrder.Dissolve` after `Flash`: a value noise over the **base
  position** of the vertex — the quad space on a sprite, the model space on a mesh — scaled by
  `dissolveScale`; a fragment whose noise lies below `dissolve` is cut, one within `dissolveEdge`
  above it is mixed towards the edge colour.

The base position is the same on every frame of a sprite and every pose of a model, so the pattern
holds still while the object moves. The noise is a value noise over a sin-based hash: the same on
every frame and deterministic on a device, not bit-identical across GPUs.

## 4. How it works

### 4.1 The geometry

One `InstancedVOBufferGeometry` per part, over one `VertexObjectPool` built from the kind's instanced
description. The parts share the typed array of the pool, not three.js buffer objects: each part
builds a buffer of its own over it, so each part holds its own GPU copy of the instance buffers — N×
the memory for N parts — and one `update()` uploads the written ranges once per part — a model of
three parts uploads them three times. A single upload would need a change to the vertex
objects; the near models are few, and it is left as it is.

### 4.2 The material

For each part, `FeatureMeshes` derives a node material from the one handed in:

- a `NodeMaterial` is cloned;
- any other material is converted as `NodeLibrary#fromMaterial` of three.js does it: the node class
  by `material.type` (MeshBasic, Lambert, Phong, Standard, Physical, Toon), every enumerable key
  copied except `_listeners` of the renderer, a fresh uuid. The copy shares `color`, `userData` and
  the like with the source; a material of another type is refused.

On the derived material:

- `positionNode` = the mesh stages over the built-in placement of `positionLocal`;
- the normal and the tangent are turned by the yaw of the placement in a `setupPosition` override,
  in the vertex stack, where three.js turns the normals of its own instancing;
- the colour stages act on the lit colour (§4.3);
- the uniforms and textures of the features are held as in `FeatureSpritesMaterial`, with the same
  rebuild rules.

The code both materials share lives in `src/sprites/stageContext.ts` — the context of a stage, which
names the kind and its holders in its refusals (`sprite kind`, `these sprites`; `mesh kind`, `these
meshes`), and whether a stage is active by its textures —, the merge of the features of both kinds
in `src/sprites/mergeFeatures.ts`; the sprite material keeps its behaviour, held by its specs.

### 4.3 Colour after the light

On a sprite, the colour stages run on the colour of its source, and a light (`impostorLight`) is
itself a stage at `ColorOrder.Light`. On a model the material lights the colour, and the colour
stages run on the result, inside a `setupOutput` override that hands them the lit colour before fog
and premultiplied alpha: a tint tints the lit model, a flash whitens it, a dissolve cuts it. The
program cache key carries the colour graph (`customProgramCacheKey`). The
band `Light` is thereby empty on a mesh kind; a feature that lights in that band reads the frame of
an impostor and is refused (§2.2).

### 4.4 Draw calls

One draw call per part, and one per pass of three.js that draws it (a shadow map, if one is used).
`palm-grove` draws at most 3 × 3 mesh draw calls for its near palms, none for a growth without near
palms (three.js skips a draw of no instances), and culls them by a sphere around the near palms of
each growth.

## 5. Module, ownership, refusals

- `src/meshes/`: `defineMeshKind.ts`, `FeatureMeshes.ts`, `FeatureMeshesPool.ts` (the pool that
  marks a renamed attribute by its feature name), `meshMaterial.ts` (the derived material),
  `toNodeMaterial.ts` (the clone or conversion of the source), `meshPlacement.ts` (the built-in
  placement), `resolveParts.ts` (the parts of an `Object3D` or a list, checked) and
  `instanceAttributeNames.ts` (the `instance_<name>` renames), specs beside them; `InstanceScale` and `Dissolve` in `src/sprites/features/`, since they
  are features like the others. Exported from the package root and from `public-api.ts` of the new
  module, as the other modules do.
- Refusals, each a `TypeError` or `Error` that names the kind or feature and the fix:
  - a mesh kind without `InstancePosition`;
  - a feature with a slot a mesh kind refuses (§2.2), naming the slot;
  - `Orientation`, which the built-in placement does not read, naming `Yaw`, and `SegmentEnd`;
  - a stage that reads `ctx.frame` or `ctx.uv` on a mesh material, naming the feature —
    destructuring counts as a read;
  - a source material that sets its own `positionNode`, `vertexNode`, `outputNode` or
    `fragmentNode`: three would overwrite the placement, bypass it, replace the staged colour or the
    lit colour the stages run on; the fix is a mesh or colour stage of a feature;
  - `parts` without a single `Mesh`, naming an invisible root; a `SkinnedMesh`, an `InstancedMesh` or
    a `BatchedMesh` as a part; a part with morph targets;
  - a part whose geometry lacks `position`.
- A part mesh answers no ray: three would hit the model at the origin, where no instance need stand.
  A `clone()` of a derived material keeps the placed vertex and drops the turned normal and the colour
  stages; `FeatureMeshes` never clones one.

## 6. Approaches considered

- **A material helper** (`featureMeshMaterial(material, features)`): applies the stages and holds the
  uniforms, and leaves the instances to the caller's `InstancedMesh`. Smallest, with a precedent in
  `sampleAtlasFrame()`. Not taken: every per-instance value — dissolve, flash, hide — stays hand-made,
  which is the double wiring this proposal is for, and the instances get no handle a sprite would
  recognise.
- **`FeatureMeshes`** — taken: it costs a class and a pool of its own, which
  [`sprite-and-texture-roadmap.md`](sprite-and-texture-roadmap.md) §2 asks such an idea to earn. It
  earns it by symmetry: the pool, the geometry over a geometry of one's own and the feature contract
  exist; what is new is the material and the built-in placement.
- **A model as a sprite base**: a `SpriteBase` built from the geometry. Not taken: normals and vertex
  colours would have to run through every stage, and the material of the `.glb` would be replaced by
  a sprite material that knows none of it.

## 7. Phases

| phase | what | done when |
| --- | --- | --- |
| **A** — the core | `defineMeshKind()`, `FeatureMeshes`, the derived material, the built-in placement, `InstanceScale`; `InstancePosition`, `Yaw`, `Visible`, `Tint`, `Fade`, `Flash` on meshes; the refusals of §5; guide section, catalog entry, specs, browser test | a model of three parts draws 1 000 instances in 3 draw calls under both renderers, and each listed feature looks the same on a model as on a sprite |
| **B** — features for both | `wave({weight: 'height'})`, `Dissolve`; their guide sections and catalog entries | the browser test shows a sprite and a model swaying and dissolving alike |
| **C** — `palm-grove` onto it | the near palms are a `FeatureMeshes` per growth of a mesh kind that lists the sprite kind's `PalmSway`; the hand-over writes one place into sprite and instance | the demo looks as with an `InstancedMesh` per part, with the same draw counts, and the sway is one feature listed in both kinds |
| **D** — `gale-wood` | the demo of §8, its assets and their generators | the measures of §8.5 |
| **E** — the agent package | the skill recipe of §10, `CAPABILITIES.md` through the catalog | §10 |

Phase C was measured on 2026-12-18 against a reference build of the same page with an `InstancedMesh`
per part: the four views of `palm-grove` (near, away, overdraw, high) draw 81, 92, 79 and 33 calls and
283 356, 304 968, 279 386 and 28 288 triangles, with 54, 54, 54 and 0 palms as meshes, as the reference
does, under WebGPU (Chromium) and WebGL 2 (Firefox) alike; their pictures differ from the reference's by
at most 0.022 % of the frame (225 of 1 024 000 pixels), all of it in the animated bar at the top of the
page.

Phase D was measured on 2026-12-19: the draws of `gale-wood` hold when its grass is doubled and grow
only with the chunks in view when its trees are; the numbers stand in §8.5.

Phase E was written on 2026-12-19: the capability map lists `FeatureMeshes` under "glTF model", "2.5D
strategy game" and "Website visual" through its catalog entry since phase A; the skill gained the
recipe "Your own 3D models with the sprite features", a row of `SKILL.md`'s table for the hand-rolled
`InstancedMesh`, a line among its combinations, and `FeatureMeshes` in the glTF section of
`references/assets.md`.

Every phase carries its own guide text and catalog entry; none waits for E. The guide and catalog
grow in the same commit as the feature they describe.

## 8. Lookbook demo: `gale-wood`

Working title; the name is open.

### 8.1 What it is

A large, painted forest in the wind, cosy to look at and strange in its inhabitants. One slider
drives the wind from a breeze to a storm; trees, grass and flowers sway under one gust front;
leaves and blossoms tear off and fly. Small blue folk hide among the trees; a click makes one flash
and dissolve, and it turns up elsewhere later. Trees and flowers grow in by dissolving when the
forest is planted.

It is the showcase of the whole library in one scene: models (`FeatureMeshes`) near the camera,
impostors far off, sprites for grass, flowers and folk, particles for leaves — all under the same
wind and the same dissolve.

### 8.2 The look

- **Mood: cosy and happy.** Golden-hour light, warm autumn colours — orange, ochre, rose — with
  shadows in a soft violet; a haze into the depth. Lantern-like flowers glow in the shade (sprites
  with `Emissive` under a bloom).
- **Technique: acrylic game art.** Painted textures with visible brush strokes, flat lighting in a
  few soft steps (as `palmShade` lights the grove). No outlines from a shader; the
  look comes from the textures and the light function of the demo. The private NPR package of the
  maintainer is not used. The warm rim once planned here is left out: an `ImpostorShade` is not told
  the view direction, and a rim taken from the camera position would light a sprite and its model apart.
- **The inhabitants: strange, not round.** Twisted and spiral trunks, crowns in odd shapes, fruit
  bodies that look like closed eyes, lantern flowers. The blue folk are angular and spindly, with
  long limbs, pointed silhouettes and large blank eyes — gothic with a touch of cute. Their
  attitude borrows from the ink-and-shadow worlds of independent and stop-motion animation; they
  copy no existing character: no horned mask, no pumpkin king, no white caps or mushroom houses.
- **No classic fantasy set dressing**: no elves, castles, dragons or runes.

### 8.3 What it draws

| element | drawn as | features |
| --- | --- | --- |
| trees, 2 to 3 strange species | `FeatureMeshes` near the camera, impostors far off | `wave({weight: 'height'})`, `Dissolve`, `Visible` for the hand-over |
| firs, 1 to 2 species | as the trees | as the trees |
| grass tufts | sprites on `gridBase()` | `wave({weight: 'top'})` |
| flowers, lantern flowers | sprites | `wave({weight: 'top'})`, `Dissolve`, `Emissive` on the lanterns |
| the blue folk | animated sprites | `AnimatedFrames` (peeking), `Flash`, `Dissolve`, picked through a `PickRegistry` (§8.4) |
| leaves and blossoms | `ParticleEmitter` | emission rate and speed from the wind |
| ground, sky | meshes of the demo | — |

The near/far hand-over follows the pattern of `palm-grove`: a budget of near models, the nearest
first, picked again after the camera moved, with a margin against flicker. It stays code of the
demo (§11).

### 8.4 The camera and the controls

- **An automatic flight** on load, through `CameraRig` and `rig.track()`: lean back and watch.
- **A map view** from above, with `MapControls` of three.js: pan and zoom, click the folk with the
  pointer.
- **WASD on foot and in flight**, with `PointerLockControls` of three.js: a crosshair in the middle of
  the screen picks.
- **Picking the folk**: the folk are sprite targets of a `PickRegistry` through a `SpritePicker`;
  the trunks of the near trees are registered as its occluders, as invisible proxy prisms of the
  outlines of their bark in bands up to the height of the folk, that follow the near models, so a folk
  hidden wholly behind a trunk is not taken through it. Prisms, not cylinders: the silhouette of these
  twisted, knotted and flared trunks reaches up to twice their mean radius, so a cylinder let clicks
  through the bark and hid peeks that were out. A model of a `FeatureMeshes` is no raycast target
  itself (§11).
- A panel: the wind (breeze → storm), the camera mode, replant, a quiet count of the folk found.

The controls of three.js stay in the demo; a 3D walk or fly control of the library would be a
proposal of its own.

### 8.5 The measures

- Draw calls per frame grow with the area of the wood in view, not with how densely it is planted:
  they are a sum over kinds, parts and the chunks in view, as in `palm-grove`, so more grass in the
  same chunks adds none, while more trees at the same least distance cover more ground and add the
  draws of its chunks (120 → 160 in the clearing at 12 000 trees, below). The demo shows them in its
  panel through `renderer.info`.
- The forest holds 6 000 trees at least 4.5 m apart around a clearing of 12 m, 30 333 tufts of grass and
  2 423 flowers and lanterns in a disc of 120 m round it, and at most 120 trees as models.
- Measured on 2026-12-19 on the machine the earlier checks of `gale-wood` ran on (an NVIDIA GeForce
  RTX 4070 Ti, Linux), at 1280 × 720 and a device pixel ratio of 1, in four views: the
  clearing (camera at 7, 2.2, 5), near on foot inside the wood (4, 1.6, 6), over the canopy as the
  flight sees it (70, 26, 20) and the map, 60 m up. Twice the grass is every tuft with a twin 0.6 m off
  in the same chunk; 12 000 trees are a planting of the page's own at the same least distance. Draws
  and triangles from `renderer.info`, as the panel counts them:

  | view | 6 000 trees | 6 000, 2× grass | 12 000 trees | 12 000, 2× grass |
  | --- | --- | --- | --- | --- |
  | clearing | 120 draws, 718 k triangles | 120, 921 k | 160, 714 k | 160, 957 k |
  | near on foot | 113, 651 k | 113, 825 k | 152, 652 k | 152, 834 k |
  | canopy | 127, 563 k | 127, 806 k | 175, 610 k | 175, 853 k |
  | map | 79, 354 k | 79, 597 k | 81, 325 k | 81, 568 k |

  Under WebGPU (Playwright's Chromium) and WebGL 2 (Playwright's Firefox) the draws are the same in
  every cell; the triangles differ by at most 6 %, as far as the hand-over had made a few trees more or
  fewer into models in that moment. Over one loop of the flight at 6 000 trees the draws ran from 72 to
  132 and the triangles from 449 k to 736 k.
- So the draws follow the chunks in view, not the trees: twice the grass in the same chunks leaves
  every count of draws as it was, and only the triangles grow. Twice the trees at the same least
  distance cover twice the ground, so the disc of the wood is √2 as wide and holds more chunks of 120 m —
  the stage held 218 `FeatureSprites` at 6 000 trees and 371 at 12 000 — and those in view add their
  draws; on the map, which sees about the same chunks either way, 79 became 81.
- The frame time, uncapped under WebGPU (`--disable-frame-rate-limit`, no vsync), the median frame
  interval over 3 s: 1.3 to 1.6 ms in all sixteen views, the 90th percentile at most 2.0 ms. Under
  WebGL 2 Firefox held its frame interval of 17.06 ms in every view; it does not draw uncapped, so that
  number says only that the frame fits. Phones were not measured.
- The demo runs under WebGPU and WebGL 2; on phones the adaptive resolution of the display carries
  it.
- Every asset has its generator under `apps/lookbook/assets-src/` and its output committed under
  `apps/lookbook/public/assets/gale-wood/`, documented in `apps/lookbook/assets-src/README.md`.
  Who holds the brush, by surface (agreed 2026-12-18):
  - **Blender** builds every shape — the trees, the firs and the folk — from seeded `bpy` scripts, as
    `blender_palms.py` does. The folk are a model whose frames Blender renders, as the figures of
    `emissive-maze`, so that the frames of their animation agree with each other.
  - **ComfyUI** paints, as curated sources under `assets-src/gale-wood/raw/` with a `source.json` each;
    no generator calls it. It paints brush stamps — bristle strokes and smears of acrylic in a few
    widths — and the single motifs: blossoms, lantern flowers, leaves, the sky, the paint of the folk.
  - **Code** paints the surfaces that tile — bark, ground, the swatches of the crowns — with the brush
    of `palm-grove/paint.mjs`, dabbing the stamps of ComfyUI instead of its synthetic bristles, so the
    tiles close by construction; it cuts the motifs free, cleans their alpha edges and packs the atlases.
  - As in `palm-grove`, no texture carries the sun: the golden light, the violet shade and the soft
    steps are the light function of the demo, so a tree looks the same as a model and as an impostor.
    The one exception are the folk: a sprite cannot be relit, so the light of their frames is baked.

## 9. Tests

- Specs in `src/meshes/`: the merge of a mesh kind and every refusal of §5; the handle API; the
  shared pool across parts (one write, every part sees it); the derived material leaves the source
  material untouched.
- Specs for `InstanceScale`, `wave({weight: 'height'})` and `Dissolve` beside the other features.
- The allocation specs cover `FeatureMeshes#update()` as they cover `FeatureSprites#update()`.
- A browser test in `packages/twopoint5d-testing`, under WebGPU and WebGL 2: a model of several
  parts with each feature of §3.2 and §3.5 beside a sprite of the same features, compared by pixels;
  the draw count of 1 000 instances.
- The lookbook's demo metadata names `gale-wood` with the exports it constructs, as the existing
  check over demos and exports requires.

## 10. Docs and agent package

So that an agent reading the package sees at once what the feature is for and uses it:

- **Guide**: a section "Features on models of your own: `FeatureMeshes`" in
  [`docs/sprites.md`](../sprites.md), user-first — a forest of `.glb` trees in the wind as the first
  recipe, the hand-over from an impostor as the second, then the cheat sheet of what runs on a mesh
  kind, then the reference. "Writing a feature" gains the rule of §2.2.
- **Catalog**: an entry for `FeatureMeshes` whose "Good for" names the cases an agent searches by
  — "my own 3D models, many of them, with sway / fade / flash / dissolve", "the near models of an
  impostor forest", "props of a 2.5D game"; "Not for" names a single model (a plain `Mesh`) and
  skinned characters. Entries for `Dissolve` and the new weight of `wave()`. `combinesWith` links
  impostors, waves, visibility, fade and flash.
- **Skill**: a recipe in `skills/using-twopoint5d/references/recipes.md` — "Your own 3D models with
  the sprite features" — because agents read the capability map and the recipes far more often than
  catalog entries (briefing eval of 2026-12-09).
- **Briefing eval** (optional, the maintainer's call: it costs runs): a brief "a forest of my
  `.glb` trees, swaying, growing in" counts whether an agent reaches for `FeatureMeshes` or hand-rolls
  an `InstancedMesh` with its own attributes.

## 11. Left out

- **Emission on a mesh kind**: the lanterns glow as sprites. A model that writes the `emissive`
  output under MRT is a step of its own.
- **A full rotation per instance** (`Orientation`): trees and props turn about +Y.
- **Growing capacity**: a fixed capacity with a warning, as sprites had before they grew.
- **Picking a model instance**, and raycasting it: the instances are placed in the shader, so three's
  `raycast()` sees only the base geometry at the origin. A page that needs the models as occluders
  registers proxies (§8.4); picking and raycasting instances are a step of their own.
- **Skinned models**: instancing a skeleton is out of reach of this design.
- **The near/far hand-over as a library feature**: after `gale-wood` it is written twice, in two
  demos; that makes it the next candidate, in a proposal of its own.
- **Passes** (shadow, reflection) of a mesh kind.

## 12. Left to the builder

Open after phase D:

- whether three's shadow maps take the `positionNode` of a mesh kind (§11 leaves passes out). `gale-wood`
  did not need to find out: it casts no shadows, and its floor is lit by the light function of the demo
  alone, the trees standing on the painted ground.
