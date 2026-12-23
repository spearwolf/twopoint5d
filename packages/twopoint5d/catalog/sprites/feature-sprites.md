---
id: feature-sprites
title: FeatureSprites — the mesh that draws a kind
topic: sprites
since: 0.23.0
exports: [FeatureSprites, FeatureSpritesOf, FeatureSpritesOptions, FeatureSpritesGeometry, FeatureSpritesGeometryParameters]
builds: [demo-effects]
demos: [vector-balls, boomer-shooter-corridor, cardboard-parade, animated-billboards]
guide:
  - sprites.md#featuresprites
  - sprites.md#uploads-static-and-dynamic-attributes
  - sprites.md#performance
  - sprites.md#migrating-from-texturedsprites-and-animatedsprites
combinesWith:
  - id: dynamic-atlas
    why: "The `texture` of a run-time atlas as the `colorMap`: labels, portraits and counters of every size in one mesh and one draw call, and a `redraw()` writes no sprite."
  - id: texture-classes
    why: "A `colorMap` of the sprites takes `nearest` and `srgb` and leaves `flipy` out: every atlas of the library is read with `flipY = false`, and with `flipy` every frame is read from the wrong place."
  - id: sprite-material
    why: "`textures`, `uniforms` and `placement` on the mesh go to the material it builds, and `setTexture()`, `setUniform()` and `touchTexture()` pass through to it."
  - id: sprite-field
    why: "A `SpriteField` cuts the sprites of one kind into squares of the ground, one `FeatureSprites` each, and sizes, culls and uploads them itself."
variants:
  - name: A capacity that fits
    description: "`capacity` sizes the pool; a full pool answers `undefined` and says so once on the console, naming the fix."
  - name: A pool that grows
    description: "`grow: true` doubles a full pool in the `createSprite()` that finds it full, up to `maxCapacity` (2^24 by default); every handle keeps its slot and its values."
    demo: vector-balls
  - name: Values that change every frame
    description: "`attributeUsage: {dynamic: ['frameIndex', 'yaw']}` uploads those attributes with every `update()`, as the position is."
    demo: boomer-shooter-corridor
  - name: A geometry handed in
    description: "`geometry` takes a `FeatureSpritesGeometry` the page builds and fills through its pool; the mesh leaves it to the page."
    demo: animated-billboards
handRolled:
  - pattern: '\bnew\s+(?:THREE\.)?InstancedBufferGeometry\b'
    says: instanced sprites of your own
    hit: 'const geometry = new THREE.InstancedBufferGeometry();'
    miss: 'const geometry = new PlaneGeometry(1, 1);'
---

`FeatureSprites` is the mesh of a kind: it builds the instanced geometry and the material of the
kind, hands out the sprites of one pool, and draws all of them — and every pass over them — in one
draw call each. `update()` once a frame uploads what changed: position, rotation, shear, fade,
flash and segment ends with every call, every other value with the sprite's first `update()`, and
later only once it is marked.

## Good for

- Every kind is drawn through one: the mesh that goes into the scene, per kind.
- Thousands of sprites of one kind in one draw call — a meadow, a crowd, a cloud of particles.
- Bullets, sparks and vector balls whose count is not known up front: a pool that doubles instead
  of refusing.
- Sprites whose frame or heading the game writes every frame, uploaded without a mark per write.

## Not for

- Sprites of several images in one mesh: a mesh has one `colorMap` — pack the images into one atlas
  ([Atlas frames](../textures/texture-atlas.md)), or into one at run time ([Atlases built at run
  time](../textures/dynamic-atlas.md)).
- A hit test through three's `Raycaster`: the vertices are placed in the shader, and the raycaster
  finds nothing — [Picking](sprite-picking.md).
- A blended scene drawn in the order of creation: the slots are no draw order anyone chose —
  [Draw order](draw-order.md).

## Saves you from

An `InstancedBufferGeometry` with a buffer per attribute, a pool of sprite handles over it with a
free list, the upload of what changed, a pool grown by copying every buffer into one twice the size,
and a `dispose()` that releases what the mesh built and leaves what it was handed.
