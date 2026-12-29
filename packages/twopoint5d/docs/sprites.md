# Sprites

A sprite of `@spearwolf/twopoint5d` is one instance of an instanced quad: a few numbers per
sprite in a GPU buffer — where it stands, how large it is, which frame of a texture it shows —
and one draw call for all sprites of a mesh. What those numbers are, and what the shader does
with them, is assembled from **features**.

## Kinds, features and the base

A **sprite kind** is a base and a list of features, put together once with `defineSprite()`. A
**feature** is one composable part of a sprite. It may bring

- instance attributes — the numbers each sprite carries — and methods of the sprite handle that
  read and write them, plus an `initialize()` that gives a fresh sprite its neutral values
- uniforms and textures, which the material holds
- at most one shader stage per pipeline slot (see "The pipeline")

`defineFeature()` checks a feature on its own; `defineSprite()` checks every feature on its own as
well, and against the others of a kind. A kind is immutable: a sprite with one more feature is a
sprite of another kind.

The **base** is the geometry every sprite of a kind is drawn from. `QuadBase` is the quad of
four vertices the presets use: the unit quad `[-0.5, 0.5]²` on the XY plane, centred on the
pivot, its `uv` running from `(0, 0)` at the top left to `(1, 1)` at the bottom right.
`gridBase({columns, rows})` cuts that quad into a grid of cells, for a stage that moves grid lines
or bends the sprite (see "A grid base").

## The pipeline

Transformations do not commute — scale-then-rotate keeps a rectangle a rectangle,
rotate-then-scale turns it into a parallelogram — so the order of the stages belongs to the
model, not to the order of the feature list:

```
frame:    frame slot (or defaults) ─▶ frame stages ─▶ texCoords, flipDiagonal, trim — read by both pipelines
uv:       base.uv ─▶ uv stages ─▶ ctx.uv — built where a stage reads it, the color source among them
vertex:   base.position ─▶ trim shift ─▶ local stages ─▶ placement ─▶ mesh stages ─▶ positionNode
fragment: colorSource(frame, ctx.uv) ─▶ color stages ─▶ colorNode
emission: emissionSource(frame, ctx.color) ─▶ emission stages ─▶ the emission of the sprite
```

| slot | per kind | built-in features |
| --- | --- | --- |
| `frame` | 0 or 1 | `AtlasFrame`, `AnimatedFrames`, `TableFrame`, `tableFrame()`, `ImpostorView`; `ImpostorLightView` (passes) |
| `frameStage` | any, by `order` | `Flip`, `ImpostorHull`, `ImpostorSurface`; `ImpostorLightView` (passes) |
| trim shift | built in, runs when the frame has trim margins | — |
| `local` | any, by `order` | `Anchor`, `NineSlice`, `ImpostorHull`, `FrameHull`, `QuadSize`, `ImpostorScale`, `Shear`, `Rotation` |
| `placement` | exactly 1 | `FlatPlacement`, `GroundPlacement`, `flatPlacement()`, `BillboardPlacement`, `AxisBillboardPlacement`, `axisBillboardPlacement()`, `SegmentPlacement`, `segmentPlacement()`, `ImpostorPlacement`; `LightFacingPlacement`, `MirroredBillboardPlacement` (passes) |
| `mesh` | any, by `order` | `wave()`, `bendByWind()`, `Visible`; `PlanarShadow`, `MirrorAtPlane` (passes) |
| `uv` | any, by `order` | `NineSlice`, `FrameHull` |
| `colorSource` | 0 or 1; without one the sprite is flat grey | `TextureColor`, `RepeatingTextureColor`, `ImpostorColor` |
| `color` | any, by `order` | `PaletteSwap`, `paletteSwap()`, `Tint`, `ImpostorLight`, `impostorLight()`, `Fade`, `Flash`, `ShadowMask`, `Darken` (passes) |
| `emissionSource` | 0 or 1; without one the sprite gives off no light | — |
| `emission` | any, by `order` | — |

The order bands `FrameOrder` (`Flip 100, Hull 200, Surface 300`), `LocalOrder`
(`Anchor 100, Flip 150, Slice 175, Scale 200, Shear 300, Rotate 400`), `MeshOrder`
(`Offset 100, Project 200, Mirror 300, Hide 1000`), `UvOrder` (`Slice 100`) and `ColorOrder`
(`Palette 50, Tint 100, Light 120, Mask 150, Fade 200, Flash 300, Pass 1000`) and `EmissionOrder`
(`Base 0, Pass 1000`) leave room for stages of your
own. Two stages of one order run in the order of the feature list. No built-in feature sits in
`ColorOrder.Mask`. `FrameOrder.Hull` is the band of a frame stage that cuts the quad to the content
of what it shows, as `ImpostorHull` does, `FrameOrder.Surface` that of one that works out, from the
depth and the normals of that content, where the image is read and how it lies to the light, as
`ImpostorSurface` does. `ColorOrder.Light` is the band of a color stage that lights the sprite, as
`ImpostorLight` does: after the tint, before a mask, a fade and a flash, which no light changes.
`ColorOrder.Pass` is the band of the color stages a pass brings to recolor the sprite as a whole —
`ShadowMask`, `Darken` — after every color stage of the kind. `MeshOrder.Hide` is the last word on
the position: `Visible` moves every vertex of a hidden sprite onto one point there, so a mesh stage
of your own after it has to map one point to one point, or it spreads a hidden sprite apart again.

A **frame stage** changes the frame after the frame slot has answered it, and everything that
reads the frame — the trim shift, every stage, the color source — reads the changed one: a mirror
of the image (`FrameOrder.Flip`) swaps `s` with `s + u` and the trim margins left with right, for
every frame feature at once, and leaves the triangles as they are. `LocalOrder.Flip` is the band of
a local stage that mirrors the geometry itself, which turns its triangles over — such a sprite
needs `side: DoubleSide`.

A **uv stage** moves where a vertex samples. The color source reads `ctx.uv`, the base `uv` after
every uv stage; `TextureColor` hands it through a varying, so its uv stages run per vertex and
their result is interpolated across each triangle — exact for a stage that moves grid lines
(`UvOrder.Slice`), not for one that bends the uv within a triangle.

The **trim shift** is no feature. A frame a packer trimmed covers only part of the untrimmed
sprite; the shift moves each corner of the quad to its corner of that part, measured in the unit
quad, before every local stage — so it scales, shears and turns with the sprite.

## Defining a kind

```ts check
import {
  AtlasFrame,
  defineSprite,
  FlatPlacement,
  InstancePosition,
  QuadBase,
  QuadSize,
  Rotation,
  Shear,
  type FeatureSpritesOf,
  type SpriteOf,
  TextureColor,
  Tint,
} from '@spearwolf/twopoint5d';

export const FancySprite = defineSprite({
  base: QuadBase,
  features: [InstancePosition, FlatPlacement, QuadSize, Shear, Rotation, AtlasFrame, TextureColor, Tint],
});

export type Fancy = SpriteOf<typeof FancySprite>;
export type FancyMesh = FeatureSpritesOf<typeof FancySprite>;
```

Three types lead from a kind to what it makes: `SpriteOf<typeof Kind>` is its sprite handle,
`FeatureSpritesOf<typeof Kind>` the [`FeatureSprites`](#featuresprites) that draws it — the type of
a field or a parameter that holds the mesh — and `SpriteKindApiOf<typeof Kind>` the handle without
its `VO`, the type argument of `FeatureSprites`, `FeatureSpritesGeometry` and
`FeatureSpritesMaterial`. Each answers `never` for a type that is no kind.

`defineSprite()` merges the attributes and methods of all features into **one** instanced vertex
object description: one pool, one sprite handle carrying every accessor, one `freeVO()` that moves
every attribute of a freed sprite at once. It throws, naming the features, when two of them
declare the same attribute, uniform, texture, usage alias or sprite-handle property — features
that declare a uniform shared, of one type and start value, hold one uniform instead (see
"Writing a feature") —, when a `requires` is not met, when a slot of one gets two, when no feature
places the sprite, and when the merged attributes cannot be laid out.

Every kind brings a prototype of its own. One loop over the sprites of more than four kinds is
megamorphic and runs about eighteen times slower per sprite (see `docs/architecture.md`, the
`vertex-objects/` section) — keep a hot loop to the sprites of one kind.

## A grid base

A quad cannot keep its corners when it is stretched, and it cannot bend: a stage moves four
vertices, and the image between them follows in a straight line. `gridBase({columns, rows})` is the
same quad cut into `columns × rows` cells — `(columns + 1) × (rows + 1)` vertices, two triangles
per cell, laid out by the same `make(halfWidth, halfHeight, xOffset, yOffset)` and the same
`baseArgs` — and a stage can move each grid line on its own: a banner that waves, grass that bends,
a nine-slice panel whose border keeps its size.

```ts check
import {
  AtlasFrame,
  defineFeature,
  defineSprite,
  FeatureSprites,
  FlatPlacement,
  gridBase,
  InstancePosition,
  MeshOrder,
  QuadSize,
  TextureColor,
} from '@spearwolf/twopoint5d';
import {add, mul, sin, vec3} from 'three/tsl';
import type {Node} from 'three/webgpu';

// bends the sprite along x: each column line moves up and down by the sine of where it lies
const Banner = defineFeature({
  name: 'banner',
  uniforms: {bend: 0.2},
  mesh: {
    order: MeshOrder.Offset,
    transform: (position, {attribute, uniform}) => {
      const across = attribute<'vec2'>('uv').x;
      return add(position, vec3(0, mul(sin(mul(across, Math.PI * 2)), uniform<'float'>('bend')), 0)) as unknown as Node<'vec3'>;
    },
  },
});

const Flag = defineSprite({
  base: gridBase({columns: 8, rows: 1}),
  features: [InstancePosition, FlatPlacement, QuadSize, AtlasFrame, TextureColor, Banner],
});

const flags = new FeatureSprites(Flag, {capacity: 10});
flags.createSprite()?.setSize(4, 1);
flags.setUniform('bend', 0.3);
flags.dispose();
```

- **The layout.** Vertex `k = j · (columns + 1) + i` lies on the column line `i` and the row line
  `j`, row by row from the top: its `uv` is `(i / columns, j / rows)` and its position the point of
  the quad at that uv. The triangles have the winding and the diagonal of the quad's.
- **The grid line of a vertex** is exact in its uv: `round(uv.x · columns)` is its column line,
  `round(uv.y · rows)` its row line. A stage reads the base uv through `attribute('uv')` — in every
  slot, the uv stages' result `ctx.uv` aside.
- **One base per grid.** `gridBase({columns: 3, rows: 3})` answers the same frozen base every time,
  named `grid 3x3`, with its `columns` and `rows`: a feature that needs a grid recognizes it by
  identity in its `checkKind`. The base stays for as long as a kind built on it, its geometries or
  anyone else holds it; a grid nothing uses any more is let go, and the next call builds it anew —
  grid sizes derived from data cost only the grids in use. Columns and rows are whole numbers
  from 1 to 1024, and a grid holds at most 4096 cells (`columns · rows`); anything else is refused
  with a `TypeError`.
- **Everything else works on it unchanged**: the pool, every placement and pass, the trim shift —
  it moves every vertex by where it lies on the sprite — `AtlasFrame`, `AnimatedFrames` and
  `TextureColor`. `gridBase({columns: 1, rows: 1})` draws what `QuadBase` draws.
- **It costs vertices.** A 3 × 3 grid shades 16 vertices per sprite, an 8 × 1 strip 18, the quad 4.
  Take the quad unless a stage moves the inside of the sprite; a stage that only moves the whole
  sprite — or shears it, which keeps its edges straight — works on the quad.

## Built-in features

| feature | attributes (usage) | sprite handle | slot | a new sprite |
| --- | --- | --- | --- | --- |
| `InstancePosition` | `instancePosition` (dynamic), word `position` | `x`, `y`, `z`, `setInstancePosition()`, `setPosition(x, y, z?)` | — | at the origin |
| `FlatPlacement` | — | — | placement | — |
| `GroundPlacement` | — | — | placement | — |
| `flatPlacement(options)` | — | — | placement | — |
| `BillboardPlacement` | — | — | placement | — |
| `AxisBillboardPlacement`, `axisBillboardPlacement(options)` | — | — | placement | — |
| `SegmentEnd` | `segmentEnd` (dynamic) | `endX`, `endY`, `endZ`, `setSegmentEnd(x, y, z?)` | — | ends at the origin |
| `SegmentPlacement`, `segmentPlacement(options)` | — | — | placement | — |
| `Yaw` | `yaw` (static) | `yaw` | — | 0 |
| `Orientation` | `orientation` (static) | `qx`, `qy`, `qz`, `qw`, `setOrientation()`, `setQuaternion(q)`, `getQuaternion(target?)`, `setYaw(angle)` | — | unturned, `(0, 0, 0, 1)` |
| `Anchor` | `anchor` (static) | `anchorX`, `anchorY`, `setAnchor()`, `setAnchorFromPivot(frame, slice?)` | local, `Anchor` | the middle, 0.5, 0.5 |
| `NineSlice` | `sliceInsets`, `sliceScale` (static), `sliceInsets` part of the word `texCoords` | `insetLeft` … `insetBottom`, `setSliceInsets()`, `sliceScale`, `setSliceFrame(frame, slice?)` | local, `Slice`; uv, `Slice` | no border, scale 1 |
| `QuadSize` | `quadSize` (static), word `size` | `width`, `height`, `setQuadSize()`, `setSize(w, h)` | local, `Scale` | 0 × 0 |
| `Shear` | `shear` (dynamic) | `shearX`, `shearY`, `setShear()` | local, `Shear` | 0, 0 |
| `Rotation` | `rotation` (dynamic) | `rotation` | local, `Rotate` | 0 |
| `wave(options)` | — (uniforms `waveAmplitude`, `waveFrequency`, `waveSpeed`, `time` shared) | — | mesh, `Offset` | — |
| `bendByWind(wind, options)` | — (uniforms `windBend`, `windHeight`) | — | mesh, `Offset` | — |
| `AtlasFrame` | `texCoords`, `texFlipDiagonal`, `texTrim` (static), word `texCoords` for all three | `s`, `t`, `u`, `v`, `texFlipDiagonal`, `trimLeft` … `trimBottom`, `setTexCoords()`, `setTexTrim()`, `setFrame()`, `setPreparedFrame()` | frame | all 0 |
| `AnimatedFrames` | `anim` (static): `animId`, `animOffset`; uniform `time` (shared); texture `animsMap` | `animId`, `animOffset` | frame | 0, 0 |
| `TableFrame`, `tableFrame(options)` | `frameIndex` (static); texture `frameTable` | `frameIndex` | frame | 0 |
| `FrameHull` | — (texture `frameHulls`; needs `TableFrame` or `tableFrame()`; base `gridBase({columns: 1, rows: 8})`) | — | local, `Slice`; uv, `Slice` | — |
| `Flip` | `flip` (static) | `flipX`, `flipY`, `setFlip()` | frame stage, `Flip` | unflipped, 0, 0 |
| `TextureColor` | — (texture `colorMap`) | — | color source | — |
| `RepeatingTextureColor` | — (texture `colorMap`; requires `InstancePosition`, `SegmentEnd`, `QuadSize`) | — | color source | — |
| `PaletteSwap`, `paletteSwap(options)` | `paletteRow` (static); uniforms `paletteShift`, `paletteCycle`; texture `palette` | `paletteRow` | color, `Palette` | row 0 |
| `Tint` | `color` (static) | `r`, `g`, `b`, `a`, `setColorValues()`, `setColor(color, a?)`, `getColor(target?)` | color, `Tint` | white, alpha 1 |
| `Fade` | `fade` (dynamic) | `fade` | color, `Fade` | 1 |
| `Flash` | `flash` (dynamic) | `flashR`, `flashG`, `flashB`, `flashAmount`, `setFlash(r, g, b, amount)` | color, `Flash` | white, amount 0 |
| `Emissive` | `emission` (dynamic) | `emissionR`, `emissionG`, `emissionB`, `emissionIntensity`, `setEmission(r, g, b, intensity)` | emission source | white, intensity 1 |
| `EmissiveMap` | — (texture `emissiveMap`; requires `Emissive`) | — | emission, `EmissionOrder.Base` | — |
| `Visible` | `visible` (static) | `visible` | mesh, `Hide` | shown, 1 |
| `InstanceScale` | `scale` (static) | `scale` | — (read by the built-in placement of a mesh kind) | 1 |
| `ImpostorScale` | `scale` (static); uniform `impostorSheet` (shared) | `scale` | local, `Scale` | 1 |
| `ImpostorView` | — (uniforms `impostorSheet`, `impostorCenter` shared; requires `InstancePosition`, `Yaw`, `ImpostorScale`) | — | frame | — |
| `ImpostorHull` | — (texture `impostorHulls`; requires `ImpostorView`; base `gridBase({columns: 1, rows: 8})`) | — | frame stage, `Hull`, and local, `Slice` | — |
| `ImpostorSurface` | — (texture `impostorSurface`; uniform `impostorSheet` shared) | — | frame stage, `Surface` | — |
| `ImpostorPlacement` | — (uniform `impostorCenter` shared; requires `InstancePosition`, `Yaw`, `ImpostorScale`) | — | placement | — |
| `ImpostorColor` | — (texture `impostorColor`; uniform `impostorSheet` shared) | — | color source | — |
| `ImpostorLight`, `impostorLight(options)` | — (uniforms `impostorSun`, `impostorSunColor`, `impostorSkyColor`, `impostorGroundColor`; requires `InstancePosition`) | — | color, `Light` | — |

`InstancePosition` is data alone. `FlatPlacement`, `GroundPlacement` and `BillboardPlacement` read
it and bring nothing but their placement stage, so one stands in for another on a live material
(see "Flat sprites and billboards"). `setPosition(x, y)` without a `z` keeps the `z` the sprite
has. `Yaw` and `Orientation` are data alone as well: a placement of
`flatPlacement({orientation: 'yaw'})`, the frame slot of `tableFrame({views})` and the built-in
placement of a mesh kind read the one, only a placement of `flatPlacement({orientation:
'quaternion'})` the other — a mesh kind refuses `Orientation` and names `Yaw` (see "Planes and
turns", "Frames out of a table: `tableFrame()`" and "Features on models of your own:
`FeatureMeshes`"). An impostor turns by its `Yaw` as well (see "Impostors: a 3D object as a
sprite").

`BillboardPlacement` maps the x and y of the local vertex — trimmed, scaled, sheared and turned
already — onto a right and an up vector built from the look from the instance position to the
camera position and the camera's up, in the local space of the mesh: each sprite turns toward the
camera position, so one off the middle of the view turns slightly toward it rather than lying in
the plane of the view. A mesh or its parents may be moved, turned and scaled evenly on all axes and
its billboards still face the camera. A scale that differs from axis to axis skews them.

`Tint` multiplies the **linear** color: the color map decoded from sRGB, before the renderer
encodes the result for the screen again. A dimming tint therefore looks brighter than its number —
`setColorValues(0.5, 0.5, 0.5)` halves the light, and the screen shows about 0.74 of the
brightness, not half of it. For a tint picked in sRGB, convert it: a `Color` from a hex or CSS
string (`new Color('#808080')`) or from `setRGB(r, g, b, SRGBColorSpace)` holds the linear values,
and `setColor(color)` writes them; `setColorValues()` writes its numbers as they are.

### Frames out of an atlas

A frame is three values: `texCoords` (`s, t, u, v`), `texFlipDiagonal` — a TexturePacker frame
turned by 90°, read with the two lookup components swapped — and `texTrim`, the margins a
packer cut off, as fractions of the untrimmed sprite. `setFrame(frame)` writes all three for a
frame of any atlas; the margins come from TexturePacker data, and are zero for every other and
for a frame whose `spriteSourceSize` does not lie within its `sourceSize`.
`frameTrimMargins(data, target?)` works them out by the same rule, for a feature or a material of
your own; with a `target` of its own the call allocates nothing.

```ts check
import {frameTrimMargins, type FrameTrimMargins, type TextureAtlasFrame} from '@spearwolf/twopoint5d';

declare const frame: TextureAtlasFrame<unknown>;

const margins: FrameTrimMargins = frameTrimMargins(frame.data);
```

`TexturePackerJson` reads the "JSON Hash" and "JSON Array" exports of TexturePacker and of
free-tex-packer alike, rotated and trimmed frames included. It refuses a frame that is no object
or has no `frame`, a number of `frame` that is no finite number of 0 or more (a `RangeError`), a
`meta` that is no object (a `TypeError`, with `parentCoords` as well), and — without
`parentCoords` — a `meta.size` without an area above 0, each naming the frame or the field,
before the first frame goes into the atlas: a refused json leaves the `target` as it was.

The quad of the sprite stands for the **untrimmed** sprite: size a sprite that shows trimmed
frames by the `sourceSize` of its frames, not by the measures of their `coords`.

`setFrame()` walks the coords up to their root texture on every call. A sprite that changes its
frame every frame takes `prepareSpriteFrame(frame)` once per atlas frame and
`setPreparedFrame(prepared)` per sprite: nine numbers copied, nothing worked out. A prepared frame
is a snapshot; prepare it again after its `coords` or `data` change.

The three attributes are static and take one usage together: `attributeUsage: {dynamic:
['texCoords']}` makes all three dynamic.

### Animated frames

`AnimatedFrames` takes the place of `AtlasFrame` when the frame is not stored per sprite but
read out of an `animsMap`, the data texture `FrameBasedAnimations#bakeDataTexture()` bakes. A
sprite holds only `animId` — the id `FrameBasedAnimations#add()` answers — and `animOffset`,
the seconds its animation runs ahead of the `time` uniform. The frame is picked in the shader,
so the whole animation costs no per-frame upload. `anim` is a static attribute: a later change
of `animId` or `animOffset` is marked with `spritePool.touchVO(sprite, 'anim')` or
`geometry.touch('anim')`.

The animsMap is one row of RGBA float texels. The first texels are the headers, one per
animation in the order of the ids: `[frameCount, duration, firstFrameTexel, texelsPerFrame]`.
The animations follow one after the other, each its frames — `texelsPerFrame` texels each, the
same number for the whole texture — and behind them its second header texel:

| texel | holds | present when |
| --- | --- | --- |
| 1 of a frame | `[s, t, u, v]`, the tex coords | always |
| 2 of a frame | `[width, height, flipDiagonal, endTime]` | `texelsPerFrame` is 2 or 3 |
| 3 of a frame | `[left, top, right, bottom]`, the trim margins | `texelsPerFrame` is 3 |
| second header, at `firstFrameTexel + frameCount · texelsPerFrame` | `[playback, hasDurations, cycleDuration, -2]` | always |

The bake writes 3 texels when any frame is trimmed, 2 when any frame is turned, an animation has
per-frame durations (or `includeTextureSize` is set), and 1 otherwise. A frame without a second
texel is never turned, one without a third is untrimmed. `playback` is `0` for `'loop'`, `1` for
`'once'`, `2` for `'pingpong'`; `endTime` is the end of the frame within its animation for an
animation with durations, `0` otherwise. The `-2` marks the second header — a fourth component
below `-1.5`, which no texel of a header or a frame reaches: the lowest is the `v` of a frame
flipped vertically, `-1` for one as high as its image. An animsMap built by hand without second
headers plays every animation as a loop at one duration. A reader of its own finds the
frames through `firstFrameTexel` — the frames of a later animation start one texel later per
animation before it.

**The width of the animsMap.** A bake is at most as wide as the device it is meant for takes. Hand
it the renderer once that is initialized — after `await display.start()` —, and it reads the limit
of that device; `maxTextureSize` names one outright. Without either it takes 8192 texels,
`FrameBasedAnimations.MaxTextureSize`, what every WebGPU device takes: a WebGL2 device guarantees
2048, and a bake wider than its device is built without an error and fails at the upload. A bake
wider than its limit is refused with a `RangeError`.

```ts check
import type {FrameBasedAnimations} from '@spearwolf/twopoint5d';
import type {WebGPURenderer} from 'three/webgpu';

declare const anims: FrameBasedAnimations;
declare const renderer: WebGPURenderer; // initialized: after await display.start()

export const animsMap = anims.bakeDataTexture({renderer});
```

**Playback.** `FrameBasedAnimations#add()` takes the playback with the timing, and the frame shown
follows `t = time + animOffset`:

- `'loop'` (the default): `floor((t / duration · frameCount) mod frameCount)`.
- `'once'`: the same count clamped to the frames — the first frame before the start, the last
  frame held after the end.
- `'pingpong'`: a triangle wave that shows each end frame once per turn, `0 1 2 3 2 1 0 1 …`; every
  frame lasts `duration / frameCount`, so a turn of `2 · frameCount − 2` frames lasts longer than
  `duration`.
- `durations`, seconds per frame in place of a `duration` or a `frameRate`, hold each frame for its
  own time in any of the three — the hold on the key frame of an attack. The shader finds the
  frame by a binary search of 13 lookups over the end times, for every animation of a material,
  and an animation with durations holds at most 8191 frames.

A `duration` of 0 is a still image and shows the first frame.

```ts check
import {FrameBasedAnimations, TextureCoords} from '@spearwolf/twopoint5d';

const sheet = new TextureCoords(0, 0, 256, 32);
const frames = [0, 1, 2, 3].map((i) => new TextureCoords(sheet, i * 32, 0, 32, 32));

const anims = new FrameBasedAnimations();
anims.add('explode', {frameRate: 24, playback: 'once'}, frames);
anims.add('idle', {duration: 1.2, playback: 'pingpong'}, frames);
const attack = anims.add('attack', {durations: [0.05, 0.05, 0.3, 0.1], playback: 'once'}, frames);

// 0.5: the seconds after which the one-shot holds its last frame
export const attackEnds = anims.animation(attack).cycleDuration;
```

**Start now.** A sprite starts its animation at `now` with `animOffset = -now`: `time + animOffset`
runs from 0 at that moment. With `'once'` that is the whole one-shot — set `animId` and
`animOffset`, mark `anim` with `spritePool.touchVO(sprite, 'anim')`, and
`anims.animation(id).cycleDuration` seconds later the sprite holds the last frame until the game
gives it another animation. `animation()` answers by name or by id; for a `'pingpong'`,
`cycleDuration` is one turn.

**The frames it shows.** `animation(id).frames` lists the frames in the order they are played, one
per frame of `frameCount`: out of an atlas the frame objects of that atlas — `coords` and `data`,
and a name listed twice stands there twice —, out of a `TileSet` the frame of each tile, out of a
list of `TextureCoords` `{coords}` without `data`. Code that needs the frame on screen — a hit box,
the key frame of a strike — reads it there instead of spelling out frame names. The array is frozen
and the same at every call. Its `data` is typed `unknown`, since one `FrameBasedAnimations` holds the
frames of any atlas; the data of an Aseprite frame is read through `isAsepriteFrameData()`, below.

**On the CPU.** A sprite that is not drawn through `AnimatedFrames` — a layer of art, a hit box, an
icon on a canvas — asks `animationFrameAt(animation, seconds)` for the frame the shader would show
at `t = time + animOffset`: the index into `animation(id).frames`, for `'loop'`, `'once'` and
`'pingpong'` alike, at one duration or at `durations`. It takes a `FrameBasedAnimationInfo` as
`animation()` answers it — or any object with `frameCount`, `duration`, `durations` and `playback`
— and allocates nothing, so it can run in every frame. A `duration` of 0 answers 0, and a
`frameCount` that is not a whole number of 1 or more, or seconds that are no finite number, is
refused with a `RangeError`.

```ts check
import {animationFrameAt, FrameBasedAnimations, TextureCoords} from '@spearwolf/twopoint5d';

const sheet = new TextureCoords(0, 0, 128, 32);
const frames = [0, 1, 2, 3].map((i) => new TextureCoords(sheet, i * 32, 0, 32, 32));

const anims = new FrameBasedAnimations();
const attack = anims.add('attack', {durations: [0.05, 0.05, 0.3, 0.1], playback: 'once'}, frames);
const info = anims.animation(attack);

// the frame a sprite shows 0.2 s after its animation started: the third one, held for 0.3 s
export const hit = info.frames[animationFrameAt(info, 0.2)]!;
```

`time` is a uniform: set it with `setUniform('time', seconds)` or the `uniforms` option, a write
builds nothing. The animsMap itself is a texture with `needsImage`: until it has an image the
sprite shows the whole `colorMap`, untrimmed. A `TextureLoader` or a `DataTexture` filled later
writes the image without an event, so call `touchTexture('animsMap')` once it is there. A baked
`DataTexture` already has its image. The animsMap stays the caller's; the material does not
dispose it.

### Aseprite sheets

`AsepriteJson.parse(json)` reads the json of Aseprite's "Export Sprite Sheet", in the layout
"Hash" or "Array", and answers the atlas of the frames, the `meta` and a `FrameBasedAnimations`
with one animation per frame tag:

| `direction` | frames | playback |
| --- | --- | --- |
| `forward` | `from` … `to` | `'loop'` |
| `reverse` | `to` … `from` | `'loop'` |
| `pingpong` | `from` … `to` | `'pingpong'` |
| `pingpong_reverse` | `to` … `from` | `'pingpong'` |

The frames keep their durations — as one `duration` when they are all alike, as `durations` when
they differ. Every frame carries its duration, and Aseprite writes one above 0 for each; a frame
without it, in a tag or not, is refused with a `RangeError` naming it, before the first frame goes
into the atlas. A tag with a `repeat` of `r` (Aseprite's "Repeat" field) is a `'once'` over its
frames played `r` times, a ping-pong counting each direction as one pass: a tag `kick` with repeat 1
is a one-shot. A ping-pong over one frame shows that frame once, whatever its repeat. A tag that
plays more than `FrameBasedAnimations.MaxTextureSize` (8192) frames — through its repeat, or
because it spans that many itself, with a playback of its own as well — is refused with a
`RangeError`, naming the tag, before the first frame goes into the atlas — more fit into no data
texture. The message advises a lower repeat where one pass of the tag fits, and a split into
shorter tags where it does not. A tag whose frames differ in their durations holds at most
`FrameBasedAnimations.MaxFramesWithDurations` (8191) frames and is refused the same way above it:
the message advises a lower repeat where one pass fits, and one duration for its frames or a split
into shorter tags where it does not. `parse(json, {playback: {kick: 'once'}})` names the playback
of a tag from code instead. It reads its own keys only — an inherited one such as `constructor`
names no tag —, and a value that is none of `'loop'`, `'once'` and `'pingpong'` is refused, naming
the tag, before the first frame goes into the atlas: a refused sheet leaves `options.target` as it
was.

A json that Aseprite does not write that way — without `frames` or `meta`, a frame of the layout
"Array" without a `filename`, a tag or a slice without a `name`, slice keys, `bounds`, `center` or
`pivot` the parser cannot read, two slices of one name — is refused before the first frame goes into
the atlas, and the error names what is wrong. A frame or a slice named `__proto__` is kept under
that name, as any other.

```ts check
import {AnimatedSpriteKind, AsepriteJson, type AsepriteJsonData, FeatureSprites} from '@spearwolf/twopoint5d';
import type {Texture} from 'three/webgpu';

declare const json: AsepriteJsonData; // fighter.json, exported with the tags idle, walk and kick
declare const colorMap: Texture; // fighter.png, the sheet

const [, , animations] = AsepriteJson.parse(json, {playback: {kick: 'once'}});
const animsMap = animations.bakeDataTexture();

const fighters = new FeatureSprites(AnimatedSpriteKind, {capacity: 16, textures: {colorMap, animsMap}});
const fighter = fighters.createSprite()!;
fighter.setSize(64, 64);
fighter.animId = animations.animId('idle');

// on a key press: kick now, and back to idle once the kick has played
export function kick(now: number) {
  fighter.animId = animations.animId('kick');
  fighter.animOffset = -now;
  fighters.spritePool?.touchVO(fighter, 'anim');
  return now + animations.animation('kick').cycleDuration;
}
```

Export the sheet without "Split Layers" and "Split Tags": the frame indices of a tag are positions
in the frame list, one entry per frame of the sprite. Every frame's `data` keeps its json entry and
adds `index` and `slices` — the key of each slice in force at that frame, `{bounds, center?,
pivot?}` in pixels of the untrimmed frame, `center` and `pivot` relative to `bounds` as Aseprite
writes them. The slices are frozen copies of their keys, one object per key, shared by every frame
the key is in force at; the json keeps its own.

`isAsepriteFrameData(data)` tells that data from any other and narrows it to `AsepriteFrameData`:
`true` for an object with a `frame` object, a `duration` above 0, a whole `index` of 0 or more and
`slices` that are an object. It is the way to read the slices of a frame whose type does not say
which packer wrote it — a frame of `FrameBasedAnimationInfo#frames`, or of the atlas a
`TextureStore` hands out, which is typed with TexturePacker data whatever adapter read it:

```ts check
import {type FrameBasedAnimations, isAsepriteFrameData} from '@spearwolf/twopoint5d';

declare const animations: FrameBasedAnimations; // the tags of fighter.json

// the held key frame of the kick: the frame of the longest duration
const kick = animations.animation('kick');
const durations = kick.durations ?? kick.frames.map(() => kick.duration / kick.frameCount);
const key = durations.indexOf(Math.max(...durations));

const {data} = kick.frames[key]!;
if (!isAsepriteFrameData(data)) throw new Error('fighter.json is no Aseprite sheet');

export const hitbox = data.slices['hitbox']?.bounds;
```

**In a `TextureStore` catalog** an item with an `atlasUrl` is read by an atlas adapter: the one it
names with `atlasAdapter`, else the one whose `app` matches `meta.app` of its json. An Aseprite
json says `"app": "https://www.aseprite.org/"`, so its tags become the `frameBasedAnimations` of the
item without a word of configuration; the item's own `frameBasedAnimations` entries are added
beside them. TexturePacker and free-tex-packer jsons go to `'texturepacker'`, which reads frames and
no animations. `playback` names the playback of a tag outright, as `parse(json, {playback})` does —
here for a sheet exported without Aseprite's "Repeat", whose kick would loop:

```ts check
import {TextureStore} from '@spearwolf/twopoint5d';

const store = new TextureStore();
store.parse({items: {fighter: {atlasUrl: 'fighter.json', playback: {kick: 'once'}}}});

export const animations = store.getAsync('fighter', 'frameBasedAnimations');
```

The store hands the `playback` of an item to its adapter. `'aseprite'` refuses a tag the sheet does
not carry, `'texturepacker'`, which reads no animations, refuses any; the refusal is an `error` of
the resource with `source: 'texture'`, and the item builds no atlas. An entry of the item's own
`frameBasedAnimations` carries a `playback` of its own and is not touched by it. `parse()` refuses
an item whose `playback` is no object or names a value other than `'loop'`, `'once'` and
`'pingpong'`; an image or a tile set item leaves `playback` out and reports it. An adapter of one's
own is a function `(json, parentCoords, options?) => {atlas, animations?}` — `options.playback` is
the `playback` of the item —, registered with `store.registerAtlasAdapter(name, adapter, {app})`
before the catalog is parsed.

The store above has no renderer, and the animations need none: without a renderer a `TextureStore`
loads the images and builds coordinates, atlases, tile sets and animations; only `texture` waits
until `store.renderer` is set. A `getAsync()` after a subtype its resource never builds — the
`atlas` of an image item, the `tileSet` of an atlas, the animations of an item that carries no
animation data and whose adapter reads none — rejects instead of waiting.

An item that names an adapter the store does not know builds no resource and is reported as an
`error` of the store; a field the type of an item does not read — an `imageUrl` beside an `atlasUrl`
— is left out and reported the same way. A tile set item without an `imageUrl` is reported too, and
built all the same, as a placeholder: a `getAsync()` of its texture or tile set waits until a later
`parse()` names an image for it or an `imageUrl` is written to its resource — the one
`whenResource(id)` hands out, of `type` `'tileset'`. An adapter reads the envelope the three packers
share — `frames`, `meta.size`, `meta.image` — since the resource reads the image out of the json
before any adapter runs; a packer of another format is converted to that envelope first.

### Atlases built at run time: `DynamicAtlas`

Labels, damage numbers, player names, an avatar from a url: images that exist only at run time.
`DynamicAtlas` packs them into one canvas, one `CanvasTexture` and one ordinary `TextureAtlas`, so
all of them are drawn by one `FeatureSprites` in one draw call, and `setFrame()`, `AtlasFrameTable`
and `sampleAtlasFrame()` read its frames as any other.

```ts check
import {DynamicAtlas, FeatureSprites, TexturedSpriteKind} from '@spearwolf/twopoint5d';
import type {WebGPURenderer} from 'three/webgpu';

declare const portrait: ImageBitmap; // 96 × 96, e.g. createImageBitmap(await (await fetch(url)).blob())

const ui = new DynamicAtlas({width: 1024, height: 1024, padding: 2});

// a label: measured with the atlas' own context, drawn by a callback into a frame of that size
const drawLabel = (text: string) => (ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, _w: number, h: number) => {
  ctx.font = '16px sans-serif';
  ctx.fillStyle = '#fff';
  ctx.fillText(text, 0, h - 4);
};
ui.context.font = '16px sans-serif';
const label = ui.add('hp', drawLabel('HP 20/20'), {width: ui.context.measureText('HP 20/20').width, height: 20});

// an image at its own size
const face = ui.add('knight', portrait);

const panel = new FeatureSprites(TexturedSpriteKind, {capacity: 64, textures: {colorMap: ui.texture}, transparent: true});
const hp = panel.createSprite()!;
hp.setFrame(label);
hp.setSize(label.coords.width, label.coords.height);
panel.createSprite()?.setFrame(face);

// later, the counter changes: drawn anew in place, the sprite is not written to
export const onHit = (left: number) => ui.redraw('hp', drawLabel(`HP ${left}/20`));

// once per frame, before the render: from the first call on a change waits for it, which copies the changed cells alone
export const beforeRender = (renderer: WebGPURenderer) => ui.upload(renderer);
```

**Its size.** The texture is as large as the canvas, and the atlas checks it against no device: a
size above the `maxTextureDimension2D` of the device that draws it — 8192 on every WebGPU device, at
least 2048 on a WebGL2 device — fails at the upload. The canvas takes 4 bytes per texel whether
frames fill it or not, 4 MiB at 1024 × 1024. A canvas handed in lends its size once, to
`new DynamicAtlas()`: resizing it afterwards clears it and leaves the shelves behind, so hand in a
canvas of the size it keeps.

**Packing.** The frames lie on shelves: rows as high as the frame that opened them, a frame going
onto the lowest shelf it fits beside the others, else onto a new shelf below. `padding` (default 1)
clear texels lie between two frames and around the edge; `extrude` (default 0) repeats the edge of
every frame outwards by as many texels, so linear filtering at the edge reads the frame and not the
padding. A frame never moves. A cell that `remove()` gave back takes the next frame that fits into
it, a narrower one its left part. A frame that does not fit throws, naming the size of the atlas
and the fix — there is no silent growth, which would move every frame already written to a sprite.

**`add(name, source, size?)`** takes a draw callback `(context, width, height)` — run clipped to the
frame and moved to its top left, its cell cleared — and then needs the `size`, or an `ImageBitmap`,
an image element, a canvas or an `OffscreenCanvas`, drawn at its own size or scaled to `size`. A
size is rounded up to whole texels, so a width from `measureText()` goes in as it comes. A callback
that throws leaves the atlas as it was. The frame is untrimmed; its `data` is the rectangle in the
canvas, `{frame: {x, y, w, h}}` — a copy: the atlas keeps the cell of every frame itself, and a
change to `data` moves nothing. **`redraw(name, source)`** draws a frame anew at its size, in place:
a score, a health label. A redraw that throws leaves the frame as far as it got — its cell cleared,
perhaps drawn in part — and marked for upload like any change — the whole texture until the first
`upload()`, its cell for the next `upload()` from then on; the frame and its name stay, so the next
`redraw()` mends it. An image element that is still loading (`complete` still `false`), a closed
`ImageBitmap` and a canvas of no size are refused by `add()` — with or without a size — and by
`redraw()`, before anything is cleared. An image element that has loaded without a natural size, an
SVG without `width` and `height`, is drawn at the size `add()` is given and by `redraw()` at the
size of the frame; `add()` without a size refuses it. Write both into the file where you can:
browsers make a natural size up for such an SVG (150 × 150, 300 × 150), which `add()` then takes,
and Firefox 162 squeezes one that has a `viewBox` of any other ratio than 2:1. One that failed to
load has no natural size either: `add()` refuses it without a size and takes no cell for it,
`drawImage()` throws for it with one, and `redraw()` leaves the frame cleared. **`remove(name)`**
clears the frame and lets go of its name and its cell. The frame keeps its id, and `atlas.get(id)`
still answers it — its coords show the cell, cleared until another frame is packed into it, and that
frame afterwards —, but it leaves the random draws of the atlas (`randomFrame()` and its siblings)
and a table of every frame (`frameTable(atlas)`, `atlasFrameTable(atlas)`), and the message of a
full atlas counts only the frames it holds. **`clear()`** starts over with a new `atlas`, frame ids
from 0.

The atlas draws, clears and extrudes in canvas pixels whatever the caller left on `context` — a
transform, a `globalAlpha`, a composite operation — and gives that state back afterwards, so the
`font` set for `measureText()` stays. A draw callback starts from that neutral state.

**The texture** is read upright (`flipY = false`, as every atlas of the library), in sRGB, with
straight alpha and without mipmaps; `filter: 'nearest'` for pixel art, `'linear'` by default.
`textureFor(filter)` answers the texture of the canvas with a filter: `texture` for the filter of
the atlas, which its `filter` names, else a second texture of the same canvas, the same in every
setting but its filters — smooth portraits beside pixel labels out of one atlas. A `FeatureSprites`
reads one `colorMap`, so the sprites of the other filter go into a mesh of their own:

```ts check
import {DynamicAtlas, FeatureSprites, TexturedSpriteKind} from '@spearwolf/twopoint5d';

declare const portrait: ImageBitmap; // painted, shown scaled

const ui = new DynamicAtlas({width: 512, height: 512, filter: 'nearest', extrude: 1});
const face = ui.add('portrait', portrait);

const labels = new FeatureSprites(TexturedSpriteKind, {capacity: 64, textures: {colorMap: ui.texture}});
const portraits = new FeatureSprites(TexturedSpriteKind, {capacity: 8, textures: {colorMap: ui.textureFor('linear')}});
portraits.createSprite()?.setFrame(face);
labels.createSprite();
```

The second texture is built at the first call and kept; every change reaches both, and `upload()`
copies each changed cell into both. It is a GPU texture of its own: the memory of the canvas once
more, and a whole upload goes up twice. Read linearly, a frame wants an `extrude`, so that the
filter at its edge reads the frame and not the padding. The canvas is an `OffscreenCanvas` where
there is one, a canvas element otherwise, or the `canvas` handed in, whose size the atlas takes;
under Node there is neither, and the constructor says to hand one in.

Without `upload()`, every change marks the texture, and the next render uploads the whole canvas
once — 16 MiB at 2048 × 2048, every frame for a label redrawn every frame. `upload(renderer)`,
called once per frame before the render — in the `OnStageUpdateFrame` of a `Stage2D`, which a
`StageRenderer` emits before it renders, with `display.renderer` — copies the changed cells alone
from its first call on: a change waits for the next call, which copies each cell through a small
staging texture and `renderer.copyTextureToTexture()`. Where the cells would cover half the atlas or
more, and at `clear()`, it marks the whole texture instead.

**Ownership.** The atlas owns its textures — the second one of `textureFor()` among them —, a
canvas it built, and the staging canvas and texture of `upload()`; `dispose()` releases them. A
canvas handed in stays the caller's. After `dispose()`, `texture`, `textureFor()`, `canvas`,
`context`, `add()` and `redraw()` throw, `remove()` answers `false`, and
`clear()` and `upload()` do nothing.

Text out of a bitmap font — one sprite per glyph, written into sprites of a kind such as
`TexturedSpriteKind` — is the module `text/`: `BitmapFont`, `writeText()`, `rewriteText()` and
`layoutText()`, see [the text guide](text.md).

### Frames out of a table: `tableFrame()`

Between the nine numbers of `AtlasFrame` and an animation of `AnimatedFrames` sits the sprite that
shows "frame 17 of this set": a tile, a card, a digit, a direction, a pose a game picks on the CPU.
`TableFrame` stores one number per sprite, `frameIndex`, and reads the frame out of a **frame
table** — a data texture `FrameTable#bakeDataTexture()` bakes, set as the texture `frameTable`.

```ts check
import {
  defineSprite,
  FeatureSprites,
  FlatPlacement,
  FrameTable,
  InstancePosition,
  QuadBase,
  QuadSize,
  TableFrame,
  type TextureAtlas,
  TextureColor,
} from '@spearwolf/twopoint5d';
import type {Texture} from 'three/webgpu';

declare const atlas: TextureAtlas; // cards.json, frames card_0 … card_51
declare const colorMap: Texture; // cards.png

const Card = defineSprite({base: QuadBase, features: [InstancePosition, FlatPlacement, QuadSize, TableFrame, TextureColor]});

const deck = FrameTable.fromAtlas(atlas, /^card_/);
const frameTable = deck.bakeDataTexture(); // the caller's: dispose it with the sprites
const cards = new FeatureSprites(Card, {capacity: 52, textures: {colorMap, frameTable}});

const ace = cards.createSprite()!;
ace.setSize(64, 96);
ace.frameIndex = deck.indexOf('card_0');

// later: turn the card over — frameIndex is static, so the change is marked for upload
export function show(index: number) {
  ace.frameIndex = index;
  cards.spritePool?.touchVO(ace, 'frameIndex');
}
```

- **`FrameTable`** takes the frames of an atlas as `AtlasFrameTable` does — a list of names in its
  order, a `RegExp` (the names it matches, in the order of the json), or every frame by id, a frame
  `DynamicAtlas#remove()` let go of left out — or a list of frames and bare `TextureCoords`
  (`new FrameTable(frames)`); `indexOf(name)` answers the index. Its bake is a float `DataTexture`,
  three texels a frame row by row: up to 5 592 405 frames — 2^24 texels, a bound that keeps the
  frame index the shader reads as a float exact —, where `AtlasFrameTable`, the uniform array for a
  material of one's own, stops at 341 frames. Every bake is a new texture the caller owns; a frame
  changed afterwards reaches the sprites with the next bake. Its rows are as wide as the device it
  is meant for takes: `bakeDataTexture({renderer})` reads that limit, as for an animsMap
  ([Animated frames](#animated-frames)).
- **The frame** is drawn as `AtlasFrame` draws it: a turned frame upright, a trimmed frame where the
  untrimmed sprite has it.
- **`frameIndex`** is rounded to the nearest frame, a half up; one before the first or past the last
  frame of the table shows the first or the last — the shader cannot throw. It is static; a sprite
  animated on the CPU, which writes it every frame, takes
  `attributeUsage: {dynamic: ['frameIndex']}`.
- Until the frame table has an image the sprite shows the whole `colorMap`.

**Directional frames.** The 8-direction sprites of every boomer shooter, the cheap impostor of a
tree: `tableFrame({views: n})` picks, in the frame `frameIndex`, the view the camera sees the sprite
from. A camera that rises over the tree sees the same side views from there; such a tree is an
[impostor](#impostors-a-3d-object-as-a-sprite). `tableFrame({views: n})` needs `Yaw`, the facing of
the sprite, and `InstancePosition`:

```ts check
import {
  axisBillboardPlacement,
  defineSprite,
  FeatureSprites,
  FrameTable,
  InstancePosition,
  QuadBase,
  QuadSize,
  tableFrame,
  type TextureAtlas,
  TextureColor,
  Yaw,
} from '@spearwolf/twopoint5d';
import type {Texture} from 'three/webgpu';

declare const atlas: TextureAtlas; // stalker.json: stalker_<anim>_<view>_<frame>
declare const colorMap: Texture; // stalker.png, nearest

const Stalker = defineSprite({
  base: QuadBase,
  features: [InstancePosition, axisBillboardPlacement(), QuadSize, Yaw, tableFrame({views: 8}), TextureColor],
});

const walk = FrameTable.fromAtlas(atlas, /^stalker_walk_/);
const stalkers = new FeatureSprites(Stalker, {
  capacity: 16,
  textures: {colorMap, frameTable: walk.bakeDataTexture()},
  attributeUsage: {dynamic: ['frameIndex', 'yaw']},
});

const stalker = stalkers.createSprite()!;
stalker.setSize(2, 2);
stalker.yaw = Math.PI / 2; // facing +x

export function frame(time: number) {
  stalker.frameIndex = Math.floor(time / 0.15) % 4; // walk frame 0 … 3
  stalkers.update();
}
```

- **The views of a frame** — `n` is a whole number from 2 to 64 — are `n` consecutive entries of
  the table, view 0 first. `frameIndex` counts frames as it does without views, and the shader
  reads entry `floor(frameIndex + 0.5) · n + view`; a `frameIndex` past the last frame shows the
  matching view of the last frame, one before the first that of the first.
- **View `k`** is the camera `k · 360° / n` counter-clockwise, seen from above, from the front of
  the sprite: view 0 its front, for eight views view 2 its left side and view 6 its right. The front
  is where `Yaw` turns it, `(sin yaw, 0, cos yaw)` in the local space of the mesh —
  `Object3D.rotation.y` — and the angle of the camera is measured the same way:
  `view = round((atan2(toCamera.x, toCamera.z) − yaw) / (2π / n)) mod n`. Under an orthographic camera
  `toCamera` is the direction towards the camera, one for every sprite: sprites of one yaw show one view,
  wherever they stand. The lookbook's `stalker`
  is rendered in that order and its json lists every frame's eight views in a row, so
  `FrameTable.fromAtlas(atlas, /^stalker_walk_/)` is the table as it is. A sheet that counts its
  views clockwise is reordered by its names, view `k` there being view `(n − k) mod n` here:
  `` [0, 7, 6, 5, 4, 3, 2, 1].map((v) => `imp_${frame}_${v}`) ``.
- The angle lies in the xz plane of the mesh, about +y: right for `axisBillboardPlacement()`,
  `BillboardPlacement` and `flatPlacement({orientation: 'yaw'})`. A mesh laid out in the xy plane
  under `axisBillboardPlacement({axis: 'z'})` gets its views about +y all the same; turn such a mesh
  instead. Straight above or below the sprite, where the angle is undefined, the camera sees view 0,
  the front view, whatever the yaw.
- The camera is the one that renders: a `ShadowPass` and a `ReflectionPass` show the view the camera
  sees, as the games of the genre do. A frame stage runs after the view is picked.

### Cut to the content: `FrameHull`

Most of the quad around a blade of grass, a reed or a flower is empty, and every pixel of it runs the
fragment shader for nothing — thousands of times over in a meadow the camera stands in. `FrameHull` cuts
each sprite to the content of its frame: the quad becomes a strip of eight bands one above the other, each
about as wide as the content of the frame is there. The picture stays the same.

```ts check
import {
  axisBillboardPlacement,
  bakeFrameHulls,
  defineSprite,
  FeatureSprites,
  FrameHull,
  FrameTable,
  gridBase,
  InstancePosition,
  QuadSize,
  TableFrame,
  type TextureAtlas,
  TextureColor,
} from '@spearwolf/twopoint5d';
import type {Texture} from 'three/webgpu';

declare const atlas: TextureAtlas; // meadow.json
declare const colorMap: Texture; // meadow.png, nearest
declare const image: ImageBitmap; // meadow.png, decoded

const Plant = defineSprite({
  base: gridBase({columns: 1, rows: 8}),
  features: [InstancePosition, axisBillboardPlacement(), QuadSize, TableFrame, FrameHull, TextureColor],
});

const plants = FrameTable.fromAtlas(atlas);
// both textures are the caller's: dispose them with the sprites
const frameTable = plants.bakeDataTexture();
const frameHulls = bakeFrameHulls(plants, image, {alphaTest: 0.5});
const meadow = new FeatureSprites(Plant, {capacity: 1000, textures: {colorMap, frameTable, frameHulls}, alphaTest: 0.5});

const reed = meadow.createSprite()!;
reed.setSize(1.1, 5.6);
reed.frameIndex = plants.indexOf('reed-0');
```

- **The bake.** `bakeFrameHulls(table, image)` reads the alpha of the image the frames of the table were cut
  from — an image, a bitmap or a canvas at its measures, or its pixels as `getImageData()` answers them —
  and answers a texture with one cut per entry of the table, frames times views for `tableFrame({views})`.
  A pixel counts as content from an alpha of 1/255 on, every pixel the default alpha test draws; hand in
  the `alphaTest` of the material where it cuts away more. The bake runs once, at load: about 11 ms in the
  browser for the 18 plants of the lookbook's `swaying-grass`. A new table needs a new bake. An image
  smaller than the atlas its frames lie in is refused.
- **What it saves.** The content is grown by at least half a texel, as far as a linear filter reaches, and
  the strip follows it. The strips of the plants of `swaying-grass` take 0.56 of their quads, counted as
  often and as large as the meadow shows them, from 0.48 to 0.66 plant by plant, where the plants
  themselves take 0.36. A frame its content fills saves little; one without content draws nothing.
- **Every frame alike.** A turned frame, a trimmed one — the strip lies within the part the packer kept —,
  a frame `Flip` mirrors, and blended sprites with `transparent: true`: the strip draws no pixel twice.
- **The kind.** `FrameHull` sits on `gridBase({columns: 1, rows: 8})` beside `TableFrame` or a form of
  `tableFrame()`; `defineSprite()` refuses another base and a kind without a frame table, naming the fix.
  It moves the lines of the base before `QuadSize` scales the sprite, and the uv along with them, so
  `Anchor`, `Shear`, `Rotation` and the `baseArgs` work as on the quad. Without the texture the sprite is
  the full quad.
- **It costs vertices.** A sprite is 18 vertices and 16 triangles in place of 4 and 2: worth it where the
  sprites cover many pixels and much of their quads is empty.
- A mesh stage of your own that bends the sprite moves the lines between the bands, which lie where the
  content is, not evenly: `wave({weight: 'top'})` weighs by the `uv` of the base and bends a cut plant at
  other heights than a whole one; `wave({weight: 'uniform'})` fits.
- A table holds up to 417 792 entries for `FrameHull`: their cuts fit into a texture every device takes.
  `bakeFrameHulls()` refuses a larger one; split it into several tables, each with its sprites.

An impostor is cut to the same strip, to what its three pictures show (see "Impostors: a 3D object as a
sprite").

### Flip

`Flip` mirrors the image of a sprite — left for right with `flipX`, upside down with `flipY` — and
leaves its triangles as they are: a platformer's character faces left and stays visible under the
default `FrontSide`. A negative width would mirror it too, but turns the triangles over, and
`setTexCoords()` with a negative `u` breaks a trimmed frame and cannot reach `AnimatedFrames`.

```ts check
import {
  AnimatedFrames,
  defineSprite,
  FeatureSprites,
  FlatPlacement,
  Flip,
  InstancePosition,
  QuadBase,
  QuadSize,
  TextureColor,
} from '@spearwolf/twopoint5d';

const Fighter = defineSprite({
  base: QuadBase,
  features: [InstancePosition, FlatPlacement, QuadSize, AnimatedFrames, TextureColor, Flip],
});
const fighters = new FeatureSprites(Fighter, {capacity: 8});
const hero = fighters.createSprite()!;
hero.setSize(64, 64);

export function walk(velocityX: number) {
  hero.flipX = velocityX < 0 ? 1 : 0; // the sheet faces right
  fighters.spritePool?.touchVO(hero, 'flip');
}
```

- **A frame stage** at `FrameOrder.Flip`: the frame's `s` and `s + u` swap places, and its trim
  margins left for right. The drawn x is the `s` axis for every frame, so it mirrors a frame of
  `AtlasFrame`, every frame `AnimatedFrames` picks — in every playback mode — and a frame the
  packer turned or trimmed alike; a trimmed frame stays where the flipped untrimmed sprite has it,
  on its foot. Without a frame feature it mirrors the whole texture.
- **0 or 1.** A value of 0.5 and above counts as 1, so a flag never draws a squeezed image.
  `flip` is static: mark a change with `touchVO(sprite, 'flip')`, or build a geometry with
  `attributeUsage: {dynamic: ['flip']}` for sprites that turn every few frames.
- **The frame records the mirror** in `mirror`, so `Anchor` mirrors the anchor and `NineSlice` the
  border along with the image.
- **Every base and every pass.** It works on the quad and on `gridBase()`, and `ShadowPass`,
  `ReflectionPass` and `BillboardReflectionPass` draw the flipped image.
- `LocalOrder.Flip` is a different thing: the band of a local stage of one's own that mirrors the
  geometry, whose sprites need `side: DoubleSide`.

### Anchor

`Anchor` says where the position of a sprite sits on its image — the middle, the foot, the top left
corner — per sprite, as fractions of the untrimmed sprite: `anchorX` from the left edge, `anchorY`
from the top down, `(0.5, 0.5)` the middle a new sprite starts with. A sprite turns about its
anchor, and a placement puts the anchor on the instance position.

```ts check
import {
  Anchor,
  AsepriteJson,
  type AsepriteJsonData,
  AtlasFrame,
  defineSprite,
  FeatureSprites,
  FlatPlacement,
  Flip,
  InstancePosition,
  QuadBase,
  QuadSize,
  TextureColor,
} from '@spearwolf/twopoint5d';

declare const json: AsepriteJsonData; // fighter.json: a 64 × 64 canvas, a slice "pivot" at the feet

const Fighter = defineSprite({
  base: QuadBase,
  features: [InstancePosition, FlatPlacement, QuadSize, Anchor, AtlasFrame, TextureColor, Flip],
});
const [atlas] = AsepriteJson.parse(json);
const fighters = new FeatureSprites(Fighter, {capacity: 8});
const hero = fighters.createSprite()!;
const frame = atlas.frame('fighter 0.aseprite')!;
hero.setSize(64, 64);
hero.setFrame(frame);
hero.setAnchorFromPivot(frame); // pivot {x: 32, y: 63}: the anchor (0.5, 1), the feet
hero.setPosition(100, 0); // stands on y = 0
```

- **A local stage** at `LocalOrder.Anchor`: it moves the unit quad by `(0.5 − anchorX, anchorY −
  0.5)` before `QuadSize` scales it, so the anchor is a fraction of the sprite's size whatever the
  size, and of the untrimmed sprite — an animation through trimmed frames of different measures
  keeps its feet where they are. It works on the quad and on every grid.
- **It counts from where the base puts the position**: the middle, under the default `baseArgs`. A
  `baseArgs` offset moves the sprite as well, and the two add up — a kind with `Anchor` leaves
  `baseArgs` at its default.
- **`Flip`** mirrors the anchor with the image: a fighter whose pivot lies off its middle keeps its
  body on its position when it turns.
- **`setAnchorFromPivot(frame, sliceName?)`** reads the pivot of an Aseprite slice of the frame —
  the slices `AsepriteJson.parse()` writes into its data — and takes the **bottom left corner** of
  the pixel the pivot marks, as a fraction of the untrimmed frame: a figure whose pivot marks the
  pixel under its feet stands on its position. Without `sliceName` it takes the one slice that has
  a pivot. A frame without slices, a slice it does not carry or without a pivot, and several slices
  with a pivot and no name are refused, naming the fix. It allocates nothing.
- **Animations.** The anchor belongs to the sprite: a sprite of `AnimatedFrames` takes the pivot of
  one frame of its animation, when the animation starts — an Aseprite canvas keeps the ground where
  it is from frame to frame.
- `anchor` is static: mark a change with `touchVO(sprite, 'anchor')`. Under `ShadowPass` the shadow
  starts at the anchor; `writeText()` writes no anchor (see `docs/text.md`).

### Nine-slice panels

`NineSlice` keeps the border of a frame at its size in pixels and stretches the middle: one small
frame draws a panel, a dialog box, a button or a health bar of any size. It lives on
`gridBase({columns: 3, rows: 3})` and requires `QuadSize`; `setSize()` stretches the panel.

```ts check
import {
  Anchor,
  AsepriteJson,
  type AsepriteJsonData,
  AtlasFrame,
  defineSprite,
  FeatureSprites,
  FlatPlacement,
  gridBase,
  InstancePosition,
  NineSlice,
  QuadSize,
  TextureColor,
} from '@spearwolf/twopoint5d';
import type {Texture} from 'three/webgpu';

declare const json: AsepriteJsonData; // panels.aseprite.json: one canvas, a slice with a center per panel
declare const colorMap: Texture; // panels.png

const Panel = defineSprite({
  base: gridBase({columns: 3, rows: 3}),
  features: [InstancePosition, FlatPlacement, QuadSize, Anchor, NineSlice, AtlasFrame, TextureColor],
});
const [kit] = AsepriteJson.parse(json);
const panels = new FeatureSprites(Panel, {capacity: 32, textures: {colorMap}});

const dialog = panels.createSprite()!;
dialog.setSliceFrame(kit.frame('panels 0.aseprite')!, 'panel-stone'); // the frame and its 8-pixel border
dialog.sliceScale = 3; // a pixel of the border is 3 units: the pixel art drawn at 3 ×
dialog.setSize(320, 96);
dialog.setAnchor(0, 0); // placed by its top left corner
dialog.setPosition(16, 200);
```

- **The insets** are left, top, right and bottom of the upright frame, in its pixels:
  `setSliceInsets(8, 8, 8, 8)`, a new sprite has none. `sliceScale` — the units of the mesh a pixel
  of the border takes, 1 by default — sizes the border on screen: it is `inset · sliceScale` units
  wide whatever `setSize()` says.
- **How.** A local stage at `LocalOrder.Slice`, before `QuadSize` scales, moves the inner grid lines
  of the position to the border; a uv stage at `UvOrder.Slice` moves those of the uv to as many
  pixels of the frame, measured in the texels of the `colorMap` (`textureSize()`). A frame the
  packer turned slices as its upright copy.
- **`setSliceFrame(frame, slice?)`** writes the frame through `AtlasFrame` and its border at once:
  out of the `center` of an Aseprite slice — named, or the one slice of the frame that has a center
  — taking the part of the frame the slice's `bounds` cover, so a UI kit drawn on one canvas gives
  every panel by name; or with the insets handed in, `setSliceFrame(atlas.frame('panel-stone'),
  [8, 8, 8, 8])`, for a packer with an insets file of its own. It **refuses a trimmed frame** — a
  nine-slice frame is packed untrimmed, or the packer cuts into its border — and names the fix for a
  missing slice or center and for insets that are not four numbers of 0 or more. A frame written
  with `setFrame()` is not checked: a trimmed one draws its border cut where the packer cut it.
- **Uploads.** `sliceInsets` is part of the usage word `texCoords`: a geometry built with
  `attributeUsage: {dynamic: ['texCoords']}` uploads the insets with the frame on every `update()`.
  Otherwise mark a later `setSliceFrame()` with `spritePool.touchVO(panel, 'texCoords',
  'sliceInsets')` — under the default usage both sit in the one static buffer, and `'texCoords'`
  alone marks them as well.
- **Borders wider than the panel** shrink in proportion until they meet: the middle vanishes and
  no triangle turns over. Insets wider than the frame shrink in the uv alike.
- **With the others.** `Anchor` places a panel by any point — `(0, 0)` its top left corner; `Flip`
  mirrors the border with the image, its left border then the frame's right one; every pass draws
  the sliced panel. The measure is the unit quad of the default `baseArgs`, as for the trim shift.
- `checkKind` refuses a kind on any other base — `defineSprite: feature "nineSlice": needs the base
  gridBase({columns: 3, rows: 3}), not "quad" — …` —, one no feature of which declares the
  `colorMap`, and one with a form of `segmentPlacement()`: `"nineSlice" sets its border in the
  local quad, and a segment of "segmentPlacement" holds only its caps there — the border would land
  inside the segment. For a bar with fixed ends, lay a nine-slice panel with FlatPlacement, turn it
  with Rotation and stretch it with setSize(length, thickness), or draw the ends as sprites of their
  own at the ends of the segment`. The segment placement checks the same, so the refusal holds as
  well when a segment placement is to stand in for the placement of a live nine-slice material.
  A 3 × 3 grid shades 16 vertices per sprite.

### Waves: sway and scroller

`wave(options)` moves the placed vertex along an axis of the mesh by a sine of time and of the
instance position — one stage, two looks. `wave({weight: 'top'})` sways grass, trees, flags and
seaweed: the top moves, the foot stays. `wave({weight: 'uniform'})` moves the whole sprite: the
glyphs of a sine scroller, a bobbing row of coins. `wave({weight: 'height'})` sways by the height of
the vertex above its instance position, which a model of a mesh kind and an impostor sway by alike.
For gusts that travel over a field and take everything on it along, see [gusts that run over the
land](open-world.md#gusts-that-run-over-the-land-wind).

```ts check
import {
  AtlasFrame,
  defineSprite,
  FeatureSprites,
  FlatPlacement,
  gridBase,
  InstancePosition,
  QuadBase,
  QuadSize,
  TextureColor,
  wave,
} from '@spearwolf/twopoint5d';

// grass that bends: four rows of cells, each row line moves on its own
const Grass = defineSprite({
  base: gridBase({columns: 1, rows: 4}),
  features: [InstancePosition, FlatPlacement, QuadSize, AtlasFrame, TextureColor, wave({weight: 'top'})],
});

// coins that bob along a row, each whole
const Coin = defineSprite({
  base: QuadBase,
  features: [InstancePosition, FlatPlacement, QuadSize, AtlasFrame, TextureColor, wave({weight: 'uniform'})],
});

// the foot on the ground: the pivot at the bottom edge
const meadow = new FeatureSprites(Grass, {
  capacity: 500,
  baseArgs: [0.5, 0.5, 0, 0.5],
  // 6 units at the top, a wave every 40 units, a third of a wave per second
  uniforms: {waveAmplitude: 6, waveFrequency: 1 / 40, waveSpeed: 1 / 3},
});
for (let i = 0; i < 100; i++) {
  const blade = meadow.createSprite();
  blade?.setPosition(i * 4, 0, 0);
  blade?.setSize(8, 32);
}

const coins = new FeatureSprites(Coin, {capacity: 16, uniforms: {waveAmplitude: 2, waveFrequency: 1 / 64, waveSpeed: 0.5}});

export function frame(seconds: number) {
  meadow.setUniform('time', seconds);
  coins.setUniform('time', seconds);
  meadow.update();
  coins.update();
}
```

```text
phase  = 2π · (waveFrequency · (x + z of instancePosition) − waveSpeed · time)
weight = (1 − uv.y)²    for 'top', with uv the base uv: 1 at the top edge, 0 at the foot
       = 1              for 'uniform'
       = clamp((vertex.y − instancePosition.y) / waveHeight, 0, 1)²    for 'height'
axis   = (1, 0, 0) · (0, 1, 0) · (0, 0, 1)    for 'x', 'y', 'z'
       = normalize(windDirection) along (x, 0, y)    for 'wind'
vertex = vertex + axis · waveAmplitude · weight · sin(phase)
```

- **Units.** `waveAmplitude` is in units of the mesh, `waveFrequency` in waves per unit of the mesh,
  `waveSpeed` in waves per second; the wave runs towards +x at `waveSpeed / waveFrequency` units per
  second, a negative speed the other way. The uniforms belong to the kind: `waveAmplitude`,
  `waveFrequency` and `waveSpeed` start at 1, `time` at 0, and the weight `'height'` adds
  `waveHeight` at 1, the axis `'wind'` `windDirection` at `[1, 0]` — set them through `uniforms` or
  `setUniform()`; `bindUniform()` binds them like any other.
- **The phase** comes from `x + z` of the instance position, so a field does not sway in lockstep:
  a row in the XY plane takes it from x, a field on the ground in the XZ plane gets a diagonal
  front. There is no phase or amplitude per sprite; a kind that needs one writes a mesh stage of its
  own, as `Banner` under "A grid base" does.
- **The axis** is `'x'` for `'top'` and `'height'`, `'y'` for `'uniform'`; `wave({weight: 'top', axis: 'z'})`
  takes another. It is an axis of the mesh, after the placement: wind blows along X whichever way a
  billboard faces. `axis: 'wind'` moves along `(windDirection.x, 0, windDirection.y)` on the ground:
  `windDirection` is a `vec2` that starts at `[1, 0]`, is normalized in the stage — its length counts
  nothing, `waveAmplitude` is the strength, and a zero direction is calm — and is shared, so a kind
  or a field turns the wind with one `setUniform('windDirection', x, z)`.
- **The height** weighs the vertex as it is placed: `'height'` reads neither the frame nor the uv, so
  it runs on a model of `FeatureMeshes` and on an impostor sprite alike, where `'top'` is the top of
  an image and a mesh kind refuses it: `on a mesh kind the top of the image means nothing — take wave({weight: 'height'})`.
  `waveHeight`, in units of the mesh and 1 to start, is the height at which the sway is full; above
  it the weight stays 1, and at 0 everything above the foot sways by the full amount. Set it to the height of the model and the top sways by the amplitude, the
  foot stands. A model and its impostor with the same uniforms sway by the same amount.
- **Quad or grid.** On the quad `'top'` is a shear — the two top corners move by the full amount,
  the bottom ones stay. On `gridBase({columns: 1, rows: n})` every row line moves by its own weight,
  halfway up a quarter of the top's amount: the sprite bends. `'uniform'` moves every vertex alike,
  so take the quad for it. The weight is the base uv's: a pivot moved by `baseArgs`, an `Anchor` and
  a trimmed frame weigh as the untrimmed sprite does. It is the top of the image that sways: under
  `Flip` with `flipY` the image hangs upside down and the bottom of the quad sways — a vine hanging
  from a ceiling.
- **`time` is shared** with `AnimatedFrames`: a kind with both holds one `time`, and one
  `setUniform('time', t)` plays the animation and moves the wave.
- **One wave per kind.** Every form is named `wave`, and `defineSprite()` refuses a second:
  `a kind takes one wave — pick one weight and one axis, or write a mesh stage of your own for a second motion`.
  `wave()` answers one frozen feature per set of options and refuses options without a `weight`, an
  unknown weight (the three are `'top'`, `'uniform'` and `'height'`) and an unknown axis with a `TypeError`.
- **Passes** draw the mesh stages of the kind, so a shadow or a reflection sways with its sprite; a
  pass that wants it still leaves the wave out, `without: ['wave']`.

From a breeze to a storm: a field of models that sway by their height, the amplitude swelled over
time and the wind turned.

```ts check
import {BoxGeometry, MeshStandardMaterial} from 'three/webgpu';
import {defineMeshKind, FeatureMeshes, InstancePosition, wave} from '@spearwolf/twopoint5d';

const Reed = defineMeshKind({features: [InstancePosition, wave({weight: 'height', axis: 'wind'})]});

// 3 units high, the foot on its instance position
const geometry = new BoxGeometry(0.2, 3, 0.2).translate(0, 1.5, 0);
const reeds = new FeatureMeshes(Reed, {
  parts: [{geometry, material: new MeshStandardMaterial({color: 0x6a9f4a})}],
  capacity: 400,
  uniforms: {waveHeight: 3, waveFrequency: 1 / 12, waveSpeed: 1 / 4},
});
for (let i = 0; i < 400; i++) {
  reeds.createInstance()?.setPosition((i % 20) * 1.5, 0, Math.floor(i / 20) * 1.5);
}

export function frame(seconds: number) {
  // a breeze of 0.1 units, a gust every 20 seconds that swells to 1.2: a storm
  const gust = Math.max(0, Math.sin((seconds / 20) * Math.PI)) ** 4;
  reeds.setUniform('waveAmplitude', 0.1 + 1.1 * gust);
  // the wind veers by a turn in 90 seconds; its length counts nothing
  const turn = (seconds / 90) * 2 * Math.PI;
  reeds.setUniform('windDirection', Math.cos(turn), Math.sin(turn));
  reeds.setUniform('time', seconds);
  reeds.update();
}
```

### Wind: `windAt()`

One number from a breeze to a storm, and the sway of every plant to match: `windAt(strength)` answers
the `waveAmplitude`, `waveFrequency` and `waveSpeed` of one layer for a `strength` from 0 to 1. A wood
and its meadow take the same strength and each its own amplitude — a tree sways by a small share of its
height, grass by most of its own. The strength holds for the whole field at once; a gust that is here
and not yet there comes from a [`Wind`](open-world.md#gusts-that-run-over-the-land-wind).

```ts check
import {
  AtlasFrame,
  defineSprite,
  FeatureSprites,
  FlatPlacement,
  gridBase,
  InstancePosition,
  QuadSize,
  TextureColor,
  wave,
  windAt,
} from '@spearwolf/twopoint5d';

// the trees sway by their height, the grass by the top of its image, both along the wind
const Tree = defineSprite({
  base: gridBase({columns: 1, rows: 4}),
  features: [InstancePosition, FlatPlacement, QuadSize, AtlasFrame, TextureColor, wave({weight: 'height', axis: 'wind'})],
});
const Grass = defineSprite({
  base: gridBase({columns: 1, rows: 4}),
  features: [InstancePosition, FlatPlacement, QuadSize, AtlasFrame, TextureColor, wave({weight: 'top', axis: 'wind'})],
});

// waveHeight is the height of the trees, where the sway is full
const forest = new FeatureSprites(Tree, {capacity: 200, baseArgs: [0.5, 0.5, 0, 0.5], uniforms: {waveHeight: 9}});
const meadow = new FeatureSprites(Grass, {capacity: 2000, baseArgs: [0.5, 0.5, 0, 0.5]});

// the rate of the falling leaves, written where the page's own particles read it
let leafRate = 2;

export function setWind(strength: number, seconds: number) {
  const trees = windAt(strength, {amplitude: [0.2, 1.4]});
  forest.setUniform('waveAmplitude', trees.amplitude);
  forest.setUniform('waveFrequency', trees.frequency);
  forest.setUniform('waveSpeed', trees.speed);

  const grass = windAt(strength, {amplitude: [0.08, 0.5]});
  meadow.setUniform('waveAmplitude', grass.amplitude);
  meadow.setUniform('waveFrequency', grass.frequency);
  meadow.setUniform('waveSpeed', grass.speed);

  leafRate = 2 + 30 * trees.eased;

  forest.setUniform('time', seconds);
  meadow.setUniform('time', seconds);
  forest.update();
  meadow.update();
}

export function currentLeafRate() {
  return leafRate;
}
```

The result is `{amplitude, frequency, speed, strength, eased}`, a fresh plain object per call:

```text
t      = clamp(strength, 0, 1)
value  = breeze · (1 − t) + storm · t      for amplitude, frequency and speed
eased  = t²
```

| Option      | Default        | Unit                  | Result      | Written to      |
| ----------- | -------------- | --------------------- | ----------- | --------------- |
| `amplitude` | `[0.2, 1.4]`   | metres at the top     | `amplitude` | `waveAmplitude` |
| `frequency` | `[0.05, 0.12]` | waves per metre       | `frequency` | `waveFrequency` |
| `speed`     | `[0.15, 0.6]`  | waves per second      | `speed`     | `waveSpeed`     |

- **Two curves.** `strength` is the clamped input, the linear curve of amplitude, frequency and speed;
  `eased` is its square, for a rate that rises faster than the sway — the leaves of a gale, `2 + 30 · eased`
  — while a speed of the leaves that grows with the sway takes `strength`.
- **The defaults** are the trees of a wood in metres, 6 to 12 m high with `waveHeight` at their height;
  a scene of another scale passes ranges of its own. A range left out takes its default on its own, so
  `{amplitude: [0.08, 0.5]}` gives grass its amplitude and the wave of the wood. The ends are the given
  numbers to the last bit: `windAt(0)` is the breeze, `windAt(1)` the storm.
- **A strength beyond the ends** is clamped, −1 is 0 and 2 is 1, as the end of a slider is, and
  `strength` of the result shows the clamped value. A strength that is no finite number — `NaN`,
  `±Infinity`, a string, `undefined` — is refused with a `RangeError`.
- **A range** is a pair of two finite numbers, `[breeze, storm]`; anything else is refused, a wrong
  shape with a `TypeError`, a non-finite end with a `RangeError`. Any finite pair is allowed: an equal
  pair is a constant (to rounding), a storm below the breeze falls with the strength, a negative speed
  runs the wave the other way.
- **Options** that are no object and a key other than `amplitude`, `frequency` and `speed` are refused
  with a `TypeError` that names the three, so `ampltude` does not leave the default in place unseen.
- **Cost.** One small object per call, no state: for a slider or a gust per frame, not for a loop over
  sprites.

### Fade and flash

`Fade` multiplies the alpha of a sprite by its `fade`: spawning, dying, fog of war. `Flash` mixes
its color towards a flash color by `flashAmount`, alpha kept: a hit flash, a freeze tint, a damage
blink — what `Tint` cannot do, since a tint only multiplies and so only darkens.

```ts check
import {
  AtlasFrame,
  defineSprite,
  Fade,
  FeatureSprites,
  FlatPlacement,
  Flash,
  InstancePosition,
  QuadBase,
  QuadSize,
  TextureColor,
  Tint,
} from '@spearwolf/twopoint5d';

const Enemy = defineSprite({
  base: QuadBase,
  features: [InstancePosition, FlatPlacement, QuadSize, AtlasFrame, TextureColor, Tint, Fade, Flash],
});

const enemies = new FeatureSprites(Enemy, {capacity: 100, transparent: true});
const enemy = enemies.createSprite();
if (enemy != null) {
  enemy.fade = 0.5; // alpha × 0.5
  enemy.setFlash(1, 1, 1, 0.8); // rgb mixed towards white by 0.8, alpha kept
  enemy.flashAmount = 0; // the flash is over
}
enemies.update();
enemies.dispose();
```

- Both attributes are **dynamic** — a fade and a flash change from frame to frame — and every
  `update()` uploads them. A kind whose sprites fade once takes `attributeUsage: {static:
  ['fade']}`.
- A fade between 0 and 1 blends only on a material with `transparent: true`, and the default alpha
  test drops a sprite faded to 0, as for the alpha of `Tint`.
- The fourth value of `flash` is a weight, not an alpha: `flashAmount` 0 leaves the sprite as it
  is, 1 draws it in the flash color. A flash color above 1 is brighter than white and glows under
  a bloom (see "Glow: emissive sprites with bloom").
- The passes leave both alone where they should: `ShadowMask` and `Darken` run after them, in
  `ColorOrder.Pass`, so a fading sprite throws a fading shadow, a flashing one a plain shadow, and
  its reflection flashes darkened.

### Dissolve

`Dissolve` cuts a sprite or a model through a noise: `dissolve` is 0 for a whole object and 1 for a
gone one, and in between the fragments where a 3D noise of the base position lies under it are dropped, a band
of `dissolveEdge` above the cut glowing in `dissolveEdgeColor`. It is written for both forms, a sprite
kind and a mesh kind: the same feature, the same attribute.

```ts check
import {
  defineMeshKind,
  defineSprite,
  Dissolve,
  FeatureMeshes,
  FeatureSprites,
  FlatPlacement,
  InstancePosition,
  QuadBase,
  QuadSize,
  TextureColor,
} from '@spearwolf/twopoint5d';
import {BoxGeometry, MeshStandardMaterial, Texture} from 'three/webgpu';

const Crystal = defineSprite({
  base: QuadBase,
  features: [InstancePosition, FlatPlacement, QuadSize, TextureColor, Dissolve],
});
const Rock = defineMeshKind({features: [InstancePosition, Dissolve]});

const crystals = new FeatureSprites(Crystal, {capacity: 10, textures: {colorMap: new Texture()}});
const rocks = new FeatureMeshes(Rock, {
  parts: [{geometry: new BoxGeometry(1, 1, 1), material: new MeshStandardMaterial()}],
  capacity: 10,
});
const crystal = crystals.createSprite();
const rock = rocks.createInstance();

// both grow in over a second: ease dissolve from 1 to 0
export function frame(seconds: number) {
  const dissolve = 1 - Math.min(seconds, 1);
  if (crystal != null) crystal.dissolve = dissolve;
  if (rock != null) rock.dissolve = dissolve;
  crystals.update();
  rocks.update();
}
```

- `dissolve` is a **dynamic** attribute, 0 for a new sprite or instance; every `update()` uploads it.
- The uniforms belong to the kind: `dissolveScale` (4, noise cells per unit of the base position),
  `dissolveEdge` (0.06, the width of the glowing band in noise values) and `dissolveEdgeColor`
  (`[1, 0.6, 0.2]`). The base position is quad space on a sprite, a unit across for a `QuadBase`, and
  model space on a model, so a sprite takes a larger `dissolveScale` for the same grain.
- The stage writes alpha 0 where it cuts: the alpha test of a sprite and the discard of a model
  drop those fragments, whether the material is transparent or not. The edge colour shows only while
  `dissolve` is above 0, so a whole object carries no rim.
- Value noise lies mostly between about 0.15 and 0.85, so the cut starts a little after `dissolve` 0 and
  ends before 1; the two ends themselves are exact, whole at 0 and gone at 1. The noise is built on an
  integer hash, so the cut is the same on every browser and device.
- It acts in `ColorOrder.Dissolve` (400), after `Fade` and `Flash` and before the passes, so a
  shadow follows what is left.

### Glitch

`Glitch` breaks a sprite or a model up like a broken render: bands of it slip sideways, fringes of cyan and
magenta run along their edges, the brightness flickers, scanlines cross it and blocks drop out. `glitch` is 0
for a whole object and 1 for a gone one. It is written for both forms, a sprite kind and a mesh kind: the same
feature, the same attribute, and the bands lie alike on both.

```ts check
import {
  defineMeshKind,
  defineSprite,
  FeatureMeshes,
  FeatureSprites,
  FlatPlacement,
  Glitch,
  gridBase,
  InstancePosition,
  InstanceScale,
  QuadSize,
  TextureColor,
  Yaw,
} from '@spearwolf/twopoint5d';
import {BoxGeometry, MeshStandardMaterial, Texture} from 'three/webgpu';

// eight bands: a model slips by its height, and eight rows of a grid base slip the same way on its sprite
const Tree = defineMeshKind({features: [InstancePosition, Yaw, InstanceScale, Glitch]});
const TreeSprite = defineSprite({
  base: gridBase({columns: 1, rows: 8}),
  features: [InstancePosition, FlatPlacement, QuadSize, TextureColor, Glitch],
});

// 3 units high in eight rows of vertices, the foot on the instance position
const trees = new FeatureMeshes(Tree, {
  parts: [{geometry: new BoxGeometry(1, 3, 1, 1, 8, 1).translate(0, 1.5, 0), material: new MeshStandardMaterial()}],
  capacity: 10,
  uniforms: {glitchHeight: 3},
});
const sprites = new FeatureSprites(TreeSprite, {
  capacity: 10,
  textures: {colorMap: new Texture()},
  baseArgs: [0.5, 0.5, 0, 0.5],
  uniforms: {glitchHeight: 3},
});
const tree = trees.createInstance();
const stand = sprites.createSprite();
stand?.setSize(1, 3);
let moved = false;

// it breaks up over half a second, steps aside while it is gone and comes back over half a second
export function frame(seconds: number) {
  const glitch = seconds < 1 ? Math.min(seconds / 0.5, 1) : Math.max(1 - (seconds - 1) / 0.5, 0);
  if (seconds >= 0.5 && !moved) {
    tree?.setPosition(4, 0, 0);
    stand?.setPosition(4, 0, 0);
    moved = true;
  }
  if (tree != null) tree.glitch = glitch;
  if (stand != null) stand.glitch = glitch;
  trees.setUniform('time', seconds);
  sprites.setUniform('time', seconds);
  trees.update();
  sprites.update();
}
```

- `glitch` is a **dynamic** attribute, 0 for a new sprite or instance; every `update()` uploads it. A value
  beyond the ends acts as the end, so an easing that overshoots glitches as at its end.
- The uniforms belong to the kind: `glitchBands` (8, whole bands, at least one), `glitchHeight` (1, the height
  the bands cover, in units of the mesh), `glitchShift` (0.25, the largest slip, in units of the mesh),
  `glitchRate` (12, steps per second) and the two fringe colours `glitchColorA` (`[0, 1, 1]`, cyan) and
  `glitchColorB` (`[1, 0, 1]`, magenta). `time` is declared shared, exactly as `wave()` and `AnimatedFrames`
  declare it: one `setUniform('time', t)` on a holder drives all three.
- What `glitch` does, each term scaled by it: every band slips along the right of the camera by its own draw
  of up to `glitchShift · glitch`, drawn anew at every step; the brightness jumps from step to step; four
  scanlines a band darken it; each band takes a tint of its fringe colour, and the bottom of every band runs
  a line of pure fringe colour; blocks a band high and as wide drop out. At 0 the colour is left exactly as it
  is, at 1 every block is gone.
- The bands are cut by the **height above the foot**, `instancePosition.y`, up to `glitchHeight`: on a model by
  the height of each vertex, on a sprite by the height of the vertex its grid base places — eight rows of a
  grid base for eight bands. A model's own vertex rows carry the slip, so a box of one segment shears as one
  piece. The fringe line and the blocks are drawn in the fragment by the same height, so the band edges
  stand hard on both forms whatever the geometry. Put the foot on the instance position, with
  `baseArgs: [0.5, 0.5, 0, 0.5]` on `gridBase` or an `Anchor` at (0.5, 1): the default base centres the
  sprite, and its lower half below the foot then slips as band 0 and repeats the bands above in its colour.
- The slip runs along the right of the camera, flattened onto the ground: it never changes the height of a
  vertex, and with it its band.
- The stages: the mesh stage runs at `MeshOrder.Offset + 50` (150), after `wave()` and before a shadow or a
  reflection projects, so those slip with their object. The colour stage runs at `ColorOrder.Dissolve + 50`
  (450), after `Dissolve` and before the passes, so it breaks up the glowing edge of a dissolve as well; both
  only lower the alpha, so the cut is the same in either order.
- The colour stage reads the height above the foot as an absolute value, so a reflection mirrored at the foot
  glitches as its object does, and nothing below the foot turns solid fringe.
- A shadow follows its object. A `ShadowPass` slips its shadow band by band and runs the colour stage before
  `ShadowMask`, so blocks drop the shadow's coverage and all of it goes at 1; it reads the projected height,
  near the foot, so its blocks are not the object's block for block. In a `GroundShadowMap` the shadow of a
  glitching object slips its bands along world `+x`, the right of the map's camera, not the viewer's; the near
  map draws again in every frame while a `glitch` between 0 and 1 runs with `time` and the middle and far maps
  at most four times a second, whether it is written or held.
- In an `ImpostorField`, list it in `features`; set `glitchHeight` per species, to the height of its model,
  the same on both forms, as `waveHeight` (see "Uniforms in three reaches"). Under a camera high above the
  horizon the quad of an impostor leans towards it, and its bands lie a little closer to the centre than the
  model's.
- The same `time` and instance give the same bands and blocks on every browser and device, and a sprite and
  a model agree.
- There is no true channel offset: a stage of a feature reads no neighbouring pixel, so the fringes are
  coloured bands, not shifted channels.

### Patches of light: `LightPatches`

Light that moves over a still scene: `LightPatches` darkens a sprite or a model by slow patches of cloud
and leaf shadow that drift over the ground with the wind. It is a colour stage that reads the world
position of the fragment, so it runs on a sprite kind and a mesh kind alike, and `lightPatchesAt()` darkens
a plain material, the ground, by the same factor.

```ts check
import {
  defineMeshKind,
  defineSprite,
  FeatureMeshes,
  FeatureSprites,
  FlatPlacement,
  InstancePosition,
  LightPatches,
  lightPatchesAt,
  QuadBase,
  QuadSize,
  TextureColor,
} from '@spearwolf/twopoint5d';
import {color, positionWorld, vec4} from 'three/tsl';
import {BoxGeometry, Mesh, MeshStandardMaterial, MeshStandardNodeMaterial, PlaneGeometry, Texture} from 'three/webgpu';

const Crystal = defineSprite({
  base: QuadBase,
  features: [InstancePosition, FlatPlacement, QuadSize, TextureColor, LightPatches],
});
const Rock = defineMeshKind({features: [InstancePosition, LightPatches]});

const crystals = new FeatureSprites(Crystal, {capacity: 10, textures: {colorMap: new Texture()}});
const rocks = new FeatureMeshes(Rock, {
  parts: [{geometry: new BoxGeometry(1, 1, 1), material: new MeshStandardMaterial()}],
  capacity: 10,
});

// the ground multiplies its colour by the light of the very same patches
const groundMaterial = new MeshStandardNodeMaterial();
groundMaterial.colorNode = vec4(color(0x5a7a3a).mul(lightPatchesAt(positionWorld, crystals.uniforms!)), 1);
export const ground = new Mesh(new PlaneGeometry(200, 200).rotateX(-Math.PI / 2), groundMaterial);

// one clock for all: the ground follows the node of the crystals
export function frame(seconds: number) {
  crystals.setUniform('time', seconds);
  rocks.setUniform('time', seconds);
}
```

- The uniforms belong to the kind: `lightPatchesScale` (30, units, the width of a cell of the noise and
  about the size of one patch), `lightPatchesShade` (0.65, the light inside a patch) and
  `lightPatchesSpeed` (2, units per second along the wind).
- The light is a factor between `lightPatchesShade` and 1, and the stage multiplies `rgb` by it. Two
  octaves of a 2D slice of the value noise of `Dissolve`, scrolled along the normalized `windDirection`
  and cut through a smooth step, make the patches; the height of the position is not read:

  ```text
  wind     = windDirection / max(length(windDirection), 1e-6)
  q        = (position.xz − wind · (lightPatchesSpeed · time)) / max(lightPatchesScale, 1e-6)
  n        = (2 · noise(q.x, q.y, 0) + noise(2 · q.x + 5.2, 2 · q.y + 1.3, 0)) / 3
  t        = clamp((n − 0.45) / 0.15, 0, 1)
  coverage = t · t · (3 − 2 · t)
  light    = 1 − coverage · (1 − lightPatchesShade)
  ```

- `windDirection` and `time` are declared shared, exactly as `wave()` and `AnimatedFrames` declare them: a
  kind with a `wave({axis: 'wind'})` holds one of each, and one `setUniform('windDirection', 0, 1)` turns
  sway and drift alike. A zero `windDirection` holds the patches still, otherwise they drift towards
  `+windDirection`.
- It reads three's `positionWorld`, the placed vertex carried to the fragment, so a sprite and a model
  standing in one patch darken alike. The fragment of an impostor lies on its camera-facing quad, off the
  object; with `ImpostorSurface` in the kind, as in `ImpostorSpriteKind` and an `ImpostorField`, the stage
  reads the patch where the ray of the fragment meets the object instead. An impostor darkens by the patch
  at the surface it shows, as its model does, so the hand-over keeps the patch. What is left lies along
  the edges of the object, where the depth the sheet carries is coarse: a patch edge that crosses one lies
  a few pixels off the model's there. The arrangement of the patches is the same on every browser and
  device, so a still scene can be composed around a particular patch.
- In an `ImpostorField`, list it in `features`, which puts it on the impostor and on the model; in
  `spriteFeatures` it would darken the impostor alone. In a field that a `GroundShadowMap` reads it darkens
  the trees and the ground but stays out of the shadow map, as it changes no shadow.
- It acts in `ColorOrder.Light + 10` (130): after `ImpostorLight` and the tint, before `Mask`, `Fade`,
  `Flash` and `Dissolve`, so a flash stays white and the ember edge of a dissolve stays bright inside a
  patch. A pass's colour stage (`ShadowMask`, `Darken`) runs after it and has the last word. It leaves the
  emission slots alone: `Emissive` gives off the darkened colour, an `EmissiveMap` glow does not dim.
- `lightPatchesAt(position, uniforms)` answers the factor to multiply by, not an amount to mix by:
  `lit · lightPatchesAt(positionWorld, meadow.uniforms!)`. `uniforms` is a record of nodes by name, the
  `uniforms` of sprites or meshes with `LightPatches` — a later `setUniform()` reaches the material — or
  `uniform()` nodes of your own under `lightPatchesScale`, `lightPatchesShade`, `lightPatchesSpeed`,
  `windDirection` and `time` for a scene without any feature. A `SpriteField` answers its record as
  `meadow.uniforms` from construction on, an `ImpostorField` per species as
  `field.species('oak').uniforms`, the nodes of its impostors: `lightPatchesAt(positionWorld,
  field.species('oak').uniforms!)` follows every `field.setUniform()`, even before the first plant.
  `lightPatchesAt()` throws a `TypeError` for a `position` that is no node, for `uniforms` that are no
  object (the `undefined` of a disposed holder too) and for the first name that holds no node.
- The values are not checked: a `lightPatchesShade` above 1 brightens, a negative `lightPatchesSpeed`
  drifts against the wind, a `lightPatchesScale` of 0 or less is floored and draws the finest grain
  instead of `NaN`.
- On the ground, `shadeAt()` of "Shadows on the ground: `GroundShadowMap`" mixes the shadows of the trees
  and `lightPatchesAt()` multiplies the patches over both.

### Showing and hiding sprites

A window of a game's UI closes, an inventory slot empties, a cursor leaves the screen, and a moment
later they are back. `Visible` hides a sprite and shows it again without freeing it and without
touching any other value of it: no size to zero and to remember, no alpha to restore.

```ts check
import {
  AtlasFrame,
  defineSprite,
  FeatureSprites,
  FlatPlacement,
  InstancePosition,
  QuadBase,
  QuadSize,
  TextureColor,
  Visible,
} from '@spearwolf/twopoint5d';

const Window = defineSprite({
  base: QuadBase,
  features: [InstancePosition, FlatPlacement, QuadSize, AtlasFrame, TextureColor, Visible],
});

const windows = new FeatureSprites(Window, {capacity: 16});
const quest = windows.createSprite();
if (quest != null) {
  quest.setSize(120, 80);

  quest.visible = 0; // hidden: the size stays 120 × 80
  windows.spritePool?.touchVO(quest, 'visible');

  quest.visible = 1; // shown again, as it was
  windows.spritePool?.touchVO(quest, 'visible');
}
windows.update();
windows.dispose();
```

- `visible` is a number: 1, what every new sprite starts with, draws the sprite, 0 hides it; 0.5
  and above counts as 1.
- It is a **static** attribute: a change reaches the gpu once it is marked with `touchVO(sprite,
  'visible')`. A kind that shows and hides many sprites every frame takes `attributeUsage: {dynamic:
  ['visible']}` instead, and every `update()` uploads it.
- A hidden sprite is hidden **everywhere**: its shadow and its reflection go with it, and
  `SpritePicker` never picks it — a click lands on what lies behind. A pass of your own that should
  draw hidden sprites anyway leaves the stage out with `without: ['visible']`.
- It draws **no fragment at all**: unlike an alpha of 0, it writes no depth under any alpha test
  and blends nothing. It works for every placement — flat, billboard, segment — and every base,
  nine-slice panels included.
- Its vertices still run through the vertex shader. A sprite that stays hidden for good is freed
  instead.
- The presets `TexturedSpriteKind` and `AnimatedSpriteKind` do not hold it; add it to a kind of
  your own.

### Palette swap and colour cycling

Team colours, enemy variants — the acid bot and the cyan bot from one sheet — and the colour
cycling of Deluxe Paint waterfalls. `PaletteSwap` draws each sprite in a row of a **palette**: a
small image, row 0 the source colours, every row below a replacement set of the same length.
Ordinary RGBA images, no indexed PNG.

```ts check
import {
  AtlasFrame,
  defineSprite,
  FeatureSprites,
  FlatPlacement,
  InstancePosition,
  PaletteSwap,
  QuadBase,
  QuadSize,
  TextureColor,
  TextureFactory,
} from '@spearwolf/twopoint5d';

// nearest, so every texel keeps its exact colour; upright, as every image of the library
const factory = new TextureFactory(0, ['nearest']);
const colorMap = await factory.loadAsync('platformer/bot.png');
const palette = await factory.loadAsync('platformer/bot-palette.png'); // 16 × 4: white, acid, cyan, magenta

const Bot = defineSprite({
  base: QuadBase,
  features: [InstancePosition, FlatPlacement, QuadSize, AtlasFrame, TextureColor, PaletteSwap],
});
const bots = new FeatureSprites(Bot, {capacity: 32, textures: {colorMap, palette}});

const acid = bots.createSprite()!;
acid.paletteRow = 1;
const cyan = bots.createSprite()!;
cyan.paletteRow = 2;

// colour cycling — the chrome font runs its entries 1 … 15 through the letters
export function cycle(time: number) {
  bots.setUniform('paletteCycle', 1, 15);
  bots.setUniform('paletteShift', time * 12);
}
```

- **The match.** A color stage in the band `ColorOrder.Palette` (50), before `Tint` — a tint, a fade
  and a flash act on the swapped colours — compares the colour of the color source with the first 16
  entries of row 0 (`paletteSwap({colors: n})` for 1 to 64) and draws it with that entry of the
  sprite's `paletteRow`, its alpha kept. The first entry it matches wins; a colour no entry holds
  stays as it is. `paletteRow` is rounded to the nearest row, a half up; a `paletteRow` past the
  last row draws the last.
- **Exact colours.** The comparison allows `1/512` per channel, the rounding of 8-bit texels and no
  more. So the `colorMap` is read with `NearestFilter` and no mipmaps — a linear filter blends
  neighbouring texels into colours of no palette —, has no premultiplied edges, and lies in the same
  colour space as the `palette` (both `srgb`, or both none). `PaletteSwap` names the `colorMap` in
  `nearestTextures`, so the sprites say once on the console when it is filtered otherwise.
- **Colour cycling.** `paletteCycle` `(first, count)` names the entries that cycle — `count` 0, the
  default, to the end of the palette — and `paletteShift` how far, in whole steps: a colour of entry
  `i` in the range is drawn with entry `first + ((i − first + floor(paletteShift)) mod count)` of
  its row. Both are uniforms, one value per mesh; sprites that cycle differently live in meshes of
  their own.
- **The cost.** Every fragment reads `colors + 1` texels of the palette: 17 for the default.
- The palette is read with `flipY = false`, row 0 at the top; it stays the caller's, as every
  texture.

## A character in a level

A platformer's hero or the figure of a top-down game is one sprite of a kind of one's own, out of
an Aseprite sheet: `AnimatedFrames` plays its tags, `Anchor` stands it on its feet, `Flip` turns it
to face where it walks, `Visible` takes it out of sight and back. The frame event of the stage
hands in `now` and `deltaTime` in seconds: the delta leaves out the pauses of the display and is
cut at `display.maxDeltaTime`, so a tab that comes back from the background moves nobody across
the level.

```ts check
import {on} from '@spearwolf/eventize';
import {
  Anchor,
  AnimatedFrames,
  defineSprite,
  FeatureSprites,
  FlatPlacement,
  Flip,
  InstancePosition,
  OnStageUpdateFrame,
  QuadBase,
  QuadSize,
  type Stage2D,
  TextureColor,
  TextureStore,
  Visible,
} from '@spearwolf/twopoint5d';
import type {WebGPURenderer} from 'three/webgpu';

declare const renderer: WebGPURenderer; // display.renderer, in display.onInit()
declare const stage: Stage2D; // under an OrthographicProjection, y up
declare const keys: Set<string>; // the codes of the keys held down

// hero.json and hero.png out of Aseprite: the tags idle and walk, a slice "pivot" at the feet
const store = new TextureStore(renderer);
store.parse({defaultTextureClasses: ['nearest', 'srgb'], items: {hero: {atlasUrl: 'hero.json'}}});
const [colorMap, animations] = await store.getAsync('hero', ['texture', 'frameBasedAnimations']);
const animsMap = animations.bakeDataTexture(); // yours to dispose, the store's textures are its own

const Hero = defineSprite({
  base: QuadBase,
  features: [InstancePosition, FlatPlacement, QuadSize, Anchor, AnimatedFrames, TextureColor, Flip, Visible],
});
const heroes = new FeatureSprites(Hero, {capacity: 1, textures: {colorMap, animsMap}, transparent: true});
stage.scene.add(heroes);

const hero = heroes.createSprite()!;
hero.setSize(64, 64); // the untrimmed canvas of the sheet
hero.setAnchorFromPivot(animations.animation('idle').frames[0]!); // its feet on its position

let x = 0;
let playing = '';

on(stage, OnStageUpdateFrame, ({now, deltaTime}) => {
  const move = (keys.has('ArrowRight') ? 1 : 0) - (keys.has('ArrowLeft') ? 1 : 0);
  x += move * 80 * deltaTime; // 80 pixels a second at any frame rate
  hero.setPosition(Math.round(x), 0); // whole pixels; the floor at y = 0

  const flipX = move < 0 ? 1 : move > 0 ? 0 : hero.flipX; // the sheet faces right
  if (flipX !== hero.flipX) {
    hero.flipX = flipX;
    heroes.spritePool?.touchVO(hero, 'flip');
  }

  const anim = move !== 0 ? 'walk' : 'idle';
  if (anim !== playing) {
    playing = anim;
    hero.animId = animations.animId(anim);
    hero.animOffset = -now; // from its first frame, now
    heroes.spritePool?.touchVO(hero, 'anim');
  }

  heroes.setUniform('time', now); // the clock the shader picks the frame by
  heroes.update();
});

// out of sight between two levels, its frame and its facing kept
export function hide(hidden: boolean) {
  hero.visible = hidden ? 0 : 1;
  heroes.spritePool?.touchVO(hero, 'visible');
}
```

- **One kind, eight features.** The presets `TexturedSpriteKind` and `AnimatedSpriteKind` hold
  neither `Anchor`, `Flip` nor `Visible`: a figure is a kind of one's own (see "Defining a kind").
- **Static attributes are marked.** `flip`, `anim`, `anchor` and `visible` reach the GPU once
  `touchVO()` names them — only on a change, not in every frame. The position is dynamic and
  uploads with every `update()`.
- **A one-shot** — a jump, a kick, a death — is a tag with Aseprite's Repeat of 1: it plays once
  from `animOffset = -now` and holds its last frame; `animations.animation('kick').cycleDuration`
  seconds later the game hands it the next animation (see "Animated frames").
- **The level** under it is a tile map (`docs/map2d.md`) of any size: a data provider of one's own
  (an `IMap2DTileDataProvider`) reads the level's tile ids and answers `0`, a hole, beyond its
  edges. A hit box is read from a slice of the frame on screen (see "Aseprite sheets").
- The lookbook demo `platformer` plays this with a fighter, bots and a backdrop.

## Uploads: static and dynamic attributes

A mesh draws none of its sprites before its first `update()`. Each `update()` of the mesh uploads
what the sprite pool marked and sets how many sprites it draws. Position, rotation, shear, `fade`,
`flash` and `segmentEnd` are **dynamic**: every `update()` uploads them. Everything else is
**static**: written before the first `update()` after `createSprite()` it reaches the gpu with that
sprite; a later change reaches the gpu only once it is marked —
`spritePool.touchVO(sprite, 'quadSize')` for one sprite, `geometry.touch('quadSize')` for every
sprite in use.

A value that changes every frame belongs in a geometry built with `attributeUsage`:

    new FeatureSprites(kind, {capacity: 1000, attributeUsage: {dynamic: ['size', 'texCoords']}})

It takes attribute names and the usage words of the features — `size` for `quadSize`, `position`
for `instancePosition`, `texCoords` for the three frame attributes — and throws for a word the
kind does not know. A geometry built with `attributeUsage` shares its prototype with no other.
`baseArgs` hands `make()` of the base other arguments: `[halfWidth, halfHeight, xOffset,
yOffset]` for `QuadBase`. The trim margins still move the corners by the measure of the unit quad.
The geometry takes only a kind out of `defineSprite()`, its parameters as a number or an object,
`baseArgs` as a list and `attributeUsage` as an object of name lists; anything else throws a
`TypeError` before anything is built.

## The material: textures, uniforms and rebuilds

`FeatureSpritesMaterial` folds the pipeline of a kind into `positionNode` and `colorNode`. It takes
the kind and, besides every three.js material parameter, its own options: `name`, `textures` and
`uniforms` to start with, and `resources` — the uniforms and textures of a `SpriteResources` shared
with other materials, which then stay the caller's. It takes only a kind out of `defineSprite()`,
its options as an object, `resources` as a `SpriteResources` and `textures` and `uniforms` as
objects by name, each start value of the type of its uniform — a finite number for a `float`, 2 to 4
finite numbers for a `vec2` to `vec4` —, and each texture in `textures` a three.js Texture,
`undefined` or `null`; anything else throws a `TypeError`. A start value of `undefined` or `null`
keeps the one the feature declares, and a texture of `undefined` or `null` leaves it unset.

```ts check
import {
  AtlasFrame,
  defineSprite,
  FeatureSpritesMaterial,
  FlatPlacement,
  InstancePosition,
  QuadBase,
  QuadSize,
  TextureColor,
  Tint,
} from '@spearwolf/twopoint5d';
import {Texture} from 'three/webgpu';

const kind = defineSprite({
  base: QuadBase,
  features: [InstancePosition, FlatPlacement, QuadSize, AtlasFrame, TextureColor, Tint],
});

const material = new FeatureSpritesMaterial(kind, {textures: {colorMap: new Texture()}, transparent: true});

// the next texture of the same kind costs no rebuild
material.setTexture('colorMap', new Texture());

material.dispose();
```

Without a frame feature the frame is the whole texture, untrimmed and unturned; without a color
source the sprite is flat grey, and the color stages — `Tint` among them — work on that grey. A
feature whose textures are not all set drops out of the graph until they are: a kind with
`TextureColor` draws its sprites flat grey, tinted, while no `colorMap` is set. A texture declared
with `needsImage` counts as set only once its image has measures.

`setTexture(name, texture)` and `getTexture(name)` take the names the features declare; a texture
stays the caller's, and `dispose()` does not release it. A value that is no three.js texture throws
a `TypeError` that names the texture before anything changes; `undefined` — from JavaScript `null`
as well — takes the texture out. `TextureLoader` writes a loaded image into
the same texture without an event, so `touchTexture(name)` re-reads it once it has loaded.
`setTexture()` with the texture that is set already does nothing, and a change of its filters,
`colorSpace`, `type` or `format` can make it a texture of another kind — from `NearestFilter` to
`LinearFilter`, say: call `touchTexture(name)` after such a change, and the graphs that read it
are rebuilt as for another texture.

A texture of the same kind as the one set takes its place without a rebuild: the texture nodes
of the graphs get it as their value. Of the same kind means alike in `colorSpace`, `type` and
`format`, in the way three binds it, in whether both filters are `NearestFilter` and whether a
filter blends texels, in `compareFunction` and in the samples of its render target
(`textureShapeKey()`). A texture of another kind, and a change from no texture to one or back,
builds the graphs that read it anew and sets `needsUpdate` — once per graph, even when the frame
feature waits for the texture and both graphs read the frame. three then generates the shader
source again and takes program and pipeline out of its caches for a source it has built before.
Do not alternate such textures every frame.

`uniforms` holds the uniform nodes of the features by name, and `setUniform(name, x, y?, z?, w?)`
writes one: a number for a `float`, two to four for a `vec2` to `vec4`. A uniform is read at run
time, so a write builds nothing and allocates nothing — call it every frame. A value that is no
finite number throws a `TypeError`, and the uniform keeps the value it holds.

Without an `alphaTest` or `alphaTestNode` the material drops every texel with an alpha of `0.001`
or less; either of the two takes the place of that default.

The graphs depend on the kind and on the kinds of the textures, not on the material. Two meshes
of one kind with textures of the same kind produce the same shader source, and the second comes
out of the renderer's caches.

## Flat sprites and billboards

A kind lists one placement: `FlatPlacement` puts the sprite into the plane of the mesh,
`BillboardPlacement` turns it about its instance position to face the camera. The placement of the
kind is the one a material starts with, and a swap on a live material is a plain write:

```ts check
import {
  BillboardPlacement,
  defineSprite,
  FeatureSpritesMaterial,
  FlatPlacement,
  InstancePosition,
  QuadBase,
  QuadSize,
} from '@spearwolf/twopoint5d';

const kind = defineSprite({base: QuadBase, features: [InstancePosition, FlatPlacement, QuadSize]});
const material = new FeatureSpritesMaterial(kind);

material.placement = BillboardPlacement;
material.placement = FlatPlacement;

material.dispose();
```

Another placement takes the place of the current one only when it contributes a placement stage and
nothing else — no attributes, methods, uniforms or textures, because the sprites and the material
were built without them — and the kind holds every feature it `requires`. It may bring a `checkKind`
of its own, which is shown the kind with it in place of the kind's placement. Anything else throws a
`TypeError` naming both features, a refusal of its `checkKind` an `Error` naming it. The placement
of the kind always comes back, whatever it brings. A write of the placement the material holds
builds nothing.

A change rebuilds the position graph and sets `needsUpdate`; three serves a shader source it has
built before from its caches, so the second swap back and forth is cheap. Do not swap every frame.

### Planes and turns

A flat sprite lies in a plane of its mesh, and may be turned one by one — about the up axis of the
mesh, or any way at all. `flatPlacement(options)` builds the placement for both:

```
placed = instancePosition + turn · plane · local
```

- **`plane`** — `'xy'`, the default, stands the quad up facing +Z. `'xz'` lays it on the ground
  facing +Y, the plane of `Map2D`, `TileSprites` and the `groundPlane` of `ShadowPass`.
- **`orientation: 'yaw'`** turns every sprite about +Y of the mesh by its `yaw` attribute, after
  the plane and before the instance position. The kind holds the `Yaw` feature, which brings the
  attribute; `defineSprite()` refuses the placement without it.
- **`orientation: 'quaternion'`** turns every sprite by the unit quaternion of its `orientation`
  attribute, at the same place in the chain: any tilt off the vertical — a banner on a ramp, a decal
  on a slope, a sign that leans. The kind holds the `Orientation` feature.

`flatPlacement()` returns one frozen feature per set of options — equal options give the same
feature, which the placement swap needs. `FlatPlacement` is `flatPlacement()`, `GroundPlacement` is
`flatPlacement({plane: 'xz'})`. The six forms are named `flatPlacement`, `groundPlacement`,
`flatPlacement+yaw`, `groundPlacement+yaw`, `flatPlacement+quaternion` and
`groundPlacement+quaternion`; a plane or an orientation it does not know, and options that are no
object, throw a `TypeError`.

```ts check
import {
  AtlasFrame,
  defineSprite,
  FeatureSprites,
  flatPlacement,
  GroundPlacement,
  InstancePosition,
  Orientation,
  QuadBase,
  QuadSize,
  Rotation,
  TextureColor,
  Yaw,
} from '@spearwolf/twopoint5d';
import {Euler, Quaternion} from 'three/webgpu';

// decals on the ground: world coordinates, the rotation turns them about +Y
const DecalKind = defineSprite({
  base: QuadBase,
  features: [InstancePosition, GroundPlacement, QuadSize, Rotation, AtlasFrame, TextureColor],
});

// signs that face every way, in one mesh and one draw call
const SignKind = defineSprite({
  base: QuadBase,
  features: [InstancePosition, flatPlacement({orientation: 'yaw'}), Yaw, QuadSize, AtlasFrame, TextureColor],
});

// banners that lean back off the vertical: a quaternion per sprite
const BannerKind = defineSprite({
  base: QuadBase,
  features: [InstancePosition, flatPlacement({orientation: 'quaternion'}), Orientation, QuadSize, AtlasFrame, TextureColor],
});

const decals = new FeatureSprites(DecalKind, {capacity: 100});
const decal = decals.createSprite();
if (decal != null) {
  decal.setPosition(4, 0.01, -2);
  decal.setSize(2, 1);
  decal.rotation = Math.PI / 4;
}

const signs = new FeatureSprites(SignKind, {capacity: 1000});
for (const angle of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
  const sign = signs.createSprite();
  if (sign == null) break;
  sign.setPosition(Math.sin(angle) * 10, 5, Math.cos(angle) * 10);
  sign.setSize(4, 2);
  // the angle a mesh would take as rotation.y: this sign faces away from the origin
  sign.yaw = angle;
}

// the yaw first, then the lean in the frame of the banner: Euler order 'YXZ'
const lean = new Euler(0, 0, 0, 'YXZ');
const turn = new Quaternion();
const banners = new FeatureSprites(BannerKind, {capacity: 100});
for (let i = 0; i < 8; i++) {
  const banner = banners.createSprite();
  if (banner == null) break;
  banner.setPosition(i * 3, 0, 0);
  banner.setSize(2, 3);
  banner.setQuaternion(turn.setFromEuler(lean.set(-0.3, i * 0.2, 0)));
}

decals.update();
signs.update();
banners.update();
decals.dispose();
signs.dispose();
banners.dispose();
```

The axes of the two planes:

| local axis of the quad | `'xy'` | `'xz'` |
| --- | --- | --- |
| x, the right of the image | +X | +X |
| y, the top of the image | +Y | −Z |
| z, the front of the quad | +Z | +Y |

`'xz'` is the turn a mesh takes with `rotation.x = -π/2`: a sprite of `GroundPlacement` in a mesh
at rest draws where a sprite of `FlatPlacement` at `(x, -z, y)` draws in a mesh turned that way,
and the mesh keeps its own transform free — it may carry the sprites on a moving platform. The top
of the image points to −Z, "north" on a map, as the top of a tile of `TileSprites` does. The front
faces +Y, so the default `FrontSide` draws the sprite seen from above.

The senses of the turns:

- **`Rotation`** turns the quad about its own z, counter-clockwise as seen from its front, as
  `Object3D.rotation.z` turns. On the ground that is counter-clockwise as seen from above.
- **`yaw`** turns about +Y of the mesh as `Object3D.rotation.y` turns, counter-clockwise as seen
  from above: a sprite with `yaw = angle` at a position in the mesh draws where a sprite of
  `FlatPlacement` draws in a mesh turned by `rotation.y = angle`, at that position turned back by
  the angle. A sprite with a yaw of 0 faces +Z, one with a yaw of π/2 faces +X.
- On the ground both turn about +Y in the same sense; a kind there needs one of them, and
  `Rotation` is the one every kind knows.
- **The quaternion** turns as `Object3D.quaternion` turns: a sprite with a quaternion `q` at a
  position in the mesh draws where a sprite of the same plane without a turn draws in a mesh
  turned by `q`, at that position turned back by the inverse of `q`. `setYaw(angle)` writes the
  quaternion of a turn about +Y, the same facing as a `yaw` of that angle.

`yaw` is a static attribute, as `quadSize` and `color` are: signs, fences and trees turn once. A
sprite that turns every frame belongs in a geometry built with `attributeUsage: {dynamic: ['yaw']}`.
It costs 4 bytes per sprite and a sine and a cosine per vertex; a kind without it builds the graph
it builds without it, and a plane costs nothing beyond a swizzle.

`orientation` is static as well, `attributeUsage: {dynamic: ['orientation']}` for a sprite that
turns every frame. It costs 16 bytes per sprite and two cross products per vertex, `v + 2 · q.xyz ×
(q.xyz × v + q.w · v)`. The placement does not normalize: a quaternion out of `Quaternion` is of
unit length, one of another length scales the sprite by the square of it. Take `Yaw` where a turn
about +Y is all a sprite needs — a quarter of the bytes and a number to write instead of four —
and `Orientation` where a sprite leaves the vertical.

A sprite whose yaw or quaternion turns its back to the camera is culled under `FrontSide` — for
signs on a facade that is what you want. A cut-out seen from both sides draws with
`side: DoubleSide` and shows its back mirrored; the color stage of a feature of your own can tell
the back by `frontFacing` of `three/tsl`.

`BillboardPlacement` stands in for every form of `flatPlacement()` and back; a sprite kind with
`Yaw` or `Orientation` keeps the attribute under a billboard and ignores it.
`flatPlacement({orientation: 'yaw'})` stands in only for a placement of a kind that holds `Yaw`,
`flatPlacement({orientation: 'quaternion'})` only for one of a kind that holds `Orientation`; a kind
that holds both swaps between the two.

### Axis billboards

`BillboardPlacement` is spherical: it turns the quad toward the camera position. Under a 2.5D
camera that looks down at the scene, a spherical billboard leans back with the camera, and a
character that stands on the ground seems to float or sink at its feet. An **axis billboard** — a
cylindrical billboard — turns about an up axis of the mesh to face the camera and stays upright:
the look of sprites in a 3D world, of Doom, of Paper Mario.

```ts check
import {
  AnimatedFrames,
  AxisBillboardPlacement,
  axisBillboardPlacement,
  defineSprite,
  FeatureSprites,
  InstancePosition,
  QuadBase,
  QuadSize,
  TextureColor,
} from '@spearwolf/twopoint5d';

// upright along +Y of the mesh: the ground is the XZ plane
const Character = defineSprite({
  base: QuadBase,
  features: [InstancePosition, AxisBillboardPlacement, QuadSize, AnimatedFrames, TextureColor],
});

// upright along +Z: for a mesh laid out in the XY plane
const Marker = defineSprite({
  base: QuadBase,
  features: [InstancePosition, axisBillboardPlacement({axis: 'z'}), QuadSize, TextureColor],
});

// the quads stand on their feet: the pivot at the bottom edge
const characters = new FeatureSprites(Character, {capacity: 64, baseArgs: [0.5, 0.5, 0, 0.5]});
const markers = new FeatureSprites(Marker, {capacity: 16});
characters.dispose();
markers.dispose();
```

- The x of the local vertex — trimmed, scaled, sheared and turned already — goes onto the level
  direction across the axis and the direction towards the camera position, `normalize(cross(axis,
  camera − instancePosition))`; its y goes onto the axis. As for `BillboardPlacement`, the camera
  position is brought into the local space of the mesh, so a mesh may be moved, turned and scaled
  evenly; the sprites at the edge of the view turn towards the camera position, under a
  perspective and an orthographic camera alike.
- **Straight along the axis** the facing is undefined. Within a sine of 0.1 of the axis — about 6° —
  the right of the quad turns over to the right of the camera, as `LightFacingPlacement` turns over
  within a sine of 0.1 of the normal. A sprite seen exactly along its axis is a line either way.
- `axisBillboardPlacement()` returns one frozen feature per axis; `AxisBillboardPlacement` is
  `axisBillboardPlacement()`. The two forms are named `axisBillboardPlacement` and
  `axisBillboardPlacement+z`; an axis other than `'y'` and `'z'`, and options that are no object,
  throw a `TypeError`.
- It brings nothing but its placement stage, so it stands in for `FlatPlacement`, every
  `flatPlacement()` and `BillboardPlacement` on a live material, and they for it. A kind with `Yaw`
  or `Orientation` keeps the attribute under it and ignores it.
- Cost: no data, and per vertex about what `BillboardPlacement` costs — two normalizations, a
  length and a select.

### Segments: ropes, chains, lasers

A rope, a chain, a laser, a lightning bolt, a tracer, the edge of a graph: a quad stretched from one
point to another. `SegmentEnd` gives each sprite a second point, and `segmentPlacement()` lays the
quad from its `instancePosition` to its `segmentEnd` — no position, size or rotation worked out per
segment on the CPU, and one draw call for every rope of a scene. The physics stays in the game: the
sprites draw whatever a simulation writes.

```ts check
import {
  AtlasFrame,
  defineSprite,
  FeatureSprites,
  InstancePosition,
  QuadBase,
  QuadSize,
  SegmentEnd,
  SegmentPlacement,
  segmentPlacement,
  TextureColor,
  Tint,
} from '@spearwolf/twopoint5d';

// a rope in the XY plane: the 2D case
const Rope = defineSprite({
  base: QuadBase,
  features: [InstancePosition, SegmentEnd, SegmentPlacement, QuadSize, AtlasFrame, TextureColor],
});

// a laser in a 3D scene: turned about itself to face the camera
const Laser = defineSprite({
  base: QuadBase,
  features: [InstancePosition, SegmentEnd, segmentPlacement({facing: 'camera'}), QuadSize, AtlasFrame, TextureColor, Tint],
});

const points = Array.from({length: 9}, (_, i) => ({x: i * 16, y: -Math.sin((i / 8) * Math.PI) * 24}));
const ropes = new FeatureSprites(Rope, {capacity: 64});
const links = points.slice(1).map(() => {
  const link = ropes.createSprite()!;
  link.setSize(4, 4); // 4 thick, caps of 2 beyond each end, so that the links overlap at the joints
  return link;
});

const lasers = new FeatureSprites(Laser, {capacity: 16});
const beam = lasers.createSprite()!;
beam.setPosition(0, 1, 0);
beam.setSegmentEnd(0, 1, -40);
beam.setSize(0.5, 0.5); // round caps of a quarter unit, half a unit thick

export function frame() {
  // the simulation moved the points; each link runs from one to the next
  links.forEach((link, i) => {
    link.setPosition(points[i]!.x, points[i]!.y);
    link.setSegmentEnd(points[i + 1]!.x, points[i + 1]!.y);
  });
  ropes.update(); // both ends are dynamic attributes: every update() uploads them
  lasers.update();
}
```

- **`QuadSize` keeps its meaning.** `height` is the thickness. `width` is the extra length of the
  caps, half of it beyond each end: `setSize(thickness, thickness)` gives a round frame room to
  close the rope. Without `QuadSize` the local quad is the unit quad — one unit thick, caps of half
  a unit.
- **Where a vertex lies** along the segment is its base `uv.x`, 0 at the start and 1 at the end; its
  local x — after `QuadSize` — moves it on for the caps, its local y across for the thickness. With
  `baseArgs` of `[0.5, 0.5, 0.5, 0]` the local x runs from 0 to `width`, and the whole cap sits
  beyond the end. On `gridBase({columns: n, rows: 1})` every column line lies at its own point of
  the segment: a strip that a mesh stage of one's own can bend into a lightning bolt.
- **The facings.** `segmentPlacement()` — `SegmentPlacement` — lays the segment into the XY plane of
  the mesh, its thickness to the left of its direction: a segment from left to right shows its frame
  upright and faces +Z, as a flat sprite does. `segmentPlacement({plane: 'xz'})` lays it onto the
  ground: a segment along +X shows the top of its frame towards −Z and faces +Y, as
  `GroundPlacement` lays a sprite. `segmentPlacement({facing: 'camera'})` turns the quad about the
  segment until its face looks at the camera position, brought into the local space of the mesh as
  for the billboards — the 3D case, under a perspective and an orthographic camera alike.
- **`Anchor`** says where on the image the segment runs: `anchorY` across it — 0.5, the default, the
  middle of the thickness, 1 the foot of the image, so a plank lies on its rope — and `anchorX` how
  the caps split — 0 puts the whole of `width` beyond the end, 1 before the start. It mirrors with
  the image under `Flip`, as everywhere.
- **Degenerate segments draw something.** A segment shorter than `1e-6` — a new one, which starts
  and ends at the origin — draws its caps quad, `width × height`, along +X in the plane or along the
  right of the camera. A segment along the normal of its plane takes the plane's up as its across.
  A segment that points at the camera turns its across over to the camera's up within a sine of 0.1,
  as an axis billboard turns its right, and draws the line it is from there. Nothing is NaN.
- **No `Rotation`, no `Shear`.** A segment lies along its ends whatever its local quad does, so
  `defineSprite()` refuses either next to a segment placement — `a segment lies along its ends, so
  it cannot follow the local stage of "rotation" — move the ends instead, and take Rotation out of
  the kind`. The refusal goes by the name of the feature: a feature named `rotation` or `shear` — a
  copy of `Rotation`, one of one's own — counts as `Rotation` or `Shear`. `Yaw` and `Orientation`
  are data and are ignored, as under a billboard.
- **No `NineSlice`.** `NineSlice` sets its border in the local quad, and a segment holds only its
  caps there — the border would land inside the segment —, so `defineSprite()` refuses it next to a
  segment placement, and a segment placement cannot stand in on a live nine-slice material. For a
  bar with fixed ends, lay a nine-slice panel with `FlatPlacement`, turn it with `Rotation` and
  stretch it with `setSize(length, thickness)`, or draw the ends as sprites of their own at both
  ends of a segment, with `TextureColor` or `RepeatingTextureColor`.
- **Swaps.** The three forms — named `segmentPlacement`, `segmentPlacement+xz` and
  `segmentPlacement+camera` — bring nothing but their placement stage and their check, so they stand
  in for each other on a live material. A flat placement or a billboard may stand in for one too,
  and draws the quad of `QuadSize` at the start of each segment — rarely what a rope wants.
  `segmentPlacement()` refuses a facing or a plane it does not know, a `plane` next to
  `facing: 'camera'` and options that are no object with a `TypeError`.
- **The texture along the segment.** `TextureColor` stretches the frame from end to end.
  `RepeatingTextureColor` repeats it, its texels kept square: `(length / thickness) / aspect` times,
  with `length` the segment and its caps, `thickness` the `height` and `aspect` the width over the
  height of the frame as drawn. A 64 × 16 frame on a segment 8 long and 1 thick repeats twice. It
  takes the place of `TextureColor` (a kind holds one color source) and needs `QuadSize`:

  ```ts check
  import {
    AtlasFrame,
    defineSprite,
    FeatureSprites,
    InstancePosition,
    QuadBase,
    QuadSize,
    RepeatingTextureColor,
    SegmentEnd,
    SegmentPlacement,
    type TextureAtlas,
  } from '@spearwolf/twopoint5d';
  import type {Texture} from 'three/webgpu';

  declare const bridge: TextureAtlas;
  declare const bridgeTexture: Texture;

  const Chain = defineSprite({
    base: QuadBase,
    features: [InstancePosition, SegmentEnd, SegmentPlacement, QuadSize, AtlasFrame, RepeatingTextureColor],
  });

  const chains = new FeatureSprites(Chain, {capacity: 32, textures: {colorMap: bridgeTexture}});
  const chain = chains.createSprite()!;
  chain.setFrame(bridge.frame('chain')!); // 64 × 16 pixels: one repetition every 4 thicknesses
  chain.setPosition(0, 100);
  chain.setSegmentEnd(96, 40);
  chain.setSize(0, 8);
  chains.update();
  ```

  It works per fragment — the repeat wraps exactly, and a uv stage of the kind runs per fragment
  under it. Along the segment the frame repeats, across it is held at its edges, and the lookup
  keeps half a texel inside the frame, so a linear sample never reaches the neighbouring frame of an
  atlas. A mipmapped `colorMap` is sampled with explicit gradients — any `colorMap` whose filters
  are not both `NearestFilter` — so the repeat shows no seam of the smallest mip level at its wraps;
  the smaller mip levels of an atlas still mix neighbouring frames (see "Atlas frames on meshes of
  one's own"). Under `Flip` with `flipX` the segment shows the mirror image of the unflipped one:
  the frame mirrored, its repeat counted from the end, so a repeat that is no whole number ends
  where the unflipped one begins; `flipY` turns the frame upside down across the segment. The art
  repeats on a column boundary: a frame whose last column leads into its first, as the segment
  frames of the lookbook's rope bridge do. A trimmed frame is stretched over the quad — pack segment
  frames untrimmed. The math is the one of `sampleAtlasFrame()`, with `wrap: ['repeat', 'clamp']`,
  `trim: 'stretch'` and `inset: 0.5`.
- **Joins.** Two segments meet in a gap or an overlap on the outside of a bend. Caps of the
  thickness and a round frame hide it for ropes; a mitred ribbon is a mesh of its own.
- **Passes.** `ShadowPass` turns every sprite to the light about its instance position, and
  `BillboardReflectionPass` places it as a billboard there — of a segment, both would draw the quad
  of its caps at its start, so both refuse a kind of segments, and the sprites refuse a segment
  placement swapped in under them through `placement` or handed in as the option `placement` —
  each naming the pass to take.
  `SegmentShadowPass` projects each segment onto the ground as it lies: `ShadowPass` without the
  turn to the light, named `shadow` as well. `ReflectionPass` mirrors the placed vertex, which is
  the mirror image of a segment in a plane. A segment that faces the camera mirrors into a ribbon
  that faces the mirror image of the camera, as a mirrored billboard does: the camera sees it at
  twice its height angle above the mirror, thinner the higher the camera, edge on at 45° — no pass
  ships for that; draw the reflected ropes of a mirror in a plane.
- **Cost.** 12 bytes per sprite for the end, uploaded with every `update()`; per vertex two lengths
  and two divisions in the plane, a cross product and a dot product more facing the camera.

## FeatureSprites

`FeatureSprites` is the mesh of a kind: a `VertexObjects` that builds the `FeatureSpritesGeometry`
and the `FeatureSpritesMaterial` it is not handed, and hands out the sprites.

```ts check
import {
  AtlasFrame,
  defineSprite,
  FeatureSprites,
  FlatPlacement,
  InstancePosition,
  QuadBase,
  QuadSize,
  Rotation,
  TextureColor,
  Tint,
} from '@spearwolf/twopoint5d';
import {Scene, Texture} from 'three/webgpu';

const FancySprite = defineSprite({
  base: QuadBase,
  features: [InstancePosition, FlatPlacement, QuadSize, Rotation, AtlasFrame, TextureColor, Tint],
});

const colorMap = new Texture();
const sprites = new FeatureSprites(FancySprite, {capacity: 1000, textures: {colorMap}, transparent: true});

const scene = new Scene();
scene.add(sprites);

const sprite = sprites.createSprite();
if (sprite != null) {
  sprite.setPosition(10, 20, 0);
  sprite.setSize(32, 32);
  sprite.rotation = Math.PI / 4;
  sprite.setTexCoords(0, 0, 0.5, 0.5);
}

// once per frame, before rendering
sprites.update();

// later
if (sprite != null) sprites.freeSprite(sprite);
sprites.dispose();
colorMap.dispose();
```

The options are the ones of the geometry (`capacity`, `attributeUsage`, `baseArgs`) and of the
material (`textures`, `uniforms`, `placement` and every three.js material parameter) side by side,
and `passes` (see "Passes: shadows and reflections").
`createSprite()` answers `undefined` once the pool is full, and the first time it does it says so on
the console — once per mesh, naming the `name` of the mesh, its capacity and the fix: twice the
capacity for `new FeatureSprites(kind, {capacity})`, or for the `FeatureSpritesGeometry` in the
`geometry` slot — handed in or put there later.
`spritePool.createVO()` is the pool's own API and stays silent. `placement`, `uniforms`,
`setUniform()`, `getTexture()`, `setTexture()` and `touchTexture()` pass through to the material.

**Growing capacity.** Where the count is not known up front — bullets, sparks, vector balls —
`grow: true` lets a full pool grow instead of refusing:

```ts check
import {FeatureSprites, TexturedSpriteKind} from '@spearwolf/twopoint5d';
import {Texture} from 'three/webgpu';

const colorMap = new Texture();
const bullets = new FeatureSprites(TexturedSpriteKind, {capacity: 64, grow: true, textures: {colorMap}});

// the 65th createSprite() doubles the pool to 128
for (let i = 0; i < 100; i++) bullets.createSprite()?.setPosition(i, 0, 0);
bullets.update();
```

- **What a growth does.** The `createSprite()` that finds every slot in use builds a geometry of
  twice the capacity — at least 1 — on the same descriptor (`attributeUsage` stays) with the same
  base (`baseArgs` stay), moves every sprite over and answers a sprite of the new pool. Every handle
  stays the same object, in the same slot, with its values: a sorted mesh stays sorted. The mesh and
  every pass mesh draw the new geometry; materials, textures, uniforms and bindings never held the
  geometry and stay as they are. The old geometry is disposed — it was the mesh's own.
- **A bound.** A growth stops at `maxCapacity`, 2^24 by default — the most sprites a
  `SpritePicker` tells apart in one mesh: the pool grows to at most that many, and a full pool of
  that capacity answers `undefined` and warns once, naming the option, as a pool without `grow`
  does. `maxCapacity: Infinity` lifts the bound.
- **The price** is a frame hitch: every used slot of every attribute copied, new gpu buffers, and
  all of it uploaded on the next frame, the static attributes included. The doubling keeps the
  copies of n sprites at about 2n in all. The first growth says so on the console, once per mesh,
  through `console.info`, with the capacity to start with; under `grow` the warning of a full pool
  comes only at `maxCapacity`. Where the count is known, a capacity that fits is still the cheaper
  way.
- **Read `geometry` and `spritePool` afresh.** Both are new objects after a growth, and the ones
  kept from before are disposed. Only `createSprite()` grows — `spritePool.createVO()` is the pool's
  own API and does not.
- **Refused**: `grow: true` next to a `geometry` handed in, which the mesh does not own and cannot
  replace (a `TypeError` that names the fix); a `grow` that is no boolean; a `maxCapacity` without
  `grow: true` (a `TypeError`), one that is no whole number of 1 or more or `Infinity`, and a
  `capacity` above it (a `RangeError`). A geometry with pools attached through
  `attachInstancedPool()` cannot grow, and the `createSprite()` that would grow it throws, naming
  both ways out. Nor does a geometry the caller put into the `geometry` slot: a growth replaces only
  the geometry the mesh built, and the `createSprite()` that would grow another throws, naming the
  ways out — the built one back into the slot, or a capacity that fits. The pool behind it is
  `VertexObjectPool#adoptVOs()` — see [the vertex
  objects](../src/vertex-objects/README.md#growing-a-pool).

**Ownership.** The mesh disposes the geometry and the material it built, and nothing else. A
`geometry` or a `material` handed in, and every texture, stays the caller's; `dispose()` leaves
them alone. A mesh built around a geometry handed in still disposes the material it built for it.
A material or a geometry the caller puts into the `material` or `geometry` slot of the mesh stays
the caller's as well: `dispose()` releases the ones the mesh built even then, and lets go of the
other. A geometry put into the `geometry` slot is the geometry of the sprites from then on: the mesh
and every pass mesh draw it, `createSprite()`, `freeSprite()`, `sortBy()`, `sortByViewDepth()` and
`spritePool` work on its pool, and a handle of the geometry before stays with that one. A material
put into the `material` slot changes only how the mesh draws. `placement`, `uniforms`,
`setUniform()`, `bindUniform()`, the textures and the passes stay with the material of the sprites —
the built one or the one handed in — whatever the slot holds; a material put into the slot that is
to draw with the uniforms and textures of the sprites is built on them before the swap,
`new FeatureSpritesMaterial(kind, {resources: sprites.material.resources})` — as `SpritePicker`
builds its pick material.

**Refusals.** A `TypeError` instead of a mismatch: a kind that did not come from `defineSprite()`;
options that are no object, `passes` that are no list, a `grow` that is neither `true` nor `false`;
a `maxCapacity` without `grow: true`;
a `geometry` or a `material` that is no `FeatureSpritesGeometry` or `FeatureSpritesMaterial`, or one
built for another sprite kind — or a material built for a pass; `capacity`, `attributeUsage`,
`baseArgs` or `grow: true` next to a `geometry`; any material parameter next to a `material`. The
geometry and the material the constructor builds throw their own refusals in their own name —
`baseArgs` that are no list —, and the uniforms and textures in the name of the class that builds
them: `FeatureSpritesMaterial`
without passes, `FeatureSprites` with them — `textures` that are no object. A material that cannot
be built (a `placement` that cannot stand in, a texture name no feature declares) throws as well,
and the geometry the constructor built for it is disposed first, so a refused constructor leaves
nothing behind.

**After `dispose()`.** The mesh leaves the scene graph and fires the `dispose` event of three.
`geometry`, `material`, `spritePool`, `placement` and `uniforms` answer `undefined`;
`createSprite()` and `getTexture()` answer `undefined`; `freeSprite()`, `setUniform()`,
`setTexture()`, `touchTexture()` and `update()` do nothing; `sortBy()` and `sortByViewDepth()`
answer `false`; `passes` is empty. `bindUniform()` binds nothing and the `placement` setter changes
nothing, and both go on refusing what they refuse otherwise: `bindUniform()` something that is no
source, the setter a malformed feature and one that cannot stand in for the placement of the kind.
A second `dispose()` does nothing.

## Draw order: sorting the sprites

The sprites of a mesh are drawn in the order of their slots in the pool, and nobody chose that
order: `createSprite()` appends, `freeSprite()` moves the last sprite into the freed slot. Opaque
sprites and sprites cut out by the alpha test do not care — the depth test sorts them per pixel.
Sprites that blend do:

- **top-down and isometric games**, where the sprite lower on the screen covers the one above it
  and soft edges rule out the alpha test — sort by `y`;
- **vector balls, particle and billboard clouds**, transparent and drawn back to front from
  wherever the camera stands — sort by the view depth;
- **UI sprites** in a layer order of their own — sort by a key of your own.

```ts check
import {
  BillboardPlacement,
  defineSprite,
  FeatureSprites,
  FlatPlacement,
  InstancePosition,
  QuadBase,
  QuadSize,
  TextureColor,
} from '@spearwolf/twopoint5d';
import {PerspectiveCamera, Texture} from 'three/webgpu';

const colorMap = new Texture();

// a top-down scene in the xy plane, y up the screen: the lower sprite stands in front
const Actor = defineSprite({base: QuadBase, features: [InstancePosition, FlatPlacement, QuadSize, TextureColor]});
const actors = new FeatureSprites(Actor, {capacity: 200, textures: {colorMap}, transparent: true});

// a cloud of billboards, drawn back to front from wherever the camera stands
const Ball = defineSprite({base: QuadBase, features: [InstancePosition, BillboardPlacement, QuadSize, TextureColor]});
const balls = new FeatureSprites(Ball, {capacity: 500, textures: {colorMap}, transparent: true});
const camera = new PerspectiveCamera(60, 16 / 9, 0.1, 1000);

// every frame: write the sprites, sort, update(), render
actors.sortBy('y', {descending: true});
actors.update();

balls.sortByViewDepth(camera);
balls.update();
```

- **`sortBy(key, {descending})`** takes the name of a number property of the sprite handle — `'y'`,
  `'z'`, `'rotation'`, `'width'` … — or a function of the sprite, `(sprite) => number`. A name is
  read straight from the buffer; a function is called once per sprite, and a fractional key it
  answers may cost a heap number of 16 B per sprite where V8 does not inline it. A name that is no
  value of the sprite is refused, with the list of the ones there are. Which way is in front depends
  on the scene: with y up the screen, `sortBy('y', {descending: true})`; with the sprites standing
  on the xz ground and the camera on the +z side, the nearer sprite has the larger z —
  `sortBy('z')`.
- **`sortByViewDepth(camera)`** sorts back to front as `camera` sees them, by the depth of the
  position of each sprite — the centre of its quad — in view space, through the world matrices of
  the mesh and the camera, which it refreshes. Perspective and orthographic cameras alike. A kind
  without `InstancePosition` has no position to measure and is refused, naming the fix; every
  built-in placement requires it, so only a placement of one's own meets that.
- **Stable.** Sprites of the same key keep their order, so a sort every frame never swaps two
  sprites on one row back and forth. A `NaN` key goes last, behind the infinities too.
- **The order of a frame**: write the sprites, sort, `update()`, render. A sort after `update()`
  reaches the gpu a frame late. Both answer whether a sprite moved.
- **The passes follow.** A pass draws the geometry of the sprites, so it draws the same order.
  The overlapping shadows of `ShadowPass`, one colour, look the same in any order. A mirror does
  not keep the order: `ReflectionPass` and `BillboardReflectionPass` reverse the depth along the
  mirror normal — above a floor, the sprite nearest a camera that looks down has the reflection
  farthest from it. The reflection of a cloud sorted back to front blends back to front where the
  camera looks along the mirror, and the steeper it looks onto the mirror, the more of it blends
  out of order. Where that shows, give the reflection a blend that needs no order —
  `definePass({...BillboardReflectionPass, material: {...BillboardReflectionPass.material,
  blending: AdditiveBlending}})`, a glowing reflection on a dark floor — or a darker
  `reflectionColor`, which hides the mistakes. A pass that wants an order of its own needs a mesh
  of its own.
- **The price.** The sort moves every attribute of the sprites that change their slot, so it marks
  them for upload — the static ones included, which otherwise go up only when they are touched. A
  mesh sorted every frame whose order changes uploads about everything every frame: 76 B a sprite
  for `TexturedSpriteKind`, 760 KB a frame for 10 000 of them, against the 160 KB its dynamic
  attributes upload anyway. A sort that finds the order as it is moves and uploads nothing. Sort
  every frame where the camera or the sprites move; sort once where neither does.
- A handle stays the same object and keeps its values through a sort; only its slot changes. The
  pool behind it is `VertexObjectPool#sortBy()` — see [the vertex
  objects](../src/vertex-objects/README.md#sorting-a-pool).

**Across meshes** the sort has no say: three.js draws every opaque mesh before every transparent
one, whatever their `renderOrder`. A 2D scene of several meshes in painter's order — a backdrop,
the actors, a UI layer — needs `transparent: true` on **every** mesh, the ones that look opaque
too, and a `renderOrder` per layer: three sorts the transparent meshes by `renderOrder`, then by
the depth of the origin of each mesh, back to front, then by the order they were created in. A
layer that has to cover what lies nearer to the camera — a UI over the scene — takes
`depthTest: false` and `depthWrite: false` as well.

## Picking: which sprite is under the pointer

`FeatureSprites` places its vertices in the shader, so three's raycaster finds nothing to hit, and
a hit test against positions and sizes is wrong for every sprite that is rotated, sheared, trimmed,
billboarded or animated. `SpritePicker` asks the gpu instead: it draws the meshes it is handed into
the one pixel under the pointer, each sprite through its own graph, and reads back which sprite
landed there.

```ts check
import {AxisBillboardPlacement, defineSprite, FeatureSprites, Flash, InstancePosition, QuadBase, QuadSize, SpritePicker, TextureColor} from '@spearwolf/twopoint5d';
import {PerspectiveCamera, Texture, WebGPURenderer} from 'three/webgpu';

const Enemy = defineSprite({base: QuadBase, features: [InstancePosition, AxisBillboardPlacement, QuadSize, TextureColor, Flash]});
const enemies = new FeatureSprites(Enemy, {capacity: 64, textures: {colorMap: new Texture()}});

const renderer = new WebGPURenderer();
const camera = new PerspectiveCamera(60, 16 / 9, 0.1, 1000);
const picker = new SpritePicker(renderer);

renderer.domElement.addEventListener('pointerdown', async (event) => {
  const rect = renderer.domElement.getBoundingClientRect();
  const pointer = {
    x: ((event.clientX - rect.left) / rect.width) * 2 - 1,
    y: -((event.clientY - rect.top) / rect.height) * 2 + 1,
  };
  const hit = await picker.pick(camera, pointer, [enemies]);
  hit?.sprite.setFlash(1, 1, 1, 1); // the enemy under the pointer, or nothing
});
```

- **The answer** is `{sprites, sprite, index}` — the mesh out of the list, the handle, the slot it
  was drawn from — or `undefined` where no sprite is under the pointer. The list may hold meshes of
  several kinds; the result is typed as the union of their picks. `pointer` is in normalized device
  coordinates of the view of `camera`, x and y from -1 to 1, y up, and is snapped to the centre of
  the pixel it lies in, so the pick lands where the screen draws that pixel.
- **Pixel-perfect for free.** The colour of every sprite runs through its own colour source and
  colour stages — `Tint`, `Fade` and the rest — and the alpha test of its material drops the same
  texels it drops on the screen: a click into the transparent corner of a frame picks what lies
  behind it, a sprite faded to 0 is not hit, and neither is one hidden by `Visible`. The id is
  written after all of it (three's `outputNode`), so no colour stage can change it.
- **The nearest sprite wins**, by the depth test, whatever the sprites blend or write. At one depth
  — a 2D scene on one plane — the sprite drawn later wins, as on the screen: the later slot of a
  mesh, the later mesh by the `renderOrder` of the nearest group above it, then by its own, as three
  sorts them. A mesh under a `ClippingGroup` is clipped in its pick as on the screen: a click where
  the planes cut a sprite away lands on what lies behind. Only the sprites are drawn, not their
  passes: a shadow or a reflection is nothing to hit. A mesh that is disposed, not visible, whose
  material is not visible, or empty is left out.
- **One frame of latency.** The answer comes once the gpu has drawn and the pixel is read back —
  fine for a click, and for hover every frame too. Pick after `update()`, as you render.
- **Sorted and growing meshes work.** The pick resolves a slot to its handle as the slots stood at
  the draw, so a `sortBy()`, a `sortByViewDepth()` or a growth before the read back changes nothing
  about the answer; a sprite freed in between answers `undefined`. The price is a copy of one
  reference per sprite of the listed meshes per pick. A sprite without a handle — written into the
  pool through `createFromAttributes()` — gets one when the pick hits it, and answers `undefined`
  when a sort, a free or a growth moved the slots before the read back.
- **The cost** of a pick is a draw of the listed meshes into one pixel — every vertex of every
  sprite, a fragment only under the pointer — and that copy. List the meshes that can be hit, not
  the whole scene.
- **The renderer** is left as the pick found it: render target, MRT, clear colour and the
  `autoClear` flags. The picker draws into a 1 × 1 float target with no blending, no tone mapping
  and no output colour space, so the id arrives exactly, up to 2²⁴ sprites per mesh; a mesh of more
  is refused with a `RangeError` before the draw rather than answered with the wrong sprite. A
  material's `side`, alpha test, opacity, `maskNode`, `alphaHash` and `alphaToCoverage` reach its
  pick as they reach the screen.
- **Ownership.** The renderer, the camera and the meshes stay the caller's. The camera takes the
  coordinate system of the renderer, as its next render would; its depth convention stays as it is —
  under a reversed depth buffer the pick turns its projection over itself. The pointer and the list
  are taken as they are at the call. The picker builds a pick mesh and a pick material per mesh on
  the geometry, the uniforms and the textures of that mesh — a `setUniform()` or `setTexture()`
  reaches the pick as it reaches the sprites —, follows a swapped placement, releases them when the
  mesh is disposed, and builds them anew after a growth or a geometry put into the slot. The picker
  holds a mesh it has drawn weakly: a mesh dropped without `dispose()` is collected, and once the
  engine reports that, the picker releases its pick mesh and pick material — at a time the engine
  chooses, and up to then the pick mesh holds the geometry, the uniforms and the textures it reads.
  Dispose a mesh that is done with to have them back at once. `dispose()`
  releases the target and every pick material and rejects every pick still in flight; a `pick()`
  after it answers `undefined`. A camera, a pointer or a list of the wrong shape is refused with a
  `TypeError` that names the fix, and so is a mesh whose material slot holds a material the picker
  cannot draw from — none, one of another kind, one built for a pass.

A sprite that stands for a thing — a key, a lever, an enemy to tap — is also a pick target of a
`PickRegistry`: its `pickAsync()` draws the sprite through a `SpritePicker` and merges the hit with
hit boxes, walls and a touch tolerance — see [Pointing at things](stages.md#pointing-at-things).

## Particles

A breath in the cold air, a drainpipe that drips into a puddle, sparks when a lever is pulled, snow:
small effects that live on their own. A `ParticleEmitter` draws one of them. A `ParticleDef` — plain
data, so it can live in a content file — says how the particles look and move; the emitter
simulates them on the CPU and draws them in one mesh it owns, each lying in the plane of the view.

### Breath at a door

```ts check
import {ParticleEmitter, type ParticleDef} from '@spearwolf/twopoint5d';
import {Object3D, PerspectiveCamera, Scene, Texture} from 'three/webgpu';

const breath: ParticleDef = {
  puffs: {count: 6, every: [3.5, 4.5]}, // six at once, every 3.5 to 4.5 seconds
  life: [1.2, 1.8],
  size: [0.05, 0.09],
  grow: 3, // three times as large at the end of its life
  area: [0.04, 0.02, 0.02],
  velocity: [0, 0.05, -0.25],
  spread: [0.03, 0.02, 0.05],
  gravity: -0.05,
  spin: 0.6,
  opacity: 0.5,
  fade: [0.15, 0.4],
  tint: '#dfe8ff',
};

const scene = new Scene();
const camera = new PerspectiveCamera(50, 16 / 9, 0.1, 100);
const mouth = new Object3D(); // a node at the mouth of the figure
scene.add(mouth);

const puffs = new ParticleEmitter(breath, {texture: new Texture(), origin: mouth});
scene.add(puffs);
puffs.hold(true); // it is cold: breathe

// once per frame, before the render
const frame = (deltaTime: number) => puffs.step(deltaTime, camera);
frame(1 / 60);
```

- The emitter is an `Object3D`, and its particles live in its local space: add it to the scene where
  the effect belongs. `origin` is where they are born — the world position of that node at each
  birth. A puff born at the mouth stays in the air where it was born while the figure walks on.
- `step(deltaTime, camera)` runs once per frame before the render: it ages and moves the particles,
  takes the dead, births the new, and writes the living into the mesh. With a camera they are drawn
  back to front as it sees them, which transparent puffs need.
- `hold(true)` says that the condition of the emitter holds. A def with `puffs` or `rate` emits while
  it holds and stops with `hold(false)`; the particles alive live their life out. The interval between two
  puffs runs on in `step()` while the emitter is let go: held again within it, it puffs at its end, and
  after it at once.

### A dripping pipe with a splash

```ts check
import {ParticleEmitter, type ParticleDef, type TextureAtlas} from '@spearwolf/twopoint5d';
import {Texture} from 'three/webgpu';

const drops: ParticleDef = {
  rate: 0.8,
  life: 3,
  size: 0.03,
  gravity: -4,
  frame: 'drop',
  splash: {drop: 1.2, count: 3, size: [0.01, 0.02], life: [0.2, 0.35], speed: 0.8, frame: 'droplet'},
};

declare const atlas: TextureAtlas; // with the frames 'drop' and 'droplet'
const pipe = new ParticleEmitter(drops, {texture: new Texture(), atlas});
pipe.position.set(2, 1.6, 0); // the mouth of the pipe
pipe.hold(true);
```

A particle that has fallen `drop` units along the gravity from where it was born lands: it is gone,
and `count` droplets leave the place in random directions away from the gravity, at `speed`. A
droplet falls with the same gravity, fades as its def says, and does not splash again. A splash
needs a gravity; the frames come from the `atlas` of the options.

### Sparks on a click

```ts check
import {capacityOf, ParticleEmitter, type ParticleDef} from '@spearwolf/twopoint5d';
import {AdditiveBlending, Texture} from 'three/webgpu';

const sparks: ParticleDef = {
  burst: {count: 40, seconds: 0.15},
  life: [0.3, 0.7],
  size: [0.02, 0.04],
  grow: 0.2,
  velocity: [0, 1.5, 0],
  spread: [1.2, 1, 1.2],
  gravity: -5,
  fade: [0, 0.6],
  tint: '#ffc36b',
};

const generator = new ParticleEmitter(sparks, {
  texture: new Texture(),
  // room for four bursts alive at once
  capacity: 4 * capacityOf(sparks),
  material: {blending: AdditiveBlending},
});
addEventListener('click', () => generator.fire());
```

`fire()` starts a burst at once: `count` particles spread over `seconds`, after an optional `delay`.
Additive sparks need no order, so their step can leave out the camera. Clicks can come faster than
the sparks burn out, and the sparks of each click still alive need their room: hence the `capacity`
of four bursts.

A burst also fires on a **change** of the hold from `false` to `true` — a door that opens, a machine
that starts. The first report of the hold makes the condition known without a change: an emitter
whose first call is `hold(true)` — a level loaded with the machine already running — fires no burst,
since the burst happened before.

### Snow

```ts check
import {ParticleEmitter, type ParticleDef} from '@spearwolf/twopoint5d';
import {Texture} from 'three/webgpu';

const snow: ParticleDef = {
  rate: 40,
  life: [6, 8],
  size: [0.015, 0.03],
  area: [6, 0, 2],
  velocity: [0, -0.4, 0],
  spread: [0.15, 0.1, 0.15],
  spin: 1,
  fade: [0.1, 0.2],
};

const flakes = new ParticleEmitter(snow, {texture: new Texture()});
flakes.position.y = 4; // the top of the yard
flakes.hold(true);
```

### Reduced motion

`share` thins the emission for people who ask for less motion: a rate is multiplied by it, and the
count of a puff, a burst and a splash becomes `max(1, round(count · share))` — fewer particles, never
none, with the same looks.

```ts
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
const apply = () => {
  for (const emitter of [puffs, pipe, flakes]) emitter.share = reduce.matches ? 0.35 : 1;
};
reduce.addEventListener('change', apply);
apply();
```

### Drawing on demand

`step()` answers like a frame step of a `FramePacer`: `'steady'` while particles are alive, `true` in
the step the last of them went, `false` while nothing is alive — so an idle emitter costs no draw.
`busy` says whether anything is alive or about to come, the interval after a puff still runs, which
counts on in `step()` alone, or particles taken by `clearParticles()` still stand in the mesh, which
the next `step()` empties: a host that leaves `step()` out does so while `busy` is `false`.
[Particles](display.md#particles) in the guide of the display has the line.

### The capacity

The mesh of an emitter holds `capacityOf(def)` particles: the most the def can have alive at once,
worked out from its rate, puffs or burst, its longest life and its splash. The pool never grows. A
birth that finds no room is dropped, and the first says so on the console — that happens only to
bursts fired over one another or a `capacity` option below the estimate. `capacityOf(def)` counts
one burst at a time: an emitter that fires again while the particles of its last burst still live
sets `capacity` to `capacityOf(def)` times the bursts alive at once.

### The fields of a def

| field | what it does | default |
| --- | --- | --- |
| `rate` | particles a second while held, the fraction carried from step to step | — |
| `puffs: {count, every}` | `count` at once when held, then one puff after each interval of `every`, which a `hold(false)` in between does not cut short | — |
| `burst: {count, seconds?, delay?}` | `count` spread over `seconds`, `delay` after a rising hold or `fire()` | `seconds` 0, `delay` 0 |
| `life` | seconds | required |
| `size` | the height in units; the width follows the aspect of the frame | required |
| `grow` | the size at the end of the life, as a factor | 1 |
| `area` | half extents of the box around the origin particles are born in | `[0, 0, 0]` |
| `velocity`, `spread` | units a second, and ± per axis on top | `[0, 0, 0]` |
| `gravity` | units a second²; a number is along +y | 0 |
| `spin` | radians a second, drawn in ±`spin`, with a start angle in a full turn | 0: upright |
| `opacity`, `fade` | the alpha, and the shares of the life faded in and out | 1, `[0, 0]` |
| `tint` | `'#rgb'` or `'#rrggbb'`, multiplied as linear light as [`Tint`](#built-in-features) does: a color picked by eye comes out paler. For the color of the picker write `` `#${new Color('#ff8a3c').getHexString(LinearSRGBColorSpace)}` `` | white |
| `emission` | the glow over the life, stops `[t, color, intensity]`: `t` 0 … 1 and never below the one before, a `'#rgb'` or `'#rrggbb'` color, an intensity of 0 or more; linear between stops, the first held before and the last after, one stop constant | none: no glow |
| `frame`, `frames`, `fps` | a frame of the atlas, or frames stepped at `fps` — without `fps` spread once over the life | the first frame of the atlas, the whole texture without one |
| `splash: {drop, count, size, life, speed, frame?}` | droplets where a particle has fallen `drop` along the gravity | — |

A def names exactly one of `rate`, `puffs` and `burst`. A range is `[min, max]` or one number; every
particle draws its own value from it.

### The emitter

```ts
class ParticleEmitter extends Group {
  constructor(def: ParticleDef, options: ParticleEmitterOptions);
  readonly def: Readonly<ParticleDef>; // a deep-frozen copy
  readonly mesh: FeatureSprites<ParticleSpriteApi>; // the emitter owns it
  readonly capacity: number;
  readonly alive: number; // the particles alive
  readonly busy: boolean;
  origin: Object3D | undefined;
  share: number; // above 0, at most 1; default 1
  hold(on: boolean): void;
  fire(): void;
  step(deltaSeconds: number, camera?: Camera): Motion;
  clearParticles(): void; // every particle gone, a pending burst dropped; the next step answers true
  dispose(): void;
}

interface ParticleEmitterOptions {
  texture: Texture;
  atlas?: TextureAtlas; // the frames of frame, frames and splash.frame
  name?: string; // in messages
  capacity?: number; // default capacityOf(def)
  origin?: Object3D;
  seed?: number; // a whole number: one def, one seed and the same steps draw the same particles
  material?: FeatureSpritesMaterialParameters; // transparent (default true), depthWrite (default false), blending …
}
```

- A particle lies in the plane of the view: its quad is laid onto the right and up axes of the
  camera, so on a 2D stage it lies in the plane of the stage, upright, wherever it stands — also far
  from the middle under an orthographic camera close to the plane —, and in 3D it faces the picture
  rather than the position of the camera, as a `BillboardPlacement` sprite would. On a `top-left`
  stage y points down, so a positive `gravity` falls.
- The count of particles alive is `alive`, not `count`: three's renderer reads a `count` off an
  object. Likewise `clearParticles()`, since `clear()` of a three.js object takes its children — the
  mesh among them.
- `step()`, `hold()`, `fire()` and `share` allocate nothing.
- **Refused**, with the field or the option in the message: a def that names none or two of `rate`,
  `puffs`, `burst`, a field it does not have, a value out of its range, `fps` without `frames`,
  `frame` beside `frames`, a `splash` without a gravity, a `tint` that is not hex, an `emission` that is no list of stops in order; a frame name the
  atlas does not have — the message lists its frames — and frames without an atlas; options it does
  not have, a `texture` that is no texture, a `capacity` or a `seed` that is no whole number, a
  `material` that sets the textures, the placement or the capacity; `hold()` with no boolean,
  `step()` with a `deltaSeconds` below 0 or not finite, or a `camera` that is no camera, and a `share`
  that is not above 0 and at most 1 — the emitter keeps the one it had.
- **Ownership**: the emitter owns its mesh, with the geometry and the material the mesh builds. The
  texture, the atlas and the origin stay yours. `dispose()` leaves the parent and releases the mesh;
  after it `step()` answers `false` and `hold()`, `fire()` and `clearParticles()` do nothing.

## Impostors: a 3D object as a sprite

A forest, a field of rocks, a crowd of statues: thousands of copies of one 3D object, under a camera
that circles them, rises and flies over them. `bakeImpostor()` draws the object once from many
directions of the upper half of the sphere around it, at load time, and keeps the pictures on one
sheet. `ImpostorSpriteKind` shows it as a sprite: each sprite blends the three pictures nearest to
the direction the camera sees it from, and is lit per pixel. Ten thousand palms of 5 000 triangles
each are one draw call of 160 000 triangles.

![A date palm from the side, from 45° and from above: in the upper row the mesh, in the lower row
the impostor out of a sheet of 12 × 12 pictures of 128 texels. The outline is the same, the feathers
of the fronds and the scales of the trunk are gone](images/sprites/impostor-and-mesh.webp)

Above the mesh, below the impostor. The figure shows it three times as large as its pictures are, so
that the difference can be seen; at the size it is meant for, the two are hard to tell apart.

### A grove of palms

One palm out of a `.glb`, baked and planted some 5 000 times in thickets and clearings (see
[Natural scattering: `Scatter`](#natural-scattering-scatter)), a sun, and a camera that circles the grove and rises over
its crowns:

```ts check
import {
  bakeImpostor,
  CameraProjection,
  Display,
  FeatureSprites,
  ImpostorSpriteKind,
  lightOf,
  Scatter,
  Stage2D,
  StageRenderer,
} from '@spearwolf/twopoint5d';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {Color, DirectionalLight, PerspectiveCamera} from 'three/webgpu';

const display = new Display(document.querySelector('canvas')!);
const camera = new PerspectiveCamera(45, 16 / 9, 1, 2000);
const stage = new Stage2D(new CameraProjection(camera, {fit: 'cover'}));
new StageRenderer(display).setClearColor(new Color('#d9b483')).add(stage);

// the bake draws with the renderer of the display, so the display starts first
await display.start();

const palms = await new GLTFLoader().loadAsync('/assets/palms.glb');
const sheet = await bakeImpostor(display.renderer!, palms.scene.getObjectByName('palm_tall')!);

// where the palms stand, each with a turn and a size of its own
const places = new Scatter({
  seed: 7,
  density: {scale: 120, clearings: 0.2},
  spacing: [2.5, 7],
  species: {palm: 1},
  scale: {range: [0.7, 1.3]},
}).placesWithin(-280, -280, 280, 280);

const grove = new FeatureSprites(ImpostorSpriteKind, {
  capacity: places.length,
  ...sheet.options, // the textures, the measures of the sheet and the alpha test
  attributeUsage: {static: ['position']}, // palms stay where they stand: nothing to upload per frame
});
stage.scene.add(grove);

for (const {x, y, z, yaw, scale} of places) {
  const palm = grove.createSprite()!;
  palm.setPosition(x, y, z);
  palm.yaw = yaw;
  palm.scale = scale;
}

// the sun that lights the meshes of the scene lights the palms as well
const sun = new DirectionalLight('#ffe2b0', 3);
sun.position.set(-40, 60, 30);
stage.scene.add(sun);
grove.bindUniform('impostorSun', lightOf(sun));
grove.setUniform('impostorSunColor', 1, 0.8, 0.5);

display.onRenderFrame(({now}) => {
  const angle = now * 0.1;
  // 160 off the nearest palm: on a screen 1080 pixels high none is drawn larger than its pictures are
  camera.position.set(Math.sin(angle) * 560, 130 - Math.cos(now * 0.2) * 100, Math.cos(angle) * 560);
  camera.lookAt(0, 0, 0);
  grove.update();
});
```

- **The origin of the sprite is the origin of the object.** A palm modelled with its foot at `(0, 0,
  0)` stands on its `position`. A sprite of `scale` 1 is as large as the object; `scale` is one
  number, the same for every axis.
- **`yaw`** turns the palm about +Y, its light included, so that 5 000 copies of one palm do not
  look alike. There is no other turn: a sprite stands upright in its mesh.
- **`yaw` and `scale` are static**, `position` is dynamic unless `attributeUsage` says otherwise, as
  here (see "Uploads: static and dynamic attributes").
- **Set uniforms with `setUniform()` or `bindUniform()`**, not through the options: `sheet.options`
  holds `uniforms` that tell the shader how the sheet is laid out and how large the object is.
  `uniforms: {…}` after `...sheet.options` takes the place of all of them, and the sprites then draw
  nothing, or the pictures at a wrong size and in the wrong place. No error says so.
- **The object need not be in a scene**, and its materials need no light. It is not changed, and
  once the bake has answered you may dispose it.

### An impostor or directional frames?

`tableFrame({views: n})` shows an object from several sides as well (see "Frames out of a table:
`tableFrame()`"). Which of the two is the better answer hangs mostly on the camera:

| | impostor | `tableFrame({views: n})` |
| --- | --- | --- |
| the camera | circles, rises, flies over | keeps about its height |
| what you have | a 3D object the page can load | pictures of it in an atlas — pixel art, prerendered characters |
| between two views | blends | switches |
| animation | none, a sheet holds one pose | frames, as many as the atlas holds |
| light | per pixel, from a sun that may move | as painted into the frames |
| edges | cut out by the alpha test | cut out or blended |

A few dozen objects, or objects the camera walks right up to, are neither: draw the mesh, or an
`InstancedMesh` of it.

### Baking: the options and what they cost

`bakeImpostor(renderer, object, options)` answers a promise of an `ImpostorSheet`. The renderer has
to be initialized — after `await display.start()` or `await renderer.init()`. The object is framed by
its bounding sphere: `sheet.center`, measured from the origin of the object, and `sheet.radius`. The
square around a sprite is as wide as that sphere, times the `scale` of the sprite.

| option | range | default | |
| --- | --- | --- | --- |
| `views` | a whole number from 4 to 24 | 12 | pictures along each side of the sheet, so `views × views` in all. More of them lie closer together, and the sprite gets sharper between two of them |
| `cellSize` | a power of 2 from 32 to 512 | 128 | texels along each side of one picture. The object is sharp as long as its square is no higher on the screen than 15/16 of that, in device pixels: 120 for 128 |

![Left the upper half of the sphere around an object with a dot for every picture, right the sheet
with a cell for every picture. The pictures taken from the horizon are the border of the sheet, the
ones from above its middle; three neighbouring dots are three neighbouring
cells](images/sprites/impostor-sheet.svg)

The border of the sheet holds the pictures from the horizon, its middle the ones from above. A camera
between the three red dots sees the three red pictures blended.

| `views` × `cellSize` | sheet | angle from the camera to the nearest picture, mean / worst | memory | while it is baked |
| --- | --- | --- | --- | --- |
| 8 × 128 | 1024² | 8.5° / 19° | 11 MB | 70 MB |
| **12 × 128** | 1536² | 5.5° / 12° | 25 MB | 157 MB |
| 16 × 128 | 2048² | 4° / 9° | 45 MB | 280 MB |
| 12 × 256 | 3072² | 5.5° / 12° | 101 MB | 629 MB |

Memory is that of the GPU, for one object: a colour and a surface texture of four bytes a texel,
with mipmaps; what the sprites are cut by adds less than 0.2 MB. The bake draws into buffers of four
samples a pixel — two of colour, one of depth — and frees them before it answers. Bake one object
after the other, not all at once.

What is baked:

- **The colour of the materials before any light**, with their maps, vertex colours and alpha test,
  and their normals, normal maps included. A glow, a gloss or a metal of the material is lost. Light
  painted into the colour stays in it: draw such an object with a light that answers the colour as
  it is (see "The light on an impostor" below).
- **Every visible mesh of the object**, as it stands: the children with their transforms, the
  position, rotation and scale of the object itself left out. An `InstancedMesh` is baked with all
  its instances. The textures have to be loaded.
- **Of an `LOD` the first level**, the finest, whichever the camera sees.
- **Not** lights, points, lines and sprites; they are passed over. A `SkinnedMesh` and a
  `BatchedMesh` are refused.
- The pictures are framed by the vertices of the geometries. What a material moves beyond them in
  its shader may be cut off, and so may copies a `Mesh` draws through its `count`.

### The features of an impostor

`ImpostorSpriteKind` is an ordinary kind on `gridBase({columns: 1, rows: 8})`. A kind of your own
lists the same features and adds others:

| feature | what it does |
| --- | --- |
| `InstancePosition`, `Yaw` | where the object stands, and its turn about +Y |
| `ImpostorScale` | `scale` of the sprite handle, 1 for a new sprite, 0 draws nothing |
| `ImpostorView` | picks the three pictures nearest to the direction of the camera, and how much each counts |
| `ImpostorHull` | cuts the sprite to what those pictures show; texture `impostorHulls` |
| `ImpostorSurface` | finds the point of the object a pixel shows, so that all three pictures are read at that point — `LightPatches` reads its patch there —, and its normal; texture `impostorSurface` |
| `ImpostorPlacement` | turns the sprite to the camera, about the middle of the object |
| `ImpostorColor` | blends the three pictures; texture `impostorColor` |
| `ImpostorLight`, `impostorLight()` | the light |

![Left the direction of the camera between three neighbouring pictures, each counting the more the
nearer it is. Right a section through the object: the line of sight of one pixel meets the object at
a point, and the pixel reads each of the three pictures where that picture shows the
point](images/sprites/impostor-blend.svg)

```ts check
import {
  defineSprite,
  gridBase,
  ImpostorColor,
  ImpostorHull,
  ImpostorPlacement,
  ImpostorScale,
  ImpostorSurface,
  ImpostorView,
  impostorLight,
  InstancePosition,
  Tint,
  Visible,
  Yaw,
} from '@spearwolf/twopoint5d';
import {add, dot, mix, mul, smoothstep, vec3} from 'three/tsl';

// three soft steps of light, from violet shade to a warm sun
const paintedLight = impostorLight({
  shade: (albedo, normal, towardsSun) => {
    const facing = dot(normal, towardsSun);
    const light = mul(add(smoothstep(-0.3, -0.2, facing), smoothstep(0.3, 0.4, facing)), 0.5);
    return mul(albedo, mix(vec3(0.35, 0.28, 0.5), vec3(1.25, 1.05, 0.75), light));
  },
});

// a palm that can be tinted one by one, and hidden where a mesh takes its place
export const PaintedPalm = defineSprite({
  base: gridBase({columns: 1, rows: 8}),
  features: [
    InstancePosition,
    Yaw,
    ImpostorScale,
    ImpostorView,
    ImpostorHull,
    ImpostorSurface,
    ImpostorPlacement,
    ImpostorColor,
    Tint,
    paintedLight,
    Visible,
  ],
});
```

- **The sprite is a strip, not a square.** Most of the square around a tree is empty, and every pixel of
  it would run the shader for nothing. `ImpostorHull` draws eight bands one above the other instead, each
  about as wide as the object is there, seen from where the camera is. The picture is the same, and there
  is nothing to set. On average over all directions the strips of a slender palm cover 0.45 of the square,
  those of a squat one 0.61. How much is saved changes with the direction: from about 0.42 of the square,
  the slender palm from the side, to about 0.73, the squat one from above. The squatter and denser the
  object, the less there is to cut off, above all when seen from above. Where the whole square is less
  than 16 device pixels high on the screen, the sprite is one rectangle around the object.
- Without `ImpostorHull`, or while its texture is unset, the sprite is the full square: the same picture at
  the full price. A kind that leaves the feature out may sit on `QuadBase`, and takes no texture for it:
  hand in `impostorColor` and `impostorSurface` out of `sheet.options.textures`.
- `ImpostorHull` refuses every other base than `gridBase({columns: 1, rows: 8})`, and the features that
  would pull the sprite away from its pictures: `QuadSize`, `Shear`, `Rotation`, `Anchor`, `Flip` and
  `NineSlice`. `defineSprite()` throws then and names what to do instead: size the sprite with `scale`,
  turn it with `yaw`, move it with its `position`.
- `Tint` colours the object before the light falls on it, `Flash` mixes its colour in after it.
- Without `ImpostorSurface`, or while its texture is unset, the three pictures are blended without
  depth, so that thin parts go missing, the sprite is drawn unlit, and `LightPatches` darkens it by the
  patch at its quad. Nothing says so.
- What tells the copies of one object apart is their `yaw`, their `scale` and a `Tint`.
- A mesh stage of your own that bends the sprite moves the lines between the bands. They lie where the
  object is, not evenly, so take the height of a vertex from its position, never from its `uv`:
  `wave({weight: 'top'})` goes by the `uv` and does not fit, `wave({weight: 'uniform'})` does.
- It works under a perspective and an orthographic camera, and in a mesh that is moved, turned and
  scaled evenly on all axes.
- `SpritePicker` hits what the sprite shows, the trunk and not the empty corner beside it.

### The light on an impostor

`ImpostorLight` — `impostorLight()` without options — lights each pixel by the normal of the object
there: a sun over an ambient that turns from the colour of the sky above to that of the ground
below.

```text
light = mix(impostorGroundColor, impostorSkyColor, normal.y / 2 + 1/2) + impostorSunColor · max(dot(normal, towardsSun), 0)
```

| uniform | start value | |
| --- | --- | --- |
| `impostorSun` | `[-0.4, 1, -0.3, 0]` | `[x, y, z, 0]` a direction towards the sun, `[x, y, z, 1]` the position of a lamp, in the local space of the sprites; `bindUniform('impostorSun', lightOf(sun))` follows a light of the scene. `[0, 0, 0, 0]`, or a lamp where the sprite stands, gives no direction, and the ambient alone lights the sprite |
| `impostorSunColor` | `[0.75, 0.72, 0.65]` | linear |
| `impostorSkyColor` | `[0.35, 0.4, 0.5]` | linear |
| `impostorGroundColor` | `[0.25, 0.2, 0.15]` | linear |

- **Next to meshes lit by three.js**: a light of three.js counts by its colour times its
  `intensity`, over π. A `DirectionalLight` is `impostorSunColor = color · intensity / π`, a
  `HemisphereLight` gives `impostorSkyColor` and `impostorGroundColor` the same way.
- **`impostorLight({shade})`** puts a function of your own in the place of that formula, `(albedo,
  normal, towardsSun) => Node<'vec3'>`, as `paintedLight` above; the three colours then do nothing.
  It is plain TSL, so the meshes beside the sprites can be lit by it too. `shade: (albedo) =>
  albedo` draws the colour as it is.
- The direction to a lamp is worked out once per sprite, from its position: keep it farther off than
  the object is large.

### The shadow of an impostor

`ImpostorShadowPass` lays the shadow of each object on the ground: the outline the object has as the
sun sees it, starting at its foot. A palm whose foot stands at its origin throws its shadow away from
the sun, and the shadow keeps its shape however the camera circles and rises.

```ts check
import {
  bakeImpostor,
  CameraProjection,
  Display,
  FeatureSprites,
  ImpostorShadowPass,
  ImpostorSpriteKind,
  lightOf,
  Stage2D,
  StageRenderer,
} from '@spearwolf/twopoint5d';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {Color, DirectionalLight, Mesh, MeshBasicMaterial, PerspectiveCamera, PlaneGeometry} from 'three/webgpu';

const display = new Display(document.querySelector('canvas')!);
const camera = new PerspectiveCamera(45, 16 / 9, 1, 1000);
const stage = new Stage2D(new CameraProjection(camera, {fit: 'cover'}));
new StageRenderer(display).setClearColor(new Color('#9db7d6')).add(stage);
await display.start();

const palms = await new GLTFLoader().loadAsync('/assets/palms.glb');
const sheet = await bakeImpostor(display.renderer!, palms.scene.getObjectByName('palm_young')!);

// the ground the shadows fall on: the plane y = 0, the groundPlane of the pass
const sand = new Mesh(new PlaneGeometry(1500, 1500).rotateX(-Math.PI / 2), new MeshBasicMaterial({color: '#d6ad78'}));
stage.scene.add(sand);

const grove = new FeatureSprites(ImpostorSpriteKind, {capacity: 60, ...sheet.options, passes: [ImpostorShadowPass]});
stage.scene.add(grove);
for (let i = 0; i < 60; i++) {
  const palm = grove.createSprite()!;
  palm.setPosition((i % 10) * 9 - 40 + Math.random() * 4, 0, Math.floor(i / 10) * 9 - 25 + Math.random() * 4);
  palm.yaw = Math.random() * Math.PI * 2;
}

// one sun lights the palms and throws their shadows
const sun = new DirectionalLight('#fff0d8', 2.5);
sun.position.set(-40, 30, -50);
stage.scene.add(sun);
grove.bindUniform('impostorSun', lightOf(sun));
grove.bindUniform('shadowLight', lightOf(sun));
grove.setUniform('shadowColor', 0.2, 0.1, 0.25, 0.45);

display.onRenderFrame(({now}) => {
  const angle = now * 0.1;
  camera.position.set(Math.sin(angle) * 70, 22 + Math.sin(now * 0.3) * 12, Math.cos(angle) * 70);
  camera.lookAt(0, 0, 0);
  grove.update();
});
```

- **Its uniforms are those of `ShadowPass`**: `shadowLight`, a direction towards the sun or the position
  of a lamp, `groundPlane`, the plane the shadow falls on, `[0, 1, 0, 0]` for the ground `y = 0`, and
  `shadowColor` (see "Passes: shadows and reflections" below). Bind `shadowLight` to the light that
  `impostorSun` follows, or the sprites are lit from one side and throw their shadows to another.
- **The camera plays no part in its shape.** It decides only how sharp the shadow is drawn: as sharp as
  the sprite itself, at the size the camera sees the object.
- **A lamp** (`w = 1`) throws a shadow that grows with the distance from the lamp. Keep the lamp
  farther off than the object is large; a lamp below the middle of the object sees it as from its
  horizon, with the pictures taken from there.
- **A `Fade` or the alpha of a `Tint` fades the shadow**, while the sprite itself is switched off at 0.5
  (see "The limits of an impostor" below): below that the shadow stays, fainter, where the sprite is gone.
- **`ShadowPass` and `SegmentShadowPass` refuse an impostor**: they would throw the outline the camera
  sees, and `ShadowPass` half of the shadow of a palm towards the sun. `new FeatureSprites()` throws and
  names `ImpostorShadowPass`. So does a pass of your own that brings `PlanarShadow` and keeps
  `ImpostorView`.
- A kind of your own throws it as well, as long as it holds `ImpostorView`, which the pass replaces by
  the view of the light. The light of the kind plays no part in the shadow.
- Shadows that overlap darken each other twice. In a dense grove keep the alpha of `shadowColor` low.
- Sprites built with a `material` handed in take no passes. A forest in patches takes the pass as an
  option of its `SpriteField` (see "A forest in patches" below).

### A forest in patches

One `FeatureSprites` draws all its sprites, also the ones behind the camera. Over a wide ground plant
the trees into a `SpriteField` (see [Fields: standing sprites in chunks:
`SpriteField`](#fields-standing-sprites-in-chunks-spritefield)): it cuts them into patches of the ground,
a mesh each. three.js leaves out the patches the camera does not see and draws the rest from the nearest
to the farthest, so that the depth test drops what stands behind.

```ts check
import {type ImpostorSheet, ImpostorSpriteKind, type ScatterPlace, SpriteField} from '@spearwolf/twopoint5d';

const LARGEST = 1.3; // the largest scale of a tree

export function plantForest(sheet: ImpostorSheet, places: readonly ScatterPlace[]) {
  const forest = new SpriteField(ImpostorSpriteKind, {
    ...sheet.options,
    chunkSize: 100, // the side of a patch of the ground
    extent: LARGEST * (sheet.center.length() + sheet.radius), // the reach of the largest tree out of its foot
  });
  forest.setUniform('impostorSun', -0.5, 0.7, 0.4, 0); // once, for every patch

  forest.plant(places, (tree, _place, i) => {
    const {yaw, scale} = places[i]!; // the place as Scatter answered it
    tree.yaw = yaw;
    tree.scale = scale;
  });
  return forest; // update() once per frame; the sheet stays the caller's
}
```

- 10 000 trees over a disc 1 200 units wide are some 130 patches of 100 by 100. A camera in the middle
  of them draws about 40, with less than a third of the 160 000 triangles, and the picture is the
  same to the pixel.
- `extent` widens the sphere three.js tests against the view, since it cannot see where the shader
  places the trees: too small, and a patch vanishes at the edge of the view while its trees still show.
  With `passes: [ImpostorShadowPass]` it has to cover the length of the shadows as well: three times the
  reach of the trees, as an `ImpostorField` takes it.
- The patches share the uniforms, so the sun is set once, on the field. They also share its space:
  leave the field unturned, or turn the direction of the sun along.
- A second kind of tree is a second sheet and a second field. Trees the camera comes close to, drawn
  there as the model itself, are an `ImpostorField` (see [Fields of your own models:
  `ImpostorField`](#fields-of-your-own-models-impostorfield)).

### The limits of an impostor

- **Not close up.** Keep the camera 6 radii or more away from the middle of an object, a radius being
  `sheet.radius` times the `scale` of the sprite. The pictures were taken from far away. The nearer
  the camera, the less its perspective fits them, and the more of the outline falls beyond the strip
  the sprite is cut to. Nearer than that is the place of the mesh: hide the sprite with `Visible`
  in a kind of your own.
- **From above only.** There are no pictures from below the horizon. A camera below an object sees
  it as from the horizon.
- **Opaque.** A pixel is drawn or not, and depth is written, so that a forest needs no sorting. A
  `Fade` and the alpha of a `Tint` in a kind of your own switch the sprite off in place of fading it:
  as long as their product is above the alpha test, 0.5, it is drawn in full, at 0.5 and below not at
  all.
- **Flat for the depth test.** The sprite is a card through the middle of the object. Two crowns
  that touch meet in a straight line, and what stands inside a crown is in front of it or behind it.
- **Empty pixels cost, fewer of them.** Every pixel of the strip a sprite is cut to runs the shader, with
  nine texture reads, the ones the object leaves open between its fronds included.
- **No reflection.** No ready-made pass mirrors an impostor yet; `ReflectionPass` and
  `BillboardReflectionPass` refuse one, and so does a pass of your own that brings `MirrorAtPlane` and
  keeps `ImpostorView`.
  For the shadow, see "The shadow of an impostor" above.
- **No error for a lack of memory.** A sheet the GPU has no memory for stays empty, and the bake
  answers as if all were well. Compare the table above with the devices you draw on.

### Who disposes an impostor

The sheet is yours. `sheet.dispose()` releases its three textures; `FeatureSprites` and
`FeatureSpritesMaterial` release none of them. Dispose the sprites first, then the sheet. Afterwards
`sheet.options` throws, while `views`, `cellSize`, `center` and `radius` answer what they held. A
bake that fails leaves nothing behind, and the renderer is as it was before the call.

`bakeImpostor()` rejects with

- a `TypeError` for a renderer that is no `WebGPURenderer`, an object that is no `Object3D`, an
  object without a visible mesh, a `SkinnedMesh` — all its copies would follow one skeleton; bake
  the pose into a geometry first — or a `BatchedMesh`, and options that are no object;
- a `RangeError` for `views` and `cellSize` out of their range, a sheet wider than the textures of
  the device may be, and an object whose vertices span nothing or are no finite numbers;
- an `Error` for a renderer that is not initialized.

`impostorLight()` throws a `TypeError` for options that are no object and a `shade` that is no
function.

## Features on models of your own: `FeatureMeshes`

`FeatureSprites` draws your pictures, `FeatureMeshes` draws your models — with the same features. A
model of one's own — the parts of a `.glb`, or geometries built in code, each with its material — is
drawn many times, one draw call per part however many copies, and every copy is a handle with the
methods a sprite of the same features has: `setPosition()`, `yaw`, `scale`, `visible`, `setColor()`.
Crates, lanterns, rocks, the props of a 2.5D scene, a forest without any impostor, or the near trees
of one with impostors far off.

### A forest of your own models

A tree of two parts, a trunk and a crown, planted some 400 times in thickets and clearings (see
[Natural scattering: `Scatter`](#natural-scattering-scatter)), each turned, sized and some of them coloured by
autumn:

```ts check
import {defineMeshKind, FeatureMeshes, InstancePosition, InstanceScale, Scatter, Tint, Visible, Yaw} from '@spearwolf/twopoint5d';
import {
  BoxGeometry,
  Color,
  ConeGeometry,
  DirectionalLight,
  HemisphereLight,
  MeshStandardMaterial,
  PerspectiveCamera,
  Scene,
  WebGPURenderer,
} from 'three/webgpu';

const renderer = new WebGPURenderer({canvas: document.querySelector('canvas')!, antialias: true});
await renderer.init();
const scene = new Scene();
scene.background = new Color('#cfe3d0');
const camera = new PerspectiveCamera(45, 16 / 9, 0.5, 500);
scene.add(new HemisphereLight('#fff6e0', '#4a5a3a', 1.5));
const sun = new DirectionalLight('#ffe2b0', 2.5);
sun.position.set(-20, 30, 10);
scene.add(sun);

const Tree = defineMeshKind({features: [InstancePosition, Yaw, InstanceScale, Visible, Tint]});

// where the trees stand, each with a turn and a size of its own
const places = new Scatter({
  seed: 7,
  density: {scale: 30, clearings: 0.3},
  spacing: [1.5, 3],
  species: {tree: 1},
  scale: {range: [0.7, 1.3]},
}).placesWithin(-42, -42, 42, 42);

// the foot of the model at (0, 0, 0): an instance stands on its position
const forest = new FeatureMeshes(Tree, {
  parts: [
    {geometry: new BoxGeometry(0.25, 1.2, 0.25).translate(0, 0.6, 0), material: new MeshStandardMaterial({color: '#6b4a2e'})},
    {geometry: new ConeGeometry(0.9, 2, 7).translate(0, 2.2, 0), material: new MeshStandardMaterial({color: '#3f7a3a'})},
  ],
  capacity: places.length,
});
scene.add(forest);

const autumn = new Color(1, 0.7, 0.4);
for (const {x, y, z, yaw, scale} of places) {
  const tree = forest.createInstance()!;
  tree.setPosition(x, y, z);
  tree.yaw = yaw;
  tree.scale = scale;
  if (Math.random() < 0.3) tree.setColor(autumn); // the tint multiplies the lit colour of both parts
}

renderer.setAnimationLoop((now) => {
  const angle = now * 0.0001;
  camera.position.set(Math.sin(angle) * 80, 25, Math.cos(angle) * 80);
  camera.lookAt(0, 0, 0);
  forest.update(); // uploads what changed, for every part
  renderer.render(scene, camera);
});
```

- **`parts` takes an `Object3D` as well**: `parts: gltf.scene.getObjectByName('oak')!` makes every
  visible `Mesh` under it a part, each where it sits relative to that root — a crown on a trunk,
  three apples in the crown; a mirrored one keeps its faces outward. The root's own place in its
  scene does not count, and an invisible object, with what lies under it, is no part. A `.glb` with
  quantized positions (`KHR_mesh_quantization`, as `gltfpack` writes it) goes in as it is: its copy holds
  them as floats.
- **`yaw` turns the model about +Y, its normals included**, so a turned tree is lit from the same
  side as an unturned one. `scale` is one number for every axis. There is no other turn.
- **`yaw`, `scale`, `visible` and the tint are static**, the position is dynamic, as on a sprite
  (see "Uploads: static and dynamic attributes"); `attributeUsage: {dynamic: ['yaw']}` for trees
  that turn every frame.
- **`tree.visible = 0`** hides one tree and keeps its place in the pool, for the moment its impostor
  takes over.

### What runs on a mesh kind

`defineMeshKind({features})` merges the features as `defineSprite()` does, without a base: the base
is the geometry of each part. The slots a mesh kind takes:

| slot | on a mesh kind |
| --- | --- |
| `attributes`, `methods`, `initialize`, `uniforms`, `textures`, `requires`, `checkKind` | as on a sprite; `checkKind` is shown a kind whose `base` is `undefined` |
| `mesh` | taken, after the built-in placement: the stage reads the vertex placed in the local space of the `FeatureMeshes` |
| `color` | taken, on the lit colour of the material |
| `frame`, `frameStage`, `local`, `uv`, `colorSource`, `placement` | refused: a model has no frame, no quad space and no colour source, and its placement is built in |
| `emissionSource`, `emission` | refused: a mesh kind has no emission yet |

The placement is built in and reads the data features the kind lists: `InstancePosition` — every
mesh kind needs it —, `Yaw` and `InstanceScale`, by the attribute names an impostor of the same
object reads, so a hand-over writes the same values into both.

**The colour stages run after the light.** The material lights the model, and `Tint`, `Fade` and
`Flash` act on the result, ahead of fog: a tint tints the lit model, a flash whitens it whatever the
light. A fragment whose alpha the stages bring to 0.001 or below is not drawn. A fade between 0 and
1 blends only where the source material is `transparent: true` — on an opaque one the model stays
whole until it vanishes at 0.001; `Dissolve` cuts an opaque model away instead.

**A model glows by its material, its impostor does not.** A model whose source material has an
`emissive` blooms under `createEmissiveBloom()` (see "Glow that is its own output"), the impostor
baked from it emits nothing — give the source materials of an `ImpostorField`'s species no
emission, or the glow goes out where a model hands over to its impostor.

**A base attribute and an instance attribute of one name both stay.** A `.glb` names its vertex
colours `color`, and so does `Tint`. The geometry keeps the vertex colours under `color`, where the
material reads them, and stores the tint as `instance_color`; a stage that asks for `color` gets
the tint. The handle, `attributeUsage` and `instancePool.touchVO()` keep the name of the feature —
`setColorValues()`, `attributeUsage: {dynamic: ['color']}`, `instancePool.touchVO(tree, 'color')`.

What is refused, and when:

- `defineMeshKind()`: a kind without `InstancePosition`; a feature that fills a slot a mesh kind
  refuses, naming the slot; `Orientation`, which the built-in placement does not read — it names
  `Yaw` —, and `SegmentEnd`.
- `new FeatureMeshes()` and `setMaterials()`: a stage that reads `ctx.frame` or `ctx.uv`, naming the
  feature — `wave({weight: 'top'})` reads the uv of the quad.
- `new FeatureMeshes()`: parts that hold no `Mesh` — an invisible root is named as the cause —; a
  part without a `position` attribute, with a list of materials, or with morph targets — every
  instance would stand in the base pose —; a `SkinnedMesh` — in its bind pose, likewise —, an
  `InstancedMesh` or a `BatchedMesh` among the parts; an instance attribute named like a base
  attribute whose new name would change the handle — an attribute of one value under its own name,
  or one whose `get…()` and `set…()` take their names from it — or whose new name `instance_<name>`
  is taken already: rename the attribute of the feature.
- A material that is neither a node material nor one of `MeshBasicMaterial`, `MeshLambertMaterial`,
  `MeshPhongMaterial`, `MeshStandardMaterial`, `MeshPhysicalMaterial` and `MeshToonMaterial`; a node
  material that sets its own `positionNode`, `vertexNode`, `outputNode` or `fragmentNode`, which
  would overwrite or bypass the placement or the colour stages: write it as a mesh or colour stage
  of a feature.

A feature of your own runs on both forms when it keeps to these slots (see "Writing a feature").

### The instances, their uniforms and materials

The handle API mirrors the one of `FeatureSprites` by name: `createInstance()` and
`freeInstance()`, `instancePool`, `update()`, `setUniform()`, `bindUniform()`, `unbindUniform()`,
`getTexture()`, `setTexture()` and `touchTexture()`. `uniforms` and `textures` in the options start
the uniforms and textures every part reads. `capacity` is fixed: a full pool answers `undefined`
from `createInstance()` and says so once on the console. `meshes` holds the mesh of each part, the
children of the group.

`setMaterials(source)` draws the same instances with other materials — one for every part, or a
list of one per part. Each part derives its material from a source once and keeps it, so a view
switched back and forth derives nothing anew, and the instances stay where they stand.

Who owns what:

- **The geometries are yours.** Each part draws a copy, with its place relative to the root baked
  in; `dispose()` releases the copies and leaves yours alive.
- **The materials are yours.** Each part draws with a node material derived from the one handed in:
  a node material is cloned; a material that is no node material is converted as three's renderer
  converts it, and shares its colour objects and `userData` with the source. A change to the
  colour of the source therefore shows on the derived material. `dispose()` releases every derived
  material, never a source. A `clone()` of a derived material keeps the placed vertex but drops the
  turned normal and the colour stages; hand the source to `setMaterials()` instead.
- **The textures of the features are yours**, as on sprites.

The instances are placed in the shader. three.js sees each part as the model at the origin, so
frustum culling is off on every part, and the instances are no raycast targets: a part answers no
ray at all. Every part holds its own GPU copy of the instance buffers and uploads the written
instances into it: a model of three parts holds them three times and uploads them three times.
A page that knows where its instances stand gives the geometry of each part
(`meshes[i].geometry.boundingSphere`) a sphere around them and turns `frustumCulled` back on, as a
chunk of a `SpriteField` does ([Fields: standing sprites in chunks: `SpriteField`](#fields-standing-sprites-in-chunks-spritefield)).

## Fields: standing sprites in chunks: `SpriteField`

`FeatureSprites` draws your pictures; `SpriteField` lays them out over the ground in chunks. A
meadow, a field of rocks, the lanterns along a path, the scenery of a level: thousands of standing
sprites of one kind, cut into squares of the ground, so that only the squares in view are drawn and
only the squares written to are uploaded. The field builds, sizes, grows, bounds and disposes the
chunks; the page plants places and writes sprites.

### A meadow of billboards

Forty thousand tufts of grass over a square of 400 units, upright to the camera and swaying at their
tops, and a camera that circles the meadow close to the ground:

```ts check
import {
  AxisBillboardPlacement,
  defineSprite,
  InstancePosition,
  QuadBase,
  QuadSize,
  SpriteField,
  TextureColor,
  TextureFactory,
  wave,
} from '@spearwolf/twopoint5d';
import {Color, PerspectiveCamera, Scene, WebGPURenderer} from 'three/webgpu';

const renderer = new WebGPURenderer({canvas: document.querySelector('canvas')!, antialias: true});
await renderer.init();
const scene = new Scene();
scene.background = new Color('#bcd7e8');
const camera = new PerspectiveCamera(50, 16 / 9, 0.5, 400);
const factory = new TextureFactory(renderer, ['linear', 'mipmaps', 'srgb']);

// a tuft that stands upright and sways at its top
const Tuft = defineSprite({
  base: QuadBase,
  features: [InstancePosition, AxisBillboardPlacement, QuadSize, TextureColor, wave({weight: 'top'})],
});

const meadow = new SpriteField(Tuft, {
  chunkSize: 50, // the side of a square of the ground, in units of the scene
  extent: 1.6, // how far a tuft reaches out of its foot: its height, half its width, the sway at its top
  baseArgs: [0.5, 0.5, 0, 0.5], // the foot on the ground: the pivot at the bottom edge
  textures: {colorMap: await factory.loadAsync('/assets/tuft.png')},
  uniforms: {waveAmplitude: 0.3, waveFrequency: 1 / 15, waveSpeed: 1 / 3},
  alphaTest: 0.5,
});
scene.add(meadow);

// the places first, so every chunk is built at the size of its square; then each tuft written once
const places = Array.from({length: 40_000}, () => ({x: (Math.random() - 0.5) * 400, y: 0, z: (Math.random() - 0.5) * 400}));
meadow.plant(places, (tuft) => {
  const height = 0.6 + Math.random() * 0.6;
  tuft.setSize(height * 0.8, height);
});

renderer.setAnimationLoop((now) => {
  const angle = now * 0.00005;
  camera.position.set(Math.sin(angle) * 120, 6, Math.cos(angle) * 120);
  camera.lookAt(0, 0, 0);
  meadow.setUniform('time', now / 1000); // one material for every chunk: set once
  meadow.update(); // once per frame, before the render
  renderer.render(scene, camera);
});
```

- **The ground is the XZ plane of the field.** A sprite belongs to the square its foot — its
  `InstancePosition` — lies in, `floor(x / chunkSize)` and `floor(z / chunkSize)`, whatever its
  height. A kind without `InstancePosition` is refused.
- **`chunkSize` and `extent` are required**: they hang on the scale of the scene, and no default fits a
  meadow and a city alike. Larger squares cost fewer draw calls, smaller ones cull closer to the
  view.
- **`extent`** widens the bounding sphere of each chunk around the feet of its sprites. Make it the
  farthest any sprite reaches from its foot — its size, an anchor, a sway. Too small, and a sprite at
  the edge of a square vanishes at the edge of the view before it leaves the picture. The passes of a
  chunk are culled with the same sphere, so `extent` covers what a pass draws as well — the length of
  a shadow. `extent` may be set later, when a larger sprite is planted: the next `update()` sets
  every sphere anew; a value that is no finite number above 0 throws a `RangeError`, the old one stays.
- **The options of `FeatureSprites` pass through** to every chunk: `textures`, `uniforms`, `baseArgs`,
  `attributeUsage`, `passes` and the three.js material parameters.
- **Every attribute is static**, the ones a feature makes dynamic by default as well — `Fade`,
  `Flash`, `Rotation`: the sprites of a field stand, and a frame without a write uploads nothing. A
  write through a handle marks its sprite for the next `update()`. An attribute named in
  `attributeUsage: {dynamic: […]}` or `stream` is uploaded with every `update()` instead — for a
  value written into most sprites every frame, or straight into a sprite of a chunk past its handle,
  which reaches the GPU only for such an attribute.

### What a field takes off your hands

- **Chunks.** One `FeatureSprites` per square that holds sprites, a child of the field, with a bounding
  sphere around the feet of its sprites widened by `extent` and `frustumCulled` on, so three.js leaves
  out the squares the camera does not see.
- **Sizing and growth.** `plant(places, init?)` sees every place before it builds, gives each new chunk
  the capacity of its square and answers the handles in the order of `places`, after `init` has been
  called with each handle, its place and its index. `createInstance(x, y, z)` plants one: a square
  without a chunk gets one of 64 sprites, and a full chunk grows to twice its capacity, without a note
  on the console — it never answers `undefined`. A chunk does not shrink; its free slots go to the
  next sprite of its square.
- **Empty chunks go.** `freeInstance(handle)` takes a sprite away and disposes the chunk it leaves
  empty. `clear()` takes every sprite away and disposes every chunk, for a field planted anew; unlike
  three's `Object3D#clear()` it leaves a child you added yourself.
- **Moves.** A sprite written to a place in another square moves into that square's chunk in the next
  `update()`, a chunk built where there is none, the chunk it left disposed where it is empty. Its
  handle stays the same, and so do its values. A field is for standing sprites: a move is meant for
  now and then, not for every frame.
- **Bounds and uploads.** `update()` once per frame, before the render: it makes the moves, sets the
  bounding sphere of every chunk whose sprites changed and uploads what was written. A field draws
  nothing before its first `update()`.
- **The handle.** Every sprite is reached through a handle, an object of the field: it has the API of
  the kind — `setPosition()`, `setSize()`, `x`, `y`, `z` and every method and accessor the features
  bring — and forwards it to the sprite wherever it lives now. `alive` is `false` once the sprite is
  freed; the handle then reads the values the sprite had, and every write and every method call —
  one that only reads included — throws `SpriteField: the handle was freed — check handle.alive before writing`.
- **The circle around a spot.** `forEachWithin(x, z, radius, callback)` calls back with every handle
  whose foot lies within the circle on the ground, `(hx − x)² + (hz − z)² ≤ radius²`, whatever its
  height, reading only the chunks whose squares the circle touches — a free spot is found without a
  list of your own. A handle written to a new place counts there already, before `update()` moves
  it. The order is unspecified; the callback may free, plant and write, and a handle freed before its
  turn is left out.
- **Uniforms and textures.** `setUniform()`, `bindUniform()`, `unbindUniform()`, `setTexture()`,
  `getTexture()` and `touchTexture()` reach every chunk at once, the chunks built later included.
  `bindUniform()` writes in the local space of the field, where the chunks lie.
- **`uniforms`**, read only: the record of uniform nodes of the field's sprites, the very nodes
  `setUniform()` writes — there from construction, before the first plant, so a ground that reads them
  (`lightPatchesAt(positionWorld, meadow.uniforms!)`) follows every `setUniform()`; `undefined` once
  disposed.
- **`chunks`**, read only: the `FeatureSprites` of the field now, for a `SpritePicker`. A pick answers
  a sprite of a chunk, not its handle. `forEachWithin(sprite.x, sprite.z, radius, …)` with a small
  `radius` above 0 calls back with the handles around its foot, and the picked one is the handle whose
  `x` and `z` equal the sprite's. Write through that handle: a write straight into a sprite of a chunk
  is never moved into another square, and reaches the GPU only for an attribute named `dynamic` or
  `stream`.

A lantern set where the path has room, and the one the player picks up taken away:

```ts check
import {
  AxisBillboardPlacement,
  defineSprite,
  InstancePosition,
  QuadBase,
  QuadSize,
  SpriteField,
  type SpriteFieldHandle,
  type SpriteKindApiOf,
} from '@spearwolf/twopoint5d';

const Lantern = defineSprite({base: QuadBase, features: [InstancePosition, AxisBillboardPlacement, QuadSize]});
type LanternApi = SpriteKindApiOf<typeof Lantern>;

const lanterns = new SpriteField(Lantern, {chunkSize: 40, extent: 1, baseArgs: [0.5, 0.5, 0, 0.5]});

export function setLantern(x: number, z: number): SpriteFieldHandle<LanternApi> | undefined {
  let taken = false;
  lanterns.forEachWithin(x, z, 3, () => {
    taken = true;
  });
  if (taken) return undefined; // another lantern stands within 3 units
  const lantern = lanterns.createInstance(x, 0, z);
  lantern.setSize(0.4, 0.9);
  return lantern;
}

export function pickUp(lantern: SpriteFieldHandle<LanternApi>) {
  lanterns.freeInstance(lantern); // lantern.alive is false from here on
}
```

### The options and what is refused

`new SpriteField(kind, options)` takes the options of `FeatureSprites` that every chunk shares, beside
`chunkSize` and `extent`. `geometry`, `material`, `capacity`, `grow` and `maxCapacity` are the
field's: it builds, sizes and grows its chunks itself. Without `passes` every chunk draws with one
material the field builds, so the shader is built once and a uniform is written once for all. With
`passes` every chunk builds its own material from the options, as `FeatureSprites` refuses a material
beside passes; the field writes each `setUniform()` and `setTexture()` into every chunk and starts a
chunk built later with the values written last — `setTexture(name, undefined)` unsets the texture
for the later ones as well, and after `unbindUniform()` a later chunk starts with the value the binding
wrote last.

What is refused, and when:

- `new SpriteField()`: a kind that did not come from `defineSprite()`, a kind without
  `InstancePosition`, options that are no object or that hold `geometry`, `material`, `capacity`,
  `grow` or `maxCapacity`, and an `attributeUsage` that is no object, with a `TypeError`; a
  `chunkSize` or an `extent` that is no finite number above 0 with a `RangeError`; and what
  `FeatureSprites` and its material refuse of the options, in their words. A constructor that throws
  leaves nothing built.
- `plant()`: `places` that are no list, a place that is no object and an `init` that is no function,
  with a `TypeError`; with a `RangeError` an `x`, `y` or `z` that is no finite number, a place outside
  the squares a field tells apart — `floor(x / chunkSize)` and `floor(z / chunkSize)` within
  [-33554432, 33554431] — and a square that would hold more than 2^24 sprites, the most a chunk
  holds, each before anything is planted; what `FeatureSprites` refuses of a chunk, with nothing
  of the call left built; and what `init` throws, as it throws — `init` is called no further, every
  sprite stays planted, and a handle `init` was not handed is reached through `forEachWithin()` alone.
- `createInstance()`: the same coordinates and places with a `RangeError`, and a square whose chunk
  holds 2^24 sprites, and an `Error` once the field is disposed; nothing is planted then.
- `forEachWithin()`: an `x` or a `z` that is no finite number and a `radius` that is no finite number
  above 0, with a `RangeError`; a `callback` that is no function, with a `TypeError`.
- `setUniform()`, `bindUniform()` and `setTexture()`: what `FeatureSprites` refuses — a name the kind
  does not declare, a value of another type —, in its words, with nothing written.
- `update()` throws for a sprite written to a place it cannot move to — outside the squares a field
  tells apart, or into a full square —, a `RangeError`, several as an `AggregateError`. It throws once
  the moves it could make, the bounds and the uploads of the frame are done: the sprite stays in the
  chunk it was in, and its next write to a place within moves it. What a chunk's `update()` throws —
  a bound source, a `visible` hook of a pass — comes out with them, once every chunk has uploaded.

### Who owns what, and what it costs

- **The field owns its chunks and the material it built**; `dispose()` releases them, takes the field
  out of the scene graph and frees every handle, as `clear()` does. A texture handed in, the nodes a
  bound source reads and the kind stay yours. Afterwards `chunks` is empty, `plant()` plants nothing
  and answers an empty list, `createInstance()` throws, the uniform and texture calls do nothing, and
  a second `dispose()` does nothing.
- **One draw call per chunk in view, and those of each pass** — two for every ready-made pass, whose
  transparent, double-sided material three draws in two passes. A chunk outside the view is not drawn,
  its passes neither; a square without sprites has no chunk at all.
- **A frame without a write uploads nothing** — but for an attribute `attributeUsage` names
  `dynamic` or `stream`, which every `update()` uploads —, and one without a move allocates nothing.
  A write uploads the sprite it went to, in its chunk; a move copies the values of one sprite into another
  chunk; a growth rebuilds that one chunk.
- **`chunks` and `forEachWithin()` allocate** — a fresh frozen array per read of `chunks`, one list per
  call of `forEachWithin()`: read them when something happens, not for every sprite of every frame.
- **One more `FeatureSprites` of one sprite**, never in the scene, holds the material of the field, so
  that a uniform or a texture is checked and kept while the field has no chunk.

## Fields of your own models: `ImpostorField`

`SpriteField` lays your pictures out over the ground in chunks; `ImpostorField` lays out your models —
near the camera as the model itself, far off as its impostor, with the same features. A forest, an
orchard, rocks and ruins of your own `.glb`: thousands of standing objects of a few species, each one
handle, whichever form it has. The field plants every object as an impostor in chunks of the ground,
picks the objects near the camera, draws them as models, hands them back as they fall behind, and
throws the impostor shadow of every one of them. The page plants places and writes objects.

### A forest of two species

Ten thousand palms of two species out of one `.glb`, each species in groves of its own (see
[Natural scattering: `Scatter`](#natural-scattering-scatter)), swaying in the wind, some of them tinted, their
shadows on the ground, under a camera that circles the grove close to the crowns:

```ts check
import {bakeImpostor, ImpostorField, lightOf, Scatter, Tint, wave} from '@spearwolf/twopoint5d';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {
  Color,
  DirectionalLight,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  WebGPURenderer,
} from 'three/webgpu';

const renderer = new WebGPURenderer({canvas: document.querySelector('canvas')!, antialias: true});
await renderer.init();
const scene = new Scene();
scene.background = new Color('#cfe0e8');
const camera = new PerspectiveCamera(50, 16 / 9, 0.5, 1500);
scene.add(new HemisphereLight('#fff6e0', '#4a5a3a', 1.5));
const sun = new DirectionalLight('#ffe2b0', 2.5);
sun.position.set(-40, 60, 30);
scene.add(sun);
// the ground the shadows fall on: the plane y = 0
scene.add(new Mesh(new PlaneGeometry(1200, 1200).rotateX(-Math.PI / 2), new MeshStandardMaterial({color: '#9a9a62'})));

// a species is the model and a sheet baked from it; both stay yours
const palms = await new GLTFLoader().loadAsync('/assets/palms.glb');
const tall = palms.scene.getObjectByName('palm_tall')!;
const young = palms.scene.getObjectByName('palm_young')!;
const tallSheet = await bakeImpostor(renderer, tall);
const youngSheet = await bakeImpostor(renderer, young);

const grove = new ImpostorField({
  features: [wave({weight: 'height', axis: 'wind'}), Tint], // listed once: they run on the impostor and on the model
  chunkSize: 100, // the side of a square of the ground, in units of the scene
  nearLimit: 150, // how many objects are models at a time, over both species
  shadow: true, // the impostor shadow of every object, the near ones included
});
scene.add(grove);
grove.addSpecies('tall', {sheet: tallSheet, parts: tall});
grove.addSpecies('young', {sheet: youngSheet, parts: young});

// where the palms stand: a species to a grove, old and large in its middle, young and small at its rim
const places = new Scatter({
  seed: 7,
  density: {scale: 180, clearings: 0.3},
  groves: {size: 80, mix: 10, species: {tall: 2, young: 3}},
  spacing: [2.5, 8],
  scale: {range: [0.7, 1.3], byAge: true},
}).placesWithin(-440, -440, 440, 440);
grove.plant('tall', places.filter((place) => place.species === 'tall'));
const autumn = new Color(1, 0.8, 0.5);
for (const palm of grove.plant('young', places.filter((place) => place.species === 'young'))) {
  if (Math.random() < 0.2) palm.setColor(autumn); // a write shows in the form the palm has now and in the one it takes later
}

// the sun lights the impostors and throws every shadow; the models are lit by the lights of the scene
grove.bindUniform('impostorSun', lightOf(sun));
grove.bindUniform('shadowLight', lightOf(sun));
grove.setUniform('shadowColor', 0.15, 0.2, 0.1, 0.45);
grove.setUniform('waveAmplitude', 0.2); // one call sways both forms of both species
grove.setUniform('waveFrequency', 1 / 40);
grove.species('tall').setUniform('waveHeight', 9); // the height of each model, where the sway is full
grove.species('young').setUniform('waveHeight', 4);

renderer.setAnimationLoop((now) => {
  const angle = now * 0.00005;
  camera.position.set(Math.sin(angle) * 300, 14, Math.cos(angle) * 300);
  camera.lookAt(0, 0, 0);
  grove.setUniform('time', now / 1000);
  grove.update(camera, renderer); // once per frame, before the render: the pick, the hand-over, the uploads
  renderer.render(scene, camera);
});
```

- **A species** is a name, a sheet out of `bakeImpostor()` and the parts of the model as `FeatureMeshes`
  takes them — an `Object3D` out of a `.glb` or a list of `{geometry, material}`, its foot at the origin.
  `materials` draws the parts with other materials, one for every part or a list of one per part. Bake
  the sheet from the same object: the field hands over between the two, so they have to match.
- **A place** is `{x, y, z, yaw?, scale?}`: the foot on the ground, the turn about the up axis and the
  size, `yaw` 0 and `scale` 1 where it leaves them out. The ground is the XZ plane of the field, as in a
  `SpriteField`.
- **`update(camera, renderer)`** once per frame, before the render. A field draws nothing before its
  first `update()`.

### A wood out of Blender: `plantFrom()`

A wood authored in Blender with GPU instances — one node of a few hundred oaks — becomes a field with one
call. `plantFrom()` adds a species named after the node, bakes its sheet, takes the copies of the node
apart into places, plants them and takes the node out of the scene, so they do not stand twice:

```ts check
import {Dissolve, ImpostorField, type ImpostorShade, impostorLight} from '@spearwolf/twopoint5d';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {dot, mix, mul, normalWorld, smoothstep, vec3, vec4, vertexColor} from 'three/tsl';
import {MeshBasicNodeMaterial, Scene, WebGPURenderer} from 'three/webgpu';

const renderer = new WebGPURenderer({canvas: document.querySelector('canvas')!, antialias: true});
await renderer.init();
const scene = new Scene();

const gltf = await new GLTFLoader().loadAsync('/assets/hacker-wood.glb');
scene.add(gltf.scene); // the rest of the .glb stays; the node moves into the field

// one light for both forms: the impostors are lit by it, and so are the models, through their materials
const shade: ImpostorShade = (albedo, normal, towardsMoon) =>
  mul(albedo, mix(vec3(0.3, 0.25, 0.5), vec3(1.1, 1.0, 0.8), smoothstep(-0.2, 0.3, dot(normal, towardsMoon))));
const moon = vec3(0.45, 0.77, 0.45);
// the colorNode reads the vertex colour itself: with `vertexColors: true` three would multiply it in once more
const lit = new MeshBasicNodeMaterial();
lit.colorNode = vec4(shade(vertexColor().rgb, normalWorld, moon), 1);

const forest = new ImpostorField({
  features: [Dissolve],
  spriteFeatures: [impostorLight({shade})],
  chunkSize: 100,
  nearLimit: 100,
});
forest.setUniform('impostorSun', 0.45, 0.77, 0.45, 0);
scene.add(forest);

// the node 'oaks' (EXT_mesh_gpu_instancing): its species "oaks" is added and baked, every copy planted;
// its models draw with `lit`, which stays yours
const handles = await forest.plantFrom(renderer, gltf.scene.getObjectByName('oaks')!, {
  materials: lit,
  bake: {cellSize: 256},
});
console.log(`${handles.length} oaks planted`);
forest.species('oaks').setUniform('dissolveScale', 1);
```

The second way names a species added before — for a sheet baked once and shared by several fields, or
materials of your own — and plants into it; a copy that leans is stood upright:

```ts check
import {bakeImpostor, ImpostorField} from '@spearwolf/twopoint5d';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {type InstancedMesh, type Material, Mesh, Scene, WebGPURenderer} from 'three/webgpu';

const renderer = new WebGPURenderer({canvas: document.querySelector('canvas')!, antialias: true});
await renderer.init();
const scene = new Scene();

const gltf = await new GLTFLoader().loadAsync('/assets/hacker-wood.glb');
scene.add(gltf.scene);
const oaks = gltf.scene.getObjectByName('oaks') as InstancedMesh;

// a species is the model and a sheet baked from it: one copy of the oaks, at the origin
const oak = new Mesh(oaks.geometry, oaks.material as Material);
const sheet = await bakeImpostor(renderer, oak);

const forest = new ImpostorField({chunkSize: 100, nearLimit: 100});
scene.add(forest);
forest.addSpecies('oak', {sheet, parts: [{geometry: oaks.geometry, material: oaks.material as Material}]});

const handles = await forest.plantFrom(renderer, oaks, {species: 'oak', straighten: true});
console.log(`${handles.length} oaks planted`);
```

- **What it takes**, one object of the loaded scene in one of three forms: an `InstancedMesh`, as
  `GLTFLoader` builds one for a node with `EXT_mesh_gpu_instancing`; a `Group` of `InstancedMesh`es of one
  count, which is what a node of several materials becomes — each mesh a part of the model, the copies
  read off the first; or an `Object3D` whose children are `Mesh`es of one geometry and one material,
  linked duplicates without the extension — each child a copy. Any other object is refused, and so is an
  `InstancedMesh` with children of its own, where the `GLTFLoader` hangs the child nodes of an instanced
  node: no copy holds them, and they would leave the scene with the object. `scene.attach(child)` before
  `plantFrom()` leaves such a child where it stands. A `SkinnedMesh` and a `BatchedMesh` among the children
  are refused too: every copy of the one would stand in its bind pose, and the other holds several
  geometries; bake the pose into a geometry before you plant.
- **A normal map on GPU instances** comes in upside down where the mesh carries no tangents: the
  `GLTFLoader` of three r188 flips `normalScale.y` for the mesh and once more for the `InstancedMesh` it
  makes of it. Write `material.normalScale.y *= -1` once per material after the load, before
  `plantFrom()` bakes it.
- **The places.** The matrix of each copy — its instance matrix after the world matrix of the object —
  is brought into the space of the field, through every parent of the object and the field itself, and
  taken apart into a position, a `yaw` and one `scale`, the mean of the three axis scales.
- **The object leaves its parent**, so the copies do not stand twice, and stays yours: its geometry and
  materials are never disposed. A disposed field plants nothing and leaves the object where it is.
- **The answer** is the list of the handles planted, in the order of the copies; the tilted copies that
  stay tilted have none.
- **The species** is one added before and named in `species`: its model must have the parts of the
  object — as many, and per part as many vertices and indices. Without `species`, the field adds one
  under the name of the object — so the object needs a name, free among the species — whose parts are
  the geometries and materials of the object, and bakes its sheet with `bakeImpostor(renderer, …,
  bake)`; `bake` is what `bakeImpostor()` takes. The sheet is the field's, disposed with it. The
  renderer is read only for that bake. `materials` are the source materials of that species, as
  `addSpecies()` takes them — one per part, in the order of the object's meshes, or one for all —: its
  models and its tilted copies draw with them, so a field whose impostors are lit by
  `impostorLight({shade})` lights its models by the same function. The sheet is baked of the object as it
  is, and the materials stay yours. They are refused beside `species`, whose materials `addSpecies()` took. A field disposed while the bake runs plants nothing and answers
  an empty list; a species of that name added meanwhile is refused; in both the baked sheet is disposed.

**A copy is tilted** when its up axis leans more than 0.5° from +Y, when one axis scale exceeds another
by more than 0.5 %, or when it is mirrored — a tolerance that swallows what Blender rounds. A field draws
only upright objects, an impostor holds no pictures from below, so `straighten` says what becomes of a
tilted copy:

| `straighten` | a tilted copy | console |
| --- | --- | --- |
| left out | stays tilted, in an `InstancedMesh` the field builds | one warning per field |
| `false` | stays tilted, as above | none |
| `true` | stands upright in the field, its tilt dropped, its scale the mean of its axes | none |

The `InstancedMesh` of the tilted copies — one per part and call, named `twopoint5d.ImpostorField.tilted`, a child
of the field — shares the geometry of the object and draws with the materials of the species where it has
`materials`, with those of the object otherwise. It is no object of the field: no handle, none of the
features, no shadow of the field. The warning names the object, counts the copies and lists what they
lack — only what the field has:

```text
ImpostorField: 3 copies of "oaks" are tilted and stay as they are — no sway, no dissolve, no handle;
plantFrom(…, {straighten: true}) stands them upright in the field, {straighten: false} keeps them
tilted without this warning
```

It is written once per field, however many `plantFrom()` calls bring tilted copies.

**In Blender**, the glTF exporter writes such a node where **Data – Scene Graph → GPU Instances** is on:
for objects that share one mesh data, are children of one object and have no children of their own. The
instances of Geometry Nodes export as well, marked experimental there.

### Near and far: what the field does

- **The kinds.** The field builds an impostor kind and a mesh kind out of `features`. The impostor kind
  holds the features of `ImpostorSpriteKind` — its light replaced by `spriteFeatures` where you give
  them — then `features` and `Visible`; the mesh kind holds `InstancePosition`, `Yaw`, `InstanceScale`,
  `features` and `Visible`. A feature that cannot run on both is refused when the field is built,
  naming the form. `spriteFeatures` light the impostor alone — `impostorLight({shade})`, a colour stage
  of your own —; matching that light to the materials of the model is yours.
- **The chunks.** Every species draws its impostors through a `SpriteField` of the field's
  `chunkSize`, one chunk per square that holds objects, culled against the view. Its chunks reach as far
  as the largest object of the species planted or written so far, three times as far with `shadow`.
- **The near pick.** An object is near when the middle of its bounding sphere lies nearer to the camera
  than `reach` times its radius — the radius of the sheet times its `scale`. Of those, the nearest
  `nearLimit` over all species are models. A model goes back to its impostor only beyond 1.1 times the
  reach, so nothing flickers at the line. The field picks again once the camera has moved 5 % of the
  shortest near distance of its species at scale 1, `min(reach · sheet.radius) / 20`, and at once after a
  plant, a free, a move, a change of `visible` or of the reach: an object planted in front of the camera
  is a model in the next frame. Turning the camera changes nothing; only the distance counts.
- **The reach.** By default the field works it out per species from `texelZoom`: the distance at which
  a texel of the sheet covers more than `texelZoom` device pixels — 1 by default —, from the `cellSize`
  of the sheet, the field of view the camera draws with (`getEffectiveFOV()`, so a zoom changes it) and
  the height of the drawing buffer of the renderer, never nearer than 6 radii, where an impostor blurs
  whatever its cell. A resize or a zoom picks again. `reach: 9` fixes it instead, as a multiple of the
  radius, for every species; such a field needs no renderer and takes any camera.
- **The hand-over.** An object that comes near takes a model instance of its species, filled from its
  impostor, and its impostor is hidden; one that goes off gives the instance back and its impostor is
  drawn again. Every object keeps its impostor the whole time, and every write lands there: while the
  object is near, the field copies each instance attribute of the mesh kind from the impostor into the
  model, by name — at the hand-over and at every later write. A feature of your own goes along without
  being named. `nearLimit` instances per species, freed ones handed out first: the models never run out.
- **The bounds.** The parts of a species are culled against a sphere around its near objects; a species
  without a near object draws no model at all.
- **The shadow.** With `shadow: true` every chunk throws the `ImpostorShadowPass` shadow of its objects,
  the near ones included: a near object keeps throwing the shadow of its impostor while its model is
  drawn, swaying and dissolving with it, so nothing jumps at the hand-over. Its uniforms —
  `shadowLight`, `groundPlane` and `shadowColor`, as under "The shadow of an impostor" — are uniforms of
  the field. The shadow falls on the plane alone, not on another object; the ground, the grass and the
  folk read it through [`GroundShadowMap`](#shadows-on-the-ground-groundshadowmap).
- **The handle.** Every object is a handle: `setPosition()`, `x`, `y`, `z`, `yaw`, `scale`, `visible`
  and the methods and accessors of `features` — the API of the mesh kind, no more —, beside `species`,
  the name of its species, and `alive`. `visible = 0` hides the object in both forms, its shadow
  included; an object whose `visible` lies below 0.5 is never near. `freeInstance(handle)` takes the
  object away in both forms; `alive` is then `false`, the handle reads the values it had, and every
  write and every method call throws `ImpostorField: the handle was freed — check handle.alive before writing`.
  `clear()` frees every object and keeps the species; unlike three's `Object3D#clear()` it leaves a
  child you added yourself.
- **Moves are for now and then.** A write to `x`, `z`, `yaw` or `scale` moves the object in the next
  `update()`, into the chunk of another square where it crossed a border, and picks again. A field is
  for standing objects, not for objects that move every frame.

### Uniforms in three reaches

- **The field**: `grove.setUniform()` and `bindUniform()` write every form of every species that
  declares the name — one `setUniform('waveAmplitude', …)` sways impostors and models alike. A species
  added later takes the values and bindings set so far. `unbindUniform()` ends a binding; the uniform
  keeps the value written last. `bindUniform()` writes in the local space of the field.
- **A species**: `grove.species('tall').setUniform()` writes the impostors and the models of that one
  species. `species(name)` answers its `name`, its `sheet` and its `parts` as well, read only, and its
  `uniforms`: the record of nodes of the species' impostors, which this call and the field's
  `setUniform()` (without `reach` or with `{form: 'sprite'}`) write, `undefined` once the field is
  disposed. A ground reads it: `lightPatchesAt(positionWorld, grove.species('tall').uniforms!)`.
- **A form**: a last argument `{form: 'sprite'}` or `{form: 'model'}` narrows either call to the
  impostors or the models.

A name no form declares is refused, and so is a form that declares none of that name. The uniforms of
the shadow pass exist only with `shadow: true`. Every call answers to the forms that declare the name:
`impostorSun` and the other uniforms of the impostor light reach the impostors alone. The field converts
no value; three uniforms of the library's features take another value per form or per species:

- **`dissolveScale` of `Dissolve`** counts noise cells per unit of quad space on an impostor and per
  unit of the model on a model, and an impostor's quad is about `2 · sheet.radius` across. For the same
  grain give the impostor that many times the model's value:

  ```ts
  const perUnit = 3; // noise cells per unit of the model
  grove.setUniform('dissolveScale', perUnit, {form: 'model'});
  grove.species('tall').setUniform('dissolveScale', perUnit * 2 * tallSheet.radius, {form: 'sprite'});
  ```

- **`waveHeight` of `wave({weight: 'height'})`** is the height at which the sway is full, the same on
  both forms, but another for each species: set it per species to the height of its model, as the
  recipe does. So is the `windHeight` of [`bendByWind()`](open-world.md#trees-masts-and-what-stands-near-them).

- **`glitchHeight` of `Glitch`** is the height the bands cover, the same on both forms, and another for
  each species: set it per species to the height of its model, as `waveHeight`.

### Reading the objects and their changes

- **`forEach(callback)`** calls back with every object, **`forEachWithin(x, z, radius, callback)`** with
  those whose foot lies within the circle on the ground, reading only the chunks it touches, over all
  species, and **`forEachNear(callback)`** with those drawn as models now. The order is unspecified; the
  callback may free, plant and write, and a handle freed before its turn is left out. A free spot for a
  new object, or the near trunks a walking figure must not pass through, are found without a list of
  your own.
- **`OnFieldChange`** — `update()` emits it once, after its uploads, when anything changed since the
  last one, with `{field, planted, freed, moved, hidden, written}`: the handles planted, freed — by
  `freeInstance()`, `clear()` or `dispose()` —, moved and changed in `visible` either way, and `written`,
  the names of the species with a handle written to whose place and `visible` stayed as they were. A
  handle planted and freed between two updates is in `freed` alone; one that moved and wrote another
  value in the same frame is in `moved` alone. A frame without a change emits nothing.

```ts check
import {on} from '@spearwolf/eventize';
import {type ImpostorField, OnFieldChange} from '@spearwolf/twopoint5d';

// the field of the recipe above
declare const grove: ImpostorField;

// a mirror of the objects, kept in step with the field
const mirror = new Set<object>();
on(grove, OnFieldChange, ({planted, freed}) => {
  for (const handle of planted) mirror.add(handle);
  for (const handle of freed) mirror.delete(handle);
});

// is the spot at x, z free of trunks within 2 units?
export function isFree(x: number, z: number): boolean {
  let free = true;
  grove.forEachWithin(x, z, 2, () => {
    free = false;
  });
  return free;
}
```

### The object under the pointer: `pick()`

**`pick(ray)`** answers the nearest object a world-space ray hits as `{handle, point, distance}`, or
`undefined`: a click on a tree, whether it is drawn as a model or as an impostor. It tests each object as
its model stands at rest at the object's place — turned by its `yaw`, scaled by its `scale`, under the
matrix of the field — through three's `Mesh#raycast()`, so a hit means the model's own triangles and the
`side` of its materials counts. `point` is where the ray meets the model and `distance` how far along the
ray, both in world space; the point is a new vector, yours.

```ts check
import {type PerspectiveCamera, Raycaster, Vector2, type WebGPURenderer} from 'three/webgpu';
import type {Dissolve, ImpostorField} from '@spearwolf/twopoint5d';

// a field like the grove above, here one that lists Dissolve, and the camera it is seen through
declare const grove: ImpostorField<readonly [typeof Dissolve]>;
declare const camera: PerspectiveCamera;
declare const renderer: WebGPURenderer;

const raycaster = new Raycaster();
const pointer = new Vector2();

renderer.domElement.addEventListener('pointerdown', (event) => {
  // the pointer as normalized device coordinates, -1 to 1, within the canvas
  const {left, top, width, height} = renderer.domElement.getBoundingClientRect();
  pointer.set(((event.clientX - left) / width) * 2 - 1, -((event.clientY - top) / height) * 2 + 1);
  raycaster.setFromCamera(pointer, camera);
  const hit = grove.pick(raycaster.ray);
  if (hit) hit.handle.dissolve = 1;
});
```

What it sees is the model at rest — the sway and the dissolve of the shader are not followed — of every
object of the field, each where the last `update()` read it, or where it was planted since: a write
through a handle counts from the next `update()`. An object whose `visible` lies below 0.5, one of scale
0 and a tilted copy of `plantFrom()` are not hit, and do not stop the ray: a click on a tilted copy finds the object behind it.

### The options of an impostor field and what is refused

`new ImpostorField(options)`:

| option | | default |
| --- | --- | --- |
| `chunkSize` | the side of a square of the ground, in units of the scene; required | — |
| `nearLimit` | how many objects are models at a time, over all species; required | — |
| `features` | the features both forms run | none |
| `spriteFeatures` | the light of the impostor, in the place of `ImpostorLight` | `ImpostorLight` |
| `texelZoom` | how many device pixels a texel of a sheet may cover before its object becomes a model | 1 |
| `reach` | a fixed near distance, a multiple of the radius, in the place of `texelZoom` | — |
| `shadow` | the impostor shadow of every object | `false` |

`addSpecies(name, {sheet, parts, materials?})` adds a species and answers it as `species(name)` does.

`await plantFrom(renderer, object, options?)` plants the copies of an instanced object:

| option | | default |
| --- | --- | --- |
| `species` | a species added before | — |
| `straighten` | a tilted copy: left out keeps it tilted with one warning, `false` keeps it silently, `true` stands it upright | left out |
| `bake` | what `bakeImpostor()` takes, for the sheet of the species added without `species`; refused beside `species` | — |
| `materials` | the source materials of the species added without `species`, one per part or one for all, as `addSpecies()` takes them; refused beside `species` | the materials of the object |

What is refused, and when:

- `new ImpostorField()`: options that are no object, `reach` beside `texelZoom` and a `shadow` that is no
  boolean, with a `TypeError`; a `chunkSize`, `texelZoom` or `reach` that is no finite number above 0
  and a `nearLimit` that is no whole number of 1 or more, with a `RangeError`; `features` or
  `spriteFeatures` that are no list, a feature in `features` the field lists itself — `InstancePosition`,
  `Yaw`, `InstanceScale`, `ImpostorScale`, `Visible` — and a feature in `spriteFeatures` that brings
  attributes or methods or fills another slot than `color`, with a `TypeError`; a feature either form
  refuses, naming the form, with an `Error`.
- `addSpecies()`: a name that is no string, options that are no object and a sheet that is no
  `ImpostorSheet`, with a `TypeError`; a name taken, a disposed sheet and a disposed field, with an
  `Error`; and what `FeatureMeshes` refuses of `parts` and `materials`, in its words. Nothing is built then.
- `plant()` and `createInstance()`: a species not added, listing those that are, with an `Error`;
  `places` that are no list and a place that is no object, with a `TypeError`; a place whose `x`, `y`,
  `z` or `yaw` is no finite number or whose `scale` is no finite number of 0 or more, with a
  `RangeError`; and what `SpriteField#plant()` refuses of the squares, in its words. Nothing is planted
  then. Once disposed, `plant()` plants nothing and answers an empty list, `createInstance()` throws.
- `plantFrom()`, which rejects and never throws: `options` that are no object, a `species` that is no
  string, a `straighten` that is no boolean, a `bake` or `materials` beside `species`, `materials` that are
  no material or list of materials — a list entry named as `materials[1]` —, an object that is none of the three
  forms, an `InstancedMesh` with children of its own, naming the first of them, and a `SkinnedMesh` or a
  `BatchedMesh` among the children, naming its place, with a `TypeError`; a
  mesh of a group that is moved, turned or scaled within it, with an `Error`; a copy whose matrix is
  not finite and a list of `materials` of another length than the parts of the object, with a
  `RangeError`; a species not added, listing those that are, and parts that differ from the species' —
  named by what differs, as in `2 parts against 1`, `part 0 holds 24 vertices against 8` or `part 0
  holds no position`, parts counted from 0 —, with an `Error`; without `species` an object without a
  name and a name that is a species already, with an `Error`, both before the bake; what
  `bakeImpostor()` and `addSpecies()` refuse, in their words; and what `plant()` refuses. Nothing is
  planted then, the object stays in its parent, and a baked sheet is disposed; a species added stays
  where only `plant()` refused the places.
- `pick()`: a `ray` that is no three.js `Ray`, with a `TypeError`; a ray with a coordinate that is not a
  finite number, and a direction of length 0, with a `RangeError`. Once disposed it answers `undefined`.
- `species()`: a name not added, listing those that are.
- `setUniform()`, `bindUniform()` and `unbindUniform()`: a name no form declares, a form that declares
  none of that name and a form that is neither `'sprite'` nor `'model'`, with a `TypeError`; a value of
  another count or one that is no finite number, and a source of another type than the uniform, in the
  words of `FeatureSprites` and `FeatureMeshes` — on a field without species in the field's own. Nothing
  is written then.
- `forEach()`, `forEachWithin()` and `forEachNear()`: a `callback` that is no function, with a
  `TypeError`; `forEachWithin()` also an `x` or a `z` that is no finite number and a `radius` that is no
  finite number above 0, with a `RangeError`.
- `update()`: a camera that is no three.js `Camera`, and with `texelZoom` one that is no
  `PerspectiveCamera` and a missing renderer, with a `TypeError`, before anything is read. A `scale`
  written through a handle that is no finite number of 0 or more — the handle writes its sprite
  unchecked — with a `RangeError` once the frame is done: the object is kept out of the pick, never a
  model, its chunks as wide as they were, and its sprite draws what that scale makes of it, until a
  later write gives it a scale of 0 or more. What a sprite field, a model or a listener of
  `OnFieldChange` throws comes out once every other ran; several as an `AggregateError`.

### Who owns what in an impostor field, and what it costs

- **The field owns its sprite fields, its models and every material it derived**; `dispose()` releases
  them, takes the field out of the scene graph and frees every handle, as `clear()` does. A sheet, a
  part and a material handed in stay yours: dispose the field first, then the sheets. Afterwards
  `plant()` plants nothing, `createInstance()` and `addSpecies()` throw, `update()` does nothing, and a
  second `dispose()` does nothing.
- **The tilted copies of `plantFrom()`** are the field's: it builds an `InstancedMesh` per part and call,
  owns it and disposes it with `clear()` and `dispose()`; the object, its geometries and its materials
  stay yours and are never disposed. The tilted meshes draw the geometry of the object and the materials
  of the species or the object: dispose those only after `clear()` or `dispose()` of the field.
- **A sheet `plantFrom()` baked** is the field's: `dispose()` disposes it after the sprite fields that
  read it. A sheet handed to `addSpecies()` stays yours.
- **Draw calls, per species**: one per chunk in view — the calls of its sprite field —, with `shadow`
  those of its shadow pass for each chunk in view — two, since three draws the transparent,
  double-sided material of a shadow in two passes —, and one per part of the model while any of its
  objects is near. A palm of three parts with a shadow is, over 12 chunks in view, 12 + 24 + 3 calls.
- **Uploads**: a frame without a write and without a change of the pick uploads nothing, and allocates
  nothing. A write uploads the impostor it went to and, while the object is near, its model instance; a
  hand-over uploads the instances it filled.
- **The pick** runs over every object of the field, on the frames it picks again: its cost grows with
  the number of objects, not with the number of species.
- **`pick()` runs over every object and allocates** — a sphere test per object and a ray test per object
  it passes —: it is for a click, not for every frame.
- **`forEach()`, `forEachNear()` and `forEachWithin()` allocate** a list per call, and each
  `OnFieldChange` its lists: read them when something happens, not for every object of every frame.

### What an impostor field does not do

- **A pick of the swaying or dissolving model.** `pick()` tests the model at rest: the sway of `wave()`,
  the bend of `bendByWind()` and the dissolve are shader work, which the ray does not see.
- **Tilted objects.** An object stands upright, turned about the up axis alone: an impostor holds no
  pictures from below. A tilted copy of `plantFrom()` is kept as a plain `InstancedMesh` — no handle, no
  feature, no shadow of the field — or stood upright.
- **Instance attributes out of the `.glb`.** `instanceColor` or a `_TINT` of the extension is not read:
  a feature names its own attribute, and a copy is planted with the values of its features at their start.
- **A cross-fade at the hand-over.** The switch from impostor to model is a cut, hidden by the reach:
  keep `texelZoom` at 1 or below for a hand-over nobody sees, or raise it to draw fewer models.
- **Moving objects.** Units, animals, rolling barrels move every frame; draw them through `FeatureMeshes`
  or `FeatureSprites` of your own. A field moves an object now and then.
- **Long shadows.** A shadow longer than two heights of its object — a sun lower than about 27° — can
  leave the sphere its chunk is culled against, and vanish at the edge of the view before its object.

## Natural scattering: `Scatter`

`Scatter` answers the places of a forest — groves, thickets and clearings — the same wherever you ask,
for `plant()` and for every square of an endless field. A scatter by `Math.random()` looks like a tree
nursery: the same density everywhere, every species mixed with every other. A `Scatter` reads values
over the ground at each point — a density, the groves, a spacing — and never a list of what it placed,
so the same seed answers the same places for the same ground on every machine, whichever rectangle
asks. It imports nothing of three.js and nothing of the DOM, so it runs in a worker as well as on the
page.

### A forest that grows in groves

Oaks, firs and birches over a square of 600 units, each species in groves of its own, thickets and
clearings between them, the old trees large in the middle of a grove and the young ones small at its
rim, planted into an `ImpostorField` species by species:

```ts check
import {bakeImpostor, ImpostorField, Scatter} from '@spearwolf/twopoint5d';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {Color, HemisphereLight, PerspectiveCamera, Scene, WebGPURenderer} from 'three/webgpu';

const renderer = new WebGPURenderer({canvas: document.querySelector('canvas')!, antialias: true});
await renderer.init();
const scene = new Scene();
scene.background = new Color('#cfe0e8');
scene.add(new HemisphereLight('#fff6e0', '#4a5a3a', 2));
const camera = new PerspectiveCamera(50, 16 / 9, 0.5, 1500);

const trees = new Scatter({
  seed: 7,
  density: {scale: 180, octaves: 3, clearings: 0.3}, // a feature of the noise about 180 units across; below 0.3 a clearing
  groves: {size: 60, mix: 8, species: {oak: 3, fir: 2, birch: 1}}, // groves about 60 units across, one species each by weight
  spacing: [3, 9], // the least distance between two trees where it is densest, and where it is sparsest
  scale: {range: [0.7, 1.3], byAge: true}, // large in the middle of a grove, small at its rim
});

// a species of the field per species of the scatter: the model and a sheet baked from it
const models = await new GLTFLoader().loadAsync('/assets/forest.glb');
const forest = new ImpostorField({chunkSize: 100, nearLimit: 150});
scene.add(forest);
const names = ['oak', 'fir', 'birch'];
for (const name of names) {
  const model = models.scene.getObjectByName(name)!;
  forest.addSpecies(name, {sheet: await bakeImpostor(renderer, model), parts: model});
}

// the places of a square of 600 units: each goes to plant() as it is, with its yaw and its scale
const places = trees.placesWithin(-300, -300, 300, 300);
for (const name of names) forest.plant(name, places.filter((place) => place.species === name));

renderer.setAnimationLoop((now) => {
  const angle = now * 0.00005;
  camera.position.set(Math.sin(angle) * 250, 20, Math.cos(angle) * 250);
  camera.lookAt(0, 0, 0);
  forest.update(camera, renderer);
  renderer.render(scene, camera);
});
```

![The same square of ground with about 10 000 trees in two panels, a dot per tree coloured by species. Left, an
even scatter by `Math.random()`: the three species mixed everywhere, no gap. Right, `Scatter` with groves and
clearings: a species to a grove, thickets between bare patches of ground](images/scatter/forest-still.png)

The still is drawn over a square of 1 100 units with `groves.size: 110`, the rest as above, so that it
holds about 10 000 trees; the square of 600 units of the example plants some 3 500.

- **The density** is a value noise over the ground, 0 to 1, of `octaves` octaves and a feature about
  `scale` units across. Below `clearings` it is 0 — a clearing —, above it rises from 0 again, so a
  thicket thins out towards its rim instead of ending at a line. A candidate stands where a hash of its
  own lies below the density. `densityAt(x, z)` reads it; without `density` it is 1 everywhere.
- **The groves** are the cells of a Voronoi diagram over jittered seed points about `size` apart, each
  of one species of `groves.species`, drawn by weight from the hash of its cell. Within `mix` units of
  the border of two groves a place may take the species of the neighbour — half of the places on the
  border, none at `mix` —, so groves meet in a mixed band instead of a line. The **age** of a place is 1
  at the seed point of its grove and 0 on its border. `groveAt(x, z)` answers `{species, age}`.
- **The spacing** is the least distance between two places: `spacing[0]` where the density is 1,
  `spacing[1]` where it is 0, linear between — close in a thicket, single trees at its rim. Of two
  candidates closer than the larger of their two spacings, the one of higher priority, a hash of its
  cell, stands: no two places lie closer than the spacing at either. `spacingAt(x, z)` reads it.
- **A place** is `{x, y, z, yaw, scale, species, age}`: `y` is `heightAt(x, z)`, 0 without it; `yaw`
  lies from 0 to 2π; `scale` within `scale.range`, three quarters by age and a quarter by hash where
  `byAge` is set, by hash alone otherwise. It goes to `SpriteField#plant()` and `ImpostorField#plant()`
  as it is.
- **Without groves**, the species of `species` are drawn by weight at each place, and every age is
  0. `groveAt()` then draws by the hash of the unit square the point lies in, while a place draws by the
  hash of its grid cell: without groves `groveAt().species` does not predict the species of a place
  there.
- **`placesWithin(x0, z0, x1, z1)`** answers the places with `x0 ≤ x < x1` and `z0 ≤ z < z1`, ordered by
  their grid cell — row by row in z, along a row in x. The same rectangle answers the same list, and
  two rectangles side by side answer the places of their union, to the last bit.

### A forest with its undergrowth

Grass, flowers and lanterns under the trees of a glade of 120 units: the grass thick in the clearings and
thin under the groves, never in a trunk, the lanterns gathered at the foot of the trees. The undergrowth is
a `Scatter` of its own — its own seed, spacing and species — that follows the trees through its layers.
The trees go into an `ImpostorField`, grass and flowers into one `SpriteField`, the lanterns into another:

```ts check
import {
  AtlasFrame,
  AxisBillboardPlacement,
  defineSprite,
  type ImpostorField,
  InstancePosition,
  QuadBase,
  QuadSize,
  Scatter,
  SpriteField,
  TextureColor,
  TextureStore,
} from '@spearwolf/twopoint5d';
import type {PerspectiveCamera, Scene, WebGPURenderer} from 'three/webgpu';

// the renderer, the scene and the camera of the forest above, and an impostor field built as there,
// with the species oak, fir and birch and nothing planted yet
declare const renderer: WebGPURenderer;
declare const scene: Scene;
declare const camera: PerspectiveCamera;
declare const forest: ImpostorField;

// groves and clearings small enough that a glade of 120 units holds several of each
const trees = new Scatter({
  seed: 7,
  density: {scale: 60, octaves: 3, clearings: 0.35},
  groves: {size: 30, mix: 4, species: {oak: 3, fir: 2, birch: 1}},
  spacing: [2.5, 7],
  scale: {range: [0.7, 1.3], byAge: true},
});

const undergrowth = new Scatter({
  seed: 12,
  density: {scale: 15, octaves: 2}, // tufts in patches a few units across
  spacing: [0.6, 1.4],
  under: {scatter: trees, shade: 1}, // all of it in a clearing, none where the trees stand densest
  avoid: {scatter: trees, radius: 0.8}, // no tuft and no lantern in a trunk
  species: {
    grass: 8,
    flower: 1,
    // a layer of its own: a lantern candidate 0.8 to 2.5 units from a tree always passes the stand test
    lantern: {weight: 0.3, around: {scatter: trees, from: 0.8, to: 2.5, weight: 1}},
  },
});

const [x0, z0, x1, z1] = [-60, -60, 60, 60];
const standing = trees.placesWithin(x0, z0, x1, z1);
for (const name of ['oak', 'fir', 'birch']) forest.plant(name, standing.filter((place) => place.species === name));

// an atlas "plants" with the frames grass and flower, and an image "lantern"
const store = new TextureStore(renderer);
await store.loadAsync('/assets/undergrowth.json');
const [plantAtlas, plantMap] = await store.getAsync('plants', ['atlas', 'texture']);
const lanternMap = await store.getAsync('lantern', 'texture');

const Plant = defineSprite({
  base: QuadBase,
  features: [InstancePosition, AxisBillboardPlacement, QuadSize, AtlasFrame, TextureColor],
});
const Lantern = defineSprite({base: QuadBase, features: [InstancePosition, AxisBillboardPlacement, QuadSize, TextureColor]});
const foot = [0.5, 0.5, 0, 0.5]; // the pivot at the bottom edge

const plants = new SpriteField(Plant, {chunkSize: 30, extent: 1.3, baseArgs: foot, textures: {colorMap: plantMap}, alphaTest: 0.5});
const lanterns = new SpriteField(Lantern, {chunkSize: 30, extent: 0.6, baseArgs: foot, textures: {colorMap: lanternMap}, alphaTest: 0.5});
scene.add(plants, lanterns);

const places = undergrowth.placesWithin(x0, z0, x1, z1);
const green = places.filter((place) => place.species !== 'lantern');
const grass = plantAtlas.frame('grass')!;
const flower = plantAtlas.frame('flower')!;
plants.plant(green, (plant, _place, i) => {
  // the callback's place has no `species` or `scale`; green[i] is the place as Scatter answered it
  const {species, scale} = green[i]!;
  plant.setFrame(species === 'flower' ? flower : grass);
  plant.setSize(0.8 * scale, scale);
});
lanterns.plant(places.filter((place) => place.species === 'lantern'), (lantern) => lantern.setSize(0.3, 0.6));

renderer.setAnimationLoop(() => {
  forest.update(camera, renderer);
  plants.update();
  lanterns.update();
  renderer.render(scene, camera);
});
```

![The glade of 120 units from above: the trees as pale green crowns with a dark trunk, the grass as small
dark green marks, the flowers pink, the lanterns orange. The grass is thick in the clearings and thin among
the groves; the lanterns stand in rings at the foot of the trees, fewer in the open](images/scatter/undergrowth-still.png)

The still is drawn from the options above over the same square: a tree as its trunk and a crown of two
units times its scale, a mark per tuft, flower and lantern.

- **`under: {scatter, shade}`** shades the density of the undergrowth by the density of the trees:
  `min(1, density · (1 − shade · the density of the trees))`. `shade: 1` takes all of the grass away where
  the trees stand densest and none of it in a clearing; a negative `shade` thickens the undergrowth under
  the trees — plants of the shade. It reads a field at a point, so it is seamless by itself.
- **`avoid: {scatter, radius}`** turns a candidate down where a tree stands closer than `radius`, whatever
  the scale of the tree: no tuft in a trunk.
- **`around: {scatter, from, to, weight}`** adds `weight` to the density a candidate stands by where a
  tree lies from `from` to `to` away, both included — up to 1, and once however many trees are in reach.
  With `weight: 1` a lantern in the ring always passes the stand test; the thinning still keeps it its
  spacing from every other place.
- **A species' own layer** replaces the scatter's layer of the same name for that species and leaves the
  others: the lantern takes its own `around` and the scatter's `under` and `avoid`, grass and flowers the
  scatter's alone. The species of a candidate is drawn before the thinning, so its layers take part in
  its stand test, and the place keeps that species.
- **`densityAt()` and `spacingAt()`** of the undergrowth include its `under` — under the trees the grass
  stands farther apart as well as fewer — and leave out `avoid`, `around` and the layers of a species,
  which read places or a species.
- **Seamless and in steps.** `avoid` and `around` read the places of the trees around the rectangle asked,
  widened by the farthest a layer reaches; those places are seamless, so the undergrowth fits square by
  square as the trees do. The trees are worked once per square (per job) for all the layers and species that name them, and a
  `squareJob()` of the undergrowth works their rows first, under the same deadline. An undergrowth may
  follow another undergrowth; a scatter cannot follow itself, since it exists only once its options are
  read.

### Squares, steps and a free spot

- **`placesOfSquare(col, row, size)`** is `placesWithin()` of the square `col`, `row` of a grid of
  `size`, from `col · size` to `(col + 1) · size` on both axes. A square answered on its own fits its
  neighbours, so a field planted square by square as the camera comes shows no seam.
- **`squareJob(col, row, size)`** is the same work in steps, for a square whose places cost more than a
  frame — a grass at a spacing below 1 tests tens of thousands of candidates in a square of 120 units.
  `job.step(deadline)` works grid row by grid row — first the rows of the places that an `avoid` or an
  `around` reads from another scatter, then its own —, reads `performance.now()` after each and returns once
  a read is at or past `deadline`, so it works past its deadline by one row at most; it works at least
  one row per call and answers `true` when the job is done. `job.places` holds the places then — those
  of `placesOfSquare()`, bit for bit — and an empty list before; `job.done` tells which. A job comes
  from `squareJob()` alone. It holds its grid only from its first `step()` to its end — made on the first
  step, let go once the job is done or a step threw —, so a queue of jobs holds no grid but the one it
  works on.
- **Under a map.** A page whose field grows under a `Map2D` hands the scatter to `FieldSquares` as
  `{scatter}`, which drives `squareJob()` itself under a shared budget (see "Endless fields:
  `FieldSquares`"); the hand loop below stays for a page without one.
- **Off the main thread.** A page that wants the work out of its frames altogether builds its `Scatter`
  in a worker and posts the places back: a place is a plain object of numbers and a string.

The squares around the camera, four milliseconds of every frame for the scatter, each square planted
in the frame its job is done:

```ts check
import type {ImpostorField, Scatter, ScatterJob, ScatterPlace} from '@spearwolf/twopoint5d';

// the scatter and the field of the forest above
declare const trees: Scatter;
declare const forest: ImpostorField;

const SQUARE = 120;
const BUDGET = 4; // milliseconds of every frame

// five by five squares around the origin, worked one after another
const pending: ScatterJob[] = [];
for (let row = -2; row <= 2; row++) {
  for (let col = -2; col <= 2; col++) pending.push(trees.squareJob(col, row, SQUARE));
}

function plantSquare(places: readonly ScatterPlace[]) {
  for (const name of ['oak', 'fir', 'birch']) forest.plant(name, places.filter((place) => place.species === name));
}

// called once per frame from the frame loop, before forest.update()
export function scatterSome() {
  const deadline = performance.now() + BUDGET;
  while (pending.length > 0 && performance.now() < deadline) {
    const job = pending[0]!;
    if (!job.step(deadline)) break; // the budget is spent: on with this job in the next frame
    plantSquare(job.places);
    pending.shift();
  }
}
```

**`findPlace(x, z, radius, isFree)`** answers a place within `radius` of `(x, z)` where the density
and the layers let one stand and `isFree(x, z, spacing)` agrees, or `undefined`: a tree moved to a free
spot, a new one planted by hand. The places an `avoid` or an `around` reads it asks of their scatter's
`placesWithin()`, once per call. It tries the candidates of the grid around the point, nearest first, a
tie by cell — z, then x —, so the same call answers the same place, and builds the place as
`placesWithin()` builds it. It does not thin: what stands already is for `isFree` to judge, and `spacing` is the spacing at the
candidate, what `spacingAt()` answers there. A field's `forEachWithin()` asks the field:

```ts check
import type {ImpostorField, Scatter} from '@spearwolf/twopoint5d';

// the scatter and the field of the forest above
declare const trees: Scatter;
declare const forest: ImpostorField;

// a tree planted by hand within 10 units of a click, where no tree stands within the spacing there
export function plantNear(x: number, z: number) {
  const place = trees.findPlace(x, z, 10, (px, pz, spacing) => {
    let free = true;
    forest.forEachWithin(px, pz, spacing, () => {
      free = false;
    });
    return free;
  });
  if (place !== undefined) forest.plant(place.species, [place]); // the species of the grove there
  return place;
}
```

### The options of a scatter and what is refused

`new Scatter(options)`:

| option | | default |
| --- | --- | --- |
| `seed` | a whole number: the same seed over the same ground answers the same places, and seeds equal modulo 2^32 answer the same places; required | — |
| `spacing` | `[densest, sparsest]`, the least distance between two places where the density is 1 and where it is 0; required | — |
| `density.scale` | the size of a feature of the noise, in units of the ground; required unless `fn` is given | — |
| `density.octaves` | the octaves of the noise | 3 |
| `density.clearings` | from 0 to 1: below it the density is 0, above it rises from 0 | 0 |
| `density.fn` | `(x, z, density) => density`, gets the density — 1 without `scale` — and answers the one that counts, from 0 to 1 | — |
| `groves.size` | how far apart the middles of two groves lie, about; required with `groves` | — |
| `groves.mix` | the width of the mixed band at the border of two groves | 0 |
| `groves.species` | `{name: weight}`: one species per grove, drawn by weight | — |
| `species` | `{name: weight}`: a species per place, drawn by weight, where there are no groves | — |
| species entry | in `species` and `groves.species` a weight is a number or `{weight, under?, avoid?, around?}`: the layers of an entry replace the scatter's layer of the same name for this species — its own `under` in the stand test of its candidates, while `densityAt()` and `spacingAt()` keep the scatter's | — |
| `under` | `{scatter, shade}`, `shade` from −1 to 1: the density becomes `min(1, density · (1 − shade · the density of scatter))` — undergrowth thins under dense trees, a negative `shade` thickens it | — |
| `avoid` | `{scatter, radius}`: no place closer than `radius` to a place of `scatter`, in units of the ground whatever the scale of that place | — |
| `around` | `{scatter, from, to, weight}`: where a place of `scatter` lies from `from` to `to` away, both included, `weight` is added to the density a candidate stands by, up to 1 and once however many lie in reach | — |
| `scale.range` | `[smallest, largest]`, the scale of a place; required with `scale` | `[1, 1]` without `scale` |
| `scale.byAge` | the old trees of a grove large, the young ones small; needs `groves` | `false` |
| `heightAt` | `(x, z) => y`, the `y` of a place | `y` 0 |

`densityAt()` and `spacingAt()` include the scatter's own `under` — it is a field, read at a point — and
not `avoid`, `around` or the layers of a species, which read places or a species; the spacing of a place
is always that of `spacingAt()`. `avoid` and `around` read the places of their scatter around the
rectangle asked, and those are seamless, so the undergrowth is seamless across squares as well.

The species stand in exactly one place: in `groves.species` or in `species`. Without `density` the ground
is even, without `groves` there is one mix of species everywhere — a plain scatter with a least distance.

What is refused, and when:

- `new Scatter()`: options that are no object, a `spacing` or a `scale.range` that is not two numbers,
  a `density`, `groves` or `scale` that is no object, a `density` with neither `scale` nor `fn`, a
  `density.fn` or a `heightAt` that is no function, weights that are no object, species in
  `groves.species` and in `species` or in neither, a `scale.byAge` that is not `true` or `false`, and
  `scale.byAge` without groves, an `under`, `avoid` or `around` that is no object — of the scatter or of
  a species — and a `scatter` in them that is no `Scatter`, with a `TypeError`; with a `RangeError` an
  `under.shade` outside −1 to 1, an `avoid.radius` or an `around.weight` that is no finite number above
  0, an `around.from` below 0 or not finite, an `around.to` that is not a finite number above `from`, a
  species entry that is neither a finite number above 0 nor an object with such a `weight`, a
  `seed` that is no whole number, a value of `spacing` or `scale.range` that is no finite number above 0
  or a first one larger than the second, a `density.scale` or `groves.size` that is no finite number
  above 0, a `groves.mix` that is no finite number of 0 or more, `octaves` that are no whole number of 1
  or more, `clearings` outside 0 to 1, a weight that is no finite number above 0, and weights that name
  no species. `octaves` and `clearings` are checked beside a `density.fn` without `scale` as well.
- `placesWithin()`: a coordinate that is no finite number and a rectangle whose end lies before its
  start, with a `RangeError`. A rectangle of no width answers an empty list.
- `placesOfSquare()` and `squareJob()`: a `col` or a `row` that is no whole number and a `size` that is
  no finite number above 0, with a `RangeError`.
- `findPlace()`: an `x` or a `z` that is no finite number and a `radius` that is no finite number above
  0, with a `RangeError`; an `isFree` that is no function, with a `TypeError`.
- `ScatterJob#step()`: a `deadline` that is no number or `NaN`, with a `TypeError` — `Infinity` finishes
  the job in one call —; and every step after one that threw, with an `Error`:
  `ScatterJob#step(): the job threw in an earlier step and cannot go on — start a new squareJob()`.
- **What the page's own functions answer**, nothing clamped: a `density.fn` answer that is no number from
  0 to 1 throws `Scatter: density.fn must answer a number from 0 to 1, got …` out of every call that reads
  the density, and a `heightAt` answer that is no finite number `Scatter: heightAt must answer a finite
  number, got …` out of every call that builds a place, both `RangeError`s.

### What a scatter does not do

- **A count of places, a boundary of the area.** A forest has a density, not a number: a page that wants
  a disc or a count masks the density through `density.fn`, or takes what a rectangle answers.
- **Paths, rivers, roads.** There is no vocabulary of shapes: a page multiplies a mask of its own into the
  density through `density.fn`.
- **Slopes and altitude.** A scatter knows no hills by itself: hand it the height function of the ground as
  `heightAt`, the one a [`Terrain`](open-world.md#a-ground-with-hills-terrain-and-terrainmesh) takes, and keep
  trees off steep slopes and high places in `density.fn`.

`density.fn` is read at a point and nowhere else, so a function of `x`, `z` and the density alone keeps
the squares seamless. A wood within a disc of 200 units that thins out over its last 40, a path 6 units
wide through it:

```ts check
import {Scatter} from '@spearwolf/twopoint5d';

const wood = new Scatter({
  seed: 3,
  density: {
    scale: 120,
    fn: (x, z, density) => {
      const rim = Math.min(1, Math.max(0, (200 - Math.hypot(x, z)) / 40)); // 1 inside 160, 0 beyond 200
      const path = Math.abs(z) < 3 ? 0 : 1; // the path along z = 0
      return density * rim * path;
    },
  },
  species: {pine: 1},
  spacing: [4, 10],
});

const places = wood.placesWithin(-200, -200, 200, 200);
```

## Endless fields: `FieldSquares`

A field without an end grows around the camera and frees what lies behind, every layer in step.
`FieldSquares` is the factory of a `Map2D` that does it: the map decides which squares of the ground
exist — those its visibilitor hands in around the camera —, and the factory plants each square into a
`SpriteField` or an `ImpostorField` from a function of yours, `(col, row) => places`, and frees the
objects of the squares the map takes back. A `PlantingBudget` decides when: planting costs time, so the
squares are planted within a few milliseconds of every frame, nearest first.

### An endless forest around the camera

Oaks and firs out to about 700 units around the camera, and a meadow of grass out to 200, each layer
in a window of its own, both planted under one budget of 3 ms a frame:

```ts check
import {
  type Display,
  FieldSquares,
  ImpostorField,
  type ImpostorSheet,
  PlantingBudget,
  type Scatter,
  type SpriteField,
  SquareWindow,
} from '@spearwolf/twopoint5d';
import type {Object3D, PerspectiveCamera, Scene} from 'three/webgpu';

declare const display: Display;
declare const scene: Scene;
declare const camera: PerspectiveCamera;
// the sheets and models of the two species, and a meadow of grass tufts
declare const oak: {sheet: ImpostorSheet; parts: Object3D};
declare const fir: {sheet: ImpostorSheet; parts: Object3D};
declare const grass: SpriteField<object>;
// the Scatter of "A forest that grows in groves", and its undergrowth of grass and flowers
declare const trees: Scatter;
declare const undergrowth: Scatter;

const forest = new ImpostorField({chunkSize: 100, nearLimit: 150});
forest.addSpecies('oak', oak);
forest.addSpecies('fir', fir);
scene.add(forest, grass);

const budget = new PlantingBudget(3); // 3 ms of every frame, shared by both layers

// a square of a window is a square of its field: trees out to about 700 units, grass out to about 200
const woods = new SquareWindow(new FieldSquares(forest, {scatter: trees}, {budget}), {tileSize: forest.chunkSize, view: 1400});
const meadow = new SquareWindow(
  new FieldSquares(grass, {scatter: undergrowth, species: ['grass', 'flower']}, {budget}),
  {tileSize: grass.chunkSize, view: 400},
);

display.onRenderFrame(({renderer, deltaTime}) => {
  // the windows around the camera, in the local space of the fields
  const {x, z} = camera.position;
  woods.follow(x, z);
  meadow.follow(x, z);
  budget.update(deltaTime); // plants what the windows handed in, within 3 ms
  forest.update(camera, renderer);
  grass.update();
  renderer.render(scene, camera);
});
```

- **A `SquareWindow` is a `Map2D`** with a `RectangularVisibilityArea` and a `Map2DTileRenderer`, and `map` hands it out. What
  follows holds for a map you build yourself as well, for a `CameraBasedVisibility`, say.
- **The grid is the field's.** `tileWidth` and `tileHeight` of the map are the field's `chunkSize`, and
  `xOffset` and `yOffset` stay 0, so that a cell of the map is a square of the field. `createTile()`
  refuses a tile of another size; the offsets do not show in the tiles, and nothing checks them.
- **The field stays where you put it.** The factory puts nothing into the node of its renderer, so the
  map draws nothing of its own and need not be in the scene. The places are in the local space of the
  field. Under a `RectangularVisibilityArea`, the map's `centerX` and `centerY` are the camera's `x` and
  `z` in that space — for a field at the origin of the scene, the camera's position —, since the
  rectangle is laid out around them. Under `CameraBasedVisibility` with `lookAtCenter = false`, its
  default, leave them at 0: the camera's own position already drives which squares are handed in, and
  the camera fed into `centerX` and `centerY` would scroll the ground with the camera, on top of its own
  motion.
- **A rectangle around the camera.** With a `RectangularVisibilityArea` the field stands all around the
  camera, and turning it plants nothing: the chunks out of view are culled as always. The squares at the
  camera are planted first, those at the rim last, so a rectangle a square or two larger than the reach
  you want keeps the rim, where squares come and go, out of sight. `CameraBasedVisibility` reaches to the
  horizon but frees what lies behind the camera, to plant it again when the camera turns, and wants the
  focus set to the camera every frame (see "Nearest first" below).
- **A freed square is gone.** Once the map takes a square back, its objects are freed, and what you
  wrote to them with it: the square comes back as your function plants it. A handle of a freed square
  says so, `handle.alive` is `false`, and `onFree(handle)` is called with every object of the square before the first is
  freed, so a page that keeps handles lets go of them there. One it holds on to keeps the last values of its whole chunk in
  memory, not only its own.
- **Objects planted outside are left alone.** The field may hold objects you planted with `plant()`
  besides the map's; `FieldSquares` frees only what it planted, and an object goes with the square it
  was planted for, wherever you moved it since.

### The time budget and the order of the squares

Working out the places of a square and planting them costs time, and a map hands in a whole rectangle
of squares at once when it starts. So `createTile()` only takes note of a square and answers it at once;
the planting happens in `budget.update(delta)`, once per frame, after `map.update()` and before the
fields' `update()`.

- **A step at a time.** The budget opens its `ms` for the frame, and each factory works in steps — one
  call of your function of places, one `step()` of a `Scatter`'s job, or one square planted —, reading
  `performance.now()` before each. A frame never works past the budget by more than one step; places
  worked out once the time is up are planted at the start of the next frame, not asked for again.
- **A `Scatter` square is worked row by row.** With `{scatter}` in place of a function, the factory
  starts `scatter.squareJob()` for a square and steps it until the first grid row past the deadline,
  going on in the next frame; the square is planted once its places are whole. A started job keeps its
  turn until its square is planted, so a factory holds one job at a time, and a square the map takes
  back mid-job drops it. Two fields of one scatter each work its squares: the places are not shared
  between factories.
- **Nearest first.** A factory plants the pending square whose middle lies nearest to the middle of all
  the squares it holds — under a rectangle around the camera, the camera's own square, then the ring
  around it, and so on outwards; the rectangle needs nothing more. Under `CameraBasedVisibility` the
  squares held reach from the camera towards the horizon, so their middle lies out in the view; there
  call `squares.setFocus(camera.position.x, camera.position.z)` every frame, before
  `budget.update(delta)`: while a focus is set, the pending square nearest to it is planted first, and
  a `replant()` without `from` dissolves out from it. The call allocates nothing; `clearFocus()` goes
  back to the middle of the squares held.
- **One budget for several maps.** Factories handed the same `PlantingBudget` share its milliseconds,
  whichever map they serve, and take turns going first, one further each frame, so the forest does not
  starve the grass. The houses, lamps and colliders between the plants join in the same way: hand the
  budget to an [`ObjectSquares`](open-world.md#things-in-an-endless-world-objectsquares). A factory handed
  no budget works under one of its own of 3 ms, `squares.budget`,
  and that one's `update()` is yours to call.
- **The ground shares it as well.** A
  [`Terrain`](open-world.md#a-ground-with-hills-terrain-and-terrainmesh) handed the budget works its hills out
  under it, in turns with the fields.
- **Work of your own takes its turn too.** What a page works out bit by bit beside the plants — a
  path-finding, the mesh of a town — joins the budget with `budget.join(work)` instead of keeping a clock
  of its own on top: `work.step(deadline)` does one short step and is called while `work.settled` is
  `false` and the milliseconds last, in turns with the factories. `budget.leave(work)` takes it out.
- **`ms` may be set between frames.** A page plants fast behind a loading screen —
  `budget.ms = 12` — and slows down once the field stands — `budget.ms = 3`; the next `update()` reads
  it, and a value that is no finite number above 0 is refused, `ms` keeping what it held.
- **`settled` tells when the field stands.** `budget.settled` is `true` when no factory that shares the
  budget holds a square handed in and not planted — pending, its places waiting, its `Scatter` job
  running — nor a dissolve running, a grow-in or a replant. A square whose places failed counts as
  settled, and a disposed factory has left the budget. A work that joined counts by its own `settled`.
  Read it after `budget.update(delta)`.
- **Freeing is not budgeted.** The map takes a square back in `map.update()`, and its objects are freed
  in that call. A square that fills its chunk alone goes in one piece: a row of ten squares of 1500
  sprites takes 1.5 ms (Node on a desktop), a quarter of what planting them took. One that shares its
  chunk — with sprites you planted into the field yourself, or with another `FieldSquares` over the
  same field — is freed sprite by sprite, which takes several times as long. Give each `FieldSquares`
  a field of its own, and put what you plant by hand into another one.

A work of the page beside the fields, a flood of distances over a grid of streets, 200 cells a step:

```ts check
import {type BudgetWork, type PlantingBudget} from '@spearwolf/twopoint5d';

declare const budget: PlantingBudget; // the one the FieldSquares of the scene share
declare const streets: {neighbours(cell: number): number[]; exit: number; count: number};

const steps = new Int32Array(streets.count).fill(-1);
steps[streets.exit] = 0;
const queue = [streets.exit];
let next = 0;

const flood: BudgetWork = {
  step() {
    for (const end = Math.min(queue.length, next + 200); next < end; next++) {
      const cell = queue[next]!;
      for (const neighbour of streets.neighbours(cell)) {
        if (steps[neighbour] !== -1) continue;
        steps[neighbour] = steps[cell]! + 1;
        queue.push(neighbour);
      }
    }
  },
  get settled() {
    return next === queue.length;
  },
};
budget.join(flood); // budget.update(delta), once per frame, does the rest
```

### Growing in and replanting

A square that pops into the field is a square the camera notices. Where the kind of the field lists
`Dissolve`, `growIn` lets each new object dissolve in, and `replant()` swaps the whole field for new
places — a new seed, another scatter — by dissolving the old one out from a point and the new one in:

```ts check
import {Dissolve, FieldSquares, ImpostorField, Scatter, type ScatterOptions, type SpriteField} from '@spearwolf/twopoint5d';
import type {PerspectiveCamera} from 'three/webgpu';

declare const camera: PerspectiveCamera;
declare const button: HTMLButtonElement;
// a meadow whose sprite kind lists Dissolve, and the options of the two scatters
declare const grass: SpriteField<object>;
declare const treeOptions: ScatterOptions;
declare const grassOptions: ScatterOptions;

const forest = new ImpostorField({features: [Dissolve], chunkSize: 100, nearLimit: 150});
// addSpecies() and the maps as in "An endless forest around the camera"
const woods = new Scatter(treeOptions);

// each new tree dissolves in over 1.5 seconds, each new tuft over 1
const trees = new FieldSquares(forest, {scatter: woods}, {growIn: 1.5});
const grasses = new FieldSquares(
  grass,
  {scatter: new Scatter({...grassOptions, under: {scatter: woods, shade: 0.9}})},
  {budget: trees.budget, growIn: 1},
);

let next = treeOptions.seed;
button.addEventListener('click', () => {
  next++;
  const newWoods = new Scatter({...treeOptions, seed: next});
  // the old field dissolves out from the camera outwards over 3 seconds, the new one in behind it
  const from = {x: camera.position.x, z: camera.position.z};
  trees.replant({scatter: newWoods}, {seconds: 3, from, reach: 160});
  grasses.replant(
    {scatter: new Scatter({...grassOptions, seed: next, under: {scatter: newWoods, shade: 0.9}})},
    {seconds: 3, from, reach: 160},
  );
});
```

- **`growIn` dissolves a new object in.** Each object a square plants starts at `dissolve` 1, written
  before `init`, and runs down to 0 over `growIn` seconds, whatever `init` wrote to `dissolve`. The
  frame that plants it leaves it at 1; each `budget.update(delta)` after lowers it by `delta / growIn`.
  A `growIn` of 0 dissolves nothing in. A `growIn` on a kind without `Dissolve` is refused, since there
  would be nothing to see.
- **`replant(places, {seconds, from?, reach?})` swaps the places.** `places` takes the forms of the
  constructor's. Each object dissolves from where its `dissolve` stands to 1 over half of `seconds`,
  after a delay of up to the other half by its distance from `from` — a point in the local space of the
  field, by default the focus of `setFocus()` while one is set, else the middle of the squares held,
  which under a rectangle around the camera is the camera's square —, so the old field dissolves
  outwards from it. A square whose last object is gone is freed, `onFree` first, and planted anew from
  the new places under the budget, dissolving in over `growIn`, or over half of `seconds` without it. A
  factory built from `{scatter}` is replanted from a `{scatter}`, since its `init` is handed a
  `ScatterPlace`, and refuses a function; one built from a function may be replanted from either.
- **`reach` staggers alike.** The delay is half of `seconds` times `min(1, d / reach)`, `d` the
  distance of an object from `from`: an object `reach` away or farther waits the whole half. Without
  it `reach` is the farthest object of the squares held, so layers of different extent — trees out to
  750, grass to 210 — stagger alike only with one `reach` handed to each, and a flower does not leave
  long after the tree beside it. A `reach` that is no finite number above 0 is refused.
- **At once without `Dissolve`.** On a kind without `Dissolve`, and with `seconds` 0, `replant()` frees
  every square at once, and the budget plants the new places from its next `update()` on.
- **Nothing old is planted after a replant.** Squares not planted yet and a started `Scatter` job are
  planted from the new places, and a square whose places failed is tried again with them. A replant
  during a replant lets the objects already dissolving out finish their run, from where they are; every
  square ends with the newest places.
- **What you wrote to an object goes with it.** Values you wrote to an old object are gone with it; the
  new objects get only what their places and `init` give them. A page that keeps handles lets go of the
  old ones in `onFree`.
- **A dissolve costs a write per object and frame.** `budget.update(delta)` advances every running
  dissolve before it plants, outside its milliseconds: one write of `dissolve` per object growing in or
  dissolving out, and none once they are done.

### The options of the squares and what is refused

`new FieldSquares(field, places, options)`:

| option | | default |
| --- | --- | --- |
| `field` | a `SpriteField` or an `ImpostorField`; it stays yours | — |
| `places` | `(col, row) => places`: the places of the square from `col · chunkSize` to `(col + 1) · chunkSize` on X and from `row · chunkSize` to `(row + 1) · chunkSize` on Z, in the local space of the field; a place of an `ImpostorField` names its `species`. Or `{scatter, species?}`: the places of a `Scatter` worked in steps, `species` a list of names that keeps the places of those species, and `init` handed the `ScatterPlace`. The `yaw` and the `scale` of each place are those the objects of an `ImpostorField` stand with; a `SpriteField` has neither, so its `init` reads them | — |
| `budget` | the `PlantingBudget` shared with other factories | one of its own of 3 ms |
| `init` | `(handle, place) => void`, called with each object planted and its place, in the order of the places of its square | — |
| `onFree` | `(handle) => void`, called with each object before it is freed, while its handle is alive | — |
| `growIn` | the seconds a new object dissolves in over, its `dissolve` set to 1 before `init`; the kind of the field lists `Dissolve` | no grow-in |

`squares.replant(places, {seconds, from?, reach?})`:

| option | | default |
| --- | --- | --- |
| `places` | the new places, in the forms of the constructor's; a `{scatter}` where the constructor was handed one | — |
| `seconds` | the seconds of the swap: each object dissolves out over half of them, after a delay of up to the other half by its distance from `from`; 0 swaps at once | — |
| `from` | `{x, z}`, the point the old field dissolves out from, in the local space of the field | the focus of `setFocus()`, else the middle of the squares held |
| `reach` | the distance from `from` at which an object waits the whole delay; the delay grows with the distance up to it | the farthest object of the squares held |

The point the squares are planted from:

| member | |
| --- | --- |
| `squares.setFocus(x, z)` | a point in the local space of the field, `x` and `z` on the ground: the pending square nearest to it is planted first, and a `replant()` without `from` dissolves out from it; allocates nothing, so a page calls it every frame with the camera's `x` and `z` |
| `squares.clearFocus()` | back to the middle of the squares held, the default |

The budget:

| member | |
| --- | --- |
| `budget.ms` | the milliseconds of a frame's planting; set it between frames, the next `update()` reads it |
| `budget.settled` | `true` when no square handed in waits for its plant, no dissolve runs and every work that joined is settled; read it after `update()` |
| `budget.join(work)` | steps a work of your own, `{step(deadline), settled}`, in turns with the factories; one that joined already keeps its place |
| `budget.leave(work)` | takes it out; does nothing for a work that did not join |

The places of an `ImpostorField` are planted species by species. A place outside its square is planted
where it says and freed with the square it was planted for.

What is refused, and when:

| call | refused | error |
| --- | --- | --- |
| `new FieldSquares()` | a field that is no `SpriteField` or `ImpostorField`, `places` that are no function or `{scatter}`, a `scatter` that is no `Scatter`, `species` that are no list of one or more names, options that are no object, a `budget` that is no `PlantingBudget`, an `init` or `onFree` that is no function | `TypeError` |
| `new FieldSquares()` | a `growIn` on a kind without `Dissolve` | `TypeError` |
| `new FieldSquares()` | a `growIn` that is no finite number of 0 or more | `RangeError` |
| `new FieldSquares()` | a disposed field | `Error` |
| `createTile()` | a tile whose width or height is not the field's `chunkSize`; nothing is noted | `RangeError` |
| `new PlantingBudget()`, `PlantingBudget#ms` | an `ms` that is no finite number above 0; `ms` keeps its value | `RangeError` |
| `PlantingBudget#update()` | `seconds` that are no finite number of 0 or more, before anything is planted | `RangeError` |
| `PlantingBudget#join()` | a work without a `step()` or without a `settled` of `true` or `false` | `TypeError` |
| `PlantingBudget#update()` | what the `step()` of a work throws, once the frame's other work is done; that work gets no further step in the frame | as thrown |
| `PlantingBudget#update()` | an answer of `places` that is no list | `TypeError` |
| `PlantingBudget#update()` | a place of an `ImpostorField` that names no species | `TypeError` |
| `PlantingBudget#update()` | a place of a species the field has not, listing those it has | `Error` |
| `PlantingBudget#update()` | what `places`, a step of the `Scatter`, the field's `plant()` and `init` throw, in their words | as thrown |
| `replant()` | `places` the constructor refuses, a function for a factory built from `{scatter}`, options that are no object, a `from` that is no object; nothing changes | `TypeError` |
| `replant()` | `seconds` that are no finite number of 0 or more, a `from.x` or `from.z` that is not finite, a `reach` that is no finite number above 0; nothing changes | `RangeError` |
| `replant()` | a call after `dispose()` | `Error` |
| `setFocus()` | an `x` or a `z` that is not finite; the focus stays as it was | `RangeError` |
| `PlantingBudget#update()` | what `onFree` throws for a square freed after its replant, once the frame's other work is done | as thrown |
| `destroyTile()`, `dispose()`, `replant()` | what `onFree` throws, once every object is freed | as thrown |

The errors of a frame's work come out of `PlantingBudget#update()` once the frame's other squares are
done, several as an `AggregateError`. Every place of a square is checked before any is planted, and a
square whose places fail stays empty until the map hands it in anew; one whose `init` threw stays
planted.

`dispose()` frees every object the factory planted, `onFree` first, drops the squares not planted yet
and the dissolves running, and leaves its budget; the field and the budget stay yours. Afterwards
`createTile()` answers `undefined`, `destroyTile()`, `updateTile()`, `update()`, `setFocus()`,
`clearFocus()` and a second `dispose()` do nothing, and `replant()` throws. A field disposed under its
squares plants nothing more, and its handles are dead, which the free and the dissolves pass over.
`PlantingBudget` holds nothing to release and has no `dispose()`.

## Shadows on the ground: `GroundShadowMap`

The shadows of your impostors on the ground and on everything standing low on it. With `shadow: true`, a tree
of an `ImpostorField` throws the shadow of its impostor onto the ground by itself, but the ground, the grass
at its foot and the folk walking under it cannot read that shadow. `GroundShadowMap` draws the shadows
of every object of an added field, the near ones included, and of meshes of your own flattened along the
sun, into three maps seen from straight above — near the camera, around it and over the whole ground —
and answers `shadeAt(xz)`, a number from 0 in the sun to 1 in shadow, to any material and to the feature
`groundShade()`; on hills `shadeAtPoint(position)` does. The maps draw only in the frames in which
something they show changed or moves.

### A forest that shadows its ground and its grass

A forest of impostors, a meadow of grass and a ground of plain material, all in the shadow of the same
sun:

```ts check
import {
  AxisBillboardPlacement,
  bakeImpostor,
  defineSprite,
  groundShade,
  GroundShadowMap,
  ImpostorField,
  InstancePosition,
  QuadBase,
  QuadSize,
  SpriteField,
  TextureColor,
  TextureFactory,
  wave,
} from '@spearwolf/twopoint5d';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {mix, mul, positionWorld} from 'three/tsl';
import {
  Color,
  HemisphereLight,
  Mesh,
  MeshStandardNodeMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  Vector3,
  WebGPURenderer,
} from 'three/webgpu';

const renderer = new WebGPURenderer({canvas: document.querySelector('canvas')!, antialias: true});
await renderer.init();
const scene = new Scene();
scene.background = new Color('#cfe0e8');
scene.add(new HemisphereLight('#fff6e0', '#4a5a3a', 2));
const camera = new PerspectiveCamera(50, 16 / 9, 0.5, 1500);

// the map: the half of the side of each of its three squares, in units of the scene
const shadows = new GroundShadowMap({nearHalf: 16, middleHalf: 192, farHalf: 1024});
shadows.setSun(new Vector3(-0.4, 1, -0.3)); // towards the sun; this is the default

// the forest: impostors of a tree baked from a model
const models = await new GLTFLoader().loadAsync('/assets/forest.glb');
const oak = models.scene.getObjectByName('oak')!;
const forest = new ImpostorField({chunkSize: 100, nearLimit: 100});
scene.add(forest);
forest.addSpecies('oak', {sheet: await bakeImpostor(renderer, oak), parts: oak});
forest.plant(
  'oak',
  Array.from({length: 600}, () => ({x: (Math.random() - 0.5) * 800, y: 0, z: (Math.random() - 0.5) * 800})),
);
shadows.add(forest); // its objects cast into every map from the next update() on

// the meadow: a grass that takes the shadow at the foot of each tuft
const Grass = defineSprite({
  base: QuadBase,
  features: [InstancePosition, AxisBillboardPlacement, QuadSize, TextureColor, wave({weight: 'top'}), groundShade(shadows)],
});
const factory = new TextureFactory(renderer, ['linear', 'mipmaps', 'srgb']);
const meadow = new SpriteField(Grass, {
  chunkSize: 50,
  extent: 1.6,
  baseArgs: [0.5, 0.5, 0, 0.5],
  textures: {colorMap: await factory.loadAsync('/assets/tuft.png')},
  alphaTest: 0.5,
});
scene.add(meadow);
meadow.plant(
  Array.from({length: 20_000}, () => ({x: (Math.random() - 0.5) * 400, y: 0, z: (Math.random() - 0.5) * 400})),
  (tuft) => tuft.setSize(0.8, 1),
);

// the ground: a plain material that reads the map itself
const ground = new MeshStandardNodeMaterial({color: '#9a9a62'});
ground.colorNode = mix(ground.color, new Color('#2a3a22'), mul(shadows.shadeAt(positionWorld.xz), 0.5));
scene.add(new Mesh(new PlaneGeometry(2000, 2000).rotateX(-Math.PI / 2), ground));

renderer.setAnimationLoop((now) => {
  const angle = now * 0.00005;
  camera.position.set(Math.sin(angle) * 120, 6, Math.cos(angle) * 120);
  camera.lookAt(0, 0, 0);
  forest.update(camera, renderer); // the fields first: the map reads what they report
  meadow.update();
  shadows.update(camera, renderer); // draws the maps that need it, then hands the renderer back
  renderer.render(scene, camera);
});
```

- **Three maps, one reader.** The near map follows the camera sharp and fades into the middle map,
  which fades into the far map over the whole ground; `shadeAt()` mixes the three, so a ground never
  shows a seam. The sections below say what each draws and when.
- **The sun.** `setSun()` takes the direction towards the sun and normalizes it. By default it is
  `normalize(-0.4, 1, -0.3)`, the default `shadowLight` of `PlanarShadow`; a field whose `shadowLight`
  holds the same direction throws the same shadow as the map. A ground reads `shadeAt()` *or* the field
  draws `shadow: true`, not both, or the ground darkens twice; the grass's `groundShade()` matches either
  when the sun has the same direction.
- **The ground is the plane y = 0.** Impostors, grass and figures stand on it here. A ground at any other
  height, hills and roofs among them, takes two changes: see [Shadows on hills and
  roofs](#shadows-on-hills-and-roofs).

### An endless field and meshes of your own

The far map covers the square of half `farHalf` about the origin and never moves: right for a field
planted once over a ground of known size. A field planted square by square as the camera travels has no
such square, and `endless: true` lets the far map follow the camera as the middle map does:

```ts check
import {GroundShadowMap} from '@spearwolf/twopoint5d';

const shade = new GroundShadowMap({nearHalf: 16, middleHalf: 192, farHalf: 2048, endless: true});
```

A mesh of your own — a well, a hut, a dish — casts into the same maps. `addMesh()` takes it, flattened
onto the ground along the sun at its world matrix, and `removeMesh()` takes it out again:

```ts check
import type {GroundShadowMap} from '@spearwolf/twopoint5d';
import {type BufferGeometry, Mesh, type MeshStandardNodeMaterial, type Scene} from 'three/webgpu';

declare const scene: Scene;
declare const shade: GroundShadowMap;
declare const wellGeometry: BufferGeometry;
declare const wellMaterial: MeshStandardNodeMaterial;

const well = new Mesh(wellGeometry, wellMaterial);
scene.add(well);
shade.addMesh(well); // it casts from the next update() on, which draws the maps that show its shadow

well.position.x = 12; // the map reads the world matrix in every update() and draws the maps that show the shadow
shade.removeMesh(well);
```

- **A plain `Mesh` only.** The map flattens one geometry at one world matrix; an `InstancedMesh`, a
  `BatchedMesh` and a `SkinnedMesh` are refused, since their instances, batches and bones are not that.
- **A figure with bones** casts by its poses: work each out once, before the start, as a geometry of its own
  through `SkinnedMesh#getVertexAttribute('position', i, target)`, which answers a vertex as the bones hold it,
  draw a plain `Mesh` instead and give it the geometry of the pose of the moment. The map follows. Every pose
  draws the maps that show the figure, as a moved mesh does. The lookbook demo `long-shadows` walks that way
  (`poses.ts`), sixteen drawings to a turn of the walk.
- **Only where it reaches.** A map leaves out a mesh whose shadow lies beyond it, by the `boundingSphere` of its
  geometry: a hundred pylons over a wide land cost the near map only those around the camera. Call
  `computeBoundingSphere()` after you wrote into the positions, as for any mesh of three.js: the next `update()`
  takes a sphere that changed as it takes a moved mesh. Or set `frustumCulled = false` to have it drawn into
  every map.
- **What a figure beside the camera costs.** Each frame in which it moves draws the near map, with all that
  stands around the camera in it. The middle map is drawn with each step the near map takes after the camera,
  the far map with each step of the middle one. A mesh farther off draws the map that shows it there, near
  the rim of one the next one out as well.
- **Its silhouette, whatever its look.** The shadow is the geometry laid flat, drawn in white: the
  material, its transparent parts and the mesh's `visible` play no part. A mesh casts while it is added.
- **Still yours.** The map draws a proxy of its own over your geometry; the mesh, its geometry and its
  material stay yours, and `dispose()` of the map leaves them as they are. A geometry you give the mesh
  later is followed in the next `update()`, which draws the maps a moved mesh draws. Adding a mesh
  twice adds it once; removing one not added does nothing.

### Shadows on hills and roofs

The map holds every shadow as it lies on the plane y = 0. A ground at another height finds its shadow
there as well, shifted along the sun by that height. Two changes do it:

```ts check
import {GroundShadowMap, type ImpostorField} from '@spearwolf/twopoint5d';
import {mix, mul, positionWorld} from 'three/tsl';
import {Color, type Mesh, MeshStandardNodeMaterial, Vector3} from 'three/webgpu';

declare const heightAt: (x: number, z: number) => number; // the height of your ground
declare const trees: ImpostorField; // planted at y = heightAt(x, z)
declare const pylon: Mesh; // standing at heightAt(x, z)

// 1. the map is told how high its ground lies
const shadows = new GroundShadowMap({nearHalf: 48, middleHalf: 210, farHalf: 720, endless: true, heightAt});
shadows.setSun(new Vector3(-0.8, 0.6, -0.3));
shadows.add(trees);
shadows.addMesh(pylon);

// 2. the ground reads it with its whole position
const ground = new MeshStandardNodeMaterial({color: '#8a8a72'});
ground.colorNode = mix(ground.color, new Color('#2a3038'), mul(shadows.shadeAtPoint(positionWorld), 0.6));
```

[Shadows that follow the slope](open-world.md#shadows-that-follow-the-slope) is a whole page of it.

- **`heightAt`** is any function of the page that answers the height of the ground at a place, the one a
  [`Scatter`](#natural-scattering-scatter) takes. `update()` asks it for the place under the camera, once a
  frame, and without `endless` once more for the origin; the maps lie around those places as the sun lays them
  onto y = 0.
- **`shadeAtPoint(position)`** takes a `vec3` in the world. `shadeAt(xz)` stays the reader of a ground at
  y = 0, and on a hill it finds the shadow beside its foot.
- **`groundShade(shadows)`** needs no change: on a map with `heightAt` it reads with the height of the foot. A
  figure that jumps takes the shadow that falls through the air where its foot is.
- **Every shadow lies on y = 0 of the world.** An added field may be moved, turned and lifted as a whole; without
  `heightAt` it casts onto the y = 0 of its own space.

A flat roof, a deck, a bridge — a level ground above y = 0 — is a hill with one height. Give each level a map of
its own and add only what stands on it:

```ts check
import {GroundShadowMap} from '@spearwolf/twopoint5d';
import {mix, mul, positionWorld} from 'three/tsl';
import {Color, type Mesh, MeshStandardNodeMaterial, type PerspectiveCamera, Vector3, type WebGPURenderer} from 'three/webgpu';

declare const camera: PerspectiveCamera;
declare const renderer: WebGPURenderer;
declare const vents: Mesh[]; // the vents, antennas and billboards on the roof, not the building under it

const ROOF = 64;
const onTheRoof = new GroundShadowMap({
  mapSize: 512,
  nearHalf: 12,
  middleHalf: 24,
  farHalf: 64, // farther than the camera ever stands from a place on the roof
  endless: true, // the maps lie around the camera, wherever in the city the roof is
  heightAt: () => ROOF,
});
onTheRoof.setSun(new Vector3(-0.6, 0.7, -0.4));
for (const vent of vents) onTheRoof.addMesh(vent);

const tar = new MeshStandardNodeMaterial({color: '#4a4d55'}); // the material of the roof
tar.colorNode = mix(tar.color, new Color('#14161f'), mul(onTheRoof.shadeAtPoint(positionWorld), 0.7));

// every frame, before the scene is drawn
onTheRoof.update(camera, renderer);
```

- **`endless: true` on a roof as well.** Without it the far map lies about the origin of the world, not about the
  roof, and a camera beside the roof leaves it without shadows.
- **Each map costs memory.** It holds three targets, the near one with four samples a texel: some 30 MB at the
  default `mapSize` of 2048, some 2 MB at 512, which is plenty for a roof.

What to know before you set the sun low or the land steep:

- **Too much shadow, never too little, on steep land.** The map knows on which ray of the sun a caster stands,
  not whether it stands before the ground or behind it. Where the land falls away from the sun more steeply
  than the sun stands, a tree in the valley shades the ridge above it as well. Counted at 42 000 places of
  rolling land with crowns on it: none under a sun 34° high, 0.2 % at 20°, 0.5 % at 10°; on waves of 40
  units with slopes up to 50° it was 10 % at 34°. Good for hills, dunes and streets, not for a canyon. A building
  added to the map of its own roof shades that roof whole, for the same reason.
- **What is sunk into the ground casts too**, towards the sun: the buried part of a wall, a wreck or a pylon
  darkens the ground on its sunny side as far as it is deep times the shift below. Stand a mesh no deeper than
  it needs, or hand `addMesh()` a mesh of its own that ends at the ground — it need not be in the scene.
- **Room for the relief.** A place higher or lower than the ground under the camera reads the map beside its
  middle, by the difference in height times the shift: in the next map out, which is coarser, and beyond the far
  map there is no shadow. So `farHalf` is the distance you want shadows at plus the relief times the shift:

  | sun above the horizon | shift for each unit of height, and the length of the shadow of a pole 1 high |
  | --- | --- |
  | 45° | 1 |
  | 34° | 1.5 |
  | 20° | 2.7 |
  | 10° | 5.7 |

- **The cost.** The reader does one multiplication and one subtraction more. The maps are drawn a little more often,
  because their middle moves faster than the camera where it climbs. Over 2 000 units of land with slopes up to
  30° the near map was drawn 333 times instead of 330 under a sun 34° high, 352 times at 20° and 446 times at 10°;
  the middle and the far map went along. In a still frame the map draws nothing and allocates nothing of its own. A
  `heightAt` too long for the JavaScript engine to inline costs the numbers handed to it and back, measured at 48
  bytes a frame with `endless` and 64 without.

### Crisp edges: shadows for a cel shader or in ink

A ground that mixes its colour by `shadeAt()` shows soft edges, and nobody sees the texels of the map. A look with hard
edges does: `step(0.5, shade)` draws every texel along the edge of a near shadow as a stair. Two things make the edge
hard and smooth. Read the map at a few places about a texel apart and take their mean, and cut that mean with
`smoothstep()` over the width of a pixel, `fwidth()`:

```ts check
import type {GroundShadowMap} from '@spearwolf/twopoint5d';
import {cameraPosition, clamp, distance, Fn, fwidth, max, mix, positionWorld, smoothstep, vec3} from 'three/tsl';
import {Color, MeshStandardNodeMaterial, type Node} from 'three/webgpu';

declare const shadows: GroundShadowMap; // new GroundShadowMap({mapSize, nearHalf, …})
const [mapSize, nearHalf] = [4096, 22];

const crispShade = Fn(() => {
  // the metres a texel of the near map covers, and a pixel of the screen far off
  const wide = max(distance(cameraPosition, positionWorld).mul(0.0011), (2.2 * nearHalf) / mapSize);
  const tap = (x: number, z: number) => shadows.shadeAtPoint(positionWorld.add(vec3(wide.mul(x), 0, wide.mul(z))));
  const shade = tap(0, 0).add(tap(1, 0.4)).add(tap(-0.4, 1)).add(tap(-1, -0.4)).add(tap(0.4, -1)).mul(0.2).toVar();
  const soft = clamp(fwidth(shade).mul(0.75), 0.04, 0.4);
  return smoothstep(soft.oneMinus().sub(0.5), soft.add(0.5), shade);
});

const ground = new MeshStandardNodeMaterial({color: '#e9dcc8'});
ground.colorNode = mix(ground.color, new Color('#191615'), crispShade() as unknown as Node<'float'>);
```

- **A texel of the near map** covers `2 · nearHalf / mapSize`: 1 cm for a `nearHalf` of 22 m at 4096. A smaller
  `nearHalf` sharpens what lies at the feet, a larger `mapSize` everything; the near map grows with the height of the
  camera, and its texels with it.
- **The impostors of a field** cast the outline of their sheet, whose texel is about `2 · radius / cellSize` across and, under a low
  sun, as many times longer as a pole's shadow is longer than the pole. The mean of five smooths that as well.
- **An edge that frays**, as a dry brush leaves it: move the place that is read, not the threshold. Add a noise of a few
  centimetres to `positionWorld.xz` before the taps, as the ground of the lookbook demo `long-shadows` does (`ink.ts`).
- **The price** is five readings of the three maps for each pixel of the ground.

### Grass, flowers and folk in the shadow: `groundShade()`

What stands low takes the shadow of the ground at its foot: `groundShade(shadows)` is a colour feature
that darkens a sprite or a model by `shadeAt()` at the foot of each instance, after the light. A grass
kind and the mesh kind of a figure take the same feature, on hills as well:

```ts check
import {
  defineMeshKind,
  defineSprite,
  FlatPlacement,
  groundShade,
  type GroundShadowMap,
  type FeatureSprites,
  InstancePosition,
  QuadBase,
  QuadSize,
  TextureColor,
  wave,
} from '@spearwolf/twopoint5d';

declare const shadows: GroundShadowMap;
declare const grassSprites: FeatureSprites;

const grass = defineSprite({
  base: QuadBase,
  features: [InstancePosition, FlatPlacement, QuadSize, TextureColor, wave({weight: 'top'}), groundShade(shadows)],
});
const figure = defineMeshKind({features: [InstancePosition, groundShade(shadows)]});

// 0.4 by default: 0 leaves the colour alone, 1 takes it to black in the deepest shadow
grassSprites.setUniform('groundShadeDarkness', 0.6);
```

- **The foot, not the pixel.** The stage reads the map at `instancePosition` through the model's world
  matrix, once per instance, so one blade or one figure is shaded evenly. That is why a tree takes none:
  a shadow on its foot says nothing of its crown.
- **One feature per map.** `groundShade(shadows)` answers the same feature every time; another map
  another one.
- **A ground of your own.** A plain material reads the map itself with `shadeAt(xz)` — on hills with
  `shadeAtPoint(position)` — and mixes its own darkness:
  `mix(color, shadowColor, mul(shadows.shadeAt(positionWorld.xz), 0.5))`.

### What the map draws, and when

- **Three maps.** Each is a square of `mapSize` × `mapSize` texels seen from straight above onto the
  ground, the plane y = 0 of the world: 1 in shadow, 0 in the sun. The near map takes four samples a
  pixel, the middle and the far map keep mipmaps.
- **The near map grows with the camera.** Its half is `nearHalf · 2^k`, the least step that reaches the
  camera's height above the ground, at most `farHalf`: a camera high up sees it sharp as well. It shrinks
  a step only once the camera sinks below 0.85 of that step, so a camera hovering at a step does not draw
  it anew in every frame.
- **The middle map left out while covered.** Once the near map is `middleHalf` or wider, the middle map
  is neither read nor drawn; it is drawn at once when it is read again.
- **Following the camera.** The near and the middle map — and the far one with `endless` — follow the
  camera, on hills the ground under it laid onto y = 0 along the sun, on their texel grid, `2 · half / mapSize`, so the shadows do not swim. A map moves once the
  camera is its redraw distance from the centre it was drawn at: the near map an eighth of its half, the
  middle map `middleHalf / 8`, the endless far map `farHalf / 8`. A move or a new size draws that map. A
  camera at a position that is not finite moves no map.
- **The fades.** `shadeAt(xz)` reads the near map, fading into the middle map over 0.7 → 0.95 of its
  half, the middle map fading into the far map over the same share of its own, and the far map fading
  into the sun over its outer 5 %: nothing beyond the far map lies in shadow, and every rim lies on the
  map outside it.
- **Blending by the larger value.** The shadows are drawn in white on a clear of 0 and blend by the
  larger value: two shadows over each other are no darker than one, and the map stays within 0 and 1.
- **The objects of a field, as the light sees them.** An added `ImpostorField` casts the impostor
  shadow of every object, the near ones included: a near object keeps casting the shadow of its impostor
  while its model is drawn, so nothing changes at the hand-over. The near map sways with the field's
  `wave()` or bends with its `bendByWind()`, dissolves with `Dissolve`, glitches with `Glitch` and leaves out what `visible` hides, in every
  frame in which something of it moves. The middle and far maps show the trees at rest, unswayed, dissolving,
  glitching and hiding as the near map does. A glitching object's shadow slips its bands along world `+x`, the
  right of the map's camera, not the viewer's. An object that bends out of the way of
  tracks (`bendByTracks()`) casts upright.
- **Uniforms followed.** What the field's `setUniform()` and a species' `setUniform()` write reaches the
  maps in the next `update()`: a uniform of `wave()` and of `bendByWind()` draws the near map, `time` draws nothing by itself,
  and any other draws every map. `time` running draws the near map in every frame while the field sways —
  a `waveAmplitude` other than 0 — or an object glitches, a `glitch` between 0 and 1 held or written, and
  nothing while it is calm; the middle and far maps follow a held glitch at most four times a second. A field
  that bends in a `Wind` draws the near map whenever that wind has moved on or changed its strength.
- **The sun turns in `update()`.** What `setSun()` was given reaches the maps and their readers together, in the
  next `update()`.
- **When it draws.** `setSun()`, a field added, removed, moved or disposed: every map at once. A mesh added,
  removed, moved or given another geometry: the maps that show its shadow, where it lay and where it lies.
  Where the next map in hides a map, up to 0.7 of the half of that one, nobody reads it: it is drawn only once
  that map has moved on. A mesh with `frustumCulled` off draws every map. A plant, a free, a move or a change of
  `visible` in a field: every map that sees the object's shadow, at once — the old place and the new one for
  a move. A written attribute, a dissolve, a running glitch: the near map at once, the middle and far maps at most four times a
  second, and the last step within 250 ms though nothing is written after it. A sun at or below the
  horizon casts nothing — every map is drawn once, empty, and nothing a field or a mesh does draws until
  the sun is up again. A still frame draws nothing and leaves the renderer untouched; a frame that draws
  draws far, middle, near and hands the renderer back with the target and the clear colour and alpha it
  had.
- **The cost of a write.** A write to an object makes the map compare every object of its species with
  its copy, slot by slot, in the field's next `update()`: nothing for a dissolve over a few hundred trees,
  worth knowing for a species of many thousands written in every frame.
- **Call it after the fields.** `update(camera, renderer)` belongs in the frame after the fields'
  `update()` and before the scene is drawn.

### The options of a ground shadow map and what is refused

`new GroundShadowMap(options)`:

| option | | default |
| --- | --- | --- |
| `nearHalf` | the least half of the side of the near map, in units of the scene; required | — |
| `middleHalf` | half the side of the middle map, around the camera; not below `nearHalf`; required | — |
| `farHalf` | half the side of the far map, about the origin or with `endless` around the camera; not below `middleHalf`; required | — |
| `mapSize` | the texels along each side of every map, a power of two from 256 to 8192 | 2048 |
| `endless` | the far map follows the camera, for a field planted square by square | `false` |
| `heightAt` | `(x, z) => y`, the height of the ground, for one that is not the plane y = 0; read the map with `shadeAtPoint()` then | none, the plane y = 0 |

`add(field)` casts the objects of an `ImpostorField` into every map from the next `update()` on, and
`remove(field)` takes them out again. Adding a field twice adds it once; removing one not added does
nothing; a field disposed leaves the map by itself. The field and its sheets stay yours:

```ts check
import {GroundShadowMap, type ImpostorField} from '@spearwolf/twopoint5d';
import type {PerspectiveCamera, WebGPURenderer} from 'three/webgpu';

declare const grove: ImpostorField;
declare const camera: PerspectiveCamera;
declare const renderer: WebGPURenderer;

const shadows = new GroundShadowMap({nearHalf: 16, middleHalf: 192, farHalf: 2048});
shadows.add(grove);

// every frame: the fields first, whose changes the map reads, then the map
grove.update(camera, renderer);
shadows.update(camera, renderer);

shadows.remove(grove); // its shadows leave every map
```

What is refused, and when:

- `new GroundShadowMap()`: options that are no object, an `endless` that is no boolean and a `heightAt`
  that is no function, with a `TypeError`; a `mapSize` that is no power of two from 256 to 8192, a half that is no finite number
  above 0, a `nearHalf` larger than `middleHalf` and a `middleHalf` larger than `farHalf`, with a
  `RangeError`. Nothing is built then.
- `add()`: what is no `ImpostorField`, with a `TypeError`; a call once the map is disposed, with an
  `Error`.
- `addMesh()`: what is no three.js `Mesh`, and an `InstancedMesh`, a `BatchedMesh` or a `SkinnedMesh`,
  with a `TypeError`; a call once the map is disposed, with an `Error`.
- `setSun()`: what is no three.js `Vector3`, with a `TypeError`; one that holds a number that is not
  finite or has a length of 0, with a `RangeError`. The sun stays as it was. Once the map is disposed
  it still refuses such input and otherwise does nothing; so do `remove()` and `removeMesh()`.
- `update()`: a camera that is no three.js `Camera` and a renderer that is no `WebGPURenderer`, with a
  `TypeError`; a `heightAt` that answers no finite number, with a `RangeError`, before a map moves or draws.
  Once the map is disposed it does nothing.
- `shadeAt()` and `shadeAtPoint()`: an `xz` or a `point` that is no TSL node, with a `TypeError`; a call once
  the map is disposed, with an `Error`. Whether a node is a `vec2` or a `vec3` shows only when three.js builds the
  shader, so TypeScript tells the two apart and the call does not.
- `groundShade()`: what is no `GroundShadowMap`, with a `TypeError`; a disposed map, with an `Error`.

`dispose()` releases the three targets, the sprites that mirror the fields and the material of the mesh
proxies — a field, its sheets and a mesh stay yours —; a second call does nothing.

### What a ground shadow map does not do

The map lies on the ground, so a crown in the shadow of its neighbour stays in the sun: that would take
the shadows of the trees in three dimensions, which impostors cannot cast into each other. The tilted
copies `plantFrom()` keeps as they are cast nothing, as they throw no shadow of the field either. A
uniform bound through `bindUniform()` is not followed; write it with `setUniform()` where the shadows are
to follow it. The ground itself casts nothing: a slope turned away from the sun is dark by its normal, and a
valley behind a mountain stays lit. `shadeAtPoint()` is made for the ground: a wall or a crown read with it
would take the shadow of what stands behind it, and its own. There is one sun, and it is a
direction: no point light, no second sun. A fading object casts a whole shadow, since blending by the
larger value ignores the alpha; `Dissolve`, which cuts the object away, cuts its shadow with it, and
`Glitch` breaks it up and takes it away with the object.

## Presets

Two kinds ship ready-made, with the layout, the names and the start values of the textured and the
animated sprites of earlier versions: `TexturedSpriteKind` (`InstancePosition`, `FlatPlacement`,
`QuadSize`, `Rotation`, `AtlasFrame`, `TextureColor`, `Tint`) and `AnimatedSpriteKind`
(`InstancePosition`, `FlatPlacement`, `QuadSize`, `Rotation`, `AnimatedFrames`, `TextureColor` — no
tint). Both sit on `QuadBase`. A kind with one more feature is a `defineSprite()` away.
`TexturedSprite` and `AnimatedSprite` are their sprite handles,
`SpriteOf<typeof TexturedSpriteKind>` and `SpriteOf<typeof AnimatedSpriteKind>`: the type of a pool
or a function that takes their sprites, `VertexObjectPool<TexturedSprite>`.

```ts check
import {FeatureSprites, TexturedSpriteKind} from '@spearwolf/twopoint5d';
import {Color, Scene, Texture} from 'three/webgpu';

const colorMap = new Texture();
const sprites = new FeatureSprites(TexturedSpriteKind, {capacity: 1000, textures: {colorMap}, transparent: true});

const scene = new Scene();
scene.add(sprites);

const sprite = sprites.createSprite();
if (sprite != null) {
  sprite.setPosition(10, 20, 0);
  sprite.setSize(32, 32);
  sprite.setTexCoords(0, 0, 0.5, 0.5);
  sprite.setColor(new Color(1, 0.5, 0.25), 0.8);
}

// once per frame, before rendering
sprites.update();

sprites.dispose();
colorMap.dispose();
```

The animated preset needs the `animsMap` of a `FrameBasedAnimations` next to the `colorMap`, and the
`time` uniform moves the animations. The `animsMap` holds the frames of every animation as float
data, which an 8-bit image cannot carry: it comes out of `bakeDataTexture()`, never out of an
image file.

```ts check
import {AnimatedSpriteKind, FeatureSprites, FrameBasedAnimations, TextureCoords} from '@spearwolf/twopoint5d';
import {Scene, Texture} from 'three/webgpu';

const colorMap = new Texture();

// four frames of 64 × 64 side by side on a sheet of 256 × 64, half a second for the round
const sheet = new TextureCoords(0, 0, 256, 64);
const anims = new FrameBasedAnimations();
const walk = anims.add(
  'walk',
  0.5,
  [0, 1, 2, 3].map((i) => new TextureCoords(sheet, i * 64, 0, 64, 64)),
);
const animsMap = anims.bakeDataTexture();

const sprites = new FeatureSprites(AnimatedSpriteKind, {
  capacity: 1000,
  textures: {colorMap, animsMap},
  uniforms: {time: 0},
  transparent: true,
});

const scene = new Scene();
scene.add(sprites);

const sprite = sprites.createSprite();
if (sprite != null) {
  sprite.setPosition(10, 20, 0);
  sprite.setSize(32, 32);
  sprite.animId = walk;
  sprite.animOffset = 0.25;
}

// once per frame
export function frame(now: number) {
  sprites.setUniform('time', now);
  sprites.update();
}
```

`AnimatedFrames` declares the `animsMap` with `needsImage`: the animation drops out of the graph
until the texture has an image with measures, which a baked texture has from the start. An
`animsMap` handed in before its image is there — its image written into the same texture later,
which three does without an event — takes `touchTexture('animsMap')` once the image is in place.

## Writing a feature

A feature is a plain object handed to `defineFeature()`, which checks every field of it and
freezes it, the records and lists inside included. This one turns a sprite grey — a statue of
stone, a frozen enemy, a locked item: an attribute of one value per sprite, `dynamic` because it
may change from frame to frame, a property `grayscale` on the handle, a start value of 0, and a
color stage that mixes the color towards its luminance. The stage runs at `ColorOrder.Tint - 25`,
in the gap between the palette swap and the tint, so a tint colors the grey — a statue in blue.

```ts check
import {
  AtlasFrame,
  ColorOrder,
  defineFeature,
  defineSprite,
  FeatureSprites,
  FlatPlacement,
  InstancePosition,
  QuadBase,
  QuadSize,
  TextureColor,
  Tint,
} from '@spearwolf/twopoint5d';
import {luminance, mix, vec3, vec4} from 'three/tsl';
import type {Node} from 'three/webgpu';

export interface GrayscaleApi {
  /** 0 draws the sprite in its colors, 1 in grey. */
  grayscale: number;
}

export const Grayscale = defineFeature<GrayscaleApi>({
  name: 'grayscale',
  attributes: {grayscale: {size: 1, usage: 'dynamic'}},
  initialize() {
    this.grayscale = 0;
  },
  color: {
    order: ColorOrder.Tint - 25,
    transform: (color, {attribute}) =>
      vec4(mix(color.rgb, vec3(luminance(color.rgb)), attribute<'float'>('grayscale')), color.a) as unknown as Node<'vec4'>,
  },
});

const Statue = defineSprite({
  base: QuadBase,
  features: [InstancePosition, FlatPlacement, QuadSize, AtlasFrame, TextureColor, Grayscale, Tint],
});

const sprites = new FeatureSprites(Statue, {capacity: 100});
const sprite = sprites.createSprite();
if (sprite != null) {
  sprite.grayscale = 1;
  sprite.setColorValues(0.6, 0.7, 1, 1);
}
sprites.dispose();
```

`Fade` and `Flash` are built the same way, a dozen lines each.

The fields, and the rules `defineFeature()` and `defineSprite()` hold them to:

- **`name`** — required, unique within a kind; every error about the feature names it, and
  `requires` of other features refers to it.
- **`attributes`** — instance attributes in the form of a vertex object description (see [vertex
  objects](../src/vertex-objects/README.md)). They are merged into the one description of the kind,
  so an attribute name is unique across the features and must not be one of the base (`position`,
  `uv`); the merged layout has to fit into one sprite. An attribute is `static` unless it says
  otherwise: give one that changes every frame `usage: 'dynamic'`.
- **`usageAliases`** — words a caller of `attributeUsage` may use for attributes of this feature,
  `{size: ['quadSize']}`. A word names only attributes of its own feature and may be named like one
  of them (`texCoords` of `AtlasFrame`). A word is unique across the kind, with one exception: a
  word named after an attribute whose feature declares it is open to the other features, each adding
  attributes of its own — `NineSlice` adds `sliceInsets` to `texCoords`, so they travel with the
  frame `setSliceFrame()` writes them with. A word named after an attribute of a feature that does
  not declare it is refused.
- **`methods`** — methods of the sprite handle, `this` being the sprite. Every property the
  attributes generate and every method name is unique across the kind. A method that hands
  fractional values of its caller to a generated setter writes them into a tuple declared once at
  module level and hands that on, as `setSize()` of `QuadSize` does: separate arguments of a call
  V8 does not inline are boxed, 16 bytes each.
- **`initialize()`** — writes the neutral values into a slot `createSprite()` hands out: a freed
  slot comes back with the values of its last sprite, and without `initialize()` a new sprite
  keeps them. It runs for every sprite created, so it allocates nothing.
- **`uniforms`** — start values by name: a finite number for a `float`, 2 to 4 finite numbers for a
  `vec2` to `vec4`. A name is unique across the kind — unless it is declared shared, `{value: 0,
  shared: true}`: the features that declare a name shared, with the same type and start value, hold
  one uniform, and one `setUniform()` writes it for all of them. `AnimatedFrames` shares its `time`,
  so a wave, a bob or a particle reads the same clock. A shared and a plain declaration of one name,
  or two shared ones of another type or start value, are refused, naming the fix. Every stage of the
  kind reads every uniform, through `uniform(name)` of its context.
- **`textures`** — the textures the feature samples, by name, `{needsImage: true}` for one that
  counts as set only once its image has measures. A name is unique across the kind. The textures
  stay the caller's. Until all of them are set the feature drops out of the graph.
- **`nearestTextures`** — textures, by name, the feature reads texel for texel — its own or
  another feature's, as `PaletteSwap` names the `colorMap`. The sprites say once on the console,
  per mesh and texture, when one of them is set with an image and filtered with anything but
  `NearestFilter` for `magFilter` or `minFilter`; a texture whose image a loader fills in later is
  judged when `touchTexture()` re-reads it. A name no feature declares is passed over.
- **`frame`** — the frame slot, at most one feature per kind: answers `texCoords`, and optionally
  `flipDiagonal`, `trim`, `mirror`, `impostor` and `entry`, read by both pipelines. `impostor` carries, for a
  sprite that shows an object from every side, the pictures it is blended from and the quad they are
  drawn on; of the built-in frame features `ImpostorView` answers it. `entry` is the entry of the frame
  table the frame was read from, for a stage that reads more of it, as `FrameHull` reads its cut;
  `TableFrame` and `tableFrame()` answer it.
- **`frameStage`** — a stage `{order, transform(frame, ctx)}` on the frame, after the frame slot —
  or the defaults, without a frame feature — and before anything reads it. It answers a whole
  frame: one with no business with `flipDiagonal`, `trim` or `impostor` passes them on, `{...frame,
  texCoords}`. A stage that mirrors the drawn image says so in `mirror` — `vec2`, 1 along each axis
  it mirrored, as `Flip` writes it —, so that a stage which places something on the image mirrors
  it along. Its context is the one of the frame slot, without `frame` and `uv`. The lookup reads
  `(s + uv.x · u, t + uv.y · v)` before the diagonal swap, so the drawn x is the `s` axis for every
  frame, a turned atlas frame included, and `trim` holds the margins of the sprite as drawn.
- **`local`**, **`mesh`**, **`uv`**, **`color`** — a stage `{order, transform}` in its slot;
  `order` is a finite number, lower runs first, and a tie keeps the order of the feature list.
  `FrameOrder`, `LocalOrder`, `MeshOrder`, `UvOrder` and `ColorOrder` name the bands. A `uv` stage
  transforms the `vec2` the color source samples at. A `mesh` stage runs before `MeshOrder.Hide`, or
  maps one point to one point after it: `Visible` collapses a hidden sprite there.
- **`placement`** — maps the local vertex into the local space of the mesh: exactly one feature of
  a kind, and it declares no textures, since the placement runs always. A pass may bring one in
  place of the kind's — see "Passes: shadows and reflections".
- **`colorSource`** — the color before the color stages, at most one feature per kind.
- **`emissionSource`** — the light the sprite gives off, `(frame, ctx) => vec3`, at most one feature
  per kind. `ctx` is the shader context plus `color`, the color after the color stages of the kind
  and before the band `ColorOrder.Pass` — the sprite's own color, the same in the kind and in every
  pass over it.
- **`emission`** — a stage `{order, transform(emission, ctx)}` on the emission, after the emission
  source, in the bands of `EmissionOrder`; `ctx` carries `color` as for the source. `Pass` is the
  band of the stages a pass brings to dim the emission as a whole. The emission is written as it
  is, beside the alpha after every color stage, a pass's included, and blends with it as the color
  of the material does.
- **`requires`** — names of other features that have to be part of the same kind; never the
  feature's own name.
- **`checkKind(kind)`** — checks the kind the feature is part of, shown `{base, features}`, and
  throws for one the feature cannot work in, with a message that names the fix: a stage that needs
  a grid base refuses the quad, a placement refuses a feature whose stage it cannot follow.
  `defineSprite()` runs it last, once every other check has passed, and refuses the kind as
  `defineSprite: feature "name": <message>` — the message of a thrown `Error`, a thrown string
  itself, any other thrown value quoted like a refused value (`{code: 1}`); a pass runs the checks
  of its features against the features it draws with, and a placement that stands in on a live
  material runs its own against the kind with itself in place of the kind's placement. Where two
  features of a kind share a name — two forms of one factory, as `wave()` gives every form the name
  `wave` — `defineSprite()` asks the `checkKind` of the first before every other check, so that it
  can say why a kind takes one; a check that lets it pass leaves the plain refusal, `two features
  are named "wave"`.

A field of the wrong type — a stage without a `transform`, a method that is no function, a texture
declared with anything but `{}` or `{needsImage: true}` — is refused with a `TypeError` naming the
feature and the field and quoting the value. `defineSprite()`, `definePass()` and the placement swap
hold a feature that never passed through `defineFeature()` to the same rules.

A stage reads through its context: `attribute(name)` for an attribute of the kind or the base,
`uniform(name)` for a uniform any feature of the kind declares, `sample(name, uv)` for a texture
the feature declares itself, and `textureSize(name)` and `colorSpace(name)` for a texture any
feature of the material declares. The material throws, naming the feature, for any other name.
`colorSpace(name)` answers the `colorSpace` of the texture as it is set — `undefined` while it is
unset, or for `needsImage` until its image has measures — and is a tracked read: a texture in
another colour space builds the graph anew, so a stage can work in the values of the texture data
(`PaletteSwap` encodes both colours back to sRGB for an `srgb` palette before it compares them).
`textureSize()` of a set texture is the size of the texture the shader binds, read on the gpu — it
follows an image that a loader fills in after `setTexture()`, and a texture of the same kind swapped
in without a rebuild; for a texture declared with `needsImage` it is a uniform, re-read by
`touchTexture(name)`. The size of a texture of another feature — the `colorMap` of the color source,
to know a frame in texels — is `(0, 0)` while that texture is unset, and the stage does not wait for
it: a stage that divides by it takes `max(size, 1)`. Every stage after the frame slot gets `frame`,
the frame after the frame stages, and `uv`, the uv after the uv stages — built the first time a
stage of a graph reads it, so a graph that never reads it builds no uv stage; in a uv stage `uv` is
the stage's own input. `attribute('uv')` stays the base uv, where the vertex lies on the base.

A feature runs on a mesh kind of `FeatureMeshes` as well when it fills only `mesh` and `color`
slots — besides attributes, methods, uniforms and textures — and reads neither `ctx.frame` nor
`ctx.uv`; destructuring them out of the context — `({frame}) => …` — counts as a read (see
"Features on models of your own: `FeatureMeshes`").

`sample()` builds its lookup when the graph is built, and the material keeps the node to hand it
a new texture of the same kind. A lookup made inside a TSL `Fn`, `If` or `Loop` callback, which
three runs while it compiles the shader, escapes it: build every lookup in the stage itself, and
unroll a loop over lookups in JavaScript, as `AnimatedFrames` unrolls its search.

A feature that brings nothing but a stage reads what other features hold, and says so with
`requires`: `defineSprite()` then refuses a kind without them, naming both features, instead of
the material failing on a missing attribute or uniform. This one lets sprites bob up and down,
reading the `instancePosition` of `InstancePosition`, and declares the `time` it reads shared: in a
kind with `AnimatedFrames` it reads the time of the animations, in a kind without it a time of its
own — either way one `setUniform('time', t)` drives it:

```ts check
import {defineFeature, MeshOrder} from '@spearwolf/twopoint5d';
import {add, sin, vec3} from 'three/tsl';
import type {Node} from 'three/webgpu';

export const Bob = defineFeature({
  name: 'bob',
  requires: ['instancePosition'],
  uniforms: {time: {value: 0, shared: true}},
  mesh: {
    order: MeshOrder.Offset,
    transform: (position, {attribute, uniform}) => {
      const phase = add(uniform<'float'>('time'), attribute<'vec3'>('instancePosition').x);
      return add(position, vec3(0, sin(phase), 0)) as unknown as Node<'vec3'>;
    },
  },
});
```

A frame stage and a uv stage, both worth a few lines. `StripStep` shows the frame `step` places to
the right of the sprite's own frame in a strip of frames of one size — a digit of a counter, a tile
of a row — by moving `s` by `step · u`, so it works on every frame feature. `Zoom` scales the uv
about the middle of the frame by `zoom`, a magnifier over the sprite's image — 0.5 shows the
middle half at twice its size; it is affine, so the per-vertex uv of `TextureColor` stays exact:

```ts check
import {defineFeature, FrameOrder, UvOrder} from '@spearwolf/twopoint5d';
import {add, mul, sub, vec4} from 'three/tsl';
import type {Node} from 'three/webgpu';

export const StripStep = defineFeature<{step: number}>({
  name: 'stripStep',
  attributes: {step: {size: 1}},
  initialize() {
    this.step = 0;
  },
  frameStage: {
    order: FrameOrder.Flip - 50,
    transform: (frame, {attribute}) => {
      const {texCoords} = frame;
      const s = add(texCoords.x, mul(attribute<'float'>('step'), texCoords.z));
      return {...frame, texCoords: vec4(s, texCoords.y, texCoords.z, texCoords.w) as unknown as Node<'vec4'>};
    },
  },
});

export const Zoom = defineFeature({
  name: 'zoom',
  uniforms: {zoom: 1},
  uv: {
    order: UvOrder.Slice + 100,
    transform: (uv, {uniform}) => add(0.5, mul(sub(uv, 0.5), uniform<'float'>('zoom'))) as unknown as Node<'vec2'>,
  },
});
```

## Passes: shadows and reflections

A sprite that throws a shadow onto the ground, or shows a reflection on it, is drawn twice: once
as itself, once as its shadow or mirror image. The second draw reads the same sprites — the same
positions, sizes, rotations and frames — and differs in its shader alone: the vertex lands
somewhere else, projected onto the ground or mirrored at it, and the color is something else, a
dark mask or a darker, fainter copy.

A **pass** is such another way to draw the sprites of a kind. `definePass()` takes a name, the
features whose stages the pass adds, the features of the kind whose stages it leaves out
(`without`), three.js material parameters, and a `renderOrder` — a pass with a lower one is drawn
before the sprites. `FeatureSprites` builds a child mesh for every pass in its `passes` option:
the same pool and the same geometry, a material of its own, built from the features of the kind
without those `without` names plus the features of the pass. The sprite data goes up to the gpu
once per frame, whatever the number of passes. A ready-made pass costs two draw calls: its material is
transparent and double-sided, which three draws in two passes; a pass of your own with an opaque or a
single-sided material costs one.

Projections and mirrors are `mesh` stages: they work on the placed vertex, after the placement. A
pass may bring a placement of its own, which takes the place of the placement of the sprites for
that pass alone: `ShadowPass` turns every sprite to face the light before it projects it, and
`BillboardReflectionPass` places every billboard so that its reflection faces the camera.

```ts check
import {FeatureSprites, ShadowPass, TexturedSpriteKind} from '@spearwolf/twopoint5d';
import {Scene, Texture} from 'three/webgpu';

const colorMap = new Texture();
const sprites = new FeatureSprites(TexturedSpriteKind, {
  capacity: 1000,
  textures: {colorMap},
  uniforms: {shadowColor: [0, 0, 0, 0.4]},
  passes: [ShadowPass],
});

// the light comes from above, a little from the left; it points towards the light.
// the ground is the XZ plane of the mesh
sprites.setUniform('shadowLight', -0.5, 1, -0.3, 0);
sprites.setUniform('groundPlane', 0, 1, 0, 0);

const scene = new Scene();
// the mesh of the shadow is a child of the sprites and comes along
scene.add(sprites);

const sprite = sprites.createSprite();
if (sprite != null) {
  sprite.setPosition(0, 16, 0);
  sprite.setSize(32, 32);
  sprite.setTexCoords(0, 0, 1, 1);
}

// once per frame, for the sprites and every pass
sprites.update();

// a FeatureSpritesPass over the geometry of the sprites, drawn before them
const shadow = sprites.passes['shadow'];

sprites.dispose();
colorMap.dispose();
```

The rules:

- **The shape.** `definePass()` refuses with a `TypeError` a pass that is no object, `features` that
  are no list, a `without` that is no list of names, and `uniformNames` or `material` that are no
  objects; a `renderOrder` that is no finite number throws a `RangeError`. The sprites check the
  same for a pass that never went through `definePass()`, in their own name.
- **No data.** A pass draws the data of the sprites. `definePass()` refuses a feature that brings
  attributes, methods, `initialize()` or usage aliases, and two features of one name. Everything a
  pass reads comes from a feature of the kind; a `requires` of a pass feature is met by the kind or
  by the pass, or the sprites refuse the pass.
- **`without`** leaves out the stages of features of the kind, by name; their data stays. The
  sprites refuse a name the kind does not hold and the placement — a pass draws with the
  placement of the sprites or brings one of its own. A `without` ties a pass to the kinds that
  hold what it names. `without: ['emissive']` keeps a pass of one's own from glowing: it emits
  nothing, and its coverage still hides a glow behind it as its color does (see [glow that is its
  own output](#glow-that-is-its-own-output-emissive-and-createemissivebloom)).
- **A placement of its own.** At most one feature of a pass brings a `placement`; `definePass()`
  refuses a second. The pass draws with it in place of the placement of the kind, whose feature
  stays with its data and loses its placement stage for this pass alone. Like every placement it
  reads the local vertex — trimmed, scaled, sheared and turned already — and maps it into the
  local space of the mesh; the mesh stages of the pass follow.
- **Shared uniforms and textures.** The material of the sprites and every pass material share
  one set of uniforms and textures, which `textures` and `uniforms` start: `setUniform()` and
  `setTexture()` of the sprites reach every pass, and the shadow of an animated sprite shows the
  frame the sprite shows, since `time` is one uniform for all of them. Two features — of the kind
  or of any pass — that declare the same name are refused, unless both declare a uniform shared,
  of one type and start value, which they hold as one; a feature that comes along in the kind and
  again in a pass counts once. Two passes of one name are refused as well.
- **Renamed uniforms.** `uniformNames` maps names the features of the pass declare to names of
  the pass; the pass draws with copies of its features that declare and read those names, at the
  start values of the feature. Only the features of the pass are renamed, never those of the kind
  (`time` stays one uniform), and textures are not renamed. `definePass()` refuses a name no
  feature of the pass declares — a member of `Object.prototype` such as `toString` included — a
  target that is no string or the empty string, two names with one target and a target that a
  feature of the pass declares under its own name (the identity `{a: 'a'}` is fine); a target that
  collides with a uniform of the kind or of another pass is refused as "both declare the uniform",
  and so is one target that two renamed copies of one pass give to two different uniforms —
  `{shadowLight: 'x'}` in one copy of `ShadowPass` and `{groundPlane: 'x'}` in another.
- **A copy shares.** `definePass({...ShadowPass, name: 'twin'})` without `uniformNames` reads the
  uniforms of `ShadowPass` and draws the same shadow a second time. This is not refused, since two
  passes may share a uniform on purpose — one `reflectionColor` for two reflections.
- **Placement.** A placement swap on the sprites reaches every pass material that draws with the
  placement of the sprites; a pass that brings its own keeps it. A placement a pass cannot draw next
  to is refused before any material takes it, and a placement the material of the sprites refuses
  reaches no pass.
- **`update()` once.** The pass meshes have no `update()` of their own; `update()` of the sprites
  uploads the geometry once for all of them. It also judges the `visible` hooks of the passes.
- **Ownership.** The pass meshes are children of the sprites: they move with them and leave the
  scene graph with them. `passes` answers them by pass name, `FeatureSpritesPass` meshes whose
  `material` is the material of the pass. `dispose()` releases the pass meshes, their materials
  and the shared uniforms and textures, and `passes` is empty afterwards; a geometry handed in
  and every texture stay the caller's. The pass meshes draw the geometry in the `geometry` slot of
  the sprites and follow a geometry put there, as they follow a growth. Passes need a material the
  sprites build, so they are refused next to a `material` handed in.

Five passes ship ready-made. All are `transparent`, write no depth, draw both sides of a triangle
(`side: DoubleSide`) and take a `renderOrder` of -1; `ShadowPass` takes a polygon offset as well
(`polygonOffset`, with a factor and units of -1), and so do `SegmentShadowPass` and
`ImpostorShadowPass`. A plane is `[n.x, n.y, n.z, d]`, the plane `dot(n, p) = d` in the local space of
the mesh; `n` need not be a unit vector, so `[0, 2, 0, 4]` is the plane `y = 2`. A ground or a light in the scene graph need not
be worked out by hand — see "Binding uniforms to the scene graph" below:

| pass | features | uniforms (start value) | what it draws |
| --- | --- | --- | --- |
| `ShadowPass` | `LightFacingPlacement`, `PlanarShadow`, `ShadowMask` | `shadowLight` (`[-0.4, 1, -0.3, 0]`), `groundPlane` (`[0, 1, 0, 0]`), `shadowColor` (`[0, 0, 0, 0.5]`) | the sprite turned to face the light, projected from `shadowLight` onto `groundPlane` — along a direction towards the light (`w = 0`) or from a point light (`w = 1`) — in `shadowColor`, its alpha multiplied by the alpha of the sprite; the shadow does not glow, whatever the sprite emits |
| `ReflectionPass` | `MirrorAtPlane`, `Darken` | `mirrorPlane` (`[0, 1, 0, 0]`), `reflectionColor` (`[0.5, 0.5, 0.5, 0.5]`) | the sprite mirrored at `mirrorPlane`, `p − 2 · (dot(n, p) − d) · n / dot(n, n)`, its color multiplied by `reflectionColor`, alpha included — the reflection of a flat sprite; it glows as dimmed as it is drawn, the emission times `reflectionColor.rgb`; refuses an impostor kind |
| `BillboardReflectionPass` | `MirroredBillboardPlacement`, `MirrorAtPlane`, `Darken` | as `ReflectionPass` | the reflection of a billboard: facing the camera, as large as the sprite on screen, flipped across the mirror — in `reflectionColor`, and glowing dimmed by it; refuses an impostor kind |
| `SegmentShadowPass` | `PlanarShadow`, `ShadowMask` | as `ShadowPass` | the sprite projected as it lies, not turned to the light — the shadow of a segment sprite, or of a decal; named `shadow`; it does not glow |
| `ImpostorShadowPass` | `ImpostorLightView`, `PlanarShadow`, `ShadowMask`; leaves out `ImpostorView` | as `ShadowPass` | the shadow of an impostor: the object as the light sees it, projected from `shadowLight` onto `groundPlane`, starting at its foot — see "The shadow of an impostor"; named `shadow`; it does not glow |

Which pass suits which placement:

| placement | shadow | reflection |
| --- | --- | --- |
| `FlatPlacement`, `flatPlacement()` | `ShadowPass` — turned to the light; for decals `SegmentShadowPass`, projected as they lie | `ReflectionPass` |
| `BillboardPlacement` | `ShadowPass` | `BillboardReflectionPass` |
| `AxisBillboardPlacement`, `axisBillboardPlacement()` | `ShadowPass` | `ReflectionPass` |
| `SegmentPlacement`, `segmentPlacement()` | `SegmentShadowPass` — the segment projected as it lies; `ShadowPass` refuses the kind | `ReflectionPass` for `'plane'`; facing the camera, the mirrored ribbon thins out towards a camera 45° above the mirror; `BillboardReflectionPass` refuses the kind |
| `ImpostorPlacement` | `ImpostorShadowPass`, the object as the light sees it; `ShadowPass` and `SegmentShadowPass` refuse the kind | none yet; `ReflectionPass` and `BillboardReflectionPass` refuse the kind |

`ShadowPass` turns every sprite to the light, whatever its placement, so an axis billboard throws
the shadow a flat or a spherical one throws. An axis billboard stands along its axis, so in a mirror
across the axis — the ground, for `'y'` — its mirror image is an upright quad that faces the camera
level as the sprite does: `ReflectionPass` draws it meeting the sprite at its foot, as large as the
sprite on screen. `BillboardReflectionPass` would lean that reflection towards the camera while the
sprite stands upright. In a mirror of another tilt `ReflectionPass` shows the mirror image of the
card as it stands, as for a flat sprite.

`ShadowPass`, `SegmentShadowPass` and `ImpostorShadowPass` carry the hook `shadowFallsOnPlane` (see
"Leaving a pass out for a frame" below); the two reflections carry none and are drawn whenever they
are on.

**The ground plane has no edge.** `PlanarShadow` projects onto `groundPlane`, an infinite plane,
and nothing clips the shadow to a ground mesh: on a bounded ground — an island, a table, a
platform — a shadow that reaches past the edge hangs in the air beyond it. Keep the sprites away
from the edge on the side the shadows fall to, by the length of their shadow — `h · √(lx² + lz²) /
ly` for a sprite `h` tall under a directional light `(lx, ly, lz)` over the XZ ground — or let the
ground reach past every shadow.

`SegmentShadowPass` and `ImpostorShadowPass` are named `shadow`, as `ShadowPass` is, and
`BillboardReflectionPass` is named `reflection`, as `ReflectionPass` is: a kind takes one shadow and one
reflection.

**The turn to the light.** A sprite is flat. Projected as it stands, a sprite that the light sees
at a slant throws a thin, stretched shadow, and one it sees edge on throws a line — a billboard
too, since it faces the camera, not the light. `LightFacingPlacement` turns every sprite about its
instance position to face the light before `PlanarShadow` projects it, flat or billboard alike, so
the shadow is never smaller than the sprite: the projection of a quad across the light grows by
`1 / cos` of the angle between the light and the normal of the plane. Its local x runs across the
light and level with the plane, its y up and away from the light, so the shadow of a sprite whose
anchor sits at its foot starts at the foot and runs straight away from the light. Two consequences:

- The sprite turns its face to the light. A light behind the sprite sees its face as well, so that
  shadow shows the sprite left for right as the camera sees it. Keeping the camera's side instead
  would flip the shadow over at once as the light passes the side of the sprite.
- For a light straight above the plane, up across the light is undefined. Within a sine of 0.1 of
  the normal the top of the quad turns over to the view of the camera — away from it, as the
  sprite reads on screen; outside it the camera plays no part, and the shadow stays where it is
  as the camera moves.

The shadow follows the light, not the placement, so it does not change under a placement swap,
and it ignores the plane and the turn of `flatPlacement()`. For sprites that lie in the ground —
decals, `GroundPlacement` — the turn is wrong: they would throw the shadow of a standing quad. A
pass that projects the sprites as they stand leaves the placement out: `SegmentShadowPass`, which is
`definePass({...ShadowPass, features: [PlanarShadow, ShadowMask]})` and draws segment sprites as
well. It keeps the yaw or the quaternion, too, and throws the shadow of a sign as it is turned —
thin where the light grazes it.

**The reflection of a billboard.** `ReflectionPass` mirrors the placed vertex, which is right for a
flat sprite: its mirror image is what the camera would see in the mirror. A billboard faces the
camera, so its mirror image faces the mirror image of the camera, and the camera sees it at twice
its height angle `θ` above the mirror: the reflection shrinks by `|cos 2θ|`, lies edge on at a
camera 45° above the mirror and shows its back beyond — the usual angle of a 2.5D camera.
`MirroredBillboardPlacement` places each sprite so that, once mirrored, the quad stands at the
mirror image of the instance position, faces the camera and is flipped within its own plane
across the normal of the mirror as the camera sees it: upside down below a mirror on the ground,
left for right beside one, as large as the sprite on screen. A sprite whose anchor sits at its
foot on the mirror meets its reflection there. The pass keeps its placement through a placement
swap of the sprites — a billboard reflection of flat sprites is a reflection that does not match
them, so swap the pass with the placement.

**The light of the shadow.** `shadowLight` is a homogeneous light `[x, y, z, w]`. With the plane
`(n, d)`, the placed vertex `p` and the light `(l, w)`, the shadow is:

```text
h_p  = dot(n, p) − d                         height of the vertex above the plane
h_L  = dot(n, l) − w · d                     height of the light
e    = w · max(h_p − 0.95 · h_L, 0)          how far a vertex reaches above the clamp
p_c  = p − n · e / dot(n, n)                 the vertex, brought down by e along the normal
L    = l − w · p_c                           direction from the vertex towards the light
p'   = p_c − L · (h_p − e) / dot(n, L)
```

`w = 0` is a direction *towards* the light, so the start value `[-0.4, 1, -0.3, 0]` is a light
that travels along `[0.4, -1, 0.3]`; `w = 1` is a point light at `[x, y, z]`, and its shadows
spread. A vertex near or above a point light is brought down along the normal to `0.95` of the
height of the light first, so its shadow grows long but stays finite, in the plane and on the far
side of the light: measured across the normal, it lands at most 19 times the offset of the vertex
from the light beyond the vertex. The normal need not be a unit vector.

`ShadowPass` keeps the tint of the kind: `ShadowMask` replaces the color anyway, and the alpha of
the tint — or a `Fade` — fades the shadow along with the sprite. `ShadowMask` and `Darken` run in
`ColorOrder.Pass`, after every color stage of the kind, so a `Flash` leaves the shadow as it is and
flashes the reflection darkened; a color stage of one's own that has to come after them takes an
order above `ColorOrder.Pass`. `ShadowPass` leaves nothing out, so it draws
`AnimatedSpriteKind`, which holds no tint, as well. A reflection needs no flip of its own:
mirroring the placed vertex turns the sprite upside down and keeps the frame where it is.

**Both sides.** A mirror turns the winding of every triangle it draws, and a projection onto the
ground turns it whenever the shadow falls towards the camera, as it does for a sprite seen from
the front and above under a light from above and behind it — the start value of `shadowLight`
is one. three decides what to cull by the `side` of the material and the world matrix of the mesh,
never by the vertex shader, so with the default `FrontSide` such a reflection or shadow is culled
and nothing is drawn. Every pass that ships therefore draws with `DoubleSide`, and so does a pass of
one's own that mirrors or projects.

**The scene around them.** Each preset expects something of the ground it is drawn on:

- **`ShadowPass`** lies exactly in `groundPlane`. A ground mesh in that plane has the same depth
  under every pixel, and the two would fight over it; the polygon offset of the pass pulls the
  shadow in front of the ground, so it wins the depth test. It writes no depth, so whatever stands
  on the ground still covers it.
- **`ReflectionPass`** and **`BillboardReflectionPass`** lie on the far side of `mirrorPlane`,
  behind the ground the camera looks at. An opaque ground hides it: three draws opaque meshes before
  transparent ones, and the reflection then fails the depth test. Draw the ground transparent, so
  that it comes after the reflection and lets it show through, or switch the depth test of the pass
  off — `sprites.passes['reflection']!.material.depthTest = false` — which draws the reflection over
  everything drawn before it.

A second light throws a second shadow through a renamed copy of `ShadowPass`: the same features,
uniforms of other names.

```ts check
import {definePass, FeatureSprites, ShadowPass, TexturedSpriteKind} from '@spearwolf/twopoint5d';

export const MoonShadowPass = definePass({
  ...ShadowPass,
  name: 'moonShadow',
  uniformNames: {shadowLight: 'moonLight', groundPlane: 'moonGround', shadowColor: 'moonShadowColor'},
});

const sprites = new FeatureSprites(TexturedSpriteKind, {
  capacity: 100,
  passes: [ShadowPass, MoonShadowPass],
  uniforms: {moonShadowColor: [0, 0, 0.1, 0.3]},
});
// a point light: its shadows spread
sprites.setUniform('moonLight', -30, 80, 20, 1);
sprites.dispose();
```

**Leaving a pass out for a frame.** A pass may carry a `visible` hook,
`(uniform: (name: string) => SpriteUniformNode) => boolean`. `update()` of the sprites asks it once
per frame, for every pass that has one, and the answer decides whether the pass mesh is drawn.
`uniform(name)` answers the uniform the features of the pass read under `name`, through
`uniformNames`: the hook of a renamed copy judges the renamed uniforms. The lookup reaches every
uniform of the sprites, not only those of the pass — the `time` of an animated kind resolves —
and throws from `update()` for a name that is no uniform of the sprites at all. A hook that throws
stops neither the other passes nor the upload: `update()` throws once it is done, naming the pass,
and the pass keeps the visibility of its last judgement. The hook runs every frame and must
allocate nothing, so it reads the `value` of a node and does not build a vector.
`definePass()` refuses a `visible` that is no function.

`ShadowPass` carries `shadowFallsOnPlane`. The sprites stand on the side of `groundPlane` its
normal points to, so the shadow falls only if the light lights that side. For a direction
(`w = 0`) the cosine between the normal and `shadowLight` has to exceed 0.001; a light from below
or one that runs parallel to the plane, or grazes it, leaves the pass out. A point light
(`w = 1`) has to lie above the plane. A point light at or below the plane, and a direction
parallel to it, have no defined shadow, and the hook leaves exactly those frames out instead of
drawing something that runs off to infinity.

To switch a pass off yourself, set `enabled` on its mesh — `sprites.passes['shadow']!.enabled =
false` — and not `visible`: `update()` writes `visible` for a pass with a hook. The pass is drawn
while it is enabled and its hook agrees; a pass without a hook follows `enabled` alone.

```ts check
import {definePass, FeatureSprites, ReflectionPass, TexturedSpriteKind} from '@spearwolf/twopoint5d';
import type {Vector4} from 'three/webgpu';

// a reflection drawn only while the mirror faces up
export const UpwardReflectionPass = definePass({
  ...ReflectionPass,
  name: 'upwardReflection',
  visible: (uniform) => (uniform('mirrorPlane').value as Vector4).y > 0,
});

const sprites = new FeatureSprites(TexturedSpriteKind, {passes: [UpwardReflectionPass]});
sprites.update();
sprites.passes['upwardReflection']!.enabled = false;
sprites.dispose();
```

A pass of one's own is a `definePass()` over features of one's own, written as `PlanarShadow`
and `ShadowMask` are — see "Writing a feature". A placement of a pass may read the uniforms of
another feature of the pass without declaring them, as `LightFacingPlacement` reads those of
`PlanarShadow` and names it in `requires`; a renamed copy of the pass renames those reads as well.

**Shadow and reflection together.** `passes: [ShadowPass, ReflectionPass]` needs nothing more: their
uniforms have distinct names. Their `renderOrder`, though, is -1 for both, and the pair needs the
order reflection < ground < shadow < sprites. A reflection lies behind a transparent ground and has
to be drawn before it to show through; a shadow lies on the ground, writes no depth and has to be
drawn after it, or the ground covers it. Set it through `sprites.passes['shadow']!.renderOrder` or
`definePass({...ShadowPass, renderOrder})`.

The limits:

- **Overlapping shadows darken twice.** Two transparent shadows that overlap darken each other,
  which a real shadow does not. A stencil test per pass, or the shadows drawn into a render
  target of their own and laid over the ground once, would avoid it; both lie outside the
  feature model.
- **No fade by distance yet.** A reflection that fades with its distance from the ground needs
  the placed vertex in the color stages, and the material hands the color stages no such node.
  `ReflectionPass` fades evenly, by the alpha of `reflectionColor`.
- **One uniform name, one value.** The uniforms are shared, so two passes that read
  `shadowLight` read the same light. A second light takes a renamed copy of the pass:
  `uniformNames`, as `MoonShadowPass` above does.
- **A light per sprite.** Uniforms hold for every sprite of a `FeatureSprites`, and a pass brings
  no data; sprites under different lights are sprites in different meshes.

## Binding uniforms to the scene graph

The planes and the light of the passes are uniforms in the local space of the sprites, a plane in
the form `dot(n, p) = d`. A ground mesh and a light, though, live in the scene graph, each in a
space of its own, and either of them — or the sprites — may move every frame. A **binding** works
the uniform out of a node every frame: `bindUniform(name, source)` hands the uniform `name` to a
`SpriteUniformSource`, and `update()` lets the source write it.

```ts check
import {FeatureSprites, lightOf, planeOf, ReflectionPass, ShadowPass, TexturedSpriteKind} from '@spearwolf/twopoint5d';
import {DirectionalLight, Mesh, MeshBasicNodeMaterial, PlaneGeometry, Scene} from 'three/webgpu';

const scene = new Scene();
const ground = new Mesh(new PlaneGeometry(400, 400), new MeshBasicNodeMaterial({transparent: true}));
ground.rotation.x = -Math.PI / 2;
scene.add(ground);

const sun = new DirectionalLight();
sun.position.set(-80, 160, 120);

const sprites = new FeatureSprites(TexturedSpriteKind, {capacity: 100, passes: [ReflectionPass, ShadowPass]});
scene.add(sprites);

// the shadow and the reflection follow the ground and the sun, wherever they and the sprites move
sprites.bindUniform('groundPlane', planeOf(ground));
sprites.bindUniform('mirrorPlane', planeOf(ground));
sprites.bindUniform('shadowLight', lightOf(sun));

// reflection < ground < shadow < sprites
sprites.passes['reflection']!.renderOrder = -3;
ground.renderOrder = -2;
sprites.passes['shadow']!.renderOrder = -1;

// once per frame, after the changes, before rendering
sprites.update();

sprites.dispose();
ground.geometry.dispose();
ground.material.dispose();
```

**`planeOf()`** writes a plane `[n.x, n.y, n.z, d]` — for `groundPlane`, `mirrorPlane` or a plane
uniform of one's own:

- `planeOf(node)` takes the local XY plane of the node, the normal +Z: the plane a
  `PlaneGeometry` lies in, its front face on the side the normal points to. A ground built as
  `rotation.x = -Math.PI / 2` has its normal at +Y. The node is read where it is in each frame —
  turned, moved, scaled unevenly, its parents included; its world matrix is refreshed for it.
- `planeOf(node, {plane})` takes `plane` in the local space of the node instead. The plane is
  copied, so a later change of it does not reach the source.
- `planeOf(plane)` takes a fixed three `Plane` in world space, copied as well. three's `Plane` is
  `dot(n, p) + constant = 0`, so `d` is `-constant`: the plane `y = 2` is `new Plane(new
  Vector3(0, 1, 0), -2)`.

The normal is not normalized; the features do not need it to be. **The sprites stand on the side
the normal points to**, and the hook of `ShadowPass` judges the light by it: turn the plane
over, and the shadow is left out. A `mirrorPlane` or `groundPlane` whose normal is `(0, 0, 0)` is
no plane: `ReflectionPass`, `BillboardReflectionPass`, `ShadowPass`, `SegmentShadowPass` and
`ImpostorShadowPass` draw nothing for it.

**`lightOf()`** writes a homogeneous light `[x, y, z, w]` for `shadowLight`:

- a `DirectionalLight`: `w = 0` and the direction *towards* the light, from its `target` to it.
  The light and its target are read where they are in each frame, the target outside the scene
  as well.
- any other node — a `PointLight`, a `SpotLight` (its cone is ignored), an `Object3D` that marks
  a lamp: `w = 1` and its position, a point light.

An `AmbientLight` or a `HemisphereLight` is taken as any node; its position means nothing, and
neither does the shadow it throws.

Both check what they are handed when they are called: `lightOf()` refuses a node that is no
`Object3D`, `planeOf()` a target that is neither an `Object3D` nor a `Plane`, options that are no
object and an `options.plane` that is no `Plane`, each with a `TypeError`, and a plane whose normal
or constant is no finite number with a `RangeError`.

The rules of `bindUniform()` and `unbindUniform()`:

- **Checks.** `bindUniform()` throws a `TypeError` for a name no feature of the sprites or their
  passes declares, for a source whose `type` is not the type of the uniform, and for something
  without a `type` of `vec3` or `vec4` and a `write()`. Nothing is bound when it throws.
- **One binding a name.** A second `bindUniform()` of a name replaces the source and keeps its
  place; the bindings run in the order they were made. `unbindUniform(name)` ends a binding, and
  the uniform keeps the value written last; without a binding it does nothing.
- **The binding wins.** `setUniform()` on a bound name writes the value, and the next `update()`
  overwrites it. It does not throw, so a start value set before the binding is fine.
- **Every pass.** The uniforms are shared, so a bound uniform reaches the sprites and every pass
  that reads it, a renamed one of a copy of `ShadowPass` included.
- **Ownership.** The nodes and the `Plane` a source reads stay the caller's. `dispose()` drops
  every binding, so the sprites hold no node after it; afterwards `bindUniform()` binds nothing and
  still throws a `TypeError` for something that is no source, and `unbindUniform()` does nothing, as
  `setUniform()` does.
- **A material handed in.** Bindings write into the uniforms of the material of the sprites, so they
  work with a `material` handed in as well — for the uniforms that material holds —, and never into
  a material put into the `material` slot later. A material shared by several
  `FeatureSprites` at different transforms shares its uniforms too, so their bindings overwrite
  each other and the last `update()` wins.

**The order of `update()`.** With bindings, `update()` first refreshes the world matrix of the
sprites and their parents and inverts it, then lets every source write its uniform, in the order
of the bindings, then judges the `visible` hook of every pass, and uploads the geometry last.
The hooks therefore judge the values the bindings wrote in the same call: a light bound below the
ground leaves the shadow out in that very frame. Without bindings and hooks `update()` is the
upload alone. A source or a hook that throws stops neither the others nor the upload; `update()`
throws what they threw at its end, naming the uniform or the pass.

`update()` refreshes the world matrices it reads itself, because the renderer runs
`scene.updateMatrixWorld()` only inside `render()`, after `update()`. A node moved after
`update()` in the same frame shows up one frame late — move first, then `update()`, then render.

**A source of one's own.** `SpriteUniformSource` is a `type` — `'vec3'` or `'vec4'`, the type of
the uniform it writes — and `write(out, worldToSprites)`. `out` is the vector of the uniform node
itself, and `worldToSprites` the inverse of the world matrix of the sprites, current for this
frame: the source writes its value in the local space of the sprites. `write()` runs every frame,
so it writes the fields of `out` and allocates nothing — no vector built per call, and no
fractional number handed across a call it makes, since V8 boxes such a value at a call it leaves
un-inlined. Scratch objects are built once, next to the source.

```ts check
import {FeatureSprites, type SpriteUniformSource, ShadowPass, TexturedSpriteKind} from '@spearwolf/twopoint5d';
import {Object3D} from 'three/webgpu';

// a lamp that hovers 40 units above a node, wherever the node goes
const hoverAbove = (node: Object3D): SpriteUniformSource => ({
  type: 'vec4',
  write(out, worldToSprites) {
    node.updateWorldMatrix(true, false);
    const p = node.matrixWorld.elements;
    const e = worldToSprites.elements;
    const y = p[13]! + 40;
    out.x = e[0]! * p[12]! + e[4]! * y + e[8]! * p[14]! + e[12]!;
    out.y = e[1]! * p[12]! + e[5]! * y + e[9]! * p[14]! + e[13]!;
    out.z = e[2]! * p[12]! + e[6]! * y + e[10]! * p[14]! + e[14]!;
    out.w = 1;
  },
});

const player = new Object3D();
const sprites = new FeatureSprites(TexturedSpriteKind, {passes: [ShadowPass]});
sprites.bindUniform('shadowLight', hoverAbove(player));
sprites.update();
sprites.dispose();
```

What does not work:

- **Sprites below the plane.** A sprite on the far side of the plane has no shadow, yet the
  projection draws one. Only a vertex knows its side, and a sprite that crosses the plane cannot
  be cut in the vertex shader.
- **A finite ground.** The plane is infinite, the ground mesh is not: a shadow beyond its edge
  hangs in the air. Clipping it to the mesh needs a stencil, or a clip in the fragment stage in
  the local space of the ground.
- **A light per sprite.** A binding writes a uniform, and a uniform holds for every sprite of a
  `FeatureSprites`; sprites under different lights are sprites in different meshes.

## Atlas frames on meshes of one's own

The frames of an atlas are not only for sprites. A road, a facade or a sky cylinder with a
`NodeMaterial` of its own reads them through an `AtlasFrameTable` and `sampleAtlasFrame()`:

```ts check
import {sampleAtlasFrame, atlasFrameTable, type TextureAtlas} from '@spearwolf/twopoint5d';
import {attribute, uv} from 'three/tsl';
import {MeshBasicNodeMaterial, type Texture} from 'three/webgpu';

declare const atlas: TextureAtlas;
declare const atlasTexture: Texture;

// index 0, 1, 2 — the order of the list
const frames = atlasFrameTable(atlas, ['road', 'boost', 'start']);

const material = new MeshBasicNodeMaterial();
material.colorNode = sampleAtlasFrame(atlasTexture, frames, attribute<'float'>('frame'), uv().mul(4), {
  origin: 'bottom-left',
  wrap: 'repeat',
  inset: 0.5,
});
```

**The table.** `atlasFrameTable(atlas)` takes every frame, the index of a frame its frame id —
a frame `DynamicAtlas#remove()` let go of is left out, and the frames after it move up one;
with a list of names, or a `RegExp` matched as `frameNames()` matches it, the index is the
position in that selection, and `indexOf(name)` answers it. `new AtlasFrameTable(frames)` takes
a list of atlas frames or bare `TextureCoords`. A frame takes three `vec4` of a uniform array —
the three texels of a frame in the animsMap: tex coords, `[width, height, flipDiagonal, 0]` (a `0`
where the animsMap keeps the end time), trim margins — so a turned, flipped or trimmed frame needs
nothing of the caller. `update()` reads the frames again after their `coords` changed and allocates
nothing; three uploads the array with every render. The table owns no GPU resource and has no
`dispose()`.

A table holds at most `AtlasFrameTable.MaxFrames`, 341 frames: WebGL 2 promises 16 KiB for a
uniform block, and the constructor refuses more with a `RangeError` — split them into several
tables. Every table a material samples takes one uniform block of the fragment shader, of which
WebGL 2 and WebGPU promise 12 and three takes some itself: a few tables per material are safe,
too many make the shader fail to build, which three reports on the console.

**Sampling.** Everything is worked out per fragment, nothing passes through a varying, so a
frame can repeat on a surface.

- `origin` is required. `'bottom-left'` is three's `uv()` on its own geometries, v counted
  upwards; `'top-left'` is the convention of `TextureCoords`.
- `wrap: 'clamp'` (the default) holds the uv at the edge of the frame, `'repeat'` repeats it; a
  pair `[u, v]` wraps each axis on its own — `['repeat', 'clamp']` runs a frame around a cylinder
  and keeps its top and bottom edges.
- `trim: 'mask'` (the default) lets the uv stand for the untrimmed sprite, as the quad of a sprite
  does: outside the part the packer cut the frame out of, the result is `vec4(0)` — the material
  needs transparency or an alpha test for it. `'stretch'` lays the trimmed area over the whole uv.
- `inset` keeps the lookup that many texels of the drawn frame away from its edges, so that a
  linear sample, or a nearest one right at a wrap, does not reach the frame beside it in the atlas.
- The index may be a number, an int node or a float node, which is rounded to the nearest frame, a
  half up, on WebGPU and WebGL 2 alike: 2.5 draws frame 3. Every index is clamped to the frames of
  the table, **silently**: an index past the last frame draws the last frame.

`atlasTexture` is the image of the atlas loaded with `flipY = false`, as `TextureFactory` and
`TextureStore` load it; with `flipY = true` every frame is read from the wrong place, and nothing
checks it.

**Mipmaps.** With a `minFilter` that reads mipmaps the sample takes explicit gradients from the uv
before the wrap, so a repeated frame shows no seam of the smallest mip level along its wraps; the
filter is read when the graph is built. The smaller mip levels of an atlas still mix neighbouring
frames — sample an atlas with mipmaps only when its packer pads or extrudes the frames. A surface
that repeats one image is better served by that image as a texture of its own with
`RepeatWrapping`.

## Glow: emissive sprites with bloom

A sprite glows — a neon sign, a laser, a spark, an emissive light — when its color is brighter
than white and the stage it is drawn in blooms. Nothing beyond the built-in parts is needed:

- `Tint` writes a float color, and nothing in the material clamps it: a tint above 1 draws a color
  above white.
- `Stage2D` renders through three's `pass()`, whose target holds half floats, so that color
  survives into the composition of the stages.
- `createBloomOutputNodeBuilder({threshold: 1})` lets only what is brighter than white into the
  bloom. A sprite at or below white — a texel of 255 under a tint of 1 — stays out of it.

```ts check
import {
  createBloomOutputNodeBuilder,
  type Display,
  FeatureSprites,
  OrthographicProjection,
  Stage2D,
  StageRenderer,
  TexturedSpriteKind,
} from '@spearwolf/twopoint5d';
import {RenderPipeline} from 'three/webgpu';

declare const display: Display;

const stage = new Stage2D(new OrthographicProjection('xy|bottom-left'));
const stageRenderer = new StageRenderer(display).add(stage);
const pipeline = new RenderPipeline(display.renderer!);
const withGlow = createBloomOutputNodeBuilder({strength: 1.2, radius: 0.4, threshold: 1});
stageRenderer.pipeline = pipeline;
stageRenderer.buildOutputNode = withGlow;

const sprites = new FeatureSprites(TexturedSpriteKind, {capacity: 100});
stage.scene.add(sprites);

const neon = sprites.createSprite();
if (neon != null) {
  neon.setSize(64, 16);
  // four times as bright as the color map: a luminance of 3.07, far above the threshold
  neon.setColorValues(4, 3, 1, 1);
}
const plain = sprites.createSprite();
if (plain != null) {
  plain.setSize(64, 16);
  plain.setPosition(0, -32);
  // at most white: no glow
  plain.setColorValues(1, 1, 1, 1);
}
sprites.update();

// teardown: the renderer lets go first, then the builder and the pipeline go
stageRenderer.dispose();
withGlow.dispose();
pipeline.dispose();
sprites.dispose();
```

**Brightness is luminance.** The threshold compares the luminance of the linear color,
`0.2126 r + 0.7152 g + 0.0722 b`, not its brightest channel. `[4, 3, 1]` has a luminance of 3.07
and glows; a pure red `[4, 0, 0]` has 0.85 and does **not**, a pure blue `[0, 0, 4]` has 0.29. A
saturated color needs a factor of about `threshold / coefficient` to pass — 5 for red, 14 for
blue — or a little white mixed in: `[4, 1, 1]` has 1.64. The tint multiplies the color map, so a
dark texel needs a larger factor than a white one.

**The glowing area counts, not only the luminance.** A pixel above the threshold goes into the
bloom with its whole color, not with what it has above the threshold, and the bloom blurs it
through five mips — from half the resolution of the screen down to a thirty-second — and adds
them up. A small sprite above white gets a halo. A full-width strip above white — a copper bar, a
laser across the screen, a bright floor — fills the large mips as well and fogs the whole screen.
Keep what glows small: draw a wide strip at or below white and give a thin core of it the tint
above white.

- The sprite itself draws clamped to its brightest color where it is above 1, unless the renderer
  tone-maps (`renderer.toneMapping`), which compresses it and keeps its hue.
- A `Flash` towards a color above white glows too: `setFlash(4, 4, 4, 1)` is a hit flash that
  blooms.
- `Fade` and the alpha of the tint fade the glow with the sprite on a material with
  `transparent: true`.
- The bloom holds for the whole stage: a sprite of another stage, or a mesh of one's own above
  white, glows as well. A threshold below 1 lets bright sprites that are not meant to glow into the
  bloom.

### Glow that is its own output: `Emissive` and `createEmissiveBloom()`

The recipe above brightens the sprite itself and lets a threshold pick what blooms. What it cannot
do: glow from an emission map of its own, and glow without the sprite getting brighter. `Emissive`
gives a sprite an `emission` color and an intensity (`setEmission(1, 0.3, 0.1, 4)`, a glow in the
color of the sprite times that), and `EmissiveMap` beside it takes the glow from an `emissiveMap`
laid out as the color atlas, so only the lit texels glow, in the color of the map. A kind with
`Emissive` writes its emission to an `emissive` output of the material, and
`createEmissiveBloom()` of a stage blooms that output alone:

```ts check
import {
  AtlasFrame,
  createEmissiveBloom,
  defineSprite,
  Emissive,
  EmissiveMap,
  FeatureSprites,
  FlatPlacement,
  InstancePosition,
  OrthographicProjection,
  QuadBase,
  QuadSize,
  Stage2D,
  TextureColor,
} from '@spearwolf/twopoint5d';
import type {Texture} from 'three/webgpu';

declare const colorMap: Texture; // robot.png
declare const emissiveMap: Texture; // robot-glow.png: the same frames in the same places, lit texels only

const Robot = defineSprite({
  base: QuadBase,
  features: [InstancePosition, FlatPlacement, QuadSize, AtlasFrame, TextureColor, Emissive, EmissiveMap],
});

const level = new Stage2D(new OrthographicProjection('xy|bottom-left'));
level.postProcess = createEmissiveBloom({strength: 1.2, radius: 0.5});

const robots = new FeatureSprites(Robot, {capacity: 16, textures: {colorMap, emissiveMap}});
level.scene.add(robots);

const robot = robots.createSprite();
if (robot != null) {
  robot.setSize(64, 64);
  // the lit texels of the map glow in their color, four times as strong
  robot.setEmission(1, 1, 1, 4);
}
robots.update();

// teardown: the stage releases the bloom it built
level.dispose();
robots.dispose();
```

A mesh of one's own glows on such a stage by its material, through the `emissive` that three's
materials already have — a laptop screen, a lamp, the lines of a grid:

```ts check
import {createEmissiveBloom, OrthographicProjection, Stage2D} from '@spearwolf/twopoint5d';
import {vec3} from 'three/tsl';
import {Mesh, MeshBasicNodeMaterial, type Node, PlaneGeometry} from 'three/webgpu';

const level = new Stage2D(new OrthographicProjection('xy|bottom-left'));
level.postProcess = createEmissiveBloom({strength: 1.2, radius: 0.5});

// a screen that glows magenta, four times as strong: the emissiveNode is what blooms. three reads
// the emissiveNode of every node material; @types/three declares it on the lit ones only
const screenLook = new MeshBasicNodeMaterial({color: 0x202020}) as MeshBasicNodeMaterial & {emissiveNode: Node | null};
screenLook.emissiveNode = vec3(1, 0.2, 1).mul(4);
const screen = new Mesh(new PlaneGeometry(64, 40), screenLook);
level.scene.add(screen);

// teardown: the stage releases the bloom it built; the mesh is yours
level.dispose();
screen.geometry.dispose();
screenLook.dispose();
```

- Only what a material emits blooms. A sprite emits by `Emissive`, and its color stays what the
  color stages made of it. A mesh of one's own emits by the `emissive` of its material: the
  `emissiveNode` of a node material, or `emissive × emissiveIntensity` and the `emissiveMap` of a
  lit material such as `MeshStandardMaterial`; three adds that emission to the mesh's color as
  well, so the mesh shows its emission in its color and blooms by it. A sprite without `Emissive`, a tile, a mesh whose
  material sets no emission — a `MeshBasicMaterial`, a black `emissive` — emits nothing, and what
  is drawn in front of a glowing object hides its glow as it hides its color.
- The glow blends as the color of its material does, in front and behind: an opaque material
  covers the glow behind it wholly, the soft edge of its color map included; one with
  `transparent: true` at alpha 0.5 halves it, and its own glow fades with `Fade`, the alpha of its
  tint and the `opacity` of its material; one with `AdditiveBlending` leaves it and adds its own.
- `strength` and `radius` go to the `bloom()` of three.js, its threshold is 0: the emission is the
  selection. Both are checked when `createEmissiveBloom()` is called.
- The emission is a value above white where it says so: the intensity multiplies it, and the pass
  target holds half floats.
- The glow is added to the color of the stage. Where the stage draws nothing, the glow brings a
  coverage of its own — its brightest channel, up to 1 —, so a layer of a director lets the slots
  below it show through beyond its glow, and under the glow lies over them as a light of that
  coverage.
- A kind with `Emissive` on a stage without this post-process draws its color exactly as without
  `Emissive`.

**Which one?** The tint above white with `createBloomOutputNodeBuilder({threshold: 1})` is the
recipe for a sprite that is meant to be brighter than white anyway — a neon sign, a laser, a
flash —, and it blooms every stage of the renderer. `Emissive` with `createEmissiveBloom()` is for
a glow that is not the sprite's brightness: texels of a map, a figure that stays dark where it
does not shine, a glow in a color other than the sprite's, a bloom on one stage alone. The two
combine: a stage with `createEmissiveBloom()` beside a renderer with a builder blooms both ways.

## Performance

- The setters of the features allocate nothing per call: they hand their values on in a scratch
  tuple, and `createSprite()` allocates the sprite and nothing else — on a full pool, once it has
  warned, nothing at all.
- A sprite that changes its frame every frame takes `prepareSpriteFrame()` once per atlas frame
  and `setPreparedFrame()` per sprite.
- `sortBy()` by a name and `sortByViewDepth()` allocate nothing once their scratch is there —
  the first sort allocates it, and it grows only with the capacity. A kind that sorted once and
  will not sort again for a long while gives it back with
  `sprites.spritePool?.releaseSortScratch()`. 10 000 sprites sort in about 0.1 ms when the order
  holds, 0.5 ms with ten of them out of line, 1.1 ms by the view depth under a circling camera and
  1.3 ms from a random order; the upload after a sort that moved them is the larger price (see "Draw
  order: sorting the sprites").
- Under `grow: true` a `createSprite()` that finds room allocates the sprite and nothing else, and
  `update()` after a growth allocates nothing; the growth itself is the hitch, copying and uploading
  every sprite the mesh holds (see "FeatureSprites").
- A pick of `SpritePicker` draws the listed meshes into one pixel and copies one handle per sprite
  of them; it allocates its promise, a copy of the pointer and of the list, and three's read back
  per call — a tool for clicks and hover, not for every sprite every frame (see "Picking: which
  sprite is under the pointer").
- A sprite hidden by `Visible` costs no fragment, but its vertices still run through the vertex
  shader; a sprite hidden for good is freed (see "Showing and hiding sprites").
- Keep a hot loop to the sprites of one kind (see "Defining a kind").
- Call `update()` once per frame, after all writes and before rendering. It allocates nothing,
  with bindings and `visible` hooks as well; the allocation spec holds a plane and a light
  binding to it.

## Migrating from TexturedSprites and AnimatedSprites

`TexturedSprites` and `AnimatedSprites`, with their geometries, materials and descriptors and
`BaseSprite`, are gone. `FeatureSprites` with `TexturedSpriteKind` or `AnimatedSpriteKind` draws
the same pixels, and the sprite handles keep their attribute and method names.

| before | after |
| --- | --- |
| `new TexturedSprites(capacity, texture)` | `new FeatureSprites(TexturedSpriteKind, {capacity, textures: {colorMap: texture}})` |
| `new TexturedSprites(n, {renderAsBillboards: true})` | `new FeatureSprites(TexturedSpriteKind, {capacity: n, placement: BillboardPlacement})` |
| `material.renderAsBillboards = b` | `sprites.placement = b ? BillboardPlacement : FlatPlacement` |
| `sprites.texture = t`, `material.colorMap = t` | `sprites.setTexture('colorMap', t)` |
| `sprites.texture`, `material.colorMap`, `material.animsMap` | `sprites.getTexture('colorMap')`, `sprites.getTexture('animsMap')` |
| `material.animsMap = t` | `sprites.setTexture('animsMap', t)` |
| `new AnimatedSpritesMaterial({colorMap, animsMap, time})` | `new FeatureSpritesMaterial(AnimatedSpriteKind, {textures: {colorMap, animsMap}, uniforms: {time}})` |
| `material.time = t` | `sprites.setUniform('time', t)` |
| `material.time` | `sprites.uniforms!['time']!.value`, a `number` |
| `material.touchAnimsMap()` | `sprites.touchTexture('animsMap')` |
| `new TexturedSpritesGeometry(n, [hw, hh, ox, oy])` | `new FeatureSpritesGeometry(TexturedSpriteKind, {capacity: n, baseArgs: [hw, hh, ox, oy]})` |
| `new AnimatedSpritesGeometry(n, [hw, hh])` | `new FeatureSpritesGeometry(AnimatedSpriteKind, {capacity: n, baseArgs: [hw, hh]})` |
| `new TexturedSpritesMaterial({colorMap, transparent: true})` | `new FeatureSpritesMaterial(TexturedSpriteKind, {textures: {colorMap}, transparent: true})` |
| `TexturedSpritesGeometryParameters`, `AnimatedSpritesGeometryParameters` | `FeatureSpritesGeometryParameters` |
| `TexturedSpritesMaterialParameters`, `AnimatedSpritesMaterialParameters` | `FeatureSpritesMaterialParameters`; the options of the mesh: `FeatureSpritesOptions` |
| `TexturedSpritesMakeBaseSpriteArgs`, `AnimatedSpritesMakeBaseSpriteArgs` | `QuadBaseArgs` |
| `TexturedSpritesPool`, `AnimatedSpritesPool` | `VertexObjectPool<TexturedSprite>`, `VertexObjectPool<AnimatedSprite>` |
| `BaseSprite`, `BaseSpriteDescriptor` | `QuadBase`, `QuadBase.description` |
| `TexturedSpriteDescriptor`, `AnimatedSpriteDescriptor` | `TexturedSpriteKind.description`, `AnimatedSpriteKind.description` |
| `material.rotationNode = node` and the other node setters | a feature of your own in the slot (see "Writing a feature") |
| `TAttributeNode*` types, `*AttributeName` statics | — (`Node<'vec3'>` and the attribute names of the features) |
