---
id: bloom
title: Bloom — a ready-made glow over the stages
topic: masks-and-post-process
since: 0.22.0
exports: [createBloomOutputNodeBuilder, BloomOutputNodeBuilderOptions, OutputNodeBuilder]
builds: [demo-effects, boomer-shooter]
demos: [stage-postprocessing, stage-nested-pipelines, boomer-shooter-corridor, swaying-grass, rope-bridge, sine-scroller]
guide:
  - stages.md#composed-one-pass-per-stage-buildoutputnode
  - stages.md#nested-pipelines-an-effect-per-layer
  - stages.md#from-the-menu-into-the-game
  - stages.md#who-disposes-what
  - stages.md#pitfalls
  - sprites.md#glow-emissive-sprites-with-bloom
  - display.md#pipelines
combinesWith:
  - id: tint
    why: "With `threshold: 1` only what is brighter than white blooms: a tint above 1 makes a neon sign or a saber glow, and everything at or below white stays sharp."
  - id: fade-and-flash
    why: "A flash towards a colour above white blooms under `threshold: 1`: a hit flash, or sabers that flare on the beat."
  - id: post-processing
    why: "The builder is a `buildOutputNode` as it stands: on a `RenderPipeline` of the root it blooms everything, on the pipeline of a nested renderer one layer alone."
  - id: emissive
    why: "`Emissive` gives a sprite a glow of its own, without brightening its colour above white."
variants:
  - name: Everything blooms
    description: "`createBloomOutputNodeBuilder()`: with `threshold` at its default of 0, every pixel of every stage goes into the bloom by its brightness."
    demo: stage-postprocessing
  - name: Only what is brighter than white
    description: "`threshold: 1` lets only colors above white into the bloom — the neon signs of the corridor, tinted above 1, glow, and the rest of the scene stays sharp."
    demo: boomer-shooter-corridor
  - name: One layer blooms
    description: "The builder on the pipeline of a nested renderer: the world blooms, the UI composed above it does not."
    demo: stage-nested-pipelines
---

`createBloomOutputNodeBuilder()` answers a `buildOutputNode` for a `StageRenderer` with a pipeline:
it adds the passes of the stages up and lays the bloom of three.js over the sum. The builder owns
the bloom node it built, releases the one of the call before on every rebuild, and its last one in
its own `dispose()`.

## Good for

- Neon signs, lasers, sparks and sabers that glow over a dark scene, under `threshold: 1`.
- Glowing flowers in a meadow at dusk, and the light of a corridor's signs on a shooter.
- A soft glow over a whole picture of bright sprites, a demo part or a page visual.

## Not for

- A glow on one layer of a director that has to let the slots below it show through: the bloom of
  three.js answers an alpha of 1, so the builder makes the layer opaque — [a builder of your
  own](post-processing.md) or a `postProcess` on the stage ([An effect on one
  stage](stage-post-process.md)) adds the glow to the color alone.
- Glow out of an emission map, or a bloom of some sprites and not of others at the same brightness:
  an emissive output of the material and a selective bloom of your own.

## Saves you from

The pass nodes added up into one picture, a `bloom()` over it with its options, and the release of
the bloom node that each rebuild of the output node replaces — the half and smaller render targets
of the old graph would stay on the GPU.
