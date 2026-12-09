---
id: stage-director
title: The stage director — a stack of layers
topic: director
since: 0.25.0
exports:
  - StageDirector
  - StageDirectorLayer
  - StageDirectorDrawing
  - StageDirectorOptions
  - StageLayerMode
  - StageTransitionOptions
  - StageShowOptions
  - StagePushOptions
  - StageDirectorShape
  - StageDirectorShapeSlot
  - StagePrecompileOptions
builds: [adventure-escape-room, menus-and-screens]
demos: [stage-transitions-game-menu, stage-post-process-etching, camera-rig-into-the-map, drawing-on-demand]
guide:
  - stages.md#stage-transitions
  - stages.md#from-the-menu-into-the-game
  - stages.md#the-buttons-of-a-menu
  - stages.md#a-pause-menu-over-the-frozen-game
  - stages.md#no-hitch-on-the-first-transition
  - stages.md#one-scene-into-another-as-a-whole
  - stages.md#the-stack-and-its-slots
  - stages.md#layers-1
  - stages.md#run-and-freeze
  - stages.md#what-a-transition-costs
  - stages.md#who-disposes-what
  - stages.md#pitfalls
  - stages.md#a-director-that-draws-on-demand
  - display.md#on-a-stagedirector
  - display.md#a-layer-behind-an-overlay
  - display.md#checking-it-the-verify-mode
combinesWith:
  - id: pick-targets
    why: "`PickRegistry#pick(director, …)` picks on the top layer that has targets, passing over frozen layers and layers in a transition."
  - id: stage-renderer
    why: "The director is a stage renderer — handed a display, it draws on its frames —, and a `StageRenderer` of the world and the HUD is one of its layers, its order, clear and pipeline kept."
  - id: stage-transitions
    why: "`show()`, `hide()`, `replace()`, `push()` and `pop()` each run as a transition in one slot — a dissolve from the title into the level, a fade of the pause menu — while the slots below it stay as they are."
  - id: stage-masks
    why: "`setMask()` masks a slot by a stage that lives — a fog of war, a flashlight —, and a transition in that slot runs inside the mask."
  - id: stage-post-process
    why: "A `Stage2D` with a `postProcess` brings its look into the stack as a layer, and a transition mixes the processed picture."
  - id: post-processing
    why: "A `StageRenderer` as a layer keeps its own pipeline — a bloom of the level alone —, composed by the director like any other layer."
  - id: drawing-on-demand
    why: "`new StageDirector(display, {drawing: 'on-demand'})` draws only the frames that change and draws by itself for a change of the stack, a transition and a freeze; a step registered with a stage on `director.frames` counts only while that stage is in the stack and not frozen — the torches of a level ask for no frames before it is shown, nor under a pause menu."
  - id: camera-rig
    why: "`StageDirector#precompile()` with the stage in `layers` compiles for the kind of camera the stage draws with now, `rig.precompile()` the other kind: await one, then the other, and neither the first transition nor a lens change hitches."
variants:
  - name: From the menu into the game
    description: "`director.replace()` called with the title and the level puts the level into the slot of the title and leaves the other slots alone: a starfield in the bottom slot stays from the first frame to the last."
    demo: stage-transitions-game-menu
  - name: A pause menu over the frozen game
    description: "`push(menu, {below: 'freeze'})` stops the level on its last picture, at no cost, and `pop()` runs it on from the frame it stopped at."
    demo: stage-transitions-game-menu
  - name: A level of several stages
    description: A `StageRenderer` of the world and the HUD is one layer, with a bloom of its own.
    demo: stage-transitions-game-menu
  - name: No hitch on the first transition
    description: "`precompile()` builds the shaders of the shapes the stack will take, and draws the layers named in `layers` once off screen, while the title runs."
    demo: stage-transitions-game-menu
  - name: One scene into another, as a whole
    description: An inner director per scene, changed by an outer director, so one effect runs over the whole composed picture.
  - name: Frozen by hand
    description: "`freeze()` and `run()` keep a layer on its last picture until you let it go on."
  - name: Drawing on demand
    description: "`new StageDirector(display, {drawing: 'on-demand'})` draws a frame only when the picture changed — a title screen that stands still draws nothing; `verify: true` checks the skipped frames in development."
---

A `StageDirector` is a stage renderer that holds a stack of layers and composes it, bottom to top,
over its clear color: each layer — a `Stage2D`, a `StageRenderer` with stages of its own, a stage of
your own — draws into a target of its own. `show()`, `hide()`, `replace()`, `push()` and `pop()`
change one slot of the stack through a transition, and a layer under a pause menu can be frozen:
it is neither updated nor drawn, and the director samples its last picture. With
`drawing: 'on-demand'` it draws a frame only when the picture changed.

## Good for

- A game of screens — the title, the level, a pause menu, game over — on one canvas, each screen a
  layer that comes and goes.
- A pause menu over the level that stands still beneath it and runs on from the same frame.
- The rooms of a point-and-click adventure, changed through a fade or a dip to black.
- A backdrop in the bottom slot that the transitions of the screens above leave alone.
- A title screen or a room that stands still between clicks, drawn only when something changes.

## Not for

- Layers that always draw in the same order, with no change between them: [the stage
  renderer](../stages/stage-renderer.md), which draws them straight into the canvas.
- A dialog box or a prop that fades in within a scene: [Fade and
  flash](../sprite-features/fade-and-flash.md) on its sprites; every layer costs a target the size
  of the drawing buffer.
- A transition between two stages inside a `buildOutputNode` of your own: [Transition effects of
  your own](transition-effects-of-your-own.md) and its `createTransitionNode()`.

## Saves you from

A render target per screen, a TSL graph that composes them with premultiplied alpha and is rebuilt
for each combination of screens, a flag per screen that skips its update and draw under a menu, and
a warm-up draw of each screen so that its shaders do not build in the frame the player pressed
Start.
