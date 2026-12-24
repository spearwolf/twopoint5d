# Proposal: emissive glow — `Emissive`, an emissive bloom per stage, an emission ramp for particles

Status: **implemented** — the guide parts "Glow: emissive sprites with bloom" and "Particles" in
[`sprites.md`](../sprites.md) and "Glow only where it says so" and "More than the color: MRT" in
[`stages.md`](../stages.md) carry it; the browser tests `sprites-emissive.test.js`,
`emissive-mrt-ground.test.js` and `particles.test.js` in `packages/twopoint5d-testing/test/` and the
specs beside `Emissive.ts`, `emissiveBloom.ts`, `FeatureSpritesMaterial.ts`, the passes and
`src/particles/` hold it; the demo is `emissive-maze` of the lookbook.

Where the build left the first draft:

1. **The map is a feature of its own, `EmissiveMap`.** A feature with an unset texture drops out of
   the material graph, so a map cannot be optional within `Emissive` (§3.1).
2. **A material hands its emission to three only while the renderer has an MRT** — an override of
   `setup(builder)` in `FeatureSpritesMaterial`. Without an MRT the `mrtNode` of the caller passes
   unchanged; under one the emission is merged into it. Up to 0.187 three answered a material's
   `mrtNode` alone as the output in a target without MRT, and naming `output` in it did not mend a
   plain render target (§4.2); 0.188 keeps the color there, and nothing reads the emission.
3. **The renaming of uniforms in the copy of a pass wraps the emission slots too** — `emissionSource`
   and `emission` read the renamed uniforms with the color of the context (§4.3).
4. **The emission is written straight, `vec4(emission, color.a × opacity)`, and the output `emissive`
   blends with the material's own blending** (`MaterialBlending`): an opaque material overwrites, a
   transparent one blends it as its color, an additive one adds. WebGPU and WebGL 2 agree only this
   way (§2.2, §4.2).
5. **`createEmissiveBloom()` answers the alpha `max(pass.a, min(max(glow.rgb), 1))`.** three's
   `renderOutput` unpremultiplies, so a glow outside the drawn pixels would vanish; over lower layers
   of a director the halo blends as a light of that coverage (§3.2, §4.4).
6. **The cost bar of §9 is not met as worded.** Measured in the demo `emissive-maze` (1920 × 1080,
   RTX 4070 Ti, GPU median): emissive 0.786 ms, the composed luminance recipe 0.590 ms, no bloom
   0.393 ms, a luminance bloom as the own post-process of the stage 0.786 ms. It equals a luminance
   bloom in the same per-stage position; the extra over the composed recipe is the per-stage
   post-process path, not the attachment (one attribution run, p10 to p90 overlapping) (§9).
7. **Particle cost**: a step of 5000 particles went from 0.157 and 0.160 ms to 0.169 ms (+7 %), also
   for emitters without a ramp, which write zeros (§4.5).
8. **The fallback of §5, a second draw, was not built**: Phase 0 showed that MRT holds under both
   backends (§4.2, §5).
9. **The lookbook demo is `emissive-maze`** — a maze, a mirror floor and a maintenance bot that welds;
   the mirror image of its walls and of the sparks is a flipped copy built in the page (§10).
10. **The emission slots have types of their own**, `SpriteEmissionContext` and `SpriteEmissionStage`,
    not `SpriteStage<'vec3'>`: an emission stage reads the color of the kind, `ctx.color`, as the
    source does (§4.1).
11. **The material keys its program by its emission** — `customProgramCacheKey()` — since three
    hashes only the `…Node` properties of a material (§4.1).

Step 3 of §4.13 of [`sprite-and-texture-roadmap.md`](sprite-and-texture-roadmap.md) and the row "the
`Emissive` feature and a selective bloom" of its §8; the Trello card "2D-Sprites mit emissivem
Glow" (list `sprites`). Steps 1 and 2 — the recipe `Tint` above 1 plus
`createBloomOutputNodeBuilder({threshold: 1})` — are built
([`fade-flash-axis-billboards.md`](fade-flash-axis-billboards.md) §6) and stay.

Two scenes ask for it now, both from the list "demos, hero!":

- **a teaser** — fireworks: an explosion, sparks that glow and cool down over their life, white-hot to
  orange to red to dark;
- **a maze** ("map2.5 maze") — figures in a maze glow: eyes, stripes, a visor. The walls and the
  floor do not glow.

## 1. Goal

The recipe glows by luminance over the whole picture of a stage, and that falls short three ways:

- the sprite gets brighter itself — what glows is what is brighter than white;
- a saturated color needs a large factor to pass the threshold: about 5 for red, 14 for blue
  (`fade-flash-axis-billboards.md` §6.2);
- nothing but the color can glow: not a part of a sprite an emission map picks, not a color the
  sprite does not show.

| who | what they get | § |
| --- | --- | --- |
| a figure whose eyes or stripes glow | `Emissive` with `EmissiveMap`: only where the map is lit, in the map's color | 3.1 |
| a spark, a laser, a neon sign that glows whole | `Emissive` without a map: the sprite glows in its own color | 3.1 |
| a hit, a pulse, a light switched off | the emission of each sprite — color and intensity — set like a `Tint` | 3.1 |
| a glowing figure above a mirror floor | its reflection glows too, dimmed as the reflection is; its shadow does not | 4.3 |
| a stage that glows only where it says so | `stage.postProcess = createEmissiveBloom()` | 3.2 |
| fireworks | `emission` in a `ParticleDef`: a ramp of color and intensity over the life of a particle | 3.3 |

## 2. Concepts

### 2.1 Emission is a second output, not a brighter color

A sprite with `Emissive` writes two colors in one draw: its color, as it does today, into the
output of the pass, and its emission into a second output, `emissive`, of the same pass (three's
MRT). The color stays as the color stages made it — `Emissive` does not brighten the sprite. The
bloom of the stage reads the `emissive` output alone, and adds what it spreads to the picture.

Everything else on the stage — sprites without `Emissive`, tiles, meshes of one's own — writes no
emission and glows not at all, whatever its luminance.

### 2.2 What a sprite emits

```
base     = emissiveMap at the frame uv          — with a map
         = the color of the sprite after the color stages of its kind, rgb   — without one
           (before the band ColorOrder.Pass: a pass acts on the emission through emission stages, §4.3)
emission = base.rgb × emission.rgb × emission.intensity
written    vec4(emission, coverage), blended as the material blends its color
```

- **coverage** is the alpha of the sprite after every color stage of its material — `Fade`, `Tint`'s
  alpha, a pass's `Darken`. The emission is written straight with the coverage beside it, and the
  blending of the material weighs it as it weighs the color: a transparent material by the
  coverage, an opaque one not at all, as its color. A faded spark on a transparent material does not
  glow on as a ghost; a sprite hidden by `Visible` draws no fragment and emits nothing.
- The emission may lie above 1; the intensity is how a glow gets strong without a threshold.
- Without a map the base is the color the sprite shows, so a spark glows in its own color, and
  `Tint` and `Flash` color its glow along with it.

### 2.3 Per stage

The glow is a post-process of one stage (`Stage2D#postProcess`, built:
[`stage-post-process.md`](stage-post-process.md)). Its `build()` gets a scene pass made for it
alone and configures its MRT there; nothing changes in `StageRenderer`, `StageDirector` or
`RootRenderPipeline`. The stage glows wherever a stage with a post-process draws — as a layer of a
director, under a composing renderer, alone (`docs/stages.md`, "Where it draws").

A glow across the composition of several stages is not part of this proposal (§9).

### 2.4 Settled in the discussion, and why

- **Per stage, not per composition**: enough for both scenes, and it needs no change of the
  renderer. The composite of a `StageRenderer` holds no `emissive` output any more.
- **A map and a value per sprite, both**: a figure needs a map, a spark a value; `Emissive` and
  `EmissiveMap` take both, multiplied.
- **Reflections glow**: a glowing figure over a polished floor must glow in its mirror image too.
- **A ramp over the life of a particle**, not one value: a firework spark cools down.
- **MRT first, a second draw as fallback** (§5, §6).

## 3. API

The names are those of the build; none of them moved.

### 3.1 `Emissive` — a sprite feature

```ts
export interface EmissiveApi {
  /** The red of the emission color. Part of `emission`. */
  emissionR: number;
  /** The green of the emission color. Part of `emission`. */
  emissionG: number;
  /** The blue of the emission color. Part of `emission`. */
  emissionB: number;
  /** A factor on the emission; 0 switches the glow off, above 1 makes it strong. Part of `emission`. */
  emissionIntensity: number;
  /** Sets the emission color and its intensity: `setEmission(1, 0.3, 0.1, 4)`. */
  setEmission(r: number, g: number, b: number, intensity: number): void;
  /** A tuple of fewer values leaves the rest as it is. */
  setEmission(emission: [r: number, g: number, b: number, intensity?: number]): void;
}

export const Emissive: SpriteFeature<EmissiveApi>;
/** The emission from the `emissiveMap` instead of the color of the sprite; requires `Emissive`. */
export const EmissiveMap: SpriteFeature;
```

```ts
const Figure = defineSprite({
  base: QuadBase,
  features: [InstancePosition, BillboardPlacement, QuadSize, AtlasFrame, TextureColor, Tint, Emissive, EmissiveMap],
});
const figures = new FeatureSprites(Figure, {textures: {colorMap, emissiveMap}});

hero.setEmission(0.4, 1, 0.8, 3); // map × this color × 3
hero.emissionIntensity = 0;       // lights out
```

- **attribute** `emission`, `vec4`, components as above, setter `setEmission`, usage `dynamic` as
  `Flash` (a glow pulses); a kind that sets it once takes `attributeUsage: {static: ['emission']}`.
- **initialize**: `(1, 1, 1, 1)` — a sprite of a kind with `Emissive` glows from its creation:
  with a map as the map says, without one in its own color.
- **The map is a feature of its own, `EmissiveMap`.** A feature whose textures are not all set
  drops out of the graph of a `FeatureSpritesMaterial` (`#isActive()`), so a texture cannot be
  optional within one feature: `Emissive` alone glows in the color of the sprite, `Emissive` with
  `EmissiveMap` from the map. `EmissiveMap` declares the texture `emissiveMap`, `requires:
  ['emissive']`, and brings the first emission stage (`EmissionOrder.Base`), which takes the place of
  the base: `map.rgb × emission.rgb × intensity`. It samples at the frame uv of the color source
  (`frameUv(frame.texCoords, uv, frame.flipDiagonal)`, as `TextureColor` samples the `colorMap`), so
  an emission map is an atlas laid out as the color atlas: same frames, same places. While its map is
  unset it drops out, and the sprite glows in its own color; swapping one map for another of the
  same kind costs no rebuild.

### 3.2 `createEmissiveBloom()` — a `StagePostProcess`

```ts
export interface EmissiveBloomOptions {
  /** How strong the glow is added to the picture. Default `1`. */
  strength?: number;
  /** How far the glow spreads, in `[0, 1]`. Default `0`. */
  radius?: number;
}

export function createEmissiveBloom(options?: EmissiveBloomOptions): StagePostProcess;
```

```ts
level.postProcess = createEmissiveBloom({strength: 1.2, radius: 0.5});
```

- `build()` sets on its pass an MRT of `output` and `emissive`, with `emissive` defaulting to no
  emission for every material that does not write one (§4.2), runs `bloom()` of three.js over the
  `emissive` texture with a threshold of 0, registers its `dispose()` through `onDispose`, and
  answers the pass with the glow added to its color and an alpha of the pass or of the glow,
  whichever covers more: `vec4(pass.rgb.add(glow.rgb), max(pass.a, min(max(glow.r, glow.g,
  glow.b), 1)))` (§4.4).
- It is a description like every `StagePostProcess`: one object serves every stage.
- The options are checked when the function is called (finite numbers; `radius` in `[0, 1]`),
  in the words of the error-message rule of `AGENTS.md`.
- The name of the output, `emissive`, is part of the API: a post-process of one's own that wants
  glow and something else — glow and ink — sets the same MRT and reads
  `pass.getTextureNode('emissive')`. The guide shows it; there is no further export for it.

### 3.3 `emission` — a ramp in a `ParticleDef`

```ts
interface ParticleDef {
  // …
  /**
   * The emission of a particle over its life: stops of the share of its life, a color and an
   * intensity, linear between two stops and held before the first and after the last. One stop is
   * an emission that does not change. Without it a particle does not glow.
   */
  emission?: readonly (readonly [t: number, color: string, intensity: number])[];
}
```

```ts
const sparks: ParticleDef = {
  burst: {count: 120},
  life: [0.8, 1.4],
  size: [0.05, 0.1],
  velocity: [0, 4, 0],
  spread: [5, 5, 0],
  gravity: -6,
  fade: [0, 0.3],
  emission: [
    [0, '#ffffff', 8],
    [0.25, '#ffaa33', 4],
    [0.7, '#ff2200', 1.5],
    [1, '#ff0000', 0],
  ],
};
```

- A droplet of a `splash` takes the `emission` of its def, as it takes `tint` and `fade`.
- Refused by `new ParticleEmitter()` (`particles.md` §8): an empty list; a `t` outside `[0, 1]` or
  smaller than the `t` before it; a color that is no `'#rgb'` or `'#rrggbb'`; an intensity that is
  no finite number of 0 or more.
- Without a map the base of a particle's emission is its color (§2.2): the frame of the atlas times
  `tint`. The ramp's color multiplies it — a white spark frame glows in the ramp's colors.
- The glow of the particles shows only on a stage with an emissive bloom; without one the ramp
  costs its upload and nothing shows.

## 4. How it works

### 4.1 The emission slot of a sprite kind

`SpriteFeature` gets two fields, and `SpritePipeline` two slots
(`src/sprites/SpriteFeature.ts`, `src/sprites/spritePipeline.ts`):

- `emissionSource?: (frame, ctx: SpriteEmissionContext) => Node<'vec3'>` — `SpriteEmissionContext` is
  the shader context with `color` beside it; a single slot, at most one feature of a
  kind, as `colorSource`; `ctx.color` is the color after the color stages of the kind, before the
  band `ColorOrder.Pass` — the sprite's own color, the same in the material of the kind and in that
  of each pass, so a pass dims the emission once, through its emission stage, and never a second
  time through the base. `Emissive` holds it. The coverage written beside the emission is the alpha
  after every color stage, the pass's included, times the opacity of the material.
- `emission?: SpriteEmissionStage` — `{order, transform(emission, ctx: SpriteEmissionContext)}`,
  ordered stages on the emission after the source, in bands of their own (`EmissionOrder`:
  `{Base: 0, Pass: 1000}`), as `color` has `ColorOrder`; a stage reads `ctx.color` as the source
  does.

`FeatureSpritesMaterial` builds, in the effect that builds `colorNode` (it needs the color for the
base and its alpha for the coverage), and only when the pipeline has an active `emissionSource`:

```
emission = stages(emissionSource(frame, {color}))
kept     = vec4(emission, color.a)
// in setup(), §4.2: the alpha weighed as three weighs the alpha of the color
output   = mrt({emissive: vec4(kept.xyz, kept.w × (opacityNode ?? materialOpacity))})
```

A kind without an emission source builds no such output and leaves `mrtNode` as the caller set it,
so it costs nothing. three hashes only the `…Node` properties of a material into the key of its
program, and the emission lives beside them: `customProgramCacheKey()` of the material adds the key
of the emission graph, so a change of the emission alone — an `EmissiveMap` that gets its map —
builds the program anew.

### 4.2 The MRT of the pass, and the default of every other material

three.js merges the MRT of the pass with the `mrtNode` of each material it draws: the pass names
every output and its default, a material overrides what it names (three 0.188,
`src/materials/nodes/NodeMaterial.js`, the block `// MRT`, `mrtNode.merge(materialMRT)`). The emissive
bloom sets on its pass

```
mrt({output, emissive: <no emission, the coverage of the fragment>})
```

so a sprite without `Emissive`, a tile, a mesh of one's own writes no emission — and with its
coverage, so that what is drawn in front of a glowing sprite hides its glow as it hides its color.
Which node gives "the coverage of the fragment" as the default is for the build to settle; the
browser test of §8 holds the behaviour (a plain sprite in front of a glowing one hides its glow,
whatever the order of their draws under the depth test).

three.js draws an output of an MRT other than `output` without blending unless the MRT names a
blend mode for it (`MRTNode#getBlendMode()`), so a fragment would overwrite the emission behind it
whatever its coverage. The emissive bloom gives `emissive` the blending of the material
(`new BlendMode(MaterialBlending)`), which both backends of three 0.188 resolve per attachment as
they resolve `output` (`WebGPUPipelineUtils`, `WebGLState#setMRTBlending()`): the emission blends as
the color of each material does, on both backends alike. An opaque material overwrites — under
WebGL 2 three.js switches blending off for it, under WebGPU the material has no blend state —, the
soft edge of its color map included; a transparent one weighs the straight emission by its
coverage, and the default `vec4(0, 0, 0, output.a)` of a material without emission dims what lies
behind by its coverage — a plain sprite at alpha 0.5 halves the glow; an additive one leaves the
glow behind it and adds its own.

**Two things the build had to make sure of; Phase 0 checked them first:**

- **A material with an `mrtNode` on a stage without MRT.** In the same block three.js answers a
  material's `mrtNode` as the output when it draws into a render target and the renderer has no MRT
  (`else if (materialMRT !== null) resultNode = materialMRT`). A figure with `Emissive` on a stage
  without the emissive bloom — or in the target of a director's layer, or through a
  `SpritePicker` — must draw its color exactly as without `Emissive`, and it is not left to the user.

  **Phase 0 found** (`packages/twopoint5d-testing/test/emissive-mrt-ground.test.js`, all four
  launchers alike): the `mrtNode` alone does replace the output. three.js writes of its outputs only
  those named as a texture of the target, so the sprite draws nothing — black under WebGL 2, a shader
  WebGPU refuses (`struct OutputType` without members) — into a plain `RenderTarget`, whose texture
  has no name, and into the target of a pass without MRT, whose texture is named `output`. Naming
  `output` in the material's `mrtNode` too mends only the second. What holds on every route — a plain
  target, a pass, the canvas — is a material that hands its `mrtNode` to a build only under an MRT of
  the renderer: its `setup(builder)` sets `mrtNode` when `builder.renderer.getMRT() !== null` and
  `null` otherwise. three.js builds a material once per MRT state (the render context's `stateKey`
  carries the id of the MRT), so the same material draws under the MRT and without it, in either
  order. `FeatureSpritesMaterial#setup()` does so with the emissive output it builds in its color
  effect: under an MRT it merges the emission into the `mrtNode` of the caller (the emission wins on
  `emissive`), without one it leaves the `mrtNode` of the caller as it is, and in either case it puts
  the `mrtNode` back as it found it; the test holds this through a kind with an emission source.
- **The WebGL 2 backend.** MRT under three's WebGL 2 backend was not verified for this library.
  Every browser test runs under WebGPU and WebGL 2 (`AGENTS.md`, "Two test surfaces").

  **Phase 0 found**: MRT holds under WebGL 2 as under WebGPU — the merged MRT writes the
  `emissive` of the material, the default of the pass for every other one, and a plain sprite in
  front hides the emission in either order of the draws, under Chromium, Firefox and WebKit.

### 4.3 Passes

A pass draws with the stages of the kind's features unless it names them in `without`
(`src/sprites/passes/definePass.ts`), so the material of a pass takes the emission source of the
kind by itself:

- **`ReflectionPass`, `BillboardReflectionPass`**: the reflection glows. `Darken` gets an emission
  stage in the band `EmissionOrder.Pass` that multiplies the emission by `reflectionColor.rgb`; its
  color stage already multiplies the alpha by `reflectionColor.a`, which reaches the coverage. A
  reflection glows as dimmed as it is drawn.
- **`ShadowPass`, `SegmentShadowPass`**: the shadow does not glow. `ShadowMask` gets an emission
  stage in the same band that answers `vec3(0)`; the coverage still writes, so a shadow lying over a
  glow on the ground darkens it as it darkens the color.
- The copy of a feature that a pass makes to rename its uniforms wraps `emissionSource` and
  `emission` like the other slots (`src/sprites/passes/passUniformNames.ts`): both read the renamed
  uniforms, and the context keeps the `color` of the sprite.
- A pass of one's own decides with `without: ['emissive']` or a stage of its own; the guide's
  "Writing a feature" names the slot.

### 4.4 The emissive bloom

`createEmissiveBloom()` in `src/stage/` beside `outputNodeBuilders.ts`. Its `build({pass, onDispose})`:
`pass.setMRT(…)` with `emissive` in the blending of the material (§4.2), `const glow = bloom(pass.getTextureNode('emissive'), strength, radius, 0)`,
`onDispose(() => glow.dispose())`, answers `vec4(pass.rgb.add(glow.rgb), max(pass.a, min(max(glow.r,
glow.g, glow.b), 1)))`. The output of three.js unpremultiplies (`renderOutput()`), and turns a
color of alpha 0 into black: with the alpha of the pass alone the glow would vanish wherever the
stage draws nothing. So where the stage is transparent the glow brings its own coverage, its
brightest channel up to 1, and over the lower layers of a director the halo blends as a light of
that coverage, not purely additively. The pass target
holds values above 1 (the half-float target of three's `PassNode` — confirmed in Phase 0: an
emission of 2 reads back at 1.9 or more through the `emissive` texture under all four launchers).

### 4.5 Particles

- `ParticleKind` (`src/particles/particleKind.ts`) takes `Emissive`, with `emission` dynamic. Every
  emitter carries the attribute, glowing or not: one kind, built once, as today — 16 bytes more per
  particle and frame of upload. Measured by `pnpm bench`: a step of 5000 particles went from 0.157 and
  0.160 ms to 0.169 ms (+7 %), emitters without a ramp included, which write zeros.
- `checkParticleDef()` (`src/particles/particleDef.ts`) checks the ramp and spells it out into the
  checked def: the stops as plain numbers in one `Float64Array` (`t, r, g, b, intensity` per stop),
  the colors converted as `tint` is.
- The write loop of `ParticleEmitter` (the loop over the slots that writes `color` and `fade`) looks
  up the two stops around `t = age / life` and writes `emission` per particle. A def without
  `emission` writes intensity 0. Allocation-free, held by
  `hot-path-allocations.particles.spec.ts`; with a handful of stops a linear search is enough.

## 5. Fallback: a second draw — not built

Phase 0 showed that MRT carries the emission under both backends and that the material draws its
plain color without an MRT (§4.2), so this fallback was not built. It stays here as the way out if a
later three.js breaks that. It would apply if MRT could not carry the emission under one of the two
backends. Then:

- the emissive bloom draws the scene of its stage a second time into a target of its own, with
  each sprite material in an emission variant — the same vertex graph, `emission × coverage` as its
  color, a material without emission in black that still writes depth — and blooms that target;
- the API of §3 stays as it is; only what `createEmissiveBloom()` builds and how
  `FeatureSpritesMaterial` hands out an emission variant change.

The details — how the variants are held and released, what the second draw costs — would be
written into this proposal when it is built, under the backend that needs it if that can be told
apart, otherwise for both.

## 6. Approaches considered

| approach | trades | verdict |
| --- | --- | --- |
| **A — MRT**: one draw, a second output `emissive`, the bloom over it (§4) | one more color attachment for every draw of the stage; depends on MRT under both backends | **built** |
| **B — a second draw** of the scene with emission variants of the materials (§5) | no MRT needed; twice the draw calls, a second material per kind and per pass, entangled with picking, masks and `asPassNode()` | **not built**: A held in Phase 0 |
| **the recipe** — `Tint` above 1, luminance bloom | built; the sprite brightens, saturated colors need large factors, no maps | stays as the simple way, not the answer here |
| **a selective bloom on the composite** of a `StageRenderer` | glow across stages; the composite has no `emissive` output, so it means changing every stage's pass and the renderer | not now (§9) |

## 7. Phases

All four are built.

0. **The test of the ground** — a browser test, written first and kept: a `FeatureSprites` with a
   hand-made `mrtNode`, a `StagePostProcess` with the MRT of §4.2, under WebGPU and WebGL 2. It holds
   that the `emissive` texture carries the emission, that a value above 1 survives, that a plain
   sprite in front hides the glow, and that the same material on a stage without MRT draws as
   without the `mrtNode`. It decided for §4 (`emissive-mrt-ground.test.js`).
1. **`sprites/`**: the slots of §4.1, `Emissive`, the emission stages of `Darken` and `ShadowMask`.
2. **`stage/`**: `createEmissiveBloom()`.
3. **`particles/`**: `Emissive` in `ParticleKind`, the ramp.
4. **Docs, agent package, lookbook demo** (§10, §11) — in the commits of the phases they document,
   as `AGENTS.md` asks ("A change reaches the agent package in the same commit").

## 8. Tests

### 8.1 Vitest

- `features/Emissive.spec.ts`: declarations (name, attribute, components, usage, texture),
  `initialize()`, `setEmission()` in both forms, `checkKind`.
- `spritePipeline` and `defineSprite` specs: the two new slots — a second emission source refused
  with both names, the stages sorted by order.
- `FeatureSpritesMaterial`: `mrtNode` `null` without an emission source; a node with one; a rebuild
  when the `emissiveMap` comes and goes, none when it is swapped for one of the same kind.
- Pass specs: `Darken` and `ShadowMask` bring their emission stages; a pass with
  `without: ['emissive']` has no emission.
- `createEmissiveBloom()`: option checks and their messages; `build()` sets the MRT and registers
  a release.
- `particleDef.spec.ts`: the ramp's refusals, its spelled-out form; `ParticleEmitter.spec.ts`: the
  value at, between and beyond the stops, droplets.
- `hot-path-allocations.spec.ts` (sprites): `setEmission()`; `hot-path-allocations.particles.spec.ts`:
  a step with a ramp.

### 8.2 Browser (`packages/twopoint5d-testing/test/`, WebGPU and WebGL 2)

`sprites-emissive.test.js`, through a `Stage2D` with `createEmissiveBloom()` into a 64 × 64 target,
the sprites on a white 1 × 1 `colorMap`:

- a sprite with `Emissive` glows: a pixel outside its edge is lit; the sprite itself is its color,
  not brighter;
- a sprite tinted `[4, 3, 1, 1]` without `Emissive` does not glow — luminance plays no part;
- a pure red emission at intensity 1 glows (the recipe needed about 5);
- an `emissiveMap` lit in one half glows on that side only;
- intensity 0, `fade = 0`, `visible = 0`: no glow;
- a plain sprite in front hides the glow of one behind; one at alpha 0.5 on a transparent material
  halves it, an opaque one at alpha 0.5 hides it under every backend, an additive one leaves it;
- with `ReflectionPass`: the mirror image glows, dimmer; with `ShadowPass`: the shadow does not;
- the same kind on a stage without the bloom draws exactly as a kind without `Emissive`;
- a `SpritePicker` picks a sprite with `Emissive` as any other.

`particles.test.js`: an emitter with a ramp glows at its start and not at its end.

## 9. Left out

- **Non-goals**: a glow across several stages (the composite of a `StageRenderer`); `Emissive` on
  `map2d` tiles (`TileSpritesMaterial` is no feature material; the maze's walls do not glow); an
  emission map for particles; a ramp for `tint`, `size` or `opacity` (the emission ramp is the first
  ramp of a def; a later one takes its form); the bounce of particles off a floor and the figure a
  spark turns into in the teaser — features of the particle module of their own.
- **Anti-goals** — it fails even if it works when: a sprite with `Emissive` draws differently on a
  stage without the bloom; the glow leaks through what stands in front of it; a stage with the bloom
  but no emissive sprite costs a frame time a user notices; the recipe of `fade-flash-axis-billboards.md`
  stops working. The bar for the cost: a stage with `createEmissiveBloom()` costs no more than the
  same stage with the luminance bloom of the recipe plus the one extra color attachment — measured
  in the lookbook demo, not held by a test. **Measured, not met as worded** (the demo `emissive-maze`,
  1920 × 1080, RTX 4070 Ti, GPU median): emissive 0.786 ms, the composed luminance recipe 0.590 ms,
  no bloom 0.393 ms, a luminance bloom as the own post-process of the stage 0.786 ms. The emissive
  bloom equals a luminance bloom in the same per-stage position; the extra over the composed recipe
  is the per-stage post-process path, not the attachment (one attribution run, the p10 to p90 ranges
  overlap). The bloom runs whether anything glows or not, as the
  recipe's does; a stage that skips it when no sprite emits is not part of this proposal.

## 10. Lookbook demo

One demo, `emissive-maze` (`apps/lookbook/src/demos/emissive-maze/`), shows what the recipe cannot:
figures whose eyes and stripes glow from an emission map, over a mirror floor whose reflections glow,
and a maintenance bot whose welding sparks cool down along a ramp and scatter on the floor. The mirror
image of its walls and of the sparks is a copy flipped at the floor, built in the page (`MazeWalls.ts`,
a second emitter of the same seed), not a pass.
Its art follows the rules of the lookbook (`apps/lookbook/assets-src/`, generator and output
committed together; high-quality art, no classic fantasy, `maxPixelZoom` ≤ 2). The scene is the
maze: its figures glow, its walls and floor do not, and a maintenance bot welds at its walls — a
firework burst over the maze, the first idea, read as an overlay on the scene, not a part of it. The
teaser waits for the bounce of particles (§9).

## 11. Docs and agent package

- `docs/sprites.md`: the part "Glow: emissive sprites with bloom" keeps its heading — its anchor
  `#glow-emissive-sprites-with-bloom` is recorded in `apps/lookbook/published-urls.txt` — and grows
  from the recipe to the recipe plus `Emissive`: when each; the table of built-in features; the slots
  under "The pipeline" and "Writing a feature"; "Particles": `emission`.
- `docs/stages.md`: `createEmissiveBloom()` under "An effect on one stage", and the name of the
  `emissive` output beside "More than the color: MRT".
- Catalog: a new entry `sprite-features/emissive.md`; `masks-and-post-process/bloom.md` and
  `sprites/particles.md` extended; their `handRolled` patterns for a selective bloom hand-rolled
  with `setMRT`.
- The skill `skills/using-twopoint5d/` where it shows glow; `CHANGELOG.md`, `## [Unreleased]`.
- This proposal: status `implemented` with its deviations under the status line; the row of §8 of
  `sprite-and-texture-roadmap.md` pointing here.
