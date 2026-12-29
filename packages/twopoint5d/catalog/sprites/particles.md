---
id: particles
title: Particles — breath, drips with a splash, sparks, snow
topic: sprites
since: 0.27.0
exports: [ParticleEmitter, ParticleEmitterOptions, ParticleDef, ParticleRange, ParticleVec3, ParticleSpriteApi, capacityOf]
builds: [demo-effects]
demos: [particles, emissive-maze]
guide:
  - sprites.md#particles
  - sprites.md#breath-at-a-door
  - sprites.md#a-dripping-pipe-with-a-splash
  - sprites.md#sparks-on-a-click
  - sprites.md#snow
  - sprites.md#reduced-motion
  - sprites.md#drawing-on-demand
  - sprites.md#the-capacity
  - display.md#particles
combinesWith:
  - id: drawing-on-demand
    why: "`step()` answers `'steady'` while particles are alive and `true` as the last goes, so an emitter is a frame step as it stands and an idle effect costs no draw."
variants:
  - name: Puffs while a condition holds
    description: "`puffs` with `hold(true)`: a breath in the cold every few seconds, born at the mouth of a figure; a condition that flickers puffs no faster than `every`."
    demo: particles
  - name: A burst on a click
    description: "`fire()` starts a burst at once; additive sparks need no camera for their order, and clicks that come faster than the sparks burn out need a `capacity` of a multiple of `capacityOf(def)`."
    demo: particles
  - name: A burst on a change of state
    description: "`hold()` fires a `burst` on a change from `false` to `true`, and none on its first report — a restored state stays quiet."
    demo: particles
  - name: Drops that splash
    description: "`splash` turns a particle that has fallen its drop into droplets where it landed."
    demo: particles
  - name: Sparks that glow and die down
    description: "`emission` ramps the glow over the life, stops `[t, color, intensity]`; under `createEmissiveBloom()` a spark glows at its birth and dims to nothing, and without `emission` a particle does not glow."
    demo: emissive-maze
  - name: Reduced motion
    description: "`share` thins the emission, never to none, with the same looks."
    demo: particles
handRolled:
  - pattern: '\b(particles|sparks|puffs|flakes)\b.*\.(push|splice)\('
    says: a particle list of your own, spawned and spliced per frame
    hit: 'particles.push({x, y, vx, vy, life: 1});'
    miss: 'enemies.push(enemy);'
---

A `ParticleEmitter` draws one small effect — a breath, a dripping pipe, sparks, snow — from a
`ParticleDef`, plain data that a content file can hold. It simulates its particles on the CPU and
draws them in one mesh it owns, each lying in the plane of the view: emission while a condition holds, puffs at random
intervals, bursts on a click or on a change of state, drops that splash when they land.

## Good for

- A figure that breathes in the cold, a puff every few seconds.
- A drainpipe that drips into a puddle, each drop splashing into droplets.
- Sparks when a lever is pulled or a generator starts, and none when a saved game loads with it running.
- Snow, dust in a beam of light, embers over a fire.
- An atmospheric scene that draws only while something moves.

## Not for

- Sprites you place and move yourself, one by one: [FeatureSprites](feature-sprites.md).
- A sway or a scroll that a formula in the shader covers: [Waves](../sprite-features/waves.md).
- Thousands of fire-and-forget sparks moved on the GPU: the library has none; a kind of your own with
  a velocity and a birth time per sprite.

## Saves you from

An array of particle objects pushed and spliced every frame, a pool and its free list, a rate that
drops the fraction of a frame, a fade and a growth over the life, and a sort back to front for the
transparent ones.
