# Proposal: octahedral impostors — a 3D object as one sprite, cut to its content

Status: **implemented** — see the guide part
["Impostors: a 3D object as a sprite"](../sprites.md#impostors-a-3d-object-as-a-sprite) with
["The shadow of an impostor"](../sprites.md#the-shadow-of-an-impostor), and
["Cut to the content: `FrameHull`"](../sprites.md#cut-to-the-content-framehull) in `docs/sprites.md`; held by
the specs in `src/sprites/impostor/`, `src/sprites/cutHull.spec.ts` and `src/sprites/features/FrameHull.spec.ts`
and by the browser tests
[`sprites-impostor.test.js`](../../../twopoint5d-testing/test/sprites-impostor.test.js) and
[`sprites-frame-hull.test.js`](../../../twopoint5d-testing/test/sprites-frame-hull.test.js); shown in the
lookbook demo `palm-grove`, `/lookbook/demos/palm-grove` (§8). Open: a pass that mirrors an impostor (§3.4)
and a lone point at the rim of the quad (§4.3), both listed in §8 of
[`sprite-and-texture-roadmap.md`](sprite-and-texture-roadmap.md). It replaces the verdict "octahedral
impostors: not recommended" of that proposal's §5; §2.5 says what changed.

Where the build left the first draft, each stated now in the section named:

1. **The far cut lies at 16 px, not 32**: the fastest of 16, 32 and 64 px in each view, or as fast, and 7 % faster
   than 32 px on the Radeon where the sprites are small (§2.4).
2. **The strip stays though the RTX draws it 1 % slower than the rectangle in view B**: within the spread, and the
   weak GPU, which stands for phones and laptops, draws it faster in both views (§2.3, §7).
3. **The blend trusts each picture by how near its surface lies to the point, divides by at least 0.05 in place of
   adding 0.1, spreads its threshold by ±0.1 in place of ±0.2, and raises no alpha with the level**: set on the
   palms, they take away a stray arc under the foot and the doubled fronds (§4.4).
4. **The fragment works out where its ray meets each plane, from one interpolated point of the quad**, in place
   of a homogeneous varying per picture: the depth correction casts that ray anyway (§2.2, §4.2).
5. **The cut is made from points in space with their depth, from the surface texture, for a far camera and one 6
   radii off, over as many directions per triangle as the content moves**: outlines in the plane of a picture
   and seven directions let content out of the strip (§4.1, §4.3).
6. **`cutHull.ts` lies in `src/sprites/`**, since `FrameHull` cuts by it too, without the impostor (§5).
7. **`ImpostorSheet` is exported as a type**: the declarations of the build leave out its internal constructor,
   so the published class could be called without arguments; `bakeImpostor()` alone builds a sheet (§3.1).
8. **`ImpostorShadowPass` leaves out `impostorView` alone and brings an alpha test of its own**: `without`
   refuses a name the kind does not hold, and a pass material has no alpha test of the sprites (§3.4).
9. **No ready-made pass mirrors an impostor, and both reflection passes refuse one, naming none**: `ReflectionPass`
   would mirror `palm_tall` 1.3 to 1.4 times too large, so `MirrorAtPlane` refuses every fold that keeps
   `ImpostorView` (§3.4). Open.
10. **The demo throws its shadows into three maps, not one**: a single map of 8192² (85 MB) still broke into
    stairs near a camera on a phone, and a near and a far map left the far map's 0.61 m texels wherever the
    near one did not reach, from above nearly everywhere (§8.3).
11. **The demo bakes at 256 texels on a canvas above 1000 device pixels where the device has 8 GB, and elsewhere
    lets a texel cover 2 pixels and plants 10 m apart near the flight**: the hand-over lies as much farther out
    as the canvas is higher, and the number of meshes grows with its square (§8.3).
12. **`wave({weight: 'top'})` beside `FrameHull` is documented, not refused**: the uv follows the vertex and
    nothing is cut off, only the profile of the bend changes, and swaying grass is the main case of the cut
    (§3.5).
13. **The cuts of `FrameHull` lie 204 entries to a row, at most 2048 rows**: a texture past the limit of the
    device makes the sprites vanish, under WebGL 2 without a word (§3.5).
14. **The mask of `FrameHull` takes two cells a pixel, grown by a cell, at least half a pixel**: grown by a whole
    pixel, the cut of the leaf of the browser test takes 0.570 of its quad in place of 0.505 (§3.5).

A billboard shows one picture of a tree, and `tableFrame({views: n})` one of `n` around its axis.
Both give themselves away as soon as the camera rises: from above, a palm is a star of fronds, and
no picture taken from the side can show that. An octahedral impostor holds the object seen from the
whole upper hemisphere, and draws for each sprite the three pictures nearest to the direction the
camera sees it from, blended. Ten thousand palms are one draw call, and the camera may fly over
them.

The second half is as important as the first: the quad of such a sprite is mostly empty. A palm
fills about a third of its square, and every empty pixel still runs the fragment shader before the
alpha test throws it away. So the sprite is not a quad. It is a strip of eight bands, each as wide
as the content behind it, worked out from the pictures once and looked up by the vertex shader.

## 1. Goal

| who | what they get | § |
| --- | --- | --- |
| a forest, a field of rocks, a crowd of statues under a free camera | `bakeImpostor(renderer, object)` and `ImpostorSpriteKind` | 3.1, 3.2 |
| the same, in the sun | light per pixel from baked normals, also under a `Yaw` per sprite | 3.3 |
| its shadow on the ground | `ImpostorShadowPass`: the object as the light sees it, not as the camera does | 3.4 |
| the fill rate | the content-cut strip, automatic, with no knob to set | 2.3, 4.3 |
| ordinary sprites with much empty frame | `FrameHull`: the same cut for the frames of a frame table | 3.5 |

Measures of success, each with what holds it:

- A forest of 10 000 sprites of one object is one draw call, uploads nothing per frame, and
  allocates nothing per frame. *Held:* 10 000 sprites of `palm_tall` in one `FeatureSprites` with
  `attributeUsage: {static: ['position']}`, under a camera that circles: one draw call a frame and 0 bytes
  written to a vertex buffer over 120 frames, under WebGPU and under WebGL 2; only the uniforms of the camera
  change. Measured on 2026-12-18 in headless Chromium 159 through Playwright on the RTX 4070 Ti, the built
  library, the sheet baked in the page, 1280 × 720, 30 frames before the 120 counted. The draw calls are
  `renderer.info.render.drawCalls`: 2 a frame, 1 with the grove hidden — three's output pass to the canvas —,
  so the grove is one. The bytes are counted by wrapping, under WebGPU, `device.queue.writeBuffer()` and
  summing the writes into buffers whose `usage` has `GPUBufferUsage.VERTEX`, under WebGL 2 `bufferData()`
  and `bufferSubData()` on `ARRAY_BUFFER`: 0 in 120 frames under both, against 2 280 and 7 680 bytes written
  to the uniform buffers. `update()` of the impostor features allocates nothing per call, held by
  `src/sprites/hot-path-allocations.spec.ts`.
- The rasterized area is at most 0.55 of the square of the view, averaged over all directions, for
  the palm of the demo. *Held* for the palm of the demo read as the mean of its three growths: 0.45, 0.61 and
  0.48, 0.51 together (§2.3). `palm_young` alone stays above 0.55: a squat ball of fronds, its content grown
  by one cell takes 0.57 of the square already, and no strip covers less than that. At the start of the demo
  the strips cover 0.45 of the squares on the screen (§8.4); the browser test holds the tree of §4.4 to 0.55.
- Under a camera that circles at constant height no sprite pops: between two frames of the orbit the
  picture changes by at most twice the median change. *Held:* 1.27 times at most, against 1.12 for the mesh
  itself, the worst of orbits at 25° and 45° on the four subjects of §4.4 under WebGPU on the RTX 4070 Ti, 1.35
  under WebGL 2 (2026-12-17); "does not pop" in `sprites-impostor.test.js` holds it to 2 under every launcher.
- WebGPU and WebGL 2 draw the same picture, within the tolerance the browser tests use. *Held:* every case of
  both browser tests passes with one set of bounds under Chromium with WebGPU and under WebGL 2 in Chromium,
  Firefox and WebKit. The overlap with the mesh is 0.882 / 0.882 / 0.836 / 0.760 at 256 / 64 / 32 / 16 px
  under WebGPU and 0.882 / 0.882 / 0.839 / 0.763 under WebGL 2 in Chromium, each the mean of 8 and 60 radii
  off (§4.4, 2026-12-17).

## 2. Concepts

### 2.1 The sheet: the upper hemisphere, unfolded into a square

`views × views` pictures of the object lie in one square texture. The direction a picture was taken
from follows from its cell alone, through the hemi-octahedral map: the upper half of an octahedron,
flattened and turned by 45°, fills the square exactly. The horizon is the border, the zenith the
middle.

```
encode  d (unit, y ≥ 0)   p = d.xz / (|d.x| + |d.y| + |d.z|),   uv = (p.x + p.y, p.x − p.y)     in [−1, 1]²
decode  uv in [−1, 1]²    p = (uv.x + uv.y, uv.x − uv.y) / 2,   d = normalize(p.x, 1 − |p.x| − |p.y|, p.y)
```

No trigonometry, no poles with wasted cells, and neighbours in the square are neighbours on the
sphere, which is what makes the blend below cheap. A direction below the horizon is taken at the
horizon.

How far a direction is from the nearest picture, measured over 20 000 random directions:

| `views` | pictures | mean | worst |
| --- | --- | --- | --- |
| 8 | 64 | 8.5° | 18.6° |
| **12** (default) | 144 | 5.5° | 12.1° |
| 16 | 256 | 4.0° | 9.0° |

All pictures are orthographic and framed by one bounding sphere, so every cell has the same scale
and a change of cell never changes the size of the object.

### 2.2 Three pictures, one blend

The direction to the camera falls into a triangle of three neighbouring cells. Its barycentric
weights blend their pictures. At a border between triangles the weight of the picture that changes
is 0, so the blend is continuous. Three pictures are enough; the bilinear alternative takes four.

Each picture lies in a plane of its own, across the direction it was taken from. The fragment looks
each one up where its ray, from the eye through its place on the quad, meets that plane, exactly at every
pixel (§4.2), so the three pictures agree about where the trunk stands.

That is right for what lies in the plane. A frond that reaches out of it stands at a different place
in each picture, no picture alone carries more than half of the weight, and the alpha test cuts the
frond off. So the blend needs the depth the sheet carries: it says where the ray meets the object,
and all three pictures are read there (§4.4). Without it, thin parts are missing and pop in and
out.

### 2.3 The cut: a strip of eight bands

The quad is cut into eight horizontal bands. Each of the nine lines between them has a height, a
left and a right end, chosen so that the strip covers every pixel with content and as little else as
possible.

Measured on a synthetic palm (89 900 points: a leaning trunk and 18 arched fronds; 12 × 12 views), as a
share of the square of the view. Each cut is worked out as §4.3 says, for a camera at any distance from 6
radii on:

| shape | vertices | horizon to 15° | 15–35° | 35–60° | above 60° | mean |
| --- | --- | --- | --- | --- | --- | --- |
| the square | 4 | 1 | 1 | 1 | 1 | 1 |
| the tight rectangle | 4 | 0.71 | 0.73 | 0.71 | 0.72 | 0.71 |
| separate rectangles, 8 | 32 | 0.41 | 0.47 | 0.54 | 0.60 | 0.49 |
| strip, 4 bands | 10 | 0.49 | 0.54 | 0.58 | 0.61 | 0.54 |
| **strip, 8 bands** | **18** | **0.44** | **0.50** | **0.55** | **0.59** | **0.51** |
| strip, 16 bands | 34 | 0.41 | 0.48 | 0.53 | 0.58 | 0.49 |
| the content, grown by one cell: the bound | — | 0.37 | 0.44 | 0.51 | 0.56 | 0.46 |
| the content itself | — | 0.31 | 0.38 | 0.45 | 0.51 | 0.40 |

The content is that of the three pictures from all directions of their triangle, so it is more than one
view shows. The same on the three palms of the demo (§8.2):

| palm | shape | horizon to 15° | 15–35° | 35–60° | above 60° | mean |
| --- | --- | --- | --- | --- | --- | --- |
| `palm_tall` | tight rectangle | 0.69 | 0.70 | 0.67 | 0.58 | 0.67 |
| | **strip, 8 bands** | **0.42** | **0.45** | **0.48** | **0.48** | **0.45** |
| | content | 0.32 | 0.35 | 0.38 | 0.40 | 0.36 |
| `palm_young` | tight rectangle | 0.63 | 0.73 | 0.81 | 0.88 | 0.74 |
| | **strip, 8 bands** | **0.52** | **0.60** | **0.66** | **0.73** | **0.61** |
| | content | 0.41 | 0.49 | 0.56 | 0.64 | 0.51 |
| `palm_pair` | tight rectangle | 0.65 | 0.66 | 0.64 | 0.65 | 0.65 |
| | **strip, 8 bands** | **0.47** | **0.48** | **0.48** | **0.52** | **0.48** |
| | content | 0.35 | 0.37 | 0.38 | 0.42 | 0.38 |

The mean of the three strips is 0.51, the measure of §1.

**On the GPU.** A grove of 10 000 of these palms, the three in equal shares on a disc of radius 400 m, at least
4 m apart, yaw random, scale 0.8 to 1.2, drawn at 1920 × 1080 with a field of view of 40°. View A stands
2 m above the ground at the rim and looks at the middle, view B 120 m up and looks down at it at 45°. GPU
time of the frame in ms, median of 360 frames or more; area as a share of that of the square, which is 12.5
screens in view A and 3.4 in view B:

| shape | triangles per sprite | area A / B | Radeon 610M, A / B | RTX 4070 Ti, A / B |
| --- | --- | --- | --- | --- |
| the square | 2 | 1 / 1 | 23.14 / 11.19 | 0.381 / 0.222 |
| the square, on the strip's base | 16 | 1 / 1 | 25.10 / 12.92 | 0.424 / 0.267 |
| the tight rectangle | 2 | 0.67 / 0.68 | 17.39 / 8.51 | 0.290 / 0.167 |
| the tight rectangle, on the strip's base | 16, of which 14 without area | 0.67 / 0.68 | 17.56 / 8.66 | 0.301 / 0.177 |
| **strip, 8 bands**, far cut at 16 px (§2.4) | 16 | **0.43 / 0.49** | **12.66 / 7.81** | **0.223 / 0.168** |
| ground and sky alone | — | — | 0.21 / 0.33 | 0.009 / 0.014 |

Measured on 2026-12-17 with timestamp queries, WebGPU in Chromium 159 on Vulkan under Linux. The Radeon is
the integrated GPU of a Ryzen 9 7900X3D, with two compute units. The middle half of the frames of a row lies
within 0.03 ms on the Radeon and 0.004 ms on the RTX.

On the Radeon the strip takes 27 % less time than the rectangle of two triangles in view A and 8 % less in
view B. On the RTX it takes 23 % less in view A; in view B the two are equal within the spread, the strip the
slower one by 1 %, in nearly every burst of frames.

**Why the strip stays.** The rule: it has to be faster than the rectangle on the Radeon in both views, since the
weak GPU is the one that stands for phones and laptops, and on the RTX faster or equal within the spread. It is
faster in three of the four and equal within the spread in the fourth, RTX in view B, where the 1 % is 0.002 ms.

Vertices cost little on the Radeon in views A and B: fourteen triangles without area add 0.16 to 0.17 ms, 1 to
2 %. In view C of §2.4, where the sprites are small, they add 0.37 ms, 6 %. On the RTX they add 0.01 ms in each
view, 4 to 6 % of its shorter frames. The edges between the bands cost more: the square in sixteen triangles
takes 1.7 to 2.0 ms longer on the Radeon than in two, for the same pixels. The likely cause is the blocks of
2 × 2 pixels on an edge, which are shaded for both triangles.

500 of these palms in view B, 57 of them in the picture, take 2.24 ms as `InstancedMesh`es of 2.4 million
triangles with a lambert light on the Radeon and 0.71 ms as impostors; on the RTX 0.174 and 0.022 ms.

**A strip, not separate rectangles.** Rectangles of different width meet in T-junctions: a corner of
one lies on the edge of the next, the two edges are rounded apart on a turned quad, and single
pixels of sky show through the trunk. The strip shares both vertices of every line, so it is
watertight and no pixel is drawn twice. It costs less than 0.02 of the square and saves 14 vertices. It is
also a base the library has: `gridBase({columns: 1, rows: 8})`.

**One cut per triangle of cells, not per picture.** The sprite shows three pictures at once and has
to cover all three. Taking the union in the shader reads three cuts per vertex, and is wrong high
up: near the zenith neighbouring pictures are rolled against each other, and the bands of one do not
line up with those of the next. So the bake works the union out for each triangle, in the plane of
the drawn quad. There are `2 · (views − 1)²` triangles, 242 for 12 views, and the vertex shader
reads one texel.

### 2.4 Far away, fewer triangles

Sixteen triangles on a palm ten pixels high cost more than they save: a GPU shades in blocks of 2 ×
2 pixels, and a sliver fills few of them. Below a height on the screen the vertex shader folds the
inner lines onto the top one, and the tight rectangle of the same triangle of cells remains: two
triangles with area, fourteen without. The same geometry, the same draw call, no popping, since both
shapes cover all the content. The threshold is a constant, `LEAST_STRIP_HEIGHT` in `ImpostorHull.ts`:
16 device pixels.

Measured as in §2.3, in ms. View C sees the whole grove from 900 m, at 30° above the horizon: the squares of the
palms are 5 to 37 px high, half of them less than 16 px, and all but 1 % less than 32 px.

| far cut | area A / B / C | Radeon 610M, A / B / C | RTX 4070 Ti, A / B / C |
| --- | --- | --- | --- |
| none | 0.43 / 0.49 / 0.48 | 12.66 / 7.81 / 6.10 | 0.224 / 0.168 / 0.146 |
| **16 px** | 0.43 / 0.49 / 0.52 | 12.66 / 7.81 / 6.03 | 0.223 / 0.168 / 0.143 |
| 32 px | 0.44 / 0.49 / 0.68 | 12.86 / 7.81 / 6.48 | 0.227 / 0.168 / 0.159 |
| 64 px | 0.48 / 0.51 / 0.68 | 13.35 / 7.84 / 6.50 | 0.239 / 0.169 / 0.160 |
| the rectangle of two triangles | 0.67 / 0.68 / 0.68 | 17.39 / 8.51 / 6.13 | 0.290 / 0.167 / 0.151 |

16 px is the fastest of the four or equal to it in each view: in view C it takes 7 % less time than 32 px on the
Radeon and 10 % less on the RTX, and is ahead of the rectangle of two triangles, which 32 px is not. Below 16 px
folding pays, but little: 1 % on the Radeon, 2 % on the RTX. In view C the middle half of the frames lies within
0.04 ms on the Radeon and 0.013 ms on the RTX, whose times shift together from one run to the next.

### 2.5 What changed since the roadmap refused this

The roadmap named two reasons: "an offline baking pipeline and a shader nobody reads".

- **No offline pipeline.** The bake is a function call on a three.js object, at load, on the
  renderer the page has anyway. There is no file format and no tool.
- **The shader stays behind the feature model.** A user spreads `sheet.options` into
  `FeatureSprites`, and the pieces are ordinary sprite features that combine with `Tint`, `Fade`,
  `Visible` and passes.

Its answer, directional frames, stays the right one where the camera keeps its height: pixel art,
eight views, a boomer shooter. The catalog entries name each other under "Not for".

### 2.6 What the reference shows

The wish comes with a series of stills from a short explainer video about the trees of an open-world
game. They are not part of the repository, and nothing of them goes into it. They show four ideas,
and this is where each is answered: the waste of plain quads (§2.3), the quad cut into bands (§2.3),
the hemisphere of pictures and its sheet (§2.1), three cells blended by the direction of the camera
(§2.2).

## 3. API

### 3.1 `bakeImpostor()` and `ImpostorSheet`

```ts
export interface BakeImpostorOptions {
  /** Pictures along each side of the sheet, a whole number from 4 to 24. Default 12. */
  readonly views?: number;
  /** Texels along each side of a picture, a power of 2 from 32 to 512. Default 128. */
  readonly cellSize?: number;
}

export function bakeImpostor(
  renderer: WebGPURenderer,
  object: Object3D,
  options?: BakeImpostorOptions,
): Promise<ImpostorSheet>;

// exported as a type: bakeImpostor() builds every sheet
declare class ImpostorSheet {
  readonly views: number;
  readonly cellSize: number;
  /** The bounding sphere of the object, in the space of the object. */
  readonly center: Readonly<Vector3>;
  readonly radius: number;
  /** What `new FeatureSprites(ImpostorSpriteKind, …)` takes; throws once the sheet is disposed. */
  readonly options: ImpostorSpriteOptions;
  dispose(): void;
}

interface ImpostorSpriteOptions {
  readonly textures: {impostorColor: Texture; impostorSurface: Texture; impostorHulls: Texture};
  readonly uniforms: {impostorSheet: [views, cellSize, radius, 0]; impostorCenter: [x, y, z]};
  readonly alphaTest: 0.5;
}
```

```ts
const sheet = await bakeImpostor(renderer, palm);

const grove = new FeatureSprites(ImpostorSpriteKind, {
  capacity: 10_000,
  ...sheet.options,
  attributeUsage: {static: ['position']},
});
grove.bindUniform('impostorSun', lightOf(sun));

for (const {x, z} of places) {
  const tree = grove.createSprite()!;
  tree.setPosition(x, 0, z);
  tree.yaw = random() * Math.PI * 2;
  tree.scale = 0.8 + random() * 0.5;
}
```

- The origin of the sprite is the origin of the object: a palm modelled with its foot at `(0, 0, 0)`
  stands on the position of its sprite.
- The bake takes the colour of the materials before any light, with maps, vertex colours and alpha
  test. An object of `MeshBasicMaterial`s with painted or baked light keeps it.
- The object is read as it stands, off the scene: the caller's object, its parent, its geometries and its
  materials are not touched. Its visible meshes are baked, an `InstancedMesh` with every instance; of an `LOD`
  the first level, the finest; lights, lines, points and sprites are passed over. A `SkinnedMesh` is refused:
  its clones would all follow the one skeleton. Bake its pose into a geometry first. A `BatchedMesh` is refused
  as well.
- `uniforms` beside `...sheet.options` takes the place of `impostorSheet` and `impostorCenter`, the uniforms
  that describe the sheet; the others are set with `setUniform()` or `bindUniform()`. A radius of 0 in
  `impostorSheet` draws nothing: `ImpostorScale` and `ImpostorPlacement` collapse every vertex onto the centre,
  and the frame stays finite.

### 3.2 `ImpostorSpriteKind` and its features

```ts
export const ImpostorSpriteKind = defineSprite({
  base: gridBase({columns: 1, rows: 8}),
  features: [
    InstancePosition, Yaw, ImpostorScale, ImpostorView, ImpostorHull, ImpostorSurface,
    ImpostorPlacement, ImpostorColor, ImpostorLight,
  ],
});
```

| feature | slot | what |
| --- | --- | --- |
| `ImpostorScale` | attribute `scale`, 1 for a new sprite; `local` at `LocalOrder.Scale` | one factor: an uneven scale would not match the pictures |
| `ImpostorView` | `frame` | direction, triangle, weights and frame of the quad, for the camera |
| `ImpostorHull` | `frameStage` in the band `FrameOrder.Hull` (200), texture `impostorHulls`; `local` at `LocalOrder.Slice` | reads the cut, and moves the lines of the base to it |
| `ImpostorSurface` | `frameStage` in the band `FrameOrder.Surface` (300), texture `impostorSurface` | where the three pictures are read, corrected by the depth; how far each is trusted there; the normal |
| `ImpostorPlacement` | `placement` | lays the quad across the direction of the view |
| `ImpostorColor` | `colorSource`, texture `impostorColor` | the three samples of the colour |
| `ImpostorLight` | `color` in the band `ColorOrder.Light` (120) | the light on the normal |

Each texture belongs to one feature, and what several of them need travels in the frame, as
`SpriteFrameNodes.impostor` of the exported type `ImpostorFrameNodes`; the measures of the sheet travel in the
shared uniforms `impostorSheet` and `impostorCenter`, which every feature that reads them declares. A feature
whose texture is unset drops out: without `impostorHulls` the sprite is the full square, without
`impostorSurface` it is blended without depth and stays unlit.

A kind of one's own lists these and adds `Tint`, `Fade`, `Flash`, `Visible` or a mesh stage that
sways. `ImpostorHull` refuses, through its `checkKind`, a base other than the strip, and every
feature that would pull the quad away from its pictures: `QuadSize`, `Shear`, `Rotation`, `Anchor`,
`Flip`, `NineSlice`.

### 3.3 `impostorLight()`

Uniforms: `impostorSun` (homogeneous, as `shadowLight`; `lightOf()` binds it), `impostorSunColor`,
`impostorSkyColor`, `impostorGroundColor`. `ImpostorLight` is a lambert sun over a sky and ground
ambient. `impostorSun` with a `w` of 1 is a lamp, whose direction each sprite takes once, from its position.
`impostorLight({shade})` takes a function `(albedo, normal, towardsSun) => Node<'vec3'>` in
its place, for a look of one's own, which the page can give its meshes too.

### 3.4 `ImpostorShadowPass`

`ShadowPass` turns each sprite to the light about its origin but keeps the frame the camera sees: the
shadow of an impostor would change its outline as the camera moves, and a palm with its foot at its origin
would throw half of its shadow towards the sun. `ImpostorShadowPass` is
`definePass({...ShadowPass, features: [ImpostorLightView, PlanarShadow, ShadowMask], without:
['impostorView']})` and an alpha test of its own:

- `ImpostorLightView` is the frame slot of `ImpostorView` asked from the light: `impostorFrame(ctx,
  uniform('shadowLight'))`, the light turned into the space of the object by the yaw as the camera is.
  The quad stands across the light through the centre of the object, and `ImpostorPlacement` of the
  kind places it; `PlanarShadow` then carries it along the light onto the plane. Under a direction that
  is the outline of the object as the light sees it, from its foot. `height`, and with it the mip level
  and the far cut, stay those of the camera, whose pixels are drawn. Hull, surface and colour follow
  the frame and need no change: the strip is that of the light's view.
- The pass leaves `impostorView` out by name, and nothing else: `without` refuses a name the kind does
  not hold, so a kind without `ImpostorLight` would be refused. `ImpostorLightView` takes the normal out
  of the frame in a frame stage after `FrameOrder.Surface` instead, and `ImpostorLight`, which lights only
  where the frame has a normal, leaves the colour as it is; `ShadowMask` replaces it anyway. The shadow
  reads six samples of the surface and three of the colour, and none of the light's uniforms.
- A pass material is built without the options of the sprites. Without an alpha test of 0.5 of its own,
  `ImpostorColor`, which spreads its threshold around `materialAlphaTest`, would draw every texel with any
  coverage: the shadows of the three palms would cover 1.25 to 1.45 times as many pixels. So the
  pass brings `alphaTest: 0.5` for that threshold and `alphaTestNode: float(0.001)` for the test
  itself, since the alpha of the shadow is that of `shadowColor`, 0.5 by default, which a test at 0.5
  would throw away.

Measured against the meshes of the three palms flattened along the same light, from straight above,
four azimuths each: the overlap is 0.85 / 0.89 / 0.93 for `palm_tall` at 20° / 35° / 70°, 0.90 / 0.94
/ 0.96 for `palm_young` and 0.86 / 0.89 / 0.93 for `palm_pair`, under WebGPU and WebGL 2 alike. What
differs lies at the tips of the fronds.

`ShadowPass` refuses an impostor kind and names this pass, and so does `SegmentShadowPass`, which keeps
the frame the camera sees: `PlanarShadow` refuses every fold that still holds `ImpostorView`.
`BillboardReflectionPass` and `ReflectionPass` refuse it as well: `MirrorAtPlane` refuses every fold that
still holds `ImpostorView`, and a pass of one's own that leaves it out passes. All refuse by the name of
the feature, so that the passes do not carry the impostor into every bundle.

**Open: the reflection.** No ready-made pass mirrors an impostor yet. `ReflectionPass` has no alpha
test, for the same cause as above — a pass material is built without the options of the sprites — and
mirrors `palm_tall` 1.3 to 1.4 times as large, from 25° and 10° above the mirror; it also mirrors the
sprite as the camera sees it, edge on at 45°. So both reflection passes refuse an impostor kind and name
no pass in its place. The roadmap lists the pass under "Open after the build".

### 3.5 `FrameHull` — the cut for ordinary sprites

```ts
const frameHulls = bakeFrameHulls(table, image);
const Bush = defineSprite({
  base: gridBase({columns: 1, rows: 8}),
  features: [InstancePosition, axisBillboardPlacement(), QuadSize, TableFrame, FrameHull, TextureColor],
});
```

One cut per entry of a `FrameTable`, worked out by `cutHull()` of §4.3 from the alpha of the image —
`bakeFrameHulls(table, image, {alphaTest})`, by default every pixel with an alpha above 0 —, looked up by the
index `TableFrame` has anyway. Its `checkKind` refuses another base and a kind without `TableFrame`. It
also serves blended sprites, since the strip covers no pixel twice. `TableFrame` hands its index on in
`SpriteFrameNodes` for it. `FrameHull` is a local and a uv stage: `TextureColor` samples by the uv, which
has to move along with the vertex. The cut is measured on the untrimmed sprite, so on a trimmed frame the uv
stage takes the margins out again.

The mask of a frame is its alpha on a square of `n = min(64, round(2 · p))` cells, `p` the pixels along the
longer side of the drawn frame: a cell is set where any pixel at or above the alpha test overlaps it, so
the content is rounded out to whole cells. The set cells are then grown along each side by
`max(1, ceil(c / 2))` cells, `c` the cells a pixel spans along that side. Up to 32 pixels along the longer
side that is a cell of half a pixel, as far as a linear filter reaches beyond the content; along a shorter
side, where a pixel spans more cells, it is as many as make half a pixel. Past 32 pixels a cell is larger
than half a pixel: along a side of 128 pixels the growth and the rounding out reach up to 4 pixels beyond
the content. The leaf of `sprites-frame-hull.test.js`, 12 × 18 texels, takes 0.505 of its quad so; grown by
a whole pixel at one cell a pixel, 0.570 (Chromium, 2026-12-18). The mask covers the part of the sprite a
trimmed frame keeps, so the strip never reaches beyond it and the uv never samples a neighbour in the atlas.
There is no far cut: ordinary sprites are usually small, and a strip of eight bands is cheap.

The cuts lie one after the other in rows of 204, 2040 texels, at most 2048 rows: the measures every WebGL 2
device takes, and within the 8192 of a WebGPU device that three requests without raised limits. A larger
texture fails at the upload, and the sprites vanish: under WebGPU with a `GPUValidationError` on the
console, under WebGL 2 without a word (tried on 2026-12-18 with one entry past the limit of the device,
8192 in Chromium, 32 768 in Firefox and WebKit). So `bakeFrameHulls()` refuses a table of more than
417 792 entries and asks for it to be split.

**Measured on the plants of `swaying-grass`.** The 18 frames of `meadow.png`, baked with `alphaTest: 0.5`
and drawn flat at four pixels a texel, with and without `FrameHull`, weighted by how often the meadow
plants each and by its size. On 2026-12-18 under all four launchers of the browser tests:

| | share of the quads |
| --- | --- |
| the strips, all plants | 0.557 |
| the strips, plant by plant | 0.477 (`bluebell`) to 0.655 (`tuft-0`) |
| the content itself | 0.364 |

The bake takes 10 to 12 ms for the sheet of 128 × 256 from an `ImageBitmap`. 1 100 plants under a
perspective camera as the demo has it, without the wind, at 512 × 512: of 136 797 lit pixels 61 differ in
Firefox and WebKit, of 136 813 lit pixels 886 to 898 in Chromium, nearly all colour for colour at the edges
between texels, with about as many gained as lost; 6 to 8 pixels of a plant lie beyond every strip in
Chromium, each on an edge the frame and its strip share, none in Firefox and WebKit. Flat and off the grid of
the pixels the picture is the same to the pixel. The demo stays on `AtlasFrame`: its kind switches between four
bases, and `wave({weight: 'top'})` weighs by the base uv, so its plants would bend at other heights once cut.
Beside `FrameHull` that wave is documented, not refused: the uv follows the vertex and nothing is cut off, only
the profile of the bend changes.

## 4. How it works

### 4.1 The bake

One render call, not 144:

1. Clone the object once per view, each clone turned so that its view direction points at the
   camera, and lay the clones out in a grid before one orthographic camera. The bounding sphere
   keeps each in its cell.
2. Render the grid once into a working target with two textures, `samples: 4`, cleared to 0:
   `output` takes `vec4(diffuseColor.rgb · a, a)`, `surface` takes
   `vec4((n.xy · 0.5 + 0.5) · a, depth · a, a)`. `n` is the normal in the view of the picture, which
   is the view of the bake camera, so it needs no turn. It faces the camera, so its z follows from x
   and y. `depth = z / (15/16) + 0.5`, `z` the height over the plane of the picture where a cell is 1 wide,
   so that 0 to 1 spans the bounding sphere.
3. Copy both textures with `copyTextureToTexture()` into the target of the sheet, which has neither
   multisampling nor a depth buffer, and makes the mipmaps on the copy. Then dispose the working
   target.
4. Read the surface texture back, which holds coverage and depth, and work out the cuts (§4.3), which go
   into a `DataTexture`. The rows come from the top under WebGPU and from the bottom under WebGL 2.

The copy is not a detour. three 0.187 makes the mipmaps of a multisampled target under WebGL 2
before it resolves the samples (`WebGLBackend.finishRender()`), so every level above 0 stays empty.
The copy also frees the multisampled buffers, the larger part of the memory of the bake.

**Premultiplied, all of it.** The sum of three premultiplied samples divided by its alpha is the
right average, the cleared ground weighs nothing, and no edge needs its colour spread outwards
against dark fringes. The normal decodes as `n.xy = (2 · rg − a) / a`, for each picture on its own,
since each has a basis of its own; then it is turned into the space of the object and weighted.

**Mipmaps and neighbours.** Each cell keeps a margin of `cellSize / 32`, its side is a power of 2
and the last level used is `log2(cellSize) − 3`, where a cell is still 8 texels wide. What is left
of a neighbour beyond the margin lies outside the cut.

| `views` × `cellSize` | sheet | colour and surface, with mipmaps | peak of the bake |
| --- | --- | --- | --- |
| **12 × 128** (default) | 1536² | 25 MB | 157 MB |
| 16 × 128 | 2048² | 45 MB | 280 MB |
| 12 × 256 | 3072² | 101 MB | 629 MB |

The peak counts, per texel of the sheet, two colours and a depth of four samples each (48 bytes), the two
colours resolved (8 bytes) and the sheet (10.7 bytes). A sheet the GPU has no memory for stays empty,
and nothing reports it.

A sheet larger than the limit of the device is refused before anything is drawn.

### 4.2 The vertex shader

`ImpostorView` is the frame slot, because the frame is the one thing the vertex and the fragment
graph share. `SpriteFrameNodes` has an optional `impostor`, of the type `ImpostorFrameNodes`, with the nodes
the other features read:

```
toEye    = R_y(−yaw) · (eye − (position + scale · R_y(yaw) · center))      eye: the camera, or the light of the pass
view     = toEye with y ≥ 0, normalized                                     below the horizon, as at the horizon
cell     = encode(view) → cell (i, j), upper or lower triangle, three weights
quad     = right, up across view, right along the horizon                  the basis every picture was taken with
level    = log2(cellSize · 15/16 / height in pixels), 0 to log2(cellSize) − 3   one mip level for the whole sprite
line     = impostorHulls at row: triangle, texel: line of the vertex        height, left, right
```

The point of the vertex on the quad, `P`, from the centre of the object in radii, is the one value the
fragment gets interpolated. Eye, cells, weights, level and the cosine and sine of the yaw are the same for the
whole sprite and travel `flat`. The fragment casts its ray `D` from the eye through `P` and finds where it meets
the plane of each picture, `P − (dot(P, n) / dot(D, n)) · D` with `n` the direction of the picture and
`dot(D, n)` kept off 0 (§4.4): exact at every pixel, with one varying where a projective lookup per picture
would take three. An orthographic camera has a direction in place of the eye, with a `w` of 0.

A point may lie outside its picture although the cut lets it through, since the cut covers three. It
is clamped to the margin of the cell, or it would read the neighbour.

The ray starts where the fragment lies on the quad, so the cut is made in the frame: the frame stage of
`ImpostorHull` puts the moved vertex in the place of `impostor.quad`, and its local stage moves the vertex
itself by the same node. The base keeps its even `uv`, the lines do not lie evenly any more, and far away
all but one lie on the top. So a mesh stage that bends the sprite goes by the position of the vertex;
`wave({weight: 'top'})`, which goes by the `uv`, does not fit.

A direction on the horizon lies on the border of the sheet, and its sum may round past it, by one unit in
the last place. It is held to the sheet: the square beyond has no triangle, and its `record` names the cut
of another one or none, so that the sprite would vanish, seen from single sides at the horizon or below it.

### 4.3 The cut

Plain TypeScript, no GPU. `src/sprites/cutHull.ts` cuts any mask into a strip and knows nothing of impostors
(steps 4 and 5); `impostorHulls.ts` makes the masks out of the pictures (steps 1 to 3).

1. Shrink each picture to 64 × 64, a cell set when any of its texels is. A set cell of picture `k` at
   `(a, b)` stands for two points in space, `X = a · r_k + b · u_k + h · n_k`, with `h = 2 · depth − 1` the
   least and the greatest height of its texels over the plane of the picture. Heights no farther apart than
   a cell give one point, between them.
2. For each triangle of cells and the directions in it, carry the points of its three pictures onto the quad
   of each direction, `(X · right, −X · up)`, into one raster of 64 × 64: once as a camera far away sees
   them, and once as one 6 radii off does, which multiplies the distance of a point from the middle by
   `6 / (6 − X · d)`.
3. Grow the raster by one cell.
4. Choose the nine lines by dynamic programming over the area of eight rectangles, then move single lines by
   up to three rows as long as the area of the strip shrinks. The ends of each line go inwards as far as both
   bands beside it allow.
5. Write nine texels `(height, left, right, 0)` and a tenth, `(top, left, right, bottom)`, the
   rectangle of §2.4. A vertex reads one or the other, so it is always one fetch.

**How many directions.** The grown cell has to cover what lies between two of them, so their number follows
from how far content moves. From one corner of a triangle to the next, a point at radius 1 moves on the quad
by 32 times the larger of the changes of `right` and of `up`, in cells; that counts the turn of the view and
the roll about it alike. The directions are spread evenly, so many along each edge that this makes 2 cells a
step: halfway it is one cell from either.

| `views` | directions per triangle, least / most common / most | in all |
| --- | --- | --- |
| 4 | 136 / 171 / 561 | 4 304 |
| 5 | 78 / 136 / 4 753 | 23 478 |
| 8 | 28 / 55 / 561 | 8 086 |
| 12 | 15 / 21 / 561 | 10 406 |
| 13 | 10 / 28 / 4 753 | 28 528 |
| 16 | 10 / 21 / 561 | 12 806 |
| 24 | 6 / 10 / 561 | 17 226 |

With an even number of views, the most belongs to the two triangles at the zenith, where the pictures roll by
half a turn. With an odd number the zenith is a picture itself and a corner of six triangles. The roll jumps
there, and even steps sample it too thinly, so these six take three times as many along each edge. The way
from corner to corner is not straight everywhere: at the folds of the octahedron and close to the zenith
single steps reach 4 cells. The room a strip has beside its content makes up for that, as measured below.

**Points that cannot matter are dropped.** A cut follows the first and the last cell of each row alone. Six
directions come first, the corners and the middles of the edges. A point that lies between the first and the
last cell of every row it can reach from there is left out of the rest, since it widens nothing. How far it
can reach is measured, not proven: up to 1/106 of the square of its way between two corners beyond the places
it was seen at, in cells, with 5 views, and less with every other number; the margin is 1/96. With it, the
strips of 175 objects each — balls, clouds, blobs, sticks, plates, lone points — are the same bit for bit as
without the drop, at 4, 5, 7, 9 and 12 views.

**Points, not outlines.** The shader corrects its lookups by the depth, so it draws a part where it stands in
space, not where it lies in the plane of a picture (§4.4). An outline carried in that plane loses content: of
2 000 directions on the model of §2.3, 17 see some of it outside the cut, 0.020 of the radius at most, with
the camera 6 radii off. The near camera has to be carried as well: the points as a far camera alone sees them
leave content outside in 105 of 2 000 directions, 0.030 of the radius at most. It costs 0.03 of the square,
0.48 becomes 0.51.

A fragment whose pictures cover nothing at their planes keeps the distance 0 (§4.4), so a part may also show
where it lies in the plane. The cut does not count on it. With `h = 0` joined to the heights of each cell the
strips stay at 0.51 on the model, 0.514 in place of 0.506, and on the palms they go from 0.45, 0.61 and 0.48
to 0.47, 0.61 and 0.49.

**Checked.** No point of the model leaves its cut, from 6 000 random directions, with the camera far away, 10
and 6 radii off, nor with sheets of 4 to 24 views and of 32 to 256 texels a cell, from 2 000. Dense content is
the easy case, since one frond covers for the next. So thin parts alone are asked the same, spikes from the
centre to radius 1 and single points at radius 1 and 0.9: 120 or more for each number of views from 4 to 13, 16,
23 and 24, from up to 8 000 directions, half of them above 84° and a quarter above 89°.

- With 5 views or more no thin part misses its strip, odd or even, but for the edge of the quad below.
- With 4 views a lone thin part misses it now and then, from within 3° of the zenith and by less than a cell:
  0.6 cells at the most here and 0.7 in another run, at 64 and 128 texels a cell. A cell is 1/32 of the radius.
- At the very edge of the quad, a lone point can vanish for a few rows with any number of views. The raster
  knows it to half a cell; carried just beyond the quad, it is left out, though its true place lies just
  inside, in the outermost 0.004 radii. It happened to one of 120 parts with 10 views and to one of 240 with
  13, and to none with 12.

Drawn, the strip against the full square, on the three palms and the small tree of §4.4 at 12 × 128, from 8
azimuths at 8 elevations from 3° to 90°, 6, 8 and 60 radii off, with sprites 256, 64, 40, 28, 20, 17 and 12
pixels high: of 12.3 million pixels the mesh and the square both cover, none lies beyond the strip, with
WebGPU on a GPU and with WebGL 2 in SwiftShader. Within it 46 and 669 of them are lost, and about twice
as many gained: the rasterizer snaps the corners of the strip to its grid, 1/16 of a pixel in SwiftShader,
and single pixels at the edge of a frond fall to the other side of the alpha test. The strip takes 0.53 to
0.54 of the square, the rectangle below 16 pixels 0.70 to 0.71. A camera below the horizon is not what the cuts are
made for, yet they hold there: 6, 8 and 20 radii off nothing lies beyond the strip down to −15°. From −20° it is
5 of 0.92 million pixels and from −40° 75 of 0.68 million, with sprites 256, 64, 28, 20, 17 and 12 pixels high
under WebGPU.

Closer than 6 radii content may be cut off. The guide gives 6 radii as the nearest distance; closer than that
is the place of the mesh.

**The time.** 0.23 s for the model at 12 × 128, the first call in Node 24; 0.09 s at 4 views, 0.33 s at 16 and
0.63 s at 24. The six triangles at the zenith make odd numbers dearer, 0.39 s at 5 and 0.51 s at 11. Of the
palms, the dense `palm_young` takes 0.28 to 0.32 s at 12 × 128 and the other two 0.21 s. In the
browsers those two take 0.25 to 0.33 s and `palm_young` 0.36 to 0.41 s in Chromium and Firefox, 0.48 s in
WebKit, on the main thread at load. Without the drop it would be a third more.

### 4.4 The fragment shader

1. Three samples of the surface, read in the planes of the pictures at the mip level where a cell is
   32 texels wide, or at that of the sprite if it is coarser: coverage `a` and depth. Each depth gives
   the distance `t` along the ray of the fragment at which that picture sees the object. The slope of the
   ray against the plane of a picture, `dot(D, n)`, is kept at or below −0.1 (`LEAST_SLOPE` in
   `impostorPictures.ts`), so that a ray along the plane of a picture — with few views and a near eye, or an
   eye almost straight below — gives a finite `t` and does not carry the shared one away.
2. One shared distance, `t = Σ(w · a · t) / max(Σ(w · a), 0.05)`. The point of the ray at that distance
   is projected into all three pictures.
3. Three samples of the surface there, at the level of the sprite. They give the normal, turned by the
   yaw, and a trust in each picture, `s = 1 / (1 + (d / 0.2)²)`: `d` is how far the surface the picture
   shows there lies over or under the point, along the view of the picture, in radii.
4. Three samples of the colour there, summed by `w · s`. The coverage is `A / (A + E)`, with
   `A = Σ(w · s · a)` what the trusted pictures show and `E = Σ(w · (1 − a))` what speaks for nothing
   being there. Where it lies below the alpha test the alpha is 0, else 1, and the alpha test of the
   material does the rest. The threshold is spread by ±0.1 over neighbouring pixels with a fixed screen
   pattern, and stays above 0.
5. The light on the normal.

**Why the trust.** The depth a picture holds where the ray meets its plane is not the depth of the point
it leads to. What reaches far out of the plane is found at a wrong distance, and the pictures are then
read beside it: each may show some edge there, and their sum passes the test. That draws an arc of pixels
under the foot of a palm and doubles its fronds into a fan. A picture that shows a surface far from the
point shows another part of the object. It knows nothing about the point, so what it covers counts
neither for the coverage nor against it. To count it as empty space tears the crown open: the overlap at the same
tolerance is 0.80 in place of 0.87, and 0.84 where only a surface behind the point counts as empty (both
without the coarse search, with a threshold spread by ±0.2). `s` never reaches 0, so where all three
cover the point in full and none is trusted, they still close the surface.

What a texel leaves open does count against the coverage, also where its picture is not trusted: `E` has
no factor `s`. Three pictures that cover 0.8 with a trust of 0.2 give 0.44. With
`E = Σ(w · (1 − a) · mix(1, s, a))` the open share of a distrusted texel loses its say as well. That
leaves the overlap at 0.836 at 32 px and takes it from 0.760 to 0.762 at 16 px, where the tree covers
0.76 of its mesh in place of 0.73; the stray share rises on every subject, in the mean from 0.0006 to
0.0009. So `E` stays as it is.

**Why the search is coarse.** At the level of the sprite all three lookups miss a thin trunk far from the
centre, and it splits in two. At 32 texels a cell they meet it. At 16 texels the overlap is lower again,
and so is the share of the trunk that is drawn. The search costs no sample, but it costs trunk where a
crown hangs over it: `palm_pair` leaves 0.021 / 0.046 / 0.074 / 0.111 of its trunk open at 10° / 30° / 45°
/ 60°, and 0.016 / 0.034 / 0.060 / 0.070 when searched at the level of the sprite.

Measured on the three palms of the demo (§8.2) and on a small tree of a trunk and 11 thin fronds, sheets
of 12 × 128, on targets of 256, 64, 32 and 16 px of which the square of the sprite fills 0.89, from 24
directions at 10°, 45° and 70°. Overlap is the share of pixels the drawn mesh and the impostor have in
common, the mean of 8 and 60 radii off. Stray is the share of pixels farther than 3 px from any pixel of
the mesh, at 45° and 256 px. The step is the largest change between two of 49 pictures of an orbit, 0.01
rad apart, over the median change, the worst of 25° and 45° and of the four subjects:

| blend, mean of the four | overlap 256 / 64 / 32 / 16 px | stray | step |
| --- | --- | --- | --- |
| no depth | 0.77 / 0.79 / 0.79 / 0.74 | 0.027 | 2.0 |
| one shared distance, searched at the level of the sprite | 0.87 / 0.88 / 0.83 / 0.76 | 0.010 | 1.6 |
| the same, searched at 32 texels a cell | 0.88 / 0.88 / 0.83 / 0.76 | 0.010 | 1.6 |
| **the same, with the trust** | **0.88 / 0.88 / 0.84 / 0.76** | **0.0006** | **1.3** |
| the same, with a second round of the correction, 12 samples | 0.90 / 0.89 / 0.84 / 0.76 | 0.0024 | 1.3 |
| the mesh itself | 1 | 0 | 1.1 |

Per subject, 8 radii off, against one shared distance with 0.1 added to its divisor, a threshold spread
by ±0.2 and neither the coarse search nor the trust:

| subject | overlap at 256 px | stray | coverage at 64 / 32 / 16 px |
| --- | --- | --- | --- |
| `palm_tall` | 0.85 → 0.87 | 0.0070 → 0.0006 | 1.03 / 1.07 / 1.08 → 1.00 / 1.05 / 1.07 |
| `palm_young` | 0.92 → 0.93 | 0.0031 → 0.0005 | 1.03 / 1.10 / 1.17 → 1.01 / 1.07 / 1.13 |
| `palm_pair` | 0.86 → 0.87 | 0.0069 → 0.0009 | 1.04 / 1.04 / 1.01 → 1.01 / 1.02 / 0.98 |
| the tree | 0.78 → 0.85 | 0.0158 → 0.0006 | 0.95 / 0.96 / 0.81 → 0.95 / 0.91 / 0.73 |

Coverage is the number of pixels of the impostor over that of the mesh. The constants come from the same
measure:

| constant | tried | chosen |
| --- | --- | --- |
| least coverage in the divisor | 0.05, 0.1, 0.2 | 0.05: overlap 0.882, 0.881, 0.876 at 256 px |
| tolerance of the trust | 0.05, 0.1, 0.2, 0.3 | 0.2: overlap 0.836, 0.867, 0.882, 0.885 at 256 px, but 0.3 doubles the stray pixels |
| spread of the threshold | 0, ±0.1, ±0.2, ±0.3 | ±0.1: overlap 0.849, 0.836, 0.815, 0.788 at 32 px, the step 1.3 or less with each. 0 overlaps best, but lets single places jump more, see below |
| a factor that raises the alpha with the level, `1 + level · k` | 0 to 0.5 | none: the palms keep their coverage, and a `k` of 0.1 makes them 1.13 to 1.25 times as large at 16 px |

On longer ways — five orbits from 5° to 80° and two climbs from the horizon to the zenith, 100 pictures
each — the largest step over the median is, at 256 px, the impostor against its mesh: the tree 1.72
against 1.40, `palm_tall` 1.42 against 1.22, `palm_young` 1.45 against 1.14, `palm_pair` 1.36 against 1.16.
At 64 px the tree reaches 1.98 and its mesh 1.97.

The spread is for what such a sum hides: a place where the outline jumps. Of all tiles of 16 × 16 px that
change between two pictures of an orbit or a climb, one in a thousand flips at least this share of its
pixels, at 256 px, the mean of two sets of ways:

| spread | tree | `palm_tall` | `palm_young` | `palm_pair` |
| --- | --- | --- | --- | --- |
| 0 | 0.172 | 0.141 | 0.133 | 0.121 |
| ±0.1 | 0.152 | 0.139 | 0.127 | 0.115 |
| the mesh itself | 0.139 | 0.162 | 0.135 | 0.125 |

The gain is small, and so is its price, 0.004 of the overlap at 256 px and 0.013 at 16 and 32 px.

The overlap falls with the size because a pixel grows against a frond: the mesh itself, drawn half a pixel
aside, overlaps its own picture by 0.66, 0.77 and 0.61 at 16 px. Sheets of 64 and 256 texels a cell and of
8 and 16 views gain from the same constants; 16 views reach an overlap of 0.92 at 256 px.

What remains: from 60° up, where the foot of a trunk shows under the crown, a quarter of the pixels of
the trunk of `palm_tall` stay open, 0.26 against 0.11 without the trust. The likely cause: crown and
trunk lie far apart along the view there, and one shared distance falls between them.

The blend takes nine samples where a lit one without depth takes six. A second round costs three more for
0.02 of the overlap and four times the stray pixels, so there is none.

Two ways to lower the nine are measured and not built. The change of the GPU time in views A / B / C of §2.3 and
§2.4, against the strip with its far cut at 32 px:

| saving | Radeon 610M | RTX 4070 Ti |
| --- | --- | --- |
| a `Discard` as soon as the surface texture gives the coverage, before normal, colour and light | −2 / −3 / −9 % | −3 / −8 / −23 % |
| no correction below 32 px, the three samples of the search in a branch | +7 / +4 / −17 % | +1 / 0 / −16 % |

A change of the shader has to gain more than 5 % on the Radeon in view A or B, and neither does. The far cut at
16 px gains its 7 % in view C alone, but small sprites are all it is about, and it costs one constant. The `Discard`
has a price: an `Fn()` whose body the test coverage has to reach, and the coverage of each drawn pixel worked out
twice, from the surface and from the colour. Leaving out the correction makes the large sprites dearer, which
carry the branch and one more varying for nothing.

The level comes from the vertex, so no sample needs a derivative. `alphaToCoverage` stays a material
parameter of the caller, for a multisampled target.

Opaque with an alpha test, never transparent: depth is written, so a forest needs no sorting.

### 4.5 A forest

- **Static data.** `attributeUsage: {static: ['position']}`; the camera lives in uniforms, so a
  still forest uploads nothing.
- **Chunks.** One `FeatureSprites` per patch of ground, its material handed in and shared. With
  `frustumCulled = true` and a `geometry.boundingSphere` around the patch, three.js drops the
  patches out of view and sorts the rest front to back, which is the order the depth test profits
  from. This is a recipe for the guide, not code of the library. Sprites with a material handed in
  take no passes, so the shadow is drawn by a `FeatureSprites` of its own over the whole forest.
- **No compute culling.** It would need indirect draws, which the WebGL 2 backend does not have, and
  the vertex work of 10 000 strips, 180 000 vertices, is not the bottleneck to expect.

## 5. Module, ownership, refusals

`src/sprites/impostor/`: `bakeImpostor.ts`, `ImpostorSheet.ts`, `octahedron.ts` (encode, decode,
triangle, basis, each in TypeScript and TSL, held to each other by a test), `impostorHulls.ts`,
`impostorNodes.ts` (the frame of an impostor, `flat()`), `impostorPictures.ts` (the three pictures as the
fragment sees them), a file per feature, `impostorKind.ts` and `ImpostorShadowPass.ts`. Beside them
`src/sprites/cutHull.ts`, which `FrameHull` in `src/sprites/features/` takes as well, and
`src/sprites/passes/refuseImpostors.ts`, the refusal of the passes that do not fit. Public through
`src/sprites/public-api.ts`.

- The sheet is the caller's and owns its three textures; `FeatureSprites` disposes none of them.
- `bakeImpostor()` gives the renderer back as it found it — render target, MRT, clear colour,
  `autoClear` — by the time it returns its promise, also when it fails, and then disposes what it built.
- Refused, in the words the repository uses: a renderer that is no `WebGPURenderer` or not yet
  initialized, options out of their range, an object without a visible mesh or with a `SkinnedMesh` or a
  `BatchedMesh`, an object whose bounding sphere is empty or not finite, a sheet above the texture limit of
  the device.

## 6. Approaches considered

| approach | why not |
| --- | --- |
| the full sphere | half of the pictures would show the object from below the ground; a flying object takes the full map later, and only encode and decode change |
| a texture array, one layer per picture | no bleeding at all, but 256 layers is the limit to rely on, and one sheet would use up half of it or more |
| separate rectangles as in the reference | T-junctions, 32 vertices, for 0.02 of the square (§2.3) |
| polygons out of a tracing tool | a vertex count per picture, where instancing wants one for all |
| a blend without depth | six samples in place of nine, but thin parts are missing and pop (§4.4) |
| only the nearest picture, one sample | the fewest samples, but every sprite pops at every cell |
| the frames through `tableFrame()` | it holds one frame per sprite; three, with weights, is another slot |
| a geometry class of its own beside `FeatureSprites` | a second pool, second passes, second picking for the same thing |

## 7. Phases

Every phase is built.

| phase | built | held by |
| --- | --- | --- |
| **0** — a throwaway spike | the bake in one render call with two outputs, the read-back, `flat` varyings, samples by level, the projection of §4.2 and the blend of §4.4; none of it is in the repository | all of it held under WebGPU on a GPU and under WebGL 2 in Chromium, Firefox and WebKit, and §4.1, §4.2 and §4.4 follow it |
| **A** — the impostor | `octahedron.ts`, `bakeImpostor()`, the kind, the blend with depth and trust, the light; `palms.glb` of §8.2, the subject the later phases measure; specs, browser test, guide, catalog | the measures "no popping" and "both renderers alike" of §1 |
| **B** — the cut | `cutHull.ts`, `impostorHulls.ts`, `ImpostorHull`, the far cut at 16 px | the area measure of §1; the GPU time of 10 000 palms with the strip against the tight rectangle, by the rule of §2.3: the strip stays. Measured and left out: the two savings of §4.4 |
| **C** — shadow and demo | `ImpostorShadowPass`; the lookbook demo (§8) | the demo with its panel, preview and assets |
| **D** — ordinary sprites | `bakeFrameHulls()`, `FrameHull` | the plants of `swaying-grass` draw the same picture on 0.557 of their quads (§3.5); the demo itself stays on `AtlasFrame` |

## 8. Lookbook demo: `palm-grove`

Built in phase C and part of this proposal, not an afterthought: it is where the method proves
itself.

### 8.1 The scene

A forest of palms on desert sand, in late light, seen from a camera that starts low between the
trunks, rises over the crowns and lets the visitor take over. Thousands of palms thin out towards
the edge of the grove into open dunes.

**The look** is that of the reference in kind: painted, with visible strokes, warm sand against
violet shade, saturated green crowns, a sky in broad brushwork. **The picture is our own:**

- Date palms in three growths — tall and slender, young and squat, a leaning pair from one root —
  instead of the reference's single coconut palm.
- No sea, no beach, no clouds on a sunset horizon. The grove fills the bed of a dried-out lake;
  behind it stand dunes and a pale salt crust, and dust hangs in the low light.
- Something that does not belong there: a radio telescope dish, half sunk in the sand in the middle
  of the grove, palms growing through its ribs. It is a real mesh, gives the eye a scale and the
  camera a goal.
- The diagnostic views have a design of their own (§8.4): no orange boxes, no hand-drawn white
  frames, no captions out of the video.

No still of the reference is traced, used as a texture or as an input to an image generator.

### 8.2 The art

`apps/lookbook/assets-src/palm-grove/`, after the rules of its `README.md`, generator and output
committed together:

| output | made by |
| --- | --- |
| `palms.glb`: three palms, 3 000 to 5 000 triangles each, foot at the origin | Blender, headless; trunk and fronds from curves, seeded |
| frond and bark textures, painted strokes in the albedo, a darkened heart of the crown | painted or generated locally, curated sources under `raw/` |
| `dish.glb` | Blender |
| `sand.webp`, tiling, and `sky.webp`, a dome | as the textures; strokes follow the wind of the dunes |

The bake runs in the page: three sheets at 12 × 128, 75 MB of textures, or at 12 × 256, about
300 MB, where a tall canvas needs them and the device has the memory (§8.3). So the download is the
meshes, and the panel can bake again with other options.

### 8.3 How it draws

- **Ground**: a flat plane under the grove, so that planar shadows fit. There is no dune mesh: the
  dunes are those painted into the horizon of the sky, under the haze.
- **Forest**: positions by a seeded scatter with a least distance, in chunks of §4.5 of 120 m, one
  mesh per growth and chunk. The scatter plants every palm it is asked for: its disc is as wide as
  the count needs at the least distance — 5 000 palms 7 m apart reach out some 590 m — the density
  falls towards the rim, and the disc grows further where clearings take room.
- **Near palms are meshes.** Where a texel of a sheet would cover more than 1.5 pixels, the page
  hides the sprite (`Visible`) and draws the palm as its model in a `FeatureMeshes`
  (`feature-meshes.md` §1), whose mesh kind lists the sway of the sprite kind. Both are lit by one
  function, handed to `impostorLight({shade})`: three soft steps of light, warm to violet. Nearer
  than 6 radii a palm is a mesh whatever that rule gives.
- **The budget of meshes**: at most 150 at a time, the nearest first, picked again when the camera
  has moved 1 m; a mesh palm goes back to its sprite only beyond 1.1 times the reach, so that it
  does not flicker. On a canvas 900 device pixels high, at a field of view of 50°, the hand-over lies
  10.7 radii out at 128 texels: 61 m for `palm_tall` at scale 1. On a canvas twice as high it lies
  twice as far, and the number of meshes grows with the square of it: without the rule below and without
  the budget, sheets of 128 and palms 7 m apart give 481 meshes at 1440 × 900 with a pixel ratio of 2, and
  422 at 390 × 844 (measured on 2026-12-18). So a canvas higher than 1000 device pixels bakes at 256 where
  `navigator.deviceMemory` says 8 GB; elsewhere a texel may cover 2 pixels, and the palms within reach of
  the flight — 60 m around the dish plus the reach of the largest palm — stand 10 m apart in place of 7.
  The grove keeps its 5 000 palms either way. The most meshes at a time over the whole flight of 40 s:

  | canvas | sheets | a texel up to | palms apart near the flight | most meshes |
  | --- | --- | --- | --- | --- |
  | 1440 × 900, pixel ratio 1 | 128 | 1.5 px | 7 m | 82 |
  | 1440 × 900, pixel ratio 2, 8 GB | 256 | 1.5 px | 7 m | 82 |
  | 1440 × 900, pixel ratio 2, less | 128 | 2 px | 10 m | 105 |
  | 390 × 844, pixel ratio 3 drawn at 2, 8 GB | 256 | 1.5 px | 7 m | 72 |
  | 390 × 844, pixel ratio 3 drawn at 2, less | 128 | 2 px | 10 m | 93 |

  A bake of one palm in the page takes 0.26 to 0.38 s at 128 under WebGPU and WebGL 2 alike, and 0.32
  to 0.46 s at 256 under WebGPU, measured there alone (Chromium on the development machine), one palm
  per frame behind the status line.
- **Shadows without stacking.** Overlapping transparent shadows add up to black in a dense grove.
  The page draws `ImpostorShadowPass` from above into three maps of one channel, each 2048², with
  `MaxEquation` blending, and the sand reads them. One `FeatureSprites` per growth, over the whole
  grove and shown only to those cameras, draws every palm into all three, mesh or sprite, and the dish
  adds its mesh flattened along the sun.
  - The **far map** over the whole grove (0.61 m a texel for 5 000 palms), with mipmaps, drawn only
    when the sun moves: 5.6 MB.
  - The **middle map** over 384 m around the camera (19 cm a texel), with mipmaps, drawn again each
    time the camera has moved 16 m: 5.6 MB. While the near map is as wide as it or wider, it is
    neither read nor drawn.
  - The **near map** around the camera with four samples a pixel and no mipmaps (WebGL 2 leaves the
    mipmaps of a multisampled target empty): 64 m wide near the sand (3 cm a texel), and as wide as
    twice the next power of two at or above the camera's height, so that a camera 120 m up sees
    12.5 cm texels below it and not the far map; drawn again each time the camera has moved an eighth of
    its half, and when its size steps: 4.2 MB and 16.8 MB of samples. It grows as soon as the camera
    rises past a step and shrinks only once the camera has sunk 15 % below it, so that a camera hovering
    at 32, 64 or 128 m does not redraw it in full again and again.
  - 32 MB in all. The near and the middle map follow the camera on their texel grid, so that they do
    not swim. The sand reads the near map, fading into the middle map, fading into the far map, each
    over the outer quarter of the inner map's half, so that every rim lies on the outer map alone.
- **Wind**: a small sway of the crowns as a mesh stage of the page. The shadows stay still.
- **Stage**: `Stage2D` with a `CameraProjection` in a `StageRenderer`, `OrbitControls` kept above
  the sand, a flight at the start that any input ends, and under `prefers-reduced-motion` neither
  flight, sway nor the glide of the controls after a drag; a change of the preference takes effect
  at once.

### 8.4 The panel

| control | what it shows |
| --- | --- |
| palms: 1 000 to 20 000 | one draw call per growth and chunk, whatever the number |
| draw as: cut · rectangle · square | the same picture, at three prices |
| show: picture · overdraw · cut · weights | overdraw as a ramp from ink over violet to pale yellow; the bands as thin ink lines; the three pictures as three inks |
| sheet: views 8 / 12 / 16, cell 64 / 128 / 256 | bakes again; what the method gives up with fewer pictures |
| meshes near the camera: on · off | where the hand-over lies |
| hour of the day | light per pixel, and shadows that follow |

A line of text reports palms drawn, triangles, the shaded area in screens, and the GPU time where
the device reports it. A small view of the sheet with the three cells in use marks the palm under
the pointer.

How the page builds it, through the public API alone:

- **Palms.** Planting anew scatters the count, rebuilds the chunks, the near palms and the shadows of all
  three maps, and releases the planting before; the world — sand, sky, dish, the maps themselves — stays.
- **Draw as.** The cut is `impostorHulls` of the sheet. The rectangle is a texture of the page in the same
  layout and of the same kind, every line laid on the rectangle texel of its row, the last on its bottom,
  as the library folds a strip far away: `setTexture()` takes it without a new shader. The square is the
  material without the texture, which builds the shaders anew.
- **Overdraw.** A material per growth on the kind of the grove, additive, without depth test or depth
  write, its alpha test set below 0 and its `outputNode` a count of one, so that every fragment of the
  strip counts once; the mesh palms get one of their own. The material takes the material slot of each
  chunk. A `postProcess` of the stage turns the counts into the ramp, pale yellow at 12, and the legend
  is the same ramp as a CSS gradient; the world is hidden meanwhile.
- **Cut and weights.** A second kind, the features of the grove and a color stage of the page after the
  light: the lines between the bands and the two sides of the strip by the base `uv`, a pixel to each
  side, drawn where the strip has no content as well; or each of the three pictures, read where
  `ImpostorSurface` says the pixel's point lies, in its ink by its coverage times its weight. Its
  geometry is that of the grove, so its material takes the slot as well.
- **Sheet.** Bakes again with the views and the cell chosen; the sheets before are disposed before the
  bake, so that two sets are never in memory at once; the textures of `renderer.info.memory` do not grow
  over twenty bakes in a row. Cells of 256 are offered only where `navigator.deviceMemory` says 8 GB, as
  the start rule has it. A bake that fails releases the sheets it made, falls back to the views and the
  cell of the last bake that worked, plants with them and says so in the status line.
- **The line** reports the palms drawn (sprites whose square lies on the screen, at least in part, and
  that are not hidden, plus the mesh palms), the draws and triangles `renderer.info` counts for the stage,
  without those of the shadow maps, the area the strips cover on the screen — for each sprite in view the
  area of its strip, from the row of the cut in use and its height on the screen (folded below 16 px),
  times the share of its square on the screen; a sprite whose middle lies behind the camera is left out —,
  and the median GPU time of the last 30 frames from `trackTimestamp`, or "GPU time not reported". At the
  start, 1440 × 900, the strips cover 0.71 screens, the rectangles 1.07 and the squares 1.58:
  0.45 and 0.68 of the square, as §2.3 measured.
- **The sheet view.** Each sheet is drawn once after the bake into a picture of 384² and read back into a
  2D canvas; the three cells of the palm under the pointer — the nearest bounding sphere the ray meets —
  come from the formulas of §2.1 and the yaw of the palm, and are marked in the inks of the weights view.

`_palm-grove.json` carries the tags, `pnpm lookbook:generate-previews --only=palm-grove` the
preview.

## 9. Tests

**Vitest**, beside the sources, every file of `src/sprites/impostor/` at full coverage:

- `octahedron.spec.ts`: encode and decode are inverse over a grid and at the corners, a direction below the
  horizon or at it stays on the sheet, the weights sum to 1, rebuild the point and are continuous across every
  edge, no direction lies farther from a picture than the table of §2.1 says, and the TSL nodes answer what
  the functions answer.
- `src/sprites/cutHull.spec.ts`: every set cell covered, on random blobs, a thin diagonal, a single cell and a
  trunk with a crown; never larger than the tight rectangle; an empty mask gives a strip without area.
  `impostorHulls.spec.ts`: one cut per triangle, the fixture palm of §2.3 at half of its square, and no point
  of it outside its cut from any direction, nor a lone spike or a lone point at the rim, beside the zenith of
  odd sheets as well.
- A spec per feature and for the pass — graph, bands, the frame they pass on, refusals and `checkKind`;
  `bakeImpostor.spec.ts` with every refusal, the bounding sphere of nested, instanced, morphed and `LOD`
  objects, the renderer given back when `render()` throws and when the read-back rejects, the rows of WebGL 2
  turned around. `src/sprites/hot-path-allocations.spec.ts` covers `scale`, `yaw` and `update()` of the
  impostor features.
- `src/sprites/features/FrameHull.spec.ts`: the cuts of a table read texel for texel, 204 to a row, turned,
  trimmed and mirrored frames, the alpha test, the growth of a narrow frame, every refusal.
- In the lookbook, `scatter.spec.ts`, `nearPalms.spec.ts` and `diagnostics.spec.ts` of
  `apps/lookbook/src/demos/palm-grove/`.

**Browser**, every case under Chromium with WebGPU and under WebGL 2 in Chromium, Firefox and WebKit.
`sprites-impostor.test.js`: an object of six coloured sides shows the face the camera looks at; the
impostor covers what the mesh covers, draws nothing away from it and does not pop; a `yaw` turns picture and
light, and the normals are those of the mesh; an object with nested transforms, a hidden child and an
alpha-tested map, an orthographic camera, a moved, turned and evenly scaled mesh and a target half the size;
an eye at the zenith, below the ground and inside the sphere; the cut and the far cut change no pixel, also
from below the horizon, the strip is watertight, covers at most 0.55 of the square, and below 16 pixels is
one rectangle; the shadow is that of the mesh, starts at the foot and does not change with the camera;
`SpritePicker` hits the trunk and misses the empty corner; a display that renders during a bake draws its own
scene. `sprites-frame-hull.test.js`: a leaf upright, turned, trimmed, flipped and blended draws the same
pixels with and without `FrameHull`, on less of its quad.

## 10. Docs and agent package

The part "Impostors: a 3D object as a sprite" in `docs/sprites.md` — scenario and recipe first, then the
options, the features, the light, the shadow, the forest in patches, the limits (6 radii, memory, opaque only)
and who disposes what —, with figures under `docs/images/sprites/`; the slots and bands in "The pipeline",
and "Cut to the content: `FrameHull`". Catalog: `sprites/impostors.md` with the demo,
`sprite-features/frame-hull.md`, and `sprite-features/table-frame.md` names the impostors under "Not for".
Rows in the skill's table; `CHANGELOG.md`. `apps/lookbook/published-urls.txt` records the two catalog pages
and the anchor of the guide part.

## 11. Left out

- **Saved sheets**: a bake takes place at load; a file format comes when a page cannot afford it.
- **Animated objects**: every pose is a sheet of its own. Sway in the vertex shader covers trees.
- **A cross-fade between mesh and impostor**: the demo swaps where both look alike. A dithered fade
  needs a stage on the mesh as well, which is the page's.
- **Depth per pixel**: writing it costs the early depth test for every sprite. Crowns that touch
  meet in a straight line.
- **Several objects in one sheet**: one draw call per kind of tree is cheap enough for a handful.
- **Shadows on uneven ground and through three's shadow maps.**
